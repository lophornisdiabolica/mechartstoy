import * as THREE from 'three';
import { barrelPivot, box, cylinder, factionColors, glowBox, mounted, registerModel, setRig } from '../models';
import { armouredLeg, DARK, GLASS, METAL, rotors, talonLegs, digiWalker, tracks, walker, wheels } from './units';

/*
 * The Triumvirate's models (see game/triumvirate.ts): three near-future
 * titans in the side's colours, each with a small stripe in its seat's
 * colour (the shield seat Armour's cobalt, the gun seat Bastion's gold, the
 * banner seat Talon's violet), wedge tanks, command cars, drone relays and
 * their spotter drones, and the rail battery its engineers put up.
 *
 * Sloped plates are boxes tipped back (rotation round z), so a watcher
 * sees the slope that turns shots aside. Models registered as 'key~b',
 * 'key~c' are variants up for a pick in the model viewer's "Model
 * variants" list; each takes its mount from game/mounts.ts under its own key.
 *
 * Everything here is built inside the factories, never at load: this file
 * is imported by units.ts, whose helpers it uses.
 */

/** Seat colours: a stripe on each titan's hull (the campaign's tell for which trees a unit carries). */
const SEAT_SHIELD = 0x2f5fb8;
const SEAT_GUN = 0xd8b04a;
const SEAT_BANNER = 0x7a3fb0;

/** A plate turned `tilt` radians round z: positive tips an upright plate's top back (toward -x), negative dips a flat plate's front end. */
function slope(w: number, h: number, d: number, color: number, x: number, y: number, z: number, tilt: number): THREE.Mesh {
  const m = box(w, h, d, color, x, y, z);
  m.rotation.z = tilt;
  return m;
}

/** The two looks of a breakable shield, swapped by the rig's `plate` (see game/breacher.ts): whole, and battered past half. */
function shieldLooks(build: (g: THREE.Group, battered: boolean) => void): { whole: THREE.Group; battered: THREE.Group; plate(share: number): void } {
  const whole = new THREE.Group();
  build(whole, false);
  const battered = new THREE.Group();
  build(battered, true);
  // A touch smaller all over, so none of its faces sit in the whole look's planes.
  battered.scale.set(0.97, 0.98, 0.97);
  battered.visible = false;
  return {
    whole,
    battered,
    plate(share) {
      whole.visible = share >= 0.5;
      battered.visible = share > 0 && share < 0.5;
    },
  };
}

interface ShieldTitanLook {
  /** The planted shield: one tall slab, two interlocking halves, or a kite narrowing to a point at the foot. */
  shield: 'tower' | 'split' | 'kite';
  /** The torso's front: one steep glacis, or two stepped plates. */
  plates: 'steep' | 'stepped';
}

/**
 * The shield titan: a broad, heavy walker behind a planted shield that
 * reaches nearly to the ground, its torso faced with sloped plates, a light
 * autocannon on its right shoulder.
 */
