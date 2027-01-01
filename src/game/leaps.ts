import { Entity, System, World } from '../core/ecs';
import { MOVE_RULES } from '../world/moveClasses';
import { Ai, Collider, Faction, Health, Leap, Mover, Transform, Unit, Veiled } from './components';
import { SimContext } from './context';
import { applyDamage } from './systems/projectiles';
import { LeapDef, UnitDef } from './units';
import * as D from '../core/dmath';

/*
 * Leaps (UnitDef.leap; Vault's jump walkers, jump troopers and the Comet
 * Lance, but any unit given a LeapDef leaps the same way). A leap is a
 * jump on jets over whatever is in the way: rivers, walls, cliffs, the
 * enemy's front line. What a watcher sees:
 * - the unit stops and crouches, and a shadow appears where it's going to
 *   come down (drawn by render/leapMarks.ts from the Leap component);
 * - it goes up in an arc, its jets flaring, and comes down on the shadow
 *   in a puff of dust and a ring of scorch, hurting enemies right under it
 *   if its leap has a `splash`;
 * - then its jets recharge, and until they have it walks like any walker.
 *
 * Where to land is the unit's own choice, made here (the "choosing landing
 * spots" piece that Skycrane's and Apogee's drops can share later):
 * - a strike: an enemy gun or support unit (role artillery or support; with
 *   `prey: 'any'`, anything on the ground) in reach of a leap, and not
 *   crowded by the enemy's fighting units, gets a landing beside it, at its
 *   `standoff`, the side nearest the leaper. That's how jump walkers land
 *   behind the front line on the guns. An enemy tower near the spot puts
 *   it off too.
 * - a shortcut: a unit on its way somewhere leaps toward where it's going,
 *   as far as a leap reaches, if it can stand there and the spot is joined
 *   by land to where it's going (so a leap over a river to the far bank,
 *   not onto an island); else to the furthest point of its planned route
 *   in reach, which cuts the route's corners and bends.
 * - artillery (role artillery) never strikes: it leaps away from an enemy
 *   inside its minimum range, or as a shortcut.
 * In the air it can't shoot, isn't pushed about by other units and doesn't
 * push them; it can still be shot.
 */

/** Seconds between a ready unit's looks for somewhere to leap. */
const LOOK_EVERY = 0.5;
/** Seconds of flight: a moment, plus a little for each unit of distance. */
const FLIGHT_BASE = 0.55;
const FLIGHT_PER = 0.045;
/** How high the arc goes: this much, plus this share of its length. */
const APEX_BASE = 1.6;
const APEX_PER = 0.22;
/** How near a strike's landing an enemy fighting unit counts as crowding it, and how many it takes to put a leaper off. */
const CROWD_RADIUS = 5;
const CROWD_MOST = 2;
/** An enemy armed building (a tower) this much further off than CROWD_RADIUS counts as this many fighting units. */
const TOWER_REACH = 7;
const TOWER_CROWD = 3;
/** A shortcut isn't worth it unless the goal is at least this much further than the leap's least distance. */
const WORTH = 2;

/** Whether a unit is in the air on a leap now. */
export function aloft(l: Leap | undefined, time: number): boolean {
  return l !== undefined && time >= l.launchAt && time < l.landAt;
}

/** Whether a unit is on a leap now: crouched to go, or in the air. */
export function leaping(l: Leap | undefined, time: number): boolean {
  return l !== undefined && time >= l.crouchAt && time < l.landAt;
}

/** The units in the air on a leap now (empty, and cheap, with no leapers on the field). */
export function aloftUnits(world: World): Set<Entity> {
  const out = new Set<Entity>();
  for (const e of world.query(Leap)) if (aloft(world.req(e, Leap), world.time)) out.add(e);
  return out;
}

/** A fresh Leap for a unit that can leap: charged, and going nowhere. */
export function makeLeap(): Leap {
  return { readyAt: 0, crouchAt: Infinity, launchAt: Infinity, landAt: -Infinity, fromX: 0, fromY: 0, fromZ: 0, toX: 0, toY: 0, toZ: 0, apex: 0, checkAt: 0 };
}

/** Where a leap's arc is at `time`: a straight line on the ground, with a parabola over it. */
export function arcAt(l: Leap, time: number): { x: number; y: number; z: number; k: number } {
  const span = Math.max(1e-3, l.landAt - l.launchAt);
  const k = Math.max(0, Math.min(1, (time - l.launchAt) / span));
  return {
    x: l.fromX + (l.toX - l.fromX) * k,
    z: l.fromZ + (l.toZ - l.fromZ) * k,
    y: l.fromY + (l.toY - l.fromY) * k + 4 * l.apex * k * (1 - k),
    k,
  };
}

/**
 * Picks leaps and holds leapers still while they crouch and fly: runs
 * after the AI and before movement, so the AI's orders for a leaping unit
 * are set aside until it lands.
 */
