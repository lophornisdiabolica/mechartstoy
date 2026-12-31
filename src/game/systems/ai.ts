import { fightNearHome } from './carriers';
import { Entity, System, World } from '../../core/ecs';
import { Ai, Ammo, Armed, Boarder, Cargo, Carrier, Chain, Salvager, Magazine, Building, Construction, FallingBack, Faction, GroundFollow, Guard, Health, Leaving, Mover, Nomad, Rearguard, Targetable, Transform, Unit } from '../components';
import { SimContext } from '../context';
import { CAPTURE_RADIUS, Outpost } from '../outposts';
import { objectiveIn } from '../spawn';
import { hillOf } from '../hill';
import { Role, UnitId } from '../units';
import { doctrineOf } from '../doctrines';
import { distanceToTarget, effectiveRange } from './targeting';
import { wrapAngle } from './movement';
import { MOVE_RULES, MoveClass } from '../../world/moveClasses';
import type { NavGrid } from '../../world/navGrid';
import { threatKindOf } from '../commander/threats';
import type { Earthwork } from '../commander/engineers';
import * as D from '../../core/dmath';
import { escapeFrom, strikeDanger } from '../zenith';
import { fireEscape } from '../wildfire';
import { tideEscape } from '../tides';
import { floodEscape } from '../flood';
import { campSpot } from '../nomad';
import { mendingPlace } from '../retreat';
import { supplyPoint } from '../magazines';
import { presenting } from '../alternate';
import { steeringArm } from '../arsenal';
import { REARM_TIME } from '../readiness';
import { ELEMENT_ORDER, teamOf } from '../maelstrom';

/** How far an outpost's guards chase from the post before going back. */
const GUARD_LEASH = CAPTURE_RADIUS + 12;
/** A melee unit in reach but turned further than this off its target stops pressing in to square up (the weapons system's melee tolerance). */
const MELEE_SQUARE = 0.6;
/** A melee unit in reach and turned less than this off its target stands and strikes rather than pressing in. */
const MELEE_HOLD = 0.2;
/** Radians per second squads walk round an outpost they're holding. */
const PATROL_SPEED = 0.09;
/** Distance from the post that squads holding an outpost patrol at. */
const PATROL_RADIUS = CAPTURE_RADIUS - 2;
/** How far around itself a support unit looks for a frontline ally to follow. */
const ESCORT_RANGE = 24;
/** How far behind a frontline ally a support unit follows. */
const SUPPORT_TRAIL = 4;
/**
 * How far a frontline ally that goes where a support unit can't (see
 * outreaches) has to be from any such ground for the support unit to follow
 * it: a spider at a channel's edge is about to wade across it.
 */
const ESCORT_CLEAR = 6;
/** How far ahead round its circle an aircraft fighting something aims, radians. */
const ORBIT_STEP = 0.7;
/** How steep (rise over run) the ground under a long creature, where it's sweeping to, and the way there may be for it to sweep round (see sweeps). */
const SWEEP_SLOPE = 0.5;
/** How far behind its army a sniper drone with nothing to shoot waits (see UnitDef.hangs). */
const HANG_BACK = 12;
/** How far a desperate unit looks for an enemy to drive at (see UnitDef.desperate). */
const CHARGE_RANGE = 30;
/** Seconds between an artillery or support unit's looks around (see Ai.roleCheckAt). */
const ROLE_CHECK = 0.5;
/** Massing infantry man trenches within this distance of their rally point. */
const TRENCH_MUSTER = 16;
/** Room each soldier takes along a trench, which holds two ranks; soldiers past what the trenches near the rally point hold wait at the rally point. */
const TRENCH_ROOM = 1.2;
const TRENCH_RANK = 0.35;
/** A rearguard fights what comes within this of the spot it holds (see pools.ts). */
const REARGUARD_LEASH = 16;
/** Hunters going for a gun stop to fight only what's within this of it. */
const HUNT_GUARD = 12;
/** A squad on watch fights what comes within this of its post (or its raiders), and otherwise keeps to it. */
const WATCH_LEASH = 16;
/** A reserve waiting behind the push fights what comes this near it; swinging round a flank, only what's this close. */
const RESERVE_LEASH = 18;
const FLANK_LEASH = 7;
/** A reserve or a watch post that has stopped moves again only once its spot is this far off (see moveTo). */
const HOLD_SLACK = 4;
/** Skirmishing (a tactics sheet job): an enemy closer than this share of the reach makes the unit step this far back from it. */
const SKIRMISH_CLOSE = 0.7;
const SKIRMISH_STEP = 6;
/** With the Kiting setting, everyone else: only from an enemy closer than this share of the reach, at most 1/KITE_PACE as fast, and a shorter step. */
const KITE_CLOSE = 0.6;
const KITE_PACE = 1.4;
const KITE_STEP = 4;
/**
 * Whether a squad is one of the `share` of squads that hold outposts (see
 * the outpostHold setting): fixed per squad, spread evenly by the golden ratio.
 */
export function holdsOutposts(squad: number, share: number): boolean {
  return (squad * 0.618034) % 1 < share;
}

/**
 * Unit movement decisions. With a target: close to weapon range and hold.
 * Without: on the offensive, march down the squad's lane (see lanes.ts)
 * toward the enemy side its team is attacking this time (see Sides.target)
 * and into that base, taking any outpost on the lane on the way; otherwise
 * hold. A share of the squads on an outpost's lane (the outpostHold setting)
 * hold and patrol at that outpost (taking it first if need be); the rest mass
 * at their lane's rally point in front of the base until the next attack. The faction's orders can force the
 * stance and move the rally point.
 *
 * An outpost's guards (Guard) only ever defend their outpost.
 */
