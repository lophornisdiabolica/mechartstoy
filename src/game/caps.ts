import { World } from '../core/ecs';
import { Building, Chain, Faction, Guard, Unit } from './components';
import { SimContext } from './context';
import { outpostBonus, outpostsHeldBy } from './outposts';
import { UnitCategory, UnitDef } from './units';
import { doctrineOf } from './doctrines';

/**
 * Unit caps. Each side has a cap per category (infantry, vehicles, aircraft,
 * super units) rather than one for its whole army, so production that's full in
 * one category keeps building the others. Super units are rare on purpose:
 * a small cap of their own and a slow mech bay. With the outpost gate on
 * (off by default, see BattleSettings.armies.superGate), a side on a map with
 * outposts can only build them while it holds at least one. Losing every
 * outpost doesn't take existing super units away; it just stops new ones.
 *
 * The super cap can grow during a battle (see SuperGrowth), so a long battle
 * or a big map ends with more than one on the field.
 */

export const CATEGORIES: UnitCategory[] = ['infantry', 'vehicle', 'air', 'super'];

/** Cap used per category; `fleet` counts units with a cap of their own (UnitDef.fleet) by type. */
/** `remnant`: the part of the super cap taken by super trains that have lost cars (see trainShare). */
export type CategoryCounts = Record<UnitCategory, number> & { fleet?: Record<string, number>; remnant?: number };

/**
 * Units alive per side and category. Outpost guards don't count: they stay
 * at their outpost and aren't part of the army. A building with
 * `superSlot` (a Keep that has set down) counts as a super unit.
 */
export function countByCategory(world: World, sides: number): CategoryCounts[] {
  const out: CategoryCounts[] = Array.from({ length: sides }, () => ({ infantry: 0, vehicle: 0, air: 0, super: 0 }));
  for (const e of world.query(Unit, Faction)) {
    const f = world.req(e, Faction).id;
    if (f < 0 || world.has(e, Guard)) continue;
    const def = world.req(e, Unit).def;
    // Boats are berthed rather than capped (see BOAT_BERTHS), so they don't crowd out the land army,
    // and so are flagships (see isFlagship); engineers aren't the army.
    if (isBoat(def) || isFlagship(def) || def.builds) continue;
    if (def.fleet) {
      const fleet = (out[f].fleet ??= {});
      fleet[def.id] = (fleet[def.id] ?? 0) + 1;
      continue;
    }
    const share = trainShare(world, e, def);
    out[f][def.category] += share ?? capCost(def);
    if (share !== null && share < capCost(def) - 1e-9) out[f].remnant = (out[f].remnant ?? 0) + share;
  }
  // A super unit that has set down as a building (Bulwark's Keep) still takes its slot.
  for (const e of world.query(Building, Faction)) {
    const f = world.req(e, Faction).id;
    if (f >= 0 && f < sides && world.req(e, Building).def.superSlot) out[f].super += 1;
  }
  return out;
}

/**
 * A super train whose cars go with its front (UnitDef.chain.perish) takes
 * its slot by the car: a whole one takes all of it, one that's lost cars
 * only their share, so the next can be started once a car is gone.
 */
function trainShare(world: World, e: number, def: UnitDef): number | null {
  const chain = def.chain;
  if (!chain?.perish) return null;
  const running = 1 + (world.get(e, Chain)?.segs.length ?? 0);
  return (capCost(def) * running) / (1 + (chain.count ?? chain.cars.length));
}

/** How much of its category's cap a unit takes (see UnitDef.capCost). */
export function capCost(def: UnitDef): number {
  // A unit with a cap of its own (UnitDef.fleet) takes none of its category's.
  return def.fleet ? 0 : (def.capCost ?? 1);
}

/**
 * Boats a side can have afloat at once (times its strength; see
 * Sides.strength). Boats can only fight near water, so instead of taking
 * vehicle cap from the land army they have a small limit of their own; a
 * dock with every berth full builds its dry-land stand-in instead (see
 * ProductionEntry.ifDry).
 */
export const BOAT_BERTHS = 6;

export function isBoat(def: UnitDef): boolean {
  return def.category !== 'super' && def.move === 'naval';
}

