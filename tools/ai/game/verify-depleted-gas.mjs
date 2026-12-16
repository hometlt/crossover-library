import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { replayTag, SCENARIO_CLOCK_RATE as clock } from './tech-coverage.mjs'

const scenario = 'F10DepletedGas'
const fields = ['stage', 'dry', 'before', 'remaining', 'originalAlive', 'order', 'ready', 'income', 'gasGain',
  'sourceX16', 'sourceY16', 'targetX16', 'targetY16', 'wanted']
const tag = event => replayTag(event.unitTagIndex, event.unitTagRecycle)
const ownRefineryStart = event => event.event === 'UnitInit' &&
  event.unitTypeName === 'Refinery' && event.controlPlayerId === 1
const near = (event, x16, y16) => Math.hypot(event.x - x16 / 16, event.y - y16 / 16) <= 2

export function scoreDepletedGas(report, events, end, control = false) {
  const values = Object.fromEntries(fields.map((field, index) => [field, report.published?.[811 + index]]))
  const { stage, dry, before, remaining, originalAlive, order, ready, income, gasGain,
    sourceX16, sourceY16, targetX16, targetY16, wanted } = values
  const starts = events.filter(event => event.gameloop < end && ownRefineryStart(event))
  const prior = starts.filter(event => event.gameloop < stage)
  const old = prior.length === 1 && near(prior[0], sourceX16, sourceY16) ? tag(prior[0]) : null
  const next = starts.find(event => event.gameloop >= stage && near(event, targetX16, targetY16))
  const replacement = next ? tag(next) : null
  const isDone = event => event.event === 'UnitDone' || event.event === 'UnitBorn'
  const oldReady = old !== null && events.some(event =>
    isDone(event) && tag(event) === old && event.gameloop >= prior[0].gameloop && event.gameloop < stage)
  const finish = replacement === null ? undefined : events.find(event => isDone(event) && tag(event) === replacement &&
    event.gameloop >= next.gameloop && event.gameloop < end && Math.abs(event.gameloop - ready) <= 2 * clock)
  const checks = {
    staged: Object.values(values).every(Number.isSafeInteger) &&
      stage >= 32 * clock && stage < 150 * clock && dry >= stage && dry <= stage + clock &&
      before > 0 && remaining === 0 && wanted === 1 &&
      Math.hypot(targetX16 - sourceX16, targetY16 - sourceY16) > 4 * 16,
    originalSurvived: originalAlive === 1 && oldReady &&
      !events.some(event => event.event === 'UnitDied' && tag(event) === old && event.gameloop < end),
    response: control ? order === 0 && ready === 0 && income === 0 && gasGain === 0 && next === undefined :
      order >= dry && ready > order && income > ready && income < end && gasGain > 0 &&
      replacement !== null && replacement !== old && next.gameloop >= order - 2 && finish !== undefined,
  }
  return { scenario, pass: Object.values(checks).every(Boolean), checks, values, original: old, replacement,
    started: next?.gameloop ?? null, completed: finish?.gameloop ?? null }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [file, preflight, mode, ...rest] = process.argv.slice(2)
  assert.ok(preflight && rest.length === 0 && [undefined, '--control'].includes(mode),
    'Usage: node verify-depleted-gas.mjs REPORT.json PREFLIGHT.json [--control]')
  const { readPreparedTerranRun } = await import('./read-economy-scenario.mjs')
  const { report, run, events, gameplayLoops } = await readPreparedTerranRun(file, preflight, scenario)
  assert.equal(report.opponent.race, 'Protoss')
  const score = scoreDepletedGas(report, events, gameplayLoops, mode === '--control')
  console.log(JSON.stringify({ ...score, report: file, replay: run.replay, sha256: run.sha256 }, null, 2))
  if (!score.pass) process.exitCode = 1
}
