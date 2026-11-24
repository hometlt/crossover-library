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
import { openMpqReader } from 'file:///C:/MODDING/modkit-extensions-blizzard/mpq/src/mpq/codec.js'
import { encodeFreshMpqCooperative } from 'file:///C:/MODDING/modkit-extensions-blizzard/mpq/src/mpq/fresh-writer.js'
import { writeRaceConfig } from './race-config.mjs'
import { parseDocumentHeader, writeDocumentHeader } from 'file:///C:/MODDING/modkit-extensions-blizzard/starcraft2/dist/modules/mod/codecs/document-metadata/core/document-header.js'

const here = dirname(fileURLToPath(import.meta.url))
// The order the game build includes the AI in.
export const BUILD = ['PortRoles.galaxy', 'EnginePortSC2.galaxy', 'MapSites.galaxy', 'MapAreas.galaxy', 'MapRoutes.galaxy', 'UnitModel.galaxy', 'Economy.galaxy', 'Army.galaxy', 'RaceConfig.galaxy', 'races/zerg/units/ZergQueens.galaxy', 'races/zerg/units/ZergCreep.galaxy', 'races/zerg/units/ZergOverlords.galaxy', 'races/protoss/units/ProtossWarp.galaxy', 'races/protoss/units/ProxyPylon.galaxy', 'races/terran/units/StructureLift.galaxy', 'races/terran/units/OrbitalCommand.galaxy', 'races/terran/units/Stimpack.galaxy', 'races/terran/units/Repairers.galaxy', 'races/terran/units/Defences.galaxy', 'tactics/WorkerDefence.galaxy', 'tactics/Upgrades.galaxy', 'tactics/Forms.galaxy', 'tactics/Casters.galaxy', 'tactics/Addons.galaxy', 'tactics/Strike.galaxy', 'tactics/Raids.galaxy', 'tactics/Focus.galaxy', 'tactics/HighGround.galaxy', 'tactics/Drops.galaxy', 'tactics/Ferry.galaxy', 'tactics/Surrender.galaxy', 'tactics/Cloak.galaxy', 'tactics/Hold.galaxy', 'tactics/Siege.galaxy', 'tactics/Unflag.galaxy', 'tactics/Overlay.galaxy', 'tactics/Turrets.galaxy', 'tactics/Paths.galaxy', 'races/Races.galaxy']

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
const SCENARIOS = { H1: 1, H2: 2, H3: 3, H4: 4, I1: 11, I2: 12, I3: 13, I4: 14, J1: 21, J2: 22, J5: 25 }
const scenarioName = option('scenario')[0] ?? ''
if (scenarioName !== '' && SCENARIOS[scenarioName] === undefined) throw new Error(`unknown scenario ${scenarioName}; known: ${Object.keys(SCENARIOS).join(', ')}`)
// --grant=<minerals>:<gas>:<period>: resources for player 1 every period game seconds (scenario B).
const grant = (option('grant')[0] ?? '0:0:0').split(':').map(Number)
if (grant.length !== 3 || grant.some(value => !Number.isInteger(value) || value < 0)) throw new Error('--grant=<minerals>:<gas>:<period>, whole numbers')
// --dummy-army=<unit type>:<count>,...: the dummy's army for scenario C (put down by its start at 60 s, invulnerable).
const dummyArmy = (option('dummy-army')[0] ?? '').split(',').filter(Boolean).map(pair => pair.split(':'))
if (dummyArmy.some(([type, count]) => !/^[A-Za-z0-9_]+$/u.test(type ?? '') || !/^[0-9]+$/u.test(count ?? ''))) throw new Error('--dummy-army=<unit type>:<count>,...')
const scenario = (await readFile(join(here, 'Scenarios.galaxy'), 'utf8')).replace('const int ck_ScnKind = 0;', `const int ck_ScnKind = ${SCENARIOS[scenarioName] ?? 0};`).replace('bool ck_Dummy = false;', `bool ck_Dummy = ${dummy};`)
  .replace('const int ck_GrantMinerals = 0;', `const int ck_GrantMinerals = ${grant[0]};`).replace('const int ck_GrantGas = 0;', `const int ck_GrantGas = ${grant[1]};`).replace('const int ck_GrantPeriod = 0;', `const int ck_GrantPeriod = ${grant[2]};`)
  .replace('void ck_DummyArmy() {\n}', `void ck_DummyArmy() {\n${dummyArmy.map(([type, count]) => `    ck_DummySpawn("${type}", ${Number(count)});\n`).join('')}}`)
