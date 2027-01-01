# Conventions

The rules the code follows, and the recipes for the most common changes.
Breaking the first three silently breaks things far from the change: battle
replays, the page's view of the worker's battle, and who fights whom.

## Rules and recipes

- **Data in components, logic in systems.** New behaviour is a new component
  plus a system, registered in `game.ts` in the right order.
- **Determinism.** The sim runs at a fixed 30 Hz and only uses `Rng`
  streams forked from the map seed. Don't use `Math.random()` in `game/` or
  `world/`.
- **Import cycles.** Many `game/` modules import each other in a ring
  (through `spawn.ts`, `outposts.ts`, `systems/production.ts`), so which one
  loads first depends on who imports what. A module-level constant computed
  from another module's export (`const R = CAPTURE_RADIUS + 6`) can see
  `undefined` and silently become NaN; use the import where it's needed, in
  a function, instead.
- **Coordinates.** x is the long axis, z across, y up. Heading 0 faces +x;
  models are built facing +x. Bases sit round the edge of the map in
  "seats" (`seatPoint` in `world/battlefield.ts`), starting on the west side;
  with two sides, faction 0 is on -x and faction 1 on +x.
- **Adding a unit.** Add an entry to `UNIT_DEFS` in `game/units.ts` (with a
  movement class and a role, below), register
  a model under its `model` key (see `render/models/units.ts`), and add it to
  its doctrine's wave table (`waves` in `game/doctrines.ts`) if reinforcement
  waves should bring it. A unit a doctrine
  fields, and a new doctrine, also need their words in the encyclopedia
  (`ui/encyclopediaText.ts`: a unit description, a doctrine's playstyle);
  `test/encyclopedia.test.ts` fails until they have them.
  Walkers' legs come from `render/models/units.ts`: `makeLeg` (straight),
  `armouredLeg` (a knee guard, longer feet) with `walker` for the walk and
  wrecks, or `talonLegs` (Talon's reverse-jointed legs) with `digiWalker`.
  Supers share parts (faction-coloured hull, light trim, grey legs, dark
  guns, a glass cockpit) but each gets its own silhouette.
- **An ability with a clock** (a recharge, a pulse, a batch) gets a progress
  circle in the inspect panel: if its state is on a component, add it to
  `readinessOf` in `game/readiness.ts`; if it lives inside a system, post it
  with `ctx.timers.set(e, label, share)` as the system runs and `drop` the
  entity when the system forgets it.
- **A segmented unit** (`UnitDef.chain`, `game/segments.ts`): the front is
  an ordinary unit; its segments are units too (each its own def, health and
  weapon, `capCost: 0`) with no AI, placed behind the front every tick
  (hanging like a rope with a bend limit, or on the front's exact path with
  `chain.track`) and never shoved by separation. Give segments that shoot
  `turret: true`: a turret-less unit turns its whole body to aim, which
  twists a segment across the line. `spawnUnit` makes the segments, so
  production, waves and tests need nothing extra. Code that hands out orders
  should skip `Segment` entities (they have no `Ai` anyway). Code that
  changes a unit's side must change its whole body (`bodyOf`): hacking and
  boarding turn a creature through its front, never a segment on its own,
  and a train (`chain.track`) can't be turned. A creature broken in the
  middle splits, the piece behind the gap becoming a front with a copy of
  the old front's `Ai`, so don't keep a front's segment list anywhere else.
  A train with `chain.perish` (the Land-train) loses its cars with its
  front: the death system kills them (`perish`, credited to the front's
  killer). Such a train takes the super cap by the car (`trainShare` in
  `caps.ts`): a whole one a full slot, one that's lost cars its share, so
  the next can start once a car is lost; the mech bay builds it slower
  while the broken train runs (`remnant`, `production.ts`: cars pooled by
  the slot whatever the cap, so 7 cars in a cap of 3 build the third train
  as one car does in a cap of 1), and its end doesn't restart the build. A train with `chain.road` (off the
  rails) keeps each car a full spacing behind the one in front and bent at
  most `ROAD_BEND` off it, so it may cut a corner; its cars' necks
  (`rig.neck`, a coupling's bellows) turn toward the car ahead.
  Friendly units take most of an overlap with a segment at once (it never
  gives way). A segment model can give its neck as `rig.neck`: it is turned
  and pitched toward the piece in front from `Segment.bend` and `lift`
  (mirrored).
  Railhead's track lengths are plain entities (a Transform, a model and a
  faction, no Building or Health), so nothing targets or routes round them;
  their wear lives in `ctx.tracks` and only blasts reach it.
- **Moving pads** (`UnitDef.rearms`): its side's aircraft rearm over the
  unit as over an airpad, wherever it is (`rearm` in `systems/ai.ts` takes
  the nearest pad of either kind). The Ironclad Sovereign is one.
- **A doctrine's own look** (`Doctrine.looks`): model keys its sides draw
  in place of shared ones, for units and buildings it borrows (the
  Ironclad's `crawler@ironclad` and its camp and yard). Only the drawing
  changes: footprints and mounts stay the shared model's, so a look keeps
  the turret where the original has it. The stage sets them per side with
  `setSideLooks` (`render/models.ts`), and the model viewer shows a
  doctrine's looks in its list.
- **Dropships** (`UnitDef.carries.home`, `systems/carriers.ts`): an
  aircraft carrier with `home` drops its squad, then goes home to rearm
  like any aircraft out of ammunition (it needs `UnitDef.ammo`), and is
  loaded again when it has set down (`rearm` in `systems/ai.ts`), not after
  `carries.every`. While enemies on the ground are within `FLY_WORTH` of
  its base it doesn't load (they can walk there) and fights with its gun,
  going back for a squad once they've gone. Carriers run with the unit abilities that sit beside
  production (`abilities`, on by default with `autoSpawn`), so a test of one needs
  `new Game(seed, { populate: false })`, or `abilities: true` with `autoSpawn: false` as duels do.
- **Missiles** (`UnitDef.warhead`, `WeaponDef.launches`, `game/salvo.ts`):
  a weapon with `launches` spawns that unit (an `air` unit with a `warhead`,
  no `Ai`) instead of firing a projectile, and `salvoSystem` flies it. That
  keeps "shot down by anti-air" free: missiles are ordinary aircraft to
  every targeting rule. Code that counts or orders an army should skip
  units with `def.warhead`, as `offensive.ts` does.
- **Units that change shape** (`UnitDef.modes`, `game/pivot.ts`): each
  shape is a unit type of its own (with its own model and mount), the two
  pointing at each other through `modes.to`, with the same `hp`. A switch
  keeps the entity and swaps its `Unit.def`, weapons, armour, mover and
  model in place (`becomes`). `Morph.pose` is copied to the page, and
  each shape's model takes `rig.morph(k)` along the same fold (0 one
  shape, 1 the other), so the new model starts where the old one ended.
  `doctrineUnits` lists both shapes. Who switches when is the Commander's
  (`commander/modes.ts`), by `modes.kind`.
- **Sound and moods** (`WeaponDef.shoves`, `.intimidates`, `game/howl.ts`,
  `game/moods.ts`): a sonic shot hurts like any other, then shoves the
  vehicles it hit or caught in its splash away from the shooter (a dash
  with `drowns`, carried by `dashSystem`: off a bridge or a shore into
  deep water it drowns, off a drop it falls to the ground below) and
  intimidates the infantry. A weapon with `rattles` (the subwoofer truck)
  rattles every ground unit it catches (`Moods.rattled`): its shots
  scatter wider (`moodSpread`, read in `systems/weapons.ts`), soldiers'
  most. A timed
  state on a unit is a field in `Moods` (copied to the page) with a
  cooldown after it (intimidation; Serum's enrage, `enrage` in
  `moods.ts`): add the next one there, and have the systems it changes
  read it (reload pace in `systems/weapons.ts`, speed in
  `systems/movement.ts`, the look in `render/entityView.ts`).
- **Breakable parts** (`UnitDef.parts`, `game/parts.ts`): the one way
  for a piece of a unit to be knocked out on its own (a shield, a factory
  deck, a memory rack); don't build another. `parts.ts` only keeps each
  part's health (`Parts.hp`, copied to the page, 0 broken) and emits
  `partBroke` / `partMended`; what a part is for stays in the doctrine's
  file, which reads `partStanding(world, e, i)` and listens for the events,
  indexing its own state by the part's place in the list. A part breaks
  one of two ways. **Placed** (`at`): shells and pellets pass a `HitAt` to
  `applyDamage` (shooter and impact point), and the hit lands on the
  standing part nearest the shooter among those whose `arc` faces it
  (`direct` parts only take straight shots). Nothing aims at a part: fire
  from one flank wears down that flank's part. A `soak` part keeps that
  share of the hit off the hull and takes it before armour (a shield);
  without `soak` the hull takes the whole hit and the part takes what got
  through the armour on top, so a part never makes its unit tougher.
  **Worn** (`wears`): one breaks for each 1/n of the hull's health gone, in
  `Parts.wearOrder`, which the doctrine may replace (for a rule like
  "newest lesson first"). `mends` brings a broken part back once the unit
  is at full health and unhurt that long; without it, it's gone for good.
  Melee, fire, gas and beams carry no `HitAt`, so they only hurt the hull:
  give a new damage path a `HitAt` if parts should feel it. Models show
  parts through `rig.parts(hp, defs)`. Units whose parts can't break
  (Antiquity's shield walls) get no `Parts` component.
- **Auras** (`UnitDef.aura`, `game/auras.ts`): the one way for a unit to
  make the allies round it fight better, so a boss's titan, a banner
  bearer and a campaign unit all use it; don't build another. Every half
  second each living leader marks its allies (`ctx.sides.allied`, itself
  too) within `radius` as `Inspired` (copied to the page). A unit in
  several auras takes the best of each multiplier, never the product.
  `damage` goes on a shot when it's fired (`Projectile.boost`; melee blows
  and shotgun pellets read it directly), `range` in `effectiveRange`,
  `pace` in the weapons system's reload, `guard` in `applyDamage`. An
  `element` limits it to units that fight in that element (`elementOf`,
  read from their weapons, so borrowed units count), `'any'` to every unit
  with one. The look is shared too: a dim ring of the aura's `color` goes out
  from the leader every few seconds (`auraPulse`), and each unit it leads
  has turning arcs of that colour under it (`render/auraMarks.ts`). Give
  an aura one or two effects big enough to see in a fight; a new effect
  goes in `AuraDef`, `Inspired`, the best-of merge, and the system that
  reads it.
- **Threads that share hits** (`UnitDef.links`, `game/lattice.ts`):
  linked units split whatever gets through the struck unit's armour
  evenly between every living unit in the chain (`applyDamage` asks
  `chainOf`; each share goes through `hurt`, so every unit in the chain
  gets its own `damaged` event and `lastHit`). Links form between units of
  one faction within the longer of the two reaches, snap past `SNAP` times
  that, never close a loop and never join chains past `MOST_IN_CHAIN`. A
  unit with `links` links on any side; on a Lattice side every vehicle and
  walker without its own takes `SIDE_LINKS`, so borrowed units link too;
  soldiers, aircraft and segments never do. `Linked` is copied to the page
  (render/threads.ts draws the threads); the system runs in every battle
  but does nothing with no unit that links. A `UnitDef.crown` fills with
  every hit on its chain, and a `crowned` weapon holds until it's full and
  empties it when it fires (the weapons system).
- **Weapons on the beat** (`WeaponDef.beat`, `game/horologe.ts`): a gun
  that's loaded and in reach holds until its side's beat (a function of
  sim time and the faction, so the page reads it without copying), fires
  in its place in the ripple, then reloads to the next beat it's due on.
  Its `cooldown` is a whole number of beats (`test/horologe.test.ts`
  holds it to that), so its damage per second and a side's strength read
  it as usual. A model that keeps the beat gives its rig a `beat(since)`
  (`render/models.ts`). On a Horologe side every other gun is put on the
  beat as well (`onTheBeat`, applied to the side's `ctx.mods` in
  `game.ts`): cooldown rounded to whole beats, burst (up to 8 shots) and
  then damage changed so damage per second stays the same, times
  `BEAT_BONUS` for the time it spends holding. Melee blows land on the
  beat too (harder, never more often); a missile launcher launches on the
  beat at the nearest whole number of beats, its missiles unchanged. Only
  Lumen's held beams and called-in strikes keep their own time. The
  weapons system also checks each gun against the side holding it every
  tick (`keepTime`; the converted weapon remembers the original in
  `offBeat`), so a unit boarded, hacked or welded onto a Horologe side
  keeps its beat, and goes back to its own time if it leaves.
- **Mines** (`ctx.mines`, `game/minefield.ts`): a unit with
  `UnitDef.lays` drops mines near the front (behind itself, or with
  `ahead` out toward the nearest enemy), never on water,
  roads, paving or bridge decks, and never within `CLEAR` (5 m) of water,
  ground tracked vehicles can't cross or a bridge's end, so every shore,
  cliff and narrow neck keeps a clear lane (mined-shut chokes stalled wet
  and rugged battles for an hour), up to a cap that grows
  with the map. Only vehicles set them off (`setsOff`). Each side knows
  its own and its allies' fields, and learns an enemy field when one goes
  off in view or an aircraft passes near it; from then on its vehicles
  route round that field (`mines.minding` adds a cost to the shared nav's
  `hazard` only while that side plans). The mines are copied to the page
  by version (`sim/mirror.ts`); `render/mines.ts` draws them. Fire cooks
  them off and so does a lightning arc landing on them. `mineSystem` is
  registered only when a side plays Minefield, so other battles don't
  change.
- **Squads that grow into teams** (Maelstrom; `game/maelstrom.ts`):
  with a doctrine's `banners`, `squadLineUp` (`systems/production.ts`)
  adds a banner bearer (and, every other team, a weathervane mortar) to every vehicle batch
  whose main unit has an element (`teamFor`), and production and waves
  note the squad as an element team (`noteTeam`). A team huddles at the
  rally point like a squad of foot (`rallyOffset` in `spawn.ts`), and
  `Lanes.laneFor` deals each element's teams onto one lane. A support
  unit with `escorts.squad` follows a frontline unit of its own squad
  before any other.
- **Weapon tags and copies** (`game/overseer.ts`): a weapon's tag
  (kinetic, blast, fire, energy) comes from its projectile kind (`tagOf`;
  melee is kinetic), so a new `ProjectileKind` needs a line in `KIND_TAG`.
  Plating changes damage in `applyDamage` through `platedShare`, and the
  copies an Overseer fields go through `resolveEntry` (production and
  waves; a `ProductionEntry.pick` of 'drone', 'copy' or 'guard'), so a new way of
  producing units should call it too. Copies can be any unit that isn't a
  super, aircraft, boat, train or segment (`copyable`): a unit whose
  behaviour needs its own doctrine's system has to work, or do nothing
  harmful, when another doctrine fields it. A grey copy is drawn by
  building its model for a stand-in faction (`greyOf` in
  `render/models.ts`), so models need nothing for it.
- **Shots for your own side** (`WeaponDef.heals`, `game/serum.ts`):
  targeting picks the ally in range with the most health missing
  (`patient`), and the projectile system mends it where the shot lands
  (`dose`) instead of hurting anything. With `patches` (Ironclad's
  deckhands, `game/ironclad.ts`) it mends machines on the ground instead
  of flesh and blood; such a short weapon should lob (`arc`), or the line
  of fire counts the very hull it's aimed at as in the way. Such a weapon counts in a side's
  strength by what it mends (`offensive.ts`), and its truck is hunted like
  a long gun while it's dosing (`commander/hunts.ts`). A weapon that
  hardly hurts but intimidates or rattles counts in a side's strength by
  `INTIMIDATION_WORTH` (`offensive.ts`), so the Commander doesn't take an
  army of subwoofer trucks for nothing.
- **A unit that sets down as a building for good** (`UnitDef.settles`,
  `game/bulwark.ts`; Bulwark's Keep): unlike a Nomad crawler
  (`UnitDef.deploys`), it's part of the army until it sets down, and never
  packs up. Set down, it no longer takes a super slot, so the mech bay
  builds the next one; `settles.most` and `settles.apart` bound how many
  stand and how close (a unit that can't set down fights on as it is).
  Give such a building `field: true` so it isn't rebuilt where it fell. A building with `crew` lets that many
  soldiers out when it's destroyed (bunker crews: no unit is ever inside
  a building).
- **Spotting for long guns** (`systems/targeting.ts`): a weapon whose
  range is more than its unit's sight shoots past its sight only at what
  an allied spotter sees. A spotter is a building with `spots`, a unit with
  `UnitDef.spots` (spots for anyone's guns), or a unit its own doctrine
  lists in `DoctrineDef.spotters` (Overwatch's spotters, Bastion's scouts).
  `Armed.spotter` holds whose eyes the current target came from, and
  firing on it sends a `spotted` event, drawn as a line. An aircraft can
  fly at its own `UnitDef.altitude` instead of its class's.
- **Ground patch fields** (`FrostField` with its `PatchRules`, `game/frost.ts`):
  frost, Verdant's tangle and Tempest's wet ground are the same coarse-grid
  field with different numbers. A new one goes in `SimContext`, in what
  `sim/mirror.ts` sends (`snapshot`/`apply`, like `tangle` and `wet`), and
  gets a `PatchLook` in `render/frostGround.ts` added in `render/stage.ts`.
  How they meet each other (the Ground reactions setting, on by default:
  the owner wants them as flavour wherever the effects meet) is in
  `game/reactions.ts`: rules by what an effect is (hot, wet, cold, vines),
  never by which doctrine laid it, and a product (steam, fire running
  along vines, hard ice) belongs to the side whose effect did the acting
  (the fire's, the frost's, the vines'). Fire, frost, tangle and wet share
  one grid, so a cell index means the same ground in each. Hard ice is
  frost with `FrostField.hard` set; the snapshot sends it to the page as
  a negative amount. Watered vines carry `FrostField.reach`, how many
  cells they crept from where they were laid (0 there); they creep no
  further than `VINE_REACH`, so rain that moves (the Thunderhead's) can't
  lead them across the map. The snapshot sends reach too, and the page
  sizes the vines by it.
- **Adding a building.** Add an entry to `BUILDING_DEFS` in
  `game/buildings.ts` (give it `production` to make units, or `weapon` to
  defend), register a model, and place it in `world/settlements.ts`.
- **Movement.** AI only sets `Mover.targetX/Z` (and `faceX/Z` for where to
  look when idle). The movement system goes straight when the line is clear,
  otherwise plans an A* route on the nav grid, steers around obstacles in
  the way, and sidesteps if it stops making progress. Overlapping units are
  pushed apart by separation (`separationSystem`): between friends the
  lighter one gives way more (`heft`: footprint, soldiers count half), up to
  1.4 times an even split for a soldier against a tank and down to 0.6 for
  a super, so infantry step aside for big units but a crowd can still
  jostle a wedged super loose. A unit with four times a soldier's heft
  doesn't steer round friendly soldiers in its way (`PLOW`); it drives on
  and they give way. Routes respect the
  unit's radius: the nav grid keeps a clearance map, so a Titan only plans
  through gaps it fits. Routes are shared and kept (Commander step 5): a
  map or building change only re-plans routes whose cells it touched
  (`NavObstacles.changedSince`, which remembers the last 256 changes), and
  a unit setting off from about where another just planned from (within
  two cells), to about the same place and of about the same size, takes
  that route for 2 seconds after it was planned, so a squad or task
  force plans once. On the 8-side large battle that cut route planning
  from about 45,000 plans in 5 minutes to 12,000. Spawning (`spawnSpot` in `systems/production.ts`)
  also checks there's room, and base layouts keep an apron clear in front of
  production doors.
- **Movement classes** (`world/moveClasses.ts`). Every unit has one, and
  plans on that class's nav grid (`ctx.navs.for(move)`; all grids share the
  building obstacles, and `ctx.nav` is the tracked-vehicle grid used for
  lanes and spawn spots). A class says how deep water it can enter
  (walkers wade shallows, hovers and amphibious units cross any water,
  boats stay in it), whether it can climb steep ground, and what slopes,
  water and towns cost it. Infantry find towns and outposts cheap, tanks
  and mechs find them dear, and walkers take slopes easily. Wheeled
  vehicles (trucks, buggies, carts) are tanks' quicker, fussier cousins:
  faster on roads, but slower up steep ground and through rough ground,
  and routes take them further round both. A straight line
  to the goal is only taken if it keeps to plain ground, and route
  smoothing never shortcuts across ground the route went round, so the
  costs show up as routes. A goal a class can't get to at all (a boat
  sent inland, or across a lake with no way round) becomes the nearest spot it can
  reach (`NavGrid.nearestInRegion`). The **ground layer** (`world/ground.ts`)
  adds a cost and a speed per class on top: roads are a little quicker for
  tracks and a good deal quicker for wheels, scrap is a slog for tanks and hovers but easy for long
  legs, dense forest slows vehicles. Bridge decks count as dry, level ground
  for every class but boats, which see the water underneath. Aircraft fly straight at `altitude`, only bump
  into other aircraft, and can only be shot by weapons whose `targets` is
  `air` or `both`.
- **Line of fire** (`game/lineOfFire.ts`). Direct-fire shots (bullets and
  shells, `arc: false`) are traced when fired and stop at the first
  building, rise in the ground or enemy unit in their way; a miss carries on
  past the target until it hits something or comes down. Allied units are
  see-through; allied buildings stop shots but take no damage. Targeting
  prefers enemies it has a clear shot at, a weapon holds fire while a
  building or the ground is in the way (`Armed.blocked`), and the AI moves
  the unit to a nearby spot with a clear shot (`Armed.spotX/Z`, from
  `firingSpot` in `systems/targeting.ts`). Lobbed weapons fly over
  everything, and flame licks round whatever's in the way. Buildings have a `height` for this, units use
  `unitHeight`. Infantry keep a little extra space between each other so
  splash catches fewer of them.
- **Roles** (`Role` in `game/units.ts`). *Frontline* units lead and close
  in. *Artillery* fires from near its longest range and backs away
  from enemies inside its minimum range. *Support* (Lattice's link drones, a few others) follows a little behind the
  nearest frontline ally and doesn't chase. Weapons reach up to 15%
  further from high ground (`effectiveRange` in `systems/targeting.ts`).
- **Armour** is a flat amount taken off every hit, down to a tenth of
  the hit (`damageThrough` in `systems/projectiles.ts`). Rifles barely
  scratch tanks and buildings; AT rockets get through a tank's armour but
  not much of a Titan's. Targeting counts a target the weapon is wasted on
  as further away (`hitWorth` in `systems/targeting.ts`), so rifles shoot
  infantry and rockets go for vehicles.
- **Territory** (`game/territory.ts`): a side's base and the ground round
  each outpost it or an ally holds. A unit that hasn't fired or been hit
  for 10 seconds heals there, and infantry squads (recorded by
  `recordSquad` when raised) get missing soldiers back one at a time,
  appearing beside the squad.
- **Unit caps** (`game/caps.ts`). Every unit has a `category` (infantry,
  vehicle, super) and counts `capCost(def)` (default 1) against that cap, unless it has a
  small cap of its own (`UnitDef.fleet`, Quartermaster's supply trucks), which takes none of
  the category's; ask `canBuild` before
  producing one, which also checks the super unit's outpost gate (if on). Caps are
  scaled by side strength like production. Outpost guards don't count.
- **Settings.** Tuning the player can change lives in `BattleSettings`
  (`game/settings.ts`). Systems read it from `ctx.settings` every tick, and
  use `ctx.units` / `ctx.buildings` (the definitions with multipliers
  applied) rather than `UNIT_DEFS` / `BUILDING_DEFS` directly. To add a
  setting: add it to the type and `defaultSettings()`, give it a range in
  `LIMITS`, a URL key in `ui/settingsUrl.ts` and a control in
  `ui/setupScreen.ts`.
- **Sides.** Any number of factions, each on a team. Never compare faction
  ids to decide who fights: ask `ctx.sides` (`game/sides.ts`), which owns
  `hostile` / `allied`, which enemy a team attacks, tide phases and who has
  been knocked out. Per-side arrays are sized by `ctx.sides.count`, and
  `field.baseSites[f]` is side f's base. `NEUTRAL` (-1) is the civilian
  town: nobody targets it, but splash damage hurts it.
- **Adding a key.** Give the action a name and default key in
  `KEY_ACTIONS` (`ui/keybinds.ts`), and have the handler ask
  `actionFor(key)` (or `keyOf(action)`) on each press rather than compare
  letters, so the player can rebind it and the Controls tab lists it.
  Tooltips that name a key use `keyLabel(action)`.
- **Adding a model.** Call `registerModel('key', faction => object3d)` and
  give entities `Renderable { model: 'key' }`. Use `setRig` to expose a
  `turret` (aimed automatically from the `Armed` component) or an `animate`
  hook (walk cycles etc.).
  `test/models.test.ts` builds every model and fails if two parts have
  faces in the same plane (z-fighting); make trim a touch larger or smaller
  than the part it sits on rather than flush. **No floating parts:** every
  part touches, or visibly rests on, the part under it (a turret on a hull
  or pedestal, a gun on its turret, a pod on a mount), in every pose the
  model takes, and the body sits on the ground on its wheels, tracks or
  legs rather than sinking into it. When a model's height changes, move
  what it carries with it, and check a screenshot (`npm run shot --
  --models ...`). `test/kits.test.ts` checks the kit models this way
  (every mesh touches the rest, in any aim), and `test/floating.test.ts`
  checks every model the same way, with no exemptions (only `MEANT`, for
  parts that float apart on purpose, such as scattered rubble). A
  building's parts may instead stand on the ground, or on something that
  does, so a flagpole or drums beside it needn't touch it. A gun on a
  pintle or raised mount gets a post up to its pivot (`gunPost`); a
  walker's pelvis reaches up into its torso.
- **Kits** (`game/kits.ts`): a unit put together from parts, a hull, a
  main gun, side guns and a system, on a base UnitDef (`assemble`). Its
  model key (`kit:<hull>:<guns>:<system>`) says what to draw, so the
  page builds it from the key (`render/models/kits.ts`, a model family:
  `registerModelFamily`) and `mountOf` works its mounts out from it. A
  new part goes in its table in `kits.ts` (stats and where it sits) and
  in the matching switch in `render/models/kits.ts`; `sampleKits()` puts
  it on every hull for the tests and the model viewer.
- **Effects** listen to game events (`fired`, `impact`, `unitDestroyed`) and
  never touch the simulation.
- **Transforms** keep previous-tick values (`px`, `py`, ...) so rendering can
  interpolate between sim steps. The snapshot system must stay first.
- **Deterministic maths** (`core/dmath.ts`). `Math.sin`, `cos`, `atan2`,
  `exp`, `log`, `pow`, `hypot` and `**` can differ in the last bit between
  JS engines, which over a battle makes a different battle. Sim code
  (`src/game`, `src/world`, `src/core`, `src/sim`) uses the `dmath`
  versions instead (`import * as DM from '../core/dmath'`); `+ - * / %`,
  `Math.sqrt`, `Math.floor` and the like are fine. `test/dmath.test.ts`
  fails if sim code calls the Math versions. Rendering and UI code can use
  `Math` freely.
- **A new map feature gets its own random stream.** Map generation
  (`generateBattlefield` in `world/battlefield.ts`) forks a separate `Rng`
  stream for each optional step (styles, outlines, high ground, water,
  traits, cities, extra towns, outposts, scars, dense forest), so a map
  without the feature comes out exactly as it did before the feature
  existed. Follow the same pattern; never draw from a shared stream for
  something optional.
- **The page's view of a battle** (`sim/mirror.ts`). In the browser the
  battle runs in a worker and the page reads a copy. Anything new the
  renderer or UI reads from the battle has to be added to what `mirror.ts`
  copies, or it will work with `?worker=0` and in tests but not in the real
  page. See [architecture.md](architecture.md).
- **Campaign code is pure and seeded.** `src/campaign/` changes state only
  through orders, draws every random number from a stream named by the
  campaign seed and what it's for (`stream` in `campaign/state.ts`), and
  never reaches into an AI. Same state and orders give the same next turn.
  See [systems/campaign.md](systems/campaign.md).
- **New features arrive as settings, off by default.** A battle feature
  that changes how battles play is built as a setting (with a URL key) so
  it can be sim-tested and watched on its own, and with it off, battles
  stay identical to main (the "Same battles as main" CI check). Several
  outpost kinds, map traits and the battle generator's levers work this
  way. Turning one on by default is a balance change: say so in the PR.
- **Comments explain why.** Files open with a header comment saying what
  the module is for and how it fits; keep it true when you change the
  module. Design references in comments use the names in
  [design/README.md](design/README.md) ("campaign plan, PR 3", "the
  campaign doc's C38", "battle generator, step 4").

## Mechanics that cut across systems

### Guns, muzzles and slopes

Every armed model with guns has a **mount** in `game/mounts.ts`: where its
turret turns, where its barrels pitch, and where each muzzle is. Shots,
muzzle flashes and smoke leave from the muzzle, and the models in
`render/models` are built round the same points (`test/mounts.test.ts`
poses every model and checks its muzzles are where the sim fires from, at
the end of a barrel). With several barrels, a burst takes turns along them
(a tower's twin guns go left, right, left) or, with `salvo: 'together'`,
fires them all at once (the Dreadnought's broadside, flame lances).
A turret that mustn't swing through the rest of the model gets an arc:
`yaw` either side of the nose, or of `bearing` (a land cruiser's aft
turret faces astern, `bearing: Math.PI`, and rests that way).

Tanks, trucks and hovers **lie along the ground** (`systems/tilt.ts`): a
plane through the ground on a ring round the hull gives its pitch and
roll, so it noses up a hill and leans along the side of one without
rocking over every bump or teetering on a peak narrower than itself, and
it rides on the rims of a dip rather than sinking into them. Walkers keep
their bodies level. Turrets turn on the tilted deck and barrels pitch
toward their target within the mount's limits: a tank perched above a
soldier at the foot of a slope can't dip its gun that far, so it holds
fire and moves to where it can (`elevationFor`, and the firing spots in
`systems/targeting.ts`). Lobbed weapons raise their barrels and racks
further the further they're shooting.

### More than one weapon, and melee

A unit (or building) has one **main weapon** (`UnitDef.weapon`, the `Armed`
component) and can carry more on **mounts of their own**
(`UnitDef.mounts`, the `Arsenal` component): a tank's roof machine gun, a
walker's flak pod, a mech's claw. Each picks its own target, turns its own
turret (its own entry in `game/mounts.ts`, which the model builds as
`rig.mounts`), pitches its own barrels and keeps its own cooldown, so a
tank can shell a tank with its cannon while its machine gun works on the
infantry round it. Only the main weapon steers the unit: what it chases,
where it stands and which way a turret-less hull turns. A fixed weapon on
a mount of its own fires when the hull happens to face its target.
A mount with `rides` sits on the main turret and is carried round with it
(the Paragon's shoulder cannon and rocket pod): `weaponMuzzle` turns its
pivot by the main turret's turn (`ridden` in `game/mounts.ts`), and the
model makes its turret a child of the main turret, flagged `rides` in
`rig.mounts`, so the entity view takes the main turret's turn off its own.
`game/arsenal.ts` goes over all of a unit's weapons for everything that
asks "is it fighting", "how strong is it" or "can it shoot aircraft"
(strength, the Commander's threat map and production advice, alertness,
healing, stats). An unarmed unit (the Quartermaster supply truck) still has a main weapon, with range 0 and damage 0: it never finds a target, so it never fires, and every system that reads `UnitDef.weapon` keeps working. Its model still needs a mount (game/mounts.ts); point its one muzzle at the front of the hull.

A weapon with `melee` (`MeleeDef`) is a **melee weapon**
(`systems/melee.ts`): it fires no projectile but lands a blow on what it's
touching. Its reach runs from the striker's own edge, so melee units close
to contact, and go straight at enemies rather than steering round them.
One in reach stops pressing and lets the weapons system turn it square if
it's turned well away (`ai.ts`, `MELEE_SQUARE`: a blocked press-in would
otherwise leave it facing wherever its path pointed, never able to swing)
or already nearly facing its target (`MELEE_HOLD`: pressing on into the
target slid its nose to and fro); in between, it presses in and turns as it
goes. All of it is physical: a `lunge` bounds the last
stretch in, a `knock` shoves the struck back (small things further than
big ones), a `sweep` catches enemies either side of the target too, and a
`charge` runs at a target it can see but not yet reach. The Commander
calls **charges** (`commander/charges.ts`): a melee squad with an enemy
group just past its sight, and the strength to take it, goes for it as a
squad, at a run, rather than waiting for it to walk into reach. The
`struck` event draws the blow: the body jabs forward, the model swings
(`rig.strike`), sparks fly the way it swung and a stomp kicks up dust.
Sabre's mechs use both.

A weapon on a mount of its own can **steer against some targets**
(`WeaponDef.steers: 'foot'`, `steeringArm` in `game/arsenal.ts`): while
the main weapon is aimed at something on foot (`onFoot`: infantry, or a
walker no bigger than a duelist), that weapon decides where the unit
stands instead, so Armsmaster's power suits walk into infantry with the
halberd and stand off from tanks with the rifle. Ask `steeringArm` or
`fightsHandToHand`, not `Armed.weapon.melee`, when the question is "is
this unit closing to contact". A weapon with `notFoot` never aims at
anything on foot (the suits' rocket pods).

A weapon with **`pellets: {count, cone}`** is a shotgun
(`game/breacher.ts`): `weapons.ts` hands each volley to `shotgun()`,
which deals every pellet as a hit of its own through `applyDamage` (so
armour is taken per pellet and `pierce` matters a lot), never hits its
own side, and draws `pellet` tracers (`render/pelletTrails.ts`). Its
damage per second (`weaponDps`, so its cost and strength) counts
`PELLETS_LAND` (0.8) of its pellets per shot, about the share that land in
battle: change that if the pellet model's accuracy changes. `buildingsOnly`
keeps a weapon (the breachers' demolition charge) off everything but
buildings; with `steers: 'any'` it still decides where they stand.
A weapon with **`tracer: true`** (railguns and coilguns) fires a slug
that lands in the instant it's fired: `fire()` traces the shot as usual
but gives the projectile no flight time, so the projectile system lands
it the same tick, and emits a `slug` event that `render/pelletTrails.ts`
draws as one thick streak (no shell is ever drawn in flight). Direct fire only.
Breacher's shield walkers carry their shield as a breakable unit part (see
**Breakable parts** above).

### Changing the map mid-battle

The map isn't fixed once generated. `Battlefield.paint(x, z, radius,
ground)` and `setGround(cells, ground)` lay a kind of ground (scrap, a
road), `addRoad` paves a line, `reshape(x, z, radius, fn)` changes heights
(a canal, a wall's footing) and `addBridge` adds a bridge. Each tells
everything listening through `onChange` which cells changed: the route
grids recompute those cells and their connected regions and bump their
version (so routes through those cells re-plan, as they do when buildings go up or down), and
the terrain mesh redraws them (and any road over them). Scrap from wrecks
(`game/scrap.ts`), dense forest being cleared (`world/woods.ts`) and the
god powers (`game/god.ts`: craters, quakes, the land brush, planted forest,
bridges) use it now; walls, canals and towns that engineers grow can use it later. Lanes,
outposts and the light scenery are still placed once, at the start.

