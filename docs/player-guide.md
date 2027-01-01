# Player guide

How to play the battle toy as it stands: the setup screen, every battle
setting, the in-battle controls and panels. This is the reference for what
a setting does from the player's side; how the systems behind them work is
in [architecture.md](architecture.md) and [systems/](systems/).

## Main menu

The page opens on the main menu, with a battle playing behind it:
**Sandbox battle** (the battle setup below), **Campaign**, **Settings**,
**Encyclopedia**, and two testing tools, **Duel arena** and **Model
viewer**. A link with battle settings in it skips the menu and
opens the setup as the link has it; `?campaign` opens the campaign and
`?menu` the menu. The setup and campaign screens have a **Menu** button
back to it, and Esc leaves the settings menu or the encyclopedia.

- **Settings** (remembered in this browser, like the in-battle panel's):
  *Audio* is the same sound settings as the panel's Sound section (mute,
  volume, focus, the mix); *Graphics* has shadows and resolution, with
  more options shown greyed out until they're built; *Controls* lists
  every key and rebinds it: click Rebind and press the new key (Esc
  cancels). A key another action already had swaps over, so no key does
  two things; changed keys are outlined, and *Reset to defaults* puts them
  all back. Esc and the arrow keys (which always pan) can't be rebound,
  and the panel's tooltips show the keys as bound.
- **Encyclopedia:** each doctrine's overview (the setup screen's
  description), how it plays, its signature building and caps, and every
  unit it fields, grouped into infantry, vehicles, aircraft and super
  units, each with a description, its base stats and the buildings that
  turn it out.
- **Duel arena:** pick each side's line-up (any unit, any count, as many
  kinds as you like), the gap between them and how hilly the ground is,
  and *Start the arena* plays them against each other on open ground,
  round after round, with a scoreboard at the top (units and health left,
  damage dealt, rounds won). Units use their abilities (carriers drop their
  squads, projectors throw up holograms) but fight to the end instead of
  going home to mend. The scoreboard's *Change line-up* reopens the
  picker and *Main menu* leaves. The last line-up is remembered; the
  arena's link (`?arena=...`, see [tooling.md](tooling.md)) has it too.
- **Model viewer:** every unit of a doctrine, or every building, on a
  slope, to look at the models up close (see [tooling.md](tooling.md)).
  Its *Main menu* link goes back.

The campaign mode has its own screen (**Campaign** on the main menu or
beside the battle setup); see [systems/campaign.md](systems/campaign.md)
for what it does today.

**Battles** (on the start screen, and beside the turn buttons, where a
change applies from the next turn) says how the campaign settles each
battle:

- *Real battles*: every battle is fought for real, in background workers
  (all the cores but two). The default where there are four cores or more.
- *Real when close*: quick-resolve gives each battle its attackers'
  chance, and a battle whose chance falls between the two bounds (25% to
  75% unless changed) is fought for real; lopsided ones are quick-resolved.
- *Pick each turn*: the turn waits while you tick the battles to fight for
  real, then **Send the turn off** quick-resolves the rest.
- *Quick-resolve*: every battle is quick-resolved, so a turn takes a
  moment. The only choice where web workers aren't available.

While a turn's battles are being fought, the screen shows **Turn N under
way**: a progress bar, and for each battle whether it's waiting for a
worker, how many minutes in it is, or who won. **Watch** opens a battle of
the turn under way, and its result is the one the campaign uses (god powers
and all); leaving before it ends sends it back to the background.
**Quick-resolve** settles one battle now, **Quick-resolve the rest** all
those still being fought. The turn finishes, and the map moves, once every
battle is in. **5 turns** and **To the end** keep starting turns until
stopped (**Stop after this turn**). Watching is never required.

A turn's report says of each battle whether it was fought for real or
quick-resolved. **Watch** on a past turn's battle plays it again as the
campaign asked for it; that changes nothing. The campaign is saved in the
browser after every battle: the map, seed, turns and the reports of the
battles fought for real.

## Setting up a battle

The page opens on a **setup screen** over a battle that's already running.
Pick a mode, map size, water and hills, army pacing, per-unit stat
multipliers and the sides (two to eight, each with a name, colour and team),
then start. Each side also picks a **doctrine** (see below). Setup sections fold away; the page remembers which are open. Everything you change
is written to the page URL, so a link reproduces a setup (and, during a
battle, its exact map via `seed`).

Map sizes run Small, Medium, Large, Huge and Vast. A size is the smallest
the map will be: more sides grow it until every base fits, so eight sides
on any size end up about as big as Vast. Huge and Vast give that room to any
number of sides (a 1v1 on Vast is a long march). Re-rolls and dice between
battles only pick Small to Large.

Hills go up to 3×. **Mountains** and **Cliffs** (both off by default) raise
high ground on top: mountains are tall massifs, up to about twice the usual
hills, steep going most of the way up with sheer crags near the top;
cliffs are flat-topped mesas with sheer sides and a ramp or two up (the
first facing one of the bases). A sheer face is a wall to everything on the
ground except spider walkers, which climb it; aircraft fly over. Only high
ground has sheer faces, and maps with neither setting are the same maps as
before.

Off high ground, a slope stops a unit only when it's both too steep and too
tall for it: each kind of mover gets up slopes to a steepness of its own
whatever their size, and steeper ones only while the face is short (a
crater's lip, a terrace's step, a bank). Hovercraft climb least, then tanks
and trucks, then walkers, then infantry; spiders climb anything. On rolling
hills that's only the odd hillside, but tall hills (2× and up) have whole
slopes tanks go round. Where steep slopes would cut a base, town or
outpost off from a class that could otherwise reach it, the easiest way up
counts as a track it can take. High
ground keeps clear of the base pads, and is taken back off if it would cut a
base off or leave a mesa top out of reach (counting only ways wide enough
for a super unit); towns, cities and outposts keep their own ground level.
The *Mountain passes* and *Mesa country* map styles use them.

**Terrain** sets the lie of the land, laid over the rolling hills before
anything is built on it. Features that run across the map run between the
first sides (north to south when the bases are west and east):

- *Rolling:* the usual map, unchanged.
- *River valley:* a river winding down a broad valley, bridged in two or three places.
- *Ridge line:* a tall ridge with sheer flanks, crossed only at its passes.
- *Canyon:* a deep dry gorge with sheer walls, cut through a raised tableland,
  with two or three places where the walls ease into slopes to cross by.
- *Archipelago:* islands in a shallow sea. Bridges join the bases' islands
  and any town's, hopping island to island in short spans; where open sea
  is too wide for one, a small islet is raised mid-way to carry two.
- *Coastline:* one long side of the map runs down into the sea.
- *Terraced hills:* hillsides stepped into flat terraces.
- *Salt flats:* nearly flat open ground.
- *Crater field:* an old battlefield pocked with craters, the deepest flooded.

Each has a map style of the same name, so re-rolls between battles can deal
them out.

**Outline** sets the shape of the land, with sea beyond it: *Full* (land edge
to edge, the usual), *Island*, *Isthmus* (two lands joined by a narrow neck),
*Ring* (land round a sea in the middle), *Crescent* (an island bowed round a
bay) and *Peninsula* (a long arm of land reaching out from one end). Every
base keeps land round it, and bridges join any base or town the sea cuts
off. *Island*, *Isthmus*, *Inland sea*, *Crescent bay* and *Peninsula* map
styles use them. **Shape** now runs from 2.5× deeper (a long front between
two sides) to 2.5× wider.

**Traits** lay one or more special features over the map, each a headline for
the battle, on contested ground between the sides. Traits take their ground
first, on the way between the bases, and the towns and outposts keep round
them; an attack lane runs through each (the centre lane, if it's on the
way). Nothing on the map is
anyone's, and nobody aims at it, but its old walls, hulks and columns stop
shots and block the way like any building, so they're cover for whoever gets
there first, and fire slowly knocks them down.

- *Old battlefield:* craters, junk and the burnt-out hulks of an earlier
  fight, picked clean long ago.
- *Fortified line:* a broken line of old walls and pillboxes across the
  middle, with gaps wide enough for a tank.
- *Crashed hulk:* the wreck of a giant machine at the end of the furrow it
  ploughed. Huge cover, and the scrap round it never runs out while it
  stands, so the scrap sides (Hive, Lodestar) feed on it.
- *Oil field:* derricks over pools of crude. A shell or flame bursting on a
  pool sets it alight, the fire running across it and burning everyone in it
  under a pall of black smoke, until it burns dry. A derrick blows up when
  it's destroyed and lights the pools round it, and while one stands the
  pools by it fill back up.
- *Geysers:* vents that blow steam every half minute or so, thick enough to
  throw everyone's shots off for a few seconds and to hide stealthy units.
- *Ancient ruins:* columns and broken temple walls on old paving. Soldiers in
  the ruins take half a burst that lands outside them, as in a trench.
- *Sacred grove:* a ring of giant trees round a clearing, with a few ways in.
  Vehicles go round it, only super units push the giants over, and the
  woodland sides' shots slip between the trunks.
- *Citadel:* an outpost near the middle walled in like a fortress, with four
  gates, a tower at each corner, two bunkers, a keep and twice the usual
  garrison. Whoever takes it gets +20% production.
- *Landing field:* an outpost on a paved apron with a flight tower. Its
  holder's aircraft, and a drop side's drops, come 35% faster. That's only
  the aircraft: a vehicle factory's scout drones come 35% faster, and its
  tanks no faster than before.
- *Rail line:* a railway across no-man's land between the sides, on a graded
  bed, through a town if one's in the way (its houses keep off the track).
  An outpost the track runs past becomes a station, and a new station goes
  a third of the way in from each end that has none, two in all. A minute
  after a side takes a station, an armoured train comes out onto the line
  for it, one train a side, and another a minute after it's lost. The train
  runs only on the track and takes no orders: it heads for the enemy nearest
  the line, stops to fight whatever's in range with its twin gun, and turns
  back at the ends and short of another train (Railhead's trains on it
  too).
- *Tidal flats:* a sand bar across narrow water in no-man's land (two on a
  big map), under the sea as the map is made. Fifty seconds in, the tide
  goes out and uncovers it: a way across for foot, tracks and wheels (heavy
  going on the wet sand), and a wall to boats. A minute later the tide
  turns and comes back in over it for a minute, and so on, about every
  three minutes. Everyone's warned: a bar about to turn against a unit
  costs a lot to route over, so routes go round, and a unit on it gets off
  the shortest way. Land units still on it when the sea's over it drown,
  and boats over it when it dries run aground. Needs water: a dry map gets
  none, and a rolled map style only deals it (or a dam or a frozen lake) to a wet map.
