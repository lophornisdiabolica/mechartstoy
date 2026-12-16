import * as THREE from 'three';
import { EventBus } from '../core/events';
import type { GameEvents } from '../game/context';

/*
 * Shotgun pellets (Breacher; see game/breacher.ts), drawn as thin straight
 * streaks of light from the muzzle to what each pellet struck or where it
 * gave out, that hang for a moment and thin away, so the cone of a blast
 * and which pellets landed can be seen. The sim deals pellets in the
 * instant it fires; this listens for its 'pellet' events.
 */

/** Seconds a streak stays lit. */
const LIFE = 0.5;
/** Streaks drawn at once, at most. */
const MOST = 1024;
/** Streak radius when fresh. */
const WIDTH = 0.03;

interface Trail {
  fx: number;
  fy: number;
  fz: number;
  x: number;
  y: number;
  z: number;
  born: number;
}

const _a = new THREE.Vector3();
const _d = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _up = new THREE.Vector3(0, 1, 0);

export class PelletTrails {
  readonly root = new THREE.Group();
  private mesh: THREE.InstancedMesh;
  private trails: Trail[] = [];
  private time = 0;

  constructor(events: EventBus<GameEvents>) {
    this.root.name = 'pelletTrails';
    const tube = new THREE.CylinderGeometry(1, 1, 1, 4, 1, true);
    tube.translate(0, 0.5, 0);
    this.mesh = new THREE.InstancedMesh(tube, new THREE.MeshBasicMaterial({ color: 0xffe2a0, transparent: true, opacity: 0.7, blending: THREE.AdditiveBlending, depthWrite: false }), MOST);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.root.add(this.mesh);
    events.on('pellet', (e) => {
      if (this.trails.length >= MOST) this.trails.shift();
      this.trails.push({ fx: e.fx, fy: e.fy, fz: e.fz, x: e.x, y: e.y, z: e.z, born: this.time });
    });
  }

  /** `dt`: sim seconds since the last frame (streaks hold still while paused). */
  update(dt: number): void {
    this.time += Math.max(0, dt);
    let n = 0;
    for (let i = this.trails.length - 1; i >= 0; i--) {
      const t = this.trails[i];
      const k = (this.time - t.born) / LIFE;
      if (k >= 1) {
        this.trails.splice(i, 1);
        continue;
      }
      _a.set(t.fx, t.fy, t.fz);
      _d.set(t.x - t.fx, t.y - t.fy, t.z - t.fz);
      const len = _d.length();
      if (len < 0.05) continue;
      _q.setFromUnitVectors(_up, _d.divideScalar(len));
      const r = WIDTH * (1 - k);
      _m.compose(_a, _q, _s.set(r, len, r));
      this.mesh.setMatrixAt(n++, _m);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
