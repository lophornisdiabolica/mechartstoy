import { describe, expect, it } from 'vitest';
import { generateBattle } from '../src/campaign/generator';
import { CampaignSession } from '../src/campaign/session';
import { campaignHash } from '../src/campaign/state';
import { quickResolve, winChance } from '../src/campaign/quick';
import { Rng } from '../src/core/rng';

describe('a watched campaign', () => {
  it('keeps every turn and every battle, and a save of three numbers plays it again', () => {
    const s = new CampaignSession('strait', 'watch');
    expect(s.played).toBe(0);
    s.play(6);
    expect(s.played).toBe(6);
    expect(s.states).toHaveLength(7);
    const turns = [1, 2, 3, 4, 5, 6].filter((t) => s.battles(t).length);
    expect(turns.length).toBeGreaterThan(0);
    for (const t of turns) {
      for (const { record, request } of s.battles(t)) {
        expect(request.province.id).toBe(record.province);
        expect(request.turn).toBe(t);
        // Each can be set up as a real battle.
        expect(generateBattle(request).settings.factions.length).toBeGreaterThanOrEqual(2);
      }
    }
    const again = CampaignSession.load(JSON.parse(JSON.stringify(s.save())));
    expect(campaignHash(again.now)).toBe(campaignHash(s.now));
    expect(again.requests).toEqual(s.requests);
    s.playToEnd();
    expect(s.over).toBe(true);
    s.play(3);
    expect(s.states.at(-1)).toBe(s.now);
  });
});

describe('a turn in two halves (campaign plan PR 8)', () => {
  it('gives the same war whether battles are settled one by one, in any order, or all at once', () => {
    const a = new CampaignSession('strait', 'halves');
    a.play(8);
    const b = new CampaignSession('strait', 'halves');
    for (let t = 0; t < 8 && !b.over; t++) {
      const p = b.begin();
      // Settled back to front, as background workers might finish them.
      for (const k of [...p.reports.keys()].reverse()) b.quick(k);
      b.finish();
    }
    expect(campaignHash(b.now)).toBe(campaignHash(a.now));
  });

  it('asks for every battle of a turn before any is fought, with no army in two of them', () => {
    const s = new CampaignSession('strait', 'twice');
    for (let t = 0; t < 12; t++) {
      const p = s.begin();
      const ids = p.turn.battles.flatMap((b) => [...b.attackers.map((x) => x.army.id), ...b.defenders.map((d) => d.id)]);
      expect(new Set(ids).size).toBe(ids.length);
      for (const k of s.unsettled) s.quick(k);
      s.finish();
    }
  });

  it('uses a report it is given, saves it, and plays it again on load', () => {
    const s = new CampaignSession('strait', 'given', { mode: 'real', close: [0.25, 0.75] });
    let p = s.begin();
    while (!p.turn.battles.length) {
      s.finish();
      p = s.begin();
    }
    expect(p.real.every((r) => r)).toBe(true);
    const turn = p.turn.campaign.turn;
    // A made-up real result: the attackers lose, whatever quick-resolve would say.
    const report = { ...quickResolve(p.turn.battles[0].req, new Rng(1)), winner: 'defender' as const, quick: undefined };
    s.settle(0, report);
    expect(s.unsettled).toEqual(p.reports.slice(1).map((_, k) => k + 1));
    for (const k of s.unsettled) s.quick(k);
    s.finish();
    expect(s.battles(turn)[0].real).toBe(true);
    expect(s.battles(turn)[0].record.held).toBe(s.battles(turn)[0].record.defender);
    s.play(3);
    const again = CampaignSession.load(JSON.parse(JSON.stringify(s.save())));
    expect(again.resolve.mode).toBe('real');
    expect(campaignHash(again.now)).toBe(campaignHash(s.now));
    // A turn left under way keeps the reports already in.
    const q = again.begin();
    if (q.turn.battles.length) {
      again.settle(0, report);
      const back = CampaignSession.load(JSON.parse(JSON.stringify(again.save())));
      expect(back.pending?.reports[0]?.winner).toBe('defender');
    }
  });

  it('fights for real only the close battles in close mode', () => {
    const s = new CampaignSession('strait', 'close', { mode: 'close', close: [0.4, 0.6] });
    for (let t = 0; t < 10; t++) {
      const p = s.begin();
      p.turn.battles.forEach((b, k) => {
        const chance = winChance(b.req);
        expect(p.real[k]).toBe(chance >= 0.4 && chance <= 0.6);
      });
      for (const k of s.unsettled) s.quick(k);
      s.finish();
    }
    expect(new CampaignSession('strait', 'x').wantsReal(s.requests.flat()[0])).toBe(false);
  });
});
