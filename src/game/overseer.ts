import { Entity, System, World } from '../core/ecs';
import { Faction, Health, Hit, Parts, Plated, Racks, Renderable, Transform, Unit } from './components';
import { SimContext } from './context';
import { doctrineOf } from './doctrines';
import type { ProductionEntry } from './buildings';
import { ProjectileKind, UnitDef, UnitId, WeaponDef } from './units';
import * as D from '../core/dmath';

/*
 * Overseer (a boss's sandbox doctrine): an archive that learns what it's
 * fought with.
 *
 * Every weapon carries a tag, read from its projectile (`tagOf`): kinetic
 * (bullets, arrows, blades), blast (shells, rockets, artillery), fire or
 * energy (beams, rays, frost, sound). When one of its drones (`UnitDef.plated`)
 * is killed within `UnitDef.studies` of one of its archivist walkers or its
 * core walker, that studier sweeps a scanning beam over the wreck (a
 * 'studied' event) and the killer's tag gets a mark. LESSON_KILLS marks of one
 * tag fill a memory rack with that lesson: a side has RACKS of them, and once
 * they are full the oldest lesson gives way. Drones printed after that come
 * out plated against the tag the most racks hold (newest wins a tie), and
 * take PLATED_SHARE of that tag's damage; the plating shows in its colour
 * (`PLATING`), and is printed on: a drone keeps what it came out with.
 *
 * The core walker (its super, `UnitDef.racks`) wears the racks on its sides
 * (`Racks.lit`, one character per rack): they are its six wearing parts
 * (see parts.ts), so every sixth of its health it loses, a rack is shot out
 * and its lesson is forgotten, newest first (`Parts.wearOrder`, kept in
 * step with the lessons); while that walker lives the rack stays dark. When it dies, the racks it lost open
 * again, empty, for the next one; the lessons in the rest are kept.
 *
 * Its drones are printed "as needed" (`ProductionEntry.pick` 'drone'): lance
 * drones against armour, needle drones against infantry and ring drones
 * against aircraft, in proportion to what the enemy fields.
 *
 * Its defences ride on curators, four-legged walkers with two systems each
 * (`pick` 'guard', see guardFor): a dome curator (dome and hologram
 * projector) against kinetic fire, a screen curator (point defence and a
 * jamming mast) against blast and fire, a glitter curator (a haze of
 * micro-mirrors and a projector) against energy. Each kind starts equally
 * likely, and every rack holding a lesson it answers adds GUARD_BIAS to its
 * weight: the archive leans its defences toward what it has learned, without
 * ever building only one kind, and breaking the Core's racks takes the lean
 * away again.
 *
 * The rest of its army is grey copies (`Renderable.grey`, `pick` 'copy') of
 * units it has fought, on either end of a hit: a copy entry turns out an
 * enemy type of the same category it has met, weighted by how often, or its
 * own fallback before it has met any.
 */

export type Tag = 'kinetic' | 'blast' | 'fire' | 'energy';
export const TAGS: readonly Tag[] = ['kinetic', 'blast', 'fire', 'energy'];

/** Memory racks per side (and on the core walker). */
export const RACKS = 6;
/** Studied kills by one tag that make a lesson. */
export const LESSON_KILLS = 3;
/** Share of a hit a drone plated against its tag takes. */
export const PLATED_SHARE = 0.7;

/** The plating's colour for each tag: steel against blast, copper against fire, mirror against energy, ceramic against kinetic. */
export const PLATING: Readonly<Record<Tag, number>> = { kinetic: 0xe6dcc4, blast: 0x8a929c, fire: 0xc06a3a, energy: 0xd8eef4 };
/** One character per tag in `Racks.lit`; '-' an empty rack, 'x' a broken one. */
export const RACK_CHAR: Readonly<Record<Tag, string>> = { kinetic: 'k', blast: 'b', fire: 'f', energy: 'e' };

const KIND_TAG: Record<ProjectileKind, Tag> = {
  bullet: 'kinetic', arrow: 'kinetic', spine: 'kinetic', dart: 'kinetic', stone: 'kinetic', scrap: 'kinetic', seed: 'kinetic', vine: 'kinetic',
  shell: 'blast', missile: 'blast', artillery: 'blast', orbital: 'blast',
  flame: 'fire', acid: 'fire',
  beam: 'energy', ray: 'energy', frost: 'energy', hack: 'energy', sonic: 'energy', weld: 'fire',
};

/** A weapon's tag: blows in melee are kinetic, whatever they're drawn as. */
export function tagOf(w: WeaponDef): Tag {
  return w.melee ? 'kinetic' : KIND_TAG[w.projectile];
}

