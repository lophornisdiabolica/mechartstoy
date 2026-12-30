import { Entity, World } from '../../core/ecs';
import { MoveClass } from '../../world/moveClasses';
import { Ai, Armed, Faction, Guard, Health, Mover, Transform, Unit } from '../components';
import { fightingStrength } from '../offensive';
import type { UnitDef, WeaponDef } from '../units';

/*
 * The Commander's roster: every army unit in the battle, read once per
 * Commander refresh, for the jobs that pick squads (task forces, hunts, the
 * home watch, the reserve and flank, charges). Each of those used to walk
 * the world for itself; now they each fold these members into the squad
 * facts they need (see their squadsOf), so a unit's fighting strength is
 * worked out once a refresh, and anything that leans which squads a job
 * takes (the tactics sheet, see tactics.ts and the role tactics plan) has one place to read them from.
 *
 * Outpost guards and units of no side (garrisons) aren't on it. Engineers
 * and Nomad's crawlers are, flagged, since jobs differ on whether they count.
 */

/** One unit on the roster, as the Commander sees it. */
export interface Member {
  e: Entity;
  side: number;
  squad: number;
  x: number;
  z: number;
  def: UnitDef;
  /** How it moves now (a Pivot unit's shape decides), or its def's if it has no Mover. */
  move: MoveClass;
  /** Its Mover's speed, or null with no Mover. */
  speed: number | null;
  /** Its main weapon, if any. */
  weapon: WeaponDef | null;
  /** Whether it has Health (every unit should). */
  health: boolean;
  /** Its fighting strength (see offensive.ts). */
  strength: number;
}

export class Roster {
  /** This refresh's members, in a fixed order. */
  members: Member[] = [];
  /** Whether any member's main weapon is melee (most battles have none). */
  melee = false;

  update(world: World): void {
    this.members = [];
    this.melee = false;
    for (const e of world.query(Ai, Unit, Faction, Transform)) {
      if (world.has(e, Guard)) continue;
      const side = world.req(e, Faction).id;
      if (side < 0) continue;
      const def = world.req(e, Unit).def;
      const t = world.req(e, Transform);
      const mover = world.get(e, Mover);
      const weapon = world.get(e, Armed)?.weapon ?? null;
      const health = world.has(e, Health);
      if (weapon?.melee) this.melee = true;
      this.members.push({
        e,
        side,
        squad: world.req(e, Ai).squad,
        x: t.x,
        z: t.z,
        def,
        move: mover?.move ?? def.move,
        speed: mover ? mover.speed : null,
        weapon,
        health,
        strength: fightingStrength(world, e),
      });
    }
  }
}
