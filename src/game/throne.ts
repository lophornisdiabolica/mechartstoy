import { Entity, System, World } from '../core/ecs';
import { CellArea } from '../world/ground';
import { MOVE_RULES, MoveClass } from '../world/moveClasses';
import { Diver, Faction, Health, Mover, Pump, Targetable, Transform, Unit } from './components';
import { SimContext } from './context';
import * as D from '../core/dmath';

/*
 * The Tidal Throne: a harbour city on stilt legs, and an army that works the
 * water (a boss's sandbox doctrine; see the campaign tech tree's boss sheet).
 *
 * Deep walkers (movement class `deep`, UnitDef.dives). Squat walkers whose
 * feet keep to the bottom: they walk into water of any depth and across
 * under it, and come up dripping on the far side. With the water over one
 * deeper than it dives at (and no bridge over it) it's under, and sinks
 * out of sight (it crouches into the riverbed mud): nothing sees
 * it, nothing aims at it, shots and splash pass over it, and it can't fire
 * (it keeps walking at its target instead of standing off). So a river is a
 * covered way in for them, and the far bank is where they're met. The
 * Throne itself walks the same way on its stilt legs, but stands far too tall
 * to go under.
 *
 * Tide engines (UnitDef.pumps). Pump trucks that follow the army and stop by
 * a hollow where enemies on foot or wheels are standing, then pump it full.
 * White water boils up first (`pumping`, for `warn` seconds), and the
 * hollow costs a lot to route through, so everyone who can't swim gets out
 * of it (pondEscape, used by systems/ai.ts). Then the ground sinks into a
 * pond, deepest at the middle: land units still in it out of their depth
 * drown, and it's open water to boats, hovers and deep walkers. It drains
 * again after a while (a boat still on it runs aground), and the engine can
 * pump another. Only low ground floods (a hollow no higher than LOW above
 * the sea), never under buildings or by a bridge, and ponds don't overlap.
 */

/** Seconds between pond updates, and between a tide engine looking for a hollow. */
const TICK = 0.5;
const LOOK = 1;
/** How far above the sea the ground can be and still flood: low ground only. */
const LOW = 2.4;
/** How far the pond's banks rise as they go out, over the pond's depth: a bowl, not a pit. */
const RIM = 2.6;
/** Seconds the pond takes to fill once the warning's over, and to drain. */
const FILL = 2.5;
/** Route cost of a hollow about to flood (open ground is 1), from the warning until it's water. */
const HAZARD = 40;
/** Enemies a hollow needs in it (less twice its own side's) before a tide engine floods it. */
const WORTH = 3;
/** Most candidate spots a tide engine weighs at a look. */
const CANDIDATES = 12;
/** How far past the pond's edge a unit getting out of it goes. */
const CLEAR = 2;
/** Water over a diver it surfaces at, below the depth it dives at, so it doesn't bob in and out on a slope. */
const SURFACE_SLACK = 0.15;
/** How far a diver under the water sinks below its feet' place, so it's out of sight even in a shallow river, and how fast it sinks and rises. */
const SINK = 1.7;
const SINK_SPEED = 1.4;

/** Whether a unit is under the water (see Diver): out of sight, out of reach, holding fire. */
export function submerged(world: World, e: Entity): boolean {
  return world.get(e, Diver)?.under === true;
}

/** Whether deep walkers dive and surface: under once the water over one is deeper than it dives at. */
export function diveSystem(ctx: SimContext): System {
  const field = ctx.field;
  return {
    name: 'dive',
    update(world, dt) {
      for (const e of world.query(Diver, Transform, Unit)) {
        const diver = world.req(e, Diver);
        const t = world.req(e, Transform);
        const dives = world.req(e, Unit).def.dives ?? Infinity;
        const depth = field.deckAt(t.x, t.z) !== null ? 0 : field.seaLevel - field.heightAt(t.x, t.z);
        const under = diver.under ? depth > dives - SURFACE_SLACK : depth > dives;
        // It sinks out of sight as it goes under and rises as it comes up (ground follow put it on the bottom this tick).
        const want = under ? SINK : 0;
        diver.sink = diver.sink < want ? Math.min(want, diver.sink + SINK_SPEED * dt) : Math.max(want, diver.sink - SINK_SPEED * dt);
        t.y -= diver.sink;
        if (under === diver.under) continue;
        diver.under = under;
        ctx.events.emit(under ? 'dived' : 'surfaced', { entity: e, x: t.x, y: field.seaLevel, z: t.z });
      }
    },
  };
}

