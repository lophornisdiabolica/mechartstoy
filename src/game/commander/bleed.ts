import { Entity, World } from '../../core/ecs';
import { MOVE_RULES } from '../../world/moveClasses';
import { Armed, Faction, Guard, Health, Mover, Transform, Unit } from '../components';
import { SimContext } from '../context';
import { fightingStrength } from '../offensive';
import * as D from '../../core/dmath';

/*
 * Don't sit and bleed. An army massing at its rally point for the next
 * attack can be shelled there by things it can't shoot back at: boats off
 * the shore, long-range guns behind the enemy's lines, aircraft when it has
 * no flak. Waiting for 70% of its cap then never ends, because it loses
 * units as fast as it builds them (a trace of a wet Tidewater battle had the
 * land side attacking only 15 to 44% of the time). With the *Under fire*
 * setting, each Commander keeps count of the health its units at the rally
 * point lose to fire they can't answer, and once that's a real share of
 * them:
 *
 * - it moves the rally point back, away from what's shelling it (at most
 *   MOVES_MOST times between attacks), so a watcher sees the army pull back
 *   out of reach;
 * - if it still bleeds after that, the side stops waiting and goes with
 *   what it has, as long as it's still strong enough for the enemy's base
 *   at the least margin (see Offensive.update).
 *
 * Fire counts as unanswerable when the attacker outranges the longest gun
 * at the rally point (boats and long artillery), or it flies and the side
 * has little anti-air for the enemy's aircraft. The shift lasts until the
 * next attack sets out.
 */

/** Units this close to the rally point count as massing there. */
const RALLY_NEAR = 16;
/** Seconds for the count of health lost to halve. */
const HALF_LIFE = 45;
/** Health lost to unanswered fire, as a share of the health massing, that counts as bleeding. */
const BLEEDING = 0.12;
/** An attacker this much longer-ranged than the longest gun at the rally point can't be answered from it. */
const OUTRANGED = 2;
/** Anti-air under this share of the enemy's air strength can't answer aircraft. */
const LITTLE_AA = 0.3;
/** How far a rally point moves at a time, at most this many times between attacks, waiting this long in between. */
const STEP = 12;
const MOVES_MOST = 2;
const SETTLE = 25;
/** How far round the rally point the Commander looks for what's shelling it. */
const LOOK = 45;

export class Bleeding {
  /** Per side: health lost lately to unanswered fire at the rally point (decayed), and the health massing there. */
  lost: number[] = [];
  massed: number[] = [];
  /** Per side: whether it's bleeding even after moving, and so goes now (see Offensive.update). */
  urgent: boolean[] = [];
  private moves: number[] = [];
  private movedAt: number[] = [];
  private seenAt: number[] = [];
  /** Health of each unit at a rally point last update. */
  private hp = new Map<Entity, number>();

