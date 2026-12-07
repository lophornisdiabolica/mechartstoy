import * as THREE from 'three';
import { uploadInstances } from './upload';
import { FROST_CELL, FROZEN, FrostField } from '../game/frost';
import { Game } from '../game/game';

/** Most frosted cells drawn at once. */
const MOST = 8000;
/** How opaque the ice plates are: the shape of the ground still shows through. */
const OPACITY = 0.55;
/** A plate's share of its cell at its biggest: the rest is the thin seam between plates. */
const FILL = 0.93;
/** Frost at which a plate is full size. */
const FULL = 1.5;
/** How fast the drawn frost catches up with the sim's, per second: quickly as it freezes, slowly as it thaws. */
const FREEZE_RATE = 6;
const THAW_RATE = 1.5;
/** How far over the ground (or water) the plates' undersides lie, and how thick they are, so a plate tipped on a slope still shows its edge. */
const LIFT = 0.02;
const THICK = 0.08;
/**
 * The plates' shades, thinnest to thickest frost, and the frost each takes
 * over at: a few flat steps rather than a gradient.
 */
export const FROST_SHADES: [number, THREE.Color][] = [
  [0, new THREE.Color(0xb8d8ea)],
  [1.5, new THREE.Color(0xd2e8f4)],
  [3.5, new THREE.Color(0xeef8ff)],
];
/** Verdant's tangle (see game/verdant.ts): its roots' own colours (see BARK and on), a little brighter as it thickens. */
export const TANGLE_SHADES: [number, THREE.Color][] = [
  [0, new THREE.Color(0xc8c8c8)],
  [1.5, new THREE.Color(0xe4e4e4)],
  [3.5, new THREE.Color(0xffffff)],
];

/** What a ground of plates draws: which field, in which shades, how see-through, and (if not a flat plate) what each cell's piece is. */
export interface PatchLook {
  name: string;
  field: (game: Game) => FrostField;
  shades: [number, THREE.Color][];
  opacity: number;
  /** Each cell's piece, its colours (as vertex colours) times its shade; a flat ice plate without one. */
  piece?: () => THREE.BufferGeometry;
  /** Turn each cell's piece a different way round, so a patch of them doesn't read as a grid. */
  turns?: boolean;
}

/** A flat six-sided slab, flat sides across the rows (along x), points along them (z): one cell wide, as tall as the lattice needs. */
function plate(thick: number): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(FROST_CELL / Math.sqrt(3), FROST_CELL / Math.sqrt(3), thick, 6).translate(0, thick / 2, 0);
}

/** Pieces of geometry, each in one (vertex) colour, merged into one. */
function merged(parts: [THREE.BufferGeometry, number | THREE.Color][]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  for (const [g, shade] of parts) {
    const flat = g.index ? g.toNonIndexed() : g;
    const p = flat.getAttribute('position');
    const n = flat.getAttribute('normal');
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
      if (typeof shade === 'number') col.push(shade, shade, shade);
      else col.push(shade.r, shade.g, shade.b);
    }
    flat.dispose();
    g.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}

/**
 * A tapered root along a curve through `points`: rings of `sides` corners,
 * `r0` thick at the first point narrowing to `r1` at the last, capped at
 * neither end (roots run into the ground or come to a point).
 */
function root(points: [number, number, number][], r0: number, r1: number, sides = 5, steps = 8): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  const frames = curve.computeFrenetFrames(steps, false);
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const c = curve.getPointAt(t);
    const r = r0 + (r1 - r0) * t;
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      const n = frames.normals[i].clone().multiplyScalar(Math.cos(a)).add(frames.binormals[i].clone().multiplyScalar(Math.sin(a)));
      pos.push(c.x + n.x * r, c.y + n.y * r, c.z + n.z * r);
    }
  }
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * sides + j;
      const b = i * sides + ((j + 1) % sides);
      idx.push(a, a + sides, b, b, a + sides, b + sides);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A leaf: a flat diamond, tipped up at `tilt`, at a point, facing `yaw`. */
