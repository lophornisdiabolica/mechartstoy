import { cowed, raged, RAGED_SPEED } from '../moods';
import { woodland } from '../doctrines';
import { Entity, System, World } from '../../core/ecs';
import { Battlefield } from '../../world/battlefield';
import { MOVE_RULES, MoveClass, MoveRules, STEEP_SLOPE } from '../../world/moveClasses';
import { BuildingDef } from '../buildings';
import { Ai, Building, Collider, Faction, GroundFollow, Health, Mover, NavState, Transform, Unit , Pinned, Salvager, Segment, Moods, Riding } from '../components';
import { PIN_PACE } from '../corsair';
import { setsOff } from '../minefield';
import { NavGrid } from '../../world/navGrid';
import { CellArea } from '../../world/ground';
import { SimContext } from '../context';
import * as D from '../../core/dmath';
import { engaged, fightsHandToHand, lastFired } from '../arsenal';

export function wrapAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/** Rotate `from` toward `to` by at most `maxStep` radians. */
export function turnToward(from: number, to: number, maxStep: number): number {
  const diff = wrapAngle(to - from);
  return wrapAngle(from + Math.max(-maxStep, Math.min(maxStep, diff)));
}

/** Route plans allowed per tick, so a crowd re-planning at once can't spike a frame. */
const PLANS_PER_TICK = 10;
/** Minimum seconds between re-plans for one unit chasing a moving goal. */
const REPLAN_INTERVAL = 1;
/** How far the goal can drift before the route is re-planned. */
const GOAL_DRIFT = 2.5;
/** Waypoint counts as reached within this distance. */
const WAYPOINT_RADIUS = 1.2;
/** Seconds between progress checks, and checks without progress before sidestepping. */
const STUCK_CHECK = 0.75;
const STUCK_LIMIT = 2;
/** Seconds between re-checking whether the goal is in a clear straight line. */
const DIRECT_CHECK = 0.4;
/** Route cost of plain open ground: a straight line to the goal over anything costlier gets a planned route instead. */
const PLAIN_GROUND = 1;
/** Heading error (radians) above which a unit counts as turning rather than stuck. */
const TURNING = 0.6;

/** Seconds a planned route stays on offer to units setting off nearby for the same place. */
const SHARE_TIME = 2;
/** Most routes on offer per grid (older ones are dropped). */
const SHARE_MOST = 256;

interface SharedRoute {
  path: { x: number; z: number }[];
  at: number;
  version: number;
  area: CellArea;
}

/** Routes on offer, per grid, by where they start and end (see shareKey). */
const shared = new WeakMap<NavGrid, Map<string, SharedRoute>>();

/**
 * Squads and task forces set off together for the same place, so one route
 * serves them all: the start and goal, each to within two cells (3 world
 * units), and the unit's size (to half a unit).
 */
function shareKey(grid: NavGrid, from: { x: number; z: number }, to: { x: number; z: number }, radius: number): string {
  const [si, sj] = grid.cellOf(from.x, from.z);
  const [gi, gj] = grid.cellOf(to.x, to.z);
  return `${si >> 1},${sj >> 1},${gi >> 1},${gj >> 1},${Math.ceil(radius * 2)}`;
}

/** A route another unit planned lately from about here to about there, ending at this unit's own goal; null if none still holds. */
function sharedRoute(grid: NavGrid, time: number, from: { x: number; z: number }, to: { x: number; z: number }, radius: number): { x: number; z: number }[] | null {
  const r = shared.get(grid)?.get(shareKey(grid, from, to, radius));
  if (!r || time - r.at > SHARE_TIME || r.path.length === 0 || grid.obstacles.changedSince(r.version, r.area)) return null;
  const path = r.path.slice();
  path[path.length - 1] = { x: to.x, z: to.z };
  return path;
}

/** Offer a freshly planned route to units setting off nearby for the same place. */
function shareRoute(grid: NavGrid, time: number, from: { x: number; z: number }, to: { x: number; z: number }, radius: number, path: { x: number; z: number }[]): void {
  let routes = shared.get(grid);
  if (!routes) shared.set(grid, (routes = new Map()));
  if (routes.size >= SHARE_MOST) routes.clear();
  const nav = { path, pathI0: 0, pathJ0: 0, pathI1: 0, pathJ1: 0 } as NavState;
  pathArea(grid, nav, from, radius);
  routes.set(shareKey(grid, from, to, radius), { path, at: time, version: grid.version, area: { i0: nav.pathI0, j0: nav.pathJ0, i1: nav.pathI1, j1: nav.pathJ1 } });
}

/** Remember the cells a fresh path runs through, with room for the unit, so only changes there spoil it. */
function pathArea(grid: NavGrid, nav: NavState, from: { x: number; z: number }, radius: number): void {
  let minX = from.x;
  let maxX = from.x;
  let minZ = from.z;
  let maxZ = from.z;
  for (const p of nav.path ?? []) {
    minX = Math.min(minX, p.x);
    maxX = Math.max(maxX, p.x);
    minZ = Math.min(minZ, p.z);
    maxZ = Math.max(maxZ, p.z);
  }
  const room = radius + grid.cellSize * 2;
  [nav.pathI0, nav.pathJ0] = grid.cellOf(minX - room, minZ - room);
  [nav.pathI1, nav.pathJ1] = grid.cellOf(maxX + room, maxZ + room);
}

