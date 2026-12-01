// Builds the engine port check map: a melee map with its MapScript.galaxy replaced by the AI's
// game build, a faction prelude and game/PortCheckMap.galaxy. Everything else of the base map is
// kept as is. Uses the Modkit MPQ reader and writer, as tools/kw-model-test does.
//
//   node build-port-check-map.mjs <base.SC2Map> <out.SC2Map> [--race=<race id>] [--dep=<dependency>]... [--lib=<LibXXXX>]... [--script=<file>]
// For a mod's race: --race is its CRace id, --dep a DocumentInfo dependency of the map
// (file:Mods/...SC2Mod), --lib a trigger library of the mod to include and start.
// --script puts a ready script into the map instead of composing one (for experiments).
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { writeRaceConfig } from './race-config.mjs'
import { disabledTacticOptions } from './tactic-options.mjs'
import { packPortCheckMap } from './port-check-archive.mjs'

const here = dirname(fileURLToPath(import.meta.url))
// The order the game build includes the AI in.
export const BUILD = ['PortRoles.galaxy', 'CapabilityRuntime.galaxy', 'EnginePortSC2.galaxy', 'MapSites.galaxy', 'MapAreas.galaxy', 'MapRoutes.galaxy', 'UnitModel.galaxy', 'Economy.galaxy', 'Army.galaxy', 'RaceConfig.galaxy', 'tactics/Opening.galaxy', 'races/zerg/units/ZergQueens.galaxy', 'races/zerg/units/ZergCreep.galaxy', 'races/zerg/units/ZergOverlords.galaxy', 'races/protoss/units/ProtossWarp.galaxy', 'races/protoss/units/ProxyPylon.galaxy', 'races/terran/units/StructureLift.galaxy', 'races/terran/units/OrbitalCommand.galaxy', 'races/terran/units/Stimpack.galaxy', 'races/terran/units/Repairers.galaxy', 'races/terran/units/Defences.galaxy', 'tactics/WorkerDefence.galaxy', 'tactics/Upgrades.galaxy', 'tactics/Forms.galaxy', 'tactics/Casters.galaxy', 'tactics/Addons.galaxy', 'tactics/Strike.galaxy', 'tactics/Raids.galaxy', 'tactics/Focus.galaxy', 'tactics/HighGround.galaxy', 'tactics/Drops.galaxy', 'tactics/Ferry.galaxy', 'tactics/Surrender.galaxy', 'tactics/Cloak.galaxy', 'tactics/Hold.galaxy', 'tactics/Siege.galaxy', 'tactics/Unflag.galaxy', 'tactics/Overlay.galaxy', 'tactics/Turrets.galaxy', 'tactics/Paths.galaxy', 'races/Races.galaxy']

