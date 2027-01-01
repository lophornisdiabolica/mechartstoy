import { describe, expect, it } from 'vitest';
import { Ammo, Flock, Health, Transform } from '../src/game/components';
import { Game } from '../src/game/game';
import { defaultSettings } from '../src/game/settings';
import { spawnUnit } from '../src/game/spawn';
import { UNIT_DEFS } from '../src/game/units';
import { applyDamage } from '../src/game/systems/projectiles';
import { flockDrones, flockShare } from '../src/game/murmuration';

function setup() {
  const s = defaultSettings();
  s.factions[0].doctrine = 'murmuration';
  const game = new Game(5, { settings: s, populate: false, autoSpawn: false });
  const base = game.field.baseSites[0];
  const at = { x: base.x + 30 * Math.sign(game.field.baseSites[1].x - base.x), z: base.z };
  const flock = (dx = 0, dz = 0) => spawnUnit(game.world, game.ctx, UNIT_DEFS.flock, 0, at.x + dx, at.z + dz);
  const run = (seconds: number) => {
    for (let k = 0; k < seconds * 30; k++) game.step(1 / 30);
  };
  return { game, at, flock, run };
}

describe('Murmuration: flocks', () => {
  it('a flock is its drones: hits take drones off, and its guns hit as hard as the drones it has left', () => {
    const { game, flock } = setup();
    const e = flock();
    const h = game.world.req(e, Health);
    expect(flockDrones(UNIT_DEFS.flock, h.hp, h.max)).toBe(32);
    applyDamage(game.world, game.ctx, e, h.max / 4);
    expect(flockDrones(UNIT_DEFS.flock, h.hp, h.max)).toBe(24);
    expect(flockShare(game.world, e)).toBeCloseTo(0.75);
  });

  it('two thin flocks near each other join into one', () => {
    const { game, flock, run } = setup();
    const a = flock();
    const b = flock(6, 0);
    const max = game.world.req(a, Health).max;
    game.world.req(a, Health).hp = max * 0.4;
    game.world.req(b, Health).hp = max * 0.3;
    run(4);
    const alive = [a, b].filter((e) => game.world.isAlive(e));
    expect(alive).toEqual([a]);
    expect(game.world.req(a, Health).hp).toBeGreaterThanOrEqual(max * 0.69);
  });

  it('a thin flock with no one to join goes home to roost', () => {
    const { game, flock, run } = setup();
    const a = flock();
    game.world.req(a, Health).hp = game.world.req(a, Health).max * 0.25;
    run(0.5);
    expect(game.world.req(a, Ammo).rearming).toBe(true);
  });

  it('flocks circling a roost truck grow their drones back', () => {
    const { game, at, flock, run } = setup();
    spawnUnit(game.world, game.ctx, UNIT_DEFS.roostTruck, 0, at.x, at.z);
    const a = flock(2, 0);
    const h = game.world.req(a, Health);
    h.hp = h.max * 0.6;
    const before = h.hp;
    run(3);
    expect(h.hp).toBeGreaterThan(before);
  });

  it('under the Aurora, drones take one-hit shields that stop a hit whole', () => {
    const { game, at, flock, run } = setup();
    const aurora = spawnUnit(game.world, game.ctx, UNIT_DEFS.aurora, 0, at.x, at.z);
    const a = flock(3, 0);
    run(8);
    const f = game.world.req(a, Flock);
    expect(f.shields).toBeGreaterThan(0);
    const h = game.world.req(a, Health);
    const hp = h.hp;
    const shields = f.shields;
    applyDamage(game.world, game.ctx, a, 80);
    expect(h.hp).toBe(hp);
    expect(f.shields).toBe(shields - 1);
    // With no Aurora near, no more come.
    game.world.destroy(aurora);
    f.shields = 0;
    run(6);
    expect(f.shields).toBe(0);
    expect(game.world.req(a, Transform)).toBeTruthy();
  });
});
