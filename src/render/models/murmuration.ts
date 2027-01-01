import * as THREE from 'three';
import { barrelPivot, box, cylinder, factionColors, glowBox, mounted, registerModel, setRig } from '../models';

/*
 * Murmuration's models (game/murmuration.ts): a flock's lead drone, the
 * roost truck, the Aurora and the rookery. A flock's other drones aren't
 * part of its model: render/flocks.ts draws them round the lead, the same
 * dart shape (DRONE_PARTS), so the lead is just one of the flock.
 */

const DARK = 0x2b2b2e;
const METAL = 0x5d6066;
const GLASS = 0x9fe3ff;
const CONCRETE = 0xb9b4a8;
/** The Aurora's pale wings. */
const PALE = 0xd3d9de;
/** The Aurora's light vanes, kept small (the drones' shields carry the colour). */
const VANE = 0x7dffc8;

/**
 * One drone of a flock, a little dart: a body, swept wings and a pale eye, as
 * [w, h, d, x, y, z, which colour: 0 primary, 1 secondary, 2 eye]. Shared with
 * the flock layer so every drone looks the same as the lead.
 */
export const DRONE_PARTS: readonly (readonly [number, number, number, number, number, number, 0 | 1 | 2])[] = [
  [0.34, 0.07, 0.09, 0, 0.1, 0, 0],
  [0.12, 0.03, 0.4, -0.04, 0.1, 0, 1],
  [0.05, 0.04, 0.05, 0.16, 0.12, 0, 2],
];
export const DRONE_EYE = 0xe8fff6;
/** How much bigger a flying flock's drones are drawn than the perched ones, so a flock reads as a cloud from the battle camera. */
export const DRONE_SCALE = 1.7;

function dart(primary: number, secondary: number, x = 0, y = 0, z = 0): THREE.Mesh[] {
  return DRONE_PARTS.map(([w, h, d, px, py, pz, c]) => box(w, h, d, c === 0 ? primary : c === 1 ? secondary : DRONE_EYE, px + x, py + y, pz + z));
}

registerModel('flock', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  // The lead drone turns to face what the flock is shooting at.
  const turret = new THREE.Group();
  const drone = new THREE.Group();
  drone.add(...dart(primary, secondary));
  drone.scale.setScalar(DRONE_SCALE);
  turret.add(drone);
  root.add(turret);
  return setRig(root, { turret, ...mounted('flock', root, turret), bank: 0.9, flies: true });
});

// The roost truck: a three-axle flatbed with two racks of perch bars on it, a few drones resting on them,
// and a machine gun on the cab roof.
registerModel('roostTruck', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  for (const x of [-0.75, 0.05, 0.75]) for (const side of [-1, 1]) root.add(box(0.44, 0.44, 0.2, DARK, x, 0.22, side * 0.5));
  root.add(box(2.4, 0.25, 1.0, METAL, 0, 0.5, 0)); // chassis
  root.add(box(0.6, 0.6, 0.98, primary, 0.85, 0.92, 0)); // cab
  root.add(box(0.06, 0.25, 0.7, GLASS, 1.16, 1.02, 0));
  root.add(box(1.6, 0.1, 0.96, secondary, -0.35, 0.67, 0)); // the bed
  // Two racks across the bed: posts at the sides, three perch bars between them, one above another.
  for (const x of [-0.85, 0.15]) {
    for (const side of [-1, 1]) root.add(box(0.08, 0.9, 0.08, METAL, x, 1.17, side * 0.42));
    for (const y of [0.9, 1.2, 1.5]) root.add(box(0.05, 0.05, 0.84, primary, x, y, 0));
  }
  // Drones resting on the bars, facing out over the side.
  for (const [x, y, z] of [[-0.85, 1.2, 0.2], [0.15, 1.5, -0.2], [0.15, 0.9, 0.22]] as const) {
    const d = new THREE.Group();
    d.add(...dart(primary, secondary));
    d.position.set(x, y + 0.025 - 0.065, z);
    d.rotation.y = z > 0 ? -Math.PI / 2 : Math.PI / 2;
    root.add(d);
  }
  const turret = new THREE.Group();
  turret.position.set(0.75, 1.2, 0);
  turret.add(box(0.26, 0.12, 0.26, DARK, 0, 0.06, 0));
  const gun = barrelPivot('roostTruck', turret);
  gun.add(box(0.55, 0.07, 0.07, DARK, 0.27, 0, 0));
  root.add(turret);
  return setRig(root, { turret, ...mounted('roostTruck', root, turret, [gun]) });
});

