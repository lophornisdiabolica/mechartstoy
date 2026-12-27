import { Entity, System, World } from '../core/ecs';
import { Ai, Armed, Building, Faction, Glider, GroundFollow, Health, Mover, Tether, Tilt, Transform, Unit } from './components';
import { SimContext } from './context';
import { canBuild, capCost, countByCategory } from './caps';
import { newSquad, spawnUnit } from './spawn';
import { recordSquad } from './territory';
import { spawnSpot } from './systems/production';
import { STEEP_SLOPE } from '../world/moveClasses';
import type { UnitId } from './units';
import * as D from '../core/dmath';

/*
 * The Halo: a ring-shaped sky fortress held down by cables to anchors on the
 * ground, and the army that comes down from it.
 *
 * Cables. The Halo (UnitDef.tether) is tied to every anchor of its side
 * (BuildingDef.holdsCable) within CABLE_REACH of it, the nearest four at
 * most: the anchor fort and the mech bay in its base, and the chain of sky
 * anchors its anchor crews stake out one step ahead of the last toward the
 * front (see anchorJob in commander/engineers.ts). Its goal is pulled in to
 * the cables' reach of the anchor nearest that goal, so it moves up the
 * chain as the chain grows, and on its way home it lets go of the anchors
 * behind it and picks up the ones nearer the base. On two cables or more
 * it rides high, where only anti-air reaches it; on one it sags low enough
 * for tank guns and rifles (Tether.low; see canHit in
 * systems/targeting.ts), and it leans, the side with no cables lowest.
 * With no anchor of its side left anywhere it is cut loose (letGo): it
 * stops fighting and drifts off the nearest edge of the map, climbing and
 * listing, and is gone. So cutting its anchors is how an army without much
 * flak brings it down, and in its base the mech bay holds one, so a Halo
 * built there isn't cut loose the moment it lifts off.
 *
 * What comes down from it. While it's fighting it drops a squad of glider
 * troops every GLIDERS_EVERY seconds, which glide on down from its height
 * and land behind whatever it's over, and lowers a battle tank on a cable
 * every TANK_EVERY seconds (if the caps have room). Its interceptor drones
 * are an ordinary carrier's (UnitDef.carries). Glider troops also come
 * from the anchor fort's jump planes, carriers that drop them over the
 * front from their flying height (UnitDef.carries.glide, see carriers.ts)
 * and fly home for the next squad.
 *
 * Gliding (Glider): sinking a metre or so a second, covering ground
 * GLIDE_PACE times as fast as walking; a tank on a cable hangs still until
 * it touches down.
 *
 * Rotor walkers (move class 'rotor') hop over cliffs and water; this
 * system lifts them a little on their rotors while they do, for the look.
 */

/** How far (across the ground) a cable reaches from an anchor to the Halo. */
export const CABLE_REACH = 46;
/** Most cables it hangs on. */
const CABLES_MOST = 4;
/** Cables it needs to ride high, out of reach of ground guns. */
export const HIGH_CABLES = 2;
/** Its flying height, on enough cables and sagging. */
export const HIGH = 14;
export const LOW = 5;
/**
 * Cut loose: it drifts toward the nearest edge of the map, picking up speed
 * to DRIFT_FASTEST (metres a second) and climbing DRIFT_CLIMB a second, and
 * is gone once it's DRIFT_OUT past the edge, or after ADRIFT_GONE seconds.
 */
const DRIFT_START = 1.5;
const DRIFT_GAIN = 0.7;
const DRIFT_FASTEST = 9;
const DRIFT_CLIMB = 1.4;
const DRIFT_OUT = 30;
export const ADRIFT_GONE = 45;
/** How far it leans on each count of cables, radians (0, 1, 2, 3+). */
const LEAN = [0.22, 0.16, 0.06, 0];
/** How quickly it eases into its lean, per second. */
const LEAN_EASE = 0.8;
/** Seconds between glider squads, and between tanks lowered, while it's fighting. */
export const GLIDERS_EVERY = 30;
export const TANK_EVERY = 48;
const GLIDER_SQUAD: { unit: UnitId; count: number }[] = [{ unit: 'gliderTrooper', count: 4 }];
const LOWERED: UnitId = 'tank';
/** Gliders sink this fast, metres a second, and cover ground this many times as fast as they walk. */
export const GLIDE_SINK = 1.3;
export const GLIDE_PACE = 2.4;
/** A tank on a cable comes down this fast. */
const LOWER_SINK = 3;
/** Seconds between the cables' drawn pulses (see the 'cable' event). */
const CABLE_EVERY = 0.25;
/** Rotor walkers lift this high hopping over water or a steep face, and ease to it this fast. */
const HOP = 1.1;
const HOP_EASE = 3;

/** Start a unit gliding down from `height` above the ground (on a wing pack, or under a cable from `from`). */
export function launchGlider(world: World, e: Entity, height: number, from: Entity | null = null): void {
  const g = world.get(e, GroundFollow);
  if (!g) return;
  g.offset = height;
  world.add(e, Glider, { sink: from === null ? GLIDE_SINK : LOWER_SINK, from });
}

