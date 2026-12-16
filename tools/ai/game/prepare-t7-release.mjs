// Prepare the owner-profile diagnostics against the ordinary ViseAI release.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { fingerprintMapPackages, readArchiveDependencies } from './package-fingerprints.mjs'
import { packPortCheckMap } from './port-check-archive.mjs'
import { verifyCampaignQueue } from './score-match-matrix.mjs'

const VISE = 'file:Mods/crossover-library/mods/ViseAI.SC2Mod'
const CASES = ['Nod-UED', 'Empire-Dragons']
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const readJson = async file => JSON.parse((await readFile(file, 'utf8')).replace(/^\uFEFF/u, ''))
const writeJson = (file, data) => writeFile(file, JSON.stringify(data, null, 2) + '\n', { flag: 'wx' })

async function ownerInventory(runtime, ref) {
  assert.match(ref, /^file:Mods\/[\w /.-]+\.SC2Mod$/iu)
  const root = path.join(runtime, ref.slice(5))
  const members = new Map()
  const digest = createHash('sha256')
  async function walk(directory) {
    const entries = await readdir(directory, { withFileTypes: true })
    entries.sort((a, b) => a.name < b.name ? -1 : Number(a.name > b.name))
    for (const entry of entries) {
      const file = path.join(directory, entry.name)
      if (entry.isDirectory()) { await walk(file); continue }
      assert.ok(entry.isFile(), 'Unsupported entry in owner package: ' + file)
      const name = path.relative(root, file).split(path.sep).join('/')
      const bytes = await readFile(file)
      digest.update(JSON.stringify([name, bytes.length])).update(bytes)
      members.set(name, sha(bytes))
    }
  }
  await walk(root)
  return { members, sha256: digest.digest('hex') }
}

export async function verifyT7OwnerOverlay(owner, originalRuntime, stagedRuntime, originalSha256, stagedSha256) {
  const [original, staged] = await Promise.all([
    ownerInventory(originalRuntime, owner.ref), ownerInventory(stagedRuntime, owner.ref),
  ])
  assert.equal(original.sha256, originalSha256, 'Original package changed: ' + owner.ref)
  assert.equal(staged.sha256, stagedSha256, 'Prepared package changed: ' + owner.ref)
  const members = new Set([...original.members.keys(), ...staged.members.keys()])
  const changed = [...members].filter(name => original.members.get(name) !== staged.members.get(name)).sort()
  assert.deepEqual(changed, owner.files.map(row => row.member).sort(), 'Unexpected profile overlay changes: ' + owner.ref)
  for (const file of owner.files) {
    assert.match(file.member, /^(?:DocumentInfo|DocumentHeader|Base\.SC2Data\/(?:GameData\.xml|GameData\/ViseMeleeProfiles\.xml))$/u)
    assert.equal(original.members.get(file.member) ?? null, file.beforeSha256, owner.ref + '/' + file.member)
    assert.equal(staged.members.get(file.member) ?? null, file.afterSha256, owner.ref + '/' + file.member)
  }
}