export type PondState = 'warning' | 'filling' | 'full' | 'draining';

/** A tide engine's pond: where it is, how far it's got, and the ground it sank (to put back when it drains). */
export interface Pond {
  x: number;
  z: number;
  radius: number;
  depth: number;
  side: number;
  engine: Entity;
  state: PondState;
  /** Sim time the current state started, and when it ends. */
  since: number;
  until: number;
  /** How long it stays full. */
  lasts: number;
  /** The map vertices it sinks, their heights before, and the pond's heights. */
  verts: number[];
  from: Float32Array;
  to: Float32Array;
  /** The map cells routes are warned off while it floods. */
  cells: number[];
  area: CellArea;
}

/** Whether a movement class would be out of its depth in this much water (flyers and swimmers never are). */
function sinks(move: MoveClass, depth: number): boolean {
  const rules = MOVE_RULES[move];
  return !rules.flies && rules.maxDepth < depth;
}

/**
 * Where a unit of this class at (x, z) should go to get out of a hollow
 * that's about to flood: just past the pond's edge, away from its middle.
 * Null if no pond's coming for it, or it can swim.
 */
export function pondEscape(ctx: SimContext, move: MoveClass, x: number, z: number): { x: number; z: number } | null {
  for (const p of ctx.ponds) {
    if (p.state !== 'warning' && p.state !== 'filling') continue;
    const d = D.hypot(x - p.x, z - p.z);
    if (d > p.radius + 0.5 || !sinks(move, 0.1)) continue;
    const away = d > 0.01 ? D.atan2(z - p.z, x - p.x) : 0;
    for (let n = 0; n < 12; n++) {
      const a = away + ((n % 2 === 0 ? 1 : -1) * Math.ceil(n / 2) * Math.PI) / 6;
      const ex = p.x + D.cos(a) * (p.radius + CLEAR);
      const ez = p.z + D.sin(a) * (p.radius + CLEAR);
      if (!ctx.field.contains(ex, ez, 1) || ctx.field.isWater(ex, ez)) continue;
      return { x: ex, z: ez };
    }
  }
  return null;
}

