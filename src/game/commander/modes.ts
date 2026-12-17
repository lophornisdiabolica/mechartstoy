import { Entity, World } from '../../core/ecs';
import { Armed, Faction, Morph, Mover, Targetable, Transform, Unit } from '../components';
import { SimContext } from '../context';
import { startSwitch, switching } from '../pivot';
import { MOVE_RULES } from '../../world/moveClasses';
import * as D from '../../core/dmath';

/*
 * When Pivot's units change shape (see pivot.ts). The side's Commander
 * decides, never the unit itself, by each mode's `kind`:
 *
 * - siege: a siege tank plants when an enemy is at siege range (past
 *   PLANT_NEAR, within PLANT_FAR) and nothing is close; planted, it packs
 *   up when an enemy gets right up to it, when nothing has been in reach
 *   for a while, when its army has moved on without it, or when it has
 *   sat IDLE seconds without a shot (the enemy behind a ridge, or out of
 *   sight with no spotter): then it drives on and won't plant again for
 *   a while.
 * - jet: a walker folds into a jet when it has far to go and nothing near;
 *   a jet lands when the enemy is close below it or it's nearly there, on
 *   ground a walker can stand on.
 * - legs: the APC rolls on wheels, and stands up on legs once the enemy is near.
 * - stance: the Janus picks its shape by what it's fighting. It stands
 *   as a walker, flak up, while aircraft or infantry are the nearest
 *   threat, and folds down into a tank, AP cannons steadied on the hull,
 *   when enemy vehicles or super units are nearest and nothing flies near.
 */

/** A siege tank plants for an enemy between these distances. */
const PLANT_NEAR = 13;
const PLANT_FAR = 26;
/** Planted, it packs up for an enemy this close... */
const TOO_CLOSE = 7;
/** ...for nothing within this... */
const PLANTED_REACH = 30;
/** ...or when its army's middle is this far off. */
const LEFT_BEHIND = 28;
/** Planted this long without firing, it packs up, and won't plant again for REPLANT seconds. */
const IDLE = 16;
const REPLANT = 15;
/** A walker takes off with this far to go and no enemy within EASY; a jet lands with an enemy within LAND_NEAR or this close to where it's going. */
const FLY_FAR = 34;
const EASY = 20;
const LAND_NEAR = 15;
const ARRIVED = 10;
/** The APC stands up on legs for an enemy within LEGS_NEAR, and back onto wheels with none within WHEELS_CLEAR. */
const LEGS_NEAR = 20;
const WHEELS_CLEAR = 28;
/** The Janus looks this far for what it's fighting, and stands up for any aircraft within AIR_NEAR. */
const JANUS_LOOK = 22;
const AIR_NEAR = 16;

/** Distance to the nearest enemy unit or building of `e`'s (on the ground only, with `ground`), within `reach`; Infinity if none. */
function nearestEnemy(world: World, ctx: SimContext, e: Entity, reach: number, ground = false): number {
  const t = world.req(e, Transform);
  const faction = world.req(e, Faction).id;
  let best = Infinity;
  ctx.grid.forEachNear(t.x, t.z, reach, (other, d2) => {
    if (other === e || d2 > reach * reach) return;
    const f = world.get(other, Faction);
    if (!f || !ctx.sides.hostile(faction, f.id) || !world.has(other, Targetable)) return;
    if (ground) {
      const m = world.get(other, Mover);
      if (m && MOVE_RULES[m.move].flies) return;
    }
    const d = Math.sqrt(d2);
    if (d < best) best = d;
  });
  return best;
}

/** Distances to the nearest enemy aircraft, armour (vehicles and supers) and infantry within `reach` of `e`; Infinity for none. */
function nearestByKind(world: World, ctx: SimContext, e: Entity, reach: number): { air: number; armour: number; foot: number } {
  const t = world.req(e, Transform);
  const faction = world.req(e, Faction).id;
  const out = { air: Infinity, armour: Infinity, foot: Infinity };
  ctx.grid.forEachNear(t.x, t.z, reach, (other, d2) => {
    if (other === e || d2 > reach * reach) return;
    const f = world.get(other, Faction);
    const def = world.get(other, Unit)?.def;
    if (!f || !def || !ctx.sides.hostile(faction, f.id) || !world.has(other, Targetable)) return;
    const d = Math.sqrt(d2);
    const kind = def.category === 'air' ? 'air' : def.category === 'infantry' ? 'foot' : 'armour';
    if (d < out[kind]) out[kind] = d;
  });
  return out;
}

/** How far a unit has to go: to where it's moving, or failing that, nowhere. */
function toGo(world: World, e: Entity): number {
  const m = world.req(e, Mover);
  if (m.targetX === null || m.targetZ === null) return 0;
  const t = world.req(e, Transform);
  return D.hypot(m.targetX - t.x, m.targetZ - t.z);
}

/** Every Commander's calls on its shape-changing units: which should switch now. */
export function modeOrders(world: World, ctx: SimContext): void {
  for (const e of world.query(Unit, Faction, Transform, Mover)) {
    const def = world.req(e, Unit).def;
    const modes = def.modes;
    if (!modes || switching(world, e)) continue;
    const faction = world.req(e, Faction).id;
    if (faction < 0) continue;
    let go = false;
    if (modes.kind === 'siege') {
      const near = nearestEnemy(world, ctx, e, PLANTED_REACH);
      const morph = world.get(e, Morph);
      if (modes.pose === 0) go = near > PLANT_NEAR && near < PLANT_FAR && world.time >= (morph?.replantAt ?? 0);
      else {
        const pic = ctx.commander.sides[faction];
        const t = world.req(e, Transform);
        const behind = pic?.armyX != null && pic.armyZ != null && D.hypot(pic.armyX - t.x, pic.armyZ - t.z) > LEFT_BEHIND;
        const fired = Math.max(world.get(e, Armed)?.firedAt ?? -Infinity, morph?.since ?? -Infinity);
        const idle = world.time - fired > IDLE;
        go = near < TOO_CLOSE || near === Infinity || behind || idle;
        if (idle && morph) morph.replantAt = world.time + IDLE + REPLANT;
      }
    } else if (modes.kind === 'jet') {
      if (modes.pose === 0) go = toGo(world, e) > FLY_FAR && nearestEnemy(world, ctx, e, EASY) === Infinity;
      else {
        const t = world.req(e, Transform);
        const landable = ctx.navs.for('walker').terrainAllowsAt(t.x, t.z);
        go = landable && (nearestEnemy(world, ctx, e, LAND_NEAR, true) < LAND_NEAR || toGo(world, e) < ARRIVED);
      }
    } else if (modes.kind === 'legs') {
      const near = nearestEnemy(world, ctx, e, WHEELS_CLEAR);
      go = modes.pose === 0 ? near < LEGS_NEAR : near === Infinity;
    } else if (modes.kind === 'stance') {
      const look = nearestByKind(world, ctx, e, JANUS_LOOK);
      // Armour nearest and nothing in the air: fold down into a tank. Aircraft near, or infantry nearer than any armour: stand up.
      const wantTank = look.air > AIR_NEAR && look.armour < look.foot;
      go = modes.pose === 0 ? wantTank : !wantTank && (look.air <= AIR_NEAR || look.foot < look.armour);
    }
    if (go) startSwitch(world, e);
  }
}