export function aiSystem(ctx: SimContext): System {
  return {
    name: 'ai',
    update(world) {
      // Places taken in each trench this tick (see trenchPlace).
      const manned = new Map<Earthwork, Uint8Array>();
      for (const e of world.query(Ai, Armed, Mover, Transform)) {
        const ai = world.req(e, Ai);
        const armed = world.req(e, Armed);
        const mover = world.req(e, Mover);
        const t = world.req(e, Transform);
        const faction = world.req(e, Faction).id;
        const guard = world.get(e, Guard);
        const post = guard ? ctx.outposts[guard.outpost] : null;
        const def = world.get(e, Unit)?.def;
        // A charge lasts only while the AI keeps calling it (see the melee notes below).
        if (mover.surge) mover.surge = undefined;
        if (mover.pace) mover.pace = undefined;
        // Withdrawing (see pools.ts): off the field by its edge, fighting only what it passes...
        const leaving = world.get(e, Leaving);
        if (leaving) {
          moveTo(mover, t, leaving.x, leaving.z, leaving.x, leaving.z);
          if (mover.targetX === null) {
            // Close enough to the spot to stop: on to the edge itself, so it gets off.
            mover.targetX = leaving.x;
            mover.targetZ = leaving.z;
          }
          continue;
        }
        // ...while the rearguard holds in front of the camp, fighting whatever comes close.
        const rear = world.get(e, Rearguard);
        if (rear && !(armed.target !== null && world.isAlive(armed.target) && D.hypot(world.req(armed.target, Transform).x - rear.x, world.req(armed.target, Transform).z - rear.z) < REARGUARD_LEASH)) {
          const enemy = ctx.sides.target(faction, ctx.offensive.attack(faction, world.time));
          const face = enemy !== null ? ctx.field.baseSites[enemy] : { x: 0, z: 0 };
          moveTo(mover, t, rear.x, rear.z, face.x, face.z);
          continue;
        }
        // Engineers go and build what the Commander wants built, or wait at home (see commander/engineers.ts).
        if (def?.builds) {
          const job = ctx.commander.engineers.jobFor(e);
          const home = ctx.field.baseSites[faction];
          const enemy = ctx.sides.target(faction, ctx.offensive.attack(faction, world.time));
          const face = enemy !== null ? ctx.field.baseSites[enemy] : { x: 0, z: 0 };
          // With nothing to build, they follow a push out (see Engineers.waitFor) or wait at home.
          const wait = ctx.commander.engineers.waitFor(faction);
          if (job) moveTo(mover, t, job.standX, job.standZ, job.x, job.z);
          else if (wait) moveTo(mover, t, wait.x + ai.rallyOffsetX * 0.3, wait.z + ai.rallyOffsetZ * 0.3, face.x, face.z);
          else moveTo(mover, t, home.x + ai.rallyOffsetX * 0.5, home.z + ai.rallyOffsetZ * 0.5, face.x, face.z);
          continue;
        }
        // Nomad's crawlers drive to where they'll set up camp (see nomad.ts).
        if (def?.deploys) {
          const nomad = world.get(e, Nomad);
          const spot = nomad ? campSpot(ctx, faction, nomad.slot) : null;
          if (spot) moveTo(mover, t, spot.x, spot.z, spot.x + spot.dirX * 10, spot.z + spot.dirZ * 10);
          continue;
        }
        // Under an enemy's orbital strike ring: get out from under it, whatever else is going on (see zenith.ts).
        if (ctx.strikes.list.length > 0 && !MOVE_RULES[mover.move].flies) {
          const strike = strikeDanger(ctx, faction, t.x, t.z, world.time);
          if (strike) {
            const out = escapeFrom(strike, t.x, t.z);
            mover.targetX = out.x;
            mover.targetZ = out.z;
            mover.faceX = out.x;
            mover.faceZ = out.z;
            continue;
          }
        }
        // Caught in nobody's fire (a wildfire, a burning oil field): out of it the shortest way (see wildfire.ts).
        if (ctx.fire.count > 0 && !MOVE_RULES[mover.move].flies) {
          const out = fireEscape(ctx, faction, t.x, t.z);
          if (out) {
            mover.targetX = out.x;
            mover.targetZ = out.z;
            mover.faceX = out.x;
            mover.faceZ = out.z;
            continue;
          }
        }
        // In the way of a flood coming down the valley: out of the valley (see flood.ts).
        if (ctx.flood && ctx.flood.state === 'flooding') {
          const out = floodEscape(ctx, mover.move, t.x, t.z);
          if (out) {
            mover.targetX = out.x;
            mover.targetZ = out.z;
            mover.faceX = out.x;
            mover.faceZ = out.z;
            continue;
          }
        }
        // On a sand bar the tide's about to turn against: off it the shortest way (see tides.ts).
        if (ctx.tidal) {
          const out = tideEscape(ctx, mover.move, t.x, t.z);
          if (out) {
            mover.targetX = out.x;
            mover.targetZ = out.z;
            mover.faceX = out.x;
            mover.faceZ = out.z;
            continue;
          }
        }
        // Beaten: falling back home to mend (see retreat.ts), fighting only what it passes.
        if (world.has(e, FallingBack)) {
          const home = mendingPlace(world, ctx, faction, t.x, t.z);
          const enemy = ctx.sides.target(faction, ctx.offensive.attack(faction, world.time));
          const face = enemy !== null ? ctx.field.baseSites[enemy] : { x: t.x, z: t.z };
          moveTo(mover, t, home.x + ai.rallyOffsetX * 0.3, home.z + ai.rallyOffsetZ * 0.3, face.x, face.z);
          continue;
        }
        // A boarding crew with a vehicle picked out: straight for it, to climb aboard (see corsair.ts).
        const boarder = world.get(e, Boarder);
        if (boarder?.prey != null && world.isAlive(boarder.prey)) {
          const pt = world.req(boarder.prey, Transform);
          moveTo(mover, t, pt.x, pt.z, pt.x, pt.z);
          continue;
        }
        // A salvage truck after a hulk: out to it, then home to the junkyard with it on the rope (see salvage.ts).
        const salvager = world.get(e, Salvager);
        if (salvager?.hulk != null && world.isAlive(salvager.hulk)) {
          const home = salvager.towing && salvager.yard !== null && world.isAlive(salvager.yard) ? salvager.yard : salvager.hulk;
          const at = world.req(home, Transform);
          moveTo(mover, t, at.x, at.z, at.x, at.z);
          continue;
        }
        // A supply truck that has handed out all it carried: back to a dump or home to load up (see magazines.ts).
        if (world.get(e, Cargo)?.reloading) {
          const at = supplyPoint(world, ctx, faction, t.x, t.z, true);
          moveTo(mover, t, at.x + ai.rallyOffsetX * 0.2, at.z + ai.rallyOffsetZ * 0.2, at.x, at.z);
          continue;
        }
        // Nearly out of ground ammunition: back to the nearest supply, fighting only what it passes (see magazines.ts).
        if (world.get(e, Magazine)?.resupplying) {
          const at = supplyPoint(world, ctx, faction, t.x, t.z);
          const enemy = ctx.sides.target(faction, ctx.offensive.attack(faction, world.time));
          const face = enemy !== null ? ctx.field.baseSites[enemy] : { x: t.x, z: t.z };
          moveTo(mover, t, at.x + ai.rallyOffsetX * 0.2, at.z + ai.rallyOffsetZ * 0.2, face.x, face.z);
          continue;
        }
        // Out of ammunition: home to the airpad, set down, and wait to be loaded again (see Ammo).
        const ammo = world.get(e, Ammo);
        if (ammo?.rearming && armed.burstLeft === 0) {
          rearm(world, ctx, e, ammo, mover, t, faction);
          continue;
        }
        // Low on health, a unit carrying fuel breaks off and drives at the nearest enemy (see UnitDef.desperate).
        if (def?.desperate && !post) {
          const h = world.get(e, Health);
          if (h && h.hp < h.max * def.desperate) {
            if (world.time >= ai.roleCheckAt) {
              ai.roleCheckAt = world.time + ROLE_CHECK;
              ai.threat = nearestEnemyUnit(world, ctx, e, faction, CHARGE_RANGE, true);
            }
            const prey = ai.threat !== null && world.isAlive(ai.threat) && world.has(ai.threat, Targetable) ? ai.threat : null;
            if (prey !== null) {
              const pt = world.req(prey, Transform);
              mover.targetX = pt.x;
              mover.targetZ = pt.z;
              mover.faceX = pt.x;
              mover.faceZ = pt.z;
              continue;
            }
          }
        }
        const role: Role = def?.role ?? 'frontline';
        const lookAround = role !== 'frontline' && world.time >= ai.roleCheckAt;
        if (lookAround) ai.roleCheckAt = world.time + ROLE_CHECK;

        // Artillery backs away from enemy units inside its minimum range, to where it can shoot them.
        if (role === 'artillery' && armed.weapon.minRange > 0) {
          if (lookAround) ai.threat = nearestEnemyUnit(world, ctx, e, faction, armed.weapon.minRange);
          const threat = ai.threat !== null && world.isAlive(ai.threat) ? ai.threat : null;
          if (threat) {
            const tt = world.req(threat, Transform);
            const d = Math.max(0.1, D.hypot(t.x - tt.x, t.z - tt.z));
            const away = { x: t.x + ((t.x - tt.x) / d) * 6, z: t.z + ((t.z - tt.z) / d) * 6 };
            if (ctx.navs.for(mover.move).terrainAllowsAt(away.x, away.z)) {
              mover.targetX = away.x;
              mover.targetZ = away.z;
              mover.faceX = tt.x;
              mover.faceZ = tt.z;
              continue;
            }
          }
        }

        // On watch (see commander/watch.ts): a guard or picket holds its post, fighting what comes near it; an
        // interception goes for the raiders. The flag and stances override it.
        const watch = !post && ctx.orders[faction].stance === 'auto' && !ctx.orders[faction].rally ? ctx.commander.watch.forSquad(ai.squad) : undefined;
        if (watch && watch.side === faction) {
          const fighting = armed.target !== null && world.isAlive(armed.target) && near(world, armed.target, watch, WATCH_LEASH);
          if (!fighting) {
            const k = watch.kind === 'intercept' ? 0.3 : 0.5;
            moveTo(mover, t, watch.x + ai.rallyOffsetX * k, watch.z + ai.rallyOffsetZ * k, watch.faceX, watch.faceZ, HOLD_SLACK);
            continue;
          }
        }
        // Hunting a long-range gun (see commander/hunts.ts): round the flank point first without stopping to
        // fight, then at the gun, fighting only what's guarding it. The flag and stances override it.
        const hunt = !post && ctx.orders[faction].stance === 'auto' && !ctx.orders[faction].rally ? ctx.commander.hunts.forSquad(ai.squad) : undefined;
        if (hunt && hunt.side === faction) {
          if (hunt.stage === 'flank' && hunt.flankX !== null && hunt.flankZ !== null) {
            moveTo(mover, t, hunt.flankX + ai.rallyOffsetX * 0.4, hunt.flankZ + ai.rallyOffsetZ * 0.4, hunt.x, hunt.z);
            continue;
          }
          const onGuard = armed.target !== null && world.isAlive(armed.target) && D.hypot(world.req(armed.target, Transform).x - hunt.x, world.req(armed.target, Transform).z - hunt.z) < HUNT_GUARD;
          if (!onGuard) {
            moveTo(mover, t, hunt.x + ai.rallyOffsetX * 0.2, hunt.z + ai.rallyOffsetZ * 0.2, hunt.x, hunt.z);
            continue;
          }
        }
        // In the attack's reserve (see commander/flanks.ts): waiting behind the push, fighting only what comes near;
        // swinging round the flank without stopping for long; then into the side of the fight.
        const flank = !post && ctx.orders[faction].stance === 'auto' && !ctx.orders[faction].rally ? ctx.commander.flanks.forSquad(ai.squad) : undefined;
        if (flank && flank.side === faction) {
          const busy = armed.target !== null && world.isAlive(armed.target);
          const close = busy && near(world, armed.target!, t, flank.stage === 'flank' ? FLANK_LEASH : RESERVE_LEASH);
          if (flank.stage === 'strike' ? !busy : !close) {
            const k = flank.stage === 'strike' ? 0.4 : 0.6;
            const face = flank.stage === 'reserve' ? { x: flank.strikeX, z: flank.strikeZ } : { x: flank.x, z: flank.z };
            moveTo(mover, t, flank.x + ai.rallyOffsetX * k, flank.z + ai.rallyOffsetZ * k, face.x, face.z, HOLD_SLACK);
            continue;
          }
        }
        // Shelled by a boat it can't quite reach: a few steps to the water's edge to shoot back (see answerBoat).
        if (!post && ctx.orders[faction].stance !== 'hold' && !armed.weapon.melee && armed.weapon.targets !== 'air' && mover.move !== 'naval' && !MOVE_RULES[mover.move].flies) {
          const shore = answerBoat(world, ctx, e, armed, mover, t);
          if (shore) {
            moveTo(mover, t, shore.x, shore.z, shore.faceX, shore.faceZ);
            continue;
          }
        }
        // A flier that keeps with its army: off after a target its army isn't near, it goes back over the army instead.
        if (def?.keepsUp && !post && !ctx.orders[faction].rally) {
          const backed = armed.target !== null && world.isAlive(armed.target) && armyNear(world, ctx, faction, world.req(armed.target, Transform), def.keepsUp);
          if (!backed) {
            if (world.time >= ai.roleCheckAt || ai.escort === null || !world.isAlive(ai.escort)) {
              ai.roleCheckAt = world.time + ROLE_CHECK;
              // A sniper drone (UnitDef.hangs) takes a spotter of its own: the one fewest other drones have, nearest first, so the
              // drones spread out along the line, one or two over each spotter. With no spotter left it goes with the army's lead.
              ai.escort = (def.hangs ? claimSpotter(world, ctx, e, faction) : null) ?? armyLead(world, ctx, e, faction);
            }
            if (ai.escort !== null) {
              const lt = world.req(ai.escort, Transform);
              // A sniper drone waits a way behind its spotter, away from the enemy its army is pushing at, out of reach of what the army is
              // fighting, and fires on what the spotter marks; over a plain frontline unit it has to go right over it to see for itself.
              let bx = 0;
              let bz = 0;
              if (def.hangs && isSpotter(world, ctx, faction, ai.escort)) {
                const away = D.hypot(lt.x - ai.objectiveX, lt.z - ai.objectiveZ);
                if (away > 1) {
                  bx = ((lt.x - ai.objectiveX) / away) * HANG_BACK;
                  bz = ((lt.z - ai.objectiveZ) / away) * HANG_BACK;
                }
              }
              moveTo(mover, t, lt.x + bx + ai.rallyOffsetX * 0.3, lt.z + bz + ai.rallyOffsetZ * 0.3, lt.x + D.cos(lt.heading) * 10, lt.z - D.sin(lt.heading) * 10, HOLD_SLACK);
              continue;
            }
          }
        }
        // Usually the main weapon steers; a halberd on a mount of its own takes over against infantry (WeaponDef.steers).
        const steer = steeringArm(world, e) ?? armed;
        const melee = steer.weapon.melee;
        if (armed.target !== null && world.isAlive(armed.target) && (!post || near(world, armed.target, post, GUARD_LEASH))) {
          const tt = world.req(armed.target, Transform);
          const reach = effectiveRange(world, e, steer, armed.target);
          // A unit whose weapons point different ways (see alternate.ts): it closes until the one it's bringing
          // to bear reaches, then stops and swings round to face its target with it (the weapons system turns it).
          const turning = def?.alternates ? presenting(world, e) : null;
          if (turning) {
            const pt = world.req(turning.target, Transform);
            if (!turning.inReach) {
              if (turning.armed.weapon.melee?.charge) mover.surge = turning.armed.weapon.melee.charge;
              mover.faceX = mover.targetX = pt.x;
              mover.faceZ = mover.targetZ = pt.z;
            } else {
              mover.targetX = mover.targetZ = null;
              mover.faceX = t.x + D.cos(turning.heading) * 10;
              mover.faceZ = t.z - D.sin(turning.heading) * 10;
            }
            continue;
          }
          // Melee units fight up against their target: they close on it at a run, and keep pressing in (see melee.ts).
          if (melee) {
            const closing = distanceToTarget(world, e, armed.target) > reach;
            if (closing && melee.charge) mover.surge = melee.charge;
            mover.faceX = tt.x;
            mover.faceZ = tt.z;
            // In reach but not facing it (its path bent round something, or the press-in is blocked): it stops
            // and squares up (the weapons system turns it), or it could stand there pressing at nothing. In reach and
            // facing it, it stops too and lets the weapons system hold it square: pressing on into the target only
            // shoved its nose to and fro as the steering slid it along the target's side.
            const off = Math.abs(wrapAngle(D.atan2(-(tt.z - t.z), tt.x - t.x) - t.heading));
            if (!closing && (off > MELEE_SQUARE || off < MELEE_HOLD) && !def?.turret) {
              mover.targetX = mover.targetZ = null;
              continue;
            }
            mover.targetX = tt.x;
            mover.targetZ = tt.z;
            continue;
          }
          // A squad the tactics sheet leans toward skirmishing fights from the edge of its reach (see commander/tactics.ts);
          // with the Kiting setting, the rest (but those leaned Less or Never) back off a little from much slower enemies.
          const kites = !post && !melee && role !== 'artillery' && mover.move !== 'naval' && !MOVE_RULES[mover.move].flies && ctx.orders[faction].stance === 'auto' && !ctx.orders[faction].rally;
          const skirmish = kites && ctx.commander.tactics.skirmishes(ai.squad);
          const kiting = kites && !skirmish && ctx.settings.armies.kiting && ctx.commander.tactics.lean(ai.squad, 'skirmish') > -1;
          const gap = distanceToTarget(world, e, armed.target);
          const outOfRange = gap > reach * (role === 'artillery' || skirmish ? 0.95 : 0.85);
          // Support units don't chase: out of range, they carry on keeping up with the frontline.
          if (!(role === 'support' && outOfRange && !post)) {
            // Square up to whatever we're fighting. Artillery stops near its longest range.
            mover.faceX = tt.x;
            mover.faceZ = tt.z;
            if (armed.blocked) {
              // Something's in the way: go round to a spot with a clear shot, or failing that, close in.
              const spotted = armed.spotX !== null && armed.spotZ !== null;
              mover.targetX = spotted ? armed.spotX : tt.x;
              mover.targetZ = spotted ? armed.spotZ : tt.z;
            } else if (outOfRange) {
              mover.targetX = tt.x;
              mover.targetZ = tt.z;
            } else if (
              (skirmish && gap < reach * SKIRMISH_CLOSE && outpaces(world, mover, armed.target, 1)) ||
              (kiting && gap < reach * KITE_CLOSE && outpaces(world, mover, armed.target, KITE_PACE))
            ) {
              // Skirmishing, with a slower enemy come in close: step back straight away from it, if the ground there will take us.
              const d = Math.max(1e-3, D.hypot(t.x - tt.x, t.z - tt.z));
              const step = skirmish ? SKIRMISH_STEP : KITE_STEP;
              const ox = t.x + ((t.x - tt.x) / d) * step;
              const oz = t.z + ((t.z - tt.z) / d) * step;
              if (ctx.navs.for(mover.move).fitsAt(ox, oz, 1)) {
                mover.targetX = ox;
                mover.targetZ = oz;
              } else mover.targetX = mover.targetZ = null;
            } else if (def?.fixedWing) {
              attackRun(ai, mover, t, tt, world.time);
            } else if (def?.hangs) {
              // A sniper drone holds still where it can shoot (UnitDef.hangs).
              mover.targetX = mover.targetZ = null;
            } else if (def?.broadside) {
              broadside(world, ctx, e, mover, t, tt, reach);
            } else if (MOVE_RULES[mover.move].flies || def?.circles) {
              // Aircraft don't park over a fight: they circle it, guns on the target. So does a long creature
              // with guns down its body (UnitDef.circles), sweeping round so every segment's guns bear.
              const a = D.atan2(t.z - tt.z, t.x - tt.x) + ORBIT_STEP;
              const r = Math.max(2, reach * 0.6);
              const ox = tt.x + D.cos(a) * r;
              const oz = tt.z + D.sin(a) * r;
              if (MOVE_RULES[mover.move].flies || sweeps(world, ctx, e, mover.move, t, ox, oz)) {
                mover.targetX = ox;
                mover.targetZ = oz;
              } else mover.targetX = mover.targetZ = null;
            } else {
              mover.targetX = mover.targetZ = null;
            }
            continue;
          }
        }

        // A charge the Commander called for this squad, at enemies just out of its sight (see commander/charges.ts).
        const charge = !post && ctx.orders[faction].stance === 'auto' && !ctx.orders[faction].rally ? ctx.commander.charges.forSquad(ai.squad) : undefined;
        if (charge && charge.side === faction) {
          if (melee?.charge) mover.surge = melee.charge;
          mover.targetX = charge.x + ai.rallyOffsetX * 0.3;
          mover.targetZ = charge.z + ai.rallyOffsetZ * 0.3;
          mover.faceX = charge.x;
          mover.faceZ = charge.z;
          continue;
        }

        // Support units tag along a little behind the nearest frontline ally.
        if (role === 'support' && !post) {
          const escorts = def?.escorts;
          // A supply truck goes where the guns need it most, whichever lane they're on (see neediestGun).
          if (lookAround) ai.escort = (def?.resupplies && world.has(e, Cargo) ? neediestGun(world, e, faction) : null) ?? (escorts?.squad ? squadLead(world, ctx, e, ai.squad) : null) ?? nearestFrontline(world, ctx, e, faction, escorts?.alone ?? false, escorts?.follows);
          const lead = ai.escort !== null && world.isAlive(ai.escort) ? ai.escort : null;
          if (lead !== null) {
            const lt = world.req(lead, Transform);
            const trail = escorts?.trail ?? SUPPORT_TRAIL;
            const slack = escorts?.trail !== undefined ? 0.1 : 0.3;
            const bx = lt.x - D.cos(lt.heading) * trail + ai.rallyOffsetX * slack;
            const bz = lt.z + D.sin(lt.heading) * trail + ai.rallyOffsetZ * slack;
            moveTo(mover, t, bx, bz, lt.x + D.cos(lt.heading) * 10, lt.z - D.sin(lt.heading) * 10);
            continue;
          }
        }

        if (post) {
          // Walk the outpost's perimeter, ready for whoever comes.
          patrol(mover, t, post, ai.squad, world.time, 0, 0);
          continue;
        }

        const orders = ctx.orders[faction];
        const { armies } = ctx.settings;
        // Each attack, the squad gets its target and lane for that attack (and the build-up before it).
        const attack = ctx.offensive.attack(faction, world.time);
        const target = ctx.sides.target(faction, attack) ?? -1;
        if (ai.laneAttack !== attack || ai.target !== target) {
          // Maelstrom's element teams of one element go down the same lane (see maelstrom.ts).
          const team = teamOf(ctx, ai.squad);
          ai.lane = target >= 0 ? ctx.lanes.laneFor(faction, target, attack, ai.squad, armies.flanking, team !== undefined ? ELEMENT_ORDER.indexOf(team) : undefined) : 0;
          // The Commander may move it to a lane less dangerous to its kind of unit (see commander/threats.ts).
          if (target >= 0 && def && orders.stance === 'auto' && !orders.rally) ai.lane = ctx.commander.avoidance.lane(ctx, faction, target, ai.lane, threatKindOf(def, mover.move));
          ai.laneAttack = attack;
          ai.lanePassed = 0;
          ai.target = target;
          if (target >= 0) {
            const objective = objectiveIn(ctx, target);
            ai.objectiveX = objective.x;
            ai.objectiveZ = objective.z;
          }
        }
        // The outpost on this squad's lane, if any.
        const via = target >= 0 ? ctx.lanes.routes(faction, target)[ai.lane]?.via : null;
        // Boats can't take outposts or follow land lanes: they head straight for the enemy base
        // and stop at the nearest water they can reach (see NavGrid.nearestInRegion).
        const naval = mover.move === 'naval';
        const outpost = via?.kind === 'outpost' && !naval ? ctx.outposts[via.index] : null;
        const ours = outpost !== null && ctx.sides.allied(outpost.owner, faction);

        // On auto, an attack is called off while the side's own base can't hold (Sides.recalling).
        // The Commander's job for this unit, if any; the flag and stances override it.
        const job = orders.stance === 'auto' && !orders.rally ? ctx.commander.roles.jobFor(e) : undefined;
        // Not when the team has gone all in for the hill: it's win there or lose anyway.
        const recalled = ctx.sides.recalling[faction] && !ctx.offensive.allIn(faction);
        const auto = orders.stance === 'auto' && !recalled && ctx.offensive.attacking(faction, world.time);
        const attacking = target >= 0 && (orders.stance === 'attack' || auto);
        if (!attacking) {
          // Form up at the player's flag; else hold this lane's outpost (unless the base itself
          // is under attack); else meet an attack on the base (or an ally's); else in front of
          // the base, leaning toward this squad's lane.
          // A squad on a task force goes about its job (see commander/taskForces.ts): into an outpost
          // to take it, or round it to hold it. The flag and stances override it.
          const force = orders.stance === 'auto' && !orders.rally ? ctx.commander.taskForces.forSquad(ai.squad) : undefined;
          if (force && force.side === faction) {
            const o = ctx.outposts[force.outpost];
            if (force.kind === 'take') {
              const p = patrolPoint(o, ai.squad, world.time);
              moveTo(mover, t, o.x + (p.x - o.x) * 0.5 + ai.rallyOffsetX * 0.3, o.z + (p.z - o.z) * 0.5 + ai.rallyOffsetZ * 0.3, o.x, o.z);
            } else patrol(mover, t, o, ai.squad, world.time, ai.rallyOffsetX * 0.3, ai.rallyOffsetZ * 0.3);
            continue;
          }
          // Guarding a mobile factory on the move or an engineer out past the front (see commander/roles.ts).
          if (job?.kind === 'escort' && job.lead !== null && world.isAlive(job.lead)) {
            const lt = world.req(job.lead, Transform);
            moveTo(mover, t, lt.x + job.x, lt.z + job.z, lt.x + job.x * 3, lt.z + job.z * 3);
            continue;
          }
          // Flak covering something of ours, or artillery waiting on high ground (see commander/roles.ts).
          if (job && (job.kind === 'cover' || job.kind === 'highGround')) {
            const face = target >= 0 ? ctx.field.baseSites[target] : job;
            moveTo(mover, t, job.x + ai.rallyOffsetX * 0.5, job.z + ai.rallyOffsetZ * 0.5, face.x, face.z);
            continue;
          }
          const home = ctx.field.baseSites[faction];
          // Enemies at the base, or (see commander/watch.ts) an enemy push on its way in that the whole army steps out to meet.
          const defend = orders.rally ? null : (ctx.sides.defencePoint(faction) ?? (orders.stance === 'auto' ? ctx.commander.watch.meetPoint(faction) : null));
          // King of the hill: a team holding the hill keeps its army round it between attacks.
          const hill = naval || orders.rally || defend ? null : hillOf(ctx);
          if (hill && ctx.sides.allied(hill.owner, faction)) {
            patrol(mover, t, hill, ai.squad, world.time, ai.rallyOffsetX * 0.4, ai.rallyOffsetZ * 0.4);
            continue;
          }
          if (!orders.rally && outpost && holdsOutposts(ai.squad, armies.outpostHold) && !ctx.sides.underAttack(faction)) {
            if (ours) patrol(mover, t, outpost, ai.squad, world.time, ai.rallyOffsetX * 0.4, ai.rallyOffsetZ * 0.4);
            else {
              const p = patrolPoint(outpost, ai.squad, world.time);
              moveTo(mover, t, p.x + ai.rallyOffsetX * 0.4, p.z + ai.rallyOffsetZ * 0.4, outpost.x, outpost.z);
            }
            continue;
          }
          const rally = orders.rally ?? defend ?? (target >= 0 ? ctx.lanes.rally(faction, target, ai.lane) : home);
          const facing = defend?.face ?? (target >= 0 ? ctx.field.baseSites[target] : { x: 0, z: 0 });
          // Infantry squads man the trenches their engineers dug near the rally point (see commander/engineers.ts).
          if (def?.class === 'infantry' && !orders.rally && !defend) {
            const trenches = ctx.commander.engineers.trenchesNear(faction, rally.x, rally.z, TRENCH_MUSTER);
            const place = trenches.length > 0 ? trenchPlace(manned, trenches, ai.squad, e) : null;
            if (place) {
              const { x, z } = place;
              // Right into the trench, not just near it.
              const there = D.hypot(x - t.x, z - t.z) < 0.5;
              mover.targetX = there ? null : x;
              mover.targetZ = there ? null : z;
              mover.faceX = facing.x;
              mover.faceZ = facing.z;
              continue;
            }
          }
          const { x: rx, z: rz } = spread(ctx.navs.for(mover.move), rally, ai.rallyOffsetX, ai.rallyOffsetZ, RALLY_SPREAD);
          // Hold near the rally point facing the next enemy; small tolerance so units settle rather than jostle.
          moveTo(mover, t, rx, rz, facing.x, facing.z);
          continue;
        }

        // On an attack, flak keeps over whatever of ours the enemy's aircraft are after, and escorts stay round the super unit.
        if (job?.kind === 'cover') {
          moveTo(mover, t, job.x + ai.rallyOffsetX * 0.5, job.z + ai.rallyOffsetZ * 0.5, job.x, job.z);
          continue;
        }
        if (job?.kind === 'escort' && job.lead !== null && world.isAlive(job.lead)) {
          const lt = world.req(job.lead, Transform);
          moveTo(mover, t, lt.x + job.x, lt.z + job.z, lt.x + D.cos(lt.heading) * 10, lt.z - D.sin(lt.heading) * 10);
          continue;
        }

        // King of the hill: attacks are for the hill. Into its ring to take it, or round it to hold it.
        const hill = naval || orders.rally ? null : hillOf(ctx);
        if (hill) {
          const p = patrolPoint(hill, ai.squad, world.time);
          if (ctx.sides.allied(hill.owner, faction)) {
            patrol(mover, t, hill, ai.squad, world.time, ai.rallyOffsetX * 0.4, ai.rallyOffsetZ * 0.4);
          } else {
            mover.targetX = hill.x + (p.x - hill.x) * 0.5 + ai.rallyOffsetX * 0.3;
            mover.targetZ = hill.z + (p.z - hill.z) * 0.5 + ai.rallyOffsetZ * 0.3;
            mover.faceX = hill.x;
            mover.faceZ = hill.z;
          }
          continue;
        }

        // An outpost on the way that isn't ours gets taken before the march goes on.
        if (outpost && !ours && ctx.lanes.progress(faction, target, t.x, t.z) < ctx.lanes.progress(faction, target, outpost.x, outpost.z) + 0.05) {
          const p = patrolPoint(outpost, ai.squad, world.time);
          const k = 0.5; // inside the capture ring, not on its edge
          mover.targetX = outpost.x + (p.x - outpost.x) * k + ai.rallyOffsetX * 0.3;
          mover.targetZ = outpost.z + (p.z - outpost.z) * k + ai.rallyOffsetZ * 0.3;
          mover.faceX = outpost.x;
          mover.faceZ = outpost.z;
          continue;
        }

        // Going round ground that's dangerous to this squad, if the Commander says so (see commander/threats.ts).
        const detour = !naval && orders.stance === 'auto' && !orders.rally ? ctx.commander.avoidance.detourFor(ai.squad) : undefined;
        if (detour) {
          mover.targetX = detour.x + ai.rallyOffsetX * 0.6;
          mover.targetZ = detour.z + ai.rallyOffsetZ * 0.6;
          mover.faceX = mover.targetX;
          mover.faceZ = mover.targetZ;
          continue;
        }

        // A tactics sheet's spearhead leads the attack: the rest keep a little way behind it (see commander/spearheads.ts).
        if (!naval && !MOVE_RULES[mover.move].flies && orders.stance === 'auto' && !orders.rally && ctx.commander.spearheads.holdsBack(faction, ai.squad, ctx.lanes.progress(faction, target, t.x, t.z))) {
          mover.targetX = null;
          mover.targetZ = null;
          mover.faceX = ai.objectiveX;
          mover.faceZ = ai.objectiveZ;
          continue;
        }

        // March down the lane, then into the enemy base.
        if (!naval) ai.lanePassed = ctx.lanes.nextIndex(faction, target, ai.lane, t.x, t.z, ai.lanePassed);
        const waypoint = naval ? null : ctx.lanes.nextWaypoint(faction, target, ai.lane, t.x, t.z, ai.lanePassed);
        if (waypoint) {
          // Squads spread out a little around the waypoint rather than queueing for one spot (on dry ground: see spread).
          const at = naval || MOVE_RULES[mover.move].flies ? { x: waypoint.x + ai.rallyOffsetX * 0.6, z: waypoint.z + ai.rallyOffsetZ * 0.6 } : spread(ctx.navs.for(mover.move), waypoint, ai.rallyOffsetX, ai.rallyOffsetZ, WAYPOINT_SPREAD);
          mover.targetX = at.x;
          mover.targetZ = at.z;
          mover.faceX = mover.targetX;
          mover.faceZ = mover.targetZ;
          continue;
        }
        if (D.hypot(ai.objectiveX - t.x, ai.objectiveZ - t.z) < 3) {
          // Reached the objective: pick another spot in the enemy base.
          const next = objectiveIn(ctx, target);
          ai.objectiveX = next.x;
          ai.objectiveZ = next.z;
        }
        mover.targetX = ai.objectiveX;
        mover.targetZ = ai.objectiveZ;
        mover.faceX = ai.objectiveX;
        mover.faceZ = ai.objectiveZ;
      }
    },
  };
}

