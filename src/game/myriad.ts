import { Entity, System, World } from '../core/ecs';
import { Ai, Chain, Faction, Health, makeTransform, Mover, Projectile, Renderable, Segment, Targetable, Transform, Unit } from './components';
import { SimContext } from './context';
import type { UnitPatch } from './overrides';
import { THROES_GREAT_SHELL, THROES_SHELL, WeaponDef } from './units';
import { MOVE_RULES } from '../world/moveClasses';
import * as D from '../core/dmath';

/*
 * Myriad: what its centipedes do besides follow their heads (segments.ts).
 *
 * Death throes (a tech-tree ability, not the core doctrine: the owner's
 * call; `DEATH_THROES` is the patch a tech gives a side). A segment with
 * `throes` lets go one last lobbed shell as it
 * dies, at the nearest enemy in that weapon's range (nothing if there's
 * none). It's a shot of its own, tuned apart from the segment's gun, and
 * like all splash it never hurts its own side.
 *
 * Body bridge. A long myriad (`chain.bridges`) whose line comes to lie
 * across water, its head on one bank and its tail on the other, stops and
 * lies there as a bridge for LIE seconds: a deck runs along its back (drawn
 * as nothing but the myriad), and anyone can drive over it. Once the time's
 * up and nobody is on it, or it has lost a segment or two, it gets up and
 * goes on, and the deck goes with it. If the myriad dies, or gets up with
 * units still on its back, they go in the water.
 */

/** Seconds between body-bridge checks. */
const TICK = 0.5;
/** How long a myriad lies across the water, and the most it waits after that for its back to clear. */
const LIE = 20;
const CLEAR_WAIT = 10;
/** Segments it can lose lying there before it gets up anyway. */
const LOSS = 2;
/** The deck's width, and its height over the water. */
const DECK_WIDTH = 2.6;
const DECK_RISE = 0.7;
/** Shortest water to lie across (shorter, it just wades). */
const SHORTEST = 3;
/** Seconds after getting up before it lies down anywhere again (so it crosses and goes on). */
const REST = 40;

interface Lying {
  head: Entity;
  bridge: number;
  /** Its mind, put away while it lies there (none for one that had none, in tests). */
  ai: Ai | null;
  segs: number;
  since: number;
}

/** The death throes tech: the side's myriad segments and Worm King segments get their last shells (see overrides.ts). */
export const DEATH_THROES: UnitPatch[] = [
  { match: { units: ['myriadSegment', 'myriadSpitter'] }, set: { throes: THROES_SHELL } },
  { match: { units: ['wormSegment'] }, set: { throes: THROES_GREAT_SHELL } },
];

export function myriadSystem(ctx: SimContext): System {
  const throes: { x: number; y: number; z: number; faction: number; w: WeaponDef; source: string }[] = [];
  ctx.events.on('unitDestroyed', (ev) => {
    if (ev.def.throes && ev.faction >= 0) throes.push({ x: ev.x, y: ev.y, z: ev.z, faction: ev.faction, w: ev.def.throes, source: ev.def.id });
  });
  const lying: Lying[] = [];
  /** When each myriad that got up may lie down again. */
  const rested = new Map<Entity, number>();
  let acc = 0;
  return {
    name: 'myriad',
    update(world, dt) {
      for (const t of throes) lastShot(world, ctx, t.x, t.y, t.z, t.faction, t.w, t.source);
      throes.length = 0;
      acc += dt;
      if (acc < TICK) return;
      acc = 0;
      for (let k = lying.length - 1; k >= 0; k--) {
        if (!getUp(world, ctx, lying[k])) continue;
        rested.set(lying[k].head, world.time + REST);
        lying.splice(k, 1);
      }
      for (const [e, until] of rested) if (until <= world.time || !world.isAlive(e)) rested.delete(e);
      for (const head of world.query(Chain, Unit, Transform)) {
        if (!world.req(head, Unit).def.chain?.bridges || rested.has(head) || lying.some((l) => l.head === head)) continue;
        const l = lieDown(world, ctx, head);
        if (l) lying.push(l);
      }
    },
  };
}

/** A dying segment's last shot, at the nearest enemy unit in reach. */
function lastShot(world: World, ctx: SimContext, x: number, y: number, z: number, faction: number, w: WeaponDef, source: string): void {
  let best: Entity | null = null;
  let bestD = w.range * w.range;
  ctx.grid.forEachNear(x, z, w.range, (e, d2) => {
    if (d2 >= bestD || world.get(e, Targetable)?.kind !== 'unit') return;
    const f = world.get(e, Faction);
    if (!f || !ctx.sides.hostile(faction, f.id) || (world.get(e, Health)?.hp ?? 0) <= 0) return;
    const m = world.get(e, Mover);
    if (m && MOVE_RULES[m.move].flies) return;
    best = e;
    bestD = d2;
  });
  if (best === null) return;
  const tt = world.req(best, Transform);
  const dist = Math.sqrt(bestD);
  const sy = y + w.muzzleHeight;
  const p = world.create();
  world.add(p, Transform, makeTransform(x, sy, z, D.atan2(-(tt.z - z), tt.x - x)));
  world.add(p, Renderable, { model: `projectile:${w.projectile}`, scale: 1 });
  world.add(p, Projectile, {
    kind: w.projectile,
    weapon: w,
    faction,
    source,
    target: best,
    sx: x,
    sy,
    sz: z,
    ex: tt.x,
    ey: tt.y,
    ez: tt.z,
    arcHeight: Math.max(2, dist * 0.35),
    elapsed: 0,
    duration: Math.max(0.05, dist / w.speed),
  });
  ctx.events.emit('fired', { entity: p, x, y: sy, z, heading: D.atan2(-(tt.z - z), tt.x - x), climb: 0.6, kind: w.projectile });
}

