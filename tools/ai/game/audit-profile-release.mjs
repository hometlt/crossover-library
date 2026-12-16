// Compare the owner and controller packages in profile preflights with the acceptance queue.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { requirePreparedPackages } from './package-fingerprints.mjs'
import { verifyCampaignQueue } from './score-match-matrix.mjs'
import { loadStockOpponentAudit } from './stock-opponent-evidence.mjs'

const VISE = 'file:Mods/crossover-library/mods/ViseAI.SC2Mod'
const T7 = 'Owner profiles (T7)'
const T11 = 'Scion files (T11)'
const read = async file => JSON.parse((await readFile(file, 'utf8')).replace(/^\uFEFF/u, ''))
const SHA256 = /^[a-f0-9]{64}$/u

function packageHashes(graph) {
  const packages = new Map(graph.packages.map(item => [item.reference, item.sha256]))
  assert.equal(packages.size, graph.packages.length, 'Duplicate preflight package references')
  assert.ok([...packages.values()].every(hash => SHA256.test(hash)), 'Invalid preflight package hash')
  return packages
}

export function compareProfilePackage(reference, preflight, queued) {
  const prepared = preflight.get(reference) ?? null
  const planned = queued.get(reference) ?? null
  const status = prepared === null ? 'missing-preflight' :
    planned === null ? 'missing-queued' : prepared === planned ? 'exact' : 'different'
  return { reference, prepared, planned, status }
}

async function readPreflight(directory, receipt, mapSha256, baseBuild, expectedGraph) {
  const prepared = await read(path.resolve(directory, receipt))
  // Older build-only snapshots carry the build pin in the diagnostic manifest.
  if (prepared.expectedBaseBuild !== undefined) {
    assert.equal(prepared.expectedBaseBuild, baseBuild, receipt + ' SC2 base build')
  }
  assert.equal(prepared.mapSha256, mapSha256, receipt + ' map SHA-256')
  const graph = prepared.packageEvidence.before
  requirePreparedPackages(prepared, mapSha256, graph)
  if (expectedGraph !== undefined) {
    assert.deepEqual(graph, expectedGraph, 'Queued T11 preflight uses another dependency graph')
  }
  return packageHashes(graph)
}

