import type { BattleAudio } from '../audio/battleAudio';
import { CATEGORIES, defaultAudioPrefs, MIX_MAX } from '../audio/prefs';
import type { ShadowQuality, Stage } from '../render/stage';
import { el, segmented } from './dom';
import { loadViewPrefs, saveViewPrefs } from './viewPrefs';

/*
 * The settings menu, from the main menu: Audio, Graphics and Controls tabs.
 * Audio and the graphics that exist (shadows, resolution) are the same
 * settings as the in-battle panel's (audio/prefs.ts, viewPrefs.ts), so a
 * change in either place shows in the other. The rest is a shell for now:
 * the Controls tab lists the keys as they are, with rebinding still to
 * come, and graphics options not built yet are shown greyed out.
 */

/** Every key the battle listens to, for the Controls tab (see controls.ts, cameraRig.ts and app.ts). */
export const KEY_BINDINGS: { action: string; keys: string; group: string }[] = [
  { group: 'Camera', action: 'Pan', keys: 'W A S D / arrow keys' },
  { group: 'Camera', action: 'Turn', keys: 'Q / E' },
  { group: 'Camera', action: 'Follow the fighting', keys: 'F' },
  { group: 'Camera', action: 'Director camera', keys: 'V' },
  { group: 'Camera', action: 'Ride with a unit', keys: 'U' },
  { group: 'Camera', action: 'Tilt-shift look', keys: 'T' },
  { group: 'Battle', action: 'Pause / resume', keys: 'Space' },
  { group: 'Battle', action: 'Pause, 1×, 2×, 4× speed', keys: '1 / 2 / 3 / 4' },
  { group: 'Battle', action: 'God powers', keys: 'G' },
  { group: 'Battle', action: 'Cancel a power, let go of a unit', keys: 'Esc' },
  { group: 'Other', action: 'Photo mode', keys: 'H' },
  { group: 'Other', action: 'Mute', keys: 'M' },
  { group: 'Other', action: 'Performance overlay', keys: 'P' },
  { group: 'Other', action: 'Debug overlay', keys: 'O' },
];

type Tab = 'audio' | 'graphics' | 'controls';

export class SettingsMenu {
  private readonly root = el('div', { id: 'settings-menu', class: 'menu-screen', role: 'dialog', 'aria-label': 'Settings', hidden: '' });
  private readonly sync: (() => void)[] = [];
  private readonly panes = new Map<Tab, HTMLElement>();
  private readonly tabs: ReturnType<typeof segmented<Tab>>;