function shieldTitan(key: string, faction: number, look: ShieldTitanLook): THREE.Object3D {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 2.625;
  root.add(body);
  body.add(box(1.3, 0.8, 1.8, METAL, 0, 0, 0)); // hips, up into the torso
  body.add(box(1.2, 0.32, 0.5, METAL, 1.15, 0.05, 0)); // the shield's bracket, reaching out clear of the torso
  const shield = new THREE.Group();
  shield.position.set(1.8, -0.45, 0);
  shield.rotation.z = 0.1; // leaning back into the bracket
  const looks = shieldLooks((g, battered) => {
    const lose = battered ? 0.82 : 1;
    // The battered look is a hair thinner throughout, so its faces never sit in the whole one's planes.
    const t = battered ? 0.19 : 0.2;
    if (look.shield === 'tower') {
      g.add(box(t, 3.0 * lose, battered ? 2.08 : 2.1, secondary, 0, -0.5 * (1 - lose) * 3, 0));
      g.add(box(t + 0.02, 0.22, 1.9, primary, 0, 1.1 * lose, 0)); // its band
      g.add(box(t + 0.03, 0.14, 0.6, DARK, 0, 0.55 * lose, 0)); // vision slot
    } else if (look.shield === 'split') {
      for (const z of [-0.55, 0.55]) g.add(box(t, 2.9 * lose, 1.05, secondary, z < 0 ? 0 : -0.04, -0.05 * (1 - lose) * 3, z));
      g.add(box(t + 0.1, 2.6 * lose, 0.14, primary, 0, 0, 0)); // the seam where they lock
      g.add(box(t + 0.2, 0.2, 0.46, DARK, 0, 0.6 * lose, 0)); // gun slit across the seam
    } else {
      g.add(box(t, 2.2 * lose, battered ? 1.98 : 2.0, secondary, 0, 0.35, 0));
      const point = box(t - 0.01, 1.2, 1.2, secondary, 0, -0.95, 0);
      point.rotation.x = Math.PI / 4;
      point.scale.set(1, 0.85, 0.85);
      g.add(point);
      g.add(box(t + 0.02, 0.2, 1.8, primary, 0, 1.2 * lose - (1 - lose) * 0.4, 0));
    }
    if (battered) {
      // Cracks across the face.
      g.add(box(t + 0.04, 0.5, 0.05, DARK, 0, 0.4, 0.3).rotateX(0.5));
      g.add(box(t + 0.04, 0.4, 0.05, DARK, 0, -0.1, -0.2).rotateX(-0.4));
      g.add(box(t + 0.04, 0.45, 0.05, DARK, 0, -0.6, 0.4).rotateX(0.7));
    }
  });
  shield.add(looks.whole, looks.battered);
  body.add(shield);

  const turret = new THREE.Group();
  turret.position.y = 0.35;
  turret.add(box(1.8, 1.3, 2.0, primary, -0.15, 0.65, 0)); // torso
  if (look.plates === 'steep') {
    turret.add(slope(0.24, 1.45, 1.9, secondary, 0.78, 0.68, 0, 0.42)); // glacis, tipped back over the torso's face
  } else {
    turret.add(slope(0.22, 0.8, 1.9, secondary, 0.8, 0.38, 0, 0.35));
    turret.add(slope(0.22, 0.7, 1.7, secondary, 0.62, 1.0, 0, 0.6));
  }
  turret.add(slope(1.2, 0.18, 2.05, secondary, -0.4, 1.32, 0, -0.08)); // roof plate
  turret.add(box(0.45, 0.32, 0.7, secondary, 0.15, 1.52, 0)); // head, low between the shoulders
  turret.add(box(0.05, 0.08, 0.5, GLASS, 0.38, 1.54, 0));
  turret.add(box(0.7, 0.12, 0.05, SEAT_SHIELD, -0.5, 0.95, 1.005)); // seat stripe
  turret.add(box(0.7, 0.12, 0.05, SEAT_SHIELD, -0.5, 0.95, -1.005));
  turret.add(box(0.85, 0.55, 0.55, METAL, 0.25, 1.1, -1.15)); // autocannon housing on the right shoulder
  const gun = barrelPivot(key, turret);
  gun.add(box(1.3, 0.14, 0.14, DARK, 0.65, 0, 0));
  gun.add(box(0.25, 0.2, 0.2, METAL, 0.2, 0, 0)); // breech
  turret.add(box(0.7, 0.6, 0.55, METAL, 0.05, 0.5, 1.15)); // left arm, braced behind the shield
  body.add(turret);

  const legs = [-1, 1].map((side) => {
    const leg = armouredLeg(1.2, 1.2, 0.5, { guard: secondary });
    leg.hip.position.set(0, -0.1, side * 0.62);
    body.add(leg.hip);
    return leg;
  });
  return setRig(root, { turret, ...walker(legs, body, 1.5, 0.28), ...mounted(key, root, turret, [gun]), plate: looks.plate });
}

registerModel('shieldTitan', (f) => shieldTitan('shieldTitan', f, { shield: 'tower', plates: 'steep' }));
registerModel('shieldTitan~b', (f) => shieldTitan('shieldTitan~b', f, { shield: 'split', plates: 'stepped' }));
registerModel('shieldTitan~c', (f) => shieldTitan('shieldTitan~c', f, { shield: 'kite', plates: 'steep' }));

