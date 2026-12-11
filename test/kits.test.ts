import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createModel, getRig } from '../src/render/models';
import '../src/render/models/units';
import { assemble, Kit, kitKey, parseKitKey, salvageOf, sampleKits, weldKit } from '../src/game/kits';
import { MOUNTS } from '../src/game/mounts';
import { UNIT_DEFS } from '../src/game/units';
import { Rng } from '../src/core/rng';

/* Kits: units put together from parts (see game/kits.ts and render/models/kits.ts). */

/** Groups of a model's meshes that touch each other: one group means nothing floats free. */
function pieces(obj: THREE.Object3D): string[][] {
  obj.updateMatrixWorld(true);
  const boxes: { name: string; box: THREE.Box3 }[] = [];
  obj.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.computeBoundingBox();
    const p = new THREE.Vector3().setFromMatrixPosition(mesh.matrixWorld);
    boxes.push({ name: `mesh at ${p.toArray().map((v) => v.toFixed(2))}`, box: mesh.geometry.boundingBox!.clone().applyMatrix4(mesh.matrixWorld).expandByScalar(0.012) });
  });
  const group = boxes.map((_, i) => i);
  const find = (i: number): number => (group[i] === i ? i : (group[i] = find(group[i])));
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) if (boxes[i].box.intersectsBox(boxes[j].box)) group[find(i)] = find(j);
  const out = new Map<number, string[]>();
  boxes.forEach((b, i) => out.set(find(i), [...(out.get(find(i)) ?? []), b.name]));
  return [...out.values()];
}

describe('kits', () => {
  it('a kit survives the round trip through its model key', () => {
    for (const kit of sampleKits()) expect(parseKitKey(kitKey(kit))).toEqual(kit);
    expect(parseKitKey('kit:tracks:cannon:-')).toBeNull(); // a tank hull has a side hardpoint to fill
    expect(parseKitKey('kit:wheels:laser:-')).toBeNull();
  });

  for (const kit of sampleKits()) {
    const key = kitKey(kit);
    it(`${key}: every part is bolted onto the rest, aimed anywhere`, () => {
      const obj = createModel(key, 0);
      const rig = getRig(obj)!;
      for (const [aim, elev] of [[0, 0], [1.6, 0.4], [3.1, -0.15], [-1.6, 1]]) {
        if (rig.turret) rig.turret.rotation.y = aim;
        for (const b of rig.barrels ?? []) b.rotation.z = elev;
        for (const m of rig.mounts ?? []) if (m.turret) m.turret.rotation.y = -aim;
        const parts = pieces(obj);
        expect(parts.length, parts.map((p) => p.join(', ')).join('\n')).toBe(1);
      }
    });

    it(`${key}: the unit's side guns sit on the model where their mounts say`, () => {
      const def = assemble(UNIT_DEFS.scrapTank, kit);
      const obj = createModel(def.model, 0);
      obj.updateMatrixWorld(true);
      const rig = getRig(obj)!;
      expect(rig.mounts?.length ?? 0).toBe(def.mounts?.length ?? 0);
      (def.mounts ?? []).forEach((m, k) => {
        const at = rig.mounts![k].turret!.getWorldPosition(new THREE.Vector3());
        expect(at.toArray().map((v) => +v.toFixed(3))).toEqual(MOUNTS[m.mount!].turret.map((v) => +v.toFixed(3)));
      });
    });
  }

  it('assembles a unit on its base: health and armour from the base, guns, hull and moves from the parts', () => {
    const base = UNIT_DEFS.scrapTank;
    const kit: Kit = { hull: 'wheels', main: 'mortar', sides: [], system: 'plating' };
    const def = assemble(base, kit);
    expect(def.id).toBe('scrapTank');
    expect(def.hp).toBe(base.hp);
    expect(def.armor).toBe(base.armor + 3);
    expect(def.move).toBe('wheeled');
    expect(def.role).toBe('artillery');
    expect(def.weapon.projectile).toBe('artillery');
    expect(def.mounts).toBeUndefined();
    expect(assemble(base, { ...kit })).toBe(def);
  });

  it("a weld keeps the hulk's hull, and its gun and system often enough", () => {
    const fromBuggy = salvageOf(UNIT_DEFS.buggy);
    expect(fromBuggy.hull).toBe('wheels');
    const rng = new Rng(3);
    const kits = Array.from({ length: 200 }, () => weldKit(salvageOf(UNIT_DEFS.tank), rng));
    expect(kits.every((k) => k.hull === 'tracks' && k.sides.length === 1)).toBe(true);
    const own = kits.filter((k) => k.main === 'cannon').length;
    expect(own).toBeGreaterThan(80);
    expect(new Set(kits.map((k) => k.main)).size).toBe(5);
    expect(new Set(kits.map((k) => k.system ?? '-')).size).toBeGreaterThan(3);
  });
});
