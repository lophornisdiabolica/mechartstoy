# Balance log

Headline results of finished balance runs, newest first, so a thread can
compare against a known result instead of replaying a baseline. Only the
numbers that answered the question go here: the full tables stay in
`sims-results/` on the machine that ran them (git-ignored).

**Add an entry** when a run informs a decision or ships with a PR: date,
commit, where it ran, the exact command, how many battles, and a few lines
of results. Keep each entry under about ten lines.

**Prune** an entry once a newer run answers the same question on a later
commit, or when it's older than two months and nothing points to it. A
result only holds for the code it ran on: a balance change since makes it
history, not a baseline.

---

### 2026-12-31 · Kiting for every side, and Skirmish on top (branch `claude/project-thread-k58k3l`) · PC · 5 runs, 1,230 battles
The skirmish entry's commands with `--set "kite=1"` (every side kites), at `4f9dee2`; Legion `--sweep "kite=0,1"` with no sheet. Win rate kiting off → on (no sheet), then Skirmish Prefer with kiting on, and its gain over no sheet (kiting off → on):
- Raiders 53 → **47%**; skirmish 60% (+29/−13); gain +10 → **+13**.
- Tidewater 60 → 64%; skirmish 65%; gain +7 → +1.
- Quartermaster 42 → 47%; skirmish 52%; gain +11 → +5.
- Armour 55 → 54%; skirmish 56%; gain +7 → +2.
- Legion 66 → 62% (+21/−26), undecided 10 → 15.
- Read: with every side kiting, a Skirmish sheet is worth a few points, except for Raiders, whose buggies and trucks are fast enough to gain on almost anything. Kiting itself moves doctrines by up to 6 points; turning it on by default needs a full pass.

### 2026-12-31 · Tactics sheets: skirmish (branch `claude/project-thread-k58k3l`) · PC · 4 runs, 984 battles
`node scripts/sims.mjs --latin --only 1v1 --involving X --maps medium,hilly,wet --workers 5 --tactics "X=skirmish:..."` at `2eeb4be` (123 per variant). Win rate none → skirmish, flips, by map (medium / hilly / wet wins):
- Raiders (`buggy`, `mgTruck` on Prefer): 53 → **63%** (+25/−12); 24/24/17 → 28/27/23.
- Tidewater (`skimmer`): 60 → **67%** (+22/−14); 25/22/27 → 32/18/32 (hilly down).
- Quartermaster (`rocketHauler`): 42 → **53%** (+28/−15); 20/12/20 → 23/21/21.
- Armour (`strider`, `tank`): 55 → **62%** (+26/−18); 27/16/25 → 28/22/26.
- Read: the first sheet that beats no sheet, by 7 to 11 points, and for Armour too, not only the fast long-ranged doctrines. Battles a little shorter.

### 2026-12-31 · Tactics sheets round 4: spearhead waits for the rest (branch `claude/project-thread-k58k3l`) · PC · 3 runs, 615 + 120 battles
Round 3's commands at `b42469e` (the spearhead also waits when more than 12% of the way ahead of the rest's average):
- Armour (none 55%): spear 49% (round 3: 50), slowspear 48% (46). Mirror side 1: spear 14-26, slowspear 19-21 (none 18-21).
- Legion (none 66%): spear 57% (58).
- Read: no change beyond noise. The spearhead costs 6 to 9 points against the field however the gap is set, so the cost isn't the stall or isolation alone.

### 2026-12-31 · Tactics sheets round 3: spearhead closes up on contact (branch `claude/project-thread-k58k3l`) · PC · 3 runs, 615 + 120 battles
Round 2's commands at `ed2303b` (the rest close up once the spearhead fires; gap 8% → 5% of the way), Armour with `slowspear` (`titan:spearheadP~lancer:spearheadP`) and round 2's `spear`, Legion `spear`:
- Armour (none 55%): spear 45 → **50%** (+11/−18), slowspear 46% (+7/−19). Mirror side 1: spear 16-23, slowspear 17-22 (none 18-21).
- Legion (none 66%): spear 62 → 58% (+11/−21), median 21.5 min (none 19.2).
- Read: still 5 to 9 points under no sheet. The next version makes the spearhead itself wait when it's well ahead of the rest.

