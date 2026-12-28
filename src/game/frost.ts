import { System } from '../core/ecs';
import { Battlefield } from '../world/battlefield';
import { MOVE_RULES } from '../world/moveClasses';
import { Building, Construction, Faction, Mover, Transform, Unit } from './components';
import { SimContext } from './context';
import * as D from '../core/dmath';

/**
 * Frost (Rime). Cryo weapons, and the cold that Rime's Glacier walker and
 * cold tower give off, lay frost on the ground: it goes white, and enemies
 * of whoever froze it slow right down while they're on it (water freezes
 * over too, so boats crawl). Frost thaws on its own after a while (slowly: a canister's patch lasts about fifteen seconds), and
 * fire (Firestorm's burning ground) melts it at once. Shard guns hit
 * harder on anything standing on frost: frozen things shatter (see
 * WeaponDef.shatter).
 *
 * What a watcher sees: white patches spreading where Rime's sprayers and
 * freezer trucks work, enemy columns crawling across them, and the patches
 * steaming away where fire meets them.
 *
 * Kept per cell of a coarse grid, only for cells that are frosted, so a
 * battle with no Rime side costs nothing (like fire.ts).
 */

/** Size of a frost cell, world units. */
export const FROST_CELL = 1.5;
/** Frost at which ground counts as frozen. */
export const FROZEN = 0.3;
/** Most frost a patch can hold: seconds of thaw, about. */
const MAX_FROST = 14;
/** Frost lost per second as it thaws on its own. */
const THAW = 0.4;
/** Speed on fully frozen ground, as a share of the usual; it eases from 1 at FROZEN. */
export const ICE_PACE = 0.5;

/** Frost at which a patch slows as much as it ever will. */
const DEEP = 4;

/**
 * How a patch field behaves: frost, or Verdant's tangle (see verdant.ts),
 * which works the same way with its own numbers.
 */
export interface PatchRules {
  /** At which a patch counts (frozen, tangled). */
  holds: number;
  /** Most a patch can hold. */
  most: number;
  /** Lost per second on its own. */
  fades: number;
  /** Speed at its deepest, as a share of the usual, and the amount at which it gets there. */
  pace: number;
  deep: number;
  /**
   * Hard ice (frost that froze wet ground, see reactions.ts): speed on it
   * at its deepest, and the share of `fades` it thaws at. Only frost has it.
   */
  hard?: { pace: number; fades: number };
}

/** Speed on hard ice at its deepest, and how much slower than frost it thaws. */
export const HARD_PACE = 0.3;
const HARD_FADES = 0.5;

export const FROST_RULES: PatchRules = { holds: FROZEN, most: MAX_FROST, fades: THAW, pace: ICE_PACE, deep: DEEP, hard: { pace: HARD_PACE, fades: HARD_FADES } };

export class FrostField {
  readonly cols: number;
  readonly rows: number;
  private readonly minX: number;
  private readonly minZ: number;
  readonly frost: Float32Array;
  /** Cells of hard ice (see PatchRules.hard): 1 from when water froze into them until they thaw. */
  readonly hard: Uint8Array;
  /**
   * How many cells out a patch crept to get here (watered vines, see
   * reactions.ts): 0 where it was laid, 1 beside that, and so on.
   */
  readonly reach: Uint8Array;
  /** The side whose frost it is. */
  private readonly owner: Int16Array;
  private active: number[] = [];
  private readonly listed: Uint8Array;
  /** Changes whenever something a watcher could see changes (see the mirror's snapshot). */
  version = 0;

  constructor(
    field: Battlefield,
    readonly rules: PatchRules = FROST_RULES,
  ) {
    this.minX = field.bounds.minX;
    this.minZ = field.bounds.minZ;
    this.cols = Math.ceil(field.width / FROST_CELL);
    this.rows = Math.ceil(field.depth / FROST_CELL);
    const n = this.cols * this.rows;
    this.frost = new Float32Array(n);
    this.owner = new Int16Array(n);
    this.listed = new Uint8Array(n);
    this.hard = new Uint8Array(n);
    this.reach = new Uint8Array(n);
  }

  get count(): number {
    return this.active.length;
  }

