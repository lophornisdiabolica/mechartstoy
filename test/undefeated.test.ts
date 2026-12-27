import { describe, expect, it } from 'vitest';
import { Ai, Armed, Chain, Challenge, Health } from '../src/game/components';
import { Game } from '../src/game/game';
import { defaultSettings } from '../src/game/settings';
import { spawnUnit } from '../src/game/spawn';
import { applyDamage } from '../src/game/systems/projectiles';
import { UNIT_DEFS } from '../src/game/units';

const DT = 1 / 30;

function run(game: Game, seconds: number): void {
  for (let i = 0; i < seconds / DT; i++) game.step(DT);
}

function emptyGame(seed = 11): Game {
  const s = defaultSettings();
  s.factions[0].doctrine = 'undefeated';
  return new Game(seed, { settings: s, populate: false, autoSpawn: false });
}

/** A unit that stands still and never fires. */
function still(game: Game, id: keyof typeof UNIT_DEFS, faction: number, x: number, z: number): number {
  const e = spawnUnit(game.world, game.ctx, UNIT_DEFS[id], faction, x, z);
  game.world.remove(e, Ai);
  game.world.req(e, Armed).cooldown = Infinity;
  return e;
}

/** One of its order: it keeps its mind (only units with one take up a challenge) but never fires. */
function order(game: Game, id: keyof typeof UNIT_DEFS, x: number, z: number): number {
  const e = spawnUnit(game.world, game.ctx, UNIT_DEFS[id], 0, x, z);
  game.world.req(e, Armed).cooldown = Infinity;
  return e;
}

/** When the champion's first challenge comes, after it appears. */
const FIRST = UNIT_DEFS.champion.challenges!.every * 0.25;

describe('The Undefeated: the challenge', () => {
  it('before anything has hurt it, the champion challenges the strongest kind it can see', () => {
    const game = emptyGame();
    const { x, z } = game.field.baseSites[0];
    const champ = still(game, 'champion', 0, x, z);
    still(game, 'buggy', 1, x + 14, z + 4);
    still(game, 'tank', 1, x + 16, z - 4);
    const kinds: string[] = [];
    let flares = 0;
    game.events.on('challenge', (e) => kinds.push(e.kind));
    game.events.on('challenged', () => flares++);
    run(game, FIRST + 1);
    expect(kinds).toEqual(['tank']);
    expect(flares).toBe(1);
    expect(game.world.get(champ, Challenge)?.kind).toBe('tank');
  });

  it('turns on the kind that has hurt it most, and looks for it from past its sight', () => {
    const game = emptyGame();
    const { x, z } = game.field.baseSites[0];
    const champ = spawnUnit(game.world, game.ctx, UNIT_DEFS.champion, 0, x, z);
    game.world.req(champ, Health).hp = 1e6;
    // A tank close by, and a buggy out past the champion's sight that has been shooting it.
    still(game, 'tank', 1, x + 10, z);
    const buggy = still(game, 'buggy', 1, x + UNIT_DEFS.champion.sight + 6, z);
    for (let i = 0; i < 6; i++) applyDamage(game.world, game.ctx, champ, 40, { source: 'buggy', faction: 1 });
    applyDamage(game.world, game.ctx, champ, 40, { source: 'tank', faction: 1 });
    run(game, FIRST + 2);
    expect(game.world.get(champ, Challenge)?.kind).toBe('buggy');
    expect(game.world.req(champ, Armed).target).toBe(buggy);
  });

  it('its order hears it only under a banner: guarding near the champion, going for the challenged further off', () => {
    const game = emptyGame();
    const { x, z } = game.field.baseSites[0];
    const champ = still(game, 'champion', 0, x, z);
    still(game, 'tank', 1, x + 18, z);
    const guard = order(game, 'powerSuit', x - 3, z + 3);
    still(game, 'squire', 0, x - 3, z + 4);
    const far = order(game, 'powerSuit', x - 30, z);
    still(game, 'squire', 0, x - 30, z + 1);
    const alone = order(game, 'powerSuit', x, z - 40);
    run(game, FIRST + 1);
    expect(game.world.get(guard, Challenge)?.guard).toBe(champ);
    expect(game.world.get(far, Challenge)?.kind).toBe('tank');
    expect(game.world.get(far, Challenge)?.guard).toBeUndefined();
    expect(game.world.get(alone, Challenge)).toBeUndefined();
  });

  it('a side with no champion or hall never challenges', () => {
    const game = new Game(11, { settings: defaultSettings(), populate: false, autoSpawn: false });
    const { x, z } = game.field.baseSites[0];
    const suit = order(game, 'powerSuit', x, z);
    still(game, 'squire', 0, x, z + 1);
    const tank = still(game, 'tank', 1, x + 8, z);
    applyDamage(game.world, game.ctx, suit, 20, { source: 'tank', faction: 1 });
    expect(tank).toBeGreaterThan(0);
    run(game, 40);
    expect(game.world.get(suit, Challenge)).toBeUndefined();
  });

  it('a shield walker hauls its bombard cart behind it', () => {
    const game = emptyGame();
    const { x, z } = game.field.baseSites[0];
    const walker = spawnUnit(game.world, game.ctx, UNIT_DEFS.shieldHauler, 0, x, z);
    const chain = game.world.get(walker, Chain);
    expect(chain?.segs.length).toBe(1);
  });
});
