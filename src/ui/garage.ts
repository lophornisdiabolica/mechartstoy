import * as THREE from 'three';
import { Entity, World } from '../core/ecs';
import { EventBus } from '../core/events';
import { Armed, Arsenal, Faction, makeTransform, Renderable, Tilt, Transform, Unit } from '../game/components';
import type { GameEvents } from '../game/context';
import { DOCTRINE_IDS, DOCTRINES, DoctrineId } from '../game/doctrines';
import { FACTIONS } from '../game/factions';
import {
  decodeDesign,
  defaultName,
  Design,
  designCost,
  DesignStats,
  designUnit,
  encodeDesign,
  frameOf,
  isScrapHull,
  gunStats,
  MAX_SYSTEMS,
  refit,
  starterDesign,
  statsOf,
  SYSTEM_HINTS,
  SYSTEM_NAMES,
} from '../game/garage';
import { HULLS, HullId, SYSTEMS, SystemId } from '../game/kits';
import { fits, hardpointsOf, isGroundVehicle, unitHull, unitHullIds, unitOwners, weaponParts, WeaponPart } from '../game/parts';
import { UNIT_DEFS, UnitDef, UnitId } from '../game/units';
import { CameraRig } from '../render/cameraRig';
import { EntityView } from '../render/entityView';
import { setFactionPalette } from '../render/models';
import '../render/models/buildings';
import '../render/models/projectiles';
import '../render/models/units';
import '../render/models/units';
import { arenaLink } from './arenaScreen';
import { el } from './dom';
import { loadDesigns, saveDesigns } from './garageStore';

/*
 * The garage (`?garage`, from the main menu): design a unit from parts and
 * see it built. Pick a hull, a gun for each of its hardpoints and a system;
 * the model on the pad is the one a battle would draw (the real entity
 * view, turret sweeping), and the sheet beside it shows what the parts add
 * up to against an existing unit: health, armour, speed, damage, range,
 * and the strength and build time it would cost (game/garage.ts).
 *
 * Designs are kept in the browser (garageStore.ts) and can be sent to the
 * duel arena against the unit they're compared with, in equal strength,
 * to see how they fight. The link holds the design being edited
 * (`?garage&d=<kit key>~<name>`), so a design can be shared or
 * photographed again. First draft: every part is open and nothing here
 * reaches the campaign yet.
 */

const DEG = Math.PI / 180;
/** Turntable speed, radians a second, and how far the turret sweeps either way. */
const SPIN = 0.35;
const SWEEP = 50 * DEG;
/** Units to compare with: the common vehicles first, then every other ground vehicle. */
const COMPARE_FIRST: UnitId[] = ['tank', 'scrapTank', 'rocketTruck', 'flakTank', 'lancer'] as UnitId[];
const HULL_IDS = Object.keys(HULLS) as HullId[];
const SYSTEM_IDS = Object.keys(SYSTEMS) as SystemId[];
const HULL_NAMES: Record<HullId, string> = { wheels: 'Buggy', hover: 'Skimmer', tracks: 'Tank', heavy: 'Crawler' };

/** How the parts browser sorts. */
type SortKey = 'dps' | 'range' | 'cost' | 'name';

function compareList(): UnitDef[] {
  const all = Object.values(UNIT_DEFS as Record<string, UnitDef>).filter((u) => isGroundVehicle(u) && u.weapon.range > 0);
  const first = COMPARE_FIRST.map((id) => UNIT_DEFS[id] as UnitDef | undefined).filter((u): u is UnitDef => !!u);
  const rest = all.filter((u) => !first.includes(u)).sort((a, b) => a.name.localeCompare(b.name));
  return [...first, ...rest];
}