/** A unit hit by a boat in the last this many seconds answers it (see answerBoat)... */
const BOAT_MEMORY = 6;
/** ...if a boat is within this of it, and it's no more than this many steps from having the boat in range. */
const BOAT_REACH = 28;
const BOAT_STEP = 9;

/**
 * A land unit being shelled by a boat just out of its reach goes to the water's edge, to where it has the boat
 * in range, and shoots back (targeting picks the boat once it's in reach). Boats shell from just off the shore at
 * the end of their range, so a tank a few steps back from the water would otherwise stand and take it. Not when
 * it's already fighting something in range, or the boat is far out, or there's no dry ground near enough.
 */
function answerBoat(world: World, ctx: SimContext, e: Entity, armed: Armed, mover: Mover, t: Transform): { x: number; z: number; faceX: number; faceZ: number } | null {
  const h = world.get(e, Health);
  const by = h?.lastHit;
  if (!h || !by || world.time - h.hurtAt > BOAT_MEMORY || ctx.units[by.source as keyof typeof ctx.units]?.move !== 'naval') return null;
  if (armed.target !== null && world.isAlive(armed.target) && world.has(armed.target, Transform) && distanceToTarget(world, e, armed.target) <= effectiveRange(world, e, armed, armed.target)) return null;
  // The nearest of that side's boats.
  let boat: Entity | null = null;
  let best = BOAT_REACH * BOAT_REACH;
  ctx.grid.forEachNear(t.x, t.z, BOAT_REACH, (other, d2) => {
    if (d2 >= best || world.get(other, Faction)?.id !== by.faction || world.get(other, Mover)?.move !== 'naval' || !world.has(other, Targetable)) return;
    best = d2;
    boat = other;
  });
  if (boat === null) return null;
  const bt = world.req(boat as Entity, Transform);
  const range = effectiveRange(world, e, armed, boat);
  const d = D.hypot(bt.x - t.x, bt.z - t.z);
  if (d <= range - 0.5) return null;
  const step = d - (range - 1.5);
  if (step > BOAT_STEP) return null;
  // Toward the boat, back off the water onto dry ground it can stand on.
  const nav = ctx.navs.for(mover.move);
  const ux = (bt.x - t.x) / d;
  const uz = (bt.z - t.z) / d;
  for (let k = step; k >= 0; k -= 0.75) {
    const x = t.x + ux * k;
    const z = t.z + uz * k;
    if (!nav.terrainAllowsAt(x, z) || ctx.field.isWater(x, z)) continue;
    if (D.hypot(bt.x - x, bt.z - z) > range + 0.5) return null;
    return { x, z, faceX: bt.x, faceZ: bt.z };
  }
  return null;
}

