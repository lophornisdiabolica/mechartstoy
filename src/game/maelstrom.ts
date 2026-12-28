import { Entity, System, World } from '../core/ecs';
import { Ai, Armed, Faction, Health, Transform, Unit } from './components';
import { SimContext } from './context';
import { elementOf } from './auras';
import { Element, UNIT_DEFS, UnitDef, UnitId, WeaponDef, vaneShells } from './units';
import * as D from '../core/dmath';

/*
 * Maelstrom: teams of the elements, each under its banner.
 *
 * Its army is borrowed (Firestorm's flamers, Rime's frost, Verdant's vines,
 * Tempest's arcs). A unit's element comes from what it fires (elementOf in
 * auras.ts), so it works on any unit, and a campaign side that builds
 * another doctrine's units gets them too.
 *
 * - **Element teams.** A side whose doctrine has `banners` sends every
 *   vehicle batch that has an element out as a team: the vehicles, a banner
 *   bearer of that element and, every other team, a weathervane mortar (squadLineUp in
 *   systems/production.ts). A team huddles together at the rally point
 *   (rallyOffset in spawn.ts), and every team of one element takes the same
 *   lane in an attack (teamOf, read in systems/ai.ts), so a watcher sees a
 *   fire team on one road and a frost team on another. Infantry squads come
 *   out without a bearer.
 * - **Banners.** A bearer carries an element aura (auras.ts): its side's
 *   units of that element round it reload faster. It keeps with its team
 *   (support, `escorts.squad`). Kill it and the team fights on alone. The
 *   Storm Walker's aura leads every element.
 * - **Weathervane mortars** (`UnitDef.vane`) fire their team's element
 *   while anyone of the team lives, else the nearest banner's within
 *   VANE_REACH: fire shells that leave burning ground, frost shells, vine
 *   shells that lay tangle, storm shells that soak the ground and arc. With
 *   neither, plain shells.
 *
 * The vane system only runs in a battle where some side's doctrine has
 * banners.
 */

/** How far a weathervane mortar looks for its team-mates, or with none left, a banner. */
export const VANE_REACH = 16;
/** Seconds between checks. */
const EVERY = 0.5;

/** The elements in a fixed order, for dealing element teams out over the lanes (Lanes.laneFor). */
export const ELEMENT_ORDER: readonly Element[] = ['fire', 'frost', 'vine', 'storm'];

/** Each element's banner bearer. */
export const BANNER_OF: Record<Element, UnitId> = { fire: 'fireBanner', frost: 'frostBanner', vine: 'vineBanner', storm: 'stormBanner' };
const BEARERS = new Set<string>(Object.values(BANNER_OF));

/** Whether a unit is one of the banner bearers. */
export function isBearer(def: UnitDef): boolean {
  return BEARERS.has(def.id);
}

/**
 * What goes out with a batch led by `unit` on a banner side to make it an element team: its element's banner
 * bearer, and with `mortar` (every other team: see squadLineUp) a weathervane mortar. Nothing for infantry,
 * units with no element, bearers, mortars or supers.
 */
export function teamFor(unit: UnitId, mortar = true): UnitId[] {
  const def = UNIT_DEFS[unit] as UnitDef;
  if (def.class === 'infantry' || isBearer(def) || def.vane || def.category === 'super') return [];
  const el = elementOf(def);
  return el ? (mortar ? [BANNER_OF[el], 'vaneMortar'] : [BANNER_OF[el]]) : [];
}

/** Each battle's element teams: squad to element. */
const TEAMS = new WeakMap<SimContext, Map<number, Element>>();

/** Note that `squad`, led by `unit`, is an element team. */
export function noteTeam(ctx: SimContext, squad: number, unit: UnitId): void {
  const el = elementOf(UNIT_DEFS[unit] as UnitDef);
  if (!el) return;
  let teams = TEAMS.get(ctx);
  if (!teams) TEAMS.set(ctx, (teams = new Map()));
  teams.set(squad, el);
}

/** The element team a squad is, if it is one. */
export function teamOf(ctx: SimContext, squad: number): Element | undefined {
  return TEAMS.get(ctx)?.get(squad);
}

interface Banner {
  x: number;
  z: number;
  element: Element;
}

export function maelstromSystem(ctx: SimContext): System {
  let next = 0;
  return {
    name: 'maelstrom',
    update(world) {
      if (world.time < next) return;
      next = world.time + EVERY;
      let banners: Map<number, Banner[]> | null = null;
      for (const e of world.query(Unit, Faction, Transform)) {
        const def = world.req(e, Unit).def;
        if (!def.vane) continue;
        const squad = world.get(e, Ai)?.squad;
        let el = squad !== undefined ? teamOf(ctx, squad) ?? null : null;
        // A team's mortar keeps its element while a team-mate lives; after that it goes by the nearest banner.
        if (el && !teamAlive(world, ctx, e, squad!)) el = null;
        if (!el) {
          banners ??= livingBanners(world);
          el = nearestBanner(world, e, banners.get(world.req(e, Faction).id) ?? []);
        }
        setVane(world, e, el);
      }
    },
  };
}

/** Every living banner on the field, by side (the Storm Walker's counts as storm). */
function livingBanners(world: World): Map<number, Banner[]> {
  const out = new Map<number, Banner[]>();
  for (const e of world.query(Unit, Faction, Transform)) {
    const el = world.req(e, Unit).def.aura?.element;
    if (!el || (world.get(e, Health)?.hp ?? 0) <= 0) continue;
    const f = world.req(e, Faction).id;
    const t = world.req(e, Transform);
    let list = out.get(f);
    if (!list) out.set(f, (list = []));
    list.push({ x: t.x, z: t.z, element: el === 'any' ? 'storm' : el });
  }
  return out;
}

/** Whether anyone else of a mortar's team is still alive near it. */
function teamAlive(world: World, ctx: SimContext, e: Entity, squad: number): boolean {
  const t = world.req(e, Transform);
  let found = false;
  ctx.grid.forEachNear(t.x, t.z, VANE_REACH, (other) => {
    if (found || other === e || world.get(other, Ai)?.squad !== squad) return;
    if ((world.get(other, Health)?.hp ?? 0) > 0) found = true;
  });
  return found;
}

/** The element of the banner nearest a weathervane mortar, within VANE_REACH. */
function nearestBanner(world: World, e: Entity, list: Banner[]): Element | null {
  const t = world.req(e, Transform);
  let best: Element | null = null;
  let bestD = VANE_REACH;
  for (const b of list) {
    const d = D.hypot(b.x - t.x, b.z - t.z);
    if (d > bestD) continue;
    bestD = d;
    best = b.element;
  }
  return best;
}

/** Load a weathervane mortar with an element's shells (or plain ones), keeping where it is in its reload. */
function setVane(world: World, e: Entity, el: Element | null): void {
  const armed = world.get(e, Armed);
  if (!armed) return;
  const shell = el ? vaneShells[el] : (world.req(e, Unit).def.weapon as WeaponDef);
  if (armed.weapon !== shell) armed.weapon = shell;
}
