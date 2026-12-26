import { Entity, System, World } from '../core/ecs';
import { Building, Construction, Faction, Health, Mover, Targetable, Transform, Unit } from './components';
import { SimContext } from './context';
import { spawnBuilding, spawnUnit } from './spawn';
import { spawnSpot } from './systems/production';
import { BuildingId } from './buildings';
import { UnitDef, UnitId } from './units';
import { MOVE_RULES } from '../world/moveClasses';
import * as D from '../core/dmath';

/*
 * Bulwark: works that move forward and stay put.
 *
 * The bunkers themselves are an engineers' job (the bunker leapfrog in
 * commander/engineers.ts): each new prefab bunker goes a step beyond the
 * furthest one standing, toward the enemy, up to just behind the army's
 * front. This module does the rest:
 *
 * - Crews. No unit is ever "in" a building, so a bunker's crew is drawn at
 *   its slits, and when the bunker is destroyed BuildingDef.crew bolts out
 *   of it as ordinary soldiers, who join the army.
 * - The Keep (UnitDef.settles). It drives with the army like any super
 *   unit; on its side's push, once an enemy comes within `near` of it, away from home, it sets
 *   down where it stands and unfolds into its fortress (a building that
 *   goes up over `time` seconds, coming up to the share of health it drove
 *   in with) and never packs up again. Set down, it no longer takes the
 *   super slot, so the mech bay builds the next Keep, which drives out
 *   past the forts and sets down further on: the Keeps leapfrog like the
 *   bunkers. A side has at most `most` forts standing, each at least
 *   `apart` from the others; a Keep that can't set down (the side has its
 *   forts, or it's beside one) goes on with the army as a mobile super.
 */

/** Seconds between looks at whether a Keep should set down. */
const TICK = 0.5;
/** A Keep doesn't set down nearer home than the base's edge plus this: it goes out to the front first. */
const PAST_HOME = 10;
/** How far a bolting crew scatters from the bunker. */
const SCATTER = 1.6;

export function bulwarkSystem(ctx: SimContext): System {
  const bolting: { x: number; z: number; faction: number; unit: UnitId; count: number }[] = [];
  ctx.events.on('buildingDestroyed', (ev) => {
    const crew = ev.def.crew;
    if (crew && ev.faction >= 0) bolting.push({ x: ev.x, z: ev.z, faction: ev.faction, unit: crew.unit, count: crew.count });
  });
  let acc = 0;
  return {
    name: 'bulwark',
    update(world, dt) {
      for (const b of bolting) boltOut(world, ctx, b.x, b.z, b.faction, b.unit, b.count);
      bolting.length = 0;
      acc += dt;
      if (acc < TICK) return;
      acc = 0;
      for (const e of world.query(Unit, Faction, Transform)) {
        const settles = world.req(e, Unit).def.settles;
        if (settles) settle(world, ctx, e, settles);
      }
    },
  };
}

/** A broken bunker's crew running out of it, each a little way off its middle. */
function boltOut(world: World, ctx: SimContext, x: number, z: number, faction: number, unit: UnitId, count: number): void {
  if (ctx.sides.eliminated[faction]) return;
  const def = ctx.units[unit];
  for (let k = 0; k < count; k++) {
    const a = (k / count) * Math.PI * 2 + 0.7;
    const spot = spawnSpot(ctx, x + D.cos(a) * SCATTER, z + D.sin(a) * SCATTER, def.radius, def.move);
    if (spot) spawnUnit(world, ctx, def, faction, spot.x, spot.z);
  }
}

/** A Keep sets down where it stands if an enemy is near and it's out past home. */
function settle(world: World, ctx: SimContext, e: Entity, settles: NonNullable<UnitDef['settles']>): void {
  const faction = world.req(e, Faction).id;
  if (faction < 0) return;
  const t = world.req(e, Transform);
  const home = ctx.field.baseSites[faction];
  if (home && D.hypot(t.x - home.x, t.z - home.z) < home.radius + PAST_HOME) return;
  // Only on a push: a fort marks ground taken, so a Keep defending at home fights on its tracks.
  if (!ctx.offensive.attacking(faction, world.time)) return;
  if (!enemyWithin(world, ctx, e, faction, settles.near)) return;
  const into = ctx.buildings[settles.into as BuildingId];
  if (!into) return;
  // At most `most` forts, none within `apart` of another: a Keep beside one goes on to the next spot.
  let forts = 0;
  for (const b of world.query(Building, Faction, Transform)) {
    if (world.req(b, Faction).id !== faction || world.req(b, Building).def.id !== into.id) continue;
    const bt = world.req(b, Transform);
    if (++forts >= settles.most || D.hypot(bt.x - t.x, bt.z - t.z) < settles.apart) return;
  }
  if (ctx.field.isWater(t.x, t.z) || ctx.field.nearBridge(t.x, t.z, into.radius + 3)) return;
  const room = spawnSpot(ctx, t.x, t.z, into.radius + 0.4);
  if (!room || D.hypot(room.x - t.x, room.z - t.z) > 3) return;
  const h = world.get(e, Health);
  const share = h ? h.hp / h.max : 1;
  // Facing the way it was driving, toward the enemy.
  const heading = t.heading;
  world.destroy(e);
  const fort = spawnBuilding(world, ctx, into, faction, room.x, room.z, heading, true);
  const c = world.get(fort, Construction);
  if (c) c.duration = settles.time;
  const fh = world.req(fort, Health);
  // A building going up gains 70% of its health as it does: start it low enough to come up to about the share it drove in with.
  fh.hp = fh.max * Math.max(0.05, share - 0.7);
  ctx.events.emit('camp', { x: room.x, y: t.y, z: room.z, up: true });
}

/** Whether an enemy on the ground (a unit or a building) is within `reach`. */
function enemyWithin(world: World, ctx: SimContext, e: Entity, faction: number, reach: number): boolean {
  const t = world.req(e, Transform);
  let found = false;
  ctx.grid.forEachNear(t.x, t.z, reach, (other, d2) => {
    if (found || other === e || d2 > reach * reach || !world.has(other, Targetable)) return;
    const f = world.get(other, Faction);
    if (!f || !ctx.sides.hostile(faction, f.id)) return;
    const m = world.get(other, Mover);
    if (m && MOVE_RULES[m.move].flies) return;
    found = true;
  });
  return found;
}
