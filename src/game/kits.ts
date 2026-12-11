import type { Rng } from '../core/rng';
import type { Mount, V3 } from './mounts';
import type { MoveClass } from '../world/moveClasses';
import type { UnitDef, WeaponDef, WeaponMountDef } from './units';

/*
 * Units put together from parts: a hull, a weapon on each of the hull's
 * hardpoints, and at most one system bolted on. Patchwork's junkyards weld
 * every towed-in hulk into one of these (see salvage.ts): the hull is the
 * hulk's own kind of hull, the main gun is often the gun it died with, and
 * the rest is whatever was lying about. The campaign garage (design doc
 * campaign-tech-tree.md, "The garage") is meant to build its designs with
 * the same `assemble`.
 *
 * A kit is plain data. `assemble(base, kit)` turns it into a UnitDef: the
 * base gives the unit's id, health, armour and everything else, and the
 * parts change only how it moves, what it shoots and what it carries. Every
 * kit gets its own model key, `kit:<hull>:<weapons>:<system>`, which both
 * the sim (mounts: where its guns fire from, see `kitMount`) and the page
 * (render/models/kits.ts draws it from the key) read, so nothing about a
 * kit needs sending to the page beyond the unit's def.
 *
 * Geometry lives here too, so the sim and the models agree: where each
 * hull's hardpoints sit, and each gun's pivot and muzzles on its turret.
 * The models build round these points (test/mounts.test.ts checks).
 */

export type HullId = 'wheels' | 'hover' | 'tracks' | 'heavy';
/** Guns that go on a hull's main hardpoint, on a turret. */
export type MainGun = 'cannon' | 'autocannon' | 'rockets' | 'mortar' | 'flamer';
/** Smaller guns that go on the side hardpoints, on a mount of their own. */
export type SideGun = 'mg' | 'pod' | 'torch';
/** Systems: one per kit, or none. */
export type SystemId = 'plating' | 'smoke' | 'jaws' | 'mast' | 'pd';

export interface Kit {
  hull: HullId;
  /** The main gun, then one gun per side hardpoint the hull has. */
  main: MainGun;
  sides: SideGun[];
  system?: SystemId;
}

export interface HullDef {
  name: string;
  move: MoveClass;
  speed: number;
  turnRate: number;
  radius: number;
  /** Where the main turret sits, model space: on the deck, or on a riser above it (the buggy's, clear of its cab). */
  main: V3;
  /** Where each side gun sits on the deck, model space (how many side hardpoints the hull has). */
  sides: V3[];
  /** The hull body: length, height, width, and the height of its middle (the models and systems fit to it). */
  body: { length: number; height: number; width: number; y: number };
}

/** The deck is the top of the hull body. */
export const deckOf = (h: HullDef): number => h.body.y + h.body.height / 2;

export const HULLS: Record<HullId, HullDef> = {
  wheels: { name: 'Scrap Buggy', move: 'wheeled', speed: 3.0, turnRate: 2.2, radius: 1.0, main: [-0.3, 0.93, 0], sides: [], body: { length: 2.0, height: 0.4, width: 1.0, y: 0.55 } },
  hover: { name: 'Scrap Skimmer', move: 'hover', speed: 3.1, turnRate: 2.0, radius: 1.05, main: [0.05, 0.78, 0], sides: [], body: { length: 1.8, height: 0.4, width: 1.0, y: 0.58 } },
  tracks: { name: 'Scrap Tank', move: 'tracked', speed: 2.3, turnRate: 1.5, radius: 1.1, main: [0.15, 0.95, 0], sides: [[-0.75, 0.95, 0.38]], body: { length: 2.2, height: 0.5, width: 1.2, y: 0.7 } },
  heavy: { name: 'Scrap Crawler', move: 'tracked', speed: 1.85, turnRate: 1.2, radius: 1.35, main: [0.25, 1.12, 0], sides: [[-0.85, 1.12, 0.45], [-0.85, 1.12, -0.45]], body: { length: 2.7, height: 0.6, width: 1.5, y: 0.82 } },
};

/** How a gun sits on its turret: the barrels' pivot (if they pitch) and the muzzles, in turret space as in mounts.ts. */
interface GunShape {
  pivot?: V3;
  muzzles: V3[];
  elev?: readonly [number, number];
  rest?: number;
}

