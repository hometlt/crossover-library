import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { runInNewContext } from 'node:vm'
import { MODKIT_ROOT, modkit } from '../workspace.mjs'
import { readArchiveDependencies, readMapScript, readMapFixtureCatalog } from './package-fingerprints.mjs'
import { galaxyFunction } from './galaxy-function.mjs'

const { parseCatalogXmlElements } = await import(modkit('modkit-extensions-blizzard/starcraft2/dist/modules/data/shared/catalog-engine/xml/index.js'))
const [root, repeat, catalog, stage] = process.argv.slice(2)
assert.ok(stage && [root, repeat, catalog, stage].every(f => path.isAbsolute(f)), 'Expected absolute evidence, repeat packages, catalog and S59 paths')
const ai = fileURLToPath(new URL('../', import.meta.url))
const git = (...args) => execFileSync('git', args, { cwd: ai, encoding: 'utf8' }).trimEnd()
const sha = data => createHash('sha256').update(data).digest('hex')
const hash = file => sha(readFileSync(file))
const read = file => readFileSync(file, 'utf8')
const json = file => JSON.parse(read(file))
const save = (file, data) => writeFileSync(path.join(root, file), data, { flag: 'wx' })
const controls = path.join(stage, 'stage/C/MKTEMP/viseai-configurable-opening/spawn-maker-release')
const pins = json(path.join(controls, 'evidence.json'))
const built = path.join(root, 'packages')
const tree = dir => Object.fromEntries(readdirSync(dir, { recursive: true, withFileTypes: true }).filter(f => f.isFile())
  .map(f => path.relative(dir, path.join(f.parentPath, f.name)).replaceAll('\\', '/')).sort().map(name => [name, hash(path.join(dir, name))]))
const packages = tree(built)
assert.deepEqual(packages, tree(repeat), 'Repeat build differs')
const old = {}
for (const [pkg, files] of Object.entries(pins.members)) {
  const archived = tree(path.join(controls, 'packages', pkg))
  assert.deepEqual(archived, files, 'S168 package inputs changed')
  for (const [name, digest] of Object.entries(files)) old[pkg + '/' + name] = digest
}
const changes = [...new Set([...Object.keys(packages), ...Object.keys(old)])].filter(f => packages[f] !== old[f])
const build = read(path.join(ai, 'game/build-port-check-map.mjs')).match(/export const BUILD = \[([^\]]+)\]/u)[1]
  .split(',').map(el => el.trim().slice(1, -1)).filter(name => name !== 'RaceConfig.galaxy')
const sources = [...build, 'mods/make-ai-switch.mjs', 'mods/ViseDriver.galaxy', 'UniversalAI.UserData.xml',
  'RaceProfile.galaxy', 'EnginePort.galaxy', 'sim/air-raid-outcome.mts', 'game/port-check-archive.mjs',
  'game/build-port-check-map.mjs', 'game/race-config.mjs', 'race-config.json', 'workspace.mjs',
  'game/verify-runtime-inputs.mjs', 'game/galaxy-function.mjs', 'game/package-fingerprints.mjs',
  'sim/runtime-army-mix.mts', 'sim/runtime-map.ts', 'sim/SimEconomy.galaxy', 'sim/SimYard.galaxy',
  'sim/SimTechnology.galaxy', 'sim/SimProduction.galaxy', 'sim/ProductionAccess.galaxy',
  'sim/SimBuilderCall.galaxy', 'sim/production-checkpoints.mjs', 'sim/matchup-inventory.mjs', 'sim/runtime-gas-balance.mts',
  'sim/morph-catalog.mts', 'sim/production-addons.ts', 'sim/production-lanes.ts', 'sim/production-local.ts', 'sim/SimAddons.galaxy', 'sim/SimBuffs.galaxy', 'sim/SimLanes.galaxy', 'sim/SimProductionMorph.galaxy', 'sim/SimTechMorph.galaxy', 'sim/runtime-tech-morph.mts',
  'sim/check-game-build.ts', 'game/build-tech-targets.mjs', 'game/build-opening-catalog.mjs', 'game/yard-train.mjs', 'sim/catalog-facts.ts']
const inputHashes = Object.fromEntries(sources.map(f => [f, hash(path.join(ai, f))]))
const stock = Object.fromEntries(['Terran','Zerg','Protoss'].map(race => [race,
  hash(path.join(MODKIT_ROOT, 'references/SC2GameData/mods/void.sc2mod/base.sc2data/TriggerLibs', race, race + '.galaxy'))]))
