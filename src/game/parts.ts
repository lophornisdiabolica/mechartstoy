import { DOCTRINE_IDS, DOCTRINES, DoctrineId, doctrineUnits } from './doctrines';
import { HULLS, HullId, MAIN_GUNS, MainGun, SIDE_GUNS, SideGun } from './kits';
import { MOVE_RULES } from '../world/moveClasses';
import { UNIT_DEFS, UnitDef, UnitId, WeaponDef } from './units';
import { PART_SHAPES } from './partShapes';
import { mountOf, V3 } from './mounts';

/*
 * The garage's parts catalogue (design doc: the "Full garage plan"): every
 * weapon in the game that a design can carry, drawn from the unit data, so
 * each new unit adds its guns without anyone listing them. A part keeps the
 * unit it came from (which a campaign tech or loan will unlock), the
 * doctrine that fields that unit, its mount class and the kit look it is
 * drawn with.
 *
 * Two classes decide what fits where, and a weapon has to pass both:
 * - Power, from what one volley does (damage times burst) and whether it
 *   lobs shells a long way: a hardpoint takes its own power class or one
 *   smaller, so a crawler's heavy turret can carry a tank gun but not a
 *   machine gun, and a buggy can't carry a siege gun.
 * - Size, from how big the weapon's turret is on its own unit's model
 *   (partShapes.ts, measured from the models): a hardpoint takes its own
 *   size or one bigger, so oversized guns on small frames happen, but a
 *   turret twice the hull's width doesn't.
 *
 * Looks (`LookMode`, drawn by render/models/designs.ts in the design's
 * colours): a vehicle's weapon is drawn as it is on its own unit, its
 * turret lifted off that unit's model. A mech's main weapon sits on its
 * torso, which is as big as a vehicle, so only the gun comes off: its
 * barrels (or, where the guns are fixed to the torso, the pieces round
 * its muzzles) go on a plain garage turret (`GARAGE_TURRETS`), with guns
 * that sat out on the shoulders set against the turret's sides. The few
 * weapons fixed to their unit's body (partShapes.ts has null for them)
 * are drawn as the kit gun nearest their kind: a shell gun as the scrap
 * cannon, a missile weapon as the rocket rack, and so on.
 *
 * Left out: weapons that only work with their own unit (Salvo's launched
 * missiles, orbital strikes, a planting or nova weapon), melee weapons
 * other than machine arms (`MELEE_PARTS`), infantry weapons (the owner's call: those
 * may come back as tech-unlocked systems, firing ports or tank riders), and
 * aircraft weapons, until there are air hulls to carry them.
 */

export type MountClass = 'small' | 'medium' | 'large' | 'heavy';
export const MOUNT_CLASSES: MountClass[] = ['small', 'medium', 'large', 'heavy'];

export interface WeaponPart {
  /** `<unit id>.<slot>` (slot `main` or `m<n>` for its nth mounted weapon), or `kit.<gun>` for the scrap guns. */
  id: string;
  name: string;
  weapon: WeaponDef;
  /** The unit it comes off, or null for the scrap guns. */
  source: UnitId | null;
  /** The first doctrine that fields that unit, if any. */
  doctrine: DoctrineId | null;
  /** Power class (see the header). */
  class: MountClass;
  /** Size class: how big its turret is (see the header). */
  size: MountClass;
  /** How it's drawn (see the header). */
  mode: LookMode;
  /** Whether it's drawn from its own unit's model (any mode but 'scrap'). */
  lifted: boolean;
  /** Drawn as this kit gun on a main hardpoint, and this one on a side hardpoint. */
  look: { main: MainGun; side: SideGun };
}

/** What one volley does, the measure a weapon's class goes by. */
const volley = (w: WeaponDef): number => w.damage * w.burst * (w.pellets?.count ?? 1);

export function classOf(w: WeaponDef): MountClass {
  if (w.arc && w.range >= 26) return 'heavy';
  const v = volley(w);
  return v < 14 ? 'small' : v < 50 ? 'medium' : v < 110 ? 'large' : 'heavy';
}

const MAIN_LOOK: Partial<Record<WeaponDef['projectile'], MainGun>> = {
  bullet: 'autocannon',
  missile: 'rockets',
  seed: 'rockets',
  dart: 'rockets',
  artillery: 'mortar',
  flame: 'flamer',
  frost: 'flamer',
  acid: 'flamer',
  vine: 'flamer',
  sonic: 'flamer',
};
const SIDE_LOOK: Partial<Record<WeaponDef['projectile'], SideGun>> = {
  missile: 'pod',
  seed: 'pod',
  artillery: 'pod',
  flame: 'torch',
  frost: 'torch',
  acid: 'torch',
  vine: 'torch',
  sonic: 'torch',
  beam: 'torch',
  ray: 'torch',
  hack: 'torch',
};

