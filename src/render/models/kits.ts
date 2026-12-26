import * as THREE from 'three';
import { deckOf, HULLS, HullId, Kit, MainGun, parseKitKey, SIDE_GUNS, SideGun, sideMountKey, SystemId } from '../../game/kits';
import { mountOf } from '../../game/mounts';
import { barrelPivot, box, cylinder, factionColors, glowBox, glowMaterial, mounted, registerModelFamily, setRig } from '../models';

/**
 * Kits (game/kits.ts): units put together from parts, Patchwork's welded
 * scrap units first. Every model key `kit:...` is drawn here from the key
 * alone: the hull, the main gun on its turret, each side gun on a mount of
 * its own, and the system, round the points kits.ts gives. Each part is
 * built to touch what it's bolted to (test/kits.test.ts checks that no part
 * of any kit floats free).
 *
 * The hull wears the side's colour; the guns are bare metal with a dab of
 * the second colour, and a rust patch says it was a hulk once.
 */

const DARK = 0x2b2b2e;
const METAL = 0x5d6066;
const RUST = 0x7a4a32;
const LENS = 0xfff0c0;

export type Colors = { primary: number; secondary: number };

function tracks(length: number, width: number, height: number, gap: number): THREE.Object3D[] {
  return [-1, 1].map((side) => box(length, height, width, DARK, 0, height / 2, side * gap));
}

/** Where each hull carries its system: a spot on the deck clear of its guns (x, z), and where its side plates hang. */
const SPOTS: Record<HullId, { rear: [number, number]; plate: { y: number; z: number; length: number; height: number } }> = {
  wheels: { rear: [-0.88, -0.32], plate: { y: 0.66, z: 0.53, length: 1.2, height: 0.2 } },
  hover: { rear: [-0.7, 0], plate: { y: 0.6, z: 0.53, length: 1.0, height: 0.24 } },
  tracks: { rear: [-0.8, -0.33], plate: { y: 0.36, z: 0.87, length: 1.7, height: 0.3 } },
  heavy: { rear: [-1.12, 0], plate: { y: 0.42, z: 1.07, length: 2.1, height: 0.34 } },
};

export function hull(root: THREE.Object3D, kit: Kit, c: Colors): void {
  const h = HULLS[kit.hull];
  const b = h.body;
  root.add(box(b.length, b.height, b.width, c.primary, 0, b.y, 0));
  const deck = deckOf(h);
  switch (kit.hull) {
    case 'wheels':
      for (const x of [-0.62, 0.62]) for (const side of [-1, 1]) root.add(box(0.5, 0.5, 0.225, DARK, x, 0.25, side * 0.5));
      root.add(box(0.45, 0.2, 0.86, c.secondary, 0.72, deck + 0.09, 0)); // a low cab, under the gun's line
      root.add(box(0.6, h.main[1] - deck + 0.02, 0.6, METAL, h.main[0], (h.main[1] + deck) / 2 - 0.01, 0)); // the gun's riser
      root.add(box(0.5, 0.3, 0.3, RUST, -0.55, b.y, -0.37));
      break;
    case 'hover':
      root.add(box(2.0, 0.28, 1.2, DARK, 0, 0.26, 0)); // skirt
      root.add(box(0.35, 0.2, 1.06, c.secondary, 0.8, 0.5, 0)); // nose
      for (const side of [-1, 1]) root.add(box(0.4, 0.12, 0.26, METAL, -0.55, deck + 0.04, side * 0.33)); // lift fans
      root.add(box(0.6, 0.3, 0.3, RUST, 0.2, b.y, 0.37));
      break;
    case 'tracks':
      root.add(...tracks(2.4, 0.42, 0.48, 0.64));
      root.add(box(0.45, 0.26, 1.26, METAL, 0.9, 0.56, 0)); // a borrowed bumper
      root.add(box(0.8, 0.44, 0.5, RUST, -0.55, 0.72, -0.36)); // a patch off another hull
      break;
    case 'heavy':
      root.add(...tracks(2.9, 0.5, 0.56, 0.8));
      root.add(box(0.5, 0.35, 1.56, c.secondary, 1.15, 0.7, 0)); // glacis
      root.add(box(0.9, 0.5, 0.4, RUST, -0.3, 0.84, 0.6));
      break;
  }
}

