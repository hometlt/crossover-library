/**
 * Offline check of the game build of the AI: the engine port over StarCraft II natives plus the
 * core, parsed and checked against the game's own TriggerLibs (natives.galaxy and the GameData
 * constants). Catches what the engine would refuse at load: syntax errors, unknown names, calls
 * with the wrong number or types of arguments. It does not run anything: what the natives do
 * with these calls only the game can show (see ENGINE_PORT_CHECKLIST.md).
 *
 * Run from <Modkit>/modkit-extensions-blizzard/starcraft2:
 *   node_modules/.bin/tsx <this file> [<TriggerLibs dir>] [--with=<more.galaxy> ...]
 * --with adds a file after the build, e.g. the map script of the engine port check.
 * --dependency loads an external library or header for name and type resolution.
 * --roster-facts=<battle export> with --vise checks phase-one and stock controls.
 * --audit-report=<new.json> saves the result alongside role and glossary coverage.
 * --stock-catalog=<resolved stock dump> and repeatable --faction-catalog=<resolved faction dump>
 * add a package audit when used with --vise. Include VoidMulti in the stock dump for ladder data.
 * Exit code 1 when anything is found.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { rosterAudit } from '../game/audit-universality.mjs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { MODKIT_ROOT } from '../workspace.mjs'

const GALAXY = `${MODKIT_ROOT}/modkit-extensions-blizzard/starcraft2/modules/galaxy/`
const here = fileURLToPath(new URL('.', import.meta.url))
const libs = process.argv.slice(2).find(argument => !argument.startsWith('--')) ?? `${MODKIT_ROOT}/references/SC2GameData/mods/core.sc2mod/base.sc2data/TriggerLibs`
const more = process.argv.slice(2).filter(argument => argument.startsWith('--with=')).map(argument => argument.slice('--with='.length))
const external = process.argv.slice(2).filter(argument => argument.startsWith('--dependency=')).map(argument => argument.slice('--dependency='.length))
const stockCatalog = process.argv.slice(2).find(argument => argument.startsWith('--stock-catalog='))?.slice('--stock-catalog='.length)
const factionCatalogs = process.argv.slice(2).filter(argument => argument.startsWith('--faction-catalog=')).map(argument => argument.slice('--faction-catalog='.length))
const stockRaces = ['Terr', 'Zerg', 'Prot']
const callbacks = ['AIMelee', 'DebugCallback', 'AINewUnit', 'AIGetScout', 'AIEarlyDefScout', 'AIWaveThink']

function catalogIds(file: string) {
  const { entities } = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/u, '')) as {
    entities?: { namespace: string; entityId: string; fields?: { AttributeId?: string } }[]
  }
  if (!Array.isArray(entities) || entities.length === 0) throw new Error(`Missing catalog entities in ${file}`)
  const ids = new Set<string>()
  for (const entity of entities) {
    if (!['Race', 'Unit', 'Abil', 'Behavior', 'Upgrade'].includes(entity.namespace)) continue
    if (entity.entityId) ids.add(entity.entityId.toLowerCase())
    if (entity.namespace === 'Race' && entity.fields?.AttributeId) ids.add(entity.fields.AttributeId.toLowerCase())
  }
  return ids
}

function galaxyFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const file = join(directory, entry.name)
    if (entry.isDirectory()) return galaxyFiles(file)
    return entry.isFile() && entry.name.toLowerCase().endsWith('.galaxy') ? [file] : []
  })
}
// The order the game build includes them in.
const BUILD = ['PortRoles.galaxy', 'CapabilityRuntime.galaxy', 'ProductionRules.galaxy', 'EnginePortSC2.galaxy', 'MapSites.galaxy', 'MapAreas.galaxy', 'MapRoutes.galaxy', 'UnitModel.galaxy', 'Economy.galaxy', 'Army.galaxy', 'RaceConfig.galaxy', 'tactics/Opening.galaxy', 'races/zerg/units/ZergQueens.galaxy', 'races/zerg/units/ZergCreep.galaxy', 'races/zerg/units/ZergOverlords.galaxy', 'races/protoss/units/ProtossWarp.galaxy', 'races/protoss/units/ProxyPylon.galaxy', 'races/terran/units/StructureLift.galaxy', 'races/terran/units/OrbitalCommand.galaxy', 'races/terran/units/Stimpack.galaxy', 'races/terran/units/Repairers.galaxy', 'races/terran/units/Defences.galaxy', 'tactics/WorkerDefence.galaxy', 'tactics/Upgrades.galaxy', 'tactics/Forms.galaxy', 'tactics/Casters.galaxy', 'tactics/Addons.galaxy', 'tactics/Strike.galaxy', 'tactics/Raids.galaxy', 'tactics/Focus.galaxy', 'tactics/HighGround.galaxy', 'tactics/Drops.galaxy', 'tactics/Ferry.galaxy', 'tactics/Surrender.galaxy', 'tactics/Cloak.galaxy', 'tactics/Hold.galaxy', 'tactics/Siege.galaxy', 'tactics/Unflag.galaxy', 'tactics/Overlay.galaxy', 'tactics/Turrets.galaxy', 'tactics/Paths.galaxy', 'races/Races.galaxy']

async function main() {
  const { Parser, Scanner } = await import(pathToFileURL(`${GALAXY}language-core/index.js`).href)
  const { SyntaxKind } = await import(pathToFileURL(`${GALAXY}language-core/types.ts`).href)
  const { checkSourceFile } = await import(pathToFileURL(`${GALAXY}services/analysis/galaxy-checker.ts`).href)
  const { checkGalaxyScripts } = await import(pathToFileURL(`${GALAXY}services/analysis/galaxy-check.ts`).href)

  if (!existsSync(join(libs, 'natives.galaxy'))) { console.error(`no natives.galaxy in ${libs}`); process.exit(2) }
  const declarations = ['natives.galaxy', 'natives_missing.galaxy'].map(name => join(libs, name)).filter(existsSync)
  const dependencies = [...declarations, join(libs, 'AI.galaxy'),
    ...readdirSync(join(libs, 'GameData')).filter(name => name.endsWith('.galaxy')).map(name => join(libs, 'GameData', name)),
    ...external]
  // --vise=<TriggerLibs/Vise dir of ViseAI.SC2Mod>: check the generated mod (libVISE_, in the order of its Vise.galaxy) instead of the sources.
  const viseDir = process.argv.slice(2).find(argument => argument.startsWith('--vise='))?.slice('--vise='.length)
  const rosterFile = process.argv.slice(2).find(arg => arg.startsWith('--roster-facts='))?.slice('--roster-facts='.length)
  const report = process.argv.slice(2).find(arg => arg.startsWith('--audit-report='))?.slice('--audit-report='.length)
  if (rosterFile !== undefined && (!rosterFile || !viseDir)) throw new Error('--roster-facts requires --vise and a catalog export')
  if (report !== undefined && (!report || !rosterFile)) throw new Error('--audit-report requires --roster-facts and a fresh destination')
  const fullCatalog = stockCatalog !== undefined || factionCatalogs.length > 0
  const auditPackage = fullCatalog || !!rosterFile
  if (fullCatalog && (!stockCatalog || factionCatalogs.length === 0 || !viseDir)) {
    throw new Error('Package audit requires --vise, --stock-catalog and at least one --faction-catalog')
  }
  const roster = rosterFile ? rosterAudit(rosterFile, stockRaces) : undefined
  const missing: string[] = []
  if (roster && viseDir) {
    const root = dirname(viseDir)
    for (const required of ['Computer.galaxy', 'switch.galaxy', 'Vise/Vise.galaxy', 'Vise/UnitModel.galaxy',
      'Vise/ViseDriver.galaxy', 'Vise/RaceConfig.galaxy', 'Vise/Army.galaxy', 'Vise/Economy.galaxy']) {
      if (!existsSync(join(root, required))) missing.push(required)
    }
  }
  const viseFiles = viseDir === undefined || missing.includes('Vise/Vise.galaxy') ? [] : [...readFileSync(join(viseDir, 'Vise.galaxy'), 'utf8').matchAll(/include "TriggerLibs\/Vise\/([^"]+)"/gu)].map(match => join(viseDir, `${match[1]}.galaxy`))
  if (roster && viseDir) {
    for (const file of viseFiles) {
      const name = relative(dirname(viseDir), file).replaceAll('\\', '/')
      if (!existsSync(file) && !missing.includes(name)) missing.push(name)
    }
    if (missing.length) {
      const findings = missing.map(name => 'isolation: missing ' + name)
      if (report) writeFileSync(report, JSON.stringify({pass:false, missing, findings, ...roster.summary}, null, 2) + '\n', {flag:'wx'})
      throw new Error(findings.join(', '))
    }
  }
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
  const text = parts.slice(dependencies.length).map(part => part.text).join('\n')
  const own = text.replace(/\/\/[^\n]*/gu, match => ' '.repeat(match.length))
  const defined = new Map<string, number>()
  for (const match of own.matchAll(/^(?:const |static )?[a-z]+(?:\[\d+\])? ((?:libCCAI|libVISE|ck)_\w+)\s*(?:\(|;|=)/gmu)) {
    const name = match[1]!
    if (!defined.has(name)) defined.set(name, match.index! + match[0].indexOf(name))
  }
  const scanner = new Scanner()
  scanner.setText(text)
  for (let token = scanner.scan(); token !== SyntaxKind.EndOfFileToken; token = scanner.scan()) {
    if (token !== SyntaxKind.Identifier) continue
    const name = scanner.getTokenValue()
    if (name === null || !defined.has(name)) continue
    const first = scanner.getTokenPos()
    if (first < defined.get(name)!) findings.push(`order: ${name} is used (line ${text.slice(0, first).split('\n').length} of the joined build) above its declaration`)
    defined.delete(name)
  }
  // 4. A name defined twice (a function named like a global, two globals): the engine drops the
  // whole script (seen 14.11.2026: libCCAI_port_TypePower, an array and a function). Prototypes
  // (a function head ending in ';') are not definitions.
  const count = new Map<string, number>()
  for (const match of own.matchAll(/^(?:const |static )?[a-z]+(?:\[\d+\])? ((?:libCCAI|libVISE|ck)_\w+)\s*(\(|;|=)[^\n]*$/gmu)) {
    if (match[2] === '(' && match[0].trimEnd().endsWith(';')) continue
    count.set(match[1]!, (count.get(match[1]!) ?? 0) + 1)
  }
  for (const [name, n] of count) if (n > 1) findings.push(`name: ${name} is defined ${n} times`)

  // 5. Check the shipped scripts, including files outside the Vise include list.
  if (auditPackage) {
    const stock = fullCatalog ? catalogIds(stockCatalog!) : new Set<string>()
    stock.add('$null')
    const customIds = new Set(factionCatalogs.flatMap(file => [...catalogIds(file)].filter(id => !stock.has(id))))
    if (roster) for (const id of roster.ids) if (!stock.has(id)) customIds.add(id)
    if (customIds.size === 0) throw new Error('Faction catalogs contain no IDs outside the stock catalog')
    const triggerLibs = dirname(viseDir!)
    const files = galaxyFiles(triggerLibs).sort()
    const sha = createHash('sha256')
    let strings = 0
    const hits: { file: string; line: number; id: string }[] = []
    const branches = new Set<string>()
    const expected = new Set(callbacks.flatMap(name => ['', ...stockRaces].map(race => name + race)))
    const prefix = new RegExp(`^(?:VISE START |${callbacks.join('|')})`, 'u')
    const definitions = new RegExp(`^\\s*(?:void|unit)\\s+((?:${callbacks.join('|')})\\w*)\\s*\\([^)]*\\)\\s*\\{`, 'gmu')
    const source = readFileSync(join(triggerLibs, 'switch.galaxy'), 'utf8')
    const switchCode = source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/gu, '')
    for (const [, name] of switchCode.matchAll(definitions)) {
      if (!expected.delete(name!)) findings.push(`isolation: unexpected or duplicate switch callback ${name}`)
    }
    for (const name of expected) findings.push(`isolation: missing switch callback ${name}`)
    for (const file of files) {
      const input = readFileSync(file, 'utf8')
      const name = relative(triggerLibs, file).replaceAll('\\', '/')
      sha.update(name + '\0' + input + '\0')
      const recent: string[] = []
      scanner.setText(input)
      for (let token = scanner.scan(); token !== SyntaxKind.EndOfFileToken; token = scanner.scan()) {
        if (token === SyntaxKind.StringLiteral) strings++
        if (roster && name === 'Vise/RaceConfig.galaxy') {
          const text = scanner.getTokenText()
          if (token === SyntaxKind.StringLiteral && recent.join(' ') === 'race ==') branches.add(text.slice(1, -1))
          if (text.trim() && !text.startsWith('//') && !text.startsWith('/*')) {
            recent.push(text)
            if (recent.length > 2) recent.shift()
          }
        }
        if (token !== SyntaxKind.Identifier && token !== SyntaxKind.StringLiteral) continue
        const value = scanner.getTokenValue()
        if (value === null) continue
        // Local variables such as "node" can coincide with unrelated catalog IDs.
        // An identifier carries a race ID here only as an engine callback suffix.
        const suffix = value.replace(prefix, '')
        const catalogLiteral = token === SyntaxKind.StringLiteral && customIds.has(value.toLowerCase())
        if (!catalogLiteral && !(suffix !== value && customIds.has(suffix.toLowerCase()))) continue
        const line = input.slice(0, scanner.getTokenPos()).split('\n').length
        hits.push({file: name, line, id: value})
        findings.push(`isolation: ${relative(triggerLibs, file)}:${line}: faction catalog ID ${value}`)
      }
    }
    if (roster && (branches.size !== stockRaces.length || stockRaces.some(id => !branches.has(id)))) {
      findings.push('isolation: unexpected RaceConfig branches ' + [...branches].join(', '))
    }
    if (report && roster) writeFileSync(report, JSON.stringify({
      pass: !findings.length, strings, missing, hits, files: files.length, galaxySha256: sha.digest('hex'), ids: customIds.size,
      branches: [...branches], findings, ...roster.summary
    }, null, 2) + '\n', {flag:'wx'})
    console.log(`Package audit: ${files.length} Galaxy files, ${customIds.size} faction IDs, ${factionCatalogs.length} faction catalogs${roster ? `, ${Object.keys(roster.summary.coverage).length} roster profiles` : ''}`)
  }
  for (const finding of findings) console.log(finding)
  console.log(`${targets.length} files of the game build against ${dependencies.length} library files: ${findings.length} findings`)
  process.exitCode = findings.length > 0 ? 1 : 0
}
main().catch(error => { console.error(error); process.exitCode = 2 })
