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
import { raceProfileXml, readRaceConfig, writeRaceConfig } from './race-config.mjs'
import { disabledTacticOptions } from './tactic-options.mjs'
import { packPortCheckMap } from './port-check-archive.mjs'
import { AIR_BATTLE_BUDGET_TELEMETRY_END, parseAirContactBudget } from './match-observation.mjs'
import { addViseExecutionProof, VISE_EXECUTION_CATALOG, VISE_EXECUTION_FLAG } from './vise-execution.mjs'

const here = dirname(fileURLToPath(import.meta.url))
// The order the game build includes the AI in.
export const BUILD = ['PortRoles.galaxy', 'CapabilityRuntime.galaxy', 'ProductionRules.galaxy', 'EnginePortSC2.galaxy', 'MapSites.galaxy', 'MapAreas.galaxy', 'MapRoutes.galaxy', 'UnitModel.galaxy', 'Economy.galaxy', 'Army.galaxy', 'RaceConfig.galaxy', 'tactics/Opening.galaxy', 'races/zerg/units/ZergQueens.galaxy', 'races/zerg/units/ZergCreep.galaxy', 'races/zerg/units/ZergOverlords.galaxy', 'races/protoss/units/ProtossWarp.galaxy', 'races/protoss/units/ProxyPylon.galaxy', 'races/terran/units/StructureLift.galaxy', 'races/terran/units/OrbitalCommand.galaxy', 'races/terran/units/Stimpack.galaxy', 'races/terran/units/Repairers.galaxy', 'races/terran/units/Defences.galaxy', 'tactics/WorkerDefence.galaxy', 'tactics/Upgrades.galaxy', 'tactics/Forms.galaxy', 'tactics/Casters.galaxy', 'tactics/Addons.galaxy', 'tactics/Strike.galaxy', 'tactics/Raids.galaxy', 'tactics/Focus.galaxy', 'tactics/HighGround.galaxy', 'tactics/Drops.galaxy', 'tactics/Ferry.galaxy', 'tactics/Surrender.galaxy', 'tactics/Cloak.galaxy', 'tactics/Hold.galaxy', 'tactics/Siege.galaxy', 'tactics/Unflag.galaxy', 'tactics/Overlay.galaxy', 'tactics/Turrets.galaxy', 'tactics/Paths.galaxy', 'races/Races.galaxy']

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
// --scenario=H1|H2|H3|H4|I1|I2|I3|I4|J1|J2|J5|J1Cancel: a test topology put on the map at map init (Scenarios.galaxy).
const SCENARIOS = { H1: 1, H2: 2, H3: 3, H4: 4, I1: 11, I2: 12, I3: 13, I4: 14, J1: 21, J2: 22, J5: 25, J1Cancel: 26, F1: 31, F2: 32, F3: 33, F4GasRecovery: 34, F5GasCommitment: 35, F6HallRecovery: 36, F7YardRecovery: 37, F8DepletedExpansion: 38, F9ExhaustedHome: 39, F10DepletedGas: 40, C1Battle: 41, C2Battle: 42, C6AirRaid: 43, C7AirLanding: 44, C6LocalMix: 45, C6GuardGap: 46, C8NovaMotion: 47, C9AreaDamage: 48, C9FriendlyArea: 49, C9LongFlight: 50, C9AreaOverlap: 51, C10AreaAim: 52, C11AirLoss: 53, F11AddonRecovery: 54 }
const scenarioName = option('scenario')[0] ?? ''
const stagedBattles = {
  C1Battle: { file: 'AirBattle.galaxy', setup: 'ck_C1Setup', install: 'ck_C1Install', publish: 'ck_PutC1' },
  C6AirRaid: { file: 'MixedAirRaid.galaxy', setup: 'ck_C6Setup', install: 'ck_C6Install', publish: 'ck_PutC6' },
  C7AirLanding: { file: 'AirLanding.galaxy', setup: 'ck_C7Setup', install: 'ck_C7Install', publish: 'ck_PutC7' },
  C11AirLoss: { file: 'AirLoss.galaxy', install: 'ck_C11Install', publish: 'ck_PutC11' },
}
const battleAliases = { C2Battle: 'C1Battle', C6LocalMix: 'C6AirRaid', C6GuardGap: 'C6AirRaid' }
const stagedBattle = stagedBattles[battleAliases[scenarioName] ?? scenarioName]
const contactBudgets = option('air-contact-budget')
if (contactBudgets.length > 1 || (contactBudgets.length === 1 &&
    !['C1Battle', 'C2Battle'].includes(scenarioName))) {
  throw new Error('--air-contact-budget requires one C1Battle or C2Battle challenge')
}
const airContactBudget = parseAirContactBudget(contactBudgets[0])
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
const openingGoals = option('opening-goals')
let fixtureCatalogXml
if (openingGoals.length > 0) {
  if (openingGoals.length !== 1 || !installedVise || modded || !['Terr', 'Prot', 'Zerg'].includes(p1Race) ||
      fixtureCatalog !== undefined) {
    throw new Error('--opening-goals needs one stock player-one faction on a generated ViseAI map')
  }
  const opening = JSON.parse(openingGoals[0])
  if (!Array.isArray(opening) || opening.length === 0) throw new Error('--opening-goals expects a non-empty JSON array')
  fixtureCatalogXml = raceProfileXml({ races: { [p1Race]: { opening } } }, [p1Race])
  const schema = 'file:Mods/crossover-library/mods/ViseAIData.SC2Mod'
  if (!dependencies.includes(schema)) dependencies.push(schema)
}
const disabledTactics = disabledTacticOptions(process.argv.slice(2))
const mapFixture = stagedBattle ?? {
  F1: { file: 'LockedExpansion.galaxy', setup: 'ck_F1Setup', publish: 'ck_PutF1' },
  F2: { file: 'NoGas.galaxy', setup: 'ck_F2RemoveGas', install: 'ck_F2InstallSample', publish: 'ck_PutF2' },
  F3: { file: 'CrampedBase.galaxy', setup: 'ck_F3Lock', install: 'ck_F3Install', publish: 'ck_PutF3' },
  F4GasRecovery: { file: 'GasRecovery.galaxy', install: 'ck_F4Install', publish: 'ck_PutF4' },
  F5GasCommitment: { file: 'GasCommitment.galaxy', install: 'ck_F5Install', publish: 'ck_PutF5' },
  F6HallRecovery: { file: 'HallRecovery.galaxy', install: 'ck_F6Install', publish: 'ck_PutF6', telemetryEnd: 821 },
  F7YardRecovery: { file: 'YardRecovery.galaxy', install: 'ck_F7Install', publish: 'ck_PutF7', telemetryEnd: 821 },
  C8NovaMotion: { file: 'NovaMotion.galaxy', setup: 'ck_C8Setup', install: 'ck_C8Install', publish: 'ck_PutC8' },
  C9AreaDamage: { file: 'AreaDamage.galaxy', setup: 'ck_C9Setup', install: 'ck_C9Install', publish: 'ck_PutC9', telemetryEnd: 847 },
  C9LongFlight: { file: 'AreaDamage.galaxy', setup: 'ck_C9Setup', install: 'ck_C9Install', publish: 'ck_PutC9', telemetryEnd: 848 },
  C9AreaOverlap: { file: 'AreaDamage.galaxy', setup: 'ck_C9Setup', install: 'ck_C9Install', publish: 'ck_PutC9', telemetryEnd: 850 },
  C10AreaAim: { file: 'AreaAim.galaxy', install: 'ck_C10Install', publish: 'ck_PutC10', telemetryEnd: 822 },
  F8DepletedExpansion: { file: 'DepletedExpansion.galaxy', install: 'ck_F8Install', publish: 'ck_PutF8', telemetryEnd: 820 },
  F9ExhaustedHome: { file: 'ExhaustedHome.galaxy', install: 'ck_F9Install', publish: 'ck_PutF9', telemetryEnd: 821 },
  F10DepletedGas: { file: 'DepletedGas.galaxy', install: 'ck_F10Install', publish: 'ck_PutF10', minSeconds: 270 },
  F11AddonRecovery: { file: 'AddonRecovery.galaxy', install: 'ck_F11Install', publish: 'ck_PutF11', telemetryEnd: 815, minSeconds: 145 },
  J1Cancel: { file: 'FerryCancel.galaxy', setup: 'ck_JCancelSetup', install: 'ck_JCancelInstall', publish: 'ck_PutJCancel' },
}[scenarioName === 'C9FriendlyArea' ? 'C9AreaDamage' : scenarioName]
const areaFixture = ['C8NovaMotion', 'C9AreaDamage', 'C9FriendlyArea', 'C9LongFlight', 'C9AreaOverlap'].includes(scenarioName)
const areaAim = scenarioName === 'C10AreaAim'
const stockEconomyFixture = ['F6HallRecovery', 'F8DepletedExpansion', 'F9ExhaustedHome', 'F10DepletedGas', 'F11AddonRecovery'].includes(scenarioName)
const yardRecovery = scenarioName === 'F7YardRecovery'
const fixtureMinimum = mapFixture?.minSeconds ??
  (areaAim ? 60 : areaFixture ? 120 : scenarioName === 'F9ExhaustedHome' ? 210 : stockEconomyFixture ? 180 : yardRecovery ? 240 : 360)
