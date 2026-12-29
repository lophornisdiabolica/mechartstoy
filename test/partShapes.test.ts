import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import '../src/render/models/units';
import { HULL_FLOORS, HULL_SEATS, HULL_TOPS, HULL_TURRETS, PART_SHAPES, PartShape } from '../src/game/partShapes';
import { hardpointsOf, isWalkerHull, liftMode, partSlot, sourceParts, unitHull, unitHullIds } from '../src/game/parts';
import { hardpointAt } from '../src/game/garage';
import { HULLS, HullId } from '../src/game/kits';
import { hull as drawScrapHull } from '../src/render/models/kits';
import { factionColors } from '../src/render/models';
import { hullTopsOf, isRealTurret, liftUnitTurret, stripOwnGun, turretBody, unitHullModel, liftWeapon, strippedHull, undersideOf } from '../src/render/models/designs';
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
    // Its underside as it turns and pitches, for the garage's spacers.
    const from = partSlot(p)!;
    const m = mountOf(from.mount === null ? from.unit.model : from.unit.mounts![from.mount].mount!)!;
    const pitches = [0, m.rest ?? 0, Math.min(0.6, m.elev?.[1] ?? 0)];
    const u = undersideOf(t, lifted.barrels, pitches);
    shape.under = u.under.map((v) => r(v));
    shape.fore = u.fore.map((v) => r(v));
    shape.aft = u.aft.map((v) => r(v));
    t.updateMatrixWorld(true);
    if (liftMode(p) === 'guns') shape.muzzles = lifted.muzzles.map((m) => m.getWorldPosition(new THREE.Vector3()).toArray().map((v) => r(v, 1000)) as [number, number, number]);
    out[p.id] = shape;
  }
  return out;
}

