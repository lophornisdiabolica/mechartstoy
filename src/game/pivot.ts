import { Entity, System, World } from '../core/ecs';
import { Armed, Arsenal, Collider, Faction, GroundFollow, Health, makeNavState, Morph, Mover, Renderable, Tilt, Transform, Unit } from './components';
import { SimContext } from './context';
import { armed, arsenalFor, TILTS } from './spawn';
import { UnitDef, UnitId } from './units';
import { modeOrders } from './commander/modes';
import { MOVE_RULES } from '../world/moveClasses';

/*
 * Pivot: units that change shape. A unit with `UnitDef.modes` can switch
 * into another unit type: a siege tank plants and unfolds into a siege gun,
 * a walker folds into a jet and lands again, the APC stands up on legs, the
 * Janus folds down onto its tracks. Each mode is a unit type of its own
 * (its own weapons, armour, speed and movement class); health carries
 * across. The switch takes `modes.time` seconds, during which the unit
 * neither moves nor fires: it's exposed. Then it keeps its new shape at
 * least `modes.hold` seconds, so nothing flickers between the two.
 *
 * Units never decide to switch themselves: the side's Commander does
 * (commander/modes.ts), checked every DECIDE seconds. The page eases the
 * model's fold along with Morph.pose (see rig.morph); when the switch is
 * done the unit takes the other type, and its model with it, already at
 * that pose.
 */

/** Seconds between the Commander's looks at which units should switch. */
const DECIDE = 0.5;

/** Start switching a unit into its other mode, if it may (not switching already, held long enough). Returns whether it started. */
export function startSwitch(world: World, e: Entity): boolean {
  const def = world.get(e, Unit)?.def;
  const morph = world.get(e, Morph);
  if (!def?.modes || !morph || morph.to !== null) return false;
  if (world.time - morph.since < def.modes.hold) return false;
  morph.to = def.modes.to;
  morph.t = 0;
  morph.time = def.modes.time;
  return true;
}

/** Whether a unit is partway through a switch. */
export function switching(world: World, e: Entity): boolean {
  return (world.get(e, Morph)?.to ?? null) !== null;
}

/**
 * Turn a unit into another type in place: same entity, squad, orders,
 * health and place; the new type's weapons, armour, speed, movement and model.
 */
function becomes(world: World, ctx: SimContext, e: Entity, next: UnitDef): void {
  world.req(e, Unit).def = next;
  world.req(e, Renderable).model = next.model;
  const h = world.req(e, Health);
  h.armor = next.armor;
  world.req(e, Collider).radius = next.radius;
  const mover = world.req(e, Mover);
  mover.speed = next.speed;
  mover.turnRate = next.turnRate;
  mover.move = next.move;
  mover.nav = makeNavState();
  mover.targetX = mover.targetZ = null;
  if (next.fixedWing || next.cruises) {
    const t = world.req(e, Transform);
    mover.cruise = true;
    mover.loiterX = t.x;
    mover.loiterZ = t.z;
  } else {
    delete mover.cruise;
    delete mover.loiterX;
    delete mover.loiterZ;
  }
  const old = world.get(e, Armed);
  const aim = old?.aim ?? 0;
  const fresh = armed(ctx, next.weapon, next.sight, next.turret, next.turret ? next.turretTurnRate : next.turnRate, next.radius * 0.8, aim, next.siege, next.model);
  // Fresh off the switch, the gun still has to come round: no free shot.
  fresh.cooldown = Math.max(fresh.cooldown, next.weapon.cooldown * 0.5);
  world.add(e, Armed, fresh);
  const arsenal = arsenalFor(ctx, next.mounts, next.sight, next.turretTurnRate, next.radius, aim, next.siege);
  if (arsenal) world.add(e, Arsenal, arsenal);
  else if (world.has(e, Arsenal)) world.remove(e, Arsenal);
  if (TILTS.has(next.move) && !world.has(e, Tilt)) world.add(e, Tilt, { pitch: 0, roll: 0, ppitch: 0, proll: 0, sx: NaN, sz: NaN, sheading: NaN, wantPitch: 0, wantRoll: 0, lift: 0 });
  else if (!TILTS.has(next.move) && world.has(e, Tilt)) world.remove(e, Tilt);
}

/** Runs switches through to the end, and every DECIDE seconds lets each Commander order new ones. */
export function pivotSystem(ctx: SimContext): System {
  let nextDecide = 0;
  return {
    name: 'pivot',
    update(world, dt) {
      if (world.time >= nextDecide) {
        nextDecide = world.time + DECIDE;
        modeOrders(world, ctx);
      }
      for (const e of world.query(Morph, Unit, Mover)) {
        const morph = world.req(e, Morph);
        if (morph.to === null) continue;
        const def = world.req(e, Unit).def;
        const next = ctx.units[morph.to as UnitId] as UnitDef | undefined;
        if (!next || !def.modes) {
          morph.to = null;
          continue;
        }
        // Exposed while it changes: it stands, and its guns wait.
        const mover = world.req(e, Mover);
        mover.targetX = mover.targetZ = null;
        mover.speed = 0;
        const gun = world.get(e, Armed);
        if (gun) gun.cooldown = Math.max(gun.cooldown, 0.2);
        const arsenal = world.get(e, Arsenal);
        if (arsenal) for (const a of arsenal.arms) a.cooldown = Math.max(a.cooldown, 0.2);
        morph.t += dt;
        const k = Math.min(1, morph.t / morph.time);
        const from = def.modes.pose;
        const to = next.modes?.pose ?? 1 - from;
        morph.pose = from + (to - from) * k;
        // A flier coming in to land sinks to the ground as it unfolds.
        const g = world.get(e, GroundFollow);
        if (g && MOVE_RULES[def.move].flies && !MOVE_RULES[next.move].flies) g.offset = MOVE_RULES[def.move].altitude * (1 - k);
        if (k < 1) continue;
        // The side's own version of the type, with its techs (see overrides.ts).
        const f = world.get(e, Faction)?.id ?? -1;
        const mods = f >= 0 ? ctx.mods?.[f] : undefined;
        becomes(world, ctx, e, mods ? mods.units[next.id as UnitId] : next);
        morph.to = null;
        morph.pose = to;
        morph.since = world.time;
        if (g && !MOVE_RULES[next.move].flies) g.offset = MOVE_RULES[next.move].altitude;
        ctx.events.emit('switched', { entity: e, def: next });
      }
    },
  };
}
