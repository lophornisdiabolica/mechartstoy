import { describe, expect, it } from 'vitest';
import { Ai, Armed, Health, Inspired, Projectile } from '../src/game/components';
import { Game } from '../src/game/game';
import { defaultSettings } from '../src/game/settings';
import { spawnUnit } from '../src/game/spawn';
import { AuraDef, UNIT_DEFS, UnitDef } from '../src/game/units';
import { elementOf, inspiredDamage, inspiredGuard, inspiredPace, inspiredRange } from '../src/game/auras';
import { applyDamage } from '../src/game/systems/projectiles';
import { effectiveRange } from '../src/game/systems/targeting';

const DT = 1 / 30;

function run(game: Game, seconds: number): void {
  for (let i = 0; i < seconds / DT; i++) game.step(DT);
}

function emptyGame(seed = 11): Game {
  const s = defaultSettings();
  return new Game(seed, { settings: s, populate: false, autoSpawn: false });
}

/** A unit that stands still and never fires. */
function still(game: Game, def: UnitDef, faction: number, x: number, z: number): number {
  const e = spawnUnit(game.world, game.ctx, def, faction, x, z);
  game.world.remove(e, Ai);
  game.world.req(e, Armed).cooldown = Infinity;
  return e;
}

/** A tank that carries an aura. */
function leader(aura: AuraDef): UnitDef {
  return { ...(UNIT_DEFS.tank as UnitDef), aura };
}

const TANK = UNIT_DEFS.tank as UnitDef;

