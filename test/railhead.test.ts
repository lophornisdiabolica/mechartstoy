import { describe, expect, it } from 'vitest';
import { Chain, Unit } from '../src/game/components';
import { Game } from '../src/game/game';
import { defaultSettings } from '../src/game/settings';

/* Railhead: layers lay track out from the rail yard, and trains run on it (see railhead.ts). */

const DT = 1 / 30;

describe('Railhead', () => {
  it('lays track out from the yard over the battle and runs trains up it', () => {
    const s = defaultSettings();
    s.factions[0].doctrine = 'railhead';
    s.factions[1].doctrine = 'armour';
    const game = new Game(3, { settings: s });
    const line = () => game.ctx.tracks.lines.find((l) => l.faction === 0);
    for (let i = 0; i < 60 / DT; i++) game.step(DT);
    const laid0 = line()?.pieces.filter((p) => p.entity !== null).length ?? 0;
    let train = false;
    for (let i = 0; i < 240 / DT; i++) {
      game.step(DT);
      if (!train) {
        for (const e of game.world.query(Unit, Chain)) if (game.world.req(e, Unit).def.rides) train = true;
      }
    }
    const laid = line()!.pieces.filter((p) => p.entity !== null).length;
    expect(laid0).toBeGreaterThan(3);
    // Some of it may be broken by now, but there's still a line.
    expect(laid).toBeGreaterThan(0);
    expect(train).toBe(true);
  }, 120_000);
});

describe('Railhead track', () => {
  it('a blast on enemy track breaks it, and a train stops at the break', async () => {
    const { Tracks } = await import('../src/game/railhead');
    const s = defaultSettings();
    s.factions[0].doctrine = 'railhead';
    const game = new Game(3, { settings: s });
    for (let i = 0; i < 40 / DT; i++) game.step(DT);
    const line = game.ctx.tracks.lines.find((l) => l.faction === 0)!;
    // (The spur in front of the yard is never broken: the first length laid past it.)
    const p = line.pieces.find((q) => !q.fixed && q.entity !== null)!;
    expect(p).toBeDefined();
    (game.ctx.tracks as InstanceType<typeof Tracks>).blast(game.world, game.ctx, p.x, p.z, 500, 1, 1);
    expect(p.entity).toBeNull();
  }, 60_000);
});

describe('Railhead trains', () => {
  it('a yard plans more than one line, and a badly hurt train backs down to the yard and mends', async () => {
    const { Health, Transform } = await import('../src/game/components');
    const s = defaultSettings();
    s.factions[0].doctrine = 'railhead';
    s.factions[1].doctrine = 'armour';
    const game = new Game(3, { settings: s });
    let train: number | null = null;
    for (let i = 0; i < 300 / DT && train === null; i++) {
      game.step(DT);
      if (i % 30 !== 0) continue;
      for (const e of game.world.query(Unit, Chain)) {
        const def = game.world.req(e, Unit).def;
        // One out on the line, well away from the yard.
        if (def.rides && def.category !== 'super' && game.world.req(e, Chain).segs.length > 0) {
          const line = game.ctx.tracks.lines.find((l) => l.faction === 0)!;
          const t = game.world.req(e, Transform);
          if (Math.hypot(t.x - line.pieces[0].x, t.z - line.pieces[0].z) > 20) train = e;
        }
      }
    }
    expect(game.ctx.tracks.lines.filter((l) => l.faction === 0).length).toBeGreaterThan(1);
    expect(train).not.toBeNull();
    const parts = [train!, ...game.world.req(train!, Chain).segs];
    for (const p of parts) game.world.req(p, Health).hp = game.world.req(p, Health).max * 0.3;
    const yardAt = () => {
      const t = game.world.req(train!, Transform);
      return Math.min(...game.ctx.tracks.lines.filter((l) => l.faction === 0).map((l) => Math.hypot(t.x - l.pieces[0].x, t.z - l.pieces[0].z)));
    };
    const before = yardAt();
    for (let i = 0; i < 10 / DT; i++) game.step(DT);
    if (!game.world.isAlive(train!)) return; // shot to pieces on the way: nothing more to see
    expect(yardAt()).toBeLessThan(before);
  }, 120_000);
});

describe('Railhead track and walls', () => {
  it("its own side's walls stay off its planned track, and an enemy wall on the line holds the layers there", async () => {
    const { Building, Faction, Health, Transform } = await import('../src/game/components');
    const { spawnBuilding } = await import('../src/game/spawn');
    const s = defaultSettings();
    s.factions[0].doctrine = 'railhead';
    s.factions[1].doctrine = 'armour';
    const game = new Game(3, { settings: s });
    for (let i = 0; i < 2 / DT; i++) game.step(DT);
    const tracks = game.ctx.tracks;
    const line = tracks.lines.find((l) => l.faction === 0)!;
    expect(tracks.crosses(game.ctx, 0, line.pieces[5].x, line.pieces[5].z, 0.8)).toBe(true);
    // Only the side's own (and allies') track: the enemy may wall it off.
    expect(tracks.crosses(game.ctx, 1, line.pieces[5].x, line.pieces[5].z, 0.8)).toBe(false);
    // An enemy wall across the line a little way out: the layers stop short of it.
    const k = 8;
    const p = line.pieces[k];
    const wall = spawnBuilding(game.world, game.ctx, game.ctx.buildings.wall, 1, p.x, p.z, p.heading + Math.PI / 2);
    // One that stands however it's shot (trains on the line knock a real one down and go on).
    game.world.req(wall, Health).hp = 1e9;
    const before = new Set(game.world.query(Building));
    for (let i = 0; i < 200 / DT; i++) game.step(DT);
    expect(game.world.isAlive(wall)).toBe(true);
    expect(p.entity).toBeNull();
    expect(line.pieces[k + 1].entity).toBeNull();
    expect(line.pieces[k - 2].entity).not.toBeNull();
    // Nothing the railhead side put up since stands on its planned track.
    for (const e of game.world.query(Building, Transform, Faction)) {
      if (before.has(e) || game.world.req(e, Faction).id !== 0) continue;
      const t = game.world.req(e, Transform);
      const r = game.world.req(e, Building).def.radius;
      for (const l of tracks.lines) if (l.faction === 0) for (const q of l.pieces) expect(Math.hypot(q.x - t.x, q.z - t.z)).toBeGreaterThan(r + 1.2 + q.len / 2 - 0.01);
    }
  }, 120_000);
});

