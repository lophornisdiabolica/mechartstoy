import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import '../src/render/models/units';
import { HULL_FLOORS, PART_SHAPES, PartShape } from '../src/game/partShapes';
import { liftMode, sourceParts, unitHull, unitHullIds } from '../src/game/parts';
import { liftUnitTurret, liftWeapon } from '../src/render/models/designs';
import { mountOf } from '../src/game/mounts';

/*
 * The garage's weapon sizes (game/partShapes.ts) come from the models: each
 * weapon part as the garage draws it (render/models/designs.ts), measured.
 * The game can't read the models (it never imports the renderer), so the
 * sizes live in a table, with the muzzles of guns the drawing placed
 * itself, and this test keeps it true. After changing a unit's model, run
 * `UPDATE_PART_SHAPES=1 npx vitest run test/partShapes.test.ts` to rewrite it.
 */

const r = (v: number, k = 100) => Math.round(v * k) / k + 0; // + 0 turns -0 into 0

/** The lowest point of a lifted turret, barrels aside, from its pivot. */
function floorOf(t: THREE.Object3D, barrels: THREE.Object3D[]): number {
  t.position.set(0, 0, 0);
  t.rotation.set(0, 0, 0);
  t.updateMatrixWorld(true);
  const body = new THREE.Box3();
  const inBarrels = (o: THREE.Object3D): boolean => {
    for (let q: THREE.Object3D | null = o; q && q !== t; q = q.parent) if (barrels.includes(q)) return true;
    return false;
  };
  t.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && !inBarrels(o)) body.expandByObject(o);
  });
  return body.isEmpty() ? new THREE.Box3().setFromObject(t).min.y : body.min.y;
}

/** For each real unit's hull, where its own turrets' lowest points were under each hardpoint: its deck. */
function measureHulls(): Record<string, number[]> {
  const out: Record<string, number[]> = {};
  for (const hull of unitHullIds()) {
    const u = unitHull(hull)!.unit;
    const slots: (number | null)[] = [null, ...(u.mounts ?? []).flatMap((m, i) => (mountOf(m.mount!)!.rides ? [] : [i]))];
    out[hull] = slots.map((slot) => {
      const lifted = liftUnitTurret(u, slot, 0);
      return lifted ? r(floorOf(lifted.turret, lifted.barrels)) : 0;
    });
  }
  return out;
}

function measure(): Record<string, PartShape | null> {
  const out: Record<string, PartShape | null> = {};
  for (const p of sourceParts()) {
    let lifted: ReturnType<typeof liftWeapon> = null;
    try {
      lifted = liftWeapon(p, 0);
    } catch {
      lifted = null;
    }
    if (!lifted) {
      out[p.id] = null;
      continue;
    }
    const t = lifted.turret;
    t.position.set(0, 0, 0);
    t.rotation.set(0, 0, 0);
    t.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(t);
    const s = box.getSize(new THREE.Vector3());
    // Its floor: the lowest point of the turret itself, not of barrels that may dip past the hull's nose.
    const floor = floorOf(t, lifted.barrels);
    const shape: PartShape = { box: [r(s.x), r(s.y), r(s.z), r(floor)] };
    if (liftMode(p) === 'guns') shape.muzzles = lifted.muzzles.map((m) => m.getWorldPosition(new THREE.Vector3()).toArray().map((v) => r(v, 1000)) as [number, number, number]);
    out[p.id] = shape;
  }
  return out;
}

describe('garage part shapes', () => {
  it('match the models', async () => {
    const now = measure();
    const hulls = measureHulls();
    // Node's own modules, without node's types in this project.
    const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
    if (env.UPDATE_PART_SHAPES) {
      const { writeFileSync } = (await import('node:fs' as string)) as { writeFileSync(path: URL, text: string): void };
      const v3 = (v: readonly number[]) => `[${v.join(', ')}]`;
      const lines = Object.entries(now).map(([id, s]) => `  '${id}': ${s ? `{ box: ${v3(s.box)}${s.muzzles ? `, muzzles: [${s.muzzles.map(v3).join(', ')}]` : ''} }` : 'null'},`);
      const file = `import type { V3 } from './mounts';

/*
 * Each garage weapon part as the garage draws it (render/models/designs.ts):
 * \`box\` is its turret's length, height and width (model units) and how far
 * its lowest point is above the turret's pivot (a turret that stood on its
 * unit's shoulders hangs below them); \`muzzles\` are where the drawing put
 * the muzzles of a mech's fixed guns on a garage turret. Null where the
 * weapon is fixed to its unit's body and is drawn as a scrap gun.
 * Generated from the models by test/partShapes.test.ts: don't edit by hand.
 * parts.ts gives each weapon its size class from these.
 */
export interface PartShape {
  box: readonly [number, number, number, number];
  muzzles?: V3[];
}

export const PART_SHAPES: Record<string, PartShape | null> = {
${lines.join('\n')}
};
`;
      const hullLines = Object.entries(hulls).map(([id, f]) => `  ${id}: ${v3(f)},`);
      writeFileSync(new URL('../src/game/partShapes.ts', import.meta.url), `${file}
/** Each real unit's hull (parts.ts unitHull): how far below each hardpoint its own turret's lowest point was, its deck there. Generated with the table above. */
export const HULL_FLOORS: Record<string, readonly number[]> = {
${hullLines.join('\n')}
};
`);
      return;
    }
    expect(PART_SHAPES, 'a model changed size: run UPDATE_PART_SHAPES=1 npx vitest run test/partShapes.test.ts').toEqual(now);
    expect(HULL_FLOORS, 'a model changed size: run UPDATE_PART_SHAPES=1 npx vitest run test/partShapes.test.ts').toEqual(hulls);
  });
});
