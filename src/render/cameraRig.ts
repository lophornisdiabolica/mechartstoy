import * as THREE from 'three';
import { Bounds } from '../world/battlefield';

/** Furthest zoom-out on a medium map; bigger maps scale it down. */
/** The camera's own keys, named as in ui/keybinds.ts. */
export type CameraKey = 'panForward' | 'panBack' | 'panLeft' | 'panRight' | 'turnLeft' | 'turnRight';
const DEFAULT_CAMERA_KEYS: Record<CameraKey, string> = { panForward: 'w', panBack: 's', panLeft: 'a', panRight: 'd', turnLeft: 'q', turnRight: 'e' };
const MIN_ZOOM = 0.6;
/** Width of the medium map, in world units. */
const MEDIUM_SPAN = 126;
/** How fast held Q / E turn the view with free rotation, radians a second. */
const ROTATE_SPEED = 1.4;
/** Radians of turn per pixel of left-drag orbit. */
const ORBIT_PER_PIXEL = 0.006;
/** How quickly a gentle camera eases toward where it's heading, per second, and the fastest it turns, radians a second. */
const GENTLE_EASE = 2;
const GENTLE_TURN = 0.8;
/** Pixels a left press can wander and still count as a click (picking a unit), not an orbit. */
const CLICK_SLOP = 4;

/**
 * Isometric orthographic camera that orbits a ground target.
 *
 * Controls: WASD / arrows pan, right- or middle-drag pans, wheel zooms,
 * Q / E rotate in 90 degree steps. Left mouse is left free for game
 * interaction (step 4). Touch: one-finger drag pans.
 *
 * With `smoothTurn` on (a view preference), holding Q / E turns the view
 * smoothly to any angle. `freeRotation` (photo mode) does that too, and
 * adds a left-drag orbit: sideways turns, up and down tilts.
 */
export class CameraRig {
  readonly camera: THREE.OrthographicCamera;
  /** Ground point the camera looks at. */
  readonly target = new THREE.Vector3();

  /** Classic isometric elevation, about 35.26 degrees. */
  elevation = Math.atan(1 / Math.SQRT2);
  azimuth = Math.PI / 4;
  zoom = 1;
  minZoom = MIN_ZOOM;
  maxZoom = 4;
  /** World units visible vertically at zoom 1. */
  viewHeight = 70;
  panSpeed = 40;

  /** Called when the player pans the camera themselves (keys, drag), e.g. to stop following fights. */
  onManualPan: (() => void) | null = null;
  /** Called when a left-drag orbit changes the tilt (free rotation), so sliders can follow. */
  onOrbit: (() => void) | null = null;
  /** Turn smoothly to any angle instead of in 90 degree steps, and orbit with a left-drag (photo mode). */
  freeRotation = false;
  /** Held Q / E turn smoothly to any angle instead of in 90 degree steps (the player's preference). */
  smoothTurn = false;
  /** Tilt range a left-drag orbit keeps to (radians above the horizon). */
  orbitTilt = { min: 0.2, max: 1.48 };
  /**
   * Move like a film camera (the director and unit cameras): ease turns,
   * tilts and zooms slowly, and turn no faster than GENTLE_TURN, instead of
   * snapping round as a player's key presses do.
   */
  gentle = false;

  /** The usual tilt: classic isometric. */
  static readonly ISO_ELEVATION = Math.atan(1 / Math.SQRT2);

  private targetAzimuth = this.azimuth;
  private targetZoom = this.zoom;
  private targetElevation: number | null = null;
  /**
   * The keys that pan and turn the camera (lowercased KeyboardEvent.key).
   * The page points this at the player's bindings (ui/keybinds.ts); the
   * arrow keys always pan as well.
   */
  keyOf: (action: CameraKey) => string = (a) => DEFAULT_CAMERA_KEYS[a];
  private readonly keys = new Set<string>();
  private drag: { x: number; y: number } | null = null;
  /** A left-drag orbit in progress (free rotation); `moved` once it's gone past a click's wobble. */
  private orbit: { x: number; y: number; moved: boolean } | null = null;
  private aspect = 1;