  cellAt(x: number, z: number): number {
    const i = Math.floor((x - this.minX) / FROST_CELL);
    const j = Math.floor((z - this.minZ) / FROST_CELL);
    if (i < 0 || j < 0 || i >= this.cols || j >= this.rows) return -1;
    return j * this.cols + i;
  }

  center(k: number): { x: number; z: number } {
    const i = k % this.cols;
    return { x: this.minX + (i + 0.5) * FROST_CELL, z: this.minZ + ((k - i) / this.cols + 0.5) * FROST_CELL };
  }

  /** Frost at a point (0 off the map). */
  at(x: number, z: number): number {
    if (this.active.length === 0) return 0;
    const k = this.cellAt(x, z);
    return k < 0 ? 0 : this.frost[k];
  }

  /** Whether a point is frozen ground of an enemy of `faction`'s. */
  hostileAt(ctx: SimContext, x: number, z: number, faction: number): boolean {
    if (this.active.length === 0) return false;
    const k = this.cellAt(x, z);
    return k >= 0 && this.frost[k] >= this.rules.holds && ctx.sides.hostile(this.owner[k], faction);
  }

  /** How fast a unit of `faction` goes on the ground at a point, as a share of its usual: slower on an enemy's frost. */
  paceAt(ctx: SimContext, x: number, z: number, faction: number): number {
    if (this.active.length === 0) return 1;
    const k = this.cellAt(x, z);
    const { holds, deep } = this.rules;
    if (k < 0 || this.frost[k] < holds || !ctx.sides.hostile(this.owner[k], faction)) return 1;
    const pace = this.hard[k] && this.rules.hard ? this.rules.hard.pace : this.rules.pace;
    const depth = Math.min(1, (this.frost[k] - holds) / (deep - holds));
    return 1 - (1 - pace) * (0.5 + 0.5 * depth);
  }

  /** Lay `amount` of frost on the ground round a point, most in the middle. Frost of another side's is taken over. */
  add(x: number, z: number, radius: number, amount: number, faction: number): void {
    const r = Math.max(radius, FROST_CELL * 0.5);
    const i0 = Math.max(0, Math.floor((x - r - this.minX) / FROST_CELL));
    const i1 = Math.min(this.cols - 1, Math.floor((x + r - this.minX) / FROST_CELL));
    const j0 = Math.max(0, Math.floor((z - r - this.minZ) / FROST_CELL));
    const j1 = Math.min(this.rows - 1, Math.floor((z + r - this.minZ) / FROST_CELL));
    for (let j = j0; j <= j1; j++) {
      for (let i = i0; i <= i1; i++) {
        const cx = this.minX + (i + 0.5) * FROST_CELL;
        const cz = this.minZ + (j + 0.5) * FROST_CELL;
        const d = D.hypot(cx - x, cz - z);
        if (d > r + FROST_CELL * 0.5) continue;
        const k = j * this.cols + i;
        this.frost[k] = Math.min(this.rules.most, this.frost[k] + amount * (1 - 0.5 * Math.min(1, d / r)));
        this.owner[k] = faction;
        this.reach[k] = 0;
        if (!this.listed[k]) {
          this.listed[k] = 1;
          this.active.push(k);
        }
      }
    }
    this.version++;
  }

  /** Mark a cell hard ice (see PatchRules.hard). */
  harden(k: number): void {
    if (this.hard[k]) return;
    this.hard[k] = 1;
    this.version++;
  }

  /** Creep into a cell from one `reach` - 1 cells out (see `reach`): grow it, and keep the shorter way it was reached. */
  creep(k: number, amount: number, faction: number, reach: number): void {
    this.reach[k] = this.frost[k] <= 0 ? reach : Math.min(this.reach[k], reach);
    this.grow(k, amount, faction);
  }

  /** Take up to `amount` off one cell (a reaction using it up, see reactions.ts); it leaves the list at the next thaw. */
  take(k: number, amount: number): void {
    if (this.frost[k] <= 0) return;
    this.frost[k] = Math.max(0, this.frost[k] - amount);
    this.version++;
  }

