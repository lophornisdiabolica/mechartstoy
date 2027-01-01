import { Entity, System, World } from '../core/ecs';
import { Building, Collider, Faction, GroundFollow, Health, Hit, Lifted, Mover, Segment, Targetable, Transform, Unit } from './components';
import { SimContext } from './context';
import { WeaponDef } from './units';
import { MOVE_RULES } from '../world/moveClasses';
import { applyDamage } from './systems/projectiles';
import * as D from '../core/dmath';

/*
 * Apogee: gravity as a weapon.
 *
 * A lift beam (WeaponDef.lifts; the lift projectors, the Well) held on a
 * vehicle builds lift on it, and once the lift reaches the vehicle's health
 * (what it has left, not its full health) it goes up: it rises off the
 * ground turning over, hangs, and is thrown. So trucks go up in a few
 * seconds, tanks slower, and a super unit needs several lifters on it at
 * once or one for a long time; anything already hurt goes up sooner. While
 * the lift builds the vehicle lifts a hand's breadth off the ground, so a
 * watcher sees it coming. Lift that isn't kept up ebbs away.
 *
 * A thrown vehicle is aimed at the thickest knot of its own side within its
 * throw (small ones are thrown further), or away from whoever lifted it if
 * there's none. Where it lands it's hurt by the fall, and everything it
 * lands on (anything not on its lifter's side, buildings too) is hurt by
 * its weight: the heavier it was, the harder. Thrown into deep water, it
 * drowns. That's the doctrine's one rule: everything else it fields helps
 * it happen.
 *
 * A gravity shell (WeaponDef.pulls; the gravity mortars, the Well's pulse)
 * drags the ground units round where it lands in toward it (a dash, carried
 * by dashSystem, so one pulled off a bridge or a shore drowns), bunching
 * them up for the throws.
 *
 * Aircraft, buildings, infantry, trains and segments are never lifted.
 * While it's up, a vehicle neither moves nor fires (see movement.ts and
 * weapons.ts, which read `aloft`). The page reads Lifted (copied in
 * sim/mirror.ts) to turn the vehicle over in the air; its height is its
 * Transform's, through GroundFollow.aloft.
 */

/** Seconds after the last beam touched it before its lift starts to ebb, and how fast it ebbs (a share of its full health a second). */
const EBB_AFTER = 1.5;
const EBB_RATE = 0.3;
/** How far a building lift raises it off the ground (at full lift), so it shows. */
const HOVER = 0.35;
/** Seconds it takes to rise, how high it goes, and how long it hangs at the top. */
const RISE = 1.3;
const PEAK = 3.2;
const HANG = 0.35;
/** Seconds the throw takes, and how much higher than the straight line down it arcs. */
const FLIGHT = 1.0;
const ARC = 1.2;
/** How far a throw carries something this size (a battle tank's radius), and the most and least it's scaled by for size. */
const THROW = 8;
const THROW_SIZE = 1.1;
const THROW_MOST = 1.3;
const THROW_LEAST = 0.45;
/** How close together its side's units must be to count as a knot worth landing on. */
const KNOT = 2.5;
/** What the fall takes off the thrown unit, as a share of its full health. */
const FALL = 0.2;
/** What landing on something does to it, as a share of the thrown unit's full health, and how far past its edge that reaches. */
const CRUSH = 0.35;
const CRUSH_REACH = 1.4;
/** Seconds after landing before it can be lifted again, so nothing is juggled forever. */
const CALM = 6;
/** How far a gravity shell's pull reaches, as a multiple of its splash, and how long a pull's dash takes per unit of distance. */
const PULL_REACH = 2.2;
const PULL_PACE = 0.12;

