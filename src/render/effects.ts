import * as THREE from 'three';
import { uploadInstances } from './upload';
import { Entity } from '../core/ecs';
import { EventBus } from '../core/events';
import { GameEvents } from '../game/context';
import { ProjectileKind } from '../game/units';
import { Battlefield } from '../world/battlefield';

/**
 * Purely visual effects driven by game events: muzzle flashes, impacts,
 * explosions, smoke and burning wrecks. Nothing here affects the simulation,
 * so it can use Math.random freely.
 */

interface ParticleSpec {
  x: number;
  y: number;
  z: number;
  vx?: number;
  vy?: number;
  vz?: number;
  life: number;
  size: number;
  /** Size at end of life (defaults to 0). */
  endSize?: number;
  color: THREE.ColorRepresentation;
  /** Colour at end of life; for additive particles black means fully faded. */
  endColor?: THREE.ColorRepresentation;
  gravity?: number;
  drag?: number;
}

/** Fixed-capacity particle pool drawn as one InstancedMesh. */
class ParticlePool {
  readonly mesh: THREE.InstancedMesh;
  private count = 0;
  private readonly pos: Float32Array;
  private readonly vel: Float32Array;
  private readonly data: Float32Array; // age, life, size, endSize, gravity, drag
  private readonly col: Float32Array; // start rgb, end rgb
  private readonly dummy = new THREE.Object3D();
  private readonly tmp = new THREE.Color();

  constructor(
    geometry: THREE.BufferGeometry,
    material: THREE.Material,
    private readonly capacity: number,
    private readonly field: Battlefield,
    /** Tumble each particle (blobs, debris); off for shapes that must stay level, like shock rings. */
    private readonly tumble = true,
  ) {
    this.mesh = new THREE.InstancedMesh(geometry, material, capacity);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.setColorAt(0, new THREE.Color());
    this.pos = new Float32Array(capacity * 3);
    this.vel = new Float32Array(capacity * 3);
    this.data = new Float32Array(capacity * 6);
    this.col = new Float32Array(capacity * 6);
  }

  spawn(p: ParticleSpec): void {
    // When full, overwrite a random particle rather than dropping the newest.
    const i = this.count < this.capacity ? this.count++ : Math.floor(Math.random() * this.capacity);
    this.pos.set([p.x, p.y, p.z], i * 3);
    this.vel.set([p.vx ?? 0, p.vy ?? 0, p.vz ?? 0], i * 3);
    this.data.set([0, p.life, p.size, p.endSize ?? 0, p.gravity ?? 0, p.drag ?? 0], i * 6);
    const c0 = this.tmp.set(p.color);
    this.col.set([c0.r, c0.g, c0.b], i * 6);
    const c1 = this.tmp.set(p.endColor ?? p.color);
    this.col.set([c1.r, c1.g, c1.b], i * 6 + 3);
  }

  update(dt: number): void {
    let i = 0;
    while (i < this.count) {
      const d = i * 6;
      this.data[d] += dt;
      if (this.data[d] >= this.data[d + 1]) {
        this.swapRemove(i);
        continue;
      }
      const p = i * 3;
      const drag = Math.max(0, 1 - this.data[d + 5] * dt);
      this.vel[p] *= drag;
      this.vel[p + 1] = this.vel[p + 1] * drag - this.data[d + 4] * dt;
      this.vel[p + 2] *= drag;
      this.pos[p] += this.vel[p] * dt;
      this.pos[p + 1] += this.vel[p + 1] * dt;
      this.pos[p + 2] += this.vel[p + 2] * dt;
      // Heavy particles (debris) come to rest on the ground.
      if (this.data[d + 4] > 0) {
        const ground = this.field.surfaceAt(this.pos[p], this.pos[p + 2]);
        if (this.pos[p + 1] < ground) {
          this.pos[p + 1] = ground;
          this.vel[p] *= 0.3;
          this.vel[p + 1] = 0;
          this.vel[p + 2] *= 0.3;
        }
      }
      i++;
    }
    this.writeInstances();
  }

  private writeInstances(): void {
    for (let i = 0; i < this.count; i++) {
      const d = i * 6;
      const k = this.data[d] / this.data[d + 1];
      const size = this.data[d + 2] + (this.data[d + 3] - this.data[d + 2]) * k;
      this.dummy.position.set(this.pos[i * 3], this.pos[i * 3 + 1], this.pos[i * 3 + 2]);
      this.dummy.scale.setScalar(Math.max(0.0001, size));
      if (this.tumble) this.dummy.rotation.set(i * 1.3, i * 0.7, 0);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i, this.dummy.matrix);
      const c = d;
      this.tmp.setRGB(
        this.col[c] + (this.col[c + 3] - this.col[c]) * k,
        this.col[c + 1] + (this.col[c + 4] - this.col[c + 1]) * k,
        this.col[c + 2] + (this.col[c + 5] - this.col[c + 2]) * k,
      );
      this.mesh.setColorAt(i, this.tmp);
    }
    this.mesh.count = this.count;
    uploadInstances(this.mesh);
  }

  private swapRemove(i: number): void {
    const last = --this.count;
    if (i === last) return;
    this.pos.copyWithin(i * 3, last * 3, last * 3 + 3);
    this.vel.copyWithin(i * 3, last * 3, last * 3 + 3);
    this.data.copyWithin(i * 6, last * 6, last * 6 + 6);
    this.col.copyWithin(i * 6, last * 6, last * 6 + 6);
  }
}

/** Something that keeps emitting smoke and flame for a while (a burning wreck or building). */
interface Burner {
  /** Building it's attached to, so it can stop when the building falls. */
  entity?: Entity;
  x: number;
  y: number;
  z: number;
  size: number;
  until: number;
  nextPuff: number;
}

const rand = (min: number, max: number) => min + Math.random() * (max - min);

/** Splash from which a shell's landing gets the full blast (fireball, shock ring, embers): howitzers, siege mortars, bombs, mortars, the Titan's missiles. */
const BIG_SPLASH = 1.8;
/** Size from which a unit going up gets the full blast too (heavy tanks, walkers, super units). */
const BIG_WRECK = 1.6;
/** How bright an aura's pulse ring is drawn, against its colour: faint, so a field of banners doesn't flicker. */
const PULSE_DIM = 0.3;

