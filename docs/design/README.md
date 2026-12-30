# Design docs

Plans and designs written before or alongside the code: what was intended
and why. **They are not a description of the code.** Code drifts from plans,
so each doc opens with a status line saying how much of it is built. For
how things work now, read [../architecture.md](../architecture.md) and
[../systems/](../systems/); come here for intent, rationale and the
owner's decisions.

## The docs

| Doc | What it is | Status | Code cites it as |
| --- | --- | --- | --- |
| [campaign-mode.md](campaign-mode.md) | Master campaign design: pillars, features C1 to C38, the owner's calls | Phase 1 built; most features not yet | "the campaign doc", "C38" |
| [campaign-turn-loop.md](campaign-turn-loop.md) | Phase 1 plan: province map, turn loop, strategic AI, quick-resolve, 8 PRs | Built (PRs 1 to 8) | "campaign plan, PR N" |
| [battle-generator.md](battle-generator.md) | Province and armies → battle settings; strength pools, withdrawal, province memory | Built (steps 1 to 8) | "battle generator, step N", "the design doc" in `campaign/generator.ts` |
| [campaign-tech-tree.md](campaign-tech-tree.md) | Nation trees, common branches, the exchange (loans), the garage, bosses, events | Design in progress, not built (garage groundwork: parts and `assemble` in `game/kits.ts`, 2026-12-10; Maelstrom's sandbox doctrine built (element teams, banners on the shared auras), its boss rules not, 2026-12-28; first draft of the Ironclad Sovereign's sandbox doctrine, `game/ironclad.ts`, 2026-12-25; the Overseer boss's sandbox doctrine, `game/overseer.ts`, second draft 2026-12-28 (curators carry its defences)) | "the Campaign Tech Tree page" |
| [role-tactics.md](role-tactics.md) | Player-set tactics sheet: lean each unit type toward or away from Commander jobs; the owner's calls; links the full plan | Built (2026-12-30): roster, sheet, leans on existing jobs, leans growing job size, spearhead; skirmish and ambush not yet | "the role tactics plan" |
| [balance-testing.md](balance-testing.md) | How balance is measured: targets per level, experiment designs, sample sizes, quick-resolve calibration, the balancing loop | Current plan (2026-12-01) | |
| [continent-atlas.md](continent-atlas.md) | First campaign exploration: three continent layouts, 42 nations, 4 worlds | Mostly superseded by campaign-mode.md | |

## Rules for these docs

- **Decisions win over the body.** Where a doc has a "Your calls" table or
  answered open questions, those override the sections they refer to.
  "You" in these docs is the project owner.
- **Keep the status line true.** When a change builds, changes or abandons
  part of a design here, update that doc's status line in the same PR. Don't
  rewrite the body to match the code; the body records what was planned.
- **A new design doc goes here** as markdown with a status line, and gets a
  row in the table above. Code that implements it cites it by the name in
  the last column, so a reader can find it.
- **No balance numbers as facts.** Win rates and costs in these docs were
  true when written. Current numbers come from running the tools
  ([../tooling.md](../tooling.md)).

## Known out of date

Read these for intent only, and check the code (or the newer doc named)
before relying on them. Add to this list when you find another; remove an
entry once its doc is corrected.

- [continent-atlas.md](continent-atlas.md): the tech tree sections are
  overtaken by the Campaign Tech Tree page (round 12) and
  [campaign-tech-tree.md](campaign-tech-tree.md); map and nation details by
  [campaign-mode.md](campaign-mode.md) and the built maps in
  `src/campaign/maps/`.
- [campaign-tech-tree.md](campaign-tech-tree.md): exported from round
  12, but several tables came through empty; the interactive page (linked
  below) has them and the owner's star ratings.
- [campaign-mode.md](campaign-mode.md): the roadmap and feature sections
  were written before Phase 1; for what's built, trust the "What's built"
  table in [../systems/campaign.md](../systems/campaign.md). Battlefield
  variety (C31 to C37) is mostly built for single battles.
- The old notes below (`plans-and-ideas-recap.md` and friends) list as
  "planned" many things built since (Commander, god powers, ticker, photo
  mode, cities, new doctrines...).

## Not in the repo

These are referenced by the docs above but live in the owner's claude.ai
account. Claude project threads can read them with the artifact tools
(`read_artifact` on the link); other agents can't, so ask the owner if one
matters. Treat them like the docs here: intent, not a description of the
code.

| Doc | Link |
| --- | --- |
| Commander AI plan (code says "see the Commander plan") | https://claude.ai/artifact/E5EcS1WnqWFBaf613r7PVH |
| Tools plan | https://claude.ai/artifact/76fmBq4rR1vYsuDdwzbzeE |
| Reinforcement learning | https://claude.ai/artifact/5HEvrX7mUTrB989FhfQ4TP |
| Feature ideas | https://claude.ai/artifact/PHyMGAFdnAbPkqgp8NuojD |
| Performance | https://claude.ai/artifact/LpNBfMi1tdNMqBTPB7eF8y |
| New doctrine ideas: wave after next | https://claude.ai/artifact/Rvr1XUmTJYLK7mUeMdAHhu |
| Doctrine families, rivalries and campaign maps | https://claude.ai/artifact/LJvTTDmzMUQ7CLpp47xF41 |
| Doctrine dynamics: the whole roster (2026-11-24) | https://claude.ai/artifact/SofYu5fMUpUfUqsNekHFr2 |
| Roster balance passes dashboard (results, out of date: 18 of 19 doctrines in 40 to 60% on 2026-11-24) | https://claude.ai/artifact/Hr1mvVFd7WrxiNYfF3VeAa |
| Campaign Mode design (the live original of campaign-mode.md) | https://claude.ai/artifact/4gyEM8hEi9NVwQGnXWFHpt |
| Campaign Map and Turn Loop plan (original of campaign-turn-loop.md) | https://claude.ai/artifact/9LhAPhFnSNur1P1BnfdHmj |
| Balance Testing (original of balance-testing.md) | https://claude.ai/artifact/JTEaKFTQqRpqygCeTdLAHC |
| Campaign Tech Tree page (interactive, with the owner's star ratings; round 12 is newer than campaign-tech-tree.md) | https://claude.ai/artifact/T4rLXnsKxRzTw4YQU5GHCz, source in `mech-battle/campaign/tech-tree/` |
| Continent Atlas (original of continent-atlas.md) | https://claude.ai/artifact/JfPE2FHvAkE87xwgvD1s7u |

If an original and the copy here disagree, the copy here was taken
2026-12-02; check the original's date before trusting either.

Older notes, stale: `plans-and-ideas-recap.md` (to 2026-11-05),
`tide-and-map-layout.md`, `damage-and-factions.md`, in the project's shared
files (`/mnt/project-files/mech-battle/notes/` in a project thread).