/**
 * Pick the point to steer at this tick: a sidestep detour, the goal itself
 * if the straight line is clear, or the next waypoint of a planned route.
 */
/**
 * `wary`: the side of a vehicle that knows of enemy minefields (see
 * minefield.ts), or -1. Its straight-line check and its route are planned
 * with those fields made dear to cross, and it neither borrows nor lends a
 * route, since others don't know what it knows.
 */
function nextWaypoint(ctx: SimContext, world: World, t: Transform, m: Mover, radius: number, budget: { plans: number }, woods: boolean, wary = -1): { x: number; z: number } {
  const nav = m.nav;
  const grid = ctx.navs.route(m.move, woods);
  const goal = { x: nav.goalX, z: nav.goalZ };
  if (world.time < nav.detourUntil) return { x: nav.detourX, z: nav.detourZ };

  const here = { x: t.x, z: t.z };
  if (world.time >= nav.directCheckAt) {
    nav.directCheckAt = world.time + DIRECT_CHECK;
    // Straight there only if nothing's in the way and the line keeps to plain ground (see NavGrid.lineClear).
    nav.direct = grid.rules.flies || (wary >= 0 ? ctx.mines.minding(ctx, wary, () => grid.lineClear(here, goal, radius, PLAIN_GROUND)) : grid.lineClear(here, goal, radius, PLAIN_GROUND));
  }
  if (nav.direct) {
    nav.path = null;
    return goal;
  }

  const drifted = D.hypot(goal.x - nav.pathGoalX, goal.z - nav.pathGoalZ) > GOAL_DRIFT;
  // A change to the map or its buildings only spoils routes through the cells it touched.
  if (nav.path !== null && nav.pathVersion !== grid.version) {
    if (grid.obstacles.changedSince(nav.pathVersion, { i0: nav.pathI0, j0: nav.pathJ0, i1: nav.pathI1, j1: nav.pathJ1 })) nav.path = null;
    else nav.pathVersion = grid.version;
  }
  const stale = nav.path === null || (drifted && world.time >= nav.replanAt);
  // A unit near another heading the same way, on a route planned just now, takes that route (see sharedRoute).
  const borrowed = stale && wary < 0 ? sharedRoute(grid, world.time, here, goal, radius) : null;
  if (stale && (borrowed || budget.plans > 0)) {
    if (!borrowed) budget.plans--;
    nav.path = borrowed ?? (wary >= 0 ? ctx.mines.minding(ctx, wary, () => grid.findPath(here, goal, radius)) : grid.findPath(here, goal, radius));
    // The sims' mine report: what the same route would have been without the fields (see Mines.detours).
    if (wary >= 0 && ctx.mines.detours) ctx.mines.noteRoute(wary, here, nav.path, grid.findPath(here, goal, radius));
    if (!borrowed && nav.path && wary < 0) shareRoute(grid, world.time, here, goal, radius, nav.path);
    nav.pathIndex = 0;
    nav.pathGoalX = goal.x;
    nav.pathGoalZ = goal.z;
    nav.pathVersion = grid.version;
    nav.replanAt = world.time + REPLAN_INTERVAL;
    pathArea(grid, nav, here, radius);
  }
  const path = nav.path;
  if (!path || path.length === 0) return goal;

  // Near enough a waypoint counts as there, unless the way on from here runs off a bridge deck's side
  // into water it can't wade (a walker at the deck's edge, by a waypoint on it): then right up to it first.
  while (nav.pathIndex < path.length - 1 && D.hypot(path[nav.pathIndex].x - t.x, path[nav.pathIndex].z - t.z) < WAYPOINT_RADIUS && grid.sideClear(here, path[nav.pathIndex + 1])) {
    nav.pathIndex++;
  }
  // Skip ahead when a later waypoint is already in clear view (e.g. after being pushed aside).
  const next = path[nav.pathIndex + 1];
  if (next && grid.lineClear(here, next, radius, Math.max(PLAIN_GROUND, grid.costAt(path[nav.pathIndex].x, path[nav.pathIndex].z), grid.costAt(next.x, next.z)))) nav.pathIndex++;
  return path[Math.min(nav.pathIndex, path.length - 1)];
}

/**
 * A unit that can't get closer than this to where it's going because others
 * are standing there (a squad crowding one spot by a wall) settles where it
 * is, instead of shoving for good.
 */
const SETTLE = 2.5;
/** How far round a blocked target to look for a spot the unit fits in, in nav cells. */
const GOAL_SEARCH = 8;

/**
 * Point the unit's goal (NavState.goalX/Z) at its target, or, if the target
 * is somewhere it can't stand (inside a building, a wall or a tower put up
 * on a rally point; deep water for a tank), at the nearest spot it fits.
 * Without this a unit sent there pushes against the wall for good, and the
 * ones behind it queue up.
 */