export function leapSystem(ctx: SimContext): System {
  return {
    name: 'leap',
    update(world) {
      const time = world.time;
      for (const e of world.query(Leap, Unit, Mover, Transform)) {
        const l = world.req(e, Leap);
        const mover = world.req(e, Mover);
        if (leaping(l, time)) {
          mover.targetX = mover.targetZ = null;
          mover.faceX = l.toX;
          mover.faceZ = l.toZ;
          continue;
        }
        const def = world.req(e, Unit).def;
        const leap = def.leap;
        if (!leap) continue;
        if (time < l.readyAt) {
          ctx.timers.set(e, 'Jets', 1 - (l.readyAt - time) / leap.recharge);
          continue;
        }
        ctx.timers.set(e, 'Jets', 1);
        if (time < l.checkAt) continue;
        l.checkAt = time + LOOK_EVERY;
        const spot = landing(world, ctx, e, def, leap, mover);
        if (spot) launch(world, ctx, e, l, leap, spot);
      }
    },
  };
}

/**
 * Carries leapers along their arc and brings them down: runs after ground
 * following, so the arc's height isn't lost to the ground under it.
 */
export function flightSystem(ctx: SimContext): System {
  return {
    name: 'flight',
    update(world) {
      const time = world.time;
      for (const e of world.query(Leap, Transform)) {
        const l = world.req(e, Leap);
        if (time < l.launchAt || l.landAt === -Infinity) continue;
        const t = world.req(e, Transform);
        if (time < l.landAt) {
          const p = arcAt(l, time);
          t.x = p.x;
          t.y = p.y;
          t.z = p.z;
          t.heading = D.atan2(-(l.toZ - l.fromZ), l.toX - l.fromX);
          continue;
        }
        // Down: on the spot, once, then the jets start to recharge.
        t.x = l.toX;
        t.z = l.toZ;
        t.y = l.toY;
        land(world, ctx, e, l);
        l.launchAt = l.crouchAt = Infinity;
        l.landAt = -Infinity;
      }
    },
  };
}

function launch(world: World, ctx: SimContext, e: Entity, l: Leap, leap: LeapDef, spot: { x: number; z: number }): void {
  const t = world.req(e, Transform);
  const dist = D.hypot(spot.x - t.x, spot.z - t.z);
  l.crouchAt = world.time;
  l.launchAt = world.time + leap.crouch;
  l.landAt = l.launchAt + FLIGHT_BASE + FLIGHT_PER * dist;
  l.fromX = t.x;
  l.fromY = t.y;
  l.fromZ = t.z;
  l.toX = spot.x;
  l.toZ = spot.z;
  l.toY = ctx.field.surfaceAt(spot.x, spot.z);
  l.apex = APEX_BASE + APEX_PER * dist;
  l.readyAt = l.landAt + leap.recharge;
  const mover = world.req(e, Mover);
  mover.nav.path = null;
  mover.dash = undefined;
  ctx.events.emit('leapt', { entity: e, x: t.x, y: t.y, z: t.z, toX: spot.x, toZ: spot.z });
}

function land(world: World, ctx: SimContext, e: Entity, l: Leap): void {
  const def = world.get(e, Unit)?.def;
  const leap = def?.leap;
  const faction = world.get(e, Faction)?.id ?? -1;
  const mover = world.get(e, Mover);
  if (mover) mover.nav.path = null;
  const radius = leap?.splash?.radius ?? (world.get(e, Collider)?.radius ?? 0.5) * 1.4;
  ctx.events.emit('landed', { x: l.toX, y: l.toY, z: l.toZ, radius, faction });
  const splash = leap?.splash;
  if (!splash || !def) return;
  const by = { source: def.id, faction, weapon: 'Landing' };
  const hits: Entity[] = [];
  ctx.grid.forEachNear(l.toX, l.toZ, splash.radius + 2, (other, d2, body) => {
    if (other === e || !body.faction || !ctx.sides.hostile(faction, body.faction.id)) return;
    if (body.mover && MOVE_RULES[body.mover.move].flies) return;
    const r = splash.radius + (body.collider?.radius ?? 0);
    if (d2 <= r * r) hits.push(other);
  });
  for (const other of hits) if ((world.get(other, Health)?.hp ?? 0) > 0) applyDamage(world, ctx, other, splash.damage, by);
}

