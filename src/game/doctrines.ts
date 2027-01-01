import { BUILDING_DEFS, BuildingId, ProductionEntry } from './buildings';
import { UNIT_DEFS, UnitCategory, UnitDef, UnitId } from './units';
import type { SimContext } from './context';
import type { BuildingDef } from './buildings';
import { teamFor } from './maelstrom';
import type { SideOverrides } from './overrides';

/**
 * Doctrines: what kind of army a side fields. Every side picks one freely
 * (each faction slot has a default, see FACTIONS). A doctrine is data: which
 * units each production building turns out, how its unit caps lean, which
 * super unit its mech bay builds, and one signature building in its base.
 *
 * Every doctrine shares a core: rifle squads with an AT trooper (whose
 * missiles also bring down aircraft), the Scout Copter, a heavy unit that can
 * stand up to super units and buildings, the HQ and towers.
 */
export type DoctrineId = 'armour' | 'raiders' | 'legion' | 'bastion' | 'talon' | 'skyline' | 'tidewater' | 'firestorm' | 'aegis' | 'rime' | 'sabre' | 'cipher' | 'veil' | 'zenith' | 'hive' | 'nomad' | 'antiquity' | 'tin' | 'mirage' | 'verdant' | 'lodestar' | 'leviathan' | 'lumen' | 'quartermaster' | 'corsair' | 'patchwork' | 'myriad' | 'railhead' | 'tempest' | 'salvo' | 'armsmaster' | 'breacher' | 'overwatch' | 'bastionSpider' | 'pivot' | 'howl' | 'serum' | 'horologe' | 'minefield' | 'bulwark' | 'maelstrom' | 'ironclad' | 'overseer' | 'behemoth';

export interface DoctrineDef {
  id: DoctrineId;
  name: string;
  /** One line for the setup screen. */
  blurb: string;
  /** Multipliers on the settings' unit caps (missing categories are 1). */
  caps: Partial<Record<UnitCategory, number>>;
  /**
   * What each production building turns out, replacing its default table.
   * A `flagship` is a super unit the building also builds, on its own slow
   * timer (Tidewater's Dreadnought at the dock). A naval one doesn't take the
   * super cap from the mech bay's: it has a berth of its own (see caps.ts).
   */
  production: Partial<Record<BuildingId, { table: ProductionEntry[]; interval?: number; flagship?: { unit: UnitId; interval: number } }>>;
  /** Built in the base alongside the HQ, barracks, factory and mech bay. */
  signature: BuildingId;
  /** Built instead of a coastal signature building (see BuildingDef.coastal) when the base has no coast. */
  inland?: BuildingId;
  /**
   * Models its sides draw in place of shared ones, a look of its own for
   * units and buildings it borrows (the Ironclad's crawlers): model key to
   * model key. Only the drawing changes (see setSideLooks in render/models.ts).
   */
  looks?: Record<string, string>;
  /** Guard towers on top of the usual three. */
  extraTowers?: number;
  /** Eternal-mode reinforcement waves for a side with no production left. */
  waves: ProductionEntry[];
  /**
   * Units that spot for this doctrine's long-range guns, and how far round
   * them (see UnitDef.spots, which works for every doctrine).
   */
  spotters?: Partial<Record<UnitId, number>>;
  /**
   * A variant to try out, off by default: it's in the side's doctrine list
   * under "Test", but never in the variety pool, the sims' doctrine sweeps or
   * a faction's default. It wears the colours of the doctrine it varies.
   */
  testOf?: DoctrineId;
  /**
   * Production buildings whose squads come down by drop pod by the side's
   * beacon runners instead of walking out of the door (Zenith; see zenith.ts).
   */
  drops?: BuildingId[];
  /** With drops: a light vehicle that rides down in each pod of foot soldiers, if the vehicle cap has room (Zenith's drop buggy). */
  podRider?: UnitId;
  /**
   * At home in dense forest (Verdant): its units walk through thickets
   * without slowing or knocking the trees down, and their shots pass
   * between the trunks instead of hitting them (see woodland()).
   */
  woodland?: boolean;
  /**
   * Teams of the elements (Maelstrom; see maelstrom.ts): every vehicle batch
   * whose main unit fights in an element comes out as a team, with that
   * element's banner bearer and a weathervane mortar, and an element's teams
   * share a lane in an attack.
   */
  banners?: boolean;
  /**
   * An archive (Overseer; see overseer.ts): `own` are its own units, drawn
   * in its colours (drones wear their plating); everything else it fields is
   * a grey copy of another doctrine's.
   */
  archive?: { own: UnitId[] };
  /**
   * A line of battle (Behemoth; see behemoth.ts): its broadside units
   * (UnitDef.broadside) fighting near each other form up in one line on a
   * guide, all on the guide's heading, so the line wheels side on together.
   * Works on any broadside unit the side fields.
   */
  lineOfBattle?: boolean;
  /**
   * Changes to units this doctrine shares with another, for its own sides
   * only, as per-side overrides (see overrides.ts; applied before techs):
   * Behemoth's land cruisers take more of the cap than the Ironclad's.
   */
  overrides?: SideOverrides;
}

const rifleSquad = (riflemen: number, weight = 1, at = 1): ProductionEntry => ({ unit: 'trooper', weight, count: riflemen, with: { unit: 'atTrooper', count: at } });
/** Veil's squads: shades (riflemen who vanish when they stand still and hold fire) with an AT trooper. */
/** Veil's infantry: shades, AT troopers that hide, and nobody else (squads of 3 and 2 by turns at the barracks). */
const shadeSquad = (shades: number, weight = 1): ProductionEntry => ({ unit: 'shadeTrooper', weight, count: shades });

/** Armsmaster's squads: three power suits. */
const suitSquad = (weight = 1): ProductionEntry => ({ unit: 'powerSuit', weight, count: 3 });

/** Overwatch's spotter teams: two spotters, who spot for the sniper drones, with two riflemen to keep them alive. */
const spotterTeam = (weight = 1): ProductionEntry => ({ unit: 'spotter', weight, count: 2, with: { unit: 'trooper', count: 2 } });

/** Horologe's squads: clockwork troopers, who fire on the beat, and an ordinary AT trooper, who doesn't. */
const clockSquad = (troopers: number, weight = 1): ProductionEntry => ({ unit: 'clockTrooper', weight, count: troopers, with: { unit: 'atTrooper', count: 1 } });

/** Minefield's sapper teams: two sappers, who bury mines near the front, with two riflemen. */
const sapperTeam = (weight = 1): ProductionEntry => ({ unit: 'sapper', weight, count: 1, with: { unit: 'trooper', count: 3 } });

/** Behemoth's squads: marines and an AT trooper. */
const marineSquad = (marines: number, weight = 1): ProductionEntry => ({ unit: 'marine', weight, count: marines, with: { unit: 'atTrooper', count: 1 } });

/** Pivot's squads: mantis troopers and a shoulder rocketeer. */
const mantisSquad = (troopers: number, weight = 1): ProductionEntry => ({ unit: 'mantisTrooper', weight, count: troopers, with: { unit: 'shoulderTrooper', count: 1 } });

