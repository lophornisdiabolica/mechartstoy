import { Entity, System, World } from '../core/ecs';
import { Ai, Armed, Building, Construction, Faction, GroundFollow, Health, Mover, Pinned, Pylon, Riding, Targetable, Tethered, Tilt, Transform, Unit } from './components';
import { SimContext } from './context';
import { canBuild, countByCategory } from './caps';
import { newSquad, spawnBuilding, spawnUnit } from './spawn';
import { spawnSpot } from './systems/production';
import { applyDamage } from './systems/projectiles';
import { recordSquad } from './territory';
import { UnitDef, UnitId } from './units';
import { MOVE_RULES } from '../world/moveClasses';
import * as D from '../core/dmath';

/*
 * Tether: a web of cables on pylons, and the units that ride it.
 *
 * The web. Its nodes are the side's cable works (BuildingDef.cableWorks, the
 * root), the pylons its mast trucks raise (BuildingDef.pylon) and the
 * Skyhook, a super unit that walks with a mast on its back (UnitDef.pylon).
 * A pylon, once it's up, hangs cables to the LINKS nearest of its side's
 * nodes within SPAN that have room for another (MOST_LINKS); the Skyhook
 * keeps one cable, to the nearest standing pylon or works, let go once it
 * walks past SPAN * SLACK of it. A node that falls takes its cables with it.
 * The cables are the Pylon components' `links`; the page draws them
 * (render/cables.ts), sagging as `sag` says.
 *
 * Mast trucks (UnitDef.mast). The works keeps TRUCKS of them, a lost one
 * replaced after REPLACE seconds; they have no AI. Each picks a spot
 * (see site) REACH out from a node of the web toward the nearest enemy
 * base, fanned out to the sides if straight on is taken: at least SPACING
 * from every node and every other truck's spot, on open dry ground, with no
 * enemy within DANGER. It drives there, stands DEPLOY seconds raising its
 * mast, and becomes a pylon, which goes up over the pylon's buildTime. A
 * truck that can't get there in GIVE_UP seconds gives the spot up for good.
 * There's no limit on pylons: spacing and danger keep the web tidy and out
 * of the worst of the fighting.
 *
 * Riders (UnitDef.cable). Gondolas and cable cars come out of the works
 * and are hung on the web there (at the nearest node); they have no AI and
 * are moved along the cables here, hanging `hang` below them, so walls,
 * rivers, mines and tangle under a cable don't touch them, but they go
 * only where the cables go. They're ground targets like any vehicle, just
 * up in the air. Every TICK each rider picks a node to go to and the
 * shortest way there along the cables:
 * - A gun gondola goes to the node nearest the enemy (anything within LOOK
 *   of a node), spread out (CROWD a gondola already bound there), else
 *   the node nearest the enemy base. It stops to fight whatever its gun
 *   is on. Under RETREAT of its health it goes back to the works, mends
 *   there (HEAL) and goes out again at RETURN.
 * - A cable car takes a squad aboard at the works (UnitDef.drops, `every`
 *   seconds) and runs it out to the node nearest the enemy that has none
 *   within DROP_CLEAR, lets it down to the ground there (DROP_WAIT) and
 *   goes back for another. It lets none down while its side is at its cap.
 * A rider on a cable that's gone (a pylon at either end fell) drops with
 * it, hurt (FALL of its health): it can't move again, but fights on where
 * it lies, and a cable car's squad aboard jumps clear, hurt (BAIL). One
 * shot down is wrecked on the ground under it.
 *
 * Barrage balloons (UnitDef.balloon) have no AI: each is moored over the
 * pylon or works nearest the enemy that has fewest balloons already, and
 * an enemy aircraft that flies into its mooring cable (within SNAG of it)
 * takes `snag` damage, once every SNAG_EVERY seconds.
 *
 * Winches (UnitDef.winch): a vehicle held by the harpoon (WeaponDef.harpoon,
 * see corsair.ts) of a unit with a winch is reeled in toward it, over dry
 * open ground only, till it's `near` it: under the gondolas.
 */

