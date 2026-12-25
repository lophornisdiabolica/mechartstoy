import * as THREE from 'three';
import { mountOf } from '../../game/mounts';
import { barrelPivot, box, cylinder, factionColors, glowBox, mounted, registerModel, setRig } from '../models';
import { bogie, buffers, makeLeg, railBarrel, telescope, walker } from './units';

/*
 * The Long Gun's models (a boss's sandbox doctrine; see game/longgun.ts):
 * the Gun on its turntable, the little brother rail guns, and the observer
 * walkers that spot for them. Each has variants up for a pick in the model
 * viewer (registered as 'model~b' and so on); the plain key is variant A.
 * The variants share their unit's mount, so they shoot from the same place.
 */

const DARK = 0x2b2b2e;
const METAL = 0x5d6066;
/** Poured concrete for the turntable's pit. */
const CONCRETE = 0x8d8a82;

/** The turntable the Gun stands on: a round concrete pit with a ring rail in it. Fixed; the gun turns on top. */
function turntable(root: THREE.Group): void {
  root.add(cylinder(2.5, 2.6, 0.3, 24, CONCRETE, 0, 0.15, 0)); // the pit's rim
  root.add(cylinder(2.25, 2.25, 0.06, 24, DARK, 0, 0.33, 0)); // the pit's floor, sunk a little inside the rim
  // The ring rail the carriage's wheels run round.
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.9, 0.07, 6, 32), new THREE.MeshLambertMaterial({ color: METAL }));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.4;
  root.add(ring);
  root.add(cylinder(0.45, 0.55, 0.5, 12, METAL, 0, 0.47, 0)); // the king pin in the middle, up to the carriage
}

/** The rolling carriage on the ring: a long frame on four wheel sets. In the turret's space, its top at y = 0.42. */
function carriage(turret: THREE.Group, primary: number, length: number): void {
  for (const x of [-1.9, 1.9]) {
    for (const z of [-0.55, 0.55]) {
      const wheel = cylinder(0.16, 0.16, 0.12, 10, METAL, x * 0.95, -0.06, z * 1.2);
      wheel.rotation.x = Math.PI / 2;
      turret.add(wheel);
      turret.add(box(0.5, 0.2, 0.2, DARK, x * 0.95, 0.06, z * 1.2)); // its axle box, down to the wheel
    }
  }
  turret.add(box(length, 0.32, 1.7, primary, 0, 0.26, 0)); // the frame
  for (const z of [-0.86, 0.86]) turret.add(box(length - 0.2, 0.12, 0.06, DARK, 0, 0.3, z)); // girders along its sides
}

/** A long, tapering great gun: a thick chase, then a thinner one, bands and a muzzle ring at `length`. */
function greatBarrel(key: string, turret: THREE.Group, length: number, r: number): THREE.Group {
  const g = barrelPivot(key, turret);
  g.add(box(0.6, r * 3, r * 3.4, DARK, 0, 0, 0)); // breech ring in the cradle
  const back = length * 0.45;
  g.add(box(back, r * 2.2, r * 2.2, DARK, back / 2, 0, 0)); // the thick chase
  g.add(box(length - back - 0.06, r * 1.6, r * 1.6, DARK, back + (length - back - 0.06) / 2, 0, 0)); // the long thin chase, into the muzzle ring
  for (const x of [back * 0.5, back]) g.add(box(0.14, r * 2.6, r * 2.6, METAL, x, 0, 0)); // bands
  g.add(box(0.24, r * 2.1, r * 2.1, METAL, length - 0.12, 0, 0)); // muzzle ring, flush with the end
  return g;
}

// The Long Gun, A: an open gun on a long carriage, the gun house at the back with a shell hoist, the barrel
// reaching far out over the front of the pit.
registerModel('longGun', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  turntable(root);
  const turret = new THREE.Group();
  turret.position.set(...(mountOf('longGun')!.turret as [number, number, number]));
  carriage(turret, primary, 4.6);
  turret.add(box(1.8, 1.0, 1.5, secondary, -1.2, 0.92, 0)); // gun house
  turret.add(box(1.5, 0.12, 1.3, primary, -1.3, 1.48, 0)); // its roof
  for (const z of [-0.62, 0.62]) turret.add(box(1.3, 1.25, 0.14, secondary, 0.55, 1.04, z)); // trunnion cheeks
  turret.add(box(0.3, 0.3, 1.1, METAL, 0.6, 1.5, 0)); // trunnion axle, between the cheeks
  // The shell hoist: a frame at the back with a shell on its way up.
  for (const z of [-0.3, 0.3]) turret.add(box(0.1, 1.5, 0.1, DARK, -2.25, 1.17, z));
  turret.add(box(0.14, 0.1, 0.8, DARK, -2.25, 1.97, 0));
  turret.add(cylinder(0.26, 0.26, 0.5, 8, secondary, -2.25, 1.0, 0)); // a shell between the uprights
  const barrel = greatBarrel('longGun', turret, 6.4, 0.2);
  for (const z of [-0.26, 0.26]) barrel.add(box(1.6, 0.12, 0.12, METAL, 0.9, 0.28, z)); // recoil cylinders
  root.add(turret);
  return setRig(root, { turret, ...mounted('longGun', root, turret, [barrel]) });
});

