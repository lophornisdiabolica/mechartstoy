import { Entity, System, World } from '../core/ecs';
import * as D from '../core/dmath';
import { Rng } from '../core/rng';
import { Faction, Hit, Mover, Transform, Unit } from './components';
import { SimContext } from './context';
import { applyDamage } from './systems/projectiles';
import type { UnitDef } from './units';
import type { Battlefield } from '../world/battlefield';
import type { MoveClass } from '../world/moveClasses';
import type { NavGrid } from '../world/navGrid';

/*
 * Minefield: mines, and the fields they make.
 *
 * Laying. A unit with `UnitDef.lays` (the mine-laying tracks, sappers, the
 * Sower) drops a mine every so often while the front is near (an enemy
 * within FRONT): behind it, or with `lays.ahead` out toward the nearest
 * enemy, where the enemy will come (the tracks throw theirs well out, the
 * sappers plant theirs a few steps forward), at least `spacing` from any other mine, never
 * on a road, a street, a bridge, rails or water, nor within CLEAR of water,
 * a cliff or a bridge's end (see layable). Mines a layer puts down
 * close together are one field. A side has at most `mineCap` mines out at
 * once, by the size of the map; fields never wear out, so the doctrine
 * simply lays more where the front has moved to.
 *
 * What a mine does. It goes off under an enemy ground vehicle (a tank, a
 * truck, a walker; not soldiers, aircraft, boats or hovercraft) and hurts
 * it, and less so other enemy vehicles right beside it. Nothing more. Fire
 * on the ground cooks mines off, and a lightning arc (Tempest) sets off the
 * ones where it lands.
 *
 * Hidden fields. Everyone watching sees the mines (render/mines.ts), but a
 * side only knows the enemy fields it has found: one went off under one of
 * its vehicles, one of its aircraft flew over it (SPOT), or it was set off
 * in plain view (fire, lightning). A field a side knows gets red flags, and
 * that side's vehicles plan their routes round it (`wary`: the field's
 * cells cost MINE_COST more on the nav grid while they plan). Its own side
 * and its allies always know their own fields, and their mines never go
 * off under them.
 *
 * The mines are copied to the page by version (snapshot/apply), like the
 * smoke, not as entities: there can be a couple of hundred of them.
 */

/** How near an enemy has to be for a layer to lay: the front. */
const FRONT = 30;
/** How far apart two mines a layer puts down can be and still be one field. */
const FIELD_GAP = 3.5;
/** How close to a mine a vehicle's edge has to come to set it off. */
const TRIGGER = 0.25;
/** A mine's blast: what it does to the vehicle on it, and to other enemy vehicles within BLAST of it (a share of that). */
const MINE_DAMAGE = 200;
const MINE_PIERCE = 0.6;
const BLAST = 1.6;
const BESIDE = 0.4;
/** How near an enemy aircraft has to fly to a mine to spot its field. */
const SPOT = 7;
/** How hot the ground under a mine has to burn to cook it off (see fire.ts). */
const COOK = 0.5;
/** How near where an arc lands a mine is set off. */
const ARC_REACH = 1.6;
/** Seconds between the slower checks: laying, spotting, fire. */
const CHECK = 0.5;
/** Extra route cost of a known field's cells, for that side's vehicles (wildfire's is 12; see NavObstacles.hazard). */
const MINE_COST = 10;
/** How far round each mine of a known field its route cost reaches: far enough that a tank's side clears it. */
const COST_REACH = 2.8;
/** Size of the buckets mines are kept in, for finding the ones near a point. */
const BUCKET = 4;
/** Mines a side may have out at once, per square unit of map. */
const MINES_PER_AREA = 1 / 140;

export interface Mine {
  x: number;
  z: number;
  faction: number;
  field: number;
}

interface Field {
  id: number;
  faction: number;
  /** Mines in it, by id. */
  mines: Set<number>;
  /** Sides that have found it (besides its own side and allies, who know it anyway). */
  known: Set<number>;
  /** The nav cells its route cost covers (null until a side first needs it). */
  cells: number[] | null;
  /** Where its newest mine is, to tell whether the next one joins it. */
  lastX: number;
  lastZ: number;
}

/** Whether a unit sets mines off: a ground vehicle, not soldiers, aircraft, boats or hovercraft. */
const TRIGGERS: ReadonlySet<MoveClass> = new Set(['tracked', 'wheeled', 'walker', 'climber', 'amphibious']);
export function setsOff(def: UnitDef): boolean {
  return def.class !== 'infantry' && TRIGGERS.has(def.move);
}

