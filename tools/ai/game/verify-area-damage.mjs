import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { replayTag, SCENARIO_CLOCK_RATE } from './tech-coverage.mjs'

const scenario = 'C9AreaDamage'
const friendlyScenario = 'C9FriendlyArea'
const longFlightScenario = 'C9LongFlight'
const overlapScenario = 'C9AreaOverlap'
const fields = ['born', 'order', 'launch', 'impact', 'dodge', 'progress16', 'escaped',
  'alive', 'x16', 'y16', 'exposed', 'controlTicks']
const stages = [
  { name: 'persistent', unit: 'Marine', caster: 'HighTemplar' },
  { name: 'projectile', unit: 'Marine', caster: 'Infestor' },
  { name: 'airOnly', unit: 'VikingFighter', ground: 'Marine' },
]

export function scoreAreaDamage(report, events, end) {
  const configured = report.match?.rules?.scenario
  const friendly = configured === friendlyScenario
  const longFlight = configured === longFlightScenario
  const overlap = configured === overlapScenario
  const phases = Object.fromEntries(stages.map(({ name, unit, caster, ground }, index) => {
    const values = Object.fromEntries(fields.map((field, offset) => [field, report.published?.[811 + 12 * index + offset]]))
    if (longFlight && name === 'projectile') values.latePrediction = report.published?.[847]
    if (overlap && name === 'airOnly') {
      values.overlapStaged = report.published?.[847]
      values.secondFieldDistance16 = report.published?.[848]
      values.clearOfBoth = report.published?.[849]
    }
    const { born, order, launch, impact, dodge, progress16, escaped, alive, x16, y16, exposed, controlTicks } = values
    const stagedTick = (24 + index * 26) * SCENARIO_CLOCK_RATE
    const births = events.filter(event => event.event === 'UnitBorn' && event.gameloop >= born - 2 && event.gameloop <= born + 4)
    const uniqueTag = (type, owner, radius) => {
      const candidates = births.filter(event => event.controlPlayerId === owner && event.unitTypeName === type &&
        Math.hypot(event.x - x16 / 16, event.y - y16 / 16) <= radius)
      return candidates.length === 1 ? replayTag(candidates[0].unitTagIndex, candidates[0].unitTagRecycle) : null
    }
    const unitTag = uniqueTag(unit, 1, 1.5)
    const casterTag = caster ? uniqueTag(caster, friendly && name === 'persistent' ? 1 : 2, 10) : null
    const groundTag = ground ? uniqueTag(ground, 1, 2) : null
    const lost = unitTag !== null && events.some(event => event.event === 'UnitDied' &&
      event.gameloop < born + 12 * SCENARIO_CLOCK_RATE && replayTag(event.unitTagIndex, event.unitTagRecycle) === unitTag)
    const checks = {
      staged: Object.values(values).every(Number.isSafeInteger) &&
        born >= stagedTick && born < stagedTick + 4 * SCENARIO_CLOCK_RATE &&
        order >= born && order - born <= 32 && launch >= order && launch - order <= SCENARIO_CLOCK_RATE &&
        impact >= launch && impact < born + 12 * SCENARIO_CLOCK_RATE &&
        born + 12 * SCENARIO_CLOCK_RATE < end && exposed === 1 && x16 > 0 && y16 > 0,
      replay: unitTag !== null && (caster ? casterTag !== null : groundTag !== null),
      promptResponse: dodge >= launch && dodge <= launch + SCENARIO_CLOCK_RATE && progress16 >= 8 &&
        (name === 'projectile' ? dodge < impact : escaped > dodge &&
          escaped <= (name === 'airOnly' ? impact : launch + 3 * SCENARIO_CLOCK_RATE)),
      survived: alive === 1 && !lost,
      control: name === 'persistent' || controlTicks >= 4,
    }
    if (longFlight && name === 'projectile') {
      checks.retainedPrediction = Number.isSafeInteger(values.latePrediction) &&
        values.latePrediction >= launch + 3 * SCENARIO_CLOCK_RATE && values.latePrediction < impact
    }
    if (overlap && name === 'airOnly') {
      checks.staged = checks.staged && values.overlapStaged === 1
      checks.overlapExit = values.secondFieldDistance16 > 5 * 16 &&
        values.clearOfBoth > dodge && values.clearOfBoth < impact
    }
    const pass = Object.values(checks).every(Boolean)
    return [name, { pass, status: pass ? 'passed' : checks.staged && checks.replay ? 'failed' : 'incomplete',
      values, checks, unitTag, casterTag, groundTag }]
  }))
  return { scenario: friendly || longFlight || overlap ? configured : scenario, pass: Object.values(phases).every(phase => phase.pass), phases }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [reportFile, preflightFile, mode, ...extra] = process.argv.slice(2)
  const variants = { '--friendly-cast': friendlyScenario, '--long-flight': longFlightScenario, '--overlap': overlapScenario }
  assert.ok(preflightFile && extra.length === 0 && (mode === undefined || Object.hasOwn(variants, mode)),
    'Usage: node verify-area-damage.mjs REPORT.json PREFLIGHT.json [--friendly-cast|--long-flight|--overlap]')
  const expected = variants[mode] ?? scenario
  const { readPreparedTerranRun } = await import('./read-economy-scenario.mjs')
  const { report, run, events, gameplayLoops } = await readPreparedTerranRun(reportFile, preflightFile, expected)
  assert.equal(report.opponent.race, 'Protoss')
  const score = scoreAreaDamage(report, events, gameplayLoops)
  console.log(JSON.stringify({ ...score, report: reportFile, replay: run.replay, sha256: run.sha256 }, null, 2))
  if (!score.pass) process.exitCode = 1
}
