// Rebind the Scion diagnostics to one acceptance release without installing packages or launching SC2.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { fingerprintMapPackages } from './package-fingerprints.mjs'
import { packPortCheckMap } from './port-check-archive.mjs'
import { verifyCampaignQueue } from './score-match-matrix.mjs'
import { loadStockOpponentAudit, STOCK_OPPONENT_OVERLAY_REF } from './stock-opponent-evidence.mjs'

const VISE = 'file:Mods/crossover-library/mods/ViseAI.SC2Mod'
const SCION = 'file:Mods/crossover-allraces/mods/scion-data.SC2Mod'
const BUNDLED_VOID = 'bnet:Void (Mod)/0.0/999,file:Mods/Void.SC2Mod'
const activeCases = ['Gen-vise', 'Keir-vise', 'Xayi-vise']
const CASES = [
  'Bridge-with', 'Bridge-without', ...activeCases,
  'Xayi-native-with-vise', 'Xayi-original-without-vise', 'Xayi-patched-without-vise', 'Xayi-off-with-vise',
]
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const readJson = async file => JSON.parse((await readFile(file, 'utf8')).replace(/^\uFEFF/u, ''))
const writeJson = (file, value) => writeFile(file, JSON.stringify(value, null, 2) + '\n', { flag: 'wx' })

async function prepare({ fixture, oldDirectory, output, queue, queuedGraph, release, patchedRuntime, cache }) {
  const prior = await readJson(path.resolve(oldDirectory, fixture.expected))
  assert.equal(prior.status, 'built')
  if (prior.expectedBaseBuild !== undefined) assert.equal(prior.expectedBaseBuild, queue.expectedBaseBuild)
  assert.equal(prior.mapSha256, fixture.mapSha256)
  const { base, script, dependencies, fixtureCatalog } = fixture.mapRecipe
  const recipe = {
    base: path.resolve(oldDirectory, base), script: path.resolve(oldDirectory, script),
    dependencies: dependencies.filter(ref => !ref.endsWith('/ViseAITest.SC2Mod') && ref !== VISE),
    ...(fixtureCatalog && { fixtureCatalog: path.resolve(oldDirectory, fixtureCatalog) }),
  }
  if (fixture.withVise) recipe.dependencies.push(VISE)
  const { bytes } = await packPortCheckMap(recipe.base, {
    script: await readFile(recipe.script, 'utf8'), dependencies: recipe.dependencies,
    fixtureCatalog: recipe.fixtureCatalog,
  })
  const mapSha256 = hash(bytes)
  if (fixture.id !== 'Bridge-with' && fixture.id !== 'Xayi-original-with-vise' && fixture.route !== 'generic') {
    assert.equal(mapSha256, prior.mapSha256, 'Unexpected change in map recipe for ' + fixture.id)
  }
  const runtime = fixture.patched ? patchedRuntime : queue.runtime
  const before = await fingerprintMapPackages(runtime, bytes, cache)
  const expectedRoots = [BUNDLED_VOID, ...recipe.dependencies]
  const includesStockOpponentOverlay = expectedRoots.includes(STOCK_OPPONENT_OVERLAY_REF)
  const expectedPackages = fixture.form === 'bridge'
    ? queuedGraph.packages.filter(row => fixture.withVise && row.reference === VISE)
    : queuedGraph.packages.filter(row => (fixture.withVise || row.reference !== VISE) &&
      (includesStockOpponentOverlay || row.reference !== STOCK_OPPONENT_OVERLAY_REF)).map(row => {
      if (row.reference !== SCION || !fixture.patched) return row
      assert.match(fixture.scionSha256, /^[a-f0-9]{64}$/u)
      assert.notEqual(fixture.scionSha256, row.sha256, 'Patched Scion must be distinct from the queued package')
      return { ...row, sha256: fixture.scionSha256 }
    })
  assert.deepEqual(before, { roots: expectedRoots, packages: expectedPackages, errors: [] },
    'The scenario must use the queued dependencies and only the declared Scion variant: ' + fixture.id)

  const expected = path.join(output, 'preflight', fixture.id, 'report.json')
  const receipt = {
    status: 'built', map: queue.workingMap, races: prior.races, seconds: prior.seconds,
    seed: prior.seed, difficulty: prior.difficulty, expectedBaseBuild: queue.expectedBaseBuild,
    mapSha256, samples: [], packageEvidence: { before },
  }
  const args = [...prior.races, '--no-mod', '--base=' + recipe.base, '--seed=' + prior.seed,
    '--seconds=' + prior.seconds, '--difficulty=' + prior.difficulty, '--published',
    '--opening-snapshot', '--package-evidence', '--shared-map=' + queue.workingMap,
    '--build-arg=--script=' + recipe.script,
    ...(recipe.fixtureCatalog ? ['--build-arg=--fixture-catalog=' + recipe.fixtureCatalog] : []),
    ...recipe.dependencies.map(ref => '--dep=' + ref),
    '--expect-base-build=' + queue.expectedBaseBuild, '--expect-preflight=' + expected]
  const row = { id: fixture.id, form: fixture.form, race: fixture.race, code: fixture.code, mask: fixture.mask,
    mode: fixture.mode, patched: fixture.patched, withVise: fixture.withVise, roster: fixture.roster,
    ...(fixture.route === 'generic' && { route: fixture.route, packageGraphSha256: hash(JSON.stringify(before)) }),
    runtime, args, expected, mapSha256, mapRecipe: recipe, packageCount: before.packages.length,
    releaseSha256: fixture.withVise ? release : null,
    scionSha256: before.packages.find(entry => entry.reference === SCION)?.sha256 ?? null }
  return { receipt, row }
}

