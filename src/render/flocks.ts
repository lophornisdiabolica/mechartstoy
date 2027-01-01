import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { uploadInstances } from './upload';
import { Armed, Faction, Flock, Health, Transform, Unit, Wreck } from '../game/components';
import { Game, SIM_HZ } from '../game/game';
import { flockDrones } from '../game/murmuration';
import { factionColors } from './models';
import { DRONE_PARTS, DRONE_SCALE } from './models/murmuration';

/*
 * Murmuration's flocks, drawn as their drones (see game/murmuration.ts). A
 * flock is one unit in the battle; its model is one lead drone, and this
 * layer draws the rest round it: they wheel on loose orbits that slowly
 * stretch and fold, a wave running through them, so the flock's shape keeps
 * changing like a starling murmuration. While it's attacking, drones peel
 * off one after another, stream down onto the target and pull back up, so
 * a ribbon of them runs from the flock to what it hits. How many are drawn
 * follows its health; a drone lost falls out of the flock, tumbling. Drones
 * that carry an Aurora shield flicker in the shield's colour.
 *
 * It's all drawing: where a drone is decides nothing in the battle, and its
 * motion comes from the flock's entity and the time, not from any Rng.
 */

/** Most drones drawn at once, falling ones included. */
const MOST = 6000;
/** How wide a flock's cloud is. */
const SPREAD = 3;
/** Seconds of a drone's dive cycle, and the share of it spent diving and climbing back. */
const DIVE_PERIOD = 2.4;
const DIVE_SHARE = 0.45;
/** How far past its guns' range a flock still streams down at its target. */
const DIVE_SLACK = 5;
/** How long a lost drone takes to fall, and how fast. */
const FALL_LIFE = 1.6;
const GRAVITY = 12;
/** An Aurora shield's flicker colour. */
const SHIELD = new THREE.Color(0x7dffc8);

interface Faller {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  spin: number;
  age: number;
  color: number;
  wing: number;
}

interface Shown {
  drones: number;
}

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler(0, 0, 0, 'YZX');
const _s = new THREE.Vector3(DRONE_SCALE, DRONE_SCALE, DRONE_SCALE);
const _p = new THREE.Vector3();
const _c = new THREE.Color();
const _c2 = new THREE.Color();

