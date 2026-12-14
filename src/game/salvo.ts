import { Entity, System, World } from '../core/ecs';
import { Ai, Faction, GroundFollow, Health, makeTransform, Mover, Projectile, Renderable, Targetable, Tilt, Transform, Unit } from './components';
import { SimContext } from './context';
import { spawnUnit } from './spawn';
import { UnitDef, UnitId, WeaponDef } from './units';
import { MOVE_RULES } from '../world/moveClasses';
import * as D from '../core/dmath';

/*
 * Salvo: missiles that are one-way aircraft.
 *
 * A weapon with `launches` doesn't fire a shot: it puts a missile in the air
 * (a unit, UnitDef.warhead), with no AI, that flies at its target at its own
 * speed, following it if it moves, and bursts on it (its warhead is a shot
 * of its own, so splash and kill credit work as for any shot). Being an
 * aircraft, it can be shot down by anything that shoots at aircraft; shot
 * down, it comes down where it is and bursts weaker (`downed`). One that
 * flies too long (`life`) bursts wherever it is. A missile with `splits`
 * breaks into smaller missiles near its target, each going for an enemy
 * round it (the Starfall).
 *
 * A missile climbs away from its launcher to its cruising height, and
 * from DIVE short of its target it pitches over and comes down on it in a
 * smooth curve, nose first (its Tilt, which the tilt system leaves to it),
 * bursting when it gets there.
 *
 * Missiles count nothing against the air cap and are never part of an
 * attack.
 */

/** How far short of its target (along the ground) a missile starts its dive. */
const DIVE = 9;

export interface Flight {
  entity: Entity;
  /** What it's going for (followed while it lives), and where. */
  target: Entity | null;
  x: number;
  z: number;
  /** The launcher's id, for kill credit. */
  source: string;
  until: number;
}

/** Put a missile in the air for `shooter`'s weapon `w` (see WeaponDef.launches), going for `target` at (x, z). */
export function launchMissile(world: World, ctx: SimContext, shooter: Entity, w: WeaponDef, faction: number, from: { x: number; y: number; z: number }, target: Entity | null, x: number, z: number): void {
  const def = ctx.units[w.launches as UnitId];
  const e = spawnUnit(world, ctx, def, faction, from.x, from.z, undefined, true);
  world.remove(e, Ai);
  const t = world.req(e, Transform);
  t.y = from.y;
  t.heading = D.atan2(-(z - from.z), x - from.x);
  lift(world, ctx, e, from.y);
  ctx.flights.push({ entity: e, target, x, z, source: world.get(shooter, Unit)?.def.id ?? 'unknown', until: world.time + def.warhead!.life });
  ctx.events.emit('fired', { entity: shooter, x: from.x, y: from.y, z: from.z, heading: t.heading, climb: 0.3, kind: 'missile' });
}

export function salvoSystem(ctx: SimContext): System {
  const flights = ctx.flights;
  const launch = (e: Entity, target: Entity | null, x: number, z: number, source: string, life: number, time: number) => {
    flights.push({ entity: e, target, x, z, source, until: time + life });
  };
  return {
    name: 'salvo',
    update(world, dt) {
      if (flights.length === 0) return;
      for (let k = flights.length - 1; k >= 0; k--) {
        const f = flights[k];
        if (!world.isAlive(f.entity)) {
          flights.splice(k, 1);
          continue;
        }
        const def = world.req(f.entity, Unit).def;
        const head = def.warhead!;
        const t = world.req(f.entity, Transform);
        const faction = world.req(f.entity, Faction).id;
        // Shot down: it comes down here and bursts weaker (death removes it).
        if ((world.get(f.entity, Health)?.hp ?? 0) <= 0) {
          burst(world, ctx, t.x, t.y, t.z, t.x, t.z, null, weaker(head.weapon, head.downed), faction, f.source);
          flights.splice(k, 1);
          continue;
        }
        if (f.target !== null && world.isAlive(f.target) && (world.get(f.target, Health)?.hp ?? 0) > 0) {
          const tt = world.req(f.target, Transform);
          f.x = tt.x;
          f.z = tt.z;
        } else f.target = null;
        const d = D.hypot(f.x - t.x, f.z - t.z);
        if (head.splits && d <= head.splits.at) {
          split(world, ctx, f, def, faction, launch);
          world.destroy(f.entity);
          flights.splice(k, 1);
          continue;
        }
        const step = def.speed * dt;
        if (d <= step + 0.6 || world.time >= f.until) {
          burst(world, ctx, t.x, t.y, t.z, f.x, f.z, f.target, head.weapon, faction, f.source);
          world.destroy(f.entity);
          flights.splice(k, 1);
          continue;
        }
        t.x += ((f.x - t.x) / d) * step;
        t.z += ((f.z - t.z) / d) * step;
        t.heading = D.atan2(-(f.z - t.z), f.x - t.x);
        // The dive: down from cruising height in a smooth curve that meets the ground at the target.
        const g = world.get(f.entity, GroundFollow);
        if (g && d - step < DIVE) {
          const u = Math.max(0, d - step) / DIVE;
          g.offset = Math.min(g.offset, CRUISE * u * u * (3 - 2 * u));
          t.y = ctx.field.surfaceAt(t.x, t.z) + g.offset;
        }
        // Nose up while it climbs, down as it dives, along its path.
        const tilt = world.get(f.entity, Tilt);
        if (tilt) {
          tilt.ppitch = tilt.pitch;
          const want = D.atan2(t.y - t.py, step);
          tilt.pitch += (want - tilt.pitch) * Math.min(1, dt * 6);
          tilt.wantPitch = tilt.pitch;
        }
        const m = world.get(f.entity, Mover);
        if (m) {
          m.targetX = null;
          m.targetZ = null;
        }
      }
    },
  };
}