/** Whether a unit is a thing a lift beam can raise: a ground vehicle, mech or super, not infantry, a train or a segment. */
export function liftable(world: World, e: Entity): boolean {
  const unit = world.get(e, Unit);
  if (!unit || world.has(e, Building) || world.has(e, Segment)) return false;
  if (unit.def.class === 'infantry' || unit.def.chain?.track || unit.def.warhead) return false;
  const mover = world.get(e, Mover);
  return !!mover && !MOVE_RULES[mover.move].flies;
}

/** Whether a unit is up in the air off a lift beam (it can't move or fire). */
export function aloft(world: World, e: Entity): boolean {
  const l = world.get(e, Lifted);
  return l !== undefined && l.up > 0;
}

/** How a lifted unit is turning over, 0 to 1 through its time off the ground (for the page), or -1 if it's on the ground. */
export function liftPhase(l: Lifted, now: number): number {
  if (l.up <= 0) return -1;
  return Math.min(1, Math.max(0, (now - l.up) / (RISE + HANG + FLIGHT)));
}

/** A lift beam from (sx, sz) has touched `e`: build its lift, and send it up once the lift reaches its health. */
export function liftHit(world: World, ctx: SimContext, e: Entity, amount: number, by: Hit, sx: number, sz: number): void {
  if (!liftable(world, e)) return;
  const h = world.get(e, Health);
  if (!h || h.hp <= 0) return;
  const now = world.time;
  const l = world.get(e, Lifted) ?? world.add(e, Lifted, { charge: 0, share: 0, touched: now, by: null, fromX: sx, fromZ: sz, up: 0, ox: 0, oz: 0, tx: 0, tz: 0, calm: 0 });
  if (l.up > 0 || l.calm > now) return;
  l.charge += amount;
  l.touched = now;
  l.by = by;
  l.fromX = sx;
  l.fromZ = sz;
  l.share = Math.min(1, l.charge / Math.max(1, h.hp));
  if (l.charge >= h.hp) liftOff(world, ctx, e, l);
}

/** Up it goes: stop it where it is and work out where it will be thrown. */
function liftOff(world: World, ctx: SimContext, e: Entity, l: Lifted): void {
  const t = world.req(e, Transform);
  const mover = world.req(e, Mover);
  mover.dash = undefined;
  l.up = world.time;
  l.share = 1;
  l.ox = t.x;
  l.oz = t.z;
  const spot = throwSpot(world, ctx, e, l);
  l.tx = spot.x;
  l.tz = spot.z;
  ctx.events.emit('lifted', { entity: e, x: t.x, y: t.y, z: t.z });
}

/** How far a throw carries a unit of this radius. */
function throwReach(radius: number): number {
  return THROW * Math.max(THROW_LEAST, Math.min(THROW_MOST, THROW_SIZE / radius));
}

/**
 * Where a lifted unit will come down: on the thickest knot of its own side
 * in reach of the throw, or straight away from its lifter. Shortened until
 * it's ground the unit could stand on, unless it's deep water (it drowns).
 */
