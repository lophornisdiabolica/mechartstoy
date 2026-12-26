import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createModel, getRig } from '../src/render/models';
import '../src/render/models/units';
import { Design, designUnit, hardpointAt, seat } from '../src/game/garage';
import { weaponPart } from '../src/game/parts';
import { fits, HARDPOINTS, weaponParts } from '../src/game/parts';
import { HullId } from '../src/game/kits';
import { mountOf } from '../src/game/mounts';
import { pieces } from './modelPieces';
import { coplanarFaces } from './modelFaces';

/*
 * Garage designs drawn with their weapons lifted off their own units
 * (render/models/designs.ts): every lifted weapon, on the first hull and
 * hardpoint it fits, stays bolted on aimed anywhere, and its muzzles are
 * where its mount says, so shots leave the barrels.
 */

const KIT_MAIN = 'kit.cannon';
const KIT_SIDE = 'kit.mg';

/** One design per lifted part: the part on the first hardpoint it fits, scrap guns on the rest. */
function sampleDesigns(): Design[] {
  const out: Design[] = [];
  for (const p of weaponParts().filter((q) => q.lifted)) {
    let placed: Design | null = null;
    for (const hull of Object.keys(HARDPOINTS) as HullId[]) {
      const slot = HARDPOINTS[hull].findIndex((_, s) => fits(p, hull, s));
      if (slot < 0) continue;
      const weapons = HARDPOINTS[hull].map((_, s) => (s === slot ? p.id : s === 0 ? KIT_MAIN : KIT_SIDE));
      placed = { name: '', hull, weapons, systems: [] };
      break;
    }
    if (placed) out.push(placed);
  }
  return out;
}

describe('garage design models', () => {
  const designs = sampleDesigns();
  it('cover every lifted part', () => {
    expect(designs.length).toBe(weaponParts().filter((p) => p.lifted).length);
  });
  for (const d of designs) {
    const def = designUnit(d);
    it(`${def.model}: every part is bolted on, aimed anywhere`, () => {
      const obj = createModel(def.model, 0);
      const rig = getRig(obj)!;
      for (const [aim, elev] of [[0, 0], [1.6, 0.4], [3.1, -0.15], [-1.6, 1]]) {
        if (rig.turret) rig.turret.rotation.y = aim;
        for (const b of rig.barrels ?? []) b.rotation.z = elev;
        for (const m of rig.mounts ?? []) {
          if (m.turret) m.turret.rotation.y = -aim;
          for (const b of m.barrels ?? []) b.rotation.z = elev;
        }
        const parts = pieces(obj);
        expect(parts.length, parts.map((p) => p.join(', ')).join('\n')).toBe(1);
      }
    });
    it(`${def.model}: no flickering faces, and each lifted weapon stands on its hardpoint, not sunk into the hull`, () => {
      const obj = createModel(def.model, 0);
      expect(coplanarFaces(obj)).toEqual([]);
      const rig = getRig(obj)!;
      obj.updateMatrixWorld(true);
      const turrets = [rig.turret, ...(rig.mounts ?? []).map((m) => m.turret)];
      d.weapons.forEach((id, slot) => {
        if (!weaponPart(id)!.lifted) return;
        // The turret itself, not barrels that may dip past the hull's nose.
        const barrels = slot === 0 ? (rig.barrels ?? []) : (rig.mounts![slot - 1].barrels ?? []);
        const body = new THREE.Box3();
        turrets[slot]!.traverse((o) => {
          let inBarrels = false;
          for (let q: THREE.Object3D | null = o; q; q = q.parent) if (barrels.includes(q)) inBarrels = true;
          if ((o as THREE.Mesh).isMesh && !inBarrels) body.expandByObject(o);
        });
        const low = body.min.y;
        expect(low, `${id} on hardpoint ${slot}`).toBeGreaterThan(hardpointAt(d.hull, slot)[1] - 0.02);
      });
    });
    it(`${def.model}: turrets and muzzles are where the mounts say`, () => {
      const obj = createModel(def.model, 0);
      const rig = getRig(obj)!;
      // Barrels level (some rest pitched up), as the mount's muzzles are given.
      for (const b of rig.barrels ?? []) b.rotation.z = 0;
      obj.updateMatrixWorld(true);
      const main = mountOf(def.model)!;
      const round = (v: THREE.Vector3 | readonly number[]) => Array.from(v instanceof THREE.Vector3 ? v.toArray() : v).map((x) => +x.toFixed(2));
      expect(round(rig.turret!.getWorldPosition(new THREE.Vector3()))).toEqual(round(seat(weaponPart(d.weapons[0])!, hardpointAt(d.hull, 0))));
      expect(rig.muzzles?.length).toBe(main.muzzles.length);
      // Each muzzle where the game fires from: the turret, then the pivot (if the barrels pitch), then the muzzle.
      main.muzzles.forEach((m, i) => {
        const p = main.pivot ?? [0, 0, 0];
        const want = [0, 1, 2].map((k) => main.turret[k] + p[k] + m[k]);
        const got = rig.muzzles![i].getWorldPosition(new THREE.Vector3()).toArray();
        expect(Math.max(...got.map((v, k) => Math.abs(v - want[k]))), `muzzle ${i}: ${round(got)} vs ${round(want)}`).toBeLessThan(0.01);
      });
      expect(rig.mounts?.length ?? 0).toBe(def.mounts?.length ?? 0);
      (def.mounts ?? []).forEach((m, k) => {
        expect(round(rig.mounts![k].turret!.getWorldPosition(new THREE.Vector3()))).toEqual(round(mountOf(m.mount!)!.turret));
      });
    });
  }
});
