import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import { barrelPivot, box, cylinder, factionColors, flatMaterial, markShared, mounted, registerModel, setRig } from '../models';
import { makeLeg, ownMount, tracks, walker, wheels } from './units';

/*
 * Glacis's models (game/glacis.ts): wedge-fronted armour. The sloped
 * fronts are solids cut from their corner points (`facets`), so a wedge is
 * one clean piece rather than boxes turned against each other. Each front
 * comes to a point on the nose with its faces swept back about as far as
 * the sim's wedge (WEDGE in glacis.ts), which is what shots glance off.
 */

const DARK = 0x2b2b2e;
const METAL = 0x5d6066;
const GLASS = 0x9fe3ff;

const shared = new Map<string, THREE.BufferGeometry>();

/** A solid through the corner points given (x, y, z), mirrored across z = 0 for every point off the middle. */
function facets(points: [number, number, number][], color: number): THREE.Mesh {
  const key = points.map((p) => p.join(',')).join(';');
  let g = shared.get(key);
  if (!g) {
    const all = points.flatMap(([x, y, z]) => (z === 0 ? [new THREE.Vector3(x, y, 0)] : [new THREE.Vector3(x, y, z), new THREE.Vector3(x, y, -z)]));
    shared.set(key, (g = markShared(new ConvexGeometry(all))));
  }
  return new THREE.Mesh(g, flatMaterial(color));
}

// The wedge tank: a wedge hull sitting on its tracks, its nose a low point with both faces swept back, and a low
// wedge turret with a plain cannon.
registerModel('wedgeTank', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...tracks(2.4, 0.42, 0.45, 0.62));
  root.add(box(2.1, 0.3, 0.82, METAL, -0.1, 0.3, 0)); // the belly between the tracks
  root.add(facets([[-1.15, 0.45, 0.72], [-1.15, 0.82, 0.72], [0.2, 0.45, 0.72], [0.2, 0.82, 0.72], [1.3, 0.45, 0], [1.3, 0.58, 0]], primary));
  root.add(box(0.5, 0.06, 1.0, secondary, -0.75, 0.85, 0)); // the engine deck's band
  const turret = new THREE.Group();
  turret.position.set(-0.2, 0.82, 0);
  turret.add(facets([[-0.5, 0, 0.42], [-0.5, 0.34, 0.36], [0.15, 0, 0.42], [0.15, 0.34, 0.3], [0.55, 0, 0], [0.5, 0.22, 0]], primary));
  turret.add(box(0.26, 0.08, 0.4, secondary, -0.3, 0.37, 0)); // the hatch
  const gun = barrelPivot('wedgeTank', turret);
  gun.add(box(1.2, 0.13, 0.13, DARK, 0.6, 0, 0));
  root.add(turret);
  return setRig(root, { turret, ...mounted('wedgeTank', root, turret, [gun]) });
});

// The shield truck: a great plate bent to a point and leaning back, mounted ahead of a low cab, with a machine gun on a
// post over the cab.
registerModel('shieldTruck', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...wheels([-0.65, 0.42], 0.5, 0.46));
  root.add(box(1.7, 0.22, 0.9, METAL, -0.1, 0.5, 0)); // chassis
  root.add(box(0.6, 0.45, 0.86, secondary, 0.05, 0.835, 0)); // cab
  root.add(box(0.06, 0.18, 0.66, GLASS, -0.27, 0.92, 0)); // its back window
  root.add(box(0.8, 0.2, 0.9, METAL, -0.6, 0.71, 0)); // bed
  // The plate: its front comes to a point, and its back is filled in flat so it stands as one solid slab.
  root.add(facets([[1.2, 0.38, 0], [0.85, 0.38, 0.62], [0.7, 1.2, 0], [0.45, 1.2, 0.62], [1.08, 0.38, 0], [0.73, 0.38, 0.62], [0.58, 1.2, 0], [0.33, 1.2, 0.62]], primary));
  const turret = new THREE.Group();
  turret.position.set(0.05, 1.06, 0);
  turret.add(box(0.1, 0.32, 0.1, DARK, 0, 0.16, 0));
  const gun = barrelPivot('shieldTruck', turret);
  gun.add(box(0.68, 0.09, 0.09, DARK, 0.31, 0, 0));
  root.add(turret);
  return setRig(root, { turret, ...mounted('shieldTruck', root, turret, [gun]) });
});

