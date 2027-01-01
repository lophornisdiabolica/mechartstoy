import { MoveClass } from '../world/moveClasses';
import { assemble, Kit, MAIN_GUNS } from './kits';

/**
 * Unit and weapon definitions. Adding a unit type is a new entry here plus a
 * model registered under its `model` key; no system code changes needed.
 */
export type UnitClass = 'infantry' | 'vehicle' | 'mech' | 'aircraft';

/**
 * Which unit cap a unit counts against (see caps.ts). Each side has a cap per
 * category, so a side can't fill its whole army with one kind of unit.
 * Super units (the Titan) are the rare, war-winning kind: a small cap of their own.
 */
export type UnitCategory = 'infantry' | 'vehicle' | 'air' | 'super';

/**
 * What a unit does in a fight, which sets a few simple habits (see the AI system):
 * - frontline: leads the push and closes with the enemy.
 * - artillery: fires from near its longest range, and backs off from
 *   enemies inside its minimum range.
 * - support: keeps a little behind the nearest frontline ally rather than
 *   charging, and only shoots what comes into range.
 */
export type Role = 'frontline' | 'artillery' | 'support';

/** Which targets a weapon can hit: things on the ground (and water), aircraft, or both. */
export type WeaponTargets = 'ground' | 'air' | 'both';

/** How a projectile travels and looks. */
export type ProjectileKind = 'bullet' | 'shell' | 'missile' | 'artillery' | 'flame' | 'beam' | 'ray' | 'frost' | 'hack' | 'orbital' | 'acid' | 'arrow' | 'stone' | 'seed' | 'vine' | 'scrap' | 'spine' | 'sonic' | 'dart' | 'weld';

export interface WeaponDef {
  name: string;
  range: number;
  /** Targets closer than this can't be hit (e.g. artillery). */
  minRange: number;
  damage: number;
  /** Seconds between shots (or between bursts). */
  cooldown: number;
  /** Shots per trigger pull, fired `burstGap` seconds apart. */
  burst: number;
  burstGap: number;
  projectile: ProjectileKind;
  /** World units per second. */
  speed: number;
  /** Damage radius on impact; 0 means it only hits the unit aimed at. */
  splash: number;
  /** Max miss distance, as a fraction of range at max range. */
  spread: number;
  /** Lobbed shots fly in a parabola. */
  arc: boolean;
  /** Height of the muzzle above the unit's origin. */
  muzzleHeight: number;
  targets: WeaponTargets;
  /** Share of the target's armour this weapon's direct hits ignore (0 to 1; see damageThrough). */
  pierce?: number;
  /** Only ever aims at units, never buildings (a base's defences, there to meet attackers, not to shell the neighbours). */
  unitsOnly?: boolean;
  /**
   * Tempest's arcs (see tempest.ts): after a direct hit the bolt jumps on to
   * the nearest enemy within `reach` of where it is, up to `jumps` times,
   * each jump doing `falloff` of the last one's damage. Over water or wet
   * ground (either end) it jumps as far as `wet`. Never to its own side.
   */
  arcs?: { jumps: number; reach: number; wet: number; falloff: number };
  /**
   * Launches a missile instead of firing a shot (Salvo; see salvo.ts): a unit
   * of this kind, a one-way aircraft that flies at the target and bursts on
   * it, and that anything shooting at aircraft can shoot down.
   */
  launches?: string;
  /**
   * A shock discharge (Tempest's capacitor spider; see tempest.ts): instead
   * of one shot, it strikes every enemy on the ground within the weapon's
   * range at once, at most `most` of them, nearest first; an enemy on water
   * or wet ground is struck out to `wet`.
   */
  discharge?: { wet: number; most: number };
  /** Water: leaves this much wet on the ground where it lands (Tempest's hose; see tempest.ts). */
  soaks?: number;
  /** Verdant's vines (see verdant.ts): lays this much tangle where it lands, ground grown over with vines that drags at enemies. */
  tangle?: number;
  /** Verdant's seed pods (see verdant.ts): a thicket this wide springs up where it lands (a side plants one every so often). */
  plants?: number;
  /**
   * A beam that builds up (Lumen; see beams.ts): held on one target, its
   * damage climbs to `most` times its plain damage over `time` seconds, and
   * it's drawn brighter as it does. A new target or a break starts it over.
   */
  ramps?: { most: number; time: number };
  /** A harpoon (Corsair; see corsair.ts): an enemy vehicle it hits is pinned in place for this many seconds, while the shooter lives. */
  harpoon?: number;
  /** Lodestar's magnet cranes (see lodestar.ts): each throw takes this much of the wreckage in reach, and with none there it can't throw. */
  flings?: number;
  /**
   * A second round for armoured targets: fired instead of this weapon's
   * volley at anything with at least `heavyAt` armour (guard towers' armour-
   * piercing shells against tanks and mechs). It shares this weapon's range.
   */
  heavy?: WeaponDef;
  heavyAt?: number;
  /**
   * A close-quarters weapon (see MeleeDef and systems/melee.ts): it fires no
   * projectile but strikes what it's touching. Its `range` is measured from
   * the striker's edge to the target's, and `projectile` only sets how the
   * blow sounds.
   */
  melee?: MeleeDef;
  /** Times its damage against an energy shield (see shields.ts): Aegis's lances drain domes fast. */
  breaker?: number;
  /**
   * Lays frost where it lands, this much per hit (Rime; see frost.ts):
   * enemies on frosted ground slow right down, and the ground goes white.
   */
  frost?: number;
  /** Times its damage against anything standing on its enemies' frost (Rime's shard guns: frozen things shatter). */
  shatter?: number;
  /**
   * Picks its target from what its side's shatter guns (WeaponDef.shatter)
   * within this radius are shooting at, where the ground under it isn't
   * already deep in frost (Rime's freezer trucks: the slow and the shatter
   * land on the same thing). See systems/targeting.ts.
   */
  assists?: number;
  /**
   * Hacks what it hits (Cipher; see hacking.ts): an enemy vehicle it lands
   * on turns to the shooter's side for this many seconds, stops where it is
   * and fights whatever is near it, its old friends included. Such a weapon
   * only aims at vehicles it can turn.
   */
  hack?: number;
  /**
   * Lays haze where it lands, this much (Veil; see smoke.ts): shots through
   * it go wild, except its own side's.
   */
  smoke?: number;
  /**
   * Smoke only: lobs its canisters onto its own side's frontline units as
   * they close on the enemy, harmless screens this wide (radius) for them to
   * come on through, before shooting at the enemy (see systems/weapons.ts).
   */
  screens?: number;
  /**
   * Calls a strike down from orbit instead of firing a shot (Zenith; see
   * zenith.ts): a warning ring marks where it will land for `delay`
   * seconds, long enough for what's under it to scatter, then a beam comes
   * straight down and bursts with the weapon's damage and splash.
   */
  orbital?: { delay: number };
  /**
   * Fires this many shots at once in a ring all round the shooter, each
   * landing `range` out, instead of one at its target (the Leviathan's spine
   * volley). It still waits for a target in range before it lets go.
   */
  nova?: number;
  /**
   * Fires only on its side's beat (Horologe; see horologe.ts): loaded and in
   * reach, it holds until the beat, so the army's guns go off together. Its
   * cooldown is a whole number of beats.
   */
  beat?: boolean;
  /** A weapon put on a Horologe side's beat: the weapon as it was, for when the unit leaves that side (see horologe.ts keepTime). */
  offBeat?: WeaponDef;
  /**
   * The bearing off the unit's nose this fixed weapon points along, radians
   * counterclockwise (0 ahead, PI behind): with UnitDef.alternates the unit
   * turns its body to bring it to bear (see alternate.ts).
   */
  faces?: number;
  /**
   * On a mount of its own: this weapon steers the unit instead of its main
   * one while the main weapon's target is on foot (`'foot'`: infantry and
   * small walkers, see onFoot in arsenal.ts). Armsmaster's power suits fire
   * their rifles and rockets from range at vehicles, aircraft and buildings,
   * but walk into enemy infantry to finish it with the halberd. `'any'`:
   * whatever the main weapon is after (Breacher's demolition charge walks
   * its troopers in close, shotguns going, even when the charge can't hit
   * the target).
   */
  steers?: 'foot' | 'any';
  /**
   * A shotgun (Breacher; see breacher.ts): each pull fires `count` pellets,
   * each doing `damage`, into a cone `cone` radians either side of the aim.
   * Each pellet hits the nearest enemy covering the angle it flies at.
   */
  pellets?: { count: number; cone: number };
  /**
   * A railgun or coilgun: its slug lands in the instant it's fired, where
   * the shot's line ends (see systems/weapons.ts fire), and is drawn as one
   * bright streak from the muzzle (a 'slug' event; see render/pelletTrails.ts)
   * instead of a shell in flight. Direct fire only.
   */
  tracer?: true;
  /** Only ever aims at buildings (Breacher's demolition charges). */
  buildingsOnly?: boolean;
  /** Never aims at what's on foot (see onFoot in arsenal.ts): rockets kept for vehicles, aircraft and buildings (Armsmaster's rocket pods). */
  notFoot?: boolean;
  /**
   * A sonic hit (Howl; see howl.ts) shoves the vehicles it lands on, and any
   * in its splash, this far away from the shooter (less for big ones, more
   * for small): a shove off a bridge or a shore into deep water drowns.
   */
  shoves?: number;
  /**
   * Infantry it lands on, or catches in its splash, are intimidated for this
   * many seconds (Howl; see moods.ts): they go to ground and fire slower,
   * then get up where they were and can't be cowed again for a while.
   */
  intimidates?: number;
  /**
   * Everything on the ground it lands on, or catches in its splash, is
   * rattled for this many seconds (Howl's subwoofers; see moods.ts): its
   * aim shakes, so its shots scatter wider, soldiers' more than vehicles'.
   */
  rattles?: number;
  /** Only ever aims at what's on foot (Howl's loudspeakers: noise is wasted on a tank). */
  footOnly?: boolean;
  /**
   * A shot for its own side (Serum's darts; see serum.ts): it picks the ally
   * in range with the most health missing instead of an enemy, and its hit
   * mends this much health instead of hurting.
   */
  heals?: number;
  /** With `heals`: the ally it hits is enraged for this many seconds (see moods.ts). */
  enrages?: number;
  /**
   * With `heals`: it patches machines (vehicles, mechs and supers on the
   * ground) instead of flesh and blood (Ironclad's deckhands; see ironclad.ts).
   */
  patches?: boolean;
}

/** A jamming field round a unit or building (Cipher; see hacking.ts). */
export interface JamDef {
  radius: number;
  /** How fast enemy weapons in it reload, as a share of their usual rate. */
  pace: number;
  /** Seconds between its pulses: each one jams what it reaches until the next. */
  every: number;
}

/**
 * An energy dome (Aegis; see shields.ts): a sphere round its emitter
 * that stops direct fire and missiles coming in from outside, soaking them
 * up until it collapses. Shots from inside go out freely, and lobbed shells
 * and flame fall straight through it.
 */
export interface ShieldDef {
  radius: number;
  /** How much it soaks up before it collapses. */
  hp: number;
  /** Hit points it builds back per second, once it's gone `rest` seconds without a hit. */
  regen: number;
  rest: number;
  /** Seconds a collapsed dome takes to come back up (at a third of its strength). */
  downTime: number;
}

/**
 * How a melee weapon lands its blows. The sim side is all physical: a blow
 * lands on what's within reach, a lunge carries the striker in, a knock
 * shoves the struck back, a sweep catches others beside the target. The
 * look (a claw swipe, a ram, a stomp) is the model's, keyed by `style`.
 */
export interface MeleeDef {
  /** How it looks and sounds: a blade or claw swinging across, a lunge or ram straight in, a stomp straight down. */
  style: 'swing' | 'thrust' | 'stomp';
  /**
   * How far it leaps or rams forward to land a blow, on top of its reach:
   * it strikes from that much further out and ends up against its target.
   */
  lunge?: number;
  /** How far a blow shoves the struck away, for one its own size (bigger ones move less, buildings not at all). */
  knock?: number;
  /** Radians either side of straight ahead a blow sweeps across, catching other enemies within reach there too. */
  sweep?: number;
  /** Most others a sweep can catch beside the target. */
  sweepMost?: number;
  /** Speed multiplier while closing on a target it can see but not yet reach: a charge. */
  charge?: number;
}

/**
 * A weapon on a mount of its own, beside a unit's main weapon (see
 * UnitDef.mounts): a tank's roof machine gun, a walker's flak pod, a
 * mech's claw. Each picks its own target and keeps its own cooldown, so a
 * unit can shoot a tank with its cannon while its machine gun works on
 * the infantry round it, or claw what's on it while its guns fire on.
 * Only the main weapon steers the unit: what it chases and where it stands.
 */
export interface WeaponMountDef {
  weapon: WeaponDef;
  /** Its mount's key in MOUNTS (see mounts.ts): where its turret, barrels and muzzles are. Without one, it fires from the unit's middle. */
  mount?: string;
  /** Turns to aim on its own (a turret, the default) rather than only firing where the hull points. */
  turret?: boolean;
  /** How fast it turns, radians per second (the unit's turret's rate by default). */
  turnRate?: number;
}

/**
 * One breakable part of a unit (UnitDef.parts; see parts.ts for how hits
 * reach it). A part is placed (`at`) or `wears` with the hull, or neither
 * (it never takes a hit and never breaks).
 */
export interface PartDef {
  /** Where it sits on the model (x toward the nose, z to the right): placed hits land on the standing part nearest the shooter. */
  at?: [number, number];
  /** Only hits from within this many radians of the way it faces reach it (a shield held in front). */
  arc?: number;
  /** The way it faces, radians from the nose (positive to the left), for `arc`. Default 0, ahead. */
  faces?: number;
  /** Only straight shots reach it: lobbed shells and splash get round it (a shield). */
  direct?: boolean;
  /**
   * Share of a hit on it that it keeps off the hull and takes itself,
   * before armour (a shield). Without it the hull takes the whole hit and
   * the part takes what got through the armour on top (a deck inside it).
   */
  soak?: number;
  /** Its own health: it breaks once that's spent. Without it (and without `wears`) it never breaks. */
  hp?: number;
  /** Breaks as the hull's health falls instead of by being hit: one of these parts for each 1/n of it gone. */
  wears?: boolean;
  /** Broken, it comes back whole once the unit is mended to full and has gone this many seconds without a hit. Without it, gone for good. */
  mends?: number;
}

export interface UnitDef {
  id: string;
  name: string;
  class: UnitClass;
  /** Which unit cap it counts against. */
  category: UnitCategory;
  /**
   * How much of that cap one takes (1 by default): a little mech that counts
   * as half a slot lets a doctrine field twice as many in the same cap, while
   * the cap stays one pool shared by every type in the category.
   */
  capCost?: number;
  /**
   * A small cap of its own instead of a share of its category's: at most
   * this many alive per side (times its strength, see Sides.strength), and
   * none of the category cap taken (Quartermaster's supply trucks).
   */
  fleet?: number;
  /** How it gets around (see moveClasses.ts). */
  move: MoveClass;
  role: Role;
  /**
   * Support units only: how it tags along behind a frontline ally (see
   * systems/ai.ts). `alone`: it picks an ally no other unit of its own kind
   * is already following, so a few of them spread over the army instead of
   * bunching behind the same one. `trail`: how far behind it keeps (default
   * SUPPORT_TRAIL). `follows`: unit kinds it would rather tag along behind,
   * whatever their role (a boarding buggy behind the harpoon trucks).
   * `squad`: it tags along behind a frontline unit of its own squad first
   * (Maelstrom's banner bearers keep with the team they came out with).
   */
  escorts?: { alone?: boolean; trail?: number; follows?: string[]; squad?: boolean };
  /**
   * A weathervane mortar (Maelstrom): its shells take the element of its
   * element team, or else of the nearest banner (see maelstrom.ts).
   */
  vane?: boolean;
  /**
   * In a fight it doesn't stop at range but circles what it's fighting, like
   * an aircraft (Myriad's long broadside creatures; see systems/ai.ts), so
   * the body sweeps round and every segment's guns bear.
   */
  circles?: boolean;
  /**
   * In a fight it pulls up alongside what it's fighting and stops side on,
   * so the guns on every car bear (the Land-train; see systems/ai.ts broadside).
   */
  broadside?: boolean;
  model: string;
  hp: number;
  /**
   * Taken off every hit (see applyDamage): small arms barely scratch heavy
   * armour, while big shells and rockets punch through. A hit always does
   * at least a tenth of its damage.
   */
  armor: number;
  speed: number;
  turnRate: number;
  radius: number;
  sight: number;
  /** Has a turret that aims independently of the hull. */
  turret: boolean;
  turretTurnRate: number;
  weapon: WeaponDef;
  /** More weapons, each on a mount of its own with its own target and cooldown (see WeaponMountDef). */
  mounts?: WeaponMountDef[];
  /** An energy dome it carries over itself and the units round it (Aegis; see ShieldDef). */
  shield?: ShieldDef;
  /** An Overseer drone (see overseer.ts): printed in its side's plating, and what kills it gets studied. */
  plated?: boolean;
  /** An Overseer studier (archivist walkers, the core walker): drones killed this close have their killer's weapon learned (see overseer.ts). */
  studies?: number;
  /** The Overseer's core walker wears the side's memory racks and loses one every sixth of its health (see overseer.ts). */
  racks?: boolean;
  /** Keeps the ground round it frozen (Rime; see frost.ts): this much frost every second within the radius. */
  chill?: { radius: number; rate: number };
  /**
   * Jams the enemy weapons round it (Cipher; see hacking.ts): within the
   * radius they reload at `pace` of their usual rate.
   */
  jam?: JamDef;
  /**
   * A missile (Salvo; see salvo.ts): what it does when it bursts on its
   * target. Shot down, it comes down where it is and bursts at `downed` of
   * that. With `splits`, it breaks into `count` of `unit` (missiles of their
   * own) when it's within `at` of the target, each going for an enemy round it.
   */
  /**
   * Lays mines (Minefield; see minefield.ts): near the front, one every
   * `every` seconds, none within `spacing` of another mine: behind it, or
   * with `ahead`, that far out toward the nearest enemy, on its way in.
   */
  lays?: { every: number; spacing: number; ahead?: number };
  warhead?: { weapon: WeaponDef; downed: number; life: number; splits?: { unit: string; count: number; at: number } };
  /** Rains on the ground under and round it (Tempest's Thunderhead; see tempest.ts): this much wet every second within the radius. */
  rains?: { radius: number; rate: number };
  /**
   * Keeps with its own army (Tempest's Thunderhead; see systems/ai.ts): it
   * goes after a target only while an allied ground unit of the frontline is
   * within this of it, and otherwise flies over the nearest one, so a flier
   * doesn't wander off alone over the enemy base.
   */
  keepsUp?: number;
  /**
   * Changes shape (Pivot; see pivot.ts): it can switch, taking `time`
   * seconds, into the unit type `to`, which has a `modes` pointing back.
   * Health carries across, so both have the same `hp`; armour, speed,
   * weapons and movement class are each mode's own. After a switch it keeps
   * its new shape at least `hold` seconds. `kind` says which of the
   * Commander's rules decides when (commander/modes.ts); `pose` is where this
   * mode sits on the model's fold, 0 or 1, which the page eases between.
   */
  modes?: { to: string; time: number; hold: number; kind: 'siege' | 'jet' | 'legs' | 'stance'; pose: 0 | 1 };
  /**
   * A hovering flier that holds still where it can shoot (Overwatch's sniper
   * drones; see systems/ai.ts), rather than circling what it fights like
   * other aircraft: a steady gun platform, and a steady mark for flak.
   */
  hangs?: boolean;
  /** Flies this high instead of its movement class's altitude (sniper drones sit above the copters). */
  altitude?: number;
  /** Breathes out haze round itself (Veil; see smoke.ts): this much every second within the radius. */
  smokes?: { radius: number; rate: number };
  /**
   * Fades from sight once it has gone `after` seconds without firing (Veil;
   * see smoke.ts): if `still`, only while it isn't moving; if `cover`, only
   * while it's in a forest, by a building or in its own side's haze; if
   * `haze`, in its own side's haze it stays out of sight even as it fires.
   */
  stealth?: { after: number; still?: boolean; cover?: boolean; haze?: boolean };
  /** Seconds a wreck stays on the field (0 = removed immediately). */
  wreckTime: number;
  /** Siege units shell buildings in sight before bothering with units. */
  siege: boolean;
  /**
   * Infantry it carries and drops off near the fight (see systems/carriers.ts):
   * the squad's line-up, and seconds between fresh squads (0 = just the one it
   * set out with). `boarding`: the squad is a boarding crew (UnitDef.boards):
   * the carrier runs it to a vehicle the crew can take and drops it alongside,
   * not at the fight in general, and the crew jumps clear if the carrier is
   * wrecked with them still aboard (see corsair.ts).
   * `home`: an aircraft (Armsmaster's dropship) that, once it has dropped its
   * squad, flies home to rearm (see UnitDef.ammo, which it needs) and is
   * loaded again there, instead of after `every` seconds wherever it is.
   * `dropRange`: drops only once this close (edge to edge) to what it's
   * shooting at, instead of DROP_RANGE (Breacher's van drives right in).
   */
  carries?: { squad: { unit: string; count: number }[]; every: number; boarding?: boolean; home?: boolean; dropRange?: number };
  /** Spots for allies' long-range weapons, like a sensor mast (see BuildingDef.spots). */
  spots?: number;
  /** A builder (see commander/engineers.ts): it isn't part of the army, takes no cap and never joins an attack. */
  builds?: boolean;
  /**
   * Carries enough fuel to blow up when it's destroyed: hurts everything
   * round it, friend or foe, like a fuel depot, and leaves the ground burning (Firestorm).
   */
  explodes?: { damage: number; radius: number };
  /**
   * Flesh and blood, or not: what Serum's darts dose (and, later, what gas can choke). Unset, it
   * follows the class: infantry are organic, vehicles, mechs and aircraft aren't. Set it to say
   * otherwise (Serum's gorilla is an organic mech-class giant; a robot squad would be `false`).
   * Read it through `organic()`.
   */
  organic?: boolean;
  /** A plane: it can't hover, so it never stops (see Mover.cruise), and attacks in runs over its target. */
  fixedWing?: boolean;
  /**
   * Flies like a plane, never hovering (see Mover.cruise): it circles where
   * it's sent, and banks into its turns; but unlike a fixedWing it makes no
   * attack runs, circling what it fights instead (the Thunderhead).
   */
  cruises?: boolean;
  /**
   * Shot down, it glides on a long way before it hits the ground, like a
   * stricken plane: forward at this speed, sinking slowly (see
   * systems/death.ts), for an aircraft that flies like a helicopter but is
   * built as a plane (Tempest's Thunderhead).
   */
  glides?: number;
  /** Trigger pulls before it flies home to rearm (see the Ammo component). */
  ammo?: number;
  /**
   * Ground ammunition (see magazines.ts): trigger pulls of its main gun it
   * carries. Above half it fires `fed` times as often; under a quarter it
   * fires slower; nearly dry, it drops back to whatever resupplies its side
   * (UnitDef/BuildingDef.resupplies, else its base) and comes back full.
   */
  magazine?: { rounds: number; fed: number };
  /**
   * A boarding crew (Corsair; see corsair.ts): it runs at enemy vehicles that
   * are pinned or badly hurt, climbs in and fights the crew for it. A full
   * crew takes a wreck in `time` seconds and a fresh vehicle in three times
   * that; the defenders throw a boarder out about every 3 s at `below` of
   * the vehicle's most health, more often above it, so one crew wins at
   * about `below` or under and a fresh vehicle takes two.
   */
  boards?: { time: number; below: number };
  /**
   * A segmented unit (see segments.ts): it trails a line of other units that
   * follow its path, `spacing` apart. `cars` are their unit ids, front to
   * back, repeated to make `count` (default: one of each). With `shed`, a hit
   * on the front takes the last segment off instead while there is one, so
   * the unit gets shorter rather than dying (Myriad); without it the
   * segments stop where they are once the front is gone (a train's cars).
   * The segments count nothing against the cap (give them capCost 0): the
   * front's cost is the whole unit's. With `track`, each one keeps to the
   * very path the front took (a train's cars on its rails); without it they
   * hang one behind another like a creature's body.
   */
  chain?: { cars: string[]; count?: number; spacing: number; shed?: boolean; bridges?: boolean; track?: boolean; perish?: boolean; road?: boolean };
  /**
   * Death throes (a Myriad tech, `DEATH_THROES` in myriad.ts): as it dies it lets go one
   * last shot, this weapon's, at the nearest enemy in its range. A shot of its
   * own, so it can be tuned apart from the segment's gun; like any splash it
   * never hurts the shooter's side.
   */
  throes?: WeaponDef;
  /**
   * Runs only on its side's laid track (Railhead; see railhead.ts): it's put
   * on the line at the rail yard, driven along it to the railhead, and has no
   * AI of its own.
   */
  rides?: boolean;
  /** Lets off a squad (`count` of `unit`) every `every` seconds while its train stands at the railhead (Railhead's troop car; see railhead.ts), or when its cable car reaches the front (Tether; `every` is then how long it takes aboard a new squad at the works). */
  drops?: { unit: string; count: number; every: number };
  /**
   * Rides Tether's cables (see tether.ts), hanging `hang` below them: it's
   * put on the web where it's made and has no AI of its own. It goes only
   * where cables go, and over whatever is under them. 'gun': a gondola that
   * runs out to where the enemy is near the web and fights; 'car': a cable
   * car that runs its squad (`drops`) out to just short of the fighting and
   * lets it down, then goes back to the works for another.
   */
  cable?: { kind: 'gun' | 'car'; hang: number };
  /** Plants pylons for Tether's web (see tether.ts): it drives out to a spot past the web's end and becomes a pylon there. Put out by the works, no AI. */
  mast?: boolean;
  /** Tether's barrage balloon (see tether.ts): it's moored over a pylon near the front, and an enemy aircraft flying into its mooring cable takes `snag` damage. No AI. */
  balloon?: { snag: number };
  /** A node of Tether's web that walks (the Skyhook; see tether.ts): cables run from it to the nearest pylon, `top` over its feet. */
  pylon?: number;
  /** Reels in what its harpoon holds (see tether.ts and WeaponDef.harpoon), this fast, world units a second, till it's this close. */
  winch?: { speed: number; near: number };
  /**
   * A salvage truck (Patchwork; see salvage.ts): it hooks onto vehicle hulks
   * lying on the field (anyone's) and tows them back to its side's junkyard,
   * at `tow` of its speed, where they're welded back into fighting vehicles.
   */
  salvages?: { tow: number };
  /**
   * Eats hulks (Patchwork's Chimera; see salvage.ts): walking within `reach`
   * of a vehicle hulk, it tears it apart and welds the plates onto itself,
   * mending `heal` health.
   */
  scavenges?: { reach: number; heal: number };
  /** Put together from parts (see kits.ts): what it's made of. Set by `assemble`, which also sets the model, guns and moves to match. */
  kit?: Kit;
  /**
   * Hands out ammunition (see magazines.ts): its side's units with a
   * magazine within `radius` get `rate` rounds a second. With a `load`, it
   * carries only that many rounds, and drives back to a dump (or its base)
   * to load up again once they're handed out (Quartermaster's supply trucks).
   */
  resupplies?: { radius: number; rate: number; load?: number };
  /**
   * Point defence (see pointDefence.ts): it shoots down enemy lobbed shells
   * and missiles passing within `range`, one every `reload` seconds, with a
   * flick of light. It doesn't use its weapon for it, so it fights as usual.
   */
  pointDefence?: { range: number; reload: number };
  /**
   * Below this share of its health it breaks off from its squad and drives
   * straight at the nearest enemy, to take some of them with it when it goes up.
   */
  desperate?: number;
  /** A Hive fabricator: it chews wreckage round it into more units (see hive.ts). */
  eats?: EatsDef;
  /** A Nomad crawler (see nomad.ts): it sets up as this building, taking `time` seconds to unfold or pack up. */
  deploys?: { into: string; time: number };
  /**
   * Bulwark's Keep (see bulwark.ts): a unit of the army that, once an enemy
   * comes within `near`, unfolds where it stands into this building over
   * `time` seconds and stays there for good. Set down, it frees its super
   * slot, so the mech bay builds the next one; a side has at most `most`
   * standing, each at least `apart` from the others, and a Keep that can't
   * set down fights on with the army.
   */
  settles?: { into: string; time: number; near: number; most: number; apart: number };
  /**
   * Parts of it that can be knocked out on their own (see parts.ts): a
   * shield held up in front, factory decks, memory racks. Kept in this
   * order, so a doctrine can index its own state by part.
   */
  parts?: PartDef[];
  /**
   * A clockwork toy (Tin Soldiers; see windup.ts): after `run` seconds of
   * marching and shooting it stops to wind itself up for `rewind` seconds,
   * and a hit taking `topple` of its health in one go can tip it over.
   */
  windUp?: { run: number; rewind: number; topple?: number };
  /** A Mirage hologram (see mirage.ts): its shots do no harm, and it fizzles out after about `lasts` seconds. */
  decoy?: { lasts: number };
  /** A Mirage projector (see mirage.ts): every `every` seconds it throws up `count` holograms, taking turns through `units`. */
  projects?: ProjectsDef;
  /** A Lodestar crane (see lodestar.ts): every this many seconds it drags the wrecks in reach into a scrap wall ahead of itself. */
  walls?: number;
  /**
   * Leviathan (see leviathan.ts): it eats the wrecks within `radius` (times
   * its size) at `rate` a second, growing `perWreck` in size for each
   * tank-sized wreck, from `from` up to `most` times its model's size, but
   * never more than `perMinute` a minute since it hatched, plus a head start
   * for the battle before that.
   */
  grows?: { radius: number; rate: number; perWreck: number; from: number; most: number; perMinute: number };
  /**
   * Knows when to break off (see retreat.ts): below `below` of its health it
   * falls back to its base, fighting only what gets in its way, and mends
   * there at `mends` of its full health a second until it's back to `until`.
   */
  retreats?: RetreatDef;
  /**
   * Its weapons with a `faces` bearing point different ways, and it brings
   * them to bear in turn (see alternate.ts): it stops and swings round, at
   * `turnRate` radians a second, to face its target with whichever is ready.
   */
  alternates?: { turnRate: number };
  /**
   * Factory decks along its hull (the Ironclad Sovereign; see ironclad.ts):
   * `count` decks that build one unit every `every` seconds while they
   * stand, choosing from `dies` the one that answers the enemy round it
   * best, and taking `retool` seconds to swap dies. Deck i is its unit's
   * breakable part i (UnitDef.parts), which says where it is, how much it
   * takes and when it's knocked out.
   */
  decks?: DecksDef;
  /** Its side's aircraft rearm on it, like an airpad, wherever it is (the Ironclad Sovereign; see rearm in systems/ai.ts). */
  rearms?: boolean;
  /** Leads the allies round it (see auras.ts): they fight better while they're within its radius. */
  aura?: AuraDef;
}

