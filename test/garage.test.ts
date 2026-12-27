import { describe, expect, it } from 'vitest';
import { Faction, Unit } from '../src/game/components';
import { DOCTRINE_IDS } from '../src/game/doctrines';
import { productionFor } from '../src/game/doctrines';
import { decodeDesign, Design, designCost, designId, designUnit, encodeDesign, FRAMES, refit, sideDesigns, validDesign } from '../src/game/garage';
import { fits, HARDPOINTS, weaponPart, weaponParts } from '../src/game/parts';
import { HullId } from '../src/game/kits';
import { Game } from '../src/game/game';
import { BUILDING_DEFS } from '../src/game/buildings';
import { defaultSettings } from '../src/game/settings';
import { UNIT_DEFS, UnitDef } from '../src/game/units';
import { unitCost } from '../src/game/pools';
import { groupLabel, parseDuel, runDuel } from '../src/sim/duel';
import { settingsFromParams, settingsToParams } from '../src/ui/settingsUrl';

const crawler: Design = { name: 'Long Watch, mk*2 (+1) ~x', hull: 'heavy', weapons: ['kit.rockets', 'kit.pod', 'kit.torch'], systems: ['mast'] };
const tank = (main: string, side = 'kit.mg', systems: Design['systems'] = []): Design => ({ name: '', hull: 'tracks', weapons: [main, side], systems });

