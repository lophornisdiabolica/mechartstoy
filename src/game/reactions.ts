import { Entity, System, World } from '../core/ecs';
import { MOVE_RULES } from '../world/moveClasses';
import { Faction, Health, Hit, Mover, Transform, Unit } from './components';
import { SimContext } from './context';
import { FIRE_CELL, LIT } from './fire';
import { FROST_CELL, FROZEN, FrostField, PatchRules } from './frost';
import { WET_RULES } from './tempest';
import { TANGLE_RULES } from './verdant';
import { GAS_RULES } from './miasma';
import { applyDamage } from './systems/projectiles';

/*
 * Ground reactions (the Ground reactions setting, `map.reactions`): the
 * ground effects meet and change each other, by a few rules about what
 * they are, not about which doctrine made them.
 *
 * - Heat and water make steam. Fire on wet ground (Tempest's soak, Maelstrom's
 *   storm shells) boils it: the fire goes out, the water is used up, and a
 *   cloud of scalding steam stands there and in the cells round it for
 *   about five seconds. Fire on frost does the same to the frost, and keeps
 *   burning. The steam is the fire's side's: it scalds that side's enemies
 *   on the ground in it, straight through armour, about as hard as a
 *   flamer's fire.
 * - Vines are fuel. Fire on tangle doesn't wipe it out at once: the vines
 *   burn down over a couple of seconds, keeping the fire alight, and the
 *   fire runs on along the tangle beside it, as the fire's side's fire. So
 *   enemies held in burning vines burn.
 * - Water feeds vines. Tangle on wet ground doesn't wither while it's wet,
 *   grows thick (dragging as hard as it ever does), and creeps out over
 *   the wet ground next to it, but no more than VINE_REACH cells from
 *   where it was laid (FrostField.reach), so it can't follow rain across
 *   the map. Wet vines don't burn (wet ground puts fire
 *   out, into steam).
 * - Cold freezes water. Frost on wet ground draws the water into it and
 *   freezes into hard ice (FrostField.hard): deep ice that slows enemies
 *   much more than frost does (as much as tangle) and thaws at half the
 *   rate, drawn with ice spikes standing up out of it.
 * - Fire sets off gas. A flame touching a cloud of Miasma's gas (see
 *   miasma.ts) sets the whole cloud off at once, every cell joined to the
 *   one it touched: one sheet of flame, a burst that hurts the fire's side's
 *   enemies on the ground in it (vehicles too, less through armour), and the
 *   gas is gone. So flamers burn a way through gas, and a cloud over their
 *   enemies is a bomb waiting for a spark.
 *
 * What a watcher sees: white steam billowing where flame meets puddles or
 * ice, fire racing along vine patches, vines spreading across puddles,
 * puddles freezing into spiky white ice, amber clouds going up in one flash.
 *
 * The fields share one grid (cells of FROST_CELL, the same as fire's), so a
 * cell of one is the same ground as a cell of another. Steam is kept on its
 * own patch field here; the page only sees it through `steam` events.
 */

/** Steam: counts from `holds`, a boiled patch holds about five seconds of it, slows nobody. */
export const STEAM_RULES: PatchRules = { holds: 0.3, most: 6, fades: 0.8, pace: 1, deep: 1 };
/** Steam a boiled wet patch gives off, and the share of it that billows into each cell beside it. */
const BOIL_STEAM = 4;
const BILLOW = 0.5;
/** Water a boil uses up. */
const BOIL_WATER = 2;
/** Steam per unit of frost melted, and the most one melt gives. */
const MELT_STEAM = 0.8;
/** Seconds between scalds. */
const SCALD_EVERY = 0.5;
/** Damage per second to an enemy in steam (straight through armour). */
const SCALD = 12;
/** Tangle a burning cell uses up per second. */
const FUEL_BURN = 2;
/** Heat burning vines add to their cell per second, keeping it alight. */
const FLARE = 0.7;
/** Heat burning vines pass per second to tangle in each cell beside them. */
const CATCH = 0.6;
/** Tangle per second watered vines gain, and pass to wet ground beside them once thick. */
const GROW = 1.2;
const CREEP = 0.4;
/** How many cells out from where they were laid watered vines creep at most (the setting's `vineReach` overrides it, for sims). */
export const VINE_REACH = 3;
/** What a gas flash does to each thing on the ground in it, and how much of its armour it ignores. */
const FLASH = 24;
const FLASH_PIERCE = 0.5;
/** Heat a flash leaves in each of its cells: a moment's burning ground. */
const FLASH_HEAT = 0.6;
/** Most cells one flash takes (a whole cloud, but not a map-sized one at once). */
const FLASH_MOST = 600;
/** Water per second frost draws in from wet ground, and frost it makes of each unit of water. */
const FREEZE = 2;
const ICE_PER_WATER = 2;

if (FIRE_CELL !== FROST_CELL) throw new Error('reactions.ts needs fire and frost on the same grid');

export function reactionsOn(ctx: SimContext): boolean {
  return ctx.settings.map.reactions !== false;
}

