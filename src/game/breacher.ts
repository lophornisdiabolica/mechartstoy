import { Entity, System, World } from '../core/ecs';
import { inspiredDamage } from './auras';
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
 * radians either side of where it aims. Each pellet flies off at an angle
 * averaged from two random draws, so they bunch toward the middle and thin
 * out to SPREAD times the cone at the edges, and hits the nearest enemy it
 * passes within PELLET of; one that would just miss bends onto the enemy it
 * passes closest to, if it passes within BEND of it. So a crowd of infantry catches nearly
 * every pellet, pellets clump onto a big target, and a lone soldier at the
 * edge of range still only catches some: that's the
 * falloff, and there's no damage falloff on top. (Jbt picked this over
 * dealing every pellet out, sharing one blast by cover, and real pellet
 * projectiles, 12-15.)
 * Every pellet is a hit of its own, so armour comes off each one: shotguns
 * carry a `pierce` so they stay useful against vehicles. Never friendly fire.
 *
 * Breakable shields (UnitDef.frontShield with `hp`, the Plate component):
 * direct fire from in front loses `block` of its damage, which the shield
 * soaks up instead, cracking as it goes. Broken, it stays down until the
 * unit has mended to full health and gone `REST` seconds without a hit.
 */

/** How far off a pellet still clips what it passes. */
const PELLET = 0.15;
/** How far a pellet bends onto an enemy it would just miss (world units at the enemy): masses of infantry catch nearly every pellet. */
const BEND = 0.35;
/** The share of pellets passing through an aircraft that hit it. */
const AIR_HIT = 0.5;
/** The pellets go out to this times the cone (the bunching keeps most well inside it). */
const SPREAD = 1.3;
/** Seconds at full health without a hit before a broken shield comes back. */
export const REST = 8;
/** Seconds between checks on broken shields. */
const TICK = 1;

/** What a pellet can hit: an enemy in reach, where it lies off the aim, and how wide it looks from the gun. */
interface Mark {
  e: Entity;
  d: number;
  off: number;
  half: number;
  /** Its own radius, and how wide it looks without the pellet's clip: where on it a pellet's streak ends. */
  r: number;
  body: number;
  air: boolean;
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
    // A pellet hits what it passes within PELLET of, so the target is that much wider to it.
    const half = d > r + PELLET ? D.atan2(r + PELLET, d) : Math.PI / 2;
    if ((Math.abs(off) - half) * d > (cone * SPREAD) * d + BEND) return;
    out.push({ e: other, d, off, half, r, body: d > r ? D.atan2(r, d) : Math.PI / 2, air: world.get(other, Unit)?.def.class === 'aircraft', x: ot.x, y: ot.y + Math.min(1.2, r * 0.7), z: ot.z });
  });
  out.sort((a, b) => a.d - b.d || a.e - b.e);
  return out;
}

/**
 * What a pellet flying off at this angle hits: the nearest mark covering
 * the angle, or else the mark it passes closest to, if that's within BEND
 * (it bends onto it). Aircraft are only hit straight on, never bent onto.
 */
function struckAt(list: Mark[], angle: number): Mark | null {
  let best: Mark | null = null;
  let gap = BEND;
  for (const m of list) {
    const off = Math.abs(angle - m.off) - m.half;
    if (off <= 0) return m;
    // How far the pellet passes from it, across the line, at its distance.
    const g = off * m.d;
    if (!m.air && g < gap) {
      best = m;
      gap = g;
    }
  }
  return best;
}

/** Where a pellet that hits nothing ends: out at full range along its angle. */
function missAt(ctx: SimContext, mx: number, mz: number, aim: number, angle: number, range: number): { x: number; y: number; z: number } {
  const a = aim + angle;
  const x = mx + D.cos(a) * range;
  const z = mz - D.sin(a) * range;
  return { x, y: ctx.field.surfaceAt(x, z) + 0.3, z };
}

/**
 * Fire a shotgun's pull (see the header): damage and the pellets' tracers
 * ('pellet' events) are dealt here.
 */
export function shotgun(world: World, ctx: SimContext, e: Entity, armed: Armed, w: WeaponDef): void {
  const { count, cone } = w.pellets!;
  const muzzle = weaponMuzzle(world, e, armed, armed.aim, armed.elev, armed.shot, ctx);
  const by: Hit = { source: world.get(e, Unit)?.def.id ?? 'unknown', faction: world.req(e, Faction).id, weapon: w.name, fromX: muzzle.x, fromZ: muzzle.z };
  const list = marks(world, ctx, e, armed, w, muzzle.x, muzzle.z);
  // A shooter an aura leads hits harder (see auras.ts).
  const damage = w.damage * inspiredDamage(world, e);
  const tracer = (x: number, y: number, z: number) => ctx.events.emit('pellet', { fx: muzzle.x, fy: muzzle.y, fz: muzzle.z, x, y, z });
  for (let k = 0; k < count; k++) {
    // Two draws averaged: the pellets bunch toward the middle of the cone and thin out at its edges.
    const angle = ((ctx.rng.range(-cone, cone) + ctx.rng.range(-cone, cone)) / 2) * SPREAD;
    let m = struckAt(list, angle);
    // Pellets into an aircraft's path only clip it now and then.
    if (m?.air && ctx.rng.next() >= AIR_HIT) m = null;
    if (m) {
      applyDamage(world, ctx, m.e, damage * shieldShare(world, ctx, m.e, muzzle.x - m.x, muzzle.z - m.z, damage, m.y), by, w.pierce ?? 0);
      // The streak ends where the pellet struck it, on the side it came in on (a bent one at its edge), not its middle.
      const at = armed.aim + Math.max(m.off - m.body, Math.min(m.off + m.body, angle));
      const reach = Math.max(0, m.d - m.r * 0.5);
      tracer(muzzle.x + D.cos(at) * reach, m.y + (((k * 7) % 5) - 2) * 0.12 * Math.min(1, m.r * 2), muzzle.z - D.sin(at) * reach);
      // What that pellet killed drops out, so the rest find someone else.
      if (!world.isAlive(m.e) || (world.get(m.e, Health)?.hp ?? 0) <= 0) list.splice(list.indexOf(m), 1);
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
