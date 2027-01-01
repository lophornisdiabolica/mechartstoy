import { Entity, System, World } from '../../core/ecs';
import { salvageOf } from '../kits';
import { bailOut, dropSquad } from './carriers';
import { restartSuperBuilds } from './production';
import { perish } from '../segments';
import { crackOpen } from '../kernel';
import {
  Ai,
  Ammo,
  Cargo,
  Pinned,
  Boarder,
  Salvager,
  Magazine,
  Armed,
  Arsenal,
  Shield,
  Falling,
  BoardFight,
  Building,
  Collider,
  Faction,
  GroundFollow,
  Guard,
  Health,
  Hit,
  makeTransform,
  Mover,
  OutpostPart,
  Renderable,
  Rubble,
  Targetable,
  Transform,
  Unit,
  Wreck,
} from '../components';
import { SimContext } from '../context';
import { applyDamage } from './projectiles';
import * as D from '../../core/dmath';
import { MOVE_RULES } from '../../world/moveClasses';
import { wreckageOf } from '../wreckage';
import type { UnitDef } from '../units';
import { blastCrater, craterOf } from '../craters';

/**
 * Seconds a hulk spends falling apart before it's gone: its parts drop off
 * and lie on the ground, then sink away one by one, well apart (drawn by
 * the page, see render/wrecks.ts), while its wreckage comes down round it.
 */
export const CRUMBLE_TIME = 20;
/**
 * How much longer a hulk stays than its unit's wreckTime says. Hulks used
 * to go within half a minute; now they linger long enough for a fight's
 * wrecks to be seen piling up round it, before they fall apart into the
 * wreckage on the ground (see wreckage.ts).
 */
export const WRECK_LINGER = 2.5;
/** Share of a vehicle's wreckage thrown about as it's destroyed; the rest comes down when the hulk falls apart. */
const BLOWN_OFF = 0.25;

/** How long a unit's hulk stays on the field, seconds (0 for none). */
export function wreckLife(def: { wreckTime: number }): number {
  // Plus the time it spends falling apart, which grew from 12 seconds to CRUMBLE_TIME.
  return def.wreckTime * WRECK_LINGER + CRUMBLE_TIME - 12;
}

/** Wreckage a destroyed unit leaves, or 0: infantry leave none, and nothing lands in water. */
function wreckageFor(ctx: SimContext, def: UnitDef, x: number, z: number): number {
  if (def.class === 'infantry' || def.move === 'naval' || def.wreckTime <= 0) return 0;
  if (ctx.field.isWater(x, z) && ctx.field.deckAt(x, z) === null) return 0;
  // The battle setting scales it (0 for none: the hulks still fall apart, but leave no junk).
  return wreckageOf(def.radius) * (ctx.settings.map.wreckage ?? 1);
}
/** Whether a hulk is a ground vehicle's that a salvage truck can tow off (see salvage.ts): not a super unit's or an aircraft's. */
function towable(def: UnitDef, mass: number, falls: boolean): boolean {
  return mass > 0 && !falls && def.category !== 'super' && def.class !== 'aircraft';
}
/** How fast a shot-down aircraft falls, world units per second; and a plane, which glides down. */
const FALL_SPEED = 7;
const GLIDE_SPEED = 3;
/** How fast a glider (UnitDef.glides) sinks. */
const GLIDER_SINK = 0.9;

/**
 * Handles anything at 0 hp. Units become wrecks (or vanish); buildings are
 * replaced by a rubble entity that the rebuild system later turns back into
 * a construction site.
 */