const CANONICAL: Record<Exclude<DoctrineId, 'bastionSpider'>, DoctrineDef> = {
  armour: {
    id: 'armour',
    name: 'Armour',
    blurb: 'Heavy tanks. Fewer infantry, more vehicles, flak tanks against infantry and aircraft, and the Lancer heavy tank from its tank depot. Super unit: the Titan.',
    caps: { infantry: 0.8, vehicle: 1.5 },
    production: {
      factory: {
        table: [
          { unit: 'tank', weight: 4, count: 1 },
          { unit: 'strider', weight: 0.8, count: 2 },
          { unit: 'flakTank', weight: 2, count: 1 },
          { unit: 'scout', weight: 0.8, count: 1 },
        ],
      },
      tankDepot: { table: [{ unit: 'lancer', weight: 1, count: 1 }], interval: 36 },
      mechbay: { table: [{ unit: 'titan', weight: 1, count: 1 }] },
    },
    signature: 'tankDepot',
    waves: [rifleSquad(4, 4), { unit: 'tank', weight: 3, count: 1 }, { unit: 'strider', weight: 2, count: 2 }, { unit: 'lancer', weight: 1, count: 1 }],
  },
  raiders: {
    id: 'raiders',
    name: 'Raiders',
    blurb: 'Fast trucks. Machine-gun trucks for infantry and scout buggies with recoilless rifles for armour, in numbers, rocket trucks for the heavy work, and a motor pool. Super unit: the Land-train, a stolen Railhead train on truck axles: three cars, machine guns on the lead car and rocket racks behind, all lost with the lead.',
    caps: { infantry: 0.8, vehicle: 1.7 },
    production: {
      factory: {
        table: [
          { unit: 'mgTruck', weight: 3, count: 2 },
          { unit: 'rocketTruck', weight: 1, count: 1 },
          { unit: 'buggy', weight: 1, count: 2 },
          { unit: 'scout', weight: 0.8, count: 1 },
        ],
        interval: 14,
      },
      motorPool: {
        table: [
          { unit: 'mgTruck', weight: 2, count: 2 },
          { unit: 'rocketTruck', weight: 0.5, count: 1 },
          { unit: 'buggy', weight: 1.5, count: 2 },
        ],
      },
      mechbay: { table: [{ unit: 'landTrain', weight: 1, count: 1 }] },
    },
    signature: 'motorPool',
    waves: [rifleSquad(4, 3), { unit: 'mgTruck', weight: 3, count: 2 }, { unit: 'buggy', weight: 2, count: 2 }, { unit: 'rocketTruck', weight: 1.5, count: 1 }],
  },
  legion: {
    id: 'legion',
    name: 'Legion',
    blurb: 'Infantry masses. Bigger squads, mortar teams, squad carriers and light tanks, with a barracks block. Its engineers dig trenches behind earth berms for the squads to hold. Super unit: the Siege Crawler, which drops off squads as it goes.',
    caps: { infantry: 1.9, vehicle: 0.8 },
    production: {
      // Big squads with two AT troopers each: the Legion's answer to armour is many rockets.
      barracks: { table: [rifleSquad(4, 3, 2), { unit: 'mortar', weight: 1.2, count: 2 }], interval: 11.5 },
      barracksBlock: { table: [rifleSquad(5, 2, 2), { unit: 'mortar', weight: 1.6, count: 3 }], interval: 12 },
      factory: {
        table: [
          { unit: 'carrier', weight: 2, count: 1 },
          { unit: 'lightTank', weight: 2, count: 1 },
          { unit: 'scout', weight: 0.8, count: 1 },
        ],
      },
      mechbay: { table: [{ unit: 'siegeCrawler', weight: 1, count: 1 }] },
    },
    signature: 'barracksBlock',
    waves: [rifleSquad(5, 5), { unit: 'mortar', weight: 1.5, count: 2 }, { unit: 'carrier', weight: 1.5, count: 1 }, { unit: 'lightTank', weight: 1.5, count: 1 }],
  },
  skyline: {
    id: 'skyline',
    name: 'Skyline',
    blurb: 'Aircraft. Gunships, bombers, strike jets and scout copters from its airpad, which they fly back to to rearm, flak walkers on the ground, a bigger air cap and fewer of everything else. Super unit: the Airship Carrier, which launches drones.',
    caps: { infantry: 0.8, vehicle: 1.2, air: 2.7 },
    production: {
      factory: {
        table: [
          { unit: 'tank', weight: 2, count: 1 },
          { unit: 'flakWalker', weight: 2, count: 1 },
        ],
      },
      airpad: {
        table: [
          { unit: 'gunship', weight: 2, count: 1 },
          { unit: 'bomber', weight: 1.2, count: 1 },
          { unit: 'jet', weight: 1.2, count: 2 },
          { unit: 'scout', weight: 1.5, count: 2 },
        ],
        interval: 19,
      },
      mechbay: { table: [{ unit: 'airship', weight: 1, count: 1 }] },
    },
    signature: 'airpad',
    waves: [rifleSquad(4, 4), { unit: 'tank', weight: 2, count: 1 }, { unit: 'gunship', weight: 2, count: 1 }, { unit: 'scout', weight: 1.5, count: 2 }],
  },
  bastion: {
    id: 'bastion',
    name: 'Bastion',
    blurb: 'Artillery and fortresses. Howitzers and railgun batteries that outrange everything else, a sensor mast that spots for them, comms arrays its engineers put up at the front, and extra guard towers. Super unit: the Fortress Walker, which spots for the guns round it.',
    caps: { vehicle: 1.1 },
    production: {
      factory: {
        table: [
          { unit: 'howitzer', weight: 2.4, count: 1 },
          { unit: 'tank', weight: 2, count: 1 },
          { unit: 'railgun', weight: 1.5, count: 1 },
          { unit: 'flakTank', weight: 1.2, count: 1 },
          { unit: 'scout', weight: 0.8, count: 1 },
        ],
        // Bastion has no second production building, so its factory works faster.
        interval: 16,
      },
      mechbay: { table: [{ unit: 'fortress', weight: 1, count: 1 }] },
    },
    signature: 'sensorMast',
    extraTowers: 2,
    waves: [rifleSquad(4, 4), { unit: 'tank', weight: 2, count: 1 }, { unit: 'howitzer', weight: 2, count: 1 }, { unit: 'railgun', weight: 1, count: 1 }],
    // Its scout copters fly ahead and call in the guns, like a little flying sensor mast.
    spotters: { scout: 14 },
  },
  talon: {
    id: 'talon',
    name: 'Talon',
    blurb: 'Walkers. Packs of striders, spider walkers that take any slope, and Warhound heavy walkers from its mech forge. Super unit: the Juggernaut.',
    caps: { infantry: 0.8, vehicle: 1.05 },
    production: {
      factory: {
        table: [
          { unit: 'strider', weight: 3, count: 3 },
          { unit: 'spider', weight: 3, count: 2 },
          { unit: 'warhound', weight: 0.7, count: 1 },
          { unit: 'scout', weight: 0.8, count: 1 },
        ],
      },
      mechForge: {
        table: [
          { unit: 'warhound', weight: 2, count: 1 },
          { unit: 'spider', weight: 1, count: 3 },
        ],
      },
      mechbay: { table: [{ unit: 'juggernaut', weight: 1, count: 1 }] },
    },
    signature: 'mechForge',
    waves: [rifleSquad(4, 3), { unit: 'strider', weight: 3, count: 3 }, { unit: 'spider', weight: 2, count: 2 }, { unit: 'warhound', weight: 1, count: 1 }],
  },
  tidewater: {
    id: 'tidewater',
    name: 'Tidewater',
    blurb: 'Hovers and boats. Tanks with some Skimmer hover tanks and amphibious transports, and missile boats from a dock on the coast (a hover pad if its base has none). Its engineers add a dock where the base has none, and dig canals that carry the boats further inland. Weaker on dry maps. Super units: the Hover Fortress from its mech bay, and the Dreadnought battleship from its dock.',
    caps: { infantry: 0.8, vehicle: 1.3 },
    production: {
      factory: {
        table: [
          { unit: 'tank', weight: 4.5, count: 1 },
          { unit: 'amphib', weight: 1, count: 1 },
          { unit: 'skimmer', weight: 1.5, count: 1 },
          { unit: 'scout', weight: 0.8, count: 1 },
        ],
        // Its vehicles come one at a time rather than in pairs of skimmers, so the factory works faster
        // (but not so fast as the land doctrines': its canals and boats carry more of the fight).
        interval: 14,
      },
      // Boats launch from the dock's door into the water, and only boats: skimmers come from the factory, and from
      // the hover pad a base without a coast starts with (a base with a dock gets none: see commander/engineers.ts).
      // The dock also lays down a Dreadnought now and then: a second super unit, beside the Hover Fortress.
      dock: { table: [{ unit: 'missileBoat', weight: 1, count: 2 }], interval: 22, flagship: { unit: 'dreadnought', interval: 80 } },
      hoverPad: { table: [{ unit: 'skimmer', weight: 1, count: 1 }, { unit: 'amphib', weight: 0.5, count: 1 }], interval: 26 },
      mechbay: { table: [{ unit: 'hoverFortress', weight: 1, count: 1 }] },
    },
    signature: 'dock',
    inland: 'hoverPad',
    waves: [rifleSquad(4, 4), { unit: 'tank', weight: 2, count: 1 }, { unit: 'amphib', weight: 1.5, count: 1 }, { unit: 'skimmer', weight: 1.5, count: 1 }],
  },
  firestorm: {
    id: 'firestorm',
    name: 'Firestorm',
    blurb: 'Flamethrowers. Flame troopers in the squads, scorch buggies from its fuel depot (which blows up when destroyed), cinder walkers and light tanks. Best in towns. Super unit: the Inferno Walker.',
    caps: { infantry: 1.15, vehicle: 1 },
    production: {
      barracks: {
        table: [
          rifleSquad(4, 2),
          { unit: 'flameTrooper', weight: 2, count: 3, with: { unit: 'atTrooper', count: 1 } },
        ],
      },
      factory: {
        table: [
          { unit: 'cinderWalker', weight: 2, count: 1 },
          { unit: 'lightTank', weight: 2.5, count: 1 },
          { unit: 'scorchBuggy', weight: 1, count: 2 },
          { unit: 'scout', weight: 0.8, count: 1 },
        ],
      },
      fuelDepot: { table: [{ unit: 'scorchBuggy', weight: 1, count: 2 }], interval: 30 },
      mechbay: { table: [{ unit: 'inferno', weight: 1, count: 1 }] },
    },
    signature: 'fuelDepot',
    waves: [rifleSquad(4, 3), { unit: 'flameTrooper', weight: 2, count: 3, with: { unit: 'atTrooper', count: 1 } }, { unit: 'cinderWalker', weight: 1.5, count: 1 }, { unit: 'scorchBuggy', weight: 1.5, count: 2 }],
  },
  aegis: {
    id: 'aegis',
    name: 'Aegis',
    blurb: 'Energy domes. Dome trucks throw a shield over the tanks they follow, lance walkers bore through armour and drain enemy domes, and its shield works keeps a big dome over the base. Shots from inside go out, but shells lobbed over the top and flame fall straight through. Super unit: the Citadel, a walker under a dome of its own.',
    caps: { infantry: 0.9, vehicle: 1.2 },
    production: {
      factory: {
        table: [
          { unit: 'tank', weight: 3, count: 1 },
          { unit: 'lanceWalker', weight: 2, count: 1 },
          { unit: 'domeTruck', weight: 1.3, count: 1 },
          { unit: 'flakTank', weight: 1, count: 1 },
          { unit: 'scout', weight: 0.8, count: 1 },
        ],
      },
      mechbay: { table: [{ unit: 'citadel', weight: 1, count: 1 }] },
    },
    signature: 'shieldWorks',
    waves: [rifleSquad(4, 4), { unit: 'tank', weight: 2, count: 1 }, { unit: 'lanceWalker', weight: 2, count: 1 }, { unit: 'domeTruck', weight: 1, count: 1 }],
  },
  rime: {
    id: 'rime',
    name: 'Rime',
    blurb: 'Frost. Cryo troopers and freezer trucks lay frost that slows its enemies right down (water freezes too, so boats crawl), and shard tanks shatter whatever stands on it. Fire melts the frost. Its cryo plant keeps the ground round the base frozen. Super unit: the Glacier, a walker that freezes the ground it walks on.',
    caps: { infantry: 0.9, vehicle: 1.45 },
    production: {
      barracks: {
        table: [
          rifleSquad(4, 2),
          { unit: 'cryoTrooper', weight: 2, count: 3, with: { unit: 'atTrooper', count: 1 } },
        ],
      },
      factory: {
        table: [
          { unit: 'shardTank', weight: 3, count: 1 },
          { unit: 'freezerTruck', weight: 1.8, count: 1 },
          { unit: 'tank', weight: 1.2, count: 1 },
          { unit: 'scout', weight: 0.8, count: 1 },
        ],
      },
      mechbay: { table: [{ unit: 'glacier', weight: 1, count: 1 }] },
    },
    signature: 'cryoPlant',
    waves: [rifleSquad(4, 3), { unit: 'cryoTrooper', weight: 2, count: 3, with: { unit: 'atTrooper', count: 1 } }, { unit: 'shardTank', weight: 2, count: 1 }, { unit: 'freezerTruck', weight: 1.5, count: 1 }],
  },
  sabre: {
    id: 'sabre',
    name: 'Sabre',
    blurb: 'Blade mechs. Packs of little duelists (two to a vehicle slot) in place of most of its infantry, and Reavers, heavy tanks whose turret is a great axe arm, all fighting hand to hand, with a gun each for what they can\'t reach. They charge what they can see and close to contact. Its duel hall turns out more duelists. Super unit: the Colossus, which hammers everything round it flying.',
    caps: { infantry: 0.55, vehicle: 1.45 },
    production: {
      barracks: { table: [rifleSquad(3, 1)], interval: 20 },
      factory: {
        table: [
          { unit: 'duelist', weight: 2.6, count: 3 },
          { unit: 'reaver', weight: 3.2, count: 1 },
          { unit: 'flakTank', weight: 1, count: 1 },
          { unit: 'scout', weight: 0.8, count: 1 },
        ],
      },
      mechbay: { table: [{ unit: 'colossus', weight: 1, count: 1 }] },
    },
    signature: 'duelHall',
    waves: [rifleSquad(3, 2), { unit: 'duelist', weight: 2.6, count: 3 }, { unit: 'reaver', weight: 2, count: 1 }],
  },
  cipher: {
    id: 'cipher',
    name: 'Cipher',
    blurb: 'Hacking. Hack vans lock on to an enemy vehicle and turn it to Cipher\'s side for a few seconds: it stops dead and fights whatever is round it, its old friends included, then comes back to itself and can\'t be turned again for a while. Drone operators in its squads, and the Overmind, send up drones that hunt infantry, and jammer walkers send out pulses that slow the enemy guns they reach. Its uplink mast turns out more and jams what comes at the base. Infantry and super units can\'t be hacked. Super unit: the Overmind, a walker with a hack array and a rack of drones on its back.',
    caps: { infantry: 1, vehicle: 1.1 },
    production: {
      barracks: { table: [rifleSquad(4, 3), { unit: 'droneOperator', weight: 1.5, count: 2 }] },
      factory: {
        table: [
          { unit: 'tank', weight: 3, count: 1 },
          { unit: 'hackVan', weight: 1.5, count: 1 },
          { unit: 'jammer', weight: 1.2, count: 1 },
          { unit: 'flakTank', weight: 0.8, count: 1 },
          { unit: 'scout', weight: 0.8, count: 1 },
        ],
      },
      mechbay: { table: [{ unit: 'overmind', weight: 1, count: 1 }] },
    },
    signature: 'uplinkMast',
    waves: [rifleSquad(4, 4), { unit: 'tank', weight: 2, count: 1 }, { unit: 'droneOperator', weight: 1, count: 2 }, { unit: 'hackVan', weight: 1, count: 1 }, { unit: 'jammer', weight: 1, count: 1 }],
  },
  veil: {
    id: 'veil',
    name: 'Veil',
    blurb: 'Haze and stealth. Smoke trucks lob canisters that leave a thin haze: shots into it or out of it go wild, except Veil\'s own. Its only infantry are shades, AT troopers that vanish while they hold their fire in a forest, by a building or in Veil\'s haze, even on the move, and ghost tanks fade from sight a few seconds after each shot. Spotters (towers, scout copters) see through stealth. It flies strike jets rather than scout copters. Its smoke stacks keep a haze over the base. Super unit: the Eclipse, a walker breathing out haze over the army round it.',
    caps: { infantry: 0.95, vehicle: 0.95 },
    production: {
      barracks: { table: [shadeSquad(3, 1), shadeSquad(2, 1)], interval: 17 },
      // Shades rather than the default trooper squads, so all its infantry hide.
      hq: { table: [shadeSquad(2, 1)] },
      barracksBlock: { table: [shadeSquad(2, 1)] },
      factory: {
        table: [
          { unit: 'ghostTank', weight: 3, count: 1 },
          { unit: 'smokeTruck', weight: 1.5, count: 1 },
          { unit: 'flakTank', weight: 1, count: 1 },
          { unit: 'jet', weight: 0.8, count: 1 },
        ],
      },
      mechbay: { table: [{ unit: 'eclipse', weight: 1, count: 1 }] },
    },
    signature: 'smokeStacks',
    waves: [shadeSquad(2, 4), { unit: 'ghostTank', weight: 2, count: 1 }, { unit: 'smokeTruck', weight: 1, count: 1 }],
  },
  zenith: {
    id: 'zenith',
    name: 'Zenith',
    blurb: 'Drops and orbital strikes. Its squads come down in drop pods by its beacon runners (fast scouts that keep with the army) or at outposts it holds, never out past the army, so reinforcements arrive at the front: a pod lets its squad out over a few seconds, a little drop buggy last, and shooting it cuts the squad short. Uplink trucks paint a ring on the ground and a few seconds later a beam comes down there; what\'s under it scatters. Its drop control calls down more squads. Super unit: the Lance Platform, a slow walker calling heavy strikes on anything its runners can see.',
    caps: { infantry: 0.7, vehicle: 1.8 },
    production: {
      barracks: { table: [rifleSquad(4, 3)], interval: 20 },
      factory: {
        table: [
          { unit: 'tank', weight: 3, count: 1 },
          { unit: 'uplinkTruck', weight: 2.6, count: 1 },
          { unit: 'beaconRunner', weight: 0.8, count: 1 },
          { unit: 'flakTank', weight: 0.9, count: 1 },
          { unit: 'scout', weight: 0.8, count: 1 },
        ],
        interval: 14,
      },
      mechbay: { table: [{ unit: 'lancePlatform', weight: 1, count: 1 }] },
    },
    signature: 'dropControl',
    drops: ['barracks', 'dropControl'],
    podRider: 'dropBuggy',
    waves: [rifleSquad(4, 4), { unit: 'tank', weight: 2, count: 1 }, { unit: 'uplinkTruck', weight: 1, count: 1 }, { unit: 'beaconRunner', weight: 1, count: 2 }],
    // Its runners mark targets for the uplinks and the Lance Platform.
    spotters: { beaconRunner: 14 },
  },
  hive: {
    id: 'hive',
    name: 'Hive',
    blurb: 'A swarm grown from wreckage. No rifle squads: its barracks breed packs of mites, knee-high biting bugs that climb over walls and buildings, and its fabricators crawl to the front and chew the wrecks there, the heaps and then the scrap buried under old battlefields, into more mites and little gun mites. So a long, bloody fight feeds it, and killing its fabricators starves it. Acid spitters take the place of flak, Ravager beetles are its heavies, and its Recycler eats whatever is wrecked near the base and turns out fabricators. Super unit: the Hive Mother, a towering brood mother that eats as she goes and sheds mites off her back.',
    caps: { infantry: 0.9, vehicle: 1.12 },
    production: {
      barracks: { table: [{ unit: 'mite', weight: 1, count: 4 }], interval: 23 },
      hq: { table: [{ unit: 'mite', weight: 1, count: 3 }] },
      barracksBlock: { table: [{ unit: 'mite', weight: 1, count: 4 }] },
      factory: {
        table: [
          { unit: 'fabricator', weight: 1, count: 1 },
          { unit: 'ravager', weight: 2.4, count: 1 },
          { unit: 'acidSpitter', weight: 2, count: 1 },
          { unit: 'gunMite', weight: 1.5, count: 3 },
          { unit: 'scout', weight: 0.6, count: 1 },
        ],
      },
      mechbay: { table: [{ unit: 'hiveMother', weight: 1, count: 1 }] },
    },
    signature: 'recycler',
    waves: [{ unit: 'mite', weight: 3, count: 10 }, { unit: 'gunMite', weight: 2, count: 3 }, { unit: 'fabricator', weight: 1, count: 1 }, { unit: 'ravager', weight: 1, count: 1 }],
  },

  nomad: {
    id: 'nomad',
    name: 'Nomad',
    blurb: 'A base that walks. Its HQ stays put, but its factories are crawlers: huge slow rigs that drive out and set up camp a set way behind the army, never behind the start. A camp takes a while to unfold and to pack up again; set up, it turns out squads, outriders and tanks close to the fight, and the wounded heal round it. When the army moves on, forward or back, the camps pack up and follow. Outriders, fast bikes with a pillion gunner, do the raiding. Super unit: the Ark, a land-ship with heavy cannons that drops off a squad now and then.',
    caps: { infantry: 0.9, vehicle: 1.5 },
    production: {
      factory: {
        table: [
          { unit: 'outrider', weight: 3, count: 2 },
          { unit: 'tank', weight: 2.5, count: 1 },
          { unit: 'rocketTruck', weight: 1.5, count: 1 },
          { unit: 'flakTank', weight: 1, count: 1 },
          { unit: 'scout', weight: 0.6, count: 1 },
        ],
      },
      mechbay: { table: [{ unit: 'ark', weight: 1, count: 1 }] },
    },
    signature: 'crawlerYard',
    waves: [rifleSquad(4, 3), { unit: 'outrider', weight: 3, count: 2 }, { unit: 'tank', weight: 2, count: 1 }, { unit: 'rocketTruck', weight: 1, count: 1 }],
  },

  antiquity: {
    id: 'antiquity',
    name: 'Antiquity',
    blurb: 'An ancient army, Roman and Chinese, against tanks: a silly underdog. Legionaries lock big shields in front, and bullets from in front mostly glance off (shells lobbed over the top don\'t); crossbowmen loose quick volleys, even at aircraft. Ballistae put bolts through armour, trebuchets lob stones a long way, hwachas fire racks of fire arrows, chariots and war elephants charge. Everything is cheap and there\'s lots of it. Super unit: the Bronze Colossus, a giant automaton with a great sword.',
    caps: { infantry: 1.2, vehicle: 1.4 },
    production: {
      barracks: { table: [{ unit: 'legionary', weight: 2, count: 6 }, { unit: 'crossbowman', weight: 1.5, count: 5 }], interval: 16 },
      hq: { table: [{ unit: 'legionary', weight: 1, count: 4 }, { unit: 'crossbowman', weight: 1, count: 4 }] },
      barracksBlock: { table: [{ unit: 'legionary', weight: 2, count: 6 }, { unit: 'crossbowman', weight: 1.5, count: 5 }] },
      factory: {
        table: [
          { unit: 'ballista', weight: 2, count: 2 },
          { unit: 'trebuchet', weight: 1.4, count: 1 },
          { unit: 'chariot', weight: 2, count: 2 },
          { unit: 'warElephant', weight: 1.6, count: 1 },
          { unit: 'hwacha', weight: 1.2, count: 1 },
          { unit: 'warKite', weight: 0.6, count: 1 },
        ],
        interval: 12.5,
      },
      mechbay: { table: [{ unit: 'bronzeColossus', weight: 1, count: 1 }] },
    },
    signature: 'castrum',
    waves: [{ unit: 'legionary', weight: 3, count: 6 }, { unit: 'crossbowman', weight: 2, count: 5 }, { unit: 'chariot', weight: 2, count: 2 }, { unit: 'warElephant', weight: 1, count: 1 }],
  },

  tin: {
    id: 'tin',
    name: 'Tin Soldiers',
    blurb: 'Clockwork toys at war: a silly one. Every toy runs down after a while and stops where it is to wind its key back up, and a hard enough knock tips it over onto its side for a few seconds. Tin soldiers with cork rifles, clockwork tanks, toy cannons and sparking tin robots; its toy box turns out more soldiers. Super unit: the Clockwork Giant, with a huge key turning in its back.',
    caps: { infantry: 1.05, vehicle: 1.4 },
    production: {
      barracks: { table: [{ unit: 'tinSoldier', weight: 1, count: 6 }], interval: 18 },
      hq: { table: [{ unit: 'tinSoldier', weight: 1, count: 4 }] },
      barracksBlock: { table: [{ unit: 'tinSoldier', weight: 1, count: 6 }] },
      factory: {
        table: [
          { unit: 'clockworkTank', weight: 3, count: 1 },
          { unit: 'toyCannon', weight: 1.6, count: 1 },
          { unit: 'tinRobot', weight: 2, count: 1 },
          { unit: 'flakTank', weight: 0.8, count: 1 },
          { unit: 'scout', weight: 0.6, count: 1 },
        ],
      },
      mechbay: { table: [{ unit: 'clockworkGiant', weight: 1, count: 1 }] },
    },
    signature: 'toyBox',
    waves: [{ unit: 'tinSoldier', weight: 3, count: 6 }, { unit: 'clockworkTank', weight: 2, count: 1 }, { unit: 'tinRobot', weight: 1, count: 1 }],
  },

  mirage: {
    id: 'mirage',
    name: 'Mirage',
    blurb: 'Holograms. Projector trucks throw up hologram prism tanks: they move and shoot like the real thing, see-through to us but not to the enemy, and their shots do no harm, so they draw fire until they\'re shot apart or fizzle out. Projectors only project in a fight, out in front toward the enemy. Prism tanks do the real work with their cannons, and its mirror array throws up more holograms by its own units in a fight. Super unit: the Fata Morgana, a tall walker crowned with mirrors that brings a whole column of holograms with it.',
    caps: { infantry: 0.9, vehicle: 1.42 },
    production: {
      factory: {
        table: [
          { unit: 'prismTank', weight: 4.2, count: 1 },
          { unit: 'projectorTruck', weight: 2, count: 1 },
          { unit: 'rocketTruck', weight: 1, count: 1 },
          { unit: 'flakTank', weight: 1, count: 1 },
          { unit: 'scout', weight: 0.6, count: 1 },
        ],
      },
      mechbay: { table: [{ unit: 'fataMorgana', weight: 1, count: 1 }] },
    },
    signature: 'mirrorArray',
    waves: [rifleSquad(4, 3), { unit: 'prismTank', weight: 4, count: 1 }, { unit: 'projectorTruck', weight: 1.5, count: 1 }],
  },

  verdant: {
    id: 'verdant',
    name: 'Verdant',
    blurb: 'Biotech. Grown hulls on machine legs. Stranglers lash vines that leave a patch of tangle where they land, ground grown over with vines that drags at enemies wading through it, worse than frost, though nothing shatters and it withers in a few seconds (fire burns it away). Seed mortars lob pods that burst into small thickets, a few trees that block shots until tanks crush them (only now and then, so the map doesn\'t fill up). Graft walkers are heavy walkers with claw arms and spine launchers, and its greenhouse grows more of both. Super unit: the Worldtree, a towering biotech walker under a canopy of leaf-panels that lashes vines and seeds thickets as it goes.',
    caps: { infantry: 0.9, vehicle: 0.95 },
    production: {
      factory: {
        table: [
          { unit: 'strangler', weight: 3, count: 1 },
          { unit: 'graftWalker', weight: 1.5, count: 1 },
          { unit: 'seedMortar', weight: 1.1, count: 1 },
          { unit: 'flakTank', weight: 1, count: 1 },
          { unit: 'scout', weight: 0.6, count: 1 },
        ],
      },
      mechbay: { table: [{ unit: 'worldTree', weight: 1, count: 1 }] },
    },
    signature: 'glasshouse',
    woodland: true,
    waves: [rifleSquad(4, 3), { unit: 'strangler', weight: 3, count: 2 }, { unit: 'graftWalker', weight: 1.5, count: 1 }, { unit: 'seedMortar', weight: 1, count: 1 }],
  },

  lodestar: {
    id: 'lodestar',
    name: 'Lodestar',
    blurb: 'Magnets and scrap. Magnet cranes fling the wrecks lying round them in long lobs, and can\'t throw with none in reach, so the longer a fight goes on the harder they hit; now and then a crane drags a heap of wrecks together into a scrap wall ahead of itself, low cover that crumbles after a while. Coil tanks put slugs through armour, and its scrapyard flings wrecks at attackers. Super unit: the Lodestone, a giant walker with a great magnet that hurls whole wrecks.',
    caps: { infantry: 0.9, vehicle: 1.5 },
    production: {
      factory: {
        table: [
          { unit: 'coilTank', weight: 2.5, count: 1 },
          { unit: 'magnetCrane', weight: 2, count: 1 },
          { unit: 'tank', weight: 1, count: 1 },
          { unit: 'flakTank', weight: 1, count: 1 },
          { unit: 'scout', weight: 0.6, count: 1 },
        ],
      },
      mechbay: { table: [{ unit: 'lodestone', weight: 1, count: 1 }] },
    },
    signature: 'scrapyard',
    waves: [rifleSquad(4, 3), { unit: 'coilTank', weight: 3, count: 1 }, { unit: 'magnetCrane', weight: 1.5, count: 1 }],
  },

  leviathan: {
    id: 'leviathan',
    name: 'Leviathan',
    blurb: 'One giant creature and its cult. No tanks: its barracks turn out cultists with old rifles and zealots who run at vehicles with satchel charges, and its factory whatever the faithful drove in on, rusty pilgrim trucks with a gun in the bed and farm tractors with whaling harpoons. Its real hope is the Leviathan, which hatches small, wades through rivers and lakes, and eats the wrecks round it as it goes, growing bigger, tougher and harder-hitting with every meal, though only so fast as the battle goes on, so one hatched late in a battle can feed straight up to a great size where the fighting has left wrecks. Besides its bite it breathes fire, throws a ring of spines when it\'s crowded and lobs acid pods at what keeps its distance, and when it\'s beaten it falls back to its shrine to mend. The shrine\'s idol burns attackers with its eyes. Super unit: the Leviathan.',
    caps: { infantry: 2.2, vehicle: 1 },
    production: {
      barracks: { table: [{ unit: 'cultist', weight: 2, count: 6 }, { unit: 'zealot', weight: 1, count: 4 }], interval: 12 },
      hq: { table: [{ unit: 'cultist', weight: 1, count: 4 }] },
      barracksBlock: { table: [{ unit: 'cultist', weight: 2, count: 6 }, { unit: 'zealot', weight: 1, count: 4 }] },
      // The odd stolen scout copter is all it has in the air.
      factory: { table: [{ unit: 'pilgrimTruck', weight: 2, count: 2 }, { unit: 'harpoonTractor', weight: 1.5, count: 1 }, { unit: 'zealot', weight: 1, count: 4 }, { unit: 'scout', weight: 0.4, count: 1 }], interval: 15.5 },
      mechbay: { table: [{ unit: 'leviathan', weight: 1, count: 1 }] },
    },
    signature: 'shrine',
    waves: [{ unit: 'cultist', weight: 3, count: 6 }, { unit: 'zealot', weight: 2, count: 4 }],
  },
  lumen: {
    id: 'lumen',
    name: 'Lumen',
    blurb: 'Light. Beam walkers fire thin beams that brighten and bite harder the longer they hold one target, so they melt what stands still and waste their heat on what scatters. Halo trucks follow the army with a laser that brings down aircraft and a ring of lasers that burns lobbed shells out of the air, and its halo array does the same over the base. Artillery and mortars struggle against it; energy domes soak its beams. Super unit: the Sunspire, a walker whose long beam builds up the furthest.',
    caps: { infantry: 1, vehicle: 1.2 },
    production: {
      barracks: { table: [rifleSquad(4, 3)] },
      hq: { table: [rifleSquad(4, 1)] },
      barracksBlock: { table: [rifleSquad(4, 1)] },
      factory: {
        table: [
          { unit: 'beamWalker', weight: 3, count: 1 },
          { unit: 'haloTruck', weight: 1.4, count: 1 },
          { unit: 'tank', weight: 1, count: 1 },
          { unit: 'scout', weight: 0.8, count: 1 },
        ],
      },
      mechbay: { table: [{ unit: 'sunspire', weight: 1, count: 1 }] },
    },
    signature: 'haloArray',
    waves: [rifleSquad(4, 4), { unit: 'beamWalker', weight: 2, count: 1 }, { unit: 'haloTruck', weight: 1, count: 1 }],
  },
  quartermaster: {
    id: 'quartermaster',
    name: 'Quartermaster',
    blurb: 'Supply. Its gunners, heavy gun tanks, flak tanks, rocket haulers and the Marshal carry their own ammunition: well supplied they fire a fifth faster, running low they slow, and nearly dry they drop back to resupply. Unarmed supply trucks from its depot follow the army handing out rounds and shuttle back to load up, its engineers put up forward dumps behind the line to shorten the trip, and the depot feeds the base. Quad flak tanks keep the sky clear and rocket haulers empty their whole magazine in one salvo, both at a great cost in rounds. Cut off the trucks and its guns falter. Super unit: the Marshal, a heavy tank with a huge six-barrelled rotary cannon that goes through shells fastest of all.',
    caps: { infantry: 1, vehicle: 1.05 },
    production: {
      barracks: { table: [{ unit: 'gunner', weight: 3, count: 3, with: { unit: 'atTrooper', count: 1 } }, rifleSquad(4, 1)] },
      hq: { table: [{ unit: 'gunner', weight: 1, count: 3, with: { unit: 'atTrooper', count: 1 } }] },
      barracksBlock: { table: [{ unit: 'gunner', weight: 1, count: 3, with: { unit: 'atTrooper', count: 1 } }] },
      factory: {
        table: [
          { unit: 'heavyTank', weight: 4, count: 1 },
          { unit: 'quadFlak', weight: 1, count: 1 },
          { unit: 'rocketHauler', weight: 0.8, count: 1 },
          { unit: 'scout', weight: 0.8, count: 1 },
        ],
      },
      mechbay: { table: [{ unit: 'marshal', weight: 1, count: 1 }] },
    },
    signature: 'depot',
    waves: [{ unit: 'gunner', weight: 4, count: 3, with: { unit: 'atTrooper', count: 1 } }, { unit: 'heavyTank', weight: 2, count: 1 }, { unit: 'supplyTruck', weight: 1, count: 1 }],
  },
  corsair: {
    id: 'corsair',
    name: 'Corsair',
    blurb: 'Boarding. Harpoon trucks fire a harpoon on a cable into an enemy vehicle and pin it in place, and boarding buggies wait behind them, then run a crew in beside a pinned or badly hurt vehicle to climb in and fight its crew for it: a vehicle they win turns Corsair colours and fights for it. Prizes count in its unit cap, so a run of captures can leave it building nothing more until it loses some. Super units can\'t be boarded. Its engineers put up a dock on a shore near the base, which launches light gunboats. Super unit: the Galleon, a warship’s hull on two legs with a broadside of deck cannons that puts a boarding party over the rail every so often.',
    caps: { infantry: 1.1, vehicle: 1.2 },
    production: {
      barracks: { table: [rifleSquad(4, 1)] },
      hq: { table: [rifleSquad(4, 1)] },
      barracksBlock: { table: [rifleSquad(4, 1)] },
      factory: {
        table: [
          { unit: 'tank', weight: 4, count: 1 },
          { unit: 'harpoonTruck', weight: 0.6, count: 1 },
          { unit: 'boardingBuggy', weight: 1.2, count: 1 },
          { unit: 'flakTank', weight: 1, count: 1 },
          { unit: 'scout', weight: 0.8, count: 1 },
        ],
      },
      mechbay: { table: [{ unit: 'galleon', weight: 1, count: 1 }] },
      // A dock on a shore near the base, if it has one (its engineers put it up), launches light gunboats.
      dock: { table: [{ unit: 'gunboat', weight: 1, count: 1 }], interval: 30 },
    },
    signature: 'prizeYard',
    waves: [{ unit: 'boardingBuggy', weight: 2, count: 1 }, rifleSquad(4, 2), { unit: 'tank', weight: 2, count: 1 }, { unit: 'harpoonTruck', weight: 1, count: 1 }],
  },
  patchwork: {
    id: 'patchwork',
    name: 'Patchwork',
    blurb: 'Salvage. Its salvage trucks hook the hulks of destroyed vehicles, anyone\'s, and tow them back to its junkyard, where each one is welded into a scrap tank: a tank hull with a gun off something else and a machine gun bolted on. The longer the fight and the more that dies, the more it fields; catch the trucks on the way home and the hulks go nowhere. Super unit: the Chimera, a tank turret on legs with a rocket pod on its back, which eats the hulks it walks past to patch itself up.',
    caps: { infantry: 1, vehicle: 1.1 },
    production: {
      barracks: { table: [rifleSquad(4, 2), { unit: 'atTrooper', weight: 1, count: 3 }] },
      hq: { table: [rifleSquad(4, 1)] },
      barracksBlock: { table: [rifleSquad(4, 1)] },
      factory: {
        table: [
          { unit: 'tank', weight: 3, count: 1 },
          { unit: 'salvageTruck', weight: 1, count: 1 },
          { unit: 'flakTank', weight: 1, count: 1 },
          { unit: 'scout', weight: 0.8, count: 1 },
        ],
      },
      mechbay: { table: [{ unit: 'chimera', weight: 1, count: 1 }] },
    },
    signature: 'junkyard',
    waves: [rifleSquad(4, 3), { unit: 'tank', weight: 2, count: 1 }, { unit: 'salvageTruck', weight: 1, count: 1 }],
  },
  myriad: {
    id: 'myriad',
    name: 'Myriad',
    blurb: 'Segmented creatures. Its factory and brood pit turn out Myriads, few but strong: six-segment centipedes with a heavy cannon in the head, guns on every segment and a mortar on every third, and Carapaces, trilobites with a broad armoured shield of a head that ram in and crush what they meet; Skitter Tanks, tank turrets on six legs, fight alongside. A myriad loses segments, not its life: a hit on its head takes off its last segment instead, and one cut through the middle splits in two. Myriads circle what they fight so every segment fires. A myriad that comes to lie across a river stops there for a while as a bridge, and anyone can drive over its back. Super unit: the Worm King, eight armoured segments long, with a maw cannon in its head.',
    caps: { infantry: 1, vehicle: 1.1 },
    production: {
      barracks: { table: [rifleSquad(4, 2), { unit: 'atTrooper', weight: 1, count: 3 }] },
      hq: { table: [rifleSquad(4, 1)] },
      barracksBlock: { table: [rifleSquad(4, 1)] },
      factory: {
        table: [
          { unit: 'skitterTank', weight: 3, count: 1 },
          { unit: 'flakTank', weight: 1, count: 1 },
          { unit: 'scout', weight: 0.6, count: 1 },
        ],
      },
      mechbay: { table: [{ unit: 'wormKing', weight: 1, count: 1 }] },
    },
    signature: 'broodPit',
    waves: [rifleSquad(4, 2), { unit: 'skitterTank', weight: 2, count: 1 }, { unit: 'carapace', weight: 1, count: 1 }],
  },  railhead: {
    id: 'railhead',
    name: 'Railhead',
    blurb: 'Armoured trains on track laid in the battle. Nothing is laid at the start: its track layers drive out from the rail yard and put the line down length by length toward the enemy, holding back when enemies are near the end. The yard turns out war trains (a gun locomotive pulling a gun car, a troop car that lets off squads at the railhead, and a flak car) and artillery trains, which run out to the end of the track and fight from there. Shells that burst on the track break it; trains stop at the break and the layers go back to mend it. Tanks and infantry from the factory and barracks fight off the line. Super unit: the railway gun, a great gun on the track that stops and fires a very long way.',
    caps: { infantry: 1, vehicle: 1.1 },
    production: {
      barracks: { table: [rifleSquad(4, 2), { unit: 'atTrooper', weight: 1, count: 3 }] },
      hq: { table: [rifleSquad(4, 1)] },
      barracksBlock: { table: [rifleSquad(4, 1)] },
      factory: {
        table: [
          { unit: 'tank', weight: 4, count: 1 },
          { unit: 'flakTank', weight: 1, count: 1 },
          { unit: 'scout', weight: 0.8, count: 1 },
        ],
      },
      mechbay: { table: [{ unit: 'railwayGun', weight: 1, count: 1 }] },
    },
    signature: 'railYard',
    waves: [rifleSquad(4, 3), { unit: 'tank', weight: 2, count: 1 }],
  },
  tempest: {
    id: 'tempest',
    name: 'Tempest',
    blurb: 'Lightning. Its arc troopers, arc tanks and pylons fire bolts that jump from the enemy they hit to the next one close by, and the next, much further over water and wet ground. Capacitor spiders walk into the enemy and let go a shock at everything round them at once, wider over the wet. Its engineers put up arc pylons at the front. Hose trucks soak the ground round what they aim at to carry the arcs, and their light coilguns are, with its AT troopers, all it has against armour: the arcs do little to it. Wet ground also puts out fire. Super unit: the Thunderhead, a heavy storm bomber that rains on the ground below from its spray booms and strikes with lightning.',
    caps: { infantry: 1, vehicle: 1.1 },
    production: {
      barracks: { table: [{ unit: 'arcTrooper', weight: 2, count: 4 }, { unit: 'atTrooper', weight: 1.2, count: 3 }] },
      hq: { table: [{ unit: 'arcTrooper', weight: 1, count: 3 }] },
      barracksBlock: { table: [{ unit: 'arcTrooper', weight: 1, count: 4 }] },
      factory: {
        table: [
          { unit: 'arcTank', weight: 3, count: 1 },
          { unit: 'hoseTruck', weight: 1.4, count: 1 },
          { unit: 'capacitorSpider', weight: 1, count: 1 },
          { unit: 'flakTank', weight: 1, count: 1 },
          { unit: 'scout', weight: 0.6, count: 1 },
        ],
      },
      mechbay: { table: [{ unit: 'thunderhead', weight: 1, count: 1 }] },
    },
    signature: 'pylonWorks',
    waves: [{ unit: 'arcTrooper', weight: 3, count: 4 }, { unit: 'atTrooper', weight: 1, count: 3 }, { unit: 'arcTank', weight: 2, count: 1 }, { unit: 'hoseTruck', weight: 1, count: 1 }],
  },  salvo: {
    id: 'salvo',
    name: 'Salvo',
    blurb: 'Missiles. Its launcher trucks fire slow missiles from a long way off, spotted for by its scout copters, and payload walkers carry one big missile each for closer in; the missiles fly like small aircraft, so anything that shoots at aircraft can pick them off, and one shot down comes down and bursts weaker where it falls. Its missile works sends a long-range missile from its silo now and then. Battle tanks and infantry hold the line. Its guns don\'t shoot at aircraft, so its anti-air is flak tanks. Super unit: the Starfall, a tracked launcher whose great missile splits into six warheads over the enemy.',
    caps: { infantry: 1, vehicle: 1.05 },
    production: {
      barracks: { table: [rifleSquad(4, 2), { unit: 'atTrooper', weight: 1, count: 3 }] },
      hq: { table: [rifleSquad(4, 1)] },
      barracksBlock: { table: [rifleSquad(4, 1)] },
      factory: {
        table: [
          { unit: 'tank', weight: 3, count: 1 },
          { unit: 'launcherTruck', weight: 1, count: 1 },
          { unit: 'payloadWalker', weight: 1, count: 1 },
          { unit: 'flakTank', weight: 1, count: 1 },
          { unit: 'scout', weight: 1.5, count: 1 },
        ],
      },
      mechbay: { table: [{ unit: 'starfall', weight: 1, count: 1 }] },
    },
    signature: 'missileWorks',
    // Its scout copters spot for the launcher trucks and the silo, so they can use their full range.
    spotters: { scout: 14 },
    waves: [rifleSquad(4, 3), { unit: 'tank', weight: 2, count: 1 }, { unit: 'launcherTruck', weight: 1, count: 1 }],
  },
  armsmaster: {
    id: 'armsmaster',
    name: 'Armsmaster',
    blurb: 'Power suits. Few soldiers, each in powered armour firing a rifle and a rocket at once and swinging a halberd at any infantry it walks into; they stand off from vehicles, aircraft and buildings and shoot. Hovering agrav APCs bring them up and drop them at the fight, and their twin autocannons are its tank guns and its anti-air: no battle tanks, no flak tanks. Rail skiffs hang back and pick at the enemy from long range. Dropships from its armoury land a squad in the fight now and then. Super unit: the Paragon, a giant power suit with a great halberd that runs in and soaks up the fire.',
    caps: { infantry: 0.9, vehicle: 0.85 },
    production: {
      barracks: { table: [suitSquad(1)], interval: 26 },
      hq: { table: [suitSquad(1)] },
      barracksBlock: { table: [suitSquad(1)] },
      factory: {
        table: [
          { unit: 'agravApc', weight: 3, count: 1 },
          { unit: 'railSkiff', weight: 1.2, count: 1 },
          { unit: 'scout', weight: 0.6, count: 1 },
        ],
      },
      mechbay: { table: [{ unit: 'paragon', weight: 1, count: 1 }] },
    },
    signature: 'armoury',
    waves: [suitSquad(3), { unit: 'agravApc', weight: 2, count: 1 }, { unit: 'railSkiff', weight: 1, count: 1 }],
  },
  breacher: {
    id: 'breacher',
    name: 'Breacher',
    blurb: 'Shotguns. Its breachers, shotgun tanks, breacher vans and shield walkers fire cones of pellets that shred anything bunched up close, and each pellet pierces some armour, so vehicles feel them too. They have to close to do it: shield walkers lead with great riot shields that soak up fire from in front until they break, and a broken shield only comes back once the walker has mended to full at home. The vans drop squads of breachers, who carry charges for walls and buildings. Walkers and tanks also carry a long, weak cannon for what they can\'t reach. Super unit: the Magistrate, a walker with one great shotgun.',
    caps: { infantry: 1, vehicle: 1 },
    production: {
      barracks: { table: [rifleSquad(4, 2), { unit: 'breacher', weight: 1.5, count: 4 }] },
      hq: { table: [rifleSquad(4, 1)] },
      barracksBlock: { table: [rifleSquad(4, 1), { unit: 'breacher', weight: 1, count: 4 }] },
      factory: {
        table: [
          { unit: 'shotgunTank', weight: 3, count: 1 },
          { unit: 'breacherVan', weight: 1.5, count: 1 },
          { unit: 'flakTank', weight: 0.4, count: 1 },
          { unit: 'scout', weight: 0.6, count: 1 },
        ],
      },
      mechbay: { table: [{ unit: 'magistrate', weight: 1, count: 1 }] },
    },
    signature: 'precinct',
    waves: [rifleSquad(4, 2), { unit: 'breacher', weight: 2, count: 4 }, { unit: 'shotgunTank', weight: 2, count: 1 }, { unit: 'shieldWalker', weight: 1, count: 1 }],
  },
  overwatch: {
    id: 'overwatch',
    name: 'Overwatch',
    blurb: 'Sniper drones. They hang high over the field and well back, and fire long rifles at whatever its spotter teams on the ground can see, with a faint line from the spotter to the mark. A drone sees little for itself: kill or outrun the spotters and the drones have to come in close, into the enemy\'s flak. Battle tanks, flak tanks and watch striders (short-gunned striders with a telescope for a cockpit, which walk up with the line and spot too) fight on the ground; no scout copters. Each drone hangs back behind a spotter of its own, so they spread out along the line. Super unit: the Eye, a tall walker with a great optic for a head that sees far enough for its own heavy rifle.',
    caps: { infantry: 0.9, vehicle: 0.7, air: 3.5 },
    production: {
      barracks: { table: [rifleSquad(4, 2), spotterTeam(1.6)] },
      hq: { table: [rifleSquad(4, 1), spotterTeam(1)] },
      barracksBlock: { table: [rifleSquad(4, 1), spotterTeam(1)] },
      factory: {
        table: [
          { unit: 'tank', weight: 1.6, count: 1 },
          { unit: 'watchStrider', weight: 2, count: 1 },
          { unit: 'flakTank', weight: 1, count: 1 },
        ],
      },
      mechbay: { table: [{ unit: 'eye', weight: 1, count: 1 }] },
    },
    signature: 'droneLoft',
    waves: [rifleSquad(4, 2), spotterTeam(2), { unit: 'tank', weight: 2, count: 1 }, { unit: 'sniperDrone', weight: 2, count: 1 }],
    // Only its spotters and watch striders on the ground mark targets for the drones.
    spotters: { spotter: 17, watchStrider: 17 },
  },
  pivot: {
    id: 'pivot',
    name: 'Pivot',
    blurb: 'Units that change shape. Its siege tanks drive up like battle tanks, then plant and unfold into siege guns with twice the reach that can\'t move until they fold up again; its scout copters spot for them. Walker-jets fold into jets to cross the field and land to fight as walkers. Its APCs roll fast on wheels and stand up on short legs near the fight, where they drop a squad, and their flak guns are its anti-air. Its troopers carry mantis blades for whatever gets close, and its AT troopers a rocket on the shoulder. Every switch takes a moment, standing still and holding fire. Super unit: the Janus, a great walker that folds down onto the tracks on its feet to drive as a tank.',
    caps: { infantry: 0.9, vehicle: 1.4 },
    production: {
      barracks: { table: [mantisSquad(4, 1)] },
      hq: { table: [mantisSquad(4, 1)] },
      barracksBlock: { table: [mantisSquad(4, 1)] },
      factory: {
        table: [
          { unit: 'siegeTank', weight: 3, count: 1 },
          { unit: 'pivotApc', weight: 1.6, count: 1 },
          { unit: 'scout', weight: 0.9, count: 1 },
        ],
      },
      mechbay: { table: [{ unit: 'janus', weight: 1, count: 1 }] },
    },
    signature: 'foldWorks',
    waves: [mantisSquad(4, 3), { unit: 'siegeTank', weight: 2, count: 1 }, { unit: 'walkerJet', weight: 1, count: 1 }, { unit: 'pivotApc', weight: 1, count: 1 }],
    // Its scout copters spot for the planted siege guns.
    spotters: { scout: 14 },
  },
  howl: {
    id: 'howl',
    name: 'Howl',
    blurb: 'Sound. Its sonic cannons fire pulses from a great horn that hurt and throw vehicles back, off roads, off bridges and shores into the water to drown; subwoofer trucks fight at the long reach of their low note, which rattles everything it catches so their shots go wide (soldiers worst), and sends squads to ground, firing slower, for a few seconds. Battle tanks, flak tanks, scout copters and ordinary infantry fight beside them. Its echo hall turns out more sonic cannons. Super unit: the Shatterbird, a delta-winged plane that runs along the front and leaves a line of sonic booms behind it.',
    caps: { infantry: 1, vehicle: 1.2 },
    production: {
      barracks: { table: [rifleSquad(4, 2), { unit: 'atTrooper', weight: 1, count: 3 }] },
      hq: { table: [rifleSquad(4, 1)] },
      barracksBlock: { table: [rifleSquad(4, 1)] },
      factory: {
        table: [
          { unit: 'tank', weight: 2.1, count: 1 },
          { unit: 'sonicCannon', weight: 1.5, count: 1 },
          { unit: 'loudspeakerTruck', weight: 1.7, count: 1 },
          { unit: 'flakTank', weight: 1, count: 1 },
          { unit: 'scout', weight: 0.7, count: 1 },
        ],
      },
      mechbay: { table: [{ unit: 'shatterbird', weight: 1, count: 1 }] },
    },
    signature: 'echoHall',
    waves: [rifleSquad(4, 3), { unit: 'tank', weight: 2, count: 1 }, { unit: 'sonicCannon', weight: 1.5, count: 1 }, { unit: 'loudspeakerTruck', weight: 1, count: 1 }],
  },
  serum: {
    id: 'serum',
    name: 'Serum',
    blurb: 'Beasts. Packs of mutant wolves run out of its kennels, and pen trucks from the factory drive up and let a mutant tiger out near the fight, then grow another; all of them fight in melee, fast and fragile. Dart trucks hang back behind them and fire stimulant darts into whichever of its own beasts or soldiers is hurt worst (never a machine): the dart mends it and sends it into a rage for a few seconds, faster and quicker to strike, swollen and red. The trucks are its weak point: hunt them down. Ordinary troopers and AT troopers from the barracks (its only anti-air, besides scout copters); no tanks. Super unit: the giant gorilla, which wades in and smashes everything round it.',
    caps: { infantry: 1.5, vehicle: 1 },
    production: {
      barracks: { table: [rifleSquad(4, 2), { unit: 'atTrooper', weight: 1.2, count: 3 }] },
      hq: { table: [rifleSquad(4, 1)] },
      barracksBlock: { table: [rifleSquad(4, 1)] },
      factory: {
        table: [
          { unit: 'penTruck', weight: 1.5, count: 1 },
          { unit: 'dartTruck', weight: 1.6, count: 1 },
          { unit: 'scout', weight: 0.7, count: 1 },
        ],
      },
      mechbay: { table: [{ unit: 'gorilla', weight: 1, count: 1 }] },
    },
    signature: 'kennels',
    waves: [{ unit: 'wolf', weight: 3, count: 4 }, rifleSquad(4, 2), { unit: 'penTruck', weight: 1.5, count: 1 }, { unit: 'dartTruck', weight: 1, count: 1 }],
  },
  // A boss's sandbox doctrine (see ironclad.ts): balanced like any other; its boss strength comes from campaign techs.
  ironclad: {
    id: 'ironclad',
    name: 'Ironclad',
    blurb: 'Mass-produced steel. Stamped tanks, cheap pressed-steel hulls with short cannon, flak or rocket racks, come out in numbers from its factory and from Nomad\'s crawler camps, which set up behind the army; land cruisers, three-turreted land battleships, wheel side on for broadsides. Stubby stamped fighters loop out and back to rearm over the Sovereign. Deckhands follow the tanks and weld up the hurt ones. Super unit: the Ironclad Sovereign itself, an amphibious land dreadnought with three factory decks that stamp out tanks while it fights, each retooling to answer the enemy round it; the lights over a deck\'s doors say what it\'s making. Each deck can be knocked out on its own.',
    caps: { infantry: 0.8, vehicle: 1.2, air: 1.25 },
    production: {
      barracks: { table: [rifleSquad(4, 2), { unit: 'deckhand', weight: 1.4, count: 2 }] },
      hq: { table: [rifleSquad(4, 1)] },
      barracksBlock: { table: [rifleSquad(4, 1), { unit: 'deckhand', weight: 1, count: 2 }] },
      factory: {
        table: [
          { unit: 'stampedTank', weight: 4, count: 1 },
          { unit: 'stampedFlak', weight: 1.2, count: 1 },
          { unit: 'landCruiser', weight: 0.9, count: 1 },
          { unit: 'stampedPlane', weight: 1.1, count: 2 },
        ],
      },
      crawlerCamp: {
        table: [
          { unit: 'stampedTank', weight: 3, count: 1 },
          { unit: 'stampedRocket', weight: 1.2, count: 1 },
          { unit: 'deckhand', weight: 0.8, count: 2 },
        ],
        interval: 26,
      },
      mechbay: { table: [{ unit: 'sovereign', weight: 1, count: 1 }] },
    },
    signature: 'crawlerYard',
    looks: { crawler: 'crawler@ironclad', 'bld:crawlerCamp': 'bld:crawlerCamp@ironclad', 'bld:crawlerYard': 'bld:crawlerYard@ironclad' },
    waves: [rifleSquad(4, 2), { unit: 'stampedTank', weight: 3, count: 2 }, { unit: 'landCruiser', weight: 0.6, count: 1 }, { unit: 'deckhand', weight: 1, count: 2 }],
  },
  behemoth: {
    id: 'behemoth',
    name: 'Behemoth',
    blurb: 'Land battleships. Land cruisers, three-turreted land battleships that each take three slots, are its main force, in ordinary numbers rather than one or two: in a fight the cruisers near each other form a line of battle on one guide, all side on the same way so every turret bears, each turret picking its own target. Gun trucks with quick-firing pom-poms run round them, its only flak, and squads of marines with longer rifles follow. No battle tanks. Its dry dock launches another cruiser now and then. Super unit: the Flagship, a land battleship twice a cruiser\'s length with three big twin turrets, which leads the line when it is near.',
    caps: { infantry: 0.8, vehicle: 1 },
    production: {
      barracks: { table: [marineSquad(4, 2)] },
      hq: { table: [marineSquad(4, 1)] },
      barracksBlock: { table: [marineSquad(4, 1)] },
      factory: {
        table: [
          { unit: 'landCruiser', weight: 1, count: 1 },
          { unit: 'gunTruck', weight: 2.4, count: 2 },
          { unit: 'scout', weight: 0.6, count: 1 },
        ],
      },
      dryDock: { table: [{ unit: 'landCruiser', weight: 1, count: 1 }], interval: 90 },
      mechbay: { table: [{ unit: 'flagship', weight: 1, count: 1 }] },
    },
    signature: 'dryDock',
    lineOfBattle: true,
    // Its cruisers are its main force, so they cost what they're worth: three slots, where the Ironclad's take two.
    overrides: { units: [{ match: { units: ['landCruiser'] }, set: { capCost: 3 } }] },
    waves: [marineSquad(4, 2), { unit: 'landCruiser', weight: 1.5, count: 1 }, { unit: 'gunTruck', weight: 1.5, count: 2 }],
  },
  horologe: {
    id: 'horologe',
    name: 'Horologe',
    blurb: 'Clockwork that keeps one beat. Its troopers, walkers and mortar walkers hold their fire once they are loaded, and on the beat every gun in the army goes off together, rippling down the line nearest first: one heavy volley, then a pause while they reload and walk on. Its clock tower turns out more walkers. Flak tanks, scout copters and AT troopers fire as they please. No battle tanks. Super unit: the Grand Orrery, a walking orrery whose planets all fire at once on the beat, a ring of shells round it, while the sun fires its long gun every other beat.',
    caps: { infantry: 1, vehicle: 1.3 },
    production: {
      barracks: { table: [clockSquad(4, 2), { unit: 'atTrooper', weight: 0.8, count: 2 }] },
      hq: { table: [clockSquad(4, 1)] },
      barracksBlock: { table: [clockSquad(4, 1)] },
      factory: {
        table: [
          { unit: 'clockWalker', weight: 2.4, count: 1 },
          { unit: 'clockMortar', weight: 1.4, count: 1 },
          { unit: 'flakTank', weight: 1, count: 1 },
          { unit: 'scout', weight: 0.7, count: 1 },
        ],
      },
      clockTower: { table: [{ unit: 'clockWalker', weight: 1, count: 1 }], interval: 26 },
      mechbay: { table: [{ unit: 'orrery', weight: 1, count: 1 }] },
    },
    signature: 'clockTower',
    waves: [clockSquad(4, 3), { unit: 'clockWalker', weight: 2, count: 1 }, { unit: 'clockMortar', weight: 1, count: 1 }],
  },
  minefield: {
    id: 'minefield',
    name: 'Minefield',
    blurb: 'Mines. Mine-laying tracks tag along behind its army and drop mines out of a chute as they go, and sappers bury them where they stand, wherever the front is: little mines on the ground, in fields, never on roads or bridges. A mine goes off under an enemy vehicle (soldiers walk over them) and hurts it. The enemy doesn\'t know a field is there until one goes off under it or one of its aircraft flies over it: then red flags go up, and its vehicles route round that field from then on. Fire cooks mines off, and so does lightning. Flail tanks thrash whatever they drive into, going for buildings first, AT guns cover the fields, and its mine works turns out more mine-laying tracks. Super unit: the Sower, a great walker that sows a field behind it as it walks.',
    caps: { infantry: 1.1, vehicle: 1.1 },
    production: {
      barracks: { table: [rifleSquad(4, 2), sapperTeam(1), { unit: 'atGun', weight: 1, count: 2 }] },
      hq: { table: [rifleSquad(4, 1)] },
      barracksBlock: { table: [rifleSquad(4, 1), sapperTeam(1)] },
      factory: {
        table: [
          { unit: 'flailTank', weight: 2.2, count: 1 },
          { unit: 'mineLayer', weight: 1, count: 1 },
          { unit: 'flakTank', weight: 0.8, count: 1 },
          { unit: 'scout', weight: 0.6, count: 1 },
        ],
      },
      mineWorks: { table: [{ unit: 'mineLayer', weight: 1, count: 1 }, { unit: 'flailTank', weight: 0.5, count: 1 }], interval: 32 },
      mechbay: { table: [{ unit: 'sower', weight: 1, count: 1 }] },
    },
    signature: 'mineWorks',
    waves: [rifleSquad(4, 3), sapperTeam(1.5), { unit: 'flailTank', weight: 2.2, count: 1 }, { unit: 'mineLayer', weight: 1, count: 1 }],
  },

  bulwark: {
    id: 'bulwark',
    name: 'Bulwark',
    blurb: 'Works that move forward. Its engineers set prefab concrete bunkers down ahead of its army, each a step beyond the last, so a staggered line of bunkers walks toward the enemy behind every push and stays where it was put. Bunkers are quick to set down and not hard to break: the front surges in waves, pushed back and set down again. More engineers than anyone. A mobile arm of ordinary battle tanks, flak tanks and scout copters, and assault guns (turretless casemate tanks) from its precast yard. Super unit: the Keep, a fortress folded up on four tracks that drives with the army and, when the enemy is near, unfolds where it stands and never moves again.',
    caps: { infantry: 1, vehicle: 1.15 },
    production: {
      factory: {
        table: [
          { unit: 'tank', weight: 3, count: 1 },
          { unit: 'flakTank', weight: 1.4, count: 1 },
          { unit: 'scout', weight: 0.8, count: 1 },
        ],
      },
      mechbay: { table: [{ unit: 'keep', weight: 1, count: 1 }] },
    },
    signature: 'precastYard',
    waves: [rifleSquad(4, 3), { unit: 'tank', weight: 2, count: 1 }, { unit: 'assaultGun', weight: 1.5, count: 1 }, { unit: 'flakTank', weight: 1, count: 1 }],
  },
  overseer: {
    id: 'overseer',
    name: 'Overseer',
    blurb: 'A boss: an archive that learns. Clouds of small hovering drones come out of its printers, each shell chosen for what you field: lance drones against armour, needle drones against infantry, ring drones against aircraft. Tall archivist walkers follow them and study every drone that dies near them; once a weapon tag (kinetic, blast, fire or energy) has killed enough of them, a memory rack lights up and the next drones come out plated against it, coloured to show it: ceramic, steel, copper or mirror. Kite drones on little rotors are its aircraft. Its defences walk on curators, low four-legged walkers with two systems each: a dome and a hologram projector, point defence and a jamming mast, or a cloud of glittering micro-mirrors and a projector, leaning toward whichever answers what its racks have learned. The rest of its army is grey copies of the units it has fought. Super unit: the Archive Core, a walking filing tower that wears the six racks; every sixth of its health shot away breaks a rack, and it forgets that lesson.',
    caps: { infantry: 0.8, vehicle: 1.4 },
    production: {
      barracks: { table: [{ ...rifleSquad(4, 2), pick: 'copy' }] },
      hq: { table: [{ ...rifleSquad(4, 1), pick: 'copy' }] },
      barracksBlock: { table: [{ ...rifleSquad(4, 1), pick: 'copy' }] },
      factory: {
        table: [
          { unit: 'needleDrone', weight: 3, count: 3, pick: 'drone' },
          { unit: 'archivist', weight: 1.3, count: 1 },
          { unit: 'tank', weight: 1.4, count: 1, pick: 'copy' },
          { unit: 'domeCurator', weight: 1.3, count: 1, pick: 'guard' },
          { unit: 'kiteDrone', weight: 0.6, count: 2 },
        ],
      },
      mechbay: { table: [{ unit: 'archiveCore', weight: 1, count: 1 }] },
    },
    signature: 'printerTower',
    waves: [{ unit: 'needleDrone', weight: 3, count: 3, pick: 'drone' }, { unit: 'archivist', weight: 1, count: 1 }, { ...rifleSquad(4, 1.5), pick: 'copy' }, { unit: 'tank', weight: 1, count: 1, pick: 'copy' }],
    archive: { own: ['lanceDrone', 'needleDrone', 'ringDrone', 'archivist', 'domeCurator', 'screenCurator', 'glitterCurator', 'kiteDrone', 'archiveCore'] },
  },

  maelstrom: {
    id: 'maelstrom',
    name: 'Maelstrom',
    blurb: 'The elements, each under its banner. Its army is borrowed: cinder walkers for fire, shard tanks for frost, stranglers for vine, arc tanks for storm, each sent out as a team with a banner bearer of its element (a light walker with a tall flag) and a weathervane mortar that fires the team\'s element; the teams of each element keep together and take their own road. Units of an element near its banner reload faster, and a team that loses its bearer fights on alone. Flame, cryo and arc troopers and AT troopers from the barracks, scout copters. Super unit: the Storm Walker, a tall walker in a slow ring of cloud that carries all four banners and fires lightning.',
    caps: { infantry: 0.9, vehicle: 0.85 },
    production: {
      barracks: {
        table: [
          { unit: 'flameTrooper', weight: 1.5, count: 3, with: { unit: 'atTrooper', count: 1 } },
          { unit: 'cryoTrooper', weight: 1.5, count: 3, with: { unit: 'atTrooper', count: 1 } },
          { unit: 'arcTrooper', weight: 1.5, count: 3 },
          { unit: 'atTrooper', weight: 0.8, count: 3 },
        ],
      },
      hq: { table: [{ unit: 'arcTrooper', weight: 1, count: 3 }] },
      barracksBlock: { table: [{ unit: 'cryoTrooper', weight: 1, count: 3 }] },
      // Each element unit comes out as a team, with its banner bearer and a weathervane mortar (see maelstrom.ts).
      factory: {
        table: [
          { unit: 'cinderWalker', weight: 1, count: 1 },
          { unit: 'shardTank', weight: 1, count: 1 },
          { unit: 'strangler', weight: 1, count: 1 },
          { unit: 'arcTank', weight: 1, count: 1 },
          { unit: 'scout', weight: 0.5, count: 1 },
        ],
        interval: 34,
      },
      weatherMast: {
        table: [
          { unit: 'cinderWalker', weight: 1, count: 1 },
          { unit: 'shardTank', weight: 1, count: 1 },
          { unit: 'strangler', weight: 1, count: 1 },
          { unit: 'arcTank', weight: 1, count: 1 },
        ],
        interval: 60,
      },
      mechbay: { table: [{ unit: 'stormWalker', weight: 1, count: 1 }] },
    },
    signature: 'weatherMast',
    banners: true,
    waves: [
      { unit: 'flameTrooper', weight: 2, count: 3, with: { unit: 'atTrooper', count: 1 } },
      { unit: 'cryoTrooper', weight: 2, count: 3, with: { unit: 'atTrooper', count: 1 } },
      { unit: 'strangler', weight: 1.5, count: 1 },
      { unit: 'arcTank', weight: 1.5, count: 1 },
    ],
  },
};