- *Dam:* a low valley in no-man's land running down to the water, and up at
  its head a reservoir, its water standing higher than the sea, held back by
  a concrete dam across its mouth (where there's no room for a reservoir,
  the dam stands in the water off the valley's shore instead), with a
  *dam control* outpost (a sluice house) on high ground by it. If any stretch of the dam
  is shot to pieces, or the side holding the sluice house opens the sluices
  (it does, once, when at least five of its enemies are in the valley and
  at most one of its own), the valley floods from the dam outward in
  under a minute (the reservoir draining down into it) and stays flooded: routes over it are cut, and boats can get
  in. Ground the water's about to reach costs a lot to route over, a unit in
  its way drives out of the valley over dry land, and land units the water
  catches out of their depth drown. Needs water by low ground.
- *Frozen lake:* the most contested lake that doesn't reach the map's edge
  is frozen over: a way across for everyone. Each patch of ice takes strain
  from the weight on it (a soldier's nothing, a tank parked on it goes
  through in about half a minute, a super unit in seconds) and from fire
  and shells bursting on it, and gets over strain slowly. Too much and it
  gives way, cracking the ice round it, and land units out of their depth
  go through and drown. A hole freezes over again a minute and a half
  later, once it's empty. Tanks and walkers go round the ice where they
  can. Needs a lake.

A map style re-roll gives most maps a trait or two (the link key is
`traits=oil,ruins`).

## Battle settings

- **Eternal:** ruined buildings are rebuilt and the war never ends.
- **Attacks:** *When ready* (default) has each side mass until its army can
  break the enemy base, attack, and fall back to regroup once the attack is
  spent; *On the tide* attacks on the tide's clock instead. The HUD shows
  what each side is doing (massing and how ready, attacking whom,
  regrouping, defending).
- **Commander tactics** (Armies section): each of the Commander's jobs
  has a checkbox there with its explanation (task forces, avoidance, gun
  hunts, home guard, reserve, shortcuts, shore guard, not sitting under fire, high ground
  and opportunism, all on by default), and a URL key; [systems/battle-ai.md](systems/battle-ai.md)
  says what each does.
- **Tide ramp** and **siege ramp** (both modes, their own values for each):
  how fast a battle escalates. On by default in Conquest so long battles
  build to a finish, off by default in Eternal (both off gives the steadier,
  longer battles). They can also be changed mid-battle from the Battle
  controls panel.
- **Unit stats** take multipliers in steps of 0.05, and show what each stat
  works out to (HP, damage per second, speed, range, and below that armour
  and damage per hit; a shotgun's damage per second counts the 80% of its
  pellets that land on average) under its box. Units are grouped in folding sections:
  the ones every side builds, then each doctrine's own.
- **Between battles** a new battle can re-roll the map, biome, style, sides
  and doctrines. Re-rolled sides go free-for-all, two even teams, two uneven
  teams (1v3, 2v4...) or any of those. With repeats on (the default) a
  doctrine can turn up more than once. The first side of each doctrine wears
  its own faction (Cobalt Accord for Armour...); a repeat gets a made-up name
  and a colour picked to stand apart from the other sides and from the map's
  ground (Rust Cohort, Plum Levy...), drawn from the battle's seed. "Names"
  can make up an identity for every side instead. Sides you've named or
  coloured yourself keep theirs. The lock button on a side keeps it in every
  re-roll with its doctrine, name and colour (`lock3=1` in the link), so you
  can watch, say, Tidewater against a different doctrine each battle.
- **Dice and locks:** the re-roll buttons are presets over the settings
  further down, and each setting's row ends in a die (🎲) and, for settings
  a preset rolls, a lock (🔒). A preset lights up the dice of what it rolls
  (Map size: size and shape; Map style: terrain, water, hills, mountains, cliffs,
  dense forest, towns, town size and city; Biome: the biome). A lock keeps that setting as it is
  while the preset rolls the rest, so a map style, but always large and wet,
  is Map style and Map size on with Size and Water locked. A die rolls a
  setting on its own every battle, whether a preset covers it or not: a
  choice from all of them, on or off at even odds, or a slider between a
  low and a high you set under it. So the usual map, but any amount of
  water, is a die on Water with no preset. Nearly every setting has one, the
  unit caps and the tide too (`vlock=size,water` and
  `vdice=water:0.2-0.8,biome` in the link; see `game/rollables.ts`).
  "Clear dice and locks" takes them all off.
- **Explanations** of the settings sit behind a ? after each setting's name
  (or a section's), shown on hover or tap, so the setup screen is mostly the
  settings themselves.
- **Tournament** (Between battles, `tourney=1` in the link): pressing Start
  draws a knockout bracket of doctrines from the pool: Entrants of them
  (2 to 16, eight by default, `entrants=` in the link), each doctrine once
  while the pool lasts, then some again if the pool is smaller (the second
  as a made-up side of the same doctrine). A field that isn't 2, 4, 8 or 16
  gives some entrants a bye through the first round. They meet 1v1,
  knockout, each under its doctrine's own name and colour. The victory banner
  shows the bracket, with the winner put through and the next match marked,
  and the HUD names the match. After the final a new bracket is drawn. Map
  style, biome and size re-rolls still apply. A match that runs past Move on
  (15 minutes in Eternal, if Move on is off) goes to the side with the
  stronger army.
- **Sides and teams:** every side picks a team. All on different teams is a
  free-for-all; any split works (2v2, 1v3, 3v3v2...). Allies don't shoot
  each other, attack the same enemy together, start next to each other (unless
  the base layout spreads them out) and
  come to help when a teammate's base is attacked. "Team boost" evens out
  uneven teams: sides on smaller teams get more production and a bigger
  unit cap, (largest team ÷ their team) to the power of the setting. The
  default, 0.85, gives one side against three about 2.5 times as much,
  which came out roughly even in 1v3; uneven battles are never quite fair,
  so it's a slider. More sides
  make a bigger map.
- **Map:** size and **shape** (wider or deeper, keeping the area), a
  **biome** (temperate, desert, snow, forest, jungle, steppe, tundra, ash
  wastes, scrapland or crystal fields: the ground's colours, the trees,
  rocks, junk or crystals, the water and sky, and the style towns are built
  in; looks only, nothing moves differently), a **town style** (the biome's
  own, or any of brick, adobe, alpine, timber, concrete, thatched stilt
  houses, shanty, yurts or domes, so a desert can have concrete towns),
  where the **bases** go (round the
  edge with allies side by side, round the edge with allies spread out, or
  teams in two lines facing each other), water and hills, and how many
  **towns** (none to four) and how big. Towns have districts: a harbour of
  warehouses on the waterfront, an industrial quarter, taller blocks in the
  centre, houses round them, and a paved main street; **roads** join the
  towns, along the easiest ground. **Townsfolk** (on by default, `folk=0`
  turns them off): a few people walk each town's streets, scattering from
  soldiers and vehicles that come near, and the town's own engineer puts
  up a new building every four minutes on the nearest open spot of its
  street grid, so a town grows outward over a long battle (to 1.6 times
  its radius). Nobody aims at a town, but stray fire wrecks it: once one
  side has razed three of a town's buildings, its people take up hunting
  rifles against that side as a **militia** (a faction of their own, see
  `militiaOf`), standing guard round the edge of town facing that side's
  base and shooting its units that come within nine units, and that side
  shoots back. They never go out to attack and leave other sides alone.
  Lost townsfolk come back one a minute from the town's buildings.
  Townsfolk count toward nothing: no caps, kills or strength. The end
  screen says how many town buildings and townsfolk were caught in the
  crossfire, and which sides the towns took up arms against.
  **City** (off by default; `city=1` for one town, `city=2` for the whole
  map): with **One town**, the first town is a city instead,
  as big as fits between the bases (about 35 by 50 units on a medium map,
  75 square on a large one; small maps have no room and keep a town),
  laid out square to the map's route grid (`world/city.ts`). Its blocks
  are rows of lots, one building filling each 3-unit lot (townhouses,
  apartment blocks, houses on the outskirts), with 1.5-unit alleys
  between them: infantry and the smallest vehicles slip down the alleys,
  everything else keeps to the 4.5-unit avenues, single file (the nav
  grid caps an alley cell's clearance at half a cell; a razed building
  opens its alleys up). The first outpost takes the city's paved square,
  and the city's engineer fills empty lots, the middle first. Some blocks
  are **parks** (clumps of dense forest) or **ponds**, and the odd lot a
  pocket park; a lot's `use` is where more kinds (a city's vehicle depot,
  say) would go. With **Whole map**, one city covers the map instead of
  any towns: blocks wherever the ground is dry and gentle enough, kept
  off the base pads and bridges, each block levelled so hills become
  terraces with the avenues ramping between them.
  The square sits on a random corner of the central crossing. A city's
  central avenues run on past its edge, narrowing to a town street's
  width where country roads join them. Re-rolled map styles include
  **Metropolis** (a city over the whole map); other styles with towns
  make the first one a city 30% of the time (`CITY_ODDS`). For sims,
  `--maps` takes `city` and `metropolis`.
  **Waterways** (on by
  default) dig channels joining the water near the bases, so boats can
  sail from one to another; from 60% water every base gets water, with an
  inlet dug to any that has none. Wherever water cuts the land, an
  indestructible **bridge**, just wide enough for the biggest walkers (who
  would rather go round by land), carries land units over while boats pass
  underneath. Bridges reach on past a corner of the shore until their whole
  width lands, ramp gently, and cut a way into a bank that rises above
  them. **Dense forest** (a slider) grows patches of big trees, distinct
  from the light woods: they stop shots, so infantry find cover in them,
  and slow vehicles, which flatten the trees they drive into; shots and
  blasts knock them down too, and a cleared patch is open ground again.
  **Wildfire** (a slider, off by default): fire that gets going in dense
  forest (a flamer's, a burning wreck's, a burning oil pool's) catches the
  trees. A stand burns for about half a minute under a pall of smoke that
  throws shots off, creeping slowly on to the stands beside it (faster the
  higher the slider, and in dry country: desert, steppe and ash burn
  readily, jungle, snow and tundra barely), then the trees lie charred on
  burnt ground, a little rough going. It's nobody's fire, so it burns
  everyone in it. Ground burning with nobody's fire (a wildfire, a burning
  oil field) costs a lot to route through, so units go round it, and one
  caught in it gets out the shortest way.
  **Bridges fall** (on by default; URL `bfall=0` turns it off): a map bridge takes a lot of punishment
  (it usually stands through the opening fights) but wears down under
  every shot that bursts on it or by it, whoever fired it, and under heavy
  fire it comes down for good, taking whatever's on it into the water. The
  map gets spare crossings for it: wherever one bridge's fall would cut a
  base off, there's another way over at least 30 m from it, hopping other
  islands, so an Archipelago is joined by a web of bridges rather than one
  chain, and a fallen bridge moves the fighting to another crossing. The
  sides' engineers bridge narrow water too, less keen on each place the
  more bridges have come down there, so they try the others first; and if
  every way's cut, they throw a timber bridge over where a map bridge stood.
  **Ground reactions** (on by default): the ground effects change each
  other. Fire on wet ground or frost boils it into a cloud of white steam
  that scalds the fire side's enemies in and around it for about five
  seconds, through armour, about as hard as a flamer's fire; on wet ground
  the fire goes out, on frost it keeps burning.
  Fire on vines burns them down over a couple of seconds as fuel, and
  runs on along the vines beside them. Vines on wet ground don't wither
  while it stays wet: they grow thick and lush (broad bright leaves,
  biggest where the vines were laid), creep out over the wet ground next
  to them, a few cells at most, smaller as they go, and won't burn. Frost on wet ground draws the water in and
  freezes into hard ice, a thicker plate with two or three ice spikes standing up out of it: it slows
  the frost side's enemies as much as vines do and thaws at half the rate.
  **Scrap** (on by default): where enough vehicles are wrecked, the ground
  turns to scrap, a slog for tracks and hovers and easy for long legs,
  until it's cleared away four minutes later. **Wreckage:** a destroyed
  vehicle's hulk stays on the field two and a half times as long as it
  used to (a tank's about a minute), then falls apart over 20 seconds: its parts drop off
  onto the ground, lie there a while and sink away one at a time, small
  ones first and the bare hull last, while the junk heap grows up round
  it. Some junk is thrown about as it's destroyed, too. The junk is drawn
  as heaps of plates, sloped wedges, track lengths, road wheels, girders,
  gun barrels, drums and mangled lumps, charred and grey, with about half
  the pieces keeping the darkened colours of the sides whose vehicles died
  there. A heap is a clump for one wreck and a mound where many fell
  (neighbouring spots blend into one heap), spilling outward once a spot
  is full, so the places fought over most turn into scrapyards. It rusts
  away over minutes, a lone wreck's scattering much sooner than a heap
  (a lone tank's in about four, a big heap a quarter of an hour or more),
  so what lasts is the piles from the big fights rather than an even
  coating; its top pieces sink into the ground as it goes, each at its
  own pace. **Wreckage** and **Wreckage lasts** (100% and 1×) scale how
  much junk a wreck leaves (None for none) and how long it lasts; the
  hulks fall apart the same either way. It's kept in the sim
  (`game/wreckage.ts`) for doctrines that will feed on it, and the heaps
  shrink a piece at a time as it's taken. It gets in nobody's way: the
  scrap ground does that. **Craters** (on by default):
  a super unit blowing up leaves a small crater with a rim of churned
  earth (a shot-down airship, where it hits the ground), so a front that's
  been fought over for an hour is worn down and pocked. On low ground a
  crater goes below the water and floods, so long battles by a lake or
  river slowly turn the ground there to ponds; engineers fill them in
  where they cut the way across (see Engineers).
- **Placement:** a map of the battle the settings make, on the setup
  screen, where the bases, towns and outposts can be dragged to new spots.
  Dropping one fixes where every one of its kind goes (kept in the link as
  `bpos`, `tpos` and `opos`); the map is generated round them. Changing the
  number of sides, towns or outposts, or the base layout, goes back to
  automatic placement for that kind.
- **Doctrines:** what kind of army a side fields, picked freely per side
  (each faction slot has a default: Cobalt Armour, Crimson Raiders, Ashen
  Legion, Gilded Bastion, Violet Talon, Ivory Skyline, Teal Tidewater,
  Ember Firestorm; Aegis, Rime, Sabre, Cipher and Veil have no slot of their own, and wear
  Verdant Protectorate, Celeste Dominion, Onyx Order, Magenta Directive and Obsidian Choir colours). Every doctrine fields rifle squads with AT troopers,
  the Scout Copter and a heavy unit.
  - *Armour:* tanks, striders and flak tanks from the factory, the Lancer
    heavy tank from its **tank depot**, fewer infantry (0.8× cap) and more
    vehicles (1.4×). The flak tank's scattered bursts catch a soldier or
    two rather than a whole squad, and bring down aircraft. Super unit:
    the Titan.
  - *Raiders:* machine-gun trucks and scout buggies in numbers from the
    factory and a **motor pool**, rocket trucks (light artillery that also
    shells buildings) for the heavy work; 1.8× vehicle cap, 0.8× infantry.
    Super unit: the Land-train, a stolen Railhead train off its rails:
    three cars with no locomotive, twin machine guns on the lead car and a
    rocket rack on each of the others. Each car has its own health, but
    lose the lead car and the whole train is lost. Once a car is lost the motor pool starts the next
    one, slower while the old cars still run. In a fight it pulls up side
    on to what it's fighting, so all three cars fire.
  - *Legion:* big squads with two AT troopers each and mortar teams from
    the barracks and a **barracks block**, light tanks and squad carriers
    from the factory; 1.7× infantry cap, 0.8× vehicles. Its engineers dig
    trenches with an earth berm in front, which its massing squads man,
    and put up a pair of walls out in front of each (a gap between for the
    trench's fire) to draw the enemy's.
    Super unit: the
    Siege Crawler, slow heavy mortars that drops off a squad every 40
    seconds.
  - *Skyline:* gunships, bombers, strike jets and scout copters from its
    **airpad**, battle tanks and flak walkers from the factory; 2.5× air
    cap, 0.8× infantry and vehicles. Bombers and jets are planes: they
    never stop, circling where they were sent when there's nothing to do
    and attacking in runs straight over the target. Gunships, bombers and
    jets carry so many shots, then fly back to the airpad to rearm
    (gunships set down on it), or to a **forward helipad** its engineers
    put up behind an outpost it holds out toward the enemy (two at most).
    Every aircraft banks into its turns, and a
    shot-down one flies on as it falls and explodes where it hits.
    Super unit: the Airship Carrier, a slow armoured airship that launches drones.
  - *Bastion:* howitzers (its signature unit), railgun batteries (long,
    flat, armour-piercing shots that land the instant they're fired, as a
    bright streak, like every railgun and coilgun), battle tanks and flak tanks, a **sensor
    mast** and two extra guard towers; 1.1× vehicles. Howitzers and
    railguns shoot further than their crews can see; inside the mast's
    30-unit radius, the Fortress Walker's 26, or 14 round any of its scout
    copters, they fire at their full range. Its engineers put up **comms
    arrays** at the front, which spot for the guns like a small mast (22
    units). Super unit: the Fortress Walker.
    *Bastion (spider test)*, under "Test" in a side's doctrine list and
    nowhere by default, swaps it for the Siege Spider: a giant
    eight-legged howitzer that spots for itself and climbs over buildings.
  - *Talon:* packs of three striders, spider walkers (which take any slope
    as easily as flat ground, climb straight over buildings and walls,
    and shoot at aircraft) and Warhound heavy walkers from the factory and a **mech
    forge**; 1.05× vehicles, 0.8× infantry. Super unit: the Juggernaut.
  - *Tidewater:* skimmer hover tanks, amphibious transports (which carry a
    squad) and battle tanks from the factory; 1.35× vehicles, 0.8×
    infantry. A **dock** on the nearest shore launches missile boats (and
    only boats), if there's open water within reach of the base (on the
    default maps there usually isn't; from 0.6 water up, waterways give
    every base some). Boats don't count against the vehicle cap: a side
    has six berths (times its team boost). Without a coast it starts with
    a **hover pad** that turns out skimmers instead. Its engineers build
    whichever of the two the base lacks (a dock on a shore a little
    further out, or on a harbour basin they dig by the base when the map
    has no boat-deep water at all), before anything else (a base that
    starts with a dock never gets a hover pad), and dig canals
    out toward the enemy so the boats can reach it. Boats can't take outposts or
    follow the land lanes: they head for the enemy base and stop at the
    nearest water to it. Super unit: the Hover Fortress.
  - *Firestorm:* flame troopers in the squads, cinder walkers, light
    tanks and scorch buggies from the factory, and more buggies from a
    **fuel depot**, which blows up when destroyed, hurting everything
    round it; 1.25× infantry, 1.2× vehicles. Flame is short-ranged and
    splashes, and isn't stopped by cover: it licks round corners, so it's
    best for clearing towns. It keeps burning where it lands
    (`game/fire.ts`): hot at first, cooling to scorched ground that
    smoulders for a while; several flamers on one spot make it white-hot,
    which burns straight through armour. Every flame unit carries fuel:
    badly hurt, it breaks off and drives at the nearest enemy, and it
    explodes when destroyed. Super unit: the Inferno Walker.
  - *Aegis:* energy domes (`game/shields.ts`). Tanks, lance walkers, dome
    trucks and flak tanks from the factory; a **shield works** turns out
    more and keeps a big dome over the base. A dome is a sphere round
    its emitter, reaching down to the ground on a slope: shots and missiles from outside burst on its skin and it
    soaks up their damage until it collapses, then comes back after a
    while at a third of its strength. Shots from inside go out freely, and
    lobbed shells and flame fall straight through, so artillery and
    flamers crack an Aegis push. Dome trucks trail the tanks they cover;
    lance walkers' beams pierce armour and drain enemy domes fast. Super
    unit: the Citadel, a walker under a dome of its own.
  - *Rime:* frost (`game/frost.ts`). Cryo troopers in the squads, shard
    tanks and freezer trucks (which lob frost canisters) from the factory,
    and a **cryo plant** that keeps the ground round the base frozen.
    Frost turns the ground white and slows enemies of whoever laid it to
    as little as half speed, on water too; it thaws on its own and fire
    melts it at once. Shard guns frost a little of what they hit, and do
    1.8× to anything standing on frost, so follow-up shots shatter it.
    Its engineers throw ice bridges: quicker to put up, more of them, but
    they melt away sooner and flame melts them fast. Super unit: the
    Glacier, a walker that freezes the ground round it.
  - *Sabre:* melee mechs. Small squads of riflemen (0.55× infantry cap)
    and many more mechs: **duelists**, quick little blade striders that
    each take half a vehicle slot, come from the factory and from its
    **duel hall** in fours; **reavers**, heavy tanks whose turret is a
    great axe arm, take one and a
    half, smash their way into tanks. Every mech fights hand to hand with
    its main weapon but carries a gun on a mount of its own (duelists an
    arm cannon, reavers a hull machine gun), so it isn't helpless across a
    river or at a crossing it can't reach. Super unit: the Colossus, a
    giant whose hammer fists sweep everything round it and whose rocket
    rack reaches aircraft.
  - *Cipher:* hacking (`game/hacking.ts`). Hack vans lock on to an
    enemy vehicle and turn it to Cipher's side for six seconds: it stops
    dead and fights whatever is round it, its old friends included (and
    they it), then comes back to itself and can't be turned again for
    thirty. Kills it makes while turned are Cipher's; if it dies turned, it
    dies as its own side's. Infantry, super units, carriers and engineers
    can't be hacked. Pairs of **drone operators** come out of its
    barracks: each sends up a drone when it meets the enemy (a carrier of
    one, `UnitDef.carries`) and readies another a minute later, and the drones
    hunt the infantry, the AT troopers that crowd a hacked vehicle
    included. Jammer walkers send out a pulse every few seconds out to
    fourteen units: enemy guns it reaches reload at 0.68× until the next,
    shown as a faint hexagon on the ground under each jammed unit. Its
    **uplink mast** turns out more and jams what comes at the base. Super
    unit: the Overmind, a walker with a hack array and a rack of three
    drones on its back.
  - *Veil:* haze and stealth (`game/smoke.ts`). Smoke trucks lob
    canisters that leave a thin, low haze, and its **smoke stacks** keep
    one over the base. The haze hides nothing, but a shot whose line runs
    through another side's haze picks up extra spread (up to 0.35, at three
    units of haze), so shots into it and out of it scatter round their
    targets and miss a lot; Veil shoots through its own as if it were
    clear. Its only infantry are shades, AT troopers that vanish while they
    hold their fire in a forest, by a building or in Veil's haze, moving or
    not; ghost tanks fade a few
    seconds after each shot. Firing gives a shade away for two seconds,
    a ghost tank for three.
    Spotters (guard towers, Bastion's scout copters, comms arrays) see
    stealthed units in their radius. Stealthed units are drawn faint and
    see-through. Its factory turns out ghost tanks in place of plain ones,
    and strike jets in place of scout copters. Super unit: the Eclipse, a
    walker breathing out haze over the army that walks with it.
  - *Armsmaster:* power suits (no module of its own: `UnitDef.mounts` with
    `WeaponDef.steers` and `notFoot`), in Platinum Imperium colours. Its
    only infantry are **power suits**, a head taller than a soldier, in
    squads of three, each taking two and a half infantry slots (70 hp,
    armour 1). Each fires an assault rifle, a rocket pod on its back (36
    damage, every 7 seconds, at vehicles, aircraft and buildings only,
    never at anything on foot) and a halberd, all at once. Which weapon
    steers it depends on what it's after: against vehicles, aircraft and
    buildings it stands off at rifle range, but against anything on foot
    (infantry, and walkers no bigger than a duelist) the halberd steers, so
    the squad walks into the enemy firing and cuts down what's left. Its
    factory makes **agrav APCs** (hovering, 220 hp, a twin autocannon that
    hits aircraft too, carrying a squad of power suits that it drops at the
    fight and reloads every 60 seconds), **rail skiffs** (slim hover
    skiffs with a long rail gun, range 22, that hang back and pick at the
    enemy from beyond the suits' reach) and scout copters: no battle tanks
    and no flak tanks, the APCs and the suits' rockets do both jobs. Its
    **Imperial Armoury** turns out power suits and **dropships**, jet-lift
    transports (at most 2 at once, a door gun) that fly a squad to the
    fight, drop it, then fly home to set down and take on the next. While
    the enemy is close to its base, near enough to walk to, they don't
    bother taking a squad aboard and fight with their door guns instead. Super
    unit: the Paragon, a giant power suit with a great halberd that charges
    into the enemy, a cannon on one shoulder and a rocket pod on the other.
  - *Breacher:* shotguns and breakable shields (`game/breacher.ts`), in
    Slate Constabulary colours. Every shotgun fires a handful of pellets
    in a cone, each pellet taking armour on its own but piercing half of
    it, so shotguns still hurt tanks; they never hurt their own side. The
    pellets bunch toward the middle of the cone, and one that would just
    miss bends onto an enemy it passes close to, so a crowd of infantry
    catches nearly every pellet and pellets clump onto big targets, while
    a lone soldier at the edge of range still only catches some. The shield
    walkers' and the Magistrate's shotguns lift to fire at aircraft too
    (only half the pellets through an aircraft hit it, and none bend onto
    it), so the factory makes fewer flak tanks. Pellets leave streaks of light that hang for a moment.
    Its barracks adds **breachers** to the rifle squads: shotgun troopers
    with a demolition charge they throw at buildings only (80 damage,
    every 16 seconds). The charge decides where they stand, so they walk
    right in to charge range, shotguns going, whatever they're fighting.
    Its factory makes **shotgun tanks** (a scattergun in the turret, a
    short, weak cannon on the roof for range), **breacher vans** (a roof
    shotgun; each drives right up to the enemy, within shotgun reach,
    before letting out a squad of four breachers, and has a fresh squad
    every 55 seconds), a few flak tanks and scout copters. Its **Precinct
    House** turns out **shield walkers**: walkers with a shotgun arm, a
    long cannon and a riot plate in front that soaks 65% of what hits it
    from the front until it has taken 240 damage and breaks. A broken plate
    comes back only once the walker is fully mended and hasn't been hit
    for 8 seconds. Super unit: the Magistrate, a huge walker with a great
    shotgun and a long cannon.
  - *Pivot:* units that change shape (`game/pivot.ts`), in Cyan Republic
    colours. Each switch takes a moment (1.2 to 2.5 seconds), during which
    the unit stands still and holds fire, and it then keeps its new shape
    for at least 6 to 14 seconds; health carries across, armour, speed and
    guns are each shape's own. Its Commander decides when, never the unit.
    Its factory makes **siege tanks** in place of battle tanks: they drive
    and fight like one, and plant when an enemy is 13 to 26 away with
    nothing close, spades swinging down and the barrel running out, into a
    siege gun (range 28, lobbed, heavier armour, can't move) that fires
    past its own sight at what its scout copters see. They pack up when an
    enemy gets within 7, when nothing has been in reach for a while,
    when the army has moved on, or when they've sat a while without a shot
    (a ridge in the way), and then drive on a bit before planting again. **Strider APCs** roll fast on wheels with a
    squad of three mantis troopers and a shoulder rocketeer, and stand up
    on four short legs (walking, stepping over low walls) once an enemy is
    within 20; their flak gun is Pivot's only anti-air. Its **Fold Works**
    turns out **walker-jets**: walkers with an autocannon that fold their
    legs up and wings out to fly as jets when they have far to go and
    nothing near, and land to fight when the enemy is close below. Its
    barracks makes **mantis troopers** (a rifle for vehicles, and mantis
    blades that snap open on the sprite as they lunge in at enemy
    infantry, which they close with) with a **shoulder rocketeer**, whose
    implanted pod folds up over the shoulder to fire a burst of three
    small shaped-charge rockets, then folds away. Super unit: the Janus, a
    great walker with twin cannons and flak pods held up on an arm at its
    shoulder. It folds down onto the track units on its feet, the flak arm
    swung down flat against its side, to fight enemy vehicles and super
    units as a tank with armour-piercing cannons, and stands up as a
    walker, flak raised, when aircraft or infantry are the nearest threat.
  - *Howl:* sound (`game/howl.ts`, `game/moods.ts`), in Pewter Assembly
    colours (pewter with a magenta trim). Its **sonic cannons** (from the
    factory and its **Echo Hall**) are tanks with a great horn for a gun:
    each pulse hurts and nudges the vehicles it hits back from the cannon,
    small ones further than big ones, and a vehicle thrown off a bridge or
    a shore into deep water drowns (off a drop onto land it just falls).
    Trains stay on their track. **Subwoofer trucks** (a turning speaker
    cabinet on the bed, a light machine gun on the cab) fight in the line,
    keeping to their note's range (20; the gun fires at whatever drives
    up within 12), and send a long, wide low note over the enemy:
    everything on the ground it catches is rattled for 6 seconds, drawn
    shivering, and its shots scatter twice as wide (a soldier's three
    times). Soldiers caught in the note are also intimidated,
    drawn down flat on the ground, and for a few seconds they don't move
    and reload at 40% speed; once they're up, the noise doesn't take again
    for a while. Battle tanks, flak tanks, scout copters and
    ordinary rifle squads fight beside them. Super unit: the Shatterbird,
    a delta-winged plane that stays over its own army's front and makes
    runs along it, dropping a line of sonic booms that shove vehicles and
    flatten infantry. Only anti-air can hit it.
  - *Serum:* beasts (`game/serum.ts`, `game/moods.ts`), in Carnelian
    Menagerie colours (burnt orange with a collar-red trim). Its **Kennels**
    let out packs of four **mutant wolves**, fast and fragile melee
    beasts at half an infantry slot each. Its factory makes **pen trucks**,
    which drive up to the fight and let a **mutant tiger** out (a heavy
    melee beast that claws soldiers and vehicles alike, two infantry
    slots), then grow another, and **dart trucks**, which follow the
    beasts into the fight (a tiger, the gorilla or a wolf before anyone
    else) and fire a stimulant dart every few seconds into whichever of
    their own beasts and soldiers in reach (range 14; never a vehicle) has
    the most health missing: it mends 30 health and sends the unit into a rage for 10 seconds, drawn
    swollen and flushed red, moving 30% faster and striking or firing 50%
    faster; it can't be enraged again for 10 seconds after. A dart truck
    also carries a long, light cannon for the enemy, and it's hunted by
    the enemy's gun hunts while it's dosing. Ordinary troopers and AT
    troopers come from the barracks (with scout copters, its only
    anti-air); no tanks. Super unit: the giant gorilla, a melee brute in a
    harness that wades in and smashes everything round it with its fists.
  - *Horologe:* clockwork on one beat (`game/horologe.ts`), in Sterling
    Chronarchy colours (silver with dark blue enamel). Every side keeps its
    own beat, 3.5 seconds long. Its **clockwork troopers**, **clockwork
    walkers** (from the factory and its **Clock Tower**) and **mortar
    walkers** hold their fire once they're loaded and have a target, and
    on the beat they all fire together, one heavy volley that ripples down
    the line over half a second, nearest guns first; a gun that wasn't
    ready can still join for a moment after the beat, then waits for the
    next one. Mortar walkers fire every other beat. Clock faces on the
    walkers and the tower sweep round once a beat and stand at twelve when
    the guns go off, and each volley ticks once. Its AT troopers, flak tanks
    and scout copters (and in a campaign anything it takes from other
    doctrines) keep the beat too: a gun that would fire faster fires a
    longer burst on the beat, one that would fire slower hits a little
    harder, so each does about the same damage over time (a little more,
    to make up for the time it spends holding). So does any unit it boards,
    hacks or welds, and any you drop for it; melee blows land together on the
    beat, and missile launchers launch on it; only held beams and air
    strikes keep their own time. It has no battle tanks. Super unit:
    the Grand Orrery, a four-legged walker carrying eight planets on rings round
    an enamel sun ringed with small lights, each planet with a stubby barrel: on the beat every
    planet fires, a ring of shells landing all round it, the rings step round to their next
    planet, and every other beat the sun fires its long gun.
  - *Minefield:* mines (`game/minefield.ts`), in Ochre Corps colours.
    Its **mine-laying tracks** follow the army and, when the front is near,
    throw mines out toward the enemy, onto its way in (you see each one arc
    out and land); **sappers** (one to a team, with three riflemen) plant a
    few a step or two ahead of them. Mines are small discs you can see,
    in the side's colour; they never go on roads, paving or bridges, nor
    within a few metres of water, a cliff or a bridge's end (so a narrow
    crossing always keeps a clear lane), and a
    map holds only so many (more on a bigger map). Only vehicles set them
    off, and a blast hurts the vehicle on it and, less, vehicles beside it.
    A side knows its own fields; the enemy doesn't, until a mine goes off
    in view or one of its aircraft flies near, and then red flags go up
    across the field (one for every few metres of it, not one a mine) and
    its vehicles drive round it. Fields don't wear out. Fire
    sets mines off where it burns, and so does lightning. The factory makes
    **flail tanks** (a heavy melee tank with a spinning chain drum that goes for buildings first), the
    mine-laying tracks, flak tanks and scout copters, and the barracks
    adds **AT guns** (towed guns, two at a time); no battle tanks. Its **Mine Works** turns out
    more mine-laying tracks and flail tanks. Super unit: the Sower, a big walker with twin
    cannons that sows a dense field wherever it goes.
  - *Bulwark:* works that move forward (`game/bulwark.ts`, the bunker job
    in `game/commander/engineers.ts`), in Granite Charter colours (dark
    granite with a brick-red trim). As well as walls and field towers, its
    engineers set **prefab bunkers** down ahead of its army, two kinds by
    turns: **MG bunkers** (low six-sided pillboxes with a machine gun at a
    slit that runs all the way round, for infantry; 420 health, two
    riflemen inside) on one side of the way and **gun bunkers** (precast
    boxes with a short AT gun in a cupola on the roof, for armour; 460
    health, an AT trooper inside) on the other. Each goes a step beyond the
    furthest one standing toward the enemy, up to just behind the front:
    the furthest of its rally point, its army's middle on a push, and its
    set-down Keeps. They go up in 5 seconds and stay where they're put; a
    side has at most one for every 9 units of the way to the nearest enemy
    base (5 to 12), with up to three being set at once. When one is
    destroyed its crew bolts out of it. Bulwark trains one more engineer
    than the setting while it has bunkers to set. Its factory makes battle
    tanks, flak tanks and scout copters, and its **Precast Yard** makes
    **assault guns**: turretless tanks with a heavy gun (range 17,
    armour-piercing) in a sloped casemate. Super unit: the **Keep**, a
    fortress folded up on four tracks. It drives with the army; once an
    enemy is within 20 of it, out past home, it sets down where it stands
    and unfolds over 8 seconds into a fortress with a heavy cannon on its
    tower and a machine-gun nest at each side of its gate, and never moves
    again. Set down, it frees the super slot, so the mech bay builds the
    next Keep, which drives on past it and sets down further forward: the
    Keeps leapfrog, and the bunker line follows them up. A side has at
    most three forts standing, none within 28 of another; a Keep that can't
    set down fights on with the army. Once it has a fort, its army masses
    just behind the furthest one, not in front of its base, so each push
    sets out from the line the last one left. Bunkers and forts never go
    up near a bridge or in a narrow neck or pass (water or cliffs close on
    both sides), so a crossing always stays open for its own army.
  - *Maelstrom:* the elements under their banners (`game/maelstrom.ts`),
    in the colours of The Unbound (storm slate with pale silver). A boss
    doctrine in the campaign; in a skirmish it is an ordinary doctrine.
    Its army is borrowed, and a unit's element is whatever it fires. Its
    factory (and, more slowly, its **weather mast**) sends out **element
    teams**: a cinder walker (fire), shard tank (frost), strangler (vine)
    or arc tank (storm), with a **banner bearer** of that element (a light
    walker with a tall flag in the element's colour, half a vehicle slot)
    and, with every other team, a **weathervane mortar** (an agrav mortar, range 20) that fires
    the team's element: fire that leaves the ground burning, frost,
    vines that tangle, or storm shells that soak the ground and arc to the
    next enemy. A team keeps together at the rally point, and in an attack
    each element's teams take a lane of their own where the map has
    enough (with flanking off, they all take the centre). The bearer
    keeps with its team and carries an aura: its side's units of that
    element within 10 reload 20% faster, with a ring of the element's
    colour and marks under them. Kill the bearer and the team fights on
    alone; a mortar whose team is all gone fires the element of the
    nearest banner, or plain shells. Flame, cryo and arc troopers and AT
    troopers come from the barracks (no bearers with foot squads), and
    scout copters from the factory; no flak tanks. Super unit: the
    **Storm Walker**, a tall walker in a slow ring of cloud with all four
    banners on its back (its aura leads every element), and a lightning
    cannon whose bolt jumps from enemy to enemy.
  - *Overseer* (a boss's sandbox doctrine): an archive that learns
    (`game/overseer.ts`), in Silent Archive colours (off-white with a teal
    eye). Its **printer tower** and factory print small hovering **archive
    drones** (half a vehicle slot each) in whichever shell the enemy's
    army calls for: **lance drones** (a short armour-piercing beam) against
    vehicles, **needle drones** (a quick needle gun) against infantry and
    **ring drones** (guns that only shoot at aircraft, its anti-air)
    against aircraft, in proportion to what the enemy fields. Tall,
    thin **archivist walkers** follow the drones (at most three, outside the
    vehicle cap); when a drone dies within
    18 of one (22 of the core walker), a teal beam sweeps from its lamp to
    the wreck and the killer's weapon tag gets a mark. Every weapon has a
    tag, from what it fires: **kinetic** (bullets, arrows, blades),
    **blast** (shells, rockets, artillery), **fire** (flame, acid) or
    **energy** (beams, rays, frost, sound). Three studied kills by one tag
    make a lesson in one of six memory racks (when all six are full, the
    oldest gives way), and drones printed after that come out plated
    against the tag the most racks hold, taking 70% of its damage, in the
    plating's colour: ceramic against kinetic, steel against blast, copper
    against fire, mirror against energy. A drone keeps the plating it was
    printed with. Its factory also builds **kite drones**, drone pods on
    four little rotors, its aircraft (needle guns that shoot ground and
    air). Its defences walk on **curators**, low four-legged
    walkers that keep right behind a frontline unit each, with a point
    laser and two systems on their backs: the **dome curator** an energy
    dome (Aegis's, it stops direct fire) and a hologram projector (it
    throws up three hologram lance drones that draw fire), the **screen
    curator** point defence (Lumen's, it burns shells and missiles out of
    the air) and a jamming mast (Cipher's, enemy guns round it reload
    slowly), and the **glitter curator** a cloud of glittering
    micro-mirrors (Veil's haze, drawn silver: enemy shots through it
    go wild, the Archive's own don't) and a projector. Each kind is as
    likely as the others until it learns something; then every rack whose
    lesson a kind answers adds to that kind's odds (dome against kinetic,
    screen against blast and fire, glitter against energy), so with four
    energy lessons about two in three are glitter curators. Everything
    else it fields is a **grey copy** (grey, with the Archive's teal for a
    trim) of enemy units it has fought (hit, or been hit by): its barracks copy enemy
    infantry and its factory enemy vehicles, weighted by how often it has
    met each, and turn out rifle squads and battle tanks before it has met
    any. Copies are never super units, aircraft, boats or trains. Super
    unit: the **Archive Core**, a filing tower on four legs with twin
    lance emitters and the six racks down its sides, each lit in its
    lesson's colour. Every sixth of its health shot away breaks a rack and
    its lesson is forgotten, newest first; the rack stays dark while that
    Core lives, and opens again, empty, for the next one.
  - *Vault:* an army that jumps (`game/leaps.ts`, which works for any unit
    given a `UnitDef.leap`), in Ivory Vanguard colours (white with red
    trim). Its **jump walkers** (autocannon, leaps up to 14), **heavy jump
    walkers** (heavy cannon, leaps up to 11), **jump mortar walkers** (leap
    up to 12) and **jump troopers** (carbines, leap up to 9) leap on jets:
    each crouches, a shadow appears where it will come down, and it arcs
    over whatever is in the way (rivers, walls, cliffs, the enemy's front
    line) to land in a puff of dust and a ring of scorch that fades over
    about 14 seconds. A leap's jets take 11 to 17 seconds to recharge (a
    circle in the inspect panel), and until then it walks. In the air it
    can't shoot and nothing pushes it about, but it can be shot. Where it
    leaps: jump walkers and troopers look for an enemy gun or support unit
    (artillery, trucks, engineers) in reach that isn't crowded by more than
    two enemy fighting units, and land a few steps from it; heavy jump
    walkers come down right beside anything on the ground, preferring the
    thickest knot of enemies, and hurt what's under them (45 round 2.6;
    jump walkers 18 round 1.8). Otherwise each leaps along its way,
    straight toward where it's going if it can stand there and that spot
    is joined by land to where it's going (over a river to the far bank),
    or else to the furthest point of its route in reach. Mortar walkers
    never leap at the enemy, only away from one inside their minimum range
    or along their way. Its **jet gantry** turns out more jump walkers
    every 34 seconds. Barracks squads are four jump troopers and an AT
    trooper (who walks); the factory also makes flak tanks and scout
    copters, no battle tanks. Super unit: the **Comet Lance**, a tall
    walker with a long lance cannon (range 19) and a great jet pack: it
    leaps up to 30 into the thick of the enemy every 24 seconds and lands
    like a comet, 110 damage to everything within 4.5.
  - *Overwatch:* sniper drones and spotters (no module of its own:
    `UnitDef.hangs` and `altitude`, spotting in `systems/targeting.ts`), in
    Coral Vigil colours. Its **drone loft** turns out **sniper drones**:
    small drones that fly higher than any other aircraft and fire a long
    rifle (range 27, 30 damage every 3.6 seconds) but see only 11 round
    themselves. They shoot further than that only at what one of its
    **spotters** can see (17 round each), and each such shot draws a faint
    blue line from the spotter to its mark. A drone holds still while it
    shoots rather than circling. With nothing to shoot it waits about 12
    behind a spotter of its own (the spotter the fewest drones have taken,
    so they spread out along the line), and over the front when no spotter
    is left, where it sees for itself and comes in range of the enemy's
    flak and rockets. Its barracks makes rifle squads and spotter teams:
    two spotters (a rangefinder and a radio, a carbine for show) with two
    riflemen, the spotters a couple of steps behind a frontline unit each.
    Its factory makes battle tanks, flak tanks and **watch striders**:
    striders with a telescope for a cockpit and a short gun (range 9), so
    they walk right up with the line, spotting for the drones as they go.
    No scout copters. Super unit: the Eye,
    a tall walker whose head is one great optic: it sees 30 round, far
    enough for its own heavy rifle (range 29), and twin point guns on the
    side of its head shoot at aircraft too.
  - *Ironclad:* mass-produced steel (`game/ironclad.ts`), the sandbox
    doctrine of the Ironclad Sovereign boss, in Iron Sovereignty colours
    (iron green with an oxblood trim). Its factory and the
    **crawler camps** it borrows from Nomad (its signature building is the
    crawler yard) turn out **stamped tanks**: cheap pressed-steel hulls at
    0.6 of a vehicle slot, weaker than a battle tank, with a short cannon,
    and the same hull with twin flak (**stamped flak**) or a rocket rack
    (**stamped rocket racks**, from the camps). Its factory also makes
    pairs of **stamped fighters** (stubby propeller planes, slow and soon
    out of rounds, which fly back to rearm over the Sovereign, or the base
    while there's none, and out again) and **land cruisers** (Behemoth's, shared): land battleships with three
    turrets that each pick their own target, two vehicle slots each, that
    pull up side on to the fight so all three bear; the aft turret faces
    astern and can't swing round through the funnels. Its barracks makes
    rifle squads and pairs of **deckhands**, who follow the tanks and weld
    up their own side's hurt machines (never soldiers or aircraft) with a
    torch, 4 health a second each, and barely fight. No battle tanks, no
    flak tanks and no scout copters: its only aircraft are the fighters,
    with a quarter more air cap than usual. Super unit: the **Ironclad Sovereign** itself, an amphibious land
    dreadnought on rows of road wheels (it can cross water, but its decks
    stamp only when there's dry ground by their doors) with bow guns, two deck guns (one
    on the bridge, one astern) and three **factory decks**. Each deck
    stamps out one unit every 30 seconds out of the doors on its sides
    (if the vehicle cap has room): tank hulls against armour, flak against
    aircraft, rocket racks against infantry. Every 10 seconds the decks
    look at the enemy within 45 of the Sovereign and share the dies out
    to match, the most needed on most decks; a deck that changes dies
    stops for 6 seconds while its crane swings round swapping them. The
    three lamps over each deck's doors show what it's making (amber tank
    hulls, blue flak, red rockets), and go dark while it retools. Each
    deck has 450 health of its own on top of the hull's: a hit takes its
    damage off the hull and off the deck nearest where it came from, so
    fire from one end knocks out the deck at that end first. A knocked-out
    deck is drawn as a burnt shell and builds nothing more. Its own side's
    aircraft rearm over it as over an airpad, and on an attack no
    vehicles are kept back round it as escorts.
  - *Tempest:* arcs and wet ground (`game/tempest.ts`), in Electrum League
    colours. Its arc troopers, arc tanks, pylon and the Thunderhead fire
    bolts that, after a direct hit, jump on to the nearest enemy unit close
    by (arc tank: up to 3 jumps within 4.5 units, each 70% of the last; arc
    troopers 2 jumps within 3.5), never to its own side, aircraft or
    anything already hit. Over water or wet ground at either end a jump
    reaches about twice as far, and a jump with both ends in the wet uses
    up only half a jump (so a bolt goes twice as far through a crowd stood
    in a puddle). **Wet ground** is a patch field like frost,
    drawn as small dark six-sided puddles, evenly spaced, each lying on
    the ground under it: hose trucks' water cannons soak the ground round
    what they aim at, and the Thunderhead rains on everything within 7
    units below it. It slows nobody, dries in a minute or so, and puts out
    fire on it. Each bolt, and each jump, stays drawn as a jagged line of
    light, holding one path, for about half a second, so you can see what
    it struck; it's drawn no brighter than Lumen's beams.
    Capacitor spiders (a big capacitor can on six spider legs) walk into the enemy and every 6 seconds let a shock
    go from its two terminals at every enemy on the ground within 6.5 units at once (up to 10),
    out to 9 for one stood on water or wet ground, and at whatever it was
    aiming at (a building too). Its engineers put up
    **arc pylons** as its field towers, throwing arcs at anything within
    14. The arcs do little to armour: its AT troopers and the hose
    trucks' light coilguns are its anti-tank. Its **pylon works** turns
    out arc tanks, hose trucks and capacitor spiders and throws arcs from
    its pylon at anything within 15. Super unit: the Thunderhead, a heavy
    storm bomber (an aircraft: anti-air and guns that can shoot up, like
    machine-gun trucks, reach it) that strikes with lightning jumping up
    to 3 times. It flies like a plane, never hovering: it banks round in
    circles over where it's going and round what it fights. It keeps with the army: it only goes after a target while
    some of its side's ground army is within 14 of it, and otherwise flies
    over the nearest of them. Shot down, it glides on for about 20 units,
    sinking slowly, before it crashes.
  - *Salvo:* missiles (`game/salvo.ts`), in Vermilion Command colours. Its
    launcher trucks (240 hp) raise a box of three rails into the sky and
    fire three missiles at anything 6 to 30 units off. A missile is a small
    one-way aircraft (28 hp, speed 6.5): it climbs from its rail to
    cruising height, flies at its target, following it if it moves, and
    9 units short pitches over and dives onto it nose first, bursting
    there (60 damage, splash 2.2). Anything that shoots at aircraft can
    shoot it down, and one shot down comes down where it is and bursts at
    40%. One that flies 16 seconds without arriving bursts where it is.
    The factory makes battle tanks, launcher trucks, **payload walkers**
    (slow, a twin cannon, and one big missile on the back: range 5 to 22,
    150 damage, splash 3.2, every 20 seconds), flak tanks (its only
    anti-air: its guns don't shoot at aircraft) and plenty of scout
    copters, which spot for its launchers so they can fire to full range.
    Missiles in flight don't count toward an attack's numbers. Its
    **missile works** turns out launcher trucks, payload walkers and battle
    tanks, and its open silo sends a long-range missile (15 to 60 units,
    120 hp, 160 damage) every 50 seconds at whatever it or a spotter can
    see. Super unit: the Starfall, a slow tracked launcher (range 10 to 40)
    whose great missile (140 hp) splits into six warheads 10 units short
    of its target, each aimed at one of the nearest enemies (120 damage,
    splash 3), with a twin autocannon turret on its front deck against
    infantry and aircraft.
  - *Railhead:* trains on track laid in the battle (`game/railhead.ts`), in
    Copper Combine colours. Its **rail yard** plans up to three lines, on
    the route tracked vehicles would take, all starting from its **spur**,
    a straight track laid from the start across the front of the yard and
    the mech bay beside it, that can't be broken (trains come out onto it
    in front of the building that made them, and change lines on it): one into the nearest enemy
    base and branches to the nearest outposts its side doesn't hold that
    no line passes within 8 units of already. A branch whose way runs
    along a planned line shares that line's track and forks off it where
    the two part (by 40% of the way at the latest, so there's more than one
    track where the fighting is), rather than laying a second track beside it. Track
    bends round corners, and each length lies along the ground under it,
    end to end with the next. It keeps three track layers (free trucks,
    replaced 25 seconds after one is lost). Nothing is laid at the start:
    the layers lay the lines a 2.5-unit length at a time (1.6 seconds
    each), each on the line with least track that it can work on, never
    two on the same length (a second layer on a line lays the next one
    along). A line whose next length has enemies within 13 units is left alone
    unless one of the side's trains stands within 20 of it to cover the
    layers. The yard turns out **war trains** (a gun locomotive pulling a
    gun car, a troop car and a flak car) and **artillery trains** (a
    locomotive and two artillery cars, whose howitzers lift higher the
    further they fire), 2.5 vehicle slots each, three
    trains at most (the railway gun aside). A train goes on the line with
    fewest trains once there's track for it and room, then runs out to the
    railhead (the end of the track or the first break) or up behind the
    train ahead, stopping to fight whatever any of its cars has in its
    sights. Below 40% health (front and cars together) it backs down the
    line to the yard and mends there (1.5% a second, not while enemies are
    within 13), and goes out again at
    90%. A train that has stood at the end of its way for 20 seconds with
    nothing to shoot goes back to the yard and out along another line
    (or changes onto it where the two share track, if it's on that part),
    easing across at the yard rather than jumping; new trains roll out of
    the yard onto the line the same way.
    Trains behind one coming back back up to let it by (or, at the yard,
    move over to another line); trains on lines that share track keep
    clear of each other on the shared part. A troop car lets off a squad of four
    riflemen every 45 seconds while its train stands at the railhead.
    Its network grows as the battle goes: once no line leads to a side
    still in the battle, a new line forks off its track where it comes
    nearest the nearest enemy base left and runs on there past the beaten
    side's ground, and a line whose railhead has got no further for 90 seconds
    gets a flank line, forking off halfway back and going round (kept 14
    units clear of where it's held) to the same place (two flank lines a
    yard at most, none round a flank line), at most six lines a yard
    (lines toward beaten sides don't count against either) besides those
    to enemies still in the battle (a side always gets a
    line to every enemy left: if no way forks off the network near the
    base, it tries further along, then straight from the yard). Routes keep
    2 units clear of buildings where they can, and never lay track touching
    one. Lines to a beaten side's base are laid no further.
    Shells and blasts bursting on enemy track wear it down, and a length
    that's worn through is gone: trains stop at the break and the layers
    go back to lay it again. Its engineers build nothing on track it has
    planned (nor do its allies'), and a line doesn't round a corner through
    a building; an enemy wall built across the line is a break too, which
    trains stop short of and shoot, and the layers wait till it's down.
    On a map with a rail line, a line runs onto the railway and along it
    where that's no more than 1.3 times as long as a way of its own (and
    rides 15 units of it at least): those lengths are there from the
    start and can't be broken, and trains on them stop short of any other
    train there, the railway's own armoured train included. Its track is
    the same sleepers, rails and gauge as the railway's, and lies over
    town roads the same way.
    When a locomotive is destroyed its cars stay
    where they are and fight on. Tanks, flak tanks and scouts come from the
    factory. Super unit: the railway gun, a great gun (44 range) on the
    track, pushed by its own locomotive, its barrel lifting for range.
  - *Myriad:* segmented creatures (`game/segments.ts`, `game/myriad.ts`),
    in Umber Hegemony colours. A myriad is a head and a line of segments
    that hang one behind another and swing round after it, never bending
    sharply enough to fold back through themselves, each with its own
    health and guns that turn on their own (a pair of little guns that
    shred infantry and barely scratch armour; every third segment carries a
    mortar instead, lobbing shells over the creature's own line). The neck between two pieces
    bends toward the one in front. A hit on the head takes off the last
    segment instead while there are any, so a myriad gets shorter rather
    than dying. A segment that dies in the middle **splits** it: the
    segments behind the gap go on as a unit of their own, the first of
    them leading. (Death throes, where each segment that dies fires one
    weak lobbed shell at the nearest enemy within 12 units, is a campaign
    tech, not part of the doctrine.) Its myriads are few and strong: six
    segments, a heavy cannon in the head, 2.5 vehicle slots; they wade any
    water slowly. Myriads and the Worm King circle what they fight instead
    of stopping at range, so the whole body sweeps round and fires (on
    gentle ground, and while they have half their segments or more; on a
    steep slope, or cut short, they stand and fight). The **Carapace** is a
    trilobite: a broad armoured shield of a head that rams in and crushes
    what it meets (melee), and three plates narrowing to the tail, which
    take the head's hits first. The **Skitter Tank** is a battle tank's
    turret on six legs, with no segments, that climbs like a spider. A
    myriad whose line comes to lie straight across water,
    head and tail on dry land, stops there for 20 seconds as a **body
    bridge**: anyone can drive over its back (and anything still on it
    when it gets up, or when it dies, goes in the water). It gets up early
    if it loses two segments, waits up to 10 seconds more for its back to
    clear, and won't lie down again for 40 seconds. A hacked or boarded
    creature turns whole, segments and all. Its factory builds Skitter
    Tanks, myriads, Carapaces, flak tanks and scouts, and its **brood pit**
    turns out myriads and Carapaces. Super unit: the Worm King, eight armoured segments long,
    with a maw cannon in its head and a twin cannon turret on each segment that also reaches aircraft.
  - *Patchwork:* salvage (`game/salvage.ts`), in Rust Commune colours.
    Salvage trucks look for vehicle hulks within 26 units, anyone's (not
    super units' or aircraft's), drive out, hook one on a tow rope (drawn
    as a sagging line) and drag it home at 55% of their speed to the
    nearest junkyard. The hulk is dragged: it trails at the rope's length
    and swings round only as the rope pulls it. Trucks only go for hulks
    that haven't started falling apart, and one a truck is after, on the
    rope or waiting at the yard doesn't fall apart. The **junkyard** welds each hulk in turn, 18 seconds
    apiece, into a scrap unit that drives off from where the hulk lay,
    while the side has room in its vehicle cap. Every scrap unit is put
    together from parts (`game/kits.ts`), so no two look alike: the
    hulk's own kind of hull (a truck's or buggy's becomes a wheeled Scrap
    Buggy, a hovercraft's a Scrap Skimmer, a tank's a Scrap Tank, a big
    tank's or a walker's a heavy Scrap Crawler), a main gun on a turret
    (half the time the kind the hulk died with: a cannon, twin
    autocannon, rocket rack, junk mortar or flamer), a bolted-on side gun
    for each of the hull's side hardpoints (a tank has one, a crawler
    two: machine gun, rocket pod or cutting torch), and often one system
    (side plates, +3 armour and a little slower; smoke pots; salvage
    jaws that eat hulks to mend, like the Chimera; a spotter mast that
    spots for artillery; or, off a hulk that had one, a point-defence
    laser). Health and armour are the same for all of them; the hull
    sets the speed, the guns the fight. The model viewer's *Patchwork
    kits* list shows a sample; it also turns out a salvage
    truck every 55 seconds. If the truck dies on the way the hulk lies where it was
    dropped, for anyone's truck to fetch. Its factory builds tanks,
    salvage trucks, flak tanks and scouts. Super unit: the Chimera, a tank
    turret with twin guns on two legs and a rocket pod on a bracket at its side, which
    eats a hulk it walks within 3 units of to mend 110 health.
  - *Corsair:* harpoons and boarding (`game/corsair.ts`), in Indigo
    Free Company colours. Heavy harpoon trucks fire a harpoon on a cable (drawn as a
    sagging line) that pins an enemy vehicle to 8% of its speed for six
    seconds, while the truck lives; they only aim at vehicles that can be
    boarded. Boarding crews of three ride in on **boarding buggies** from
    the factory, which hang back behind the harpoon trucks until a pinned
    or hurt enemy vehicle is within 18 units, then run in and drop the crew
    beside it (a crew whose buggy is wrecked under it jumps clear and goes
    on on foot). The crew climbs in, out of reach of the guns outside, and
    fights the vehicle's own crew for it: every boarder inside pushes the
    takeover on, and the defenders throw one out dead every few seconds,
    faster the healthier the vehicle is. One crew of three takes a vehicle
    at about 80% health or less; a fresh one needs a second crew in with
    them. While the fight goes on the vehicle barely moves and its guns fire
    slowly, and the boarders' own side holds its fire on it. A taken vehicle
    turns Corsair colours, fights for Corsair from then on, and the survivors
    stay aboard as its crew; if it's wrecked under them they jump clear.
    Super units, carriers,
    engineers and outpost guards can't be pinned or boarded. Prizes count
    in the unit cap (harpoon trucks take only half a slot), so captures can push it over and stop it building
    more of that kind until it's back under. Its **prize yard** turns out
    boarding buggies and harpoon trucks. Its barracks turn out plain rifle
    squads. Its engineers put up a dock on the nearest shore (with none
    near, they dig a harbour basin by the base for it, as Tidewater's do,
    but no canals), which launches light **gunboats** (a bow gun, thin hulls): they
    patrol the water and don't board anything.
    Super unit: the Galleon, a warship's hull on two legs set back under
    its stern, with a twin gun turret on the foredeck that carries the
    foremast, that puts four boarders over the
    rail every 45 seconds.
  - *Quartermaster:* ground ammunition (`game/magazines.ts`), in Khaki
    Commissariat colours. Gunners (heavy machine guns, squads of three
    with an AT trooper), heavy gun tanks (a big, wide shell blast), quad
    flak tanks (four barrels, hitting aircraft and ground), rocket haulers
    (an eight-rocket salvo that empties the magazine, so each salvo needs a
    reload) and the Marshal carry so many trigger pulls (a whole burst or
    salvo is one: 8 for gunners and the Marshal, 6 for heavy and flak
    tanks, 1 for rocket haulers): over half full they fire 1.35 times as often (the rocket hauler doesn't speed up), under a
    quarter they fire slower, and under 15% they break off to the nearest
    supply truck or dump (or home) and come back once full. Supply trucks
    are a small fleet on a cap of their own (four, outside the vehicle
    cap): each carries 40 rounds and no gun, follows whichever gun needs
    it most (so they go down the lanes the guns took), tops up every
    magazine within 6 units by one trigger pull a second, and drives back to a dump or home to load up
    when it's empty. Its engineers put up **forward dumps** (two at most): one a
    third of the way to the enemy, then behind outposts it holds. Its
    **supply depot** turns out the supply trucks (and only them; its
    factory builds the fighting vehicles) and feeds the base. Enemy Commanders hunt supply trucks that are feeding guns
    firing on them, like long-range artillery. Super unit: the Marshal, a
    heavy tank with a huge six-barrelled rotary cannon that goes through
    shells fastest of all.
  - *Lumen:* beams that build up (`game/beams.ts`), in Argent Synod
    colours. Its infantry are ordinary rifle squads. Beam walkers, halo
    trucks and the Sunspire hold a steady beam in the side's colour on their target
    that bites harder the longer it stays on it, up to 1.85 times as hard
    after four seconds for walkers, and is drawn thicker and brighter as it
    heats. A new target
    or a break of more than a second in firing starts it over. Halo trucks
    follow the army with a laser that builds up on aircraft, and a ring of
    point-defence lasers (`game/pointDefence.ts`) that burns enemy lobbed
    shells, mortar bombs and thrown scrap out of the air within 13 units,
    one every 0.9 seconds: a flick of light and a puff, and nothing lands.
    Its **halo array** turns out beam walkers and halo trucks and guards
    the base the same way (20 units, one every half second). Direct fire,
    flame and orbital strikes can't be shot down. Super unit: the
    Sunspire, a tall truncated pyramid on four short legs with a great lens in its
    turning capstone, whose long beam builds up for five seconds.
  - Walkers (on any side) step over walls, and don't waste shots on them.
  **Carriers** (`systems/carriers.ts`) bring a squad with them and drop it
  off when an enemy they're after is close or they reach their objective;
  the squad then fights (and is refilled in territory) like any other, and
  the carrier loads up again a minute later (the Airship Carrier works the
  same way with drones). Each doctrine's
  units, caps, buildings and Eternal fallback waves are data in
  `game/doctrines.ts`.
- **Aircraft** fly over terrain, buildings and ground units, and circle
  whatever they're fighting rather than parking over it. Only weapons
  made for it reach them: AT troopers' missiles, MG trucks, flak, towers,
  striders, Titans and other aircraft. Explosions reach as far up as they
  do sideways, so a shell bursting on the ground doesn't touch an aircraft
  overhead. Shot-down aircraft fall out of the sky.
- **Unit caps:** each side has a cap per category: infantry, vehicles,
  aircraft and super units (the Titan and the other doctrines' super units), leaned by
  the side's doctrine. Most units take one slot; a unit can take less or
  more (`UnitDef.capCost`: a duelist takes half, a reaver one and a half),
  still out of the one shared vehicle pool, so the survivors of a long
  battle still drift towards its stronger units. A full category stops its own production but not
  the others. Super units are rare: a small cap (1 by default) and a slow
  mech bay, and losing one is a real setback: the bay starts the next from
  scratch, a full build time away, whatever it had done while capped. The super cap can grow during a battle, with the tide ramp (up
  to 3× when the ramp tops out; the default) or by one for each outpost
  held past the first, or stay fixed. An option (off by default) only lets
  a side build them while it holds an outpost; it's off because the first
  side to attack tends to take the outposts and with them every Titan.
- **Outposts:** small capturable forts in no-man's land (see Outposts in [systems/battle-ai.md](systems/battle-ai.md)). Pick
  how many (Auto is one per side), how strong their bonuses are, and how many
  squads hold them between attacks (off by default).
- **Conquest:** no rebuilding. A side is knocked out when its HQ and every
  production building are destroyed, and the battle ends when only one team
  is left standing; after a victory banner with a summary of the
  battle (units fielded and lost, kills, buildings razed, each side's top
  unit) a fresh map starts with the same settings. "Set up after this battle" goes to the setup
  screen instead, and "End battle and set up" goes there right away.
- **King of the hill:** Conquest's rules plus one more outpost, the hill,
  on the fairest ground near the middle (about as far from every base; towns
  keep off it). It's bare ground round a tall beacon in its middle (the
  hill's post) flying its holder's banner, with no towers or guards, so whoever takes it has to hold it with
  their army. Attacks go for the hill instead of the enemy base, and a team
  that holds it keeps its army there between attacks. The holder's clock
  runs while no enemy is within a few units of the ring; the first team to
  hold it for **Hold to win** (5 minutes by default) in all wins. A bar at
  the top shows each team's time left, and the ticker calls the last minute
  and the last 30 seconds. The nearer the holder is to winning, the smaller
  the edge (and the army) the others wait for before going in. Near the
  end, once the holder is about as close to winning as the others' army is
  from the hill (plus 25 seconds), they go **all in**: everything they have
  sets out at once, nobody stays to hold other outposts or goes home to
  regroup, and they keep at it until the clock is stopped, so a match ends
  in one big last fight rather than a standoff. The ticker calls it. (The
  holder walking round the hill isn't an attack on anyone's base, so
  nobody stays home for it.)

## In battle

**Controls:** WASD / arrows or right-drag to pan, wheel to zoom, Q / E to
rotate, F follows the fighting, V the director camera, U the unit camera, T toggles tilt-shift, G opens the god powers,
H opens photo mode, space pauses, 1-4 set speed (pause, 1×, 2×, 4×), Esc cancels.

The **Battle controls** panel (top right) sets speed and camera effects.
**Speed** has the pause, 1×, 2× and 4× buttons (the same as keys 1-4) and
a slider for any speed from 0 to 8× in 0.1× steps. Big battles may
stutter at the top of the slider, when the computer can't keep up.
The **camera** buttons pick who moves the camera. **Free** is you.
**Follow** (F) glides to wherever the biggest fight is. **Director** (V)
works like a sports broadcast: every second it scores each fight by its
hits, kills, buildings under fire and super units, and by how even it is
(an even fight beats a rout). It holds a shot at least 14 seconds and cuts
only to a fight nearly twice as good, or early for a super unit dying or
an HQ falling. Each shot centres on the gap between the two sides' fronts
and looks across it, so one army is on the left and the other on the
right, zoomed in as close as fits them. On a cut it keeps the angle it had
if that's near enough, rather than swinging round for every new fight. It
turns a little either way to put a hill's crest up the screen, so you see
units climbing it on the left and right, rather than across the screen,
where it hides what's behind; it comes down low to show the slopes in
profile, and goes higher where hills, dense forest or buildings would hide
the fight from low down. Then it stays put: it doesn't turn while a shot
lasts (unless one army comes right round in front of the other), moves
only if the fight drifts well off centre, and zooms only if it outgrows
the picture or shrinks well inside it. It glides between shots, rising
for far jumps; it never cuts or fades. **Unit** (U) rides with one unit:
the one you clicked, or a strong one in the director's fight. It looks
from behind the unit, a little to one side (further round if a hill, trees
or a building would block the view), toward what it's doing: its target,
or where it's headed, or just ahead of it. The unit sits in the bottom
quarter or so of the picture, with what it's doing up the screen ahead.
When it dies the camera stays on the wreck for 3 seconds, then picks another
unit nearby; click a unit to ride
with it instead, Esc to stop. Panning by hand gives the camera back to
you. **Shadows**
High / Low / Off trades looks for speed in huge battles; shadows are only
drawn around the part of the map in view either way. **Resolution**
Full / ¾ / ½ draws the battle with fewer pixels and scales it up, for big
or high-DPI screens and slower GPUs. These are remembered
in this browser rather than in the battle link. Infantry sprites are drawn
mirrored when they face left on screen, so they point their weapons the way
they face from any camera angle. Click any unit or building
to inspect it. A small circle after each weapon, ability and build fills
as it reloads, recharges or comes along, and turns solid gold when it's
ready and waiting: one per weapon on a unit with several (a Leviathan has
four), the next batch and any flagship on a building that makes units,
and shields, squads aboard a carrier, ammo and rearming, clockwork,
stealth, jamming pulses, holograms and a fabricator's salvage where a
unit has them. Hover a circle for its percentage.

Some units lead the allies round them with an **aura** (a boss's titans,
banner bearers): a dim ring in the aura's colour runs out along the
ground from the leader every few seconds to hint how far it reaches, and
every unit it's helping has short turning arcs of that colour under it,
drawn over the ground like an outpost's ring so they show on slopes. A unit in two auras gets the better of each bonus, not
both added up. Kill the leader and the arcs fade.

### God powers

The **God powers** tab (the button beside the panel, or G; × hides it again)
is everything you can do to the battle. There are no cooldowns: it's a toy.
Pick the side you're acting for, then:

- **Orders**: Attack / Hold / Auto for that side (Auto follows the ebb and
  flow of the battle), a rally flag, or the same for every side at once.
- **Bless or curse** a side for 30 s, a minute or two: faster production,
  healing wherever its units are (gold motes rise off them), or a curse
  that withers them (dark wisps). Lift ends them early.
- **Airstrike**: drag a line and bombers fly it. Light (many small bombs,
  for infantry), Heavy (fewer big ones that crater the ground), Carpet
  (three bombers abreast) or the Big one (one huge bomb on a point, a deep
  crater and a long shake). Bombs hurt every side.
- **Earthquake**: Tremor, Quake or Cataclysm. The ground heaves into ridges
  and hollows (routes and line of fire follow), buildings crack, trees
  fall and the camera shakes.
- **Shape the land**: hold and drag to raise, lower (down into a lake) or
  flatten ground, plant dense forest or fell it, with a small, medium or
  large brush; drag a bridge across water, or a wall (nobody's, so it
  blocks everyone until it's shot down).
- **Drop units**: any unit, 1 to 25 at a time in a ring, for the side
  you're acting for. Caps don't apply, so a dozen Titans is fine.

### Ticker, voices and photo mode

The **battle ticker** (top left, on by default) is a quiet feed of what's
happening: outposts changing hands, super units falling and where ("at the
fuel depot in the north", "on a bridge", "outside Crimson Brigade's base"),
production buildings razed, attacks setting out, sides knocked out.
**Commander voices** (chips under the ticker checkbox, off by default) let
the Commanders of the sides you pick speak in the ticker as their plans
change, each in its doctrine's manner: setting out ("Floor it, lads,
Cobalt Accord won't know what hit them!"), pulling back, defending the base,
taking an outpost, sending a gun hunt, losing the super unit. A voice line
takes the place of the plain line for that side, and a Commander keeps
quiet for 15 seconds after speaking (except when its base is attacked or
its super unit falls). Picks are kept by side name, so they carry over
between battles. **Show front lines** shades the ground in the colour of whoever holds it, from
where each side's strength is (buildings hold the ground they stand on),
greyer where it's contested; the front is where the colours meet. Both are
remembered in this browser.

**Photo mode** (H, or the button in the panel) hides the interface and puts
a small bar at the bottom: tilt the camera from nearly flat to straight
down, zoom in much closer, set the time of day (dawn to dusk: the sun
moves and the light warms as it gets low), adjust the tilt-shift, pause,
and save the picture as a PNG. H or Esc leaves it, putting the camera
and light back.

### After the battle

When a battle ends, the banner shows a **chart** of each side's army
strength through the battle, the **turning point** (when the winners took
the lead in strength for good, or that they led throughout, or won on the
buildings without the bigger army) and the **unit of the battle**, the type
with the most kills on any side, with the army strength of what it killed
(so a tank counts for more than a rifleman). Side names and chart lines in
dark colours are lifted toward white so they read on the dark panels.

## Sound

All sound is synthesized in code (`src/audio/synth.ts`): no sample files.
The recipes are rendered once into clips in a worker when sound starts
(on the first click or key press), and the battle's events play them,
placed by where the camera looks. The panel's Sound section has mute (M),
volume, a Focus slider for how closely the sound follows the camera, and
a mix per category (gunfire, cannons, artillery, buildings, chimes,
ambience); settings are kept in this browser. [systems/audio.md](systems/audio.md) explains
how the sounds were designed and checked.
