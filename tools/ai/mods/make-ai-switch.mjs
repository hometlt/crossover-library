// Builds UniversalAISwitch.SC2Mod: the computer script that lets a map choose, player by player,
// who plays a computer: the game's own melee AI (any stock race, whatever race the map script gave
// the player with PlayerSetRace), the universal AI of the map script, or a custom AI.
//
// The idea is the All Races AI mod's (all-races-pvp-2/AllRaces2-AI.SC2Mod): its Computer.galaxy
// includes every race's AI under renamed entry points ("...Legacy") and its own AIMelee<race>
// switches by player (aiType) and race. That mod also carries its own races and AI, which need the
// whole All Races chain (AllRaces2-Data and nine faction mods): alone it kills a map's script (the
// computer script is compiled into the map's one script, so its errors are the map's). This mod
// keeps only the switch, over the game's own files:
//
//   TriggerLibs/Computer.galaxy  the stock framework, the three stock races, the switch;
//   TriggerLibs/<Race>/<Race>.galaxy  the stock race file (void.sc2mod) with its six entry points
//     renamed ...Native; the game includes this path for a lobby race, a file is read once;
//   TriggerLibs/switch.galaxy  AIMelee<race> and the other entry points the game calls, by mode;
//   TriggerLibs/custom.galaxy  stubs a custom AI mod overrides (a later dependency's file wins).
//
// The mode of a player is a data table entry the map script sets before MeleeInitAI (the map and
// the computer script share one script, so no names are needed across):
//   DataTableSetInt(true, "UniversalAI/Mode/" + IntToString(player), mode)
//   1 (or none) the game's AI; 2 off: the computer does nothing, the map script's AI plays it;
//   3 the custom AI (custom.galaxy).
//
//   node make-ai-switch.mjs [<out dir>] [--stock=<void.sc2mod TriggerLibs>]
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { Scanner, SyntaxKind } from 'file:///C:/MODDING/modkit-extensions-blizzard/starcraft2/dist/modules/galaxy/language-core/index.js'
import { writeDocumentHeader } from 'file:///C:/MODDING/modkit-extensions-blizzard/starcraft2/dist/modules/mod/codecs/document-metadata/core/document-header.js'

const here = path.dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)
// --vise: build ViseAI.SC2Mod instead: the same switch, with the universal AI engine (tools/ai) as the custom AI that plays every
// computer whose mode is not set (the default mode of a melee computer is 3 there), into crossover-library/mods.
// --vise-test: ViseAITest.SC2Mod beside this script, a computer of any race (stock too) with no mode set is played by the universal AI: a test of the
// engine on stock races and a migration fixture with no embedded custom race profiles.
const viseTest = args.includes('--vise-test')
const vise = args.includes('--vise') || viseTest
const viseData = args.includes('--vise-data')
// Migration build: rely on external UserData for every custom race correction.
const requestedStockConfigOnly = args.includes('--stock-config-only')
const stockConfigOnly = viseTest || requestedStockConfigOnly
const outputRoot = args.find(argument => !argument.startsWith('--'))
if (requestedStockConfigOnly && (!vise || (!viseTest && !outputRoot))) throw new Error('--stock-config-only needs --vise with an explicit output directory or --vise-test')
if (viseData && vise) throw new Error('Build the schema and the AI separately')
const out = path.join(outputRoot ?? (viseData || (vise && !viseTest) ? path.resolve(here, '..', '..', '..', 'mods') : here), viseData ? 'ViseAIData.SC2Mod' : viseTest ? 'ViseAITest.SC2Mod' : vise ? 'ViseAI.SC2Mod' : 'UniversalAISwitch.SC2Mod')
const stock = args.find(argument => argument.startsWith('--stock='))?.slice(8) ?? 'C:/MODDING/references/SC2GameData/mods/void.sc2mod/base.sc2data/TriggerLibs'
const DEPENDENCY = 'bnet:Void (Mod)/0.0/999,file:Mods/Void.SC2Mod'
const RACES = [['Terran', 'Terr'], ['Zerg', 'Zerg'], ['Protoss', 'Prot']]
const ENTRIES = ['DebugCallback', 'AINewUnit', 'AIGetScout', 'AIEarlyDefScout', 'AIWaveThink', 'AIMelee']
// Source comments may cite faction-specific regressions. Keep them out of race-neutral packages.
function stripGalaxyComments(text) {
  const scanner = new Scanner()
  scanner.setText(text)
  const parts = []
  let cursor = 0
  for (let token = scanner.scan(); token !== SyntaxKind.EndOfFileToken; token = scanner.scan()) {
    if (token !== SyntaxKind.SingleLineCommentTrivia) continue
    const start = scanner.getTokenPos()
    parts.push(text.slice(cursor, start))
    cursor = start + scanner.getTokenText().length
  }
  parts.push(text.slice(cursor))
  return parts.join('')
}

