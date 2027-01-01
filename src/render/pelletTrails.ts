import * as THREE from 'three';
import { EventBus } from '../core/events';
import type { GameEvents } from '../game/context';

/*
 * Straight streaks of light that hang for a moment and thin away. Shotgun
 * pellets (Breacher; see game/breacher.ts) are drawn from the muzzle to what
 * each pellet struck or where it gave out, so the cone of a blast and which
 * pellets landed can be seen; the sim deals pellets in the instant it fires
 * and this listens for its 'pellet' events. Railgun and coilgun slugs
 * (WeaponDef.tracer) land the same way, each drawn as one thicker, grey-white
 * streak ('slug' events, thicker for heavier guns). Spotting lines (Overwatch; see
 * game/systems/targeting.ts) run from a spotter's eyes to what a sniper
 * drone fired at on its word, longer-lived and fainter ('spotted' events).
 * Study beams (Overseer; see game/overseer.ts) run from an archivist's lamp
 * to the wreck of a drone it is learning from ('studied' events). A Lattice
 * thread that snaps (see game/lattice.ts) flashes once, bright and brief,
 * between the two units it joined ('linkSnapped' events).
 */

/** How each kind of streak looks: seconds it stays lit, radius when fresh, colour and opacity. */
const LOOKS = {
  pellet: { life: 0.5, width: 0.03, color: 0xffe2a0, opacity: 0.7 },
  slug: { life: 0.7, width: 0.075, color: 0xd4cec6, opacity: 0.85 },
  spotted: { life: 1.4, width: 0.025, color: 0x9fdcff, opacity: 0.55 },
  studied: { life: 1.6, width: 0.05, color: 0x7fe8e0, opacity: 0.5 },
  linkSnapped: { life: 0.45, width: 0.09, color: 0xeaf6ff, opacity: 0.9 },
} as const;
/** Streaks drawn at once, at most. */
const MOST = 1024;

interface Trail {
  fx: number;
  fy: number;
  fz: number;
  x: number;
  y: number;
  z: number;
  born: number;
  /** Times the look's width. */
  size: number;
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

  private look: (typeof LOOKS)[keyof typeof LOOKS];

  constructor(events: EventBus<GameEvents>, kind: keyof typeof LOOKS = 'pellet') {
    this.look = LOOKS[kind];
    this.root.name = kind === 'pellet' ? 'pelletTrails' : kind === 'slug' ? 'slugTrails' : kind === 'spotted' ? 'spotLines' : kind === 'linkSnapped' ? 'snappedThreads' : 'studyBeams';
    const tube = new THREE.CylinderGeometry(1, 1, 1, 4, 1, true);
    tube.translate(0, 0.5, 0);
    this.mesh = new THREE.InstancedMesh(tube, new THREE.MeshBasicMaterial({ color: this.look.color, transparent: true, opacity: this.look.opacity, blending: THREE.AdditiveBlending, depthWrite: false }), MOST);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.root.add(this.mesh);
    events.on(kind, (e) => {
      if (this.trails.length >= MOST) this.trails.shift();
      this.trails.push({ fx: e.fx, fy: e.fy, fz: e.fz, x: e.x, y: e.y, z: e.z, born: this.time, size: 'size' in e ? e.size : 1 });
    });
  }

  /** `dt`: sim seconds since the last frame (streaks hold still while paused). */
  update(dt: number): void {
    this.time += Math.max(0, dt);
    let n = 0;
    for (let i = this.trails.length - 1; i >= 0; i--) {
      const t = this.trails[i];
      const k = (this.time - t.born) / this.look.life;
      if (k >= 1) {
        this.trails.splice(i, 1);
        continue;
      }
      _a.set(t.fx, t.fy, t.fz);
      _d.set(t.x - t.fx, t.y - t.fy, t.z - t.fz);
      const len = _d.length();
      if (len < 0.05) continue;
      _q.setFromUnitVectors(_up, _d.divideScalar(len));
      const r = this.look.width * t.size * (1 - k);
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
