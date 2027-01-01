import type { Entity, World } from '../core/ecs';
import { Armed, Collider, Mover, Projectile, Renderable, Targetable, Transform, Unit, makeTransform } from './components';
import type { SimContext } from './context';
import type { ProjectileKind, WeaponDef } from './units';
import { traceShot } from './lineOfFire';
import { turnToward, wrapAngle } from './systems/movement';
import * as D from '../core/dmath';

/*
 * Glacis: sloped front armour that shells glance off (UnitDef.glacis). A
 * direct-fire shot that lands on a glacis unit from ahead of it, within
 * `arc` of its nose, may glance instead of hitting: the shell sparks off the
 * plate and skips away, and the unit takes nothing. The front is a wedge,
 * each face swept back `WEDGE` from straight across, and what counts is the
 * angle the shot meets the face at: a shallow, grazing hit glances most
 * (head-on, where both faces slope away from it), one square onto a face
 * (from about 55 degrees off the nose) hardly at all. The chance falls as the
 * shot gets heavier too (`heavy` is the damage at which it halves), so, like
 * armour, many small hits do little and one big gun gets through. Sides and
 * backs are thin: from outside the arc nothing glances, which is why a glacis
 * army wants its noses pointed at the enemy.
 * Lobbed shots, bombs, flame, beams and the like never glance.
 *
 * A glanced shot is not lost: it flies on, reflected off the face it struck
 * with a little scatter, for a short way at body height, and hits whatever
 * is first in its path, of any side: a neighbour, one of the shooter's own,
 * or one of the glacis unit's own side (`Projectile.stray`). It carries
 * `STRAY_SHARE` of the damage, and can glance once more off another plate.
 * What a watcher sees: sparks off wedge fronts and shells skipping away,
 * now and then into someone who wasn't the target.
 *
 * Glacis units with a turret keep their nose to what they're shooting at
 * once they've stopped (`noseToward`), as a turret-less tank destroyer
 * already does to aim, so their front meets the fire.
 *
 * The rule is a property of the hull, not the doctrine: any unit with
 * `glacis` has it, on whatever side fields it (a few units elsewhere may
 * borrow it, never every hull). Rolls come from the battle's stream only
 * when a glacis unit is hit, so battles without one don't change.
 */

/** A sloped front (UnitDef.glacis). */
export interface GlacisDef {
  /** Radians either side of the nose the sloped front covers; outside it, nothing glances. */
  arc: number;
  /** The chance a light shot glances when it only grazes the plate (head-on); less as it meets a face more squarely. */
  chance: number;
  /** The shot damage at which the chance halves: heavier shots glance less. */
  heavy: number;
}

/** How far each face of a wedge front is swept back from the nose's line, radians: what a glanced shot reflects off. */
const WEDGE = 0.6;
/** A shot meeting a face closer to square than this (radians off its normal) never glances. */
const SQUARE = 0.35;
/** Scatter either side of the clean reflection, radians. */
const SCATTER = 0.3;
/** How far a glanced shot flies on looking for something to hit. */
const SKIP_LEAST = 7;
const SKIP_MOST = 14;
/** The share of its damage a glanced shot still carries. */
export const STRAY_SHARE = 0.6;
/** A shot glances at most this many times. */
const MOST_BOUNCES = 2;
/** Glanced shots slow down a little. */
const STRAY_PACE = 0.75;

/** What glances: solid direct-fire rounds. */
const GLANCES: ReadonlySet<ProjectileKind> = new Set<ProjectileKind>(['bullet', 'shell', 'missile', 'arrow', 'stone', 'scrap', 'spine']);

/** Whether a weapon's shots can glance off a glacis at all. */
export function canGlance(w: WeaponDef): boolean {
  return !w.arc && GLANCES.has(w.projectile) && !w.heals && !w.hack && !w.harpoon && !w.melee && !w.orbital && !w.launches;
}

/**
 * The chance a shot of `damage` coming in from bearing `off` (radians off the unit's nose, either way) glances off
 * `g`: 0 outside the arc. It meets the face on its own side, whose normal is `PI/2 - WEDGE` off the nose.
 */
export function glanceChance(g: GlacisDef, off: number, damage: number): number {
  const a = Math.abs(off);
  if (a > g.arc) return 0;
  const normal = Math.PI / 2 - WEDGE;
  // How far off square it meets the face: 0 square on, `normal` head-on.
  const graze = Math.min(1, Math.max(0, (Math.abs(a - normal) - SQUARE) / (normal - SQUARE)));
  return g.chance * graze * (g.heavy / (g.heavy + Math.max(0, damage)));
}

const strayRounds = new Map<WeaponDef, WeaponDef>();
/** A weapon's glanced round: the same shot with `STRAY_SHARE` of its damage. */
function strayRound(w: WeaponDef): WeaponDef {
  let round = strayRounds.get(w);
  if (!round) strayRounds.set(w, (round = { ...w, damage: w.damage * STRAY_SHARE }));
  return round;
}

