import { canDo, LEANS, Lean, TACTIC_JOBS, TacticsSheet } from '../game/commander/tactics';
import { DoctrineId, DOCTRINES, doctrineUnits } from '../game/doctrines';
import { UNIT_DEFS, UnitDef, UnitId } from '../game/units';
import { BUILDING_DEFS, BuildingDef, BuildingId } from '../game/buildings';
import { el } from './dom';

/*
 * A side's tactics sheet on the setup screen (see game/commander/tactics.ts):
 * a fold-out grid with a row per unit its doctrine fields and a column per
 * Commander job, each cell a pick of Never, Less, Default, More or Prefer.
 * Cells for a job the unit can't do are greyed out. The grid opens over the
 * page (it's wider than the setup panel). Changing a cell writes
 * the side's FactionSettings.tactics (dropping it when nothing is leaned).
 */

export class TacticsSheetControl {
  readonly root: HTMLDetailsElement;
  private readonly summary: HTMLElement;
  private readonly body: HTMLElement;
  /** The doctrine the grid was built for. */
  private builtFor: DoctrineId | null = null;
  private cells: { unit: string; job: (typeof TACTIC_JOBS)[number]['id']; select: HTMLSelectElement }[] = [];

  constructor(
    private readonly label: string,
    private readonly get: () => TacticsSheet | undefined,
    private readonly set: (sheet: TacticsSheet | undefined) => void,
  ) {
    this.root = el('details', { class: 'tactics' });
    this.summary = el('summary', { title: 'Lean the Commander toward or away from giving each of its units each job (it still decides when and where)' });
    // The grid is too wide for the setup panel, so it opens over the page, outside it.
    this.body = el('div', { class: 'tactics-sheet', role: 'dialog', 'aria-label': label });
    this.root.append(this.summary);
    this.root.addEventListener('toggle', () => {
      if (this.root.open) document.body.append(this.body);
      else this.body.remove();
    });
  }

  /** Bring it in line with the side's doctrine and sheet. */
  sync(doctrine: DoctrineId): void {
    if (this.builtFor !== doctrine) this.build(doctrine);
    const sheet = this.get();
    for (const c of this.cells) c.select.value = String(sheet?.[c.unit]?.[c.job] ?? 0);
    // A lean on a unit this doctrine doesn't field (from a link) still counts.
    const all = sheet ? Object.values(sheet).reduce((n, row) => n + Object.keys(row).length, 0) : 0;
    this.summary.textContent = all ? `Tactics: ${all} lean${all === 1 ? '' : 's'}` : 'Tactics: default';
  }

  private build(doctrine: DoctrineId): void {
    this.builtFor = doctrine;
    this.cells = [];
    const units = fielded(doctrine)
      .map((id) => UNIT_DEFS[id] as UnitDef)
      .filter((d) => TACTIC_JOBS.some((j) => canDo(d, j.id)));
    const table = el('table');
    const head = el('tr');
    head.append(el('th'), ...TACTIC_JOBS.map((j) => el('th', { title: j.blurb }, j.name)));
    table.append(head);
    for (const def of units) {
      const row = el('tr');
      row.append(el('th', { scope: 'row' }, def.name));
      for (const job of TACTIC_JOBS) {
        const td = el('td');
        const select = el('select', { 'aria-label': `${this.label}: ${def.name}, ${job.name}` });
        select.append(...LEANS.map((l) => el('option', { value: String(l.lean) }, l.name)));
        if (!canDo(def, job.id)) {
          select.disabled = true;
          select.title = `${def.name} can't do this job`;
        } else select.title = `${def.name}: ${job.blurb}`;
        select.addEventListener('change', () => this.change(def.id, job.id, Number(select.value)));
        this.cells.push({ unit: def.id, job: job.id, select });
        td.append(select);
        row.append(td);
      }
      table.append(row);
    }
    const reset = el('button', { type: 'button', title: 'Put every lean back to Default' }, 'Reset');
    reset.addEventListener('click', () => this.set(undefined));
    const done = el('button', { type: 'button' }, 'Done');
    done.addEventListener('click', () => (this.root.open = false));
    const actions = el('div', { class: 'actions' });
    actions.append(reset, done);
    const hint = el('p', { class: 'hint' }, `${this.label}: lean the Commander toward or away from giving each unit each job. It still decides whether a job is worth doing, where, and how many go. Never keeps a unit off a job; Prefer sends it first whenever it can do the job; Less and More nudge.`);
    this.body.replaceChildren(hint, table, actions);
  }

  private change(unit: string, job: (typeof TACTIC_JOBS)[number]['id'], value: number): void {
    const sheet: TacticsSheet = structuredClone(this.get() ?? {});
    const row = (sheet[unit] ??= {});
    if (value === 0) delete row[job];
    else row[job] = value as Lean;
    if (Object.keys(row).length === 0) delete sheet[unit];
    this.set(Object.keys(sheet).length > 0 ? sheet : undefined);
  }
}

/** Every base's production buildings; a doctrine that doesn't replace one's table builds that building's own. */
const BASE_PRODUCTION: BuildingId[] = ['hq', 'barracks', 'factory', 'mechbay'];

/** The units a doctrine fields: its own (doctrineUnits) and the standard buildings' it keeps. */
function fielded(doctrine: DoctrineId): UnitId[] {
  const d = DOCTRINES[doctrine];
  const out = new Set<UnitId>();
  for (const b of BASE_PRODUCTION) {
    if (d.production[b]) continue;
    for (const e of (BUILDING_DEFS[b] as BuildingDef).production?.table ?? []) {
      out.add(e.unit);
      if (e.with) out.add(e.with.unit);
    }
  }
  for (const id of doctrineUnits(d)) out.add(id);
  return [...out];
}
