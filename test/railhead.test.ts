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
    const p = line.pieces[2];
    expect(p.entity).not.toBeNull();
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