/** If a long myriad's line lies across water, bank to bank, lay a deck along its back and hold it there. */
function lieDown(world: World, ctx: SimContext, head: Entity): Lying | null {
  const c = world.req(head, Chain);
  if (c.segs.length < 4) return null;
  const field = ctx.field;
  const ht = world.req(head, Transform);
  const tail = c.segs[c.segs.length - 1];
  const tt = world.req(tail, Transform);
  if (field.isWater(ht.x, ht.z) || field.isWater(tt.x, tt.z) || field.deckAt(ht.x, ht.z) !== null) return null;
  // Water under the line, and the line about straight (so the deck runs along it).
  const len = D.hypot(ht.x - tt.x, ht.z - tt.z);
  if (len < c.spacing * c.segs.length * 0.75) return null;
  let wet = 0;
  for (const s of c.segs) {
    const st = world.req(s, Transform);
    if (field.isWater(st.x, st.z)) wet++;
  }
  if (wet * c.spacing < SHORTEST) return null;
  for (let t = 0; t <= 1; t += 0.1) if (field.nearBridge(tt.x + (ht.x - tt.x) * t, tt.z + (ht.z - tt.z) * t, DECK_WIDTH / 2)) return null;
  const level = field.seaLevel + DECK_RISE;
  const faction = world.req(head, Faction).id;
  const index = field.bridges.length;
  field.addBridge({ ax: tt.x, az: tt.z, bx: ht.x, bz: ht.z, width: DECK_WIDTH, level, builtBy: faction, body: true });
  // It answers to nobody while it lies there.
  const ai = world.get(head, Ai) ?? null;
  world.remove(head, Ai);
  const m = world.get(head, Mover);
  if (m) {
    m.targetX = null;
    m.targetZ = null;
    m.nav.path = null;
  }
  ctx.events.emit('bodyBridge', { x: (ht.x + tt.x) / 2, z: (ht.z + tt.z) / 2, faction, up: false });
  return { head, bridge: index, ai, segs: c.segs.length, since: world.time };
}

/** Whether a lying myriad gets up (or has died): the deck goes, and whatever's left on it goes in the water. */
function getUp(world: World, ctx: SimContext, l: Lying): boolean {
  const alive = world.isAlive(l.head) && (world.get(l.head, Health)?.hp ?? 0) > 0;
  const c = alive ? world.get(l.head, Chain) : undefined;
  const lost = !c || c.segs.length <= l.segs - LOSS;
  const held = world.time - l.since;
  if (alive && !lost && held < LIE) return false;
  const aboard = onBack(world, ctx, l.bridge);
  if (alive && !lost && aboard.length > 0 && held < LIE + CLEAR_WAIT) return false;
  const b = ctx.field.bridges[l.bridge];
  ctx.field.removeBridge(l.bridge);
  for (const e of aboard) {
    const t = world.req(e, Transform);
    if (ctx.field.seaLevel - ctx.field.heightAt(t.x, t.z) > MOVE_RULES[world.req(e, Mover).move].maxDepth) {
      const h = world.get(e, Health);
      if (h) h.hp = 0;
      ctx.bridges.drowned.add(e);
    }
  }
  if (alive && l.ai) world.add(l.head, Ai, l.ai);
  if (b) ctx.events.emit('bodyBridge', { x: (b.ax + b.bx) / 2, z: (b.az + b.bz) / 2, faction: b.builtBy ?? -1, up: true });
  return true;
}

/** Land units on a body bridge's deck, other than the myriad's own segments. */
function onBack(world: World, ctx: SimContext, k: number): Entity[] {
  const b = ctx.field.bridges[k];
  const out: Entity[] = [];
  if (!b || b.gone) return out;
  const mx = (b.ax + b.bx) / 2;
  const mz = (b.az + b.bz) / 2;
  const reach = D.hypot(b.bx - b.ax, b.bz - b.az) / 2 + b.width;
  ctx.grid.forEachNear(mx, mz, reach, (e) => {
    if (world.get(e, Targetable)?.kind !== 'unit' || world.has(e, Segment) || world.has(e, Chain)) return;
    const t = world.req(e, Transform);
    const move = world.get(e, Mover)?.move;
    if (!move || move === 'naval' || MOVE_RULES[move].flies) return;
    if (ctx.field.bridgeAt(t.x, t.z) === k && ctx.field.deckAt(t.x, t.z) !== null) out.push(e);
  });
  return out;
}
