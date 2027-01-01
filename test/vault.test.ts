import { describe, expect, it } from 'vitest';
import { Ai, Armed, Health, Leap, Mover, Transform } from '../src/game/components';
import { Game } from '../src/game/game';
import { aloft } from '../src/game/leaps';
import { defaultSettings } from '../src/game/settings';
import { spawnUnit } from '../src/game/spawn';
import { UNIT_DEFS } from '../src/game/units';

const DT = 1 / 30;

/** Open flat dry ground with room round it, as in the Myriad tests. */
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

/** A unit with no AI, so only its own leaps and the target it's given move it. */
function bare(game: Game, id: keyof typeof UNIT_DEFS, faction: number, x: number, z: number): number {
  const e = spawnUnit(game.world, game.ctx, UNIT_DEFS[id], faction, x, z);
  game.world.remove(e, Ai);
  return e;
}

describe('Vault: leaps', () => {
  it('a jump walker on its way leaps, comes down on the spot it marked, and walks until its jets recharge', () => {
    const game = new Game(4, { settings: defaultSettings(), populate: false, autoSpawn: false });
    const p = flatGround(game);
    const e = bare(game, 'jumpWalker', 0, p.x - 14, p.z);
    const m = game.world.req(e, Mover);
    const t = game.world.req(e, Transform);
    const leaps: { toX: number; toZ: number; at: number }[] = [];
    let landed = 0;
    let highest = -Infinity;
    game.ctx.events.on('leapt', (l) => l.entity === e && leaps.push({ toX: l.toX, toZ: l.toZ, at: game.world.time }));
    game.ctx.events.on('landed', () => landed++);
    const leap = UNIT_DEFS.jumpWalker.leap!;
    for (let i = 0; i < leap.recharge / DT; i++) {
      m.targetX = p.x + 30;
      m.targetZ = p.z;
      game.step(DT);
      const l = game.world.req(e, Leap);
      if (aloft(l, game.world.time)) highest = Math.max(highest, t.y - game.field.surfaceAt(t.x, t.z));
    }
    expect(leaps.length).toBe(1);
    expect(landed).toBe(1);
    expect(highest).toBeGreaterThan(2);
    // It came down where it said it would, a leap's length on, and has walked on since.
    expect(Math.hypot(leaps[0].toX - (p.x - 14), leaps[0].toZ - p.z)).toBeLessThanOrEqual(leap.range + 1e-6);
    expect(t.x).toBeGreaterThan(leaps[0].toX);
  });

  it('holds its fire in the air', () => {
    const game = new Game(4, { settings: defaultSettings(), populate: false, autoSpawn: false });
    const p = flatGround(game);
    const e = bare(game, 'jumpWalker', 0, p.x - 10, p.z);
    const dummy = bare(game, 'tank', 1, p.x + 2, p.z + 14);
    game.world.req(dummy, Health).hp = game.world.req(dummy, Health).max = 1e9;
    const m = game.world.req(e, Mover);
    let shotsAloft = 0;
    game.ctx.events.on('fired', (f) => {
      if (f.entity === e && aloft(game.world.req(e, Leap), game.world.time)) shotsAloft++;
    });
    for (let i = 0; i < 6 / DT; i++) {
      m.targetX = p.x + 20;
      m.targetZ = p.z;
      game.step(DT);
    }
    expect(game.world.req(e, Armed)).toBeTruthy();
    expect(shotsAloft).toBe(0);
  });

  it('drops beside an enemy gun in reach, not on the front line in front of it', () => {
    const game = new Game(4, { settings: defaultSettings(), populate: false, autoSpawn: false });
    const p = flatGround(game);
    const e = bare(game, 'jumpWalker', 0, p.x - 8, p.z);
    const gun = bare(game, 'howitzer', 1, p.x + 8, p.z);
    game.world.req(gun, Health).hp = game.world.req(gun, Health).max = 1e9;
    let spot: { toX: number; toZ: number } | null = null;
    game.ctx.events.on('leapt', (l) => l.entity === e && !spot && (spot = l));
    for (let i = 0; i < 2 / DT && !spot; i++) game.step(DT);
    expect(spot).not.toBeNull();
    const g = game.world.req(gun, Transform);
    const d = Math.hypot(spot!.toX - g.x, spot!.toZ - g.z);
    expect(d).toBeLessThan(UNIT_DEFS.jumpWalker.leap!.standoff + 3);
  });

  it('leaps a river that it could not walk across', () => {
    for (let seed = 1; seed < 40; seed++) {
      const s = defaultSettings();
      s.map.terrain = 'river';
      const game = new Game(seed, { settings: s, populate: false, autoSpawn: false });
      const f = game.field;
      const walk = game.ctx.navs.for('walker');
      // Along z = 0, a stretch of water 4 to 9 long that a walker can't stand in, dry land either side.
      let from = -1e9;
      let spot: { a: number; b: number } | null = null;
      for (let x = -40; x < 40; x += 0.5) {
        const wet = !walk.terrainAllowsAt(x, 0);
        if (wet && from === -1e9) from = x;
        if (!wet && from !== -1e9) {
          const ok = x - from >= 4 && x - from <= 9 && walk.terrainAllowsAt(from - 4, 0) && walk.terrainAllowsAt(x + 4, 0) && f.isWater(from + 1, 0);
          if (ok && !f.bridges.some((b) => Math.abs(b.az) < 12 || Math.abs(b.bz) < 12)) spot = { a: from - 3, b: x + 3 };
          from = -1e9;
        }
        if (spot) break;
      }
      if (!spot) continue;
      const e = bare(game, 'jumpWalker', 0, spot.a, 0);
      const m = game.world.req(e, Mover);
      const t = game.world.req(e, Transform);
      for (let i = 0; i < 4 / DT; i++) {
        m.targetX = spot.b + 6;
        m.targetZ = 0;
        game.step(DT);
      }
      expect(t.x).toBeGreaterThan(spot.b - 1);
      expect(walk.terrainAllowsAt(t.x, t.z)).toBe(true);
      return;
    }
    throw new Error('no map with a river to leap');
  });
});
