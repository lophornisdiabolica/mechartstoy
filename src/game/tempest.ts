import { Entity, System, World } from '../core/ecs';
import { Building, Faction, Health, Hit, Mover, Targetable, Transform, Unit } from './components';
import { SimContext } from './context';
import { PatchRules } from './frost';
import { WeaponDef } from './units';
import { applyDamage } from './systems/projectiles';
import { MOVE_RULES } from '../world/moveClasses';

/*
 * Tempest: arcs and wet ground.
 *
 * Arcs (WeaponDef.arcs). A bolt that hits what it was aimed at jumps on to
 * the nearest enemy unit within reach of where it is, and from there to the
 * next, up to its number of jumps, each jump a little weaker. Over water or
 * wet ground (at either end of the jump) it reaches much further, and a
 * jump through the wet (both ends in it) uses up only WET_JUMP of one, so a
 * bolt goes further through a crowd stood in a puddle. It never
 * jumps to its own side, and never back to something it already hit.
 *
 * Discharge (WeaponDef.discharge). The capacitor spider stores up a charge
 * and lets it all go at once: a bolt to every enemy on the ground round it,
 * further out to those stood in the wet.
 *
 * Wet ground. Water from the hose trucks' cannons (WeaponDef.soaks) and the
 * Thunderhead's rain (UnitDef.rains) soaks the ground: a patch field like
 * frost (see frost.ts), drawn as dark puddles, that dries slowly. Wet ground
 * slows nobody; it carries arcs further, and puts out fire on it.
 */

/** Wet ground: it counts from `holds`, lasts most of a minute and a half at its wettest, and slows nobody. */
export const WET_RULES: PatchRules = { holds: 0.4, most: 12, fades: 0.14, pace: 1, deep: 3 };

/** How much of one of a bolt's jumps a jump with both ends in the wet uses up. */
export const WET_JUMP = 0.5;

/** Seconds between rain and the fire check. */
const TICK = 0.5;

/** Whether a point counts as wet for an arc: open water, or soaked ground. */
function wetAt(ctx: SimContext, x: number, z: number): boolean {
  if (ctx.field.isWater(x, z) && ctx.field.deckAt(x, z) === null) return true;
  return ctx.wet.at(x, z) >= WET_RULES.holds;
}

/** A direct hit's bolt jumps on from `first` (see the header). */
export function chainArcs(world: World, ctx: SimContext, first: Entity, w: WeaponDef, by: Hit, hit: Set<Entity>): void {
  const arcs = w.arcs!;
  let from = first;
  let damage = w.damage;
  // Jumps left: a whole one for a jump, WET_JUMP of one for a jump through the wet.
  let left = arcs.jumps;
  while (left >= WET_JUMP) {
    const ft = world.req(from, Transform);
    const fromWet = wetAt(ctx, ft.x, ft.z);
    // With less than a whole jump left, only a jump through the wet.
    if (left < 1 && !fromWet) return;
    let best: Entity | null = null;
    let bestD = Infinity;
    let bestWet = false;
    ctx.grid.forEachNear(ft.x, ft.z, arcs.wet, (e, d2) => {
      if (hit.has(e) || d2 >= bestD || world.get(e, Targetable)?.kind !== 'unit') return;
      const f = world.get(e, Faction);
      if (!f || !ctx.sides.hostile(by.faction, f.id) || (world.get(e, Health)?.hp ?? 0) <= 0) return;
      const m = world.get(e, Mover);
      if (m && MOVE_RULES[m.move].flies) return;
      const t = world.req(e, Transform);
      const toWet = wetAt(ctx, t.x, t.z);
      if (left < 1 && !toWet) return;
      const reach = fromWet || toWet ? arcs.wet : arcs.reach;
      if (d2 > reach * reach) return;
      best = e;
      bestD = d2;
      bestWet = toWet;
    });
    if (best === null) return;
    left -= fromWet && bestWet ? WET_JUMP : 1;
    damage *= arcs.falloff;
    const tt = world.req(best, Transform);
    ctx.events.emit('arc', { fx: ft.x, fy: ft.y + 0.8, fz: ft.z, x: tt.x, y: tt.y + 0.8, z: tt.z });
    applyDamage(world, ctx, best, damage, by, w.pierce ?? 0);
    hit.add(best);
    from = best;
  }
}

/**
 * A capacitor's discharge (WeaponDef.discharge): a bolt from `from` to every
 * enemy on the ground within the weapon's range of the shooter at `x, z`,
 * or within `wet` for one stood in the wet, nearest first.
 */
export function discharge(world: World, ctx: SimContext, x: number, z: number, from: { x: number; y: number; z: number }, w: WeaponDef, by: Hit, aimed: Entity | null = null): void {
  const d = w.discharge!;
  const found: { e: Entity; d2: number }[] = [];
  ctx.grid.forEachNear(x, z, Math.max(w.range, d.wet), (e, d2) => {
    if (world.get(e, Targetable)?.kind !== 'unit') return;
    const f = world.get(e, Faction);
    if (!f || !ctx.sides.hostile(by.faction, f.id) || (world.get(e, Health)?.hp ?? 0) <= 0) return;
    const m = world.get(e, Mover);
    if (m && MOVE_RULES[m.move].flies) return;
    const t = world.req(e, Transform);
    const reach = wetAt(ctx, t.x, t.z) ? Math.max(w.range, d.wet) : w.range;
    if (d2 <= reach * reach) found.push({ e, d2 });
  });
  found.sort((a, b) => a.d2 - b.d2 || a.e - b.e);
  const struck = found.slice(0, d.most).map((f) => f.e);
  // And whatever it was let go at, if that's not among them (a building, a tower).
  if (aimed !== null && world.isAlive(aimed) && !struck.includes(aimed)) struck.push(aimed);
  for (const e of struck) {
    const t = world.req(e, Transform);
    const lift = world.has(e, Building) ? 1 : 0.6;
    ctx.events.emit('arc', { fx: from.x, fy: from.y, fz: from.z, x: t.x, y: t.y + lift, z: t.z, main: true });
    applyDamage(world, ctx, e, w.damage, by, w.pierce ?? 0);
  }
}

/** Dries the wet ground, puts out fire where it's wet, and lets the Thunderhead rain. */
export function tempestSystem(ctx: SimContext): System {
  let acc = 0;
  return {
    name: 'tempest',
    update(world, dt) {
      acc += dt;
      if (acc < TICK) return;
      const step = acc;
      acc = 0;
      for (const e of world.query(Unit, Transform, Faction)) {
        const rains = world.req(e, Unit).def.rains;
        if (!rains) continue;
        const t = world.req(e, Transform);
        ctx.wet.add(t.x, t.z, rains.radius, rains.rate * step, world.req(e, Faction).id);
      }
      if (ctx.wet.count === 0) return;
      ctx.wet.thaw(step, () => false);
      // Wet ground doesn't burn.
      if (ctx.fire.count > 0) {
        const fire = ctx.fire;
        ctx.wet.forEach((k, wet) => {
          if (wet < WET_RULES.holds) return;
          const c = ctx.wet.center(k);
          const f = fire.cellAt(c.x, c.z);
          if (f >= 0 && fire.heat[f] > 0) {
            fire.heat[f] = 0;
            fire.version++;
          }
        });
      }
    },
  };
}