const file = (name, text) => {
  const target = path.join(out, name)
  mkdirSync(path.dirname(target), { recursive: true })
  writeFileSync(target, stockConfigOnly && name.endsWith('.galaxy') ? stripGalaxyComments(text) : text)
}

file('ComponentList.SC2Components', `<?xml version="1.0" encoding="utf-8"?>
<Components>
    <DataComponent Type="info">DocumentInfo</DataComponent>
${viseData || vise ? '    <DataComponent Type="gada">GameData</DataComponent>\n' : ''}</Components>
`)
file('DocumentInfo', `<?xml version="1.0" encoding="utf-8"?>
<DocInfo>
    <Dependencies>
        <Value>${DEPENDENCY}</Value>
    </Dependencies>
</DocInfo>
`)
writeFileSync(path.join(out, 'DocumentHeader'), writeDocumentHeader({
  magic: 'H2CS', unknown1: 8, unknown2: 21298, flags: 1281, headerSize: 3584, timestamp1: 93333, timestamp2: 93333,
  unknown3: 2, hash1: 1240127887, hash2: 1240127887, reserved: new Uint8Array(8),
  dependencies: [DEPENDENCY],
  entries: [{ key: 'DocInfo/Name', type: 'SUne', value: viseData ? 'Vise AI Data' : vise ? 'Vise AI' : 'Universal AI Switch' }, { key: 'DocInfo/DescLong', type: 'SUne', value: viseData ? 'User data schema for Vise AI melee profiles.' : vise ? 'The universal AI for any map or mod: it plays the computer players of any race (a stock race or the own race of a mod).' : 'Per player: the game AI of any stock race, the map script AI, or a custom AI.' }],
}))

if (viseData) {
  file('Base.SC2Data/GameData.xml', '<Includes>\n    <Catalog path="GameData/UniversalAI.xml" />\n</Includes>\n')
  file('Base.SC2Data/GameData/UniversalAI.xml', readFileSync(path.join(here, '..', 'UniversalAI.UserData.xml'), 'utf8'))
  console.log(`written ${out}`)
  process.exit(0)
}

if (vise) {
  // The faction can test this catalog entry before looking up a runtime trigger by name.
  file('Base.SC2Data/GameData.xml', '<Includes>\n    <Catalog path="GameData/ViseAIMeleeBridge.xml" />\n</Includes>\n')
  file('Base.SC2Data/GameData/ViseAIMeleeBridge.xml', '<Catalog>\n    <CUser id="ViseAIMeleeBridgeV1">\n        <Fields index="0" Id="Version" Type="Int" Count="1"/>\n    </CUser>\n</Catalog>\n')
}

