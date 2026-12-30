import * as THREE from 'three';
import { atopOffset, deckAt, fitting, hardpointAt, podOffset, rolled, walkerStyle, isScrapHull, lookOf, parseDesignKey, seat, spacerFor } from '../../game/garage';
import { PART_SHAPES } from '../../game/partShapes';
import type { UnitDef } from '../../game/units';
import { GARAGE_TURRETS, SHOULDER_TURRET, liftMode, MountClass, partSlot, unitHull, weaponPart, WeaponPart } from '../../game/parts';
import { mountOf } from '../../game/mounts';
import { box, createModel, factionColors, getRig, ModelRig, mounted, registerModelFamily, setRig } from '../models';
import { hull, mainGun, sideGun, system } from './kits';
import { kitKey } from '../../game/kits';

/*
 * Garage designs (game/garage.ts), drawn from their model key
 * `gd:<hull>:<part>/<part>:<systems>`: the hull and systems as Patchwork's
 * kits draw them (kits.ts), and each weapon as it looks on its own unit,
 * painted in the design's colours (the model is built for the design's
 * side). A vehicle's turret is lifted off its unit's model whole, barrels,
 * muzzle markers and all, and set on the hardpoint. A mech's main gun
 * comes off without the torso it sits on: its barrels, or the pieces round
 * its muzzles, go on a plain garage turret (parts.ts, LookMode). The
 * mounts in game/garage.ts match: the source mount's pivot and muzzles
 * for a whole turret, the garage turret's pivot for barrels, and the
 * muzzles this file placed (measured into partShapes.ts) for fixed guns.
 *
 * A weapon fixed to its unit's body (no turret of its own to lift; the
 * parts table, partShapes.ts, has null for it) is drawn as the scrap gun
 * nearest its kind instead.
 */

const isInside = (o: THREE.Object3D, root: THREE.Object3D): boolean => {
  for (let p = o.parent; p; p = p.parent) if (p === root) return true;
  return false;
};

/**
 * A weapon part's turret, lifted off a fresh model of its unit built for
 * `faction`, with any other weapon that rode on it taken off (a walker's
 * shoulder guns ride its torso). Null if the weapon has no turret of its
 * own to lift.
 */
export function liftTurret(part: WeaponPart, faction: number): { turret: THREE.Object3D; barrels: THREE.Object3D[] } | null {
  const slot = partSlot(part);
  return slot ? liftUnitTurret(slot.unit, slot.mount, faction) : null;
}

/** A unit's main turret (`mount` null) or its nth mount's, lifted off a fresh model of it (see liftTurret). */
export function liftUnitTurret(unit: UnitDef, mount: number | null, faction: number): { turret: THREE.Object3D; barrels: THREE.Object3D[]; strike?: ModelRig['strike'] } | null {
  const key = mount === null ? unit.model : unit.mounts?.[mount]?.mount;
  const m = key ? mountOf(key) : undefined;
  if (!m || m.hull) return null;
  const src = createModel(unit.model, faction);
  const rig = getRig(src);
  const own = mount === null ? { turret: rig?.turret, barrels: rig?.barrels } : rig?.mounts?.[mount];
  const turret = own?.turret;
  if (!turret || turret === src) return null;
  for (const other of rig?.mounts ?? []) if (other.turret && other.turret !== turret && isInside(other.turret, turret)) other.turret.removeFromParent();
  turret.removeFromParent();
  turret.position.set(0, 0, 0);
  turret.rotation.set(0, 0, 0);
  // A melee arm's swing moves pieces inside the turret, so it comes along with it.
  return { turret, barrels: own?.barrels ?? [], ...(mount === null && rig?.strike ? { strike: rig.strike } : {}) };
}

/** The muzzle markers inside a lifted turret, in order. */
function muzzlesIn(o: THREE.Object3D): THREE.Object3D[] {
  const out: THREE.Object3D[] = [];
  o.traverse((c) => {
    if (c.name === 'muzzle') out.push(c);
  });
  return out;
}

const GUNMETAL = 0x3a3c40;

/** A weapon drawn for the garage: its turret (pivot at its origin), the barrels that pitch, and its muzzle markers in mount order. */
export interface LiftedWeapon {
  turret: THREE.Object3D;
  barrels: THREE.Object3D[];
  muzzles: THREE.Object3D[];
  /** A melee arm's swing (ModelRig.strike). */
  strike?: ModelRig['strike'];
}

