import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { replayTag, SCENARIO_CLOCK_RATE, trackerTagForOrder } from './tech-coverage.mjs'

const scenario = 'F11AddonRecovery'
const tag = event => replayTag(event.unitTagIndex, event.unitTagRecycle)
const addonType = name => name === 'BarracksTechLab' || name === 'TechLab'
const birth = event => event.event === 'UnitBorn' && event.controlPlayerId === 1

export function scoreAddonRecovery(report, events, end) {
  const { published, samples = [] } = report
  const [initial, loss, ready, train] = [811, 812, 813, 814].map(key => published?.[key])
  const timeline = samples.filter(({ loop }) => Number.isSafeInteger(loop) && loop >= 0 && loop < end)
  const tracked = events.filter(({ gameloop }) => Number.isSafeInteger(gameloop) && gameloop >= 0 && gameloop < end)
  const readyLinks = (from, through) => timeline.filter(({ loop }) => loop >= from && loop <= through)
    .flatMap(({ attachments = [] }) => attachments.filter(link => link.parent === 'Barracks' && link.addon === 'BarracksTechLab' &&
      link.parentProgress === 1 && link.addonProgress === 1))
  const lost = tracked.filter(event => event.event === 'UnitDied' && Math.abs(event.gameloop - loss) <= 2)
  const old = readyLinks(initial - 4, loss - 1).find(link => {
    const addon = trackerTagForOrder(link.addonTag)
    return lost.some(event => tag(event) === addon) && tracked.some(event => event.gameloop < loss &&
      ['UnitInit', 'UnitBorn'].includes(event.event) && event.controlPlayerId === 1 && addonType(event.unitTypeName) && tag(event) === addon)
  })
  const parent = old && trackerTagForOrder(old.parentTag)
  const replacement = old && readyLinks(ready - 4, train + SCENARIO_CLOCK_RATE).find(link => {
    const addon = trackerTagForOrder(link.addonTag)
    if (trackerTagForOrder(link.parentTag) !== parent || addon === trackerTagForOrder(old.addonTag)) return false
    const foundation = tracked.find(event => event.event === 'UnitInit' && event.controlPlayerId === 1 &&
      addonType(event.unitTypeName) && tag(event) === addon && event.gameloop > loss && event.gameloop < ready)
    return foundation && tracked.some(event => ['UnitDone', 'UnitBorn'].includes(event.event) && tag(event) === addon &&
      event.gameloop > foundation.gameloop && Math.abs(event.gameloop - ready) <= SCENARIO_CLOCK_RATE)
  })
  const ordered = old && timeline.find(({ loop, productionOrders = [] }) => loop >= train - 4 &&
    productionOrders.some(order => order.maker === 'Barracks' && trackerTagForOrder(order.tag) === parent && order.progress > 0 &&
      order.products?.length === 1 && order.products[0].kind === 'unit' && order.products[0].name === 'Marauder'))
  const trained = ordered && tracked.find(event => birth(event) && event.unitTypeName === 'Marauder' &&
    event.gameloop > ordered.loop && replayTag(event.creatorUnitTagIndex, event.creatorUnitTagRecycle) === parent)
  const checks = {
    staged: [initial, loss, ready, train].every(Number.isSafeInteger) && initial >= 20 * SCENARIO_CLOCK_RATE &&
      loss >= initial + 48 && ready > loss && train >= ready && train < end,
    oldAddonLost: old !== undefined,
    producerSurvived: Boolean(trained && tracked.some(event => event.gameloop < loss && birth(event) &&
      event.unitTypeName === 'Barracks' && tag(event) === parent) && !tracked.some(event => tag(event) === parent &&
      event.gameloop <= trained.gameloop && (event.event === 'UnitDied' ||
        (event.event === 'UnitTypeChange' && event.unitTypeName !== 'Barracks') || event.event === 'UnitOwnerChange'))),
    replacementAttached: replacement !== undefined,
    productionResumed: trained !== undefined,
  }
  return { pass: Object.values(checks).every(Boolean), scenario, checks, initial, loss, ready, train,
    producerTag: parent ?? null, oldAddonTag: old ? trackerTagForOrder(old.addonTag) : null,
    newAddonTag: replacement ? trackerTagForOrder(replacement.addonTag) : null, birthLoop: trained?.gameloop ?? null }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [file, preflight, ...rest] = process.argv.slice(2)
  assert.ok(preflight && rest.length === 0, 'Usage: node verify-addon-recovery.mjs REPORT.json PREFLIGHT.json')
  const { readPreparedTerranRun } = await import('./read-economy-scenario.mjs')
  const { report, run, events, gameplayLoops } = await readPreparedTerranRun(file, preflight, scenario)
  assert.equal(report.opponent.race, 'Protoss')
  const result = scoreAddonRecovery(report, events, gameplayLoops)
  console.log(JSON.stringify({ ...result, report: file, replay: run.replay, sha256: run.sha256 }, null, 2))
  if (!result.pass) process.exitCode = 1
}
