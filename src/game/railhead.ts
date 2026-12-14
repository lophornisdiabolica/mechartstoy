import { Entity, System, World } from '../core/ecs';
import { Ai, Armed, Building, Chain, Faction, Health, makeTransform, Mover, Renderable, Segment, Tilt, Transform, Unit } from './components';
import { SimContext } from './context';
import { canBuild, countByCategory } from './caps';
import { damageThrough } from './systems/projectiles';
import { newSquad, spawnUnit } from './spawn';
import { recordSquad } from './territory';
import { UnitId } from './units';
import { railAt, railNearest } from '../world/traits';
import * as D from '../core/dmath';

/*
 * Railhead: track laid in the battle, and the trains that run on it.
 *
 * Each rail yard (BuildingDef.railYard) plans up to LINES lines, on the
 * tracked vehicles' route grid: one into the nearest enemy base, and
 * branches to the nearest outposts its side doesn't hold that no line
 * passes already (SERVED). Where a branch's way runs along a line already
 * planned (NEAR), it shares that line's track and forks off where the two
 * part, so there's no second track laid beside the first near the yard;
 * it forks by SHARE of the way at the latest, so there's more than one
 * track where the fighting is. The routes'
 * corners are rounded off (ROUND) and cut into lengths that run end to end.
 * Nothing is laid at the start. The yard keeps LAYERS track layers, and
 * each works on whichever line it can: the end of a line with enemies near
 * it (DANGER) is left alone unless one of the side's trains stands close by
 * to cover it (ESCORT), so the layers go where the going is safe, and the
 * trains push the line on where it isn't. No two layers work on the same
 * length (a second one on a line lays the one after, AHEAD). Each length is
 * STEP long, takes LAY seconds, and lies along the ground under it, end to
 * end and across.
 *
 * The network grows as the battle goes (see grow): once no line leads to
 * a side still in the battle, a new line forks off the network where it
 * comes nearest the nearest enemy base left and runs on past whatever has
 * been beaten (tried at a few places along the network, else straight
 * from the yard, and never held back by MOST_LINES: a side must have a way
 * to every enemy left); and a line whose railhead has been held for STALL seconds
 * gets a flank line forking off it halfway back and going round to the
 * same goal, so trains can fight at more than one place at the front.
 * Lines to a beaten side's base are laid no further, and trains take them
 * last.
 *
 * Every line starts with its yard's spur (see spurOf): a straight length
 * of track there from the start, across the front of the yard and the mech
 * bay beside it, that is never broken. The lines leave it at its far end,
 * so all of a yard's lines share it, and trains change lines at the yard on
 * it, along the track.
 *
 * Trains (UnitDef.rides) come out of the yard like any unit and are put on
 * the spur in front of the building that made them, on the line with
 * fewest trains, once it's clear; they have no
 * AI, and it and its cars sit on the rails, lying as the track lies. A train runs out to the railhead (the end of the laid track, or the
 * first break in it), or up behind the train ahead, and stops to fight
 * whatever it meets on the way. Once it's badly hurt (RETREAT of its
 * health, front and cars together) it backs down the line to the yard,
 * mends there while no enemy is near (HEAL) and goes out again; trains behind it on the line back
 * up to let it by. A train changing lines changes where they share track if it can, else at the yard, easing across (SLIDE) rather than jumping. Trains on lines that fork off one another keep clear of
 * each other on the track they share. A troop car (UnitDef.drops) lets off a squad every so
 * often while its train stands at the railhead.
 *
 * Track and walls keep out of each other's way. The routes' corners are
 * rounded off only as far as they can be without cutting through a
 * building, the side's (and its allies') engineers put nothing up on track
 * it has planned (Tracks.crosses), and a length with a building on it (an
 * enemy wall built across the line) isn't laid or run over: trains stop
 * short of it and fight it, and the layers wait till it's down.
 *
 * Where the map has a railway (the rail line trait), a line can run
 * onto it and along it (see alongRail): those lengths are there from the
 * start, the map draws them, and they can't be broken. Trains on it stop
 * short of other trains there, the railway's own armoured train among them
 * (game/rail.ts keeps that one clear of Railhead's trains too).
 *
 * Track can be broken: shells and blasts that burst on enemy track wear
 * it down (Tracks.blast), and a length that's worn through is gone. Trains
 * stop at the break, and the layers go back to lay it again before they
 * go on.
 *
 * The track's lengths are entities with a Transform, a Tilt (fixed: the
 * tilt system leaves what isn't a unit alone) and a model, so the page
 * sees them like anything else; their wear lives here.
 */

