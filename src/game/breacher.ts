import { Entity, System, World } from '../core/ecs';
import { Armed, Collider, Faction, Health, Hit, Plate, Targetable, Transform, Unit } from './components';
import { SimContext } from './context';
import type { WeaponDef } from './units';
import { canHit } from './systems/targeting';
import { applyDamage } from './systems/projectiles';
import { wrapAngle } from './systems/movement';
import { weaponMuzzle } from './lineOfFire';
import * as D from '../core/dmath';

/*
 * Breacher: shotguns and breakable shields.
 *
 * A shotgun (WeaponDef.pellets) fires `count` pellets into a cone `cone`
 * radians either side of where it aims. How the pellets find what they hit
 * is a battle setting (BattleSettings.armies.shotgun), so the versions can
 * be watched side by side before one is picked:
 * - 'spread' (the default): each pellet flies off at a random angle in the
 *   cone and hits the nearest enemy that covers that angle, or nothing.
 *   Something big or close covers more of the cone and catches more
 *   pellets; a soldier at the edge of range catches one or two. That's the
 *   falloff, and there's no damage falloff on top.
 * - 'aimed': the pellets are dealt out to the nearest enemies in the cone in
 *   turn, so every pellet lands whatever the range.
 * - 'cone': no pellets at all: the cone is cut into slices, each slice
 *   belongs to the nearest enemy covering it, and each enemy takes one hit
 *   of the whole blast's damage times its share of the slices.
 * - 'pellets': real projectiles, `count` of them, each aimed at a random
 *   spot in the cone (the costliest: that many shots in flight per pull).
 * Every pellet is a hit of its own, so armour comes off each one: shotguns
 * carry a `pierce` so they stay useful against vehicles. Never friendly fire.
 *
 * Breakable shields (UnitDef.frontShield with `hp`, the Plate component):
 * direct fire from in front loses `block` of its damage, which the shield
 * soaks up instead, cracking as it goes. Broken, it stays down until the
 * unit has mended to full health and gone `REST` seconds without a hit.
 */

/** Slices the 'cone' model cuts a cone into. */
const SLICES = 24;
/** Seconds at full health without a hit before a broken shield comes back. */
export const REST = 8;
/** Seconds between checks on broken shields. */
const TICK = 1;

/** How the pellets of a shotgun find what they hit (see the header). */
export type ShotgunModel = 'spread' | 'aimed' | 'cone' | 'pellets';
export const SHOTGUN_MODELS: readonly ShotgunModel[] = ['spread', 'aimed', 'cone', 'pellets'];

/** What a pellet can hit: an enemy in reach, where it lies off the aim, and how wide it looks from the gun. */
interface Mark {
  e: Entity;
  d: number;
  off: number;
  half: number;
  x: number;
  y: number;
  z: number;
}

/** Everything a shotgun's cone covers, nearest first. */
function marks(world: World, ctx: SimContext, e: Entity, armed: Armed, w: WeaponDef, mx: number, mz: number): Mark[] {
  const cone = w.pellets!.cone;
  const faction = world.req(e, Faction).id;
  const out: Mark[] = [];
  ctx.grid.forEachNear(mx, mz, w.range + 3, (other) => {
    if (other === e || !world.has(other, Targetable) || !world.has(other, Health)) return;
    const f = world.get(other, Faction);
    if (!f || !ctx.sides.hostile(faction, f.id)) return;
    if (!canHit(world, armed, other)) return;
    const ot = world.req(other, Transform);
    const r = world.get(other, Collider)?.radius ?? 0.5;
    const dx = ot.x - mx;
    const dz = ot.z - mz;
    const d = D.hypot(dx, dz);
    if (d - r > w.range) return;
    const off = wrapAngle(D.atan2(-dz, dx) - armed.aim);
    const half = d > r ? D.atan2(r, d) : Math.PI / 2;
    if (Math.abs(off) - half > cone) return;
    out.push({ e: other, d, off, half, x: ot.x, y: ot.y + Math.min(1.2, r * 0.7), z: ot.z });
  });
  out.sort((a, b) => a.d - b.d || a.e - b.e);
  return out;
}

/** The nearest mark covering this angle off the aim, if any. */
function struckAt(list: Mark[], angle: number): Mark | null {
  for (const m of list) if (Math.abs(angle - m.off) <= m.half) return m;
  return null;
}

/** Where a pellet that hits nothing ends: out at full range along its angle. */
function missAt(ctx: SimContext, mx: number, mz: number, aim: number, angle: number, range: number): { x: number; y: number; z: number } {
  const a = aim + angle;
  const x = mx + D.cos(a) * range;
  const z = mz - D.sin(a) * range;
  return { x, y: ctx.field.surfaceAt(x, z) + 0.3, z };
}

/**
 * Fire a shotgun's pull (see the header). `shoot` fires one real projectile
 * at a spot, for the 'pellets' model. Returns nothing; damage and the
 * pellets' tracers ('pellet' events) are dealt here.
 */
