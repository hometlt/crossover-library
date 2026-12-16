import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { readArchiveDependencies, requirePreparedPackages } from './package-fingerprints.mjs'
import { packPortCheckMap } from './port-check-archive.mjs'

const readJson = async file => JSON.parse(await readFile(file, 'utf8'))
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const VISE = 'file:Mods/crossover-library/mods/ViseAI.SC2Mod'
const SCION = 'file:Mods/crossover-allraces/mods/scion-data.SC2Mod'

export function requireT11PackagePins(receipt, expected) {
  const packages = new Map(receipt.packageEvidence.before.packages.map(row => [row.reference, row.sha256]))
  if (Object.hasOwn(expected, 'releaseSha256')) {
    assert.equal(packages.get(VISE) ?? null, expected.releaseSha256, 'T11 ViseAI release differs from the case')
  }
  if (Object.hasOwn(expected, 'scionSha256')) {
    assert.equal(packages.get(SCION) ?? null, expected.scionSha256, 'T11 Scion package differs from the case')
  }
  if (expected.route === 'generic') {
    assert.equal(hash(JSON.stringify(receipt.packageEvidence.before)), expected.packageGraphSha256,
      'The generic T11 case must use the scored Scion graph')
  }
}

export function checkScion(report, expected) {
  const published = report.published
  assert.equal(published?.[0], 4242, 'No diagnostic telemetry')
  if (expected.form === 'bridge') {
    assert.equal(published[199], 7, 'Bridge probe did not meet its mode and fallback checks')
    return { bridgeProbe: 7 }
  }
  assert.equal(expected.form, 'lobby')
  assert.equal(published[166], expected.mask, 'Selectable race flags differ')
  for (const field of [167, 168, 161]) {
    assert.equal(published[field], expected.code, 'The engine did not select ' + expected.race + ' in lobby field ' + field)
  }
  for (const field of [162, 163, 164, 165]) {
    assert.ok(Number.isInteger(published[field]) && published[field] >= 0, 'Invalid dispatch field ' + field)
  }
  assert.equal(published[165], expected.mode, 'The recorded melee mode differs')
  if (expected.route === 'generic') {
    assert.ok(expected.mode === 3 && expected.withVise && !expected.patched, 'Invalid generic T11 case')
    assert.ok(published[162] === 0 && published[163] > 0 && published[164] === published[163],
      'Expected only generic melee dispatch')
    assert.equal(published[171], 4, 'The generic entry did not start ViseAI')
  } else {
    assert.equal(published[163], 0, 'The generic handler was called instead of the owner entry')
    if (expected.patched) {
      assert.equal(published[169], expected.mode || 1, 'Owner entry did not select the requested route')
      assert.equal(published[170], Number(expected.withVise), 'Owner bridge availability differs')
      assert.equal(published[171], expected.mode === 3 ? 4 : 0, 'Unexpected ViseAI startup status')
    }
    if (expected.mode === 3) {
      assert.ok(published[162] > 0 && published[164] >= published[162], 'No bridge dispatch from the owner')
    } else {
      assert.deepEqual([published[162], published[164]], [0, 0], 'ViseAI counted a game AI callback in an inactive mode')
    }
  }
  const { worker, hall } = expected.roster
  const own = report.opening?.units?.filter(unit => unit.owner === 2) ?? []
  assert.ok(report.opening?.loop > 0 && own.some(unit => unit.name === hall), 'Initial race hall is absent')
  const initial = own.filter(unit => unit.name === worker).length
  const samples = report.samples ?? []
  assert.ok(initial > 0 && samples.some(row => row.second >= 300), 'No observed workers through the economic window')
  const peak = Math.max(...samples.map(row => row.names2?.[worker] ?? 0))
  if (expected.mode === 2) assert.equal(peak, initial, 'The disabled computer still grew')
  else assert.ok(peak > initial, 'The requested route never developed workers')
  return { race: expected.race, mode: expected.mode, initial, peak, ownerMode: published[169] ?? null,
    bridgeCalls: published[162], ...(expected.route === 'generic' && { genericCalls: published[163] }) }
}

