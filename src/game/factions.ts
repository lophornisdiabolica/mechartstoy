/** Faction definitions are data so new sides or palettes are a one-line change. */
export interface FactionDef {
  id: number;
  name: string;
  /** Main hull colour. */
  primary: number;
  /** Trim and accent colour. */
  secondary: number;
}

/**
 * The default sides, in the order they're added on the setup screen, which
 * is also the order of their default doctrines (see doctrines.ts): Cobalt
 * armour, Crimson raiders, Ashen legion, then the doctrines still to come. A battle
 * uses the first N (names and hull colours can be changed per battle; the
 * trim colour stays with the slot).
 */
export const FACTIONS: readonly FactionDef[] = [
  { id: 0, name: 'Cobalt Accord', primary: 0x4a78c2, secondary: 0xd9e2ec },
  { id: 1, name: 'Crimson Brigade', primary: 0x9c2440, secondary: 0xe9d6c4 },
  { id: 2, name: 'Ashen Mandate', primary: 0x8b9298, secondary: 0x3a2f2a },
  { id: 3, name: 'Gilded Directorate', primary: 0xd2a535, secondary: 0x2b2b33 },
  { id: 4, name: 'Violet Covenant', primary: 0x8a5cc4, secondary: 0xe4dcef },
  { id: 5, name: 'Ivory Compact', primary: 0xe4ddcc, secondary: 0x34495e },
  { id: 6, name: 'Teal Concord', primary: 0x2f9e9a, secondary: 0x1f2a30 },
  { id: 7, name: 'Ember Syndicate', primary: 0xe07a1f, secondary: 0x2e2a28 },
  // The canonical factions of the doctrines past the eighth: a side that picks one wears these colours
  // (see variety.ts), but a battle still has at most eight slots.
  { id: 8, name: 'Mint Protectorate', primary: 0x4cb86a, secondary: 0xdcefff },
  { id: 9, name: 'Celeste Dominion', primary: 0xa9d6e6, secondary: 0x22304a },
  { id: 10, name: 'Onyx Order', primary: 0x3b3f46, secondary: 0xd8434a },
  { id: 11, name: 'Magenta Directive', primary: 0xa83c82, secondary: 0x5f9e92 },
  { id: 12, name: 'Obsidian Choir', primary: 0x3a2f4a, secondary: 0xb9a6e0 },
  { id: 13, name: 'Olive Ascendancy', primary: 0x5c6a2c, secondary: 0xeee6c8 },
  { id: 14, name: 'Chartreuse Collective', primary: 0x7a8a26, secondary: 0x3b2a1e },
  { id: 15, name: 'Sienna Caravan', primary: 0xa0522d, secondary: 0x34393e },
  { id: 16, name: 'Imperial Senate', primary: 0xb3262e, secondary: 0xe0c070 },
  { id: 17, name: 'Tinplate Regiment', primary: 0x2f4fa8, secondary: 0xd8b04a },
  { id: 18, name: 'Opaline Court', primary: 0xc9d6e3, secondary: 0x6a4c93 },
  { id: 19, name: 'Moss Wardens', primary: 0x5a7a3a, secondary: 0xd8c8a0 },
  { id: 20, name: 'Ferrous Union', primary: 0x8a5a44, secondary: 0xc8ccd2 },
  { id: 21, name: 'Abyssal Cult', primary: 0x2a5a6a, secondary: 0xc8b070 },
  { id: 22, name: 'Argent Synod', primary: 0xc0c6cc, secondary: 0xc8a040 },
  { id: 23, name: 'Khaki Commissariat', primary: 0xa39463, secondary: 0x3a3a2e },
  { id: 24, name: 'Indigo Free Company', primary: 0x3f3f9e, secondary: 0xd8c8a0 },
  { id: 25, name: 'Rust Commune', primary: 0xa0461e, secondary: 0x5a5a52 },
  { id: 26, name: 'Umber Hegemony', primary: 0x6b4a2e, secondary: 0xc8a060 },
  { id: 27, name: 'Copper Combine', primary: 0xb87333, secondary: 0x3a3430 },
  { id: 28, name: 'Electrum League', primary: 0xd8c860, secondary: 0x3a4a6a },
  { id: 29, name: 'Vermilion Command', primary: 0xe0442e, secondary: 0xe8e0d0 },
  { id: 30, name: 'Platinum Imperium', primary: 0xd8dade, secondary: 0x5a3a8a },
  { id: 31, name: 'Slate Constabulary', primary: 0x6a7a88, secondary: 0x3a7ae0 },
  { id: 32, name: 'Coral Vigil', primary: 0xe0786a, secondary: 0x2a3038 },
  { id: 33, name: 'Cyan Republic', primary: 0x22b8c8, secondary: 0x2a3440 },
  { id: 34, name: 'Pewter Assembly', primary: 0x7c8288, secondary: 0xc8407e },
  { id: 35, name: 'Carnelian Menagerie', primary: 0xd8641e, secondary: 0x8a1c22 },
  { id: 36, name: 'Sterling Chronarchy', primary: 0xaab0b8, secondary: 0x24346e },
  { id: 37, name: 'Ochre Corps', primary: 0xc49a3a, secondary: 0x3e4230 },
  { id: 38, name: 'Granite Charter', primary: 0x76736f, secondary: 0x9a3024 },
  { id: 39, name: 'The Unbound', primary: 0x5a6a8a, secondary: 0xc9d2dc },
  { id: 40, name: 'Iron Sovereignty', primary: 0x4e5a52, secondary: 0x7a2b20 },
  { id: 41, name: 'The Silent Archive', primary: 0xe8e8e0, secondary: 0x2a8f9c },
  { id: 42, name: 'Steelwire Combine', primary: 0x4f6478, secondary: 0xc2702e },
];

/** Most sides a battle can have. */
export const MAX_FACTIONS = 8;
