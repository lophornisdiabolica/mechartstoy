import { Entity, System, World } from '../core/ecs';
import { Faction, Inspired, Projectile, Transform, Unit } from './components';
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
 * Auras (UnitDef.aura): every AURA_TICK seconds each leader marks the
 * allies within its radius as Inspired, with the best of each multiplier
 * from every leader they're in (they don't stack). Damage is taken on
 * when a shot is fired (Projectile.boost), range where targeting asks for
 * it (effectiveRange), reload pace in the weapons system, and guard in
 * applyDamage, so it covers every kind of hurt. A leader sends a ring out
 * along the ground every PULSE seconds (`rallied`), so a watcher sees who
 * leads what. The titans lead themselves too.
 *
 * The three titans come from one mech bay, one of each at a time
 * (ProductionEntry.alone), with a super cap of three.
 */

/** Seconds between aura updates. */
const AURA_TICK = 0.5;
/** Seconds between a leader's rings. */
const PULSE = 5;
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

/** Damage times this for a shot `e` fires now (see Projectile.boost). */
export function inspiredDamage(world: World, e: Entity): number {
  return world.get(e, Inspired)?.damage ?? 1;
}

/** Range times this for `e`'s weapons. */
export function inspiredRange(world: World, e: Entity): number {
  return world.get(e, Inspired)?.range ?? 1;
}

/** Reload pace times this for `e`'s weapons. */
export function inspiredPace(world: World, e: Entity): number {
  return world.get(e, Inspired)?.pace ?? 1;
}

/** The share of a hit `e` takes. */
export function inspiredGuard(world: World, e: Entity): number {
  return world.get(e, Inspired)?.guard ?? 1;
}

/** A shot's damage after the aura its shooter was in (see Projectile.boost). */
export function boosted(p: Projectile, damage: number): number {
  return p.boost !== undefined ? damage * p.boost : damage;
}

/** Marks the allies round each leader as Inspired, and sends out the leaders' rings (see the header). */
export function auraSystem(ctx: SimContext): System {
  let acc = 0;
  /** When each leader last sent out its ring. */
  const rang = new Map<Entity, number>();
  return {
    name: 'auras',
    update(world, dt) {
      acc += dt;
      if (acc < AURA_TICK) return;
      acc = 0;
      const best = new Map<Entity, Inspired>();
      let any = false;
      for (const e of world.query(Unit, Transform, Faction)) {
        const aura = world.req(e, Unit).def.aura;
        if (!aura) continue;
        any = true;
        const t = world.req(e, Transform);
        const f = world.req(e, Faction).id;
        ctx.grid.forEachNear(t.x, t.z, aura.radius, (other, d2) => {
          if (d2 > aura.radius * aura.radius || !world.has(other, Unit)) return;
          const of = world.get(other, Faction)?.id;
          if (of === undefined || !ctx.sides.allied(of, f)) return;
          let b = best.get(other);
          if (!b) best.set(other, (b = { damage: 1, range: 1, guard: 1, pace: 1 }));
          if (aura.damage) b.damage = Math.max(b.damage, aura.damage);
          if (aura.range) b.range = Math.max(b.range, aura.range);
          if (aura.guard) b.guard = Math.min(b.guard, aura.guard);
          if (aura.pace) b.pace = Math.max(b.pace, aura.pace);
        });
        if (world.time - (rang.get(e) ?? -Infinity) >= PULSE) {
          rang.set(e, world.time);
          ctx.events.emit('rallied', { x: t.x, y: t.y, z: t.z, radius: aura.radius, color: aura.color });
        }
      }
      if (!any && rang.size === 0) return;
      for (const e of [...world.query(Inspired)]) if (!best.has(e)) world.remove(e, Inspired);
      for (const [e, b] of best) {
        const had = world.get(e, Inspired);
        if (had) Object.assign(had, b);
        else world.add(e, Inspired, b);
      }
      for (const e of [...rang.keys()]) if (!world.has(e, Unit)) rang.delete(e);
    },
  };
}
