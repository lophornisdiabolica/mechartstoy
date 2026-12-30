import { assemble, HULLS, HullId, Kit, kitKey, kitMount, parseKitKey, sideMountKey, SYSTEMS, SystemId } from './kits';
import { Mount, mountOf, registerMountFamily, V3 } from './mounts';
import { unitCost } from './pools';
import { UNIT_DEFS, UnitDef, UnitId, WeaponDef } from './units';
import { weaponDps } from './offensive';
import { BUILDING_DEFS, ProductionEntry } from './buildings';
import { DOCTRINES, DoctrineId } from './doctrines';
import type { SideOverrides } from './overrides';
import { HULL_FLOORS, HULL_SEATS, HULL_TOPS, HULL_TURRETS, PART_SHAPES } from './partShapes';
import { fits, GARAGE_TURRETS, hardpointsOf, isWalkerHull, SHOULDER_TURRET, partSlot, unitHull, weaponPart, WeaponPart } from './parts';

/*
 * The garage (campaign-tech-tree.md, "The garage"; the "Full garage plan"
 * doc): custom units a player designs from parts. A design is a hull, a
 * weapon part (parts.ts: any gun in the game, by mount class) on each of
 * the hull's hardpoints, its systems, and a name. `designUnit` turns it
 * into a UnitDef with the same `assemble` that welds Patchwork's scrap
 * units: the kit (kits.ts) gives the hull, the moves and where the guns
 * sit, and then each hardpoint gets its part's own weapon, drawn as on its
 * own unit (model key `gd:`, below; render/models/designs.ts).
 *
 * A hull is one of the four scrap hulls or a real ground vehicle's
 * (parts.ts unitHull: its moves, size and toughness, drawn as its own
 * model stripped of its guns).
 *
 * What a design doesn't take from its parts it takes from its hull's
 * frame: health, armour and sight are the same for every design on one
 * hull (the owner's call, docs/vision.md: keeping those fixed across a
 * family of designs is how the garage stays balanced). The light hulls
 * carry one gun, the tank hull two and the crawler three, as the design
 * doc's light/medium/heavy chassis do.
 *
 * What a design costs starts from `unitCost` (pools.ts), the strength the
 * battle generator already charges for every unit, so a design that
 * copies an existing unit costs what that unit costs. That number only
 * sees health, armour and damage, so `designCost` scales it for what it
 * can't see: range, speed and each system (first guesses, to be fitted by
 * duels; see the plan's valuing section). Build time follows the cost,
 * scaled from the Scrap Tank's weld; cap cost is the default for now.
 *
 * A design is saved as one line of text (`encodeDesign`:
 * `g2:<hull>:<part>/<part>:<system>.<system>~<name>`, with no space,
 * comma, plus or star, so it sits in line-ups and lists), the same
 * everywhere: the browser's list of designs, the duel arena's line-ups
 * (sim/duel.ts), a sandbox side's `garage` setting (link key `garage1`,
 * `garage2`...), and a campaign nation's `garage`. The first draft's lines
 * (`kit:<kit key>~<name>`) still read, as the scrap guns. In a battle,
 * `fieldDesigns` gives each side's designs unit ids of their own
 * (`garage1_1`...) and has its factory build them alongside the rest.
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

export const SYSTEM_NAMES: Record<SystemId, string> = { plating: 'Extra plating', smoke: 'Smoke pots', jaws: 'Salvage jaws', mast: 'Spotter mast', pd: 'Point-defence laser' };

/** What each system does, in a line, for the screen. */
export const SYSTEM_HINTS: Record<SystemId, string> = {
  plating: '+3 armour, 12% slower',
  smoke: 'A thin smoke haze round it',
  jaws: 'Eats hulks it drives past to patch itself up',
  mast: 'Sees further and spots for its side’s artillery',
  pd: 'Shoots incoming shells and missiles down',
};

/** Systems a design can carry: one for now (several per hull size come with systems from units). */
export const MAX_SYSTEMS = 1;

export interface Design {
  name: string;
  /** A scrap hull (kits.ts HULLS) or a real unit's hull by its unit id (parts.ts unitHull). */
  hull: string;
  /** A weapon part id (parts.ts) for each of the hull's hardpoints, main turret first. */
  weapons: string[];
  systems: SystemId[];
}

