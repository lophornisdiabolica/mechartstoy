import { Entity, World } from '../core/ecs';
import { Armed, Building, Faction, Health, Targetable, Transform, Unit } from './components';
import { SimContext } from './context';
import { enrage } from './moods';
import { canHit, distanceToTarget } from './systems/targeting';
import * as D from '../core/dmath';
import { organic } from './units';

/*
 * Serum: beasts, and the trucks that dose them. A weapon with
 * `WeaponDef.heals` (the dart truck's launcher) aims at its own side: the
 * living ally in range with the most health missing (a beast or a soldier;
 * never a vehicle, mech or aircraft: see `organic` in units.ts). Its dart mends that much health where it
 * lands and, with `enrages`, sends the ally into a rage for a few seconds
 * (see moods.ts): faster, quicker to strike, drawn swollen and red. Then a
 * cooldown before it can be enraged again; darts still mend it meanwhile.
 * The dart truck keeps to its beasts as a support unit (systems/ai.ts), and
 * its long cannon on a mount of its own shoots at the enemy.
 */

/** Allies missing less than this much health aren't worth a dart. */
const WORTH_A_DART = 8;

/** The ally a healing weapon should dart: in range, hurt the most (and not a building). */
export function patient(world: World, ctx: SimContext, e: Entity, armed: Armed): Entity | null {
  const t = world.req(e, Transform);
  const faction = world.req(e, Faction).id;
  let best: Entity | null = null;
  let most = WORTH_A_DART;
  ctx.grid.forEachNear(t.x, t.z, armed.weapon.range + 2, (other) => {
    if (other === e || !world.has(other, Unit) || world.has(other, Building) || !world.has(other, Targetable)) return;
    // Darts dose flesh and blood; a deckhand's torch patches machines on the ground (see ironclad.ts).
    const def = world.req(other, Unit).def;
    if (armed.weapon.patches ? organic(def) || def.class === 'aircraft' : !organic(def)) return;
    if (!ctx.sides.allied(faction, world.req(other, Faction).id) || !canHit(world, armed, other)) return;
    const h = world.get(other, Health);
    if (!h || h.hp <= 0) return;
    const missing = h.max - h.hp;
    if (missing < most || (missing === most && best !== null && other > best)) return;
    if (distanceToTarget(world, e, other) > armed.weapon.range) return;
    best = other;
    most = missing;
  });
  return best;
}

/** A dart lands on an ally: mend it, and enrage it if the weapon does. */
export function dose(world: World, ctx: SimContext, target: Entity, heals: number, enrages: number | undefined): void {
  const h = world.get(target, Health);
  if (!h || h.hp <= 0) return;
  h.hp = Math.min(h.max, h.hp + heals);
  if (enrages) enrage(world, target, enrages);
  const t = world.req(target, Transform);
  ctx.events.emit('dosed', { entity: target, x: t.x, y: t.y, z: t.z });
}

/** Whether a projectile landing at (x, z) is on the ally it was fired at (darts don't miss by much: a beast in a rush still counts). */
export function onPatient(world: World, target: Entity, x: number, z: number, slack: number): boolean {
  const t = world.req(target, Transform);
  return D.hypot(t.x - x, t.z - z) <= slack;
}
