import { describe, expect, it } from 'vitest';
import { createModel, modelKeys } from '../src/render/models';
import '../src/render/models/buildings';
import '../src/render/models/god';
import '../src/render/models/projectiles';
import '../src/render/models/units';
import { kitKey, sampleKits } from '../src/game/kits';
import { coplanarFaces } from './modelFaces';

/** Sprite models need a canvas, which tests don't have. */
const SKIP = new Set(['trooper', 'atTrooper', 'mortar', 'flameTrooper', 'cryoTrooper', 'droneOperator', 'shadeTrooper', 'engineer', 'civilian:0', 'civilian:1', 'civilian:2', 'militia', 'cultist', 'zealot', 'gunner', 'boarder', 'arcTrooper', 'powerSuit', 'spotter', 'breacher', 'mantisTrooper', 'shoulderTrooper', 'legionary', 'crossbowman']);
describe('models', () => {
  it('have no coplanar overlapping faces (z-fighting)', () => {
    const problems: string[] = [];
    for (const key of [...modelKeys(), ...sampleKits().map(kitKey)]) {
      if (SKIP.has(key)) continue;
      // Some models are randomised, so build each a few times for both factions and civilians.
      for (let n = 0; n < 6; n++) {
        for (const faction of [-1, 0, 1]) {
          for (const p of coplanarFaces(createModel(key, faction))) problems.push(`${key}: ${p}`);
        }
      }
    }
    expect([...new Set(problems)]).toEqual([]);
    // Builds every model 18 times, so it grows with the roster: past vitest's 5 s default on slow CI runners.
  }, 30_000);
});
