import * as THREE from 'three';
import { uploadInstances } from './upload';
import { FROST_CELL, FROZEN, FrostField } from '../game/frost';
import { WET_RULES } from '../game/tempest';
import { Game } from '../game/game';

/** Most frosted cells drawn at once. */
const MOST = 8000;
/** Most arches between tangled cells drawn at once. */
const MOST_LINKS = 8000;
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
  /** Small pieces on a lattice of their own over the map, several to a cell, each drawn and tipped on its own (see droplet). */
  fine?: boolean;
  /** A small arch drawn between neighbouring cells that are both fully grown over, one cell long along x. */
  link?: () => THREE.BufferGeometry;
  /** Ice spikes standing up out of hard ice (FrostField.hard, see game/reactions.ts). */
  spikes?: boolean;
  /** Tangle on wet ground (watered vines, see game/reactions.ts) gets a look of its own: see WATERED_LOOKS. */
  watered?: boolean;
}

/**
 * MOCK-UP (for picking a look): what watered vines add on top of a bramble,
 * chosen with `?wetvines=blossom|lush|dew|shoots` in the page's link, and
 * how much bigger a watered clump is with `&wetscale=1.25`.
 */
type WateredLook = 'blossom' | 'lush' | 'dew' | 'shoots';
const PARAMS = typeof location === 'undefined' ? new URLSearchParams() : new URLSearchParams(location.search);
const WATERED_LOOK = (PARAMS.get('wetvines') ?? '') as WateredLook | '';
const WATERED_SCALE = Number(PARAMS.get('wetscale') ?? 1) || 1;

const PETAL = new THREE.Color(0xf4c2d8);
const PISTIL = new THREE.Color(0xf6d64a);
const DEW = new THREE.Color(0xa8e2ff);
const SHOOT = new THREE.Color(0x9ccc3a);

/** A small flower: five flat petals round a yellow middle, facing up, at a point. */
function flower(x: number, y: number, z: number, size: number, yaw: number): [THREE.BufferGeometry, THREE.Color][] {
  const parts: [THREE.BufferGeometry, THREE.Color][] = [];
  for (let i = 0; i < 5; i++) {
    const a = yaw + (i / 5) * Math.PI * 2;
    parts.push([new THREE.OctahedronGeometry(size, 0).scale(1, 0.25, 0.55).translate(size * 0.9, 0, 0).rotateZ(0.25).rotateY(a).translate(x, y, z), PETAL]);
  }
  parts.push([new THREE.OctahedronGeometry(size * 0.45, 0).translate(x, y + size * 0.12, z), PISTIL]);
  return parts;
}

/** What each watered look adds to a bramble (see bramble's thorn spots). */
function wateredPiece(look: WateredLook): THREE.BufferGeometry {
  const parts: [THREE.BufferGeometry, THREE.Color][] = [];
  if (look === 'blossom') {
    parts.push(...flower(0.02, 0.98, 0.02, 0.13, 0.3), ...flower(0.5, 0.62, 0.36, 0.11, 1.4), ...flower(-0.5, 0.58, -0.3, 0.11, 2.6));
  } else if (look === 'lush') {
    for (const [x, y, z, yaw] of [
      [0.3, 0.45, 0.1, 0.2],
      [-0.25, 0.4, 0.3, 2.1],
      [0.05, 0.55, -0.4, 4.0],
      [-0.45, 0.35, -0.05, 3.1],
      [0.45, 0.35, -0.3, 5.2],
    ]) parts.push([leaf(x, y, z, yaw, 0.32, 0.35), LEAF]);
  } else if (look === 'dew') {
    for (const [x, y, z, r] of [
      [0.05, 0.75, 0.05, 0.08],
      [0.5, 0.5, 0.35, 0.07],
      [-0.48, 0.45, -0.3, 0.07],
      [0.2, 0.35, -0.25, 0.06],
      [-0.25, 0.3, 0.3, 0.065],
      [0.6, 0.2, -0.1, 0.06],
      [-0.1, 0.55, -0.1, 0.055],
    ]) parts.push([new THREE.IcosahedronGeometry(r, 0).translate(x, y, z), DEW]);
  } else {
    for (const [x, z, h, lean, yaw] of [
      [0.15, -0.1, 1.6, 0.12, 0.4],
      [-0.3, 0.25, 1.3, 0.2, 2.5],
      [0.35, 0.3, 1.1, 0.25, 4.4],
    ]) {
      const tx = Math.sin(lean) * h;
      parts.push([beam([[x, 0.1, z], [x + tx * 0.4, h * 0.5, z], [x + tx, h, z]], 0.06, 0.025).rotateY(yaw), SHOOT]);
      parts.push([leaf(x + tx * 0.6, h * 0.65, z, yaw + 0.5, 0.16, 0.6).rotateY(yaw), LEAF]);
    }
  }
  return merged(parts);
}

