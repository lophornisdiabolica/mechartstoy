import type { Entity, World } from '../core/ecs';
import { Transform } from './components';
import type { SimContext } from './context';
import type { WeaponDef } from './units';

/*
 * Horologe: the clockwork army that fires on one beat. Every weapon marked
 * `WeaponDef.beat` holds once it's loaded and its target is in reach, and
 * lets go only on its side's beat, so the whole army's guns go off together
 * in one heavy volley, then a pause (`BEAT` seconds) while they reload and
 * the army walks on. Movement is untouched: only the trigger waits.
 *
 * The beat is a pure function of sim time and the side's faction id, so it
 * replays exactly and the page can show it (the Grand Orrery's rings step
 * on it, clock faces tick) without anything new copied from the worker.
 *
 * A whole army's muzzle flashes on one frame would strobe, so each volley
 * ripples down the line over `RIPPLE` seconds, the guns nearest what they
 * shoot at first. A gun that misses its moment (still turning, out of
 * reach) can still fire until `WINDOW` after the beat; after that it waits
 * for the next one.
 *
 * Beat weapons' cooldowns are whole beats (a test holds them to it): one
 * beat for most, two for the mortar walkers. Their damage is set for that
 * cadence, which is what makes each hit heavy; the cooldown in the data is
 * also what a side's strength reads (offensive.ts), so no special case.
 */

/** Seconds from one volley to the next. */
export const BEAT = 3.5;
/** How long a volley takes to run down the line, nearest guns first. */
export const RIPPLE = 0.5;
/** How long the ripple takes with the battle's settings: none when its volleys go off all at once. */
export function rippleOf(together: boolean | undefined): number {
  return together ? 0 : RIPPLE;
}
/** How long after the beat a gun may still fire on it. */
export const WINDOW = 1.4;

/** Where in its beat a side starts, as a share of one: sides don't all keep the same time. */
function offset(faction: number): number {
  const k = (faction * 0.381966) % 1;
  return k * BEAT;
}

/** The side's beat: which one it's on (counting from the battle's start), and how long ago it struck. */
export function beatOf(time: number, faction: number): { index: number; since: number } {
  const t = time - offset(faction);
  const index = Math.floor(t / BEAT);
  return { index, since: t - index * BEAT };
}

/**
 * Whether a beat weapon may fire now: its side's beat struck no more than
 * WINDOW ago, its own place in the ripple has come (`reach` is how far its
 * target is as a share of its range, 0 to 1), and it hasn't already fired
 * on this beat (`last`, the beat it last fired on).
 */
export function onBeat(time: number, faction: number, reach: number, last: number | undefined, ripple = RIPPLE): boolean {
  const { index, since } = beatOf(time, faction);
  if (last === index) return false;
  const turn = ripple * Math.min(1, Math.max(0, reach));
  return since >= turn && since <= WINDOW;
}

/**
 * The cooldown after a beat weapon fires: until the beat it's next due on,
 * its cooldown in whole beats (at least one) from the beat it fired on, so
 * a late shot doesn't make it miss the next one.
 */
export function beatCooldown(w: WeaponDef, time: number, faction: number): number {
  const beats = Math.max(1, Math.round(w.cooldown / BEAT));
  const { since } = beatOf(time, faction);
  return beats * BEAT - since;
}

/** The beat each side last sent a 'volley' for, per battle. */
const volleys = new WeakMap<SimContext, Map<number, number>>();

/**
 * A beat gun of `faction`'s has just fired: returns the beat it fired on,
 * and the first gun to fire on a beat sends the side's 'volley' event (the
 * volley's sound; see audio/battleAudio.ts).
 */
export function struck(ctx: SimContext, world: World, e: Entity, faction: number): number {
  const { index } = beatOf(world.time, faction);
  let sides = volleys.get(ctx);
  if (!sides) volleys.set(ctx, (sides = new Map()));
  if (sides.get(faction) !== index) {
    sides.set(faction, index);
    const t = world.req(e, Transform);
    ctx.events.emit('volley', { x: t.x, y: t.y, z: t.z, faction });
  }
  return index;
}
