import { Entity, System, World } from '../core/ecs';
import { Building, Construction, Faction, Projectile, Transform, Unit } from './components';
import { SimContext } from './context';
import type { Projectile as Shot } from './components';
import * as D from '../core/dmath';

/*
 * Point defence (UnitDef/BuildingDef.pointDefence): lasers that shoot down
 * enemy shells in flight. Anything with it picks, every `reload` seconds,
 * the enemy lobbed shot within `range` that's closest to coming down, and
 * burns it out of the air: a watcher sees a flick of light from the
 * defender to the shell and a little puff where the shell was, and nothing
 * lands. It doesn't touch its weapon, so a halo truck shoots aircraft and
 * shells down at once.
 *
 * Only lobbed shots can be shot down (artillery, mortars, lobbed missiles,
 * thrown scrap and stones), not direct fire, flame or Zenith's orbital
 * strikes, and only once they've climbed clear of the ground. It's Lumen's
 * trait, which a few units elsewhere may borrow; ordinary flak never gets it.
 */

/** Share of its flight a shot has to be through before it can be shot down, and after which it's too late. */
const EARLIEST = 0.12;
const LATEST = 0.9;
/** Height above the ground a shot has to be at to be shot down. */
const CLEAR = 2;
/** Height above a defender's origin its laser fires from. */
const EMITTER = 1.4;

/** Whether a shot is one point defence can bring down. */
export function shootable(p: Shot): boolean {
  return p.weapon.arc && p.kind !== 'flame' && p.kind !== 'orbital';
}

export function pointDefenceSystem(ctx: SimContext): System {
  const readyAt = new Map<Entity, number>();
  const shots: Entity[] = [];
  let prunedAt = 0;
  return {
    name: 'pointDefence',
    update(world) {
      // Interceptors first: most battles have none, and then there's nothing to do.
      const defenders: [Entity, { range: number; reload: number }][] = [];
      for (const e of world.query(Unit, Transform, Faction)) {
        const pd = world.req(e, Unit).def.pointDefence;
        if (pd) defenders.push([e, pd]);
      }
      for (const e of world.query(Building, Transform, Faction)) {
        const pd = world.req(e, Building).def.pointDefence;
        if (pd && !world.has(e, Construction)) defenders.push([e, pd]);
      }
      if (defenders.length === 0) return;
      shots.length = 0;
      for (const e of world.query(Projectile, Transform)) {
        const p = world.req(e, Projectile);
        if (!shootable(p)) continue;
        const k = p.elapsed / p.duration;
        if (k < EARLIEST || k > LATEST) continue;
        const t = world.req(e, Transform);
        if (t.y < ctx.field.surfaceAt(t.x, t.z) + CLEAR) continue;
        shots.push(e);
      }
      if (world.time >= prunedAt) {
        prunedAt = world.time + 10;
        for (const e of readyAt.keys()) if (!world.isAlive(e)) readyAt.delete(e);
      }
      if (shots.length === 0) return;
      for (const [e, pd] of defenders) {
        if ((readyAt.get(e) ?? 0) > world.time) continue;
        const faction = world.req(e, Faction).id;
        const t = world.req(e, Transform);
        let best: Entity | null = null;
        let soonest = Infinity;
        for (const s of shots) {
          if (!world.isAlive(s)) continue;
          const p = world.req(s, Projectile);
          if (ctx.sides.allied(p.faction, faction)) continue;
          const st = world.req(s, Transform);
          if (D.sq(st.x - t.x) + D.sq(st.z - t.z) > pd.range * pd.range) continue;
          const left = p.duration - p.elapsed;
          if (left < soonest) {
            soonest = left;
            best = s;
          }
        }
        if (best === null) continue;
        readyAt.set(e, world.time + pd.reload);
        burn(world, ctx, e, t, best, faction);
      }
    },
  };
}

function burn(world: World, ctx: SimContext, from: Entity, t: Transform, shot: Entity, faction: number): void {
  const st = world.req(shot, Transform);
  const p = world.req(shot, Projectile);
  ctx.events.emit('shotDown', { entity: from, faction, fx: t.x, fy: t.y + EMITTER, fz: t.z, x: st.x, y: st.y, z: st.z, kind: p.kind });
  world.destroy(shot);
}