function standableGoal(ctx: SimContext, m: Mover, radius: number, woods: boolean): void {
  const nav = m.nav;
  const grid = ctx.navs.route(m.move, woods);
  if (nav.askedX === m.targetX && nav.askedZ === m.targetZ && nav.goalVersion === grid.version) return;
  nav.askedX = m.targetX!;
  nav.askedZ = m.targetZ!;
  nav.goalVersion = grid.version;
  let x = m.targetX!;
  let z = m.targetZ!;
  if (!grid.rules.flies && !grid.fitsAt(x, z, 0)) {
    const open = grid.nearestOpen(x, z, GOAL_SEARCH, radius) ?? grid.nearestOpen(x, z, GOAL_SEARCH);
    if (open) ({ x, z } = grid.center(open[0], open[1]));
  }
  if (D.hypot(x - nav.goalX, z - nav.goalZ) > SETTLE * 0.5) nav.settled = false;
  nav.goalX = x;
  nav.goalZ = z;
}

/**
 * Lateral nudge away from things sitting in our way: buildings, enemies, and
 * friendlies that have stopped. Returns a sideways vector to add to the heading.
 */
function avoidance(ctx: SimContext, world: World, e: Entity, t: Transform, dirX: number, dirZ: number, air: Set<Entity>): { x: number; z: number } {
  const r = world.get(e, Collider)?.radius ?? 0.5;
  const lookahead = r + 2.5;
  const myFaction = world.get(e, Faction)?.id;
  const flying = air.has(e);
  const over = MOVE_RULES[world.get(e, Mover)?.move ?? 'tracked'].over;
  // Melee units go straight at the enemy rather than round them (see systems/melee.ts).
  const melee = fightsHandToHand(world, e);
  const myHeft = heft(r, world.get(e, Mover)?.move === 'foot');
  let ax = 0;
  let az = 0;
  ctx.grid.forEachNear(t.x, t.z, lookahead + 3.5, (other, _d2, body) => {
    if (other === e) return;
    if (body.building && goesOver(over, body.building.def)) return;
    if (melee && !body.building && myFaction !== undefined && ctx.sides.hostile(myFaction, body.faction?.id ?? -1)) return;
    // Aircraft only steer round other aircraft, and ground units don't dodge what's flying over them.
    if (air.size > 0 && air.has(other) !== flying) return;
    const ot = body.t;
    const or = body.collider?.radius ?? 0.5;
    // A friend coming the other way: both keep to their right, so they pass instead of mirroring each other's dodges.
    let headOn = false;
    if (!body.building && myFaction !== undefined && ctx.sides.allied(body.faction?.id ?? -1, myFaction)) {
      // Soldiers step aside when a far heavier friend presses into them (see heft), so a tank or a super
      // drives on through a squad parked in its path rather than steering round the crowd.
      if (!flying && body.mover?.move === 'foot' && heft(or, true) * PLOW < myHeft) return;
      // Friendlies on the move sort themselves out via separation; only steer around parked ones
      // (and ones waiting their turn at a bridge, which are as good as parked).
      const om = body.mover;
      if (om && om.targetX !== null && !(om.nav.holdUntil > world.time)) {
        if (flying || D.cos(body.t.heading - t.heading) > -0.5) return;
        headOn = true;
      }
    }
    const vx = ot.x - t.x;
    const vz = ot.z - t.z;
    const ahead = vx * dirX + vz * dirZ;
    if (ahead <= 0 || ahead > lookahead + or) return;
    // Signed sideways offset of the obstacle from our line of travel (left is positive).
    const side = vx * -dirZ + vz * dirX;
    const clearance = r + or + 0.3;
    if (Math.abs(side) >= clearance) return;
    const urgency = (1 - Math.max(0, ahead - or) / lookahead) * (1 - Math.abs(side) / clearance);
    // Steer to the side the obstacle isn't on; dead ahead, break the tie consistently per pair.
    const away = headOn ? -1 : Math.abs(side) > 0.05 ? -Math.sign(side) : (e + other) % 2 === 0 ? 1 : -1;
    ax += -dirZ * away * urgency * 2;
    az += dirX * away * urgency * 2;
  });
  return { x: ax, z: az };
}


/**
 * Every so often check we've actually moved; if not, sidestep for a moment.
 * Turning on the spot doesn't count: big units take seconds to turn around,
 * and calling that "stuck" sends them off on a detour before they've finished.
 */
