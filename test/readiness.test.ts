import { describe, expect, it } from 'vitest';
import { Armed, Arsenal, Construction, Producer } from '../src/game/components';
import { Game } from '../src/game/game';
import { spawnUnit } from '../src/game/spawn';
import { UNIT_DEFS } from '../src/game/units';
import { readinessOf } from '../src/game/readiness';
import { hashSeed } from '../src/core/rng';
import { settingsFromParams } from '../src/ui/settingsUrl';
import { Frame, SimHost, SimView } from '../src/sim/mirror';

describe('readiness (the inspect panel’s progress circles)', () => {
  it('has a circle for each of a super unit’s weapons, full once reloaded', () => {
    const game = new Game(7, { populate: false, autoSpawn: false });
    const base = game.field.baseSites[0];
    const e = spawnUnit(game.world, game.ctx, UNIT_DEFS.leviathan, 0, base.x, base.z);
    const arsenal = game.world.req(e, Arsenal);
    game.world.req(e, Armed).cooldown = 0;
    arsenal.arms[0].cooldown = arsenal.arms[0].weapon.cooldown / 2;
    arsenal.arms[1].cooldown = arsenal.arms[1].weapon.cooldown;
    const r = readinessOf(game.world, game.ctx, e);
    expect(r.arms).toHaveLength(1 + arsenal.arms.length);
    expect(r.arms[0].frac).toBe(1);
    expect(r.arms[1].frac).toBeCloseTo(0.5, 5);
    expect(r.arms[2].frac).toBe(0);
  });

  it('a building’s next batch fills as its timer runs down', () => {
    const game = new Game(hashSeed('readiness'), { settings: settingsFromParams(new URLSearchParams('seed=readiness')) });
    const e = [...game.world.query(Producer)].find((p) => !game.world.has(p, Construction))!;
    const producer = game.world.req(e, Producer);
    producer.timer = producer.period = 10;
    expect(readinessOf(game.world, game.ctx, e).build).toBe(0);
    producer.timer = 2.5;
    expect(readinessOf(game.world, game.ctx, e).build).toBeCloseTo(0.75, 5);
  });

  it('the worker sends the inspected entity’s readiness to the page', () => {
    const settings = settingsFromParams(new URLSearchParams('seed=readiness'));
    const seed = hashSeed('readiness');
    const host = new SimHost(seed, structuredClone(settings));
    const view = new SimView(new Game(seed, { settings: structuredClone(settings), view: true }));
    const base = host.game.field.baseSites[0];
    const e = spawnUnit(host.game.world, host.game.ctx, UNIT_DEFS.leviathan, 0, base.x, base.z);
    host.inspect = e;
    host.step(3, false);
    view.apply(structuredClone(host.frame().frame) as Frame);
    expect(view.readiness?.entity).toBe(e);
    expect(view.readiness?.readiness).toEqual(readinessOf(host.game.world, host.game.ctx, e));
  });
});
