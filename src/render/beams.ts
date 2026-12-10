import * as THREE from 'three';
import { Armed, Arsenal, Faction, Health, Transform } from '../game/components';
import { Game } from '../game/game';
import { beamHeat, RAMP_GLOW } from '../game/beams';
import { aimPoint, elevationFor, mountFor, weaponMuzzle } from '../game/lineOfFire';
import { factionColors } from './models';

/*
 * Lumen's beams, drawn as one steady beam from the muzzle to whatever the
 * weapon is held on (see game/beams.ts), instead of the separate pulses the
 * sim fires: each pulse's shot (a 'ray' projectile) is invisible, and while
 * the weapon keeps firing at the same target the beam stays lit, growing
 * thicker and brighter as it heats. A bright core inside a soft glow, and a
 * glowing spot where it lands. It goes out as soon as the weapon stops
 * firing at that target. Each side's beams take the colour of its hulls,
 * kept pale, and a beam is only drawn while the barrel (or dish) points
 * near its target, so it never leaves a muzzle sideways.
 *
 * Reads Armed (heldOn, heldSince, firedAt, aim, elev), which the worker's
 * mirror copies.
 */

/** Seconds past a weapon's cooldown that its beam stays lit with no new pulse. */
const LINGER = 0.25;
/** The core's and glow's radius for a cold beam, per unit of the weapon's damage scale (see width()). */
const CORE = 0.03;
const GLOW = 2;
/** Beams drawn at once, at most. */
const MOST = 256;
/** How far off the barrel's line (radians, across and up) a beam's target can be and still be drawn. */
const OFF_LINE = 0.3;
/** How much of the side's hull colour goes into the core and the glow (the rest is white). */
const CORE_TINT = 0.3;
const GLOW_TINT = 0.75;

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _d = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _m = new THREE.Matrix4();
const _up = new THREE.Vector3(0, 1, 0);
const _hull = new THREE.Color();
const _c = new THREE.Color();
const _white = new THREE.Color(1, 1, 1);

/** How wide a weapon's beam is drawn: heavier beams are wider. */
function width(damage: number): number {
  return Math.min(4, 0.7 + damage / 10);
}

export class Beams {
  readonly root = new THREE.Group();
  private core: THREE.InstancedMesh;
  private glow: THREE.InstancedMesh;
  private spot: THREE.InstancedMesh;

  constructor(private game: Game) {
    const tube = new THREE.CylinderGeometry(1, 1, 1, 8, 1, true);
    tube.translate(0, 0.5, 0);
    const material = (color: number, opacity: number) =>
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false });
    // Kept soft, so a beam doesn't draw the eye harder than other guns' fire.
    this.core = new THREE.InstancedMesh(tube, material(0xffffff, 0.55), MOST);
    this.glow = new THREE.InstancedMesh(tube, material(0xffffff, 0.14), MOST);
    this.spot = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 8), material(0xffffff, 0.35), MOST);
    for (const m of [this.core, this.glow, this.spot]) {
      m.setColorAt(0, new THREE.Color(1, 1, 1));
      m.frustumCulled = false;
      m.count = 0;
      this.root.add(m);
    }
  }

  update(): void {
    const world = this.game.world;
    const now = world.time;
    let n = 0;
    const draw = (e: number, armed: Armed) => {
      const w = armed.weapon;
      if (!w.ramps || n >= MOST) return;
      const target = armed.heldOn;
      if (target == null || now - armed.firedAt > w.cooldown + LINGER) return;
      if (!world.isAlive(target) || !world.has(target, Transform) || (world.get(target, Health)?.hp ?? 1) <= 0) return;
      // Only while the barrel points near it: a turret swinging off between pulses puts its beam out.
      const t = world.req(e, Transform);
      const tt = world.req(target, Transform);
      const yaw = Math.atan2(-(tt.z - t.z), tt.x - t.x);
      if (Math.abs(Math.atan2(Math.sin(yaw - armed.aim), Math.cos(yaw - armed.aim))) > OFF_LINE) return;
      const mount = mountFor(world, e, armed);
      if (mount?.pivot && mount.elev && Math.abs(elevationFor(world, e, mount, armed, armed.aim, target).elev - armed.elev) > OFF_LINE) return;
      const from = weaponMuzzle(world, e, armed, armed.aim, armed.elev, 0);
      const to = aimPoint(world, target);
      _a.set(from.x, from.y, from.z);
      _b.set(to.x, to.y, to.z);
      _d.subVectors(_b, _a);
      const length = _d.length();
      if (length < 0.1) return;
      _q.setFromUnitVectors(_up, _d.divideScalar(length));
      const heat = beamHeat(armed, w, now);
      // A slight shimmer, so a held beam reads as alive rather than a stick.
      const shimmer = 1 + 0.08 * Math.sin(now * 40 + e * 1.7);
      const r = CORE * width(w.damage) * (1 + RAMP_GLOW * heat) * shimmer;
      _m.compose(_a, _q, _s.set(r, length, r));
      this.core.setMatrixAt(n, _m);
      _m.compose(_a, _q, _s.set(r * GLOW, length, r * GLOW));
      this.glow.setMatrixAt(n, _m);
      const spot = r * (3 + 2 * heat);
      _m.compose(_b, _q, _s.set(spot, spot, spot));
      this.spot.setMatrixAt(n, _m);
      const hull = _hull.setHex(factionColors(world.get(e, Faction)?.id ?? -1).primary);
      this.core.setColorAt(n, _c.copy(_white).lerp(hull, CORE_TINT));
      this.glow.setColorAt(n, _c.copy(_white).lerp(hull, GLOW_TINT));
      this.spot.setColorAt(n, _c.copy(_white).lerp(hull, GLOW_TINT));
      n++;
    };
    for (const e of world.query(Armed, Transform)) {
      draw(e, world.req(e, Armed));
      const arsenal = world.get(e, Arsenal);
      if (arsenal) for (const a of arsenal.arms) draw(e, a);
    }
    for (const m of [this.core, this.glow, this.spot]) {
      m.count = n;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
  }

  dispose(): void {
    for (const m of [this.core, this.glow, this.spot]) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  }
}
