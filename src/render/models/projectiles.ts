import * as THREE from 'three';
import { ProjectileKind } from '../../game/units';
import { box, glowBox, registerModel, setRig } from '../models';

/** Projectiles are built along +z and oriented along their velocity by the rig. */
function projectile(length: number, width: number, color: number): THREE.Object3D {
  const m = glowBox(width, width, length, color);
  const root = new THREE.Group();
  root.add(m);
  return setRig(root, { faceVelocity: true });
}

const looks: Record<ProjectileKind, () => THREE.Object3D> = {
  bullet: () => projectile(0.6, 0.06, 0xffe7a0),
  shell: () => projectile(0.5, 0.14, 0xffb050),
  missile: () => projectile(0.45, 0.12, 0xff8a40),
  artillery: () => projectile(0.4, 0.22, 0xffc070),
  // A gout of burning fuel: short, fat and bright.
  flame: () => projectile(0.5, 0.32, 0xff7a1a),
  // Aegis's lance: a long, thin, blue-white bolt.
  beam: () => projectile(1.6, 0.07, 0xa8e4ff),
  // Lumen's building-up beam: each pulse's shot is invisible, since render/beams.ts draws one steady beam
  // from the muzzle to the target while the weapon keeps firing.
  ray: () => setRig(new THREE.Group(), { faceVelocity: true }),
  // Rime's cryo spray: a pale puff of freezing mist.
  frost: () => projectile(0.4, 0.3, 0xdff6ff),
  hack: () => projectile(1.2, 0.09, 0x6ab8aa),
  // Antiquity's arrows and bolts, and a trebuchet's stone.
  arrow: () => projectile(0.7, 0.04, 0xb08a5a),
  stone: () => projectile(0.4, 0.4, 0x8a8478),
  // Verdant's seed pods and vine lashes.
  seed: () => projectile(0.3, 0.3, 0x7ab04a),
  vine: () => projectile(1.2, 0.06, 0x4a8a2a),
  // Lodestar's flung wrecks: a dark tumbling chunk of hull.
  scrap: () => {
    const root = new THREE.Group();
    root.add(box(0.5, 0.35, 0.6, 0x4a4640));
    return setRig(root, { faceVelocity: true });
  },
  // Hive's acid: a fat, sickly glob.
  acid: () => projectile(0.35, 0.26, 0xbcc232),
  // The Leviathan's spines: long, pale and sharp.
  spine: () => projectile(0.8, 0.07, 0xd8cfb8),
  // Howl's sound: a pale ring travelling face-on along its line.
  sonic: () => {
    const root = new THREE.Group();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const seg = glowBox(0.07, 0.24, 0.05, 0xd8ccff);
      seg.position.set(Math.cos(a) * 0.42, Math.sin(a) * 0.42, 0);
      seg.rotation.z = a;
      root.add(seg);
    }
    return setRig(root, { faceVelocity: true });
  },
  // Serum's darts: a thin syringe with a red tip.
  dart: () => projectile(0.4, 0.06, 0xe04050),
  // Zenith's strike: nothing to draw while it waits; its beam is drawn coming down with its ring (see strikeMarks.ts).
  orbital: () => new THREE.Group(),
};

// Tracers a weapon's shots can wear instead of their kind's look (WeaponDef.tracer): the Long Gun's shells,
// red airburst, white armour-piercing and green flak, bigger and brighter than a howitzer's so they read in flight.
const TRACERS: Record<string, () => THREE.Object3D> = {
  shellRed: () => projectile(0.55, 0.3, 0xff3a2a),
  shellWhite: () => projectile(0.55, 0.3, 0xf2f4ff),
  shellGreen: () => projectile(0.55, 0.3, 0x5aff6a),
};
for (const [key, look] of Object.entries(TRACERS)) registerModel(`projectile:${key}`, look);

for (const kind of Object.keys(looks) as ProjectileKind[]) {
  registerModel(`projectile:${kind}`, looks[kind]);
}
