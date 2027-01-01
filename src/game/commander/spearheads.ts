import { World } from '../../core/ecs';
import { MOVE_RULES } from '../../world/moveClasses';
import { SimContext } from '../context';
import { Armed } from '../components';
import { MAP_SIZES } from '../settings';

/*
 * The spearhead (a tactics sheet job, see tactics.ts and the role tactics
 * plan): at the start of each attack, the squads whose units lean More or
 * Prefer toward spearhead set out first and lead it, and the rest of the
 * attack keeps a little way behind them, so a watcher sees one group out in
 * front and the army following. It's a job only a sheet fills: with no unit
 * leaning toward it there's no spearhead, and attacks go as they always did.
 *
 * The others hold back only while the spearhead is leading: once it's in a
 * fight (any of it fired in the last few seconds), has been out LEAD
 * seconds, is spent, or is most of the way to the enemy base, the whole
 * attack closes up and goes in together. Until then the spearhead in turn
 * waits if it gets well ahead of the rest's average (AHEAD), so it isn't
 * caught out alone. Leaning the slowest units into it
 * makes the attack land as one body instead of a straggling line. Boats and
 * aircraft never wait.
 */

/** The spearhead's usual size: this share of the side's strength at most (grown by its units' leans, see Tactics.size). */
const SHARE = 0.25;
/** Squads lean toward it at this average or more (More is 1, Prefer 2). */
const LEANS_FROM = 1;
/** How far behind the spearhead's foremost unit the rest keep, as a share of the way between the bases. */
export const GAP = 0.05;
/** ...and the spearhead keeps no further than this ahead of the rest's average. */
const AHEAD = 0.12;
/** Seconds (on a medium map) the spearhead leads before the rest close up... */
const LEAD = 50;
/** ...and the share of its strength at which it's spent, and the share of the way at which it's arrived. */
const SPENT = 0.5;
const ARRIVED = 0.75;
/** It's in a fight once any of it has fired within this many seconds. */
const FIGHTING = 3;

interface Spearhead {
  side: number;
  attack: number;
  target: number;
  squads: Set<number>;
  launch: number;
  since: number;
  /** How far along the way its foremost unit is (see Lanes.progress); null once it no longer leads. */
  lead: number | null;
  /** How far along the way the rest of the attack is, on average. */
  body: number;
}

/** Each side's spearhead for its current attack (worker only). */
export class Spearheads {
  private heads: Spearhead[] = [];

  /** Whether a squad is on its side's spearhead. */
  forSquad(squad: number): boolean {
    return this.heads.some((h) => h.squads.has(squad));
  }

  /** Whether a squad of the attack, `progress` along the way (see Lanes.progress), should wait for its side's spearhead to get ahead. */
  holdsBack(side: number, squad: number, progress: number): boolean {
    const h = this.heads.find((x) => x.side === side);
    if (h === undefined || h.lead === null) return false;
    // The spearhead itself waits if it gets too far ahead of the rest, so it isn't caught out alone.
    return h.squads.has(squad) ? progress > h.body + AHEAD : progress > h.lead - GAP;
  }

  /** The spearheads' squads, for counting (see sim/trace.ts). */
  get squads(): ReadonlySet<number>[] {
    return this.heads.map((h) => h.squads);
  }

  /** Re-plan every side's spearhead. `busy` says whether a squad is on another job. */
  update(world: World, ctx: SimContext, busy: (squad: number) => boolean): void {
    const time = world.time;
    const scale = Math.max(1, ctx.field.config.cols / MAP_SIZES.medium.cols);
    const { roster, tactics } = ctx.commander;
    const kept: Spearhead[] = [];
    for (let side = 0; side < ctx.sides.count; side++) {
      if (ctx.sides.eliminated[side]) continue;
      const orders = ctx.orders[side];
      if (orders.stance !== 'auto' || orders.rally !== null || ctx.sides.recalling[side] || !ctx.offensive.attacking(side, time)) continue;
      const attack = ctx.offensive.attack(side, time);
      const target = ctx.sides.target(side, attack);
      if (target === null) continue;
      // Each squad's strength, and of the side's.
      let army = 0;
      const strength = new Map<number, number>();
      for (const m of roster.members) {
        if (m.side !== side || !m.health || m.def.builds) continue;
        army += m.strength;
        strength.set(m.squad, (strength.get(m.squad) ?? 0) + m.strength);
      }
      let head = this.heads.find((h) => h.side === side && h.attack === attack && h.target === target);
      if (!head) {
        // Picked once, as the attack sets out: land squads leaning into it, Prefer first, strongest first.
        const land = new Set<number>();
        const not = new Set<number>();
        for (const m of roster.members) {
          if (m.side !== side) continue;
          if (m.move === 'naval' || MOVE_RULES[m.move].flies || m.def.role === 'artillery' || m.def.builds) not.add(m.squad);
          else land.add(m.squad);
        }
        const free = [...land].filter((q) => !not.has(q) && !busy(q) && tactics.lean(q, 'spearhead') >= LEANS_FROM);
        if (free.length === 0) continue;
        free.sort((a, b) => tactics.tier(a, 'spearhead') - tactics.tier(b, 'spearhead') || strength.get(b)! - strength.get(a)! || a - b);
        const cap = army * SHARE * tactics.size(side, 'spearhead');
        const squads = new Set<number>();
        let launch = 0;
        for (const q of free) {
          const s = strength.get(q) ?? 0;
          if (squads.size > 0 && launch + s > cap) continue;
          squads.add(q);
          launch += s;
        }
        head = { side, attack, target, squads, launch, since: time, lead: 0, body: 0 };
      }
      // Where its foremost unit is, and whether it still leads.
      let left = 0;
      let lead = -Infinity;
      let fighting = false;
      let body = 0;
      let bodyUnits = 0;
      for (const m of roster.members) {
        if (m.side !== side) continue;
        if (!head.squads.has(m.squad)) {
          if (m.move !== 'naval' && !MOVE_RULES[m.move].flies && m.def.role !== 'artillery' && !m.def.builds && !busy(m.squad)) {
            body += ctx.lanes.progress(side, target, m.x, m.z);
            bodyUnits++;
          }
          continue;
        }
        left += m.strength;
        lead = Math.max(lead, ctx.lanes.progress(side, target, m.x, m.z));
        const armed = world.get(m.e, Armed);
        if (armed && time - armed.firedAt < FIGHTING) fighting = true;
      }
      head.body = bodyUnits > 0 ? body / bodyUnits : lead;
      head.lead = head.lead !== null && !fighting && left > head.launch * SPENT && lead < ARRIVED && time - head.since < LEAD * scale ? lead : null;
      kept.push(head);
    }
    this.heads = kept;
  }
}