/** The Scrap Tank's weld time, seconds: what a design of the same cost takes to build. */
const BASE_BUILD = 18;

/** Whether `hull` is a hull a design can use. */
export function isHull(hull: string): boolean {
  return hull in HULLS || !!unitHull(hull);
}

/** Whether `hull` is one of the scrap hulls (kits.ts), not a real unit's. */
export const isScrapHull = (hull: string): hull is HullId => hull in HULLS;

/** A hull's frame: a scrap hull's (FRAMES), or a real unit's own toughness, its weight by its health. */
export function frameOf(hull: string): FrameDef {
  if (isScrapHull(hull)) return FRAMES[hull];
  const u = unitHull(hull)!.unit;
  const words = u.name.split(/\s+/);
  return { weight: u.hp < 170 ? 'light' : u.hp < 280 ? 'medium' : 'heavy', hp: u.hp, armor: u.armor, sight: u.sight, noun: words[words.length - 1] };
}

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

/** The parts a design carries, one per hardpoint. */
export function partsOf(d: Design): WeaponPart[] {
  return d.weapons.map((id) => weaponPart(id)!);
}

/** The kit a design is drawn as: its hull (the scrap tank's for a real unit's hull), and the kit gun nearest each of its weapons. */
export function lookOf(d: Pick<Design, 'hull' | 'weapons' | 'systems'>): Kit {
  const [main, ...sides] = d.weapons.map((id) => weaponPart(id)!);
  const hull: HullId = isScrapHull(d.hull) ? d.hull : 'tracks';
  return { hull, main: main.look.main, sides: isScrapHull(d.hull) ? sides.map((p) => p.look.side) : ['mg'], ...(d.systems[0] ? { system: d.systems[0] } : {}) };
}

/** Whether a design is whole and legal: every hardpoint filled with a part that fits it, and known systems. */
export function validDesign(d: Design): boolean {
  return (
    isHull(d.hull) &&
    d.weapons.length === hardpointsOf(d.hull)!.length &&
    d.weapons.every((id, slot) => {
      const p = weaponPart(id);
      return !!p && fits(p, d.hull, slot);
    }) &&
    d.systems.length <= MAX_SYSTEMS &&
    d.systems.every((s) => s in SYSTEMS)
  );
}

const units = new Map<string, UnitDef>();

/** The unit a design makes, under its own name (cached, so every unit of one design shares one def). */
export function designUnit(d: Design): UnitDef {
  const key = encodeDesign(d);
  const have = units.get(key);
  if (have) return have;
  const parts = partsOf(d);
  const def: UnitDef = isScrapHull(d.hull) ? { ...assemble(baseFor(d.hull), lookOf(d)) } : onUnitHull(d, parts);
  // Each hardpoint fires its own part's weapon, from where the kit gun it's drawn as sits.
  def.weapon = parts[0].weapon;
  def.role = parts[0].weapon.arc && parts[0].weapon.range >= 18 ? 'artillery' : 'frontline';
  def.siege = def.role === 'artillery';
  if (def.mounts) def.mounts = def.mounts.map((m, i) => ({ ...m, weapon: parts[i + 1].weapon, ...(parts[i + 1].lifted || !isScrapHull(d.hull) ? { mount: sideKey(d.hull, i + 1, parts[i + 1].id) } : {}) }));
  // Drawn with each weapon as it is on its own unit (render/models/designs.ts), unless it's all scrap: a scrap hull with scrap guns.
  if (parts.some((p) => p.lifted) || !isScrapHull(d.hull)) def.model = designKey(d);
  // It sees far enough to use its longest gun.
  def.sight = Math.max(def.sight, ...parts.map((p) => p.weapon.range + 2));
  if (d.name) def.name = d.name;
  units.set(key, def);
  return def;
}

/**
 * A design on a real unit's hull: that unit's moves, size and toughness,
 * its own built-in abilities too (a dome truck's shield, an APC's
 * passengers, a salvage truck's crane...), on top of whatever systems
 * the design adds, and a mount on each of its hardpoints. What went with
 * its own gun (an ammunition magazine) or its own place in the battle
 * (its name, cap cost and kind) doesn't come along.
 */