/**
 * Bastion with a Siege Spider in its mech bay instead of the Fortress Walker:
 * a giant eight-legged howitzer that out-ranges everything and climbs over
 * buildings, but hangs back with the guns instead of soaking up fire at the front.
 */
export const DOCTRINES: Record<DoctrineId, DoctrineDef> = { ...CANONICAL, bastionSpider: {
  ...CANONICAL.bastion,
  id: 'bastionSpider',
  name: 'Bastion (spider test)',
  blurb: 'Bastion with a different super unit, to try out: the Siege Spider, a giant eight-legged howitzer that spots for itself and climbs over buildings, instead of the Fortress Walker.',
  production: { ...CANONICAL.bastion.production, mechbay: { table: [{ unit: 'siegeSpider', weight: 1, count: 1 }] } },
  testOf: 'bastion',
} };

/** Doctrines in the order the setup screen lists them; the order of the design notes, and of the faction slots. */
export const DOCTRINE_IDS: DoctrineId[] = ['armour', 'raiders', 'legion', 'bastion', 'talon', 'skyline', 'tidewater', 'firestorm', 'aegis', 'rime', 'sabre', 'cipher', 'veil', 'zenith', 'hive', 'nomad', 'antiquity', 'tin', 'mirage', 'verdant', 'lodestar', 'leviathan', 'lumen', 'quartermaster', 'corsair', 'patchwork', 'myriad', 'railhead', 'tempest', 'salvo', 'armsmaster', 'breacher', 'overwatch', 'pivot', 'howl', 'serum', 'horologe', 'minefield', 'bulwark', 'maelstrom', 'ironclad', 'overseer', 'behemoth'];

