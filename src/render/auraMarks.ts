import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { uploadInstances } from './upload';
import { Collider, Inspired, Transform, Unit, Wreck } from '../game/components';
import { Game } from '../game/game';

/** Most led units marked at once. */
const MOST = 400;
/** How fast a mark fades in and out, per second. */
const FADE = 3;
const OPACITY = 0.45;
/** How fast the marks turn, radians per second of battle. */
const TURN = 0.6;
/** Most leaders outlined at once. */
const LEADERS = 64;
/** How faint a leader's outline is: a thin line at the edge of its reach, not a pulse. */
const OUTLINE = 0.22;
/** Points round the rim sampled for the highest ground, so the outline stays above slopes. */
const RIM = 12;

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
 * apart from Cipher's still hexagonal jam rings (jamMarks.ts).
 *
 * Each leader also has a faint thin outline on the ground at the edge of its
 * reach, in its colour, laid at the highest ground under the rim so it
 * shows on slopes.
 */
export class AuraMarks {
  readonly root = new THREE.Group();
  private readonly rings: THREE.InstancedMesh;
  private readonly outlines: THREE.InstancedMesh;
  /** How strongly each marked unit's ring is drawn, 0 to 1, and its colour. */
  private readonly shown = new Map<number, { k: number; color: number }>();

  constructor(private readonly game: Game) {
    this.root.name = 'aura-marks';
    const arcs = [0, 1, 2, 3].map((i) => new THREE.RingGeometry(0.84, 1, 6, 1, (i * Math.PI) / 2 + 0.25, Math.PI / 2 - 0.5));
    const ring = mergeGeometries(arcs)!.rotateX(-Math.PI / 2);
    for (const a of arcs) a.dispose();
    const material = new THREE.MeshBasicMaterial({ transparent: true, opacity: OPACITY, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.rings = new THREE.InstancedMesh(ring, material, MOST);
    this.rings.count = 0;
    this.rings.frustumCulled = false;
    this.rings.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.rings.renderOrder = 1;
    this.rings.userData.noShadow = true;
    this.root.add(this.rings);
    const line = new THREE.MeshBasicMaterial({ transparent: true, opacity: OUTLINE, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    this.outlines = new THREE.InstancedMesh(new THREE.RingGeometry(0.985, 1, 96, 1).rotateX(-Math.PI / 2), line, LEADERS);
    this.outlines.count = 0;
    this.outlines.frustumCulled = false;
    this.outlines.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.outlines.renderOrder = 1;
    this.outlines.userData.noShadow = true;
    this.root.add(this.outlines);
  }

  /** The faint outline of each living leader's reach. */
  private outline(): void {
    const world = this.game.world;
    const field = this.game.field;
    let n = 0;
    for (const e of world.query(Unit, Transform)) {
      const aura = world.req(e, Unit).def.aura;
      if (!aura || world.has(e, Wreck) || n >= LEADERS) continue;
      const t = world.req(e, Transform);
      let y = Math.max(field.surfaceAt(t.x, t.z), field.seaLevel);
      for (let i = 0; i < RIM; i++) {
        const a = (i / RIM) * Math.PI * 2;
        const x = t.x + Math.cos(a) * aura.radius;
        const z = t.z + Math.sin(a) * aura.radius;
        y = Math.max(y, field.surfaceAt(x, z));
      }
      _p.set(t.x, y + 0.12, t.z);
      _s.set(aura.radius, 1, aura.radius);
      _m.compose(_p, _q.identity(), _s);
      this.outlines.setMatrixAt(n, _m);
      this.outlines.setColorAt(n, _c.set(aura.color));
      n++;
    }
    if (n === 0 && this.outlines.count === 0) return;
    this.outlines.count = n;
    uploadInstances(this.outlines);
  }

  update(seconds: number): void {
    this.outline();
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
      _p.set(t.x, Math.max(field.surfaceAt(t.x, t.z), field.seaLevel) + 0.09, t.z);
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
    this.outlines.dispose();
    this.outlines.geometry.dispose();
    (this.outlines.material as THREE.Material).dispose();
    this.rings.dispose();
    this.rings.geometry.dispose();
    (this.rings.material as THREE.Material).dispose();
  }
}
