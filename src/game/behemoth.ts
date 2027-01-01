import { Entity, World } from '../core/ecs';
import { Armed, Faction, Health, Transform, Unit } from './components';
import { SimContext } from './context';
import { doctrineOf } from './doctrines';
import * as D from '../core/dmath';

/*
 * Behemoth's line of battle (DoctrineDef.lineOfBattle). A broadside unit
 * (UnitDef.broadside: land cruisers, the Flagship) fighting on its own
 * drives round its target until it lies side on and stops there (see
 * broadside in systems/ai.ts). With a line of battle, broadside units of
 * one side fighting near each other form one line instead: one of them is
 * the guide (the Flagship if it's there, else the oldest), and the rest
 * take stations ahead of and astern of it along its heading, alternately,
 * nose to tail, all on its heading. The guide wheels side on as usual and
 * the line wheels with it, so a watcher sees a column of cruisers swing
 * round together and open fire down its whole length, each turret picking
 * its own target.
 *
 * A member keeps its station even where that's a little further from its
 * target than it would close to on its own, as long as the target is in
 * reach from there. A unit whose station would leave its target out of
 * reach, or that can't drive there, fights on its own as before; so does
 * everything past the line's last station. It reads only what's on the
 * battle (positions, targets), so it works on any broadside unit the side
 * fields.
 */

/** How near a broadside friend has to be for a unit to join its line. */
const JOIN = 18;
/** How far from the guide the line's members may be. */
const SPAN = 30;
/** Most units in one line, guide included. */
const MOST = 7;
/** Gap between one hull's stern and the next one's bow. */
const GAP = 1.2;
/** A hull's half-length, from its radius (cruisers and the Flagship are about 2.6 radii long). */
const HALF = 1.3;

interface Member {
  e: Entity;
  x: number;
  z: number;
  heading: number;
  radius: number;
  super: boolean;
}

/** Each side's broadside units in a fight this tick, worked out once a tick (members in entity order). */
const cache = new WeakMap<World, { time: number; sides: Map<number, Member[]> }>();

function fighting(world: World, time: number): Map<number, Member[]> {
  const c = cache.get(world);
  if (c && c.time === time) return c.sides;
  const sides = new Map<number, Member[]>();
  for (const e of world.query(Unit, Transform, Faction, Armed)) {
    const def = world.req(e, Unit).def;
    if (!def.broadside || def.chain) continue;
    if ((world.get(e, Health)?.hp ?? 0) <= 0) continue;
    const target = world.req(e, Armed).target;
    if (target === null || !world.isAlive(target)) continue;
    const f = world.req(e, Faction).id;
    const t = world.req(e, Transform);
    let list = sides.get(f);
    if (!list) sides.set(f, (list = []));
    list.push({ e, x: t.x, z: t.z, heading: t.heading, radius: def.radius, super: def.category === 'super' });
  }
  for (const list of sides.values()) list.sort((a, b) => a.e - b.e);
  cache.set(world, { time, sides });
  return sides;
}

/** The broadside guide for `e` in its side's line of battle: the super among those near it, else the oldest. */
function guideFor(all: Member[], me: Member): Member | null {
  let guide: Member | null = null;
  for (const m of all) {
    if (D.hypot(m.x - me.x, m.z - me.z) > JOIN) continue;
    if (!guide || (m.super && !guide.super)) guide = m;
  }
  return guide;
}

/**
 * Whether `e` is the guide of a line of battle with others in it. A guide
 * fights closer than a lone broadside unit would, so the stations further
 * along its line still have their targets in reach.
 */
export function leadsLine(world: World, ctx: SimContext, e: Entity): boolean {
  const faction = world.get(e, Faction)?.id ?? -1;
  if (faction < 0 || !doctrineOf(ctx, faction).lineOfBattle) return false;
  const all = fighting(world, world.time).get(faction);
  const me = all?.find((m) => m.e === e);
  if (!all || !me || guideFor(all, me) !== me) return false;
  return all.some((m) => m !== me && D.hypot(m.x - me.x, m.z - me.z) <= JOIN);
}

/**
 * Where `e` keeps station in its side's line of battle, and the heading it
 * holds there, or null when it fights on its own: its side has no line of
 * battle, it's the guide, there's no guide near, or its station is no good
 * (its target out of `reach` from there, or `fits` says it can't drive
 * there).
 */
export function lineStation(
  world: World,
  ctx: SimContext,
  e: Entity,
  target: { x: number; z: number },
  reach: number,
  fits: (x: number, z: number) => boolean,
): { x: number; z: number; heading: number } | null {
  const faction = world.get(e, Faction)?.id ?? -1;
  if (faction < 0 || !doctrineOf(ctx, faction).lineOfBattle) return null;
  const list = fighting(world, world.time);
  const all = list.get(faction);
  if (!all || all.length < 2) return null;
  const me = all.find((m) => m.e === e);
  if (!me) return null;
  const guide = guideFor(all, me);
  if (!guide || guide.e === e) return null;
  // The line: the guide's near friends, in entity order, ahead then astern by turns.
  const g = guide;
  const line = all.filter((m) => m !== g && D.hypot(m.x - g.x, m.z - g.z) <= SPAN).slice(0, MOST - 1);
  const rank = line.indexOf(me);
  if (rank < 0) return null;
  const fx = D.cos(g.heading);
  const fz = -D.sin(g.heading);
  // Walk out from the guide along its heading, ahead and astern, hull by hull, to this unit's place.
  let ahead = g.radius * HALF + GAP;
  let astern = g.radius * HALF + GAP;
  let along = 0;
  for (let k = 0; k <= rank; k++) {
    const half = line[k].radius * HALF;
    if (k % 2 === 0) {
      along = ahead + half;
      ahead += half * 2 + GAP;
    } else {
      along = -(astern + half);
      astern += half * 2 + GAP;
    }
  }
  const x = g.x + fx * along;
  const z = g.z + fz * along;
  if (D.hypot(target.x - x, target.z - z) > reach || !fits(x, z)) return null;
  return { x, z, heading: g.heading };
}
