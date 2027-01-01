# Battles: bases, attacks and the Commander AI

How a battle runs once it starts: what bases build, when armies attack,
and what each side's AI (the **Commander**, one per side, in
`src/game/commander/`) does between and during attacks. The player never
commands units directly; they steer with the rally flag, Attack/Hold
stances and god powers (see [../player-guide.md](../player-guide.md)), and
every Commander job stands down for those. Each module's header comment
has the details; this is the overview.

Every Commander job reads one shared picture of the battle
(`commander/commander.ts`: armies, strength, make-up, goals), the
strength map (`commander/strength.ts`) and the map's key places
(`commander/places.ts`). The Commander system runs last each tick and only
reads the battle, so its decisions take effect next tick.


- Each base has an HQ, barracks, vehicle factory and mech bay that produce
  units on timers, plus its doctrine's signature building and guard
  towers. A guard tower's cannon switches to an armour-piercing shell
  against tanks and other heavily armoured targets. What each building turns out depends on the doctrine. Infantry come in squads of riflemen
  with an AT trooper. Squads march huddled together and open out once
  they have something to shoot at, have fired or have been hit (for six
  seconds after), so a big infantry army fits on its rally ground but one
  shell still doesn't catch a whole squad in a fight. A civilian town sits in no-man's land.
- **Units that break off on their own** (in `game/systems/ai.ts`, before
  any order): a unit with `retreats` falls back to mend when beaten
  (`retreat.ts`), and a unit with a ground `magazine` that is nearly dry
  drops back to the nearest supply truck or dump of its side, or its base,
  and returns once full (`magazines.ts`); a supply truck with rounds aboard
  follows whichever allied gun with a magazine needs it most (emptiest,
  then nearest, and not one another truck is already with), so the trucks
  go where the guns went and spread over the army; a supply truck that has handed
  out its load drives back to the nearest dump or its base to load up,
  a boarding crew (or a boarding buggy with a crew aboard) with a
  vehicle picked out runs straight at it (`corsair.ts`; until then a
  boarding buggy is support that tags along behind a harpoon truck,
  `UnitDef.escorts.follows`, and nobody shoots a vehicle their own side's
  boarders are fighting aboard, `targeting.ts`), and a salvage truck with
  a hulk picked out drives to it, then tows it to its junkyard
  (`salvage.ts`). A Maelstrom banner bearer is support that keeps with a
  frontline unit of its own element team (`UnitDef.escorts.squad`), and
  any frontline ally once its team is gone. Maelstrom's element teams of
  one element all take one lane in an attack, the elements dealt out over
  the lanes (`Lanes.laneFor`'s `group`).
  A flier that keeps with its army (`UnitDef.keepsUp`, Tempest's
  Thunderhead) goes after a target only while some of its team's ground
  frontline is that near it; otherwise it flies over the nearest of them,
  so it can't drift off alone to circle the enemy base.
  They fight only what they pass. A myriad lying across water as a body
  bridge has its AI put away until it gets up (`myriad.ts`), and a
  segmented unit's segments never have any (`segments.ts`); one broken
  off in the middle leads the rest with a copy of its old front's mind
  (same squad, so the same orders). A unit with `UnitDef.circles` (the
  Myriad, the Worm King) doesn't stop at range in a fight but
  circles its target like an aircraft, so its body sweeps round and every
  segment's guns bear; but only while it has half its segments or more,
  and on gentle ground (rise over run 0.5 at most, under it, where it's
  going round to, and on the way: `sweeps` in `game/systems/ai.ts`).
  Otherwise it stands and fights like anything else. A unit with
  `UnitDef.broadside` (the Land-train, land cruisers) drives round its target at 60 to
  85% of its range until its front and last car both lie across the line
  to it, then stops side on so every car's guns bear (`broadside` in
  `game/systems/ai.ts`); its rocket racks lob, so the cars never block
  each other's shots. A Land-train whose lead car died is led by the next
  car, which keeps the broadside.
  Railhead's trains and track layers have none: `railhead.ts` drives them
  along the line. When the offensive counts whether a team fields enough of
  its army to attack, segments don't count as units (they go with their
  front). Trains are never on an attack's roster (they can't leave their
  track), but they push up their line anyway, so they count toward
  whether the team is ready: their strength, and as many units as the cap
  room they take.
  Engineers put up nothing on track their side or an ally has planned
  (`Tracks.crosses`, checked in `engineers.ts` buildAt).