function checkStuck(ctx: SimContext, world: World, e: Entity, t: Transform, m: Mover, dirX: number, dirZ: number, turning: boolean): void {
  const nav = m.nav;
  if (world.time < nav.checkAt) return;
  nav.checkAt = world.time + STUCK_CHECK;
  const moved = D.hypot(t.x - nav.checkX, t.z - nav.checkZ);
  nav.checkX = t.x;
  nav.checkZ = t.z;
  nav.stuckFor = moved < 0.35 && !turning ? nav.stuckFor + 1 : 0;
  if (nav.stuckFor < STUCK_LIMIT) return;
  nav.stuckFor = 0;
  // Nearly there and boxed in by friends already there: that's close enough.
  if (D.hypot(nav.goalX - t.x, nav.goalZ - t.z) < SETTLE && crowded(ctx, world, e, t)) {
    nav.settled = true;
    m.targetX = m.targetZ = null;
    return;
  }
  // Try a point off to its right, then its left, then back the way we came. Everyone tries
  // right first, so two units stuck nose to nose step apart rather than both the same way.
  // Prefer spots the unit actually fits in; a wide unit wedged between buildings has to back out.
  const radius = world.get(e, Collider)?.radius ?? 0.5;
  const r = radius + 2.5;
  const first = -1;
  const tries = [
    [first, 0.3],
    [-first, 0.3],
    [first * 0.5, -1],
    [-first * 0.5, -1],
  ];
  for (const fit of [radius, 0]) {
    for (const [side, fwd] of tries) {
      const x = t.x + (-dirZ * side + dirX * fwd) * r;
      const z = t.z + (dirX * side + dirZ * fwd) * r;
      const grid = ctx.navs.for(m.move);
      if (grid.fitsAt(x, z, fit) && ctx.field.contains(x, z, 1) && grid.sideClear(t, { x, z })) {
        nav.detourX = x;
        nav.detourZ = z;
        nav.detourUntil = world.time + 1.2;
        nav.path = null;
        return;
      }
    }
  }
}

/** Whether friendly units are pressed up against this one. */
function crowded(ctx: SimContext, world: World, e: Entity, t: Transform): boolean {
  const r = world.get(e, Collider)?.radius ?? 0.5;
  const mine = world.get(e, Faction)?.id ?? -1;
  let n = 0;
  ctx.grid.forEachNear(t.x, t.z, r + 2, (other, d2, body) => {
    if (other === e || body.building || !body.collider) return;
    const reach = r + body.collider.radius + 0.6;
    if (d2 < reach * reach && ctx.sides.allied(body.faction?.id ?? -2, mine)) n++;
  });
  return n >= 2;
}

/**
 * Drives units toward their target: plans routes around water and buildings
 * (A* on the nav grid, only when the straight line is blocked), steers
 * around obstacles in the way, wriggles free when stuck, and turns idle
 * units to face where they're told to look.
 */
