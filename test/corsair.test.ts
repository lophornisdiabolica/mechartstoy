import { describe, expect, it } from 'vitest';
import { BUILDING_DEFS } from '../src/game/buildings';
import { Ai, Armed, Boarder, Carrier, Faction, Health, Pinned, Transform, Unit } from '../src/game/components';
import { Game } from '../src/game/game';
import { defaultSettings } from '../src/game/settings';
import { spawnBuilding, spawnUnit } from '../src/game/spawn';
import { UNIT_DEFS } from '../src/game/units';

/* Corsair: harpoons pin, boarders take hurt vehicles (see corsair.ts). */

const DT = 1 / 30;

function emptyGame(seed = 4): Game {
  const s = defaultSettings();
  s.armies.caps.super = 0;
  const game = new Game(seed, { settings: s, populate: false });
  for (const site of game.field.baseSites) {
    const a = Math.atan2(-site.z, -site.x);
    spawnBuilding(game.world, game.ctx, BUILDING_DEFS.mechbay, site.faction, site.x - Math.cos(a) * site.radius * 0.7, site.z - Math.sin(a) * site.radius * 0.7, 0);
  }
  return game;
}

function openGround(game: Game, from = 30): { x: number; z: number } {
  const site = game.field.baseSites[0];
  const dir = Math.sign(-site.x) || 1;
  for (let d = from; d < from + 40; d += 2) {
    const x = site.x + dir * d;
    if (game.ctx.nav.fitsAt(x, site.z, 4) && !game.field.isWater(x, site.z)) return { x, z: site.z };
  }
  return { x: site.x + dir * from, z: site.z };
}

describe('Corsair', () => {
  it('a harpoon pins the vehicle it hits while the truck lives', () => {
    const game = emptyGame();
    const p = openGround(game);
    const truck = spawnUnit(game.world, game.ctx, UNIT_DEFS.harpoonTruck, 0, p.x, p.z);
    game.world.remove(truck, Ai);
    // (Kept thinking: only a vehicle with a mind of its own can be pinned or boarded.)
    const tank = spawnUnit(game.world, game.ctx, UNIT_DEFS.tank, 1, p.x + 10, p.z);
    let pinned = false;
    for (let i = 0; i < 10 / DT && !pinned; i++) {
      game.step(DT);
      pinned = game.world.has(tank, Pinned);
    }
    expect(pinned).toBe(true);
    // Pinned, it barely gets anywhere.
    const t = game.world.req(tank, Transform);
    const [x0, z0] = [t.x, t.z];
    for (let i = 0; i < 2 / DT; i++) game.step(DT);
    expect(Math.hypot(t.x - x0, t.z - z0)).toBeLessThan(0.8);
    game.world.destroy(truck);
    game.step(DT);
    game.step(DT);
    expect(game.world.has(tank, Pinned)).toBe(false);
  });

  it('boarders take a badly hurt vehicle for good, and leave a healthy one be', () => {
    const outcome = (share: number): number => {
      const game = emptyGame();
      const p = openGround(game);
      const tank = spawnUnit(game.world, game.ctx, UNIT_DEFS.tank, 1, p.x + 4, p.z);
      const h = game.world.req(tank, Health);
      h.hp = h.max * share;
      // Its gun can't hurt them much at point blank, and nobody else is there.
      for (let k = 0; k < 4; k++) spawnUnit(game.world, game.ctx, UNIT_DEFS.boarder, 0, p.x, p.z + k * 0.8 - 1.2);
      for (let i = 0; i < 12 / DT && game.world.req(tank, Faction).id === 1; i++) {
        h.hp = Math.min(h.hp, h.max * share);
        // Its gun held, so the crews get there.
        game.world.req(tank, Armed).cooldown = 1;
        game.step(DT);
      }
      return game.world.isAlive(tank) ? game.world.req(tank, Faction).id : -1;
    };
    expect(outcome(0.3)).toBe(0);
    expect(outcome(1)).toBe(1);
  });
  it('a boarding buggy runs its crew in beside a hurt vehicle, and the crew takes it', () => {
    const game = emptyGame();
    const p = openGround(game);
    const tank = spawnUnit(game.world, game.ctx, UNIT_DEFS.tank, 1, p.x + 12, p.z);
    const h = game.world.req(tank, Health);
    h.hp = h.max * 0.3;
    const buggy = spawnUnit(game.world, game.ctx, UNIT_DEFS.boardingBuggy, 0, p.x, p.z);
    let dropped = false;
    for (let i = 0; i < 20 / DT && game.world.req(tank, Faction).id === 1; i++) {
      h.hp = Math.min(h.hp, h.max * 0.3);
      game.world.req(tank, Armed).cooldown = 1;
      game.step(DT);
      if (game.world.isAlive(buggy) && !game.world.req(buggy, Carrier).loaded) dropped = true;
    }
    expect(dropped).toBe(true);
    expect(game.world.req(tank, Faction).id).toBe(0);
  });

  it('a crew jumps clear of a wrecked boarding buggy', () => {
    const game = emptyGame();
    const p = openGround(game);
    const buggy = spawnUnit(game.world, game.ctx, UNIT_DEFS.boardingBuggy, 0, p.x, p.z);
    game.step(DT);
    const crews = () => [...game.world.query(Boarder, Unit)].filter((e) => game.world.req(e, Unit).def.id === 'boarder').length;
    expect(crews()).toBe(0);
    game.world.req(buggy, Health).hp = 0;
    game.step(DT);
    game.step(DT);
    expect(crews()).toBe(3);
  });
});
