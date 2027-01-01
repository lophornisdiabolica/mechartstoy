import { describe, expect, it } from 'vitest';
import { PICTURE_INTERVAL } from '../src/game/commander/commander';
import { canDo, decodeSheet, encodeSheet, leanFactor, TacticsSheet } from '../src/game/commander/tactics';
import { Game } from '../src/game/game';
import { defaultSettings } from '../src/game/settings';
import { spawnUnit } from '../src/game/spawn';
import { UNIT_DEFS } from '../src/game/units';
import { Transform, Unit } from '../src/game/components';
import { settingsFromParams, settingsToParams } from '../src/ui/settingsUrl';

const DT = 1 / 30;

function run(game: Game, seconds: number): void {
  for (let i = 0; i < seconds / DT; i++) game.step(DT);
}

describe('tactics sheet', () => {
  it('writes and reads back as a link value, dropping what it can’t read', () => {
    const sheet: TacticsSheet = { tank: { raid: 2, hunt: -2 }, lightTank: { escort: 1, cover: -1 } };
    const text = encodeSheet(sheet);
    expect(text).toBe('lightTank:coverL/escortM~tank:raidP/huntN');
    expect(decodeSheet(text)).toEqual(sheet);
    expect(decodeSheet('tank:raidX/flyP/huntM~:raidP~bad unit:raidP')).toEqual({ tank: { hunt: 1 } });
    expect(decodeSheet('')).toBeUndefined();
    expect(encodeSheet(undefined)).toBe('');
  });

  it('rides in the link per side', () => {
    const s = defaultSettings();
    s.factions[1].tactics = { tank: { raid: 2 } };
    const back = settingsFromParams(settingsToParams(s));
    expect(back.factions[1].tactics).toEqual({ tank: { raid: 2 } });
    expect(back.factions[0].tactics).toBeUndefined();
  });

  it('leaves the order alone at Default and pushes harder for Prefer than More', () => {
    expect(leanFactor(0)).toBe(1);
    expect(leanFactor(1)).toBeLessThan(1);
    expect(leanFactor(2)).toBeLessThan(leanFactor(1));
    expect(leanFactor(-1)).toBeGreaterThan(1);
  });

  it('knows which units can do which job', () => {
    expect(canDo(UNIT_DEFS.flakTank, 'cover')).toBe(true);
    expect(canDo(UNIT_DEFS.tank, 'cover')).toBe(false);
    expect(canDo(UNIT_DEFS.titan, 'raid')).toBe(false);
    expect(canDo(UNIT_DEFS.howitzer, 'hunt')).toBe(false);
    expect(canDo(UNIT_DEFS.howitzer, 'shore')).toBe(true);
    expect(canDo(UNIT_DEFS.trooper, 'escort')).toBe(true);
  });
});