function leaf(x: number, y: number, z: number, yaw: number, size = 0.22, tilt = 0.5): THREE.BufferGeometry {
  return new THREE.OctahedronGeometry(size, 0).scale(1, 0.18, 0.55).rotateZ(tilt).rotateY(yaw).translate(x, y, z);
}

/** Colours (times the patch's shade): dark root bark, the vines' olive green, bright leaves. */
const BARK = new THREE.Color(0x4a3a26);
const VINE = new THREE.Color(0x5f7a2a);
const LEAF = new THREE.Color(0xa6cc48);

/**
 * Tangle mock-up A, "arches": thick roots heaving up out of the ground in
 * loops and diving back in, criss-crossing, knee high, with a few leaves.
 */
function tangleArches(): THREE.BufferGeometry {
  const parts: [THREE.BufferGeometry, THREE.Color][] = [];
  const arch = (yaw: number, span: number, h: number, r: number, off: number): THREE.BufferGeometry =>
    root(
      [
        [-span, -0.1, off],
        [-span * 0.6, h * 0.8, off + 0.05],
        [0, h, off - 0.05],
        [span * 0.6, h * 0.75, off],
        [span, -0.1, off + 0.05],
      ],
      r,
      r * 0.6,
      5,
      10,
    ).rotateY(yaw);
  parts.push([arch(0.1, 0.8, 0.85, 0.15, 0.1), BARK]);
  parts.push([arch(1.2, 0.75, 1.1, 0.13, -0.15), BARK]);
  parts.push([arch(2.2, 0.65, 0.7, 0.11, 0.2), VINE]);
  parts.push([arch(2.9, 0.5, 0.5, 0.08, -0.3), VINE]);
  parts.push([leaf(0.1, 1.15, -0.1, 0.4, 0.28), LEAF]);
  parts.push([leaf(-0.35, 0.65, 0.25, 2.2), LEAF]);
  parts.push([leaf(0.4, 0.5, 0.3, 4.1, 0.18), LEAF]);
  return merged(parts);
}

/**
 * Tangle mock-up B, "claws": a gnarled knot with tall tendrils rising out
 * of it and curling over at the top like grasping fingers, waist high.
 */
function tangleClaws(): THREE.BufferGeometry {
  const parts: [THREE.BufferGeometry, THREE.Color][] = [];
  parts.push([new THREE.DodecahedronGeometry(0.36, 0).scale(1.3, 0.8, 1.1), BARK]);
  const claw = (yaw: number, h: number, lean: number, r: number): THREE.BufferGeometry =>
    root(
      [
        [0.05, 0, 0],
        [lean * 0.4, h * 0.45, 0.03],
        [lean, h * 0.85, -0.03],
        [lean * 0.7, h, 0],
        [lean * 0.25, h * 0.9, 0.02],
      ],
      r,
      0.012,
      5,
      10,
    ).rotateY(yaw);
  parts.push([claw(0.3, 1.6, 0.4, 0.13), BARK]);
  parts.push([claw(2.4, 1.3, 0.45, 0.11), VINE]);
  parts.push([claw(4.3, 1.1, 0.5, 0.1), BARK]);
  parts.push([claw(5.6, 0.8, 0.35, 0.08), VINE]);
  // Low roots spreading from the knot into the ground.
  for (const yaw of [0.9, 3.0, 5.0]) {
    parts.push([root([[0, 0.1, 0], [0.4, 0.15, 0.05], [0.75, -0.05, 0]], 0.12, 0.06, 5, 5).rotateY(yaw), BARK]);
  }
  parts.push([leaf(0.2, 0.75, 0.15, 0.6), LEAF]);
  parts.push([leaf(-0.25, 0.55, -0.1, 3.4, 0.18), LEAF]);
  return merged(parts);
}

