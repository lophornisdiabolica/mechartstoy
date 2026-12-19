import { Entity, World } from '../core/ecs';
import { Building, Collider, Faction, Hit, Mover, Targetable, Transform, Unit } from './components';
import { SimContext } from './context';
import { WeaponDef } from './units';
import { MOVE_RULES } from '../world/moveClasses';
import { cow, rattle } from './moods';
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
 * - with `rattles` (the subwoofer trucks' low note), everything on the
 *   ground it catches is rattled for a few seconds (see moods.ts): its
 *   crew's aim shakes, soldiers' more than vehicles'.
 * Aircraft and buildings feel none of it.
 */

/** A shove moves something this size its full distance: a battle tank. */
const SHOVE_SIZE = 1.1;
const SHOVE_MOST = 1.5;
const SHOVE_LEAST = 0.25;

/** How long a shove's dash takes, per unit of distance. */
const SHOVE_PACE = 0.12;

/** A sonic shot from (sx, sz) has landed at (x, z), having hit `hit` directly: shove, intimidate, rattle. */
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
    if (w.rattles) rattle(world, e, w.rattles);
    if (def.class === 'infantry') {
      if (w.intimidates) cow(world, e, w.intimidates);
      continue;
    }
    // Trains stay on their track.
    if (!w.shoves || def.chain?.track) continue;
    const t = world.req(e, Transform);
    const r = world.get(e, Collider)?.radius ?? 0.5;
    // Away from the shooter; something right under the shot is pushed along the shot's line.
    let dx = t.x - sx;
    let dz = t.z - sz;
    const d = D.hypot(dx, dz);
    if (d < 1e-3) continue;
    dx /= d;
    dz /= d;
    const k = w.shoves * Math.max(SHOVE_LEAST, Math.min(SHOVE_MOST, SHOVE_SIZE / r));
    const time = 0.08 + SHOVE_PACE * k;
    mover.dash = { vx: (dx * k) / time, vz: (dz * k) / time, left: time, drowns: true, by };
    ctx.events.emit('shoved', { entity: e, x: t.x, z: t.z, distance: k });
  }
}
