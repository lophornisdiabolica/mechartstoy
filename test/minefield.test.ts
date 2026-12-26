import { describe, expect, it } from 'vitest';
import { Ai, Armed, Health, Mover, Transform } from '../src/game/components';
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
  s.factions[0].doctrine = 'minefield';
  s.map.water = 0;
  return new Game(seed, { settings: s, populate: false, autoSpawn: false });
}

/** A unit that stands still and never fires. */
function dummy(game: Game, id: keyof typeof UNIT_DEFS, faction: number, x: number, z: number): number {
  const e = spawnUnit(game.world, game.ctx, UNIT_DEFS[id], faction, x, z);
  game.world.remove(e, Ai);
  game.world.req(e, Armed).cooldown = Infinity;
  return e;
}

/** An open spot a little way out from side 0's base, where mines can go. */
function openSpot(game: Game): { x: number; z: number } {
  const base = game.field.baseSites[0];
  const mid = { x: (base.x + game.field.baseSites[1].x) / 2, z: (base.z + game.field.baseSites[1].z) / 2 };
  return mid;
}

describe('Minefield: mines and hidden fields', () => {
  it('a mine goes off under an enemy tank and hurts it, but not under a soldier or its own side', () => {
    const game = emptyGame();
    const at = openSpot(game);
    const mines = game.ctx.mines;
    mines.lay(at.x, at.z, 0, null);
    mines.lay(at.x, at.z + 6, 0, null);
    mines.lay(at.x, at.z + 12, 0, null);
    const trooper = dummy(game, 'trooper', 1, at.x, at.z);
    const own = dummy(game, 'tank', 0, at.x, at.z + 6);
    run(game, 0.2);
    expect(mines.count).toBe(3);
    const tank = dummy(game, 'tank', 1, at.x, at.z + 12);
    const hp = game.world.req(tank, Health).hp;
    let blasts = 0;
    game.ctx.events.on('mineBlast', () => blasts++);
    run(game, 0.2);
    expect(blasts).toBe(1);
    expect(mines.count).toBe(2);
    expect(game.world.req(tank, Health).hp).toBeLessThan(hp - 20);
    expect(game.world.req(trooper, Health).hp).toBe(UNIT_DEFS.trooper.hp);
    expect(game.world.req(own, Health).hp).toBe(UNIT_DEFS.tank.hp);
  });

  it('a field is hidden until one of its mines goes off; then the side that found it plans round it', () => {
    const game = emptyGame();
    const at = openSpot(game);
    const mines = game.ctx.mines;
    // A field across the way, mines a couple apart.
    let field: number | null = null;
    for (let k = -4; k <= 4; k++) field = mines.lay(at.x, at.z + k * 1.8, 0, field);
    expect(mines.wary(game.ctx, 1)).toBe(false);
    // An enemy tank drives into it: a mine goes off, and side 1 knows the field from then on.
    const tank = dummy(game, 'tank', 1, at.x, at.z);
    run(game, 0.2);
    expect(mines.wary(game.ctx, 1)).toBe(true);
    expect(mines.wary(game.ctx, 0)).toBe(false);
    game.world.destroy(tank);
    // Another enemy tank sent straight across the field goes round it instead of through it.
    const runner = spawnUnit(game.world, game.ctx, UNIT_DEFS.tank, 1, at.x - 10, at.z);
    game.world.remove(runner, Ai);
    game.world.req(runner, Armed).cooldown = Infinity;
    const m = game.world.req(runner, Mover);
    m.targetX = at.x + 10;
    m.targetZ = at.z;
    let blasts = 0;
    game.ctx.events.on('mineBlast', () => blasts++);
    run(game, 20);
    expect(D2(game.world.req(runner, Transform), { x: at.x + 10, z: at.z })).toBeLessThan(4);
    expect(blasts).toBe(0);
  });

  it('a minelayer near the front lays mines behind it, never on a road', () => {
    const game = emptyGame();
    const at = openSpot(game);
    const layer = spawnUnit(game.world, game.ctx, UNIT_DEFS.mineLayer, 0, at.x, at.z);
    game.world.remove(layer, Ai);
    dummy(game, 'trooper', 1, at.x + 20, at.z);
    const m = game.world.req(layer, Mover);
    m.targetX = at.x;
    m.targetZ = at.z + 15;
    run(game, 12);
    expect(game.ctx.mines.count).toBeGreaterThan(2);
    game.ctx.mines.forEach((_id, mine) => {
      expect(game.field.groundAt(mine.x, mine.z).id).not.toBe('road');
      expect(game.field.deckAt(mine.x, mine.z)).toBeNull();
    });
    expect(game.ctx.mines.count).toBeLessThanOrEqual(game.ctx.mines.cap());
  });

  it('the page gets the mines, and which have been found', () => {
    const game = emptyGame();
    const at = openSpot(game);
    game.ctx.mines.lay(at.x, at.z, 0, null);
    dummy(game, 'tank', 1, at.x + 30, at.z);
    const shown = game.ctx.mines.drawn(game.ctx);
    expect(shown).toHaveLength(1);
    expect(shown[0].flagged).toBe(false);
  });
});

function D2(a: { x: number; z: number }, b: { x: number; z: number }): number {
  return Math.sqrt((a.x - b.x) ** 2 + (a.z - b.z) ** 2);
}