/** One side's archive: its racks (`null` empty), the racks shot out on its current core, marks toward the next lesson, and the enemy types it has met. */
export interface Archive {
  lessons: (Tag | null)[];
  /** Order the racks filled in, oldest first (rack indices). */
  order: number[];
  closed: boolean[];
  marks: Record<Tag, number>;
  seen: Map<string, number>;
}

export function archiveOf(ctx: SimContext, faction: number): Archive {
  const all = (ctx.archives ??= []);
  return (all[faction] ??= {
    lessons: new Array<Tag | null>(RACKS).fill(null),
    order: [],
    closed: new Array<boolean>(RACKS).fill(false),
    marks: { kinetic: 0, blast: 0, fire: 0, energy: 0 },
    seen: new Map(),
  });
}

/** Whether a side plays an archive doctrine (Overseer). */
export function archives(ctx: SimContext, faction: number): boolean {
  return faction >= 0 && doctrineOf(ctx, faction).archive !== undefined;
}

/** The tag a side's next drones are plated against, if it has learned anything. */
export function plating(ctx: SimContext, faction: number): Tag | null {
  const a = ctx.archives?.[faction];
  if (!a) return null;
  let best: Tag | null = null;
  let most = 0;
  let newest = -1;
  for (const tag of TAGS) {
    let n = 0;
    let last = -1;
    a.order.forEach((rack, k) => {
      if (a.lessons[rack] === tag) {
        n++;
        last = k;
      }
    });
    if (n > most || (n === most && n > 0 && last > newest)) {
      best = tag;
      most = n;
      newest = last;
    }
  }
  return best;
}

/** The rack string a core walker shows. */
export function rackString(ctx: SimContext, faction: number): string {
  const a = archiveOf(ctx, faction);
  return a.lessons.map((l, i) => (a.closed[i] ? 'x' : l ? RACK_CHAR[l] : '-')).join('');
}

/** Which weapon dealt a hit, from its source's def (cached: names are per def). */
const weaponCache = new Map<string, WeaponDef | null>();
function weaponOfHit(ctx: SimContext, by: Hit): WeaponDef | null {
  if (!by.weapon) return null;
  const key = `${by.source}|${by.weapon}`;
  const known = weaponCache.get(key);
  if (known !== undefined) return known;
  const unit = ctx.units[by.source as UnitId] as UnitDef | undefined;
  const building = (ctx.buildings as Record<string, { weapon?: WeaponDef } | undefined>)[by.source];
  const pool: WeaponDef[] = unit ? [unit.weapon, ...(unit.mounts ?? []).map((m) => m.weapon)] : building?.weapon ? [building.weapon] : [];
  const w = pool.find((p) => p.name === by.weapon) ?? null;
  weaponCache.set(key, w);
  return w;
}

/** How much of a hit `e` takes for its plating (1 unless it's plated against the hit's tag). */
export function platedShare(world: World, ctx: SimContext, e: Entity, by: Hit | null): number {
  if (!by) return 1;
  const tag = world.get(e, Plated)?.tag as Tag | undefined;
  if (!tag) return 1;
  const w = weaponOfHit(ctx, by);
  return w && tagOf(w) === tag ? PLATED_SHARE : 1;
}

/**
 * A unit of an archive side just came out (see spawnUnit): grey unless it's
 * one of its own, and a drone wears the side's current plating.
 */
export function archiveSpawned(world: World, ctx: SimContext, e: Entity, def: UnitDef, faction: number): void {
  const own = doctrineOf(ctx, faction).archive?.own ?? [];
  const r = world.get(e, Renderable);
  if (!r) return;
  // A hologram shows what it mimics, so it isn't grey.
  if (!own.includes(def.id as UnitId)) {
    if (def.decoy === undefined) r.grey = true;
    return;
  }
  if (def.plated) {
    const tag = plating(ctx, faction);
    if (tag) {
      world.add(e, Plated, { tag });
      r.model = `${def.model}:${tag}`;
    }
  }
  if (def.racks) {
    world.add(e, Racks, { lit: rackString(ctx, faction) });
    const parts = world.get(e, Parts);
    if (parts) parts.wearOrder = wearOrder(ctx, faction);
  }
}

/** Show a side's racks on its core walkers (the string is replaced, so the page sees the change). */
function showRacks(world: World, ctx: SimContext, faction: number): void {
  const lit = rackString(ctx, faction);
  for (const e of world.query(Racks, Faction)) {
    if (world.req(e, Faction).id !== faction) continue;
    const r = world.req(e, Racks);
    if (r.lit !== lit) r.lit = lit;
  }
}

