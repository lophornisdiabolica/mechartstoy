import * as THREE from 'three';
import { box, cylinder, factionColors, glowBox, mounted, registerModel, setRig, barrelPivot } from '../models';
import { armouredLeg, bob, walker } from './units';

/*
 * The Undefeated's own models (see game/undefeated.ts): the champion, the
 * lance sled and the bombard cart a shield walker hauls. Its squire is a
 * sprite with the other infantry (render/models/units.ts), its shield
 * walkers Breacher's. Variants up for a pick are registered as
 * '<model>~<letter>' (see the end of render/models/units.ts).
 *
 * Colours: the side's colours are the old enamel and its trim; plain steel
 * at the joints, and gold only in small touches.
 */

const DARK = 0x2b2b2e;
const METAL = 0x5d6066;
const STEEL = 0x7b7f86;
const BLADE = 0xc8ccd2;
const GOLD = 0xc8a040;
const WOOD = 0x6b4a2a;

// ---------------------------------------------------------------------------
// The champion: a towering two-legged mech, a great helm, a greatblade held
// out level in its right hand and a cloak hanging from its shoulders that
// tatters as it's hurt (rig.wear). Its blade goes up when it challenges
// (rig.salute) and sweeps across when it strikes.
// ---------------------------------------------------------------------------

interface ChampionLook {
  /** The helm's top: a crest of plumes, a crown of points, or a tall single plume. */
  helm: 'crest' | 'crown' | 'plume';
  /** A tabard hanging down the front of the hips. */
  tabard: boolean;
  /** The blade: a long straight greatblade, or a broader one with a notched back. */
  blade: 'long' | 'broad';
  /** A small standard on a pole off its back. */
  standard: boolean;
  /** How far down the cloak reaches when whole (strip length). */
  cloak: number;
}

