import { describe, expect, it } from 'vitest';
import { Ai, Chain, Faction, Health, Mover, Projectile, Segment, Transform } from '../src/game/components';
import { hack } from '../src/game/hacking';
import { patchUnit } from '../src/game/overrides';
import { DEATH_THROES } from '../src/game/myriad';
import { Game } from '../src/game/game';
import { defaultSettings } from '../src/game/settings';
import { spawnUnit } from '../src/game/spawn';
import { applyDamage } from '../src/game/systems/projectiles';
import { UNIT_DEFS } from '../src/game/units';

/* Myriad: death throes (a tech) and the body bridge (see myriad.ts), splitting, and being hacked whole (see segments.ts). */

const DT = 1 / 30;

function openGround(game: Game): { x: number; z: number } {
  for (let x = -30; x < 30; x += 2) if (game.ctx.nav.fitsAt(x, 0, 4) && !game.field.isWater(x, 0)) return { x, z: 0 };
  throw new Error('no open ground');
}

/** Open ground that's flat for 12 round. */
function flatGround(game: Game): { x: number; z: number } {
  const f = game.field;
  for (let z = -40; z <= 40; z += 4) {
    for (let x = -40; x <= 40; x += 4) {
      let flat = game.ctx.nav.fitsAt(x, z, 4) && !f.isWater(x, z);
      for (let a = 0; a < 8 && flat; a++) for (const r of [4, 8, 12]) if (f.slopeAt(x + Math.cos(a) * r, z + Math.sin(a) * r) > 0.15 || f.isWater(x + Math.cos(a) * r, z + Math.sin(a) * r)) flat = false;
      if (flat) return { x, z };
    }
  }
  throw new Error('no flat ground');
}

