import { describe, expect, it } from 'vitest';
import { Ai, Armed, Quarry, Transform } from '../src/game/components';
import { Game } from '../src/game/game';
import { defaultSettings } from '../src/game/settings';
import { spawnUnit } from '../src/game/spawn';
import { UNIT_DEFS } from '../src/game/units';
import { pickPrey } from '../src/game/wildhunt';

const DT = 1 / 30;

function run(game: Game, seconds: number): void {
  for (let i = 0; i < seconds / DT; i++) game.step(DT);
}

function emptyGame(seed = 11): Game {
  const s = defaultSettings();
  s.factions[0].doctrine = 'wildhunt';
  return new Game(seed, { settings: s, populate: false, autoSpawn: false });
}

/** A unit that stands still and never fires. */
function still(game: Game, id: keyof typeof UNIT_DEFS, faction: number, x: number, z: number): number {
  const e = spawnUnit(game.world, game.ctx, UNIT_DEFS[id], faction, x, z);
  game.world.remove(e, Ai);
  game.world.req(e, Armed).cooldown = Infinity;
  return e;
}

describe('Wild Hunt: the horn call', () => {
  it('picks the kind of enemy unit standing most alone', () => {
    const game = emptyGame();
    const { x, z } = game.field.baseSites[0];
    // Three tanks close together, two buggies off on their own.
    for (const dz of [-1.5, 0, 1.5]) still(game, 'tank', 1, x + 10, z + dz);
    still(game, 'buggy', 1, x + 12, z + 20);
    still(game, 'buggy', 1, x + 12, z - 20);
    run(game, DT);
    const prey = pickPrey(game.world, game.ctx, 0, x, z, 40);
    expect(prey?.def).toBe('buggy');
    expect(prey?.marked.length).toBe(2);
  });

  it("sets everything of the horn's side in reach on the prey, and its beasts run it down from past their sight", () => {
    const game = emptyGame();
    const { x, z } = game.field.baseSites[0];
    still(game, 'huntmaster', 0, x, z);
    // One prey kind, beyond a wolf's sight but within its scent. The wolf is let out just before the call.
    const prey = still(game, 'buggy', 1, x + 4 + UNIT_DEFS.wolf.sight + 6, z);
    run(game, UNIT_DEFS.huntmaster.horn!.every * 0.5 - 1);
    const wolf = spawnUnit(game.world, game.ctx, UNIT_DEFS.wolf, 0, x + 4, z);
    let calls = 0;
    let flares = 0;
    game.events.on('hornCall', (e) => {
      calls++;
      expect(e.prey).toBe('buggy');
    });
    game.events.on('preyMarked', () => flares++);
    run(game, 2);
    expect(calls).toBe(1);
    expect(flares).toBe(1);
    expect(game.world.get(wolf, Quarry)?.prey).toBe('buggy');
    expect(game.world.req(wolf, Armed).target).toBe(prey);
    const start = game.world.req(wolf, Transform).x;
    run(game, 2);
    expect(game.world.req(wolf, Transform).x).toBeGreaterThan(start + 2);
  });

  it('a side with no horn is never set on prey', () => {
    const s = defaultSettings();
    const game = new Game(11, { settings: s, populate: false, autoSpawn: false });
    const { x, z } = game.field.baseSites[0];
    const wolf = spawnUnit(game.world, game.ctx, UNIT_DEFS.wolf, 0, x, z);
    still(game, 'buggy', 1, x + 8, z);
    run(game, 30);
    expect(game.world.get(wolf, Quarry)).toBeUndefined();
  });
});
