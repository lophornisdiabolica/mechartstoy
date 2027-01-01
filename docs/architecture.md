# Architecture

A TypeScript + three.js browser game (Vite; a Tauri desktop build in
`src-tauri/`), about 66k lines in `src/` and 13k in `test/`. Two layers:
**battles**, a deterministic real-time simulation that plays itself, and
the **campaign**, a turn-based layer above it that generates battles and
reads their results. Every file opens with a header comment saying what
it's for; read that before the code.

## Layers and what may import what

```
core/      ECS, fixed-step loop, seeded Rng, deterministic maths, events, spatial grid
  ▲
world/     the battlefield as data: terrain, water, towns, roads, nav grids (no rendering)
  ▲
game/      the battle simulation: components, unit/building/doctrine data, systems, Commander AI
  ▲
campaign/  provinces, turns, orders, strategic AI, battle generator, quick-resolve
sim/       headless tools (sims, bench, duel, trace, leaks) and the Web Worker that runs a battle
  ▲
render/    three.js view of a battle: reads game state, never changes it
audio/     synthesized sound, driven by game events
ui/        main menu, setup screen, campaign screen, settings menu, encyclopedia, panels, overlays;
           changes a battle only via Game.command
app.ts     session flow: one renderer and loop, a battle at a time, menus in between
main.ts    entry point (?models opens the model viewer instead)
```

`core`, `world`, `game` and `campaign` never import `render`, `ui` or
`audio`: they have to run headless in Node for the tests and every tool.
Keep it that way.

## How a battle runs

The simulation and the renderer are separate. The game can run headless
(the tests do this), and the renderer only reads game state.

In the browser the battle plays in a Web Worker (`src/sim/simWorker.ts`),
so the sim and the drawing use separate CPU cores. The page builds its own
copy of the battle from the same seed and settings, a view `Game` with no
systems, and after each batch of ticks the worker sends what changed:
positions, the components the page reads, events, map changes, fallen
trees and the side, outpost and order state (`src/sim/mirror.ts`). The
renderer and UI read the view exactly as they'd read the real game, and
player commands (rally, stance, dropping units, live settings) go to the
worker through `Game.command`. A page feature that reads something new
from the battle adds it to what mirror.ts copies. What only one entity
needs, the page asks for by entity instead and the worker sends it with
each frame: the unit camera's goal, and the inspect panel's progress
circles (`game/readiness.ts`, `Frame.readiness`). `?worker=0` plays the
battle on the page instead, as before.

The campaign screen has background battle workers too
(`src/sim/battlePool.ts` and `fightWorker.ts`): each plays one campaign
battle headless to its end and sends back only its `BattleReport`, so a
turn's battles are fought side by side while you watch one. A watched
campaign battle that counts asks the sim worker for its report when it
ends (`report` on the start message).

