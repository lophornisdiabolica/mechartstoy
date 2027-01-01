# Tooling

Every question about this game is answered by running something, and the
tools differ in cost by four orders of magnitude. Pick the cheapest one that
can answer the question, and confirm a decision one level up. Outputs land
in git-ignored folders (`sims-results/`, `bench-results/`, `fps-results/`,
`maps-out/`, `shots-out/`, `sounds-out/`).

## Which tool for which question

| Question | Tool | Rough cost |
| --- | --- | --- |
| Did I break anything? | `npm test` (vitest, 91 files, ~830 tests) | ~30 s |
| Does it typecheck and build? | `npm run build` (or `npm run typecheck`) | a few seconds |
| Does unit A beat unit B? | `npm run sims -- --duel "tank*4 vs trooper*12"` | ~1 s |
| Why did the AI do that in this battle? | `npm run sims -- --trace LINK` | seconds to a minute, by battle length |
| What does this one battle look like over time? | `npm run sims -- --battle 1v1-7` | ~10 s for a 1v1 |
| What does a map/seed look like? | `npm run map -- "seed=abc&biome=desert"` | ~1 s |
| What does it look like on screen? | `npm run shot -- 1v1-7 --at 12m` (needs Playwright) | under a minute |
| Did my change alter any model or scene? | `npm run pairs` (needs Playwright) | minutes |
| Is a doctrine/setting balanced? | `npm run sims` with `--doctrines`, `--latin`, `--maps`, `--sweep`, `--baseline` | tens of minutes to hours (about 300 battles per PC-hour at half the cores) |
| Did a speed-up change any battle? | `npm run bench` and `--compare` (CI runs this on every PR) | minutes |
| Is drawing fast enough? | `npm run fps` (needs Playwright) | minutes |
| Does a long battle leak memory? | `npm run leaks` | 90 battle-minutes headless |
| Does anything flicker? | `npm run flicker` (needs Playwright) | minutes |
| Do the sounds measure right? | `npm run sounds` | ~10 s |
| Do whole campaigns play out sensibly? | `npm run campaign` (quick-resolve) | ~3 s for 200 Strait campaigns |
| Is quick-resolve still accurate? | `npm run calibrate` on real province battles | the battles take hours; the fit is quick |

Playwright isn't a dependency. Cloud sessions have it and Chromium
preinstalled (`require('playwright')` works; don't install another
version); elsewhere, `npm i --no-save playwright && npx playwright install
chromium` when a tool needs it (as CI does). Times in seconds were measured on a desktop on 2026-12-02; the rest are estimates.

