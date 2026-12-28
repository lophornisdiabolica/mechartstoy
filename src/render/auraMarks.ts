import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { uploadInstances } from './upload';
import { Collider, Inspired, Transform } from '../game/components';
import { Game } from '../game/game';

/** Most led units marked at once. */
const MOST = 400;
/** How fast a mark fades in and out, per second. */
const FADE = 3;
const OPACITY = 0.45;
/** How fast the marks turn, radians per second of battle. */
const TURN = 0.6;
/** Where a mark's height is read: its centre and eight points round its rim. */
const RIM: [number, number][] = [[0, 0], ...[0, 1, 2, 3, 4, 5, 6, 7].map((i): [number, number] => [Math.cos((i * Math.PI) / 4), Math.sin((i * Math.PI) / 4)])];

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();
const _c = new THREE.Color();
const _up = new THREE.Vector3(0, 1, 0);

/**
 * Units an aura leads (see game/auras.ts), marked where it helps: a ring of
 * four short arcs on the ground under each one, in the colour of the aura
 * leading it, turning slowly. It fades in as the unit comes under the aura
 * and out as it leaves, so a watcher sees how far a leader's reach goes and
 * that killing it takes the marks away. The arcs and the slow turn keep it
 * apart from Cipher's still hexagonal jam rings (jamMarks.ts). Like outpost
 * rings, it is laid at the highest ground under it and drawn over the terrain,
 * so it shows on slopes.
 */
export class AuraMarks {
  readonly root = new THREE.Group();
  private readonly rings: THREE.InstancedMesh;
  /** How strongly each marked unit's ring is drawn, 0 to 1, and its colour. */
  private readonly shown = new Map<number, { k: number; color: number }>();

  constructor(private readonly game: Game) {
    this.root.name = 'aura-marks';
    const arcs = [0, 1, 2, 3].map((i) => new THREE.RingGeometry(0.84, 1, 6, 1, (i * Math.PI) / 2 + 0.25, Math.PI / 2 - 0.5));
    const ring = mergeGeometries(arcs)!.rotateX(-Math.PI / 2);
    for (const a of arcs) a.dispose();
    const material = new THREE.MeshBasicMaterial({ transparent: true, opacity: OPACITY, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 });
    this.rings = new THREE.InstancedMesh(ring, material, MOST);
    this.rings.count = 0;
    this.rings.frustumCulled = false;
    this.rings.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.rings.renderOrder = 2;
    this.rings.userData.noShadow = true;
    this.root.add(this.rings);
  }

  update(seconds: number): void {
    const world = this.game.world;
    const want = new Map<number, number>();
    for (const e of world.query(Inspired, Transform)) want.set(e, world.req(e, Inspired).color);
    if (want.size === 0 && this.shown.size === 0) return;
    for (const [e, color] of want) {
      const s = this.shown.get(e);
      if (s) s.color = color;
      else this.shown.set(e, { k: 0, color });
    }
    const field = this.game.field;
    _q.setFromAxisAngle(_up, world.time * TURN);
    let n = 0;
    for (const [e, s] of this.shown) {
      const on = want.has(e);
      s.k = Math.max(0, Math.min(1, s.k + (on ? FADE : -FADE) * seconds));
      if (s.k <= 0 || !world.has(e, Transform)) {
        this.shown.delete(e);
        continue;
      }
      if (n >= MOST) continue;
      const t = world.req(e, Transform);
      const r = (world.get(e, Collider)?.radius ?? 0.5) * 1.25 + 0.25;
      // Laid flat at the highest ground under its rim (as outpost rings are), so it sits above a slope, not in it.
      let y = field.seaLevel;
      for (const [dx, dz] of RIM) y = Math.max(y, field.surfaceAt(t.x + dx * r, t.z + dz * r));
      _p.set(t.x, y + 0.12, t.z);
      _s.set(r, 1, r);
      _m.compose(_p, _q, _s);
      this.rings.setMatrixAt(n, _m);
      // Fading is done by darkening toward black, which the see-through ring shows as fainter.
      this.rings.setColorAt(n, _c.set(s.color).multiplyScalar(s.k));
      n++;
    }
    this.rings.count = n;
    uploadInstances(this.rings);
  }

  dispose(): void {
    this.rings.dispose();
    this.rings.geometry.dispose();
    (this.rings.material as THREE.Material).dispose();
  }
}
