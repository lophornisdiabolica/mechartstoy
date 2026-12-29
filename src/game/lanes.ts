import { hashSeed, Rng } from '../core/rng';
import { Battlefield } from '../world/battlefield';
import { NavGrid, Point } from '../world/navGrid';
import * as D from '../core/dmath';
import type { MapTrait } from '../world/traits';

/**
 * Lanes are the routes armies attack along: one straight from base to base,
 * and one through each outpost, town or map trait (an oil field, ruins...)
 * that lies roughly between the two bases, the traits first. Each attack, a side splits its squads between the centre and the
 * other lanes, so fighting spreads across the map and the outposts and
 * towns become the places armies meet. Where nothing lies to one side of the
 * line between two bases, a lane swings wide on that side instead.
 */

/** Lane 0 is always the centre; the rest go through sites or swing wide. */
export type LaneId = number;

/** A place a lane goes through. */
export interface Via {
  kind: 'outpost' | 'town' | 'trait';
  /** Index in the battlefield's outpostSites, townSites or traits.sites. */
  index: number;
}

export interface Route {
  /** Waypoints in travel order. */
  points: Point[];
  /** The outpost or town the lane is built around, if any. */
  via: Via | null;
}

/** Where centre and swing-lane waypoints sit, as fractions of the way from one base to the other. */
const STATIONS = [0.24, 0.5, 0.76];
/**
 * How far each swing lane swings out from the centre line at each station, as a
 * fraction of the swing room: the map depth, or a little more than the
 * distance between the bases if that's shorter (neighbouring bases).
 */
const FLANK_SWING = [0.24, 0.33, 0.24];
/** Waypoints are placed where a Titan fits. */
const WAYPOINT_ROOM = 1.6;
/** Share of flanking squads that take this attack's favoured lane. */
const FAVOURED_FLANK = 0.7;
/** A site counts as "between" two bases if going through it is at most this much longer than going straight. */
const MAX_DETOUR = 1.5;
/** How far out toward a lane's first waypoint its rally point is, as a share of the way (see Lanes.rally). */
const RALLY_OUT = 0.5;
/** How many steps back toward the base a rally point may be pulled to get it off the shore. */
const RALLY_STEPS = 6;
/** How far round a rally point there has to be dry ground: about as far as units spread round it (see rallyOffset in spawn.ts). */
const RALLY_ROOM = 5;
/** A rally point follows the way out by land instead of the straight line where that's this much longer. */
const RALLY_DETOUR = 1.25;
/** Facing an enemy with boats, a rally point keeps this far beyond their reach of boat-deep water (see Lanes.navyReach). */
const RALLY_SHORE_SLACK = 3;
/** With the High ground setting, a rally point moves up to the highest ground this near it, if that's at least CREST_RISE higher, no more than CREST_AHEAD further out toward the enemy; looked at every CREST_STEP. */
const CREST_RANGE = 14;
const CREST_RISE = 1;
const CREST_AHEAD = 3;
const CREST_STEP = 2;
/** Water at least this deep counts as where boats can come (a missile boat's draught, with a little over). */
const BOAT_WATER = 0.3;
/** A waypoint this close to its lane's outpost or town is the site's own (see onTheWay). */
const SITE_KEPT = 5;
/** Sites closer than this to the straight line are on the centre lane already. */
const ON_CENTRE = 9;
/** At most this many lanes through sites per pair of bases, the most direct first. */
const MAX_SITE_LANES = 4;
/** A map trait counts as this much more direct than it is, so lanes go through it ahead of towns and outposts. */
const TRAIT_PULL = 0.2;
/** Traits that aren't lane sites of their own: outposts already, or a line right across. */
const NOT_SITES: ReadonlySet<MapTrait> = new Set(['citadel', 'landing', 'rail']);

/**
 * The lanes between every pair of bases. Routes are worked out the first
 * time a pair is used (most pairs never fight in a two-sided battle) and
 * shared both ways: the north flank from A to B is the same ground as from B
 * to A.
 */
