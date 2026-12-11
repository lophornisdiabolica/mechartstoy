import { describe, expect, it } from 'vitest';
import { BUILDING_DEFS } from '../src/game/buildings';
import { Ai, Cargo, Magazine, Mover, Transform } from '../src/game/components';
import { Game } from '../src/game/game';
import { defaultSettings } from '../src/game/settings';
import { spawnBuilding, spawnUnit } from '../src/game/spawn';
import { UNIT_DEFS, UnitDef } from '../src/game/units';
import { DRY } from '../src/game/magazines';

/*
 * The shared engine pieces of doctrine wave 4: point defence (pointDefence.ts)
 * and ground ammunition (magazines.ts), on stand-in units.
 */

const DT = 1 / 30;

function run(game: Game, seconds: number): void {
  for (let i = 0; i < seconds / DT; i++) game.step(DT);
}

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

/** Open, dry ground a little way out from side 0's base. */
function openGround(game: Game, from = 14): { x: number; z: number } {
  const site = game.field.baseSites[0];
  const dir = Math.sign(-site.x) || 1;
  for (let d = from; d < from + 40; d += 2) {
    const x = site.x + dir * d;
    if (game.ctx.nav.fitsAt(x, site.z, 4) && !game.field.isWater(x, site.z)) return { x, z: site.z };
  }
  return { x: site.x + dir * from, z: site.z };
}

describe('point defence', () => {
  it('burns enemy shells out of the air before they land', () => {
    const outcome = (guarded: boolean): { down: number; hurt: number } => {
      const game = emptyGame();
      const p = openGround(game, 30);
      const tank = spawnUnit(game.world, game.ctx, UNIT_DEFS.tank, 0, p.x, p.z);
      game.world.remove(tank, Ai);
      if (guarded) {
        const guard: UnitDef = { ...UNIT_DEFS.mgTruck, id: 'testGuard', pointDefence: { range: 14, reload: 0.4 } };
        const g = spawnUnit(game.world, game.ctx, guard, 0, p.x, p.z + 4);
        game.world.remove(g, Ai);
      }
      const gun = spawnUnit(game.world, game.ctx, UNIT_DEFS.howitzer, 1, p.x + UNIT_DEFS.howitzer.weapon.range * 0.7, p.z);
      game.world.remove(gun, Ai);
      let down = 0;
      let hurt = 0;
      game.ctx.events.on('shotDown', () => down++);
      game.ctx.events.on('damaged', (d) => {
        if (d.faction === 0) hurt += d.amount;
      });
      run(game, 20);
      return { down, hurt };
    };
    const open = outcome(false);
    const guarded = outcome(true);
    expect(open.down).toBe(0);
    expect(open.hurt).toBeGreaterThan(0);
    expect(guarded.down).toBeGreaterThan(0);
    expect(guarded.hurt).toBeLessThan(open.hurt * 0.5);
  });
});

describe('ground ammunition', () => {
  const gunner: UnitDef = { ...UNIT_DEFS.tank, id: 'testGunner', magazine: { rounds: 8, fed: 1.25 } };

  it('runs low, drops back to a supply truck, and comes back full', () => {
    const game = emptyGame();
    const p = openGround(game, 30);
    const truck: UnitDef = { ...UNIT_DEFS.mgTruck, id: 'testSupply', resupplies: { radius: 6, rate: 4 } };
    const t = spawnUnit(game.world, game.ctx, truck, 0, p.x - 18, p.z);
    game.world.remove(t, Ai);
    const tank = spawnUnit(game.world, game.ctx, gunner, 0, p.x, p.z);
    // A target that soaks up shots and doesn't shoot back.
    const wall = spawnBuilding(game.world, game.ctx, BUILDING_DEFS.wall, 1, p.x + 12, p.z, 0);
    expect(wall).toBeGreaterThan(-1);
    const m = game.world.req(tank, Magazine);
    let wentBack = false;
    let nearestTruck = Infinity;
    for (let i = 0; i < 60 / DT; i++) {
      game.step(DT);
      if (m.resupplying) {
        wentBack = true;
        const tt = game.world.req(tank, Transform);
        const st = game.world.req(t, Transform);
        nearestTruck = Math.min(nearestTruck, Math.hypot(tt.x - st.x, tt.z - st.z));
      }
      if (wentBack && !m.resupplying) break;
    }
    expect(wentBack).toBe(true);
    expect(nearestTruck).toBeLessThan(6);
    expect(m.resupplying).toBe(false);
    expect(m.left).toBeGreaterThan(m.max * DRY);
  });

  it('fires nothing with an empty magazine', () => {
    const shots = (left: number): number => {
      const game = emptyGame();
      const p = openGround(game, 30);
      const tank = spawnUnit(game.world, game.ctx, gunner, 0, p.x, p.z);
      game.world.remove(tank, Ai);
      game.world.req(tank, Magazine).left = left;
      spawnUnit(game.world, game.ctx, UNIT_DEFS.trooper, 1, p.x + 10, p.z);
      let fired = 0;
      game.ctx.events.on('fired', (f) => {
        if (f.entity === tank) fired++;
      });
      run(game, 5);
      return fired;
    };
    expect(shots(8)).toBeGreaterThan(0);
    expect(shots(0)).toBe(0);
  });
});

describe('supply trucks', () => {
  it('hand out what they carry, drive home to load up, and go back out', () => {
    const game = emptyGame();
    const p = openGround(game, 40);
    const truck = spawnUnit(game.world, game.ctx, UNIT_DEFS.supplyTruck, 0, p.x, p.z);
    const cargo = game.world.req(truck, Cargo);
    // A thirsty gun next to it, kept empty, so the truck runs out.
    const gun = spawnUnit(game.world, game.ctx, UNIT_DEFS.heavyTank, 0, p.x + 2, p.z);
    game.world.remove(gun, Ai);
    game.world.remove(gun, Mover);
    let emptied = false;
    let reloaded = false;
    for (let i = 0; i < 90 / DT && !reloaded; i++) {
      game.world.req(gun, Magazine).left = 0;
      game.step(DT);
      if (cargo.reloading) emptied = true;
      if (emptied && !cargo.reloading) reloaded = true;
    }
    expect(emptied).toBe(true);
    expect(reloaded).toBe(true);
    expect(cargo.left).toBe(cargo.max);
  });
});
