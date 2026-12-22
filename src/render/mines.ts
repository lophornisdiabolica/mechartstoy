import * as THREE from 'three';
import { uploadInstances } from './upload';
import { factionColors } from './models';
import { Game } from '../game/game';

/** Most mines drawn at once. */
const MOST = 4000;

const _m = new THREE.Matrix4();
const _c = new THREE.Color();

/**
 * Minefield's mines (see game/minefield.ts): every watcher sees them, a
 * little dark disc with a cap in its side's colour, whether or not the
 * enemy has found their field. Once an enemy has, a small red flag stands
 * beside each mine of that field. Redrawn only when the mines change.
 */
export class MineLayer {
  readonly root = new THREE.Group();
  private readonly cases: THREE.InstancedMesh;
  private readonly caps: THREE.InstancedMesh;
  private readonly poles: THREE.InstancedMesh;
  private readonly flags: THREE.InstancedMesh;
  private drawnVersion = -1;

  constructor(private readonly game: Game) {
    this.root.name = 'mines';
    const mesh = (g: THREE.BufferGeometry, color: number) => {
      const m = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ color, flatShading: true }), MOST);
      m.count = 0;
      m.frustumCulled = false;
      m.userData.noShadow = true;
      this.root.add(m);
      return m;
    };
    this.cases = mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.08, 8).translate(0, 0.04, 0), 0x3a3a30);
    this.caps = mesh(new THREE.CylinderGeometry(0.08, 0.1, 0.06, 6).translate(0, 0.1, 0), 0xffffff);
    this.poles = mesh(new THREE.BoxGeometry(0.025, 0.5, 0.025).translate(0.28, 0.25, 0), 0xd8d0b8);
    this.flags = mesh(new THREE.BoxGeometry(0.18, 0.12, 0.012).translate(0.38, 0.44, 0), 0xd82a22);
  }

  update(): void {
    const mines = this.game.ctx.mines;
    if (mines.version === this.drawnVersion) return;
    this.drawnVersion = mines.version;
    const field = this.game.field;
    let n = 0;
    let f = 0;
    for (const m of mines.drawn(this.game.ctx)) {
      if (n >= MOST) break;
      const y = field.surfaceAt(m.x, m.z);
      _m.makeTranslation(m.x, y, m.z);
      this.cases.setMatrixAt(n, _m);
      this.caps.setMatrixAt(n, _m);
      this.caps.setColorAt(n, _c.setHex(factionColors(m.faction).primary));
      n++;
      if (m.flagged) {
        this.poles.setMatrixAt(f, _m);
        this.flags.setMatrixAt(f, _m);
        f++;
      }
    }
    this.cases.count = this.caps.count = n;
    this.poles.count = this.flags.count = f;
    for (const mesh of [this.cases, this.caps, this.poles, this.flags]) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      uploadInstances(mesh);
    }
  }

  dispose(): void {
    for (const mesh of [this.cases, this.caps, this.poles, this.flags]) {
      mesh.dispose();
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
  }
}