/**
 * A shot `p` about to land on `target`: if the target has a glacis and the shot glances, spark it
 * off and send it on (a new projectile), and say so; the caller then drops the shot without hurting anything.
 */
export function glance(world: World, ctx: SimContext, p: Projectile, target: Entity, damage: number): boolean {
  const g = world.get(target, Unit)?.def.glacis;
  if (!g || !canGlance(p.weapon) || (p.bounces ?? 0) >= MOST_BOUNCES) return false;
  const t = world.req(target, Transform);
  // The way the shot was going, along the ground.
  let ux = p.ex - p.sx;
  let uz = p.ez - p.sz;
  const len = D.hypot(ux, uz);
  if (len < 1e-4) return false;
  ux /= len;
  uz /= len;
  // Where it came from, off the nose (headings: 0 is +x, and +z is a negative angle).
  const off = wrapAngle(D.atan2(uz, -ux) - t.heading);
  const chance = glanceChance(g, off, damage);
  if (chance <= 0 || !ctx.rng.chance(chance)) return false;

  // Off the face on the side it came from: that face's outward normal, then the reflection, scattered a little.
  const side = off >= 0 ? 1 : -1;
  const na = t.heading + side * (Math.PI / 2 - WEDGE);
  const nx = D.cos(na);
  const nz = -D.sin(na);
  const dot = ux * nx + uz * nz;
  let rx = ux - 2 * dot * nx;
  let rz = uz - 2 * dot * nz;
  const spin = ctx.rng.range(-SCATTER, SCATTER);
  const c = D.cos(spin);
  const s = D.sin(spin);
  [rx, rz] = [rx * c - rz * s, rx * s + rz * c];
  // Never back into the plate.
  if (rx * nx + rz * nz < 0.15) {
    rx += nx * 0.5;
    rz += nz * 0.5;
    const l = D.hypot(rx, rz);
    rx /= l;
    rz /= l;
  }

  // It skips on at body height, and hits the first thing in its way, whoever's it is (faction -1: no side is spared).
  const reach = ctx.rng.range(SKIP_LEAST, SKIP_MOST);
  const from = { x: p.ex, y: p.ey, z: p.ez };
  const tx = p.ex + rx * reach;
  const tz = p.ez + rz * reach;
  const ground = ctx.field.contains(tx, tz) ? ctx.field.surfaceAt(tx, tz) : p.ey;
  const trace = traceShot(world, ctx, from, { x: tx, y: Math.max(ground + 0.5, p.ey - 0.6), z: tz }, reach, target, -1, null);
  const flight = D.hypot(trace.x - p.ex, trace.z - p.ez);
  const w = strayRound(p.weapon);
  const e = world.create();
  world.add(e, Transform, makeTransform(p.ex, p.ey, p.ez, D.atan2(-rz, rx)));
  world.add(e, Renderable, { model: `projectile:${w.projectile}`, scale: 1 });
  world.add(e, Projectile, {
    kind: p.kind,
    weapon: w,
    faction: p.faction,
    source: p.source,
    target: trace.hit,
    sx: p.ex,
    sy: p.ey,
    sz: p.ez,
    ex: trace.x,
    ey: trace.y,
    ez: trace.z,
    arcHeight: 0,
    elapsed: 0,
    duration: Math.max(0.05, flight / (w.speed * STRAY_PACE)),
    stray: true,
    bounces: (p.bounces ?? 0) + 1,
    ...(p.boost !== undefined ? { boost: p.boost } : {}),
  });
  ctx.events.emit('glanced', { x: p.ex, y: p.ey, z: p.ez, heading: D.atan2(-rz, rx), heavy: damage / (g.heavy + damage) });
  return true;
}

/**
 * A glacis unit with a turret, stopped with something to shoot at, brings its nose round to face it, so its front
 * takes the fire (run by the weapons system, beside turning about).
 */
export function noseToward(world: World, e: Entity, dt: number): void {
  const def = world.get(e, Unit)?.def;
  if (!def?.glacis || !def.turret) return;
  const mover = world.get(e, Mover);
  if (!mover || mover.targetX !== null || mover.dash) return;
  const armed = world.get(e, Armed);
  const target = armed?.target;
  if (target == null || !world.has(target, Targetable)) return;
  const t = world.req(e, Transform);
  const tt = world.req(target, Transform);
  // Not for something right on top of it: it would spin on the spot.
  if (D.sq(tt.x - t.x) + D.sq(tt.z - t.z) < D.sq((world.get(e, Collider)?.radius ?? 1) * 2)) return;
  t.heading = turnToward(t.heading, D.atan2(-(tt.z - t.z), tt.x - t.x), def.turnRate * dt);
}
