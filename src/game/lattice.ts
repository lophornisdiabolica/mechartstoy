import { Entity, System, World } from '../core/ecs';
import * as D from '../core/dmath';
import { Faction, Health, Linked, Segment, Transform, Unit } from './components';
import { SimContext } from './context';
import { LinkDef, UnitDef } from './units';

/*
 * Lattice's threads (UnitDef.links, UnitDef.crown): units joined by threads
 * of light that share every hit evenly along the chain.
 *
 * Every LINK_TICK seconds each unit that can link, lowest entity first,
 * links to the nearest unit of its own side that can too and has a link to
 * spare, within the longer of the two reaches, as long as the two aren't
 * in one chain already (so chains are lines and webs, never loops) and the
 * joined chain would hold no more than MOST_IN_CHAIN units. A link snaps
 * once its two ends are more than SNAP times that reach apart (the
 * `linkSnapped` event; render/threads.ts draws the flash), or when one end
 * dies or changes side. It can form again when they close up.
 *
 * The rule: whatever gets through a linked unit's armour is split evenly
 * between every living unit in its chain (applyDamage in
 * systems/projectiles.ts asks chainOf), so a chain loses no health by it
 * but its units fall together, late, instead of one by one. A hit ripples
 * along the chain (Linked.rippled, which the threads flash with).
 *
 * The Keystone carries a crown (UnitDef.crown): every hit on its chain,
 * on any unit in it, adds what got through to the crown, and once it's full
 * its `crowned` weapon is free to fire, which empties it (the weapons
 * system holds that weapon till then; see crownFull and spendCrown).
 *
 * It works on any unit with links, whichever side builds it, and on a
 * Lattice side every vehicle and walker without links of its own takes
 * SIDE_LINKS, so units a Lattice side borrows link too. Soldiers, aircraft
 * and segments never link. With nothing that links on the field the system
 * does nothing, so other battles don't change.
 */

/** Seconds between link updates. */
export const LINK_TICK = 0.25;
/** A link snaps once its ends are this many times its reach apart. */
export const SNAP = 1.6;
/** Most units one chain holds (the Keystone and its six). */
export const MOST_IN_CHAIN = 7;
/** On a Lattice side, a vehicle or walker with no links of its own takes these. */
export const SIDE_LINKS: LinkDef = { count: 2, reach: 9 };

/** The links a unit of this kind has on side `faction`, or null if it never links. */
export function linksOf(ctx: SimContext, def: UnitDef, faction: number): LinkDef | null {
  if (def.links) return def.links;
  if (def.class === 'infantry' || def.class === 'aircraft') return null;
  return ctx.settings.factions[faction]?.doctrine === 'lattice' ? SIDE_LINKS : null;
}

function alive(world: World, e: Entity): boolean {
  return world.has(e, Unit) && (world.get(e, Health)?.hp ?? 0) > 0;
}

/** Every living unit in `e`'s chain, `e` first, or null if it has no links. */
export function chainOf(world: World, e: Entity): Entity[] | null {
  const own = world.get(e, Linked);
  if (!own || own.to.length === 0) return null;
  const seen = new Set<Entity>([e]);
  const chain = [e];
  for (let i = 0; i < chain.length; i++) {
    for (const o of world.get(chain[i], Linked)?.to ?? []) {
      if (seen.has(o) || !alive(world, o)) continue;
      seen.add(o);
      chain.push(o);
    }
  }
  return chain.length > 1 ? chain : null;
}

/**
 * A hit that got `through` a linked unit's armour, rippling along its chain:
 * marks the ripple and fills any crown in it. The caller splits the damage.
 */
export function ripple(world: World, chain: readonly Entity[], through: number): void {
  for (const m of chain) {
    const l = world.req(m, Linked);
    l.rippled = world.time;
    const fill = world.req(m, Unit).def.crown?.fill;
    if (fill) l.crown = Math.min(fill, l.crown + through);
  }
}

/** Whether `e`'s crown is full, so its crowned weapon may fire. */
export function crownFull(world: World, e: Entity): boolean {
  const fill = world.get(e, Unit)?.def.crown?.fill;
  return fill !== undefined && (world.get(e, Linked)?.crown ?? 0) >= fill;
}

/** Empties `e`'s crown, once its crowned weapon has fired. */
export function spendCrown(world: World, e: Entity): void {
  const l = world.get(e, Linked);
  if (l) l.crown = 0;
}