function onUnitHull(d: Design, parts: WeaponPart[]): UnitDef {
  const u = unitHull(d.hull)!.unit;
  const base = UNIT_DEFS.scrapTank as UnitDef;
  const { id: _id, name: _name, category: _cat, role: _role, siege: _siege, model: _model, weapon: _weapon, mounts: _mounts, kit: _kit, capCost: _cap, magazine: _mag, ...own } = u;
  const def: UnitDef = { ...base, ...own, name: defaultName(d), model: designKey(d) };
  delete def.kit;
  const mounts = parts.slice(1).map((p, i) => ({ weapon: p.weapon, mount: sideKey(d.hull, i + 1, p.id), turnRate: 3.5 }));
  if (mounts.length > 0) def.mounts = mounts;
  else delete def.mounts;
  for (const sys of d.systems) SYSTEMS[sys].apply(def);
  return def;
}

/** A name from the parts, e.g. "Mortar Crawler" (the player can rename it). */
export function defaultName(d: Pick<Design, 'hull' | 'weapons'>): string {
  const main = weaponPart(d.weapons[0]);
  const words = (main?.name ?? 'Gun').split(/\s+/).filter((w) => !/^(twin|heavy|light|scrap|junk|quad|great|bolted-on)$/i.test(w));
  const word = words.pop() ?? 'Gun';
  return `${word[0].toUpperCase()}${word.slice(1)} ${frameOf(d.hull).noun}`;
}

/** A design moved to a new hull: weapons kept where they still fit, a scrap gun in the rest. */
export function refit(d: Design, hull: string): Design {
  const weapons = hardpointsOf(hull)!.map((_, slot) => {
    const old = d.weapons[slot];
    const p = old ? weaponPart(old) : undefined;
    return p && fits(p, hull, slot) ? old : slot === 0 ? 'kit.cannon' : 'kit.mg';
  });
  return { ...d, hull, weapons };
}

export interface DesignCost {
  /** Strength, as the battle generator charges it (pools.ts unitCost), times the factors. */
  strength: number;
  /** Seconds to build. */
  build: number;
  /** The plain strength before the factors, and each factor by name: what the stat sheet's breakdown shows. */
  base: number;
  factors: { label: string; times: number }[];
}

/**
 * Factors on the plain strength for what it can't see (first guesses until
 * the duel fit, see the plan): range against the roster's typical 14,
 * speed against 2.3, and a share for each system. Plating needs none: the
 * armour it adds is in the strength already.
 */
const RANGE_REF = 14;
const RANGE_SLOPE = 0.025;
const SPEED_REF = 2.3;
const SPEED_SLOPE = 0.12;
export const SYSTEM_WORTH: Record<SystemId, number> = { plating: 0, smoke: 0.08, jaws: 0.06, mast: 0.08, pd: 0.15 };

const scrapCost = (): number => unitCost(UNIT_DEFS.scrapTank as UnitDef);