/**
 * Tangle mock-up C, "thicket": a dense mat of roots coiled over each other
 * in a low mound, bristling with thorny shoots, wider than tall.
 */
function tangleThicket(): THREE.BufferGeometry {
  const parts: [THREE.BufferGeometry, THREE.Color][] = [];
  // Coils: roots looping round the middle at a couple of heights.
  for (const [yaw, rad, y, r] of [
    [0, 0.58, 0.14, 0.15],
    [1.9, 0.45, 0.36, 0.13],
    [3.6, 0.3, 0.56, 0.11],
  ]) {
    const pts: [number, number, number][] = [];
    for (let i = 0; i <= 6; i++) {
      const a = (i / 6) * Math.PI * 1.6;
      pts.push([Math.cos(a) * rad, y + 0.08 * Math.sin(a * 2), Math.sin(a) * rad]);
    }
    parts.push([root(pts, r, r * 0.7, 5, 12).rotateY(yaw), BARK]);
  }
  // Thorny shoots standing up out of the mat.
  for (const [x, z, h, lean] of [
    [0.05, 0.05, 1.25, 0.1],
    [0.4, -0.2, 0.95, 0.2],
    [-0.35, 0.25, 1.0, -0.2],
    [-0.15, -0.4, 0.8, -0.1],
    [0.3, 0.4, 0.75, 0.15],
  ]) {
    parts.push([root([[x, 0.05, z], [x + lean * 0.5, h * 0.6, z], [x + lean, h, z + 0.05]], 0.09, 0.012, 4, 4), VINE]);
    parts.push([new THREE.ConeGeometry(0.05, 0.2, 4).rotateZ(-1.1).translate(x + lean * 0.5 + 0.06, h * 0.55, z), BARK]);
  }
  parts.push([leaf(0.1, 0.55, 0.3, 1.0), LEAF]);
  parts.push([leaf(-0.3, 0.45, -0.2, 3.9, 0.18), LEAF]);
  parts.push([leaf(0.35, 0.35, -0.35, 5.3, 0.16), LEAF]);
  return merged(parts);
}

/** The tangle mock-ups to choose between (see tangleArches and on). */
export const TANGLE_PIECES: Record<string, () => THREE.BufferGeometry> = { arches: tangleArches, claws: tangleClaws, thicket: tangleThicket };

export const FROST_LOOK: PatchLook = { name: 'frost-ground', field: (g) => g.ctx.frost, shades: FROST_SHADES, opacity: OPACITY };
export const TANGLE_LOOK: PatchLook = { name: 'tangle-ground', field: (g) => g.ctx.tangle, shades: TANGLE_SHADES, opacity: 1, piece: tangleArches, turns: true };

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _s = new THREE.Vector3();
const _p = new THREE.Vector3();

/**
 * Frosted ground (see game/frost.ts): a pale six-sided slab of ice over
 * each frozen cell, laid on a hexagonal lattice (every other row of cells
 * shifted half a cell across, and each plate stretched a little along the
 * rows to fill the square cells' spacing), so thick frost is a honeycomb of
 * plates with only thin seams between them, over water too. Plates grow
 * as the frost builds, and come in a few flat shades, whiter where it's
 * thick.
 *
 * What's drawn eases toward the sim's frost rather than jumping with it,
 * so an aura's edge, freezing and thawing a little every tick, doesn't
 * flicker. Verdant's tangle is drawn the same way, as tufts of vine (TANGLE_LOOK).
 */
export class FrostGround {
  readonly root = new THREE.Group();
  readonly plates: THREE.InstancedMesh;
  /** The frost as drawn, per cell, easing toward the sim's. */
  private shown: Float32Array | null = null;
  /** Cells drawn with some frost. */
  private live: number[] = [];
  private listed: Uint8Array | null = null;

