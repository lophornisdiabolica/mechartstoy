import { describe, expect, it } from 'vitest';
import { Health, Pylon, Riding, Transform } from '../src/game/components';
import { Game } from '../src/game/game';
import { defaultSettings } from '../src/game/settings';
import { spawnBuilding, spawnUnit } from '../src/game/spawn';
import { BUILDING_DEFS } from '../src/game/buildings';
import { UNIT_DEFS } from '../src/game/units';

const DT = 1 / 30;

/** Settings with side 0 on Tether (the tether system only runs in a battle with a Tether side). */
function tetherSettings() {
  const s = defaultSettings();
  s.factions[0].doctrine = 'tether';
  return s;
}

/** A straight line of pylons from a cable works, `gap` apart along x, with no one else about. */
function line(game: Game, n: number, gap: number): number[] {
  const x0 = -30;
  const z = 0;
  const nodes = [spawnBuilding(game.world, game.ctx, BUILDING_DEFS.cableWorks, 0, x0, z, 0)];
  for (let k = 1; k <= n; k++) nodes.push(spawnBuilding(game.world, game.ctx, BUILDING_DEFS.pylon, 0, x0 + k * gap, z, 0));
  return nodes;
}

function run(game: Game, seconds: number): void {
  for (let i = 0; i < seconds / DT; i++) game.step(DT);
}

describe('Tether: cables', () => {
  it('pylons hang cables to their neighbours, and a gondola made at the works rides them up in the air', () => {
    const game = new Game(4, { settings: tetherSettings(), populate: false, autoSpawn: false });
    const nodes = line(game, 3, 18);
    run(game, 1);
    // Each pylon links to the ones within a cable's span: the works and pylons down the line.
    expect(game.world.req(nodes[1], Pylon).links).toContain(nodes[0]);
    expect(game.world.req(nodes[1], Pylon).links).toContain(nodes[2]);
    const w = game.world.req(nodes[0], Transform);
    const g = spawnUnit(game.world, game.ctx, UNIT_DEFS.gunGondola, 0, w.x + 2, w.z);
    run(game, 1);
    expect(game.world.has(g, Riding)).toBe(true);
    // With no enemy about it runs out toward the enemy base (east of the map's middle for side 0), along the cables.
    run(game, 12);
    const t = game.world.req(g, Transform);
    expect(t.x).toBeGreaterThan(w.x + 10);
    expect(Math.abs(t.z - w.z)).toBeLessThan(0.5);
    expect(t.y - game.field.surfaceAt(t.x, t.z)).toBeGreaterThan(3);
  });

  it('a pylon that falls drops what hangs on its cables', () => {
    const game = new Game(4, { settings: tetherSettings(), populate: false, autoSpawn: false });
    const nodes = line(game, 2, 18);
    run(game, 1);
    const w = game.world.req(nodes[0], Transform);
    const g = spawnUnit(game.world, game.ctx, UNIT_DEFS.gunGondola, 0, w.x + 2, w.z);
    let fell = 0;
    game.ctx.events.on('cableFell', () => fell++);
    // Once it's out on the first cable, the pylon at its far end goes down.
    for (let i = 0; i < 300 && !(game.world.get(g, Riding)?.a !== game.world.get(g, Riding)?.b); i++) game.step(DT);
    const r = game.world.req(g, Riding);
    expect(r.a).not.toBe(r.b);
    game.world.req(r.b, Health).hp = 0;
    run(game, 1);
    expect(fell).toBe(1);
    expect(game.world.has(g, Riding)).toBe(false);
  });

  it('the works keeps mast trucks, which plant pylons out from the web at spacing', () => {
    const game = new Game(4, { settings: tetherSettings(), populate: false, autoSpawn: false });
    const [works] = line(game, 0, 18);
    run(game, 60);
    const pylons = [...game.world.query(Pylon, Transform)].filter((e) => e !== works);
    expect(pylons.length).toBeGreaterThan(0);
    const pos = [works, ...pylons].map((e) => game.world.req(e, Transform));
    for (let i = 0; i < pos.length; i++) for (let j = i + 1; j < pos.length; j++) expect(Math.hypot(pos[i].x - pos[j].x, pos[i].z - pos[j].z)).toBeGreaterThan(8);
  });
});
