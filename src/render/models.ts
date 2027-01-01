import * as THREE from 'three';
import { GARRISON } from '../game/components';
import type { Rng } from '../core/rng';
import { FACTIONS, FactionDef } from '../game/factions';
import { mountOf } from '../game/mounts';
import type { MeleeDef, PartDef } from '../game/units';

/**
 * Model registry: maps a Renderable.model key to a factory that builds a
 * Three.js object for a given faction. New unit and building types register a
 * factory here, so the entity view never needs to know about specific models.
 *
 * Models face +x at rotation 0, matching Transform.heading.
 */
export type ModelFactory = (faction: number) => THREE.Object3D;

/** Per-frame state handed to a model's animate hook. */
export interface AnimState {
  /** Frame time in seconds, already scaled by sim speed (0 when paused). */
  dt: number;
  /** Ground speed this frame, world units per second. */
  speed: number;
}

/**
 * Optional moving parts a model exposes, stored on `object.userData.rig`.
 * The entity view drives them; models never read game state.
 */
export interface ModelRig {
  /** Rotated around y to point the weapon (relative to the hull). */
  turret?: THREE.Object3D;
  /** Pitched round z to point the guns up or down (relative to the turret), at the mount's pivot (see game/mounts.ts). */
  barrels?: THREE.Object3D[];
  /** Empty markers at each muzzle in the mount's order, for tests and tools. */
  muzzles?: THREE.Object3D[];
  /**
   * Weapons on mounts of their own (see UnitDef.mounts), in the same order:
   * each one's turret, turned to its own aim, and barrels, pitched to its
   * own elevation, as for the main weapon above.
   */
  /** `rides`: the mount's turret is a child of the main turret (Mount.rides), so its turn is taken off the main turret's. */
  mounts?: { turret?: THREE.Object3D; barrels?: THREE.Object3D[]; rides?: boolean }[];
  /**
   * Melee units (see MeleeDef): pose a blow `k` of the way through, 0 to 1
   * (the swing of an arm, a claw's snap, a ram's jolt). Called every frame
   * while one is under way, and with 1 when it's over.
   */
  strike?(k: number, style: MeleeDef['style']): void;
  /** Called each time the unit fires a shot (any of its weapons): sprite troopers flip to a firing pose (Pivot's shoulder pod). */
  fire?(): void;
  /** Segments (see game/segments.ts): the neck reaching into the piece in front, turned and pitched toward it (Segment.bend, lift). */
  neck?: THREE.Object3D;
  /** Orient the whole model along its velocity (projectiles). Build these facing +z. */
  faceVelocity?: boolean;
  /** Aircraft: lean into turns, this many radians of roll per radian a second of turning (planes most). */
  bank?: number;
  /** Aircraft: shot down, they come down nose first (see render/wrecks.ts). */
  flies?: boolean;
  animate?(state: AnimState): void;
  /** An Overseer core walker's memory racks (see game/overseer.ts): one character a rack, a lesson's tag letter, '-' empty or 'x' shot out; called when they change. */
  racks?(lit: string): void;
  /**
   * A unit's breakable parts (see game/parts.ts): each part's health, in
   * UnitDef.parts order (0 broken), and those defs for its full health,
   * every frame.
   */
  parts?(hp: readonly number[], defs: readonly PartDef[]): void;
  /**
   * A unit that changes shape (Pivot; see game/pivot.ts): pose its fold
   * `k` of the way from one mode (0) to the other (1), every frame. Both
   * modes' models take the same k, so the model built for the new mode at
   * the end of a switch starts where the old one left off.
   */
  morph?(k: number): void;
  /**
   * A leaper (see game/leaps.ts): `crouch` 0..1 as it gathers itself to go, `air` 1 while it's in the air (jets lit,
   * legs tucked), both 0 on the ground between leaps. Called every frame after animate, so it poses over the walk.
   */
  leap?(crouch: number, air: number): void;
  /** Clockwork on its side's beat (Horologe; see game/horologe.ts): seconds since the beat struck and the beat's count, every frame (the Orrery's rings, clock hands). */
  beat?(since: number, index: number): void;
  /**
   * The Ironclad Sovereign's factory decks (see game/ironclad.ts): what each
   * is doing, one letter a deck (deckLook), and the battle's time for the
   * cranes that swing while a deck retools. Every frame.
   */
  decks?(look: string, time: number): void;
  /**
   * Walkers: pose the legs and body broken, for a wreck (buckled, keeled
   * over, toppled), and return the part to drop until the wreck rests on the
   * ground. The entity view eases the parts from where they were.
   */
  wreck?(rng: Rng): THREE.Object3D;
}

export function setRig(obj: THREE.Object3D, rig: ModelRig): THREE.Object3D {
  obj.userData.rig = rig;
  return obj;
}

export function getRig(obj: THREE.Object3D): ModelRig | undefined {
  return obj.userData.rig as ModelRig | undefined;
}

