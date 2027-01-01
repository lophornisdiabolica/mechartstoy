import type { DoctrineId } from '../game/doctrines';
import type { UnitId } from '../game/units';

/*
 * The encyclopedia's words (see encyclopedia.ts): how each doctrine plays,
 * and a line or two on each unit. Which units a doctrine fields, their stats
 * and the doctrine's overview come from the game data, so they stay true on
 * their own; this file is only the prose the data can't give.
 * test/encyclopedia.test.ts fails when a doctrine or a unit it fields has no
 * entry here, so a new doctrine or unit gets one when it's added.
 */

/** How a doctrine plays: what it's good at, what it wants, and what beats it. */
export const PLAYSTYLE: Record<DoctrineId, string> = {
  armour:
    'A straight fight. Thick hulls win trades with almost anything head on, and the Lancer and Titan anchor every push. It has few soldiers to hold towns and woods, and it pays for that against swarms of infantry and anything that hits armour hard from range.',
  raiders:
    'Speed and numbers. Cheap trucks and buggies get everywhere first, swarm what they find and are replaced quickly. They melt against heavy armour and in narrow streets, so they win by hitting early and wide rather than by holding ground.',
  legion:
    'Infantry everywhere. Big squads soak up fire, hold towns and woods, and dig in behind trenches and walls while mortars shell whatever comes at them. Slow to break through a line of tanks, but very hard to shift once it has ground.',
  bastion:
    'Guns that outrange everyone. Howitzers and railguns sit back and shell the enemy as it comes, spotted by the mast, comms arrays and scout copters. It wants a slow battle the enemy has to walk into; fast raiders that reach the guns, or a lost spotter, hurt it most.',
  talon:
    'Walkers that go where tanks can’t. Packs of striders and spiders take hills, cliffs and walls in their stride and come from unexpected angles, with Warhounds as the heavy line. Light hulls mean it trades badly in an open slugging match.',
  skyline:
    'Air power. Most of its strength flies, so walls, rivers and terrain barely matter, and bombers and gunships hit wherever the fight is. Its ground army is thin, and an enemy with plenty of anti-air can ground it.',
  tidewater:
    'Water. Hover tanks and amphibious transports cross rivers and lakes freely, and missile boats and the Dreadnought hit from the water. On wet maps it outflanks everyone; on dry ones it is a modest tank army, digging canals to bring its boats in.',
  firestorm:
    'Close-range fire. Flame splashes, burns on and reaches round cover, so it clears towns and woods like nothing else and melts packed infantry. Everything has to get close first, and its fuel-laden units go up when they die, sometimes taking friends with them.',
  aegis:
    'Shields. Domes soak up direct fire so its tanks arrive at the fight fresh, and lance walkers cut through armour and enemy domes. Lobbed shells and flame fall straight through, so artillery and flamers are what crack it.',
  rime:
    'Slow them, then shatter them. Frost leaves the enemy crawling through its kill zone, where shard guns hit hardest. It is a defensive, grinding style; fire melts its frost, and anything that can wait it out takes the edge off.',
  sabre:
    'Hand-to-hand. Duelists and Reavers close the distance and cut armour apart up close, charging whatever they see. They take losses crossing open ground and struggle when they can’t reach their target, across water or under long-range guns.',
  cipher:
    'Turning the enemy against itself. Hacked vehicles fight their own side for a few seconds, drones hunt infantry, and jammers slow the enemy’s guns. Strongest against vehicle-heavy armies; infantry and super units can’t be hacked.',
  veil:
    'Hiding and confusion. Shades and ghost tanks are hard to see, and its haze makes the enemy’s shots scatter while its own fly true. Spotters (towers, scout copters, comms arrays) take that away, and its light infantry is fragile once found.',
  zenith:
    'Reinforcements from the sky. Squads drop at the front instead of walking from the base, and uplink trucks call orbital beams down on enemy clumps. It keeps a fight fed; kill the beacon runners and its reinforcements stop coming forward.',
  hive:
    'A swarm that eats the battlefield. Mites flood in and climb over everything, and fabricators turn wrecks into more of them, so long bloody fights make it stronger. Kill the fabricators early and it starves.',
  nomad:
    'A base that follows the army. Its crawler camps unfold close behind the front, so reinforcements arrive quickly and the wounded heal near the fight. Caught packing up or on the move, the camps are big, slow targets.',
  antiquity:
    'An ancient army against modern war, as a silly underdog. Lots of cheap units: shielded legionaries walk through rifle fire, ballistae and trebuchets punch from range, chariots and elephants charge. Up against real armour it is outclassed, and it knows it.',
  tin:
    'Clockwork toys, as a silly one. Everything stops now and then to wind its key, and a hard knock tips toys over. It fights in bursts and stalls at awkward moments, which is half the fun to watch.',
  mirage:
    'Decoys. Holograms move and shoot like real prism tanks but do no harm, so the enemy wastes its fire on them while the real tanks do the damage. Splash damage and patient targeting see through the trick.',
  verdant:
    'Growing the battlefield. Vines tangle enemies in place and seed mortars raise little thickets that block shots, so it shapes the ground to suit its tough walkers. At home in forests; fire burns its tangles away.',
  lodestar:
    'Scrap as ammunition. Magnet cranes throw the wrecks lying round them, so the longer a fight goes on, the harder it hits, and scrap walls give it cover. Early, on a clean field, it is short of things to throw.',
  leviathan:
    'One growing monster and its cult. The cultists, zealots and improvised trucks are weak, and mostly buy time for the Leviathan to eat wrecks and grow. Kill it young and the doctrine has little left; let it grow and it becomes a giant.',
  lumen:
    'Light that builds up. Its walkers and trucks fire beams that start thin and grow brighter and deadlier the longer they stay on one target, so it melts what holds still and wastes its heat on what scatters. Its halo trucks shoot down shells and aircraft, so artillery struggles against it; energy domes soak its beams.',
  quartermaster:
    'Firepower on a supply line. Its guns fire fast while the supply trucks keep up and falter when they don\'t, so it is strongest in a steady push close to its dumps. Get round its front and catch the trucks, and its heavy guns run dry.',
  corsair:
    'Taking the enemy\'s vehicles. Harpoons pin a vehicle in place and boarding crews climb aboard what is pinned or badly hurt, so a fight against it hands it tanks. It needs enemies to wear down first, and its crews are flimsy until they get aboard.',
  patchwork:
    'Turning the dead into reinforcements. Its trucks tow every vehicle hulk they can reach back to the junkyard to be welded into scrap tanks, so a long, bloody fight feeds it and a quick one doesn\'t. Kill the trucks on the way home and the hulks go nowhere.',
  myriad:
    'Creatures that get shorter instead of dying. Every segment shoots, and a hit on the head only takes off the tail, so a myriad wears down slowly; cut one through the middle and it splits in two. Long ones lie across rivers as bridges and circle what they fight. Carapaces ram in behind their shields, and Skitter Tanks are the plain guns among them.',
  railhead:
    'Heavy guns that only go where the track goes. Its layers lay the line out from the yard over the battle, so it starts slow and its trains arrive at the front one after another. Break the track with shells and the trains stand stuck while the layers mend it; kill the layers and the line goes no further.',
  tempest:
    'Bolts that leap through a crowd. Every arc jumps on to the enemies bunched round what it hits, and much further over water and wet ground, so it punishes massed infantry and anything crossing a river. Its arcs barely trouble armour: tanks are for its AT troopers and the hose trucks\' light coilguns.',
  salvo:
    'Missiles from far off. Its launcher trucks hang back and send slow missiles over the fight, and every missile is a little aircraft: an enemy with good anti-air shoots most of them down, and one without takes the full weight. Its tanks and infantry have to keep the enemy off the trucks.',
  armsmaster:
    'A few soldiers in powered armour, each worth a squad. They shoot vehicles and aircraft with rifle and rocket from range, and walk straight into enemy infantry to finish it with the halberd. Agrav APCs carry them up and are its only tanks and flak, so wide splash that catches a whole squad is the way to beat it.',
  breacher:
    'Close-range guns. Everything it fields fires a cone of pellets that tears through infantry bunched up near it and still chips at armour, but it has to get close: its shield walkers go first and soak up the fire until their shields break. Hold it off at range, or break the shields early, and its push stalls.',
  pivot:
    'Units that change shape. Siege tanks plant to outrange everything around them and walker-jets fly over the fight to land where they\'re needed, but every switch leaves a unit standing still and holding fire for a moment. Catch them mid-switch, or get in close to a planted gun before it folds up.',
  howl:
    'Sound that moves armies. Its sonic cannons throw vehicles back off their line, off bridges and into rivers, and its subwoofer trucks rattle whole formations so their shots go wide, soldiers worst of all. Its guns are short, so it has to get close: spread out, keep away from water and kill the trucks behind the line.',
  serum:
    'Beasts, and the trucks that dose them. Wolves and tigers rush in to fight in melee while dart trucks behind them mend the worst hurt and send them into a rage. Hold the beasts off with massed guns, or hunt down the dart trucks, and the pack burns out.',
  ironclad:
    'Mass production on the move. Stamped tanks come out in numbers, from the base and from crawler camps behind the front, and when its super is in the field its army grows wherever that is: the Sovereign\'s three decks stamp out tanks, flak or rocket racks to answer what it\'s fighting. Knock the decks out one at a time from one flank, or catch the crawlers on the move, and the flood dries up. Its land cruisers are slow and costly; swarm them close.',
  minefield:
    'Ground you can\'t trust. Its minelayers and sappers sow fields of little mines wherever the front is, and you only learn where a field is when one goes off under a tank or an aircraft flies over it; after that your vehicles go round. Lead with soldiers, who walk over mines, scout ahead with aircraft, or burn the fields off.',
  horologe:
    'One army, one beat. Its guns hold their fire and go off together, a heavy volley rippling down the line, then a pause while they reload. Each volley hits hard, but between them it fires nothing: rush it in the pause, or spread out so one volley can\'t catch everything.',
  bulwark:
    'Works that walk forward. Its engineers set concrete bunkers down a step beyond the last, so every push leaves a line behind it, and the next push starts from there. Bunkers are cheap and fall quickly, so the front surges back and forth rather than holding. Kill its engineers and the line stops growing; break its tanks and the bunkers are left to stand alone.',
  maelstrom:
    'The elements, each under its banner. Fire, frost, vine and storm teams march out together, each with a banner bearer of its element and a weathervane mortar firing that element, and the teams of each element take their own road. Units fight harder round their banner. Kill the banner bearers and each team fights alone, and bring an army that doesn\'t mind one element in particular.',
  overseer:
    'A boss that learns what you fight it with. Drones printed to counter your army swarm ahead of tall archivist walkers, which study every drone that dies near them; whatever weapon kills enough of them, the next drones come out plated against it, in the colour of that plating. Its curators carry its defences, leaning toward whatever answers what it has learned. Switch weapons once it has learned yours, kill the archivists so it learns nothing, or break the racks on its core walker to make it forget.',
  tether:
    'An army on cables. Mast trucks raise pylons past the end of its web, and gun gondolas and cable cars run out along the cables, over rivers and walls, to fight from above and let squads down near the front. They go only where the cables go, and when a pylon falls, everything on its cables falls with it: shoot the pylons near the front, and hunt the mast trucks before the web reaches you.',
  overwatch:
    'Shots from far off, on a spotter\'s word. Its sniper drones hang high and well back and fire at what the spotter teams on the ground can see. Kill the spotters, or keep out of their sight, and the drones have to come in close, where flak can reach them.',
  bastionSpider:
    'Bastion as usual, with its Siege Spider in place of the Fortress Walker: a giant howitzer that spots for itself and climbs over buildings to find a firing spot.',
};