/**
 * A naval super unit (Tidewater's Dreadnought). It only fights from the
 * water, so it has a berth of its own rather than taking the super cap from
 * the land one: as many afloat as the side's super cap, besides those.
 */
export function isFlagship(def: UnitDef): boolean {
  return def.category === 'super' && def.move === 'naval';
}

/** Flagships afloat per side. */
export function countFlagships(world: World, sides: number): number[] {
  const out = new Array<number>(sides).fill(0);
  for (const e of world.query(Unit, Faction)) {
    const f = world.req(e, Faction).id;
    if (f >= 0 && f < sides && !world.has(e, Guard) && isFlagship(world.req(e, Unit).def)) out[f]++;
  }
  return out;
}

/** Whether a side has room for another flagship (and holds the outpost super units need, with the gate on). */
export function flagshipFree(ctx: SimContext, flagships: number[], faction: number): boolean {
  return flagships[faction] < capFor(ctx, faction, 'super') && superPermitted(ctx, faction);
}

/** Boats afloat per side. */
export function countBoats(world: World, sides: number): number[] {
  const out = new Array<number>(sides).fill(0);
  for (const e of world.query(Unit, Faction)) {
    const f = world.req(e, Faction).id;
    if (f >= 0 && isBoat(world.req(e, Unit).def)) out[f]++;
  }
  return out;
}

/** Whether a side has a free berth for another boat. */
export function berthFree(ctx: SimContext, boats: number[], faction: number): boolean {
  return boats[faction] < Math.round(BOAT_BERTHS * ctx.sides.strength[faction]);
}

/** The super cap from its base, after it's grown (see SuperGrowth). */
function superCap(ctx: SimContext, faction: number, base: number): number {
  switch (ctx.settings.armies.superGrowth) {
    case 'none':
      return base;
    case 'tide':
      // The tide ramp's level runs 0 to 2, so the cap reaches 3× the base when it tops out.
      return Math.floor(base * (1 + ctx.escalation.tide) + 1e-6);
    case 'outposts':
      return base + Math.max(0, outpostsHeldBy(ctx, faction) - 1);
  }
}

/** A side's cap for one category, after its doctrine's lean and its strength (smaller teams get bigger armies; see Sides.strength). */
export function capFor(ctx: SimContext, faction: number, category: UnitCategory): number {
  const base = ctx.settings.armies.caps[category] * (doctrineOf(ctx, faction).caps[category] ?? 1);
  const cap = category === 'super' ? superCap(ctx, faction, base) : base;
  // Airstrips make room for more aircraft (unless aircraft are off altogether).
  const strips = category === 'air' && base > 0 ? outpostBonus(ctx, faction, 'airCap') : 0;
  const mods = ctx.mods?.[faction];
  return Math.round(cap * ctx.sides.strength[faction] * (mods ? mods.cap(category) : 1) + strips);
}

/** A side's whole army cap: every category's cap added up. */
export function armyCap(ctx: SimContext, faction: number): number {
  return CATEGORIES.reduce((s, c) => s + capFor(ctx, faction, c), 0);
}

/** Whether a side may build super units right now: with the gate on and outposts on the map, only while it holds one. */
export function superPermitted(ctx: SimContext, faction: number): boolean {
  return !ctx.settings.armies.superGate || ctx.outposts.length === 0 || outpostsHeldBy(ctx, faction) > 0;
}

/** Whether a side has room for one more of this unit (and, for a super unit, the outpost it needs). */
export function canBuild(ctx: SimContext, counts: CategoryCounts[], faction: number, def: UnitDef): boolean {
  if (def.fleet) return (counts[faction].fleet?.[def.id] ?? 0) < Math.max(1, Math.round(def.fleet * ctx.sides.strength[faction]));
  if (counts[faction][def.category] >= capFor(ctx, faction, def.category)) return false;
  // Railhead keeps only so many trains (see railhead.ts).
  if (def.rides && def.category !== 'super' && !ctx.tracks.roomFor(faction)) return false;
  return def.category !== 'super' || superPermitted(ctx, faction);
}