/** How close a plane gets to its target before it pulls through, and how far past it it flies before coming round. */
const RUN_CLOSE = 3;
const RUN_EXTEND = 10;

/**
 * A plane's attack run (see UnitDef.fixedWing): straight at the target,
 * guns or bombs on it as it lines up, on over it and out the other side,
 * then round for another pass. The turn is the plane's own (see cruise in movement.ts).
 */
function attackRun(ai: Ai, mover: Mover, t: Transform, tt: Transform, time: number): void {
  if (ai.runUntil !== undefined && time < ai.runUntil) {
    mover.targetX = ai.runX!;
    mover.targetZ = ai.runZ!;
    return;
  }
  if (D.hypot(tt.x - t.x, tt.z - t.z) < RUN_CLOSE) {
    ai.runX = t.x + D.cos(t.heading) * RUN_EXTEND;
    ai.runZ = t.z - D.sin(t.heading) * RUN_EXTEND;
    ai.runUntil = time + RUN_EXTEND / Math.max(1, mover.speed);
    mover.targetX = ai.runX;
    mover.targetZ = ai.runZ;
    return;
  }
  mover.targetX = tt.x;
  mover.targetZ = tt.z;
}

/** How near the pad counts as on it (and see REARM_TIME, how long loading takes). */
const PAD_REACH = 3;