Balance passes run on the owner's PC whenever it's free; the cloud is the
fallback, not the default. In a cloud session, keep to probes: duels,
single battles, `--quick` runs and runs of a few dozen battles (a cloud
container has about 4 cores; the PC about 12, and 504 battles took it 49
minutes on 11 workers). Don't shrink a pass to fit the cloud without first
checking the PC ([Is the PC free?](#is-the-pc-free)); if it's busy or
offline, run what fits in the cloud and say in the PR which run is owed.

How big a run a question needs: about 80 battles tells 8% from 25% (±11%);
cap tuning sweeps at 60 to 80 battles per variant with `--battles`.
`--latin` plays every doctrine pairing, 231 battles per variant with 22
doctrines, so use it only when the per-doctrine table is the point. Say
how many battles and how long before starting a run. See
[design/balance-testing.md](design/balance-testing.md) for how balance
experiments are designed and how big a run a question needs.

### Same seeds or fresh seeds

Repeat passes reuse the same seeds unless told otherwise. Which to use
depends on the question:

- **Same seeds while tuning** ("did this change do anything?"). Both
  versions play the same maps and opponents, so less of the difference is
  luck; `--compare` shows which battles flipped. Battles are chaotic, so
  a small tweak still flips some results for no balance reason.
- **Fresh seeds for the confirming pass** ("is this doctrine fair now?").
  Tuning until one seed set looks right can fit that set's luck, so the
  pass that confirms a doctrine in band before its PR merges plays new
  battles: `--offset N` with an offset no earlier pass of that doctrine
  used (0, 10000, 20000... are taken in
  [balance-log.md](balance-log.md); say which in the log entry), or
  `--fresh`. If the doctrine hasn't changed since an earlier pass, `--pool`
  the two for a tighter number.

Keep win rates per map type (`--maps`, `--niche` prints them) rather than
only the overall figure: the overall number depends on how often each
ground comes up, and per-ground results can be reweighted later if the
map mix changes, without replaying, as long as the map styles themselves
are the same.

### Is the PC free?

Check before any balance pass bigger than a probe, and before deciding a
run must stay small:

1. **Is it reachable?** `list_devices` shows whether the PC is online and
   the folder approved. If it isn't, or a Remote Control session can't be
   started within about 2 minutes, it's offline: fall back to the cloud.
2. **Is another thread using it?** `list_threads` with state `working`
   shows active threads; any that are balance or doctrine work may hold a
   run. With folder access to the sims worktree, list `sims-results/`:
   a report whose first line is `Running` and was updated in the last few
   minutes is a live run (its file name is the run's topic, so you can tell
   whose). The PC takes two runs at `--workers 5` each, so one other run
   still leaves room; two mean it's busy.
3. **If it's free, use it,** following the steps below. If it's busy, ask
   the thread holding it when its run ends (`message_thread`) or schedule
   your own check-in for then, and meanwhile probe in the cloud.

### Runs on the PC

On the PC, a Claude thread runs through Remote Control in its own git
worktree at the pushed branch, so the owner's working copy
(`C:\Users\jbt74\Documents\mechartstoy`) is never touched, and uses about
half the cores (`--workers 5`) since two threads may share it. The PC
can't push.

Everything Claude makes on the PC goes in one folder beside the working
copy, `C:\Users\jbt74\Documents\mechartstoy-work`, never loose in
Documents:

- `mechartstoy-work\mechartstoy-sims` is the usual sims worktree; a second
  thread running at the same time adds its own (`mechartstoy-sims2`...)
  here with `git worktree add` from the working copy. Move one only with
  `git worktree move`, never in Explorer, or git loses track of it.
- `mechartstoy-work\scratch` takes patches, logs and other loose files.

Worktrees stay out of the working copy itself, where they'd show up as
stray files and the tests and build would find a second copy of
everything. With the working copy and `mechartstoy-work` both approved
for folder access, a thread can read anything it made without asking.

Never wait on the PC's reply to learn a run's results. Replies get lost,
and a thread waiting for one stalls long after the run has finished. Read
the results from a file instead:

1. **Name the run.** Have the PC start it with `--name <topic>` (say
   `terrain-pass3`), so its report is `sims-results/<topic>.txt` in the
   sims worktree, next to `<topic>.json` and `.csv`. The report is
   everything the run prints, and its first line is the run's state:
   `Running: 140 of 231 battles done, updated <time>`, `Finished at
   <time>` or `Failed at <time>: <error>`. While running it's rewritten
   at most every 10 seconds.
2. **Ask for a short summary back,** a few lines: the report's path, the
   first line, and the one or two numbers the question turns on. Never
   the full tables, and no base64.
3. **Schedule a check-in** for yourself (`send_later`) in the same turn,
   for the expected runtime plus about 15 minutes (about 300 battles per
   PC-hour at `--workers 5`), then end the turn. Don't keep the turn open
   waiting.
4. **When the check-in or the reply comes, read the file yourself.** With
   folder access to `C:\Users\jbt74\Documents\mechartstoy-work` (request
   it once with `device_request_folder_access` if `list_devices` doesn't
   show it approved), stage `sims-results/<topic>.txt` with
   `device_stage_files` and read it. If it says `Finished`, the tables are
   all there. If `Running` and updated recently, schedule another check-in
   for the battles left. If `Failed`, or `Running` but not updated for
   several minutes (the run was killed), start it again, detached (see
   below): battles are saved only when a run ends, so a killed run has
   to be played over.

**Start every run detached from the Remote Control session.** A command
the PC session leaves running in the background (its own background shell
command, or a foreground command it never returns from) belongs to that
session, and dies when the session is torn down. An idle session is paused
and then torn down within the hour (on 12-31 a pause at 17:01 UTC killed
two queues at 17:52), so a long run started that way stops partway with
its report still saying `Running`. Instead, put the run's commands in a
queue script in `scratch\` and launch it from an ordinary shell command
that returns at once:

```powershell
Start-Process powershell.exe -WindowStyle Hidden -ArgumentList '-NoProfile','-ExecutionPolicy','Bypass','-File','C:\Users\jbt74\Documents\mechartstoy-work\scratch\<queue>.ps1'
```

The script `Set-Location`s to the sims worktree and runs each
`node scripts/sims.mjs ... --name <topic>` in turn, piping output with
`*>&1 | Tee-Object -FilePath <log> -Append` if a log is wanted. A process
started this way (or with WMI, `Invoke-CimMethod -ClassName Win32_Process
-MethodName Create -Arguments @{ CommandLine = '...' }`) keeps running after
the session ends; tested on the PC by ending a session with all three kinds
running. To stop one, find it with `Get-CimInstance Win32_Process -Filter
"Name='node.exe'"` (its command line has the run's `--name`) and
`taskkill /T /F /PID <pid>` its queue script.

Any other `npm run sims` command (duels, `--battle`, `--compare`,
`--pool`) also saves its report, as `sims-results/<date-time>.txt` or
`<name>.txt`, so the same steps work for them.

## Balance runs: `npm run sims`

`npm run sims` plays a representative set of battles (1v1 on each map size,
without outposts, with attacks on the tide, 2v2, 1v3, free-for-alls of 3, 4
and 6 sides, and a stretch of Eternal) at full speed with no rendering,
several at once, and prints a table per scenario: battle length (median,
mean, range), wins per team, and per-battle kills, buildings razed,
outposts taken and attacks launched. `--quick` runs about a third as many,
`--only 1v1,2v2` picks scenarios, `--battles N` and `--workers N` override
the counts, and `--list` shows the scenarios. `--set "sgrow=none&scap=2"`
changes settings for every battle (written as in the page URL), so running
the same scenarios with each option of a setting compares them on the same
battles. Every side plays Armour, so plain runs compare settings in mirror
matches. `--doctrines` gives each battle's sides doctrines from an
orthogonal array (every pair of doctrines meets equally often in each
pair of slots, without playing every combination; see `orthogonalArray`)
and adds a table of win rates per doctrine and head to head. The array
needs a prime power number of doctrines (2, 3, 4, 5, 7, 8, 9...). Win
rates come with a 95% margin of error (`56% ±12`): two doctrines inside
each other's margins may well be even. "vs par" scores wins against a fair
share (one over the number of teams), so 1.00x is even in any team setup.

With `--doctrines` (or `--units` on its own) it also prints a unit report
per doctrine: for each unit type, how many were built and lost, kills and
buildings razed, damage done and taken per unit (after armour, overkill not
counted), damage and kills per minute of cap slot spent on it, how much of
its time on the field it spent firing, where its damage went (infantry,
vehicles, air, super units, buildings), and which enemy types it killed
most and died to most (outpost garrisons show as e.g. "outpost tower").
Kills alone overrate weapons that mow down infantry; damage and the per
cap-slot numbers show what a unit is worth for the room it takes up, and a
low firing share points at units that idle. It's saved as `-units.csv`
next to the other results.

`--maps wet,dry,hilly` plays on several map types (`medium`, `wet`, `dry`,
`hilly`, `rugged`, `small`, `large`, `notown`, or your own as
`name:settings`, e.g. `flat:hills=0`) and splits the win rates by map type.
With `--doctrines` the map type is one more column of the orthogonal array,
so every doctrine meets every map type equally often in the same 64
battles; `--every-map` plays every battle on every map type instead, for
tighter numbers per map at that many times the cost. The niche report
(`--niche`) also splits each doctrine's win rate between the shorter and
the longer half of the battles, which shows a doctrine that wins early
and fades, or one that only comes good in long battles. For doctrines that take enemy units over, it lists how many they took per battle (boarded by Corsair, hacked by Cipher) and how many boarders were lost per vehicle boarded. For doctrines with ground ammunition it shows how full their units' magazines were while fighting, and how much of their time they spent dropping back to resupply. For doctrines that lay mines (Minefield) it shows, per battle, mines laid and set off, the damage and kills they did and their share of the side's damage; how often the enemy's vehicle routes went round its known fields, by how far; and where the side's damage comes from, its mines beside each of its units. Measuring detours plans each enemy route twice, so these battles run a little slower, but play the same. For doctrines that set works down at the front (Bulwark's two bunkers and its Keep forts) it shows, for each kind, how many went up a battle, how far out toward the enemy base they stood (0% at home), how many minutes each stood, the share that fell, and kills, damage dealt and damage soaked per one set down.

`--mix` (and `--niche`) prints the **army mix over time**: for each
doctrine, the units it had alive by type in each stretch of the battle
(0-5 minutes, 5-10 and so on), averaged per side and as a share of its
army, pooled over every battle it played while it was still in the war.
It answers questions like "what is Aegis's army made of late on?" without
a one-off script. Every battle records it, so `--pool` prints it for
saved runs too.

`--moments` lists each battle's **big moments**, longest battles first:
super units falling, production buildings lost, sides knocked out, and
the winners' closest call (their lowest share of the armies' strength),
each with a link that opens the battle 20 seconds before it (`&at=`).
`--moments --from sims-results/x.json` lists a saved run's moments
without playing anything (add `--battle 1v1-7` for just that one), so
the interesting battles of a big run are easy to find and watch.

`--compare a.json b.json` compares two saved runs without playing anything:
battle lengths, doctrine win rates (flagging changes bigger than the
noise), how many of the same battles changed winner, and the units whose
damage per cap slot moved most. Run the same command before and after a
change and compare the two.

`--baseline main` does both in one go: it plays the same battles on
another version of the code (a branch, tag or commit) first, in a
temporary copy it removes afterwards, then on this one, and prints the
`--compare` report between them. Both runs are saved. With no change to
the sim in between, every battle comes out the same.

`--trace LINK` replays the battle a link shows (the page's whole address,
or just what follows the `?`) and writes down **what each Commander is up
to**: every 30 seconds (`--every 1m` to change it) its plan (massing, and
how much of the army it needs it has; attacking; regrouping; defending;
all in for the hill), each side's army and where it stands (home, on the
hill, at an enemy base, in the field), and in between the moments a plan
changes, an outpost or the hill changes hands, the hill's clock runs down
or a super unit falls. It stops at the end or at `--minutes` (default
60). For "why did the AI do that?": paste the link of the battle where it
happened. Just before the outcome it adds up, per side, the unit-seconds each kind
of unit spent on each job a tactics sheet can lean (raid, hunt, reserve,
guard, shore, cover, escort, spearhead, skirmish), which shows whether a sheet is being
followed. The code is in `src/sim/trace.ts`.

`--duel "tank*4 vs trooper*12"` skips battles and sets two groups on each
other on open ground, with no bases or reinforcements, over `--rounds`
(default 20) different maps, and prints who won, how fast and with how
much health left. Line-ups mix with `+` (`lancer+trooper*6`), several duels
go in one run separated by `;`, `--gap` sets the starting distance and
`--set` changes settings as usual (e.g. `tank=1.2,1,1,1` for tanks with
1.2× health). Units still use their abilities (a Pen Truck lets its
tiger out, a Mirage projector throws up holograms), but nobody falls back
home to mend (`UnitDef.retreats`): on an empty field that only throws the
fight, so a Shield Walker fights to the end. A Leviathan starts at its
hatching size, as it does in a battle. Duels take seconds and have no tide, AI timing or map
luck in them, so they answer "does this unit beat that one" much more
cheaply than battles. The code is in `src/sim/duel.ts`.

To dig into particular battles: `--seeds 3,7-9` plays just those battle
numbers of each scenario (with the doctrines and map types they get in a
full run), `--latin --involving aegis,rime` plays just the Latin battles
that have one of those doctrines on a side (against every doctrine, with
the same battle numbers as a full run, so it pools and compares with
one), and `--battle 1v1-7` plays one battle on its own and prints its
**timeline** (every side's units, buildings, production, outposts, kills
and attacks every 30 seconds) and where the sim's time went. `--from
sims-results/x.json` takes that battle's doctrines, map type and settings
from a saved run. `--timeline` saves timelines for every battle in the
JSON, and `--profile` prints how long each part of the sim took (per
system, see `World.profile`) and the slowest tick.

Every battle also gets a **score beyond win or loss**: each side's team's
share of all the armies' fighting strength, averaged over the battle, and
for a won battle the **margin**, the winners' share at the end. The
doctrine table shows the share against par as **Strength** (1.00x is even),
over every battle a doctrine played, won, lost or undecided, so a close loss
counts for more than a rout and fewer battles give a clear answer;
`--compare` compares it too.

`--sweep "tforce=0,0.35,0.7"` plays the same battles once per value of a
setting (any setting as written in a battle's link, or a unit's stat
multiplier written `skimmer.hp=0.9,1,1.1`) and prints lengths, wins,
margins and doctrine win rates and strength per value side by side, for
sizing a change before making it.

`--tactics "raiders=fast:buggy:raidP;slow:buggy:raidN"` plays the same
battles once with no tactics sheet and once per named sheet (written as
in the link's `tactics1=`), each given to the first side playing that
doctrine, and reports them like a sweep. With `--latin --involving
raiders` that's the doctrine against everyone; with `--only 1v1 --set
"doc1=raiders&doc2=raiders"` it's the mirror, sheet on side 1 (read the
wins by team).

`--doctrine-pool firestorm,tempest,verdant,rime` is `--doctrines` over
just those doctrines (a prime-power count), leaving out battles where
every side has the same one, so every battle has at least two of them; it
works on any scenario, 1v1, 2v2, 1v3 or free-for-all. With the ground
reactions (`react=` in a link: `0`, `1`, or the letters of the rules to
play, `s` steam, `f` vines as fuel, `w` watered vines, `i` hard ice; see
`game/reactions.ts`) a sweep also prints what each rule did per battle
(boils, steam damage, vine fuel, fire running on, vines grown and crept,
water frozen). Measuring each rule leaves one out at a time:
`--only 1v1,2v2,1v3,ffa3,ffa4 --battles 16 --doctrine-pool
firestorm,tempest,verdant,rime --sweep "react=0,1,fwi,swi,sfi,sfw"`
(about 420 battles).
`--with tempest,verdant` keeps only the planned battles that have every
one of those doctrines on some side (same battle numbers as the full
plan); `vreach=N` in a link sets how far watered vines may creep, for
sizing it with a sweep.

`--latin` (two-sided scenarios, with `--maps`) separates matchups from
maps: every pairing of two different doctrines meets every map type once,
taking turns at which is side 1, and the results are shown per pairing and
map type, with the pairings each doctrine wins on some map type and loses
on another. That's 28 battles per map type (112 on four), against the
doctrine array's 64 or 128 where each pairing lands on one or two map
types.

To watch a battle at a particular point, add `&at=25m` (or `90s`, or
`12:30`) to its link: the battle opens straight away, fast-forwarded to
that point in the worker, and plays on from there.

Every battle is saved to
`sims-results/` (JSON and CSV, and the printed report as .txt) with a link that replays it in the browser:
each battle's seed is named after its scenario and number (`1v1-7`), so the
same battle plays out the same way on any machine. The scenarios live in
`src/sim/simulate.ts`; PRs that change the balance add to them and say which
to run.

## Campaign runs

`npm run campaign` plays whole all-AI campaigns with quick-resolve battles
and prints what a campaign-level balance pass needs: length, who wins (by
starting position and by doctrine), snowball, tempo, and the invariants
checked every turn (one owner per province, no army in two places, no
negative strength, same seed gives the same final hash). `--map strait`
(default), `marches` or `longCoast`; `--campaigns N` (default 200);
`--rotate` rotates doctrines through the seats; `--set` changes campaign
settings; `--resolve real` plays a few campaigns with every battle fought
for real, in workers, to check quick-resolve against the real thing (slow:
tens of battles per campaign). `npm run campaign -- --help` lists the rest.

`npm run calibrate` fits quick-resolve's numbers (`src/campaign/quick.ts`)
to real battles. Play the battles first with the sims, e.g. `npm run sims --
--only campaign,province --battles 100`, then `npm run calibrate -- --from
sims-results/<run>.json`. The committed calibration data and how to refit
from it are in `calibration/README.md`. Refit after any balance change that
changes how province battles go.

`npm run genmap` regenerates the committed campaign maps
(`src/campaign/maps/longCoast.ts` from `longCoastSpec.ts`, and
`marches.ts` from a procedural seed). `--try SEED` prints stats for a
procedural map instead of writing anything.

## Performance

`npm run bench` plays three fixed battles (1v1 medium, 2v2 large, an
8-side free-for-all on a large map) for five minutes each, one at a time,
and prints milliseconds per tick (mean, median, 95th percentile, slowest
and when), the slowest systems, and a **fingerprint**: a hash of where
every entity ended up. A change meant only to make the sim faster must
keep every fingerprint; `--compare a.json b.json` shows the timing changes
and whether the battles still played out the same. CI does this on every
pull request (two minutes per battle, on the PR and on the branch it
targets) and puts the comparison in the **Same battles as main** job's
summary, with a warning when the battles changed, which is expected for a
balance change and a bug in a speed-up. In the browser, **P** shows the
same numbers live, with draw calls, triangles and meshes.

The drawing has its own numbers. **P** also shows where each frame's
time goes on the page, part by part (`units` posing and batching the
models, `wreckage`, `effects`, `sim snapshot` reading the worker's state,
`draw: scene`, `draw: shadows` and `draw: post` handing the frame to
three.js, the HUD and audio), and GPU milliseconds per pass (scene,
shadows, post) where the browser has GPU timers (Chrome and Edge do; see
`src/render/renderProfile.ts`), with draw calls split into the shadow
pass and the rest, triangles, and how many models were drawn of how many
there are (models off screen aren't; see `EntityView.cull`). Frames whose
page work runs past 25 ms go in a **hitch log** with the parts that took
the time (and to the console). The **Cost check** button turns shadows,
the tilt-shift blur, multisampling, half the pixels, and
each layer (terrain, woods and props, wreckage, units, effects) off in
turn for a moment on whatever's on screen, and reports what each saved
in page and GPU time on this machine. Where the browser has no GPU
timers, each frame waits for the GPU during the check (a one-pixel
read-back), and "GPU done" is how long after the frame began the GPU had
finished it. **Copy** puts the readout and the last check on the
clipboard.

What keeps the drawing cheap: the dense forest and the roads are drawn in
map squares, so squares off screen or out of the shadow's reach are
skipped; trees and cacti switch to shapes with fewer sides when zoomed out
(`src/render/plantLod.ts`) and cast their shadows from plainer stand-ins
drawn only into the shadow map (they sit on a layer the screen's camera
doesn't see); a city's streets are merged into a mesh or two per square
instead of one per street; and models with no moving parts that haven't
moved (a city's houses) aren't re-posed each frame.

`npm run fps` does the same headlessly on fixed scenes (the bench battles
at 5, 10 and 25 minutes, the whole map or close on a fight): page time by
part, GPU time by pass, frame time, draw calls; `--compare a.json b.json`
diffs two runs, `--cost` adds the cost check, `--cpu-profile` saves a
profile for Chrome DevTools' Performance tab, and `--paused` measures a
frozen moment. Headless Chromium draws in software, so its page times are
real but its frame times aren't: on a machine with a GPU, `--headed` (or
`--channel chrome`) gives real frame and GPU times.

`npm run leaks` checks that a long battle settles down instead of piling
up memory: it plays an Eternal battle headlessly for 90 minutes and
prints, every 10, the live entities, the JS heap after a garbage
collection, and every collection (Map, Set or array) reachable from the
battle that kept growing after the first 20 minutes by more than the
entities did, such as a cache keyed by something that never repeats. It
exits with an error if anything did. `--minutes`, `--every`, `--warmup`,
`--set` and `--seed` change the battle; collections with a cap in the
code are listed in `BOUNDED` in `src/sim/leaks.ts`. It can't see inside
closures (a system's own local state), so the heap line is the backstop
for those. `--page` checks the page instead: it plays `--battles`
battles back to back in headless Chromium, as ambient mode does, and
prints the GPU geometries, textures and shader programs, scene objects,
DOM nodes and JS heap after each. A 120-minute battle on main held at
27-28 MB with nothing growing, and six battles in a row on the page held
at about 40 geometries, 13 textures and 21 programs.
`test/leaks.test.ts` plays a shorter battle (24 minutes on a small map)
on every test run.

## Looking at maps, models and battles

`npm run map -- WHAT` draws the map a battle would get, top down, as a PNG
in `maps-out/`: WHAT is a battle link or query string, or a sims seed such
as `1v1-7`. `--count N` draws N seeds of it, `--set` changes settings.

`npm run shot -- WHAT` saves screenshots of a battle from the real renderer,
in headless Chromium (it needs Playwright: `npm i --no-save playwright && npx
playwright install chromium`), to `shots-out/`. `--at 12m` fast-forwards
first, `--look x,z,zoom` (or `base2`, `fight` to follow the fighting, `director` or `unit`)
points the camera, `--every 30s --count 6` takes a series, `--clean` hides
the HUD and panel, `--plans` shows the Commanders' plans, and `--size`
sets the picture size. `--extra QUERY` adds page-only options to the link (render options that aren't settings). `npm run shot -- --help` lists the rest.

**Model viewer:** **Model viewer** on the main menu, or the page with `?models`, shows every unit of a
doctrine (or every building) standing on a slope, drawn by the battle's own
entity view. Sliders set the slope, the aim and the guns' elevation; buttons
turn the models round, walk them round a little circle, make the melee units
strike, wreck them (and give another set of wreck poses), and fade the
stealthy ones out. Click a model to look closer. `doctrine=kits` shows a
sample of Patchwork's welded kits (every hull with every part somewhere). `doctrine=variants`
(**Model variants** in the list) shows model variants up for a pick, each
unit's or building's in a row led by its current model: a variant is a model registered
as `<model>~<letter>` in `render/models/units.ts` (or its doctrine's own model file, such as `models/ironclad.ts`; or `bld:<model>~<letter>` in
`render/models/buildings.ts`), deleted once one is picked. To see one in a real battle
or the arena, add `variants=` to the page's link (`?seed=...&variants=gorilla~a,sower~b`): each listed
variant is drawn in place of its base model (`swapModels` in `render/models.ts`; only the drawing changes,
shots still leave from the base model's muzzles). Everything is in the link
(`?models&doctrine=sabre&slope=20&wreck=1`), so `npm run shot -- --models
"doctrine=sabre&slope=20&wreck=1"` takes the same picture again, which makes
checking a changed model a minute's work.

**Arena:** **Duel arena** on the main menu picks the line-ups by hand
(ui/arenaScreen.ts) and opens the arena's link, which can also be written
directly: `?arena=reaver*4,lancer*4` (or `reaver*4 vs lancer*4`; `+` joins unit kinds on a side) puts two
hand-picked groups on open ground in the real page, the duel tool's rounds
(see `--duel`) one after another, with each side's units left, health left
and damage dealt on screen, and the tally of rounds won. `gap=40` sets the
starting distance and the link's other settings (unit multipliers such as
`tank=1.2,1,1,1`, `hills=1.2`) apply as they do to `--duel --set`.

In the browser, **O** opens the **debug overlays**: every side's lanes
and rally points, each unit's planned route, targets and line of fire
(red where a shot is blocked, with a line to the spot the unit is moving
to for a clear one), the strength map the Commanders read, and what the
ground costs each movement class to cross. They stay on across battles
until switched off.

`npm run flicker` plays a battle in headless Chromium, slowed down so
every moment is drawn, and watches how every unit, building and effect
looks: parts shown, how far a unit has faded out, an effect's opacity.
Anything that goes back and forth more than twice in one second of
battle is listed as flicker, worst first, and the command fails. The
default battle is an eight-way free-for-all of the doctrines with the
most going on (Veil, Cipher, Aegis, Rime, Firestorm, Skyline, Sabre,
Tidewater); give it a link or seed to watch another, `--at` and
`--seconds` to pick the stretch. It caught Veil's ghost tanks blinking
between solid and faint four times a second as they hid between shots;
they now stay solid until they've been hidden for 0.6 seconds.

`npm run pairs` takes the same fixed set of pictures (the model viewer
for every doctrine, upright and wrecked, the buildings, and four battle
moments from fixed camera spots) from the branch a change is based on
(`--base`, default `origin/main`) and from the working tree, and saves
each pair side by side in `shots-out/pairs/` with how much of the picture
changed and an `index.html` to look through. CI does this on every pull
request and uploads the pairs as the **screenshot-pairs** artifact.