const factories = new Map<string, ModelFactory>();
const materialCache = new Map<string, THREE.Material>();

export function registerModel(key: string, factory: ModelFactory): void {
  factories.set(key, factory);
}

/** Builds a model from its key: for families of models whose keys say what to build (kits; see game/kits.ts). */
export type FamilyFactory = (faction: number, key: string) => THREE.Object3D;
const families = new Map<string, FamilyFactory>();

/** Register a family of models: every key starting `prefix` that has no model of its own is built by `factory`. */
export function registerModelFamily(prefix: string, factory: FamilyFactory): void {
  families.set(prefix, factory);
}

function factoryFor(key: string): ModelFactory | undefined {
  const own = factories.get(key);
  if (own) return own;
  const at = key.indexOf(':');
  const family = at > 0 ? families.get(key.slice(0, at + 1)) : undefined;
  return family && ((faction) => family(faction, key));
}

/** Whether a model can be built for this key: one of its own, or a family's (for tests and tools). */
export function hasModel(key: string): boolean {
  return factoryFor(key) !== undefined;
}

/** Every registered model key (for tests and tools); families' keys aren't listed. */
export function modelKeys(): string[] {
  return [...factories.keys()];
}

/**
 * Models drawn in place of others, for trying a variant up for a pick in a real battle: the page's `variants=` link
 * option (`?variants=gorilla~a,sower~b`) swaps each base model for that variant. Only the drawing changes; the
 * battle (and where shots leave from) is the same.
 */
const swaps = new Map<string, string>();
export function swapModels(spec: string): void {
  for (const key of spec.split(',')) {
    const base = key.slice(0, key.indexOf('~'));
    if (base && factoryFor(key)) swaps.set(base, key);
  }
}

/** Per side, the models its doctrine draws in place of shared ones (Doctrine.looks). */
let looks: readonly (Readonly<Record<string, string>> | undefined)[] = [];

/** Set each side's own looks (from the battle settings), like the palette: affects models built afterwards. */
export function setSideLooks(perSide: readonly (Readonly<Record<string, string>> | undefined)[]): void {
  looks = perSide;
}

export function createModel(key: string, faction: number): THREE.Object3D {
  key = (faction >= 0 ? looks[faction]?.[key] : undefined) ?? swaps.get(key) ?? key;
  const factory = factoryFor(key);
  if (!factory) throw new Error(`No model registered for "${key}"`);
  const obj = factory(faction);
  obj.traverse((o) => {
    if ((o as THREE.Mesh).isMesh && !(o.userData.noShadow ?? false)) {
      o.castShadow = true;
      o.receiveShadow = true;
    }
  });
  return obj;
}

/** Unlit material for glowing things (tracers, muzzle flashes). */
export function glowMaterial(color: number): THREE.Material {
  const key = `glow-${color.toString(16)}`;
  let m = materialCache.get(key);
  if (!m) {
    m = markShared(new THREE.MeshBasicMaterial({ color }));
    // The batcher draws every glow material as one, with the colour per instance (see batcher.ts).
    m.userData.batch = 'glow';
    materialCache.set(key, m);
  }
  return m;
}

/** Shared flat-shaded material per colour, so many units share GPU state. */
export function flatMaterial(color: number): THREE.Material {
  const key = color.toString(16);
  let m = materialCache.get(key);
  if (!m) {
    m = markShared(new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.7, metalness: 0.15 }));
    m.userData.batch = 'flat';
    materialCache.set(key, m);
  }
  return m;
}

/** Civilian palette for the neutral town. */
const NEUTRAL_COLORS = { primary: 0xb5654a, secondary: 0x6d7b86 };

/** Outpost garrisons when every faction colour is in use. */
const GARRISON_FALLBACK = { primary: 0x7d8457, secondary: 0x3f4433 };

let palette: readonly FactionDef[] = FACTIONS;
let garrison = GARRISON_FALLBACK;

/**
 * Set the faction colours models are built with (from the battle settings).
 * Affects models built afterwards. Outpost garrisons wear the colours of the
 * first faction not in this battle, so they read as a different army.
 */
export function setFactionPalette(defs: readonly FactionDef[]): void {
  palette = defs;
  const spare = FACTIONS.slice(defs.length).find((f) => !defs.some((d) => d.primary === f.primary));
  garrison = spare ? { primary: spare.primary, secondary: spare.secondary } : GARRISON_FALLBACK;
}

/**
 * An Overseer's grey copies (see game/overseer.ts) are built for a stand-in
 * faction below this: grey, trimmed with their side's second colour.
 */
export const GREY_COPY = -100;
/** The faction to build a grey copy of a unit of `faction`'s with. */
export function greyOf(faction: number): number {
  return GREY_COPY - faction;
}
const COPY_GREY = 0x8e9296;

