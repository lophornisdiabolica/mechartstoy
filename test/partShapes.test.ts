import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import '../src/render/models/units';
import { PART_SHAPES } from '../src/game/partShapes';
import { sourceParts } from '../src/game/parts';
import { liftTurret } from '../src/render/models/designs';

/*
 * The garage's weapon sizes (game/partShapes.ts) come from the models: each
 * weapon part's turret, lifted off its unit's model as the garage draws it,
 * measured across. The game can't read the models (it never imports the
 * renderer), so the sizes live in a table, and this test keeps it true.
 * After changing a unit's model, run
 * `UPDATE_PART_SHAPES=1 npx vitest run test/partShapes.test.ts` to rewrite it.
 */

const r2 = (v: number) => Math.round(v * 100) / 100 + 0; // + 0 turns -0 into 0

function measure(): Record<string, [number, number, number, number] | null> {
  const out: Record<string, [number, number, number, number] | null> = {};
  for (const p of sourceParts()) {
    let lifted: THREE.Object3D | null = null;
    try {
      lifted = liftTurret(p, 0)?.turret ?? null;
    } catch {
      lifted = null;
    }
    if (!lifted) {
      out[p.id] = null;
      continue;
    }
    lifted.position.set(0, 0, 0);
    lifted.rotation.set(0, 0, 0);
    lifted.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(lifted);
    const s = box.getSize(new THREE.Vector3());
    out[p.id] = [r2(s.x), r2(s.y), r2(s.z), r2(box.min.y)];
  }
  return out;
}

describe('garage part shapes', () => {
  it('match the models', async () => {
    const now = measure();
    // Node's own modules, without node's types in this project.
    const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
    if (env.UPDATE_PART_SHAPES) {
      const { writeFileSync } = (await import('node:fs' as string)) as { writeFileSync(path: URL, text: string): void };
      const lines = Object.entries(now).map(([id, s]) => `  '${id}': ${s ? `[${s.join(', ')}]` : 'null'},`);
      const file = `/*
 * How big each garage weapon part's turret is, lifted off its unit's model
 * (length, height, width, model units) and how far its lowest point is
 * above the turret's pivot (a turret that stood on its unit's shoulders
 * hangs below them), or null where the weapon is fixed
 * to its unit's body and can't be lifted (it's drawn as a scrap gun).
 * Generated from the models by test/partShapes.test.ts: don't edit by hand.
 * parts.ts gives each weapon its size class from these.
 */
export const PART_SHAPES: Record<string, readonly [number, number, number, number] | null> = {
${lines.join('\n')}
};
`;
      writeFileSync(new URL('../src/game/partShapes.ts', import.meta.url), file);
      return;
    }
    expect(PART_SHAPES, 'a model changed size: run UPDATE_PART_SHAPES=1 npx vitest run test/partShapes.test.ts').toEqual(now);
  });
});
