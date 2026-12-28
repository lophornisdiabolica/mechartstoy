import { describe, expect, it } from 'vitest';
import { Ai, Armed, Health, Plated, Racks, Renderable } from '../src/game/components';
import { Game } from '../src/game/game';
import { defaultSettings } from '../src/game/settings';
import { spawnUnit } from '../src/game/spawn';
import { UNIT_DEFS } from '../src/game/units';
import { applyDamage } from '../src/game/systems/projectiles';
import { GUARDS, LESSON_KILLS, PLATED_SHARE, archiveOf, plating, resolveEntry } from '../src/game/overseer';
import { canBuild, countByCategory } from '../src/game/caps';

const DT = 1 / 30;

function run(game: Game, seconds: number): void {
  for (let i = 0; i < seconds / DT; i++) game.step(DT);
}

function emptyGame(seed = 11): Game {
  const s = defaultSettings();
  s.factions[0].doctrine = 'overseer';
  return new Game(seed, { settings: s, populate: false, autoSpawn: false });
}

/** A unit that stands still and never fires. */
function still(game: Game, id: keyof typeof UNIT_DEFS, faction: number, x: number, z: number): number {
  const e = spawnUnit(game.world, game.ctx, UNIT_DEFS[id], faction, x, z);
  game.world.remove(e, Ai);
  game.world.req(e, Armed).cooldown = Infinity;
  return e;
}

const CANNON = { source: 'tank', faction: 1, weapon: UNIT_DEFS.tank.weapon.name };
const RIFLE = { source: 'trooper', faction: 1, weapon: UNIT_DEFS.trooper.weapon.name };

/** Kill `n` drones of side 0 at (x, z) with `by`. */
function killDrones(game: Game, n: number, x: number, z: number, by: typeof CANNON): void {
  for (let i = 0; i < n; i++) {
    const d = still(game, 'needleDrone', 0, x + i, z);
    applyDamage(game.world, game.ctx, d, 10000, by);
    run(game, 0.2);
  }
}

