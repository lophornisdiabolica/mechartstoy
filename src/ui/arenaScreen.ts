import { DOCTRINE_IDS, DOCTRINES, doctrineUnits } from '../game/doctrines';
import { UNIT_DEFS, UnitId } from '../game/units';
import { Group, parseDuel } from '../sim/duel';
import { el } from './dom';
import { decodeDesign, encodeDesign } from '../game/garage';
import { loadDesigns } from './garageStore';

/*
 * The arena's setup screen, from the main menu (or the arena's own
 * scoreboard): pick two line-ups of units, the gap between them and how
 * hilly the ground is, and Start opens the arena link
 * (`?arena=tank*4,trooper*12&gap=30&hills=0.4`, played by app.ts). The
 * link stays the arena's real form, so the `?arena=` links that tools and
 * notes use keep working; this screen only writes one. The last line-up
 * is remembered in the browser. Designs saved in the garage are offered
 * too, under Garage (a design goes in the link as its kit key).
 */

const STORE_KEY = 'arenaSetup';
const DEFAULT_DUEL = 'tank*4,trooper*12';
const MAX_COUNT = 60;

/** The arena link for two line-ups, the gap and the hills. */
export function arenaLink(a: Group, b: Group, gap: number, hills: number): string {
  const side = (g: Group) => g.map((e) => (e.count === 1 ? e.unit : `${e.unit}*${e.count}`)).join('+');
  // `+` is encoded (a bare one reads back as a space, though the arena copes with that too).
  return `?arena=${encodeURIComponent(`${side(a)},${side(b)}`).replace(/%2C/g, ',')}&gap=${gap}&hills=${hills}`;
}

interface Saved {
  duel: string;
  gap: number;
  hills: number;
}

function load(): Saved {
  const fallback = { duel: DEFAULT_DUEL, gap: 30, hills: 0.4 };
  try {
    const s = JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null') as Saved | null;
    if (s && typeof s.duel === 'string') {
      parseDuel(s.duel);
      return { ...fallback, ...s };
    }
  } catch {
    // A stale or broken save (a unit renamed since): start from the default.
  }
  return fallback;
}

export class ArenaScreen {
  private readonly root = el('div', { id: 'arena-setup', class: 'menu-screen', role: 'dialog', 'aria-label': 'Duel arena', hidden: '' });
  private readonly sides: [HTMLElement, HTMLElement] = [el('div', { class: 'lineup' }), el('div', { class: 'lineup' })];
  private readonly gap = el('input', { type: 'range', min: '10', max: '80', step: '1', 'aria-label': 'Gap' });
  private readonly hills = el('input', { type: 'range', min: '0', max: '3', step: '0.1', 'aria-label': 'Hills' });
  private readonly start = el('button', { type: 'button', class: 'primary' }, 'Start the arena');
  /** Every unit, grouped by the first doctrine that fields it (the rest under Other). */
  private readonly groups: { label: string; units: UnitId[] }[];
  private readonly backButton = el('button', { type: 'button', class: 'back' });
  /** Refreshes the gap and hills readouts. */
  private readonly syncLabels: () => void;

