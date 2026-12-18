import { describe, expect, it } from 'vitest';
import { formatDuels, parseDuel, parseGroup, runDuel } from '../src/sim/duel';
import { arenaLink } from '../src/ui/arenaScreen';

describe('duels', () => {
  it('reads line-ups', () => {
    expect(parseGroup('tank*4+trooper*12')).toEqual([
      { unit: 'tank', count: 4 },
      { unit: 'trooper', count: 12 },
    ]);
    expect(parseGroup('lancer')).toEqual([{ unit: 'lancer', count: 1 }]);
    expect(parseDuel('tank*2 vs trooper*3').b).toEqual([{ unit: 'trooper', count: 3 }]);
    expect(() => parseGroup('tonk*2')).toThrow();
    expect(() => parseDuel('tank*2 trooper*3')).toThrow();
  });

  it('sets two groups on each other until one is gone, the same way every time', () => {
    const duel = parseDuel('tank*4 vs trooper*6');
    const r = runDuel(duel, 1);
    expect(r.winner).toBe('a');
    expect(r.sides[0]).toMatchObject({ units: 4, left: 4 });
    expect(r.sides[1]).toMatchObject({ units: 6, left: 0 });
    expect(r.sides[0].dealt).toBeGreaterThan(0);
    expect(r.seconds).toBeLessThan(60);
    expect(runDuel(duel, 1)).toEqual(r);
    expect(formatDuels([r, runDuel(duel, 2)])).toContain('tank*4 vs trooper*6');
  });

  it('writes arena links the arena reads back', () => {
    const a = parseGroup('tank*4+trooper');
    const b = parseGroup('lancer*2');
    const params = new URLSearchParams(arenaLink(a, b, 25, 0.8));
    const duel = parseDuel(params.get('arena')!);
    expect(duel.a).toEqual(a);
    expect(duel.b).toEqual(b);
    expect(params.get('gap')).toBe('25');
    expect(params.get('hills')).toBe('0.8');
  });
});