interface GunTitanLook {
  /** The railgun along its spine: open twin rails with a glowing coil, a closed barrel with cooling fins, or rails on a recoil sled with capacitor drums behind. */
  rail: 'open' | 'finned' | 'sled';
}

/**
 * The gun titan: a squat walker with a long railgun laid along its spine,
 * in a cradle on its back, and a small shield on its left arm.
 */
function gunTitan(key: string, faction: number, look: GunTitanLook): THREE.Object3D {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 2.51;
  root.add(body);
  body.add(box(1.1, 0.7, 1.5, METAL, 0, 0, 0)); // hips
  body.add(box(0.5, 0.26, 0.3, METAL, 0.7, 0.1, 0.58)); // the shield's bracket
  const shield = new THREE.Group();
  shield.position.set(1.0, -0.1, 0.65);
  const looks = shieldLooks((g, battered) => {
    const lose = battered ? 0.75 : 1;
    const t = battered ? 0.15 : 0.16;
    g.add(box(t, 1.5 * lose, battered ? 0.98 : 1.0, secondary, 0, 0, 0));
    g.add(box(t + 0.02, 0.16, battered ? 0.86 : 0.9, SEAT_GUN, 0, 0.5 * lose, 0));
    if (battered) g.add(box(t + 0.04, 0.45, 0.05, DARK, 0, 0.05, 0.15).rotateX(0.5));
  });
  shield.add(looks.whole, looks.battered);
  body.add(shield);

  const turret = new THREE.Group();
  turret.position.y = 0.3;
  turret.add(box(1.7, 1.1, 1.7, primary, -0.2, 0.55, 0)); // torso
  turret.add(slope(0.22, 1.0, 1.6, secondary, 0.62, 0.52, 0, 0.3)); // a thinner sloped front
  turret.add(box(0.5, 0.3, 0.6, secondary, 0.45, 1.12, 0.45)); // cockpit, off to the left of the gun
  turret.add(box(0.05, 0.1, 0.45, GLASS, 0.71, 1.15, 0.45));
  turret.add(box(1.0, 0.14, 0.05, SEAT_GUN, -0.3, 0.75, 0.855)); // seat stripe
  turret.add(box(1.0, 0.14, 0.05, SEAT_GUN, -0.3, 0.75, -0.855));
  turret.add(box(0.8, 0.3, 0.55, METAL, 0.1, 1.24, -0.1)); // the gun's cradle on its back
  const rail = barrelPivot(key, turret);
  if (look.rail === 'open') {
    rail.add(box(0.7, 0.3, 0.5, METAL, 0, 0, 0)); // trunnion block
    for (const z of [-0.12, 0.12]) rail.add(box(3.8, 0.12, 0.1, DARK, 0.6, 0, z)); // rails, from over its back to well past the nose
    rail.add(box(0.14, 0.16, 0.36, METAL, 2.45, 0, 0)); // muzzle bridge
    rail.add(box(0.14, 0.16, 0.36, METAL, -1.2, 0, 0)); // breech bridge
    const coil = glowBox(3.0, 0.04, 0.12, 0x7adcff);
    coil.position.set(0.6, 0, 0);
    rail.add(coil);
  } else if (look.rail === 'finned') {
    rail.add(box(0.76, 0.34, 0.5, METAL, 0, 0, 0));
    rail.add(box(3.7, 0.22, 0.24, DARK, 0.65, 0, 0)); // the closed barrel
    for (const x of [-0.6, -0.2, 0.2, 0.6, 1.0]) rail.add(box(0.06, 0.4, 0.4, METAL, x, 0, 0)); // cooling fins
    rail.add(box(0.3, 0.28, 0.3, DARK, 2.4, 0, 0)); // muzzle brake
  } else {
    rail.add(box(1.4, 0.22, 0.5, METAL, -0.2, -0.04, 0)); // the recoil sled
    for (const z of [-0.12, 0.12]) rail.add(box(3.6, 0.12, 0.1, DARK, 0.75, 0.13, z));
    rail.add(box(0.14, 0.16, 0.36, METAL, 2.5, 0.13, 0));
    for (const z of [-0.22, 0.22]) rail.add(cylinder(0.16, 0.16, 0.7, 8, secondary, -0.6, 0.1, z).rotateZ(Math.PI / 2)); // capacitor drums
    const coil = glowBox(0.5, 0.05, 0.05, 0x7adcff);
    coil.position.set(-0.6, 0.09, 0); // glowing on the sled between the drums
    rail.add(coil);
  }
  body.add(turret);

  const legs = [-1, 1].map((side) => {
    const leg = armouredLeg(1.15, 1.15, 0.44, { guard: secondary });
    leg.hip.position.set(0, -0.1, side * 0.52);
    body.add(leg.hip);
    return leg;
  });
  return setRig(root, { turret, ...walker(legs, body, 1.5, 0.3), ...mounted(key, root, turret, [rail]), plate: looks.plate });
}

