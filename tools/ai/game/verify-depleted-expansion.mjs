import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { replayTag, SCENARIO_CLOCK_RATE } from './tech-coverage.mjs'

const scenario = 'F8DepletedExpansion'
const fields = ['stage', 'depletedNodes', 'x16', 'y16', 'visible', 'order', 'targetX16', 'targetY16', 'targetOre']

export function scoreDepletedExpansion(report, events, end, control = false) {
  const values = Object.fromEntries(fields.map((field, index) => [field, report.published?.[811 + index]]))
  const { stage, depletedNodes, x16, y16, visible, order, targetX16, targetY16, targetOre } = values
  const clock = SCENARIO_CLOCK_RATE
  const distance = Math.hypot(targetX16 - x16, targetY16 - y16) / 16
  const foundation = events.find(event => event.event === 'UnitInit' && event.unitTypeName === 'CommandCenter' &&
    event.controlPlayerId === 1 && event.gameloop > stage && event.gameloop < end)
  const tag = foundation ? replayTag(foundation.unitTagIndex, foundation.unitTagRecycle) : null
  const checks = {
    stage: Object.values(values).every(Number.isSafeInteger) && stage >= 32 * clock && stage < 64 * clock &&
      depletedNodes >= 4 && x16 > 0 && y16 > 0 && visible >= stage && visible <= order,
    selection: order > stage && order < end && targetX16 > 0 && targetY16 > 0 &&
      (control ? distance <= 4 && targetOre === 0 : distance > 8 && targetOre > 0),
    replay: tag !== null && foundation.gameloop >= order - 2 &&
      Math.hypot(foundation.x - targetX16 / 16, foundation.y - targetY16 / 16) <= 2,
  }
  return { scenario, pass: Object.values(checks).every(Boolean), checks, values,
    foundation: tag === null ? null : { tag, loop: foundation.gameloop } }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [file, preflight, mode, ...rest] = process.argv.slice(2)
  assert.ok(preflight && rest.length === 0 && [undefined, '--control'].includes(mode),
    'Usage: node verify-depleted-expansion.mjs REPORT.json PREFLIGHT.json [--control]')
  const { readPreparedTerranRun } = await import('./read-economy-scenario.mjs')
  const { report, run, events, gameplayLoops } = await readPreparedTerranRun(file, preflight, scenario)
  assert.equal(report.opponent.race, 'Protoss')
  const score = scoreDepletedExpansion(report, events, gameplayLoops, mode === '--control')
  console.log(JSON.stringify({ ...score, report: file, replay: run.replay, sha256: run.sha256 }, null, 2))
  if (!score.pass) process.exitCode = 1
}