/** Tide engines picking hollows and pumping them, and their ponds filling, standing and draining. */
export function tideEngineSystem(ctx: SimContext): System {
  const field = ctx.field;
  const { cols, rows } = field.config;
  const stride = cols + 1;
  let acc = 0;
  /** Sets each vertex of a pond `share` of the way from its old height to the pond's. */
  const sink = (p: Pond, share: number) => {
    for (let n = 0; n < p.verts.length; n++) field.heights[p.verts[n]] = p.from[n] + (p.to[n] - p.from[n]) * share;
    field.changed(p.area);
  };
  const warn = (p: Pond, on: boolean) => {
    const hazard = ctx.navs.land.obstacles.hazard;
    for (const c of p.cells) hazard[c] = Math.max(0, hazard[c] + (on ? HAZARD : -HAZARD));
    ctx.navs.land.obstacles.record(p.area);
  };
  return {
    name: 'tideEngines',
    update(world, dt) {
      // Engines pumping hold still, every tick (the AI would have them follow the army).
      for (const e of world.query(Pump, Mover, Transform)) {
        const pump = world.req(e, Pump);
        if (!pump.pumping) continue;
        const mover = world.req(e, Mover);
        mover.targetX = mover.targetZ = null;
        mover.faceX = pump.x;
        mover.faceZ = pump.z;
      }
      acc += dt;
      if (acc < TICK) return;
      acc = 0;
      const now = world.time;
      // The ponds.
      for (let k = ctx.ponds.length - 1; k >= 0; k--) {
        const p = ctx.ponds[k];
        if (p.state === 'warning') {
          // An engine killed while it pumps leaves the hollow dry.
          if (!world.has(p.engine, Targetable)) {
            warn(p, false);
            ctx.ponds.splice(k, 1);
            continue;
          }
          if (now < p.until) continue;
          p.state = 'filling';
          p.since = now;
          p.until = now + FILL;
          const pump = world.get(p.engine, Pump);
          if (pump) pump.pumping = false;
          ctx.events.emit('flooded', { faction: p.side, x: p.x, z: p.z, radius: p.radius });
        }
        if (p.state === 'filling') {
          sink(p, Math.min(1, (now - p.since) / FILL));
          if (now < p.until) continue;
          p.state = 'full';
          p.since = now;
          p.until = now + p.lasts;
          warn(p, false);
          drown(world, ctx, p);
        } else if (p.state === 'full') {
          if (now < p.until) continue;
          p.state = 'draining';
          p.since = now;
          p.until = now + FILL;
        } else if (p.state === 'draining') {
          sink(p, 1 - Math.min(1, (now - p.since) / FILL));
          if (now < p.until) continue;
          aground(world, ctx, p);
          ctx.ponds.splice(k, 1);
        }
      }
      // The engines.
      for (const e of world.query(Pump, Unit, Transform, Faction)) {
        const pump = world.req(e, Pump);
        if (pump.pumping || now < pump.readyAt) continue;
        pump.readyAt = now + LOOK;
        const def = world.req(e, Unit).def.pumps!;
        const t = world.req(e, Transform);
        const side = world.req(e, Faction).id;
        const spot = hollow(world, ctx, side, t.x, t.z, def.reach, def.radius, def.depth);
        if (!spot) continue;
        const p = plan(ctx, spot.x, spot.z, def.radius, def.depth, stride, cols, rows);
        if (p.verts.length === 0) continue;
        const pond: Pond = { ...p, side, engine: e, state: 'warning', since: now, until: now + def.warn, lasts: def.lasts };
        ctx.ponds.push(pond);
        warn(pond, true);
        pump.pumping = true;
        pump.x = spot.x;
        pump.z = spot.z;
        pump.until = pond.until;
        pump.readyAt = now + def.every;
        ctx.events.emit('pumping', { entity: e, x: spot.x, z: spot.z, radius: def.radius, warn: def.warn });
      }
    },
  };
}

/**
 * The best hollow for a side's tide engine at (x, z) to flood: the spot
 * among the enemies on foot or wheels within reach that would catch the
 * most of them (less twice its own side's), if that's at least WORTH and
 * the spot can flood at all (see floodable). Null if there's none.
 */
function hollow(world: World, ctx: SimContext, side: number, x: number, z: number, reach: number, radius: number, depth: number): { x: number; z: number } | null {
  const spots: { x: number; z: number }[] = [];
  ctx.grid.forEachNear(x, z, reach, (other) => {
    if (spots.length >= CANDIDATES || world.get(other, Targetable)?.kind !== 'unit') return;
    const f = world.get(other, Faction);
    const move = world.get(other, Mover)?.move;
    if (!f || !move || !ctx.sides.hostile(side, f.id) || !sinks(move, depth * 0.5)) return;
    const t = world.req(other, Transform);
    if (floodable(ctx, t.x, t.z, radius)) spots.push({ x: t.x, z: t.z });
  });
  let best: { x: number; z: number } | null = null;
  let bestScore = WORTH - 1;
  for (const s of spots) {
    let score = 0;
    ctx.grid.forEachNear(s.x, s.z, radius, (other) => {
      if (world.get(other, Targetable)?.kind !== 'unit') return;
      const move = world.get(other, Mover)?.move;
      const f = world.get(other, Faction);
      if (!move || !f || !sinks(move, depth * 0.5)) return;
      if (ctx.sides.hostile(side, f.id)) score += 1;
      else if (ctx.sides.allied(side, f.id)) score -= 2;
    });
    if (score > bestScore) {
      bestScore = score;
      best = s;
    }
  }
  return best;
}