/** Makes and snaps the links (see the header). */
export function latticeSystem(ctx: SimContext): System {
  let acc = 0;
  return {
    name: 'lattice',
    update(world, dt) {
      acc += dt;
      if (acc < LINK_TICK) return;
      acc = 0;
      // Who can link now: living units, lowest entity first.
      const can = new Map<Entity, LinkDef>();
      for (const e of world.query(Unit, Transform, Faction)) {
        if (world.has(e, Segment) || !alive(world, e)) continue;
        const links = linksOf(ctx, world.req(e, Unit).def, world.req(e, Faction).id);
        if (links) can.set(e, links);
      }
      const held = [...world.query(Linked)];
      if (can.size === 0 && held.length === 0) return;
      const at = (e: Entity) => world.req(e, Transform);
      const reach = (a: Entity, b: Entity) => Math.max(can.get(a)!.reach, can.get(b)!.reach);
      // Snap what has stretched too far, died or changed side.
      for (const e of held) {
        const l = world.req(e, Linked);
        if (!can.has(e)) {
          if (l.to.length > 0) l.to = [];
          if (l.crown === 0 && !world.get(e, Unit)?.def.crown) world.remove(e, Linked);
          continue;
        }
        const f = world.req(e, Faction).id;
        const kept = l.to.filter((o) => {
          if (!can.has(o) || world.req(o, Faction).id !== f) return false;
          const a = at(e);
          const b = at(o);
          if (D.hypot(a.x - b.x, a.z - b.z) <= reach(e, o) * SNAP) return true;
          // Told once, from the lower end.
          if (e < o) ctx.events.emit('linkSnapped', { fx: a.x, fy: a.y + threadHeight(world, e), fz: a.z, x: b.x, y: b.y + threadHeight(world, o), z: b.z });
          return false;
        });
        if (kept.length !== l.to.length) l.to = kept;
      }
      // Drop the far end of any link the near end let go of (each link is listed at both ends).
      for (const e of held) {
        const l = world.get(e, Linked);
        if (!l) continue;
        const kept = l.to.filter((o) => world.get(o, Linked)?.to.includes(e));
        if (kept.length !== l.to.length) l.to = kept;
      }
      // Chains as they stand: which chain each unit is in, and how big it is.
      const root = new Map<Entity, Entity>();
      const find = (e: Entity): Entity => {
        let r = e;
        while (root.has(r) && root.get(r) !== r) r = root.get(r)!;
        root.set(e, r);
        return r;
      };
      const size = new Map<Entity, number>();
      const sorted = [...can.keys()].sort((a, b) => a - b);
      for (const e of sorted) {
        root.set(e, e);
        size.set(e, 1);
      }
      const join = (a: Entity, b: Entity) => {
        const ra = find(a);
        const rb = find(b);
        if (ra === rb) return;
        const [big, small] = ra < rb ? [ra, rb] : [rb, ra];
        root.set(small, big);
        size.set(big, size.get(big)! + size.get(small)!);
      };
      for (const e of sorted) for (const o of world.get(e, Linked)?.to ?? []) if (can.has(o)) join(e, o);
      const used = (e: Entity) => world.get(e, Linked)?.to.length ?? 0;
      // Make new links, nearest first.
      for (const e of sorted) {
        const mine = can.get(e)!;
        if (used(e) >= mine.count) continue;
        const f = world.req(e, Faction).id;
        const a = at(e);
        let best: Entity | null = null;
        let bestD = Infinity;
        ctx.grid.forEachNear(a.x, a.z, MOST_REACH, (o, d2) => {
          if (o === e || !can.has(o) || world.req(o, Faction).id !== f) return;
          if (used(o) >= can.get(o)!.count) return;
          const r = reach(e, o);
          if (d2 > r * r || d2 > bestD || (d2 === bestD && best !== null && o > best)) return;
          const re = find(e);
          const ro = find(o);
          if (re === ro || size.get(re)! + size.get(ro)! > MOST_IN_CHAIN) return;
          best = o;
          bestD = d2;
        });
        if (best === null) continue;
        const o: Entity = best;
        link(world, e, o);
        join(e, o);
      }
    },
  };
}

/** The longest reach any link has, for the neighbour search. */
const MOST_REACH = 16;

function link(world: World, a: Entity, b: Entity): void {
  for (const [x, y] of [[a, b], [b, a]] as const) {
    const l = world.get(x, Linked);
    if (l) l.to = [...l.to, y];
    else world.add(x, Linked, { to: [y], crown: 0, rippled: -1e9 });
  }
}

/** How high above a unit's feet its thread is tied (render/threads.ts draws them there too). */
export function threadHeight(world: World, e: Entity): number {
  const def = world.get(e, Unit)?.def;
  return def?.category === 'super' ? 4.4 : def?.class === 'mech' ? 2.6 : 1.5;
}