/** How far a train's wheels stand above the middle of the track (on the rails' tops). */
const ON_RAILS = 0.19;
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
/** Most lines per yard, and how much further than the enemy base an outpost may be for a branch to it. */
const LINES = 3;
const BRANCH_LENGTH = 1.1;
/** An outpost a line already passes this near needs no line of its own. */
const SERVED = 8;
/** A branch shares the track of a line its way runs this near, and forks off where they part, but no further than SHARE of that line: past it they part anyway, so the front isn't one track all the trains queue on. */
const NEAR = 3;
const SHARE = 0.4;
/** How far each pass cuts a route's corners off, so track bends round them. */
const ROUND = [3, 1.5, 0.75];
/** A layer may lay this many pieces past the end of the track, so layers on one line work side by side, not on the same piece. */
const AHEAD = 3;
/** Layers kept per yard, and seconds before a lost one is replaced. */
const LAYERS = 3;
/** Seconds between a yard's looks at whether its network needs another line, and the most lines a yard keeps (see grow). */
const REPLAN = 10;
const MOST_LINES = 6;
/** A line whose railhead hasn't moved on for this long is stalled, and gets a flank line forking off it this far back along the way to its railhead, kept round the railhead (see branch). */
const STALL = 90;
const FLANK_BACK = 0.5;
const FLANK_WIDE = 14;
const FLANK_COST = 6;
/** Most flank lines a yard lays. */
const FLANKS = 2;
/** How many places along its network a yard tries to fork a line to a new enemy off (see grow). */
const FORK_TRIES = 5;
const REPLACE = 25;
/** A train backs to the yard below this share of its health, mends this share of each part's health a second there (only with no enemy within DANGER of it), and goes out again at RETURN. */
const RETREAT = 0.4;
const HEAL = 0.015;
const RETURN = 0.9;
/** Seconds a train stands at the end of its way with nothing to shoot before it goes back to the yard to take another line. */
const IDLE = 20;
/** Seconds a train takes to ease over onto another line at the yard. */
const SLIDE = 2.5;
/** And at most this fast, world units per second, over a longer way. */
const SLIDE_SPEED = 2.5;
/** Room between trains on a line. */
const GAP = 3;
/** Most trains (not counting a super unit) a side keeps: the yard builds no more till one is lost. */
const MOST_TRAINS = 3;
/** How far from buildings a route keeps, tried in turn (see route). */
const CLEARANCE = [2, 1.2];
/** A yard's spur (see spurOf): how far out in front of the yard it runs, its least length, and how near a mech bay must stand to the yard (along its facing, and across) for the spur to run past it. */
const SPUR_OUT = 3.5;
const SPUR_LEAST = 12;
const SPUR_BESIDE = 6;
const SPUR_REACH = 24;
/** How far a line runs on straight from where it forks before it turns (see track), so it bends off rather than kinking. */
const LEAD = 3;
/** How much longer a line may be for running along the map's railway (it's laid already), and the least of the railway worth it. */
const VIA_RAIL = 1.3;
const RAIL_RIDE = 15;
/** How near the railway's line both ends of a length lie for it to be the railway's own. */
const ON_LINE = 0.4;
/** Seconds between the slow checks (planning, layers' orders, trains joining the line). */
const TICK = 0.5;

interface Piece {
  x: number;
  z: number;
  heading: number;
  /** End to end (a little under STEP where the track bends). */
  len: number;
  entity: Entity | null;
  hp: number;
  /** On the map's own railway (the rail line trait): there from the start, drawn with the map, and never worn through. */
  rail?: boolean;
  /** Part of a yard's spur (see spurOf): there from the start and never worn through. */
  fixed?: boolean;
}

interface Line {
  faction: number;
  yard: Entity;
  pieces: Piece[];
  /** How far along the plan the track may go. */
  most: number;
  /** The yard's other lines this one shares track with from the start (it forks off them), and how far along they part. */
  shares: Map<Line, number>;
  /** Where it's going, and the side whose base that is (-1 for an outpost). */
  goal: { x: number; z: number };
  target: number;
  /** The furthest its first gap has been, and since when it's been no further (see grow). */
  gap: number;
  since: number;
  /** A flank line has gone round it already (or it is one). */
  flanked: boolean;
  /** It's a flank line, round a stalled one (see grow). */
  flank: boolean;
  /** Some of it runs on the map's railway, where other trains may be (see railAhead). */
  rail: boolean;
}

/** A layer's work: a piece of a line. */
interface Job {
  line: Line;
  k: number;
}

/** A rail yard's lines and the layers it keeps for them. */
interface Yard {
  entity: Entity;
  faction: number;
  lines: Line[];
  layers: Entity[];
  /** Each layer's piece and its progress on it. */
  job: Map<Entity, Job>;
  work: Map<Entity, number>;
  nextLayer: number;
  /** When it next looks at whether its network needs another line (see grow). */
  nextLook: number;
  /** The spur in front of it (and the mech bay) every line starts with, its far end where they leave it, and which way it runs there. */
  spur: Piece[];
  end: { x: number; z: number };
  dir: { x: number; z: number };
}