/**
 * Back to the nearest of its side's (finished) airpads, forward helipads or units that rearm
 * aircraft (UnitDef.rearms) to rearm, or to its base if it has none. Helicopters set down on the pad; planes, which can't,
 * circle low over it. Once loaded it goes back to the fight.
 */
function rearm(world: World, ctx: SimContext, e: Entity, ammo: Ammo, mover: Mover, t: Transform, faction: number): void {
  let pad: { x: number; z: number } | null = null;
  let best = Infinity;
  for (const b of world.query(Building, Transform, Faction)) {
    if (!world.req(b, Building).def.rearms || world.has(b, Construction) || world.req(b, Faction).id !== faction) continue;
    const bt = world.req(b, Transform);
    const d = D.hypot(bt.x - t.x, bt.z - t.z);
    if (d < best) {
      best = d;
      pad = { x: bt.x, z: bt.z };
    }
  }
  // A unit its side's aircraft rearm on (UnitDef.rearms, the Ironclad Sovereign) counts as a pad wherever it is.
  for (const u of world.query(Unit, Transform, Faction)) {
    if (!world.req(u, Unit).def.rearms || world.req(u, Faction).id !== faction || u === e) continue;
    const ut = world.req(u, Transform);
    const d = D.hypot(ut.x - t.x, ut.z - t.z);
    if (d < best) {
      best = d;
      pad = { x: ut.x, z: ut.z };
    }
  }
  pad ??= ctx.field.baseSites[faction] ?? { x: t.x, z: t.z };
  const g = world.get(e, GroundFollow);
  const there = D.hypot(pad.x - t.x, pad.z - t.z) < (mover.cruise ? PAD_REACH * 4 : PAD_REACH);
  mover.targetX = there ? null : pad.x;
  mover.targetZ = there ? null : pad.z;
  mover.faceX = pad.x;
  mover.faceZ = pad.z;
  if (mover.cruise) {
    mover.loiterX = pad.x;
    mover.loiterZ = pad.z;
  }
  if (g) g.landing = there;
  if (!there) return;
  ammo.readyAt ??= world.time + REARM_TIME;
  if (world.time < ammo.readyAt) return;
  ammo.left = ammo.max;
  ammo.rearming = false;
  // A dropship takes its next squad aboard here (UnitDef.carries.home), unless the fight is close
  // enough to walk to: then it goes out empty and fights with its own gun (see carriers.ts).
  const carrier = world.get(e, Carrier);
  if (carrier && world.get(e, Unit)?.def.carries?.home) carrier.loaded = !fightNearHome(world, ctx, faction, pad.x, pad.z);
  ammo.readyAt = null;
  if (g) g.landing = false;
}