/** A plain garage turret for a mech's gun (parts.ts, GARAGE_TURRETS), painted like the design. */
function garageTurret(part: WeaponPart, faction: number): { turret: THREE.Group; size: (typeof GARAGE_TURRETS)[MountClass] } {
  const size = GARAGE_TURRETS[part.class];
  const c = factionColors(faction);
  const turret = new THREE.Group();
  turret.add(box(size.length, size.height, size.width, c.primary, 0, size.height / 2, 0));
  turret.add(box(size.length * 0.45, size.height * 0.25, size.width * 0.7, c.secondary, -size.length * 0.2, size.height * 1.1, 0));
  return { turret, size };
}

/** A cross bar through the box `b` at height `y`, depth `x`, holding guns spread sideways together. */
function crossBar(b: THREE.Box3, x: number, y: number, thick: number): THREE.Mesh {
  // Reaching a little past the outermost guns (not flush with their sides, which would flicker).
  const w = b.max.z - b.min.z + 0.062;
  return box(thick, thick, w, GUNMETAL, x, y + 0.0041, (b.max.z + b.min.z) / 2);
}

/**
 * A mech's main gun with its barrels on a garage turret: the barrels come
 * off the torso and pitch round the garage turret's pivot, the same
 * distance from it as they were from the torso's.
 */
function barrelsOnTurret(part: WeaponPart, faction: number, src: THREE.Object3D, srcBarrels: THREE.Object3D[], srcPivot: readonly number[]): LiftedWeapon {
  const { turret, size } = garageTurret(part, faction);
  src.updateMatrixWorld(true);
  const barrels = srcBarrels.map((b) => {
    const at = b.getWorldPosition(new THREE.Vector3());
    b.removeFromParent();
    b.position.set(size.pivot[0] + at.x - srcPivot[0], size.pivot[1] + at.y - srcPivot[1], size.pivot[2] + at.z - srcPivot[2]);
    b.rotation.set(0, 0, 0);
    turret.add(b);
    return b;
  });
  // A trunnion through the barrels, so guns spread apart (twin arms) stay joined to each other and the turret.
  const own = new THREE.Box3().setFromObject(barrels[0]);
  own.translate(new THREE.Vector3(-barrels[0].position.x, -barrels[0].position.y, -barrels[0].position.z));
  own.min.z = Math.min(own.min.z, -size.width * 0.3);
  own.max.z = Math.max(own.max.z, size.width * 0.3);
  const t = Math.min(0.16, size.height * 0.4) * 0.83;
  // Guns that began out on an arm, ahead of the pivot, get a breech reaching back to it.
  if (own.min.x > 0.05) barrels[0].add(box(own.min.x + 0.1, t, t, GUNMETAL, (own.min.x + 0.1) / 2, (own.min.y + own.max.y) / 2, (own.min.z + own.max.z) / 2));
  barrels[0].add(crossBar(own, 0, 0, t));
  return { turret, barrels, muzzles: muzzlesIn(barrels[0]) };
}

/**
 * A mech's main guns fixed to its torso, on a garage turret: the pieces
 * round each muzzle (the barrels, pods or lens in front of the torso) are
 * copied off, the guns that sat out on the shoulders set against the
 * turret's sides, the ones in the middle on its front.
 */
