import * as THREE from 'three';
import { uploadInstances } from './upload';
import { SMOKE_CELL, THICK } from '../game/smoke';
import { Game } from '../game/game';
import { doctrineOf } from '../game/doctrines';

/** Most smoke puffs drawn at once. */
const MOST = 5000;

const DARK = new THREE.Color(0x8a8692);
const PALE = new THREE.Color(0xc4c0ca);
/** An archive's glitter (Overseer's glitter curators): a pale silver haze, thin, with glints in it. */
const GLITTER_PALE = new THREE.Color(0xdde6ea);
const GLITTER_DEEP = new THREE.Color(0xa9c4cc);
/** Most glints drawn at once, and how many over a thick cell. */
const MOST_GLINTS = 4000;
const GLINTS = 3;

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

/** How fast the drawn haze catches up with the sim's, per second. */
const EASE = 2.5;

/**
 * Veil's haze (see game/smoke.ts): a low, thin, see-through grey bank over
 * each hazy cell, a little taller and darker where it's thick, rolling
 * slowly. Haze laid by an archive (Overseer) is its glitter instead: a paler,
 * silver bank with tiny mirror flakes drifting and twinkling in it, which
 * works the same way. What's drawn eases toward the sim's haze, every frame, so it
 * swells and fades smoothly instead of stepping with each sim tick.
 */
export class SmokeClouds {
  readonly root = new THREE.Group();
  private readonly puffs: THREE.InstancedMesh;
  private t = 0;
  /** The haze as drawn, per cell, easing toward the sim's. */
  private shown: Float32Array | null = null;
  /** Cells drawn with some haze. */
  private live: number[] = [];
  private listed: Uint8Array | null = null;
  private readonly glints: THREE.InstancedMesh;
  /** Whether each side lays glitter rather than smoke, by faction. */
  private glitter: boolean[] = [];

  constructor(private readonly game: Game) {
    this.root.name = 'smoke-clouds';
    // Faceted, like everything else: a low-poly lump, flat-shaded.
    const puff = new THREE.IcosahedronGeometry(SMOKE_CELL * 0.75, 0);
    this.puffs = new THREE.InstancedMesh(puff, new THREE.MeshLambertMaterial({ transparent: true, opacity: 0.17, depthWrite: false, flatShading: true }), MOST);
    this.puffs.count = 0;
    this.puffs.frustumCulled = false;
    this.puffs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.puffs.renderOrder = 2;
    this.puffs.userData.noShadow = true;
    this.root.add(this.puffs);
    const glint = new THREE.OctahedronGeometry(0.06, 0);
    this.glints = new THREE.InstancedMesh(glint, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false }), MOST_GLINTS);
    this.glints.count = 0;
    this.glints.frustumCulled = false;
    this.glints.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.glints.userData.noShadow = true;
    this.root.add(this.glints);
    this.glitter = game.ctx.settings.factions.map((_, f) => !!doctrineOf(game.ctx, f).archive);
  }

  update(dt: number): void {
    const smoke = this.game.ctx.smoke;
    if (smoke.count === 0 && this.live.length === 0) return;
    this.t += dt;
    const n = smoke.cols * smoke.rows;
    if (!this.shown || this.shown.length !== n) {
      this.shown = new Float32Array(n);
      this.listed = new Uint8Array(n);
      this.live = [];
    }
    const shown = this.shown;
    const listed = this.listed!;
    smoke.forEach((k) => {
      if (!listed[k]) {
        listed[k] = 1;
        this.live.push(k);
      }
    });
    const field = this.game.field;
    const ease = Math.min(1, EASE * dt);
    const next: number[] = [];
    let q = 0;
    let g = 0;
    for (const k of this.live) {
      const want = smoke.smoke[k];
      shown[k] += (want - shown[k]) * ease;
      if (want <= 0 && shown[k] < 0.05) {
        shown[k] = 0;
        listed[k] = 0;
        continue;
      }
      next.push(k);
      const amount = shown[k];
      if (amount < 0.15 || q >= MOST) continue;
      const c = smoke.center(k);
      const roll = this.t * 0.3 + hash(k) * 6;
      const x = c.x + Math.sin(roll) * 0.3;
      const z = c.z + Math.cos(roll * 0.8) * 0.3;
      const thick = Math.min(1, amount / (THICK * 3));
      const size = (0.4 + 0.8 * Math.min(1, amount / THICK)) * (0.85 + hash(k + 3) * 0.3);
      _p.set(x, Math.max(field.surfaceAt(x, z), field.seaLevel) + size * 0.15, z);
      _e.set(hash(k + 11) * 0.25, roll * 0.2, hash(k + 17) * 0.25);
      _q.setFromEuler(_e);
      // Low and wide: a bank lying over the ground, not a cloud standing on it.
      _s.set(size * 1.35, size * (0.22 + thick * 0.18), size * 1.35);
      _m.compose(_p, _q, _s);
      this.puffs.setMatrixAt(q, _m);
      const glitter = this.glitter[smoke.ownerOf(k)] ?? false;
      if (glitter) _c.copy(GLITTER_PALE).lerp(GLITTER_DEEP, thick);
      else _c.copy(PALE).lerp(DARK, thick);
      this.puffs.setColorAt(q, _c);
      q++;
      if (!glitter) continue;
      // Flakes drift in slow circles through the bank, each catching the light now and then.
      const glints = Math.round(GLINTS * Math.min(1, amount / THICK));
      for (let i = 0; i < glints && g < MOST_GLINTS; i++) {
        const h = hash(k * 7 + i);
        const a = this.t * (0.4 + h * 0.5) + h * 40;
        const r = SMOKE_CELL * (0.2 + hash(k * 7 + i + 1) * 0.5);
        const gx = c.x + Math.cos(a) * r;
        const gz = c.z + Math.sin(a) * r;
        const twinkle = Math.max(0, Math.sin(this.t * (2 + h * 3) + h * 20));
        _p.set(gx, Math.max(field.surfaceAt(gx, gz), field.seaLevel) + 0.15 + hash(k * 7 + i + 2) * size * 0.4, gz);
        _e.set(a, a * 1.3, 0);
        _q.setFromEuler(_e);
        const sz = 0.3 + twinkle * 0.9;
        _s.set(sz, sz, sz);
        _m.compose(_p, _q, _s);
        this.glints.setMatrixAt(g, _m);
        g++;
      }
    }
    this.live = next;
    this.puffs.count = q;
    this.glints.count = g;
    uploadInstances(this.puffs);
    if (g > 0) uploadInstances(this.glints);
  }

  dispose(): void {
    this.puffs.dispose();
    this.puffs.geometry.dispose();
    (this.puffs.material as THREE.Material).dispose();
    this.glints.dispose();
    this.glints.geometry.dispose();
    (this.glints.material as THREE.Material).dispose();
  }
}
