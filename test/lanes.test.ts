import { describe, expect, it } from 'vitest';
import { Unit } from '../src/game/components';
import { Game } from '../src/game/game';
import { LaneId } from '../src/game/lanes';
import { defaultSettings } from '../src/game/settings';

const DT = 1 / 30;

describe('lanes', () => {
  it('waypoints are dry, roomy and reachable from both bases, even with lots of water', () => {
    for (let seed = 0; seed < 10; seed++) {
      for (const water of [0.5, 1]) {
        const s = defaultSettings();
        s.map.water = water;
        const game = new Game(seed * 7 + 1, { settings: s, populate: false, autoSpawn: false });
        const { lanes, nav, field } = game.ctx;
        for (const points of lanes.lanes(0, 1)) {
          for (const p of points) {
            expect(field.isWater(p.x, p.z)).toBe(false);
            for (const base of field.baseSites) expect(nav.connected(p, base)).toBe(true);
          }
        }
      }
    }
  });

  it('with nothing between the bases, two lanes swing wide of the centre lane', () => {
    const s = defaultSettings();
    s.map.outposts = 0;
    s.map.towns = 0;
    const game = new Game(3, { settings: s, populate: false, autoSpawn: false });
    expect(game.ctx.lanes.routes(0, 1).map((r) => r.via)).toEqual([null, null, null]);
    const [centre, north, south] = game.ctx.lanes.lanes(0, 1);
    expect(north[1].z).toBeGreaterThan(centre[1].z + game.field.depth * 0.15);
    expect(south[1].z).toBeLessThan(centre[1].z - game.field.depth * 0.15);
  });

  it('lanes run through each outpost and town between the bases', () => {
    const s = defaultSettings();
    s.map.outposts = 3;
    const game = new Game(8, { settings: s, populate: false, autoSpawn: false });
    const { field, lanes } = game.ctx;
    const routes = lanes.routes(0, 1);
    expect(field.outpostSites.length).toBe(3);
    // Every site between the two bases has a lane, through the site itself.
    const vias = routes.map((r) => r.via).filter((v) => v !== null);
    expect(vias.filter((v) => v!.kind === 'outpost').length).toBe(3);
    for (const r of routes) {
      if (r.via?.kind !== 'outpost') continue;
      const site = field.outpostSites[r.via.index];
      expect(Math.min(...r.points.map((p) => Math.hypot(p.x - site.x, p.z - site.z)))).toBeLessThan(5);
    }
    // The other way round is the same lanes, reversed.
    const back = lanes.routes(1, 0);
    expect(back.map((r) => r.via)).toEqual(routes.map((r) => r.via));
    expect(back[1].points[0]).toEqual(routes[1].points[2]);
  });

  it('waypoints come in order from each side', () => {
    const game = new Game(3, { populate: false, autoSpawn: false });
    const { lanes, field } = game.ctx;
    for (const faction of [0, 1]) {
      const home = field.baseSites[faction];
      let x = home.x;
      let z = home.z;
      const seen: number[] = [];
      for (let p = lanes.nextWaypoint(faction, 1 - faction, 1, x, z); p; p = lanes.nextWaypoint(faction, 1 - faction, 1, x, z)) {
        seen.push(p.x);
        x = p.x;
        z = p.z;
      }
      expect(seen.length).toBe(3);
      // Heading toward the enemy base the whole way.
      expect(seen.map((v) => Math.sign(v - home.x) * Math.sign(field.baseSites[1 - faction].x - home.x))).toEqual([1, 1, 1]);
    }
  });

  it('squads keep one lane per attack, and flanking 0 keeps everyone in the centre', () => {
    const game = new Game(5, { populate: false, autoSpawn: false });
    const { lanes } = game.ctx;
    const picks = new Set<LaneId>();
    for (let squad = 0; squad < 60; squad++) {
      const lane = lanes.laneFor(0, 1, 2, squad, 0.6);
      expect(lanes.laneFor(0, 1, 2, squad, 0.6)).toBe(lane);
      picks.add(lane);
      expect(lanes.laneFor(0, 1, 2, squad, 0)).toBe(0);
    }
    expect(picks.size).toBe(lanes.routes(0, 1).length);
  });

  it('battles spread out across the map', () => {
    const game = new Game(21);
    const [a, b] = game.field.baseSites;
    let outer = 0;
    let shots = 0;
    game.events.on('fired', (e) => {
      if (!game.world.has(e.entity, Unit)) return;
      const t = (e.x - a.x) / (b.x - a.x);
      const centre = a.z + (b.z - a.z) * t;
      shots++;
      if (Math.abs(e.z - centre) > game.field.depth * 0.18) outer++;
    });
    while (game.world.time < 300) game.step(DT);
    // Before lanes, almost no fighting happened out on the flanks.
    expect(outer / shots).toBeGreaterThan(0.06);
  }, 60000);

  it('with the High ground setting, rally points go up onto a crest nearby, never lower', () => {
    let higher = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const flat = defaultSettings();
      flat.map.hills = 2;
      flat.armies.highGround = false;
      const crest = defaultSettings();
      crest.map.hills = 2;
      crest.armies.highGround = true;
      const a = new Game(seed, { settings: flat, populate: false, autoSpawn: false });
      const b = new Game(seed, { settings: crest, populate: false, autoSpawn: false });
      const p = a.ctx.lanes.rally(0, 1, 0);
      const q = b.ctx.lanes.rally(0, 1, 0);
      expect(Math.hypot(p.x - q.x, p.z - q.z)).toBeLessThanOrEqual(14.01);
      expect(b.field.heightAt(q.x, q.z)).toBeGreaterThanOrEqual(a.field.heightAt(p.x, p.z));
      if (b.field.heightAt(q.x, q.z) > a.field.heightAt(p.x, p.z) + 0.5) higher++;
      expect(b.field.isWater(q.x, q.z)).toBe(false);
    }
    expect(higher).toBeGreaterThan(0);
  });

  it("a side's rally shift moves every one of its rally points", () => {
    const game = new Game(3, { settings: defaultSettings(), populate: false, autoSpawn: false });
    const { lanes } = game.ctx;
    const before = lanes.rally(0, 1, 0);
    lanes.shifts[0] = { x: 5, z: -3 };
    const after = lanes.rally(0, 1, 0);
    expect(after.x - before.x).toBeCloseTo(5);
    expect(after.z - before.z).toBeCloseTo(-3);
    expect(lanes.rally(1, 0, 0)).toEqual(new Game(3, { settings: defaultSettings(), populate: false, autoSpawn: false }).ctx.lanes.rally(1, 0, 0));
  });
});

describe('Lane waypoints', () => {
  it('never go back to one a unit has moved on from, however it is nudged', () => {
    const game = new Game(5, { populate: false, autoSpawn: false });
    const lanes = game.ctx.lanes;
    const points = lanes.lanes(0, 1)[0];
    expect(points.length).toBeGreaterThan(1);
    const first = points[0];
    // Level with the first waypoint: it counts as passed, then a nudge back mustn't bring it back.
    const passed = lanes.nextIndex(0, 1, 0, first.x, first.z);
    expect(passed).toBeGreaterThan(0);
    const [a, b] = [game.field.baseSites[0], game.field.baseSites[1]];
    const back = { x: first.x - (b.x - a.x) * 0.05, z: first.z - (b.z - a.z) * 0.05 };
    expect(lanes.nextIndex(0, 1, 0, back.x, back.z)).toBe(0);
    expect(lanes.nextIndex(0, 1, 0, back.x, back.z, passed)).toBe(passed);
  });
});
