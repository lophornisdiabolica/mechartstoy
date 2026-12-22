import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { campFits, campSpot } from '../src/game/nomad';
import { defaultSettings } from '../src/game/settings';

describe('Nomad camps', () => {
  it('set up off bridges, so a camp never shuts its side in', () => {
    const s = defaultSettings();
    s.mode = 'conquest';
    s.factions[0].doctrine = 'nomad';
    const g = new Game(3, { settings: s, populate: false, autoSpawn: false });
    const want = campSpot(g.ctx, 0, 0)!;
    expect(campFits(g.ctx, want.x, want.z)).toBe(true);
    // A bridge right across the place it wants.
    const field = g.ctx.field;
    field.addBridge({ ax: want.x - want.dirZ * 10, az: want.z + want.dirX * 10, bx: want.x + want.dirZ * 10, bz: want.z - want.dirX * 10, width: 5, level: field.heightAt(want.x, want.z) + 1 });
    expect(field.nearBridge(want.x, want.z)).toBe(true);
    const spot = campSpot(g.ctx, 0, 0)!;
    expect(field.nearBridge(spot.x, spot.z, 6)).toBe(false);
    expect(field.isWater(spot.x, spot.z)).toBe(false);
  });
});