  update(world: World, ctx: SimContext): void {
    if (!ctx.settings.armies.bleed) return;
    const time = world.time;
    const hp = new Map<Entity, number>();
    for (let side = 0; side < ctx.sides.count; side++) {
      const orders = ctx.orders[side];
      const target = ctx.sides.target(side, ctx.offensive.attack(side, time));
      if (ctx.sides.eliminated[side] || target === null || ctx.offensive.attacking(side, time) || orders.rally !== null || orders.stance !== 'auto') {
        this.reset(ctx, side);
        continue;
      }
      const rally = ctx.lanes.rally(side, target, 0);
      // Who's massing there, and the longest gun among them.
      const here: Entity[] = [];
      let reach = 0;
      ctx.grid.forEachNear(rally.x, rally.z, RALLY_NEAR, (e: Entity) => {
        if (world.get(e, Faction)?.id !== side || !world.has(e, Unit) || world.has(e, Guard)) return;
        const mover = world.get(e, Mover);
        if (!mover || mover.move === 'naval' || MOVE_RULES[mover.move].flies) return;
        here.push(e);
        const w = world.get(e, Armed)?.weapon;
        if (w && !w.melee && w.targets !== 'air') reach = Math.max(reach, w.range);
      });
      const picture = ctx.commander.sides[side];
      const noAA = picture.enemyAir > 0 && picture.antiAir < picture.enemyAir * LITTLE_AA;
      let lost = 0;
      let massed = 0;
      for (const e of here) {
        const h = world.req(e, Health);
        massed += h.max;
        const before = this.hp.get(e);
        hp.set(e, h.hp);
        if (before === undefined || h.hp >= before || !h.lastHit) continue;
        const by = ctx.units[h.lastHit.source as keyof typeof ctx.units];
        if (!by?.weapon) continue;
        const flies = MOVE_RULES[by.move].flies;
        if ((flies && noAA) || (!flies && by.weapon.range > reach + OUTRANGED)) lost += before - h.hp;
      }
      const dt = time - (this.seenAt[side] ?? time);
      this.seenAt[side] = time;
      this.lost[side] = (this.lost[side] ?? 0) * D.pow(0.5, dt / HALF_LIFE) + lost;
      this.massed[side] = massed;
      if (massed <= 0 || this.lost[side] < massed * BLEEDING) continue;
      // Bleeding: move back out of reach if it can, else go.
      if ((this.moves[side] ?? 0) < MOVES_MOST && time - (this.movedAt[side] ?? -Infinity) >= SETTLE && this.moveBack(world, ctx, side, rally, reach)) {
        this.moves[side] = (this.moves[side] ?? 0) + 1;
        this.movedAt[side] = time;
        this.lost[side] /= 2;
      } else if (time - (this.movedAt[side] ?? -Infinity) >= SETTLE) {
        this.urgent[side] = true;
      }
    }
    this.hp = hp;
  }

  /** Clear a side's count and shift: its army has set out (or it's under the player's orders). */
  private reset(ctx: SimContext, side: number): void {
    this.lost[side] = 0;
    this.urgent[side] = false;
    this.moves[side] = 0;
    ctx.lanes.shifts[side] = null;
  }

  /**
   * Move a side's rally point STEP away from the enemies about it that it can't answer (their middle, weighted by
   * strength), onto ground land units can stand on. False if there's nothing to move from or nowhere to go.
   */
  private moveBack(world: World, ctx: SimContext, side: number, rally: { x: number; z: number }, reach: number): boolean {
    let sx = 0;
    let sz = 0;
    let sum = 0;
    ctx.grid.forEachNear(rally.x, rally.z, LOOK, (e: Entity) => {
      const f = world.get(e, Faction);
      if (!f || f.id < 0 || !ctx.sides.hostile(side, f.id)) return;
      const def = world.get(e, Unit)?.def;
      const w = world.get(e, Armed)?.weapon;
      if (!def || !w || w.melee) return;
      if (!MOVE_RULES[def.move].flies && w.range <= reach + OUTRANGED) return;
      const t = world.req(e, Transform);
      const s = fightingStrength(world, e);
      sx += t.x * s;
      sz += t.z * s;
      sum += s;
    });
    if (sum <= 0) return false;
    const cx = sx / sum;
    const cz = sz / sum;
    const d = Math.max(0.1, D.hypot(rally.x - cx, rally.z - cz));
    const old = ctx.lanes.shifts[side] ?? { x: 0, z: 0 };
    for (const k of [1, 0.6, 0.3]) {
      // Straight away from them, or failing that, angled toward home.
      const home = ctx.field.baseSites[side];
      const away = { x: (rally.x - cx) / d, z: (rally.z - cz) / d };
      const hd = Math.max(0.1, D.hypot(home.x - rally.x, home.z - rally.z));
      for (const dir of [away, { x: (away.x + (home.x - rally.x) / hd) / 2, z: (away.z + (home.z - rally.z) / hd) / 2 }]) {
        const p = { x: rally.x + dir.x * STEP * k, z: rally.z + dir.z * STEP * k };
        if (!ctx.lanes.standable(p)) continue;
        ctx.lanes.shifts[side] = { x: old.x + p.x - rally.x, z: old.z + p.z - rally.z };
        return true;
      }
    }
    return false;
  }
}