/** The kit looks for a weapon (see the header). */
export function lookOf(w: WeaponDef): { main: MainGun; side: SideGun } {
  const main = MAIN_LOOK[w.projectile] ?? (w.arc ? 'mortar' : 'cannon');
  return { main, side: SIDE_LOOK[w.projectile] ?? 'mg' };
}

/**
 * How a weapon part is drawn: 'turret', its own turret lifted whole;
 * 'barrels', its barrels on a garage turret; 'guns', the pieces round its
 * muzzles on a garage turret (a mech whose guns are fixed to its torso);
 * 'scrap', as a kit gun.
 */
export type LookMode = 'turret' | 'barrels' | 'guns' | 'scrap';

/** The plain turret a mech's gun goes on, by the weapon's power class: its size (it stands on y = 0, centred), and the pivot its barrels pitch round. */
/** The little turret a gun's barrels sit on against a walker's shoulder (garage.ts WALKER_MOUNT 'pod'). */
export const SHOULDER_TURRET = { length: 0.42, height: 0.24, width: 0.3, pivot: [0.1, 0.13, 0] as V3 };

export const GARAGE_TURRETS: Record<MountClass, { length: number; height: number; width: number; pivot: V3 }> = {
  small: { length: 0.55, height: 0.3, width: 0.45, pivot: [0.12, 0.18, 0] },
  medium: { length: 0.8, height: 0.38, width: 0.65, pivot: [0.18, 0.24, 0] },
  large: { length: 1.0, height: 0.46, width: 0.85, pivot: [0.22, 0.3, 0] },
  heavy: { length: 1.25, height: 0.56, width: 1.05, pivot: [0.28, 0.36, 0] },
};

/** How a part from unit `def` (its main weapon, or a mount) is drawn. */
function lookMode(def: UnitDef, slot: string, liftable: boolean): LookMode {
  if (!liftable) return 'scrap';
  if (def.class !== 'mech' || slot !== 'main' || WHOLE_HEADS.has(def.id)) return 'turret';
  return mountOf(def.model)?.pivot ? 'barrels' : 'guns';
}

/** How a part from a unit is drawn when it can be lifted at all (whatever partShapes.ts says: it's how that table is measured). */
export function liftMode(p: WeaponPart): LookMode {
  const slot = p.id.slice(p.id.indexOf('.') + 1);
  return p.source ? lookMode(UNIT_DEFS[p.source] as UnitDef, slot, true) : 'scrap';
}

/** A turret's size class from its measured width and height (length is mostly barrel, which may stick out). */
export function sizeOf(shape: readonly number[]): MountClass {
  const [, h, w] = shape;
  const s = Math.max(w, h * 0.8);
  return s < 0.5 ? 'small' : s < 0.85 ? 'medium' : s < 1.25 ? 'large' : 'heavy';
}

/**
 * Units whose weapons are part of the creature or the body, and make no
 * sense on a hull (the Leviathan's breath and tail, a segment's back), so
 * none of them are parts. Add a unit here when its weapon looks wrong
 * lifted off it; fix it one at a time when it should be a part after all.
 */
/** Mechs whose main gun is their head, lifted whole (the Tin Robot's ray eyes): its eyes alone on a garage turret would mean nothing. */
const WHOLE_HEADS: ReadonlySet<string> = new Set(['tinRobot']);

/**
 * Melee weapons that are parts after all: machine arms that bolt onto a
 * hull as they sit on their own (the Reaver's axe arm, the Fabricator's
 * cutting arm), not a creature's jaws or claws. Main hardpoint only: the
 * whole unit lunges with it.
 */
const MELEE_PARTS: ReadonlySet<string> = new Set(['reaver.main', 'fabricator.main']);

const NOT_PARTS: ReadonlySet<string> = new Set(['leviathan', 'gorilla', 'wormKing', 'carapace', 'carapaceSegment', 'carapaceMid', 'carapaceTail', 'myriad', 'myriadMortar']);

let owners: Map<UnitId, DoctrineId> | null = null;

/** The doctrine each unit belongs to (the first that fields it). */
export function unitOwners(): Map<UnitId, DoctrineId> {
  if (!owners) {
    owners = new Map();
    for (const d of DOCTRINE_IDS) for (const u of doctrineUnits(DOCTRINES[d])) if (!owners.has(u)) owners.set(u, d);
  }
  return owners;
}

/** Whether a weapon can go on a design at all. */
function usable(w: WeaponDef, id: string): boolean {
  return w.range > 0 && w.damage > 0 && !w.launches && (!w.melee || MELEE_PARTS.has(id)) && !w.orbital && !w.nova && !w.plants;
}