/** Whether a pond of this radius can go at (x, z): low dry ground, on the map, clear of buildings, bridges and other ponds. */
function floodable(ctx: SimContext, x: number, z: number, radius: number): boolean {
  const field = ctx.field;
  if (!field.contains(x, z, radius + 1) || field.isWater(x, z) || field.heightAt(x, z) > field.seaLevel + LOW) return false;
  if (field.nearBridge(x, z, radius + 1)) return false;
  for (const p of ctx.ponds) if (D.hypot(p.x - x, p.z - z) < p.radius + radius + 1) return false;
  let built = false;
  ctx.grid.forEachNear(x, z, radius + 6, (_other, d2, body) => {
    const b = body.building;
    if (b && Math.sqrt(d2) < radius + b.def.radius + 1) built = true;
  });
  return !built;
}

/** The ground a pond at (x, z) sinks: a bowl `depth` under the sea at its middle, rising to the banks; only ever lower than it was. */
function plan(ctx: SimContext, x: number, z: number, radius: number, depth: number, stride: number, cols: number, rows: number): Pick<Pond, 'x' | 'z' | 'radius' | 'depth' | 'verts' | 'from' | 'to' | 'cells' | 'area'> {
  const field = ctx.field;
  const cs = field.config.cellSize;
  const [ci, cj] = field.cellAt(x, z);
  const span = Math.ceil(radius / cs) + 1;
  const verts: number[] = [];
  const from: number[] = [];
  const to: number[] = [];
  let i0 = Infinity;
  let j0 = Infinity;
  let i1 = -Infinity;
  let j1 = -Infinity;
  for (let j = Math.max(0, cj - span); j <= Math.min(rows, cj + span + 1); j++) {
    for (let i = Math.max(0, ci - span); i <= Math.min(cols, ci + span + 1); i++) {
      const d = D.hypot(field.vertexX(i) - x, field.vertexZ(j) - z);
      if (d >= radius) continue;
      const k = j * stride + i;
      const h = field.heights[k];
      const r = d / radius;
      const want = field.seaLevel - depth + r * r * (depth + RIM);
      if (want >= h) continue;
      verts.push(k);
      from.push(h);
      to.push(want);
      i0 = Math.min(i0, i);
      j0 = Math.min(j0, j);
      i1 = Math.max(i1, i);
      j1 = Math.max(j1, j);
    }
  }
  const area: CellArea = { i0: Math.max(0, i0 - 2), j0: Math.max(0, j0 - 2), i1: Math.min(cols - 1, i1 + 1), j1: Math.min(rows - 1, j1 + 1) };
  const cells: number[] = [];
  if (verts.length > 0) {
    for (let j = area.j0; j <= area.j1; j++) {
      for (let i = area.i0; i <= area.i1; i++) {
        const cx = field.bounds.minX + (i + 0.5) * cs;
        const cz = field.bounds.minZ + (j + 0.5) * cs;
        if (D.hypot(cx - x, cz - z) < radius + 0.5) cells.push(j * cols + i);
      }
    }
  }
  return { x, z, radius, depth, verts, from: Float32Array.from(from), to: Float32Array.from(to), cells, area };
}

/** Land units still in a pond once it's full, out of their depth, drown. */
function drown(world: World, ctx: SimContext, p: Pond): void {
  const field = ctx.field;
  ctx.grid.forEachNear(p.x, p.z, p.radius + 1, (e) => {
    if (world.get(e, Targetable)?.kind !== 'unit') return;
    const move = world.get(e, Mover)?.move;
    const h = world.get(e, Health);
    if (!move || !h || h.hp <= 0) return;
    const t = world.req(e, Transform);
    if (field.deckAt(t.x, t.z) !== null) return;
    if (sinks(move, field.seaLevel - field.heightAt(t.x, t.z) - 0.1)) h.hp = 0;
  });
}

/** Boats still on a pond when it's drained run aground and are lost. */
function aground(world: World, ctx: SimContext, p: Pond): void {
  const field = ctx.field;
  ctx.grid.forEachNear(p.x, p.z, p.radius + 1, (e) => {
    const move = world.get(e, Mover)?.move;
    const h = world.get(e, Health);
    if (move !== 'naval' || !h || h.hp <= 0) return;
    const t = world.req(e, Transform);
    if (field.seaLevel - field.heightAt(t.x, t.z) < MOVE_RULES.naval.minDepth) h.hp = 0;
  });
}