const [base, out] = process.argv.slice(2).filter(argument => !argument.startsWith('--'))
const option = name => process.argv.slice(2).filter(argument => argument.startsWith(`--${name}=`)).map(argument => argument.slice(name.length + 3))
if (!base || !out) { console.error('usage: build-port-check-map.mjs <base.SC2Map> <out.SC2Map> [--race=] [--dep=]... [--lib=]...'); process.exit(2) }
const race = option('race')[0] ?? '', dependencies = option('dep'), libraries = option('lib')
// --seconds=N: game seconds the AI plays before the numbers are published (default 420 as in the script).
const seconds = Number(option('seconds')[0] ?? '0')
// --opponent-race=Terr|Zerg|Prot and --opponent-difficulty=1..10 (7 Elite): player 2 is set by the map's
// script (the game does not take the race and difficulty CreateGame asks for on these maps).
const opponentRace = option('opponent-race')[0] ?? '', opponentDifficulty = Number(option('opponent-difficulty')[0] ?? '0')
// --to-end: the game is played to its end (melee victory and defeat on), see PortCheckPrelude.galaxy.
const toEnd = process.argv.includes('--to-end')
// --opponent-set: the map script sets the opponent's race (ck_OppSet; the map must depend on the All
// Races AI mod, passed as a --dep).
const opponentSet = process.argv.includes('--opponent-set')
// --opponent-mode=1|2|3: who plays the opponent (1 the game's AI, 2 the universal AI, 3 a custom AI).
// --dummy: the opponent does nothing and its units are invulnerable (the game's AI off, ours not run for it).
// --keep-script: the base map keeps its own MapScript (only its dependencies change): a map that has the mod ViseAI and nothing else.
const keepScript = process.argv.includes('--keep-script')
const dummy = process.argv.includes('--dummy')
const opponentMode = dummy ? 2 : Number(option('opponent-mode')[0] ?? '1')
// --scenario=H1|H2|H3|H4|I1|I2|I3|I4|J1|J2|J5: a test topology put on the map at map init (Scenarios.galaxy).
const SCENARIOS = { H1: 1, H2: 2, H3: 3, H4: 4, I1: 11, I2: 12, I3: 13, I4: 14, J1: 21, J2: 22, J5: 25, F1: 31, F2: 32, F3: 33, C1Battle: 41, C2Battle: 42, C6AirRaid: 43 }
const scenarioName = option('scenario')[0] ?? ''
const stagedBattles = {
  C1Battle: { file: 'AirBattle.galaxy', setup: 'ck_C1Setup', install: 'ck_C1Install', publish: 'ck_PutC1' },
  C6AirRaid: { file: 'MixedAirRaid.galaxy', setup: 'ck_C6Setup', install: 'ck_C6Install', publish: 'ck_PutC6' },
}
const stagedBattle = stagedBattles[scenarioName === 'C2Battle' ? 'C1Battle' : scenarioName]
if (scenarioName !== '' && !Object.hasOwn(SCENARIOS, scenarioName)) throw new Error(`unknown scenario ${scenarioName}; known: ${Object.keys(SCENARIOS).join(', ')}`)
// --grant=<minerals>:<gas>:<period>: resources for player 1 every period game seconds (scenario B).
const grant = (option('grant')[0] ?? '0:0:0').split(':').map(Number)
if (grant.length !== 3 || grant.some(value => !Number.isInteger(value) || value < 0)) throw new Error('--grant=<minerals>:<gas>:<period>, whole numbers')
// --dummy-army=<unit type>:<count>,...: the dummy's army for scenario C (put down by its start at 60 s, invulnerable).
const dummyArmy = (option('dummy-army')[0] ?? '').split(',').filter(Boolean).map(pair => pair.split(':'))
if (dummyArmy.some(([type, count]) => !/^[A-Za-z0-9_]+$/u.test(type ?? '') || !/^[0-9]+$/u.test(count ?? ''))) throw new Error('--dummy-army=<unit type>:<count>,...')
const guardWindow = (option('dummy-guard-window')[0] ?? '0:0').split(':').map(Number)
if (guardWindow.length !== 2 || guardWindow.some(time => !Number.isInteger(time) || time < 0 || time > 100000) ||
    (guardWindow[0] !== 0 && (!dummy || dummyArmy.length === 0 || guardWindow[0] <= 60)) ||
    (guardWindow[1] !== 0 && (guardWindow[0] === 0 || guardWindow[1] <= guardWindow[0]))) {
  throw new Error('--dummy-guard-window=<leave seconds>:<return seconds or 0> needs a dummy army')
}
const scenario = (await readFile(join(here, 'Scenarios.galaxy'), 'utf8')).replace('const int ck_ScnKind = 0;', `const int ck_ScnKind = ${SCENARIOS[scenarioName] ?? 0};`).replace('bool ck_Dummy = false;', `bool ck_Dummy = ${dummy};`)
  .replace('const int ck_DummyGuardLeave = 0;', `const int ck_DummyGuardLeave = ${guardWindow[0]};`).replace('const int ck_DummyGuardReturn = 0;', `const int ck_DummyGuardReturn = ${guardWindow[1]};`)
  .replace('const int ck_GrantMinerals = 0;', `const int ck_GrantMinerals = ${grant[0]};`).replace('const int ck_GrantGas = 0;', `const int ck_GrantGas = ${grant[1]};`).replace('const int ck_GrantPeriod = 0;', `const int ck_GrantPeriod = ${grant[2]};`)
  .replace('void ck_DummyArmy() {\n}', `void ck_DummyArmy() {\n${dummyArmy.map(([type, count]) => `    ck_DummySpawn("${type}", ${Number(count)});\n`).join('')}}`)
