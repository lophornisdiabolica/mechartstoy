import { Entity, System, World } from '../core/ecs';
import { Faction, Health, Inspired, Projectile, Transform, Unit } from './components';
import { SimContext } from './context';
import { weaponsOf } from './arsenal';
import { AuraDef, Element, UnitDef, WeaponDef } from './units';

/*
 * Auras: units that lead the allies round them (UnitDef.aura), so any unit
 * can carry one: a boss's titan, a banner bearer in a squad, or a unit a
 * campaign side has been given.
 *
 * Every AURA_TICK seconds each living leader marks the allies within its
 * radius (ctx.sides.allied, its own side and team-mates) as Inspired, the
 * leader itself included. A unit in several auras takes the best of each
 * multiplier, so by default they don't stack: two banners side by side lead
 * no better than one. An aura tagged `stacks` (the Triumvirate's titans and
 * command cars) multiplies on top of that instead, once per kind of
 * leader: a shield titan's guard and a banner titan's guard both count,
 * but two command cars count as one. It keeps the colour of the nearest
 * leader, for its mark.
 * Damage is taken on when a shot is fired (Projectile.boost, so a shell
 * already flying keeps what it left with), range where targeting asks for
 * it (effectiveRange), reload pace in the weapons system, and guard in
 * applyDamage, so it covers every kind of hurt. A unit that leaves every
 * aura, or whose leader dies, loses Inspired on the next tick.
 *
 * An aura with an `element` leads only units that fight in it. A unit's
 * element comes from what it fires (elementOf), so it works on any unit,
 * whichever doctrine it was borrowed from.
 *
 * What a watcher sees (render/auraMarks.ts): a faint outline of each
 * leader's reach on the ground round it, in its colour, and a mark in that
 * colour under each unit it leads while it's led.
 *
 * With no leader on the field the system does nothing but look for one.
 */

/** Seconds between aura updates. */
export const AURA_TICK = 0.5;

function weaponElement(w: WeaponDef): Element | null {
  if (w.projectile === 'flame') return 'fire';
  if (w.frost || w.shatter) return 'frost';
  if (w.tangle || w.plants || w.projectile === 'vine') return 'vine';
  if (w.arcs || w.discharge || w.soaks) return 'storm';
  return null;
}

const ELEMENTS = new WeakMap<UnitDef, Element | null>();

/**
 * What element a unit fights in, from its weapons (its main one first): flame
 * is fire, frost or a shatter round is frost, vines or seeds are vine, arcs, a
 * shock or water are storm. Null for most units.
 */
export function elementOf(def: UnitDef): Element | null {
  let el = ELEMENTS.get(def);
  if (el !== undefined) return el;
  el = null;
  for (const w of weaponsOf(def)) {
    el = weaponElement(w);
    if (el) break;
  }
  ELEMENTS.set(def, el);
  return el;
}

/** Whether an aura leads a unit of this kind (its element filter; allies are checked by the caller). */
export function leads(aura: AuraDef, def: UnitDef): boolean {
  if (!aura.element) return true;
  const el = elementOf(def);
  return el !== null && (aura.element === 'any' || aura.element === el);
}

/** Damage times this for a shot `e` fires now (see Projectile.boost). */
export function inspiredDamage(world: World, e: Entity): number {
  return world.get(e, Inspired)?.damage ?? 1;
}

/** Range times this for `e`'s weapons. */
export function inspiredRange(world: World, e: Entity): number {
  return world.get(e, Inspired)?.range ?? 1;
}

/** Reload pace times this for `e`'s weapons. */
export function inspiredPace(world: World, e: Entity): number {
  return world.get(e, Inspired)?.pace ?? 1;
}

/** The share of a hit `e` takes. */
export function inspiredGuard(world: World, e: Entity): number {
  return world.get(e, Inspired)?.guard ?? 1;
}

/** A shot's damage after the aura its shooter was in when it fired. */
export function boosted(p: Projectile, damage: number): number {
  return p.boost !== undefined ? damage * p.boost : damage;
}

/** Marks the allies round each leader as Inspired, and sends out the leaders' rings (see the header). */
export function auraSystem(ctx: SimContext): System {
  let acc = 0;
  /** Whether there were leaders last tick, so their marks are cleared once the last one goes. */
  let had = false;
  /** How far each led unit is from the leader whose colour it has, squared. */
  const nearest = new Map<Entity, number>();
  return {
    name: 'auras',
    update(world, dt) {
      acc += dt;
      if (acc < AURA_TICK) return;
      acc = 0;
      const best = new Map<Entity, Inspired>();
      /** Each unit's stacking auras, by the kind of leader (a kind counts once). */
      const stacked = new Map<Entity, Map<string, AuraDef>>();
      nearest.clear();
      for (const e of world.query(Unit, Transform, Faction)) {
        const aura = world.req(e, Unit).def.aura;
        if (!aura || (world.get(e, Health)?.hp ?? 1) <= 0) continue;
        const t = world.req(e, Transform);
        const f = world.req(e, Faction).id;
        const r2 = aura.radius * aura.radius;
        ctx.grid.forEachNear(t.x, t.z, aura.radius, (other, d2) => {
          if (d2 > r2) return;
          const def = world.get(other, Unit)?.def;
          const of = world.get(other, Faction)?.id;
          if (!def || of === undefined || !ctx.sides.allied(of, f) || !leads(aura, def)) return;
          let b = best.get(other);
          if (!b) best.set(other, (b = { damage: 1, range: 1, pace: 1, guard: 1, color: aura.color }));
          if (d2 < (nearest.get(other) ?? Infinity)) {
            nearest.set(other, d2);
            b.color = aura.color;
          }
          if (aura.stacks) {
            let kinds = stacked.get(other);
            if (!kinds) stacked.set(other, (kinds = new Map()));
            kinds.set(world.req(e, Unit).def.id, aura);
            return;
          }
          if (aura.damage) b.damage = Math.max(b.damage, aura.damage);
          if (aura.range) b.range = Math.max(b.range, aura.range);
          if (aura.pace) b.pace = Math.max(b.pace, aura.pace);
          if (aura.guard) b.guard = Math.min(b.guard, aura.guard);
        });
      }
      // Stacking auras multiply onto the best of the rest, one of each kind of leader.
      for (const [other, kinds] of stacked) {
        const b = best.get(other)!;
        for (const aura of kinds.values()) {
          if (aura.damage) b.damage *= aura.damage;
          if (aura.range) b.range *= aura.range;
          if (aura.pace) b.pace *= aura.pace;
          if (aura.guard) b.guard *= aura.guard;
        }
      }
      if (best.size === 0 && !had) return;
      had = best.size > 0;
      for (const e of [...world.query(Inspired)]) if (!best.has(e)) world.remove(e, Inspired);
      for (const [e, b] of best) {
        const had = world.get(e, Inspired);
        if (had) Object.assign(had, b);
        else world.add(e, Inspired, b);
      }
    },
  };
}
