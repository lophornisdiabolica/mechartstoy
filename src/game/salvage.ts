import { Entity, System, World } from '../core/ecs';
import { Building, Construction, Falling, Faction, Health, Salvager, Towed, Transform, Unit, Wreck } from './components';
import { SimContext } from './context';
import { canBuild, capCost, countByCategory } from './caps';
import { CRUMBLE_TIME } from './systems/death';
import { spawnUnit } from './spawn';
import * as D from '../core/dmath';
import { assemble, weldKit } from './kits';
import type { UnitId } from './units';

/*
 * Patchwork: salvage and welding.
 *
 * Salvage trucks (UnitDef.salvages) look for vehicle hulks lying on the
 * field, anyone's, drive out to one, hook it on a tow rope and drag it home
 * (slowly) to the nearest of their side's junkyards (BuildingDef.welds). A
 * hulk dropped at a junkyard waits its turn there and is welded back into a
 * fighting vehicle of the junkyard's side, which drives off from where the
 * hulk lay, as long as the side has room for it in its cap. Each weld is a
 * kit of parts (see kits.ts) on `welds.unit`: the hulk's own kind of hull,
 * often the gun it died with, and side guns and a system off the scrap
 * heap, picked when the hulk reaches the yard.
 * Super units, aircraft and infantry leave nothing to tow (Wreck.towable).
 *
 * The Chimera (UnitDef.scavenges) eats hulks instead: walking past one, it
 * tears it apart and welds the plates onto itself, mending some health.
 *
 * A towed hulk doesn't fall apart while a truck is on its way to it, on the
 * rope or waiting at the yard, and trucks only go for hulks that aren't
 * already falling apart. On the rope it's dragged: it follows the truck at
 * the rope's length and swings round only as the rope pulls it. If the truck dies on the way, the hulk lies where it was dropped for
 * someone else to come for; if the junkyard goes, what waited there lies
 * where it is.
 */

/** How far a salvage truck looks for a hulk, and how often. */
const LOOK = 26;
const LOOK_EVERY = 1;
/** Gap (edge to edge) at which a truck is close enough to hook a hulk. */
const HOOK = 1.2;
/** Rope length between the truck's back and the hulk's front. */
const ROPE = 0.7;
/** Seconds of life a hulk must have left before it starts falling apart for a truck to go for it. */
const WHOLE = 3;
/** Seconds between the tow rope's drawn pulses. */
const ROPE_EVERY = 0.25;
/** How close to a junkyard's edge a truck drops what it's towing. */
const DROP = 3;

/** The nearest finished junkyard of `faction`, or null. */
function nearestYard(world: World, faction: number, x: number, z: number): Entity | null {
  let best: Entity | null = null;
  let bestD = Infinity;
  for (const b of world.query(Building, Faction, Transform)) {
    if (!world.req(b, Building).def.welds || world.req(b, Faction).id !== faction || world.has(b, Construction)) continue;
    const t = world.req(b, Transform);
    const d = (t.x - x) * (t.x - x) + (t.z - z) * (t.z - z);
    if (d < bestD) {
      bestD = d;
      best = b;
    }
  }
  return best;
}

/** Whether a hulk is free to be hooked: whole (not yet falling apart, and not about to), and nobody's on it. */
function free(world: World, e: Entity): boolean {
  const wreck = world.get(e, Wreck);
  return world.isAlive(e) && !!wreck?.towable && world.time < wreck.removeAt - CRUMBLE_TIME - WHOLE && !world.has(e, Towed) && !world.has(e, Falling);
}
/** Keep a hulk a truck is after or towing from falling apart for a while yet. */
function keepWhole(wreck: Wreck, now: number): void {
  wreck.removeAt = Math.max(wreck.removeAt, now + CRUMBLE_TIME + WHOLE);
}

/** The free hulk nearest the truck, not one another truck of the side is already after. */
function pickHulk(world: World, truck: Entity, x: number, z: number): Entity | null {
  const faction = world.req(truck, Faction).id;
  const taken = new Set<Entity>();
  for (const o of world.query(Salvager, Faction)) {
    const s = world.req(o, Salvager);
    if (o !== truck && s.hulk !== null && world.req(o, Faction).id === faction) taken.add(s.hulk);
  }
  let best: Entity | null = null;
  let bestD = LOOK * LOOK;
  for (const e of world.query(Wreck, Transform)) {
    if (taken.has(e) || !free(world, e)) continue;
    const t = world.req(e, Transform);
    const d = (t.x - x) * (t.x - x) + (t.z - z) * (t.z - z);
    if (d < bestD) {
      bestD = d;
      best = e;
    }
  }
  return best;
}

/** When the junkyard's queue is through: the last weld waiting there, or now. */
function queueEnd(world: World, yard: Entity): number {
  let end = world.time;
  for (const e of world.query(Towed)) {
    const towed = world.req(e, Towed);
    if (towed.yard === yard) end = Math.max(end, towed.doneAt);
  }
  return end;
}