registerModel('gunTitan', (f) => gunTitan('gunTitan', f, { rail: 'open' }));
registerModel('gunTitan~b', (f) => gunTitan('gunTitan~b', f, { rail: 'finned' }));
registerModel('gunTitan~c', (f) => gunTitan('gunTitan~c', f, { rail: 'sled' }));

interface BannerTitanLook {
  /** Its legs: Talon's reverse-jointed ones, or long straight ones. */
  legs: 'digi' | 'straight';
  /** On top: a sensor mast with a dish beside a hanging standard, or the standard flown from the mast itself. */
  top: 'both' | 'mast';
}

/**
 * The banner titan: a slim torso high up on long legs, a sensor mast and a
 * standard over it, a thin sloped front and a heavy machine gun under its chin.
 */
function bannerTitan(key: string, faction: number, look: BannerTitanLook): THREE.Object3D {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  const digi = look.legs === 'digi';
  body.position.y = digi ? 3.99 : 3.985;
  root.add(body);
  body.add(box(0.9, 0.45, 1.2, METAL, 0, 0, 0)); // pelvis, up into the torso
  const turret = new THREE.Group();
  turret.position.y = 0.2;
  turret.add(box(1.3, 0.9, 1.3, primary, -0.1, 0.45, 0)); // torso
  turret.add(slope(0.18, 0.85, 1.2, secondary, 0.58, 0.45, 0, 0.35)); // its thin sloped front
  turret.add(box(0.4, 0.28, 0.55, secondary, 0.25, 1.04, 0)); // head
  turret.add(box(0.05, 0.08, 0.4, GLASS, 0.46, 1.06, 0));
  turret.add(box(0.8, 0.12, 0.05, SEAT_BANNER, -0.2, 0.6, 0.655)); // seat stripe
  turret.add(box(0.8, 0.12, 0.05, SEAT_BANNER, -0.2, 0.6, -0.655));
  // The chin gun hangs under the front of the torso.
  turret.add(box(0.36, 0.2, 0.3, METAL, 0.5, -0.05, 0));
  const gun = barrelPivot(key, turret);
  gun.add(box(0.3, 0.16, 0.2, METAL, 0.1, 0, 0));
  gun.add(box(0.7, 0.08, 0.08, DARK, 0.5, 0, 0));
  // The sensor mast: a pole up from its back with a dish and a light at the top.
  const mastZ = look.top === 'both' ? -0.35 : 0;
  turret.add(box(0.12, 2.4, 0.12, METAL, -0.45, 2.1, mastZ));
  turret.add(box(0.12, 0.5, 0.7, DARK, -0.38, 2.75, mastZ)); // dish
  {
    const light = glowBox(0.1, 0.1, 0.1, 0xff5040);
    light.position.set(-0.45, 3.35, mastZ);
    turret.add(light);
  }
  // The standard: the side's banner hanging from a crossbar, on a pole of its own beside the mast or on the mast itself.
  if (look.top === 'both') {
    turret.add(box(0.1, 2.3, 0.1, METAL, -0.6, 1.95, 0.35)); // pole, up from its back
    turret.add(box(0.18, 0.08, 1.0, METAL, -0.55, 3.05, 0.35)); // crossbar
    turret.add(box(0.04, 1.1, 0.9, secondary, -0.53, 2.46, 0.35)); // the banner, hung in front of the pole
    turret.add(box(0.045, 0.2, 0.92, SEAT_BANNER, -0.53, 2.0, 0.35)); // its fringe
  } else {
    turret.add(box(0.2, 0.08, 1.0, METAL, -0.4, 2.3, 0)); // crossbar across the mast, under the dish
    turret.add(box(0.04, 1.1, 0.9, secondary, -0.37, 1.71, 0));
    turret.add(box(0.045, 0.2, 0.92, SEAT_BANNER, -0.37, 1.25, 0));
  }
  body.add(turret);

  if (digi) {
    const legs = talonLegs(body, 1.6, 0.5);
    return setRig(root, { turret, ...digiWalker(legs, body, 2.2, 0.3), ...mounted(key, root, turret, [gun]) });
  }
  const legs = [-1, 1].map((side) => {
    const leg = armouredLeg(1.9, 1.9, 0.34, { guard: secondary, footLen: 2.6 });
    leg.hip.position.set(0, -0.1, side * 0.46);
    body.add(leg.hip);
    return leg;
  });
  return setRig(root, { turret, ...walker(legs, body, 2.2, 0.3), ...mounted(key, root, turret, [gun]) });
}