function gunsOnTurret(part: WeaponPart, faction: number, src: THREE.Object3D, muzzles: readonly (readonly number[])[]): LiftedWeapon {
  const { turret, size } = garageTurret(part, faction);
  const groups = gunPieces(src, muzzles);
  const out: THREE.Object3D[] = new Array(muzzles.length);
  for (const [s, g] of groups) {
    const gun = new THREE.Group();
    const at = new THREE.Box3();
    for (const mesh of g.pieces) {
      const copy = mesh.clone();
      mesh.matrixWorld.decompose(copy.position, copy.quaternion, copy.scale);
      gun.add(copy);
      at.expandByObject(mesh);
    }
    // A muzzle with nothing found behind it gets a plain barrel.
    for (const i of g.muzzles) {
      const m = muzzles[i];
      if (g.pieces.length === 0 || !at.containsPoint(new THREE.Vector3(m[0] - 0.05, m[1], m[2]))) {
        const barrel = box(0.5, 0.1, 0.1, GUNMETAL, m[0] - 0.25, m[1], m[2]);
        gun.add(barrel);
        at.expandByObject(barrel);
      }
    }
    // Set it on the turret: its rear in the turret, at the turret's gun height, in the middle or against a side.
    const len = at.max.x - at.min.x;
    // A gun taller than the turret (the Sun Lens and its shroud) stands on top of it; the rest sit at its gun height, never below its floor.
    const tall = s === 0 && at.max.y - at.min.y > size.height * 1.2;
    const dx = tall ? -(at.min.x + at.max.x) / 2 + Math.min(0.15, len * 0.2) : Math.max(-size.length / 2, size.length / 2 - 0.35 * len) - at.min.x;
    const dy = tall ? size.height - 0.02 - at.min.y : Math.max(size.height * 0.55 - (at.min.y + at.max.y) / 2, 0.02 - at.min.y);
    const dz = s === 0 ? -(at.min.z + at.max.z) / 2 : s > 0 ? size.width / 2 - 0.02 - at.min.z : -size.width / 2 + 0.02 - at.max.z;
    gun.position.set(dx, dy, dz);
    // A bracket inside its back and a rail through it, joining its pieces to each other and to the turret.
    // Both sit a little inside the pieces' faces, never flush with them, so nothing flickers.
    const inset = 0.017;
    const deep = Math.min(0.3, len) - 2 * inset;
    const cy = (at.min.y + at.max.y) / 2;
    const cz = (at.min.z + at.max.z) / 2;
    gun.add(box(deep, at.max.y - at.min.y - 2 * inset, at.max.z - at.min.z - 2 * inset, GUNMETAL, at.min.x + inset + deep / 2, cy, cz));
    // Against a side, the bracket reaches into the turret too.
    if (s !== 0) gun.add(box(deep * 0.71, Math.min(at.max.y - at.min.y, size.height) * 0.61, 0.13, GUNMETAL, at.min.x + inset + 0.011 + deep * 0.355, cy, s > 0 ? at.min.z + 0.01 : at.max.z - 0.01));
    const t = Math.min(0.12, size.height * 0.35) * 0.79;
    gun.add(box(len - 2 * inset - 0.026, t, t, GUNMETAL, (at.min.x + at.max.x) / 2 + 0.006, cy + 0.0043, cz + 0.0037));
    turret.add(gun);
    for (const i of g.muzzles) {
      const marker = new THREE.Object3D();
      marker.name = 'muzzle';
      marker.position.set(muzzles[i][0] + dx, muzzles[i][1] + dy, muzzles[i][2] + dz);
      turret.add(marker);
      out[i] = marker;
    }
  }
  return { turret, barrels: [], muzzles: out };
}

/** The side of a turret a gun at `z` sits on: 1, -1, or 0 in the middle. */
const side = (z: number): number => (z > 0.15 ? 1 : z < -0.15 ? -1 : 0);

/**
 * The pieces of a mech's torso that make up its guns fixed to it, by side
 * (see gunsOnTurret), with `muzzles` in the torso's own space: the pieces
 * in line behind each muzzle, small enough to be a gun and not the torso,
 * and those the muzzles sit in.
 */
function gunPieces(src: THREE.Object3D, muzzles: readonly (readonly number[])[]): Map<number, { pieces: THREE.Mesh[]; muzzles: number[] }> {
  src.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(src.matrixWorld).invert();
  const groups = new Map<number, { pieces: THREE.Mesh[]; muzzles: number[] }>();
  muzzles.forEach((m, i) => {
    const g = groups.get(side(m[2])) ?? { pieces: [], muzzles: [] };
    g.muzzles.push(i);
    groups.set(side(m[2]), g);
  });
  const meshes: THREE.Mesh[] = [];
  src.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) meshes.push(o as THREE.Mesh);
  });
  const boxes = meshes.map((mesh) => new THREE.Box3().setFromObject(mesh).applyMatrix4(inv));
  const volume = (b: THREE.Box3): number => {
    const v = b.getSize(new THREE.Vector3());
    return v.x * v.y * v.z;
  };
  const biggest = Math.max(...boxes.map(volume));
  meshes.forEach((mesh, k) => {
    if (mesh === src) return;
    const b = boxes[k];
    const c = b.getCenter(new THREE.Vector3());
    const s = b.getSize(new THREE.Vector3());
    // A thin piece in line behind a muzzle (a barrel), or a bigger one the muzzle sits in (a rack, a pod), but never the torso itself.
    const inLine = (m: readonly number[]) => Math.max(s.y, s.z) <= 0.7 && c.x <= m[0] + 0.1 && c.x >= m[0] - 1.8 && Math.abs(c.y - m[1]) <= 0.3 && Math.abs(c.z - m[2]) <= 0.3;
    const holds = (m: readonly number[]) => Math.max(s.y, s.z) <= 1.3 && volume(b) < biggest && b.distanceToPoint(new THREE.Vector3(m[0] - 0.05, m[1], m[2])) < 0.08;
    const near = muzzles.findIndex((m) => inLine(m) || holds(m));
    if (near >= 0) groups.get(side(muzzles[near][2]))!.pieces.push(mesh);
  });
  // A piece inside another picked piece comes along with it (a clone copies its children), so it isn't taken twice.
  const picked = new Set([...groups.values()].flatMap((g) => g.pieces));
  const under = (o: THREE.Object3D): boolean => {
    for (let p = o.parent; p && p !== src; p = p.parent) if (picked.has(p as THREE.Mesh)) return true;
    return false;
  };
  for (const g of groups.values()) g.pieces = g.pieces.filter((m) => !under(m));
  return groups;
}