export async function prepareT11Release(sourceFile, queueFile, output, patchedRuntime) {
  const sourcePath = path.resolve(sourceFile)
  const manifestPath = path.resolve(queueFile)
  output = path.resolve(output)
  assert.ok(path.isAbsolute(patchedRuntime), 'Expected an absolute patched SC2 runtime')
  const [source, queue] = await Promise.all([readJson(sourcePath), readJson(manifestPath)])
  const main = verifyCampaignQueue(queue, path.dirname(manifestPath))
  assert.equal(source.engine.baseBuild, queue.expectedBaseBuild)
  assert.deepEqual(source.cases.map(row => row.id), CASES)
  assert.ok(path.isAbsolute(queue.workingMap) && path.isAbsolute(queue.runtime))
  const scion = main.plans.filter(plan => plan.difficulty === 'Medium' && ['Genetron', 'Keiron', 'Xayid'].includes(plan.faction))
  const graphKeys = new Set(scion.map(plan => plan.matches[0].packageGraphSha256))
  assert.ok(scion.length === 3 && graphKeys.size === 1, 'Expected a single queued Scion dependency graph')
  const [graph] = graphKeys
  const queuedGraph = queue.packageGraphs[graph]
  const cache = new Map()
  const options = { oldDirectory: path.dirname(sourcePath), output, queue, queuedGraph, release: main.viseSha256, patchedRuntime, cache }
  const prepared = []
  for (const fixture of source.cases) prepared.push(await prepare({ fixture, ...options }))
  const original = source.cases.find(row => row.id === 'Xayi-original-without-vise')
  const ownerProbe = await prepare({
    fixture: { ...original, id: 'Xayi-original-with-vise', withVise: true }, ...options,
  })
  for (const { row, receipt } of [...prepared, ownerProbe]) {
    await mkdir(path.dirname(row.expected), { recursive: true })
    await writeJson(row.expected, receipt)
  }
  const meta = { engine: source.engine, acceptance: { queue: manifestPath, releaseSha256: main.viseSha256, packageGraphSha256: graph } }
  await writeJson(path.join(output, 'T11.json'), { ...meta, cases: prepared.map(({ row }) => row) })
  await writeJson(path.join(output, 'T11-owner-control.json'), { ...meta, cases: [ownerProbe.row] })
  return { output, cases: prepared.length, ownerControl: ownerProbe.row.id, ...meta }
}

export async function prepareQueuedGenericT11(sourceFile, queueFile, output) {
  const sourcePath = path.resolve(sourceFile)
  const manifestPath = path.resolve(queueFile)
  output = path.resolve(output)
  const directory = path.dirname(manifestPath)
  const [source, queue] = await Promise.all([readJson(sourcePath), readJson(manifestPath)])
  const campaign = verifyCampaignQueue(queue, directory)
  assert.equal(source.engine.baseBuild, queue.expectedBaseBuild)
  assert.equal(source.acceptance.releaseSha256, campaign.viseSha256)
  const scion = campaign.plans.filter(plan => ['Genetron', 'Keiron', 'Xayid'].includes(plan.faction))
  assert.equal(scion.length, 6, 'Expected all Medium and Hard Scion series')
  const graphKeys = new Set(scion.flatMap(plan => plan.matches.map(match => match.packageGraphSha256)))
  assert.equal(graphKeys.size, 1, 'Expected a single scored Scion graph')
  const [graph] = graphKeys
  const queuedGraph = queue.packageGraphs[graph]
  assert.deepEqual(queuedGraph.roots, [BUNDLED_VOID, SCION, STOCK_OPPONENT_OVERLAY_REF, VISE])
  assert.equal(loadStockOpponentAudit(queue, directory).get(graph)?.status, 'verified',
    'Expected the audited stock opponent dependency order')
  const script = fileURLToPath(new URL('./T11GenericLobby.galaxy', import.meta.url))
  const cache = new Map()
  const prepared = []
  for (const id of activeCases) {
    const original = source.cases.find(row => row.id === id)
    assert.ok(original?.form === 'lobby' && original.mode === 3 && original.withVise,
      'Missing active T11 lobby fixture: ' + id)
    const fixture = { ...original, route: 'generic', patched: false,
      mapRecipe: { ...original.mapRecipe, script, dependencies: queuedGraph.roots.slice(1) } }
    const item = await prepare({ fixture, oldDirectory: path.dirname(sourcePath), output, queue, queuedGraph,
      release: campaign.viseSha256, cache })
    assert.deepEqual(item.receipt.packageEvidence.before, queuedGraph, 'Lobby probe differs from the scored Scion graph')
    prepared.push(item)
  }
  for (const { row, receipt } of prepared) {
    await mkdir(path.dirname(row.expected), { recursive: true })
    await writeJson(row.expected, receipt)
  }
  const acceptance = { queue: manifestPath, releaseSha256: campaign.viseSha256, packageGraphSha256: graph }
  const manifest = path.join(output, 'T11-queued-generic.json')
  await writeJson(manifest, { test: 'T11-queued-generic', engine: source.engine, acceptance,
    cases: prepared.map(({ row }) => row) })
  return { output, manifest, cases: prepared.length, acceptance }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [source, queue, output, patchedRuntime, ...rest] = process.argv.slice(2)
  assert.ok(patchedRuntime && !rest.length,
    'Usage: node prepare-t11-release.mjs T11.json ACCEPTANCE_QUEUE.json OUTPUT ABS_PATCHED_RUNTIME|--queued-generic')
  const result = patchedRuntime === '--queued-generic'
    ? await prepareQueuedGenericT11(source, queue, output)
    : await prepareT11Release(source, queue, output, patchedRuntime)
  console.log(JSON.stringify(result, null, 2))
}