// --observer / --p1-race=Terr|Zerg|Prot: both players are computers' slots, see PortCheckPrelude.galaxy.
const probe = Number(option('probe')[0] ?? '0')
const observer = process.argv.includes('--observer'), p1Race = option('p1-race')[0] ?? ''
const installedViseTest = process.argv.includes('--installed-vise-test')
if (installedViseTest && process.argv.includes('--installed-vise')) throw new Error('Choose one installed ViseAI variant')
const installedVise = installedViseTest || process.argv.includes('--installed-vise')
if (installedVise && (!observer || keepScript || opponentMode === 2 && !dummy && !stagedBattle || probe !== 0 || option('script').length > 0)) {
  throw new Error('--installed-vise needs an observer harness and a native, custom or dummy opponent')
}
if (installedVise) {
  if (dependencies.some(dep => /UniversalAISwitch\.SC2Mod|ViseAI(Test|Probe|E8)?\.SC2Mod/u.test(dep))) {
    throw new Error('--installed-vise adds its own computer script dependency')
  }
  dependencies.push(installedViseTest
    ? 'file:Mods/crossover-library/tools/ai/mods/ViseAITest.SC2Mod'
    : 'file:Mods/crossover-library/mods/ViseAI.SC2Mod')
}
if (!/^[A-Za-z0-9_]*$/u.test(p1Race)) throw new Error('bad player 1 race')
if (!/^[A-Za-z0-9_]*$/u.test(opponentRace) || !Number.isInteger(opponentDifficulty) || opponentDifficulty < 0 || opponentDifficulty > 10) throw new Error('bad opponent race or difficulty')
if (!/^[A-Za-z0-9_]*$/u.test(race) || libraries.some(name => !/^Lib[A-Za-z0-9]+$/u.test(name))) throw new Error('race and library names are plain identifiers')
const modded = race !== '' || libraries.length > 0
// The faction prelude: the stock one, or the mod's libraries and the race to start as.
const preludeRaw = modded
  ? `const string ck_Race = "${race}";\nconst string ck_OppRace = "";\nconst int ck_OppDifficulty = 0;\nbool ck_OppSet = false;\nint ck_OppMode = 1;\nbool ck_ToEnd = false;\nbool ck_Observer = false;\nint ck_Probe = 0;\nconst string ck_P1Race = "";\nvoid ck_InitLibs() {\n    libNtve_InitLib();\n${libraries.map(name => `    lib${name.slice(3)}_InitLib();\n`).join('')}}\n`
  : await readFile(join(here, 'PortCheckPrelude.galaxy'), 'utf8')
const prelude = preludeRaw.replace('const string ck_OppRace = "";', `const string ck_OppRace = "${opponentRace}";`).replace('const int ck_OppDifficulty = 0;', `const int ck_OppDifficulty = ${opponentDifficulty};`).replace('bool ck_ToEnd = false;', `bool ck_ToEnd = ${toEnd};`).replace('bool ck_OppSet = false;', `bool ck_OppSet = ${opponentSet};`).replace('int ck_OppMode = 1;', `int ck_OppMode = ${opponentMode};`).replace('bool ck_Observer = false;', `bool ck_Observer = ${observer};`).replace('int ck_Probe = 0;', `int ck_Probe = ${probe};`).replace('const string ck_P1Race = "";', `const string ck_P1Race = "${p1Race}";`)
  .replace('bool ck_InstalledVise = false;', '') + `\nbool ck_InstalledVise = ${installedVise};\n`