/**
 * A weapon part drawn for the garage, from a fresh model of its unit built
 * for `faction` (see the header and parts.ts LookMode), or null if it's
 * drawn as a scrap gun.
 */
export function liftWeapon(part: WeaponPart, faction: number): LiftedWeapon | null {
  const lifted = liftTurret(part, faction);
  if (!lifted) return null;
  const slot = partSlot(part)!;
  const key = slot.mount === null ? slot.unit.model : slot.unit.mounts![slot.mount].mount!;
  const m = mountOf(key)!;
  const mode = liftMode(part);
  if (mode === 'barrels' && lifted.barrels.length > 0 && m.pivot) return barrelsOnTurret(part, faction, lifted.turret, lifted.barrels, m.pivot);
  if (mode === 'guns' || mode === 'barrels') return gunsOnTurret(part, faction, lifted.turret, m.muzzles);
  stripPedestal(lifted.turret, lifted.barrels);
  return { ...lifted, muzzles: muzzlesIn(lifted.turret) };
}

const inside = (o: THREE.Object3D, roots: readonly THREE.Object3D[], stop: THREE.Object3D): boolean => {
  for (let q: THREE.Object3D | null = o; q && q !== stop; q = q.parent) if (roots.includes(q)) return true;
  return false;
};

/**
 * Take off the pieces of a lifted turret that hang wholly below its pivot:
 * the pedestal or post that held it up over its own unit's cab or down to
 * its chassis (the Harpoon gun's, the Rocket salvo's). The garage puts its
 * own spacer under a weapon instead, as tall as the design's hull needs
 * (`spacerFor` in game/garage.ts).
 */
export function stripPedestal(turret: THREE.Object3D, barrels: readonly THREE.Object3D[]): void {
  turret.position.set(0, 0, 0);
  turret.rotation.set(0, 0, 0);
  turret.updateMatrixWorld(true);
  const low: THREE.Object3D[] = [];
  let kept = 0;
  turret.traverse((o) => {
    if (!(o as THREE.Mesh).isMesh || inside(o, barrels, turret)) return;
    // Hanging down below the pivot, not a barrel lying level with it (a side cannon with no pitching barrels of its own).
    const b = new THREE.Box3().setFromObject(o);
    if (b.max.y <= PEDESTAL_TOP && b.min.y < -PEDESTAL_TOP * 2) low.push(o);
    else kept++;
  });
  if (kept > 0) for (const o of low) o.removeFromParent();
}

/** A turret's body, its barrels aside, in its own space. */
export function turretBody(turret: THREE.Object3D, barrels: readonly THREE.Object3D[]): THREE.Box3 {
  turret.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(turret.matrixWorld).invert();
  const body = new THREE.Box3();
  turret.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && !inside(o, barrels, turret)) body.union(new THREE.Box3().setFromObject(o).applyMatrix4(inv));
  });
  return body;
}

/** A real turret (a tank's), not a ring, post or pedestal: at least this wide and tall round its pivot, and no taller than a mast or dish frame. */
const TURRET_WIDE = 0.58;
const TURRET_TALL = 0.24;
const TURRET_SQUAT = 0.8;
export function isRealTurret(body: THREE.Box3): boolean {
  if (body.isEmpty()) return false;
  const s = body.getSize(new THREE.Vector3());
  return Math.min(s.x, s.z) >= TURRET_WIDE && s.y >= TURRET_TALL && s.y <= TURRET_SQUAT && body.min.y > -0.1;
}

/** How far above its pivot a turret piece can reach and still be a pedestal under it. */
const PEDESTAL_TOP = 0.05;