export function shotgun(world: World, ctx: SimContext, e: Entity, armed: Armed, w: WeaponDef, shoot: (x: number, z: number) => void): void {
  const { count, cone } = w.pellets!;
  const muzzle = weaponMuzzle(world, e, armed, armed.aim, armed.elev, armed.shot, ctx);
  const model = ctx.settings.armies.shotgun;
  if (model === 'pellets') {
    for (let k = 0; k < count; k++) {
      const spot = missAt(ctx, muzzle.x, muzzle.z, armed.aim, ctx.rng.range(-cone, cone), w.range);
      shoot(spot.x, spot.z);
    }
    return;
  }
  const by: Hit = { source: world.get(e, Unit)?.def.id ?? 'unknown', faction: world.req(e, Faction).id, weapon: w.name };
  const list = marks(world, ctx, e, armed, w, muzzle.x, muzzle.z);
  const tracer = (x: number, y: number, z: number) => ctx.events.emit('pellet', { fx: muzzle.x, fy: muzzle.y, fz: muzzle.z, x, y, z });
  const hit = (m: Mark, damage: number) => {
    applyDamage(world, ctx, m.e, damage * shieldShare(world, ctx, m.e, muzzle.x - m.x, muzzle.z - m.z, damage, m.y), by, w.pierce ?? 0);
  };
  if (model === 'cone') {
    const slices = new Map<Mark, number>();
    for (let k = 0; k < SLICES; k++) {
      const m = struckAt(list, -cone + ((k + 0.5) * 2 * cone) / SLICES);
      if (m) slices.set(m, (slices.get(m) ?? 0) + 1);
    }
    for (const [m, n] of slices) hit(m, (w.damage * count * n) / SLICES);
    // A few tracers for the look: one per pellet, over the cone.
    for (let k = 0; k < count; k++) {
      const angle = ctx.rng.range(-cone, cone);
      const m = struckAt(list, angle);
      const end = m ?? missAt(ctx, muzzle.x, muzzle.z, armed.aim, angle, w.range);
      tracer(end.x, end.y, end.z);
    }
    return;
  }
  for (let k = 0; k < count; k++) {
    let m: Mark | null;
    let angle: number;
    if (model === 'aimed') {
      m = list.length > 0 ? list[k % list.length] : null;
      angle = m ? m.off : ctx.rng.range(-cone, cone);
    } else {
      angle = ctx.rng.range(-cone, cone);
      m = struckAt(list, angle);
    }
    if (m && world.isAlive(m.e) && (world.get(m.e, Health)?.hp ?? 0) > 0) {
      hit(m, w.damage);
      tracer(m.x, m.y, m.z);
    } else {
      const end = missAt(ctx, muzzle.x, muzzle.z, armed.aim, angle, w.range);
      tracer(end.x, end.y, end.z);
    }
  }
}

/**
 * A front shield (UnitDef.frontShield) taking a direct hit, (bx, bz) the
 * way back along the shot: the share of `damage` that gets past it, 1 if it isn't in
 * front, has no shield or its shield is broken. A breakable shield (the
 * Plate component) soaks up what it blocks and breaks once it's spent.
 */
export function shieldShare(world: World, ctx: SimContext, target: Entity, bx: number, bz: number, damage: number, y: number): number {
  const shield = world.get(target, Unit)?.def.frontShield;
  if (!shield) return 1;
  const plate = world.get(target, Plate);
  if (plate?.broken) return 1;
  const tt = world.req(target, Transform);
  const len = D.hypot(bx, bz);
  if (len < 0.01) return 1;
  const fx = D.cos(tt.heading);
  const fz = -D.sin(tt.heading);
  if ((bx * fx + bz * fz) / len < D.cos(shield.arc)) return 1;
  ctx.events.emit('blocked', { x: tt.x + fx * 0.3, y, z: tt.z + fz * 0.3 });
  if (plate) {
    plate.hp = Math.max(0, plate.hp - damage * shield.block);
    if (plate.hp <= 0) {
      plate.broken = true;
      ctx.events.emit('shieldBroke', { x: tt.x + fx * 0.5, y, z: tt.z + fz * 0.5 });
    }
  }
  return 1 - shield.block;
}

/** Broken shields come back once their unit is mended to full and has rested (see the header). */
export function plateSystem(): System {
  let acc = 0;
  return {
    name: 'plates',
    update(world, dt) {
      acc += dt;
      if (acc < TICK) return;
      acc = 0;
      for (const e of world.query(Plate, Health)) {
        const plate = world.req(e, Plate);
        if (!plate.broken) continue;
        const h = world.req(e, Health);
        if (h.hp >= h.max && world.time - h.hurtAt >= REST) {
          plate.broken = false;
          plate.hp = plate.max;
        }
      }
    },
  };
}
