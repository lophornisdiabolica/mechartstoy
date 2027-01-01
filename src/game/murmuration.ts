import { Entity, System, World } from '../core/ecs';
import { Ammo, Building, Construction, Faction, Flock, Health, Transform, Unit } from './components';
import type { SimContext } from './context';
import type { UnitDef } from './units';
import * as D from '../core/dmath';

/*
 * Murmuration: drone flocks.
 *
 * A flock (UnitDef.flock) is one unit that the page draws as its drones,
 * wheeling round it like starlings and streaming down onto what it attacks
 * before pulling up again (render/flocks.ts). Its health is its drones:
 * each has the same share of it, so every hit that gets through takes
 * drones off, flak most of all, and its guns hit only as hard as the share
 * of drones it has left (flockShare, read by the weapon system).
 *
 * Thin flocks don't fight on as scraps. One at half its drones or fewer
 * looks for another thin flock of its kind near it, and the smaller of the
 * two drifts over and joins the larger (merges are silent: no one died, so
 * no kill is credited). One at a third or fewer with no one to join flies
 * home to a roost, as an aircraft out of ammunition does (UnitDef.rearms):
 * a roost truck behind the army or the rookery at its base. Roosts (roost
 * on a unit or building) grow drones back into the flocks round them, and
 * a flock sitting on one stays down until it's nearly whole again.
 *
 * The Aurora (UnitDef.aurora) gives the flocks of its side under it
 * one-hit shields, one drone at a time: a shielded drone stops one hit
 * whole, whatever it was, and its shield is gone. They come slowly, so
 * they soften the flak a flock flies into rather than make it proof
 * against it; the page draws shielded drones flickering.
 *
 * Nothing here draws randomness, and with no flocks in the battle the
 * system does nothing, so battles without Murmuration are unchanged.
 */

/** Seconds between the system's looks round (regrowth and shields accrue by the step). */
const STEP = 0.25;
/** At or under this share of its drones, a flock looks for another thin flock to join. */
export const THIN = 0.5;
/** At or under this share, with no one to join, it flies home to roost. */
export const HOME = 1 / 3;
/** Flying home, it stays on the roost until it has this share back. */
const WHOLE = 0.9;
/** How far a thin flock looks for another to join. */
const SEEK = 12;
/** How close two joining flocks come before they're one. */
const JOIN = 2.5;

/** A flock's drones left: its share of health, in drones, rounded up (a flock with any health has at least one). */
export function flockDrones(def: UnitDef, hp: number, max: number): number {
  if (!def.flock || hp <= 0) return 0;
  return Math.min(def.flock.drones, Math.ceil((hp / max) * def.flock.drones - 1e-9));
}

/** How hard a unit's guns hit for the drones it has left: its share of health for a flock, 1 for anything else. */
export function flockShare(world: World, e: Entity): number {
  if (!world.has(e, Flock)) return 1;
  const h = world.get(e, Health);
  return h ? Math.max(0, h.hp / h.max) : 1;
}

/** Whether a shielded drone of a flock stops this hit whole (and its shield is spent). */
export function shieldStops(world: World, e: Entity): boolean {
  const f = world.get(e, Flock);
  if (!f || f.shields <= 0) return false;
  f.shields--;
  return true;
}

interface Roost {
  x: number;
  z: number;
  faction: number;
  radius: number;
  rate: number;
}

interface Aurora {
  x: number;
  z: number;
  faction: number;
  def: NonNullable<UnitDef['aurora']>;
}

