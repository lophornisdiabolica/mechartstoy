import { Entity, World } from '../core/ecs';
import { Ammo, Armed, Cargo, Magazine, Arsenal, Carrier, Construction, Producer, Shield, Unit, Veiled, WindUp } from './components';
import type { SimContext } from './context';
import { lastFired } from './arsenal';

/*
 * How ready each of an entity's weapons, abilities and builds is, for the
 * inspect panel's progress circles (see ui/readinessDial.ts): 0 just used or
 * just started, 1 ready (and held there while it waits to be used).
 *
 * Read only: nothing here changes the battle. Most of it comes straight off
 * components; abilities whose clocks live inside a system (a jammer's
 * pulse, a projector's holograms, a fabricator's next batch) report them on
 * the AbilityTimers board below as they run. In the browser the battle runs
 * in the worker, which sends this for the inspected entity only (see
 * Frame.readiness in sim/mirror.ts).
 */

/** Seconds an aircraft sits on its airpad being loaded (see systems/ai.ts). */
export const REARM_TIME = 5;

/** One progress circle: what it's for and how far along it is (0..1). */
export interface Gauge {
  label: string;
  frac: number;
}

export interface Readiness {
  /** Each weapon, main one first (as armsOf lists them): reload, and whether it has a target. */
  arms: { frac: number; engaged: boolean }[];
  /** The next batch of units, for a building that makes them (null otherwise). */
  build: number | null;
  /** The next flagship (see Producer.flagship), for a dock that builds one. */
  flagship: number | null;
  /** Abilities other than weapons, in the order the panel lists them. */
  abilities: Gauge[];
}

/** Abilities' clocks that live inside systems, posted for the inspect panel: entity → label → share ready. */
export class AbilityTimers {
  private readonly byEntity = new Map<Entity, Map<string, number>>();

  set(e: Entity, label: string, frac: number): void {
    let m = this.byEntity.get(e);
    if (!m) this.byEntity.set(e, (m = new Map()));
    m.set(label, clamp(frac));
  }

  /** Forget an entity (gone, or no longer has the ability). */
  drop(e: Entity): void {
    this.byEntity.delete(e);
  }

  of(e: Entity): readonly [string, number][] {
    const m = this.byEntity.get(e);
    return m ? [...m] : [];
  }
}

function clamp(v: number): number {
  return v !== v ? 0 : v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Share of a countdown done: `left` seconds still to go out of `full`. */
function countdown(left: number, full: number): number {
  return full > 0 ? clamp(1 - left / full) : left <= 0 ? 1 : 0;
}

function armReadiness(a: Armed): { frac: number; engaged: boolean } {
  return { frac: a.cooldown <= 0 ? 1 : countdown(a.cooldown, a.weapon.cooldown), engaged: a.target !== null };
}

/** Everything the inspect panel's circles show for one entity. */
export function readinessOf(world: World, ctx: SimContext, e: Entity): Readiness {
  const arms: Readiness['arms'] = [];
  const main = world.get(e, Armed);
  if (main) arms.push(armReadiness(main));
  const arsenal = world.get(e, Arsenal);
  if (arsenal) for (const a of arsenal.arms) arms.push(armReadiness(a));

  let build: number | null = null;
  let flagship: number | null = null;
  const producer = world.get(e, Producer);
  if (producer && !world.has(e, Construction)) {
    build = countdown(producer.timer, Math.max(producer.period ?? producer.interval, producer.timer));
    if (producer.flagship !== undefined && producer.flagshipInterval !== undefined) {
      const left = producer.flagshipTimer ?? 0;
      flagship = countdown(left, Math.max(producer.flagshipInterval, left));
    }
  }

  const abilities: Gauge[] = [];
  const t = world.time;
  const shield = world.get(e, Shield);
  if (shield) {
    abilities.push(t < shield.downUntil ? { label: 'Shield (down)', frac: countdown(shield.downUntil - t, shield.def.downTime) } : { label: 'Shield', frac: clamp(shield.hp / shield.def.hp) });
  }
  const carrier = world.get(e, Carrier);
  const carries = world.get(e, Unit)?.def.carries;
  if (carrier && carries) {
    const frac = carrier.loaded ? 1 : carries.every > 0 ? countdown(carrier.reloadAt - t, carries.every) : 0;
    abilities.push({ label: carrier.loaded ? 'Squad aboard' : carries.every > 0 ? 'Next squad' : 'Squad dropped', frac });
  }
  const ammo = world.get(e, Ammo);
  if (ammo) {
    if (ammo.rearming) abilities.push({ label: ammo.readyAt === null ? 'Out of ammo, flying home' : 'Rearming', frac: ammo.readyAt === null ? 0 : countdown(ammo.readyAt - t, REARM_TIME) });
    else abilities.push({ label: `Ammo ${ammo.left}/${ammo.max}`, frac: clamp(ammo.left / ammo.max) });
  }
  const magazine = world.get(e, Magazine);
  if (magazine) abilities.push({ label: magazine.resupplying ? 'Low on ammo, resupplying' : `Ammo ${Math.floor(magazine.left)}/${magazine.max}`, frac: clamp(magazine.left / magazine.max) });
  const cargo = world.get(e, Cargo);
  if (cargo) abilities.push({ label: cargo.reloading ? 'Loading up' : `Supplies ${Math.floor(cargo.left)}/${cargo.max}`, frac: clamp(cargo.left / cargo.max) });
  const windUp = world.get(e, WindUp);
  const spring = world.get(e, Unit)?.def.windUp;
  if (windUp && spring) {
    if (t < windUp.downUntil) abilities.push({ label: 'Knocked over', frac: 0 });
    else if (t < windUp.rewindUntil) abilities.push({ label: 'Winding up', frac: countdown(windUp.rewindUntil - t, spring.rewind) });
    else abilities.push({ label: 'Clockwork', frac: clamp(windUp.left / spring.run) });
  }
  const veiled = world.get(e, Veiled);
  const stealth = world.get(e, Unit)?.def.stealth;
  if (veiled && stealth) {
    const fired = lastFired(world, e);
    // Hidden is the only full circle: one that also needs to stand still can wait at 99%.
    abilities.push({ label: veiled.hidden ? 'Hidden' : 'Going to ground', frac: veiled.hidden ? 1 : Math.min(0.99, countdown(stealth.after - (t - fired), stealth.after)) });
  }
  for (const [label, frac] of ctx.timers.of(e)) abilities.push({ label, frac });
  return { arms, build, flagship, abilities };
}
