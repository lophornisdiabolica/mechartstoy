import { describe, expect, it } from 'vitest';
import { Ai, Faction, Health, Transform, Unit } from '../src/game/components';
import { Game } from '../src/game/game';
import { defaultSettings } from '../src/game/settings';
import { spawnUnit } from '../src/game/spawn';
import { UNIT_DEFS } from '../src/game/units';
import { DOCTRINES, doctrineUnits } from '../src/game/doctrines';
import { canBuild, capFor, countByCategory } from '../src/game/caps';
import * as D from '../src/core/dmath';

const DT = 1 / 30;

function kernelGame(seed = 11): Game {
  const s = defaultSettings();
  s.factions[0].doctrine = 'kernel';
  return new Game(seed, { settings: s, populate: false });
}

/** Side 0's living units of a type. */
function alive(game: Game, id: string): number[] {
  return [...game.world.query(Unit, Faction)].filter((e: number) => game.world.req(e, Faction).id === 0 && game.world.req(e, Unit).def.id === id && game.world.req(e, Health).hp > 0);
}

/** Kill a unit and run the death pass. */
function kill(game: Game, e: number): void {
  game.world.req(e, Health).hp = 0;
  game.step(DT);
}

describe('Kernel', () => {
  it('a shell tank cracks open into a pod buggy at full health, and that into a squad', () => {
    const game = kernelGame();
    const home = game.field.baseSites[0];
    const tank = spawnUnit(game.world, game.ctx, UNIT_DEFS.shellTank, 0, home.x, home.z);
    const heading = game.world.req(tank, Transform).heading;
    kill(game, tank);
    const buggies = alive(game, 'podBuggy');
    expect(buggies.length).toBe(1);
    const h = game.world.req(buggies[0], Health);
    expect(h.hp).toBe(h.max);
    // It comes out facing the way the tank faced, and keeps the tank's place in its group.
    expect(Math.abs(game.world.req(buggies[0], Transform).heading - heading)).toBeLessThan(0.2);
    const bt = game.world.req(buggies[0], Transform);
    expect(D.hypot(bt.x - home.x, bt.z - home.z)).toBeLessThan(4);
    kill(game, buggies[0]);
    expect(alive(game, 'trooper').length).toBe(2);
    expect(alive(game, 'atTrooper').length).toBe(1);
    // The soldiers are a squad of their own.
    const squads = new Set([...alive(game, 'trooper'), ...alive(game, 'atTrooper')].map((e) => game.world.req(e, Ai).squad));
    expect(squads.size).toBe(1);
  });

  it('the Nest lets out three carapace walkers, each with a shell tank inside', () => {
    const game = kernelGame();
    const home = game.field.baseSites[0];
    const nest = spawnUnit(game.world, game.ctx, UNIT_DEFS.nest, 0, home.x, home.z);
    kill(game, nest);
    const walkers = alive(game, 'carapaceWalker');
    expect(walkers.length).toBe(3);
    kill(game, walkers[0]);
    expect(alive(game, 'shellTank').length).toBe(1);
  });

  it('what comes out can push the side over its cap, and then it builds no more vehicles', () => {
    const game = kernelGame();
    const home = game.field.baseSites[0];
    const cap = capFor(game.ctx, 0, 'vehicle');
    const counts = () => countByCategory(game.world, game.ctx.sides.count);
    const tanks: number[] = [];
    for (let i = 0; i < cap; i++) tanks.push(spawnUnit(game.world, game.ctx, UNIT_DEFS.shellTank, 0, home.x + (i % 6) * 3, home.z + Math.floor(i / 6) * 3));
    expect(canBuild(game.ctx, counts(), 0, UNIT_DEFS.shellTank)).toBe(false);
    // A carapace walker takes two slots and gives back a shell tank taking one: still full.
    const w = spawnUnit(game.world, game.ctx, UNIT_DEFS.carapaceWalker, 0, home.x, home.z - 6);
    kill(game, w);
    expect(counts()[0].vehicle).toBeGreaterThan(cap);
    expect(canBuild(game.ctx, counts(), 0, UNIT_DEFS.shellTank)).toBe(false);
  });

  it('lists every layer among its units', () => {
    const units = doctrineUnits(DOCTRINES.kernel);
    for (const id of ['shellTank', 'podBuggy', 'carapaceWalker', 'nest', 'trooper', 'atTrooper']) expect(units).toContain(id);
  });
});
