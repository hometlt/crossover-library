import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { replayTag, SCENARIO_CLOCK_RATE } from './tech-coverage.mjs'

const scenario = 'C8NovaMotion'
const fields = ['cast', 'visible', 'travel16', 'dodge', 'retreat', 'retained', 'progress16',
  'endNova', 'alive', 'resumed', 'spawnX16', 'spawnY16', 'created', 'check']

export function scoreNovaMotion(report, trackerEvents, end, candidate) {
  const values = Object.fromEntries(fields.map((key, index) => [key, report.published?.[811 + index]]))
  const { cast, visible, travel16, dodge, retreat, retained, progress16, endNova,
    alive, resumed, spawnX16, spawnY16, created, check } = values
  const events = trackerEvents.filter(event => event.gameloop >= created - 2 && event.gameloop < end)
  const born = (type, owner) => events.filter(event => event.event === 'UnitBorn' &&
    event.controlPlayerId === owner && event.unitTypeName === type)
  const marines = born('Marine', 1).filter(event => event.gameloop <= created + 4 &&
    Math.hypot(event.x - spawnX16 / 16, event.y - spawnY16 / 16) <= 1.5)
  const shots = born('DisruptorPhased', 2).filter(event => event.gameloop >= cast - 2 && event.gameloop <= visible + 2)
  const tag = event => replayTag(event.unitTagIndex, event.unitTagRecycle)
  const marine = marines.length === 1 ? marines[0] : null
  const shot = shots.length === 1 ? shots[0] : null
  const marineTag = marine ? tag(marine) : null
  const lost = marineTag !== null ? events.find(event => event.event === 'UnitDied' && tag(event) === marineTag) : null
  const checks = {
    staged: Object.values(values).every(Number.isSafeInteger) && created >= 20 * SCENARIO_CLOCK_RATE &&
      cast >= created && cast - created <= 32 && visible >= cast && dodge >= visible &&
      check > dodge && check - dodge <= 4 && endNova > check && endNova < end && travel16 >= 16 &&
      spawnX16 > 0 && spawnY16 > 0,
    replay: marineTag !== null && shot !== null && tag(shot) !== null,
    nativeRetreat: candidate ? retreat === 0 && retained === 1 : retreat === 1 && retained === 0,
    survivalAndResume: !candidate || (alive === 1 && progress16 >= 8 && resumed >= endNova &&
      resumed - endNova <= 8 * SCENARIO_CLOCK_RATE && resumed < end && (!lost || lost.gameloop > resumed)),
  }
  const pass = Object.values(checks).every(Boolean)
  return { pass, status: pass ? 'passed' : checks.staged && checks.replay ? 'failed' : 'incomplete',
    checks, values, marineTag, novaTag: shot ? tag(shot) : null, lossLoop: lost?.gameloop ?? null }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [controlReport, controlPreflight, candidateReport, candidatePreflight] = process.argv.slice(2)
  assert.ok(candidatePreflight && process.argv.length === 6,
    'Usage: node verify-nova-motion.mjs CONTROL.json CONTROL_PREFLIGHT.json CANDIDATE.json CANDIDATE_PREFLIGHT.json')
  const { readPreparedTerranRun, requireComparableTerranRuns } = await import('./read-economy-scenario.mjs')
  const [control, candidate] = await Promise.all([
    readPreparedTerranRun(controlReport, controlPreflight, scenario),
    readPreparedTerranRun(candidateReport, candidatePreflight, scenario),
  ])
  requireComparableTerranRuns(control, candidate)
  assert.equal(control.report.opponent.race, 'Protoss')
  const score = (data, changed, file) => ({
    ...scoreNovaMotion(data.report, data.events, data.gameplayLoops, changed),
    report: file, replay: data.run.replay, sha256: data.run.sha256,
  })
  const baseline = score(control, false, controlReport)
  const experiment = score(candidate, true, candidateReport)
  const pass = baseline.pass && experiment.pass
  console.log(JSON.stringify({ scenario, pass, control: baseline, candidate: experiment }, null, 2))
  if (!pass) process.exitCode = 1
}
