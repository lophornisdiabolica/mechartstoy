import * as THREE from 'three';
import { Linked, Transform } from '../game/components';
import { Game } from '../game/game';
import { threadHeight } from '../game/lattice';

/*
 * Lattice's threads of light (see game/lattice.ts): a thin glowing line
 * between each pair of linked units, tied at the height of their pearls
 * (threadHeight), following the units as they're drawn. When a hit ripples
 * along a chain its threads flash bright and fade back over RIPPLE seconds,
 * so a watcher sees which units shared the blow. A snapped thread's flash is
 * drawn by PelletTrails ('linkSnapped'; see pelletTrails.ts).
 */

/** Most threads drawn at once. */
const MOST = 1024;
/** Seconds a ripple's flash takes to fade. */
const RIPPLE = 0.6;
/** Thread radius at rest, and how much thicker a fresh ripple draws it. */
const WIDTH = 0.035;
const FLASH = 2.2;
const COLOR = 0xcfeeff;
/** How dim a thread is at rest, against a fresh ripple's full brightness. */
const REST = 0.45;

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _d = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _c = new THREE.Color();
const _up = new THREE.Vector3(0, 1, 0);

export class Threads {
  readonly root = new THREE.Group();
  private mesh: THREE.InstancedMesh;

  constructor(private readonly game: Game) {
    this.root.name = 'threads';
    const tube = new THREE.CylinderGeometry(1, 1, 1, 4, 1, true);
    tube.translate(0, 0.5, 0);
    this.mesh = new THREE.InstancedMesh(tube, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }), MOST);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.userData.noShadow = true;
    this.root.add(this.mesh);
  }

  /** `alpha`: how far between the last two sim ticks this frame is drawn, as for the units. */
  update(alpha: number): void {
    const world = this.game.world;
    let n = 0;
    for (const e of world.query(Linked, Transform)) {
      const l = world.req(e, Linked);
      for (const o of l.to) {
        if (o < e || n >= MOST) continue;
        const ol = world.get(o, Linked);
        const ot = world.get(o, Transform);
        if (!ol || !ot) continue;
        const t = world.req(e, Transform);
        _a.set(t.px + (t.x - t.px) * alpha, t.py + (t.y - t.py) * alpha + threadHeight(world, e), t.pz + (t.z - t.pz) * alpha);
        _b.set(ot.px + (ot.x - ot.px) * alpha, ot.py + (ot.y - ot.py) * alpha + threadHeight(world, o), ot.pz + (ot.z - ot.pz) * alpha);
        _d.subVectors(_b, _a);
        const len = _d.length();
        if (len < 0.05) continue;
        const since = world.time - Math.max(l.rippled, ol.rippled);
        const k = since >= 0 && since < RIPPLE ? 1 - since / RIPPLE : 0;
        _q.setFromUnitVectors(_up, _d.divideScalar(len));
        const r = WIDTH * (1 + FLASH * k);
        _m.compose(_a, _q, _s.set(r, len, r));
        this.mesh.setMatrixAt(n, _m);
        this.mesh.setColorAt(n, _c.set(COLOR).multiplyScalar(REST + (1 - REST) * k));
        n++;
      }
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