/** The closest enemy unit (not building) within `range`, if any; with `ground`, not counting aircraft. */
function nearestEnemyUnit(world: World, ctx: SimContext, e: Entity, faction: number, range: number, ground = false): Entity | null {
  if (range <= 0) return null;
  const t = world.req(e, Transform);
  let best: Entity | null = null;
  let bestD2 = range * range;
  ctx.grid.forEachNear(t.x, t.z, range, (other, d2) => {
    if (d2 >= bestD2 || world.get(other, Targetable)?.kind !== 'unit') return;
    if (!ctx.sides.hostile(faction, world.req(other, Faction).id)) return;
    if (ground) {
      const m = world.get(other, Mover);
      if (m && MOVE_RULES[m.move].flies) return;
    }
    best = other;
    bestD2 = d2;
  });
  return best;
}

/** Whether a unit leads the fighting (frontline role, and not an outpost's guard). */
/** Whether an allied ground unit of the frontline (not a flier, not a guard) is a fighting unit of `faction`'s team. */
function groundFront(world: World, ctx: SimContext, faction: number, other: Entity): boolean {
  if (!isFrontline(world, other) || !world.has(other, Ai)) return false;
  const m = world.get(other, Mover);
  return m !== undefined && !MOVE_RULES[m.move].flies && ctx.sides.allied(faction, world.req(other, Faction).id);
}

/** Whether any of `faction`'s team's ground frontline is within `range` of a spot (see UnitDef.keepsUp). */
function armyNear(world: World, ctx: SimContext, faction: number, at: { x: number; z: number }, range: number): boolean {
  let found = false;
  ctx.grid.forEachNear(at.x, at.z, range, (other, d2) => {
    if (!found && d2 < range * range && groundFront(world, ctx, faction, other)) found = true;
  });
  return found;
}

/** Whether a unit is a spotter (UnitDef.spots, DoctrineDef.spotters) on `faction`'s team. */
function isSpotter(world: World, ctx: SimContext, faction: number, other: Entity): boolean {
  const def = world.get(other, Unit)?.def;
  const f = world.get(other, Faction)?.id;
  if (!def || f === undefined || f < 0 || !ctx.sides.allied(faction, f) || def.category === 'air') return false;
  return !!(def.spots || doctrineOf(ctx, f).spotters?.[def.id as UnitId]);
}

/**
 * The spotter a sniper drone (UnitDef.hangs) should hang behind: of its team's spotters on the ground, the one
 * the fewest of its side's other drones have taken, the nearest of those. Null with no spotter alive.
 */
function claimSpotter(world: World, ctx: SimContext, e: Entity, faction: number): Entity | null {
  const t = world.req(e, Transform);
  const taken = new Map<Entity, number>();
  const spotters: Entity[] = [];
  for (const other of world.query(Unit, Ai, Transform)) {
    if (other === e) continue;
    if (isSpotter(world, ctx, faction, other)) spotters.push(other);
    else if (world.get(other, Unit)!.def.hangs && world.get(other, Faction)?.id === faction) {
      const mark = world.get(other, Ai)!.escort;
      if (mark !== null) taken.set(mark, (taken.get(mark) ?? 0) + 1);
    }
  }
  let best: Entity | null = null;
  let bestScore = Infinity;
  for (const s of spotters) {
    const st = world.req(s, Transform);
    // Each drone already over a spotter counts as this much distance against it.
    const score = (taken.get(s) ?? 0) * 1000 + D.hypot(st.x - t.x, st.z - t.z);
    if (score < bestScore) {
      best = s;
      bestScore = score;
    }
  }
  return best;
}