export function movementSystem(ctx: SimContext): System {
  return {
    name: 'movement',
    update(world, dt) {
      const budget = { plans: PLANS_PER_TICK };
      const air = aircraft(world);
      for (const e of world.query(Transform, Mover)) {
        const t = world.req(e, Transform);
        const m = world.req(e, Mover);
        if (m.cruise) {
          cruise(ctx, world, e, t, m, dt, air);
          continue;
        }

        if (m.targetX === null || m.targetZ === null) {
          m.nav.path = null;
          m.nav.stuckFor = 0;
          if (m.faceX !== null && m.faceZ !== null) {
            t.heading = turnToward(t.heading, D.atan2(-(m.faceZ - t.z), m.faceX - t.x), m.turnRate * 0.5 * dt);
          }
          continue;
        }
        const radius = world.get(e, Collider)?.radius ?? 0;
        // A side at home in the woods (Verdant) plans its routes straight through dense forest.
        const faction = world.get(e, Faction)?.id ?? -1;
        const woods = woodland(ctx, faction);
        standableGoal(ctx, m, radius, woods);
        const toGoal = D.hypot(m.nav.goalX - t.x, m.nav.goalZ - t.z);
        if (toGoal < 0.3 || (m.nav.settled && toGoal < SETTLE)) {
          m.targetX = m.targetZ = null;
          continue;
        }

        // Waiting a turn at a narrow (see traffic.ts): pull over to the waiting spot and stay there.
        const holding = world.time < m.nav.holdUntil;
        // A vehicle whose side has found enemy minefields routes round them (see minefield.ts).
        const unit = ctx.mines.count > 0 ? world.get(e, Unit) : undefined;
        const wary = unit && setsOff(unit.def) && ctx.mines.wary(ctx, faction) ? faction : -1;
        const wp = holding ? { x: m.nav.holdX, z: m.nav.holdZ } : nextWaypoint(ctx, world, t, m, radius, budget, woods, wary);
        const dx = wp.x - t.x;
        const dz = wp.z - t.z;
        const dist = D.hypot(dx, dz);
        if (dist < (holding ? 0.6 : 1e-4)) {
          if (holding) m.nav.checkAt = world.time + STUCK_CHECK;
          continue;
        }
        let dirX = dx / dist;
        let dirZ = dz / dist;
        const avoid = avoidance(ctx, world, e, t, dirX, dirZ, air);
        const sx = dirX + avoid.x;
        const sz = dirZ + avoid.z;
        const sl = D.hypot(sx, sz);
        if (sl > 1e-4) {
          dirX = sx / sl;
          dirZ = sz / sl;
        }
        const desired = D.atan2(-dirZ, dirX);
        const diff = wrapAngle(desired - t.heading);
        checkStuck(ctx, world, e, t, m, dirX, dirZ, Math.abs(diff) > TURNING);

        t.heading = turnToward(t.heading, desired, m.turnRate * dt);
        // Slow down while facing away so units arc rather than strafe.
        const throttle = Math.max(0, D.cos(diff));
        const rules = MOVE_RULES[m.move];
        // Wading and swimming are slower (or, for hovers, a little faster) than driving, and the
        // ground's kind (scrap, roads, dense forest) speeds or slows some classes. Bridges are dry land.
        const field = ctx.field;
        const wet = !rules.flies && field.isWater(t.x, t.z) && (rules.minDepth > 0 || field.deckAt(t.x, t.z) === null);
        // A charging melee unit runs (see Mover.surge).
        const pace = (m.surge ? m.speed * m.surge : m.speed) * (m.pace ?? 1);
        const ground = field.groundAt(t.x, t.z);
        // A side at home in the woods walks through dense forest as if it were open ground (see DoctrineDef.woodland).
        const sylvan = woods && ground.id === 'thicket';
        let speed = rules.flies ? pace : wet ? pace * rules.waterSpeed : sylvan ? pace : pace * (ground.speed[m.move] ?? 1);
        // Wheels labour up steep ground.
        if (rules.steepSpeed !== 1 && !wet && field.slopeAt(t.x, t.z) > STEEP_SLOPE) speed *= rules.steepSpeed;
        // An enemy's frost underfoot (or frozen water under a boat) slows it right down (see frost.ts).
        if (!rules.flies && ctx.frost.count > 0) speed *= ctx.frost.paceAt(ctx, t.x, t.z, world.get(e, Faction)?.id ?? -1);
        if (!rules.flies && ctx.tangle.count > 0) speed *= ctx.tangle.paceAt(ctx, t.x, t.z, world.get(e, Faction)?.id ?? -1);
        // Held by a harpoon's cable, it can barely move (see corsair.ts).
        if (world.has(e, Pinned)) speed *= PIN_PACE;
        // Intimidated, down on the ground, it stays where it is (see moods.ts).
        if (world.has(e, Moods) && cowed(world, e)) speed = 0;
        // Enraged (see moods.ts), it runs.
        else if (world.has(e, Moods) && raged(world, e)) speed *= RAGED_SPEED;
        // A salvage truck dragging a hulk home (see salvage.ts).
        if (world.get(e, Salvager)?.towing) speed *= world.req(e, Unit).def.salvages?.tow ?? 1;
        const stepLen = Math.min(dist, speed * throttle * dt);
        const nx = t.x + D.cos(t.heading) * stepLen;
        const nz = t.z - D.sin(t.heading) * stepLen;
        const grid = ctx.navs.for(m.move);
        // No going over a bridge's railings; wriggling free of being wedged on a deck may drop off its side, but nothing climbs up one.
        const detouring = world.time < m.nav.detourUntil;
        const canStep = (x: number, z: number) =>
          (grid.standsAt(x, z) || grid.offCliff(t.x, t.z, x, z) || grid.outOfWater(t.x, t.z, x, z)) && !(detouring ? grid.railBoarding(t.x, t.z, x, z) : grid.railCrossing(t.x, t.z, x, z));
        let go = rules.flies || canStep(nx, nz);
        let [gx, gz] = [nx, nz];
        // Nosed into the corner where a ramp's railing starts (cutting across it for the deck): slide on up
        // onto the open ramp beside it rather than grind against the railing until the unsticking kicks in.
        if (!go && field.bridges.length > 0 && field.deckAt(t.x, t.z) === null && field.railKind(nx, nz) === 1) {
          const sx = nx - t.x;
          const sz = nz - t.z;
          for (const [x, z] of Math.abs(sx) >= Math.abs(sz) ? [[nx, t.z], [t.x, nz]] : [[t.x, nz], [nx, t.z]]) {
            if ((x !== t.x || z !== t.z) && towardDeck(field, t.x, t.z, x, z) && canStep(x, z)) {
              [gx, gz] = [x, z];
              go = true;
              break;
            }
          }
        }
        // Nosed into the corner of ground it can't be on (a shore, a cliff foot, a puddle between dry cells):
        // slide along the edge, the way it was mostly going, rather than grind there until the unsticking kicks in.
        // (Not on or by a bridge: hulls on a deck ease back to its middle instead, see Traffic.keepOn,
        // and get on by the ramps, not along the railings.)
        if (!go && !rules.flies && !grid.standsAt(nx, nz) && field.deckAt(t.x, t.z) === null && (field.bridges.length === 0 || (field.railKind(nx, nz) === 0 && field.deckAt(nx, nz) === null))) {
          const sx = nx - t.x;
          const sz = nz - t.z;
          for (const [x, z] of Math.abs(sx) >= Math.abs(sz) ? [[nx, t.z], [t.x, nz]] : [[t.x, nz], [nx, t.z]]) {
            if ((x !== t.x || z !== t.z) && canStep(x, z)) {
              [gx, gz] = [x, z];
              go = true;
              break;
            }
          }
        }
        if (go) {
          const [nx, nz] = [gx, gz];
          t.x = nx;
          t.z = nz;
          // Vehicles and big walkers flatten the dense forest's trees they push into.
          // A side at home in the woods steps between the trunks instead.
          if (CRUSHERS.has(m.move) && stepLen > 0 && !woods) {
            const r = world.get(e, Collider)?.radius ?? 0.5;
            if (m.move !== 'walker' || r >= 1.2) {
              field.woods.crush(nx, nz, r * 0.8, { x: t.x - D.cos(t.heading), z: t.z + D.sin(t.heading) });
              // And press the fallen trunks they drive over into the ground, wearing tracks through.
              const ground = field.groundAt(nx, nz).id;
              if (ground === 'felled' || ground === 'thicket') field.woods.trample(nx, nz, r * 0.8, stepLen);
            }
          }
        }
      }
    },
  };
}

