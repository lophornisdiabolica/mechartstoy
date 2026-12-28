import { describe, expect, it } from 'vitest';
import { Ai, Armed, Inspired } from '../src/game/components';
import { Game } from '../src/game/game';
import { defaultSettings } from '../src/game/settings';
import { spawnUnit } from '../src/game/spawn';
import { UNIT_DEFS, UnitDef, vaneShells } from '../src/game/units';
import { elementOf } from '../src/game/auras';
import { teamFor } from '../src/game/maelstrom';
import { squadLineUp } from '../src/game/systems/production';

const DT = 1 / 30;

function run(game: Game, seconds: number): void {
  for (let i = 0; i < seconds / DT; i++) game.step(DT);
}

function emptyGame(seed = 11): Game {
  const s = defaultSettings();
  s.factions[0].doctrine = 'maelstrom';
  return new Game(seed, { settings: s, populate: false, autoSpawn: false });
}

/** A unit that stands still and never fires. */
function still(game: Game, id: keyof typeof UNIT_DEFS, faction: number, x: number, z: number): number {
  const e = spawnUnit(game.world, game.ctx, UNIT_DEFS[id], faction, x, z);
  game.world.remove(e, Ai);
  game.world.req(e, Armed).cooldown = Infinity;
  return e;
}

describe('Maelstrom: squads under element banners', () => {
  it("reads a unit's element from what it fires, whoever's unit it is", () => {
    const el = (id: keyof typeof UNIT_DEFS) => elementOf(UNIT_DEFS[id] as UnitDef);
    expect(el('flameTrooper')).toBe('fire');
    expect(el('cinderWalker')).toBe('fire');
    expect(el('shardTank')).toBe('frost');
    expect(el('freezerTruck')).toBe('frost');
    expect(el('strangler')).toBe('vine');
    expect(el('seedMortar')).toBe('vine');
    expect(el('arcTank')).toBe('storm');
    expect(el('hoseTruck')).toBe('storm');
    expect(el('tank')).toBe(null);
    expect(el('flakTank')).toBe(null);
  });

  it('a vehicle with an element comes out as a team with its bearer and a mortar, on a banner side only; foot squads never', () => {
    expect(squadLineUp({ unit: 'strangler', count: 1 }, true, 4)).toEqual(['strangler', 'vineBanner', 'vaneMortar']);
    expect(squadLineUp({ unit: 'strangler', count: 1 }, true, 5)).toEqual(['strangler', 'vineBanner']);
    expect(squadLineUp({ unit: 'strangler', count: 1 })).toEqual(['strangler']);
    expect(squadLineUp({ unit: 'flameTrooper', count: 3 }, true)).toEqual(['flameTrooper', 'flameTrooper', 'flameTrooper']);
    expect(squadLineUp({ unit: 'scout', count: 1 }, true)).toEqual(['scout']);
    expect(teamFor('stormWalker')).toEqual([]);
  });

  it("units of the banner's element near it are led (they reload faster); others, and those far off, are not", () => {
    const game = emptyGame();
    const base = game.field.baseSites[0];
    still(game, 'fireBanner', 0, base.x, base.z);
    const near = still(game, 'cinderWalker', 0, base.x + 4, base.z);
    const far = still(game, 'cinderWalker', 0, base.x + 16, base.z);
    const wrong = still(game, 'shardTank', 0, base.x, base.z + 4);
    const foe = still(game, 'cinderWalker', 1, base.x - 4, base.z);
    run(game, 1.2);
    expect(game.world.get(near, Inspired)?.pace).toBe(1.2);
    expect(game.world.has(far, Inspired)).toBe(false);
    expect(game.world.has(wrong, Inspired)).toBe(false);
    expect(game.world.has(foe, Inspired)).toBe(false);
  });

  it("a weathervane mortar with no team fires the nearest banner's element, and plain shells near none", () => {
    const game = emptyGame();
    const base = game.field.baseSites[0];
    const mortar = still(game, 'vaneMortar', 0, base.x, base.z);
    run(game, 1);
    expect(game.world.req(mortar, Armed).weapon).toBe(UNIT_DEFS.vaneMortar.weapon);
    const bearer = still(game, 'vineBanner', 0, base.x + 5, base.z);
    run(game, 1);
    expect(game.world.req(mortar, Armed).weapon).toBe(vaneShells.vine);
    game.world.destroy(bearer);
    still(game, 'stormWalker', 0, base.x - 6, base.z);
    run(game, 1);
    expect(game.world.req(mortar, Armed).weapon).toBe(vaneShells.storm);
  });

  it('in a real battle its teams march out together, and a team\'s mortar fires its element', () => {
    const s = defaultSettings();
    s.factions[0].doctrine = 'maelstrom';
    const game = new Game(5, { settings: s });
    const bearers = new Set<string>();
    game.events.on('spawned', (e) => {
      if (e.def?.id.endsWith('Banner')) bearers.add(e.def.id);
    });
    run(game, 90);
    expect(bearers.size).toBeGreaterThan(0);
    const loaded = [...game.world.query(Armed)].filter((e) => game.world.get(e, Ai) && Object.values(vaneShells).includes(game.world.req(e, Armed).weapon));
    expect(loaded.length).toBeGreaterThan(0);
  }, 30_000);
});