function throwSpot(world: World, ctx: SimContext, e: Entity, l: Lifted): { x: number; z: number } {
  const t = world.req(e, Transform);
  const own = world.req(e, Faction).id;
  const reach = throwReach(world.get(e, Collider)?.radius ?? 0.5);
  let best: { x: number; z: number; n: number; d: number } | null = null;
  ctx.grid.forEachNear(t.x, t.z, reach, (other, d2) => {
    if (other === e || !world.has(other, Unit) || world.has(other, Building)) return;
    if (world.req(other, Faction).id !== own && !ctx.sides.allied(own, world.req(other, Faction).id)) return;
    const mover = world.get(other, Mover);
    if (!mover || MOVE_RULES[mover.move].flies) return;
    const d = Math.sqrt(d2);
    if (d < 2) return;
    const ot = world.req(other, Transform);
    let n = 0;
    ctx.grid.forEachNear(ot.x, ot.z, KNOT, (near) => {
      if (near === e || !world.has(near, Unit) || world.has(near, Building)) return;
      const f = world.req(near, Faction).id;
      if (f === own || ctx.sides.allied(own, f)) n++;
    });
    if (!best || n > best.n || (n === best.n && d > best.d)) best = { x: ot.x, z: ot.z, n, d };
  });
  let x: number;
  let z: number;
  const knot = best as { x: number; z: number; n: number; d: number } | null;
  if (knot && knot.n >= 2) {
    x = knot.x;
    z = knot.z;
  } else {
    let dx = t.x - l.fromX;
    let dz = t.z - l.fromZ;
    const d = D.hypot(dx, dz);
    if (d < 1e-3) {
      dx = 1;
      dz = 0;
    } else {
      dx /= d;
      dz /= d;
    }
    x = t.x + dx * reach;
    z = t.z + dz * reach;
  }
  const mover = world.req(e, Mover);
  const grid = ctx.navs.for(mover.move);
  const f = ctx.field;
  for (let k = 0; k < 4; k++) {
    const kx = t.x + (x - t.x) * (1 - k / 4);
    const kz = t.z + (z - t.z) * (1 - k / 4);
    if (!f.contains(kx, kz)) continue;
    if (grid.terrainAllowsAt(kx, kz) || deepAt(ctx, kx, kz, MOVE_RULES[mover.move].maxDepth)) return { x: kx, z: kz };
  }
  return { x: t.x, z: t.z };
}

/** Whether (x, z) is water too deep for a unit that can wade `maxDepth`, with no deck over it. */
function deepAt(ctx: SimContext, x: number, z: number, maxDepth: number): boolean {
  const f = ctx.field;
  return f.seaLevel - f.heightAt(x, z) > maxDepth && f.deckAt(x, z) === null;
}

/** Down it comes: the fall hurts it, its weight hurts what it lands on, deep water drowns it. */
function land(world: World, ctx: SimContext, e: Entity, l: Lifted): void {
  const t = world.req(e, Transform);
  const h = world.req(e, Health);
  const radius = world.get(e, Collider)?.radius ?? 0.5;
  const by = l.by ?? { source: 'gravity', faction: -1 };
  const mover = world.req(e, Mover);
  const weight = h.max;
  const y = ctx.field.surfaceAt(t.x, t.z);
  // Everything it lands on that isn't on its lifter's side, buildings too.
  const reach = radius + CRUSH_REACH;
  const struck: Entity[] = [];
  ctx.grid.forEachNear(t.x, t.z, reach + 3, (other, d2) => {
    if (other === e || !world.has(other, Targetable)) return;
    if (ctx.sides.allied(world.req(other, Faction).id, by.faction)) return;
    const om = world.get(other, Mover);
    if (om && MOVE_RULES[om.move].flies) return;
    if (Math.sqrt(d2) - (world.get(other, Collider)?.radius ?? 0.5) > reach) return;
    struck.push(other);
  });
  for (const other of struck.sort((a, b) => a - b)) {
    const ot = world.req(other, Transform);
    const edge = Math.max(0, D.hypot(ot.x - t.x, ot.z - t.z) - (world.get(other, Collider)?.radius ?? 0.5));
    applyDamage(world, ctx, other, CRUSH * weight * (1 - 0.5 * Math.min(1, edge / reach)), { ...by, weapon: 'Thrown hull' }, 0.5, null);
  }
  // Into deep water: gone.
  if (deepAt(ctx, t.x, t.z, MOVE_RULES[mover.move].maxDepth)) applyDamage(world, ctx, e, h.hp + h.armor + 1, { ...by, weapon: 'Drowned' }, 1, null);
  else applyDamage(world, ctx, e, FALL * weight, { ...by, weapon: 'Fall' }, 1, null);
  ctx.events.emit('impact', { x: t.x, y, z: t.z, kind: 'artillery', splash: reach });
  ctx.events.emit('thrownDown', { entity: e, x: t.x, y, z: t.z, radius });
}