export async function prepareT7Release(sourceFile, queueFile, output, runtime) {
  const sourcePath = path.resolve(sourceFile)
  const manifestPath = path.resolve(queueFile)
  output = path.resolve(output)
  assert.ok(path.isAbsolute(runtime), 'Expected an absolute T7 runtime')
  const [source, queue] = await Promise.all([readJson(sourcePath), readJson(manifestPath)])
  const campaign = verifyCampaignQueue(queue, path.dirname(manifestPath))
  assert.equal(source.baseBuild, queue.expectedBaseBuild)
  assert.deepEqual(source.scenarios.map(scenario => scenario.name), CASES)
  assert.equal(sha(await readFile(source.baseMap)), source.baseMapSha256)
  assert.ok(path.isAbsolute(queue.runtime) && path.isAbsolute(queue.workingMap))
  const shared = new Map()
  for (const graph of Object.values(queue.packageGraphs)) {
    for (const entry of graph.packages) {
      if (shared.has(entry.reference)) assert.deepEqual(entry, shared.get(entry.reference))
      shared.set(entry.reference, entry)
    }
  }
  const controller = shared.get(VISE)
  assert.equal(controller?.sha256, campaign.viseSha256)
  const inherited = await readArchiveDependencies(source.baseMap)
  const priorReceipts = await Promise.all(source.scenarios.map(item =>
    readJson(path.resolve(path.dirname(sourcePath), item.receipt))))
  const priorGraph = priorReceipts[0].packageEvidence.before
  assert.deepEqual(priorReceipts[1].packageEvidence.before, priorGraph)
  assert.deepEqual(priorGraph.errors, [])
  assert.equal(priorGraph.packages.find(entry => entry.reference === source.testRef)?.sha256, source.testSha256)
  assert.equal(priorGraph.packages.find(entry => entry.reference === source.schemaRef)?.sha256, source.schemaSha256)

  const ownerRefs = new Set(source.owners.map(owner => owner.ref))
  const owners = []
  for (const owner of source.owners) {
    const queued = shared.get(owner.ref)
    const staged = priorGraph.packages.find(entry => entry.reference === owner.ref)
    assert.ok(queued && staged?.dependencies.includes(source.schemaRef))
    if (queued.sha256 === staged.sha256) {
      assert.deepEqual(queued, staged, 'Integrated profile package differs from its prepared graph: ' + owner.ref)
    } else {
      assert.deepEqual(staged.dependencies.filter(ref => ref !== source.schemaRef), queued.dependencies)
      await verifyT7OwnerOverlay(owner, queue.runtime, runtime, queued.sha256, staged.sha256)
    }
    owners.push({ ...owner, sha256: staged.sha256, queuedSha256: queued.sha256 })
  }
  for (const entry of priorGraph.packages) {
    if (entry.reference === source.testRef || entry.reference === source.schemaRef || ownerRefs.has(entry.reference)) continue
    assert.deepEqual(entry, shared.get(entry.reference), 'T7 support package differs from the queue: ' + entry.reference)
  }
  const expectedGraph = {
    roots: priorGraph.roots.map(ref => ref === source.testRef ? VISE : ref),
    packages: priorGraph.packages.map(entry => entry.reference === source.testRef ? controller : entry),
    errors: [],
  }
  const cache = new Map()
  const prepared = []
  for (const [index, scenario] of source.scenarios.entries()) {
    const prior = priorReceipts[index]
    assert.equal(prior.status, 'built')
    assert.equal(prior.mapSha256, scenario.sha256)
    assert.deepEqual(scenario.dependencies, priorGraph.roots)
    assert.deepEqual(scenario.dependencies.slice(0, inherited.length), inherited)
    const script = path.resolve(path.dirname(sourcePath), scenario.script)
    const galaxy = await readFile(script, 'utf8')
    assert.match(galaxy, /bool ck_InstalledVise = true;/u)
    assert.match(galaxy, /int ck_OppMode = 3;/u)
    assert.match(galaxy, /DataTableSetInt\(true, "UniversalAI\/Mode\/1", 3\)/u)
    const declared = expectedGraph.roots.slice(inherited.length)
    const { bytes } = await packPortCheckMap(source.baseMap, { script: galaxy, dependencies: declared })
    const mapSha256 = sha(bytes)
    const before = await fingerprintMapPackages(runtime, bytes, cache)
    assert.deepEqual(before, expectedGraph, 'Unexpected mounted packages for ' + scenario.name)
    const receipt = path.join(output, 'preflight', scenario.name, 'report.json')
    const settings = { races: scenario.races, difficulty: scenario.difficulty, seed: scenario.seed, seconds: scenario.seconds }
    const args = [...settings.races, '--no-mod', '--base=' + source.baseMap,
      '--seed=' + settings.seed, '--seconds=' + settings.seconds, '--difficulty=' + settings.difficulty,
      '--published', '--opening-snapshot', '--package-evidence', '--build-arg=--script=' + script,
      ...declared.map(ref => '--dep=' + ref), '--shared-map=' + queue.workingMap,
      '--expect-base-build=' + queue.expectedBaseBuild, '--expect-preflight=' + receipt]
    prepared.push({
      scenario: { name: scenario.name, workers: scenario.workers, ...settings, script, sha256: mapSha256,
        dependencies: before.roots, receipt, args },
      report: { status: 'built', map: queue.workingMap, ...settings, mapSha256, samples: [],
        expectedBaseBuild: queue.expectedBaseBuild, packageEvidence: { before } },
    })
  }
  for (const { scenario, report } of prepared) {
    await mkdir(path.dirname(scenario.receipt), { recursive: true })
    await writeJson(scenario.receipt, report)
  }
  const manifest = path.join(output, 'T7.json')
  await writeJson(manifest, { baseBuild: queue.expectedBaseBuild, baseMap: source.baseMap, baseMapSha256: source.baseMapSha256,
    workingMap: queue.workingMap, runtime, owners, testRef: VISE, testSha256: campaign.viseSha256,
    schemaRef: source.schemaRef, schemaSha256: source.schemaSha256, queue: manifestPath,
    scenarios: prepared.map(row => row.scenario) })
  return { manifest, controller: campaign.viseSha256, cases: prepared.length, packages: expectedGraph.packages.length }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [source, queue, output, runtime, ...rest] = process.argv.slice(2)
  assert.ok(runtime && !rest.length, 'Usage: node prepare-t7-release.mjs RESTORED_T7.json ACCEPTANCE_QUEUE.json OUTPUT ABS_RUNTIME')
  console.log(JSON.stringify(await prepareT7Release(source, queue, output, runtime), null, 2))
}
