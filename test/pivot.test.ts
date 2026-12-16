import { describe, expect, it } from 'vitest';
import { Ai, Armed, Building, Faction, Health, Morph, Mover, Transform, Unit } from '../src/game/components';
import { Game } from '../src/game/game';
import { defaultSettings } from '../src/game/settings';
import { spawnUnit } from '../src/game/spawn';
import { UNIT_DEFS } from '../src/game/units';

const DT = 1 / 30;

function run(game: Game, seconds: number): void {
  for (let i = 0; i < seconds / DT; i++) game.step(DT);
}

/** An empty map with side 0 playing Pivot. */
function emptyGame(seed = 11): Game {
  const s = defaultSettings();
  s.factions[0].doctrine = 'pivot';
  return new Game(seed, { settings: s, populate: false, autoSpawn: false });
}

/** A unit that stands still and never fires back. */
function dummy(game: Game, id: keyof typeof UNIT_DEFS, faction: number, x: number, z: number): number {
  const e = spawnUnit(game.world, game.ctx, UNIT_DEFS[id], faction, x, z);
  game.world.remove(e, Ai);
  game.world.req(e, Armed).cooldown = Infinity;
  game.world.req(e, Health).hp = game.world.req(e, Health).max = 1e6;
  return e;
}

const idOf = (game: Game, e: number) => game.world.req(e, Unit).def.id;

describe('Pivot: units that change shape', () => {
  it('a siege tank plants for an enemy at siege range, holding still and quiet while it switches, and keeps its health', () => {
    const game = emptyGame();
    const base = game.field.baseSites[0];
    const tank = spawnUnit(game.world, game.ctx, UNIT_DEFS.siegeTank, 0, base.x, base.z);
    game.world.remove(tank, Ai);
    game.world.req(tank, Health).hp = 150;
    dummy(game, 'tank', 1, base.x + 20, base.z);
    let shots = 0;
    game.events.on('fired', (f) => f.entity === tank && shots++);
    run(game, 1);
    expect(game.world.req(tank, Morph).to).toBe('siegeTankPlanted');
    run(game, 1.5);
    expect(shots).toBe(0);
    expect(game.world.req(tank, Morph).pose).toBeGreaterThan(0.3);
    run(game, 2);
    expect(idOf(game, tank)).toBe('siegeTankPlanted');
    expect(game.world.req(tank, Health).hp).toBe(150);
    expect(game.world.req(tank, Health).armor).toBe(UNIT_DEFS.siegeTankPlanted.armor);
    expect(game.world.req(tank, Armed).weapon.range).toBe(UNIT_DEFS.siegeTankPlanted.weapon.range);
    // A scout copter spots for it past its crew's sight.
    spawnUnit(game.world, game.ctx, UNIT_DEFS.scout, 0, base.x + 12, base.z);
    run(game, 5);
    expect(shots).toBeGreaterThan(0);
  });

  it('packs up when the enemy gets right up to it', () => {
    const game = emptyGame();
    const base = game.field.baseSites[0];
    const tank = spawnUnit(game.world, game.ctx, UNIT_DEFS.siegeTank, 0, base.x, base.z);
    game.world.remove(tank, Ai);
    const foe = dummy(game, 'tank', 1, base.x + 20, base.z);
    run(game, 4);
    expect(idOf(game, tank)).toBe('siegeTankPlanted');
    const ft = game.world.req(foe, Transform);
    ft.x = base.x + 4;
    run(game, 12);
    expect(idOf(game, tank)).toBe('siegeTank');
  });

  it('a walker-jet folds into a jet to go far, and lands when the enemy is close below', () => {
    const game = emptyGame();
    const base = game.field.baseSites[0];
    const jet = spawnUnit(game.world, game.ctx, UNIT_DEFS.walkerJet, 0, base.x, base.z);
    game.world.remove(jet, Ai);
    const mover = game.world.req(jet, Mover);
    run(game, 7);
    mover.targetX = base.x + 60;
    mover.targetZ = base.z;
    run(game, 3);
    expect(idOf(game, jet)).toBe('walkerJetFlying');
    run(game, 1);
    const t = game.world.req(jet, Transform);
    dummy(game, 'tank', 1, t.x + 6, t.z);
    run(game, 10);
    expect(idOf(game, jet)).toBe('walkerJet');
    expect(game.world.req(jet, Transform).y - game.field.surfaceAt(t.x, t.z)).toBeLessThan(0.5);
  });

  it('builds a fold works in its base', () => {
    const s = defaultSettings();
    s.factions[0].doctrine = 'pivot';
    const game = new Game(4, { settings: s });
    run(game, 15);
    const works = [...game.world.query(Building, Faction)].find((b) => game.world.req(b, Faction).id === 0 && game.world.req(b, Building).def.id === 'foldWorks');
    expect(works).toBeDefined();
  }, 30000);
});
