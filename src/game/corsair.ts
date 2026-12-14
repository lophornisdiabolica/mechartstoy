import { Entity, System, World } from '../core/ecs';
import { bodyOf } from './segments';
import { Ai, Armed, Arsenal, Boarder, BoardFight, Carrier, FallingBack, Faction, Health, Mover, Pinned, Transform, Unit } from './components';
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
 * (UnitDef.boards) run at enemy vehicles that are pinned or badly hurt
 * and climb in, out of reach of the guns outside. Inside they fight the
 * vehicle's own crew (BoardFight): every boarder inside pushes the
 * takeover on, and the defenders throw one out dead every so often, faster
 * the healthier the vehicle is. A crew of three takes a vehicle at about
 * its health line (`below`) or under; a fresh one needs a second crew in
 * with them. While the fight goes on the vehicle barely moves and its guns
 * fire slowly, and the boarders' own side holds its fire on it (see
 * targeting.ts). If they win it's Corsair's for good: it turns Corsair
 * colours and fights for its new side, and the survivors stay aboard as its
 * crew. If it's wrecked under them they jump clear (carriers.ts bailOut,
 * from death.ts). Super units, carriers,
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
/** Gap (edge to edge) at which a crew is alongside, and how long it takes to climb in. */
const ALONGSIDE = 1.5;
const CLIMB = 0.6;
/** Boarders in a full crew: a full crew pushes a takeover on at 1 a second. */
const FULL_CREW = 3;
/** Seconds between the defenders throwing a boarder out, at the crew's health line (more often above it, less below). */
const REPEL = 3.1;
/** How long a fight aboard holds the vehicle and slows its guns each tick it's refreshed, and how slow they fire. */
const FIGHT_HOLD = 0.4;
const FIGHT_FIRE_PACE = 0.35;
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
  // A segmented creature is taken whole (see segments.ts).
  for (const part of bodyOf(world, e)) world.req(part, Faction).id = faction;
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
  const body = new Set(bodyOf(world, e));
  for (const other of world.query(Armed)) {
    const a = world.req(other, Armed);
    if (body.has(a.target as Entity) || body.has(other)) retarget(a);
    for (const arm of world.get(other, Arsenal)?.arms ?? []) if (body.has(arm.target as Entity) || body.has(other)) retarget(arm);
  }
  ctx.events.emit('boarded', { entity: e, x: t.x, y: t.y, z: t.z, faction, from: was });
}

/** One boarder thrown out dead by the vehicle's crew. */
function repelled(world: World, ctx: SimContext, v: Entity, fight: BoardFight): void {
  const man = fight.crewIds.pop();
  const def = ctx.units[fight.unit as UnitId];
  if (man === undefined || !def) return;
  const t = world.req(v, Transform);
  const by = world.get(v, Unit)?.def.id ?? 'crew';
  ctx.events.emit('unitDestroyed', { entity: man, x: t.x, y: t.y, z: t.z, def, faction: fight.faction, killer: { source: by, faction: world.req(v, Faction).id } });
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
            // ...or one their own side is already fighting aboard, to back them up.
            const backUp = world.get(other, BoardFight)?.faction === faction;
            if (!backUp && !world.has(other, Pinned) && h.hp > h.max * rule.below * (carried ? 1 : WOUNDED)) return;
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
        // Over the side and in: out of the world until the fight's settled.
        b.aboard += dt;
        if (b.aboard < CLIMB) continue;
        const fight = world.get(b.prey, BoardFight);
        if (fight && fight.faction === faction) {
          fight.crewIds.push(e);
        } else {
          world.add(b.prey, BoardFight, { faction, crewIds: [e], unit: def.id, progress: 0, repel: 0 });
        }
        world.destroy(e);
      }
      // Fights aboard.
      for (const v of world.query(BoardFight, Health, Faction)) {
        const fight = world.req(v, BoardFight);
        const rule = ctx.units[fight.unit as UnitId]?.boards;
        const h = world.req(v, Health);
        if (!rule || h.hp <= 0 || fight.crewIds.length === 0 || !boardable(world, ctx, v, fight.faction)) {
          // Wrecked (death.ts lets the crew jump clear), or nothing left to fight for.
          if (h.hp > 0) world.remove(v, BoardFight);
          continue;
        }
        const f = Math.min(1, Math.max(0.05, h.hp / h.max));
        fight.progress += (dt * fight.crewIds.length) / FULL_CREW;
        // A full crew needs `time` seconds on a wreck, and three times that on a fresh vehicle.
        if (fight.progress >= rule.time * (1 + 2 * f)) {
          capture(world, ctx, v, fight.faction);
          world.remove(v, BoardFight);
          continue;
        }
        fight.repel += dt;
        if (fight.repel >= (REPEL * rule.below) / f) {
          fight.repel = 0;
          repelled(world, ctx, v, fight);
          if (fight.crewIds.length === 0) {
            world.remove(v, BoardFight);
            continue;
          }
        }
        // Held up while it's fought over: it barely moves, and its guns fire slowly.
        pin(world, ctx, v, undefined, fight.faction, FIGHT_HOLD);
        const until = world.time + FIGHT_HOLD;
        const slow = (a: Armed) => {
          if ((a.jammed ?? 0) > until) return;
          a.jammed = until;
          a.jamPace = FIGHT_FIRE_PACE;
        };
        const armed = world.get(v, Armed);
        if (armed) slow(armed);
        for (const arm of world.get(v, Arsenal)?.arms ?? []) slow(arm);
      }
    },
  };
}
