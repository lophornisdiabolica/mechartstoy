import { Entity, System, World } from '../core/ecs';
import { Ai, Armed, Building, Chain, Faction, Health, makeTransform, Mover, Renderable, Segment, Transform, Unit } from './components';
import { SimContext } from './context';
import { canBuild, countByCategory } from './caps';
import { damageThrough } from './systems/projectiles';
import { wrapAngle } from './systems/movement';
import { newSquad, spawnUnit } from './spawn';
import { recordSquad } from './territory';
import { UnitId } from './units';
import * as D from '../core/dmath';

/*
 * Railhead: track laid in the battle, and the trains that run on it.
 *
 * Each rail yard (BuildingDef.railYard) plans up to LINES lines, on the
 * tracked vehicles' route grid: one toward the nearest enemy base (it stops
 * short of it, REACH of the way) and the others to the nearest outposts
 * its side doesn't hold that lie a different way. Nothing is laid at the
 * start. The yard keeps LAYERS track layers, and each works on whichever
 * line it can: the end of a line with enemies near it (DANGER) is left
 * alone unless one of the side's trains stands close by to cover it
 * (ESCORT), so the layers go where the going is safe, and the trains push
 * the line on where it isn't. Each length is STEP long and takes LAY
 * seconds; a train standing at the railhead has its own crew lay the next
 * length too, more slowly (CREW_LAY), under fire or not.
 *
 * Trains (UnitDef.rides) come out of the yard like any unit and are put on
 * the start of the line with fewest trains once it's clear; they have no
 * AI. A train runs out to the railhead (the end of the laid track, or the
 * first break in it), or up behind the train ahead, and stops to fight
 * whatever it meets on the way. Once it's badly hurt (RETREAT of its
 * health, front and cars together) it backs down the line to the yard,
 * mends there while no enemy is near (HEAL) and goes out again; trains behind it on the line back
 * up to let it by. A troop car (UnitDef.drops) lets off a squad every so
 * often while its train stands at the railhead.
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
/** Enemies this near the end of a line hold the layers back, unless one of the side's trains is this near it. */
const DANGER = 13;
const ESCORT = 20;
/** Furthest the main line goes toward the enemy base, as a share of the way. */
const REACH = 1;
/** Most lines per yard; a branch to an outpost must head off at least this far (radians) from the others, and be no longer than this share of the main line. */
const LINES = 3;
const SPREAD = 0.45;
const BRANCH_LENGTH = 1.1;
/** Layers kept per yard, and seconds before a lost one is replaced. */
const LAYERS = 3;
const REPLACE = 25;
/** A train backs to the yard below this share of its health, mends this share of each part's health a second there (only with no enemy within DANGER of it), and goes out again at RETURN. */
const RETREAT = 0.4;
const HEAL = 0.015;
const RETURN = 0.9;
/** Seconds a train stands at the end of its way with nothing to shoot before it goes back to the yard to take another line. */
const IDLE = 20;
/** Seconds a train's own crew takes to lay the length in front of it, when it stands at the railhead (under fire or not). */
const CREW_LAY = 4;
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
}

/** A rail yard's lines and the layers it keeps for them. */
interface Yard {
  entity: Entity;
  faction: number;
  lines: Line[];
  layers: Entity[];
  /** Each layer's line and its progress on the piece it's laying. */
  job: Map<Entity, Line>;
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
  /** The crew's progress on the length in front of it. */
  laying: number;
  /** Backing down to the yard to mend. */
  back: boolean;
  /** Backing down to the yard to take another line, and how long it has stood idle. */
  shift: boolean;
  idle: number;
}

/** The sides' laid track, for blasts to wear down (see projectiles.ts). */
export class Tracks {
  readonly lines: Line[] = [];
  readonly yards: Yard[] = [];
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
        ctx.events.emit('trackBroken', {
          x: p.x,
          z: p.z,
          faction: line.faction,
        });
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
          if (tracks.yards.some((y) => y.entity === e)) continue;
          const lines = plan(world, ctx, e);
          if (lines.length === 0) continue;
          tracks.lines.push(...lines);
          tracks.yards.push({
            entity: e,
            faction: world.req(e, Faction).id,
            lines,
            layers: [],
            job: new Map(),
            work: new Map(),
            nextLayer: 0,
          });
        }
        for (const yard of tracks.yards) layers(world, ctx, yard, trains, step);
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
        else run(world, ctx, t, trains, dt);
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

