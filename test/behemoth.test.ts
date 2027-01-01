import { describe, expect, it } from 'vitest';
import { Armed, Transform, Unit } from '../src/game/components';
import { Game } from '../src/game/game';
import { defaultSettings } from '../src/game/settings';
import { spawnUnit } from '../src/game/spawn';
import { UNIT_DEFS, UnitId } from '../src/game/units';
import { DoctrineId } from '../src/game/doctrines';
import { leadsLine, lineStation } from '../src/game/behemoth';

/** Broadside units of side 0 in a bunch near its base, all heading +x and fighting one enemy 12 off to the side. */
function setup(doctrine: DoctrineId, ids: UnitId[]) {
  const s = defaultSettings();
  s.factions[0].doctrine = doctrine;
  const game = new Game(5, { settings: s, populate: false, autoSpawn: false });
  const base = game.field.baseSites[0];
  const enemy = spawnUnit(game.world, game.ctx, UNIT_DEFS.tank, 1, base.x, base.z + 12);
  const units = ids.map((id, k) => {
    const e = spawnUnit(game.world, game.ctx, game.ctx.units[id], 0, base.x - 3 * k, base.z - k);
    const t = game.world.req(e, Transform);
    t.heading = 0;
    game.world.req(e, Armed).target = enemy;
    return e;
  });
  const tt = game.world.req(enemy, Transform);
  const station = (e: number) => lineStation(game.world, game.ctx, e, tt, 40, () => true);
  return { game, units, station, leads: (e: number) => leadsLine(game.world, game.ctx, e) };
}

describe('Behemoth: the line of battle', () => {
  it('the oldest cruiser guides; the others take stations ahead and astern of it by turns, on its heading', () => {
    const { game, units, station, leads } = setup('behemoth', ['landCruiser', 'landCruiser', 'landCruiser']);
    const g = game.world.req(units[0], Transform);
    expect(station(units[0])).toBeNull();
    expect(leads(units[0])).toBe(true);
    const a = station(units[1])!;
    const b = station(units[2])!;
    for (const s of [a, b]) {
      expect(s.heading).toBeCloseTo(g.heading);
      expect(Math.abs(s.z - g.z)).toBeLessThan(1e-6); // on the guide's line (heading 0 runs along x)
    }
    expect(a.x).toBeGreaterThan(g.x + 4); // ahead, clear of the guide's hull
    expect(b.x).toBeLessThan(g.x - 4); // astern
  });

  it('the Flagship guides the line when it is there', () => {
    const { units, station, leads } = setup('behemoth', ['landCruiser', 'flagship']);
    expect(leads(units[1])).toBe(true);
    expect(station(units[1])).toBeNull();
    expect(station(units[0])).not.toBeNull();
  });

  it('a doctrine without a line of battle (the Ironclad) keeps no stations', () => {
    const { units, station, leads } = setup('ironclad', ['landCruiser', 'landCruiser']);
    expect(station(units[1])).toBeNull();
    expect(leads(units[0])).toBe(false);
  });

  it('a station that would leave the target out of reach is no station', () => {
    const { game, units } = setup('behemoth', ['landCruiser', 'landCruiser']);
    const enemy = game.world.req(units[0], Armed).target!;
    const tt = game.world.req(enemy, Transform);
    expect(lineStation(game.world, game.ctx, units[1], tt, 5, () => true)).toBeNull();
    expect(lineStation(game.world, game.ctx, units[1], tt, 40, () => false)).toBeNull();
  });

  it('its land cruisers take three slots of the cap, where the Ironclad\'s take two', () => {
    for (const [doctrine, cost] of [['behemoth', 3], ['ironclad', 2]] as const) {
      const { game, units } = setup(doctrine, ['landCruiser']);
      expect(game.world.req(units[0], Unit).def.capCost).toBe(cost);
    }
  });
});