export class Lanes {
  /** Lanes per base pair, keyed "a-b" with a < b, waypoints ordered from a to b. */
  private readonly pairs = new Map<string, Route[]>();

  constructor(
    private readonly field: Battlefield,
    private readonly nav: NavGrid,
    private readonly seed: number,
  ) {}

  /** Whether rally points go up onto the best crest near them (the High ground setting; see crest). Set in game.ts. */
  crests = false;

  /** How far a side's boats can shoot (0 for a side with none): set once the sides are known (see game.ts). */
  navyReach: (side: number) => number = () => 0;

  /** Waypoints of every lane from `from`'s base to `to`'s, in travel order. Index by LaneId. */
  lanes(from: number, to: number): Point[][] {
    return this.routes(from, to).map((r) => r.points);
  }

  /** Every lane from `from`'s base to `to`'s, with what it goes through. Lane 0 is the centre. */
  routes(from: number, to: number): Route[] {
    const a = Math.min(from, to);
    const b = Math.max(from, to);
    const key = `${a}-${b}`;
    let routes = this.pairs.get(key);
    if (!routes) {
      routes = this.build(a, b);
      this.pairs.set(key, routes);
    }
    return from === a ? routes : routes.map((r) => ({ points: [...r.points].reverse(), via: r.via }));
  }

  private build(from: number, to: number): Route[] {
    const a = this.field.baseSites[from];
    const b = this.field.baseSites[to];
    return this.lay(from, to).map((r) => {
      const site = r.via && (r.via.kind === 'outpost' ? this.field.outpostSites[r.via.index] : this.field.townSites[r.via.index]);
      return { points: this.onTheWay(a, b, r.points, site ?? null), via: r.via };
    });
  }

  /**
   * Waypoints worth going by: those that bring a squad nearer by land to
   * the one after (or the enemy base). A waypoint half way along the
   * straight line between bases on islands can be out on a headland
   * pointing at the enemy, with the way on round the other side of the
   * bay: a squad sent out to it only has to turn back, and a big one jams
   * doing so. Where the land way is about straight, this drops nothing.
   * The lane's own outpost or town, `site`, is always kept: it's what the lane is for.
   */
  private onTheWay(a: Point, b: Point, points: Point[], site: Point | null): Point[] {
    const by = (p: Point, q: Point) => {
      const route = this.nav.findPath(p, q);
      return route ? pathLength(p, route) : Infinity;
    };
    const kept = [...points];
    for (let k = 0; k < kept.length; ) {
      const prev = k === 0 ? a : kept[k - 1];
      const next = k === kept.length - 1 ? b : kept[k + 1];
      const direct = by(prev, next);
      const own = site !== null && D.hypot(kept[k].x - site.x, kept[k].z - site.z) < SITE_KEPT;
      // Out in the water, on no land either base is on (a station on the straight line across a sound
      // with no bridge under it): it only draws squads to the shore nearest it.
      const adrift = !this.nav.connected(a, kept[k]) && !this.nav.connected(b, kept[k]);
      if (!own && (adrift || (Number.isFinite(direct) && by(kept[k], next) >= direct))) kept.splice(k, 1);
      else k++;
    }
    return kept.length > 0 ? kept : points.slice(-1);
  }

