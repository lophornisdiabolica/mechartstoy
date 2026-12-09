import { Entity, System, World } from '../core/ecs';
import { Ai, Armed, Building, Chain, Faction, Health, makeTransform, Mover, Renderable, Segment, Transform, Unit } from './components';
import { SimContext } from './context';
import { canBuild, countByCategory } from './caps';
import { damageThrough } from './systems/projectiles';
import { newSquad, spawnUnit } from './spawn';
import { recordSquad } from './territory';
import { UnitId } from './units';
import * as D from '../core/dmath';

/*
 * Railhead: track laid in the battle, and the trains that run on it.
 *
 * Each rail yard (BuildingDef.railYard) plans one line, on the tracked
 * vehicles' route grid, from its door toward the nearest enemy base, and
 * keeps two track layers. Nothing is laid at the start: the layers drive
 * out to the end of the track and put down the next length (STEP long)
 * every LAY seconds, so the line grows out from the base over the battle.
 * They stop for enemies near the end of the line, and the line stops
 * short of the enemy base (REACH of the way).
 *
 * Trains (UnitDef.rides) come out of the yard like any unit and are put on
 * the line's start once it's clear; they have no AI. A train runs out to
 * the railhead (the end of the laid track, or the first break in it), or
 * up behind the train ahead, and fights from there. It stops to fight
 * whatever it meets on the way, and it never backs up. A troop car
 * (UnitDef.drops) lets off a squad every so often while its train stands
 * at the railhead.
 *
 * Track can be broken: shells and blasts that burst on enemy track wear
 * it down (Tracks.blast), and a length that's worn through is gone. Trains
 * stop at the break, and the layers go back to lay it again before they
 * go on.
 *
 * The track's lengths are entities with a Transform and a model, so the
 * page sees them like anything else; their wear lives here.
 */

/** Length of one piece of track, and how much it takes before it's gone (and its armour). */
export const STEP = 2.5;
const TRACK_HP = 160;
const TRACK_ARMOR = 4;
/** Seconds a layer takes over one piece, and how close it has to be. */
const LAY = 1.6;
const AT = 2;
/** Enemies this near the end of the line hold the layers back. */
const DANGER = 13;
/** Furthest the line goes toward the enemy base, as a share of the way. */
const REACH = 0.9;
/** Layers kept per line, and seconds before a lost one is replaced. */
const LAYERS = 2;
const REPLACE = 25;
/** Room between trains on a line. */
const GAP = 3;
/** Most trains (not counting a super unit) a side keeps: the yard builds no more till one is lost. */
const MOST_TRAINS = 3;
/** Seconds between the slow checks (planning, layers' orders, trains joining the line). */
const TICK = 0.5;

interface Piece {
  x: number;
  z: number;
  heading: number;
  entity: Entity | null;
  hp: number;
}

interface Line {
  faction: number;
  yard: Entity;
  pieces: Piece[];
  /** How far along the plan the track may go. */
  most: number;
  layers: Entity[];
  /** Each layer's progress on the piece it's laying. */
  work: Map<Entity, number>;
  nextLayer: number;
}

interface Train {
  entity: Entity;
  line: Line;
  /** How far along the line its front is. */
  s: number;
  length: number;
  dropAt: Map<Entity, number>;
}

/** The sides' laid track, for blasts to wear down (see projectiles.ts). */
export class Tracks {
  readonly lines: Line[] = [];
  /** Each side's trains (on the line or waiting at the yard), not counting super units. */
  readonly trains = new Map<number, number>();

  /** Whether a side has room for another train (see canBuild). */
  roomFor(faction: number): boolean {
    return (this.trains.get(faction) ?? 0) < MOST_TRAINS;
  }

  /** A shot burst at a point: enemy track within its splash wears down, and a piece worn through is gone. */
  blast(world: World, ctx: SimContext, x: number, z: number, damage: number, splash: number, faction: number): void {
    const reach = splash + STEP * 0.5;
    for (const line of this.lines) {
      if (!ctx.sides.hostile(faction, line.faction)) continue;
      for (const p of line.pieces) {
        if (p.entity === null) continue;
        const d = D.hypot(p.x - x, p.z - z);
        if (d > reach) continue;
        p.hp -= damageThrough(damage * (d <= STEP * 0.5 ? 1 : 0.5), TRACK_ARMOR);
        if (p.hp > 0) continue;
        world.destroy(p.entity);
        p.entity = null;
        ctx.events.emit('trackBroken', { x: p.x, z: p.z, faction: line.faction });
      }
    }
  }