const ready = option('script')[0]
const fixtureCatalog = option('fixture-catalog')[0]
const disabledTactics = disabledTacticOptions(process.argv.slice(2))
const mapFixture = stagedBattle ?? {
  F1: { file: 'LockedExpansion.galaxy', setup: 'ck_F1Setup', publish: 'ck_PutF1' },
  F2: { file: 'NoGas.galaxy', setup: 'ck_F2RemoveGas', install: 'ck_F2InstallSample', publish: 'ck_PutF2' },
  F3: { file: 'CrampedBase.galaxy', setup: 'ck_F3Lock', install: 'ck_F3Install', publish: 'ck_PutF3' },
}[scenarioName]
if (mapFixture && !stagedBattle && (!installedVise || ready !== undefined || toEnd || !dummy || grant.some(Boolean) || seconds > 0 && seconds < 360)) {
  throw new Error(scenarioName + ' needs installed ViseAI, --dummy, no grants and at least 360 seconds')
}
if (stagedBattle && (!installedVise || ready !== undefined || toEnd || dummy || grant.some(Boolean) ||
    dummyArmy.length > 0 || p1Race !== 'Terr' || opponentRace !== 'Terr' || modded || opponentMode !== 2 || seconds > 0 && seconds < 120)) {
  throw new Error(scenarioName + ' needs installed ViseAI, Terran versus Terran, opponent mode 2, no dummy or grants and at least 120 seconds')
}
if (disabledTactics.mask !== 0 && (ready !== undefined || keepScript)) {
  throw new Error('--disable-tactics requires a generated harness script')
}
if (fixtureCatalog !== undefined && (ready === undefined || keepScript)) {
  throw new Error('--fixture-catalog requires an explicit fixture --script')
}
let script = ''
if (ready !== undefined && !keepScript) script = await readFile(ready, 'utf8')
if (ready === undefined && !keepScript) {
  // Regenerate RaceConfig only when the harness actually embeds it.
  if (!installedVise) writeRaceConfig()
  const parts = [...(installedVise ? [] : BUILD.map(name => join(here, '..', name))), join(here, 'PortCheckMap.galaxy')]
  script = '// Engine port check of the universal AI: generated, do not edit.\n'
  if (modded) script += `include "TriggerLibs/NativeLib"\n${libraries.map(name => `include "${name}"\n`).join('')}`
  for (const part of parts) {
    let text = await readFile(part, 'utf8')
    if (mapFixture) {
      let fixture = (await readFile(join(here, mapFixture.file), 'utf8')).trim()
      if (scenarioName === 'C2Battle') {
        const airSpawn = 'ck_C1Spawn(2, "Banshee", 16.0, IntToFixed(i * 3 - 3))'
        const wave = 'void ck_C1Wave(int count) {'
        if (fixture.split(airSpawn).length !== 2 || fixture.split(wave).length !== 2) {
          throw new Error('C2Battle could not identify the staged wave')
        }
        fixture = fixture.replace(airSpawn, 'ck_C2SpawnTank(IntToFixed(i * 3 - 3))').replace(wave, `unit ck_C2SpawnTank(fixed lateral) {
    fixed forward;
    point at;
    point target;
    target = ck_C1Position(2.0, 0.0);
    for (forward = 16.0; forward >= 8.0; forward -= 2.0) {
        at = ck_C1Position(forward, lateral);
        if (!RegionContainsPoint(RegionPlayableMap(), at) || !PointPathingPassable(at) ||
            !PointPathingIsConnected(at, target)) { continue; }
        return UnitGroupUnit(UnitCreate(1, "SiegeTank", c_unitCreateIgnoreBirth, 2, at, 0.0), 1);
    }
    return null;
}

${wave}`)
      }
      const start = 'bool ck_Melee_Func(bool testConds, bool runActions) {'
      const publish = 'bool ck_CheckInstalled_Func(bool testConds, bool runActions) {\n    if (!runActions) { return true; }'
      text = text.replaceAll('\r\n', '\n')
      for (const [anchor, replacement] of [
        ['const int ck_TelemetryLimit = 811;', 'const int ck_TelemetryLimit = 825;'],
        [start, fixture + '\n\n' + start],
        ['    ck_Scenario();', '    ck_Scenario();\n    ' + mapFixture.setup + '();'],
        ...(mapFixture.install ? [
          ['    MeleeInitAI();', '    MeleeInitAI();\n    ' + mapFixture.install + '();'],
        ] : []),
        ...(stagedBattle ? [
          ['    if (ck_OppMode == 2 && !ck_Dummy) {', `    if (ck_OppMode == 2 && !ck_Dummy && ck_ScnKind != ${SCENARIOS[scenarioName]}) {`],
        ] : []),
        [publish, publish + '\n    ' + mapFixture.publish + '();'],
      ]) {
        if (text.split(anchor).length !== 2) throw new Error(scenarioName + ' anchor changed: ' + anchor)
        text = text.replace(anchor, () => replacement)
      }
    }
    // The engine silently drops a script that starts with a byte order mark.
    if (text.charCodeAt(0) === 0xfeff) throw new Error(`${part} starts with a byte order mark`)
    if (part.endsWith('PortCheckMap.galaxy')) script += `// ---- faction prelude ----\n${prelude}\n// ---- Scenarios.galaxy ----\n${scenario}\n`
    const body = seconds > 0 && part.endsWith('PortCheckMap.galaxy')
      ? text.replace('const int ck_EconomySeconds = 420;', `const int ck_EconomySeconds = ${seconds};`).replace('const fixed ck_Deadline = 600.0;', `const fixed ck_Deadline = ${seconds + 180}.0;`)
      : text
    script += `// ---- ${part.split(/[\\/]/u).pop()} ----\n${body}\n`
  }
  if (disabledTactics.mask !== 0) {
    script = script.replace('const int ck_DisabledTactics = 0;', 'const int ck_DisabledTactics = ' + disabledTactics.mask + ';')
  }
}
if (installedVise) script = script.replaceAll('libCCAI_', 'libVISE_')
const { bytes, mapScript, fileCount } = await packPortCheckMap(base, { script: keepScript ? undefined : script, dependencies, fixtureCatalog })
if (out === '-') {
  process.stdout.write(bytes)
} else {
  await mkdir(dirname(out), { recursive: true })
  await writeFile(out, bytes)
  if (!process.argv.includes('--no-script-sidecar')) await writeFile(`${out}.MapScript.galaxy`, mapScript)
  console.log(JSON.stringify({ out, base, race, dependencies, libraries, files: fileCount, scriptBytes: mapScript.length, sha256: createHash('sha256').update(bytes).digest('hex') }))
}
