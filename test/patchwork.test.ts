import { describe, expect, it } from 'vitest';
import { BUILDING_DEFS } from '../src/game/buildings';
import { Faction, Health, Towed, Unit, Wreck } from '../src/game/components';
import { Game } from '../src/game/game';
import { defaultSettings } from '../src/game/settings';
import { spawnBuilding, spawnUnit } from '../src/game/spawn';
import { UNIT_DEFS } from '../src/game/units';

/* Patchwork: salvage trucks tow hulks home, the junkyard welds them into scrap tanks (see salvage.ts). */

const DT = 1 / 30;

function emptyGame(seed = 4): Game {
  const s = defaultSettings();
  s.armies.caps.super = 0;
  return new Game(seed, { settings: s, populate: false });
}

function openGround(game: Game, from: number): { x: number; z: number } {
  const site = game.field.baseSites[0];
  const dir = Math.sign(-site.x) || 1;
  for (let d = from; d < from + 40; d += 2) {
    const x = site.x + dir * d;
    if (game.ctx.nav.fitsAt(x, site.z, 4) && !game.field.isWater(x, site.z)) return { x, z: site.z };
  }
  return { x: site.x + dir * from, z: site.z };
}

function scrapTanks(game: Game, faction: number): number {
  let n = 0;
  for (const e of game.world.query(Unit, Faction)) if (game.world.req(e, Unit).def.id === 'scrapTank' && game.world.req(e, Faction).id === faction) n++;
  return n;
}

describe('Patchwork', () => {
  it('a salvage truck tows an enemy hulk to the junkyard, which welds it into a scrap tank', () => {
    const game = emptyGame();
    const yardAt = openGround(game, 8);
    spawnBuilding(game.world, game.ctx, BUILDING_DEFS.junkyard, 0, yardAt.x, yardAt.z, 0);
    const p = openGround(game, 18);
    spawnUnit(game.world, game.ctx, UNIT_DEFS.salvageTruck, 0, p.x, p.z);
    const tank = spawnUnit(game.world, game.ctx, UNIT_DEFS.tank, 1, p.x + Math.sign(p.x - yardAt.x) * 8, p.z);
    game.world.req(tank, Health).hp = 0;
    game.step(DT);
    game.step(DT);
    expect(game.world.get(tank, Wreck)?.towable).toBe(true);
    let towed = false;
    for (let i = 0; i < 90 / DT && scrapTanks(game, 0) === 0; i++) {
      game.step(DT);
      towed ||= game.world.isAlive(tank) && game.world.has(tank, Towed);
    }
    expect(towed).toBe(true);
    expect(scrapTanks(game, 0)).toBe(1);
    expect(game.world.isAlive(tank)).toBe(false);
  });

  it('the Chimera eats a hulk beside it to mend', () => {
    const game = emptyGame();
    const p = openGround(game, 20);
    const chimera = spawnUnit(game.world, game.ctx, UNIT_DEFS.chimera, 0, p.x, p.z);
    const h = game.world.req(chimera, Health);
    h.hp = h.max / 2;
    const tank = spawnUnit(game.world, game.ctx, UNIT_DEFS.tank, 1, p.x, p.z + 4);
    game.world.req(tank, Health).hp = 0;
    for (let i = 0; i < 3 / DT; i++) game.step(DT);
    expect(game.world.isAlive(tank)).toBe(false);
    expect(h.hp).toBeGreaterThan(h.max / 2 + 50);
  });
});