- **When to attack** (`game/offensive.ts`). With the default *readiness*
  timing, each team masses at home until it fields at least 70% of its unit
  cap and its army outweighs the defence at the enemy base (units and
  towers there, by `fightingStrength`: the square root of toughness times
  damage per second; a missile launcher's damage is its missiles'
  warheads', since its own shot does none, and a shotgun's counts the
  pellets that land, `PELLETS_LAND` of them) by a margin. The margin starts at 1.6× and falls to
  0.8× over 150 seconds of waiting, so evenly matched sides don't stall.
  A team whose bases are all under attack stays home to fight first. An
  attack is spent once the units that set out are down to 45% (units built
  meanwhile still join in), when its target is knocked out, or after two
  minutes; the army falls back and regroups for 45 seconds before the next.
  Without the regroup pause and staying home under attack, both armies set
  out for each other's empty bases and battles were a third shorter. The
  timings stretch on bigger maps. With *tide* timing, attacks follow the
  tide's clock instead.
- **The Commander** (`game/commander/`). A planner per side, being built
  in steps above the squad AI. Every two seconds it rebuilds each side's
  picture of the battle (where its army is, its fighting strength on the
  ground, in the air and against aircraft, a strength map in 6-unit cells,
  what kinds of unit it and its enemies field) and states the team plan
  above as goals: mass or regroup at the rally point, push an enemy base,
  or defend home. It also knows the map's key places, found once while the
  map loads.
- **The roster** (`game/commander/roster.ts`). Each refresh the Commander
  reads every army unit once (side, squad, position, speed, weapon,
  strength), and the jobs that pick squads (task forces, hunts, the home
  watch, the reserve, charges) build the squad facts they need from it
  rather than each walking the world.