// The Long Gun, B: the same gun with its barrel trussed against droop, a king post on top and cables to
// either end, like the great siege guns.
registerModel('longGun~b', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  turntable(root);
  const turret = new THREE.Group();
  turret.position.set(...(mountOf('longGun')!.turret as [number, number, number]));
  carriage(turret, primary, 4.6);
  turret.add(box(1.6, 0.9, 1.5, secondary, -1.3, 0.87, 0)); // gun house
  for (const z of [-0.62, 0.62]) turret.add(box(1.3, 1.25, 0.14, secondary, 0.55, 1.04, z)); // trunnion cheeks
  turret.add(box(0.3, 0.3, 1.1, METAL, 0.6, 1.5, 0)); // trunnion axle
  const barrel = greatBarrel('longGun', turret, 6.4, 0.2);
  // The truss: a king post standing on the barrel and a cable to each end, laid along the barrel's top.
  barrel.add(box(0.14, 0.9, 0.14, METAL, 2.8, 0.6, 0));
  for (const [from, to] of [[0.3, 2.8], [2.8, 6.0]] as const) {
    // From the strap (top at 0.23) to the post's top (1.05).
    const len = Math.hypot(to - from, 0.82);
    const cable = box(len, 0.05, from < 2.8 ? 0.05 : 0.044, DARK, (from + to) / 2, 0.64, 0);
    cable.rotation.z = (from < 2.8 ? 1 : -1) * Math.atan2(0.82, to - from);
    barrel.add(cable);
  }
  barrel.add(box(6.0, 0.06, 0.08, METAL, 3.2, 0.2, 0)); // the strap the post and cables stand on
  root.add(turret);
  return setRig(root, { turret, ...mounted('longGun', root, turret, [barrel]) });
});

// The Long Gun, C: the gun inside an armoured casemate on the carriage, only the long barrel showing,
// a rangefinder hood on the roof.
registerModel('longGun~c', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  turntable(root);
  const turret = new THREE.Group();
  turret.position.set(...(mountOf('longGun')!.turret as [number, number, number]));
  carriage(turret, primary, 4.6);
  turret.add(box(3.4, 1.5, 1.6, secondary, -0.5, 1.17, 0)); // the casemate
  turret.add(box(3.0, 0.14, 1.4, primary, -0.6, 1.98, 0)); // its roof
  turret.add(box(0.5, 0.3, 1.5, primary, -0.3, 2.2, 0)); // the rangefinder's hood across the roof
  for (const z of [-0.72, 0.72]) turret.add(glowBox(0.06, 0.08, 0.08, 0xffe9a8).translateX(-0.3).translateY(2.2).translateZ(z * 1.05)); // its lenses
  const barrel = greatBarrel('longGun', turret, 6.4, 0.2);
  root.add(turret);
  return setRig(root, { turret, ...mounted('longGun', root, turret, [barrel]) });
});

// Little brother, A: a short flat wagon with a small cab at the back and a long gun on a ring over the front.
registerModel('littleBrother', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  for (const x of [-0.85, 0.85]) bogie(root, x);
  root.add(box(2.8, 0.25, 1.4, primary, 0, 0.5, 0)); // flat bed
  buffers(root, 1.4, 0.5);
  root.add(box(0.8, 0.8, 1.3, secondary, -0.96, 1.02, 0)); // the crew cab
  root.add(box(0.9, 0.08, 1.4, primary, -0.96, 1.46, 0)); // its roof
  root.add(cylinder(0.55, 0.55, 0.08, 12, METAL, 0.35, 0.66, 0)); // the gun's ring
  const turret = new THREE.Group();
  turret.position.set(...(mountOf('littleBrother')!.turret as [number, number, number]));
  turret.add(box(1.0, 0.26, 0.9, secondary, 0, 0.13, 0));
  for (const z of [-0.36, 0.36]) turret.add(box(0.6, 0.5, 0.08, secondary, 0.1, 0.45, z)); // trunnion cheeks
  turret.add(box(0.12, 0.12, 0.66, METAL, 0.25, 0.5, 0)); // trunnion axle
  const barrel = railBarrel('littleBrother', turret, 2.2, 0.08);
  root.add(turret);
  return setRig(root, { turret, ...mounted('littleBrother', root, turret, [barrel]) });
});

