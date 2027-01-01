import * as THREE from 'three';
import { uploadInstances } from './upload';
import { Collider, Leap, Transform } from '../game/components';
import { Game } from '../game/game';
import { leaping } from '../game/leaps';

/** Most shadows and scorch rings drawn at once. */
const MOST_SHADOWS = 120;
const MOST_SCORCH = 160;
/** Seconds a landing's scorch ring takes to fade away. */
const SCORCH_TIME = 14;
/** How dark a fresh scorch ring and a full shadow darken the ground (the ground's colour times this). */
const SCORCH_DARK = new THREE.Color(0x5a4a40);
const SHADOW_DARK = new THREE.Color(0x3a3a44);
const WHITE = new THREE.Color(0xffffff);

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _c = new THREE.Color();

/**
 * Leaps on the ground (see game/leaps.ts): the shadow a leaper casts where
 * it is going to come down, from the moment it crouches, growing and
 * darkening as it comes in; and the ring of scorch it leaves where it
 * lands, fading over a few seconds. Both darken the ground under them
 * (drawn multiplied, so they never glow or hide the ground's own colour),
 * and fade by easing toward white, which leaves the ground as it is.
 */
export class LeapMarks {
  readonly root = new THREE.Group();
  private readonly shadows: THREE.InstancedMesh;
  private readonly scorch: THREE.InstancedMesh;
  private readonly rings: { x: number; y: number; z: number; r: number; at: number }[] = [];
  private readonly stop: () => void;

  constructor(private readonly game: Game) {
    this.root.name = 'leap-marks';
    const darken = () =>
      new THREE.MeshBasicMaterial({
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.DstColorFactor,
        blendDst: THREE.ZeroFactor,
        polygonOffset: true,
        polygonOffsetFactor: -6,
        polygonOffsetUnits: -6,
      });
    this.shadows = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2), darken(), MOST_SHADOWS);
    this.scorch = new THREE.InstancedMesh(new THREE.RingGeometry(0.45, 1, 24).rotateX(-Math.PI / 2), darken(), MOST_SCORCH);
    for (const mesh of [this.shadows, this.scorch]) {
      mesh.count = 0;
      mesh.frustumCulled = false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.renderOrder = 2;
      mesh.userData.noShadow = true;
      this.root.add(mesh);
    }
    this.stop = game.events.on('landed', (l) => {
      this.rings.push({ x: l.x, y: l.y, z: l.z, r: l.radius, at: game.world.time });
      if (this.rings.length > MOST_SCORCH) this.rings.shift();
    });
  }

  update(): void {
    const world = this.game.world;
    const field = this.game.field;
    const time = world.time;
    let n = 0;
    for (const e of world.query(Leap, Transform)) {
      const l = world.req(e, Leap);
      if (!leaping(l, time) || n >= MOST_SHADOWS) continue;
      // From a faint spot as it crouches to its full size and darkness as it comes down.
      const k = Math.max(0, Math.min(1, (time - l.crouchAt) / Math.max(1e-3, l.landAt - l.crouchAt)));
      const r = (world.get(e, Collider)?.radius ?? 0.5) * (0.5 + 0.8 * k);
      _p.set(l.toX, Math.max(field.seaLevel, l.toY) + 0.1, l.toZ);
      _s.set(r, 1, r);
      _m.compose(_p, _q, _s);
      this.shadows.setMatrixAt(n, _m);
      this.shadows.setColorAt(n, _c.copy(WHITE).lerp(SHADOW_DARK, 0.35 + 0.65 * k));
      n++;
    }
    this.shadows.count = n;
    uploadInstances(this.shadows);

    while (this.rings.length > 0 && time - this.rings[0].at > SCORCH_TIME) this.rings.shift();
    let m = 0;
    for (const ring of this.rings) {
      // A replay back in time (a view's seek) can bring rings from the future: leave them out.
      const age = time - ring.at;
      if (age < 0) continue;
      _p.set(ring.x, Math.max(field.seaLevel, ring.y) + 0.09, ring.z);
      _s.set(ring.r, 1, ring.r);
      _m.compose(_p, _q, _s);
      this.scorch.setMatrixAt(m, _m);
      this.scorch.setColorAt(m, _c.copy(SCORCH_DARK).lerp(WHITE, age / SCORCH_TIME));
      m++;
    }
    this.scorch.count = m;
    uploadInstances(this.scorch);
  }

  dispose(): void {
    this.stop();
    for (const mesh of [this.shadows, this.scorch]) {
      mesh.dispose();
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
  }
}