registerModel('bannerTitan', (f) => bannerTitan('bannerTitan', f, { legs: 'digi', top: 'both' }));
registerModel('bannerTitan~b', (f) => bannerTitan('bannerTitan~b', f, { legs: 'straight', top: 'both' }));
registerModel('bannerTitan~c', (f) => bannerTitan('bannerTitan~c', f, { legs: 'digi', top: 'mast' }));

/** A wedge tank: a battle tank whose front is one steep wedge of plate running up to a low turret. */
function wedgeTank(key: string, faction: number, low: boolean): THREE.Object3D {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...tracks(2.3, 0.4, 0.45, 0.6));
  root.add(box(1.7, 0.45, 1.1, primary, -0.25, 0.6, 0)); // hull
  root.add(slope(0.9, 0.12, 1.12, secondary, 0.75, 0.66, 0, low ? -0.38 : -0.5)); // the wedge, from the hull's top down to the nose
  root.add(box(0.35, 0.22, 1.14, primary, 0.95, 0.47, 0)); // nose
  const turret = new THREE.Group();
  turret.position.set(-0.2, 0.83, 0);
  turret.add(box(0.95, low ? 0.32 : 0.4, 0.85, primary, 0, low ? 0.16 : 0.2, 0));
  turret.add(slope(0.3, low ? 0.3 : 0.38, 0.8, secondary, 0.48, low ? 0.15 : 0.19, 0, 0.5)); // the turret's sloped face
  const gun = barrelPivot(key, turret);
  gun.add(box(1.3, 0.14, 0.14, DARK, 0.65, 0, 0));
  root.add(turret);
  return setRig(root, { turret, ...mounted(key, root, turret, [gun]) });
}

registerModel('wedgeTank', (f) => wedgeTank('wedgeTank', f, false));
registerModel('wedgeTank~b', (f) => wedgeTank('wedgeTank~b', f, true));

// A command car: a light four-wheeled armoured car with a sloped nose, a small machine-gun turret and a mast with a little dish.
registerModel('commandCar', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...wheels([-0.5, 0.5], 0.42, 0.42));
  root.add(box(1.6, 0.45, 0.82, primary, 0, 0.62, 0)); // hull
  root.add(slope(0.5, 0.1, 0.84, secondary, 0.75, 0.7, 0, -0.5)); // sloped nose plate
  root.add(box(0.06, 0.12, 0.6, GLASS, 0.42, 0.88, 0)); // vision slit
  root.add(box(0.08, 1.2, 0.08, METAL, -0.6, 1.4, 0.25)); // mast
  root.add(box(0.06, 0.25, 0.35, DARK, -0.56, 1.95, 0.25)); // dish
  const turret = new THREE.Group();
  turret.position.set(-0.15, 0.85, 0);
  turret.add(box(0.45, 0.22, 0.45, secondary, 0, 0.11, 0));
  const gun = barrelPivot('commandCar', turret);
  gun.add(box(0.6, 0.08, 0.08, DARK, 0.3, 0, 0));
  root.add(turret);
  return setRig(root, { turret, ...mounted('commandCar', root, turret, [gun]) });
});

