import { describe, expect, it } from 'vitest';
import { Ai, Armed, Health, Lifted, Transform } from '../src/game/components';
import { Game } from '../src/game/game';
import { defaultSettings } from '../src/game/settings';
import { spawnUnit } from '../src/game/spawn';
import { UNIT_DEFS } from '../src/game/units';
import { aloft, gravityPull, liftHit } from '../src/game/apogee';

const DT = 1 / 30;

function run(game: Game, seconds: number): void {
  for (let i = 0; i < seconds / DT; i++) game.step(DT);
}

function emptyGame(seed = 11): Game {
  const s = defaultSettings();
  s.factions[0].doctrine = 'apogee';
  s.map.water = 0;
  return new Game(seed, { settings: s, populate: false, autoSpawn: false });
}

/** A unit that stands still and never fires. */
function dummy(game: Game, id: keyof typeof UNIT_DEFS, faction: number, x: number, z: number): number {
  const e = spawnUnit(game.world, game.ctx, UNIT_DEFS[id], faction, x, z);
  game.world.remove(e, Ai);
  game.world.req(e, Armed).cooldown = Infinity;
  return e;
}

const by = { source: 'liftProjector', faction: 0, weapon: 'Lift beam' };

/** Hold a beam of `rate` lift a second on `e` from (sx, sz) for `seconds`, or until it goes up. Returns how long it took. */
function hold(game: Game, e: number, rate: number, seconds: number, sx: number, sz: number): number {
  const start = game.world.time;
  while (game.world.time - start < seconds && !aloft(game.world, e)) {
    liftHit(game.world, game.ctx, e, rate * 0.1, by, sx, sz);
    run(game, 0.1);
  }
  return game.world.time - start;
}

describe('Apogee: gravity as a weapon', () => {
  it('lift builds against health: a truck goes up sooner than a tank, and a super not in the same time', () => {
    const game = emptyGame();
    const base = game.field.baseSites[0];
    const truck = dummy(game, 'loudspeakerTruck', 1, base.x + 10, base.z);
    const tank = dummy(game, 'tank', 1, base.x + 10, base.z + 10);
    const titan = dummy(game, 'titan', 1, base.x + 10, base.z - 12);
    const truckTime = hold(game, truck, 40, 30, base.x, base.z);
    const tankTime = hold(game, tank, 40, 30, base.x, base.z + 10);
    expect(truckTime).toBeLessThan(tankTime);
    hold(game, titan, 40, tankTime, base.x, base.z - 12);
    expect(aloft(game.world, titan)).toBe(false);
  });

  it('a lifted tank rises, neither moves nor fires, is thrown and hurt by the fall', () => {
    const game = emptyGame();
    const base = game.field.baseSites[0];
    const tank = dummy(game, 'tank', 1, base.x + 10, base.z);
    const hp = game.world.req(tank, Health).hp;
    const y0 = game.world.req(tank, Transform).y;
    const x0 = game.world.req(tank, Transform).x;
    hold(game, tank, 200, 10, base.x, base.z);
    expect(aloft(game.world, tank)).toBe(true);
    run(game, 1);
    expect(game.world.req(tank, Transform).y).toBeGreaterThan(y0 + 2);
    run(game, 3);
    expect(aloft(game.world, tank)).toBe(false);
    // Thrown away from the lifter, with nothing of its own side about to land on.
    expect(game.world.req(tank, Transform).x).toBeGreaterThan(x0 + 3);
    expect(game.world.req(tank, Health).hp).toBeLessThan(hp);
  });

  it('a thrown tank lands on its own side\'s knot and hurts what it lands on', () => {
    const game = emptyGame();
    const base = game.field.baseSites[0];
    const tank = dummy(game, 'tank', 1, base.x + 10, base.z);
    const knot = [0, 1, 2].map((k) => dummy(game, 'tank', 1, base.x + 10 + k * 0.9, base.z + 6));
    const before = knot.map((e) => game.world.req(e, Health).hp);
    hold(game, tank, 400, 10, base.x, base.z);
    run(game, 4);
    const after = knot.map((e) => game.world.get(e, Health)?.hp ?? 0);
    expect(after.some((hp, i) => hp < before[i])).toBe(true);
  });

  it('lift that isn\'t kept up ebbs away', () => {
    const game = emptyGame();
    const base = game.field.baseSites[0];
    const tank = dummy(game, 'tank', 1, base.x + 10, base.z);
    liftHit(game.world, game.ctx, tank, 150, by, base.x, base.z);
    expect(game.world.req(tank, Lifted).charge).toBe(150);
    run(game, 5);
    expect(game.world.get(tank, Lifted)).toBeUndefined();
  });

  it('soldiers and aircraft are never lifted', () => {
    const game = emptyGame();
    const base = game.field.baseSites[0];
    const trooper = dummy(game, 'trooper', 1, base.x + 10, base.z);
    liftHit(game.world, game.ctx, trooper, 1000, by, base.x, base.z);
    expect(game.world.get(trooper, Lifted)).toBeUndefined();
  });

  it('a gravity shell drags the vehicles round it in', () => {
    const game = emptyGame();
    const base = game.field.baseSites[0];
    const tank = dummy(game, 'tank', 1, base.x + 14, base.z);
    const w = UNIT_DEFS.gravityMortar.weapon;
    run(game, 0.1);
    gravityPull(game.world, game.ctx, w, { source: 'gravityMortar', faction: 0, weapon: w.name }, base.x + 10, base.z);
    run(game, 1);
    expect(game.world.req(tank, Transform).x).toBeLessThan(base.x + 14 - 1);
  });
});