  get count(): number {
    return this.lines.length;
  }
}

export function railheadSystem(ctx: SimContext): System {
  const tracks = ctx.tracks;
  const trains: Train[] = [];
  /** Trains made at a yard and waiting for the line's start to clear. */
  const waiting: Entity[] = [];
  ctx.events.on('spawned', (ev) => {
    if (ev.def.rides) waiting.push(ev.entity);
  });
  let acc = 0;
  return {
    name: 'railhead',
    update(world, dt) {
      acc += dt;
      if (acc >= TICK) {
        const step = acc;
        acc = 0;
        for (const e of world.query(Building, Transform, Faction)) {
          if (!world.req(e, Building).def.railYard || world.req(e, Faction).id < 0) continue;
          if (tracks.lines.some((l) => l.yard === e)) continue;
          const line = plan(world, ctx, e);
          if (line) tracks.lines.push(line);
        }
        for (const line of tracks.lines) layers(world, ctx, line, step);
        for (let k = waiting.length - 1; k >= 0; k--) {
          const e = waiting[k];
          if (!world.isAlive(waiting[k]) || (world.get(e, Health)?.hp ?? 0) <= 0) {
            waiting.splice(k, 1);
            continue;
          }
          const t = board(world, ctx, e, trains);
          if (t) {
            trains.push(t);
            waiting.splice(k, 1);
          }
        }
        for (const t of trains) drop(world, ctx, t);
      }
      for (let k = trains.length - 1; k >= 0; k--) {
        const t = trains[k];
        if (!world.isAlive(t.entity) || (world.get(t.entity, Health)?.hp ?? 0) <= 0) trains.splice(k, 1);
        else run(world, t, trains, dt);
      }
      tracks.trains.clear();
      for (const e of [...waiting, ...trains.map((t) => t.entity)]) {
        if (!world.isAlive(e) || world.get(e, Unit)?.def.category === 'super') continue;
        const f = world.req(e, Faction).id;
        tracks.trains.set(f, (tracks.trains.get(f) ?? 0) + 1);
      }
    },
  };
}

/** Plan a yard's line toward the nearest enemy base: piece by piece along a route on the tracked grid. */
function plan(world: World, ctx: SimContext, yard: Entity): Line | null {
  const faction = world.req(yard, Faction).id;
  const yt = world.req(yard, Transform);
  let goal: { x: number; z: number } | null = null;
  let best = Infinity;
  for (const site of ctx.field.baseSites) {
    if (!ctx.sides.hostile(faction, site.faction)) continue;
    const d = D.hypot(site.x - yt.x, site.z - yt.z);
    if (d < best) {
      best = d;
      goal = site;
    }
  }
  if (!goal) return null;
  const nav = ctx.navs.for('tracked');
  // From just out of the yard's door (its front, the way it faces) toward the enemy.
  const r = (world.req(yard, Building).def.radius ?? 2) + 2.5;
  const out = { x: yt.x + D.cos(yt.heading) * r, z: yt.z - D.sin(yt.heading) * r };
  const start = nav.fitsAt(out.x, out.z, 1) ? out : { x: yt.x + ((goal.x - yt.x) / best) * r, z: yt.z + ((goal.z - yt.z) / best) * r };
  const path = nav.findPath(start, goal, 1.2);
  if (!path || path.length < 2) return null;
  // Even pieces along the route.
  const pieces: Piece[] = [];
  let px = start.x;
  let pz = start.z;
  let left = 0;
  const route = [start, ...path];
  for (let k = 1; k < route.length; k++) {
    const ax = route[k - 1].x;
    const az = route[k - 1].z;
    const bx = route[k].x;
    const bz = route[k].z;
    const len = D.hypot(bx - ax, bz - az);
    if (len < 1e-6) continue;
    const heading = D.atan2(-(bz - az), bx - ax);
    let along = left;
    while (along + STEP <= len + 1e-6) {
      const f = (along + STEP / 2) / len;
      px = ax + (bx - ax) * f;
      pz = az + (bz - az) * f;
      pieces.push({ x: px, z: pz, heading, entity: null, hp: TRACK_HP });
      along += STEP;
    }
    left = along - len;
  }
  if (pieces.length < 4) return null;
  return { faction, yard, pieces, most: Math.max(4, Math.floor(pieces.length * REACH)), layers: [], work: new Map(), nextLayer: 0 };
}