  constructor(
    private readonly game: Game,
    private readonly look: PatchLook = FROST_LOOK,
  ) {
    this.root.name = look.name;
    const piece = look.piece ? look.piece() : plate(THICK);
    const solid = look.opacity >= 1;
    const material = new THREE.MeshLambertMaterial({
      flatShading: true,
      vertexColors: look.piece !== undefined,
      transparent: !solid,
      opacity: look.opacity,
      depthWrite: solid,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.plates = new THREE.InstancedMesh(piece, material, MOST);
    this.plates.count = 0;
    this.plates.frustumCulled = false;
    this.plates.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.plates.renderOrder = 1;
    this.plates.userData.noShadow = true;
    this.root.add(this.plates);
  }

  update(seconds: number): void {
    const frost = this.look.field(this.game);
    if (frost.count === 0 && this.live.length === 0) return;
    const n = frost.cols * frost.rows;
    if (!this.shown || this.shown.length !== n) {
      this.shown = new Float32Array(n);
      this.listed = new Uint8Array(n);
      this.live = [];
    }
    const shown = this.shown;
    const listed = this.listed!;
    frost.forEach((k) => {
      if (!listed[k]) {
        listed[k] = 1;
        this.live.push(k);
      }
    });
    const field = this.game.field;
    const cols = frost.cols;
    const next: number[] = [];
    let q = 0;
    for (const k of this.live) {
      const want = frost.frost[k];
      const rate = want > shown[k] ? FREEZE_RATE : THAW_RATE;
      shown[k] += (want - shown[k]) * Math.min(1, rate * seconds);
      if (want <= 0 && shown[k] < 0.02) {
        shown[k] = 0;
        listed[k] = 0;
        continue;
      }
      next.push(k);
      const amount = shown[k];
      if (amount < FROZEN * 0.5 || q >= MOST) continue;
      const c = frost.center(k);
      // Every other row a half cell across from the last: a quarter each way, so no plate strays far from its cell.
      const row = (k - (k % cols)) / cols;
      const x = c.x + (row % 2 === 0 ? -0.25 : 0.25) * FROST_CELL;
      const z = c.z;
      const lies = field.surfaceAt(x, z) < field.seaLevel;
      _p.set(x, Math.max(field.surfaceAt(x, z), field.seaLevel) + LIFT, z);
      // Tip each plate to the slope under it (flat on water), so it lies on the ground rather than cutting into it.
      const dx = lies ? 0 : field.surfaceAt(x + 0.5, z) - field.surfaceAt(x - 0.5, z);
      const dz = lies ? 0 : field.surfaceAt(x, z + 0.5) - field.surfaceAt(x, z - 0.5);
      // Each cell turned its own way (from its index, so it stays put frame to frame).
      const yaw = this.look.turns ? ((k * 2654435761) >>> 0) / 4294967296 * Math.PI * 2 : 0;
      _e.set(-Math.atan(dz), yaw, Math.atan(dx), 'YXZ');
      _q.setFromEuler(_e);
      const size = FILL * (0.6 + 0.4 * Math.min(1, amount / FULL));
      // Stretched along the rows by 2/√3 so the rows, a cell apart, meet point to point.
      // A tangle's pieces rise as well as spread as it thickens, and keep their shape however they're turned.
      if (this.look.turns) _s.set(size, size, size);
      else _s.set(size, 1, size * (2 / Math.sqrt(3)));
      _m.compose(_p, _q, _s);
      this.plates.setMatrixAt(q, _m);
      const shades = this.look.shades;
      let shade = shades[0][1];
      for (const [from, colour] of shades) if (amount >= from) shade = colour;
      this.plates.setColorAt(q, shade);
      q++;
    }
    this.live = next;
    this.plates.count = q;
    uploadInstances(this.plates);
  }

  dispose(): void {
    this.plates.dispose();
    this.plates.geometry.dispose();
    (this.plates.material as THREE.Material).dispose();
  }
}