describe('the garage', () => {
  it('saves a design as one line and reads it back, odd names and all', () => {
    const line = encodeDesign(crawler);
    expect(line).not.toMatch(/[\s+*,]/);
    expect(line.split('~').length).toBe(2);
    expect(decodeDesign(line)).toEqual(crawler);
    // A first-draft line (a kit key) reads as the scrap guns, named from its parts.
    const old = decodeDesign('kit:wheels:flamer:-');
    expect(old).toMatchObject({ hull: 'wheels', weapons: ['kit.flamer'], systems: [] });
    expect(old!.name).toBe('Flamer Buggy');
    expect(decodeDesign('kit:wheels:flamer.mg:-~x')).toBeNull(); // a buggy has no side hardpoint
    expect(decodeDesign('g2:tracks:tank.main:~x')).toBeNull(); // a hardpoint left empty
    expect(decodeDesign('g2:tracks:nosuch.main/kit.mg:~x')).toBeNull(); // a part that's gone
    expect(decodeDesign('tank')).toBeNull();
    expect(sideDesigns([line, 'junk', line, line, line]).length).toBe(3);
  });

  it('lists every usable weapon in the game as a part, each fitting some hull', () => {
    const parts = weaponParts();
    expect(parts.length).toBeGreaterThan(100);
    expect(new Set(parts.map((p) => p.id)).size).toBe(parts.length);
    expect(new Set(parts.map((p) => p.name)).size).toBe(parts.length);
    const hulls = Object.keys(HARDPOINTS) as HullId[];
    for (const p of parts) {
      expect(p.weapon.launches, p.id).toBeUndefined();
      // Melee: only the machine arms.
      if (p.weapon.melee) expect(['reaver.main', 'fabricator.main'], p.id).toContain(p.id);
      expect(hulls.some((h) => HARDPOINTS[h].some((_, slot) => fits(p, h, slot))), p.id).toBe(true);
    }
  });

  it("a unit's hull keeps its own abilities, and a melee arm lunges", () => {
    const dome = designUnit({ name: '', hull: 'domeTruck', weapons: ['tank.main'], systems: ['smoke'] });
    expect(dome.shield).toEqual((UNIT_DEFS.domeTruck as UnitDef).shield);
    const apc = designUnit({ name: '', hull: 'carrier', weapons: ['flakTank.main'], systems: [] });
    expect(apc.carries).toEqual((UNIT_DEFS.carrier as UnitDef).carries);
    expect(apc.magazine).toBeUndefined();
    const axe = weaponPart('reaver.main')!;
    expect(axe.lifted).toBe(true);
    const hull = (Object.keys(HARDPOINTS) as HullId[]).find((h) => fits(axe, h, 0))!;
    expect(hull).toBeDefined();
    expect(designUnit({ name: '', hull, weapons: [axe.id, ...HARDPOINTS[hull].slice(1).map(() => 'kit.mg')], systems: [] }).weapon.melee).toBeDefined();
  });

  it('turns every part into a working unit on a hull it fits', () => {
    for (const p of weaponParts()) {
      const hull = (Object.keys(HARDPOINTS) as HullId[]).find((h) => fits(p, h, 0));
      if (!hull) continue;
      const d = refit({ name: 'x', hull, weapons: [p.id], systems: [] }, hull);
      d.weapons[0] = p.id;
      expect(validDesign(d), p.id).toBe(true);
      const def = designUnit(d);
      expect(def.weapon, p.id).toBe(p.weapon);
      expect(def.sight).toBeGreaterThanOrEqual(p.weapon.range);
      expect(decodeDesign(encodeDesign(d))).toEqual(d);
    }
  });

  it('gives every design on a hull the same toughness, and the parts the rest', () => {
    const a = designUnit(tank('kit.cannon'));
    const b = designUnit(tank('kit.mortar', 'kit.torch'));
    expect([a.hp, a.armor]).toEqual([FRAMES.tracks.hp, FRAMES.tracks.armor]);
    expect([b.hp, b.armor]).toEqual([a.hp, a.armor]);
    expect(b.mounts?.[0].weapon.name).toBe('Cutting torch');
    expect(designUnit(crawler).name).toBe(crawler.name);
    expect(designUnit(crawler).mounts?.length).toBe(2);
    // Plating is the one system that changes toughness.
    expect(designUnit(tank('kit.cannon', 'kit.mg', ['plating'])).armor).toBe(a.armor + 3);
    expect(refit(crawler, 'hover').weapons).toEqual(['kit.rockets']);
    expect(refit({ ...crawler, hull: 'hover', weapons: ['kit.cannon'] }, 'heavy').weapons).toEqual(['kit.cannon', 'kit.mg', 'kit.mg']);
  });

  it('costs what a unit of the same make-up costs, scaled for what strength misses', () => {
    // The Scrap Tank's parts on the tank hull: the same unit, so the same cost and build time.
    const copy = designUnit(tank('kit.cannon'));
    expect(designCost(copy).strength).toBeCloseTo(unitCost(UNIT_DEFS.scrapTank as UnitDef));
    expect(designCost(copy).build).toBe(18);
    // Roster units cost their plain strength.
    expect(designCost(UNIT_DEFS.tank as UnitDef).factors).toEqual([]);
    // A system with worth adds its share; longer range costs more.
    const pd = designCost(designUnit(tank('kit.cannon', 'kit.mg', ['pd'])));
    expect(pd.strength).toBeGreaterThan(designCost(copy).strength);
    expect(pd.factors.some((f) => f.label === 'Point-defence laser')).toBe(true);
  });

  it('sends designs to the duel arena', () => {
    const duel = parseDuel(`${encodeDesign(crawler)}*2 vs tank*2`);
    expect(designUnit(crawler).name).toBe(crawler.name);
    expect(groupLabel(duel.a)).toBe(`${crawler.name} ×2`);
    const r = runDuel(duel, 1, { seconds: 20 });
    expect(r.sides[0].units).toBe(2);
  });

  it('fights with weapons lifted off other units, their shots leaving the drawn barrels', () => {
    const titan: Design = { name: '', hull: 'heavy', weapons: ['titan.main', 'flakTank.main', 'lanceWalker.main'], systems: [] };
    const def = designUnit(titan);
    expect(def.model).toBe('gd:heavy:titan.main/flakTank.main/lanceWalker.main:');
    expect(def.mounts?.map((m) => m.mount)).toEqual(['gd:heavy#1:flakTank.main', 'gd:heavy#2:lanceWalker.main']);
    const r = runDuel(parseDuel(`${encodeDesign(titan)} vs tank*3`), 1, { seconds: 30 });
    expect(r.sides[0].dealt).toBeGreaterThan(0);
  });

  it('builds designs on real units’ hulls: their moves and toughness, any gun that fits', () => {
    const d: Design = { name: '', hull: 'harpoonTruck', weapons: ['tank.main'], systems: ['smoke'] };
    expect(validDesign(d)).toBe(true);
    expect(decodeDesign(encodeDesign(d))).toEqual({ ...d, name: 'Cannon Truck' });
    const def = designUnit(d);
    const own = UNIT_DEFS.harpoonTruck as UnitDef;
    expect([def.move, def.hp, def.armor, def.speed]).toEqual([own.move, own.hp, own.armor, own.speed * 1]);
    expect(def.weapon.name).toBe('Cannon');
    expect(designCost(def).factors.map((f) => f.label)).toContain('Smoke pots');
    const r = runDuel(parseDuel(`${encodeDesign(d)}*2 vs tank*2`), 1, { seconds: 20 });
    expect(r.sides[0].dealt).toBeGreaterThan(0);
  });

  it('leaves out infantry weapons and creature parts, and checks size as well as power', () => {
    const ids = weaponParts().map((p) => p.id);
    expect(ids.some((id) => id.startsWith('trooper.') || id.startsWith('leviathan.'))).toBe(false);
    // The Titan's torso: too big for a buggy's hardpoint, at home on a crawler.
    const torso = weaponPart('titan.main')!;
    expect(torso.size).toBe('heavy');
    expect(fits(torso, 'wheels', 0)).toBe(false);
    expect(fits(torso, 'heavy', 0)).toBe(true);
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
