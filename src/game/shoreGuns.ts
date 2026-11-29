import { World } from '../core/ecs';
import * as D from '../core/dmath';
import type { SimContext } from './context';
import { doctrineOf } from './doctrines';
import { spawnBuilding } from './spawn';

/*
 * Coastal batteries. A side facing an enemy with a navy (Tidewater's boats)
 * starts with a few shore batteries already standing on the shore nearest
 * its base, facing out over the water, so the boats can't shell a camp or a
 * base flat from the first minutes while its engineers have yet to answer
 * (their own shore batteries go up only after boats have shelled a place;
 * see commander/engineers.ts). A base or camp with no water near it gets
 * none. They don't crumble and aren't rebuilt.
 */

/** Most coastal batteries a side starts with, and how near the base's edge water has to be for them. */
export const COAST_GUNS = 3;
export const COAST_REACH = 30;
/** Directions looked along for the shore, how far inland of the water's edge a battery goes (tried in turn till it fits), and how far apart two stand. */
const RAYS = 32;
const INLAND = [2.5, 4, 6];
const APART = 10;

/** Whether a side's doctrine puts boats on the water. */
export function hasNavy(ctx: SimContext, faction: number): boolean {
  const production = doctrineOf(ctx, faction).production as Record<string, { table: { unit: string }[] } | undefined>;
  return Object.values(production).some((p) => p?.table.some((entry) => (ctx.units as Record<string, { move: string } | undefined>)[entry.unit]?.move === 'naval'));
}

/** Where a side's coastal batteries go: on dry ground just inland of the nearest water, each facing out over it. */
export function coastSites(ctx: SimContext, faction: number, most = COAST_GUNS): { x: number; z: number; heading: number }[] {
  const { field } = ctx;
  const base = field.baseSites[faction];
  const nav = ctx.navs.land;
  const def = ctx.buildings.coastBattery;
  // Along each direction from the base, the first water past its buildings.
  const shores: { d: number; ux: number; uz: number }[] = [];
  for (let k = 0; k < RAYS; k++) {
    const a = (k / RAYS) * Math.PI * 2;
    const ux = D.cos(a);
    const uz = D.sin(a);
    for (let d = base.radius * 0.6; d < base.radius + COAST_REACH; d += 1) {
      const x = base.x + ux * d;
      const z = base.z + uz * d;
      if (!field.contains(x, z, 1)) break;
      if (field.isWater(x, z)) {
        shores.push({ d, ux, uz });
        break;
      }
    }
  }
  shores.sort((p, q) => p.d - q.d);
  const out: { x: number; z: number; heading: number }[] = [];
  for (const s of shores) {
    if (out.length >= most) break;
    for (const inland of INLAND) {
      const x = base.x + s.ux * (s.d - inland);
      const z = base.z + s.uz * (s.d - inland);
      if (field.isWater(x, z) || !nav.terrainAllowsAt(x, z) || !nav.fitsAt(x, z, def.radius) || field.nearBridge(x, z, def.radius + 1)) continue;
      if (out.some((o) => D.hypot(o.x - x, o.z - z) < APART)) break;
      // Facing out over the water (the same reckoning as the engineers' batteries).
      out.push({ x, z, heading: D.atan2(-s.uz, s.ux) });
      break;
    }
  }
  return out;
}

/** Put up the coastal batteries of every side that faces a navy (see the notes at the top). */
export function raiseCoastGuns(world: World, ctx: SimContext): void {
  const most = ctx.settings.armies.coastGuns ?? COAST_GUNS;
  if (most <= 0) return;
  const n = ctx.settings.factions.length;
  for (let f = 0; f < n; f++) {
    if (hasNavy(ctx, f)) continue;
    let facing = false;
    for (let g = 0; g < n; g++) if (g !== f && ctx.sides.hostile(f, g) && hasNavy(ctx, g)) facing = true;
    if (!facing) continue;
    for (const site of coastSites(ctx, f, most)) spawnBuilding(world, ctx, ctx.buildings.coastBattery, f, site.x, site.z, site.heading);
  }
}
