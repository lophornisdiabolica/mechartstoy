import { Entity, System, World } from '../core/ecs';
import { Moods, Unit } from './components';

/*
 * Moods: timed states on a unit, each with a visible mark and a stretch
 * afterwards when it can't come back, so nothing chains forever.
 * - Intimidated (Howl's sound; see howl.ts): infantry go to ground where
 *   they are, don't move, and fire slower (COWED_PACE), then get up and
 *   carry on. For `calm` seconds after, the noise doesn't take again.
 * - Enraged (Serum's darts; see serum.ts): it moves faster (RAGED_SPEED) and
 *   strikes or fires faster (RAGED_PACE), drawn swollen and red. Then it
 *   can't be enraged again for `rageCalm` seconds.
 * - Rattled (Howl's subwoofers): any ground unit; its aim shakes, so its
 *   shots scatter RATTLED_SPREAD times as wide (RATTLED_SPREAD_FOOT for
 *   soldiers), drawn shivering. Another note only keeps it going.
 * - Rallied (Maelstrom's banners; see maelstrom.ts): near a banner of its
 *   element, it reloads RALLIED_PACE times as fast. The banner system keeps
 *   it going while it stays near.
 * The page reads Moods (it's copied in sim/mirror.ts) to draw the squad
 * flat on the ground.
 */

/** How fast an intimidated soldier reloads: firing less, not nothing. */
export const COWED_PACE = 0.4;
/** How much faster an enraged unit moves, and reloads. */
export const RAGED_SPEED = 1.3;
export const RAGED_PACE = 1.5;
/** How much faster a unit rallied by its banner reloads. */
export const RALLIED_PACE = 1.25;
/** How long after a rage ends before another can take, as a share of how long it lasted. */
const RAGE_CALM_SHARE = 1;

/** How long after getting up a soldier can't be intimidated again, as a share of how long it was down. */
const CALM_SHARE = 1.5;

function moodsOf(world: World, e: Entity): Moods {
  return world.get(e, Moods) ?? world.add(e, Moods, { cowed: 0, calm: 0, raged: 0, rageCalm: 0, rattled: 0, rallied: 0 });
}

/** How much wider a rattled unit's shots scatter; a soldier's (a person, not a gun mount) more. */
export const RATTLED_SPREAD = 2;
export const RATTLED_SPREAD_FOOT = 3;

/** Rattle a unit for `seconds` (or longer, if it already is). */
export function rattle(world: World, e: Entity, seconds: number): void {
  const mood = moodsOf(world, e);
  mood.rattled = Math.max(mood.rattled, world.time + seconds);
}

/** Rally a unit for `seconds` (or longer, if it already is): it reloads faster. */
export function rally(world: World, e: Entity, seconds: number): void {
  const mood = moodsOf(world, e);
  mood.rallied = Math.max(mood.rallied, world.time + seconds);
}

/** Whether a unit is rallied by a banner right now. */
export function rallied(world: World, e: Entity): boolean {
  const m = world.get(e, Moods);
  return m !== undefined && m.rallied > world.time;
}

/** Whether a unit is rattled right now. */
export function rattled(world: World, e: Entity): boolean {
  const m = world.get(e, Moods);
  return m !== undefined && m.rattled > world.time;
}

/** How much wider than its weapon's spread a unit's shots scatter for its mood (1 for most). */
export function moodSpread(world: World, e: Entity): number {
  if (!rattled(world, e)) return 1;
  return world.get(e, Unit)?.def.class === 'infantry' ? RATTLED_SPREAD_FOOT : RATTLED_SPREAD;
}

/** Intimidate a soldier for `seconds`, unless it's still calm from the last time. Only infantry; returns whether it took. */
export function cow(world: World, e: Entity, seconds: number): boolean {
  if (world.get(e, Unit)?.def.class !== 'infantry') return false;
  const now = world.time;
  const m = world.get(e, Moods);
  if (m && (m.cowed > now || m.calm > now)) return false;
  const mood = moodsOf(world, e);
  mood.cowed = now + seconds;
  mood.calm = mood.cowed + seconds * CALM_SHARE;
  return true;
}

/** Enrage a unit for `seconds`, unless it's raging or still cooling down from the last time. Returns whether it took. */
export function enrage(world: World, e: Entity, seconds: number): boolean {
  const now = world.time;
  const m = world.get(e, Moods);
  if (m && (m.raged > now || m.rageCalm > now)) return false;
  const mood = moodsOf(world, e);
  mood.raged = now + seconds;
  mood.rageCalm = mood.raged + seconds * RAGE_CALM_SHARE;
  return true;
}

/** Whether a unit is enraged right now. */
export function raged(world: World, e: Entity): boolean {
  const m = world.get(e, Moods);
  return m !== undefined && m.raged > world.time;
}

/** Whether a unit is intimidated right now. */
export function cowed(world: World, e: Entity): boolean {
  const m = world.get(e, Moods);
  return m !== undefined && m.cowed > world.time;
}

/** How fast a unit reloads for its mood (1 for most). */
export function moodPace(world: World, e: Entity): number {
  const m = world.get(e, Moods);
  if (!m) return 1;
  return (m.cowed > world.time ? COWED_PACE : 1) * (m.raged > world.time ? RAGED_PACE : 1) * (m.rallied > world.time ? RALLIED_PACE : 1);
}

/** Drops Moods once nothing in it is running, so most units carry none. */
export function moodsSystem(): System {
  let next = 0;
  return {
    name: 'moods',
    update(world) {
      if (world.time < next) return;
      next = world.time + 1;
      const done: Entity[] = [];
      for (const e of world.query(Moods)) {
        const m = world.req(e, Moods);
        if (m.cowed <= world.time && m.calm <= world.time && m.raged <= world.time && m.rageCalm <= world.time && m.rattled <= world.time && m.rallied <= world.time) done.push(e);
      }
      for (const e of done) world.remove(e, Moods);
    },
  };
}
