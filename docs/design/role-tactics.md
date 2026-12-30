# Unit role tactics

**Status (2026-12-30):** first part built: the Commander's shared squad
roster, the tactics sheet with leans on the seven existing jobs (raid,
hunt, reserve, guard, shore, cover, escort), the setup screen's grid, the
`tactics1=` link key, and a job tally in `--trace`. Not built: the new
jobs (spearhead, skirmish, ambush and the rest of the orders table),
per-job fighting switches, the staggered attack order, job labels on the
plans overlay, trait-based defaults (flak cover still starts from a list
of unit ids), campaign saves and unlocks, the duel arena.

The plan is the Claude Doc "Unit role tactics: feasibility and plan"
(https://claude.ai/artifact/HKkVpTBz5BC7fM4nP3wWx9): what the Commander
did before, how a sheet works, expected impact, the Commander changes in
order, and the table of orders. Code cites it as "the role tactics plan".

## The owner's calls (2026-12-25)

- Five steps per unit per job: Never, Less, Default, More, Prefer. Less
  and More can be gentle; Never and Prefer should be clearly visible.
- Set out of battle only. Mid-battle changes aren't built for now; if they
  come later they cost something.
- Per unit type. Garage designs count as unit types. Veterans are single
  units, not squads, so nothing is built around them.
- Sandbox and duels first, like the garage; campaign unlocks come with the
  tech tree work.
- AI nations get the same system as players, but teaching campaign AI to
  use it well is general campaign AI work, not part of the Commander
  changes.
- First set of orders: the existing jobs with the lean hook, plus
  spearhead, skirmish and ambush.
- Production doesn't follow the sheet: many doctrines win by building up a
  critical mass of their strong units, so leaning production is a balance
  risk.
- The owner wants to watch the tactics once the work reaches new
  behaviour (the new jobs) before any big test sweeps.