/** The nearest of its team's ground frontline to a unit, however far off (see UnitDef.keepsUp). */
function armyLead(world: World, ctx: SimContext, e: Entity, faction: number): Entity | null {
  const t = world.req(e, Transform);
  let best: Entity | null = null;
  let bestD2 = Infinity;
  for (const other of world.query(Unit, Ai, Transform)) {
    if (other === e || !groundFront(world, ctx, faction, other)) continue;
    const ot = world.req(other, Transform);
    const d2 = D.sq(ot.x - t.x) + D.sq(ot.z - t.z);
    if (d2 < bestD2) {
      best = other;
      bestD2 = d2;
    }
  }
  return best;
}

function isFrontline(world: World, e: Entity): boolean {
  return world.get(e, Unit)?.def.role === 'frontline' && !world.has(e, Guard);
}

/** How far a supply truck will go for a gun, and how much a gun's distance counts against its need. */
const SUPPLY_REACH = 90;
const SUPPLY_DISTANCE = 120;
/** Extra cost of a gun another truck is already following, so the trucks spread over the army. */
const SUPPLY_TAKEN = 0.35;

/**
 * For a supply truck: the allied unit with a magazine (UnitDef.magazine)
 * that most needs it, wherever it is: emptiest first, nearer breaking ties,
 * and one another truck isn't already looking after. So the trucks follow
 * the guns onto whichever lane they took, and each truck works a different
 * part of the army.
 */
function neediestGun(world: World, e: Entity, faction: number): Entity | null {
  const t = world.req(e, Transform);
  const kind = world.req(e, Unit).def.id;
  const taken = new Set<Entity>();
  for (const other of world.query(Cargo, Ai, Faction)) {
    if (other === e || world.req(other, Faction).id !== faction || world.get(other, Unit)?.def.id !== kind) continue;
    const lead = world.req(other, Ai).escort;
    if (lead !== null) taken.add(lead);
  }
  let best: Entity | null = null;
  let bestScore = Infinity;
  for (const other of world.query(Magazine, Transform, Faction)) {
    if (world.req(other, Faction).id !== faction || world.has(other, Guard)) continue;
    const ot = world.req(other, Transform);
    const d = D.hypot(ot.x - t.x, ot.z - t.z);
    if (d > SUPPLY_REACH) continue;
    const m = world.req(other, Magazine);
    const score = m.left / m.max + d / SUPPLY_DISTANCE + (taken.has(other) ? SUPPLY_TAKEN : 0);
    if (score < bestScore) {
      best = other;
      bestScore = score;
    }
  }
  return best;
}

/** The closest living frontline unit of `e`'s own squad within ESCORT_RANGE (a banner bearer's squad; see UnitDef.escorts). */
function squadLead(world: World, ctx: SimContext, e: Entity, squad: number): Entity | null {
  const t = world.req(e, Transform);
  let best: Entity | null = null;
  let bestD2 = ESCORT_RANGE * ESCORT_RANGE;
  ctx.grid.forEachNear(t.x, t.z, ESCORT_RANGE, (other, d2) => {
    if (other === e || d2 >= bestD2 || world.get(other, Ai)?.squad !== squad || !isFrontline(world, other)) return;
    best = other;
    bestD2 = d2;
  });
  return best;
}

/**
 * The closest allied frontline unit within ESCORT_RANGE, if any. `alone`:
 * the closest one no other unit of `e`'s kind is following (UnitDef.escorts),
 * or failing that the closest one anyway. `follows`: allies of these kinds
 * (any role) come first, and frontline ones only when none is near.
 */
function nearestFrontline(world: World, ctx: SimContext, e: Entity, faction: number, alone = false, follows?: string[]): Entity | null {
  const t = world.req(e, Transform);
  let taken: Set<Entity> | null = null;
  if (alone) {
    const kind = world.req(e, Unit).def.id;
    const seen = new Set<Entity>();
    ctx.grid.forEachNear(t.x, t.z, ESCORT_RANGE * 2, (other) => {
      if (other === e || world.get(other, Unit)?.def.id !== kind) return;
      const lead = world.get(other, Ai)?.escort;
      if (lead !== null && lead !== undefined) seen.add(lead);
    });
    taken = seen;
  }
  let best: Entity | null = null;
  let fallback: Entity | null = null;
  let bestD2 = ESCORT_RANGE * ESCORT_RANGE;
  let fallbackD2 = bestD2;
  // Only a lead it can keep up with. A spider or a wading walker crosses a channel (or scales a
  // cliff) a truck can't, and would draw it to the water's edge to pile up there with the rest of
  // its kind: one that can go where this can't is only followed while it's well clear of any such ground.
  const move = world.get(e, Mover)?.move;
  const grid = move && !MOVE_RULES[move].flies ? ctx.navs.for(move) : null;
  let preferred: Entity | null = null;
  let preferredD2 = ESCORT_RANGE * ESCORT_RANGE * 4;
  if (follows) {
    ctx.grid.forEachNear(t.x, t.z, ESCORT_RANGE * 2, (other, d2) => {
      if (other === e || d2 >= preferredD2 || taken?.has(other)) return;
      const kind = world.get(other, Unit)?.def.id;
      if (!kind || !follows.includes(kind) || !ctx.sides.allied(faction, world.req(other, Faction).id)) return;
      preferred = other;
      preferredD2 = d2;
    });
    if (preferred !== null) return preferred;
  }
  ctx.grid.forEachNear(t.x, t.z, ESCORT_RANGE, (other, d2) => {
    if (other === e || d2 >= ESCORT_RANGE * ESCORT_RANGE || !isFrontline(world, other)) return;
    if (!ctx.sides.allied(faction, world.req(other, Faction).id)) return;
    if (grid && move) {
      const lead = world.get(other, Mover)?.move;
      if (lead && outreaches(lead, move)) {
        const ot = world.req(other, Transform);
        if (!grid.connected(t, ot) || !clearAround(grid, ot.x, ot.z, ESCORT_CLEAR)) return;
      }
    }
    if (taken?.has(other)) {
      if (d2 < fallbackD2) {
        fallback = other;
        fallbackD2 = d2;
      }
      return;
    }
    if (d2 < bestD2) {
      best = other;
      bestD2 = d2;
    }
  });
  return best ?? fallback;
}

/** Whether a mover of class `a` can go anywhere one of class `b` can't: deeper water, up cliffs, or into the air. */
function outreaches(a: MoveClass, b: MoveClass): boolean {
  const ra = MOVE_RULES[a];
  const rb = MOVE_RULES[b];
  return (ra.flies && !rb.flies) || ra.maxDepth > rb.maxDepth || (ra.scales && !rb.scales) || ra.climb > rb.climb || ra.climbHeight > rb.climbHeight;
}

/**
 * A unit's own spot round a squad's point: its offset from the point at the
 * first of `shares` that's ground it can stand on, else the point itself.
 * Round a rally point or waypoint by the water, a spot out in it would send
 * the unit to the nearest shore it could reach instead, and the squad would
 * line the water's edge; drawn in toward the point, it stays with the rest.
 */
function spread(grid: NavGrid, p: { x: number; z: number }, ox: number, oz: number, shares: readonly number[]): { x: number; z: number } {
  for (const k of shares) {
    const x = p.x + ox * k;
    const z = p.z + oz * k;
    if (grid.terrainAllowsAt(x, z)) return { x, z };
  }
  return { x: p.x, z: p.z };
}

/** How far out a unit's spot round its rally point and round a lane waypoint is, as shares of its offset, tried in turn (see spread). */
const RALLY_SPREAD = [1, 0.6, 0.3] as const;
const WAYPOINT_SPREAD = [0.6, 0.3] as const;

/** Whether a class can be at a point and everywhere round it out to `room` (8 points on the circle). */
function clearAround(grid: NavGrid, x: number, z: number, room: number): boolean {
  if (!grid.terrainAllowsAt(x, z)) return false;
  for (let a = 0; a < 8; a++) if (!grid.terrainAllowsAt(x + D.cos((a / 8) * Math.PI * 2) * room, z + D.sin((a / 8) * Math.PI * 2) * room)) return false;
  return true;
}

/** Whether an entity is within `range` of an outpost's post. */
function near(world: World, e: Entity, post: { x: number; z: number }, range: number): boolean {
  const t = world.req(e, Transform);
  return D.hypot(t.x - post.x, t.z - post.z) <= range;
}

/** A squad's current spot on its walk round an outpost; squads are spread round the ring. */
function patrolPoint(outpost: Outpost, squad: number, time: number): { x: number; z: number } {
  const angle = squad * 2.399 + time * PATROL_SPEED;
  return { x: outpost.x + D.cos(angle) * PATROL_RADIUS, z: outpost.z + D.sin(angle) * PATROL_RADIUS };
}

