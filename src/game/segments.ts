import { Entity, System, World } from '../core/ecs';
import { Ai, Chain, Hacked, Health, Mover, Segment, Transform, Unit } from './components';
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
 * With `track` (a train), the front keeps the path it has taken (Chain.trail); each car heads
 * for the spot `spacing` times its place in the line back along that path,
 * so the line bends where the front turned (where the track does). A
 * creature's segments hang one behind another like a rope instead, each
 * bent at most BEND off the line in front of it, so the body swings round
 * smoothly and never folds through itself (see trail). A new unit's
 * segments start bunched up where it was made and pay out behind it as it
 * moves off.
 *
 * When a creature's segment in the middle dies, it splits there: the
 * segments behind the gap go on as a unit of their own, the first of them
 * leading (see split). A train's cars close up instead. A front with `shed`
 * passes its hits to the last segment while it has one, so a myriad gets
 * shorter instead of dying; without it, the segments stop where they are
 * once the front is gone and fight on where they stand. With `promote` (a
 * Land-train, whose every car drives itself) the first car left takes over
 * as the front when the front dies, and the rest follow it (see handOver);
 * what's left is still a super, taking its cars' share of the super slot.
 *
 * Segments have no AI and count nothing against the cap: the front stands
 * for the whole unit there. They do target and fire like any unit.
 */

/** How far the front moves before the next point goes on its trail. */
const STEP = 0.5;
/** How much quicker than the front a segment can move to catch up its place. */
const CATCH_UP = 1.6;
/** Most a creature's body bends at each joint, radians (see trail): little enough that a whole Worm King can't coil into itself. */
const BEND = 0.5;
const BEND_COS = D.cos(BEND);
const BEND_SIN = D.sin(BEND);
/**
 * Most an off-rails train (chain.road) bends at each coupling, radians: free enough that a turn
 * at the front doesn't swing the whole line round at once, little enough that the cars themselves
 * (not their couplings, which the neck covers) only just touch at the inside of a tight bend.
 */
const ROAD_BEND = 0.9;
const ROAD_COS = D.cos(ROAD_BEND);
const ROAD_SIN = D.sin(ROAD_BEND);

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
    world.add(e, Segment, { head, bend: 0, lift: 0 });
    segs.push(e);
  }
  world.add(head, Chain, { segs, trail: [t.x, t.z], spacing: chain.spacing, shed: chain.shed === true, track: chain.track === true, promote: chain.promote === true, road: chain.road === true });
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
        // A creature broken in the middle splits there: what's behind the gap goes off as a unit of its own.
        // A train (or a creature lost at its tail) just closes up.
        const dead = (s: Entity) => !world.isAlive(s) || (world.get(s, Health)?.hp ?? 0) <= 0;
        if (!c.track) {
          const gap = c.segs.findIndex(dead);
          if (gap >= 0 && gap < c.segs.length - 1) {
            const rest = c.segs.splice(gap).slice(1).filter((s) => !dead(s));
            if (rest.length > 0) split(world, head, c, rest);
          }
        }
        for (let k = c.segs.length - 1; k >= 0; k--) if (dead(c.segs[k])) c.segs.splice(k, 1);
        if ((world.get(head, Health)?.hp ?? 0) <= 0) {
          // A Land-train's next car takes the wheel (the death system does it for a front killed later in the tick).
          if (c.promote) {
            handOver(world, head);
            continue;
          }
          // The front is gone: what's left stops where it is.
          for (const s of c.segs) if (world.isAlive(s)) world.remove(s, Segment);
          world.remove(head, Chain);
          continue;
        }
        if (c.segs.length === 0) continue;
        const speed = (world.get(head, Unit)?.def.speed ?? 2) * CATCH_UP + 1;
        if (c.track) {
          record(c, ht.x, ht.z);
          follow(world, c, ht, speed * dt);
        } else trail(world, c, ht, speed * dt);
      }
    },
  };
}

