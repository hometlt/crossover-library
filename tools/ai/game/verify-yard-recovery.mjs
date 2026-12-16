import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { replayTag, SCENARIO_CLOCK_RATE } from './tech-coverage.mjs'

const scenario = 'F7YardRecovery'
const mobileType = 'EmpireMCV'
const yardType = 'EmpireConstructionYard'
const coreType = 'EmpireOreRefineryNanoCore'
const hallType = 'EmpireOreRefinery'
const tag = event => replayTag(event.unitTagIndex, event.unitTagRecycle)
const fields = ['loss', 'workers', 'bank', 'x16', 'y16', 'deploy', 'yardReady', 'hallOrder', 'hallReady', 'firstIncome']

export function scoreYardRecovery(report, events, end, control = false) {
  const values = Object.fromEntries(fields.map((field, index) => [field, report.published?.[811 + index]]))
  const { loss, workers, bank, x16, y16, deploy, yardReady, hallOrder, hallReady, firstIncome } = values
  const clock = SCENARIO_CLOCK_RATE
  const ownBirth = (event, type) => event.event === 'UnitBorn' && event.controlPlayerId === 1 && event.unitTypeName === type
  const oldUnits = new Map()
  const lostTypes = []
  for (const event of events) {
    if (event.gameloop > loss + 2) break
    const key = tag(event)
    if (key === null) continue
    if ((event.event === 'UnitInit' || event.event === 'UnitBorn') && event.controlPlayerId === 1) {
      oldUnits.set(key, event.unitTypeName)
    }
    else if (event.event === 'UnitTypeChange' && oldUnits.has(key)) {
      oldUnits.set(key, event.unitTypeName)
    }
    else if (event.event === 'UnitDied') {
      if (Math.abs(event.gameloop - loss) <= 2) lostTypes.push(oldUnits.get(key))
      oldUnits.delete(key)
    }
  }
  const mobileBirths = events.filter(event => ownBirth(event, mobileType) && Math.abs(event.gameloop - loss) <= 2 &&
    Math.hypot(event.x - x16 / 16, event.y - y16 / 16) <= 2)
  const mobile = mobileBirths.length === 1 ? tag(mobileBirths[0]) : null
  const changedTo = (type, id, from, through) => events.find(event => event.event === 'UnitTypeChange' &&
    event.unitTypeName === type && tag(event) === id && event.gameloop >= from && event.gameloop <= through)
  const newYard = mobile === null ? undefined : changedTo(yardType, mobile, deploy - 2, yardReady + 2 * clock)
  const newCores = events.filter(event => ownBirth(event, coreType) && event.gameloop > loss + 2 && event.gameloop < end)
  const recoveredRefinery = newCores.find(event => {
    if (event.gameloop < hallOrder - 2 || event.gameloop >= hallReady) return false
    const core = tag(event)
    const maker = replayTag(event.creatorUnitTagIndex, event.creatorUnitTagRecycle)
    return core !== null && (maker === null || maker === mobile) &&
      changedTo(hallType, core, event.gameloop, hallReady + 2 * clock)
  })
  const rebuilt = events.some(event => event.gameloop > loss + 2 && event.gameloop < end &&
    (ownBirth(event, yardType) || ownBirth(event, hallType) ||
      (mobile !== null && event.event === 'UnitTypeChange' && event.unitTypeName === yardType && tag(event) === mobile))) ||
    newCores.some(event => tag(event) !== null && changedTo(hallType, tag(event), event.gameloop, end - 1))
  const checks = {
    staged: Object.values(values).every(Number.isSafeInteger) && loss >= 48 * clock && loss < 90 * clock &&
      workers > 0 && bank === 1000 && x16 > 0 && y16 > 0 && mobile !== null && end >= loss + 120 * clock,
    lost: lostTypes.includes(yardType) && lostTypes.includes(hallType),
    response: control
      ? deploy === 0 && yardReady === 0 && hallOrder === 0 && hallReady === 0 && firstIncome === 0 && !rebuilt
      : deploy > loss && yardReady >= deploy && hallOrder >= yardReady && hallReady > hallOrder &&
        firstIncome > hallReady && firstIncome < end && newYard !== undefined && recoveredRefinery !== undefined,
  }
  return { scenario, pass: Object.values(checks).every(Boolean), checks, values, mobile,
    yardMorphLoop: newYard?.gameloop ?? null, refineryCore: recoveredRefinery ? tag(recoveredRefinery) : null }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [file, preflight, mode, ...rest] = process.argv.slice(2)
  assert.ok(preflight && rest.length === 0 && [undefined, '--control'].includes(mode),
    'Usage: node verify-yard-recovery.mjs REPORT.json PREFLIGHT.json [--control]')
  const { readPreparedEconomyRun } = await import('./read-economy-scenario.mjs')
  const { report, run, events, gameplayLoops } = await readPreparedEconomyRun(file, preflight, scenario, 'Empire')
  assert.equal(report.opponent.race, 'Protoss')
  const score = scoreYardRecovery(report, events, gameplayLoops, mode === '--control')
  console.log(JSON.stringify({ ...score, report: file, replay: run.replay, sha256: run.sha256 }, null, 2))
  if (!score.pass) process.exitCode = 1
}
