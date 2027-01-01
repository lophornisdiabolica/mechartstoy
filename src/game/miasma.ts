import { System, World } from '../core/ecs';
import { Rng } from '../core/rng';
import { MOVE_RULES } from '../world/moveClasses';
import { Building, Construction, Faction, Health, Hit, Mover, Transform, Unit } from './components';
import { SimContext } from './context';
import { FROST_CELL, FrostField, PatchRules } from './frost';
import { organic, UnitDef } from './units';
import { doctrineOf } from './doctrines';
import { applyDamage } from './systems/projectiles';
import * as D from '../core/dmath';

/*
 * Miasma: gas.
 *
 * Gas shells (WeaponDef.gasses) and censers (UnitDef.censes: the censer
 * walkers and the Thurible swing smoking censers) lay a cloud of pale amber
 * gas: a patch field like frost or wet ground (see frost.ts), on the same
 * grid. A cloud drifts with the wind, thins out and fades; it never flows
 * downhill, so it plays the same on flat ground and in the hills.
 *
 * Gas hurts flesh and nothing else: an enemy soldier (anything organic, see
 * `organic` in units.ts) on the ground in it chokes, taking damage straight
 * through armour and through a trench's cover, and staggers toward the
 * thinner air beside it. A unit with a mask (UnitDef.masked: Miasma's
 * grenadiers and mortar crews, and power suits sealed in their armour), or
 * any soldier of a side that wears masks all round (DoctrineDef.masks:
 * Miasma's, so the AT troopers in its squads and any infantry it borrows
 * too) breathes it safely; vehicles, mechs, aircraft and buildings don't notice
 * it. Gas picks no side: it chokes its own side's soldiers as readily as
 * the enemy's, which is why every soldier Miasma fields wears a mask, and
 * why its allies' infantry had better keep out of it. The side that laid a
 * cell only gets the credit for what it kills.
 *
 * A flame touching a cloud sets the whole cloud off at once, in one flash:
 * that's a ground reaction (see reactions.ts, rule `g`), so it belongs to
 * the fire's side.
 *
 * What a watcher sees: pale amber banks rolling slowly across the field
 * from where the gas mortars land and the censer walkers walk, soldiers
 * under them stumbling out and dropping, masked grenadiers walking through
 * untouched, and a cloud going up in a sheet of flame when a flamer finds it.
 *
 * Kept per cell, only for cells with gas, so a battle without Miasma costs
 * nothing but a check each half second.
 */

/** Gas: counts from `holds`, a shell's cloud lasts a quarter of a minute or so, and slows nobody. */
export const GAS_RULES: PatchRules = { holds: 0.4, most: 8, fades: 0.3, pace: 1, deep: 3 };

/** Seconds between the gas moving, the censers swinging and the choking. */
const TICK = 0.5;
/** Damage per second to a soldier in gas at its deepest (GAS_RULES.deep) or thicker; less in thinner gas, down to a third at `holds`. */
export const CHOKE = 4;
/** How far a choking soldier staggers each tick, toward the thinner air, and how long the stagger takes. */
const STAGGER = 0.55;
const STAGGER_TIME = 0.3;
/** How fast the wind carries gas, world units a second. */
export const WIND = 0.35;
/** How fast the wind veers, radians a second at most (it swings slowly back and forth over a battle). */
const VEER = 0.02;
/** Share of a cell's gas that spreads into each cell beside it per second, so a cloud widens and thins as it fades. */
const SPREAD = 0.04;

/** Whether a kind of unit chokes in gas: flesh and blood, with no mask of its own. */
export function chokes(def: UnitDef): boolean {
  return organic(def) && !def.masked;
}

/** Whether a side's soldiers all wear masks (DoctrineDef.masks: Miasma's). */
export function masksOn(ctx: SimContext, faction: number): boolean {
  return faction >= 0 && doctrineOf(ctx, faction).masks === true;
}

/** The wind over a battle: a direction rolled from its seed (its own stream, so nothing else shifts), veering slowly. */
export class Wind {
  private readonly base: number;
  private readonly sway: number;
  private readonly period: number;

  constructor(seed: number) {
    const rng = new Rng(seed).fork(0x6a5c10d);
    this.base = rng.range(0, Math.PI * 2);
    this.sway = rng.range(0.3, 0.9);
    this.period = rng.range(120, 300);
  }

  /** Where the wind blows at a time, as a unit vector. */
  at(time: number): { x: number; z: number } {
    // A slow swing either side of its bearing; never faster than VEER.
    const w = (Math.PI * 2) / this.period;
    const swing = Math.min(this.sway, VEER / w);
    const a = this.base + swing * D.sin(time * w);
    return { x: D.cos(a), z: D.sin(a) };
  }
}

