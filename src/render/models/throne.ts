import * as THREE from 'three';
import { mountOf } from '../../game/mounts';
import { barrelPivot, box, cylinder, factionColors, glowBox, markShared, mounted, registerModel, setRig } from '../models';
import { DARK, GLASS, Leg, METAL, armouredLeg, bob, gunPost, makeLeg, ownMount, walker, wheels } from './units';

/*
 * The Tidal Throne's models (see game/throne.ts): the marine launch, the
 * deep walker, the tide engine and the Throne itself, a harbour city on stilt
 * legs. The marines are infantry sprites (units.ts). Each has variants up
 * for a pick, registered as '<model>~<letter>' (see the note at the end of
 * units.ts).
 */

/** Whitewash for the lighthouse and the harbour's quays. */
const WHITEWASH = 0xe6e0d2;
/** The lighthouse lamp's light. */
const LAMP = 0xfff0c0;
/** Weathered hull timber below the waterline. */
const WEED = 0x3e5a4a;

/**
 * The lighthouse beam: a faint cone of light out ahead of the lantern, along
 * the gun. With something to shell, it reaches all the way to it, and the
 * further that is, the tighter the cone (its end widens only a little, from
 * BEAM_NEAR to BEAM_FAR across the gun's range); with nothing, it's a short
 * glow, BEAM_SHORT long.
 */
const beamMaterial = markShared(new THREE.MeshBasicMaterial({ color: LAMP, transparent: true, opacity: 0.16, depthWrite: false }));
const BEAM_SHORT = 3.2;
const BEAM_NEAR = 0.7;
const BEAM_FAR = 1.1;
/** Where the beam's end stops short of the point aimed at, and the length over which its end goes from BEAM_NEAR to BEAM_FAR. */
const BEAM_SHY = 0.4;
const BEAM_SPAN = 20;

/** A cone one long with an end one wide, tip at the origin, open along +x: scaled to the beam's length and width. */
const beamGeometry = (() => {
  const g = new THREE.ConeGeometry(1, 1, 12, 1, true);
  g.rotateZ(Math.PI / 2); // tip at -x, open end at +x
  g.translate(0.5, 0, 0);
  return g;
})();

function beam(gun: THREE.Object3D): { mesh: THREE.Mesh; reach(to: { x: number; y: number; z: number } | null): void } {
  const mesh = new THREE.Mesh(beamGeometry, beamMaterial);
  mesh.userData.noShadow = true;
  mesh.scale.set(BEAM_SHORT, BEAM_NEAR, BEAM_NEAR);
  const from = new THREE.Vector3();
  return {
    mesh,
    reach(to) {
      let len = BEAM_SHORT;
      if (to) {
        gun.updateWorldMatrix(true, false);
        from.setFromMatrixPosition(gun.matrixWorld);
        len = Math.max(BEAM_SHORT, from.distanceTo(to as THREE.Vector3) - BEAM_SHY);
      }
      const r = BEAM_NEAR + (BEAM_FAR - BEAM_NEAR) * Math.min(1, (len - BEAM_SHORT) / BEAM_SPAN);
      mesh.scale.set(len, r, r);
    },
  };
}

// ---------------------------------------------------------------------------
// The marine launch: a landing launch on a hover skirt, a bow gun up front, a
// wheelhouse aft, the squad in the well between.
// ---------------------------------------------------------------------------

function launch(faction: number, open: boolean): THREE.Object3D {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const hull = new THREE.Group();
  root.add(hull);
  hull.add(box(2.2, 0.25, 1.3, DARK, 0, 0.2, 0)); // skirt
  hull.add(box(2.0, 0.4, 1.16, primary, 0, 0.5, 0));
  for (const side of [-1, 1]) hull.add(box(1.9, 0.18, 0.08, secondary, 0, 0.75, side * 0.56)); // gunwales
  if (open) {
    // B: a bow ramp, let down a little, and the wheelhouse off to one side.
    const ramp = box(0.1, 0.62, 1.0, secondary, 1.05, 0.62, 0);
    ramp.rotation.z = -0.35;
    hull.add(ramp);
    hull.add(box(0.5, 0.42, 0.42, secondary, -0.72, 0.88, -0.3)); // wheelhouse
    hull.add(box(0.06, 0.18, 0.34, GLASS, -0.46, 0.95, -0.3));
    for (const side of [-1, 1]) hull.add(cylinder(0.2, 0.2, 0.14, 10, METAL, -0.72, 0.74, side * 0.32 + 0.3 * (side > 0 ? 1 : 0))); // a lift fan
  } else {
    hull.add(box(0.12, 0.5, 1.0, secondary, 1.02, 0.6, 0)); // bow ramp, shut
    hull.add(box(0.5, 0.42, 0.62, secondary, -0.7, 0.88, 0)); // wheelhouse
    hull.add(box(0.06, 0.18, 0.5, GLASS, -0.44, 0.95, 0));
    for (const side of [-1, 1]) hull.add(box(0.4, 0.12, 0.3, METAL, -0.15, 0.74, side * 0.3)); // lift fans
  }
  const turret = new THREE.Group();
  turret.position.set(...mountOf('marineLaunch')!.turret);
  turret.add(cylinder(0.2, 0.24, 0.1, 8, METAL, 0, 0.05, 0)); // ring mount
  const gun = barrelPivot('marineLaunch', turret);
  gunPost(turret, gun);
  gun.add(box(0.3, 0.12, 0.14, DARK, 0.03, 0.01, 0)); // receiver
  gun.add(box(0.5, 0.06, 0.06, DARK, 0.3, 0, 0)); // barrel
  hull.add(turret);
  return setRig(root, { turret, ...mounted('marineLaunch', root, turret, [gun]), animate: bob(hull, 0.04, 0) });
}
registerModel('marineLaunch', (faction) => launch(faction, false));
registerModel('marineLaunch~b', (faction) => launch(faction, true));