export class Garage {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly rig: CameraRig;
  private readonly sun = new THREE.DirectionalLight(0xfff1dc, 2.6);
  private readonly events = new EventBus<GameEvents>();
  private world = new World();
  private view!: EntityView;
  /** The design's entity, on the turntable. */
  private onPad: Entity = -1 as Entity;
  private readonly panel = el('div', { id: 'panel', class: 'garage' });
  private readonly sheet = el('div', { id: 'garage-sheet' });
  private design: Design;
  /** Where the design being edited is in the saved list, if it came from there. */
  private slot: number | null = null;
  private designs: Design[];
  private faction: number;
  private compare: UnitDef;
  private beside = true;
  /** The hardpoint whose parts the browser is showing, or null for the stat sheet. */
  private browsing: number | null = null;
  private readonly filter: { text: string; doctrine: DoctrineId | null; air: 'any' | 'ground' | 'air'; sort: SortKey } = { text: '', doctrine: null, air: 'any', sort: 'dps' };
  private spin = true;
  private heading = -0.6;
  private time = 0;
  private last = performance.now();
  /** Ready for a screenshot: the model is built and settled. */
  ready = false;
  private settle = 0;

  constructor(private readonly container: HTMLElement, params: URLSearchParams) {
    document.title = 'Garage · Mech Battle Toy';
    setFactionPalette(FACTIONS);
    this.designs = loadDesigns();
    this.design = (params.get('d') && decodeDesign(params.get('d')!)) || this.designs[0] || starterDesign();
    if (!params.get('d') && this.designs.length) this.slot = 0;
    const paint = Number(params.get('paint'));
    this.faction = params.has('paint') && FACTIONS[paint] ? paint : DOCTRINE_IDS.indexOf('patchwork');
    this.compare = (UNIT_DEFS[params.get('vs') as UnitId] as UnitDef | undefined) ?? (UNIT_DEFS.tank as UnitDef);
    this.spin = params.get('spin') !== '0';

    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    container.append(this.renderer.domElement);
    this.scene.background = new THREE.Color(0x2a2f36);
    this.scene.add(new THREE.HemisphereLight(0xdfeeff, 0x3a3630, 1.2));
    this.sun.position.set(-12, 20, 9);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const sc = this.sun.shadow.camera;
    sc.left = sc.bottom = -12;
    sc.right = sc.top = 12;
    sc.far = 60;
    this.scene.add(this.sun, this.sun.target);
    // A workshop floor: concrete with a grid, and a turntable pad under the design.
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x4b4d50 }));
    floor.receiveShadow = true;
    const grid = new THREE.GridHelper(200, 100, 0x3c3e41, 0x55575a);
    grid.position.y = 0.005;
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 2.7, 0.08, 48), new THREE.MeshLambertMaterial({ color: 0x6a6c70 }));
    pad.position.y = 0.04;
    pad.receiveShadow = true;
    const ring = new THREE.Mesh(new THREE.RingGeometry(2.45, 2.6, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xd8a63a }));
    ring.position.y = 0.085;
    this.scene.add(floor, grid, pad, ring);

    this.rig = new CameraRig(this.renderer.domElement, { minX: -20, maxX: 20, minZ: -20, maxZ: 20 });
    this.rig.freeRotation = true;
    this.rig.minZoom = 0.5;
    this.rig.maxZoom = 10;
    this.rig.jumpTo(0.5, -1.2, 5.5);

    document.body.append(this.panel, this.sheet);
    window.addEventListener('resize', () => this.resize());
    this.resize();
    this.rebuild();
    requestAnimationFrame(() => this.frame());
  }

  private get unit(): UnitDef {
    return designUnit(this.design);
  }

  /** Change the design, then redraw the model, the panel and the link. */
  private edit(change: Partial<Design>): void {
    // A name still the default follows the parts.
    const named = this.design.name !== defaultName(this.design);
    const next = { ...this.design, ...change };
    this.design = { ...next, name: change.name ?? (named ? this.design.name : defaultName(next)) };
    this.rebuild();
  }

  private rebuild(): void {
    const p = new URLSearchParams();
    p.set('d', encodeDesign(this.design));
    if (this.faction !== DOCTRINE_IDS.indexOf('patchwork')) p.set('paint', String(this.faction));
    if (this.compare.id !== 'tank') p.set('vs', this.compare.id);
    history.replaceState(null, '', `?garage&${p.toString()}`);
    this.populate();
    this.buildPanel();
    this.buildSheet();
  }

  /** The design on its pad, and the unit it's compared with beside it. */
  private populate(): void {
    if (this.view) {
      this.scene.remove(this.view.root, this.view.drawn);
      this.view.dispose();
    }
    this.world = new World();
    this.view = new EntityView(this.world, () => 0, undefined, undefined, this.events);
    this.scene.add(this.view.root, this.view.drawn);
    this.onPad = this.place(this.unit, this.faction, 0, 0);
    if (this.beside) this.place(this.compare, this.faction, 0, -5.5 - this.compare.radius);
    this.ready = false;
    this.settle = 0;
  }

  private place(def: UnitDef, faction: number, x: number, z: number): Entity {
    const w = this.world;
    const e = w.create();
    w.add(e, Transform, makeTransform(x, 0, z, this.heading));
    w.add(e, Faction, { id: faction });
    w.add(e, Renderable, { model: def.model, scale: 1 });
    w.add(e, Unit, { def });
    w.add(e, Tilt, { pitch: 0, roll: 0, ppitch: 0, proll: 0, sx: NaN, sz: NaN, sheading: NaN, wantPitch: 0, wantRoll: 0, lift: 0 });
    w.add(e, Armed, { aim: this.heading, elev: 0 } as Armed);
    if (def.mounts?.length) w.add(e, Arsenal, { arms: def.mounts.map(() => ({ aim: this.heading, elev: 0 }) as Armed) });
    return e;
  }

  /** Turn the turntable and sweep the guns. */
  private step(dt: number): void {
    this.time += dt;
    if (this.spin) this.heading += dt * SPIN;
    const sweep = Math.sin(this.time * 0.7) * SWEEP;
    const elev = (Math.sin(this.time * 0.45) * 0.5 + 0.3) * 0.25;
    for (const e of this.world.query(Transform)) {
      const t = this.world.req(e, Transform);
      t.px = t.x;
      t.pz = t.z;
      t.pheading = t.heading;
      // The design turns on its pad; the unit beside it stands still, facing the same way it started.
      if (e === this.onPad) t.heading = this.heading;
      const armed = this.world.get(e, Armed);
      if (armed) {
        armed.aim = t.heading + sweep;
        armed.elev = elev;
      }
      for (const a of this.world.get(e, Arsenal)?.arms ?? []) {
        a.aim = t.heading - sweep * 0.8;
        a.elev = elev;
      }
    }
  }

  private frame(): void {
    const now = performance.now();
    const dt = Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    this.step(dt);
    this.view.sync(1, dt);
    this.rig.update(dt);
    this.renderer.render(this.scene, this.rig.camera);
    this.settle += dt;
    if (this.settle > 1) this.ready = true;
    requestAnimationFrame(() => this.frame());
  }

  private resize(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h);
    this.rig.setSize(w, h);
  }

  /** A row of buttons, one per choice, the current one lit. */
  private choices<T extends string>(options: readonly T[], current: T | undefined, label: (o: T) => string, pick: (o: T) => void, title?: (o: T) => string): HTMLElement {
    const seg = el('div', { class: 'parts' });
    for (const o of options) {
      const b = el('button', { type: 'button', ...(title ? { title: title(o) } : {}) }, label(o));
      b.classList.toggle('on', o === current);
      b.addEventListener('click', () => pick(o));
      seg.append(b);
    }
    return seg;
  }

  /** `node` between a previous and a next arrow, which call `step` with -1 or 1. */
  private stepper(node: HTMLElement, step: (by: number) => void, what: string): HTMLElement {
    const row = el('div', { class: 'stepper' });
    const arrow = (label: string, by: number) => {
      const b = el('button', { type: 'button', class: 'arrow', title: `${by < 0 ? 'Previous' : 'Next'} ${what}`, 'aria-label': `${by < 0 ? 'Previous' : 'Next'} ${what}` }, label);
      b.addEventListener('click', () => step(by));
      return b;
    };
    row.append(arrow('◀', -1), node, arrow('▶', 1));
    return row;
  }

  private buildPanel(): void {
    const d = this.design;
    const body = el('div', { class: 'body' });
    const section = (title: string, ...nodes: Node[]) => {
      const s = el('section');
      s.append(el('h3', {}, title), ...nodes);
      body.append(s);
    };

    // Saved designs.
    const list = el('div', { class: 'designs' });
    this.designs.forEach((saved, i) => {
      const row = el('div', { class: 'design' });
      const open = el('button', { type: 'button', class: 'open', title: 'Open this design' }, saved.name);
      open.classList.toggle('on', i === this.slot);
      open.addEventListener('click', () => {
        this.slot = i;
        this.design = saved;
        this.rebuild();
      });
      const drop = el('button', { type: 'button', class: 'drop', title: 'Scrap this design' }, '×');
      drop.addEventListener('click', () => {
        this.designs.splice(i, 1);
        saveDesigns(this.designs);
        if (this.slot === i) this.slot = null;
        else if (this.slot !== null && this.slot > i) this.slot--;
        this.buildPanel();
      });
      row.append(open, drop);
      list.append(row);
    });
    if (!this.designs.length) list.append(el('p', { class: 'hint' }, 'No designs saved yet.'));
    const actions = el('div', { class: 'seg' });
    const save = el('button', { type: 'button', title: this.slot === null ? 'Keep this design' : 'Save the changes over the open design' }, 'Save');
    save.addEventListener('click', () => {
      if (this.slot === null) {
        this.designs.push(this.design);
        this.slot = this.designs.length - 1;
      } else this.designs[this.slot] = this.design;
      saveDesigns(this.designs);
      this.buildPanel();
    });
    const copy = el('button', { type: 'button', title: 'Keep this as a new design, leaving the open one as it was' }, 'Save copy');
    copy.disabled = this.slot === null;
    copy.addEventListener('click', () => {
      this.designs.push(this.design);
      this.slot = this.designs.length - 1;
      saveDesigns(this.designs);
      this.buildPanel();
    });
    const fresh = el('button', { type: 'button', title: 'Start a new design' }, 'New');
    fresh.addEventListener('click', () => {
      this.slot = null;
      this.design = starterDesign();
      this.rebuild();
    });
    actions.append(save, copy, fresh);
    section('Designs', list, actions);

    // Name and paint.
    const name = el('input', { type: 'text', value: d.name, maxlength: '32', 'aria-label': 'Design name', class: 'name' });
    name.addEventListener('change', () => this.edit({ name: name.value.trim() || defaultName(d) }));
    const paint = el('select', { 'aria-label': 'Paint' });
    FACTIONS.forEach((f, i) => {
      const doctrine = DOCTRINE_IDS[i];
      const opt = el('option', { value: String(i) }, doctrine ? `${f.name} (${DOCTRINES[doctrine].name})` : f.name);
      if (i === this.faction) opt.selected = true;
      paint.append(opt);
    });
    paint.addEventListener('change', () => {
      this.faction = Number(paint.value);
      this.rebuild();
    });
    const paintRow = el('label', { class: 'row' });
    paintRow.append(el('span', {}, 'Paint'), paint);
    section('Name', name, paintRow);

    // The parts: the hull, then a row per hardpoint (click to open the parts browser), then the systems.
    const guns = (h: string) => hardpointsOf(h)!.length;
    const hullTitle = (h: string) => `${frameOf(h).weight} hull, ${guns(h)} hardpoint${guns(h) > 1 ? 's' : ''} (${hardpointsOf(h)!.join(', ')}): ${frameOf(h).hp} health, armour ${frameOf(h).armor}, moves ${hullMove(h)}`;
    // A real unit's hull, from a list grouped by doctrine.
    const fromUnit = el('select', { 'aria-label': 'Hull from a unit', class: 'hull-pick' });
    fromUnit.append(el('option', { value: '' }, isScrapHull(d.hull) ? 'A unit’s hull…' : 'Scrap hulls above'));
    const groups = new Map<string, string[]>();
    // Every hull in list order, for the arrows: the scrap hulls, then the units' as the list groups them.
    for (const id of unitHullIds()) {
      const doc = unitOwners().get(id as UnitId);
      const g = doc ? DOCTRINES[doc].name : 'Others';
      groups.set(g, [...(groups.get(g) ?? []), id]);
    }
    for (const [g, ids] of groups) {
      const og = el('optgroup', { label: g });
      for (const id of ids) {
        const o = el('option', { value: id, title: hullTitle(id) }, (UNIT_DEFS[id as UnitId] as UnitDef).name);
        if (id === d.hull) o.selected = true;
        og.append(o);
      }
      fromUnit.append(og);
    }
    fromUnit.addEventListener('change', () => {
      if (fromUnit.value) this.edit(refit(d, fromUnit.value));
    });
    const hullOrder = [...HULL_IDS, ...[...groups.values()].flat()];
    const stepHull = (by: number) => {
      const i = hullOrder.indexOf(d.hull);
      this.edit(refit(d, hullOrder[(i + by + hullOrder.length) % hullOrder.length]));
    };
    const f = frameOf(d.hull);
    section(
      'Hull',
      this.choices(HULL_IDS, isScrapHull(d.hull) ? d.hull : undefined, (h) => HULL_NAMES[h], (h) => this.edit(refit(d, h)), hullTitle),
      this.stepper(fromUnit, stepHull, 'hull'),
      el('p', { class: 'hint' }, `${isScrapHull(d.hull) ? '' : `${(UNIT_DEFS[d.hull as UnitId] as UnitDef).name} hull · `}${f.weight[0].toUpperCase()}${f.weight.slice(1)} · ${f.hp} health · armour ${f.armor} · ${hullMove(d.hull)}`),
    );
    const slots = el('div', { class: 'slots' });
    d.weapons.forEach((id, slot) => {
      const part = weaponParts().find((p) => p.id === id)!;
      const b = el('button', { type: 'button', class: 'slot', title: 'Choose what goes here' });
      b.classList.toggle('on', this.browsing === slot);
      b.append(el('span', { class: 'where' }, `${slot === 0 ? 'Turret' : `Side ${slot}`} · ${hardpointsOf(d.hull)![slot]}`), el('strong', {}, part.name), el('span', { class: 'from' }, partSource(part)));
      b.addEventListener('click', () => {
        this.browsing = this.browsing === slot ? null : slot;
        this.buildPanel();
        this.buildSheet();
      });
      // Arrows step through the parts that fit here, in the browser's order (its search, filters and sort).
      const step = (by: number) => {
        const list = this.browsable(slot);
        if (list.length === 0) return;
        const i = list.findIndex((p) => p.id === id);
        const next = i < 0 ? list[by > 0 ? 0 : list.length - 1] : list[(i + by + list.length) % list.length];
        this.edit({ weapons: this.design.weapons.map((w, k) => (k === slot ? next.id : w)) });
      };
      slots.append(this.stepper(b, step, 'part'));
    });
    section('Weapons', slots);
    const systems: (SystemId | 'none')[] = ['none', ...SYSTEM_IDS];
    section(
      MAX_SYSTEMS > 1 ? `Systems (up to ${MAX_SYSTEMS})` : 'System',
      this.choices(systems, d.systems[0] ?? 'none', (s) => (s === 'none' ? 'None' : SYSTEM_NAMES[s]), (s) => this.edit({ systems: s === 'none' ? [] : [s] }), (s) => (s === 'none' ? 'No system' : SYSTEM_HINTS[s])),
      el('p', { class: 'hint' }, d.systems[0] ? SYSTEM_HINTS[d.systems[0]] : 'No system.'),
    );

    // View.
    const view = el('div', { class: 'seg' });
    const toggle = (label: string, on: boolean, flip: () => void, title: string) => {
      const b = el('button', { type: 'button', title }, label);
      b.classList.toggle('on', on);
      b.addEventListener('click', flip);
      view.append(b);
    };
    toggle('Turn', this.spin, () => {
      this.spin = !this.spin;
      this.buildPanel();
    }, 'Turn the design slowly on its pad');
    toggle('Beside', this.beside, () => {
      this.beside = !this.beside;
      this.populate();
      this.buildPanel();
    }, 'Stand the unit it’s compared with beside it, for size');
    const back = el('a', { href: './', title: 'Back to the main menu' }, 'Main menu');
    view.append(back);
    body.append(view, el('p', { class: 'hint' }, 'Left-drag orbits, right-drag pans, wheel zooms.'));
    this.panel.replaceChildren(el('header', {}, 'Garage'), body);
  }

  /** The right-hand card: the parts browser while a hardpoint is open, else the stat sheet. */
  private buildSheet(): void {
    if (this.browsing !== null) this.buildBrowser(this.browsing);
    else this.buildStats();
  }

  /** The parts that fit hardpoint `slot`, filtered and sorted as the browser's controls say. */
  private browsable(slot: number): WeaponPart[] {
    const q = this.filter.text.trim().toLowerCase();
    const list = weaponParts().filter((p) => {
      if (!fits(p, this.design.hull, slot)) return false;
      if (this.filter.doctrine && p.doctrine !== this.filter.doctrine) return false;
      if (this.filter.air === 'air' && p.weapon.targets === 'ground') return false;
      if (this.filter.air === 'ground' && p.weapon.targets === 'air') return false;
      if (q && !`${p.name} ${partSource(p)} ${p.weapon.projectile}`.toLowerCase().includes(q)) return false;
      return true;
    });
    const by: Record<SortKey, (p: WeaponPart) => number | string> = {
      dps: (p) => -gunStats(p.weapon).dps,
      range: (p) => -p.weapon.range,
      cost: (p) => this.costWith(slot, p),
      name: (p) => p.name,
    };
    const key = by[this.filter.sort];
    return list.sort((x, y) => {
      const a = key(x);
      const b = key(y);
      return typeof a === 'string' ? a.localeCompare(b as string) : a - (b as number);
    });
  }

  /** What the design would cost with `part` in hardpoint `slot`. */
  private costWith(slot: number, part: WeaponPart): number {
    const weapons = this.design.weapons.map((w, i) => (i === slot ? part.id : w));
    return designCost(designUnit({ ...this.design, weapons, name: '' })).strength;
  }

  /** The parts browser for one hardpoint: search, filters, sort, and a row per part that fits. */
  private buildBrowser(slot: number): void {
    const hardpoint = hardpointsOf(this.design.hull)![slot];
    const search = el('input', { type: 'search', placeholder: 'Search parts or units', value: this.filter.text, 'aria-label': 'Search parts', class: 'search' });
    search.addEventListener('input', () => {
      this.filter.text = search.value;
      fill();
    });
    const doctrine = el('select', { 'aria-label': 'Doctrine' });
    doctrine.append(el('option', { value: '' }, 'Every doctrine'));
    for (const id of DOCTRINE_IDS) {
      const opt = el('option', { value: id }, DOCTRINES[id].name);
      if (id === this.filter.doctrine) opt.selected = true;
      doctrine.append(opt);
    }
    doctrine.addEventListener('change', () => {
      this.filter.doctrine = (doctrine.value || null) as DoctrineId | null;
      fill();
    });
    const air = el('select', { 'aria-label': 'Targets' });
    for (const [v, label] of [['any', 'Any targets'], ['ground', 'Hits ground'], ['air', 'Hits aircraft']] as const) {
      const opt = el('option', { value: v }, label);
      if (v === this.filter.air) opt.selected = true;
      air.append(opt);
    }
    air.addEventListener('change', () => {
      this.filter.air = air.value as Garage['filter']['air'];
      fill();
    });
    const sort = el('select', { 'aria-label': 'Sort by' });
    for (const [v, label] of [['dps', 'Most damage'], ['range', 'Longest range'], ['cost', 'Cheapest design'], ['name', 'Name']] as const) {
      const opt = el('option', { value: v }, label);
      if (v === this.filter.sort) opt.selected = true;
      sort.append(opt);
    }
    sort.addEventListener('change', () => {
      this.filter.sort = sort.value as SortKey;
      fill();
    });
    const controls = el('div', { class: 'filters' });
    controls.append(doctrine, air, sort);
    const count = el('p', { class: 'hint' });
    const list = el('div', { class: 'part-list' });
    const now = this.costWith(slot, weaponParts().find((p) => p.id === this.design.weapons[slot])!);
    const fill = () => {
      const parts = this.browsable(slot);
      const top = { dps: Math.max(1, ...parts.map((p) => gunStats(p.weapon).dps)), range: Math.max(1, ...parts.map((p) => p.weapon.range)) };
      count.textContent = `${parts.length} part${parts.length === 1 ? '' : 's'} fit a ${hardpoint} hardpoint (power its own class or one smaller, size its own or one bigger).`;
      list.replaceChildren(
        ...parts.slice(0, 80).map((p) => {
          const g = gunStats(p.weapon);
          const cost = this.costWith(slot, p);
          const row = el('button', { type: 'button', class: 'part', title: `${p.name} (${p.class} power, ${p.size} size${p.lifted ? '' : ', drawn as a scrap gun'}): ${g.range} range, ${g.dps.toFixed(1)} dmg/s, hits ${g.targets === 'both' ? 'ground and air' : g.targets}${g.arc ? ', lobbed' : ''}` });
          row.classList.toggle('on', p.id === this.design.weapons[slot]);
          const delta = cost - now;
          const bars = el('span', { class: 'bars' });
          const bar = (v: number, label: string) => {
            const b = el('span', { class: 'bar', title: label });
            b.style.setProperty('--w', `${Math.round(Math.min(1, v) * 100)}%`);
            bars.append(b);
          };
          bar(g.dps / top.dps, `${g.dps.toFixed(1)} dmg/s`);
          bar(g.range / top.range, `range ${g.range}`);
          row.append(
            el('strong', {}, p.name),
            el('span', { class: 'from' }, `${partSource(p)} · ${p.class}${p.size !== p.class ? ` · ${p.size} size` : ''}`),
            bars,
            el('span', { class: `delta ${delta > 0.5 ? 'up' : delta < -0.5 ? 'down' : ''}` }, Math.abs(delta) < 0.5 ? '±0' : `${delta > 0 ? '+' : '−'}${Math.abs(delta).toFixed(0)}`),
          );
          row.addEventListener('click', () => {
            this.browsing = null;
            this.edit({ weapons: this.design.weapons.map((w, i) => (i === slot ? p.id : w)) });
          });
          return row;
        }),
      );
      if (parts.length > 80) list.append(el('p', { class: 'hint' }, `…and ${parts.length - 80} more: search or filter to narrow them.`));
    };
    fill();
    const close = el('button', { type: 'button', class: 'close', title: 'Back to the stat sheet' }, 'Done');
    close.addEventListener('click', () => {
      this.browsing = null;
      this.buildPanel();
      this.buildSheet();
    });
    const head = el('header', {}, `${slot === 0 ? 'Turret' : `Side ${slot}`} · ${hardpoint} hardpoint`);
    head.append(close);
    this.sheet.replaceChildren(head, search, controls, count, el('p', { class: 'hint' }, 'Bars: damage a second, range. The number is the change to the design’s cost.'), list);
    search.focus();
  }

  /** The stat sheet: the design against the unit it's compared with. */
  private buildStats(): void {
    const mine = statsOf(this.unit);
    const theirs = statsOf(this.compare);
    const vs = el('select', { 'aria-label': 'Compare with' });
    for (const u of compareList()) {
      const opt = el('option', { value: u.id }, u.name);
      if (u.id === this.compare.id) opt.selected = true;
      vs.append(opt);
    }
    vs.addEventListener('change', () => {
      this.compare = UNIT_DEFS[vs.value as UnitId] as UnitDef;
      this.rebuild();
    });
    const table = el('table');
    const head = el('tr');
    head.append(el('th'), el('th', {}, this.design.name), el('th', {}, this.compare.name));
    table.append(head);
    const range = (s: DesignStats) => Math.max(0, ...s.guns.map((g) => g.range));
    const rows: [string, (s: DesignStats) => number, (v: number) => string, boolean][] = [
      ['Health', (s) => s.hp, (v) => String(v), true],
      ['Armour', (s) => s.armor, (v) => String(v), true],
      ['Speed', (s) => s.speed, (v) => v.toFixed(2), true],
      ['Sight', (s) => s.sight, (v) => String(v), true],
      ['Damage a second', (s) => s.dps, (v) => v.toFixed(1), true],
      ['Longest range', range, (v) => String(v), true],
      ['Cost (strength)', (s) => s.cost.strength, (v) => v.toFixed(0), false],
      ['Build time', (s) => s.cost.build, (v) => `${v} s`, false],
    ];
    for (const [label, get, show, more] of rows) {
      const a = get(mine);
      const b = get(theirs);
      const tr = el('tr');
      const cell = el('td', {}, show(a));
      // Better or worse than the other unit: more is better, except for what it costs.
      if (Math.abs(a - b) > 1e-6) cell.className = a > b === more ? 'up' : 'down';
      tr.append(el('th', {}, label), cell, el('td', {}, show(b)));
      table.append(tr);
    }
    const guns = el('ul', { class: 'guns' });
    for (const g of mine.guns) {
      const at = g.targets === 'both' ? 'ground and air' : g.targets === 'air' ? 'air only' : 'ground';
      guns.append(el('li', {}, `${g.name}: range ${g.range}${g.arc ? ', lobbed' : ''}, ${g.dps.toFixed(1)} dmg/s, hits ${at}`));
    }
    // The cost breakdown: the plain strength, then each factor.
    const breakdown = el('ul', { class: 'guns' });
    breakdown.append(el('li', {}, `Strength from health, armour and damage: ${mine.cost.base.toFixed(0)}`));
    for (const f of mine.cost.factors) breakdown.append(el('li', {}, `${f.label}: ×${f.times.toFixed(2)}`));
    // Equal strength in the arena: four of the design against as many of the other as cost the same.
    const n = Math.max(1, Math.round((4 * mine.cost.strength) / theirs.cost.strength));
    const arena = el('button', { type: 'button', class: 'primary', title: `Four ${this.design.name}s against ${n} ${this.compare.name}${n > 1 ? 's' : ''}, about the same strength, round after round` }, 'Try it in the duel arena');
    arena.addEventListener('click', () => {
      location.href = arenaLink([{ unit: encodeDesign(this.design) as UnitId, count: 4 }], [{ unit: this.compare.id as UnitId, count: n }], 30, 0.4);
    });
    const compareRow = el('label', { class: 'row' });
    compareRow.append(el('span', {}, 'Compare with'), vs);
    const note = el('p', { class: 'hint' }, `Every design on ${isScrapHull(this.design.hull) ? `a ${frameOf(this.design.hull).weight} scrap hull` : `the ${(UNIT_DEFS[this.design.hull as UnitId] as UnitDef).name}’s hull`} has the same health and armour. Cost factors are first guesses until they're fitted by duels.`);
    this.sheet.replaceChildren(el('header', {}, 'Stat sheet'), compareRow, table, el('h3', {}, 'Guns'), guns, el('h3', {}, 'Cost'), breakdown, note, arena);
  }
}

/** Where a part comes from, for people: its unit, or the scrap heap. */
/** How a hull moves (tracked, wheeled...). */
function hullMove(h: string): string {
  return isScrapHull(h) ? HULLS[h].move : unitHull(h)!.unit.move;
}

function partSource(p: WeaponPart): string {
  if (!p.source) return 'Scrap heap';
  const unit = (UNIT_DEFS[p.source] as UnitDef).name;
  return p.doctrine ? `${unit}, ${DOCTRINES[p.doctrine].name}` : unit;
}