file('Base.SC2Data/TriggerLibs/Computer.galaxy', `//==================================================================================================
//  Computer script of the Universal AI Switch (generated by make-ai-switch.mjs): the stock
//  framework, the melee AI of every stock race (entry points renamed ...Native), the switch.
//==================================================================================================
include "TriggerLibs/DebugAI"
include "TriggerLibs/RequirementsAI"
include "TriggerLibs/BuildAI"
include "TriggerLibs/SharedAI"
include "TriggerLibs/Tactical/TacticalAI"
include "TriggerLibs/CampaignAI"
include "TriggerLibs/MeleeAI"
${RACES.map(([name]) => `include "TriggerLibs/${name}/${name}"`).join('\n')}
${vise ? 'include "TriggerLibs/Vise/Vise"\n' : ''}include "TriggerLibs/custom"
include "TriggerLibs/switch"
`)

// The stock race files, entry points renamed.
const entry = new RegExp(`\\b(${ENTRIES.join('|')})(Terr|Zerg|Prot)\\b`, 'gu')
for (const [name] of RACES) {
  const text = readFileSync(path.join(stock, name, `${name}.galaxy`), 'utf8')
  const renamed = text.replace(entry, '$1$2Native')
  file(`Base.SC2Data/TriggerLibs/${name}/${name}.galaxy`, `// The stock ${name} melee AI (void.sc2mod), its entry points renamed ...Native: switch.galaxy
// defines the ones the game calls. Generated by make-ai-switch.mjs.\n${renamed}`)
}

file('Base.SC2Data/TriggerLibs/custom.galaxy', `//==================================================================================================
//  A custom AI: a mod that depends on this one overrides this file. Mode 3 players get these calls
//  instead of the game's AI; as they are, they do nothing (like mode 2).
//==================================================================================================
void UniversalAICustomDebug (int player) { }
void UniversalAICustomNewUnit (int player, unit u) { }
unit UniversalAICustomScout (int player, int index, unit prev, bool allowWorkers) { return null; }
unit UniversalAICustomEarlyScout (int player, unit prev, bool allowWorkers) { return null; }
void UniversalAICustomWaveThink (int player, wave w, int type) { }
${vise ? 'void UniversalAICustomMelee (int player) { libVISE_Start(player); }' : 'void UniversalAICustomMelee (int player) { }'}
`)

