import { describe, expect, it } from 'vitest';
import { Ai, Health } from '../src/game/components';
import { Game } from '../src/game/game';
import { LIT } from '../src/game/fire';
import { FROZEN } from '../src/game/frost';
import { defaultSettings } from '../src/game/settings';
import { spawnUnit } from '../src/game/spawn';
import { UNIT_DEFS } from '../src/game/units';
import { VINE_REACH } from '../src/game/reactions';

/* Ground reactions: steam, vines as fuel, watered vines, hard ice (see reactions.ts). */

const DT = 1 / 30;

function setup(reactions = true, rules?: string) {
  const settings = defaultSettings();
  settings.map.reactions = reactions;
  settings.map.reactionRules = rules;
  const game = new Game(4, { settings, populate: false, autoSpawn: false });
  let x = -20;
  while (!game.ctx.nav.fitsAt(x, 0, 8) || game.field.isWater(x, 0) || game.field.isWater(x + 12, 0)) x += 2;
  return { game, x };
}

function run(game: Game, seconds: number) {
  for (let t = 0; t < seconds; t += DT) game.step(DT);
}

describe('Ground reactions', () => {
  it('fire on wet ground boils into steam that scalds the fire side’s enemies', () => {
    const { game, x } = setup();
    const e = spawnUnit(game.world, game.ctx, UNIT_DEFS.trooper, 1, x, 0);
    game.world.remove(e, Ai);
    game.ctx.wet.add(x, 0, 2, 6, 1);
    let steamed = 0;
    game.ctx.events.on('steam', () => steamed++);
    game.ctx.fire.add(x, 0, 1, 1, 0, 'flameTrooper');
    game.step(DT);
    expect(steamed).toBeGreaterThan(0);
    expect(game.ctx.fire.heatAt(x, 0)).toBe(0);
    run(game, 1);
    const h = game.world.req(e, Health);
    expect(h.hp).toBeLessThan(h.max);
  });

  it('fire runs along tangle as the fire side’s fire', () => {
    const { game, x } = setup();
    game.ctx.tangle.add(x + 4, 0, 5, 4, 1);
    game.ctx.fire.add(x, 0, 0.5, 1, 0, 'flameTrooper');
    run(game, 4);
    expect(game.ctx.fire.heatAt(x + 6, 0)).toBeGreaterThan(LIT);
    // Off, the tangle just burns away where the fire is, and the fire goes nowhere.
    const off = setup(false);
    off.game.ctx.tangle.add(off.x + 4, 0, 5, 4, 1);
    off.game.ctx.fire.add(off.x, 0, 0.5, 1, 0, 'flameTrooper');
    run(off.game, 4);
    expect(off.game.ctx.fire.heatAt(off.x + 6, 0)).toBe(0);
  });

  it('watered tangle grows thick instead of withering, and creeps over the wet', () => {
    const { game, x } = setup();
    game.ctx.wet.add(x, 0, 4, 10, 1);
    game.ctx.tangle.add(x, 0, 0.5, 2, 1);
    run(game, 6);
    expect(game.ctx.tangle.at(x, 0)).toBeGreaterThan(4);
    expect(game.ctx.tangle.at(x + 1.5, 0)).toBeGreaterThan(FROZEN);
    const off = setup(false);
    off.game.ctx.wet.add(off.x, 0, 4, 10, 1);
    off.game.ctx.tangle.add(off.x, 0, 0.5, 2, 1);
    run(off.game, 6);
    expect(off.game.ctx.tangle.at(off.x, 0)).toBe(0);
  });

  it('frost on wet ground freezes into ice that outlasts frost on dry ground', () => {
    const { game, x } = setup();
    game.ctx.wet.add(x, 0, 1, 8, 1);
    game.ctx.frost.add(x, 0, 1, 2, 1);
    game.ctx.frost.add(x + 6, 0, 1, 2, 1);
    run(game, 8);
    expect(game.ctx.frost.at(x + 6, 0)).toBe(0);
    expect(game.ctx.frost.at(x, 0)).toBeGreaterThan(FROZEN);
  });

  it('plays just the rules named, and counts what each did', () => {
    // Everything but steam: fire on wet ground just goes out, and nothing boils.
    const { game, x } = setup(true, 'fwi');
    game.ctx.wet.add(x, 0, 2, 6, 1);
    game.ctx.fire.add(x, 0, 1, 1, 0, 'flameTrooper');
    game.ctx.tangle.add(x + 8, 0, 0.5, 2, 1);
    game.ctx.wet.add(x + 8, 0, 1, 6, 1);
    run(game, 1);
    expect(game.ctx.reactionStats.boiled).toBe(0);
    expect(game.ctx.reactionStats.grown).toBeGreaterThan(0);
    const all = setup();
    all.game.ctx.wet.add(all.x, 0, 2, 6, 1);
    all.game.ctx.fire.add(all.x, 0, 1, 1, 0, 'flameTrooper');
    run(all.game, 1);
    expect(all.game.ctx.reactionStats.boiled).toBeGreaterThan(0);
  });

  it('hard ice slows more than frost, and the page learns which cells are hard', () => {
    const { game, x } = setup();
    game.ctx.wet.add(x, 0, 1, 8, 1);
    game.ctx.frost.add(x, 0, 1, 6, 1);
    game.ctx.frost.add(x + 6, 0, 1, 6, 1);
    run(game, 1);
    const hard = game.ctx.frost.paceAt(game.ctx, x, 0, 0);
    const soft = game.ctx.frost.paceAt(game.ctx, x + 6, 0, 0);
    expect(hard).toBeLessThan(soft);
    const page = setup().game.ctx.frost;
    page.apply(game.ctx.frost.snapshot());
    expect(page.hard[page.cellAt(x, 0)]).toBe(1);
    expect(page.hard[page.cellAt(x + 6, 0)]).toBe(0);
    expect(page.at(x, 0)).toBeGreaterThan(FROZEN);
  });

  it('watered vines creep no further than their reach from where they were laid', () => {
    const { game, x } = setup();
    game.ctx.wet.add(x + 6, 0, 9, 12, 1);
    game.ctx.tangle.add(x, 0, 0.5, 4, 1);
    run(game, 20);
    const t = game.ctx.tangle;
    let furthest = 0;
    t.forEach((k, v) => {
      if (v <= 0) return;
      const c = t.center(k);
      furthest = Math.max(furthest, Math.hypot(c.x - x, c.z));
      expect(t.reach[k]).toBeLessThanOrEqual(VINE_REACH);
    });
    expect(furthest).toBeGreaterThan(1.5);
    expect(furthest).toBeLessThan((VINE_REACH + 2) * 1.5);
  });
});
