import { Entity, World } from '../core/ecs';
import { Ai, Hacked, Transform } from './components';
import { SimContext } from './context';
import { newSquad, spawnUnit } from './spawn';
import { spawnSpot } from './systems/production';
import { recordSquad } from './territory';
import type { UnitDef, UnitId } from './units';
import * as D from '../core/dmath';

/*
 * Kernel: units with a smaller unit inside (UnitDef.inner).
 *
 * When one is destroyed its hull cracks open (the `cracked` event; the
 * model's halves fall open as it's wrecked) and what it carried drives out
 * at full health: a shell tank's pod buggy, a pod buggy's three soldiers, a
 * carapace walker's shell tank, the Nest's three carapace walkers. They come
 * out of the front of the hulk, facing the way it faced, and take up its
 * orders (a copy of its Ai, the way a split Myriad creature's back half does),
 * so they carry on with the attack it was part of.
 *
 * Nothing here is Kernel's own: any unit with `inner` does it, whoever
 * fields it. The inner units are free (the side paid for them with the
 * shell) but take cap like anything else, so a side whose layers come out
 * can be over its cap; then production builds nothing of that kind until
 * it's back under (see caps.ts), which rewards pressing on rather than
 * massing.
 *
 * Called from the death system (systems/death.ts) while the dying unit
 * still has its Ai.
 */

/** How far ahead of the hulk's middle, as a share of its radius, what's inside comes out. */
const OUT_AHEAD = 0.5;

/** Let out what a destroyed unit carried inside it, if anything (see UnitDef.inner). */
export function crackOpen(world: World, ctx: SimContext, e: Entity, def: UnitDef, faction: number): void {
  if (!def.inner || faction < 0) return;
  // A hacked vehicle's insides are still its own side's (see hacking.ts).
  const hacked = world.get(e, Hacked);
  const side = hacked?.turned ? hacked.home : faction;
  const t = world.req(e, Transform);
  const ai = world.get(e, Ai);
  ctx.events.emit('cracked', { entity: e, x: t.x, y: t.y, z: t.z, heading: t.heading, size: def.radius });
  const total = def.inner.reduce((n, q) => n + q.count, 0);
  const foot = def.inner.every((q) => ctx.units[q.unit as UnitId]?.class === 'infantry');
  // A squad of soldiers climbing out is a squad of its own; vehicles keep the shell's place in its group.
  const squad = foot ? newSquad(ctx) : (ai?.squad ?? newSquad(ctx));
  const out: UnitId[] = [];
  let k = 0;
  for (const q of def.inner) {
    const inner = ctx.units[q.unit as UnitId];
    if (!inner) continue;
    for (let i = 0; i < q.count; i++, k++) {
      // One comes straight out of the front; more fan out across it.
      const across = total > 1 ? (k / (total - 1) - 0.5) * def.radius * 1.4 : 0;
      const ahead = def.radius * OUT_AHEAD;
      const x = t.x + D.cos(t.heading) * ahead + D.sin(t.heading) * across;
      const z = t.z - D.sin(t.heading) * ahead + D.cos(t.heading) * across;
      const spot = spawnSpot(ctx, x, z, inner.radius, inner.move);
      if (!spot) continue;
      const u = spawnUnit(world, ctx, inner, side, spot.x, spot.z, squad, true);
      world.req(u, Transform).heading = t.heading;
      if (ai) {
        const own = world.req(u, Ai);
        world.add(u, Ai, { ...ai, squad, rallyOffsetX: own.rallyOffsetX, rallyOffsetZ: own.rallyOffsetZ, threat: null, escort: null, roleCheckAt: 0 });
      }
      out.push(inner.id as UnitId);
    }
  }
  if (foot && out.length) recordSquad(ctx, squad, side, out);
}
