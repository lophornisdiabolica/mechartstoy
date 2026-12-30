import { Entity, System, World } from '../core/ecs';
import { Decks, Faction, Health, Transform, Unit } from './components';
import { partStanding } from './parts';
import { SimContext } from './context';
import { canBuild, capCost, countByCategory } from './caps';
import { newSquad, spawnUnit } from './spawn';
import { recordSquad } from './territory';
import { spawnSpot } from './systems/production';
import { DecksDef, UnitDef, UnitId } from './units';
import * as D from '../core/dmath';

/*
 * The Ironclad Sovereign's factory decks (UnitDef.decks): a super that is a
 * rolling factory. Each deck along its hull stamps out one unit every so
 * often while it stands, dropping it out of the doors on its side, so the
 * Ironclad's army grows wherever the Sovereign is. What a deck stamps comes
 * from its dies: tank hulls against armour, flak against aircraft, rocket
 * racks against infantry. Every DECIDE seconds the decks look at the enemy
 * round the Sovereign and share the dies out to match (the most needed die
 * on the first deck, and so on, so a mixed enemy gets a mixed answer). A deck
 * that changes dies stops for `retool` seconds while its crane swaps them:
 * the lights over its doors go out, then come up in the new die's colour
 * (see render/models/ironclad.ts). That's the tell.
 *
 * Each deck is a breakable part of the Sovereign (UnitDef.parts, deck i =
 * part i; see parts.ts): a placed hit takes its damage off the hull as
 * usual, and what got through the armour also comes off the standing deck
 * nearest the shooter, so fire from one end knocks out the deck at that end
 * first. A knocked-out deck burns and builds nothing for the rest of the
 * Sovereign's life; the hull fights on until its own health is gone.
 *
 * Stamped units count against the vehicle cap like any other: a deck with
 * no room waits with its doors shut.
 */

/** Seconds between the decks' looks at the enemy to choose dies. */
const DECIDE = 10;
/** How far round the Sovereign the decks look at the enemy. */
const LOOK = 45;
/** Seconds between the deck system's passes. */
const TICK = 0.5;
/** A deck with no room under the cap tries again this soon. */
const WAIT = 2;
/** Infantry count for this much of their cap share when choosing dies: a squad is cheap next to a tank. */
const FOOT_WEIGHT = 0.6;

type Need = keyof DecksDef['dies'];
const NEEDS: Need[] = ['armour', 'air', 'foot'];

/** A fresh set of decks for a new Sovereign: all standing, the first die for armour, the first units a full `every` off. */
export function makeDecks(def: DecksDef, now: number): Decks {
  const n = def.count;
  const d: Decks = { die: new Array(n).fill(def.dies.armour), ready: new Array(n).fill(now + def.every), retooling: new Array(n).fill(false), look: '' };
  d.look = deckLook(d, def, () => true);
  return d;
}

/** One letter a deck: x knocked out, ~ retooling, else what it stamps (t tank hulls, f flak, r rocket racks). */
export function deckLook(d: Decks, def: DecksDef, standing: (i: number) => boolean): string {
  let out = '';
  for (let i = 0; i < d.die.length; i++) {
    out += !standing(i) ? 'x' : d.retooling[i] ? '~' : d.die[i] === def.dies.air ? 'f' : d.die[i] === def.dies.foot ? 'r' : 't';
  }
  return out;
}

/** Where deck `i`'s doors are on side `side` (+1 the model's left, -1 its right). */
export function deckDoor(t: { x: number; z: number; heading: number }, def: DecksDef, i: number, side: number): { x: number; z: number } {
  const at = def.at[i] ?? 0;
  const s = side * def.doors;
  return { x: t.x + D.cos(t.heading) * at - D.sin(t.heading) * s, z: t.z - D.sin(t.heading) * at - D.cos(t.heading) * s };
}

/** How much of each kind of answer the enemy round (x, z) calls for. */
function needs(world: World, ctx: SimContext, faction: number, x: number, z: number): Record<Need, number> {
  const out: Record<Need, number> = { armour: 0, air: 0, foot: 0 };
  ctx.grid.forEachNear(x, z, LOOK, (other) => {
    const u = world.get(other, Unit);
    const f = world.get(other, Faction);
    if (!u || !f || !ctx.sides.hostile(faction, f.id)) return;
    if ((world.get(other, Health)?.hp ?? 0) <= 0) return;
    const def = u.def;
    if (def.builds) return;
    const weight = Math.max(0.5, capCost(def)) * (def.category === 'super' ? 4 : 1);
    if (def.class === 'aircraft') out.air += weight;
    else if (def.class === 'infantry') out.foot += weight * FOOT_WEIGHT;
    else out.armour += weight;
  });
  return out;
}