// ---------------------------------------------------------------------------
// The deep walker: a squat diving-bell hull with portholes on short legs, a
// twin cannon on its dome. A: four legs. B: two armoured legs and a big
// front porthole. C: six crab legs under a low, wide hull.
// ---------------------------------------------------------------------------

function deepWalker(faction: number, kind: 'a' | 'b' | 'c'): THREE.Object3D {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  // Built in model space (the body at 0), so the turret on the dome bobs along with the walk.
  const body = new THREE.Group();
  root.add(body);
  const mount = mountOf('deepWalker')!;
  let legs: Leg[];
  if (kind === 'c') {
    // A low wide shell like a crab's, six legs out to the sides.
    body.add(box(1.7, 0.5, 1.4, primary, 0, 1.0, 0)); // shell
    body.add(box(1.5, 0.16, 1.5, secondary, 0, 0.8, 0)); // its rim
    body.add(cylinder(0.45, 0.65, 0.35, 10, primary, 0, 1.42, 0)); // the dome under the turret
    for (const side of [-1, 1]) body.add(box(0.08, 0.16, 0.3, GLASS, 0.87, 1.05, side * 0.35)); // portholes
    legs = [];
    for (const x of [0.55, 0, -0.55]) {
      for (const side of [-1, 1]) {
        const leg = makeLeg(0.5, 0.42, 0.18, DARK, DARK);
        leg.hip.position.set(x, 0.92, side * 0.62);
        leg.hip.rotation.x = side * 0.35; // splayed out to the side
        body.add(leg.hip);
        legs.push(leg);
      }
    }
    // Tripod gait: each leg in opposite phase to the ones beside it.
    legs = [legs[0], legs[1], legs[3], legs[2], legs[4], legs[5]];
  } else {
    const hullY = kind === 'b' ? 1.05 : 1.0;
    body.add(cylinder(0.75, 0.85, 0.7, 10, primary, 0, hullY, 0)); // the diving bell
    body.add(cylinder(0.88, 0.88, 0.14, 10, secondary, 0, hullY - 0.2, 0)); // its band
    body.add(cylinder(0.4, 0.7, 0.25, 10, primary, 0, hullY + 0.46, 0)); // the dome under the turret
    if (kind === 'b') {
      body.add(cylinder(0.3, 0.3, 0.1, 12, DARK, 0.8, hullY + 0.05, 0).rotateZ(Math.PI / 2)); // the big front porthole's rim
      body.add(cylinder(0.24, 0.24, 0.06, 12, GLASS, 0.85, hullY + 0.05, 0).rotateZ(Math.PI / 2)); // its glass
      legs = [-1, 1].map((side) => {
        const leg = armouredLeg(0.5, 0.48, 0.3, { guard: secondary });
        leg.hip.position.set(0, hullY - 0.05, side * 0.5);
        body.add(leg.hip);
        return leg;
      });
    } else {
      for (const side of [-1, 1]) body.add(box(0.08, 0.16, 0.16, GLASS, 0.79, hullY + 0.1, side * 0.22)); // portholes
      legs = [];
      for (const [x, z] of [[0.42, 0.5], [0.42, -0.5], [-0.42, -0.5], [-0.42, 0.5]]) {
        const leg = makeLeg(0.48, 0.47, 0.22, METAL, DARK);
        leg.hip.position.set(x, hullY - 0.02, z);
        body.add(leg.hip);
        legs.push(leg);
      }
    }
  }
  const turret = new THREE.Group();
  turret.position.set(...mount.turret);
  turret.add(box(0.8, 0.3, 0.7, secondary, 0, 0.15, 0));
  const gun = barrelPivot('deepWalker', turret);
  for (const z of [-0.15, 0.15]) gun.add(box(0.8, 0.1, 0.1, DARK, 0.4, 0, z));
  body.add(turret);
  return setRig(root, { turret, ...walker(legs, body, 0.8, 0.35), ...mounted('deepWalker', root, turret, [gun]) });
}
registerModel('deepWalker', (faction) => deepWalker(faction, 'a'));
registerModel('deepWalker~b', (faction) => deepWalker(faction, 'b'));
registerModel('deepWalker~c', (faction) => deepWalker(faction, 'c'));