/** Seconds ahead round the circle a patrolling unit steers for, so its goal stays well ahead of it. */
const PATROL_LEAD = 8;
/** How far ahead that is, round the circle. */
const PATROL_AHEAD = 2 * PATROL_RADIUS * D.sin((PATROL_SPEED * PATROL_LEAD) / 2);
/** The patrol's own walking pace (its place's speed round the circle). */
const PATROL_WALK = PATROL_SPEED * PATROL_RADIUS;
/** Slowest a patroller walks while it's ahead of its place: still fast enough not to count as stuck. */
const PATROL_SLOWEST = 0.75;

/**
 * Walk an outpost's (or the hill's) perimeter, facing outward when stopped.
 * Steering for the squad's place on the circle a little ahead (not where
 * it is now), at the patrol's own pace (a little faster when it has fallen
 * behind, slower when it's ahead), keeps a unit walking smoothly round,
 * where going to its place now made it hurry there, stop, wait for the
 * place to move on, and go again. Units far from their place (on their way
 * to it, or after a fight) catch up at up to full speed.
 */
function patrol(mover: Mover, t: Transform, o: Outpost, squad: number, time: number, offX: number, offZ: number): void {
  const ahead = patrolPoint(o, squad, time + PATROL_LEAD);
  mover.targetX = ahead.x + offX;
  mover.targetZ = ahead.z + offZ;
  mover.faceX = ahead.x * 2 - o.x;
  mover.faceZ = ahead.z * 2 - o.z;
  const toGoal = D.hypot(mover.targetX - t.x, mover.targetZ - t.z);
  // Behind its place (farther from the goal than the lead), it speeds up in proportion; ahead, it slows.
  const want = PATROL_WALK * Math.max(PATROL_SLOWEST, toGoal / PATROL_AHEAD);
  if (mover.speed > 0 && want < mover.speed) mover.pace = want / mover.speed;
}

/** Head for a spot and face a point; stop when close so units settle rather than jostle. */
/**
 * A soldier's own place in one of the trenches near its rally point: each
 * trench holds two ranks, a soldier apart, and each soldier keeps to the
 * same place while it's free (picked by entity), so a squad files in along
 * the trench instead of crowding one spot. Null when they're all full.
 */
function trenchPlace(manned: Map<Earthwork, Uint8Array>, trenches: Earthwork[], squad: number, e: Entity): { x: number; z: number } | null {
  for (let n = 0; n < trenches.length; n++) {
    const w = trenches[(squad + n) % trenches.length];
    const len = D.hypot(w.bx - w.ax, w.bz - w.az);
    const perRank = Math.max(1, Math.floor(len / TRENCH_ROOM));
    const places = perRank * 2;
    let taken = manned.get(w);
    if (!taken) manned.set(w, (taken = new Uint8Array(places)));
    for (let p = 0; p < places; p++) {
      const k = (e * 7 + p) % places;
      if (taken[k]) continue;
      taken[k] = 1;
      const along = ((k % perRank) + 0.5) / perRank;
      const rank = k < perRank ? -TRENCH_RANK : TRENCH_RANK;
      const ux = (w.bx - w.ax) / Math.max(1e-6, len);
      const uz = (w.bz - w.az) / Math.max(1e-6, len);
      return { x: w.ax + (w.bx - w.ax) * along - uz * rank, z: w.az + (w.bz - w.az) * along + ux * rank };
    }
  }
  return null;
}

function moveTo(mover: Mover, t: Transform, x: number, z: number, faceX: number, faceZ: number, slack = 2.5): void {
  mover.faceX = faceX;
  mover.faceZ = faceZ;
  // With more slack, a unit that has stopped stays put till its spot moves a little further, so small shifts
  // in where it's told to stand don't set it shuffling back and forth.
  const close = D.hypot(x - t.x, z - t.z) < (mover.targetX === null ? slack : 2.5);
  mover.targetX = close ? null : x;
  mover.targetZ = close ? null : z;
}

/** How far off square to the target a broadside train's front and last car may lie and still count as lined up (cosine of the angle off the line to it). */
const BROADSIDE_SQUARE = 0.42;
/** How far ahead along its circle round the target a broadside train drives to come round. */
const BROADSIDE_STEP = 7;

/**
 * A long train with guns down its length (UnitDef.broadside) pulls up
 * alongside what it's fighting, so every car's guns bear: it drives round
 * the target at range until its front and its last car both lie across the
 * line to it, then stops there, side on. Round whichever way it's already
 * facing; on ground it can't drive round on, it stands where it is.
 */
function broadside(world: World, ctx: SimContext, e: Entity, mover: Mover, t: Transform, tt: Transform, reach: number): void {
  const fx = D.cos(t.heading);
  const fz = -D.sin(t.heading);
  const dx = tt.x - t.x;
  const dz = tt.z - t.z;
  const d = Math.max(1e-3, D.hypot(dx, dz));
  const segs = world.get(e, Chain)?.segs;
  const last = segs && segs.length > 0 ? world.get(segs[segs.length - 1], Transform) : undefined;
  const square = (x: number, z: number, h: number) => {
    const l = Math.max(1e-3, D.hypot(tt.x - x, tt.z - z));
    return Math.abs((D.cos(h) * (tt.x - x) - D.sin(h) * (tt.z - z)) / l) < BROADSIDE_SQUARE;
  };
  if (square(t.x, t.z, t.heading) && (!last || square(last.x, last.z, last.heading))) {
    // Lined up: stop side on, and hold the heading.
    mover.targetX = mover.targetZ = null;
    mover.faceX = t.x + fx * 10;
    mover.faceZ = t.z + fz * 10;
    return;
  }
  // Round the target the way the front already points.
  const side = fx * -dz + fz * dx >= 0 ? 1 : -1;
  const px = t.x + (-dz / d) * side * BROADSIDE_STEP;
  const pz = t.z + (dx / d) * side * BROADSIDE_STEP;
  // At range: back off from a target that's come in close, rather than circle on top of it.
  const r = Math.min(Math.max(d, reach * 0.6), reach * 0.85);
  const q = Math.max(1e-3, D.hypot(px - tt.x, pz - tt.z));
  const ox = tt.x + ((px - tt.x) / q) * r;
  const oz = tt.z + ((pz - tt.z) / q) * r;
  if (sweepable(ctx, mover.move, t, ox, oz)) {
    mover.targetX = ox;
    mover.targetZ = oz;
    mover.faceX = ox;
    mover.faceZ = oz;
  } else mover.targetX = mover.targetZ = null;
}

/**
 * Whether a long creature (UnitDef.circles) sweeps round what it's fighting
 * to the spot (ox, oz) on its circle, or stands and fights like anything
 * else: only while it has at least half its segments (a short one has few
 * guns down its body to bring to bear, and only wheels about), and only on
 * gentle ground it can stand on there, so it doesn't writhe up and down a
 * slope with its body folding behind it.
 */
function sweeps(world: World, ctx: SimContext, e: Entity, move: MoveClass, t: { x: number; z: number }, ox: number, oz: number): boolean {
  const def = world.get(e, Unit)?.def;
  const segs = world.get(e, Chain)?.segs.length ?? 0;
  if (!def?.chain || segs * 2 < (def.chain.count ?? 0)) return false;
  return sweepable(ctx, move, t, ox, oz);
}

/** Whether the ground from `t` to (ox, oz) is gentle enough to drive a long body round on (see sweeps). */
/** Whether a unit is quicker than its target, so backing off from it gains ground (not from a building or anything else that can't follow). */
function outpaces(world: World, mover: Mover, target: Entity, by: number): boolean {
  const other = world.get(target, Mover);
  return other !== undefined && mover.speed > other.speed * by;
}

function sweepable(ctx: SimContext, move: MoveClass, t: { x: number; z: number }, ox: number, oz: number): boolean {
  const f = ctx.field;
  if (f.slopeAt(t.x, t.z) > SWEEP_SLOPE || f.slopeAt(ox, oz) > SWEEP_SLOPE) return false;
  if (Math.abs(f.heightAt(ox, oz) - f.heightAt(t.x, t.z)) > SWEEP_SLOPE * D.hypot(ox - t.x, oz - t.z)) return false;
  return ctx.navs.for(move).fitsAt(ox, oz, 1);
}
