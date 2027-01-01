import { dose, onPatient } from '../serum';
import { sonicHit } from '../howl';
import { hitTaker } from '../segments';
import { platedShare } from '../overseer';
import { chainArcs } from '../tempest';
import { woodland } from '../doctrines';
import { Entity, System, World } from '../../core/ecs';
import { Building, Shield, Collider, Faction, Health, Hit, HitAt, Linked, Parts, Projectile, Targetable, Transform, Unit } from '../components';
import { SimContext } from '../context';
import { entityHeight, inTrench, UNIT_HIT_SLACK } from '../lineOfFire';
import { boosted, inspiredGuard } from '../auras';
import * as D from '../../core/dmath';
import { heatPerShot } from '../fire';
import { hitDome } from '../shields';
import { hack } from '../hacking';
import { pin } from '../corsair';
import { partHit, partSoak, hurtPart, wearParts } from '../parts';
import { plantGrove, TANGLE_RADIUS } from '../verdant';
import { chainOf, ripple } from '../lattice';

/** Whether an infantryman is crouched in ancient ruins (paving, see world/traits.ts), and the burst at (x, z) is outside them. */
function inRuins(world: World, ctx: SimContext, e: Entity, x: number, z: number): boolean {
  if (world.get(e, Unit)?.def.class !== 'infantry') return false;
  const t = world.req(e, Transform);
  return ctx.field.groundAt(t.x, t.z).id === 'paving' && ctx.field.groundAt(x, z).id !== 'paving';
}

/** The least share of a hit that gets through armour, however thick: small arms still chip away, slowly. */
export const MIN_DAMAGE_SHARE = 0.1;

/** Share of a burst outside the trench that reaches soldiers in it. */
const TRENCH_SPLASH = 0.5;

/** Damage a hit of `amount` does through `armor`: the armour (less the share `pierce` goes through) is taken off, down to MIN_DAMAGE_SHARE of the hit. */
export function damageThrough(amount: number, armor: number, pierce = 0): number {
  return Math.max(amount * MIN_DAMAGE_SHARE, amount - armor * (1 - pierce));
}

/**
 * `pierce`: the share of armour the hit goes through (1 for white-hot fire, see fire.ts; guard towers' AP shells, see
 * WeaponDef.pierce). `at`: where a shell or pellet came from and struck, so it can land on one of the unit's parts
 * (see parts.ts); hits without it only hurt the hull.
 */
export function applyDamage(world: World, ctx: SimContext, e: Entity, amount: number, by: Hit | null = null, pierce = 0, at: HitAt | null = null): void {
  // A placed hit on a unit with parts lands on the one facing the shooter; a shield soaks its share first (see parts.ts).
  const struck = e;
  const part = at && world.has(e, Unit) ? partHit(world, struck, at) : -1;
  if (part >= 0) amount *= partSoak(world, ctx, struck, part, amount, at!);
  // A myriad loses segments, not its life (see segments.ts).
  e = hitTaker(world, e);
  const h = world.get(e, Health);
  if (!h) return;
  const building = world.get(e, Building);
  // As a battle escalates, sieges bite harder so a won field turns into a won battle.
  if (building) amount *= 1 + ctx.escalation.siege;
  // A unit an aura guards takes a share of each hit (see auras.ts).
  const guard = inspiredGuard(world, e);
  if (guard !== 1) amount *= guard;
  // An Overseer drone plated against this weapon's tag takes less of it (see overseer.ts).
  amount *= platedShare(world, ctx, e, by);
  const through = damageThrough(amount, h.armor, pierce);
  // A part inside the hull takes what got through on top (see parts.ts).
  const inner = part >= 0 && !world.req(struck, Unit).def.parts![part].soak ? () => hurtPart(world, ctx, struck, part, through, at!.y) : undefined;
  // Lattice's threads share what got through evenly along the chain (see lattice.ts).
  const chain = world.has(e, Linked) ? chainOf(world, e) : null;
  if (chain) {
    ripple(world, chain, through);
    for (const m of chain) hurt(world, ctx, m, world.req(m, Health), through / chain.length, by, m === e ? inner : undefined);
  } else hurt(world, ctx, e, h, through, by, inner);
}

/** Takes `through` off a unit's or building's health, and tells who needs to know; `inner` hurts the part struck, if any. */
function hurt(world: World, ctx: SimContext, e: Entity, h: Health, through: number, by: Hit | null, inner?: () => void): void {
  const before = h.hp;
  const building = world.get(e, Building);
  h.hp -= through;
  h.hurtAt = world.time;
  inner?.();
  if (before > 0) {
    const unit = world.get(e, Unit);
    ctx.events.emit('damaged', {
      victim: unit ? unit.def.id : building ? building.def.id : 'unknown',
      category: unit ? unit.def.category : 'building',
      faction: world.get(e, Faction)?.id ?? -1,
      amount: Math.min(through, before),
      by,
    });
  }
  // Only the blow that lands while it's still standing counts.
  if (by && before > 0) h.lastHit = by;
  // Parts that wear with the hull break as its health falls (see parts.ts).
  if (before > 0 && world.has(e, Parts)) wearParts(world, ctx, e);
  if (building && before > h.max / 2 && h.hp <= h.max / 2 && h.hp > 0) {
    const t = world.req(e, Transform);
    ctx.events.emit('buildingDamaged', { entity: e, x: t.x, y: t.y, z: t.z, def: building.def });
  }
}