export class Mines {
  /** Bumped whenever a mine is laid or goes off, or a field is found: the page's copy is sent again. */
  version = 0;
  private readonly mines = new Map<number, Mine>();
  private readonly fields = new Map<number, Field>();
  private readonly buckets = new Map<number, number[]>();
  private readonly counts = new Map<number, number>();
  private nextMine = 1;
  private nextField = 1;
  /** Per side, the hostile fields it knows (rebuilt when a field is found or one changes). */
  private readonly knownCache = new Map<number, Field[]>();
  private knownVersion = -1;
  /** The page's copy: mines as drawn, with whether their field has been found by an enemy. */
  shown: { x: number; z: number; faction: number; flagged: boolean }[] = [];
  /**
   * Route plans measured for the sims' mine report, per side that planned
   * them (null, the usual, measures nothing): how many of its vehicles'
   * routes were planned knowing of enemy fields, how many of those went a
   * longer way than they would have without them, and the distance added.
   * Measuring plans each route a second time, so it's off in real battles.
   */
  detours: Map<number, { plans: number; rerouted: number; extra: number; plain: number }> | null = null;

  constructor(
    private readonly field: Battlefield,
    readonly rng: Rng,
  ) {}

  get count(): number {
    return this.mines.size;
  }

  /** How many mines a side may have out at once on this map. */
  cap(): number {
    return Math.max(20, Math.round(this.field.width * this.field.depth * MINES_PER_AREA));
  }

  out(faction: number): number {
    return this.counts.get(faction) ?? 0;
  }

  private bucketOf(x: number, z: number): number {
    return Math.floor((x - this.field.bounds.minX) / BUCKET) * 4096 + Math.floor((z - this.field.bounds.minZ) / BUCKET);
  }