/** The four elements a unit can fight in, from what it fires (see auras.ts elementOf). */
export type Element = 'fire' | 'frost' | 'vine' | 'storm';

/**
 * An aura a unit carries (see auras.ts): every ally within `radius` that it
 * leads gets these multipliers. Auras don't stack: a unit in several takes
 * the best of each. `damage` and `range` multiply its weapons' damage and
 * reach, `pace` how fast they reload, and `guard` the share of each hit it
 * takes (0.85 takes 15% less). `element` leads only units that fight in that
 * element ('any': every unit with one); left out, it leads every ally.
 * `color` is its ring's and its mark's.
 */
export interface AuraDef {
  radius: number;
  damage?: number;
  range?: number;
  pace?: number;
  guard?: number;
  element?: Element | 'any';
  color: number;
}

/** A super's factory decks (see UnitDef.decks). */
export interface DecksDef {
  count: number;
  every: number;
  retool: number;
  /** What a deck can stamp out: against armour, against aircraft, against infantry. */
  dies: { armour: string; air: string; foot: string };
  /** Where along the hull each deck is, in model space (x, toward the nose). */
  at: number[];
  /** How far out from the middle its doors are, either side. */
  doors: number;
}

/** When a unit falls back to mend, and how fast it mends at home (see UnitDef.retreats). */
export interface RetreatDef {
  below: number;
  until: number;
  mends: number;
}

/** What a Mirage projector throws up (see mirage.ts). */
export interface ProjectsDef {
  units: string[];
  count: number;
  every: number;
}

/** What a fabricator eats and makes (see hive.ts). */
export interface EatsDef {
  /** How far round itself it chews. */
  radius: number;
  /** Salvage it chews a second, in tank-sized wrecks. */
  rate: number;
  /** What it turns it into, taking turns: each batch costs `cost` of salvage. */
  makes: { unit: string; count: number; cost: number }[];
}

/** A weapon with the usual defaults filled in, for the units below that only change a few things. */
function weapon(w: Partial<WeaponDef> & Pick<WeaponDef, 'name' | 'range' | 'damage' | 'cooldown' | 'projectile'>): WeaponDef {
  return { minRange: 0, burst: 1, burstGap: 0.1, speed: 40, splash: 0, spread: 0.06, arc: false, muzzleHeight: 1, targets: 'ground', ...w };
}

/** Myriad's death throes (a tech, not the core doctrine; see myriad.ts): a segment's last shell, and a Worm King segment's. */
export const THROES_SHELL = weapon({ name: 'Death throes', range: 12, damage: 14, cooldown: 1, projectile: 'shell', speed: 18, splash: 1.1, spread: 0.12, arc: true, muzzleHeight: 0.5 });
export const THROES_GREAT_SHELL = weapon({ name: 'Death throes', range: 14, damage: 30, cooldown: 1, projectile: 'shell', speed: 18, splash: 1.6, spread: 0.12, arc: true, muzzleHeight: 0.8 });

/** A flamethrower: short, a burst of gouts that lick round corners, and splash. Never aircraft. */
function flamer(name: string, range: number, damage: number, burst: number, splash: number, muzzleHeight: number, cooldown = 1.6): WeaponDef {
  return weapon({ name, range, damage, cooldown, burst, burstGap: 0.08, projectile: 'flame', speed: 16, splash, spread: 0.1, muzzleHeight });
}

/**
 * A weathervane mortar's shells in each element (see maelstrom.ts): fire leaves burning ground, frost a white
 * patch, vine a patch of tangle, storm soaks the ground and arcs on from what it hits.
 */
export const vaneShells: Record<Element, WeaponDef> = {
  fire: weapon({ name: 'Fire shell', range: 20, minRange: 6, damage: 11, cooldown: 4.2, projectile: 'flame', speed: 16, splash: 2.2, spread: 0.09, arc: true, muzzleHeight: 1.2 }),
  frost: weapon({ name: 'Frost shell', range: 20, minRange: 6, damage: 11, cooldown: 4.2, projectile: 'frost', speed: 16, splash: 2.6, spread: 0.09, arc: true, muzzleHeight: 1.2, frost: 5 }),
  vine: weapon({ name: 'Vine shell', range: 20, minRange: 6, damage: 13, cooldown: 4.2, projectile: 'seed', speed: 16, splash: 2, spread: 0.09, arc: true, muzzleHeight: 1.2, tangle: 5 }),
  storm: weapon({ name: 'Storm shell', range: 20, minRange: 6, damage: 13, cooldown: 4.2, projectile: 'shell', speed: 16, splash: 2, spread: 0.09, arc: true, muzzleHeight: 1.2, soaks: 2, arcs: { jumps: 2, reach: 4, wet: 8, falloff: 0.7 } }),
};

const rifle: WeaponDef = {
  name: 'Rifle',
  range: 9,
  minRange: 0,
  damage: 4,
  cooldown: 1.4,
  burst: 3,
  burstGap: 0.12,
  projectile: 'bullet',
  speed: 60,
  splash: 0,
  spread: 0.08,
  arc: false,
  muzzleHeight: 0.4,
  targets: 'ground',
};

/** An AT trooper's rocket launcher (and a shade's). */
const rocketLauncher: WeaponDef = {
  // Slow, heavy rockets: they get through a tank's armour, but not much of a Titan's.
  name: 'Rocket launcher',
  range: 11,
  minRange: 0,
  damage: 40,
  cooldown: 4.5,
  burst: 1,
  burstGap: 0,
  projectile: 'missile',
  speed: 24,
  splash: 0.5,
  spread: 0.06,
  arc: false,
  muzzleHeight: 0.45,
  // Missiles are everyone's answer to aircraft (see the notes on air in the README).
  targets: 'both',
};

/** Each element's colour, for its banner bearers' rings and marks. */
const BANNER_COLOUR: Record<Element, number> = { fire: 0xff7a3a, frost: 0xbfe8ff, vine: 0x9ad860, storm: 0x6aa8ff };

/** A Maelstrom banner bearer of one element (see UNIT_DEFS and maelstrom.ts): it leads its element's units round it (auras.ts). */
function bannerBearer(id: string, name: string, element: Element): UnitDef {
  return {
    id,
    name,
    class: 'mech',
    category: 'vehicle',
    capCost: 0.5,
    move: 'walker',
    role: 'support',
    escorts: { squad: true, trail: 2.5 },
    model: id,
    hp: 150,
    armor: 3,
    speed: 2.6,
    turnRate: 2.4,
    radius: 0.95,
    sight: 16,
    turret: true,
    turretTurnRate: 3,
    weapon: weapon({ name: 'Light machine gun', range: 11, damage: 5, cooldown: 1.2, burst: 3, burstGap: 0.12, projectile: 'bullet', speed: 60, spread: 0.07, muzzleHeight: 1 }),
    aura: { radius: 10, pace: 1.2, element, color: BANNER_COLOUR[element] },
    wreckTime: 14,
    siege: false,
  };
}

