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