  constructor(
    private readonly audio: BattleAudio,
    private readonly stage: Stage,
    back: () => void,
  ) {
    const card = el('div', { class: 'card' });
    const head = el('header');
    const title = el('div', { class: 'title' });
    title.append(el('h1', {}, 'Settings'), el('p', {}, 'Remembered in this browser, not in the battle link.'));
    const backButton = el('button', { type: 'button', class: 'back', title: 'Back to the main menu (Esc)' }, 'Main menu');
    backButton.addEventListener('click', back);
    head.append(title, backButton);
    this.tabs = segmented<Tab>(
      [
        { label: 'Audio', value: 'audio' },
        { label: 'Graphics', value: 'graphics' },
        { label: 'Controls', value: 'controls' },
      ],
      (t) => this.showTab(t),
    );
    this.tabs.row.classList.add('tabs');
    const body = el('div', { class: 'body' });
    for (const [tab, build] of [['audio', () => this.buildAudio()], ['graphics', () => this.buildGraphics()], ['controls', () => this.buildControls()]] as const) {
      const pane = build();
      pane.classList.add('pane');
      this.panes.set(tab, pane);
      body.append(pane);
    }
    card.append(head, this.tabs.row, body);
    this.root.append(card);
    document.body.append(this.root);
    this.showTab('audio');
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  show(): void {
    this.root.hidden = false;
    this.refresh();
  }

  hide(): void {
    this.root.hidden = true;
  }

  private showTab(tab: Tab): void {
    this.tabs.set(tab);
    for (const [t, pane] of this.panes) pane.hidden = t !== tab;
    this.refresh();
  }

  private refresh(): void {
    for (const s of this.sync) s();
  }

  private slider(parent: HTMLElement, label: string, title: string, max: number, get: () => number, set: (v: number) => void, shown: (v: number) => string): HTMLElement {
    const wrap = el('label', { class: 'slider', title });
    const input = el('input', { type: 'range', min: '0', max: String(max), step: '0.01' });
    const value = el('span', { class: 'value' });
    input.addEventListener('input', () => {
      set(Number(input.value));
      this.audio.changed();
      this.refresh();
    });
    wrap.append(el('span', {}, label), input, value);
    parent.append(wrap);
    this.sync.push(() => {
      input.value = String(get());
      value.textContent = shown(get());
    });
    return wrap;
  }

  private check(parent: HTMLElement, label: string, title: string, get: () => boolean, set: (v: boolean) => void): void {
    const wrap = el('label', { class: 'check', title });
    const box = el('input', { type: 'checkbox' });
    box.addEventListener('change', () => {
      set(box.checked);
      this.audio.changed();
      this.refresh();
    });
    wrap.append(box, document.createTextNode(` ${label}`));
    parent.append(wrap);
    this.sync.push(() => (box.checked = get()));
  }

  /** The same sound settings as the in-battle Sound panel (controls.ts). */
  private buildAudio(): HTMLElement {
    const pane = el('section');
    const prefs = this.audio.prefs;
    const percent = (v: number) => `${Math.round(v * 100)}%`;
    this.check(pane, 'Mute (M)', 'Turn all sound off', () => prefs.muted, (v) => (prefs.muted = v));
    this.slider(pane, 'Master volume', 'Master volume', 1, () => prefs.volume, (v) => (prefs.volume = v), percent);
    this.slider(
      pane,
      'Focus',
      'How closely the sound follows the camera: low hears the whole battlefield about equally, high hears what’s on screen clearly and the rest as a muffled distance.',
      1,
      () => prefs.focus,
      (v) => (prefs.focus = v),
      (v) => (v < 0.15 ? 'Whole map' : v > 0.85 ? 'On screen' : percent(v)),
    );
    pane.append(el('h3', {}, 'Mix'));
    for (const c of CATEGORIES) {
      const row = this.slider(pane, c.label, c.title, MIX_MAX, () => prefs.mix[c.id], (v) => (prefs.mix[c.id] = v), (v) => (v === 0 ? 'Off' : percent(v)));
      if (c.id !== 'ambience') row.querySelector('input')!.addEventListener('change', () => this.audio.preview(c.id));
    }
    this.check(pane, 'Alerts heard map-wide', 'Hear alert chimes wherever they happen; off, they follow the focus like everything else', () => prefs.alertsEverywhere, (v) => (prefs.alertsEverywhere = v));
    const reset = el('button', { type: 'button', title: 'Put every sound setting back as it was' }, 'Reset sound');
    reset.addEventListener('click', () => {
      const d = defaultAudioPrefs();
      Object.assign(prefs, { ...d, mix: { ...d.mix } });
      this.audio.changed();
      this.refresh();
    });
    pane.append(reset);
    return pane;
  }

  private buildGraphics(): HTMLElement {
    const pane = el('section');
    const save = () => {
      saveViewPrefs({ ...loadViewPrefs(), shadows: this.stage.shadows, resolution: this.stage.renderScale });
      this.refresh();
    };
    const shadows = segmented<ShadowQuality>(
      [
        { label: 'High', value: 'high', title: 'Sharp shadows' },
        { label: 'Low', value: 'low', title: 'Softer, cheaper shadows' },
        { label: 'Off', value: 'off', title: 'No shadows: fastest with big armies' },
      ],
      (q) => {
        this.stage.shadows = q;
        save();
      },
    );
    this.sync.push(() => shadows.set(this.stage.shadows));
    const resolution = segmented<number>(
      [
        { label: 'Full', value: 1, title: "Drawn at the screen's full sharpness" },
        { label: '¾', value: 0.75, title: 'Three quarters as sharp: a little softer, about half the pixel work' },
        { label: '½', value: 0.5, title: 'Half as sharp: softer, a quarter of the pixel work (for big screens or a slow GPU)' },
      ],
      (r) => {
        this.stage.renderScale = r;
        save();
      },
    );
    this.sync.push(() => resolution.set(this.stage.renderScale));
    const row = (label: string, control: HTMLElement) => {
      const r = el('div', { class: 'labelled' });
      r.append(el('span', {}, label), control);
      pane.append(r);
    };
    row('Shadows', shadows.row);
    row('Resolution', resolution.row);
    // Not built yet: shown so the menu has its shape, greyed out.
    for (const label of ['Effects detail', 'Scenery density', 'Anti-aliasing']) {
      const placeholder = el('div', { class: 'seg' });
      placeholder.append(el('button', { type: 'button', disabled: '' }, 'Coming later'));
      row(label, placeholder);
    }
    pane.append(el('p', { class: 'hint' }, 'The camera, tilt-shift and overlays are in the panel during a battle.'));
    return pane;
  }

  private buildControls(): HTMLElement {
    const pane = el('section');
    pane.append(el('p', { class: 'hint' }, 'Rebinding keys isn’t built yet; these are the keys as they are.'));
    const table = el('table', { class: 'keys' });
    let group = '';
    for (const k of KEY_BINDINGS) {
      if (k.group !== group) {
        group = k.group;
        const head = el('tr');
        head.append(el('th', { colspan: '3' }, group));
        table.append(head);
      }
      const tr = el('tr');
      const rebind = el('td');
      rebind.append(el('button', { type: 'button', disabled: '', title: 'Not built yet' }, 'Rebind'));
      tr.append(el('td', {}, k.action), el('td', {}, ''), rebind);
      tr.children[1].append(el('kbd', {}, k.keys));
      table.append(tr);
    }
    pane.append(table);
    return pane;
  }
}
