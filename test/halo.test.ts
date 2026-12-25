import { describe, expect, it } from 'vitest';
import { Ai, Armed, Glider, GroundFollow, Tether, Transform } from '../src/game/components';
import { Game } from '../src/game/game';
import { defaultSettings } from '../src/game/settings';
import { spawnBuilding, spawnUnit } from '../src/game/spawn';
import { UNIT_DEFS } from '../src/game/units';
import { BUILDING_DEFS } from '../src/game/buildings';
import { canHit } from '../src/game/systems/targeting';
import { HIGH, LOW, launchGlider, ADRIFT_GONE } from '../src/game/halo';

const DT = 1 / 30;

function run(game: Game, seconds: number): void {
  for (let i = 0; i < seconds / DT; i++) game.step(DT);
}

function emptyGame(seed = 11): Game {
  const s = defaultSettings();
  s.factions[0].doctrine = 'halo';
  return new Game(seed, { settings: s, populate: false, autoSpawn: false });
}

describe('The Halo: a ring on cables', () => {
  it('rides high on two cables, out of reach of ground guns, and sags low and reachable on one', () => {
    const game = emptyGame();
    const { world, ctx } = game;
    const base = game.field.baseSites[0];
    const a = spawnBuilding(world, ctx, BUILDING_DEFS.skyAnchor, 0, base.x + 10, base.z, 0);
    spawnBuilding(world, ctx, BUILDING_DEFS.skyAnchor, 0, base.x - 10, base.z, 0);
    const halo = spawnUnit(world, ctx, UNIT_DEFS.halo, 0, base.x, base.z);
    world.remove(halo, Ai);
    const tank = spawnUnit(world, ctx, UNIT_DEFS.tank, 1, base.x + 40, base.z);
    world.remove(tank, Ai);
    const gun = world.req(tank, Armed);
    run(game, 6);
    expect(world.req(halo, Tether).anchors.length).toBe(2);
    expect(world.req(halo, Tether).low).toBe(false);
    expect(world.req(halo, GroundFollow).offset).toBeCloseTo(HIGH, 0);
    expect(canHit(world, gun, halo)).toBe(false);
    // Cut one cable: it sags, and the tank's gun can reach it.
    world.destroy(a);
    run(game, 6);
    expect(world.req(halo, Tether).anchors.length).toBe(1);
    expect(world.req(halo, Tether).low).toBe(true);
    expect(world.req(halo, GroundFollow).offset).toBeCloseTo(LOW, 0);
    expect(canHit(world, gun, halo)).toBe(true);
  });

  it('drifts off the battle once it has no anchor left', () => {
    const game = emptyGame();
    const { world, ctx } = game;
    const base = game.field.baseSites[0];
    const halo = spawnUnit(world, ctx, UNIT_DEFS.halo, 0, base.x, base.z);
    world.remove(halo, Ai);
    run(game, ADRIFT_GONE - 2);
    expect(world.isAlive(halo)).toBe(true);
    run(game, 4);
    expect(world.isAlive(halo)).toBe(false);
  });

  it('glider troops come down from the height they launch at, faster across the ground than they walk', () => {
    const game = emptyGame();
    const { world, ctx } = game;
    const base = game.field.baseSites[0];
    const man = spawnUnit(world, ctx, UNIT_DEFS.gliderTrooper, 0, base.x, base.z);
    launchGlider(world, man, 7);
    run(game, 1);
    const g = world.req(man, GroundFollow);
    expect(g.offset).toBeGreaterThan(4);
    expect(g.offset).toBeLessThan(7);
    expect(world.req(man, Transform).y).toBeGreaterThan(game.field.surfaceAt(world.req(man, Transform).x, world.req(man, Transform).z) + 4);
    run(game, 8);
    expect(world.has(man, Glider)).toBe(false);
    expect(world.req(man, GroundFollow).offset).toBe(0);
  });
});