/** Radius bins (model units wide) of the clearance profiles below, out to PROFILE_BINS of them. */
export const PROFILE_BIN = 0.2;
export const PROFILE_BINS = 24;

/** For each radius bin round (x, z), the bins a box's footprint covers. */
function binsOf(b: THREE.Box3, x: number, z: number): number[] {
  const dx = Math.max(b.min.x - x, 0, x - b.max.x);
  const dz = Math.max(b.min.z - z, 0, z - b.max.z);
  const near = Math.sqrt(dx * dx + dz * dz);
  const far = Math.sqrt(Math.max((b.min.x - x) ** 2, (b.max.x - x) ** 2) + Math.max((b.min.z - z) ** 2, (b.max.z - z) ** 2));
  const out: number[] = [];
  for (let i = Math.floor(near / PROFILE_BIN); i <= Math.min(PROFILE_BINS - 1, Math.floor(far / PROFILE_BIN)); i++) out.push(i);
  return out;
}

/** Half the width of the lane ahead of and behind a hardpoint that barrels are checked along (see hullTopsOf). */
export const BARREL_LANE = 0.3;

/** For each distance bin ahead of (`dir` 1) or behind (-1) x, the bins a box covers, if it reaches into the lane `lane` either side of z. */
function binsAlong(b: THREE.Box3, x: number, z: number, dir: 1 | -1, lane: number): number[] {
  if (b.max.z < z - lane || b.min.z > z + lane) return [];
  const near = dir > 0 ? b.min.x - x : x - b.max.x;
  const far = dir > 0 ? b.max.x - x : x - b.min.x;
  if (far < 0) return [];
  const out: number[] = [];
  for (let i = Math.floor(Math.max(0, near) / PROFILE_BIN); i <= Math.min(PROFILE_BINS - 1, Math.floor(far / PROFILE_BIN)); i++) out.push(i);
  return out;
}

/**
 * A weapon's underside, for the garage's spacers: `under` is as it turns,
 * the lowest point at each radius bin from its pivot; `fore` and `aft`
 * are pointing ahead, the lowest point at each distance in front of and
 * behind the pivot. Both at
 * every aim they take (level, at rest, and pitched right up, so a rack
 * that tilts up to fire swings its back end down). Above its pivot, model
 * units; 9 where nothing reaches.
 */
export function undersideOf(turret: THREE.Object3D, barrels: readonly THREE.Object3D[], pitches: readonly number[]): { under: number[]; fore: number[]; aft: number[] } {
  const fill = () => new Array<number>(PROFILE_BINS).fill(9);
  const out = { under: fill(), fore: fill(), aft: fill() };
  turret.position.set(0, 0, 0);
  turret.rotation.set(0, 0, 0);
  for (const pitch of barrels.length > 0 ? pitches : [0]) {
    for (const b of barrels) b.rotation.z = pitch;
    turret.updateMatrixWorld(true);
    turret.traverse((o) => {
      if (!(o as THREE.Mesh).isMesh) return;
      const box = new THREE.Box3().setFromObject(o);
      for (const i of binsAlong(box, 0, 0, 1, Infinity)) out.fore[i] = Math.min(out.fore[i], box.min.y);
      for (const i of binsAlong(box, 0, 0, -1, Infinity)) out.aft[i] = Math.min(out.aft[i], box.min.y);
      for (const i of binsOf(box, 0, 0)) out.under[i] = Math.min(out.under[i], box.min.y);
    });
  }
  for (const b of barrels) b.rotation.z = 0;
  return out;
}

/**
 * A hull's top round a hardpoint, above the deck there, -9 where there's
 * nothing: `all`, the highest point at each radius bin (what a turret
 * has to clear as it turns), and `fore` and `aft`, the highest at each
 * distance ahead of and behind it in a lane BARREL_LANE either side (what
 * barrels pointing ahead have to clear: a truck's cab in front of a gun
 * in its bed, but not a projector behind a gun on the cab).
 */
export function hullTopsOf(hull: THREE.Object3D, at: readonly number[], deck: number): number[][] {
  const fill = () => new Array<number>(PROFILE_BINS).fill(-9);
  const all = fill();
  const fore = fill();
  const aft = fill();
  hull.updateMatrixWorld(true);
  hull.traverse((o) => {
    if (!(o as THREE.Mesh).isMesh) return;
    const box = new THREE.Box3().setFromObject(o);
    for (const i of binsOf(box, at[0], at[2])) all[i] = Math.max(all[i], box.max.y - deck);
    for (const i of binsAlong(box, at[0], at[2], 1, BARREL_LANE)) fore[i] = Math.max(fore[i], box.max.y - deck);
    for (const i of binsAlong(box, at[0], at[2], -1, BARREL_LANE)) aft[i] = Math.max(aft[i], box.max.y - deck);
  });
  return [all, fore, aft];
}

