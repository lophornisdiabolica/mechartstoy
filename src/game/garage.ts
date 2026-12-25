import { assemble, HULLS, HullId, Kit, kitKey, MAIN_GUNS, MainGun, parseKitKey, SIDE_GUNS, SideGun, SYSTEMS, SystemId } from './kits';
import { unitCost } from './pools';
import { UNIT_DEFS, UnitDef, UnitId } from './units';
import { weaponDps } from './offensive';
import { BUILDING_DEFS, ProductionEntry } from './buildings';
import { DOCTRINES, DoctrineId } from './doctrines';
import type { SideOverrides } from './overrides';

/*
 * The garage (campaign-tech-tree.md, "The garage"): custom units a player
 * designs from parts. A design is a kit (kits.ts: a hull, a gun on each of
 * its hardpoints, at most one system) plus a name; `designUnit` turns it
 * into a UnitDef with the same `assemble` that welds Patchwork's scrap
 * units, so a design and a weld with the same parts look and shoot alike.
 *
 * What a design doesn't take from its parts it takes from its hull's
 * frame: health, armour and sight are the same for every design on one
 * hull (the owner's call, docs/vision.md: keeping those fixed across a
 * family of designs is how the garage stays balanced). The light hulls
 * carry one gun, the tank hull two and the crawler three, as the design
 * doc's light/medium/heavy chassis do.
 *
 * What a design costs is `unitCost` (pools.ts), the strength the battle
 * generator already charges for every unit, so a design that copies an
 * existing unit costs what that unit costs by construction. Build time
 * follows the cost, scaled from the Scrap Tank's weld.
 *
 * A design is saved as one line of text (`encodeDesign`: its kit key and
 * its name), the same everywhere: the browser's list of designs, the
 * duel arena's line-ups (sim/duel.ts), a sandbox side's `garage` setting
 * (link key `garage1`, `garage2`...), and a campaign save once the
 * campaign has a garage. In a battle, `fieldDesigns` gives each side's
 * designs unit ids of their own (`garage1_1`...) and has its factory build
 * them alongside the rest.
 *
 * First draft: every part is open to every design and no campaign uses
 * them yet. The parts a nation may use, the limit on designs, the armour
 * slot and cap costs are still open (see the design doc's status line).
 */

/** What every design on a hull shares: how tough it is. */
export interface FrameDef {
  /** Light, medium or heavy, as the design doc's chassis. */
  weight: 'light' | 'medium' | 'heavy';
  hp: number;
  armor: number;
  sight: number;
  /** One word for the hull in a design's name, e.g. "Mortar Crawler". */
  noun: string;
}

export const FRAMES: Record<HullId, FrameDef> = {
  wheels: { weight: 'light', hp: 140, armor: 2, sight: 18, noun: 'Buggy' },
  hover: { weight: 'light', hp: 125, armor: 2, sight: 17, noun: 'Skimmer' },
  tracks: { weight: 'medium', hp: 200, armor: 5, sight: 17, noun: 'Tank' },
  heavy: { weight: 'heavy', hp: 330, armor: 8, sight: 16, noun: 'Crawler' },
};

/** Short names of the parts, for the screen and design names. */
export const MAIN_NAMES: Record<MainGun, string> = { cannon: 'Cannon', autocannon: 'Twin autocannon', rockets: 'Rocket rack', mortar: 'Mortar', flamer: 'Flamer' };
export const SIDE_NAMES: Record<SideGun, string> = { mg: 'Machine gun', pod: 'Rocket pod', torch: 'Cutting torch' };
export const SYSTEM_NAMES: Record<SystemId, string> = { plating: 'Extra plating', smoke: 'Smoke pots', jaws: 'Salvage jaws', mast: 'Spotter mast', pd: 'Point-defence laser' };
const MAIN_WORDS: Record<MainGun, string> = { cannon: 'Gun', autocannon: 'Flak', rockets: 'Rocket', mortar: 'Mortar', flamer: 'Flame' };

/** What each system does, in a line, for the screen. */
export const SYSTEM_HINTS: Record<SystemId, string> = {
  plating: '+3 armour, 12% slower',
  smoke: 'A thin smoke haze round it',
  jaws: 'Eats hulks it drives past to patch itself up',
  mast: 'Sees further and spots for its side’s artillery',
  pd: 'Shoots incoming shells and missiles down',
};

export interface Design {
  name: string;
  kit: Kit;
}

/** The Scrap Tank's weld time, seconds: what a design of the same cost takes to build. */
const BASE_BUILD = 18;

/** The base a design on `hull` is assembled on: the Scrap Tank with the frame's toughness. */
const bases = new Map<HullId, UnitDef>();
function baseFor(hull: HullId): UnitDef {
  let b = bases.get(hull);
  if (!b) {
    const f = FRAMES[hull];
    b = { ...(UNIT_DEFS.scrapTank as UnitDef), hp: f.hp, armor: f.armor, sight: f.sight };
    bases.set(hull, b);
  }
  return b;
}

/** The unit a kit makes in the garage (cached by `assemble`, so every unit of one design shares one def). */
export function garageUnit(kit: Kit): UnitDef {
  return assemble(baseFor(kit.hull), kit);
}

/** The unit a design makes, under its own name. */
export function designUnit(d: Design): UnitDef {
  const def = garageUnit(d.kit);
  return d.name && d.name !== def.name ? { ...def, name: d.name } : def;
}

