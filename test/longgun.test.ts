import { describe, expect, it } from 'vitest';
import { Ai, Armed, Health, Magazine, Mover, Transform, Unit } from '../src/game/components';
import { Game } from '../src/game/game';
import { defaultSettings } from '../src/game/settings';
import { spawnUnit } from '../src/game/spawn';
import { UNIT_DEFS, WeaponDef } from '../src/game/units';
import { volleyFor } from '../src/game/systems/targeting';
import { doctrineUnits, DOCTRINES } from '../src/game/doctrines';

const DT = 1 / 30;

function run(game: Game, seconds: number): void {
  for (let i = 0; i < seconds / DT; i++) game.step(DT);
}

/** An empty map with side 0 playing the Long Gun. */
function emptyGame(seed = 11, autoSpawn = false): Game {
  const s = defaultSettings();
  s.factions[0].doctrine = 'longgun';
  return new Game(seed, { settings: s, populate: false, autoSpawn });
}

/** A unit that stands still and never fires back. */
function dummy(game: Game, id: keyof typeof UNIT_DEFS, faction: number, x: number, z: number): number {
  const e = spawnUnit(game.world, game.ctx, UNIT_DEFS[id], faction, x, z);
  game.world.remove(e, Ai);
  game.world.req(e, Armed).cooldown = Infinity;
  game.world.req(e, Health).hp = game.world.req(e, Health).max = 1e6;
  return e;
}

describe('The Long Gun', () => {
  it('crawls out to a spot behind its base, sets down there, and answers to nobody', () => {
    const game = emptyGame();
    const base = game.field.baseSites[0];
    const gun = spawnUnit(game.world, game.ctx, UNIT_DEFS.longGun, 0, base.x, base.z);
    run(game, 50);
    expect(game.world.has(gun, Ai)).toBe(false);
    expect(game.world.req(gun, Mover).speed).toBe(0);
    const t = game.world.req(gun, Transform);
    // Further from the middle of the map than the base is.
    expect(Math.hypot(t.x, t.z)).toBeGreaterThan(Math.hypot(base.x, base.z));
    const at = { x: t.x, z: t.z };
    // Shoved by a passing tank, it stays where it is.
    spawnUnit(game.world, game.ctx, UNIT_DEFS.tank, 0, at.x + 0.5, at.z);
    run(game, 3);
    expect(game.world.req(gun, Transform).x).toBeCloseTo(at.x, 5);
    expect(game.world.req(gun, Transform).z).toBeCloseTo(at.z, 5);
  });

  it('fires far past its own sight only at what a spotter sees', () => {
    const game = emptyGame();
    const base = game.field.baseSites[0];
    const gun = dummy(game, 'longGun', 0, base.x, base.z);
    game.world.req(gun, Armed).cooldown = 0;
    const dx = -Math.sign(base.x) || 1;
    const tank = dummy(game, 'tank', 1, base.x + dx * 45, base.z);
    run(game, 2);
    expect(game.world.req(gun, Armed).target).toBe(null);
    dummy(game, 'observerWalker', 0, base.x + dx * 32, base.z);
    run(game, 3);
    expect(game.world.req(gun, Armed).target).toBe(tank);
  });

  it('picks its shell by its target: airburst at soldiers, armour-piercing at tanks, flak at aircraft', () => {
    const game = emptyGame();
    const w = UNIT_DEFS.longGun.weapon as WeaponDef;
    const trooper = dummy(game, 'trooper', 1, 0, 0);
    const tank = dummy(game, 'tank', 1, 4, 0);
    const copter = dummy(game, 'scout', 1, 8, 0);
    expect(volleyFor(game.world, w, trooper).tracer).toBe('shellRed');
    expect(volleyFor(game.world, w, tank).tracer).toBe('shellWhite');
    expect(volleyFor(game.world, w, copter).tracer).toBe('shellGreen');
    // A weapon without shells fires its own round.
    expect(volleyFor(game.world, UNIT_DEFS.tank.weapon as WeaponDef, tank)).toBe(UNIT_DEFS.tank.weapon);
  });

  it("its howitzers carry Quartermaster's ammunition, and nobody else's do", () => {
    const game = emptyGame();
    const ours = spawnUnit(game.world, game.ctx, game.ctx.units.howitzer, 0, 0, 0);
    const theirs = spawnUnit(game.world, game.ctx, game.ctx.units.howitzer, 1, 4, 0);
    expect(game.world.req(ours, Unit).def.magazine).toBeDefined();
    expect(game.world.has(ours, Magazine)).toBe(true);
    expect(game.world.has(theirs, Magazine)).toBe(false);
  });

  it('lists the little brothers from the rail yard, not the Railhead artillery trains', () => {
    const units = doctrineUnits(DOCTRINES.longgun);
    expect(units).toContain('littleBrother');
    expect(units).toContain('longGun');
    expect(units).not.toContain('artilleryTrain');
  });
});
