import { Entity, World } from '../core/ecs';
import { Building, Collider, Faction, Health, Hit, Mover, Targetable, Transform, Unit } from './components';
import { SimContext } from './context';
import { WeaponDef } from './units';
import { MOVE_RULES } from '../world/moveClasses';
import { cow, hum, humming } from './moods';
import { applyDamage } from './systems/projectiles';
import * as D from '../core/dmath';

/*
 * Howl: sound as a weapon. A sonic shot (WeaponDef.shoves, .intimidates)
 * lands like any other and hurts like any other; then, on what it hit and
 * everything in its splash:
 * - vehicles and walkers are shoved away from the shooter, small ones
 *   further than big ones (a dash, carried by dashSystem in melee.ts). A
 *   shove that runs out of ground carries on into deep water and the
 *   unit drowns, or down off a drop onto land below, where only the shot
 *   itself hurts it;
 * - infantry are intimidated (see moods.ts): down on the ground, firing
 *   slower, for a few seconds, then calm for a while after.
 * - with `primes` (the subwoofer trucks' low note), everything on the
 *   ground it catches hums for a few seconds (see moods.ts). A shoving shot
 *   that lands on something humming spends the hum: it throws the unit
 *   RESONANT_SHOVE times as far and hurts it RESONANT_HURT more. A shove on
 *   something that isn't humming is only PLAIN_SHOVE of the full one, so
 *   the big throws are the ones the trucks set up.
 * Aircraft and buildings feel none of it.
 */

/** A shove on a unit that isn't humming, and on one that is, against the weapon's `shoves`. */
const PLAIN_SHOVE = 0.6;
const RESONANT_SHOVE = 1.8;
/** Extra damage a shoving shot does to a humming unit, as a share of its own. */
const RESONANT_HURT = 0.6;

/** A shove moves something this size its full distance: a battle tank. */
const SHOVE_SIZE = 1.1;
const SHOVE_MOST = 1.5;
const SHOVE_LEAST = 0.25;

/** How long a shove's dash takes, per unit of distance. */
const SHOVE_PACE = 0.12;

/** A sonic shot from (sx, sz) has landed at (x, z), having hit `hit` directly: shove, intimidate, prime. */
export function sonicHit(world: World, ctx: SimContext, w: WeaponDef, by: Hit, sx: number, sz: number, x: number, z: number, hit: Set<Entity>): void {
  const faction = by.faction;
  const reach = Math.max(w.splash, 0.5);
  const struck = new Set<Entity>(hit);
  ctx.grid.forEachNear(x, z, reach + 3, (other, d2) => {
    if (struck.has(other) || !world.has(other, Targetable)) return;
    if (!ctx.sides.hostile(faction, world.req(other, Faction).id)) return;
    if (Math.sqrt(d2) - (world.get(other, Collider)?.radius ?? 0.5) > reach) return;
    struck.add(other);
  });
  for (const e of [...struck].sort((a, b) => a - b)) {
    if (!world.has(e, Unit) || world.has(e, Building)) continue;
    const def = world.req(e, Unit).def;
    const mover = world.get(e, Mover);
    if (!mover || MOVE_RULES[mover.move].flies) continue;
    // A shove sets off the note a subwoofer left humming in it.
    const resonant = w.shoves !== undefined && humming(world, e, true);
    const t = world.req(e, Transform);
    if (resonant) {
      applyDamage(world, ctx, e, w.damage * RESONANT_HURT, by, w.pierce ?? 0);
      ctx.events.emit('resonated', { x: t.x, y: t.y, z: t.z });
      if ((world.get(e, Health)?.hp ?? 0) <= 0) continue;
    }
    if (w.primes) hum(world, e, w.primes);
    if (def.class === 'infantry') {
      if (w.intimidates) cow(world, e, w.intimidates);
      continue;
    }
    // Trains stay on their track.
    if (!w.shoves || def.chain?.track) continue;
    const r = world.get(e, Collider)?.radius ?? 0.5;
    // Away from the shooter; something right under the shot is pushed along the shot's line.
    let dx = t.x - sx;
    let dz = t.z - sz;
    const d = D.hypot(dx, dz);
    if (d < 1e-3) continue;
    dx /= d;
    dz /= d;
    const k = w.shoves * (resonant ? RESONANT_SHOVE : PLAIN_SHOVE) * Math.max(SHOVE_LEAST, Math.min(SHOVE_MOST, SHOVE_SIZE / r));
    const time = 0.08 + SHOVE_PACE * k;
    mover.dash = { vx: (dx * k) / time, vz: (dz * k) / time, left: time, drowns: true, by };
    ctx.events.emit('shoved', { entity: e, x: t.x, z: t.z, distance: k });
  }
}