/** Direct-fire guns, machine guns and flak, as in mounts.ts. */
const GUN: [number, number] = [-0.17, 0.4];
const AA: [number, number] = [-0.35, 1.3];

function weapon(w: Partial<WeaponDef> & Pick<WeaponDef, 'name' | 'range' | 'damage' | 'cooldown' | 'projectile'>): WeaponDef {
  return { minRange: 0, burst: 1, burstGap: 0.1, speed: 40, splash: 0, spread: 0.06, arc: false, muzzleHeight: 1, targets: 'ground', ...w };
}

export interface MainGunDef {
  shape: GunShape;
  weapon: WeaponDef;
  /** Lobs shells from the back: an artillery piece, which shells buildings first. */
  artillery?: boolean;
}

export const MAIN_GUNS: Record<MainGun, MainGunDef> = {
  cannon: {
    shape: { pivot: [0.45, 0.22, 0], muzzles: [[1.4, 0, 0]], elev: GUN },
    weapon: weapon({ name: 'Scrap cannon', range: 14, damage: 40, cooldown: 3.2, projectile: 'shell', speed: 34, splash: 0.6, spread: 0.06, muzzleHeight: 1.2 }),
  },
  autocannon: {
    shape: { pivot: [0.35, 0.2, 0], muzzles: [[1.05, 0, 0.12], [1.05, 0, -0.12]], elev: AA },
    weapon: weapon({ name: 'Twin autocannon', range: 13, damage: 9, cooldown: 1.6, burst: 4, burstGap: 0.12, projectile: 'bullet', speed: 55, spread: 0.07, muzzleHeight: 1.2, targets: 'both' }),
  },
  rockets: {
    shape: { pivot: [0, 0.45, 0], muzzles: [[0.75, 0.1, 0.2], [0.75, 0.1, -0.2], [0.75, -0.1, 0.2], [0.75, -0.1, -0.2]], elev: [-0.1, 0.7], rest: 0.25 },
    weapon: weapon({ name: 'Rocket rack', range: 16, damage: 15, cooldown: 5.5, burst: 4, burstGap: 0.22, projectile: 'missile', speed: 26, splash: 0.8, spread: 0.1, muzzleHeight: 1.4 }),
  },
  mortar: {
    shape: { pivot: [0, 0.32, 0], muzzles: [[0.8, 0, 0]], elev: [0.3, 1.2], rest: 0.8 },
    weapon: weapon({ name: 'Junk mortar', range: 22, minRange: 6, damage: 30, cooldown: 5, projectile: 'artillery', speed: 15, splash: 2.0, spread: 0.1, arc: true, muzzleHeight: 1.3 }),
    artillery: true,
  },
  flamer: {
    shape: { pivot: [0.3, 0.2, 0], muzzles: [[0.85, 0, 0]], elev: GUN },
    weapon: weapon({ name: 'Scrap flamer', range: 8, damage: 7, cooldown: 1.6, burst: 6, burstGap: 0.08, projectile: 'flame', speed: 16, splash: 1.0, spread: 0.1, muzzleHeight: 1.1 }),
  },
};

export interface SideGunDef {
  /** Muzzles in the gun's own turret space (side guns don't pitch). */
  muzzles: V3[];
  weapon: WeaponDef;
}

export const SIDE_GUNS: Record<SideGun, SideGunDef> = {
  mg: {
    muzzles: [[0.45, 0.12, 0]],
    weapon: weapon({ name: 'Bolted-on machine gun', range: 10, damage: 4, cooldown: 1.2, burst: 3, burstGap: 0.1, projectile: 'bullet', speed: 60, spread: 0.08, muzzleHeight: 1.1, targets: 'both' }),
  },
  pod: {
    muzzles: [[0.28, 0.18, 0.07], [0.28, 0.18, -0.07]],
    weapon: weapon({ name: 'Rocket pod', range: 14, damage: 10, cooldown: 4.5, burst: 2, burstGap: 0.2, projectile: 'missile', speed: 26, splash: 0.5, spread: 0.1, muzzleHeight: 1.2 }),
  },
  torch: {
    muzzles: [[0.5, 0.14, 0]],
    weapon: weapon({ name: 'Cutting torch', range: 6, damage: 4, cooldown: 1.4, burst: 4, burstGap: 0.08, projectile: 'flame', speed: 16, splash: 0.6, spread: 0.1, muzzleHeight: 1.1 }),
  },
};

