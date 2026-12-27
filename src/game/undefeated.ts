import { Entity, System, World } from '../core/ecs';
import { Ai, Building, Challenge, Construction, Faction, Health, Mover, Targetable, Transform, Unit } from './components';
import { SimContext } from './context';
import { MOVE_RULES } from '../world/moveClasses';
import type { UnitId } from './units';
import * as D from '../core/dmath';

/*
 * The Undefeated: the challenge. A champion (UnitDef.challenges, the
 * Undefeated's super) keeps a grudge: the damage each enemy unit kind has
 * done to it lately. Every so often it challenges the kind that has hurt
 * it most (before anything has, the strongest kind it can see) and raises
 * its blade toward them. It goes for that kind before anything else, and
 * looks for it from further than it can see.
 *
 * Its order hears the challenge only through banners: units within reach
 * of a banner carrier of their side (UnitDef.banner, the squires in its
 * squads). Near the champion they hold the other kinds off round it, so
 * the challenged fight it alone in the open; further off they turn on the
 * challenged kind themselves. Kill the squires and nobody hears.
 *
 * With no champion on the field, a hall (BuildingDef.challenges, the
 * order's signature building) makes the challenge instead, from the side's
 * grudge as a whole: the kind that has hurt the order most.
 *
 * The tell: a gold ring at whoever made the challenge, gold flares over the
 * challenged, and the champion's blade raised (Challenge.at).
 *
 * Nothing here knows about doctrines: a champion, hall or banner on any
 * unit or building works for its side.
 */

/** A challenge made every `every` seconds. */
export interface ChallengeDef {
  every: number;
}

/** How often challenges are checked. */
const TICK = 0.5;
/** Grudges fade by this share every tick: about half gone in 11 s, so the champion turns on whatever hurts it now. */
const FADE = 0.97;
/** A champion looks for the challenged this much past its sight, and counts them this much nearer again on top of CHALLENGE_PULL, so it walks out to them. */
export const SEEK = 12;
/** The challenged (or, for a guard, the enemies round its champion) count as this much nearer. */
export const CHALLENGE_PULL = 10;
/** A banner's challenge reaches its side within this of the champion as guards. */
const GUARD = 16;
/** A challenge holds this long past its maker's next one, so nobody loses it between challenges. */
const HOLD_SLACK = 2;
/** Most challenged units a challenge puts a flare over. */
const FLARES = 10;

/** Whether a kind can be challenged: a ground unit (not a building, not in the air). */
function challengeable(ctx: SimContext, kind: string): boolean {
  const def = ctx.units[kind as UnitId];
  return def !== undefined && !MOVE_RULES[def.move].flies;
}

/** The kind in a grudge that has hurt most, or null. Ties go to the first kind by id, so replays agree. */
function worst(grudge: Map<string, number> | undefined): string | null {
  if (!grudge) return null;
  let best: string | null = null;
  let most = 1;
  for (const [kind, n] of [...grudge].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    if (n > most + 1e-9) {
      best = kind;
      most = n;
    }
  }
  return best;
}

/** Whether `e` holds a living, ground enemy unit `side` could challenge. */
function enemyUnit(world: World, ctx: SimContext, side: number, e: Entity): boolean {
  if (!world.has(e, Unit) || world.has(e, Building) || !world.has(e, Targetable)) return false;
  if (!ctx.sides.hostile(side, world.req(e, Faction).id)) return false;
  const m = world.get(e, Mover);
  if (m && MOVE_RULES[m.move].flies) return false;
  return (world.get(e, Health)?.hp ?? 1) > 0;
}

/** The strongest enemy kind round (x, z) within `reach`: the one with the toughest unit. */
function strongest(world: World, ctx: SimContext, side: number, x: number, z: number, reach: number): string | null {
  let best: string | null = null;
  let most = 0;
  ctx.grid.forEachNear(x, z, reach, (e) => {
    if (!enemyUnit(world, ctx, side, e)) return;
    const def = world.req(e, Unit).def;
    if (def.hp > most || (def.hp === most && best !== null && def.id < best)) {
      best = def.id;
      most = def.hp;
    }
  });
  return best;
}

/**
 * How much nearer `other` counts to a unit under challenge `ch` (see
 * targeting.ts): the challenged kind, for a unit going for it; for a guard,
 * any other enemy close round its champion.
 */
export function challengePull(world: World, ch: Challenge, other: Entity): number {
  if (ch.until < world.time) return 0;
  const kind = world.get(other, Unit)?.def.id;
  if (kind === undefined) return 0;
  if (ch.guard === undefined) return kind === ch.kind ? CHALLENGE_PULL : 0;
  if (kind === ch.kind || !world.isAlive(ch.guard)) return 0;
  const g = world.get(ch.guard, Transform);
  const o = world.req(other, Transform);
  return g && D.sq(g.x - o.x) + D.sq(g.z - o.z) < GUARD * GUARD ? CHALLENGE_PULL : 0;
}

/** Whether a unit under challenge seeks its challenged past its sight: only the champion who made it does. */
export function seeking(world: World, e: Entity, ch: Challenge | undefined, other: Entity): boolean {
  return ch !== undefined && ch.until >= world.time && ch.guard === undefined && world.get(e, Unit)?.def.challenges !== undefined && world.get(other, Unit)?.def.id === ch.kind;
}