// The tank destroyer: a low casemate, sloped all round and pointed at the front, a long gun through a mantlet in its
// sloped front. No turret: the whole hull turns to aim.
registerModel('tankDestroyer', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...tracks(2.5, 0.42, 0.42, 0.62));
  root.add(box(2.2, 0.28, 0.82, METAL, -0.1, 0.28, 0)); // the belly
  root.add(facets([[-1.2, 0.42, 0.72], [-1.2, 0.95, 0.58], [0.9, 0.42, 0.72], [1.3, 0.42, 0.4], [0.4, 0.95, 0.5]], primary));
  root.add(box(0.5, 0.06, 0.9, secondary, -0.75, 0.98, 0)); // a band on the roof
  root.add(cylinder(0.16, 0.2, 0.18, 8, METAL, 0.82, 0.72, 0).rotateZ(-Math.PI / 2)); // the mantlet, in the sloped front
  root.add(box(1.55, 0.14, 0.14, DARK, 1.525, 0.72, 0)); // the long gun
  root.add(box(0.22, 0.2, 0.2, METAL, 2.27, 0.72, 0)); // its muzzle brake
  return setRig(root, { ...mounted('tankDestroyer', root, null) });
});

// The flank scout: a light car with no plate to speak of, low and quick, a twin autocannon in a little turret.
registerModel('flankScout', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...wheels([-0.45, 0.45], 0.38, 0.34));
  root.add(box(1.3, 0.24, 0.66, primary, 0, 0.42, 0)); // the body
  root.add(box(0.5, 0.2, 0.56, secondary, -0.1, 0.64, 0)); // the crew tub
  const turret = new THREE.Group();
  turret.position.set(-0.1, 0.74, 0);
  turret.add(box(0.4, 0.16, 0.36, primary, 0, 0.08, 0));
  const gun = barrelPivot('flankScout', turret);
  for (const z of [-0.07, 0.07]) gun.add(box(0.5, 0.05, 0.05, DARK, 0.25, 0, z));
  root.add(turret);
  return setRig(root, { turret, ...mounted('flankScout', root, turret, [gun]) });
});

// The Prow: a four-legged walker whose whole body is a ship's bow, sharp at the front and swept back, a steel cutwater
// down its nose to ram with, and a deckhouse with a twin-gun wedge turret of its own.
registerModel('prow', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 2.35;
  root.add(body);
  body.add(facets([[-1.9, -0.5, 1.1], [-1.9, 0.6, 1.0], [0.3, -0.5, 1.15], [0.3, 0.6, 1.05], [2.3, -0.6, 0], [1.9, 0.5, 0]], primary));
  body.add(facets([[2.45, -0.65, 0], [2.1, -0.65, 0.12], [2.02, 0.45, 0], [1.95, 0.45, 0.08]], METAL)); // the cutwater
  body.add(box(1.4, 0.5, 1.2, secondary, -0.8, 0.85, 0)); // the deckhouse
  body.add(box(0.06, 0.16, 0.9, GLASS, -0.08, 0.95, 0)); // its bridge window
  const guns = ownMount(root, 'prow#guns', (t) => {
    t.add(facets([[-0.5, 0, 0.45], [-0.5, 0.4, 0.4], [0.35, 0, 0.45], [0.3, 0.4, 0.35], [0.7, 0, 0], [0.55, 0.35, 0]], primary));
  }, (pivot) => {
    for (const z of [-0.22, 0.22]) pivot.add(box(1.1, 0.14, 0.14, DARK, 0.55, 0, z));
  });
  const legs = [[1, -1], [1, 1], [-1, 1], [-1, -1]].map(([end, side]) => {
    const leg = makeLeg(0.95, 0.95, 0.34, METAL, DARK);
    leg.hip.position.set(end * 1.1, -0.45, side * 0.95);
    body.add(leg.hip);
    return leg;
  });
  return setRig(root, { ...walker(legs, body, 1.3, 0.3), ...mounted('prow', root, null), mounts: [guns] });
});

// Glacis's proving ground: a shed beside a great sloped test plate on a steel frame, where its armour is shot at.
registerModel('bld:provingGround', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const g = new THREE.Group();
  g.add(box(5, 0.25, 5, 0xb9b4a8, 0, 0.12, 0));
  g.add(box(3.2, 1.8, 2.2, 0xd9cfbd, -0.6, 1.15, -1.1)); // the shed
  g.add(box(3.3, 0.15, 2.3, secondary, -0.6, 2.12, -1.1)); // its roof
  g.add(box(1.2, 1.2, 0.06, DARK, -0.6, 0.85, -0.02)); // its door
  // The test plate, leaning back on its frame, a wedge like the tanks' fronts.
  const plate = facets([[1.9, 0.25, 0], [1.55, 0.25, 0.9], [1.2, 2.0, 0], [0.9, 2.0, 0.9], [1.75, 0.25, 0], [1.4, 0.25, 0.9], [1.05, 2.0, 0], [0.75, 2.0, 0.9]], primary);
  plate.position.z = 1.2;
  g.add(plate);
  for (const z of [0.5, 1.9]) g.add(box(0.12, 1.75, 0.12, 0x7a7e85, 0.8, 1.12, z)); // the frame behind it
  g.add(box(0.1, 0.12, 1.5, 0x7a7e85, 0.8, 1.95, 1.2));
  return g;
});
