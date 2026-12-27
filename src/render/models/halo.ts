import * as THREE from 'three';
import { barrelPivot, box, cylinder, factionColors, glowBox, mounted, registerModel, setRig } from '../models';
import { makeLeg, rotor, rotors, walker } from './units';

/*
 * The Halo's models (game/halo.ts): the ring itself, its interceptor drones,
 * rotor walkers, and its anchor fort and sky anchors. The glider troopers
 * and anchor crews are sprite soldiers, in units.ts. Models registered as
 * 'key~b', 'key~c' are variants for the owner to pick from in the model
 * viewer; the plain key is what battles use.
 */

const DARK = 0x2b2b2e;
const METAL = 0x5d6066;
const GLASS = 0x9fe3ff;
/** The ring's beam lenses: small, pale gold. */
const LENS = 0xffe6a8;
/** Cable steel. */
const CABLE = 0x3a3a36;

// The Halo: a sky fortress, a heavy armoured drum with a keel under it (the hangar the tanks are lowered from) and a
// citadel and gun deck on top, ringed just outside its hull by a thin cable ring on struts: the cables run from lugs
// under the ring. The gun deck at the bow is the turret, three short mortar tubes lobbing shells. Style 'a' is round;
// 'b' is a six-sided hull with armour skirts and two side towers.
type HaloStyle = 'a' | 'b';

function haloModel(faction: number, style: HaloStyle): THREE.Object3D {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const sides = style === 'b' ? 6 : 14;
  const HULL = 2.5;
  // The drum, an armour band round its middle, and the keel tapering away under it to the hangar doors.
  root.add(cylinder(HULL, HULL, 1.2, sides, primary, 0, 0, 0));
  root.add(cylinder(HULL + 0.1, HULL + 0.1, 0.34, sides, METAL, 0, 0.08, 0));
  root.add(cylinder(HULL - 0.15, 1.2, 1.05, sides, secondary, 0, -1.07, 0));
  root.add(box(1.3, 0.2, 1.3, DARK, 0, -1.62, 0)); // hangar doors
  // The upper deck, and the citadel on it toward the stern, with its bridge tower and a mast.
  root.add(cylinder(HULL - 0.3, HULL - 0.12, 0.3, sides, METAL, 0, 0.72, 0));
  root.add(box(1.8, 1.0, 1.6, secondary, -0.6, 1.33, 0));
  root.add(box(0.7, 0.72, 0.9, primary, -0.8, 2.17, 0));
  const glass = glowBox(0.06, 0.12, 0.6, GLASS);
  glass.position.set(-0.43, 2.3, 0);
  root.add(glass);
  root.add(box(0.08, 0.7, 0.08, DARK, -0.95, 2.86, 0));
  if (style === 'b') {
    // Armour skirts hanging off the drum, and a squat tower on each beam.
    // Flat on each face of the six-sided drum (a cylinder's faces sit halfway between its corners).
    const face = HULL * Math.cos(Math.PI / sides) + 0.05;
    for (let k = 0; k < sides; k++) {
      const a = (k / sides) * Math.PI * 2;
      const skirt = box(0.14, 0.62, 1.9, METAL, 0, 0, 0);
      skirt.position.set(Math.cos(a) * face, -0.42, Math.sin(a) * face);
      skirt.rotation.y = -a;
      root.add(skirt);
    }
    for (const side of [-1, 1]) root.add(box(0.8, 0.62, 0.8, primary, 0.1, 1.11, side * 1.35));
  }
  // The cable ring: thin armour sections on struts just outside the hull, with a lug under each strut for a
  // cable and a small light on every fourth section. Neighbouring sections differ a touch, so their ends don't
  // share faces.
  const R = 3.9;
  const sections = 16;
  const arc = (2 * Math.PI * R) / sections;
  for (let k = 0; k < sections; k++) {
    const a = (k / sections) * Math.PI * 2;
    const x = Math.cos(a) * R;
    const z = Math.sin(a) * R;
    const sec = box(arc * 1.05, 0.26 - (k % 2) * 0.04, 0.3 - (k % 2) * 0.04, METAL, 0, 0, 0);
    sec.position.set(x, 0, z);
    sec.rotation.y = -a - Math.PI / 2;
    root.add(sec);
    if (k % 4 === 2) {
      const light = glowBox(0.08, 0.06, 0.08, LENS);
      light.position.set(x, 0.15, z);
      root.add(light);
    }
  }
  const struts = 8;
  for (let k = 0; k < struts; k++) {
    const a = (k / struts) * Math.PI * 2;
    const strut = box(R - HULL + 0.2, 0.16, 0.18, DARK, 0, 0, 0);
    strut.position.set(Math.cos(a) * ((R + HULL) / 2), -0.01, Math.sin(a) * ((R + HULL) / 2));
    strut.rotation.y = -a;
    root.add(strut);
    root.add(box(0.22, 0.24, 0.22, DARK, Math.cos(a) * R, -0.21, Math.sin(a) * R));
  }
  // The gun deck at the bow: a turret drum with three mortar tubes, raised to lob.
  const turret = new THREE.Group();
  turret.position.set(1.25, 0.87, 0);
  turret.add(cylinder(0.6, 0.66, 0.32, 10, METAL, 0, 0.16, 0));
  const gun = barrelPivot('halo', turret);
  gun.add(box(0.36, 0.4, 0.9, DARK, 0, 0, 0)); // the tubes' breech block
  for (const z of [-0.3, 0, 0.3]) {
    const tube = cylinder(0.11, 0.11, 0.6, 8, DARK, 0.42, 0, z);
    tube.rotation.z = Math.PI / 2;
    gun.add(tube);
  }
  root.add(turret);
  return setRig(root, {
    turret,
    ...mounted('halo', root, turret, [gun]),
    flies: true,
  });
}