describe('Myriad', () => {
  it('a dying segment fires one last shell at the nearest enemy', () => {
    const game = new Game(4, { settings: defaultSettings(), populate: false });
    const p = openGround(game);
    // Death throes is a tech: give this battle's segments the shell it gives them.
    game.ctx.units.myriadSegment = patchUnit(game.ctx.units.myriadSegment, DEATH_THROES);
    const head = spawnUnit(game.world, game.ctx, UNIT_DEFS.myriad, 0, p.x, p.z);
    game.world.remove(head, Ai);
    const tank = spawnUnit(game.world, game.ctx, UNIT_DEFS.tank, 1, p.x + 9, p.z);
    game.world.remove(tank, Ai);
    const seg = game.world.req(head, Chain).segs[3];
    const before = new Set(game.world.query(Projectile));
    applyDamage(game.world, game.ctx, seg, 10000);
    // Death, then the throes on the next tick.
    game.step(DT);
    game.step(DT);
    const shells = [...game.world.query(Projectile)].filter((e) => !before.has(e) && game.world.req(e, Projectile).weapon.name === 'Death throes');
    expect(shells.length).toBe(1);
    expect(game.world.req(shells[0], Projectile).target).toBe(tank);
  });

  it('a long myriad lying across water becomes a bridge, and gets up again', () => {
    // A map with water to lie across: find a seed whose middle has a narrow strip of it.
    for (let seed = 1; seed < 40; seed++) {
      const s = defaultSettings();
      s.map.terrain = 'river';
      const game = new Game(seed, { settings: s, populate: false, autoSpawn: false });
      const f = game.field;
      // Along z = 0, a stretch of water 3 to 5 long with dry land either side.
      let from = -1e9;
      let spot: { a: number; b: number } | null = null;
      for (let x = -40; x < 40; x += 0.5) {
        const wet = f.isWater(x, 0);
        if (wet && from === -1e9) from = x;
        if (!wet && from !== -1e9) {
          if (x - from >= 3 && x - from <= 5 && !f.isWater(from - 3, 0) && !f.isWater(x + 3, 0)) spot = { a: from - 2, b: x + 2 };
          from = -1e9;
        }
        if (spot) break;
      }
      if (!spot) continue;
      const head = spawnUnit(game.world, game.ctx, UNIT_DEFS.myriad, 0, spot.a - 8, 0);
      game.world.remove(head, Ai);
      const m = game.world.req(head, Mover);
      let bridged = false;
      for (let i = 0; i < 40 / DT && !bridged; i++) {
        m.targetX = spot.b + 12;
        m.targetZ = 0;
        game.step(DT);
        bridged = game.field.bridges.some((b) => b.body && !b.gone);
      }
      expect(bridged).toBe(true);
      const t = game.world.req(head, Transform);
      const [x0, z0] = [t.x, t.z];
      // It gets up again after a while, and the deck goes with it.
      for (let i = 0; i < 15 / DT; i++) game.step(DT);
      // It lies still meanwhile.
      expect(Math.hypot(t.x - x0, t.z - z0)).toBeLessThan(0.5);
      for (let i = 0; i < 20 / DT; i++) game.step(DT);
      expect(game.field.bridges.some((b) => b.body && !b.gone)).toBe(false);
      expect(game.world.req(head, Health).hp).toBeGreaterThan(0);
      return;
    }
    throw new Error('no map with a narrow strip of water');
  });

  it('a myriad sweeps round what it fights, but not once it has lost most of its segments', () => {
    const game = new Game(4, { settings: defaultSettings(), populate: false });
    const p = flatGround(game);
    const head = spawnUnit(game.world, game.ctx, UNIT_DEFS.myriad, 0, p.x - 4, p.z);
    const tank = spawnUnit(game.world, game.ctx, UNIT_DEFS.tank, 1, p.x + 4, p.z);
    game.world.remove(tank, Ai);
    game.world.req(tank, Health).hp = 1e9;
    game.world.req(tank, Health).maxHp = 1e9;
    for (let i = 0; i < 2 / DT; i++) game.step(DT);
    expect(game.world.req(head, Mover).targetX).not.toBeNull();
    // Off the tail, one at a time (so it doesn't split): two of six left.
    for (const k of [5, 4, 3, 2]) {
      applyDamage(game.world, game.ctx, game.world.req(head, Chain).segs[k], 10000);
      game.step(DT);
    }
    expect(game.world.req(head, Chain).segs.length).toBe(2);
    for (let i = 0; i < 2 / DT; i++) game.step(DT);
    expect(game.world.req(head, Mover).targetX).toBeNull();
  });

  it('a myriad broken in the middle splits into two units', () => {
    const game = new Game(4, { settings: defaultSettings(), populate: false });
    const p = openGround(game);
    const head = spawnUnit(game.world, game.ctx, UNIT_DEFS.myriad, 0, p.x, p.z);
    const segs = [...game.world.req(head, Chain).segs];
    expect(segs.length).toBe(6);
    applyDamage(game.world, game.ctx, segs[1], 10000);
    game.step(DT);
    game.step(DT);
    expect(game.world.req(head, Chain).segs).toEqual([segs[0]]);
    // The piece behind the break leads the rest now, with a mind of its own.
    const front = segs[2];
    expect(game.world.has(front, Segment)).toBe(false);
    expect(game.world.has(front, Ai)).toBe(true);
    expect(game.world.req(front, Chain).segs).toEqual(segs.slice(3));
    expect(game.world.req(segs[3], Segment).head).toBe(front);
  });

  it('a hacked myriad turns whole, and comes back whole', () => {
    const game = new Game(4, { settings: defaultSettings(), populate: false });
    const p = openGround(game);
    const head = spawnUnit(game.world, game.ctx, UNIT_DEFS.myriad, 0, p.x, p.z);
    const segs = [...game.world.req(head, Chain).segs];
    hack(game.world, game.ctx, head, 1, 2);
    for (const e of [head, ...segs]) expect(game.world.req(e, Faction).id).toBe(1);
    for (let i = 0; i < 3 / DT; i++) game.step(DT);
    for (const e of [head, ...segs]) expect(game.world.req(e, Faction).id).toBe(0);
  });
});