describe('Railhead network', () => {
  it('lays a new line on past a beaten side toward one still in the battle, and a flank line round a stalled front', async () => {
    const { defaultFaction } = await import('../src/game/settings');
    const { Health } = await import('../src/game/components');
    const { spawnBuilding } = await import('../src/game/spawn');
    const s = defaultSettings();
    s.factions = Array.from({ length: 3 }, (_, i) => defaultFaction(i));
    s.factions[0].doctrine = 'railhead';
    const game = new Game(5, { settings: s });
    for (let i = 0; i < 2 / DT; i++) game.step(DT);
    const tracks = game.ctx.tracks;
    const mine = () => tracks.lines.filter((l) => l.faction === 0);
    const main = mine()[0];
    const first = main.target;
    expect(first).toBeGreaterThan(0);
    // Its main line's side is beaten: a line forks off toward the other, even with the yard's lines at the most it keeps.
    const yard = tracks.yards.find((y) => y.faction === 0)!;
    const fillers: typeof main[] = [];
    while (yard.lines.length + fillers.length < 6) fillers.push({ ...main, shares: new Map(), flanked: true });
    yard.lines.push(...fillers);
    (game.ctx.sides.eliminated as boolean[])[first] = true;
    for (let i = 0; i < 12 / DT; i++) game.step(DT);
    const other = first === 1 ? 2 : 1;
    const next = mine().find((l) => l.target === other);
    expect(next).toBeDefined();
    // It starts on the network's own track, and none of it lies on a building (it'd wait there for good if it were its own).
    expect(mine().some((l) => l !== next && l.pieces[0] === next!.pieces[0])).toBe(true);
    const nav = game.ctx.navs.for('tracked');
    expect(next!.pieces.some((p) => nav.builtAt(p.x, p.z))).toBe(false);
    yard.lines = yard.lines.filter((l) => !fillers.includes(l));
    // (Only this line may be flanked here: the others' fronts stall too, out where the test leaves them.)
    for (const l of yard.lines) if (l !== next) l.flanked = true;
    // A wall nobody can knock down across that line holds its railhead: after a while a flank line goes round it.
    const k = Math.min(yard.spur.length + 10, next!.most - 2);
    const p = next!.pieces[k];
    const wall = spawnBuilding(game.world, game.ctx, game.ctx.buildings.wall, other, p.x, p.z, p.heading + Math.PI / 2);
    game.world.req(wall, Health).hp = 1e9;
    for (let i = 0; i < 160 / DT && !next!.flanked; i++) game.step(DT);
    expect(next!.flanked).toBe(true);
    expect(mine().filter((l) => l.target === other).length).toBe(2);
  }, 180_000);
});

describe('Railhead trains moving over', () => {
  it('never jumps: a train changing lines, or rolling out of the yard, eases over', async () => {
    const { Transform } = await import('../src/game/components');
    const s = defaultSettings();
    s.factions[0].doctrine = 'railhead';
    s.factions[1].doctrine = 'armour';
    const game = new Game(3, { settings: s });
    const last = new Map<number, { x: number; z: number }>();
    let most = 0;
    for (let i = 0; i < 420 / DT; i++) {
      game.step(DT);
      for (const e of game.world.query(Unit, Transform)) {
        if (!game.world.req(e, Unit).def.rides) continue;
        const t = game.world.req(e, Transform);
        const was = last.get(e);
        if (was) most = Math.max(most, Math.hypot(t.x - was.x, t.z - was.z));
        last.set(e, { x: t.x, z: t.z });
      }
    }
    expect(last.size).toBeGreaterThan(0);
    // Moving along at speed is ~0.1 a tick; a train put straight onto a line used to jump 2 or more.
    expect(most).toBeLessThan(1.5);
  }, 180_000);
});

describe('Railhead and the map railway', () => {
  it('a line can run along the rail line trait, whose lengths are there from the start', async () => {
    const { hashSeed } = await import('../src/core/rng');
    const { Renderable } = await import('../src/game/components');
    const s = defaultSettings();
    s.seed = 'r3';
    s.map.size = 'large';
    s.map.traits = ['rail'];
    s.factions[0].doctrine = 'railhead';
    s.factions[1].doctrine = 'armour';
    const game = new Game(hashSeed(s.seed), { settings: s });
    for (let i = 0; i < 2 / DT; i++) game.step(DT);
    const on = game.ctx.tracks.lines.flatMap((l) => l.pieces.filter((p) => p.rail));
    expect(on.length).toBeGreaterThan(4);
    for (const p of on) {
      expect(p.entity).not.toBeNull();
      // The map draws it.
      expect(game.world.get(p.entity!, Renderable)).toBeUndefined();
    }
  }, 60_000);
});