/** Variants to try out (see DoctrineDef.testOf): pickable per side, but nowhere by default. */
export const TEST_DOCTRINE_IDS: DoctrineId[] = ['bastionSpider'];

/** Every doctrine, test variants last: for reports that list whatever was played. */
export const ALL_DOCTRINE_IDS: DoctrineId[] = [...DOCTRINE_IDS, ...TEST_DOCTRINE_IDS];

/** The doctrine a test variant varies (itself for the rest), whose faction colours and name it wears. */
export function canonicalDoctrine(id: DoctrineId): DoctrineId {
  return DOCTRINES[id].testOf ?? id;
}

/**
 * Each faction slot's default doctrine, in faction order (see FACTIONS):
 * Cobalt Armour, Crimson Raiders, Ashen Legion, Gilded Bastion, Violet
 * Talon, Ivory Skyline, Teal Tidewater, Ember Firestorm (and, past the
 * eight faction slots a battle has, Verdant Aegis, Celeste Rime and Onyx Sabre, who wear
 * their own colours when re-rolled or picked).
 */
export function defaultDoctrine(i: number): DoctrineId {
  return DOCTRINE_IDS[i % DOCTRINE_IDS.length];
}

export function isDoctrine(v: unknown): v is DoctrineId {
  return typeof v === 'string' && v in DOCTRINES;
}