  /** Every mine within `r` of (x, z), with its id. */
  near(x: number, z: number, r: number, visit: (id: number, m: Mine) => void): void {
    const b = this.field.bounds;
    const i0 = Math.floor((x - r - b.minX) / BUCKET);
    const i1 = Math.floor((x + r - b.minX) / BUCKET);
    const j0 = Math.floor((z - r - b.minZ) / BUCKET);
    const j1 = Math.floor((z + r - b.minZ) / BUCKET);
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const ids = this.buckets.get(i * 4096 + j);
        if (!ids) continue;
        for (const id of ids) {
          const m = this.mines.get(id)!;
          if ((m.x - x) * (m.x - x) + (m.z - z) * (m.z - z) <= r * r) visit(id, m);
        }
      }
    }
  }

  /** Lay a mine for `faction` at (x, z), joining `field` if it's near that field's newest mine, else starting one. Returns the field. */
  lay(x: number, z: number, faction: number, field: number | null): number {
    let f = field !== null ? this.fields.get(field) : undefined;
    if (!f || f.faction !== faction || D.hypot(x - f.lastX, z - f.lastZ) > FIELD_GAP) {
      f = { id: this.nextField++, faction, mines: new Set(), known: new Set(), cells: null, lastX: x, lastZ: z };
      this.fields.set(f.id, f);
    }
    const id = this.nextMine++;
    this.mines.set(id, { x, z, faction, field: f.id });
    const key = this.bucketOf(x, z);
    const ids = this.buckets.get(key);
    if (ids) ids.push(id);
    else this.buckets.set(key, [id]);
    f.mines.add(id);
    f.cells = null;
    f.lastX = x;
    f.lastZ = z;
    this.counts.set(faction, this.out(faction) + 1);
    this.version++;
    return f.id;
  }

  /** Take a mine off the map (it went off). */
  remove(id: number): void {
    const m = this.mines.get(id);
    if (!m) return;
    this.mines.delete(id);
    const ids = this.buckets.get(this.bucketOf(m.x, m.z))!;
    ids.splice(ids.indexOf(id), 1);
    const f = this.fields.get(m.field)!;
    f.mines.delete(id);
    f.cells = null;
    if (f.mines.size === 0) this.fields.delete(f.id);
    this.counts.set(m.faction, this.out(m.faction) - 1);
    this.version++;
  }

  /** `faction` has found this mine's field (and so have its allies, who share what they know). */
  learn(ctx: SimContext, id: number, faction: number): void {
    const m = this.mines.get(id);
    if (!m) return;
    const f = this.fields.get(m.field)!;
    if (!ctx.sides.hostile(faction, f.faction) || this.knows(ctx, faction, f)) return;
    f.known.add(faction);
    this.version++;
    // Routes planned through it are planned again (see movement.ts).
    const cells = this.cellsOf(ctx.navs.land, f);
    if (cells.length > 0) {
      const nav = ctx.navs.land;
      let i0 = Infinity, j0 = Infinity, i1 = -Infinity, j1 = -Infinity;
      for (const c of cells) {
        const i = c % nav.cols;
        const j = (c - i) / nav.cols;
        i0 = Math.min(i0, i);
        i1 = Math.max(i1, i);
        j0 = Math.min(j0, j);
        j1 = Math.max(j1, j);
      }
      nav.obstacles.record({ i0, j0, i1, j1 });
    }
  }

  /** Whether `faction` knows field `f`: its own side's or an ally's, or found by it or an ally. */
  private knows(ctx: SimContext, faction: number, f: Field): boolean {
    if (!ctx.sides.hostile(faction, f.faction)) return true;
    for (const k of f.known) if (!ctx.sides.hostile(faction, k)) return true;
    return false;
  }

  /** The enemy fields `faction` knows of. */
  private knownBy(ctx: SimContext, faction: number): Field[] {
    if (this.knownVersion !== this.version) {
      this.knownCache.clear();
      this.knownVersion = this.version;
    }
    let list = this.knownCache.get(faction);
    if (!list) {
      list = [];
      for (const f of this.fields.values()) if (f.known.size > 0 && ctx.sides.hostile(faction, f.faction) && this.knows(ctx, faction, f)) list.push(f);
      this.knownCache.set(faction, list);
    }
    return list;
  }

  /** Whether `faction` knows of any enemy field at all (so its vehicles' routes are planned round them). */
  wary(ctx: SimContext, faction: number): boolean {
    return this.fields.size > 0 && this.knownBy(ctx, faction).length > 0;
  }

  private cellsOf(nav: NavGrid, f: Field): number[] {
    if (f.cells) return f.cells;
    const cells = new Set<number>();
    const r = Math.ceil(COST_REACH / nav.cellSize);
    for (const id of f.mines) {
      const m = this.mines.get(id)!;
      const [ci, cj] = nav.cellOf(m.x, m.z);
      for (let j = Math.max(0, cj - r); j <= Math.min(nav.rows - 1, cj + r); j++) {
        for (let i = Math.max(0, ci - r); i <= Math.min(nav.cols - 1, ci + r); i++) {
          const c = nav.center(i, j);
          if (D.hypot(c.x - m.x, c.z - m.z) <= COST_REACH) cells.add(j * nav.cols + i);
        }
      }
    }
    f.cells = [...cells].sort((a, b) => a - b);
    return f.cells;
  }

  /**
   * Plan with the enemy fields `faction` knows made dearer to cross: their
   * cells cost MINE_COST more on the nav grid's hazard costs while `plan`
   * runs, and are put back after (the grid is shared by every side).
   */
  minding<T>(ctx: SimContext, faction: number, plan: () => T): T {
    const known = this.knownBy(ctx, faction);
    if (known.length === 0) return plan();
    const nav = ctx.navs.land;
    const hazard = nav.obstacles.hazard;
    const touched: number[] = [];
    for (const f of known) {
      for (const c of this.cellsOf(nav, f)) {
        hazard[c] += MINE_COST;
        touched.push(c);
      }
    }
    try {
      return plan();
    } finally {
      for (const c of touched) hazard[c] -= MINE_COST;
    }
  }

  /** For the sims' report: a route planned round known fields, beside the one planned as if they weren't there. */
  noteRoute(faction: number, from: { x: number; z: number }, minded: { x: number; z: number }[] | null, plain: { x: number; z: number }[] | null): void {
    if (!this.detours || !minded || !plain) return;
    const length = (path: { x: number; z: number }[]) => {
      let d = 0;
      let at = from;
      for (const p of path) {
        d += D.hypot(p.x - at.x, p.z - at.z);
        at = p;
      }
      return d;
    };
    const a = length(minded);
    const b = length(plain);
    let row = this.detours.get(faction);
    if (!row) this.detours.set(faction, (row = { plans: 0, rerouted: 0, extra: 0, plain: 0 }));
    row.plans++;
    if (a > b + 1) {
      row.rerouted++;
      row.extra += a - b;
      row.plain += b;
    }
  }

  /** Mines as the page draws them: x, z, faction and whether an enemy has found its field, four numbers each. */
  snapshot(ctx: SimContext): number[] {
    const out: number[] = [];
    for (const m of this.mines.values()) {
      const f = this.fields.get(m.field)!;
      out.push(m.x, m.z, m.faction, f.known.size > 0 && [...f.known].some((k) => ctx.sides.hostile(k, f.faction)) ? 1 : 0);
    }
    return out;
  }

  /** The mines to draw: the page's copy, or (with the battle on the page itself, ?worker=0) the mines themselves. */
  drawn(ctx: SimContext): Mines['shown'] {
    if (this.applied) return this.shown;
    const out: Mines['shown'] = [];
    const s = this.snapshot(ctx);
    for (let k = 0; k + 3 < s.length; k += 4) out.push({ x: s[k], z: s[k + 1], faction: s[k + 2], flagged: s[k + 3] === 1 });
    return out;
  }

  private applied = false;

  apply(snapshot: number[]): void {
    this.applied = true;
    const shown: Mines['shown'] = [];
    for (let k = 0; k + 3 < snapshot.length; k += 4) shown.push({ x: snapshot[k], z: snapshot[k + 1], faction: snapshot[k + 2], flagged: snapshot[k + 3] === 1 });
    this.shown = shown;
    this.version++;
  }

  /** Every mine, with its id (for the system and tests). */
  forEach(visit: (id: number, m: Mine) => void): void {
    for (const [id, m] of this.mines) visit(id, m);
  }
}

