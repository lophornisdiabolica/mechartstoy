import { Entity, System, World } from '../core/ecs';
import { Ai, Faction, Health, Mover, Transform, Unit } from './components';
import { SimContext } from './context';
import * as D from '../core/dmath';

/*
 * The Long Gun (a boss's sandbox doctrine): a great gun on a turntable
 * behind its base that fires right across the field, but only where its
 * spotters can see.
 *
 * Its super (UnitDef.emplaced) crawls out of the mech bay to a turntable
 * spot behind the base (turntableSpot: clear ground on the far side of the
 * base from the middle of the map, off any planned track) and sets down
 * there for good: it answers to nobody (no AI, so the Commander never sends
 * it anywhere), and this system holds it in place, so nothing shoves it.
 * If it can't get there within SETTLE_BY seconds it sets down where it is.
 *
 * Its gun outranges its crew's sight many times over, so the usual
 * spotting rule (systems/targeting.ts) does the rest: it fires only at what
 * an allied spotter sees (its observer walkers, scout copters and the comms
 * masts its engineers put up). The spotters march with the army, so the
 * Gun backs the front instead of shelling bases from the start, and killing
 * them blinds it. Its turret turns very slowly, so a flank it isn't facing
 * has time.
 *
 * It picks its shell by what it's firing at (WeaponDef.shells, see
 * volleyFor in systems/targeting.ts): red airburst at soldiers, white
 * armour-piercing at vehicles and buildings, green flak at aircraft, each
 * told apart in flight by its tracer. Its little brothers (short rail guns
 * from the rail yard, on Railhead's track) pick their shells the same way.
 */

/** Seconds a newly built Gun has to reach its turntable spot before it sets down where it is. */
const SETTLE_BY = 45;
/** How close to the spot counts as there. */
const ARRIVED = 0.8;
/** Distances behind the base's middle tried for the spot, and bearings off straight back. */
const BACK = [10, 12, 8, 14, 16, 6];
const BEARINGS = [0, 0.45, -0.45, 0.9, -0.9, 1.35, -1.35];
/** Room kept round the Gun beyond its own radius, so it doesn't sit hard against a building. */
const ROOM = 1.5;

interface Gun {
  entity: Entity;
  x: number;
  z: number;
  /** Set down: held in place. */
  set: boolean;
  /** When it has to have set down by. */
  by: number;
}

/** Clear ground behind a side's base for its Gun, or null if there's none. */
export function turntableSpot(ctx: SimContext, faction: number, radius: number): { x: number; z: number } | null {
  const site = ctx.field.baseSites[faction];
  if (!site) return null;
  const len = D.hypot(site.x, site.z);
  // Straight back is away from the middle of the map (bases sit round the edge).
  const bx = len > 1e-6 ? site.x / len : -1;
  const bz = len > 1e-6 ? site.z / len : 0;
  const nav = ctx.navs.land;
  for (const back of BACK) {
    for (const b of BEARINGS) {
      const c = D.cos(b);
      const s = D.sin(b);
      const x = site.x + (bx * c - bz * s) * back;
      const z = site.z + (bx * s + bz * c) * back;
      if (!ctx.field.contains(x, z, radius + 2) || ctx.field.isWater(x, z)) continue;
      if (!nav.terrainAllowsAt(x, z) || !nav.fitsAt(x, z, radius + ROOM)) continue;
      if (ctx.tracks.crosses(ctx, faction, x, z, radius + ROOM)) continue;
      return { x, z };
    }
  }
  return null;
}

export function longGunSystem(ctx: SimContext): System {
  const guns: Gun[] = [];
  const fresh: Entity[] = [];
  ctx.events.on('spawned', (ev) => {
    if (ev.def.emplaced) fresh.push(ev.entity);
  });
  return {
    name: 'longGun',
    update(world: World) {
      for (const e of fresh.splice(0)) {
        if (!world.isAlive(e)) continue;
        // It answers to nobody: this system drives it to its spot and holds it there.
        world.remove(e, Ai);
        const t = world.req(e, Transform);
        const def = world.req(e, Unit).def;
        const spot = turntableSpot(ctx, world.req(e, Faction).id, def.radius) ?? { x: t.x, z: t.z };
        guns.push({ entity: e, x: spot.x, z: spot.z, set: false, by: world.time + SETTLE_BY });
      }
      for (let k = guns.length - 1; k >= 0; k--) {
        const g = guns[k];
        if (!world.isAlive(g.entity) || (world.get(g.entity, Health)?.hp ?? 0) <= 0) {
          guns.splice(k, 1);
          continue;
        }
        const t = world.req(g.entity, Transform);
        const m = world.req(g.entity, Mover);
        if (!g.set) {
          if (D.hypot(g.x - t.x, g.z - t.z) > ARRIVED && world.time < g.by) {
            m.targetX = g.x;
            m.targetZ = g.z;
            continue;
          }
          // Set down: here for good.
          g.set = true;
          g.x = t.x;
          g.z = t.z;
          m.speed = 0;
          m.targetX = m.targetZ = null;
        }
        t.x = g.x;
        t.z = g.z;
      }
    },
  };
}
