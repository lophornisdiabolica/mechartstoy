import { describe, expect, it } from 'vitest';
import { Ai, Health, Transform } from '../src/game/components';
import { Game } from '../src/game/game';
import { defaultSettings } from '../src/game/settings';
import { spawnUnit } from '../src/game/spawn';
import { chainArcs, discharge } from '../src/game/tempest';
import { UNIT_DEFS } from '../src/game/units';

/* Tempest: arcs jump between enemies, further over wet ground; wet ground puts out fire (see tempest.ts). */

const DT = 1 / 30;

function setup() {
  const game = new Game(4, { settings: defaultSettings(), populate: false, autoSpawn: false });
  let x = -20;
  while (!game.ctx.nav.fitsAt(x, 0, 8) || game.field.isWater(x, 0) || game.field.isWater(x + 12, 0)) x += 2;
  return { game, x };
}

function trooperAt(game: Game, x: number, z: number) {
  const e = spawnUnit(game.world, game.ctx, UNIT_DEFS.trooper, 1, x, z);
  game.world.remove(e, Ai);
  return e;
}

describe('Tempest', () => {
  it('an arc jumps on to enemies close by, weaker each time, and further over wet ground', () => {
    const { game, x } = setup();
    const w = UNIT_DEFS.arcTank.weapon;
    const a = trooperAt(game, x, 0);
    const b = trooperAt(game, x + 3, 0);
    // Too far for a dry jump (4.5), near enough for a wet one (9).
    const c = trooperAt(game, x + 9, 0);
    game.step(DT);
    const by = { source: 'arcTank', faction: 0, weapon: w.name };
    chainArcs(game.world, game.ctx, a, w, by, new Set([a]));
    const hurt = (e: number) => game.world.req(e, Health).max - game.world.req(e, Health).hp;
    expect(hurt(b)).toBeGreaterThan(0);
    expect(hurt(c)).toBe(0);
    // Soak the ground between them and try again.
    game.ctx.wet.add(x + 6, 0, 4, 5, 0);
    chainArcs(game.world, game.ctx, a, w, by, new Set([a]));
    expect(hurt(c)).toBeGreaterThan(0);
  });

  it('a jump through the wet uses up only half a jump', () => {
    const { game, x } = setup();
    const w = UNIT_DEFS.arcTank.weapon;
    const jumps = w.arcs!.jumps;
    const row = (z: number) => Array.from({ length: jumps * 2 + 3 }, (_, k) => trooperAt(game, x + k * 0.6, z));
    const dry = row(-6);
    const wet = row(6);
    game.ctx.wet.add(x + 4, 6, 7, 5, 0);
    game.step(DT);
    const by = { source: 'arcTank', faction: 0, weapon: w.name };
    const hurt = (es: number[]) => es.filter((e) => game.world.req(e, Health).hp < game.world.req(e, Health).max).length;
    chainArcs(game.world, game.ctx, dry[0], w, by, new Set([dry[0]]));
    chainArcs(game.world, game.ctx, wet[0], w, by, new Set([wet[0]]));
    expect(hurt(dry)).toBe(jumps);
    expect(hurt(wet)).toBe(jumps * 2);
  });

  it('the Thunderhead never hangs in the air: it flies on, circling', () => {
    const { game, x } = setup();
    const e = spawnUnit(game.world, game.ctx, UNIT_DEFS.thunderhead, 0, x, 0);
    const t = game.world.req(e, Transform);
    let least = Infinity;
    let last = { x: t.x, z: t.z };
    for (let i = 0; i < 10 / DT; i++) {
      game.step(DT);
      least = Math.min(least, Math.hypot(t.x - last.x, t.z - last.z) / DT);
      last = { x: t.x, z: t.z };
    }
    expect(least).toBeGreaterThan(UNIT_DEFS.thunderhead.speed * 0.5);
    // Round and round near where it was: not off across the map.
    expect(Math.hypot(t.x - x, t.z)).toBeLessThan(25);
  });

  it('a capacitor spider that fires lets its bolts out from its terminals, drawn like any arc', () => {
    const { game, x } = setup();
    const spider = spawnUnit(game.world, game.ctx, UNIT_DEFS.capacitorSpider, 0, x, 0);
    game.world.remove(spider, Ai);
    trooperAt(game, x + 4, 0);
    const arcs: { fy: number }[] = [];
    game.ctx.events.on('arc', (ev) => arcs.push(ev));
    for (let i = 0; i < 8 / DT && arcs.length === 0; i++) game.step(DT);
    expect(arcs.length).toBeGreaterThan(0);
    // From up on the terminals, not the ground.
    expect(arcs[0].fy).toBeGreaterThan(game.world.req(spider, Transform).y + 1.5);
  });

  it('wet ground puts out fire and dries over time', () => {
    const { game, x } = setup();
    game.ctx.fire.add(x, 0, 2, 3, 1, 'flameTrooper');
    expect(game.ctx.fire.heatAt(x, 0)).toBeGreaterThan(0);
    game.ctx.wet.add(x, 0, 3, 4, 0);
    for (let i = 0; i < 1 / DT; i++) game.step(DT);
    expect(game.ctx.fire.heatAt(x, 0)).toBe(0);
    for (let i = 0; i < 60 / DT; i++) game.step(DT);
    expect(game.ctx.wet.at(x, 0)).toBe(0);
  });

  it('the hose truck soaks the ground round what it aims at', () => {
    const { game, x } = setup();
    const truck = spawnUnit(game.world, game.ctx, UNIT_DEFS.hoseTruck, 0, x, 0);
    game.world.remove(truck, Ai);
    trooperAt(game, x + 9, 0);
    for (let i = 0; i < 6 / DT; i++) game.step(DT);
    expect(game.ctx.wet.count).toBeGreaterThan(0);
  });

  it('the Thunderhead keeps over its army rather than going after an enemy the army is nowhere near', () => {
    const { game, x } = setup();
    const tank = spawnUnit(game.world, game.ctx, UNIT_DEFS.tank, 0, x - 10, 0);
    const storm = spawnUnit(game.world, game.ctx, UNIT_DEFS.thunderhead, 0, x, 0);
    // In the Thunderhead's sight, out of the tank's.
    const enemy = spawnUnit(game.world, game.ctx, UNIT_DEFS.heavyTank, 1, x + 18, 0);
    game.world.remove(enemy, Ai);
    for (let i = 0; i < 10 / DT; i++) game.step(DT);
    const at = (e: number) => game.world.req(e, Transform);
    const gap = Math.hypot(at(storm).x - at(tank).x, at(storm).z - at(tank).z);
    expect(gap).toBeLessThan(7);
  });

  it("the capacitor spider's discharge strikes every enemy round it, further out over the wet", () => {
    const { game, x } = setup();
    const w = UNIT_DEFS.capacitorSpider.weapon;
    const near = [trooperAt(game, x + 3, 0), trooperAt(game, x - 4, 1), trooperAt(game, x + 1, -5)];
    const far = trooperAt(game, x + 9, 0);
    game.step(DT);
    const hurt = (e: number) => game.world.req(e, Health).max - game.world.req(e, Health).hp;
    const by = { source: 'capacitorSpider', faction: 0, weapon: w.name };
    discharge(game.world, game.ctx, x, 0, { x, y: 2, z: 0 }, w, by);
    for (const e of near) expect(hurt(e)).toBeGreaterThan(0);
    expect(hurt(far)).toBe(0);
    game.ctx.wet.add(x + 9, 0, 2, 5, 0);
    discharge(game.world, game.ctx, x, 0, { x, y: 2, z: 0 }, w, by);
    expect(hurt(far)).toBeGreaterThan(0);
  });

  it('a shot-down Thunderhead glides on a long way before it crashes', async () => {
    const { Falling } = await import('../src/game/components');
    const { game, x } = setup();
    const e = spawnUnit(game.world, game.ctx, UNIT_DEFS.thunderhead, 0, x, 0);
    game.world.remove(e, Ai);
    const t = game.world.req(e, Transform);
    const x0 = t.x;
    const z0 = t.z;
    game.world.req(e, Health).hp = 0;
    for (let i = 0; i < 3 * 30; i++) game.step(1 / 30);
    // Still in the air after 3 seconds, and well on from where it was hit.
    expect(game.world.has(e, Falling)).toBe(true);
    expect(Math.hypot(t.x - x0, t.z - z0)).toBeGreaterThan(8);
  });
});
