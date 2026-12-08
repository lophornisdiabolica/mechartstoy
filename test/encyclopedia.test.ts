import { describe, expect, it } from 'vitest';
import { ALL_DOCTRINE_IDS, DOCTRINES, doctrineUnits } from '../src/game/doctrines';
import { doctrineRoster } from '../src/ui/encyclopedia';
import { PLAYSTYLE, UNIT_TEXT } from '../src/ui/encyclopediaText';

describe('encyclopedia', () => {
  it('has words for every doctrine and every unit one fields', () => {
    for (const id of ALL_DOCTRINE_IDS) {
      expect(PLAYSTYLE[id], id).toBeTruthy();
      for (const r of doctrineRoster(DOCTRINES[id])) expect(UNIT_TEXT[r.unit], `${id}: ${r.unit}`).toBeTruthy();
    }
  });

  it('lists every unit a doctrine produces, with where it comes from', () => {
    for (const id of ALL_DOCTRINE_IDS) {
      const roster = doctrineRoster(DOCTRINES[id]);
      const listed = roster.map((r) => r.unit);
      for (const u of doctrineUnits(DOCTRINES[id])) expect(listed, `${id}: ${u}`).toContain(u);
      for (const r of roster) expect(r.from.length).toBeGreaterThan(0);
    }
    // Shared units come from the base's own buildings: Armour's riflemen from the barracks, the Lancer from its tank depot.
    const armour = doctrineRoster(DOCTRINES.armour);
    expect(armour.find((r) => r.unit === 'trooper')?.from).toContain('barracks');
    expect(armour.find((r) => r.unit === 'lancer')?.from).toEqual(['tankDepot']);
  });
});
