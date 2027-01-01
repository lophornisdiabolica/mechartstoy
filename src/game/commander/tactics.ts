import { MOVE_RULES } from '../../world/moveClasses';
import type { UnitDef } from '../units';
import type { Roster } from './roster';

/*
 * The tactics sheet (see the role tactics plan, docs/design/role-tactics.md): per side, the player leans
 * each unit type more or less toward the Commander's jobs that pick squads,
 * without commanding them. The Commander still decides whether a job is
 * worth doing and where; a lean changes which squads it takes, and how many:
 * - Never: a squad of these is never taken for that job;
 * - Less / More: a gentle push down or up the job's own order (nearest,
 *   quickest), by scaling the distance, time or speed it sorts by;
 * - Prefer: these go first, ahead of every squad that isn't Prefer,
 *   whenever they can do the job at all (still nearest or quickest first
 *   among themselves).
 * Units on More or Prefer also make the job bigger (size): its usual share
 * of the army grows with how much of the army leans into it, so a side
 * whose buggies are all on Prefer for raids sends out more raiders.
 * Spearhead is a job only a sheet fills: no unit leads the attack unless it
 * leans More or Prefer toward it (see spearheads.ts). Skirmish is the same:
 * a squad leaning More or Prefer toward it fights from the edge of its reach
 * and backs off from slower enemies that close in (see systems/ai.ts).
 * A squad of mixed types leans by the average of its units. A unit that
 * can't do a job (flak cover for a unit that can't shoot aircraft) isn't
 * made to by any lean: canDo says which, for the page to grey them out.
 * An empty sheet (the default) leans nothing, so battles stay as they were.
 */

/** The Commander jobs a sheet can lean units toward. */
export type TacticJob = 'raid' | 'hunt' | 'reserve' | 'guard' | 'shore' | 'cover' | 'escort' | 'spearhead' | 'skirmish';

export const TACTIC_JOBS: readonly { id: TacticJob; name: string; blurb: string }[] = [
  { id: 'raid', name: 'Raid outposts', blurb: 'Task forces sent to take or save outposts between attacks' },
  { id: 'hunt', name: 'Hunt guns', blurb: 'Squads sent round the front to kill artillery shelling the side' },
  { id: 'reserve', name: 'Flank reserve', blurb: 'Held back from an attack, then swung round the quieter side or into an empty base' },
  { id: 'guard', name: 'Guard the base', blurb: 'Guards, the picket and interceptions on the land approaches while the army is out' },
  { id: 'shore', name: 'Shore guard', blurb: 'Guards and interceptions on the shore against boats' },
  { id: 'cover', name: 'Anti-air cover', blurb: 'Sent to whatever of the side enemy aircraft are over' },
  { id: 'escort', name: 'Escort', blurb: 'Kept round the super unit on an attack, and round mobile factories and engineers out past the front' },
  { id: 'spearhead', name: 'Spearhead', blurb: 'Sets out first on an attack and leads it, the rest of the army following behind (only units leaned More or Prefer)' },
  { id: 'skirmish', name: 'Skirmish', blurb: 'Fights from the edge of its reach and backs off from slower enemies that close in (only units leaned More or Prefer)' },
];

/** A lean: Never, Less, More, Prefer. Default is no entry. */
export type Lean = -2 | -1 | 1 | 2;

export const LEANS: readonly { lean: Lean | 0; code: string; name: string }[] = [
  { lean: -2, code: 'N', name: 'Never' },
  { lean: -1, code: 'L', name: 'Less' },
  { lean: 0, code: '', name: 'Default' },
  { lean: 1, code: 'M', name: 'More' },
  { lean: 2, code: 'P', name: 'Prefer' },
];

/** One side's sheet: by unit id, by job, the lean (missing = Default). */
export type TacticsSheet = Record<string, Partial<Record<TacticJob, Lean>>>;