/** What a unit costs. A design's factors apply only to designs (anything with a kit); the roster's units cost their plain strength. */
export function designCost(def: UnitDef): DesignCost {
  const base = unitCost(def);
  const factors: DesignCost['factors'] = [];
  const design = def.model.startsWith('gd:') ? parseDesignKey(def.model) : null;
  if (def.kit || design) {
    const weapons = [def.weapon, ...(def.mounts ?? []).map((m) => m.weapon)];
    const range = Math.max(...weapons.map((w) => w.range));
    const r = 1 + Math.max(-0.25, Math.min(0.5, (range - RANGE_REF) * RANGE_SLOPE));
    if (Math.abs(r - 1) > 0.005) factors.push({ label: `Range ${range}`, times: r });
    const s = 1 + Math.max(-0.2, Math.min(0.3, (def.speed - SPEED_REF) * SPEED_SLOPE));
    if (Math.abs(s - 1) > 0.005) factors.push({ label: `Speed ${def.speed.toFixed(2)}`, times: s });
    for (const sys of design?.systems ?? (def.kit?.system ? [def.kit.system] : [])) {
      if (SYSTEM_WORTH[sys] > 0) factors.push({ label: SYSTEM_NAMES[sys], times: 1 + SYSTEM_WORTH[sys] });
    }
  }
  const strength = factors.reduce((a, f) => a * f.times, base);
  return { strength, build: Math.round((BASE_BUILD * strength) / scrapCost()), base, factors };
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

export function gunStats(w: WeaponDef): GunStats {
  return { name: w.name, range: w.range, dps: weaponDps(w), targets: w.targets, arc: w.arc };
}

/** The numbers the garage shows for a unit (a design, or an existing unit to compare with). */
export function statsOf(def: UnitDef): DesignStats {
  const weapons = [def.weapon, ...(def.mounts ?? []).map((m) => m.weapon)].filter((w) => w.range > 0 || w.damage > 0);
  const guns = weapons.map(gunStats);
  return { hp: def.hp, armor: def.armor, speed: def.speed, move: def.move, sight: def.sight, guns, dps: guns.reduce((a, g) => a + g.dps, 0), cost: designCost(def) };
}

/*
 * Model and mount keys. A design is drawn from `gd:<hull>:<parts>:<systems>`
 * (render/models/designs.ts), which is also the key of its main weapon's
 * mount; a side weapon lifted off another unit has the mount
 * `gd:<hull>#<slot>:<part>`. A lifted weapon's mount is its source mount
 * (pivot, muzzles, elevation) with the turret moved to the hardpoint, so
 * shots leave the barrels where the drawn turret has them; a mech's gun
 * on a garage turret pitches round that turret's pivot instead, or, fixed
 * to it, fires from where partShapes.ts says the drawing put its muzzles.
 */

/** A design's model key. */
export function designKey(d: Pick<Design, 'hull' | 'weapons' | 'systems'>): string {
  return `gd:${d.hull}:${d.weapons.join('/')}:${d.systems.join('.')}`;
}

/** A design (unnamed) from its model key, or null. */
export function parseDesignKey(key: string): Design | null {
  const m = /^gd:(\w+):([\w./]+):([\w.]*)$/.exec(key);
  if (!m) return null;
  const d: Design = { name: '', hull: m[1] as HullId, weapons: m[2].split('/'), systems: m[3] ? (m[3].split('.') as SystemId[]) : [] };
  return validDesign(d) ? d : null;
}

/** The mount key of a lifted side weapon. */
export function sideKey(hull: string, slot: number, part: string): string {
  return `gd:${hull}#${slot}:${part}`;
}

/** Where a hull's hardpoint `slot` (0 the main turret) is, in model space. */
export function hardpointAt(hull: string, slot: number): V3 {
  if (!isScrapHull(hull)) return unitHull(hull)!.hardpoints[slot].at;
  const h = HULLS[hull];
  return slot === 0 ? h.main : h.sides[slot - 1];
}

/** A scrap gun's mount moved onto a real unit's hardpoint. */
function scrapMount(p: WeaponPart, hull: string, slot: number): Mount | undefined {
  const m = slot === 0 ? kitMount(kitKey({ hull: 'tracks', main: p.look.main, sides: ['mg'] })) : kitMount(sideMountKey('tracks', 0, p.look.side));
  if (m && fitting(p, hull, slot) === 'atop') return shifted(m, hardpointAt(hull, slot), atopOffset(p, hull), walkerStyle(p) === 'side');
  return m ? { ...m, turret: seat(p, hull, slot) } : undefined;
}

/**
 * How high the deck is under hardpoint `slot`: a scrap hull's turrets
 * stand at their hardpoint's height; a real unit's own turret may have sat
 * sunk into its hull or up on a ring, so its deck is where that turret's
 * lowest point was (partShapes.ts HULL_FLOORS).
 */
export function deckAt(hull: string, slot: number): number {
  const at = hardpointAt(hull, slot);
  return isScrapHull(hull) ? at[1] : at[1] + (HULL_FLOORS[hull]?.[slot] ?? 0);
}

/**
 * Where a weapon's turret goes on a hardpoint: with its lowest point (its
 * barrels aside) on the deck. A turret that stood on its unit's shoulders
 * comes down onto it; one that hung down beside a torso, or sat sunk into
 * its own hull, comes up out of the design's. A scrap gun's turret stands
 * on its own floor.
 */
export function seat(p: WeaponPart, hull: string, slot: number): V3 {
  const at = hardpointAt(hull, slot);
  // On the hull's own turret, it's where that turret always was.
  if (fitting(p, hull, slot) !== 'whole') return at;
  const floor = p.lifted ? (PART_SHAPES[p.id]?.box[3] ?? 0) : 0;
  const up = spacerFor(p, hull, slot);
  // Raised, it's nudged a hair aft too, so its faces don't happen to sit flush with a hull piece's at the new height and flicker.
  return [at[0] - (up > 0 ? 0.0043 : 0), deckAt(hull, slot) - floor + up, at[2]];
}

/** Clearance a weapon needs over its hull before it gets a spacer, and the gap a spacer leaves above the hull. */
const SPACER_FROM = 0.1;
const SPACER_GAP = 0.03;
/** Radius bins (render/models/designs.ts PROFILE_BIN, 0.2 wide) round a hardpoint that a weapon has to clear all the way round. */
const SPACER_RING = 2;

/**
 * How tall a spacer a weapon needs under it on a hardpoint: enough that
 * as it turns, and as its barrels pitch up to fire, nothing of it dips
 * into the hull round it (a harpoon gun behind a truck's cab, a rocket
 * rack whose back end swings down). From the weapon's underside and the
 * hull's top at each distance from the hardpoint, both measured from the
 * models (partShapes.ts). A little overlap is let be, so most weapons
 * need none.
 */
export function spacerFor(p: WeaponPart, hull: string, slot: number): number {
  if (fitting(p, hull, slot) !== 'whole') return 0;
  const shape = p.lifted ? PART_SHAPES[p.id] : undefined;
  const tops = HULL_TOPS[hull]?.[slot];
  if (!shape?.under || !tops) return 0;
  const floor = shape.box[3];
  let need = 0;
  // Close round its ring it clears the hull all round; farther out, only the hull ahead of and behind it, where its guns point when it
  // fights straight ahead (a gun on a truck's cab needn't clear the projector behind it, but one in the bed must clear the cab).
  for (let i = 0; i < SPACER_RING && i < shape.under.length; i++) need = Math.max(need, tops[0][i] - (shape.under[i] - floor));
  for (const [top, low] of [[tops[1], shape.fore], [tops[2], shape.aft]] as const) {
    if (!low) continue;
    for (let i = 0; i < low.length && i < top.length; i++) need = Math.max(need, top[i] - (low[i] - floor));
  }
  return need > SPACER_FROM ? Math.round((need + SPACER_GAP) * 100) / 100 : 0;
}

/** The mount a real unit's hull had at hardpoint `slot`: its own gun's. */
function hullMount(hull: string, slot: number): Mount | undefined {
  const u = unitHull(hull);
  const hp = u?.hardpoints[slot];
  if (!u || !hp) return undefined;
  return mountOf(hp.mount === null ? u.unit.model : u.unit.mounts![hp.mount].mount!);
}

/** A lifted part's mount on its own unit. */
function partMount(p: WeaponPart): Mount | undefined {
  const from = partSlot(p);
  if (!from) return undefined;
  const key = from.mount === null ? from.unit.model : from.unit.mounts?.[from.mount]?.mount;
  return key ? mountOf(key) : undefined;
}

/**
 * How a weapon goes on a hardpoint. On a real unit's hull whose gun sat in
 * a real turret (a tank's, partShapes.ts HULL_TURRETS), that turret stays,
 * so the vehicle still looks like itself: its own gun goes back as it was
 * (`own`), and another weapon with barrels that pitch swaps just its
 * barrels in (`barrels`). Everywhere else (scrap hulls, a truck's ring or
 * post, a weapon with no barrels of its own) the weapon brings its whole
 * turret (`whole`).
 */
export function fitting(p: WeaponPart, hull: string, slot: number): 'own' | 'barrels' | 'atop' | 'whole' {
  const hp = unitHull(hull)?.hardpoints[slot];
  if (!hp) return 'whole';
  // A walker's torso is its body: it always stays, and a weapon that can't swap its barrels in stands on top of it.
  const torso = slot === 0 && isWalkerHull(hull);
  if (!p.lifted) return torso ? 'atop' : 'whole';
  if (p.id === `${hull}.${hp.mount === null ? 'main' : `m${hp.mount}`}`) return 'own';
  // (A mech's head lifted whole, the Tin Robot's, comes whole: its eyes alone mean nothing.)
  const fromMech = (UNIT_DEFS[p.source as UnitId] as UnitDef | undefined)?.class === 'mech';
  const swaps = (p.mode === 'barrels' || (p.mode === 'turret' && !fromMech)) && !!partMount(p)?.pivot;
  if (torso) return swaps && hullMount(hull, slot)?.pivot ? 'barrels' : 'atop';
  return swaps && HULL_TURRETS[hull]?.[slot] ? 'barrels' : 'whole';
}

/**
 * How a weapon goes on a walker's torso when it can't swap its barrels in
 * (`fitting` 'atop'): standing on top of it (`top`), turned on its side
 * against its right shoulder whole (`side`, see `rolled`), or its barrels
 * on a little shoulder turret (`pod`, SHOULDER_TURRET; a weapon with no
 * barrels goes on its side).
 */
export const WALKER_MOUNT: 'top' | 'side' | 'pod' = 'side';

export function walkerStyle(p: WeaponPart): 'top' | 'side' | 'pod' {
  if (WALKER_MOUNT !== 'pod') return WALKER_MOUNT;
  const fromMech = (UNIT_DEFS[p.source as UnitId] as UnitDef | undefined)?.class === 'mech';
  return p.lifted && partMount(p)?.pivot && (p.mode === 'barrels' || (p.mode === 'turret' && !fromMech)) ? 'pod' : 'side';
}

/** A scrap gun's rough turret size, where partShapes.ts has none: length, height, width, floor. */
const SCRAP_BOX = [0.8, 0.35, 0.55, 0] as const;

/**
 * Where a weapon stands on a walker's torso (`fitting` 'atop'), from the
 * torso's pivot (partShapes.ts HULL_SEATS: the middle of the top of the
 * torso's main block, its right side and shoulder height, with the
 * walker's own gun taken off): on top, or against the shoulder.
 */
export function atopOffset(p: WeaponPart, hull: string): V3 {
  const s = HULL_SEATS[hull] ?? [0, 0, 0, 0];
  const b = (p.lifted ? PART_SHAPES[p.id]?.box : undefined) ?? SCRAP_BOX;
  // (Nudged a hair, so its faces don't happen to sit flush with the torso's and flicker.)
  if (walkerStyle(p) === 'top') return [s[0] + 0.0037, s[1] - b[3] + 0.0061, s[2] + 0.0043];
  // On its side against the shoulder (rolled, see `rolled`), its floor a little into it so the two are joined, centred at shoulder height.
  return [s[0] + 0.0037, s[3] + 0.0061, s[2] - b[3] - 0.0257];
}

/**
 * A point of a weapon turned on its side against a walker's right
 * shoulder (WALKER_MOUNT 'side'): rolled a quarter turn round its length,
 * so what was its top faces out and its floor against the shoulder. Its
 * barrels aren't rolled, so they still pitch up and down; only the point
 * they pitch round moves.
 */
export const rolled = (v: V3): V3 => [v[0], -v[2], v[1]];

/** Where the little shoulder turret stands against a walker's torso (WALKER_MOUNT 'pod'), from the torso's pivot. */
export function podOffset(hull: string): V3 {
  const s = HULL_SEATS[hull] ?? [0, 0, 0, 0];
  return [s[0] + 0.0037, s[3] - SHOULDER_TURRET.height / 2 + 0.0061, s[2] + SHOULDER_TURRET.width / 2 - 0.0257];
}

/** A mount for a weapon set `by` into a walker's torso: its pivot moved by that much, or its fixed muzzles. */
function shifted(m: Mount, turret: V3, by: V3, roll = false): Mount {
  const add = (u: V3): V3 => {
    const v = roll ? rolled(u) : u;
    return [v[0] + by[0], v[1] + by[1], v[2] + by[2]];
  };
  return m.pivot ? { ...m, turret, pivot: add(m.pivot) } : { ...m, turret, muzzles: m.muzzles.map(add) };
}

/** A lifted weapon's own mount, moved onto a hardpoint. */
function liftedMount(p: WeaponPart, hull: string, slot: number): Mount | undefined {
  const m = partMount(p);
  if (!m) return undefined;
  // It stands on its own: not on the hull, not riding another turret, and free to turn all the way round.
  const { hull: _h, rides: _r, yaw: _y, ...own } = m;
  const how = fitting(p, hull, slot);
  if (how === 'own') return hullMount(hull, slot);
  // Its barrels in the hull's own turret: they pitch round that turret's pivot, the muzzles where they were from their own.
  if (how === 'barrels') return { ...own, turret: hardpointAt(hull, slot), pivot: hullMount(hull, slot)!.pivot ?? [0, 0, 0] };
  if (how === 'atop' && walkerStyle(p) === 'pod') {
    const o = podOffset(hull);
    const pv = SHOULDER_TURRET.pivot;
    return { ...own, turret: hardpointAt(hull, slot), pivot: [o[0] + pv[0], o[1] + pv[1], o[2] + pv[2]] };
  }
  if (how === 'atop') {
    const whole = liftedWhole(p, m, own, [0, 0, 0]);
    return whole && shifted(whole, hardpointAt(hull, slot), atopOffset(p, hull), walkerStyle(p) === 'side');
  }
  return liftedWhole(p, m, own, seat(p, hull, slot));
}

/** A lifted weapon's mount with its own turret (or a garage turret) at `turret`. */
function liftedWhole(p: WeaponPart, m: Mount, own: Omit<Mount, 'turret'>, turret: V3): Mount | undefined {
  if (p.mode === 'turret') return { ...own, turret };
  // A mech's gun on a garage turret: its barrels pitch round that turret's pivot, the muzzles where they were from it.
  if (p.mode === 'barrels') return { ...own, turret, pivot: GARAGE_TURRETS[p.class].pivot };
  // Its guns fixed to the turret, where the drawing put them (measured into partShapes.ts).
  const muzzles = PART_SHAPES[p.id]?.muzzles;
  return muzzles ? { muzzles, turret, ...(m.salvo ? { salvo: m.salvo } : {}) } : undefined;
}

registerMountFamily('gd:', (key) => {
  const side = /^gd:(\w+)#(\d+):([\w.]+)$/.exec(key);
  if (side) {
    const p = weaponPart(side[3]);
    const hull = side[1];
    const slot = +side[2];
    if (!p || !isHull(hull) || slot < 1 || slot >= hardpointsOf(hull)!.length) return undefined;
    return p.lifted ? liftedMount(p, hull, slot) : isScrapHull(hull) ? undefined : scrapMount(p, hull, slot);
  }
  const d = parseDesignKey(key);
  if (!d) return undefined;
  const main = weaponPart(d.weapons[0])!;
  if (main.lifted) return liftedMount(main, d.hull, 0);
  return isScrapHull(d.hull) ? kitMount(kitKey(lookOf(d))) : scrapMount(main, d.hull, 0);
});

/** A name escaped so the line holds no space, comma, plus, star or tilde: it goes into line-ups ("a*4+b,c") and lists. */
const escapeName = (name: string): string => encodeURIComponent(name).replace(/[*~!'()]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

/** A design written as one line (see the header). */
export function encodeDesign(d: Design): string {
  return `g2:${d.hull}:${d.weapons.join('/')}:${d.systems.join('.')}~${escapeName(d.name)}`;
}

function decodeName(text: string, fallback: string): string {
  try {
    return decodeURIComponent(text) || fallback;
  } catch {
    // A mangled name: keep the default.
    return fallback;
  }
}

/** A design from its line, or null if it isn't one, or names a part that's gone or doesn't fit. */
export function decodeDesign(text: string): Design | null {
  const at = text.indexOf('~');
  const head = at < 0 ? text : text.slice(0, at);
  const name = at < 0 ? '' : text.slice(at + 1);
  let d: Design | null = null;
  const g2 = /^g2:(\w+):([\w./]*):([\w.]*)$/.exec(head);
  if (g2) d = { name: '', hull: g2[1], weapons: g2[2] ? g2[2].split('/') : [], systems: g2[3] ? (g2[3].split('.') as SystemId[]) : [] };
  else {
    // A first-draft line: a kit key, its guns the scrap guns.
    const kit = parseKitKey(head);
    if (kit) d = { name: '', hull: kit.hull, weapons: [`kit.${kit.main}`, ...kit.sides.map((s) => `kit.${s}`)], systems: kit.system ? [kit.system] : [] };
  }
  if (!d || !validDesign(d)) return null;
  d.name = decodeName(name, defaultName(d));
  return d;
}

/** The design a new garage starts from. */
export function starterDesign(): Design {
  const d: Design = { name: '', hull: 'tracks', weapons: ['kit.cannon', 'kit.mg'], systems: [] };
  return { ...d, name: defaultName(d) };
}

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
      units[id] = { ...designUnit(d), id };
      return { building: 'factory' as const, entry: { unit: id, weight, count: 1 } };
    });
    return { produce };
  });
}