/** The spacer under a weapon that has to stand higher on this hull (game/garage.ts spacerFor): a plain column from the deck up to it. */
function addSpacer(root: THREE.Object3D, p: WeaponPart, hull: string, slot: number): void {
  const up = spacerFor(p, hull, slot);
  if (up <= 0) return;
  const at = hardpointAt(hull, slot);
  const deck = deckAt(hull, slot);
  const shape = PART_SHAPES[p.id]!.box;
  const w = Math.max(0.22, Math.min(0.6, Math.min(shape[0], shape[2]) * 0.5));
  // Into the turret's floor a little, so the two are joined.
  // (Odd sizes and a nudge, so its sides don't happen to sit flush with a hull piece's and flicker.)
  root.add(box(w + 0.0137, up + 0.02, w * 0.93 + 0.0071, SPACER, at[0] + 0.0063, deck + (up + 0.02) / 2, at[2] + 0.0029));
}

const SPACER = 0x45484d;

/**
 * A real unit's model with its turret and guns taken off: a garage hull
 * (parts.ts unitHull), its hardpoints where those guns were.
 */
export function strippedHull(hull: string, faction: number): THREE.Object3D {
  return unitHullModel(hull, faction, []).root;
}

/** A hull's own turret kept on it (see `fitting` in game/garage.ts), with its barrels and muzzle markers. */
interface KeptTurret {
  turret: THREE.Object3D;
  barrels: THREE.Object3D[];
  muzzles: THREE.Object3D[];
}

/** A real unit's hull with its turrets taken off, except those on the hardpoints `keep` marks, which stay where they are. */
export function unitHullModel(hull: string, faction: number, keep: readonly boolean[]): { root: THREE.Object3D; kept: (KeptTurret | null)[] } {
  const u = unitHull(hull)!;
  const root = createModel(u.unit.model, faction);
  const rig = getRig(root);
  const own = (m: number | null) => (m === null ? rig : rig?.mounts?.[m]);
  const kept = u.hardpoints.map((hp, slot) => {
    const r = own(hp.mount);
    return keep[slot] && r?.turret && r.turret !== root ? { turret: r.turret, barrels: r.barrels ?? [], muzzles: (r as { muzzles?: THREE.Object3D[] }).muzzles ?? muzzlesIn(r.turret) } : null;
  });
  const stays = new Set(kept.map((k) => k?.turret));
  for (const t of [rig?.turret, ...(rig?.mounts ?? []).map((m) => m.turret)]) if (t && t !== root && !stays.has(t)) t.removeFromParent();
  // Its own wheels and tracks keep turning.
  if (rig?.animate) setRig(root, { animate: rig.animate });
  return { root, kept };
}

/**
 * Another weapon's barrels swapped into a hull's own turret: the turret's
 * own barrels come out, and the weapon's go in round the turret's pivot,
 * as far from it as they were from their own. A mech's gun gets a
 * trunnion through it, as on a garage turret.
 */
