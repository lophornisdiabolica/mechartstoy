import * as THREE from 'three';
import { uploadInstances } from './upload';
import { factionColors } from './models';
import { Game } from '../game/game';

/** Seconds a thrown mine takes to land, and how high it goes for each metre it's thrown. */
const FLIGHT = 0.7;
const LOFT = 0.3;
/** A mine laid nearer its layer than this is dropped, not thrown. */
const DROPPED = 2;

/** Most mines drawn at once. */
const MOST = 4000;

const _m = new THREE.Matrix4();
const _c = new THREE.Color();

/**
 * Minefield's mines (see game/minefield.ts): every watcher sees them, a
 * little dark disc with a cap in its side's colour, whether or not the
 * enemy has found their field. Once an enemy has, a small red flag stands
 * beside each mine of that field. Redrawn only when the mines change, or
 * while a mine-laying track's thrown mines are in the air: those arc out
 * from the track ('mineLaid' events) and the mine shows where it lands only
 * once it's down.
 */
export class MineLayer {
  readonly root = new THREE.Group();
  private readonly cases: THREE.InstancedMesh;
  private readonly caps: THREE.InstancedMesh;
  private readonly poles: THREE.InstancedMesh;
  private readonly flags: THREE.InstancedMesh;
  private drawnVersion = -1;
  private readonly flying: THREE.InstancedMesh;
  private readonly flights: { fx: number; fz: number; x: number; z: number; born: number; faction: number }[] = [];
  private time = 0;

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
    this.flying = mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.08, 8), 0xffffff);
    game.events.on('mineLaid', (e) => {
      if (Math.hypot(e.x - e.fx, e.z - e.fz) > DROPPED) this.flights.push({ fx: e.fx, fz: e.fz, x: e.x, z: e.z, born: this.time, faction: e.faction });
    });
  }

  /** `dt`: sim seconds since the last frame. */
  update(dt: number): void {
    this.time += dt;
    const mines = this.game.ctx.mines;
    const field = this.game.field;
    // Thrown mines still in the air.
    while (this.flights.length && this.time - this.flights[0].born >= FLIGHT) this.flights.shift();
    let k = 0;
    for (const fl of this.flights) {
      if (k >= MOST) break;
      const s = (this.time - fl.born) / FLIGHT;
      const x = fl.fx + (fl.x - fl.fx) * s;
      const z = fl.fz + (fl.z - fl.fz) * s;
      const lift = 4 * s * (1 - s) * LOFT * Math.hypot(fl.x - fl.fx, fl.z - fl.fz);
      _m.makeRotationZ(s * 6).setPosition(x, field.surfaceAt(x, z) + 0.6 + lift, z);
      this.flying.setMatrixAt(k, _m);
      this.flying.setColorAt(k, _c.setHex(factionColors(fl.faction).primary));
      k++;
    }
    const wasFlying = this.flying.count > 0;
    this.flying.count = k;
    if (k > 0 || wasFlying) {
      this.flying.instanceMatrix.needsUpdate = true;
      if (this.flying.instanceColor) this.flying.instanceColor.needsUpdate = true;
      uploadInstances(this.flying);
    }
    if (mines.version === this.drawnVersion && k === 0 && !wasFlying) return;
    this.drawnVersion = mines.version;
    const inAir = (x: number, z: number) => this.flights.some((fl) => Math.abs(fl.x - x) < 0.01 && Math.abs(fl.z - z) < 0.01);
    let n = 0;
    let f = 0;
    for (const m of mines.drawn(this.game.ctx)) {
      if (n >= MOST) break;
      if (k > 0 && inAir(m.x, m.z)) continue;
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
    for (const mesh of [this.cases, this.caps, this.poles, this.flags, this.flying]) {
      mesh.dispose();
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    }
  }
}
