import { describe, expect, it } from 'vitest';
import { createModel, getRig, modelKeys } from '../src/render/models';
import '../src/render/models/buildings';
import '../src/render/models/god';
import '../src/render/models/projectiles';
import '../src/render/models/units';
import { pieces } from './modelPieces';

/*
 * No floating parts (docs/conventions.md, "Adding a model"): every part of
 * a model touches the rest, with its turret and guns turned any way. It
 * goes by bounding boxes, so it can miss a gap beside a turned part, but it
 * never flags parts that do touch.
 */

/** Sprite models need a canvas, which tests don't have. */
const SKIP = new Set(['trooper', 'atTrooper', 'mortar', 'flameTrooper', 'cryoTrooper', 'droneOperator', 'shadeTrooper', 'engineer', 'civilian:0', 'civilian:1', 'civilian:2', 'militia', 'cultist', 'zealot', 'gunner', 'boarder', 'arcTrooper', 'powerSuit', 'spotter', 'breacher', 'mantisTrooper', 'shoulderTrooper']);

/**
 * Models that had loose parts when this test was written, to be fixed (or,
 * where the gap is meant, such as rotor blades, a mirage's shards or a
 * tree's leaves, moved to MEANT). Take a model off once it passes; don't add one.
 */
const KNOWN = new Set<string>([
  'airship', 'ark', 'ballista', 'bld:airstrip', 'bld:castrum', 'bld:commsArray', 'bld:crawlerCamp',
  'bld:cryoPlant', 'bld:depot', 'bld:dropControl', 'bld:dropPod', 'bld:flightTower', 'bld:frostTower',
  'bld:glasshouse', 'bld:helipad', 'bld:hillBeacon', 'bld:mechForge', 'bld:motorPool', 'bld:relayMast',
  'bld:scrapyard', 'bld:sensorMast', 'bld:terrace', 'bld:tower', 'bld:toyBox', 'bld:uplinkMast',
  'bld:warehouse', 'boardingBuggy', 'buggy', 'chariot', 'citadel', 'crawler', 'dreadnought', 'drone',
  'eclipse', 'fabricator', 'fataMorgana', 'ghostTank', 'glacier', 'graftWalker', 'gunship', 'hackVan',
  'harpoonTractor', 'harpoonTruck', 'hiveMother', 'juggernaut', 'lodestone', 'marshal', 'outrider',
  'overmind', 'pilgrimTruck', 'reaver', 'rocketHauler', 'rocketTruck', 'scout', 'tinRobot', 'titan',
  'toyCannon', 'uplinkTruck', 'warElephant', 'warKite', 'worldTree',
]);
/** Models whose parts float apart on purpose. */
const MEANT = new Set<string>(['rubble']); // scattered debris, drawn at random

describe('models', () => {
  it('have no floating parts, aimed anywhere', () => {
    const problems: string[] = [];
    const passing: string[] = [];
    for (const key of modelKeys()) {
      if (SKIP.has(key) || MEANT.has(key) || key.startsWith('projectile:')) continue;
      const obj = createModel(key, 0);
      const rig = getRig(obj);
      let loose = '';
      for (const [aim, elev] of [[0, 0], [1.6, 0.4], [3.1, -0.15], [-1.6, 1]]) {
        if (rig?.turret) rig.turret.rotation.y = aim;
        for (const b of rig?.barrels ?? []) b.rotation.z = elev;
        for (const m of rig?.mounts ?? []) if (m.turret) m.turret.rotation.y = -aim;
        const parts = pieces(obj);
        if (parts.length > 1 && !loose) loose = `${key} (aim ${aim}): ${parts.slice(1).map((p) => p.slice(0, 2).join(', ')).join(' | ')}`;
      }
      if (loose && !KNOWN.has(key)) problems.push(loose);
      if (!loose && KNOWN.has(key)) passing.push(`${key} has no loose parts now: take it off KNOWN`);
    }
    expect([...problems, ...passing]).toEqual([]);
  });
});
