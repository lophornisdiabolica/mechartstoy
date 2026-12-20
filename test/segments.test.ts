import { describe, expect, it } from 'vitest';
import { Ai, Chain, Health, Mover, Segment, Transform } from '../src/game/components';
import { Game } from '../src/game/game';
import { defaultSettings } from '../src/game/settings';
import { spawnUnit } from '../src/game/spawn';
import { applyDamage } from '../src/game/systems/projectiles';
import { UNIT_DEFS, UnitDef } from '../src/game/units';
import { countByCategory } from '../src/game/caps';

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

  it('with promote (a Land-train), the next car takes over as the front and the rest stay where they are', () => {
    const { game, head, ai } = setup(false, { track: true, promote: true });
    const segs = game.world.req(head, Chain).segs.slice();
    // Spread the cars out along x first, as a train in motion.
    const m = game.world.req(head, Mover);
    const hx = game.world.req(head, Transform).x;
    for (let i = 0; i < 6 / DT; i++) {
      m.targetX = hx + 20;
      m.targetZ = 0;
      game.step(DT);
    }
    const before = segs.map((e) => game.world.req(e, Transform).x);
    game.world.add(head, Ai, ai);
    applyDamage(game.world, game.ctx, head, 10000);
    game.step(DT);
    const front = segs[0];
    expect(game.world.has(front, Segment)).toBe(false);
    expect(game.world.has(front, Ai)).toBe(true);
    const chain = game.world.req(front, Chain);
    expect(chain.segs).toEqual(segs.slice(1));
    expect(chain.track && chain.promote).toBe(true);
    for (const s of segs.slice(1)) expect(game.world.req(s, Segment).head).toBe(front);
    // Nobody closes up on the new front: each car is still about where it was.
    segs.forEach((e, k) => expect(Math.abs(game.world.req(e, Transform).x - before[k])).toBeLessThan(0.5));
  });

  it('a Land-train never folds into itself, and what is left of it takes its share of the super slot', () => {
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
    // The super slot: the lead, then the car that takes over from it.
    expect(countByCategory(game.world, game.ctx.sides.count)[0].super).toBe(1);
    game.world.add(head, Ai, ai);
    applyDamage(game.world, game.ctx, head, 100000);
    game.step(DT);
    game.step(DT);
    // Two cars of three left: two thirds of the slot, so the next can be started (slower while they run).
    const counts = countByCategory(game.world, game.ctx.sides.count)[0];
    expect(counts.super).toBeCloseTo(2 / 3);
    expect(counts.remnant).toBeCloseTo(2 / 3);
    expect(counts.vehicle).toBe(0);
    expect(game.world.has(segs[0], Ai)).toBe(true);
  });
});
