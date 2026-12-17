import { describe, expect, it } from 'vitest';
import { Ai, Armed, Building, Faction, Health, Mover, Transform } from '../src/game/components';
import { Game } from '../src/game/game';
import { defaultSettings } from '../src/game/settings';
import { spawnUnit } from '../src/game/spawn';
import { UNIT_DEFS } from '../src/game/units';

const DT = 1 / 30;

function run(game: Game, seconds: number): void {
  for (let i = 0; i < seconds / DT; i++) game.step(DT);
}

/** An empty map with side 0 playing Overwatch. */
function emptyGame(seed = 11): Game {
  const s = defaultSettings();
  s.factions[0].doctrine = 'overwatch';
  return new Game(seed, { settings: s, populate: false, autoSpawn: false });
}

/** A unit that stands still and never fires back. */
function dummy(game: Game, id: keyof typeof UNIT_DEFS, faction: number, x: number, z: number): number {
  const e = spawnUnit(game.world, game.ctx, UNIT_DEFS[id], faction, x, z);
  game.world.remove(e, Ai);
  game.world.req(e, Armed).cooldown = Infinity;
  return e;
}

describe('Overwatch: sniper drones and spotters', () => {
  it('a drone fires from far off at what a spotter sees, drawing the spotting line', () => {
    const game = emptyGame();
    const base = game.field.baseSites[0];
    const drone = dummy(game, 'sniperDrone', 0, base.x, base.z);
    game.world.req(drone, Armed).cooldown = 0;
    const tank = dummy(game, 'tank', 1, base.x + 22, base.z);
    game.world.req(tank, Health).hp = game.world.req(tank, Health).max = 1e6;
    run(game, 2);
    // Out of its own sight: nothing to shoot.
    expect(game.world.req(drone, Armed).target).toBe(null);
    const spotter = dummy(game, 'spotter', 0, base.x + 12, base.z);
    let lines = 0;
    game.events.on('spotted', (s) => s.faction === 0 && lines++);
    run(game, 6);
    expect(game.world.req(drone, Armed).target).toBe(tank);
    expect(game.world.req(drone, Armed).spotter).toBe(spotter);
    expect(lines).toBeGreaterThan(0);
    // The spotter gone, the drone loses its mark.
    game.world.destroy(spotter);
    run(game, 1);
    expect(game.world.req(drone, Armed).target).toBe(null);
  });

  it('flies higher than other aircraft and hangs still while it shoots', () => {
    const game = emptyGame();
    const base = game.field.baseSites[0];
    const drone = spawnUnit(game.world, game.ctx, UNIT_DEFS.sniperDrone, 0, base.x, base.z);
    const scout = spawnUnit(game.world, game.ctx, UNIT_DEFS.scout, 0, base.x, base.z + 4);
    dummy(game, 'spotter', 0, base.x + 8, base.z);
    const tank = dummy(game, 'tank', 1, base.x + 20, base.z);
    game.world.req(tank, Health).hp = game.world.req(tank, Health).max = 1e6;
    run(game, 8);
    const height = (e: number) => game.world.req(e, Transform).y - game.field.surfaceAt(game.world.req(e, Transform).x, game.world.req(e, Transform).z);
    expect(height(drone)).toBeGreaterThan(height(scout) + 2);
    expect(game.world.req(drone, Armed).target).toBe(tank);
    expect(game.world.req(drone, Mover).targetX).toBe(null);
  });

  it('builds a drone loft in its base', () => {
    const s = defaultSettings();
    s.factions[0].doctrine = 'overwatch';
    const game = new Game(4, { settings: s });
    run(game, 15);
    const loft = [...game.world.query(Building, Faction)].find((b) => game.world.req(b, Faction).id === 0 && game.world.req(b, Building).def.id === 'droneLoft');
    expect(loft).toBeDefined();
  }, 30000);
});
