import { describe, expect, it } from 'vitest';
import { Ai, Armed, Health, Moods } from '../src/game/components';
import { Game } from '../src/game/game';
import { defaultSettings } from '../src/game/settings';
import { spawnUnit } from '../src/game/spawn';
import { UNIT_DEFS } from '../src/game/units';
import { moodPace, raged, RAGED_PACE } from '../src/game/moods';

const DT = 1 / 30;

function run(game: Game, seconds: number): void {
  for (let i = 0; i < seconds / DT; i++) game.step(DT);
}

function emptyGame(seed = 11): Game {
  const s = defaultSettings();
  s.factions[0].doctrine = 'serum';
  return new Game(seed, { settings: s, populate: false, autoSpawn: false });
}

/** A unit that stands still and never fires. */
function still(game: Game, id: keyof typeof UNIT_DEFS, faction: number, x: number, z: number): number {
  const e = spawnUnit(game.world, game.ctx, UNIT_DEFS[id], faction, x, z);
  game.world.remove(e, Ai);
  game.world.req(e, Armed).cooldown = Infinity;
  return e;
}

describe('Serum: darts that mend and enrage', () => {
  it('a dart truck darts the worst-hurt ally in range: it mends and rages, then cools down', () => {
    const game = emptyGame();
    const base = game.field.baseSites[0];
    const truck = spawnUnit(game.world, game.ctx, UNIT_DEFS.dartTruck, 0, base.x, base.z);
    game.world.remove(truck, Ai);
    const scratched = still(game, 'wolf', 0, base.x + 6, base.z - 2);
    const mauled = still(game, 'wolf', 0, base.x + 6, base.z + 2);
    game.world.req(scratched, Health).hp = UNIT_DEFS.wolf.hp - 10;
    game.world.req(mauled, Health).hp = 10;
    let darts = 0;
    game.events.on('dosed', () => darts++);
    run(game, 2.5);
    expect(darts).toBeGreaterThan(0);
    expect(game.world.req(mauled, Health).hp).toBeGreaterThan(10);
    expect(game.world.req(scratched, Health).hp).toBe(UNIT_DEFS.wolf.hp - 10);
    expect(raged(game.world, mauled)).toBe(true);
    expect(moodPace(game.world, mauled)).toBe(RAGED_PACE);
    // The rage wears off, and a while after it a dart can enrage again.
    const m = game.world.req(mauled, Moods);
    const end = m.raged;
    game.world.req(mauled, Health).hp = 5;
    run(game, end - game.world.time + 0.5);
    expect(raged(game.world, mauled)).toBe(false);
  });

  it('never darts the enemy, nor an ally with nothing missing', () => {
    const game = emptyGame();
    const base = game.field.baseSites[0];
    const truck = spawnUnit(game.world, game.ctx, UNIT_DEFS.dartTruck, 0, base.x, base.z);
    game.world.remove(truck, Ai);
    still(game, 'wolf', 0, base.x + 5, base.z);
    const foe = still(game, 'wolf', 1, base.x + 7, base.z + 3);
    game.world.req(foe, Health).hp = game.world.req(foe, Health).max = 1e6;
    game.world.req(foe, Health).hp = 1e6 - 100;
    let darts = 0;
    game.events.on('dosed', () => darts++);
    run(game, 4);
    expect(darts).toBe(0);
    expect(game.world.req(foe, Health).hp).toBeLessThanOrEqual(1e6 - 100);
  });

  it('never darts a machine: a hurt tank beside it is left alone', () => {
    const game = emptyGame();
    const base = game.field.baseSites[0];
    const truck = spawnUnit(game.world, game.ctx, UNIT_DEFS.dartTruck, 0, base.x, base.z);
    game.world.remove(truck, Ai);
    const tank = still(game, 'tank', 0, base.x + 5, base.z);
    game.world.req(tank, Health).hp -= 60;
    let darts = 0;
    game.events.on('dosed', () => darts++);
    run(game, 4);
    expect(darts).toBe(0);
  });

  it('a pen truck lets a tiger out', () => {
    const s = defaultSettings();
    s.factions[0].doctrine = 'serum';
    const game = new Game(11, { settings: s, populate: false });
    const base = game.field.baseSites[0];
    spawnUnit(game.world, game.ctx, UNIT_DEFS.penTruck, 0, base.x, base.z);
    still(game, 'trooper', 1, base.x + 12, base.z);
    let tigers = 0;
    game.events.on('spawned', (e) => {
      if (e.def?.id === 'tiger') tigers++;
    });
    run(game, 20);
    expect(tigers).toBeGreaterThan(0);
  });
});