describe('Auras: units that lead the allies round them', () => {
  it('leads allies within its radius, itself included, and not foes or those far off', () => {
    const game = emptyGame();
    const base = game.field.baseSites[0];
    const lead = still(game, leader({ radius: 8, damage: 1.3, range: 1.1, pace: 1.2, guard: 0.8, color: 0xff0000 }), 0, base.x, base.z);
    const near = still(game, TANK, 0, base.x + 5, base.z);
    const far = still(game, TANK, 0, base.x + 14, base.z);
    const foe = still(game, TANK, 1, base.x - 5, base.z);
    run(game, 1.2);
    const w = game.world;
    for (const e of [lead, near]) {
      expect(inspiredDamage(w, e)).toBe(1.3);
      expect(inspiredRange(w, e)).toBe(1.1);
      expect(inspiredPace(w, e)).toBe(1.2);
      expect(inspiredGuard(w, e)).toBe(0.8);
      expect(w.req(e, Inspired).color).toBe(0xff0000);
    }
    expect(w.has(far, Inspired)).toBe(false);
    expect(w.has(foe, Inspired)).toBe(false);
    // What it does: further reach, and a hit takes off less.
    const armed = w.req(near, Armed);
    const unled = effectiveRange(w, near, armed, foe);
    w.remove(near, Inspired);
    expect(unled).toBeCloseTo(effectiveRange(w, near, armed, foe) * 1.1, 5);
    run(game, 0.6);
    const before = { near: w.req(near, Health).hp, far: w.req(far, Health).hp };
    applyDamage(w, game.ctx, near, 50, { source: 'test', faction: 1 });
    applyDamage(w, game.ctx, far, 50, { source: 'test', faction: 1 });
    expect(before.near - w.req(near, Health).hp).toBeLessThan(before.far - w.req(far, Health).hp);
  });

  it("doesn't stack: a unit in two auras takes the best of each, and the nearest one's colour", () => {
    const game = emptyGame();
    const base = game.field.baseSites[0];
    still(game, leader({ radius: 10, damage: 1.2, guard: 0.9, color: 0x00ff00 }), 0, base.x, base.z);
    still(game, leader({ radius: 10, damage: 1.1, range: 1.15, color: 0x0000ff }), 0, base.x + 8, base.z);
    const both = still(game, TANK, 0, base.x + 6, base.z);
    run(game, 1.2);
    const w = game.world;
    expect(inspiredDamage(w, both)).toBe(1.2);
    expect(inspiredRange(w, both)).toBe(1.15);
    expect(inspiredGuard(w, both)).toBe(0.9);
    expect(w.req(both, Inspired).color).toBe(0x0000ff);
  });

  it('auras tagged to stack multiply onto the rest, once per kind of leader', () => {
    const game = emptyGame();
    const base = game.field.baseSites[0];
    const kind = (id: string, aura: AuraDef): UnitDef => ({ ...leader(aura), id });
    still(game, leader({ radius: 10, damage: 1.2, color: 0x00ff00 }), 0, base.x, base.z);
    still(game, kind('a', { radius: 10, damage: 1.1, guard: 0.9, stacks: true, color: 0x0000ff }), 0, base.x + 8, base.z);
    still(game, kind('a', { radius: 10, damage: 1.1, guard: 0.9, stacks: true, color: 0x0000ff }), 0, base.x + 9, base.z + 2);
    still(game, kind('b', { radius: 10, guard: 0.8, stacks: true, color: 0xff00ff }), 0, base.x + 4, base.z + 3);
    const all = still(game, TANK, 0, base.x + 6, base.z);
    run(game, 1.2);
    const w = game.world;
    expect(inspiredDamage(w, all)).toBeCloseTo(1.2 * 1.1, 9);
    expect(inspiredGuard(w, all)).toBeCloseTo(0.9 * 0.8, 9);
  });

  it('a shot fired under an aura carries the boost', () => {
    const game = emptyGame();
    const base = game.field.baseSites[0];
    const lead = spawnUnit(game.world, game.ctx, leader({ radius: 8, damage: 1.5, color: 0xffffff }), 0, base.x, base.z);
    game.world.remove(lead, Ai);
    still(game, TANK, 1, base.x + 10, base.z);
    const boosts: number[] = [];
    for (let i = 0; i < 300 && boosts.length === 0; i++) {
      game.step(DT);
      for (const p of game.world.query(Projectile)) boosts.push(game.world.req(p, Projectile).boost ?? 1);
    }
    expect(boosts[0]).toBe(1.5);
  });

  it("an element aura leads only units of its element; 'any' leads every unit with one", () => {
    const el = (id: keyof typeof UNIT_DEFS) => elementOf(UNIT_DEFS[id] as UnitDef);
    expect(el('flameTrooper')).toBe('fire');
    expect(el('shardTank')).toBe('frost');
    expect(el('strangler')).toBe('vine');
    expect(el('arcTank')).toBe('storm');
    expect(el('tank')).toBe(null);
    const game = emptyGame();
    const base = game.field.baseSites[0];
    still(game, leader({ radius: 8, pace: 1.2, element: 'fire', color: 0xff6000 }), 0, base.x, base.z);
    const fire = still(game, UNIT_DEFS.flameTrooper as UnitDef, 0, base.x + 3, base.z);
    const frost = still(game, UNIT_DEFS.shardTank as UnitDef, 0, base.x, base.z + 4);
    still(game, leader({ radius: 8, pace: 1.1, element: 'any', color: 0x8080ff }), 0, base.x + 30, base.z);
    const vine = still(game, UNIT_DEFS.strangler as UnitDef, 0, base.x + 33, base.z);
    const plain = still(game, TANK, 0, base.x + 30, base.z + 4);
    run(game, 1.2);
    const w = game.world;
    expect(inspiredPace(w, fire)).toBe(1.2);
    expect(w.has(frost, Inspired)).toBe(false);
    expect(inspiredPace(w, vine)).toBe(1.1);
    expect(w.has(plain, Inspired)).toBe(false);
  });

  it('the lead ends when the leader dies', () => {
    const game = emptyGame();
    const base = game.field.baseSites[0];
    const lead = still(game, leader({ radius: 8, damage: 1.2, color: 0xffffff }), 0, base.x, base.z);
    const tank = still(game, TANK, 0, base.x + 4, base.z);
    run(game, 1.2);
    expect(game.world.has(tank, Inspired)).toBe(true);
    game.world.destroy(lead);
    run(game, 1.2);
    expect(game.world.has(tank, Inspired)).toBe(false);
  });
});