/** Whether a step from (ax, az) to (bx, bz) ends over a bridge's deck cells, nearer its middle line than it started. */
function towardDeck(field: Battlefield, ax: number, az: number, bx: number, bz: number): boolean {
  const index = field.bridgeAt(bx, bz);
  if (index < 0) return false;
  const b = field.bridges[index];
  const dx = b.bx - b.ax;
  const dz = b.bz - b.az;
  const off = (x: number, z: number) => Math.abs((x - b.ax) * dz - (z - b.az) * dx);
  return off(bx, bz) < off(ax, az);
}

/** How far from its loiter point a plane circles, and how far ahead round the circle it steers. */
const LOITER_RADIUS = 8;
const LOITER_LEAD = 0.6;
/** How far in from the map's edge a plane turns back. */
const EDGE_ROOM = 5;

/**
 * A plane's flying (see Mover.cruise): always forward at full speed, turning
 * no faster than it can. Sent somewhere, it steers for it, overshoots and
 * comes round again; with nowhere to go, it circles the last place it was
 * sent. Near the map's edge it turns back in.
 */
function cruise(ctx: SimContext, world: World, e: Entity, t: Transform, m: Mover, dt: number, air: Set<Entity>): void {
  let gx: number;
  let gz: number;
  if (m.targetX !== null && m.targetZ !== null) {
    gx = m.targetX;
    gz = m.targetZ;
    m.loiterX = gx;
    m.loiterZ = gz;
  } else {
    const cx = m.loiterX ?? t.x;
    const cz = m.loiterZ ?? t.z;
    // Round the circle anticlockwise, steering for a point a little ahead on it.
    const a = D.atan2(t.z - cz, t.x - cx) - LOITER_LEAD;
    gx = cx + D.cos(a) * LOITER_RADIUS;
    gz = cz + D.sin(a) * LOITER_RADIUS;
  }
  if (!ctx.field.contains(t.x, t.z, EDGE_ROOM)) {
    gx = 0;
    gz = 0;
  }
  let dirX = gx - t.x;
  let dirZ = gz - t.z;
  const dist = D.hypot(dirX, dirZ);
  if (dist > 1e-4) {
    dirX /= dist;
    dirZ /= dist;
    const avoid = avoidance(ctx, world, e, t, dirX, dirZ, air);
    t.heading = turnToward(t.heading, D.atan2(-(dirZ + avoid.z), dirX + avoid.x), m.turnRate * dt);
  }
  t.x += D.cos(t.heading) * m.speed * dt;
  t.z -= D.sin(t.heading) * m.speed * dt;
}

/** Movement classes that knock trees flat by driving into them (infantry and spiders slip between them; walkers only if they're big). */
const CRUSHERS = new Set<MoveClass>(['tracked', 'wheeled', 'amphibious', 'hover', 'walker']);

/** Keeps the nav grid's building obstacles in sync as buildings fall and rise. */
export function navObstacleSystem(ctx: SimContext): System {
  const marked = new Map<Entity, { x: number; z: number; r: number; low: boolean }>();
  return {
    name: 'navObstacles',
    update(world) {
      for (const [e, o] of marked) {
        if (!world.has(e, Building)) {
          ctx.nav.markObstacle(o.x, o.z, o.r, -1, o.low);
          marked.delete(e);
        }
      }
      for (const e of world.query(Building, Transform, Collider)) {
        if (marked.has(e)) continue;
        const t = world.req(e, Transform);
        // A little clearance so routes don't scrape the walls.
        const o = { x: t.x, z: t.z, r: world.req(e, Collider).radius + 0.5, low: world.req(e, Building).def.low === true };
        ctx.nav.markObstacle(o.x, o.z, o.r, 1, o.low);
        marked.set(e, o);
      }
    },
  };
}
/** The aircraft in the world this tick (usually none, which lets the checks below skip the work). */
function aircraft(world: World): Set<Entity> {
  const air = new Set<Entity>();
  for (const e of world.query(Mover)) if (MOVE_RULES[world.req(e, Mover).move].flies) air.add(e);
  return air;
}

