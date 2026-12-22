import { describe, expect, it } from 'vitest';
import { Ai, Armed } from '../src/game/components';
import { Game } from '../src/game/game';
import { BEAT, beatOf, onBeat, RIPPLE, rippleOf, WINDOW } from '../src/game/horologe';
import { defaultSettings } from '../src/game/settings';
import { spawnUnit } from '../src/game/spawn';
import { UNIT_DEFS, type UnitDef, type WeaponDef } from '../src/game/units';

const DT = 1 / 30;

function emptyGame(seed = 11): Game {
  const s = defaultSettings();
  s.factions[0].doctrine = 'horologe';
  return new Game(seed, { settings: s, populate: false, autoSpawn: false });
}

/** A unit that stands where it is (no AI), so only its guns act. */
function still(game: Game, id: keyof typeof UNIT_DEFS, faction: number, x: number, z: number): number {
  const e = spawnUnit(game.world, game.ctx, UNIT_DEFS[id], faction, x, z);
  game.world.remove(e, Ai);
  return e;
}

describe('Horologe: one army, one beat', () => {
  it("every beat weapon's cooldown is a whole number of beats", () => {
    const weapons: WeaponDef[] = [];
    for (const def of Object.values(UNIT_DEFS) as UnitDef[]) {
      weapons.push(def.weapon, ...(def.mounts ?? []).map((m) => m.weapon));
    }
    const beat = weapons.filter((w) => w.beat);
    expect(beat.length).toBeGreaterThan(3);
    for (const w of beat) {
      const beats = w.cooldown / BEAT;
      expect(Math.abs(beats - Math.round(beats)), w.name).toBeLessThan(1e-9);
      expect(beats, w.name).toBeGreaterThanOrEqual(1);
    }
  });

  it('a side’s guns only fire on its beat, all of them within the ripple, then wait', () => {
    const game = emptyGame();
    const base = game.field.baseSites[0];
    const walkers = [0, 1, 2, 3].map((k) => still(game, 'clockWalker', 0, base.x + 4, base.z - 6 + k * 4));
    // Plenty to shoot at, in reach of every walker, that won't die soon.
    for (let k = 0; k < 4; k++) still(game, 'titan', 1, base.x + 16, base.z - 6 + k * 4);
    const shots: { time: number; since: number }[] = [];
    let volleys = 0;
    game.ctx.events.on('fired', (f) => {
      if (walkers.includes(f.entity)) shots.push({ time: game.world.time, since: beatOf(game.world.time, 0).since });
    });
    game.ctx.events.on('volley', (v) => {
      if (v.faction === 0) volleys++;
    });
    for (let i = 0; i < (BEAT * 4) / DT; i++) game.step(DT);
    expect(shots.length).toBeGreaterThan(8);
    // Every shot is in the window just after the beat (a burst's second shot comes a moment after the first).
    for (const s of shots) expect(s.since).toBeLessThanOrEqual(WINDOW + 0.2);
    // Each beat's shots go off together: within the ripple (and a burst's gap) of each other.
    const byBeat = new Map<number, number[]>();
    for (const s of shots) {
      const k = Math.floor((s.time - s.since) / BEAT + 0.5);
      byBeat.set(k, [...(byBeat.get(k) ?? []), s.time]);
    }
    expect(byBeat.size).toBeGreaterThanOrEqual(3);
    const late = [...byBeat.values()].slice(1);
    for (const times of late) expect(Math.max(...times) - Math.min(...times)).toBeLessThan(RIPPLE + 0.3);
    // One volley a beat for the side, not one a gun.
    expect(volleys).toBe(byBeat.size);
  });

  it('with the volleys-together setting, the farthest gun fires right on the beat too', () => {
    // A side's beat starts at a whole number of beats after its offset; just after one, a gun at full reach waits for the ripple, unless there is none.
    let t = 0;
    while (beatOf(t, 0).since > 0.05) t += 0.01;
    expect(onBeat(t, 0, 1, undefined, rippleOf(false))).toBe(false);
    expect(onBeat(t, 0, 1, undefined, rippleOf(true))).toBe(true);
    expect(onBeat(t + RIPPLE, 0, 1, undefined, rippleOf(false))).toBe(true);
  });

  it('a gun loaded off the beat holds its fire until the beat', () => {
    const game = emptyGame();
    const base = game.field.baseSites[0];
    const walker = still(game, 'clockWalker', 0, base.x + 4, base.z);
    still(game, 'titan', 1, base.x + 14, base.z);
    // Wait until just after a beat's window, with the gun loaded.
    while (beatOf(game.world.time, 0).since < WINDOW + 0.1) game.step(DT);
    game.world.req(walker, Armed).cooldown = 0;
    let fired = -1;
    game.ctx.events.on('fired', (f) => {
      if (f.entity === walker && fired < 0) fired = beatOf(game.world.time, 0).since;
    });
    for (let i = 0; i < BEAT / DT; i++) game.step(DT);
    expect(fired).toBeGreaterThanOrEqual(0);
    expect(fired).toBeLessThanOrEqual(WINDOW);
  });

  it('different sides keep different time', () => {
    expect(beatOf(10, 0).since).not.toBeCloseTo(beatOf(10, 1).since, 3);
  });
});