function barrelsInto(kept: KeptTurret, part: WeaponPart, pivot: readonly number[], faction: number): LiftedWeapon | null {
  const lifted = liftTurret(part, faction);
  const srcPivot = partSlot(part) && mountOfPart(part)?.pivot;
  if (!lifted || !srcPivot || lifted.barrels.length === 0) return null;
  for (const b of kept.barrels) b.removeFromParent();
  // The turret's own top under the pivot, before the new barrels go in: a pivot held up above it (a prism's, a dish's) gets a post.
  kept.turret.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(kept.turret.matrixWorld).invert();
  const body = new THREE.Box3();
  kept.turret.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) body.union(new THREE.Box3().setFromObject(o).applyMatrix4(inv));
  });
  lifted.turret.updateMatrixWorld(true);
  // A gun from a small mount (a ring with a gun shield, not a turret of its own) keeps the shield and whatever else stands round
  // its barrels above the ring: it's part of how the gun looks.
  const src = turretBody(lifted.turret, lifted.barrels);
  const extras: THREE.Object3D[] = [];
  if (liftMode(part) === 'turret' && !isRealTurret(src)) {
    lifted.turret.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && !inside(o, lifted.barrels, lifted.turret) && new THREE.Box3().setFromObject(o).min.y > PEDESTAL_TOP * 0.6) extras.push(o);
    });
  }
  for (const o of extras) {
    const at = o.getWorldPosition(new THREE.Vector3());
    o.removeFromParent();
    o.position.set(pivot[0] + at.x - srcPivot[0] + 0.0031, pivot[1] + at.y - srcPivot[1] + 0.0049, pivot[2] + at.z - srcPivot[2]);
    kept.turret.add(o);
  }
  const barrels = lifted.barrels.map((b) => {
    const at = b.getWorldPosition(new THREE.Vector3());
    b.removeFromParent();
    // (A hair high, so their faces don't happen to sit flush on the turret's top and flicker; the game's muzzles are within a hundredth.)
    b.position.set(pivot[0] + at.x - srcPivot[0], pivot[1] + at.y - srcPivot[1] + 0.0049, pivot[2] + at.z - srcPivot[2]);
    b.rotation.set(0, 0, 0);
    kept.turret.add(b);
    return b;
  });
  if (liftMode(part) === 'barrels') {
    const own = new THREE.Box3().setFromObject(barrels[0]);
    own.translate(new THREE.Vector3(-barrels[0].position.x, -barrels[0].position.y, -barrels[0].position.z));
    own.min.z = Math.min(own.min.z, -0.15);
    own.max.z = Math.max(own.max.z, 0.15);
    barrels[0].add(crossBar(own, 0.0031, 0.0057, 0.1137));
  }
  if (!body.isEmpty() && pivot[1] - body.max.y > 0.02) {
    const h = pivot[1] - body.max.y + 0.04;
    kept.turret.add(box(0.1233, h, 0.1233, GUNMETAL, pivot[0] + 0.0017, body.max.y - 0.03 + h / 2, pivot[2] + 0.0023));
  }
  return { turret: kept.turret, barrels, muzzles: barrels.flatMap((b) => muzzlesIn(b)) };
}

/** A part's mount on its own unit. */
function mountOfPart(part: WeaponPart) {
  const slot = partSlot(part)!;
  return mountOf(slot.mount === null ? slot.unit.model : slot.unit.mounts![slot.mount].mount!);
}

/** A weapon put on hardpoint `slot` of a real unit's hull whose own turret was kept: its own gun as it was, or another's barrels swapped in. */
function onKept(kept: KeptTurret, part: WeaponPart, hull: string, slot: number, faction: number): LiftedWeapon | null {
  const how = fitting(part, hull, slot);
  if (how === 'own') return kept;
  const u = unitHull(hull)!;
  const hp = u.hardpoints[slot];
  const own = mountOf(hp.mount === null ? u.unit.model : u.unit.mounts![hp.mount].mount!);
  if (how === 'barrels') return barrelsInto(kept, part, own?.pivot ?? [0, 0, 0], faction);
  // On a walker's torso, its own gun taken off.
  stripOwnGun(kept, own?.muzzles ?? []);
  if (walkerStyle(part) === 'pod') {
    // A little turret against the shoulder, painted like the design, and the gun's barrels on it.
    const s = SHOULDER_TURRET;
    const pod = new THREE.Group();
    pod.add(box(s.length, s.height, s.width, factionColors(faction).primary, 0, s.height / 2, 0));
    const o = podOffset(hull);
    pod.position.set(o[0], o[1], o[2]);
    kept.turret.add(pod);
    const gun = barrelsInto({ turret: pod, barrels: [], muzzles: [] }, part, s.pivot, faction);
    return gun && { ...gun, turret: kept.turret };
  }
  const at = atopOffset(part, hull);
  let gun: LiftedWeapon | null = part.lifted ? liftWeapon(part, faction) : null;
  if (!gun) {
    // A scrap gun, built where kits.ts builds it, then moved onto the torso.
    const look = { hull: 'tracks' as const, main: part.look.main, sides: ['mg' as const] };
    const tmp = new THREE.Group();
    const made = mainGun(tmp, kitKey(look), look, factionColors(faction));
    const rigged = mounted(kitKey(look), tmp, made.turret, made.barrels);
    gun = { turret: made.turret, barrels: rigged.barrels ?? made.barrels, muzzles: rigged.muzzles ?? [] };
  }
  gun.turret.removeFromParent();
  gun.turret.position.set(at[0], at[1], at[2]);
  gun.turret.rotation.set(0, 0, 0);
  kept.turret.add(gun.turret);
  if (walkerStyle(part) === 'side') {
    // On its side: the turret rolled a quarter turn (its top facing out), its barrels moved with it but not rolled, so they still pitch up.
    gun.turret.rotation.x = Math.PI / 2;
    for (const b of gun.barrels) {
      const p = rolled([b.position.x, b.position.y, b.position.z]);
      b.removeFromParent();
      b.position.set(at[0] + p[0], at[1] + p[1], at[2] + p[2]);
      kept.turret.add(b);
    }
  }
  return { ...gun, turret: kept.turret };
}