describe('garage part shapes', () => {
  it('match the models', async () => {
    const now = measure();
    const hulls = measureHulls();
    // Every hull's top round each hardpoint, above the deck there (decks from the floors just measured).
    const tops: Record<string, number[][][]> = {};
    const turrets: Record<string, boolean[]> = {};
    // Where a weapon stands on each walker's torso: the middle of the top of its biggest piece (not a head or an aerial), its own gun taken off.
    const seats: Record<string, number[]> = {};
    for (const h of unitHullIds().filter(isWalkerHull)) {
      const u = unitHull(h)!.unit;
      const kept = unitHullModel(h, 0, [true]).kept[0]!;
      stripOwnGun(kept, mountOf(u.model)!.muzzles);
      kept.turret.updateMatrixWorld(true);
      const inv = new THREE.Matrix4().copy(kept.turret.matrixWorld).invert();
      let body = new THREE.Box3();
      let most = 0;
      kept.turret.traverse((o) => {
        if (!(o as THREE.Mesh).isMesh) return;
        const b = new THREE.Box3().setFromObject(o).applyMatrix4(inv);
        const s = b.getSize(new THREE.Vector3());
        if (s.x * s.y * s.z > most) [most, body] = [s.x * s.y * s.z, b];
      });
      seats[h] = [r((body.min.x + body.max.x) / 2), r(body.max.y), r(body.max.z), r(body.max.y - 0.2 * (body.max.y - body.min.y))];
    }
    const c = factionColors(0);
    for (const h of [...(Object.keys(HULLS) as HullId[]), ...unitHullIds()]) {
      const scrap = h in HULLS;
      let root: THREE.Object3D;
      if (scrap) {
        root = new THREE.Group();
        drawScrapHull(root, { hull: h as HullId, main: 'cannon', sides: HULLS[h as HullId].sides.map(() => 'mg' as const) }, c);
      } else root = strippedHull(h, 0);
      const u = unitHull(h)?.unit;
      const mounts: (number | null)[] = u ? [null, ...(u.mounts ?? []).flatMap((m, i) => (mountOf(m.mount!)!.rides ? [] : [i]))] : [];
      tops[h] = hardpointsOf(h)!.map((_, slot) => {
        const at = hardpointAt(h, slot);
        return hullTopsOf(root, at, at[1] + (scrap ? 0 : hulls[h][slot])).map((t) => t.map((v) => r(v)));
      });
      if (!u) continue;
      // Whether each hardpoint's own gun sat in a real turret, a body round its barrels' pivot, which the garage keeps (garage.ts fitting):
      // a tank's turret is; a truck's turntable ring, post or pedestal isn't.
      turrets[h] = mounts.map((mi) => {
        const m = mountOf(mi === null ? u.model : u.mounts![mi].mount!)!;
        const own = liftUnitTurret(u, mi, 0);
        if (!own || !m.pivot || own.barrels.length === 0) return false;
        return isRealTurret(turretBody(own.turret, own.barrels));
      });
    }
    // Node's own modules, without node's types in this project.
    const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env ?? {};
    if (env.UPDATE_PART_SHAPES) {
      const { writeFileSync } = (await import('node:fs' as string)) as { writeFileSync(path: URL, text: string): void };
      const v3 = (v: readonly number[]) => `[${v.join(', ')}]`;
      const lines = Object.entries(now).map(([id, s]) => `  '${id}': ${s ? `{ box: ${v3(s.box)}${s.muzzles ? `, muzzles: [${s.muzzles.map(v3).join(', ')}]` : ''}${s.under ? `, under: ${v3(s.under)}` : ''}${s.fore ? `, fore: ${v3(s.fore)}, aft: ${v3(s.aft!)}` : ''} }` : 'null'},`);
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
  /** Its underside as it turns: the lowest point at each radius bin from its pivot (render/models/designs.ts undersideOf). */
  under?: number[];
  /** Its underside ahead of and behind the pivot, pointing ahead (undersideOf). */
  fore?: number[];
  aft?: number[];
}

export const PART_SHAPES: Record<string, PartShape | null> = {
${lines.join('\n')}
};
`;
      const hullLines = Object.entries(hulls).map(([id, f]) => `  ${id}: ${v3(f)},`);
      const topLines = Object.entries(tops).map(([id, t]) => `  ${id}: [${t.map((s) => `[${s.map(v3).join(', ')}]`).join(', ')}],`);
      writeFileSync(new URL('../src/game/partShapes.ts', import.meta.url), `${file}
/** Each real unit's hull (parts.ts unitHull): how far below each hardpoint its own turret's lowest point was, its deck there. Generated with the table above. */
export const HULL_FLOORS: Record<string, readonly number[]> = {
${hullLines.join('\n')}
};

/** Every hull's top round each hardpoint, all round, ahead and behind (render/models/designs.ts hullTopsOf): what a weapon there has to clear. Generated with the tables above. */
export const HULL_TOPS: Record<string, readonly (readonly (readonly number[])[])[]> = {
${topLines.join('\n')}
};

/** Each real unit's hull: whether each hardpoint's own gun sat in a real turret (not just a ring or post), which the garage keeps. Generated with the tables above. */
export const HULL_TURRETS: Record<string, readonly boolean[]> = {
${Object.entries(turrets).map(([id, t]) => `  ${id}: [${t.join(', ')}],`).join('\n')}
};

/** Each walker's hull, from its torso's pivot: the middle of its main block's top (x, y), its right side (z) and shoulder height, where weapons stand on it (garage.ts atopOffset). Generated with the tables above. */
export const HULL_SEATS: Record<string, readonly number[]> = {
${Object.entries(seats).map(([id, t]) => `  ${id}: ${v3(t)},`).join('\n')}
};
`);
      return;
    }
    expect(PART_SHAPES, 'a model changed size: run UPDATE_PART_SHAPES=1 npx vitest run test/partShapes.test.ts').toEqual(now);
    expect(HULL_FLOORS, 'a model changed size: run UPDATE_PART_SHAPES=1 npx vitest run test/partShapes.test.ts').toEqual(hulls);
    expect(HULL_TOPS, 'a model changed size: run UPDATE_PART_SHAPES=1 npx vitest run test/partShapes.test.ts').toEqual(tops);
    expect(HULL_TURRETS, 'a model changed size: run UPDATE_PART_SHAPES=1 npx vitest run test/partShapes.test.ts').toEqual(turrets);
    expect(HULL_SEATS, 'a model changed size: run UPDATE_PART_SHAPES=1 npx vitest run test/partShapes.test.ts').toEqual(seats);
  });
});
