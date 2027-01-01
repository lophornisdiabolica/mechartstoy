import { describe, expect, it } from 'vitest';
import { Ai, Armed, Health, Transform } from '../src/game/components';
import { Game } from '../src/game/game';
import { defaultSettings } from '../src/game/settings';
import { spawnUnit } from '../src/game/spawn';
import { UNIT_DEFS } from '../src/game/units';
import { chokes, GAS_RULES, Wind } from '../src/game/miasma';
import { DOCTRINES, doctrineUnits } from '../src/game/doctrines';

const DT = 1 / 30;

function run(game: Game, seconds: number): void {
  for (let i = 0; i < seconds / DT; i++) game.step(DT);
}

function emptyGame(seed = 11): Game {
  const s = defaultSettings();
  s.factions[0].doctrine = 'miasma';
  return new Game(seed, { settings: s, populate: false, autoSpawn: false });
}

/** A unit that stands still and never fires. */
function still(game: Game, id: keyof typeof UNIT_DEFS, faction: number, x: number, z: number): number {
  const e = spawnUnit(game.world, game.ctx, UNIT_DEFS[id], faction, x, z);
  game.world.remove(e, Ai);
  game.world.req(e, Armed).cooldown = Infinity;
  return e;
}

/** An open spot between the bases, away from buildings. */
function middle(game: Game): { x: number; z: number } {
  const a = game.field.baseSites[0];
  const b = game.field.baseSites[1];
  return { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
}

describe('Miasma: gas', () => {
  it('chokes soldiers without masks, whatever their side, and nothing else', () => {
    const game = emptyGame();
    const at = middle(game);
    const enemy = still(game, 'trooper', 1, at.x, at.z);
    // A side with no masks of its own (side 2's doctrine isn't Miasma), whose gas it is anyway.
    const own = still(game, 'trooper', 2, at.x + 0.6, at.z);
    const masked = still(game, 'grenadier', 2, at.x - 0.6, at.z);
    const tank = still(game, 'tank', 1, at.x, at.z + 1.2);
    for (let i = 0; i < 8; i++) {
      game.ctx.gas.add(at.x, at.z, 4, 3, 2);
      run(game, 0.5);
    }
    expect(game.world.isAlive(enemy) ? game.world.req(enemy, Health).hp : 0).toBeLessThan(UNIT_DEFS.trooper.hp);
    expect(game.world.isAlive(own) ? game.world.req(own, Health).hp : 0).toBeLessThan(UNIT_DEFS.trooper.hp);
    expect(game.world.req(masked, Health).hp).toBe(UNIT_DEFS.grenadier.hp);
    expect(game.world.req(tank, Health).hp).toBe(UNIT_DEFS.tank.hp);
    expect(game.ctx.gasStats.damage).toBeGreaterThan(0);
  });

  it('robotic and sealed infantry are left alone', () => {
    expect(chokes(UNIT_DEFS.trooper)).toBe(true);
    expect(chokes(UNIT_DEFS.clockTrooper)).toBe(false);
    expect(chokes(UNIT_DEFS.tinSoldier)).toBe(false);
    expect(chokes(UNIT_DEFS.powerSuit)).toBe(false);
    expect(chokes(UNIT_DEFS.tank)).toBe(false);
  });

  it('a choking soldier staggers toward thinner air', () => {
    const game = emptyGame();
    const at = middle(game);
    const e = still(game, 'trooper', 1, at.x, at.z);
    // Gas only to one side of it: it should lurch away from the thick side.
    game.ctx.gas.add(at.x + 1.5, at.z, 2.2, 6, 0);
    const x0 = game.world.req(e, Transform).x;
    run(game, 1.5);
    expect(game.world.req(e, Transform).x).toBeLessThan(x0);
  });

  it('drifts with the wind and fades away', () => {
    const game = emptyGame();
    const at = middle(game);
    game.ctx.gas.add(at.x, at.z, 2, 4, 0);
    const centre = () => {
      let x = 0;
      let z = 0;
      let sum = 0;
      game.ctx.gas.forEach((k, a) => {
        const c = game.ctx.gas.center(k);
        x += c.x * a;
        z += c.z * a;
        sum += a;
      });
      return { x: x / sum, z: z / sum };
    };
    const before = centre();
    run(game, 6);
    const after = centre();
    const wind = new Wind(11).at(3);
    expect((after.x - before.x) * wind.x + (after.z - before.z) * wind.z).toBeGreaterThan(0.5);
    run(game, 60);
    let most = 0;
    game.ctx.gas.forEach((_, a) => (most = Math.max(most, a)));
    expect(most).toBeLessThan(GAS_RULES.holds);
  });

  it("a flame touching a cloud sets it all off at once, hurting the fire's side's enemies", () => {
    const game = emptyGame();
    const at = middle(game);
    const masked = still(game, 'grenadier', 0, at.x + 2, at.z); // side 0's: gas never hurts it, but fire does
    let flashes = 0;
    game.events.on('gasFlash', () => flashes++);
    game.ctx.gas.add(at.x, at.z, 4, 4, 0);
    // Side 1's fire, at one edge of the cloud.
    game.ctx.fire.add(at.x - 3, at.z, 1, 1, 1, 'flameTrooper');
    run(game, 0.2);
    expect(flashes).toBeGreaterThan(10);
    let left = 0;
    game.ctx.gas.forEach((_, a) => (left = Math.max(left, a)));
    expect(left).toBeLessThan(GAS_RULES.holds);
    expect(game.world.isAlive(masked) ? game.world.req(masked, Health).hp : 0).toBeLessThan(UNIT_DEFS.grenadier.hp);
  });

  it('censer walkers pour gas out round them, and a gas mortar leaves a cloud where it lands', () => {
    const game = emptyGame();
    const at = middle(game);
    still(game, 'censerWalker', 0, at.x, at.z);
    run(game, 1.1);
    expect(game.ctx.gas.at(at.x, at.z)).toBeGreaterThan(GAS_RULES.holds);
    const g2 = emptyGame();
    const m = middle(g2);
    spawnUnit(g2.world, g2.ctx, UNIT_DEFS.gasMortar, 0, m.x - 12, m.z);
    still(g2, 'tank', 1, m.x + 4, m.z);
    run(g2, 12);
    expect(g2.ctx.gas.count).toBeGreaterThan(0);
  });

  it("a side that wears masks all round doesn't choke, its borrowed infantry included", () => {
    const game = emptyGame();
    const at = middle(game);
    expect(doctrineUnits(DOCTRINES.miasma)).toContain('atTrooper');
    const own = still(game, 'atTrooper', 0, at.x, at.z);
    const enemy = still(game, 'atTrooper', 1, at.x + 0.6, at.z);
    for (let i = 0; i < 6; i++) {
      game.ctx.gas.add(at.x, at.z, 3, 3, 0);
      run(game, 0.5);
    }
    expect(game.world.req(own, Health).hp).toBe(UNIT_DEFS.atTrooper.hp);
    expect(game.world.isAlive(enemy) ? game.world.req(enemy, Health).hp : 0).toBeLessThan(UNIT_DEFS.atTrooper.hp);
  });
});
