import { Entity, System, World } from '../core/ecs';
import { Ai, Armed, Building, Construction, Faction, Health, Mover, Quarry, Targetable, Transform, Unit } from './components';
import { SimContext } from './context';
import { MOVE_RULES } from '../world/moveClasses';
import * as D from '../core/dmath';

/*
 * The Wild Hunt: the horn call. Something with a horn (UnitDef.horn or
 * BuildingDef.horn: the Huntmaster, the hunt lodge) sounds it every so
 * often. Each call picks a prey type: of the enemy's ground units in the
 * horn's reach, the kind that stands most alone, the one with the fewest
 * of its own guns round it (whatever the enemy has least cover for).
 * Every unit of the caller's side in reach hears it and is set on that
 * kind (a Quarry) until the next call: its guns count prey as nearer than
 * anything else (see targeting.ts), and a melee unit picks up the prey's
 * scent from further than it can see, so packs peel off and run the prey
 * down. The tell is a ring of sound from the horn and a red flare over
 * each prey unit it marked.
 *
 * Nothing here knows about doctrines: a horn on any unit or building calls
 * for its side, and what hears it is any of that side's units.
 */

/** A horn: called every `every` seconds, heard (and prey looked for) within `reach` of it. */
export interface HornDef {
  every: number;
  reach: number;
}

/** How often horns are checked. */
const TICK = 0.5;
/** Enemies with a gun this close to one count as covering it. */
const COVER = 8;
/** Most prey units a call puts a flare over. */
const FLARES = 12;
/** A quarry lasts this much past the horn's next call, so nothing goes off the scent between calls. */
const HOLD_SLACK = 2;
/** The first call comes this share of a horn's interval after it appears. */
const FIRST = 0.5;

/** Whether a unit is ground prey a hunt can run down: not in the air, not a super, not at sea. */
function preyable(world: World, e: Entity): boolean {
  if (!world.has(e, Unit) || world.has(e, Building) || !world.has(e, Targetable)) return false;
  const def = world.req(e, Unit).def;
  if (def.category === 'super') return false;
  const mover = world.get(e, Mover);
  if (!mover || mover.move === 'naval' || MOVE_RULES[mover.move].flies) return false;
  const h = world.get(e, Health);
  return !h || h.hp > 0;
}

/**
 * The prey a horn at (x, z) calls for its side: of the enemy's ground unit
 * kinds in `reach`, the one that stands most alone. Each unit counts 1 /
 * (1 + armed allies within COVER of it), summed by kind; null if there's
 * nothing to hunt.
 */
export function pickPrey(world: World, ctx: SimContext, side: number, x: number, z: number, reach: number): { def: string; marked: Entity[] } | null {
  const score = new Map<string, number>();
  const units = new Map<string, Entity[]>();
  const seen: Entity[] = [];
  const visit = (e: Entity): void => {
    if (!preyable(world, e)) return;
    if (!ctx.sides.hostile(side, world.req(e, Faction).id)) return;
    seen.push(e);
  };
  if (Number.isFinite(reach)) ctx.grid.forEachNear(x, z, reach, visit);
  else for (const e of world.query(Unit, Transform, Faction)) visit(e);
  seen.sort((a, b) => a - b);
  for (const e of seen) {
    const t = world.req(e, Transform);
    const own = world.req(e, Faction).id;
    let cover = 0;
    ctx.grid.forEachNear(t.x, t.z, COVER, (other) => {
      if (other === e || !world.has(other, Armed) || world.has(other, Building)) return;
      if (!ctx.sides.allied(own, world.req(other, Faction).id)) return;
      cover++;
    });
    const id = world.req(e, Unit).def.id;
    score.set(id, (score.get(id) ?? 0) + 1 / (1 + cover));
    const list = units.get(id) ?? [];
    list.push(e);
    units.set(id, list);
  }
  let best: string | null = null;
  let most = 0;
  for (const [id, s] of [...score].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    if (s > most + 1e-9) {
      best = id;
      most = s;
    }
  }
  return best === null ? null : { def: best, marked: units.get(best)! };
}

/** Whether a unit is on the scent of `other`: its side's horn called for other's kind, and the call still holds. */
export function onScent(world: World, e: Entity, other: Entity): boolean {
  const q = world.get(e, Quarry);
  if (!q || q.until < world.time) return false;
  return world.get(other, Unit)?.def.id === q.prey;
}

export function hornSystem(ctx: SimContext): System {
  let acc = 0;
  /** When each horn calls next. */
  const next = new Map<Entity, number>();
  return {
    name: 'horn',
    update(world, dt) {
      acc += dt;
      if (acc < TICK) return;
      acc = 0;
      for (const e of [...next.keys()]) if (!world.isAlive(e)) {
        next.delete(e);
        ctx.timers.drop(e);
      }
      const horns: { e: Entity; horn: HornDef }[] = [];
      for (const e of world.query(Unit, Transform, Faction)) {
        const horn = world.req(e, Unit).def.horn;
        if (horn) horns.push({ e, horn });
      }
      for (const e of world.query(Building, Transform, Faction)) {
        const horn = world.req(e, Building).def.horn;
        if (horn && !world.has(e, Construction)) horns.push({ e, horn });
      }
      if (horns.length === 0) return;
      horns.sort((a, b) => a.e - b.e);
      for (const { e, horn } of horns) {
        if (!next.has(e)) next.set(e, world.time + horn.every * FIRST);
        const at = next.get(e)!;
        ctx.timers.set(e, 'Horn call', 1 - Math.max(0, at - world.time) / horn.every);
        if (world.time < at) continue;
        next.set(e, world.time + horn.every);
        call(world, ctx, e, horn);
      }
    },
  };
}

/** A horn sounds: pick the prey and set everything of its side in reach on it. */
function call(world: World, ctx: SimContext, horn: Entity, def: HornDef): void {
  const t = world.req(horn, Transform);
  const side = world.req(horn, Faction).id;
  const prey = pickPrey(world, ctx, side, t.x, t.z, def.reach);
  if (!prey) return;
  ctx.events.emit('hornCall', { x: t.x, y: t.y, z: t.z, faction: side, prey: prey.def });
  const until = world.time + def.every + HOLD_SLACK;
  const hear = (e: Entity): void => {
    if (!world.has(e, Ai) || !world.has(e, Unit) || world.has(e, Building)) return;
    if (world.req(e, Faction).id !== side) return;
    const q = world.get(e, Quarry);
    if (q) {
      q.prey = prey.def;
      q.until = until;
    } else world.add(e, Quarry, { prey: prey.def, until });
  };
  if (Number.isFinite(def.reach)) {
    const near: Entity[] = [];
    ctx.grid.forEachNear(t.x, t.z, def.reach, (e) => near.push(e));
    for (const e of near.sort((a, b) => a - b)) hear(e);
  } else for (const e of world.query(Ai, Unit, Faction)) hear(e);
  // A red flare over the nearest few of the marked.
  const flares = prey.marked
    .map((e) => ({ e, d: D.sq(world.req(e, Transform).x - t.x) + D.sq(world.req(e, Transform).z - t.z) }))
    .sort((a, b) => a.d - b.d || a.e - b.e)
    .slice(0, FLARES);
  for (const { e } of flares) {
    const p = world.req(e, Transform);
    ctx.events.emit('preyMarked', { x: p.x, y: p.y, z: p.z, faction: side });
  }
}