/** Racks the core walkers break first as they're hurt (Parts.wearOrder): the newest lesson's, back to the oldest, then empty ones. */
function wearOrder(ctx: SimContext, faction: number): number[] {
  const a = archiveOf(ctx, faction);
  const out = [...a.order].reverse();
  for (let i = 0; i < RACKS; i++) if (!out.includes(i)) out.push(i);
  return out;
}

/** Keep a side's core walkers breaking their newest lesson's rack first. */
function orderWear(world: World, ctx: SimContext, faction: number): void {
  const order = wearOrder(ctx, faction);
  for (const e of world.query(Racks, Parts, Faction)) if (world.req(e, Faction).id === faction) world.req(e, Parts).wearOrder = order;
}

/** A core walker's rack was shot out (a `partBroke`, see parts.ts): its lesson is forgotten and the rack stays dark. */
function rackBroke(world: World, ctx: SimContext, e: Entity, rack: number): void {
  const faction = world.get(e, Faction)?.id ?? -1;
  if (faction < 0 || !world.has(e, Racks)) return;
  const a = archiveOf(ctx, faction);
  a.lessons[rack] = null;
  a.closed[rack] = true;
  a.order = a.order.filter((r) => r !== rack);
  showRacks(world, ctx, faction);
  orderWear(world, ctx, faction);
}

/** Learn a tag: a lesson after LESSON_KILLS marks, in a free rack, or over the oldest lesson. */
function learn(world: World, ctx: SimContext, faction: number, tag: Tag): void {
  const a = archiveOf(ctx, faction);
  if (++a.marks[tag] < LESSON_KILLS) return;
  a.marks[tag] = 0;
  let rack = a.lessons.findIndex((l, i) => l === null && !a.closed[i]);
  if (rack < 0) {
    if (a.order.length === 0) return; // every rack shot out
    rack = a.order.shift()!;
  }
  a.lessons[rack] = tag;
  a.order = a.order.filter((r) => r !== rack);
  a.order.push(rack);
  showRacks(world, ctx, faction);
  orderWear(world, ctx, faction);
}

/** The archive side's studier nearest a wreck at (x, z), within its reach. */
function studierNear(world: World, faction: number, x: number, z: number): Entity | null {
  let best: Entity | null = null;
  let bestD = Infinity;
  for (const e of world.query(Unit, Faction, Transform)) {
    const reach = world.req(e, Unit).def.studies;
    if (!reach || world.req(e, Faction).id !== faction) continue;
    const h = world.get(e, Health);
    if (!h || h.hp <= 0) continue;
    const t = world.req(e, Transform);
    const d = D.hypot(t.x - x, t.z - z);
    if (d <= reach && d < bestD) {
      best = e;
      bestD = d;
    }
  }
  return best;
}

/** Remember an enemy type met in a fight, for grey copies. */
function meet(ctx: SimContext, faction: number, id: string): void {
  const def = ctx.units[id as UnitId] as UnitDef | undefined;
  if (!def || !copyable(ctx, faction, def)) return;
  const seen = archiveOf(ctx, faction).seen;
  seen.set(id, (seen.get(id) ?? 0) + 1);
}

/** What a grey copy can be: no super, boat, train or segment, nothing its own, nothing that flies home to rearm, no hologram. */
function copyable(ctx: SimContext, faction: number, def: UnitDef): boolean {
  if (def.category === 'super' || def.category === 'air' || def.class === 'aircraft') return false;
  if (def.move === 'naval' || def.chain || def.capCost === 0 || def.fleet || def.decoy !== undefined) return false;
  return !(doctrineOf(ctx, faction).archive?.own ?? []).includes(def.id as UnitId);
}

/**
 * An archive side's production or wave entry, made concrete: a drone entry
 * picks its shell by what the enemy fields, a copy entry a type it has met.
 * Anything else is returned as it is (and nothing is drawn from the rng).
 */
export function resolveEntry(world: World, ctx: SimContext, faction: number, entry: ProductionEntry): ProductionEntry {
  if (!entry.pick) return entry;
  if (entry.pick === 'drone') return { ...entry, unit: droneFor(world, ctx, faction) };
  if (entry.pick === 'guard') return { ...entry, unit: guardFor(ctx, faction) };
  const fallback = ctx.units[entry.unit];
  const seen = ctx.archives?.[faction]?.seen;
  if (!seen || seen.size === 0) return entry;
  const options = [...seen].filter(([id]) => {
    const def = ctx.units[id as UnitId];
    return def.category === fallback.category;
  });
  if (options.length === 0) return entry;
  const total = options.reduce((s, [, n]) => s + n, 0);
  let roll = ctx.rng.range(0, total);
  const [id] = options.find(([, n]) => (roll -= n) <= 0) ?? options[0];
  const def = ctx.units[id as UnitId];
  return { unit: id as UnitId, weight: entry.weight, count: def.class === 'infantry' ? entry.count : 1 };
}

