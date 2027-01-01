import * as THREE from 'three';
import type { Rng } from '../../core/rng';
import { MODEL_SIZE, mountOf } from '../../game/mounts';
import { BEAT, RIPPLE } from '../../game/horologe';
import './kits';
import './ironclad';
import { AnimState, ModelRig, barrelPivot, box, cylinder, glowBox, glowMaterial, factionColors, flatMaterial, markShared, mounted, registerModel, registerModelFamily, setRig } from '../models';
import { PLATING, RACK_CHAR, Tag } from '../../game/overseer';

/**
 * Low-poly unit models. Each is a handful of boxes built facing +x, with
 * turrets and legs as separate groups so the rig can animate them.
 */

const DARK = 0x2b2b2e;
const METAL = 0x5d6066;
const GLASS = 0x9fe3ff;
/** Bare steel, lighter than METAL: the Colossus's fists. */
const STEEL = 0x7b7f86;

/** A two-segment walker leg. Rotating `hip` swings it; `knee` bends the shin. */
interface Leg {
  hip: THREE.Group;
  knee: THREE.Group;
}

/** Which side of the body a leg hangs from (+1 or -1 along z), and whether it's at the front (+1) or back (-1). */
const sideOf = (leg: Leg) => (leg.hip.position.z < 0 ? -1 : 1);
const endOf = (leg: Leg) => Math.sign(leg.hip.position.x);

function makeLeg(thigh: number, shin: number, thickness: number, color: number, footColor: number): Leg {
  const hip = new THREE.Group();
  hip.name = 'leg';
  hip.add(box(thickness, thigh, thickness, color, 0, -thigh / 2, 0));
  const knee = new THREE.Group();
  knee.position.y = -thigh;
  knee.add(box(thickness * 0.85, shin, thickness * 0.85, color, 0, -shin / 2, 0));
  knee.add(box(thickness * 2.2, thickness * 0.5, thickness * 1.6, footColor, thickness * 0.3, -shin, 0));
  hip.add(knee);
  return { hip, knee };
}

/**
 * A walker's rig: the walk cycle, legs swinging in opposite phase with the
 * amplitude easing in with speed, and how it falls when wrecked.
 */
function walker(legs: Leg[], body: THREE.Object3D, stride: number, swing: number) {
  return { animate: walkCycle(legs, body, stride, swing), wreck: walkerWreck(legs, body) };
}

/**
 * How a walker breaks (see render/wrecks.ts). Two-legged ones buckle onto
 * their knees, keel over where a leg is blown off, or topple onto their
 * side or back; four-legged ones buckle, sag onto a lost leg, or belly-flop
 * with every leg splayed. Each leg is bent a little differently every time.
 */
function walkerWreck(legs: Leg[], body: THREE.Object3D) {
  const four = legs.length > 2;
  return (rng: Rng) => {
    const r = (a: number, b: number) => rng.range(a, b);
    const way = rng.int(0, 2);
    if (way === 0) {
      // Knees buckle and it sinks onto them, slumping forward.
      for (const leg of legs) {
        leg.hip.rotation.z = r(1.05, 1.5);
        leg.knee.rotation.z = -leg.hip.rotation.z - (four ? r(1.1, 1.5) : r(1.0, 1.45));
        leg.hip.rotation.x = -sideOf(leg) * r(0, 0.25);
      }
      body.rotation.z = four ? r(-0.15, 0.1) : -r(0.12, 0.42);
      body.rotation.x = r(-0.15, 0.15);
    } else if (way === 1) {
      // A leg is blown away at the knee (or snapped sideways) and it keels over that way.
      const lost = rng.pick(legs);
      const s = sideOf(lost);
      for (const leg of legs) {
        if (leg === lost) continue;
        // The others fold under it as it goes down.
        leg.hip.rotation.z = r(0.8, 1.4);
        leg.knee.rotation.z = -leg.hip.rotation.z - r(0.8, 1.4);
        leg.hip.rotation.x = -sideOf(leg) * r(0.05, 0.45);
      }
      // What's left of it swings up out of the way as it goes over.
      lost.hip.rotation.z = (rng.chance(0.5) ? 1 : -1) * r(1.0, 1.5);
      if (rng.chance(0.55)) lost.knee.visible = false;
      else {
        lost.knee.rotation.x = s * r(1.2, 1.8);
        lost.knee.rotation.z = -r(0, 0.8);
      }
      body.rotation.x = s * (four ? r(0.3, 0.55) : r(0.75, 1.25));
      body.rotation.z = four ? -endOf(lost) * r(0.15, 0.35) : r(-0.3, 0.2);
    } else if (!four) {
      // Toppled: over on its side (its guns would prop it up face down) or flat on its back.
      if (rng.chance(0.6)) {
        const s = rng.chance(0.5) ? 1 : -1;
        body.rotation.x = s * r(1.25, 1.5);
        body.rotation.z = r(-0.3, 0.2);
        body.position.z += s * body.position.y * r(0.25, 0.45);
        for (const leg of legs) {
          leg.hip.rotation.z = r(-0.8, 0.8);
          leg.knee.rotation.z = -r(0, 1.3);
        }
      } else {
        body.rotation.z = r(1.2, 1.45);
        body.rotation.x = r(-0.3, 0.3);
        body.position.x -= body.position.y * r(0.25, 0.45);
        for (const leg of legs) {
          // Swung on round with the fall, so they lie along the ground, not prop it up.
          leg.hip.rotation.z = r(0, 0.5);
          leg.knee.rotation.z = -r(0, 0.4);
          leg.hip.rotation.x = -sideOf(leg) * r(0, 0.4);
        }
      }
    } else {
      // Belly-flop: the legs give out sideways and it comes down on its belly.
      for (const leg of legs) {
        leg.hip.rotation.x = -sideOf(leg) * r(1.35, 1.6);
        leg.knee.rotation.x = sideOf(leg) * r(-0.4, 0.15);
        leg.hip.rotation.z = endOf(leg) * r(0, 0.4);
      }
      body.rotation.x = r(-0.12, 0.12);
      body.rotation.z = r(-0.15, 0.15);
    }
    return body;
  };
}

/** Walk cycle: legs swing in opposite phase; amplitude eases in with speed. */
function walkCycle(legs: Leg[], body: THREE.Object3D, stride: number, swing: number) {
  let phase = 0;
  let amount = 0;
  const bodyY = body.position.y;
  return (s: AnimState) => {
    phase += (s.speed * s.dt * Math.PI) / stride;
    amount += ((s.speed > 0.05 ? 1 : 0) - amount) * Math.min(1, s.dt * 6);
    legs.forEach((leg, i) => {
      const p = phase + i * Math.PI;
      leg.hip.rotation.z = Math.sin(p) * swing * amount;
      leg.knee.rotation.z = -Math.max(0, Math.cos(p)) * swing * 1.2 * amount;
    });
    body.position.y = bodyY + Math.abs(Math.sin(phase)) * 0.06 * amount;
  };
}

/**
 * For a model drawn smaller than it's built (see MODEL_SIZE): scale its
 * body (everything but the root) down by its size, standing height
 * included, and return the size, to scale its stride by.
 */
function sizeBody(model: string, body: THREE.Object3D): { k: number } {
  const k = MODEL_SIZE[model] ?? 1;
  body.scale.setScalar(k);
  body.position.y *= k;
  return { k };
}

/** mounted() for a sized model: its mount is scaled down to the model, so the muzzles go back up by the size inside the scaled turret. */
function mountedSized(model: string, turret: THREE.Object3D, k: number): Pick<ModelRig, 'muzzles'> {
  const muzzles = mountOf(model)!.muzzles.map(([x, y, z]) => {
    const m = new THREE.Object3D();
    m.name = 'muzzle';
    m.position.set(x / k, y / k, z / k);
    turret.add(m);
    return m;
  });
  return { muzzles };
}

/** A walker leg like makeLeg's, with an optional light knee guard (`guard`) and a longer foot (`footLen`, in leg thicknesses; makeLeg's is 2.2). */
function armouredLeg(thigh: number, shin: number, t: number, opts: { guard?: number; footLen?: number }): Leg {
  const hip = new THREE.Group();
  hip.name = 'leg';
  hip.add(box(t, thigh, t, METAL, 0, -thigh / 2, 0));
  const knee = new THREE.Group();
  knee.position.y = -thigh;
  knee.add(box(t * 0.85, shin, t * 0.85, METAL, 0, -shin / 2, 0));
  knee.add(box(t * (opts.footLen ?? 2.2), t * 0.5, t * 1.6, DARK, t * 0.3, -shin, 0));
  if (opts.guard !== undefined) knee.add(box(t * 0.5, t * 1.6, t * 1.1, opts.guard, t * 0.55, -t * 0.4, 0));
  hip.add(knee);
  return { hip, knee };
}

/**
 * A digitigrade (reverse-jointed) leg, Talon's: the thigh reaches forward,
 * the shin rakes back, and a long upright foot bone runs down to a
 * two-toed foot, so the joint that shows bends backwards. Standing, the
 * joints rest at DIGI_POSE (radians round z, positive swings the lower end
 * forward) and the foot is turned back flat on the ground.
 */
interface DigiLeg extends Leg {
  ankle: THREE.Group;
  foot: THREE.Group;
}

const DIGI_POSE = [0.6, -1.45, 1.05] as const;

function makeDigiLeg(thigh: number, shin: number, meta: number, t: number): DigiLeg {
  const [a, b, c] = DIGI_POSE;
  const hip = new THREE.Group();
  hip.name = 'leg';
  hip.rotation.z = a;
  hip.add(box(t * 1.15, thigh, t * 1.15, METAL, 0, -thigh / 2, 0));
  const knee = new THREE.Group();
  knee.position.y = -thigh;
  knee.rotation.z = b;
  knee.add(cylinder(t * 0.62, t * 0.62, t * 1.2, 8, DARK).rotateX(Math.PI / 2));
  knee.add(box(t * 0.85, shin, t * 0.85, METAL, 0, -shin / 2, 0));
  const ankle = new THREE.Group();
  ankle.position.y = -shin;
  ankle.rotation.z = c;
  ankle.add(cylinder(t * 0.5, t * 0.5, t, 8, DARK).rotateX(Math.PI / 2));
  ankle.add(box(t * 0.7, meta, t * 0.7, METAL, 0, -meta / 2, 0));
  const foot = new THREE.Group();
  foot.position.y = -meta;
  foot.rotation.z = -(a + b + c);
  foot.add(box(t * 1.2, t * 0.45, t * 1.4, DARK, t * 0.2, -t * 0.1, 0));
  for (const z of [-0.375, 0.375]) foot.add(box(t * 1.3, t * 0.3, t * 0.35, DARK, t * 1.1, -t * 0.2, z * t * 2));
  foot.add(box(t * 0.8, t * 0.28, t * 0.35, DARK, -t * 0.7, -t * 0.15, 0)); // spur
  ankle.add(foot);
  knee.add(ankle);
  hip.add(knee);
  return { hip, knee, ankle, foot };
}

/**
 * Digitigrade walk: the leg swings from the hip about its standing pose,
 * and on the forward swing the knee and ankle fold up to lift the foot,
 * which stays level.
 */
function digiWalkCycle(legs: DigiLeg[], body: THREE.Object3D, stride: number, swing: number) {
  let phase = 0;
  let amount = 0;
  const bodyY = body.position.y;
  const [a, b, c] = DIGI_POSE;
  return (s: AnimState) => {
    phase += (s.speed * s.dt * Math.PI) / stride;
    amount += ((s.speed > 0.05 ? 1 : 0) - amount) * Math.min(1, s.dt * 6);
    legs.forEach((leg, i) => {
      const p = phase + i * Math.PI;
      const lift = Math.max(0, Math.cos(p)) * swing * amount;
      leg.hip.rotation.z = a + Math.sin(p) * swing * amount;
      leg.knee.rotation.z = b - lift * 1.1;
      leg.ankle.rotation.z = c + lift * 0.9;
      leg.foot.rotation.z = -(leg.hip.rotation.z + leg.knee.rotation.z + leg.ankle.rotation.z);
    });
    body.position.y = bodyY + Math.abs(Math.sin(phase)) * 0.06 * amount;
  };
}

/** A digitigrade walker's rig: its walk, and the usual walker wrecks (the folded ankle lies as it was). */
function digiWalker(legs: DigiLeg[], body: THREE.Object3D, stride: number, swing: number) {
  return { animate: digiWalkCycle(legs, body, stride, swing), wreck: walkerWreck(legs, body) };
}

/** Two digitigrade legs the Sprinter's proportions, `k` times its size, hung from `body` at height -0.1, `z` either side. */
function talonLegs(body: THREE.Object3D, k: number, z: number): DigiLeg[] {
  return [-1, 1].map((side) => {
    const leg = makeDigiLeg(1.0 * k, 1.1 * k, 0.8 * k, 0.28 * k);
    leg.hip.position.set(0, -0.1, side * z);
    body.add(leg.hip);
    return leg;
  });
}

registerModel('strider', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 1.55;
  root.add(body);

  // The cockpit pod is the "turret": the whole upper body twists to aim.
  const turret = new THREE.Group();
  turret.add(box(1.1, 0.5, 0.75, primary, 0, 0.1, 0));
  turret.add(box(0.35, 0.22, 0.5, GLASS, 0.5, 0.22, 0));
  turret.add(box(0.5, 0.15, 0.85, secondary, -0.15, 0.42, 0));
  for (const side of [-1, 1]) {
    turret.add(box(0.7, 0.14, 0.14, DARK, 0.5, -0.08, side * 0.45));
  }
  body.add(turret);

  const legs = [-1, 1].map((side) => {
    const leg = makeLeg(0.75, 0.8, 0.16, METAL, DARK);
    leg.hip.position.set(-0.05, -0.05, side * 0.3);
    body.add(leg.hip);
    return leg;
  });

  return setRig(root, { turret, ...walker(legs, body, 0.9, 0.5), ...mounted('strider', root, turret) });
});

registerModel('titan', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 2.5;
  root.add(body);

  // Pelvis stays with the legs; the torso twists to aim.
  body.add(box(1.0, 0.6, 1.3, METAL, 0, 0.075, 0)); // up into the torso, so it turns on the pelvis
  const turret = new THREE.Group();
  turret.position.y = 0.3;
  turret.add(box(1.6, 1.1, 1.6, primary, 0, 0.6, 0));
  turret.add(box(0.5, 0.3, 1.0, GLASS, 0.75, 0.85, 0));
  turret.add(box(1.2, 0.2, 1.7, secondary, -0.15, 1.2, 0));
  for (const side of [-1, 1]) {
    // Shoulder missile pods with dark launch tubes facing forward.
    const pod = new THREE.Group();
    pod.position.set(-0.1, 1.35, side * 1.0);
    pod.add(box(1.0, 0.6, 0.6, secondary));
    pod.add(box(0.05, 0.45, 0.45, DARK, 0.5, 0, 0));
    turret.add(pod);
    // Arm cannons.
    turret.add(box(0.5, 0.5, 0.4, primary, 0.1, 0.45, side * 1.0));
    turret.add(box(1.1, 0.18, 0.18, DARK, 0.75, 0.45, side * 1.0));
  }
  body.add(turret);

  const legs = [-1, 1].map((side) => {
    const leg = makeLeg(1.25, 1.25, 0.38, METAL, DARK);
    leg.hip.position.set(0, -0.1, side * 0.55);
    body.add(leg.hip);
    return leg;
  });

  return setRig(root, { turret, ...walker(legs, body, 1.6, 0.35), ...mounted('titan', root, turret) });
});

export function tracks(length: number, width: number, height: number, gap: number): THREE.Object3D[] {
  return [-1, 1].map((side) => box(length, height, width, DARK, 0, height / 2, side * gap));
}

registerModel('tank', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...tracks(2.3, 0.4, 0.45, 0.6));
  root.add(box(2.1, 0.45, 1.1, primary, 0, 0.6, 0));
  root.add(box(0.5, 0.25, 1.16, secondary, 0.85, 0.5, 0)); // bumper, a touch wider than the hull

  const turret = new THREE.Group();
  turret.position.set(-0.1, 0.83, 0);
  turret.add(box(1.0, 0.4, 0.85, primary, 0, 0.2, 0));
  turret.add(box(0.4, 0.12, 0.6, secondary, -0.2, 0.45, 0));
  const gun = barrelPivot('tank', turret);
  gun.add(box(1.3, 0.14, 0.14, DARK, 0.65, 0, 0));
  root.add(turret);

  return setRig(root, { turret, ...mounted('tank', root, turret, [gun]) });
});

registerModel('howitzer', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...tracks(2.2, 0.38, 0.4, 0.55));
  root.add(box(2.0, 0.4, 1.0, primary, 0, 0.55, 0));

  const turret = new THREE.Group();
  turret.position.set(-0.3, 0.75, 0);
  turret.add(box(1.1, 0.55, 0.95, secondary, 0, 0.27, 0));
  // Long barrel elevated for lobbed shots.
  const barrel = barrelPivot('howitzer', turret);
  barrel.add(box(2.0, 0.16, 0.16, DARK, 1.0, 0, 0));
  barrel.add(box(0.3, 0.24, 0.24, METAL, 1.9, 0, 0));
  root.add(turret);

  return setRig(root, { turret, ...mounted('howitzer', root, turret, [barrel]) });
});

/** Four (or more) block wheels down each side of a wheeled vehicle. */
/**
 * A post from the turret's base up to a barrel's pivot, so a gun on a pintle
 * or a raised mount stands on something. The barrel turns about the pivot,
 * which stays inside it, so they touch however it's aimed.
 */
function gunPost(turret: THREE.Object3D, pivot: THREE.Object3D, width = 0.07, color = DARK): void {
  const { x, y, z } = pivot.position;
  turret.add(box(width, y + 0.06, width, color, x, y / 2 - 0.03, z));
}

function wheels(xs: number[], gap: number, size: number): THREE.Object3D[] {
  return xs.flatMap((x) => [-1, 1].map((side) => box(size, size, size * 0.45, DARK, x, size / 2, side * gap)));
}

// Armour doctrine: the Lancer, a longer, heavier tank with a long gun.
registerModel('lancer', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...tracks(2.8, 0.5, 0.55, 0.75));
  root.add(box(2.6, 0.55, 1.4, primary, 0, 0.75, 0));
  root.add(box(0.56, 0.3, 1.46, secondary, 1.1, 0.62, 0)); // glacis plate, just short of the tracks' ends
  const turret = new THREE.Group();
  turret.position.set(-0.15, 1.03, 0);
  turret.add(box(1.3, 0.5, 1.1, primary, 0, 0.25, 0));
  turret.add(box(0.6, 0.14, 0.7, secondary, -0.25, 0.57, 0));
  const gun = barrelPivot('lancer', turret);
  gun.add(box(1.9, 0.18, 0.18, DARK, 0.85, 0, 0));
  gun.add(box(0.25, 0.26, 0.26, METAL, 1.8, 0, 0)); // muzzle brake
  root.add(turret);
  return setRig(root, { turret, ...mounted('lancer', root, turret, [gun]) });
});

// Raiders doctrine: trucks.
registerModel('mgTruck', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...wheels([-0.55, 0.55], 0.42, 0.42));
  root.add(box(1.7, 0.25, 0.8, METAL, 0, 0.5, 0));
  root.add(box(0.6, 0.55, 0.78, primary, 0.5, 0.88, 0)); // cab
  root.add(box(0.06, 0.25, 0.6, GLASS, 0.81, 0.98, 0));
  root.add(box(0.95, 0.2, 0.84, secondary, -0.35, 0.72, 0)); // bed
  const turret = new THREE.Group();
  turret.position.set(-0.35, 0.82, 0);
  turret.add(box(0.12, 0.4, 0.12, DARK, 0, 0.2, 0));
  const gun = barrelPivot('mgTruck', turret);
  gun.add(box(0.8, 0.1, 0.1, DARK, 0.35, 0, 0));
  gun.add(box(0.08, 0.3, 0.5, primary, 0.12, 0, 0)); // gun shield
  root.add(turret);
  return setRig(root, { turret, ...mounted('mgTruck', root, turret, [gun]) });
});

registerModel('buggy', (faction) => {
  const { primary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...wheels([-0.45, 0.45], 0.38, 0.34));
  root.add(box(1.2, 0.22, 0.6, primary, 0, 0.42, 0));
  for (const x of [-0.25, 0.25]) for (const z of [-0.26, 0.26]) root.add(box(0.06, 0.4, 0.06, DARK, x, 0.73, z)); // roll cage
  root.add(box(0.62, 0.05, 0.6, DARK, 0, 0.955, 0));
  const turret = new THREE.Group();
  turret.position.set(-0.25, 0.98, 0);
  const gun = barrelPivot('buggy', turret);
  gunPost(turret, gun, 0.06);
  gun.add(box(0.6, 0.08, 0.08, DARK, 0.25, 0, 0));
  root.add(turret);
  return setRig(root, { turret, ...mounted('buggy', root, turret, [gun]) });
});

/** Leviathan's cult drives whatever it could get: rust and patches. */
const RUST = 0x7a4a32;

// A rusty pilgrim pickup: a patched cab, a scrap plate, and a machine gun on a post in the bed.
registerModel('pilgrimTruck', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...wheels([-0.55, 0.5], 0.38, 0.36));
  root.add(box(1.7, 0.2, 0.8, RUST, 0, 0.42, 0)); // chassis
  root.add(box(0.6, 0.45, 0.76, primary, 0.45, 0.745, 0)); // cab
  root.add(box(0.06, 0.3, 0.6, DARK, 0.77, 0.8, 0)); // windscreen
  root.add(box(0.4, 0.3, 0.04, secondary, 0.45, 0.72, 0.4)); // a scrap plate wired over the door
  for (const z of [-0.36, 0.36]) root.add(box(0.9, 0.2, 0.06, 0x5a4a3a, -0.4, 0.62, z)); // bed sides
  const turret = new THREE.Group();
  turret.position.set(-0.4, 0.98, 0);
  turret.add(box(0.08, 0.52, 0.08, DARK, 0, -0.23, 0)); // the post, down to the bed
  const gun = barrelPivot('pilgrimTruck', turret);
  gun.add(box(0.7, 0.08, 0.08, DARK, 0.25, 0, 0));
  gun.add(box(0.05, 0.22, 0.36, METAL, 0.02, 0.02, 0)); // a gun shield cut from a road sign
  root.add(turret);
  return setRig(root, { turret, ...mounted('pilgrimTruck', root, turret, [gun]) });
});

// A farm tractor: big back wheels, small front ones, an exhaust stack, and a whaling harpoon gun on the bonnet.
registerModel('harpoonTractor', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...wheels([-0.4], 0.42, 0.66));
  root.add(...wheels([0.55], 0.3, 0.36));
  root.add(box(0.08, 0.08, 0.6, DARK, 0.55, 0.18, 0)); // front axle
  root.add(box(0.06, 0.32, 0.06, DARK, 0.55, 0.31, 0)); // and its strut up to the bonnet
  root.add(box(1.1, 0.34, 0.46, primary, 0.2, 0.62, 0)); // bonnet
  root.add(box(0.42, 0.5, 0.56, RUST, -0.35, 0.79, 0)); // the seat's housing
  root.add(box(0.36, 0.06, 0.6, secondary, -0.35, 1.07, 0)); // a tin roof over it
  root.add(box(0.06, 0.44, 0.06, DARK, 0.55, 0.99, 0.14)); // exhaust stack
  const turret = new THREE.Group();
  turret.position.set(0.3, 0.92, 0);
  turret.add(box(0.24, 0.26, 0.24, DARK, 0, -0.05, 0));
  const gun = barrelPivot('harpoonTractor', turret);
  gun.add(box(0.8, 0.1, 0.1, DARK, 0.3, 0, 0));
  gun.add(box(0.28, 0.06, 0.06, 0xd8cfb8, 0.84, 0, 0)); // the harpoon, loaded
  root.add(turret);
  return setRig(root, { turret, ...mounted('harpoonTractor', root, turret, [gun]) });
});

registerModel('rocketTruck', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...wheels([-0.7, 0, 0.7], 0.44, 0.42));
  root.add(box(2.0, 0.25, 0.85, METAL, 0, 0.5, 0));
  root.add(box(0.6, 0.6, 0.82, primary, 0.68, 0.92, 0)); // cab, just short of the chassis end
  root.add(box(0.06, 0.26, 0.62, GLASS, 1.01, 1.02, 0));
  const turret = new THREE.Group();
  turret.position.set(-0.4, 0.62, 0);
  turret.add(box(0.5, 0.3, 0.5, primary, 0, 0.15, 0));
  // The rack tilts up for lobbed rockets.
  const rack = barrelPivot('rocketTruck', turret);
  rack.add(box(1.2, 0.45, 0.8, secondary));
  rack.add(box(0.05, 0.35, 0.65, DARK, 0.6, 0, 0));
  root.add(turret);
  return setRig(root, { turret, ...mounted('rocketTruck', root, turret, [rack]) });
});

/** The rail line's armoured train: a long armoured car on bogies, a gun turret amidships, an MG cupola and a cowcatcher at each end. */
registerModel('armouredTrain', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  for (const x of [-1.6, 1.6]) root.add(box(1.2, 0.36, 1.1, DARK, x, 0.2, 0)); // bogies
  root.add(box(4.6, 0.9, 1.5, primary, 0, 0.83, 0)); // armoured body
  root.add(box(4.0, 0.14, 1.36, secondary, 0, 1.35, 0)); // roof
  for (const x of [-2.42, 2.42]) root.add(box(0.24, 0.3, 1.2, METAL, x, 0.33, 0)); // cowcatchers
  for (const z of [-0.77, 0.77]) root.add(box(3.4, 0.16, 0.06, DARK, 0, 0.95, z)); // vision slits
  root.add(box(0.5, 0.36, 0.5, secondary, -1.5, 1.58, 0)); // MG cupola
  const turret = new THREE.Group();
  turret.position.set(0.2, 1.3, 0);
  turret.add(box(1.2, 0.5, 1.1, primary, 0, 0.25, 0));
  const gun = barrelPivot('armouredTrain', turret);
  for (const z of [-0.17, 0.17]) gun.add(box(1.0, 0.12, 0.12, DARK, 0.75, 0, z));
  root.add(turret);
  return setRig(root, { turret, ...mounted('armouredTrain', root, turret, [gun]) });
});

/*
 * The Land-train (Raiders' super): a Railhead train they stole and put on
 * truck axles, three cars and no locomotive. The lead car is cut down to a
 * flatbed with twin machine guns emplaced behind sandbags and a ram; the
 * two closed cars behind it carry the rocket truck's rack. Armour plate on
 * the roofs, beige decks like the Raiders' half-track beds. Each car behind
 * the lead has a neck (rig.neck): a gangway bellows and drawbar hinged at
 * its front that turns toward the car ahead, to cover the gap as it bends.
 */
const SANDBAG = 0x9a8a66;
/** A Raider twin machine gun on a post, with a shield (as on the MG truck, doubled). */
function ltTwinMg(key: string, turret: THREE.Group, primary: number) {
  turret.add(box(0.14, 0.4, 0.14, DARK, 0, 0.2, 0));
  const gun = barrelPivot(key, turret);
  for (const z of [-0.1, 0.1]) gun.add(box(0.8, 0.09, 0.09, DARK, 0.35, 0, z));
  gun.add(box(0.08, 0.32, 0.56, primary, 0.1, 0, 0)); // gun shield
  return gun;
}
/** A Raider rocket rack (the rocket truck's) on a turntable. */
function ltRack(key: string, turret: THREE.Group, primary: number, secondary: number) {
  turret.add(box(0.5, 0.2, 0.5, primary, 0, 0.1, 0));
  turret.add(box(0.12, 0.3, 0.12, DARK, 0, 0.3, 0)); // the rack's post, up to its pivot
  const rack = barrelPivot(key, turret);
  rack.add(box(1.2, 0.45, 0.8, secondary));
  rack.add(box(0.05, 0.35, 0.65, DARK, 0.6, 0, 0));
  return rack;
}
const LT_LENGTH = 3.0;
/** Truck axles, chassis, tow bar at the back (and the front, on the lead), and the beige deck. */
function ltChassis(root: THREE.Group, secondary: number, lead: boolean) {
  const L = LT_LENGTH;
  root.add(...wheels([-L * 0.33, 0, L * 0.33], 0.66, 0.6));
  root.add(box(L, 0.2, 1.2, DARK, 0, 0.62, 0)); // chassis
  for (const s of lead ? [-1, 1] : [-1]) root.add(box(0.3, 0.14, 0.18, METAL, s * (L / 2 + 0.1), 0.62, 0)); // tow bars
  root.add(box(L - 0.05, 0.14, 1.55, secondary, 0, 0.79, 0)); // deck
}
registerModel('landTrain', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const L = LT_LENGTH;
  ltChassis(root, secondary, true);
  for (const z of [-0.74, 0.74]) root.add(box(L - 0.95, 0.32, 0.07, primary, -0.45, 1.02, z)); // sideboards
  root.add(box(0.07, 0.32, 1.4, primary, -L / 2 + 0.06, 1.02, 0)); // tailboard
  root.add(box(0.85, 0.85, 1.5, primary, 1.0, 1.285, 0)); // cab
  root.add(box(0.06, 0.24, 1.1, GLASS, 1.43, 1.45, 0)); // vision slit
  root.add(box(0.75, 0.1, 1.38, DARK, 1.0, 1.76, 0)); // armour plate on the cab roof
  root.add(box(0.2, 0.55, 1.65, METAL, 1.62, 0.65, 0)); // ram
  for (const z of [-0.5, 0.5]) root.add(box(0.4, 0.1, 0.1, METAL, 1.85, 0.55, z)); // its teeth
  // The machine guns' emplacement: a ring of sandbags on the bed.
  root.add(box(0.24, 0.22, 0.8, SANDBAG, -1.05, 0.97, 0));
  for (const z of [-0.5, 0.5]) root.add(box(0.6, 0.22, 0.22, SANDBAG, -0.6, 0.97, z));
  const turret = new THREE.Group();
  turret.position.set(-0.45, 1.05, 0);
  turret.add(box(0.22, 0.39, 0.22, DARK, 0, -0.005, 0)); // a post up from the bed, so the guns clear the sandbags
  turret.add(box(0.44, 0.08, 0.44, METAL, 0, -0.16, 0)); // its foot
  const gun = ltTwinMg('landTrain', turret, primary);
  root.add(turret);
  return setRig(root, { turret, ...mounted('landTrain', root, turret, [gun]) });
});
function ltCar(key: string, faction: number, tail: boolean) {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const L = LT_LENGTH;
  ltChassis(root, secondary, false);
  root.add(box(L - 0.15, 0.85, 1.5, primary, 0, 1.285, 0)); // the car's armoured body
  for (const z of [-0.76, 0.76]) root.add(box(L - 0.4, 0.08, 0.03, DARK, 0, 1.4, z)); // riveted band
  root.add(box(L - 0.35, 0.12, 1.36, DARK, 0, 1.77, 0)); // armour plate roof
  root.add(box(0.45, 0.28, 0.9, METAL, -1.05, 1.97, 0)); // ammunition box
  if (tail) for (const z of [-0.5, 0.5]) root.add(glowBox(0.04, 0.12, 0.2, 0xff5a3c).translateX(-L / 2 + 0.06).translateY(1.2).translateZ(z)); // tail lamps
  // The neck: a gangway bellows over a drawbar, hinged at the front and reaching back to the car ahead.
  const neck = new THREE.Group();
  neck.position.set(L / 2 - 0.08, 0, 0);
  neck.add(box(0.75, 0.36, 0.62, DARK, 0.33, 1.05, 0)); // bellows
  for (const x of [0.15, 0.45]) neck.add(box(0.06, 0.4, 0.66, METAL, x, 1.05, 0)); // its folds
  neck.add(box(0.75, 0.14, 0.18, METAL, 0.33, 0.62, 0)); // drawbar
  root.add(neck);
  const turret = new THREE.Group();
  turret.position.set(0.3, 1.83, 0);
  const rack = ltRack(key, turret, primary, secondary);
  root.add(turret);
  return setRig(root, { turret, neck, ...mounted(key, root, turret, [rack]) });
}
registerModel('landTrainRocketCar', (f) => ltCar('landTrainRocketCar', f, false));
registerModel('landTrainTailCar', (f) => ltCar('landTrainTailCar', f, true));

// Legion doctrine.
registerModel('lightTank', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...tracks(2.0, 0.34, 0.38, 0.52));
  root.add(box(1.8, 0.38, 0.95, primary, 0, 0.52, 0));
  root.add(box(0.4, 0.2, 1.0, secondary, 0.75, 0.44, 0));
  const turret = new THREE.Group();
  turret.position.set(-0.05, 0.71, 0);
  turret.add(box(0.8, 0.32, 0.7, primary, 0, 0.16, 0));
  const gun = barrelPivot('lightTank', turret);
  gun.add(box(1.0, 0.11, 0.11, DARK, 0.47, 0, 0));
  root.add(turret);
  return setRig(root, { turret, ...mounted('lightTank', root, turret, [gun]) });
});

registerModel('carrier', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...tracks(2.2, 0.4, 0.42, 0.58));
  root.add(box(2.1, 0.7, 1.2, primary, 0, 0.75, 0));
  root.add(box(0.5, 0.4, 1.26, secondary, 0.9, 0.62, 0)); // nose plate
  root.add(box(0.06, 0.5, 0.7, DARK, -1.06, 0.75, 0)); // rear door the squad piles out of
  const turret = new THREE.Group();
  turret.position.set(0.3, 1.1, 0);
  turret.add(box(0.5, 0.25, 0.45, secondary, 0, 0.12, 0));
  const gun = barrelPivot('carrier', turret);
  gun.add(box(0.7, 0.08, 0.08, DARK, 0.3, 0, 0));
  root.add(turret);
  return setRig(root, { turret, ...mounted('carrier', root, turret, [gun]) });
});

// The Siege Crawler: a slab of a fortress on four track pods, with twin siege mortars on top.
registerModel('siegeCrawler', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  for (const x of [-1.0, 1.0]) for (const z of [-1.1, 1.1]) root.add(box(1.4, 0.6, 0.6, DARK, x, 0.3, z));
  root.add(box(3.2, 1.1, 2.0, primary, 0, 1.15, 0));
  root.add(box(2.4, 0.2, 1.8, secondary, -0.3, 1.8, 0));
  root.add(box(0.06, 0.6, 0.9, DARK, -1.61, 1.0, 0)); // squad hatch
  const turret = new THREE.Group();
  turret.position.set(0.3, 1.9, 0);
  turret.add(box(1.2, 0.5, 1.2, primary, 0, 0.25, 0));
  const tubes = barrelPivot('siegeCrawler', turret);
  for (const z of [-0.3, 0.3]) tubes.add(box(1.2, 0.3, 0.3, DARK, 0.4, 0, z));
  root.add(turret);
  return setRig(root, { turret, ...mounted('siegeCrawler', root, turret, [tubes]) });
});

// Infantry are camera-facing sprites: cheap to draw in crowds.
const TROOPER_W = 8;
const TROOPER_H = 12;

/** Pixel-art soldier, two walk frames side by side. Coloured per faction. */
/** What an infantry sprite carries: a rifle, an AT launcher on the shoulder, a mortar tube, a flamethrower and its fuel tank, or an engineer's wrench (with a hard hat). */
type Kit = 'rifle' | 'launcher' | 'mortar' | 'flamer' | 'cryo' | 'operator' | 'wrench' | 'civilian0' | 'civilian1' | 'civilian2' | 'militia' | 'cultist' | 'zealot' | 'hmg' | 'cutlass' | 'arc' | 'suit' | 'shotgun' | 'spotter' | 'mantis' | 'shoulder' | 'clockwork' | 'sapper' | 'legionary' | 'crossbowman' | 'deckhand' | 'deckhandB' | 'deckhandC' | 'jump';

/** A sheet's frame size in pixels: Armsmaster's power suits are bigger than a soldier (3 px taller, 3 wider for the halberd). */
function sheetSize(kit: Kit): [number, number] {
  // The legionary is two columns wider, for the gladius thrust out past the shield.
  return kit === 'suit' ? [11, 15] : kit === 'legionary' ? [TROOPER_W + 2, TROOPER_H] : [TROOPER_W, TROOPER_H];
}

/** Townsfolk's clothes (see game/towns.ts): shirt, hair or hat, and trousers. */
const TOWN_CLOTHES: Record<string, [string, string, string]> = {
  civilian0: ['#c9a25e', '#4a3222', '#5a5048'],
  civilian1: ['#6f8fa8', '#2a1e16', '#3d4a5a'],
  civilian2: ['#a8574a', '#8a6a3a', '#4e4a40'],
  militia: ['#7d7458', '#3a2a1c', '#4a4636'],
};

/** Kits with an action pose (Pivot's blades out, its shoulder pod up, a legionary's thrust, a crossbow raised): two more walk frames in that pose after the usual two. */
function sheetFrames(kit: Kit): number {
  return kit === 'mantis' || kit === 'shoulder' || kit === 'legionary' || kit === 'crossbowman' || kit === 'jump' ? 4 : 2;
}

/** Kits whose action pose comes with a melee strike; the others' comes with a shot. */
const STRIKE_POSE = new Set<Kit>(['mantis', 'legionary']);

/** Two walk frames of an infantry sprite, and for some kits (sheetFrames) the same two in an action pose. */
function trooperSheet(primary: number, secondary: number, kit: Kit): THREE.CanvasTexture {
  const [w, h] = sheetSize(kit);
  const frames = sheetFrames(kit);
  const canvas = document.createElement('canvas');
  canvas.width = w * frames;
  canvas.height = h;
  drawSheet(canvas, primary, secondary, kit);
  const tex = new THREE.CanvasTexture(canvas);
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.repeat.set(1 / frames, 1);
  return tex;
}

/** Draws a kit's frames onto its sheet's canvas. */
function drawSheet(canvas: HTMLCanvasElement, primary: number, secondary: number, kit: Kit): void {
  const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
  const [w] = sheetSize(kit);
  const frames = sheetFrames(kit);
  const g = canvas.getContext('2d')!;
  for (let frame = 0; frame < frames; frame++) {
    const ox = frame * w;
    const step = frame % 2;
    const action = frame >= 2;
    const px = (x: number, y: number, w: number, h: number, c: string) => {
      g.fillStyle = c;
      g.fillRect(ox + x, y, w, h);
    };
    if (kit === 'suit') {
      // Armsmaster's power suit: a helmet with a glowing visor, broad pauldrons, a rocket pod on the
      // back, a rifle in hand and a halberd held upright beside it, its blade above the head.
      const armour = hex(primary);
      const trim = hex(secondary);
      px(9, 0, 1, 1, '#c8ccd2'); // halberd spike
      px(9, 1, 2, 2, '#d8dce0'); // its axe blade
      px(9, 3, 1, 9, '#6a6f78'); // its shaft
      px(0, 2, 2, 5, '#4a505a'); // rocket pod on the back
      px(0, 2, 1, 1, '#2a2a2a'); // its tube's mouth
      px(3, 0, 4, 3, trim); // helmet
      px(4, 1, 3, 1, '#7adcff'); // visor
      px(1, 3, 8, 2, trim); // pauldrons
      px(2, 4, 6, 5, armour); // torso
      px(3, 5, 4, 1, trim); // chest plate
      px(2, 9, 6, 1, '#3a3e44'); // belt
      px(5, 7, 4, 1, '#2a2a2a'); // rifle across the front
      px(8, 6, 2, 2, armour); // gauntlet on the halberd
      px(8, 5, 1, 1, armour); // the arm out to it
      // Armoured legs alternate between frames, under the middle of the torso.
      if (frame === 0) {
        px(3, 10, 2, 4, armour);
        px(6, 10, 2, 4, armour);
      } else {
        px(2, 10, 2, 4, armour);
        px(7, 10, 2, 3, armour);
      }
      px(2, 14, 3, 1, '#1d1d1d');
      px(6, 14, 3, 1, '#1d1d1d');
      continue;
    }
    if (kit === 'cultist' || kit === 'zealot') {
      // Leviathan's cult: dark hooded robes with a sash in the side's colour, faces in shadow.
      const robe = '#3a2a3a';
      px(2, 0, 4, 3, robe); // hood
      px(3, 1, 2, 2, '#1a1418'); // the shadow in it
      px(3, 2, 1, 1, '#d8d0c0'); // a pale chin
      px(2, 3, 4, kit === 'cultist' ? 7 : 5, robe); // robe, short for running in
      px(2, 5, 4, 1, hex(primary)); // sash
      px(2, 0, 4, 1, hex(secondary)); // hood trim
      px(1, 3, 1, 3, robe); // arm
      if (kit === 'cultist') {
        px(5, 4, 3, 1, '#5a3c22'); // old rifle
        px(7, 4, 1, 1, '#222');
        // The robe's hem sways between frames.
        if (frame === 0) px(2, 10, 4, 1, robe);
        else px(1, 10, 6, 1, robe);
        for (const x of frame === 0 ? [2, 4] : [1, 5]) px(x, 11, 2, 1, '#1d1d1d');
      } else {
        px(6, 1, 1, 4, '#6b4a2a'); // torch, held high
        px(6, 0, 1, 1, '#ffb43a');
        px(7, 0, 1, 1, '#ff7a2a');
        px(0, 5, 2, 2, '#6a5a3a'); // satchel charge
        for (const [x, y, w, h] of frame === 0 ? [[2, 8, 2, 3], [4, 8, 2, 3]] : [[1, 8, 2, 3], [5, 8, 2, 2]]) px(x, y, w, h, '#2a2228');
        px(1, 11, 3, 1, '#1d1d1d');
        px(4, 11, 3, 1, '#1d1d1d');
      }
      continue;
    }
    if (kit === 'legionary' || kit === 'crossbowman') {
      // Antiquity: bare legs and sandals, a tunic in the side's colour.
      const tunic = hex(primary);
      const skin = '#e0b48a';
      if (kit === 'legionary') {
        // A Roman legionary: a bronze helmet with a crest, a tall scutum held in front, both in the
        // side's colour (its boss in the second colour), and a gladius, thrust out past the shield's edge.
        // The crest and scutum in the side's colour, helmet and rims bronze.
        const red = hex(primary);
        const bronze = '#c08a3a';
        const boss = hex(secondary);
        px(2, 0, 4, 1, red); // crest
        px(2, 1, 4, 2, bronze); // helmet
        px(3, 2, 2, 1, skin); // face, under the brim
        px(2, 3, 4, 4, tunic); // tunic
        px(2, 4, 3, 1, '#9aa0a8'); // a band of the lorica across the chest
        px(1, 3, 1, 3, tunic); // arm
        px(2, 7, 4, 1, '#6b4a2a'); // leather strips hanging from the belt
        if (!action) px(0, 6, 2, 1, '#c8ccd2'); // gladius held low behind
        px(5, 3, 3, 7, red); // the scutum
        px(5, 3, 1, 7, bronze); // its bronze rim, round the back edge
        px(5, 3, 3, 1, bronze); // the top
        px(5, 9, 3, 1, bronze); // and the bottom
        px(6, 6, 1, 1, boss); // its boss
        if (action) px(7, 5, 3, 1, '#c8ccd2'); // the gladius, thrust out past the shield's edge
      } else {
        // A Han crossbowman: a dark cap with a topknot, lamellar armour laced over the tunic, a quiver on
        // the back and a repeating crossbow, its magazine on top; raised to the eye to shoot.
        const wood = '#8a6440';
        px(3, 0, 2, 1, '#2a201a'); // topknot
        px(2, 1, 4, 1, '#3a2f2a'); // cap
        px(2, 2, 4, 1, '#2a201a'); // hair either side of the face
        px(3, 2, 2, 1, skin); // face
        px(2, 3, 4, 4, tunic); // tunic
        px(2, 4, 4, 1, '#4a3a2e'); // lamellar lacing
        px(2, 6, 4, 1, '#4a3a2e');
        px(2, 7, 4, 1, tunic); // the tunic's skirt, down to the knees
        px(0, 3, 1, 4, '#6b4a2a'); // quiver
        px(0, 2, 1, 1, '#c8ccd2'); // bolt heads
        px(1, 3, 1, 3, tunic); // arm
        const y = action ? 2 : 4; // the crossbow's height: at the hip walking, at the eye to shoot
        px(4, y, 4, 1, wood); // stock
        px(7, y - 1, 1, 3, '#5a3c22'); // bow
        px(5, y - 1, 2, 1, wood); // magazine
        if (action) px(4, 1, 1, 1, '#5a3c22'); // the cocking lever, pulled back
      }
      // Bare legs alternate between frames, sandals under them.
      if (step === 0) {
        px(2, 8, 1, 3, skin);
        px(4, 8, 1, 3, skin);
      } else {
        px(1, 8, 1, 3, skin);
        px(5, 8, 1, 2, skin);
      }
      px(1, 11, 3, 1, '#5a3c22');
      px(4, 11, 3, 1, '#5a3c22');
      continue;
    }
    const clothes = TOWN_CLOTHES[kit];
    if (clothes) {
      // Townsfolk: bare heads (a flat cap for the militia), everyday clothes.
      px(2, 0, 4, 1, clothes[1]); // hair, or the cap's crown
      if (kit === 'militia') px(1, 1, 6, 1, clothes[1]); // cap brim
      else {
        px(2, 1, 1, 1, clothes[1]);
        px(5, 1, 1, 1, clothes[1]);
      }
      px(3, 1, 2, 2, '#e0b48a'); // face
      px(2, 3, 4, 4, clothes[0]); // shirt
      px(1, 3, 1, 3, clothes[0]); // arm
      if (kit === 'militia') {
        px(2, 4, 4, 1, '#d8d0b8'); // armband / bandolier
        px(5, 4, 3, 1, '#5a3c22'); // hunting rifle
      }
      for (const [x, y, w, h] of frame === 0 ? [[2, 7, 2, 4], [4, 7, 2, 4]] : [[1, 7, 2, 4], [5, 7, 2, 3]]) px(x, y, w, h, clothes[2]);
      px(1, 11, 3, 1, '#2a2018');
      px(4, 11, 3, 1, '#2a2018');
      continue;
    }
    if (kit === 'clockwork') {
      // Horologe's clockwork trooper: a tall enamel shako, a polished metal face plate with dark eyes,
      // a coat in the side's colour with a white cross-belt, and a wind-up key in its back.
      px(2, 0, 4, 3, hex(secondary)); // shako
      px(3, 0, 2, 1, '#d8dce0'); // its badge
      px(3, 3, 2, 1, '#c8ccd2'); // face plate
      px(3, 3, 1, 1, '#2a2a2a'); // an eye
      px(2, 4, 4, 4, hex(primary)); // coat
      px(2, 5, 4, 1, '#ece6d6'); // cross-belt
      px(0, 4, 1, 3, '#d8c070'); // the key's bow, behind the back
      px(1, 5, 1, 1, '#9a8a50'); // its shaft
      px(5, 5, 3, 1, '#222'); // rifle
      px(1, 4, 1, 3, hex(primary)); // arm
      for (const [x, y, w, h] of step === 0 ? [[2, 8, 2, 3], [4, 8, 2, 3]] : [[1, 8, 2, 3], [5, 8, 2, 2]]) px(x, y, w, h, '#3a3e44');
      px(1, 11, 3, 1, '#1d1d1d');
      px(4, 11, 3, 1, '#1d1d1d');
      continue;
    }
    if (kit === 'jump') {
      // Vault's jump trooper: a white helmet with a red visor band, a jet pack with two nozzles on the back, a
      // carbine. In the air (the two action frames) its nozzles flare and its legs tuck up.
      px(2, 0, 4, 3, hex(primary)); // helmet
      px(2, 1, 4, 1, hex(secondary)); // visor band
      px(3, 2, 2, 1, '#e0b48a'); // face
      px(2, 3, 4, 4, hex(primary)); // armour
      px(2, 5, 4, 1, hex(secondary)); // belt
      px(0, 2, 2, 5, '#5a5e66'); // the jet pack
      px(0, 2, 2, 1, hex(secondary)); // its red top
      px(5, 4, 3, 1, '#222'); // carbine
      px(1, 3, 1, 3, hex(primary)); // arm
      if (action) {
        // Legs tucked under, and the jets lit below the pack.
        px(2, 7, 2, 2, '#3a3e44');
        px(4, 7, 2, 2, '#3a3e44');
        px(0, 7, 2, 1, '#ffd27a');
        px(0, 8, 1, 2, '#ff9a3a');
        px(1, 8, 1, 1, '#ffb45a');
      } else {
        for (const [x, y, w, h] of step === 0 ? [[2, 7, 2, 4], [4, 7, 2, 4]] : [[1, 7, 2, 4], [5, 7, 2, 3]]) px(x, y, w, h, '#3a3e44');
        px(0, 7, 2, 1, '#2a2a2a'); // the nozzles, cold
        px(1, 11, 3, 1, '#1d1d1d');
        px(4, 11, 3, 1, '#1d1d1d');
      }
      continue;
    }
    if (kit === 'sapper') {
      // Minefield's sapper: a trooper's round helmet, a mine on the back, and a mine detector held out low in front.
      px(2, 0, 4, 3, hex(secondary)); // helmet
      px(3, 2, 2, 1, '#e0b48a'); // face
      px(2, 3, 4, 4, hex(primary)); // tunic
      px(0, 3, 2, 3, '#3a3a30'); // the mine on the back
      px(0, 3, 1, 1, '#c8302a'); // its cap
      px(5, 5, 1, 1, '#6a6f78'); // the detector's handle in hand
      px(6, 6, 1, 2, '#6a6f78'); // its shaft, down and out
      px(7, 8, 1, 2, '#6a6f78');
      px(6, 10, 2, 1, '#2a2a2a'); // its sensing disc, low over the ground
      px(1, 3, 1, 3, hex(primary)); // arm
      for (const [x, y, w, h] of step === 0 ? [[2, 7, 2, 4], [4, 7, 2, 4]] : [[1, 7, 2, 4], [5, 7, 2, 3]]) px(x, y, w, h, '#4a4636');
      px(1, 11, 3, 1, '#1d1d1d');
      px(4, 11, 3, 1, '#1d1d1d');
      continue;
    }
    // Helmet: an engineer's hard hat; a deckhand's welding mask (A), flat cap (B) or knitted watch cap (C).
    px(2, 0, 4, 3, kit === 'wrench' ? '#f0c419' : kit === 'deckhand' ? '#3a3e44' : kit === 'deckhandB' ? '#2e3236' : hex(secondary));
    px(3, 2, 2, 1, '#e0b48a'); // face
    px(2, 3, 4, 4, hex(primary)); // torso
    if (kit === 'launcher') {
      px(0, 2, 8, 1, '#56603f'); // launcher tube over the shoulder
      px(0, 2, 1, 1, '#222');
    } else if (kit === 'mortar') {
      px(6, 0, 1, 6, '#4a4f3a'); // mortar tube carried upright
      px(5, 6, 3, 1, '#222'); // base plate
    } else if (kit === 'flamer') {
      px(0, 3, 1, 4, '#b0451c'); // fuel tank on the back
      px(5, 5, 2, 1, '#333'); // flame gun
      px(7, 5, 1, 1, '#ff8a2a');
    } else if (kit === 'arc') {
      px(0, 3, 1, 3, '#5a6878'); // capacitor pack on the back
      px(4, 5, 3, 1, '#333'); // arc rifle
      px(7, 4, 1, 2, '#9fe0ff'); // its glowing prongs
    } else if (kit === 'shotgun') {
      px(2, 0, 4, 1, '#2a3038'); // riot visor band
      px(0, 3, 2, 3, '#4a4a4a'); // charge satchel on the back
      px(0, 4, 2, 1, '#c8a030'); // its warning stripe
      px(4, 5, 4, 1, '#2a2a2a'); // shotgun
      px(5, 6, 1, 1, '#6a5030'); // its pump
    } else if (kit === 'cutlass') {
      px(0, 1, 8, 1, hex(secondary)); // headscarf in the side's second colour
      px(6, 3, 1, 4, '#c8ccd0'); // cutlass held up
      px(5, 6, 2, 1, '#6a5030'); // its hilt
    } else if (kit === 'hmg') {
      px(0, 3, 1, 4, '#6a6040'); // ammo box on the back
      px(4, 5, 4, 1, '#2a2a2a'); // heavy machine gun
      px(5, 6, 1, 1, '#b08a3a'); // its belt
    } else if (kit === 'cryo') {
      px(0, 3, 1, 4, '#bfe9ff'); // coolant tank on the back
      px(5, 5, 2, 1, '#333'); // sprayer
      px(7, 5, 1, 1, '#dff6ff');
    } else if (kit === 'spotter') {
      px(0, 0, 1, 3, '#6a6f78'); // radio antenna
      px(0, 3, 2, 3, '#4a4f58'); // radio on the back
      px(3, 1, 4, 1, '#2a2a2a'); // rangefinder held to the eyes
      px(7, 1, 1, 1, '#9fdcff'); // its lens
      px(5, 5, 2, 1, '#333'); // carbine
    } else if (kit === 'mantis') {
      if (!action) {
        px(5, 4, 3, 1, '#222'); // rifle
        px(6, 5, 1, 3, '#c8ccd2'); // mantis blade folded along the forearm, its point past the elbow
        px(0, 3, 1, 4, '#c8ccd2'); // the other, along the back arm
        px(0, 2, 1, 1, '#e8ecf0');
      } else {
        // Lunging: the rifle slung, both arms out front and the blades snapped open, raised like a mantis's.
        px(5, 4, 2, 1, hex(primary)); // arm reaching forward
        px(6, 0, 1, 4, '#c8ccd2'); // front blade, up and out
        px(7, 0, 1, 2, '#e8ecf0'); // its point hooked forward
        px(5, 6, 3, 1, '#c8ccd2'); // the low blade, thrust out straight
        px(7, 6, 1, 1, '#e8ecf0');
      }
    } else if (kit === 'shoulder') {
      if (!action) {
        // The implanted pod folded flat down the back, a hinge at the shoulder.
        px(0, 2, 1, 5, '#4a5560');
        px(0, 2, 1, 1, '#222'); // its tube mouths, pointing up
        px(1, 2, 1, 1, '#7a8590'); // hinge
        px(5, 5, 2, 1, '#333'); // sidearm
      } else {
        // Firing: the pod swung up over the shoulder, three tubes pointing forward, smoke at the back.
        px(1, 2, 1, 1, '#7a8590'); // hinge
        px(0, 0, 6, 2, '#4a5560'); // the pod
        px(6, 0, 1, 2, '#222'); // its tube mouths
        px(6, 0, 1, 1, '#c8503a'); // a rocket's nose in one
        px(0, 2, 1, 1, '#b8b8b0'); // backblast
        px(5, 5, 2, 1, '#333'); // sidearm
      }
    } else if (kit === 'operator') {
      px(0, 3, 2, 3, '#4a4f58'); // drone rack on the back
      px(0, 0, 1, 3, '#6a6f78'); // antenna
      px(0, 0, 1, 1, '#6ab8aa');
      px(5, 5, 2, 1, '#333'); // carbine
    } else if (kit === 'deckhand') {
      // Welding mask flipped down, its dark glass over the face; the torch held out, its tip lit; a gas bottle on the back.
      px(3, 2, 2, 1, '#1a1e22');
      px(5, 5, 2, 1, '#5a5e64');
      px(7, 5, 1, 1, '#bfe8ff');
      px(0, 3, 1, 4, '#8a3a2a');
    } else if (kit === 'deckhandB') {
      // Flat cap with a peak, an apron, and a big spanner over the shoulder.
      px(2, 2, 4, 1, '#2e3236');
      px(6, 1, 1, 6, '#9aa0a8');
      px(5, 1, 3, 1, '#9aa0a8');
      px(3, 4, 2, 3, '#6a5a44');
    } else if (kit === 'deckhandC') {
      // Watch cap in the side's colour, a rivet gun held low, a coil of hose on the back.
      px(5, 5, 3, 1, '#4a4f58');
      px(5, 6, 1, 1, '#4a4f58');
      px(0, 3, 1, 3, '#2a2a2a');
      px(1, 4, 1, 1, '#2a2a2a');
    } else if (kit === 'wrench') {
      px(1, 2, 1, 1, '#f0c419'); // hard hat brim, either side of the face
      px(6, 2, 1, 1, '#f0c419');
      px(6, 3, 1, 4, '#9aa0a8'); // wrench
      px(5, 3, 3, 1, '#9aa0a8');
      px(0, 4, 1, 3, '#6b4a2a'); // tool bag
    } else {
      px(5, 4, 3, 1, '#222'); // rifle
    }
    px(1, 3, 1, 3, hex(primary)); // arm
    // Legs alternate between frames.
    if (step === 0) {
      px(2, 7, 2, 4, '#3a3a3a');
      px(4, 7, 2, 4, '#3a3a3a');
    } else {
      px(1, 7, 2, 4, '#3a3a3a');
      px(5, 7, 2, 3, '#3a3a3a');
    }
    px(1, 11, 3, 1, '#1d1d1d');
    px(4, 11, 3, 1, '#1d1d1d');
  }
}

/** Sheets are keyed by colours, since faction colours can change between battles. */
const trooperSheets = new Map<string, THREE.CanvasTexture>();
const blobShadowGeometry = markShared(new THREE.CircleGeometry(0.22, 8).rotateX(-Math.PI / 2));
const blobShadowMaterial = markShared(new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.3, depthWrite: false }));

function infantry(faction: number, kit: Kit): THREE.Object3D {
  const { primary, secondary } = factionColors(faction);
  const key = `${primary}|${secondary}|${kit}`;
  let sheet = trooperSheets.get(key);
  if (!sheet) {
    sheet = markShared(trooperSheet(primary, secondary, kit));
    trooperSheets.set(key, sheet);
  }
  // Each sprite gets its own texture view (sharing the image) so frames animate independently.
  const tex = sheet.clone();
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, alphaTest: 0.5 }));
  sprite.center.set(0.5, 0);
  // The batcher draws every sprite off one sheet together (see batcher.ts).
  sprite.userData.sheet = sheet;
  // A soldier's 8 x 12 pixels come out 0.5 x 0.75 wide and tall; bigger sheets at the same pixel size.
  const [w, h] = sheetSize(kit);
  sprite.scale.set(w / 16, h / 16, 1);
  const root = new THREE.Group();
  root.add(sprite);
  // A tiny blob shadow, since sprites don't cast real ones.
  const shadow = new THREE.Mesh(blobShadowGeometry, blobShadowMaterial);
  shadow.position.y = 0.03;
  shadow.userData.noShadow = true;
  root.add(shadow);

  let phase = Math.random() * 2;
  const frames = sheetFrames(kit);
  // Seconds left in the action pose (blades out, pod up), for kits that have one.
  let acting = 0;
  // A jump trooper's action frames are its jets lit, in the air (see ModelRig.leap), not a shot.
  let flying = false;
  return setRig(root, {
    animate(s) {
      phase += s.dt * (s.speed > 0.05 ? 6 : 0);
      acting = Math.max(0, acting - s.dt);
      const frame = (Math.floor(phase) % 2) + (acting > 0 || flying ? 2 : 0);
      tex.offset.x = frame / frames;
    },
    ...(kit === 'jump'
      ? {
          leap: (_crouch: number, air: number) => {
            const was = flying;
            flying = air > 0;
            if (was !== flying) tex.offset.x = ((Math.floor(phase) % 2) + (flying ? 2 : 0)) / frames;
          },
        }
      : {}),
    ...(frames > 2 && kit !== 'jump'
      ? STRIKE_POSE.has(kit)
        ? { strike: (k: number) => { if (k < 1) acting = Math.max(acting, 0.45); } }
        : { fire: () => { acting = Math.max(acting, 0.95); } }
      : {}),
  });
}

// Armour's flak tank: a low hull with a squat turret and two short, raised barrels.
registerModel('flakTank', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...tracks(2.2, 0.4, 0.42, 0.58));
  root.add(box(2.0, 0.45, 1.1, primary, 0, 0.62, 0));
  const turret = new THREE.Group();
  turret.position.set(-0.1, 0.85, 0);
  turret.add(box(0.95, 0.42, 0.9, secondary, 0, 0.21, 0));
  const guns = barrelPivot('flakTank', turret);
  for (const side of [-1, 1]) {
    guns.add(box(1.1, 0.1, 0.1, DARK, 0.55, 0, side * 0.22));
    guns.add(box(0.2, 0.15, 0.15, METAL, 1.05, 0, side * 0.22));
  }
  root.add(turret);
  return setRig(root, { turret, ...mounted('flakTank', root, turret, [guns]) });
});

/** Spins rotor groups round their mast: `spin` is radians per second. */
function rotors(parts: { group: THREE.Group; spin: number }[]) {
  return (s: AnimState) => {
    for (const p of parts) p.group.rotation.y += p.spin * s.dt;
  };
}

/** A two-blade rotor on a mast, as a group to spin. */
/** Rotor blades on a hub, with a mast `mast` long down into the cabin roof. */
function rotor(span: number, y: number, x = 0, mast = 0.16): THREE.Group {
  const g = new THREE.Group();
  g.position.set(x, y, 0);
  g.add(box(span, 0.03, 0.12, DARK, 0, 0, 0));
  g.add(box(0.12, 0.04, span, DARK, 0, 0, 0));
  g.add(box(0.1, mast + 0.04, 0.1, DARK, 0, 0.02 - mast / 2, 0));
  return g;
}

// Aircraft. Their origin rides at flying height (see MoveRules.altitude); the models sit round it.
registerModel('scout', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(box(0.9, 0.4, 0.5, primary, 0.1, 0.25, 0)); // cabin
  root.add(box(0.3, 0.25, 0.42, GLASS, 0.6, 0.27, 0));
  root.add(box(1.1, 0.12, 0.12, primary, -0.85, 0.32, 0)); // tail boom
  root.add(box(0.12, 0.35, 0.05, secondary, -1.35, 0.45, 0)); // fin
  for (const side of [-1, 1]) {
    root.add(box(0.8, 0.05, 0.05, DARK, 0.1, 0, side * 0.3)); // skids
    for (const x of [-0.15, 0.35]) root.add(box(0.04, 0.1, 0.06, DARK, x, 0.05, side * 0.27)); // and their struts
  }
  const blades = rotor(1.8, 0.55, 0.05);
  root.add(blades);
  const turret = new THREE.Group();
  turret.position.set(0.55, 0.05, 0);
  const gun = barrelPivot('scout', turret);
  gun.add(box(0.35, 0.08, 0.08, DARK, 0.18, 0, 0));
  root.add(turret);
  return setRig(root, { turret, ...mounted('scout', root, turret, [gun]), bank: 0.25, flies: true, animate: rotors([{ group: blades, spin: 30 }]) });
});

registerModel('gunship', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(box(1.5, 0.55, 0.7, primary, 0, 0.35, 0));
  root.add(box(0.4, 0.3, 0.5, GLASS, 0.85, 0.45, 0));
  root.add(box(1.4, 0.18, 0.18, primary, -1.3, 0.45, 0));
  root.add(box(0.15, 0.5, 0.06, secondary, -1.95, 0.6, 0));
  root.add(box(0.5, 0.06, 1.8, secondary, 0, 0.3, 0)); // stub wings
  for (const side of [-1, 1]) root.add(box(0.6, 0.16, 0.16, DARK, 0.1, 0.18, side * 0.85)); // rocket pods
  const blades = rotor(2.6, 0.75);
  root.add(blades);
  const turret = new THREE.Group();
  turret.position.set(0.7, 0.05, 0);
  turret.add(box(0.4, 0.1, 0.1, DARK, 0.2, 0, 0));
  root.add(turret);
  return setRig(root, { turret, ...mounted('gunship', root, turret), bank: 0.25, flies: true, animate: rotors([{ group: blades, spin: 26 }]) });
});

registerModel('bomber', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(box(2.2, 0.4, 0.55, primary, 0, 0.3, 0)); // fuselage
  root.add(box(0.35, 0.25, 0.4, GLASS, 1.1, 0.38, 0));
  root.add(box(0.8, 0.08, 3.0, secondary, 0.1, 0.35, 0)); // wings
  root.add(box(0.45, 0.06, 1.1, secondary, -1.0, 0.45, 0)); // tailplane
  root.add(box(0.4, 0.45, 0.06, primary, -1.0, 0.65, 0)); // fin
  for (const side of [-1, 1]) {
    root.add(box(0.6, 0.22, 0.22, METAL, 0.3, 0.24, side * 0.9)); // engines
  }
  root.add(box(0.9, 0.1, 0.3, DARK, 0.1, 0.08, 0)); // bomb bay
  // Bombs fall straight out of the bay: a fixed "turret" under the belly.
  const turret = new THREE.Group();
  turret.position.set(0.1, 0.05, 0);
  root.add(turret);
  return setRig(root, { turret, ...mounted('bomber', root, turret), bank: 0.8, flies: true });
});

// Skyline's strike jet: swept wings, twin tails, and cannon in the nose.
registerModel('jet', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(box(2.0, 0.3, 0.38, primary, 0, 0.3, 0)); // fuselage
  root.add(box(0.5, 0.2, 0.26, primary, 1.2, 0.28, 0)); // nose
  root.add(box(0.45, 0.18, 0.28, GLASS, 0.65, 0.48, 0)); // canopy
  for (const side of [-1, 1]) {
    const wing = box(0.9, 0.05, 1.1, secondary, -0.15, 0.27, side * 0.7);
    wing.rotation.y = side * 0.45; // swept back
    root.add(wing);
    const fin = box(0.4, 0.4, 0.05, primary, -0.85, 0.55, side * 0.16);
    fin.rotation.x = side * 0.25;
    root.add(fin);
    root.add(box(0.3, 0.04, 0.45, secondary, -0.9, 0.3, side * 0.35)); // tailplanes
    root.add(box(0.5, 0.05, 0.05, DARK, 1.35, 0.22, side * 0.1)); // cannon
  }
  root.add(glowBox(0.08, 0.16, 0.16, 0xffa040).translateX(-1.04).translateY(0.3)); // afterburner
  return setRig(root, { ...mounted('jet', root, null), bank: 0.6, flies: true });
});

registerModel('drone', (faction) => {
  const { primary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(box(0.45, 0.16, 0.45, primary, 0, 0.15, 0));
  const parts: { group: THREE.Group; spin: number }[] = [];
  for (const [x, z] of [[0.35, 0.35], [0.35, -0.35], [-0.35, 0.35], [-0.35, -0.35]]) {
    // Arms from inside the body out to the motors, not crossing one another.
    const arm = box(0.4, 0.04, 0.06, DARK, x * 0.6, 0.18, z * 0.6);
    arm.rotation.y = -Math.atan2(z, x);
    root.add(arm);
    root.add(box(0.08, 0.08, 0.08, DARK, x, 0.18, z)); // the motor under each rotor
    const g = new THREE.Group();
    g.position.set(x, 0.22, z);
    g.add(box(0.4, 0.02, 0.06, DARK, 0, 0, 0));
    root.add(g);
    parts.push({ group: g, spin: 40 });
  }
  const turret = new THREE.Group();
  turret.position.set(0.2, 0.05, 0);
  const gun = barrelPivot('drone', turret);
  gun.add(box(0.2, 0.05, 0.05, DARK, 0.1, 0, 0));
  root.add(turret);
  return setRig(root, { turret, ...mounted('drone', root, turret, [gun]), flies: true, animate: rotors(parts) });
});

// Skyline's anti-air walker: a flak turret on long legs.
registerModel('flakWalker', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 1.7;
  root.add(body);
  const turret = new THREE.Group();
  turret.add(box(1.0, 0.5, 0.9, primary, 0, 0.15, 0));
  turret.add(box(0.5, 0.15, 0.95, secondary, -0.2, 0.47, 0));
  const guns = barrelPivot('flakWalker', turret);
  for (const side of [-1, 1]) for (const up of [-1, 1]) guns.add(box(0.9, 0.08, 0.08, DARK, 0.45, up * 0.09, side * 0.25));
  body.add(turret);
  const legs = [-1, 1].map((side) => {
    const leg = makeLeg(0.8, 0.85, 0.18, METAL, DARK);
    leg.hip.position.set(-0.05, -0.1, side * 0.35);
    body.add(leg.hip);
    return leg;
  });
  return setRig(root, { turret, ...walker(legs, body, 0.9, 0.45), ...mounted('flakWalker', root, turret, [guns]) });
});

// Skyline's super unit: a slow armoured airship with a flight deck that launches drones.
registerModel('airship', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(box(4.6, 1.3, 1.7, primary, 0, 1.1, 0)); // envelope
  root.add(box(3.6, 1.5, 1.3, primary, 0, 1.1, 0));
  root.add(box(0.5, 0.9, 1.1, primary, 2.5, 1.1, 0)); // rounded nose
  root.add(box(2.4, 0.35, 0.9, METAL, 0.3, 0.25, 0)); // gondola and flight deck
  root.add(box(1.4, 0.06, 0.95, secondary, -0.4, 0.45, 0));
  for (const side of [-1, 1]) {
    root.add(box(0.8, 0.7, 0.08, secondary, -2.3, 1.2, side * 0.9)); // tail fins
    root.add(box(0.4, 0.3, 0.3, METAL, -1.0, 0.9, side * 1.0)); // engine pods
  }
  root.add(box(0.7, 0.08, 2.4, secondary, -2.3, 1.1, 0));
  const props = [-1, 1].map((side) => {
    const g = new THREE.Group();
    g.position.set(-1.25, 0.9, side * 1.0);
    g.add(box(0.03, 0.6, 0.08, DARK, 0, 0, 0));
    g.add(box(0.1, 0.06, 0.06, DARK, 0.04, 0, 0)); // the shaft into the engine pod
    root.add(g);
    return g;
  });
  const turret = new THREE.Group();
  turret.position.set(1.0, 0.1, 0);
  turret.add(box(0.5, 0.25, 0.5, secondary, 0, 0, 0));
  const guns = barrelPivot('airship', turret);
  for (const side of [-1, 1]) guns.add(box(0.6, 0.08, 0.08, DARK, 0.3, 0, side * 0.1));
  root.add(turret);
  return setRig(root, {
    turret,
    ...mounted('airship', root, turret, [guns]),
    flies: true,
    animate: (s: AnimState) => {
      for (const g of props) g.rotation.x += 20 * s.dt;
    },
  });
});

// Bastion: a railgun on a tracked hull, and the Fortress Walker with a sensor mast on its back.
registerModel('railgun', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...tracks(2.3, 0.4, 0.42, 0.6));
  root.add(box(2.1, 0.42, 1.08, primary, 0, 0.6, 0));
  const turret = new THREE.Group();
  turret.position.set(-0.3, 0.81, 0);
  turret.add(box(1.0, 0.45, 0.9, secondary, 0, 0.22, 0));
  const gun = barrelPivot('railgun', turret);
  gun.add(box(0.5, 0.18, 0.36, METAL, 0.35, 0, 0)); // capacitor housing
  for (const side of [-1, 1]) gun.add(box(2.6, 0.1, 0.08, DARK, 1.3, 0, side * 0.12)); // twin rails
  gun.add(box(0.2, 0.08, 0.34, METAL, 2.52, 0, 0)); // muzzle brace, across the rails' ends
  root.add(turret);
  return setRig(root, { turret, ...mounted('railgun', root, turret, [gun]) });
});

// A walking casemate: a tall bunker hull with a wedge of sloped front armour, one long siege gun in a mantlet on
// the roof (it fires its two-shell bursts from the one barrel), a radar mast behind, and short,
// wide-set legs with big feet. Bastion cares about height, so the hull stands tall.
registerModel('fortress', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 2.275;
  root.add(body);
  const sized = sizeBody('fortress', body);
  body.add(box(1.3, 0.5, 1.8, METAL, 0, 0, 0));
  const turret = new THREE.Group();
  turret.position.y = 0.3;
  const h = 1.35;
  turret.add(box(2.0, h, 2.3, primary, -0.1, h / 2, 0));
  // The front: a thick plate sloping from the hull's top edge down and out, sunk into the hull so
  // from the side it reads as a wedge, with the cockpit glass high on it and a light lower band.
  const slope = -1.141; // from the top edge (0.9, h) down to (1.45, 0.15)
  const [nx, ny] = [0.909, 0.417]; // its outward normal
  const onPlate = (w: number, l: number, color: number, u: number, out: number, thick = 0.06) => {
    const m = box(l, thick, w, color, 0.9 + 0.55 * u + nx * out, h - 1.2 * u + ny * out, 0);
    m.rotation.z = slope;
    turret.add(m);
  };
  const plate = box(1.32, 0.6, 2.28, primary, 0.902, 0.625, 0);
  plate.rotation.z = slope;
  turret.add(plate);
  onPlate(1.4, 0.3, GLASS, 0.25, 0.02); // cockpit glass
  onPlate(2.54, 0.6, secondary, 0.775, 0.04, 0.12); // armour band, wrapping round into the skirts
  turret.add(box(1.5, 0.16, 2.4, secondary, -0.3, h + 0.08, 0)); // armoured roof
  for (const side of [-1, 1]) turret.add(box(2.25, 0.7, 0.14, secondary, 0.075, 0.37, side * 1.19)); // side skirts, running forward under the band
  turret.add(box(0.8, 0.6, 0.85, primary, 0.35, h + 0.28, 0)); // mantlet, sat on the hull
  turret.add(box(2.8, 0.3, 0.3, DARK, 1.85, h + 0.32, 0)); // siege gun
  turret.add(box(0.4, 0.42, 0.42, METAL, 3.25, h + 0.32, 0)); // muzzle brake
  turret.add(box(0.08, 1.0, 0.08, METAL, -0.9, h + 0.65, 0.7)); // sensor mast
  const radar = box(0.12, 0.4, 0.8, secondary, -0.9, h + 1.2, 0.7);
  radar.rotation.y = 0.6;
  turret.add(radar);
  body.add(turret);
  const legs = [-1, 1].map((side) => {
    const leg = armouredLeg(1.0, 1.05, 0.5, { guard: secondary, footLen: 2.8 });
    leg.hip.position.set(0, -0.1, side * 0.9);
    body.add(leg.hip);
    return leg;
  });
  return setRig(root, { turret, ...walker(legs, body, 1.4 * sized.k, 0.3), ...mountedSized('fortress', turret, sized.k) });
});

/**
 * Spider legs: `pairs` legs down each side, splayed out and up to a knee and
 * down to the ground, scuttling in alternating threes. `height` is the body's
 * height above the ground.
 */
function spiderLegs(body: THREE.Group, pairs: number, length: number, spread: number, height: number, thickness: number) {
  const reach = length * 0.45;
  const raise = 0.6;
  const splay = 0.3;
  const shin = (height + reach * Math.sin(raise)) / Math.cos(splay);
  const hips: THREE.Group[] = [];
  const joints: { thigh: THREE.Group; knee: THREE.Group; side: number }[] = [];
  for (let i = 0; i < pairs; i++) {
    for (const side of [-1, 1]) {
      const hip = new THREE.Group();
      hip.name = 'leg';
      hip.position.set((i - (pairs - 1) / 2) * (length / pairs), 0, side * spread);
      const thigh = new THREE.Group();
      thigh.rotation.x = -side * raise;
      thigh.add(box(thickness, thickness, reach, METAL, 0, 0, (side * reach) / 2));
      const knee = new THREE.Group();
      knee.position.z = side * reach;
      knee.rotation.x = side * (raise - splay);
      knee.add(box(thickness * 0.8, shin, thickness * 0.8, DARK, 0, -shin / 2, 0));
      thigh.add(knee);
      hip.add(thigh);
      body.add(hip);
      hips.push(hip);
      joints.push({ thigh, knee, side });
    }
  }
  let phase = 0;
  let amount = 0;
  return {
    animate: (s: AnimState) => {
      phase += s.speed * s.dt * 6;
      amount += ((s.speed > 0.05 ? 1 : 0) - amount) * Math.min(1, s.dt * 6);
      hips.forEach((hip, k) => (hip.rotation.y = Math.sin(phase + (k % 2 === Math.floor(k / 2) % 2 ? 0 : Math.PI)) * 0.35 * amount));
    },
    /** A dead spider: it drops onto its belly, some legs splayed flat, some curled up under it, one or two gone. */
    wreck: (rng: Rng) => {
      joints.forEach(({ thigh, knee, side }, k) => {
        let net: number;
        if (rng.chance(0.5)) {
          thigh.rotation.x = -side * rng.range(0, 0.35);
          net = -side * rng.range(1.3, 1.55);
        } else {
          // Curled: the knee up, the shin folded in under the body.
          thigh.rotation.x = -side * rng.range(0.5, 0.9);
          net = side * rng.range(1.35, 1.65);
        }
        knee.rotation.x = net - thigh.rotation.x;
        if (rng.chance(0.15)) knee.visible = false;
        hips[k].rotation.y = rng.range(-0.4, 0.4);
      });
      body.rotation.x = rng.range(-0.12, 0.12);
      body.rotation.z = rng.range(-0.15, 0.15);
      return body;
    },
  };
}

// Talon: the spider walker, the Warhound and the Juggernaut.
registerModel('spider', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.7;
  root.add(body);
  body.add(box(1.0, 0.35, 0.8, primary, 0, 0, 0));
  body.add(box(0.5, 0.12, 0.6, secondary, -0.15, 0.235, 0));
  const turret = new THREE.Group();
  turret.position.set(0.25, 0.18, 0);
  turret.add(box(0.4, 0.22, 0.4, METAL, 0, 0.11, 0));
  const guns = barrelPivot('spider', turret);
  for (const side of [-1, 1]) guns.add(box(0.6, 0.07, 0.07, DARK, 0.25, 0, side * 0.1));
  body.add(turret);
  return setRig(root, { turret, ...spiderLegs(body, 3, 1.0, 0.35, 0.7, 0.11), ...mounted('spider', root, turret, [guns]) });
});

// Tempest's capacitor spider: the capacitor itself, a big banded can, walking on six spider legs out of its base.
// On its lid (the turret: the discharge goes all round, so it only turns to face) two insulated terminals with a
// charge glowing on each, and a prong between them the discharge leaves from.
registerModel('capacitorSpider', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.9;
  root.add(body);
  body.add(cylinder(0.72, 0.72, 1.2, 8, primary, 0, 0.45, 0)); // the can
  body.add(cylinder(0.8, 0.8, 0.22, 8, METAL, 0, -0.1, 0)); // its foot ring, where the legs come out
  for (const y of [0.25, 0.55, 0.85]) body.add(cylinder(0.74, 0.74, 0.08, 8, 0xd8e4ea, 0, y, 0)); // insulating bands
  body.add(box(0.12, 0.5, 0.46, secondary, 0.68, 0.4, 0)); // the rating plate
  for (const side of [-1, 1]) body.add(glowBox(0.08, 0.08, 0.08, 0x9fe0ff).translateX(0.76).translateY(0.72).translateZ(side * 0.16));
  const turret = new THREE.Group();
  turret.position.set(0, 1.05, 0);
  turret.add(cylinder(0.6, 0.66, 0.12, 8, METAL, 0, 0.06, 0)); // the lid
  for (const side of [-1, 1]) {
    turret.add(box(0.12, 0.5, 0.12, DARK, 0, 0.35, side * 0.32)); // a terminal
    for (const y of [0.22, 0.36, 0.5]) turret.add(box(0.3, 0.07, 0.3, 0xd8e4ea, 0, y, side * 0.32)); // its insulator discs
    turret.add(glowBox(0.22, 0.22, 0.22, 0x9fe0ff).translateY(0.68).translateZ(side * 0.32)); // its charge, where the discharge leaps from
  }
  body.add(turret);
  return setRig(root, { turret, ...spiderLegs(body, 3, 1.3, 0.55, 0.9, 0.15), ...mounted('capacitorSpider', root, turret) });
});

// Bastion's test super unit: a howitzer on a giant spider's back.
registerModel('siegeSpider', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 2.3;
  root.add(body);
  body.add(box(3.0, 0.9, 2.2, primary, 0, 0, 0));
  body.add(box(2.4, 0.3, 1.8, secondary, -0.2, 0.6, 0));
  body.add(box(0.7, 0.5, 1.2, METAL, 1.65, -0.1, 0)); // head
  for (const side of [-1, 1]) body.add(glowBox(0.12, 0.12, 0.12, 0xffd27a).translateX(2.0).translateZ(side * 0.35));
  const turret = new THREE.Group();
  turret.position.set(-0.3, 0.75, 0);
  turret.add(box(1.5, 0.8, 1.4, METAL, 0, 0.4, 0));
  turret.add(box(1.2, 0.2, 1.5, secondary, -0.1, 0.9, 0));
  const barrel = barrelPivot('siegeSpider', turret);
  barrel.add(box(3.4, 0.3, 0.3, DARK, 1.7, 0, 0));
  barrel.add(box(0.5, 0.42, 0.42, METAL, 3.3, 0, 0));
  body.add(turret);
  return setRig(root, { turret, ...spiderLegs(body, 4, 3.0, 0.9, 2.3, 0.3), ...mounted('siegeSpider', root, turret, [barrel]) });
});

// Talon's fast walker: one block of torso and cockpit with a glass band across the front, two
// swept fins on its back and cannons at its hips, on digitigrade legs.
registerModel('warhound', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 2.53;
  root.add(body);
  body.add(box(0.8, 0.35, 1.0, METAL, 0, 0, 0));
  const turret = new THREE.Group();
  turret.position.y = 0.2;
  turret.add(box(1.4, 0.85, 1.05, primary, 0.05, 0.42, 0));
  turret.add(box(0.08, 0.18, 0.8, GLASS, 0.76, 0.6, 0));
  turret.add(box(1.0, 0.12, 1.1, secondary, -0.14, 0.9, 0));
  for (const side of [-1, 1]) {
    const fin = box(0.8, 0.18, 0.06, secondary, -0.45, 1.05, side * 0.3);
    fin.rotation.z = 0.55;
    turret.add(fin);
    turret.add(box(0.45, 0.35, 0.3, secondary, 0.15, -0.1, side * 0.72)); // hip gun housings
    turret.add(box(1.3, 0.16, 0.16, DARK, 0.85, -0.1, side * 0.72));
  }
  body.add(turret);
  const legs = talonLegs(body, 1, 0.45);
  return setRig(root, { turret, ...digiWalker(legs, body, 1.2, 0.4), ...mounted('warhound', root, turret) });
});

// Talon's super: the Titan family's big hull and glass on heavier digitigrade legs, with missile
// pods on its shoulders that rise a little past the roof.
registerModel('juggernaut', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 3.63;
  root.add(body);
  const sized = sizeBody('juggernaut', body);
  body.add(box(1.4, 0.65, 1.7, METAL, 0, 0.05, 0)); // pelvis, up into the torso
  const turret = new THREE.Group();
  turret.position.y = 0.35;
  turret.add(box(2.2, 1.3, 2.0, primary, 0, 0.65, 0));
  turret.add(box(0.35, 0.35, 1.2, GLASS, 1.0, 0.95, 0));
  turret.add(box(1.8, 0.3, 2.1, secondary, -0.2, 1.45, 0));
  for (const side of [-1, 1]) {
    turret.add(box(1.7, 1.05, 0.9, secondary, -0.13, 1.3, side * 1.42)); // missile pod
    turret.add(box(0.05, 0.8, 0.68, DARK, 0.73, 1.3, side * 1.42)); // its launch tubes
    turret.add(box(0.6, 0.55, 0.5, primary, 0.15, 0.5, side * 1.3)); // arm
  }
  body.add(turret);
  const legs = talonLegs(body, 1.45, 0.75);
  return setRig(root, { turret, ...digiWalker(legs, body, 1.8 * sized.k, 0.3), ...mountedSized('juggernaut', turret, sized.k) });
});

/** Hovers bob gently on their air cushion; boats rock on the water. */
function bob(part: THREE.Object3D, height: number, roll: number) {
  let phase = Math.random() * 6;
  const y = part.position.y;
  return (s: AnimState) => {
    phase += s.dt * 2.2;
    part.position.y = y + Math.sin(phase) * height;
    part.rotation.x = Math.sin(phase * 0.7) * roll;
  };
}

// Tidewater: the skimmer, missile boat, amphibious transport and Hover Fortress.
registerModel('skimmer', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const hull = new THREE.Group();
  root.add(hull);
  hull.add(box(2.0, 0.25, 1.3, DARK, 0, 0.2, 0)); // skirt
  hull.add(box(1.8, 0.35, 1.1, primary, 0, 0.45, 0));
  hull.add(box(0.4, 0.2, 1.16, secondary, 0.75, 0.38, 0)); // nose
  for (const side of [-1, 1]) hull.add(box(0.5, 0.12, 0.3, METAL, -0.75, 0.68, side * 0.35)); // lift fans
  const turret = new THREE.Group();
  turret.position.set(0.05, 0.62, 0);
  turret.add(box(0.7, 0.28, 0.6, secondary, 0, 0.14, 0));
  const gun = barrelPivot('skimmer', turret);
  gun.add(box(0.9, 0.1, 0.1, DARK, 0.4, 0, 0));
  hull.add(turret);
  return setRig(root, { turret, ...mounted('skimmer', root, turret, [gun]), animate: bob(hull, 0.04, 0) });
});

registerModel('missileBoat', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const hull = new THREE.Group();
  root.add(hull);
  hull.add(box(2.4, 0.4, 1.0, primary, 0, 0.1, 0));
  hull.add(box(0.5, 0.3, 0.7, primary, 1.3, 0.05, 0)); // bow
  hull.add(box(0.7, 0.5, 0.7, secondary, -0.5, 0.55, 0)); // wheelhouse
  hull.add(box(0.06, 0.2, 0.5, GLASS, -0.13, 0.65, 0));
  const turret = new THREE.Group();
  turret.position.set(0.55, 0.3, 0);
  turret.add(box(0.6, 0.3, 0.6, secondary, 0, 0.15, 0));
  const rack = barrelPivot('missileBoat', turret);
  rack.add(box(0.7, 0.35, 0.55, METAL));
  rack.add(box(0.05, 0.28, 0.45, DARK, 0.35, 0, 0));
  hull.add(turret);
  return setRig(root, { turret, ...mounted('missileBoat', root, turret, [rack]), animate: bob(hull, 0.05, 0.05) });
});

registerModel('amphib', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...wheels([-0.7, 0, 0.7], 0.55, 0.45));
  root.add(box(2.2, 0.7, 1.15, primary, 0, 0.75, 0));
  root.add(box(0.5, 0.4, 1.0, secondary, 1.2, 0.65, 0)); // boat prow
  root.add(box(0.06, 0.5, 0.7, DARK, -1.13, 0.75, 0)); // rear door
  const turret = new THREE.Group();
  turret.position.set(0.2, 1.1, 0);
  turret.add(box(0.4, 0.2, 0.4, secondary, 0, 0.1, 0));
  const gun = barrelPivot('amphib', turret);
  gun.add(box(0.6, 0.07, 0.07, DARK, 0.25, 0, 0));
  root.add(turret);
  return setRig(root, { turret, ...mounted('amphib', root, turret, [gun]) });
});

registerModel('hoverFortress', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const hull = new THREE.Group();
  root.add(hull);
  hull.add(box(3.6, 0.4, 2.6, DARK, 0, 0.25, 0)); // skirt
  hull.add(box(3.4, 0.6, 2.4, primary, 0, 0.7, 0)); // deck
  hull.add(box(0.9, 0.9, 1.2, secondary, -0.9, 1.45, 0)); // bridge
  hull.add(box(0.06, 0.25, 0.9, GLASS, -0.42, 1.65, 0));
  for (const side of [-1, 1]) for (const x of [-1.35, 1.35]) hull.add(box(0.6, 0.15, 0.6, METAL, x, 1.05, side * 0.75)); // lift fans
  const turret = new THREE.Group();
  turret.position.set(0.6, 1.0, 0);
  turret.add(box(1.1, 0.4, 1.3, secondary, 0, 0.2, 0));
  const batteries = barrelPivot('hoverFortress', turret);
  for (const side of [-1, 1]) {
    batteries.add(box(0.9, 0.45, 0.45, METAL, 0.15, 0, side * 0.4));
    batteries.add(box(0.05, 0.36, 0.36, DARK, 0.6, 0, side * 0.4));
  }
  hull.add(turret);
  return setRig(root, { turret, ...mounted('hoverFortress', root, turret, [batteries]), animate: bob(hull, 0.05, 0) });
});

/** The Dreadnought: a long grey-hulled battleship in the side's colours, twin-gun turrets fore and aft, and a funnel. */
registerModel('dreadnought', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const hull = new THREE.Group();
  root.add(hull);
  hull.add(box(4.2, 0.55, 1.5, primary, -0.2, 0.15, 0)); // hull
  hull.add(box(0.8, 0.45, 1.0, primary, 2.2, 0.15, 0)); // bow
  hull.add(box(0.45, 0.35, 0.5, primary, 2.75, 0.15, 0)); // stem
  hull.add(box(4.6, 0.06, 1.56, DARK, 0.1, -0.1, 0)); // waterline
  hull.add(box(3.6, 0.05, 1.3, METAL, 0, 0.45, 0)); // deck
  hull.add(box(1.2, 0.6, 0.9, secondary, -0.35, 0.75, 0)); // superstructure
  hull.add(box(0.6, 0.45, 0.65, secondary, -0.15, 1.25, 0)); // bridge
  hull.add(box(0.06, 0.18, 0.55, GLASS, 0.16, 1.3, 0));
  hull.add(box(0.08, 0.9, 0.08, METAL, -0.35, 1.85, 0)); // mast
  hull.add(box(0.06, 0.06, 0.6, METAL, -0.35, 2.05, 0));
  hull.add(cylinder(0.22, 0.26, 0.7, 8, DARK, -0.95, 1.05, 0)); // funnel
  const gun = (x: number) => {
    const t = new THREE.Group();
    t.position.set(x, 0.5, 0);
    t.add(box(0.75, 0.36, 0.7, secondary, 0, 0.14, 0));
    const barrels = barrelPivot('dreadnought', t);
    for (const side of [-1, 1]) barrels.add(box(1.0, 0.09, 0.09, DARK, 0.45, 0, side * 0.16));
    hull.add(t);
    return [t, barrels] as const;
  };
  const [turret, fore] = gun(1.15);
  const [aft, aftBarrels] = gun(-1.75);
  const rock = bob(hull, 0.04, 0.03);
  return setRig(root, {
    turret,
    ...mounted('dreadnought', root, turret, [fore, aftBarrels]),
    animate(s) {
      rock(s);
      aft.rotation.y = turret.rotation.y;
    },
  });
});

// Firestorm: the scorch buggy, Cinder Walker and Inferno Walker, all with fuel tanks to feed the flames.
const FUEL = 0xb0451c;
const FLAME_TIP = 0xff8a2a;

registerModel('scorchBuggy', (faction) => {
  const { primary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...wheels([-0.45, 0.45], 0.4, 0.36));
  root.add(box(1.3, 0.24, 0.62, primary, 0, 0.44, 0));
  root.add(cylinder(0.22, 0.22, 0.45, 8, FUEL, -0.4, 0.78, 0));
  const turret = new THREE.Group();
  turret.position.set(0.25, 0.56, 0);
  turret.add(box(0.3, 0.2, 0.3, DARK, 0, 0.1, 0));
  const nozzle = barrelPivot('scorchBuggy', turret);
  nozzle.add(box(0.6, 0.09, 0.09, METAL, 0.25, 0, 0));
  nozzle.add(box(0.1, 0.14, 0.14, FLAME_TIP, 0.58, 0, 0));
  root.add(turret);
  return setRig(root, { turret, ...mounted('scorchBuggy', root, turret, [nozzle]) });
});

registerModel('cinderWalker', (faction) => {
  const { primary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 1.5;
  root.add(body);
  const turret = new THREE.Group();
  turret.add(box(1.1, 0.6, 1.0, primary, 0, 0.2, 0));
  turret.add(box(0.3, 0.18, 0.6, GLASS, 0.5, 0.35, 0));
  for (const side of [-1, 1]) {
    turret.add(cylinder(0.2, 0.2, 0.7, 8, FUEL, -0.6, 0.35, side * 0.25)); // fuel tanks on its back
    turret.add(box(0.9, 0.14, 0.14, DARK, 0.8, 0.05, side * 0.45)); // flame lances
    turret.add(box(0.12, 0.2, 0.2, FLAME_TIP, 1.25, 0.05, side * 0.45));
  }
  body.add(turret);
  const legs = [-1, 1].map((side) => {
    const leg = makeLeg(0.75, 0.78, 0.22, METAL, DARK);
    leg.hip.position.set(0, -0.1, side * 0.3);
    body.add(leg.hip);
    return leg;
  });
  return setRig(root, { turret, ...walker(legs, body, 0.9, 0.45), ...mounted('cinderWalker', root, turret) });
});

registerModel('inferno', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 2.65;
  root.add(body);
  body.add(box(2.6, 0.7, 1.6, primary, 0, 0, 0));
  body.add(box(2.0, 0.2, 1.66, secondary, -0.2, 0.45, 0));
  for (const side of [-1, 1]) body.add(cylinder(0.3, 0.3, 0.8, 8, FUEL, -0.9, 0.95, side * 0.45));
  const turret = new THREE.Group();
  turret.position.set(0.8, 0.55, 0);
  turret.add(box(0.9, 0.5, 1.0, secondary, 0, 0.25, 0));
  turret.add(box(0.2, 0.2, 0.7, GLASS, 0.5, 0.35, 0));
  for (const side of [-1, 1]) {
    turret.add(box(1.2, 0.2, 0.2, DARK, 0.9, 0.12, side * 0.35)); // projectors
    turret.add(box(0.14, 0.28, 0.28, FLAME_TIP, 1.5, 0.12, side * 0.35));
  }
  body.add(turret);
  // Four legs, stepping in diagonal pairs: front left with back right.
  const legs = [
    [0.9, -0.75],
    [0.9, 0.75],
    [-0.9, 0.75],
    [-0.9, -0.75],
  ].map(([x, z]) => {
    const leg = makeLeg(1.15, 1.2, 0.34, METAL, DARK);
    leg.hip.position.set(x, -0.3, z);
    body.add(leg.hip);
    return leg;
  });
  return setRig(root, { turret, ...walker(legs, body, 1.4, 0.3), ...mounted('inferno', root, turret) });
});

registerModel('trooper', (faction) => infantry(faction, 'rifle'));
registerModel('atTrooper', (faction) => infantry(faction, 'launcher'));
registerModel('mortar', (faction) => infantry(faction, 'mortar'));
registerModel('flameTrooper', (faction) => infantry(faction, 'flamer'));
registerModel('cryoTrooper', (faction) => infantry(faction, 'cryo'));
registerModel('gunner', (faction) => infantry(faction, 'hmg'));
registerModel('boarder', (faction) => infantry(faction, 'cutlass'));
registerModel('arcTrooper', (faction) => infantry(faction, 'arc'));
registerModel('powerSuit', (faction) => infantry(faction, 'suit'));
registerModel('breacher', (faction) => infantry(faction, 'shotgun'));
registerModel('droneOperator', (faction) => infantry(faction, 'operator'));
registerModel('mantisTrooper', (faction) => infantry(faction, 'mantis'));
registerModel('shoulderTrooper', (faction) => infantry(faction, 'shoulder'));
registerModel('spotter', (faction) => infantry(faction, 'spotter'));
registerModel('engineer', (faction) => infantry(faction, 'wrench'));
// The Ironclad's deckhands, and two other looks for them to pick from.
registerModel('deckhand', (faction) => infantry(faction, 'deckhand'));
registerModel('deckhand~b', (faction) => infantry(faction, 'deckhandB'));
registerModel('deckhand~c', (faction) => infantry(faction, 'deckhandC'));
// Townsfolk (see game/towns.ts): three sets of everyday clothes, and the militia.
registerModel('civilian:0', (faction) => infantry(faction, 'civilian0'));
registerModel('civilian:1', (faction) => infantry(faction, 'civilian1'));
registerModel('civilian:2', (faction) => infantry(faction, 'civilian2'));
registerModel('militia', (faction) => infantry(faction, 'militia'));

// Shared dark material for burnt-out hulks.
export const CHARRED = flatMaterial(0x2a2623);

/** Pale glassy blue: Aegis's emitters, Rime's ice. */
const ICE = 0xcfefff;
const EMITTER = 0x9fe3ff;

// Aegis: a truck with a dome emitter on its bed and a pintle gun on the cab.
registerModel('domeTruck', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...wheels([-0.6, 0.6], 0.46, 0.44));
  root.add(box(1.9, 0.25, 0.86, METAL, 0, 0.5, 0));
  root.add(box(0.6, 0.55, 0.84, primary, 0.62, 0.88, 0)); // cab
  root.add(box(0.06, 0.25, 0.6, GLASS, 0.93, 0.98, 0));
  root.add(cylinder(0.32, 0.42, 0.3, 8, secondary, -0.4, 0.75, 0)); // emitter base
  root.add(cylinder(0.12, 0.12, 0.4, 6, METAL, -0.4, 1.05, 0));
  const orb = glowBox(0.32, 0.32, 0.32, EMITTER);
  orb.position.set(-0.4, 1.32, 0);
  root.add(orb);
  const turret = new THREE.Group();
  turret.position.set(0.55, 1.15, 0);
  turret.add(cylinder(0.2, 0.24, 0.1, 8, METAL, 0, 0.04, 0)); // ring mount on the cab roof
  turret.add(box(0.1, 0.18, 0.1, DARK, 0, 0.17, 0));
  const gun = barrelPivot('domeTruck', turret);
  gun.add(box(0.3, 0.15, 0.17, DARK, 0.03, 0.01, 0)); // receiver
  gun.add(box(0.04, 0.2, 0.32, secondary, 0.21, 0.06, 0)); // gun shield
  gun.add(box(0.58, 0.07, 0.07, DARK, 0.26, 0, 0));
  root.add(turret);
  return setRig(root, { turret, ...mounted('domeTruck', root, turret, [gun]) });
});

// Aegis: a two-legged walker with one long lance down its right side.
registerModel('lanceWalker', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 1.75;
  root.add(body);
  const turret = new THREE.Group();
  turret.add(box(1.0, 0.6, 0.8, primary, 0, 0.15, 0));
  turret.add(box(0.3, 0.22, 0.5, GLASS, 0.45, 0.3, 0));
  turret.add(box(0.6, 0.14, 0.86, secondary, -0.1, 0.5, 0));
  turret.add(box(0.3, 0.25, 0.2, METAL, 0, 0.05, -0.45)); // shoulder
  turret.add(box(1.6, 0.14, 0.14, DARK, 0.7, 0, -0.5)); // the lance
  turret.add(box(0.4, 0.24, 0.24, secondary, 0.32, 0, -0.5)); // its coil
  const tip = glowBox(0.12, 0.1, 0.1, EMITTER);
  tip.position.set(1.3, 0, -0.5);
  turret.add(tip);
  body.add(turret);
  const legs = [-1, 1].map((side) => {
    const leg = makeLeg(0.85, 0.9, 0.18, METAL, DARK);
    leg.hip.position.set(-0.05, -0.05, side * 0.3);
    body.add(leg.hip);
    return leg;
  });
  return setRig(root, { turret, ...walker(legs, body, 0.95, 0.5), ...mounted('lanceWalker', root, turret) });
});

// Aegis's super: an eight-sided torso under a shallow cap with the shield emitter glowing in its
// middle, and short, thick lances with glowing tips on its arms.
registerModel('citadel', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 2.8;
  root.add(body);
  const sized = sizeBody('citadel', body);
  body.add(box(1.3, 0.57, 1.6, METAL, 0, 0.035, 0)); // pelvis, up into the torso
  const turret = new THREE.Group();
  turret.position.y = 0.3;
  turret.add(cylinder(1.05, 1.1, 1.25, 8, primary, 0, 0.62, 0));
  turret.add(cylinder(0.75, 1.05, 0.3, 8, secondary, 0, 1.4, 0)); // cap
  const orb = glowBox(0.4, 0.35, 0.4, EMITTER);
  orb.position.set(0, 1.7, 0);
  turret.add(orb);
  turret.add(box(0.1, 0.25, 0.8, GLASS, 1.04, 0.85, 0));
  for (const side of [-1, 1]) {
    turret.add(box(0.65, 0.6, 0.5, secondary, 0.2, 0.6, side * 1.25)); // arms
    turret.add(box(1.0, 0.28, 0.28, DARK, 0.95, 0.6, side * 1.25)); // lances
    const tip = glowBox(0.18, 0.3, 0.3, EMITTER);
    tip.position.set(1.5, 0.6, side * 1.25);
    turret.add(tip);
  }
  body.add(turret);
  const legs = [-1, 1].map((side) => {
    const leg = makeLeg(1.4, 1.4, 0.45, METAL, DARK);
    leg.hip.position.set(0, -0.1, side * 0.65);
    body.add(leg.hip);
    return leg;
  });
  return setRig(root, { turret, ...walker(legs, body, 1.6 * sized.k, 0.3), ...mountedSized('citadel', turret, sized.k) });
});

// Myriad: centipede war machines, a head and a line of segments (see game/segments.ts). Each piece stands high on
// its legs: a deep armoured body under an overlapping back plate with a raised hump, ridged flanks and spines; the
// head has mandibles, antennae and a cannon, and each segment a ribbed neck reaching forward into the piece ahead,
// so the line reads as one creature, and guns of its own on the hump.
function myriadPiece(faction: number, size: number, head: boolean, extra?: (body: THREE.Group, primary: number, secondary: number) => void, spines = true, face = head) {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  const k = size;
  body.position.y = 0.62 * k;
  root.add(body);
  body.add(box(0.95 * k, 0.5 * k, 0.9 * k, CHITIN, 0, 0, 0));
  body.add(box(0.85 * k, 0.16 * k, 1.15 * k, primary, 0, 0.3 * k, 0)); // the plate
  body.add(box(0.55 * k, 0.16 * k, 0.6 * k, primary, 0.02 * k, 0.45 * k, 0)); // the hump on it
  body.add(box(0.3 * k, 0.1 * k, 0.95 * k, primary, -0.55 * k, 0.32 * k, 0)); // the plate's trailing edge, over the gap behind
  body.add(box(0.1 * k, 0.2 * k, 1.17 * k, secondary, -0.35 * k, 0.3 * k, 0)); // its seam
  for (const side of [-1, 1]) body.add(box(0.7 * k, 0.18 * k, 0.06 * k, secondary, 0, 0.04 * k, side * 0.47 * k)); // ridged flanks
  if (spines) for (const x of [-0.12, 0.16]) body.add(cylinder(0, 0.06 * k, 0.2 * k, 5, DARK, x * k, 0.62 * k, 0)); // spines
  if (face) {
    body.add(box(0.2 * k, 0.5 * k, 0.8 * k, secondary, 0.46 * k, 0.05 * k, 0)); // face plate
    for (const side of [-1, 1]) {
      body.add(box(0.5 * k, 0.12 * k, 0.1 * k, METAL, 0.65 * k, -0.15 * k, side * 0.3 * k)); // mandibles
      body.add(box(0.2 * k, 0.1 * k, 0.08 * k, METAL, 0.88 * k, -0.15 * k, side * 0.2 * k));
      body.add(box(0.08 * k, 0.1 * k, 0.1 * k, 0xffc040, 0.58 * k, 0.2 * k, side * 0.24 * k)); // eyes
      const feeler = box(0.55 * k, 0.03 * k, 0.03 * k, DARK, 0.6 * k, 0.4 * k, side * 0.22 * k); // antennae
      feeler.rotation.set(0, -side * 0.45, 0.35);
      body.add(feeler);
    }
  }
  // The neck, reaching into the piece ahead from a hinge at the front of this one, turned toward it as the body bends.
  const neck = new THREE.Group();
  if (!head) {
    neck.position.set(0.42 * k, 0.05 * k, 0);
    neck.add(box(0.5 * k, 0.3 * k, 0.42 * k, CHITIN, 0.205 * k, 0, 0));
    for (const x of [0.13, 0.3]) neck.add(box(0.06 * k, 0.34 * k, 0.48 * k, DARK, x * k, 0, 0)); // its ribs
    body.add(neck);
  }
  extra?.(body, primary, secondary);
  return { root, body, neck: head ? undefined : neck };
}

registerModel('myriadHead', (faction) => {
  const { root, body } = myriadPiece(faction, 1.35, true, (b, primary) => {
    b.add(box(0.62, 0.2, 0.5, primary, 0.1, 0.75, 0)); // a crest
    b.add(box(0.6, 0.1, 0.1, DARK, 0.75, 0.12, 0)); // the head cannon
  });
  return setRig(root, { ...spiderLegs(body, 1, 0.7, 0.65, 0.85, 0.1), ...mounted('myriadHead', root, null) });
});
// A segment's machine gun turns on the same eight-sided base ring as the mortar segment's tube.
registerModel('myriadSegment', (faction) => {
  let turret = new THREE.Group();
  let gun = new THREE.Group();
  const { root, body, neck } = myriadPiece(
    faction,
    1,
    false,
    (b, primary) => {
      b.add(cylinder(0.2, 0.24, 0.2, 8, METAL, 0, 0.62, 0)); // the base ring
      turret = new THREE.Group();
      turret.position.set(0, 0.72, 0);
      turret.add(box(0.3, 0.14, 0.22, primary, 0, 0.07, 0)); // the gun's housing
      gun = barrelPivot('myriadSegment', turret);
      gun.add(box(0.42, 0.06, 0.06, DARK, 0.21, 0, 0)); // the barrel
      gun.add(box(0.08, 0.1, 0.1, DARK, 0.07, 0, 0)); // its breech
      b.add(turret);
    },
    false,
  );
  return setRig(root, { turret, ...spiderLegs(body, 2, 0.55, 0.45, 0.62, 0.07), neck, ...mounted('myriadSegment', root, turret, [gun]) });
});
registerModel('myriadMortar', (faction) => {
  const { root, body, neck } = myriadPiece(
    faction,
    1.05,
    false,
    (b) => {
      b.add(cylinder(0.2, 0.24, 0.2, 8, METAL, 0, 0.62, 0)); // the mortar's base ring
      const tube = box(0.4, 0.15, 0.15, DARK, 0.08, 0.78, 0); // its short tube, pitched up
      tube.rotation.z = 0.55;
      b.add(tube);
    },
    false,
  );
  return setRig(root, { ...spiderLegs(body, 2, 0.55, 0.48, 0.65, 0.07), neck, ...mounted('myriadMortar', root, null) });
});
// The Worm King's head is no insect's: a blunt armoured drum of a face round a gaping maw ringed with teeth, the
// cannon deep in it, rows of small eyes either side, and a heavy crown swept back into horns.
registerModel('wormKingHead', (faction) => {
  const { root, body } = myriadPiece(
    faction,
    2.3,
    true,
    (b, primary, secondary) => {
      b.add(box(1.2, 0.3, 1.4, primary, -0.1, 1.25, 0)); // a heavy crown plate
      b.add(box(0.2, 0.32, 1.42, secondary, 0.3, 1.25, 0));
      for (const side of [-1, 1]) {
        const horn = box(1.1, 0.22, 0.22, secondary, -0.75, 1.5, side * 0.55); // horns, swept back and up
        horn.rotation.z = -0.45;
        b.add(horn);
      }
      const drum = cylinder(0.95, 1.05, 0.5, 8, primary, 1.25, 0.15, 0); // the face: an eight-sided drum
      drum.rotation.z = Math.PI / 2;
      b.add(drum);
      const maw = cylinder(0.55, 0.55, 0.12, 8, DARK, 1.5, 0.15, 0); // the maw
      maw.rotation.z = Math.PI / 2;
      b.add(maw);
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
        b.add(box(0.18, 0.12, 0.12, 0xe8e0c8, 1.55, 0.15 + Math.sin(a) * 0.62, Math.cos(a) * 0.62)); // teeth
      }
      for (const side of [-1, 1]) for (const [y, z] of [[0.55, 0.62], [0.75, 0.42], [0.9, 0.2]] as const) b.add(box(0.1, 0.1, 0.1, 0xffc040, 1.12, y, side * z)); // eyes
      b.add(box(0.9, 0.2, 0.2, DARK, 1.25, 0.1, 0)); // the maw cannon
    },
    true,
    false,
  );
  return setRig(root, { ...spiderLegs(body, 2, 1.6, 1.1, 1.45, 0.16), ...mounted('wormKingHead', root, null) });
});
// Each Worm King segment carries a twin cannon turret on its hump, turning to fire across its flank as the King circles.
registerModel('wormSegment', (faction) => {
  let turret = new THREE.Group();
  let gun = new THREE.Group();
  const { root, body, neck } = myriadPiece(faction, 2.0, false, (b, primary, secondary) => {
    turret = new THREE.Group();
    turret.position.set(0, 1.06, 0);
    turret.add(cylinder(0.42, 0.48, 0.16, 8, METAL, 0, 0.08, 0)); // its ring
    turret.add(box(0.8, 0.32, 0.7, primary, 0, 0.32, 0));
    turret.add(box(0.3, 0.1, 0.72, secondary, -0.2, 0.5, 0));
    gun = barrelPivot('wormSegment', turret);
    gun.add(box(0.25, 0.26, 0.5, DARK, 0.05, 0, 0)); // mantlet
    for (const z of [-0.15, 0.15]) gun.add(box(0.95, 0.12, 0.12, DARK, 0.475, 0, z)); // twin barrels
    b.add(turret);
  });
  return setRig(root, { turret, ...spiderLegs(body, 2, 1.0, 0.95, 1.25, 0.14), neck, ...mounted('wormSegment', root, turret, [gun]) });
});

// Myriad's Carapace: a trilobite. A broad, flat shield of a head with a raised middle ridge, eyes on top and swept-back
// cheek spines, and a short body of plates that narrow toward the tail. Each plate is a raised ridge down the middle
// between ribbed side lobes ending in a little backward spike, and reaches forward under the plate ahead, so the body
// reads as one shell.
function carapacePlate(body: THREE.Group, primary: number, secondary: number, width: number, length: number, h: number) {
  body.add(box(length, h, width * 0.8, CHITIN, 0, 0, 0));
  body.add(box(length * 1.15, h * 0.5, width, primary, 0.05 * length, h * 0.55, 0)); // the plate, out over the legs
  body.add(box(length * 1.2, h * 0.6, width * 0.32, secondary, 0.05 * length, h * 0.75, 0)); // the middle ridge
  for (const side of [-1, 1]) {
    body.add(box(0.06 * length, h * 0.52, width * 0.3, DARK, -0.15 * length, h * 0.6, side * width * 0.32)); // a rib across the side lobe
    body.add(box(length * 0.5, h * 0.3, 0.1 * width, primary, -0.45 * length, h * 0.55, side * width * 0.47)); // the side spike, swept back
  }
  // Reaching forward under the plate ahead, from a hinge at this one's front, turned toward it as the body bends.
  const neck = new THREE.Group();
  neck.position.set(0.4 * length, h * 0.35, 0);
  neck.add(box(length * 0.55, h * 0.45, width * 0.6, CHITIN, 0.25 * length, 0, 0));
  body.add(neck);
  return neck;
}
registerModel('carapaceHead', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.65;
  root.add(body);
  body.add(box(1.3, 0.5, 2.0, CHITIN, 0, 0, 0));
  body.add(box(1.4, 0.2, 2.6, primary, 0, 0.3, 0)); // the shield
  body.add(box(0.5, 0.3, 2.2, primary, 0.8, 0.2, 0)); // its rounded front
  body.add(box(0.3, 0.26, 1.5, primary, 1.15, 0.1, 0));
  body.add(box(0.36, 0.12, 1.54, secondary, 1.24, 0, 0)); // the jaw edge it rams with
  body.add(box(1.1, 0.36, 0.8, secondary, 0.25, 0.52, 0)); // the raised middle
  for (const side of [-1, 1]) {
    body.add(box(0.2, 0.18, 0.2, 0xffc040, 0.3, 0.66, side * 0.45)); // eyes
    body.add(box(1.2, 0.12, 0.14, primary, -0.8, 0.3, side * 1.25)); // cheek spines, swept back
  }
  return setRig(root, { ...spiderLegs(body, 2, 0.8, 0.9, 0.65, 0.1), ...mounted('carapaceHead', root, null) });
});
for (const [id, width, length, h, legs] of [
  ['carapaceSegment', 2.0, 0.95, 0.42, 0.6],
  ['carapaceMid', 1.55, 0.85, 0.38, 0.55],
  ['carapaceTail', 1.05, 0.75, 0.34, 0.48],
] as const) {
  registerModel(id, (faction) => {
    const { primary, secondary } = factionColors(faction);
    const root = new THREE.Group();
    const body = new THREE.Group();
    body.position.y = legs;
    root.add(body);
    const neck = carapacePlate(body, primary, secondary, width, length, h);
    if (id === 'carapaceTail') body.add(box(0.7, 0.08, 0.1, DARK, -0.6, h * 0.6, 0)); // the tail spine
    return setRig(root, { neck, ...spiderLegs(body, 1, length * 0.7, width * 0.35, legs, 0.07), ...mounted(id, root, null) });
  });
}

// Myriad's Skitter Tank: a small tank turret on a low armoured body carried on six jointed legs.
registerModel('skitterTank', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.65;
  root.add(body);
  body.add(box(1.28, 0.34, 0.98, CHITIN, 0, 0, 0));
  body.add(box(1.35, 0.12, 1.09, primary, 0, 0.22, 0)); // the deck plate
  body.add(box(0.22, 0.22, 0.75, secondary, 0.71, -0.02, 0)); // the prow
  for (const side of [-1, 1]) body.add(box(0.9, 0.09, 0.06, secondary, -0.08, 0.04, side * 0.51)); // flank seams
  const turret = new THREE.Group();
  turret.position.set(-0.075, 0.265, 0);
  turret.add(box(0.68, 0.27, 0.6, primary, 0, 0.135, 0));
  turret.add(box(0.38, 0.08, 0.45, secondary, -0.11, 0.31, 0));
  const gun = barrelPivot('skitterTank', turret);
  gun.add(box(0.75, 0.09, 0.09, DARK, 0.375, 0, 0));
  body.add(turret);
  return setRig(root, { turret, ...spiderLegs(body, 3, 1.05, 0.42, 0.65, 0.1), ...mounted('skitterTank', root, turret, [gun]) });
});

// Tempest: an arc tank with coils round its projector, the hose truck, and the Thunderhead.
registerModel('arcTank', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...tracks(2.3, 0.4, 0.45, 0.6));
  root.add(box(2.1, 0.45, 1.1, primary, 0, 0.6, 0));
  root.add(box(0.5, 0.25, 1.16, secondary, 0.85, 0.5, 0));
  const turret = new THREE.Group();
  turret.position.set(-0.1, 0.83, 0);
  turret.add(box(0.9, 0.4, 0.85, primary, 0, 0.2, 0));
  turret.add(box(0.3, 0.5, 0.3, 0x9fe0ff, -0.25, 0.35, 0)); // the capacitor
  const gun = barrelPivot('arcTank', turret);
  gun.add(box(0.7, 0.12, 0.12, DARK, 0.35, 0, 0));
  for (const x of [0.15, 0.35, 0.55]) gun.add(box(0.06, 0.26, 0.26, 0xc8a040, x, 0, 0)); // coils
  root.add(turret);
  return setRig(root, { turret, ...mounted('arcTank', root, turret, [gun]) });
});
registerModel('hoseTruck', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...wheels([-0.75, 0.15, 0.85], 0.48, 0.46));
  root.add(box(2.3, 0.25, 1.0, METAL, 0, 0.52, 0));
  root.add(box(0.6, 0.6, 0.98, primary, 0.85, 0.95, 0)); // cab
  root.add(box(0.06, 0.25, 0.7, GLASS, 1.16, 1.05, 0));
  const tank = cylinder(0.42, 0.42, 1.3, 10, 0x6a8aa8, -0.35, 1.06, 0); // the water tank
  tank.rotation.z = Math.PI / 2;
  root.add(tank);
  // The coilgun turns on the cab roof, its barrel out over the bonnet; the water cannon is a monitor on top of the tank.
  const turret = new THREE.Group();
  turret.position.set(0.85, 1.25, 0);
  turret.add(box(0.5, 0.22, 0.5, secondary, 0, 0.11, 0));
  const gun = barrelPivot('hoseTruck', turret);
  gun.add(box(0.9, 0.1, 0.1, DARK, 0.45, 0, 0));
  for (const x of [0.25, 0.45, 0.65]) gun.add(box(0.06, 0.2, 0.2, 0xc8a040, x, 0, 0)); // coils
  root.add(turret);
  const hose = ownMount(root, 'hoseTruck#hose', (t) => {
    t.add(cylinder(0.16, 0.2, 0.14, 8, METAL, 0, 0.07, 0)); // the monitor's base
    t.add(box(0.2, 0.18, 0.18, 0x3a5a7a, 0.05, 0.2, 0));
    t.add(box(0.55, 0.1, 0.1, 0x3a5a7a, 0.3, 0.22, 0)); // the nozzle
  });
  return setRig(root, { turret, ...mounted('hoseTruck', root, turret, [gun]), mounts: [hose] });
});
registerModel('thunderhead', (faction) => {
  // A heavy storm bomber: a broad-winged hull on four ducted fans, a tesla coil on its back and
  // spray booms under the wings that rain on the ground below.
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(box(3.2, 0.6, 0.9, primary, 0, 0.6, 0)); // hull
  root.add(box(0.6, 0.45, 0.7, secondary, 1.85, 0.6, 0)); // nose
  root.add(box(0.5, 0.2, 0.5, GLASS, 1.3, 0.98, 0)); // canopy
  root.add(box(1.4, 0.12, 4.6, primary, -0.1, 0.6, 0)); // wings
  for (const z of [-1.7, -0.95, 0.95, 1.7]) root.add(box(0.7, 0.35, 0.6, DARK, -0.1, 0.8, z)); // ducted fans
  root.add(box(0.6, 0.7, 0.08, secondary, -1.4, 1.2, 0)); // tail fin
  root.add(box(0.5, 0.08, 1.6, secondary, -1.45, 0.75, 0)); // tailplane
  root.add(cylinder(0.12, 0.18, 0.6, 8, METAL, 0.2, 1.15, 0)); // tesla coil
  root.add(cylinder(0.3, 0.3, 0.08, 12, 0xc8a040, 0.2, 1.3, 0));
  root.add(box(0.22, 0.22, 0.22, 0x9fe0ff, 0.2, 1.5, 0));
  for (const x of [-0.5, 0.3]) root.add(box(0.1, 0.1, 3.6, METAL, x, 0.49, 0)); // spray booms
  const turret = new THREE.Group();
  turret.position.set(0.8, 0.3, 0);
  turret.add(box(0.5, 0.3, 0.5, DARK, 0, -0.15, 0));
  turret.add(box(0.4, 0.08, 0.08, 0x9fe0ff, 0.35, -0.15, 0)); // the lightning rod
  root.add(turret);
  return setRig(root, { turret, ...mounted('thunderhead', root, turret), bank: 0.8, flies: true });
});

// Salvo: a truck with twin missile rails, the Starfall, and the missiles themselves (flying, nose along +x).
/** A Salvo missile lying along +x from 0: white body, red nose, fins in the side's colour (`length` long, `r` thick). */
function missileBody(g: THREE.Group, primary: number, length: number, r: number, x = 0, y = 0, z = 0) {
  g.add(box(length - r, r * 2, r * 2, 0xe8e0d0, x + (length - r) / 2, y, z)); // body
  g.add(box(r * 1.2, r * 2.1, r * 2.1, 0xc03020, x + length - r * 0.6, y, z)); // nose
  g.add(box(r * 2, r * 4.4, r * 0.4, primary, x + r * 1.2, y, z)); // fins
  g.add(box(r * 2, r * 0.4, r * 4, primary, x + r * 1.3, y, z));
}
// A heavy six-wheeled truck with an armoured cab and a box of three missile rails that it raises into the sky to fire.
registerModel('launcherTruck', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...wheels([-0.75, 0.15, 0.85], 0.48, 0.46));
  root.add(box(2.3, 0.25, 1.0, METAL, 0, 0.52, 0));
  root.add(box(0.6, 0.6, 0.98, primary, 0.85, 0.95, 0)); // cab
  root.add(box(0.06, 0.25, 0.7, GLASS, 1.16, 1.05, 0));
  root.add(box(0.12, 0.3, 1.02, secondary, 1.18, 0.72, 0)); // armoured grille
  root.add(box(0.5, 0.08, 1.0, secondary, 0.82, 1.29, 0)); // cab roof plate
  for (const z of [-0.45, 0.45]) root.add(box(0.12, 0.42, 0.12, DARK, -1.05, 0.33, z)); // stabiliser legs
  const turret = new THREE.Group();
  turret.position.set(-0.4, 0.645, 0); // on the bed
  turret.add(box(0.7, 0.2, 0.9, secondary, 0, 0.1, 0));
  const rails = barrelPivot('launcherTruck', turret);
  rails.add(box(0.36, 0.3, 0.96, DARK, 0, 0, 0)); // trunnion block
  rails.add(box(1.5, 0.08, 0.98, METAL, 0.3, -0.2, 0)); // the rack's floor
  for (const z of [-0.3, 0, 0.3]) {
    rails.add(box(1.36, 0.06, 0.12, DARK, 0.3, -0.13, z)); // a rail
    missileBody(rails, primary, 1.0, 0.07, 0, 0, z); // a missile on it
  }
  root.add(turret);
  return setRig(root, { turret, ...mounted('launcherTruck', root, turret, [rails]) });
});
// The Starfall: a long tracked hull with a sloped glacis, skirts and exhaust stacks, an erector that raises its great missile,
// and a twin autocannon turret on the front deck.
registerModel('starfall', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...tracks(3.6, 0.55, 0.55, 0.8));
  root.add(box(3.4, 0.6, 1.6, primary, 0, 0.85, 0));
  const glacis = box(0.5, 0.5, 1.58, primary, 1.75, 0.75, 0); // sloped front plate
  glacis.rotation.z = 0.6;
  root.add(glacis);
  for (const z of [-0.84, 0.84]) root.add(box(3.0, 0.32, 0.08, secondary, 0, 0.78, z)); // track skirts
  for (const z of [-0.5, 0.5]) root.add(cylinder(0.1, 0.12, 0.6, 8, DARK, -1.5, 1.4, z)); // exhaust stacks
  root.add(box(0.9, 0.18, 1.2, secondary, -1.2, 1.2, 0)); // engine deck
  const turret = new THREE.Group();
  turret.position.set(-0.3, 1.15, 0);
  turret.add(box(1.4, 0.4, 1.3, secondary, 0, 0.2, 0));
  for (const z of [-0.5, 0.5]) turret.add(box(0.5, 0.5, 0.12, DARK, 0, 0.5, z)); // erector arms
  const rail = barrelPivot('starfall', turret);
  rail.add(box(0.36, 0.36, 1.0, DARK, 0, 0, 0)); // the erector's hinge
  rail.add(box(2.6, 0.12, 0.6, DARK, 0.9, -0.24, 0)); // the launch rail
  for (const x of [0.4, 1.5]) rail.add(box(0.12, 0.3, 0.62, METAL, x, -0.08, 0)); // clamps round the missile
  missileBody(rail, primary, 2.2, 0.17);
  rail.add(box(0.3, 0.38, 0.38, secondary, 1.1, 0, 0)); // the band where it splits
  root.add(turret);
  const gun = ownMount(
    root,
    'starfall#gun',
    (t) => {
      t.add(box(0.8, 0.35, 0.8, secondary, 0, 0.175, 0));
      t.add(box(0.3, 0.14, 0.3, primary, -0.2, 0.42, 0.18)); // cupola
    },
    (p) => {
      p.add(box(0.25, 0.25, 0.5, DARK, 0.05, 0, 0)); // mantlet
      for (const z of [-0.13, 0.13]) {
        p.add(box(0.76, 0.08, 0.08, DARK, 0.43, 0, z));
        p.add(box(0.12, 0.12, 0.12, METAL, 0.79, 0, z)); // muzzle brakes
      }
    },
  );
  return setRig(root, { turret, ...mounted('starfall', root, turret, [rail]), mounts: [gun] });
});
// The Payload Walker: a slow two-legged walker with a twin cannon turret up front and one big missile on a cradle on its back.
registerModel('payloadWalker', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 1.7;
  root.add(body);
  body.add(box(1.5, 0.7, 1.1, primary, -0.1, 0, 0)); // hull
  body.add(box(1.2, 0.12, 1.16, secondary, -0.2, 0.3, 0)); // its armour band
  body.add(box(0.3, 0.4, 0.9, METAL, 0.7, -0.1, 0)); // chin plate
  const turret = new THREE.Group();
  turret.position.set(0.35, 0.35, 0);
  turret.add(box(0.7, 0.4, 0.8, secondary, 0, 0.2, 0));
  turret.add(box(0.2, 0.14, 0.44, GLASS, 0.3, 0.26, 0)); // vision slit
  const guns = barrelPivot('payloadWalker', turret);
  guns.add(box(0.25, 0.25, 0.5, DARK, 0.05, 0, 0)); // mantlet
  for (const z of [-0.15, 0.15]) {
    guns.add(box(0.9, 0.09, 0.09, DARK, 0.5, 0, z));
    guns.add(box(0.12, 0.13, 0.13, METAL, 0.94, 0, z)); // muzzle brakes
  }
  body.add(turret);
  const legs = [-1, 1].map((side) => {
    const leg = makeLeg(0.85, 0.9, 0.22, METAL, DARK);
    leg.hip.position.set(-0.1, -0.15, side * 0.5);
    body.add(leg.hip);
    return leg;
  });
  const missile = ownMount(
    root,
    'payloadWalker#missile',
    (t) => t.add(box(0.6, 0.22, 0.7, secondary, 0, 0.11, 0)), // the cradle's turntable
    (p) => {
      p.add(box(0.36, 0.36, 0.5, DARK, 0, 0, 0)); // hinge
      p.add(box(1.6, 0.08, 0.34, METAL, 0.8, -0.2, 0)); // cradle rail
      missileBody(p, primary, 1.9, 0.15);
    },
  );
  return setRig(root, { turret, ...walker(legs, body, 0.9, 0.45), ...mounted('payloadWalker', root, turret, [guns]), mounts: [missile] });
});
registerModel('salvoMissile', (faction) => {
  const { primary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(box(1.1, 0.16, 0.16, 0xe8e0d0, 0, 0, 0)); // body
  root.add(box(0.12, 0.18, 0.18, 0xc03020, 0.5, 0, 0)); // nose
  root.add(box(0.2, 0.36, 0.04, primary, -0.44, 0, 0)); // fins
  root.add(box(0.2, 0.04, 0.36, primary, -0.43, 0, 0));
  return setRig(root, { ...mounted('salvoMissile', root, null), flies: true });
});
registerModel('starfallMissile', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(box(2.0, 0.34, 0.34, 0xe8e0d0, 0, 0, 0));
  root.add(box(0.2, 0.36, 0.36, 0xc03020, 0.91, 0, 0));
  root.add(box(0.3, 0.38, 0.38, secondary, 0.2, 0, 0)); // the band where it splits
  root.add(box(0.35, 0.7, 0.06, primary, -0.8, 0, 0));
  root.add(box(0.35, 0.06, 0.7, primary, -0.78, 0, 0));
  return setRig(root, { ...mounted('starfallMissile', root, null), flies: true });
});
registerModel('payloadMissile', (faction) => {
  const { primary } = factionColors(faction);
  const root = new THREE.Group();
  missileBody(root, primary, 1.9, 0.15, -0.95);
  return setRig(root, { ...mounted('payloadMissile', root, null), flies: true });
});
registerModel('siloMissile', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  missileBody(root, primary, 2.6, 0.2, -1.3);
  root.add(box(0.3, 0.44, 0.44, secondary, 0.2, 0, 0)); // a band
  return setRig(root, { ...mounted('siloMissile', root, null), flies: true });
});

/** The rail line trait's sleeper and rail colours (render/terrainMesh.ts), shared by Railhead's track. */
const RAIL_SLEEPER = 0x4a3b2e;
const RAIL_STEEL = 0x7c8086;
/** The rails' gauge (centre to centre), the same as the trait's: the trains' wheels run on it. */
const RAIL_GAUGE = 1.1;
// Railhead: a length of track (see game/railhead.ts), the layer truck, and the trains' locomotives and cars.
registerModel('track', () => {
  const root = new THREE.Group();
  // The same sleepers, rails and gauge as the rail line trait (render/terrainMesh.ts buildTrack), so the two read as one railway where they meet.
  for (const x of [-0.83, 0, 0.83]) root.add(box(0.3, 0.1, 1.55, RAIL_SLEEPER, x, 0.05, 0)); // sleepers
  // Rails a touch longer than a length (STEP), so lengths overlap a little where the track bends and never show a gap.
  for (const z of [-RAIL_GAUGE / 2, RAIL_GAUGE / 2]) root.add(box(2.62, 0.09, 0.08, RAIL_STEEL, 0, 0.145, z)); // rails
  return root;
});
registerModel('trackLayer', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...wheels([-0.7, 0.7], 0.46, 0.44));
  root.add(box(2.1, 0.25, 0.9, METAL, 0, 0.5, 0));
  root.add(box(0.6, 0.6, 0.88, primary, 0.7, 0.92, 0)); // cab
  root.add(box(0.06, 0.25, 0.6, GLASS, 1.03, 1.0, 0));
  for (const [y, w] of [[0.675, 1.2], [0.775, 1.16], [0.875, 1.12]] as const) root.add(box(w, 0.1, 0.7, METAL, -0.45, y, 0)); // rails stacked in the bed
  root.add(box(0.1, 0.9, 0.1, secondary, -0.2, 1.2, 0.36)); // crane post
  root.add(box(0.4, 0.07, 0.07, DARK, 0.95, 1.25, 0)); // cab gun
  return setRig(root, { ...mounted('trackLayer', root, null) });
});
/** A railway bogie: a frame on two axles, its wheels showing either side, and a spring box over each axle. */
function bogie(root: THREE.Group, x: number, top = 0.42) {
  root.add(box(1.0, top - 0.14, 0.86, DARK, x, 0.14 + (top - 0.14) / 2, 0)); // frame, up to the floor
  for (const ax of [-0.28, 0.28]) {
    // An axle out through the frame to wheels on the rails' gauge.
    const axle = cylinder(0.05, 0.05, RAIL_GAUGE + 0.06, 6, METAL, x + ax, 0.2, 0);
    axle.rotation.x = Math.PI / 2;
    root.add(axle);
    for (const z of [-RAIL_GAUGE / 2, RAIL_GAUGE / 2]) {
      const wheel = cylinder(0.2, 0.2, 0.1, 10, METAL, x + ax, 0.2, z);
      wheel.rotation.x = Math.PI / 2;
      root.add(wheel);
    }
  }
  for (const z of [-0.44, 0.44]) root.add(box(0.26, 0.16, 0.08, METAL, x, top - 0.12, z)); // springs
}
/** Buffers and a coupling hook at each end of a car's frame, at `x` either side of the middle. */
function buffers(root: THREE.Group, x: number, y: number) {
  for (const side of [-1, 1]) {
    for (const z of [-0.45, 0.45]) {
      const b = cylinder(0.08, 0.08, 0.24, 8, METAL, side * (x + 0.1), y, z);
      b.rotation.z = Math.PI / 2;
      root.add(b);
      root.add(box(0.04, 0.2, 0.2, DARK, side * (x + 0.23), y, z)); // buffer face
    }
    root.add(box(0.26, 0.1, 0.14, DARK, side * (x + 0.11), y, 0)); // coupling
  }
}
/** A train car's running gear and body: bogies, a frame with buffers, an armoured box with a riveted band, and a roof a little narrower. */
function railCar(root: THREE.Group, color: number, roof: number, length: number, height: number) {
  for (const x of [-length * 0.32, length * 0.32]) bogie(root, x);
  root.add(box(length, 0.16, 1.36, DARK, 0, 0.47, 0)); // frame
  buffers(root, length / 2, 0.47);
  root.add(box(length - 0.1, height, 1.4, color, 0, 0.5 + height / 2, 0));
  for (const z of [-0.71, 0.71]) root.add(box(length - 0.3, 0.08, 0.03, DARK, 0, 0.6 + height * 0.55, z)); // riveted band
  root.add(box(length - 0.3, 0.1, 1.26, roof, 0, 0.55 + height, 0));
}
/** A turret with guns fixed in it (no pivot), pointing along +x. */
function carTurret(at: [number, number, number], size: [number, number, number], color: number) {
  const turret = new THREE.Group();
  turret.position.set(...at);
  turret.add(box(size[0], size[1], size[2], color, 0, size[1] / 2, 0));
  return turret;
}
/** A gun's mantlet and barrel on a pitching pivot: `length` long, `r` thick, with a muzzle brake at the end. */
function railBarrel(key: string, turret: THREE.Group, length: number, r: number) {
  const g = barrelPivot(key, turret);
  g.add(box(0.3, r * 2.6, r * 3.2, DARK, 0.05, 0, 0)); // mantlet
  g.add(box(length - r, r * 2, r * 2, DARK, (length - r) / 2, 0, 0));
  g.add(box(r * 4, r * 2.6, r * 2.6, METAL, length - r * 2, 0, 0)); // muzzle brake
  return g;
}
// An armoured steam locomotive: boiler with sand dome and funnel, a cab with windows, armour skirts over the wheels, a headlamp and cowcatcher, and a gun turret on top.
registerModel('locomotive', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  for (const x of [-0.95, 0.95]) bogie(root, x);
  root.add(box(3.0, 0.16, 1.36, DARK, 0, 0.47, 0)); // frame
  buffers(root, 1.5, 0.47);
  for (const z of [-0.68, 0.68]) root.add(box(2.7, 0.34, 0.06, primary, 0.05, 0.36, z)); // armour skirts
  const boiler = cylinder(0.5, 0.5, 2.0, 12, primary, 0.35, 1.05, 0);
  boiler.rotation.z = Math.PI / 2;
  root.add(boiler);
  for (const x of [-0.2, 0.55, 1.2]) {
    const ring = cylinder(0.53, 0.53, 0.08, 12, DARK, x, 1.05, 0); // boiler bands
    ring.rotation.z = Math.PI / 2;
    root.add(ring);
  }
  const face = cylinder(0.44, 0.44, 0.08, 12, DARK, 1.37, 1.05, 0); // smokebox door
  face.rotation.z = Math.PI / 2;
  root.add(face);
  root.add(glowBox(0.06, 0.16, 0.2, 0xffe9a8).translateX(1.42).translateY(1.6)); // headlamp
  root.add(box(0.14, 0.14, 0.26, DARK, 1.36, 1.6, 0)); // its housing
  root.add(cylinder(0.14, 0.18, 0.5, 8, DARK, 1.05, 1.75, 0)); // funnel
  root.add(cylinder(0.2, 0.2, 0.06, 8, DARK, 1.05, 2.02, 0)); // its lip
  root.add(cylinder(0.12, 0.16, 0.24, 8, secondary, 0.3, 1.6, 0)); // sand dome
  root.add(box(1.0, 1.15, 1.34, primary, -0.98, 1.12, 0)); // cab
  root.add(box(1.1, 0.08, 1.46, secondary, -1.0, 1.73, 0)); // cab roof
  for (const z of [-0.68, 0.68]) root.add(box(0.36, 0.24, 0.02, GLASS, -0.85, 1.42, z)); // cab windows
  // Cowcatcher: a wedge of bars at the front.
  for (const z of [-0.4, -0.13, 0.13, 0.4]) {
    const bar = box(0.42, 0.06, 0.06, METAL, 1.68, 0.22, z);
    bar.rotation.z = -0.5;
    root.add(bar);
  }
  root.add(box(0.1, 0.24, 1.1, METAL, 1.54, 0.3, 0)); // its beam, under the buffers
  const turret = new THREE.Group();
  turret.position.set(-1.0, 1.77, 0); // on the cab roof, its gun over the boiler
  turret.add(box(0.8, 0.36, 0.82, secondary, 0, 0.18, 0));
  turret.add(box(0.5, 0.1, 0.6, primary, -0.1, 0.4, 0)); // hatch
  const barrel = railBarrel('locomotive', turret, 0.8, 0.065);
  root.add(turret);
  return setRig(root, { turret, ...mounted('locomotive', root, turret, [barrel]) });
});
// A gun car: an armoured box with a twin-cannon turret, its guns pitching.
registerModel('gunCar', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  railCar(root, primary, secondary, 3.0, 0.7);
  for (const x of [-0.9, 0.9]) root.add(box(0.5, 0.18, 0.5, DARK, x, 1.36, 0)); // vents
  const turret = new THREE.Group();
  turret.position.set(0, 1.3, 0);
  turret.add(box(1.1, 0.42, 0.95, secondary, 0, 0.21, 0));
  turret.add(box(0.3, 0.14, 0.3, primary, -0.25, 0.48, 0.2)); // cupola
  const barrels = barrelPivot('gunCar', turret);
  barrels.add(box(0.3, 0.28, 0.6, DARK, 0.05, 0, 0)); // mantlet
  for (const z of [-0.17, 0.17]) {
    barrels.add(box(0.85, 0.1, 0.1, DARK, 0.5, 0, z));
    barrels.add(box(0.16, 0.14, 0.14, METAL, 0.88, 0, z));
  }
  root.add(turret);
  return setRig(root, { turret, ...mounted('gunCar', root, turret, [barrels]) });
});
// A flak car: a low open wagon with a quad-cannon mount on a ring, its guns pitching up at aircraft.
registerModel('flakCar', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  railCar(root, primary, DARK, 3.0, 0.65);
  root.add(cylinder(0.6, 0.6, 0.08, 12, METAL, 0, 1.24, 0)); // turret ring
  const turret = new THREE.Group();
  turret.position.set(0, 1.25, 0);
  turret.add(box(0.8, 0.3, 0.85, secondary, 0, 0.15, 0));
  for (const z of [-0.45, 0.45]) turret.add(box(0.5, 0.36, 0.06, secondary, -0.05, 0.4, z)); // gun shields
  const guns = barrelPivot('flakCar', turret);
  guns.add(box(0.36, 0.22, 0.5, DARK, 0.05, 0, 0)); // cradle
  for (const z of [-0.18, 0.18]) for (const y of [-0.06, 0.06]) guns.add(box(0.65, 0.06, 0.06, DARK, 0.5, y, z));
  root.add(turret);
  return setRig(root, { turret, ...mounted('flakCar', root, turret, [guns]) });
});
// A troop car: a long armoured box with firing slits, side doors and a machine-gun cupola.
registerModel('troopCar', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  railCar(root, primary, secondary, 3.0, 0.75);
  for (const z of [-0.71, 0.71]) {
    root.add(box(1.6, 0.12, 0.04, DARK, -0.2, 1.05, z)); // firing slits
    root.add(box(0.5, 0.55, 0.04, secondary, 0.95, 0.85, z)); // side door
  }
  const turret = carTurret([0.9, 1.35, 0], [0.4, 0.3, 0.4], DARK);
  turret.add(box(0.3, 0.06, 0.06, METAL, 0.3, 0.15, 0));
  root.add(turret);
  return setRig(root, { turret, ...mounted('troopCar', root, turret) });
});
// An artillery car: a flat wagon with stabiliser jacks, an ammunition locker, and a howitzer on a turntable that pitches up for range.
registerModel('artilleryCar', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  for (const x of [-0.96, 0.96]) bogie(root, x);
  root.add(box(3.0, 0.25, 1.4, primary, 0, 0.5, 0)); // flat bed
  buffers(root, 1.5, 0.5);
  for (const x of [-1.25, 1.25]) {
    for (const z of [-0.78, 0.78]) {
      root.add(box(0.14, 0.1, 0.2, DARK, x, 0.55, z)); // jack arm
      root.add(box(0.1, 0.5, 0.1, METAL, x, 0.3, z + Math.sign(z) * 0.1)); // jack leg, down to the bed
    }
  }
  root.add(box(0.5, 0.35, 1.1, secondary, -1.15, 0.79, 0)); // ammunition locker
  root.add(cylinder(0.62, 0.62, 0.08, 12, METAL, 0.1, 0.66, 0)); // turntable
  const turret = new THREE.Group();
  turret.position.set(0.1, 0.7, 0);
  turret.add(box(1.1, 0.26, 1.0, secondary, 0, 0.13, 0));
  for (const z of [-0.42, 0.42]) turret.add(box(0.7, 0.5, 0.08, secondary, 0.1, 0.45, z)); // trunnion cheeks
  turret.add(box(0.12, 0.12, 0.84, METAL, 0.3, 0.5, 0)); // trunnion axle, between the cheeks
  const barrel = railBarrel('artilleryCar', turret, 1.5, 0.09);
  for (const z of [-0.12, 0.12]) barrel.add(box(0.7, 0.08, 0.08, METAL, 0.4, 0.16, z)); // recoil cylinders
  root.add(turret);
  return setRig(root, { turret, ...mounted('artilleryCar', root, turret, [barrel]) });
});
// The railway gun: a great gun on a long carriage over four bogies, with outrigger legs and a crane, the barrel lifting high for its longest shots.
registerModel('railwayGun', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  for (const x of [-1.5, -0.5, 0.5, 1.5]) bogie(root, x, 0.4);
  root.add(box(4.2, 0.5, 1.5, primary, 0, 0.62, 0)); // the gun's carriage
  buffers(root, 2.1, 0.55);
  for (const z of [-0.8, 0.8]) root.add(box(3.8, 0.14, 0.12, DARK, 0, 0.79, z)); // girders
  for (const x of [-1.6, 1.6]) {
    for (const z of [-1, 1]) {
      // An arm out from the carriage's corner to a leg on a foot.
      const arm = box(0.75, 0.12, 0.14, DARK, Math.sign(x) * 1.625, 0.55, z * 0.975);
      arm.rotation.y = (-Math.sign(x) * z * Math.PI) / 4;
      root.add(arm);
      root.add(box(0.3, 0.06, 0.3, METAL, Math.sign(x) * 1.85, 0.05, z * 1.2)); // foot
      root.add(box(0.08, 0.5, 0.08, METAL, Math.sign(x) * 1.85, 0.3, z * 1.2)); // leg
    }
  }
  const turret = new THREE.Group();
  turret.position.set(-0.4, 0.87, 0);
  turret.add(box(1.8, 0.6, 1.36, secondary, 0, 0.3, 0)); // gun house
  turret.add(box(1.2, 0.12, 1.1, primary, -0.2, 0.66, 0)); // its roof
  turret.add(box(0.6, 0.5, 0.5, DARK, -1.0, 0.45, 0)); // breech housing at the back
  for (const z of [-0.5, 0.5]) turret.add(box(0.9, 0.7, 0.1, secondary, 0.95, 0.55, z)); // trunnion cheeks
  turret.add(box(0.2, 0.2, 1.0, METAL, 1.0, 0.55, 0)); // trunnion axle, between the cheeks
  const barrel = railBarrel('railwayGun', turret, 3.0, 0.16);
  for (const z of [-0.2, 0.2]) barrel.add(box(1.2, 0.1, 0.1, METAL, 0.7, 0.2, z)); // recoil cylinders
  barrel.add(box(0.12, 0.4, 0.4, METAL, 1.5, 0, 0)); // barrel band
  root.add(turret);
  return setRig(root, { turret, ...mounted('railwayGun', root, turret, [barrel]) });
});
// The tender: the railway gun's coal and crew wagon, with a hopper, a water tank, a funnel and a twin machine gun on the cab.
registerModel('tender', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  railCar(root, primary, secondary, 3.0, 0.9);
  root.add(box(0.9, 0.3, 1.2, 0x2a2a2a, 0.55, 1.5, 0)); // coal heaped in the hopper
  const tank = cylinder(0.3, 0.3, 1.0, 10, secondary, -0.3, 1.75, 0); // water tank
  tank.rotation.z = Math.PI / 2;
  root.add(tank);
  root.add(box(0.8, 0.3, 0.3, DARK, -0.3, 1.5, 0)); // its cradle
  root.add(cylinder(0.14, 0.18, 0.4, 8, DARK, 1.1, 1.65, 0.4)); // funnel
  const turret = carTurret([-1.15, 1.45, 0], [0.5, 0.3, 0.5], DARK);
  for (const z of [-0.12, 0.12]) turret.add(box(0.3, 0.05, 0.05, METAL, 0.25, 0.12, z));
  root.add(turret);
  return setRig(root, { turret, ...mounted('tender', root, turret) });
});

// Corsair: a flatbed with a big harpoon gun on a swivel and a cable drum behind it.
// A heavy six-wheeled truck built to hold what it hits: an armoured cab behind a ram, a big
// winch drum, stabiliser legs at the back, and the harpoon gun on a shielded mount.
registerModel('harpoonTruck', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...wheels([-0.75, 0, 0.75], 0.5, 0.5));
  root.add(box(2.4, 0.32, 1.1, METAL, 0, 0.55, 0)); // chassis
  root.add(box(0.75, 0.66, 1.06, primary, 0.8, 1.04, 0)); // armoured cab
  root.add(box(0.06, 0.12, 0.8, GLASS, 1.18, 1.2, 0)); // vision slit
  root.add(box(0.14, 0.42, 1.14, DARK, 1.25, 0.62, 0)); // ram
  for (const z of [-0.57, 0.57]) {
    root.add(box(1.4, 0.3, 0.06, secondary, -0.35, 0.82, z)); // side plates
    root.add(box(0.14, 0.55, 0.14, DARK, -1.08, 0.42, z * 1.12)); // stabiliser legs
    root.add(box(0.3, 0.08, 0.3, DARK, -1.08, 0.12, z * 1.12));
  }
  const drum = cylinder(0.32, 0.32, 0.86, 12, secondary, 0.12, 1.02, 0);
  drum.rotation.x = Math.PI / 2;
  root.add(drum); // winch drum
  const turret = new THREE.Group();
  turret.position.set(-0.55, 1.2, 0);
  turret.add(cylinder(0.36, 0.42, 0.16, 8, METAL, 0, 0.08, 0));
  turret.add(box(0.5, 0.5, 0.5, DARK, 0, -0.25, 0)); // the pedestal it sits up on, over the cab
  turret.add(box(0.2, 0.26, 0.2, DARK, 0, 0.26, 0));
  const gun = barrelPivot('harpoonTruck', turret);
  gun.add(box(0.12, 0.42, 0.62, primary, 0.28, 0.04, 0)); // gun shield
  gun.add(box(0.7, 0.24, 0.28, DARK, 0.05, 0, 0));
  gun.add(box(0.9, 0.11, 0.11, METAL, 0.6, 0, 0)); // the barrel
  gun.add(box(0.24, 0.2, 0.2, 0xb0b4b8, 1.1, 0, 0)); // the harpoon's head
  root.add(turret);
  return setRig(root, { turret, ...mounted('harpoonTruck', root, turret, [gun]) });
});

// Corsair's gunboat: a small open hull with a raised bow, a stubby mast with a pennant in the
// side's colour, and a bow gun on a pivot.
registerModel('gunboat', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const hull = new THREE.Group();
  root.add(hull);
  hull.add(box(2.0, 0.36, 0.9, primary, 0, 0.1, 0));
  const bow = box(0.5, 0.3, 0.64, primary, 1.15, 0.16, 0);
  bow.rotation.z = 0.25;
  hull.add(bow);
  hull.add(box(0.5, 0.36, 0.6, secondary, -0.55, 0.46, 0)); // cuddy
  hull.add(cylinder(0.04, 0.05, 1.1, 6, 0x5a4630, -0.15, 0.83, 0)); // mast
  hull.add(box(0.36, 0.2, 0.03, secondary, 0.04, 1.22, 0)); // pennant
  const turret = new THREE.Group();
  turret.position.set(0.55, 0.28, 0);
  turret.add(box(0.36, 0.2, 0.36, METAL, 0, 0.1, 0));
  const gun = barrelPivot('gunboat', turret);
  gun.add(box(0.22, 0.16, 0.2, DARK, 0.05, 0, 0));
  gun.add(box(0.55, 0.07, 0.07, DARK, 0.42, 0, 0));
  hull.add(turret);
  return setRig(root, { turret, ...mounted('gunboat', root, turret, [gun]), animate: bob(hull, 0.05, 0.05) });
});

// A fast open buggy with a boat's prow, a bench for the crew and a boarding ladder raised over
// the bonnet with a grapnel at its tip; a swivel gun on a post at the back.
registerModel('boardingBuggy', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...wheels([-0.5, 0.5], 0.4, 0.4));
  root.add(box(1.36, 0.24, 0.74, primary, 0, 0.46, 0)); // hull
  const prow = box(0.42, 0.22, 0.62, secondary, 0.8, 0.52, 0);
  prow.rotation.z = -0.45;
  root.add(prow);
  root.add(box(0.55, 0.1, 0.66, DARK, -0.05, 0.64, 0)); // the crew's bench
  root.add(box(0.06, 0.3, 0.62, DARK, 0.25, 0.75, 0)); // its back
  // The boarding ladder, tipped up over the bonnet.
  const ladder = new THREE.Group();
  ladder.position.set(0.0, 0.7, 0);
  ladder.rotation.z = 0.5;
  for (const z of [-0.18, 0.18]) ladder.add(box(1.25, 0.05, 0.05, METAL, 0.62, 0, z));
  for (const x of [0.2, 0.5, 0.8, 1.1]) ladder.add(box(0.04, 0.04, 0.36, METAL, x, 0, 0));
  ladder.add(box(0.1, 0.18, 0.42, DARK, 1.27, 0.05, 0)); // grapnel
  root.add(ladder);
  const turret = new THREE.Group();
  turret.position.set(-0.52, 0.86, 0);
  turret.add(box(0.07, 0.36, 0.07, DARK, 0, -0.13, 0)); // the post
  const gun = barrelPivot('boardingBuggy', turret);
  gun.add(box(0.5, 0.08, 0.08, DARK, 0.2, 0, 0));
  root.add(turret);
  return setRig(root, { turret, ...mounted('boardingBuggy', root, turret, [gun]) });
});

// Corsair's super unit: a warship's hull carried on two great legs set well back under its
// stern, so the prow juts far out ahead of them, with masts and sails, a stern castle and twin
// deck cannons amidships.
registerModel('galleon', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  const HIP = 3.4; // the hull's keel line above the ground; parts below are placed relative to it
  body.position.y = HIP;
  root.add(body);
  body.add(box(3.9, 0.75, 1.7, primary, 0.45, 0, 0)); // hull
  body.add(box(3.5, 0.3, 1.2, DARK, 0.35, -0.5, 0)); // keel
  const prow = box(1.1, 0.6, 1.2, primary, 2.75, 0.1, 0);
  prow.rotation.z = 0.35;
  body.add(prow);
  body.add(box(0.9, 0.08, 0.08, 0x5a4630, 3.6, 0.55, 0)); // bowsprit
  body.add(box(3.7, 0.08, 1.5, 0x8a6a48, 0.45, 0.415, 0)); // deck
  body.add(box(1.0, 0.6, 1.44, secondary, -1.0, 0.75, 0)); // stern castle
  // The main mast stands on the deck; the foremast stands on the gun turret and turns with it,
  // so the barrels (either side of it) never swing through it. Both tops are level.
  body.add(cylinder(0.07, 0.09, 2.87, 6, 0x5a4630, 0.15, 1.885, 0));
  body.add(box(0.08, 1.1, 1.6, 0xe8e0c8, 0.25, 2.32, 0));
  const turret = new THREE.Group();
  turret.position.set(1.5, 3.85 - HIP, 0);
  turret.add(box(1.0, 0.3, 1.1, secondary, 0, 0.12, 0));
  turret.add(cylinder(0.07, 0.09, 2.6, 6, 0x5a4630, 0, 1.57, 0));
  turret.add(box(0.08, 1.1, 1.6, 0xe8e0c8, -0.12, 1.87, 0));
  const gun = barrelPivot('galleon', turret);
  for (const z of [-0.35, 0.35]) gun.add(box(1.0, 0.16, 0.16, DARK, 0.5, 0, z));
  body.add(turret);
  // Two legs under the stern, far back from the prow they hold up.
  const legs = [-1, 1].map((side) => {
    const leg = makeLeg(1.35, 1.3, 0.6, METAL, DARK);
    leg.hip.position.set(-0.9, -0.62, side * 0.62);
    body.add(leg.hip);
    return leg;
  });
  return setRig(root, { turret, ...walker(legs, body, 1.3, 0.3), ...mounted('galleon', root, turret, [gun]) });
});

// Patchwork: a tow truck with a crane boom and hook over its bed, and a pintle gun on the cab.
registerModel('salvageTruck', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...wheels([-0.6, 0.6], 0.46, 0.44));
  root.add(box(1.9, 0.25, 0.86, METAL, 0, 0.5, 0));
  root.add(box(0.6, 0.55, 0.84, primary, 0.62, 0.88, 0)); // cab
  root.add(box(0.06, 0.25, 0.6, GLASS, 0.93, 0.98, 0));
  root.add(box(0.5, 0.3, 0.7, RUST, -0.2, 0.77, 0)); // winch housing
  const boom = box(1.3, 0.12, 0.12, secondary, -0.75, 1.25, 0); // the boom, leaning out over the back
  boom.rotation.z = -0.5;
  root.add(boom);
  root.add(box(0.04, 0.5, 0.04, DARK, -1.3, 1.25, 0)); // hook line
  root.add(box(0.14, 0.1, 0.1, DARK, -1.3, 0.97, 0)); // hook
  const turret = new THREE.Group();
  turret.position.set(0.55, 1.15, 0);
  turret.add(cylinder(0.2, 0.24, 0.1, 8, METAL, 0, 0.04, 0));
  turret.add(box(0.1, 0.18, 0.1, DARK, 0, 0.17, 0));
  const gun = barrelPivot('salvageTruck', turret);
  gun.add(box(0.3, 0.12, 0.14, DARK, 0.03, 0.01, 0));
  gun.add(box(0.58, 0.06, 0.06, DARK, 0.26, 0, 0));
  root.add(turret);
  return setRig(root, { turret, ...mounted('salvageTruck', root, turret, [gun]) });
});

// Patchwork's scrap units are kits of parts, drawn in ./kits.ts.

// Patchwork's super unit: a tank turret with twin guns on a hull on two legs, rusted plates
// welded over it, and a rocket pod off something else on its back.
registerModel('chimera', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 2.9;
  root.add(body);
  body.add(box(2.2, 0.55, 1.6, primary, 0, 0, 0));
  body.add(box(0.9, 0.57, 0.7, RUST, -0.6, 0, 0.5)); // welded-on plates
  body.add(box(0.6, 0.4, 1.66, METAL, 0.9, -0.05, 0));
  const turret = new THREE.Group();
  turret.position.y = 0.27; // sat on the hull's top (0.275)
  turret.add(box(1.6, 0.7, 1.3, METAL, 0, 0.35, 0));
  turret.add(box(0.7, 0.2, 0.8, secondary, -0.2, 0.8, 0));
  turret.add(box(0.5, 0.72, 0.4, RUST, 0.3, 0.36, -0.46));
  const guns = barrelPivot('chimera', turret);
  for (const z of [-0.35, 0.35]) {
    guns.add(box(1.7, 0.18, 0.18, DARK, 0.85, 0, z));
    guns.add(box(0.2, 0.24, 0.24, METAL, 1.8, 0, z));
  }
  body.add(turret);
  const legs = [-1, 1].map((side) => {
    const leg = makeLeg(1.45, 1.45, 0.55, METAL, DARK);
    leg.hip.position.set(0, -0.1, side * 0.75);
    body.add(leg.hip);
    return leg;
  });
  // The rocket pod rides on a bracket welded to the hull's left side, clear of the turret and the leg.
  body.add(box(0.44, 0.2, 0.5, DARK, -0.3, 0, -1.0));
  const pod = ownMount(root, 'chimera#rockets', (t) => {
    t.add(box(0.5, 0.2, 0.5, DARK, 0, 0.08, 0));
    t.add(box(0.9, 0.45, 0.7, RUST, 0.1, 0.4, 0));
    for (const z of [-0.22, 0.22]) t.add(box(0.05, 0.32, 0.32, DARK, 0.575, 0.4, z));
  });
  body.add(pod.turret);
  pod.turret.position.y -= body.position.y;
  return setRig(root, {
    turret,
    ...walker(legs, body, 1.8, 0.3),
    ...mounted('chimera', root, turret, [guns]),
    mounts: [pod],
  });
});

/** Quartermaster's crates and drums. */
const CRATE = 0x7a6a44;

// Quartermaster: a long tank with a heavy gun and ammunition boxes strapped to its rear deck.
registerModel('heavyTank', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...tracks(2.6, 0.45, 0.5, 0.68));
  root.add(box(2.4, 0.5, 1.25, primary, 0, 0.7, 0));
  root.add(box(0.5, 0.28, 1.31, secondary, 1.0, 0.58, 0)); // glacis
  for (const z of [-0.35, 0.35]) root.add(box(0.4, 0.28, 0.45, CRATE, -0.95, 1.09, z)); // ammo boxes
  const turret = new THREE.Group();
  turret.position.set(-0.15, 0.95, 0);
  turret.add(box(1.15, 0.48, 1.0, primary, 0, 0.24, 0));
  turret.add(box(0.5, 0.14, 0.64, secondary, -0.22, 0.55, 0));
  const gun = barrelPivot('heavyTank', turret);
  gun.add(box(1.6, 0.17, 0.17, DARK, 0.8, 0, 0));
  gun.add(box(0.2, 0.24, 0.24, METAL, 1.6, 0, 0)); // muzzle brake
  root.add(turret);
  return setRig(root, { turret, ...mounted('heavyTank', root, turret, [gun]) });
});

// Quartermaster: a long-haul rig, a tall cab-over tractor pulling a ribbed box trailer of
// ammunition, and nothing to fight with.
registerModel('supplyTruck', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...wheels([1.12, 0.42, -0.72, -1.2], 0.4, 0.4));
  root.add(box(2.7, 0.18, 0.7, DARK, 0, 0.46, 0)); // chassis
  root.add(box(0.7, 0.86, 0.84, primary, 1.0, 0.98, 0)); // cab
  root.add(box(0.06, 0.3, 0.7, GLASS, 1.37, 1.18, 0)); // windscreen
  root.add(box(0.06, 0.3, 0.56, METAL, 1.37, 0.72, 0)); // grille
  for (const z of [-0.36, 0.36]) root.add(cylinder(0.04, 0.04, 0.8, 6, METAL, 0.6, 1.25, z)); // exhaust stacks
  root.add(box(1.95, 0.86, 0.9, secondary, -0.4, 1.0, 0)); // trailer
  for (const x of [-1.05, -0.4, 0.25]) root.add(box(0.05, 0.9, 0.94, DARK, x, 1.0, 0)); // its ribs
  root.add(box(1.5, 0.14, 0.04, CRATE, -0.4, 1.12, 0.46)); // stencilled band down each side
  root.add(box(1.5, 0.14, 0.04, CRATE, -0.4, 1.12, -0.46));
  return setRig(root, { ...mounted('supplyTruck', root, null) });
});

// Quartermaster: a tank hull with a big four-barrelled flak gun in a boxy turret, and an
// ammunition bin on the back deck.
registerModel('quadFlak', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...tracks(2.2, 0.42, 0.45, 0.62));
  root.add(box(2.0, 0.5, 1.16, primary, 0, 0.64, 0));
  root.add(box(0.4, 0.3, 0.64, CRATE, -0.8, 1.04, 0)); // ammunition bin
  const turret = new THREE.Group();
  turret.position.set(-0.1, 0.92, 0);
  turret.add(box(1.0, 0.5, 1.0, secondary, 0, 0.25, 0));
  const guns = barrelPivot('quadFlak', turret);
  guns.add(box(0.5, 0.42, 0.62, primary, 0.1, 0, 0)); // the gun's cradle
  for (const y of [-0.11, 0.11]) for (const z of [-0.2, 0.2]) {
    guns.add(box(0.9, 0.08, 0.08, DARK, 0.75, y, z));
    guns.add(box(0.14, 0.12, 0.12, METAL, 1.18, y, z)); // flash hiders
  }
  root.add(turret);
  return setRig(root, { turret, ...mounted('quadFlak', root, turret, [guns]) });
});

// Quartermaster: a big six-wheeled truck with stabiliser jacks and an eight-tube rocket box that
// tilts up to fire.
registerModel('rocketHauler', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...wheels([-0.85, -0.25, 0.75], 0.5, 0.46));
  root.add(box(2.5, 0.3, 1.0, METAL, 0, 0.56, 0)); // chassis
  root.add(box(0.66, 0.72, 0.96, primary, 0.9, 1.07, 0)); // cab
  root.add(box(0.06, 0.26, 0.76, GLASS, 1.25, 1.22, 0));
  for (const z of [-0.6, 0.6]) {
    root.add(box(0.12, 0.5, 0.12, DARK, -1.1, 0.4, z)); // jacks
    root.add(box(0.3, 0.06, 0.3, DARK, -1.1, 0.12, z));
  }
  const turret = new THREE.Group();
  turret.position.set(-0.55, 0.95, 0);
  turret.add(box(0.6, 0.22, 0.6, primary, 0, 0.11, 0));
  turret.add(box(0.34, 0.3, 0.34, DARK, 0, -0.12, 0)); // the slewing pedestal, down to the chassis
  const rack = barrelPivot('rocketHauler', turret);
  rack.add(box(1.6, 0.5, 0.86, secondary)); // the rocket box
  for (const y of [-0.12, 0.12]) for (const z of [-0.3, -0.1, 0.1, 0.3]) rack.add(box(0.06, 0.16, 0.16, DARK, 0.8, y, z)); // tube mouths
  root.add(turret);
  return setRig(root, { turret, ...mounted('rocketHauler', root, turret, [rack]) });
});

// Quartermaster's super unit: a huge tank with a six-barrelled rotary cannon and racks of shells on its sides.
registerModel('marshal', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...tracks(3.8, 0.6, 0.7, 1.05));
  root.add(box(3.6, 0.75, 1.9, primary, 0, 1.0, 0));
  root.add(box(0.6, 0.35, 1.96, secondary, 1.55, 0.82, 0)); // glacis
  for (const z of [-1.02, 1.02]) root.add(box(1.6, 0.4, 0.16, CRATE, -0.6, 1.1, z)); // shell racks
  const turret = new THREE.Group();
  turret.position.set(-0.2, 1.4, 0);
  turret.add(box(1.9, 0.75, 1.6, primary, 0, 0.37, 0));
  turret.add(box(0.8, 0.18, 1.1, secondary, -0.4, 0.83, 0));
  // A huge six-barrelled rotary cannon (drawn still): a drum housing, six barrels round a spindle, a collar near the muzzle.
  const gun = barrelPivot('marshal', turret);
  const drum = cylinder(0.36, 0.36, 0.6, 10, METAL, 0.3, 0, 0);
  drum.rotation.z = Math.PI / 2;
  gun.add(drum);
  for (let k = 0; k < 6; k++) {
    const a = (k * Math.PI) / 3;
    gun.add(box(1.7, 0.1, 0.1, DARK, 1.35, Math.sin(a) * 0.2, Math.cos(a) * 0.2));
  }
  gun.add(box(1.75, 0.12, 0.12, METAL, 1.425, 0, 0)); // the spindle
  const collar = cylinder(0.3, 0.3, 0.1, 10, METAL, 1.9, 0, 0);
  collar.rotation.z = Math.PI / 2;
  gun.add(collar);
  root.add(turret);
  return setRig(root, { turret, ...mounted('marshal', root, turret, [gun]) });
});

/** Lumen's lenses and emitters: warm white light. */
const LENS = 0xfff0c0;

/**
 * A round emitter facing +x (Lumen): a dark housing with the light seen
 * through its mouth, set just inside the rim, so it reads as a glow from
 * inside the machine rather than a lamp stuck on. Its front face is at `x`.
 */
function emitter(radius: number, depth: number, x: number, y = 0, z = 0): THREE.Object3D[] {
  const housing = cylinder(radius, radius * 1.15, depth, 12, DARK, x - depth / 2, y, z).rotateZ(-Math.PI / 2);
  const light = cylinder(radius * 0.72, radius * 0.72, 0.02, 12, LENS, x + 0.005, y, z).rotateZ(-Math.PI / 2);
  (light as THREE.Mesh).material = glowMaterial(LENS);
  light.userData.noShadow = true;
  return [housing, light];
}

// Lumen: a walker with a pale hull and a reverse-tapered focus barrel down the middle of its torso,
// its light glowing in the barrel's mouth.
registerModel('beamWalker', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 1.85;
  root.add(body);
  const turret = new THREE.Group();
  turret.add(box(1.0, 0.55, 0.85, primary, -0.05, 0.12, 0));
  turret.add(box(0.7, 0.14, 0.9, secondary, -0.15, 0.45, 0));
  turret.add(box(0.25, 0.18, 0.5, GLASS, 0.42, 0.3, 0));
  turret.add(cylinder(0.14, 0.2, 0.9, 8, METAL, 0.8, 0, 0).rotateZ(Math.PI / 2)); // the focus barrel, widening to its mouth
  turret.add(cylinder(0.24, 0.24, 0.12, 10, secondary, 0.4, 0, 0).rotateZ(Math.PI / 2)); // coil ring
  // Its light, round, glowing in the barrel's mouth.
  const mouth = cylinder(0.13, 0.13, 0.02, 8, LENS, 1.255, 0, 0).rotateZ(-Math.PI / 2) as THREE.Mesh;
  mouth.material = glowMaterial(LENS);
  mouth.userData.noShadow = true;
  turret.add(mouth);
  body.add(turret);
  const legs = [-1, 1].map((side) => {
    const leg = makeLeg(0.9, 0.95, 0.2, METAL, DARK);
    leg.hip.position.set(-0.05, -0.05, side * 0.32);
    body.add(leg.hip);
    return leg;
  });
  return setRig(root, { turret, ...walker(legs, body, 0.95, 0.5), ...mounted('beamWalker', root, turret) });
});

// Lumen: a squat armoured six-wheeler carrying a big radar-style halo dish on a yoke. The dish
// turns and tips up to follow what it's shooting, shells and aircraft included, with its laser
// glowing in the feed at the dish's focus.
registerModel('haloTruck', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...wheels([-0.7, 0, 0.7], 0.58, 0.4));
  root.add(box(2.1, 0.5, 1.3, primary, 0, 0.55, 0)); // hull, low and wide
  root.add(box(0.5, 0.36, 1.24, secondary, 0.82, 0.98, 0)); // armoured cab
  root.add(box(0.06, 0.16, 0.8, GLASS, 1.07, 1.0, 0));
  root.add(box(1.2, 0.12, 1.1, METAL, -0.3, 0.86, 0)); // the dish's deck
  const turret = new THREE.Group();
  turret.position.set(-0.3, 0.92, 0);
  turret.add(cylinder(0.42, 0.48, 0.12, 12, METAL, 0, 0.06, 0)); // turntable
  turret.add(cylinder(0.12, 0.16, 0.5, 8, METAL, 0, 0.37, 0)); // mast, lifting the dish clear of the deck
  turret.add(box(0.2, 0.08, 0.92, DARK, 0, 0.6, 0));
  for (const z of [-0.39, 0.39]) turret.add(box(0.16, 0.42, 0.08, DARK, 0, 0.78, z)); // yoke
  const dish = barrelPivot('haloTruck', turret);
  dish.add(cylinder(0.6, 0.16, 0.22, 16, secondary, 0, 0, 0).rotateZ(-Math.PI / 2)); // the dish, opening forward
  dish.add(cylinder(0.5, 0.5, 0.02, 16, 0xd8dade, 0.105, 0, 0).rotateZ(-Math.PI / 2)); // its face
  dish.add(cylinder(0.03, 0.03, 0.3, 6, DARK, 0.27, 0, 0).rotateZ(-Math.PI / 2)); // boom out to the feed
  dish.add(...emitter(0.07, 0.16, 0.55));
  root.add(turret);
  return setRig(root, { turret, ...mounted('haloTruck', root, turret, [dish]) });
});

// Lumen's super unit: a tall truncated pyramid of pale stone and metal striding on four short,
// thick legs, a band of the side's colour round its middle, and on its flat top a turning
// capstone with the great lens set deep in its face.
registerModel('sunspire', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  const HIP = 1.0; // everything below is placed at its height above the ground, less HIP
  body.position.y = HIP;
  root.add(body);
  body.add(box(3.1, 0.4, 2.7, METAL, 0, 0.82 - HIP, 0)); // deck
  const pyramid = cylinder(0.85, 1.7, 3.1, 4, primary, 0, 2.58 - HIP, 0);
  pyramid.rotation.y = Math.PI / 4;
  body.add(pyramid);
  const band = cylinder(1.33, 1.36, 0.22, 4, secondary, 0, 2.5 - HIP, 0);
  band.rotation.y = Math.PI / 4;
  body.add(band);
  // Light leaking from slits in each face, from whatever burns inside.
  for (let k = 0; k < 4; k++) {
    const a = (k * Math.PI) / 2;
    const frame = box(0.06, 0.8, 0.2, DARK, Math.cos(a) * 1.04, 1.85 - HIP, -Math.sin(a) * 1.04);
    frame.rotation.y = a;
    body.add(frame);
    const slit = glowBox(0.06, 0.66, 0.08, LENS);
    slit.position.set(Math.cos(a) * 1.05, 1.85 - HIP, -Math.sin(a) * 1.05);
    slit.rotation.y = a;
    body.add(slit);
  }
  const turret = new THREE.Group();
  turret.position.set(0, 4.14 - HIP, 0);
  turret.add(box(1.25, 0.55, 1.25, METAL, 0, 0.3, 0)); // capstone
  turret.add(box(0.95, 0.12, 0.95, secondary, -0.05, 0.63, 0));
  turret.add(...emitter(0.4, 0.3, 0.9, 0.32, 0));
  body.add(turret);
  // Four legs at the deck's corners, stepping in diagonal pairs.
  const legs = [
    [1.45, -1.25],
    [1.45, 1.25],
    [-1.45, 1.25],
    [-1.45, -1.25],
  ].map(([x, z]) => {
    const leg = makeLeg(0.52, 0.5, 0.48, METAL, DARK);
    leg.hip.position.set(x, 1.04 - HIP, z);
    body.add(leg.hip);
    return leg;
  });
  return setRig(root, { turret, ...walker(legs, body, 1.1, 0.25), ...mounted('sunspire', root, turret) });
});

// Rime: a tank with ice crystals along its hull.
registerModel('shardTank', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...tracks(2.2, 0.4, 0.45, 0.58));
  root.add(box(2.0, 0.45, 1.06, primary, 0, 0.6, 0));
  root.add(box(0.45, 0.22, 1.12, secondary, 0.8, 0.48, 0)); // glacis
  for (const z of [-0.35, 0.35]) {
    const shard = box(0.18, 0.35, 0.18, ICE, -0.7, 0.92, z);
    shard.rotation.x = z * 0.9;
    root.add(shard);
  }
  const turret = new THREE.Group();
  turret.position.set(-0.1, 0.83, 0);
  turret.add(box(1.0, 0.4, 0.85, primary, 0, 0.2, 0));
  turret.add(box(0.45, 0.12, 0.6, ICE, -0.2, 0.45, 0));
  const gun = barrelPivot('shardTank', turret);
  gun.add(box(1.3, 0.14, 0.14, DARK, 0.65, 0, 0));
  root.add(turret);
  return setRig(root, { turret, ...mounted('shardTank', root, turret, [gun]) });
});

// Rime: a truck with a coolant tank and a frost mortar on the back.
registerModel('freezerTruck', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...wheels([-0.7, 0, 0.7], 0.44, 0.42));
  root.add(box(2.0, 0.25, 0.85, METAL, 0, 0.5, 0));
  root.add(box(0.6, 0.6, 0.82, primary, 0.68, 0.9, 0)); // cab
  root.add(box(0.06, 0.26, 0.62, GLASS, 1.01, 1.02, 0));
  const tank = cylinder(0.3, 0.3, 0.65, 8, ICE, -0.02, 0.92, 0); // coolant tank, lying along the bed
  tank.rotation.z = Math.PI / 2;
  root.add(tank);
  const turret = new THREE.Group();
  turret.position.set(-0.7, 0.62, 0);
  turret.add(box(0.45, 0.2, 0.45, secondary, 0, 0.1, 0));
  // A cheek either side and a pin through them that the mortar tips on.
  for (const z of [-0.14, 0.14]) turret.add(box(0.2, 0.24, 0.04, METAL, 0.05, 0.3, z));
  const pin = cylinder(0.05, 0.05, 0.34, 6, DARK, 0.05, 0.36, 0);
  pin.rotation.x = Math.PI / 2;
  turret.add(pin);
  const tube = barrelPivot('freezerTruck', turret);
  // Held a little behind its middle, its back end clearing the base when it rests tipped up.
  tube.add(box(0.72, 0.22, 0.22, DARK, 0.3, 0, 0));
  root.add(turret);
  return setRig(root, { turret, ...mounted('freezerTruck', root, turret, [tube]) });
});

// Rime's super: a banded coolant tank across its back, one heavy shard cannon crusted with ice
// at the muzzle, and a small cockpit head on its left shoulder wearing two ice "ears".
registerModel('glacier', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 2.9;
  root.add(body);
  const sized = sizeBody('glacier', body);
  body.add(box(1.4, 0.65, 1.7, METAL, 0, 0.05, 0)); // pelvis, up into the torso
  const turret = new THREE.Group();
  turret.position.y = 0.35;
  turret.add(box(1.9, 1.2, 1.9, primary, 0.1, 0.6, 0));
  turret.add(cylinder(0.65, 0.65, 2.3, 10, ICE, -0.8, 1.4, 0).rotateX(Math.PI / 2)); // coolant tank
  for (const z of [-0.8, 0, 0.8]) turret.add(cylinder(0.68, 0.68, 0.12, 10, METAL, -0.8, 1.4, z).rotateX(Math.PI / 2));
  turret.add(box(0.6, 0.45, 0.6, secondary, 0.6, 1.42, -0.6)); // cockpit head
  turret.add(box(0.1, 0.18, 0.45, GLASS, 0.92, 1.45, -0.6));
  for (const dz of [-0.16, 0.16]) {
    const ear = box(0.14, 0.42, 0.14, ICE, 0.5, 1.8, -0.6 + dz);
    ear.rotation.x = Math.sign(dz) * 0.45;
    turret.add(ear);
  }
  turret.add(box(0.7, 0.6, 0.7, secondary, 1.1, 0.6, 0.15)); // gun housing
  turret.add(box(1.8, 0.34, 0.34, DARK, 2.0, 0.6, 0.15)); // shard cannon
  for (const [y, z, r] of [[0.25, 0, 0.3], [-0.2, 0.15, -0.4], [0.1, -0.2, 0.8]]) {
    const ice = box(0.3, 0.25, 0.25, ICE, 2.82, 0.6 + y * 0.7, 0.15 + z * 0.7);
    ice.rotation.set(r, 0, r);
    turret.add(ice);
  }
  for (const side of [-1, 1]) turret.add(box(0.6, 0.7, 0.4, secondary, 0.1, 0.55, side * 1.1)); // shoulders
  body.add(turret);
  const legs = [-1, 1].map((side) => {
    const leg = armouredLeg(1.45, 1.45, 0.48, { guard: secondary });
    leg.hip.position.set(0, -0.1, side * 0.7);
    body.add(leg.hip);
    return leg;
  });
  return setRig(root, { turret, ...walker(legs, body, 1.8 * sized.k, 0.3), ...mountedSized('glacier', turret, sized.k) });
});

const BLADE = 0xc8ccd2;

/** A gun on a mount of its own (see UnitDef.mounts): a turret group at the mount's point, for the rig's `mounts`. */
export function ownMount(root: THREE.Object3D, key: string, build: (turret: THREE.Group) => void, barrels?: (pivot: THREE.Group) => void): { turret: THREE.Group; barrels?: THREE.Object3D[]; rides?: boolean } {
  const mount = mountOf(key);
  if (!mount) throw new Error(`No mount for "${key}"`);
  const turret = new THREE.Group();
  turret.position.set(...mount.turret);
  build(turret);
  // With a pivot, the barrels pitch on it and the muzzles ride on them (see Mount.pivot).
  const pivot = mount.pivot && barrels ? barrelPivot(key, turret) : null;
  if (pivot) barrels!(pivot);
  for (const [x, y, z] of mount.muzzles) {
    const m = new THREE.Object3D();
    m.name = 'muzzle';
    m.position.set(x, y, z);
    (pivot ?? turret).add(m);
  }
  root.add(turret);
  const rides = mount.rides ? { rides: true } : {};
  return pivot ? { turret, barrels: [pivot], ...rides } : { turret, ...rides };
}

// Breacher's van: an armoured box van on four wheels, a rear door for its squad, a shotgun on a roof pintle.
registerModel('breacherVan', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...wheels([-0.6, 0.6], 0.42, 0.46));
  root.add(box(1.9, 0.25, 0.9, METAL, 0, 0.5, 0)); // chassis
  root.add(box(1.32, 0.62, 0.92, primary, -0.31, 0.92, 0)); // box body
  root.add(box(0.55, 0.5, 0.88, primary, 0.62, 0.86, 0)); // cab
  root.add(box(0.06, 0.2, 0.7, GLASS, 0.9, 0.98, 0));
  root.add(box(0.06, 0.45, 0.5, DARK, -0.96, 0.88, 0)); // rear door
  root.add(box(1.28, 0.1, 0.94, secondary, -0.3, 1.0, 0)); // stripe
  root.add(box(0.4, 0.06, 0.95, secondary, 0.95, 0.62, 0)); // ram bar
  // A little armoured gun position on the roof: a ring, a gun shield, and the shotgun on its cradle.
  const turret = new THREE.Group();
  turret.position.set(-0.2, 1.22, 0);
  turret.add(cylinder(0.24, 0.26, 0.1, 10, METAL, 0, 0.02, 0)); // ring
  turret.add(box(0.12, 0.3, 0.12, DARK, -0.02, 0.17, 0)); // cradle post
  turret.add(box(0.06, 0.4, 0.46, secondary, 0.17, 0.25, 0)); // gun shield
  for (const side of [-1, 1]) turret.add(box(0.16, 0.34, 0.05, secondary, 0.08, 0.22, side * 0.21)); // its wings
  const gun = barrelPivot('breacherVan', turret);
  gun.add(box(0.36, 0.16, 0.14, DARK, 0.0, 0, 0)); // receiver
  gun.add(box(0.5, 0.1, 0.1, DARK, 0.47, 0, 0)); // barrel
  gun.add(box(0.12, 0.08, 0.08, METAL, 0.3, -0.09, 0)); // pump
  gun.add(box(0.12, 0.16, 0.13, METAL, -0.04, -0.14, 0)); // drum
  root.add(turret);
  return setRig(root, { turret, ...mounted('breacherVan', root, turret, [gun]) });
});

// Breacher's shotgun tank: a battle tank's hull with a short, wide scattergun, and a short thin cannon
// off to one side of the turret roof.
registerModel('shotgunTank', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...tracks(2.3, 0.4, 0.45, 0.6));
  root.add(box(2.1, 0.45, 1.1, primary, 0, 0.6, 0));
  root.add(box(0.5, 0.25, 1.16, secondary, 0.85, 0.5, 0));
  const turret = new THREE.Group();
  turret.position.set(-0.1, 0.83, 0);
  turret.add(box(1.0, 0.42, 0.9, primary, 0, 0.21, 0));
  turret.add(box(0.5, 0.1, 0.7, secondary, -0.15, 0.46, 0));
  const gun = barrelPivot('shotgunTank', turret);
  gun.add(box(0.75, 0.24, 0.3, DARK, 0.625, 0, 0)); // the wide barrel
  gun.add(box(0.36, 0.3, 0.36, METAL, 0.12, 0, 0)); // its collar
  root.add(turret);
  const cannon = ownMount(root, 'shotgunTank#cannon', (t) => {
    t.add(box(0.3, 0.26, 0.26, METAL, 0, 0, 0));
    t.add(box(0.9, 0.08, 0.08, DARK, 0.6, 0, 0));
  });
  turret.add(cannon.turret);
  cannon.turret.position.sub(turret.position);
  return setRig(root, { turret, ...mounted('shotgunTank', root, turret, [gun]), mounts: [cannon] });
});

// Breacher's shield walker: two legs, a riot shield as tall as itself held out in front on a bracket,
// a shotgun arm through the shield's gun port, and a short cannon over its left shoulder.
registerModel('shieldWalker', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 1.5;
  root.add(body);
  body.add(box(0.9, 0.6, 1.0, METAL, 0, 0, 0)); // hips
  body.add(box(0.25, 0.2, 0.3, METAL, 0.5, 0.15, 0)); // the shield's bracket
  const shield = new THREE.Group();
  shield.position.set(0.62, 0.3, 0);
  const whole = new THREE.Group();
  whole.add(box(0.12, 1.5, 1.5, secondary, 0, 0, 0));
  whole.add(box(0.14, 0.2, 1.3, primary, 0, 0.55, 0)); // its band
  whole.add(box(0.14, 0.26, 0.26, DARK, 0, 0.1, 0.5)); // gun port
  shield.add(whole);
  // Battered, once it's taken half of what it can: a corner knocked off the top and a crack down from it.
  const battered = new THREE.Group();
  battered.add(box(0.11, 1.08, 1.48, secondary, 0, -0.2, 0));
  battered.add(box(0.1, 0.59, 0.96, secondary, 0, 0.445, -0.25));
  battered.add(box(0.13, 0.18, 0.86, primary, 0, 0.55, -0.29)); // what's left of the band
  battered.add(box(0.15, 0.25, 0.25, DARK, 0, 0.1, 0.5)); // gun port
  battered.add(box(0.135, 0.36, 0.05, DARK, 0, 0.2, 0.2).rotateX(0.5)); // the crack
  battered.add(box(0.135, 0.32, 0.05, DARK, 0, -0.07, 0.12).rotateX(-0.4));
  battered.add(box(0.135, 0.3, 0.05, DARK, 0, -0.32, 0.17).rotateX(0.6));
  battered.visible = false;
  shield.add(battered);
  body.add(shield);
  const turret = new THREE.Group();
  turret.position.y = 0.3;
  turret.add(box(1.1, 0.8, 1.1, primary, -0.05, 0.35, 0)); // torso
  turret.add(box(0.4, 0.3, 0.5, secondary, 0.25, 0.85, 0)); // head
  turret.add(box(0.06, 0.1, 0.36, GLASS, 0.46, 0.88, 0));
  turret.add(box(0.5, 0.3, 0.3, METAL, 0.45, 0.3, 0.5)); // shotgun arm
  const gun = barrelPivot('shieldWalker', turret);
  gun.add(box(0.7, 0.2, 0.24, DARK, 0.35, 0, 0)); // its barrel
  body.add(turret);
  const legs = [-1, 1].map((side) => {
    const leg = armouredLeg(0.75, 0.75, 0.24, { guard: secondary });
    leg.hip.position.set(0, 0, side * 0.36);
    body.add(leg.hip);
    return leg;
  });
  // The cannon rides on the torso, up on a post clear of the head.
  const cannon = ownMount(root, 'shieldWalker#cannon', (t) => {
    t.add(box(0.2, 0.3, 0.2, METAL, 0, -0.3, 0)); // post
    t.add(box(0.36, 0.3, 0.32, METAL, 0, 0, 0));
    t.add(box(1.0, 0.08, 0.08, DARK, 0.65, 0.06, 0));
  });
  turret.add(cannon.turret);
  cannon.turret.position.y -= body.position.y + turret.position.y;
  return setRig(root, {
    turret,
    ...walker(legs, body, 0.9, 0.45),
    ...mounted('shieldWalker', root, turret, [gun]),
    mounts: [cannon],
    parts(hp, defs) {
      // The shield cracks past half spent and is gone once broken.
      const share = hp[0] / (defs[0].hp ?? 1);
      whole.visible = share >= 0.5;
      battered.visible = share > 0 && share < 0.5;
    },
  });
});

// Breacher's super unit, the Magistrate: a broad walker with one great shotgun down its right arm
// and a cannon over its left shoulder.
registerModel('magistrate', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 2.5;
  root.add(body);
  body.add(box(1.3, 0.9, 1.7, METAL, 0, 0, 0)); // hips
  const turret = new THREE.Group();
  turret.position.y = 0.45;
  turret.add(box(1.8, 1.4, 1.9, primary, -0.1, 0.65, 0)); // torso
  turret.add(box(0.2, 1.0, 1.5, secondary, 0.82, 0.65, 0)); // chest plate
  turret.add(box(0.6, 0.45, 0.7, secondary, 0.35, 1.55, 0)); // head
  turret.add(box(0.06, 0.12, 0.5, GLASS, 0.66, 1.58, 0));
  turret.add(box(1.2, 0.6, 0.6, METAL, 0.6, 0.35, 0.95)); // great shotgun's breech, on the right arm
  const gun = barrelPivot('magistrate', turret);
  gun.add(box(1.3, 0.38, 0.46, DARK, 1.15, 0, 0)); // its wide barrel
  turret.add(box(0.7, 0.5, 0.5, METAL, 0.1, 0.3, -1.1)); // left arm
  body.add(turret);
  const legs = [-1, 1].map((side) => {
    const leg = armouredLeg(1.2, 1.2, 0.5, { guard: secondary });
    leg.hip.position.set(0, 0, side * 0.55);
    body.add(leg.hip);
    return leg;
  });
  // The cannon rides on the torso, up on a post clear of the head.
  const cannon = ownMount(root, 'magistrate#cannon', (t) => {
    t.add(box(0.3, 0.4, 0.3, METAL, 0, -0.4, 0)); // post
    t.add(box(0.6, 0.5, 0.6, METAL, 0, 0, 0));
    t.add(box(1.6, 0.16, 0.16, DARK, 1.1, 0.08, 0));
  });
  turret.add(cannon.turret);
  cannon.turret.position.y -= body.position.y + turret.position.y;
  return setRig(root, {
    turret,
    ...walker(legs, body, 1.5, 0.32),
    ...mounted('magistrate', root, turret, [gun]),
    mounts: [cannon],
  });
});

// Armsmaster's rail skiff: a slim hover hull on four glowing lift pads, with a long twin-rail gun
// on a low turret, a glowing coil running down between the rails.
registerModel('railSkiff', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const hull = new THREE.Group();
  root.add(hull);
  for (const x of [-0.55, 0.55]) {
    for (const z of [-0.4, 0.4]) {
      hull.add(box(0.45, 0.14, 0.3, METAL, x, 0.27, z)); // lift pad
      const glow = glowBox(0.36, 0.04, 0.22, 0x7adcff);
      glow.position.set(x, 0.18, z);
      hull.add(glow);
    }
  }
  hull.add(box(1.7, 0.32, 0.8, primary, 0, 0.5, 0)); // hull
  hull.add(box(0.4, 0.22, 0.7, primary, 1.0, 0.45, 0)); // nose
  hull.add(box(1.2, 0.08, 0.5, secondary, -0.2, 0.69, 0)); // spine plate
  const turret = new THREE.Group();
  turret.position.set(-0.2, 0.68, 0);
  turret.add(box(0.6, 0.24, 0.54, secondary, 0, 0.09, 0));
  const gun = barrelPivot('railSkiff', turret);
  gun.add(box(0.4, 0.2, 0.26, METAL, 0.15, 0, 0)); // coil housing
  gun.add(box(0.12, 0.08, 0.24, METAL, 1.74, 0, 0)); // muzzle bridge across the rails
  for (const z of [-0.08, 0.08]) gun.add(box(1.78, 0.05, 0.06, DARK, 0.89, 0, z)); // rails
  {
    const coil = glowBox(0.9, 0.03, 0.07, 0x7adcff);
    coil.position.set(0.75, 0, 0);
    gun.add(coil);
  }
  hull.add(turret);
  return setRig(root, { turret, ...mounted('railSkiff', root, turret, [gun]), animate: bob(hull, 0.05, 0.02) });
});

// Armsmaster's agrav APC: a long armoured hover hull on four glowing lift pads, a troop door
// at the back, and a twin autocannon turret up front.
registerModel('agravApc', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const hull = new THREE.Group();
  root.add(hull);
  for (const x of [-0.75, 0.75]) {
    for (const z of [-0.55, 0.55]) {
      hull.add(box(0.6, 0.18, 0.38, METAL, x, 0.28, z)); // lift pad
      {
        const glow = glowBox(0.5, 0.04, 0.3, 0x7adcff);
        glow.position.set(x, 0.17, z);
        hull.add(glow);
      }
    }
  }
  hull.add(box(2.3, 0.5, 1.3, primary, 0, 0.6, 0));
  hull.add(box(0.5, 0.36, 1.2, primary, 1.25, 0.5, 0)); // sloped nose
  hull.add(box(1.5, 0.22, 1.1, secondary, -0.25, 0.94, 0)); // roof plate
  hull.add(box(0.06, 0.4, 0.7, DARK, -1.16, 0.62, 0)); // troop door
  for (const side of [-1, 1]) hull.add(box(1.6, 0.12, 0.06, secondary, 0, 0.52, side * 0.66)); // side stripe
  const turret = new THREE.Group();
  turret.position.set(0.15, 1.02, 0);
  turret.add(box(0.75, 0.3, 0.6, secondary, 0, 0.12, 0));
  turret.add(box(0.12, 0.1, 0.36, 0x7adcff, 0.3, 0.2, 0)); // sight
  const guns = barrelPivot('agravApc', turret);
  for (const z of [-0.13, 0.13]) guns.add(box(0.85, 0.08, 0.08, DARK, 0.625, 0, z));
  guns.add(box(0.5, 0.16, 0.4, METAL, 0.15, 0, 0)); // breech
  hull.add(turret);
  return setRig(root, { turret, ...mounted('agravApc', root, turret, [guns]), animate: bob(hull, 0.05, 0.02) });
});

// Armsmaster's dropship: a broad cargo body on two jet pods, a ramp at the back, a door gun under the nose.
registerModel('dropship', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(box(2.4, 0.7, 1.1, primary, 0, 0.3, 0)); // cargo body
  root.add(box(0.6, 0.5, 0.9, primary, 1.45, 0.25, 0)); // nose
  root.add(box(0.3, 0.25, 0.8, GLASS, 1.58, 0.45, 0)); // canopy
  root.add(box(0.08, 0.5, 0.9, DARK, -1.22, 0.25, 0)); // rear ramp
  root.add(box(1.4, 0.12, 1.2, secondary, -0.2, 0.72, 0)); // spine
  root.add(box(0.5, 0.5, 0.08, secondary, -1.0, 0.95, 0)); // tail fin
  for (const side of [-1, 1]) {
    root.add(box(0.8, 0.1, 0.5, primary, 0, 0.45, side * 0.8)); // wing stub
    root.add(box(0.9, 0.36, 0.36, METAL, 0.1, 0.45, side * 1.2)); // jet pod
    const glow = glowBox(0.3, 0.06, 0.26, 0x7adcff); // its glow
    glow.position.set(0.05, 0.25, side * 1.2);
    root.add(glow);
  }
  const turret = new THREE.Group();
  turret.position.set(1.25, -0.05, 0);
  turret.add(box(0.26, 0.2, 0.26, METAL, 0, 0.1, 0));
  turret.add(box(0.36, 0.07, 0.07, DARK, 0.22, 0, 0));
  root.add(turret);
  return setRig(root, { turret, ...mounted('dropship', root, turret), bank: 0.3, flies: true });
});

// Armsmaster's super unit, the Paragon: a giant power suit with a great halberd in its right hand,
// a cannon on its left shoulder and a rocket pod on its right, both carried round with the torso.
registerModel('paragon', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 2.4;
  root.add(body);
  body.add(box(1.0, 0.8, 1.4, METAL, 0, 0, 0)); // hips
  const turret = new THREE.Group();
  turret.position.y = 0.35;
  turret.add(box(1.3, 1.35, 1.6, primary, 0, 0.7, 0)); // torso
  turret.add(box(0.2, 0.8, 1.2, secondary, 0.66, 0.7, 0)); // chest plate
  turret.add(box(0.55, 0.5, 0.6, secondary, 0.2, 1.62, 0)); // helmet
  turret.add(box(0.06, 0.12, 0.45, 0x7adcff, 0.49, 1.65, 0)); // visor
  for (const side of [-1, 1]) turret.add(box(0.8, 0.45, 0.6, secondary, 0, 1.3, side * 1.05)); // pauldrons
  // The halberd arm hangs from the right pauldron; the weapon is held forward, the axe blade hanging
  // down off the head of the shaft and running on into the spike.
  const arm = new THREE.Group();
  arm.position.set(0.1, 1.05, -1.0);
  arm.add(box(0.35, 0.95, 0.35, METAL, 0, -0.35, 0));
  arm.add(box(0.45, 0.45, 0.45, primary, 0.2, -0.8, 0)); // gauntlet
  arm.add(box(3.1, 0.1, 0.1, 0x6a6f78, 1.0, -0.8, 0)); // shaft
  arm.add(box(0.6, 0.62, 0.06, BLADE, 2.2, -1.04, 0)); // axe blade, hanging down
  arm.add(box(0.55, 0.08, 0.08, BLADE, 2.7, -0.8, 0)); // spike, out of the blade's top
  turret.add(arm);
  turret.add(box(0.35, 0.95, 0.35, METAL, 0.1, 0.7, 1.1)); // left arm
  body.add(turret);
  const legs = [-1, 1].map((side) => {
    const leg = armouredLeg(1.15, 1.15, 0.4, { guard: secondary });
    leg.hip.position.set(0, 0, side * 0.45);
    body.add(leg.hip);
    return leg;
  });
  // The shoulder guns ride on the torso and turn on their own on top of it.
  const cannon = ownMount(root, 'paragon#cannon', (t) => {
    t.add(box(0.3, 0.32, 0.3, METAL, 0, -0.37, 0)); // its post on the pauldron
    t.add(box(0.5, 0.45, 0.5, primary, 0, 0, 0));
    t.add(box(0.9, 0.16, 0.16, DARK, 0.65, 0, 0));
  });
  const rack = ownMount(root, 'paragon#rockets', (t) => {
    t.add(box(0.7, 0.5, 0.9, secondary, 0, 0, 0));
    for (const z of [-0.2, 0.2]) t.add(box(0.05, 0.3, 0.3, DARK, 0.36, 0.05, z));
  });
  for (const m of [cannon, rack]) {
    turret.add(m.turret);
    m.turret.position.y -= body.position.y + turret.position.y;
  }
  return setRig(root, {
    turret,
    ...walker(legs, body, 1.4, 0.35),
    ...mounted('paragon', root, turret),
    mounts: [cannon, rack],
    // The halberd sweeps across in front of it.
    strike(k) {
      arm.rotation.y = Math.sin(Math.PI * k) * 0.9;
    },
  });
});

// Sabre: a light two-legged mech with a blade down its right arm and a cannon on its left.
registerModel('duelist', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 1.2;
  root.add(body);
  const turret = new THREE.Group();
  turret.add(box(0.78, 0.44, 0.6, primary, 0, 0.08, 0));
  turret.add(box(0.24, 0.18, 0.4, GLASS, 0.35, 0.17, 0));
  turret.add(box(0.44, 0.1, 0.66, secondary, -0.13, 0.26, 0));
  const arm = new THREE.Group();
  arm.position.set(0.17, 0, -0.36);
  arm.add(box(0.26, 0.18, 0.18, METAL, 0, 0, 0));
  arm.add(box(0.96, 0.06, 0.14, BLADE, 0.48, 0, 0));
  turret.add(arm);
  body.add(turret);
  const legs = [-1, 1].map((side) => {
    const leg = makeLeg(0.58, 0.62, 0.12, METAL, DARK);
    leg.hip.position.set(-0.05, -0.05, side * 0.22);
    body.add(leg.hip);
    return leg;
  });
  // An arm cannon on its left, opposite the blade: it swings on its own shoulder, and bobs with the body as it walks.
  const gun = ownMount(root, 'duelist#gun', (t) => {
    t.add(box(0.19, 0.17, 0.17, METAL, 0, 0, 0));
    t.add(box(0.31, 0.12, 0.12, secondary, 0.145, -0.01, 0.005));
    t.add(box(0.26, 0.08, 0.08, DARK, 0.38, 0, 0));
  });
  body.add(gun.turret);
  gun.turret.position.y -= body.position.y;
  return setRig(root, {
    turret,
    ...walker(legs, body, 0.75, 0.55),
    ...mounted('duelist', root, turret),
    mounts: [gun],
    // The blade sweeps across in front of it.
    strike(k) {
      arm.rotation.y = Math.sin(Math.PI * k) * 1.3;
    },
  });
});

// Sabre: a heavy tank whose turret carries a great axe arm, and a machine gun in the hull.
registerModel('reaver', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...tracks(2.8, 0.5, 0.55, 0.75));
  root.add(box(2.6, 0.55, 1.4, primary, 0, 0.75, 0));
  root.add(box(0.56, 0.3, 1.46, secondary, 1.1, 0.62, 0)); // ram plate
  const turret = new THREE.Group();
  turret.position.set(-0.15, 1.03, 0);
  turret.add(box(1.2, 0.48, 1.08, primary, 0, 0.24, 0));
  turret.add(box(0.58, 0.14, 0.8, secondary, -0.28, 0.55, 0));
  // The arm swings across in front of the turret as it strikes; at rest it points straight ahead.
  const arm = new THREE.Group();
  arm.position.set(0.4, 0.32, 0);
  arm.add(box(0.42, 0.34, 0.42, METAL, 0, 0, 0)); // shoulder
  arm.add(box(1.6, 0.18, 0.18, METAL, 0.98, 0, 0));
  arm.add(box(0.7, 0.07, 0.46, BLADE, 2.07, 0, 0.15)); // the axe head
  arm.add(box(0.4, 0.06, 0.26, BLADE, 2.18, 0.01, -0.2));
  turret.add(arm);
  root.add(turret);
  const mg = ownMount(root, 'reaver#mg', (t) => {
    t.add(box(0.26, 0.2, 0.2, DARK, 0.08, 0.0, 0));
    t.add(box(0.4, 0.06, 0.06, DARK, 0.3, 0.1, 0));
  });
  return setRig(root, {
    turret,
    ...mounted('reaver', root, turret),
    mounts: [mg],
    // The arm sweeps across from one side to the other.
    strike(k) {
      arm.rotation.y = Math.cos(Math.PI * k) * 1.1 * Math.sin(Math.PI * k) * 2;
    },
  });
});

// Sabre's super: a hunched brawler with long arms and big fists, a level head looking ahead, short
// thick legs, and a rocket rack riding on its back.
registerModel('colossus', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 2.35;
  root.add(body);
  body.add(box(1.4, 0.55, 1.8, METAL, 0, 0, 0));
  const turret = new THREE.Group();
  turret.position.y = 0.35;
  // Everything above the hips leans forward a little; the head is set back level.
  const hunch = new THREE.Group();
  hunch.rotation.z = -0.12;
  turret.add(hunch);
  hunch.add(box(1.8, 1.4, 2.3, primary, 0, 0.7, 0));
  hunch.add(box(1.3, 0.25, 2.35, secondary, -0.2, 1.5, 0));
  const head = new THREE.Group();
  head.position.set(0.95, 1.15, 0);
  head.rotation.z = 0.12;
  head.add(box(0.65, 0.5, 0.75, secondary, 0, 0, 0));
  head.add(box(0.08, 0.16, 0.55, GLASS, 0.33, 0.05, 0));
  hunch.add(head);
  const fists = new THREE.Group();
  const arms: THREE.Group[] = [];
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arms.push(arm);
    arm.position.set(0.25, 1.1, side * 1.5);
    arm.rotation.z = 0.15;
    arm.add(box(0.75, 0.75, 0.75, secondary, 0, 0, 0)); // shoulder
    arm.add(box(0.45, 1.4, 0.45, METAL, 0.05, -0.9, 0));
    arm.add(box(1.0, 0.9, 0.9, STEEL, 0.1, -1.95, 0)); // fist
    fists.add(arm);
  }
  hunch.add(fists);
  body.add(turret);
  const legs = [-1, 1].map((side) => {
    const leg = armouredLeg(1.05, 1.05, 0.6, {});
    leg.hip.position.set(0, -0.1, side * 0.75);
    body.add(leg.hip);
    return leg;
  });
  const rack = ownMount(root, 'colossus#rockets', (t) => {
    t.add(box(0.6, 0.3, 0.6, DARK, 0, 0.05, 0)); // set down into its back
    t.add(box(0.9, 0.5, 1.0, secondary, 0.1, 0.45, 0));
    for (const z of [-0.25, 0.25]) t.add(box(0.05, 0.36, 0.36, DARK, 0.585, 0.45, z));
  });
  // On its back: it bobs with the body as it walks, and comes down with it when it falls.
  body.add(rack.turret);
  rack.turret.position.y -= body.position.y;
  return setRig(root, {
    turret,
    ...walker(legs, body, 1.6, 0.3),
    ...mounted('colossus', root, turret),
    mounts: [rack],
    // The arms swing up round the shoulders, then slam the fists down.
    strike(k) {
      const up = k < 0.6 ? Math.sin((k / 0.6) * (Math.PI / 2)) : 1 - ((k - 0.6) / 0.4) * ((k - 0.6) / 0.4);
      for (const arm of arms) arm.rotation.z = 0.15 + up * 2.2;
    },
  });
});

/** Cipher's signal glow. */
const SIGNAL = 0x6ab8aa;

// Cipher: a boxy van with a hacking dish on its roof and a pintle gun up front.
registerModel('hackVan', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...wheels([-0.6, 0.6], 0.46, 0.44));
  root.add(box(1.9, 0.2, 0.84, METAL, 0, 0.45, 0)); // chassis
  root.add(box(1.95, 0.72, 0.9, primary, -0.05, 0.86, 0)); // van body
  root.add(box(1.97, 0.1, 0.92, secondary, -0.05, 0.78, 0)); // stripe
  root.add(box(0.06, 0.3, 0.72, GLASS, 0.94, 1.0, 0)); // windscreen
  root.add(box(0.5, 0.06, 0.6, DARK, -0.4, 1.25, 0)); // roof plate
  const turret = new THREE.Group();
  turret.position.set(-0.4, 1.28, 0);
  turret.add(cylinder(0.1, 0.12, 0.26, 6, DARK, 0, 0.13, 0));
  // A yoke on the post, and a pin through it that the dish tips on.
  turret.add(box(0.1, 0.04, 0.3, METAL, 0, 0.27, 0));
  for (const z of [-0.13, 0.13]) turret.add(box(0.12, 0.2, 0.03, METAL, 0, 0.32, z));
  const pin = cylinder(0.045, 0.045, 0.32, 6, DARK, 0, 0.3, 0);
  pin.rotation.x = Math.PI / 2;
  turret.add(pin);
  const dish = barrelPivot('hackVan', turret);
  dish.add(cylinder(0.42, 0.08, 0.16, 10, secondary, 0.12, 0, 0).rotateZ(-Math.PI / 2));
  dish.add(box(0.2, 0.03, 0.03, DARK, 0.22, 0, 0)); // the strut out to its glowing feed
  const core = glowBox(0.12, 0.12, 0.12, SIGNAL);
  core.position.set(0.3, 0, 0);
  dish.add(core);
  root.add(turret);
  // A pintle gun on a ring mount, with a gun shield, like the dome truck's.
  const gun = ownMount(root, 'hackVan#gun', (t) => {
    t.add(cylinder(0.2, 0.24, 0.1, 8, METAL, 0, 0.04, 0)); // ring mount
    t.add(box(0.1, 0.18, 0.1, DARK, 0, 0.17, 0));
    t.add(box(0.3, 0.15, 0.17, DARK, 0.03, 0.27, 0)); // receiver
    t.add(box(0.04, 0.2, 0.32, secondary, 0.21, 0.32, 0)); // gun shield
    t.add(box(0.58, 0.07, 0.07, DARK, 0.26, 0.26, 0));
  });
  return setRig(root, { turret, ...mounted('hackVan', root, turret, [dish]), mounts: [gun] });
});


// Cipher: a walker with twin guns and a jamming mast whose rings pulse.
registerModel('jammer', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 1.6;
  root.add(body);
  const turret = new THREE.Group();
  turret.add(box(1.0, 0.55, 0.8, primary, 0, 0.1, 0));
  turret.add(box(0.3, 0.2, 0.5, GLASS, 0.45, 0.22, 0));
  for (const side of [-1, 1]) turret.add(box(0.8, 0.1, 0.1, DARK, 0.55, -0.05, side * 0.42));
  turret.add(box(0.12, 1.1, 0.12, METAL, -0.3, 0.9, 0)); // the mast
  const rings: THREE.Object3D[] = [];
  for (const y of [0.75, 1.05, 1.35]) {
    const ring = glowBox(0.36, 0.06, 0.36, SIGNAL);
    ring.position.set(-0.3, y, 0);
    turret.add(ring);
    rings.push(ring);
  }
  turret.add(box(0.6, 0.12, 0.86, secondary, -0.05, 0.43, 0));
  body.add(turret);
  const legs = [-1, 1].map((side) => {
    const leg = makeLeg(0.78, 0.82, 0.18, METAL, DARK);
    leg.hip.position.set(-0.05, -0.05, side * 0.3);
    body.add(leg.hip);
    return leg;
  });
  const walk = walker(legs, body, 0.9, 0.5);
  let t = Math.random() * 3;
  return setRig(root, {
    turret,
    ...walk,
    ...mounted('jammer', root, turret),
    animate(state) {
      walk.animate?.(state);
      // The rings pulse in turn, up the mast.
      t += state.dt;
      rings.forEach((r, i) => r.scale.setScalar(1 + 0.25 * Math.max(0, Math.sin(t * 4 - i * 1.2))));
    },
  });
});

// Cipher's super: a slim torso with a tall server rack on its back, rows of signal lights down its
// sides and an antenna at its back corner, the hack dish on top, and small twin cannons low down.
registerModel('overmind', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 2.8;
  root.add(body);
  body.add(box(1.2, 0.57, 1.4, METAL, 0, 0.035, 0)); // pelvis, up into the torso
  const turret = new THREE.Group();
  turret.position.y = 0.3;
  turret.add(box(1.4, 1.1, 1.5, primary, 0.2, 0.55, 0));
  turret.add(box(0.08, 0.22, 1.0, GLASS, 0.91, 0.8, 0));
  turret.add(box(1.1, 1.9, 1.6, secondary, -0.9, 0.95, 0)); // server rack
  for (let i = 0; i < 3; i++) {
    for (const side of [-1, 1]) {
      const light = glowBox(0.7, 0.07, 0.04, SIGNAL);
      light.position.set(-0.9, 0.5 + i * 0.45, side * 0.82);
      turret.add(light);
    }
  }
  turret.add(box(0.06, 1.2, 0.06, DARK, -1.38, 2.5, -0.72)); // antenna
  for (const side of [-1, 1]) {
    turret.add(box(0.4, 0.35, 0.3, secondary, 0.4, 0.2, side * 0.9));
    turret.add(box(1.0, 0.16, 0.16, DARK, 0.9, 0.2, side * 0.9)); // cannons
  }
  body.add(turret);
  const legs = [-1, 1].map((side) => {
    const leg = makeLeg(1.4, 1.4, 0.42, METAL, DARK);
    leg.hip.position.set(0, -0.1, side * 0.6);
    body.add(leg.hip);
    return leg;
  });
  const array = ownMount(root, 'overmind#array', (t) => {
    t.add(cylinder(0.18, 0.22, 0.3, 8, METAL, 0, -0.17, 0)); // a mast down into the rack
    t.add(cylinder(0.25, 0.3, 0.3, 8, DARK, 0, 0.1, 0));
    t.add(box(0.42, 0.14, 0.12, DARK, 0.2, 0.3, 0)); // a boom out to the dish
    t.add(cylinder(0.7, 0.15, 0.25, 12, secondary, 0.5, 0.35, 0).rotateZ(-Math.PI / 2));
    const core = glowBox(0.18, 0.18, 0.18, SIGNAL);
    core.position.set(0.72, 0.35, 0);
    t.add(core);
  });
  // On top of the rack, which turns with the torso, so the dish rides round with it (as the World
  // Tree's seed pod does); it bobs with the body as it walks and comes down with it when it falls.
  turret.add(array.turret);
  array.turret.position.y -= body.position.y + turret.position.y;
  return setRig(root, { turret, ...walker(legs, body, 1.6, 0.3), ...mounted('overmind', root, turret), mounts: [array] });
});

/** Veil's soot-dark stacks and vents. */
const SOOT = 0x34303a;
/** The Eclipse's eyes. */
const VISOR = 0x8a6fd6;

registerModel('shadeTrooper', (faction) => infantry(faction, 'launcher'));

// Veil: a truck with a smoke mortar on its bed and canisters racked behind the cab.
registerModel('smokeTruck', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...wheels([-0.7, 0, 0.7], 0.44, 0.42));
  root.add(box(2.0, 0.25, 0.85, METAL, 0, 0.5, 0));
  root.add(box(0.6, 0.6, 0.82, primary, 0.68, 0.9, 0)); // cab
  root.add(box(0.06, 0.26, 0.62, GLASS, 1.01, 1.02, 0));
  for (const z of [-0.24, 0, 0.24]) root.add(cylinder(0.1, 0.1, 0.4, 6, SOOT, 0.1, 0.83, z)); // canisters
  const turret = new THREE.Group();
  turret.position.set(-0.7, 0.62, 0);
  turret.add(box(0.45, 0.2, 0.45, secondary, 0, 0.1, 0));
  // A cheek either side and a pin through them that the mortar tips on.
  for (const z of [-0.155, 0.155]) turret.add(box(0.2, 0.28, 0.04, METAL, 0.05, 0.32, z));
  const pin = cylinder(0.05, 0.05, 0.37, 6, DARK, 0.05, 0.4, 0);
  pin.rotation.x = Math.PI / 2;
  turret.add(pin);
  const tube = barrelPivot('smokeTruck', turret);
  // Held a little behind its middle, its back end clearing the base when it rests tipped up.
  tube.add(box(0.9, 0.24, 0.24, SOOT, 0.28, 0, 0));
  root.add(turret);
  return setRig(root, { turret, ...mounted('smokeTruck', root, turret, [tube]) });
});

// Veil: a low, angular tank with sloped plates and a long thin gun.
registerModel('ghostTank', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...tracks(2.2, 0.38, 0.42, 0.58));
  root.add(box(2.0, 0.38, 1.05, primary, 0, 0.56, 0));
  // An angled bumper out ahead of the hull, a little wider than it.
  const glacis = box(0.45, 0.12, 1.15, secondary, 1.2, 0.61, 0);
  glacis.rotation.z = -0.5;
  root.add(glacis);
  const turret = new THREE.Group();
  turret.position.set(-0.1, 0.8, 0);
  turret.add(box(0.95, 0.38, 0.8, primary, 0, 0.11, 0));
  turret.add(box(0.5, 0.1, 0.6, secondary, -0.2, 0.35, 0));
  const gun = barrelPivot('ghostTank', turret);
  gun.add(box(1.3, 0.11, 0.11, DARK, 0.65, 0, 0));
  root.add(turret);
  return setRig(root, { turret, ...mounted('ghostTank', root, turret, [gun]) });
});

// Veil's super: a three-sided arrowhead of a torso on a matching three-sided hip, a dark visor
// glowing faintly across its nose, two low raked smoke stacks, and gun pods on its flanks.
registerModel('eclipse', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 2.8;
  root.add(body);
  const hips = cylinder(0.85, 0.85, 0.57, 3, METAL, -0.05, 0.035, 0); // up into the torso
  hips.rotation.y = Math.PI / 2; // a corner forward
  body.add(hips);
  const turret = new THREE.Group();
  turret.position.y = 0.3;
  const wedge = cylinder(1.35, 1.35, 1.1, 3, primary, -0.1, 0.55, 0);
  wedge.rotation.y = Math.PI / 2;
  turret.add(wedge);
  const cap = cylinder(1.05, 1.05, 0.1, 3, secondary, -0.25, 1.15, 0);
  cap.rotation.y = Math.PI / 2;
  turret.add(cap);
  for (const side of [-1, 1]) {
    const eye = glowBox(0.62, 0.13, 0.06, VISOR);
    eye.position.set(0.8, 0.75, side * 0.33);
    eye.rotation.y = side * 0.52;
    turret.add(eye);
    const stack = box(0.22, 0.8, 0.22, SOOT, -0.9, 1.3, side * 0.35);
    stack.rotation.z = 0.6;
    turret.add(stack);
    turret.add(box(0.55, 0.45, 0.4, primary, -0.1, 0.5, side * 1.05)); // gun pods
    turret.add(box(1.4, 0.18, 0.18, DARK, 0.6, 0.45, side * 1.05));
  }
  body.add(turret);
  const legs = [-1, 1].map((side) => {
    const leg = makeLeg(1.4, 1.4, 0.42, METAL, DARK);
    leg.hip.position.set(-0.15, -0.1, side * 0.55);
    body.add(leg.hip);
    return leg;
  });
  return setRig(root, { turret, ...walker(legs, body, 1.6, 0.3), ...mounted('eclipse', root, turret) });
});

// Zenith: drops and orbital strikes.
const BEACON = 0xffd27a;

// A fast little tracked scout with a pintle gun on a post up front and a tall beacon mast behind it, its lamp lit.
registerModel('beaconRunner', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...tracks(1.4, 0.26, 0.3, 0.36));
  root.add(box(1.25, 0.28, 0.66, primary, 0, 0.42, 0));
  root.add(box(0.36, 0.12, 0.7, secondary, 0.5, 0.36, 0));
  // The beacon mast at the back, with a steady lamp on top.
  root.add(box(0.12, 0.08, 0.12, METAL, -0.35, 0.6, 0.15));
  root.add(box(0.07, 1.5, 0.07, METAL, -0.35, 1.32, 0.15));
  const lamp = glowBox(0.16, 0.16, 0.16, BEACON);
  lamp.position.set(-0.35, 2.12, 0.15);
  root.add(lamp);
  // The pintle gun up front, on a post standing on the hull.
  const turret = new THREE.Group();
  turret.position.set(0.3, 0.56, 0);
  turret.add(box(0.08, 0.18, 0.08, METAL, 0, 0.09, 0));
  turret.add(box(0.22, 0.1, 0.16, METAL, 0.02, 0.22, 0));
  turret.add(box(0.36, 0.05, 0.05, DARK, 0.3, 0.24, 0));
  root.add(turret);
  return setRig(root, { turret, ...mounted('beaconRunner', root, turret) });
});

// A tracked truck with a tall mast on its bed, and a targeting laser on top that paints where the strike will land.
registerModel('uplinkTruck', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...tracks(2.0, 0.34, 0.36, 0.5));
  root.add(box(0.7, 0.55, 0.95, primary, 0.6, 0.72, 0)); // cab
  root.add(box(0.2, 0.22, 0.9, GLASS, 0.96, 0.82, 0));
  root.add(box(1.2, 0.26, 1.0, METAL, -0.35, 0.47, 0)); // bed, down on the tracks
  const turret = new THREE.Group();
  turret.position.set(-0.55, 0.75, 0);
  turret.add(box(0.5, 0.36, 0.5, secondary, 0, 0.02, 0));
  turret.add(box(0.14, 1.6, 0.14, METAL, 0, 0.95, 0)); // mast
  turret.add(box(0.04, 1.3, 0.3, primary, -0.09, 0.9, 0)); // fin down the mast
  const laser = barrelPivot('uplinkTruck', turret);
  laser.add(box(0.55, 0.16, 0.16, DARK, 0.15, 0, 0));
  const lens = glowBox(0.06, 0.1, 0.1, 0xff6a3a);
  lens.position.set(0.44, 0, 0);
  laser.add(lens);
  root.add(turret);
  return setRig(root, { turret, ...mounted('uplinkTruck', root, turret, [laser]) });
});

// Zenith's super unit: a slow four-legged platform with a long lance it points at the sky, and point guns on its back.
registerModel('lancePlatform', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 2.4;
  root.add(body);
  body.add(box(3.2, 0.9, 2.4, primary, 0, 0, 0));
  body.add(box(2.6, 0.25, 2.0, secondary, -0.2, 0.55, 0));
  for (const side of [-1, 1]) {
    const l = glowBox(0.14, 0.14, 0.14, BEACON);
    l.position.set(1.62, 0.1, side * 0.8);
    body.add(l);
  }
  const turret = new THREE.Group();
  turret.position.set(0, 0.6, 0);
  turret.add(cylinder(0.9, 1.1, 0.7, 8, METAL, 0, 0.35, 0));
  turret.add(box(1.2, 0.6, 1.0, secondary, 0.1, 0.95, 0));
  const lance = barrelPivot('lancePlatform', turret);
  lance.add(box(3.0, 0.26, 0.26, DARK, 1.5, 0, 0));
  for (const x of [0.8, 1.6, 2.4]) lance.add(box(0.12, 0.42, 0.42, METAL, x, 0, 0)); // focusing rings
  const tip = glowBox(0.14, 0.2, 0.2, 0xfff2c8);
  tip.position.set(3.05, 0, 0);
  lance.add(tip);
  body.add(turret);
  const guns = ownMount(root, 'lancePlatform#guns', (t) => {
    t.add(box(0.4, 0.25, 0.6, METAL, 0, 0, 0));
    for (const side of [-1, 1]) t.add(box(0.45, 0.07, 0.07, DARK, 0.3, 0.1, side * 0.3));
  });
  body.add(guns.turret);
  guns.turret.position.y -= body.position.y;
  return setRig(root, { turret, ...spiderLegs(body, 2, 3.0, 1.1, 2.4, 0.32), ...mounted('lancePlatform', root, turret, [lance]), mounts: [guns] });
});

// Hive: bugs and crawlers grown from scrap.
const CHITIN = 0x3b2a1e;
const ACID = 0xbcc232;
/** The Hive Mother's size, as a share of how she was first drawn (see mounts.ts and her UnitDef radius, scaled to match). */
const HIVE_MOTHER_SIZE = 0.72;

// A mite: a knee-high biting bug on six legs. It lunges in head first to bite.
registerModel('mite', (faction) => {
  const { primary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.25;
  root.add(body);
  body.add(box(0.34, 0.16, 0.26, primary, -0.08, 0.02, 0)); // abdomen
  const head = new THREE.Group();
  head.position.set(0.16, 0, 0);
  head.add(box(0.14, 0.12, 0.16, CHITIN, 0.04, 0, 0));
  for (const side of [-1, 1]) head.add(box(0.12, 0.03, 0.03, METAL, 0.16, -0.03, side * 0.05)); // mandibles
  body.add(head);
  return setRig(root, {
    ...spiderLegs(body, 3, 0.36, 0.1, 0.25, 0.035),
    ...mounted('mite', root, null),
    strike(k) {
      head.position.x = 0.16 + Math.sin(Math.PI * k) * 0.12;
    },
  });
});

// A gun mite: a little spider mech with a needle gun on its back.
registerModel('gunMite', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.45;
  root.add(body);
  body.add(box(0.6, 0.22, 0.48, primary, 0, 0, 0));
  body.add(box(0.3, 0.08, 0.36, secondary, -0.12, 0.14, 0));
  const turret = new THREE.Group();
  turret.position.set(0.15, 0.12, 0);
  turret.add(box(0.24, 0.14, 0.24, CHITIN, 0, 0.06, 0));
  const gun = barrelPivot('gunMite', turret);
  gun.add(box(0.36, 0.05, 0.05, DARK, 0.15, 0, 0));
  body.add(turret);
  return setRig(root, { turret, ...spiderLegs(body, 3, 0.6, 0.22, 0.45, 0.07), ...mounted('gunMite', root, turret, [gun]) });
});

// A fabricator: a squat tracked crawler with a hopper on its back and a cutting arm, chewing scrap into mites.
registerModel('fabricator', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...tracks(2.2, 0.42, 0.42, 0.62));
  root.add(box(2.0, 0.5, 1.3, primary, 0, 0.62, 0));
  // The hopper the scrap goes into, and the vats that grow the mites.
  root.add(box(0.9, 0.5, 1.0, CHITIN, -0.45, 1.1, 0));
  root.add(box(0.95, 0.06, 1.05, secondary, -0.45, 1.36, 0));
  for (const side of [-1, 1]) {
    const vat = glowBox(0.3, 0.32, 0.22, ACID);
    vat.position.set(-0.45, 0.98, side * 0.62);
    root.add(vat);
  }
  // Grinding mandibles at the front.
  for (const side of [-1, 1]) {
    const jaw = box(0.5, 0.12, 0.14, METAL, 1.15, 0.5, side * 0.32);
    jaw.rotation.y = side * 0.35;
    root.add(jaw);
  }
  const turret = new THREE.Group();
  turret.position.set(0.3, 1.0, 0);
  turret.add(box(0.5, 0.42, 0.5, METAL, 0, 0.04, 0));
  const arm = new THREE.Group();
  arm.position.set(0.2, 0.15, 0);
  arm.add(box(1.1, 0.12, 0.12, METAL, 0.55, 0, 0));
  arm.add(box(0.3, 0.05, 0.36, BLADE, 1.15, 0, 0)); // the cutter
  turret.add(arm);
  root.add(turret);
  return setRig(root, {
    turret,
    ...mounted('fabricator', root, turret),
    strike(k) {
      arm.rotation.z = -Math.sin(Math.PI * k) * 0.6;
    },
  });
});

// An acid spitter: a bloated bug on six legs, its acid sac glowing, spitting from its raised head.
registerModel('acidSpitter', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.8;
  root.add(body);
  body.add(box(0.8, 0.35, 0.7, primary, 0.05, 0, 0));
  const sac = glowBox(0.7, 0.55, 0.62, ACID);
  sac.position.set(-0.5, 0.2, 0);
  body.add(sac);
  body.add(box(0.4, 0.08, 0.74, secondary, 0.05, 0.2, 0));
  const turret = new THREE.Group();
  turret.position.set(0.45, 0.15, 0);
  turret.add(box(0.36, 0.28, 0.36, CHITIN, 0.05, 0.05, 0));
  const spout = barrelPivot('acidSpitter', turret);
  spout.add(box(0.32, 0.12, 0.12, CHITIN, 0.14, 0, 0));
  turret.add(spout);
  body.add(turret);
  return setRig(root, { turret, ...spiderLegs(body, 3, 1.0, 0.32, 0.8, 0.09), ...mounted('acidSpitter', root, turret, [spout]) });
});

// A ravager: a great armoured beetle with crushing pincers.
registerModel('ravager', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.9;
  root.add(body);
  body.add(box(1.8, 0.6, 1.5, CHITIN, -0.1, 0, 0));
  body.add(box(1.6, 0.25, 1.6, primary, -0.15, 0.4, 0)); // the carapace
  body.add(box(0.12, 0.27, 1.62, secondary, -0.15, 0.4, 0)); // its seam
  const turret = new THREE.Group();
  turret.position.set(0.9, 0.05, 0);
  turret.add(box(0.5, 0.45, 0.8, primary, 0, 0, 0));
  const pincers = [-1, 1].map((side) => {
    const p = new THREE.Group();
    p.position.set(0.2, -0.05, side * 0.32);
    p.add(box(0.8, 0.14, 0.14, METAL, 0.4, 0, 0));
    p.add(box(0.3, 0.12, 0.12, METAL, 0.8, 0, -side * 0.1));
    turret.add(p);
    return { p, side };
  });
  body.add(turret);
  return setRig(root, {
    turret,
    ...spiderLegs(body, 3, 1.6, 0.6, 0.9, 0.14),
    ...mounted('ravager', root, turret),
    // The pincers open wide and snap shut.
    strike(k) {
      const open = Math.sin(Math.PI * k);
      for (const { p, side } of pincers) p.rotation.y = side * (0.5 * open - 0.1);
    },
  });
});

// Hive's super unit: a towering brood mother on eight legs, her egg-sacs glowing, spraying acid from her head.
registerModel('hiveMother', (faction) => {
  const { primary, secondary } = factionColors(faction);
  // Built at this share of the size she was first drawn at (she towered over everything).
  const k = HIVE_MOTHER_SIZE;
  const b = (w: number, h: number, d: number, c: number, x: number, y: number, z: number) => box(w * k, h * k, d * k, c, x * k, y * k, z * k);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 2.6 * k;
  root.add(body);
  body.add(b(2.2, 1.0, 2.0, primary, 0.4, 0, 0)); // thorax
  body.add(b(2.3, 0.3, 2.8, CHITIN, 0.65, -0.2, 0)); // the plate under it that the front legs grow from
  body.add(b(2.6, 1.6, 2.4, CHITIN, -1.6, 0.4, 0)); // abdomen
  body.add(b(2.0, 0.2, 2.5, secondary, -1.6, 1.25, 0));
  for (const [x, z] of [[-1.0, 0.7], [-2.1, -0.6], [-1.5, 0], [-2.3, 0.8], [-0.9, -0.8]]) {
    const egg = glowBox(0.45 * k, 0.4 * k, 0.45 * k, ACID);
    egg.position.set(x * k, 1.45 * k, z * k);
    body.add(egg);
  }
  const turret = new THREE.Group();
  turret.position.set(1.8 * k, 0.3 * k, 0);
  turret.add(b(0.9, 0.8, 1.1, CHITIN, 0.1, 0, 0));
  for (const side of [-1, 1]) turret.add(b(0.8, 0.16, 0.16, METAL, 0.7, -0.35, side * 0.35)); // mandibles
  const spout = barrelPivot('hiveMother', turret);
  spout.add(b(0.5, 0.26, 0.26, CHITIN, 0.25, 0, 0));
  const drip = glowBox(0.08 * k, 0.16 * k, 0.16 * k, ACID);
  drip.position.set(0.52 * k, 0, 0);
  spout.add(drip);
  body.add(turret);
  return setRig(root, { turret, ...spiderLegs(body, 4, 4.4 * k, 1.3 * k, 2.6 * k, 0.32 * k), ...mounted('hiveMother', root, turret, [spout]) });
});

// Nomad: a base that walks.
// A crawler: a huge tracked rig with a factory hall on its back, a crane folded along it, and a gun turret on the cab.
registerModel('crawler', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...tracks(4.2, 0.8, 0.8, 1.5));
  root.add(box(4.0, 0.6, 2.8, METAL, 0, 1.0, 0)); // chassis
  root.add(box(2.6, 1.3, 2.6, primary, -0.6, 1.95, 0)); // the factory hall
  root.add(box(2.7, 0.14, 2.7, secondary, -0.6, 2.65, 0));
  root.add(box(0.06, 0.9, 1.4, DARK, -1.93, 1.75, 0)); // its doors at the back
  root.add(box(3.4, 0.14, 0.14, METAL, -0.4, 2.79, 0.9)); // the crane, folded along the roof
  root.add(box(0.1, 0.75, 0.1, METAL, 1.2, 2.45, 0.9));
  root.add(box(1.1, 0.8, 2.4, primary, 1.45, 1.7, 0)); // cab
  root.add(box(0.06, 0.3, 1.8, GLASS, 2.01, 1.85, 0));
  const turret = new THREE.Group();
  turret.position.set(1.45, 2.1, 0);
  turret.add(box(0.6, 0.3, 0.6, DARK, 0, 0.15, 0));
  const guns = barrelPivot('crawler', turret);
  for (const side of [-1, 1]) guns.add(box(0.6, 0.07, 0.07, DARK, 0.3, 0, side * 0.12));
  root.add(turret);
  return setRig(root, { turret, ...mounted('crawler', root, turret, [guns]) });
});

// An outrider: a motorbike with a gunner riding pillion behind the driver.
registerModel('outrider', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  for (const x of [-0.42, 0.42]) root.add(box(0.5, 0.5, 0.14, DARK, x, 0.25, 0)); // wheels
  root.add(box(0.95, 0.2, 0.22, primary, 0, 0.5, 0));
  root.add(box(0.28, 0.13, 0.26, secondary, 0.3, 0.665, 0)); // tank
  root.add(box(0.15, 0.4, 0.19, DARK, 0.06, 0.79, 0.01)); // driver
  root.add(box(0.11, 0.11, 0.13, 0xd9b38c, 0.06, 1.045, 0.01));
  const turret = new THREE.Group();
  turret.position.set(-0.25, 0.8, 0);
  turret.add(box(0.17, 0.4, 0.21, DARK, 0, -0.04, 0)); // the gunner
  const gun = barrelPivot('outrider', turret);
  gun.add(box(0.5, 0.06, 0.06, DARK, 0.2, 0, 0));
  root.add(turret);
  return setRig(root, { turret, ...mounted('outrider', root, turret, [gun]) });
});

// Nomad's super unit: the Ark, a land-ship on six tracks with a bridge tower, a twin cannon turret and deck guns.
registerModel('ark', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  for (const x of [-1.7, 1.7]) {
    const pair = tracks(2.6, 0.9, 0.9, 1.9);
    for (const t of pair) t.position.x += x;
    root.add(...pair);
  }
  root.add(box(6.0, 1.0, 4.0, primary, 0, 1.4, 0)); // the hull
  root.add(box(6.1, 0.16, 4.1, secondary, 0, 1.95, 0));
  root.add(box(1.0, 0.7, 4.2, METAL, 2.7, 1.2, 0)); // the prow
  root.add(box(1.6, 1.8, 2.0, primary, -1.8, 2.9, 0)); // bridge tower
  root.add(box(0.06, 0.3, 1.6, GLASS, -0.99, 3.45, 0));
  root.add(box(0.12, 1.2, 0.12, METAL, -2.2, 4.4, 0)); // mast
  const turret = new THREE.Group();
  turret.position.set(0.9, 2.1, 0);
  turret.add(box(1.6, 0.85, 1.5, primary, 0, 0.29, 0));
  turret.add(box(0.8, 0.12, 1.2, secondary, -0.3, 0.76, 0));
  const barrels = barrelPivot('ark', turret);
  for (const side of [-1, 1]) barrels.add(box(1.8, 0.18, 0.18, DARK, 0.9, 0, side * 0.35));
  root.add(turret);
  const guns = ownMount(root, 'ark#guns', (t) => {
    t.add(box(0.3, 0.2, 0.3, DARK, 0, 0.1, 0));
    for (const side of [-1, 1]) t.add(box(0.45, 0.06, 0.06, DARK, 0.25, 0.14, side * 0.08));
  });
  return setRig(root, { turret, ...mounted('ark', root, turret, [barrels]), mounts: [guns] });
});

// Antiquity: an ancient army against tanks.
const WOOD = 0x8a6440;
const BRONZE = 0xc08a3a;
const SKIN = 0xd9b38c;

// Antiquity's foot soldiers are sprites, like every other side's infantry (see trooperSheet).
registerModel('legionary', (faction) => infantry(faction, 'legionary'));
registerModel('crossbowman', (faction) => infantry(faction, 'crossbowman'));

/** A plain wooden cart: bed and four wheels. */
function cart(root: THREE.Group, length: number, width: number) {
  for (const x of [-length * 0.32, length * 0.32]) for (const side of [-1, 1]) root.add(box(0.44, 0.44, 0.08, WOOD, x, 0.22, side * (width / 2 + 0.05)));
  root.add(box(length, 0.14, width, WOOD, 0, 0.42, 0));
}

// A ballista on a cart: a great crossbow on a swivel.
registerModel('ballista', (faction) => {
  const { primary } = factionColors(faction);
  const root = new THREE.Group();
  cart(root, 1.4, 0.8);
  root.add(box(0.5, 0.1, 0.84, primary, -0.45, 0.54, 0));
  const turret = new THREE.Group();
  turret.position.set(0.1, 0.55, 0);
  turret.add(box(0.14, 0.4, 0.14, WOOD, 0, 0.12, 0));
  const bow = barrelPivot('ballista', turret);
  bow.add(box(0.9, 0.08, 0.08, WOOD, 0.2, 0, 0));
  bow.add(box(0.06, 0.06, 0.9, WOOD, 0.5, 0, 0)); // the arms
  root.add(turret);
  return setRig(root, { turret, ...mounted('ballista', root, turret, [bow]) });
});

// A trebuchet: a tall wooden frame on a cart, a long throwing arm and a counterweight.
registerModel('trebuchet', (faction) => {
  const { primary } = factionColors(faction);
  const root = new THREE.Group();
  cart(root, 2.0, 1.2);
  const turret = new THREE.Group();
  turret.position.set(0, 0.5, 0);
  for (const side of [-1, 1]) turret.add(box(0.12, 2.0, 0.12, WOOD, 0, 1.0, side * 0.45));
  turret.add(box(0.14, 0.14, 1.04, WOOD, 0, 2.0, 0)); // the axle
  const arm = barrelPivot('trebuchet', turret);
  arm.add(box(2.4, 0.1, 0.1, WOOD, 0.5, 0, 0));
  arm.add(box(0.4, 0.5, 0.4, primary, -0.7, -0.25, 0)); // counterweight
  root.add(turret);
  return setRig(root, { turret, ...mounted('trebuchet', root, turret, [arm]) });
});

// A chariot: two horses drawing a little two-wheeled car with an archer in it.
registerModel('chariot', (faction) => {
  const { primary } = factionColors(faction);
  const root = new THREE.Group();
  for (const side of [-1, 1]) root.add(box(0.5, 0.5, 0.06, WOOD, -0.25, 0.25, side * 0.36)); // wheels
  root.add(box(0.5, 0.36, 0.66, primary, -0.25, 0.56, 0)); // the car, on the wheels' hubs
  root.add(box(0.8, 0.05, 0.05, WOOD, 0.4, 0.5, 0)); // pole
  root.add(box(0.06, 0.16, 0.54, WOOD, 0.78, 0.56, 0)); // the yoke across the horses
  for (const side of [-1, 1]) {
    root.add(box(0.6, 0.3, 0.18, 0x6a4a30, 0.75, 0.75, side * 0.16)); // horse
    root.add(box(0.2, 0.22, 0.12, 0x6a4a30, 1.1, 0.95, side * 0.16));
    for (const x of [0.55, 0.95]) root.add(box(0.06, 0.6, 0.06, 0x4a3420, x, 0.3, side * 0.16));
  }
  const turret = new THREE.Group();
  turret.position.set(-0.3, 0.8, 0);
  turret.add(box(0.16, 0.36, 0.2, SKIN, 0, 0.12, 0)); // archer
  const bow = barrelPivot('chariot', turret);
  bow.add(box(0.05, 0.05, 0.34, WOOD, 0.14, 0, 0));
  bow.add(box(0.14, 0.04, 0.04, SKIN, 0.06, 0, 0)); // the archer's arm, holding it out
  root.add(turret);
  return setRig(root, { turret, ...mounted('chariot', root, turret, [bow]) });
});

// A hwacha: a cart carrying a tilted rack full of fire arrows.
registerModel('hwacha', (faction) => {
  const { primary } = factionColors(faction);
  const root = new THREE.Group();
  for (const side of [-1, 1]) root.add(box(0.5, 0.5, 0.06, WOOD, -0.2, 0.25, side * 0.4)); // wheels
  root.add(box(1.2, 0.1, 0.7, WOOD, 0, 0.5, 0));
  const turret = new THREE.Group();
  turret.position.set(0.1, 0.55, 0);
  turret.add(box(0.2, 0.2, 0.2, WOOD, 0, 0.1, 0));
  const rack = barrelPivot('hwacha', turret);
  rack.add(box(0.5, 0.5, 0.6, primary, 0.1, 0, 0));
  rack.add(box(0.06, 0.4, 0.5, 0x3a2f2a, 0.38, 0, 0)); // the arrow heads
  root.add(turret);
  return setRig(root, { turret, ...mounted('hwacha', root, turret, [rack]) });
});

// A war elephant: grey, tusked, with a howdah of archers on its back.
registerModel('warElephant', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 1.5;
  root.add(body);
  const GREY = 0x8a8a88;
  body.add(box(1.8, 1.1, 1.1, GREY, 0, 0, 0));
  const head = new THREE.Group();
  head.position.set(1.0, 0.15, 0);
  head.add(box(0.6, 0.7, 0.8, GREY, 0.2, 0, 0));
  head.add(box(0.18, 0.8, 0.18, GREY, 0.55, -0.6, 0)); // trunk
  for (const side of [-1, 1]) {
    head.add(box(0.06, 0.55, 0.5, GREY, 0.05, 0.02, side * 0.6)); // ears
    head.add(box(0.5, 0.07, 0.07, 0xf0e8d8, 0.6, -0.3, side * 0.22)); // tusks
  }
  body.add(head);
  body.add(box(1.0, 0.1, 1.2, primary, -0.1, 0.6, 0)); // the blanket
  body.add(box(0.8, 0.4, 0.8, WOOD, -0.1, 0.85, 0)); // howdah
  body.add(box(0.06, 0.6, 0.06, WOOD, -0.45, 1.35, 0.35));
  body.add(box(0.03, 0.25, 0.35, secondary, -0.45, 1.5, 0.55));
  const legs = [-0.6, 0.6].flatMap((x) => [-1, 1].map((side) => {
    const leg = makeLeg(0.55, 0.55, 0.34, GREY, GREY);
    leg.hip.position.set(x, -0.45, side * 0.36);
    body.add(leg.hip);
    return leg;
  }));
  const bows = ownMount(root, 'warElephant#bows', (t) => {
    t.add(box(0.16, 0.3, 0.2, SKIN, 0, 0.0, 0));
    t.add(box(0.05, 0.05, 0.34, WOOD, 0.1, 0.1, 0));
  });
  body.add(bows.turret);
  bows.turret.position.y -= body.position.y;
  return setRig(root, {
    ...walker(legs, body, 0.6, 0.35),
    ...mounted('warElephant', root, null),
    mounts: [bows],
    // It tosses its head and tusks up.
    strike(k) {
      head.rotation.z = Math.sin(Math.PI * k) * 0.5;
    },
  });
});

// Antiquity's super unit: a giant bronze automaton with a great sword, gears showing at its joints.
registerModel('bronzeColossus', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 2.6;
  root.add(body);
  const turret = new THREE.Group();
  turret.add(box(0.9, 1.4, 1.5, BRONZE, 0, 0.6, 0));
  turret.add(box(0.95, 0.3, 1.55, primary, 0, 0.9, 0)); // a sash in the side's colour
  turret.add(box(0.6, 0.6, 0.6, BRONZE, 0, 1.6, 0)); // head
  turret.add(box(0.1, 0.4, 0.7, secondary, 0, 2.05, 0)); // crest
  const eyes = glowBox(0.04, 0.08, 0.36, 0xffc060);
  eyes.position.set(0.31, 1.65, 0);
  turret.add(eyes);
  const arm = new THREE.Group();
  arm.position.set(0, 1.0, 0.95);
  arm.add(box(0.36, 1.0, 0.36, BRONZE, 0, -0.4, 0));
  arm.add(box(2.4, 0.12, 0.3, METAL, 1.2, -0.9, 0)); // the great sword
  turret.add(arm);
  turret.add(box(0.36, 1.0, 0.36, BRONZE, 0, 0.6, -0.95)); // the other arm
  body.add(turret);
  const legs = [-1, 1].map((side) => {
    const leg = makeLeg(1.3, 1.3, 0.42, BRONZE, 0x6a4a20);
    leg.hip.position.set(0, 0, side * 0.45);
    body.add(leg.hip);
    return leg;
  });
  return setRig(root, {
    turret,
    ...walker(legs, body, 1.2, 0.45),
    ...mounted('bronzeColossus', root, turret),
    strike(k) {
      arm.rotation.y = Math.sin(Math.PI * k) * 1.4 - 0.2;
    },
  });
});

// A war kite: a red box kite in the side's trim, with an archer hanging in a sling under it.
registerModel('warKite', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(box(0.9, 0.5, 0.06, primary, 0, 0.7, 0.45)); // the box kite's sails
  root.add(box(0.9, 0.5, 0.06, primary, 0, 0.7, -0.45));
  root.add(box(0.06, 0.06, 1.0, WOOD, 0.4, 0.7, 0)); // spars
  root.add(box(0.06, 0.06, 1.0, WOOD, -0.4, 0.7, 0));
  root.add(box(1.2, 0.04, 0.04, secondary, -0.9, 0.7, 0)); // tail
  root.add(box(0.8, 0.05, 0.05, WOOD, 0, 0.7, 0)); // the cross spar the line hangs from
  root.add(box(0.02, 0.72, 0.02, 0x3a2f2a, 0, 0.34, 0)); // the sling line
  const turret = new THREE.Group();
  turret.position.set(0, 0, 0);
  turret.add(box(0.14, 0.24, 0.16, SKIN, 0, -0.05, 0)); // the archer
  const bow = barrelPivot('warKite', turret);
  bow.add(box(0.05, 0.05, 0.3, WOOD, 0.12, 0, 0));
  bow.add(box(0.1, 0.03, 0.03, SKIN, 0.05, 0, 0)); // the archer's arm
  root.add(turret);
  return setRig(root, { turret, ...mounted('warKite', root, turret, [bow]) });
});

// Tin Soldiers: clockwork toys, each with a wind-up key in its back that turns as it goes, and whirs round fast while it stands winding up.
const TIN = 0xb8bcc2;
const GOLD = 0xd8b04a;

/** A wind-up key on a toy's back, turning: slowly as it marches, quickly while it stands (mostly winding up). */
function windKey(parent: THREE.Object3D, x: number, y: number, size: number) {
  const key = new THREE.Group();
  key.position.set(x, y, 0);
  const back = Math.sign(x);
  key.add(box(size * 0.62, size * 0.2, size * 0.2, GOLD, size * 0.3 * back, 0, 0));
  key.add(box(size * 0.15, size * 0.9, size * 0.15, GOLD, size * 0.6 * back, 0, 0));
  key.add(box(size * 0.12, size * 0.14, size * 0.9, GOLD, size * 0.6 * back, 0, 0));
  parent.add(key);
  return (s: AnimState) => {
    key.rotation.x += s.dt * (s.speed > 0.05 ? 2 : 9);
  };
}

// A tin soldier: a toy guardsman in the side's colour with a tall shako, a white cross-belt and a rifle.
registerModel('tinSoldier', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.42;
  root.add(body);
  body.add(box(0.2, 0.32, 0.26, primary, 0, 0.16, 0));
  body.add(box(0.21, 0.04, 0.27, 0xf0f0f0, 0, 0.1, 0)); // belt
  body.add(box(0.13, 0.13, 0.13, 0xf0d0b0, 0, 0.385, 0));
  body.add(box(0.15, 0.2, 0.15, 0x1a1a1a, 0, 0.55, 0)); // shako
  body.add(box(0.03, 0.05, 0.08, secondary, 0.075, 0.6, 0)); // its badge
  body.add(box(0.06, 0.4, 0.06, 0x3a2f2a, 0.12, 0.25, -0.16)); // rifle, shouldered
  const legs = [-1, 1].map((side) => {
    const leg = makeLeg(0.21, 0.21, 0.08, 0x1a1a1a, 0x1a1a1a);
    leg.hip.position.set(0, 0, side * 0.07);
    body.add(leg.hip);
    return leg;
  });
  const turn = windKey(body, -0.1, 0.18, 0.18);
  const walk = walker(legs, body, 0.3, 0.5);
  return setRig(root, {
    ...walk,
    animate: (s) => {
      walk.animate(s);
      turn(s);
    },
    ...mounted('tinSoldier', root, null),
  });
});

// A clockwork tank: a tin box on tracks with rivets, a round turret, and a big key in the back.
registerModel('clockworkTank', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...tracks(1.9, 0.36, 0.42, 0.62));
  root.add(box(1.8, 0.45, 1.1, primary, 0, 0.65, 0));
  root.add(box(1.82, 0.08, 1.12, secondary, 0, 0.6, 0)); // tin seam
  const turret = new THREE.Group();
  turret.position.set(0.1, 0.88, 0);
  turret.add(cylinder(0.4, 0.45, 0.35, 10, TIN, 0, 0.17, 0));
  const barrel = barrelPivot('clockworkTank', turret);
  barrel.add(box(0.9, 0.12, 0.12, TIN, 0.45, 0, 0));
  root.add(turret);
  const turn = windKey(root, -0.9, 0.75, 0.4);
  return setRig(root, { turret, ...mounted('clockworkTank', root, turret, [barrel]), animate: turn });
});

// A toy cannon: a fat painted barrel on two spoked wheels.
registerModel('toyCannon', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  for (const side of [-1, 1]) {
    const wheel = cylinder(0.4, 0.4, 0.08, 8, GOLD, 0, 0.4, side * 0.42);
    wheel.rotation.x = Math.PI / 2;
    root.add(wheel);
  }
  root.add(box(0.1, 0.12, 0.84, 0x2a2a2a, 0, 0.4, 0)); // axle
  root.add(box(1.2, 0.12, 0.3, primary, -0.3, 0.3, 0)); // trail
  const turret = new THREE.Group();
  turret.position.set(0, 0.55, 0);
  turret.add(box(0.3, 0.2, 0.5, secondary, 0, 0, 0));
  const barrel = barrelPivot('toyCannon', turret);
  barrel.add(box(0.8, 0.28, 0.28, 0x2a2a2a, 0.3, 0, 0));
  barrel.add(box(0.12, 0.34, 0.34, GOLD, 0.66, 0, 0));
  root.add(turret);
  const turn = windKey(root, -0.85, 0.4, 0.3);
  return setRig(root, { turret, ...mounted('toyCannon', root, turret, [barrel]), animate: turn });
});

// A tin robot: a box body with dials, a square head with glowing eyes, hammer fists, and a key in its back.
registerModel('tinRobot', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 1.0;
  root.add(body);
  body.add(box(0.7, 0.8, 0.9, primary, 0, 0.4, 0));
  body.add(box(0.06, 0.2, 0.2, secondary, 0.36, 0.5, 0.2)); // dials
  body.add(box(0.06, 0.2, 0.2, GOLD, 0.36, 0.5, -0.2));
  for (const side of [-1, 1]) body.add(box(0.3, 0.6, 0.22, TIN, 0.1, 0.35, side * 0.56)); // arms
  const turret = new THREE.Group();
  turret.position.set(0, 0.85, 0);
  turret.add(box(0.5, 0.42, 0.5, TIN, 0, 0.21, 0));
  turret.add(box(0.22, 0.12, 0.22, 0x2a2a2a, 0, -0.03, 0)); // neck
  turret.add(box(0.04, 0.3, 0.04, TIN, 0, 0.57, 0)); // antenna
  const eyes = barrelPivot('tinRobot', turret);
  for (const side of [-1, 1]) {
    const eye = glowBox(0.06, 0.1, 0.1, 0xff5a3a);
    eye.position.set(0.03, 0, side * 0.12);
    eyes.add(eye);
  }
  body.add(turret);
  const legs = [-1, 1].map((side) => {
    const leg = makeLeg(0.5, 0.5, 0.22, TIN, 0x2a2a2a);
    leg.hip.position.set(0, 0, side * 0.24);
    body.add(leg.hip);
    return leg;
  });
  const turn = windKey(body, -0.36, 0.45, 0.4);
  const walk = walker(legs, body, 0.5, 0.4);
  return setRig(root, {
    turret,
    ...walk,
    animate: (s) => {
      walk.animate(s);
      turn(s);
    },
    ...mounted('tinRobot', root, turret, [eyes]),
  });
});

// Tin Soldiers' super unit: a towering clockwork giant, a chest cannon in its belly and a huge key turning in its back.
registerModel('clockworkGiant', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 2.6;
  root.add(body);
  const turret = new THREE.Group();
  turret.add(box(1.4, 1.8, 2.0, primary, 0, 0.9, 0));
  turret.add(box(1.42, 0.2, 2.02, GOLD, 0, 0.3, 0));
  turret.add(box(0.9, 0.8, 0.9, TIN, 0, 2.2, 0)); // head
  for (const side of [-1, 1]) {
    const eye = glowBox(0.05, 0.14, 0.18, 0xffc060);
    eye.position.set(0.46, 2.3, side * 0.2);
    turret.add(eye);
    turret.add(box(0.5, 1.4, 0.45, TIN, 0.1, 0.9, side * 1.25)); // arms
  }
  turret.add(box(0.1, 0.3, 0.8, secondary, 0.5, 1.6, 0));
  const barrel = barrelPivot('clockworkGiant', turret);
  barrel.add(box(0.8, 0.4, 0.4, 0x2a2a2a, 0.3, 0, 0));
  body.add(turret);
  const legs = [-1, 1].map((side) => {
    const leg = makeLeg(1.3, 1.3, 0.5, TIN, 0x2a2a2a);
    leg.hip.position.set(0, 0, side * 0.55);
    body.add(leg.hip);
    return leg;
  });
  const turn = windKey(turret, -0.7, 1.1, 1.2);
  const walk = walker(legs, body, 1.2, 0.4);
  return setRig(root, {
    turret,
    ...walk,
    animate: (s) => {
      walk.animate(s);
      turn(s);
    },
    ...mounted('clockworkGiant', root, turret, [barrel]),
  });
});

// Mirage: holograms (drawn see-through; see entityView) and the real things they copy.
const PRISM = 0xbfe8ff;

// A prism tank: a low sleek hull, and a crystal prism on the turret that focuses the beam.
registerModel('prismTank', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...tracks(2.0, 0.38, 0.4, 0.66));
  root.add(box(1.9, 0.4, 1.2, primary, 0, 0.62, 0));
  root.add(box(0.5, 0.3, 1.24, secondary, 0.75, 0.55, 0)); // the glacis
  const turret = new THREE.Group();
  turret.position.set(-0.1, 0.82, 0);
  turret.add(box(0.8, 0.26, 0.8, primary, 0, 0.13, 0));
  const lens = barrelPivot('prismTank', turret);
  const crystal = glowBox(0.5, 0.36, 0.36, PRISM);
  crystal.rotation.x = Math.PI / 4;
  crystal.position.x = 0.04;
  lens.add(crystal);
  lens.add(box(0.5, 0.1, 0.1, METAL, 0.45, 0, 0));
  root.add(turret);
  return setRig(root, { turret, ...mounted('prismTank', root, turret, [lens]) });
});

// A projector truck: a truck with a tall mast and a projector dish, and a machine gun on the cab.
registerModel('projectorTruck', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...wheels([-0.6, 0.6], 0.46, 0.44));
  root.add(box(2.0, 0.3, 0.95, METAL, 0, 0.55, 0));
  root.add(box(0.65, 0.6, 0.9, primary, 0.65, 0.98, 0)); // cab
  root.add(box(0.06, 0.24, 0.7, GLASS, 0.99, 1.08, 0));
  root.add(box(1.1, 0.3, 0.95, secondary, -0.45, 0.85, 0)); // bed
  root.add(box(0.12, 1.4, 0.12, METAL, -0.5, 1.7, 0)); // mast
  const dish = box(0.08, 0.7, 0.7, PRISM, -0.4, 2.45, 0);
  root.add(dish);
  const emitter = glowBox(0.12, 0.18, 0.18, PRISM);
  emitter.position.set(-0.3, 2.45, 0);
  root.add(emitter);
  const turret = new THREE.Group();
  turret.position.set(0.6, 1.3, 0);
  turret.add(box(0.22, 0.14, 0.22, DARK, 0, 0.05, 0));
  const gun = barrelPivot('projectorTruck', turret);
  gun.add(box(0.5, 0.06, 0.06, DARK, 0.22, 0, 0));
  root.add(turret);
  return setRig(root, { turret, ...mounted('projectorTruck', root, turret, [gun]) });
});

// Mirage's super unit: a tall walker crowned with a ring of mirrors round a crystal, with a mirror lance.
registerModel('fataMorgana', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 2.4;
  root.add(body);
  const turret = new THREE.Group();
  turret.add(box(1.4, 1.0, 1.6, primary, 0, 0.5, 0));
  turret.add(box(1.0, 0.16, 1.2, secondary, 0, 1.08, 0));
  turret.add(cylinder(0.82, 0.82, 0.08, 6, METAL, 0, 1.2, 0)); // the plate the mirrors stand on
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const mirror = box(0.06, 0.8, 0.5, PRISM, Math.cos(a) * 0.75, 1.6, Math.sin(a) * 0.75);
    mirror.rotation.y = -a;
    turret.add(mirror);
  }
  const core = glowBox(0.4, 0.6, 0.4, PRISM);
  core.position.set(0, 1.55, 0);
  turret.add(core);
  const lance = barrelPivot('fataMorgana', turret);
  lance.add(box(1.8, 0.18, 0.18, METAL, 0.9, 0, 0));
  const tip = glowBox(0.2, 0.24, 0.24, PRISM);
  tip.position.set(1.85, 0, 0);
  lance.add(tip);
  body.add(turret);
  const legs = [-1, 1].map((side) => {
    const leg = makeLeg(1.25, 1.25, 0.36, METAL, DARK);
    leg.hip.position.set(0, 0, side * 0.5);
    body.add(leg.hip);
    return leg;
  });
  return setRig(root, { turret, ...walker(legs, body, 1.1, 0.4), ...mounted('fataMorgana', root, turret, [lance]) });
});

// Verdant: biotech walkers, grown hulls on machine legs. Hulls in the side's own colours, so two Verdant sides
// tell apart; only the small glowing bio-sacs and vine tips are Verdant's own.
const SAC = 0x5fae86;
const VINE = 0x3e6a2c;

// A strangler: a grown bulb hull on two machine legs, with a coil of vine on top that it lashes out.
registerModel('strangler', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.9;
  root.add(body);
  body.add(box(0.8, 0.6, 0.8, primary, 0, 0.2, 0));
  body.add(box(0.6, 0.12, 0.84, secondary, 0, 0.52, 0));
  for (const side of [-1, 1]) {
    const sac = glowBox(0.16, 0.2, 0.08, SAC);
    sac.position.set(-0.1, 0.18, side * 0.42);
    body.add(sac);
  }
  const turret = new THREE.Group();
  turret.position.set(0, 0.4, 0);
  turret.add(box(0.4, 0.3, 0.4, METAL, 0, 0.15, 0));
  const vine = barrelPivot('strangler', turret);
  vine.add(box(0.7, 0.1, 0.1, VINE, 0.3, 0, 0));
  vine.add(box(0.14, 0.2, 0.2, secondary, 0.7, 0, 0)); // the lash's barbed tip
  body.add(turret);
  const legs = [-1, 1].map((side) => {
    const leg = makeLeg(0.5, 0.5, 0.14, METAL, DARK);
    leg.hip.position.set(0, -0.05, side * 0.22);
    body.add(leg.hip);
    return leg;
  });
  return setRig(root, { turret, ...walker(legs, body, 0.6, 0.45), ...mounted('strangler', root, turret, [vine]) });
});

// A seed mortar: a grown seed bulb on a wheeled cart, its mouth tilted up.
registerModel('seedMortar', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...wheels([-0.5, 0.5], 0.45, 0.4));
  root.add(box(1.6, 0.25, 0.9, METAL, 0, 0.5, 0));
  root.add(box(0.5, 0.2, 0.92, secondary, -0.5, 0.7, 0));
  const turret = new THREE.Group();
  turret.position.set(0.15, 0.62, 0);
  turret.add(box(0.7, 0.5, 0.7, primary, 0, 0.25, 0));
  const mouth = barrelPivot('seedMortar', turret);
  mouth.add(box(0.5, 0.36, 0.36, VINE, 0.2, 0, 0));
  const sac = glowBox(0.12, 0.2, 0.2, SAC);
  sac.position.set(0.46, 0, 0);
  mouth.add(sac);
  root.add(turret);
  return setRig(root, { turret, ...mounted('seedMortar', root, turret, [mouth]) });
});

// A graft walker: a heavy biotech walker, a grown armoured torso on machine legs, ribbed down its back, with
// glowing bio-sacs on its flanks, two claw arms, and a spine launcher on its back.
registerModel('graftWalker', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 1.2;
  root.add(body);
  const turret = new THREE.Group();
  turret.add(box(0.9, 0.9, 1.0, primary, 0, 0.5, 0)); // torso
  turret.add(box(1.04, 0.18, 1.1, secondary, -0.04, 1.0, 0)); // carapace
  for (const x of [-0.3, 0, 0.3]) turret.add(box(0.12, 0.14, 0.5, DARK, x - 0.05, 1.15, 0)); // ribs down its back
  turret.add(box(0.3, 0.3, 0.6, primary, 0.5, 0.75, 0)); // head
  turret.add(box(0.06, 0.08, 0.4, DARK, 0.66, 0.8, 0)); // visor slit
  for (const side of [-1, 1]) {
    const sac = glowBox(0.3, 0.3, 0.1, SAC);
    sac.position.set(-0.15, 0.45, side * 0.52);
    turret.add(sac);
  }
  const arms = [-1, 1].map((side) => {
    const arm = new THREE.Group();
    arm.position.set(0.1, 0.85, side * 0.66);
    arm.add(box(0.2, 0.7, 0.2, METAL, 0, -0.3, 0));
    arm.add(box(0.36, 0.3, 0.3, primary, 0.1, -0.75, 0)); // fist
    for (const z of [-0.09, 0.09]) arm.add(box(0.26, 0.06, 0.06, DARK, 0.32, -0.82, z)); // claws
    turret.add(arm);
    return arm;
  });
  body.add(turret);
  body.add(box(0.5, 0.2, 0.8, DARK, 0, 0.02, 0)); // pelvis
  const legs = [-1, 1].map((side) => {
    const leg = makeLeg(0.6, 0.6, 0.26, METAL, DARK);
    leg.hip.position.set(0, 0, side * 0.28);
    body.add(leg.hip);
    return leg;
  });
  const spines = ownMount(root, 'graftWalker#spines', (t) => {
    t.add(box(0.26, 0.18, 0.26, DARK, 0, 0, 0));
    t.add(box(0.38, 0.07, 0.07, VINE, 0.18, 0.03, 0));
  });
  body.add(spines.turret);
  spines.turret.position.y -= body.position.y;
  return setRig(root, {
    turret,
    ...walker(legs, body, 0.6, 0.4),
    ...mounted('graftWalker', root, turret),
    mounts: [spines],
    strike(k) {
      for (const arm of arms) arm.rotation.z = -Math.sin(Math.PI * k) * 1.2;
    },
  });
});

// Verdant's super unit: the Worldtree, a towering biotech walker, a grown hull carrying a canopy of
// leaf-panels, vines hanging from it, and seed pods.
registerModel('worldTree', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 2.6;
  root.add(body);
  const turret = new THREE.Group();
  turret.add(box(1.6, 2.6, 1.6, primary, 0, 1.3, 0)); // the trunk-hull
  turret.add(box(1.62, 0.3, 1.62, secondary, 0, 0.6, 0));
  for (const y of [1.4, 2.1]) turret.add(box(1.64, 0.12, 1.64, DARK, 0, y, 0)); // ribs
  // The canopy: tilted leaf-panels round a mast, in the side's colours, not a tree's crown.
  turret.add(box(0.3, 1.2, 0.3, METAL, 0, 3.1, 0));
  turret.add(box(0.7, 0.16, 0.7, METAL, 0, 3.4, 0)); // the hub the panels hang from
  for (const [x, z, c] of [[1.0, 0, secondary], [-1.0, 0, secondary], [0, 1.0, primary], [0, -1.0, primary]] as const) {
    const panel = box(1.5, 0.12, 1.1, c, x, 3.4, z);
    panel.rotation.set(z * 0.25, 0, -x * 0.25);
    turret.add(panel);
  }
  for (const [x, z] of [[0.9, 0.5], [-0.5, 0.9], [0.3, -0.9]]) {
    const pod = glowBox(0.3, 0.4, 0.3, SAC); // half grown into the trunk
    pod.position.set(x, 2.3, z);
    turret.add(pod);
  }
  turret.add(box(0.2, 0.3, 0.6, secondary, 0.81, 1.8, 0));
  const vines = barrelPivot('worldTree', turret);
  vines.add(box(1.4, 0.2, 0.2, VINE, 0.6, 0, 0));
  body.add(turret);
  const legs = [-1, 1].map((side) => {
    const leg = makeLeg(1.3, 1.3, 0.55, METAL, DARK);
    leg.hip.position.set(0, 0, side * 0.55);
    body.add(leg.hip);
    return leg;
  });
  const seeds = ownMount(root, 'worldTree#seeds', (t) => {
    t.add(box(0.5, 0.4, 0.5, METAL, 0, 0.0, 0));
    t.add(box(0.4, 0.28, 0.3, SAC, 0.35, 0.04, 0));
  });
  turret.add(seeds.turret);
  seeds.turret.position.y -= body.position.y;
  return setRig(root, { turret, ...walker(legs, body, 1.1, 0.35), ...mounted('worldTree', root, turret, [vines]), mounts: [seeds] });
});

// Lodestar: magnets and scrap.
const MAGNET = 0xb83a32;

// A magnet crane: a tracked crane with a long jib and a big round magnet hanging off it, and a machine gun on the cab.
registerModel('magnetCrane', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...tracks(2.1, 0.4, 0.42, 0.7));
  root.add(box(2.0, 0.45, 1.3, primary, 0, 0.66, 0));
  // The cab sits off to one side, clear of the jib, as on a real crane truck.
  root.add(box(0.6, 0.6, 0.7, secondary, 0.6, 1.18, 0.45)); // cab
  const turret = new THREE.Group();
  turret.position.set(-0.3, 0.9, 0);
  turret.add(box(0.7, 0.3, 0.7, METAL, 0, 0.15, 0));
  const jib = barrelPivot('magnetCrane', turret);
  jib.add(box(2.2, 0.16, 0.16, primary, 1.0, 0, 0));
  jib.add(box(0.06, 0.6, 0.06, DARK, 2.0, -0.3, 0)); // cable
  jib.add(cylinder(0.32, 0.32, 0.16, 10, MAGNET, 2.0, -0.66, 0)); // the magnet
  root.add(turret);
  const mg = ownMount(root, 'magnetCrane#mg', (t) => {
    t.add(box(0.2, 0.12, 0.2, DARK, 0, 0.04, 0));
    t.add(box(0.4, 0.06, 0.06, DARK, 0.22, 0.08, 0));
  });
  return setRig(root, { turret, ...mounted('magnetCrane', root, turret, [jib]), mounts: [mg] });
});

// A coil tank: a slab-sided hull and a long barrel ringed with magnetic coils.
registerModel('coilTank', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...tracks(2.1, 0.4, 0.42, 0.7));
  root.add(box(2.0, 0.45, 1.3, primary, 0, 0.66, 0));
  root.add(box(0.5, 0.2, 1.32, secondary, -0.6, 0.8, 0));
  const turret = new THREE.Group();
  turret.position.set(0, 0.88, 0);
  turret.add(box(0.9, 0.36, 0.86, primary, 0, 0.18, 0));
  const barrel = barrelPivot('coilTank', turret);
  barrel.add(box(1.5, 0.12, 0.12, DARK, 0.75, 0, 0));
  for (const x of [0.4, 0.75, 1.1]) barrel.add(box(0.1, 0.24, 0.24, 0xb07a3a, x, 0, 0));
  root.add(turret);
  return setRig(root, { turret, ...mounted('coilTank', root, turret, [barrel]) });
});

// Lodestar's super unit: the Lodestone, a giant walker with a great horseshoe magnet for an arm, and coilguns on its shoulders.
registerModel('lodestone', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 2.6;
  root.add(body);
  const turret = new THREE.Group();
  turret.add(box(1.5, 1.6, 2.0, primary, 0, 0.8, 0));
  turret.add(box(1.52, 0.2, 2.02, secondary, 0, 1.4, 0));
  turret.add(box(0.7, 0.5, 0.7, METAL, 0.2, 1.85, 0));
  const magnet = barrelPivot('lodestone', turret);
  magnet.add(box(1.4, 0.3, 0.3, METAL, 0.55, 0, 0));
  magnet.add(box(0.3, 0.32, 1.3, MAGNET, 1.35, 0, 0));
  for (const side of [-1, 1]) magnet.add(box(0.7, 0.28, 0.3, MAGNET, 1.85, 0, side * 0.45));
  body.add(turret);
  const legs = [-1, 1].map((side) => {
    const leg = makeLeg(1.3, 1.3, 0.5, METAL, DARK);
    leg.hip.position.set(0, 0, side * 0.55);
    body.add(leg.hip);
    return leg;
  });
  const coils = ownMount(root, 'lodestone#coils', (t) => {
    t.add(box(0.4, 0.3, 0.4, DARK, 0, 0, 0));
    t.add(box(0.14, 0.45, 0.14, DARK, 0, -0.3, 0)); // its post, down into the hull
    for (const side of [-1, 1]) t.add(box(0.9, 0.1, 0.1, 0xb07a3a, 0.5, 0, side * 0.12));
  });
  turret.add(coils.turret);
  coils.turret.position.y -= body.position.y;
  return setRig(root, { turret, ...walker(legs, body, 1.1, 0.4), ...mounted('lodestone', root, turret, [magnet]), mounts: [coils] });
});

// Leviathan: one giant creature and its cult.
const HIDE = 0x2e4a4a;

// The Leviathan: a hulking four-legged sea beast with a ridged back, a long tail, a frilled head and glowing eyes.
registerModel('leviathan', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 2.2;
  root.add(body);
  body.add(box(3.6, 1.8, 2.2, HIDE, 0, 0, 0));
  body.add(box(3.0, 0.3, 1.6, primary, -0.2, 0.95, 0)); // markings down its back
  for (const x of [-1.3, -0.5, 0.3, 1.0]) body.add(box(0.4, 0.6, 0.12, secondary, x, 1.35, 0)); // ridge plates
  // The tail: it whips round when it strikes.
  const tail = new THREE.Group();
  tail.position.set(-1.8, 0, 0);
  tail.add(box(2.2, 0.9, 1.0, HIDE, -1.0, -0.2, 0));
  tail.add(box(1.4, 0.5, 0.5, HIDE, -2.6, -0.5, 0));
  body.add(tail);
  // The head turns a little on its neck to breathe fire (its own mount, see mounts.ts).
  const head = ownMount(root, 'leviathan#head', (t) => {
    t.add(box(1.6, 1.1, 1.4, HIDE, 0.6, 0, 0));
    t.add(box(0.1, 1.0, 2.2, primary, 0.0, 0.4, 0)); // frill
    for (const side of [-1, 1]) {
      const eye = glowBox(0.08, 0.16, 0.2, 0xd8f070);
      eye.position.set(1.42, 0.25, side * 0.45);
      t.add(eye);
    }
    const jaw = new THREE.Group();
    jaw.position.set(0.2, -0.55, 0);
    jaw.add(box(1.4, 0.3, 1.2, 0x223838, 0.7, 0, 0));
    t.add(jaw);
  });
  body.add(head.turret);
  head.turret.position.y -= body.position.y;
  const legs = [-1.1, 1.1].flatMap((x) => [-1, 1].map((side) => {
    const leg = makeLeg(0.8, 0.8, 0.5, HIDE, 0x1a2a2a);
    leg.hip.position.set(x, -0.6, side * 0.8);
    body.add(leg.hip);
    return leg;
  }));
  return setRig(root, {
    ...walker(legs, body, 0.9, 0.3),
    ...mounted('leviathan', root, null),
    // The spines and acid pods fire from its back, on no mount of their own.
    mounts: [head, {}, {}],
    // The tail lashes out to one side and back.
    strike(k) {
      tail.rotation.y = Math.sin(Math.PI * k) * 1.1;
    },
  });
});

// Leviathan's cult are sprites, like other infantry: a crowd of them is cheap to draw.
registerModel('cultist', (faction) => infantry(faction, 'cultist'));
registerModel('zealot', (faction) => infantry(faction, 'zealot'));

// Pivot: units that change shape (see game/pivot.ts). Each pair of modes is drawn by one builder, posed by
// `morph(k)` along its fold, from the first mode (0) to the second (1); each mode's model starts at its own pose.
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

// The siege tank: a battle tank whose four spades swing down and dig in as it plants, its turret rising on a
// column and a sleeve running out of the barrel.
function siegeTank(faction: number, planted: boolean): THREE.Object3D {
  const key = planted ? 'siegeTankPlanted' : 'siegeTank';
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...tracks(2.3, 0.4, 0.45, 0.6));
  root.add(box(2.1, 0.45, 1.1, primary, 0, 0.6, 0));
  root.add(box(0.5, 0.25, 1.16, secondary, 0.85, 0.5, 0));
  const spades = [1, -1].flatMap((end) =>
    [1, -1].map((side) => {
      const g = new THREE.Group();
      g.position.set(end * 0.9, 0.55, side * 0.62);
      g.add(box(0.2, 0.2, 0.2, METAL, 0, 0, 0)); // hinge
      g.add(box(0.12, 0.75, 0.12, METAL, 0, -0.375, 0)); // arm
      g.add(box(0.3, 0.12, 0.34, DARK, 0, -0.75, 0)); // spade
      root.add(g);
      return { g, end };
    }),
  );
  const turret = new THREE.Group();
  turret.add(box(1.0, 0.4, 0.85, primary, 0, 0.2, 0));
  turret.add(box(0.4, 0.12, 0.6, secondary, -0.2, 0.45, 0));
  turret.add(box(0.5, 0.7, 0.5, METAL, 0, -0.35, 0)); // the column it rises on, down in the hull until it plants
  const gun = barrelPivot(key, turret);
  gun.add(box(1.3, 0.16, 0.16, DARK, 0.65, 0, 0));
  const sleeve = box(0.86, 0.11, 0.11, METAL, 0.85, 0, 0); // runs out to 2.1 when planted
  gun.add(sleeve);
  root.add(turret);
  const morph = (k: number) => {
    turret.position.set(-0.1, lerp(0.83, 1.18, k), 0);
    sleeve.position.x = lerp(0.85, 1.65, k);
    // Folded flat along the hull, pointing in to the middle; planted, splayed out and down into the ground.
    for (const s of spades) s.g.rotation.z = s.end * lerp(-Math.PI / 2, 0.5, k);
  };
  morph(planted ? 1 : 0);
  return setRig(root, { turret, ...mounted(key, root, turret, [gun]), morph });
}
registerModel('siegeTank', (faction) => siegeTank(faction, false));
registerModel('siegeTankPlanted', (faction) => siegeTank(faction, true));

// The walker-jet: a slim fuselage on two legs, wings folded up over its back. To fly, the legs swing up behind it,
// the wings fold down and out and the body drops level; it lands the other way round.
function walkerJet(faction: number, flying: boolean): THREE.Object3D {
  const key = flying ? 'walkerJetFlying' : 'walkerJet';
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  body.add(box(1.4, 0.36, 0.56, primary, 0, 0, 0)); // fuselage
  body.add(box(0.4, 0.22, 0.4, GLASS, 0.55, 0.2, 0)); // canopy
  body.add(box(0.3, 0.3, 0.06, secondary, -0.6, 0.3, 0)); // tail fin
  body.add(box(0.3, 0.2, 0.4, METAL, -0.75, 0, 0)); // engine
  {
    const glow = glowBox(0.06, 0.14, 0.3, 0x9fe3ff);
    glow.position.set(-0.93, 0, 0);
    body.add(glow);
  }
  const wings = [1, -1].map((side) => {
    const g = new THREE.Group();
    g.position.set(-0.05, 0.1, side * 0.28);
    g.add(box(0.6, 0.06, 1.0, secondary, 0, 0, side * 0.5));
    body.add(g);
    return { g, side };
  });
  const legs = [1, -1].map((side) => {
    const leg = armouredLeg(0.8, 0.75, 0.22, { guard: primary });
    leg.hip.position.set(-0.1, -0.15, side * 0.22);
    body.add(leg.hip);
    return leg;
  });
  const turret = new THREE.Group();
  turret.position.set(0.55, -0.15, 0);
  turret.add(box(0.2, 0.14, 0.2, METAL, 0, 0.02, 0));
  const gun = barrelPivot(key, turret);
  gun.add(box(0.5, 0.07, 0.07, DARK, 0.22, 0, 0));
  body.add(turret);
  body.position.y = 1.76;
  const walk = walker(legs, body, 1.2, 0.35);
  let pose = flying ? 1 : 0;
  const morph = (k: number) => {
    pose = k;
    if (k > 0) {
      body.position.y = lerp(1.76, 0.1, k);
      for (const leg of legs) {
        leg.hip.rotation.z = lerp(0, -1.42, k);
        leg.knee.rotation.z = 0;
      }
    } else body.position.y = 1.76;
    // Folded up over the back standing, flat out flying.
    for (const w of wings) w.g.rotation.x = w.side * lerp(-1.3, 0, k);
  };
  morph(pose);
  const muzzles = mounted(key, root, turret, [gun]);
  // The walk only while it stands (the fold sets the legs otherwise).
  const animate = (s: AnimState) => {
    if (pose === 0) walk.animate(s);
  };
  return setRig(root, { turret, ...muzzles, morph, animate, ...(flying ? { bank: 0.35, flies: true } : { wreck: walk.wreck }) });
}
registerModel('walkerJet', (faction) => walkerJet(faction, false));
registerModel('walkerJetFlying', (faction) => walkerJet(faction, true));

// Pivot's APC: a wheeled armoured hull with a flak gun on top. Near the fight four short legs push down
// out of its belly and stand it up off its wheels.
function pivotApc(faction: number, legged: boolean): THREE.Object3D {
  const key = legged ? 'pivotApcLegs' : 'pivotApc';
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const hull = new THREE.Group();
  root.add(hull);
  hull.add(...wheels([-0.65, 0.65], 0.5, 0.5));
  hull.add(box(2.0, 0.5, 1.1, primary, 0, 0.7, 0));
  hull.add(box(0.4, 0.3, 1.0, primary, 1.1, 0.62, 0)); // nose
  hull.add(box(1.2, 0.08, 0.9, secondary, -0.2, 0.99, 0)); // roof plate
  hull.add(box(0.06, 0.36, 0.6, DARK, -1.02, 0.7, 0)); // rear door
  const legs = [-0.65, 0.65].flatMap((x) =>
    [-0.3, 0.3].map((z) => {
      const leg = new THREE.Group();
      leg.position.set(x, 0.5, z);
      const strut = box(0.16, 1, 0.16, METAL, 0, -0.5, 0);
      leg.add(strut);
      const foot = box(0.3, 0.1, 0.24, DARK, 0, 0, 0);
      leg.add(foot);
      hull.add(leg);
      return { leg, strut, foot };
    }),
  );
  const turret = new THREE.Group();
  turret.add(box(0.6, 0.28, 0.55, secondary, 0, 0.12, 0));
  const guns = barrelPivot(key, turret);
  guns.add(box(0.35, 0.2, 0.36, METAL, 0.1, 0, 0));
  for (const z of [-0.12, 0.12]) guns.add(box(0.7, 0.07, 0.07, DARK, 0.45, 0, z));
  hull.add(turret);
  let pose = legged ? 1 : 0;
  let phase = 0;
  const morph = (k: number) => {
    pose = k;
    hull.position.y = 0.6 * k;
    turret.position.set(0.25, 1.02, 0);
    // The legs run out of the belly to the ground under the lifted hull.
    const reach = Math.max(0.02, 1.1 * k);
    for (const l of legs) {
      l.strut.scale.y = reach;
      l.strut.position.y = -reach / 2;
      l.foot.position.y = -reach;
    }
  };
  morph(pose);
  const animate = (s: AnimState) => {
    if (pose < 1) return;
    phase += s.speed * s.dt * 4;
    legs.forEach((l, i) => (l.leg.rotation.z = Math.sin(phase + (i % 2) * Math.PI) * 0.25 * Math.min(1, s.speed)));
  };
  return setRig(root, { turret, ...mounted(key, root, turret, [guns]), morph, animate });
}
registerModel('pivotApc', (faction) => pivotApc(faction, false));
registerModel('pivotApcLegs', (faction) => pivotApc(faction, true));

// Pivot's super unit, the Janus: a great walker with twin cannons and flak pods on an arm at its shoulder, whose feet
// are track units. It folds down onto them, thighs forward and shins back under it, and drives as a tank, the flak
// arm swung down flat against its side.
function janus(faction: number, tank: boolean): THREE.Object3D {
  const key = tank ? 'janusTank' : 'janus';
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  body.add(box(1.2, 0.7, 1.6, METAL, 0, 0, 0)); // hips
  const turret = new THREE.Group();
  turret.position.y = 0.3;
  turret.add(box(1.6, 1.1, 1.8, primary, 0, 0.55, 0)); // torso
  turret.add(box(0.2, 0.8, 1.4, secondary, 0.82, 0.55, 0)); // front plate
  turret.add(box(0.5, 0.35, 0.6, GLASS, 0.6, 1.2, 0)); // cockpit
  body.add(turret);
  const guns = barrelPivot(key, turret);
  for (const z of [-0.45, 0.45]) {
    guns.add(box(0.5, 0.36, 0.36, METAL, 0, 0, z)); // breech
    guns.add(box(1.8, 0.16, 0.16, DARK, 1.0, 0, z)); // barrel
  }
  const THIGH = 1.3;
  const SHIN = 1.2;
  const legs = [1, -1].map((side) => {
    const hip = new THREE.Group();
    hip.position.set(0, 0, side * 0.75);
    hip.add(box(0.45, THIGH, 0.45, METAL, 0, -THIGH / 2, 0));
    const knee = new THREE.Group();
    knee.position.y = -THIGH;
    knee.add(box(0.4, SHIN, 0.4, METAL, 0, -SHIN / 2, 0));
    knee.add(box(0.25, 0.7, 0.5, secondary, 0.25, -0.3, 0)); // knee guard
    const ankle = new THREE.Group();
    ankle.position.y = -SHIN;
    ankle.add(box(1.5, 0.4, 0.6, DARK, 0, 0, 0)); // track unit, its foot
    ankle.add(box(1.1, 0.1, 0.62, METAL, 0, 0.2, 0));
    knee.add(ankle);
    body.add(hip);
    hip.add(knee);
    return { hip, knee, ankle };
  });
  // Flak pods ride on the right shoulder (a mount of its own; see game/mounts.ts).
  const flak = ownMount(root, 'janus#flak', (t) => {
    t.add(box(0.4, 0.36, 0.4, METAL, 0, -0.27, 0)); // its post on the shoulder
    t.add(box(0.5, 0.3, 0.5, secondary, 0, -0.05, 0));
  }, (p) => {
    for (const z of [-0.1, 0.1]) p.add(box(0.5, 0.07, 0.07, DARK, 0.22, 0, z));
  });
  // Placed for the standing walker, inside the torso, wherever the torso is; then hung on an arm hinged at the
  // torso's side, which swings the pods down flat against the body when it folds into a tank (they only fire standing).
  flak.turret.position.y -= 2.7 + 0.3;
  const arm = new THREE.Group();
  arm.position.set(flak.turret.position.x, 0.85, 0.96);
  turret.add(box(0.34, 0.3, 0.12, METAL, arm.position.x, 0.85, 0.96)); // the arm's hinge on the torso's side
  arm.add(box(0.16, 0.86, 0.16, METAL, 0, 0.43, 0.06)); // the arm, holding the pods up over the shoulder
  arm.add(flak.turret);
  flak.turret.position.sub(arm.position);
  turret.add(arm);
  body.position.y = 2.7;
  const walk = walker(legs, body, 1.4, 0.3);
  // Folded: thigh forward, shin raked back, the track unit flat on the ground under the hips.
  const THIGH_FOLD = Math.PI / 2;
  const SHIN_FOLD = -0.84;
  let pose = tank ? 1 : 0;
  const ARM_FOLD = 2.7;
  const FOLDED_Y = THIGH * Math.cos(THIGH_FOLD) + SHIN * Math.cos(SHIN_FOLD) + 0.2;
  const morph = (k: number) => {
    pose = k;
    // Eased, so it settles into either shape rather than stopping dead; the body rides at the height the bent
    // legs give it, so the tracks stay on the ground the whole way down instead of sinking and popping back up.
    const e = k * k * (3 - 2 * k);
    arm.rotation.x = ARM_FOLD * e;
    if (k > 0) {
      const thigh = THIGH_FOLD * e;
      const shin = SHIN_FOLD * e;
      // (Trimmed to land exactly at the tank's ride height, which its mounts are measured from.)
      body.position.y = THIGH * Math.cos(thigh) + SHIN * Math.cos(shin) + 0.2 + (1.0 - FOLDED_Y) * e;
      for (const l of legs) {
        l.hip.rotation.z = thigh;
        l.knee.rotation.z = shin - thigh;
        l.ankle.rotation.z = -shin;
      }
    } else body.position.y = 2.7;
  };
  morph(pose);
  const animate = (s: AnimState) => {
    if (pose === 0) walk.animate(s);
  };
  return setRig(root, { turret, ...mounted(key, root, turret, [guns]), mounts: [flak], morph, animate, ...(tank ? {} : { wreck: walk.wreck }) });
}
registerModel('janus', (faction) => janus(faction, false));
registerModel('janusTank', (faction) => janus(faction, true));

// Overwatch's telescope optic: a tube along +x from 0 to `len`, a glowing lens set at its mouth and a hood of
// short plates round the rim standing out past it, so the lens sits inside the end of the barrel.
function telescope(r: number, len: number, tubeColor: number, lensColor = 0x9fdcff): THREE.Group {
  const g = new THREE.Group();
  const tube = cylinder(r, r, len, 12, tubeColor);
  tube.rotation.z = Math.PI / 2;
  tube.position.x = len / 2;
  g.add(tube);
  const lens = cylinder(r * 0.78, r * 0.78, 0.04, 16, lensColor);
  lens.material = glowMaterial(lensColor);
  lens.userData.noShadow = true;
  lens.rotation.z = Math.PI / 2;
  lens.position.x = len + 0.01;
  g.add(lens);
  const hood = r * 0.5;
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    const plate = box(hood, r * 0.82, r * 0.16, DARK, len + hood / 2 - 0.03, Math.cos(a) * r * 0.94, Math.sin(a) * r * 0.94);
    plate.rotation.x = -a;
    g.add(plate);
  }
  return g;
}

// A thin mast with crossbars on a square base, a small dish on one side and a lit tip, standing up from
// y = 0 (Overwatch's radios). The tip glows in the side's colour, brightened and a touch more saturated.
const ANTENNA = 0x9aa0a8;
function radioMast(h: number, w: number, bars: number, faction: number): THREE.Group {
  const g = new THREE.Group();
  g.add(box(w * 5, w * 1.6, w * 5, ANTENNA, 0, w * 0.8, 0)); // square base
  g.add(box(w, h, w, ANTENNA, 0, h / 2, 0));
  for (let k = 1; k <= bars; k++) g.add(box(w * 0.8, w * 0.8, h * 0.28 * (1 - k * 0.2), ANTENNA, 0, h * (0.35 + k * 0.17), 0));
  const dish = cylinder(w * 3.6, w * 1.3, w * 1.3, 10, ANTENNA); // the dish, on a short stub off the mast
  dish.rotation.z = Math.PI / 2.6;
  dish.position.set(w * 1.1, h * 0.5, 0);
  g.add(dish);
  const tip = glowBox(w * 1.8, w * 1.8, w * 1.8, tipColour(factionColors(faction).primary));
  tip.position.y = h + w * 0.6;
  g.add(tip);
  return g;
}

/** A side's colour as a lamp: more saturated and lit, so coral glows red and blue glows a bright blue. */
function tipColour(primary: number): number {
  const c = new THREE.Color(primary);
  const hsl = { h: 0, s: 0, l: 0 };
  c.getHSL(hsl);
  c.setHSL(hsl.h, Math.min(1, hsl.s * 1.35 + 0.1), Math.min(0.62, Math.max(0.5, hsl.l)));
  return c.getHex();
}

// Overwatch's sniper drone: a slim flat body on four ducted fans, a telescope sight in the nose, a radio mast
// on its back and a long rifle slung under the belly. Drawn a size up from a scout drone, so it reads from afar.
const DRONE_K = 1.4;
registerModel('sniperDrone', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const k = DRONE_K;
  const root = new THREE.Group();
  root.add(box(0.9 * k, 0.18 * k, 0.36 * k, primary, 0, 0.02 * k, 0)); // body
  root.add(box(0.5 * k, 0.06 * k, 0.3 * k, secondary, -0.1 * k, 0.14 * k, 0)); // spine plate
  {
    const sight = telescope(0.08 * k, 0.16 * k, DARK);
    sight.position.set(0.42 * k, 0.0, 0);
    root.add(sight);
    const mast = radioMast(0.32 * k, 0.025 * k, 2, faction);
    mast.position.set(-0.25 * k, 0.17 * k, 0);
    root.add(mast);
  }
  const fans: { group: THREE.Group; spin: number }[] = [];
  for (const [x, z] of [[0.32, 0.42], [0.32, -0.42], [-0.32, 0.42], [-0.32, -0.42]]) {
    root.add(box(0.06 * k, 0.05 * k, 0.34 * k, METAL, x * k, 0.05 * k, (z / 2 + Math.sign(z) * 0.02) * k)); // arm out to the fan
    root.add(box(0.32 * k, 0.08 * k, 0.32 * k, DARK, x * k, 0.08 * k, z * k)); // duct
    const g = new THREE.Group();
    g.position.set(x * k, 0.13 * k, z * k);
    g.add(box(0.28 * k, 0.02 * k, 0.05 * k, METAL, 0, 0, 0));
    root.add(g);
    fans.push({ group: g, spin: 40 });
  }
  const turret = new THREE.Group();
  turret.position.set(0.05 * k, -0.12 * k, 0);
  turret.add(box(0.2 * k, 0.1 * k, 0.12 * k, METAL, 0, 0.04 * k, 0)); // the gun's hanger under the belly
  const gun = barrelPivot('sniperDrone', turret);
  gun.add(box(0.36 * k, 0.08 * k, 0.08 * k, DARK, 0.1 * k, 0, 0)); // receiver
  gun.add(box(1.1 * k, 0.035 * k, 0.035 * k, DARK, 0.8 * k, 0, 0)); // long barrel
  gun.add(box(0.08 * k, 0.06 * k, 0.06 * k, METAL, 1.32 * k, 0, 0)); // muzzle brake
  root.add(turret);
  return setRig(root, { turret, ...mounted('sniperDrone', root, turret, [gun]), bank: 0.15, flies: true, animate: rotors(fans) });
});

// Overwatch's watch strider: a strider whose cockpit is a telescope pod, with a short carbine-cannon slung
// under it. It walks up with the line and spots for the drones.
registerModel('watchStrider', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 1.55;
  root.add(body);
  const turret = new THREE.Group();
  turret.add(box(0.95, 0.5, 0.7, primary, -0.05, 0.1, 0)); // pod
  turret.add(box(0.55, 0.14, 0.8, secondary, -0.2, 0.42, 0)); // roof plate
  {
    const sight = telescope(0.2, 0.3, DARK);
    sight.position.set(0.38, 0.14, 0);
    turret.add(sight);
    const mast = radioMast(0.5, 0.04, 2, faction);
    mast.position.set(-0.35, 0.49, 0.22);
    turret.add(mast);
  }
  turret.add(box(0.3, 0.16, 0.2, METAL, 0.2, -0.2, 0)); // the gun's cradle
  const gun = barrelPivot('watchStrider', turret);
  gun.add(box(0.3, 0.14, 0.14, DARK, 0.05, 0, 0)); // breech
  gun.add(box(0.5, 0.07, 0.07, DARK, 0.4, 0, 0)); // short barrel
  body.add(turret);
  const legs = [-1, 1].map((side) => {
    const leg = makeLeg(0.75, 0.8, 0.16, METAL, DARK);
    leg.hip.position.set(-0.05, -0.05, side * 0.3);
    body.add(leg.hip);
    return leg;
  });
  return setRig(root, { turret, ...walker(legs, body, 0.9, 0.5), ...mounted('watchStrider', root, turret, [gun]) });
});

// Overwatch's super unit, the Eye: a tall two-legged walker whose head is one great optic, a heavy
// rifle along the left side of it and twin point guns riding on the right.
registerModel('eye', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 3.7;
  root.add(body);
  body.add(box(0.9, 0.6, 1.2, METAL, 0, 0, 0)); // hips
  const turret = new THREE.Group();
  turret.position.y = 0.4;
  turret.add(box(0.5, 0.5, 0.5, METAL, 0, 0.1, 0)); // neck
  turret.add(box(1.5, 1.1, 1.3, primary, 0, 0.75, 0)); // head
  turret.add(box(1.1, 0.12, 1.1, secondary, -0.1, 1.36, 0)); // its crown plate
  turret.add(box(0.12, 0.9, 0.9, secondary, 0.77, 0.75, 0)); // the optic's collar
  {
    const optic = telescope(0.38, 0.45, secondary); // the great lens, set in a short telescope barrel
    optic.position.set(0.8, 0.75, 0);
    turret.add(optic);
    const mast = radioMast(0.9, 0.06, 3, faction); // radio mast at the back
    mast.position.set(-0.42, 1.42, 0.3);
    turret.add(mast);
  }
  body.add(turret);
  // The heavy rifle: a long barrel on a pivot at the side of the head.
  const gun = barrelPivot('eye', turret);
  gun.add(box(0.7, 0.26, 0.26, DARK, 0.1, 0, 0)); // receiver
  gun.add(box(2.6, 0.1, 0.1, DARK, 1.6, 0, 0)); // barrel
  gun.add(box(0.2, 0.16, 0.16, METAL, 2.9, 0, 0)); // muzzle brake
  turret.add(box(0.3, 0.3, 0.12, METAL, 0.2, 0.3, -0.69)); // the rifle's bracket on the head
  const legs = [-1, 1].map((side) => {
    const leg = armouredLeg(1.8, 1.8, 0.38, { guard: secondary });
    leg.hip.position.set(0, 0, side * 0.5);
    body.add(leg.hip);
    return leg;
  });
  const guns = ownMount(root, 'eye#guns', (t) => {
    t.add(box(0.3, 0.28, 0.3, METAL, 0, 0, -0.12)); // its post on the head's side
  }, (p) => {
    p.add(box(0.22, 0.12, 0.26, METAL, 0, 0, 0)); // breech
    for (const z of [-0.08, 0.08]) p.add(box(0.55, 0.05, 0.05, DARK, 0.25, 0, z));
  });
  turret.add(guns.turret);
  guns.turret.position.y -= body.position.y + turret.position.y;
  return setRig(root, {
    turret,
    ...walker(legs, body, 1.6, 0.3),
    ...mounted('eye', root, turret, [gun]),
    mounts: [guns],
  });
});

// Howl: the subwoofer truck (a turning speaker cabinet on the bed, a light gun on the cab), the sonic cannon (a tank with one
// great ribbed horn for a gun) and the Shatterbird (a delta-winged plane with horn pods under its wings).
/** A horn lying along +x, its throat at `x` and its mouth `length` further on. */
function horn(mouth: number, throat: number, length: number, color: number, x: number, y = 0, z = 0): THREE.Mesh {
  const h = cylinder(mouth, throat, length, 12, color, x + length / 2, y, z);
  h.rotation.z = -Math.PI / 2;
  return h;
}
registerModel('loudspeakerTruck', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...wheels([-0.75, 0.15, 0.85], 0.48, 0.46));
  root.add(box(2.3, 0.25, 1.0, METAL, 0, 0.52, 0));
  root.add(box(0.6, 0.6, 0.98, primary, 0.85, 0.95, 0)); // cab
  root.add(box(0.06, 0.25, 0.7, GLASS, 1.16, 1.05, 0));
  root.add(box(1.3, 0.32, 0.95, primary, -0.35, 0.8, 0)); // the bed, with the amplifiers in it
  root.add(box(0.5, 0.12, 0.8, DARK, -0.7, 1.0, 0));
  const turret = new THREE.Group();
  turret.position.set(-0.45, 1.0, 0);
  turret.add(box(0.5, 0.14, 0.5, DARK, 0, 0, 0)); // the turntable
  const cabinet = barrelPivot('loudspeakerTruck', turret);
  cabinet.add(box(0.7, 0.72, 0.92, secondary, 0, 0, 0)); // the subwoofer cabinet
  cabinet.add(box(0.05, 0.62, 0.82, DARK, 0.36, 0, 0)); // its grille
  for (const z of [-0.2, 0.2]) cabinet.add(horn(0.19, 0.07, 0.1, METAL, 0.31, 0, z)); // two big cones
  root.add(turret);
  // A light machine gun on the cab roof.
  const gun = ownMount(root, 'loudspeakerTruck#gun', (t) => {
    t.add(box(0.26, 0.14, 0.26, METAL, 0, 0.07, 0));
  }, (pivot) => {
    pivot.add(box(0.5, 0.06, 0.06, DARK, 0.25, 0, 0));
  });
  return setRig(root, { turret, ...mounted('loudspeakerTruck', root, turret, [cabinet]), mounts: [gun] });
});
registerModel('sonicCannon', (faction) => {
  // A tank whose gun is a horn: a mantlet and collar join it to the turret, a ring halfway up and one at the
  // rim, a cone in its dark mouth. The amplifier stack sits on the turret's back.
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...tracks(2.3, 0.4, 0.45, 0.6));
  root.add(box(2.1, 0.45, 1.1, primary, 0, 0.6, 0));
  root.add(box(0.5, 0.25, 1.16, secondary, 0.85, 0.5, 0));
  for (const side of [-1, 1]) root.add(box(1.5, 0.14, 0.05, secondary, -0.1, 0.72, side * 0.575)); // skirt stripe
  root.add(box(0.1, 0.2, 0.5, DARK, -1.07, 0.65, 0)); // exhaust
  const turret = new THREE.Group();
  turret.position.set(-0.1, 0.83, 0);
  turret.add(box(1.1, 0.42, 0.9, primary, -0.05, 0.21, 0));
  turret.add(box(0.36, 0.46, 0.95, secondary, -0.6, 0.23, 0)); // the amplifier stack
  for (const y of [0.12, 0.24, 0.36]) turret.add(box(0.05, 0.05, 0.7, DARK, -0.79, y, 0)); // its vents
  turret.add(box(0.2, 0.06, 0.2, DARK, -0.15, 0.44, 0.2)); // hatch
  const gun = barrelPivot('sonicCannon', turret);
  gun.add(box(0.3, 0.4, 0.62, secondary, 0.1, 0, 0)); // the mantlet
  gun.add(cylinder(0.14, 0.14, 0.5, 12, DARK, 0.4, 0, 0).rotateZ(-Math.PI / 2)); // the throat
  gun.add(cylinder(0.24, 0.24, 0.12, 12, secondary, 0.64, 0, 0).rotateZ(-Math.PI / 2)); // the collar
  gun.add(horn(0.45, 0.13, 0.66, METAL, 0.64));
  gun.add(cylinder(0.33, 0.33, 0.06, 12, secondary, 0.95, 0, 0).rotateZ(-Math.PI / 2)); // the ring halfway up
  gun.add(cylinder(0.48, 0.48, 0.07, 12, secondary, 1.28, 0, 0).rotateZ(-Math.PI / 2)); // the rim
  gun.add(cylinder(0.4, 0.4, 0.02, 12, DARK, 1.325, 0, 0).rotateZ(-Math.PI / 2)); // the dark mouth
  gun.add(cylinder(0.02, 0.12, 0.25, 8, METAL, 1.42, 0, 0).rotateZ(-Math.PI / 2)); // the cone
  root.add(turret);
  return setRig(root, { turret, ...mounted('sonicCannon', root, turret, [gun]) });
});

// Serum: mutant beasts in a harness of the side's colour, the pen truck (a cage on the back), the dart truck and
// the giant gorilla. A raging beast is drawn swollen and red by the entity view (see game/moods.ts).
const FUR = 0x6a625a;
/** A four-legged beast along +x: body `len` long at `h` up, head and snout in front, a harness band and a tail. */
// A Serum beast. The wolf is grey in a harness and saddle cloth of its side's colour; the tiger's fur
// is its side's colour (a mutant: orange for the Carnelian Menagerie), its harness the trim, so two
// Serum sides' beasts tell apart at a glance.
function beast(faction: number, k: number, tiger: boolean): { root: THREE.Group; rig: Partial<ModelRig> } {
  const { primary, secondary } = factionColors(faction);
  const fur = tiger ? primary : FUR;
  const strap = tiger ? secondary : primary;
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 0.45 * k;
  root.add(body);
  body.add(box(0.7 * k, 0.26 * k, 0.26 * k, fur, 0, 0, 0));
  body.add(box(0.12 * k, 0.3 * k, 0.3 * k, strap, 0.2 * k, 0, 0)); // harness
  body.add(box(0.34 * k, 0.04 * k, 0.32 * k, strap, -0.05 * k, 0.16 * k, 0)); // saddle cloth over the back
  for (const x of [-0.2, 0, 0.2]) body.add(box(0.06 * k, 0.08 * k, 0.04 * k, secondary, (x - 0.05) * k, 0.15 * k, 0)); // spines down its back
  if (tiger) for (const x of [-0.28, -0.12, 0.05]) body.add(box(0.04 * k, 0.27 * k, 0.27 * k, DARK, x * k, 0, 0));
  const tail = box(0.3 * k, 0.05 * k, 0.05 * k, fur, -0.45 * k, 0.06 * k, 0);
  tail.rotation.z = 0.35;
  body.add(tail);
  const head = new THREE.Group();
  head.position.set(0.45 * k, 0.08 * k, 0);
  head.add(box(0.26 * k, 0.2 * k, 0.2 * k, fur, 0, 0, 0));
  head.add(box(0.14 * k, 0.08 * k, 0.12 * k, fur, 0.19 * k, -0.06 * k, 0)); // snout
  for (const side of [-1, 1]) head.add(box(0.05 * k, 0.1 * k, 0.05 * k, fur, -0.06 * k, 0.13 * k, side * 0.06 * k)); // ears
  body.add(head);
  const legs = [-0.25, 0.25].flatMap((x) => [-1, 1].map((side) => {
    const leg = makeLeg(0.2 * k, 0.2 * k, 0.07 * k, fur, DARK);
    leg.hip.position.set(x * k, -0.1 * k, side * 0.09 * k);
    body.add(leg.hip);
    return leg;
  }));
  return {
    root,
    rig: {
      ...walker(legs, body, 1.4, 0.5),
      strike(t: number) {
        head.position.x = (0.45 + Math.sin(Math.PI * t) * 0.12) * k;
      },
    },
  };
}
registerModel('wolf', (faction) => {
  const { root, rig } = beast(faction, 1, false);
  return setRig(root, { ...rig, ...mounted('wolf', root, null) });
});
registerModel('tiger', (faction) => {
  // The wolf's shape at 1.7 times the size, striped (its snout's tip is at 1.2, 0.75: its mount's muzzle).
  const { root, rig } = beast(faction, 1.69, true);
  return setRig(root, { ...rig, ...mounted('tiger', root, null) });
});
registerModel('penTruck', (faction) => {
  // A big two-axle stake truck in the shape of the old supply truck: a tall cab with a ring-mounted machine gun
  // on its roof, and on the bed a barred cage under a lid in the trim, with a tiger (in its side's colour) in it.
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...wheels([-0.85, 0.85], 0.62, 0.56));
  root.add(box(2.7, 0.3, 1.16, METAL, 0, 0.66, 0)); // chassis
  root.add(box(0.8, 0.75, 1.14, primary, 0.88, 1.17, 0)); // cab
  root.add(box(0.06, 0.32, 0.84, GLASS, 1.29, 1.32, 0)); // windscreen
  root.add(box(0.06, 0.24, 0.7, DARK, 1.29, 0.95, 0)); // grille
  root.add(box(1.75, 0.1, 1.12, METAL, -0.45, 0.86, 0)); // the cage floor
  for (const x of [-1.3, -0.88, -0.45, -0.02, 0.4]) for (const z of [-0.53, 0.53]) root.add(box(0.06, 0.95, 0.06, DARK, x, 1.385, z)); // bars
  for (const z of [-0.27, 0, 0.27]) root.add(box(0.06, 0.95, 0.06, DARK, -1.3, 1.385, z)); // the gate
  root.add(box(1.8, 0.1, 1.2, secondary, -0.45, 1.88, 0)); // the lid
  root.add(box(0.8, 0.45, 0.55, primary, -0.45, 1.14, 0)); // what's inside
  const turret = new THREE.Group();
  turret.position.set(...mountOf('penTruck')!.turret);
  turret.add(cylinder(0.24, 0.28, 0.1, 8, METAL, 0, 0.05, 0)); // the ring mount
  turret.add(box(0.1, 0.22, 0.1, DARK, 0, 0.2, 0)); // its post
  const gun = barrelPivot('penTruck', turret);
  gun.add(box(0.3, 0.12, 0.14, DARK, 0.03, 0.01, 0)); // receiver
  gun.add(box(0.58, 0.06, 0.06, DARK, 0.33, 0, 0)); // barrel
  root.add(turret);
  return setRig(root, { turret, ...mounted('penTruck', root, turret, [gun]) });
});
registerModel('dartTruck', (faction) => {
  // A three-axle box van. The dart launcher (the serum gun, its magazine in vial red) rides on the roof at the
  // back, over a rack of serum canisters; the long cannon sits on the cab on a dark ring, with a muzzle brake
  // and a small shield.
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...wheels([-0.8, 0.05, 0.85], 0.5, 0.5));
  root.add(box(2.5, 0.25, 1.0, METAL, 0, 0.55, 0));
  root.add(box(0.7, 0.75, 1.02, primary, 0.88, 1.02, 0)); // cab
  root.add(box(0.06, 0.3, 0.8, GLASS, 1.24, 1.15, 0));
  root.add(box(0.12, 0.26, 0.9, DARK, 1.27, 0.65, 0)); // bumper
  root.add(box(1.7, 1.0, 1.06, primary, -0.35, 1.17, 0)); // the van body
  root.add(box(1.72, 0.18, 1.08, secondary, -0.35, 1.25, 0)); // its band
  root.add(box(0.34, 0.34, 1.1, 0xc04050, -0.3, 0.95, 0)); // a vial-red mark on each side
  root.add(box(0.32, 0.06, 0.94, METAL, -1.33, 0.72, 0)); // the canister shelf
  for (const z of [-0.3, 0, 0.3]) root.add(cylinder(0.11, 0.11, 0.5, 8, 0xc04050, -1.36, 1.01, z)); // serum canisters
  root.add(box(0.06, 0.1, 0.94, METAL, -1.46, 1.1, 0)); // the rail holding them in
  const turret = new THREE.Group();
  turret.position.set(...mountOf('dartTruck')!.turret);
  turret.add(box(0.5, 0.2, 0.5, secondary, 0, 0.1, 0));
  const tube = barrelPivot('dartTruck', turret);
  tube.add(box(0.7, 0.14, 0.14, METAL, 0.35, 0, 0)); // the dart launcher
  tube.add(box(0.3, 0.24, 0.3, 0xc04050, -0.05, 0, 0)); // its magazine
  root.add(turret);
  const gun = ownMount(root, 'dartTruck#gun', (t) => {
    t.add(cylinder(0.24, 0.26, 0.08, 10, DARK, 0, 0.04, 0)); // the dark ring base
    t.add(box(0.34, 0.16, 0.34, secondary, 0, 0.15, 0));
  }, (pivot) => {
    pivot.add(box(0.95, 0.09, 0.09, DARK, 0.5, 0, 0)); // the long cannon
    pivot.add(box(0.14, 0.14, 0.15, DARK, 1.0, 0, 0)); // its muzzle brake
    pivot.add(box(0.2, 0.13, 0.13, METAL, 0.05, 0, 0)); // breech
    pivot.add(box(0.05, 0.22, 0.36, secondary, 0.25, 0.02, 0)); // gun shield
  });
  return setRig(root, { turret, ...mounted('dartTruck', root, turret, [tube]), mounts: [gun] });
});
/** A gorilla's arm: a shoulder group that swings for a strike, holding an upper arm, a forearm and a fist. */
function apeArm(side: number, x: number, y: number, z: number, lean: number, fur: number): { shoulder: THREE.Group; fore: THREE.Group } {
  const shoulder = new THREE.Group();
  shoulder.position.set(x, y, side * z);
  const arm = new THREE.Group();
  arm.rotation.z = lean; // swung forward a little, so the knuckles land ahead of the shoulder
  shoulder.add(arm);
  arm.add(box(0.55, 1.25, 0.55, fur, 0, -0.55, 0)); // upper arm
  const fore = new THREE.Group();
  fore.position.y = -1.1;
  arm.add(fore);
  fore.add(box(0.6, 1.1, 0.6, fur, 0, -0.5, 0)); // forearm
  fore.add(box(0.75, 0.42, 0.68, DARK, 0.08, -1.1, 0)); // fist, knuckles down
  return { shoulder, fore };
}

/** A gorilla's legs and rig: short legs, arms that come up and slam down. */
function apeRig(root: THREE.Group, body: THREE.Group, arms: THREE.Group[], fur: number): THREE.Object3D {
  const legs = [-1, 1].map((side) => {
    const leg = makeLeg(0.75, 0.75, 0.45, fur, DARK);
    leg.hip.position.set(-0.35, -0.75, side * 0.5);
    body.add(leg.hip);
    return leg;
  });
  return setRig(root, {
    ...walker(legs, body, 1.4, 0.3),
    ...mounted('gorilla', root, null),
    strike(k) {
      for (const a of arms) a.rotation.z = Math.sin(Math.PI * k) * 1.4;
    },
  });
}

/** A leaning ape's body: torso sunk to meet the legs, head raised a little, short legs under it. */
function apeBody(root: THREE.Group, lean: number, headY: number): THREE.Group {
  const body = new THREE.Group();
  body.position.y = 2.2;
  root.add(body);
  const torso = box(1.6, 1.7, 1.8, FUR, 0.05, -0.15, 0);
  torso.rotation.z = -lean;
  body.add(torso);
  body.add(box(0.7, 0.65, 0.75, FUR, 0.98, headY, 0)); // head
  body.add(box(0.12, 0.4, 0.5, 0x3a3430, 1.35, headY - 0.05, 0)); // face
  return body;
}

/** Fitted-plate arms: a shoulder plate with two trim bars, a gauntlet over the forearm stopping at the wrist. */
function apeArms(body: THREE.Group, primary: number, secondary: number, y: number, lean: number): THREE.Group[] {
  return [-1, 1].map((side) => {
    const { shoulder, fore } = apeArm(side, 0.5, y, 1.1, lean, FUR);
    shoulder.add(box(0.85, 0.3, 0.82, primary, 0.02, 0.14, 0)); // shoulder plate
    for (const x of [-0.22, 0.28]) shoulder.add(box(0.1, 0.1, 0.86, secondary, x, 0.32, 0));
    fore.add(box(0.68, 0.72, 0.68, primary, 0.02, -0.42, 0)); // gauntlet, to the wrist
    fore.add(box(0.7, 0.1, 0.7, secondary, 0.02, -0.74, 0)); // its cuff at the wrist
    body.add(shoulder);
    return shoulder;
  });
}

/** A tank of serum lying along the spine plate, strapped to it. */
function backTank(body: THREE.Group, primary: number, x: number, y: number, tilt: number): void {
  const tank = new THREE.Group();
  tank.position.set(x, y, 0);
  tank.rotation.z = tilt;
  tank.add(cylinder(0.3, 0.3, 1.0, 10, 0xc04050, 0, 0, 0).rotateZ(Math.PI / 2));
  for (const dx of [-0.3, 0.3]) tank.add(cylinder(0.33, 0.33, 0.08, 10, primary, dx, 0, 0).rotateZ(Math.PI / 2)); // straps
  body.add(tank);
}

/** A dark strap from (x1, y1) to (x2, y2) in the body's side view, at `z`. */
function strapXY(x1: number, y1: number, x2: number, y2: number, z: number, w = 0.16, t = 0.08): THREE.Mesh {
  const s = box(Math.hypot(x2 - x1, y2 - y1), t, w, DARK, (x1 + x2) / 2, (y1 + y2) / 2, z);
  s.rotation.z = Math.atan2(y2 - y1, x2 - x1);
  return s;
}
registerModel('gorilla', (faction) => {
  // A war ape leaning forward on its knuckles, in plate that follows its body: a chest plate and a spine plate
  // tied by dark straps over its shoulders, injector cans and a serum tank on the spine plate, barred shoulder
  // plates, gauntlets to the wrist.
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = apeBody(root, 0.2, 0.75);
  const spine = box(1.4, 0.2, 0.95, primary, -0.25, 0.8, 0);
  spine.rotation.z = -0.15;
  body.add(spine);
  for (const x of [0.05, 0.35]) body.add(cylinder(0.11, 0.11, 0.26, 8, 0xc04050, x, 0.95 - x * 0.15, 0)); // injector cans
  backTank(body, primary, -0.75, 0.75, Math.PI / 2 - 0.2);
  const chest = box(0.12, 1.0, 1.1, primary, 0.873, -0.317, 0);
  chest.rotation.z = -0.2;
  body.add(chest); // the chest plate
  for (const side of [-1, 1]) {
    body.add(strapXY(0.943, 0.128, 1.027, 0.54, side * 0.55)); // up the chest
    body.add(strapXY(1.027, 0.54, 0.419, 0.663, side * 0.55, 0.15, 0.09)); // over the top, to the spine plate
  }
  const arms = apeArms(body, primary, secondary, 0.45, 0.22);
  return apeRig(root, body, arms, FUR);
});

/** The Shatterbird's belly turret, where the booms leave from (as its mount says). */
function shatterTurret(root: THREE.Group): THREE.Group {
  const turret = new THREE.Group();
  turret.position.set(0.3, -0.05, 0);
  turret.add(box(0.4, 0.2, 0.4, DARK, 0, 0.36, 0));
  root.add(turret);
  return turret;
}

/** A flat shape from points in (x, z), mirrored across z = 0, `depth` thick upward from y, its edges bevelled out by `bevel` (and as far up and down). */
function plate(half: [number, number][], depth: number, bevel: number, color: number, y: number): THREE.Mesh {
  const pts = [...half, ...half.slice().reverse().filter(([, z]) => z > 0).map(([x, z]) => [x, -z] as [number, number])];
  const shape = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, -z)));
  const g = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1 });
  g.rotateX(-Math.PI / 2); // the shape's y becomes -z, its depth goes up
  const m = new THREE.Mesh(markShared(g), flatMaterial(color));
  m.position.y = y + bevel;
  return m;
}

/** A fin: a swept triangle standing on (x, y, z), its root `root` long running back, leaning out by `cant`. */
function finPlate(color: number, x: number, y: number, z: number, cant: number, root = 0.75, height = 0.7): THREE.Mesh {
  const shape = new THREE.Shape([new THREE.Vector2(0.05, -0.02), new THREE.Vector2(-root, -0.02), new THREE.Vector2(-root - 0.12, height)]);
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.07, bevelEnabled: false });
  g.translate(0, 0, -0.035);
  const m = new THREE.Mesh(markShared(g), flatMaterial(color));
  m.position.set(x, y, z);
  m.rotation.x = cant;
  return m;
}

/** The wing: wing (top at y 0.6), bevelled leading edge ending under the nacelles, nacelles with coned horns, the coned tail horn. */
function shatterWing5(root: THREE.Group, primary: number, secondary: number): void {
  root.add(plate([[1.3, 0], [-0.64, 3.2], [-1.0, 3.2], [-0.6, 2.35], [-1.1, 1.6], [-0.6, 0.95], [-0.9, 0.4], [-0.9, 0]], 0.3, 0, primary, 0.3));
  root.add(plate([[1.47, 0], [-0.5, 3.25], [-0.62, 3.18], [1.28, 0]], 0.02, 0.14, secondary, 0.31));
  for (const side of [-1, 1]) {
    const z = side * 3.32;
    root.add(cylinder(0.09, 0.17, 0.9, 10, DARK, -0.6, 0.45, z).rotateZ(Math.PI / 2)); // the nacelle, tapering back
    root.add(horn(0.3, 0.12, 0.6, METAL, -0.15, 0.45, z)); // the horn pod, mouth forward
    root.add(cylinder(0.32, 0.32, 0.05, 12, secondary, 0.43, 0.45, z).rotateZ(-Math.PI / 2)); // its rim
    root.add(cylinder(0.26, 0.26, 0.02, 12, DARK, 0.46, 0.45, z).rotateZ(-Math.PI / 2)); // dark mouth
    root.add(cylinder(0.02, 0.09, 0.18, 8, METAL, 0.53, 0.45, z).rotateZ(-Math.PI / 2)); // cone
  }
  root.add(cylinder(0.34, 0.34, 0.08, 12, secondary, -0.93, 0.55, 0).rotateZ(Math.PI / 2)); // the tail horn's ring
  root.add(cylinder(0.3, 0.13, 0.5, 12, METAL, -1.22, 0.55, 0).rotateZ(Math.PI / 2)); // the tail horn, mouth back
  root.add(cylinder(0.25, 0.25, 0.02, 12, DARK, -1.475, 0.55, 0).rotateZ(Math.PI / 2));
  root.add(cylinder(0.02, 0.09, 0.18, 8, METAL, -1.55, 0.55, 0).rotateZ(Math.PI / 2));
}

/** The airframe on top of the wing: body, fins, and a framed cockpit: the body's tip is a dark wedge, the glass block sits on body and wedge, a dark U `frame` tall hugs its back and sides. */
function shatterFramed(root: THREE.Group, primary: number, secondary: number, frame: number, rim = 0.1): void {
  shatterWing5(root, primary, secondary);
  root.add(plate([[0.39, 0], [0.39, 0.51], [0.3, 0.6], [-0.8, 0.6], [-0.8, 0]], 0.25, 0, primary, 0.59)); // the body
  root.add(plate([[0.95, 0], [0.4, 0.508], [0.4, 0]], 0.26, 0, DARK, 0.585)); // the dark wedge at its tip
  root.add(plate([[0.78, 0], [0.5, 0.26], [0.12, 0.26], [0.12, 0]], 0.14, 0, GLASS, 0.835)); // the cockpit
  root.add(plate([[0.11, 0], [0.11, 0.25], [0.5, 0.25], [0.5 + rim * 0.6, 0.25 + rim], [0.11 - rim * 0.8, 0.25 + rim], [0.11 - rim * 0.8, 0]], frame, 0, DARK, 0.83)); // the U frame, `rim` wide
  for (const side of [-1, 1]) {
    root.add(box(1.25, 0.07, 0.2, DARK, -0.3, 0.63, side * 1.6)); // base rail
    root.add(finPlate(secondary, 0.25, 0.65, side * 1.6, 0, 1.0, 0.9));
  }
}
// A flying wing after the stealth bombers. The wing, its leading edge and the body are each one flat shape cut
// to the plane's outline and laid edge to edge or one on the other. The leading edge is bevelled to a point;
// horn pods in dark nacelles close off the wingtips; a horn in the tail, its ring closing off the square tail;
// the cockpit glass sits in a dark U frame over a dark nose wedge; two fins stand on dark rails out on the wing.
// The booms leave from a "turret" under the belly.
registerModel('shatterbird', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  shatterFramed(root, primary, secondary, 0.09, 0.17);
  const turret = shatterTurret(root);
  return setRig(root, { turret, ...mounted('shatterbird', root, turret), bank: 0.9, flies: true });
});

// Bulwark: works that move forward and stay put.

/** A side profile (points in x, y) given `width` across the hull, centred on z: sloped plates without boxes poking out of them. */
function profile(points: [number, number][], width: number, color: number, z = 0): THREE.Mesh {
  const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
  g.translate(0, 0, z - width / 2);
  return new THREE.Mesh(markShared(g), flatMaterial(color));
}

/** Granite-grey precast concrete, for what Bulwark casts rather than welds. */
const PRECAST = 0xb3ada1;

// The assault gun: no turret, a sloped casemate on a tank's hull with the gun in a round mantlet in its face,
// a commander's cupola on the roof and spare track links on the glacis.
registerModel('assaultGun', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...tracks(2.5, 0.42, 0.45, 0.62));
  root.add(profile([[-1.2, 0.4], [1.05, 0.4], [1.3, 0.62], [1.2, 0.72], [-1.2, 0.72]], 1.2, primary)); // the lower hull
  root.add(profile([[-1.15, 0.72], [1.15, 0.72], [0.45, 1.22], [-1.05, 1.22]], 1.08, primary)); // the casemate
  root.add(profile([[-1.07, 1.22], [0.47, 1.22], [0.42, 1.27], [-1.07, 1.27]], 1.1, secondary)); // its roof band
  // The mantlet: a squat round shield on the sloped face, the gun out of it.
  const mantlet = cylinder(0.22, 0.24, 0.34, 10, primary, 1.0, 0.92, 0);
  mantlet.rotation.z = Math.PI / 2;
  root.add(mantlet);
  root.add(box(0.95, 0.13, 0.13, DARK, 1.6, 0.92, 0)); // the gun
  root.add(box(0.16, 0.18, 0.18, DARK, 2.0, 0.92, 0)); // its muzzle brake
  root.add(cylinder(0.17, 0.19, 0.16, 8, secondary, -0.45, 1.35, 0.25)); // the commander's cupola
  for (const z of [-0.35, 0.35]) root.add(box(0.12, 0.06, 0.3, DARK, 1.12, 0.7, z)); // spare track links
  return setRig(root, { ...mounted('assaultGun', root, null) });
});

/** The Keep's running gear and chassis: four track units under a slab, a band in the side's second colour round it. */
function keepChassis(root: THREE.Group, secondary: number): void {
  for (const x of [-1.3, 1.3]) for (const z of [-1.15, 1.15]) root.add(box(1.6, 0.55, 0.6, DARK, x, 0.275, z)); // track units
  root.add(box(4.6, 0.45, 2.9, METAL, 0, 0.775, 0)); // chassis
  root.add(box(4.7, 0.1, 3.0, secondary, 0, 0.86, 0)); // its band
}

// Bulwark's super, folded up for the road: four track units under a slab chassis; the fortress's side walls lie
// folded up against its tower, the gate panels folded over its nose, and the heavy cannon rides on the tower.
registerModel('keep', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  keepChassis(root, secondary);
  root.add(box(2.4, 1.1, 2.0, primary, -0.3, 1.55, 0)); // the tower
  for (const side of [-1, 1]) {
    // A side wall folded up: a slab leaning in against the tower, its crenels along the top edge.
    root.add(profile([[-2.1, 1.0], [1.6, 1.0], [1.6, 1.55], [-2.1, 1.55]], 0.2, PRECAST, side * 1.2));
    for (const x of [-1.7, -0.9, -0.1, 0.7, 1.4]) root.add(box(0.36, 0.2, 0.2, PRECAST, x, 1.65, side * 1.2));
  }
  // The gate panels, folded down over the nose in a slope from the chassis to the tower.
  root.add(profile([[0.9, 1.0], [2.3, 1.0], [0.9, 1.85]], 1.9, secondary));
  // At the back, the folded stairs.
  root.add(profile([[-2.3, 1.0], [-1.5, 1.0], [-1.5, 1.4]], 1.2, PRECAST));
  const turret = new THREE.Group();
  turret.position.set(...mountOf('keep')!.turret);
  turret.add(box(1.4, 0.5, 1.2, primary, 0, 0.25, 0));
  turret.add(box(1.0, 0.12, 0.9, secondary, -0.15, 0.56, 0));
  const gun = barrelPivot('keep', turret);
  gun.add(box(1.5, 0.2, 0.2, DARK, 0.75, 0, 0));
  gun.add(box(0.22, 0.26, 0.26, DARK, 1.6, 0, 0)); // muzzle brake
  root.add(turret);
  return setRig(root, { turret, ...mounted('keep', root, turret, [gun]) });
});

// ---------------------------------------------------------------------------
// Minefield: drab, practical machines in the side's colour, dark steel and
// mines (dark discs with a coloured cap, as on the ground: render/mines.ts).
// ---------------------------------------------------------------------------

/** A mine as carried in a hopper or on a crate: a dark disc with a cap. */
function carriedMine(parent: THREE.Object3D, x: number, y: number, z: number, cap: number): void {
  parent.add(cylinder(0.2, 0.24, 0.08, 8, 0x3a3a30, x, y, z));
  parent.add(cylinder(0.08, 0.1, 0.06, 6, cap, x, y + 0.06, z));
}

registerModel('sapper', (faction) => infantry(faction, 'sapper'));

// A light anti-tank gun on two wheels behind a shield with angled wings, its trail legs short, an ammunition box on
// them, recoil cylinders over the barrel and a sighting telescope through the shield.
registerModel('atGun', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  for (const side of [-1, 1]) {
    const wheel = cylinder(0.24, 0.24, 0.12, 10, DARK, 0, 0.24, side * 0.36);
    wheel.rotation.x = Math.PI / 2;
    root.add(wheel);
    const leg = box(0.6, 0.08, 0.08, METAL, -0.3, 0.13, side * 0.17); // a trail leg
    leg.rotation.y = side * 0.25;
    root.add(leg);
    const wing = box(0.06, 0.38, 0.22, primary, 0.2, 0.52, side * 0.42); // a shield wing, angled back
    wing.rotation.y = side * 0.5;
    root.add(wing);
  }
  root.add(box(0.14, 0.12, 0.66, METAL, 0, 0.24, 0)); // the axle
  root.add(box(0.08, 0.55, 0.62, primary, 0.15, 0.52, 0)); // the shield
  root.add(box(0.1, 0.06, 0.64, secondary, 0.165, 0.8, 0)); // its top edge
  root.add(box(0.42, 0.2, 0.22, METAL, 0.02, 0.52, 0)); // the breech
  root.add(box(0.5, 0.06, 0.06, DARK, 0.25, 0.66, 0.06)); // a recoil cylinder
  root.add(box(0.5, 0.06, 0.06, DARK, 0.25, 0.66, -0.06)); // and its pair
  root.add(box(0.85, 0.08, 0.08, DARK, 0.575, 0.55, 0)); // the barrel
  root.add(box(0.1, 0.1, 0.1, DARK, 0.97, 0.55, 0)); // its muzzle brake
  const scope = cylinder(0.035, 0.035, 0.5, 6, DARK, 0.1, 0.68, -0.2); // the sighting telescope, through the shield
  scope.rotation.z = Math.PI / 2;
  root.add(scope);
  const eyepiece = cylinder(0.05, 0.05, 0.06, 6, METAL, -0.13, 0.68, -0.2); // its eyepiece at the back
  eyepiece.rotation.z = Math.PI / 2;
  root.add(eyepiece);
  root.add(box(0.3, 0.2, 0.36, secondary, -0.42, 0.24, 0)); // an ammunition box on the trail
  root.add(box(0.32, 0.04, 0.38, DARK, -0.42, 0.35, 0)); // its lid
  return setRig(root, mounted('atGun', root, null));
});

// ---------------------------------------------------------------------------
// Horologe: polished clockwork in the side's colour, with dark enamel and
// white clock faces. Its clock hands sweep round once a beat and stand at
// twelve when the guns go off (see game/horologe.ts and ModelRig.beat).
// ---------------------------------------------------------------------------

const DIAL = 0xece6d6;

/**
 * A clock face on the front of a part, facing +x at (x, y, z): a rim, the white face, a long hand that sweeps round once a
 * beat (at twelve when the guns go off) and a short hand that goes round once in twelve beats, like a clock's hour hand.
 */
function clockFace(parent: THREE.Object3D, x: number, y: number, z: number, r: number, rim: number): (since: number, index: number) => void {
  const ring = cylinder(r * 1.15, r * 1.15, 0.05, 16, rim, x, y, z);
  ring.rotation.z = -Math.PI / 2;
  parent.add(ring);
  const face = cylinder(r, r, 0.07, 16, DIAL, x + 0.015, y, z);
  face.rotation.z = -Math.PI / 2;
  parent.add(face);
  const long = new THREE.Group();
  long.position.set(x + 0.065, y, z);
  long.add(box(0.02, r * 0.85, r * 0.12, DARK, 0, r * 0.42, 0)); // the beat hand
  parent.add(long);
  const short = new THREE.Group();
  short.position.set(x + 0.061, y, z);
  short.add(box(0.02, r * 0.5, r * 0.13, DARK, 0, r * 0.25, 0)); // the short hand, just behind the long one
  parent.add(short);
  parent.add(box(0.03, r * 0.16, r * 0.16, DARK, x + 0.065, y, z)); // the hub
  return (since, index) => {
    long.rotation.x = -2 * Math.PI * (since / BEAT);
    short.rotation.x = -2 * Math.PI * (((index % 12) + since / BEAT) / 12) - 2.2;
  };
}

const shared = new Map<string, THREE.BufferGeometry>();
/** A low-poly ring lying flat (in x-z) round its centre: an orrery's track. */
function ringMesh(r: number, tube: number, color: number): THREE.Mesh {
  const key = `ring|${r}|${tube}`;
  let g = shared.get(key);
  if (!g) shared.set(key, (g = markShared(new THREE.TorusGeometry(r, tube, 4, 24).rotateX(Math.PI / 2))));
  return new THREE.Mesh(g, flatMaterial(color));
}
/** A low-poly ball. */
function ball(r: number, color: number, glow = false): THREE.Mesh {
  const key = `ball|${r}`;
  let g = shared.get(key);
  if (!g) shared.set(key, (g = markShared(new THREE.IcosahedronGeometry(r, 1))));
  return new THREE.Mesh(g, glow ? glowMaterial(color) : flatMaterial(color));
}

registerModel('clockTrooper', (faction) => infantry(faction, 'clockwork'));

// A two-legged walker whose chest is a clock face, a cannon in a housing either side, under an enamel dome.
registerModel('clockWalker', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 1.7;
  root.add(body);
  const turret = new THREE.Group();
  turret.add(box(0.9, 0.8, 0.95, primary, 0, 0.25, 0)); // the torso
  turret.add(box(0.94, 0.1, 0.99, secondary, 0, -0.1, 0)); // enamel band at its waist
  const tick = clockFace(turret, 0.45, 0.3, 0, 0.28, secondary);
  for (const side of [-1, 1]) {
    turret.add(box(0.5, 0.32, 0.3, secondary, 0.05, -0.02, side * 0.6)); // cannon housing
    const barrel = cylinder(0.075, 0.075, 0.76, 8, DARK, 0.62, -0.05, side * 0.62);
    barrel.rotation.z = -Math.PI / 2;
    turret.add(barrel);
  }
  turret.add(cylinder(0.3, 0.42, 0.18, 12, secondary, 0, 0.72, 0)); // the dome
  turret.add(cylinder(0.04, 0.05, 0.24, 6, METAL, 0, 0.92, 0)); // its finial
  body.add(turret);
  const legs = [-1, 1].map((side) => {
    const leg = makeLeg(0.85, 0.85, 0.2, METAL, DARK);
    leg.hip.position.set(0, 0, side * 0.3);
    body.add(leg.hip);
    return leg;
  });
  return setRig(root, { turret, ...walker(legs, body, 0.9, 0.5), ...mounted('clockWalker', root, turret), beat: tick });
});

// A short four-legged walker with a squat mortar on a turntable on its back, and a small clock on its nose.
registerModel('clockMortar', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 1.15;
  root.add(body);
  body.add(box(1.1, 0.45, 0.9, primary, 0, 0.1, 0));
  body.add(box(1.14, 0.08, 0.94, secondary, 0, -0.1, 0)); // enamel band
  const tick = clockFace(body, 0.55, 0.1, 0, 0.15, secondary);
  const turret = new THREE.Group();
  turret.position.set(0, 0.3, 0);
  turret.add(cylinder(0.32, 0.38, 0.2, 10, secondary, 0, 0, 0)); // the turntable
  const tube = barrelPivot('clockMortar', turret);
  tube.add(box(0.2, 0.2, 0.52, METAL, 0, 0, 0)); // trunnions
  const barrel = cylinder(0.16, 0.2, 0.62, 10, DARK, 0.29, 0, 0);
  barrel.rotation.z = -Math.PI / 2;
  tube.add(barrel);
  const band = cylinder(0.19, 0.19, 0.08, 10, primary, 0.54, 0, 0); // muzzle band
  band.rotation.z = -Math.PI / 2;
  tube.add(band);
  body.add(turret);
  // Front left, front right, back right, back left: diagonal pairs step together.
  const legs = [[1, -1], [1, 1], [-1, 1], [-1, -1]].map(([end, side]) => {
    const leg = makeLeg(0.55, 0.6, 0.14, METAL, DARK);
    leg.hip.position.set(end * 0.38, -0.05, side * 0.36);
    body.add(leg.hip);
    return leg;
  });
  return setRig(root, { turret, ...walker(legs, body, 0.6, 0.45), ...mounted('clockMortar', root, turret, [tube]), beat: tick });
});

// Horologe's super: a great four-legged walker carrying an orrery. A drum on its back holds a column up to an enamel
// sun studded with small lights; round it three rings, each on its own tilt, carry eight planets with barrels (its
// planet guns) and step round on every beat.
/** A short, wide mortar tube, its mouth up (+y), on a collar: one of the Grand Orrery variants' planet guns. */
function orreryTube(r: number, len: number): THREE.Group {
  const g = new THREE.Group();
  g.add(cylinder(r * 1.35, r * 1.35, len * 0.3, 8, METAL, 0, len * 0.15, 0)); // the collar
  g.add(cylinder(r, r * 1.1, len * 0.96, 8, DARK, 0, len * 0.52, 0)); // the tube
  g.add(cylinder(r * 1.2, r * 1.2, len * 0.12, 8, METAL, 0, len * 0.88, 0)); // its muzzle band
  return g;
}

registerModel('orrery', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 2.9;
  root.add(body);
  body.add(cylinder(1.15, 1.35, 0.6, 16, primary, 0, 0, 0)); // the drum
  body.add(cylinder(1.4, 1.4, 0.12, 16, secondary, 0, -0.22, 0)); // its enamel skirt
  const tick = clockFace(body, 1.25, 0.05, 0, 0.22, secondary); // a clock on its front
  body.add(cylinder(0.18, 0.24, 1.0, 8, METAL, 0, 0.75, 0)); // the column
  // The sun: an enamel globe, its light in a ring of small glowing studs round the middle.
  const sun = ball(0.38, secondary);
  sun.position.y = 1.4;
  body.add(sun);
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    const ray = ball(0.07, 0xffd27a, true);
    ray.position.set(Math.cos(a) * 0.36, 0, Math.sin(a) * 0.36);
    sun.add(ray);
  }
  const crown = ball(0.09, 0xffd27a, true); // and one on top, under the sun gun
  crown.position.y = 0.35;
  sun.add(crown);
  // The rings: each a pivot on the column, tilted, turning round it, carrying its planets: eight in all, each a gun
  // with a stubby barrel leaning out of its far side. A ring steps round on the beat by the gap between its planets,
  // so at every beat each barrel stands where its shell leaves from (the orrery's muzzles in game/mounts.ts, one for
  // each of the nova's eight directions).
  const rings: { turn: THREE.Group; step: number }[] = [];
  for (const [r, tilt, planet, at] of [[0.85, 0.18, 0.13, [0, 180]], [1.25, -0.3, 0.17, [90, 270]], [1.65, 0.1, 0.2, [45, 135, 225, 315]]] as const) {
    const hold = new THREE.Group();
    hold.position.y = 1.4;
    hold.rotation.x = tilt;
    const turn = new THREE.Group();
    turn.add(ringMesh(r, 0.035, secondary));
    for (const deg of at) {
      const arm = new THREE.Group(); // pointing out along this planet's spoke
      arm.rotation.y = -(deg * Math.PI) / 180;
      if (deg < 180) arm.add(box(r * 2, 0.05, 0.05, METAL, 0, deg >= 90 ? 0.012 : 0, 0)); // the spoke through the sun, one for each pair (crossed ones a hair apart)
      const p = ball(planet, primary);
      p.position.x = r;
      arm.add(p);
      const tube = orreryTube(planet * 0.42, planet * 1.5);
      tube.position.set(r + planet * 0.55, planet * 0.25, 0);
      tube.rotation.z = -0.9;
      arm.add(tube);
      turn.add(arm);
    }
    hold.add(turn);
    body.add(hold);
    rings.push({ turn, step: (Math.PI * 2) / at.length });
  }
  // The sun gun on top, on a mount of its own.
  const gun = ownMount(root, 'orrery#sun', (t) => {
    t.add(cylinder(0.16, 0.2, 0.2, 8, METAL, 0, -0.1, 0));
  }, (pivot) => {
    const barrel = cylinder(0.09, 0.11, 1.0, 8, DARK, 0.55, 0, 0);
    barrel.rotation.z = -Math.PI / 2;
    pivot.add(barrel);
    pivot.add(box(0.3, 0.2, 0.24, secondary, 0.05, 0, 0));
  });
  const legs = [[1, -1], [1, 1], [-1, 1], [-1, -1]].map(([end, side]) => {
    const leg = makeLeg(1.4, 1.5, 0.32, METAL, DARK);
    leg.hip.position.set(end * 0.75, -0.1, side * 0.75);
    body.add(leg.hip);
    return leg;
  });
  // The nova fires from the sun, on no turret.
  const walk = walker(legs, body, 1.4, 0.35);
  return setRig(root, {
    ...walk,
    ...mounted('orrery', root, null),
    mounts: [gun],
    beat: (since, index) => {
      tick(since, index);
      // Each ring eases round to its next planet between beats, the middle one the other way, and is still again
      // well before the next beat (it waits out the ripple first), so every barrel stands at its muzzle when the guns go off.
      const t = Math.min(1, Math.max(0, (since - RIPPLE) / (BEAT * 0.6)));
      const step = t * t * (3 - 2 * t);
      // The ring's place comes from the beat's count, not from counting beats as they pass: a frame whose time slips
      // back a hair (the page's copy of the battle arriving a tick out of step) mustn't read as a new beat and jump.
      rings.forEach((ring, i) => {
        ring.turn.rotation.y = (i % 2 ? -1 : 1) * (index + step) * ring.step;
      });
    },
  });
});

// ---------------------------------------------------------------------------
// Minefield's vehicles: the mine-laying track, the flail tank and the Sower,
// built from the pieces below (hoppers, wedges, the flail).
// ---------------------------------------------------------------------------

/** A closed ring of `sides` facets turned round the y axis from a profile, a low-poly lathe (square with 4 sides). */
function lathe(points: [number, number][], sides: number, color: number): THREE.Mesh {
  const key = `lathe|${sides}|${points.map((p) => p.join(',')).join(';')}`;
  let g = shared.get(key);
  if (!g) shared.set(key, (g = markShared(new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), sides, Math.PI / sides))));
  return new THREE.Mesh(g, flatMaterial(color));
}

/** A solid of the side profile `points` (x, y), `width` across in z and centred on z = 0: a wedge, or any prism. */
function prism(points: [number, number][], width: number, color: number): THREE.Mesh {
  const key = `prism|${width}|${points.map((p) => p.join(',')).join(';')}`;
  let g = shared.get(key);
  if (!g) {
    const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
    const e = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false });
    e.translate(0, 0, -width / 2);
    shared.set(key, (g = markShared(e)));
  }
  return new THREE.Mesh(g, flatMaterial(color));
}

/**
 * A hopper of mines, wider at the top than the bottom, standing on (x, y, z): `sides` facets (4 for a square bin, 10
 * for the Sower's round one), `rb` and `rt` its bottom and top radius (to the corners), `h` tall. It's one hollow piece
 * with the load's floor near the top, so the mines sit down inside with their caps showing over the rim; a metal rim
 * rings the top.
 */
function taperedHopper(parent: THREE.Object3D, sides: number, rb: number, rt: number, h: number, x: number, y: number, z: number, color: number): { floor: number; inner: number } {
  const wall = 0.07;
  const floor = h - 0.17;
  const at = (t: number) => rb + (rt - rb) * t; // the outside radius part way up
  const bin = lathe([[0, 0], [rb, 0], [rt, h], [rt - wall, h], [at(floor / h) - wall, floor], [0, floor]], sides, color);
  bin.position.set(x, y, z);
  parent.add(bin);
  const rim = lathe([[rt - 0.08, h - 0.03], [rt + 0.03, h - 0.03], [rt + 0.03, h + 0.05], [rt - 0.08, h + 0.05], [rt - 0.08, h - 0.03]], sides, METAL);
  rim.position.set(x, y, z);
  parent.add(rim);
  return { floor: y + floor, inner: (at(floor / h) - wall) * Math.cos(Math.PI / sides) };
}

/** A little seeded random, for model shapes that should look loose but be the same every time. */
function scatter(seed: number): () => number {
  let n = seed >>> 0;
  return () => {
    n = (n * 1664525 + 1013904223) >>> 0;
    return n / 4294967296;
  };
}

/** A mine lying in a hopper, at a size that fits; with `rnd`, sat a little unevenly (tipped, shifted, higher or lower). */
function hopperMine(parent: THREE.Object3D, x: number, floor: number, z: number, cap: number, scale: number, rnd?: () => number): void {
  const m = new THREE.Group();
  m.position.set(x, floor + 0.04 * scale, z);
  if (rnd) {
    m.position.x += (rnd() - 0.5) * 0.1 * scale;
    m.position.z += (rnd() - 0.5) * 0.1 * scale;
    m.position.y += rnd() * 0.05 * scale;
    m.rotation.set((rnd() - 0.5) * 0.6, rnd() * 6.28, (rnd() - 0.5) * 0.6);
  }
  m.scale.setScalar(scale);
  carriedMine(m, 0, 0, 0, cap);
  parent.add(m);
}

// A tracked minelayer: a low hull with a wedge sloping off its nose, a square hopper of mines widening to the top on
// a dark metal band, the mines sitting down inside it a little unevenly, a chute sloping off the back, and a machine
// gun with a dark shield in a cupola on the front.
registerModel('mineLayer', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...tracks(2.0, 0.38, 0.42, 0.55));
  root.add(box(1.9, 0.5, 1.05, primary, 0, 0.66, 0)); // the hull
  root.add(prism([[0.95, 0.91], [0.95, 0.5], [1.31, 0.6], [1.31, 0.66]], 1.0, secondary)); // the wedge on its front
  root.add(box(0.84, 0.08, 0.84, DARK, -0.4, 0.93, 0)); // a dark metal band where the hopper meets the hull
  const hop = taperedHopper(root, 4, 0.5, 0.68, 0.55, -0.4, 0.91, 0, secondary);
  const rnd = scatter(5);
  for (const [dx, dz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) hopperMine(root, -0.4 + dx * 0.17, hop.floor, dz * 0.17, primary, 0.8, rnd);
  const chute = box(0.55, 0.1, 0.5, DARK, -1.08, 0.55, 0); // the chute
  chute.rotation.z = 0.45;
  root.add(chute);
  const turret = new THREE.Group();
  turret.position.set(0.45, 0.91, 0);
  turret.add(cylinder(0.22, 0.25, 0.18, 8, METAL, 0, 0.07, 0));
  turret.add(box(0.5, 0.06, 0.06, DARK, 0.3, 0.12, 0)); // the machine gun
  turret.add(box(0.06, 0.16, 0.3, DARK, 0.18, 0.16, 0)); // its little shield
  root.add(turret);
  return setRig(root, { turret, ...mounted('mineLayer', root, turret) });
});

// Minefield's super: a great four-legged walker, a broad body with a round hopper of mines on its back, tapering out to
// the top on a dark metal band, the mines sitting down inside it a little unevenly; plates on top hinged off its
// top-front edge either side of the head, which has twin cannons and a dark chin; a chute off its tail.
registerModel('sower', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 2.5;
  root.add(body);
  body.add(box(2.4, 0.9, 1.8, primary, 0, 0.2, 0)); // the body
  body.add(box(2.44, 0.12, 1.84, secondary, 0, -0.2, 0)); // a band round it
  for (const side of [-1, 1]) {
    // A plate on top either side of the head, its front edge on the body's top-front edge, rising as it goes back.
    const plate = box(0.5, 0.06, 0.4, secondary, 0.988, 0.786, side * 0.68);
    plate.rotation.z = -0.45;
    body.add(plate);
  }
  body.add(cylinder(0.74, 0.74, 0.1, 10, DARK, -0.4, 0.66, 0)); // a dark metal band where the hopper meets the body
  const hop = taperedHopper(body, 10, 0.58, 0.8, 0.9, -0.4, 0.62, 0, secondary);
  const rnd = scatter(9);
  hopperMine(body, -0.4, hop.floor, 0, primary, 1, rnd);
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    hopperMine(body, -0.4 + Math.cos(a) * 0.4, hop.floor, Math.sin(a) * 0.4, primary, 1, rnd);
  }
  const chute = box(0.7, 0.14, 0.6, DARK, -1.45, -0.2, 0); // the chute
  chute.rotation.z = 0.5;
  body.add(chute);
  const turret = new THREE.Group();
  turret.position.set(1.0, 0.25, 0);
  turret.add(box(0.9, 0.6, 1.0, secondary, 0.1, 0, 0)); // the head
  turret.add(box(0.1, 0.12, 0.6, GLASS, 0.56, 0.12, 0)); // its eye slit
  turret.add(box(0.06, 0.4, 1.04, DARK, 0.585, -0.12, 0)); // a dark chin plate
  for (const side of [-1, 1]) {
    const barrel = cylinder(0.08, 0.08, 0.9, 8, DARK, 1.0, -0.05, side * 0.28);
    barrel.rotation.z = -Math.PI / 2;
    turret.add(barrel);
  }
  body.add(turret);
  const legs = [[1, -1], [1, 1], [-1, 1], [-1, -1]].map(([end, side]) => {
    const leg = makeLeg(1.15, 1.15, 0.3, METAL, DARK);
    leg.hip.position.set(end * 0.85, -0.2, side * 0.72);
    body.add(leg.hip);
    return leg;
  });
  return setRig(root, { turret, ...walker(legs, body, 1.3, 0.35), ...mounted('sower', root, turret) });
});

/** A heavier flail drum: a thick core, eight rows of chains with weights on their ends, hub caps on the arms. */
function heavyFlail(root: THREE.Object3D, x: number, y: number, len: number): THREE.Group {
  const drum = new THREE.Group();
  drum.position.set(x, y, 0);
  const core = cylinder(0.28, 0.28, len, 10, DARK, 0, 0, 0);
  core.rotation.x = Math.PI / 2;
  drum.add(core);
  for (const z of [-1, 1]) {
    const cap = cylinder(0.33, 0.33, 0.08, 10, METAL, 0, 0, z * (len / 2 + 0.04));
    cap.rotation.x = Math.PI / 2;
    drum.add(cap);
  }
  const rows = 5;
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    for (let i = 0; i < rows; i++) {
      const z = (i / (rows - 1) - 0.5) * (len - 0.25) + (k % 2) * 0.08;
      const chain = box(0.07, 0.32, 0.07, METAL, Math.cos(a) * 0.44, Math.sin(a) * 0.44, z);
      chain.rotation.z = a - Math.PI / 2;
      drum.add(chain);
      const weight = box(0.13, 0.13, 0.13, STEEL, Math.cos(a) * 0.62, Math.sin(a) * 0.62, z);
      weight.rotation.z = a;
      drum.add(weight);
    }
  }
  root.add(drum);
  return drum;
}

/** The flail tank's heavy hull: longer and wider than a battle tank, a wedge on its front, a cab with a hatch on top. */
function heavyMeleeHull(root: THREE.Group, primary: number, secondary: number): void {
  root.add(...tracks(2.6, 0.5, 0.5, 0.68));
  root.add(box(2.4, 0.6, 1.4, primary, -0.1, 0.8, 0)); // the hull
  root.add(prism([[1.1, 1.1], [1.1, 0.5], [1.68, 0.62], [1.68, 0.7]], 1.44, primary)); // the wedge on its front
  const nose = box(0.24, 0.03, 1.46, secondary, 1.216, 1.039, 0); // a strip in the accent colour along the wedge's top
  nose.rotation.z = -0.604;
  root.add(nose);
  root.add(box(0.14, 0.12, 1.46, DARK, 1.69, 0.66, 0)); // a dark lip on the wedge's nose
  root.add(box(1.0, 0.45, 1.1, secondary, -0.5, 1.32, 0)); // the cab
  root.add(box(0.1, 0.13, 0.66, GLASS, 0.03, 1.4, 0)); // its vision slit
  root.add(box(0.5, 0.1, 0.5, DARK, -0.7, 1.6, 0)); // a hatch on top
  root.add(box(0.3, 0.3, 0.9, DARK, -1.25, 1.05, 0)); // the engine deck's grille at the back
}

/** An arm from the hull's nose out to (x2, y2) at side z, as a thick beam with a ram under it. */
function pushArm(root: THREE.Object3D, x1: number, y1: number, x2: number, y2: number, z: number, t: number): void {
  const len = Math.hypot(x2 - x1, y2 - y1);
  const arm = box(len, t, t, METAL, (x1 + x2) / 2, (y1 + y2) / 2, z);
  arm.rotation.z = Math.atan2(y2 - y1, x2 - x1);
  root.add(arm);
  const rx1 = x1 + 0.05;
  const ry1 = y1 - 0.35;
  const rx2 = (x1 + x2) / 2;
  const ry2 = (y1 + y2) / 2 - t / 2;
  const ram = box(Math.hypot(rx2 - rx1, ry2 - ry1), t * 0.45, t * 0.45, STEEL, (rx1 + rx2) / 2, (ry1 + ry2) / 2, z);
  ram.rotation.z = Math.atan2(ry2 - ry1, rx2 - rx1);
  root.add(ram);
}

// A heavy tank with a flail: the heavy hull, two thick arms on rams, low and tucked in, out to a drum of weighted
// chains, spun by `animate`.
registerModel('flailTank', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  heavyMeleeHull(root, primary, secondary);
  for (const side of [-1, 1]) pushArm(root, 1.0, 0.86, 2.35, 0.64, side * 0.8, 0.22);
  const drum = heavyFlail(root, 2.35, 0.64, 1.36);
  let spin = 0;
  return setRig(root, {
    ...mounted('flailTank', root, null),
    animate: (s) => {
      spin += s.dt * (s.speed > 0.05 ? 9 : 3);
      drum.rotation.z = -spin;
    },
  });
});

// ---------------------------------------------------------------------------
// Maelstrom (see game/maelstrom.ts): banner bearers in each element's colour,
// the weathervane mortar, and the Storm Walker in its ring of cloud.
// ---------------------------------------------------------------------------

/** Each element's colour, for its banners. */
const ELEMENT_COLOUR = { fire: 0xd8462a, frost: 0xdcefff, vine: 0x4f8a34, storm: 0x3f7fd8 } as const;
type ElementName = keyof typeof ELEMENT_COLOUR;
/** The emblem's glow on each banner: small, the element's own light. */
const ELEMENT_GLOW = { fire: 0xff9a3a, frost: 0x9fe3ff, vine: 0xbfe86a, storm: 0x9fd0ff } as const;
const CLOUD = 0xb8bec8;
const CLOUD_DARK = 0x7c8490;

/** How a banner's cloth moves in the wind: radians of swing, and how fast it waves (radians of phase per second). */
const BILLOW = 0.16;
const BILLOW_PACE = 2.6;

/**
 * A banner on its pole, standing on (x, y, z) of `parent`, `height` tall. Styles: 'standard' (a square cloth
 * hung from a crossbar, a small glowing emblem on it), 'pennant' (a long swallow-tailed pennant streaming back
 * from the top of the pole), 'lantern' (no cloth: the element itself in a cage at the top, a brazier, a crystal,
 * a seed bulb or a coil). The pole stays still; the cloth billows, as an outpost's flag does: each piece turns
 * about a pivot a little way into the cloth, and the pennant's pieces (body, narrower middle, each tail) each
 * follow the one before a beat behind, so a wave runs down it. Returns the wind step: call it each frame with
 * the frame's seconds and how fast the bearer is going.
 */
function bannerPole(parent: THREE.Object3D, el: ElementName, style: 'standard' | 'pennant' | 'lantern', x: number, y: number, z: number, height: number, k = 1): (dt: number, speed: number) => void {
  const colour = ELEMENT_COLOUR[el];
  const pole = new THREE.Group();
  pole.position.set(x, y, z);
  parent.add(pole);
  pole.add(box(0.12 * k, 0.16 * k, 0.12 * k, DARK, 0, 0.08 * k, 0)); // socket
  pole.add(box(0.06 * k, height, 0.06 * k, METAL, 0, height / 2, 0));
  pole.add(box(0.1 * k, 0.1 * k, 0.1 * k, BRONZE, 0, height + 0.04 * k, 0)); // finial
  /** A piece of cloth that billows: placed at (px, py) in `on`, with its parts built round that pivot. */
  const piece = (on: THREE.Object3D, px: number, py: number): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(px, py, 0);
    on.add(g);
    return g;
  };
  // Each part: its group, how much of the swing it takes, and how far behind the wave it runs.
  const waving: { g: THREE.Group; swing: number; lag: number; tilt: number }[] = [];
  if (style === 'standard') {
    pole.add(box(0.075 * k, 0.05 * k, 0.7 * k, DARK, 0, height - 0.06 * k, 0)); // crossbar
    // The cloth turns about its middle, the hem a beat behind it.
    const cloth = piece(pole, -0.03 * k, height - 0.4 * k);
    cloth.add(box(0.03 * k, 0.62 * k, 0.64 * k, colour, 0, 0, 0));
    const emblem = glowBox(0.04 * k, 0.16 * k, 0.16 * k, ELEMENT_GLOW[el]);
    emblem.position.set(-0.01 * k, 0.02 * k, 0);
    cloth.add(emblem);
    const hem = piece(cloth, 0, -0.3 * k);
    hem.add(box(0.035 * k, 0.08 * k, 0.68 * k, DARK, 0, 0, 0)); // its weighted hem
    waving.push({ g: cloth, swing: 0.6, lag: 0, tilt: 0.25 }, { g: hem, swing: 0.4, lag: 0.9, tilt: 0.4 });
  } else if (style === 'pennant') {
    // Streaming back (-x) from the top of the pole, narrowing, with a forked tail; each piece hangs off the one
    // before it, pivoting a little way into its own cloth.
    const top = height - 0.2 * k;
    const body = piece(pole, -0.06 * k, top);
    body.add(box(0.5 * k, 0.32 * k, 0.034 * k, colour, -0.19 * k, 0, 0));
    const emblem = glowBox(0.12 * k, 0.12 * k, 0.04 * k, ELEMENT_GLOW[el]);
    emblem.position.set(-0.18 * k, 0, 0);
    body.add(emblem);
    const middle = piece(body, -0.42 * k, 0);
    middle.add(box(0.4 * k, 0.24 * k, 0.028 * k, colour, -0.2 * k, 0, 0));
    waving.push({ g: body, swing: 0.5, lag: 0, tilt: 0 }, { g: middle, swing: 0.8, lag: 0.8, tilt: 0 });
    for (const [i, dy] of [0.075, -0.075].entries()) {
      const tail = piece(middle, -0.37 * k, dy * k);
      tail.add(box(0.3 * k, 0.07 * k, 0.022 * k, colour, -0.15 * k, 0, 0));
      waving.push({ g: tail, swing: 1, lag: 1.6 + i * 0.5, tilt: 0 });
    }
  } else {
    // A cage of four bars round the element, under a cap.
    const top = height - 0.2 * k;
    pole.add(box(0.42 * k, 0.05 * k, 0.42 * k, DARK, 0, top - 0.22 * k, 0));
    pole.add(box(0.42 * k, 0.05 * k, 0.42 * k, DARK, 0, top + 0.22 * k, 0));
    for (const [cx, cz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]]) pole.add(box(0.04 * k, 0.44 * k, 0.04 * k, DARK, cx * 0.16 * k, top, cz * 0.16 * k));
    pole.add(box(0.24 * k, 0.06 * k, 0.24 * k, colour, 0, top - 0.17 * k, 0)); // a bowl in the element's colour
    const core = glowBox(0.16 * k, 0.24 * k, 0.16 * k, ELEMENT_GLOW[el]);
    core.position.set(0, top - 0.02 * k, 0);
    pole.add(core);
    pole.add(box(0.06 * k, 0.12 * k, 0.06 * k, BRONZE, 0, top + 0.3 * k, 0));
  }
  let t = Math.random() * 10;
  return (dt, speed) => {
    t += dt * BILLOW_PACE * (1 + speed * 0.3);
    for (const w of waving) {
      w.g.rotation.y = Math.sin(t - w.lag) * BILLOW * w.swing;
      w.g.rotation.z = Math.sin(t * 0.7 - w.lag) * BILLOW * w.swing * 0.3;
      if (w.tilt) w.g.rotation.x = Math.sin(t * 0.8 - w.lag) * BILLOW * w.tilt;
    }
  };
}

/** A banner bearer: a light two-legged walker, a machine gun turret at its chest, its banner up from its back. */
function bannerBearerModel(faction: number, el: ElementName, style: 'standard' | 'pennant' | 'lantern', model: string): THREE.Object3D {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 1.2;
  root.add(body);
  const sized = sizeBody(model.split('~')[0], body); // drawn a little larger than built (MODEL_SIZE)
  body.add(box(0.8, 0.5, 0.7, primary, 0, 0.1, 0));
  body.add(box(0.5, 0.1, 0.72, secondary, -0.05, 0.4, 0));
  body.add(box(0.24, 0.3, 0.4, DARK, -0.48, 0.15, 0)); // the pole's back plate
  const turret = new THREE.Group();
  turret.position.set(0.25, 0.35, 0);
  turret.add(box(0.36, 0.22, 0.34, secondary, 0, 0.05, 0));
  turret.add(box(0.36, 0.05, 0.05, DARK, 0.36, 0.05, 0)); // the machine gun
  body.add(turret);
  const wind = bannerPole(body, el, style, -0.48, 0.3, 0, 1.9);
  const legs = [-1, 1].map((side) => {
    const leg = makeLeg(0.55, 0.6, 0.15, METAL, DARK);
    leg.hip.position.set(0, -0.1, side * 0.24);
    body.add(leg.hip);
    return leg;
  });
  const gait = walker(legs, body, 0.7 * sized.k, 0.45);
  const animate = (s: AnimState) => {
    gait.animate(s);
    wind(s.dt, s.speed);
  };
  return setRig(root, { turret, ...gait, animate, ...mountedSized(model.split('~')[0], turret, sized.k) });
}

for (const [el, id] of [['fire', 'fireBanner'], ['frost', 'frostBanner'], ['vine', 'vineBanner'], ['storm', 'stormBanner']] as const) {
  registerModel(id, (faction) => bannerBearerModel(faction, el, 'pennant', id));
  // Variants: B the square flag on a crossbar (the default before the pennant), C the element itself in a cage on the pole.
  registerModel(`${id}~b`, (faction) => bannerBearerModel(faction, el, 'standard', id));
  registerModel(`${id}~c`, (faction) => bannerBearerModel(faction, el, 'lantern', id));
}

/** A weathervane on a mast at (x, y, z): a cross of the four quarters and an arrow that turns on top. `cups` swaps the arrow for spinning wind cups. Returns what spins. */
function weathervane(parent: THREE.Object3D, x: number, y: number, z: number, height: number, cups = false): THREE.Group {
  parent.add(box(0.06, height, 0.06, METAL, x, y + height / 2, z));
  parent.add(box(0.5, 0.03, 0.03, DARK, x, y + height - 0.12, z)); // the quarters
  parent.add(box(0.03, 0.03, 0.5, DARK, x, y + height - 0.15, z));
  const spin = new THREE.Group();
  spin.position.set(x, y + height, z);
  parent.add(spin);
  spin.add(box(0.08, 0.08, 0.08, BRONZE, 0, 0, 0));
  if (cups) {
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const arm = box(0.34, 0.025, 0.025, DARK, Math.cos(a) * 0.17, 0.02 + i * 0.006, -Math.sin(a) * 0.17);
      arm.rotation.y = a;
      spin.add(arm);
      spin.add(box(0.1, 0.1, 0.1, BRONZE, Math.cos(a) * 0.34, 0.02, -Math.sin(a) * 0.34));
    }
  } else {
    spin.add(box(0.6, 0.03, 0.03, DARK, 0, 0.05, 0)); // the arrow's shaft
    spin.add(box(0.12, 0.08, 0.04, BRONZE, 0.3, 0.05, 0)); // its head
    spin.add(box(0.03, 0.18, 0.2, BRONZE, -0.3, 0.07, 0)); // its tail fin
  }
  return spin;
}

/**
 * The weathervane mortar: an agrav sled on four glowing lift pads, a squat mortar turret, and a weathervane on a
 * mast at the back. Variants: B wind cups for the vane, C a twin-tubed mortar with the vane on the turret.
 */
function vaneMortarModel(faction: number, style: 'a' | 'b' | 'c'): THREE.Object3D {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const hull = new THREE.Group();
  root.add(hull);
  for (const x of [-0.55, 0.55]) {
    for (const z of [-0.42, 0.42]) {
      hull.add(box(0.45, 0.14, 0.3, METAL, x, 0.27, z)); // lift pad
      const glow = glowBox(0.36, 0.04, 0.22, 0x7adcff);
      glow.position.set(x, 0.18, z);
      hull.add(glow);
    }
  }
  hull.add(box(1.7, 0.34, 0.9, primary, 0, 0.5, 0));
  hull.add(box(0.4, 0.24, 0.8, primary, 0.95, 0.44, 0)); // nose
  hull.add(box(0.9, 0.08, 0.6, secondary, -0.3, 0.7, 0)); // deck plate
  const turret = new THREE.Group();
  turret.position.set(0.2, 0.8, 0);
  turret.add(box(0.7, 0.3, 0.64, secondary, 0, 0.1, 0));
  const tube = barrelPivot('vaneMortar', turret);
  if (style === 'c') {
    for (const z of [-0.13, 0.13]) tube.add(box(0.7, 0.2, 0.2, DARK, 0.25, 0, z));
    tube.add(box(0.3, 0.34, 0.5, METAL, -0.05, 0, 0)); // breech
  } else {
    tube.add(box(0.75, 0.28, 0.28, DARK, 0.25, 0, 0));
    tube.add(box(0.12, 0.34, 0.34, METAL, 0.58, 0, 0)); // muzzle band
    tube.add(box(0.28, 0.36, 0.36, METAL, -0.08, 0, 0)); // breech
  }
  hull.add(turret);
  const spin = style === 'c' ? weathervane(turret, -0.25, 0.25, 0, 0.9) : weathervane(hull, -0.7, 0.67, 0, 1.3, style === 'b');
  const float = bob(hull, 0.05, 0.02);
  const animate = (s: AnimState) => {
    float(s);
    spin.rotation.y += s.dt * (style === 'b' ? 5 : 0.4);
  };
  return setRig(root, { turret, ...mounted('vaneMortar', root, turret, [tube]), animate });
}
registerModel('vaneMortar', (faction) => vaneMortarModel(faction, 'a'));
registerModel('vaneMortar~b', (faction) => vaneMortarModel(faction, 'b'));
registerModel('vaneMortar~c', (faction) => vaneMortarModel(faction, 'c'));

/** How fast each of the Storm Walker's cloud puffs tumbles, radians per second. */
const PUFF_TURN = 0.4;

/** A ring of cloud puffs `r` out round the y axis at height y, each puff touching the next, on four spokes back to the middle. */
function cloudRing(r: number, y: number, puff: number): THREE.Group {
  const ring = new THREE.Group();
  ring.position.y = y;
  const n = Math.ceil((Math.PI * 2 * r) / (puff * 1.4));
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const s = puff * (0.8 + 0.4 * ((i * 7) % 5) / 4);
    const m = new THREE.Mesh(markShared(new THREE.IcosahedronGeometry(s, 0)), flatMaterial(i % 3 === 0 ? CLOUD_DARK : CLOUD));
    m.position.set(Math.cos(a) * r, ((i * 3) % 4) * 0.04, -Math.sin(a) * r);
    m.rotation.set(i, i * 2, 0);
    m.userData.puff = true;
    ring.add(m);
  }
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
    const spoke = box(r, 0.06, 0.06, DARK, (Math.cos(a) * r) / 2, (i % 2) * 0.05, (-Math.sin(a) * r) / 2);
    spoke.rotation.y = a;
    ring.add(spoke);
  }
  ring.add(cylinder(0.3, 0.3, 0.2, 8, DARK, 0, 0, 0)); // the hub
  return ring;
}

/**
 * The Storm Walker: a tall walker, a lightning cannon on its upper body, the four element banners up from a
 * frame on its back, and a ring of storm cloud turning slowly round it, each puff in it tumbling slowly too.
 * Base: two legs, the ring round its waist, swallow-tailed pennants. Variant B: four legs, the ring higher,
 * round its shoulders. Variant C: the base with square flags on crossbars.
 */
function stormWalkerModel(faction: number, four: boolean, flags: 'standard' | 'pennant' = 'pennant'): THREE.Object3D {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 3.0;
  root.add(body);
  body.add(box(1.8, 1.0, 1.5, primary, 0, 0.05, 0)); // the hull
  body.add(box(1.4, 0.18, 1.56, secondary, -0.1, 0.5, 0));
  body.add(box(0.5, 0.7, 1.2, METAL, -1.0, 0.25, 0)); // the banner frame on its back
  // The banners, one per element, two each side of the frame.
  const winds: ((dt: number, speed: number) => void)[] = [];
  (['fire', 'frost', 'vine', 'storm'] as const).forEach((el, i) => {
    // Staggered high and low, so no two flags hang across each other.
    const z = [-0.66, -0.22, 0.22, 0.66][i];
    winds.push(bannerPole(body, el, flags, -1.05 - (i % 2) * 0.06, 0.6, z, 2.0 + (i % 2) * 0.8));
  });
  const turret = new THREE.Group();
  turret.position.set(0.6, 0.6, 0);
  turret.add(box(0.9, 0.55, 1.0, secondary, 0, 0.2, 0));
  turret.add(box(0.2, 0.18, 0.7, GLASS, 0.46, 0.3, 0));
  const gun = barrelPivot('stormWalker', turret);
  gun.add(box(1.6, 0.22, 0.22, DARK, 0.9, 0, 0)); // the cannon
  for (const x of [0.6, 1.0, 1.4]) {
    const coil = glowBox(0.07, 0.3, 0.3, 0x9fd0ff); // small glowing coils down the barrel
    coil.position.set(x, 0, 0);
    gun.add(coil);
  }
  gun.add(box(0.4, 0.4, 0.4, METAL, 0.1, 0, 0)); // breech
  body.add(turret);
  const ring = cloudRing(four ? 2.2 : 2.0, four ? 0.6 : -0.4, 0.42);
  body.add(ring);
  const puffs = ring.children.filter((c) => c.userData.puff === true);
  const legs = four
    ? [[0.6, -0.6], [0.6, 0.6], [-0.6, 0.6], [-0.6, -0.6]].map(([x, z]) => {
        const leg = makeLeg(1.4, 1.35, 0.3, METAL, DARK);
        leg.hip.position.set(x, -0.35, z * 1.04);
        body.add(leg.hip);
        return leg;
      })
    : [-1, 1].map((side) => {
        const leg = makeLeg(1.45, 1.4, 0.36, METAL, DARK);
        leg.hip.position.set(0, -0.4, side * 0.55);
        body.add(leg.hip);
        return leg;
      });
  const gait = walker(legs, body, four ? 1.4 : 1.2, four ? 0.3 : 0.4);
  const animate = (s: AnimState) => {
    gait.animate(s);
    ring.rotation.y += s.dt * 0.35;
    for (const wind of winds) wind(s.dt, s.speed);
    for (const [i, puff] of puffs.entries()) {
      puff.rotation.x += s.dt * PUFF_TURN * (i % 2 ? 1 : -1);
      puff.rotation.y += s.dt * PUFF_TURN * 0.7;
    }
  };
  return setRig(root, { turret, ...gait, animate, ...mounted('stormWalker', root, turret, [gun]) });
}
registerModel('stormWalker', (faction) => stormWalkerModel(faction, false));
registerModel('stormWalker~b', (faction) => stormWalkerModel(faction, true));
registerModel('stormWalker~c', (faction) => stormWalkerModel(faction, false, 'standard'));

// Overseer (boss; see game/overseer.ts). Its own units are off-white with a teal eye; drones are drawn in
// their plating's colour when they wear one (a model family, 'lanceDrone:fire' and so on), and the core
// walker's six memory racks light in the colours of its lessons.
const EYE = 0x5fe0d8;
const RACK_EMPTY = 0x343a3e;
/** Drones are drawn this much bigger than built (their mounts in game/mounts.ts match). */
const DRONE_POD = 1.4;

/** A drone's shell colour: its plating's, or the side's own colour unplated. */
function shellColor(key: string, primary: number): number {
  const at = key.indexOf(':');
  const tag = at > 0 ? (key.slice(at + 1) as Tag) : null;
  return tag && PLATING[tag] !== undefined ? PLATING[tag] : primary;
}

/** A gentle hover bob for a drone's body (its turret rides in it). */
function hoverBob(body: THREE.Object3D, rate: number) {
  let t = 0;
  const y = body.position.y;
  return (s: AnimState) => {
    t += s.dt * rate;
    body.position.y = y + Math.sin(t) * 0.05;
  };
}

/**
 * An archive drone's pod: a body group at the hover height, holding the turret (the pod itself, which
 * turns to aim), with a small lift glow underneath. `style` 'a' is the base look: a squat octagonal pod
 * with shell plates on its flanks and a teal eye; 'b' a flatter wedge pod with swept plates.
 */
function dronePod(model: string, shell: number, secondary: number, style: 'a' | 'b'): { root: THREE.Group; body: THREE.Group; turret: THREE.Group; pod: THREE.Group } {
  const root = new THREE.Group();
  const body = new THREE.Group();
  const [, h] = mountOf(model)!.turret;
  body.position.y = h;
  root.add(body);
  const turret = new THREE.Group();
  body.add(turret);
  // Drawn a size up (DRONE_POD), so a cloud of them reads from afar; the mounts are scaled to match.
  const pod = new THREE.Group();
  pod.scale.setScalar(DRONE_POD);
  turret.add(pod);
  if (style === 'a') {
    pod.add(cylinder(0.3, 0.34, 0.34, 8, shell, 0, 0, 0)); // the pod, in its shell
    pod.add(cylinder(0.345, 0.345, 0.06, 8, DARK, 0, -0.08, 0)); // a dark seam round it
    pod.add(cylinder(0.22, 0.3, 0.1, 8, shell, 0, 0.21, 0)); // its cap
    pod.add(box(0.06, 0.12, 0.16, EYE, 0.31, 0.06, 0)); // the eye
    pod.add(box(0.2, 0.04, 0.2, secondary, 0, 0.28, 0)); // a trim plate on top
  } else {
    pod.add(box(0.62, 0.22, 0.42, shell, 0, 0, 0)); // the wedge body, in its shell
    pod.add(box(0.64, 0.05, 0.44, DARK, 0, -0.06, 0)); // a dark seam
    const top = box(0.66, 0.08, 0.5, shell, -0.02, 0.15, 0);
    top.rotation.z = -0.12;
    pod.add(top);
    for (const side of [-1, 1]) {
      const fin = box(0.4, 0.05, 0.22, shell, -0.12, 0.02, side * 0.3);
      fin.rotation.x = side * 0.25;
      pod.add(fin);
    }
    pod.add(box(0.05, 0.08, 0.22, EYE, 0.31, 0.04, 0)); // the eye slit
    pod.add(box(0.16, 0.04, 0.16, secondary, -0.18, 0.2, 0)); // trim
  }
  // The lift emitter under the pod: a small glow (it's what holds it up).
  const under = style === 'a' ? -0.22 : -0.16;
  pod.add(cylinder(0.12, 0.08, 0.12, 8, DARK, 0, under, 0));
  const glow = glowBox(0.12, 0.04, 0.12, EYE);
  glow.position.y = under - 0.08;
  pod.add(glow);
  return { root, body, turret, pod };
}

function lanceDrone(faction: number, key: string, style: 'a' | 'b'): THREE.Object3D {
  const { primary, secondary } = factionColors(faction);
  const { root, body, turret, pod } = dronePod('lanceDrone', shellColor(key, primary), secondary, style);
  // The lance emitter: a dark rod out of the nose, with a small bright tip.
  pod.add(box(0.5, 0.07, 0.07, DARK, 0.53, -0.04, 0));
  pod.add(box(0.06, 0.1, 0.1, METAL, 0.3, -0.04, 0)); // its collar
  const tip = glowBox(0.05, 0.05, 0.05, EYE);
  tip.position.set(0.78, -0.04, 0);
  pod.add(tip);
  return setRig(root, { turret, ...mounted('lanceDrone', root, turret), animate: hoverBob(body, 2.3) });
}

function needleDrone(faction: number, key: string, style: 'a' | 'b'): THREE.Object3D {
  const { primary, secondary } = factionColors(faction);
  const { root, body, turret, pod } = dronePod('needleDrone', shellColor(key, primary), secondary, style);
  // Twin needle guns under the chin.
  for (const side of [-1, 1]) {
    pod.add(box(0.12, 0.08, 0.08, METAL, 0.28, -0.1, side * 0.12));
    pod.add(box(0.34, 0.035, 0.035, DARK, 0.45, -0.1, side * 0.12));
  }
  return setRig(root, { turret, ...mounted('needleDrone', root, turret), animate: hoverBob(body, 2.7) });
}

function ringDrone(faction: number, key: string, style: 'a' | 'b'): THREE.Object3D {
  const { primary, secondary } = factionColors(faction);
  const { root, body, turret, pod } = dronePod('ringDrone', shellColor(key, primary), secondary, style);
  // A ring of short guns round the top, on a cradle that tilts up at aircraft.
  const gun = barrelPivot('ringDrone', turret);
  const guns = new THREE.Group();
  guns.scale.setScalar(DRONE_POD);
  gun.add(guns);
  guns.add(box(0.2, 0.12, 0.3, METAL, 0.1, 0, 0)); // the cradle
  for (const z of [-0.1, 0, 0.1]) guns.add(box(0.3, 0.035, 0.035, DARK, 0.34, 0, z));
  const ring = cylinder(0.36, 0.36, 0.05, 10, secondary, 0, 0.32, 0); // the gun ring's track over the pod
  pod.add(ring);
  pod.add(box(0.08, 0.1, 0.08, METAL, 0, 0.28, 0)); // its post
  return setRig(root, { turret, ...mounted('ringDrone', root, turret, [gun]), animate: hoverBob(body, 2.5) });
}

/** A kite drone: a needle drone's pod on four little rotors, for the air. */
function kiteDrone(faction: number, style: 'a' | 'b'): THREE.Object3D {
  const { primary, secondary } = factionColors(faction);
  const { root, body, turret, pod } = dronePod('kiteDrone', primary, secondary, style);
  for (const side of [-1, 1]) {
    pod.add(box(0.12, 0.08, 0.08, METAL, 0.28, -0.1, side * 0.12));
    pod.add(box(0.34, 0.035, 0.035, DARK, 0.45, -0.1, side * 0.12));
  }
  // Two crossed arms over the pod, a rotor disc at each end.
  for (const a of [Math.PI / 4, -Math.PI / 4]) {
    const arm = box(1.1, 0.05, 0.07, METAL, 0, a > 0 ? 0.12 : 0.135, 0);
    arm.rotation.y = a;
    pod.add(arm);
  }
  for (const [x, z] of [[0.39, 0.39], [0.39, -0.39], [-0.39, 0.39], [-0.39, -0.39]]) {
    pod.add(cylinder(0.05, 0.05, 0.08, 6, DARK, x, 0.16, z)); // the hub
    pod.add(cylinder(0.2, 0.2, 0.02, 10, secondary, x, 0.21, z)); // the blur of its blades
  }
  return setRig(root, { turret, ...mounted('kiteDrone', root, turret), animate: hoverBob(body, 3.1) });
}
registerModel('kiteDrone', (faction) => kiteDrone(faction, 'a'));
registerModel('kiteDrone~b', (faction) => kiteDrone(faction, 'b'));

for (const [model, build] of [['lanceDrone', lanceDrone], ['needleDrone', needleDrone], ['ringDrone', ringDrone]] as const) {
  registerModel(model, (faction) => build(faction, model, 'a'));
  registerModel(`${model}~b`, (faction) => build(faction, model, 'b'));
  // Plated: 'lanceDrone:fire' and so on (see game/overseer.ts archiveSpawned).
  registerModelFamily(`${model}:`, (faction, key) => build(faction, key, 'a'));
}

/**
 * The archivist walker: tall thin legs under a narrow cabinet body, a scanning lamp for a head that
 * turns to aim. 'a' a round lamp in a hood; 'b' a slit lamp in a long box head over a thin mast.
 */
function archivist(faction: number, style: 'a' | 'b'): THREE.Object3D {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 1.7;
  root.add(body);
  body.add(box(0.5, 0.7, 0.55, primary, 0, 0.3, 0)); // the cabinet
  body.add(box(0.52, 0.08, 0.57, secondary, 0, 0.5, 0)); // its band
  for (const y of [0.15, 0.35]) body.add(box(0.04, 0.1, 0.36, DARK, 0.26, y, 0)); // drawer handles
  const turret = new THREE.Group();
  turret.position.set(...mountOf('archivist')!.turret);
  turret.position.y -= body.position.y;
  if (style === 'a') {
    turret.add(cylinder(0.08, 0.1, 0.3, 8, METAL, 0, -0.1, 0)); // the neck
    turret.add(cylinder(0.24, 0.24, 0.3, 10, primary, 0, 0.1, 0)); // the lamp hood
    turret.add(box(0.32, 0.06, 0.52, secondary, -0.04, 0.27, 0)); // its brim
    const lens = cylinder(0.15, 0.15, 0.06, 10, DARK, 0.24, 0.08, 0);
    lens.rotation.z = Math.PI / 2;
    turret.add(lens);
    const lamp = glowBox(0.03, 0.14, 0.14, EYE);
    lamp.position.set(0.28, 0.08, 0);
    turret.add(lamp);
  } else {
    turret.add(box(0.08, 0.36, 0.08, METAL, 0, -0.08, 0)); // the mast
    turret.add(box(0.6, 0.22, 0.28, primary, 0.05, 0.12, 0)); // the long head
    turret.add(box(0.62, 0.05, 0.3, secondary, 0.05, 0.25, 0));
    const slit = glowBox(0.03, 0.06, 0.22, EYE);
    slit.position.set(0.36, 0.1, 0);
    turret.add(slit);
  }
  body.add(turret);
  const legs = [-1, 1].map((side) => {
    const leg = makeLeg(0.95, 0.95, 0.1, METAL, DARK);
    leg.hip.position.set(0, 0, side * 0.2);
    body.add(leg.hip);
    return leg;
  });
  // Thin legs reach down to the ground: the walker stands at the hip height plus a little.
  return setRig(root, { turret, ...walker(legs, body, 1.0, 0.45), ...mounted('archivist', root, turret) });
}
registerModel('archivist', (faction) => archivist(faction, 'a'));
registerModel('archivist~b', (faction) => archivist(faction, 'b'));

/** The two defensive systems each curator carries, front then back (see game/overseer.ts GUARDS). */
type CuratorKit = 'dome' | 'projector' | 'pd' | 'jam' | 'glitter';
const CURATOR_KITS: Record<string, [CuratorKit, CuratorKit]> = {
  domeCurator: ['dome', 'projector'],
  screenCurator: ['pd', 'jam'],
  glitterCurator: ['glitter', 'projector'],
};
/** A dome emitter's pale light, a micro-mirror's glint. */
const DOME_LIGHT = 0xbfe8ff;
const MIRROR = 0xd8eef4;

/** One defensive system, built round its foot at the origin (on the deck), for a curator's slot. */
function curatorKit(kit: CuratorKit, primary: number, secondary: number): THREE.Group {
  const g = new THREE.Group();
  if (kit === 'dome') {
    // A squat post with a collar ring, and the emitter: a small pale orb in a cup.
    g.add(cylinder(0.12, 0.16, 0.3, 8, METAL, 0, 0.15, 0));
    g.add(cylinder(0.3, 0.3, 0.06, 10, secondary, 0, 0.32, 0));
    g.add(cylinder(0.2, 0.12, 0.14, 10, primary, 0, 0.42, 0));
    const orb = glowBox(0.12, 0.12, 0.12, DOME_LIGHT);
    orb.position.set(0, 0.55, 0);
    g.add(orb);
  } else if (kit === 'projector') {
    // A short mast and a round dish tipped forward, a small teal lens at its middle.
    g.add(box(0.08, 0.42, 0.08, METAL, 0, 0.21, 0));
    const dish = new THREE.Group();
    dish.position.set(0.05, 0.5, 0);
    dish.rotation.z = -0.6;
    dish.add(cylinder(0.26, 0.18, 0.08, 10, primary, 0, 0, 0));
    dish.add(cylinder(0.04, 0.04, 0.1, 6, DARK, 0, 0.08, 0));
    const lens = glowBox(0.05, 0.03, 0.05, EYE);
    lens.position.set(0, 0.14, 0);
    dish.add(lens);
    g.add(dish);
  } else if (kit === 'pd') {
    // A low drum with two short laser rods side by side, aimed up and forward.
    g.add(cylinder(0.22, 0.26, 0.2, 10, secondary, 0, 0.1, 0));
    g.add(cylinder(0.18, 0.22, 0.12, 10, primary, 0, 0.26, 0));
    for (const z of [-0.07, 0.07]) {
      const rod = box(0.34, 0.05, 0.05, DARK, 0.12, 0.38, z);
      rod.rotation.z = 0.5;
      g.add(rod);
    }
  } else if (kit === 'jam') {
    // A thin mast with three crossbars, shorter going up, and a small light at the top.
    g.add(box(0.06, 0.9, 0.06, METAL, 0, 0.45, 0));
    [0.4, 0.3, 0.2].forEach((w, i) => g.add(box(0.04, 0.04, w * 1.6, i === 0 ? secondary : METAL, 0, 0.45 + i * 0.18, 0)));
    const tip = glowBox(0.06, 0.06, 0.06, EYE);
    tip.position.set(0, 0.93, 0);
    g.add(tip);
  } else {
    // Two vent stacks, side by side, with little mirror flakes caught round their mouths.
    for (const z of [-0.12, 0.12]) {
      g.add(cylinder(0.1, 0.12, 0.38, 8, primary, 0, 0.19, z));
      g.add(cylinder(0.12, 0.1, 0.06, 8, DARK, 0, 0.41, z));
    }
    for (const [x, y, z] of [[0.06, 0.45, -0.14], [-0.05, 0.45, -0.08], [0.04, 0.45, 0.1], [-0.06, 0.45, 0.16]] as const) {
      const flake = glowBox(0.03, 0.03, 0.03, MIRROR);
      flake.position.set(x, y, z);
      g.add(flake);
    }
  }
  return g;
}

/**
 * A curator: a low walker on four armoured legs, a sensor head with a point laser at the front, and two
 * defensive systems on its back (CURATOR_KITS). 'a' a flat deck with a sloped glacis; 'b' a six-sided shell.
 */
function curator(faction: number, id: string, style: 'a' | 'b'): THREE.Object3D {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 1.05;
  root.add(body);
  let top: number;
  if (style === 'a') {
    body.add(box(1.5, 0.36, 1.0, primary, -0.05, 0.1, 0)); // the deck
    const glacis = box(0.36, 0.3, 0.96, primary, 0.76, 0.06, 0);
    glacis.rotation.z = -0.5;
    body.add(glacis);
    body.add(box(1.52, 0.06, 1.02, secondary, -0.05, -0.05, 0)); // its band
    top = 0.28;
  } else {
    const shell = cylinder(0.74, 0.82, 0.4, 6, primary, 0, 0.1, 0);
    shell.scale.z = 0.7;
    body.add(shell);
    const cap = cylinder(0.6, 0.74, 0.08, 6, secondary, 0, 0.34, 0);
    cap.scale.z = 0.7;
    body.add(cap);
    top = 0.38;
  }
  body.add(box(0.6, 0.3, 0.5, METAL, 0, -0.18, 0)); // the belly, where the legs meet
  const [front, back] = CURATOR_KITS[id];
  const fk = curatorKit(front, primary, secondary);
  fk.position.set(0.05, top, 0);
  body.add(fk);
  const bk = curatorKit(back, primary, secondary);
  bk.position.set(-0.5, top, 0);
  body.add(bk);
  // The sensor head: a small block on a neck at the front, a teal slit, the point laser under it.
  const turret = new THREE.Group();
  turret.position.set(...mountOf(id)!.turret);
  turret.position.y -= body.position.y;
  turret.add(box(0.1, 0.2, 0.1, METAL, -0.06, -0.12, 0));
  turret.add(box(0.32, 0.2, 0.3, primary, 0.04, 0.04, 0));
  turret.add(box(0.34, 0.04, 0.32, secondary, 0.04, 0.16, 0));
  const slit = glowBox(0.02, 0.05, 0.18, EYE);
  slit.position.set(0.21, 0.07, 0);
  turret.add(slit);
  const [mx, my] = mountOf(id)!.muzzles[0];
  turret.add(box(mx - 0.18, 0.05, 0.05, DARK, (mx + 0.18) / 2, my, 0)); // the point laser
  body.add(turret);
  const legs: Leg[] = [];
  for (const x of [-0.5, 0.5])
    for (const z of [-0.66, 0.66]) {
      // A shoulder pod on each corner, out past the deck, so the legs stand wide like a crab's.
      body.add(box(0.36, 0.3, 0.2, METAL, x, 0.02, z * 0.85));
      const leg = armouredLeg(0.52, 0.52, 0.2, { guard: secondary, footLen: 1.6 });
      leg.hip.position.set(x, -0.04, z);
      body.add(leg.hip);
      legs.push(leg);
    }
  return setRig(root, { turret, ...walker(legs, body, 1.0, 0.35), ...mounted(id, root, turret) });
}
for (const id of Object.keys(CURATOR_KITS)) {
  registerModel(id, (faction) => curator(faction, id, 'a'));
  registerModel(`${id}~b`, (faction) => curator(faction, id, 'b'));
}

/**
 * The Archive Core: a filing tower on four legs. Its upper tower turns to aim; down each side are three
 * memory racks (a dark frame round an insert in a lesson's colour, with a small light at its end), with drone printer
 * hatches between them, and two lance emitters at the front. 'a' a square tower with a stepped crown and
 * an eye in its face; 'b' a taller, narrower tower with a slanted roof; 'c' a round drum archive.
 */
function archiveCore(faction: number, style: 'a' | 'b' | 'c'): THREE.Object3D {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 2.2;
  root.add(body);
  body.add(box(1.5, 0.5, 1.5, METAL, 0, 0, 0)); // the hip deck
  const turret = new THREE.Group();
  turret.position.set(...mountOf('archiveCore')!.turret);
  turret.position.y -= body.position.y;
  const wide = style === 'b' ? 1.3 : 1.6;
  const tall = style === 'b' ? 2.9 : 2.4;
  if (style === 'c') {
    turret.add(cylinder(0.95, 1.0, tall, 12, primary, 0, tall / 2, 0)); // the drum
    turret.add(cylinder(0.8, 0.95, 0.3, 12, secondary, 0, tall + 0.15, 0)); // its lid
  } else {
    turret.add(box(wide, tall, wide, primary, 0, tall / 2, 0)); // the tower
    if (style === 'a') {
      turret.add(box(wide * 0.8, 0.25, wide * 0.8, secondary, 0, tall + 0.12, 0)); // the stepped crown
      turret.add(box(wide * 0.5, 0.25, wide * 0.5, primary, 0, tall + 0.37, 0));
    } else {
      const roof = box(wide * 1.05, 0.18, wide * 1.05, secondary, 0, tall + 0.05, 0);
      roof.rotation.z = 0.18;
      turret.add(roof);
    }
  }
  const face = style === 'c' ? 0.95 : wide / 2;
  // The eye in its face, over the emitters.
  turret.add(box(0.08, 0.3, 0.5, DARK, face + 0.02, tall - 0.5, 0));
  turret.add(box(0.04, 0.12, 0.3, EYE, face + 0.07, tall - 0.5, 0));
  // Twin lance emitters out of the front, at the mount's muzzles.
  const [mx, my, mz] = mountOf('archiveCore')!.muzzles[0];
  for (const side of [-1, 1]) {
    turret.add(box(mx - face + 0.1, 0.18, 0.18, DARK, (mx + face) / 2 - 0.05, my, side * mz));
    const tip = glowBox(0.06, 0.08, 0.08, EYE);
    tip.position.set(mx - 0.02, my, side * mz);
    turret.add(tip);
  }
  // Three racks down each side, with a printer hatch under each.
  const inserts: THREE.Mesh[] = [];
  const leds: THREE.Mesh[] = [];
  const side = style === 'c' ? 0.9 : wide / 2;
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const y = 0.55 + i * ((tall - 0.9) / 3);
      turret.add(box(1.0, 0.42, 0.1, DARK, 0, y + 0.2, s * (side + 0.03))); // the rack's frame
      const insert = box(0.72, 0.26, 0.04, RACK_EMPTY, -0.06, y + 0.2, s * (side + 0.09));
      turret.add(insert);
      inserts.push(insert);
      const led = box(0.08, 0.08, 0.04, RACK_EMPTY, 0.38, y + 0.2, s * (side + 0.09)); // a small light at its end
      turret.add(led);
      leds.push(led);
    }
    turret.add(box(0.5, 0.3, 0.06, METAL, -0.5, 0.3, s * (side + 0.02))); // a printer hatch low on the side
  }
  body.add(turret);
  const legs: Leg[] = [];
  for (const x of [-0.6, 0.6])
    for (const z of [-0.65, 0.65]) {
      const leg = armouredLeg(1.15, 1.15, 0.28, { guard: secondary, footLen: 2 });
      leg.hip.position.set(x, -0.1, z);
      body.add(leg.hip);
      legs.push(leg);
    }
  // A rack holding a lesson shows its plating's colour with a small light lit in it; an empty one is
  // dim, and one shot out black.
  const racks = (lit: string) => {
    inserts.forEach((m, i) => {
      const c = lit[i] ?? '-';
      const tag = (Object.keys(RACK_CHAR) as Tag[]).find((t) => RACK_CHAR[t] === c);
      const dark = c === 'x' ? 0x111214 : RACK_EMPTY;
      m.material = flatMaterial(tag ? PLATING[tag] : dark);
      leds[i].material = tag ? glowMaterial(PLATING[tag]) : flatMaterial(dark);
    });
  };
  return setRig(root, { turret, ...walker(legs, body, 1.4, 0.3), ...mounted('archiveCore', root, turret), racks });
}
registerModel('archiveCore', (faction) => archiveCore(faction, 'a'));
registerModel('archiveCore~b', (faction) => archiveCore(faction, 'b'));
registerModel('archiveCore~c', (faction) => archiveCore(faction, 'c'));

// ---------------------------------------------------------------------------
// Vault: white armour with red trim, jet packs on every walker's back. Each
// crouches before a leap and tucks its legs in the air with its jets lit
// (see game/leaps.ts and ModelRig.leap).
// ---------------------------------------------------------------------------

/** The glow of a lit jet. */
const JET = 0xffb45a;

/**
 * A jet nozzle pointing down at (x, y, z) on `parent`, `r` across at its mouth and `len` long, with its flame (a glowing
 * cone under it, shown only in the air). Returns the flame.
 */
function jetNozzle(parent: THREE.Object3D, x: number, y: number, z: number, r: number, len: number): THREE.Object3D {
  parent.add(cylinder(r * 0.75, r, len, 8, DARK, x, y, z));
  const key = `jet|${r}|${len}`;
  let g = shared.get(key);
  if (!g) shared.set(key, (g = markShared(new THREE.ConeGeometry(r * 0.85, len * 2.4, 8).rotateX(Math.PI))));
  const flame = new THREE.Mesh(g, glowMaterial(JET));
  flame.position.set(x, y - len * 0.5 - len * 1.2, z);
  flame.userData.noShadow = true;
  flame.visible = false;
  parent.add(flame);
  return flame;
}

/**
 * A leaper's pose over its walk (ModelRig.leap): crouching, it bends at the hips and knees and its body sinks so its
 * feet stay on the ground; in the air it tucks its legs up and its jets burn.
 */
function leapPose(legs: Leg[], body: THREE.Object3D, flames: THREE.Object3D[], legLength: number): (crouch: number, air: number) => void {
  return (crouch, air) => {
    for (const f of flames) f.visible = air > 0;
    if (crouch <= 0 && air <= 0) return;
    const bend = air > 0 ? 0.8 : 0.6 * crouch;
    for (const leg of legs) {
      leg.hip.rotation.z = bend * endSign(leg);
      leg.knee.rotation.z = -2 * bend * endSign(leg);
    }
    if (air <= 0) body.position.y -= legLength * (1 - Math.cos(bend));
  };
}

/** Four-legged walkers fold their back legs the other way to their front ones, so they crouch rather than sit. */
function endSign(leg: Leg): number {
  return leg.hip.position.x < -0.01 ? -1 : 1;
}

/** A Vault walker's leg: an armouredLeg with its thigh in the side's white, so the grey shows only below the knee. */
function vaultLeg(thigh: number, shin: number, t: number, primary: number, guard: number, footLen?: number): Leg {
  const leg = armouredLeg(thigh, shin, t, { guard, footLen });
  (leg.hip.children[0] as THREE.Mesh).material = flatMaterial(primary);
  return leg;
}

registerModel('jumpTrooper', (faction) => infantry(faction, 'jump'));

// A light two-legged walker: a white torso with a red band and a dark visor slit, an autocannon on its right side and a
// jet pack with two nozzles on its back.
registerModel('jumpWalker', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 1.5;
  root.add(body);
  body.add(box(0.5, 0.25, 0.7, METAL, 0, -0.02, 0)); // the hips
  const turret = new THREE.Group();
  turret.add(box(0.85, 0.6, 0.78, primary, 0, 0.32, 0)); // the torso
  turret.add(box(0.87, 0.08, 0.8, secondary, 0, 0.1, 0)); // a red band round it
  turret.add(box(0.06, 0.08, 0.46, DARK, 0.43, 0.48, 0)); // the visor slit
  turret.add(box(0.5, 0.24, 0.22, METAL, 0.2, 0.3, 0.48)); // the cannon's housing
  const barrel = cylinder(0.06, 0.06, 0.7, 8, DARK, 0.8, 0.3, 0.48);
  barrel.rotation.z = -Math.PI / 2;
  turret.add(barrel);
  turret.add(box(0.24, 0.55, 0.6, METAL, -0.5, 0.35, 0)); // the jet pack
  turret.add(box(0.26, 0.08, 0.62, secondary, -0.5, 0.6, 0)); // its red top
  const flames = [-0.17, 0.17].map((z) => jetNozzle(turret, -0.52, 0.0, z, 0.1, 0.2));
  body.add(turret);
  const legs = [-1, 1].map((side) => {
    const leg = vaultLeg(0.75, 0.75, 0.18, primary, secondary);
    leg.hip.position.set(0, -0.05, side * 0.3);
    body.add(leg.hip);
    return leg;
  });
  return setRig(root, { turret, ...walker(legs, body, 0.85, 0.5), ...mounted('jumpWalker', root, turret), leap: leapPose(legs, body, flames, 1.5) });
});

// A heavy walker: a broad torso with red shoulder plates, a heavy cannon in a mantlet on its chest, and a big jet pack
// with four nozzles.
registerModel('heavyJumpWalker', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 1.8;
  root.add(body);
  body.add(box(0.6, 0.3, 0.9, METAL, 0, -0.02, 0)); // the hips
  const turret = new THREE.Group();
  turret.add(box(1.15, 0.75, 1.05, primary, 0, 0.4, 0)); // the torso
  turret.add(box(1.17, 0.1, 1.07, secondary, 0, 0.12, 0)); // a red band
  for (const side of [-1, 1]) turret.add(box(0.5, 0.2, 0.36, secondary, 0, 0.85, side * 0.36)); // shoulder plates
  turret.add(box(0.06, 0.1, 0.5, DARK, 0.58, 0.62, 0)); // the visor slit
  turret.add(box(0.35, 0.35, 0.38, METAL, 0.6, 0.35, 0)); // the gun's mantlet
  const barrel = cylinder(0.1, 0.1, 0.96, 10, DARK, 1.23, 0.35, 0);
  barrel.rotation.z = -Math.PI / 2;
  turret.add(barrel);
  const brake = cylinder(0.13, 0.13, 0.14, 10, DARK, 1.68, 0.35, 0); // its muzzle brake
  brake.rotation.z = -Math.PI / 2;
  turret.add(brake);
  turret.add(box(0.34, 0.75, 0.9, METAL, -0.7, 0.42, 0)); // the jet pack
  turret.add(box(0.36, 0.1, 0.92, secondary, -0.7, 0.75, 0)); // its red top
  const flames = [-0.33, -0.11, 0.11, 0.33].map((z) => jetNozzle(turret, -0.72, -0.05, z, 0.1, 0.22));
  body.add(turret);
  const legs = [-1, 1].map((side) => {
    const leg = vaultLeg(0.9, 0.9, 0.26, primary, secondary, 2.4);
    leg.hip.position.set(0, -0.05, side * 0.4);
    body.add(leg.hip);
    return leg;
  });
  return setRig(root, { turret, ...walker(legs, body, 1.0, 0.4), ...mounted('heavyJumpWalker', root, turret), leap: leapPose(legs, body, flames, 1.8) });
});

// A short four-legged walker with a squat mortar on a turntable on its back, and two jet nozzles under its belly.
registerModel('jumpMortar', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 1.15;
  root.add(body);
  body.add(box(1.1, 0.45, 0.9, primary, 0, 0.1, 0));
  body.add(box(1.14, 0.08, 0.94, secondary, 0, -0.1, 0)); // a red band
  body.add(box(0.06, 0.08, 0.4, DARK, 0.55, 0.2, 0)); // a visor slit in its nose
  const turret = new THREE.Group();
  turret.position.set(0, 0.3, 0);
  turret.add(cylinder(0.32, 0.38, 0.2, 10, secondary, 0, 0, 0)); // the turntable
  const tube = barrelPivot('jumpMortar', turret);
  tube.add(box(0.2, 0.2, 0.52, METAL, 0, 0, 0)); // trunnions
  const gun = cylinder(0.16, 0.2, 0.62, 10, DARK, 0.29, 0, 0);
  gun.rotation.z = -Math.PI / 2;
  tube.add(gun);
  body.add(turret);
  const flames = [-0.2, 0.2].map((z) => jetNozzle(body, -0.15, -0.2, z, 0.11, 0.2));
  // Front left, front right, back right, back left: diagonal pairs step together.
  const legs = [[1, -1], [1, 1], [-1, 1], [-1, -1]].map(([end, side]) => {
    const leg = makeLeg(0.55, 0.6, 0.14, METAL, DARK);
    leg.hip.position.set(end * 0.38, -0.05, side * 0.36);
    body.add(leg.hip);
    return leg;
  });
  return setRig(root, { turret, ...walker(legs, body, 0.6, 0.45), ...mounted('jumpMortar', root, turret, [tube]), leap: leapPose(legs, body, flames, 1.15) });
});

// Vault's super: a tall walker with a long lance cannon along its right arm, a red shield plate on its left shoulder,
// and a great jet pack with three nozzles and a swept red fin.
registerModel('cometLance', (faction) => {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  body.position.y = 3.0;
  root.add(body);
  body.add(box(0.8, 0.4, 1.2, METAL, 0, -0.05, 0)); // the hips
  const turret = new THREE.Group();
  turret.add(box(1.3, 1.2, 1.1, primary, 0, 0.55, 0)); // the torso
  turret.add(box(1.32, 0.12, 1.12, secondary, 0, 0.2, 0)); // a red band
  turret.add(box(0.45, 0.35, 0.45, primary, 0.25, 1.3, 0)); // the head
  turret.add(box(0.05, 0.08, 0.34, DARK, 0.49, 1.32, 0)); // its visor
  turret.add(box(0.9, 0.4, 0.4, METAL, 0.3, 0.4, 0.72)); // the lance's housing on the arm
  const lance = cylinder(0.11, 0.11, 2.6, 10, DARK, 2.05, 0.4, 0.72);
  lance.rotation.z = -Math.PI / 2;
  turret.add(lance);
  const collar = cylinder(0.15, 0.15, 0.2, 10, secondary, 3.27, 0.4, 0.72); // a red collar at its mouth
  collar.rotation.z = -Math.PI / 2;
  turret.add(collar);
  turret.add(box(0.8, 0.9, 0.15, secondary, 0.15, 0.6, -0.6)); // the shield plate on the left
  turret.add(box(0.5, 1.0, 1.0, METAL, -0.85, 0.6, 0)); // the jet pack
  turret.add(box(0.6, 0.5, 0.08, secondary, -1.0, 1.32, 0)); // its swept fin
  const flames = [-0.3, 0, 0.3].map((z) => jetNozzle(turret, -0.9, 0.05, z, 0.14, 0.3));
  body.add(turret);
  const legs = [-1, 1].map((side) => {
    const leg = vaultLeg(1.5, 1.5, 0.36, primary, secondary, 2.6);
    leg.hip.position.set(0, -0.1, side * 0.55);
    body.add(leg.hip);
    return leg;
  });
  return setRig(root, { turret, ...walker(legs, body, 1.5, 0.35), ...mounted('cometLance', root, turret), leap: leapPose(legs, body, flames, 3.0) });
});