/** Move a share of every cell's gas downwind, and let a little spread to its neighbours. Owners go with the gas. */
function drift(gas: FrostField, wind: { x: number; z: number }, step: number): void {
  const { cols, rows } = gas;
  const moves: number[] = [];
  const carry = Math.min(0.45, (WIND * step) / FROST_CELL);
  const sx = wind.x >= 0 ? 1 : -1;
  const sz = wind.z >= 0 ? 1 : -1;
  const ax = Math.abs(wind.x);
  const az = Math.abs(wind.z);
  const share = ax + az;
  const spread = Math.min(0.2, SPREAD * step);
  gas.forEach((k, amount) => {
    if (amount <= 0) return;
    const i = k % cols;
    const j = (k - i) / cols;
    const push = (n: number, a: number) => {
      if (a > 1e-4) moves.push(k, n, a);
    };
    // Downwind, along x and z in proportion to the wind: gas blown off the map is gone.
    push(i + sx >= 0 && i + sx < cols ? k + sx : -1, (amount * carry * ax) / share);
    push(j + sz >= 0 && j + sz < rows ? k + sz * cols : -1, (amount * carry * az) / share);
    for (const n of [i > 0 ? k - 1 : -1, i < cols - 1 ? k + 1 : -1, j > 0 ? k - cols : -1, j < rows - 1 ? k + cols : -1]) push(n, amount * spread);
  });
  for (let m = 0; m < moves.length; m += 3) {
    const from = moves[m];
    const to = moves[m + 1];
    const a = moves[m + 2];
    const owner = gas.owners(from);
    gas.take(from, a);
    if (to >= 0) gas.grow(to, a, gas.frost[to] > 0 ? gas.owners(to) : owner);
  }
}

/** Where a choking soldier at (x, z) staggers: toward the neighbouring cell with the least gas, or downwind-off if it's all the same. */
function thinnerAir(gas: FrostField, x: number, z: number, wind: { x: number; z: number }): { x: number; z: number } {
  const k = gas.cellAt(x, z);
  let best = { x: -wind.x, z: -wind.z };
  let least = k >= 0 ? gas.frost[k] : 0;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [0.7, 0.7], [0.7, -0.7], [-0.7, 0.7], [-0.7, -0.7]]) {
    const a = gas.at(x + dx * FROST_CELL, z + dz * FROST_CELL);
    if (a < least - 0.05) {
      least = a;
      best = { x: dx, z: dz };
    }
  }
  const d = D.hypot(best.x, best.z) || 1;
  return { x: best.x / d, z: best.z / d };
}

/** How the gas did over a battle, for the sims' report. */
export class GasStats {
  /** Damage it did (after armour, which it ignores anyway), and soldiers it killed. */
  damage = 0;
  kills = 0;
  /** Clouds set off by fire, and the cells they covered. */
  flashes = 0;
  flashCells = 0;
}

/** Swings the censers, moves and thins the gas, and chokes whoever breathes it. */
export function miasmaSystem(ctx: SimContext, seed: number): System {
  const wind = new Wind(seed);
  let acc = 0;
  return {
    name: 'miasma',
    update(world, dt) {
      acc += dt;
      if (acc < TICK) return;
      const step = acc;
      acc = 0;
      const gas = ctx.gas;
      cense(world, ctx, step);
      if (gas.count === 0) return;
      const w = wind.at(world.time);
      drift(gas, w, step);
      gas.thaw(step, () => false);
      if (gas.count === 0) return;
      for (const e of world.query(Unit, Health, Transform, Mover, Faction)) {
        const def = world.req(e, Unit).def;
        if (!chokes(def) || masksOn(ctx, world.req(e, Faction).id)) continue;
        const mover = world.req(e, Mover);
        if (MOVE_RULES[mover.move].flies) continue;
        const t = world.req(e, Transform);
        const k = gas.cellAt(t.x, t.z);
        if (k < 0 || gas.frost[k] < GAS_RULES.holds) continue;
        const owner = gas.owners(k);
        const thick = Math.min(1, gas.frost[k] / GAS_RULES.deep);
        const h = world.req(e, Health);
        const before = h.hp;
        const by: Hit = { source: 'gas', faction: owner, weapon: 'Gas' };
        applyDamage(world, ctx, e, CHOKE * (1 / 3 + (2 / 3) * thick) * step, by, 1);
        ctx.gasStats.damage += Math.max(0, before - h.hp);
        if (before > 0 && h.hp <= 0) ctx.gasStats.kills++;
        // Staggering out, coughing, toward the thinner air (a little lurch, not a run).
        if (h.hp > 0 && !mover.dash) {
          const to = thinnerAir(gas, t.x, t.z, w);
          mover.dash = { vx: (to.x * STAGGER) / STAGGER_TIME, vz: (to.z * STAGGER) / STAGGER_TIME, left: STAGGER_TIME };
        }
      }
    },
  };
}

/** The censers pour out gas round them (UnitDef.censes, on land; a building with one too, once built). */
function cense(world: World, ctx: SimContext, step: number): void {
  for (const e of world.query(Unit, Transform, Faction)) {
    const c = world.req(e, Unit).def.censes;
    if (!c) continue;
    const m = world.get(e, Mover);
    if (m && MOVE_RULES[m.move].flies) continue;
    const t = world.req(e, Transform);
    if (ctx.field.isWater(t.x, t.z) && ctx.field.deckAt(t.x, t.z) === null) continue;
    ctx.gas.add(t.x, t.z, c.radius, c.rate * step, world.req(e, Faction).id);
  }
  for (const e of world.query(Building, Transform, Faction)) {
    const c = world.req(e, Building).def.censes;
    if (!c || world.has(e, Construction)) continue;
    const t = world.req(e, Transform);
    ctx.gas.add(t.x, t.z, c.radius, c.rate * step, world.req(e, Faction).id);
  }
}
