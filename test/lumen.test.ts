import { describe, expect, it } from 'vitest';
import { Armed } from '../src/game/components';
import { beamHeat, holdBeam, rampFactor } from '../src/game/beams';
import { UNIT_DEFS } from '../src/game/units';

/* Lumen's beams build up on one target (see beams.ts). */

function armed(): Armed {
  return { weapon: UNIT_DEFS.beamWalker.weapon, firedAt: -Infinity } as unknown as Armed;
}

describe('Lumen: building-up beams', () => {
  const w = UNIT_DEFS.beamWalker.weapon;

  it('hits harder the longer it holds one target, up to its most', () => {
    const a = armed();
    holdBeam(a, 7, 10);
    a.firedAt = 10;
    expect(rampFactor(w, beamHeat(a, w, 10))).toBe(1);
    for (let t = 10.5; t <= 20; t += 0.5) {
      holdBeam(a, 7, t);
      a.firedAt = t;
    }
    expect(beamHeat(a, w, 20)).toBe(1);
    expect(rampFactor(w, beamHeat(a, w, 20))).toBeCloseTo(w.ramps!.most);
  });

  it('starts over on a new target, or after a break in firing', () => {
    const a = armed();
    holdBeam(a, 7, 10);
    a.firedAt = 13;
    holdBeam(a, 7, 13);
    expect(beamHeat(a, w, 13)).toBeGreaterThan(0.5);
    holdBeam(a, 8, 13.5);
    expect(beamHeat(a, w, 13.5)).toBe(0);
    a.firedAt = 13.5;
    holdBeam(a, 8, 20);
    expect(beamHeat(a, w, 20)).toBe(0);
  });
});