if (mapFixture && !stagedBattle && (!installedVise || ready !== undefined || toEnd || !dummy || grant.some(Boolean) || seconds > 0 && seconds < fixtureMinimum)) {
  throw new Error(scenarioName + ' needs installed ViseAI, --dummy, no grants and at least ' + fixtureMinimum + ' seconds')
}
if (scenarioName === 'F4GasRecovery' && (modded || p1Race !== 'Terr' || dummyArmy.length > 0 ||
    disabledTactics.mask !== 0 || !/[/\\]Amphion\.SC2Map$/iu.test(base) || seconds < 900)) {
  throw new Error('F4GasRecovery needs stock Terran, Amphion, a passive opponent and at least 900 seconds')
}
if (scenarioName === 'F5GasCommitment' && (modded || installedViseTest || p1Race !== 'Terr' || dummyArmy.length > 0 ||
    disabledTactics.mask !== 0 || openingGoals.length > 0 || !/[/\\]Amphion\.SC2Map$/iu.test(base) || seconds < 360)) {
  throw new Error('F5GasCommitment needs stock Terran, Amphion, a passive opponent and at least 360 seconds')
}
if (stockEconomyFixture && (modded || installedViseTest || p1Race !== 'Terr' || opponentRace !== 'Prot' ||
    dummyArmy.length > 0 || disabledTactics.mask !== 0 || openingGoals.length > 0 ||
    !/[/\\]Amphion\.SC2Map$/iu.test(base) || seconds < fixtureMinimum)) {
  throw new Error(scenarioName + ' needs stock Terran, a passive Protoss, Amphion and at least ' + fixtureMinimum + ' seconds')
}
if (yardRecovery && (race !== 'Empire' || installedViseTest || p1Race !== 'Terr' || opponentRace !== 'Prot' ||
    dummyArmy.length > 0 || disabledTactics.mask !== 0 || openingGoals.length > 0 ||
    !/[/\\]Amphion\.SC2Map$/iu.test(base) || seconds < fixtureMinimum)) {
  throw new Error('F7YardRecovery needs Empire, a passive Protoss, Amphion and at least 240 seconds')
}
if (areaFixture && (modded || installedViseTest || p1Race !== 'Terr' || opponentRace !== 'Prot' ||
    dummyArmy.length > 0 || disabledTactics.mask !== 0 || openingGoals.length > 0 ||
    !/[/\\]Amphion\.SC2Map$/iu.test(base) || seconds < 120)) {
  throw new Error(scenarioName + ' needs stock Terran, a passive Protoss, Amphion and at least 120 seconds')
}
if (areaAim && (modded || installedViseTest || p1Race !== 'Prot' || opponentRace !== 'Terr' ||
    dummyArmy.length > 0 || disabledTactics.mask !== 0 || openingGoals.length > 0 ||
    !/[/\\]Amphion\.SC2Map$/iu.test(base) || seconds < fixtureMinimum)) {
  throw new Error('C10AreaAim needs stock Protoss, a passive Terran, Amphion and at least 60 seconds')
}
if (scenarioName === 'C9LongFlight') {
  fixtureCatalogXml = `<Catalog>
    <CMoverMissile id="FungalGrowthWeapon">
        <MotionPhases index="0" Speed="2" MaxSpeed="2"/>
    </CMoverMissile>
</Catalog>
`
}
if (scenarioName === 'J1Cancel' && (modded || !['Terr', 'Prot', 'Zerg'].includes(p1Race) ||
    dummyArmy.length > 0 || disabledTactics.mask !== 0 || !/[/\\]Newkirk\.SC2Map$/iu.test(base))) {
  throw new Error('J1Cancel needs the Newkirk base map and an unmodified stock ViseAI controller')
}
if (stagedBattle && (!installedVise || ready !== undefined || toEnd || dummy || grant.some(Boolean) ||
    dummyArmy.length > 0 || p1Race !== 'Terr' || opponentRace !== 'Terr' || modded || opponentMode !== 2 || seconds > 0 && seconds < 120)) {
  throw new Error(scenarioName + ' needs installed ViseAI, Terran versus Terran, opponent mode 2, no dummy or grants and at least 120 seconds')
}
if (scenarioName === 'C11AirLoss' && (installedViseTest || disabledTactics.mask !== 0 || !/[/\\]Amphion\.SC2Map$/iu.test(base))) {
  throw new Error('C11AirLoss needs Amphion with the ordinary ViseAI and its default tactics')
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
  // A map streamed to the caller must leave the generated source on disk alone.
  const config = installedVise ? undefined : out === '-' ? readRaceConfig() : writeRaceConfig()
  const configFile = join(here, '..', 'RaceConfig.galaxy')
  const parts = [...(installedVise ? [] : BUILD.map(name => join(here, '..', name))), join(here, 'PortCheckMap.galaxy')]
  script = '// Engine port check of the universal AI: generated, do not edit.\n'
  if (modded) script += `include "TriggerLibs/NativeLib"\n${libraries.map(name => `include "${name}"\n`).join('')}`
  for (const part of parts) {
    let text = part === configFile ? config : await readFile(part, 'utf8')
    if (mapFixture) {
      let fixture = (await readFile(join(here, mapFixture.file), 'utf8')).trim()
      if (scenarioName === 'C9FriendlyArea') {
        for (const [anchor, replacement] of [
          ['TechTreeUpgradeAddLevel(2, "PsiStormTech", 1);', 'TechTreeUpgradeAddLevel(1, "PsiStormTech", 1);'],
          ['"HighTemplar", c_unitCreateIgnoreBirth, 2, casterAt', '"HighTemplar", c_unitCreateIgnoreBirth, 1, casterAt'],
          ['TriggerAddEventPlayerEffectUsed(effect, 2, "PsiStormPersistent");',
            'TriggerAddEventPlayerEffectUsed(effect, 1, "PsiStormPersistent");'],
        ]) {
          if (fixture.split(anchor).length !== 2) throw new Error('C9FriendlyArea anchor changed: ' + anchor)
          fixture = fixture.replace(anchor, replacement)
        }
      }
      if (scenarioName === 'C9LongFlight') {
        fixture = fixture.replaceAll('\r\n', '\n')
        const flight = (await readFile(join(here, 'AreaLongFlight.galaxy'), 'utf8')).trim()
        for (const [anchor, replacement] of [
          ['bool ck_C9Observe(bool testConds, bool runActions) {', flight + '\n\n$&'],
          ['    ck_C9Sample(stage, tick);', '    ck_C9ObserveLateFlight(stage, tick);\n$&'],
          ['    int base;\n    for (i = 0; i < 3;', '    int base;\n    ck_Put(847, ck_C9LatePrediction);\n    for (i = 0; i < 3;'],
        ]) {
          if (fixture.split(anchor).length !== 2) throw new Error('C9LongFlight anchor changed: ' + anchor)
          fixture = fixture.replace(anchor, replacement)
        }
      }
      if (scenarioName === 'C9AreaOverlap') {
        fixture = fixture.replaceAll('\r\n', '\n')
        const overlap = (await readFile(join(here, 'AreaOverlap.galaxy'), 'utf8')).trim()
        for (const [anchor, replacement] of [
          ['void ck_C9TryCast(int stage, int tick) {', overlap + '\n\n$&'],
          ['        libCCAI_gf_AreaThreat("FixtureAirField", 2, null, ck_C9Centre, 0.0, ck_C9Radius(stage), 3.0, false);',
            '        ck_C9PlaceOverlap(libCCAI_port_UnitId(ck_C9Fighter));\n$&\n' +
            '        if (ck_C9OverlapStaged == 1) {\n' +
            '            libCCAI_gf_AreaThreat("FixtureOverlapField", 2, null, ck_C9OverlapCentre, 0.0, ck_C9OverlapRadius, 3.0, false);\n' +
            '        }'],
          ['    at = UnitGetPosition(ck_C9Fighter);', '$&\n    target = null;'],
          ['    if (ck_C9Dodge[stage] > 0 && (stage != 1 || ck_C9Impact[stage] == 0)) {',
            '    ck_C9WatchOverlap(stage, tick, at, target);\n$&'],
          ['    int base;\n    for (i = 0; i < 3;',
            '    int base;\n    ck_Put(847, ck_C9OverlapStaged);\n    ck_Put(848, ck_C9OverlapTarget);\n' +
            '    ck_Put(849, ck_C9OverlapClear);\n    for (i = 0; i < 3;'],
        ]) {
          if (fixture.split(anchor).length !== 2) throw new Error('C9AreaOverlap anchor changed: ' + anchor)
          fixture = fixture.replace(anchor, replacement)
        }
      }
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
      if (scenarioName === 'C6LocalMix') {
        for (const [anchor, replacement] of [
          ['front = ck_C6Site(ck_C6Front);', 'front = ck_C6Site(ck_C6Rear);'],
          ['int ck_C6LocalChoice;', 'int ck_C6LocalChoice;\nint ck_C6LocalGround;'],
          ['bool ck_C6Observe(bool testConds, bool runActions) {', `int ck_C6GroundAtRear() {
    int i;
    int tanks;
    unit seen;
    unitgroup local;
    local = libCCAI_port_VisibleEnemies(1, RegionCircle(ck_C6Site(ck_C6Rear), 20.0), 0, 0);
    tanks = 0;
    for (i = 1; i <= UnitGroupCount(local, c_unitCountAll); i += 1) {
        seen = UnitGroupUnit(local, i);
        if (UnitGetType(seen) == "SiegeTank" || UnitGetType(seen) == "SiegeTankSieged") { tanks += 1; }
    }
    return tanks;
}

bool ck_C6Observe(bool testConds, bool runActions) {`],
          ['    if (ck_C6FirstMixed == 0 && air > 0 && air * 2 < total) {', `    if (ck_C6FirstMixed == 0 && air > 0 && air * 2 < total &&
        ck_C6GroundAtRear() >= 4) {
        ck_C6LocalGround = ck_C6GroundAtRear();`],
          ['ck_Put(823, ck_B(ck_C6NewHall != null));', 'ck_Put(823, ck_B(ck_C6NewHall != null));\n    ck_Put(824, ck_C6LocalGround);'],
          ['PointWithOffsetPolar(front, 8.0, heading)', 'PointWithOffsetPolar(front, 14.0, heading)'],
          ['ck_C6GroundOrders += 1;', 'ck_C6GroundOrders += 1;\n            VisRevealArea(1, RegionCircle(at, 2.0), 90.0, false);'],
        ]) {
          if (fixture.split(anchor).length !== 2) throw new Error('C6LocalMix anchor changed: ' + anchor)
          fixture = fixture.replace(anchor, replacement)
        }
      }
      if (scenarioName === 'C6GuardGap') {
        const guardFixture = (await readFile(join(here, 'AirGuardGap.galaxy'), 'utf8')).trim()
        for (const [anchor, replacement] of [
          ['bool ck_C6Observe(bool testConds, bool runActions) {',
            guardFixture + '\n\nbool ck_C6Observe(bool testConds, bool runActions) {'],
          ['        ck_C6BeforeRaid = UnitGroup("MissileTurret"',
            '        ck_C6CreateGuard();\n        ck_C6BeforeRaid = UnitGroup("MissileTurret"'],
          ['    if (!ck_C6SecondWave', '    ck_C6ObserveGuardGap(now);\n    if (!ck_C6SecondWave'],
          ['    ck_Put(823, ck_B(ck_C6NewHall != null));',
            '    ck_Put(823, ck_B(ck_C6NewHall != null));\n    ck_Put(824, ck_C6GuardSamples * 1000 + ck_C6GuardGap);'],
        ]) {
          if (fixture.split(anchor).length !== 2) throw new Error('C6GuardGap anchor changed: ' + anchor)
          fixture = fixture.replace(anchor, () => replacement)
        }
      }
      if (airContactBudget) {
        const budgetFixture = (await readFile(join(here, 'AirBattleBudget.galaxy'), 'utf8')).trim()
        const hooks = [
          ['c_playerPropOperSetTo, 1500);', 'c_playerPropOperSetTo, ' + airContactBudget.minerals + ');'],
          ['c_playerPropOperSetTo, 1000);', 'c_playerPropOperSetTo, ' + airContactBudget.gas + ');'],
          ['bool ck_C1Sight(bool testConds, bool runActions) {',
            budgetFixture + '\n\nbool ck_C1Sight(bool testConds, bool runActions) {'],
          ['ck_C1Gas = libCCAI_port_Stock(1, 1);', 'ck_C1Gas = libCCAI_port_Stock(1, 1);\n            ck_BudgetObserveContact();'],
          ['void ck_PutC1() {', 'void ck_PutC1() {\n    ck_PutAirContactBudget();'],
        ]
        for (const [anchor, replacement] of hooks) {
          if (fixture.split(anchor).length !== 2) throw new Error('Air contact budget hook changed: ' + anchor)
          fixture = fixture.replace(anchor, () => replacement)
        }
      }
      const start = 'bool ck_Melee_Func(bool testConds, bool runActions) {'
      const publish = 'bool ck_CheckInstalled_Func(bool testConds, bool runActions) {\n    if (!runActions) { return true; }'
      text = text.replaceAll('\r\n', '\n')
      for (const [anchor, replacement] of [
        ['const int ck_TelemetryLimit = 811;', 'const int ck_TelemetryLimit = ' +
          (airContactBudget ? AIR_BATTLE_BUDGET_TELEMETRY_END : mapFixture.telemetryEnd ?? 825) + ';'],
        [start, fixture + '\n\n' + start],
        ...(mapFixture.setup ? [['    ck_Scenario();', '    ck_Scenario();\n    ' + mapFixture.setup + '();']] : []),
        ...(mapFixture.install ? [
          ['    MeleeInitAI();', '    MeleeInitAI();\n    ' + mapFixture.install + '();'],
        ] : []),
        ...(stagedBattle ? [
          ['    if (ck_OppMode == 2 && !ck_Dummy) {', `    if (ck_OppMode == 2 && !ck_Dummy && ck_ScnKind != ${SCENARIOS[scenarioName]}) {`],
        ] : []),
        ...(areaAim ? [
          ['    if (ck_Dummy) {\n        ck_DummyT =', `    if (ck_Dummy && ck_ScnKind != ${SCENARIOS.C10AreaAim}) {\n        ck_DummyT =`],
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
const macroSamples = "int ck_MacroSampleCount;\nint[180] ck_MacroSampleLoops;\nint[180] ck_MacroSampleOrders;\nbool ck_SampleMacro(bool testConds, bool runActions) {\n    if (!runActions || ck_Done || ck_MacroSampleCount >= 180) { return true; }\n    if (!libCCAI_port_MacroOrderTrace[1]) { return true; }\n    ck_MacroSampleLoops[ck_MacroSampleCount] = FixedToInt(GameGetMissionTime() * 16.0);\n    ck_MacroSampleOrders[ck_MacroSampleCount] = libCCAI_port_MacroAcceptedOrders[1];\n    ck_MacroSampleCount += 1;\n    return true;\n}\nvoid ck_PutMacroSamples() {\n    int i;\n    ck_Put(825, ck_MacroSampleCount);\n    for (i = 0; i < ck_MacroSampleCount; i += 1) {\n        ck_Put(826 + 2 * i, ck_MacroSampleLoops[i]);\n        ck_Put(827 + 2 * i, ck_MacroSampleOrders[i]);\n    }\n}"
if (process.argv.includes('--macro-order-trace')) {
  const start = '    MeleeInitAI();'
  if (!installedVise || script.split(start).length !== 2) throw new Error('Macro tracing needs a generated ViseAI melee map')
  script = script.replace(start, '    DataTableSetBool(true, "UniversalAI/MacroOrderTrace/1", true);\n' + start)
  if (!process.argv.includes('--to-end')) {
    if (mapFixture || seconds > 900) throw new Error('Macro sampling needs a regular diagnostic of at most 900 engine seconds')
    const check = 'bool ck_CheckInstalled_Func(bool testConds, bool runActions) {\n    if (!runActions) { return true; }'
    // Existing reports keep their map bytes when macro tracing is disabled.
    script = script.replaceAll('\r\n', '\n')
    const replacements = [
      ['const int ck_TelemetryLimit = 811;', 'const int ck_TelemetryLimit = 1186;'],
      [check, check + '\n    ck_PutMacroSamples();'],
      ['void InitMap() {', 'void InitMap() {\n    TriggerAddEventTimePeriodic(TriggerCreate("ck_SampleMacro"), 5.0, c_timeGame);'],
    ]
    for (const [anchor, replacement] of replacements) {
      if (script.split(anchor).length !== 2) throw new Error('Macro sampling anchor changed: ' + anchor)
      script = script.replace(anchor, replacement)
    }
    script = script.replace(check, macroSamples + '\n\n' + check)
  }
}
for (const [flag, file, install] of [
  ['--army-mix-trace', 'ArmyMixTrace.galaxy', 'ck_InstallMixTrace'],
  ['--army-aim-trace', 'ArmyAimTrace.galaxy', 'ck_InstallAimTrace'],
]) {
  if (!process.argv.includes(flag)) continue
  const init = 'void InitMap() {'
  if (!installedVise || !toEnd || ready !== undefined || keepScript || script.split(init).length !== 2) {
    throw new Error(flag + ' needs a generated ViseAI match to the end')
  }
  const trace = await readFile(join(here, file), 'utf8')
  script = script.replace(init, () => trace + '\n' + init + '\n    ' + install + '();')
}
if (installedVise) script = script.replaceAll('libCCAI_', 'libVISE_')
if (process.argv.includes(VISE_EXECUTION_FLAG)) {
  if (!installedVise || installedViseTest || !toEnd || ready !== undefined || keepScript ||
      scenarioName || dummy || grant.some(Boolean) || disabledTactics.mask ||
      fixtureCatalog !== undefined || fixtureCatalogXml !== undefined) {
    throw new Error(VISE_EXECUTION_FLAG + ' requires a generated ordinary ViseAI match with standard rules')
  }
  script = addViseExecutionProof(script)
  fixtureCatalogXml = VISE_EXECUTION_CATALOG
}
const { bytes, mapScript, fileCount } = await packPortCheckMap(base, { script: keepScript ? undefined : script, dependencies, fixtureCatalog, fixtureCatalogXml })
if (out === '-') {
  process.stdout.write(bytes)
} else {
  await mkdir(dirname(out), { recursive: true })
  await writeFile(out, bytes)
  if (!process.argv.includes('--no-script-sidecar')) await writeFile(`${out}.MapScript.galaxy`, mapScript)
  console.log(JSON.stringify({ out, base, race, dependencies, libraries, files: fileCount, scriptBytes: mapScript.length, fixtureCatalogXml, sha256: createHash('sha256').update(bytes).digest('hex') }))
}