/** The units a doctrine can field, for checks and the stats table. */
export function doctrineUnits(d: DoctrineDef): UnitId[] {
  const out = new Set<UnitId>();
  for (const p of Object.values(d.production)) for (const e of p!.table) {
    out.add(e.unit);
    if (e.with) out.add(e.with.unit);
    if (e.ifDry) out.add(e.ifDry);
  }
  for (const p of Object.values(d.production)) if (p!.flagship) out.add(p!.flagship.unit);
  // And what its own building turns out (the Quartermaster depot's supply trucks).
  const own: BuildingDef | undefined = d.signature ? BUILDING_DEFS[d.signature] : undefined;
  for (const e of own?.production?.table ?? []) out.add(e.unit);
  // And what its carriers let out that nothing builds (Serum's tigers, from the pen trucks).
  for (const id of [...out]) for (const q of (UNIT_DEFS[id] as UnitDef).carries?.squad ?? []) out.add(q.unit as UnitId);
  // And what goes out with its batches to make element teams (Maelstrom's bearers and mortars).
  if (d.banners) for (const id of [...out]) for (const t of teamFor(id)) out.add(t);
  // And its own units it prints as needed (an Overseer's other drone shells).
  for (const id of d.archive?.own ?? []) out.add(id);
  // And the other shape of anything that changes shape (Pivot's planted siege tanks, flying walker-jets).
  for (const id of [...out]) {
    const to = (UNIT_DEFS[id] as UnitDef).modes?.to;
    if (to) out.add(to as UnitId);
  }
  return [...out];
}

