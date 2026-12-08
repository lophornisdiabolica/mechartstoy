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
