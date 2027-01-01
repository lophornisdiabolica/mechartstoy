import * as THREE from 'three';
import { Pylon, Tethered, Transform } from '../game/components';
import { Game } from '../game/game';
import { sag } from '../game/tether';

/** Most cables (and balloon moorings) drawn at once, and the straight pieces each sagging cable is drawn in. */
const MOST = 800;
const PIECES = 6;
const CABLE = 0x23272b;

/**
 * Tether's cables (see game/tether.ts): a dark line between the tops of
 * each pair of linked nodes (Pylon.links), sagging as the riders on it hang
 * (`sag`), and each barrage balloon's mooring cable, straight down to the
 * node it's moored over (Tethered). Rebuilt every frame from the battle, so
 * a fallen pylon's cables are gone the moment it is.
 */
export class Cables {
  readonly root = new THREE.Group();
  private readonly lines: THREE.LineSegments;
  private readonly positions: Float32Array;

  constructor(private readonly game: Game) {
    this.root.name = 'cables';
    this.positions = new Float32Array(MOST * PIECES * 2 * 3);
    const geo = new THREE.BufferGeometry();
    const attr = new THREE.BufferAttribute(this.positions, 3);
    attr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', attr);
    geo.setDrawRange(0, 0);
    this.lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: CABLE }));
    this.lines.frustumCulled = false;
    this.lines.userData.noShadow = true;
    this.root.add(this.lines);
  }

  update(): void {
    const world = this.game.world;
    const p = this.positions;
    let v = 0;
    const put = (x: number, y: number, z: number) => {
      p[v++] = x;
      p[v++] = y;
      p[v++] = z;
    };
    let cables = 0;
    for (const e of world.query(Pylon, Transform)) {
      const a = world.req(e, Transform);
      const ay = a.y + world.req(e, Pylon).top;
      for (const o of world.req(e, Pylon).links) {
        // Each cable is listed at both ends: draw it from the lower-numbered one.
        if (o < e || cables >= MOST) continue;
        const b = world.get(o, Transform);
        const bp = world.get(o, Pylon);
        if (!b || !bp) continue;
        const by = b.y + bp.top;
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        for (let k = 0; k < PIECES; k++) {
          const u0 = k / PIECES;
          const u1 = (k + 1) / PIECES;
          put(a.x + (b.x - a.x) * u0, ay + (by - ay) * u0 - sag(u0, len), a.z + (b.z - a.z) * u0);
          put(a.x + (b.x - a.x) * u1, ay + (by - ay) * u1 - sag(u1, len), a.z + (b.z - a.z) * u1);
        }
        cables++;
      }
    }
    for (const e of world.query(Tethered, Transform)) {
      if (cables >= MOST) break;
      const t = world.req(e, Transform);
      const to = world.get(world.req(e, Tethered).to, Transform);
      if (!to) continue;
      // From under the basket down to the foot of the mast it's moored over.
      put(t.x, t.y - 1.6, t.z);
      put(to.x, to.y + 0.5, to.z);
      cables++;
    }
    this.lines.geometry.setDrawRange(0, v / 3);
    (this.lines.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }

  dispose(): void {
    this.lines.geometry.dispose();
    (this.lines.material as THREE.Material).dispose();
  }
}