/** Extra gap infantry keep between each other (on top of their radii) in a fight, and on the march. */
export const INFANTRY_SPACING = 0.9;
export const MARCH_SPACING = 0.1;
/** Seconds after its last shot or hit a unit stays braced for a fight. */
const ALERT_TIME = 6;

/**
 * Whether a unit expects a fight: it has something to shoot at, or has fired
 * or been hit lately. Infantry bunch up while it doesn't, and spread out when it does.
 */
export function alert(world: World, e: Entity): boolean {
  if (engaged(world, e)) return true;
  const last = Math.max(world.get(e, Health)?.hurtAt ?? -Infinity, lastFired(world, e));
  return world.time - last < ALERT_TIME;
}

/**
 * Pushes overlapping units apart, and out of buildings, so they don't stack
 * up. Aircraft only bump into other aircraft. Infantry squads march close
 * together, so a horde fits through gaps and onto the rally ground, and open
 * out once either soldier of a pair expects a fight, so one shell doesn't
 * catch the whole squad. Between friends the lighter one gives way more
 * (see heft and yields), so soldiers step aside for tanks and supers.
 */
export function separationSystem(ctx: SimContext): System {
  return {
    name: 'separation',
    update(world) {
      const air = aircraft(world);
      // A squad opens out as soon as any soldier in it expects a fight.
      const bracedSquads = new Set<number>();
      for (const e of world.query(Unit, Mover, Ai)) {
        if (world.req(e, Mover).move === 'foot' && alert(world, e)) bracedSquads.add(world.req(e, Ai).squad);
      }
      const braced = new Set<Entity>();
      for (const e of world.query(Unit, Mover)) {
        if (world.req(e, Mover).move !== 'foot') continue;
        const squad = world.get(e, Ai)?.squad;
        if (squad !== undefined ? bracedSquads.has(squad) : alert(world, e)) braced.add(e);
      }
      // Segments are put in place by their front (see segments.ts): nothing shoves them, and they don't shove their own front.
      const segs = new Map<Entity, Entity>();
      for (const e of world.query(Segment)) segs.set(e, world.req(e, Segment).head);
      // Tether's riders hang on their cables over everyone (see tether.ts): they neither push nor are pushed.
      const hung = new Set<Entity>();
      for (const e of world.query(Riding)) hung.add(e);
      for (const e of world.query(Unit, Transform, Collider)) {
        if (segs.size > 0 && segs.has(e)) continue;
        if (hung.size > 0 && hung.has(e)) continue;
        const t = world.req(e, Transform);
        const r = world.req(e, Collider).radius;
        const myFaction = world.req(e, Faction).id;
        const move = world.get(e, Mover)?.move ?? 'tracked';
        const flying = air.has(e);
        const terrain = ctx.navs.for(move);
        const foot = move === 'foot';
        const over = MOVE_RULES[move].over;
        const moving = world.get(e, Mover)?.targetX != null;
        ctx.grid.forEachNear(t.x, t.z, r + 4, (other, d2, body) => {
          if (other === e || d2 < 1e-6) return;
          if (segs.size > 0 && segs.get(other) === e) return;
          if (hung.size > 0 && hung.has(other)) return;
          // Spiders climb over buildings, and walkers step over walls, instead of being pushed out of them.
          if (body.building && goesOver(over, body.building.def)) return;
          if (air.size > 0 && air.has(other) !== flying) return;
          const ot = body.t;
          // Infantry keep a little apart from each other, more so in a fight.
          const spacing = foot && body.mover?.move === 'foot' ? (braced.has(e) || braced.has(other) ? INFANTRY_SPACING : MARCH_SPACING) : 0;
          const otherR = (body.collider ?? world.req(other, Collider)).radius;
          const minDist = r + otherR + spacing;
          const d = Math.sqrt(d2);
          if (d >= minDist) return;
          // Buildings don't budge, so the unit takes the whole overlap. Between units each
          // moves part of it; enemies push a little harder so lines hold.
          // Between friends, one standing still gives way to one going somewhere, so a unit
          // setting off can work its way out through a crowd parked at the rally point or in a trench.
          // A segment is put in place by its front and never gives way, so a friend takes most of the overlap at once
          // rather than sliding through a passing body a little each tick.
          // And the lighter of two friends gives way more, so infantry step aside for a tank or a super
          // rather than a squad pressing round it holding it in place (see heft).
          const share = body.building ? 1 : ctx.sides.allied((body.faction ?? world.req(other, Faction)).id, myFaction) ? (segs.size > 0 && segs.has(other) ? SEGMENT_SHARE : friendShare(moving, body.mover?.targetX != null) * yields(heft(r, foot), heft(otherR, body.mover?.move === 'foot'))) : 0.35;
          const push = ((minDist - d) / d) * share;
          const nx = t.x + (t.x - ot.x) * push;
          const nz = t.z + (t.z - ot.z) * push;
          // Shoved or not, vehicles don't go over a bridge's railings.
          if (flying || (terrain.standsAt(nx, nz) && !terrain.railCrossing(t.x, t.z, nx, nz))) {
            t.x = nx;
            t.z = nz;
          }
        });
      }
    },
  };
}