/** An average lean at or below this is Never (a squad mostly of Never units), and at or above this Prefer. */
const NEVER_BELOW = -1.5;
const PREFER_FROM = 1.5;
/** How each lean scales the distance or time a job sorts squads by (and divides a speed it sorts by). */
const FACTOR_LESS = 1.4;
const FACTOR_MORE = 0.7;
const FACTOR_PREFER = 0.5;
/**
 * How much bigger a job gets for the units leaning into it: its usual share of the army grows by
 * GROWTH times the share of the side's strength in units on Prefer for it (More counts half), up
 * to GROWTH_MAX. So a sheet that sends a third of the army's strength raiding on Prefer raises
 * the raid cap by half; one Prefer scout squad barely moves it.
 */
const GROWTH = 1.5;
const GROWTH_MAX = 0.6;

/** The factor for an average lean: Default is exactly 1, so an empty sheet changes no order. */
export function leanFactor(lean: number): number {
  if (lean === 0) return 1;
  if (lean > 0) return lean >= 1 ? FACTOR_MORE + (FACTOR_PREFER - FACTOR_MORE) * (Math.min(lean, 2) - 1) : 1 + (FACTOR_MORE - 1) * lean;
  return 1 + (FACTOR_LESS - 1) * Math.min(1.5, -lean);
}

/** Whether a unit of this kind can do a job at all (the jobs' own rules, roughly: the page greys out the rest). */
export function canDo(def: UnitDef, job: TacticJob): boolean {
  if (def.builds || def.deploys) return false;
  const rules = MOVE_RULES[def.move];
  const land = !rules.flies && def.move !== 'naval';
  const weapons = [def.weapon, ...(def.mounts ?? []).map((m) => m.weapon)];
  const hitsGround = weapons.some((w) => w.targets !== 'air' && !w.heals);
  switch (job) {
    case 'raid':
      return def.move !== 'naval' && def.category !== 'super';
    case 'hunt':
    case 'reserve':
    case 'guard':
      return land && def.category !== 'super' && def.role !== 'artillery';
    case 'shore':
      return land && def.category !== 'super' && hitsGround && !def.weapon.melee;
    case 'cover':
      return def.category !== 'super' && weapons.some((w) => w.targets !== 'ground');
    case 'escort':
      return land && def.category !== 'super';
    case 'spearhead':
      return land && def.role !== 'artillery';
    case 'skirmish':
      return land && def.category !== 'super' && def.role !== 'artillery' && hitsGround && !def.weapon.melee;
  }
}

const JOB_IDS = new Set<string>(TACTIC_JOBS.map((j) => j.id));

/** A sheet as a link value: `unit:jobP/jobN~unit:jobM` (P/M/L/N as in LEANS); '' for an empty one. */
export function encodeSheet(sheet: TacticsSheet | undefined): string {
  if (!sheet) return '';
  const rows: string[] = [];
  for (const unit of Object.keys(sheet).sort()) {
    const cells = TACTIC_JOBS.filter((j) => sheet[unit][j.id] !== undefined).map((j) => j.id + LEANS.find((l) => l.lean === sheet[unit][j.id])!.code);
    if (cells.length > 0) rows.push(`${unit}:${cells.join('/')}`);
  }
  return rows.join('~');
}

/** Reads encodeSheet's form; anything it can't read is left out. Undefined if nothing's left. */
export function decodeSheet(text: string | null | undefined): TacticsSheet | undefined {
  if (!text) return undefined;
  const sheet: TacticsSheet = {};
  for (const row of text.split('~')) {
    const [unit, cells] = row.split(':');
    if (!unit || !cells || !/^[A-Za-z0-9_]+$/.test(unit)) continue;
    for (const cell of cells.split('/')) {
      const job = cell.slice(0, -1);
      const lean = LEANS.find((l) => l.code !== '' && l.code === cell.slice(-1))?.lean;
      if (!JOB_IDS.has(job) || lean === undefined || lean === 0) continue;
      (sheet[unit] ??= {})[job as TacticJob] = lean;
    }
  }
  return Object.keys(sheet).length > 0 ? sheet : undefined;
}

/** The sheets in play, worked out per squad once a Commander refresh (worker only). */
export class Tactics {
  private sheets: (TacticsSheet | undefined)[] = [];
  /** Per squad with any lean: per job, its units' average lean. */
  private bySquad = new Map<number, Partial<Record<TacticJob, number>>>();
  /** Per side, per job: how much the job's usual size is multiplied by (see GROWTH); missing = 1. */
  private sizes: Partial<Record<TacticJob, number>>[] = [];