/** Plan a yard's lines: the main one toward the nearest enemy base, and branches to outposts its side doesn't hold that lie other ways. */
function plan(world: World, ctx: SimContext, yard: Entity): Line[] {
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
  if (!goal) return [];
  // From just out of the yard's door (its front, the way it faces) toward the enemy.
  const r = (world.req(yard, Building).def.radius ?? 2) + 2.5;
  const nav = ctx.navs.for('tracked');
  const out = {
    x: yt.x + D.cos(yt.heading) * r,
    z: yt.z - D.sin(yt.heading) * r,
  };
  const start = nav.fitsAt(out.x, out.z, 1)
    ? out
    : {
        x: yt.x + ((goal.x - yt.x) / best) * r,
        z: yt.z + ((goal.z - yt.z) / best) * r,
      };
  const main = route(ctx, faction, yard, start, goal, REACH);
  if (!main) return [];
  const lines = [main];
  const ways = [D.atan2(goal.z - start.z, goal.x - start.x)];
  const posts = ctx.outposts
    .filter((o) => o.owner !== faction && !(o.owner >= 0 && ctx.sides.allied(o.owner, faction)))
    .map((o) => ({ o, d: D.hypot(o.x - start.x, o.z - start.z) }))
    .filter((p) => p.d > STEP * 6 && p.d <= best * BRANCH_LENGTH)
    .sort((a, b) => a.d - b.d);
  for (const { o } of posts) {
    if (lines.length >= LINES) break;
    const way = D.atan2(o.z - start.z, o.x - start.x);
    if (ways.some((w) => Math.abs(wrapAngle(way - w)) < SPREAD)) continue;
    // Branches leave the yard a little to one side of the main line, so their first lengths don't lie on it.
    const side = lines.length % 2 === 1 ? 1 : -1;
    const off = {
      x: start.x - D.sin(yt.heading) * side * 2.2,
      z: start.z - D.cos(yt.heading) * side * 2.2,
    };
    const from = nav.fitsAt(off.x, off.z, 1) ? off : start;
    const line = route(ctx, faction, yard, from, o, 1);
    if (!line) continue;
    lines.push(line);
    ways.push(way);
  }
  return lines;
}

/** A line along the tracked route from `start` to `goal`, in even pieces, going `reach` of the way. */
function route(ctx: SimContext, faction: number, yard: Entity, start: { x: number; z: number }, goal: { x: number; z: number }, reach: number): Line | null {
  const path = ctx.navs.for('tracked').findPath(start, goal, 1.2);
  if (!path || path.length < 2) return null;
  const pieces: Piece[] = [];
  let left = 0;
  const way = [start, ...path];
  for (let k = 1; k < way.length; k++) {
    const ax = way[k - 1].x;
    const az = way[k - 1].z;
    const bx = way[k].x;
    const bz = way[k].z;
    const len = D.hypot(bx - ax, bz - az);
    if (len < 1e-6) continue;
    const heading = D.atan2(-(bz - az), bx - ax);
    let along = left;
    while (along + STEP <= len + 1e-6) {
      const f = (along + STEP / 2) / len;
      pieces.push({
        x: ax + (bx - ax) * f,
        z: az + (bz - az) * f,
        heading,
        entity: null,
        hp: TRACK_HP,
      });
      along += STEP;
    }
    left = along - len;
  }
  if (pieces.length < 4) return null;
  return {
    faction,
    yard,
    pieces,
    most: Math.max(4, Math.floor(pieces.length * reach)),
  };
}

/** The first piece along a line that isn't laid (a break, or the end of the track), or null if the line's done. */
function firstGap(line: Line): number | null {
  for (let k = 0; k < line.most; k++) if (line.pieces[k].entity === null) return k;
  return null;
}

