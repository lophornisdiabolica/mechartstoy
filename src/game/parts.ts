import { DOCTRINE_IDS, DOCTRINES, DoctrineId, doctrineUnits } from './doctrines';
import { HullId, MAIN_GUNS, MainGun, SIDE_GUNS, SideGun } from './kits';
import { MOVE_RULES } from '../world/moveClasses';
import { UNIT_DEFS, UnitDef, UnitId, WeaponDef } from './units';

/*
 * The garage's parts catalogue (design doc: the "Full garage plan"): every
 * weapon in the game that a design can carry, drawn from the unit data, so
 * each new unit adds its guns without anyone listing them. A part keeps the
 * unit it came from (which a campaign tech or loan will unlock), the
 * doctrine that fields that unit, its mount class and the kit look it is
 * drawn with.
 *
 * Mount classes decide what fits where: a hardpoint takes a weapon of its
 * own class or one class smaller, so a crawler's heavy turret can carry a
 * tank gun but not a machine gun, and a buggy can't carry a siege gun. A
 * weapon's class comes from what one volley does (damage times burst) and
 * whether it lobs shells a long way.
 *
 * Looks: a weapon is drawn as the kit gun nearest its kind (kits.ts and
 * render/models/kits.ts): a shell gun as the cannon, a missile weapon as
 * the rocket rack, a flame or spray weapon as the flamer, and so on. Its
 * numbers are its own. Drawing weapons by class and kind at their own size
 * is the next step (the plan's mount classes section).
 *
 * Left out: weapons that only work with their own unit (Salvo's launched
 * missiles, orbital strikes, a planting or nova weapon), melee weapons,
 * which need the unit to lunge, and aircraft weapons, until there are air
 * hulls to carry them.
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
  class: MountClass;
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

/** Whether a weapon can go on a design at all. */
function usable(w: WeaponDef): boolean {
  return w.range > 0 && w.damage > 0 && !w.launches && !w.melee && !w.orbital && !w.nova && !w.plants;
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
    out.push({ id: `kit.${gun}`, name: d.weapon.name, weapon: d.weapon, source: null, doctrine: 'patchwork', class: KIT_MAIN_CLASS, look: { main: gun, side: lookOf(d.weapon).side } });
  }
  for (const [gun, d] of Object.entries(SIDE_GUNS) as [SideGun, (typeof SIDE_GUNS)[SideGun]][]) {
    out.push({ id: `kit.${gun}`, name: d.weapon.name, weapon: d.weapon, source: null, doctrine: 'patchwork', class: KIT_SIDE_CLASS, look: { main: lookOf(d.weapon).main, side: gun } });
  }
  const seen = new Set(out.map((p) => p.name));
  const owner = new Map<UnitId, DoctrineId>();
  for (const d of DOCTRINE_IDS) for (const u of doctrineUnits(DOCTRINES[d])) if (!owner.has(u)) owner.set(u, d);
  for (const id of Object.keys(UNIT_DEFS) as UnitId[]) {
    const def = UNIT_DEFS[id] as UnitDef;
    // Scrap welds are the kit guns already; aircraft weapons (bombs, strafing guns) wait for air hulls.
    if (def.kit || MOVE_RULES[def.move].altitude > 0) continue;
    const slots: [string, WeaponDef][] = [['main', def.weapon], ...(def.mounts ?? []).map((m, i) => [`m${i}`, m.weapon] as [string, WeaponDef])];
    for (const [slot, w] of slots) {
      if (!usable(w) || seen.has(w.name)) continue;
      seen.add(w.name);
      out.push({ id: `${id}.${slot}`, name: w.name, weapon: w, source: id, doctrine: owner.get(id) ?? null, class: classOf(w), look: lookOf(w) });
    }
  }
  catalogue = out;
  byId = new Map(out.map((p) => [p.id, p]));
  return out;
}

export function weaponPart(id: string): WeaponPart | undefined {
  if (!byId) weaponParts();
  return byId!.get(id);
}

/** Each hull's hardpoints, main turret first, then its side mounts (as many as kits.ts gives it). */
export const HARDPOINTS: Record<HullId, MountClass[]> = {
  wheels: ['medium'],
  hover: ['medium'],
  tracks: ['large', 'small'],
  heavy: ['heavy', 'medium', 'medium'],
};

/**
 * Whether a weapon part fits a hull's hardpoint `slot` (0 the main turret):
 * its own class, or one smaller. The scrap guns fit where they always have:
 * a main gun on any main turret, a side gun on any side mount.
 */
export function fits(part: WeaponPart, hull: HullId, slot: number): boolean {
  const hardpoint = HARDPOINTS[hull][slot];
  if (!hardpoint) return false;
  if (part.source === null) return part.class === KIT_SIDE_CLASS ? slot > 0 : slot === 0;
  const d = MOUNT_CLASSES.indexOf(hardpoint) - MOUNT_CLASSES.indexOf(part.class);
  return d === 0 || d === 1;
}

/** Whether a weapon can hit aircraft at all, for the screen's filters. */
export const hitsAir = (w: WeaponDef): boolean => w.targets !== 'ground';

/** Whether a unit is a ground vehicle (for comparing with designs). */
export const isGroundVehicle = (u: UnitDef): boolean => u.category === 'vehicle' && MOVE_RULES[u.move].altitude === 0;
