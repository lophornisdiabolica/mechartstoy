import { describe, expect, it } from 'vitest';
import { createModel, getRig, modelKeys } from '../src/render/models';
import '../src/render/models/buildings';
import '../src/render/models/god';
import '../src/render/models/projectiles';
import '../src/render/models/units';
import { pieces } from './modelPieces';

/*
 * No floating parts (docs/conventions.md, "Adding a model"): every part of
 * a model touches the rest, with its turret and guns turned any way. A
 * building's parts may instead stand on the ground, or on something that
 * does: a flagpole or a fuel drum beside it needn't touch the building. It
 * goes by bounding boxes, so it can miss a gap beside a turned part, but it
 * never flags parts that do touch.
 */

/** Sprite models need a canvas, which tests don't have. */
const SKIP = new Set(['trooper', 'atTrooper', 'mortar', 'gasMortar', 'grenadier', 'flameTrooper', 'cryoTrooper', 'droneOperator', 'shadeTrooper', 'engineer', 'civilian:0', 'civilian:1', 'civilian:2', 'militia', 'cultist', 'zealot', 'gunner', 'boarder', 'arcTrooper', 'powerSuit', 'spotter', 'breacher', 'mantisTrooper', 'shoulderTrooper', 'clockTrooper', 'sapper', 'legionary', 'crossbowman', 'deckhand', 'deckhand~b', 'deckhand~c']);

/** Models whose parts float apart on purpose. */
const MEANT = new Set<string>(['rubble']); // scattered debris, drawn at random

describe('models', () => {
  it('have no floating parts, aimed anywhere', () => {
    const problems: string[] = [];
    for (const key of modelKeys()) {
      if (SKIP.has(key) || MEANT.has(key) || key.startsWith('projectile:')) continue;
      const obj = createModel(key, 0);
      const rig = getRig(obj);
      let loose = '';
      for (const [aim, elev] of [[0, 0], [1.6, 0.4], [3.1, -0.15], [-1.6, 1]]) {
        if (rig?.turret) rig.turret.rotation.y = aim;
        for (const b of rig?.barrels ?? []) b.rotation.z = elev;
        for (const m of rig?.mounts ?? []) if (m.turret) m.turret.rotation.y = -aim;
        const parts = pieces(obj, key.startsWith('bld:'));
        if (parts.length > 1 && !loose) loose = `${key} (aim ${aim}): ${parts.slice(1).map((p) => p.slice(0, 2).join(', ')).join(' | ')}`;
      }
      if (loose) problems.push(loose);
    }
    expect(problems).toEqual([]);
  });
});