/** The first piece along a line that isn't laid (a break, or the end of the track), or null if the line's done. */
function firstGap(line: Line): number | null {
  for (let k = 0; k < line.most; k++) if (line.pieces[k].entity === null) return k;
  return null;
}

/** Keep a line's layers going: replace lost ones, send them to the next piece to lay, and lay it. */
function layers(world: World, ctx: SimContext, line: Line, dt: number): void {
  line.layers = line.layers.filter((e) => world.isAlive(e) && (world.get(e, Health)?.hp ?? 0) > 0);
  if (!world.isAlive(line.yard) || (world.get(line.yard, Health)?.hp ?? 0) <= 0) return;
  if (line.layers.length < LAYERS && world.time >= line.nextLayer && !ctx.outcome) {
    const yt = world.req(line.yard, Transform);
    const p = line.pieces[0];
    const e = spawnUnit(world, ctx, ctx.units.trackLayer, line.faction, (yt.x + p.x) / 2, (yt.z + p.z) / 2, undefined, true);
    world.remove(e, Ai);
    line.layers.push(e);
    line.nextLayer = world.time + (line.layers.length < LAYERS ? 4 : REPLACE);
  }
  const gap = firstGap(line);
  for (const e of line.layers) {
    const m = world.req(e, Mover);
    const t = world.req(e, Transform);
    if (gap === null) {
      // The line's done: wait by its end.
      const end = line.pieces[line.most - 1];
      m.targetX = end.x;
      m.targetZ = end.z;
      continue;
    }
    const p = line.pieces[gap];
    // Hold back by the last laid piece while enemies are about the next.
    if (enemyNear(world, ctx, line.faction, p.x, p.z)) {
      const back = line.pieces[Math.max(0, gap - 3)];
      m.targetX = back.x;
      m.targetZ = back.z;
      line.work.delete(e);
      continue;
    }
    m.targetX = p.x;
    m.targetZ = p.z;
    if (D.hypot(t.x - p.x, t.z - p.z) > AT) continue;
    const done = (line.work.get(e) ?? 0) + dt;
    if (done < LAY) {
      line.work.set(e, done);
      continue;
    }
    line.work.set(e, 0);
    lay(world, ctx, line, gap);
  }
}

function enemyNear(world: World, ctx: SimContext, faction: number, x: number, z: number): boolean {
  let found = false;
  ctx.grid.forEachNear(x, z, DANGER, (e) => {
    if (found || !world.has(e, Unit)) return;
    const f = world.get(e, Faction);
    if (f && ctx.sides.hostile(faction, f.id) && (world.get(e, Health)?.hp ?? 0) > 0) found = true;
  });
  return found;
}

/** Put a piece of track down. */
function lay(world: World, ctx: SimContext, line: Line, k: number): void {
  const p = line.pieces[k];
  const e = world.create();
  world.add(e, Transform, makeTransform(p.x, ctx.field.surfaceAt(p.x, p.z), p.z, p.heading));
  world.add(e, Renderable, { model: 'track', scale: 1 });
  world.add(e, Faction, { id: line.faction });
  p.entity = e;
  p.hp = TRACK_HP;
  ctx.events.emit('trackLaid', { x: p.x, z: p.z, faction: line.faction });
}

/** Put a new train on its side's line, at the start, if there's laid track there and room. */
function board(world: World, ctx: SimContext, e: Entity, trains: Train[]): Train | null {
  const faction = world.req(e, Faction).id;
  // It answers to nobody: this system drives it (and stands it by the yard till then).
  world.remove(e, Ai);
  const m = world.req(e, Mover);
  m.targetX = null;
  m.targetZ = null;
  const line = ctx.tracks.lines.find((l) => l.faction === faction && world.isAlive(l.yard));
  if (!line) return null;
  const c = world.get(e, Chain);
  const length = (c?.segs.length ?? 0) * (c?.spacing ?? 0);
  // Enough laid track for the whole train, and the start clear of other trains.
  const gap = firstGap(line) ?? line.most;
  if (gap * STEP < length + STEP) return null;
  if (trains.some((t) => t.line === line && t.s - t.length < length + GAP)) return null;
  const s = length + STEP * 0.5;
  const at = pointAt(line, s);
  const t = world.req(e, Transform);
  t.x = at.x;
  t.z = at.z;
  t.heading = at.heading;
  // The cars start strung out behind it along the track.
  if (c) {
    c.trail = [];
    for (let d = 0; d <= s; d += 0.5) {
      const q = pointAt(line, d);
      c.trail.push(q.x, q.z);
    }
    c.trail.push(at.x, at.z);
    c.segs.forEach((seg, i) => {
      const q = pointAt(line, Math.max(0, s - (i + 1) * c.spacing));
      const st = world.req(seg, Transform);
      st.x = q.x;
      st.z = q.z;
      st.heading = q.heading;
    });
  }
  ctx.events.emit('trainLaunched', { entity: e, faction, outpost: -1, x: at.x, z: at.z });
  return { entity: e, line, s, length, dropAt: new Map() };
}

