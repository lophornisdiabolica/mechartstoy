import * as THREE from 'three';
import { hardpointAt, lookOf, parseDesignKey, seat } from '../../game/garage';
import { partSlot, weaponPart, WeaponPart } from '../../game/parts';
import { mountOf } from '../../game/mounts';
import { createModel, factionColors, getRig, mounted, registerModelFamily, setRig } from '../models';
import { hull, mainGun, sideGun, system } from './kits';
import { kitKey } from '../../game/kits';

/*
 * Garage designs (game/garage.ts), drawn from their model key
 * `gd:<hull>:<part>/<part>:<systems>`: the hull and systems as Patchwork's
 * kits draw them (kits.ts), and each weapon as it looks on its own unit.
 * Its turret is lifted off that unit's model, barrels, muzzle markers and
 * all, and set on the hardpoint, painted in the design's colours (the
 * model is built for the design's side). The mount data in game/garage.ts
 * keeps the source mount's pivot and muzzles in that turret's own space,
 * so shots leave the barrels where they did on the source unit.
 *
 * A weapon fixed to its unit's body (no turret of its own to lift; the
 * parts table, partShapes.ts, has null for it) is drawn as the scrap gun
 * nearest its kind instead.
 */

const isInside = (o: THREE.Object3D, root: THREE.Object3D): boolean => {
  for (let p = o.parent; p; p = p.parent) if (p === root) return true;
  return false;
};

/**
 * A weapon part's turret, lifted off a fresh model of its unit built for
 * `faction`, with any other weapon that rode on it taken off (a walker's
 * shoulder guns ride its torso). Null if the weapon has no turret of its
 * own to lift.
 */
export function liftTurret(part: WeaponPart, faction: number): { turret: THREE.Object3D; barrels: THREE.Object3D[] } | null {
  const slot = partSlot(part);
  if (!slot) return null;
  const { unit, mount } = slot;
  const key = mount === null ? unit.model : unit.mounts?.[mount]?.mount;
  const m = key ? mountOf(key) : undefined;
  if (!m || m.hull) return null;
  const src = createModel(unit.model, faction);
  const rig = getRig(src);
  const own = mount === null ? { turret: rig?.turret, barrels: rig?.barrels } : rig?.mounts?.[mount];
  const turret = own?.turret;
  if (!turret || turret === src) return null;
  for (const other of rig?.mounts ?? []) if (other.turret && other.turret !== turret && isInside(other.turret, turret)) other.turret.removeFromParent();
  turret.removeFromParent();
  turret.position.set(0, 0, 0);
  turret.rotation.set(0, 0, 0);
  return { turret, barrels: own?.barrels ?? [] };
}

/** The muzzle markers inside a lifted turret, in order. */
function muzzlesIn(o: THREE.Object3D): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  o.traverse((c) => {
    if (c.name === 'muzzle') out.push(c);
  });
  return out;
}

registerModelFamily('gd:', (faction, key) => {
  const d = parseDesignKey(key);
  if (!d) throw new Error(`Not a garage design: "${key}"`);
  const c = factionColors(faction);
  const look = lookOf(d);
  const root = new THREE.Group();
  hull(root, look, c);
  const parts = d.weapons.map((id) => weaponPart(id)!);
  // The main weapon on the turret ring.
  const main = parts[0].lifted ? liftTurret(parts[0], faction) : null;
  let rig: { turret: THREE.Object3D; barrels?: THREE.Object3D[]; muzzles?: THREE.Object3D[] };
  if (main) {
    const at = seat(parts[0], hardpointAt(d.hull, 0));
    main.turret.position.set(at[0], at[1], at[2]);
    root.add(main.turret);
    rig = { turret: main.turret, ...(main.barrels.length ? { barrels: main.barrels } : {}), muzzles: muzzlesIn(main.turret) };
  } else {
    const kk = kitKey(look);
    const { turret, barrels } = mainGun(root, kk, look, c);
    rig = { turret, ...mounted(kk, root, turret, barrels) };
  }
  // The side weapons, each on its own mount.
  const mounts = parts.slice(1).map((p, k) => {
    const lifted = p.lifted ? liftTurret(p, faction) : null;
    if (!lifted) return sideGun(root, look, k, look.sides[k], c);
    const at = seat(p, hardpointAt(d.hull, k + 1));
    lifted.turret.position.set(at[0], at[1], at[2]);
    root.add(lifted.turret);
    return { turret: lifted.turret, ...(lifted.barrels.length ? { barrels: lifted.barrels } : {}) };
  });
  for (const s of d.systems) system(root, look, s, c);
  return setRig(root, { ...rig, ...(mounts.length ? { mounts } : {}) });
});