registerModel('halo', (faction) => haloModel(faction, 'a'));
registerModel('halo~b', (faction) => haloModel(faction, 'b'));

// Interceptor drone: a little plane, a dart with swept wings and a pusher prop, its cannon in the nose.
function interceptorModel(faction: number): THREE.Object3D {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(box(0.8, 0.14, 0.16, primary, 0, 0.1, 0)); // fuselage
  root.add(box(0.2, 0.1, 0.12, GLASS, 0.22, 0.2, 0)); // sensor blister
  for (const side of [-1, 1]) {
    const wing = box(0.32, 0.03, 0.42, secondary, -0.08, 0.08, side * 0.26);
    wing.rotation.y = side * 0.5;
    root.add(wing);
  }
  root.add(box(0.16, 0.18, 0.03, secondary, -0.35, 0.22, 0)); // tail fin
  const prop = new THREE.Group();
  prop.position.set(-0.43, 0.1, 0);
  prop.add(box(0.02, 0.36, 0.05, DARK, 0, 0, 0));
  prop.add(box(0.07, 0.07, 0.07, DARK, 0.045, 0, 0));
  root.add(prop);
  // A pusher prop spins round the fuselage's own axis.
  return setRig(root, {
    turret: nose(root),
    ...mounted('interceptor', root, root.userData.turret, [root.userData.gun]),
    bank: 0.5,
    flies: true,
    animate: ({ dt }) => {
      prop.rotation.x += dt * 45;
    },
  });
}

