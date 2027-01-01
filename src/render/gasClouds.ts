import * as THREE from 'three';
import { uploadInstances } from './upload';
import { FROST_CELL } from '../game/frost';
import { GAS_RULES } from '../game/miasma';
import { Game } from '../game/game';

/** Most gas puffs drawn at once. */
const MOST = 5000;

const PALE = new THREE.Color(0xe8d08a);
const DEEP = new THREE.Color(0xc89a3a);

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _c = new THREE.Color();
/** A fixed scrap of noise per cell, 0 to 1. */
function hash(k: number): number {
  const s = Math.sin(k * 12.9898) * 43758.5453;
  return s - Math.floor(s);
}

/** How fast the drawn gas catches up with the sim's, per second: slower than haze, so a drifting cloud rolls rather than steps. */
const EASE = 1.6;

/**
 * Miasma's gas (see game/miasma.ts): a pale amber bank over each cell with
 * gas in it, waist-high and lumpy, deeper amber and taller where it's
 * thick, rolling slowly. Built like Veil's haze (smokeClouds.ts), but
 * higher off the ground and warmer, so the two don't read alike. What's
 * drawn eases toward the sim's gas, so a cloud drifting cell by cell rolls
 * smoothly.
 */
export class GasClouds {
  readonly root = new THREE.Group();
  private readonly puffs: THREE.InstancedMesh;
  private t = 0;
  private shown: Float32Array | null = null;
  private live: number[] = [];
  private listed: Uint8Array | null = null;

  constructor(private readonly game: Game) {
    this.root.name = 'gas-clouds';
    const puff = new THREE.IcosahedronGeometry(FROST_CELL * 0.8, 0);
    this.puffs = new THREE.InstancedMesh(puff, new THREE.MeshLambertMaterial({ transparent: true, opacity: 0.24, depthWrite: false, flatShading: true }), MOST);
    this.puffs.count = 0;
    this.puffs.frustumCulled = false;
    this.puffs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.puffs.renderOrder = 2;
    this.puffs.userData.noShadow = true;
    this.root.add(this.puffs);
  }

  update(dt: number): void {
    const gas = this.game.ctx.gas;
    if (gas.count === 0 && this.live.length === 0) return;
    this.t += dt;
    const n = gas.cols * gas.rows;
    if (!this.shown || this.shown.length !== n) {
      this.shown = new Float32Array(n);
      this.listed = new Uint8Array(n);
      this.live = [];
    }
    const shown = this.shown;
    const listed = this.listed!;
    gas.forEach((k) => {
      if (!listed[k]) {
        listed[k] = 1;
        this.live.push(k);
      }
    });
    const field = this.game.field;
    const ease = Math.min(1, EASE * dt);
    const next: number[] = [];
    let q = 0;
    for (const k of this.live) {
      const want = gas.frost[k];
      shown[k] += (want - shown[k]) * ease;
      if (want <= 0 && shown[k] < 0.05) {
        shown[k] = 0;
        listed[k] = 0;
        continue;
      }
      next.push(k);
      const amount = shown[k];
      if (amount < GAS_RULES.holds * 0.5 || q >= MOST) continue;
      const c = gas.center(k);
      const roll = this.t * 0.4 + hash(k) * 6;
      const x = c.x + Math.sin(roll) * 0.35;
      const z = c.z + Math.cos(roll * 0.7) * 0.35;
      const thick = Math.min(1, amount / GAS_RULES.deep);
      const size = (0.5 + 0.7 * Math.min(1, amount / (GAS_RULES.holds * 2))) * (0.85 + hash(k + 3) * 0.3);
      _p.set(x, Math.max(field.surfaceAt(x, z), field.seaLevel) + size * (0.3 + 0.25 * thick), z);
      _e.set(hash(k + 11) * 0.4, roll * 0.25, hash(k + 17) * 0.4);
      _q.setFromEuler(_e);
      _s.set(size * 1.25, size * (0.45 + thick * 0.35), size * 1.25);
      _m.compose(_p, _q, _s);
      this.puffs.setMatrixAt(q, _m);
      _c.copy(PALE).lerp(DEEP, thick);
      this.puffs.setColorAt(q, _c);
      q++;
    }
    this.live = next;
    this.puffs.count = q;
    uploadInstances(this.puffs);
  }

  dispose(): void {
    this.puffs.dispose();
    this.puffs.geometry.dispose();
    (this.puffs.material as THREE.Material).dispose();
  }
}