/** Share of an orbital strike's delay it waits overhead before the beam comes down. */
const ORBITAL_HOLD = 0.9;

/** Flies projectiles along their fixed path and applies damage on arrival. */
/** How far past a moving ally's edge a dart still finds it. */
const DART_SLACK = 1.2;

/** How much further from where it lands a sonic pulse still hits what it was fired at. */
const SONIC_SLACK = 2.5;

export function projectileSystem(ctx: SimContext): System {
  return {
    name: 'projectiles',
    update(world, dt) {
      for (const e of world.query(Projectile, Transform)) {
        const p = world.req(e, Projectile);
        const t = world.req(e, Transform);
        p.elapsed += dt;
        const k = Math.min(1, p.elapsed / p.duration);
        t.x = p.sx + (p.ex - p.sx) * k;
        t.z = p.sz + (p.ez - p.sz) * k;
        t.y = p.sy + (p.ey - p.sy) * k + p.arcHeight * 4 * k * (1 - k);
        // An orbital strike waits high overhead while its ring closes, then comes straight down (see zenith.ts).
        if (p.kind === 'orbital') {
          const down = Math.max(0, (k - ORBITAL_HOLD) / (1 - ORBITAL_HOLD));
          t.y = p.sy + (p.ey - p.sy) * down;
        }
        t.heading = D.atan2(-(p.ez - p.sz), p.ex - p.sx);
        if (k < 1) continue;

        const hit = new Set<Entity>();
        const w = p.weapon;
        const by: Hit = { source: p.source, faction: p.faction, weapon: p.weapon.name };
        // Bursting on an enemy dome that's still up: the dome takes it all (see shields.ts).
        if (p.dome !== undefined && world.get(p.dome, Shield)?.downUntil === -Infinity) {
          hitDome(world, ctx, p.dome, w.damage * (w.breaker ?? 1), p.ex, p.ey, p.ez, by);
          ctx.events.emit('impact', { x: p.ex, y: p.ey, z: p.ez, kind: p.kind, splash: 0 });
          world.destroy(e);
          continue;
        }
        // A dart lands on the ally it was fired at: it mends it instead (see serum.ts).
        if (w.heals) {
          if (p.target !== null && world.has(p.target, Targetable) && onPatient(world, p.target, p.ex, p.ez, world.req(p.target, Collider).radius + DART_SLACK)) dose(world, ctx, p.target, w.heals, w.enrages);
          ctx.events.emit('impact', { x: p.ex, y: p.ey, z: p.ez, kind: p.kind, splash: 0 });
          world.destroy(e);
          continue;
        }
        // Direct hit on what the shot was heading for, if it's still where the shot landed. Shots that
        // end on an allied building (direct fire it was in the way of) just spark off it.
        if (p.target !== null && world.has(p.target, Targetable)) {
          const tt = world.req(p.target, Transform);
          // Direct fire stops at the edge of what it hits, so it gets a little more room.
          // A sound wave is wide: it still finds a target that another pulse has just shoved (see howl.ts).
          const r = world.req(p.target, Collider).radius + (w.arc ? 0.4 : UNIT_HIT_SLACK + 0.5) + (w.shoves ? SONIC_SLACK : 0);
          const victim = world.req(p.target, Faction).id;
          const friendly = ctx.sides.allied(victim, p.faction);
          if (!friendly && D.sq(tt.x - p.ex) + D.sq(tt.z - p.ez) <= r * r) {
            // Shard guns shatter what's frozen: anything standing on its enemies' frost (see frost.ts).
            const shattered = w.shatter !== undefined && ctx.frost.hostileAt(ctx, tt.x, tt.z, victim);
            if (shattered) ctx.events.emit('shatter', { x: tt.x, y: p.ey, z: tt.z });
            // A hack turns what it lands on rather than hurting it (see hacking.ts).
            // A harpoon pins the vehicle it lands in, as well as hurting it (see corsair.ts).
            if (w.harpoon) pin(world, ctx, p.target, p.from, p.faction, w.harpoon);
            if (w.hack) hack(world, ctx, p.target, p.faction, w.hack);
            else {
              const dealt = boosted(p, shattered ? w.damage * w.shatter! : w.damage);
              applyDamage(world, ctx, p.target, dealt, by, w.pierce ?? 0, { fromX: p.sx, fromZ: p.sz, x: p.ex, y: p.ey, z: p.ez, direct: !w.arc });
            }
            hit.add(p.target);
            // An arc leaps on to the next enemy, and the next (see tempest.ts).
            if (w.arcs) chainArcs(world, ctx, p.target, w, by, hit);
          }
        }
        // Vines leave a small patch of tangle where they land (see verdant.ts), on land.
        if (w.tangle && p.ey < ctx.field.surfaceAt(p.ex, p.ez) + 2 && !ctx.field.isWater(p.ex, p.ez)) ctx.tangle.add(p.ex, p.ez, TANGLE_RADIUS, w.tangle, p.faction);
        // Seed pods grow a thicket where they land (see verdant.ts).
        if (w.plants && p.faction >= 0 && !ctx.field.isWater(p.ex, p.ez)) plantGrove(world, ctx, p.faction, p.ex, p.ez, w.plants);
        // Splash hurts anything not on the shooter's team, including the civilian town. It reaches
        // as far up and down as it does sideways, so a shell bursting on the ground doesn't touch
        // aircraft overhead, and flak bursting round an aircraft doesn't touch the ground below.
        if (w.splash > 0) {
          ctx.grid.forEachNear(p.ex, p.ez, w.splash + 3, (other, d2) => {
            if (hit.has(other) || !world.has(other, Targetable)) return;
            if (ctx.sides.allied(world.req(other, Faction).id, p.faction)) return;
            const ot = world.req(other, Transform);
            const top = ot.y + entityHeight(world, other);
            const dy = p.ey < ot.y ? ot.y - p.ey : p.ey > top ? p.ey - top : 0;
            const edge = D.hypot(Math.max(0, Math.sqrt(d2) - world.req(other, Collider).radius), dy);
            if (edge > w.splash) return;
            // Soldiers down in a trench take half a burst outside it (one that lands in the trench gets them all).
            // Likewise soldiers crouched in ancient ruins (see world/traits.ts), against a burst outside them.
            const cover = (inTrench(world, ctx, other) && ctx.field.groundAt(p.ex, p.ez).id !== 'trench') || inRuins(world, ctx, other, p.ex, p.ez) ? TRENCH_SPLASH : 1;
            applyDamage(world, ctx, other, boosted(p, w.damage) * (1 - 0.6 * (edge / w.splash)) * cover, by, 0, { fromX: p.sx, fromZ: p.sz, x: p.ex, y: p.ey, z: p.ez, direct: false });
          });
        }
        // Sound shoves vehicles and flattens infantry where it lands (see howl.ts).
        if (w.shoves || w.intimidates || w.rattles) sonicHit(world, ctx, w, by, p.sx, p.sz, p.ex, p.ez, hit);
        // Cryo shots lay frost where they land (see frost.ts), on land or water; not in the air.
        if (w.frost && p.ey < ctx.field.surfaceAt(p.ex, p.ez) + 2) ctx.frost.add(p.ex, p.ez, Math.max(1.6, w.splash), w.frost, p.faction);
        // Water soaks the ground where it lands (see tempest.ts).
        if (w.soaks && p.ey < ctx.field.surfaceAt(p.ex, p.ez) + 2) ctx.wet.add(p.ex, p.ez, Math.max(1.6, w.splash), w.soaks, p.faction);
        // Smoke shells lay a cloud where they land (see smoke.ts).
        if (w.smoke) ctx.smoke.add(p.ex, p.ez, Math.max(2, w.splash), w.smoke, p.faction);
        // Flame keeps burning where it lands (see fire.ts); not in the air, or on the water.
        if (p.kind === 'flame' && p.ey < ctx.field.surfaceAt(p.ex, p.ez) + 2 && !ctx.field.isWater(p.ex, p.ez)) {
          ctx.fire.add(p.ex, p.ez, w.splash, heatPerShot(w), p.faction, p.source);
        }
        // A burst or flame on an oil pool sets it alight (see traits.ts).
        if ((w.splash > 0 || p.kind === 'flame') && ctx.traits.pools.length > 0 && p.ey < ctx.field.surfaceAt(p.ex, p.ez) + 2) ctx.traits.strike(p.ex, p.ez, w.splash * 0.5);
        // An engineers' bridge it lands on, or bursts by, takes the hit too (see commander/engineers.ts).
        ctx.commander.engineers.blast(world, ctx, p.ex, p.ey, p.ez, w.damage, w.splash, by, p.kind === 'flame');
        // So does one of the map's bridges, if they can fall (see bridges.ts).
        if (ctx.bridges.on) ctx.bridges.blast(world, ctx, p.ex, p.ey, p.ez, w.damage, w.splash, by);
        // Railhead's track (see railhead.ts).
        if (ctx.tracks.count > 0) ctx.tracks.blast(world, ctx, p.ex, p.ez, w.damage, w.splash, p.faction);
        // And the ice on a frozen lake (see ice.ts).
        if (ctx.ice && p.ey < ctx.field.seaLevel + 2) ctx.ice.blast(ctx, p.ex, p.ez, w.damage, w.splash);
        // Trees in a dense forest take the hit too, whether the shot ran into one or burst among them, except from a side
        // at home in the woods, whose shots slip between them (see DoctrineDef.woodland).
        if (!woodland(ctx, p.faction)) ctx.field.woods.damage(p.ex, p.ez, p.ey, Math.max(w.splash, 0.6), w.damage, { x: p.sx, z: p.sz });
        ctx.events.emit('impact', { x: p.ex, y: p.ey, z: p.ez, kind: p.kind, splash: w.splash });
        world.destroy(e);
      }
    },
  };
}
