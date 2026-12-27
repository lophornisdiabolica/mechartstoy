import { describe, expect, it } from 'vitest';
import { Ai, Armed, Building, Faction, Health, Transform, Unit } from '../src/game/components';
import { Game } from '../src/game/game';
import { defaultSettings } from '../src/game/settings';
import { spawnBuilding, spawnUnit } from '../src/game/spawn';
import { UNIT_DEFS } from '../src/game/units';
import { countByCategory } from '../src/game/caps';
import { bunkersMost } from '../src/game/commander/engineers';
import * as D from '../src/core/dmath';

const DT = 1 / 30;

function run(game: Game, seconds: number): void {
  for (let i = 0; i < seconds / DT; i++) game.step(DT);
}

/** A map with side 0 playing Bulwark. */
function bulwarkGame(seed = 11): Game {
  const s = defaultSettings();
  s.factions[0].doctrine = 'bulwark';
  return new Game(seed, { settings: s, populate: false, autoSpawn: true });
}

/** A unit that stands still and never fires back. */
function dummy(game: Game, id: keyof typeof UNIT_DEFS, faction: number, x: number, z: number): number {
  const e = spawnUnit(game.world, game.ctx, UNIT_DEFS[id], faction, x, z);
  game.world.remove(e, Ai);
  game.world.req(e, Armed).cooldown = Infinity;
  return e;
}

function buildingsOf(game: Game, side: number, id: string): number[] {
  return [...game.world.query(Building, Faction)].filter((e: number) => game.world.req(e, Faction).id === side && game.world.req(e, Building).def.id === id);
}

