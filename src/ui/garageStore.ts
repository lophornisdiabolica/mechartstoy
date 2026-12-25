import { Design, decodeDesign, encodeDesign } from '../game/garage';

/*
 * The garage's saved designs, kept in the browser (a list of
 * `encodeDesign` strings). The garage screen (garage.ts) writes them and
 * the duel arena's setup (arenaScreen.ts) offers them as units. A campaign
 * would keep a nation's designs in its own save instead.
 */

const STORE_KEY = 'garageDesigns';

export function loadDesigns(): Design[] {
  try {
    const list = JSON.parse(localStorage.getItem(STORE_KEY) ?? '[]') as unknown;
    if (!Array.isArray(list)) return [];
    return list.map((t) => (typeof t === 'string' ? decodeDesign(t) : null)).filter((d): d is Design => d !== null);
  } catch {
    return [];
  }
}

export function saveDesigns(designs: readonly Design[]): void {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(designs.map(encodeDesign)));
  } catch {
    // Storage full or blocked: the designs last until the page closes.
  }
}