export function factionColors(faction: number): { primary: number; secondary: number } {
  if (faction === GARRISON) return garrison;
  if (faction <= GREY_COPY) {
    const owner = palette[GREY_COPY - faction];
    return { primary: COPY_GREY, secondary: owner ? owner.secondary : NEUTRAL_COLORS.secondary };
  }
  const def = palette[faction];
  return def ? { primary: def.primary, secondary: def.secondary } : NEUTRAL_COLORS;
}

/**
 * Geometry and materials from the caches here are shared by every model and
 * live for the whole session. Anything else in a model belongs to it alone.
 */
const shared = new WeakSet<object>();

export function isShared(resource: object): boolean {
  return shared.has(resource);
}

/** Mark a resource a model module creates once and reuses, so scene teardown leaves it alone. */
export function markShared<T extends object>(resource: T): T {
  shared.add(resource);
  return resource;
}

/** Box mesh helper: size, position, colour. Most low-poly parts are just boxes. */
export function box(w: number, h: number, d: number, color: number, x = 0, y = 0, z = 0): THREE.Mesh {
  const m = new THREE.Mesh(boxGeometry(w, h, d), flatMaterial(color));
  m.position.set(x, y, z);
  return m;
}

/** Unlit box, for lights and tracers. */
export function glowBox(w: number, h: number, d: number, color: number): THREE.Mesh {
  const m = new THREE.Mesh(boxGeometry(w, h, d), glowMaterial(color));
  m.userData.noShadow = true;
  return m;
}

/** Triangular-prism gable roof spanning `length` along x, `width` along z. */
export function gableRoof(length: number, width: number, height: number, color: number, y: number): THREE.Mesh {
  const key = `roof|${length}|${width}|${height}`;
  let g = geometryCache.get(key);
  if (!g) {
    // A 3-sided cylinder lying along x is a prism; scale it to the footprint.
    g = new THREE.CylinderGeometry(1, 1, length, 3, 1);
    g.rotateZ(Math.PI / 2);
    g.rotateX(-Math.PI / 2);
    g.scale(1, height / 1.5, width / Math.sqrt(3));
    g.translate(0, height / 3, 0);
    geometryCache.set(key, markShared(g));
  }
  const m = new THREE.Mesh(g, flatMaterial(color));
  m.position.y = y;
  return m;
}

export function cylinder(radiusTop: number, radiusBottom: number, height: number, segments: number, color: number, x = 0, y = 0, z = 0): THREE.Mesh {
  const key = `cyl|${radiusTop}|${radiusBottom}|${height}|${segments}`;
  let g = geometryCache.get(key);
  if (!g) {
    g = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, segments);
    geometryCache.set(key, markShared(g));
  }
  const m = new THREE.Mesh(g, flatMaterial(color));
  m.position.set(x, y, z);
  return m;
}

const geometryCache = new Map<string, THREE.BufferGeometry>();

function boxGeometry(w: number, h: number, d: number): THREE.BufferGeometry {
  const key = `${w}|${h}|${d}`;
  let g = geometryCache.get(key);
  if (!g) {
    g = new THREE.BoxGeometry(w, h, d);
    // The batcher draws every box as one unit box scaled to this (see batcher.ts).
    g.userData.box = [w, h, d];
    geometryCache.set(key, markShared(g));
  }
  return g;
}

/**
 * The group a mount's barrels pitch in (see game/mounts.ts), placed at its
 * pivot in the turret: build the barrels into it, level, along +x.
 */
export function barrelPivot(model: string, turret: THREE.Object3D): THREE.Group {
  const pivot = mountOf(model)?.pivot;
  if (!pivot) throw new Error(`No barrel pivot in the mount for "${model}"`);
  const g = new THREE.Group();
  g.position.set(...pivot);
  g.rotation.z = mountOf(model)?.rest ?? 0;
  turret.add(g);
  return g;
}

/**
 * The rig parts for a model's mount: its pitching barrels (if any) and a
 * marker at each muzzle, in the barrels, the turret, or the hull (`root`)
 * as the mount says. Extra `barrels` pitch along (the Dreadnought's aft guns).
 */
export function mounted(model: string, root: THREE.Object3D, turret: THREE.Object3D | null, barrels: THREE.Object3D[] = []): Pick<ModelRig, 'barrels' | 'muzzles'> {
  const mount = mountOf(model);
  if (!mount) throw new Error(`No mount for "${model}"`);
  const parent = mount.hull ? root : (mount.pivot ? barrels[0] : turret);
  if (!parent) throw new Error(`Mount for "${model}" needs ${mount.pivot ? 'its barrels' : 'a turret'}`);
  const muzzles = mount.muzzles.map(([x, y, z]) => {
    const m = new THREE.Object3D();
    m.name = 'muzzle';
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  });
  return { muzzles, ...(barrels.length > 0 ? { barrels } : {}) };
}