export function haloSystem(ctx: SimContext): System {
  return {
    name: 'halo',
    update(world, dt) {
      const anchors: { e: Entity; x: number; z: number; f: number }[] = [];
      for (const b of world.query(Building, Faction, Transform)) {
        if (!world.req(b, Building).def.holdsCable || world.req(b, Health).hp <= 0) continue;
        const t = world.req(b, Transform);
        anchors.push({ e: b, x: t.x, z: t.z, f: world.req(b, Faction).id });
      }
      let counts: ReturnType<typeof countByCategory> | null = null;
      for (const e of world.query(Tether, Unit, Transform, Faction, Mover)) {
        const tether = world.req(e, Tether);
        const t = world.req(e, Transform);
        const faction = world.req(e, Faction).id;
        const own = anchors.filter((a) => a.f === faction);
        const held = own
          .map((a) => ({ a, d: D.hypot(a.x - t.x, a.z - t.z) }))
          .filter((h) => h.d <= CABLE_REACH)
          .sort((p, q) => p.d - q.d || p.a.e - q.a.e)
          .slice(0, CABLES_MOST);
        const ids = held.map((h) => h.a.e);
        if (ids.length !== tether.anchors.length || ids.some((id, k) => id !== tether.anchors[k])) tether.anchors = ids;
        tether.low = held.length < HIGH_CABLES;
        const g = world.get(e, GroundFollow);
        if (g) g.want = tether.low ? LOW : HIGH;

        // Nothing left to hold it: it lets go of the battle and drifts away (see drift below).
        if (own.length === 0) {
          letGo(world, ctx, e);
          continue;
        }
        // It can only go where an anchor holds it: its goal is pulled in to the cable's reach of the anchor nearest to it.
        // Moving up means a crew staking out an anchor ahead first; going home means letting go of the ones it leaves.
        const mover = world.req(e, Mover);
        {
          const gx = mover.targetX ?? t.x;
          const gz = mover.targetZ ?? t.z;
          let best = own[0];
          for (const a of own) if (D.hypot(a.x - gx, a.z - gz) < D.hypot(best.x - gx, best.z - gz)) best = a;
          const d = D.hypot(gx - best.x, gz - best.z);
          const reach = CABLE_REACH * 0.85;
          if (d > reach) {
            mover.targetX = best.x + ((gx - best.x) / d) * reach;
            mover.targetZ = best.z + ((gz - best.z) / d) * reach;
          }
        }

        // It leans toward its cables, the side with none hanging lowest.
        const tilt = world.req(e, Tilt);
        tilt.ppitch = tilt.pitch;
        tilt.proll = tilt.roll;
        let mx = 0;
        let mz = 0;
        for (const h of held) {
          mx += (h.a.x - t.x) / Math.max(1, h.d);
          mz += (h.a.z - t.z) / Math.max(1, h.d);
        }
        const m = D.hypot(mx, mz);
        const lean = LEAN[Math.min(held.length, LEAN.length - 1)];
        const ux = m > 0.01 ? mx / m : 0;
        const uz = m > 0.01 ? mz / m : 0;
        const ch = D.cos(t.heading);
        const sh = D.sin(t.heading);
        // As the ground's slope is read in tilt.ts: up toward the anchors.
        const wantPitch = lean * (ux * ch - uz * sh);
        const wantRoll = -lean * (ux * sh + uz * ch);
        const ease = Math.min(1, dt * LEAN_EASE);
        tilt.pitch += (wantPitch - tilt.pitch) * ease;
        tilt.roll += (wantRoll - tilt.roll) * ease;

        // The cables, drawn every so often from the ring's rim down to each anchor.
        if (world.time >= tether.cableAt) {
          tether.cableAt = world.time + CABLE_EVERY;
          const r = world.req(e, Unit).def.radius;
          for (const h of held) {
            const k = r / Math.max(r, h.d);
            const ay = ctx.field.surfaceAt(h.a.x, h.a.z) + world.req(h.a.e, Building).def.height;
            ctx.events.emit('cable', { fx: t.x + (h.a.x - t.x) * k, fy: t.y, fz: t.z + (h.a.z - t.z) * k, x: h.a.x, y: ay, z: h.a.z });
          }
          for (const l of world.query(Glider, Transform)) {
            if (world.req(l, Glider).from !== e) continue;
            const lt = world.req(l, Transform);
            ctx.events.emit('cable', { fx: t.x, fy: t.y - 0.5, fz: t.z, x: lt.x, y: lt.y + 1, z: lt.z });
          }
        }

        // Fighting: gliders and tanks come down under it.
        const armed = world.get(e, Armed);
        if (armed?.target == null || !world.has(armed.target, Transform)) continue;
        counts ??= countByCategory(world, ctx.sides.count);
        if (world.time >= tether.nextGliders) {
          tether.nextGliders = world.time + GLIDERS_EVERY;
          dropGliders(world, ctx, e, faction, counts);
        }
        if (world.time >= tether.nextTank) {
          tether.nextTank = world.time + TANK_EVERY;
          const def = ctx.units[LOWERED];
          const spot = canBuild(ctx, counts, faction, def) ? spawnSpot(ctx, t.x, t.z, def.radius, def.move) : null;
          if (spot) {
            const tank = spawnUnit(world, ctx, def, faction, spot.x, spot.z);
            launchGlider(world, tank, Math.max(0, (g?.offset ?? LOW) - 1.5), e);
            counts[faction][def.category] += capCost(def);
          }
        }
      }

      // Gliders come down; a tank on a cable hangs where it is until it's down.
      for (const e of world.query(Glider, GroundFollow, Mover)) {
        const glide = world.req(e, Glider);
        const g = world.req(e, GroundFollow);
        g.offset = Math.max(0, g.offset - glide.sink * dt);
        const mover = world.req(e, Mover);
        if (g.offset <= 0) {
          world.remove(e, Glider);
          mover.pace = undefined;
          continue;
        }
        mover.pace = glide.from === null ? GLIDE_PACE : 0;
      }

      // A Halo cut loose drifts off the edge of the map, climbing and listing, and is gone.
      for (const e of world.query(Tether, Transform)) {
        const tether = world.req(e, Tether);
        if (tether.adrift !== tether.adrift || world.has(e, Mover)) continue;
        const t = world.req(e, Transform);
        const age = world.time - tether.adrift;
        const speed = Math.min(DRIFT_FASTEST, DRIFT_START + DRIFT_GAIN * age);
        t.x += tether.driftX * speed * dt;
        t.z += tether.driftZ * speed * dt;
        t.y += DRIFT_CLIMB * dt;
        const tilt = world.get(e, Tilt);
        if (tilt) {
          tilt.ppitch = tilt.pitch;
          tilt.proll = tilt.roll;
          const ch = D.cos(t.heading);
          const sh = D.sin(t.heading);
          // Trailing edge up, as if the wind has it.
          const ease = Math.min(1, dt * LEAN_EASE);
          tilt.pitch += (-LEAN[0] * (tether.driftX * ch - tether.driftZ * sh) - tilt.pitch) * ease;
          tilt.roll += (LEAN[0] * (tether.driftX * sh + tether.driftZ * ch) - tilt.roll) * ease;
        }
        const b = ctx.field.bounds;
        const out = Math.max(b.minX - t.x, t.x - b.maxX, b.minZ - t.z, t.z - b.maxZ);
        if (out >= DRIFT_OUT || age >= ADRIFT_GONE) world.destroy(e);
      }

      // Rotor walkers lift on their rotors over water and up steep faces.
      for (const e of world.query(Mover, GroundFollow, Transform)) {
        if (world.req(e, Mover).move !== 'rotor') continue;
        const t = world.req(e, Transform);
        const g = world.req(e, GroundFollow);
        const hop = ctx.field.isWater(t.x, t.z) || ctx.field.slopeAt(t.x, t.z) > STEEP_SLOPE ? HOP : 0;
        g.offset += (hop - g.offset) * Math.min(1, dt * HOP_EASE);
      }
    },
  };
}

