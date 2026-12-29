import { describe, expect, it } from 'vitest';
import { Ai, Armed, Decks, Health, Parts, Transform } from '../src/game/components';
import { Game } from '../src/game/game';
import { defaultSettings } from '../src/game/settings';
import { spawnUnit } from '../src/game/spawn';
import { UNIT_DEFS } from '../src/game/units';
import { chooseDies, deckDoor, ironcladSystem } from '../src/game/ironclad';
import { applyDamage } from '../src/game/systems/projectiles';

const DT = 1 / 30;

function emptyGame(seed = 5): Game {
  const s = defaultSettings();
  s.factions[0].doctrine = 'ironclad';
  return new Game(seed, { settings: s, populate: false, autoSpawn: false });
}

/** Run the game and the deck system (which only runs with production on). */
function run(game: Game, seconds: number): void {
  const decks = ironcladSystem(game.ctx);
  for (let i = 0; i < seconds / DT; i++) {
    game.step(DT);
    decks.update(game.world, DT);
  }
}

/** A unit that stands still and never fires. */
function still(game: Game, id: keyof typeof UNIT_DEFS, faction: number, x: number, z: number): number {
  const e = spawnUnit(game.world, game.ctx, UNIT_DEFS[id], faction, x, z);
  game.world.remove(e, Ai);
  game.world.req(e, Armed).cooldown = Infinity;
  return e;
}

describe('Ironclad: the Sovereign\'s factory decks', () => {
  it('shares the dies out to match the enemy: most to the biggest need, a mixed answer to a mixed enemy', () => {
    expect(chooseDies({ armour: 10, air: 0, foot: 0 }, 3)).toEqual(['armour', 'armour', 'armour']);
    expect(chooseDies({ armour: 10, air: 1, foot: 4 }, 3)).toEqual(['armour', 'armour', 'foot']);
    expect(chooseDies({ armour: 3, air: 6, foot: 0 }, 2)).toEqual(['air', 'armour']);
  });

  it('each deck stamps out a unit beside the hull every so often', () => {
    const game = emptyGame();
    const base = game.field.baseSites[0];
    const sov = still(game, 'sovereign', 0, base.x, base.z);
    const made: string[] = [];
    game.events.on('stamped', (ev) => made.push(game.world.req(ev.unit as number, Armed) ? 'ok' : 'no'));
    run(game, UNIT_DEFS.sovereign.decks.every + 1);
    expect(made.length).toBe(3);
    expect(game.world.req(sov, Decks).look).toBe('ttt');
  });

  it('retools against aircraft: the crane swaps a deck\'s dies (lights out), then it stamps flak', () => {
    const game = emptyGame();
    const base = game.field.baseSites[0];
    const sov = still(game, 'sovereign', 0, base.x, base.z);
    for (let k = 0; k < 4; k++) still(game, 'scout', 1, base.x + 12 + k * 2, base.z);
    const units: string[] = [];
    game.events.on('stamped', (ev) => units.push(game.world.req(ev.unit as number, Transform) && (game.world.get(ev.unit as number, Armed)?.weapon.name ?? '')));
    run(game, 1);
    const look = game.world.req(sov, Decks).look;
    expect(look).toContain('~');
    run(game, UNIT_DEFS.sovereign.decks.retool + 1);
    expect(game.world.req(sov, Decks).look).toContain('f');
    run(game, UNIT_DEFS.sovereign.decks.every + 1);
    expect(units).toContain('Twin flak');
  });

  it('a hit takes health off the deck on the side it came from too; a deck that runs out is knocked out and builds nothing', () => {
    const game = emptyGame();
    const base = game.field.baseSites[0];
    const sov = still(game, 'sovereign', 0, base.x, base.z);
    const t = game.world.req(sov, Transform);
    const def = UNIT_DEFS.sovereign.decks;
    // Fire from out past the last deck's end of the hull.
    const aft = deckDoor(t, def, 2, 0);
    const from = { fromX: aft.x + (aft.x - t.x) * 3, fromZ: aft.z + (aft.z - t.z) * 3, x: aft.x, y: 1, z: aft.z, direct: true };
    for (let k = 0; k < 12; k++) applyDamage(game.world, game.ctx, sov, 60, { source: 'test', faction: 1 }, 0, from);
    const parts = game.world.req(sov, Parts);
    const hp = UNIT_DEFS.sovereign.parts[0].hp;
    expect(parts.hp[2]).toBe(0);
    expect(parts.hp[0]).toBe(hp);
    // Past that, hits from there wear down the next deck along.
    expect(parts.hp[1]).toBeLessThan(hp);
    run(game, 1);
    expect(game.world.req(sov, Decks).look[2]).toBe('x');
    expect(game.world.req(sov, Health).hp).toBeGreaterThan(0);
    let made = 0;
    game.events.on('stamped', () => made++);
    run(game, def.every + 1);
    expect(made).toBe(2);
  });
});

describe('Ironclad: deckhands', () => {
  it('weld up their own side\'s hurt machines, and leave the wounded soldiers alone', () => {
    const game = emptyGame();
    const base = game.field.baseSites[0];
    const hand = spawnUnit(game.world, game.ctx, UNIT_DEFS.deckhand, 0, base.x, base.z);
    game.world.remove(hand, Ai);
    const tank = still(game, 'stampedTank', 0, base.x + 1.8, base.z);
    const man = still(game, 'trooper', 0, base.x - 1.5, base.z);
    game.world.req(tank, Health).hp = 40;
    game.world.req(man, Health).hp = 10;
    run(game, 4);
    expect(game.world.req(tank, Health).hp).toBeGreaterThan(40);
    expect(game.world.req(man, Health).hp).toBe(10);
  });
});
