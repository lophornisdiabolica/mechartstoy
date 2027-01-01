import { describe, expect, it } from 'vitest';
import { Ai, Health, Linked, Transform } from '../src/game/components';
import { Game } from '../src/game/game';
import { chainOf, crownFull, LINK_TICK, MOST_IN_CHAIN, SNAP } from '../src/game/lattice';
import { defaultSettings } from '../src/game/settings';
import { spawnUnit } from '../src/game/spawn';
import { applyDamage, damageThrough } from '../src/game/systems/projectiles';
import { UNIT_DEFS } from '../src/game/units';

const DT = 1 / 30;

function emptyGame(seed = 5): Game {
  const s = defaultSettings();
  s.factions[0].doctrine = 'lattice';
  s.factions[1].doctrine = 'armour';
  return new Game(seed, { settings: s, populate: false, autoSpawn: false });
}

/** A unit that stands where it is (no AI). */
function still(game: Game, id: keyof typeof UNIT_DEFS, faction: number, x: number, z: number): number {
  const e = spawnUnit(game.world, game.ctx, UNIT_DEFS[id], faction, x, z);
  game.world.remove(e, Ai);
  return e;
}

function settle(game: Game, seconds = LINK_TICK * 2): void {
  for (let i = 0; i < seconds / DT; i++) game.step(DT);
}

const links = (game: Game, e: number) => game.world.get(e, Linked)?.to ?? [];

describe('Lattice: threads that share the hits', () => {
  it('units link to their nearest neighbours, as many as each holds, and only their own side', () => {
    const game = emptyGame();
    const a = still(game, 'nodeTank', 0, 0, 0);
    const b = still(game, 'nodeTank', 0, 6, 0);
    const c = still(game, 'nodeTank', 0, 12, 0);
    const enemy = still(game, 'nodeTank', 1, 0, 6);
    settle(game);
    expect(links(game, a)).toEqual([b]);
    expect([...links(game, b)].sort()).toEqual([a, c].sort());
    expect(links(game, enemy)).toEqual([]);
    expect(chainOf(game.world, a)?.length).toBe(3);
  });

  it('a hit is shared evenly along the chain, after the struck unit\'s armour', () => {
    const game = emptyGame();
    const a = still(game, 'nodeTank', 0, 0, 0);
    const b = still(game, 'nodeTank', 0, 6, 0);
    const c = still(game, 'anchorWalker', 0, 12, 0);
    settle(game);
    const hp = (e: number) => game.world.req(e, Health).hp;
    const before = [a, b, c].map(hp);
    applyDamage(game.world, game.ctx, a, 90);
    const through = damageThrough(90, UNIT_DEFS.nodeTank.armor);
    [a, b, c].forEach((e, i) => expect(before[i] - hp(e)).toBeCloseTo(through / 3, 6));
  });

  it('a thread snaps once its ends are further apart than its reach allows, and joins again when they close up', () => {
    const game = emptyGame();
    const a = still(game, 'nodeTank', 0, 0, 0);
    const b = still(game, 'nodeTank', 0, 8, 0);
    settle(game);
    expect(links(game, a)).toEqual([b]);
    let snaps = 0;
    game.events.on('linkSnapped', () => snaps++);
    const reach = UNIT_DEFS.nodeTank.links!.reach;
    game.world.req(b, Transform).x = reach * SNAP - 0.5;
    settle(game);
    expect(links(game, a)).toEqual([b]);
    game.world.req(b, Transform).x = reach * SNAP + 0.5;
    settle(game);
    expect(links(game, a)).toEqual([]);
    expect(links(game, b)).toEqual([]);
    expect(snaps).toBe(1);
    game.world.req(b, Transform).x = reach - 1;
    settle(game);
    expect(links(game, a)).toEqual([b]);
  });

  it('chains never grow past their limit or loop back on themselves', () => {
    const game = emptyGame();
    const drones = Array.from({ length: 12 }, (_, i) => still(game, 'linkDrone', 0, (i % 4) * 4, Math.floor(i / 4) * 4));
    settle(game, 2);
    for (const d of drones) {
      const chain = chainOf(game.world, d) ?? [d];
      expect(chain.length).toBeLessThanOrEqual(MOST_IN_CHAIN);
      // A tree: one fewer link than units.
      const linkCount = chain.reduce((n, e) => n + links(game, e).length, 0) / 2;
      expect(linkCount).toBe(chain.length - 1);
    }
  });

  it('borrowed vehicles link on a Lattice side; soldiers and other sides\' plain tanks never do', () => {
    const game = emptyGame();
    const a = still(game, 'tank', 0, 0, 0);
    const b = still(game, 'tank', 0, 5, 0);
    const soldier = still(game, 'trooper', 0, 2, 2);
    const theirs = still(game, 'tank', 1, 0, 40);
    const theirs2 = still(game, 'tank', 1, 5, 40);
    settle(game);
    expect(links(game, a)).toEqual([b]);
    expect(links(game, soldier)).toEqual([]);
    expect(links(game, theirs)).toEqual([]);
    expect(links(game, theirs2)).toEqual([]);
  });

  it("the Keystone's crown fills with its chain's hits and its lance fires once it's full", () => {
    const game = emptyGame();
    const key = still(game, 'keystone', 0, 0, 0);
    const node = still(game, 'nodeTank', 0, 8, 0);
    settle(game);
    expect(links(game, key)).toEqual([node]);
    const fill = UNIT_DEFS.keystone.crown!.fill;
    // Hits on the node tank fill the Keystone's crown.
    while (!crownFull(game.world, key)) {
      applyDamage(game.world, game.ctx, node, 60);
      game.world.req(node, Health).hp = UNIT_DEFS.nodeTank.hp;
      game.world.req(key, Health).hp = UNIT_DEFS.keystone.hp;
    }
    expect(game.world.req(key, Linked).crown).toBe(fill);
    // An enemy in reach of the lance: it fires, and the crown empties.
    let lance = 0;
    game.events.on('fired', (e) => {
      if (e.entity === key && e.kind === 'beam') lance++;
    });
    still(game, 'tank', 1, 11, 12);
    settle(game, 6);
    expect(lance).toBe(1);
    expect(game.world.req(key, Linked).crown).toBeLessThan(fill);
  });
});