// Jump plane: a little high-winged transport on two props, with a wide side door the glider troopers jump from,
// a tail boom and a gun in its chin.
registerModel('jumpPlane', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(box(1.7, 0.42, 0.46, primary, 0, 0, 0)); // fuselage
  root.add(box(0.36, 0.32, 0.38, primary, 0.98, -0.02, 0)); // nose
  root.add(box(0.12, 0.1, 0.3, GLASS, 1.0, 0.14, 0)); // windscreen
  root.add(box(0.9, 0.24, 0.3, primary, -1.2, 0.1, 0)); // tail boom
  root.add(box(0.36, 0.42, 0.06, secondary, -1.5, 0.4, 0)); // fin
  root.add(box(0.3, 0.05, 0.9, secondary, -1.47, 0.15, 0)); // tailplane
  root.add(box(0.5, 0.07, 2.8, secondary, 0.15, 0.25, 0)); // high wing
  for (const side of [-1, 1]) root.add(box(0.5, 0.26, 0.04, DARK, -0.2, -0.02, side * 0.235)); // side doors
  root.add(box(0.36, 0.05, 0.05, DARK, 1.1, -0.06, 0)); // chin gun
  const props: { group: THREE.Group; spin: number }[] = [];
  for (const side of [-1, 1]) {
    root.add(box(0.5, 0.18, 0.18, METAL, 0.3, 0.15, side * 0.8)); // engine under the wing
    const prop = new THREE.Group();
    prop.position.set(0.57, 0.15, side * 0.8);
    prop.add(box(0.04, 0.5, 0.06, DARK, 0, 0, 0));
    root.add(prop);
    props.push({ group: prop, spin: 40 });
  }
  return setRig(root, {
    ...mounted('jumpPlane', root, null),
    bank: 0.4,
    flies: true,
    animate: ({ dt }) => {
      for (const p of props) p.group.rotation.x += dt * p.spin;
    },
  });
});

/** The interceptor's nose cannon on a small turret: kept on root.userData for the rig. */
function nose(root: THREE.Group): THREE.Group {
  const turret = new THREE.Group();
  turret.position.set(0.25, 0, 0);
  turret.add(box(0.14, 0.1, 0.12, METAL, 0.02, 0.07, 0));
  const gun = barrelPivot('interceptor', turret);
  gun.add(box(0.3, 0.04, 0.04, DARK, 0.12, 0, 0));
  root.add(turret);
  root.userData.turret = turret;
  root.userData.gun = gun;
  return turret;
}

registerModel('interceptor', (faction) => interceptorModel(faction));

// Rotor walker: a light three-legged walker, a round body with an autocannon in front, and a two-blade rotor on a
// mast on its back, which spins up when it hops. Variant B: a coaxial pair of rotors and a boxier body.
function rotorWalkerModel(faction: number, coaxial: boolean): THREE.Object3D {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 1.15;
  root.add(body);
  if (coaxial) body.add(box(0.9, 0.42, 0.75, primary, 0, 0, 0));
  else body.add(cylinder(0.45, 0.4, 0.42, 10, primary, 0, 0, 0));
  body.add(box(0.5, 0.08, 0.55, secondary, -0.05, 0.25, 0)); // top plate
  body.add(box(0.12, 0.42, 0.12, METAL, -0.1, 0.5, 0)); // rotor mast
  const blades = rotor(2.0, 0.78, -0.1, 0.1);
  body.add(blades);
  const parts = [{ group: blades, spin: 14 }];
  if (coaxial) {
    const lower = rotor(1.8, 0.62, -0.1, 0.06);
    lower.rotation.y = Math.PI / 4; // a quarter turn off the upper pair, so their blades don't overlap
    body.add(lower);
    parts.push({ group: lower, spin: -14 });
  }
  const turret = new THREE.Group();
  turret.position.set(0, 0.15, 0);
  turret.add(box(0.3, 0.18, 0.28, METAL, 0.32, 0, 0));
  const gun = barrelPivot('rotorWalker', turret);
  gun.add(box(0.5, 0.07, 0.07, DARK, 0.25, 0, 0));
  body.add(turret);
  // Three legs: two in front, one behind.
  const legs = [
    { x: 0.2, z: 0.3 },
    { x: 0.2, z: -0.3 },
    { x: -0.32, z: 0 },
  ].map((p) => {
    const leg = makeLeg(0.6, 0.6, 0.12, METAL, DARK);
    leg.hip.position.set(p.x, -0.1, p.z);
    body.add(leg.hip);
    return leg;
  });
  const gait = walker(legs, body, 0.7, 0.4);
  const spin = rotors(parts);
  return setRig(root, {
    turret,
    ...mounted('rotorWalker', root, turret, [gun]),
    wreck: gait.wreck,
    animate: (s) => {
      gait.animate(s);
      // Idling round, spinning hard as it hops up off the ground (see game/halo.ts).
      spin({ ...s, dt: s.dt * ((s.above ?? 0) > 0.2 ? 3 : s.speed > 0.1 ? 1 : 0.3) });
    },
  });
}

