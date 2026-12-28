import { describe, expect, it } from 'vitest';
import { Ai, Armed, Health, Parts, Transform } from '../src/game/components';
import { Game } from '../src/game/game';
import { partStanding } from '../src/game/parts';
import { defaultSettings } from '../src/game/settings';
import { spawnUnit } from '../src/game/spawn';
import { applyDamage } from '../src/game/systems/projectiles';
import { UNIT_DEFS, UnitDef } from '../src/game/units';

function emptyGame(seed = 11): Game {
  return new Game(seed, { settings: defaultSettings(), populate: false, autoSpawn: false });
}

function hold(game: Game, def: UnitDef): number {
  const base = game.field.baseSites[0];
  const e = spawnUnit(game.world, game.ctx, def, 0, base.x, base.z);
  game.world.remove(e, Ai);
  game.world.req(e, Armed).cooldown = Infinity;
  return e;
}

describe('Breakable unit parts', () => {
  it('a placed hit lands on the part nearest the shooter, on top of the hull', () => {
    const game = emptyGame();
    // Two decks, fore and aft, inside the hull (no soak).
    const def: UnitDef = { ...UNIT_DEFS.tank, hp: 1000, armor: 2, parts: [{ at: [2, 0], hp: 50 }, { at: [-2, 0], hp: 50 }] };
    const e = hold(game, def);
    const h = game.world.req(e, Health);
    const tr = game.world.req(e, Transform);
    tr.heading = 0;
    // From far off the nose (+x): the fore deck takes what got through the armour.
    applyDamage(game.world, game.ctx, e, 12, null, 0, { fromX: tr.x + 30, fromZ: tr.z, x: tr.x, y: tr.y + 1, z: tr.z, direct: false });
    expect(h.hp).toBe(1000 - 10);
    expect(game.world.req(e, Parts).hp).toEqual([40, 50]);
    // Hits with no place hurt the hull only.
    applyDamage(game.world, game.ctx, e, 12, null);
    expect(game.world.req(e, Parts).hp).toEqual([40, 50]);
    // Knocked out, the next hit from the front goes to the other deck.
    let broke = -1;
    game.events.on('partBroke', (ev) => (broke = ev.part));
    applyDamage(game.world, game.ctx, e, 100, null, 0, { fromX: tr.x + 30, fromZ: tr.z, x: tr.x, y: tr.y + 1, z: tr.z, direct: false });
    expect(broke).toBe(0);
    expect(partStanding(game.world, e, 0)).toBe(false);
    applyDamage(game.world, game.ctx, e, 12, null, 0, { fromX: tr.x + 30, fromZ: tr.z, x: tr.x, y: tr.y + 1, z: tr.z, direct: false });
    expect(game.world.req(e, Parts).hp).toEqual([0, 40]);
  });

  it('wearing parts break one per share of the hull lost, in wearOrder, and never mend without `mends`', () => {
    const game = emptyGame();
    const def: UnitDef = { ...UNIT_DEFS.tank, hp: 600, armor: 0, parts: [{ wears: true }, { wears: true }, { wears: true }] };
    const e = hold(game, def);
    const parts = game.world.req(e, Parts);
    parts.wearOrder = [2, 0, 1];
    applyDamage(game.world, game.ctx, e, 150, null);
    expect(game.world.req(e, Parts).hp).toEqual([1, 1, 1]);
    applyDamage(game.world, game.ctx, e, 100, null);
    expect(game.world.req(e, Parts).hp).toEqual([1, 1, 0]);
    applyDamage(game.world, game.ctx, e, 200, null);
    expect(game.world.req(e, Parts).hp).toEqual([0, 1, 0]);
    const h = game.world.req(e, Health);
    h.hp = h.max;
    for (let i = 0; i < 30 * 20; i++) game.step(1 / 30);
    expect(game.world.req(e, Parts).hp).toEqual([0, 1, 0]);
  });

  it('units whose parts never break get no Parts component', () => {
    const game = emptyGame();
    const e = hold(game, UNIT_DEFS.legionary);
    expect(game.world.has(e, Parts)).toBe(false);
  });
});
