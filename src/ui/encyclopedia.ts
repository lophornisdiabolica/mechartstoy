import { BUILDING_DEFS, BuildingDef, BuildingId } from '../game/buildings';
import { teamFor } from '../game/maelstrom';
import { GUARDS } from '../game/overseer';
import { DOCTRINE_IDS, DOCTRINES, DoctrineDef, DoctrineId } from '../game/doctrines';
import { FACTIONS } from '../game/factions';
import { UNIT_DEFS, UnitCategory, UnitDef, UnitId } from '../game/units';
import { el, hex } from './dom';
import { PLAYSTYLE, UNIT_TEXT } from './encyclopediaText';

/*
 * The encyclopedia, from the main menu: every doctrine with its overview
 * (the setup screen's blurb), how it plays, and each unit it fields with a
 * description and its base stats. Which units a doctrine fields and their
 * stats are read from the game data (doctrineRoster below, UNIT_DEFS), so
 * they follow balance changes on their own; the prose is in
 * encyclopediaText.ts.
 */

/** The buildings every base can have that turn out units, before the doctrine's own. */
const BASE_PRODUCERS: BuildingId[] = ['hq', 'barracks', 'factory', 'mechbay', 'airpad'];

/** A unit a doctrine fields, and the buildings that turn it out. */
export interface RosterEntry {
  unit: UnitId;
  from: BuildingId[];
}

/**
 * Every unit a doctrine fields, with where it comes from: the base's
 * production buildings and its signature building, each with the doctrine's
 * table where it has one, else the building's own. What a carrier lets out
 * is listed from its carrier's building; other units that units launch
 * (holograms) aren't listed.
 */
export function doctrineRoster(d: DoctrineDef): RosterEntry[] {
  const buildings = new Set<BuildingId>([...BASE_PRODUCERS, d.signature, ...(d.inland ? [d.inland] : []), ...(Object.keys(d.production) as BuildingId[])]);
  const out = new Map<UnitId, BuildingId[]>();
  const add = (unit: UnitId, b: BuildingId) => {
    const from = out.get(unit) ?? [];
    if (!from.includes(b)) from.push(b);
    out.set(unit, from);
    // A unit that changes shape (Pivot) is listed in each shape, from the same building.
    const other = (UNIT_DEFS[unit] as UnitDef).modes?.to as UnitId | undefined;
    if (other && !out.get(other)?.includes(b)) add(other, b);
    // What a carrier lets out (Serum's tigers, Skyline's drones) is listed from the same building.
    for (const q of (UNIT_DEFS[unit] as UnitDef).carries?.squad ?? []) if (!out.get(q.unit as UnitId)?.includes(b)) add(q.unit as UnitId, b);
    // What goes out with it as an element team (Maelstrom's banner bearers and mortars), from the same building.
    if (d.banners) for (const t of teamFor(unit)) if (!out.get(t)?.includes(b)) add(t, b);
  };
  for (const b of buildings) {
    const own = d.production[b];
    const table = own?.table ?? (BUILDING_DEFS[b] as BuildingDef).production?.table ?? [];
    for (const e of table) {
      add(e.unit, b);
      // A drone entry prints any of an Overseer's drone shells (see game/overseer.ts).
      if (e.pick === 'drone') for (const id of d.archive?.own ?? []) if ((UNIT_DEFS[id] as UnitDef).plated) add(id, b);
      if (e.pick === 'guard') for (const g of GUARDS) add(g.unit, b);
      if (e.with) add(e.with.unit, b);
      if (e.ifDry) add(e.ifDry, b);
    }
    if (own?.flagship) add(own.flagship.unit, b);
  }
  return [...out].map(([unit, from]) => ({ unit, from }));
}

const CATEGORY_ORDER: { id: UnitCategory; label: string }[] = [
  { id: 'infantry', label: 'Infantry' },
  { id: 'vehicle', label: 'Vehicles and walkers' },
  { id: 'air', label: 'Aircraft' },
  { id: 'super', label: 'Super units' },
];

const CAP_LABELS: Record<UnitCategory, string> = { infantry: 'infantry', vehicle: 'vehicles', air: 'aircraft', super: 'super units' };

/** The colours a doctrine's own faction wears (see FACTIONS and defaultDoctrine). */
function doctrineColour(id: DoctrineId): number {
  return FACTIONS[DOCTRINE_IDS.indexOf(id)]?.primary ?? 0x8b98a8;
}

