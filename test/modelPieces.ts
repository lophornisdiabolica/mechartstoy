import * as THREE from 'three';

/**
 * Groups of a model's meshes that touch each other (bounding boxes within
 * about a hundredth of a unit): one group means nothing floats free. Used by
 * the floating-parts tests (floating.test.ts, kits.test.ts). With `ground`,
 * the ground (y = 0) counts as a part too, so parts that each stand on it,
 * or on something that does, make one group (a building's flagpole beside
 * it, say).
 */
export function pieces(obj: THREE.Object3D, ground = false): string[][] {
  obj.updateMatrixWorld(true);
  const boxes: { name: string; box: THREE.Box3 }[] = [];
  obj.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.geometry.computeBoundingBox();
    const p = new THREE.Vector3().setFromMatrixPosition(mesh.matrixWorld);
    boxes.push({ name: `mesh at ${p.toArray().map((v) => v.toFixed(2))}`, box: mesh.geometry.boundingBox!.clone().applyMatrix4(mesh.matrixWorld).expandByScalar(0.012) });
  });
  if (ground) boxes.push({ name: 'the ground', box: new THREE.Box3(new THREE.Vector3(-1e6, -1e6, -1e6), new THREE.Vector3(1e6, 0, 1e6)) });
  const group = boxes.map((_, i) => i);
  const find = (i: number): number => (group[i] === i ? i : (group[i] = find(group[i])));
  for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) if (boxes[i].box.intersectsBox(boxes[j].box)) group[find(i)] = find(j);
  const out = new Map<number, string[]>();
  boxes.forEach((b, i) => out.set(find(i), [...(out.get(find(i)) ?? []), b.name]));
  return [...out.values()].sort((a, b) => b.length - a.length);
}