function champion(faction: number, look: ChampionLook): THREE.Object3D {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 3.0;
  root.add(body);
  body.add(box(1.1, 0.8, 1.5, METAL, 0, 0, 0)); // hips
  body.add(box(1.16, 0.22, 1.56, secondary, 0, 0.3, 0)); // belt
  body.add(box(0.2, 0.24, 0.3, GOLD, 0.61, 0.3, 0)); // its buckle
  if (look.tabard) {
    body.add(box(0.08, 1.2, 0.8, primary, 0.58, -0.5, 0)); // tabard, down the front of the hips
    body.add(box(0.08, 0.6, 0.16, secondary, 0.6, -0.4, 0)); // its upright bar
    body.add(box(0.12, 0.16, 0.5, secondary, 0.61, -0.25, 0)); // and cross bar
  }
  const turret = new THREE.Group();
  turret.position.y = 0.4;
  turret.add(box(1.4, 1.5, 1.7, primary, 0, 0.75, 0)); // torso, in its old enamel
  turret.add(box(0.2, 0.9, 1.2, secondary, 0.71, 0.75, 0)); // breastplate trim
  turret.add(box(0.22, 0.2, 0.5, GOLD, 0.73, 1.05, 0)); // a gold boss on it
  for (const side of [-1, 1]) {
    turret.add(box(0.9, 0.5, 0.65, primary, 0, 1.45, side * 1.1)); // pauldrons
    turret.add(box(0.92, 0.12, 0.67, secondary, 0, 1.25, side * 1.1)); // their trim
  }
  // The great helm: a flat-topped box with a glowing slit, a neck under it.
  turret.add(box(0.4, 0.2, 0.45, METAL, 0.1, 1.6, 0)); // neck
  turret.add(box(0.7, 0.72, 0.68, primary, 0.15, 2.05, 0)); // helm
  turret.add(box(0.06, 0.06, 0.5, secondary, 0.51, 2.0, 0)); // the slit's frame
  {
    const slit = glowBox(0.04, 0.04, 0.4, 0xffd890);
    slit.position.set(0.53, 2.0, 0);
    turret.add(slit);
  }
  if (look.helm === 'crest') {
    // A crest of plumes, front to back, the middle one tallest, each standing on the helm's top.
    for (const x of [-0.15, 0.1, 0.35]) {
      const h = 0.32 - Math.abs(x - 0.1) * 0.4;
      turret.add(box(0.22, h, 0.14, secondary, x, 2.4 + h / 2, 0));
    }
  } else if (look.helm === 'crown') {
    turret.add(box(0.74, 0.1, 0.72, GOLD, 0.15, 2.45, 0)); // the crown's band
    for (const [x, z] of [[0.46, 0], [0.46, 0.28], [0.46, -0.28], [-0.16, 0], [0.15, 0.3], [0.15, -0.3]]) turret.add(box(0.08, 0.22, 0.08, GOLD, x, 2.6, z)); // its points
  } else {
    turret.add(box(0.14, 0.2, 0.14, GOLD, 0.15, 2.51, 0)); // the plume's holder
    turret.add(box(0.5, 0.9, 0.12, secondary, -0.05, 2.95, 0)); // a tall single plume, leaning back
  }
  // The sword arm hangs from the right pauldron; the greatblade is held out level in front.
  const arm = new THREE.Group();
  arm.position.set(0.1, 1.15, -1.1);
  arm.add(box(0.4, 1.0, 0.4, METAL, 0, -0.4, 0)); // upper arm
  arm.add(box(0.5, 0.5, 0.5, primary, 0.2, -0.9, 0)); // gauntlet
  arm.add(box(0.36, 0.14, 0.14, WOOD, 0.3, -0.9, 0)); // grip, through the fist
  arm.add(box(0.18, 0.18, 0.18, GOLD, -0.07, -0.9, 0)); // pommel, out the back of the fist
  arm.add(box(0.12, 0.18, 0.8, GOLD, 0.53, -0.9, 0)); // crossguard
  if (look.blade === 'long') {
    arm.add(box(3.01, 0.32, 0.07, BLADE, 2.085, -0.9, 0)); // the blade
    arm.add(box(0.21, 0.16, 0.07, BLADE, 3.695, -0.9, 0)); // its point
  } else {
    arm.add(box(2.6, 0.46, 0.07, BLADE, 1.88, -0.95, 0)); // a broad blade
    arm.add(box(0.6, 0.24, 0.07, BLADE, 3.5, -0.9, 0)); // narrowing to the point
    for (const x of [1.2, 1.7, 2.2]) arm.add(box(0.1, 0.06, 0.072, DARK, x, -0.71, 0)); // notches in its back
  }
  turret.add(arm);
  turret.add(box(0.4, 1.0, 0.4, METAL, 0.1, 0.75, 1.15)); // left arm
  turret.add(box(0.5, 0.45, 0.5, primary, 0.17, 0.2, 1.15)); // its gauntlet
  // The cloak: a clasp bar across the back of the shoulders, strips hanging from it. Each strip hangs in a group at
  // its top, so tattering shortens it from the bottom up.
  turret.add(box(0.14, 0.16, 1.94, GOLD, -0.76, 1.45, 0)); // clasp bar
  const strips: { g: THREE.Group; len: number }[] = [];
  const n = 6;
  for (let i = 0; i < n; i++) {
    const z = -0.8 + (1.6 * i) / (n - 1);
    const len = look.cloak * (0.9 + 0.1 * ((i * 7) % 3));
    const g = new THREE.Group();
    g.position.set(-0.79, 1.42, z);
    g.add(box(0.06, len, 0.3, secondary, 0, -len / 2, 0));
    turret.add(g);
    strips.push({ g, len });
  }
  if (look.standard) {
    turret.add(box(0.12, 2.6, 0.12, WOOD, -0.95, 2.4, 0.6)); // the standard's pole, up off its back
    turret.add(box(0.2, 0.14, 0.2, METAL, -0.88, 1.45, 0.6)); // its socket on the clasp bar
    turret.add(box(0.7, 0.06, 0.06, WOOD, -0.6, 3.6, 0.6)); // its crossbar
    turret.add(box(0.7, 0.9, 0.04, secondary, -0.6, 3.12, 0.6)); // the banner
    turret.add(box(0.3, 0.3, 0.05, GOLD, -0.6, 3.15, 0.6)); // its device
  }
  body.add(turret);
  const legs = [-1, 1].map((side) => {
    const leg = armouredLeg(1.45, 1.45, 0.46, { guard: primary, footLen: 2.4 });
    leg.hip.position.set(0, 0.015, side * 0.5);
    body.add(leg.hip);
    return leg;
  });
  // A blow sweeps the blade across in front; a challenge raises it high and brings it back down.
  let raised = 0;
  return setRig(root, {
    turret,
    ...walker(legs, body, 1.6, 0.32),
    ...mounted('champion', root, turret),
    strike(k) {
      arm.rotation.y = Math.sin(Math.PI * k) * 1.0;
    },
    salute(k) {
      raised = k < 1 ? Math.sin(Math.PI * Math.min(1, k * 1.4)) : 0;
      arm.rotation.z = raised * 1.1;
    },
    wear(share) {
      // The cloak tatters as it's hurt: each strip shortens, the outer ones first, until at a quarter health only rags are left.
      strips.forEach(({ g }, i) => {
        const edge = Math.abs(i - (n - 1) / 2) / ((n - 1) / 2);
        const left = Math.max(0.18, Math.min(1, share * 1.3 - edge * 0.25 - ((i * 3) % 4) * 0.05));
        g.scale.y = left;
      });
    },
  });
}

