import { strategicAI } from './ai';
import type { BattleRequest } from './province';
import { quickResolve, winChance } from './quick';
import type { BattleReport } from './report';
import { Campaign, newCampaign } from './state';
import { battleStream, beginTurn, DecisionMaker, endTurn, TurnInProgress } from './turn';

/*
 * A campaign being watched (the map screen, campaign plan PR 7 and PR 8):
 * every turn's state kept, so the screen can step back through them, and
 * every battle's request, so any of them can be opened and watched.
 *
 * A turn is played in two halves. `begin` gives the orders and asks for the
 * turn's battles; each battle is then settled, by quick-resolve or by a real
 * battle (fought in a background worker, or watched), in any order; `finish`
 * applies them all once every one has a report. How battles are settled by
 * default is the session's resolve mode:
 *
 * - real: every battle is fought for real.
 * - close: quick-resolve's chance first; fought for real only when that
 *   chance is between the two bounds (a close fight).
 * - pick: quick-resolve unless the player marks a battle to fight for real.
 * - quick: every battle quick-resolved.
 *
 * The session only says which battles want a real fight (`wantsReal`); who
 * fights them (workers, the watched battle) is the screen's business, so
 * this file stays headless and pure.
 *
 * A save is the map, the seed, the turns played and the reports of the
 * battles fought for real (a quick-resolved battle replays from its seed, so
 * it's saved as null). Loading plays the turns again with those reports.
 */

export type ResolveMode = 'real' | 'close' | 'pick' | 'quick';

export interface ResolveSettings {
  mode: ResolveMode;
  /** For close: the attackers' quick-resolve chance, low and high, between which a battle is fought for real. */
  close: [number, number];
}

export const DEFAULT_RESOLVE: ResolveSettings = { mode: 'quick', close: [0.25, 0.75] };

export interface SavedSession {
  map: string;
  seed: string;
  turns: number;
  resolve?: ResolveSettings;
  /** Per turn played, per battle: the report of a battle fought for real, or null for one quick-resolved. Missing: all quick-resolved. */
  reports?: (BattleReport | null)[][];
  /** The reports already in for the turn under way, if one was. */
  pending?: (BattleReport | null)[];
}

/** The turn under way: its battles, and the reports in so far. */
export interface PendingTurn {
  readonly turn: TurnInProgress;
  /** Per battle: its report once settled. */
  readonly reports: (BattleReport | null)[];
  /** Per battle: whether it is to be fought for real (from the mode; the player can change it before it's settled). */
  readonly real: boolean[];
}

export class CampaignSession {
  /** The campaign before turn 1, then after each turn played. */
  readonly states: Campaign[];
  /** Each turn's battles as they were asked for, in the order fought (index 0 is turn 1). */
  readonly requests: BattleRequest[][] = [];
  /** Each turn's real reports, as saved (null where quick-resolved). */
  readonly reports: (BattleReport | null)[][] = [];
  /** The turn under way, between begin and finish. */
  pending: PendingTurn | null = null;
  private readonly seats: Record<string, DecisionMaker>;

  constructor(
    readonly map: string,
    readonly seed: string,
    public resolve: ResolveSettings = DEFAULT_RESOLVE,
  ) {
    const start = newCampaign(map, seed);
    this.states = [start];
    this.seats = Object.fromEntries(start.nations.map((n) => [n.id, strategicAI]));
  }

  /** The campaign as it stands now. */
  get now(): Campaign {
    return this.states[this.states.length - 1];
  }

  /** Turns played so far. */
  get played(): number {
    return this.states.length - 1;
  }

  get over(): boolean {
    return this.now.winner !== null;
  }

  /** Whether the mode wants this battle fought for real. */
  wantsReal(req: BattleRequest): boolean {
    const { mode, close } = this.resolve;
    if (mode === 'real') return true;
    if (mode !== 'close') return false;
    const chance = winChance(req);
    return chance >= close[0] && chance <= close[1];
  }

  /** Begin the next turn (or return the one under way): orders given, battles asked for, none settled. */
  begin(): PendingTurn {
    if (this.pending) return this.pending;
    const turn = beginTurn(this.now, this.seats);
    this.pending = { turn, reports: turn.battles.map(() => null), real: turn.battles.map((b) => this.wantsReal(b.req)) };
    return this.pending;
  }

  /** Settle battle `k` of the turn under way with a report (a real battle's, or quick-resolve's). */
  settle(k: number, report: BattleReport): void {
    const p = this.pending;
    if (!p || k < 0 || k >= p.reports.length) throw new Error(`No battle ${k} to settle`);
    p.reports[k] = report;
  }

  /** Settle battle `k` by quick-resolve. */
  quick(k: number): void {
    const p = this.pending;
    if (!p) throw new Error('No turn under way');
    const b = p.turn.battles[k];
    this.settle(k, quickResolve(b.req, battleStream(p.turn.campaign, b.province)));
  }

  /** Battles of the turn under way still without a report. */
  get unsettled(): number[] {
    return this.pending ? this.pending.reports.flatMap((r, k) => (r ? [] : [k])) : [];
  }

  /** Finish the turn under way; every battle must have its report. */
  finish(): void {
    const p = this.pending;
    if (!p) throw new Error('No turn under way');
    if (p.reports.some((r) => !r)) throw new Error('A battle of this turn has no report yet');
    const reports = p.reports as BattleReport[];
    this.states.push(endTurn(p.turn, reports));
    this.requests.push(p.turn.battles.map((b) => structuredClone(b.req)));
    this.reports.push(reports.map((r) => (r.quick ? null : r)));
    this.pending = null;
  }

  /** Play up to `n` more turns (fewer if someone wins), quick-resolving every battle not yet settled. */
  play(n = 1): void {
    for (let i = 0; i < n && !this.over; i++) {
      this.begin();
      for (const k of this.unsettled) this.quick(k);
      this.finish();
    }
  }

  /** Play until someone wins (or the turn limit). */
  playToEnd(): void {
    this.play(Infinity);
  }

  /** Turn `turn`'s battles: what the log says of each, the request to set it up again, and whether it was fought for real. */
  battles(turn: number): { record: NonNullable<Campaign['log'][number]['battles']>[number]; request: BattleRequest; real: boolean }[] {
    const record = this.states[turn]?.log.find((t) => t.turn === turn)?.battles ?? [];
    const asked = this.requests[turn - 1] ?? [];
    const real = this.reports[turn - 1] ?? [];
    return record.map((r, k) => ({ record: r, request: asked[k], real: !!real[k] })).filter((b) => b.request);
  }

  save(): SavedSession {
    const out: SavedSession = { map: this.map, seed: this.seed, turns: this.played, resolve: this.resolve };
    if (this.reports.some((t) => t.some((r) => r))) out.reports = this.reports;
    if (this.pending?.reports.some((r) => r && !r.quick)) out.pending = this.pending.reports.map((r) => (r && !r.quick ? r : null));
    return out;
  }

  static load(saved: SavedSession): CampaignSession {
    const s = new CampaignSession(saved.map, saved.seed, { ...DEFAULT_RESOLVE, ...saved.resolve });
    const turns = Math.max(0, Math.floor(saved.turns));
    for (let t = 0; t < turns && !s.over; t++) {
      const given = saved.reports?.[t] ?? [];
      const p = s.begin();
      p.reports.forEach((_, k) => (given[k] ? s.settle(k, given[k]!) : s.quick(k)));
      s.finish();
    }
    if (saved.pending && !s.over) {
      const p = s.begin();
      if (saved.pending.length === p.reports.length) saved.pending.forEach((r, k) => r && s.settle(k, r));
    }
    return s;
  }
}