/**
 * Make `rest`, the segments behind a break, a unit of their own: the first
 * becomes a front, with a mind like the old front's (same squad, so the
 * same orders), and the others follow it. It keeps the old front's rules
 * (shedding hits on to its last segment). It came off a unit already paid
 * for, so it costs nothing against the cap (segments' capCost is 0).
 */
function split(world: World, head: Entity, c: Chain, rest: Entity[]): void {
  const front = rest[0];
  world.remove(front, Segment);
  const ai = world.get(head, Ai);
  if (ai) world.add(front, Ai, { ...ai, threat: null, escort: null, roleCheckAt: 0 });
  // Broken off a hacked unit: it goes home when the rest does, with a mind like the front's.
  const hacked = world.get(head, Hacked);
  if (hacked) world.add(front, Hacked, { ...hacked, ai: hacked.ai ? { ...hacked.ai, threat: null, escort: null } : null });
  const t = world.req(front, Transform);
  if (rest.length > 1) {
    for (const s of rest.slice(1)) world.req(s, Segment).head = front;
    // A train handed over (see handOver) keeps to its trail; a creature's broken-off half hangs behind its new head.
    const trail = c.track ? c.trail : [t.x, t.z];
    world.add(front, Chain, { segs: rest.slice(1), trail, spacing: c.spacing, shed: c.shed, track: c.track, promote: c.promote, road: c.road });
  }
}

/**
 * The front `head` of a chain with `promote` is dying (called by the death
 * system before it takes the front's mind away): the first car still going
 * becomes the front, with the old front's mind, and the others follow it
 * along a trail laid through where they stand, so none of them moves up.
 */
export function handOver(world: World, head: Entity): void {
  const c = world.get(head, Chain);
  if (!c?.promote) return;
  const alive = c.segs.filter((s) => world.isAlive(s) && (world.get(s, Health)?.hp ?? 0) > 0);
  world.remove(head, Chain);
  if (alive.length === 0) return;
  const trail: number[] = [];
  for (let k = alive.length - 1; k >= 0; k--) {
    const t = world.req(alive[k], Transform);
    trail.push(t.x, t.z);
  }
  split(world, head, { ...c, trail }, alive);
  // What's left is still a super to the Commander, and takes its cars' share of the super slot:
  // the next can be built, slower while this lives (see caps.ts trainShare, production.ts).
  const unit = world.get(alive[0], Unit);
  const lead = world.get(head, Unit)?.def;
  if (unit && lead?.category === 'super') unit.def = heirOf(unit.def, lead);
}

const heirs = new WeakMap<UnitDef, UnitDef>();
/** A car's def as the front of what's left of a super: a super, taking a car's share of the lost front's slot (see caps.ts). */
function heirOf(car: UnitDef, lead: UnitDef): UnitDef {
  if (car.heirOf) return car;
  let d = heirs.get(car);
  if (!d) {
    const cars = lead.chain ? 1 + (lead.chain.count ?? lead.chain.cars.length) : 1;
    d = { ...car, category: 'super', capCost: (lead.capCost ?? 1) / cars, heirOf: lead.id as UnitId, ...(lead.broadside ? { broadside: true } : {}) };
    heirs.set(car, d);
  }
  return d;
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
  let aheadHeading = ht.heading;
  let aheadY = ht.y;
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
    if (c.road) {
      // Off the rails: keep the spot's direction from the car in front, but a full spacing away and bent at most ROAD_BEND off that car's line.
      const bx = -D.cos(aheadHeading);
      const bz = D.sin(aheadHeading);
      let ux = gx - aheadX;
      let uz = gz - aheadZ;
      const u = D.hypot(ux, uz);
      if (u < 1e-4) {
        ux = bx;
        uz = bz;
      } else {
        ux /= u;
        uz /= u;
      }
      if (bx * ux + bz * uz < ROAD_COS) {
        const side = bx * uz - bz * ux < 0 ? -1 : 1;
        ux = bx * ROAD_COS - bz * ROAD_SIN * side;
        uz = bz * ROAD_COS + bx * ROAD_SIN * side;
      }
      gx = aheadX + ux * c.spacing;
      gz = aheadZ + uz * c.spacing;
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
    // An off-rails train's coupling necks turn toward the car ahead (a train on rails has none).
    if (c.road) bent(world, s, t, aheadHeading, aheadY, c.spacing);
    aheadX = t.x;
    aheadZ = t.z;
    aheadHeading = t.heading;
    aheadY = t.y;
    const m = world.get(s, Mover);
    if (m) {
      m.targetX = null;
      m.targetZ = null;
    }
  }
}