describe('Bulwark', () => {
  it('the Keep sets down where it stands once an enemy is near, and frees its super slot', () => {
    const game = bulwarkGame();
    const home = game.field.baseSites[0];
    const foe = game.field.baseSites[1];
    const d = D.hypot(foe.x - home.x, foe.z - home.z);
    const x = home.x + ((foe.x - home.x) / d) * (home.radius + 16);
    const z = home.z + ((foe.z - home.z) / d) * (home.radius + 16);
    const keep = spawnUnit(game.world, game.ctx, UNIT_DEFS.keep, 0, x, z);
    game.world.remove(keep, Ai);
    run(game, 1);
    // Nothing near: it stays a vehicle.
    expect(game.world.isAlive(keep)).toBe(true);
    const tank = dummy(game, 'tank', 1, x + ((foe.x - home.x) / d) * 15, z + ((foe.z - home.z) / d) * 15);
    game.world.req(tank, Health).hp = game.world.req(tank, Health).max = 1e6;
    run(game, 1);
    expect(game.world.isAlive(keep)).toBe(false);
    const forts = buildingsOf(game, 0, 'keepFort');
    expect(forts.length).toBe(1);
    const t = game.world.req(forts[0], Transform);
    expect(D.hypot(t.x - x, t.z - z)).toBeLessThan(3.5);
    expect(countByCategory(game.world, game.ctx.sides.count)[0].super).toBe(0);
    // A second Keep beside the fort drives on rather than setting down there.
    const next = spawnUnit(game.world, game.ctx, UNIT_DEFS.keep, 0, x + 4, z + 4);
    game.world.remove(next, Ai);
    run(game, 1);
    expect(game.world.isAlive(next)).toBe(true);
  });

  it('has at most `most` forts standing; a third Keep fights on as it is', () => {
    const game = bulwarkGame();
    const home = game.field.baseSites[0];
    const foe = game.field.baseSites[1];
    const d = D.hypot(foe.x - home.x, foe.z - home.z);
    const ux = (foe.x - home.x) / d;
    const uz = (foe.z - home.z) / d;
    const along = (k: number) => [home.x + ux * k, home.z + uz * k];
    const most = UNIT_DEFS.keep.settles!.most;
    for (let i = 0; i < most; i++) {
      const [fx, fz] = along(home.radius + 14 + i * 32);
      spawnBuilding(game.world, game.ctx, game.ctx.buildings.keepFort, 0, fx, fz, 0);
    }
    const [x, z] = along(home.radius + 14 + most * 32);
    const keep = spawnUnit(game.world, game.ctx, UNIT_DEFS.keep, 0, x, z);
    game.world.remove(keep, Ai);
    const tank = dummy(game, 'tank', 1, x + ux * 12, z + uz * 12);
    game.ctx.offensive.attacking = () => true;
    game.world.req(tank, Health).hp = game.world.req(tank, Health).max = 1e6;
    run(game, 1);
    expect(game.world.isAlive(keep)).toBe(true);
    expect(buildingsOf(game, 0, 'keepFort').length).toBe(most);
  });

  it('masses behind its furthest fort', () => {
    const game = bulwarkGame();
    const home = game.field.baseSites[0];
    const foe = game.field.baseSites[1];
    const plain = game.ctx.lanes.rally(0, 1, 0);
    const d = D.hypot(foe.x - home.x, foe.z - home.z);
    const x = home.x + ((foe.x - home.x) / d) * d * 0.5;
    const z = home.z + ((foe.z - home.z) / d) * d * 0.5;
    spawnBuilding(game.world, game.ctx, game.ctx.buildings.keepFort, 0, x, z, 0);
    run(game, 1);
    const rally = game.ctx.lanes.rally(0, 1, 0);
    expect(game.ctx.lanes.progress(0, 1, rally.x, rally.z)).toBeGreaterThan(game.ctx.lanes.progress(0, 1, plain.x, plain.z) + 0.1);
    expect(D.hypot(rally.x - x, rally.z - z)).toBeLessThan(12);
  });

  it("a broken bunker's crew bolts out of it", () => {
    const game = bulwarkGame();
    const home = game.field.baseSites[0];
    const x = home.x + home.radius + 8;
    const z = home.z;
    const bunker = spawnBuilding(game.world, game.ctx, game.ctx.buildings.prefabBunker, 0, x, z, 0);
    const troopers = () => [...game.world.query(Unit, Faction)].filter((e: number) => game.world.req(e, Faction).id === 0 && game.world.req(e, Unit).def.id === 'trooper').length;
    const before = troopers();
    game.world.req(bunker, Health).hp = 0;
    run(game, 1);
    expect(game.world.isAlive(bunker)).toBe(false);
    expect(troopers() - before).toBe(game.ctx.buildings.prefabBunker.crew!.count);
  });

  it('takes more bunkers on a bigger map', () => {
    const small = defaultSettings();
    small.map.size = 'small';
    small.factions[0].doctrine = 'bulwark';
    const large = defaultSettings();
    large.map.size = 'large';
    large.factions[0].doctrine = 'bulwark';
    const a = new Game(3, { settings: small, populate: false, autoSpawn: false });
    const b = new Game(3, { settings: large, populate: false, autoSpawn: false });
    expect(bunkersMost(b.ctx, 0)).toBeGreaterThan(bunkersMost(a.ctx, 0));
  });

  it('its engineers set bunkers down out toward the enemy, not at home', () => {
    const s = defaultSettings();
    s.factions[0].doctrine = 'bulwark';
    s.factions[1].doctrine = 'armour';
    const game = new Game(5, { settings: s });
    run(game, 180);
    const home = game.field.baseSites[0];
    const foe = game.field.baseSites[1];
    const mg = buildingsOf(game, 0, 'prefabBunker');
    const guns = buildingsOf(game, 0, 'gunBunker');
    // Both kinds, by turns.
    expect(mg.length).toBeGreaterThan(0);
    expect(guns.length).toBeGreaterThan(0);
    expect(Math.abs(mg.length - guns.length)).toBeLessThanOrEqual(1);
    const bunkers = [...mg, ...guns];
    for (const e of bunkers) {
      const t = game.world.req(e, Transform);
      expect(D.hypot(t.x - home.x, t.z - home.z)).toBeGreaterThan(home.radius);
      // Nearer home than the enemy: the line is set down behind the front.
      expect(D.hypot(t.x - home.x, t.z - home.z)).toBeLessThan(D.hypot(t.x - foe.x, t.z - foe.z));
    }
  }, 60000);
});