export function salvageSystem(ctx: SimContext): System {
  let nextGraze = 0;
  // Welds draw their parts from a stream of their own, so battles without Patchwork don't change.
  const rng = ctx.rng.fork(0x5a1a9e);
  return {
    name: 'salvage',
    update(world) {
      // Trucks: find a hulk, hook it, drag it home.
      for (const e of world.query(Salvager, Unit, Transform, Faction)) {
        const s = world.req(e, Salvager);
        const t = world.req(e, Transform);
        const faction = world.req(e, Faction).id;
        const yard = nearestYard(world, faction, t.x, t.z);
        s.yard = yard;
        if (s.hulk !== null && (!world.isAlive(s.hulk) || !world.has(s.hulk, Wreck) || (!s.towing && !free(world, s.hulk)))) {
          s.hulk = null;
          s.towing = false;
        }
        if (s.hulk === null) {
          s.towing = false;
          // Nowhere to take it, nothing to fetch.
          if (yard === null || world.time < s.lookAt) continue;
          s.lookAt = world.time + LOOK_EVERY;
          s.hulk = pickHulk(world, e, t.x, t.z);
          continue;
        }
        const hulk = s.hulk;
        const ht = world.req(hulk, Transform);
        const wreck = world.req(hulk, Wreck);
        const reach = world.req(e, Unit).def.radius + (wreck.size ?? 1);
        keepWhole(wreck, world.time);
        if (!s.towing) {
          if (D.hypot(ht.x - t.x, ht.z - t.z) - reach > HOOK) continue;
          s.towing = true;
          world.add(hulk, Towed, { by: e, yard: null, doneAt: 0 });
          ctx.events.emit('hooked', { x: ht.x, y: ht.y, z: ht.z });
        }
        // On the rope: dragged along behind, so it swings round only as the rope pulls it, nose to the truck.
        const back = reach + ROPE;
        const dx = ht.x - t.x;
        const dz = ht.z - t.z;
        const d = D.hypot(dx, dz);
        if (d > back) {
          ht.x = t.x + (dx / d) * back;
          ht.z = t.z + (dz / d) * back;
        }
        if (d > 0.01) ht.heading = D.atan2(dz, -dx);
        if (world.time >= s.ropeAt) {
          s.ropeAt = world.time + ROPE_EVERY;
          const k = world.req(e, Unit).def.radius;
          ctx.events.emit('cable', { fx: t.x - D.cos(t.heading) * k, fy: t.y + 0.6, fz: t.z + D.sin(t.heading) * k, x: ht.x + D.cos(ht.heading) * (wreck.size ?? 1), y: ht.y + 0.5, z: ht.z - D.sin(ht.heading) * (wreck.size ?? 1) });
        }
        if (yard === null) continue;
        const yt = world.req(yard, Transform);
        if (D.hypot(yt.x - t.x, yt.z - t.z) > world.req(yard, Building).def.radius + DROP + back) continue;
        // Home: drop it off to wait its turn.
        const welds = world.req(yard, Building).def.welds!;
        world.add(hulk, Towed, { by: null, yard, doneAt: queueEnd(world, yard) + welds.time, kit: weldKit(wreck.salvage ?? { hull: 'tracks' }, rng) });
        s.hulk = null;
        s.towing = false;
      }

      // The Chimera: eat what it walks past.
      if (world.time >= nextGraze) {
        nextGraze = world.time + LOOK_EVERY;
        for (const e of world.query(Unit, Health, Transform)) {
          const eats = world.req(e, Unit).def.scavenges;
          const h = world.req(e, Health);
          if (!eats || h.hp >= h.max) continue;
          const t = world.req(e, Transform);
          for (const w of world.query(Wreck, Transform)) {
            if (!free(world, w)) continue;
            const wt = world.req(w, Transform);
            if (D.hypot(wt.x - t.x, wt.z - t.z) > eats.reach + world.req(e, Unit).def.radius + (world.req(w, Wreck).size ?? 1)) continue;
            world.destroy(w);
            h.hp = Math.min(h.max, h.hp + eats.heal);
            ctx.events.emit('welded', { entity: e, x: wt.x, y: wt.y, z: wt.z, faction: world.req(e, Faction).id });
            break;
          }
        }
      }

      // Hulks: let go of a dead truck's, keep the waiting ones whole, weld the ready ones.
      let counts: ReturnType<typeof countByCategory> | null = null;
      for (const e of world.query(Towed, Wreck, Transform)) {
        const towed = world.req(e, Towed);
        const wreck = world.req(e, Wreck);
        if (towed.yard === null) {
          const truck = towed.by;
          if (truck === null || !world.isAlive(truck) || world.get(truck, Salvager)?.hulk !== e) world.remove(e, Towed);
          continue;
        }
        if (!world.isAlive(towed.yard) || !world.has(towed.yard, Building)) {
          world.remove(e, Towed);
          continue;
        }
        keepWhole(wreck, world.time);
        if (world.time < towed.doneAt) continue;
        const faction = world.req(towed.yard, Faction).id;
        // Its kit of parts, on the side's own version of the base unit (techs and overrides carry over).
        const id = world.req(towed.yard, Building).def.welds!.unit as UnitId;
        const def = assemble(ctx.mods?.[faction]?.units[id] ?? ctx.units[id], towed.kit!);
        counts ??= countByCategory(world, ctx.sides.count);
        if (!canBuild(ctx, counts, faction, def)) continue;
        const t = world.req(e, Transform);
        const [x, y, z, heading] = [t.x, t.y, t.z, t.heading];
        world.destroy(e);
        const made = spawnUnit(world, ctx, def, faction, x, z);
        world.req(made, Transform).heading = heading;
        counts[faction][def.category] += capCost(def);
        ctx.events.emit('welded', { entity: made, x, y, z, faction });
      }
    },
  };
}
