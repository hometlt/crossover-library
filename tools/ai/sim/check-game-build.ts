/**
 * Offline check of the game build of the AI: the engine port over StarCraft II natives plus the
 * core, parsed and checked against the game's own TriggerLibs (natives.galaxy and the GameData
 * constants). Catches what the engine would refuse at load: syntax errors, unknown names, calls
 * with the wrong number or types of arguments. It does not run anything: what the natives do
 * with these calls only the game can show (see ENGINE_PORT_CHECKLIST.md).
 *
 * Run from C:/MODDING/modkit-extensions-blizzard/starcraft2:
 *   node_modules/.bin/tsx <this file> [<TriggerLibs dir>] [--with=<more.galaxy> ...]
 * --with adds a file after the build, e.g. the map script of the engine port check.
 * Exit code 1 when anything is found.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const GALAXY = 'C:/MODDING/modkit-extensions-blizzard/starcraft2/modules/galaxy/'
const here = fileURLToPath(new URL('.', import.meta.url))
const libs = process.argv.slice(2).find(argument => !argument.startsWith('--')) ?? 'C:/MODDING/references/SC2GameData/mods/core.sc2mod/base.sc2data/TriggerLibs'
const more = process.argv.slice(2).filter(argument => argument.startsWith('--with=')).map(argument => argument.slice('--with='.length))
// The order the game build includes them in.
const BUILD = ['PortRoles.galaxy', 'EnginePortSC2.galaxy', 'MapSites.galaxy', 'MapAreas.galaxy', 'MapRoutes.galaxy', 'UnitModel.galaxy', 'Economy.galaxy', 'Army.galaxy', 'RaceConfig.galaxy', 'races/zerg/units/ZergQueens.galaxy', 'races/zerg/units/ZergCreep.galaxy', 'races/zerg/units/ZergOverlords.galaxy', 'races/protoss/units/ProtossWarp.galaxy', 'races/protoss/units/ProxyPylon.galaxy', 'races/terran/units/StructureLift.galaxy', 'races/terran/units/OrbitalCommand.galaxy', 'races/terran/units/Stimpack.galaxy', 'races/terran/units/Repairers.galaxy', 'races/terran/units/Defences.galaxy', 'tactics/WorkerDefence.galaxy', 'tactics/Upgrades.galaxy', 'tactics/Forms.galaxy', 'tactics/Casters.galaxy', 'tactics/Addons.galaxy', 'tactics/Strike.galaxy', 'tactics/Raids.galaxy', 'tactics/Focus.galaxy', 'tactics/HighGround.galaxy', 'tactics/Drops.galaxy', 'tactics/Ferry.galaxy', 'tactics/Surrender.galaxy', 'tactics/Cloak.galaxy', 'tactics/Hold.galaxy', 'tactics/Siege.galaxy', 'tactics/Unflag.galaxy', 'tactics/Overlay.galaxy', 'tactics/Turrets.galaxy', 'tactics/Paths.galaxy', 'races/Races.galaxy']

async function main() {
  const { Parser } = await import(pathToFileURL(`${GALAXY}language-core/index.js`).href)
  const { checkSourceFile } = await import(pathToFileURL(`${GALAXY}services/analysis/galaxy-checker.ts`).href)
  const { checkGalaxyScripts } = await import(pathToFileURL(`${GALAXY}services/analysis/galaxy-check.ts`).href)

  if (!existsSync(join(libs, 'natives.galaxy'))) { console.error(`no natives.galaxy in ${libs}`); process.exit(2) }
  const dependencies = [join(libs, 'natives.galaxy'), join(libs, 'AI.galaxy'), ...readdirSync(join(libs, 'GameData')).filter(name => name.endsWith('.galaxy')).map(name => join(libs, 'GameData', name))]
  // --vise=<TriggerLibs/Vise dir of ViseAI.SC2Mod>: check the generated mod (libVISE_, in the order of its Vise.galaxy) instead of the sources.
  const viseDir = process.argv.slice(2).find(argument => argument.startsWith('--vise='))?.slice('--vise='.length)
  const viseFiles = viseDir === undefined ? [] : [...readFileSync(join(viseDir, 'Vise.galaxy'), 'utf8').matchAll(/include "TriggerLibs\/Vise\/([^"]+)"/gu)].map(match => join(viseDir, `${match[1]}.galaxy`))
  const targets = [...(viseDir === undefined ? BUILD.map(name => join(here, '..', name)) : viseFiles), ...more]

  // 1. Syntax and names, file by file.
  const findings: string[] = checkGalaxyScripts(targets, dependencies).findings.map((f: { file: string; line: number; kind: string; message: string }) =>
    `${f.file.replaceAll('\\', '/').split('/').pop()}:${f.line}: ${f.kind}: ${f.message}`)

  // 2. Types, over the whole program as the engine sees it: one text, dependencies first.
  const parts = [...dependencies, ...targets].map(file => ({ file, text: readFileSync(file, 'utf8').replace(/^\s*include\s+"[^"]*"\s*;?\s*$/gmu, '') }))
  const starts: number[] = []
  let whole = ''
  for (const part of parts) { starts.push(whole.length); whole += `${part.text}\n` }
  const source = new Parser().parseFile('game-build.galaxy', whole)
  for (const diagnostic of checkSourceFile(source) as { start?: number; messageText?: string }[]) {
    const at = diagnostic.start ?? 0
    const index = starts.findLastIndex(start => start <= at)
    // Only the AI's own files are ours to fix.
    if (index < dependencies.length) continue
    // The checker refuses null where a string is expected; the engine takes it, and the game's
    // own TriggerLibs pass null for a unit type ("any type") in just this way.
    if (/expects 'string', got 'null'/u.test(diagnostic.messageText ?? '')) continue
    const line = whole.slice(starts[index], at).split('\n').length
    findings.push(`${parts[index]!.file.replaceAll('\\', '/').split('/').pop()}:${line}: type: ${diagnostic.messageText ?? String(diagnostic)}`)
  }
  // 3. Order. The engine reads a script once, top to bottom: a function or a global used above
  // its own definition makes it drop the whole script without a word (seen: every game of a batch
  // reported "script did not run"). The checker above does not mind, so it is checked here.
  const own = parts.slice(dependencies.length).map(part => part.text.replace(/\/\/[^\n]*/gu, match => ' '.repeat(match.length))).join('\n')
  const defined = new Map<string, number>()
  for (const match of own.matchAll(/^(?:const |static )?[a-z]+(?:\[\d+\])? ((?:libCCAI|ck)_\w+)\s*(?:\(|;|=)/gmu)) if (!defined.has(match[1]!)) defined.set(match[1]!, match.index!)
  for (const [name, at] of defined) {
    const first = new RegExp('(?<![A-Za-z0-9_])' + name + '(?![A-Za-z0-9_])', 'u').exec(own)
    if (first !== null && first.index < at - 60) findings.push(`order: ${name} is used (line ${own.slice(0, first.index).split('\n').length} of the joined build) above its definition`)
  }
  // 4. A name defined twice (a function named like a global, two globals): the engine drops the
  // whole script (seen 14.11.2026: libCCAI_port_TypePower, an array and a function). Prototypes
  // (a function head ending in ';') are not definitions.
  const count = new Map<string, number>()
  for (const match of own.matchAll(/^(?:const |static )?[a-z]+(?:\[\d+\])? ((?:libCCAI|ck)_\w+)\s*(\(|;|=)[^\n]*$/gmu)) {
    if (match[2] === '(' && match[0].trimEnd().endsWith(';')) continue
    count.set(match[1]!, (count.get(match[1]!) ?? 0) + 1)
  }
  for (const [name, n] of count) if (n > 1) findings.push(`name: ${name} is defined ${n} times`)
  for (const finding of findings) console.log(finding)
  console.log(`${targets.length} files of the game build against ${dependencies.length} library files: ${findings.length} findings`)
  process.exitCode = findings.length > 0 ? 1 : 0
}
main().catch(error => { console.error(error); process.exitCode = 2 })
