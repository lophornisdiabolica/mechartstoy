import type { BattleRequest } from '../campaign/province';
import type { BattleReport } from '../campaign/report';

/**
 * Background battles for the campaign screen (campaign plan PR 8): a few
 * workers (fightWorker.ts), each playing one campaign battle at a time,
 * headless, while the page shows the map or a battle being watched.
 * Battles queue in the order given. A battle can be dropped at any time
 * (it was quick-resolved, or is being watched instead): a queued one
 * leaves the queue, a running one's worker is ended and a fresh one takes
 * its place.
 *
 * Same request, same report, whichever worker fights it and in whatever
 * order: battles are deterministic, and the campaign applies reports in
 * map order (campaign/turn.ts endTurn).
 */

export type ToFight = { id: number; req: BattleRequest };
export type FromFight =
  | { type: 'progress'; id: number; minutes: number }
  | { type: 'report'; id: number; report: BattleReport }
  | { type: 'error'; id: number; message: string };

export interface FightCallbacks {
  /** Started, or got further: sim minutes played (0 when it starts). */
  progress(minutes: number): void;
  done(report: BattleReport): void;
  failed(message: string): void;
}

interface Job {
  id: number;
  req: BattleRequest;
  on: FightCallbacks;
}

interface Slot {
  worker: Worker;
  job: Job | null;
}

/** Workers to use: all the cores but two (the page, and a battle being watched), at least one. */
export function poolSize(): number {
  const cores = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 2 : 2;
  return Math.max(1, cores - 2);
}

/** Whether background battles can run here at all. */
export function canFightInBackground(): boolean {
  return typeof Worker !== 'undefined';
}

export class BattlePool {
  private readonly slots: Slot[] = [];
  private readonly queue: Job[] = [];
  private next = 1;

  constructor(readonly size = poolSize()) {}

  /** Queue a battle; returns its id, for drop. */
  fight(req: BattleRequest, on: FightCallbacks): number {
    const job = { id: this.next++, req, on };
    this.queue.push(job);
    this.pump();
    return job.id;
  }

  /** Stop a battle, queued or running; its callbacks aren't called again. */
  drop(id: number): void {
    const q = this.queue.findIndex((j) => j.id === id);
    if (q >= 0) this.queue.splice(q, 1);
    const k = this.slots.findIndex((s) => s.job?.id === id);
    if (k >= 0) {
      this.slots[k].worker.terminate();
      this.slots.splice(k, 1);
      this.pump();
    }
  }

  /** Stop everything. */
  clear(): void {
    this.queue.length = 0;
    for (const s of this.slots) s.worker.terminate();
    this.slots.length = 0;
  }

  /** Battles queued or being fought. */
  get busy(): number {
    return this.queue.length + this.slots.filter((s) => s.job).length;
  }

  private pump(): void {
    while (this.queue.length) {
      let slot = this.slots.find((s) => !s.job);
      if (!slot) {
        if (this.slots.length >= this.size) return;
        slot = this.spawn();
      }
      const job = this.queue.shift()!;
      slot.job = job;
      job.on.progress(0);
      slot.worker.postMessage({ id: job.id, req: job.req } satisfies ToFight);
    }
  }

  private spawn(): Slot {
    const worker = new Worker(new URL('./fightWorker.ts', import.meta.url), { type: 'module' });
    const slot: Slot = { worker, job: null };
    worker.onmessage = (ev: MessageEvent<FromFight>) => {
      const m = ev.data;
      const job = slot.job;
      if (!job || job.id !== m.id) return;
      if (m.type === 'progress') return job.on.progress(m.minutes);
      slot.job = null;
      if (m.type === 'report') job.on.done(m.report);
      else job.on.failed(m.message);
      this.pump();
    };
    worker.onerror = (ev) => {
      const job = slot.job;
      slot.job = null;
      worker.terminate();
      this.slots.splice(this.slots.indexOf(slot), 1);
      job?.on.failed(ev.message || 'The battle worker failed');
      this.pump();
    };
    this.slots.push(slot);
    return slot;
  }
}