// ---------------------------------------------------------------------------
// The tide engine: a small sluice on wheels. A three-axle truck with a pump
// house on its bed, a hose drum behind and a little sluice tower with its
// spout; a machine gun on the cab. B: a water tank on the bed instead.
// ---------------------------------------------------------------------------

function tideEngine(faction: number, tank: boolean): THREE.Object3D {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  root.add(...wheels([-0.8, 0.1, 0.85], 0.5, 0.5));
  root.add(box(2.5, 0.25, 1.0, METAL, 0, 0.55, 0)); // chassis
  root.add(box(0.7, 0.75, 1.02, primary, 0.88, 1.02, 0)); // cab
  root.add(box(0.06, 0.3, 0.8, GLASS, 1.24, 1.15, 0)); // windscreen
  root.add(box(0.12, 0.26, 0.9, DARK, 1.27, 0.65, 0)); // bumper
  if (tank) {
    const drum = cylinder(0.42, 0.42, 1.6, 12, secondary, -0.35, 1.08, 0);
    drum.rotation.z = Math.PI / 2; // lying along the bed
    root.add(drum);
    for (const x of [-0.95, 0.25]) root.add(cylinder(0.44, 0.44, 0.08, 12, DARK, x, 1.08, 0).rotateZ(Math.PI / 2)); // its hoops
    root.add(box(0.3, 0.35, 0.3, primary, -0.35, 1.6, 0)); // the pump on top
    root.add(box(0.55, 0.1, 0.1, METAL, -0.05, 1.72, 0)); // its spout
  } else {
    root.add(box(0.9, 0.6, 0.9, secondary, -0.2, 0.95, 0)); // pump house
    root.add(box(0.92, 0.1, 0.92, primary, -0.2, 1.05, 0)); // its band
    const drum = cylinder(0.32, 0.32, 0.8, 10, DARK, -0.95, 0.98, 0);
    drum.rotation.x = Math.PI / 2; // the hose drum, across the bed
    root.add(drum);
    root.add(box(0.3, 0.72, 0.3, primary, -0.2, 1.58, 0)); // the sluice tower
    root.add(box(0.36, 0.08, 0.36, secondary, -0.2, 1.96, 0)); // its cap
    root.add(box(0.5, 0.1, 0.1, METAL, 0.06, 1.82, 0)); // its spout
    root.add(box(0.06, 0.3, 0.24, DARK, -0.36, 1.58, 0)); // the sluice gate
  }
  const turret = new THREE.Group();
  turret.position.set(...mountOf('tideEngine')!.turret);
  turret.add(cylinder(0.22, 0.25, 0.08, 10, DARK, 0, 0.04, 0)); // ring mount
  const gun = barrelPivot('tideEngine', turret);
  gunPost(turret, gun);
  gun.add(box(0.3, 0.12, 0.14, DARK, 0.03, 0.01, 0)); // receiver
  gun.add(box(0.55, 0.06, 0.06, DARK, 0.33, 0, 0)); // barrel
  root.add(turret);
  return setRig(root, { turret, ...mounted('tideEngine', root, turret, [gun]) });
}
registerModel('tideEngine', (faction) => tideEngine(faction, false));
registerModel('tideEngine~b', (faction) => tideEngine(faction, true));

// ---------------------------------------------------------------------------
// The Tidal Throne: a harbour city of linked hulls on stilt legs. A central
// hull with a stepped citadel aft and a lighthouse at the bow (its lantern
// room is the turret: the lighthouse gun, and the beam, swing to what it
// shells next), and an outer hull either side with a sluice tower and its
// twin gun. A: six thin stilt legs. B: four armoured legs.
// ---------------------------------------------------------------------------

/** The Throne's hulls' keel line above the ground; its stilt legs reach down from just under it. */
const THRONE_HIP = 4.5;