export async function verifyT11Case(manifestDirectory, report, expected, baseBuild) {
  const receipt = await readJson(path.resolve(manifestDirectory, expected.expected))
  assert.deepEqual([report.races, report.difficulty, report.seed, report.seconds],
    [receipt.races, receipt.difficulty, receipt.seed, receipt.seconds])
  assert.equal(report.samples?.at(-1)?.second, receipt.seconds, 'Last game sample is absent')
  assert.equal(report.engineVersion?.baseBuild, baseBuild, 'SC2 base build differs')
  assert.equal(report.packageEvidence?.consistent, true, 'Map or dependencies changed during the game')
  assert.equal(receipt.mapSha256, expected.mapSha256, 'Preflight map differs from the case')
  requirePreparedPackages(receipt, report.mapSha256, report.packageEvidence.before)
  requirePreparedPackages(receipt, report.mapSha256, report.packageEvidence.after)
  requireT11PackagePins(receipt, expected)
  // The shared map may already contain the next scenario.
  let preparedMap
  if (expected.mapRecipe) {
    const { base, script, dependencies, fixtureCatalog } = expected.mapRecipe
    preparedMap = (await packPortCheckMap(path.resolve(manifestDirectory, base), {
      script: await readFile(path.resolve(manifestDirectory, script), 'utf8'), dependencies,
      ...(fixtureCatalog === undefined ? {} : { fixtureCatalog: path.resolve(manifestDirectory, fixtureCatalog) }),
    })).bytes
  } else {
    preparedMap = await readFile(path.resolve(manifestDirectory, expected.map))
  }
  assert.equal(hash(preparedMap), receipt.mapSha256, 'Prepared map bytes differ')
  assert.deepEqual(await readArchiveDependencies(preparedMap), receipt.packageEvidence.before.roots)
  return checkScion(report, expected)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [installation, ...pairs] = process.argv.slice(2)
  assert.ok(installation && pairs.length >= 2 && pairs.length % 2 === 0,
    'Usage: node verify-t11.mjs INSTALLATION.json CASE REPORT.json [CASE REPORT.json ...]')
  const manifest = await readJson(installation)
  const directory = path.dirname(path.resolve(installation))
  const cases = new Map(manifest.cases.map(entry => [entry.id, entry]))
  assert.equal(cases.size, manifest.cases.length, 'Duplicate case in the installation manifest')
  if (manifest.acceptance) {
    assert.match(manifest.acceptance.releaseSha256 ?? '', /^[a-f0-9]{64}$/u, 'Expected a pinned acceptance release')
    for (const entry of manifest.cases) {
      assert.equal(entry.releaseSha256, entry.withVise ? manifest.acceptance.releaseSha256 : null,
        'T11 case differs from the listed acceptance release: ' + entry.id)
      if (entry.route === 'generic') {
        assert.equal(entry.packageGraphSha256, manifest.acceptance.packageGraphSha256,
          'T11 case differs from the scored dependency graph: ' + entry.id)
      }
    }
  }
  const matches = []
  let engine
  for (let index = 0; index < pairs.length; index += 2) {
    const caseId = pairs[index]
    const expected = cases.get(caseId)
    assert.ok(expected, 'Unknown or duplicate case: ' + caseId)
    cases.delete(caseId)
    const file = path.resolve(pairs[index + 1])
    const report = await readJson(file)
    const observation = await verifyT11Case(directory, report, expected, manifest.engine.baseBuild)
    engine ??= report.engineVersion
    assert.deepEqual(report.engineVersion, engine, 'SC2 build changed between scenarios')
    matches.push({ caseId, report: file, observation })
  }
  const complete = cases.size === 0
  const test = manifest.test === 'T11-queued-generic' ? manifest.test : 'T11'
  console.log(JSON.stringify({ test, status: complete ? 'PASS' : 'INCOMPLETE', complete, pending: [...cases.keys()], matches }, null, 2))
  if (!complete) process.exitCode = 1
}