// Little brother, B: a squat armoured box on the bogies, sloped at the front, the gun poking from a small turret.
registerModel('littleBrother~b', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  for (const x of [-0.85, 0.85]) bogie(root, x);
  root.add(box(2.8, 0.16, 1.36, DARK, 0, 0.47, 0)); // frame
  buffers(root, 1.4, 0.47);
  root.add(box(2.4, 0.55, 1.4, primary, -0.1, 0.82, 0)); // armoured body, down to the frame
  const slope = box(0.5, 0.5, 1.32, primary, 1.15, 0.72, 0); // its sloped nose
  slope.rotation.z = -0.6;
  root.add(slope);
  for (const z of [-0.71, 0.71]) root.add(box(1.8, 0.08, 0.03, DARK, -0.2, 0.9, z)); // riveted band
  const turret = new THREE.Group();
  turret.position.set(...(mountOf('littleBrother')!.turret as [number, number, number]));
  turret.add(box(1.0, 0.44, 0.9, secondary, 0, 0.22, 0));
  turret.add(box(0.3, 0.12, 0.3, primary, -0.25, 0.5, 0.2)); // cupola
  const barrel = railBarrel('littleBrother', turret, 2.2, 0.08);
  root.add(turret);
  return setRig(root, { turret, ...mounted('littleBrother', root, turret, [barrel]) });
});

/** A periscope: a thin tube up from the cab with an elbow and a small lens looking ahead. */
function periscope(h: number, color: number): THREE.Group {
  const g = new THREE.Group();
  g.add(box(0.07, h, 0.07, color, 0, h / 2, 0));
  g.add(box(0.16, 0.1, 0.1, color, 0.05, h, 0)); // the head
  const lens = glowBox(0.02, 0.06, 0.06, 0x9fdcff);
  lens.position.set(0.14, h, 0);
  g.add(lens);
  return g;
}

/** An observer walker's cab and gun on the body, with what it looks through added by each variant. */
function observerCab(faction: number, body: THREE.Group): { turret: THREE.Group; gun: THREE.Group } {
  const { primary, secondary } = factionColors(faction);
  const turret = new THREE.Group();
  turret.add(box(0.62, 0.42, 0.52, primary, 0, 0.12, 0)); // cab
  turret.add(box(0.44, 0.1, 0.58, secondary, -0.08, 0.38, 0)); // roof plate
  turret.add(box(0.06, 0.14, 0.4, 0x9fe3ff, 0.31, 0.2, 0)); // vision slit
  const gun = barrelPivot('observerWalker', turret);
  gun.add(box(0.2, 0.08, 0.08, DARK, 0.06, 0, 0)); // breech
  gun.add(box(0.3, 0.04, 0.04, DARK, 0.3, 0, 0)); // barrel
  body.add(turret);
  return { turret, gun };
}

/** Two tall stilt legs under the body. */
function stilts(body: THREE.Group, width: number): ReturnType<typeof makeLeg>[] {
  return [-1, 1].map((side) => {
    const leg = makeLeg(1.15, 1.25, 0.08, METAL, DARK);
    leg.hip.position.set(0, -0.08, side * width);
    body.add(leg.hip);
    return leg;
  });
}

// Observer walker, A: a small cab high on two stilt legs, a periscope standing up out of its roof.
registerModel('observerWalker', (faction) => {
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 2.45;
  root.add(body);
  body.add(box(0.3, 0.16, 0.5, METAL, 0, -0.06, 0)); // hips
  const { turret, gun } = observerCab(faction, body);
  const scope = periscope(0.7, DARK);
  scope.position.set(0.05, 0.43, -0.12);
  turret.add(scope);
  return setRig(root, { turret, ...walker(stilts(body, 0.2), body, 0.8, 0.45), ...mounted('observerWalker', root, turret, [gun]) });
});

// Observer walker, B: a stereo rangefinder, a long bar across the roof with a lens at each end.
registerModel('observerWalker~b', (faction) => {
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 2.45;
  root.add(body);
  body.add(box(0.3, 0.16, 0.5, METAL, 0, -0.06, 0)); // hips
  const { turret, gun } = observerCab(faction, body);
  turret.add(box(0.12, 0.12, 1.2, DARK, 0.02, 0.49, 0)); // the rangefinder bar, on the roof
  for (const z of [-0.6, 0.6]) {
    const lens = glowBox(0.03, 0.08, 0.08, 0x9fdcff);
    lens.position.set(0.09, 0.49, z * 0.95);
    turret.add(lens);
  }
  return setRig(root, { turret, ...walker(stilts(body, 0.2), body, 0.8, 0.45), ...mounted('observerWalker', root, turret, [gun]) });
});

// Observer walker, C: a short telescope on the cab's nose and a radio aerial, legs set wider.
registerModel('observerWalker~c', (faction) => {
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 2.45;
  root.add(body);
  body.add(box(0.3, 0.16, 0.7, METAL, 0, -0.06, 0)); // wider hips
  const { turret, gun } = observerCab(faction, body);
  const sight = telescope(0.09, 0.22, DARK);
  sight.position.set(0.33, 0.3, -0.14);
  turret.add(sight);
  turret.add(box(0.03, 0.8, 0.03, METAL, -0.2, 0.83, 0.2)); // aerial
  return setRig(root, { turret, ...walker(stilts(body, 0.3), body, 0.8, 0.45), ...mounted('observerWalker', root, turret, [gun]) });
});