/** A stable number in [0, 1) for a drone of a flock. */
function hash(a: number, b: number): number {
  let h = (a * 374761393 + b * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

export class Flocks {
  readonly root = new THREE.Group();
  private readonly bodies: THREE.InstancedMesh;
  private readonly wings: THREE.InstancedMesh;
  private readonly shown = new Map<number, Shown>();
  private readonly falling: Faller[] = [];

  constructor(private readonly game: Game) {
    this.root.name = 'flocks';
    const part = (k: number) => {
      const [w, h, d, x, y, z] = DRONE_PARTS[k];
      return new THREE.BoxGeometry(w, h, d).translate(x, y - 0.1, z);
    };
    const body = mergeGeometries([part(0), part(2)])!;
    const wing = part(1);
    const material = new THREE.MeshStandardMaterial({ flatShading: true, roughness: 0.7, metalness: 0.15 });
    this.bodies = new THREE.InstancedMesh(body, material, MOST);
    this.wings = new THREE.InstancedMesh(wing, material, MOST);
    for (const m of [this.bodies, this.wings]) {
      m.count = 0;
      m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.userData.noShadow = true;
      m.setColorAt(0, _c.set(0xffffff));
      this.root.add(m);
    }
  }

  /** `alpha`: how far between the last two sim ticks this frame is (as EntityView.sync takes it). */
  update(alpha: number, seconds: number): void {
    const world = this.game.world;
    const time = world.time - (1 - alpha) / SIM_HZ;
    let n = 0;
    const seen = new Set<number>();
    for (const e of world.query(Flock, Unit, Health, Transform)) {
      const def = world.req(e, Unit).def;
      const h = world.req(e, Health);
      const t = world.req(e, Transform);
      const { primary, secondary } = factionColors(world.get(e, Faction)?.id ?? 0);
      const dead = h.hp <= 0 || world.has(e, Wreck);
      const drones = dead ? 0 : flockDrones(def, h.hp, h.max);
      const cx = t.px + (t.x - t.px) * alpha;
      const cy = t.py + (t.y - t.py) * alpha;
      const cz = t.pz + (t.z - t.pz) * alpha;
      const vx = (t.x - t.px) * SIM_HZ;
      const vz = (t.z - t.pz) * SIM_HZ;
      const s = this.shown.get(e) ?? { drones };
      // Drones it lost since last frame fall out of the flock.
      for (let i = drones; i < s.drones && i > 0; i++) {
        const p = this.place(e, i, time, cx, cy, cz, t.heading, null);
        this.falling.push({ x: p.x, y: p.y, z: p.z, vx: vx * 0.6 + (hash(e, i * 5) - 0.5) * 3, vy: 1, vz: vz * 0.6 + (hash(e, i * 7) - 0.5) * 3, spin: 6 + hash(e, i) * 8, age: 0, color: primary, wing: secondary });
      }
      if (dead) {
        this.shown.delete(e);
        continue;
      }
      s.drones = drones;
      this.shown.set(e, s);
      seen.add(e);
      // Where it's diving: what it's shooting at, if that's near enough to stream down onto.
      let dive: { x: number; y: number; z: number } | null = null;
      const armed = world.get(e, Armed);
      const target = armed?.target;
      if (target != null && world.has(target, Transform)) {
        const tt = world.req(target, Transform);
        const tx = tt.px + (tt.x - tt.px) * alpha;
        const tz = tt.pz + (tt.z - tt.pz) * alpha;
        if (Math.hypot(tx - cx, tz - cz) < def.weapon.range + DIVE_SLACK) dive = { x: tx, y: tt.py + (tt.y - tt.py) * alpha + 0.6, z: tz };
      }
      const shields = world.get(e, Flock)?.shields ?? 0;
      // The lead (drone 0) is the unit's own model; the rest are drawn here.
      for (let i = 1; i < drones && n < MOST; i++) {
        const p = this.place(e, i, time, cx, cy, cz, t.heading, dive);
        const q = this.place(e, i, time + 0.05, cx + vx * 0.05, cy, cz + vz * 0.05, t.heading, dive);
        const dx = q.x - p.x;
        const dy = q.y - p.y;
        const dz = q.z - p.z;
        _e.set(0, Math.atan2(-dz, dx), Math.atan2(dy, Math.hypot(dx, dz)));
        _q.setFromEuler(_e);
        _p.set(p.x, p.y, p.z);
        _m.compose(_p, _q, _s);
        this.bodies.setMatrixAt(n, _m);
        this.wings.setMatrixAt(n, _m);
        _c.set(primary);
        _c2.set(secondary);
        if (i < shields) {
          // A shielded drone flickers between its own colours and the shield's.
          const k = 0.35 + 0.35 * Math.sin(time * 17 + i * 2.3);
          _c.lerp(SHIELD, k);
          _c2.lerp(SHIELD, k);
        }
        this.bodies.setColorAt(n, _c);
        this.wings.setColorAt(n, _c2);
        n++;
      }
    }
    for (const e of this.shown.keys()) if (!seen.has(e) && !world.has(e, Flock)) this.shown.delete(e);
    // Lost drones tumbling down.
    const field = this.game.field;
    for (let k = this.falling.length - 1; k >= 0; k--) {
      const f = this.falling[k];
      f.age += seconds;
      f.vy -= GRAVITY * seconds;
      f.x += f.vx * seconds;
      f.y += f.vy * seconds;
      f.z += f.vz * seconds;
      if (f.age > FALL_LIFE || f.y < field.surfaceAt(f.x, f.z)) {
        this.falling.splice(k, 1);
        continue;
      }
      if (n >= MOST) continue;
      _e.set(f.age * f.spin, f.age * f.spin * 0.7, f.age * f.spin * 0.4);
      _q.setFromEuler(_e);
      _p.set(f.x, f.y, f.z);
      _m.compose(_p, _q, _s);
      this.bodies.setMatrixAt(n, _m);
      this.wings.setMatrixAt(n, _m);
      this.bodies.setColorAt(n, _c.set(0x222226));
      this.wings.setColorAt(n, _c2.set(0x333338));
      n++;
    }
    this.bodies.count = n;
    this.wings.count = n;
    uploadInstances(this.bodies);
    uploadInstances(this.wings);
  }

  /** Where drone `i` of flock `e` is at `time`: on its orbit in the cloud, or partway down its dive onto `dive`. */
  private place(e: number, i: number, time: number, cx: number, cy: number, cz: number, heading: number, dive: { x: number; y: number; z: number } | null): { x: number; y: number; z: number } {
    const u1 = hash(e, i);
    const u2 = hash(e, i + 101);
    const u3 = hash(e, i + 211);
    const u4 = hash(e, i + 307);
    // The whole cloud stretches and folds slowly, each flock on its own beat.
    const stretch = 1 + 0.45 * Math.sin(time * 0.37 + e * 1.7);
    const theta = time * (0.9 + 0.7 * u1) + Math.PI * 2 * u2;
    const phi = time * (0.6 + 0.5 * u3) + Math.PI * 2 * u4;
    const r = SPREAD * (0.45 + 0.55 * u3);
    const f = r * Math.cos(theta) * stretch * 1.25;
    const side = (r * Math.sin(theta) * (0.6 + 0.4 * Math.cos(phi))) / stretch;
    // A wave running through the flock from front to back.
    const up = 0.55 * r * Math.sin(phi) + 0.45 * Math.sin(time * 1.6 - f * 0.9 + e);
    const ch = Math.cos(heading);
    const sh = Math.sin(heading);
    let x = cx + f * ch + side * sh;
    let y = cy + up;
    let z = cz + f * sh - side * ch;
    if (dive) {
      // Down onto the target and back up again, drones taking turns so a ribbon of them is always on the way.
      const p = (time / DIVE_PERIOD + u1 + u4 * 0.3) % 1;
      if (p < DIVE_SHARE) {
        const w = Math.sin((Math.PI * p) / DIVE_SHARE);
        const jx = (u2 - 0.5) * 1.6;
        const jz = (u4 - 0.5) * 1.6;
        x += (dive.x + jx - x) * w;
        y += (dive.y + 0.4 * u3 - y) * w;
        z += (dive.z + jz - z) * w;
      }
    }
    return { x, y, z };
  }

  dispose(): void {
    this.bodies.geometry.dispose();
    this.wings.geometry.dispose();
    (this.bodies.material as THREE.Material).dispose();
    this.falling.length = 0;
  }
}
