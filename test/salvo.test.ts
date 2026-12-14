import { describe, expect, it } from 'vitest';
import { Ai, Health, Transform } from '../src/game/components';
import { Game } from '../src/game/game';
import { launchMissile } from '../src/game/salvo';
import { defaultSettings } from '../src/game/settings';
import { spawnUnit } from '../src/game/spawn';
import { UNIT_DEFS } from '../src/game/units';

/* Salvo: missiles are air units that fly to their target and burst; shot down they burst weaker; a Starfall missile splits (see salvo.ts). */

const DT = 1 / 30;

function setup() {
  const game = new Game(4, { settings: defaultSettings(), populate: false, autoSpawn: false });
  let x = -30;
  while (!game.ctx.nav.fitsAt(x, 0, 8) || game.field.isWater(x, 0) || game.field.isWater(x + 24, 0)) x += 2;
  return { game, x };
}

function still(game: Game, id: keyof typeof UNIT_DEFS, faction: number, x: number, z: number) {
  const e = spawnUnit(game.world, game.ctx, UNIT_DEFS[id], faction, x, z);
  game.world.remove(e, Ai);
  return e;
}

const hurt = (game: Game, e: number) => {
  const h = game.world.get(e, Health);
  return h ? h.max - h.hp : Infinity;
};

function fireAt(game: Game, shooter: number, target: number, weaponOf: keyof typeof UNIT_DEFS) {
  const t = game.world.req(target, Transform);
  const s = game.world.req(shooter, Transform);
  launchMissile(game.world, game.ctx, shooter, UNIT_DEFS[weaponOf].weapon, 0, { x: s.x, y: s.y + 1.4, z: s.z }, target, t.x, t.z);
}

describe('Salvo', () => {
  it('a missile flies as an air unit to its target and bursts there', () => {
    const { game, x } = setup();
    const truck = still(game, 'launcherTruck', 0, x, 0);
    const tank = still(game, 'tank', 1, x + 22, 0);
    game.step(DT);
    fireAt(game, truck, tank, 'launcherTruck');
    expect(game.ctx.flights.length).toBe(1);
    const missile = game.ctx.flights[0].entity;
    expect(UNIT_DEFS.salvoMissile.category).toBe('air');
    for (let i = 0; i < 12 / DT && game.ctx.flights.length; i++) game.step(DT);
    for (let i = 0; i < 5; i++) game.step(DT); // the burst lands next tick
    expect(game.ctx.flights.length).toBe(0);
    expect(game.world.has(missile, Transform)).toBe(false);
    expect(hurt(game, tank)).toBeGreaterThan(0);
  });

  it('a missile shot down bursts weaker, short of its target', () => {
    const { game, x } = setup();
    const truck = still(game, 'launcherTruck', 0, x, 0);
    const tank = still(game, 'tank', 1, x + 22, 0);
    game.step(DT);
    fireAt(game, truck, tank, 'launcherTruck');
    const missile = game.ctx.flights[0].entity;
    game.step(DT);
    game.world.req(missile, Health).hp = 0;
    for (let i = 0; i < 12 / DT && game.ctx.flights.length; i++) game.step(DT);
    for (let i = 0; i < 5; i++) game.step(DT); // the burst lands next tick
    expect(game.ctx.flights.length).toBe(0);
    expect(hurt(game, tank)).toBe(0);
  });

  it('a Starfall missile splits into warheads near its target', () => {
    const { game, x } = setup();
    const sf = still(game, 'starfall', 0, x, 0);
    const a = still(game, 'tank', 1, x + 24, -3);
    still(game, 'tank', 1, x + 24, 3);
    game.step(DT);
    fireAt(game, sf, a, 'starfall');
    let most = 0;
    for (let i = 0; i < 16 / DT && game.ctx.flights.length; i++) {
      game.step(DT);
      most = Math.max(most, game.ctx.flights.length);
    }
    for (let i = 0; i < 5; i++) game.step(DT);
    expect(most).toBeGreaterThan(1);
    expect(hurt(game, a)).toBeGreaterThan(0);
  });

  it("counts a launcher's missiles as its fighting strength (for Commanders)", async () => {
    const { strengthOf } = await import('../src/game/offensive');
    const truck = UNIT_DEFS.launcherTruck;
    // Its rails do no damage themselves: the strength is the warheads'.
    expect(strengthOf(truck.hp, truck.armor, truck.weapon)).toBeGreaterThan(strengthOf(UNIT_DEFS.tank.hp, UNIT_DEFS.tank.armor, UNIT_DEFS.tank.weapon) * 0.5);
  });
});