  private lay(from: number, to: number): Route[] {
    const a = this.field.baseSites[from];
    const b = this.field.baseSites[to];
    const length = D.hypot(b.x - a.x, b.z - a.z);
    // Unit normal to the line between the bases; swing lane 1 goes to its left (north, for west to east).
    const nx = -(b.z - a.z) / length;
    const nz = (b.x - a.x) / length;
    const straight = (t: number, offset: number) => this.place(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, nx, nz, offset, a);

    // Outposts, towns and traits roughly between the bases, the most direct first (traits ahead).
    const sites: (Via & { x: number; z: number; detour: number; side: number })[] = [];
    const consider = (kind: Via['kind'], index: number, x: number, z: number) => {
      const t = ((x - a.x) * (b.x - a.x) + (z - a.z) * (b.z - a.z)) / (length * length);
      const detour = (D.hypot(x - a.x, z - a.z) + D.hypot(b.x - x, b.z - z)) / length;
      if (t > 0.12 && t < 0.88 && detour <= MAX_DETOUR) sites.push({ kind, index, x, z, detour: detour - (kind === 'trait' ? TRAIT_PULL : 0), side: (x - a.x) * nx + (z - a.z) * nz });
    };
    this.field.outpostSites.forEach((o) => consider('outpost', o.index, o.x, o.z));
    this.field.townSites.forEach((t, i) => consider('town', i, t.x, t.z));
    // (Not the fortified line or the rail line: they run right across, so every lane crosses them. Nor a citadel or landing field: they're outposts.)
    this.field.traits.sites.forEach((t, i) => t.radius > 0 && !NOT_SITES.has(t.kind) && consider('trait', i, t.x, t.z));
    sites.sort((p, q) => p.detour - q.detour);

    // The centre lane; if a site sits on the straight line, the centre lane is its lane (a trait's first).
    const onCentre = (p: (typeof sites)[number]) => Math.abs(p.side) < ON_CENTRE;
    const centreSite = sites.find((p) => p.kind === 'trait' && onCentre(p)) ?? sites.find(onCentre) ?? null;
    const centre: Route = { points: STATIONS.map((t) => straight(t, 0)), via: centreSite && { kind: centreSite.kind, index: centreSite.index } };
    const off = sites.filter((p) => p !== centreSite).slice(0, MAX_SITE_LANES);
    const room = Math.min(this.field.depth, length * 1.2);
    const swing = (side: number): Route => ({ points: STATIONS.map((t, n) => straight(t, side * FLANK_SWING[n] * room)), via: null });
    // Nothing out to one side: swing wide that way anyway, so attacks still split across the whole map.
    const left = off.some((p) => p.side > 0) ? [] : [swing(1)];
    const right = off.some((p) => p.side < 0) ? [] : [swing(-1)];
    if (off.length === 0) return [centre, ...left, ...right];
    // Left-hand lanes first, then right, each outward from the centre, so lane order reads across the map.
    off.sort((p, q) => (Math.sign(q.side) - Math.sign(p.side)) || Math.abs(p.side) - Math.abs(q.side));
    const through: Route[] = [];
    for (const p of off) {
      // Halfway there, the site itself, and halfway on to the enemy (any that are under water are skipped).
      const site = this.near(p.x, p.z, a);
      if (!site) continue;
      const points = [this.near((a.x + p.x) / 2, (a.z + p.z) / 2, a), site, this.near((p.x + b.x) / 2, (p.z + b.z) / 2, a)].filter((q): q is Point => q !== null);
      through.push({ points, via: { kind: p.kind, index: p.index } });
    }
    return [centre, ...left, ...through, ...right];
  }

  /** The nearest usable waypoint to (x, z) that the bases can reach, looking a little further out if need be. */
  private near(x: number, z: number, base: Point): Point | null {
    for (const radius of [4, 8, 14]) {
      const cell = this.nav.nearestOpen(this.field.clampX(x, 6), this.field.clampZ(z, 6), radius, WAYPOINT_ROOM);
      if (!cell) continue;
      const p = this.nav.center(cell[0], cell[1]);
      if (this.nav.connected(p, base)) return p;
    }
    return null;
  }

  /**
   * Find a usable waypoint near (x, z) + offset along the normal: dry, roomy,
   * and on the same land as the bases. If the flank is cut off by water, pull
   * it toward the centre line until it isn't.
   */
  private place(x: number, z: number, nx: number, nz: number, offset: number, base: Point): Point {
    for (let k = 1; k >= 0; k -= 0.125) {
      const px = this.field.clampX(x + nx * offset * k, 6);
      const pz = this.field.clampZ(z + nz * offset * k, 6);
      const cell = this.nav.nearestOpen(px, pz, 4, WAYPOINT_ROOM);
      if (!cell) continue;
      const p = this.nav.center(cell[0], cell[1]);
      if (this.nav.connected(p, base)) return p;
    }
    return { x, z };
  }

