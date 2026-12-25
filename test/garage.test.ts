import { describe, expect, it } from 'vitest';
import { Faction, Unit } from '../src/game/components';
import { DOCTRINE_IDS } from '../src/game/doctrines';
import { productionFor } from '../src/game/doctrines';
import { decodeDesign, defaultName, Design, designCost, designId, designUnit, encodeDesign, FRAMES, garageUnit, refit, sideDesigns } from '../src/game/garage';
import { Game } from '../src/game/game';
import { BUILDING_DEFS } from '../src/game/buildings';
import { defaultSettings } from '../src/game/settings';
import { UNIT_DEFS, UnitDef } from '../src/game/units';
import { unitCost } from '../src/game/pools';
import { groupLabel, parseDuel, runDuel } from '../src/sim/duel';
import { settingsFromParams, settingsToParams } from '../src/ui/settingsUrl';

const crawler: Design = { name: 'Long Watch, mk*2 (+1)', kit: { hull: 'heavy', main: 'rockets', sides: ['pod', 'torch'], system: 'mast' } };

describe('the garage', () => {
  it('saves a design as one line and reads it back, odd names and all', () => {
    const line = encodeDesign(crawler);
    expect(line).not.toMatch(/[\s,+*]/);
    expect(decodeDesign(line)).toEqual(crawler);
    // A bare kit key is a design with the name its parts give it.
    expect(decodeDesign('kit:wheels:flamer:-')).toEqual({ name: defaultName({ hull: 'wheels', main: 'flamer', sides: [] }), kit: { hull: 'wheels', main: 'flamer', sides: [] } });
    expect(decodeDesign('kit:wheels:flamer.mg:-~x')).toBeNull(); // a buggy has no side hardpoint
    expect(decodeDesign('tank')).toBeNull();
    expect(sideDesigns([line, 'junk', line, line, line]).length).toBe(3);
  });

  it('gives every design on a hull the same toughness, and the parts the rest', () => {
    const a = garageUnit({ hull: 'tracks', main: 'cannon', sides: ['mg'] });
    const b = garageUnit({ hull: 'tracks', main: 'mortar', sides: ['torch'] });
    expect([a.hp, a.armor]).toEqual([FRAMES.tracks.hp, FRAMES.tracks.armor]);
    expect([b.hp, b.armor]).toEqual([a.hp, a.armor]);
    expect(b.role).toBe('artillery');
    expect(designUnit(crawler).name).toBe(crawler.name);
    expect(designUnit(crawler).mounts?.length).toBe(2);
    // Plating is the one system that changes toughness.
    expect(garageUnit({ hull: 'tracks', main: 'cannon', sides: ['mg'], system: 'plating' }).armor).toBe(a.armor + 3);
    expect(refit(crawler.kit, 'hover').sides).toEqual([]);
    expect(refit({ hull: 'hover', main: 'cannon', sides: [] }, 'heavy').sides).toEqual(['mg', 'mg']);
  });

  it('costs what a unit of the same make-up costs', () => {
    // The Scrap Tank's parts on the tank hull: the same unit, so the same cost and build time.
    const copy = garageUnit({ hull: 'tracks', main: 'cannon', sides: ['mg'] });
    expect(designCost(copy).strength).toBeCloseTo(unitCost(UNIT_DEFS.scrapTank as UnitDef));
    expect(designCost(copy).build).toBe(18);
    expect(designCost(designUnit(crawler)).strength).toBeGreaterThan(designCost(copy).strength);
  });

  it('sends designs to the duel arena', () => {
    const duel = parseDuel(`${encodeDesign(crawler)}*2 vs tank*2`);
    expect(groupLabel(duel.a)).toBe(`${crawler.name} ×2`);
    const r = runDuel(duel, 1, { seconds: 20 });
    expect(r.sides[0].units).toBe(2);
  });

  it('builds a side’s designs at its factory in a sandbox battle, and keeps them in the link', () => {
    const s = defaultSettings();
    s.factions[1].garage = [encodeDesign(crawler)];
    const back = settingsFromParams(settingsToParams(s));
    expect(back.factions[1].garage).toEqual(s.factions[1].garage);
    expect(back.factions[0].garage).toBeUndefined();
    const g = new Game(5, { settings: s });
    const id = designId(1, 0);
    expect(g.ctx.units[id].name).toBe(crawler.name);
    expect(g.ctx.units[id].model).toBe(designUnit(crawler).model);
    const factory = BUILDING_DEFS.factory;
    expect(productionFor(g.ctx, factory, 1)!.table.some((e) => e.unit === id)).toBe(true);
    expect(productionFor(g.ctx, factory, 0)!.table.some((e) => e.unit === id)).toBe(false);
    // Played a while, the factory turns some out.
    let built = 0;
    for (let i = 0; i < 30 * 240 && !built; i++) {
      g.step(1 / 30);
      if (i % 30 === 0) for (const e of g.world.query(Unit, Faction)) if (g.world.req(e, Unit).def.id === id) built++;
    }
    expect(built).toBeGreaterThan(0);
  }, 60_000);

  it('fits every doctrine’s factory', () => {
    for (const doctrine of DOCTRINE_IDS) {
      const s = defaultSettings();
      s.factions[0].doctrine = doctrine;
      s.factions[0].garage = [encodeDesign(crawler)];
      const g = new Game(1, { settings: s });
      const table = productionFor(g.ctx, BUILDING_DEFS.factory, 0)?.table ?? [];
      expect(table.some((e) => e.unit === designId(0, 0)), doctrine).toBe(true);
    }
  }, 60_000);
});
