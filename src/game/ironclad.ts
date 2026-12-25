import { Entity, System, World } from '../core/ecs';
import { Decks, Faction, Health, Hit, Transform, Unit } from './components';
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
 * Each deck has health of its own on top of the hull's (decks.hp). A hit on
 * the Sovereign takes its damage off the hull as usual and also off the
 * deck nearest where it came from (Hit.fromX, fromZ: shells hit the side facing the gun), so
 * fire from one flank knocks out the deck on that flank first. A knocked-out
 * deck burns and builds nothing for the rest of the Sovereign's life; the
 * hull fights on until its own health is gone.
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
  const d: Decks = { hp: new Array(n).fill(def.hp), die: new Array(n).fill(def.dies.armour), ready: new Array(n).fill(now + def.every), retooling: new Array(n).fill(false), look: '' };
  d.look = deckLook(d, def);
  return d;
}

/** One letter a deck: x knocked out, ~ retooling, else what it stamps (t tank hulls, f flak, r rocket racks). */
export function deckLook(d: Decks, def: DecksDef): string {
  let out = '';
  for (let i = 0; i < d.hp.length; i++) {
    out += d.hp[i] <= 0 ? 'x' : d.retooling[i] ? '~' : d.die[i] === def.dies.air ? 'f' : d.die[i] === def.dies.foot ? 'r' : 't';
  }
  return out;
}

/** Where deck `i`'s doors are on side `side` (+1 the model's left, -1 its right). */
export function deckDoor(t: { x: number; z: number; heading: number }, def: DecksDef, i: number, side: number): { x: number; z: number } {
  const at = def.at[i] ?? 0;
  const s = side * def.doors;
  return { x: t.x + D.cos(t.heading) * at - D.sin(t.heading) * s, z: t.z - D.sin(t.heading) * at - D.cos(t.heading) * s };
}

/**
 * A hit on a unit with decks (see applyDamage): `through` (what got past the
 * armour) also comes off the standing deck nearest where it came from. Hits with no
 * origin to place (fire on the ground) only hurt the hull.
 */
export function deckHit(world: World, ctx: SimContext, e: Entity, through: number, by: Hit | null): void {
  const decks = world.get(e, Decks);
  const def = world.get(e, Unit)?.def.decks;
  if (!decks || !def || by?.fromX === undefined || by.fromZ === undefined) return;
  const from = { x: by.fromX, z: by.fromZ };
  const t = world.req(e, Transform);
  let best = -1;
  let bestD2 = Infinity;
  for (let i = 0; i < decks.hp.length; i++) {
    if (decks.hp[i] <= 0) continue;
    const p = deckDoor(t, def, i, 0);
    const d2 = D.sq(p.x - from.x) + D.sq(p.z - from.z);
    if (d2 < bestD2) {
      best = i;
      bestD2 = d2;
    }
  }
  if (best < 0) return;
  const hp = decks.hp.slice();
  hp[best] = Math.max(0, hp[best] - through);
  decks.hp = hp;
  if (hp[best] > 0) return;
  decks.look = deckLook(decks, def);
  const p = deckDoor(t, def, best, 0);
  ctx.events.emit('deckLost', { entity: e, x: p.x, y: t.y + 2, z: p.z });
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
            const standing = decks.hp.map((h, i) => (h > 0 ? i : -1)).filter((i) => i >= 0);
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
        for (let i = 0; i < decks.hp.length; i++) {
          if (decks.hp[i] <= 0 || now < decks.ready[i]) continue;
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
        const look = deckLook(decks, def);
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
