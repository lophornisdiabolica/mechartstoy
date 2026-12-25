import * as THREE from 'three';
import { Entity, World } from '../core/ecs';
import { EventBus } from '../core/events';
import { Armed, Arsenal, Faction, makeTransform, Renderable, Tilt, Transform, Unit } from '../game/components';
import type { GameEvents } from '../game/context';
import { DOCTRINE_IDS, DOCTRINES } from '../game/doctrines';
import { FACTIONS } from '../game/factions';
import {
  defaultName,
  Design,
  designUnit,
  FRAMES,
  MAIN_NAMES,
  PART_LISTS,
  refit,
  SIDE_NAMES,
  starterDesign,
  statsOf,
  SYSTEM_HINTS,
  SYSTEM_NAMES,
  DesignStats,
  decodeDesign,
  encodeDesign,
} from '../game/garage';
import { HULLS, SystemId } from '../game/kits';
import { UNIT_DEFS, UnitDef, UnitId } from '../game/units';
import { MOVE_RULES } from '../world/moveClasses';
import { CameraRig } from '../render/cameraRig';
import { EntityView } from '../render/entityView';
import { setFactionPalette } from '../render/models';
import '../render/models/buildings';
import '../render/models/projectiles';
import '../render/models/units';
import '../render/models/kits';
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

function compareList(): UnitDef[] {
  const all = Object.values(UNIT_DEFS as Record<string, UnitDef>).filter((u) => u.category === 'vehicle' && MOVE_RULES[u.move].altitude === 0 && u.weapon.range > 0);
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
    const kit = change.kit ?? this.design.kit;
    // A name still the default follows the parts.
    const named = this.design.name !== defaultName(this.design.kit);
    this.design = { kit, name: change.name ?? (named ? this.design.name : defaultName(kit)) };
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

  private buildPanel(): void {
    const d = this.design;
    const kit = d.kit;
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
    name.addEventListener('change', () => this.edit({ name: name.value.trim() || defaultName(kit) }));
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

    // The parts.
    const frame = (h: (typeof PART_LISTS.hulls)[number]) => `${HULLS[h].name.replace('Scrap ', '')}`;
    const guns = (h: (typeof PART_LISTS.hulls)[number]) => 1 + HULLS[h].sides.length;
    section(
      'Hull',
      this.choices(PART_LISTS.hulls, kit.hull, frame, (h) => this.edit({ kit: refit(kit, h) }), (h) => `${FRAMES[h].weight} hull, ${guns(h)} gun${guns(h) > 1 ? 's' : ''}: ${FRAMES[h].hp} health, armour ${FRAMES[h].armor}, moves ${HULLS[h].move}`),
      el('p', { class: 'hint' }, `${FRAMES[kit.hull].weight[0].toUpperCase()}${FRAMES[kit.hull].weight.slice(1)} · ${guns(kit.hull)} hardpoint${guns(kit.hull) > 1 ? 's' : ''} · ${HULLS[kit.hull].move}`),
    );
    section('Main gun (turret)', this.choices(PART_LISTS.mains, kit.main, (g) => MAIN_NAMES[g], (g) => this.edit({ kit: { ...kit, main: g } })));
    kit.sides.forEach((g, i) => {
      section(
        kit.sides.length > 1 ? `Side hardpoint ${i + 1}` : 'Side hardpoint',
        this.choices(PART_LISTS.sides, g, (s) => SIDE_NAMES[s], (s) => this.edit({ kit: { ...kit, sides: kit.sides.map((o, k) => (k === i ? s : o)) } })),
      );
    });
    const systems: (SystemId | 'none')[] = ['none', ...PART_LISTS.systems];
    section(
      'System',
      this.choices(systems, kit.system ?? 'none', (s) => (s === 'none' ? 'None' : SYSTEM_NAMES[s]), (s) => {
        const { system: _, ...rest } = kit;
        this.edit({ kit: s === 'none' ? rest : { ...rest, system: s } });
      }, (s) => (s === 'none' ? 'No system' : SYSTEM_HINTS[s])),
      el('p', { class: 'hint' }, kit.system ? SYSTEM_HINTS[kit.system] : 'One system per design.'),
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

  /** The stat sheet: the design against the unit it's compared with. */
  private buildSheet(): void {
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
      ['Strength cost', (s) => s.cost.strength, (v) => v.toFixed(0), false],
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
    // Equal strength in the arena: four of the design against as many of the other as cost the same.
    const n = Math.max(1, Math.round((4 * mine.cost.strength) / theirs.cost.strength));
    const arena = el('button', { type: 'button', class: 'primary', title: `Four ${this.design.name}s against ${n} ${this.compare.name}${n > 1 ? 's' : ''}, about the same strength, round after round` }, 'Try it in the duel arena');
    arena.addEventListener('click', () => {
      location.href = arenaLink([{ unit: encodeDesign(this.design) as UnitId, count: 4 }], [{ unit: this.compare.id as UnitId, count: n }], 30, 0.4);
    });
    const compareRow = el('label', { class: 'row' });
    compareRow.append(el('span', {}, 'Compare with'), vs);
    const note = el('p', { class: 'hint' }, `Cost is fighting strength, what a battle charges for every unit. Every design on a ${FRAMES[this.design.kit.hull].weight} hull has the same health and armour.`);
    this.sheet.replaceChildren(el('header', {}, 'Stat sheet'), compareRow, table, el('h3', {}, 'Guns'), guns, note, arena);
  }
}