export class Effects {
  readonly root = new THREE.Group();
  private readonly flashes: ParticlePool;
  private readonly smoke: ParticlePool;
  private readonly debris: ParticlePool;
  /** Flat rings that race out along the ground from big blasts. */
  private readonly shocks: ParticlePool;
  private readonly burners: Burner[] = [];
  private time = 0;
  /** How hard the camera should shake now (quakes, the big bomb); Stage reads it, and it dies away. */
  shake = 0;

  constructor(
    events: EventBus<GameEvents>,
    private readonly field: Battlefield,
  ) {
    this.root.name = 'effects';
    const blob = new THREE.IcosahedronGeometry(1, 0);
    this.flashes = new ParticlePool(
      blob,
      new THREE.MeshBasicMaterial({ blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }),
      1200,
      field,
    );
    this.smoke = new ParticlePool(
      blob,
      new THREE.MeshStandardMaterial({ flatShading: true, roughness: 1, transparent: true, opacity: 0.7, depthWrite: false }),
      900,
      field,
    );
    this.debris = new ParticlePool(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ flatShading: true }), 600, field);
    this.debris.mesh.castShadow = true;
    this.shocks = new ParticlePool(
      new THREE.RingGeometry(0.75, 1, 32).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, side: THREE.DoubleSide }),
      80,
      field,
      false,
    );
    this.root.add(this.smoke.mesh, this.debris.mesh, this.shocks.mesh, this.flashes.mesh);

    events.on('fired', (e) => this.muzzleFlash(e.x, e.y, e.z, e.heading, e.climb ?? 0, e.kind));
    events.on('impact', (e) => this.impact(e.x, e.y, e.z, e.kind, e.splash));
    events.on('struck', (e) => this.blow(e));
    events.on('shatter', (e) => this.shatter(e.x, e.y, e.z));
    events.on('steam', (e) => this.steam(e.x, e.y, e.z, e.size));
    events.on('cable', (e) => this.cable(e.fx, e.fy, e.fz, e.x, e.y, e.z));
    events.on('arc', (e) => this.arc(e.x, e.y, e.z));
    events.on('boarded', (e) => this.hacked(e.x, e.y, e.z, false));
    events.on('hooked', (e) => this.dust(e.x, e.y, e.z, 0.8, 3));
    events.on('welded', (e) => this.welded(e.x, e.y, e.z));
    events.on('cracked', (e) => this.cracked(e.x, e.y, e.z, e.heading, e.size));
    events.on('shotDown', (e) => this.shotDown(e.fx, e.fy, e.fz, e.x, e.y, e.z));
    events.on('dropPod', (e) => {
      if (e.landed) {
        this.dust(e.x, e.y, e.z, 1.6, 10);
        this.shocks.spawn({ x: e.x, y: e.y + 0.1, z: e.z, life: 0.4, size: 0.5, endSize: 3.2, color: 0xb0a080, endColor: 0x000000 });
      } else this.dust(e.x, e.y, e.z, 1, 6);
    });
    // A Nomad crawler unfolding into a camp, or packing up: dust kicked up all round it.
    events.on('camp', (e) => this.dust(e.x, e.y, e.z, 3, 12));
    // A shot glancing off a shield wall: a spark of struck bronze.
    events.on('blocked', (e) => this.flashes.spawn({ x: e.x, y: e.y, z: e.z, life: 0.18, size: 0.25, endSize: 0.6, color: 0xffd890, endColor: 0x000000 }));
    // A leader's aura (game/auras.ts): a faint ring in its colour running out along the ground to the aura's edge.
    // Kept dim: the marks under led units (auraMarks.ts) carry the aura, the pulse only hints at its reach.
    events.on('auraPulse', (e) => {
      const g = this.groundAt(e.x, e.z, e.y);
      const color = new THREE.Color(e.color).multiplyScalar(PULSE_DIM).getHex();
      this.shocks.spawn({ x: e.x, y: g + 0.12, z: e.z, life: 0.9, size: 1, endSize: e.radius, color, endColor: 0x000000 });
    });
    events.on('pellet', (e) => this.pellet(e.x, e.y, e.z));
    events.on('partBroke', (e) => this.partBroke(e.x, e.y, e.z));
    // A toy tipped over: a little puff of dust where it lands.
    events.on('toppled', (e) => this.dust(e.x, e.y, e.z, 0.5, 4));
    // A seed pod sprouting: leaves and earth thrown up as the thicket springs up.
    events.on('grove', (e) => {
      this.dust(e.x, e.y, e.z, e.radius, 8);
      for (let i = 0; i < 12; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = rand(0.5, 2);
        this.debris.spawn({ x: e.x, y: e.y + 0.3, z: e.z, vx: Math.cos(a) * sp, vy: rand(2, 4), vz: Math.sin(a) * sp, life: rand(0.8, 1.3), size: rand(0.08, 0.14), endSize: 0.05, color: 0x5a9a3a, gravity: 5 });
      }
    });
    // Wrecks dragged into a scrap wall: a trail of scrap skidding from the crane's heap to the wall, and dust where it piles up.
    events.on('scrapWall', (e) => {
      this.dust(e.x, e.y, e.z, 1.4, 8);
      for (let i = 0; i < 8; i++) {
        const k = i / 8;
        this.debris.spawn({ x: e.fromX + (e.x - e.fromX) * k, y: e.y + 0.3, z: e.fromZ + (e.z - e.fromZ) * k, vx: (e.x - e.fromX) * 0.4, vy: rand(1, 2), vz: (e.z - e.fromZ) * 0.4, life: rand(0.4, 0.7), size: rand(0.1, 0.2), endSize: 0.06, color: 0x5a5650, gravity: 10 });
      }
    });
    // A Hive fabricator chewing wreckage: scraps of metal flicked up round its mandibles.
    events.on('chewed', (e) => {
      for (let i = 0; i < 3; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = rand(0.6, 1.6);
        this.debris.spawn({ x: e.x + Math.cos(a) * 0.8, y: e.y + 0.4, z: e.z + Math.sin(a) * 0.8, vx: Math.cos(a) * sp, vy: rand(1.5, 3), vz: Math.sin(a) * sp, life: rand(0.5, 0.9), size: rand(0.06, 0.12), endSize: 0.04, color: 0x6b6258, gravity: 12 });
      }
    });
    events.on('hacked', (e) => this.hacked(e.x, e.y, e.z, e.back));
    events.on('shieldHit', (e) => this.flashes.spawn({ x: e.x, y: e.y, z: e.z, life: 0.25, size: 0.4, endSize: 1.4, color: 0xc8f0ff, endColor: 0x000000 }));
    events.on('unitDestroyed', (e) => (e.def.decoy ? this.fizzle(e.x, e.y, e.z, e.def.radius) : this.explosion(e.x, e.y + e.def.radius * 0.6, e.z, e.def.radius, e.def.wreckTime)));
    events.on('fizzle', (e) => this.fizzle(e.x, e.y, e.z, e.radius));
    events.on('buildingDamaged', (e) => {
      this.burners.push({ entity: e.entity, x: e.x, y: e.y + e.def.radius * 0.8, z: e.z, size: e.def.radius * 0.7, until: Infinity, nextPuff: 0 });
    });
    events.on('buildingDestroyed', (e) => {
      for (let i = this.burners.length - 1; i >= 0; i--) if (this.burners[i].entity === e.entity) this.burners.splice(i, 1);
      this.collapse(e.x, e.y, e.z, e.def.radius);
    });
    events.on('constructionStarted', (e) => this.dust(e.x, e.y, e.z, e.def.radius, 10));
    events.on('power', (e) => this.power(e));
    // A super unit's crater: earth thrown up round its rim (the blast itself is its explosion).
    events.on('crater', (e) => {
      const y = this.groundAt(e.x, e.z, this.field.seaLevel);
      this.dust(e.x, y, e.z, e.radius, 14);
      for (let i = 0; i < 14; i++) {
        const a = Math.random() * Math.PI * 2;
        const sp = rand(1.5, 3.5);
        this.debris.spawn({ x: e.x, y: y + 0.2, z: e.z, vx: Math.cos(a) * sp, vy: rand(3, 6), vz: Math.sin(a) * sp, life: rand(0.8, 1.4), size: rand(0.12, 0.24), endSize: 0.06, color: 0x5a4636, gravity: 14 });
      }
    });
    // An engineer at work on a vehicle: a few welding sparks.
    events.on('repair', (e) => {
      for (let i = 0; i < 4; i++) this.flashes.spawn({ x: e.x, y: e.y, z: e.z, vx: rand(-1.2, 1.2), vy: rand(0.5, 2), vz: rand(-1.2, 1.2), life: rand(0.15, 0.35), size: 0.12, endSize: 0.02, color: 0xfff1b0, endColor: 0xff9a30 });
    });
  }

  /** What god powers look like beyond their shells and map changes (see GameEvents.power). */
  private power(e: GameEvents['power']): void {
    const y = this.groundAt(e.x, e.z, this.field.seaLevel);
    switch (e.kind) {
      case 'quake': {
        // Dust shaken up all over, thickest in the middle, and the camera judders.
        const n = Math.min(40, Math.round(e.radius * 1.5));
        for (let i = 0; i < n; i++) {
          const a = Math.random() * Math.PI * 2;
          const r = Math.sqrt(Math.random()) * e.radius;
          const x = e.x + Math.cos(a) * r;
          const z = e.z + Math.sin(a) * r;
          this.smoke.spawn({ x, y: this.groundAt(x, z, y) + 0.2, z, vx: rand(-0.6, 0.6), vy: rand(0.6, 1.6), vz: rand(-0.6, 0.6), life: rand(1.5, 3), size: rand(0.4, 0.9), endSize: rand(1.4, 2.4), color: 0x9a8a70, endColor: 0xc8bca8, drag: 0.9 });
          if (Math.random() < 0.35) this.debris.spawn({ x, y: this.groundAt(x, z, y) + 0.1, z, vx: rand(-1.5, 1.5), vy: rand(2, 5), vz: rand(-1.5, 1.5), life: rand(0.8, 1.5), size: rand(0.1, 0.2), endSize: 0.05, color: 0x5a4636, gravity: 14 });
        }
        this.shocks.spawn({ x: e.x, y: y + 0.15, z: e.z, life: 0.5, size: 1, endSize: e.radius, color: 0x8a6a40, endColor: 0x000000 });
        this.shake = Math.max(this.shake, Math.min(1.2, 0.25 + (e.strength ?? 1) * 0.35));
        break;
      }
      case 'bigBomb':
        // The bomb's own blast is drawn by its impact; this is the rest: a towering fireball, a dust wall and a long shake.
        this.blast(e.x, y + 0.5, e.z, e.radius * 0.6);
        this.blast(e.x, y + e.radius * 0.5, e.z, e.radius * 0.45);
        this.dust(e.x, y, e.z, e.radius * 0.9, 28);
        for (let i = 0; i < 18; i++) {
          this.smoke.spawn({ x: e.x + rand(-1, 1), y: y + rand(1, e.radius), z: e.z + rand(-1, 1), vx: rand(-0.4, 0.4), vy: rand(1.5, 3), vz: rand(-0.4, 0.4), life: rand(4, 7), size: rand(1, 1.8), endSize: rand(3, 5), color: 0x3a3430, endColor: 0x8a8278, drag: 0.6 });
        }
        this.shake = Math.max(this.shake, 1.6);
        break;
      case 'bless':
      case 'curse': {
        // A ring of light (gold, or a sickly violet) rising from the side's base.
        const color = e.kind === 'bless' ? 0xffe9a0 : 0xa070ff;
        this.shocks.spawn({ x: e.x, y: y + 0.2, z: e.z, life: 1.2, size: 2, endSize: e.radius * 1.6, color, endColor: 0x000000 });
        for (let i = 0; i < 40; i++) {
          const a = (i / 40) * Math.PI * 2;
          this.flashes.spawn({ x: e.x + Math.cos(a) * e.radius * 0.7, y: y + 0.3, z: e.z + Math.sin(a) * e.radius * 0.7, vy: rand(2, 5), life: rand(1, 2), size: 0.25, endSize: 0.05, color, endColor: 0x000000 });
        }
        break;
      }
      case 'bridge':
        this.dust(e.x, y, e.z, Math.max(2, e.radius * 0.6), 16);
        break;
      case 'grow':
        for (let i = 0; i < 12; i++) {
          const a = Math.random() * Math.PI * 2;
          const r = Math.sqrt(Math.random()) * e.radius;
          const x = e.x + Math.cos(a) * r;
          const z = e.z + Math.sin(a) * r;
          this.flashes.spawn({ x, y: this.groundAt(x, z, y) + 0.4, z, vy: rand(1, 2.5), life: rand(0.6, 1.2), size: 0.18, endSize: 0.04, color: 0xb8f090, endColor: 0x000000 });
        }
        break;
    }
  }

  /**
   * A melee blow landing (see the 'struck' event): sparks thrown off the
   * way it swung (across for a swing, on through for a thrust), and a stomp
   * kicks up a ring of dust where it comes down.
   */
  private blow(e: GameEvents['struck']): void {
    const n = 5 + Math.min(6, e.hits * 2);
    for (let i = 0; i < n; i++) {
      // Across the striker's facing for a swing, along it for a thrust.
      const across = e.style === 'swing' ? (Math.random() < 0.5 ? 1 : -1) * Math.PI * 0.5 : 0;
      const a = e.heading + across + rand(-0.6, 0.6);
      const sp = rand(1.5, 4);
      this.flashes.spawn({ x: e.x, y: e.y, z: e.z, vx: Math.cos(a) * sp, vy: rand(0.5, 2.5), vz: -Math.sin(a) * sp, life: rand(0.12, 0.3), size: 0.14, endSize: 0.03, color: 0xfff4c0, endColor: 0xff8a30 });
    }
    if (e.style === 'stomp') {
      const y = this.groundAt(e.x, e.z, e.y);
      this.shocks.spawn({ x: e.x, y: y + 0.1, z: e.z, life: 0.35, size: 0.5, endSize: 3, color: 0x9a8a70, endColor: 0x000000 });
      this.dust(e.x, y, e.z, 1.5, 6);
    }
  }

  /** A mote of light drifting up from a blessed (or cursed) unit. */
  sparkle(x: number, y: number, z: number, curse: boolean): void {
    if (curse) {
      this.smoke.spawn({ x: x + rand(-0.3, 0.3), y, z: z + rand(-0.3, 0.3), vy: rand(0.4, 0.9), life: rand(0.8, 1.4), size: 0.12, endSize: 0.35, color: 0x5a3080, endColor: 0x2a2030, drag: 0.5 });
    } else {
      this.flashes.spawn({ x: x + rand(-0.35, 0.35), y, z: z + rand(-0.35, 0.35), vy: rand(1, 2), life: rand(0.5, 0.9), size: 0.12, endSize: 0.02, color: 0xffe9a0, endColor: 0x000000 });
    }
  }

  update(dt: number): void {
    if (dt <= 0) return;
    this.time += dt;
    for (let i = this.burners.length - 1; i >= 0; i--) {
      const b = this.burners[i];
      if (this.time > b.until) {
        this.burners.splice(i, 1);
        continue;
      }
      if (this.time < b.nextPuff) continue;
      b.nextPuff = this.time + rand(0.15, 0.35);
      this.smoke.spawn({
        x: b.x + rand(-0.3, 0.3) * b.size,
        y: b.y,
        z: b.z + rand(-0.3, 0.3) * b.size,
        vx: rand(0.2, 0.5),
        vy: rand(0.8, 1.4),
        vz: rand(-0.2, 0.2),
        life: rand(2.5, 4),
        size: 0.25 * b.size,
        endSize: 0.9 * b.size,
        color: 0x3a3632,
        endColor: 0x8a8580,
        drag: 0.3,
      });
      if (Math.random() < 0.6) {
        this.flashes.spawn({ x: b.x, y: b.y, z: b.z, vy: 0.8, life: 0.4, size: 0.3 * b.size, color: 0xff8a30, endColor: 0x000000 });
      }
    }
    this.shake = Math.max(0, this.shake - dt * 0.9);
    this.flashes.update(dt);
    this.shocks.update(dt);
    this.smoke.update(dt);
    this.debris.update(dt);
  }

  /** A flash just out of the muzzle, and for big guns a puff of smoke blown on along the barrel. */
  /** A harpoon's cable (see game/corsair.ts): a dark line of dots from the truck to what it holds, renewed while it holds. */
  private cable(fx: number, fy: number, fz: number, x: number, y: number, z: number): void {
    const steps = Math.max(4, Math.min(16, Math.round(Math.hypot(x - fx, z - fz) * 1.2)));
    for (let i = 0; i <= steps; i++) {
      const k = i / steps;
      // A slight sag in the middle.
      const sag = Math.sin(k * Math.PI) * 0.4;
      this.smoke.spawn({ x: fx + (x - fx) * k, y: fy + (y - fy) * k - sag, z: fz + (z - fz) * k, life: 0.3, size: 0.09, endSize: 0.09, color: 0x2a2620, endColor: 0x2a2620 });
    }
  }

  /** Where an electric bolt lands (see game/tempest.ts): a flash; the bolt itself is drawn by bolts.ts. */
  private arc(x: number, y: number, z: number): void {
    this.flashes.spawn({ x, y, z, life: 0.3, size: 0.6, endSize: 1.1, color: 0xb8e8ff, endColor: 0x000000 });
  }

  /** Where a shotgun pellet ends (see game/breacher.ts): a small spark; the streak itself is drawn by pelletTrails.ts. */
  private pellet(x: number, y: number, z: number): void {
    this.flashes.spawn({ x, y, z, life: 0.12, size: 0.16, endSize: 0.06, color: 0xffe6a0, endColor: 0x000000 });
  }

  /** A unit's part knocked out (a shield giving way, a deck or rack shot out; see game/parts.ts): a burst of sparks and grey shards of plate. */
  private partBroke(x: number, y: number, z: number): void {
    this.flashes.spawn({ x, y, z, life: 0.35, size: 0.8, endSize: 1.8, color: 0xffd890, endColor: 0x000000 });
    for (let i = 0; i < 6; i++) this.smoke.spawn({ x: x + (Math.random() - 0.5), y: y + Math.random() * 0.6, z: z + (Math.random() - 0.5), vy: 0.6, life: 0.9, size: 0.25, endSize: 0.5, color: 0x6a7080, drag: 1.5 });
  }

  /** Point defence (see game/pointDefence.ts): a flick of light from the defender to the shell, and a small puff where the shell was. */
  private shotDown(fx: number, fy: number, fz: number, x: number, y: number, z: number): void {
    const steps = 10;
    for (let i = 0; i <= steps; i++) {
      const k = i / steps;
      this.flashes.spawn({ x: fx + (x - fx) * k, y: fy + (y - fy) * k, z: fz + (z - fz) * k, life: 0.12, size: 0.22, endSize: 0.1, color: 0xfff4c8, endColor: 0x000000 });
    }
    this.flashes.spawn({ x, y, z, life: 0.25, size: 0.5, endSize: 1.2, color: 0xffe0a0, endColor: 0x000000 });
    this.smoke.spawn({ x, y, z, vy: 0.2, life: 1.2, size: 0.3, endSize: 0.9, color: 0x8a8a8a, drag: 1 });
  }

  private muzzleFlash(x: number, y: number, z: number, heading: number, climb: number, kind: ProjectileKind): void {
    const big = kind === 'shell' || kind === 'artillery';
    if (kind === 'hack') {
      this.flashes.spawn({ x, y, z, life: 0.12, size: 0.35, color: 0x6ab8aa, endColor: 0x000000 });
      return;
    }
    // Bowstrings and throwing arms don't flash.
    if (kind === 'arrow' || kind === 'spine' || kind === 'stone' || kind === 'seed' || kind === 'vine' || kind === 'scrap' || kind === 'sonic' || kind === 'dart' || kind === 'weld') return;
    if (kind === 'beam' || kind === 'frost' || kind === 'ray') {
      this.flashes.spawn({ x, y, z, life: 0.08, size: kind === 'frost' ? 0.2 : 0.4, color: kind === 'beam' ? 0xc8f0ff : kind === 'ray' ? 0xfff2c0 : 0xf0faff, endColor: 0x000000 });
      return;
    }
    const flat = Math.cos(climb);
    const dx = Math.cos(heading) * flat;
    const dy = Math.sin(climb);
    const dz = -Math.sin(heading) * flat;
    this.flashes.spawn({
      x: x + dx * 0.2,
      y: y + dy * 0.2,
      z: z + dz * 0.2,
      life: big ? 0.15 : 0.07,
      size: big ? 0.55 : 0.2,
      color: 0xffd38a,
      endColor: 0x000000,
    });
    if (big) {
      this.smoke.spawn({ x, y, z, vx: dx * 1.5, vy: dy * 1.5 + 0.5, vz: dz * 1.5, life: 1.2, size: 0.3, endSize: 0.7, color: 0xb8b2a8, drag: 1.5 });
    }
  }

  /**
   * A vehicle hacked over (or coming back): a crackle of signal sparks
   * round it and a ring climbing it, in the colour of whoever has it now.
   */
  private hacked(x: number, y: number, z: number, back: boolean): void {
    const color = back ? 0xffffff : 0x6ab8aa;
    this.flashes.spawn({ x, y: y + 1, z, life: 0.3, size: 0.6, endSize: 1.6, color, endColor: 0x000000 });
    for (let i = 0; i < (back ? 5 : 10); i++) {
      const a = rand(0, Math.PI * 2);
      const sp = rand(1, 2.5);
      this.flashes.spawn({ x: x + Math.cos(a) * 0.6, y: y + rand(0.3, 1.6), z: z + Math.sin(a) * 0.6, vx: Math.cos(a) * sp, vy: rand(0.5, 2), vz: Math.sin(a) * sp, life: rand(0.25, 0.5), size: 0.12, endSize: 0.03, color, endColor: 0x103830, drag: 2 });
    }
  }

  /** A junkyard welding a hulk back into a vehicle (see game/salvage.ts): a shower of white-hot sparks and a puff of smoke. */
  private welded(x: number, y: number, z: number): void {
    this.flashes.spawn({ x, y: y + 0.8, z, life: 0.25, size: 0.5, endSize: 1.4, color: 0xfff4e0, endColor: 0x000000 });
    for (let i = 0; i < 16; i++) {
      const a = rand(0, Math.PI * 2);
      const sp = rand(1.5, 4);
      this.flashes.spawn({ x, y: y + rand(0.4, 1.2), z, vx: Math.cos(a) * sp, vy: rand(1, 3.5), vz: Math.sin(a) * sp, life: rand(0.3, 0.7), size: 0.08, endSize: 0.02, color: 0xffe9a0, endColor: 0x803010, drag: 1.5 });
    }
    this.smoke.spawn({ x, y: y + 1, z, vy: 0.5, life: 1.6, size: 0.5, endSize: 1.4, color: 0x6a6660, drag: 1 });
  }

  /**
   * A Kernel hull cracking open (see game/kernel.ts): a bang at its seam, bits of shell thrown out to both sides
   * and a puff of smoke out of the front, where what was inside drives out.
   */
  private cracked(x: number, y: number, z: number, heading: number, size: number): void {
    const up = y + size * 0.6;
    this.flashes.spawn({ x, y: up, z, life: 0.2, size: size * 0.5, endSize: size * 1.2, color: 0xfff0c8, endColor: 0x000000 });
    const fx = Math.cos(heading);
    const fz = -Math.sin(heading);
    for (let i = 0; i < 10 + size * 6; i++) {
      // Out to either side of the seam, across the heading.
      const side = i % 2 === 0 ? 1 : -1;
      const sp = rand(1.5, 3.5);
      const sx = -fz * side;
      const sz = fx * side;
      this.debris.spawn({ x, y: up, z, vx: sx * sp + fx * rand(-0.8, 0.8), vy: rand(1.5, 4), vz: sz * sp + fz * rand(-0.8, 0.8), life: rand(0.7, 1.2), size: rand(0.08, 0.16) * (0.6 + size * 0.4), endSize: 0.05, color: i % 3 === 0 ? 0xd6b04c : 0x2a4a80, gravity: 7 });
    }
    this.smoke.spawn({ x: x + fx * size, y: y + 0.6, z: z + fz * size, vy: 0.6, life: 1.4, size: size * 0.5, endSize: size * 1.3, color: 0x5a5a60, drag: 1 });
  }

  /** A hologram coming up or breaking up: a soft column of pale motes drifting up, no blast. */
  private fizzle(x: number, y: number, z: number, radius: number): void {
    for (let i = 0; i < 8; i++) {
      this.flashes.spawn({ x: x + rand(-radius, radius), y: y + rand(0.2, radius * 1.5), z: z + rand(-radius, radius), vy: rand(0.6, 1.4), life: rand(0.5, 0.9), size: 0.14, endSize: 0.03, color: 0xbfe8ff, endColor: 0x203040, drag: 1 });
    }
  }

  /** Frozen armour breaking up: a burst of pale shards and a glint. */
  private shatter(x: number, y: number, z: number): void {
    this.flashes.spawn({ x, y, z, life: 0.15, size: 0.5, endSize: 0.1, color: 0xffffff, endColor: 0x9fe3ff });
    for (let i = 0; i < 8; i++) {
      const a = rand(0, Math.PI * 2);
      const sp = rand(1.5, 4);
      this.flashes.spawn({ x, y, z, vx: Math.cos(a) * sp, vy: rand(1, 3.5), vz: Math.sin(a) * sp, life: rand(0.3, 0.6), size: 0.14, endSize: 0.04, color: 0xe8f8ff, endColor: 0x6aa8c8, drag: 1.5 });
    }
  }

  private impact(x: number, y: number, z: number, kind: ProjectileKind, splash: number): void {
    // An orbital strike: a white-hot burst at the foot of the beam, a ring of light thrown out across the ground, then the usual blast.
    if (kind === 'orbital') {
      const g = this.groundAt(x, z, y);
      this.flashes.spawn({ x, y: g + 1, z, life: 0.35, size: splash * 0.6, endSize: splash * 1.1, color: 0xfff6d8, endColor: 0x000000 });
      this.shocks.spawn({ x, y: g + 0.15, z, life: 0.6, size: 0.6, endSize: splash * 2.2, color: 0xffc070, endColor: 0x000000 });
      for (let i = 0; i < 8; i++) {
        this.flashes.spawn({ x: x + rand(-0.3, 0.3), y: g + rand(1, 10), z: z + rand(-0.3, 0.3), vy: rand(-1, 1), life: rand(0.2, 0.45), size: 0.5, endSize: 0.1, color: 0xffe6b0, endColor: 0x000000 });
      }
      kind = 'artillery';
    }
    // The hack itself is drawn when it takes (see hacked); the bolt just fizzles.
    if (kind === 'hack') {
      this.flashes.spawn({ x, y, z, life: 0.12, size: 0.3, endSize: 0.6, color: 0x6ab8aa, endColor: 0x000000 });
      return;
    }
    // Acid: a splash of sickly green and a wisp of fumes.
    if (kind === 'acid') {
      this.flashes.spawn({ x, y, z, life: 0.2, size: 0.3 + splash * 0.3, endSize: 0.6 + splash * 0.6, color: 0xd4f04a, endColor: 0x203000 });
      this.smoke.spawn({ x, y, z, vy: 0.5, life: 0.9, size: 0.2, endSize: 0.5 + splash * 0.4, color: 0x9aa84a });
      return;
    }
    if (kind === 'ray') {
      this.flashes.spawn({ x, y, z, life: 0.12, size: 0.3, endSize: 0.6, color: 0xfff0c0, endColor: 0x000000 });
      return;
    }
    // Sound (Howl): two pale rings spreading steadily out across the ground, no flash (nothing that flickers).
    if (kind === 'sonic') {
      const g = this.groundAt(x, z, y);
      const reach = Math.max(1.2, splash);
      this.shocks.spawn({ x, y: g + 0.15, z, life: 0.7, size: 0.3, endSize: reach * 1.3, color: 0xb8a8f0, endColor: 0x000000 });
      this.shocks.spawn({ x, y: g + 0.2, z, life: 0.9, size: 0.2, endSize: reach * 0.9, color: 0x8878c8, endColor: 0x000000 });
      this.smoke.spawn({ x, y: g + 0.2, z, vy: 0.3, life: 0.8, size: 0.3, endSize: reach * 0.6, color: 0x9a9488, drag: 1 });
      return;
    }
    if (kind === 'beam') {
      this.flashes.spawn({ x, y, z, life: 0.14, size: 0.35, endSize: 0.8, color: 0xd8f6ff, endColor: 0x000000 });
      this.smoke.spawn({ x, y, z, vy: 0.6, life: 0.5, size: 0.1, endSize: 0.3, color: 0x9fb8c8 });
      return;
    }
    if (kind === 'frost') {
      // A cold white puff where it bursts, drifting low: the patch itself is drawn by the frost ground.
      for (let i = 0; i < 3; i++) {
        this.smoke.spawn({ x: x + rand(-0.4, 0.4) * splash, y: y + 0.1, z: z + rand(-0.4, 0.4) * splash, vy: rand(0.1, 0.4), life: rand(0.8, 1.4), size: 0.2 + splash * 0.2, endSize: 0.5 + splash * 0.35, color: 0xf0faff, endColor: 0xc8dde8, drag: 1 });
      }
      return;
    }
    if (kind === 'flame') {
      // Fire licking up where it lands, and a wisp of smoke: no blast, no dirt.
      for (let i = 0; i < 3; i++) {
        this.flashes.spawn({ x: x + rand(-0.4, 0.4) * splash, y: y + 0.1, z: z + rand(-0.4, 0.4) * splash, vy: rand(1, 2), life: rand(0.3, 0.6), size: 0.25 + splash * 0.2, endSize: 0.1, color: 0xffa040, endColor: 0x401000 });
      }
      this.smoke.spawn({ x, y: y + 0.3, z, vy: 1, life: 1.2, size: 0.2, endSize: 0.6, color: 0x3a3430, endColor: 0x8a8580, drag: 0.5 });
      return;
    }
    // An arrow just sticks: a puff of dust. A stone thumps down in a cloud of earth.
    // A dart going in: a small red puff (the rage itself is drawn on the beast).
    // A weld: a few bright sparks spitting off the hull it's mending.
    if (kind === 'weld') {
      this.flashes.spawn({ x, y, z, life: 0.15, size: 0.18, endSize: 0.05, color: 0xd8f0ff, endColor: 0x000000 });
      for (let i = 0; i < 3; i++) this.debris.spawn({ x, y, z, vx: rand(-1.5, 1.5), vy: rand(1, 2.5), vz: rand(-1.5, 1.5), life: rand(0.25, 0.45), size: 0.05, endSize: 0.02, color: 0xffd890, gravity: 10 });
      return;
    }
    if (kind === 'dart') {
      this.flashes.spawn({ x, y, z, life: 0.2, size: 0.15, endSize: 0.35, color: 0xff6070, endColor: 0x000000 });
      return;
    }
    if (kind === 'arrow' || kind === 'spine') {
      this.smoke.spawn({ x, y, z, vy: 0.4, life: 0.4, size: 0.08, endSize: 0.2, color: 0xa89c88 });
      return;
    }
    if (kind === 'vine' || kind === 'seed') {
      this.debris.spawn({ x, y, z, vy: 1.5, life: 0.5, size: 0.12, endSize: 0.05, color: 0x5a9a3a, gravity: 6 });
      return;
    }
    if (kind === 'scrap') {
      this.dust(x, y, z, Math.max(0.8, splash * 0.7), 8);
      for (let i = 0; i < 6; i++) this.debris.spawn({ x, y: y + 0.2, z, vx: rand(-2, 2), vy: rand(2, 4), vz: rand(-2, 2), life: rand(0.6, 1), size: rand(0.1, 0.2), endSize: 0.06, color: 0x5a5650, gravity: 14 });
      return;
    }
    if (kind === 'stone') {
      this.dust(x, y, z, Math.max(0.8, splash * 0.7), 8);
      return;
    }
    if (kind === 'bullet') {
      this.flashes.spawn({ x, y, z, life: 0.1, size: 0.2 + splash * 0.2, color: 0xffe0a0, endColor: 0x000000 });
      this.smoke.spawn({ x, y, z, vy: 0.6, life: 0.6, size: 0.12, endSize: 0.3, color: 0xa89c88 });
      return;
    }
    const s = Math.max(0.8, splash);
    // Kept a little smaller than the splash: shells land often, and units dying rarely.
    if (splash >= BIG_SPLASH) this.blast(x, y + 0.2, z, s * 0.55);
    this.flashes.spawn({ x, y: y + 0.2, z, life: 0.25, size: 0.4 * s, endSize: 1.1 * s, color: 0xfff0c0, endColor: 0x000000 });
    for (let i = 0; i < 4; i++) {
      this.flashes.spawn({
        x,
        y: y + 0.2,
        z,
        vx: rand(-2, 2) * s,
        vy: rand(1, 3) * s,
        vz: rand(-2, 2) * s,
        life: rand(0.2, 0.4),
        size: 0.35 * s,
        color: 0xff9a40,
        endColor: 0x000000,
        drag: 4,
      });
    }
    for (let i = 0; i < 5; i++) {
      this.smoke.spawn({
        x: x + rand(-0.3, 0.3) * s,
        y: y + 0.2,
        z: z + rand(-0.3, 0.3) * s,
        vx: rand(-0.8, 0.8),
        vy: rand(0.8, 1.6),
        vz: rand(-0.8, 0.8),
        life: rand(1.2, 2.2),
        size: 0.22 * s,
        endSize: 0.6 * s,
        color: 0x6a6058,
        endColor: 0xb8b2aa,
        drag: 1.2,
      });
    }
    // Dirt clods.
    for (let i = 0; i < 4; i++) {
      this.debris.spawn({ x, y: y + 0.1, z, vx: rand(-3, 3), vy: rand(3, 6), vz: rand(-3, 3), life: rand(1, 2), size: 0.12, endSize: 0.05, color: 0x5a4636, gravity: 14 });
    }
  }

  /** A building coming down: a big blast, a dust cloud, flying masonry and a fire. */
  private collapse(x: number, y: number, z: number, radius: number): void {
    this.explosion(x, y + radius * 0.5, z, radius * 0.9, 0);
    this.dust(x, y, z, radius, 16);
    for (let i = 0; i < 10 * radius; i++) {
      this.debris.spawn({
        x: x + rand(-0.5, 0.5) * radius,
        y: y + rand(0.5, 1.5) * radius,
        z: z + rand(-0.5, 0.5) * radius,
        vx: rand(-4, 4),
        vy: rand(2, 7),
        vz: rand(-4, 4),
        life: rand(4, 8),
        size: rand(0.15, 0.35),
        endSize: 0.1,
        color: Math.random() < 0.5 ? 0xd9cfbd : 0x5a544c,
        gravity: 16,
      });
    }
    this.burners.push({ x, y: y + 0.3, z, size: radius * 0.6, until: this.time + 25, nextPuff: this.time + 0.5 });
  }

  /** Billowing pale dust ring, for collapses and construction starting. */
  /** Fire boiling a puddle or melting frost (see game/reactions.ts): white steam billowing up and drifting off. */
  private steam(x: number, y: number, z: number, size: number): void {
    const puffs = Math.max(2, Math.round(4 * size));
    for (let i = 0; i < puffs; i++) {
      this.smoke.spawn({
        x: x + rand(-0.6, 0.6),
        y: y + 0.2,
        z: z + rand(-0.6, 0.6),
        vx: rand(-0.3, 0.3),
        vy: rand(1.2, 2.2),
        vz: rand(-0.3, 0.3),
        life: rand(1.6, 2.6),
        size: 0.5 * size,
        endSize: 1.8 * size,
        color: 0xf4f8fa,
        endColor: 0xdfe6ea,
        drag: 0.6,
      });
    }
  }

  private dust(x: number, y: number, z: number, radius: number, puffs: number): void {
    for (let i = 0; i < puffs; i++) {
      const a = (i / puffs) * Math.PI * 2;
      this.smoke.spawn({
        x: x + Math.cos(a) * radius * 0.8,
        y: y + 0.3,
        z: z + Math.sin(a) * radius * 0.8,
        vx: Math.cos(a) * rand(0.8, 1.6),
        vy: rand(0.3, 0.8),
        vz: Math.sin(a) * rand(0.8, 1.6),
        life: rand(2, 3.5),
        size: 0.4 * Math.max(1, radius * 0.5),
        endSize: 1.0 * Math.max(1, radius * 0.5),
        color: 0xb8ab94,
        endColor: 0xd8d0c0,
        drag: 0.9,
      });
    }
  }

  /**
   * The bang of the biggest explosions, so they outshine the smoke they
   * leave: a white-hot flash, a rolling fireball that swells, cools from
   * yellow to deep red and lifts, a shock ring racing out along the ground,
   * and embers arcing out and falling. `s` is about the blast's radius.
   */
  private blast(x: number, y: number, z: number, s: number): void {
    // White-hot core, lasting long enough to register.
    this.flashes.spawn({ x, y: y + 0.3 * s, z, life: 0.3, size: 0.6 * s, endSize: 1.5 * s, color: 0xfffbe8, endColor: 0x000000 });
    // The fireball: overlapping blobs that swell, rise and cool.
    for (let i = 0; i < 9; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = rand(0, 0.45) * s;
      this.flashes.spawn({
        x: x + Math.cos(a) * r,
        y: y + rand(0.1, 0.6) * s,
        z: z + Math.sin(a) * r,
        vx: Math.cos(a) * rand(0.6, 1.6) * s,
        vy: rand(1.2, 2.6) * s,
        vz: Math.sin(a) * rand(0.6, 1.6) * s,
        life: rand(0.55, 0.95),
        size: rand(0.45, 0.7) * s,
        endSize: rand(0.9, 1.3) * s,
        color: Math.random() < 0.5 ? 0xffd27a : 0xffa53a,
        endColor: 0x2a0600,
        drag: 2.5,
      });
    }
    // Shock ring, hugging the ground.
    const ground = this.groundAt(x, z, y);
    this.shocks.spawn({ x, y: ground + 0.15, z, life: 0.32, size: 0.4 * s, endSize: 3.2 * s, color: 0xfff0c8, endColor: 0x000000 });
    this.shocks.spawn({ x, y: ground + 0.12, z, life: 0.55, size: 0.3 * s, endSize: 2.4 * s, color: 0x9a5a20, endColor: 0x000000 });
    // Embers thrown out in arcs.
    for (let i = 0; i < 14; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = rand(3, 7) * Math.sqrt(s);
      this.flashes.spawn({
        x,
        y: y + 0.3 * s,
        z,
        vx: Math.cos(a) * v,
        vy: rand(3, 8) * Math.sqrt(s),
        vz: Math.sin(a) * v,
        life: rand(0.6, 1.2),
        size: rand(0.08, 0.14) * Math.sqrt(s),
        endSize: 0.03,
        color: 0xffe6a0,
        endColor: 0x401000,
        gravity: 14,
        drag: 0.6,
      });
    }
  }

  /** Ground height near (x, z); `fallback` if off the map. */
  private groundAt(x: number, z: number, fallback: number): number {
    const h = this.field.surfaceAt(x, z);
    return Number.isFinite(h) ? h : fallback;
  }

  private explosion(x: number, y: number, z: number, size: number, burnTime: number): void {
    const s = Math.max(0.6, size * 1.6);
    if (size >= BIG_WRECK) this.blast(x, y, z, size * 0.9);
    this.flashes.spawn({ x, y, z, life: 0.35, size: 0.6 * s, endSize: 1.8 * s, color: 0xfff4d0, endColor: 0x000000 });
    for (let i = 0; i < 10; i++) {
      this.flashes.spawn({
        x,
        y,
        z,
        vx: rand(-3, 3) * s,
        vy: rand(1, 4) * s,
        vz: rand(-3, 3) * s,
        life: rand(0.3, 0.6),
        size: 0.45 * s,
        color: 0xff8c30,
        endColor: 0x000000,
        drag: 3,
      });
    }
    for (let i = 0; i < 10; i++) {
      this.smoke.spawn({
        x: x + rand(-0.4, 0.4) * s,
        y,
        z: z + rand(-0.4, 0.4) * s,
        vx: rand(-1, 1),
        vy: rand(1, 2.5),
        vz: rand(-1, 1),
        life: rand(2, 3.5),
        size: 0.3 * s,
        endSize: 0.8 * s,
        color: 0x4a4440,
        endColor: 0xb5b0aa,
        drag: 0.8,
      });
    }
    // Hull fragments.
    for (let i = 0; i < 8 * s; i++) {
      this.debris.spawn({
        x,
        y,
        z,
        vx: rand(-4, 4),
        vy: rand(4, 9),
        vz: rand(-4, 4),
        life: rand(3, 6),
        size: rand(0.12, 0.25) * Math.min(2, s),
        endSize: 0.05,
        color: 0x3a3836,
        gravity: 16,
      });
    }
    if (burnTime > 0) {
      this.burners.push({ x, y, z, size: s * 0.8, until: this.time + burnTime * 0.6, nextPuff: this.time + 0.3 });
    }
  }
}
