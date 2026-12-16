import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { requirePreparedPackages } from './package-fingerprints.mjs'
import { packPortCheckMap } from './port-check-archive.mjs'

const release = 'file:Mods/crossover-library/mods/ViseAI.SC2Mod'
const expectedCases = [
  { attack: 0, armor: 0, lostLife: 5 },
  { attack: 1, armor: 0, lostLife: 6 },
  { attack: 0, armor: 1, lostLife: 3 },
  { attack: 1, armor: 1, lostLife: 4 },
]

export function scoreUpgradeEffects(published) {
  assert.equal(published?.[0], 4242, 'Missing Galaxy instrumentation marker')
  assert.equal(published[199], 7, 'The four shots did not complete')
  return expectedCases.map((expected, index) => {
    const field = 200 + index * 4
    const eventDamage = published[field + 2]
    const result = { attack: published[field], armor: published[field + 1], lostLife: published[field + 3] / 256 }
    assert.ok(Number.isInteger(eventDamage) && eventDamage > 0, 'No damage event from the Marine in case ' + (index + 1))
    assert.deepEqual(result, expected, 'Wrong upgrade level or target life in case ' + (index + 1))
    return { ...result, eventAmount: eventDamage / 256 }
  })
}

export async function verifyUpgradeEffects(report, prepared) {
  assert.equal(prepared.status, 'built')
  const inputs = ({ races, difficulty, seed, seconds }) => ({ races, difficulty, seed, seconds })
  assert.deepEqual(inputs(prepared), { races: ['Terran', 'Terran'], difficulty: 'Medium', seed: 5, seconds: 30 })
  assert.deepEqual(inputs(report), inputs(prepared))
  assert.equal(report.samples?.at(-1)?.second, prepared.seconds)
  const expectedBuild = Object.hasOwn(prepared, 'expectedBaseBuild') ? prepared.expectedBaseBuild : 98310
  assert.ok(Number.isInteger(expectedBuild) && expectedBuild > 0, 'Invalid prepared SC2 base build')
  assert.equal(report.engineVersion?.baseBuild, expectedBuild, 'SC2 base build differs from preflight')
  assert.ok(report.engineVersion.dataBuild > 0 && report.engineVersion.dataVersion, 'No game data identity')
  assert.equal(report.packageEvidence?.consistent, true)
  assert.ok(report.packageEvidence.before.roots.includes(release), 'Missing ViseAI dependency')
  requirePreparedPackages(prepared, report.mapSha256, report.packageEvidence.before)
  assert.deepEqual(report.packageEvidence.after, report.packageEvidence.before)

  const base = fileURLToPath(new URL('../../../../../Maps/Amphion.SC2Map', import.meta.url))
  const script = await readFile(new URL('./UpgradeEffect.galaxy', import.meta.url), 'utf8')
  const { bytes } = await packPortCheckMap(base, { script, dependencies: [release] })
  assert.equal(createHash('sha256').update(bytes).digest('hex'), report.mapSha256, 'G2 map differs from Amphion with the checked fixture')
  return scoreUpgradeEffects(report.published)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [reportFile, preflightFile] = process.argv.slice(2)
  assert.ok(reportFile && preflightFile, 'Usage: node verify-upgrade-effect.mjs <report.json> <preflight.json>')
  const read = async file => JSON.parse(await readFile(file, 'utf8'))
  const [report, prepared] = await Promise.all([read(reportFile), read(preflightFile)])
  console.log(JSON.stringify({ status: 'PASS', report: reportFile, cases: await verifyUpgradeEffects(report, prepared) }, null, 2))
}