/** Take a walker's own main gun off its torso: its barrels, or the pieces of its guns fixed to it (see gunPieces). */
export function stripOwnGun(kept: { turret: THREE.Object3D; barrels: THREE.Object3D[] }, muzzles: readonly (readonly number[])[]): void {
  for (const b of kept.barrels) b.removeFromParent();
  if (kept.barrels.length > 0) return;
  for (const g of gunPieces(kept.turret, muzzles).values()) for (const m of g.pieces) m.removeFromParent();
}

registerModelFamily('gd:', (faction, key) => {
  const d = parseDesignKey(key);
  if (!d) throw new Error(`Not a garage design: "${key}"`);
  const c = factionColors(faction);
  const look = lookOf(d);
  const scrap = isScrapHull(d.hull);
  const parts = d.weapons.map((id) => weaponPart(id)!);
  const keep = parts.map((p, slot) => fitting(p, d.hull, slot) !== 'whole');
  const made = scrap ? { root: new THREE.Group(), kept: [] as (KeptTurret | null)[] } : unitHullModel(d.hull, faction, keep);
  const root = made.root;
  if (scrap) hull(root, look, c);
  const kept = (slot: number) => (made.kept[slot] ? onKept(made.kept[slot]!, parts[slot], d.hull, slot, faction) : null);
  // The main weapon on the turret ring.
  const inOwn = kept(0);
  const main = inOwn ?? (parts[0].lifted ? liftWeapon(parts[0], faction) : null);
  let rig: { turret: THREE.Object3D; barrels?: THREE.Object3D[]; muzzles?: THREE.Object3D[]; strike?: ModelRig['strike'] };
  if (inOwn) rig = { turret: inOwn.turret, ...(inOwn.barrels.length ? { barrels: inOwn.barrels } : {}), muzzles: inOwn.muzzles };
  else if (main) {
    const at = seat(parts[0], d.hull, 0);
    main.turret.position.set(at[0], at[1], at[2]);
    root.add(main.turret);
    addSpacer(root, parts[0], d.hull, 0);
    rig = { turret: main.turret, ...(main.barrels.length ? { barrels: main.barrels } : {}), muzzles: main.muzzles, ...(main.strike ? { strike: main.strike } : {}) };
  } else {
    const kk = kitKey(look);
    const { turret, barrels } = mainGun(root, kk, look, c);
    // On a real unit's hull, the scrap gun moves to its hardpoint.
    if (!scrap) turret.position.set(...(seat(parts[0], d.hull, 0) as [number, number, number]));
    rig = { turret, ...mounted(kk, root, turret, barrels) };
  }
  // The side weapons, each on its own mount.
  const mounts = parts.slice(1).map((p, k) => {
    const own = kept(k + 1);
    if (own) return { turret: own.turret, ...(own.barrels.length ? { barrels: own.barrels } : {}) };
    const lifted = p.lifted ? liftWeapon(p, faction) : null;
    if (!lifted) {
      const gun = sideGun(root, look, scrap ? k : 0, scrap ? look.sides[k] : p.look.side, c);
      if (!scrap) gun.turret.position.set(...(seat(p, d.hull, k + 1) as [number, number, number]));
      return gun;
    }
    const at = seat(p, d.hull, k + 1);
    lifted.turret.position.set(at[0], at[1], at[2]);
    root.add(lifted.turret);
    addSpacer(root, p, d.hull, k + 1);
    return { turret: lifted.turret, ...(lifted.barrels.length ? { barrels: lifted.barrels } : {}) };
  });
  // Systems are drawn on the scrap hulls' deck spots; a real unit's hull has none marked yet, so they don't show there.
  if (scrap) for (const s of d.systems) system(root, look, s, c);
  return setRig(root, { ...rig, ...(mounts.length ? { mounts } : {}) });
});
