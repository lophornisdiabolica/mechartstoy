import { describe, expect, it } from 'vitest';
import { Ai, Armed, Health, makeTransform, Projectile, Renderable, Transform } from '../src/game/components';
import { Game } from '../src/game/game';
import { canGlance, glanceChance } from '../src/game/glacis';
import { defaultSettings } from '../src/game/settings';
import { spawnUnit } from '../src/game/spawn';
import { UNIT_DEFS } from '../src/game/units';

const DT = 1 / 30;

function emptyGame(seed = 5): Game {
  const s = defaultSettings();
  s.factions[0].doctrine = 'glacis';
  return new Game(seed, { settings: s, populate: false, autoSpawn: false });
}

/** A unit that stands where it is (no AI), facing `heading`, so only its guns act. */
function still(game: Game, id: keyof typeof UNIT_DEFS, faction: number, x: number, z: number, heading = 0): number {
  const e = spawnUnit(game.world, game.ctx, UNIT_DEFS[id], faction, x, z);
  game.world.remove(e, Ai);
  game.world.req(e, Transform).heading = heading;
  return e;
}

/** Glances off `target` while `shooter` fires at it for `seconds`. */
function glancesIn(game: Game, seconds: number): number {
  let n = 0;
  game.ctx.events.on('glanced', () => n++);
  for (let i = 0; i < seconds / DT; i++) game.step(DT);
  return n;
}

describe('Glacis: shots glance off sloped fronts', () => {
  it('glances most head-on, hardly at all square onto a face, never from the side, and less for heavy shots', () => {
    const g = UNIT_DEFS.wedgeTank.glacis;
    const head = glanceChance(g, 0, 5);
    expect(head).toBeGreaterThan(0.4);
    expect(glanceChance(g, 0.97, 5)).toBe(0);
    expect(glanceChance(g, 0.5, 5)).toBeLessThan(head);
    expect(glanceChance(g, 1.5, 5)).toBe(0);
    expect(glanceChance(g, -Math.PI, 5)).toBe(0);
    expect(glanceChance(g, 0, 70)).toBeLessThan(head / 2);
  });

  it('only solid direct-fire rounds glance', () => {
    expect(canGlance(UNIT_DEFS.tank.weapon)).toBe(true);
    expect(canGlance(UNIT_DEFS.mgTruck.weapon)).toBe(true);
    expect(canGlance(UNIT_DEFS.howitzer.weapon)).toBe(false);
  });

  it('a machine gun firing at a wedge front sees many of its rounds glance; at its back, none', () => {
    const front = emptyGame();
    still(front, 'wedgeTank', 0, 0, 0, 0); // faces +x, at the gun
    still(front, 'mgTruck', 1, 9, 0, Math.PI);
    const ahead = glancesIn(front, 12);

    const back = emptyGame();
    // Faces away from the gun, unarmed so it doesn't turn to face it (see noseToward).
    back.world.remove(still(back, 'wedgeTank', 0, 0, 0, Math.PI), Armed);
    still(back, 'mgTruck', 1, 9, 0, Math.PI);
    const behind = glancesIn(back, 12);

    expect(ahead).toBeGreaterThan(5);
    expect(behind).toBe(0);
  });

  it("a glanced shot flies on and can hit the shooter's own side", () => {
    const game = emptyGame();
    const ally = still(game, 'tank', 1, 6, 0);
    const hp = game.world.req(ally, Health).hp;
    // A stray round from side 1, heading straight into side 1's own tank.
    const p = game.world.create();
    game.world.add(p, Transform, makeTransform(0, 1, 0, 0));
    game.world.add(p, Renderable, { model: 'projectile:shell', scale: 1 });
    game.world.add(p, Projectile, { kind: 'shell', weapon: UNIT_DEFS.tank.weapon, faction: 1, source: 'tank', target: ally, sx: 0, sy: 1, sz: 0, ex: 6, ey: 1, ez: 0, arcHeight: 0, elapsed: 0, duration: 0.1, stray: true, bounces: 1 });
    for (let i = 0; i < 6; i++) game.step(DT);
    expect(game.world.req(ally, Health).hp).toBeLessThan(hp);
  });

  it('a wedge tank stopped to fire keeps its nose to its target', () => {
    const game = emptyGame();
    const e = spawnUnit(game.world, game.ctx, UNIT_DEFS.wedgeTank, 0, 0, 0);
    game.world.req(e, Transform).heading = Math.PI / 2;
    still(game, 'tank', 1, 12, 0, Math.PI);
    for (let i = 0; i < 4 / DT; i++) game.step(DT);
    const h = game.world.req(e, Transform).heading;
    expect(Math.abs(Math.atan2(Math.sin(h), Math.cos(h)))).toBeLessThan(0.3);
  });
});