  /** How far a point is along the way from one base to another, 0 at `from` and 1 at `to`. */
  progress(from: number, to: number, x: number, z: number): number {
    const a = this.field.baseSites[from];
    const b = this.field.baseSites[to];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    return ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz);
  }

  /** The next lane waypoint ahead of a unit heading from `from`'s base to `to`'s, or null once it's past them all (time to hit the base). */
  nextWaypoint(from: number, to: number, lane: LaneId, x: number, z: number, passed = 0): Point | null {
    return this.lanes(from, to)[lane][this.nextIndex(from, to, lane, x, z, passed)] ?? null;
  }

  /**
   * Which of a lane's waypoints is next for a unit at (x, z): the first
   * ahead of it, or the lane's length once it's past them all. `passed`
   * is how many it has already moved on from on this march, and it never
   * goes back to one of those. Without that memory a unit level with a
   * waypoint flips between it and the next as it's nudged back and forth,
   * and a big unit, which turns slowly, spends the whole time turning on the
   * spot between two routes (the Keep circling at home).
   */
  nextIndex(from: number, to: number, lane: LaneId, x: number, z: number, passed = 0): number {
    const here = this.progress(from, to, x, z);
    const points = this.lanes(from, to)[lane];
    // A little slack so a unit that's level with a waypoint moves on rather than circling it.
    const i = points.findIndex((p) => this.progress(from, to, p.x, p.z) > here + 0.03);
    return Math.min(points.length, Math.max(i < 0 ? points.length : i, passed));
  }

  /**
   * Per side, how far its rally points have been moved off where they'd be, or null: a Commander moves them
   * out of reach of fire its army can't answer (see commander/bleed.ts).
   */
  shifts: (Point | null)[] = [];

  /**
   * Per side, how far its rally points have been moved forward, or null: Bulwark masses behind its furthest
   * set-down Keep, so every push starts from the ground the last one took (see bulwark.ts).
   */
  advances: (Point | null)[] = [];

  /**
   * Where a side's squads on a lane mass before attacking `to` (see spotFor), moved forward by the side's advance
   * where it can stand there, then by its shift if it has one.
   */
  rally(from: number, to: number, lane: LaneId): Point {
    let spot = this.spotFor(from, to, lane);
    const advance = this.advances[from];
    if (advance) {
      const moved = { x: spot.x + advance.x, z: spot.z + advance.z };
      if (this.standable(moved)) spot = moved;
    }
    const shift = this.shifts[from];
    return shift ? { x: spot.x + shift.x, z: spot.z + shift.z } : spot;
  }

  /** Where a side's squads on a lane would mass with no advance or shift. */
  plainRally(from: number, to: number, lane: LaneId): Point {
    return this.spotFor(from, to, lane);
  }

  /** Whether land units can stand at a point (for moving a rally point). */
  standable(p: Point): boolean {
    return this.field.contains(p.x, p.z, 3) && !this.field.isWater(p.x, p.z) && this.nav.terrainAllowsAt(p.x, p.z);
  }

  /**
   * Where a squad forms up before attacking `to` down this lane: in front of
   * its base, leaning toward the lane. On a coast or an island, halfway out
   * to the lane can be at the water's edge or in it, and land units sent to
   * spots round it all pile up against the shore: it's pulled back toward
   * the base until there's dry ground all round it.
   */
  private spotFor(from: number, to: number, lane: LaneId): Point {
    const key = `${from}-${to}-${lane}`;
    const known = this.rallies.get(key);
    if (known) return known;
    const base = this.field.baseSites[from];
    const first = this.lanes(from, to)[lane][0];
    // Along the way there by land, where that's much longer than straight (round a bay, back off a
    // headland to a bridge): halfway out in a straight line could be a dead end pointing at the enemy,
    // and a big squad that forms up there jams turning back through itself to set out.
    const straight = D.hypot(first.x - base.x, first.z - base.z);
    const route = this.nav.findPath(base, first);
    const way = route && pathLength(base, route) > straight * RALLY_DETOUR ? [base, ...route] : null;
    const at = (k: number) => (way ? alongPath(way, straight * k) : { x: base.x + (first.x - base.x) * k, z: base.z + (first.z - base.z) * k });
    let spot = at(RALLY_OUT);
    for (let n = 1; !this.roomAround(base, spot) && n <= RALLY_STEPS; n++) spot = at(RALLY_OUT * (1 - n / (RALLY_STEPS + 1)));
    // Facing boats: not where they can shell the army while it masses.
    const reach = this.navyReach(to);
    if (reach > 0) spot = this.offShore(base, spot, at, reach + RALLY_SHORE_SLACK);
    if (this.crests) spot = this.crest(base, spot, first, reach > 0 ? reach + RALLY_SHORE_SLACK : 0);
    this.rallies.set(key, spot);
    return spot;
  }

  /**
   * A rally point out of reach of boat-deep water by `keep`: the one found,
   * if it is; else the first that is of the spots back along the way toward
   * the base, then of those round the base (the nearest the lane's way
   * first); else whichever of them all is furthest from the water. Each
   * must have room round it (see roomAround).
   */
  private offShore(base: { x: number; z: number; radius: number }, spot: Point, at: (k: number) => Point, keep: number): Point {
    const candidates: Point[] = [spot];
    for (let n = 1; n <= RALLY_STEPS; n++) candidates.push(at(RALLY_OUT * (1 - n / (RALLY_STEPS + 1))));
    const out = D.atan2(spot.z - base.z, spot.x - base.x);
    for (let k = 1; k <= 8; k++) {
      const a = out + (k % 2 === 1 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 4.5);
      for (const r of [base.radius + 6, base.radius + 12]) candidates.push({ x: base.x + D.cos(a) * r, z: base.z + D.sin(a) * r });
    }
    let best = spot;
    let bestD = -1;
    for (const p of candidates) {
      if (p !== spot && !this.roomAround(base, p)) continue;
      const d = this.waterDistance(p, keep);
      if (d >= keep) return p;
      if (d > bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  }

  /** How far a point is from boat-deep water, looking out to `limit` (which it returns if there's none that near). */
  private waterDistance(p: Point, limit: number): number {
    const f = this.field;
    let best = limit;
    for (let dz = -limit; dz <= limit; dz += 1.5) {
      for (let dx = -limit; dx <= limit; dx += 1.5) {
        const d = D.hypot(dx, dz);
        if (d >= best) continue;
        const x = p.x + dx;
        const z = p.z + dz;
        if (f.contains(x, z) && f.heightAt(x, z) < f.seaLevel - BOAT_WATER) best = d;
      }
    }
    return best;
  }

  /**
   * With the High ground setting: the highest ground within CREST_RANGE of a rally point, if it rises at least
   * CREST_RISE over it, isn't further out toward the enemy than CREST_AHEAD, has room round it and (facing boats)
   * keeps `keep` from boat-deep water. Squads massing there make attackers come at them uphill.
   */
  private crest(base: { x: number; z: number; radius: number }, spot: Point, toward: Point, keep: number): Point {
    const f = this.field;
    const ahead = D.hypot(toward.x - spot.x, toward.z - spot.z) - CREST_AHEAD;
    let best = spot;
    let bestH = f.heightAt(spot.x, spot.z) + CREST_RISE;
    for (let dz = -CREST_RANGE; dz <= CREST_RANGE; dz += CREST_STEP) {
      for (let dx = -CREST_RANGE; dx <= CREST_RANGE; dx += CREST_STEP) {
        if (dx * dx + dz * dz > CREST_RANGE * CREST_RANGE) continue;
        const p = { x: spot.x + dx, z: spot.z + dz };
        if (!f.contains(p.x, p.z, 3) || D.hypot(toward.x - p.x, toward.z - p.z) < ahead) continue;
        const h = f.heightAt(p.x, p.z);
        if (h <= bestH || !this.roomAround(base, p) || (keep > 0 && this.waterDistance(p, keep) < keep)) continue;
        bestH = h;
        best = p;
      }
    }
    return best;
  }

  /** The nearest boat-deep water to a point, out to `limit`, or null if there's none that near. */
  boatWater(p: Point, limit: number): Point | null {
    const f = this.field;
    let best: Point | null = null;
    let bestD = limit;
    for (let dz = -limit; dz <= limit; dz += 1.5) {
      for (let dx = -limit; dx <= limit; dx += 1.5) {
        const d = D.hypot(dx, dz);
        if (d >= bestD) continue;
        const x = p.x + dx;
        const z = p.z + dz;
        if (f.contains(x, z) && f.heightAt(x, z) < f.seaLevel - BOAT_WATER) {
          bestD = d;
          best = { x, z };
        }
      }
    }
    return best;
  }

  /** Rally points as worked out (see rally), by from, to and lane. */
  private readonly rallies = new Map<string, Point>();

  /** Whether land units can get to a rally point from their base, and spread out round it on dry ground. */
  private roomAround(base: Point, p: Point): boolean {
    if (!this.nav.terrainAllowsAt(p.x, p.z) || !this.nav.connected(base, p)) return false;
    for (let a = 0; a < 8; a++) {
      const x = p.x + D.cos((a / 8) * Math.PI * 2) * RALLY_ROOM;
      const z = p.z + D.sin((a / 8) * Math.PI * 2) * RALLY_ROOM;
      if (!this.nav.terrainAllowsAt(x, z)) return false;
    }
    return true;
  }

  /**
   * The lane a squad takes in a given attack on `target`. `flanking` is the
   * share of squads sent off the centre; each attack favours one of the
   * other lanes, so a side's push changes shape from one attack to the next.
   * Deterministic per (faction, attack, squad), so a squad stays together.
   * A `group` (0 to 3) puts squads of one group on one lane, and the groups
   * on different lanes where there are enough.
   */
  laneFor(faction: number, target: number, attack: number, squad: number, flanking: number, group?: number): LaneId {
    const count = this.routes(faction, target).length;
    if (count < 2) return 0;
    const plan = new Rng(hashSeed(`${this.seed}:${faction}:${attack}`));
    const favoured = plan.int(1, count - 1);
    // Groups (Maelstrom's element teams, 0 to 3 by element) are dealt out over the lanes, one lane each where
    // there are enough, starting from a lane that changes with each attack; with no flanking, all take the centre.
    if (group !== undefined) return flanking > 0 ? (group + favoured) % count : 0;
    const roll = new Rng(hashSeed(`${this.seed}:${faction}:${attack}:${squad}`));
    if (!roll.chance(flanking)) return 0;
    if (count === 2 || roll.chance(FAVOURED_FLANK)) return favoured;
    // One of the others, never the favoured one twice over.
    const other = roll.int(1, count - 2);
    return other >= favoured ? other + 1 : other;
  }
}

/** How long a line of points is, from `from` on. */
function pathLength(from: Point, points: Point[]): number {
  let length = 0;
  let prev = from;
  for (const p of points) {
    length += D.hypot(p.x - prev.x, p.z - prev.z);
    prev = p;
  }
  return length;
}

/** The point `distance` along a line of points from its first (its last, if it's shorter). */
function alongPath(points: Point[], distance: number): Point {
  let left = distance;
  for (let k = 1; k < points.length; k++) {
    const a = points[k - 1];
    const b = points[k];
    const step = D.hypot(b.x - a.x, b.z - a.z);
    if (step >= left && step > 0) return { x: a.x + ((b.x - a.x) * left) / step, z: a.z + ((b.z - a.z) * left) / step };
    left -= step;
  }
  return points[points.length - 1];
}