/**
 * Cut loose: it stops fighting and steering, and the drift loop carries it
 * off toward the nearest edge of the map. It keeps its health and its slot
 * until it's gone, so it can still be shot down on the way out.
 */
function letGo(world: World, ctx: SimContext, e: Entity): void {
  const tether = world.req(e, Tether);
  const t = world.req(e, Transform);
  const b = ctx.field.bounds;
  const edges = [
    { d: t.x - b.minX, x: -1, z: 0 },
    { d: b.maxX - t.x, x: 1, z: 0 },
    { d: t.z - b.minZ, x: 0, z: -1 },
    { d: b.maxZ - t.z, x: 0, z: 1 },
  ];
  let near = edges[0];
  for (const edge of edges) if (edge.d < near.d) near = edge;
  tether.adrift = world.time;
  tether.anchors = [];
  tether.low = false;
  tether.driftX = near.x;
  tether.driftZ = near.z;
  world.remove(e, Mover);
  world.remove(e, GroundFollow);
  world.remove(e, Armed);
  world.remove(e, Ai);
}

/** A squad of glider troops off the Halo, as far as the infantry cap allows. */
function dropGliders(world: World, ctx: SimContext, e: Entity, faction: number, counts: ReturnType<typeof countByCategory>): void {
  const t = world.req(e, Transform);
  const height = world.get(e, GroundFollow)?.offset ?? LOW;
  const squad = newSquad(ctx);
  const lineUp: UnitId[] = [];
  for (const m of GLIDER_SQUAD) {
    for (let k = 0; k < m.count; k++) {
      const def = ctx.units[m.unit];
      if (!canBuild(ctx, counts, faction, def)) break;
      const spot = spawnSpot(ctx, t.x + ctx.rng.range(-2, 2), t.z + ctx.rng.range(-2, 2), def.radius, def.move);
      if (!spot) continue;
      const man = spawnUnit(world, ctx, def, faction, spot.x, spot.z, squad);
      launchGlider(world, man, height);
      counts[faction][def.category] += capCost(def);
      lineUp.push(m.unit);
    }
  }
  if (lineUp.length > 0) recordSquad(ctx, squad, faction, lineUp);
}
