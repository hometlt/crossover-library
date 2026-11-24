# Native AI build orders (read from the game's own Galaxy, 18.11.2026) and a universal version

Source: `mods/void.sc2mod/base.sc2data/TriggerLibs/<Race>/<Race>HdVH.galaxy` (and High, VyHd ...) in the CASC extract
(`C:/MODDING/references/SC2GameData`), with the shared `MeleeBuildAI.galaxy`, `BuildAI.galaxy`. Time units: the AI's
`AIGetTime()` and our `libCCAI_port_Time()` count game seconds at 16 loops/s; the replay report counts 22.4 loops/s
(AI 3:38 = replay 5:05). Compare in one unit only.

## How the native AI plays a build

1. **A build is a stock list**: an ordered list of `AISetStock(player, N, type)` = "have N of this type (cumulative, counts
   in progress)". Types are workers, supply units, structures, army units, upgrades alike. The AI works down the list and
   does the first item not yet reached that it can pay; money for the item at the head is kept (what is below waits).
   `AIClearStock` + new list + `AIEnableStock` is redone every call, so a build is a function of state, not a script.
2. **Three phases** (Open / Mid / Late), each a choice among builds (`e_hdBuildIndex_*`: 10 openings, 20 mid, 10+ late),
   picked from the enemy race, what was scouted (`AIHighOpponentLikelyRushing`, enemy army larger, air seen ...) and a
   random weight (`AISetSubStateChance`). A phase ends when its function returns true (a time and a count check, e.g.
   "before 150 s the second hall must be started and a core and a gas structure").
3. **Interleaving is the point**: workers, supply and tech are items in one list, so each tech step comes at a worker count:
   - Zerg roach/hydra (mid): hatch, 6/13/17 drones with overlords at 1/2, fast expand at 17 drones, pool, 2 extractors,
     19 dr, 3 ov, queen, 2 lings, 20 dr, 2nd queen, 24 dr, **roach warren at 24 drones**, 25 dr, 6 lings, 4 ov, 27 dr,
     **4 roaches, lair**, 6 ov, 12 lings, 32 dr, 7 ov, 8 roaches, 8 ov, **hydra den**, 34 dr, 10 roaches, ... 40 dr,
     16 hydras. Army count targets stay small until the tech stands; drones keep rising by ~2-5 per tech step.
   - Terran: CC, 14 SCV, depot, 17 SCV, fast expand at 17, 18 SCV, barracks, 19, refinery, 21, depot, 22, marine, orbital.
   - Protoss: nexus, 14, pylon, 16, gateway, 19, fast expand at 19, 20, zealot, 21, pylon, cyber core, assimilator, 22.
   One shape for all three: `W14, supply, W17..19, [hall 2], first army structure, W19..22, gas, supply, first unit(s),
   [orbital / queen / chrono], W22+, tech structure, ...`.
4. **Extras by one rule** (`*HDDefaultExtraStock`): with 400 minerals over, a queen per hatchery, then (1600) a new hall when
   none is going up; with a few hundred in stock, more makers ("stockIdle", "stockAlways" modes of `AISetStockUnitNext`).
5. **Attack by status**: `AISetAttackStatus(player, unit, min, max, merge)` per unit type: go when N of it exist, merge waves.
   Defence stock (`*BasicDefenseStock`) and detection/anti-air (`*EmergencyDetectionAntiAir`) are small lists added on top.
6. **Counters**: `AIMakeCounters` plus the build switch (`*CounterBuild`) replace the army part of the list when the enemy
   composition is known (a role our own Army.galaxy already has: fit by armour/air/splash).

## What our AI does differently (and where the gap is)

- We have no ordered list with a reservation at its head: workers keep one worker's price, a hall/base saves for 40 s
  (`ARMY_SavingWindow`), a tech step reserves while the army "may not" spend (`TechWantA`). Everything else competes for
  money in the order the steps happen to run (Economy, then Army, same tick). The native list lets nothing below the head
  take the money of the head.
- No worker milestones tied to tech steps (24 drones before the roach warren, 32 before hydras): ours follow capacity and
  a falling priority, held back by rush/army-first flags (EcoHoldWorkers blocked every drone 4:00-6:00 on 17.11.2026).
- Opening choice by the scouted enemy exists only as "rush detected" (StrategyStep); there is no rush/macro/air split.
- Phase end checks (a deadline with minimum counts, "fall back to defence if missed") are missing; ours never fail a build.
- Time scale check (Zerg, ob72): pool AI 0:48, hatchery 1:16, queen 1:51, roach warren 3:38, first roach 4:55, hydra den
  6:07 - close to the native list's pace; the gap was drones (17-19 until 5:40) and then the army size, not the build order.

## A universal version (proposal, role terms, no unit names)

A **stock list generator** `libCCAI_bo_*` (tactics/BuildOrder.galaxy, not written yet): a per-player array of steps
(kind, n): kinds `Worker`, `Hall`, `Supply`, `Gas`, `Maker` (the n-th structure that trains the first army kind in use),
`Tech` (the n-th structure on the way to the next kind), `Unit` (n of the army kind), `Upgrade`. Filled from the model
(roles Worker/Hall/Supply/Extractor and the army's option list), from the template in point 3 (workers 14/17/19/22/24/27/32/40
between steps; supply as soon as supply left < 2 production cycles), per race only by config (`race-config.json`: fast-expand
worker count, whether the first maker comes before the second hall). Evaluator each step of the economy: the first
unreached step = the focus; its price is reserved (`EcoReserve`/`ArmyKeep`), the focus item is ordered through the existing
builders (`EcoBuild`, `TechDo`, `EcoTrain`, `ArmyProduce` for units); steps below it may spend only what is above the reserve.
Phase checks as in point 2 (a deadline with minimum counts; missed -> defence/army stock first). Counter-fit stays in
Army.galaxy (it decides which army kind a `Unit` step means).

First experiment, smallest: milestones only (a worker target that rises with the tech step reached, held in the keep as
several workers' price while below it), with the reservation at the head. Test one race at a time, A/B on the same seed
(games are deterministic), Terran as the regression check.