/** Where a ready leaper should leap to now, if anywhere (see the header). */
function landing(world: World, ctx: SimContext, e: Entity, def: UnitDef, leap: LeapDef, mover: Mover): { x: number; z: number } | null {
  const t = world.req(e, Transform);
  const radius = world.get(e, Collider)?.radius ?? 0.5;
  const grid = ctx.navs.for(mover.move);
  const canLand = (x: number, z: number) => ctx.field.contains(x, z, 1) && grid.terrainAllowsAt(x, z) && grid.fitsAt(x, z, radius * 0.8);
  const faction = world.req(e, Faction).id;
  if (def.role === 'artillery') {
    const threat = world.get(e, Ai)?.threat ?? null;
    if (threat !== null && world.has(threat, Transform)) {
      const tt = world.req(threat, Transform);
      const d = Math.max(1e-3, D.hypot(t.x - tt.x, t.z - tt.z));
      const ux = (t.x - tt.x) / d;
      const uz = (t.z - tt.z) / d;
      for (const turn of [0, 0.5, -0.5, 1, -1]) {
        const c = D.cos(turn);
        const s = D.sin(turn);
        const x = t.x + (ux * c - uz * s) * leap.range;
        const z = t.z + (ux * s + uz * c) * leap.range;
        if (canLand(x, z)) return { x, z };
      }
    }
  } else if (leap.prey) {
    const strike = strikeSpot(world, ctx, e, t, faction, leap, radius, canLand);
    if (strike) return strike;
  }
  return shortcut(t, mover, leap, grid, canLand);
}

/** A landing beside the best enemy to drop on in reach of a leap, if there is one (see the header). */
function strikeSpot(world: World, ctx: SimContext, e: Entity, t: Transform, faction: number, leap: LeapDef, radius: number, canLand: (x: number, z: number) => boolean): { x: number; z: number } | null {
  let best: { x: number; z: number } | null = null;
  let bestScore = -Infinity;
  const reach = leap.range + leap.standoff;
  ctx.grid.forEachNear(t.x, t.z, reach, (other, d2, body) => {
    if (other === e || body.building || !body.faction || !ctx.sides.hostile(faction, body.faction.id)) return;
    if (body.mover && MOVE_RULES[body.mover.move].flies) return;
    const d = Math.sqrt(d2);
    if (d < leap.min + leap.standoff) return;
    const od = world.get(other, Unit)?.def;
    if (!od || od.warhead) return;
    if (world.get(other, Veiled)?.hidden) return;
    const soft = od.role !== 'frontline';
    if (leap.prey === 'soft' && !soft) return;
    const off = leap.standoff + radius + (body.collider?.radius ?? 0.5);
    const k = Math.max(0, (d - off) / d);
    const x = t.x + (body.t.x - t.x) * k;
    const z = t.z + (body.t.z - t.z) * k;
    if (!canLand(x, z)) return;
    // Crowded by the enemy's fighting units: a soft target among them isn't worth landing on alone.
    let crowd = 0;
    let near = 0;
    ctx.grid.forEachNear(x, z, CROWD_RADIUS + TOWER_REACH, (o, d2b, b) => {
      if (!b.faction || !ctx.sides.hostile(faction, b.faction.id)) return;
      // A tower or other armed building near the spot counts as a crowd of its own.
      if (b.building) {
        if (b.building.def.weapon) crowd += TOWER_CROWD;
        return;
      }
      if (d2b > CROWD_RADIUS * CROWD_RADIUS) return;
      near++;
      if (o !== other && world.get(o, Unit)?.def.role === 'frontline') crowd++;
    });
    if (leap.prey === 'soft' && crowd > CROWD_MOST) return;
    // Guns and support first, then (prey 'any') the thickest knot of enemies, nearer ones breaking ties.
    const score = (soft ? 10 : 0) + (leap.prey === 'any' ? near * 2 : -crowd * 3) - d * 0.05;
    if (score > bestScore) {
      bestScore = score;
      best = { x, z };
    }
  });
  return best;
}

/** A leap along the way a unit is going (see the header). */
function shortcut(t: Transform, mover: Mover, leap: LeapDef, grid: ReturnType<SimContext['navs']['for']>, canLand: (x: number, z: number) => boolean): { x: number; z: number } | null {
  if (mover.targetX === null || mover.targetZ === null) return null;
  const gx = mover.nav.goalX;
  const gz = mover.nav.goalZ;
  const toGoal = D.hypot(gx - t.x, gz - t.z);
  if (toGoal < leap.min + WORTH) return null;
  const d = Math.min(leap.range, toGoal - 1);
  const x = t.x + ((gx - t.x) / toGoal) * d;
  const z = t.z + ((gz - t.z) / toGoal) * d;
  if (canLand(x, z) && grid.connected({ x, z }, { x: gx, z: gz })) return { x, z };
  const path = mover.nav.path;
  if (!path) return null;
  let far: { x: number; z: number } | null = null;
  for (let i = mover.nav.pathIndex; i < path.length; i++) {
    const p = path[i];
    const pd = D.hypot(p.x - t.x, p.z - t.z);
    if (pd > leap.range) break;
    if (pd >= leap.min && canLand(p.x, p.z)) far = p;
  }
  return far ? { x: far.x, z: far.z } : null;
}

/** Keeps a leaper's weapons quiet while it's in the air (see systems/weapons.ts). */
export function grounded(world: World, e: Entity): boolean {
  return !aloft(world.get(e, Leap), world.time);
}
