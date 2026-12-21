import { describe, expect, it } from 'vitest';
import { Ai, Chain, Health, Mover, Segment, Transform } from '../src/game/components';
import { Game } from '../src/game/game';
import { defaultSettings } from '../src/game/settings';
import { spawnUnit } from '../src/game/spawn';
import { applyDamage } from '../src/game/systems/projectiles';
import { UNIT_DEFS, UnitDef } from '../src/game/units';
import { countByCategory } from '../src/game/caps';

/** Still a unit in the fight (a wreck lingers as an entity, without Health). */
const standing = (game: Game, e: number) => game.world.isAlive(e) && (game.world.get(e, Health)?.hp ?? 0) > 0;

/* Segmented units: segments follow the front's path, close up, and shed hits (see segments.ts). */

const DT = 1 / 30;

function setup(shed: boolean, more: Partial<NonNullable<UnitDef['chain']>> = {}) {
  const game = new Game(4, { settings: defaultSettings(), populate: false });
  const car: UnitDef = { ...UNIT_DEFS.tank, id: 'tank', capCost: 0 };
  game.ctx.units.tank = car;
  const def: UnitDef = { ...UNIT_DEFS.tank, chain: { cars: ['tank'], count: 4, spacing: 3, shed, ...more } };
  // Open ground in the middle of the map, driving along x.
  const z = 0;
  let x = -20;
  while (!game.ctx.nav.fitsAt(x, z, 4) || game.field.isWater(x, z)) x += 2;
  const head = spawnUnit(game.world, game.ctx, def, 0, x, z);
  const ai = { ...game.world.req(head, Ai) };
  game.world.remove(head, Ai);
  return { game, head, x, z, ai };
}

describe('segmented units', () => {
  it('segments pay out behind the front and follow its path', () => {
    const { game, head, x, z } = setup(true);
    const segs = game.world.req(head, Chain).segs;
    expect(segs.length).toBe(4);
    for (const s of segs) expect(game.world.has(s, Segment)).toBe(true);
    // The segments take no cap.
    expect(countByCategory(game.world, game.ctx.sides.count)[0].vehicle).toBe(1);
    const m = game.world.req(head, Mover);
    for (let i = 0; i < 8 / DT; i++) {
      m.targetX = x + 30;
      m.targetZ = z;
      game.step(DT);
    }
    const ht = game.world.req(head, Transform);
    expect(ht.x).toBeGreaterThan(x + 12);
    let ax = ht.x;
    for (const s of segs) {
      const t = game.world.req(s, Transform);
      expect(t.x).toBeLessThan(ax);
      expect(ax - t.x).toBeGreaterThan(2);
      expect(ax - t.x).toBeLessThan(4.5);
      ax = t.x;
    }
  });

  it('a front that sheds passes hits to its last segment', () => {
    const { game, head } = setup(true);
    const segs = game.world.req(head, Chain).segs.slice();
    applyDamage(game.world, game.ctx, head, 10000);
    expect(game.world.req(head, Health).hp).toBeGreaterThan(0);
    expect(game.world.get(segs[3], Health)!.hp).toBeLessThanOrEqual(0);
    game.step(DT);
    expect(game.world.req(head, Chain).segs.length).toBe(3);
  });

  it('without shedding, the segments stop once the front is gone', () => {
    const { game, head } = setup(false);
    const segs = game.world.req(head, Chain).segs.slice();
    applyDamage(game.world, game.ctx, head, 10000);
    game.step(DT);
    for (const s of segs) {
      expect(game.world.isAlive(s)).toBe(true);
      expect(game.world.has(s, Segment)).toBe(false);
    }
  });

  it('with perish (a Land-train), the cars go with the front', () => {
    const { game, head } = setup(false, { track: true, perish: true });
    const segs = game.world.req(head, Chain).segs.slice();
    applyDamage(game.world, game.ctx, head, 10000);
    for (let i = 0; i < 3; i++) game.step(DT);
    for (const e of [head, ...segs]) expect(standing(game, e)).toBe(false);
  });

  it('a Land-train never folds into itself, takes the super slot by the car, and is lost with its lead car', () => {
    const game = new Game(4, { settings: defaultSettings(), populate: false });
    const def = game.ctx.units.landTrain;
    let x = -20;
    while (!game.ctx.nav.fitsAt(x, 0, 5) || game.field.isWater(x, 0)) x += 2;
    const head = spawnUnit(game.world, game.ctx, def, 0, x, 0);
    const ai = { ...game.world.req(head, Ai) };
    game.world.remove(head, Ai);
    const segs = game.world.req(head, Chain).segs.slice();
    const m = game.world.req(head, Mover);
    const spacing = def.chain!.spacing;
    // Out along x, then hard round and back: every car stays a coupling's length from the one in front.
    let closest = Infinity;
    for (let i = 0; i < 16 / DT; i++) {
      const back = i * DT > 6;
      m.targetX = back ? x - 10 : x + 20;
      m.targetZ = back ? 6 : 0;
      game.step(DT);
      if (i * DT < 3) continue;
      let ahead = game.world.req(head, Transform);
      for (const s of segs) {
        const t = game.world.req(s, Transform);
        closest = Math.min(closest, Math.hypot(t.x - ahead.x, t.z - ahead.z));
        ahead = t;
      }
    }
    expect(closest).toBeGreaterThan(spacing * 0.9);
    // The super slot, by the car: a whole train takes all of it.
    expect(countByCategory(game.world, game.ctx.sides.count)[0].super).toBe(1);
    // Lose the tail car: two thirds of the slot, so the next can be started (slower while this runs).
    applyDamage(game.world, game.ctx, segs[1], 100000);
    game.step(DT);
    game.step(DT);
    const counts = countByCategory(game.world, game.ctx.sides.count)[0];
    expect(counts.super).toBeCloseTo(2 / 3);
    expect(counts.remnant).toBeCloseTo(2 / 3);
    expect(counts.vehicle).toBe(0);
    // Lose the lead and the rocket car goes with it.
    game.world.add(head, Ai, ai);
    applyDamage(game.world, game.ctx, head, 100000);
    for (let i = 0; i < 3; i++) game.step(DT);
    expect(standing(game, segs[0])).toBe(false);
    expect(countByCategory(game.world, game.ctx.sides.count)[0].super).toBe(0);
  });
});