/**
 * The four rules, by letter, for turning them on one at a time (the
 * setting's `reactionRules`, for measuring each one's part in sims):
 * s steam, f vines as fuel, w watered vines, i hard ice, g gas flash.
 */
export type ReactionRule = 's' | 'f' | 'w' | 'i' | 'g';
export const REACTION_RULES: ReactionRule[] = ['s', 'f', 'w', 'i', 'g'];

/** Whether one rule is on (all four are, unless `reactionRules` names some). */
export function ruleOn(ctx: SimContext, rule: ReactionRule): boolean {
  const only = ctx.settings.map.reactionRules;
  return reactionsOn(ctx) && (only === undefined || only.includes(rule));
}

/** How much each rule did over a battle, for the sims' report (see sim/simulate.ts). Steam damage is what it took off, after armour. */
export class ReactionStats {
  /** Wet patches boiled, frost patches melted into steam, and the damage the steam did. */
  boiled = 0;
  melted = 0;
  steamDamage = 0;
  /** Seconds of vines burning as fuel (summed over cells), and tangle cells the fire ran on to. */
  fuelSeconds = 0;
  caught = 0;
  /** Tangle grown on wet ground, and cells it crept on to. */
  grown = 0;
  crept = 0;
  /** Water frozen into ice, and the frost it made. */
  frozen = 0;
}

/** Steam's field and the fire each patch came from (for kill credit). */
export class Steam {
  readonly field: FrostField;
  private readonly hits = new Map<number, Hit>();

  constructor(ctx: SimContext) {
    this.field = new FrostField(ctx.field, STEAM_RULES);
  }

  add(ctx: SimContext, k: number, amount: number, by: Hit): void {
    const before = this.field.frost[k];
    this.field.grow(k, amount, by.faction);
    this.hits.set(k, by);
    // It billows out into the cells round it, a little thinner.
    const { cols, rows } = this.field;
    const i = k % cols;
    const j = (k - i) / cols;
    for (const n of [i > 0 ? k - 1 : -1, i < cols - 1 ? k + 1 : -1, j > 0 ? k - cols : -1, j < rows - 1 ? k + cols : -1]) {
      if (n < 0) continue;
      if (this.field.frost[n] <= 0) this.hits.set(n, by);
      this.field.grow(n, amount * BILLOW, this.field.frost[n] > 0 ? this.field.owners(n) : by.faction);
    }
    if (before < 1) {
      const c = this.field.center(k);
      ctx.events.emit('steam', { x: c.x, y: ctx.field.heightAt(c.x, c.z), z: c.z, size: Math.min(1.5, amount / BOIL_STEAM + 0.3) });
    }
  }

  hit(k: number): Hit {
    return this.hits.get(k) ?? { source: 'flameTrooper', faction: this.field.owners(k) };
  }
}

/** A flame reaches gas at cell `k`: the whole cloud joined to it goes up at once (see the header). */
function flash(world: World, ctx: SimContext, k: number, by: Hit): void {
  const { gas, fire } = ctx;
  const cols = gas.cols;
  const rows = gas.rows;
  const cells: number[] = [k];
  const seen = new Set<number>(cells);
  for (let n = 0; n < cells.length && cells.length < FLASH_MOST; n++) {
    const c = cells[n];
    const i = c % cols;
    const j = (c - i) / cols;
    for (const m of [i > 0 ? c - 1 : -1, i < cols - 1 ? c + 1 : -1, j > 0 ? c - cols : -1, j < rows - 1 ? c + cols : -1]) {
      if (m < 0 || seen.has(m) || gas.frost[m] < GAS_RULES.holds) continue;
      seen.add(m);
      cells.push(m);
    }
  }
  const struck = new Set<Entity>();
  for (const c of cells) {
    const at = gas.center(c);
    const thick = Math.min(1, gas.frost[c] / GAS_RULES.deep);
    gas.take(c, gas.frost[c]);
    fire.heatCell(c, FLASH_HEAT, by.faction, by.source);
    ctx.events.emit('gasFlash', { x: at.x, y: ctx.field.heightAt(at.x, at.z), z: at.z, size: 0.6 + 0.6 * thick });
    ctx.grid.forEachNear(at.x, at.z, FROST_CELL, (e) => {
      if (struck.has(e) || !world.has(e, Unit) || !world.has(e, Health)) return;
      const m = world.get(e, Mover);
      if (!m || MOVE_RULES[m.move].flies) return;
      const t = world.req(e, Transform);
      if (gas.cellAt(t.x, t.z) !== c) return;
      if (!ctx.sides.hostile(by.faction, world.req(e, Faction).id)) return;
      struck.add(e);
    });
  }
  for (const e of [...struck].sort((a, b) => a - b)) applyDamage(world, ctx, e, FLASH, by, FLASH_PIERCE);
  ctx.gasStats.flashes++;
  ctx.gasStats.flashCells += cells.length;
}