  constructor(back: () => void) {
    const seen = new Set<UnitId>();
    this.groups = DOCTRINE_IDS.map((id) => {
      const units = doctrineUnits(DOCTRINES[id]).filter((u) => !seen.has(u) && u in UNIT_DEFS);
      for (const u of units) seen.add(u);
      return { label: DOCTRINES[id].name, units };
    }).filter((g) => g.units.length > 0);
    const others = (Object.keys(UNIT_DEFS) as UnitId[]).filter((u) => !seen.has(u));
    if (others.length) this.groups.push({ label: 'Other', units: others });

    const card = el('div', { class: 'card' });
    const head = el('header');
    const title = el('div', { class: 'title' });
    title.append(el('h1', {}, 'Duel arena'), el('p', {}, 'Two line-ups on open ground, no bases or reinforcements, round after round.'));
    this.backButton.addEventListener('click', back);
    head.append(title, this.backButton);

    const body = el('div', { class: 'body' });
    const columns = el('div', { class: 'columns' });
    this.sides.forEach((list, i) => {
      const col = el('div', { class: 'side' });
      const add = el('button', { type: 'button', class: 'add' }, '+ Add unit');
      add.addEventListener('click', () => {
        this.addRow(i as 0 | 1, { unit: 'trooper' as UnitId, count: 1 });
        this.changed();
      });
      col.append(el('h3', {}, i === 0 ? 'Side A' : 'Side B'), list, add);
      columns.append(col);
    });
    const option = (label: string, input: HTMLInputElement, shown: (v: number) => string) => {
      const wrap = el('label', { class: 'slider' });
      const value = el('span', { class: 'value' });
      const update = () => (value.textContent = shown(Number(input.value)));
      input.addEventListener('input', () => {
        update();
        this.changed();
      });
      wrap.append(el('span', {}, label), input, value);
      return { wrap, update };
    };
    const gap = option('Gap', this.gap, (v) => `${v} m`);
    const hills = option('Hills', this.hills, (v) => (v === 0 ? 'Flat' : v.toFixed(1)));
    this.syncLabels = () => {
      gap.update();
      hills.update();
    };
    this.start.addEventListener('click', () => {
      const link = this.link();
      if (link) location.href = link;
    });
    const go = el('div', { class: 'go' });
    go.append(this.start);
    body.append(columns, el('h3', {}, 'Ground'), gap.wrap, hills.wrap, go);
    card.append(head, body);
    this.root.append(card);
    document.body.append(this.root);
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  /** Open, filled with `duel` (the arena being played) or the last line-up. */
  show(current?: { duel: string; gap: number; hills: number }): void {
    const s = current ?? load();
    const duel = parseDuel(s.duel);
    for (const list of this.sides) list.replaceChildren();
    for (const e of duel.a) this.addRow(0, e);
    for (const e of duel.b) this.addRow(1, e);
    this.gap.value = String(s.gap);
    this.hills.value = String(s.hills);
    this.syncLabels();
    this.changed();
    // Opened from the arena itself, Back returns to its rounds.
    this.backButton.textContent = current ? 'Back' : 'Main menu';
    this.backButton.title = current ? 'Back to the arena (Esc)' : 'Back to the main menu (Esc)';
    this.root.hidden = false;
  }

  hide(): void {
    this.root.hidden = true;
  }

  /** One unit type and its count on a side. */
  private addRow(side: 0 | 1, entry: { unit: UnitId; count: number }): void {
    const row = el('div', { class: 'row' });
    const unit = el('select', { 'aria-label': 'Unit' });
    // The garage's designs first, and the one in the line-up if it isn't saved.
    const designs = new Map(loadDesigns().map((d) => [encodeDesign(d), d.name]));
    const mine = entry.unit in UNIT_DEFS ? null : decodeDesign(entry.unit);
    if (mine && !designs.has(entry.unit)) designs.set(entry.unit, mine.name);
    if (designs.size) {
      const group = el('optgroup', { label: 'Garage' });
      for (const [key, name] of designs) group.append(el('option', { value: key }, name));
      unit.append(group);
    }
    for (const g of this.groups) {
      const group = el('optgroup', { label: g.label });
      for (const u of g.units) group.append(el('option', { value: u }, UNIT_DEFS[u].name));
      unit.append(group);
    }
    unit.value = entry.unit;
    const count = el('input', { type: 'number', min: '1', max: String(MAX_COUNT), step: '1', value: String(entry.count), 'aria-label': 'How many' });
    const remove = el('button', { type: 'button', title: 'Remove' }, '×');
    remove.addEventListener('click', () => {
      row.remove();
      this.changed();
    });
    unit.addEventListener('change', () => this.changed());
    count.addEventListener('input', () => this.changed());
    row.append(unit, el('span', {}, '×'), count, remove);
    this.sides[side].append(row);
  }

  private lineup(side: 0 | 1): Group {
    return [...this.sides[side].querySelectorAll('.row')].map((row) => {
      const n = Math.round(Number((row.querySelector('input') as HTMLInputElement).value));
      return { unit: (row.querySelector('select') as HTMLSelectElement).value as UnitId, count: Math.min(MAX_COUNT, Math.max(1, Number.isFinite(n) ? n : 1)) };
    });
  }

  /** The arena link for what's picked, or null while a side is empty. */
  private link(): string | null {
    const a = this.lineup(0);
    const b = this.lineup(1);
    if (!a.length || !b.length) return null;
    const gap = Number(this.gap.value);
    const hills = Number(this.hills.value);
    const side = (g: Group) => g.map((e) => `${e.unit}*${e.count}`).join('+');
    localStorage.setItem(STORE_KEY, JSON.stringify({ duel: `${side(a)},${side(b)}`, gap, hills } satisfies Saved));
    return arenaLink(a, b, gap, hills);
  }

  private changed(): void {
    const ready = this.lineup(0).length > 0 && this.lineup(1).length > 0;
    this.start.disabled = !ready;
    this.start.title = ready ? 'Play these line-ups' : 'Each side needs at least one unit';
  }
}