/**
 * A gravity shell landed at (x, z): drag the ground units round it (not on
 * the shooter's side) in toward it, small ones further, never past the
 * middle. A pull off a bridge or a shore into deep water drowns.
 */
export function gravityPull(world: World, ctx: SimContext, w: WeaponDef, by: Hit, x: number, z: number): void {
  if (!w.pulls) return;
  const reach = Math.max(1, w.splash) * PULL_REACH;
  const caught: Entity[] = [];
  ctx.grid.forEachNear(x, z, reach, (other) => {
    if (!world.has(other, Unit) || world.has(other, Building) || world.has(other, Segment) || aloft(world, other)) return;
    if (ctx.sides.allied(world.req(other, Faction).id, by.faction)) return;
    const mover = world.get(other, Mover);
    if (!mover || MOVE_RULES[mover.move].flies || world.req(other, Unit).def.chain?.track) return;
    caught.push(other);
  });
  for (const e of caught.sort((a, b) => a - b)) {
    const t = world.req(e, Transform);
    const r = world.get(e, Collider)?.radius ?? 0.5;
    const dx = x - t.x;
    const dz = z - t.z;
    const d = D.hypot(dx, dz);
    if (d < 0.4) continue;
    const k = Math.min(d - 0.3, w.pulls * Math.max(THROW_LEAST, Math.min(1.6, THROW_SIZE / r)));
    if (k <= 0) continue;
    const time = 0.08 + PULL_PACE * k;
    world.req(e, Mover).dash = { vx: ((dx / d) * k) / time, vz: ((dz / d) * k) / time, left: time, drowns: true, by };
  }
  ctx.events.emit('pulled', { x, y: ctx.field.surfaceAt(x, z), z, reach });
}

/**
 * Lift ebbing off what no beam is on, and lifted units rising, hanging and
 * being thrown. Runs after movement, so a unit in the air is carried by its
 * throw alone, and before groundFollow, which raises it by `aloft`.
 */
export function apogeeSystem(ctx: SimContext): System {
  return {
    name: 'apogee',
    update(world, dt) {
      const now = world.time;
      for (const e of world.query(Lifted, Transform)) {
        const l = world.req(e, Lifted);
        const g = world.get(e, GroundFollow);
        const h = world.get(e, Health);
        if (!h || h.hp <= 0) {
          if (g) g.aloft = 0;
          continue;
        }
        if (l.up <= 0) {
          // Building up, or ebbing away.
          if (now - l.touched > EBB_AFTER) l.charge = Math.max(0, l.charge - EBB_RATE * h.max * dt);
          l.share = Math.min(1, l.charge / Math.max(1, h.hp));
          if (g) g.aloft = HOVER * l.share;
          if (l.charge <= 0 && l.calm <= now) {
            if (g) g.aloft = 0;
            world.remove(e, Lifted);
          }
          continue;
        }
        const t = world.req(e, Transform);
        const since = now - l.up;
        const mover = world.get(e, Mover);
        if (mover) mover.dash = undefined;
        if (since < RISE + HANG) {
          // Up, and hanging there.
          const k = Math.min(1, since / RISE);
          t.x = l.ox;
          t.z = l.oz;
          if (g) g.aloft = HOVER + (PEAK - HOVER) * (1 - (1 - k) * (1 - k));
          continue;
        }
        const k = Math.min(1, (since - RISE - HANG) / FLIGHT);
        t.x = l.ox + (l.tx - l.ox) * k;
        t.z = l.oz + (l.tz - l.oz) * k;
        // Down from the peak to the ground at the far end, arcing a little above the straight line.
        if (g) g.aloft = Math.max(0, PEAK * (1 - k) * (1 - k) + ARC * 4 * k * (1 - k));
        if (k < 1) continue;
        if (g) g.aloft = 0;
        l.up = 0;
        l.charge = 0;
        l.share = 0;
        l.calm = now + CALM;
        land(world, ctx, e, l);
      }
    },
  };
}