/** The scrap guns' own classes: they fit where they always have (a main gun on any main hardpoint, a side gun on any side one). */
const KIT_MAIN_CLASS: MountClass = 'medium';
const KIT_SIDE_CLASS: MountClass = 'small';

let catalogue: WeaponPart[] | null = null;
let byId: Map<string, WeaponPart> | null = null;

/** Every weapon part, scrap guns first, then each unit's in roster order (one part per distinct weapon name). */
export function weaponParts(): WeaponPart[] {
  if (catalogue) return catalogue;
  const out: WeaponPart[] = [];
  for (const [gun, d] of Object.entries(MAIN_GUNS) as [MainGun, (typeof MAIN_GUNS)[MainGun]][]) {
    out.push({ id: `kit.${gun}`, name: d.weapon.name, weapon: d.weapon, source: null, doctrine: 'patchwork', class: KIT_MAIN_CLASS, size: KIT_MAIN_CLASS, mode: 'scrap', lifted: false, look: { main: gun, side: lookOf(d.weapon).side } });
  }
  for (const [gun, d] of Object.entries(SIDE_GUNS) as [SideGun, (typeof SIDE_GUNS)[SideGun]][]) {
    out.push({ id: `kit.${gun}`, name: d.weapon.name, weapon: d.weapon, source: null, doctrine: 'patchwork', class: KIT_SIDE_CLASS, size: KIT_SIDE_CLASS, mode: 'scrap', lifted: false, look: { main: lookOf(d.weapon).main, side: gun } });
  }
  const seen = new Set(out.map((p) => p.name));
  const owner = unitOwners();
  for (const id of Object.keys(UNIT_DEFS) as UnitId[]) {
    const def = UNIT_DEFS[id] as UnitDef;
    // Scrap welds are the kit guns already; aircraft weapons (bombs, strafing guns) wait for air hulls; infantry weapons stay off vehicles.
    if (def.kit || MOVE_RULES[def.move].altitude > 0 || def.category === 'infantry' || NOT_PARTS.has(id)) continue;
    const slots: [string, WeaponDef][] = [['main', def.weapon], ...(def.mounts ?? []).map((m, i) => [`m${i}`, m.weapon] as [string, WeaponDef])];
    for (const [slot, w] of slots) {
      if (!usable(w, `${id}.${slot}`) || seen.has(w.name)) continue;
      seen.add(w.name);
      const shape = PART_SHAPES[`${id}.${slot}`];
      const cls = classOf(w);
      const mode = lookMode(def, slot, !!shape);
      out.push({ id: `${id}.${slot}`, name: w.name, weapon: w, source: id, doctrine: owner.get(id) ?? null, class: cls, size: shape ? sizeOf(shape.box) : cls, mode, lifted: mode !== 'scrap', look: lookOf(w) });
    }
  }
  catalogue = out;
  byId = new Map(out.map((p) => [p.id, p]));
  return out;
}

/** The parts that come off a unit (not the scrap guns): what the sizes table measures. */
export function sourceParts(): WeaponPart[] {
  return weaponParts().filter((p) => p.source !== null);
}

/** Where a part's turret is on its own unit: the unit, and which of its weapons (main, or the nth mount). */
export function partSlot(p: WeaponPart): { unit: UnitDef; mount: number | null } | null {
  if (!p.source) return null;
  const slot = p.id.slice(p.id.indexOf('.') + 1);
  return { unit: UNIT_DEFS[p.source] as UnitDef, mount: slot === 'main' ? null : Number(slot.slice(1)) };
}

export function weaponPart(id: string): WeaponPart | undefined {
  if (!byId) weaponParts();
  return byId!.get(id);
}

/** Each hull's hardpoints, main turret first, then its side mounts (as many as kits.ts gives it): power and size classes alike. */
export const HARDPOINTS: Record<HullId, MountClass[]> = {
  wheels: ['medium'],
  hover: ['medium'],
  tracks: ['large', 'small'],
  heavy: ['heavy', 'medium', 'medium'],
};

const rank = (c: MountClass): number => MOUNT_CLASSES.indexOf(c);

/*
 * Hulls from real units (the plan's step 3): a ground vehicle's own model
 * with its turret and guns taken off (render/models/designs.ts), its
 * moves, size and toughness its own, and a hardpoint wherever it had a
 * gun: its main turret's mount, then each side mount that turned on its
 * own. A hardpoint's class is the class its own gun needs, so the unit's
 * own guns always fit back on: its power class, or one below its size
 * class if that's bigger. Left out: supers, boats (for now), units that
 * change shape, trains and their cars, and units whose guns are part of
 * the body (a gun fixed to the hull, or a turret that turns only so far).
 */

