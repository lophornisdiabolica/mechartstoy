import { describe, expect, it } from 'vitest';
import { Ai, Armed, Building, Faction, Health, Plate, Transform } from '../src/game/components';
import { REST } from '../src/game/breacher';
import { Game } from '../src/game/game';
import { defaultSettings } from '../src/game/settings';
import { spawnUnit } from '../src/game/spawn';
import { UNIT_DEFS } from '../src/game/units';

const DT = 1 / 30;

function run(game: Game, seconds: number): void {
  for (let i = 0; i < seconds / DT; i++) game.step(DT);
}

function emptyGame(seed = 11): Game {
  const s = defaultSettings();
  return new Game(seed, { settings: s, populate: false, autoSpawn: false });
}

/** A target that stands still and never fires back. */
function dummy(game: Game, id: keyof typeof UNIT_DEFS, faction: number, x: number, z: number): number {
  const e = spawnUnit(game.world, game.ctx, UNIT_DEFS[id], faction, x, z);
  game.world.remove(e, Ai);
  game.world.req(e, Armed).cooldown = Infinity;
  return e;
}

/** A shotgun tank held in place, firing at what's in front of it. */
function gun(game: Game, x: number, z: number): number {
  const e = spawnUnit(game.world, game.ctx, UNIT_DEFS.shotgunTank, 0, x, z);
  game.world.remove(e, Ai);
  return e;
}

describe('Breacher: shotguns', () => {
  {
    it('hurts a bunch of infantry and a tank, never its own side', () => {
      const game = emptyGame();
      const base = game.field.baseSites[0];
      gun(game, base.x, base.z);
      const foes = [0, 1, 2].map((k) => dummy(game, 'trooper', 1, base.x + 5, base.z + (k - 1) * 0.7));
      const friend = dummy(game, 'trooper', 0, base.x + 4.5, base.z + 1.2);
      run(game, 4);
      const hurt = foes.filter((f) => !game.world.isAlive(f) || game.world.req(f, Health).hp < UNIT_DEFS.trooper.hp).length;
      expect(hurt).toBeGreaterThanOrEqual(2);
      expect(game.world.req(friend, Health).hp).toBe(UNIT_DEFS.trooper.hp);

      const game2 = emptyGame();
      gun(game2, base.x, base.z);
      const tank = dummy(game2, 'tank', 1, base.x + 6, base.z);
      run(game2, 6);
      expect(game2.world.req(tank, Health).hp).toBeLessThan(UNIT_DEFS.tank.hp * 0.85);
    });
  }

  it("lands fewer pellets at long range than close up", () => {
    const hits = (gap: number) => {
      const game = emptyGame();
      const base = game.field.baseSites[0];
      gun(game, base.x, base.z);
      const t = dummy(game, 'trooper', 1, base.x + gap, base.z);
      game.world.req(t, Health).hp = game.world.req(t, Health).max = 1e6;
      run(game, 10);
      return 1e6 - game.world.req(t, Health).hp;
    };
    expect(hits(3)).toBeGreaterThan(hits(8.5) * 1.5);
  });
});

describe('Breacher: breachers', () => {
  it('walk in to demolition-charge range, not just shotgun range', () => {
    const game = emptyGame();
    const base = game.field.baseSites[0];
    const b = spawnUnit(game.world, game.ctx, UNIT_DEFS.breacher, 0, base.x, base.z);
    const t = dummy(game, 'tank', 1, base.x + 12, base.z);
    game.world.req(t, Health).hp = game.world.req(t, Health).max = 1e6;
    run(game, 15);
    const bt = game.world.req(b, Transform);
    const tt = game.world.req(t, Transform);
    expect(Math.hypot(bt.x - tt.x, bt.z - tt.z)).toBeLessThan(UNIT_DEFS.breacher.weapon.range);
  });
});

describe('Breacher: shield walkers', () => {
  it('the shield soaks fire from in front until it breaks, and comes back only once mended to full', () => {
    const game = emptyGame();
    const base = game.field.baseSites[0];
    const walker = dummy(game, 'shieldWalker', 0, base.x, base.z);
    const tank = spawnUnit(game.world, game.ctx, UNIT_DEFS.tank, 1, base.x + 10, base.z);
    game.world.remove(tank, Ai);
    let blocked = 0;
    game.events.on('blocked', () => blocked++);
    run(game, 40);
    expect(blocked).toBeGreaterThan(0);
    const plate = game.world.req(walker, Plate);
    expect(plate.broken).toBe(true);
    // Out of the fight and hurt: still broken.
    game.world.destroy(tank);
    run(game, REST + 2);
    expect(game.world.req(walker, Plate).broken).toBe(true);
    // Mended to full and rested: back.
    const h = game.world.req(walker, Health);
    h.hp = h.max;
    run(game, REST + 2);
    expect(game.world.req(walker, Plate).broken).toBe(false);
    expect(game.world.req(walker, Plate).hp).toBe(UNIT_DEFS.shieldWalker.frontShield.hp);
  });

  it('builds a precinct house in its base', () => {
    const s = defaultSettings();
    s.factions[0].doctrine = 'breacher';
    const game = new Game(4, { settings: s });
    run(game, 15);
    const hall = [...game.world.query(Building, Faction)].find((b) => game.world.req(b, Faction).id === 0 && game.world.req(b, Building).def.id === 'precinct');
    expect(hall).toBeDefined();
  }, 30000);
});