/** Ground mines aren't laid on: roads, streets, rails, aprons, and bridges and water. */
const NO_MINES = new Set(['road', 'paving', 'ballast', 'apron']);
/**
 * How far a mine keeps from water, cliffs and other ground vehicles can't cross, and from a bridge's ends: a lane at
 * least this wide stays clear along every shore and cliff, so a narrow neck of land or a pass between cliffs is never
 * mined shut, and the enemy always has a way past a field (without it, wet and rugged maps stalled for an hour).
 */
const CLEAR = 5;
const AROUND = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [D.cos((k * Math.PI) / 4), D.sin((k * Math.PI) / 4)]);
function layable(ctx: SimContext, x: number, z: number): boolean {
  const field = ctx.field;
  if (field.isWater(x, z) || field.deckAt(x, z) !== null || field.nearBridge(x, z, CLEAR)) return false;
  if (NO_MINES.has(field.groundAt(x, z).id)) return false;
  const land = ctx.navs.land;
  if (land.terrainBlocksCell(x, z)) return false;
  for (const [cx, cz] of AROUND) if (land.terrainBlocksCell(x + cx * CLEAR, z + cz * CLEAR)) return false;
  return true;
}

/** The nearest enemy unit within FRONT of (x, z), if any: the front is here, and that's the way it lies. */
function frontNear(world: World, ctx: SimContext, faction: number, x: number, z: number): { x: number; z: number; d: number } | null {
  let best: { x: number; z: number; d: number } | null = null;
  ctx.grid.forEachNear(x, z, FRONT, (e, d, body) => {
    if (!body.faction || body.building || (best && best.d <= d)) return;
    if (ctx.sides.hostile(faction, body.faction.id) && world.has(e, Unit)) best = { x: body.t.x, z: body.t.z, d };
  });
  return best;
}

/** A mine goes off: it hurts the enemy vehicle on it (if any) and those beside it, and is gone. */
function blast(world: World, ctx: SimContext, id: number, m: Mine, under: Entity | null): void {
  ctx.mines.remove(id);
  const y = ctx.field.surfaceAt(m.x, m.z);
  const by: Hit = { source: 'mine', faction: m.faction, weapon: 'Mine' };
  ctx.events.emit('impact', { x: m.x, y, z: m.z, kind: 'artillery', splash: BLAST });
  ctx.events.emit('mineBlast', { x: m.x, y, z: m.z, faction: m.faction });
  if (under !== null) applyDamage(world, ctx, under, MINE_DAMAGE, by, MINE_PIERCE);
  ctx.grid.forEachNear(m.x, m.z, BLAST + 2, (e, _d, body) => {
    if (e === under || !body.faction || body.building || !ctx.sides.hostile(m.faction, body.faction.id)) return;
    const unit = world.get(e, Unit);
    if (!unit || !setsOff(unit.def)) return;
    const r = body.collider?.radius ?? 0;
    if (D.hypot(body.t.x - m.x, body.t.z - m.z) - r <= BLAST) applyDamage(world, ctx, e, MINE_DAMAGE * BESIDE, by, MINE_PIERCE);
  });
}

/** Set off in plain view (fire, lightning): every side that's an enemy of it learns its field. */
function setOffInView(world: World, ctx: SimContext, id: number, m: Mine): void {
  for (let f = 0; f < ctx.settings.factions.length; f++) if (ctx.sides.hostile(f, m.faction)) ctx.mines.learn(ctx, id, f);
  blast(world, ctx, id, m, null);
}