/** Seconds between looks (goals, links, sites, balloons). */
const TICK = 0.5;
/** Longest cable, and how far past it the Skyhook walks before its cable lets go. */
export const SPAN = 24;
const SLACK = 1.3;
/** Cables a new pylon hangs, and the most a node takes. */
const LINKS = 2;
const MOST_LINKS = 4;
/** Nearest two nodes may stand, and how far out from the web a truck plants a pylon. */
const SPACING = 12;
const REACH = 20;
/** Enemies this near a spot keep trucks off it. */
const DANGER = 16;
/** Mast trucks a works keeps, seconds before a lost one is replaced, seconds a truck stands raising its mast, and seconds it's given to get to its spot. */
const TRUCKS = 2;
const REPLACE = 20;
const DEPLOY = 2;
const GIVE_UP = 45;
/** How far from a node riders look for the enemy, and how much another gondola bound for a node counts against it. */
const LOOK = 30;
const CROWD = 8;
/** Gondolas go home under this share of health, mend this share a second at the works, and go out again at RETURN. */
const RETREAT = 0.4;
const HEAL = 0.02;
const RETURN = 0.9;
/** A cable car lets its squad down where no enemy is this near, after standing this long. */
const DROP_CLEAR = 14;
const DROP_WAIT = 1.2;
/** Share of its health a rider loses coming down with its cable. */
const FALL = 0.5;
/** Share of health a squad jumping from a fallen car is left with. */
const BAIL = 0.5;
/** Reach of a balloon's mooring cable, and seconds between snags on one aircraft. */
const SNAG = 2.2;
const SNAG_EVERY = 1.5;
/** How far down a cable sags in the middle, per world unit of its length. */
const SAG = 0.05;

/** How far below the straight line between its ends a cable hangs, `u` of the way along a cable `len` long. */
export function sag(u: number, len: number): number {
  return SAG * len * 4 * u * (1 - u);
}

/** Whether `e` rides Tether's cables or is moored as a balloon (driven here, not by orders). */
export function onCable(world: World, e: Entity): boolean {
  const def = world.get(e, Unit)?.def;
  return !!def && (world.has(e, Riding) || def.mast === true || def.balloon !== undefined);
}

interface Truck {
  site: { x: number; z: number } | null;
  since: number;
  deployAt: number;
  lookAt: number;
}

export function tetherSystem(ctx: SimContext): System {
  /** Every node seen standing, and what its cables ran to, so a fallen one's cables can be taken down. */
  const known = new Map<Entity, Entity[]>();
  const trucks = new Map<Entity, Truck>();
  /** Per works, when it may put out its next mast truck. */
  const nextTruck = new Map<Entity, number>();
  /** Riders made where there's no web yet, hung on it once there is one near. */
  const waiting = new Set<Entity>();
  /** Spots trucks gave up on, per side. */
  const bad = new Map<number, { x: number; z: number }[]>();
  /** When each aircraft was last snagged. */
  const snagged = new Map<Entity, number>();
  /** The way to each goal: for each node, how far and which node next. Rebuilt every TICK. */
  let routes = new Map<Entity, Map<Entity, { d: number; next: Entity }>>();
  let acc = TICK;
  // Cable units answer to nobody: this system moves them.
  ctx.events.on('spawned', (ev) => {
    const d = ev.def;
    if (d.mast || d.balloon || d.cable) waiting.add(ev.entity);
  });
  ctx.events.on('unitDestroyed', (ev) => {
    waiting.delete(ev.entity);
    trucks.delete(ev.entity);
  });
  return {
    name: 'tether',
    update(world, dt) {
      acc += dt;
      if (acc >= TICK) {
        acc = 0;
        // Units that carry a mast get their node now (the spawned event has no world).
        for (const e of world.query(Unit)) {
          const def = world.req(e, Unit).def;
          if (def.pylon !== undefined && !world.has(e, Pylon)) world.add(e, Pylon, { top: def.pylon, links: [] });
        }
        board(world, waiting, trucks);
        web(world, ctx, known);
        routes = new Map();
        goals(world, ctx, routes);
        works(world, ctx, trucks, nextTruck);
        for (const [e, t] of [...trucks]) truck(world, ctx, e, t, trucks, bad);
        balloons(world, ctx, snagged);
      }
      for (const e of world.query(Riding, Transform)) ride(world, ctx, e, routes, dt);
      winches(world, ctx, dt);
    },
  };
}

/** Whether a node (or anything) is standing. */
function up(world: World, e: Entity): boolean {
  return world.isAlive(e) && (world.get(e, Health)?.hp ?? 0) > 0;
}

/** A side's standing nodes: built pylons and works, and walking masts. */
function nodesOf(world: World, faction: number): Entity[] {
  const out: Entity[] = [];
  for (const e of world.query(Pylon, Transform, Faction)) if (world.req(e, Faction).id === faction && up(world, e) && !world.has(e, Construction)) out.push(e);
  return out;
}

/** Where a node's cables hang from. */
function topOf(world: World, e: Entity): { x: number; y: number; z: number } {
  const t = world.req(e, Transform);
  return { x: t.x, y: t.y + world.req(e, Pylon).top, z: t.z };
}

function far(world: World, a: Entity, b: Entity): number {
  const ta = world.req(a, Transform);
  const tb = world.req(b, Transform);
  return D.hypot(ta.x - tb.x, ta.z - tb.z);
}