/** The main gun on its turret: returns the turret and its pitching barrels. */
export function mainGun(root: THREE.Object3D, key: string, kit: Kit, c: Colors): { turret: THREE.Group; barrels: THREE.Group[] } {
  const turret = new THREE.Group();
  turret.position.set(...HULLS[kit.hull].main);
  root.add(turret);
  const gun: MainGun = kit.main;
  const g = barrelPivot(key, turret);
  switch (gun) {
    case 'cannon':
      turret.add(box(1.0, 0.42, 0.9, METAL, 0, 0.21, 0));
      turret.add(box(0.45, 0.14, 0.55, c.secondary, -0.2, 0.47, 0.05));
      g.add(box(1.4, 0.15, 0.15, DARK, 0.7, 0, 0));
      break;
    case 'autocannon':
      turret.add(box(0.8, 0.36, 0.75, METAL, 0, 0.18, 0));
      turret.add(box(0.3, 0.1, 0.5, c.secondary, -0.15, 0.4, 0));
      g.add(box(0.3, 0.22, 0.4, DARK, 0.05, 0, 0));
      for (const z of [0.12, -0.12]) g.add(box(0.9, 0.08, 0.08, DARK, 0.6, 0, z));
      break;
    case 'rockets':
      turret.add(box(0.5, 0.32, 0.5, METAL, 0, 0.16, 0));
      g.add(box(1.0, 0.45, 0.8, c.secondary, 0.2, 0, 0));
      for (const y of [0.1, -0.1]) for (const z of [0.2, -0.2]) g.add(box(0.1, 0.14, 0.14, DARK, 0.7, y, z));
      break;
    case 'mortar':
      turret.add(box(0.7, 0.3, 0.7, METAL, 0, 0.15, 0));
      turret.add(box(0.2, 0.12, 0.74, c.secondary, -0.2, 0.3, 0));
      g.add(box(0.95, 0.22, 0.22, DARK, 0.325, 0, 0));
      break;
    case 'flamer':
      turret.add(box(0.7, 0.4, 0.7, METAL, 0, 0.2, 0));
      turret.add(box(0.32, 0.34, 0.55, RUST, -0.45, 0.22, 0)); // fuel tank on the back
      g.add(box(0.7, 0.12, 0.12, DARK, 0.3, 0, 0));
      g.add(box(0.2, 0.2, 0.2, METAL, 0.75, 0, 0));
      break;
  }
  return { turret, barrels: [g] };
}

/** A side gun on its own mount, with its muzzles as the mount says. */
export function sideGun(root: THREE.Object3D, kit: Kit, slot: number, gun: SideGun, c: Colors): { turret: THREE.Group } {
  const mount = mountOf(sideMountKey(kit.hull, slot, gun))!;
  const t = new THREE.Group();
  t.position.set(...mount.turret);
  t.add(cylinder(0.12, 0.14, 0.08, 8, METAL, 0, 0.04, 0));
  switch (gun) {
    case 'mg':
      t.add(box(0.24, 0.12, 0.13, DARK, 0.02, 0.12, 0));
      t.add(box(0.42, 0.06, 0.06, DARK, 0.24, 0.12, 0));
      break;
    case 'pod':
      t.add(box(0.42, 0.22, 0.3, c.secondary, 0.07, 0.18, 0));
      break;
    case 'torch':
      t.add(box(0.3, 0.16, 0.16, METAL, 0, 0.14, 0));
      t.add(box(0.36, 0.07, 0.07, DARK, 0.32, 0.14, 0));
      break;
  }
  for (const [x, y, z] of SIDE_GUNS[gun].muzzles) {
    const m = new THREE.Object3D();
    m.name = 'muzzle';
    m.position.set(x, y, z);
    t.add(m);
  }
  root.add(t);
  return { turret: t };
}

export function system(root: THREE.Object3D, kit: Kit, sys: SystemId, c: Colors): void {
  const h = HULLS[kit.hull];
  const b = h.body;
  const deck = deckOf(h);
  const spot = SPOTS[kit.hull];
  const [x, z] = spot.rear;
  switch (sys) {
    case 'plating': {
      // Plates off other hulks hung along both sides (over the tracks on a tracked hull).
      const p = spot.plate;
      for (const side of [-1, 1]) root.add(box(p.length, p.height, 0.06, RUST, -0.05, p.y, side * p.z));
      break;
    }
    case 'smoke':
      for (const side of [-1, 1]) {
        root.add(box(0.2, 0.2, 0.2, METAL, x, deck + 0.08, z + side * 0.13));
        root.add(box(0.12, 0.05, 0.12, DARK, x, deck + 0.2, z + side * 0.13));
      }
      break;
    case 'jaws':
      // Two prongs out of the nose, low, with teeth turned in.
      for (const side of [-1, 1]) {
        root.add(box(0.55, 0.1, 0.1, METAL, b.length / 2 + 0.22, b.y - b.height * 0.2, side * 0.3));
        root.add(box(0.1, 0.14, 0.2, DARK, b.length / 2 + 0.44, b.y - b.height * 0.2, side * 0.21));
      }
      break;
    case 'mast':
      root.add(box(0.08, 1.12, 0.08, METAL, x, deck + 0.54, z));
      root.add(box(0.06, 0.08, 0.5, DARK, x, deck + 1.04, z));
      root.add(box(0.14, 0.14, 0.14, c.secondary, x, deck + 1.13, z));
      break;
    case 'pd': {
      root.add(box(0.28, 0.16, 0.28, METAL, x, deck + 0.06, z));
      root.add(box(0.22, 0.14, 0.18, DARK, x, deck + 0.2, z));
      const lens = glowBox(0.04, 0.06, 0.06, LENS);
      lens.position.set(x + 0.12, deck + 0.2, z);
      (lens as THREE.Mesh).material = glowMaterial(LENS);
      root.add(lens);
      break;
    }
  }
}

registerModelFamily('kit:', (faction, key) => {
  const kit = parseKitKey(key);
  if (!kit) throw new Error(`Not a kit: "${key}"`);
  const c = factionColors(faction);
  const root = new THREE.Group();
  hull(root, kit, c);
  const { turret, barrels } = mainGun(root, key, kit, c);
  const mounts = kit.sides.map((g, slot) => sideGun(root, kit, slot, g, c));
  if (kit.system) system(root, kit, kit.system, c);
  return setRig(root, { turret, ...mounted(key, root, turret, barrels), ...(mounts.length > 0 ? { mounts } : {}) });
});
