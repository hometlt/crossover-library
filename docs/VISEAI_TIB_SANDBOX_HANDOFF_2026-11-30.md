# ViseAI and the Tib Sandbox Sell probe

The deployed 20 November build emitted AI callbacks for the placeholder race IDs
_None_, _Default_, and _Random_. The 21 November in-game bisection reproduced the
failure with either _None_ or _Random_ as the sole extra race. The baseline,
stock-only switch, and rebuilt ViseAI passed. The rebuilt ViseAI also passed as
a direct map dependency (airfield gone). _Default_ alone and the underlying
engine error were not established.

On 30 November, the installed switch had no AIMelee callbacks for those three
IDs. The current installation was inspected statically. The live pass is from
21 November and used a direct map dependency. The nested tib-data dependency
with the rebuilt mod and the airport slot behavior were not retested.

## Reproduction

From the library root, build into a fresh scratch directory with
`node tools/ai/mods/make-ai-switch.mjs <scratch> --vise`. In a copy of the Tib
Sandbox map add a chat trigger for `-sell` that salvages the first player 1
SovietAirfield. Set the map's dependencies to Liberty, tib-data, and the rebuilt
ViseAI copy mounted under the game's Mods directory. Use the crossover-tiberium
SC2 API harness on port 5681. Spawn a player 1 SovietAirfield inside the playable
area, step two seconds, send `-sell`, then step four seconds and inspect the
spawned tag. A missing airfield is a pass. For isolated bisection, omit the
Vise engine from Computer.galaxy, stub the custom melee callback, and compare
the stock-only generator output (`--races=`) against `--races=_None_` or
`--races=_Random_`. Inspect the generated switch to confirm each test callback
is present. Use isolated copies and close only the test client.

## Retained evidence

The original JSON observations from C:/MKTEMP/vise-tib/runs and
F:/MKTEMP/vise-tib/runs are mapped in the Git-ignored
.temp/vise-tib-20261121/manifest.json with sizes and SHA-256. F-fix-dep.json is
the direct map dependency receipt. Maps, generated mods, and scratch scripts
can be recreated using the procedure above. The shared rtsname tree contains
other work and remains outside this cleanup.

Library main at the start of finalization was
7f39bd0a519386b246296458d120f541c700d1bb.