/**
 * Move a creature's segments: each one hangs `spacing` behind the one in
 * front, on the line from that one to where it stands now (a rope, so the
 * body swings round after the head instead of retracing its every step),
 * but never bent more than BEND off the line of the pieces in front of it,
 * so the body can't fold back or coil through itself. The first segment
 * keeps behind the head's own facing the same way, so a head turning to
 * look at something brings the body round after it. Each faces the one in
 * front of it.
 */
function trail(world: World, c: Chain, ht: Transform, step: number): void {
  let ax = ht.x;
  let az = ht.z;
  // Straight back from the piece in front: behind the head's facing, then along the line.
  let bx = -D.cos(ht.heading);
  let bz = D.sin(ht.heading);
  let aheadHeading = ht.heading;
  let aheadY = ht.y;
  for (const s of c.segs) {
    const t = world.req(s, Transform);
    let dx = t.x - ax;
    let dz = t.z - az;
    const d = D.hypot(dx, dz);
    if (d < 1e-4) {
      dx = bx;
      dz = bz;
    } else {
      dx /= d;
      dz /= d;
    }
    // Bent too far off the line: turn it back to the most it may bend, on the side it's bent to.
    const cross = bx * dz - bz * dx;
    const dot = bx * dx + bz * dz;
    if (dot < BEND_COS) {
      const side = cross < 0 ? -1 : 1;
      dx = bx * BEND_COS - bz * BEND_SIN * side;
      dz = bz * BEND_COS + bx * BEND_SIN * side;
    }
    const gx = ax + dx * c.spacing;
    const gz = az + dz * c.spacing;
    const mx = gx - t.x;
    const mz = gz - t.z;
    const m = D.hypot(mx, mz);
    if (m > step) {
      t.x += (mx / m) * step;
      t.z += (mz / m) * step;
    } else {
      t.x = gx;
      t.z = gz;
    }
    const fx = ax - t.x;
    const fz = az - t.z;
    const f = D.hypot(fx, fz);
    if (f > 0.1) {
      t.heading = D.atan2(-fz, fx);
      bx = -fx / f;
      bz = -fz / f;
    }
    bent(world, s, t, aheadHeading, aheadY, c.spacing);
    aheadHeading = t.heading;
    aheadY = t.y;
    ax = t.x;
    az = t.z;
    const mover = world.get(s, Mover);
    if (mover) {
      mover.targetX = null;
      mover.targetZ = null;
    }
  }
}

/** Note how the piece in front sits from this one, for drawing the neck between them (Segment.bend, lift). */
function bent(world: World, s: Entity, t: Transform, aheadHeading: number, aheadY: number, spacing: number): void {
  const seg = world.get(s, Segment);
  if (!seg) return;
  let d = aheadHeading - t.heading;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  seg.bend = d;
  seg.lift = D.atan2(aheadY - t.y, spacing);
}

/** Whether `e` is a segment (it moves with its front and has no orders of its own). */
export function isSegment(world: World, e: Entity): boolean {
  return world.has(e, Segment);
}

/** The front of a segment's unit, or the entity itself. */
export function frontOf(world: World, e: Entity): Entity {
  return world.get(e, Segment)?.head ?? e;
}

/** A unit's whole body: the entity and, for a front, its segments (alive ones, front to back). */
export function bodyOf(world: World, e: Entity): Entity[] {
  const c = world.get(e, Chain);
  return c ? [e, ...c.segs.filter((s) => world.isAlive(s))] : [e];
}