  /** Read the sides' sheets and fold them over the roster's squads. */
  update(roster: Roster, sheets: (TacticsSheet | undefined)[]): void {
    this.sheets = sheets;
    this.bySquad.clear();
    this.sizes = [];
    if (!sheets.some((s) => s !== undefined)) return;
    // Each side's strength, and how much of it leans into each job.
    const army: number[] = [];
    const leaning: Partial<Record<TacticJob, number>>[] = [];
    for (const m of roster.members) {
      if (m.def.builds) continue;
      army[m.side] = (army[m.side] ?? 0) + m.strength;
      const row = sheets[m.side]?.[m.def.id];
      if (!row) continue;
      const l = (leaning[m.side] ??= {});
      for (const j of TACTIC_JOBS) {
        const lean = row[j.id];
        if (lean !== undefined && lean > 0 && canDo(m.def, j.id)) l[j.id] = (l[j.id] ?? 0) + m.strength * (lean >= 2 ? 1 : 0.5);
      }
    }
    leaning.forEach((l, side) => {
      if (!l || !army[side]) return;
      const sizes: Partial<Record<TacticJob, number>> = {};
      for (const j of TACTIC_JOBS) if (l[j.id]) sizes[j.id] = 1 + Math.min(GROWTH_MAX, (GROWTH * l[j.id]!) / army[side]);
      this.sizes[side] = sizes;
    });
    const sums = new Map<number, { units: number; leans: Partial<Record<TacticJob, number>> }>();
    for (const m of roster.members) {
      const sheet = sheets[m.side];
      if (!sheet || m.def.builds) continue;
      let s = sums.get(m.squad);
      if (!s) sums.set(m.squad, (s = { units: 0, leans: {} }));
      s.units++;
      const row = sheet[m.def.id];
      if (!row) continue;
      for (const j of TACTIC_JOBS) {
        const lean = row[j.id];
        if (lean !== undefined) s.leans[j.id] = (s.leans[j.id] ?? 0) + lean;
      }
    }
    for (const [q, s] of sums) {
      const avg: Partial<Record<TacticJob, number>> = {};
      let any = false;
      for (const j of TACTIC_JOBS) {
        const sum = s.leans[j.id];
        if (sum === undefined) continue;
        avg[j.id] = sum / s.units;
        any = true;
      }
      if (any) this.bySquad.set(q, avg);
    }
  }

  /** What a side's job multiplies its usual size (its share of the army) by, for its units leaning into it: 1 with none. */
  size(side: number, job: TacticJob): number {
    return this.sizes[side]?.[job] ?? 1;
  }

  /** Whether a squad skirmishes: its units lean More or Prefer toward it on average (see systems/ai.ts). */
  skirmishes(squad: number): boolean {
    return this.lean(squad, 'skirmish') >= 1;
  }

  /** A squad's average lean toward a job (0 for Default). */
  lean(squad: number, job: TacticJob): number {
    return this.bySquad.get(squad)?.[job] ?? 0;
  }

  /** Whether a job may take a squad (not if it's mostly Never units). */
  allows(squad: number, job: TacticJob): boolean {
    return this.lean(squad, job) > NEVER_BELOW;
  }

  /** Which band of a job's order a squad sorts in: 0 for Prefer squads, which all go before the rest (1). */
  tier(squad: number, job: TacticJob): number {
    return this.lean(squad, job) >= PREFER_FROM ? 0 : 1;
  }

  /** What to scale a squad's distance or time by in a job's order (1 for Default). */
  factor(squad: number, job: TacticJob): number {
    return leanFactor(this.lean(squad, job));
  }

  /** A unit type's band in a job's order (see tier), for jobs handed out per unit. */
  unitTier(side: number, unit: string, job: TacticJob): number {
    return this.unitLean(side, unit, job) >= PREFER_FROM ? 0 : 1;
  }

  /** One unit type's lean toward a job on a side's sheet (for jobs handed out per unit, see roles.ts). */
  unitLean(side: number, unit: string, job: TacticJob): number {
    return this.sheets[side]?.[unit]?.[job] ?? 0;
  }
}
