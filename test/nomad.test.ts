import { describe, expect, it } from 'vitest';
import { Game } from '../src/game/game';
import { campFits, campSpot } from '../src/game/nomad';
import { defaultSettings } from '../src/game/settings';
import { spawnBuilding } from '../src/game/spawn';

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

  it('look for ground a few paces off another building last, so they leave no slot the Ark wedges in', () => {
    const s = defaultSettings();
    s.mode = 'conquest';
    s.factions[0].doctrine = 'nomad';
    const g = new Game(3, { settings: s, populate: false, autoSpawn: false });
    const want = campSpot(g.ctx, 0, 0)!;
    const camp = g.ctx.buildings.crawlerCamp.radius;
    const tower = g.ctx.buildings.fieldTower;
    // A tower 3 paces off the edge of where the camp wants to go.
    spawnBuilding(g.world, g.ctx, tower, 0, want.x + camp + tower.radius + 3, want.z, 0);
    g.step(1 / 30);
    expect(campFits(g.ctx, want.x, want.z)).toBe(true);
    expect(campFits(g.ctx, want.x, want.z, true)).toBe(false);
    const moved = campSpot(g.ctx, 0, 0)!;
    expect(campFits(g.ctx, moved.x, moved.z, true)).toBe(true);
  });
});
