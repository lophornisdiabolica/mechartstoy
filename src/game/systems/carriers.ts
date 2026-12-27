import { Entity, System, World } from '../../core/ecs';
import { Ai, Ammo, Armed, Boarder, BoardFight, Carrier, Faction, Transform, Unit } from '../components';
import { SimContext } from '../context';
import { canBuild, countByCategory, capCost } from '../caps';
import { newSquad, spawnUnit } from '../spawn';
import { recordSquad } from '../territory';
import { UnitId } from '../units';
import { spawnSpot } from './production';
import { MOVE_RULES } from '../../world/moveClasses';
import * as D from '../../core/dmath';

/** A loaded carrier drops its squad once an enemy it's after is this close. */
export const DROP_RANGE = 16;
/** ...or once it's this close to the point it's pushing for. */
const DROP_AT_OBJECTIVE = 10;
/** How much further from its fight than a land carrier a boat lands its squad (the water may not come nearer). */
const LAND_SLACK = 12;
/** A boarding buggy drops its crew this far (edge to edge) from the vehicle they're after. */
const BOARD_DROP = 1;
/** Seconds between checks. */
const TICK = 0.5;
/**
 * A carrier that loads at home (a dropship) doesn't bother taking a squad
 * aboard while enemies on the ground are this close to its base: they can
 * walk there. It fights with its own gun instead, and goes back for a squad
 * once the fight has moved off.
 */
export const FLY_WORTH = 30;

/** Whether enemies on the ground are within FLY_WORTH of (x, z), for `faction`: too near home to fly a squad to. */
export function fightNearHome(world: World, ctx: SimContext, faction: number, x: number, z: number): boolean {
  let near = false;
  ctx.grid.forEachNear(x, z, FLY_WORTH, (other) => {
    if (near) return;
    const def = world.get(other, Unit)?.def;
    if (!def || def.class === 'aircraft') return;
    const f = world.get(other, Faction);
    if (f && ctx.sides.hostile(faction, f.id)) near = true;
  });
  return near;
}

/**
 * Carriers (UnitDef.carries) bring a squad with them and drop it off at the
 * fight: when an enemy they're after is within DROP_RANGE, or they reach
 * their objective. The soldiers pile out beside the carrier and fight as a
 * normal squad (and can be refilled in territory like one). A carrier that
 * turns out squads of its own (`every` > 0, the Siege Crawler) is loaded
 * again that many seconds later. Dropped soldiers count against the
 * infantry cap; a carrier with no room keeps its squad aboard.
 */
export function carrierSystem(ctx: SimContext): System {
  let acc = 0;
  return {
    name: 'carriers',
    update(world, dt) {
      acc += dt;
      if (acc < TICK) return;
      acc = 0;
      let counts: ReturnType<typeof countByCategory> | null = null;
      for (const e of world.query(Carrier, Unit, Transform, Faction)) {
        const c = world.req(e, Carrier);
        const carries = world.req(e, Unit).def.carries!;
        if (!c.loaded) {
          if (carries.every > 0 && !carries.home && world.time >= c.reloadAt) c.loaded = true;
          // An empty dropship fighting near home goes back for a squad once the fight has moved off.
          if (carries.home) {
            const ammo = world.get(e, Ammo);
            const home = ctx.field.baseSites[world.req(e, Faction).id];
            if (ammo && !ammo.rearming && home && !fightNearHome(world, ctx, world.req(e, Faction).id, home.x, home.z)) ammo.rearming = true;
          }
          continue;
        }
        const t = world.req(e, Transform);
        let drop = false;
        if (carries.boarding) {
          // A boarding crew goes over the side once the buggy is alongside the vehicle it's after (see corsair.ts).
          const prey = world.get(e, Boarder)?.prey ?? null;
          if (prey !== null && world.has(prey, Transform)) {
            const pt = world.req(prey, Transform);
            const reach = BOARD_DROP + world.req(e, Unit).def.radius + (world.get(prey, Unit)?.def.radius ?? 1);
            drop = D.sq(pt.x - t.x) + D.sq(pt.z - t.z) <= D.sq(reach);
          }
        } else {
          const armed = world.get(e, Armed);
          if (armed?.target != null && world.has(armed.target, Transform)) {
            const tt = world.req(armed.target, Transform);
            const reach = carries.dropRange !== undefined ? carries.dropRange + world.req(e, Unit).def.radius + (world.get(armed.target, Unit)?.def.radius ?? 1) : DROP_RANGE;
            drop = D.sq(tt.x - t.x) + D.sq(tt.z - t.z) <= D.sq(reach);
          }
          const ai = world.get(e, Ai);
          const naval = world.req(e, Unit).def.move === 'naval';
          // A boat can only put its squad ashore at a shore: it lands them on the nearest bank once it's about as near
          // its fight as the water lets it come.
          if (naval && armed?.target != null && world.has(armed.target, Transform)) {
            const tt = world.req(armed.target, Transform);
            drop = D.sq(tt.x - t.x) + D.sq(tt.z - t.z) <= D.sq(DROP_RANGE + LAND_SLACK);
          }
          if (!drop && ai && ai.target >= 0) drop = D.sq(ai.objectiveX - t.x) + D.sq(ai.objectiveZ - t.z) <= D.sq(naval ? DROP_AT_OBJECTIVE + LAND_SLACK : DROP_AT_OBJECTIVE);
          if (drop && naval) drop = spawnSpot(ctx, t.x, t.z, 0.3) !== null;
        }
        if (!drop) continue;
        counts ??= countByCategory(world, ctx.sides.count);
        dropSquad(world, ctx, e, counts);
      }
    },
  };
}

