import { el } from './dom';

/*
 * The main menu: the first screen, over a battle playing behind as a
 * backdrop. The ways on: the sandbox battle setup (setupScreen.ts), the
 * campaign (campaignScreen.ts), the garage (garage.ts, its own page, where
 * units are designed from parts), settings (settingsMenu.ts), the
 * encyclopedia (encyclopedia.ts), and two testing tools: the duel arena
 * (arenaScreen.ts) and the model viewer (modelViewer.ts, which opens as
 * its own page). App decides which screen is up; a page link with battle
 * settings in it skips the menu and opens the setup.
 */

export interface MainMenuCallbacks {
  sandbox(): void;
  campaign(): void;
  garage(): void;
  settings(): void;
  encyclopedia(): void;
  arena(): void;
  models(): void;
}

export class MainMenu {
  private readonly root = el('div', { id: 'main-menu', class: 'menu-screen', role: 'dialog', 'aria-label': 'Main menu', hidden: '' });

  constructor(callbacks: MainMenuCallbacks) {
    const card = el('div', { class: 'card narrow' });
    const head = el('header');
    const title = el('div', { class: 'title' });
    title.append(el('h1', {}, 'Mech Battle Toy'), el('p', {}, 'Armies of mechs that fight on their own. Pick the battles, and steer them.'));
    head.append(title);
    const buttons = el('div', { class: 'body choices' });
    const entries: [string, string, () => void, boolean?][] = [
      ['Sandbox battle', 'Set up a single battle: sides, doctrines, map and rules', () => callbacks.sandbox(), true],
      ['Campaign', 'Nations fighting over a map of provinces, a turn at a time', () => callbacks.campaign()],
      ['Garage', 'Design your own units from hulls, guns and systems', () => callbacks.garage()],
      ['Settings', 'Audio, graphics and controls', () => callbacks.settings()],
      ['Encyclopedia', 'The doctrines, how they fight, and every unit', () => callbacks.encyclopedia()],
      ['Duel arena', 'Pit two hand-picked groups of units against each other, round after round', () => callbacks.arena()],
      ['Model viewer', 'Every unit and building of a doctrine, up close', () => callbacks.models()],
    ];
    for (const [label, hint, go, primary] of entries) {
      const b = el('button', { type: 'button', class: primary ? 'choice primary' : 'choice' });
      b.append(el('strong', {}, label), el('span', {}, hint));
      b.addEventListener('click', go);
      buttons.append(b);
    }
    card.append(head, buttons);
    this.root.append(card);
    document.body.append(this.root);
  }

  get visible(): boolean {
    return !this.root.hidden;
  }

  show(): void {
    this.root.hidden = false;
  }

  hide(): void {
    this.root.hidden = true;
  }
}