export function murmurationSystem(_ctx: SimContext): System {
  let wait = 0;
  return {
    name: 'murmuration',
    update(world, dt) {
      wait -= dt;
      if (wait > 0) return;
      wait += STEP;
      const flocks = [...world.query(Flock, Unit, Health, Transform, Faction)];
      if (flocks.length === 0) return;
      // Roosts and Auroras, found afresh each look.
      const roosts: Roost[] = [];
      const auroras: Aurora[] = [];
      for (const u of world.query(Unit, Transform, Faction)) {
        const def = world.req(u, Unit).def;
        if (!def.roost && !def.aurora) continue;
        const t = world.req(u, Transform);
        const faction = world.req(u, Faction).id;
        if (def.roost) roosts.push({ x: t.x, z: t.z, faction, ...def.roost });
        if (def.aurora) auroras.push({ x: t.x, z: t.z, faction, def: def.aurora });
      }
      for (const b of world.query(Building, Transform, Faction)) {
        const def = world.req(b, Building).def;
        if (!def.roost || world.has(b, Construction)) continue;
        const t = world.req(b, Transform);
        roosts.push({ x: t.x, z: t.z, faction: world.req(b, Faction).id, ...def.roost });
      }
      const gone = new Set<Entity>();
      for (const e of flocks) {
        if (gone.has(e)) continue;
        const def = world.req(e, Unit).def;
        const h = world.req(e, Health);
        if (h.hp <= 0) continue;
        const t = world.req(e, Transform);
        const faction = world.req(e, Faction).id;
        const f = world.req(e, Flock);
        const perDrone = h.max / (def.flock?.drones ?? 1);
        // Growing back on a roost.
        let roosting = false;
        for (const r of roosts) {
          if (r.faction !== faction || D.hypot(r.x - t.x, r.z - t.z) > r.radius) continue;
          roosting = true;
          h.hp = Math.min(h.max, h.hp + r.rate * perDrone * STEP);
          break;
        }
        const ammo = world.get(e, Ammo);
        // Sitting on a roost to rearm, it stays down until it's nearly whole.
        if (roosting && ammo?.readyAt != null && h.hp < h.max * WHOLE) ammo.readyAt = Math.max(ammo.readyAt, world.time + STEP * 2);
        // Shields under an Aurora.
        const drones = flockDrones(def, h.hp, h.max);
        f.shields = Math.min(f.shields, drones);
        for (const a of auroras) {
          if (a.faction !== faction || D.hypot(a.x - t.x, a.z - t.z) > a.def.radius) continue;
          if (world.time >= f.shieldAt) {
            if (f.shields < Math.floor(drones * a.def.most)) f.shields++;
            f.shieldAt = world.time + a.def.every;
          }
          break;
        }
        // Thin flocks join up, or go home.
        const share = h.hp / h.max;
        if (share > THIN) continue;
        const mate = joinable(world, flocks, gone, e, def, faction, t, h);
        if (mate !== null) {
          const mh = world.req(mate, Health);
          // The smaller of the two goes over to the larger (the later one, if they're even).
          const [keep, join] = mh.hp > h.hp || (mh.hp === h.hp && mate < e) ? [mate, e] : [e, mate];
          const kt = world.req(keep, Transform);
          const jt = world.req(join, Transform);
          const d = D.hypot(kt.x - jt.x, kt.z - jt.z);
          if (d <= JOIN) {
            merge(world, keep, join);
            gone.add(join);
          } else {
            const step = Math.min(d, def.speed * STEP);
            jt.x += ((kt.x - jt.x) / d) * step;
            jt.z += ((kt.z - jt.z) / d) * step;
          }
          continue;
        }
        if (share <= HOME && ammo && !ammo.rearming) ammo.rearming = true;
      }
    },
  };
}

/** The nearest other thin flock of the same kind and side in reach whose drones would fit in one flock with this one's. */
function joinable(world: World, flocks: readonly Entity[], gone: Set<Entity>, e: Entity, def: UnitDef, faction: number, t: Transform, h: Health): Entity | null {
  let best: Entity | null = null;
  let bestD = SEEK;
  for (const o of flocks) {
    if (o === e || gone.has(o) || world.req(o, Unit).def.id !== def.id || world.req(o, Faction).id !== faction) continue;
    const oh = world.req(o, Health);
    if (oh.hp <= 0 || oh.hp / oh.max > THIN || oh.hp + h.hp > h.max) continue;
    const ot = world.req(o, Transform);
    const d = D.hypot(ot.x - t.x, ot.z - t.z);
    if (d < bestD) {
      bestD = d;
      best = o;
    }
  }
  return best;
}

/** One flock joins another: its drones and their shields go over, and it is gone (not killed: nothing is credited). */
function merge(world: World, keep: Entity, join: Entity): void {
  const kh = world.req(keep, Health);
  const jh = world.req(join, Health);
  kh.hp = Math.min(kh.max, kh.hp + jh.hp);
  const kf = world.req(keep, Flock);
  kf.shields += world.req(join, Flock).shields;
  const def = world.req(keep, Unit).def;
  kf.shields = Math.min(kf.shields, flockDrones(def, kh.hp, kh.max));
  world.destroy(join);
}