// The Aurora: a great glider, a slim dark fuselage under long pale wings with a row of small light vanes
// along each, a T-tail on a boom and a lance turret under the nose.
registerModel('aurora', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(box(2.8, 0.36, 0.5, primary, 0.2, 0.4, 0)); // fuselage
  root.add(box(0.5, 0.26, 0.36, primary, 1.82, 0.36, 0)); // nose
  root.add(box(0.6, 0.16, 0.34, GLASS, 1.2, 0.64, 0)); // canopy
  root.add(box(1.1, 0.1, 7.2, PALE, 0.2, 0.62, 0)); // the wings, one long span
  root.add(box(0.16, 0.11, 7.0, secondary, -0.3, 0.62, 0)); // trailing edge trim
  // Small light vanes standing up along the wings.
  for (const z of [-3.0, -2.2, -1.4, 1.4, 2.2, 3.0]) {
    const v = glowBox(0.3, 0.1, 0.06, VANE);
    v.position.set(0.2, 0.72, z);
    root.add(v);
  }
  root.add(box(2.0, 0.14, 0.14, primary, -2.0, 0.45, 0)); // tail boom
  root.add(box(0.4, 0.7, 0.08, primary, -2.85, 0.8, 0)); // fin
  root.add(box(0.36, 0.06, 1.8, PALE, -2.9, 1.18, 0)); // tailplane, on top of the fin
  const turret = new THREE.Group();
  turret.position.set(1.3, 0.15, 0);
  turret.add(box(0.4, 0.2, 0.36, DARK, 0, 0.0, 0));
  turret.add(box(0.5, 0.07, 0.07, DARK, 0.35, -0.12, 0)); // the lance
  turret.add(glowBox(0.08, 0.08, 0.08, VANE).translateX(0.62).translateY(-0.12));
  root.add(turret);
  return setRig(root, { turret, ...mounted('aurora', root, turret), bank: 0.5, flies: true });
});

// The rookery: a lattice tower of perch bars on a concrete pad, a low hut beside it, drones resting on the bars.
registerModel('bld:rookery', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const g = new THREE.Group();
  g.add(box(4.6, 0.25, 4.6, CONCRETE, 0, 0.12, 0));
  g.add(box(1.8, 1.0, 1.5, 0x8a8478, -1.2, 0.75, -1.3)); // hut
  g.add(box(2.0, 0.16, 1.7, primary, -1.2, 1.33, -1.3)); // its roof
  // Four corner posts, and perch bars round the tower at four heights.
  const half = 0.8;
  for (const x of [-half, half]) for (const z of [-half, half]) g.add(box(0.14, 3.5, 0.14, METAL, 0.6 + x, 2.0, 0.6 + z));
  // The bars end inside the posts; those across one way sit a little above those across the other.
  for (const y of [1.2, 2.0, 2.8, 3.6]) {
    for (const z of [-half, half]) g.add(box(1.6, 0.07, 0.07, y === 3.6 ? secondary : primary, 0.6, y, 0.6 + z));
    for (const x of [-half, half]) g.add(box(0.07, 0.07, 1.6, y === 3.6 ? secondary : primary, 0.6 + x, y + 0.1, 0.6));
  }
  g.add(cylinder(1.2, 1.2, 0.08, 12, secondary, 0.6, 3.77, 0.6)); // cap disc over the posts
  // Drones perched on the bars, facing out.
  for (const [y, side] of [[2.0, 1], [2.8, -1], [1.2, -1], [3.6, 1]] as const) {
    const d = new THREE.Group();
    d.add(...dart(primary, secondary));
    d.position.set(0.6 + side * 0.2, y + 0.035 - 0.065, 0.6 + side * half);
    d.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    g.add(d);
  }
  return g;
});