/** Ice spikes' colour, and the most drawn at once (two or three a hard ice cell, see FrostGround.spike). */
const SPIKE_COLOUR = new THREE.Color(0xf2fbff);
const MOST_SPIKES = 6000;
/** How much thicker a hard ice plate is than a frost one. */
const HARD_THICK = 1.8;

/** A number from 0 to 1 that looks random, from a cell and a salt (every bit of both stirred in, so neighbouring salts land far apart). */
function mix(k: number, salt: number): number {
  let h = Math.imul(k ^ Math.imul(salt, 0x9e3779b1), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** A snub six-sided pyramid of ice: wide at its foot, cut off short of a point. */
function spike(): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(0.04, 0.16, 0.5, 6).translate(0, 0.23, 0);
}

/** A flat six-sided slab, flat sides across the rows (along x), points along them (z): one cell wide, as tall as the lattice needs. */
function plate(thick: number): THREE.BufferGeometry {
  return new THREE.CylinderGeometry(FROST_CELL / Math.sqrt(3), FROST_CELL / Math.sqrt(3), thick, 6).translate(0, thick / 2, 0);
}

/**
 * Wet ground's hexes lie on one lattice over the whole map, not cell by
 * cell, so neighbours are the same distance apart everywhere: columns HEX_A
 * apart along x, every other column half a row along z, rows HEX_B apart,
 * which makes all six neighbours HEX_B away. That's four hexes to a frost
 * cell on average, smaller than ice's plates and on the opposite lattice
 * (points along x), so the two read apart. Each is drawn on its own,
 * tipped to the ground under it, with an even gap (HEX_GAP of the spacing)
 * all round.
 */
const HEX_A = (FROST_CELL / 2) * Math.sqrt(Math.sqrt(3) / 2);
const HEX_B = (2 * HEX_A) / Math.sqrt(3);
const HEX_GAP = 0.14;
/** At most this many hexes in one cell (four on average). */
const HEXES_PER_CELL = 6;

/** One of wet ground's small six-sided puddles, points along x, its flat sides HEX_GAP short of its neighbours'. */
function droplet(): THREE.BufferGeometry {
  const r = ((HEX_B * (1 - HEX_GAP)) / 2) * (2 / Math.sqrt(3));
  return merged([[new THREE.CylinderGeometry(r, r, THICK * 0.6, 6).rotateY(Math.PI / 6).translate(0, THICK * 0.3, 0), 1]]);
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
 * A straight-jointed root: a beam of `sides` flat faces through `points`,
 * bending only at them, `r0` thick at the first point to `r1` at the last.
 * Angular rather than smooth, to sit with the rest of the low-poly world.
 */
function beam(points: [number, number, number][], r0: number, r1: number, sides = 4): THREE.BufferGeometry {
  const pts = points.map(([x, y, z]) => new THREE.Vector3(x, y, z));
  const pos: number[] = [];
  const idx: number[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  for (let i = 0; i < pts.length; i++) {
    const t = new THREE.Vector3().subVectors(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)]).normalize();
    const ref = Math.abs(t.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : up;
    const n = new THREE.Vector3().crossVectors(t, ref).normalize();
    const b = new THREE.Vector3().crossVectors(t, n).normalize();
    const r = r0 + ((r1 - r0) * i) / (pts.length - 1);
    for (let j = 0; j < sides; j++) {
      const a = ((j + 0.5) / sides) * Math.PI * 2;
      pos.push(pts[i].x + (n.x * Math.cos(a) + b.x * Math.sin(a)) * r, pts[i].y + (n.y * Math.cos(a) + b.y * Math.sin(a)) * r, pts[i].z + (n.z * Math.cos(a) + b.z * Math.sin(a)) * r);
    }
  }
  for (let i = 0; i < pts.length - 1; i++) {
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

/** A thorn: a four-sided spike, `r` across at its foot, `h` tall, leaning `lean` (radians) toward `yaw`. */
function thorn(x: number, z: number, r: number, h: number, lean = 0, yaw = 0, y = 0): THREE.BufferGeometry {
  return new THREE.ConeGeometry(r, h, 4).translate(0, h / 2, 0).rotateZ(-lean).rotateY(yaw).translate(x, y, z);
}

/** A leaf: a flat diamond, tipped up at `tilt`, at a point, facing `yaw`. */
function leaf(x: number, y: number, z: number, yaw: number, size = 0.22, tilt = 0.5): THREE.BufferGeometry {
  return new THREE.OctahedronGeometry(size, 0).scale(1, 0.18, 0.55).rotateZ(tilt).rotateY(yaw).translate(x, y, z);
}

/** Colours (times the patch's shade): dark root bark, the vines' olive green, bright leaves. */
const BARK = new THREE.Color(0x4a3a26);
const VINE = new THREE.Color(0x5f7a2a);
const LEAF = new THREE.Color(0xa6cc48);

/** Green for the thorns: brighter than the vines, so they read as the live, grabbing part. */
const THORN = new THREE.Color(0x8fbc36);

/**
 * A cell of tangle, "bramble": straight roots crossed over each other in a
 * criss-cross stack, bending only at sharp joints to sit with the low-poly
 * world, with clumps of thick green thorns sticking up between them.
 */
function bramble(): THREE.BufferGeometry {
  const parts: [THREE.BufferGeometry, THREE.Color][] = [];
  for (const [a, y, off, r] of [
    [0, 0.1, 0.22, 0.14],
    [0, 0.1, -0.24, 0.13],
    [1.57, 0.3, 0.2, 0.13],
    [0.8, 0.5, 0, 0.12],
  ]) {
    parts.push([beam([[-0.7, y - 0.15, off], [-0.25, y, off], [0.3, y + 0.03, off], [0.7, y - 0.15, off]], r, r * 0.8).rotateY(a), BARK]);
  }
  for (const [x, z, yaw] of [
    [0, 0, 0],
    [0.45, 0.4, 1.2],
    [-0.45, -0.35, 3.8],
  ]) {
    parts.push([thorn(x, z, 0.16, 0.85, 0.12, yaw, 0.2), THORN]);
    parts.push([thorn(x + 0.12, z - 0.05, 0.12, 0.5, 0.5, yaw + 0.5, 0.2), VINE]);
    parts.push([thorn(x - 0.1, z + 0.08, 0.11, 0.45, 0.5, yaw + 3.4, 0.2), THORN]);
  }
  parts.push([leaf(0.2, 0.6, -0.2, 0.7), LEAF]);
  return merged(parts);
}

/**
 * A link: a small root arch drawn between neighbouring tangled cells, a
 * half hexagon with a thorn on top, one cell long along x (from x -0.5 to
 * 0.5), its feet sunk a little in the ground, stretched to fit its gap.
 */
function brambleLink(): THREE.BufferGeometry {
  return merged([
    [beam([[-0.5, -0.1, 0], [-0.4, 0.45, 0], [-0.15, 0.7, 0], [0.15, 0.7, 0], [0.4, 0.45, 0], [0.5, -0.1, 0]], 0.1, 0.1), BARK],
    [thorn(0, 0, 0.08, 0.3, 0, 0, 0.7), THORN],
  ]);
}

export const FROST_LOOK: PatchLook = { name: 'frost-ground', field: (g) => g.ctx.frost, shades: FROST_SHADES, opacity: OPACITY, spikes: true };
/** Tempest's wet ground (see game/tempest.ts): dark, glassy puddles, deeper blue as they fill. */
export const WET_LOOK: PatchLook = {
  name: 'wet-ground',
  field: (g) => g.ctx.wet,
  shades: [
    [0, new THREE.Color(0x4a5a66)],
    [2, new THREE.Color(0x3a5470)],
    [5, new THREE.Color(0x2a4a6e)],
  ],
  opacity: 0.45,
  piece: droplet,
  fine: true,
};
export const TANGLE_LOOK: PatchLook = { name: 'tangle-ground', field: (g) => g.ctx.tangle, shades: TANGLE_SHADES, opacity: 1, piece: bramble, link: brambleLink, turns: true, watered: true };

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
 * flicker. Hard ice (frost that froze wet ground) is a thicker plate
 * with two or three snub six-sided ice spikes standing up out of it, leaning
 * different ways. Verdant's tangle is drawn the same way, as brambles of root
 * with arches between them (TANGLE_LOOK), and without the plates.
 */
export class FrostGround {
  readonly root = new THREE.Group();
  private readonly plates: THREE.InstancedMesh;
  /** The arches between neighbouring cells, for a look that has them. */
  private readonly links: THREE.InstancedMesh | null = null;
  /** Ice spikes on hard ice, for a look that has them. */
  private readonly spikes: THREE.InstancedMesh | null = null;
  /** What watered vines add (mock-up, see WATERED_LOOK), and which cells are watered this frame. */
  private readonly extras: THREE.InstancedMesh | null = null;
  private wet: Uint8Array | null = null;
  /** Where each fully grown cell's piece stands this frame (x, y, z), for the links; NaN where none does. */
  private at: Float32Array | null = null;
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
    this.plates = new THREE.InstancedMesh(piece, material, look.fine ? MOST * HEXES_PER_CELL : MOST);
    this.plates.count = 0;
    this.plates.frustumCulled = false;
    this.plates.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.plates.renderOrder = 1;
    this.plates.userData.noShadow = true;
    this.root.add(this.plates);
    if (look.link) {
      this.links = new THREE.InstancedMesh(look.link(), material, MOST_LINKS);
      this.links.count = 0;
      this.links.frustumCulled = false;
      this.links.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.links.renderOrder = 1;
      this.links.userData.noShadow = true;
      this.root.add(this.links);
    }
    if (look.watered && WATERED_LOOK) {
      this.extras = new THREE.InstancedMesh(wateredPiece(WATERED_LOOK), material, MOST);
      this.extras.count = 0;
      this.extras.frustumCulled = false;
      this.extras.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.extras.renderOrder = 1;
      this.extras.userData.noShadow = true;
      this.root.add(this.extras);
    }
    if (look.spikes) {
      const ice = new THREE.MeshLambertMaterial({ flatShading: true, color: SPIKE_COLOUR });
      this.spikes = new THREE.InstancedMesh(spike(), ice, MOST_SPIKES);
      this.spikes.count = 0;
      this.spikes.frustumCulled = false;
      this.spikes.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.spikes.userData.noShadow = true;
      this.root.add(this.spikes);
    }
  }

  update(seconds: number): void {
    const frost = this.look.field(this.game);
    if (frost.count === 0 && this.live.length === 0) return;
    const n = frost.cols * frost.rows;
    if (!this.shown || this.shown.length !== n) {
      this.shown = new Float32Array(n);
      this.listed = new Uint8Array(n);
      this.at = new Float32Array(n * 3).fill(NaN);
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
    const cols = frost.cols;
    const next: number[] = [];
    const at = this.at!;
    const most = this.plates.instanceMatrix.count;
    let q = 0;
    let spikes = 0;
    let extras = 0;
    if (this.look.watered && (!this.wet || this.wet.length !== n)) this.wet = new Uint8Array(n);
    for (const k of this.live) {
      at[k * 3] = NaN;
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
      if (amount < FROZEN * 0.5 || q >= most) continue;
      const c = frost.center(k);
      const size = FILL * (0.6 + 0.4 * Math.min(1, amount / FULL));
      const shades = this.look.shades;
      let shade = shades[0][1];
      for (const [from, colour] of shades) if (amount >= from) shade = colour;
      if (this.look.fine) {
        // The lattice's hexes whose middles fall in this cell, each shrunk round its own middle as the cell fills.
        const x0 = c.x - FROST_CELL / 2;
        const z0 = c.z - FROST_CELL / 2;
        for (let i = Math.ceil(x0 / HEX_A); i * HEX_A < x0 + FROST_CELL; i++) {
          const off = ((i % 2) + 2) % 2 === 1 ? 0.5 : 0;
          for (let j = Math.ceil(z0 / HEX_B - off); (j + off) * HEX_B < z0 + FROST_CELL && q < most; j++) {
            this.put(q++, i * HEX_A, (j + off) * HEX_B, 0, _s.set(size / FILL, 1, size / FILL), shade);
          }
        }
        continue;
      }
      // Every other row a half cell across from the last: a quarter each way, so no plate strays far from its cell.
      const row = (k - (k % cols)) / cols;
      const x = c.x + (row % 2 === 0 ? -0.25 : 0.25) * FROST_CELL;
      const z = c.z;
      // Each cell turned its own way (from its index, so it stays put frame to frame).
      const yaw = this.look.turns ? ((k * 2654435761) >>> 0) / 4294967296 * Math.PI * 2 : 0;
      // Stretched along the rows by 2/√3 so the rows, a cell apart, meet point to point.
      // A tangle's pieces rise as well as spread as it thickens, and keep their shape however they're turned.
      const hard = this.spikes !== null && frost.hard[k] === 1 && amount >= FROZEN;
      const watered = this.wet !== null && this.game.ctx.wet.at(c.x, c.z) >= WET_RULES.holds;
      if (this.wet) this.wet[k] = watered ? 1 : 0;
      if (this.look.turns) _s.set(size, size, size).multiplyScalar(watered ? WATERED_SCALE : 1);
      else _s.set(size, hard ? HARD_THICK : 1, size * (2 / Math.sqrt(3)));
      this.put(q, x, z, yaw, _s, shade);
      q++;
      if (hard) spikes = this.spike(k, x, z, size, Math.min(1, amount / FULL), spikes);
      if (watered && this.extras && extras < MOST) {
        this.extras.setMatrixAt(extras, _m);
        this.extras.setColorAt(extras++, shade);
      }
      if (amount >= FROZEN) {
        at[k * 3] = _p.x;
        at[k * 3 + 1] = _p.y;
        at[k * 3 + 2] = _p.z;
      }
    }
    this.live = next;
    this.plates.count = q;
    uploadInstances(this.plates);
    if (this.spikes) {
      this.spikes.count = spikes;
      uploadInstances(this.spikes);
    }
    if (this.extras) {
      this.extras.count = extras;
      uploadInstances(this.extras);
    }
    if (this.links) this.link(next, cols);
  }

  /** Set piece `q` at a point on the ground (or the water), tipped to the slope under it, turned by `yaw`, scaled and shaded; `_p` is left at where it stands. */
  private put(q: number, x: number, z: number, yaw: number, scale: THREE.Vector3, shade: THREE.Color): void {
    const field = this.game.field;
    const lies = field.surfaceAt(x, z) < field.seaLevel;
    _p.set(x, Math.max(field.surfaceAt(x, z), field.seaLevel) + LIFT, z);
    // Tip it to the slope under it (flat on water), so it lies on the ground rather than cutting into it.
    const dx = lies ? 0 : field.surfaceAt(x + 0.5, z) - field.surfaceAt(x - 0.5, z);
    const dz = lies ? 0 : field.surfaceAt(x, z + 0.5) - field.surfaceAt(x, z - 0.5);
    _e.set(-Math.atan(dz), yaw, Math.atan(dx), 'YXZ');
    _q.setFromEuler(_e);
    _m.compose(_p, _q, scale);
    this.plates.setMatrixAt(q, _m);
    this.plates.setColorAt(q, shade);
  }

  /**
   * A hard ice plate's spikes, from `q` on: two or three, scattered over
   * the plate (round its middle `px, pz`, kept apart and well inside its
   * edge), each leaning its own way and the later ones shorter, all picked
   * from the cell's index so they stay put frame to frame, growing with
   * the ice. `size` is the plate's (see FILL). Returns the next free one.
   */
  private spike(k: number, px: number, pz: number, size: number, grown: number, q: number): number {
    const field = this.game.field;
    // The plate's inner radius (middle to a flat side), less a spike's foot.
    const room = Math.max(0, (FROST_CELL / 2) * size - 0.16 * grown);
    const h = (n: number, i: number) => mix(k, n * 8 + i + 1);
    const count = h(0, 7) < 0.5 ? 2 : 3;
    const placed: number[] = [];
    for (let n = 0; n < count && q < MOST_SPIKES; n++) {
      // A spot anywhere on the plate, tried a few times for one clear of the others.
      let x = px;
      let z = pz;
      for (let t = 0; t < 6; t++) {
        const a = h(n, t) * Math.PI * 2;
        const out = room * Math.sqrt(h(n + 3, t));
        x = px + Math.cos(a) * out;
        z = pz + Math.sin(a) * out;
        let clear = true;
        for (let m = 0; m < placed.length; m += 2) if (Math.hypot(placed[m] - x, placed[m + 1] - z) < 0.32) clear = false;
        if (clear) break;
      }
      placed.push(x, z);
      _p.set(x, Math.max(field.surfaceAt(x, z), field.seaLevel) + LIFT + THICK * HARD_THICK * 0.8, z);
      // Each leans 0.2 to 0.5 radians, toward a direction of its own.
      _e.set(0.2 + h(n, 6) * 0.3, h(n + 6, 6) * Math.PI * 2, 0, 'YXZ');
      _q.setFromEuler(_e);
      const tall = n === 0 ? 1 + h(n, 5) * 0.25 : 0.65 + h(n, 5) * 0.2;
      _s.set(grown, grown * tall, grown);
      _m.compose(_p, _q, _s);
      this.spikes!.setMatrixAt(q++, _m);
    }
    return q;
  }

  /**
   * Arches between neighbouring fully grown cells: to the next cell along
   * the row and the two touching it in the next row, about a third of those
   * pairs (picked from the cells' indices, so the same ones every frame),
   * so a patch reads as one knotted mass rather than separate clumps.
   */
  private link(live: number[], cols: number): void {
    const links = this.links!;
    const at = this.at!;
    let q = 0;
    for (const k of live) {
      if (Number.isNaN(at[k * 3])) continue;
      const i = k % cols;
      const row = (k - i) / cols;
      // The next row is shifted half a cell: the cells touching this one in it are i and i - 1 (even rows) or i and i + 1 (odd).
      const side = row % 2 === 0 ? -1 : 1;
      for (const [nb, di] of [
        [k + 1, 1],
        [k + cols, 0],
        [k + cols + side, side],
      ]) {
        if (q >= MOST_LINKS) break;
        if (i + di < 0 || i + di >= cols || nb * 3 >= at.length || Number.isNaN(at[nb * 3])) continue;
        // Lush watered vines link every watered pair; otherwise about a third.
        const lush = WATERED_LOOK === 'lush' && this.wet !== null && this.wet[k] === 1 && this.wet[nb] === 1;
        if (!lush && ((k * 7 + nb) * 2654435761) >>> 0 > 0x60000000) continue;
        const ax = at[k * 3], ay = at[k * 3 + 1], az = at[k * 3 + 2];
        const bx = at[nb * 3], by = at[nb * 3 + 1], bz = at[nb * 3 + 2];
        const run = Math.hypot(bx - ax, bz - az);
        _p.set((ax + bx) / 2, (ay + by) / 2, (az + bz) / 2);
        _e.set(0, -Math.atan2(bz - az, bx - ax), Math.atan2(by - ay, run), 'YXZ');
        _q.setFromEuler(_e);
        _s.set(Math.hypot(run, by - ay), 1, 1);
        _m.compose(_p, _q, _s);
        links.setMatrixAt(q, _m);
        links.setColorAt(q, this.look.shades[this.look.shades.length - 1][1]);
        q++;
      }
    }
    links.count = q;
    uploadInstances(links);
  }

  dispose(): void {
    if (this.extras) {
      this.extras.dispose();
      this.extras.geometry.dispose();
    }
    if (this.spikes) {
      this.spikes.dispose();
      this.spikes.geometry.dispose();
      (this.spikes.material as THREE.Material).dispose();
    }
    if (this.links) {
      this.links.dispose();
      this.links.geometry.dispose();
    }
    this.plates.dispose();
    this.plates.geometry.dispose();
    (this.plates.material as THREE.Material).dispose();
  }
}