registerModel('champion', (f) => champion(f, { helm: 'crest', tabard: false, blade: 'long', standard: false, cloak: 2.6 }));
registerModel('champion~b', (f) => champion(f, { helm: 'crown', tabard: true, blade: 'broad', standard: false, cloak: 2.8 }));
registerModel('champion~c', (f) => champion(f, { helm: 'plume', tabard: true, blade: 'long', standard: true, cloak: 2.2 }));

// ---------------------------------------------------------------------------
// The lance sled: a low, long anti-grav sled with swept fins and a lance
// couched along its right side, its point well out past the nose. The lance
// jabs forward on a blow.
// ---------------------------------------------------------------------------

interface SledLook {
  /** Fins: two swept back off the tail, or one tall one in the middle. */
  fins: 'twin' | 'single';
  /** A rider sitting up in a saddle rather than a pilot under a canopy. */
  rider: boolean;
  /** A pennant on the lance, behind the point. */
  pennant: boolean;
}

function lanceSled(faction: number, look: SledLook): THREE.Object3D {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const hull = new THREE.Group();
  root.add(hull);
  for (const x of [-0.7, 0.6]) {
    hull.add(box(0.5, 0.12, 0.7, METAL, x, 0.26, 0)); // lift pad
    const glow = glowBox(0.4, 0.04, 0.5, 0xffb060);
    glow.position.set(x, 0.18, 0);
    hull.add(glow);
  }
  hull.add(box(2.1, 0.3, 0.7, primary, 0, 0.47, 0)); // hull
  hull.add(box(0.5, 0.2, 0.56, primary, 1.3, 0.42, 0)); // nose
  hull.add(box(0.3, 0.12, 0.6, secondary, 1.0, 0.66, 0)); // a band across the nose
  hull.add(box(0.4, 0.3, 0.6, METAL, -1.2, 0.5, 0)); // engine
  {
    const exhaust = glowBox(0.04, 0.18, 0.4, 0xffb060);
    exhaust.position.set(-1.42, 0.5, 0);
    hull.add(exhaust);
  }
  if (look.fins === 'twin') {
    for (const side of [-1, 1]) {
      const fin = box(0.9, 0.06, 0.5, secondary, -0.9, 0.62, side * 0.5);
      fin.rotation.x = side * 0.35;
      hull.add(fin);
    }
  } else {
    hull.add(box(0.9, 0.55, 0.06, secondary, -0.93, 0.89, 0)); // one tall fin, up off the tail
  }
  if (look.rider) {
    hull.add(box(0.5, 0.14, 0.4, DARK, -0.05, 0.69, 0)); // saddle
    hull.add(box(0.32, 0.5, 0.34, primary, 0, 1.01, 0)); // the rider's body
    hull.add(box(0.26, 0.26, 0.26, secondary, 0.03, 1.39, 0)); // helmet
  } else {
    hull.add(box(0.7, 0.24, 0.46, 0x9fe3ff, 0.25, 0.74, 0)); // canopy
    hull.add(box(0.72, 0.06, 0.06, secondary, 0.25, 0.88, 0)); // its frame
  }
  // The lance, couched along the right side on a rest at the front.
  const lance = new THREE.Group();
  hull.add(box(0.2, 0.22, 0.12, METAL, 0.4, 0.71, -0.38)); // lance rest
  lance.add(box(2.6, 0.1, 0.1, WOOD, 1.0, 0.8, -0.38)); // shaft, from behind the rest out past the nose
  lance.add(cylinder(0.22, 0.05, 0.3, 8, secondary, 0.55, 0.8, -0.38).rotateZ(-Math.PI / 2)); // vamplate
  lance.add(box(0.5, 0.06, 0.06, BLADE, 2.55, 0.8, -0.38)); // the steel point, out of the shaft
  lance.add(box(0.3, 0.08, 0.08, BLADE, 2.85, 0.8, -0.38));
  lance.add(box(0.12, 0.05, 0.05, BLADE, 3.04, 0.8, -0.38));
  if (look.pennant) lance.add(box(0.4, 0.24, 0.02, secondary, 2.0, 0.66, -0.38)); // pennant
  hull.add(lance);
  return setRig(root, {
    ...mounted('lanceSled', root, null),
    animate: bob(hull, 0.05, 0.015),
    strike(k) {
      lance.position.x = Math.sin(Math.PI * k) * 0.45;
    },
  });
}