/** A line or two on each unit: what it is and what it's for. */
export const UNIT_TEXT: Partial<Record<UnitId, string>> = {
  mastTruck: 'A truck with a folded lattice mast on its bed. It drives out past the end of its side\'s cable web, stands, and raises its mast into a pylon that hangs cables to the nearest others.',
  gunGondola: 'An armoured car hanging from a cable, with a twin autocannon slung underneath. It runs along the web to wherever the enemy comes near it and fires down from above, over walls and rivers, but it can go only where the cables go, and falls if its pylon does.',
  cableCar: 'A boxy cabin on a cable, carrying a squad of riflemen. It runs them out along the web to just short of the fighting, lets them down on ropes, and goes back to the works for another squad.',
  barrageBalloon: 'A fat balloon moored over a pylon near the front, a light flak gun in its basket. An aircraft that flies into its mooring cable is torn at.',
  winchTank: 'A tank with a harpoon on its hull and a winch drum behind the turret. What the harpoon catches is reeled in toward it, under the gondolas.',
  skyhook: 'Tether\'s super unit: a tall walker with a mast on its back and a hook on a long boom. The nearest pylon hangs a cable to its mast, so gondolas follow it into the fight; its hook catches vehicles and reels them in, and its twin heavy cannon finishes them.',
  // Shared by most doctrines.
  trooper: 'Rifle infantry, the backbone of most squads. Cheap and many; they hold towns and woods and screen the tanks.',
  atTrooper: 'Carries a missile launcher, one to a squad: the squad’s answer to tanks, and its missiles bring down aircraft too.',
  scout: 'A light helicopter that roams ahead of the army, sees what’s coming and picks off stragglers. Bastion’s spot for its guns.',
  tank: 'The standard battle tank: well armoured, with a cannon good against vehicles and buildings.',
  strider: 'A quick two-legged walker with a machine gun that also reaches aircraft. Light armour, comes in pairs or packs.',
  flakTank: 'An anti-aircraft tank whose scattered bursts bring down aircraft and catch a soldier or two on the ground.',
  // Armour
  lancer: 'A heavy tank with a long gun, from the tank depot. Slow, very tough and outranges ordinary tanks.',
  titan: 'Armour’s super unit: a towering walker with missile racks that hit ground and air alike.',
  // Raiders
  mgTruck: 'A fast truck with a machine gun on the back. Shreds infantry and light aircraft, and comes in pairs.',
  rocketTruck: 'Light artillery on wheels: rocket salvoes from well back, good against groups and buildings.',
  buggy: 'A very fast, fragile buggy with a recoilless rifle, the Raiders’ way of hurting armour in numbers.',
  landTrain: 'Raiders’ super unit: a Railhead train they stole and put on truck axles, three cars with no locomotive. The lead car, cut down to a flatbed, has twin machine guns behind sandbags and a ram. Lose the lead car and the whole train goes with it.',
  landTrainRocketCar: 'A Land-train car with a rocket rack cut into its roof. If the cars in front are lost, it drives on alone.',
  landTrainTailCar: 'The Land-train\'s last car: another rocket rack, and tail lamps.',
  // Legion
  mortar: 'A two-man mortar team that lobs shells over cover from behind the line. Can’t hit what’s close.',
  carrier: 'An armoured squad carrier that brings a squad to the fight, drops it off and goes back for another.',
  lightTank: 'A lighter, quicker tank: less armour and a smaller gun than a battle tank, but cheap to field.',
  siegeCrawler: 'Legion’s super unit: a slow armoured crawler of heavy mortars that drops off a fresh squad every so often.',
  // Bastion
  howitzer: 'Long-range artillery that fires further than its crew can see; with a spotter it shells the enemy long before it arrives.',
  railgun: 'A battery that fires flat, very fast armour-piercing slugs over a long range. Deadly against tanks, needs spotting.',
  fortress: 'Bastion’s super unit: a huge slow walker with a heavy cannon that spots for every gun round it.',
  siegeSpider: 'Bastion’s test super unit: a giant eight-legged howitzer that spots for itself and climbs over buildings.',
  // Talon
  spider: 'An eight-legged walker that takes any slope as easily as flat ground and climbs straight over walls and buildings. Shoots at aircraft too.',
  warhound: 'A heavy four-legged walker with a cannon, Talon’s line breaker. Built at the mech forge.',
  juggernaut: 'Talon’s super unit: a giant walker with missile racks that hit ground and air.',
  // Skyline
  flakWalker: 'A walker with a flak gun: Skyline’s anti-air and anti-infantry on the ground.',
  gunship: 'A heavy helicopter that hovers over the fight firing rockets, then flies home to rearm.',
  bomber: 'A plane that makes bombing runs straight over its target, then circles back. Can’t stop or hover.',
  jet: 'A fast strike jet that makes gun runs on ground and air targets alike.',
  drone: 'A small armed drone, let out three at a time by an airship. Quick and fragile, it swarms whatever the airship is fighting.',
  airship: 'Skyline’s super unit: a slow armoured airship that launches drones into the fight.',
  // Tidewater
  amphib: 'An amphibious transport that carries a squad across land or water and drops it off near the enemy.',
  skimmer: 'A hover tank that glides over water as easily as land. Quick, lighter than a battle tank.',
  missileBoat: 'A fast boat with a missile launcher, built at the dock. Fights from the water and reaches aircraft.',
  hoverFortress: 'Tidewater’s super unit from the mech bay: a big armoured hovercraft with missiles, at home on land or water.',
  dreadnought: 'Tidewater’s battleship from the dock: huge, armoured and heavily gunned, but bound to the water.',
  // Firestorm
  flameTrooper: 'Infantry with a flamethrower. Short range, but the flames splash, keep burning and reach round cover.',
  cinderWalker: 'A heavy flame walker that pours fire into towns and packed infantry.',
  scorchBuggy: 'A fast buggy with a flamethrower that rushes in to set things alight. Explodes when it dies.',
  inferno: 'Firestorm’s super unit: a giant walker with a huge flamethrower that turns the ground round it to fire.',
  // Aegis
  lanceWalker: 'A walker with an energy lance whose beam bores through armour and drains enemy domes fast.',
  domeTruck: 'A truck that trails the tanks and throws an energy dome over them, soaking up enemy shots.',
  citadel: 'Aegis’ super unit: a heavy beam walker under a dome of its own.',
  // Rime
  cryoTrooper: 'Infantry with a frost sprayer that freezes the ground and slows whatever stands on it.',
  shardTank: 'A tank firing ice shards that frost what they hit, and do far more damage to anything standing on frost.',
  freezerTruck: 'A truck that lobs frost canisters, laying wide frozen patches that slow the enemy.',
  glacier: 'Rime’s super unit: a walker that freezes the ground round it as it goes.',
  // Sabre
  duelist: 'A quick little blade walker that fights hand to hand, with an arm cannon for what it can’t reach. Two to a vehicle slot.',
  reaver: 'A heavy tank whose turret is a great axe arm. It smashes into tanks up close, with a hull machine gun as backup.',
  colossus: 'Sabre’s super unit: a giant whose hammer fists sweep everything round it, with a rocket rack for aircraft.',
  // Cipher
  droneOperator: 'Infantry who send up a drone when they meet the enemy; the drones hunt infantry.',
  hackVan: 'Locks on to an enemy vehicle and turns it to Cipher’s side for a few seconds, fighting its old friends.',
  jammer: 'A walker that sends out a pulse slowing the reload of every enemy gun nearby.',
  overmind: 'Cipher’s super unit: a walker with a hack array and a rack of drones on its back.',
  // Veil
  shadeTrooper: 'Veil’s only infantry: AT troopers who vanish while they hold fire in woods, by buildings or in haze.',
  ghostTank: 'A tank that fades from sight a few seconds after each shot.',
  smokeTruck: 'Lobs smoke canisters that leave a haze: enemy shots into or out of it scatter wildly.',
  eclipse: 'Veil’s super unit: a walker breathing out haze over the army that walks with it.',
  // Zenith
  uplinkTruck: 'Paints a ring on the ground and calls an orbital beam down on it a few seconds later.',
  beaconRunner: 'A fast scout vehicle that keeps with the army; Zenith’s drop pods land by its beacon.',
  lancePlatform: 'Zenith’s super unit: a slow walker calling heavy orbital strikes on anything its runners can see.',
  // Hive
  mite: 'A knee-high biting bug, bred in packs. Climbs over walls and buildings.',
  fabricator: 'Crawls to the front and chews wrecks and scrap into new mites. Kill these and the hive starves.',
  ravager: 'A heavy armoured beetle that tears into tanks up close, the Hive’s heavy unit.',
  acidSpitter: 'Spits acid at ground and air targets alike, the Hive’s answer to aircraft.',
  gunMite: 'A tiny spider mech with a gun on its back, the swarm’s ranged support, grown from wreckage by the fabricators.',
  hiveMother: 'Hive’s super unit: a towering brood mother that spits acid, eats wrecks as she goes, and has mites crawling off her back.',
  // Nomad
  outrider: 'A fast bike with a pillion gunner firing rockets, Nomad’s raider.',
  ark: 'Nomad’s super unit: a land-ship with heavy cannons that drops off a squad now and then.',
  // Antiquity
  legionary: 'A shield-bearing swordsman. Bullets from the front mostly glance off the locked shields.',
  crossbowman: 'Looses quick crossbow volleys, even at aircraft.',
  ballista: 'A bolt thrower whose bolts go through armour from long range.',
  trebuchet: 'Lobs stones a very long way over walls and armies.',
  chariot: 'A fast chariot with an archer, charging in and out.',
  warElephant: 'A big, tough war elephant that charges into the enemy and tramples it.',
  hwacha: 'A cart firing whole racks of fire arrows at once.',
  warKite: 'A great box kite with an archer slung under it, flown off a long line. Slow and flimsy: Antiquity’s idea of air power.',
  bronzeColossus: 'Antiquity’s super unit: a giant bronze automaton with a great sword.',
  // Tin
  tinSoldier: 'A wind-up soldier with a cork rifle. Stops now and then to wind its key back up.',
  clockworkTank: 'A wind-up tank with a real enough cannon, when it isn’t winding.',
  toyCannon: 'A toy artillery piece that lobs shells a long way.',
  tinRobot: 'A sparking tin robot with a beam that hits ground and air.',
  clockworkGiant: 'Tin’s super unit: a giant toy with a huge key turning in its back.',
  // Mirage
  prismTank: 'Mirage’s real tank, with a strong cannon. Holograms of it soak up the enemy’s fire.',
  projectorTruck: 'Throws up hologram prism tanks out in front in a fight; they draw fire but do no harm.',
  fataMorgana: 'Mirage’s super unit: a tall walker crowned with mirrors, bringing a column of holograms with it.',
  // Verdant
  strangler: 'Lashes vines that leave a patch of tangle where they land, dragging at enemies wading through.',
  graftWalker: 'A heavy grown walker with claw arms and spine launchers.',
  seedMortar: 'Lobs seed pods that burst into small thickets, blocking shots until tanks crush them.',
  worldTree: 'Verdant’s super unit: a towering biotech walker that lashes vines and seeds thickets round itself as it goes.',
  // Lodestar
  coilTank: 'A tank with a coil gun that puts slugs through armour.',
  magnetCrane: 'Flings nearby wrecks in long lobs and now and then drags heaps of them into a scrap wall.',
  lodestone: 'Lodestar’s super unit: a giant walker with a great magnet that hurls whole wrecks.',
  // Leviathan
  cultist: 'A cult member with an old rifle. Cheap, many and weak.',
  zealot: 'Runs at vehicles with a satchel charge.',
  beamWalker: 'A two-legged walker with a focus beam. Weak when it opens up, it burns through a tank it is allowed to hold.',
  haloTruck: 'Follows the army with a laser that brings down aircraft and a ring of lasers that burns lobbed shells out of the air.',
  sunspire: 'Lumen’s super unit: a tall stepped pyramid striding on four short legs with a great lens in its capstone, whose long beam builds up further than any other.',
  gunner: 'Infantry with a belt-fed heavy machine gun: it chatters while supplied and slows when the belts run low.',
  heavyTank: 'A slow tank with a heavy cannon and a magazine to match: it fires a fifth faster while the trucks keep it supplied.',
  supplyTruck: 'A long-haul rig that follows the army handing out ammunition, then drives back to a dump or the base to load up. Unarmed and lightly built: catch the trucks and the guns run dry.',
  quadFlak: 'A tank with a big four-barrelled flak gun that fills the sky with bursts and catches infantry too, eating through its magazine as it goes.',
  rocketHauler: 'A big truck with an eight-tube rocket box: one long salvo empties it, and it has to be loaded again from a supply truck or dump before the next.',
  marshal: 'Quartermaster’s super unit: a heavy tank with a huge six-barrelled rotary cannon that goes through shells fastest of all, and slows to a crawl without its trucks.',
  boarder: 'Light infantry with pistols who climb into pinned or badly hurt vehicles and fight the crew for them, out of reach of the guns outside. A fresh vehicle takes two crews. They ride in on boarding buggies, and jump clear if the buggy or the vehicle is wrecked under them.',
  gunboat: 'Corsair’s one boat: a light gunboat with a bow gun, launched from a dock its engineers put up on a shore near the base.',
  boardingBuggy: 'A fast open buggy that waits behind the harpoon trucks with a crew of three boarders, then runs them in beside a pinned or badly hurt vehicle.',
  harpoonTruck: 'A heavy six-wheeled truck with stabiliser legs that fires a harpoon on a cable into an enemy vehicle and holds it in place while the truck lives, for the boarders to reach.',
  salvageTruck: 'Hooks the hulk of a destroyed vehicle, anyone\'s, and tows it slowly back to the junkyard to be welded into a scrap tank.',
  scrapTank: 'Welded together at a junkyard from a towed-in hulk, out of whatever was to hand: the hulk\'s own hull, wheels, skirt or tracks, a gun on top (often the one it died with), a machine gun, rocket pod or cutting torch on the side, and maybe side plates, smoke pots, salvage jaws or a spotter mast. No two come out alike.',
  carapace: 'A trilobite of a machine: a broad armoured shield of a head that rams into the enemy and crushes what it meets, and a short body of plates narrowing to the tail. Hits on the head are taken by the tail first.',
  carapaceSegment: 'A plate of the Carapace\'s body, with a few short spines to shoot with.',
  carapaceMid: 'A narrower plate of the Carapace\'s body.',
  carapaceTail: 'The Carapace\'s tail plate, with a spine down the back.',
  skitterTank: 'A battle tank\'s turret on a low armoured body carried on six jointed legs. It climbs walls and slopes no tank could, and is Myriad\'s plain workhorse among its long creatures.',
  myriad: 'A centipede war machine six segments long, few but strong: a heavy cannon in the head, a pair of guns on every segment and a mortar on every third. A hit on its head takes off its last segment instead, and one cut through the middle splits in two. In a fight it circles its target so its whole body fires, and it is long enough to lie across a river as a bridge.',
  myriadSegment: 'One segment of a myriad: a machine gun turning on its back.',
  myriadMortar: 'A myriad’s mortar segment: a short tube on its back that lobs shells over the creature’s own line.',
  wormKing: 'Myriad’s super unit: a huge armoured centipede eight segments long, with a maw cannon in its head and a twin cannon turret on every segment that also reaches aircraft. It circles what it fights, so its flanks sweep round.',
  wormSegment: 'One of the Worm King’s armoured segments, with a twin cannon turret on its back that also reaches aircraft.',
  trackLayer: 'A truck that lays Railhead\'s track, one length at a time, out from the rail yard toward the enemy, and mends breaks.',
  warTrain: 'A gun locomotive pulling a gun car, a troop car and a flak car. It runs out to the end of the track and fights from there.',
  artilleryTrain: 'A locomotive pulling two artillery cars that shell from the railhead.',
  gunCar: 'A war train\'s armoured car with twin cannons in a turret.',
  flakCar: 'A war train\'s car of flak autocannons, for aircraft and anything else close.',
  troopCar: 'A war train\'s troop car: it lets off a squad of riflemen every so often while the train stands at the railhead.',
  artilleryCar: 'A railway howitzer on a flat car: long range, slow, and it can\'t shoot what\'s close.',
  railwayGun: 'Railhead\'s super unit: a great gun on the track, pushed by its own locomotive, that stops and fires a very long way.',
  tender: 'The railway gun\'s locomotive, with machine guns on its cab.',
  arcTrooper: 'Infantry with arc rifles: each bolt jumps on to another enemy or two close by, further over wet ground.',
  arcTank: 'A tank with an arc projector: bolts that leap through a crowd, but do little to armour.',
  capacitorSpider: 'A capacitor the size of a truck, walking on six spider legs. It walks into the enemy, charges, and lets the whole charge go at once: a bolt to every enemy round it, further out to those stood in the wet. Little use against armour.',
  hoseTruck: 'A water tanker with a hose that soaks the ground round what it aims at, so the arcs jump further, and a light coilgun for armour.',
  thunderhead: 'Tempest\'s super unit: a heavy storm bomber on four ducted fans. Its spray booms rain on the ground below, and it strikes with lightning that leaps through the wet.',
  launcherTruck: 'A heavy truck with a box of three missile rails it raises into the sky: it fires slow missiles from a long way off, which fly like little aircraft and can be shot down. Scout copters spot for it.',
  payloadWalker: 'A slow walker with a twin cannon up front and one big missile on its back, which it sends at things closer in.',
  salvoMissile: 'A Salvo missile in flight: a one-way aircraft that bursts on its target, or weaker where it falls if it\'s shot down.',
  starfall: 'Salvo\'s super unit: a tracked launcher whose great missile splits into six warheads over the enemy, with a twin autocannon turret on its front deck.',
  payloadMissile: 'The Payload Walker\'s big missile: slow and short-ranged, but it hits hard.',
  siloMissile: 'What the Missile Works\' silo sends up now and then: a long way, slowly, so it can be shot down.',
  mantisTrooper: 'A trooper with a rifle and a pair of mantis blades on the forearms. It goes after enemy infantry, closing in and lunging with the blades snapped open; vehicles get the rifle.',
  shoulderTrooper: 'An AT trooper with a rocket pod implanted in the shoulder. It folds up over the shoulder to fire a burst of three small rockets, then folds away down the back.',
  siegeTank: 'A battle tank that can plant itself: spades dig in, the barrel runs out, and it becomes a siege gun with twice the reach that can\'t move until it folds up again.',
  siegeTankPlanted: 'A siege tank planted as a siege gun: heavier armour, a long lobbing gun that fires at what its scouts can see, and no way to move.',
  walkerJet: 'A walker with an autocannon that folds its legs up and its wings out to fly over the field as a jet, and lands to fight.',
  walkerJetFlying: 'A walker-jet in the air: fast, lightly armoured, with small wing guns, and flak can reach it.',
  pivotApc: 'An APC that rolls fast on wheels with its squad inside, and stands up on short legs near the fight. Its flak gun is Pivot\'s anti-air.',
  pivotApcLegs: 'The APC standing on its legs: slower, steps over low walls and rough ground, and drops its squad where trucks can\'t go.',
  landCruiser: 'A land battleship with a funnel, a bridge and three turrets, each picking its own target. In a fight it pulls up side on so all three bear. Slow and costly: it takes two slots, but outlasts the two tanks it stands for.',
  stampedTank: 'A cheap pressed-steel tank with a short cannon, made in numbers. Weaker than a battle tank.',
  stampedFlak: 'The stamped hull with twin flak guns, for aircraft (and infantry in a pinch).',
  stampedRocket: 'The stamped hull with a rocket rack, which lobs rockets into infantry from a little way back.',
  stampedPlane: 'A stubby propeller fighter pressed out of the same steel. Slow for a plane and soon out of rounds, it loops back to rearm over the Sovereign, or over its base when there\'s no Sovereign, and out again.',
  deckhand: 'A deckhand with a welding torch. Deckhands follow the tanks and weld up their own side\'s hurt machines; they barely fight.',
  sovereign: 'The Ironclad\'s super unit: a land dreadnought with bow guns, two deck turrets and three factory decks that stamp out tanks while it lives, each choosing tanks, flak or rocket racks for the enemy round it (the lights over its doors change colour as the crane swaps the dies). Fire from one side knocks out the deck on that side first.',
  mineLayer: 'A tracked minelayer with a hopper and a rear chute. It tags along behind its army and drops a mine every couple of seconds near the front, never on roads or bridges.',
  sapper: 'A sapper with a carbine and a spade. Near the front it buries a mine where it stands every so often. Sappers come in pairs with two riflemen.',
  atGun: 'A light anti-tank gun behind a shield, pushed along by its crew. It hits vehicles hard from a long way off, and it covers the fields.',
  flailTank: 'A heavy tank with a flail drum on two arms out in front. It drives into the enemy, and the chains thrash whatever it hits.',
  sower: 'Minefield\'s super unit: a great four-legged walker with a hopper of mines on its back. Near the front it sows a field behind it as it walks, and its twin cannons fire from its head.',
  clockTrooper: 'A clockwork soldier with a key in its back. It holds its rifle until the beat, then fires a quick three-round burst with the rest of the army.',
  clockWalker: 'A walker with a clock face for a chest, its hands stepping round on the beat, and a cannon either side. Horologe\'s main fighting vehicle: on the beat both cannons fire together.',
  clockMortar: 'A short four-legged walker with a squat mortar on its back. It lobs a heavy shell every other beat, from behind the line.',
  orrery: 'Horologe\'s super unit: a great walking orrery, planets on rings round an enamel sun ringed with lights. On the beat every planet fires at once, a ring of shells all round it, and every other beat the sun fires its long gun.',
  loudspeakerTruck: 'A truck with a subwoofer cabinet turning on its bed and a light machine gun on the cab. It fights at the long reach of its note: everything the note catches is rattled, shivering, its shots going wide (soldiers worst of all), and squads go to ground and fire slower for a few seconds.',
  sonicCannon: 'A tank with a great horn for a gun. Each pulse hurts and throws vehicles back, small ones further than big ones; off a bridge or a shore, into the water to drown.',
  shatterbird: 'Howl\'s super unit: a delta-winged plane that runs low along the front and drops a line of sonic booms, shoving vehicles out of the way and flattening infantry. Only anti-air can answer it.',
  lanceDrone: 'An Overseer archive drone in its lance shell: a small hovering pod with a short beam that bores through armour. Printed when the enemy fields vehicles, and plated against whatever has been killing drones.',
  needleDrone: 'An Overseer archive drone in its needle shell: a small hovering pod with a quick needle gun for infantry. Printed when the enemy fields soldiers.',
  ringDrone: 'An Overseer archive drone in its ring shell: a ring of guns that only shoots at aircraft. Printed when the enemy flies.',
  archivist: 'A tall, thin Overseer walker with a scanning lamp for a head. It follows the drones, and when one dies near it, it sweeps the wreck with its lamp to learn what killed it. Kill the archivists and the Overseer learns nothing.',
  kiteDrone: 'An Overseer drone pod on four little rotors, the archive\'s aircraft: quick, fragile, and its twin needle guns shoot at the ground and the air alike.',
  domeCurator: 'A low four-legged Overseer walker carrying an energy dome over the army round it, and a projector that throws up hologram drones to draw your fire. Shells and flame fall through the dome; lobbed fire cracks it.',
  screenCurator: 'A low four-legged Overseer walker with point-defence lasers that burn shells and missiles out of the air, and a jamming mast that slows the guns round it. Direct fire is what gets through.',
  glitterCurator: 'A low four-legged Overseer walker that vents a glittering cloud of micro-mirrors round itself: your shots through it go wild, the Archive\'s own don\'t. It projects hologram drones too. Close in, or go round the cloud.',
  archiveCore: 'The Overseer\'s super unit: a filing tower on legs, six glowing memory racks down its sides, each lit in the colour of a lesson. Every sixth of its health shot away breaks a rack, and the drones forget that lesson.',
  wolf: 'A mutant wolf from the kennels, in packs of four. Fast and fragile; it runs down infantry and bites.',
  tiger: 'A mutant tiger, let out of a pen truck one at a time. Tough for a beast, it leaps in and claws vehicles and soldiers alike.',
  penTruck: 'A truck with a cage on the back. It drives up to the fight and lets a tiger out, then grows another.',
  dartTruck: 'A truck that fires stimulant darts into its own side\'s worst hurt beasts and soldiers (never machines): the dart mends them and sends them into a rage. A long cannon for the enemy. It hangs back, and is the thing to hunt.',
  assaultGun: 'Bulwark\'s assault gun from the precast yard: a turretless tank with a heavy gun in a sloped casemate. Tougher and harder hitting than a battle tank, but it has to turn its whole hull to aim.',
  keep: 'Bulwark\'s super unit: a fortress folded up on four tracks. It drives with the army and, once the enemy is near, sets down where it stands and unfolds into a fortress with a heavy cannon and machine-gun nests, never to move again.',
  gorilla: 'Serum\'s super unit: a giant mutant gorilla in a harness, which wades in and smashes everything round it with its fists.',
  fireBanner: 'A light walker with a tall pole and a flame-red flag, which marches out with every fire team and keeps with it. Fire units round the banner reload faster; kill it and the team fights on alone.',
  frostBanner: 'A light walker with a tall pole and an ice-white flag, which marches out with every frost team and keeps with it. Frost units round the banner reload faster; kill it and the team fights on alone.',
  vineBanner: 'A light walker with a tall pole and a leaf-green flag, which marches out with every vine team and keeps with it. Vine units round the banner reload faster; kill it and the team fights on alone.',
  stormBanner: 'A light walker with a tall pole and a lightning-blue flag, which marches out with every storm team and keeps with it. Storm units round the banner reload faster; kill it and the team fights on alone.',
  vaneMortar: 'An agrav mortar with a weathervane on its mast. It marches out with an element team, and its shells take the team\'s element (or, once the team is gone, the nearest banner\'s): fire that leaves the ground burning, frost, vines that tangle, or storm shells that soak the ground and arc. Near no banner, plain shells.',
  stormWalker: 'Maelstrom\'s super unit: a tall walker inside a slow ring of storm cloud, with all four element banners on its back, so every element fights harder round it. It fires lightning that jumps from one enemy to the next.',
  janus: 'Pivot\'s super unit: a great walker with twin cannons, and flak pods held up on an arm at its shoulder. It stands like this while aircraft or infantry are the nearest threat.',
  janusTank: 'The Janus folded down onto the tracks on its feet, the flak arm swung down against its side: no anti-air, but its cannons, steadied on the hull, fire armour-piercing rounds. It takes this shape when enemy vehicles or super units are nearest.',
  starfallMissile: 'The Starfall\'s great missile: tough for a missile, and it splits into six warheads near its target.',
  starfallWarhead: 'One of the Starfall\'s six warheads, each going for an enemy of its own.',
  spotter: 'A soldier with a rangefinder on a tripod and a radio, who marks targets for the sniper drones: whatever a spotter can see, the drones can shoot. Two of them go with two riflemen. Each sniper drone takes a spotter of its own and hangs back behind it.',
  watchStrider: 'A strider with a telescope for a cockpit and a short gun, so it has to walk right up with the line; whatever it sees, the sniper drones can shoot.',
  sniperDrone: 'A drone hanging high over the field with a long rifle, firing from far off at whatever a spotter marks. On its own it sees only what\'s below it, and has to come in close.',
  eye: 'Overwatch\'s super unit: a tall walker with a great optic for a head, which sees far enough to aim its own heavy rifle without a spotter.',
  breacher: 'A soldier with a pump shotgun, deadly up close to anything bunched together, and demolition charges for walls and buildings.',
  breacherVan: 'An armoured van with a roof shotgun that drops a squad of breachers at the fight.',
  shotgunTank: 'A tank with a short, wide scattergun for close work and a long, thin cannon on its roof for what it can\'t reach.',
  shieldWalker: 'A heavy walker behind a riot shield as tall as itself, which soaks up fire from in front until it breaks; mended to full at home, it gets a new one. A shotgun arm and a long cannon.',
  magistrate: 'Breacher\'s super unit: a broad walker with one great shotgun down its arm and a long cannon on its back.',
  powerSuit: 'A soldier in powered armour with an assault rifle, a rocket pod on its back and a halberd, using all three at once: it holds off and shoots at vehicles, aircraft and buildings, and walks into infantry to cut it down.',
  agravApc: 'A hovering armoured carrier: its twin autocannon fights tanks and aircraft alike, and it drops a squad of power suits at the fight.',
  railSkiff: 'A slim hover skiff with a long rail gun. It hangs back behind the suits and picks at the enemy from beyond their reach.',
  dropship: 'A jet-lift transport that drops a squad of power suits into the fight, then flies home for the next. Only a couple fly at once.',
  paragon: 'Armsmaster\'s super unit: a giant power suit with a great halberd, a cannon arm and back rockets, that runs into the enemy line and soaks up the fire.',
  chimera: 'Patchwork’s super unit: a tank turret with twin guns on two legs and a rocket pod on its back, which eats the hulks it walks past to patch itself up.',
  galleon: 'Corsair’s super unit: a warship’s hull walking on two legs under its stern, with a broadside of deck cannons that puts a boarding party over the rail every so often.',
  pilgrimTruck: 'A rusty pilgrim truck with a gun in the bed.',
  harpoonTractor: 'A farm tractor with a whaling harpoon gun on its bonnet: a slow, heavy shot for vehicles.',
  leviathan: 'The doctrine’s whole hope: a creature that hatches small, wades through water and eats wrecks to grow bigger, tougher and harder-hitting.',
};