/** A name from the parts, e.g. "Mortar Crawler" (the player can rename it). */
export function defaultName(kit: Kit): string {
  return `${MAIN_WORDS[kit.main]} ${FRAMES[kit.hull].noun}`;
}

/** A design's kit with the side guns fitted to a new hull: kept where they fit, machine guns in new hardpoints. */
export function refit(kit: Kit, hull: HullId): Kit {
  const sides = HULLS[hull].sides.map((_, i) => kit.sides[i] ?? 'mg');
  return { ...kit, hull, sides };
}

export interface DesignCost {
  /** Strength, as the battle generator charges it (pools.ts unitCost). */
  strength: number;
  /** Seconds to build at a workshop. */
  build: number;
}

const scrapCost = (): number => unitCost(UNIT_DEFS.scrapTank as UnitDef);

export function designCost(def: UnitDef): DesignCost {
  const strength = unitCost(def);
  return { strength, build: Math.round((BASE_BUILD * strength) / scrapCost()) };
}

/** One weapon's line on the stat sheet. */
export interface GunStats {
  name: string;
  range: number;
  dps: number;
  /** 'ground', 'air' or 'both'. */
  targets: string;
  /** Lobbed (artillery), or direct fire. */
  arc: boolean;
}

export interface DesignStats {
  hp: number;
  armor: number;
  speed: number;
  move: string;
  sight: number;
  guns: GunStats[];
  /** Damage a second from every gun together. */
  dps: number;
  cost: DesignCost;
}

/** The numbers the garage shows for a unit (a design, or an existing unit to compare with). */
export function statsOf(def: UnitDef): DesignStats {
  const weapons = [def.weapon, ...(def.mounts ?? []).map((m) => m.weapon)].filter((w) => w.range > 0 || w.damage > 0);
  const guns = weapons.map((w) => ({ name: w.name, range: w.range, dps: weaponDps(w), targets: w.targets, arc: w.arc }));
  return {
    hp: def.hp,
    armor: def.armor,
    speed: def.speed,
    move: def.move,
    sight: def.sight,
    guns,
    dps: guns.reduce((a, g) => a + g.dps, 0),
    cost: designCost(def),
  };
}

/** A design written as text, for the browser's store and links: `<kit key>~<name>`. */
export function encodeDesign(d: Design): string {
  // Escaped so the line holds no space, comma, plus or star: it goes into line-ups ("a*4+b") and lists.
  return `${kitKey(d.kit)}~${encodeURIComponent(d.name).replace(/\*/g, '%2A')}`;
}

export function decodeDesign(text: string): Design | null {
  const at = text.indexOf('~');
  const kit = parseKitKey(at < 0 ? text : text.slice(0, at));
  if (!kit) return null;
  let name = defaultName(kit);
  if (at >= 0) {
    try {
      name = decodeURIComponent(text.slice(at + 1)) || name;
    } catch {
      // A mangled name: keep the default.
    }
  }
  return { name, kit };
}

/** The design a new garage starts from. */
export function starterDesign(): Design {
  const kit: Kit = { hull: 'tracks', main: 'cannon', sides: ['mg'] };
  return { name: defaultName(kit), kit };
}

/** Every option for each part, in the order the screen lists them. */
export const PART_LISTS = {
  hulls: Object.keys(HULLS) as HullId[],
  mains: Object.keys(MAIN_GUNS) as MainGun[],
  sides: Object.keys(SIDE_GUNS) as SideGun[],
  systems: Object.keys(SYSTEMS) as SystemId[],
};

/** Designs a side can field in one battle: an army's three kit slots. */
export const MAX_SIDE_DESIGNS = 3;

/** The unit id of a side's `i`th design in a battle. */
export function designId(faction: number, i: number): UnitId {
  return `garage${faction + 1}_${i + 1}` as UnitId;
}

/** The designs a side's `garage` setting names (bad lines dropped, at most MAX_SIDE_DESIGNS). */
export function sideDesigns(lines: readonly string[] | undefined): Design[] {
  return (lines ?? []).map(decodeDesign).filter((d): d is Design => d !== null).slice(0, MAX_SIDE_DESIGNS);
}

/**
 * Put every side's designs into a battle: their units are added to `units`
 * under their own ids, and each side with designs gets overrides that add
 * them to its factory's table, each as common as the table's average entry,
 * built one at a time. Sides with none get nothing, so battles without
 * designs are unchanged.
 */
export function fieldDesigns(units: Record<UnitId, UnitDef>, factions: readonly { doctrine: DoctrineId; garage?: string[] }[]): (SideOverrides | undefined)[] {
  return factions.map((f, faction) => {
    const designs = sideDesigns(f.garage);
    if (!designs.length) return undefined;
    const table: ProductionEntry[] = DOCTRINES[f.doctrine]?.production.factory?.table ?? BUILDING_DEFS.factory.production?.table ?? [];
    const weight = table.length ? table.reduce((a, e) => a + e.weight, 0) / table.length : 1;
    const produce = designs.map((d, i) => {
      const id = designId(faction, i);
      units[id] = { ...garageUnit(d.kit), id, name: d.name };
      return { building: 'factory' as const, entry: { unit: id, weight, count: 1 } };
    });
    return { produce };
  });
}