describe('Overseer: an archive that learns', () => {
  it('an archivist studies drones killed near it, and later drones come out plated against that tag', () => {
    const game = emptyGame();
    const base = game.field.baseSites[0];
    still(game, 'archivist', 0, base.x, base.z);
    let beams = 0;
    game.events.on('studied', () => beams++);
    killDrones(game, LESSON_KILLS - 1, base.x + 4, base.z, CANNON);
    expect(beams).toBe(LESSON_KILLS - 1);
    expect(plating(game.ctx, 0)).toBe(null);
    killDrones(game, 1, base.x + 4, base.z, CANNON);
    expect(plating(game.ctx, 0)).toBe('blast');

    const plated = still(game, 'needleDrone', 0, base.x + 6, base.z);
    expect(game.world.get(plated, Plated)?.tag).toBe('blast');
    expect(game.world.req(plated, Renderable).model).toBe('needleDrone:blast');
    // Shells do PLATED_SHARE of their damage to it; rifles their full damage.
    const h = game.world.req(plated, Health);
    applyDamage(game.world, game.ctx, plated, 20, CANNON);
    expect(h.max - h.hp).toBeCloseTo(Math.max(20 * PLATED_SHARE - h.armor, 20 * PLATED_SHARE * 0.1));
    const before = h.hp;
    applyDamage(game.world, game.ctx, plated, 20, RIFLE);
    expect(before - h.hp).toBeCloseTo(20 - h.armor);
  });

  it('learns nothing from a drone that dies with no studier near', () => {
    const game = emptyGame();
    const base = game.field.baseSites[0];
    still(game, 'archivist', 0, base.x, base.z);
    let beams = 0;
    game.events.on('studied', () => beams++);
    killDrones(game, LESSON_KILLS + 1, base.x + 40, base.z, CANNON);
    expect(beams).toBe(0);
    expect(plating(game.ctx, 0)).toBe(null);
  });

  it('the core walker wears the racks, and forgets a lesson for every sixth of its health shot away', () => {
    const game = emptyGame();
    const base = game.field.baseSites[0];
    const core = still(game, 'archiveCore', 0, base.x, base.z);
    killDrones(game, LESSON_KILLS, base.x + 4, base.z, RIFLE);
    run(game, 0.1);
    const racks = game.world.req(core, Racks);
    expect(racks.lit).toBe('k-----');
    expect(plating(game.ctx, 0)).toBe('kinetic');
    const h = game.world.req(core, Health);
    applyDamage(game.world, game.ctx, core, h.max / 6 + h.armor + 1, CANNON, 1);
    expect(game.world.req(core, Racks).lit).toBe('x-----');
    expect(plating(game.ctx, 0)).toBe(null);
  });

  it('fields grey copies of what it has fought, and its own units in its colours', () => {
    const game = emptyGame();
    const base = game.field.baseSites[0];
    const jammer = still(game, 'jammer', 0, base.x, base.z);
    const archivist = still(game, 'archivist', 0, base.x + 3, base.z);
    expect(game.world.req(jammer, Renderable).grey).toBe(true);
    expect(game.world.req(archivist, Renderable).grey).toBeUndefined();
    // Before it has met anything, a copy entry is its own fallback.
    const entry = { unit: 'tank' as const, weight: 1, count: 1, pick: 'copy' as const };
    expect(resolveEntry(game.world, game.ctx, 0, entry).unit).toBe('tank');
    // Hurt by a hack van, it copies that.
    applyDamage(game.world, game.ctx, archivist, 5, { source: 'hackVan', faction: 1, weapon: UNIT_DEFS.hackVan.weapon.name });
    run(game, 0.1);
    expect(resolveEntry(game.world, game.ctx, 0, entry).unit).toBe('hackVan');
  });

  it('prints lance drones against an army of vehicles', () => {
    const game = emptyGame();
    const enemy = game.field.baseSites[1];
    for (let i = 0; i < 12; i++) still(game, 'tank', 1, enemy.x + (i % 4) * 3, enemy.z + Math.floor(i / 4) * 3);
    const entry = { unit: 'needleDrone' as const, weight: 1, count: 3, pick: 'drone' as const };
    const picks = Array.from({ length: 40 }, () => resolveEntry(game.world, game.ctx, 0, entry).unit);
    expect(picks.filter((u) => u === 'lanceDrone').length).toBeGreaterThan(30);
    expect(picks).not.toContain('ringDrone');
  });

  it('builds every kind of curator, leaning toward the ones that answer its lessons', () => {
    const game = emptyGame();
    const entry = { unit: 'domeCurator' as const, weight: 1, count: 1, pick: 'guard' as const };
    const tally = () => {
      const picks = Array.from({ length: 300 }, () => resolveEntry(game.world, game.ctx, 0, entry).unit);
      return GUARDS.map((g) => picks.filter((u) => u === g.unit).length);
    };
    // With nothing learned, each kind is about as likely.
    for (const n of tally()) expect(n).toBeGreaterThan(60);
    // Four racks of energy lessons: glitter curators lean ahead, but the others still come.
    const a = archiveOf(game.ctx, 0);
    for (let i = 0; i < 4; i++) a.lessons[i] = 'energy';
    const [dome, screen, glitter] = tally();
    expect(glitter).toBeGreaterThan(dome + screen);
    expect(dome).toBeGreaterThan(15);
    expect(screen).toBeGreaterThan(15);
  });

  it('keeps its archivists to a small cap of their own, outside the vehicle cap', () => {
    const game = emptyGame();
    const base = game.field.baseSites[0];
    const def = game.ctx.units.archivist;
    for (let i = 0; i < 3; i++) still(game, 'archivist', 0, base.x + i * 2, base.z);
    const counts = countByCategory(game.world, 2);
    expect(counts[0].vehicle).toBe(0);
    expect(canBuild(game.ctx, counts, 0, def)).toBe(false);
    expect(canBuild(game.ctx, counts, 0, game.ctx.units.domeCurator)).toBe(true);
  });
});
