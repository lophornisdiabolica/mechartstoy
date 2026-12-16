import { describe, expect, it } from 'vitest';
import { Ai, Ammo, Armed, Building, Carrier, Faction, Health, Transform, Unit } from '../src/game/components';
import { steeringArm } from '../src/game/arsenal';
import { Game } from '../src/game/game';
import { defaultSettings } from '../src/game/settings';
import { spawnUnit } from '../src/game/spawn';
import { UNIT_DEFS } from '../src/game/units';

const DT = 1 / 30;

function run(game: Game, seconds: number): void {
  for (let i = 0; i < seconds / DT; i++) game.step(DT);
}

function emptyGame(seed = 11): Game {
  return new Game(seed, { populate: false, autoSpawn: false });
}

/** Distance between two entities on the ground. */
function apart(game: Game, a: number, b: number): number {
  const ta = game.world.req(a, Transform);
  const tb = game.world.req(b, Transform);
  return Math.hypot(ta.x - tb.x, ta.z - tb.z);
}

/** A target that stands still and never fires back. */
function dummy(game: Game, id: keyof typeof UNIT_DEFS, x: number, z: number): number {
  const e = spawnUnit(game.world, game.ctx, UNIT_DEFS[id], 1, x, z);
  game.world.remove(e, Ai);
  game.world.req(e, Armed).cooldown = Infinity;
  return e;
}

describe('Armsmaster: power suits', () => {
  it('walks into infantry to use the halberd, and holds off vehicles to shoot', () => {
    const game = emptyGame();
    const base = game.field.baseSites[0];
    const suit = spawnUnit(game.world, game.ctx, UNIT_DEFS.powerSuit, 0, base.x, base.z);
    const soldier = dummy(game, 'trooper', base.x + 8, base.z);
    // Tough enough to outlast the rifle on the way in.
    game.world.req(soldier, Health).hp = game.world.req(soldier, Health).max = 2000;
    let blows = 0;
    game.events.on('struck', (s) => s.entity === suit && blows++);
    run(game, 1);
    expect(steeringArm(game.world, suit)?.weapon.name).toBe('Halberd');
    run(game, 6);
    expect(blows).toBeGreaterThan(0);
    expect(apart(game, suit, soldier)).toBeLessThan(2);

    const game2 = emptyGame();
    const suit2 = spawnUnit(game2.world, game2.ctx, UNIT_DEFS.powerSuit, 0, base.x, base.z);
    const tank = dummy(game2, 'tank', base.x + 9, base.z);
    run(game2, 6);
    expect(steeringArm(game2.world, suit2)?.weapon.name).toBe('Assault rifle');
    expect(apart(game2, suit2, tank)).toBeGreaterThan(6);
  });

  it('a dropship drops its squad at the fight, then flies home to load the next', () => {
    // Carriers run with the production systems (autoSpawn), on an empty map.
    const game = new Game(11, { populate: false });
    const base = game.field.baseSites[0];
    const ship = spawnUnit(game.world, game.ctx, UNIT_DEFS.dropship, 0, base.x, base.z);
    const tank = dummy(game, 'tank', base.x + 12, base.z);
    game.world.req(tank, Health).hp = game.world.req(tank, Health).max = 1e6;
    let dropped = 0;
    game.events.on('squadDropped', (d) => d.carrier === ship && (dropped += d.count));
    run(game, 4);
    expect(dropped).toBe(3);
    expect(game.world.req(ship, Carrier).loaded).toBe(false);
    expect(game.world.req(ship, Ammo).rearming).toBe(true);
    const suits = [...game.world.query(Unit, Faction)].filter((e) => game.world.req(e, Unit).def.id === 'powerSuit');
    expect(suits.length).toBe(3);
    // With the enemy still near its base it doesn't bother taking another squad: it fights with its gun.
    run(game, 40);
    expect(dropped).toBe(3);
    expect(game.world.req(ship, Carrier).loaded).toBe(false);
    // Fight over: home, set down, loaded again.
    for (const e of [...game.world.query(Unit, Faction)]) if (game.world.req(e, Faction).id !== 0) game.world.destroy(e);
    run(game, 40);
    expect(game.world.req(ship, Carrier).loaded || dropped > 3).toBe(true);
  });

  it('builds an armoury in its base', () => {
    const s = defaultSettings();
    s.factions[0].doctrine = 'armsmaster';
    const game = new Game(4, { settings: s });
    run(game, 15);
    const hall = [...game.world.query(Building, Faction)].find((b) => game.world.req(b, Faction).id === 0 && game.world.req(b, Building).def.id === 'armoury');
    expect(hall).toBeDefined();
  }, 30000);
});