  /** Add `amount` to one cell, up to the most it holds, as `faction`'s if it was empty (see reactions.ts). */
  grow(k: number, amount: number, faction: number): void {
    if (this.frost[k] <= 0) this.owner[k] = faction;
    this.frost[k] = Math.min(this.rules.most, this.frost[k] + amount);
    if (!this.listed[k]) {
      this.listed[k] = 1;
      this.active.push(k);
    }
    this.version++;
  }

  /** Thaw every patch a little, and melt at once what's burning (see fire.ts). */
  thaw(dt: number, burning: (x: number, z: number) => boolean): void {
    if (this.active.length === 0) return;
    const next: number[] = [];
    for (const k of this.active) {
      const c = this.center(k);
      const fades = this.hard[k] && this.rules.hard ? this.rules.fades * this.rules.hard.fades : this.rules.fades;
      this.frost[k] = burning(c.x, c.z) ? 0 : this.frost[k] - fades * dt;
      if (this.frost[k] > 0) next.push(k);
      else {
        this.frost[k] = 0;
        this.listed[k] = 0;
        this.hard[k] = 0;
        this.reach[k] = 0;
      }
    }
    this.active = next;
    this.version++;
  }

  owners(k: number): number {
    return this.owner[k];
  }

  /** The frosted cells, for the page: cell, frost (negative for hard ice), owner, reach, in fours. */
  snapshot(): number[] {
    const out: number[] = [];
    for (const k of this.active) {
      const f = Math.round(this.frost[k] * 10) / 10;
      out.push(k, this.hard[k] ? -Math.max(0.1, f) : f, this.owner[k], this.reach[k]);
    }
    return out;
  }

  apply(snapshot: number[]): void {
    for (const k of this.active) {
      this.frost[k] = 0;
      this.listed[k] = 0;
      this.hard[k] = 0;
      this.reach[k] = 0;
    }
    this.active = [];
    for (let n = 0; n + 3 < snapshot.length; n += 4) {
      const k = snapshot[n];
      this.frost[k] = Math.abs(snapshot[n + 1]);
      this.hard[k] = snapshot[n + 1] < 0 ? 1 : 0;
      this.reach[k] = snapshot[n + 3];
      this.owner[k] = snapshot[n + 2];
      this.listed[k] = 1;
      this.active.push(k);
    }
    this.version++;
  }

  forEach(visit: (k: number, frost: number) => void): void {
    for (const k of this.active) visit(k, this.frost[k]);
  }
}


/**
 * Thaws the frost (fire melts it outright), and lets chilling units and
 * buildings (see UnitDef.chill) freeze the ground round them.
 */
export function frostSystem(ctx: SimContext): System {
  return {
    name: 'frost',
    update(world, dt) {
      // The reactions' fuel rule (see ruleOn in reactions.ts, not imported here: it imports this file).
      const only = ctx.settings.map.reactionRules;
      const vinesAreFuel = ctx.settings.map.reactions !== false && (only === undefined || only.includes('f'));
      const frost = ctx.frost;
      const burning = (x: number, z: number) => ctx.fire.count > 0 && ctx.fire.heatAt(x, z) > 0.25;
      if (frost.count > 0) frost.thaw(dt, burning);
      // Verdant's tangle withers the same way, and burns away too (see verdant.ts); with
      // ground reactions on it burns as fuel instead, a little at a time (see reactions.ts).
      if (ctx.tangle.count > 0) ctx.tangle.thaw(dt, vinesAreFuel ? () => false : burning);
      // The cold comes off them steadily, every tick, so the edge of an aura doesn't pulse.
      for (const e of world.query(Unit, Transform, Faction)) {
        const chill = world.req(e, Unit).def.chill;
        if (!chill) continue;
        const m = world.get(e, Mover);
        if (m && MOVE_RULES[m.move].flies) continue;
        const t = world.req(e, Transform);
        frost.add(t.x, t.z, chill.radius, chill.rate * dt, world.req(e, Faction).id);
      }
      for (const e of world.query(Building, Transform, Faction)) {
        const chill = world.req(e, Building).def.chill;
        if (!chill || world.has(e, Construction)) continue;
        const t = world.req(e, Transform);
        frost.add(t.x, t.z, chill.radius, chill.rate * dt, world.req(e, Faction).id);
      }
    },
  };
}
