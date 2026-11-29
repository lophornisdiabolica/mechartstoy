import { describe, expect, it } from 'vitest';
import { Building, Faction, Transform } from '../src/game/components';
import { Game } from '../src/game/game';
import { BattleSettings, defaultSettings } from '../src/game/settings';
import { COAST_GUNS, hasNavy } from '../src/game/shoreGuns';
import { settingsFromParams, settingsToParams } from '../src/ui/settingsUrl';

function wet(change?: (s: BattleSettings) => void): BattleSettings {
  const s = defaultSettings();
  s.mode = 'conquest';
  s.map.water = 0.75;
  s.factions[0].doctrine = 'tidewater';
  s.factions[1].doctrine = 'armour';
  s.factions[1].base = 'fullCamp';
  change?.(s);
  return s;
}

const guns = (g: Game) => [...g.world.query(Building, Faction, Transform)].filter((e) => g.world.req(e, Building).def.id === 'coastBattery');

describe('coastal batteries', () => {
  it('stand by the base of a side facing a navy, on dry ground near the shore, and only there', () => {
    const g = new Game(1, { settings: wet() });
    expect(hasNavy(g.ctx, 0)).toBe(true);
    expect(hasNavy(g.ctx, 1)).toBe(false);
    const list = guns(g);
    expect(list.length).toBeGreaterThan(0);
    expect(list.length).toBeLessThanOrEqual(COAST_GUNS);
    const site = g.field.baseSites[1];
    for (const e of list) {
      expect(g.world.req(e, Faction).id).toBe(1);
      const t = g.world.req(e, Transform);
      expect(g.field.isWater(t.x, t.z)).toBe(false);
      expect(Math.hypot(t.x - site.x, t.z - site.z)).toBeLessThan(site.radius + 30);
    }
    // Not against a land army, and not when turned off.
    expect(guns(new Game(1, { settings: wet((s) => (s.factions[0].doctrine = 'legion')) })).length).toBe(0);
    expect(guns(new Game(1, { settings: wet((s) => (s.armies.coastGuns = 0)) })).length).toBe(0);
  }, 60_000);

  it('keep their number in the link', () => {
    const s = defaultSettings();
    expect(settingsToParams(s).has('coast')).toBe(false);
    s.armies.coastGuns = 0;
    expect(settingsFromParams(new URLSearchParams(settingsToParams(s).toString())).armies.coastGuns).toBe(0);
  });
});