/** Runs the reactions each tick (before the fire cools and the frost thaws), and scalds what stands in steam. */
export function reactionSystem(ctx: SimContext): System & { steam: Steam } {
  const steam = new Steam(ctx);
  const { fire, frost, tangle, wet } = ctx;
  const stats = ctx.reactionStats;
  const hardIce = ruleOn(ctx, 'i');
  const watered = ruleOn(ctx, 'w');
  const boils = ruleOn(ctx, 's');
  const fuel = ruleOn(ctx, 'f');
  const flashes = ruleOn(ctx, 'g');
  const { gas } = ctx;
  const vineReach = ctx.settings.map.vineReach ?? VINE_REACH;
  const cols = frost.cols;
  const rows = frost.rows;
  let scaldAt = 0;
  const hot: number[] = [];
  return {
    name: 'reactions',
    steam,
    update(world, dt) {
      // Cold freezes water, and water feeds vines.
      if (wet.count > 0 && (hardIce || watered)) {
        wet.forEach((k, w) => {
          if (w < WET_RULES.holds) return;
          if (hardIce && frost.frost[k] >= FROZEN) {
            const drawn = Math.min(w, FREEZE * dt);
            wet.take(k, drawn);
            frost.grow(k, drawn * ICE_PER_WATER, frost.owners(k));
            frost.harden(k);
            stats.frozen += drawn;
          }
          const t = tangle.frost[k];
          if (watered && t > 0) {
            // Make up what it withers this tick, and then some.
            tangle.grow(k, (TANGLE_RULES.fades + GROW) * dt, tangle.owners(k));
            stats.grown += GROW * dt;
            if (t >= TANGLE_RULES.deep && tangle.reach[k] < vineReach) {
              const i = k % cols;
              const j = (k - i) / cols;
              for (const n of [i > 0 ? k - 1 : -1, i < cols - 1 ? k + 1 : -1, j > 0 ? k - cols : -1, j < rows - 1 ? k + cols : -1]) {
                if (n < 0 || wet.frost[n] < WET_RULES.holds || tangle.frost[n] >= TANGLE_RULES.deep) continue;
                if (tangle.frost[n] <= 0) stats.crept++;
                tangle.creep(n, CREEP * dt, tangle.owners(k), tangle.reach[k] + 1);
              }
            }
          }
        });
      }
      // Heat meets water, frost and vines.
      if (fire.count > 0 && (boils || fuel || (flashes && gas.count > 0))) {
        hot.length = 0;
        fire.forEach((k, heat) => {
          if (heat >= LIT) hot.push(k);
        });
        for (const k of hot) {
          const by = fire.hit(k);
          if (flashes && gas.count > 0 && gas.frost[k] >= GAS_RULES.holds) flash(world, ctx, k, by);
          // Wet ground puts fire out (tempest.ts does it anyway, a moment later); with steam, it boils.
          if (wet.frost[k] >= WET_RULES.holds) {
            if (!boils) continue;
            wet.take(k, BOIL_WATER);
            fire.heat[k] = 0;
            fire.version++;
            steam.add(ctx, k, BOIL_STEAM, by);
            stats.boiled++;
            continue;
          }
          if (boils && frost.frost[k] > 0) {
            steam.add(ctx, k, Math.min(BOIL_STEAM, frost.frost[k] * MELT_STEAM), by);
            frost.take(k, frost.frost[k]);
            stats.melted++;
          }
          if (fuel && tangle.frost[k] > 0) {
            tangle.take(k, FUEL_BURN * dt);
            stats.fuelSeconds += dt;
            fire.heatCell(k, FLARE * dt, by.faction, by.source);
            const i = k % cols;
            const j = (k - i) / cols;
            for (const n of [i > 0 ? k - 1 : -1, i < cols - 1 ? k + 1 : -1, j > 0 ? k - cols : -1, j < rows - 1 ? k + cols : -1]) {
              if (n < 0 || tangle.frost[n] < TANGLE_RULES.holds || fire.heat[n] >= LIT) continue;
              if (fire.heat[n] + CATCH * dt >= LIT) stats.caught++;
              fire.heatCell(n, CATCH * dt, by.faction, by.source);
            }
          }
        }
      }
      if (steam.field.count === 0) return;
      steam.field.thaw(dt, () => false);
      if (world.time < scaldAt) return;
      scaldAt = world.time + SCALD_EVERY;
      for (const e of world.query(Unit, Health, Transform, Mover)) {
        if (MOVE_RULES[world.req(e, Mover).move].flies) continue;
        const t = world.req(e, Transform);
        const k = steam.field.cellAt(t.x, t.z);
        if (k < 0 || steam.field.frost[k] < STEAM_RULES.holds) continue;
        if (!ctx.sides.hostile(steam.field.owners(k), world.req(e, Faction).id)) continue;
        const h = world.req(e, Health);
        const before = h.hp;
        applyDamage(world, ctx, e, SCALD * SCALD_EVERY, steam.hit(k), 1);
        stats.steamDamage += Math.max(0, before - h.hp);
      }
    },
  };
}