// --observer / --p1-race=Terr|Zerg|Prot: both players are computers' slots, see PortCheckPrelude.galaxy.
const probe = Number(option('probe')[0] ?? '0')
const observer = process.argv.includes('--observer'), p1Race = option('p1-race')[0] ?? ''
if (!/^[A-Za-z0-9_]*$/u.test(p1Race)) throw new Error('bad player 1 race')
if (!/^[A-Za-z0-9_]*$/u.test(opponentRace) || !Number.isInteger(opponentDifficulty) || opponentDifficulty < 0 || opponentDifficulty > 10) throw new Error('bad opponent race or difficulty')
if (!/^[A-Za-z0-9_]*$/u.test(race) || libraries.some(name => !/^Lib[A-Za-z0-9]+$/u.test(name))) throw new Error('race and library names are plain identifiers')
const modded = race !== '' || libraries.length > 0
// The faction prelude: the stock one, or the mod's libraries and the race to start as.
const preludeRaw = modded
  ? `const string ck_Race = "${race}";\nconst string ck_OppRace = "";\nconst int ck_OppDifficulty = 0;\nbool ck_OppSet = false;\nint ck_OppMode = 1;\nbool ck_ToEnd = false;\nbool ck_Observer = false;\nint ck_Probe = 0;\nconst string ck_P1Race = "";\nvoid ck_InitLibs() {\n    libNtve_InitLib();\n${libraries.map(name => `    lib${name.slice(3)}_InitLib();\n`).join('')}}\n`
  : await readFile(join(here, 'PortCheckPrelude.galaxy'), 'utf8')
const prelude = preludeRaw.replace('const string ck_OppRace = "";', `const string ck_OppRace = "${opponentRace}";`).replace('const int ck_OppDifficulty = 0;', `const int ck_OppDifficulty = ${opponentDifficulty};`).replace('bool ck_ToEnd = false;', `bool ck_ToEnd = ${toEnd};`).replace('bool ck_OppSet = false;', `bool ck_OppSet = ${opponentSet};`).replace('int ck_OppMode = 1;', `int ck_OppMode = ${opponentMode};`).replace('bool ck_Observer = false;', `bool ck_Observer = ${observer};`).replace('int ck_Probe = 0;', `int ck_Probe = ${probe};`).replace('const string ck_P1Race = "";', `const string ck_P1Race = "${p1Race}";`)
// RaceConfig.galaxy is compiled from race-config.json on every build, so an edit of the json is never missed.
writeRaceConfig()
const parts = [...BUILD.map(name => join(here, '..', name)), join(here, 'PortCheckMap.galaxy')]
let script = '// Engine port check of the universal AI: generated, do not edit.\n'
const ready = option('script')[0]
if (modded) script += `include "TriggerLibs/NativeLib"\n${libraries.map(name => `include "${name}"\n`).join('')}`
for (const part of parts) {
  const text = await readFile(part, 'utf8')
  // The engine silently drops a script that starts with a byte order mark.
  if (text.charCodeAt(0) === 0xfeff) throw new Error(`${part} starts with a byte order mark`)
  if (part.endsWith('PortCheckMap.galaxy')) script += `// ---- faction prelude ----\n${prelude}\n// ---- Scenarios.galaxy ----\n${scenario}\n`
  const body = seconds > 0 && part.endsWith('PortCheckMap.galaxy')
    ? text.replace('const int ck_EconomySeconds = 420;', `const int ck_EconomySeconds = ${seconds};`).replace('const fixed ck_Deadline = 600.0;', `const fixed ck_Deadline = ${seconds + 180}.0;`)
    : text
  script += `// ---- ${part.split(/[\\/]/u).pop()} ----\n${body}\n`
}
if (ready !== undefined) script = await readFile(ready, 'utf8')
const reader = await openMpqReader(new Uint8Array(await readFile(base)), { maxArchiveBytes: 256 << 20, maxEntries: 10000, maxEntryBytes: 128 << 20 })
const files = []
try {
  for (const entry of reader.entries) {
    if (entry.hidden) continue
    const path = entry.path.split('\\').join('/')
    let bytes = path.toLowerCase() === 'mapscript.galaxy' && !keepScript ? new TextEncoder().encode(script) : await reader.read(entry.id)
    if (path.toLowerCase() === 'documentinfo' && dependencies.length > 0) {
      const text = new TextDecoder().decode(bytes)
      if (!text.includes('</Dependencies>')) throw new Error('the base map has no dependency list')
      bytes = new TextEncoder().encode(text.replace('</Dependencies>', `${dependencies.map(value => `    <Value>${value}</Value>\n    `).join('')}</Dependencies>`))
    }
    // The game takes a map's dependencies from the binary DocumentHeader; DocumentInfo is the
    // editor's copy. Both are kept in step.
    if (path.toLowerCase() === 'documentheader' && dependencies.length > 0) {
      const header = parseDocumentHeader(bytes)
      bytes = writeDocumentHeader({ ...header, dependencies: [...header.dependencies, ...dependencies] })
    }
    files.push({ path, bytes })
  }
} finally { reader.dispose() }
if (!files.some(file => file.path.toLowerCase() === 'mapscript.galaxy')) throw new Error('the base map has no MapScript.galaxy')
const bytes = await encodeFreshMpqCooperative(files, 256 << 20)
await mkdir(dirname(out), { recursive: true })
await writeFile(out, bytes)
await writeFile(`${out}.MapScript.galaxy`, script)
console.log(JSON.stringify({ out, base, race, dependencies, libraries, files: files.length, scriptBytes: script.length, sha256: createHash('sha256').update(bytes).digest('hex') }))