function link(world: World, a: Entity, b: Entity): void {
  const pa = world.req(a, Pylon);
  const pb = world.req(b, Pylon);
  if (!pa.links.includes(b)) pa.links.push(b);
  if (!pb.links.includes(a)) pb.links.push(a);
}

function unlink(world: World, a: Entity, b: Entity): void {
  const pa = world.get(a, Pylon);
  const pb = world.get(b, Pylon);
  if (pa) pa.links = pa.links.filter((x) => x !== b);
  if (pb) pb.links = pb.links.filter((x) => x !== a);
}

/** Put cable units where they belong: riders on the web, trucks and balloons under this system's hand. */
function board(world: World, waiting: Set<Entity>, trucks: Map<Entity, Truck>): void {
  for (const e of [...waiting]) {
    if (!up(world, e) || !world.has(e, Unit)) {
      waiting.delete(e);
      continue;
    }
    const def = world.req(e, Unit).def;
    const faction = world.req(e, Faction).id;
    if (def.mast) {
      world.remove(e, Ai);
      trucks.set(e, { site: null, since: world.time, deployAt: -1, lookAt: 0 });
      waiting.delete(e);
      continue;
    }
    if (def.balloon) {
      world.remove(e, Ai);
      waiting.delete(e);
      continue;
    }
    // A rider made away from any web (a duel, say) fights on as an ordinary hover vehicle.
    const t = world.req(e, Transform);
    let best: Entity | null = null;
    let near = 14;
    for (const n of nodesOf(world, faction)) {
      const nt = world.req(n, Transform);
      const d = D.hypot(nt.x - t.x, nt.z - t.z);
      if (d < near) {
        near = d;
        best = n;
      }
    }
    if (best === null) continue;
    waiting.delete(e);
    world.remove(e, Ai);
    world.remove(e, GroundFollow);
    world.remove(e, Tilt);
    const m = world.get(e, Mover);
    if (m) {
      m.targetX = null;
      m.targetZ = null;
    }
    world.add(e, Riding, { a: best, b: best, u: 0, goal: null, loaded: false, wait: 0, back: false });
    place(world, e);
  }
}

/** Keep the cables up to date: new nodes hang theirs, fallen ones take theirs down, the Skyhook keeps one. */
function web(world: World, ctx: SimContext, known: Map<Entity, Entity[]>): void {
  // A fallen node's cables come down at both ends (what's left of it may be gone already, so from what it had).
  for (const [e, had] of [...known]) {
    if (up(world, e)) continue;
    known.delete(e);
    for (const o of had) if (known.has(o)) unlink(world, o, e);
    const p = world.get(e, Pylon);
    if (p) p.links = [];
  }
  // Built pylons and works get their node when they're up.
  for (const e of world.query(Building, Transform, Faction)) {
    const def = world.req(e, Building).def;
    if (def.pylon === undefined || world.has(e, Pylon) || world.has(e, Construction) || !up(world, e)) continue;
    world.add(e, Pylon, { top: def.pylon, links: [] });
  }
  for (const e of world.query(Pylon, Transform, Faction)) {
    if (!up(world, e) || world.has(e, Construction)) continue;
    const faction = world.req(e, Faction).id;
    const p = world.req(e, Pylon);
    const walks = world.has(e, Unit);
    if (!known.has(e)) {
      known.set(e, p.links);
      if (!walks) {
        // A new pylon hangs cables to the nearest standing buildings of the web with room for another.
        const near = nodesOf(world, faction)
          .filter((o) => o !== e && !world.has(o, Unit) && world.req(o, Pylon).links.length < MOST_LINKS && far(world, e, o) <= SPAN)
          .sort((a, b) => far(world, e, a) - far(world, e, b) || a - b)
          .slice(0, LINKS);
        for (const o of near) link(world, e, o);
      }
    }
    if (!walks) continue;
    // The Skyhook: one cable, to the nearest pylon or works, let go once it walks out too far.
    const held = p.links.filter((o) => up(world, o) && far(world, e, o) <= SPAN * SLACK);
    for (const o of p.links) if (!held.includes(o)) unlink(world, e, o);
    if (held.length === 0) {
      let best: Entity | null = null;
      let d = SPAN;
      for (const o of nodesOf(world, faction)) {
        if (o === e || world.has(o, Unit)) continue;
        const od = far(world, e, o);
        if (od <= d) {
          d = od;
          best = o;
        }
      }
      if (best !== null) link(world, e, best);
    }
  }
  for (const e of known.keys()) {
    const p = world.get(e, Pylon);
    if (p) known.set(e, [...p.links]);
  }
  // Riders on a cable that's gone come down with it.
  for (const e of world.query(Riding, Transform, Unit)) {
    if (!up(world, e)) continue;
    const r = world.req(e, Riding);
    const cut = r.a === r.b ? !up(world, r.a) : !up(world, r.a) || !up(world, r.b) || !world.req(r.a, Pylon).links.includes(r.b);
    if (cut) fall(world, ctx, e);
  }
}

