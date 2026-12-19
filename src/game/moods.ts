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
 * - Humming (Howl's subwoofers): any ground unit, primed so the next sonic
 *   hit throws it further and hurts more (see howl.ts). No calm after: the
 *   hit that spends it is the limit.
 * The page reads Moods (it's copied in sim/mirror.ts) to draw the squad
 * flat on the ground.
 */

/** How fast an intimidated soldier reloads: firing less, not nothing. */
export const COWED_PACE = 0.4;
/** How much faster an enraged unit moves, and reloads. */
export const RAGED_SPEED = 1.3;
export const RAGED_PACE = 1.5;
/** How long after a rage ends before another can take, as a share of how long it lasted. */
const RAGE_CALM_SHARE = 1;

/** How long after getting up a soldier can't be intimidated again, as a share of how long it was down. */
const CALM_SHARE = 1.5;

function moodsOf(world: World, e: Entity): Moods {
  return world.get(e, Moods) ?? world.add(e, Moods, { cowed: 0, calm: 0, raged: 0, rageCalm: 0, hums: 0 });
}

/** Set a unit humming for `seconds` (or longer, if it already is). */
export function hum(world: World, e: Entity, seconds: number): void {
  const mood = moodsOf(world, e);
  mood.hums = Math.max(mood.hums, world.time + seconds);
}

/** Whether a unit hums right now; `spend` stops it. */
export function humming(world: World, e: Entity, spend = false): boolean {
  const m = world.get(e, Moods);
  if (!m || m.hums <= world.time) return false;
  if (spend) m.hums = 0;
  return true;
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
  return (m.cowed > world.time ? COWED_PACE : 1) * (m.raged > world.time ? RAGED_PACE : 1);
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
        if (m.cowed <= world.time && m.calm <= world.time && m.raged <= world.time && m.rageCalm <= world.time && m.hums <= world.time) done.push(e);
      }
      for (const e of done) world.remove(e, Moods);
    },
  };
}