- **The tactics sheet** (`game/commander/tactics.ts`, *Tactics* under each
  side, URL `tactics1=`...). The player leans each unit type toward or
  away from nine jobs: raid (task forces), hunt, reserve, guard (the
  watch's land jobs), shore (its shore jobs), cover, escort, spearhead
  and skirmish. A job still decides for itself whether to go and where; the
  lean changes which squads it takes, and how many. *Never* leaves a squad out (a
  squad's lean is its units' average; -1.5 or below counts as Never);
  *Prefer* (1.5 or above) sorts it ahead of every other squad; *Less* and
  *More* scale the distance, time or speed the job sorts by (×1.4, ×0.7).
  Cover and escort are handed out per unit, so they read the unit's own
  lean: More or Prefer adds any unit that shoots aircraft to the flak, and
  any land unit to the escorts. Units on More or Prefer also make their
  job bigger (`Tactics.size`): its usual share of the army (raids,
  hunts, the reserve, the watch, the number of escorts) grows by 1.5×
  the share of the side's strength on Prefer for it (More counts half),
  at most ×1.6.
  *Spearhead* (`game/commander/spearheads.ts`) is a job only a sheet
  fills: as each attack sets out, land squads leaning More or Prefer
  toward it (up to a quarter of the side's strength, grown as above)
  lead it, and the rest of the attack stands a little way behind the
  spearhead's foremost unit (5% of the way between the bases) until it
  is in a fight (any of it fired in the last 3 s), has led for 50 s, is
  down to half strength or is three quarters of the way there; then
  everyone closes up and goes in. Meanwhile the spearhead itself waits
  whenever it's more than 12% of the way ahead of the rest's average.
  *Skirmish* is also sheet-only: a squad leaning More or Prefer toward
  it (`Tactics.skirmishes`) closes only to 95% of its reach (not 85%),
  and when what it's fighting comes inside 70% of its reach and is
  slower than it, steps 6 m straight back from it (`systems/ai.ts`), so
  fast long-ranged units kite slow ones and gain nothing against quick
  ones or buildings. With the *Kiting* setting (`armies.kiting`, URL
  `kite=1`, off by default while it's measured), every other ranged
  land squad but those leaned Less or Never does a gentler version:
  only from an enemy inside 60% of its reach that it's at least 1.4×
  as fast as, 4 m back, closing to the usual 85%. Leaning the slowest units into it
  makes the attack land as one body. Boats and aircraft don't wait.
  An empty sheet leans nothing, and battles
  play out exactly as without it. `canDo` says which jobs a unit can take
  at all, for the setup screen.
- **Task forces** (`game/commander/taskForces.ts`). Between attacks, the
  Commander can send up to 35% of a side's army (the *Task forces* setting
  under Outposts; 0 turns them off) to take an outpost its team doesn't
  hold, or to save one of its own that an enemy is taking. It picks the
  cheapest outpost it can beat: a force needs 1.6× the enemy strength
  there (garrison, guards and armies), and nearer outposts come first. Up
  to two forces at once; the nearest free squads go. A force that's down
  to 45% of its strength, or hasn't taken its outpost in 100 seconds,
  comes back, and the side waits 45 seconds before trying there again.
  Once taken, the force holds the outpost. When the team attacks, every
  force joins the attack, and an attack on the side's base calls them all
  home. Boats and super units stay with the main army. The rally flag and
  any stance but auto override task forces.
- **Jobs that suit the unit** (`game/commander/roles.ts`). Flak (flak
  tanks and walkers) goes to whatever of its side's the enemy's aircraft
  are over (its base, its army, outposts it holds, its task forces), where
  its side has least anti-air for them, and a task force heading where
  there are enemy aircraft takes flak first. Between attacks, artillery
  (the `highGround` job) waits on high ground near the rally point: up to four hilltops within 30
  units of it (at least 1.5 higher, not out in front, 9 apart, highest
  first), each a short drive from it by ground (route cost at most 42, so
  never across water or out along a long neck), four guns on each, the
  nearest first; any more wait at the rally point, so an artillery-heavy
  army doesn't jam itself onto one peak. On an attack, the three
  nearest vehicles keep round each super unit, except one with factory
  decks (the Ironclad Sovereign), whose stamped tanks stream out of its
  doors instead. Like task forces, the rally
  flag and stances override these, and an attack on the base calls
  everyone home except the flak.
- **Production advice and styles** (`game/commander/advice.ts`). Within
  its doctrine's own table, each side's Commander leans production toward
  what it's short of, by at most the *Build advice* setting (±30% of a
  unit's weight by default; 0 is off). Short of anti-air against enemy
  aircraft, it builds more flak (and other guns that can shoot aircraft,
  at half the lean), and less with no aircraft about; against an enemy
  that's mostly armour, more hard hitters (35+ damage a hit); against one
  that's mostly infantry, more that sprays (splash, or light guns). Each
  side also has a style, picked next to its doctrine: *balanced*;
  *cautious* (half the task forces, wants 1.25× the edge before a team
  attack, prefers near outposts); *aggressive* (1.3× the task forces,
  attacks with 0.8× the edge); or *raider* (1.7× the task forces, goes for
  far-off outposts, and leans production toward fast units).
- **Engineers** (`game/commander/engineers.ts`). Every doctrine's HQ
  trains engineers (one every 40 seconds, up to the *Engineers* setting
  under Armies, 2 by default; 0 is off) when its Commander has work for
  them. They fortify with lines of wall segments, each with a field tower
  (a guard tower, Rime's with a frost mortar, Tempest's an arc pylon; at
  most two per side) just behind it: across a choke
  point on the enemy's way in that suits the doctrine (a valley between
  steep slopes for Talon, a neck of land between waters for Tidewater;
  other doctrines only wall a choke close to home), in front of outposts
  held out toward the enemy, behind the army while it pushes forward, and
  in front of the rally points. With nothing to build they follow a push,
  so the next line goes up where the front now is. A wall stops shots like
  any building, so it's cover, and attackers have to go round it or knock
  it down. Walls crumble over ten minutes and towers over fifteen; neither
  is rebuilt (no rubble), they don't count as production in Conquest, and
  a side has at most ten wall segments standing. Doctrine jobs: Legion
  digs trench lines with a berm instead of walls (soldiers in a trench
  stand up to shoot over the berm, shots at them from afar mostly hit it,
  and bursts outside reach them halved), Bastion builds comms arrays, and
  Tidewater builds a missing dock or hover pad and digs canals of
  boat-deep water a few metres at a time (never one that cuts a base off
  by land; with no boat-deep water anywhere near, they dig a harbour
  basin by the base for the dock). Its canals are as wide as its
  Dreadnought, so the flagship sails them too, and on the way they dig
  out water already there that's too shallow or narrow for it (a pond's
  shallows where the canal meets it); see `canalHalf` in
  `commander/engineers.ts`. The base's missing dock or pad, and
  digging toward it, come before any other job, whichever engineer is
  nearest. A base that starts with a dock gets no hover pad: a coastal
  base with both from the first minute out-produced everyone and won most
  wet-map battles early, while an inland base has to dig for its dock.
  Corsair builds a dock too, on the nearest shore, or with none near it
  digs a harbour basin (or water in from further off) for it the same way;
  it builds no hover pad and digs no canal toward the enemy. Legion also puts a pair of walls out in front of each trench
  line, and Skyline puts up forward helipads behind outposts it holds,
  where its aircraft rearm. Any side's aircraft also rearm over a unit
  of theirs that rearms them (`UnitDef.rearms`, the Ironclad Sovereign),
  whichever pad is nearest. Quartermaster puts up forward dumps in the
  same way (two at most, sharing the count): the first a third of the way
  toward the nearest enemy, then behind outposts it holds, where its supply
  trucks load up and its units resupply. Bulwark sets prefab bunkers down
  as well as its walls and towers (`bunkerJobs`): each a step (8) beyond the
  furthest one it has toward the enemy it faces, set off the way left and
  right by turns (machine-gun bunkers one side, gun bunkers the other),
  while that's still short of the front (the furthest toward the enemy of
  its rally point, its army's middle on a push, and its set-down Keeps,
  `BuildingDef.anchors`), up to three at once; the first always goes up
  just past the base's edge. Bunkers and forts keep 5 from bridges and
  don't stand in a gap with water or cliffs within 5 on opposite sides
  (`roomForWorks` in `bulwark.ts`), so its line never shuts its own way
  through a narrow neck or pass (along one shore is fine); a step that
  lands in one is skipped. They stay where
  they're put (no crumbling), up to one for every 9 units of the way to
  the nearest enemy base (5 to 12), and a line pushed back starts again
  from the furthest bunker left; it trains one extra engineer while it has
  bunkers to set. Its Keep (`UnitDef.settles`, `game/bulwark.ts`) is an
  ordinary super unit to the Commander until an enemy comes within 20 of
  it out past home; then it sets down there for good, unless its side
  already has three forts or one within 28, and frees its super slot, so
  the next Keep drives out past it and the forts leapfrog. A side with
  forts masses 8 behind the furthest one instead of in front of its base
  (`Lanes.advances`, set in `bulwark.ts`, mirrored with the Commander's
  state), so every push sets out from its works and the bunker line follows. Everyone else throws timber bridges across an
  enemy Tidewater's canals where one cuts the land way to the enemy to
  80% or less (two at most per side): a bridge comes down after ten
  minutes, or when enemy shells landing on it have done 600 damage, and
  anything on it goes in the water. Engineers don't build where an enemy
  unit is within 14 units, take no cap, never join an attack or a task
  force; the rally flag and stances pause their work. Every side's
  engineers also keep a way open across the map (`crossings.ts`): when
  there's no way from the base to the nearest enemy's at least 2.2 units
  from water all the way (room for a super unit), because craters have
  flooded it, a god power's Lower Land has cut it, or anything else, they
  throw a timber bridge over the gap if it's short enough and raise the
  ground in it with earth, a few metres at a time, until there's a way
  again; that comes before every other job. Any water the battle made is
  filled however deep (a deep hole fills faster while it's deep, so a
  three-metre trench takes a few minutes); of the map's own water only
  shallows up to half a unit deep, never a lake, the sea, a river or a
  canal. The exception is where a map bridge fell (*Bridges fall*): two
  minutes after it came down, the water it spanned counts as a gap that's
  bridged again with timber however wide (up to 48 m), never filled, so a
  map cut in two by fallen bridges is joined again. Timber bridges don't count as a way across, so the gap under one
  still gets filled. Each side picks where to cross for itself: where
  filling costs least once enemy units near it (and enemy bases) are
  added, and its own units near it taken off, looked at again every 20
  seconds, so its engineers work away from the enemy's armies and two
  sides cutting across the same water mostly do it in different places.
  Engineers at work on a crossing and the other side's engineers don't
  shoot one another. Engineers with
  nothing to build **repair** their side's land vehicles that are out of
  the fighting (below 97% health, not hit for ten seconds, no enemy within
  14 units): they walk over and patch it up at 0.8% of its health a second
  (2.5 at least), with welding sparks. Bridge repairs are still to come.
