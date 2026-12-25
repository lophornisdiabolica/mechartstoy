import { Entity, System, World } from '../core/ecs';
import { Armed, Faction, Health, Transform, Unit } from './components';
import { rally } from './moods';
import { weaponsOf } from './arsenal';
import { Element, UNIT_DEFS, UnitDef, UnitId, WeaponDef, vaneShells } from './units';
import * as D from '../core/dmath';

/*
 * Maelstrom: squads of the elements, each under its banner.
 *
 * Its army is borrowed squads (Firestorm's flamers, Rime's frost, Verdant's
 * vines, Tempest's arcs). A unit's element comes from what it fires
 * (elementOf): flame is fire, frost or a shatter round is frost, vines or
 * seeds are vine, arcs, a shock or water are storm. That works on any unit,
 * so a campaign side that builds another doctrine's units gets them too.
 *
 * - **Banners.** A side whose doctrine has `banners` sends a banner bearer
 *   of the squad's element out with every squad that has one (squadLineUp
 *   in systems/production.ts). The bearer keeps with its squad (support,
 *   `escorts.squad`). Every unit of its side of that element within
 *   RALLY_REACH of a living bearer is rallied (moods.ts): it reloads
 *   RALLIED_PACE times as fast. Kill the bearer and its squad fights on
 *   alone, at its normal pace. The Storm Walker carries all four banners.
 * - **Weathervane mortars** (`UnitDef.vane`) fire the element of the
 *   nearest banner of their side within VANE_REACH: fire shells that leave
 *   burning ground, frost shells, vine shells that lay tangle, storm shells
 *   that soak the ground and arc. Near no banner, plain shells.
 *
 * The system only runs in a battle where some side's doctrine has banners.
 */

/** How near a banner a unit of its element has to be to fight harder. */
export const RALLY_REACH = 10;
/** How far a weathervane mortar looks for a banner to take its element from. */
export const VANE_REACH = 16;
/** Seconds between checks; a rally lasts a little longer, so it doesn't flicker. */
const EVERY = 0.5;
const RALLY_HOLD = 0.8;

/** Each element's banner bearer. */
export const BANNER_OF: Record<Element, UnitId> = { fire: 'fireBanner', frost: 'frostBanner', vine: 'vineBanner', storm: 'stormBanner' };

function weaponElement(w: WeaponDef): Element | null {
  if (w.projectile === 'flame') return 'fire';
  if (w.frost || w.shatter) return 'frost';
  if (w.tangle || w.plants || w.projectile === 'vine') return 'vine';
  if (w.arcs || w.discharge || w.soaks) return 'storm';
  return null;
}

const ELEMENTS = new Map<string, Element | null>();

/** What element a unit fights in, from its weapons (its main one first); null for most. A bearer is its banner's. */
export function elementOf(def: UnitDef): Element | null {
  let el = ELEMENTS.get(def.id);
  if (el !== undefined) return el;
  el = null;
  if (def.banner && def.banner !== 'all') el = def.banner;
  else if (!def.banner) {
    for (const w of weaponsOf(def)) {
      el = weaponElement(w);
      if (el) break;
    }
  }
  ELEMENTS.set(def.id, el);
  return el;
}

/** The banner bearer to send out with a squad led by `unit`, if it has an element (and isn't a bearer or super itself). */
export function bannerFor(unit: UnitId): UnitId | null {
  const def = UNIT_DEFS[unit] as UnitDef;
  if (def.banner || def.vane || def.category === 'super') return null;
  const el = elementOf(def);
  return el ? BANNER_OF[el] : null;
}

interface Bearer {
  x: number;
  z: number;
  element: Element | 'all';
}

export function maelstromSystem(): System {
  let next = 0;
  return {
    name: 'maelstrom',
    update(world) {
      if (world.time < next) return;
      next = world.time + EVERY;
      // Every living banner, by side.
      const bearers = new Map<number, Bearer[]>();
      for (const e of world.query(Unit, Faction, Transform)) {
        const def = world.req(e, Unit).def;
        if (!def.banner || (world.get(e, Health)?.hp ?? 0) <= 0) continue;
        const f = world.req(e, Faction).id;
        const t = world.req(e, Transform);
        let list = bearers.get(f);
        if (!list) bearers.set(f, (list = []));
        list.push({ x: t.x, z: t.z, element: def.banner });
      }
      for (const e of world.query(Unit, Faction, Transform)) {
        const def = world.req(e, Unit).def;
        const list = bearers.get(world.req(e, Faction).id);
        if (def.vane) {
          setVane(world, e, list ? nearestBanner(world, e, list) : null);
          continue;
        }
        if (!list) continue;
        const el = elementOf(def);
        if (!el) continue;
        const t = world.req(e, Transform);
        for (const b of list) {
          if (b.element !== el && b.element !== 'all') continue;
          if (D.hypot(b.x - t.x, b.z - t.z) > RALLY_REACH) continue;
          rally(world, e, RALLY_HOLD);
          break;
        }
      }
    },
  };
}

/** The element of the banner nearest a weathervane mortar, within VANE_REACH; a Storm Walker's counts as storm. */
function nearestBanner(world: World, e: Entity, list: Bearer[]): Element | null {
  const t = world.req(e, Transform);
  let best: Element | null = null;
  let bestD = VANE_REACH;
  for (const b of list) {
    const d = D.hypot(b.x - t.x, b.z - t.z);
    if (d > bestD) continue;
    bestD = d;
    best = b.element === 'all' ? 'storm' : b.element;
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