interface Train {
  entity: Entity;
  line: Line;
  /** How far along the line its front is. */
  s: number;
  length: number;
  dropAt: Map<Entity, number>;
  /** Backing down to the yard to mend. */
  back: boolean;
  /** Backing down to the yard to take another line, and how long it has stood idle. */
  shift: boolean;
  idle: number;
  /** Easing over onto a new line (see slideFrom): where its front and each car stood, and how far over it is (0 to 1). */
  slide?: { from: { x: number; z: number; heading: number }[]; k: number; span?: number };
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
    // Lines that share track share its pieces: wear each down once.
    const seen = new Set<Piece>();
    for (const line of this.lines) {
      if (!ctx.sides.hostile(faction, line.faction)) continue;
      for (const p of line.pieces) {
        if (p.entity === null || p.rail || p.fixed || seen.has(p)) continue;
        seen.add(p);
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

  /**
   * Whether a building of this radius at a point would stand on track a
   * side or its allies have planned (laid or not): their engineers keep
   * their walls and towers off it (see engineers.ts buildAt), so trains
   * never run through their own side's walls.
   */
  crosses(ctx: SimContext, side: number, x: number, z: number, radius: number): boolean {
    const reach = radius + CLEAR;
    for (const line of this.lines) {
      if (ctx.sides.hostile(side, line.faction)) continue;
      for (const p of line.pieces) if (D.hypot(p.x - x, p.z - z) <= reach + p.len / 2) return true;
    }
    return false;
  }
}

/** How far from a length of track's middle line a building keeps (a train's half-width and a little). */
const CLEAR = 1.2;

/** Whether a building stands on a length of track: its middle or either end is in a built-on cell. Trains stop short of it, and layers won't lay it. */
function builtOn(ctx: SimContext, p: { x: number; z: number; heading: number; len: number }): boolean {
  const nav = ctx.navs.for('tracked');
  const cx = (D.cos(p.heading) * p.len) / 2;
  const sx = (D.sin(p.heading) * p.len) / 2;
  return nav.builtAt(p.x, p.z) || nav.builtAt(p.x + cx, p.z - sx) || nav.builtAt(p.x - cx, p.z + sx);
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
          const planned = plan(world, ctx, e);
          if (!planned) continue;
          const { lines, spur } = planned;
          tracks.lines.push(...lines);
          for (const l of lines) prelay(world, ctx, l);
          tracks.yards.push({
            entity: e,
            faction: world.req(e, Faction).id,
            lines,
            spur: spur.pieces,
            end: spur.end,
            dir: spur.dir,
            layers: [],
            job: new Map(),
            work: new Map(),
            nextLayer: 0,
            nextLook: world.time + REPLAN,
          });
        }
        for (const yard of tracks.yards) layers(world, ctx, yard, trains, step);
        for (const yard of tracks.yards) grow(world, ctx, yard);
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

/** Plan a yard's lines: the main one toward the nearest enemy base, and branches to outposts its side doesn't hold that it doesn't pass already. */
function plan(world: World, ctx: SimContext, yard: Entity): { lines: Line[]; spur: Spur } | null {
  const faction = world.req(yard, Faction).id;
  const yt = world.req(yard, Transform);
  let goal: { x: number; z: number; faction: number } | null = null;
  let best = Infinity;
  for (const site of ctx.field.baseSites) {
    if (!ctx.sides.hostile(faction, site.faction) || ctx.sides.eliminated[site.faction]) continue;
    const d = D.hypot(site.x - yt.x, site.z - yt.z);
    if (d < best) {
      best = d;
      goal = site;
    }
  }
  if (!goal) return null;
  const spur = spurOf(world, yard, goal);
  const start = spur.end;
  // Every line runs along the spur first, and on from its end.
  const fromSpur = (to: { x: number; z: number }) => {
    const own = track(ctx, start, to, spur.dir);
    return own ? [...spur.pieces, ...own] : null;
  };
  const main = fromSpur(goal);
  if (!main) return null;
  const lines = [lineOf(faction, yard, main, REACH, goal, goal.faction)];
  const posts = ctx.outposts
    .filter((o) => o.owner !== faction && !(o.owner >= 0 && ctx.sides.allied(o.owner, faction)))
    .map((o) => ({ o, d: D.hypot(o.x - start.x, o.z - start.z) }))
    .filter((p) => p.d > STEP * 6 && p.d <= best * BRANCH_LENGTH)
    .sort((a, b) => a.d - b.d);
  for (const { o } of posts) {
    if (lines.length >= LINES) break;
    // A line that runs past the outpost already serves it: no need for another.
    if (lines.some((l) => l.pieces.slice(0, l.most).some((p) => D.hypot(p.x - o.x, p.z - o.z) <= SERVED))) continue;
    const direct = fromSpur(o);
    if (!direct) continue;
    // Where the way there runs along a line already planned, share that line's track and fork off it where they part.
    let from: Line | null = null;
    let shared = 0;
    for (const l of lines) {
      let k = 0;
      while (k < Math.floor(l.most * SHARE) && k < direct.length && direct.some((p) => D.hypot(p.x - l.pieces[k].x, p.z - l.pieces[k].z) <= NEAR)) k++;
      if (k > shared) {
        shared = k;
        from = l;
      }
    }
    let pieces: Piece[] | null;
    if (from && shared >= spur.pieces.length + 2) {
      const last = from.pieces[shared - 1];
      const own = track(ctx, endOf(last), o, aheadOf(last));
      pieces = own && own.length >= 4 ? [...from.pieces.slice(0, shared), ...own] : null;
    } else pieces = direct;
    if (pieces) lines.push(lineOf(faction, yard, pieces, 1, o, -1));
  }
  linkShares(lines);
  return { lines, spur };
}

interface Spur {
  pieces: Piece[];
  end: { x: number; z: number };
  dir: { x: number; z: number };
}

/**
 * A yard's spur: a straight length of track across the front of the yard
 * (SPUR_OUT out from it) and on across the front of the side's mech bay if
 * it stands beside the yard, at least SPUR_LEAST long, there from the start
 * and never broken. Every line runs along it first and leaves it at the end
 * nearer `goal`, so trains come out onto it in front of the building that
 * made them, and change lines at the yard on it, rolling along the track.
 */
function spurOf(world: World, yard: Entity, goal: { x: number; z: number }): Spur {
  const yt = world.req(yard, Transform);
  const faction = world.req(yard, Faction).id;
  const fx = D.cos(yt.heading);
  const fz = -D.sin(yt.heading);
  // Across the front: (sx, sz) is a quarter turn from facing.
  const sx = -fz;
  const sz = fx;
  const out = (world.req(yard, Building).def.radius ?? 2) + SPUR_OUT;
  const toGoal = (goal.x - yt.x) * sx + (goal.z - yt.z) * sz >= 0 ? 1 : -1;
  // From the yard (0 across) to the mech bay beside it, if there is one; else SPUR_LEAST on toward the goal's side.
  let lo = 0;
  let hi = 0;
  for (const e of world.query(Building, Transform, Faction)) {
    if (world.req(e, Faction).id !== faction || world.req(e, Building).def.id !== 'mechbay') continue;
    const t = world.req(e, Transform);
    const along = (t.x - yt.x) * fx + (t.z - yt.z) * fz;
    const across = (t.x - yt.x) * sx + (t.z - yt.z) * sz;
    if (Math.abs(along) > SPUR_BESIDE || Math.abs(across) > SPUR_REACH) continue;
    lo = Math.min(lo, across);
    hi = Math.max(hi, across);
  }
  if (hi - lo < SPUR_LEAST) {
    if (toGoal > 0) hi = lo + SPUR_LEAST;
    else lo = hi - SPUR_LEAST;
  }
  // A length past each end, so a train stands clear in front of the building it came out of.
  lo -= STEP;
  hi += STEP;
  const at = (a: number) => ({ x: yt.x + fx * out + sx * a, z: yt.z + fz * out + sz * a });
  const [a, b] = toGoal > 0 ? [at(lo), at(hi)] : [at(hi), at(lo)];
  const pieces = lengths([a, b]) ?? [];
  for (const p of pieces) p.fixed = true;
  const last = pieces[pieces.length - 1];
  return { pieces, end: last ? endOf(last) : b, dir: { x: sx * toGoal, z: sz * toGoal } };
}

/** Where a length of track ends, and which way it runs on from there. */
function endOf(p: Piece): { x: number; z: number } {
  return { x: p.x + (D.cos(p.heading) * p.len) / 2, z: p.z - (D.sin(p.heading) * p.len) / 2 };
}
function aheadOf(p: Piece): { x: number; z: number } {
  return { x: D.cos(p.heading), z: -D.sin(p.heading) };
}

/** A line of a yard's own, from its start to an enemy base. */
function fromYard(ctx: SimContext, yard: Yard, site: { x: number; z: number; faction: number }): Line | null {
  const own = track(ctx, yard.end, site, yard.dir);
  return own ? lineOf(yard.faction, yard.entity, [...yard.spur, ...own], REACH, site, site.faction) : null;
}

function lineOf(faction: number, yard: Entity, pieces: Piece[], reach: number, goal: { x: number; z: number }, target: number): Line {
  return {
    faction,
    yard,
    pieces,
    most: Math.max(4, Math.floor(pieces.length * reach)),
    shares: new Map(),
    goal: { x: goal.x, z: goal.z },
    target,
    gap: -1,
    since: 0,
    flanked: false,
    flank: false,
    rail: pieces.some((p) => p.rail),
  };
}

/** Whether a line still leads anywhere worth going: to an outpost, or to the base of a side still in the battle. */
function live(ctx: SimContext, line: Line): boolean {
  return line.target < 0 || !ctx.sides.eliminated[line.target];
}

/** How much track each pair of a yard's lines share from the start (lines that fork off one another share the same pieces up to the fork). */
function linkShares(lines: Line[]): void {
  for (const a of lines) {
    a.shares.clear();
    for (const b of lines) {
      if (a === b) continue;
      let k = 0;
      while (k < a.pieces.length && k < b.pieces.length && a.pieces[k] === b.pieces[k]) k++;
      if (k > 0) a.shares.set(b, k * STEP);
    }
  }
}

/**
 * Grow a yard's network as the battle goes. When no line leads to a side
 * still in the battle (the bases they were laid to have fallen), a new
 * line forks off the network where it comes nearest the nearest enemy
 * base left, and runs on there past whatever has been beaten. And a line
 * whose railhead hasn't moved on for STALL seconds gets a flank line: one
 * that forks off it well back from the front and goes round to the same
 * goal, keeping clear of where the line is held, so more than one train
 * can fight at the front (FLANKS at most, and none round a flank line).
 * At most MOST_LINES lines a yard, one new line a look.
 */
function grow(world: World, ctx: SimContext, yard: Yard): void {
  if (world.time < yard.nextLook) return;
  yard.nextLook = world.time + REPLAN;
  if (!world.isAlive(yard.entity) || (world.get(yard.entity, Health)?.hp ?? 0) <= 0) return;
  const add = (line: Line | null) => {
    if (!line) return false;
    yard.lines.push(line);
    ctx.tracks.lines.push(line);
    prelay(world, ctx, line);
    linkShares(yard.lines);
    return true;
  };
  if (!yard.lines.some((l) => l.target >= 0 && live(ctx, l))) {
    const yt = world.req(yard.entity, Transform);
    let site: { x: number; z: number; faction: number } | null = null;
    let best = Infinity;
    for (const b of ctx.field.baseSites) {
      if (!ctx.sides.hostile(yard.faction, b.faction) || ctx.sides.eliminated[b.faction]) continue;
      const d = D.hypot(b.x - yt.x, b.z - yt.z);
      if (d < best) {
        best = d;
        site = b;
      }
    }
    if (!site) return;
    // Out of the network where its planned track comes nearest the base, or failing a way from there, the next nearest
    // places along it. (Not held to MOST_LINES: a side must always have a way to every enemy left.)
    const forks: { l: Line; k: number; d: number }[] = [];
    for (const l of yard.lines) for (let i = 0; i < l.most; i++) forks.push({ l, k: i, d: D.hypot(l.pieces[i].x - site.x, l.pieces[i].z - site.z) });
    forks.sort((a, b) => a.d - b.d);
    const tried: { x: number; z: number }[] = [];
    for (const f of forks) {
      if (tried.length >= FORK_TRIES) break;
      const p = f.l.pieces[f.k];
      if (tried.some((q) => D.hypot(q.x - p.x, q.z - p.z) < STEP * 3)) continue;
      tried.push(p);
      if (add(branch(ctx, f.l, f.k, site, site.faction, null))) return;
    }
    // Nowhere off the network: a line of its own from the yard.
    if (add(fromYard(ctx, yard, site))) return;
  }
  // (Lines to a beaten side's base don't count: they lead nowhere now.)
  if (yard.lines.filter((l) => live(ctx, l)).length >= MOST_LINES) return;
  for (const line of yard.lines) {
    if (!live(ctx, line)) continue;
    // Held means no further than it has been for a while (track broken and laid again behind the front doesn't count as moving).
    const gap = firstGap(ctx, line) ?? line.most;
    if (gap > line.gap) {
      line.gap = gap;
      line.since = world.time;
      continue;
    }
    // (Counted from the end of the spur: it never forks off that.)
    const run = gap - yard.spur.length;
    if (line.flanked || gap >= line.most || run < 6 || world.time - line.since < STALL) continue;
    line.flanked = true;
    // (Flank lines toward a beaten side don't count: they lead nowhere now.)
    if (yard.lines.filter((l) => l.flank && live(ctx, l)).length >= FLANKS) continue;
    const flank = branch(ctx, line, yard.spur.length + Math.floor(run * FLANK_BACK), line.goal, line.target, line.pieces[gap]);
    if (flank) {
      // A flank line isn't flanked in turn.
      flank.flank = true;
      flank.flanked = true;
    }
    if (add(flank)) return;
  }
}

/**
 * A new line that shares `from`'s track up to its piece `k` and forks off
 * there to `goal`; with `avoid`, its route keeps round that point (the
 * cells within FLANK_WIDE of it cost FLANK_COST more each to cross), and
 * it's no line at all if it still comes within FLANK_WIDE / 2 of it.
 */
function branch(ctx: SimContext, from: Line, k: number, goal: { x: number; z: number }, target: number, avoid: { x: number; z: number } | null): Line | null {
  const last = from.pieces[k];
  const fork = endOf(last);
  const own = avoid ? avoiding(ctx, avoid, () => track(ctx, fork, goal, aheadOf(last))) : track(ctx, fork, goal, aheadOf(last));
  if (!own || own.length < 4) return null;
  if (avoid && own.some((p) => D.hypot(p.x - avoid.x, p.z - avoid.z) < FLANK_WIDE / 2)) return null;
  return lineOf(from.faction, from.yard, [...from.pieces.slice(0, k + 1), ...own], 1, goal, target);
}

/** Run a route search with the cells round a point made dearer to cross (on the nav grid's hazard costs, put back after). */
function avoiding<T>(ctx: SimContext, at: { x: number; z: number }, plan: () => T): T {
  const nav = ctx.navs.for('tracked');
  const hazard = nav.obstacles.hazard;
  const [ci, cj] = nav.cellOf(at.x, at.z);
  const r = Math.ceil(FLANK_WIDE / nav.cellSize);
  const touched: number[] = [];
  for (let j = Math.max(0, cj - r); j <= Math.min(nav.rows - 1, cj + r); j++) {
    for (let i = Math.max(0, ci - r); i <= Math.min(nav.cols - 1, ci + r); i++) {
      if ((i - ci) * (i - ci) + (j - cj) * (j - cj) > r * r) continue;
      const c = j * nav.cols + i;
      hazard[c] += FLANK_COST;
      touched.push(c);
    }
  }
  try {
    return plan();
  } finally {
    for (const c of touched) hazard[c] -= FLANK_COST;
  }
}

/**
 * Track along the tracked route from `start` to `goal`: the route's corners
 * rounded off, then cut into pieces STEP along it, each one running straight
 * from where the last one ends, so the lengths join end to end.
 */
function track(ctx: SimContext, start: { x: number; z: number }, goal: { x: number; z: number }, dir?: { x: number; z: number }): Piece[] | null {
  // Leaving track that runs `dir`, it runs on that way a little first, so the rounding turns it off smoothly.
  const lead = dir ? { x: start.x + dir.x * LEAD, z: start.z + dir.z * LEAD } : null;
  const from = lead && ctx.navs.for('tracked').fitsAt(lead.x, lead.z, 1) ? [start, lead] : [start];
  const own = route(ctx, from, goal);
  return alongRail(ctx, start, goal, own) ?? own;
}

/** A route of its own from `start` to `goal`, cut into lengths. */
function route(ctx: SimContext, from: { x: number; z: number }[], goal: { x: number; z: number }): Piece[] | null {
  const start = from[from.length - 1];
  // Well clear of buildings if it can be, else as close by them as a vehicle goes.
  for (const clear of CLEARANCE) {
    const path = ctx.navs.for('tracked').findPath(start, goal, clear);
    if (!path || path.length < 1) continue;
    // Rounded off as much as it can be without a corner cut through a building (a wall, a gate's posts). A way
    // whose track would touch one even unrounded is no way at all: the line would wait at it for good, if it's the side's own.
    for (let n = ROUND.length; n >= 0; n--) {
      let way: { x: number; z: number }[] = [...from, ...path];
      for (const cut of ROUND.slice(0, n)) way = round(way, cut);
      const pieces = lengths(way);
      if (!pieces) break;
      if (!pieces.some((p) => builtOn(ctx, p))) return pieces;
    }
  }
  return null;
}

/**
 * Where the map has a railway (the rail line trait), a route that runs
 * onto it, along it and off it again, if that's no more than VIA_RAIL
 * times as long as the way of its own (`own`) and rides RAIL_RIDE of it at
 * least: the lengths on the railway are there already (see prelay), so
 * only the lengths onto it and off it need laying.
 */
function alongRail(ctx: SimContext, start: { x: number; z: number }, goal: { x: number; z: number }, own: Piece[] | null): Piece[] | null {
  const rail = ctx.field.traits.rail;
  if (!rail) return null;
  const a = railNearest(rail, start.x, start.z);
  const b = railNearest(rail, goal.x, goal.z);
  if (Math.abs(b.s - a.s) < RAIL_RIDE) return null;
  const nav = ctx.navs.for('tracked');
  const on = railAt(rail, a.s);
  const off = railAt(rail, b.s);
  const onto = a.d < 1 ? [] : nav.findPath(start, on, 1.2);
  const offOf = b.d < 1 ? [] : nav.findPath(off, goal, 1.2);
  if (!onto || !offOf) return null;
  let first: { x: number; z: number }[] = [start, ...onto, on];
  let last: { x: number; z: number }[] = [off, ...offOf];
  for (const cut of ROUND) {
    first = round(first, cut);
    last = round(last, cut);
  }
  const along: { x: number; z: number }[] = [];
  const dir = b.s > a.s ? 1 : -1;
  for (let s = a.s + dir * rail.step; dir * (b.s - s) > 0; s += dir * rail.step) along.push(railAt(rail, s));
  const pieces = lengths([...first, ...along, ...last]);
  if (!pieces || (own && pieces.length > own.length * VIA_RAIL)) return null;
  // The lengths lying on the railway (both ends on its line) are the railway's own.
  const onLine = (x: number, z: number) => railNearest(rail, x, z).d <= ON_LINE;
  for (const p of pieces) {
    const cx = (D.cos(p.heading) * p.len) / 2;
    const sx = (D.sin(p.heading) * p.len) / 2;
    if (onLine(p.x + cx, p.z - sx) && onLine(p.x - cx, p.z + sx)) p.rail = true;
  }
  if (pieces.some((p) => !p.rail && builtOn(ctx, p))) return null;
  return pieces;
}

/** Lay a new line's lengths on the map's railway: they're there from the start. */
function prelay(world: World, ctx: SimContext, line: Line): void {
  for (const p of line.pieces) if (p.rail || p.fixed) lay(world, ctx, p, line.faction);
}

/** A route cut into pieces STEP along it, each one running straight from where the last one ends. */
function lengths(way: { x: number; z: number }[]): Piece[] | null {
  const pieces: Piece[] = [];
  let ax = way[0].x;
  let az = way[0].z;
  // Walk the rounded route, dropping a joint every STEP along it.
  let k = 1;
  let px = ax;
  let pz = az;
  let left = STEP;
  while (k < way.length) {
    const len = D.hypot(way[k].x - px, way[k].z - pz);
    if (len < left) {
      left -= len;
      px = way[k].x;
      pz = way[k].z;
      k++;
      continue;
    }
    px += ((way[k].x - px) * left) / len;
    pz += ((way[k].z - pz) * left) / len;
    left = STEP;
    pieces.push({
      x: (ax + px) / 2,
      z: (az + pz) / 2,
      heading: D.atan2(-(pz - az), px - ax),
      len: D.hypot(px - ax, pz - az),
      entity: null,
      hp: TRACK_HP,
    });
    ax = px;
    az = pz;
  }
  return pieces.length < 4 ? null : pieces;
}

/** A route with each corner cut off `cut` either side of it (or half the way to the next corner), so it bends instead of kinking. */
function round(way: { x: number; z: number }[], cut: number): { x: number; z: number }[] {
  if (way.length < 3) return way;
  const out = [way[0]];
  for (let k = 1; k < way.length - 1; k++) {
    const p = way[k];
    for (const q of [way[k - 1], way[k + 1]]) {
      const d = D.hypot(q.x - p.x, q.z - p.z);
      const f = d > 1e-6 ? Math.min(0.5, cut / d) : 0;
      out.push({ x: p.x + (q.x - p.x) * f, z: p.z + (q.z - p.z) * f });
    }
  }
  out.push(way[way.length - 1]);
  return out;
}

/** The first piece along a line that isn't laid (a break, or the end of the track) or has a building on it (an enemy wall across the line), or null if the line's done. */
function firstGap(ctx: SimContext, line: Line): number | null {
  for (let k = 0; k < line.most; k++) {
    const p = line.pieces[k];
    if (p.entity === null || (!p.fixed && !p.rail && builtOn(ctx, p))) return k;
  }
  return null;
}

/** Keep a yard's layers going: replace lost ones, and send each to lay a piece of a line it safely can, no two on the same piece. */
function layers(world: World, ctx: SimContext, yard: Yard, trains: Train[], dt: number): void {
  yard.layers = yard.layers.filter((e) => world.isAlive(e) && (world.get(e, Health)?.hp ?? 0) > 0);
  // A lost layer's job goes with it (or it would count as crew on its line for good).
  for (const e of [...yard.job.keys()]) if (!yard.layers.includes(e)) yard.job.delete(e);
  for (const e of [...yard.work.keys()]) if (!yard.layers.includes(e)) yard.work.delete(e);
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
    // Nobody lays track to a beaten side's base (see grow).
    if (!live(ctx, line)) continue;
    const gap = firstGap(ctx, line);
    if (gap === null) continue;
    const p = line.pieces[gap];
    if (!enemyNear(world, ctx, line.faction, p.x, p.z) || trainNear(world, trains, line.faction, p.x, p.z)) open.set(line, gap);
  }
  // A layer keeps its piece while it's still to lay and near the end of an open line; lines that share track share its pieces too, so a piece is anyone's only once.
  const taken = new Set<Piece>();
  const fits = (job: Job) => {
    const gap = open.get(job.line);
    const p = job.line.pieces[job.k];
    return gap !== undefined && job.k >= gap && job.k < gap + AHEAD && p.entity === null && !taken.has(p) && !builtOn(ctx, p);
  };
  for (const e of yard.layers) {
    const job = yard.job.get(e);
    if (job && fits(job)) taken.add(job.line.pieces[job.k]);
    else yard.job.delete(e);
  }
  for (const e of yard.layers) {
    const m = world.req(e, Mover);
    const t = world.req(e, Transform);
    let job = yard.job.get(e) ?? null;
    if (!job) {
      // The open line with least track laid (and fewest layers on it already), at its first piece nobody has.
      yard.work.delete(e);
      let score = Infinity;
      for (const [line, gap] of open) {
        const crew = [...yard.job.values()].filter((j) => j.line === line).length;
        for (let k = gap; k < Math.min(line.most, gap + AHEAD); k++) {
          const p = line.pieces[k];
          if (builtOn(ctx, p)) break;
          if (p.entity !== null || taken.has(p)) continue;
          const v = k + crew * 6;
          if (v < score) {
            score = v;
            job = { line, k };
          }
          break;
        }
      }
      if (job) {
        yard.job.set(e, job);
        taken.add(job.line.pieces[job.k]);
      }
    }
    if (!job) {
      // Nothing safe to lay: wait back from the end of the main line.
      const l = yard.lines[0];
      const gap = firstGap(ctx, l) ?? l.most;
      const back = l.pieces[Math.max(0, gap - 3)];
      m.targetX = back.x;
      m.targetZ = back.z;
      continue;
    }
    const p = job.line.pieces[job.k];
    m.targetX = p.x;
    m.targetZ = p.z;
    if (p.entity !== null || D.hypot(t.x - p.x, t.z - p.z) > AT) continue;
    const done = (yard.work.get(e) ?? 0) + dt;
    if (done < LAY) {
      yard.work.set(e, done);
      continue;
    }
    yard.work.set(e, 0);
    yard.job.delete(e);
    lay(world, ctx, p, job.line.faction);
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

/** Put a piece of track down, lying along the ground from one end to the other (and across), so it meets the next piece end to end on a slope too. */
function lay(world: World, ctx: SimContext, p: Piece, faction: number): void {
  if (p.entity !== null) return;
  const field = ctx.field;
  const cx = D.cos(p.heading);
  const sx = D.sin(p.heading);
  const half = p.len / 2;
  const back = field.surfaceAt(p.x - cx * half, p.z + sx * half);
  const front = field.surfaceAt(p.x + cx * half, p.z - sx * half);
  // Across: the ground under the left rail against the right (the hull's left is (sin, cos), as in systems/tilt.ts).
  const left = field.surfaceAt(p.x + sx * 0.6, p.z + cx * 0.6);
  const right = field.surfaceAt(p.x - sx * 0.6, p.z - cx * 0.6);
  const pitch = D.atan((front - back) / Math.max(0.5, p.len));
  const roll = -D.atan((left - right) / 1.2);
  const e = world.create();
  world.add(e, Transform, makeTransform(p.x, (front + back) / 2, p.z, p.heading));
  world.add(e, Tilt, { pitch, roll, ppitch: pitch, proll: roll, sx: p.x, sz: p.z, sheading: p.heading, wantPitch: pitch, wantRoll: roll, lift: 0 });
  world.add(e, Faction, { id: faction });
  p.entity = e;
  p.hp = TRACK_HP;
  // The map draws its own railway.
  if (p.rail) return;
  world.add(e, Renderable, { model: 'track', scale: 1 });
  ctx.events.emit('trackLaid', { x: p.x, z: p.z, faction });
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
  // It comes out onto its yard's spur in front of the building it was made in (see spurOf).
  const here = world.req(e, Transform);
  const yard = ctx.tracks.yards.filter((y) => y.faction === faction && world.isAlive(y.entity)).sort((a, b) => far(world, a.entity, here) - far(world, b.entity, here))[0];
  let at = 0;
  if (yard && yard.spur.length > 0) {
    let k = 0;
    yard.spur.forEach((p, i) => {
      if (D.hypot(p.x - here.x, p.z - here.z) < D.hypot(yard.spur[k].x - here.x, yard.spur[k].z - here.z)) k = i;
    });
    at = Math.min(yard.spur.length * STEP, (k + 0.5) * STEP + length / 2);
  }
  // The line (of the side's) with fewest trains that has enough laid track for the whole train and its start clear.
  let line: Line | null = null;
  let fewest = Infinity;
  for (const l of ctx.tracks.lines) {
    if (l.faction !== faction || (yard && l.yard !== yard.entity) || !roomAtStart(world, ctx, l, length, trains, null, at)) continue;
    // Lines to a beaten side's base last.
    const n = trains.filter((t) => t.line === l).length + (live(ctx, l) ? 0 : 100);
    if (n < fewest) {
      fewest = n;
      line = l;
    }
  }
  if (!line) return null;
  const from = standing(world, e);
  const s = place(world, line, e, length, at);
  const p = pointAt(line, s);
  ctx.events.emit('trainLaunched', {
    entity: e,
    faction,
    outpost: -1,
    x: p.x,
    z: p.z,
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
    // It rolls out of the yard onto the line rather than appearing on it.
    slide: { from, k: 0 },
  };
}

/** Whether a line (of the side's, its yard standing) has laid track for a whole train and its start clear of other trains (its own, or those on track it shares). */
function roomAtStart(world: World, ctx: SimContext, line: Line, length: number, trains: Train[], self: Train | null = null, at = 0): boolean {
  if (!world.isAlive(line.yard)) return false;
  const s = Math.max(length + STEP * 0.5, at);
  if ((firstGap(ctx, line) ?? line.most) * STEP < s + STEP * 0.5) return false;
  return !trains.some((t) => t !== self && t.s - t.length < Math.min(s + GAP, shared(line, t.line)) && t.s > s - length - GAP);
}

/** How far an entity stands from a point. */
function far(world: World, e: Entity, p: { x: number; z: number }): number {
  const t = world.req(e, Transform);
  return D.hypot(t.x - p.x, t.z - p.z);
}

/** How far along line `a` its track is also line `b`'s: all of it if they're the same line, up to the fork if `a` forks off `b` (or `b` off `a`), else none. */
function shared(a: Line, b: Line): number {
  return a === b ? Infinity : (a.shares.get(b) ?? 0);
}

/** Stand a train at the start of a line, its cars strung out behind it along the track; returns how far along its front is. */
function place(world: World, line: Line, e: Entity, length: number, from = 0): number {
  const s = Math.max(length + STEP * 0.5, from);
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
  // Turning from one length's way to the next's as it goes from the middle of one to the middle of the other.
  let turn = b.heading - a.heading;
  while (turn > Math.PI) turn -= 2 * Math.PI;
  while (turn < -Math.PI) turn += 2 * Math.PI;
  return { x, z, heading: a.heading + turn * u };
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
  // The nearest trains ahead and behind on the same track: its line, or the part of another line it shares.
  let ahead: Train | null = null;
  let behind = -Infinity;
  for (const o of trains) {
    if (o === t) continue;
    const c = shared(t.line, o.line);
    // None of it on this line's track (it's out past where their lines part).
    if (o.s - o.length >= c) continue;
    if (o.s > t.s) {
      if (!ahead || o.s - o.length < ahead.s - ahead.length) ahead = o;
    } else behind = Math.max(behind, Math.min(o.s, c));
  }
  const floor = Math.max(home, behind + t.length + GAP);
  // Make way for a train coming back down the line.
  const yielding = ahead !== null && (ahead.back || ahead.shift) && ahead.s - ahead.length - GAP < t.s + 0.5;
  // A train going to take another line changes onto it where the two share track, if it's on that part, rather than backing all the way to the yard.
  if (t.shift && !t.back) {
    const to = pick(world, ctx, t, trains, (l) => shared(t.line, l) >= t.s + STEP);
    if (to) {
      t.shift = false;
      t.idle = 0;
      t.line = to;
    }
  }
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
      const to = pick(world, ctx, t, trains, (l) => roomAtStart(world, ctx, l, t.length, trains, t));
      if (to) {
        // It eases over from where it stood onto the other line's start (they lie side by side at the yard).
        const from = standing(world, t.entity);
        t.line = to;
        t.s = place(world, to, t.entity, t.length);
        t.slide = { from, k: 0 };
      }
    }
  } else {
    const gap = firstGap(ctx, t.line);
    let limit = ((gap ?? t.line.most) - 0.5) * STEP;
    if (ahead) limit = Math.min(limit, ahead.s - ahead.length - GAP);
    if (t.line.rail) limit = Math.min(limit, railAhead(world, t));
    const busy = fighting(world, t.entity);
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
  // Front and cars ride on the rails: at the track's height, lying as it lies.
  sit(world, ctx, t.line, t.entity, t.s);
  const c = world.get(t.entity, Chain);
  if (c) {
    c.segs.forEach((car, i) => {
      // Each car exactly on the track behind the front (the segments system's trail follows it only roughly round bends).
      const at = pointAt(t.line, Math.max(0, t.s - (i + 1) * c.spacing));
      const ct = world.req(car, Transform);
      ct.x = at.x;
      ct.z = at.z;
      ct.heading = at.heading;
      sit(world, ctx, t.line, car, t.s - (i + 1) * c.spacing);
    });
  }
  if (t.slide) slideFrom(world, t, dt);
}

/**
 * How far a train can run before it comes up behind something else on the
 * map's railway: another side's train, a train of another of its side's
 * lines, or the railway's own armoured train (game/rail.ts), which keeps
 * clear of Railhead's trains in turn. Looks GAP + LOOK ahead.
 */
function railAhead(world: World, t: Train): number {
  const others: { x: number; z: number }[] = [];
  for (const e of world.query(Unit, Transform)) {
    if (!onRails(world, e) && world.req(e, Unit).def.id !== 'armouredTrain') continue;
    const front = world.get(e, Segment)?.head ?? e;
    if (front === t.entity) continue;
    others.push(world.req(e, Transform));
  }
  for (let s = t.s + 1; s <= t.s + GAP + LOOK; s += 1) {
    const k = Math.min(t.line.pieces.length - 1, Math.max(0, Math.floor(s / STEP)));
    if (!t.line.pieces[k].rail) continue;
    const p = pointAt(t.line, s);
    if (others.some((o) => D.hypot(o.x - p.x, o.z - p.z) < 1.2)) return s - GAP;
  }
  return Infinity;
}
/** How far past GAP a train on the map's railway looks for what's in its way. */
const LOOK = 3;

/** Of a train's yard's other lines that `ok` allows, the one with fewest trains (lines to a beaten side's base last). */
function pick(world: World, ctx: SimContext, t: Train, trains: Train[], ok: (l: Line) => boolean): Line | null {
  let to: Line | null = null;
  let fewest = Infinity;
  for (const l of ctx.tracks.lines) {
    if (l === t.line || l.yard !== t.line.yard || !world.isAlive(l.yard) || !ok(l)) continue;
    const n = trains.filter((o) => o.line === l).length + (live(ctx, l) ? 0 : 100);
    if (n < fewest) {
      fewest = n;
      to = l;
    }
  }
  return to;
}

/** Where a train's front and each car stand now. */
function standing(world: World, e: Entity): { x: number; z: number; heading: number }[] {
  const parts = [e, ...(world.get(e, Chain)?.segs ?? [])];
  return parts.map((p) => {
    const t = world.req(p, Transform);
    return { x: t.x, z: t.z, heading: t.heading };
  });
}

/**
 * A train put onto a new line eases over to it across SLIDE seconds
 * instead of jumping: each part is drawn from where it stood toward where
 * it now rides, so it reads as the train crossing over at the yard.
 */
function slideFrom(world: World, t: Train, dt: number): void {
  const slide = t.slide!;
  if (slide.span === undefined) {
    // Slow enough over a long way (a train rolling out from wherever the yard put it) not to rush.
    const tr = world.req(t.entity, Transform);
    slide.span = Math.max(SLIDE, D.hypot(tr.x - slide.from[0].x, tr.z - slide.from[0].z) / SLIDE_SPEED);
  }
  slide.k = Math.min(1, slide.k + dt / slide.span);
  const u = slide.k * slide.k * (3 - 2 * slide.k);
  const parts = [t.entity, ...(world.get(t.entity, Chain)?.segs ?? [])];
  parts.forEach((p, i) => {
    const from = slide.from[i];
    const tr = world.get(p, Transform);
    if (!from || !tr) return;
    tr.x = from.x + (tr.x - from.x) * u;
    tr.z = from.z + (tr.z - from.z) * u;
    let turn = tr.heading - from.heading;
    while (turn > Math.PI) turn -= 2 * Math.PI;
    while (turn < -Math.PI) turn += 2 * Math.PI;
    tr.heading = from.heading + turn * u;
  });
  if (slide.k >= 1) t.slide = undefined;
}

/** Put a train's front or car `s` along a line onto the rails there: up at the track's height, pitched and rolled as the length under it is (after the tilt system, which would lay it on the ground instead). */
function sit(world: World, ctx: SimContext, line: Line, e: Entity, s: number): void {
  const t = world.get(e, Transform);
  if (!t) return;
  const f = Math.max(0, s / STEP - 0.5);
  const k = Math.min(line.pieces.length - 1, Math.floor(f));
  const a = line.pieces[k];
  const b = line.pieces[Math.min(line.pieces.length - 1, k + 1)];
  const u = Math.min(1, f - k);
  const ya = a.entity !== null ? world.req(a.entity, Transform).y : ctx.field.surfaceAt(a.x, a.z);
  const yb = b.entity !== null ? world.req(b.entity, Transform).y : ctx.field.surfaceAt(b.x, b.z);
  t.y = ya + (yb - ya) * u + ON_RAILS;
  // Lying as the track lies, blended from one length's lie to the next's as it runs from the middle of one to the
  // middle of the other (rather than tipping over at the joint).
  const la = a.entity !== null ? world.get(a.entity, Tilt) : undefined;
  const lb = b.entity !== null ? world.get(b.entity, Tilt) : undefined;
  const tilt = world.get(e, Tilt);
  if (!tilt || (!la && !lb)) return;
  const from = la ?? lb!;
  const to = lb ?? la!;
  tilt.pitch = tilt.wantPitch = from.pitch + (to.pitch - from.pitch) * u;
  tilt.roll = tilt.wantRoll = from.roll + (to.roll - from.roll) * u;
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
  const gap = firstGap(ctx, t.line);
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