/** A rider whose cable is gone drops to the ground, wrecked; a cable car's squad aboard jumps clear, hurt. */
function fall(world: World, ctx: SimContext, e: Entity): void {
  const t = world.req(e, Transform);
  ctx.events.emit('cableFell', { x: t.x, y: t.y, z: t.z });
  drop(world, ctx, e);
  // It comes down hard: it's hurt, and it can't go anywhere now, but it fights on where it lies.
  const h = world.req(e, Health);
  h.hp -= h.max * FALL;
}

/** Take a rider off the cables onto the ground under it (fallen, or shot down): a loaded cable car's squad jumps clear, hurt. */
function drop(world: World, ctx: SimContext, e: Entity): void {
  const r = world.req(e, Riding);
  const t = world.req(e, Transform);
  const def = world.get(e, Unit)?.def;
  const faction = world.get(e, Faction)?.id ?? -1;
  if (def && def.cable?.kind === 'car' && r.loaded && def.drops && faction >= 0 && !ctx.sides.eliminated[faction]) letDown(world, ctx, e, def, faction, BAIL);
  world.remove(e, Riding);
  t.y = ctx.field.surfaceAt(t.x, t.z);
  world.add(e, GroundFollow, { offset: 0 });
}

/** A cable car's squad, let down (or jumping) to the ground under it, with `share` of its health. */
function letDown(world: World, ctx: SimContext, car: Entity, def: UnitDef, faction: number, share: number): boolean {
  const drops = def.drops;
  if (!drops) return false;
  const man = ctx.units[drops.unit as UnitId];
  if (!man) return false;
  const t = world.req(car, Transform);
  const squad = newSquad(ctx);
  const ids: UnitId[] = [];
  for (let k = 0; k < drops.count; k++) {
    const a = (k / drops.count) * Math.PI * 2;
    const spot = spawnSpot(ctx, t.x + D.cos(a) * 1.2, t.z + D.sin(a) * 1.2, man.radius, man.move);
    if (!spot) continue;
    const e = spawnUnit(world, ctx, man, faction, spot.x, spot.z, squad);
    const h = world.get(e, Health);
    if (h) h.hp = h.max * share;
    ids.push(man.id as UnitId);
  }
  if (ids.length === 0) return false;
  recordSquad(ctx, squad, faction, ids);
  return true;
}

/** The nearest enemy on the ground (a unit or a building) to a point, within `reach`, or Infinity. */
function enemyDistance(world: World, ctx: SimContext, faction: number, x: number, z: number, reach: number): number {
  let best = Infinity;
  ctx.grid.forEachNear(x, z, reach, (o, d2) => {
    if (d2 > reach * reach || d2 >= best * best || !world.has(o, Targetable)) return;
    const f = world.get(o, Faction);
    if (!f || f.id < 0 || !ctx.sides.hostile(faction, f.id) || (world.get(o, Health)?.hp ?? 0) <= 0) return;
    const m = world.get(o, Mover);
    if (m && MOVE_RULES[m.move].flies) return;
    best = Math.sqrt(d2);
  });
  return best;
}

/** The nearest enemy base site still in the battle to a point. */
function enemyBase(ctx: SimContext, faction: number, x: number, z: number): { x: number; z: number } | null {
  let best: { x: number; z: number } | null = null;
  let d = Infinity;
  for (const g of ctx.sides.enemiesOf(faction)) {
    if (ctx.sides.eliminated[g]) continue;
    const b = ctx.field.baseSites[g];
    if (!b) continue;
    const bd = D.hypot(b.x - x, b.z - z);
    if (bd < d) {
      d = bd;
      best = b;
    }
  }
  return best;
}

/** The side's works nearest a point (or, with none standing, its node nearest home). */
function homeNode(world: World, ctx: SimContext, faction: number, nodes: Entity[], from: Entity): Entity | null {
  const works = nodes.filter((n) => world.get(n, Building)?.def.cableWorks);
  const pool = works.length > 0 ? works : nodes;
  const home = ctx.field.baseSites[faction];
  let best: Entity | null = null;
  let d = Infinity;
  for (const n of pool) {
    const nt = world.req(n, Transform);
    const nd = works.length > 0 ? far(world, n, from) : home ? D.hypot(nt.x - home.x, nt.z - home.z) : 0;
    if (nd < d) {
      d = nd;
      best = n;
    }
  }
  return best;
}

