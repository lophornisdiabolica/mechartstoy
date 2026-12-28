import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createModel, getRig } from '../src/render/models';
import '../src/render/models/units';
import { deckAt, Design, designUnit, fitting, seat } from '../src/game/garage';
import { hardpointsOf, unitHull, unitHullIds, weaponPart } from '../src/game/parts';
import { UnitDef } from '../src/game/units';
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

/** One design per real unit's hull: its own guns back on where they fit (the hull test), else any lifted part that fits, else a scrap gun. */
function hullDesigns(): Design[] {
  const all = weaponParts();
  return unitHullIds().map((hull) => {
    const u = unitHull(hull)!.unit as UnitDef;
    const own = [u.weapon, ...(u.mounts ?? []).filter((m) => !mountOf(m.mount!)!.rides).map((m) => m.weapon)];
    const weapons = hardpointsOf(hull)!.map((_, slot) => {
      const mine = all.find((p) => p.name === own[slot]?.name && fits(p, hull, slot));
      return (mine ?? all.find((p) => p.lifted && fits(p, hull, slot)) ?? all.find((p) => fits(p, hull, slot))!).id;
    });
    return { name: '', hull, weapons, systems: [] };
  });
}

/** On each real unit's hull that keeps its own turret, another vehicle's barrels and a mech's swapped into it. */
function swapDesigns(): Design[] {
  const out: Design[] = [];
  for (const d of hullDesigns()) {
    for (const mode of ['turret', 'barrels'] as const) {
      const p = weaponParts().find((q) => q.mode === mode && fits(q, d.hull, 0) && fitting(q, d.hull, 0) === 'barrels');
      if (p) out.push({ ...d, weapons: [p.id, ...d.weapons.slice(1)] });
    }
    // On a walker, a vehicle's turret and a scrap gun standing on its torso.
    if (unitHull(d.hull)!.unit.class === 'mech') {
      for (const p of [weaponParts().find((q) => q.mode === 'turret' && q.lifted && fits(q, d.hull, 0) && fitting(q, d.hull, 0) === 'atop'), weaponPart('kit.cannon')]) {
        if (p) out.push({ ...d, weapons: [p.id, ...d.weapons.slice(1)] });
      }
    }
  }
  // And every weapon that swaps into the plain Battle Tank's turret (gun shields and all).
  for (const p of weaponParts()) if (fits(p, 'tank', 0) && fitting(p, 'tank', 0) === 'barrels' && !out.some((d) => d.hull === 'tank' && d.weapons[0] === p.id)) out.push({ name: '', hull: 'tank', weapons: [p.id], systems: [] });
  return out;
}

describe('garage design models', () => {
  const swaps = swapDesigns();
  const designs = [...sampleDesigns(), ...hullDesigns(), ...swaps];
  it("every real unit's hull takes its own main gun back", () => {
    for (const hull of unitHullIds()) {
      const u = unitHull(hull)!.unit;
      // Its own part, where the catalogue kept its gun under its name (one weapon shared by several units is listed once).
      const mine = weaponParts().filter((p) => p.source === hull && p.name === u.weapon.name);
      if (mine.length) expect(mine.some((p) => fits(p, hull, 0)), hull).toBe(true);
    }
  });
  it("cover every lifted part and every real unit's hull", () => {
    expect(designs.length).toBe(weaponParts().filter((p) => p.lifted).length + unitHullIds().length + swaps.length);
    expect(swaps.length).toBeGreaterThan(20);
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
        // (A hull's own turret kept on it stands where it always stood.)
        if (!weaponPart(id)!.lifted || fitting(weaponPart(id)!, d.hull, slot) !== 'whole') return;
        // The turret itself, not barrels that may dip past the hull's nose.
        const barrels = slot === 0 ? (rig.barrels ?? []) : (rig.mounts![slot - 1].barrels ?? []);
        const body = new THREE.Box3();
        turrets[slot]!.traverse((o) => {
          let inBarrels = false;
          for (let q: THREE.Object3D | null = o; q; q = q.parent) if (barrels.includes(q)) inBarrels = true;
          if ((o as THREE.Mesh).isMesh && !inBarrels) body.expandByObject(o);
        });
        const low = body.min.y;
        expect(low, `${id} on hardpoint ${slot}`).toBeGreaterThan(deckAt(d.hull, slot) - 0.02);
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
      expect(round(rig.turret!.getWorldPosition(new THREE.Vector3()))).toEqual(round(seat(weaponPart(d.weapons[0])!, d.hull, 0)));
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
