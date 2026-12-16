import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { replayTag, SCENARIO_CLOCK_RATE } from './tech-coverage.mjs'

const scenario = 'C10AreaAim'
const fields = ['born', 'eligible', 'order', 'impact', 'hits', 'damageA16', 'damageB16', 'x16', 'y16', 'gap16', 'aimOffset16']

export function scoreAreaAim(report, events, end, control = false) {
  const values = Object.fromEntries(fields.map((name, index) => [name, report.published?.[811 + index]]))
  const { born, eligible, order, impact, hits, damageA16, damageB16, x16, y16, gap16, aimOffset16 } = values
  const from = 24 * SCENARIO_CLOCK_RATE
  const through = born + 10 * SCENARIO_CLOCK_RATE
  const staged = Object.values(values).every(Number.isSafeInteger) &&
    born >= from && born < from + 4 * SCENARIO_CLOCK_RATE && eligible >= born && eligible <= through &&
    end > through && gap16 > 32 && gap16 < 64 && x16 > 0 && y16 > 0
  const births = events.filter(event => event.event === 'UnitBorn' && event.gameloop >= born - 2 && event.gameloop <= born + 4)
  const tags = (type, player, radius) => births.filter(event => event.unitTypeName === type && event.controlPlayerId === player &&
    Math.hypot(event.x - x16 / 16, event.y - y16 / 16) <= radius)
    .map(event => replayTag(event.unitTagIndex, event.unitTagRecycle))
  const caster = tags('HighTemplar', 1, 8)
  const targets = tags('Medivac', 2, 2.75)
  const replay = caster.length === 1 && targets.length === 2 &&
    [caster[0], ...targets].every(tag => tag !== null) && new Set([caster[0], ...targets]).size === 3
  const response = control
    ? order === 0 && impact === 0 && hits === 0 && damageA16 === 0 && damageB16 === 0
    : order >= born && order <= through && impact >= order - 2 && impact <= through &&
      hits === 2 && aimOffset16 >= 0 && aimOffset16 <= 10 && damageA16 > 0 && damageB16 > 0
  return { scenario, pass: staged && replay && response, checks: { staged, replay, response }, values, caster, targets }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [reportFile, preflightFile, mode, ...rest] = process.argv.slice(2)
  assert.ok(preflightFile && rest.length === 0 && [undefined, '--control'].includes(mode),
    'Usage: node verify-area-aim.mjs REPORT.json PREFLIGHT.json [--control]')
  const { readPreparedEconomyRun } = await import('./read-economy-scenario.mjs')
  const { report, run, events, gameplayLoops } = await readPreparedEconomyRun(reportFile, preflightFile, scenario, 'Protoss')
  assert.equal(report.opponent.race, 'Terran')
  const result = scoreAreaAim(report, events, gameplayLoops, mode === '--control')
  console.log(JSON.stringify({ ...result, report: reportFile, replay: run.replay, sha256: run.sha256 }, null, 2))
  if (!result.pass) process.exitCode = 1
}
