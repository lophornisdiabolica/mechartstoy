# Vision

What this game is, what it's becoming, and the principles that decide
between options. When a change conflicts with something here, ask the
owner rather than guessing.

## What it is

It started as a toy: factions of low-poly mechs and tanks fighting
procedurally generated battles on a tilt-shifted diorama, by themselves,
to be watched. Every battle is simulated: armies are built, attack, hold
and fall back through AI (each side's **Commander**), not scripts. That
toy is still here, as single battles, ambient and Eternal play, tournaments
and king of the hill.

It's becoming a strategy game built on top of those battles: a
**campaign** across a continent of provinces, where the player decides
which battles get fought and with what, and the battles still play
themselves.

## The player's role

In the owner's words: the player does not directly control individual
units. They choose:

- **which battles to fight** (on the campaign map),
- **upgrades and the garage** (techs, and custom units built from parts
  they own),
- and a few **limited interventions mid-battle**: rally points,
  attack/hold orders, airstrikes and the other god powers.

Unit-level command is deliberately out. Every new player-facing feature
should steer the battle without replacing the AI's decisions.

> **To be fleshed out.** The shape of the RTS side is still open: how much
> mid-battle intervention there is and what it costs (the campaign design
> proposes a campaign-wide reserve called Favour, C25), what a human seat
> on the campaign map looks like, and how the garage plays. Write it here
> once the owner settles it, and until then don't build toward one answer.

The owner did settle one piece (2026-12-10): garage units are put together
from hulls, weapons and systems by the same parts system that welds
Patchwork's scrap units (`game/kits.ts`), and keeping health and armour the
same across a family of designs is an acceptable way to keep that balanced;
what matters is seeing different guns bolted onto different hulls. A
first draft of the garage is built (2026-12-25; see `game/garage.ts`),
ahead of the campaign design that decides where it slots in.

## Current goal

**A full implementation of a replayable campaign mode.** Today the
campaign runs all-AI, its battles fought for real in background workers
while you watch one (which counts), or quick-resolved by choice (see
[systems/campaign.md](systems/campaign.md) for what exists). The design
docs order the remaining work roughly as:

1. ~~Real battles behind every campaign turn~~ (built, plan PR 8).
2. Research picks and the tech trees ([design/campaign-tech-tree.md](design/campaign-tech-tree.md)).
3. Veterans and named aces; diplomacy and vassals; bosses; Favour.
4. A human seat.

That order comes from the design docs, not a commitment; confirm with
the owner before starting a large piece. Balance work runs alongside, per
[design/balance-testing.md](design/balance-testing.md).

## Principles

These come from the owner's decisions across the design docs.

- **The battle is the show.** The campaign adds reasons to watch a fight,
  never a spreadsheet to manage between fights. A strategic number should
  show up visibly on the battlefield.
- **Behaviour, not tables.** Units and doctrines differ by how they fight
  (what they do, what they look like), not by hidden percentages. Techs add
  a part, a weapon or a behaviour you can see. A doctrine out of balance is
  fixed by how it fights before its numbers are touched. Stark rules are
  fine (gas hurts infantry, not tanks); damage-type multiplier tables
  aren't.
- **Every doctrine in the same band, on every ground.** In open 1v1
  battles each doctrine aims for 45-55% overall and 30-70% on each map
  type (medium, wet, dry, hilly, rugged), boss doctrines such as
  Leviathan included: a boss gets its edge from extra campaign techs, not
  from its sandbox numbers. A doctrine that owns one kind of ground would
  be nearly unbeatable in the provinces that keep fighting on it. The
  underdogs, Tin Soldiers and Antiquity, stay weak on purpose (a hard mode
  for campaign vassals): about 35-45% overall, never under 30% on a
  ground, putting up a fight that fades rather than folding early.
- **Emergent over scripted.** Interesting behaviour from simple rules is
  one of the best things to find in play. Synergies that emerge stay, and
  testing adapts to them.
- **What happens carries over, and you can see it.** Wrecks, craters,
  ruined towns and fallen super units show up in the next battle in that
  province.
- **The world moves without you.** AI nations fight, research and grow, so
  the map changes between turns.
- **Randomness from choices and ground, not dice on results.** Tech picks
  and generated battlefields make runs differ; the battle decides who wins.
- **Reproducible.** A battle is its settings and seed; a campaign is its
  map, seed and orders. Anything can be replayed, shared as a link and
  debugged.
- **No intact army walks away.** Retreats and morale must never look like
  a healthy army giving up; a withdrawal is a spent army with a rearguard.

## Ruled out or parked

The full list with reasons is the "Shelved items" table in
[design/campaign-mode.md](design/campaign-mode.md). The ones most likely to
come up:

- Commanding units directly or possessing a unit: out.
- A resource economy inside battles: out; outposts do that job, and the
  campaign has one resource (industry).
- Damage-type multiplier tables: out (simple weapon tags are fine).
- Morale that makes units walk off: out.
- Eras: out; the tech tree replaces them.
- Instant replays: out; battle links with a time (`&at=`) cover it.
- Online multiplayer: parked, but the campaign engine is built so it stays
  possible (orders are the only input, turns are deterministic).