/** A point `s` along a line's plan, and which way the track runs there. */
function pointAt(line: Line, s: number): { x: number; z: number; heading: number } {
  const f = Math.max(0, s / STEP - 0.5);
  const k = Math.min(line.pieces.length - 1, Math.floor(f));
  const a = line.pieces[k];
  const b = line.pieces[Math.min(line.pieces.length - 1, k + 1)];
  const u = Math.min(1, f - k);
  const x = a.x + (b.x - a.x) * u;
  const z = a.z + (b.z - a.z) * u;
  const heading = a === b ? a.heading : D.atan2(-(b.z - a.z), b.x - a.x);
  return { x, z, heading };
}

/** Run a train up the line: to the railhead or the next break, or up behind the train ahead; it stops to fight. */
function run(world: World, t: Train, trains: Train[], dt: number): void {
  const gap = firstGap(t.line);
  let limit = ((gap ?? t.line.most) - 0.5) * STEP;
  for (const o of trains) if (o !== t && o.line === t.line && o.s > t.s) limit = Math.min(limit, o.s - o.length - GAP);
  if (!fighting(world, t.entity) && t.s < limit) t.s = Math.min(limit, t.s + world.req(t.entity, Unit).def.speed * dt);
  const p = pointAt(t.line, t.s);
  const tr = world.req(t.entity, Transform);
  tr.x = p.x;
  tr.z = p.z;
  tr.heading = p.heading;
}

/** Whether a train's front or any of its cars has something in its sights (it stops to fight). */
function fighting(world: World, e: Entity): boolean {
  const aiming = (x: Entity) => {
    const target = world.get(x, Armed)?.target;
    return target != null && world.isAlive(target);
  };
  if (aiming(e)) return true;
  return (world.get(e, Chain)?.segs ?? []).some(aiming);
}

/** Troop cars let off a squad now and then while their train stands at the railhead. */
function drop(world: World, ctx: SimContext, t: Train): void {
  const c = world.get(t.entity, Chain);
  if (!c) return;
  const gap = firstGap(t.line);
  const end = ((gap ?? t.line.most) - 0.5) * STEP;
  if (t.s < end - t.length - GAP * 2) return;
  for (const car of c.segs) {
    const drops = world.get(car, Unit)?.def.drops;
    if (!drops) continue;
    const at = t.dropAt.get(car);
    if (at === undefined) {
      t.dropAt.set(car, world.time + drops.every / 3);
      continue;
    }
    if (world.time < at) continue;
    const def = ctx.units[drops.unit as UnitId];
    const counts = countByCategory(world, ctx.sides.count);
    if (!canBuild(ctx, counts, t.line.faction, def)) continue;
    t.dropAt.set(car, world.time + drops.every);
    const ct = world.req(car, Transform);
    const squad = newSquad(ctx);
    const ids: UnitId[] = [];
    for (let k = 0; k < drops.count; k++) {
      // Out of the side door.
      const side = k % 2 === 0 ? 1 : -1;
      const x = ct.x - D.sin(ct.heading) * side * 1.8 + D.cos(ct.heading) * (k - drops.count / 2) * 0.5;
      const z = ct.z - D.cos(ct.heading) * side * 1.8 - D.sin(ct.heading) * (k - drops.count / 2) * 0.5;
      spawnUnit(world, ctx, def, t.line.faction, x, z, squad);
      ids.push(def.id as UnitId);
    }
    recordSquad(ctx, squad, t.line.faction, ids);
  }
}

/** Whether `e` is part of a train (it's driven along track, not by orders). */
export function onRails(world: World, e: Entity): boolean {
  const front = world.get(e, Segment)?.head ?? e;
  return world.get(front, Unit)?.def.rides === true;
}
