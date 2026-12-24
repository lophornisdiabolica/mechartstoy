import { describe, expect, it } from 'vitest';
import { Ai, Armed, Faction } from '../src/game/components';
import { Game } from '../src/game/game';
import { BEAT, BEAT_BONUS, beatOf, beatWeapon, MOST_SHOTS, onTheBeat, RIPPLE, WINDOW } from '../src/game/horologe';
import { Unit } from '../src/game/components';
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

  it('every gun put on the beat keeps its damage per second (with the bonus for holding), in whole beats and short bursts', () => {
    const dps = (w: WeaponDef) => (w.damage * Math.max(1, w.burst)) / w.cooldown;
    const all = onTheBeat(UNIT_DEFS);
    let changed = 0;
    for (const id of Object.keys(UNIT_DEFS) as (keyof typeof UNIT_DEFS)[]) {
      const was0 = UNIT_DEFS[id] as UnitDef;
      const pairs: [WeaponDef, WeaponDef][] = [[was0.weapon, all[id].weapon], ...(was0.mounts ?? []).map((m, k): [WeaponDef, WeaponDef] => [m.weapon, all[id].mounts![k].weapon])];
      for (const [was, now] of pairs) {
        if (was === now) continue;
        changed++;
        expect(now.beat, now.name).toBe(true);
        expect(Math.abs(now.cooldown / BEAT - Math.round(now.cooldown / BEAT)), now.name).toBeLessThan(1e-9);
        if (!was.launches) expect(dps(now) / dps(was), now.name).toBeCloseTo(BEAT_BONUS, 6);
        expect(now.burst, now.name).toBeLessThanOrEqual(Math.max(MOST_SHOTS, was.burst));
        expect((now.burst - 1) * now.burstGap, now.name).toBeLessThanOrEqual(Math.max(1.0001, (was.burst - 1) * was.burstGap));
      }
    }
    expect(changed).toBeGreaterThan(100);
    // A fast gun fires a burst on the beat; a blow lands harder but no more often; a launcher keeps its missiles.
    const mg = beatWeapon({ ...UNIT_DEFS.mgTruck.weapon, cooldown: 0.4, burst: 1, burstGap: 0 });
    expect(mg.burst).toBe(MOST_SHOTS);
    const fist = beatWeapon(UNIT_DEFS.gorilla.weapon);
    expect(fist.beat).toBe(true);
    expect(fist.burst).toBe(UNIT_DEFS.gorilla.weapon.burst);
    const rails = beatWeapon(UNIT_DEFS.launcherTruck.weapon);
    expect([rails.beat, rails.burst, rails.damage]).toEqual([true, UNIT_DEFS.launcherTruck.weapon.burst, 0]);
  });

  it('a Horologe side’s flak tank fires on its beat too, and another side’s does not', () => {
    const game = emptyGame();
    const base = game.field.baseSites[0];
    const flak = game.ctx.units.flakTank;
    const ours = spawnUnit(game.world, game.ctx, flak, 0, base.x + 4, base.z);
    const theirs = spawnUnit(game.world, game.ctx, flak, 1, base.x + 12, base.z);
    for (const e of [ours, theirs]) game.world.remove(e, Ai);
    expect(game.world.req(ours, Unit).def.weapon.beat).toBe(true);
    expect(game.world.req(theirs, Unit).def.weapon.beat).toBeFalsy();
    const shots: number[] = [];
    game.ctx.events.on('fired', (f) => {
      if (f.entity === ours) shots.push(beatOf(game.world.time, 0).since);
    });
    for (let i = 0; i < (BEAT * 4) / DT; i++) game.step(DT);
    expect(shots.length).toBeGreaterThan(3);
    for (const since of shots) expect(since).toBeLessThanOrEqual(WINDOW + 1.1);
  });

  it('a unit that changes hands to or from a Horologe side keeps that side’s time', () => {
    const game = emptyGame();
    const base = game.field.baseSites[0];
    // An arc tank and a flame walker from other doctrines, as if boarded or hacked across.
    const tank = spawnUnit(game.world, game.ctx, game.ctx.units.arcTank, 1, base.x + 6, base.z);
    const walker = spawnUnit(game.world, game.ctx, game.ctx.units.cinderWalker, 1, base.x + 6, base.z + 4);
    for (const e of [tank, walker]) game.world.remove(e, Ai);
    game.step(DT);
    expect(game.world.req(tank, Armed).weapon.beat).toBeFalsy();
    for (const e of [tank, walker]) game.world.req(e, Faction).id = 0;
    game.step(DT);
    for (const e of [tank, walker]) {
      const w = game.world.req(e, Armed).weapon;
      expect(w.beat, w.name).toBe(true);
      expect(Math.abs(w.cooldown / BEAT - Math.round(w.cooldown / BEAT))).toBeLessThan(1e-9);
    }
    game.world.req(tank, Faction).id = 1;
    game.step(DT);
    expect(game.world.req(tank, Armed).weapon).toBe(game.ctx.units.arcTank.weapon);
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