function throne(faction: number, four: boolean): THREE.Object3D {
  const { primary, secondary } = factionColors(faction);
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const y = (v: number) => THRONE_HIP + v; // heights relative to the hulls
  body.add(box(4.2, 0.8, 2.0, primary, 0, y(0), 0)); // central hull
  body.add(box(3.8, 0.35, 1.6, WEED, 0, y(-0.55), 0)); // its keel, weed-green below the waterline
  for (const side of [-1, 1]) {
    body.add(box(3.2, 0.6, 0.9, primary, -0.2, y(-0.1), side * 1.4)); // outer hull
    body.add(box(3.0, 0.22, 0.7, WEED, -0.2, y(-0.48), side * 1.4)); // its keel
  }
  body.add(box(4.0, 0.08, 1.9, secondary, 0, y(0.43), 0)); // the central deck, a quay
  for (const side of [-1, 1]) body.add(box(3.0, 0.08, 0.8, secondary, -0.2, y(0.23), side * 1.4)); // the outer decks
  // The stepped citadel, aft.
  body.add(box(1.6, 0.6, 1.4, secondary, -0.9, y(0.75), 0));
  body.add(box(1.1, 0.5, 1.0, secondary, -0.9, y(1.28), 0));
  body.add(box(0.6, 0.4, 0.6, primary, -0.9, y(1.72), 0));
  body.add(box(0.06, 0.22, 0.5, GLASS, -0.08, y(0.85), 0)); // windows in the lowest step
  body.add(cylinder(0.04, 0.04, 0.6, 6, DARK, -0.9, y(2.2), 0)); // the citadel's flagpole
  body.add(box(0.36, 0.22, 0.03, primary, -0.72, y(2.36), 0)); // its flag
  // The lighthouse at the bow: whitewashed, with a band in the side's colour.
  body.add(cylinder(0.35, 0.45, 1.6, 10, WHITEWASH, 1.4, y(1.22), 0));
  body.add(cylinder(0.43, 0.43, 0.2, 10, primary, 1.4, y(0.9), 0));
  body.add(cylinder(0.37, 0.37, 0.2, 10, primary, 1.4, y(1.6), 0));
  // The sluice towers on the outer hulls: gates on their faces, their guns on top (mounts of their own).
  for (const side of [-1, 1]) {
    body.add(box(0.6, 1.0, 0.6, secondary, -1.3, y(0.7), side * 1.45));
    body.add(box(0.06, 0.5, 0.4, DARK, -0.99, y(0.6), side * 1.45)); // sluice gate
  }
  // Mooring bollards along the outer decks.
  for (const side of [-1, 1]) for (const x of [0.6, 1.1]) body.add(cylinder(0.07, 0.08, 0.2, 6, DARK, x, y(0.35), side * 1.6));
  const turret = new THREE.Group();
  turret.position.set(...mountOf('tidalThrone')!.turret);
  turret.add(cylinder(0.42, 0.4, 0.15, 10, DARK, 0, 0.075, 0)); // the gallery
  turret.add(box(0.5, 0.42, 0.5, GLASS, 0, 0.35, 0)); // the lantern room
  const lamp = glowBox(0.16, 0.16, 0.16, LAMP); // the lamp: small
  lamp.position.set(0, 0.35, 0);
  turret.add(lamp);
  turret.add(cylinder(0.05, 0.36, 0.25, 10, primary, 0, 0.68, 0)); // its roof
  const gun = barrelPivot('tidalThrone', turret);
  gun.add(box(0.5, 0.26, 0.3, DARK, 0.05, 0, 0)); // breech
  gun.add(box(1.3, 0.16, 0.16, DARK, 0.65, 0, 0)); // the lighthouse gun's barrel
  const light = beam(gun); // the beam, out along the barrel
  gun.add(light.mesh);
  body.add(turret);
  const towerGun = (key: string) =>
    ownMount(body, key, (t) => t.add(box(0.55, 0.25, 0.55, primary, 0, 0.125, 0)), (pivot) => {
      for (const z of [-0.1, 0.1]) pivot.add(box(0.7, 0.09, 0.09, DARK, 0.35, 0, z));
    });
  const port = towerGun('tidalThrone#port');
  const starboard = towerGun('tidalThrone#starboard');
  // The legs, under the outer hulls: in order for a tripod gait (front left, front right, middle right, middle left...).
  const hipY = y(-0.1);
  const legs: Leg[] = [];
  const at = four ? [[1.2, 1], [1.2, -1], [-1.4, -1], [-1.4, 1]] : [[1.4, 1], [1.4, -1], [-0.1, -1], [-0.1, 1], [-1.4, 1], [-1.4, -1]];
  for (const [x, side] of at) {
    const leg = four ? armouredLeg(2.3, 2.1, 0.42, { guard: secondary, footLen: 2 }) : makeLeg(2.3, 2.1, 0.28, METAL, DARK);
    leg.hip.position.set(x, hipY, side * 1.4);
    body.add(leg.hip);
    legs.push(leg);
  }
  return setRig(root, { turret, ...walker(legs, body, 2.2, 0.22), ...mounted('tidalThrone', root, turret, [gun]), mounts: [port, starboard], reach: light.reach });
}
registerModel('tidalThrone', (faction) => throne(faction, false));
registerModel('tidalThrone~b', (faction) => throne(faction, true));