registerModel('rotorWalker', (faction) => rotorWalkerModel(faction, false));
registerModel('rotorWalker~b', (faction) => rotorWalkerModel(faction, true));

// The anchor fort: a squat keep with a tall lattice winch mast, a cable drum at its foot and a launch platform at
// the top where glider troops step off. The cable runs from the drum up over a sheave at the top.
registerModel('bld:anchorFort', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const g = new THREE.Group();
  g.add(box(4.2, 1.6, 3.6, primary, 0, 0.8, 0)); // the keep
  g.add(box(4.3, 0.16, 3.7, secondary, 0, 1.68, 0)); // its parapet band
  for (const x of [-1.8, 1.8]) for (const z of [-1.5, 1.5]) g.add(box(0.5, 0.4, 0.5, primary, x, 1.95, z)); // corner merlons
  g.add(box(1.2, 1.0, 0.1, DARK, 2.06, 0.5, 0)); // door
  // The winch mast: four legs braced at intervals, up to the launch platform.
  const H = 6.6;
  for (const x of [-0.45, 0.45]) for (const z of [-0.45, 0.45]) g.add(box(0.1, H - 1.6, 0.1, METAL, x - 0.6, 1.6 + (H - 1.6) / 2, z));
  for (let y = 2.6; y < H; y += 1.2) g.add(box(0.94, 0.07, 0.94, METAL, -0.6, y, 0));
  g.add(box(1.6, 0.14, 1.6, secondary, -0.6, H, 0)); // launch platform
  g.add(box(0.3, 0.3, 0.3, DARK, -0.6, H + 0.22, 0)); // the sheave
  // The cable drum on the roof at the mast's foot, and the cable up to the sheave.
  const drum = cylinder(0.42, 0.42, 0.9, 10, DARK, 0.7, 2.2, 0);
  drum.rotation.x = Math.PI / 2;
  g.add(drum);
  g.add(box(0.06, H - 2.0, 0.06, CABLE, 0.55, 2.2 + (H - 2.0) / 2, 0));
  g.add(box(1.2, 0.05, 0.05, CABLE, -0.05, H + 0.2, 0));
  const beacon = glowBox(0.14, 0.14, 0.14, LENS);
  beacon.position.set(-0.6, H + 0.45, 0);
  g.add(beacon);
  return setRig(g, {
    animate: ({ dt }) => {
      beacon.userData.t = (beacon.userData.t ?? Math.random() * 2) + dt;
      beacon.visible = beacon.userData.t % 1.2 < 0.6;
    },
  });
});

// A sky anchor: a staked steel base, a winch drum on a frame, and a short mast with a sheave the cable runs over.
registerModel('bld:skyAnchor', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const g = new THREE.Group();
  g.add(box(2.4, 0.3, 2.4, METAL, 0, 0.15, 0)); // base plate
  for (const x of [-1.05, 1.05]) for (const z of [-1.05, 1.05]) g.add(box(0.14, 0.5, 0.14, DARK, x, 0.25, z)); // the stakes
  g.add(box(1.4, 0.8, 1.0, primary, 0.2, 0.7, 0)); // winch housing
  g.add(box(1.42, 0.1, 1.02, secondary, 0.2, 1.12, 0));
  const drum = cylinder(0.32, 0.32, 0.8, 10, DARK, 0.2, 1.4, 0);
  drum.rotation.x = Math.PI / 2;
  g.add(drum);
  g.add(box(0.14, 1.4, 0.14, METAL, -0.55, 1.7, 0)); // mast
  g.add(box(0.26, 0.26, 0.26, DARK, -0.55, 2.45, 0)); // sheave
  g.add(box(0.75, 0.05, 0.05, CABLE, -0.17, 1.95, 0)); // cable, drum to sheave
  return g;
});