// A drone relay: a truck with a launch pad and an aerial on its bed, a pintle gun on the cab's roof.
registerModel('droneRelay', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...wheels([-0.6, 0.6], 0.44, 0.44));
  root.add(box(1.8, 0.25, 0.85, METAL, 0, 0.52, 0)); // chassis
  root.add(box(0.6, 0.55, 0.82, primary, 0.55, 0.92, 0)); // cab
  root.add(box(0.06, 0.25, 0.62, GLASS, 0.86, 1.0, 0));
  root.add(box(1.0, 0.35, 0.86, secondary, -0.35, 0.82, 0)); // the relay box on the bed
  root.add(box(0.8, 0.04, 0.7, DARK, -0.35, 1.01, 0)); // launch pad on its lid
  root.add(box(0.06, 0.9, 0.06, METAL, -0.8, 1.44, -0.35)); // aerial
  {
    const light = glowBox(0.08, 0.08, 0.08, 0x9aff7a);
    light.position.set(-0.8, 1.93, -0.35);
    root.add(light);
  }
  const turret = new THREE.Group();
  turret.position.set(0.45, 1.19, 0);
  turret.add(box(0.1, 0.25, 0.1, DARK, 0, 0.12, 0));
  const gun = barrelPivot('droneRelay', turret);
  gun.add(box(0.55, 0.08, 0.08, DARK, 0.22, 0, 0));
  root.add(turret);
  return setRig(root, { turret, ...mounted('droneRelay', root, turret, [gun]) });
});

// A spotter drone: a little quad-rotor with a camera ball under its belly.
registerModel('spotterDrone', (faction) => {
  const { primary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(box(0.42, 0.14, 0.42, primary, 0, 0.15, 0));
  root.add(cylinder(0.11, 0.11, 0.14, 8, DARK, 0, 0.03, 0)); // camera ball's housing
  {
    const lens = glowBox(0.04, 0.06, 0.06, 0x9aff7a);
    lens.position.set(0.11, 0.03, 0);
    root.add(lens);
  }
  const parts: { group: THREE.Group; spin: number }[] = [];
  for (const [x, z] of [[0.33, 0.33], [0.33, -0.33], [-0.33, 0.33], [-0.33, -0.33]]) {
    const arm = box(0.38, 0.04, 0.06, DARK, x * 0.6, 0.18, z * 0.6);
    arm.rotation.y = -Math.atan2(z, x);
    root.add(arm);
    root.add(box(0.08, 0.08, 0.08, DARK, x, 0.18, z));
    const g = new THREE.Group();
    g.position.set(x, 0.22, z);
    g.add(box(0.36, 0.02, 0.06, DARK, 0, 0, 0));
    root.add(g);
    parts.push({ group: g, spin: 40 });
  }
  const turret = new THREE.Group();
  turret.position.set(0.18, 0.1, 0);
  const gun = barrelPivot('spotterDrone', turret);
  gun.add(box(0.18, 0.05, 0.05, DARK, 0.06, 0, 0));
  root.add(turret);
  return setRig(root, { turret, ...mounted('spotterDrone', root, turret, [gun]), flies: true, animate: rotors(parts) });
});

// The rail battery: a concrete pad with a turntable, and a long twin-rail gun on a cradle.
registerModel('bld:railBattery', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const g = new THREE.Group();
  g.add(cylinder(1.0, 1.1, 0.7, 8, 0x8a8a84, 0, 0.35, 0)); // pad
  g.add(cylinder(0.85, 0.85, 0.5, 10, secondary, 0, 0.95, 0)); // turntable
  const turret = new THREE.Group();
  turret.position.y = 1.2;
  turret.add(box(1.1, 0.4, 0.9, primary, -0.1, 0.2, 0)); // cradle
  turret.add(box(0.5, 0.12, 0.92, SEAT_GUN, -0.3, 0.3, 0));
  const rail = barrelPivot('bld:railBattery', turret);
  rail.add(box(0.6, 0.26, 0.45, METAL, 0, 0, 0));
  for (const z of [-0.1, 0.1]) rail.add(box(2.96, 0.1, 0.08, DARK, 1.22, 0, z));
  rail.add(box(0.12, 0.14, 0.3, METAL, 2.6, 0, 0));
  const coil = glowBox(2.2, 0.03, 0.1, 0x7adcff);
  coil.position.set(1.3, 0, 0);
  rail.add(coil);
  g.add(turret);
  return setRig(g, { turret, ...mounted('bld:railBattery', g, turret, [rail]) });
});

