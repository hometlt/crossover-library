import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { replayTag, SCENARIO_CLOCK_RATE } from './tech-coverage.mjs'

const scenario = 'F9ExhaustedHome'
const fields = ['stage', 'nodes', 'bank', 'dry', 'originalAlive', 'order', 'x16', 'y16', 'ready', 'income']
const tag = event => replayTag(event.unitTagIndex, event.unitTagRecycle)

export function scoreExhaustedHome(report, events, end, control = false) {
  const values = Object.fromEntries(fields.map((field, index) => [field, report.published?.[811 + index]]))
  const { stage, nodes, bank, dry, originalAlive, order, x16, y16, ready, income } = values
  const clock = SCENARIO_CLOCK_RATE
  const isOwnHall = event => event.unitTypeName === 'CommandCenter' && event.controlPlayerId === 1
  const starts = events.filter(event => event.event === 'UnitBorn' && event.gameloop < stage && isOwnHall(event))
  const original = starts.length === 1 ? tag(starts[0]) : null
  const stayed = original !== null && !events.some(event => event.event === 'UnitDied' && tag(event) === original && event.gameloop < end)
  const foundation = events.find(event => event.event === 'UnitInit' && event.gameloop > stage && event.gameloop < end && isOwnHall(event))
  const replacement = foundation ? tag(foundation) : null
  const completion = replacement === null ? undefined : events.find(event =>
    (event.event === 'UnitDone' || event.event === 'UnitBorn') && tag(event) === replacement &&
    event.gameloop >= foundation.gameloop && Math.abs(event.gameloop - ready) <= 2 * clock)
  const checks = {
    stage: Object.values(values).every(Number.isSafeInteger) && stage >= 32 * clock && stage < 64 * clock &&
      dry >= stage && dry <= stage + clock && nodes >= 4 && bank === 400,
    original: originalAlive === 1 && stayed,
    response: control
      ? order === 0 && ready === 0 && income === 0 && foundation === undefined
      : order >= dry && ready > order && income > ready && income < end &&
        replacement !== null && replacement !== original && completion !== undefined && foundation.gameloop >= order - 2 &&
        Math.hypot(foundation.x - x16 / 16, foundation.y - y16 / 16) <= 2 &&
        Math.hypot(starts[0]?.x - x16 / 16, starts[0]?.y - y16 / 16) > 8,
  }
  return { scenario, pass: Object.values(checks).every(Boolean), checks, values, original, replacement,
    started: foundation?.gameloop ?? null, completed: completion?.gameloop ?? null }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [file, preflight, mode, ...rest] = process.argv.slice(2)
  assert.ok(preflight && rest.length === 0 && [undefined, '--control'].includes(mode),
    'Usage: node verify-exhausted-home.mjs REPORT.json PREFLIGHT.json [--control]')
  const { readPreparedTerranRun } = await import('./read-economy-scenario.mjs')
  const { report, run, events, gameplayLoops } = await readPreparedTerranRun(file, preflight, scenario)
  assert.equal(report.opponent.race, 'Protoss')
  const score = scoreExhaustedHome(report, events, gameplayLoops, mode === '--control')
  console.log(JSON.stringify({ ...score, report: file, replay: run.replay, sha256: run.sha256 }, null, 2))
  if (!score.pass) process.exitCode = 1
}
