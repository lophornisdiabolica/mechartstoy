import { describe, expect, it } from 'vitest';
import { Ai, Armed, Diver, Health, Pump, Transform } from '../src/game/components';
import { Game } from '../src/game/game';
import { defaultSettings } from '../src/game/settings';
import { spawnUnit } from '../src/game/spawn';
import { UNIT_DEFS } from '../src/game/units';
import { submerged } from '../src/game/throne';

/* The Tidal Throne: deep walkers under the water, tide engines flooding hollows (see throne.ts). */

const DT = 1 / 30;

function run(game: Game, seconds: number): void {
  for (let i = 0; i < seconds / DT; i++) game.step(DT);
}

function emptyGame(seed = 11, water = 0.5): Game {
  const s = defaultSettings();
  s.map.water = water;
  s.factions[0].doctrine = 'throne';
  return new Game(seed, { settings: s, populate: false, autoSpawn: false });
}

/** A spot on the map, away from the bases, that `ok` likes; scanned in a fixed order. */
function find(game: Game, ok: (x: number, z: number) => boolean): { x: number; z: number } {
  const f = game.field;
  const b = f.bounds;
  for (let x = b.minX + 8; x < b.maxX - 8; x += 1) {
    for (let z = b.minZ + 8; z < b.maxZ - 8; z += 1) {
      if (f.baseSites.some((s) => Math.hypot(s.x - x, s.z - z) < 24)) continue;
      if (ok(x, z)) return { x, z };
    }
  }
  throw new Error('no such spot');
}

describe('Tidal Throne', () => {
  it('a deep walker in deep water is under: nobody aims at it, nothing hurts it, and it holds fire', () => {
    const game = emptyGame(11, 1);
    const f = game.field;
    const deep = find(game, (x, z) => f.deckAt(x, z) === null && [0, 1.5, -1.5].every((d) => f.seaLevel - f.heightAt(x + d, z) > 0.75 && f.seaLevel - f.heightAt(x, z + d) > 0.75));
    const walker = spawnUnit(game.world, game.ctx, UNIT_DEFS.deepWalker, 0, deep.x, deep.z);
    game.world.remove(walker, Ai);
    const tank = spawnUnit(game.world, game.ctx, UNIT_DEFS.skimmer, 1, deep.x + 6, deep.z);
    game.world.remove(tank, Ai);
    run(game, 3);
    expect(game.world.req(walker, Diver).under).toBe(true);
    expect(submerged(game.world, walker)).toBe(true);
    // Its feet are on the bottom, under the surface.
    expect(game.world.req(walker, Transform).y).toBeLessThan(f.seaLevel - 0.5);
    expect(game.world.req(tank, Armed).target).not.toBe(walker);
    expect(game.world.req(walker, Health).hp).toBe(UNIT_DEFS.deepWalker.hp);
    expect(game.world.req(tank, Health).hp).toBe(UNIT_DEFS.skimmer.hp);
  });

  it('a tide engine floods a hollow full of enemies: a warning, then a pond, which drains again', () => {
    const game = emptyGame();
    const f = game.field;
    const low = find(game, (x, z) => !f.isWater(x, z) && f.heightAt(x, z) < f.seaLevel + 1.5 && f.slopeAt(x, z) < 0.3 && !f.nearBridge(x, z, 7));
    const engine = spawnUnit(game.world, game.ctx, UNIT_DEFS.tideEngine, 0, low.x - 9, low.z);
    game.world.remove(engine, Ai);
    game.world.req(engine, Armed).cooldown = Infinity;
    const enemies = [0, 1, 2, 3].map((k) => {
      const e = spawnUnit(game.world, game.ctx, UNIT_DEFS.trooper, 1, low.x + (k % 2) - 0.5, low.z + (k < 2 ? -0.5 : 0.5));
      game.world.req(e, Armed).cooldown = Infinity;
      return e;
    });
    const before = f.heightAt(low.x, low.z);
    let warned = 0;
    let flooded = 0;
    game.events.on('pumping', () => warned++);
    game.events.on('flooded', () => flooded++);
    run(game, 2);
    expect(warned).toBe(1);
    expect(game.ctx.ponds.length).toBe(1);
    const pond = game.ctx.ponds[0];
    // The soldiers get out of the hollow before it fills.
    run(game, UNIT_DEFS.tideEngine.pumps!.warn + 3);
    expect(flooded).toBe(1);
    expect(f.isWater(pond.x, pond.z)).toBe(true);
    const alive = enemies.filter((e) => game.world.isAlive(e) && game.world.req(e, Health).hp > 0);
    expect(alive.length).toBeGreaterThan(0);
    for (const e of alive) {
      const t = game.world.req(e, Transform);
      expect(f.isWater(t.x, t.z)).toBe(false);
    }
    // One pond is enough for this test.
    game.world.req(engine, Pump).readyAt = Infinity;
    // It drains after a while, back to the ground it was.
    run(game, UNIT_DEFS.tideEngine.pumps!.lasts + 4);
    expect(game.ctx.ponds.length).toBe(0);
    expect(f.heightAt(low.x, low.z)).toBeCloseTo(before, 5);
  });
});
