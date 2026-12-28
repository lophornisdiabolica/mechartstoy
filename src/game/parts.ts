import { Entity, System, World } from '../core/ecs';
import { Health, HitAt, Parts, Transform, Unit } from './components';
import { SimContext } from './context';
import type { PartDef, UnitDef } from './units';
import * as D from '../core/dmath';

/*
 * Breakable parts of a unit (UnitDef.parts): pieces of one unit that can be
 * knocked out on their own, and that something else reads to change what
 * the unit does. Breacher's shield walkers carry their shield as one; the
 * same system holds Ironclad's factory decks and Overseer's memory racks,
 * and Antiquity's shield walls are parts that never break. The part only
 * knows whether it stands and how hurt it is: what it is for (stamping out
 * tanks, holding a lesson) stays in the doctrine's own file, which reads
 * partStanding and listens for the `partBroke` event.
 *
 * A part breaks one of two ways:
 *
 * - Hit where it sits: a part with `at` takes the hits that come from its
 *   side. Each placed hit (applyDamage's HitAt: the shooter's position, so
 *   no shot has to aim for it) lands on the standing part nearest the
 *   shooter, among those whose `arc` faces the shot and, for a `direct`
 *   part, only if it's a straight shot (lobbed shells and splash get round
 *   a shield). A part that `soak`s keeps that share of the hit off the hull
 *   and takes it itself, before armour (a shield in front of the hull);
 *   one that doesn't takes what got through the armour on top of the hull,
 *   so knocking it out never makes the unit last longer (a deck inside
 *   it). With `hp` it breaks once that's spent; without, it never breaks.
 *   Hits with no place (fire on the ground, gas, blows) only hurt the hull.
 * - Worn down with the hull: `wears` parts break one by one as the unit's
 *   health falls, one for each 1/n of it gone (n the wearing parts), in
 *   Parts.wearOrder, which a doctrine can reorder (Overseer: newest lesson
 *   first). Aim never matters.
 *
 * A broken part with `mends` comes back whole once the unit is mended to
 * full health and has gone that many seconds without a hit; without it, a
 * part is gone for the unit's life. Breaking emits `partBroke` (sparks and
 * shards on the page), mending `partMended`.
 *
 * Parts keep the order of UnitDef.parts, so a doctrine can index its own
 * state by part. Only units with a part that can break get the Parts
 * component (so a shield wall of legionaries costs nothing).
 */

/** Seconds between checks on broken parts that mend. */
const TICK = 1;

/** Can this part be broken at all? */
function breakable(p: PartDef): boolean {
  return p.hp !== undefined || !!p.wears;
}

/** A fresh Parts for a new unit, or null when none of its parts can break. */
export function makeParts(def: UnitDef): Parts | null {
  const list = def.parts;
  if (!list || !list.some(breakable)) return null;
  const wearOrder: number[] = [];
  list.forEach((p, i) => {
    if (p.wears) wearOrder.push(i);
  });
  return { hp: list.map((p) => p.hp ?? 1), wearOrder };
}

/** Is part `i` of this unit standing? (True for parts that can't break.) */
export function partStanding(world: World, e: Entity, i: number): boolean {
  const parts = world.get(e, Parts);
  return !parts || (parts.hp[i] ?? 1) > 0;
}

/** Where part `p` of a unit is on the field, from its Transform. */
export function partAt(t: { x: number; z: number; heading: number }, p: PartDef): { x: number; z: number } {
  const [ax, az] = p.at ?? [0, 0];
  const c = D.cos(t.heading);
  const s = D.sin(t.heading);
  return { x: t.x + c * ax - s * az, z: t.z - s * ax - c * az };
}

/**
 * The part a placed hit lands on (see the header), or -1 when it lands on
 * the hull alone.
 */