/** How much of an overlap with a friendly segment a unit takes each tick (see segments.ts). */
const SEGMENT_SHARE = 0.6;

/** How many times a soldier's heft a unit has before it stops steering round friendly soldiers in its way and pushes through (see avoidance). */
const PLOW = 4;

/**
 * How hard a unit is to shove: its footprint, and a soldier counts for half
 * that, since a soldier can step aside and a hull can't.
 */
function heft(radius: number, foot: boolean): number {
  return radius * radius * (foot ? 0.5 : 1);
}

/**
 * How much more (or less) of an overlap with a friend a unit takes than an
 * even split, by the two units' heft: 1 between equals, up to 1 + HEFT_SPAN
 * for a soldier against a tank, down to 1 - HEFT_SPAN for a super against
 * anything small. Not all the way to nothing: in a cramped base a crowd
 * jostling a wedged super is what knocks it loose, and an immovable super
 * wedges for good (Ironclad's Sovereign between the barracks and factory).
 */
function yields(mine: number, theirs: number): number {
  return Math.min(1 + HEFT_SPAN, Math.max(1 - HEFT_SPAN, (2 * theirs) / (mine + theirs)));
}

/** How far heft moves a friend's share of an overlap off an even split (see yields). */
const HEFT_SPAN = 0.4;

/** How much of an overlap with a friend a unit takes: an even split, unless only one of them is on the move. */
function friendShare(moving: boolean, otherMoving: boolean): number {
  if (moving === otherMoving) return 0.25;
  return moving ? 0.1 : 0.4;
}

/** Whether a unit that goes over `over` buildings goes over this one (see MoveRules.over). */
export function goesOver(over: MoveRules['over'], def: BuildingDef): boolean {
  return over === 'all' || (over === 'low' && def.low === true);
}

/** Height an aircraft rearming sits at, and how fast aircraft come down and climb back up. */
const LANDED = 1.4;
const CLIMB_RATE = 2.5;

/** How fast a spider climbs a wall, and comes down off a roof, world units per second. */
const CLIMB_SPEED = 2.5;
const DROP_SPEED = 5;

/**
 * Keeps units on the ground (boats on the water). Spiders crossing a
 * building climb up its side and walk over its roof, and walkers stepping
 * over a wall rise a little as they go.
 */
export function groundFollowSystem(field: Battlefield, ctx?: SimContext): System {
  return {
    name: 'groundFollow',
    update(world, dt) {
      for (const e of world.query(Transform, GroundFollow)) {
        const t = world.req(e, Transform);
        t.x = field.clampX(t.x, 0.5);
        t.z = field.clampZ(t.z, 0.5);
        // Boats ride the water, under bridges; everything else stands on the ground or a deck.
        const mover = world.get(e, Mover);
        const rules = mover ? MOVE_RULES[mover.move] : null;
        const floor = rules && rules.minDepth > 0 ? field.waterSurfaceAt(t.x, t.z) : field.surfaceAt(t.x, t.z);
        const g = world.req(e, GroundFollow);
        // Aircraft come down onto their airpad to rearm, and climb back up after (see Ammo).
        if (rules?.flies) {
          const want = g.landing ? LANDED : (world.get(e, Unit)?.def.altitude ?? rules.altitude);
          g.offset = g.offset < want ? Math.min(want, g.offset + CLIMB_RATE * dt) : Math.max(want, g.offset - CLIMB_RATE * dt);
        }
        // Only near a building is there anything to climb (the nav grid knows where they stand).
        if (ctx && rules && rules.over !== 'none' && (g.lift || ctx.nav.builtAt(t.x, t.z))) {
          const roof = Math.max(0, roofUnder(ctx, t.x, t.z, rules.over, world.get(e, Collider)?.radius ?? 0.5) - floor);
          const lift = g.lift ?? 0;
          g.lift = roof > lift ? Math.min(roof, lift + CLIMB_SPEED * dt) : Math.max(roof, lift - DROP_SPEED * dt);
        }
        t.y = floor + g.offset + (g.lift ?? 0);
      }
    },
  };
}

/**
 * The top of the highest building a unit going over `over` buildings is on
 * at a point (-Infinity if none). Walkers only lift half a wall's height:
 * their legs do the rest.
 */
function roofUnder(ctx: SimContext, x: number, z: number, over: MoveRules['over'], radius: number): number {
  let top = -Infinity;
  ctx.grid.forEachNear(x, z, 4, (_other, d2, body) => {
    const b = body.building;
    if (!b || !goesOver(over, b.def)) return;
    const reach = b.def.radius + radius * 0.5;
    if (d2 > reach * reach) return;
    top = Math.max(top, body.t.y + b.def.height * (over === 'all' ? 1 : 0.5));
  });
  return top;
}
