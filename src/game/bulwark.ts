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
 *   unit; once an enemy comes within `near` of it, away from home, it sets
 *   down where it stands and unfolds into its fortress (a building that
 *   goes up over `time` seconds, coming up to the share of health it drove
 *   in with) and never packs up again. Set down, it no longer takes the
 *   super slot, so the mech bay builds the next Keep, which drives out
 *   past the forts and sets down further on: the Keeps leapfrog like the
 *   bunkers. A side has at most `most` forts standing, each at least
 *   `apart` from the others; a Keep that can't set down (the side has its
 *   forts, or it's beside one) goes on with the army as a mobile super.
 * - The rally point. A side with forts masses just behind the furthest one
 *   (Lanes.advances), so each push sets out from the ground the last took,
 *   covered by its works, and the next Keep sets down further on.
 */

/** Seconds between looks at whether a Keep should set down. */
const TICK = 0.5;
/** A Keep doesn't set down nearer home than the base's edge plus this: it goes out to the front first. */
const PAST_HOME = 10;
/** A Keep sets down only at least this share of the way toward the nearest enemy base. */
const OUT_TOWARD = 0.15;
/**
 * Bunkers and forts don't stand within this of water or cliffs on opposite sides (see roomForWorks), so a narrow neck
 * of land or a pass is never blocked by Bulwark's own works (rugged maps' narrow water lanes
 * stalled for an hour when its line shut its own way across).
 */
export const WORKS_CLEAR = 5;
const AROUND = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [D.cos((k * Math.PI) / 4), D.sin((k * Math.PI) / 4)]);

/**
 * Whether a work of this radius here leaves the way past it open: not near a bridge, and not in a gap, with water or
 * cliffs within WORKS_CLEAR of it on roughly opposite sides (a neck or a pass). Along one shore with open land on the
 * other side is fine: that's where a line on a wet map has to stand.
 */
export function roomForWorks(ctx: SimContext, x: number, z: number, radius: number): boolean {
  const land = ctx.navs.land;
  const r = radius + WORKS_CLEAR;
  if (ctx.field.nearBridge(x, z, r)) return false;
  const blocked = AROUND.map(([cx, cz]) => ctx.field.isWater(x + cx * r, z + cz * r) || land.terrainBlocksCell(x + cx * r, z + cz * r));
  for (let k = 0; k < 8; k++) if (blocked[k] && (blocked[(k + 3) % 8] || blocked[(k + 4) % 8] || blocked[(k + 5) % 8])) return false;
  return true;
}

/** A side with forts masses this far behind the furthest one. */
const RALLY_BEHIND = 8;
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
      advanceRallies(world, ctx);
    },
  };
}

/**
 * Each side with set-down Keeps (BuildingDef.anchors) masses behind the one
 * furthest toward its nearest enemy, RALLY_BEHIND short of it, rather than
 * out in front of its base: its rally points move up by that much (see
 * Lanes.advances). Without forts, or with none past the usual rally point,
 * they stay put.
 */
function advanceRallies(world: World, ctx: SimContext): void {
  const { lanes, sides, field } = ctx;
  const best: { at: number; x: number; z: number; enemy: number }[] = [];
  for (const e of world.query(Building, Faction, Transform)) {
    if (!world.req(e, Building).def.anchors || world.has(e, Construction)) continue;
    const f = world.req(e, Faction).id;
    if (f < 0 || sides.eliminated[f]) continue;
    const home = field.baseSites[f];
    const enemies = sides.enemiesOf(f).filter((g) => !sides.eliminated[g]);
    if (!enemies.length) continue;
    const enemy = enemies.reduce((a, b) => (D.hypot(field.baseSites[b].x - home.x, field.baseSites[b].z - home.z) < D.hypot(field.baseSites[a].x - home.x, field.baseSites[a].z - home.z) ? b : a));
    const t = world.req(e, Transform);
    const at = lanes.progress(f, enemy, t.x, t.z);
    if (!best[f] || at > best[f].at) best[f] = { at, x: t.x, z: t.z, enemy };
  }
  for (let f = 0; f < sides.count; f++) {
    const b = best[f];
    if (!b) {
      if (lanes.advances[f]) lanes.advances[f] = null;
      continue;
    }
    const home = field.baseSites[f];
    const d = Math.max(1, D.hypot(b.x - home.x, b.z - home.z));
    const x = b.x - ((b.x - home.x) / d) * RALLY_BEHIND;
    const z = b.z - ((b.z - home.z) / d) * RALLY_BEHIND;
    const plain = lanes.plainRally(f, b.enemy, 0);
    lanes.advances[f] = lanes.progress(f, b.enemy, x, z) > lanes.progress(f, b.enemy, plain.x, plain.z) ? { x: x - plain.x, z: z - plain.z } : null;
  }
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
  // Only out toward an enemy: not behind its own base, where raiders came round.
  if (!towardEnemy(ctx, faction, t.x, t.z)) return;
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
  if (ctx.field.isWater(t.x, t.z) || !roomForWorks(ctx, t.x, t.z, into.radius)) return;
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

/** Whether a point is at least OUT_TOWARD of the way from a side's base toward its nearest enemy's. */
function towardEnemy(ctx: SimContext, faction: number, x: number, z: number): boolean {
  const { field, sides, lanes } = ctx;
  const home = field.baseSites[faction];
  const enemies = sides.enemiesOf(faction).filter((g) => !sides.eliminated[g]);
  if (!enemies.length) return false;
  const enemy = enemies.reduce((a, b) => (D.hypot(field.baseSites[b].x - home.x, field.baseSites[b].z - home.z) < D.hypot(field.baseSites[a].x - home.x, field.baseSites[a].z - home.z) ? b : a));
  return lanes.progress(faction, enemy, x, z) >= OUT_TOWARD;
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
