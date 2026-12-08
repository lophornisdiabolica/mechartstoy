import { describe, expect, it } from 'vitest';
import { bindable, defaultBindings, KEY_ACTIONS, keyName, parseBindings, rebind } from '../src/ui/keybinds';

describe('key bindings', () => {
  it('gives every action its own default key', () => {
    const keys = Object.values(defaultBindings());
    expect(keys.length).toBe(KEY_ACTIONS.length);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys.every(bindable)).toBe(true);
  });

  it('swaps keys when a rebind takes one another action had', () => {
    const b = rebind(defaultBindings(), 'mute', 'g');
    expect(b.mute).toBe('g');
    expect(b.god).toBe('m');
    expect(new Set(Object.values(b)).size).toBe(KEY_ACTIONS.length);
  });

  it('reads saved bindings back, dropping what it can’t use', () => {
    const saved = JSON.stringify({ ...rebind(defaultBindings(), 'pause', 'k'), nonsense: 'x', photo: 'escape' });
    const b = parseBindings(saved);
    expect(b.pause).toBe('k');
    expect(b.photo).toBe('h');
    expect(parseBindings('not json')).toEqual(defaultBindings());
    expect(parseBindings(null)).toEqual(defaultBindings());
    // A key saved for two actions ends up on only one.
    const clash = parseBindings(JSON.stringify({ follow: 'z', director: 'z' }));
    expect(new Set(Object.values(clash)).size).toBe(KEY_ACTIONS.length);
  });

  it('keeps Esc, arrows, modifiers and function keys out of bindings', () => {
    for (const k of ['escape', 'arrowup', 'shift', 'control', 'f5', 'f12', 'tab']) expect(bindable(k)).toBe(false);
    for (const k of ['f', 'z', ' ', '7', ';']) expect(bindable(k)).toBe(true);
  });

  it('names keys for the player', () => {
    expect(keyName(' ')).toBe('Space');
    expect(keyName('w')).toBe('W');
    expect(keyName('pageup')).toBe('Page Up');
  });
});