export function challengeSystem(ctx: SimContext): System {
  let acc = 0;
  /** Each champion's grudge, by the enemy kind that hurt it. */
  const own = new Map<number, Map<string, number>>();
  /** Each side's grudge as a whole (for its hall), by side. */
  const order = new Map<number, Map<string, number>>();
  /** When each champion or hall challenges next. */
  const next = new Map<Entity, number>();
  const add = (into: Map<number, Map<string, number>>, key: number, kind: string, n: number): void => {
    let g = into.get(key);
    if (!g) into.set(key, (g = new Map()));
    g.set(kind, (g.get(kind) ?? 0) + n);
  };
  ctx.events.on('damaged', (d) => {
    if (!d.by || !challengeable(ctx, d.by.source)) return;
    add(order, d.faction, d.by.source, d.amount);
    if (ctx.units[d.victim as UnitId]?.challenges) add(own, d.faction, d.by.source, d.amount);
  });
  return {
    name: 'challenge',
    update(world, dt) {
      acc += dt;
      if (acc < TICK) return;
      acc = 0;
      for (const g of [...own.values(), ...order.values()]) for (const [k, n] of g) g.set(k, n * FADE);
      for (const e of [...next.keys()]) if (!world.isAlive(e)) {
        next.delete(e);
        ctx.timers.drop(e);
      }
      const champions: Entity[] = [];
      const halls: Entity[] = [];
      for (const e of world.query(Unit, Transform, Faction)) {
        if (world.req(e, Unit).def.challenges && (world.get(e, Health)?.hp ?? 1) > 0) champions.push(e);
      }
      for (const e of world.query(Building, Transform, Faction)) {
        if (world.req(e, Building).def.challenges && !world.has(e, Construction)) halls.push(e);
      }
      if (champions.length === 0 && halls.length === 0) return;
      const sidesWithChampion = new Set(champions.map((e) => world.req(e, Faction).id));
      const makers = [...champions, ...halls.filter((h) => !sidesWithChampion.has(world.req(h, Faction).id))].sort((a, b) => a - b);
      for (const e of makers) {
        const def = world.get(e, Unit)?.def.challenges ?? world.req(e, Building).def.challenges!;
        if (!next.has(e)) next.set(e, world.time + def.every * 0.25);
        const at = next.get(e)!;
        ctx.timers.set(e, 'Challenge', 1 - Math.max(0, at - world.time) / def.every);
        if (world.time < at) continue;
        next.set(e, world.time + def.every);
        const side = world.req(e, Faction).id;
        const t = world.req(e, Transform);
        const champion = world.has(e, Unit);
        const kind = champion ? worst(own.get(side)) ?? strongest(world, ctx, side, t.x, t.z, world.req(e, Unit).def.sight + SEEK) : worst(order.get(side));
        if (kind) challenge(world, ctx, e, side, kind, champion, world.time + def.every + HOLD_SLACK);
      }
    },
  };
}

/** `maker` challenges `kind`: it (if a champion) and its side's units under its banners take it up. */
function challenge(world: World, ctx: SimContext, maker: Entity, side: number, kind: string, champion: boolean, until: number): void {
  const t = world.req(maker, Transform);
  ctx.events.emit('challenge', { x: t.x, y: t.y, z: t.z, faction: side, kind });
  const take = (e: Entity, guard: Entity | undefined): void => {
    const c = world.get(e, Challenge);
    if (c) {
      c.kind = kind;
      c.until = until;
      c.at = world.time;
      c.guard = guard;
    } else world.add(e, Challenge, { kind, until, at: world.time, guard });
  };
  if (champion) take(maker, undefined);
  // Who's under a banner of this side.
  const banners: { x: number; z: number; r: number }[] = [];
  for (const e of world.query(Unit, Transform, Faction)) {
    const r = world.req(e, Unit).def.banner;
    if (r === undefined || world.req(e, Faction).id !== side || (world.get(e, Health)?.hp ?? 1) <= 0) continue;
    const bt = world.req(e, Transform);
    banners.push({ x: bt.x, z: bt.z, r });
  }
  const heard = new Set<Entity>();
  for (const b of banners) {
    ctx.grid.forEachNear(b.x, b.z, b.r, (e) => {
      if (e === maker || !world.has(e, Ai) || !world.has(e, Unit) || world.has(e, Building)) return;
      if (world.req(e, Faction).id !== side) return;
      heard.add(e);
    });
  }
  for (const e of [...heard].sort((a, b) => a - b)) {
    const u = world.req(e, Transform);
    const near = champion && D.sq(u.x - t.x) + D.sq(u.z - t.z) < GUARD * GUARD;
    take(e, near ? maker : undefined);
  }
  // Gold flares over the nearest few of the challenged.
  const marked: { e: Entity; d: number }[] = [];
  for (const e of world.query(Unit, Transform, Faction)) {
    if (world.req(e, Unit).def.id !== kind || !enemyUnit(world, ctx, side, e)) continue;
    const p = world.req(e, Transform);
    marked.push({ e, d: D.sq(p.x - t.x) + D.sq(p.z - t.z) });
  }
  marked.sort((a, b) => a.d - b.d || a.e - b.e);
  for (const { e } of marked.slice(0, FLARES)) {
    const p = world.req(e, Transform);
    ctx.events.emit('challenged', { x: p.x, y: p.y, z: p.z, faction: side });
  }
}
