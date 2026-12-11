import { Entity, System, World } from '../core/ecs';
import { Building, Cargo, Construction, Faction, Magazine, Transform, Unit } from './components';
import { SimContext } from './context';
import type { UnitDef } from './units';
import * as D from '../core/dmath';

/*
 * Ground ammunition (UnitDef.magazine): a unit that carries it has so many
 * trigger pulls of its main gun. Well supplied (over half full) it fires
 * faster than its weapon's cooldown says; running low (under a quarter) it
 * fires slower; and once it's nearly dry it breaks off and drops back to
 * the nearest thing of its side that resupplies (a supply truck or dump,
 * UnitDef/BuildingDef.resupplies), or its base if it has none, fighting
 * only what it passes (see systems/ai.ts), and goes back once it's full.
 *
 * Resupply is a ring round the resupplier: every unit of its side with a
 * magazine inside it is topped up, fighting or not, so trucks that keep up
 * with the line keep the guns fed, and a watcher sees units drop back to
 * the trucks when they don't. Anything can use it; Quartermaster is built
 * on it.
 *
 * A resupplier with a `load` (a supply truck, see the Cargo component) has
 * only so many rounds to hand out: once they're gone it drives back to the
 * nearest dump of its side (a building that resupplies) or its base, loads
 * up there, and goes back out, so the trucks shuttle between the dumps and
 * the line, and a dump put up near the front shortens the trip.
 */

/** Share of a magazine under which a unit breaks off to resupply. */
export const DRY = 0.15;
/** Share it goes back to the fight at. */
const FULL = 0.95;
/** Over this share it fires at its `fed` rate. */
const WELL_FED = 0.5;
/** Under this share it fires slower, by LOW_RATE. */
const RUNNING_LOW = 0.25;
const LOW_RATE = 0.7;
/** How close to its base a unit has to be to be resupplied there, and how fast (rounds a second). */
const BASE_REACH = 12;
const BASE_RATE = 2;
/** How many times faster than it hands rounds out a truck loads up at a dump or at home. */
const LOAD_PACE = 4;

/** What a unit's weapon cooldown is multiplied by for how full its magazine is: below 1 is faster. */
export function magazineCooldown(m: Magazine, def: UnitDef): number {
  const share = m.left / m.max;
  if (share > WELL_FED) return 1 / (def.magazine?.fed ?? 1);
  if (share < RUNNING_LOW) return 1 / LOW_RATE;
  return 1;
}

/** Spends one round; returns false (and fires nothing) when it's empty. */
export function spendRound(m: Magazine): boolean {
  if (m.left < 1) return false;
  m.left--;
  if (m.left <= m.max * DRY) m.resupplying = true;
  return true;
}

/**
 * Where a side's units go to be resupplied: the nearest thing of its side
 * that resupplies, else its base. `depots`: only buildings (where a supply
 * truck loads up), and none that are trucks themselves.
 */
export function supplyPoint(world: World, ctx: SimContext, faction: number, x: number, z: number, depots = false): { x: number; z: number } {
  let best = Infinity;
  let at: { x: number; z: number } | null = null;
  const consider = (e: Entity): void => {
    if (world.req(e, Faction).id !== faction) return;
    const t = world.req(e, Transform);
    const d = D.hypot(t.x - x, t.z - z);
    if (d < best) {
      best = d;
      at = { x: t.x, z: t.z };
    }
  };
  if (!depots) for (const e of world.query(Unit, Transform, Faction)) if (world.req(e, Unit).def.resupplies && !world.get(e, Cargo)?.reloading) consider(e);
  for (const e of world.query(Building, Transform, Faction)) if (world.req(e, Building).def.resupplies && !world.has(e, Construction)) consider(e);
  return at ?? ctx.field.baseSites[faction] ?? { x, z };
}

/** Topping up magazines round resuppliers and at home, and sending dry units back. */
export function magazineSystem(ctx: SimContext): System {
  const refill = (world: World, e: Entity, amount: number): void => {
    const m = world.req(e, Magazine);
    m.left = Math.min(m.max, m.left + amount);
    if (m.resupplying && m.left >= m.max * FULL) m.resupplying = false;
  };
  const ring = (world: World, from: Entity, faction: number, radius: number, rate: number, dt: number): void => {
    const t = world.req(from, Transform);
    const cargo = world.get(from, Cargo);
    if (cargo?.reloading) return;
    ctx.grid.forEachNear(t.x, t.z, radius, (other) => {
      if (other === from || world.get(other, Faction)?.id !== faction) return;
      const m = world.get(other, Magazine);
      if (m && m.left < m.max) {
        const give = cargo ? Math.min(rate * dt, cargo.left, m.max - m.left) : rate * dt;
        refill(world, other, give);
        if (cargo) cargo.left -= give;
      }
      // A dump (no load of its own) also loads trucks.
      const truck = cargo ? undefined : world.get(other, Cargo);
      if (truck && truck.left < truck.max) {
        truck.left = Math.min(truck.max, truck.left + rate * LOAD_PACE * dt);
        if (truck.left >= truck.max) truck.reloading = false;
      }
    });
    if (cargo && cargo.left <= 0) {
      cargo.left = 0;
      cargo.reloading = true;
    }
  };
  return {
    name: 'magazines',
    update(world, dt) {
      let any = false;
      for (const e of world.query(Magazine, Transform, Faction)) {
        any = true;
        // Home is always a place to fill up.
        const m = world.req(e, Magazine);
        if (m.left >= m.max) continue;
        const t = world.req(e, Transform);
        const home = ctx.field.baseSites[world.req(e, Faction).id];
        if (home && D.sq(home.x - t.x) + D.sq(home.z - t.z) < BASE_REACH * BASE_REACH) refill(world, e, BASE_RATE * dt);
      }
      // Trucks load up at home too.
      for (const e of world.query(Cargo, Transform, Faction)) {
        any = true;
        const c = world.req(e, Cargo);
        if (c.left >= c.max) continue;
        const t = world.req(e, Transform);
        const home = ctx.field.baseSites[world.req(e, Faction).id];
        const rate = world.req(e, Unit).def.resupplies?.rate ?? 1;
        if (home && D.sq(home.x - t.x) + D.sq(home.z - t.z) < BASE_REACH * BASE_REACH) {
          c.left = Math.min(c.max, c.left + rate * LOAD_PACE * dt);
          if (c.left >= c.max) c.reloading = false;
        }
      }
      if (!any) return;
      for (const e of world.query(Unit, Transform, Faction)) {
        const r = world.req(e, Unit).def.resupplies;
        if (r) ring(world, e, world.req(e, Faction).id, r.radius, r.rate, dt);
      }
      for (const e of world.query(Building, Transform, Faction)) {
        const r = world.req(e, Building).def.resupplies;
        if (r && !world.has(e, Construction)) ring(world, e, world.req(e, Faction).id, r.radius, r.rate, dt);
      }
    },
  };
}