registerModel('lanceSled', (f) => lanceSled(f, { fins: 'twin', rider: false, pennant: false }));
registerModel('lanceSled~b', (f) => lanceSled(f, { fins: 'single', rider: true, pennant: true }));
registerModel('lanceSled~c', (f) => lanceSled(f, { fins: 'twin', rider: true, pennant: false }));

// ---------------------------------------------------------------------------
// The bombard cart: two big wheels under a bed, a squat fat bombard on it
// that pitches up to lob, and shafts reaching forward to the shield walker
// that hauls it (rig.neck, bent toward the walker like a train car's).
// ---------------------------------------------------------------------------

interface CartLook {
  /** Barrel: a plain fat tube, or one bound in iron hoops. */
  hoops: boolean;
  /** A mantlet (a timber shield) on the front of the bed. */
  mantlet: boolean;
}

function bombardCart(faction: number, look: CartLook, key: string): THREE.Object3D {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  for (const side of [-1, 1]) {
    root.add(cylinder(0.55, 0.55, 0.16, 12, WOOD, 0, 0.55, side * 0.72).rotateX(Math.PI / 2)); // wheel
    root.add(cylinder(0.16, 0.16, 0.2, 8, METAL, 0, 0.55, side * 0.72).rotateX(Math.PI / 2)); // its hub
  }
  root.add(box(0.14, 0.14, 1.5, METAL, 0, 0.55, 0)); // axle
  root.add(box(1.4, 0.24, 1.1, primary, 0, 0.74, 0)); // bed
  root.add(box(1.42, 0.08, 1.12, secondary, 0, 0.88, 0)); // its rim
  if (look.mantlet) root.add(box(0.12, 0.5, 1.0, WOOD, 0.62, 1.1, 0)); // the mantlet, low enough for the bombard to lob over
  const turret = new THREE.Group();
  turret.position.set(-0.1, 0.92, 0);
  turret.add(box(0.7, 0.18, 0.7, METAL, 0, 0.09, 0)); // turntable
  for (const side of [-1, 1]) turret.add(box(0.4, 0.4, 0.1, METAL, 0, 0.3, side * 0.34)); // trunnion cheeks
  const gun = barrelPivot(key, turret);
  gun.add(cylinder(0.32, 0.36, 1.2, 12, STEEL, 0.4, 0, 0).rotateZ(-Math.PI / 2)); // the fat barrel
  gun.add(box(0.3, 0.6, 0.6, STEEL, -0.25, 0, 0)); // its breech
  gun.add(cylinder(0.38, 0.38, 0.08, 12, DARK, 1.0, 0, 0).rotateZ(-Math.PI / 2)); // the mouth's ring
  if (look.hoops) for (const x of [0.15, 0.5]) gun.add(cylinder(0.37, 0.37, 0.08, 12, DARK, x, 0, 0).rotateZ(-Math.PI / 2));
  root.add(turret);
  // The shafts: hinged at the front of the bed, reaching forward to the walker's back.
  const neck = new THREE.Group();
  neck.position.set(0.7, 0.75, 0);
  for (const side of [-1, 1]) neck.add(box(1.4, 0.1, 0.1, WOOD, 0.7, 0, side * 0.4));
  neck.add(box(0.1, 0.12, 0.92, METAL, 1.36, 0, 0)); // crossbar, where the walker takes it
  root.add(neck);
  return setRig(root, { turret, neck, ...mounted(key, root, turret, [gun]) });
}

registerModel('bombardCart', (f) => bombardCart(f, { hoops: false, mantlet: true }, 'bombardCart'));
registerModel('bombardCart~b', (f) => bombardCart(f, { hoops: true, mantlet: false }, 'bombardCart~b'));