/** Every rider picks where to go, and the way there along the cables is worked out. */
function goals(world: World, ctx: SimContext, routes: Map<Entity, Map<Entity, { d: number; next: Entity }>>): void {
  const byFaction = new Map<number, Entity[]>();
  for (const e of world.query(Riding, Faction, Unit)) {
    if (!up(world, e)) continue;
    const f = world.req(e, Faction).id;
    if (!byFaction.has(f)) byFaction.set(f, []);
    byFaction.get(f)!.push(e);
  }
  for (const [faction, riders] of byFaction) {
    const nodes = nodesOf(world, faction);
    if (nodes.length === 0) continue;
    // How near the enemy each node is, and how near the enemy base.
    const threat = new Map<Entity, number>();
    const front = new Map<Entity, number>();
    for (const n of nodes) {
      const t = world.req(n, Transform);
      threat.set(n, enemyDistance(world, ctx, faction, t.x, t.z, LOOK));
      const b = enemyBase(ctx, faction, t.x, t.z);
      front.set(n, b ? D.hypot(b.x - t.x, b.z - t.z) : 0);
    }
    const bound = new Map<Entity, number>();
    for (const e of riders) {
      const r = world.req(e, Riding);
      const def = world.req(e, Unit).def;
      const h = world.req(e, Health);
      const reachable = reach(world, r.a);
      let goal: Entity | null = null;
      if (def.cable?.kind === 'gun') {
        if (!r.back && h.hp < h.max * RETREAT) r.back = true;
        if (r.back) goal = homeNode(world, ctx, faction, nodes, e);
        else {
          let score = Infinity;
          for (const n of nodes) {
            if (!reachable.has(n)) continue;
            const d = threat.get(n)!;
            const s = (d < LOOK ? d - 1000 : front.get(n)!) + (bound.get(n) ?? 0) * CROWD;
            if (s < score) {
              score = s;
              goal = n;
            }
          }
        }
      } else {
        if (!r.loaded) goal = homeNode(world, ctx, faction, nodes, e);
        else {
          // Just short of the fighting: nearest the enemy with none right under it.
          let score = Infinity;
          for (const n of nodes) {
            if (!reachable.has(n)) continue;
            const d = threat.get(n)!;
            if (d < DROP_CLEAR) continue;
            const s = d < LOOK ? d - 1000 : front.get(n)!;
            if (s < score) {
              score = s;
              goal = n;
            }
          }
        }
      }
      if (goal !== null && !reachable.has(goal)) goal = null;
      r.goal = goal;
      if (goal === null) continue;
      bound.set(goal, (bound.get(goal) ?? 0) + 1);
      if (!routes.has(goal)) routes.set(goal, way(world, goal));
    }
  }
}

/** The nodes reachable along the cables from one. */
function reach(world: World, from: Entity): Set<Entity> {
  const seen = new Set<Entity>([from]);
  const open = [from];
  while (open.length > 0) {
    const n = open.pop()!;
    for (const o of world.get(n, Pylon)?.links ?? []) {
      if (seen.has(o) || !up(world, o)) continue;
      seen.add(o);
      open.push(o);
    }
  }
  return seen;
}

/** Shortest ways along the cables to `goal`: for each node, how far and the next node on the way. */
function way(world: World, goal: Entity): Map<Entity, { d: number; next: Entity }> {
  const out = new Map<Entity, { d: number; next: Entity }>([[goal, { d: 0, next: goal }]]);
  const open: Entity[] = [goal];
  while (open.length > 0) {
    // Few nodes: the nearest open one by a plain scan.
    let k = 0;
    for (let i = 1; i < open.length; i++) if (out.get(open[i])!.d < out.get(open[k])!.d || (out.get(open[i])!.d === out.get(open[k])!.d && open[i] < open[k])) k = i;
    const n = open.splice(k, 1)[0];
    const d = out.get(n)!.d;
    for (const o of world.get(n, Pylon)?.links ?? []) {
      if (!up(world, o)) continue;
      const od = d + far(world, n, o);
      const had = out.get(o);
      if (had && had.d <= od) continue;
      out.set(o, { d: od, next: n });
      if (!open.includes(o)) open.push(o);
    }
  }
  return out;
}

