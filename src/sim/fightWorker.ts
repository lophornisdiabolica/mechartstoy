/// <reference lib="webworker" />
import { hashSeed } from '../core/rng';
import { generateBattle } from '../campaign/generator';
import type { BattleRequest } from '../campaign/province';
import { HARD_STOP_MINUTES, recordBattle } from '../campaign/report';
import { Game, SIM_HZ } from '../game/game';
import type { FromFight, ToFight } from './battlePool';

/**
 * A background battle worker (campaign plan PR 8): plays one campaign
 * battle headless, start to end, and sends back its report. It's
 * fightBattle (campaign/report.ts) with progress reports along the way, so
 * the campaign screen can show how far each battle has got. The pool
 * (battlePool.ts) gives it one battle at a time, and stops a battle by
 * ending the worker.
 */

const post = (msg: FromFight) => (self as unknown as DedicatedWorkerGlobalScope).postMessage(msg);

/** Sim seconds between progress reports. */
const PROGRESS_EVERY = 15;

function fight(id: number, req: BattleRequest): void {
  const battle = generateBattle(req);
  const game = new Game(hashSeed(battle.settings.seed), { settings: battle.settings });
  const finish = recordBattle(game);
  const limit = HARD_STOP_MINUTES * 60;
  const dt = 1 / SIM_HZ;
  let next = PROGRESS_EVERY;
  while (game.outcome === null && game.world.time < limit) {
    game.step(dt);
    if (game.world.time >= next) {
      post({ type: 'progress', id, minutes: game.world.time / 60 });
      next += PROGRESS_EVERY;
    }
  }
  post({ type: 'report', id, report: finish() });
}

self.onmessage = (ev: MessageEvent<ToFight>) => {
  const m = ev.data;
  try {
    fight(m.id, m.req);
  } catch (e) {
    post({ type: 'error', id: m.id, message: e instanceof Error ? (e.stack ?? e.message) : String(e) });
  }
};