export const UNIT_DEFS = {
  trooper: {
    id: 'trooper',
    name: 'Trooper',
    class: 'infantry',
    category: 'infantry',
    move: 'foot',
    role: 'frontline',
    model: 'trooper',
    hp: 20,
    armor: 0,
    speed: 1.6,
    turnRate: 6,
    radius: 0.3,
    sight: 14,
    turret: false,
    turretTurnRate: 6,
    weapon: rifle,
    wreckTime: 0,
    siege: false,
  },
  atTrooper: {
    id: 'atTrooper',
    name: 'AT Trooper',
    class: 'infantry',
    category: 'infantry',
    move: 'foot',
    role: 'frontline',
    model: 'atTrooper',
    hp: 20,
    armor: 0,
    speed: 1.6,
    turnRate: 6,
    radius: 0.3,
    sight: 14,
    turret: false,
    turretTurnRate: 6,
    weapon: rocketLauncher,
    wreckTime: 0,
    siege: false,
  },
  strider: {
    id: 'strider',
    name: 'Strider',
    class: 'mech',
    category: 'vehicle',
    move: 'walker',
    role: 'frontline',
    model: 'strider',
    hp: 90,
    armor: 2,
    speed: 3.6,
    turnRate: 3,
    radius: 0.8,
    sight: 18,
    turret: true,
    turretTurnRate: 4,
    weapon: {
      name: 'Autocannon',
      range: 12,
      minRange: 0,
      damage: 10,
      cooldown: 1.1,
      burst: 3,
      burstGap: 0.1,
      projectile: 'bullet',
      speed: 55,
      splash: 0.6,
      spread: 0.07,
      arc: false,
      muzzleHeight: 1.6,
      targets: 'both',
    },
    wreckTime: 18,
    siege: false,
  },
  tank: {
    id: 'tank',
    name: 'Battle Tank',
    class: 'vehicle',
    category: 'vehicle',
    move: 'tracked',
    role: 'frontline',
    model: 'tank',
    hp: 220,
    armor: 6,
    speed: 2.6,
    turnRate: 1.6,
    radius: 1.1,
    sight: 18,
    turret: true,
    turretTurnRate: 1.8,
    weapon: {
      name: 'Cannon',
      range: 15,
      minRange: 0,
      damage: 45,
      cooldown: 3,
      burst: 1,
      burstGap: 0,
      projectile: 'shell',
      speed: 32,
      splash: 1.4,
      spread: 0.05,
      arc: false,
      muzzleHeight: 1.0,
      targets: 'ground',
    },
    wreckTime: 25,
    siege: false,
  },
  titan: {
    id: 'titan',
    name: 'Titan',
    class: 'mech',
    category: 'super',
    move: 'walker',
    role: 'frontline',
    model: 'titan',
    hp: 520,
    armor: 25,
    speed: 1.6,
    turnRate: 1,
    radius: 1.6,
    sight: 22,
    turret: true,
    turretTurnRate: 1.2,
    weapon: {
      name: 'Missile pods',
      range: 20,
      minRange: 3,
      damage: 22,
      cooldown: 4.5,
      burst: 6,
      burstGap: 0.18,
      projectile: 'missile',
      speed: 18,
      splash: 2,
      spread: 0.12,
      arc: true,
      muzzleHeight: 3.6,
      targets: 'both',
    },
    wreckTime: 35,
    siege: true,
  },
  howitzer: {
    id: 'howitzer',
    name: 'Howitzer',
    class: 'vehicle',
    category: 'vehicle',
    move: 'tracked',
    role: 'artillery',
    model: 'howitzer',
    hp: 132,
    armor: 3,
    speed: 1.8,
    turnRate: 1.2,
    radius: 1.1,
    // Its own crew sees less far than it shoots: a sensor mast or Fortress Walker spots the rest.
    sight: 24,
    turret: true,
    turretTurnRate: 0.9,
    weapon: {
      name: 'Howitzer',
      range: 30,
      minRange: 8,
      damage: 48,
      cooldown: 6,
      burst: 1,
      burstGap: 0,
      projectile: 'artillery',
      speed: 16,
      splash: 3.2,
      spread: 0.1,
      arc: true,
      muzzleHeight: 1.2,
      targets: 'ground',
    },
    wreckTime: 25,
    siege: true,
  },
  // Armour doctrine.
  lancer: {
    id: 'lancer',
    name: 'Lancer Heavy Tank',
    class: 'vehicle',
    category: 'vehicle',
    move: 'tracked',
    role: 'frontline',
    model: 'lancer',
    hp: 385,
    armor: 8,
    speed: 2.0,
    turnRate: 1.3,
    radius: 1.25,
    sight: 19,
    turret: true,
    turretTurnRate: 1.5,
    weapon: {
      name: 'Heavy cannon',
      range: 17,
      minRange: 0,
      damage: 70,
      cooldown: 3.6,
      burst: 1,
      burstGap: 0,
      projectile: 'shell',
      speed: 36,
      splash: 1.6,
      spread: 0.04,
      arc: false,
      muzzleHeight: 1.15,
      targets: 'ground',
    },
    wreckTime: 25,
    siege: false,
  },
  // Raiders doctrine: fast trucks.
  mgTruck: {
    id: 'mgTruck',
    name: 'MG Truck',
    class: 'vehicle',
    category: 'vehicle',
    move: 'wheeled',
    role: 'frontline',
    model: 'mgTruck',
    hp: 130,
    armor: 2,
    speed: 4.4,
    turnRate: 3,
    radius: 0.8,
    sight: 16,
    turret: true,
    turretTurnRate: 5,
    weapon: {
      name: 'Heavy machine gun',
      range: 11,
      minRange: 0,
      damage: 7,
      cooldown: 1.2,
      burst: 6,
      burstGap: 0.08,
      projectile: 'bullet',
      speed: 60,
      splash: 0,
      spread: 0.07,
      arc: false,
      muzzleHeight: 1.1,
      // Truck-bed guns swing up at aircraft too.
      targets: 'both',
    },
    wreckTime: 15,
    siege: false,
  },
  buggy: {
    id: 'buggy',
    name: 'Scout Buggy',
    class: 'vehicle',
    category: 'vehicle',
    move: 'wheeled',
    role: 'frontline',
    model: 'buggy',
    hp: 60,
    armor: 1,
    speed: 5.6,
    turnRate: 3.5,
    radius: 0.6,
    sight: 20,
    turret: true,
    turretTurnRate: 6,
    // One heavy recoilless round rather than a machine gun: it hits and runs, and it dents armour and buildings.
    weapon: weapon({ name: 'Recoilless rifle', range: 11, damage: 26, cooldown: 3.4, projectile: 'shell', speed: 45, splash: 0.4, spread: 0.05, muzzleHeight: 0.8, pierce: 0.3, targets: 'ground' }),
    wreckTime: 12,
    siege: false,
  },
  // Zenith: a light buggy with a machine gun that rides down in a drop pod with a squad (DoctrineDef.podRider).
  dropBuggy: {
    id: 'dropBuggy',
    name: 'Drop Buggy',
    class: 'vehicle',
    category: 'vehicle',
    capCost: 0.5,
    move: 'wheeled',
    role: 'frontline',
    model: 'buggy',
    hp: 70,
    armor: 1,
    speed: 5.2,
    turnRate: 3.5,
    radius: 0.6,
    sight: 20,
    turret: true,
    turretTurnRate: 6,
    weapon: weapon({ name: 'Light machine gun', range: 10, damage: 5, cooldown: 1, burst: 4, burstGap: 0.08, projectile: 'bullet', speed: 60, spread: 0.08, muzzleHeight: 0.8 }),
    wreckTime: 12,
    siege: false,
  },
  rocketTruck: {
    id: 'rocketTruck',
    name: 'Rocket Truck',
    class: 'vehicle',
    category: 'vehicle',
    move: 'wheeled',
    role: 'artillery',
    model: 'rocketTruck',
    hp: 100,
    armor: 2,
    speed: 3.4,
    turnRate: 2,
    radius: 0.9,
    sight: 21,
    turret: true,
    turretTurnRate: 2,
    weapon: {
      // A ripple of heavy rockets: the Raiders' answer to buildings and super units.
      name: 'Rocket rack',
      range: 19,
      minRange: 5,
      damage: 42,
      cooldown: 8,
      burst: 4,
      burstGap: 0.15,
      projectile: 'missile',
      speed: 20,
      splash: 1.4,
      spread: 0.1,
      arc: true,
      muzzleHeight: 1.2,
      targets: 'ground',
    },
    wreckTime: 15,
    siege: true,
  },
  // Raiders' super: a Railhead train they stole and put on truck axles. Three cars and no locomotive, each its own unit
  // with its own gun and health (segments.ts): a flatbed lead car with twin machine guns and a ram, then two rocket cars.
  // Lose the lead car and the train is lost: the cars behind go with it (chain.perish). Off the rails, its couplings bend only so
  // far (chain.road), so it never folds into itself round an obstacle.
  landTrain: {
    id: 'landTrain',
    name: 'Land-train',
    class: 'vehicle',
    category: 'super',
    move: 'tracked',
    role: 'frontline',
    model: 'landTrain',
    hp: 340,
    armor: 14,
    speed: 2.4,
    turnRate: 1.4,
    radius: 1.6,
    sight: 20,
    turret: true,
    turretTurnRate: 4,
    weapon: weapon({ name: 'Twin machine guns', range: 12, damage: 8, cooldown: 1.1, burst: 8, burstGap: 0.07, projectile: 'bullet', speed: 60, spread: 0.07, muzzleHeight: 1.9, targets: 'both' }),
    chain: { cars: ['landTrainRocketCar', 'landTrainTailCar'], spacing: 3.6, track: true, road: true, perish: true },
    broadside: true,
    wreckTime: 30,
    siege: true,
  },
  landTrainRocketCar: {
    id: 'landTrainRocketCar',
    name: 'Land-train Rocket Car',
    class: 'vehicle',
    category: 'vehicle',
    move: 'tracked',
    role: 'frontline',
    model: 'landTrainRocketCar',
    hp: 280,
    armor: 14,
    speed: 2.4,
    turnRate: 1.4,
    radius: 1.6,
    sight: 18,
    turret: true,
    turretTurnRate: 1.6,
    weapon: weapon({ name: 'Rocket rack', range: 17, minRange: 4, damage: 24, cooldown: 6.2, burst: 4, burstGap: 0.18, projectile: 'missile', speed: 24, splash: 1.4, spread: 0.08, arc: true, muzzleHeight: 2.2, targets: 'ground' }),
    capCost: 0,
    wreckTime: 20,
    siege: false,
  },
  landTrainTailCar: {
    id: 'landTrainTailCar',
    name: 'Land-train Rocket Car',
    class: 'vehicle',
    category: 'vehicle',
    move: 'tracked',
    role: 'frontline',
    model: 'landTrainTailCar',
    hp: 280,
    armor: 14,
    speed: 2.4,
    turnRate: 1.4,
    radius: 1.6,
    sight: 18,
    turret: true,
    turretTurnRate: 1.6,
    weapon: weapon({ name: 'Rocket rack', range: 17, minRange: 4, damage: 24, cooldown: 6.2, burst: 4, burstGap: 0.18, projectile: 'missile', speed: 24, splash: 1.4, spread: 0.08, arc: true, muzzleHeight: 2.2, targets: 'ground' }),
    capCost: 0,
    wreckTime: 20,
    siege: false,
  },
  // Nobody's doctrine: the rail line trait's train (see rail.ts), put on the line for whoever holds a station.
  armouredTrain: {
    id: 'armouredTrain',
    name: 'Armoured Train',
    class: 'vehicle',
    category: 'vehicle',
    move: 'tracked',
    role: 'frontline',
    model: 'armouredTrain',
    hp: 1300,
    armor: 16,
    speed: 3.4,
    turnRate: 3,
    radius: 1.6,
    sight: 24,
    turret: true,
    turretTurnRate: 1.6,
    weapon: {
      name: 'Rail gun battery',
      range: 22,
      minRange: 0,
      damage: 30,
      cooldown: 3,
      burst: 2,
      burstGap: 0.3,
      projectile: 'shell',
      speed: 50,
      splash: 1.4,
      spread: 0.05,
      arc: false,
      muzzleHeight: 1.6,
      targets: 'ground',
    },
    wreckTime: 35,
    siege: false,
  },
  // Legion doctrine: infantry masses.
  mortar: {
    id: 'mortar',
    name: 'Mortar Team',
    class: 'infantry',
    category: 'infantry',
    move: 'foot',
    role: 'artillery',
    model: 'mortar',
    hp: 20,
    armor: 0,
    speed: 1.4,
    turnRate: 6,
    radius: 0.3,
    sight: 22,
    turret: false,
    turretTurnRate: 6,
    weapon: {
      name: 'Mortar',
      range: 20,
      minRange: 6,
      damage: 20,
      cooldown: 5,
      burst: 1,
      burstGap: 0,
      projectile: 'artillery',
      speed: 14,
      splash: 2,
      spread: 0.1,
      arc: true,
      muzzleHeight: 0.4,
      targets: 'ground',
    },
    wreckTime: 0,
    siege: false,
  },
  lightTank: {
    id: 'lightTank',
    name: 'Light Tank',
    class: 'vehicle',
    category: 'vehicle',
    move: 'tracked',
    role: 'frontline',
    model: 'lightTank',
    hp: 190,
    armor: 5,
    speed: 3,
    turnRate: 1.9,
    radius: 1,
    sight: 18,
    turret: true,
    turretTurnRate: 2.2,
    weapon: {
      name: 'Cannon',
      range: 14,
      minRange: 0,
      damage: 36,
      cooldown: 2.6,
      burst: 1,
      burstGap: 0,
      projectile: 'shell',
      speed: 32,
      splash: 1.2,
      spread: 0.05,
      arc: false,
      muzzleHeight: 0.9,
      targets: 'ground',
    },
    wreckTime: 22,
    siege: false,
  },
  carrier: {
    id: 'carrier',
    name: 'Squad Carrier',
    class: 'vehicle',
    category: 'vehicle',
    move: 'tracked',
    role: 'frontline',
    model: 'carrier',
    hp: 200,
    armor: 6,
    speed: 3.2,
    turnRate: 1.8,
    radius: 1.1,
    sight: 18,
    turret: true,
    turretTurnRate: 3,
    weapon: {
      name: 'Light autocannon',
      range: 11,
      minRange: 0,
      damage: 6,
      cooldown: 1,
      burst: 3,
      burstGap: 0.1,
      projectile: 'bullet',
      speed: 55,
      splash: 0.3,
      spread: 0.07,
      arc: false,
      muzzleHeight: 1.2,
      targets: 'ground',
    },
    wreckTime: 22,
    siege: false,
    carries: { squad: [{ unit: 'trooper', count: 4 }, { unit: 'atTrooper', count: 1 }], every: 60 },
  },
  siegeCrawler: {
    id: 'siegeCrawler',
    name: 'Siege Crawler',
    class: 'vehicle',
    category: 'super',
    move: 'tracked',
    role: 'frontline',
    model: 'siegeCrawler',
    hp: 1000,
    armor: 20,
    speed: 1.2,
    turnRate: 0.8,
    radius: 1.9,
    sight: 25,
    turret: true,
    turretTurnRate: 1,
    weapon: {
      name: 'Siege mortars',
      range: 24,
      minRange: 6,
      damage: 62,
      cooldown: 5,
      burst: 2,
      burstGap: 0.4,
      projectile: 'artillery',
      speed: 16,
      splash: 2.7,
      spread: 0.1,
      arc: true,
      muzzleHeight: 2.6,
      targets: 'ground',
    },
    wreckTime: 35,
    siege: true,
    carries: { squad: [{ unit: 'trooper', count: 4 }, { unit: 'atTrooper', count: 1 }], every: 40 },
  },
  // Armour's anti-air: flak that also scatters over infantry without blanketing a squad.
  flakTank: {
    id: 'flakTank',
    name: 'Flak Tank',
    class: 'vehicle',
    category: 'vehicle',
    move: 'tracked',
    role: 'frontline',
    model: 'flakTank',
    hp: 150,
    armor: 5,
    speed: 2.6,
    turnRate: 1.6,
    radius: 1,
    sight: 18,
    turret: true,
    turretTurnRate: 2.6,
    weapon: {
      name: 'Twin flak cannon',
      range: 15,
      minRange: 0,
      damage: 10,
      cooldown: 2.4,
      burst: 4,
      burstGap: 0.15,
      projectile: 'shell',
      speed: 40,
      splash: 1.3,
      spread: 0.12,
      arc: false,
      muzzleHeight: 1.3,
      targets: 'both',
    },
    wreckTime: 20,
    siege: false,
  },
  // Every doctrine's light aircraft.
  scout: {
    id: 'scout',
    name: 'Scout Copter',
    class: 'aircraft',
    category: 'air',
    move: 'air',
    role: 'frontline',
    model: 'scout',
    hp: 90,
    armor: 1,
    speed: 5.5,
    turnRate: 2.6,
    radius: 0.8,
    sight: 18,
    turret: true,
    turretTurnRate: 4,
    weapon: {
      name: 'Chin gun',
      range: 9,
      minRange: 0,
      damage: 4,
      cooldown: 1.2,
      burst: 5,
      burstGap: 0.09,
      projectile: 'bullet',
      speed: 60,
      splash: 0,
      spread: 0.08,
      arc: false,
      muzzleHeight: 0.4,
      targets: 'both',
    },
    wreckTime: 8,
    siege: false,
  },
  // Skyline doctrine: aircraft.
  gunship: {
    id: 'gunship',
    name: 'Gunship',
    class: 'aircraft',
    category: 'air',
    move: 'air',
    role: 'frontline',
    model: 'gunship',
    hp: 190,
    armor: 3,
    speed: 4,
    turnRate: 1.8,
    radius: 1.1,
    sight: 20,
    turret: true,
    turretTurnRate: 2.6,
    weapon: {
      name: 'Rocket pods',
      range: 14,
      minRange: 0,
      damage: 20,
      cooldown: 4,
      burst: 4,
      burstGap: 0.18,
      projectile: 'missile',
      speed: 26,
      splash: 1,
      spread: 0.08,
      arc: false,
      muzzleHeight: 0.5,
      targets: 'ground',
    },
    wreckTime: 10,
    siege: false,
    ammo: 6,
  },
  bomber: {
    id: 'bomber',
    name: 'Bomber',
    class: 'aircraft',
    category: 'air',
    move: 'air',
    role: 'frontline',
    model: 'bomber',
    hp: 240,
    armor: 3,
    speed: 4.5,
    turnRate: 0.95,
    radius: 1.3,
    sight: 20,
    turret: true,
    turretTurnRate: 6,
    weapon: {
      name: 'Bombs',
      range: 3,
      minRange: 0,
      damage: 55,
      cooldown: 6,
      burst: 3,
      burstGap: 0.25,
      projectile: 'artillery',
      speed: 10,
      splash: 2.6,
      spread: 0.15,
      arc: true,
      muzzleHeight: 0.4,
      targets: 'ground',
    },
    wreckTime: 10,
    siege: true,
    fixedWing: true,
    ammo: 4,
  },
  // Skyline's fighter: fast, never stops, and strafes whatever it lines up on, in the air or on the ground.
  jet: {
    id: 'jet',
    name: 'Strike Jet',
    class: 'aircraft',
    category: 'air',
    move: 'air',
    role: 'frontline',
    model: 'jet',
    hp: 155,
    armor: 2,
    speed: 7.5,
    turnRate: 1.1,
    radius: 0.9,
    sight: 22,
    // Its guns point where it flies: it has to line up on what it shoots.
    turret: false,
    turretTurnRate: 1.1,
    weapon: weapon({ name: 'Nose cannons', range: 11, damage: 9, cooldown: 1.4, burst: 6, burstGap: 0.06, projectile: 'bullet', speed: 70, splash: 0.4, spread: 0.06, muzzleHeight: 0, targets: 'both' }),
    wreckTime: 8,
    siege: false,
    fixedWing: true,
    ammo: 10,
  },
  drone: {
    id: 'drone',
    name: 'Drone',
    class: 'aircraft',
    category: 'air',
    move: 'air',
    role: 'frontline',
    model: 'drone',
    hp: 60,
    armor: 0,
    speed: 6,
    turnRate: 3.2,
    radius: 0.5,
    sight: 16,
    turret: true,
    turretTurnRate: 5,
    weapon: {
      name: 'Drone gun',
      range: 8,
      minRange: 0,
      damage: 4,
      cooldown: 1,
      burst: 3,
      burstGap: 0.1,
      projectile: 'bullet',
      speed: 60,
      splash: 0,
      spread: 0.08,
      arc: false,
      muzzleHeight: 0.3,
      targets: 'both',
    },
    wreckTime: 6,
    siege: false,
  },
  flakWalker: {
    id: 'flakWalker',
    name: 'Flak Walker',
    class: 'mech',
    category: 'vehicle',
    move: 'walker',
    role: 'frontline',
    model: 'flakWalker',
    hp: 220,
    armor: 6,
    speed: 2.2,
    turnRate: 1.6,
    radius: 1.1,
    sight: 20,
    turret: true,
    turretTurnRate: 2.4,
    weapon: {
      name: 'Quad flak',
      range: 17,
      minRange: 0,
      damage: 9,
      cooldown: 2.2,
      burst: 4,
      burstGap: 0.14,
      projectile: 'shell',
      speed: 40,
      splash: 1.1,
      spread: 0.1,
      arc: false,
      muzzleHeight: 2.2,
      targets: 'both',
    },
    wreckTime: 20,
    siege: false,
  },
  airship: {
    id: 'airship',
    name: 'Airship Carrier',
    class: 'aircraft',
    category: 'super',
    move: 'air',
    role: 'frontline',
    model: 'airship',
    hp: 1100,
    armor: 12,
    speed: 1.6,
    turnRate: 0.5,
    radius: 2.4,
    sight: 24,
    turret: true,
    turretTurnRate: 1.6,
    weapon: {
      name: 'Defence flak',
      range: 16,
      minRange: 0,
      damage: 14,
      cooldown: 3,
      burst: 3,
      burstGap: 0.15,
      projectile: 'shell',
      speed: 40,
      splash: 1.5,
      spread: 0.1,
      arc: false,
      muzzleHeight: 1.2,
      targets: 'both',
    },
    wreckTime: 30,
    siege: false,
    carries: { squad: [{ unit: 'drone', count: 3 }], every: 35 },
  },
  // Bastion: artillery and fortresses.
  railgun: {
    id: 'railgun',
    name: 'Railgun Battery',
    class: 'vehicle',
    category: 'vehicle',
    move: 'tracked',
    role: 'artillery',
    model: 'railgun',
    hp: 160,
    armor: 4,
    speed: 1.8,
    turnRate: 1.2,
    radius: 1.15,
    sight: 22,
    turret: true,
    turretTurnRate: 0.8,
    // Long, flat and hard: a slug that goes through a tank's armour from further than the tank can answer.
    weapon: weapon({ name: 'Railgun', range: 28, damage: 100, cooldown: 7, projectile: 'shell', speed: 90, splash: 0.4, spread: 0.02, muzzleHeight: 1.1, tracer: true }),
    wreckTime: 25,
    siege: false,
  },
  fortress: {
    id: 'fortress',
    name: 'Fortress Walker',
    class: 'mech',
    category: 'super',
    move: 'walker',
    role: 'frontline',
    model: 'fortress',
    hp: 950,
    armor: 22,
    speed: 1.1,
    turnRate: 0.7,
    radius: 1.9,
    sight: 24,
    turret: true,
    turretTurnRate: 0.9,
    weapon: weapon({ name: 'Twin siege guns', range: 22, damage: 55, cooldown: 4, burst: 2, burstGap: 0.3, projectile: 'shell', speed: 34, splash: 1.8, spread: 0.05, muzzleHeight: 3.2 }),
    wreckTime: 35,
    siege: true,
    // A walking sensor mast: Bastion's guns reach their full range round it.
    spots: 26,
  },
  // Bastion's test variant (see DOCTRINES.bastionSpider): a giant spider carrying a siege howitzer.
  siegeSpider: {
    id: 'siegeSpider',
    name: 'Siege Spider',
    class: 'mech',
    category: 'super',
    move: 'climber',
    role: 'artillery',
    model: 'siegeSpider',
    hp: 1000,
    armor: 18,
    speed: 1.3,
    turnRate: 0.8,
    radius: 2.1,
    sight: 26,
    turret: true,
    turretTurnRate: 0.8,
    weapon: weapon({ name: 'Siege howitzer', range: 38, minRange: 9, damage: 95, cooldown: 7, burst: 2, burstGap: 0.7, projectile: 'artillery', speed: 17, splash: 3.6, spread: 0.08, arc: true, muzzleHeight: 3.6 }),
    wreckTime: 35,
    siege: true,
    // Up on its legs it sees for its own gun, and for the howitzers round it.
    spots: 30,
  },
  // Talon: walkers.
  spider: {
    id: 'spider',
    name: 'Spider Walker',
    class: 'mech',
    category: 'vehicle',
    move: 'climber',
    role: 'frontline',
    model: 'spider',
    hp: 105,
    armor: 3,
    speed: 3.2,
    turnRate: 3,
    radius: 0.8,
    sight: 18,
    turret: true,
    turretTurnRate: 4,
    weapon: weapon({ name: 'Twin machine guns', range: 11, damage: 7, cooldown: 0.9, burst: 4, burstGap: 0.08, projectile: 'bullet', speed: 60, splash: 0.2, spread: 0.07, muzzleHeight: 0.9, targets: 'both' }),
    wreckTime: 18,
    siege: false,
  },
  warhound: {
    id: 'warhound',
    name: 'Warhound',
    class: 'mech',
    category: 'vehicle',
    move: 'walker',
    role: 'frontline',
    model: 'warhound',
    hp: 305,
    armor: 8,
    speed: 2.4,
    turnRate: 1.6,
    radius: 1.3,
    sight: 19,
    turret: true,
    turretTurnRate: 1.6,
    weapon: weapon({ name: 'Arm cannons', range: 16, damage: 46, cooldown: 3.4, burst: 2, burstGap: 0.25, projectile: 'shell', speed: 34, splash: 1.4, spread: 0.05, muzzleHeight: 2 }),
    wreckTime: 25,
    siege: false,
  },
  juggernaut: {
    id: 'juggernaut',
    name: 'Juggernaut',
    class: 'mech',
    category: 'super',
    move: 'walker',
    role: 'frontline',
    model: 'juggernaut',
    hp: 1200,
    armor: 22,
    speed: 1.3,
    turnRate: 0.8,
    radius: 2,
    sight: 24,
    turret: true,
    turretTurnRate: 1,
    weapon: weapon({ name: 'Heavy missile racks', range: 20, damage: 40, cooldown: 4.5, burst: 3, burstGap: 0.2, projectile: 'missile', speed: 22, splash: 1.6, spread: 0.08, muzzleHeight: 4, targets: 'both' }),
    wreckTime: 35,
    siege: true,
  },
  // Tidewater: hovers and boats.
  skimmer: {
    id: 'skimmer',
    name: 'Skimmer',
    class: 'vehicle',
    category: 'vehicle',
    move: 'hover',
    role: 'frontline',
    model: 'skimmer',
    hp: 145,
    armor: 4,
    speed: 4.2,
    turnRate: 2.4,
    radius: 0.95,
    sight: 18,
    turret: true,
    turretTurnRate: 2.5,
    weapon: weapon({ name: 'Light cannon', range: 13, damage: 26, cooldown: 1.6, projectile: 'shell', speed: 40, splash: 0.8, spread: 0.06, muzzleHeight: 0.8 }),
    wreckTime: 18,
    siege: false,
  },
  missileBoat: {
    id: 'missileBoat',
    name: 'Missile Boat',
    class: 'vehicle',
    category: 'vehicle',
    move: 'naval',
    role: 'frontline',
    model: 'missileBoat',
    hp: 220,
    armor: 4,
    speed: 3.4,
    turnRate: 1.4,
    radius: 1.2,
    sight: 26,
    turret: true,
    turretTurnRate: 2,
    weapon: weapon({ name: 'Missile rack', range: 21, damage: 32, cooldown: 4, burst: 2, burstGap: 0.25, projectile: 'missile', speed: 26, splash: 1, spread: 0.06, muzzleHeight: 1, targets: 'both' }),
    wreckTime: 15,
    siege: false,
  },
  amphib: {
    id: 'amphib',
    name: 'Amphibious Transport',
    class: 'vehicle',
    category: 'vehicle',
    move: 'amphibious',
    role: 'frontline',
    model: 'amphib',
    hp: 200,
    armor: 5,
    speed: 2.8,
    turnRate: 1.6,
    radius: 1.2,
    sight: 18,
    turret: true,
    turretTurnRate: 3,
    weapon: weapon({ name: 'Pintle gun', range: 11, damage: 6, cooldown: 1, burst: 3, projectile: 'bullet', speed: 55, splash: 0.3, spread: 0.07, muzzleHeight: 1.2, targets: 'both' }),
    wreckTime: 20,
    siege: false,
    carries: { squad: [{ unit: 'trooper', count: 4 }, { unit: 'atTrooper', count: 1 }], every: 60 },
  },
  hoverFortress: {
    id: 'hoverFortress',
    name: 'Hover Fortress',
    class: 'vehicle',
    category: 'super',
    move: 'hover',
    role: 'frontline',
    model: 'hoverFortress',
    hp: 850,
    armor: 18,
    speed: 1.7,
    turnRate: 0.8,
    radius: 2.1,
    sight: 24,
    turret: true,
    turretTurnRate: 1.2,
    weapon: weapon({ name: 'Missile batteries', range: 20, damage: 27, cooldown: 5, burst: 4, burstGap: 0.18, projectile: 'missile', speed: 24, splash: 1.5, spread: 0.08, muzzleHeight: 2.2, targets: 'both' }),
    wreckTime: 30,
    siege: true,
  },
  // Tidewater's second super unit: a battleship from the dock that steams in and shells the coast.
  // Tidewater's engineers dig their canals as wide as it is (see canalHalf in commander/engineers.ts), so it sails them too.
  dreadnought: {
    id: 'dreadnought',
    name: 'Dreadnought',
    class: 'vehicle',
    category: 'super',
    move: 'naval',
    role: 'frontline',
    model: 'dreadnought',
    hp: 900,
    armor: 20,
    speed: 1.5,
    turnRate: 0.5,
    radius: 2.0,
    sight: 28,
    turret: true,
    turretTurnRate: 0.9,
    weapon: weapon({ name: 'Twin deck guns', range: 20, minRange: 5, damage: 60, cooldown: 5.5, burst: 2, burstGap: 0.35, projectile: 'shell', speed: 34, splash: 2.2, spread: 0.07, arc: true, muzzleHeight: 1.6 }),
    wreckTime: 30,
    siege: true,
    // From its fighting top it sees for its own guns.
    spots: 26,
  },
  // Firestorm: flamethrowers.
  flameTrooper: {
    id: 'flameTrooper',
    name: 'Flame Trooper',
    class: 'infantry',
    category: 'infantry',
    move: 'foot',
    role: 'frontline',
    model: 'flameTrooper',
    hp: 54,
    armor: 1,
    speed: 1.8,
    turnRate: 6,
    radius: 0.3,
    sight: 12,
    turret: false,
    turretTurnRate: 6,
    weapon: flamer('Flamethrower', 6.5, 6, 5, 1.1, 0.4, 1.2),
    wreckTime: 0,
    siege: false,
    explodes: { damage: 30, radius: 2 },
    desperate: 0.35,
  },
  scorchBuggy: {
    id: 'scorchBuggy',
    name: 'Scorch Buggy',
    class: 'vehicle',
    category: 'vehicle',
    move: 'wheeled',
    role: 'frontline',
    model: 'scorchBuggy',
    hp: 168,
    armor: 3,
    speed: 4.6,
    turnRate: 2.6,
    radius: 0.85,
    sight: 16,
    turret: true,
    turretTurnRate: 4,
    weapon: flamer('Flame projector', 7, 8, 5, 1.1, 0.9),
    wreckTime: 15,
    siege: false,
    explodes: { damage: 60, radius: 3 },
    desperate: 0.35,
  },
  cinderWalker: {
    id: 'cinderWalker',
    name: 'Cinder Walker',
    class: 'mech',
    category: 'vehicle',
    move: 'walker',
    role: 'frontline',
    model: 'cinderWalker',
    hp: 350,
    armor: 8,
    speed: 2.2,
    turnRate: 1.8,
    radius: 1.2,
    sight: 16,
    turret: true,
    turretTurnRate: 2,
    weapon: flamer('Twin flame lances', 9, 14.7, 6, 1.2, 1.8, 2),
    wreckTime: 25,
    siege: false,
    explodes: { damage: 100, radius: 3.5 },
    desperate: 0.3,
  },
  inferno: {
    id: 'inferno',
    name: 'Inferno Walker',
    class: 'mech',
    category: 'super',
    move: 'walker',
    role: 'frontline',
    model: 'inferno',
    hp: 1100,
    armor: 20,
    speed: 1.3,
    turnRate: 0.8,
    radius: 1.9,
    sight: 20,
    turret: true,
    turretTurnRate: 1.2,
    weapon: flamer('Inferno projectors', 10, 22, 8, 1.6, 3, 3.5),
    wreckTime: 35,
    siege: true,
    explodes: { damage: 220, radius: 5 },
    desperate: 0.25,
  },
  // Every doctrine's builder (see commander/engineers.ts): its base's HQ trains one when the Commander has work for it.
  engineer: {
    id: 'engineer',
    name: 'Engineer',
    class: 'infantry',
    category: 'infantry',
    move: 'foot',
    role: 'support',
    model: 'engineer',
    hp: 30,
    armor: 0,
    speed: 1.7,
    turnRate: 6,
    radius: 0.3,
    sight: 12,
    turret: false,
    turretTurnRate: 6,
    weapon: { ...rifle, name: 'Sidearm', damage: 2, range: 8 },
    wreckTime: 0,
    siege: false,
    builds: true,
  },
  // Aegis: energy domes (see shields.ts).
  domeTruck: {
    id: 'domeTruck',
    name: 'Dome Truck',
    class: 'vehicle',
    category: 'vehicle',
    move: 'wheeled',
    role: 'support',
    model: 'domeTruck',
    hp: 170,
    armor: 4,
    speed: 3,
    turnRate: 2.4,
    radius: 0.9,
    sight: 18,
    turret: true,
    turretTurnRate: 4,
    weapon: weapon({ name: 'Pintle gun', range: 11, damage: 5, cooldown: 1.1, burst: 3, projectile: 'bullet', speed: 55, splash: 0.2, spread: 0.07, muzzleHeight: 1.3, targets: 'both' }),
    // Each dome truck keeps right behind a tank of its own, so the domes cover the army rather than each other.
    escorts: { alone: true, trail: 0.5 },
    shield: { radius: 6, hp: 260, regen: 22, rest: 3, downTime: 10 },
    wreckTime: 15,
    siege: false,
  },
  lanceWalker: {
    id: 'lanceWalker',
    name: 'Lance Walker',
    class: 'mech',
    category: 'vehicle',
    move: 'walker',
    role: 'frontline',
    model: 'lanceWalker',
    hp: 188,
    armor: 5,
    speed: 2.9,
    turnRate: 2.4,
    radius: 0.9,
    sight: 19,
    turret: true,
    turretTurnRate: 2.6,
    // A straight, fast beam that bores through armour and drains enemy domes fast.
    weapon: weapon({ name: 'Lance', range: 15, damage: 30, cooldown: 2.6, projectile: 'beam', speed: 90, spread: 0.03, muzzleHeight: 1.8, pierce: 0.6, breaker: 2.5 }),
    wreckTime: 20,
    siege: false,
  },
  citadel: {
    id: 'citadel',
    name: 'Citadel',
    class: 'mech',
    category: 'super',
    move: 'walker',
    role: 'frontline',
    model: 'citadel',
    hp: 950,
    armor: 18,
    speed: 1.3,
    turnRate: 0.8,
    radius: 2,
    sight: 22,
    turret: true,
    turretTurnRate: 1.1,
    weapon: weapon({ name: 'Twin lances', range: 18, damage: 50, cooldown: 3.6, burst: 2, burstGap: 0.3, projectile: 'beam', speed: 90, spread: 0.03, muzzleHeight: 3.4, pierce: 0.5, breaker: 2.5 }),
    // A dome over itself and the army round it.
    shield: { radius: 10, hp: 900, regen: 35, rest: 4, downTime: 14 },
    wreckTime: 35,
    siege: true,
  },
  // Lumen: beams that build up the longer they hold one target (see beams.ts), and point defence (see pointDefence.ts).
  beamWalker: {
    id: 'beamWalker',
    name: 'Beam Walker',
    class: 'mech',
    category: 'vehicle',
    move: 'walker',
    role: 'frontline',
    model: 'beamWalker',
    hp: 230,
    armor: 5,
    speed: 2.7,
    turnRate: 2.2,
    radius: 0.95,
    sight: 19,
    turret: true,
    turretTurnRate: 2.4,
    // Thin when it opens up, a white-hot bar after a few seconds on the same tank.
    weapon: weapon({ name: 'Focus beam', range: 15, damage: 18, cooldown: 0.8, projectile: 'ray', speed: 120, spread: 0.02, muzzleHeight: 1.9, ramps: { most: 1.85, time: 4 } }),
    wreckTime: 20,
    siege: false,
  },
  haloTruck: {
    id: 'haloTruck',
    name: 'Halo Truck',
    class: 'vehicle',
    category: 'vehicle',
    move: 'wheeled',
    role: 'support',
    model: 'haloTruck',
    hp: 150,
    armor: 3,
    speed: 3,
    turnRate: 2.4,
    radius: 0.9,
    sight: 19,
    turret: true,
    turretTurnRate: 4,
    // Lumen's anti-air: a quick laser that builds up on an aircraft like the other beams.
    weapon: weapon({ name: 'Halo laser', range: 15, damage: 8, cooldown: 0.6, projectile: 'ray', speed: 140, spread: 0.02, muzzleHeight: 1.7, targets: 'both', ramps: { most: 1.8, time: 3 } }),
    // And the ring of lasers on its bed flicks shells out of the air over the army.
    pointDefence: { range: 13, reload: 0.9 },
    escorts: { alone: true, trail: 0.6 },
    wreckTime: 15,
    siege: false,
  },
  sunspire: {
    id: 'sunspire',
    name: 'Sunspire',
    class: 'mech',
    category: 'super',
    move: 'walker',
    role: 'frontline',
    model: 'sunspire',
    hp: 1000,
    armor: 16,
    speed: 1.2,
    turnRate: 0.8,
    radius: 2,
    sight: 25,
    turret: true,
    turretTurnRate: 1,
    // A long beam from the lens on its mast: it builds up for longer, and further, than any other.
    weapon: weapon({ name: 'Sun lens', range: 22, damage: 17, cooldown: 0.6, projectile: 'ray', speed: 140, spread: 0.02, muzzleHeight: 4.5, pierce: 0.4, ramps: { most: 2, time: 5 } }),
    wreckTime: 35,
    siege: true,
  },
  // Quartermaster: ground ammunition and the trucks that bring it (see magazines.ts).
  gunner: {
    id: 'gunner',
    name: 'Gunner',
    class: 'infantry',
    category: 'infantry',
    move: 'foot',
    role: 'frontline',
    model: 'gunner',
    hp: 58,
    armor: 1,
    speed: 1.6,
    turnRate: 6,
    radius: 0.3,
    sight: 13,
    turret: false,
    turretTurnRate: 6,
    // A heavy machine gun that eats belts: well fed it chatters, running dry it slows.
    weapon: weapon({ name: 'Heavy machine gun', range: 9, damage: 3, cooldown: 2, burst: 4, burstGap: 0.1, projectile: 'bullet', speed: 60, spread: 0.08, muzzleHeight: 0.4 }),
    magazine: { rounds: 8, fed: 1.35 },
    wreckTime: 0,
    siege: false,
  },
  heavyTank: {
    id: 'heavyTank',
    name: 'Heavy Gun Tank',
    class: 'vehicle',
    category: 'vehicle',
    move: 'tracked',
    role: 'frontline',
    model: 'heavyTank',
    hp: 250,
    armor: 7,
    speed: 2.3,
    turnRate: 1.4,
    radius: 1.15,
    sight: 18,
    turret: true,
    turretTurnRate: 1.6,
    weapon: weapon({ name: 'Heavy cannon', range: 15, damage: 40, cooldown: 3.8, projectile: 'shell', speed: 32, splash: 2.1, spread: 0.05, muzzleHeight: 1.1 }),
    magazine: { rounds: 6, fed: 1.35 },
    wreckTime: 25,
    siege: false,
  },
  supplyTruck: {
    id: 'supplyTruck',
    name: 'Supply Truck',
    class: 'vehicle',
    category: 'vehicle',
    move: 'wheeled',
    role: 'support',
    model: 'supplyTruck',
    // Little to it, and no gun: an enemy that gets round the line can stop the guns by catching the trucks.
    hp: 180,
    armor: 2,
    speed: 3.2,
    turnRate: 2.4,
    radius: 0.9,
    sight: 16,
    turret: false,
    turretTurnRate: 4,
    // Unarmed: a weapon with no reach never finds a target, so it never fires.
    weapon: weapon({ name: 'Unarmed', range: 0, damage: 0, cooldown: 99, projectile: 'bullet', speed: 1, spread: 0, muzzleHeight: 1.2 }),
    resupplies: { radius: 6, rate: 1, load: 40 },
    // A few big trucks on a cap of their own, not a share of the fighting army's.
    fleet: 4,
    escorts: { alone: true, trail: 0.9 },
    wreckTime: 15,
    siege: false,
  },
  // Quartermaster's flak: a big four-barrelled flak gun on a tank hull, fed from its own magazine.
  quadFlak: {
    id: 'quadFlak',
    name: 'Quad Flak Tank',
    class: 'vehicle',
    category: 'vehicle',
    move: 'tracked',
    role: 'frontline',
    model: 'quadFlak',
    hp: 170,
    armor: 5,
    speed: 2.5,
    turnRate: 1.6,
    radius: 1.05,
    sight: 18,
    turret: true,
    turretTurnRate: 2.6,
    weapon: weapon({ name: 'Quad flak cannon', range: 16, damage: 8, cooldown: 2.8, burst: 8, burstGap: 0.1, projectile: 'shell', speed: 40, splash: 1.3, spread: 0.12, muzzleHeight: 1.5, targets: 'both' }),
    magazine: { rounds: 6, fed: 1.35 },
    wreckTime: 20,
    siege: false,
  },
  // Quartermaster: a big six-wheeled truck with an eight-tube rocket box. One salvo empties it, and
  // then it needs the supply trucks (or a dump) before it can fire again.
  rocketHauler: {
    id: 'rocketHauler',
    name: 'Rocket Hauler',
    class: 'vehicle',
    category: 'vehicle',
    move: 'wheeled',
    role: 'frontline',
    model: 'rocketHauler',
    hp: 150,
    armor: 3,
    speed: 2.9,
    turnRate: 1.8,
    radius: 1.05,
    sight: 18,
    turret: true,
    turretTurnRate: 1.6,
    weapon: weapon({ name: 'Rocket salvo', range: 22, minRange: 6, damage: 30, cooldown: 4, burst: 8, burstGap: 0.18, projectile: 'missile', speed: 20, splash: 1.5, spread: 0.12, arc: true, muzzleHeight: 1.6, targets: 'ground' }),
    magazine: { rounds: 1, fed: 1 },
    wreckTime: 18,
    siege: true,
  },
  marshal: {
    id: 'marshal',
    name: 'Marshal',
    class: 'vehicle',
    category: 'super',
    move: 'tracked',
    role: 'frontline',
    model: 'marshal',
    hp: 1150,
    armor: 16,
    speed: 1.3,
    turnRate: 0.8,
    radius: 2,
    sight: 22,
    turret: true,
    turretTurnRate: 1,
    // A huge six-barrelled rotary cannon that goes through shells fastest of all: kept fed, it fires a fifth
    // faster; let the trucks fall behind and it crawls.
    weapon: weapon({ name: 'Rotary cannon', range: 18, damage: 24, cooldown: 3.2, burst: 8, burstGap: 0.08, projectile: 'shell', speed: 40, splash: 0.9, spread: 0.08, muzzleHeight: 1.9 }),
    magazine: { rounds: 8, fed: 1.35 },
    wreckTime: 35,
    siege: true,
  },
  // Corsair: harpoons and boarding (see corsair.ts).
  boarder: {
    id: 'boarder',
    name: 'Boarding Crew',
    class: 'infantry',
    category: 'infantry',
    move: 'foot',
    role: 'frontline',
    model: 'boarder',
    hp: 75,
    armor: 1,
    speed: 2.1,
    turnRate: 6,
    radius: 0.3,
    sight: 13,
    turret: false,
    turretTurnRate: 6,
    weapon: weapon({ name: 'Pistols', range: 6, damage: 4, cooldown: 1.2, burst: 2, burstGap: 0.15, projectile: 'bullet', speed: 50, spread: 0.1, muzzleHeight: 0.4 }),
    boards: { time: 2.5, below: 0.8 },
    wreckTime: 0,
    siege: false,
  },
  // Patchwork: salvage (see salvage.ts).
  salvageTruck: {
    id: 'salvageTruck',
    name: 'Salvage Truck',
    class: 'vehicle',
    category: 'vehicle',
    move: 'wheeled',
    role: 'support',
    model: 'salvageTruck',
    hp: 160,
    armor: 3,
    speed: 3.0,
    turnRate: 2.2,
    radius: 0.95,
    sight: 16,
    turret: true,
    turretTurnRate: 4,
    weapon: weapon({ name: 'Pintle gun', range: 9, damage: 4, cooldown: 1.2, burst: 3, burstGap: 0.1, projectile: 'bullet', speed: 55, spread: 0.08, muzzleHeight: 1.3 }),
    // Hooks hulks and drags them back to the junkyard, slowly.
    salvages: { tow: 0.55 },
    escorts: { alone: true, trail: 0.8 },
    wreckTime: 15,
    siege: false,
  },
  // Welded together at a junkyard from a hulk (see BuildingDef.welds and kits.ts). Each weld
  // is its own kit of parts on this base; this one, a tank hull with a cannon and a machine gun
  // bolted on the side, is what the model viewer and encyclopedia show.
  scrapTank: assemble(
    {
      id: 'scrapTank',
      name: 'Scrap Tank',
      class: 'vehicle',
      category: 'vehicle',
      move: 'tracked',
      role: 'frontline',
      model: 'scrapTank',
      hp: 200,
      armor: 5,
      speed: 2.3,
      turnRate: 1.5,
      radius: 1.1,
      sight: 17,
      turret: true,
      turretTurnRate: 1.6,
      weapon: MAIN_GUNS.cannon.weapon,
      wreckTime: 20,
      siege: false,
    },
    { hull: 'tracks', main: 'cannon', sides: ['mg'] },
  ),
  chimera: {
    id: 'chimera',
    name: 'Chimera',
    class: 'mech',
    category: 'super',
    move: 'walker',
    role: 'frontline',
    model: 'chimera',
    hp: 1250,
    armor: 15,
    speed: 1.45,
    turnRate: 0.9,
    radius: 2,
    sight: 21,
    turret: true,
    turretTurnRate: 1.1,
    // A tank turret on legs, and a rocket pod off something else on its back.
    weapon: weapon({ name: 'Twin scrap cannons', range: 16, damage: 52, cooldown: 3.4, burst: 2, burstGap: 0.2, projectile: 'shell', speed: 34, splash: 1, spread: 0.06, muzzleHeight: 3.6 }),
    mounts: [{ weapon: weapon({ name: 'Rocket pod', range: 17, damage: 24, cooldown: 4.5, burst: 3, burstGap: 0.15, projectile: 'missile', speed: 24, splash: 1, spread: 0.08, muzzleHeight: 4.6, targets: 'both' }), mount: 'chimera#rockets', turnRate: 1.4 }],
    // Eats hulks it walks past to patch itself up.
    scavenges: { reach: 3, heal: 110 },
    wreckTime: 35,
    siege: true,
  },
  // Myriad: segmented centipedes (see segments.ts, myriad.ts). The front takes the whole unit's cap slot;
  // hits on it take off the last segment while there are any. (Death throes, a last shell from each dying segment, is a tech: see myriad.ts.)
  // Myriad's trilobite: a broad armoured shield of a head that rams into the enemy and crushes what it meets, and a
  // short body tapering away behind it. The tail takes the hits first (shed), so the shield goes on till it's all gone.
  carapace: {
    id: 'carapace',
    name: 'Carapace',
    class: 'vehicle',
    category: 'vehicle',
    move: 'amphibious',
    role: 'frontline',
    model: 'carapaceHead',
    hp: 330,
    armor: 12,
    speed: 2.3,
    turnRate: 1.6,
    radius: 1.35,
    sight: 15,
    turret: false,
    turretTurnRate: 1.6,
    weapon: weapon({ name: 'Shield jaws', range: 1.6, damage: 38, cooldown: 2, projectile: 'shell', speed: 1, muzzleHeight: 0.9, pierce: 0.4, melee: { style: 'swing', lunge: 1, knock: 1.4, sweep: 1.6, sweepMost: 3, charge: 1.5 } }),
    chain: { cars: ['carapaceSegment', 'carapaceMid', 'carapaceTail'], count: 3, spacing: 1.15, shed: true },
    capCost: 1.2,
    wreckTime: 20,
    siege: false,
  },
  carapaceSegment: {
    id: 'carapaceSegment',
    name: 'Carapace Segment',
    class: 'vehicle',
    category: 'vehicle',
    move: 'amphibious',
    role: 'frontline',
    model: 'carapaceSegment',
    hp: 130,
    armor: 9,
    speed: 2.2,
    turnRate: 2,
    radius: 1.05,
    sight: 12,
    // It's turned by the piece in front (game/segments.ts): its spines turn on their own.
    turret: true,
    turretTurnRate: 3,
    weapon: weapon({ name: 'Tail spines', range: 6, damage: 6, cooldown: 1.2, projectile: 'bullet', speed: 50, spread: 0.08, muzzleHeight: 0.9 }),
    capCost: 0,
    wreckTime: 10,
    siege: false,
  },
  carapaceMid: {
    id: 'carapaceMid',
    name: 'Carapace Segment',
    class: 'vehicle',
    category: 'vehicle',
    move: 'amphibious',
    role: 'frontline',
    model: 'carapaceMid',
    hp: 100,
    armor: 8,
    speed: 2.2,
    turnRate: 2,
    radius: 0.85,
    sight: 12,
    // It's turned by the piece in front (game/segments.ts): its spines turn on their own.
    turret: true,
    turretTurnRate: 3,
    weapon: weapon({ name: 'Tail spines', range: 6, damage: 6, cooldown: 1.2, projectile: 'bullet', speed: 50, spread: 0.08, muzzleHeight: 0.8 }),
    capCost: 0,
    wreckTime: 10,
    siege: false,
  },
  carapaceTail: {
    id: 'carapaceTail',
    name: 'Carapace Tail',
    class: 'vehicle',
    category: 'vehicle',
    move: 'amphibious',
    role: 'frontline',
    model: 'carapaceTail',
    hp: 70,
    armor: 7,
    speed: 2.2,
    turnRate: 2,
    radius: 0.65,
    sight: 12,
    // It's turned by the piece in front (game/segments.ts): its spines turn on their own.
    turret: true,
    turretTurnRate: 3,
    weapon: weapon({ name: 'Tail spines', range: 6, damage: 6, cooldown: 1.2, projectile: 'bullet', speed: 50, spread: 0.08, muzzleHeight: 0.4 }),
    capCost: 0,
    wreckTime: 10,
    siege: false,
  },
  // Myriad's plain fighting machine: a battle tank's turret on six jointed legs, no segments.
  skitterTank: {
    id: 'skitterTank',
    name: 'Skitter Tank',
    class: 'mech',
    category: 'vehicle',
    move: 'climber',
    role: 'frontline',
    model: 'skitterTank',
    hp: 150,
    armor: 5,
    speed: 2.9,
    turnRate: 2.2,
    radius: 0.85,
    sight: 16,
    turret: true,
    turretTurnRate: 2,
    weapon: weapon({ name: 'Cannon', range: 14, damage: 22, cooldown: 2.6, projectile: 'shell', speed: 36, splash: 0.5, spread: 0.05, muzzleHeight: 1.0, pierce: 0.2 }),
    // Small and cheap: Myriad's plain workhorse, weaker than a battle tank, so its long creatures are the stars.
    capCost: 0.7,
    wreckTime: 20,
    siege: false,
  },
  myriad: {
    id: 'myriad',
    name: 'Myriad',
    class: 'vehicle',
    category: 'vehicle',
    move: 'amphibious',
    role: 'frontline',
    model: 'myriadHead',
    hp: 240,
    armor: 9,
    speed: 2.5,
    turnRate: 1.8,
    radius: 0.9,
    sight: 18,
    turret: false,
    turretTurnRate: 1.8,
    weapon: weapon({ name: 'Heavy mandible cannon', range: 14, damage: 56, cooldown: 2.8, projectile: 'shell', speed: 36, splash: 0.7, spread: 0.06, muzzleHeight: 0.9, pierce: 0.3 }),
    circles: true,
    chain: { cars: ['myriadSegment', 'myriadSegment', 'myriadMortar'], count: 6, spacing: 1.25, shed: true, bridges: true },
    capCost: 2.5,
    wreckTime: 14,
    siege: false,
  },
  myriadSegment: {
    id: 'myriadSegment',
    name: 'Myriad Segment',
    class: 'vehicle',
    category: 'vehicle',
    move: 'amphibious',
    role: 'frontline',
    model: 'myriadSegment',
    hp: 64,
    armor: 6,
    speed: 2.9,
    turnRate: 3,
    radius: 0.65,
    sight: 14,
    // It's turned by the piece in front (game/segments.ts): its guns turn on their own.
    turret: true,
    turretTurnRate: 3,
    // A pair of little guns on each segment's back: good against infantry, a scratch on armour.
    weapon: weapon({ name: 'Segment machine gun', range: 11, damage: 5.6, cooldown: 1.2, burst: 2, burstGap: 0.12, projectile: 'bullet', speed: 60, spread: 0.08, muzzleHeight: 1.4 }),
    capCost: 0,
    wreckTime: 6,
    siege: false,
  },
  myriadMortar: {
    id: 'myriadMortar',
    name: 'Mortar Segment',
    class: 'vehicle',
    category: 'vehicle',
    move: 'amphibious',
    role: 'frontline',
    model: 'myriadMortar',
    hp: 75,
    armor: 7,
    speed: 2.9,
    turnRate: 3,
    radius: 0.7,
    sight: 15,
    // It's turned by the piece in front (game/segments.ts): its guns turn on their own.
    turret: true,
    turretTurnRate: 3,
    // A Myriad's every third segment carries a mortar on its back, lobbing shells over its own line.
    weapon: weapon({ name: 'Back mortar', range: 13, minRange: 3, damage: 22, cooldown: 3, projectile: 'shell', speed: 24, splash: 0.9, spread: 0.08, arc: true, muzzleHeight: 1.2, pierce: 0.3 }),
    capCost: 0,
    wreckTime: 6,
    siege: false,
  },
  wormKing: {
    id: 'wormKing',
    name: 'Worm King',
    class: 'vehicle',
    category: 'super',
    move: 'amphibious',
    role: 'frontline',
    model: 'wormKingHead',
    hp: 900,
    armor: 12,
    speed: 1.9,
    turnRate: 1.1,
    radius: 1.6,
    sight: 21,
    turret: false,
    turretTurnRate: 1.1,
    weapon: weapon({ name: 'Maw cannon', range: 16, damage: 80, cooldown: 3.6, projectile: 'shell', speed: 34, splash: 1.4, spread: 0.06, muzzleHeight: 1.4, pierce: 0.4 }),
    circles: true,
    chain: { cars: ['wormSegment'], count: 8, spacing: 2.2, shed: true, bridges: true },
    wreckTime: 35,
    siege: true,
  },
  wormSegment: {
    id: 'wormSegment',
    name: 'Worm King Segment',
    class: 'vehicle',
    category: 'vehicle',
    move: 'amphibious',
    role: 'frontline',
    model: 'wormSegment',
    hp: 140,
    armor: 9,
    speed: 1.9,
    turnRate: 2,
    radius: 1.2,
    sight: 16,
    // It's turned by the piece in front (game/segments.ts): its guns turn on their own.
    turret: true,
    turretTurnRate: 2,
    weapon: weapon({ name: 'Twin flank cannons', range: 13, damage: 9, cooldown: 1.4, burst: 3, burstGap: 0.12, projectile: 'bullet', speed: 60, spread: 0.08, muzzleHeight: 2.6, targets: 'both' }),
    capCost: 0,
    wreckTime: 10,
    siege: false,
  },
  // Salvo: missiles that are one-way aircraft (see salvo.ts), launched from trucks.
  launcherTruck: {
    id: 'launcherTruck',
    name: 'Launcher Truck',
    class: 'vehicle',
    category: 'vehicle',
    move: 'wheeled',
    role: 'artillery',
    model: 'launcherTruck',
    hp: 192,
    armor: 4,
    speed: 2.8,
    turnRate: 2.2,
    radius: 1.0,
    sight: 18,
    turret: true,
    turretTurnRate: 1.5,
    // Three slow missiles at a time, a long way, fired up into the sky: they fly like little aircraft, so flak can pick them off.
    weapon: weapon({ name: 'Missile rails', range: 30, minRange: 6, damage: 0, cooldown: 9, burst: 3, burstGap: 0.6, projectile: 'missile', speed: 6.5, arc: true, muzzleHeight: 1.4, launches: 'salvoMissile' }),
    wreckTime: 15,
    siege: true,
  },
  salvoMissile: {
    id: 'salvoMissile',
    name: 'Salvo Missile',
    class: 'aircraft',
    category: 'air',
    move: 'air',
    role: 'frontline',
    model: 'salvoMissile',
    hp: 28,
    armor: 1,
    speed: 6.5,
    turnRate: 3,
    radius: 0.4,
    sight: 8,
    turret: false,
    turretTurnRate: 3,
    weapon: weapon({ name: 'Warhead', range: 0, damage: 0, cooldown: 99, projectile: 'missile' }),
    warhead: { weapon: weapon({ name: 'Missile warhead', range: 1, damage: 48, cooldown: 1, projectile: 'missile', splash: 2.2, pierce: 0.3 }), downed: 0.4, life: 16 },
    capCost: 0,
    wreckTime: 0,
    siege: false,
  },
  starfall: {
    id: 'starfall',
    name: 'Starfall',
    class: 'vehicle',
    category: 'super',
    move: 'tracked',
    role: 'artillery',
    model: 'starfall',
    hp: 1300,
    armor: 12,
    speed: 1.6,
    turnRate: 1,
    radius: 1.8,
    sight: 22,
    turret: true,
    turretTurnRate: 0.8,
    // One great missile at a time, that splits into six warheads over the enemy.
    weapon: weapon({ name: 'Starfall rail', range: 40, minRange: 10, damage: 0, cooldown: 14, projectile: 'missile', speed: 6, arc: true, muzzleHeight: 2.6, launches: 'starfallMissile' }),
    // A twin autocannon turret on the front deck, for whatever comes close (aircraft too).
    mounts: [{ weapon: weapon({ name: 'Twin autocannon', range: 16, damage: 12, cooldown: 1.4, burst: 2, burstGap: 0.15, projectile: 'shell', speed: 50, splash: 0.4, spread: 0.06, muzzleHeight: 1.7, targets: 'both' }), mount: 'starfall#gun', turnRate: 2.4 }],
    wreckTime: 35,
    siege: true,
  },
  starfallMissile: {
    id: 'starfallMissile',
    name: 'Starfall Missile',
    class: 'aircraft',
    category: 'air',
    move: 'air',
    role: 'frontline',
    model: 'starfallMissile',
    hp: 140,
    armor: 4,
    speed: 6,
    turnRate: 2,
    radius: 0.7,
    sight: 8,
    turret: false,
    turretTurnRate: 2,
    weapon: weapon({ name: 'Warhead', range: 0, damage: 0, cooldown: 99, projectile: 'missile' }),
    warhead: { weapon: weapon({ name: 'Starfall warhead', range: 1, damage: 120, cooldown: 1, projectile: 'missile', splash: 3, pierce: 0.3 }), downed: 0.5, life: 20, splits: { unit: 'starfallWarhead', count: 6, at: 10 } },
    capCost: 0,
    wreckTime: 0,
    siege: false,
  },
  starfallWarhead: {
    id: 'starfallWarhead',
    name: 'Starfall Warhead',
    class: 'aircraft',
    category: 'air',
    move: 'air',
    role: 'frontline',
    model: 'salvoMissile',
    hp: 20,
    armor: 1,
    speed: 8,
    turnRate: 4,
    radius: 0.35,
    sight: 8,
    turret: false,
    turretTurnRate: 4,
    weapon: weapon({ name: 'Warhead', range: 0, damage: 0, cooldown: 99, projectile: 'missile' }),
    warhead: { weapon: weapon({ name: 'Starfall warhead', range: 1, damage: 50, cooldown: 1, projectile: 'missile', splash: 2, pierce: 0.3 }), downed: 0.4, life: 10 },
    capCost: 0,
    wreckTime: 0,
    siege: false,
  },
  // A slow walker with a twin cannon, carrying one big missile on its back for things closer in.
  payloadWalker: {
    id: 'payloadWalker',
    name: 'Payload Walker',
    class: 'mech',
    category: 'vehicle',
    move: 'walker',
    role: 'frontline',
    model: 'payloadWalker',
    hp: 380,
    armor: 8,
    speed: 1.6,
    turnRate: 1.3,
    radius: 1.2,
    sight: 18,
    turret: true,
    turretTurnRate: 1.8,
    weapon: weapon({ name: 'Twin cannon', range: 14, damage: 16, cooldown: 2, burst: 2, burstGap: 0.2, projectile: 'shell', speed: 44, splash: 0.5, spread: 0.06, muzzleHeight: 1.9, pierce: 0.2 }),
    mounts: [{ weapon: weapon({ name: 'Payload missile', range: 22, minRange: 5, damage: 0, cooldown: 20, projectile: 'missile', speed: 5.5, arc: true, muzzleHeight: 2.6, launches: 'payloadMissile' }), mount: 'payloadWalker#missile', turnRate: 1.2 }],
    wreckTime: 20,
    siege: false,
  },
  payloadMissile: {
    id: 'payloadMissile',
    name: 'Payload Missile',
    class: 'aircraft',
    category: 'air',
    move: 'air',
    role: 'frontline',
    model: 'payloadMissile',
    hp: 70,
    armor: 3,
    speed: 5.5,
    turnRate: 2,
    radius: 0.55,
    sight: 8,
    turret: false,
    turretTurnRate: 2,
    weapon: weapon({ name: 'Warhead', range: 0, damage: 0, cooldown: 99, projectile: 'missile' }),
    warhead: { weapon: weapon({ name: 'Payload warhead', range: 1, damage: 150, cooldown: 1, projectile: 'missile', splash: 3.2, pierce: 0.4 }), downed: 0.4, life: 10 },
    capCost: 0,
    wreckTime: 0,
    siege: false,
  },
  // What the Missile Works' silo sends up now and then, a long way.
  siloMissile: {
    id: 'siloMissile',
    name: 'Silo Missile',
    class: 'aircraft',
    category: 'air',
    move: 'air',
    role: 'frontline',
    model: 'siloMissile',
    hp: 120,
    armor: 4,
    speed: 6,
    turnRate: 2,
    radius: 0.7,
    sight: 8,
    turret: false,
    turretTurnRate: 2,
    weapon: weapon({ name: 'Warhead', range: 0, damage: 0, cooldown: 99, projectile: 'missile' }),
    warhead: { weapon: weapon({ name: 'Silo warhead', range: 1, damage: 160, cooldown: 1, projectile: 'missile', splash: 3.5, pierce: 0.4 }), downed: 0.4, life: 20 },
    capCost: 0,
    wreckTime: 0,
    siege: false,
  },
  // Tempest: arcs that jump between enemies, further over water and wet ground (see tempest.ts).
  arcTrooper: {
    id: 'arcTrooper',
    name: 'Arc Trooper',
    class: 'infantry',
    category: 'infantry',
    move: 'foot',
    role: 'frontline',
    model: 'arcTrooper',
    hp: 68,
    armor: 1,
    speed: 1.7,
    turnRate: 6,
    radius: 0.3,
    sight: 14,
    turret: false,
    turretTurnRate: 6,
    weapon: weapon({ name: 'Arc rifle', range: 11, damage: 14, cooldown: 1.7, projectile: 'beam', speed: 90, spread: 0.04, muzzleHeight: 0.4, arcs: { jumps: 2, reach: 3.5, wet: 7, falloff: 0.65 } }),
    wreckTime: 0,
    siege: false,
  },
  capacitorSpider: {
    id: 'capacitorSpider',
    name: 'Capacitor Spider',
    class: 'mech',
    category: 'vehicle',
    move: 'climber',
    role: 'frontline',
    model: 'capacitorSpider',
    hp: 300,
    armor: 5,
    speed: 2.6,
    turnRate: 2.2,
    radius: 1.1,
    sight: 15,
    turret: true,
    turretTurnRate: 3,
    // A walking capacitor bank: it closes in, then lets the whole charge go at every enemy round it at once.
    weapon: weapon({ name: 'Shock discharge', range: 6.5, damage: 40, cooldown: 6, projectile: 'beam', speed: 120, spread: 0, muzzleHeight: 2.6, discharge: { wet: 9, most: 10 } }),
    wreckTime: 18,
    siege: false,
  },
  arcTank: {
    id: 'arcTank',
    name: 'Arc Tank',
    class: 'vehicle',
    category: 'vehicle',
    move: 'tracked',
    role: 'frontline',
    model: 'arcTank',
    hp: 230,
    armor: 6,
    speed: 2.6,
    turnRate: 1.6,
    radius: 1.1,
    sight: 17,
    turret: true,
    turretTurnRate: 2,
    // Bolts that leap from one enemy to the next: deadly to a crowd, weak against armour.
    weapon: weapon({ name: 'Arc projector', range: 13, damage: 20, cooldown: 2.4, projectile: 'beam', speed: 90, spread: 0.03, muzzleHeight: 1.3, arcs: { jumps: 3, reach: 4.5, wet: 9, falloff: 0.7 } }),
    wreckTime: 20,
    siege: false,
  },
  // Breacher: shotguns. Every gun here fires a cone of pellets (see breacher.ts), and the vehicles
  // and walkers carry a long, weak cannon on a mount of their own for what they can't reach.
  breacher: {
    id: 'breacher',
    name: 'Breacher',
    class: 'infantry',
    category: 'infantry',
    move: 'foot',
    role: 'frontline',
    model: 'breacher',
    hp: 30,
    armor: 0,
    speed: 1.7,
    turnRate: 6,
    radius: 0.3,
    sight: 13,
    turret: false,
    turretTurnRate: 6,
    weapon: weapon({ name: 'Shotgun', range: 7, damage: 5.7, cooldown: 1.6, projectile: 'bullet', speed: 60, muzzleHeight: 0.4, pierce: 0.5, pellets: { count: 6, cone: 0.22 } }),
    // A charge thrown at what's in the way: walls and buildings only.
    mounts: [{ weapon: weapon({ name: 'Demolition charge', range: 3, damage: 80, cooldown: 16, projectile: 'shell', speed: 10, splash: 1.2, arc: true, muzzleHeight: 0.4, buildingsOnly: true, steers: 'any' }) }],
    wreckTime: 0,
    siege: false,
  },
  // A boxy armoured van with a roof shotgun that drops a squad of breachers at the fight.
  breacherVan: {
    id: 'breacherVan',
    name: 'Breacher Van',
    class: 'vehicle',
    category: 'vehicle',
    move: 'wheeled',
    role: 'frontline',
    model: 'breacherVan',
    hp: 180,
    armor: 5,
    speed: 3.8,
    turnRate: 2.2,
    radius: 0.95,
    sight: 16,
    turret: true,
    turretTurnRate: 3,
    weapon: weapon({ name: 'Roof shotgun', range: 7, damage: 5.7, cooldown: 1.8, projectile: 'bullet', speed: 60, muzzleHeight: 1.2, pierce: 0.5, pellets: { count: 6, cone: 0.26 } }),
    wreckTime: 18,
    siege: false,
    // It drives right in before letting its squad out, rather than dropping it at the edge of the fight.
    carries: { squad: [{ unit: 'breacher', count: 4 }], every: 55, dropRange: 7 },
  },
  shotgunTank: {
    id: 'shotgunTank',
    name: 'Shotgun Tank',
    class: 'vehicle',
    category: 'vehicle',
    move: 'tracked',
    role: 'frontline',
    model: 'shotgunTank',
    hp: 230,
    armor: 6,
    speed: 2.8,
    turnRate: 1.7,
    radius: 1.1,
    sight: 18,
    turret: true,
    turretTurnRate: 2,
    weapon: weapon({ name: 'Scattergun', range: 9, damage: 7.1, cooldown: 2.5, projectile: 'shell', speed: 50, muzzleHeight: 1.05, pierce: 0.5, pellets: { count: 8, cone: 0.24 } }),
    mounts: [{ weapon: weapon({ name: 'Long cannon', range: 18, damage: 16, cooldown: 4, projectile: 'shell', speed: 45, splash: 0.4, spread: 0.04, muzzleHeight: 1.4 }), mount: 'shotgunTank#cannon', turnRate: 1.8 }],
    wreckTime: 25,
    siege: false,
  },
  // A heavy walker behind a great riot shield that soaks up fire from in front until it breaks.
  shieldWalker: {
    id: 'shieldWalker',
    name: 'Shield Walker',
    class: 'mech',
    category: 'vehicle',
    capCost: 1.5,
    move: 'walker',
    role: 'frontline',
    model: 'shieldWalker',
    hp: 240,
    armor: 5,
    speed: 2.6,
    turnRate: 1.8,
    radius: 1.0,
    sight: 18,
    turret: true,
    turretTurnRate: 2.4,
    weapon: weapon({ name: 'Shotgun arm', range: 8, damage: 7.1, cooldown: 2, projectile: 'shell', speed: 50, muzzleHeight: 2.1, pierce: 0.5, pellets: { count: 7, cone: 0.26 }, targets: 'both' }),
    mounts: [{ weapon: weapon({ name: 'Long cannon', range: 18, damage: 14, cooldown: 4, projectile: 'shell', speed: 45, splash: 0.4, spread: 0.04, muzzleHeight: 2.75 }), mount: 'shieldWalker#cannon', turnRate: 1.8 }],
    // Its shield soaks fire from in front until it breaks; it goes home to mend, and only mended to full and rested
    // does a broken shield come back (see parts.ts).
    parts: [{ at: [0.3, 0], arc: 1.0, direct: true, soak: 0.65, hp: 240, mends: 8 }],
    retreats: { below: 0.35, until: 1, mends: 0.025 },
    wreckTime: 22,
    siege: false,
  },
  // Breacher's super unit: a giant walker with one great shotgun and a long cannon on its back.
  magistrate: {
    id: 'magistrate',
    name: 'Magistrate',
    class: 'mech',
    category: 'super',
    move: 'walker',
    role: 'frontline',
    model: 'magistrate',
    hp: 1500,
    armor: 15,
    speed: 1.5,
    turnRate: 1,
    radius: 1.7,
    sight: 22,
    turret: true,
    turretTurnRate: 1.3,
    weapon: weapon({ name: 'Great shotgun', range: 11, damage: 17.6, cooldown: 2.8, projectile: 'shell', speed: 50, muzzleHeight: 3.3, pierce: 0.5, pellets: { count: 12, cone: 0.3 }, targets: 'both' }),
    mounts: [{ weapon: weapon({ name: 'Long cannon', range: 20, damage: 40, cooldown: 4, projectile: 'shell', speed: 45, splash: 1, spread: 0.04, muzzleHeight: 4.6 }), mount: 'magistrate#cannon', turnRate: 1.4 }],
    wreckTime: 35,
    siege: true,
  },
  // Armsmaster: power-suit infantry, few and strong, each firing every weapon it carries at once.
  powerSuit: {
    id: 'powerSuit',
    name: 'Power Suit',
    class: 'infantry',
    category: 'infantry',
    // Each suit is worth a few soldiers: two and a half infantry slots, so Armsmaster fields few of them.
    capCost: 2.5,
    move: 'foot',
    role: 'frontline',
    model: 'powerSuit',
    hp: 85,
    armor: 2,
    speed: 1.55,
    turnRate: 5,
    radius: 0.38,
    sight: 15,
    turret: false,
    turretTurnRate: 5,
    weapon: weapon({ name: 'Assault rifle', range: 10, damage: 6, cooldown: 1.3, burst: 3, burstGap: 0.1, projectile: 'bullet', speed: 60, spread: 0.07, muzzleHeight: 0.55 }),
    mounts: [
      // A rocket off the back pod, for vehicles, aircraft and buildings: it leaves infantry to the rifle and halberd.
      { weapon: weapon({ name: 'Rocket pod', range: 11, damage: 36, cooldown: 7, projectile: 'missile', speed: 24, splash: 0.5, spread: 0.06, muzzleHeight: 0.75, targets: 'both', notFoot: true }) },
      // The halberd steers against anything on foot: the suit walks into enemy infantry and cuts it down.
      { weapon: weapon({ name: 'Halberd', range: 0.8, damage: 16, cooldown: 1.3, projectile: 'shell', speed: 1, muzzleHeight: 0.6, steers: 'foot', melee: { style: 'swing', lunge: 0.8, knock: 0.5, sweep: 0.9, sweepMost: 2, charge: 1.3 } }), turnRate: 6 },
    ],
    wreckTime: 0,
    siege: false,
  },
  // A hovering armoured carrier: its twin autocannon is Armsmaster's tank gun and its flak, and it drops a squad of power suits.
  agravApc: {
    id: 'agravApc',
    name: 'Agrav APC',
    class: 'vehicle',
    category: 'vehicle',
    move: 'hover',
    role: 'frontline',
    model: 'agravApc',
    hp: 220,
    armor: 7,
    speed: 3.6,
    turnRate: 2,
    radius: 1.15,
    sight: 18,
    turret: true,
    turretTurnRate: 2.6,
    weapon: weapon({ name: 'Twin autocannon', range: 14, damage: 11, cooldown: 1.6, burst: 2, burstGap: 0.12, projectile: 'shell', speed: 50, splash: 0.6, spread: 0.06, muzzleHeight: 1.0, targets: 'both', pierce: 0.2 }),
    wreckTime: 20,
    siege: false,
    carries: { squad: [{ unit: 'powerSuit', count: 3 }], every: 60 },
  },
  // Armsmaster's back line: a slim hover skiff with a long rail gun that hangs back and picks at the enemy from range.
  railSkiff: {
    id: 'railSkiff',
    name: 'Rail Skiff',
    class: 'vehicle',
    category: 'vehicle',
    move: 'hover',
    role: 'artillery',
    model: 'railSkiff',
    hp: 140,
    armor: 3,
    speed: 3.2,
    turnRate: 2.2,
    radius: 0.85,
    sight: 20,
    turret: true,
    turretTurnRate: 1.8,
    weapon: weapon({ name: 'Rail gun', range: 22, damage: 30, cooldown: 4.5, projectile: 'bullet', speed: 120, spread: 0.02, muzzleHeight: 0.8, pierce: 0.4, tracer: true }),
    wreckTime: 15,
    siege: false,
  },
  // Drops a squad of power suits into the fight from the air, then flies home for the next.
  dropship: {
    id: 'dropship',
    name: 'Dropship',
    class: 'aircraft',
    category: 'air',
    // A small fleet of its own, so drops stay a small part of the army.
    fleet: 2,
    move: 'air',
    role: 'frontline',
    model: 'dropship',
    hp: 260,
    armor: 4,
    speed: 4.4,
    turnRate: 1.6,
    radius: 1.3,
    sight: 20,
    turret: true,
    turretTurnRate: 3,
    weapon: weapon({ name: 'Door gun', range: 12, damage: 5, cooldown: 1.2, burst: 4, burstGap: 0.08, projectile: 'bullet', speed: 60, spread: 0.08, muzzleHeight: 0, targets: 'both' }),
    wreckTime: 10,
    siege: false,
    ammo: 10,
    carries: { squad: [{ unit: 'powerSuit', count: 3 }], every: 0, home: true },
  },
  // Armsmaster's super unit: a giant power suit that runs into the enemy and soaks the fire,
  // cutting with a great halberd, a cannon on one shoulder and rockets on the other.
  paragon: {
    id: 'paragon',
    name: 'Paragon',
    class: 'mech',
    category: 'super',
    move: 'walker',
    role: 'frontline',
    model: 'paragon',
    hp: 1150,
    armor: 14,
    speed: 1.8,
    turnRate: 1.1,
    radius: 1.6,
    sight: 22,
    turret: true,
    turretTurnRate: 1.4,
    weapon: weapon({ name: 'Great halberd', range: 1.4, damage: 70, cooldown: 2.4, projectile: 'shell', speed: 1, muzzleHeight: 3, pierce: 0.35, melee: { style: 'swing', lunge: 1.4, knock: 1.6, sweep: 1.4, sweepMost: 4, charge: 1.4 } }),
    mounts: [
      { weapon: weapon({ name: 'Shoulder cannon', range: 15, damage: 34, cooldown: 2.4, burst: 2, burstGap: 0.2, projectile: 'shell', speed: 40, splash: 1, spread: 0.05, muzzleHeight: 4.7 }), mount: 'paragon#cannon', turnRate: 1.6 },
      { weapon: weapon({ name: 'Rocket pod', range: 16, damage: 28, cooldown: 4.5, burst: 3, burstGap: 0.15, projectile: 'missile', speed: 26, splash: 1, spread: 0.08, muzzleHeight: 4, targets: 'both' }), mount: 'paragon#rockets', turnRate: 1.6 },
    ],
    wreckTime: 35,
    siege: false,
  },
  // Overwatch: sniper drones high over the field fire from far off at whatever its ground spotter teams can see.
  // A spotter team's soldier: a carbine for show, a rangefinder on a tripod and a radio. It spots for the drones (DoctrineDef.spotters).
  spotter: {
    id: 'spotter',
    name: 'Spotter',
    class: 'infantry',
    category: 'infantry',
    move: 'foot',
    role: 'support',
    model: 'spotter',
    // It creeps along a couple of steps behind the riflemen, one to a frontline unit, rather than leading.
    escorts: { alone: true, trail: 2 },
    hp: 30,
    armor: 0,
    speed: 1.7,
    turnRate: 6,
    radius: 0.3,
    // Sharp-eyed: it sees a little further than a trooper, and spots for the drones out to that.
    sight: 17,
    turret: false,
    turretTurnRate: 6,
    weapon: weapon({ name: 'Carbine', range: 9, damage: 3, cooldown: 1.4, burst: 3, burstGap: 0.12, projectile: 'bullet', speed: 60, spread: 0.08, muzzleHeight: 0.5 }),
    wreckTime: 0,
    siege: false,
  },
  // A sniper drone: hangs high over the field and fires a long rifle at what a spotter sees; on its own it sees only what's under it, so it has to come closer.
  sniperDrone: {
    id: 'sniperDrone',
    name: 'Sniper Drone',
    class: 'aircraft',
    category: 'air',
    move: 'air',
    role: 'frontline',
    model: 'sniperDrone',
    hp: 110,
    armor: 2,
    speed: 3.4,
    turnRate: 2.4,
    radius: 0.95,
    sight: 11,
    turret: true,
    turretTurnRate: 2.4,
    // Its muzzleHeight sets how tall its body is to shots (lineOfFire.unitHeight).
    weapon: weapon({ name: 'Long rifle', range: 27, damage: 28, cooldown: 3.6, projectile: 'bullet', speed: 110, spread: 0.012, muzzleHeight: 0.3, pierce: 0.3 }),
    keepsUp: 30,
    hangs: true,
    altitude: 9,
    wreckTime: 8,
    siege: false,
  },
  // A strider with a telescope for a cockpit: a short gun makes it walk right up with the line, where it spots for the drones.
  watchStrider: {
    id: 'watchStrider',
    name: 'Watch Strider',
    class: 'mech',
    category: 'vehicle',
    move: 'walker',
    role: 'frontline',
    model: 'watchStrider',
    hp: 120,
    armor: 3,
    speed: 3.3,
    turnRate: 3,
    radius: 0.8,
    sight: 18,
    turret: true,
    turretTurnRate: 4,
    weapon: weapon({ name: 'Short cannon', range: 9, damage: 14, cooldown: 1.2, burst: 2, burstGap: 0.12, projectile: 'bullet', speed: 55, splash: 0.4, spread: 0.06, muzzleHeight: 1.35 }),
    wreckTime: 18,
    siege: false,
  },
  // Overwatch's super unit: a tall walker with a great optic for a head, which sees far enough for its own heavy rifle.
  eye: {
    id: 'eye',
    name: 'The Eye',
    class: 'mech',
    category: 'super',
    move: 'walker',
    role: 'frontline',
    model: 'eye',
    hp: 1000,
    armor: 12,
    speed: 1.7,
    turnRate: 1.1,
    radius: 1.5,
    sight: 30,
    turret: true,
    turretTurnRate: 1.4,
    weapon: weapon({ name: 'Heavy rifle', range: 29, damage: 78, cooldown: 3.4, projectile: 'bullet', speed: 120, spread: 0.012, muzzleHeight: 5.2, pierce: 0.5 }),
    mounts: [{ weapon: weapon({ name: 'Point guns', range: 12, damage: 6, cooldown: 1.1, burst: 4, burstGap: 0.08, projectile: 'bullet', speed: 60, spread: 0.08, muzzleHeight: 3.2, targets: 'both' }), mount: 'eye#guns', turnRate: 3 }],
    wreckTime: 35,
    siege: false,
  },
  // Pivot: units that change shape (see pivot.ts). Each mode is a unit type of its own, joined by `modes`.
  // Troopers with mantis blades on their forearms, for whatever gets right up to them.
  mantisTrooper: {
    id: 'mantisTrooper',
    name: 'Mantis Trooper',
    class: 'infantry',
    category: 'infantry',
    move: 'foot',
    role: 'frontline',
    model: 'mantisTrooper',
    hp: 28,
    armor: 0,
    speed: 1.65,
    turnRate: 6,
    radius: 0.3,
    sight: 14,
    turret: false,
    turretTurnRate: 6,
    weapon: rifle,
    // The blades steer against anything on foot (WeaponDef.steers): the trooper closes with enemy infantry and lunges in.
    mounts: [{ weapon: weapon({ name: 'Mantis blades', range: 0.7, damage: 9, cooldown: 1, projectile: 'shell', speed: 1, muzzleHeight: 0.4, steers: 'foot', melee: { style: 'swing', lunge: 1.2, sweep: 0.6, sweepMost: 1 } }), turnRate: 8 }],
    wreckTime: 0,
    siege: false,
  },
  // An AT trooper with an implanted rocket pod on its shoulder, folded down until it fires.
  shoulderTrooper: {
    id: 'shoulderTrooper',
    name: 'Shoulder Rocketeer',
    class: 'infantry',
    category: 'infantry',
    move: 'foot',
    role: 'frontline',
    model: 'shoulderTrooper',
    hp: 20,
    armor: 0,
    speed: 1.6,
    turnRate: 6,
    radius: 0.3,
    sight: 14,
    turret: false,
    turretTurnRate: 6,
    // An implanted pod on the shoulder that folds up and fires three small rockets in a burst, then folds away.
    // Shaped charges (pierce 0.5): three small hits lose to armour three times, so each goes half through it.
    weapon: { ...rocketLauncher, name: 'Shoulder pod', damage: 15, cooldown: 4.8, burst: 3, burstGap: 0.25, spread: 0.08, pierce: 0.5 },
    wreckTime: 0,
    siege: false,
  },
  // A battle tank that plants itself and unfolds into a siege gun: twice the reach, no movement, heavier armour.
  siegeTank: {
    id: 'siegeTank',
    name: 'Siege Tank',
    class: 'vehicle',
    category: 'vehicle',
    move: 'tracked',
    role: 'frontline',
    model: 'siegeTank',
    hp: 240,
    armor: 6,
    speed: 2.5,
    turnRate: 1.6,
    radius: 1.1,
    sight: 18,
    turret: true,
    turretTurnRate: 1.8,
    weapon: weapon({ name: 'Cannon', range: 15, damage: 45, cooldown: 3, projectile: 'shell', speed: 32, splash: 1.3, spread: 0.05, muzzleHeight: 1 }),
    modes: { to: 'siegeTankPlanted', time: 2.5, hold: 8, kind: 'siege', pose: 0 },
    wreckTime: 25,
    siege: false,
  },
  siegeTankPlanted: {
    id: 'siegeTankPlanted',
    name: 'Siege Tank (planted)',
    class: 'vehicle',
    category: 'vehicle',
    move: 'tracked',
    role: 'frontline',
    model: 'siegeTankPlanted',
    hp: 240,
    armor: 9,
    speed: 0,
    turnRate: 0,
    radius: 1.2,
    sight: 18,
    turret: true,
    turretTurnRate: 1.2,
    // Lobbed, so it reaches over what's between: past its crew's sight, it fires at what a scout copter or an ally sees.
    weapon: weapon({ name: 'Siege gun', range: 28, minRange: 6, damage: 72, cooldown: 4, projectile: 'shell', speed: 26, splash: 2, spread: 0.04, arc: true, muzzleHeight: 1.4 }),
    modes: { to: 'siegeTank', time: 2.5, hold: 8, kind: 'siege', pose: 1 },
    wreckTime: 25,
    siege: false,
  },
  // A walker that folds into a jet to cross the field, and lands again to fight.
  walkerJet: {
    id: 'walkerJet',
    name: 'Walker-Jet',
    class: 'mech',
    category: 'vehicle',
    move: 'walker',
    role: 'frontline',
    model: 'walkerJet',
    hp: 170,
    armor: 4,
    speed: 2.6,
    turnRate: 2.6,
    radius: 0.9,
    sight: 18,
    turret: true,
    turretTurnRate: 3,
    weapon: weapon({ name: 'Autocannon', range: 13, damage: 12, cooldown: 1.2, burst: 3, burstGap: 0.1, projectile: 'bullet', speed: 55, splash: 0.5, spread: 0.07, muzzleHeight: 1.5, targets: 'both' }),
    modes: { to: 'walkerJetFlying', time: 1.2, hold: 6, kind: 'jet', pose: 0 },
    wreckTime: 18,
    siege: false,
  },
  walkerJetFlying: {
    id: 'walkerJetFlying',
    name: 'Walker-Jet (flying)',
    class: 'aircraft',
    category: 'vehicle',
    move: 'air',
    role: 'frontline',
    model: 'walkerJetFlying',
    hp: 170,
    armor: 2,
    speed: 7,
    turnRate: 1.6,
    radius: 0.9,
    sight: 20,
    turret: false,
    turretTurnRate: 2,
    weapon: weapon({ name: 'Wing guns', range: 10, damage: 5, cooldown: 1, burst: 4, burstGap: 0.08, projectile: 'bullet', speed: 60, spread: 0.08, muzzleHeight: 0.2 }),
    cruises: true,
    glides: 3,
    modes: { to: 'walkerJet', time: 1.2, hold: 6, kind: 'jet', pose: 1 },
    wreckTime: 18,
    siege: false,
  },
  // Pivot's APC: rolls fast on wheels with its squad inside, and stands up on short legs near the fight. Its flak gun is Pivot's anti-air.
  pivotApc: {
    id: 'pivotApc',
    name: 'Strider APC',
    class: 'vehicle',
    category: 'vehicle',
    move: 'wheeled',
    role: 'frontline',
    model: 'pivotApc',
    hp: 200,
    armor: 5,
    speed: 3.8,
    turnRate: 2.2,
    radius: 1.05,
    sight: 18,
    turret: true,
    turretTurnRate: 2.6,
    weapon: weapon({ name: 'Flak gun', range: 14, damage: 9, cooldown: 2.2, burst: 4, burstGap: 0.14, projectile: 'shell', speed: 42, splash: 1.2, spread: 0.11, muzzleHeight: 1.3, targets: 'both' }),
    carries: { squad: [{ unit: 'mantisTrooper', count: 3 }, { unit: 'shoulderTrooper', count: 1 }], every: 60 },
    modes: { to: 'pivotApcLegs', time: 1.5, hold: 6, kind: 'legs', pose: 0 },
    wreckTime: 20,
    siege: false,
  },
  pivotApcLegs: {
    id: 'pivotApcLegs',
    name: 'Strider APC (on legs)',
    class: 'vehicle',
    category: 'vehicle',
    move: 'walker',
    role: 'frontline',
    model: 'pivotApcLegs',
    hp: 200,
    armor: 6,
    speed: 2.1,
    turnRate: 2.4,
    radius: 1.05,
    sight: 18,
    turret: true,
    turretTurnRate: 2.6,
    weapon: weapon({ name: 'Flak gun', range: 14, damage: 9, cooldown: 2.2, burst: 4, burstGap: 0.14, projectile: 'shell', speed: 42, splash: 1.2, spread: 0.11, muzzleHeight: 1.7, targets: 'both' }),
    carries: { squad: [{ unit: 'mantisTrooper', count: 3 }, { unit: 'shoulderTrooper', count: 1 }], every: 60 },
    modes: { to: 'pivotApc', time: 1.5, hold: 6, kind: 'legs', pose: 1 },
    wreckTime: 20,
    siege: false,
  },
  // Pivot's super unit: a great walker that folds down onto the tracks on its feet and drives as a tank.
  janus: {
    id: 'janus',
    name: 'Janus',
    class: 'mech',
    category: 'super',
    move: 'walker',
    role: 'frontline',
    model: 'janus',
    hp: 1250,
    armor: 15,
    speed: 1.5,
    turnRate: 1.1,
    radius: 1.7,
    sight: 22,
    turret: true,
    turretTurnRate: 1.4,
    weapon: weapon({ name: 'Twin cannons', range: 16, damage: 48, cooldown: 2.8, burst: 2, burstGap: 0.2, projectile: 'shell', speed: 36, splash: 1.4, spread: 0.05, muzzleHeight: 3.6 }),
    mounts: [{ weapon: weapon({ name: 'Flak pods', range: 14, damage: 8, cooldown: 1.6, burst: 4, burstGap: 0.1, projectile: 'shell', speed: 42, splash: 1, spread: 0.1, muzzleHeight: 4.6, targets: 'both' }), mount: 'janus#flak', turnRate: 2.6 }],
    modes: { to: 'janusTank', time: 2, hold: 14, kind: 'stance', pose: 0 },
    wreckTime: 35,
    siege: false,
  },
  janusTank: {
    id: 'janusTank',
    name: 'Janus (tank)',
    class: 'mech',
    category: 'super',
    move: 'tracked',
    role: 'frontline',
    model: 'janusTank',
    hp: 1250,
    armor: 18,
    speed: 2.7,
    turnRate: 1,
    radius: 1.8,
    sight: 22,
    turret: true,
    turretTurnRate: 1.2,
    // Steadied on the low hull, the cannons fire heavier, armour-piercing rounds: the shape for fighting vehicles.
    weapon: weapon({ name: 'Twin AP cannons', range: 18, damage: 56, cooldown: 2.8, burst: 2, burstGap: 0.2, projectile: 'shell', speed: 40, splash: 0.8, spread: 0.04, muzzleHeight: 1.8, pierce: 0.5 }),
    modes: { to: 'janus', time: 2, hold: 14, kind: 'stance', pose: 1 },
    wreckTime: 35,
    siege: false,
  },
  hoseTruck: {
    id: 'hoseTruck',
    name: 'Hose Truck',
    class: 'vehicle',
    category: 'vehicle',
    move: 'wheeled',
    role: 'frontline',
    model: 'hoseTruck',
    hp: 200,
    armor: 4,
    speed: 2.8,
    turnRate: 2.2,
    radius: 1.0,
    sight: 16,
    turret: true,
    turretTurnRate: 2,
    // A weakened Lodestar coilgun on the turret: its only answer to armour besides AT troopers.
    weapon: weapon({ name: 'Light coilgun', range: 15, damage: 32, cooldown: 3.4, projectile: 'shell', speed: 80, spread: 0.03, muzzleHeight: 1.4, pierce: 0.45, tracer: true }),
    // And a water cannon that soaks the ground round what it's aiming at, so the arcs jump further.
    mounts: [{ weapon: weapon({ name: 'Water cannon', range: 12, damage: 1, cooldown: 1.2, projectile: 'frost', speed: 16, splash: 1.6, spread: 0.12, arc: true, muzzleHeight: 1.6, soaks: 2.2 }), mount: 'hoseTruck#hose', turnRate: 3 }],
    wreckTime: 15,
    siege: false,
  },
  thunderhead: {
    id: 'thunderhead',
    name: 'Thunderhead',
    class: 'aircraft',
    category: 'super',
    move: 'air',
    role: 'frontline',
    model: 'thunderhead',
    hp: 1200,
    armor: 10,
    speed: 1.5,
    turnRate: 0.8,
    radius: 2.4,
    sight: 22,
    turret: true,
    turretTurnRate: 2,
    // A storm bomber: it rains on the ground below from its spray booms and strikes with lightning that leaps through the wet. Its muzzleHeight sets how tall its body is to shots (lineOfFire.unitHeight).
    weapon: weapon({ name: 'Lightning', range: 14, damage: 40, cooldown: 3.2, projectile: 'beam', speed: 120, spread: 0.02, muzzleHeight: 1, arcs: { jumps: 3, reach: 5, wet: 11, falloff: 0.75 } }),
    rains: { radius: 7, rate: 1.2 },
    keepsUp: 14,
    glides: 3.2,
    cruises: true,
    wreckTime: 20,
    siege: true,
  },
  // Railhead: trains on track its layers put down in the battle (see railhead.ts, segments.ts).
  trackLayer: {
    id: 'trackLayer',
    name: 'Track Layer',
    class: 'vehicle',
    category: 'vehicle',
    move: 'wheeled',
    role: 'frontline',
    model: 'trackLayer',
    hp: 150,
    armor: 3,
    speed: 3,
    turnRate: 2.4,
    radius: 0.9,
    sight: 14,
    turret: false,
    turretTurnRate: 2.4,
    weapon: weapon({ name: 'Cab machine gun', range: 10, damage: 4, cooldown: 1.2, burst: 3, burstGap: 0.1, projectile: 'bullet', speed: 60, spread: 0.08, muzzleHeight: 1.2 }),
    // Put out by the rail yard, not built: it takes no cap.
    capCost: 0,
    wreckTime: 12,
    siege: false,
  },
  warTrain: {
    id: 'warTrain',
    name: 'War Train',
    class: 'vehicle',
    category: 'vehicle',
    move: 'tracked',
    role: 'frontline',
    model: 'locomotive',
    hp: 520,
    armor: 11,
    speed: 3.4,
    turnRate: 3,
    radius: 1.2,
    sight: 20,
    turret: true,
    turretTurnRate: 1.8,
    weapon: weapon({ name: 'Locomotive gun', range: 18, damage: 34, cooldown: 3, projectile: 'shell', speed: 44, splash: 0.6, spread: 0.05, muzzleHeight: 1.6, pierce: 0.3 }),
    chain: { cars: ['gunCar', 'troopCar', 'flakCar'], spacing: 3.3, track: true },
    rides: true,
    capCost: 2.5,
    wreckTime: 30,
    siege: false,
  },
  artilleryTrain: {
    id: 'artilleryTrain',
    name: 'Artillery Train',
    class: 'vehicle',
    category: 'vehicle',
    move: 'tracked',
    role: 'artillery',
    model: 'locomotive',
    hp: 480,
    armor: 11,
    speed: 3.4,
    turnRate: 3,
    radius: 1.2,
    sight: 20,
    turret: true,
    turretTurnRate: 1.8,
    weapon: weapon({ name: 'Locomotive gun', range: 18, damage: 34, cooldown: 3, projectile: 'shell', speed: 44, splash: 0.6, spread: 0.05, muzzleHeight: 1.6, pierce: 0.3 }),
    chain: { cars: ['artilleryCar', 'artilleryCar'], spacing: 3.3, track: true },
    rides: true,
    capCost: 2.5,
    wreckTime: 30,
    siege: false,
  },
  gunCar: {
    id: 'gunCar',
    name: 'Gun Car',
    class: 'vehicle',
    category: 'vehicle',
    move: 'tracked',
    role: 'frontline',
    model: 'gunCar',
    hp: 360,
    armor: 10,
    speed: 3.4,
    turnRate: 3,
    radius: 1.2,
    sight: 18,
    turret: true,
    turretTurnRate: 1.8,
    weapon: weapon({ name: 'Twin cannons', range: 17, damage: 24, cooldown: 2.6, burst: 2, burstGap: 0.25, projectile: 'shell', speed: 44, splash: 0.4, spread: 0.06, muzzleHeight: 1.5, pierce: 0.2 }),
    capCost: 0,
    wreckTime: 25,
    siege: false,
  },
  flakCar: {
    id: 'flakCar',
    name: 'Flak Car',
    class: 'vehicle',
    category: 'vehicle',
    move: 'tracked',
    role: 'frontline',
    model: 'flakCar',
    hp: 300,
    armor: 8,
    speed: 3.4,
    turnRate: 3,
    radius: 1.2,
    sight: 20,
    turret: true,
    turretTurnRate: 2.5,
    weapon: weapon({ name: 'Flak autocannons', range: 19, damage: 9, cooldown: 0.7, burst: 3, burstGap: 0.1, projectile: 'bullet', speed: 70, splash: 0.6, spread: 0.06, muzzleHeight: 1.5, targets: 'both' }),
    capCost: 0,
    wreckTime: 25,
    siege: false,
  },
  troopCar: {
    id: 'troopCar',
    name: 'Troop Car',
    class: 'vehicle',
    category: 'vehicle',
    move: 'tracked',
    role: 'frontline',
    model: 'troopCar',
    hp: 340,
    armor: 9,
    speed: 3.4,
    turnRate: 3,
    radius: 1.2,
    sight: 16,
    turret: true,
    turretTurnRate: 3,
    weapon: weapon({ name: 'Firing slits', range: 12, damage: 5, cooldown: 1.1, burst: 3, burstGap: 0.1, projectile: 'bullet', speed: 60, spread: 0.08, muzzleHeight: 1.2 }),
    drops: { unit: 'trooper', count: 4, every: 45 },
    capCost: 0,
    wreckTime: 25,
    siege: false,
  },
  artilleryCar: {
    id: 'artilleryCar',
    name: 'Artillery Car',
    class: 'vehicle',
    category: 'vehicle',
    move: 'tracked',
    role: 'artillery',
    model: 'artilleryCar',
    hp: 280,
    armor: 8,
    speed: 3.4,
    turnRate: 3,
    radius: 1.2,
    sight: 16,
    turret: true,
    turretTurnRate: 1.2,
    weapon: weapon({ name: 'Rail howitzer', range: 30, minRange: 8, damage: 42, cooldown: 6, projectile: 'artillery', speed: 22, splash: 2, spread: 0.1, arc: true, muzzleHeight: 1.6 }),
    capCost: 0,
    wreckTime: 25,
    siege: true,
  },
  railwayGun: {
    id: 'railwayGun',
    name: 'Railway Gun',
    class: 'vehicle',
    category: 'super',
    move: 'tracked',
    role: 'artillery',
    model: 'railwayGun',
    hp: 1300,
    armor: 14,
    speed: 2.4,
    turnRate: 3,
    radius: 1.5,
    sight: 24,
    turret: true,
    turretTurnRate: 0.6,
    // The great gun: it stops and fires, a long way, slowly.
    weapon: weapon({ name: 'Great gun', range: 44, minRange: 10, damage: 150, cooldown: 9, projectile: 'artillery', speed: 26, splash: 3.2, spread: 0.08, arc: true, muzzleHeight: 2.4, pierce: 0.4 }),
    chain: { cars: ['tender'], spacing: 3.6, track: true },
    rides: true,
    wreckTime: 40,
    siege: true,
  },
  tender: {
    id: 'tender',
    name: 'Railway Gun Locomotive',
    class: 'vehicle',
    category: 'vehicle',
    move: 'tracked',
    role: 'frontline',
    model: 'tender',
    hp: 600,
    armor: 12,
    speed: 2.4,
    turnRate: 3,
    radius: 1.2,
    sight: 16,
    turret: true,
    turretTurnRate: 3,
    weapon: weapon({ name: 'Cab machine guns', range: 13, damage: 6, cooldown: 1.1, burst: 3, burstGap: 0.1, projectile: 'bullet', speed: 60, spread: 0.08, muzzleHeight: 1.5, targets: 'both' }),
    capCost: 0,
    wreckTime: 30,
    siege: false,
  },
  harpoonTruck: {
    id: 'harpoonTruck',
    name: 'Harpoon Truck',
    class: 'vehicle',
    category: 'vehicle',
    move: 'wheeled',
    role: 'frontline',
    model: 'harpoonTruck',
    hp: 170,
    armor: 3,
    speed: 3.1,
    turnRate: 2.4,
    radius: 0.9,
    sight: 17,
    turret: true,
    turretTurnRate: 3,
    // A harpoon on a cable: it pins the vehicle it lands in for the boarders.
    weapon: weapon({ name: 'Harpoon gun', range: 13, damage: 35, cooldown: 6, projectile: 'arrow', speed: 28, spread: 0.04, muzzleHeight: 1.6, pierce: 0.3, harpoon: 6 }),
    // Half a vehicle slot (the vehicles it helps take count in full).
    capCost: 0.5,
    wreckTime: 15,
    siege: false,
  },
  // Corsair's one boat: a light gunboat with a bow gun, from a dock on a shore near its base. It takes nothing.
  gunboat: {
    id: 'gunboat',
    name: 'Gunboat',
    class: 'vehicle',
    category: 'vehicle',
    move: 'naval',
    role: 'frontline',
    model: 'gunboat',
    hp: 160,
    armor: 3,
    speed: 3.6,
    turnRate: 1.5,
    radius: 1,
    sight: 22,
    turret: true,
    turretTurnRate: 2.2,
    weapon: weapon({ name: 'Bow gun', range: 14, damage: 14, cooldown: 1.8, projectile: 'shell', speed: 40, splash: 0.6, spread: 0.06, muzzleHeight: 0.8 }),
    wreckTime: 15,
    siege: false,
  },
  // Corsair: a fast open buggy that runs a boarding crew in beside a vehicle they can take.
  boardingBuggy: {
    id: 'boardingBuggy',
    name: 'Boarding Buggy',
    class: 'vehicle',
    category: 'vehicle',
    capCost: 0.5,
    move: 'wheeled',
    role: 'support',
    // Behind the harpoon trucks, out of the worst of it, until something is pinned or hurt enough to take.
    escorts: { alone: true, trail: 4, follows: ['harpoonTruck'] },
    model: 'boardingBuggy',
    hp: 110,
    armor: 2,
    speed: 5,
    turnRate: 3.5,
    radius: 0.7,
    sight: 20,
    turret: true,
    turretTurnRate: 6,
    weapon: weapon({ name: 'Swivel gun', range: 9, damage: 5, cooldown: 1, burst: 3, burstGap: 0.1, projectile: 'bullet', speed: 60, spread: 0.08, muzzleHeight: 0.9 }),
    wreckTime: 12,
    siege: false,
    carries: { squad: [{ unit: 'boarder', count: 3 }], every: 0, boarding: true },
  },
  galleon: {
    id: 'galleon',
    name: 'Galleon',
    class: 'mech',
    category: 'super',
    move: 'walker',
    role: 'frontline',
    model: 'galleon',
    hp: 1500,
    armor: 14,
    speed: 1.5,
    turnRate: 0.7,
    radius: 2.1,
    sight: 21,
    turret: true,
    turretTurnRate: 1,
    // A broadside of cannon from its deck, and a boarding party over the rail every so often.
    weapon: weapon({ name: 'Deck cannons', range: 17, damage: 46, cooldown: 3.6, burst: 4, burstGap: 0.15, projectile: 'shell', speed: 32, splash: 1.2, spread: 0.08, muzzleHeight: 4.1 }),
    carries: { squad: [{ unit: 'boarder', count: 4 }], every: 45 },
    wreckTime: 35,
    siege: true,
  },
  // Rime: frost (see frost.ts).
  cryoTrooper: {
    id: 'cryoTrooper',
    name: 'Cryo Trooper',
    class: 'infantry',
    category: 'infantry',
    move: 'foot',
    role: 'frontline',
    model: 'cryoTrooper',
    hp: 52,
    armor: 1,
    speed: 1.7,
    turnRate: 6,
    radius: 0.3,
    sight: 13,
    turret: false,
    turretTurnRate: 6,
    weapon: weapon({ name: 'Cryo sprayer', range: 9, damage: 7, cooldown: 1.4, burst: 3, burstGap: 0.1, projectile: 'frost', speed: 22, splash: 0.8, spread: 0.08, muzzleHeight: 0.4, frost: 1.5 }),
    wreckTime: 0,
    siege: false,
  },
  freezerTruck: {
    id: 'freezerTruck',
    name: 'Freezer Truck',
    class: 'vehicle',
    category: 'vehicle',
    move: 'wheeled',
    role: 'artillery',
    model: 'freezerTruck',
    hp: 130,
    armor: 3,
    speed: 3.2,
    turnRate: 2.4,
    radius: 0.9,
    sight: 18,
    turret: true,
    turretTurnRate: 2.5,
    // Lobs canisters of coolant that burst into a wide white patch: the shard tanks' work is done on it,
    // so it freezes what they're shooting at.
    weapon: weapon({ name: 'Frost mortar', range: 19, minRange: 4, damage: 14, cooldown: 3.4, projectile: 'frost', speed: 16, splash: 3.2, spread: 0.08, arc: true, muzzleHeight: 1.2, frost: 6, assists: 22 }),
    wreckTime: 15,
    siege: false,
  },
  shardTank: {
    id: 'shardTank',
    name: 'Shard Tank',
    class: 'vehicle',
    category: 'vehicle',
    move: 'tracked',
    role: 'frontline',
    model: 'shardTank',
    hp: 220,
    armor: 6,
    speed: 2.7,
    turnRate: 1.7,
    radius: 1.05,
    sight: 18,
    turret: true,
    turretTurnRate: 2,
    weapon: weapon({ name: 'Shard cannon', range: 15, damage: 40, cooldown: 2.6, projectile: 'shell', speed: 40, splash: 0.7, spread: 0.05, muzzleHeight: 1, shatter: 1.8, frost: 0.5 }),
    wreckTime: 25,
    siege: false,
  },
  glacier: {
    id: 'glacier',
    name: 'Glacier',
    class: 'mech',
    category: 'super',
    move: 'walker',
    role: 'frontline',
    model: 'glacier',
    hp: 1150,
    armor: 20,
    speed: 1.25,
    turnRate: 0.8,
    radius: 2,
    sight: 22,
    turret: true,
    turretTurnRate: 1,
    weapon: weapon({ name: 'Shard cannons', range: 18, damage: 44, cooldown: 4, burst: 2, burstGap: 0.3, projectile: 'shell', speed: 40, splash: 1.3, spread: 0.06, muzzleHeight: 3, shatter: 1.8, frost: 2 }),
    // The cold rolls off it: everything round it walks on ice.
    chill: { radius: 7, rate: 1.2 },
    wreckTime: 35,
    siege: true,
  },
  // Sabre: blade mechs. Each fights hand to hand with its main weapon and carries a gun
  // on a mount of its own, so it isn't helpless across a river or a tight crossing.
  duelist: {
    id: 'duelist',
    name: 'Duelist',
    class: 'mech',
    category: 'vehicle',
    // Little mechs: two to a vehicle slot, so Sabre fields packs of them instead of rifle squads.
    capCost: 0.5,
    move: 'walker',
    role: 'frontline',
    model: 'duelist',
    hp: 80,
    armor: 2,
    speed: 3.9,
    turnRate: 3.4,
    radius: 0.65,
    sight: 16,
    turret: true,
    turretTurnRate: 5,
    weapon: weapon({ name: 'Arm blade', range: 0.6, damage: 16, cooldown: 1.1, projectile: 'shell', speed: 1, muzzleHeight: 1.2, melee: { style: 'swing', lunge: 1, knock: 0.4, sweep: 0.9, sweepMost: 2, charge: 1.5 } }),
    mounts: [{ weapon: weapon({ name: 'Arm cannon', range: 10, damage: 4, cooldown: 1.3, burst: 3, burstGap: 0.1, projectile: 'bullet', speed: 60, spread: 0.08, muzzleHeight: 1.22, targets: 'both' }), mount: 'duelist#gun', turnRate: 5 }],
    wreckTime: 15,
    siege: false,
  },
  // A heavy tank whose turret is a great axe arm: it swings round with the turret and sweeps
  // across whatever it's up against. A machine gun in the hull does the ranged work.
  reaver: {
    id: 'reaver',
    name: 'Reaver',
    class: 'vehicle',
    category: 'vehicle',
    // A heavy: one and a half vehicle slots.
    capCost: 1.5,
    move: 'tracked',
    role: 'frontline',
    model: 'reaver',
    hp: 340,
    armor: 9,
    speed: 2.6,
    turnRate: 1.7,
    radius: 1.25,
    sight: 18,
    turret: true,
    turretTurnRate: 2.4,
    weapon: weapon({ name: 'Axe arm', range: 1.3, damage: 58, cooldown: 2.3, projectile: 'shell', speed: 1, muzzleHeight: 1.35, pierce: 0.4, melee: { style: 'swing', lunge: 1.2, knock: 1.4, sweep: 1.2, sweepMost: 3, charge: 1.35 } }),
    mounts: [{ weapon: weapon({ name: 'Hull machine gun', range: 11, damage: 5, cooldown: 1.2, burst: 4, burstGap: 0.09, projectile: 'bullet', speed: 60, spread: 0.07, muzzleHeight: 1.2, targets: 'both' }), mount: 'reaver#mg', turnRate: 3.5 }],
    wreckTime: 25,
    siege: false,
  },
  colossus: {
    id: 'colossus',
    name: 'Colossus',
    class: 'mech',
    category: 'super',
    move: 'walker',
    role: 'frontline',
    model: 'colossus',
    hp: 1250,
    armor: 20,
    speed: 1.4,
    turnRate: 0.9,
    radius: 2,
    sight: 22,
    turret: true,
    turretTurnRate: 1.1,
    // Hammers down round itself: everything close goes flying.
    weapon: weapon({ name: 'Hammer fists', range: 1.2, damage: 95, cooldown: 2.6, projectile: 'shell', speed: 1, muzzleHeight: 3.5, pierce: 0.3, melee: { style: 'stomp', lunge: 1.5, knock: 2.2, sweep: 3.14, sweepMost: 7, charge: 1.3 } }),
    mounts: [{ weapon: weapon({ name: 'Rocket rack', range: 18, damage: 30, cooldown: 4.5, burst: 4, burstGap: 0.15, projectile: 'missile', speed: 24, splash: 1.2, spread: 0.08, muzzleHeight: 5.2, targets: 'both' }), mount: 'colossus#rockets', turnRate: 1.4 }],
    wreckTime: 35,
    siege: true,
  },
  // Cipher: hacking. Its hack weapons turn an enemy vehicle to its side for a few seconds
  // (see hacking.ts), and its jammers slow the enemy guns round them.
  hackVan: {
    id: 'hackVan',
    name: 'Hack Van',
    class: 'vehicle',
    category: 'vehicle',
    move: 'wheeled',
    role: 'support',
    model: 'hackVan',
    hp: 140,
    armor: 3,
    speed: 3.3,
    turnRate: 2.4,
    radius: 0.9,
    sight: 18,
    turret: true,
    turretTurnRate: 3,
    // A dish on the bed: it locks on to an enemy vehicle and turns it for a while.
    weapon: weapon({ name: 'Hack uplink', range: 13, damage: 0, cooldown: 10, projectile: 'hack', speed: 45, spread: 0, muzzleHeight: 1.5, hack: 6 }),
    mounts: [{ weapon: weapon({ name: 'Pintle gun', range: 10, damage: 4, cooldown: 1.1, burst: 3, projectile: 'bullet', speed: 55, splash: 0.2, spread: 0.07, muzzleHeight: 1.3, targets: 'both' }), mount: 'hackVan#gun', turnRate: 4 }],
    wreckTime: 15,
    siege: false,
  },
  // Cipher's anti-infantry: a soldier with a carbine and a drone on its back, which it sends up when
  // there's something to hunt, and readies another a while after.
  droneOperator: {
    id: 'droneOperator',
    name: 'Drone Operator',
    class: 'infantry',
    category: 'infantry',
    move: 'foot',
    role: 'frontline',
    model: 'droneOperator',
    hp: 20,
    armor: 0,
    speed: 1.6,
    turnRate: 6,
    radius: 0.3,
    sight: 16,
    turret: false,
    turretTurnRate: 6,
    weapon: weapon({ ...rifle, name: 'Carbine', range: 9, damage: 3 }),
    carries: { squad: [{ unit: 'drone', count: 1 }], every: 60 },
    wreckTime: 0,
    siege: false,
  },
  jammer: {
    id: 'jammer',
    name: 'Jammer',
    class: 'mech',
    category: 'vehicle',
    move: 'walker',
    role: 'frontline',
    model: 'jammer',
    hp: 170,
    armor: 5,
    speed: 2.8,
    turnRate: 2.2,
    radius: 0.9,
    sight: 17,
    turret: true,
    turretTurnRate: 2.6,
    weapon: weapon({ name: 'Twin guns', range: 13, damage: 9, cooldown: 1.4, burst: 2, burstGap: 0.15, projectile: 'bullet', speed: 55, splash: 0.3, spread: 0.06, muzzleHeight: 1.7 }),
    // Its mast sends out a pulse every few seconds: enemy guns it reaches reload slowly until the next.
    jam: { radius: 14, pace: 0.68, every: 3 },
    wreckTime: 15,
    siege: false,
  },
  overmind: {
    id: 'overmind',
    name: 'Overmind',
    class: 'mech',
    category: 'super',
    move: 'walker',
    role: 'frontline',
    model: 'overmind',
    hp: 1000,
    armor: 18,
    speed: 1.3,
    turnRate: 0.9,
    radius: 2,
    sight: 22,
    turret: true,
    turretTurnRate: 1.1,
    weapon: weapon({ name: 'Twin cannons', range: 18, damage: 40, cooldown: 3.6, burst: 2, burstGap: 0.3, projectile: 'shell', speed: 40, splash: 1.3, spread: 0.06, muzzleHeight: 3.3 }),
    // A hack array on its back turns enemy vehicles for longer than the trucks do, and often.
    mounts: [{ weapon: weapon({ name: 'Hack array', range: 16, damage: 0, cooldown: 6, projectile: 'hack', speed: 45, spread: 0, muzzleHeight: 4.8, hack: 8 }), mount: 'overmind#array', turnRate: 2 }],
    jam: { radius: 13, pace: 0.68, every: 3 },
    // And a rack of drones, sent up when it meets the enemy and readied again a while later.
    carries: { squad: [{ unit: 'drone', count: 2 }], every: 60 },
    wreckTime: 35,
    siege: true,
  },
  // Veil: haze and stealth (see smoke.ts). Shots through its haze go wild, except Veil's own, and
  // its shades and ghost tanks fade from sight when they hold their fire.
  shadeTrooper: {
    id: 'shadeTrooper',
    name: 'Shade',
    class: 'infantry',
    category: 'infantry',
    move: 'foot',
    role: 'frontline',
    model: 'shadeTrooper',
    hp: 20,
    armor: 0,
    speed: 1.6,
    turnRate: 6,
    radius: 0.3,
    sight: 14,
    turret: false,
    turretTurnRate: 6,
    // An AT trooper that hides: rockets for the armour it creeps up on unseen.
    weapon: rocketLauncher,
    // In a forest, by a building or in Veil's haze, and holding its fire, it's gone, moving or not.
    stealth: { after: 2, cover: true },
    wreckTime: 0,
    siege: false,
  },
  smokeTruck: {
    id: 'smokeTruck',
    name: 'Smoke Truck',
    class: 'vehicle',
    category: 'vehicle',
    move: 'wheeled',
    role: 'artillery',
    model: 'smokeTruck',
    hp: 130,
    armor: 3,
    speed: 3.2,
    turnRate: 2.4,
    radius: 0.9,
    sight: 18,
    turret: true,
    turretTurnRate: 2.5,
    // Lobs smoke canisters onto its own tanks as they close on the enemy, a screen they come on through:
    // shots into the haze go wild, Veil's own don't, and ghost tanks in it stay out of sight even as they fire.
    weapon: weapon({ name: 'Smoke mortar', range: 20, minRange: 4, damage: 10, cooldown: 3.5, projectile: 'artillery', speed: 16, splash: 2.6, spread: 0.08, arc: true, muzzleHeight: 1.2, smoke: 7, screens: 3.2 }),
    wreckTime: 15,
    siege: false,
  },
  ghostTank: {
    id: 'ghostTank',
    name: 'Ghost Tank',
    class: 'vehicle',
    category: 'vehicle',
    move: 'tracked',
    role: 'frontline',
    model: 'ghostTank',
    hp: 200,
    armor: 6,
    speed: 2.8,
    turnRate: 1.7,
    radius: 1.05,
    sight: 18,
    turret: true,
    turretTurnRate: 2,
    weapon: weapon({ name: 'Cannon', range: 15, damage: 45, cooldown: 3, projectile: 'shell', speed: 40, splash: 0.8, spread: 0.05, muzzleHeight: 1, pierce: 0.2 }),
    // Gone from sight a few seconds after its last shot.
    stealth: { after: 3, haze: true },
    wreckTime: 25,
    siege: false,
  },
  eclipse: {
    id: 'eclipse',
    name: 'Eclipse',
    class: 'mech',
    category: 'super',
    move: 'walker',
    role: 'frontline',
    model: 'eclipse',
    hp: 1150,
    armor: 18,
    speed: 1.3,
    turnRate: 0.9,
    radius: 2,
    sight: 22,
    turret: true,
    turretTurnRate: 1.1,
    weapon: weapon({ name: 'Twin cannons', range: 18, damage: 48, cooldown: 3.6, burst: 2, burstGap: 0.3, projectile: 'shell', speed: 40, splash: 1.3, spread: 0.06, muzzleHeight: 3.3 }),
    // Smoke pours off it: it's too big to hide in it, but what walks with it isn't.
    smokes: { radius: 8, rate: 1.4 },
    wreckTime: 35,
    siege: true,
  },
  // Zenith: drops and orbital strikes (see zenith.ts). Its squads come down in pods by its beacon runners,
  // and its uplinks call strikes that land after a warning ring.
  beaconRunner: {
    id: 'beaconRunner',
    name: 'Beacon Runner',
    class: 'vehicle',
    category: 'vehicle',
    capCost: 0.35,
    move: 'tracked',
    role: 'support',
    model: 'beaconRunner',
    hp: 100,
    armor: 2,
    speed: 4.6,
    turnRate: 3.2,
    radius: 0.65,
    sight: 20,
    turret: true,
    turretTurnRate: 4,
    weapon: weapon({ name: 'Pintle gun', range: 10, damage: 4, cooldown: 1.1, burst: 3, projectile: 'bullet', speed: 55, spread: 0.08, muzzleHeight: 0.9, targets: 'both' }),
    wreckTime: 10,
    siege: false,
  },
  uplinkTruck: {
    id: 'uplinkTruck',
    name: 'Uplink Truck',
    class: 'vehicle',
    category: 'vehicle',
    move: 'tracked',
    role: 'artillery',
    model: 'uplinkTruck',
    hp: 170,
    armor: 4,
    speed: 2.8,
    turnRate: 2.2,
    radius: 0.95,
    sight: 18,
    turret: true,
    turretTurnRate: 2,
    // A targeting laser paints the ground, and a few seconds later a beam comes down from orbit.
    weapon: weapon({ name: 'Orbital uplink', range: 24, minRange: 5, damage: 120, cooldown: 8, projectile: 'orbital', speed: 1, splash: 3.6, spread: 0.04, muzzleHeight: 2.6, orbital: { delay: 2.4 } }),
    wreckTime: 15,
    siege: false,
  },
  lancePlatform: {
    id: 'lancePlatform',
    name: 'Lance Platform',
    class: 'mech',
    category: 'super',
    move: 'walker',
    role: 'artillery',
    model: 'lancePlatform',
    hp: 1100,
    armor: 18,
    speed: 1.1,
    turnRate: 0.8,
    radius: 2,
    sight: 22,
    turret: true,
    turretTurnRate: 0.9,
    // Heavy strikes on anything its beacon runners can see.
    weapon: weapon({ name: 'Orbital lance', range: 38, minRange: 6, damage: 136, cooldown: 6, projectile: 'orbital', speed: 1, splash: 5.5, spread: 0.04, muzzleHeight: 4.4, orbital: { delay: 3.2 } }),
    mounts: [{ weapon: weapon({ name: 'Point guns', range: 12, damage: 8, cooldown: 1.2, burst: 3, projectile: 'bullet', speed: 55, splash: 0.3, spread: 0.07, muzzleHeight: 2.4, targets: 'both' }), mount: 'lancePlatform#guns', turnRate: 3 }],
    wreckTime: 35,
    siege: true,
  },
  // Hive: a swarm grown from wreckage (see hive.ts).
  // Mites: knee-high biting bugs, three to an infantry slot. They swarm over walls and buildings.
  mite: {
    id: 'mite',
    name: 'Mite',
    class: 'infantry',
    category: 'infantry',
    capCost: 0.34,
    move: 'climber',
    role: 'frontline',
    model: 'mite',
    hp: 32,
    armor: 1,
    speed: 2.6,
    turnRate: 7,
    radius: 0.3,
    sight: 12,
    turret: false,
    turretTurnRate: 7,
    weapon: weapon({ name: 'Mandibles', range: 0.4, damage: 9, cooldown: 0.8, projectile: 'shell', speed: 1, muzzleHeight: 0.25, pierce: 0.3, melee: { style: 'thrust', lunge: 0.8, knock: 0.1, charge: 1.4 } }),
    wreckTime: 0,
    siege: false,
  },
  // A tiny spider mech with a gun on its back: the swarm's ranged support.
  gunMite: {
    id: 'gunMite',
    name: 'Gun Mite',
    class: 'mech',
    category: 'vehicle',
    capCost: 0.35,
    move: 'climber',
    role: 'frontline',
    model: 'gunMite',
    hp: 55,
    armor: 1,
    speed: 3,
    turnRate: 4,
    radius: 0.5,
    sight: 15,
    turret: true,
    turretTurnRate: 5,
    weapon: weapon({ name: 'Needle gun', range: 10, damage: 4, cooldown: 1, burst: 3, burstGap: 0.1, projectile: 'bullet', speed: 60, spread: 0.08, muzzleHeight: 0.6, targets: 'both' }),
    wreckTime: 8,
    siege: false,
  },
  // A slow armoured crawler that chews wrecks round it into mites and gun mites, right at the front.
  fabricator: {
    id: 'fabricator',
    name: 'Fabricator',
    class: 'vehicle',
    category: 'vehicle',
    move: 'tracked',
    role: 'support',
    model: 'fabricator',
    hp: 280,
    armor: 7,
    speed: 1.8,
    turnRate: 1.4,
    radius: 1.2,
    sight: 16,
    turret: true,
    turretTurnRate: 2,
    weapon: weapon({ name: 'Cutting arm', range: 1.2, damage: 30, cooldown: 1.8, projectile: 'shell', speed: 1, muzzleHeight: 0.9, pierce: 0.4, melee: { style: 'swing', lunge: 0.6, knock: 0.6, sweep: 1, sweepMost: 3 } }),
    eats: { radius: 8, rate: 0.35, makes: [{ unit: 'mite', count: 3, cost: 0.5 }, { unit: 'gunMite', count: 1, cost: 0.45 }, { unit: 'mite', count: 3, cost: 0.5 }] },
    wreckTime: 20,
    siege: false,
  },
  // A bloated bug that spits acid: lobbed globs on the ground, and up at aircraft.
  acidSpitter: {
    id: 'acidSpitter',
    name: 'Acid Spitter',
    class: 'mech',
    category: 'vehicle',
    move: 'climber',
    role: 'frontline',
    model: 'acidSpitter',
    hp: 140,
    armor: 3,
    speed: 2.6,
    turnRate: 2.4,
    radius: 0.9,
    sight: 18,
    turret: true,
    turretTurnRate: 3,
    weapon: weapon({ name: 'Acid glob', range: 15, damage: 14, cooldown: 1.6, burst: 2, burstGap: 0.25, projectile: 'acid', speed: 26, splash: 1.4, spread: 0.08, muzzleHeight: 1.1, pierce: 0.25, targets: 'both' }),
    wreckTime: 15,
    siege: false,
  },
  // The swarm's heavy: a great armoured beetle with crushing pincers.
  ravager: {
    id: 'ravager',
    name: 'Ravager',
    class: 'mech',
    category: 'vehicle',
    move: 'climber',
    role: 'frontline',
    model: 'ravager',
    hp: 370,
    armor: 11,
    speed: 2.4,
    turnRate: 1.8,
    radius: 1.3,
    sight: 16,
    turret: true,
    turretTurnRate: 2.4,
    weapon: weapon({ name: 'Pincers', range: 1.4, damage: 60, cooldown: 2, projectile: 'shell', speed: 1, muzzleHeight: 0.9, pierce: 0.5, melee: { style: 'swing', lunge: 1.2, knock: 1.2, sweep: 1.4, sweepMost: 3, charge: 1.4 } }),
    wreckTime: 25,
    siege: false,
  },
  // Super unit: a towering brood mother. Mites crawl off her back, and she eats wrecks as she goes.
  hiveMother: {
    id: 'hiveMother',
    name: 'Hive Mother',
    class: 'mech',
    category: 'super',
    move: 'climber',
    role: 'frontline',
    model: 'hiveMother',
    hp: 1150,
    armor: 15,
    speed: 1.4,
    turnRate: 0.9,
    radius: 1.6,
    sight: 22,
    turret: true,
    turretTurnRate: 1.2,
    weapon: weapon({ name: 'Acid spray', range: 16, damage: 15, cooldown: 1.6, burst: 4, burstGap: 0.15, projectile: 'acid', speed: 24, splash: 2, spread: 0.12, muzzleHeight: 2.8, pierce: 0.3, targets: 'both' }),
    carries: { squad: [{ unit: 'mite', count: 4 }], every: 22 },
    eats: { radius: 10, rate: 0.6, makes: [{ unit: 'mite', count: 4, cost: 0.6 }, { unit: 'gunMite', count: 2, cost: 0.8 }] },
    wreckTime: 40,
    siege: true,
  },
  // Nomad: a base that walks (see nomad.ts).
  // A huge, slow tracked factory rig: it drives out behind the army and sets up camp there.
  crawler: {
    id: 'crawler',
    name: 'Crawler',
    class: 'vehicle',
    category: 'vehicle',
    // Its numbers are kept by the crawler yard, not the cap (see nomad.ts).
    capCost: 0,
    move: 'tracked',
    role: 'support',
    model: 'crawler',
    hp: 800,
    armor: 12,
    speed: 1.4,
    turnRate: 0.7,
    radius: 2,
    sight: 18,
    turret: true,
    turretTurnRate: 2,
    weapon: weapon({ name: 'Twin machine guns', range: 13, damage: 6, cooldown: 1, burst: 5, burstGap: 0.08, projectile: 'bullet', speed: 60, spread: 0.07, muzzleHeight: 2.4, targets: 'both' }),
    deploys: { into: 'crawlerCamp', time: 15 },
    wreckTime: 40,
    siege: false,
  },
  // A fast raiding motorbike with a gunner riding pillion.
  outrider: {
    id: 'outrider',
    name: 'Outrider',
    class: 'vehicle',
    category: 'vehicle',
    capCost: 0.5,
    move: 'wheeled',
    role: 'frontline',
    model: 'outrider',
    hp: 70,
    armor: 1,
    speed: 5.4,
    turnRate: 3.8,
    radius: 0.5,
    sight: 20,
    turret: true,
    turretTurnRate: 6,
    // Its pillion rider fires one rocket at a time, like an AT trooper: hit and run.
    weapon: weapon({ name: 'Pillion rocket', range: 11, damage: 34, cooldown: 4, projectile: 'missile', speed: 24, splash: 0.5, spread: 0.06, muzzleHeight: 1.0, targets: 'ground' }),
    wreckTime: 10,
    siege: false,
  },
  // Super unit: the Ark, a land-ship on six tracks with a battery of cannons, carrying a squad that it drops off at the fight.
  ark: {
    id: 'ark',
    name: 'Ark',
    class: 'vehicle',
    category: 'super',
    move: 'tracked',
    role: 'frontline',
    model: 'ark',
    hp: 1500,
    armor: 18,
    speed: 1.3,
    turnRate: 0.6,
    radius: 2.6,
    sight: 22,
    turret: true,
    turretTurnRate: 1,
    weapon: weapon({ name: 'Twin heavy cannon', range: 20, damage: 65, cooldown: 3.2, burst: 2, burstGap: 0.35, projectile: 'shell', speed: 42, splash: 1.6, spread: 0.04, muzzleHeight: 3.1, pierce: 0.4 }),
    mounts: [{ weapon: weapon({ name: 'Deck guns', range: 13, damage: 6, cooldown: 1, burst: 5, burstGap: 0.08, projectile: 'bullet', speed: 60, spread: 0.07, muzzleHeight: 2.6, targets: 'both' }), mount: 'ark#guns', turnRate: 4 }],
    carries: { squad: [{ unit: 'trooper', count: 4 }, { unit: 'atTrooper', count: 1 }], every: 25 },
    wreckTime: 45,
    siege: true,
  },
  // Antiquity (silly): an ancient army, Roman and Chinese, against tanks.
  // A legionary: a big rectangular shield in front and a short sword. Bullets from in front mostly glance off the shield.
  legionary: {
    id: 'legionary',
    name: 'Legionary',
    class: 'infantry',
    category: 'infantry',
    capCost: 0.5,
    move: 'foot',
    role: 'frontline',
    model: 'legionary',
    hp: 36,
    armor: 1,
    speed: 1.5,
    turnRate: 5,
    radius: 0.32,
    sight: 12,
    turret: false,
    turretTurnRate: 5,
    weapon: weapon({ name: 'Gladius', range: 0.5, damage: 8, cooldown: 1, projectile: 'shell', speed: 1, muzzleHeight: 0.8, melee: { style: 'thrust', lunge: 0.6, knock: 0.2, charge: 1.3 } }),
    // A shield wall: straight shots from in front lose most of their damage on the scutum, which never breaks.
    parts: [{ at: [0.3, 0], arc: 1.1, direct: true, soak: 0.8 }],
    wreckTime: 0,
    siege: false,
  },
  // A crossbowman with a repeating crossbow: a quick volley of bolts, even up at aircraft.
  crossbowman: {
    id: 'crossbowman',
    name: 'Crossbowman',
    class: 'infantry',
    category: 'infantry',
    capCost: 0.5,
    move: 'foot',
    role: 'frontline',
    model: 'crossbowman',
    hp: 26,
    armor: 0,
    speed: 1.6,
    turnRate: 6,
    radius: 0.3,
    sight: 13,
    turret: false,
    turretTurnRate: 6,
    weapon: weapon({ name: 'Repeating crossbow', range: 10, damage: 3, cooldown: 1.8, burst: 4, burstGap: 0.18, projectile: 'arrow', speed: 30, spread: 0.08, muzzleHeight: 0.9, targets: 'both' }),
    wreckTime: 0,
    siege: false,
  },
  // A ballista on a cart: a heavy bolt that goes through armour.
  ballista: {
    id: 'ballista',
    name: 'Ballista',
    class: 'vehicle',
    category: 'vehicle',
    capCost: 0.6,
    move: 'wheeled',
    role: 'artillery',
    model: 'ballista',
    hp: 90,
    armor: 2,
    speed: 1.8,
    turnRate: 1.6,
    radius: 0.8,
    sight: 18,
    turret: true,
    turretTurnRate: 1.4,
    weapon: weapon({ name: 'Bolt thrower', range: 19, damage: 28, cooldown: 3.2, projectile: 'arrow', speed: 34, spread: 0.03, muzzleHeight: 0.9, pierce: 0.6 }),
    wreckTime: 12,
    siege: false,
  },
  // A trebuchet: it lobs a great stone a long way, slowly.
  trebuchet: {
    id: 'trebuchet',
    name: 'Trebuchet',
    class: 'vehicle',
    category: 'vehicle',
    capCost: 0.7,
    move: 'wheeled',
    role: 'artillery',
    model: 'trebuchet',
    hp: 120,
    armor: 2,
    speed: 1.2,
    turnRate: 1,
    radius: 1.1,
    sight: 16,
    turret: true,
    turretTurnRate: 0.8,
    weapon: weapon({ name: 'Throwing arm', range: 30, minRange: 8, damage: 55, cooldown: 7, projectile: 'stone', speed: 16, splash: 2.4, spread: 0.1, arc: true, muzzleHeight: 3 }),
    wreckTime: 15,
    siege: true,
  },
  // A chariot: two horses and an archer, fast and flimsy.
  chariot: {
    id: 'chariot',
    name: 'Chariot',
    class: 'vehicle',
    category: 'vehicle',
    capCost: 0.5,
    move: 'wheeled',
    role: 'frontline',
    model: 'chariot',
    hp: 70,
    armor: 1,
    speed: 4.6,
    turnRate: 3,
    radius: 0.7,
    sight: 18,
    turret: true,
    turretTurnRate: 5,
    weapon: weapon({ name: 'Bow', range: 11, damage: 6, cooldown: 1.2, burst: 2, burstGap: 0.3, projectile: 'arrow', speed: 30, spread: 0.07, muzzleHeight: 1.1 }),
    wreckTime: 8,
    siege: false,
  },
  // A hwacha: a cart that fires a whole rack of fire arrows at once.
  hwacha: {
    id: 'hwacha',
    name: 'Hwacha',
    class: 'vehicle',
    category: 'vehicle',
    capCost: 0.6,
    move: 'wheeled',
    role: 'artillery',
    model: 'hwacha',
    hp: 80,
    armor: 1,
    speed: 1.8,
    turnRate: 1.6,
    radius: 0.8,
    sight: 16,
    turret: true,
    turretTurnRate: 1.4,
    weapon: weapon({ name: 'Fire arrow rack', range: 22, minRange: 5, damage: 9, cooldown: 9, burst: 12, burstGap: 0.06, projectile: 'missile', speed: 22, splash: 1.1, spread: 0.2, arc: true, muzzleHeight: 1 }),
    wreckTime: 10,
    siege: false,
  },
  // A war elephant: it tramples and tosses what it charges, with archers in the howdah on its back.
  warElephant: {
    id: 'warElephant',
    name: 'War Elephant',
    class: 'mech',
    category: 'vehicle',
    move: 'walker',
    role: 'frontline',
    model: 'warElephant',
    hp: 420,
    armor: 5,
    speed: 2.2,
    turnRate: 1.6,
    radius: 1.2,
    sight: 16,
    turret: false,
    turretTurnRate: 2,
    weapon: weapon({ name: 'Tusks', range: 1.2, damage: 40, cooldown: 2, projectile: 'shell', speed: 1, muzzleHeight: 1.2, pierce: 0.3, melee: { style: 'thrust', lunge: 1.4, knock: 2, sweep: 1, sweepMost: 4, charge: 1.6 } }),
    mounts: [{ weapon: weapon({ name: 'Howdah archers', range: 11, damage: 4, cooldown: 1.4, burst: 3, burstGap: 0.2, projectile: 'arrow', speed: 30, spread: 0.08, muzzleHeight: 3, targets: 'both' }), mount: 'warElephant#bows', turnRate: 4 }],
    wreckTime: 20,
    siege: false,
  },
  // A war kite: a great box kite with an archer slung under it, flown off a long line. Slow and flimsy.
  warKite: {
    id: 'warKite',
    name: 'War Kite',
    class: 'aircraft',
    category: 'air',
    move: 'air',
    role: 'frontline',
    model: 'warKite',
    hp: 60,
    armor: 0,
    speed: 3.6,
    turnRate: 2,
    radius: 0.8,
    sight: 18,
    turret: true,
    turretTurnRate: 4,
    weapon: weapon({ name: 'Bow', range: 10, damage: 5, cooldown: 1.3, burst: 2, burstGap: 0.3, projectile: 'arrow', speed: 30, spread: 0.08, muzzleHeight: 0.2, targets: 'both' }),
    wreckTime: 6,
    siege: false,
  },
  // Super unit: a giant bronze automaton with a great sword, ticking and clanking.
  bronzeColossus: {
    id: 'bronzeColossus',
    name: 'Bronze Colossus',
    class: 'mech',
    category: 'super',
    move: 'walker',
    role: 'frontline',
    model: 'bronzeColossus',
    hp: 1100,
    armor: 14,
    speed: 1.6,
    turnRate: 0.9,
    radius: 1.8,
    sight: 18,
    turret: true,
    turretTurnRate: 1.4,
    weapon: weapon({ name: 'Great sword', range: 2.4, damage: 72, cooldown: 2.6, projectile: 'shell', speed: 1, muzzleHeight: 3.4, pierce: 0.4, melee: { style: 'swing', lunge: 1.2, knock: 2.4, sweep: 2.4, sweepMost: 6, charge: 1.3 } }),
    wreckTime: 40,
    siege: true,
  },
  // Tin Soldiers (silly): clockwork toys that stop to wind themselves up, and tip over when hit (see windup.ts).
  tinSoldier: {
    id: 'tinSoldier',
    name: 'Tin Soldier',
    class: 'infantry',
    category: 'infantry',
    capCost: 0.5,
    move: 'foot',
    role: 'frontline',
    model: 'tinSoldier',
    hp: 34,
    armor: 1,
    speed: 1.5,
    turnRate: 5,
    radius: 0.3,
    sight: 13,
    turret: false,
    turretTurnRate: 5,
    weapon: weapon({ name: 'Cork rifle', range: 9, damage: 5.2, cooldown: 1.3, burst: 3, burstGap: 0.12, projectile: 'bullet', speed: 60, spread: 0.08, muzzleHeight: 0.8, targets: 'both' }),
    windUp: { run: 12, rewind: 3, topple: 0.25 },
    wreckTime: 0,
    siege: false,
  },
  // A tin tank with a big key in its back.
  clockworkTank: {
    id: 'clockworkTank',
    name: 'Clockwork Tank',
    class: 'vehicle',
    category: 'vehicle',
    move: 'tracked',
    role: 'frontline',
    model: 'clockworkTank',
    hp: 250,
    armor: 7,
    speed: 2.8,
    turnRate: 1.8,
    radius: 1,
    sight: 17,
    turret: true,
    turretTurnRate: 2.2,
    weapon: weapon({ name: 'Tin cannon', range: 15, damage: 34, cooldown: 2.6, projectile: 'shell', speed: 40, splash: 0.9, spread: 0.04, muzzleHeight: 1.1, pierce: 0.3 }),
    windUp: { run: 16, rewind: 3.5, topple: 0.3 },
    wreckTime: 18,
    siege: false,
  },
  // A toy cannon on spoked wheels that lobs painted cannonballs.
  toyCannon: {
    id: 'toyCannon',
    name: 'Toy Cannon',
    class: 'vehicle',
    category: 'vehicle',
    move: 'wheeled',
    role: 'artillery',
    model: 'toyCannon',
    hp: 120,
    armor: 3,
    speed: 2,
    turnRate: 1.6,
    radius: 0.8,
    sight: 16,
    turret: true,
    turretTurnRate: 1.4,
    weapon: weapon({ name: 'Toy mortar', range: 26, minRange: 6, damage: 40, cooldown: 5, projectile: 'artillery', speed: 16, splash: 2.2, spread: 0.1, arc: true, muzzleHeight: 0.9 }),
    windUp: { run: 18, rewind: 4, topple: 0.3 },
    wreckTime: 14,
    siege: true,
  },
  // A tin robot with sparking eyes and fists like hammers.
  tinRobot: {
    id: 'tinRobot',
    name: 'Tin Robot',
    class: 'mech',
    category: 'vehicle',
    move: 'walker',
    role: 'frontline',
    model: 'tinRobot',
    hp: 300,
    armor: 7,
    speed: 2.2,
    turnRate: 2,
    radius: 0.9,
    sight: 16,
    turret: true,
    turretTurnRate: 3,
    weapon: weapon({ name: 'Ray eyes', range: 12, damage: 16, cooldown: 1.4, burst: 2, burstGap: 0.2, projectile: 'beam', speed: 90, spread: 0.04, muzzleHeight: 2.0, targets: 'both' }),
    windUp: { run: 14, rewind: 3.5, topple: 0.25 },
    wreckTime: 18,
    siege: false,
  },
  // Super unit: a towering clockwork giant with a huge key turning in its back.
  clockworkGiant: {
    id: 'clockworkGiant',
    name: 'Clockwork Giant',
    class: 'mech',
    category: 'super',
    move: 'walker',
    role: 'frontline',
    model: 'clockworkGiant',
    hp: 1000,
    armor: 15,
    speed: 1.6,
    turnRate: 1,
    radius: 1.9,
    sight: 20,
    turret: true,
    turretTurnRate: 1.2,
    weapon: weapon({ name: 'Chest cannon', range: 18, damage: 42, cooldown: 2.6, burst: 2, burstGap: 0.4, projectile: 'shell', speed: 40, splash: 1.8, spread: 0.05, muzzleHeight: 3.2, pierce: 0.4 }),
    windUp: { run: 25, rewind: 5 },
    wreckTime: 40,
    siege: true,
  },
  // Mirage: holograms that draw fire and fizzle (see mirage.ts).
  // Its main tank: a crystal prism on the turret that focuses a beam.
  prismTank: {
    id: 'prismTank',
    name: 'Prism Tank',
    class: 'vehicle',
    category: 'vehicle',
    move: 'tracked',
    role: 'frontline',
    model: 'prismTank',
    hp: 200,
    armor: 6,
    speed: 2.8,
    turnRate: 1.7,
    radius: 1,
    sight: 18,
    turret: true,
    turretTurnRate: 2,
    weapon: weapon({ name: 'Prism cannon', range: 16, damage: 40, cooldown: 2.6, projectile: 'shell', speed: 42, splash: 0.7, spread: 0.04, muzzleHeight: 1.1, pierce: 0.4 }),
    wreckTime: 18,
    siege: false,
  },
  // Holograms: they move and shoot like the real thing, but their shots do no harm, and they fizzle out.
  holoPrism: {
    id: 'holoPrism',
    name: 'Prism Tank (hologram)',
    class: 'vehicle',
    category: 'vehicle',
    capCost: 0,
    move: 'tracked',
    role: 'frontline',
    model: 'prismTank',
    hp: 70,
    armor: 0,
    speed: 2.8,
    turnRate: 1.7,
    radius: 1,
    sight: 18,
    turret: true,
    turretTurnRate: 2,
    weapon: weapon({ name: 'Prism cannon', range: 16, damage: 0, cooldown: 2.6, projectile: 'shell', speed: 42, splash: 0.7, spread: 0.04, muzzleHeight: 1.1, pierce: 0.4 }),
    decoy: { lasts: 20 },
    wreckTime: 0,
    siege: false,
  },
  // A truck with a projector dish on a mast: it throws up a couple of hologram tanks every so often.
  projectorTruck: {
    id: 'projectorTruck',
    name: 'Projector Truck',
    class: 'vehicle',
    category: 'vehicle',
    move: 'wheeled',
    role: 'support',
    model: 'projectorTruck',
    hp: 150,
    armor: 3,
    speed: 2.8,
    turnRate: 1.8,
    radius: 1,
    sight: 18,
    turret: true,
    turretTurnRate: 3,
    weapon: weapon({ name: 'Machine gun', range: 11, damage: 5, cooldown: 1, burst: 4, burstGap: 0.08, projectile: 'bullet', speed: 60, spread: 0.07, muzzleHeight: 1.6, targets: 'both' }),
    projects: { units: ['holoPrism'], count: 2, every: 15 },
    wreckTime: 15,
    siege: false,
  },
  // Super unit: the Fata Morgana, a tall walker crowned with mirrors, that throws up a whole column of holograms round itself.
  fataMorgana: {
    id: 'fataMorgana',
    name: 'Fata Morgana',
    class: 'mech',
    category: 'super',
    move: 'walker',
    role: 'frontline',
    model: 'fataMorgana',
    hp: 1300,
    armor: 15,
    speed: 1.5,
    turnRate: 0.9,
    radius: 1.8,
    sight: 22,
    turret: true,
    turretTurnRate: 1.2,
    weapon: weapon({ name: 'Mirror cannons', range: 20, damage: 58, cooldown: 3, burst: 2, burstGap: 0.3, projectile: 'shell', speed: 42, splash: 1.1, spread: 0.04, muzzleHeight: 3.8, pierce: 0.5 }),
    projects: { units: ['holoPrism'], count: 2, every: 14 },
    wreckTime: 40,
    siege: true,
  },
  // Verdant: a living army (see verdant.ts).
  // A strangler: a plant-mech on root legs that lashes vines, holding vehicles where they are.
  strangler: {
    id: 'strangler',
    name: 'Strangler',
    class: 'mech',
    category: 'vehicle',
    move: 'walker',
    role: 'frontline',
    model: 'strangler',
    hp: 170,
    armor: 4,
    speed: 2.5,
    turnRate: 2.4,
    radius: 0.9,
    sight: 16,
    turret: true,
    turretTurnRate: 3,
    weapon: weapon({ name: 'Vine lash', range: 11, damage: 16, cooldown: 1.8, projectile: 'vine', speed: 40, spread: 0.04, muzzleHeight: 1.3, pierce: 0.3, tangle: 5 }),
    wreckTime: 14,
    siege: false,
  },
  // A seed mortar: a bulb on wheels that lobs seed pods. Where one bursts, a small thicket springs up.
  seedMortar: {
    id: 'seedMortar',
    name: 'Seed Mortar',
    class: 'vehicle',
    category: 'vehicle',
    move: 'wheeled',
    role: 'artillery',
    model: 'seedMortar',
    hp: 120,
    armor: 3,
    speed: 2.2,
    turnRate: 1.6,
    radius: 0.9,
    sight: 16,
    turret: true,
    turretTurnRate: 1.4,
    weapon: weapon({ name: 'Seed pod', range: 26, minRange: 6, damage: 34, cooldown: 5, projectile: 'seed', speed: 16, splash: 2, spread: 0.1, arc: true, muzzleHeight: 1.2, plants: 2.6 }),
    wreckTime: 14,
    siege: true,
  },
  // A graft walker: a heavy biotech walker with claw arms, slow and very tough, and a spine launcher on its back.
  graftWalker: {
    id: 'graftWalker',
    name: 'Graft Walker',
    class: 'mech',
    category: 'vehicle',
    move: 'walker',
    role: 'frontline',
    model: 'graftWalker',
    hp: 410,
    armor: 9,
    speed: 1.9,
    turnRate: 1.6,
    radius: 1.2,
    sight: 16,
    turret: true,
    turretTurnRate: 2,
    weapon: weapon({ name: 'Claw arms', range: 1.4, damage: 50, cooldown: 2.2, projectile: 'shell', speed: 1, muzzleHeight: 2, pierce: 0.4, melee: { style: 'swing', lunge: 1, knock: 1.6, sweep: 1.4, sweepMost: 4, charge: 1.4 } }),
    mounts: [{ weapon: weapon({ name: 'Spine launcher', range: 12, damage: 6, cooldown: 1.2, burst: 3, burstGap: 0.12, projectile: 'vine', speed: 40, spread: 0.07, muzzleHeight: 2.6, targets: 'both' }), mount: 'graftWalker#spines', turnRate: 4 }],
    wreckTime: 25,
    siege: false,
  },
  // Super unit: the Worldtree, a towering biotech walker. It lashes vines and seeds thickets round itself as it goes.
  worldTree: {
    id: 'worldTree',
    name: 'Worldtree',
    class: 'mech',
    category: 'super',
    move: 'walker',
    role: 'frontline',
    model: 'worldTree',
    hp: 1300,
    armor: 15,
    speed: 1.3,
    turnRate: 0.8,
    radius: 2,
    sight: 20,
    turret: true,
    turretTurnRate: 1.2,
    weapon: weapon({ name: 'Great vines', range: 14, damage: 40, cooldown: 1.6, burst: 2, burstGap: 0.3, projectile: 'vine', speed: 40, spread: 0.05, muzzleHeight: 4, pierce: 0.4, tangle: 5 }),
    mounts: [{ weapon: weapon({ name: 'Seed burst', range: 24, minRange: 6, damage: 40, cooldown: 6, projectile: 'seed', speed: 16, splash: 2.2, spread: 0.12, arc: true, muzzleHeight: 5, plants: 2.6 }), mount: 'worldTree#seeds', turnRate: 2 }],
    wreckTime: 45,
    siege: true,
  },
  // Lodestar: magnets and scrap (see lodestar.ts).
  // A magnet crane: it flings the wrecks lying round it, and drags heaps of them into scrap walls.
  magnetCrane: {
    id: 'magnetCrane',
    name: 'Magnet Crane',
    class: 'vehicle',
    category: 'vehicle',
    move: 'tracked',
    role: 'artillery',
    model: 'magnetCrane',
    hp: 190,
    armor: 5,
    speed: 2.2,
    turnRate: 1.4,
    radius: 1.1,
    sight: 18,
    turret: true,
    turretTurnRate: 1.6,
    weapon: weapon({ name: 'Scrap fling', range: 20, minRange: 4, damage: 50, cooldown: 4, projectile: 'scrap', speed: 18, splash: 1.6, spread: 0.08, arc: true, muzzleHeight: 3, pierce: 0.3, flings: 0.2 }),
    mounts: [{ weapon: weapon({ name: 'Machine gun', range: 11, damage: 5, cooldown: 1, burst: 4, burstGap: 0.08, projectile: 'bullet', speed: 60, spread: 0.07, muzzleHeight: 1.3, targets: 'both' }), mount: 'magnetCrane#mg', turnRate: 4 }],
    walls: 22,
    wreckTime: 18,
    siege: false,
  },
  // A coil tank: a magnetic coilgun that puts a slug straight through armour.
  coilTank: {
    id: 'coilTank',
    name: 'Coil Tank',
    class: 'vehicle',
    category: 'vehicle',
    move: 'tracked',
    role: 'frontline',
    model: 'coilTank',
    hp: 245,
    armor: 7,
    speed: 2.5,
    turnRate: 1.6,
    radius: 1.1,
    sight: 18,
    turret: true,
    turretTurnRate: 1.8,
    weapon: weapon({ name: 'Coilgun', range: 17, damage: 48, cooldown: 3, projectile: 'shell', speed: 80, spread: 0.03, muzzleHeight: 1.1, pierce: 0.6, tracer: true }),
    wreckTime: 20,
    siege: false,
  },
  // Super unit: the Lodestone, a giant walker with a great magnet that rips up whole wrecks and hurls them.
  lodestone: {
    id: 'lodestone',
    name: 'Lodestone',
    class: 'mech',
    category: 'super',
    move: 'walker',
    role: 'frontline',
    model: 'lodestone',
    hp: 1300,
    armor: 16,
    speed: 1.4,
    turnRate: 0.9,
    radius: 1.9,
    sight: 22,
    turret: true,
    turretTurnRate: 1.2,
    weapon: weapon({ name: 'Wreck hurl', range: 24, minRange: 5, damage: 95, cooldown: 3.6, projectile: 'scrap', speed: 18, splash: 2.4, spread: 0.07, arc: true, muzzleHeight: 4.5, pierce: 0.4, flings: 0.3 }),
    mounts: [{ weapon: weapon({ name: 'Coilguns', range: 16, damage: 30, cooldown: 2, burst: 2, burstGap: 0.2, projectile: 'shell', speed: 80, spread: 0.04, muzzleHeight: 2.8, pierce: 0.5, tracer: true }), mount: 'lodestone#coils', turnRate: 2.5 }],
    walls: 25,
    wreckTime: 45,
    siege: true,
  },
  // Leviathan: one giant creature that grows by eating wrecks, and its cult (see leviathan.ts).
  leviathan: {
    id: 'leviathan',
    name: 'Leviathan',
    class: 'mech',
    category: 'super',
    move: 'amphibious',
    role: 'frontline',
    model: 'leviathan',
    hp: 2500,
    armor: 14,
    speed: 1.7,
    turnRate: 0.9,
    radius: 2.2,
    sight: 22,
    turret: false,
    turretTurnRate: 1.4,
    // Its tail whips round through everything behind it: it wheels round to lash it, then back to breathe fire (see alternate.ts).
    // The tail's long, so it reaches nearly three metres past its hide.
    weapon: weapon({ name: 'Tail whip', range: 2.8, damage: 50, cooldown: 2.4, projectile: 'shell', speed: 1, muzzleHeight: 1.7, pierce: 0.4, faces: Math.PI, melee: { style: 'swing', knock: 2.4, sweep: Math.PI * 0.6, sweepMost: 6, charge: 1.4 } }),
    alternates: { turnRate: 2.2 },
    // Besides the whip: fire breathed on what's in front of it (its head turns a little on its neck), a ring of spines
    // flung at what crowds it, and acid lobbed at what keeps its distance. All of them grow with it (see leviathan.ts).
    mounts: [
      { weapon: { ...flamer('Fire breath', 7, 12, 5, 1.3, 2.2, 5), faces: 0 }, mount: 'leviathan#head', turnRate: 1.4 },
      { weapon: weapon({ name: 'Spine volley', range: 7, damage: 16, cooldown: 9, projectile: 'spine', arc: true, speed: 18, splash: 0.8, spread: 0.05, muzzleHeight: 2.2, pierce: 0.3, nova: 12 }) },
      { weapon: weapon({ name: 'Acid pods', range: 18, minRange: 5, damage: 24, cooldown: 7, burst: 2, burstGap: 0.4, projectile: 'acid', arc: true, speed: 16, splash: 2, spread: 0.1, muzzleHeight: 2.6, pierce: 0.2 }) },
    ],
    grows: { radius: 9, rate: 0.6, perWreck: 0.07, from: 0.8, most: 1.8, perMinute: 0.09 },
    retreats: { below: 0.35, until: 0.9, mends: 0.012 },
    wreckTime: 60,
    siege: true,
  },
  // The cult's vehicles are whatever its faithful drove in on: weak, but enough to hold a line until the Leviathan has grown.
  // A rusty pickup with a scrap plate on the cab and a machine gun in the bed.
  pilgrimTruck: {
    id: 'pilgrimTruck',
    name: 'Pilgrim Truck',
    class: 'vehicle',
    category: 'vehicle',
    capCost: 0.75,
    move: 'wheeled',
    role: 'frontline',
    model: 'pilgrimTruck',
    hp: 150,
    armor: 2,
    speed: 4.2,
    turnRate: 3,
    radius: 0.8,
    sight: 18,
    turret: true,
    turretTurnRate: 5,
    weapon: weapon({ name: 'Bed machine gun', range: 12, damage: 6, cooldown: 1.2, burst: 4, burstGap: 0.08, projectile: 'bullet', speed: 60, spread: 0.08, muzzleHeight: 1 }),
    wreckTime: 20,
    siege: false,
  },
  // A farm tractor with a whaling harpoon gun bolted to its bonnet: a slow, heavy shot for vehicles.
  harpoonTractor: {
    id: 'harpoonTractor',
    name: 'Harpoon Tractor',
    class: 'vehicle',
    category: 'vehicle',
    capCost: 0.75,
    move: 'wheeled',
    role: 'frontline',
    model: 'harpoonTractor',
    hp: 220,
    armor: 4,
    speed: 2.6,
    turnRate: 2,
    radius: 0.8,
    sight: 18,
    turret: true,
    turretTurnRate: 2.5,
    weapon: weapon({ name: 'Harpoon gun', range: 14, damage: 55, cooldown: 4.5, projectile: 'arrow', speed: 30, spread: 0.04, muzzleHeight: 1, pierce: 0.4 }),
    wreckTime: 20,
    siege: false,
  },
  // A cultist in a hooded robe with an old rifle.
  cultist: {
    id: 'cultist',
    name: 'Cultist',
    class: 'infantry',
    category: 'infantry',
    capCost: 0.5,
    move: 'foot',
    role: 'frontline',
    model: 'cultist',
    hp: 26,
    armor: 0,
    speed: 1.7,
    turnRate: 6,
    radius: 0.3,
    sight: 13,
    turret: false,
    turretTurnRate: 6,
    weapon: weapon({ name: 'Old rifle', range: 10, damage: 6, cooldown: 1.8, burst: 2, burstGap: 0.2, projectile: 'bullet', speed: 60, spread: 0.07, muzzleHeight: 0.8, targets: 'both' }),
    wreckTime: 0,
    siege: false,
  },
  // A zealot with a burning torch and a satchel charge: it runs at vehicles.
  zealot: {
    id: 'zealot',
    name: 'Zealot',
    class: 'infantry',
    category: 'infantry',
    capCost: 0.5,
    move: 'foot',
    role: 'frontline',
    model: 'zealot',
    hp: 26,
    armor: 0,
    speed: 2,
    turnRate: 6,
    radius: 0.3,
    sight: 13,
    turret: false,
    turretTurnRate: 6,
    weapon: weapon({ name: 'Satchel charge', range: 0.6, damage: 30, cooldown: 2.5, projectile: 'shell', speed: 1, muzzleHeight: 0.8, pierce: 0.5, melee: { style: 'thrust', lunge: 0.8, knock: 0.5, charge: 1.5 } }),
    wreckTime: 0,
    siege: false,
  },
  // Howl: sound. Loudspeaker trucks intimidate infantry; sonic cannons shove vehicles (see howl.ts, moods.ts).
  loudspeakerTruck: {
    id: 'loudspeakerTruck',
    name: 'Subwoofer Truck',
    class: 'vehicle',
    category: 'vehicle',
    move: 'wheeled',
    role: 'frontline',
    model: 'loudspeakerTruck',
    hp: 160,
    armor: 3,
    speed: 2.8,
    turnRate: 2.2,
    radius: 1.0,
    sight: 16,
    turret: true,
    turretTurnRate: 2.4,
    // A long, wide low note: barely hurts, but everything it catches is rattled (its aim shakes, see
    // moods.ts), and squads go to ground and fire slower. It keeps the truck at the note's range.
    weapon: weapon({ name: 'Subwoofer', range: 20, damage: 4, cooldown: 4, projectile: 'sonic', speed: 18, splash: 5, spread: 0.04, muzzleHeight: 1.4, intimidates: 4, rattles: 6, unitsOnly: true }),
    // A light machine gun on the cab, for what drives up into its range.
    mounts: [{ weapon: weapon({ name: 'Cab machine gun', range: 12, damage: 4, cooldown: 0.5, projectile: 'bullet', speed: 60, spread: 0.06, muzzleHeight: 1.4 }), mount: 'loudspeakerTruck#gun', turnRate: 3 }],
    wreckTime: 15,
    siege: false,
  },
  sonicCannon: {
    id: 'sonicCannon',
    name: 'Sonic Cannon',
    class: 'vehicle',
    category: 'vehicle',
    move: 'tracked',
    role: 'frontline',
    model: 'sonicCannon',
    hp: 250,
    armor: 5,
    speed: 2.4,
    turnRate: 1.6,
    radius: 1.1,
    sight: 17,
    turret: true,
    turretTurnRate: 1.8,
    // A pulse of sound from a great horn: it hurts, and throws vehicles back (off a bridge or a shore, into the water).
    weapon: weapon({ name: 'Sonic cannon', range: 15, damage: 52, cooldown: 3.2, projectile: 'sonic', speed: 36, splash: 1.6, spread: 0.04, muzzleHeight: 1.2, pierce: 0.35, shoves: 2, intimidates: 2.5 }),
    wreckTime: 20,
    siege: false,
  },
  // Howl's super: a delta-winged plane that dives along the front and leaves a line of sonic booms behind it.
  shatterbird: {
    id: 'shatterbird',
    name: 'Shatterbird',
    class: 'aircraft',
    category: 'super',
    move: 'air',
    role: 'frontline',
    model: 'shatterbird',
    hp: 1000,
    armor: 6,
    speed: 4.2,
    turnRate: 0.85,
    radius: 2.2,
    sight: 22,
    turret: true,
    turretTurnRate: 6,
    // Booms dropped along its run: each shoves vehicles out from where it lands and flattens infantry.
    // Its muzzleHeight sets how tall its body is to shots (lineOfFire.unitHeight).
    weapon: weapon({ name: 'Sonic boom', range: 5, damage: 30, cooldown: 4.5, burst: 5, burstGap: 0.25, projectile: 'sonic', speed: 14, splash: 3.5, spread: 0.1, muzzleHeight: 0.8, pierce: 0.3, shoves: 3.5, intimidates: 5 }),
    keepsUp: 16,
    fixedWing: true,
    wreckTime: 12,
    siege: false,
  },
  // Serum: beasts. Wolf packs from the kennels, tigers let out of pen trucks, dart trucks that heal and enrage them (see serum.ts).
  wolf: {
    id: 'wolf',
    name: 'Mutant Wolf',
    class: 'infantry',
    category: 'infantry',
    capCost: 0.5,
    move: 'foot',
    role: 'frontline',
    model: 'wolf',
    hp: 70,
    armor: 0,
    speed: 3.8,
    turnRate: 7,
    radius: 0.35,
    sight: 13,
    turret: false,
    turretTurnRate: 7,
    weapon: weapon({ name: 'Jaws', range: 0.4, damage: 10, cooldown: 0.8, projectile: 'shell', speed: 1, muzzleHeight: 0.35, pierce: 0.2, melee: { style: 'thrust', lunge: 1.2, knock: 0.1, charge: 1.5 } }),
    wreckTime: 0,
    siege: false,
  },
  tiger: {
    id: 'tiger',
    name: 'Mutant Tiger',
    class: 'infantry',
    category: 'infantry',
    capCost: 2,
    move: 'foot',
    role: 'frontline',
    model: 'tiger',
    hp: 180,
    armor: 2,
    speed: 3.0,
    turnRate: 5,
    radius: 0.6,
    sight: 14,
    turret: false,
    turretTurnRate: 5,
    weapon: weapon({ name: 'Claws', range: 0.6, damage: 22, cooldown: 1.2, projectile: 'shell', speed: 1, muzzleHeight: 0.6, pierce: 0.4, melee: { style: 'swing', lunge: 2, knock: 0.4, sweep: 0.6, sweepMost: 2, charge: 1.6 } }),
    wreckTime: 0,
    siege: false,
  },
  // A truck with a cage on the back that lets one tiger out near the fight, then grows another.
  penTruck: {
    id: 'penTruck',
    name: 'Pen Truck',
    class: 'vehicle',
    category: 'vehicle',
    move: 'wheeled',
    role: 'frontline',
    model: 'penTruck',
    hp: 200,
    armor: 4,
    speed: 2.7,
    turnRate: 2.2,
    radius: 1.3,
    sight: 15,
    turret: true,
    turretTurnRate: 3,
    weapon: weapon({ name: 'Machine gun', range: 10, damage: 5, cooldown: 1.2, burst: 3, burstGap: 0.1, projectile: 'bullet', speed: 60, spread: 0.08, muzzleHeight: 1.85 }),
    carries: { squad: [{ unit: 'tiger', count: 1 }], every: 19 },
    wreckTime: 15,
    siege: false,
  },
  // Hangs back and fires stimulant darts into its own beasts (and soldiers): they mend, and go red with rage for a few seconds.
  dartTruck: {
    id: 'dartTruck',
    name: 'Dart Truck',
    class: 'vehicle',
    category: 'vehicle',
    move: 'wheeled',
    role: 'support',
    escorts: { alone: true, trail: 4, follows: ['tiger', 'gorilla', 'wolf'] },
    model: 'dartTruck',
    hp: 140,
    armor: 3,
    speed: 2.8,
    turnRate: 2.2,
    radius: 1.0,
    sight: 16,
    turret: true,
    turretTurnRate: 3,
    weapon: weapon({ name: 'Dart launcher', range: 14, damage: 0, cooldown: 2.6, projectile: 'dart', speed: 22, spread: 0.02, arc: true, muzzleHeight: 1.5, heals: 30, enrages: 10 }),
    // A mediocre long cannon for the enemy, on a mount of its own.
    mounts: [{ weapon: weapon({ name: 'Long cannon', range: 17, damage: 24, cooldown: 4.5, projectile: 'shell', speed: 34, splash: 0.8, spread: 0.06, muzzleHeight: 1.3 }), mount: 'dartTruck#gun', turnRate: 1.6 }],
    wreckTime: 15,
    siege: false,
  },
  // Serum's super: a giant mutant gorilla that wades in and smashes everything round it.
  gorilla: {
    id: 'gorilla',
    name: 'Giant Gorilla',
    class: 'mech',
    organic: true,
    category: 'super',
    move: 'walker',
    role: 'frontline',
    model: 'gorilla',
    hp: 1250,
    armor: 12,
    speed: 2.2,
    turnRate: 1.4,
    radius: 1.7,
    sight: 20,
    turret: false,
    turretTurnRate: 1.4,
    weapon: weapon({ name: 'Fists', range: 1.4, damage: 68, cooldown: 2.2, projectile: 'shell', speed: 1, muzzleHeight: 2.5, pierce: 0.35, melee: { style: 'stomp', lunge: 2, knock: 1.8, sweep: 1.4, sweepMost: 4, charge: 1.5 } }),
    wreckTime: 35,
    siege: false,
  },
  // Horologe: clockwork that fires on its side's beat (see horologe.ts). Each gun's cooldown is whole beats (BEAT, 3.5 s),
  // and its damage is set for that cadence, so every hit is heavy and they all land together.
  clockTrooper: {
    id: 'clockTrooper',
    name: 'Clockwork Trooper',
    class: 'infantry',
    category: 'infantry',
    move: 'foot',
    role: 'frontline',
    model: 'clockTrooper',
    hp: 24,
    armor: 0,
    speed: 1.5,
    turnRate: 6,
    radius: 0.3,
    sight: 14,
    turret: false,
    turretTurnRate: 6,
    weapon: weapon({ name: 'Clockwork rifle', range: 10, damage: 10, cooldown: 3.5, burst: 3, burstGap: 0.07, projectile: 'bullet', speed: 60, spread: 0.06, muzzleHeight: 0.4, targets: 'both', beat: true }),
    wreckTime: 0,
    siege: false,
  },
  // A walker with a clock face for a chest, its hands stepping on the beat, and a cannon either side of it.
  clockWalker: {
    id: 'clockWalker',
    name: 'Clockwork Walker',
    class: 'mech',
    category: 'vehicle',
    move: 'walker',
    role: 'frontline',
    model: 'clockWalker',
    hp: 250,
    armor: 6,
    speed: 2.4,
    turnRate: 2,
    radius: 1,
    sight: 17,
    turret: true,
    turretTurnRate: 2.4,
    weapon: weapon({ name: 'Twin cannon', range: 15, damage: 32, cooldown: 3.5, burst: 2, burstGap: 0.08, projectile: 'shell', speed: 36, splash: 1.2, spread: 0.05, muzzleHeight: 1.7, pierce: 0.2, beat: true }),
    wreckTime: 18,
    siege: false,
  },
  // A short four-legged walker carrying a squat mortar: it fires every other beat.
  clockMortar: {
    id: 'clockMortar',
    name: 'Mortar Walker',
    class: 'mech',
    category: 'vehicle',
    move: 'walker',
    role: 'artillery',
    model: 'clockMortar',
    hp: 140,
    armor: 3,
    speed: 2.1,
    turnRate: 2,
    radius: 0.9,
    sight: 16,
    turret: true,
    turretTurnRate: 2,
    weapon: weapon({ name: 'Walker mortar', range: 24, minRange: 6, damage: 52, cooldown: 7, projectile: 'artillery', speed: 15, splash: 2.4, spread: 0.1, arc: true, muzzleHeight: 1.6, beat: true }),
    wreckTime: 15,
    siege: true,
  },
  // Horologe's super: a great walking orrery, planets on rings round a glowing sun, each ring stepping round on the
  // beat. On the beat every planet fires at once, a ring of shells round it, and the sun's long gun every other beat.
  orrery: {
    id: 'orrery',
    name: 'Grand Orrery',
    class: 'mech',
    category: 'super',
    move: 'walker',
    role: 'frontline',
    model: 'orrery',
    hp: 950,
    armor: 16,
    speed: 1.5,
    turnRate: 1,
    radius: 1.8,
    sight: 21,
    turret: true,
    turretTurnRate: 1.2,
    weapon: weapon({ name: 'Planet guns', range: 13, damage: 30, cooldown: 3.5, projectile: 'shell', speed: 30, splash: 1.5, spread: 0.06, arc: true, muzzleHeight: 3, pierce: 0.25, nova: 8, beat: true }),
    mounts: [{ weapon: weapon({ name: 'Sun gun', range: 18, damage: 90, cooldown: 7, projectile: 'shell', speed: 40, splash: 1.8, spread: 0.03, muzzleHeight: 3.6, pierce: 0.5, beat: true }), mount: 'orrery#sun', turnRate: 1.2 }],
    wreckTime: 35,
    siege: false,
  },
  // Minefield: mines and the units that lay them (see minefield.ts).
  // A tracked minelayer: it tags along behind the army and drops a mine out of its rear chute every couple of seconds near the front.
  mineLayer: {
    id: 'mineLayer',
    name: 'Mine-laying Track',
    class: 'vehicle',
    category: 'vehicle',
    move: 'tracked',
    role: 'support',
    escorts: { alone: true, trail: 3 },
    model: 'mineLayer',
    hp: 220,
    armor: 5,
    speed: 2.6,
    turnRate: 1.8,
    radius: 1,
    sight: 16,
    turret: true,
    turretTurnRate: 3,
    weapon: weapon({ name: 'Machine gun', range: 11, damage: 5, cooldown: 1.1, burst: 3, burstGap: 0.1, projectile: 'bullet', speed: 60, spread: 0.07, muzzleHeight: 1.3, targets: 'both' }),
    lays: { every: 2.2, spacing: 2, ahead: 9 },
    wreckTime: 15,
    siege: false,
  },
  // A sapper with a carbine and a spade, who buries a mine where it stands every so often near the front.
  sapper: {
    id: 'sapper',
    name: 'Sapper',
    class: 'infantry',
    category: 'infantry',
    move: 'foot',
    role: 'frontline',
    model: 'sapper',
    hp: 20,
    armor: 0,
    speed: 1.6,
    turnRate: 6,
    radius: 0.3,
    sight: 14,
    turret: false,
    turretTurnRate: 6,
    weapon: weapon({ name: 'Carbine', range: 9, damage: 4, cooldown: 1.5, burst: 2, burstGap: 0.12, projectile: 'bullet', speed: 60, spread: 0.06, muzzleHeight: 0.4, targets: 'both' }),
    lays: { every: 9, spacing: 2, ahead: 3 },
    wreckTime: 0,
    siege: false,
  },
  // A light anti-tank gun behind a shield, moving at walking pace (it counts as infantry): long, hard-hitting shots at vehicles.
  atGun: {
    id: 'atGun',
    name: 'AT Gun',
    class: 'infantry',
    category: 'infantry',
    capCost: 2,
    move: 'foot',
    role: 'frontline',
    model: 'atGun',
    hp: 110,
    armor: 2,
    speed: 1.1,
    turnRate: 2,
    radius: 0.6,
    sight: 17,
    turret: false,
    turretTurnRate: 2,
    weapon: weapon({ name: 'AT gun', range: 17, damage: 52, cooldown: 3.4, projectile: 'shell', speed: 48, splash: 0.4, spread: 0.03, muzzleHeight: 0.6, pierce: 0.6, unitsOnly: true }),
    wreckTime: 8,
    siege: false,
  },
  // A heavy tank with a flail drum on two arms out in front: chains that thrash whatever it drives into. It goes for
  // buildings first (siege), so its attacks smash into an enemy base rather than trade at the front.
  flailTank: {
    id: 'flailTank',
    name: 'Flail Tank',
    class: 'vehicle',
    category: 'vehicle',
    move: 'tracked',
    role: 'frontline',
    model: 'flailTank',
    hp: 440,
    armor: 9,
    speed: 2.5,
    turnRate: 1.6,
    radius: 1.2,
    sight: 16,
    turret: false,
    turretTurnRate: 1.6,
    // Its reach runs out to the drum on its long arms, so it strikes from there rather than pushing the drum into its target.
    weapon: weapon({ name: 'Flail', range: 1.7, damage: 34, cooldown: 1.1, projectile: 'shell', speed: 1, muzzleHeight: 0.6, pierce: 0.4, melee: { style: 'thrust', lunge: 0.8, knock: 0.6, sweep: 0.6, sweepMost: 2, charge: 1.3 } }),
    wreckTime: 20,
    siege: true, // goes for buildings: it smashes its way into a base
  },
  // Minefield's super: a great four-legged walker with a hopper of mines on its back, sowing a field behind it as it
  // walks (wherever the front is), with twin cannons in its head.
  sower: {
    id: 'sower',
    name: 'The Sower',
    class: 'mech',
    category: 'super',
    move: 'walker',
    role: 'frontline',
    model: 'sower',
    hp: 1100,
    armor: 14,
    speed: 1.6,
    turnRate: 1,
    radius: 1.8,
    sight: 20,
    turret: true,
    turretTurnRate: 1.2,
    weapon: weapon({ name: 'Twin cannon', range: 17, damage: 48, cooldown: 3.2, burst: 2, burstGap: 0.2, projectile: 'shell', speed: 38, splash: 1.6, spread: 0.05, muzzleHeight: 2.6, pierce: 0.4 }),
    lays: { every: 0.8, spacing: 1.8 },
    wreckTime: 35,
    siege: false,
  },
  // Bulwark: works that move forward and stay put (see bulwark.ts and the bunker job in commander/engineers.ts).
  // From the precast yard: a turretless tank with its gun in a sloped casemate, a bunker that drives.
  assaultGun: {
    id: 'assaultGun',
    name: 'Assault Gun',
    class: 'vehicle',
    category: 'vehicle',
    move: 'tracked',
    role: 'frontline',
    model: 'assaultGun',
    hp: 260,
    armor: 9,
    speed: 2.1,
    turnRate: 1.3,
    radius: 1.15,
    sight: 18,
    // No turret: the whole hull turns to lay the gun, which traverses only a little in its mantlet.
    turret: false,
    turretTurnRate: 1.3,
    weapon: weapon({ name: 'Casemate gun', range: 17, damage: 56, cooldown: 4, projectile: 'shell', speed: 38, splash: 1.2, spread: 0.04, muzzleHeight: 0.92, pierce: 0.35 }),
    wreckTime: 20,
    siege: false,
  },
  // Bulwark's super: the Keep, a fortress folded up on four tracks. It drives with the army and, once the enemy
  // is near, sets down where it stands and unfolds into a fortress that never moves again (see bulwark.ts).
  keep: {
    id: 'keep',
    name: 'Keep',
    class: 'vehicle',
    category: 'super',
    move: 'tracked',
    role: 'frontline',
    model: 'keep',
    hp: 1500,
    armor: 16,
    speed: 1.6,
    turnRate: 0.6,
    // Narrower than its hull's corners so it fits the thin passes a battle tank does (at 2.4 it wedged on rugged maps).
    radius: 1.8,
    sight: 22,
    turret: true,
    turretTurnRate: 1.2,
    weapon: weapon({ name: 'Keep cannon', range: 18, damage: 55, cooldown: 3.4, projectile: 'shell', speed: 40, splash: 1.5, spread: 0.04, muzzleHeight: 2.35, pierce: 0.4 }),
    settles: { into: 'keepFort', time: 8, near: 20, most: 3, apart: 28 },
    wreckTime: 45,
    siege: true,
  },
  // Maelstrom (see maelstrom.ts). A banner bearer of each element: a light walker with a tall pole, its flag in the
  // element's colour, which comes out with every element team and keeps with it. Near it, units of its element
  // reload faster (its aura); kill it and the team fights on alone.
  fireBanner: bannerBearer('fireBanner', 'Fire Banner Bearer', 'fire'),
  frostBanner: bannerBearer('frostBanner', 'Frost Banner Bearer', 'frost'),
  vineBanner: bannerBearer('vineBanner', 'Vine Banner Bearer', 'vine'),
  stormBanner: bannerBearer('stormBanner', 'Storm Banner Bearer', 'storm'),
  // An agrav mortar with a weathervane on its mast: its shells take its team's element (or the nearest banner's).
  vaneMortar: {
    id: 'vaneMortar',
    name: 'Weathervane Mortar',
    class: 'vehicle',
    category: 'vehicle',
    move: 'hover',
    role: 'artillery',
    model: 'vaneMortar',
    hp: 110,
    armor: 3,
    speed: 2.8,
    turnRate: 2,
    radius: 0.9,
    sight: 20,
    turret: true,
    turretTurnRate: 1.6,
    // Plain shells with no element to take (see vaneShells for the four elements' shells).
    weapon: weapon({ name: 'Vane mortar', range: 20, minRange: 6, damage: 22, cooldown: 4.2, projectile: 'artillery', speed: 16, splash: 2, spread: 0.09, arc: true, muzzleHeight: 1.2 }),
    vane: true,
    wreckTime: 14,
    siege: true,
  },
  // Maelstrom's super unit: a tall walker in a slow ring of storm cloud, the four element banners on its back
  // (it rallies every element round it), with a lightning cannon.
  stormWalker: {
    id: 'stormWalker',
    name: 'Storm Walker',
    class: 'mech',
    category: 'super',
    move: 'walker',
    role: 'frontline',
    model: 'stormWalker',
    hp: 1250,
    armor: 18,
    speed: 1.3,
    turnRate: 0.8,
    radius: 1.9,
    sight: 20,
    turret: true,
    turretTurnRate: 1.2,
    weapon: weapon({ name: 'Storm cannon', range: 15, damage: 50, cooldown: 3, projectile: 'beam', speed: 120, spread: 0.02, muzzleHeight: 3.2, arcs: { jumps: 4, reach: 5, wet: 11, falloff: 0.75 } }),
    aura: { radius: 12, pace: 1.2, element: 'any', color: 0xd8e4ff },
    wreckTime: 35,
    siege: true,
    explodes: { damage: 200, radius: 5 },
    desperate: 0.25,
  },
  // Ironclad Sovereign (a boss's sandbox doctrine; see ironclad.ts): a rolling factory and the stamped tanks it pours out.
  // Behemoth's land cruiser, which the Ironclad shares: a land battleship with three turrets that each pick their own
  // target. In a fight it pulls up side on so all three bear (a broadside). A strong unit in ordinary numbers, not a super:
  // it takes three slots of the vehicle cap.
  landCruiser: {
    id: 'landCruiser',
    name: 'Land Cruiser',
    class: 'vehicle',
    category: 'vehicle',
    capCost: 2,
    move: 'tracked',
    role: 'frontline',
    model: 'landCruiser',
    hp: 1050,
    armor: 10,
    speed: 1.8,
    turnRate: 0.8,
    radius: 1.9,
    sight: 20,
    turret: true,
    turretTurnRate: 1.2,
    weapon: weapon({ name: 'Fore turret', range: 17, damage: 25, cooldown: 3.8, burst: 2, burstGap: 0.3, projectile: 'shell', speed: 36, splash: 1.2, spread: 0.05, muzzleHeight: 1.4, pierce: 0.3 }),
    mounts: [
      { weapon: weapon({ name: 'Midships turret', range: 17, damage: 25, cooldown: 3.8, burst: 2, burstGap: 0.3, projectile: 'shell', speed: 36, splash: 1.2, spread: 0.05, muzzleHeight: 2.3, pierce: 0.3 }), mount: 'landCruiser#mid', turnRate: 1.2 },
      { weapon: weapon({ name: 'Aft turret', range: 17, damage: 25, cooldown: 3.8, burst: 2, burstGap: 0.3, projectile: 'shell', speed: 36, splash: 1.2, spread: 0.05, muzzleHeight: 1.9, pierce: 0.3 }), mount: 'landCruiser#aft', turnRate: 1.2 },
    ],
    broadside: true,
    wreckTime: 40,
    siege: false,
  },
  // A stamped tank: a cheap pressed-steel hull with a short cannon, made in numbers. Weaker than a battle tank, and
  // takes a little over half its slot.
  stampedTank: {
    id: 'stampedTank',
    name: 'Stamped Tank',
    class: 'vehicle',
    category: 'vehicle',
    capCost: 0.6,
    move: 'tracked',
    role: 'frontline',
    model: 'stampedTank',
    hp: 110,
    armor: 3,
    speed: 2.7,
    turnRate: 1.8,
    radius: 0.95,
    sight: 17,
    turret: true,
    turretTurnRate: 2,
    weapon: weapon({ name: 'Short cannon', range: 14, damage: 26, cooldown: 3, projectile: 'shell', speed: 32, splash: 1.1, spread: 0.06, muzzleHeight: 0.9 }),
    wreckTime: 20,
    siege: false,
  },
  // The same stamped hull with twin flak guns: what a deck stamps out against aircraft.
  stampedFlak: {
    id: 'stampedFlak',
    name: 'Stamped Flak',
    class: 'vehicle',
    category: 'vehicle',
    capCost: 0.6,
    move: 'tracked',
    role: 'frontline',
    model: 'stampedFlak',
    hp: 100,
    armor: 3,
    speed: 2.7,
    turnRate: 1.8,
    radius: 0.95,
    sight: 17,
    turret: true,
    turretTurnRate: 3,
    weapon: weapon({ name: 'Twin flak', range: 14, damage: 8, cooldown: 2.2, burst: 4, burstGap: 0.15, projectile: 'shell', speed: 40, splash: 1.2, spread: 0.12, muzzleHeight: 1.1, targets: 'both' }),
    wreckTime: 20,
    siege: false,
  },
  // The same stamped hull with a rocket rack: what a deck stamps out against infantry.
  stampedRocket: {
    id: 'stampedRocket',
    name: 'Stamped Rocket Rack',
    class: 'vehicle',
    category: 'vehicle',
    capCost: 0.6,
    move: 'tracked',
    role: 'frontline',
    model: 'stampedRocket',
    hp: 100,
    armor: 3,
    speed: 2.7,
    turnRate: 1.8,
    radius: 0.95,
    sight: 17,
    turret: true,
    turretTurnRate: 1.8,
    weapon: weapon({ name: 'Rocket rack', range: 16, minRange: 4, damage: 15, cooldown: 5.5, burst: 4, burstGap: 0.18, projectile: 'missile', speed: 24, splash: 1.5, spread: 0.08, arc: true, muzzleHeight: 1.2 }),
    wreckTime: 20,
    siege: false,
  },  // A stamped-steel propeller fighter: slow for a plane, lightly armed, and quickly out of rounds, so it loops back
  // to rearm over the Sovereign (UnitDef.rearms) or its base, and out again.
  stampedPlane: {
    id: 'stampedPlane',
    name: 'Stamped Fighter',
    class: 'aircraft',
    category: 'air',
    move: 'air',
    role: 'frontline',
    model: 'stampedPlane',
    hp: 140,
    armor: 1,
    speed: 6,
    turnRate: 1.2,
    radius: 0.85,
    sight: 20,
    turret: false,
    turretTurnRate: 1.2,
    weapon: weapon({ name: 'Wing guns', range: 10, damage: 8, cooldown: 1.4, burst: 5, burstGap: 0.07, projectile: 'bullet', speed: 65, splash: 0.3, spread: 0.07, muzzleHeight: 0, targets: 'both' }),
    wreckTime: 8,
    siege: false,
    fixedWing: true,
    ammo: 6,
  },

  // Deckhands: the Ironclad's job infantry. They follow the tanks and weld up the hurt ones (any machine on the ground,
  // its own side's), and carry nothing to fight with but a sidearm. The torch's sparks are lobbed (arc), so the line of fire
  // never counts the very hull it's mending as in the way.
  deckhand: {
    id: 'deckhand',
    name: 'Deckhand',
    class: 'infantry',
    category: 'infantry',
    move: 'foot',
    role: 'support',
    escorts: { alone: true, trail: 2.5 },
    model: 'deckhand',
    hp: 30,
    armor: 0,
    speed: 1.7,
    turnRate: 6,
    radius: 0.3,
    sight: 12,
    turret: false,
    turretTurnRate: 6,
    weapon: weapon({ name: 'Welding torch', range: 3, damage: 0, cooldown: 1, projectile: 'weld', speed: 30, spread: 0.02, arc: true, muzzleHeight: 0.4, heals: 4, patches: true }),
    mounts: [{ weapon: { ...rifle, name: 'Sidearm', damage: 2, range: 8 }, turret: false }],
    wreckTime: 0,
    siege: false,
  },
  // The Ironclad Sovereign's super, the boss itself: a land dreadnought on rows of road wheels, with bow guns, two deck
  // turrets and three factory decks along its hull that stamp out tanks while it lives (see ironclad.ts). Each deck can be
  // knocked out on its own; the lights over its doors say what it's stamping.
  sovereign: {
    id: 'sovereign',
    name: 'Ironclad Sovereign',
    class: 'vehicle',
    category: 'super',
    move: 'amphibious',
    role: 'frontline',
    model: 'sovereign',
    hp: 2000,
    armor: 18,
    speed: 1.0,
    turnRate: 0.45,
    radius: 3.2,
    sight: 22,
    turret: true,
    turretTurnRate: 0.9,
    weapon: weapon({ name: 'Bow guns', range: 20, damage: 27, cooldown: 3.4, burst: 2, burstGap: 0.35, projectile: 'shell', speed: 42, splash: 1.6, spread: 0.04, muzzleHeight: 1.9, pierce: 0.4 }),
    mounts: [
      { weapon: weapon({ name: 'Deck turret', range: 15, damage: 8, cooldown: 1.2, burst: 5, burstGap: 0.08, projectile: 'bullet', speed: 60, spread: 0.07, muzzleHeight: 3.4, targets: 'both' }), mount: 'sovereign#fore', turnRate: 3 },
      { weapon: weapon({ name: 'Deck turret', range: 15, damage: 8, cooldown: 1.2, burst: 5, burstGap: 0.08, projectile: 'bullet', speed: 60, spread: 0.07, muzzleHeight: 3.2, targets: 'both' }), mount: 'sovereign#aft', turnRate: 3 },
    ],
    parts: [{ at: [0.55, 0], hp: 450 }, { at: [-1.1, 0], hp: 450 }, { at: [-2.75, 0], hp: 450 }],
    decks: { count: 3, every: 30, retool: 6, dies: { armour: 'stampedTank', air: 'stampedFlak', foot: 'stampedRocket' }, at: [0.55, -1.1, -2.75], doors: 1.6 },
    rearms: true,
    wreckTime: 50,
    siege: true,
  },
  // Overseer (boss): archive drones printed as the enemy calls for, plated against the weapon tags its studiers
  // have learned (see overseer.ts), archivist walkers that study the kills, and the core walker.
  // A lance drone: a small hovering shell with a short armour-piercing beam, against vehicles.
  lanceDrone: {
    id: 'lanceDrone',
    name: 'Lance Drone',
    class: 'vehicle',
    category: 'vehicle',
    capCost: 0.5,
    move: 'hover',
    role: 'frontline',
    model: 'lanceDrone',
    hp: 100,
    armor: 2,
    speed: 4.2,
    turnRate: 3,
    radius: 0.5,
    sight: 15,
    turret: true,
    turretTurnRate: 4,
    weapon: weapon({ name: 'Lance emitter', range: 11, damage: 24, cooldown: 2.4, projectile: 'beam', speed: 90, spread: 0.04, muzzleHeight: 1.1, pierce: 0.6 }),
    plated: true,
    wreckTime: 8,
    siege: false,
  },
  // A needle drone: a quick needle gun, against infantry.
  needleDrone: {
    id: 'needleDrone',
    name: 'Needle Drone',
    class: 'vehicle',
    category: 'vehicle',
    capCost: 0.5,
    move: 'hover',
    role: 'frontline',
    model: 'needleDrone',
    hp: 88,
    armor: 2,
    speed: 4.6,
    turnRate: 3.2,
    radius: 0.5,
    sight: 15,
    turret: true,
    turretTurnRate: 5,
    weapon: weapon({ name: 'Needle gun', range: 10, damage: 6, cooldown: 1.3, burst: 4, burstGap: 0.08, projectile: 'bullet', speed: 70, splash: 0.3, spread: 0.07, muzzleHeight: 1.1 }),
    plated: true,
    wreckTime: 8,
    siege: false,
  },
  // A ring drone: a ring of guns that tilts up, against aircraft only; it's the Overseer's anti-air.
  ringDrone: {
    id: 'ringDrone',
    name: 'Ring Drone',
    class: 'vehicle',
    category: 'vehicle',
    capCost: 0.5,
    move: 'hover',
    role: 'support',
    model: 'ringDrone',
    hp: 82,
    armor: 2,
    speed: 4.2,
    turnRate: 3,
    radius: 0.5,
    sight: 18,
    turret: true,
    turretTurnRate: 5,
    weapon: weapon({ name: 'Ring guns', range: 15, damage: 9, cooldown: 1, burst: 3, burstGap: 0.1, projectile: 'bullet', speed: 80, splash: 0.5, spread: 0.05, muzzleHeight: 1.2, targets: 'air' }),
    plated: true,
    wreckTime: 8,
    siege: false,
  },
  // An archivist walker: tall and thin, a scanning lamp for a head. It keeps behind the drones, studies the
  // ones that die near it, and burns at what it sees with the lamp.
  archivist: {
    id: 'archivist',
    name: 'Archivist Walker',
    class: 'mech',
    category: 'vehicle',
    move: 'walker',
    role: 'support',
    model: 'archivist',
    hp: 280,
    armor: 4,
    speed: 2.8,
    turnRate: 2.2,
    radius: 0.8,
    sight: 20,
    turret: true,
    turretTurnRate: 2.6,
    weapon: weapon({ name: 'Scanning lamp', range: 14, damage: 16, cooldown: 2, projectile: 'ray', speed: 90, spread: 0.04, muzzleHeight: 2.6, pierce: 0.3 }),
    studies: 18,
    // Not a fighter: a few of its own, outside the vehicle cap, so they can't crowd the drones out.
    fleet: 3,
    wreckTime: 20,
    siege: false,
  },
  // A kite drone: a drone pod lifted on four little rotors, its twin needle guns its fighter and its anti-air.
  kiteDrone: {
    id: 'kiteDrone',
    name: 'Kite Drone',
    class: 'aircraft',
    category: 'air',
    move: 'air',
    role: 'frontline',
    model: 'kiteDrone',
    hp: 70,
    armor: 1,
    speed: 5.5,
    turnRate: 3,
    radius: 0.5,
    sight: 16,
    turret: true,
    turretTurnRate: 5,
    weapon: weapon({ name: 'Needle guns', range: 9, damage: 5, cooldown: 1, burst: 3, burstGap: 0.1, projectile: 'bullet', speed: 60, spread: 0.07, muzzleHeight: 0.3, targets: 'both' }),
    wreckTime: 6,
    siege: false,
  },
  // Curators: low four-legged walkers carrying two of the archive's defensive systems each. Which kind the
  // factory builds leans toward what its memory racks hold (see overseer.ts guardFor).
  // A dome curator: an energy dome over the army round it (it stops direct fire), and a projector throwing up hologram drones.
  domeCurator: {
    id: 'domeCurator',
    name: 'Dome Curator',
    class: 'mech',
    category: 'vehicle',
    move: 'walker',
    role: 'support',
    model: 'domeCurator',
    hp: 240,
    armor: 5,
    speed: 2.7,
    turnRate: 2,
    radius: 1,
    sight: 18,
    turret: true,
    turretTurnRate: 3,
    weapon: weapon({ name: 'Point laser', range: 12, damage: 6, cooldown: 1, projectile: 'ray', speed: 120, spread: 0.03, muzzleHeight: 1.9, targets: 'both' }),
    // It keeps right behind a frontline unit of its own, so what it carries covers the army rather than the other curators.
    escorts: { alone: true, trail: 0.5 },
    shield: { radius: 6.5, hp: 240, regen: 20, rest: 3, downTime: 10 },
    projects: { units: ['holoDrone'], count: 3, every: 16 },
    wreckTime: 18,
    siege: false,
  },
  // A screen curator: point-defence lasers that burn shells and missiles out of the air, and a jamming mast that slows enemy reloads.
  screenCurator: {
    id: 'screenCurator',
    name: 'Screen Curator',
    class: 'mech',
    category: 'vehicle',
    move: 'walker',
    role: 'support',
    model: 'screenCurator',
    hp: 240,
    armor: 5,
    speed: 2.7,
    turnRate: 2,
    radius: 1,
    sight: 18,
    turret: true,
    turretTurnRate: 3,
    weapon: weapon({ name: 'Point laser', range: 12, damage: 6, cooldown: 1, projectile: 'ray', speed: 120, spread: 0.03, muzzleHeight: 1.9, targets: 'both' }),
    // It keeps right behind a frontline unit of its own, so what it carries covers the army rather than the other curators.
    escorts: { alone: true, trail: 0.5 },
    pointDefence: { range: 13, reload: 0.9 },
    jam: { radius: 13, pace: 0.72, every: 3 },
    wreckTime: 18,
    siege: false,
  },
  // A glitter curator: vents a cloud of glittering micro-mirrors round itself (Veil's haze: enemy shots through it go wild), and a hologram projector.
  glitterCurator: {
    id: 'glitterCurator',
    name: 'Glitter Curator',
    class: 'mech',
    category: 'vehicle',
    move: 'walker',
    role: 'support',
    model: 'glitterCurator',
    hp: 240,
    armor: 5,
    speed: 2.7,
    turnRate: 2,
    radius: 1,
    sight: 18,
    turret: true,
    turretTurnRate: 3,
    weapon: weapon({ name: 'Point laser', range: 12, damage: 6, cooldown: 1, projectile: 'ray', speed: 120, spread: 0.03, muzzleHeight: 1.9, targets: 'both' }),
    // It keeps right behind a frontline unit of its own, so what it carries covers the army rather than the other curators.
    escorts: { alone: true, trail: 0.5 },
    smokes: { radius: 7, rate: 1.3 },
    projects: { units: ['holoDrone'], count: 3, every: 16 },
    wreckTime: 18,
    siege: false,
  },
  // A hologram lance drone, thrown up by a curator's projector: it draws fire and does no harm (see mirage.ts).
  holoDrone: {
    id: 'holoDrone',
    name: 'Lance Drone (hologram)',
    class: 'vehicle',
    category: 'vehicle',
    capCost: 0,
    move: 'hover',
    role: 'frontline',
    model: 'lanceDrone',
    hp: 60,
    armor: 0,
    speed: 4.2,
    turnRate: 3,
    radius: 0.5,
    sight: 15,
    turret: true,
    turretTurnRate: 4,
    weapon: weapon({ name: 'Lance emitter', range: 11, damage: 0, cooldown: 2.4, projectile: 'beam', speed: 90, spread: 0.04, muzzleHeight: 1.1 }),
    decoy: { lasts: 20 },
    wreckTime: 0,
    siege: false,
  },
  // The Overseer's super unit, the core walker: a filing tower on legs, six memory racks down its sides.
  archiveCore: {
    id: 'archiveCore',
    name: 'Archive Core',
    class: 'mech',
    category: 'super',
    move: 'walker',
    role: 'frontline',
    model: 'archiveCore',
    hp: 1300,
    armor: 10,
    speed: 1.5,
    turnRate: 0.9,
    radius: 2,
    sight: 22,
    turret: true,
    turretTurnRate: 1.2,
    weapon: weapon({ name: 'Archive lance', range: 17, damage: 40, cooldown: 3.2, burst: 2, burstGap: 0.3, projectile: 'beam', speed: 90, spread: 0.03, muzzleHeight: 4.2, pierce: 0.5 }),
    studies: 22,
    racks: true,
    // The six memory racks, which wear away with its health (see overseer.ts).
    parts: [{ wears: true }, { wears: true }, { wears: true }, { wears: true }, { wears: true }, { wears: true }],
    wreckTime: 35,
    siege: false,
  },
  // Tether (Steelwire Combine; see tether.ts): units that ride a web of cables on pylons, the trucks that plant the
  // pylons, barrage balloons over them, winch tanks and the Skyhook.
  mastTruck: {
    id: 'mastTruck',
    name: 'Mast Truck',
    class: 'vehicle',
    category: 'vehicle',
    move: 'wheeled',
    role: 'support',
    model: 'mastTruck',
    hp: 160,
    armor: 3,
    speed: 3.2,
    turnRate: 2.2,
    radius: 0.9,
    sight: 14,
    turret: false,
    turretTurnRate: 2.4,
    weapon: weapon({ name: 'Cab machine gun', range: 9, damage: 4, cooldown: 1.2, burst: 3, burstGap: 0.1, projectile: 'bullet', speed: 60, spread: 0.08, muzzleHeight: 1.2 }),
    mast: true,
    // Put out by the cable works, not built: it takes no cap.
    capCost: 0,
    wreckTime: 12,
    siege: false,
  },
  gunGondola: {
    id: 'gunGondola',
    name: 'Gun Gondola',
    class: 'vehicle',
    category: 'vehicle',
    // Never driven: it hangs on the cables (see tether.ts). Hover keeps floods and the like from treating it as stuck in water.
    move: 'hover',
    role: 'frontline',
    model: 'gunGondola',
    hp: 230,
    armor: 5,
    speed: 3.6,
    turnRate: 3,
    radius: 1,
    sight: 20,
    turret: true,
    turretTurnRate: 2.4,
    // Twin autocannon under the car, firing down on what's below.
    weapon: weapon({ name: 'Twin autocannon', range: 17, damage: 16, cooldown: 1.6, burst: 2, burstGap: 0.15, projectile: 'shell', speed: 50, splash: 0.6, spread: 0.05, muzzleHeight: -0.6 }),
    cable: { kind: 'gun', hang: 1.6 },
    wreckTime: 18,
    siege: false,
  },
  cableCar: {
    id: 'cableCar',
    name: 'Cable Car',
    class: 'vehicle',
    category: 'vehicle',
    move: 'hover',
    role: 'support',
    model: 'cableCar',
    hp: 200,
    armor: 5,
    speed: 4.2,
    turnRate: 3,
    radius: 1,
    sight: 16,
    turret: true,
    turretTurnRate: 3,
    weapon: weapon({ name: 'Window gun', range: 12, damage: 5, cooldown: 1.1, burst: 3, burstGap: 0.1, projectile: 'bullet', speed: 60, spread: 0.08, muzzleHeight: -0.4 }),
    cable: { kind: 'car', hang: 1.8 },
    drops: { unit: 'trooper', count: 4, every: 8 },
    wreckTime: 18,
    siege: false,
  },
  barrageBalloon: {
    id: 'barrageBalloon',
    name: 'Barrage Balloon',
    class: 'aircraft',
    category: 'air',
    move: 'air',
    role: 'support',
    model: 'barrageBalloon',
    hp: 150,
    armor: 2,
    speed: 2.2,
    turnRate: 1.2,
    radius: 1.2,
    sight: 20,
    turret: true,
    turretTurnRate: 3,
    // A light flak gun in the basket: Tether's only anti-air besides the mooring cable itself.
    weapon: weapon({ name: 'Basket flak', range: 15, damage: 9, cooldown: 2, burst: 3, burstGap: 0.15, projectile: 'shell', speed: 40, splash: 1.1, spread: 0.12, muzzleHeight: -1.4, targets: 'air' }),
    altitude: 11,
    balloon: { snag: 45 },
    wreckTime: 10,
    siege: false,
  },
  winchTank: {
    id: 'winchTank',
    name: 'Winch Tank',
    class: 'vehicle',
    category: 'vehicle',
    move: 'tracked',
    role: 'frontline',
    model: 'winchTank',
    hp: 240,
    armor: 6,
    speed: 2.5,
    turnRate: 1.5,
    radius: 1.1,
    sight: 18,
    turret: true,
    turretTurnRate: 1.8,
    weapon: weapon({ name: 'Cannon', range: 15, damage: 40, cooldown: 3.2, projectile: 'shell', speed: 45, splash: 0.5, spread: 0.04, muzzleHeight: 1.1 }),
    // A harpoon on the hull: what it holds is reeled in toward the tank (and the gondolas over it).
    mounts: [{ weapon: weapon({ name: 'Winch harpoon', range: 14, damage: 20, cooldown: 9, projectile: 'arrow', speed: 28, spread: 0.04, muzzleHeight: 1.3, pierce: 0.3, harpoon: 5 }), mount: 'winchTank#harpoon', turnRate: 2 }],
    winch: { speed: 2.2, near: 5 },
    wreckTime: 20,
    siege: false,
  },
  skyhook: {
    id: 'skyhook',
    name: 'Skyhook',
    class: 'mech',
    category: 'super',
    move: 'walker',
    role: 'frontline',
    model: 'skyhook',
    hp: 1400,
    armor: 13,
    speed: 1.3,
    turnRate: 0.9,
    radius: 1.9,
    sight: 22,
    turret: true,
    turretTurnRate: 1.2,
    weapon: weapon({ name: 'Twin heavy cannon', range: 18, damage: 55, cooldown: 3.4, burst: 2, burstGap: 0.25, projectile: 'shell', speed: 46, splash: 1.2, spread: 0.04, muzzleHeight: 3.2, pierce: 0.3 }),
    // The hook on its boom: a harpoon that reels in what it holds.
    mounts: [{ weapon: weapon({ name: 'Skyhook', range: 16, damage: 45, cooldown: 7, projectile: 'arrow', speed: 30, spread: 0.03, muzzleHeight: 6, pierce: 0.4, harpoon: 6 }), mount: 'skyhook#hook', turnRate: 1.6 }],
    winch: { speed: 2.8, near: 5 },
    // Its mast carries the web: cables run out to it from the nearest pylon, so gondolas follow it into the fight.
    pylon: 8.6,
    wreckTime: 35,
    siege: false,
  },
} satisfies Record<string, UnitDef>;

export type UnitId = keyof typeof UNIT_DEFS;

export function unitDef(id: UnitId): UnitDef {
  return UNIT_DEFS[id];
}

/** Whether a unit is flesh and blood (UnitDef.organic, else infantry are and nothing else is). */
export function organic(def: UnitDef): boolean {
  return def.organic ?? def.class === 'infantry';
}
