/*
 * The keys the battle listens to, and which key does what. Each action has
 * one key the player can change in the settings menu's Controls tab
 * (settingsMenu.ts); the choice is remembered in this browser, like the
 * view prefs, never in the battle link. A few keys are fixed: Esc (cancel,
 * and back out of menus) and the arrow keys, which always pan the camera
 * alongside whatever the pan keys are.
 *
 * Keys are named the way the handlers already read them: `KeyboardEvent.key`
 * lowercased (so 'w', ' ' for Space, 'arrowup'). The handlers in app.ts,
 * controls.ts and cameraRig.ts ask `keyOf(action)` on each press, so a
 * rebind takes effect at once, in or out of a battle.
 */

export type KeyAction =
  | 'panForward' | 'panBack' | 'panLeft' | 'panRight'
  | 'turnLeft' | 'turnRight'
  | 'follow' | 'director' | 'unitCam' | 'tiltShift'
  | 'pause' | 'speedPause' | 'speed1' | 'speed2' | 'speed4' | 'god'
  | 'photo' | 'mute' | 'perf' | 'debug';

export interface KeyActionInfo {
  action: KeyAction;
  label: string;
  group: 'Camera' | 'Battle' | 'Other';
  key: string;
}

/** Every rebindable action with its default key, in the order the Controls tab lists them. */
export const KEY_ACTIONS: readonly KeyActionInfo[] = [
  { group: 'Camera', action: 'panForward', label: 'Pan forward', key: 'w' },
  { group: 'Camera', action: 'panLeft', label: 'Pan left', key: 'a' },
  { group: 'Camera', action: 'panBack', label: 'Pan back', key: 's' },
  { group: 'Camera', action: 'panRight', label: 'Pan right', key: 'd' },
  { group: 'Camera', action: 'turnLeft', label: 'Turn left', key: 'q' },
  { group: 'Camera', action: 'turnRight', label: 'Turn right', key: 'e' },
  { group: 'Camera', action: 'follow', label: 'Follow the fighting', key: 'f' },
  { group: 'Camera', action: 'director', label: 'Director camera', key: 'v' },
  { group: 'Camera', action: 'unitCam', label: 'Ride with a unit', key: 'u' },
  { group: 'Camera', action: 'tiltShift', label: 'Tilt-shift look', key: 't' },
  { group: 'Battle', action: 'pause', label: 'Pause / resume', key: ' ' },
  { group: 'Battle', action: 'speedPause', label: 'Pause', key: '1' },
  { group: 'Battle', action: 'speed1', label: '1× speed', key: '2' },
  { group: 'Battle', action: 'speed2', label: '2× speed', key: '3' },
  { group: 'Battle', action: 'speed4', label: '4× speed', key: '4' },
  { group: 'Battle', action: 'god', label: 'God powers', key: 'g' },
  { group: 'Other', action: 'photo', label: 'Photo mode', key: 'h' },
  { group: 'Other', action: 'mute', label: 'Mute', key: 'm' },
  { group: 'Other', action: 'perf', label: 'Performance overlay', key: 'p' },
  { group: 'Other', action: 'debug', label: 'Debug overlay', key: 'o' },
];

/** Keys that can't be given to an action: they keep their fixed jobs (function keys are left to the browser too). */
export const RESERVED_KEYS = ['escape', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'tab', 'enter'];

/** Modifier keys pressed on their own: never a binding. */
const MODIFIERS = ['shift', 'control', 'alt', 'meta', 'altgraph', 'capslock', 'os', 'fn', 'dead', 'unidentified', 'process'];

export type KeyBindings = Record<KeyAction, string>;

const STORAGE_KEY = 'mbt.keys';

export function defaultBindings(): KeyBindings {
  return Object.fromEntries(KEY_ACTIONS.map((a) => [a.action, a.key])) as KeyBindings;
}

/** Whether `key` (lowercased KeyboardEvent.key) can be bound to an action. */
export function bindable(key: string): boolean {
  return key.length > 0 && !RESERVED_KEYS.includes(key) && !MODIFIERS.includes(key) && !/^f\d{1,2}$/.test(key);
}

/**
 * Bindings from a saved JSON string: unknown actions and keys that can't be
 * bound are dropped, and a key claimed twice goes to the first action that
 * claims it, the other falling back to its default (or, if that's taken
 * too, to nothing being changed). Anything garbled gives the defaults.
 */
export function parseBindings(json: string | null): KeyBindings {
  const out = defaultBindings();
  let saved: unknown;
  try {
    saved = JSON.parse(json ?? '{}');
  } catch {
    return out;
  }
  if (!saved || typeof saved !== 'object') return out;
  let next = out;
  for (const a of KEY_ACTIONS) {
    const k = (saved as Record<string, unknown>)[a.action];
    if (typeof k === 'string' && bindable(k) && k !== next[a.action]) next = rebind(next, a.action, k);
  }
  return next;
}

/**
 * `bindings` with `action` on `key`. If another action had that key, the two
 * swap, so every action always has a key and no key does two things.
 */
export function rebind(bindings: KeyBindings, action: KeyAction, key: string): KeyBindings {
  const next = { ...bindings };
  const old = next[action];
  for (const a of KEY_ACTIONS) if (a.action !== action && next[a.action] === key) next[a.action] = old;
  next[action] = key;
  return next;
}

/** How a key is written for the player: 'Space', 'W', '↑'. */
export function keyName(key: string): string {
  const names: Record<string, string> = {
    ' ': 'Space', escape: 'Esc', arrowup: '↑', arrowdown: '↓', arrowleft: '←', arrowright: '→',
    backspace: 'Backspace', delete: 'Delete', insert: 'Insert', home: 'Home', end: 'End',
    pageup: 'Page Up', pagedown: 'Page Down',
  };
  if (names[key]) return names[key];
  return key.length === 1 ? key.toUpperCase() : key[0].toUpperCase() + key.slice(1);
}

// The live bindings, read by the key handlers on every press.
let current: KeyBindings = load();

function load(): KeyBindings {
  try {
    return parseBindings(localStorage.getItem(STORAGE_KEY));
  } catch {
    return defaultBindings();
  }
}

function save(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Not remembered this time; the keys still work until the page closes.
  }
}

/** The key an action is on now. */
export function keyOf(action: KeyAction): string {
  return current[action];
}

/** The key an action is on now, written for the player ('Space', 'G'). */
export function keyLabel(action: KeyAction): string {
  return keyName(current[action]);
}

/** Which action a pressed key does now, if any. */
export function actionFor(key: string): KeyAction | undefined {
  return KEY_ACTIONS.find((a) => current[a.action] === key)?.action;
}

export function currentBindings(): KeyBindings {
  return { ...current };
}

/** Put `action` on `key` (swapping with whatever had it) and remember it. */
export function setKey(action: KeyAction, key: string): void {
  current = rebind(current, action, key);
  save();
}

/** Back to the default keys, remembered. */
export function resetKeys(): void {
  current = defaultBindings();
  save();
}
