import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { consistentPackageIdentity, readArchiveDependencies, requirePreparedPackages } from './package-fingerprints.mjs'
import { packPortCheckMap } from './port-check-archive.mjs'

const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const readJson = async file => JSON.parse(await readFile(file, 'utf8'))

export function checkT7Report(report, scenario, prepared, expected) {
  const { difficulty, seed, seconds, engineVersion, published, samples, opening, packageEvidence } = report
  assert.deepEqual([report.races, difficulty, seed, seconds], [scenario.races, scenario.difficulty, scenario.seed, scenario.seconds],
    scenario.name + ' game settings')
  assert.equal(samples?.at(-1)?.second, seconds, scenario.name + ' did not reach the final observation')
  assert.equal(engineVersion?.baseBuild, expected.baseBuild, scenario.name + ' SC2 base build')
  assert.ok(Number.isInteger(engineVersion.dataBuild) && engineVersion.dataBuild > 0 &&
    typeof engineVersion.dataVersion === 'string' && engineVersion.dataVersion.trim(),
    scenario.name + ' missing SC2 data build')
  assert.equal(prepared.mapSha256, scenario.sha256, scenario.name + ' preflight map')
  requirePreparedPackages(prepared, report.mapSha256, packageEvidence.before)
  requirePreparedPackages(prepared, report.mapSha256, packageEvidence.after)
  const identity = consistentPackageIdentity(packageEvidence, expected.testRef)
  assert.ok(identity, scenario.name + ' incomplete or changed dependencies')
  assert.deepEqual(identity.roots, scenario.dependencies, scenario.name + ' dependency order')
  const versions = new Map(identity.packages)
  assert.equal(versions.get(expected.testRef), expected.testSha256, scenario.name + ' ViseAI controller version')
  assert.equal(versions.get(expected.schemaRef), expected.schemaSha256, scenario.name + ' schema version')
  for (const owner of expected.owners) {
    const mounted = packageEvidence.before.packages.find(row => row.reference === owner.ref)
    assert.ok(mounted?.dependencies?.includes(expected.schemaRef), owner.ref + ' did not declare the schema')
    if (owner.sha256 !== undefined) assert.equal(mounted.sha256, owner.sha256, owner.ref + ' package differs from the case')
  }

  for (const [index, value] of Object.entries({ 0: 4242, 161: 1, 162: 1, 163: 3, 164: 8, 734: 3, 735: 3 })) {
    assert.equal(published?.[index], value, scenario.name + ' telemetry ' + index)
  }
  const melee = published[684]
  assert.ok(Number.isInteger(melee) && Math.floor(melee / 1_000_000) > 0 && Math.floor(melee / 1000) % 1000 > 0,
    scenario.name + ' missing melee entry calls')
  assert.ok(Number.isInteger(opening?.loop) && opening.loop > 0 && Array.isArray(opening.units), scenario.name + ' missing opening snapshot')
  const economies = scenario.workers.map((type, index) => {
    const player = index + 1
    const telemetry = published[726 + index]
    const initial = opening.units.filter(unit => unit.owner === player && unit.name === type).length
    const peak = Math.max(...samples.map(sample => sample['names' + player]?.[type] ?? 0))
    assert.ok(Number.isInteger(telemetry) && telemetry > 1000 && telemetry < 2000, scenario.name + ' inactive economy P' + player)
    assert.ok(initial > 0 && peak > initial, scenario.name + ' no observed growth for ' + type)
    return { player, worker: type, initial, peak, telemetryWorkers: telemetry - 1000 }
  })
  return { engineVersion, identity, economies }
}

export async function verifyT7Map(scenario, expected) {
  const base = expected.baseMap
  assert.equal(hash(await readFile(base)), expected.baseMapSha256, 'The source Amphion map changed')
  const inherited = await readArchiveDependencies(base)
  assert.deepEqual(scenario.dependencies.slice(0, inherited.length), inherited, scenario.name + ' base dependencies')
  const script = await readFile(scenario.script, 'utf8')
  const { bytes } = await packPortCheckMap(base, { script, dependencies: scenario.dependencies.slice(inherited.length) })
  assert.equal(hash(bytes), scenario.sha256, scenario.name + ' rebuilt map')
  assert.deepEqual(await readArchiveDependencies(bytes), scenario.dependencies, scenario.name + ' map dependencies')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [evidenceFile, ...files] = process.argv.slice(2)
  assert.ok(evidenceFile && files.length === 2, 'Usage: node verify-t7.mjs EVIDENCE.json NOD-UED.json EMPIRE-DRAGONS.json')
  const expected = await readJson(evidenceFile)
  assert.deepEqual(expected.scenarios.map(scenario => scenario.name), ['Nod-UED', 'Empire-Dragons'])
  const matches = []
  for (const [index, file] of files.entries()) {
    const scenario = expected.scenarios[index]
    await verifyT7Map(scenario, expected)
    const [prepared, report] = await Promise.all([readJson(scenario.receipt), readJson(file)])
    matches.push({ name: scenario.name, report: file, ...checkT7Report(report, scenario, prepared, expected) })
  }
  assert.deepEqual(matches[0].engineVersion, matches[1].engineVersion, 'SC2 build changed between scenarios')
  assert.deepEqual(matches[0].identity, matches[1].identity, 'Packages changed between scenarios')
  console.log(JSON.stringify({ test: 'T7', status: 'PASS', matches }, null, 2))
}