describe('the Commander follows the sheet', () => {
  /** Tanks and light tanks at both homes, two empty outposts, nothing built. */
  function raiders(sheet?: TacticsSheet): Game {
    const s = defaultSettings();
    s.map.outposts = 2;
    s.armies.taskForces = 0.4;
    if (sheet) s.factions[0].tactics = sheet;
    const game = new Game(5, { settings: s, populate: false, autoSpawn: false });
    for (const f of [0, 1]) {
      const b = game.field.baseSites[f];
      for (let i = 0; i < 8; i++) spawnUnit(game.world, game.ctx, i < 4 ? UNIT_DEFS.tank : UNIT_DEFS.lightTank, f, b.x + (i % 4) * 3 - 4, b.z + Math.floor(i / 4) * 3);
    }
    return game;
  }
  const typesOn = (game: Game, side: number) => {
    const out = new Set<string>();
    for (const tf of game.ctx.commander.taskForces.forces) {
      if (tf.side !== side) continue;
      for (const m of game.ctx.commander.roster.members) if (tf.squads.includes(m.squad)) out.add(m.def.id);
    }
    return out;
  };

  it('never sends Never units on task forces, and still sends the rest', () => {
    const game = raiders({ tank: { raid: -2 } });
    run(game, PICTURE_INTERVAL * 2);
    expect(game.ctx.commander.taskForces.forces.some((tf) => tf.side === 0)).toBe(true);
    expect(typesOn(game, 0).has('tank')).toBe(false);
    const none = raiders({ tank: { raid: -2 }, lightTank: { raid: -2 } });
    run(none, PICTURE_INTERVAL * 2);
    expect(none.ctx.commander.taskForces.forces.some((tf) => tf.side === 0)).toBe(false);
    expect(none.ctx.commander.taskForces.forces.some((tf) => tf.side === 1)).toBe(true);
  });

  it('sends Prefer units first', () => {
    for (const unit of ['tank', 'lightTank']) {
      const other = unit === 'tank' ? 'lightTank' : 'tank';
      const game = raiders({ [unit]: { raid: 2 } });
      run(game, PICTURE_INTERVAL * 2);
      const types = typesOn(game, 0);
      expect(types.has(unit)).toBe(true);
      expect(types.has(other)).toBe(false);
    }
  });

  it('puts flak on cover only as the sheet allows, and other anti-air on it when asked', () => {
    function covered(sheet: TacticsSheet | undefined, unit: 'flakTank' | 'atTrooper'): number {
      const s = defaultSettings();
      s.map.outposts = 2;
      s.armies.taskForces = 0;
      if (sheet) s.factions[0].tactics = sheet;
      const game = new Game(5, { settings: s, populate: false, autoSpawn: false });
      const o = game.ctx.outposts[0];
      o.owner = 0;
      const b = game.field.baseSites[0];
      for (let i = 0; i < 2; i++) spawnUnit(game.world, game.ctx, UNIT_DEFS[unit], 0, b.x + i * 3, b.z);
      for (let i = 0; i < 3; i++) spawnUnit(game.world, game.ctx, UNIT_DEFS.gunship, 1, o.x + i * 2, o.z + 3);
      run(game, PICTURE_INTERVAL + DT);
      return game.ctx.commander.sides[0].jobs.cover;
    }
    expect(covered(undefined, 'flakTank')).toBeGreaterThan(0);
    expect(covered({ flakTank: { cover: -2 } }, 'flakTank')).toBe(0);
    expect(covered(undefined, 'atTrooper')).toBe(0);
    expect(covered({ atTrooper: { cover: 2 } }, 'atTrooper')).toBeGreaterThan(0);
  });

  it('keeps Never vehicles off escort duty, and walks Prefer infantry round the super unit', () => {
    function escorts(sheet: TacticsSheet): Record<string, number> {
      const s = defaultSettings();
      s.map.outposts = 0;
      s.armies.taskForces = 0;
      s.factions[0].tactics = sheet;
      const game = new Game(5, { settings: s, populate: false, autoSpawn: false });
      game.ctx.offensive.attacking = () => true;
      const b = game.field.baseSites[0];
      const titan = spawnUnit(game.world, game.ctx, UNIT_DEFS.titan, 0, b.x, b.z);
      const units = [0, 1, 2, 3].map((i) => spawnUnit(game.world, game.ctx, UNIT_DEFS.tank, 0, b.x + 4 + i * 3, b.z));
      units.push(...[0, 1, 2, 3].map((i) => spawnUnit(game.world, game.ctx, UNIT_DEFS.trooper, 0, b.x + 20 + i * 2, b.z)));
      run(game, PICTURE_INTERVAL + DT);
      const out: Record<string, number> = {};
      for (const e of units) {
        if (game.ctx.commander.roles.jobFor(e)?.lead !== titan) continue;
        const id = game.world.get(e, Unit)!.def.id;
        out[id] = (out[id] ?? 0) + 1;
      }
      return out;
    }
    expect(escorts({ tank: { escort: -2 } })).toEqual({});
    // Three escorts usually; troopers on Prefer make it a bigger ring (see Tactics.size).
    expect(escorts({ trooper: { escort: 2 } })).toEqual({ trooper: 4 });
  });

  it('makes a job bigger for the units leaning into it, Prefer more than More', () => {
    const size = (sheet?: TacticsSheet) => {
      const game = raiders(sheet);
      run(game, PICTURE_INTERVAL + DT);
      return game.ctx.commander.tactics.size(0, 'raid');
    };
    expect(size()).toBe(1);
    expect(size({ tank: { raid: -2 } })).toBe(1);
    const more = size({ lightTank: { raid: 1 } });
    const prefer = size({ lightTank: { raid: 2 } });
    expect(more).toBeGreaterThan(1);
    expect(prefer).toBeGreaterThan(more);
    expect(size({ tank: { raid: 2 }, lightTank: { raid: 2 } })).toBeCloseTo(1.6);
  });

  it('sends the spearhead out first and holds the rest a little way behind it', () => {
    function march(sheet?: TacticsSheet): { tank: number; lightTank: number; spear: Set<string> } {
      const s = defaultSettings();
      s.map.outposts = 0;
      s.armies.taskForces = 0;
      s.armies.reserve = false;
      if (sheet) s.factions[0].tactics = sheet;
      const game = new Game(5, { settings: s, populate: false, autoSpawn: false });
      game.ctx.offensive.attacking = (f: number) => f === 0;
      const b = game.field.baseSites[0];
      for (let i = 0; i < 8; i++) spawnUnit(game.world, game.ctx, i < 4 ? UNIT_DEFS.tank : UNIT_DEFS.lightTank, 0, b.x + (i % 4) * 3 - 4, b.z + Math.floor(i / 4) * 3);
      run(game, 20);
      const out = { tank: -Infinity, lightTank: -Infinity, spear: new Set<string>() };
      for (const m of game.ctx.commander.roster.members) {
        if (m.side !== 0) continue;
        const id = m.def.id as 'tank' | 'lightTank';
        out[id] = Math.max(out[id], game.ctx.lanes.progress(0, 1, m.x, m.z));
        if (game.ctx.commander.spearheads.forSquad(m.squad)) out.spear.add(id);
      }
      return out;
    }
    const plain = march();
    expect(plain.spear.size).toBe(0);
    expect(plain.lightTank).toBeGreaterThan(plain.tank);
    const led = march({ tank: { spearhead: 2 } });
    expect([...led.spear]).toEqual(['tank']);
    expect(led.lightTank).toBeLessThan(led.tank);
  });

  it('skirmishers back off from slower enemies that close in', () => {
    function gap(sheet?: TacticsSheet, kiting = false): number {
      const s = defaultSettings();
      s.armies.kiting = kiting;
      s.map.outposts = 0;
      s.armies.taskForces = 0;
      if (sheet) s.factions[0].tactics = sheet;
      const game = new Game(5, { settings: s, populate: false, autoSpawn: false });
      game.ctx.offensive.attacking = () => false;
      const m = { x: 0, z: 0 };
      const tank = spawnUnit(game.world, game.ctx, UNIT_DEFS.tank, 0, m.x, m.z);
      for (let i = 0; i < 3; i++) spawnUnit(game.world, game.ctx, UNIT_DEFS.trooper, 1, m.x + 6, m.z + i - 1);
      run(game, 4);
      const t = game.world.get(tank, Transform)!;
      return Math.hypot(t.x - (m.x + 6), t.z - m.z);
    }
    const none = gap();
    expect(gap({ tank: { skirmish: 2 } })).toBeGreaterThan(none + 3);
    // The Kiting setting: a gentler back-off for everyone, off for units leaned Less or Never.
    const kiting = gap(undefined, true);
    expect(kiting).toBeGreaterThan(none + 1);
    expect(gap({ tank: { skirmish: -1 } }, true)).toBeCloseTo(none, 5);
  });
});
