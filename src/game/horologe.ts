import type { Entity, World } from '../core/ecs';
import { Transform } from './components';
import type { SimContext } from './context';
import type { UnitDef, UnitId, WeaponDef } from './units';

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
 *
 * Every other gun a Horologe side fields keeps the beat too (`onTheBeat`):
 * its flak tanks, scout copters, AT troopers, and in a campaign whatever it
 * takes from other doctrines. Each gun's cooldown is rounded to whole beats
 * and what it loses or gains in fire rate is made up in the volley, so its
 * damage per second stays as it was: a fast gun fires a longer burst on the
 * beat (up to `MOST_SHOTS` shots, the rest as heavier rounds), a slow one
 * hits a little harder or softer, and each does `BEAT_BONUS` more on top
 * for the time it spends holding. Beams, flame, melee and launched missiles
 * keep their own time.
 */

/** Seconds from one volley to the next. */
export const BEAT = 3.5;
/** How long a volley takes to run down the line, nearest guns first. */
export const RIPPLE = 0.5;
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
export function onBeat(time: number, faction: number, reach: number, last: number | undefined): boolean {
  const { index, since } = beatOf(time, faction);
  if (last === index) return false;
  const turn = RIPPLE * Math.min(1, Math.max(0, reach));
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

/**
 * How much more damage a gun put on the beat does over time than it did: it
 * spends part of each fight loaded and holding for the beat, and a target
 * that slips out of reach before it comes costs it the shot, so the same
 * damage per second on paper is less in a fight (a cloud probe had Horologe
 * fall from 43% to 28% with none).
 */
export const BEAT_BONUS = 1.2;
/** The longest burst a gun is given to make up for firing only on the beat; past it, each round hits harder. */
export const MOST_SHOTS = 8;
/** The longest a converted burst may take to fire, so a volley still reads as one moment. */
const BURST_SPAN = 1.0;

/** Whether a weapon can be put on the beat: not a beam, a flame, a blow, a launched missile or a strike called in. */
function keepsTime(w: WeaponDef): boolean {
  return !w.beat && w.damage > 0 && !w.melee && !w.ramps && !w.launches && !w.orbital && w.cooldown > 0 && w.projectile !== 'beam' && w.projectile !== 'flame' && w.projectile !== 'ray';
}

/** A weapon put on its side's beat: cooldown in whole beats, with the burst (then damage) changed so its damage per second stays the same. */
export function beatWeapon(w: WeaponDef): WeaponDef {
  const heavy = w.heavy ? beatWeapon(w.heavy) : undefined;
  if (!keepsTime(w)) return heavy === w.heavy ? w : { ...w, heavy };
  const beats = Math.max(1, Math.round(w.cooldown / BEAT));
  const factor = (beats * BEAT) / w.cooldown;
  const burst = Math.max(1, w.burst);
  // A gun that loses most of its shots fires them all at once on the beat; what doesn't fit in a burst goes into each round.
  const more = factor >= 1.5 ? Math.max(1, Math.min(Math.round(factor), Math.floor(MOST_SHOTS / burst))) : 1;
  const shots = burst * more;
  const gap = shots > 1 ? Math.min(w.burstGap > 0 ? w.burstGap : 0.12, BURST_SPAN / (shots - 1)) : w.burstGap;
  return { ...w, beat: true, cooldown: beats * BEAT, burst: shots, burstGap: gap, damage: (w.damage * factor * BEAT_BONUS) / more, heavy };
}

/** A unit with every weapon it can put on the beat put there (see beatWeapon). */
export function beatUnit(def: UnitDef): UnitDef {
  const weapon = beatWeapon(def.weapon);
  const mounts = def.mounts?.map((m) => {
    const w = beatWeapon(m.weapon);
    return w === m.weapon ? m : { ...m, weapon: w };
  });
  const same = weapon === def.weapon && (!def.mounts || mounts!.every((m, k) => m === def.mounts![k]));
  return same ? def : { ...def, weapon, mounts };
}

/** Every unit a side could field, on its beat: what a Horologe side's units are, whatever doctrine they come from. */
export function onTheBeat(units: Record<UnitId, UnitDef>): Record<UnitId, UnitDef> {
  const out = { ...units };
  for (const id of Object.keys(units) as UnitId[]) out[id] = beatUnit(units[id]);
  return out;
}