/** Move a rider along the cables toward its goal, and do what it's there for. */
function ride(world: World, ctx: SimContext, e: Entity, routes: Map<Entity, Map<Entity, { d: number; next: Entity }>>, dt: number): void {
  const r = world.req(e, Riding);
  // Shot down: its wreck lies on the ground under it.
  if ((world.get(e, Health)?.hp ?? 0) <= 0 || !world.has(e, Unit)) {
    drop(world, ctx, e);
    return;
  }
  if (!up(world, r.a) || !up(world, r.b)) return;
  const def = world.req(e, Unit).def;
  const faction = world.req(e, Faction).id;
  const speed = def.speed;
  const route = r.goal !== null ? routes.get(r.goal) : undefined;
  const armed = world.get(e, Armed);
  const fighting = def.cable?.kind === 'gun' && !r.back && armed?.target != null && world.isAlive(armed.target);
  if (route && !fighting) {
    if (r.a === r.b) {
      if (r.a !== r.goal) {
        const next = route.get(r.a)?.next;
        // The way was worked out at the last look: a node on it may have fallen since.
        if (next !== undefined && next !== r.a && up(world, next) && world.req(r.a, Pylon).links.includes(next)) {
          r.b = next;
          r.u = 0;
        }
      }
    } else {
      // On a cable: turn back if the goal is nearer by the end it came from.
      const len = Math.max(0.1, far(world, r.a, r.b));
      const viaA = (route.get(r.a)?.d ?? Infinity) + r.u * len;
      const viaB = (route.get(r.b)?.d ?? Infinity) + (1 - r.u) * len;
      if (viaA < viaB) {
        const a = r.a;
        r.a = r.b;
        r.b = a;
        r.u = 1 - r.u;
      }
    }
    if (r.a !== r.b) {
      const len = Math.max(0.1, far(world, r.a, r.b));
      r.u += (speed * dt) / len;
      if (r.u >= 1) {
        r.a = r.b;
        r.u = 0;
      }
    }
  }
  place(world, e);
  if (r.a !== r.b) {
    r.wait = 0;
    return;
  }
  const h = world.req(e, Health);
  const atWorks = world.get(r.a, Building)?.def.cableWorks === true;
  // A hurt gondola mends at the works; a cable car takes on a squad there.
  if (def.cable?.kind === 'gun' && r.back && atWorks) {
    h.hp = Math.min(h.max, h.hp + h.max * HEAL * dt);
    if (h.hp >= h.max * RETURN) r.back = false;
  }
  if (def.cable?.kind === 'car' && def.drops) {
    // `wait` is 0 till the car stands where it takes on or lets down a squad, then when it's done.
    if (!r.loaded && atWorks) {
      if (r.wait === 0) r.wait = world.time + def.drops.every;
      else if (world.time >= r.wait) {
        r.loaded = true;
        r.wait = 0;
      }
    } else if (r.loaded && r.a === r.goal && !atWorks) {
      if (r.wait === 0) r.wait = world.time + DROP_WAIT;
      else if (world.time >= r.wait) {
        const man = ctx.units[def.drops.unit as UnitId];
        if (man && canBuild(ctx, countByCategory(world, ctx.sides.count), faction, man) && letDown(world, ctx, e, def, faction, 1)) {
          r.loaded = false;
          r.wait = 0;
        }
      }
    } else r.wait = 0;
  }
}

/** Put a rider where its place on the cables is: between its two nodes, under the sagging cable, facing along it. */
function place(world: World, e: Entity): void {
  const r = world.req(e, Riding);
  const t = world.req(e, Transform);
  const hang = world.req(e, Unit).def.cable?.hang ?? 1.5;
  const a = topOf(world, r.a);
  const b = topOf(world, r.b);
  const len = D.hypot(b.x - a.x, b.z - a.z);
  t.x = a.x + (b.x - a.x) * r.u;
  t.z = a.z + (b.z - a.z) * r.u;
  t.y = a.y + (b.y - a.y) * r.u - sag(r.u, len) - hang;
  if (len > 0.1) t.heading = D.atan2(-(b.z - a.z), b.x - a.x);
}

/** Each works keeps its mast trucks. */
function works(world: World, ctx: SimContext, trucks: Map<Entity, Truck>, next: Map<Entity, number>): void {
  if (ctx.outcome) return;
  for (const e of world.query(Building, Transform, Faction)) {
    if (!world.req(e, Building).def.cableWorks || world.has(e, Construction) || !up(world, e)) continue;
    const faction = world.req(e, Faction).id;
    if (faction < 0 || ctx.sides.eliminated[faction]) continue;
    const mine = [...trucks.keys()].filter((t) => up(world, t) && world.req(t, Faction).id === faction).length;
    if (mine >= TRUCKS) continue;
    const at = next.get(e) ?? 0;
    if (world.time < at) continue;
    const def = ctx.units.mastTruck;
    const wt = world.req(e, Transform);
    const spot = spawnSpot(ctx, wt.x + 3.5, wt.z, def.radius, def.move) ?? spawnSpot(ctx, wt.x - 3.5, wt.z, def.radius, def.move);
    if (!spot) continue;
    const t = spawnUnit(world, ctx, def, faction, spot.x, spot.z, undefined, true);
    world.remove(t, Ai);
    trucks.set(t, { site: null, since: world.time, deployAt: -1, lookAt: 0 });
    next.set(e, world.time + (mine + 1 < TRUCKS ? 4 : REPLACE));
  }
}

