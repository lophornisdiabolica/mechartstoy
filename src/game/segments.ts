import { Entity, System, World } from '../core/ecs';
import { Ai, Chain, Health, Mover, Segment, Transform, Unit } from './components';
import { SimContext } from './context';
import { UnitDef, UnitId } from './units';
import { spawnUnit } from './spawn';
import * as D from '../core/dmath';

/*
 * Segmented units: a front that drives (by its AI, or by whatever moves it,
 * like a train on its track) and a line of segments that follow its path,
 * each a unit of its own with its own health and weapon (UnitDef.chain).
 * Myriad's centipedes and Railhead's trains are built from this.
 *
 * The front keeps the path it has taken (Chain.trail); each segment heads
 * for the spot `spacing` times its place in the line back along that path,
 * so the line bends where the front turned. A new unit's segments start
 * bunched up where it was made and pay out behind it as it drives off.
 *
 * When a segment dies, the ones behind close up. A front with `shed`
 * passes its hits to the last segment while it has one, so a myriad gets
 * shorter instead of dying; without it, the segments stop where they are
 * once the front is gone and fight on where they stand.
 *
 * Segments have no AI and count nothing against the cap: the front stands
 * for the whole unit there. They do target and fire like any unit.
 */

/** How far the front moves before the next point goes on its trail. */
const STEP = 0.5;
/** How much quicker than the front a segment can move to catch up its place. */
const CATCH_UP = 1.6;

/** Make a new unit's segments, bunched up where it is (see spawnUnit). */
export function spawnSegments(world: World, ctx: SimContext, head: Entity, def: UnitDef, faction: number, squad: number): void {
  const chain = def.chain!;
  const t = world.req(head, Transform);
  const segs: Entity[] = [];
  const count = chain.count ?? chain.cars.length;
  for (let k = 0; k < count; k++) {
    const car = ctx.units[chain.cars[k % chain.cars.length] as UnitId];
    const e = spawnUnit(world, ctx, car, faction, t.x, t.z, squad, true);
    world.remove(e, Ai);
    world.req(e, Transform).heading = t.heading;
    world.add(e, Segment, { head });
    segs.push(e);
  }
  world.add(head, Chain, { segs, trail: [t.x, t.z], spacing: chain.spacing, shed: chain.shed === true });
}

/** Who takes a hit meant for `e`: the last segment, if `e` is a front that sheds them, otherwise `e`. */
export function hitTaker(world: World, e: Entity): Entity {
  const c = world.get(e, Chain);
  if (!c || !c.shed) return e;
  for (let k = c.segs.length - 1; k >= 0; k--) {
    const s = c.segs[k];
    if (world.isAlive(s) && (world.get(s, Health)?.hp ?? 0) > 0) return s;
  }
  return e;
}

/** How many segments a front still has. */
export function segmentsLeft(world: World, e: Entity): number {
  return world.get(e, Chain)?.segs.length ?? 0;
}

export function segmentSystem(_ctx: SimContext): System {
  return {
    name: 'segments',
    update(world, dt) {
      for (const head of world.query(Chain, Transform)) {
        const c = world.req(head, Chain);
        const ht = world.req(head, Transform);
        // Drop the dead; the rest close up.
        for (let k = c.segs.length - 1; k >= 0; k--) {
          const s = c.segs[k];
          if (!world.isAlive(s) || (world.get(s, Health)?.hp ?? 0) <= 0) c.segs.splice(k, 1);
        }
        if ((world.get(head, Health)?.hp ?? 0) <= 0) {
          // The front is gone: what's left stops where it is.
          for (const s of c.segs) if (world.isAlive(s)) world.remove(s, Segment);
          world.remove(head, Chain);
          continue;
        }
        if (c.segs.length === 0) continue;
        record(c, ht.x, ht.z);
        const speed = (world.get(head, Unit)?.def.speed ?? 2) * CATCH_UP + 1;
        follow(world, c, ht, speed * dt);
      }
    },
  };
}

/** Put the front's position on its trail when it has moved far enough, and forget what's further back than the line reaches. */
function record(c: Chain, x: number, z: number): void {
  const n = c.trail.length;
  const lx = c.trail[n - 2];
  const lz = c.trail[n - 1];
  if ((x - lx) * (x - lx) + (z - lz) * (z - lz) >= STEP * STEP) c.trail.push(x, z);
  // Keep a little more than the line's length.
  const keep = Math.ceil((c.segs.length + 2) * c.spacing / STEP) * 2 + 4;
  if (c.trail.length > keep * 2) c.trail.splice(0, c.trail.length - keep);
}

/** Move each segment toward its place along the trail, at most `step` this tick, facing the one in front. */
function follow(world: World, c: Chain, ht: Transform, step: number): void {
  // Walk back along the trail from the front: its current spot, then the points newest first.
  let px = ht.x;
  let pz = ht.z;
  let k = c.trail.length - 2;
  let walked = 0;
  let aheadX = ht.x;
  let aheadZ = ht.z;
  for (let i = 0; i < c.segs.length; i++) {
    const want = (i + 1) * c.spacing;
    let gx = px;
    let gz = pz;
    // Advance along the trail until `want` is reached or the trail runs out.
    while (true) {
      if (k < 0) {
        gx = px;
        gz = pz;
        break;
      }
      const qx = c.trail[k];
      const qz = c.trail[k + 1];
      const len = D.hypot(qx - px, qz - pz);
      if (walked + len >= want) {
        const f = len > 1e-6 ? (want - walked) / len : 0;
        gx = px + (qx - px) * f;
        gz = pz + (qz - pz) * f;
        // Leave the walk where it got to, so the next segment carries on from here.
        walked = want;
        px = gx;
        pz = gz;
        break;
      }
      walked += len;
      px = qx;
      pz = qz;
      k -= 2;
    }
    const s = c.segs[i];
    const t = world.req(s, Transform);
    const dx = gx - t.x;
    const dz = gz - t.z;
    const d = D.hypot(dx, dz);
    if (d > step) {
      t.x += (dx / d) * step;
      t.z += (dz / d) * step;
    } else {
      t.x = gx;
      t.z = gz;
    }
    const fx = aheadX - t.x;
    const fz = aheadZ - t.z;
    if (fx * fx + fz * fz > 0.01) t.heading = D.atan2(-fz, fx);
    aheadX = t.x;
    aheadZ = t.z;
    const m = world.get(s, Mover);
    if (m) {
      m.targetX = null;
      m.targetZ = null;
    }
  }
}

/** Whether `e` is a segment (it moves with its front and has no orders of its own). */
export function isSegment(world: World, e: Entity): boolean {
  return world.has(e, Segment);
}

/** The front of a segment's unit, or the entity itself. */
export function frontOf(world: World, e: Entity): Entity {
  return world.get(e, Segment)?.head ?? e;
}