export class Encyclopedia {
  private readonly root = el('div', { id: 'encyclopedia', class: 'menu-screen', role: 'dialog', 'aria-label': 'Encyclopedia', hidden: '' });
  private readonly list = el('nav', { class: 'doctrines' });
  private readonly page = el('article', { class: 'page' });
  private picked: DoctrineId = DOCTRINE_IDS[0];

  constructor(back: () => void) {
    const card = el('div', { class: 'card wide' });
    const head = el('header');
    const title = el('div', { class: 'title' });
    title.append(el('h1', {}, 'Encyclopedia'), el('p', {}, 'The doctrines, how each one fights, and every unit it fields.'));
    const backButton = el('button', { type: 'button', class: 'back', title: 'Back to the main menu (Esc)' }, 'Main menu');
    backButton.addEventListener('click', back);
    head.append(title, backButton);
    const body = el('div', { class: 'body split' });
    body.append(this.list, this.page);
    card.append(head, body);
    this.root.append(card);
    for (const id of DOCTRINE_IDS) {
      const b = el('button', { type: 'button', 'data-id': id });
      const dot = el('span', { class: 'dot' });
      dot.style.background = hex(doctrineColour(id));
      b.append(dot, document.createTextNode(DOCTRINES[id].name));
      b.addEventListener('click', () => this.pick(id));
      this.list.append(b);
    }
    document.body.append(this.root);
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  show(): void {
    this.root.hidden = false;
    this.pick(this.picked);
  }

  hide(): void {
    this.root.hidden = true;
  }

  private pick(id: DoctrineId): void {
    this.picked = id;
    for (const b of this.list.querySelectorAll('button')) b.classList.toggle('on', b.dataset.id === id);
    this.page.replaceChildren(...this.doctrinePage(DOCTRINES[id]));
    this.page.scrollTop = 0;
  }

  private doctrinePage(d: DoctrineDef): HTMLElement[] {
    const out: HTMLElement[] = [];
    const h = el('h2', {}, d.name);
    h.style.borderColor = hex(doctrineColour(d.id));
    out.push(h, el('p', { class: 'lead' }, d.blurb));
    out.push(el('h3', {}, 'How it plays'), el('p', {}, PLAYSTYLE[d.id]));
    const facts: string[] = [`Signature building: ${BUILDING_DEFS[d.signature].name}${d.inland ? ` (${BUILDING_DEFS[d.inland].name} without a coast)` : ''}.`];
    const caps = (Object.entries(d.caps) as [UnitCategory, number][]).filter(([, m]) => m !== 1);
    if (caps.length) facts.push(`Unit caps: ${caps.map(([c, m]) => `${CAP_LABELS[c]} ×${m}`).join(', ')}.`);
    if (d.extraTowers) facts.push(`${d.extraTowers} extra guard tower${d.extraTowers > 1 ? 's' : ''}.`);
    out.push(el('p', { class: 'facts' }, facts.join(' ')));
    out.push(el('p', { class: 'facts' }, 'Unit stats below are base stats, before battle settings, techs and multipliers.'));

    const roster = doctrineRoster(d);
    for (const cat of CATEGORY_ORDER) {
      const units = roster.filter((r) => (UNIT_DEFS[r.unit] as UnitDef).category === cat.id);
      if (!units.length) continue;
      out.push(el('h3', {}, cat.label));
      const grid = el('div', { class: 'units' });
      for (const r of units) grid.append(this.unitCard(r));
      out.push(grid);
    }
    return out;
  }

  private unitCard(r: RosterEntry): HTMLElement {
    const u = UNIT_DEFS[r.unit] as UnitDef;
    const card = el('div', { class: 'unit' });
    const name = el('div', { class: 'name' });
    name.append(el('strong', {}, u.name), el('span', { class: 'role' }, u.role === 'frontline' ? '' : u.role));
    const text = el('p', {}, UNIT_TEXT[r.unit] ?? '');
    const stats = [`HP ${u.hp}`, `Armour ${u.armor}`, `Speed ${u.speed}`];
    if (u.weapon.range >= 2) stats.push(`Range ${u.weapon.range}`);
    else stats.push('Melee');
    if (u.weapon.targets !== 'ground') stats.push(u.weapon.targets === 'air' ? 'Air only' : 'Hits aircraft');
    if (u.capCost && u.capCost !== 1) stats.push(`${u.capCost} cap slot${u.capCost > 1 ? 's' : ''}`);
    const from = el('div', { class: 'from' }, `From: ${r.from.map((b) => BUILDING_DEFS[b].name).join(', ')}`);
    card.append(name, text, el('div', { class: 'stats' }, stats.join(' · ')), from);
    return card;
  }
}
