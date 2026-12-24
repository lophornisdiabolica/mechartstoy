import type { BattleAudio } from '../audio/battleAudio';
import { CATEGORIES, defaultAudioPrefs, MIX_MAX } from '../audio/prefs';
import type { ShadowQuality, Stage } from '../render/stage';
import { el, segmented } from './dom';
import { bindable, currentBindings, defaultBindings, KEY_ACTIONS, KeyAction, keyName, RESERVED_KEYS, resetKeys, setKey } from './keybinds';
import { LegionColours, setLegionColours } from '../render/models/units';
import { loadViewPrefs, saveViewPrefs } from './viewPrefs';

/*
 * The settings menu, from the main menu: Audio, Graphics and Controls tabs.
 * Audio and the graphics that exist (shadows, resolution) are the same
 * settings as the in-battle panel's (audio/prefs.ts, viewPrefs.ts), so a
 * change in either place shows in the other. The Controls tab rebinds the
 * battle's keys (keybinds.ts holds them and remembers the choice). Graphics
 * options not built yet are shown greyed out.
 */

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
    this.stopListening();
    this.root.hidden = true;
  }

  private showTab(tab: Tab): void {
    this.stopListening();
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
    this.check(pane, 'Mute', 'Turn all sound off', () => prefs.muted, (v) => (prefs.muted = v));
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
    row('Legionaries', legionControl(this.sync).row);
    // Not built yet: shown so the menu has its shape, greyed out.
    for (const label of ['Effects detail', 'Scenery density', 'Anti-aliasing']) {
      const placeholder = el('div', { class: 'seg' });
      placeholder.append(el('button', { type: 'button', disabled: '' }, 'Coming later'));
      row(label, placeholder);
    }
    pane.append(el('p', { class: 'hint' }, 'The camera, tilt-shift and overlays are in the panel during a battle.'));
    return pane;
  }

  /** The action waiting for its new key, while the Controls tab listens for one. */
  private listening: { action: KeyAction; stop: () => void } | null = null;

  private stopListening(): void {
    const was = this.listening;
    this.listening = null;
    was?.stop();
  }

  /** Wait for the next key press and put `action` on it; Esc gives up. */
  private listen(action: KeyAction, button: HTMLButtonElement, note: HTMLElement): void {
    this.stopListening();
    button.textContent = 'Press a key…';
    button.classList.add('listening');
    note.textContent = '';
    const onKey = (e: KeyboardEvent) => {
      // Ahead of every other key handler, so the press doesn't also do its old job.
      e.preventDefault();
      e.stopImmediatePropagation();
      const key = e.key.toLowerCase();
      if (key === 'escape') return this.stopListening();
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (!bindable(key)) {
        if (RESERVED_KEYS.includes(key)) note.textContent = `${keyName(key)} keeps its own job; pick another key.`;
        return;
      }
      const before = currentBindings();
      setKey(action, key);
      const swapped = KEY_ACTIONS.find((a) => a.action !== action && before[a.action] === key);
      this.stopListening();
      if (swapped) note.textContent = `${swapped.label} moved to ${keyName(before[action])}.`;
    };
    window.addEventListener('keydown', onKey, true);
    this.listening = {
      action,
      stop: () => {
        window.removeEventListener('keydown', onKey, true);
        button.classList.remove('listening');
        this.refresh();
      },
    };
  }

  private buildControls(): HTMLElement {
    const pane = el('section');
    pane.append(el('p', { class: 'hint' }, 'Click Rebind, then press the new key (Esc to cancel). A key another action had swaps over to it. The arrow keys always pan, and Esc always cancels.'));
    const note = el('p', { class: 'hint key-note', 'aria-live': 'polite' });
    const table = el('table', { class: 'keys' });
    let group = '';
    for (const k of KEY_ACTIONS) {
      if (k.group !== group) {
        group = k.group;
        const head = el('tr');
        head.append(el('th', { colspan: '3' }, group));
        table.append(head);
      }
      const tr = el('tr');
      const key = el('kbd');
      const keyCell = el('td');
      keyCell.append(key);
      const button = el('button', { type: 'button', title: `Choose a new key for ${k.label.toLowerCase()}` }, 'Rebind');
      button.addEventListener('click', () => {
        if (this.listening?.action === k.action) this.stopListening();
        else this.listen(k.action, button, note);
      });
      const rebind = el('td');
      rebind.append(button);
      tr.append(el('td', {}, k.label), keyCell, rebind);
      table.append(tr);
      this.sync.push(() => {
        const bound = currentBindings()[k.action];
        key.textContent = keyName(bound);
        key.classList.toggle('changed', bound !== defaultBindings()[k.action]);
        if (this.listening?.action !== k.action) button.textContent = 'Rebind';
      });
    }
    const reset = el('button', { type: 'button', class: 'reset-keys', title: 'Put every key back to how it started' }, 'Reset to defaults');
    reset.addEventListener('click', () => {
      this.stopListening();
      resetKeys();
      note.textContent = 'Every key is back to its default.';
      this.refresh();
    });
    pane.append(table, note, reset);
    return pane;
  }
}

/**
 * Antiquity's legionary colours (see LegionColours): a display choice,
 * remembered with the view prefs and applied at once to legionaries already
 * on the field. The model viewer offers the same control.
 */
export function legionControl(sync?: (() => void)[]): ReturnType<typeof segmented<LegionColours>> {
  const control = segmented<LegionColours>(
    [
      { label: 'Classic', value: 'classic', title: 'Red crest and shield, bronze helmet and rims, on every side' },
      { label: 'Side colour', value: 'side', title: "The side's colour in place of the red; bronze kept" },
      { label: 'Side + trim', value: 'trim', title: "The side's colour in place of the red, and its second colour in place of the bronze" },
    ],
    (c) => {
      setLegionColours(c);
      control.set(c);
      saveViewPrefs({ ...loadViewPrefs(), legion: c });
    },
  );
  const refresh = () => control.set(loadViewPrefs().legion);
  refresh();
  sync?.push(refresh);
  return control;
}