  constructor(
    private readonly dom: HTMLElement,
    private bounds: Bounds,
  ) {
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 1000);
    this.bindInput();
  }

  /** Switch to a new map: re-centre and clamp panning to its bounds. */
  setBounds(bounds: Bounds): void {
    this.bounds = bounds;
    this.target.set(0, 2, 0);
    // Bigger maps (large, or grown for many sides) can zoom out further, so the whole field fits.
    const span = Math.max(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ);
    this.minZoom = MIN_ZOOM * Math.min(1, MEDIUM_SPAN / span);
    this.targetZoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.targetZoom));
  }

  setSize(width: number, height: number): void {
    this.aspect = width / Math.max(1, height);
    this.updateProjection();
  }

  update(frameSeconds: number): void {
    const dt = Math.min(frameSeconds, 0.1);

    let fx = 0;
    let fy = 0;
    const held = (a: CameraKey) => this.keys.has(this.keyOf(a));
    if (held('panForward') || this.keys.has('arrowup')) fy += 1;
    if (held('panBack') || this.keys.has('arrowdown')) fy -= 1;
    if (held('panRight') || this.keys.has('arrowright')) fx += 1;
    if (held('panLeft') || this.keys.has('arrowleft')) fx -= 1;
    if (fx || fy) {
      this.onManualPan?.();
      this.panScreen(fx * this.panSpeed * dt / this.zoom, fy * this.panSpeed * dt / this.zoom);
    }

    if (this.freeRotation || this.smoothTurn) {
      // Held turn keys (Q / E) turn the view smoothly, about a quarter turn a second.
      const turn = (held('turnRight') ? 1 : 0) - (held('turnLeft') ? 1 : 0);
      this.targetAzimuth += turn * ROTATE_SPEED * dt;
    }

    if (this.gentle) {
      const k = 1 - Math.exp(-dt * GENTLE_EASE);
      const turn = (this.targetAzimuth - this.azimuth) * k;
      this.azimuth += Math.max(-GENTLE_TURN * dt, Math.min(GENTLE_TURN * dt, turn));
      this.zoom += (this.targetZoom - this.zoom) * k;
      if (this.targetElevation !== null) this.elevation += (this.targetElevation - this.elevation) * k;
    } else {
      const k = 1 - Math.exp(-dt * 10);
      this.azimuth += (this.targetAzimuth - this.azimuth) * k;
      this.zoom += (this.targetZoom - this.zoom) * k;
      if (this.targetElevation !== null) {
        this.elevation += (this.targetElevation - this.elevation) * k;
        if (Math.abs(this.targetElevation - this.elevation) < 1e-3) {
          this.elevation = this.targetElevation;
          this.targetElevation = null;
        }
      }
    }

    const dist = 200;
    const ce = Math.cos(this.elevation);
    this.camera.position.set(
      this.target.x + Math.cos(this.azimuth) * ce * dist,
      this.target.y + Math.sin(this.elevation) * dist,
      this.target.z + Math.sin(this.azimuth) * ce * dist,
    );
    this.camera.lookAt(this.target);
    this.updateProjection();
  }

  /** Glide toward a ground point, taking about `seconds` to get most of the way there. */
  glideTo(x: number, z: number, frameSeconds: number, seconds = 1.2): void {
    const k = 1 - Math.exp(-Math.min(frameSeconds, 0.1) / seconds);
    this.target.x += (Math.max(this.bounds.minX, Math.min(this.bounds.maxX, x)) - this.target.x) * k;
    this.target.z += (Math.max(this.bounds.minZ, Math.min(this.bounds.maxZ, z)) - this.target.z) * k;
  }

  /** Look at a ground point straight away, optionally at a new zoom. */
  jumpTo(x: number, z: number, zoom = this.targetZoom): void {
    this.target.x = Math.max(this.bounds.minX, Math.min(this.bounds.maxX, x));
    this.target.z = Math.max(this.bounds.minZ, Math.min(this.bounds.maxZ, z));
    this.targetZoom = Math.max(this.minZoom, Math.min(this.maxZoom, zoom));
  }

  /**
   * Where a camera that moves by itself (the director, the unit camera)
   * wants to look: the way to face (the camera sits on this side of the
   * target), the tilt above the horizon and the zoom. Turns the short way
   * round. The rig eases there (gently, with `gentle` on).
   */
  setView(azimuth: number, elevation: number, zoom: number): void {
    let a = azimuth;
    while (a - this.targetAzimuth > Math.PI) a -= Math.PI * 2;
    while (a - this.targetAzimuth < -Math.PI) a += Math.PI * 2;
    this.targetAzimuth = a;
    this.targetElevation = Math.max(this.orbitTilt.min, Math.min(this.orbitTilt.max, elevation));
    this.targetZoom = Math.max(this.minZoom, Math.min(this.maxZoom, zoom));
  }

  /** Back to the player's camera: the usual tilt, and (unless turning freely) the nearest usual angle. */
  release(): void {
    this.gentle = false;
    this.targetElevation = CameraRig.ISO_ELEVATION;
    if (!this.freeRotation && !this.smoothTurn) this.snapRotation();
  }

  /** The zoom the rig is heading for. */
  get wantedZoom(): number {
    return this.targetZoom;
  }

  /** Settle on the nearest of the four usual views (the classic isometric angles), e.g. when leaving free rotation. */
  snapRotation(): void {
    const quarter = Math.PI / 2;
    this.targetAzimuth = Math.PI / 4 + Math.round((this.targetAzimuth - Math.PI / 4) / quarter) * quarter;
  }

  /** The picture's width over its height. */
  get shape(): number {
    return this.aspect;
  }

  /** Ground distance from the view's centre to its farthest visible corner, roughly. */
  get viewRadius(): number {
    const h = this.viewHeight / this.zoom;
    // Screen-up covers more ground than its height, because the view is tilted.
    const depth = h / Math.sin(this.elevation);
    return 0.5 * Math.hypot(h * this.aspect, depth);
  }

  /** Move the target by an amount expressed in screen directions (right, up). */
  panScreen(right: number, up: number): void {
    // Screen-right and screen-up projected onto the ground plane.
    const rx = Math.sin(this.azimuth);
    const rz = -Math.cos(this.azimuth);
    const ux = -Math.cos(this.azimuth);
    const uz = -Math.sin(this.azimuth);
    // Ground distance per screen-up unit is stretched by the view's tilt.
    const upScale = 1 / Math.sin(this.elevation);
    this.target.x += rx * right + ux * up * upScale;
    this.target.z += rz * right + uz * up * upScale;
    this.target.x = Math.max(this.bounds.minX, Math.min(this.bounds.maxX, this.target.x));
    this.target.z = Math.max(this.bounds.minZ, Math.min(this.bounds.maxZ, this.target.z));
  }

  private updateProjection(): void {
    const h = this.viewHeight / this.zoom / 2;
    const w = h * this.aspect;
    this.camera.left = -w;
    this.camera.right = w;
    this.camera.top = h;
    this.camera.bottom = -h;
    this.camera.updateProjectionMatrix();
  }

  private bindInput(): void {
    window.addEventListener('keydown', (e) => {
      // Typing in a text box shouldn't fly the camera around.
      if (e.target instanceof HTMLElement && e.target.matches('input:not([type=range]):not([type=checkbox]), textarea')) return;
      const key = e.key.toLowerCase();
      this.keys.add(key);
      if (this.freeRotation || this.smoothTurn) return;
      if (key === this.keyOf('turnLeft')) this.targetAzimuth -= Math.PI / 2;
      if (key === this.keyOf('turnRight')) this.targetAzimuth += Math.PI / 2;
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener('blur', () => this.keys.clear());

    this.dom.addEventListener('contextmenu', (e) => e.preventDefault());
    this.dom.addEventListener('pointerdown', (e) => {
      if (this.freeRotation && e.button === 0 && e.pointerType !== 'touch') {
        this.orbit = { x: e.clientX, y: e.clientY, moved: false };
        this.dom.setPointerCapture(e.pointerId);
        return;
      }
      if (e.button === 1 || e.button === 2 || e.pointerType === 'touch') {
        this.drag = { x: e.clientX, y: e.clientY };
        this.dom.setPointerCapture(e.pointerId);
      }
    });
    this.dom.addEventListener('pointermove', (e) => {
      if (this.orbit) {
        const o = this.orbit;
        if (!o.moved && Math.hypot(e.clientX - o.x, e.clientY - o.y) < CLICK_SLOP) return;
        o.moved = true;
        // Dragging right swings the camera round to the left, so the ground follows the pointer.
        this.targetAzimuth += (e.clientX - o.x) * ORBIT_PER_PIXEL;
        this.azimuth = this.targetAzimuth;
        this.elevation = Math.max(this.orbitTilt.min, Math.min(this.orbitTilt.max, this.elevation + (e.clientY - o.y) * ORBIT_PER_PIXEL));
        o.x = e.clientX;
        o.y = e.clientY;
        this.onOrbit?.();
        return;
      }
      if (!this.drag) return;
      if (e.clientX !== this.drag.x || e.clientY !== this.drag.y) this.onManualPan?.();
      const worldPerPixel = this.viewHeight / this.zoom / this.dom.clientHeight;
      this.panScreen(-(e.clientX - this.drag.x) * worldPerPixel, (e.clientY - this.drag.y) * worldPerPixel);
      this.drag = { x: e.clientX, y: e.clientY };
    });
    const endDrag = () => {
      this.drag = null;
      this.orbit = null;
    };
    this.dom.addEventListener('pointerup', endDrag);
    this.dom.addEventListener('pointercancel', endDrag);

    this.dom.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.targetZoom = Math.max(this.minZoom, Math.min(this.maxZoom, this.targetZoom * Math.exp(-e.deltaY * 0.0015)));
      },
      { passive: false },
    );
  }
}