/** Keep a yard's layers going: replace lost ones, and send each to lay the next piece of a line it safely can. */
function layers(world: World, ctx: SimContext, yard: Yard, trains: Train[], dt: number): void {
  yard.layers = yard.layers.filter((e) => world.isAlive(e) && (world.get(e, Health)?.hp ?? 0) > 0);
  if (!world.isAlive(yard.entity) || (world.get(yard.entity, Health)?.hp ?? 0) <= 0) return;
  if (yard.layers.length < LAYERS && world.time >= yard.nextLayer && !ctx.outcome) {
    const yt = world.req(yard.entity, Transform);
    const p = yard.lines[0].pieces[0];
    const e = spawnUnit(world, ctx, ctx.units.trackLayer, yard.faction, (yt.x + p.x) / 2, (yt.z + p.z) / 2, undefined, true);
    world.remove(e, Ai);
    yard.layers.push(e);
    yard.nextLayer = world.time + (yard.layers.length < LAYERS ? 4 : REPLACE);
  }
  // Which lines can be worked on now: those with a gap whose next piece is clear of enemies, or covered by a train.
  const open = new Map<Line, number>();
  for (const line of yard.lines) {
    const gap = firstGap(line);
    if (gap === null) continue;
    const p = line.pieces[gap];
    if (!enemyNear(world, ctx, line.faction, p.x, p.z) || trainNear(world, trains, line.faction, p.x, p.z)) open.set(line, gap);
  }
  const crew = (line: Line) => [...yard.job.values()].filter((l) => l === line).length;
  for (const e of yard.layers) {
    const m = world.req(e, Mover);
    const t = world.req(e, Transform);
    let line = yard.job.get(e) ?? null;
    if (!line || !open.has(line)) {
      // The open line with least track laid (and fewest layers on it already).
      yard.job.delete(e);
      line = null;
      let score = Infinity;
      for (const [l, gap] of open) {
        const v = gap + crew(l) * 6;
        if (v < score) {
          score = v;
          line = l;
        }
      }
      yard.work.delete(e);
      if (line) yard.job.set(e, line);
    }
    if (!line) {
      // Nothing safe to lay: wait back from the end of the line it was on (or the main line).
      const l = yard.lines[0];
      const gap = firstGap(l) ?? l.most;
      const back = l.pieces[Math.max(0, gap - 3)];
      m.targetX = back.x;
      m.targetZ = back.z;
      continue;
    }
    const gap = open.get(line)!;
    const p = line.pieces[gap];
    m.targetX = p.x;
    m.targetZ = p.z;
    if (D.hypot(t.x - p.x, t.z - p.z) > AT) continue;
    const done = (yard.work.get(e) ?? 0) + dt;
    if (done < LAY) {
      yard.work.set(e, done);
      continue;
    }
    yard.work.set(e, 0);
    lay(world, ctx, line, gap);
    const next = firstGap(line);
    if (next === null) open.delete(line);
    else open.set(line, next);
  }
}

/** Whether one of a side's trains stands near a point (it covers the layers there). */
function trainNear(world: World, trains: Train[], faction: number, x: number, z: number): boolean {
  return trains.some((t) => {
    if (t.back || world.req(t.entity, Faction).id !== faction) return false;
    const tt = world.req(t.entity, Transform);
    return D.hypot(tt.x - x, tt.z - z) <= ESCORT;
  });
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
  const c = world.get(e, Chain);
  const length = (c?.segs.length ?? 0) * (c?.spacing ?? 0);
  // The line (of the side's) with fewest trains that has enough laid track for the whole train and its start clear.
  let line: Line | null = null;
  let fewest = Infinity;
  for (const l of ctx.tracks.lines) {
    if (l.faction !== faction || !roomAtStart(world, l, length, trains)) continue;
    const n = trains.filter((t) => t.line === l).length;
    if (n < fewest) {
      fewest = n;
      line = l;
    }
  }
  if (!line) return null;
  const s = place(world, line, e, length);
  const at = pointAt(line, s);
  ctx.events.emit('trainLaunched', {
    entity: e,
    faction,
    outpost: -1,
    x: at.x,
    z: at.z,
  });
  return {
    entity: e,
    line,
    s,
    length,
    dropAt: new Map(),
    back: false,
    shift: false,
    idle: 0,
    laying: 0,
  };
}

/** Whether a line (of the side's, its yard standing) has laid track for a whole train and its start clear of other trains. */
function roomAtStart(world: World, line: Line, length: number, trains: Train[], self: Train | null = null): boolean {
  if (!world.isAlive(line.yard)) return false;
  if ((firstGap(line) ?? line.most) * STEP < length + STEP) return false;
  return !trains.some((t) => t !== self && t.line === line && t.s - t.length < length + GAP);
}