export function partHit(world: World, e: Entity, at: HitAt): number {
  const list = world.get(e, Unit)?.def.parts;
  if (!list) return -1;
  const parts = world.get(e, Parts);
  const t = world.req(e, Transform);
  let best = -1;
  let bestD2 = Infinity;
  for (let i = 0; i < list.length; i++) {
    const p = list[i];
    if (!p.at) continue;
    if (parts && parts.hp[i] <= 0) continue;
    if (p.direct && !at.direct) continue;
    if (p.arc !== undefined) {
      // From the hit back toward the shooter, against the way the part faces.
      const bx = at.fromX - at.x;
      const bz = at.fromZ - at.z;
      const len = D.hypot(bx, bz);
      if (len < 0.01) continue;
      const face = t.heading + (p.faces ?? 0);
      if ((bx * D.cos(face) - bz * D.sin(face)) / len < D.cos(p.arc)) continue;
    }
    const w = partAt(t, p);
    const d2 = D.sq(w.x - at.fromX) + D.sq(w.z - at.fromZ);
    if (d2 < bestD2) {
      best = i;
      bestD2 = d2;
    }
  }
  return best;
}

/** Part `i` of `e` takes `damage`, and breaks if that spends it. */
export function hurtPart(world: World, ctx: SimContext, e: Entity, i: number, damage: number, y: number): void {
  const parts = world.get(e, Parts);
  if (!parts || parts.hp[i] <= 0) return;
  const hp = parts.hp.slice();
  hp[i] = Math.max(0, hp[i] - damage);
  parts.hp = hp;
  if (hp[i] <= 0) broke(world, ctx, e, i, y);
}

function broke(world: World, ctx: SimContext, e: Entity, i: number, y: number): void {
  const p = world.req(e, Unit).def.parts![i];
  const t = world.req(e, Transform);
  const w = partAt(t, p);
  ctx.events.emit('partBroke', { entity: e, part: i, x: w.x, y, z: w.z });
}

/**
 * A placed hit's first brush with a unit's parts (see applyDamage): the
 * share of `amount` that goes on to the hull. A soaking part takes its
 * share here (sparks off it as it does); `part` is the part it landed on.
 */
export function partSoak(world: World, ctx: SimContext, e: Entity, part: number, amount: number, at: HitAt): number {
  const p = world.req(e, Unit).def.parts![part];
  if (!p.soak) return 1;
  const w = partAt(world.req(e, Transform), p);
  ctx.events.emit('blocked', { x: w.x, y: at.y, z: w.z });
  if (p.hp !== undefined) hurtPart(world, ctx, e, part, amount * p.soak, at.y);
  return 1 - p.soak;
}

/** A unit with wearing parts was hurt (see applyDamage): one breaks for each 1/n of its health gone. */
export function wearParts(world: World, ctx: SimContext, e: Entity): void {
  const parts = world.get(e, Parts);
  if (!parts || parts.wearOrder.length === 0) return;
  const h = world.req(e, Health);
  const list = world.req(e, Unit).def.parts!;
  let n = 0;
  let broken = 0;
  list.forEach((p, i) => {
    if (!p.wears) return;
    n++;
    if (parts.hp[i] <= 0) broken++;
  });
  const due = Math.min(n, Math.floor((1 - Math.max(0, h.hp) / h.max) * n + 1e-9));
  if (due <= broken) return;
  const hp = parts.hp.slice();
  const y = world.req(e, Transform).y + 1;
  const gone: number[] = [];
  for (const i of parts.wearOrder) {
    if (broken >= due) break;
    if (hp[i] <= 0) continue;
    hp[i] = 0;
    broken++;
    gone.push(i);
  }
  parts.hp = hp;
  for (const i of gone) broke(world, ctx, e, i, y);
}

/** Broken parts that mend come back once their unit is mended to full and has rested (see the header). */
export function partsSystem(ctx: SimContext): System {
  let acc = 0;
  return {
    name: 'parts',
    update(world, dt) {
      acc += dt;
      if (acc < TICK) return;
      acc = 0;
      for (const e of world.query(Parts, Health)) {
        const parts = world.req(e, Parts);
        const list = world.get(e, Unit)?.def.parts;
        if (!list) continue;
        const h = world.req(e, Health);
        for (let i = 0; i < list.length; i++) {
          const mends = list[i].mends;
          if (mends === undefined || parts.hp[i] > 0) continue;
          if (h.hp < h.max || world.time - h.hurtAt < mends) continue;
          const hp = parts.hp.slice();
          hp[i] = list[i].hp ?? 1;
          parts.hp = hp;
          ctx.events.emit('partMended', { entity: e, part: i });
        }
      }
    },
  };
}