/** How high missiles cruise (an aircraft's height). */
const CRUISE = MOVE_RULES.air.altitude;

/** Start a new missile at the height it was let go at, to climb from there (see GroundFollow), and give it a Tilt to pitch with. */
function lift(world: World, ctx: SimContext, e: Entity, y: number): void {
  const t = world.req(e, Transform);
  const g = world.get(e, GroundFollow);
  if (g) g.offset = Math.max(0, y - ctx.field.surfaceAt(t.x, t.z));
  world.add(e, Tilt, { pitch: 0, roll: 0, ppitch: 0, proll: 0, sx: t.x, sz: t.z, sheading: t.heading, wantPitch: 0, wantRoll: 0, lift: 0 });
}

const weakened = new WeakMap<WeaponDef, WeaponDef>();
/** A warhead at a share of its damage, a little narrower (a shot-down missile's). */
function weaker(w: WeaponDef, share: number): WeaponDef {
  let out = weakened.get(w);
  if (!out) {
    out = { ...w, damage: w.damage * share, splash: w.splash * 0.7 };
    weakened.set(w, out);
  }
  return out;
}

/** The warhead goes off: a shot from where the missile is to the ground at (x, z) that lands at once. */
function burst(world: World, ctx: SimContext, fx: number, fy: number, fz: number, x: number, z: number, target: Entity | null, w: WeaponDef, faction: number, source: string): void {
  const y = target !== null ? world.req(target, Transform).y + 0.5 : ctx.field.surfaceAt(x, z) + 0.3;
  const p = world.create();
  world.add(p, Transform, makeTransform(fx, fy, fz, D.atan2(-(z - fz), x - fx)));
  world.add(p, Renderable, { model: 'projectile:missile', scale: 1 });
  world.add(p, Projectile, { kind: 'missile', weapon: w, faction, source, target, sx: fx, sy: fy, sz: fz, ex: x, ey: y, ez: z, arcHeight: 0, elapsed: 0, duration: 0.05 });
}

/** The Starfall breaks up: a missile of `splits.unit` for each of the enemies nearest where it was going (more than one for the same if there are few). */
function split(world: World, ctx: SimContext, f: Flight, def: UnitDef, faction: number, launch: (e: Entity, target: Entity | null, x: number, z: number, source: string, life: number, time: number) => void): void {
  const s = def.warhead!.splits!;
  const t = world.req(f.entity, Transform);
  const near: { e: Entity; d: number }[] = [];
  ctx.grid.forEachNear(f.x, f.z, 10, (e, d2) => {
    if (world.get(e, Targetable) === undefined) return;
    const fac = world.get(e, Faction);
    if (!fac || !ctx.sides.hostile(faction, fac.id) || (world.get(e, Health)?.hp ?? 0) <= 0) return;
    const m = world.get(e, Mover);
    if (m && MOVE_RULES[m.move].flies) return;
    near.push({ e, d: d2 });
  });
  near.sort((a, b) => a.d - b.d || a.e - b.e);
  const piece = ctx.units[s.unit as UnitId];
  for (let k = 0; k < s.count; k++) {
    const aim = near.length > 0 ? near[k % near.length].e : null;
    // With nothing to go for, they spread round the spot.
    const a = (k / s.count) * Math.PI * 2;
    const ax = aim !== null ? world.req(aim, Transform).x : f.x + D.cos(a) * 3;
    const az = aim !== null ? world.req(aim, Transform).z : f.z + D.sin(a) * 3;
    const e = spawnUnit(world, ctx, piece, faction, t.x + D.cos(a) * 0.6, t.z + D.sin(a) * 0.6, undefined, true);
    world.remove(e, Ai);
    const pt = world.req(e, Transform);
    pt.y = t.y;
    lift(world, ctx, e, t.y);
    launch(e, aim, ax, az, f.source, piece.warhead!.life, world.time);
  }
  ctx.events.emit('starfallSplit', { x: t.x, y: t.y, z: t.z });
}