/** Share the dies out over the standing decks, front to back: each takes the answer most needed for what's already chosen. */
export function chooseDies(need: Record<Need, number>, standing: number): Need[] {
  const taken: Record<Need, number> = { armour: 0, air: 0, foot: 0 };
  const out: Need[] = [];
  for (let k = 0; k < standing; k++) {
    let best: Need = 'armour';
    let bestScore = -1;
    for (const n of NEEDS) {
      const score = need[n] / (1 + taken[n]);
      if (score > bestScore) {
        best = n;
        bestScore = score;
      }
    }
    taken[best]++;
    out.push(best);
  }
  return out;
}

/** Stamp one unit out of deck `i`'s doors, if the cap has room. */
function stamp(world: World, ctx: SimContext, e: Entity, def: DecksDef, i: number, unit: UnitDef, counts: ReturnType<typeof countByCategory>, side: number): boolean {
  const faction = world.req(e, Faction).id;
  if (!canBuild(ctx, counts, faction, unit)) return false;
  const t = world.req(e, Transform);
  const door = deckDoor(t, def, i, side);
  const spot = spawnSpot(ctx, door.x - D.sin(t.heading) * side * (unit.radius + 0.4), door.z - D.cos(t.heading) * side * (unit.radius + 0.4), unit.radius, unit.move) ?? spawnSpot(ctx, door.x, door.z, unit.radius, unit.move);
  if (!spot) return false;
  const squad = newSquad(ctx);
  const made = spawnUnit(world, ctx, unit, faction, spot.x, spot.z, squad);
  world.req(made, Transform).heading = t.heading + (side > 0 ? Math.PI / 2 : -Math.PI / 2);
  recordSquad(ctx, squad, faction, [unit.id as UnitId]);
  counts[faction][unit.category] += capCost(unit);
  ctx.events.emit('stamped', { entity: e, unit: made, x: spot.x, y: t.y, z: spot.z });
  return true;
}

export function ironcladSystem(ctx: SimContext): System {
  let acc = 0;
  /** When each Sovereign last chose dies. */
  const decided = new Map<Entity, number>();
  /** Which side each Sovereign's next unit comes out of. */
  const sides = new Map<Entity, number>();
  return {
    name: 'ironclad',
    update(world, dt) {
      acc += dt;
      if (acc < TICK) return;
      acc = 0;
      let counts: ReturnType<typeof countByCategory> | null = null;
      for (const e of world.query(Decks, Unit, Transform, Faction)) {
        const decks = world.req(e, Decks);
        const def = world.req(e, Unit).def.decks!;
        if ((world.get(e, Health)?.hp ?? 0) <= 0) continue;
        const now = world.time;
        // Choose dies now and then, from what the enemy round it is made of.
        if (now >= (decided.get(e) ?? -Infinity) + DECIDE) {
          decided.set(e, now);
          const t = world.req(e, Transform);
          const need = needs(world, ctx, world.req(e, Faction).id, t.x, t.z);
          if (need.armour + need.air + need.foot > 0) {
            const standing = decks.die.map((_, i) => i).filter((i) => partStanding(world, e, i));
            const dies = chooseDies(need, standing.length);
            // Keep decks on the die they have where the mix allows it, so a deck only retools when it must.
            const wanted = dies.map((n) => def.dies[n]);
            const keep = standing.filter((i) => {
              const at = wanted.indexOf(decks.die[i]);
              if (at < 0) return false;
              wanted.splice(at, 1);
              return true;
            });
            for (const i of standing) {
              if (keep.includes(i)) continue;
              const die = wanted.shift();
              if (!die || die === decks.die[i]) continue;
              decks.die = decks.die.slice();
              decks.die[i] = die;
              decks.retooling = decks.retooling.slice();
              decks.retooling[i] = true;
              decks.ready = decks.ready.slice();
              decks.ready[i] = now + def.retool;
              ctx.events.emit('retooled', { entity: e, deck: i, unit: die });
            }
          }
        }
        for (let i = 0; i < decks.die.length; i++) {
          if (!partStanding(world, e, i) || now < decks.ready[i]) continue;
          if (decks.retooling[i]) {
            decks.retooling = decks.retooling.slice();
            decks.retooling[i] = false;
            decks.ready = decks.ready.slice();
            decks.ready[i] = now + def.every;
            continue;
          }
          counts ??= countByCategory(world, ctx.sides.count);
          const side = sides.get(e) ?? 1;
          const made = stamp(world, ctx, e, def, i, ctx.units[decks.die[i] as UnitId], counts, side) || stamp(world, ctx, e, def, i, ctx.units[decks.die[i] as UnitId], counts, -side);
          sides.set(e, -side);
          decks.ready = decks.ready.slice();
          decks.ready[i] = now + (made ? def.every : WAIT);
        }
        const look = deckLook(decks, def, (i) => partStanding(world, e, i));
        if (look !== decks.look) decks.look = look;
      }
      for (const e of decided.keys()) {
        if (!world.isAlive(e) || !world.has(e, Decks)) {
          decided.delete(e);
          sides.delete(e);
        }
      }
    },
  };
}
