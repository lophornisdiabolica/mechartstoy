import * as THREE from 'three';
import { EventBus } from '../core/events';
import type { GameEvents } from '../game/context';

/*
 * Electric bolts (Tempest's arc troopers, arc tanks, pylons, the
 * Thunderhead, and the arcs that jump on from what they hit; see
 * game/tempest.ts), drawn as a jagged line of light that hangs in the air
 * for a moment, so the eye can follow what it struck. The sim's own shot
 * is gone in a frame; this listens for the 'arc' event instead (the
 * weapon's bolt, `main`, and every jump), and keeps each bolt lit for
 * LIFE seconds, flickering: its kinks are drawn afresh every FLICKER
 * seconds, and it thins as it fades. A bright core inside a pale blue glow.
 */

/** Seconds a bolt stays lit: the weapon's own, and a jump on to the next enemy. */
const LIFE = 0.55;
const JUMP_LIFE = 0.45;
/** Seconds between redrawing a bolt's kinks. */
const FLICKER = 0.06;
/** Segments drawn at once, at most. */
const MOST = 1536;
/** Core and glow radius of a main bolt (jumps are drawn a little thinner). */
const CORE = 0.045;
const GLOW = 3.2;

interface Bolt {
  fx: number;
  fy: number;
  fz: number;
  x: number;
  y: number;
  z: number;
  born: number;
  life: number;
  width: number;
  /** The kinks, as offsets across the line, drawn afresh each flicker. */
  kinks: number[];
  /** A short fork off one of the kinks, for main bolts. */
  fork: number;
  rolledAt: number;
}

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _d = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _up = new THREE.Vector3(0, 1, 0);
const _side = new THREE.Vector3();
const _lift = new THREE.Vector3();
const _p = new THREE.Vector3();
const _p2 = new THREE.Vector3();
const _dir = new THREE.Vector3();

export class Bolts {
  readonly root = new THREE.Group();
  private core: THREE.InstancedMesh;
  private glow: THREE.InstancedMesh;
  private bolts: Bolt[] = [];
  private time = 0;
  private n = 0;

  constructor(events: EventBus<GameEvents>) {
    this.root.name = 'bolts';
    const tube = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true);
    tube.translate(0, 0.5, 0);
    const material = (color: number, opacity: number) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });
    this.core = new THREE.InstancedMesh(tube, material(0xf4fbff, 0.95), MOST);
    this.glow = new THREE.InstancedMesh(tube, material(0x7cc4ff, 0.32), MOST);
    for (const m of [this.core, this.glow]) {
      m.frustumCulled = false;
      m.count = 0;
      this.root.add(m);
    }
    events.on('arc', (e) => {
      const main = e.main === true;
      this.bolts.push({ fx: e.fx, fy: e.fy, fz: e.fz, x: e.x, y: e.y, z: e.z, born: this.time, life: main ? LIFE : JUMP_LIFE, width: main ? 1 : 0.75, kinks: [], fork: main ? 1 : 0, rolledAt: -Infinity });
    });
  }

  /** `dt`: sim seconds since the last frame (bolts hold still while paused). */
  update(dt: number): void {
    this.time += Math.max(0, dt);
    this.n = 0;
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      const age = this.time - b.born;
      if (age >= b.life) {
        this.bolts.splice(i, 1);
        continue;
      }
      this.draw(b, age / b.life);
    }
    for (const m of [this.core, this.glow]) {
      m.count = this.n;
      m.instanceMatrix.needsUpdate = true;
    }
  }

  private draw(b: Bolt, k: number): void {
    _a.set(b.fx, b.fy, b.fz);
    _b.set(b.x, b.y, b.z);
    _d.subVectors(_b, _a);
    const length = _d.length();
    if (length < 0.1) return;
    const steps = Math.max(4, Math.min(16, Math.round(length * 1.1)));
    if (this.time - b.rolledAt >= FLICKER) {
      b.rolledAt = this.time;
      b.kinks = [];
      const amp = 0.22 + length * 0.035;
      for (let i = 0; i <= steps; i++) b.kinks.push(i === 0 || i === steps ? 0 : (Math.random() * 2 - 1) * amp, i === 0 || i === steps ? 0 : (Math.random() * 2 - 1) * amp);
      b.fork = b.fork > 0 ? 1 + Math.floor(Math.random() * (steps - 2)) : 0;
    }
    // Two directions across the line to kink it along.
    _d.normalize();
    _side.crossVectors(_d, Math.abs(_d.y) > 0.9 ? _side.set(1, 0, 0) : _up).normalize();
    _lift.crossVectors(_side, _d).normalize();
    // Thins as it fades, with a flicker of brightness early on.
    const fade = Math.sqrt(1 - k) * (k < 0.5 && Math.random() < 0.2 ? 0.6 : 1);
    const r = CORE * b.width * fade;
    const at = (i: number, out: THREE.Vector3) =>
      out
        .copy(_a)
        .addScaledVector(_d, (length * i) / steps)
        .addScaledVector(_side, b.kinks[i * 2])
        .addScaledVector(_lift, b.kinks[i * 2 + 1]);
    const p = _p;
    const q = _p2;
    for (let i = 0; i < steps; i++) {
      at(i, p);
      at(i + 1, q);
      this.segment(p, q, r);
    }
    // A short fork off a kink, angling away.
    if (b.fork > 0) {
      at(b.fork, p);
      q.copy(p)
        .addScaledVector(_d, length / steps)
        .addScaledVector(_side, b.kinks[b.fork * 2] > 0 ? 0.6 : -0.6)
        .addScaledVector(_lift, -0.3);
      this.segment(p, q, r * 0.6);
    }
  }

  private segment(p: THREE.Vector3, q: THREE.Vector3, r: number): void {
    if (this.n >= MOST) return;
    const dir = _dir.subVectors(q, p);
    const len = dir.length();
    if (len < 1e-3) return;
    _q.setFromUnitVectors(_up, dir.divideScalar(len));
    _m.compose(p, _q, _s.set(r, len, r));
    this.core.setMatrixAt(this.n, _m);
    _m.compose(p, _q, _s.set(r * GLOW, len, r * GLOW));
    this.glow.setMatrixAt(this.n, _m);
    this.n++;
  }

  dispose(): void {
    for (const m of [this.core, this.glow]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }
}
