import type { Entity } from '../core/ecs';
import type { Armed } from './components';
import type { WeaponDef } from './units';

/*
 * Beams that build up (WeaponDef.ramps; Lumen): a beam weapon held on the
 * same target hits harder the longer it holds, from its plain damage up to
 * `most` times that after `time` seconds, and the beam is drawn thicker and
 * brighter as it goes, so a watcher sees a thin beam flare up on whatever
 * it's been on a while. Switching targets, or a break in firing, starts it
 * over: soldiers that scatter or a target that ducks behind a wall cool it.
 */

/** How much thicker a beam is drawn at full heat than cold. */
export const RAMP_GLOW = 1.6;
/** Seconds without a shot, on top of the weapon's cooldown, after which the beam has cooled. */
const BREAK = 1.2;

/** Note a shot at `target` (call before working out its damage): keeps the heat or starts it over. */
export function holdBeam(armed: Armed, target: Entity, now: number): void {
  if (armed.heldOn !== target || now - armed.firedAt > armed.weapon.cooldown + BREAK) {
    armed.heldOn = target;
    armed.heldSince = now;
  }
}

/** How built up a beam is, 0 (cold) to 1 (full). */
export function beamHeat(armed: Armed, w: WeaponDef, now: number): number {
  if (!w.ramps || armed.heldSince === undefined) return 0;
  return Math.min(1, Math.max(0, (now - armed.heldSince) / w.ramps.time));
}

/** What a building-up beam's damage is multiplied by for its heat. */
export function rampFactor(w: WeaponDef, heat: number): number {
  return w.ramps ? 1 + (w.ramps.most - 1) * heat : 1;
}
