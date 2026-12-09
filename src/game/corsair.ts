import { Entity, System, World } from '../core/ecs';
import { Ai, Armed, Arsenal, Boarder, Carrier, FallingBack, Faction, Health, Mover, Pinned, Transform, Unit } from './components';
import { SimContext } from './context';
import { hackable } from './hacking';
import type { UnitId } from './units';
import * as D from '../core/dmath';

/*
 * Corsair: harpoons and boarding.
 *
 * A harpoon (WeaponDef.harpoon) that lands on an enemy vehicle pins it: a
 * cable runs from the harpoon truck to it, and it can barely move for a few
 * seconds, or until the truck that holds it dies. Boarding crews
 * (UnitDef.boards) run at enemy vehicles that are pinned or badly hurt,
 * climb aboard, and if the vehicle's health is below the crew's line when
 * they've finished (`time` seconds alongside it), it's Corsair's for good:
 * it turns Corsair colours and fights for its new side, and the crew stays
 * aboard as its crew. Above the line they keep at it. Super units, carriers,
 * engineers and outpost guards can't be boarded (the same as hacking, see
 * hacking.ts).
 *
 * Crews ride in on boarding buggies (UnitDef.carries with `boarding`), which
 * keep back behind the harpoon trucks until a vehicle is worth taking, then
 * run the crew in and drop it alongside (systems/carriers.ts); a crew whose
 * buggy is wrecked under it jumps clear and goes on on foot.
 *
 * Prizes count in the normal unit cap, so a capture can push the side over
 * it, and then it builds nothing more of that kind until it's back under
 * (see caps.ts).
 */

/** How much of its speed a pinned vehicle keeps. */
export const PIN_PACE = 0.08;
/** How far a boarding crew looks for something to board, and how often. */
const LOOK = 18;
const LOOK_EVERY = 0.6;
/** Crews go for vehicles under this many times their health line, or pinned ones. */
const WOUNDED = 1.2;
/** Gap (edge to edge) at which a crew is alongside and climbing aboard. */
const ALONGSIDE = 1.5;
/** Seconds between the cable's drawn pulses. */
const CABLE_EVERY = 0.25;

/** Pin a vehicle with a harpoon from `from`, for `seconds`. */
export function pin(world: World, ctx: SimContext, target: Entity, from: Entity | undefined, faction: number, seconds: number): void {
  if (!hackable(world, target) || !ctx.sides.hostile(faction, world.req(target, Faction).id)) return;
  const until = world.time + seconds;
  const had = world.get(target, Pinned);
  if (had && had.until >= until) return;
  world.add(target, Pinned, { until, by: from ?? null, cableAt: 0 });
}

/** Whether `e` can be boarded by side `faction` now. */
function boardable(world: World, ctx: SimContext, e: Entity, faction: number): boolean {
  return world.isAlive(e) && hackable(world, e) && ctx.sides.hostile(faction, world.req(e, Faction).id);
}

/** Take a vehicle for `faction` for good: new colours, a fresh mind, and it fights for its new side. */
function capture(world: World, ctx: SimContext, e: Entity, faction: number): void {
  const f = world.req(e, Faction);
  const was = f.id;
  f.id = faction;
  const t = world.req(e, Transform);
  const ai = world.get(e, Ai);
  if (ai) {
    // A squad of its own (see newSquad in spawn.ts, not imported here to keep spawn.ts out of an import cycle).
    ai.squad = ctx.squads++;
    ai.objectiveX = t.x;
    ai.objectiveZ = t.z;
    ai.target = -1;
    ai.threat = null;
    ai.escort = null;
    ai.lane = 0;
    ai.laneAttack = -1;
  }
  world.remove(e, Pinned);
  world.remove(e, FallingBack);
  const m = world.get(e, Mover);
  if (m) {
    m.targetX = null;
    m.targetZ = null;
    m.nav.path = null;
  }
  // Everyone looks again: friends and enemies have swapped round.
  const retarget = (a: Armed) => {
    a.target = null;
    a.nextTargetAt = world.time;
    a.burstLeft = 0;
  };
  for (const other of world.query(Armed)) {
    const a = world.req(other, Armed);
    if (a.target === e || other === e) retarget(a);
    for (const arm of world.get(other, Arsenal)?.arms ?? []) if (arm.target === e || other === e) retarget(arm);
  }
  ctx.events.emit('boarded', { entity: e, x: t.x, y: t.y, z: t.z, faction, from: was });
}

export function corsairSystem(ctx: SimContext): System {
  return {
    name: 'corsair',
    update(world, dt) {
      // Harpoon cables: let go when the time's up or the truck holding it is gone.
      for (const e of world.query(Pinned, Transform)) {
        const p = world.req(e, Pinned);
        const holder = p.by !== null && world.isAlive(p.by) && world.has(p.by, Unit) ? p.by : null;
        if (world.time >= p.until || (p.by !== null && holder === null) || !world.has(e, Unit)) {
          world.remove(e, Pinned);
          continue;
        }
        if (holder !== null && world.time >= p.cableAt) {
          p.cableAt = world.time + CABLE_EVERY;
          const a = world.req(holder, Transform);
          const b = world.req(e, Transform);
          ctx.events.emit('cable', { fx: a.x, fy: a.y + 1, fz: a.z, x: b.x, y: b.y + 0.6, z: b.z });
        }
      }
      // Boarding crews, and boarding buggies with a crew aboard (who look the same way, for the crew).
      for (const e of world.query(Boarder, Unit, Transform, Faction)) {
        const def = world.req(e, Unit).def;
        const carried = def.carries?.boarding ? ctx.units[def.carries.squad[0].unit as UnitId]?.boards : undefined;
        const rule = def.boards ?? carried;
        if (!rule || !world.has(e, Ai)) continue;
        const b = world.req(e, Boarder);
        if (carried && !world.get(e, Carrier)?.loaded) {
          b.prey = null;
          continue;
        }
        const faction = world.req(e, Faction).id;
        const t = world.req(e, Transform);
        if (b.prey !== null && !boardable(world, ctx, b.prey, faction)) {
          b.prey = null;
          b.aboard = 0;
        }
        if (b.prey === null && world.time >= b.lookAt) {
          b.lookAt = world.time + LOOK_EVERY;
          let best = Infinity;
          ctx.grid.forEachNear(t.x, t.z, LOOK, (other, d2) => {
            if (d2 >= best || !boardable(world, ctx, other, faction)) return;
            const h = world.req(other, Health);
            // A crew on foot goes for anything pinned or near its line; a buggy waits for one that's pinned or already beaten.
            if (!world.has(other, Pinned) && h.hp > h.max * rule.below * (carried ? 1 : WOUNDED)) return;
            best = d2;
            b.prey = other;
          });
          b.aboard = 0;
        }
        // A buggy only runs its crew in; carriers.ts drops them alongside.
        if (b.prey === null || carried) continue;
        const pt = world.req(b.prey, Transform);
        const gap = D.hypot(pt.x - t.x, pt.z - t.z) - (world.get(b.prey, Unit)?.def.radius ?? 1) - world.req(e, Unit).def.radius;
        if (gap > ALONGSIDE) {
          b.aboard = 0;
          continue;
        }
        b.aboard += dt;
        if (b.aboard < rule.time) continue;
        const h = world.req(b.prey, Health);
        if (h.hp <= h.max * rule.below) {
          capture(world, ctx, b.prey, faction);
          // The crew stays aboard as the prize's crew.
          world.destroy(e);
        } else b.aboard = rule.time * 0.5;
      }
    },
  };
}