/** A side's doctrine (the civilian town and garrisons have none, and get armour's defaults). */
export function doctrineOf(ctx: SimContext, faction: number): DoctrineDef {
  return DOCTRINES[ctx.settings.factions[faction]?.doctrine ?? 'armour'];
}

/** How far a side's boats can shoot: the longest reach among the boats its doctrine builds (0 for one with none). */
export function navyReach(ctx: SimContext, faction: number): number {
  if (faction < 0) return 0;
  let reach = 0;
  for (const p of Object.values(doctrineOf(ctx, faction).production)) {
    const ids = [...p!.table.map((e) => e.unit), ...(p!.flagship ? [p!.flagship.unit] : [])];
    for (const id of ids) {
      const def = ctx.units[id];
      if (def?.move === 'naval') reach = Math.max(reach, def.weapon?.range ?? 0);
    }
  }
  return reach;
}

/** Whether a side's units are at home in dense forest (DoctrineDef.woodland): no slowing, no felling, shots pass between the trees. */
export function woodland(ctx: SimContext, faction: number): boolean {
  return faction >= 0 && DOCTRINES[ctx.settings.factions[faction]?.doctrine ?? 'armour']?.woodland === true;
}

/** What a production building turns out for a side: its doctrine's table, or the building's own. */
export function productionFor(ctx: SimContext, def: BuildingDef, faction: number): { table: ProductionEntry[]; interval: number; flagship?: { unit: UnitId; interval: number } } | undefined {
  if (!def.production) return undefined;
  const override = faction >= 0 ? doctrineOf(ctx, faction).production[def.id as BuildingId] : undefined;
  const table = override?.table ?? def.production.table;
  // What the side's own overrides add to this building's table (see overrides.ts).
  const more = faction >= 0 ? (ctx.mods?.[faction]?.produce(def.id) ?? []) : [];
  return { table: more.length ? [...table, ...more] : table, interval: override?.interval ?? def.production.interval, flagship: override?.flagship };
}