/** The name of every gun a kit can carry (for the sims' weapon report). */
export function kitWeaponNames(): string[] {
  return [...Object.values(MAIN_GUNS), ...Object.values(SIDE_GUNS)].map((g) => g.weapon.name);
}

/** What each system does to the unit. Its look is in render/models/kits.ts. */
export const SYSTEMS: Record<SystemId, { name: string; apply(def: UnitDef): void }> = {
  // Plates off other hulks hung on the sides: harder to hurt, a little slower.
  plating: { name: 'scrap plating', apply: (d) => { d.armor += 3; d.speed *= 0.88; } },
  // Smoke pots on the hull: a thin haze round it (as Veil's smoke stacks).
  smoke: { name: 'smoke pots', apply: (d) => { d.smokes = { radius: 4, rate: 0.8 }; } },
  // Jaws on the nose: it eats hulks it drives past to patch itself up (as the Chimera).
  jaws: { name: 'salvage jaws', apply: (d) => { d.scavenges = { reach: 1.2, heal: 35 }; } },
  // A spotting mast: sees further, and spots for its side's artillery.
  mast: { name: 'spotter mast', apply: (d) => { d.spots = 22; d.sight += 4; } },
  // A point-defence laser off a Lumen hulk: shoots shells down.
  pd: { name: 'point-defence laser', apply: (d) => { d.pointDefence = { range: 10, reload: 1.6 }; } },
};

/** The kit's model key (see the header). */
export function kitKey(kit: Kit): string {
  return `kit:${kit.hull}:${[kit.main, ...kit.sides].join('.')}:${kit.system ?? '-'}`;
}

/** The kit a model key names, or null if it isn't a kit's. */
export function parseKitKey(key: string): Kit | null {
  const m = /^kit:(\w+):([\w.]+):([\w-]+)$/.exec(key);
  if (!m || !(m[1] in HULLS)) return null;
  const [main, ...sides] = m[2].split('.');
  if (!(main in MAIN_GUNS) || sides.some((s) => !(s in SIDE_GUNS))) return null;
  if (sides.length !== HULLS[m[1] as HullId].sides.length) return null;
  const system = m[3] === '-' ? undefined : m[3];
  if (system !== undefined && !(system in SYSTEMS)) return null;
  return { hull: m[1] as HullId, main: main as MainGun, sides: sides as SideGun[], ...(system ? { system: system as SystemId } : {}) };
}

/** The key of a side gun's own mount (see WeaponMountDef.mount). */
export function sideMountKey(hull: HullId, slot: number, gun: SideGun): string {
  return `kit:${hull}#${slot}:${gun}`;
}

/** The mount of a kit's main gun (`kitKey`) or of a side gun (`sideMountKey`), or undefined if the key is neither. */
export function kitMount(key: string): Mount | undefined {
  const side = /^kit:(\w+)#(\d+):(\w+)$/.exec(key);
  if (side) {
    const hull = HULLS[side[1] as HullId];
    const gun = SIDE_GUNS[side[3] as SideGun];
    const at = hull?.sides[+side[2]];
    return at && gun ? { turret: at, muzzles: gun.muzzles, elev: AA } : undefined;
  }
  const kit = parseKitKey(key);
  if (!kit) return undefined;
  const s = MAIN_GUNS[kit.main].shape;
  return { turret: HULLS[kit.hull].main, muzzles: s.muzzles, ...(s.pivot ? { pivot: s.pivot } : {}), ...(s.elev ? { elev: s.elev } : {}), ...(s.rest !== undefined ? { rest: s.rest } : {}) };
}

const built = new WeakMap<UnitDef, Map<string, UnitDef>>();

/**
 * The unit a kit makes on `base` (its id, health, armour, sight and the
 * rest), cached so every unit of one kit shares one def.
 */
