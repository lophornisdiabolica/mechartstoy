import { describe, expect, it } from 'vitest';
import { Ai, Armed, Health, Moods, Mover, Transform } from '../src/game/components';
import { Game } from '../src/game/game';
import { defaultSettings } from '../src/game/settings';
import { spawnUnit } from '../src/game/spawn';
import { UNIT_DEFS } from '../src/game/units';
import { sonicHit } from '../src/game/howl';
import { cowed, hum, humming } from '../src/game/moods';
import { MOVE_RULES } from '../src/world/moveClasses';

const DT = 1 / 30;

function run(game: Game, seconds: number): void {
  for (let i = 0; i < seconds / DT; i++) game.step(DT);
}

function emptyGame(seed = 11, water = 0.5): Game {
  const s = defaultSettings();
  s.factions[0].doctrine = 'howl';
  s.map.water = water;
  return new Game(seed, { settings: s, populate: false, autoSpawn: false });
}

/** A unit that stands still and never fires. */
function dummy(game: Game, id: keyof typeof UNIT_DEFS, faction: number, x: number, z: number): number {
  const e = spawnUnit(game.world, game.ctx, UNIT_DEFS[id], faction, x, z);
  game.world.remove(e, Ai);
  game.world.req(e, Armed).cooldown = Infinity;
  return e;
}

const SONIC = UNIT_DEFS.sonicCannon.weapon;
const by = { source: 'sonicCannon', faction: 0, weapon: SONIC.name };

describe('Howl: sound as a weapon', () => {
  it('a sonic hit shoves a tank away from the shooter, and a big unit less than a small one', () => {
    const game = emptyGame();
    const base = game.field.baseSites[0];
    const tank = dummy(game, 'tank', 1, base.x + 10, base.z);
    const titan = dummy(game, 'titan', 1, base.x + 10, base.z + 12);
    const before = { tank: game.world.req(tank, Transform).x, titan: game.world.req(titan, Transform).x };
    sonicHit(game.world, game.ctx, SONIC, by, base.x, base.z, base.x + 10, base.z, new Set([tank]));
    sonicHit(game.world, game.ctx, SONIC, by, base.x, base.z + 12, base.x + 10, base.z + 12, new Set([titan]));
    run(game, 1);
    const tankMoved = game.world.req(tank, Transform).x - before.tank;
    const titanMoved = game.world.req(titan, Transform).x - before.titan;
    expect(tankMoved).toBeGreaterThan(SONIC.shoves! * 0.5);
    expect(titanMoved).toBeGreaterThan(0);
    expect(titanMoved).toBeLessThan(tankMoved * 0.7);
  });

  it('a humming tank is thrown much further and hurt more, and the hit spends the hum', () => {
    const game = emptyGame();
    const base = game.field.baseSites[0];
    const plain = dummy(game, 'tank', 1, base.x + 10, base.z);
    const primed = dummy(game, 'tank', 1, base.x + 10, base.z + 12);
    hum(game.world, primed, 6);
    const x0 = { plain: game.world.req(plain, Transform).x, primed: game.world.req(primed, Transform).x };
    sonicHit(game.world, game.ctx, SONIC, by, base.x, base.z, base.x + 10, base.z, new Set([plain]));
    sonicHit(game.world, game.ctx, SONIC, by, base.x, base.z + 12, base.x + 10, base.z + 12, new Set([primed]));
    expect(humming(game.world, primed)).toBe(false);
    expect(game.world.req(primed, Health).hp).toBeLessThan(game.world.req(plain, Health).hp);
    run(game, 1.5);
    const plainMoved = game.world.req(plain, Transform).x - x0.plain;
    const primedMoved = game.world.req(primed, Transform).x - x0.primed;
    expect(primedMoved).toBeGreaterThan(plainMoved * 2);
  });

  it('a subwoofer note sets tanks and soldiers humming', () => {
    const game = emptyGame();
    const base = game.field.baseSites[0];
    const tank = dummy(game, 'tank', 1, base.x + 10, base.z);
    const sub = UNIT_DEFS.loudspeakerTruck.weapon;
    sonicHit(game.world, game.ctx, sub, { source: 'loudspeakerTruck', faction: 0, weapon: sub.name }, base.x, base.z, base.x + 10, base.z, new Set([tank]));
    expect(humming(game.world, tank)).toBe(true);
  });

  it('a tank shoved off the shore into deep water drowns', () => {
    // Find a tank's standing spot with deep water just past it along +x.
    let found: { x: number; z: number } | null = null;
    let game = emptyGame(3, 1);
    for (const seed of [3, 5, 7, 9, 11]) {
      game = emptyGame(seed, 1);
      const f = game.field;
      const grid = game.ctx.navs.for('tracked');
      const b = f.bounds;
      for (let x = b.minX + 10; x < b.maxX - 10 && !found; x += 1) {
        for (let z = b.minZ + 10; z < b.maxZ - 10 && !found; z += 1) {
          if (!grid.terrainAllowsAt(x, z) || f.deckAt(x, z) !== null) continue;
          const deep = (d: number) => f.seaLevel - f.heightAt(x + d, z) > MOVE_RULES.tracked.maxDepth + 0.5 && f.deckAt(x + d, z) === null;
          if (deep(1.2) && deep(2) && grid.terrainAllowsAt(x - 1, z)) found = { x, z };
        }
      }
      if (found) break;
    }
    expect(found).not.toBeNull();
    const tank = dummy(game, 'tank', 1, found!.x, found!.z);
    sonicHit(game.world, game.ctx, SONIC, by, found!.x - 8, found!.z, found!.x, found!.z, new Set([tank]));
    run(game, 1);
    expect(game.world.get(tank, Health)?.hp ?? 0).toBe(0);
  });

  it('loudspeakers intimidate infantry: down, still, firing slower, then calm for a while', () => {
    const game = emptyGame();
    const base = game.field.baseSites[0];
    const truck = spawnUnit(game.world, game.ctx, UNIT_DEFS.loudspeakerTruck, 0, base.x, base.z);
    game.world.remove(truck, Ai);
    const soldier = dummy(game, 'trooper', 1, base.x + 9, base.z);
    game.world.req(soldier, Health).hp = game.world.req(soldier, Health).max = 1e6;
    const tank = dummy(game, 'tank', 1, base.x + 6, base.z + 3);
    let atTank = 0;
    game.events.on('fired', (f) => f.entity === truck && game.world.req(truck, Armed).target === tank && atTank++);
    run(game, 3);
    expect(cowed(game.world, soldier)).toBe(true);
    expect(atTank).toBe(0);
    // Down where it is: told to walk, it doesn't.
    const mover = game.world.req(soldier, Mover);
    const x0 = game.world.req(soldier, Transform).x;
    mover.targetX = x0 + 5;
    mover.targetZ = game.world.req(soldier, Transform).z;
    run(game, 1);
    expect(Math.abs(game.world.req(soldier, Transform).x - x0)).toBeLessThan(0.05);
    // Once it's up, the truck can't cow it again straight away.
    const m = game.world.req(soldier, Moods);
    run(game, m.cowed - game.world.time + 0.2);
    expect(cowed(game.world, soldier)).toBe(false);
    run(game, 3);
    expect(cowed(game.world, soldier)).toBe(false);
  });
});