/** A mast truck: find a spot past the web's end, drive there, and raise a pylon. */
function truck(world: World, ctx: SimContext, e: Entity, job: Truck, trucks: Map<Entity, Truck>, bad: Map<number, { x: number; z: number }[]>): void {
  if (!up(world, e)) {
    trucks.delete(e);
    return;
  }
  const faction = world.req(e, Faction).id;
  const m = world.req(e, Mover);
  const t = world.req(e, Transform);
  if (job.site && world.time - job.since > GIVE_UP && job.deployAt < 0) {
    if (!bad.has(faction)) bad.set(faction, []);
    bad.get(faction)!.push(job.site);
    job.site = null;
  }
  if (!job.site && world.time >= job.lookAt) {
    job.site = site(world, ctx, faction, e, trucks, bad.get(faction) ?? []);
    job.since = world.time;
    job.lookAt = world.time + 2;
  }
  if (!job.site) {
    // Nothing to plant: wait by the works.
    const nodes = nodesOf(world, faction);
    const home = homeNode(world, ctx, faction, nodes, e);
    if (home !== null) {
      const ht = world.req(home, Transform);
      m.targetX = ht.x + 4;
      m.targetZ = ht.z + 2;
    }
    return;
  }
  const d = D.hypot(t.x - job.site.x, t.z - job.site.z);
  if (d > 1.8 && job.deployAt < 0) {
    m.targetX = job.site.x;
    m.targetZ = job.site.z;
    return;
  }
  m.targetX = null;
  m.targetZ = null;
  if (job.deployAt < 0) job.deployAt = world.time + DEPLOY;
  if (world.time < job.deployAt) return;
  // Still room for it (another pylon may have gone up near while it drove)?
  if (nodesOf(world, faction).some((n) => D.hypot(world.req(n, Transform).x - t.x, world.req(n, Transform).z - t.z) < SPACING * 0.75)) {
    job.site = null;
    job.deployAt = -1;
    return;
  }
  const def = ctx.buildings.pylon;
  const spot = spawnSpot(ctx, t.x, t.z, def.radius + 0.3);
  if (!spot || D.hypot(spot.x - t.x, spot.z - t.z) > 2.5) {
    job.site = null;
    job.deployAt = -1;
    return;
  }
  trucks.delete(e);
  world.destroy(e);
  spawnBuilding(world, ctx, def, faction, spot.x, spot.z, t.heading, true);
  ctx.events.emit('camp', { x: spot.x, y: t.y, z: spot.z, up: true });
}

const FAN = [0, 0.5, -0.5, 1, -1];

/** Where a mast truck should plant its pylon: out from the web toward the nearest enemy base, at spacing, out of danger. */
function site(world: World, ctx: SimContext, faction: number, self: Entity, trucks: Map<Entity, Truck>, bad: { x: number; z: number }[]): { x: number; z: number } | null {
  const nodes = nodesOf(world, faction).filter((n) => !world.has(n, Unit));
  // Pylons going up count too.
  const standing: { x: number; z: number }[] = [];
  for (const b of world.query(Building, Transform, Faction)) {
    if (world.req(b, Faction).id !== faction || world.req(b, Building).def.pylon === undefined || !up(world, b)) continue;
    standing.push(world.req(b, Transform));
  }
  const claimed: { x: number; z: number }[] = [];
  for (const [o, j] of trucks) if (o !== self && j.site && up(world, o)) claimed.push(j.site);
  const def = ctx.buildings.pylon;
  let best: { x: number; z: number } | null = null;
  let score = Infinity;
  const ranked = nodes
    .map((n) => {
      const t = world.req(n, Transform);
      const b = enemyBase(ctx, faction, t.x, t.z);
      return { n, t, b, d: b ? D.hypot(b.x - t.x, b.z - t.z) : Infinity };
    })
    .filter((x) => x.b !== null)
    .sort((a, b) => a.d - b.d || a.n - b.n)
    .slice(0, 8);
  for (const { t, b, d } of ranked) {
    const base = D.atan2(b!.z - t.z, b!.x - t.x);
    for (const off of FAN) {
      const a = base + off;
      const x = t.x + D.cos(a) * REACH;
      const z = t.z + D.sin(a) * REACH;
      const to = D.hypot(b!.x - x, b!.z - z);
      if (to > d - 2) continue;
      if (!ctx.field.contains(x, z, 3) || ctx.field.isWater(x, z) || ctx.field.nearBridge(x, z, 3)) continue;
      if (standing.some((s) => D.hypot(s.x - x, s.z - z) < SPACING) || claimed.some((s) => D.hypot(s.x - x, s.z - z) < SPACING)) continue;
      if (bad.some((s) => D.hypot(s.x - x, s.z - z) < 4)) continue;
      // Not inside an enemy base, and not where the fighting is.
      if (enemyDistance(world, ctx, faction, x, z, DANGER) < DANGER) continue;
      const spot = spawnSpot(ctx, x, z, def.radius + 0.5);
      if (!spot || D.hypot(spot.x - x, spot.z - z) > 1.5) continue;
      const s = to + Math.abs(off) * 4;
      if (s < score) {
        score = s;
        best = spot;
      }
    }
  }
  return best;
}