/** Stand a train at the start of a line, its cars strung out behind it along the track; returns how far along its front is. */
function place(world: World, line: Line, e: Entity, length: number): number {
  const s = length + STEP * 0.5;
  const at = pointAt(line, s);
  const t = world.req(e, Transform);
  t.x = at.x;
  t.z = at.z;
  t.heading = at.heading;
  const c = world.get(e, Chain);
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
  return s;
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

/**
 * Run a train along its line: out to the railhead or the next break, or up
 * behind the train ahead, stopping to fight; or, badly hurt, back down to
 * the yard to mend (and out again once it has). A train that has stood at
 * the end of its way with nothing to shoot for IDLE seconds goes back to
 * the yard too, and out along another line. A train backs up to make way
 * for one ahead of it that's coming back.
 */
function run(world: World, ctx: SimContext, t: Train, trains: Train[], dt: number): void {
  const speed = world.req(t.entity, Unit).def.speed;
  const home = t.length + STEP * 0.5;
  const share = health(world, t.entity);
  if (!t.back && share < RETREAT) t.back = true;
  // The nearest trains ahead and behind on the same line.
  let ahead: Train | null = null;
  let behind: Train | null = null;
  for (const o of trains) {
    if (o === t || o.line !== t.line) continue;
    if (o.s > t.s && (!ahead || o.s < ahead.s)) ahead = o;
    if (o.s <= t.s && (!behind || o.s > behind.s)) behind = o;
  }
  const floor = behind ? Math.max(home, behind.s + t.length + GAP) : home;
  // Make way for a train coming back down the line.
  const yielding = ahead !== null && (ahead.back || ahead.shift) && ahead.s - ahead.length - GAP < t.s + 0.5;
  if (t.back || t.shift || yielding) {
    t.s = Math.max(Math.min(t.s, floor), t.s - speed * dt);
    // Mending needs the yard: it's there, or up behind the trains standing there.
    if (t.back && t.s <= floor + 0.05) {
      const at = world.req(t.entity, Transform);
      if (!enemyNear(world, ctx, t.line.faction, at.x, at.z)) mend(world, t.entity, dt);
      if (health(world, t.entity) >= RETURN) t.back = false;
    }
    // At the yard, a train going to take another line, or one in the way of a train coming back, moves over to another line.
    if (!t.back && t.s <= home + 0.05 && (t.shift || yielding)) {
      // Out along the yard's line with fewest trains (not the one it came from), if there's room.
      t.shift = false;
      t.idle = 0;
      let to: Line | null = null;
      let fewest = Infinity;
      for (const l of ctx.tracks.lines) {
        if (l === t.line || l.yard !== t.line.yard || !roomAtStart(world, l, t.length, trains, t)) continue;
        const n = trains.filter((o) => o.line === l).length;
        if (n < fewest) {
          fewest = n;
          to = l;
        }
      }
      if (to) {
        t.line = to;
        t.s = place(world, to, t.entity, t.length);
        return;
      }
    }
  } else {
    const gap = firstGap(t.line);
    const railhead = ((gap ?? t.line.most) - 0.5) * STEP;
    let limit = railhead;
    if (ahead) limit = Math.min(limit, ahead.s - ahead.length - GAP);
    const busy = fighting(world, t.entity);
    // At the railhead, the train's own crew lays the next length, slowly, even under fire: the trains push the line on where the layers can't.
    if (gap !== null && !ahead && t.s >= railhead - STEP) {
      t.laying += dt;
      if (t.laying >= CREW_LAY) {
        t.laying = 0;
        lay(world, ctx, t.line, gap);
      }
    } else t.laying = 0;
    if (!busy && t.s < limit) t.s = Math.min(limit, t.s + speed * dt);
    // Standing at the end of its way with nothing to shoot: after a while, go and find another line.
    t.idle = !busy && t.s >= limit - 0.1 ? t.idle + dt : 0;
    if (t.idle >= IDLE && ctx.tracks.lines.some((l) => l !== t.line && l.yard === t.line.yard)) t.shift = true;
  }
  const p = pointAt(t.line, t.s);
  const tr = world.req(t.entity, Transform);
  tr.x = p.x;
  tr.z = p.z;
  // A train backing up still faces up the line.
  tr.heading = p.heading;
}

/** A train's health, front and cars together, as a share of what it started with. */
function health(world: World, e: Entity): number {
  let hp = 0;
  let max = 0;
  for (const x of [e, ...(world.get(e, Chain)?.segs ?? [])]) {
    const h = world.get(x, Health);
    if (!h) continue;
    hp += Math.max(0, h.hp);
    max += h.max;
  }
  return max > 0 ? hp / max : 0;
}

/** Mend a train at its yard, front and cars. */
function mend(world: World, e: Entity, dt: number): void {
  for (const x of [e, ...(world.get(e, Chain)?.segs ?? [])]) {
    const h = world.get(x, Health);
    if (h && h.hp > 0) h.hp = Math.min(h.max, h.hp + h.max * HEAL * dt);
  }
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