/** A real unit's hull. */
export interface UnitHull {
  unit: UnitDef;
  /** Each at its own gun's mount (`mount`: null for the main turret, else the index in the unit's `mounts`). */
  hardpoints: { at: V3; class: MountClass; mount: number | null }[];
}

const HULL_MOVES: ReadonlySet<string> = new Set(['wheeled', 'tracked', 'hover', 'amphibious', 'walker', 'climber']);

/** Walkers that are animals, plants or grown bodies, not machines: not hulls (for now). */
const CREATURE_HULLS: ReadonlySet<string> = new Set(['warElephant', 'ravager', 'acidSpitter', 'graftWalker', 'strangler']);
let unitHulls: Map<string, UnitHull> | null = null;

/** The class a unit's own gun needs from a hardpoint (see above). */
function ownClass(def: UnitDef, slot: string, w: WeaponDef): MountClass {
  const power = classOf(w);
  const shape = PART_SHAPES[`${def.id}.${slot}`];
  const size = shape ? sizeOf(shape.box) : power;
  return MOUNT_CLASSES[Math.max(rank(power), rank(size) - 1)];
}

function buildUnitHulls(): Map<string, UnitHull> {
  const out = new Map<string, UnitHull>();
  const cars = new Set<string>();
  for (const def of Object.values(UNIT_DEFS) as UnitDef[]) for (const c of def.chain?.cars ?? []) cars.add(c);
  for (const def of Object.values(UNIT_DEFS) as UnitDef[]) {
    if ((def.class !== 'vehicle' && def.class !== 'mech') || def.category === 'super' || def.kit || !HULL_MOVES.has(def.move) || CREATURE_HULLS.has(def.id)) continue;
    // (Nor a hologram's: it's not real.)
    if (def.chain || def.modes || def.decoy || cars.has(def.id) || NOT_PARTS.has(def.id) || def.id in HULLS) continue;
    const main = mountOf(def.model);
    if (!main || main.hull || main.yaw !== undefined) continue;
    const sides: UnitHull['hardpoints'] = [];
    let body = false;
    (def.mounts ?? []).forEach((m, i) => {
      const mount = m.mount ? mountOf(m.mount) : undefined;
      if (!mount || mount.hull) body = true;
      // A gun riding the main turret comes off with it.
      else if (!mount.rides) sides.push({ at: mount.turret, class: ownClass(def, `m${i}`, m.weapon), mount: i });
    });
    if (body) continue;
    out.set(def.id, { unit: def, hardpoints: [{ at: main.turret, class: ownClass(def, 'main', def.weapon), mount: null }, ...sides] });
  }
  return out;
}

/** Whether a hull is a walker's (or a climber's): its torso is its turret, and stays on it (see garage.ts fitting). */
export function isWalkerHull(id: string): boolean {
  return unitHull(id)?.unit.class === 'mech';
}

/** A real unit's hull by its unit id, or undefined if that unit isn't one. */
export function unitHull(id: string): UnitHull | undefined {
  unitHulls ??= buildUnitHulls();
  return unitHulls.get(id);
}

/** Every real unit's hull, in roster order. */
export function unitHullIds(): string[] {
  unitHulls ??= buildUnitHulls();
  return [...unitHulls.keys()];
}

/** A hull's hardpoint classes, main turret first: a scrap hull's (HARDPOINTS) or a real unit's. */
export function hardpointsOf(hull: string): MountClass[] | undefined {
  return hull in HARDPOINTS ? HARDPOINTS[hull as HullId] : unitHull(hull)?.hardpoints.map((h) => h.class);
}

/**
 * Whether a weapon part fits a hull's hardpoint `slot` (0 the main
 * turret): its power class the hardpoint's or one smaller, and its size
 * the hardpoint's or one bigger (see the header). The scrap guns fit where
 * they always have: a main gun on any main turret, a side gun on any side
 * mount.
 */
export function fits(part: WeaponPart, hull: string, slot: number): boolean {
  const hardpoint = hardpointsOf(hull)?.[slot];
  if (!hardpoint) return false;
  if (part.source === null) return part.class === KIT_SIDE_CLASS ? slot > 0 : slot === 0;
  // A melee arm swings with the whole unit lunging behind it: on the main hardpoint only.
  if (part.weapon.melee && slot > 0) return false;
  const power = rank(hardpoint) - rank(part.class);
  const size = rank(part.size) - rank(hardpoint);
  return (power === 0 || power === 1) && size <= 1;
}

/** Whether a weapon can hit aircraft at all, for the screen's filters. */
export const hitsAir = (w: WeaponDef): boolean => w.targets !== 'ground';

/** Whether a unit is a ground vehicle (for comparing with designs). */
export const isGroundVehicle = (u: UnitDef): boolean => u.category === 'vehicle' && MOVE_RULES[u.move].altitude === 0;