/**
 * Put `e`'s squad on the ground beside it, as far as the cap allows, and mark
 * it unloaded. Also used when a boarding buggy is wrecked with its crew
 * aboard (death.ts), so they jump clear. Returns whether anyone got out.
 */
export function dropSquad(world: World, ctx: SimContext, e: Entity, counts = countByCategory(world, ctx.sides.count)): boolean {
  const c = world.get(e, Carrier);
  const unit = world.get(e, Unit);
  if (!c?.loaded || !unit?.def.carries) return false;
  const carries = unit.def.carries;
  const t = world.req(e, Transform);
  const faction = world.req(e, Faction).id;
  const lineUp = carries.squad.flatMap((m) => new Array<UnitId>(m.count).fill(m.unit as UnitId));
  const squad = newSquad(ctx);
  const prey = world.get(e, Boarder)?.prey ?? null;
  let dropped = 0;
  // Out of the back, spread a little either side.
  const back = t.heading + Math.PI;
  for (const id of lineUp) {
    const def = ctx.units[id];
    if (!canBuild(ctx, counts, faction, def)) break;
    const side = ctx.rng.range(-1.2, 1.2);
    const r = unit.def.radius + 0.8;
    const x = t.x + D.cos(back) * r - D.sin(back) * side;
    const z = t.z - D.sin(back) * r - D.cos(back) * side;
    // Aircraft (drones off an airship) take off from where they are; soldiers need ground with room.
    const spot = MOVE_RULES[def.move].flies ? (ctx.field.contains(x, z, 1) ? { x, z } : null) : spawnSpot(ctx, x, z, def.radius);
    if (!spot) continue;
    const man = spawnUnit(world, ctx, def, faction, spot.x, spot.z, squad);
    // A boarding crew goes straight for the vehicle the buggy brought it to.
    const b = prey !== null ? world.get(man, Boarder) : undefined;
    if (b) b.prey = prey;
    counts[faction][def.category] += capCost(def);
    dropped++;
  }
  if (dropped === 0) return false;
  recordSquad(ctx, squad, faction, lineUp);
  ctx.events.emit('squadDropped', { carrier: e, x: t.x, y: t.y, z: t.z, count: dropped });
  c.loaded = false;
  c.reloadAt = world.time + carries.every;
  // A dropship goes home for the next squad (see UnitDef.carries.home and rearm in ai.ts).
  const ammo = carries.home ? world.get(e, Ammo) : undefined;
  if (ammo) ammo.rearming = true;
  return true;
}

/**
 * A vehicle wrecked with a boarding party fighting aboard (see corsair.ts):
 * the boarders still alive jump clear round it and fight on on foot.
 */
export function bailOut(world: World, ctx: SimContext, e: Entity): void {
  const fight = world.get(e, BoardFight);
  world.remove(e, BoardFight);
  const def = fight ? ctx.units[fight.unit as UnitId] : undefined;
  if (!fight || !def) return;
  const t = world.req(e, Transform);
  const r = (world.get(e, Unit)?.def.radius ?? 1) + 0.8;
  const squad = newSquad(ctx);
  const out: UnitId[] = [];
  fight.crewIds.forEach((_, i) => {
    const a = t.heading + Math.PI * 0.5 + (i * Math.PI * 2) / fight.crewIds.length;
    const spot = spawnSpot(ctx, t.x + D.cos(a) * r, t.z + D.sin(a) * r, def.radius);
    if (!spot) return;
    spawnUnit(world, ctx, def, fight.faction, spot.x, spot.z, squad);
    out.push(def.id as UnitId);
  });
  if (out.length) recordSquad(ctx, squad, fight.faction, out);
}