A battle starts from `BattleSettings` (`game/settings.ts`: everything the
setup screen or the campaign's battle generator sets) and a seed.
`new Game(seed, { settings })` (`game/game.ts`; the seed is hashed from
the settings' seed string, and tests turn off `populate` and `autoSpawn`
for controlled scenarios; `abilities` keeps carriers, holograms and the
like running without production, and `mending: false` stops units falling
back to mend, which duels use) generates the battlefield
(`generateBattlefield` in `world/battlefield.ts`), builds the shared
context (`SimContext`, `game/context.ts`) and registers the systems.

**The tick** runs at 30 Hz. Systems run in the order `game.ts` registers
them, and the order matters:

1. **Snapshot** (previous-tick positions for render interpolation; must
   stay first), escalation, spatial index, defence, offensive, nav
   obstacles.
2. **Production and spawning** (only in battles that auto-spawn):
   production, drop pods, engineers, reinforcements, garrisons, outpost
   works, territory, carriers and the doctrine-specific systems (Hive,
   Nomad, Mirage, Lodestar, Leviathan).
3. **Decide and move**: targeting, retreat, AI, wind-up, traffic, dash,
   movement, separation, lane keeping, segments (a segmented unit's line
   following its front), ground following, tilt, topple.
4. **Fight**: shields, weapons, magazines (ground ammo and resupply),
   point defence (after weapons, so a shell fired this tick can be shot
   down before projectiles move it), god powers, projectiles, then the map's
   live features (traits, rail, drawbridges, tides, floods, ice, sinking,
   wildfire), ground reactions (a setting: steam, burning vines, watered
   vines, hard ice; before fire and frost so they see the fields first)
   and lingering effects (fire, frost, smoke, hacking, Corsair's
   harpoons and boarding, Patchwork's salvage and welding, Myriad's body
   bridges and death throes (a tech), Railhead's track and trains, Tempest's wet ground
   and rain, Salvo's missiles in flight, Murmuration's flocks joining,
   roosting and taking the Aurora's shields).
5. **Clean up and score**: death, wrecks, scrap, towns, outposts,
   construction, strength, conquest, the hill.
6. **Commander** last: it only reads the battle, so its decisions act next
   tick. See [systems/battle-ai.md](systems/battle-ai.md).

Optional systems (traits, rail, floods...) are only registered when the
map has the feature, which keeps battles without them both faster and
identical to before the feature existed.

## How the campaign uses battles

The campaign never runs a battle itself. It builds a `BattleRequest` (a
province, its armies and nations), `generateBattle` turns that into
ordinary `BattleSettings`, and the battle runs like any other. What comes
back is a `BattleReport`, which `aftermath` applies to the campaign.
Quick-resolve produces the same report without playing the battle. A turn
asks for all its battles at once (`beginTurn`), they're settled in any
order and anywhere (quick-resolve, background workers, the battle you
watch), and `endTurn` applies the reports in map order. See
[systems/campaign.md](systems/campaign.md).

## Where things are

Not every file is listed; the header comments fill in the rest.

```
src/
  core/      ecs.ts (World, entities, components, systems) · loop.ts (fixed-step loop, render
             interpolation) · rng.ts (seeded, forkable streams) · dmath.ts (deterministic maths)
             · events.ts · spatialGrid.ts
  world/     battlefield data, no rendering
    battlefield.ts   heightmap, generateBattlefield, base sites; the ground layer, bridges, roads and
                     changing the map mid-battle (paint, setGround, reshape, onChange)
    terrainStyles.ts generation styles (river valley, ridge line, mesas...) · outlines.ts map shapes
    highground.ts    mountains and mesas · waterways.ts channels, bridges and spare crossings · traits.ts map traits
    city.ts, settlements.ts, roads.ts   towns, cities, base layouts and roads between towns
    woods.ts, props.ts, biomes.ts       dense forest, scenery, biomes
    ground.ts, moveClasses.ts, navGrid.ts   ground kinds, movement classes, route grids and A*
    scars.ts         campaign province memory laid on the map · mapPicture.ts  top-down pictures
  game/      the battle simulation
    game.ts          wires world + battlefield + systems together (system order lives here)
    context.ts       SimContext: shared services and the game event types
    components.ts    component definitions (Transform, Mover, Armed, ...)
    settings.ts      BattleSettings: everything a battle can be set up with, and what it derives
    units.ts, buildings.ts, doctrines.ts   unit, weapon, building and doctrine data (stats are data)
    spawn.ts, mounts.ts, arsenal.ts        assembling entities; turret/muzzle points; all of a unit's weapons
    kits.ts                                units put together from parts (hull, guns, system): Patchwork's welds, later the garage
    sides.ts         who fights whom (teams, hostility, knock-outs): always ask here
    tide.ts, offensive.ts, lanes.ts        when and where teams attack
    outposts.ts, hill.ts, territory.ts, caps.ts, towns.ts, traffic.ts, lineOfFire.ts, retreat.ts
    scrap.ts, wreckage.ts, craters.ts, bridges.ts   things that change the map in battle
    fire.ts, frost.ts, reactions.ts (ground effects meeting), smoke.ts, shields.ts, hacking.ts, windup.ts, alternate.ts   doctrine mechanics
    pointDefence.ts, magazines.ts   shared wave 4 mechanics: shooting down shells; ground ammo and resupply
    segments.ts      segmented units: a front and a line of segments that hang behind it (Myriad) or keep to its path (Railhead)
    mines.ts         Minefield's mines and the red flags on fields a side has found, from ctx.mines (mirrored)
    beams.ts         Lumen's beams that build up on one target
    hive.ts, nomad.ts, zenith.ts, mirage.ts, lodestar.ts, leviathan.ts, verdant.ts, corsair.ts, salvage.ts (Patchwork), myriad.ts, railhead.ts, tempest.ts, salvo.ts, breacher.ts, pivot.ts, howl.ts, serum.ts, horologe.ts, minefield.ts, bulwark.ts, maelstrom.ts, ironclad.ts (the Ironclad boss's sandbox doctrine), overseer.ts, murmuration.ts (drone flocks)  one doctrine each
    moods.ts         timed states on units with a cooldown after (Howl's intimidation, Serum's enrage)
    parts.ts         breakable unit parts (UnitDef.parts): shields, decks, racks; placed hits land on the side facing the shooter, worn parts break as the hull's health falls
    auras.ts         units that lead the allies round them (UnitDef.aura): best-of multipliers, element filter, rings; marks in render/auraMarks.ts
    tides.ts, flood.ts, ice.ts, rail.ts, wildfire.ts, traits.ts   map traits in battle
    baseTiers.ts, pools.ts, overrides.ts, techs.ts, scars.ts   campaign levers (see systems/campaign.md)
    god.ts           god powers (airstrikes, quakes, land brush, drops, blessings)
    tournament.ts, variety.ts, rollables.ts, identity.ts, factions.ts   between-battle variety
    stats.ts         battle stats, from events only
    readiness.ts     how ready each weapon, ability and build is, for the inspect panel (read only)
    systems/         one file per core system (ai, movement, targeting, weapons, projectiles, ...)
    commander/       each side's AI above the squads (see systems/battle-ai.md)
  campaign/  the strategic layer (see systems/campaign.md)
    state.ts, province.ts, orders.ts, turn.ts, ai.ts, generator.ts, borders.ts, report.ts,
    quick.ts, matchups.ts, aftermath.ts, calibrate.ts, sims.ts, session.ts, roll.ts
    maps/            the Strait, the Marches, the Long Coast, and the map generator
  sim/
    simWorker.ts, remoteSim.ts, mirror.ts   the battle in a worker, and the page's copy of it
    battlePool.ts, fightWorker.ts           the campaign's background battles, headless, reports only
    simulate.ts      balance scenarios and stats (npm run sims) · duel.ts · trace.ts
    bench.ts · leaks.ts · mapTool.ts   tools behind npm run bench / leaks / map
  render/    three.js view
    stage.ts         renderer, scene, lights, post-processing; load(game) swaps battles
    entityView.ts, batcher.ts, models.ts, models/   ECS entities into posed, instanced models (models/kits.ts draws kits from their keys; models/ironclad.ts the Ironclad's, and Behemoth's land cruiser)
    terrainMesh.ts, woodsMesh.ts, propsMesh.ts, plantLod.ts, roadTops.ts   the ground and scenery
    effects.ts, wrecks.ts, wreckageGround.ts, and one file per ground effect (fire, frost, smoke, ice...)
    beams.ts         Lumen's steady beams, drawn from what Armed says a beam weapon is held on
    bolts.ts         Tempest's electric bolts, held lit for a moment from the 'arc' events
    flocks.ts        Murmuration's flocks drawn as their drones round the lead: wheeling, diving onto the target, falling when hit, flickering when shielded (models/murmuration.ts has the flock's, roost truck's, Aurora's and rookery's models)
    pelletTrails.ts  streaks held lit for a moment: Breacher's shotgun pellets ('pellet' events), railgun and coilgun slugs ('slug' events) and Overwatch's spotting lines ('spotted' events)
    cameraRig.ts, fightWatch.ts, director.ts, tiltShift.ts   cameras and the tilt-shift look
    commanderOverlay.ts, frontLines.ts, debugOverlay.ts, markers.ts, outpostRings.ts   overlays
    renderProfile.ts, upload.ts, dispose.ts   frame timing, GPU uploads, freeing a battle
  audio/     synth.ts (every sound, made in code) · audioWorker.ts · mixer.ts (testable mixing
             logic) · battleAudio.ts (events to sounds) · prefs.ts
  ui/        mainMenu.ts (the first screen), setupScreen.ts, campaignScreen.ts, settingsMenu.ts, arenaScreen.ts (duel arena setup),
             encyclopedia.ts + encyclopediaText.ts (doctrines and units, read from the game data),
             controls.ts, godPanel.ts, ticker.ts, voices.ts, perfOverlay.ts, photoMode.ts, keybinds.ts (rebindable keys),
             modelViewer.ts, readinessDial.ts, settingsUrl.ts (settings <-> link), ...
  app.ts     session flow · main.ts  entry point
scripts/     the npm run tools (thin wrappers over src/sim and src/campaign)
test/        vitest, one file per feature; all headless
calibration/ committed real-battle data for fitting quick-resolve
```