/** Barrage balloons: moored over the web near the front, snagging enemy aircraft on their cables. */
function balloons(world: World, ctx: SimContext, snagged: Map<Entity, number>): void {
  const moored = new Map<Entity, number>();
  const list: Entity[] = [];
  for (const e of world.query(Unit, Transform, Faction)) {
    if (!world.req(e, Unit).def.balloon || !up(world, e) || world.has(e, Ai)) continue;
    list.push(e);
    const to = world.get(e, Tethered)?.to;
    if (to !== undefined && up(world, to)) moored.set(to, (moored.get(to) ?? 0) + 1);
  }
  for (const e of list) {
    const faction = world.req(e, Faction).id;
    const def = world.req(e, Unit).def;
    const t = world.req(e, Transform);
    const m = world.req(e, Mover);
    let to = world.get(e, Tethered)?.to ?? null;
    if (to !== null && !up(world, to)) {
      world.remove(e, Tethered);
      to = null;
    }
    if (to === null) {
      // The node nearest the enemy (else the enemy base) with fewest balloons already.
      let score = Infinity;
      for (const n of nodesOf(world, faction)) {
        if (world.has(n, Unit)) continue;
        const nt = world.req(n, Transform);
        const d = enemyDistance(world, ctx, faction, nt.x, nt.z, LOOK);
        const b = enemyBase(ctx, faction, nt.x, nt.z);
        const s = (d < LOOK ? -1000 + d : b ? D.hypot(b.x - nt.x, b.z - nt.z) : 0) + (moored.get(n) ?? 0) * 40;
        if (s < score) {
          score = s;
          to = n;
        }
      }
      if (to === null) continue;
      moored.set(to, (moored.get(to) ?? 0) + 1);
      world.add(e, Tethered, { to });
    }
    const nt = world.req(to, Transform);
    m.targetX = nt.x;
    m.targetZ = nt.z;
    if (D.hypot(nt.x - t.x, nt.z - t.z) > 4) continue;
    // Its mooring cable: an enemy aircraft that flies into it is torn at.
    ctx.grid.forEachNear(t.x, t.z, SNAG + 1.5, (o) => {
      const om = world.get(o, Mover);
      if (!om || !MOVE_RULES[om.move].flies || world.has(o, Tethered)) return;
      const f = world.get(o, Faction);
      if (!f || !ctx.sides.hostile(faction, f.id) || (world.get(o, Health)?.hp ?? 0) <= 0) return;
      const ot = world.req(o, Transform);
      const reach = SNAG + (world.get(o, Unit)?.def.radius ?? 0);
      if (D.hypot(ot.x - t.x, ot.z - t.z) > reach || ot.y > t.y) return;
      if (world.time < (snagged.get(o) ?? -Infinity) + SNAG_EVERY) return;
      snagged.set(o, world.time);
      applyDamage(world, ctx, o, def.balloon!.snag, { source: def.id, faction, weapon: 'Mooring cable' });
    });
  }
  for (const [o, at] of snagged) if (!world.isAlive(o) || world.time - at > 10) snagged.delete(o);
}

/** Winches reel in what their harpoons hold, over dry open ground, till it's near. */
function winches(world: World, ctx: SimContext, dt: number): void {
  for (const e of world.query(Pinned, Transform, Unit)) {
    const by = world.req(e, Pinned).by;
    if (by === null || !up(world, by)) continue;
    const winch = world.get(by, Unit)?.def.winch;
    if (!winch) continue;
    const t = world.req(e, Transform);
    const bt = world.req(by, Transform);
    const d = D.hypot(bt.x - t.x, bt.z - t.z);
    if (d <= winch.near) continue;
    const s = Math.min(d - winch.near, winch.speed * dt);
    const x = t.x + ((bt.x - t.x) / d) * s;
    const z = t.z + ((bt.z - t.z) / d) * s;
    const move = world.get(e, Mover)?.move ?? 'tracked';
    if (ctx.field.isWater(x, z) || !ctx.navs.for(move).terrainAllowsAt(x, z) || ctx.nav.builtAt(x, z)) continue;
    t.x = x;
    t.z = z;
  }
}
