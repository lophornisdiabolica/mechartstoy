/**
 * The little progress circle the inspect panel puts after a weapon, ability
 * or build (see game/readiness.ts): a pie that fills as it reloads or comes
 * along, and turns solid and bright once it's ready and waiting.
 */
export function dial(frac: number, title: string): HTMLSpanElement {
  const node = document.createElement('span');
  node.className = frac >= 1 ? 'dial ready' : 'dial';
  node.style.setProperty('--p', String(Math.max(0, Math.min(1, frac))));
  node.title = frac >= 1 ? `${title}: ready` : `${title}: ${Math.floor(frac * 100)}%`;
  return node;
}