async function audit(queuePath, t7Path, t11Path, queuedT11Path) {
  const [queue, t7, t11, { factions }] = await Promise.all([read(queuePath), read(t7Path), read(t11Path),
    read(new URL('./factions.json', import.meta.url))])
  const campaign = verifyCampaignQueue(queue, path.dirname(queuePath), factions)
  const baseBuild = queue.expectedBaseBuild
  assert.equal(t7.baseBuild, baseBuild)
  assert.equal(t11.engine.baseBuild, baseBuild)
  assert.deepEqual(t7.scenarios.map(item => item.name), ['Nod-UED', 'Empire-Dragons'])

  const t7Reads = await Promise.all(t7.scenarios.map(item =>
    readPreflight(path.dirname(t7Path), item.receipt, item.sha256, baseBuild)))
  assert.deepEqual(t7Reads[0], t7Reads[1], 'T7 dependency graphs have different package bytes')
  const t7Packages = t7Reads[0]
  assert.equal(t7Packages.get(t7.testRef), t7.testSha256)
  assert.equal(t7Packages.get(t7.schemaRef), t7.schemaSha256)
  const t7Owners = new Set(t7.owners.map(owner => owner.ref))

  const t11Ids = new Set(t11.cases.map(item => item.id))
  assert.equal(t11Ids.size, 9, 'Expected the full T11 installation')
  assert.equal(t11.cases.length, t11Ids.size, 'Duplicate T11 case')
  assert.ok(t11Ids.has('Bridge-with') && t11Ids.has('Bridge-without'), 'Missing T11 bridge controls')
  const t11Reads = await Promise.all(t11.cases.map(async item => ({
    item, packages: await readPreflight(path.dirname(t11Path), item.expected, item.mapSha256, baseBuild),
  })))
  const t11Active = new Map()
  for (const { item, packages } of t11Reads) {
    if (item.form !== 'lobby' || item.mode !== 3 || !item.patched || !item.withVise) continue
    assert.ok(!t11Active.has(item.race), 'Duplicate T11 active race: ' + item.race)
    t11Active.set(item.race, { id: item.id, packages })
  }

  const queuedScion = new Map()
  if (queuedT11Path !== undefined) {
    const diagnostic = await read(queuedT11Path)
    assert.equal(diagnostic.test, 'T11-queued-generic')
    assert.equal(diagnostic.engine.baseBuild, baseBuild)
    assert.equal(diagnostic.acceptance.releaseSha256, campaign.viseSha256)
    const graphKey = diagnostic.acceptance.packageGraphSha256
    assert.equal(loadStockOpponentAudit(queue, path.dirname(queuePath)).get(graphKey)?.status, 'verified',
      'Queued T11 needs the audited opponent graph')
    assert.equal(diagnostic.cases.length, t11Active.size)
    for (const item of diagnostic.cases) {
      assert.equal(item.id, t11Active.get(item.race)?.id, 'Unexpected queued T11 case')
      assert.ok(!queuedScion.has(item.race) && item.form === 'lobby' && item.route === 'generic' &&
        item.mode === 3 && item.withVise === true && item.patched === false, 'Invalid queued T11 case')
      assert.equal(item.releaseSha256, campaign.viseSha256)
      assert.equal(item.packageGraphSha256, graphKey)
      const packages = await readPreflight(path.dirname(queuedT11Path), item.expected, item.mapSha256, baseBuild,
        queue.packageGraphs[graphKey])
      queuedScion.set(item.race, { id: item.id, graphKey, packages })
    }
  }

  const findings = []
  for (const name of campaign.active) {
    const plans = campaign.plans.filter(item => item.faction === name)
    const graph = packageHashes(queue.packageGraphs[plans[0].matches[0].packageGraphSha256])
    const faction = factions[name]
    const gated = gate => plans.filter(item => item.gates?.includes(gate)).map(item => item.id)
    const t7Plans = gated(T7)
    const t11Plans = gated(T11)
    if (t7Plans.length > 0) {
      const owners = faction.deps.filter(reference => t7Owners.has(reference))
      assert.ok(owners.length > 0, 'No owner package in T7 for ' + name)
      findings.push({ faction: name, gate: T7, plans: t7Plans, cases: t7.scenarios.map(item => item.name),
        controller: t7.testRef === VISE ? compareProfilePackage(VISE, t7Packages, graph) :
          { status: 'test-build-equivalence-open', reference: t7.testRef,
            prepared: t7.testSha256, releaseReference: VISE, planned: graph.get(VISE) },
        packages: [...owners, t7.schemaRef].map(reference => compareProfilePackage(reference, t7Packages, graph)) })
    }
    if (t11Plans.length > 0) {
      const active = t11Active.get(faction.race)
      assert.ok(active, 'No active T11 case for ' + faction.race)
      const queued = queuedScion.get(faction.race)
      if (queued) {
        assert.ok(plans.every(plan => plan.matches.every(match => match.packageGraphSha256 === queued.graphKey)),
          'Queued T11 does not cover all matches for ' + name)
      }
      const selected = queued ?? active
      findings.push({ faction: name, gate: T11, plans: t11Plans, cases: [selected.id],
        ...(queued && { route: 'queued-generic', ownerControlCase: active.id }),
        controller: compareProfilePackage(VISE, selected.packages, graph),
        packages: faction.deps.map(reference => compareProfilePackage(reference, selected.packages, graph)) })
    }
  }
  const differences = findings.filter(row => [row.controller, ...row.packages].some(item => item.status !== 'exact'))
  return { expectedBaseBuild: baseBuild, viseSha256: campaign.viseSha256,
    auditedFactions: new Set(findings.map(row => row.faction)).size,
    diagnostics: { T7: t7.scenarios.length, T11: t11Reads.length, ...(queuedT11Path && { queuedT11: queuedScion.size }) },
    exactMatches: findings.length - differences.length,
    differences, findings }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [queue, t7, t11, queuedT11, ...extra] = process.argv.slice(2)
  assert.ok(queue && t7 && t11 && extra.length === 0,
    'Usage: node audit-profile-release.mjs QUEUE.json T7.json T11.json [T11-queued-generic.json]')
  const result = await audit(path.resolve(queue), path.resolve(t7), path.resolve(t11), queuedT11 && path.resolve(queuedT11))
  console.log(JSON.stringify(result, null, 2))
  if (result.differences.length > 0) process.exitCode = 1
}