### 2026-12-31 · Tactics sheets round 2: bigger jobs, spearhead (branch `claude/project-thread-k58k3l`) · PC · 6 runs, 1,353 + 440 battles
The same commands and sheets as the 2026-12-30 entry below, at `a73e3e6` (More and Prefer grow a job's size; a new spearhead job), plus a `spear` sheet: Armour `tank:spearheadP~lancer:spearheadP`, Legion `siegeCrawler:spearheadP~lightTank:spearheadP~carrier:spearheadP`. No-sheet battles are identical to round 1. Against everyone (round 1 → round 2):
- Armour (none 55%): light 54 → **46%**, heavy 42 → 39%, spear **45%** (+9/−22). Mirror side 1: light 21-19, heavy 15-24, spear 17-20-3 (none 18-21).
- Legion (none 66%): turtle 52 → 54%, mobile 62 → 62%, spear 62% (+10/−15). Mirror: mobile **19-11** (+13/−6), turtle and spear 10-21 (none 12-17-11).
- Raiders (none 53%): fast 54 → 54%, slow 48 → 49%. Mirror: fast 17-22, slow 18-22 (none 23-16).
- Read: growing side jobs costs where the leaning units are a big share of the army (Armour light −8). The spearhead as built (the rest stand and wait up to 50 s) costs 4 to 10 points. No sheet beats no sheet against the field.

### 2026-12-30 · Tactics sheets: how much a lean moves a doctrine (branch `claude/project-thread-k58k3l`) · PC · 6 runs, 1,107 + 360 battles
`node scripts/sims.mjs --latin --only 1v1 --involving X --maps medium,hilly,wet --tactics "X=name:sheet;name:sheet" --workers 5` (123 per variant), and the mirror `--only 1v1 --battles 40 --maps medium,hilly,wet --set "doc1=X&doc2=X" --tactics ...` (sheet on side 1), at `4fcc86e`. Win rates against everyone (none → sheet), with flips against the same battle with no sheet:
- Raiders: fast (buggies/MG trucks Prefer raid, hunt, reserve; infantry Never, Prefer guard) 53 → 54% (+22/−21); slow (the reverse) → 48% (+16/−22). Mirror side 1: none 23-16, fast 22-18, slow **15-25** (+4/−12).
- Legion: turtle (nobody raids, hunts or holds back) 66 → **52%** (+8/−25); mobile (carriers, light tanks Prefer side jobs; AT troopers escort) → 62% (+15/−20). Mirror: none 12-17-11, turtle 16-14-10, mobile 14-14-12 (a quarter of Legion mirrors are undecided at 35 min).
- Armour: light (striders Prefer side jobs, Lancers Never, AT troopers Prefer cover) 55 → 54% (+20/−21); heavy (tanks, Lancers Prefer side jobs, striders Never) → **42%** (+12/−29). Mirror: none 18-21, light **24-16** (+8/−2), heavy 14-24.
- Read: sheets that pull the heavy core off the main push or switch side jobs off cost 12 to 14 points; "fast units on side jobs" sheets do about what the Commander already does (hunts and the reserve already take the quickest squads). Mirror samples of 40 are ±15.

### 2026-12-30 · Overseer round 2: curators, Archive Core trim (branch `claude/project-thread-5n4upm`) · PC · 3 × 205 battles
`npm run sims -- --latin --only 1v1 --involving overseer --maps medium,wet,dry,hilly,rugged --niche --workers 5` (pc3 adds `--offset 10000`).
- pc1 `bc2db7c` (Archive Core lance 46): **57% ±7**, strength 1.02x (medium 40, wet 59, dry 50, hilly 61, rugged 76), 21 undecided, median 17.3 min. Core 667 dmg per slot-minute, trade 2.45.
- pc2 `0453f0e` (lance 40), same seeds: **51% ±7**, 0.99x (medium 50, wet 41, dry 44, hilly 51, rugged 69), 21 undecided, median 17.2.
- pc3 `0453f0e`, fresh seeds: **43% ±7**, 0.97x (medium 43, wet 53, dry 29, hilly 42, rugged 56), 25 undecided, median 20.4.
- pc2 + pc3 pooled (same commit): 47% ±5, shipped. Dry is its weakest ground on fresh seeds. Earlier cloud probes (40 battles each): curators leaning on the racks 63% vs not 60%, so the lean stays.

### 2026-12-30 · Bridges fall: spare crossings, sturdier bridges (branch `claude/project-thread-hj6i1d-bridges-fall`) · cloud · 60 + 4 × 24 battles

Cloud, a throwaway probe script (1v1 medium, same seeds `1v1-101..118` and `1v1-201..206`, `terrain=islands` or `river`, doctrines from the `--doctrines` array plus six Armour mirrors), counting where bridges fell, where engineers bridged, and which crossing each 3-minute stretch's deaths were at:

- Main (`eadfcdc`), Archipelago, off/on: decided 13/18 vs **4/18**, first fall at minute 2-7. Long Archipelago bridges (about 40% over 18 m) couldn't be rebuilt, so a fall cut the bases apart for good. River: on, every battle's bridges fell and engineers rebuilt them 3-13 m from the old spot, again and again; length 18 to 29 min.
- Shipped version (spares, 4x bridge health, fall costs, wreck fallback), on: Archipelago bridges per map 2 to 4.6-5.5, falls at minute 10-30, decided **9/18**, median length 38 min (off 30); deaths' busiest crossing changes in about half the 3-minute stretches (off 0.17-0.19), and they spread twice as wide across the lane (11.6 m vs 5.8). River: decided 4/6 (off 6/6), 29 min.
- PC at `e755f05`, `npm run sims -- --only 1v1 --doctrine-pool armour,raiders,legion,bastion,firestorm,sabre,skyline,tidewater --maps "islands:terrain=islands,islandsL:terrain=islands&size=large,river:terrain=river" --battles 120 --sweep "bfall=0,1"` (112 battles per variant, 69 min): off median 20.7 min, mean 27.3, 21 undecided; **on median 19.4, mean 26.8, 21 undecided**. With the setting on, battles no longer run longer or stall more than without it. No doctrine moved more than 11 points (Armour 65 to 76%).
- Wider, PC at `6e3238d`, `--only 2v2,ffa3,ffa4,1v1-large --maps "wet,city,islands:terrain=islands" --battles 12 --sweep "bfall=0,1"` (48 per variant, Armour mirrors): undecided 15 off vs 20 on (city 2/2, wet 4/6, Archipelago 9/12 of 16; Archipelago mean 48.0 vs 52.7 min). Within noise, but leaning toward more stalls in big Archipelago battles, which stall a lot either way. `--only province,campaign-longcoast,campaign-marches --battles 16 --sweep "bfall=0,1"` (48 per variant): no difference (0 undecided both, median 5.0 min, same winners).

### 2026-12-25 · Ironclad first-draft probes (branch `claude/project-thread-a1a9xq`) · cloud · 3 × 36 battles

Cloud, `--latin --only 1v1 --involving ironclad` (medium maps, same seeds each time), a smoke check of the draft, not a balance pass:

- First cut: **100% ±5**, strength 2.00x. Stamped tanks (130 hp, 32 dmg, two a batch) and land cruisers (950 hp, armour 14, trade 3.0) far too much for their slots, vehicle cap 1.5.
- Trimmed (stamped tanks 110 hp / 26 dmg, one a batch; cruisers 800 hp; decks every 30 s; vehicle cap 1.2): **89% ±11**, strength 1.25x.
- Trimmed again (cruisers 650 hp, armour 10, 22 dmg; Sovereign 2000 hp, bow guns 45): **56% ±17**, strength 1.07x, 2 undecided, median battle 21.8 min. Sovereign 954 dmg per slot-minute (trade 3.0); land cruisers trade 2.8.

- Jbt 12-26: cruisers should cost 2 slots, not 3, so the survivors can build up. Cruisers 2 slots, 560 hp, 18 dmg: **46% ±17**, strength 1.05x, median 17.8 min; cruisers trade 2.2.
- Jbt 12-27: cruisers should match other doctrines' strong units per slot (the Lancer), not the battle tank. Duels, 20 rounds each, at equal slots against Lancers (capCost 1): at 560 hp / 18 dmg, 3 cruisers lose 0-20 to 6 Lancers. Raising only hp and damage: 850/28 10%, 1050/21 20%, 1050/24 40%, **1050/25 55%** (2 vs 4: 80%), 1050/32 100%. Shipped 1050 hp, 25 dmg on all three turrets; it beats 6 battle tanks 20-0 and 36 AT troopers. Probe at that: **71% ±15** (24 of 34 decided), strength 1.22x, cruisers 464 dmg per slot-minute, trade 3.1; Sovereign 814, trade 2.9. A check at 880 hp / 22 dmg (10% against Lancers) still gave 68% ±16, so on 34 battles the cruiser alone doesn't explain the jump; the PC pass decides whether to trim the Sovereign or the stamped tanks instead.
- PC, at `6cb1cae`, `--latin --only 1v1 --involving ironclad --maps medium,wet,dry,hilly,rugged --niche --sweep "sovereign.damage=1,0.75"` (180 battles per variant; the sweep scales the bow guns only): full damage **67% ±8**, strength 1.18x (medium 71, wet 63, dry 72, hilly 67, rugged 50 of 10 decided), 48 undecided, median 25.1 min; Sovereign 532 dmg per slot-minute, trade 3.4, 32% of the side's damage. At 0.75 **51% ±9**, strength 1.15x (medium 63, wet 41, dry 67, hilly 42, rugged 20), 51 undecided, median 29.2 min. Cruisers 276-310 dmg per slot-minute, trade 3.0 in both. Shipped bow guns 38 (0.85), aiming at the mid-50s. Rugged stalls: 26 of 36 undecided.
- Fresh seeds at `46df942` (`--offset 10000`, same flags, 179 of 180 battles; the last, 1v1-10897 against Tidewater on wet, was still running after 50 minutes): **61% ±8** (86 of 140 decided; medium 66, wet 43, dry 75, hilly 62, rugged 42 of 12 decided), 39 undecided, median 26.9 min. A little above the band, as meant for a boss. Still owed: why rugged stalls (24 of 36 undecided) and why that one battle runs so long.
- Jbt 12-28 revisions (amphibious Sovereign that aircraft rearm over, stamped fighters from the factory, no escort ring round the Sovereign), cloud probe at `1b263e3` (medium, 40 battles): **68% ±15**, as before on these seeds. Fighters do 177 dmg per slot-minute, trade 0.6: mediocre, as meant. A PC pass over the five grounds is owed once the revisions settle, to see whether amphibious helps the rugged stalls.
- Jbt 12-29 revisions (decks on the shared breakable parts, no scout copters, fighters 140 hp / 8 dmg, air cap 1.25), PC at `e212069`, same flags and seeds as the 46df942 pass (`--offset 10000`, 200 battles): **66% ±7** (118 of 178 decided), strength 1.17x; medium 29/40, wet 24/34, dry 27/40, hilly 20/37, rugged 18/27; 22 undecided (39 before), rugged 13 of 40 (24 of 36 before), median 23.2 min. The amphibious Sovereign does leave home: in the longest rugged stalemate (1v1-13470 against Talon) it is lost and rebuilt again and again till 60:00, both sides trading near home. Sovereign 715 dmg per slot-minute, trade 2.6; cruisers 298, 3.0; fighters 188, 0.5 (still mediocre). An earlier try at `78e662a` crashed after 164 battles: a unit killed by a dying unit's blast after the death pass had negative health, its Commander strength came out NaN (fixed in `offensive.ts`).
- With main's stuck-units fix merged in, PC at `92754d4`, same flags and seeds (200 battles): **69% ±7** (121 of 175 decided), strength 1.18x; medium 27/39, wet 25/34, dry 27/39, hilly 23/36, rugged 19/27; 25 undecided (rugged 13, as before), median 22.1 min. Sovereign 701 dmg per slot-minute, trade 2.6; cruisers 347, 2.9; fighters 184, 0.5. Within noise of the pass before it: the fix neither helps nor hurts Ironclad here.
- Jbt 12-29: bring it into the band (mid 50s, not 60s). Sweep on the same seeds at `73ab579`, `--sweep "sovereign.damage=0.85,0.7"` (400 battles): ×0.85 **64% ±7** (1.15x, Sovereign 668 dmg per slot-minute); ×0.7 **55% ±7** (1.14x, 582). Shipped bow guns 27 (from 38, `d700f3b`). Confirm on fresh seeds (`--offset 20000`, 200 battles): **54% ±7** (97 of 180 decided), strength 1.12x; medium 23/39, wet 23/36, dry 22/39, hilly 18/38, rugged 11/28; 20 undecided (rugged 12), median 19.5 min. Sovereign 589 dmg per slot-minute, trade 2.4; cruisers 345, 2.8; fighters 184, 0.5.

### 2026-12-29 · Tidewater canals dug Dreadnought-wide (branch `claude/project-thread-pk5t84`) · cloud · 156 battles + probes

`npm run sims -- --latin --only 1v1 --involving tidewater --maps medium,rugged --battles 48 --baseline main --workers 4` (78 battles a version, main `040f99a`).
- Tidewater 65% ±11 → 71% ±10 (medium 72 → 74%, rugged 51 → 67% by raw wins); 17 of 78 battles changed winner. Dreadnought damage per second alive +13%, firing 22 → 25% of its time.
- Probe (not a sims option), 12 battles vs Armour/Legion/Raiders, seeds 31000-31011, 25 min: a radius-2 path from the dock door to the canal's end at 2-minute checks 29 of 40 on main, 42 of 43 here. Dreadnought time spent still (moved < 1.5 in 5 s with an order over 12 away) 46 → 40%: most of what's left is the water ending short of a land order, the same for missile boats.
- On main a 1.6 half-width canal on flat ground left a Dreadnought 2.12 of clearance against the 2.1 it needs; where it failed was the undug shallows where the canal meets its pond.
- Tidewater was already above band after PR 202; its tuning waits for the all-doctrines sweep.

### 2026-12-29 · Big units stuck at home: heft, lane memory, roomy camps (branch `claude/project-thread-4vb0ed`) · cloud · ~600 battles

A one-off probe (not a sims option): 1v1 against Armour/Legion/Raiders by turns, 10 battle-minutes, sampling every second each own ground unit of radius ≥ 1.5 with an order more than 12 away and not fighting; "stuck" = moved under 1.5 in the last 5 s. Same seeds for each variant, 8 a doctrine and map.
- Main → this branch, stuck share of big-unit time, medium: Nomad 3.3 → 2.4%, Bulwark 1.7 → 1.0, Bastion 2.3 → 1.6, Tidewater 4.1 → 4.2; rugged: Nomad 8.5 → 10.8 (16 fresh seeds: 1,527 → 1,415 stuck-seconds, no real change), Bulwark 9.2 → 6.4, Bastion 5.1 → 3.1, Tidewater 16.1 → 15.6. Ironclad (#189 with the change applied), two seed sets: 457 + 1,421 → 604 + 651 stuck-seconds.
- "Vibrating" (stuck but moving over 3 in 5 s) fell everywhere: e.g. Nomad rugged 47 → 21, Tidewater rugged 73 → 17, medium 37 → 2 and 38 → 5.
- Unbounded heft (a super takes ~0 of an overlap) helped main doctrines but tripled Ironclad's stuck time: a wedged Sovereign was being jostled loose by crowds. Bounded at ±0.4 off an even split.
- PC win-rate check, `npm run sims -- --latin --only 1v1 --involving nomad,bulwark,bastion,tidewater --maps medium,wet,rugged --niche --workers 5` (450 battles each, main `181cda0` as `stuck-main`, `80f5996` as `stuck-pr`): median 22.5 → 20.0 min, undecided 16 → 14%, 155 battles changed winner. Nomad 55 → 50% ±10, Bulwark 42 → 48, Bastion 58 → 55 (medium 51 → 26, per-map ±14-19), Tidewater 55 → 65 (medium 56 → 74, wet 55 → 68).
- Fresh seeds (`--involving bastion,tidewater --maps medium,wet --offset 60000`, 154 each, `stuck-main-fresh` / `stuck-pr-fresh`): median 16.9 → 14.7 min. Bastion 56 → 54% ±11 (medium 51 → 46: the first pass's 26 was seed luck). Tidewater 59 → 68% ±10 (medium 61 → 68, wet 58 → 68): holds. No one unit: its whole army trades a little better (tanks 150 → 175 damage per slot-minute, firing 20 → 23% of the time; Hover Fortress firing 41 → 46%).
- Most of Tidewater's rugged leftover is Dreadnoughts in water too narrow for them to sail out (path ends where they are); not a collision problem. Canals are now dug Dreadnought-wide (see the 2026-12-29 entry).

### 2026-12-27 · Breacher once its strength counts every pellet (branch `claude/project-thread-5a6hxc-shotgun-dps`) · PC · 950 battles

`npm run sims -- --latin --involving breacher --only 1v1 --maps medium,wet,dry,hilly,rugged --niche --workers 5`, 190 battles a run (PC reports `breacher-*`).
- Same battles (`--offset 10000`): main `a3e1a14` 54% ±7, strength 0.86x; with `weaponDps` counting landed pellets (`3b47639`) 61% ±7, 1.03x (74 battles flipped). With the fix, `--set` damage ×0.9 on all five Breacher units: 46% ±7; ×0.8: 28% ±6.
- Shipped shotgun damage ×0.95 (`3345814`), fresh seeds `--offset 20000`: 56% ±7, strength 1.01x; medium 47, wet 45, dry 55, hilly 68, rugged 67; 5 undecided, median 12.8 min. Hilly and rugged were already high on main (63, 59).

### 2026-12-27 · How far watered vines creep (branch `claude/project-thread-ooq8g6`, `775e49a`) · PC · 330 battles

`npm run sims -- --only 1v1,2v2,1v3,ffa3,ffa4 --battles 32 --doctrine-pool firestorm,tempest,verdant,rime --with tempest,verdant --sweep "vreach=0,2,4,8,99" --workers 5 --name vine-reach1`, 66 battles per variant, same seeds, every battle with both Tempest and Verdant:

- Win rates move nothing past the noise at any reach: Verdant 44 / 51 / 48 / 49 / 50% (±11), Tempest 31 / 28 / 30 / 32 / 27% (±10) for reach 0 / 2 / 4 / 8 / unlimited; lengths 13.0-14.0 min.
- What the reach changes is how much vine there is: vines grown 18,800 / 40,600 / 83,900 / 87,600 / 133,000 a battle, fire running along vines 117 / 207 / 413 / 764 / 1,827 times, boils 203 / 241 / 410 / 644 / 1,388 (vines spreading over wet ground into fire's way).
- Reading: 4 doubles the vines of 2 and gets almost all of 8's, while unlimited is the runaway (half as much vine again, and the most fire).
- Fresh seeds (`--offset 5000 --sweep "vreach=0,3,4" --name vine-reach2`, 198 battles): again nothing past the noise (Verdant 46 / 50 / 47%, Tempest 26 / 28 / 28%, Firestorm 50 / 57 / 63% ±18); vines grown 14,600 / 35,800 / 40,500, fire running on vines 124 / 300 / 411. Jbt picked **3** (`VINE_REACH`): close to 4 in play (vines about two and a half times as thick as with no creeping) but visually smaller.

### 2026-12-27 · Ground reactions, stronger steam and hard ice (branch `claude/project-thread-ooq8g6`, `8e2c519`) · PC · 216 battles

Same command and seeds as the entry below, `--sweep "react=1,fwi,sfw" --name react-impact2` (react=0 is unchanged from it). Steam 12 dps for about 5 s and billowing into the cells beside it; hard ice at 0.3 speed, thawing at half rate:

- Off -> all on: Firestorm 41 -> **55%** (±14), Rime 41 -> 42%, Verdant 39 -> 38%, Tempest 32 -> 30%. Without steam Firestorm is back to 39%: steam is most of the change. Without hard ice Rime 36%.
- Steam now does **2,290 damage** a battle (449 before). Everything else per battle much as before.

### 2026-12-27 · Ground reactions: what each rule does (branch `claude/project-thread-ooq8g6`, `9d8064f`) · PC · 432 battles

`npm run sims -- --only 1v1,2v2,1v3,ffa3,ffa4 --battles 16 --doctrine-pool firestorm,tempest,verdant,rime --sweep "react=0,1,fwi,swi,sfi,sfw" --workers 5 --name react-impact`, 72 battles per variant, same seeds, every battle with 2+ of the four doctrines:

- Off vs all on: Firestorm 41 -> 41%, Rime 41 -> 42%, Verdant 39 -> 45%, Tempest 32 -> 30% (±11-14); lengths 12.1 -> 12.2 min. Nothing past the noise.
- Leaving one out moves nothing past the noise either; the biggest is Verdant 45% -> 36% without vines as fuel, 38% without watered vines.
- Per battle, all on: 656 boils and 11,700 frost melts, but steam does only **449 damage** a battle; vines burn 684 cell-seconds, fire runs on 606 times; watered vines grow 58,700 and creep 17,300 cells; 5,300 water frozen. Rules eat each other's ground: with steam off, vines grow 20% more (less water boiled away).
- Reading: at these numbers the reactions are mostly something to watch, not a balance factor, for these four doctrines.

### 2026-12-27 · Maelstrom with ground reactions, fresh seeds (branch `claude/project-thread-ymicb2`, 2c4388b) · PC · 195 battles

`npm run sims -- --only 1v1 --latin --involving maelstrom --maps medium,wet,dry,hilly,rugged --niche --offset 48595000 --workers 5 --name maelstrom-fresh1`, after main's ground reactions (steam, burning vines, watered thickets, hard ice) and Bulwark joined the roster. **48% ±7** over 184 decided (11 undecided), strength 1.06x, median 17.7 min. Medium 54, wet 26 ±14, dry 45, hilly 67 ±15, rugged 50. In band overall; wet low and hilly high. Damage per slot-minute: Storm Walker 553, cinder walker 332, shard tank 310, vane mortar 117 (fires 49% of the time).

### 2026-12-26 · Maelstrom trim, same-seed PC pass (branch `claude/project-thread-ymicb2`, 9661bdc) · PC · 190 battles

Same command and seeds as the pass below, `--name maelstrom-pc2`. Arc trooper squads of 3 (4), vane shells 11/13 damage (13/15), plain vane shell 22 (26), Storm cannon 50 (60); vehicle cap kept at 0.85 so the element teams stay many. **45% ±7** over 183 decided of 190 (65% before); medium 47, wet 47, dry 45, hilly 42, rugged 43, so even across grounds. Damage per slot-minute: Storm Walker 546, shard tank 324, vane mortar 113. In band at its low edge; a fresh-seed pass is owed before merging.

### 2026-12-26 · Maelstrom, a mortar with every other team, PC pass (branch `claude/project-thread-ymicb2`, 0162a13) · PC · 190 battles

`npm run sims -- --only 1v1 --latin --involving maelstrom --maps medium,wet,dry,hilly,rugged --niche --workers 5 --name maelstrom-pc1`. Every other element team gets a weathervane mortar (the rest are vehicle + bearer). **65% ±7** over 182 decided of 190; medium 74, wet 68, dry 58, hilly 68, rugged 58. Above band on every ground; the trim above followed.

### 2026-12-26 · Maelstrom element teams, cloud probes (branch `claude/project-thread-ymicb2`) · cloud · 5 × 38 battles

`npm run sims -- --only 1v1 --latin --involving maelstrom --workers 4` (medium maps only). Teams (element vehicle + bearer + weathervane mortar a batch, factory every 26 s, mast every 45 s), no flak/freezer/hose, banners on the shared aura: **89% ±11**. Factory 34 s, mast 60 s, vane shells 13-15 damage: **84% ±12**. Mortar range 20 (24) and 110 hp (130), caps infantry 0.9 vehicle 0.85: **78% ±14** (strength 1.19x). The same without the per-element lanes: **71% ±15**, so the lanes add a little, inside the noise. Mortars, arc troopers and the Storm Walker do the most damage. Still well above band: the next trim, then a PC pass, are owed.

### 2026-12-25 · Maelstrom first draft, cloud probes (branch `claude/project-thread-ymicb2`) · cloud · 72 battles

`npm run sims -- --only 1v1 --latin --involving maelstrom --workers 4` (medium maps only), 36 battles each. Probe 1: **83% ±13** with two-vehicle factory squads (shard tank + freezer truck, arc tank + hose truck, 2 stranglers), vehicle cap 1.1 and banners at 1.25x reload. Probe 2, one unit per factory slot, vehicle cap 0.9, banners 1.2x: **61% ±16**, strength 1.18x. Storm Walker does about a quarter of the super's usual share; arc troopers do the most damage (7,659 built over 36 battles), and storm bearers are built very often (2,620), since every arc squad brings one. A draft only: the five-ground PC pass is owed when the doctrine is worked on.
### 2026-12-26 · Bulwark round 2: two bunkers, leapfrogging Keeps (branch `claude/project-thread-yddgyy`) · PC · 570 battles

`npm run sims -- --latin --involving bulwark --only 1v1 --maps medium,wet,dry,hilly,rugged --niche --name bw-pc<N>`, 190 battles each, same seeds:

- pc1 `1a9af69` (MG and gun bunkers, walls and towers back, forts free the super slot, two at most): **31% ±8** (medium 44, wet 14, dry 58, hilly 13, rugged 11), 25% undecided. Per one set down: MG bunker 1.8 kills, 78 damage; gun bunker 2.6, 210; Keep fort 30 kills, 2,800. Bunkers stood 29-32% of the way out, forts 39%; 85% of them fell.
- pc2 `241f589` (Keeps set down only on a push; bunkers 420/460 hp, MG 9, AT gun 55): **24% ±7**. Fewer forts (5.2 a battle against 6.8), and forts carry the side.
- pc3 `18b7f9d` (pc2's bunkers, Keeps set down whenever the enemy is near again, three forts, Keep speed 1.6, vehicle cap 1.15): **48% ±9** (medium 72, wet 21, dry 64, hilly 38, rugged 17), 31% undecided (wet 19, rugged 20 of 38), median 34.7 min. Damage: assault guns 29%, forts 19%, tanks 16%, Keeps 12%. 9.4 forts a battle at 43% out; bunkers 34% out.
- Traced two undecided pc3 battles (wet v Legion, rugged v Aegis): Bulwark's army massed at 10-20% of the way out, behind its works, and walked to fights at 50-60%, out of their cover.
- pc4 `8034eb9` (pc3 plus the army masses 8 behind its furthest fort): **57% ±8** (medium 78, wet 35, dry 76, hilly 46, rugged 26), 19% undecided (wet 15, rugged 19 of 38), median 28.1 min. Forts 7.8 a battle at 44% out, 27 kills each; bunkers 33-35% out, 2-2.5 kills each.
- pc5 `e791a7e` (vehicle cap 1.1, Keeps set down only 15% or more of the way out): **56% ±8** (medium 78, wet 38, dry 76, hilly 43, rugged 25), 18% undecided, median 27.7 min. The cap rarely binds.
- Jbt: on rugged's narrow water lanes Bulwark's works block its own way across. pc7 `9b4336a` (bunkers and forts keep 5 clear of water, cliffs and bridges): **49% ±8**, undecided 18% -> 12%, rugged stalls 18 -> 8 of 38, but wet wins 38% -> 16% (works kept off every shore). pc8 `419e5ae` (only out of gaps, water or cliffs on opposite sides): **54% ±8** (medium 78, wet 36, dry 76, hilly 37, rugged 27), 16% undecided (wet 13, rugged 12 of 38), median 26.6 min. Paired with pc5: wet wins kept, rugged 5 -> 7 wins and 18 -> 12 stalls.
- Fresh seeds (`--fresh`, `bw-fresh1`, same code as pc8): **56% ±8** (medium 68, wet 36, dry 71, hilly 53, rugged 23 ±24), strength 1.00x, 24% undecided, median 27 min. Rugged: 25 of 38 ran the full hour; wet 13. Worst against Aegis 0-4, Tidewater, Zenith, Leviathan 1-4.
- Traced the longest rugged stall (v Minefield): the Keeps (radius 2.4) couldn't fit the thin passes and sat wedged at 10-20% for 20 minutes. `bw-fresh2` `ec29397` (Keep radius 1.8, same fresh seeds, `--offset 48595000`): **62% ±8** (medium 73, wet 60, dry 68, hilly 62, rugged 33), 18% undecided (rugged 17, wet 13 of 38), median 24.6 min. Rugged 3 -> 7 wins, 25 -> 17 stalls.
- A rugged battle that stalled in both (v Armour), replayed: nothing wedged; both armies keep moving and trade evenly across a long map.
- `bw-fresh3` `1c8661f` (assault gun 56 damage, fort 2,100 hp, same seeds): **54% ±8** (medium 82, wet 42, dry 56, hilly 50, rugged 21), 21% undecided (rugged 19), median 24.4 min.
- Open: rugged under 30 and half undecided; medium over 70 (±15).

### 2026-12-24 · Minefield mines that kill, Horologe all guns on the beat · cloud · 4 × 37 battles

Medium 1v1 latin, `--niche`, same seeds as the probes before:

- Horologe, every gun on the beat with damage per second kept (`f4a6b5d`): **28% ±15** (was 43% on these seeds). Holding for the beat costs real damage. With guns put on the beat doing a fifth more (`BEAT_BONUS` 1.2, `49809ef`): **44% ±16**, strength 0.99x.
- Minefield, tracks throw mines 9 m out toward the enemy, sappers 3 m, mines 160, flail weight 1.8 (`8f91cda`): **19% ±13**; mines 7% of its damage, 15.6 kills a battle.
- Then fields broken up smaller (`FIELD_GAP` 3.5), cap area/140, mines 200, flail weight 2.2 (`52067d1`): **41% ±16**, 0 undecided. Per battle 142 laid, 64 set off, 8,300 damage, 31 kills: **11% of its damage, 22% of its damage to vehicles and supers**. Enemy routes knowing of a field went round it 12% of the time, 10 m longer each. Damage from: flail tanks 30%, Sower 29%, mines 11%, AT troopers 10%.
- A PC five-ground pass is owed for both.

### 2026-12-26 · Fresh-seed checks before merge (branch `-bcaoj4-minefield`, both doctrines) · PC · 370 battles

At `2e087ea` (final models, melee units stand and strike once facing their target in reach, flail reach 1.7), `--latin --involving <doctrine> --only 1v1 --maps medium,wet,dry,hilly,rugged --niche --fresh`, seeds none of the earlier passes used, 185 each:

- Horologe (`c4-horologe-fresh1`): **55% ±7** (medium 57, wet 39, dry 58, hilly 61, rugged 58), 8% undecided, median 17.4 min. The Orrery's damage: planet guns 68%, sun gun 32%. In band, at its top edge.
- Minefield (`c4-minefield-fresh1`): **47% ±8** (medium 35, wet 37, dry 52, hilly 54, rugged 59), 20% undecided (rugged 20 and wet 10 of 37 each), median 28.3 min. Damage: flail tanks 33%, Sower 29%, AT guns 10%, mines 8%, AT troopers 7%. In band; it still has the longest battles and the most stalemates, mostly on rugged maps.

### 2026-12-25 · Lighter flail tank, Horologe re-check, Minefield stalls (branches `-bcaoj4-horologe`, `-bcaoj4-minefield`) · PC + cloud · 1,290 + 12 battles

PC, `--latin --involving <doctrine> --only 1v1 --maps medium,wet,dry,hilly,rugged --niche`, same seeds as the first passes (180 Horologe, 185 Minefield each):

- Horologe `53f809f` (every gun, melee blow and launch on the beat): **47% ±8** (medium 39, wet 48, dry 49, hilly 67, rugged 30), 8% undecided, median 18.5 min. In band.
- Minefield, after Jbt asked for a less beefy flail tank and no more mine damage:
  - pc4 `a30d730` flail 380 hp, armour 8: **19% ±6**, 19% undecided, median 27 min. Damage: Sower 36%, flail 23%, mines 11%.
  - pc5 `7ee9fdd` same, flail speed 3.2: **16% ±6**. Speed doesn't help.
  - pc6 `1081c68` flail 440 hp, armour 9: **32% ±7**. Win rate follows flail health almost linearly.
  - pc7 `c922e23` pc6 plus AT guns 110 hp, 52 damage, in pairs from the barracks: **48% ±8** (56, wet 16, 50, 62, 40), 23% undecided, median 29 min.
  - pc8 pc7 plus Mine Works every 32 s: **56% ±8** (60, 29, 69, 61, 45), 19% undecided.
  - pc9 `050e814` pc7 plus mines kept 5 m from water, cliffs and bridge ends: **48% ±8** (53, wet 32, 58, 53, rugged 24), 23% undecided (wet 15, rugged 20 of 37 each), median 26 min. Mines 8% of damage, 31 kills a battle.
  - pc10 pc9 plus Mine Works every 32 s: **58% ±8** (58, 33, 77, 64, 35), 23% undecided.
- Stalls: nearly all undecided battles are on wet and rugged maps (Horologe 5 and 9 of its 15 there too), against many opponents. Traced, they are even attrition at a choke (two bridges, shielded base), both armies at home and attacks bouncing. Four stalled wet battles with mines switched off (cloud) all finished, but Minefield lost three of them quickly, so that test showed mines hold the front, not that they jam it: the clear lanes (pc9) lifted wet from 16% to 32% but left the stall rate where it was.
- Open: rugged 24% is under the 30% floor; a quarter of battles hit the hour. Fresh seeds still owed.
- Then flail tanks go for buildings first (`siege`), so their attacks smash into the base instead of trading at the choke: pc11 `686cd46` **35% ±8** (39, 26, 35, 31, 43), 17% undecided; flail tanks' damage 80% to buildings, now 31% of the doctrine's.
- pc12 pc11 plus Mine Works every 32 s (shipped): **44% ±8** (medium 51, wet 35, dry 43, hilly 41, rugged 44), every ground inside 30-70, 17% undecided (wet 14, rugged 12), median 25.6 min. Damage: flail tanks 32%, Sower 29%, AT guns 10%, mines 8%. Just under the 45% edge; the fresh-seed check decides.

### 2026-12-24 · What Minefield's mines do (branch `-bcaoj4-minefield`) · cloud · 37 battles

At `b5228a4` plus the new mine report, `--latin --involving minefield --only 1v1 --maps medium --niche --name c4-mines-try`, 37 battles: Minefield 47% ±16. Per battle it laid 66 mines and 28 went off, doing 2,040 damage and 7 kills: **3% of its damage to enemy units, 7% of its damage to vehicles and supers**. Only 9% of the enemy's vehicle routes planned knowing of a field went round it, 8 m longer each. Where its damage came from: flail tanks 39%, the Sower 29%, AT troopers 10%, troopers 6%, AT guns 4%, flak 4%, **mines 4%**, mine-laying tracks 3%. Jbt's read from playtesting (mines don't do much; the flail tank carries it) holds.

### 2026-12-22 · Minefield first PC passes (branch `-bcaoj4-minefield`) · PC + cloud · 555 + 74 battles

Cloud probes (`--latin --involving minefield --only 1v1 --maps medium --niche`, 37 each): 6% at `0e02306` (more mine-laying tracks built than flail tanks, sappers useless), then 43% ±16 at `75bbfbf` (tracks weight 0.5, Mine Works builds tracks + flails every 40 s, sapper teams 1 sapper + 3 riflemen, mines 100 damage).

PC, `--latin --involving minefield --only 1v1 --maps medium,wet,dry,hilly,rugged --niche --name c4-minefield-pc<N>`, 185 battles each, same seeds:

- pc1 `75bbfbf` (cap area/140, flail 480 hp): **43% ±8** (medium 43, wet 36, dry 49, hilly 47, rugged 35), 19% undecided: fields everywhere stalled the front.
- pc2 `16fbbae` (cap area/280, flail 540 hp): **58% ±8** (57, 59, 59, 71, 38), 12% undecided.
- pc3 `b5228a4` (flail 500 hp, shipped): **46% ±8** (47, 41, 51, 54, rugged 26 ±18), strength 1.04x, 14% undecided. Overall in band; rugged low; the Sower trades 2.5, flail tanks 0.62, sappers and mine-laying tracks do little damage themselves.
- Fresh-seed confirmation, and another look at rugged and the stall rate, after review revisions (Jbt).

### 2026-12-22 · Horologe first PC pass (branch `-bcaoj4-horologe`) · PC + cloud · 180 + 72 battles

Cloud probes (`--latin --involving horologe --only 1v1 --maps medium --niche`, 36 each): 22% at `b19e254`, then 43% ±16 at `196ea86` after vehicle cap 1.3, Clock Tower every 26 s, walker 250 hp.

PC, at `b492d13` (same tuning plus the volleys-together setting, off), `--latin --involving horologe --only 1v1 --maps medium,wet,dry,hilly,rugged --niche --name c4-horologe-pc1`, 180 battles, same seeds as other first passes:

- **Horologe 52% ±8** (medium 43, wet 43, dry 64, hilly 59, rugged 50), strength 1.03x, 8% undecided. In band.
- Grand Orrery trade 4.5 (644 dmg/slot-min); clockwork walkers trade 1.09, mortar walkers 1.83; clockwork troopers trade 0.37, firing only 6% of the time.
- Fresh-seed confirmation is owed before merge, after the review revisions (Jbt).

### 2026-12-22 · Howl and Serum final PC passes, then a Serum trim and fresh-seed checks (branches `-4nmxd2-howl`, `-4nmxd2-serum`) · PC + cloud · 875 + 70 battles

PC, at serum `9404acf` (main and the melee squaring fix in), `--latin --involving <doctrine> --only 1v1 --maps medium,wet,dry,hilly,rugged --niche`, 175 battles each:

- **Howl 48% ±8** (medium 44, wet 60, dry 34, hilly 38, rugged 65), strength 0.97x, 11 undecided. In band, no change. Shatterbird 33% of the side's damage (trade 4.1); subwoofer trucks trade 0.38, half their damage from the cab MG.
- **Serum 65% ±7** (medium 77, wet 48, dry 71, hilly 66, rugged 60), strength 1.11x, 9 undecided. Up from 50% before the melee fix, which ended the gorilla's freezes: it now does 31% of the side's damage (1049 per slot-minute). It wins fast or not at all (84% in battles under 11.6 min, 46% in longer ones).

Shipped on Serum: Giant Gorilla 1250 hp (1400) and 68 per blow (80); pen truck factory weight 1.5 (1.7). Cloud, its two strongest grounds (`--maps medium,dry`, 70 battles): **59% ±12** (medium 51, dry 66) against 74% there on the PC. PC confirm at `155421d` (175 battles, same seeds): **Serum 48% ±8** (medium 51, wet 32, dry 62, hilly 51, rugged 40), strength 1.03x.

Final checks on fresh seeds (`--offset 10000`, 175 battles each, `155421d`):

- **Serum 49% ±7** (medium 43, wet 41, dry 57, hilly 54, rugged 50), strength 1.05x. Gorilla 28% of the damage. Still wins short battles (66% under 11.4 min) and loses long ones (32%).
- **Howl 52% ±8** (medium 49, wet 59, dry 40, hilly 46, rugged 68), strength 1.01x. Even across battle lengths.

Both agree with their same-seed passes, so the pooled figures (about 340 battles each) are Serum 48-49% and Howl 50%.

### 2026-12-20 · Serum: more beasts, fewer pen trucks (branch `-4nmxd2-serum`) · cloud · 105 battles

Pen truck weight 1.7 (2.4), a tiger every 19 s (26), kennels every 17 s (22). Cloud `--latin --involving serum --only 1v1 --maps medium,wet,hilly --niche`: **55% ±10** (medium 63, wet 41, hilly 60), strength 1.06x; per battle 217 wolves (185), 25 pen trucks (33). A PC 5-ground pass should confirm.

### 2026-12-19 · Howl subwoofer trucks, rattled crews (branch `-4nmxd2-howl`) · cloud · 102 + 100 battles

Question: do subwoofer trucks keep Howl in band? Cloud `--latin --involving howl --only 1v1 --maps medium,hilly,dry --niche`, factory tank 2.1 / sonic cannon 1.5 / truck 1.7 (last PC pass: 59 / 42 / 36 on these grounds).
- Resonance primer (primed shove 1.8x, +60% damage, plain shove 0.6x): **44% ±10** (58 / 47 / 29). Jbt didn't like it; dropped.
- Shipped: rattled crews (note rattles every ground unit 6 s, shots scatter 2x, soldiers 3x), trucks frontline at their note's range: **46% ±10** (medium 38, hilly 50, dry 50), strength 0.97x. Trucks fire 23% of the time (6% as loudspeakers). A PC 5-ground pass should confirm.

### 2026-12-18 · Serum first tuning and PC pass (branch `-4nmxd2-serum`) · PC + cloud · 175 + 70 battles

Question: does Serum hold the band on every ground? Cloud medium 35 battles: 31% ±16; wolves 70 hp / speed 3.8, tigers 180 hp, vehicle cap 1 -> 54% ±17. PC `--latin --involving serum --only 1v1 --maps medium,wet,dry,hilly,rugged --niche` (c3-serum1, cd7782b, before Howl's tuning; 175 battles, 10 undecided): **50% ±8** (medium 54, wet 29, dry 57, hilly 68, rugged 40), strength 1.03x. Damage per slot-minute: gorilla 899 (trade 1.43), tiger 247 (0.54), wolf 25 (0.20, fires 6%), dart truck trade 0.72 (fires 24%). Wet at the band's edge, like Pivot's; shipped.

### 2026-12-18 · Howl PC passes (branch `-4nmxd2-howl`) · PC + cloud · 510 + 135 battles

Question: does Howl hold the band on every ground? PC: `--latin --involving howl --only 1v1 --maps medium,wet,dry,hilly,rugged --niche` (170 battles each, 14 undecided).
- c3-howl1 (cd5c43d): **37% ±8** (medium 41, wet 57, dry 32, hilly 24, rugged 31), strength 0.91x. Shatterbird trade 4.6 (29% firing); sonic cannon 1.13; loudspeaker trucks fire 2% of the time (trailed 4 behind, range 12).
- Loudspeakers range 16, damage 6, trail 2; factory sonic cannon weight 1.8 (1.2), loudspeaker 0.9 (1.3); vehicle cap 1.25; sonic cannon 270 hp / 55 damage. Cloud hilly+dry 67 battles: 37% -> **57%**. PC c3-howl2 (985a16c): **58% ±8** (medium 56, wet 69, dry 56, hilly 47, rugged 63).
- Trimmed halfway: sonic cannon 250 hp / 52 damage, vehicle cap 1.2. PC c3-howl3 (75340d2): **50% ±8** (medium 59, wet 61, dry 36, hilly 42, rugged 54), strength 1.00x. Damage per slot-minute: Shatterbird 696 (trade 4.1), sonic cannon 190 (1.16), loudspeaker 12 (fires 6%). Shipped.

### 2026-12-20 · Land-train redesign PC passes (branch `claude/project-thread-o4lfz4`) · PC · ~1,700 battles

Question: what makes the three-car Land-train so much stronger than the old one, and which version fits? `npm run sims -- --latin --involving raiders --only 1v1 --maps medium,dry,hilly --niche`, 99 battles per seed set, seeds 0 and offset 10000.
- Main (69b5194): Raiders **55% ±7** over both sets. Redesign with the next car taking over (5dcf259): **77% ±6**.
- No change below moved it out of noise: rocket cars 440 -> 280 hp, racks 30 -> 24 dmg and range 20 -> 17, lead 420 -> 340 hp, a train holding the whole super slot to its last car, main's build clock, rocket cars without `siege` (kept: they kill far more units), no side-on turn + speed 2.4 (70% ±6).
- Cars dying with the lead: 66% ±7, the biggest single part. Raiders vehicle cap 1.5 dropped unrun (Jbt: weaken the train, not the trucks).
- With the lead taking the cars with it plus no side-on turn and speed 2.4: **60% ±7**. Shipped (49be217): same but side-on turn kept, **59% ±7** (medium 59, dry 67, hilly 51); per-car firing time unchanged by the turn (31-37%).

### 2026-12-18 · Land-train redesign duels (branch `claude/project-thread-o4lfz4`) · cloud · 60-round duels

Question: is the three-car Land-train (no locomotive, next car takes the wheel) about as strong as the old one? `npm run sims -- --duel "landTrain*1 vs X" --rounds 60`.
- Old one-piece train (20 rounds): vs tank*4 **90%**, vs trooper*16 100%, vs titan 100%.
- New, with the cars circling what they fight (as Myriad does): vs tank*4 38%, lancer*3 12%, trooper*16 83%. Without circling: 60%, 17%, 95%. Circling dropped.
- Shipped (rocket racks 30 dmg / 3.8 s, rocket cars 380 hp armour 14): vs tank*4 **82% ±10**, lancer*3 47% ±13. Owed: a PC `--latin --involving raiders` pass, and quick-resolve refit with the wave-4 one.
- 12-20 round 3 (broadside, lobbed racks range 20 minRange 4, 30 dmg / 6.2 s, cars 440 hp, spacing 3.6, couplings bend 0.9): vs tank*4 **92% ±7**, lancer*3 **25% ±11**, trooper*16 100%. With flat-fire racks the broadside train blocked its own shots (15% vs tanks); lobbed at 30 dmg / 3.8 s it won 100% / 85%. Lancers swing hard with the rack's pace (8% to 63%).
- 12-20 round 2 (bigger cars spaced 3.45, couplings bend at most 0.6 rad, what's left keeps the super slot; racks range 20, rocket cars 440 hp): vs tank*4 **82% ±10**, lancer*3 **20% ±10**. Spacing 2.75 with the rest the same gave lancers 28-33%; most of the drop from 47% looks like noise plus the rear car standing further back.

### 2026-12-16 · Overwatch PC pass, then review changes (branch `-dc541r-overwatch`) · PC + cloud · 352 battles

Question: does Overwatch hold the band on every ground, and does its spotting matter? PC: `--latin --involving overwatch --only 1v1 --maps medium,wet,dry,hilly,rugged --niche` (160 battles, c2-overwatch): **46% ±8** (medium 42, wet 70, dry 29, hilly 42, rugged 48), 10 undecided; damage: Eye 44%, tanks 24%, drones 22%, spotters 0.2%; 45% of drone shots spotted.
- Jbt's review: each drone now takes a spotter of its own (fewest drones first) and hangs 12 behind it; spotters trail 2 (was 5), hp 30; new watch strider (short gun, spots 17) in the factory. Cloud, medium, 32 battles: **56% ±17**, strength 1.13x, 72% of drone shots spotted.
- PC pass of that version (c2b-overwatch, 160 battles): **51% ±8** (medium 56, wet 33, dry 39, hilly 61, rugged 65), 13 undecided, strength 1.00x, 73% of drone shots spotted. Damage: Eye 42%, drones 30%, tanks 15%, watch striders 3%. In band; shipped.
- Jbt: more drones in the sky, less ground. Drone loft every 16 s (was 24), air cap 3.5 (2.5), vehicle cap 0.7 (0.8), tank weight 1.6 (2.4). Cloud medium 32: 61% ±17; damage drones ~42%, Eye ~38%, tanks ~11%.
- PC 5-ground passes of the drone-heavy version (160 battles each): Eye heavy rifle 95 / drone 30 (c2d, d5f5829) **69% ±7**; 70 / 26 (c2e) **40% ±8**; shipped 78 / 28 (c2f, 9010225) **54% ±8** (medium 58, wet 46, dry 59, hilly 61, rugged 41), 11 undecided, strength 1.06x, 75% of drone shots spotted. Damage: Eye 38%, drones 38%, tanks 11%. Swept 5-0 by Hive and Leviathan.

### 2026-12-16 · Overwatch first tuning (branch `-dc541r-overwatch`) · cloud · 64 battles

Question: is the new doctrine fair enough to watch? `npm run sims -- --latin --involving overwatch --only 1v1 --workers 4 --niche`, seeds 0, medium, 32 battles each.
- First cut (spotters frontline, idle drones over the army's front): 36% ±18, strength 0.94x, 4 undecided. Drones mostly shot down by AT troopers' rockets, spotters trade 0.10; the Eye does most of the damage.
- Spotters support units a few steps behind the front; idle drones wait 12 behind it while a spotter is near: 42% ±17, strength 0.96x, 1 undecided, 49% of drone shots on a spotter's word. Shipped for review.
- Owed: a PC `--latin --involving overwatch --maps medium,wet,dry,hilly,rugged --niche` pass. Quick-resolve refit waits for the end of wave 4 (Jbt).

### 2026-12-16 · Pivot PC passes and idle siege tanks (branch `-dc541r-pivot`) · PC + cloud · 650 battles

Question: does Pivot hold the band on every ground? PC: `--latin --involving pivot --only 1v1 --maps medium,wet,dry,hilly,rugged --niche` (160 battles, c2-pivot): **39% ±9** (medium 54, wet 38, dry 47, hilly 40, rugged 5 ±13), 36 undecided, strength 1.09x. Mantis troopers trade 0.18; mantis blades 4% of their damage.
- Cause on rugged: siege tanks planted for an enemy 13-26 away behind a ridge and sat there unable to shoot, packing up only once nothing was within 30. Now a planted tank that goes 8 s without a shot packs up and won't plant again for 15 s more. Cloud rugged (33 battles): 47% ±22 with 14 undecided (mixed code mid-run, not trusted), then **31% ±18 with 7 undecided**.
- Medium (32 battles, now with Overwatch in the pool): 41% ±17; siege gun 62 -> 66: 31% ±16 (noise; kept 66).
- PC pass of that version (c2b-pivot, 165 battles): **31% ±7** on every ground (medium 31, wet 24, dry 34, hilly 29, rugged 35), 18 undecided; strength 1.02x, so it held its own but packed up too eagerly. Cloud medium: siege gun 72 + mantis hp 26: 38%; vehicle cap 1.4: 38%; idle wait 8 -> 16 s: **50% ±17**, strength 1.12x. Shipped all four.
- PC pass of that version (c2c-pivot, 165 battles): **43% ±8** (medium 50, wet 25, dry 53, hilly 44, rugged 36), 23 undecided, strength 1.09x. Damage: Janus 37%, walker-jets 20%, siege tanks 20%, shoulder rocketeers 14%, mantis troopers 7%. Wet is the weak ground (±18); left for Jbt's review.
- Jbt's review (mantis blades steer vs infantry, shoulder pod 3 x 15 dmg burst; Janus flak pods in tank mode, since reverted): cloud medium 32 battles **56% ±17**, strength 1.10x; blades 6% of mantis damage (was 4%).
- Janus picks its shape by target (tank vs armour with AP cannons 56 dmg pierce 0.5, walker with flak vs aircraft/infantry): cloud 32% ±17, switching ~62 times a battle, walker firing only 28% of the time; switch time 3 -> 2 s, hold 8 -> 14 s: **47% ±18**, ~48 switches.
- PC 5-ground passes (165 each; walker-jet switch 1.2 s): c2d (58c5f01) **36% ±8** (wet 30, medium 31), 21 undecided; buffed siege tank hp 230 -> 250 + cannon 42 -> 48, walker-jet autocannon 11 -> 13, mantis hp 26 -> 30 (c2e) **64% ±8**; shipped half of that, 240 / 45 / 12 / 28 (c2f, fe1067b): **48% ±8** (medium 52, wet 29, dry 55, hilly 50, rugged 52), 22 undecided, strength 1.12x. Damage: walker-jets 28%, siege tanks 25%, Janus 21% (+ its tank shape), shoulder rocketeers 15%, mantis 8%. Wet still the weak ground, at the band's edge (±18).

### 2026-12-16 · Pivot first tuning (branch `-dc541r-pivot`) · cloud · 96 battles

Question: is the new doctrine fair enough to watch? `npm run sims -- --latin --involving pivot --only 1v1 --workers 4 --niche`, seeds 0, medium, 32 battles each.
- First cut (siege gun 58 dmg / 4.5 s, plant past 11, vehicle cap 1.2): 13% ±13, strength 1.00x. Planted guns hit softer than the tank they came from.
- Siege gun 72 / 4 s, splash 2, plant past 13, vehicle cap 1.35: 70% ±17, strength 1.20x.
- Siege gun 62 / 4 s, vehicle cap 1.25: 54% ±18, strength 1.13x, 4 undecided. Shipped for review. Siege tanks switch often (about 170 plants and pack-ups a battle); the Janus spends about half its switches as a tank.
- Owed: a PC `--latin --involving pivot --maps medium,wet,dry,hilly,rugged --niche` pass. Quick-resolve refit waits for the end of wave 4 (Jbt).

### 2026-12-16 · Chunk 1 PC pass: Armsmaster and Breacher (branch `-mdu9x0-breacher` at a0335b8) · PC + cloud · 310 + 60 battles

`npm run sims -- --latin --involving <doctrine> --only 1v1 --maps medium,wet,dry,hilly,rugged --niche --workers 5`, 155 battles each (PC reports `chunk1-armsmaster`, `chunk1-breacher`).
- Breacher (PR #170): 53% ±8, strength 0.86x; medium 58, wet 35, dry 61, hilly 65, rugged 43. In band, no change.
- Armsmaster: 32% ±8, strength 0.99x, 12 undecided; medium 42, wet 38, dry 29, hilly 30, rugged 20. Power suits the weak link (cloud rugged probe: trade 0.47, firing 11%).
- Power suit hp 70 -> 85, armour 1 -> 2: cloud medium+rugged 51% ±13, strength 1.05x (medium 47, rugged 56; 60 battles). PC 5-ground rerun at 3a7acd6 (`chunk1-armsmaster2`): 48% ±8, strength 1.06x, 18 undecided; medium 59, wet 44, dry 61, hilly 34, rugged 39. Shipped. Quick-resolve refit still owed.

### 2026-12-15 · Breacher first tuning, four pellet models (branch `-mdu9x0-breacher`) · cloud · 124 battles + duels

Question: which shotgun pellet model plays fair, and is the doctrine watchable? `npm run sims -- --latin --involving breacher --only 1v1 --workers 4 --set shotgun=<model>`, seeds 0, medium, 31 battles each.
- Duels first: shotgun tank damage 8, cooldown 2.5 (`shotgunTank*4 vs tank*4` 65%); shield plate hp 240, block 0.65 (`shieldWalker*3 vs tank*3` 80%, vs 2 lancers 5%).
- *spread* (default): 48% ±18, strength 0.80x, median 13.3 min, 0 undecided. Breacher infantry weak (0.20 kills per slot-minute, firing 7% of the time).
- *aimed*: 71% ±16, strength 0.95x, median 8.4 min.
- *cone*: 77% ±15, strength 0.96x, median 12.0 min.
- *pellets* (real projectiles): 55% ±18, strength 0.90x, median 10.4 min.
- Review round 1 (Jbt picked *spread*; setting removed): breachers steer by the demolition charge, vans drop within shotgun reach, walker/Magistrate shotguns pitch. With the plain gun limits (dip 0.17 rad) the tall walkers couldn't shoot infantry under them: 19% ±14. Dip 0.8/0.9 rad: 48% ±18, strength 0.84x, median 13.3 min (31 battles).
- Pellets landing (probe counting every pellet, 4 battles vs armour/legion/salvo/leviathan, ~19,000 pellets): 64% landed. Pellets bunched (average of two draws, out to 1.3x the cone), clipping within 0.15, pattern centred on the nearest enemy in the cone: 79%. Win rate unchanged within noise: 45% ±18, strength 0.84x (31 battles).
- Bending (Jbt's idea): a pellet that would just miss bends onto an enemy it passes within 0.35 of (pattern centring dropped). An angle bend of 0.09 rad made far pellets land like near ones: 83% ±14. Distance bend 0.35: 61% ±17. Walker and Magistrate shotguns also hit aircraft (half the pellets through one, never bent onto), flak tanks weight 1 -> 0.4: 74% ±16. Pellet damage scattergun/arm 8 -> 7.5, great shotgun 20 -> 18.5: 58% ±17, strength 0.90x (7/7/17 gave 39%). 31 battles each, same seeds.
- Shipped with *spread*. Aimed and cone land every pellet and need a damage cut if picked. Owed: a PC `--latin --involving breacher --maps medium,wet,dry,hilly,rugged --niche` pass for the chosen model, and the quick-resolve refit.

### 2026-12-15 · Armsmaster first tuning (branch `-mdu9x0-armsmaster`) · cloud · 90 battles + duels

Question: is the new doctrine fair enough to watch? `npm run sims -- --latin --involving armsmaster --only 1v1 --workers 4`, seeds 0, medium, 30 battles each.
- First cut (suits 80 hp armour 3 capCost 2, rockets at anything, APC 300 hp 16 dmg): 90% ±12, strength 1.30x. Rockets 69% of suit damage, halberd 2%.
- Rockets off infantry (`notFoot`), suit 70 hp armour 1: 96% ±9.
- Suit 2.5 slots, APC 220 hp 11 dmg, Paragon 1150 hp, caps infantry 0.9 vehicle 0.85, barracks every 30 s: 45% ±18, strength 1.00x, median 26.5 min, 1 undecided. Shipped. Halberd still only 3% of suit damage (rifles kill most infantry on the walk in).
- Review round 1: barracks squads drop by pod at beacon runners (factory weight 0.8), Paragon guns moved to the shoulders: 39% ±18, strength 1.01x, median 22.5 min, 2 undecided (30 battles). Left as is.
- Review round 2: Rail Skiff (hover, rail gun range 22, dmg 30 every 4.5 s, 140 hp, factory weight 1.2) replaces the beacon runner, barracks squads walk again: 46% ±18, strength 1.03x, 2 undecided (30 battles). Skiffs trade 1.76.
- Dropships no longer load while enemy ground units are within 30 of the base (the pick-up/put-down loop there was a free squad every few seconds): 30% ±17. Barracks every 26 s (was 30): 41% ±18, strength 1.00x (30 battles).
- Owed: a PC `--latin --involving armsmaster --maps medium,wet,dry,hilly,rugged --niche` pass and the quick-resolve refit.

### 2026-12-14 · Batch 4b full PC pass and tuning (branches `-uztqxr-*`, PRs #161-#164) · PC · 145 battles per run

Question: where do the four doctrines land over all five grounds once the design is final, and which cuts bring the outliers into band? Each run `npm run sims -- --latin --only 1v1 --maps medium,wet,dry,hilly,rugged --involving <doctrine> --niche --workers 5`, seeds 0; decided-battle win rates.
- Before (a7bc0ec, b4b3-*): Myriad 78% ±7, Salvo 70 ±8, Tempest 44 ±8, Railhead 43 ±9 (38% undecided, rugged 18%).
- Myriad (myriad, myriadSegment, myriadMortar together): hp x0.8 64%; hp x0.75 + damage x0.8 50% ±9 (medium 50, wet 26, dry 62, hilly 54, rugged 55), shipped as 240/56, 64/5.6, 75/22.
- Salvo: launcherTruck hp x0.8 64%, x0.6 61% (weak lever). Truck hp 192 + missile warhead 60->48: 59% ±8. Plus Starfall split warheads 60->50: 54% ±9 (medium 61, wet 50, dry 62, hilly 57, rugged 35), shipped (4ee0d98).
- Tempest and Railhead left alone (in band within noise). Still to watch: Myriad wet, Salvo and Railhead rugged. Quick-resolve refit owed.

### 2026-12-14 · Batch 4b after the PC balance check (branches `-uztqxr-*`, PRs #161-#164) · cloud · ~180 battles + duels

Question: after the owner's notes on the PC check (Myriad 42%, Railhead 18%), do the changes leave each doctrine watchable? All `npm run sims -- --latin --only 1v1 --involving <doctrine> --workers 4`, seeds 0.
- Myriad (brood pit makes myriads and Carapaces, factory makes Skitter Tanks; myriad hp 320 armour 9 cannon 70; Skitter Tank 0.7 slot, smaller): brood pit every 22 s: 81% and 88% (Skitter hp 180 then 150, 27 battles each, medium). Every 32 s: medium 56% ±19, rugged 26% ±18 (52 battles), shipped. Duels: myriad vs 2 tanks 90%, vs 3 tanks 0%; 3 Skitter Tanks vs 2 tanks 20% (before the last Skitter cut).
- Railhead (trains count toward readiness to attack; network grows past beaten sides; up to two flank lines round stalled fronts): 24% ±17 of 25 decided, 2 of 27 undecided (medium; the PC check had 35% undecided over all grounds). Still weak; confirm on the PC over all five grounds.
- Salvo: launchers' strength now counts their warheads (the PC experiment measured 68% -> 71% with the same change).

### 2026-12-13 · Myriad: elite myriads only (branch `-uztqxr-myriad`, PR #161) · cloud · 3 × 27 battles

Question: is Myriad still watchable with the Myriadling and the four-segment Myriad gone (the six-segment one is now the Myriad, mortar segments instead of acid spitters, taller models)? `npm run sims -- --latin --only 1v1 --involving myriad --workers 4`, seeds 0. As first built: 73% ±17 (strength 1.46x). Mortar 26 -> 18 and factory myriad weight 1.8 -> 1.3: 77% ±17; `--niche` showed the Carapace (trade 1.57) and Skitter Tank (1.43) carrying it, more of them now the cheap myriads are gone. Carapace hp 380 -> 330, jaws 45 -> 38; Skitter Tank hp 260 -> 235, cannon 28: **54% ±19**, shipped. A full `--latin` for the batch is still owed.
### 2026-12-13 · Salvo revision (branch `-uztqxr-salvo`, PR #164) · cloud · 54 battles

`npm run sims -- --latin --only 1v1 --involving salvo --workers 4` (27 battles each), after slower diving missiles, three-missile launcher trucks at lower weight, the Payload Walker, more scout copters spotting, the Starfall's autocannon turret and the Missile Works silo:

| Version | Won (of decided) | Undecided |
| --- | --- | --- |
| Before (12-09) | 28% | - |
| Launcher trucks 300 hp, armour 5, warhead 70 | 75% | 1 |
| Launcher trucks 240 hp, armour 4, warhead 60 (shipped) | 59% | 2 |

Launcher trucks pile up from the middle of a battle on (a sixth of Salvo's army after 30 min), so their toughness is the lever. A PC full-batch `--latin` should confirm.

### 2026-12-13 · Tempest after the Thunderhead fixes (branch `-uztqxr-tempest`, PR #163) · cloud · 189 battles + duels

`npm run sims -- --latin --only 1v1 --involving tempest --workers 4 --niche` (27 battles; `--offset 10000` for the second seed set). Win rates are of decided battles (1 undecided in each run).

| Tempest version | Seeds | Won |
| --- | --- | --- |
| Before (Thunderhead unhittable, raiding alone) | 0 | 55% |
| Thunderhead hittable (body height fixed) and kept with the army | 0 | 7% |
| Plus arc pylons, capacitor spider, lasting bolts | 0 | 4% |
| Tune 1: arc trooper hp 62, damage 14; Thunderhead hp 1200; spider hp 300 | 0 | 19% |
| Tune 2: arc rifle range 11, sight 14; discharge damage 40; vehicle cap 1.15 | 0 | 26% |
| Tune 3: arc trooper hp 75, arc tank hp 245 | 0 | 67% |
| Tune 4 (shipped): arc trooper hp 68, arc tank hp 230 | 0 | 33% |
| Same | 10000 | 41% |

The Thunderhead's muzzleHeight was negative, so `unitHeight` gave it a body below itself and no shot could hit it (duels: 6 MG trucks and 3 flak tanks did 0 damage). That and its lone base raids carried most of Tempest's wins. Arc troopers trade worst (0.5-0.8; they fire about 12% of the time) and the capacitor spider trades about 0.6 (strong on infantry crowds, near useless on armour: duels 3 spiders vs 12 troopers 100%, vs 2 tanks 0%). Shipped tune 4 at about 37% over both seed sets: watchable, below the band. A PC full-batch `--latin` should confirm.

How much wet ground adds (custom probe: 12 rounds of unkillable, harmless enemies at duel spacing, damage per second over 20-30 s, everything round the fight kept soaked against kept dry): arcs +0% on infantry, +2-4% on light and battle tanks (the enemy already stands within the dry jump reach, and the jumps run out first); the hose truck's own soaking +0% (its coilgun is all it adds, about 15-20% of a group's damage); the Thunderhead's own rain +0% on infantry, +3-4% on tanks. The capacitor spider's discharge gains much more (a 9 instead of 6.5 reach takes in many more enemies): about 2x on infantry, ~10x on tanks that keep their distance.

### 2026-12-13 · Myriad rework (branch `-uztqxr-myriad`, PR #161) · cloud · 27 battles + duels

`npm run sims -- --latin --only 1v1 --involving myriad --workers 4 --niche` (seeds 0). After splitting bodies, the Great Myriad and Worm King circling their targets, shorter bodies (myriad 4, Great Myriad 6, Worm King 8 segments), the Carapace (trilobite melee, head 380 hp, armour 12, 45 damage) and the Skitter Tank (no segments, 260 hp, 32-damage cannon) in the factory: Myriad **54%** (26 decided; 63% before). Duels: Carapace×2 vs tank×3 100%, vs trooper×16 100%; Skitter Tank×3 vs tank×3 40%. The Carapace trades best (1.26) and the Worm King worst (0.17: circling keeps it under fire). A PC full-batch `--latin` should confirm.

### 2026-12-13 · Railhead forking track, Myriad rope bodies (branches `-uztqxr-railhead`, `-uztqxr-myriad`, PRs #161, #162) · cloud · 189 battles

`npm run sims -- --latin --only 1v1 --involving <doctrine> --workers 4` (27 battles each; `--offset 10000` for the second seed set). Win rates are of decided battles.

| Railhead version | Seeds | Won | Undecided |
| --- | --- | --- | --- |
| Before (41c65a0, separate lines) | 0 | 52% | 6 |
| Before (41c65a0) | 10000 | 43% | 6 |
| Branches share track up to wherever they part | 0 | 18% | 5 |
| Same | 10000 | 24% | 2 |
| Same, no sharing at all | 0 | 45% | 5 |
| Sharing only up to 40% of the line (shipped) | 0 | 36% | 5 |

Sharing a long way puts every train on one track at the front, like the old single line. Shipped the 40% cap: forks near the yard, separate tracks where the fighting is.

Myriad (rope-hung segments that never fold, segment guns that turn on their own, tighter spacing): 42% before, **63%** after (seeds 0, all 27 decided). Strong but watchable; the segments no longer turn their bodies away to aim. A PC full-batch `--latin` should confirm both.

### 2026-12-11 · Railhead rework (branch `-uztqxr-railhead`, PR #162) · cloud · ~135 battles
`--latin --only 1v1 --involving railhead` (27 battles each): win rate of decided battles, then how many ran to 60 min.
Old Railhead on today's main (5041a71): 24, 2 of 27 undecided. Several lines, layers that pick a safe line, trains that back off to mend and switch lines (4a8f342): 45, 7 undecided. Mending at half pace, never under fire: 35, 7. Trains out of attack strength, escort 20: 50, 7. Main line into the enemy base (41c65a0): 52, 6.
Undecided battles are Railhead ahead but unable to finish: the main line stalls about halfway where the armies meet (layers can't lay under fire), and its mobile army attacks in small waves. Tried after: train crews laying the next length at the railhead under fire (e94cc15): 28, 9 undecided; reverted. Owed: a fix for that stall, then a PC run.

### 2026-12-11 · Lumen after the review (branch `-n2lmp1-lumen`) · cloud · 3 × 22-25 battles

`npm run sims -- --latin --involving lumen --only 1v1 --niche`. After the review changes (no beam troopers, walking Sunspire, softer beams) Lumen had fallen to 36% (PC 44% on 12-09). Beam walker damage 14 -> 16, hp 195 -> 215: 36%; damage 18, hp 230: 55% (Strength 1.02x). Patchwork on the same check: 44%, left alone. Owed: PC full `--latin` for both.

### 2026-12-10 · Corsair round 3: fighting aboard (branch `-n2lmp1-corsair`) · cloud · 4 × 24 battles

`npm run sims -- --latin --involving corsair --only 1v1 --niche`. Boarders now climb in and fight the crew (corsair.ts), the prize yard makes buggies and harpoon trucks (no tanks), a shore dock adds gunboats. Vehicles boarded per battle ~3 -> 7.5, boarders lost per capture 19 -> 8.6, but win rate fell to 21% (17% with fewer factory buggies). Vehicle cap 1.2 and prize yard every 24 s (was 32): 46%, 7.7 boarded. Engineers digging a basin for the dock where no shore is near (gunboats on every map): 54%, 7.5 boarded. Owed: PC full `--latin`.

### 2026-12-10 · Quartermaster round 3: magazines in bursts (branch `-n2lmp1-quartermaster`) · cloud · 4 × 23 battles

`npm run sims -- --latin --involving quartermaster --only 1v1 --niche`. Guns were 91% full in a fight: a magazine counts trigger pulls and a burst is one pull, so the round-2 flak, Marshal and rocket magazines were 8x too big. Now gunner and Marshal 8, heavy and flak tanks 6, rocket hauler 1 (one salvo); trucks carry 40, reach 6, refill 1 pull/s (were 120, 8, 3); fed 1.35; flak damage 8, rockets 30.
Win rate 57% (round 2) -> 61 -> 52 -> 52%. Fill in a fight 91% -> 79%, time resupplying 0 -> 2%: most guns die before they run dry. Owed: PC full `--latin`.

### 2026-12-10 · Quartermaster round 2 (branch `-n2lmp1-quartermaster`) · cloud · 5 × 23 battles
`--latin --involving quartermaster --only 1v1 --niche` (one battle against each doctrine). Before: 36% (depot every 24 s, trucks half a vehicle slot).
Trucks as a fleet of 4 off the vehicle cap with 120 rounds, following the neediest gun; quad flak, rocket hauler, rotary Marshal, heavy-tank splash 2.4: 100% (guns 94% fed in fights).
Rocket salvo damage 40 → 24, quad flak 11 → 7, heavy tank 44/2.4 → 40/2.1, haulers rarer: 70%. Vehicle cap lean 1.25 → 1.05: 65%. Well-fed rate ×1.4 → ×1.2: 65%, army strength edge 1.03× (kept).
±20 points at 23 battles; a PC `--involving quartermaster` pass should confirm.

### 2026-12-09 · Corsair boarding buggies (branch `-n2lmp1-corsair`) · cloud · 5 × 24 battles
`--latin --involving corsair --only 1v1 --niche` (one battle against each doctrine), with the new takeovers section. Before buggies: Corsair 21%, 3.2 vehicles boarded a battle, 47 boarders lost per vehicle boarded (most of them crews from the barracks running at the line).
Buggies (3 boarders, from the factory, behind the harpoon trucks): 50% / 2.3 boarded / 23 lost each. Buggies only for pinned or already beaten targets, crew dropped 1 unit off: 38% / 3.1 / 19 (kept). Boarding line 80% → 90%: 21% / 2.8 / 15 (dropped: no gain).
Captures stay near 3 a battle: about one buggy in three lands a capture, and each carries one crew. ±19 points at 24 battles; a PC `--involving corsair` pass should confirm.

### 2026-12-09 · Wave 4a doctrines (branch `-n2lmp1-patchwork` 257772e, PRs #155-#159) · PC + cloud · ~1,600 battles
`--latin --involving <doctrines> --only 1v1 --maps medium,wet,dry,hilly,rugged` (PC, `wave4a-*`); overall, then medium / wet / dry / hilly / rugged.
First pass (384512a): Lumen 68, Quartermaster 9, Corsair 4. Support trucks and boarders were taking cap slots and dying without effect.
Lumen (e22592d, `wave4a-2a`): 44 (40 / 32 / 48 / 52 / 48). Patchwork (e22592d, `wave4a-2b`): 46 (48 / 46 / 42 / 42 / 55).
Quartermaster (257772e, `wave4a-5`): 43 (56 / 42 / 56 / 38 / 13). Corsair: 33 (36 / 52 / 24 / 21 / 35). Half-slot harpoon and supply trucks moved neither (wave4a-4 at 05400fc: 40 and 34).
Owner's call: fair enough to watch; finer balancing after the doctrines' features settle. Still weak: Quartermaster rugged, Corsair overall (boarders trade 0.09, ~3 prizes a battle).

### 2026-12-09 · Terrain outliers, part 2 (main 84c55b0; branch `-r35dr5-terrain`) · PC + cloud · ~4,500 battles
Third baseline, `--only 1v1 --latin --maps <one at a time> --offset 20000` at 84c55b0 (PC, 1,155, `base3-*`): Bastion 71% overall (wet 81, rugged 85), Firestorm 38 (wet 30, rugged 25), Tin 30 (wet 16, rugged 21, medium 14), Antiquity 34, Rime 36, Aegis 39, Zenith rugged 75, Tidewater wet 90. Over the three baselines Tidewater wet pools to ~67 (60 / 50 / 90): left alone.
Wet edge, probes that ruled things out: Zenith with drops off, Lance range ×0.8 or uplink range ×0.8 stays ~58-62 on wet (cloud, 42 each); Bastion howitzer range ×0.85 (PC, 105): 64 → 55 overall but wet unchanged and medium 62 → 38. Extra prebuilt bridges where a short span cuts the walk between bases (built, not kept): only ~0.4 bridges per wet map qualified, and the walk between bases on wet maps is no longer than on hilly ones (12 maps each). The edge is firing across open water, not the walk round.
Bastion howitzer damage, `--involving bastion --offset 20000 --sweep howitzer.damage=0.8,0.65` (PC, 210): 71 → 52 / 46. Kept 0.8 (60 → 48).
Firestorm flame troopers + scorch buggies health (cloud, rugged + wet, 42 each): ×1.3 25/30 → 35/35, ×1.5 → 42/65. Full pass at ×1.4 (`pass1-*`, PC, 1,155, same battles as base3): Firestorm 38 → 60 (hilly and dry 76): cut to ×1.2. Same pass: Bastion 71 → 50.
Weak doctrines on pass 1's battles, `--involving rime,aegis,antiquity,tin` with all four changes (PC, 390, `weak4`): Rime cryo trooper health ×1.3 36 → 49; Aegis lance walker health ×1.25 41 → 55; Tin tin soldier damage ×1.3 28 → 36 (lowest ground 11 → 32); Antiquity legionary speed ×1.25 36 → 33 (dropped). Antiquity crossbowman health ×1.3 on hilly (cloud, 21): 19 → 43, kept.
Zenith Lance Platform (cloud, offset 20000): strike warning 3.2 → 4.4 s took rugged 75 → 57 but medium/dry/hilly 43 → 24 (rejected); damage ×0.85 rugged 75 → 50, hilly 29 → 29, kept (160 → 136).
Full pass 2 with everything (`pass2-*`, PC, 1,155, same battles as base3, 59718cd): spread 30-71% → 37-64% overall. Bastion 53 (rugged 71), Firestorm 43 (rugged 19: low in every run), Rime 42, Aegis 52, Zenith 44 (rugged 50), Tin 51 (36 in weak4's subset), Antiquity 37, Nomad 64 (57-64 in every run), Tidewater 56 (wet 81). Still owed: Firestorm rugged, Nomad overall, and a pass on fresh seeds (`--offset 30000`) to confirm Tidewater wet and Tin.

### 2026-12-08 · Doctrines by terrain (main 8061aa4; branch `-terrain`) · PC + cloud · 1,155 + ~900 battles
Baseline, `--only 1v1 --latin --maps medium,wet,dry,hilly,rugged` (PC, 1,155, median 14.6 min; wet 18.7, rugged 20.3, 59 hit 60 min): spread 33-64% overall. Outside 30-70 on a ground: Tidewater wet 76 / rugged 76, Cipher medium 80 / hilly 76, Legion medium 75, Zenith rugged 78 / dry 25, Leviathan medium 29 / hilly 29, Antiquity hilly 14 / rugged 26, Firestorm rugged 20, Veil medium 24, Mirage dry 29.
Second baseline at `--offset 10000` (PC, by map, a092d44) confirms: Cipher medium 71 / hilly 67, Tidewater medium 81, rugged Zenith 74, Bastion 71, Lodestar 71, Firestorm 25, Raiders 32; Antiquity low on hills (33); Legion medium and Veil medium were noise.
Tidewater, no hover pad in a base that starts with a dock, `--involving tidewater` on the baseline's seeds (PC, 105): wet 76 → 60, rugged 76 → 52, other grounds unchanged, 62 → 53 overall. Pad after 12 min instead: wet 76 → 81 (cloud, 21).
Leviathan head start (`HEAD_START` in leviathan.ts), `--involving leviathan` (cloud, 105 each): 0 → 38%, 0.2 → 44, 0.35 → 48 (rugged 71, medium 29), 0.5 → 62, 1 → 59. Wait-for-the-Leviathan before attacking: medium+hilly 29 → 38 (42), not kept.
Cipher, `--involving cipher` (cloud, 105, undecided counted as not won): base 57% (medium 76, hilly 76); HACK_PROOF 12 → 30 alone 57 (medium 76, hilly 57); + jam pace 0.6 → 0.75: 41; + jam 0.68 (kept): 50 (medium 67, wet 43, dry 57, hilly 57, rugged 29).
Second baseline wet and rugged also show Zenith (wet 63/85, rugged 78/74) and Bastion (wet 68/86, rugged 67/71) high on water maps, and Firestorm low there (wet 33/21, rugged 20/25).

### 2026-12-07 · Commander tactics (#145-#147 at 8d81fc3) · PC · 672 battles
Shore guard, `--only 1v1 --latin --involving tidewater --maps medium,wet,dry,hilly,rugged --sweep shore=0,1` (105 each): Tidewater 55% → 52% (±10), wet 89 → 90, rugged 65 → 68, medium 63 → 53, dry 43 → 33, hilly 16 → 15; lengths unchanged (median 16.1 / 15.9). Early batteries alone (cc468ef, 12-01, 315): 54%, wet 83.
Bleed + crest + pounce all on vs off, `--latin --maps hilly` (231 each): median 14.8 → 14.1 min, kills 1206 → 1126, 92 battles changed winner; Leviathan 52% → 19% (beyond noise), strength Firestorm −0.11x, Cipher +0.11x.
Each alone (same 231): bleed median 14.3, 28 changed winner, nothing beyond noise; crest median 13.0, 90 changed winner, Leviathan 52 → 24% (beyond noise), Tin −0.10x, Cipher +0.10x; pounce no change (4 changed winner). Owner switched all on anyway (visible tactics first); a full open run is due.

### 2026-12-01 · Tidewater canals (branch `-canals` at 4c7d41d, became #142) · PC · 315 battles
Tidewater 52% overall across 5 map types; wet maps still 80-85% (goal ~70%).
Canals on vs off (42 battles, medium + wet, cloud): medium 24% → 70%.
missileBoat damage ×0.85 and skimmer hp ×0.8 sweeps: no change on wet.

### 2026-11-30 · Campaign tempo, main before #141 · PC · 330 province battles
Campaign battles median 7.2 min (open 1v1: 14.5). Open → campaign win %:
nomad 55→41, mirage 44→28, aegis 50→53, zenith 55→54, bastion 58→45,
raiders 58→39, sabre 44→68, tidewater 48→63, lodestar 42→53.
Tempo barely predicts it (r −0.25); slow doctrines don't lose more strength per win.

### 2026-11-24 · Roster pass 3 (#95) · PC · 1,155 battles
Win-rate spread (std dev) 9.4 on main → 6.0; range 27-63% → 37-60%.
Open after it: Hive < Cipher, Zenith < Veil and Hive, Sabre < Bastion,
Mirage weak early, Lodestar fades late. Stale: many doctrines changed since.
