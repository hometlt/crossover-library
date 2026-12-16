import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { replayTag, SCENARIO_CLOCK_RATE } from './tech-coverage.mjs'

const scenario = 'F5GasCommitment'
const fields = ['stage', 'tick', 'reserve', 'cost', 'bank', 'lowOrder', 'lowAfter', 'highOrder',
  'highAfter', 'buildCommand', 'queueTick', 'siteX', 'siteY']

export function scoreGasCommitment(report, events, end, candidate) {
  const values = Object.fromEntries(fields.map((key, index) => [key, report.published?.[811 + index]]))
  const { stage, tick, reserve, cost, bank, lowOrder, lowAfter, highOrder, highAfter,
    buildCommand, queueTick, siteX, siteY } = values
  const limit = tick + 60 * SCENARIO_CLOCK_RATE
  const window = events.filter(event => event.controlPlayerId === 1 && event.gameloop < end)
  const factories = window.filter(event => event.event === 'UnitInit' && event.unitTypeName === 'Factory' &&
    Math.hypot(event.x - siteX, event.y - siteY) <= 3)
  const foundation = factories.find(event => event.gameloop > tick)
  const births = window.filter(event => event.event === 'UnitBorn' && event.unitTypeName === 'Reaper')
  const birth = births.find(event => event.gameloop > queueTick && event.gameloop <= limit)
  const ownerTag = birth && replayTag(birth.creatorUnitTagIndex, birth.creatorUnitTagRecycle)
  const queues = report.samples.filter(row => row.loop >= queueTick && row.loop < (birth?.gameloop ?? 0))
    .flatMap(row => (row.productionOrders ?? []).filter(order => order.maker === 'Barracks' && order.progress > 0 &&
      order.products?.length === 1 && order.products[0].kind === 'unit' && order.products[0].name === 'Reaper')
      .map(order => ({ ...order, loop: row.loop })))
  const tags = new Set(queues.map(order => order.tag))
  const queue = queues.find(order => !ownerTag || [String(order.tag), String(Number(order.tag) - 2 ** 32)].includes(ownerTag))
  const checks = {
    staged: Object.values(values).every(Number.isSafeInteger) && tick >= 20 * SCENARIO_CLOCK_RATE && tick < end &&
      reserve === 100 && cost === 50 && bank === reserve + cost - 1 && buildCommand === 1 &&
      siteX > 0 && siteY > 0 && factories.every(event => event.gameloop > tick),
    nativeQueue: stage === 4 && queueTick >= tick && queueTick <= tick + SCENARIO_CLOCK_RATE &&
      tags.size === 1 && queue !== undefined,
    replayBirth: birth !== undefined && births.every(event => event.gameloop > tick),
    nativeSpend: candidate ? lowOrder === 0 && lowAfter === bank && highOrder === 1 && highAfter === reserve
      : lowOrder === 1 && lowAfter === bank - cost && highOrder === 0 && highAfter === 0,
    factoryFunded: !candidate || foundation !== undefined,
  }
  const pass = Object.values(checks).every(Boolean)
  const status = pass ? 'passed' : checks.staged && checks.nativeQueue && checks.replayBirth && !checks.nativeSpend
    ? 'failed' : 'incomplete'
  return { pass, status, checks, values, orderLoop: queue?.loop ?? null,
    producerTag: queue?.tag ?? null, birthLoop: birth?.gameloop ?? null, foundationLoop: foundation?.gameloop ?? null }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [oldReport, oldPreflight, newReport, newPreflight] = process.argv.slice(2)
  assert.ok(newPreflight && process.argv.length === 6,
    'Usage: node verify-gas-commitment.mjs CONTROL.json CONTROL_PREFLIGHT.json CANDIDATE.json CANDIDATE_PREFLIGHT.json')
  const { readPreparedTerranRun, requireComparableTerranRuns } = await import('./read-economy-scenario.mjs')
  const [control, candidate] = await Promise.all([
    readPreparedTerranRun(oldReport, oldPreflight, scenario),
    readPreparedTerranRun(newReport, newPreflight, scenario),
  ])
  requireComparableTerranRuns(control, candidate)
  const score = (data, changed, file) => ({
    ...scoreGasCommitment(data.report, data.events, data.gameplayLoops, changed),
    report: file, replay: data.run.replay, sha256: data.run.sha256,
  })
  const baseline = score(control, false, oldReport)
  const experiment = score(candidate, true, newReport)
  const pass = baseline.pass && experiment.pass
  console.log(JSON.stringify({ scenario, pass, control: baseline, candidate: experiment }, null, 2))
  if (!pass) process.exitCode = 1
}