/** The drone shell to print: lance against armour, needle against infantry, ring against aircraft, as the enemy's army splits. */
function droneFor(world: World, ctx: SimContext, faction: number): UnitId {
  let armour = 1;
  let foot = 1;
  let air = 0;
  for (const e of world.query(Unit, Faction)) {
    const f = world.req(e, Faction).id;
    if (f < 0 || !ctx.sides.hostile(faction, f)) continue;
    const def = world.req(e, Unit).def;
    if (def.capCost === 0) continue;
    if (def.class === 'aircraft') air++;
    else if (def.class === 'infantry') foot++;
    else armour += def.category === 'super' ? 3 : 1;
  }
  // Infantry come in fours: a squad weighs about one vehicle.
  foot /= 3;
  let roll = ctx.rng.range(0, armour + foot + air);
  if ((roll -= armour) <= 0) return 'lanceDrone';
  if ((roll -= foot) <= 0) return 'needleDrone';
  return 'ringDrone';
}

/** Curators, and the lessons each one answers. */
export const GUARDS: readonly { unit: UnitId; answers: readonly Tag[] }[] = [
  { unit: 'domeCurator', answers: ['kinetic'] },
  { unit: 'screenCurator', answers: ['blast', 'fire'] },
  { unit: 'glitterCurator', answers: ['energy'] },
];
/** Weight a curator kind gains for each rack holding a lesson it answers (each starts at 1). */
export const GUARD_BIAS = 1;

/** The curator to build: any kind, leaning toward the ones that answer what the racks hold. */
export function guardFor(ctx: SimContext, faction: number): UnitId {
  const lessons = ctx.archives?.[faction]?.lessons ?? [];
  const weights = GUARDS.map((g) => 1 + GUARD_BIAS * lessons.filter((l) => l !== null && g.answers.includes(l)).length);
  let roll = ctx.rng.range(0, weights.reduce((a, b) => a + b, 0));
  for (let i = 0; i < GUARDS.length; i++) if ((roll -= weights[i]) <= 0) return GUARDS[i].unit;
  return GUARDS[GUARDS.length - 1].unit;
}

/** Studies kills and remembers what it fights; registered only when a side plays an archive doctrine. */
export function overseerSystem(ctx: SimContext): System {
  const deaths: { x: number; y: number; z: number; def: UnitDef; faction: number; killer: Hit | null }[] = [];
  ctx.events.on('unitDestroyed', (d) => {
    if (d.def.plated && d.killer && archives(ctx, d.faction)) deaths.push(d);
  });
  ctx.events.on('damaged', (d) => {
    if (!d.by || d.category === 'building') return;
    if (archives(ctx, d.faction) && d.by.faction >= 0 && ctx.sides.hostile(d.faction, d.by.faction)) meet(ctx, d.faction, d.by.source);
    else if (d.faction >= 0 && archives(ctx, d.by.faction) && ctx.sides.hostile(d.by.faction, d.faction)) meet(ctx, d.by.faction, d.victim);
  });
  // A rack shot out is forgotten at once, before its walker can die of the same hit (the world comes with the first update).
  let live: World | null = null;
  ctx.events.on('partBroke', (d) => {
    if (live) rackBroke(live, ctx, d.entity, d.part);
  });
  return {
    name: 'overseer',
    update(world) {
      live = world;
      for (const d of deaths) {
        const w = weaponOfHit(ctx, d.killer!);
        if (!w) continue;
        const studier = studierNear(world, d.faction, d.x, d.z);
        if (studier === null) continue;
        const t = world.req(studier, Transform);
        const lamp = world.req(studier, Unit).def.weapon.muzzleHeight;
        ctx.events.emit('studied', { fx: t.x, fy: t.y + lamp, fz: t.z, x: d.x, y: d.y + 0.5, z: d.z, faction: d.faction });
        learn(world, ctx, d.faction, tagOf(w));
      }
      deaths.length = 0;
      // A core walker gone: the racks it lost open again, empty, for the next.
      const a = ctx.archives;
      if (!a) return;
      a.forEach((archive, faction) => {
        if (!archive || !archive.closed.some((c) => c)) return;
        for (const e of world.query(Racks, Faction)) if (world.req(e, Faction).id === faction && (world.get(e, Health)?.hp ?? 0) > 0) return;
        archive.closed.fill(false);
      });
    },
  };
}
