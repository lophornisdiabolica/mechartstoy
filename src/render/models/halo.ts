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

// The Halo: a ring of armoured sections that turns slowly round a hub, held to the hub by spokes. The hub
// doesn't turn: under it hangs the beam projector (the turret), and the cables run from lugs under the rim.
type HaloStyle = 'a' | 'b' | 'c';

function haloModel(faction: number, style: HaloStyle): THREE.Object3D {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const R = 3.2;
  const sections = 12;
  const ring = new THREE.Group();
  root.add(ring);
  const arc = (2 * Math.PI * R) / sections;
  for (let k = 0; k < sections; k++) {
    const a = (k / sections) * Math.PI * 2;
    const x = Math.cos(a) * R;
    const z = Math.sin(a) * R;
    // Each section a curved-ish armour block, laid along the ring; trim plates on every other one.
    // Neighbouring sections a touch different in height and depth, so their overlapping ends don't share faces.
    const tall = (style === 'b' ? 0.32 : 0.5) - (k % 2) * 0.05;
    const sec = box(arc * 1.04, tall, 0.62 - (k % 2) * 0.05, primary, 0, 0, 0);
    sec.position.set(x, 0, z);
    sec.rotation.y = -a - Math.PI / 2;
    ring.add(sec);
    if (k % 2 === 0) {
      const plate = box(arc * 0.7, 0.08, 0.5, secondary, 0, 0, 0);
      plate.position.set(x, tall / 2 + 0.04, z);
      plate.rotation.y = -a - Math.PI / 2;
      ring.add(plate);
    }
    // A small beam lens under every third section.
    if (k % 3 === 1) {
      const lens = glowBox(0.14, 0.06, 0.14, LENS);
      lens.position.set(x, -tall / 2 - 0.03, z);
      ring.add(lens);
    }
    if (style === 'b') {
      // A second, thinner ring stacked over the first on short struts.
      const upper = box(arc * 1.04, 0.2 - (k % 2) * 0.04, 0.42 - (k % 2) * 0.04, secondary, 0, 0, 0);
      upper.position.set(x, 0.42, z);
      upper.rotation.y = -a - Math.PI / 2;
      ring.add(upper);
      if (k % 2 === 1) ring.add(box(0.1, 0.3, 0.1, METAL, x, 0.22, z));
    }
    if (style === 'c' && k % 3 === 0) {
      // A little gun tower standing on every third section, with a fin behind it.
      const tower = box(0.42, 0.42, 0.42, secondary, x, 0.45, z);
      ring.add(tower);
      ring.add(box(0.06, 0.3, 0.06, DARK, x, 0.8, z));
      const fin = box(0.5, 0.36, 0.05, primary, 0, 0, 0);
      fin.position.set(x * 1.05, 0.2, z * 1.05);
      fin.rotation.y = -a;
      ring.add(fin);
    }
  }
  const ringTall = style === 'b' ? 0.32 : 0.5;
  // Spokes from the ring in to the hub: four, or six on the castellated ring.
  const spokes = style === 'c' ? 6 : 4;
  for (let k = 0; k < spokes; k++) {
    const a = (k / spokes) * Math.PI * 2 + Math.PI / 4;
    const spoke = box(R - 0.6, 0.12, 0.16, METAL, 0, 0, 0);
    spoke.position.set(Math.cos(a) * (R / 2 + 0.25), 0, Math.sin(a) * (R / 2 + 0.25));
    spoke.rotation.y = -a;
    ring.add(spoke);
    // A cable lug under the ring at the end of each spoke.
    ring.add(box(0.2, 0.22, 0.2, DARK, Math.cos(a) * R, -ringTall / 2 - 0.09, Math.sin(a) * R));
  }
  // The hub: a drum with a dome on top (glass on the first style), which the ring turns round.
  root.add(cylinder(0.85, 0.85, 0.5, 10, secondary, 0, 0, 0));
  root.add(cylinder(0.92, 0.92, 0.1, 10, METAL, 0, 0.27, 0));
  if (style === 'a') root.add(cylinder(0.45, 0.7, 0.4, 10, GLASS, 0, 0.5, 0));
  else root.add(cylinder(0.3, 0.6, 0.35, 8, primary, 0, 0.48, 0));
  // Under the hub: the beam projector, on a turret, its lens pointing out and down.
  const turret = new THREE.Group();
  turret.position.set(0, -0.5, 0);
  turret.add(cylinder(0.4, 0.5, 0.3, 8, METAL, 0, 0.12, 0));
  const gun = barrelPivot('halo', turret);
  gun.add(box(0.6, 0.22, 0.22, DARK, 0.25, 0, 0));
  const lens = glowBox(0.06, 0.14, 0.14, LENS);
  lens.position.set(0.56, 0, 0);
  gun.add(lens);
  root.add(turret);
  return setRig(root, {
    turret,
    ...mounted('halo', root, turret, [gun]),
    flies: true,
    // The ring turns slowly round its hub, the way its shadow sweeps the field.
    animate: ({ dt }) => {
      ring.rotation.y += dt * 0.12;
    },
  });
}

registerModel('halo', (faction) => haloModel(faction, 'a'));
registerModel('halo~b', (faction) => haloModel(faction, 'b'));
registerModel('halo~c', (faction) => haloModel(faction, 'c'));

// Interceptor drone: a small dart with swept wings and a pusher prop, its cannon in the nose angled up (it hunts
// aircraft). Variant B: a flat round drone on two ducted fans instead.
function interceptorModel(faction: number, ducted: boolean): THREE.Object3D {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const spin: { group: THREE.Group; spin: number }[] = [];
  if (!ducted) {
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
  root.add(cylinder(0.3, 0.3, 0.12, 10, primary, 0, 0.1, 0)); // the disc
  root.add(cylinder(0.14, 0.18, 0.08, 8, secondary, 0, 0.2, 0)); // its cap
  for (const side of [-1, 1]) {
    root.add(box(0.12, 0.05, 0.18, METAL, 0, 0.1, side * 0.3)); // arm out to the fan
    root.add(cylinder(0.17, 0.17, 0.1, 10, DARK, 0, 0.12, side * 0.44)); // duct
    const g = new THREE.Group();
    g.position.set(0, 0.17, side * 0.44);
    g.add(box(0.28, 0.02, 0.05, METAL, 0, 0, 0));
    root.add(g);
    spin.push({ group: g, spin: 40 });
  }
  return setRig(root, { turret: nose(root), ...mounted('interceptor', root, root.userData.turret, [root.userData.gun]), bank: 0.3, flies: true, animate: rotors(spin) });
}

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

registerModel('interceptor', (faction) => interceptorModel(faction, false));
registerModel('interceptor~b', (faction) => interceptorModel(faction, true));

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