/** The concrete under the seat works. */
const PAD = 0x8a8a84;

// The shield seat's works: a heavy armoured hall faced with one great sloped plate, its door let into the slope, a cobalt stripe on the roof.
registerModel('bld:shieldSeat', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const g = new THREE.Group();
  g.add(box(5.8, 0.25, 4.8, PAD, 0, 0.12, 0));
  g.add(box(4.6, 2.6, 4.0, METAL, -0.4, 1.55, 0)); // hall
  g.add(box(4.8, 0.2, 4.2, primary, -0.4, 2.95, 0)); // roof
  g.add(box(4.0, 0.1, 0.5, SEAT_SHIELD, -0.4, 3.1, 0)); // seat stripe
  g.add(slope(0.3, 2.9, 3.6, secondary, 2.15, 1.45, 0, 0.35)); // the sloped front plate, leaning on the hall
  g.add(slope(0.08, 1.7, 2.0, DARK, 2.48, 1.09, 0, 0.35)); // the door, let into the slope
  return g;
});

// The gun seat's works: a long gun shed with a railgun barrel up on a test gantry along its roof, a gold stripe down each side.
registerModel('bld:gunSeat', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const g = new THREE.Group();
  g.add(box(5.8, 0.25, 4.6, PAD, 0, 0.12, 0));
  g.add(box(5.0, 2.2, 3.6, METAL, -0.2, 1.35, 0)); // shed
  g.add(box(5.1, 0.2, 3.8, primary, -0.2, 2.55, 0)); // roof
  g.add(box(0.06, 1.7, 2.6, DARK, 2.33, 1.1, 0)); // vehicle door
  for (const z of [-1.81, 1.81]) g.add(box(4.0, 0.25, 0.05, SEAT_GUN, -0.2, 1.9, z)); // seat stripes
  for (const x of [-1.6, 1.0]) g.add(box(0.3, 1.0, 0.3, secondary, x, 3.15, 0)); // gantry posts
  g.add(box(4.2, 0.22, 0.22, DARK, -0.2, 3.75, 0)); // the barrel on test
  g.add(box(0.3, 0.32, 0.32, METAL, 1.95, 3.75, 0)); // its muzzle
  const coil = glowBox(3.0, 0.04, 0.1, 0x7adcff);
  coil.position.set(-0.3, 3.88, 0);
  g.add(coil);
  return g;
});

// The banner seat's works: a hall under a sensor mast with a dish and a light, and the side's banner on a pole over its door.
registerModel('bld:bannerSeat', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const g = new THREE.Group();
  g.add(box(5.2, 0.25, 4.6, PAD, 0, 0.12, 0));
  g.add(box(4.2, 2.4, 3.6, METAL, -0.3, 1.45, 0)); // hall
  g.add(box(4.3, 0.18, 3.7, primary, -0.3, 2.74, 0)); // roof
  g.add(box(0.06, 1.7, 2.2, DARK, 1.83, 1.1, 0)); // vehicle door
  g.add(box(0.2, 4.0, 0.2, METAL, -1.6, 4.83, 1.2)); // mast
  g.add(box(0.15, 0.7, 1.0, DARK, -1.5, 5.9, 1.2)); // dish
  const light = glowBox(0.14, 0.14, 0.14, 0xff5040);
  light.position.set(-1.6, 6.88, 1.2);
  g.add(light);
  g.add(box(0.12, 3.0, 0.12, METAL, 0.8, 4.33, -1.0)); // banner pole
  g.add(box(0.22, 0.1, 1.2, METAL, 0.86, 5.79, -1.0)); // crossbar
  g.add(box(0.04, 1.4, 1.0, secondary, 0.95, 5.04, -1.0)); // the banner
  g.add(box(0.045, 0.2, 1.02, SEAT_BANNER, 0.95, 4.34, -1.0)); // its fringe
  return g;
});
