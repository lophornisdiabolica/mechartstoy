import { Entity, World } from '../core/ecs';
import { Transform, Unit } from './components';
import { SimContext } from './context';
import * as D from '../core/dmath';

/*
 * The Triumvirate (a boss's sandbox doctrine; the campaign tech tree's
 * "triumvirate" boss): three titans at once, each leading one domain and
 * weaker at the other two.
 *
 * Sloped plates (UnitDef.glance, a small piece of Glacis just for what
 * this boss needs): a direct shot that strikes within `arc` of straight
 * ahead may glance off and do nothing. The odds are `chance` at most:
 * half of it for a shot straight onto the nose, rising to all of it at
 * the edge of the arc (a shallower strike on the slope), and less the
 * heavier the shot (a railgun slug bites in where a cannon shell skips).
 * A glance throws a spark off the plate and a streak skipping away
 * (the `glanced` event); the shot itself is spent and hurts nothing.
 * Lobbed shots, splash and blows land as usual.
 *
 * Auras: each titan leads one domain through the shared aura system
 * (UnitDef.aura, auras.ts), tagged to stack: the shield titan's guard, the
 * gun titan's damage, and the banner titan's smaller guard, damage and
 * reload, with the command cars' reload on top.
 *
 * The three titans come from one mech bay, one of each at a time
 * (ProductionEntry.alone), with a super cap of three.
 */

/** A shot this heavy glances half as often as a light one; twice as heavy, a third. */
const HEAVY = 80;

/**
 * Whether a direct shot glances off the target's sloped plates (UnitDef.glance).
 * (bx, bz) points back along the shot, toward where it came from.
 */
export function glances(world: World, ctx: SimContext, target: Entity, bx: number, bz: number, damage: number, y: number): boolean {
  const slope = world.get(target, Unit)?.def.glance;
  if (!slope) return false;
  const tt = world.req(target, Transform);
  const len = D.hypot(bx, bz);
  if (len < 0.01) return false;
  const fx = D.cos(tt.heading);
  const fz = -D.sin(tt.heading);
  const cos = (bx * fx + bz * fz) / len;
  if (cos < D.cos(slope.arc)) return false;
  const cross = (bx * fz - bz * fx) / len;
  const off = D.atan2(Math.abs(cross), cos);
  const odds = slope.chance * (0.5 + 0.5 * Math.min(1, off / slope.arc)) * (HEAVY / (HEAVY + damage));
  if (!ctx.rng.chance(odds)) return false;
  // It skips off the slope: on round past the nose, the way it was going, and up.
  const side = cross >= 0 ? 1 : -1;
  ctx.events.emit('glanced', { x: tt.x + fx * 0.6, y, z: tt.z + fz * 0.6, dx: -bx / len + fz * side * 0.8, dz: -bz / len - fx * side * 0.8 });
  return true;
}