export function assemble(base: UnitDef, kit: Kit): UnitDef {
  const key = kitKey(kit);
  let mine = built.get(base);
  if (!mine) built.set(base, (mine = new Map()));
  const have = mine.get(key);
  if (have) return have;
  const hull = HULLS[kit.hull];
  const main = MAIN_GUNS[kit.main];
  const def: UnitDef = {
    ...base,
    name: hull.name,
    model: key,
    move: hull.move,
    speed: hull.speed,
    turnRate: hull.turnRate,
    radius: hull.radius,
    role: main.artillery ? 'artillery' : 'frontline',
    siege: !!main.artillery,
    weapon: main.weapon,
    kit,
  };
  const mounts: WeaponMountDef[] = kit.sides.map((g, slot) => ({ weapon: SIDE_GUNS[g].weapon, mount: sideMountKey(kit.hull, slot, g), turnRate: 3.5 }));
  if (mounts.length > 0) def.mounts = mounts;
  else delete def.mounts;
  if (kit.system) SYSTEMS[kit.system].apply(def);
  mine.set(key, def);
  return def;
}

/** The kind of hull a unit's hulk gives a welded unit. */
export function hullOf(def: UnitDef): HullId {
  if (def.kit) return def.kit.hull;
  if (def.move === 'hover') return 'hover';
  if (def.move === 'wheeled') return 'wheels';
  return def.radius >= 1.25 || def.class === 'mech' ? 'heavy' : 'tracks';
}

/** The main gun a hulk's own gun is closest to, if any. */
export function gunOf(def: UnitDef): MainGun | undefined {
  if (def.kit) return def.kit.main;
  switch (def.weapon.projectile) {
    case 'shell': return 'cannon';
    case 'missile': return 'rockets';
    case 'artillery': return 'mortar';
    case 'flame': return 'flamer';
    case 'bullet': return def.weapon.range > 0 ? 'autocannon' : undefined;
    default: return undefined;
  }
}

/** The system a hulk still carries that a weld can keep, if any. */
export function systemOf(def: UnitDef): SystemId | undefined {
  if (def.kit) return def.kit.system;
  if (def.pointDefence) return 'pd';
  if (def.smokes) return 'smoke';
  if (def.spots) return 'mast';
  if (def.scavenges) return 'jaws';
  return undefined;
}

/** What a hulk leaves for a junkyard to work with (kept on its Wreck). */
export interface Salvage {
  hull: HullId;
  gun?: MainGun;
  system?: SystemId;
}

export function salvageOf(def: UnitDef): Salvage {
  const gun = gunOf(def);
  const system = systemOf(def);
  return { hull: hullOf(def), ...(gun ? { gun } : {}), ...(system ? { system } : {}) };
}

const MAINS = Object.keys(MAIN_GUNS) as MainGun[];
const SIDES = Object.keys(SIDE_GUNS) as SideGun[];
/** Systems a weld can find lying about (point defence only comes off a hulk that had it). */
const LOOSE: SystemId[] = ['plating', 'smoke', 'jaws', 'mast'];

/**
 * The kit a junkyard welds from a hulk: its hull; its own gun half the
 * time, else any; side guns and a system from the scrap heap. A hulk with
 * a system keeps it; otherwise a little over half get one.
 */
export function weldKit(salvage: Salvage, rng: Rng): Kit {
  const main = salvage.gun && rng.chance(0.5) ? salvage.gun : rng.pick(MAINS);
  const sides = HULLS[salvage.hull].sides.map(() => rng.pick(SIDES));
  const system = salvage.system ?? (rng.chance(0.6) ? rng.pick(LOOSE) : undefined);
  return { hull: salvage.hull, main, sides, ...(system ? { system } : {}) };
}

/** One kit with each part on each hull at least once: for the tests and the model viewer. */
export function sampleKits(): Kit[] {
  const out: Kit[] = [];
  const systems: (SystemId | undefined)[] = [undefined, ...(Object.keys(SYSTEMS) as SystemId[])];
  for (const hull of Object.keys(HULLS) as HullId[]) {
    const n = Math.max(MAINS.length, SIDES.length, systems.length);
    for (let i = 0; i < n; i++) {
      const system = systems[i % systems.length];
      out.push({ hull, main: MAINS[i % MAINS.length], sides: HULLS[hull].sides.map((_, k) => SIDES[(i + k) % SIDES.length]), ...(system ? { system } : {}) });
    }
  }
  return out;
}
