import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { requirePreparedPackages } from './package-fingerprints.mjs'
import { SCENARIO_CLOCK_RATE } from './tech-coverage.mjs'

const scenario = 'F4GasRecovery'
const upgrade = 'TerranInfantryWeaponsLevel3'
const keys = ['stage', 'release', 'extractors', 'quiet', 'minerals', 'gas', 'reopened', 'assigned',
  'firstIncome', 'minimumGas', 'queued', 'completed', 'collectedGas', 'initialBias']

export function scoreGasRecovery(report, events, gameplayEnd, mode) {
  assert.ok(['control', 'candidate'].includes(mode), 'Expected control or candidate')
  const values = Object.fromEntries(keys.map((name, index) => [name, report.published?.[811 + index]]))
  assert.ok(Object.values(values).every(Number.isSafeInteger), 'Incomplete gas recovery telemetry')
  values.initialBias -= 5
  const clock = SCENARIO_CLOCK_RATE
  const end = gameplayEnd / clock
  const completions = events.filter(event => event.event === 'Upgrade' && event.playerId === 1 &&
    event.upgradeTypeName === upgrade && event.gameloop >= 0 && event.gameloop < gameplayEnd)
  const order = report.samples.filter(row => row.loop >= values.release * clock && row.loop < gameplayEnd)
    .find(row => row.productionOrders?.some(order => order.maker === 'EngineeringBay' && order.progress > 0 &&
      order.products?.some(product => product.kind === 'upgrade' && product.name === upgrade)))
  const checks = {
    reproducedShortage: values.release >= 480 && values.release < 550 && values.extractors >= 1 &&
      values.quiet >= 6 && values.minerals === 1600 && values.gas === 175 && values.initialBias === -3,
    stayedAboveLegacyThreshold: values.minimumGas >= 150 && values.minimumGas <= values.gas,
  }
  if (mode === 'control') {
    checks.controlStayedStalled = values.stage === 2 && values.reopened === 0 && values.assigned === 0 &&
      values.collectedGas === 0 && values.firstIncome === 0 && values.queued === 0 && values.completed === 0 &&
      completions.length === 0 && order === undefined && end - values.release >= 300
  } else {
    checks.workersReturned = values.stage === 4 && values.reopened >= values.release && values.reopened <= values.release + 20 &&
      values.assigned >= values.reopened && values.firstIncome > values.assigned && values.collectedGas >= 75
    checks.realQueue = values.queued > values.firstIncome && values.completed > values.queued && values.completed < end &&
      order !== undefined && order.loop >= (values.queued - 1) * clock && order.loop < (values.completed + 1) * clock
    checks.completedInReplay = completions.length === 1 &&
      Math.abs(completions[0].gameloop - values.completed * clock) <= 2 * clock
  }
  return { pass: Object.values(checks).every(Boolean), mode, checks, values,
    evidence: { orderLoop: order?.loop ?? null, replayCompletion: completions[0]?.gameloop ?? null } }
}

async function verify(file, preflight, mode) {
  const { readEconomyScenario } = await import('./read-economy-scenario.mjs')
  const [prepared, { report, run, events, gameplayLoops }] = await Promise.all([
    readFile(preflight, 'utf8').then(JSON.parse), readEconomyScenario(file, scenario),
  ])
  const { lobbyPlayers, ...planned } = report.match
  assert.deepEqual(planned, prepared.match)
  assert.deepEqual(report.opponent, prepared.opponent)
  assert.equal(report.status, 'completed')
  assert.equal(report.observer, true)
  assert.equal(report.faction, 'Terran')
  assert.equal(report.match.controller, 'installed ViseAI')
  assert.equal(report.published[806], 32)
  assert.ok(Number.isSafeInteger(prepared.expectedBaseBuild) && prepared.expectedBaseBuild > 0)
  assert.equal(report.engineVersion?.baseBuild, prepared.expectedBaseBuild)
  assert.equal(run.gameplayEnd, gameplayLoops)
  requirePreparedPackages(prepared, report.mapSha256, report.packageEvidence.before)
  requirePreparedPackages(prepared, report.mapSha256, report.packageEvidence.after)
  return { scenario, report: file, replay: run.replay, sha256: run.sha256, ...scoreGasRecovery(report, events, gameplayLoops, mode) }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [file, preflight, mode] = process.argv.slice(2)
  assert.ok(file && preflight && ['control', 'candidate'].includes(mode) && process.argv.length === 5,
    'Usage: node verify-gas-recovery.mjs REPORT.json PREFLIGHT.json control|candidate')
  const result = await verify(file, preflight, mode)
  console.log(JSON.stringify(result, null, 2))
  if (!result.pass) process.exitCode = 1
}