const head = git('rev-parse', 'HEAD')
const dirty = git('status', '--porcelain=v1', '--untracked-files=all', '--', ...sources).split(/\r?\n/u).filter(Boolean)
const schema = 'ViseAIData.SC2Mod/Base.SC2Data/GameData/UniversalAI.xml'
assert.equal(packages[schema], inputHashes['UniversalAI.UserData.xml'])
const fields = parseCatalogXmlElements(read(path.join(built, schema)))[0].children.find(c => c.attributes.id === 'UniversalAI').children
const capacities = Object.fromEntries(fields.filter(f => f.attributes.Id?.startsWith('Opening')).map(f => [f.attributes.Id, Number(f.attributes.Count)]))
const vise = 'ViseAI.SC2Mod/Base.SC2Data/TriggerLibs/Vise/'
const opening = read(path.join(built, vise + 'Opening.galaxy'))
const driver = read(path.join(built, vise + 'ViseDriver.galaxy'))
assert.ok(driver.includes('libVISE_bo_Load(p);') && driver.includes('if (!libVISE_bo_Step(p))'))
const oldMarker = 'else if (money < libVISE_OptCostA[at])'
assert.ok(read(path.join(controls, 'packages', vise + 'Army.galaxy')).includes(oldMarker))
assert.ok(!read(path.join(built, vise + 'Army.galaxy')).includes(oldMarker))
const reports = path.join(MODKIT_ROOT, 'multiverse/runtime/reports')
const s156 = json(path.join(reports, 's156-amphion-terran-a.json'))
const batches = json(path.join(root, 'batches.json'))
const completion = json(path.join(root, 'completion.json'))
assert.equal(completion.contractSha256, hash(path.join(root, 'batches.json')))
assert.equal(batches.factsSha256, hash(catalog))
const facts = json(catalog)
const maps = [], journals = {}
// Execute the generated loader and row selector only. Feed the next ready unit
// after each requested goal. No simulation of costs, worker timing or placement here.
function goals(instance, start) {
  const cells = new Map(instance.children.map(c => {
    const f = c.children[0].attributes
    return [f.Id + '/' + f.Index, c.attributes[c.name]]
  }))
  const link = (field, i) => cells.get(field + '/' + (i - 1)) ?? ''
  const unit = name => facts.Terr.types.findIndex(t => t.id === name)
  const roster = Object.entries(start).flatMap(([name, n]) => Array(n).fill(unit(name)))
  const requests = []
  const model = []
  const scope = {
    libVISE_cfg_Instance: ['', instance.attributes.Id], libVISE_cfg_FieldCount: field => capacities[field],
    libVISE_cfg_UnitLink: (_, field, i) => link(field, i), libVISE_cfg_EmptyLink: id => !id,
    c_userTypeInt: 1, c_userTypeUnit: 2, c_userTypeString: 3, c_gameCatalogUnit: 1,
    CatalogEntryIsValid: (_, id) => unit(id) > 0, libVISE_port_TypeOf: unit,
    UserDataGetInt: (_, __, field, i) => Number(link(field, i)), UserDataGetString: (_, __, field, i) => link(field, i),
    libVISE_bo_Invalid: () => assert.fail('Invalid UniversalAI profile'), libVISE_ModelType: model,
    libVISE_port_TypeName: facts.Terr.types.map(t => t.id), libVISE_port_Time: () => 0,
    libVISE_gf_EcoMaintain: () => {}, libVISE_port_UnitCount: () => roster.length, libVISE_port_UnitAt: (_, i) => i,
    libVISE_port_UnitReady: () => true, libVISE_port_TypeBase: i => i,
    libVISE_port_UnitExactType: i => roster[i], libVISE_port_UnitType: i => roster[i],
    TriggerDebugOutput: () => {}, StringToText: String, IntToString: String, FixedToInt: Math.trunc,
    GameGetMissionTime: () => 0, libVISE_EcoReserve: 0, libVISE_port_OpeningRow: [], libVISE_port_OpeningPlayer: 0,
    libVISE_bo_Order: (p, t, target, ready) => {
      requests.push({ row: scope.libVISE_port_OpeningRow[p], action: facts.Terr.types[t].id, target, ready })
      roster.push(t)
    },
  }
  for (const [key, value] of Object.entries({ Worker: 'SCV', Hall: link('TownHall', 1), Supply: link('Supply', 1), Extractor: link('Extractor', 1) })) {
    const index = Number(read(path.join(built, vise + 'PortRoles.galaxy')).match(new RegExp('libVISE_ROLE_' + key + ' = (\\d+)'))[1])
    scope['libVISE_ROLE_' + key] = index
    model[8 + index] = unit(value)
  }
  for (const name of ['Length','Row','Start','RowStart','Type','Count','Exact']) scope['libVISE_bo_' + name] = []
  for (const [, name, value] of opening.matchAll(/const int (libVISE_BO_\w+) = (\d+);/gu)) scope[name] = Number(value)
  const code = ['Active','RoleType','Load','Step'].map(n => galaxyFunction(opening, 'libVISE_bo_' + n)).join('\n')
  runInNewContext(code + '\nlibVISE_bo_Load(1); for(let i=0;i<32 && libVISE_bo_Step(1);i++){}', scope, { timeout: 1000 })
  assert.equal(scope.libVISE_bo_Length[1], 10)
  assert.equal(scope.libVISE_bo_Row[1], 10)
  return requests
}
mkdirSync(path.join(root, 'profiles'), { recursive: true })
for (const pin of pins.maps) {
  const name = pin.name
  const file = name === 'Terran-A' ? path.join(stage, 'native-game/Maps/Amphion.SC2Map') : path.join(controls, name, 'Amphion.SC2Map')
  assert.equal(hash(file), pin.sha256)
  const dependencies = await readArchiveDependencies(file)
  assert.deepEqual(dependencies, pin.dependencies)
  const script = await readMapScript(file), xml = await readMapFixtureCatalog(file)
  assert.equal(sha(script), pin.scriptSha256)
  assert.ok(script.includes('InitMap') && script.includes('MeleeInitAI()'))
  const profileFile = 'profiles/' + name + '.xml'
  if (readdirSync(path.join(root, 'profiles')).includes(name + '.xml')) assert.equal(hash(path.join(root, profileFile)), sha(xml))
  else save(profileFile, xml)
  const instance = parseCatalogXmlElements(xml)[0].children.find(c => c.attributes.id === 'UniversalAI').children.find(c => c.name === 'Instances')
  maps.push({ name, file, sha256: pin.sha256, dependencies, scriptSha256: sha(script), profile: instance.attributes.Id, xmlSha256: sha(xml) })
  if (name === 'Xayid') continue
  const dir = path.join(stage, 'stage/F/MKTEMP/MCP', name === 'Terran-A' ? 'vise-barracks-event-CSP3HG' : 'vise-barracks-event-HDOAoA', name)
  const run = json(path.join(dir, 'run.json')), log = read(path.join(dir, 'events.txt'))
  assert.equal(run.sha256, pin.sha256)
  assert.equal(run.seed, pins.seed)
  assert.ok(run.stable && sha(log) === run.logSHA)
  const start = run.samples[0]
  const requests = goals(instance, start.types)
  const orders = [...log.matchAll(/^VISE OPEN order (.+)$/gmu)].map(m => Object.fromEntries(m[1].split(' ').map(part => part.split('='))))
  assert.equal(orders.length, requests.length)
  const archive = orders.map((o, i) => {
    const host = s156.orders[i]
    assert.equal(Number(o.row), requests[i].row)
    assert.equal(Number(o.tick), host.sc2Tick)
    if (host.builderSource) {
      assert.equal(host.builderSource, 'libVISE_gf_EcoMaker')
      assert.equal(o.maker, 'SCV')
    } else assert.equal(host.producer, o.maker)
    if (name === 'Terran-A') assert.equal(host.action, requests[i].action)
    const goal = log.split(/\r?\n/u).find(l => l.startsWith('VISE OPEN goal player=1 row=' + o.row + ' '))
    assert.ok(goal?.includes(' unit=' + requests[i].action + ' target=' + requests[i].target + ' '))
    return { ...o, action: requests[i].action, ...(name === 'Terran-A' ? { s156: host } : {}) }
  })
  const last = archive.at(-1), batch = batches.rows.find(r => r.id === last.action)
  assert.deepEqual(last.before.split('/').map((v,i) => Number(v) - Number(last.after.split('/')[i])), batch.quote.slice(0,2))
  const firstSeen = run.samples.find(s => s.types[last.action])
  journals[name] = { dir, seed: run.seed, engine: run.engine, logSHA: run.logSHA, start, requests, archive, firstSeenLoop: firstSeen?.loop }
}
assert.equal(read(path.join(root,'profiles/Terran-A.xml')).replace('Unit="Marine"', 'Unit="Reaper"'), read(path.join(root,'profiles/Terran-B.xml')))
assert.deepEqual(journals['Terran-A'].requests.slice(0,-1), journals['Terran-B'].requests.slice(0,-1))
assert.deepEqual(Object.values(journals).map(j => j.requests.at(-1).action), ['Marine','Reaper'])
save('opening.json', JSON.stringify({ mode: 'generated Galaxy goal selection on synthetic ready events; historical orders only', journals }, null, 2) + '\n')
const manifest = { head, dirty, inputHashes, stock, packages, packageSet: sha(JSON.stringify(packages)), old, changes,
  namespace: 'libCCAI_ -> libVISE_', schema, capacities, controls, maps, seed: pins.seed, baseSha256: pins.baseSha256,
  catalog, catalogSha256: hash(catalog), graphs: facts.$catalog.races, checks: Object.fromEntries(['opening.json','batches.json','completion.json','galaxy-check.log'].map(f => [f, hash(path.join(root,f))])) }
save('manifest.json', JSON.stringify(manifest, null, 2) + '\n')
console.log({ head, packageSet: manifest.packageSet, changed: changes.length, files: Object.keys(packages).length, dirty: dirty.length })