// ViseAI: a computer of a stock race (Terran, Protoss, Zerg) that starts its melee AI with no mode set is played by the game's own AI (mode 1);
// a computer of any other race (a mod's own) by the universal AI (mode 3). A map sets the mode itself to choose otherwise.
const modeOf = name => vise && name === 'AIMelee' ? 'UniversalAIMeleeMode' : 'UniversalAIMode'
const call = (name, race, signature, args, custom, returns) => `${signature.replace('$', `${name}${race}`)} {
    int mode = ${modeOf(name)}(player);
    UniversalAICount("${name}", player);
    if (mode == 2) { ${returns ? 'return null;' : 'return;'} }
    if (mode == 3) { ${returns ? 'return ' : ''}${custom}(${args});${returns ? '' : ' return;'} }
    ${returns ? 'return ' : ''}${name}${race}Native(${args});
}`
// The legacy switch keeps its explicit race entries for map harnesses.
// ViseAI uses the engine's unsuffixed fallback and never scans installed mods.
function legacyRaceEntries() {
  if (vise) return { EXTRA: [], NATIVE: new Map() }
  const racesArg = args.find(argument => argument.startsWith('--races='))?.slice(8)
  const modRaces = 'F:/GAMES/Blizzard/StarCraft II/Mods/crossover-tiberium/mods/tib-data.SC2Mod/Base.SC2Data/GameData/RaceData.xml'
  // Every race id the mods installed beside the game define (tib-data, the All Races factions, factions.json): a Random opponent may get any of them.
  const raceIdsIn = file => [...readFileSync(file, 'utf8').matchAll(/<CRace id="([A-Za-z0-9_]+)"/gu)].map(match => match[1])
  const walkXml = directory => existsSync(directory) ? readdirSync(directory, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? walkXml(path.join(directory, entry.name)) : entry.name.toLowerCase().endsWith('.xml') ? [path.join(directory, entry.name)] : []) : []
  const modsRoot = 'F:/GAMES/Blizzard/StarCraft II/Mods'
  // The All Races mods: Mods/allraces-factions before, Mods/crossover-allraces/mods now.
  const allRacesDirs = ['allraces-factions', 'crossover-allraces/mods'].map(name => path.join(modsRoot, name)).filter(directory => existsSync(directory))
  const allRacesMods = allRacesDirs.flatMap(directory => readdirSync(directory).filter(name => name.toLowerCase().endsWith('.sc2mod')).map(name => path.join(directory, name)))
  const scanned = allRacesMods.flatMap(directory => walkXml(path.join(directory, 'Base.SC2Data/GameData')).flatMap(raceIdsIn))
  const listed = existsSync(path.join(here, '../game/factions.json')) ? Object.values(JSON.parse(readFileSync(path.join(here, '../game/factions.json'), 'utf8')).factions).map(faction => faction.race).filter(Boolean) : []
  const EXTRA = racesArg !== undefined ? racesArg.split(',').filter(Boolean) : [...new Set([...(existsSync(modRaces) ? raceIdsIn(modRaces) : []), ...scanned, ...listed])].filter(id => !RACES.some(([, stock]) => stock === id) && id !== 'Terran' && /^[A-Za-z][A-Za-z0-9]*$/u.test(id))
  // A race whose own mod brings its AI (Scion: TriggerLibs/Keiron/Keiron.galaxy, included by the mod's own MeleeAI.galaxy) defines its entry
  // points itself: the switch defining them too made the map script fail to compile (Keiron, Genetron, Xayid never ran). Such a race gets a
  // copy of its AI file with the entry points renamed ...Native and the switch beside them; the copy has the file's path, so it is read in place
  // of the mod's own (a later dependency wins) and only where that mod is loaded. Mode 1 or none is then the race's own AI (the native one).
  const walkGalaxy = directory => existsSync(directory) ? readdirSync(directory, { withFileTypes: true }).flatMap(entry => entry.isDirectory() ? walkGalaxy(path.join(directory, entry.name)) : entry.name.toLowerCase().endsWith('.galaxy') ? [path.join(directory, entry.name)] : []) : []
  const NATIVE = new Map()
  for (const modDir of new Set(allRacesMods)) {
    // Native means the race's own mod: the AI file and the race (CRace) in the same mod. An AI-only mod (All Races' AllRaces2-AI) and the
    // switch's own outputs (UniversalAISwitch, ViseAI: their files are renamed ...Native) do not count.
    if (/^(UniversalAISwitch|ViseAI.*)\.sc2mod$/iu.test(path.basename(modDir))) continue
    const ownRaces = new Set(walkXml(path.join(modDir, 'Base.SC2Data', 'GameData')).flatMap(raceIdsIn))
    if (ownRaces.size === 0) continue
    const libs = path.join(modDir, 'Base.SC2Data', 'TriggerLibs')
    for (const galaxy of walkGalaxy(libs)) {
      if (path.dirname(galaxy) === libs) continue
      const text = readFileSync(galaxy, 'utf8')
      for (const match of text.matchAll(/^void AIMelee([A-Za-z][A-Za-z0-9]*) \(int player\) \{/gmu)) {
        const race = match[1]
        if (!ownRaces.has(race) || RACES.some(([, stock]) => stock === race) || NATIVE.has(race)) continue
        NATIVE.set(race, { relative: path.relative(path.join(modDir, 'Base.SC2Data'), galaxy).replaceAll('\\', '/'), text, mod: path.basename(modDir) })
      }
    }
  }
  return { EXTRA, NATIVE }
}
const { EXTRA, NATIVE } = legacyRaceEntries()
const callAs = (name, race, signature, args, custom, returns) => `${signature.replace('$', `${name}${race}`)} {
    int mode = ${modeOf(name)}(player);
    string stock = PlayerRace(player);
    UniversalAICount("${name}", player);
${race === '' ? `    UniversalAICount("${name}Generic", player);\n` : ''}    if (mode == 2) { ${returns ? 'return null;' : 'return;'} }
    if (mode == 3) { ${returns ? 'return ' : ''}${custom}(${args});${returns ? '' : ' return;'} }
    if (stock == "Zerg") { ${returns ? 'return ' : ''}${name}ZergNative(${args});${returns ? '' : ' return;'} }
    if (stock == "Prot") { ${returns ? 'return ' : ''}${name}ProtNative(${args});${returns ? '' : ' return;'} }
    ${returns ? 'return ' : ''}${name}TerrNative(${args});
}`
const SIGNATURES = [
  ['DebugCallback', 'void $ (int player)', 'player', 'UniversalAICustomDebug', false],
  ['AINewUnit', 'void $ (int player, unit u)', 'player, u', 'UniversalAICustomNewUnit', false],
  ['AIGetScout', 'unit $ (int player, int index, unit prev, bool allowWorkers)', 'player, index, prev, allowWorkers', 'UniversalAICustomScout', true],
  ['AIEarlyDefScout', 'unit $ (int player, unit prev, bool allowWorkers)', 'player, prev, allowWorkers', 'UniversalAICustomEarlyScout', true],
  ['AIWaveThink', 'void $ (int player, wave w, int type)', 'player, w, type', 'UniversalAICustomWaveThink', false],
  ['AIMelee', 'void $ (int player)', 'player', 'UniversalAICustomMelee', false],
]
file('Base.SC2Data/TriggerLibs/switch.galaxy', `//==================================================================================================
//  The switch: the entry points the game calls for a computer of a stock race, by the player's
//  mode (DataTable "UniversalAI/Mode/<player>": 1 or none the game's AI, 2 off, 3 custom).
//  ViseAI also exposes unsuffixed entry points and an optional bridge for existing race scripts.
//==================================================================================================
int UniversalAIMode (int player) {
    string key = "UniversalAI/Mode/" + IntToString(player);
    if (!DataTableValueExists(true, key)) { return 1; }
    return DataTableGetInt(true, key);
}
${vise ? `// ViseAI: the mode of a computer that starts its melee AI with none set: 1 (the game's AI) for a stock race, 3 (the universal AI) for any other;
// the choice is kept for the rest of the game.
int UniversalAIMeleeMode (int player) {
    string key = "UniversalAI/Mode/" + IntToString(player);
    string race = PlayerRace(player);
    if (!DataTableValueExists(true, key)) {
        if (${viseTest ? "false" : 'race == "Terr" || race == "Zerg" || race == "Prot"'}) { DataTableSetInt(true, key, 1); return 1; }
        DataTableSetInt(true, key, 3);
        return 3;
    }
    return DataTableGetInt(true, key);
}` : ''}
// A probe for the tests: how often the game called each entry point, by player (read from the map script).
void UniversalAICount (string entry, int player) {
    string key = "UniversalAI/Calls/" + entry + "/" + IntToString(player);
    DataTableSetInt(true, key, DataTableGetInt(true, key) + 1);
    // The state of the game AI's own machine after the calls so far (Init, Open, Mid, Late: where a stalled AI stands).
    if (entry == "AIMelee") { DataTableSetInt(true, "UniversalAI/State/" + IntToString(player), AIState(player, e_mainState)); }
}
${vise ? `// A race script that already defines a suffixed melee entry can use this synchronous handoff.
bool libVISE_RaceEntry_Func (bool testConds, bool runActions) {
    int player;
    int mode;
    if (!runActions) { return true; }
    player = DataTableGetInt(true, "UniversalAI/NativeMelee/Player");
    DataTableValueRemove(true, "UniversalAI/NativeMelee/Player");
    if (player < 1 || player > 15) { return true; }
    mode = UniversalAIMeleeMode(player);
    if (mode == 3) {
        UniversalAICount("AIMelee", player);
        UniversalAICount("AIMeleeNativeBridge", player);
        UniversalAICustomMelee(player);
    }
    DataTableSetInt(true, "UniversalAI/NativeMelee/Result/" + IntToString(player), mode);
    return true;
}` : ''}
${RACES.map(([, race]) => SIGNATURES.map(([name, signature, args, custom, returns]) => callAs(name, race, signature, args, custom, returns)).join('\n')).join('\n')}
${(vise ? [''] : EXTRA.filter(race => !NATIVE.has(race))).map(race => SIGNATURES.map(([name, signature, args, custom, returns]) => callAs(name, race, signature, args, custom, returns)).join('\n')).join('\n')}
`)
// ViseAI: the engine, the sources of tools/ai in the order of the game build, its prefix libCCAI_ renamed libVISE_ (the mod may sit beside the
// CAI libraries of another mod) and its race start events renamed VISE START (the driver sends them, so the AI never wakes a faction's own
// triggers); the driver (libVISE_Start) is the one thing written here.
if (vise) {
  const source = path.resolve(here, '..')
  const list = readFileSync(path.join(source, 'game/build-port-check-map.mjs'), 'utf8').match(/export const BUILD = \[([^\]]*)\]/u)[1].split(',').map(name => name.trim().slice(1, -1))
  const { readRaceConfig } = await import(pathToFileURL(path.join(source, 'game/race-config.mjs')).href)
  const raceConfig = readRaceConfig(stockConfigOnly ? RACES.map(([, id]) => id) : undefined)
  const names = list.map(name => path.basename(name))
  if (new Set(names).size !== names.length) throw new Error('two sources of the build share a file name')
  for (const name of list) {
    const script = name === 'RaceConfig.galaxy' ? raceConfig : readFileSync(path.join(source, name), 'utf8')
    file(`Base.SC2Data/TriggerLibs/Vise/${path.basename(name)}`, script.replaceAll('libCCAI_', 'libVISE_').replaceAll('"CCAI.', '"VISE.').replaceAll('"GAME START ', '"VISE START '))
  }
  file('Base.SC2Data/TriggerLibs/Vise/ViseDriver.galaxy', readFileSync(path.join(here, 'ViseDriver.galaxy'), 'utf8'))
  file('Base.SC2Data/TriggerLibs/Vise/Vise.galaxy', `// The universal AI (generated by make-ai-switch.mjs --vise from tools/ai): the engine in the order of the game build, then the driver.
${[...names, 'ViseDriver.galaxy'].map(name => `include "TriggerLibs/Vise/${name.replace(/\.galaxy$/u, '')}"`).join('\n')}
`)
}
const NATIVE_PROTOTYPES = [
  'int UniversalAIMode (int player);',
  ...(vise ? ['int UniversalAIMeleeMode (int player);'] : []),
  'void UniversalAICount (string entry, int player);',
  'void UniversalAICustomDebug (int player);',
  'void UniversalAICustomNewUnit (int player, unit u);',
  'unit UniversalAICustomScout (int player, int index, unit prev, bool allowWorkers);',
  'unit UniversalAICustomEarlyScout (int player, unit prev, bool allowWorkers);',
  'void UniversalAICustomWaveThink (int player, wave w, int type);',
  'void UniversalAICustomMelee (int player);',
].join('\n')
for (const [race, native] of NATIVE) {
  const renamed = native.text.replace(new RegExp(`\\b(${ENTRIES.join('|')})(${race})\\b`, 'gu'), '$1$2Native')
  const switches = SIGNATURES.filter(([name]) => new RegExp(`\\b${name}${race}Native\\b`, 'u').test(renamed))
    .map(([name, signature, args, custom, returns]) => call(name, race, signature, args, custom, returns)).join('\n')
  file(`Base.SC2Data/${native.relative}`, `// The ${race} AI of ${native.mod}, its entry points renamed ...Native, and the switch of this race (mode 1 or none: this AI, the race's
// own; 2: the map script's AI; 3: the custom AI). Generated by make-ai-switch.mjs.
${NATIVE_PROTOTYPES}
${renamed}
${switches}
`)
}
console.log(`written ${out}; races with their own AI: ${[...NATIVE.keys()].join(', ') || 'none'}`)