/** Lays, sets off and spots mines (see the header). */
export function mineSystem(ctx: SimContext): System {
  let checkAt = 0;
  /** Each layer's field it's laying, and when it may lay next. */
  const layers = new Map<Entity, { field: number | null; at: number }>();
  /** Where lightning landed since the last tick (see tempest.ts's 'arc' events). */
  const arcs: { x: number; z: number }[] = [];
  let listening = false;
  return {
    name: 'mines',
    update(world) {
      if (!listening) {
        listening = true;
        ctx.events.on('arc', (a) => {
          if (ctx.mines.count > 0) arcs.push({ x: a.x, z: a.z });
        });
        world.onDestroy((e) => layers.delete(e));
      }
      const mines = ctx.mines;
      // Lightning sets off the mines where it lands.
      for (const a of arcs.splice(0)) {
        const hit: [number, Mine][] = [];
        mines.near(a.x, a.z, ARC_REACH, (id, m) => hit.push([id, m]));
        for (const [id, m] of hit) setOffInView(world, ctx, id, m);
      }

      // A mine under an enemy vehicle goes off.
      if (mines.count > 0) {
        for (const e of world.query(Unit, Mover, Transform)) {
          const def = world.req(e, Unit).def;
          if (!setsOff(def)) continue;
          const t = world.req(e, Transform);
          const faction = world.get(e, Faction)?.id ?? -1;
          let found: [number, Mine] | null = null;
          mines.near(t.x, t.z, def.radius + TRIGGER, (id, m) => {
            if (!found && ctx.sides.hostile(faction, m.faction)) found = [id, m];
          });
          const hit = found as [number, Mine] | null;
          if (hit) {
            mines.learn(ctx, hit[0], faction);
            blast(world, ctx, hit[0], hit[1], e);
          }
        }
      }

      if (world.time < checkAt) return;
      checkAt = world.time + CHECK;

      // Fire on the ground cooks mines off, and aircraft flying over spot the fields below.
      if (mines.count > 0) {
        const cooked: [number, Mine][] = [];
        mines.forEach((id, m) => {
          if (ctx.fire.heatAt(m.x, m.z) >= COOK) cooked.push([id, m]);
        });
        for (const [id, m] of cooked) setOffInView(world, ctx, id, m);
        for (const e of world.query(Unit, Transform)) {
          const def = world.req(e, Unit).def;
          if (def.move !== 'air' || def.warhead) continue;
          const t = world.req(e, Transform);
          const faction = world.get(e, Faction)?.id ?? -1;
          const seen: number[] = [];
          mines.near(t.x, t.z, SPOT, (id, m) => {
            if (ctx.sides.hostile(faction, m.faction)) seen.push(id);
          });
          for (const id of seen) mines.learn(ctx, id, faction);
        }
      }

      // Layers near the front lay.
      for (const e of world.query(Unit, Transform)) {
        const lays = world.req(e, Unit).def.lays;
        if (!lays) continue;
        let layer = layers.get(e);
        if (!layer) layers.set(e, (layer = { field: null, at: world.time + mines.rng.range(0, lays.every) }));
        if (world.time < layer.at) continue;
        const faction = world.get(e, Faction)?.id ?? -1;
        if (mines.out(faction) >= mines.cap()) continue;
        const t = world.req(e, Transform);
        const front = frontNear(world, ctx, faction, t.x, t.z);
        if (!front) continue;
        let x: number;
        let z: number;
        const side = mines.rng.range(-0.6, 0.6);
        if (lays.ahead) {
          // Out toward the nearest enemy, but not past it, spread a little across its way in.
          const reach = Math.min(lays.ahead, front.d * 0.6) + mines.rng.range(-1, 1);
          const dx = (front.x - t.x) / Math.max(front.d, 1e-6);
          const dz = (front.z - t.z) / Math.max(front.d, 1e-6);
          const across = side * 4;
          x = t.x + dx * reach - dz * across;
          z = t.z + dz * reach + dx * across;
        } else {
          // Behind it, a little to one side or the other.
          const back = world.req(e, Unit).def.radius + 0.4;
          x = t.x - D.cos(t.heading) * back - D.sin(t.heading) * side;
          z = t.z + D.sin(t.heading) * back - D.cos(t.heading) * side;
        }
        if (!layable(ctx, x, z)) continue;
        let crowded = false;
        mines.near(x, z, lays.spacing, () => (crowded = true));
        if (crowded) continue;
        layer.field = mines.lay(x, z, faction, layer.field);
        layer.at = world.time + lays.every;
        ctx.events.emit('mineLaid', { x, y: ctx.field.surfaceAt(x, z), z, faction, fx: t.x, fz: t.z });
      }
    },
  };
}