- **Hunting the guns** (`game/commander/hunts.ts`, *Gun hunts* under
  Armies, on by default). A howitzer, rocket truck or other long-range
  artillery shelling a side from beyond its reach gets hunted: the side's
  Commander sends its quickest squads (up to 30% of its army, enough to
  beat what's guarding the gun) to kill it. If the enemy's army stands
  between them and the gun, they swing out round the quieter side first
  and come at it from the flank, not stopping to fight on the way; then
  they charge the gun and shoot it before anything else in reach. A supply
  truck (Quartermaster's) is hunted the same way while it's feeding guns
  that have fired on the side in the last ten seconds, so hunters slip
  round the front to catch the trucks and the guns they fed run dry. A
  dart truck (Serum's) is hunted while it has dosed its beasts in the last
  ten seconds. One hunt
  per side at a time; it ends when the gun dies, the hunters are spent, or
  after two and a half minutes. The plans overlay draws it as an arrow
  round the flank to the gun.
- **Keeping out of where they're weak** (`game/commander/threats.ts`).
  Each Commander maps how dangerous every part of the field is to
  infantry (artillery, big blasts and flame most), vehicles (hard
  hitters) and aircraft (flak), spread over each weapon's reach plus a
  margin. What's avoided is a kind's counters, not the enemy as a whole:
  the danger beyond that kind's usual share of the enemy's danger. At the
  start of each attack, a squad whose lane has its counters gathered on it
  takes the lane where they aren't, so infantry go round the side the
  enemy's artillery covers; on the march, a squad about to walk into
  counters that outgun it swings out to whichever side is safer, then
  carries on (aircraft go round flak the same way). Squads already
  fighting don't detour. *Keep out of where they're weak* under Armies
  turns it off (URL `avoid=0`). Enemy boats count as a counter of their
  own to anything on land (a shore they cover is ground a land squad can
  be shelled on without closing with what's shelling it): their danger
  counts in full, so squads march inland of shores the boats are working.
- **Shortcuts over water** (`game/commander/shortcuts.ts`, *Bridge
  shortcuts over water* under Armies, URL `span=0` turns it off). Every
  side but Tidewater looks along the shores for water 3 to 18 m wide that
  a timber bridge could span, and weighs each place by how much shorter
  it makes the way from its rally point to the enemy base and to the four
  nearest outposts it doesn't hold (an island no land unit could reach
  counts for a lot), less where enemy units are about. The best place is
  an urgent job for an engineer, even out past the front and even where
  there's a way round already; it can be shot off the job, and the
  bridge shelled down. Up to two shortcuts a side (three bridges in all).
  With *Bridges fall* on (the default), each bridge that came down within 12 m of a
  place (a map bridge, or an engineers' one shot down) divides its worth
  by one more (half after one, a third after two), so the fight moves on
  to other crossings and comes back to one only after they've had a turn.
- **Shore batteries** (`game/commander/engineers.ts`). A land side
  (everyone but Tidewater) remembers, for five minutes, where on its own
  part of the map enemy boats have fired on it from. Once it's quiet there
  (no enemy, boats included, within 26 units), an engineer puts up a shore
  battery on the first dry ground toward home, facing the water: a squat,
  twin-barrelled gun (range 24, 42 a shot) waiting for the next time the
  boats come. It crumbles in 15 minutes like the walls. Up to three a side.
- **Shore guard** (*Shore guard* under Armies, on by default, URL
  `shore=0` turns it off). Facing an enemy whose doctrine builds boats, a
  side's rally points keep their reach of boat-deep water plus 3 away
  where they can (`Lanes.offShore`: back along the way out, or round the
  base), its engineers put shore batteries up beforehand on the water
  nearest the rally point and the base (`exposedShores` in
  `engineers.ts`), and while the army masses the home watch posts a guard
  on the shore nearest the rally point, sized to 60% of the enemy's fleet
  (`guardRally` in `watch.ts`). Only squads whose shortest gun is at most
  4 short of the boats' reach go down to the water for any shore job, the
  watch's interceptions of boats included, and artillery may: shorter guns
  would be shelled from out past where they can shoot back.
- **Not sitting under fire** (`game/commander/bleed.ts`, *Under fire*
  under Armies, on by default, URL `bleed=0` turns it off). While a side masses, its
  Commander counts the health its units at the rally point lose to fire
  they can't answer: an attacker outranging the longest gun there by more
  than 2 (boats, long artillery), or aircraft while its anti-air is under
  30% of the enemy's air strength. Once that's 12% of the health massing
  there (halving every 45 s), it moves every rally point 12 back, away
  from those attackers (`Lanes.shifts`), up to twice; if it's still
  bleeding 25 s after a move, it stops waiting for a full army and attacks
  as soon as it outweighs the enemy base's defence at the least margin
  (`Offensive.update`). The shift is dropped when the attack sets out.
- **High ground** (*High ground* under Armies, on by default, URL
  `crest=0` turns it off). Each rally point moves up to the highest ground within 14 of
  it if that's at least 1 higher, no more than 3 further out toward the
  enemy, with room round it (and, facing boats, still out of their reach):
  `Lanes.crest`. A home guard on a land approach (see the home watch) holds
  the nearest bridge or narrow crossing in that direction, out to the
  side's own approaches, 4 back on the home side, instead of the base's
  edge (`crossingOn` in `watch.ts`).
- **Opportunism** (*Opportunism* under Armies, on by default, URL
  `pounce=0` turns it off). An outpost nearer the side's base than any enemy's, lost to
  an enemy in the last 90 s, goes to the top of its task forces' list
  (`taskForces.ts`). A reserve that slips past to raid a thin base goes in
  on whichever of eight sides of it has the least enemy strength near it,
  not straight at its middle (`flanks.ts`).
- **Not pinned by boats** (`game/offensive.ts`). A base under attack
  only from the water (at least 60% of the enemy strength near it
  afloat) doesn't keep its army home: the side goes on massing and hits
  back at the enemy's base, which is on land.
- *Show plans on the map* (Commanders section of the panel) draws each
  side's goals as arrows (fainter the less ready it is) and each task
  force's arrow to its outpost; the list under it says each side's plan
  in words.
- The **tide** (`game/tide.ts`) swings each side's production up and down,
  surging for one team while the others ebb. Teams are spread evenly round
  the cycle and allies share a phase. Which team surges first is rolled per
  map, and the swing fades in over the first cycle so going first isn't
  decisive. With tide timing, a side attacks while it surges.
- Each attack, a team picks one enemy side to go after (`Sides.target`),
  nearer enemies more often. New units form up in front of their own base,
  toward the enemy they'll attack next.
- **The home watch** (`game/commander/watch.ts`). While the army is out,
  each Commander remembers which way raids have come at its base from
  (land or water, fading over a few minutes), posts a small guard on each
  recently raided approach (on a water approach, units that can hit boats,
  standing on the shore), puts a fast picket further out on the busiest
  approach, and sends interceptions at raiders it can see heading for its
  base, outposts, working engineers or moving crawlers. A raid as big as
  the enemy's army is an attack, and still recalls the whole army
  (`Sides.recalling`).
- **The reserve and the flank** (`game/commander/flanks.ts`). An attack
  holds back a reserve of its quickest squads. Once the push has stalled or
  drawn in most of the enemy, the reserve swings round the side with less
  of the enemy on it; if the enemy emptied its base to meet the push, the
  reserve hits the base instead.
- **Charges** (`game/commander/charges.ts`). A melee squad that sees an
  enemy group just past its reach, and outweighs it, charges as a squad at
  a run rather than arriving one by one. See "More than one weapon, and
  melee" in [conventions.md](../conventions.md).
- **Changing shape** (`game/commander/modes.ts`, Pivot). A unit with
  `UnitDef.modes` never switches by itself: every half second its side's
  Commander checks each one by its mode's `kind`. A siege tank plants for
  an enemy 13 to 26 away with none closer, and packs up for one within 7,
  for none within 30, when the army's middle is over 28 away, or after 16
  seconds planted without a shot (a ridge in the way, or nothing seeing
  for it), after which it won't plant again for 15 seconds more. A
  walker-jet takes off with over 34 to go and no enemy within 20, and
  lands, where a walker can stand, with an enemy on the ground within 15
  or under 10 to go. The APC stands up on legs for an enemy within 20 and
  goes back to wheels with none within 28. The Janus picks its shape by what it's
  fighting within 22: it folds down into a tank (AP cannons) when enemy
  vehicles or supers are nearer than infantry and nothing flies within 16,
  and stands up as a walker (flak up) for aircraft within 16 or infantry
  nearer than armour.
- **Spotting** (`findTarget` and `spotterFor` in `systems/targeting.ts`).
  A weapon that outranges its owner's sight can take a target beyond it
  only while an allied spotter has the target in view (a sensor mast,
  `UnitDef.spots`, or a unit its doctrine lists in `DoctrineDef.spotters`);
  `Armed.spotter` remembers whose eyes it used, and each such shot sends a
  `spotted` event (a line on screen). Overwatch's sniper drones live by it:
  they hold still while they shoot (`UnitDef.hangs`) instead of circling
  like other aircraft, and with nothing in reach they keep up with the
  army (`keepsUp`). Each takes a spotter of its own (`claimSpotter` in
  `systems/ai.ts`: of its team's ground spotters, the one fewest of its
  side's drones have taken, nearest first) and waits 12 behind it, away
  from the objective, so the drones spread along the line; with no
  spotter alive it goes over the army's lead to see for itself. Its
  spotters are support units 2 steps behind a frontline ally each; its
  watch striders are frontline and spot too.
- **Steering by target** (`WeaponDef.steers`, `steeringArm` in
  `game/arsenal.ts`). Usually only the main weapon decides where a unit
  stands. A weapon on a mount of its own with `steers: 'foot'` takes over
  while the main weapon's target is on foot (infantry, or a walker no
  bigger than a duelist): Armsmaster's power suits hold at rifle range
  from vehicles and buildings but walk into infantry to use the halberd,
  and go straight at it rather than round it, like melee units. With
  `steers: 'any'` it always decides: Breacher's troopers walk in to
  demolition-charge range of whatever they fight. A carrier with
  `carries.dropRange` (Breacher's van) drives in that close to its target
  before dropping its squad, instead of the usual 16.
- **Keeping a way across** (`game/commander/crossings.ts`). If craters,
  quakes or the god powers' brush (or fallen map bridges) leave no way across wide enough for the
  biggest land units, engineers of any side fill the gap (or bridge it
  meanwhile), grade ramps through new steep ground, and widen narrow passes
  later in the battle, so a battle can't be walled into a stalemate.
- **Defence** (`defenceSystem` in `game/sides.ts`) counts the enemy units
  at each base once a second. Holding units go to meet a raid on whichever
  side of the base it comes from, or help an ally whose base is under
  attack. If raiders outnumber the defenders, the side calls off its attack
  and the army comes home until clearly enough defenders are back (the
  player's attack order overrides this). In Eternal
  mode a mild rubber band helps a badly outnumbered side; Conquest lets an
  advantage snowball so battles end. The tide's cycle stretches on maps
  longer than medium, so attacks have time to cross the map.
- The **ramps** escalate a battle over time (`escalate` in `game/tide.ts`):
  the tide ramp makes the tide swing harder, starving the defending side,
  and the siege ramp makes hits on buildings do more damage, so a won field
  turns into a won battle. Overall
  production deliberately doesn't grow: more units for both sides favours
  the defender, whose reinforcements roll straight out of the door (measured:
  it made Conquest battles longer). With the default ramps, Conquest runs
  about 5 to 13 minutes on a medium map (now and then 15) and 8 to 14 on a
  large one.
- **Battle stats** (`game/stats.ts`) keep score from events only. Every hit
  records who landed it (`Health.lastHit`), and the death events carry that
  as `killer`, so kills are credited to the unit or building type that
  landed the last blow.
- Attacks follow **lanes** (`game/lanes.ts`): one straight from base to base,
  and one through each outpost or town that lies roughly between the two
  (where nothing does on one side of that line, a lane swings wide on that
  side instead), worked out for each
  pair of bases that actually fight. Units built together form a squad and
  share a lane. Each attack a side favours one of the side lanes, and the
  Flanking setting decides how many squads leave the centre, so fights
  break out all over the map rather than along one front line. A unit
  marches to the first lane waypoint ahead of it and never goes back to one
  it has moved on from that attack (`Ai.lanePassed`, `Lanes.nextIndex`):
  without that, a unit level with a waypoint flipped between it and the
  next as it was nudged, and a big unit, which turns slowly, sat turning on
  the spot between two routes.
- **Outposts** (`game/outposts.ts`) are small forts in no-man's land:
  a post, two towers and a bunker that keeps four guards about (but can't
  send new ones out while enemies are in the ring). Each starts
  held by its own garrison (faction `GARRISON`), which fights every side and
  wears the colours of a faction not in the battle. A side takes one by
  having units inside the ring with no defenders there; more units take it
  faster, and two attacking teams at once stall each other. The towers and
  bunker then switch sides. Each outpost is one of ten kinds
  (`OUTPOST_KINDS`; the setup screen picks which the map deals out), with
  a building of its own and a bonus for its holder (`OutpostBonus`; the
  Outposts bonus setting scales it): a *supply depot* (+10% production), an
  *airstrip* (+2 aircraft cap), a *hilltop gun* (a long-range gun on the
  highest outpost, firing for whoever holds it), a *comms relay* (the
  holder's team grows impatient 40% faster while massing, so its attacks
  set out sooner, and the mast spots for its guns), a *fuel depot* (+10%
  production, and its tanks blow up) and a *ruined factory* (turns out one
  of the holder's factory batches every 75 seconds). Five more are off by
  default, so the usual battles stay as they were: a *shipyard* (dealt to
  the outpost with the most water by it, it launches a missile boat for its
  holder every 80 seconds, two afloat at most, even for a side with no
  navy), a *sensor station* (a wide spotting ring that picks out stealthy
  units for its holder's team), a *repair yard* (mends the holder's team's
  vehicles and walkers that come by it, about 2.5% a second, and units that
  fall back to mend use it) and a *signal fire* (every two minutes a relief
  column of three of the holder's wave picks marches in from the nearest map
  edge). A fifth, the *drawbridge* (dealt only to an outpost within 20 of a
  map bridge, one per bridge), works that bridge for its holder: it swings
  up, hinged at the end by the drawbridge house, when the holder's enemies come near it and nobody's on it, so they can't
  cross there, and comes down again once they've gone; held by its garrison
  it stays down. The clock on a shipyard or signal fire starts again when it changes
  hands, so taking one doesn't pay out at once. Every outpost makes
  the ground round it the holder's territory (see Territory in [../conventions.md](../conventions.md)). A production bonus adds the same to
  every side (+10% of a normal side's rate), so a side boosted for uneven
  teams doesn't get three times as much from it. Attacking squads take any
  outpost on their lane on the way. The Holding setting keeps a share of
  the squads on an outpost's lane there between attacks (unless their own
  base is under attack); it's off by default because thinner bases made
  Conquest battles about a minute shorter. Outposts aren't
  production, so they never keep a side alive in Conquest, and a knocked-out
  side's outposts go back to their garrisons. They're rebuilt in both modes.
- Siege units (Titans, Howitzers, rocket trucks, Land-trains, Siege
  Crawlers, bombers and the other doctrines' super units) prefer shelling buildings.
- In Eternal mode, destroyed buildings leave rubble and are rebuilt once no
  enemies are nearby, and a faction with no production left gets fallback
  waves. In Conquest, ruins stay ruins.