export function deathSystem(ctx: SimContext): System {
  return {
    name: 'death',
    update(world) {
      for (const e of world.query(Health, Transform)) {
        if (world.req(e, Health).hp > 0) continue;
        const t = world.req(e, Transform);
        const faction = world.req(e, Faction).id;
        const killer = world.req(e, Health).lastHit;

        const unit = world.get(e, Unit);
        if (unit) {
          ctx.events.emit('unitDestroyed', { entity: e, x: t.x, y: t.y, z: t.z, def: unit.def, faction, killer });
          // A Land-train's cars go with its lead car (see segments.ts perish).
          const whole = perish(world, e);
          // A boarding crew still aboard a wrecked buggy jumps clear (see corsair.ts).
          if (unit.def.carries?.boarding) dropSquad(world, ctx, e);
          // So does a boarding party fighting aboard a vehicle that's wrecked under it.
          if (world.has(e, BoardFight)) bailOut(world, ctx, e);
          // A Kernel hull cracks open and what it carried drives out (see kernel.ts).
          if (unit.def.inner) crackOpen(world, ctx, e, unit.def, faction);
          // Losing a super unit is a real setback: the next one takes a full build from now.
          // The last of a super train that had already lost cars doesn't start the build over: it just stops slowing it (see production.ts).
          if (unit.def.category === 'super' && whole && faction >= 0 && !world.has(e, Guard)) restartSuperBuilds(world, ctx, faction, unit.def);
          // Fuel tanks go up, and the spilt fuel burns (see UnitDef.explodes).
          if (unit.def.explodes) {
            explode(world, ctx, t, unit.def.explodes, killer, e);
            ctx.fire.add(t.x, t.z, unit.def.explodes.radius * 0.6, 1, faction, unit.def.id);
          }
          // A super unit going up leaves a crater (an aircraft's, where it comes down).
          const crater = craterOf(ctx, unit.def);
          const flying = MOVE_RULES[unit.def.move].flies;
          if (crater && !flying) blastCrater(world, ctx, t.x, t.z, crater.radius, crater.depth);
          if (unit.def.wreckTime <= 0) {
            world.destroy(e);
            continue;
          }
          // A shot-down aircraft keeps flying on as it falls (planes most of all), and blows up where it comes down.
          const mover = world.get(e, Mover);
          if (mover && MOVE_RULES[mover.move].flies) {
            const d = unit.def;
            const speed = d.glides ?? (d.fixedWing ? d.speed * 0.8 : d.speed * 0.45);
            const plane = d.fixedWing || d.glides !== undefined;
            world.add(e, Falling, { vx: D.cos(t.heading) * speed, vz: -D.sin(t.heading) * speed, spin: plane ? 0 : ((e % 2) * 2 - 1) * (d.radius > 2 ? 0.3 : 2.5), damage: 15 + d.hp * 0.08, radius: 1.5 + d.radius, ...(crater ? { crater } : {}), ...(d.glides !== undefined ? { sink: GLIDER_SINK } : {}) });
          }
          for (const c of [Unit, Health, Armed, Arsenal, Shield, Ai, Mover, Collider, Targetable, Ammo, Magazine, Cargo, Pinned, Boarder, Salvager]) world.remove(e, c);
          // Bits fly off as it goes (an aircraft's land where it comes down); the hulk keeps the rest.
          const mass = wreckageFor(ctx, unit.def, t.x, t.z);
          const falls = world.has(e, Falling);
          if (mass > 0 && !falls) ctx.wreckage.add(t.x, t.z, unit.def.radius * 1.2, mass * BLOWN_OFF);
          world.add(e, Wreck, { removeAt: world.time + wreckLife(unit.def), mass: falls ? mass : mass * (1 - BLOWN_OFF), size: unit.def.radius, ...(towable(unit.def, mass, falls) ? { towable: true, salvage: salvageOf(unit.def) } : {}) });
          continue;
        }

        const building = world.get(e, Building);
        if (building) {
          const def = building.def;
          const part = world.get(e, OutpostPart);
          ctx.events.emit('buildingDestroyed', { entity: e, x: t.x, y: t.y, z: t.z, def, faction, killer });
          world.destroy(e);
          if (def.explodes) explode(world, ctx, t, def.explodes, killer);
          // What engineers put up is gone for good (see BuildingDef.field).
          if (def.field) continue;
          const r = world.create();
          world.add(r, Transform, makeTransform(t.x, t.y, t.z, t.heading));
          world.add(r, Renderable, { model: 'rubble', scale: def.radius });
          world.add(r, Rubble, { def, faction, heading: t.heading, rebuildAt: world.time + def.rebuildDelay });
          if (part) world.add(r, OutpostPart, { outpost: part.outpost });
        }
      }
    },
  };
}

/**
 * A building or unit going up (a fuel depot, a Firestorm unit's tanks): hurts everything round it, its own
 * side's units and buildings too, falling off toward the edge like splash.
 * The kills go to whoever destroyed the building.
 */
function explode(world: World, ctx: SimContext, at: Transform, blast: { damage: number; radius: number }, killer: Hit | null, self: Entity | null = null): void {
  ctx.grid.forEachNear(at.x, at.z, blast.radius + 3, (other, d2) => {
    if (other === self || !world.has(other, Targetable) || world.req(other, Health).hp <= 0) return;
    // Aircraft overhead are out of reach, as with any ground burst.
    const edge = D.hypot(Math.max(0, Math.sqrt(d2) - world.req(other, Collider).radius), Math.max(0, world.req(other, Transform).y - at.y));
    if (edge > blast.radius) return;
    applyDamage(world, ctx, other, blast.damage * (1 - 0.6 * (edge / blast.radius)), killer);
  });
  ctx.events.emit('impact', { x: at.x, y: at.y + 1, z: at.z, kind: 'artillery', splash: blast.radius });
}

export function wreckSystem(ctx?: SimContext): System {
  return {
    name: 'wrecks',
    update(world, dt) {
      ctx?.wreckage.rust(dt);
      for (const e of world.query(Wreck)) {
        const wreck = world.req(e, Wreck);
        const g = world.get(e, GroundFollow);
        // Shot-down aircraft fall out of the sky first, flying on as they go, and explode where they hit.
        const falling = world.get(e, Falling);
        if (falling && g) {
          const t = world.req(e, Transform);
          t.x += falling.vx * dt;
          t.z += falling.vz * dt;
          t.heading += falling.spin * dt;
          g.offset = Math.max(0, g.offset - dt * (falling.sink ?? (falling.spin === 0 ? GLIDE_SPEED : FALL_SPEED)));
          if (g.offset <= 0) {
            world.remove(e, Falling);
            if (ctx && wreck.mass) {
              // Bits of it scatter where it comes down.
              if (ctx.field.isWater(t.x, t.z) && ctx.field.deckAt(t.x, t.z) === null) wreck.mass = 0;
              else {
                ctx.wreckage.add(t.x, t.z, 2.5, wreck.mass * BLOWN_OFF);
                wreck.mass *= 1 - BLOWN_OFF;
              }
            }
            if (ctx) {
              explode(world, ctx, t, { damage: falling.damage, radius: falling.radius }, null);
              if (falling.crater) blastCrater(world, ctx, t.x, t.z, falling.crater.radius, falling.crater.depth);
            }
          }
          continue;
        }
        if (g && g.offset > 0) g.offset = Math.max(0, g.offset - dt * FALL_SPEED);
        if (world.time >= wreck.removeAt - CRUMBLE_TIME && wreck.mass) {
          // The hulk falls apart into the wreckage round it: a heap where it stood.
          if (ctx) {
            const t = world.req(e, Transform);
            ctx.wreckage.add(t.x, t.z, Math.max(0.75, (wreck.size ?? 1) * 0.7), wreck.mass);
          }
          wreck.mass = 0;
        }
        if (world.time >= wreck.removeAt) world.destroy(e);
      }
    },
  };
}
