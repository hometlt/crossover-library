import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { replayTag, SCENARIO_CLOCK_RATE } from './tech-coverage.mjs'

const scenario = 'F6HallRecovery'
const keys = ['loss', 'workers', 'bank', 'oldX16', 'oldY16', 'order', 'newX16', 'newY16', 'ready', 'firstIncome']
const tag = event => replayTag(event.unitTagIndex, event.unitTagRecycle)

export function scoreHallRecovery(report, events, end, control = false) {
  const values = Object.fromEntries(keys.map((name, index) => [name, report.published?.[811 + index]]))
  const { loss, workers, bank, oldX16, oldY16, order, newX16, newY16, ready, firstIncome } = values
  const clock = SCENARIO_CLOCK_RATE
  const isHall = event => event.controlPlayerId === 1 && event.unitTypeName === 'CommandCenter'
  const near = (event, x16, y16) => Math.hypot(event.x - x16 / 16, event.y - y16 / 16) <= 2.0
  const oldHalls = events.filter(event => isHall(event) && event.event === 'UnitBorn' &&
    event.gameloop <= loss && near(event, oldX16, oldY16))
  const oldTag = oldHalls.length === 1 ? tag(oldHalls[0]) : null
  const lost = oldTag !== null && events.some(event => event.event === 'UnitDied' && tag(event) === oldTag &&
    Math.abs(event.gameloop - loss) <= 2)
  const rebuilt = events.filter(event => isHall(event) && ['UnitInit', 'UnitBorn'].includes(event.event) &&
    event.gameloop > loss && event.gameloop < end)
  const started = rebuilt.find(event => event.event === 'UnitInit' && event.gameloop >= order - 2 &&
    event.gameloop < ready && near(event, newX16, newY16))
  const replacement = started ? tag(started) : null
  const completion = replacement === null ? undefined : events.find(event =>
    (event.event === 'UnitDone' || event.event === 'UnitBorn') && tag(event) === replacement &&
    event.gameloop >= started.gameloop && Math.abs(event.gameloop - ready) <= 2 * clock)
  const checks = {
    staged: Object.values(values).every(Number.isSafeInteger) && loss >= 32 * clock && loss < 64 * clock &&
      workers >= 4 && bank === 400 && oldX16 > 0 && oldY16 > 0 && end >= loss + 100 * clock,
    lost,
    response: control
      ? order === 0 && ready === 0 && firstIncome === 0 && rebuilt.length === 0
      : order > loss && ready > order && firstIncome > ready && firstIncome < end &&
        Math.hypot(newX16 - oldX16, newY16 - oldY16) > 8 * 16 &&
        replacement !== null && replacement !== oldTag && completion !== undefined,
  }
  return { scenario, pass: Object.values(checks).every(Boolean), checks, values, oldTag, replacement,
    started: started?.gameloop ?? null, completed: completion?.gameloop ?? null }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [file, preflight, mode, ...rest] = process.argv.slice(2)
  assert.ok(preflight && rest.length === 0 && [undefined, '--control'].includes(mode),
    'Usage: node verify-hall-recovery.mjs REPORT.json PREFLIGHT.json [--control]')
  const { readPreparedTerranRun } = await import('./read-economy-scenario.mjs')
  const { report, run, events, gameplayLoops } = await readPreparedTerranRun(file, preflight, scenario)
  assert.equal(report.opponent.race, 'Protoss')
  const result = scoreHallRecovery(report, events, gameplayLoops, mode === '--control')
  console.log(JSON.stringify({ ...result, report: file, replay: run.replay, sha256: run.sha256 }, null, 2))
  if (!result.pass) process.exitCode = 1
}
