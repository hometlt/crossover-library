import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { requirePreparedPackages } from './package-fingerprints.mjs'
import { ferryCancelTelemetry, J1_ROSTER } from './port-check-lib.mjs'
import { readEconomyScenario } from './read-economy-scenario.mjs'
import { replayTag } from './tech-coverage.mjs'

export function scoreIslandFerry(report, events, gameplayEnd) {
  assert.ok(Object.hasOwn(J1_ROSTER, report.faction), 'Expected a stock faction')
  const roster = J1_ROSTER[report.faction]
  const published = report.published
  const result = report.islandFerry
  assert.equal(published[806], 32, 'Expected ViseAI and a passive opponent')
  assert.ok(result?.pass && result.trips === published[557] && result.trips > 0, 'Missing a witnessed worker ferry and construction')
  const { load, landing, order, hall } = result.evidence
  assert.equal(load.worker, landing.tag, 'A different worker was observed on the island')
  assert.ok([load.loop, landing.loop, order.loop, hall.startedLoop, hall.readyLoop].every(Number.isSafeInteger))
  assert.ok(load.loop < landing.loop && landing.loop <= order.loop && order.loop < hall.readyLoop)
  assert.ok(landing.loop <= hall.startedLoop && hall.startedLoop < hall.readyLoop && hall.readyLoop < gameplayEnd)

  const tag = event => replayTag(event.unitTagIndex, event.unitTagRecycle)
  const construction = events.find(event => event.event === 'UnitInit' && event.controlPlayerId === 1 &&
    event.unitTypeName === roster.hall && tag(event) === hall.tag && event.gameloop > load.loop && event.gameloop <= hall.startedLoop)
  assert.ok(construction, 'The replay lacks the reported island hall construction')
  const completion = events.find(event => ['UnitDone', 'UnitBorn'].includes(event.event) && tag(event) === hall.tag &&
    event.gameloop > construction.gameloop && event.gameloop <= hall.readyLoop)
  assert.ok(completion, 'The replay lacks completion of the reported island hall')

  let morph = null
  if (report.faction === 'Zerg') {
    assert.ok(published[723] > 0, 'Missing an accepted Overlord transport morph')
    morph = events.find(event => ['UnitTypeChange', 'UnitBorn'].includes(event.event) &&
      event.unitTypeName === roster.transport && tag(event) === load.ship && event.gameloop <= load.loop)
    assert.ok(morph, 'The replay lacks the transport form on the ship that carried the Drone')
  }
  return {
    faction: report.faction, transport: roster.transport, trips: result.trips, cargoLost: published[558], rejectedMoves: published[559],
    evidence: result.evidence, replayLoops: { start: construction.gameloop, complete: completion.gameloop, transportReady: morph?.gameloop ?? null },
  }
}

export function scoreFerryReturn(report, events, gameplayEnd) {
  const roster = Object.hasOwn(J1_ROSTER, report.faction) ? J1_ROSTER[report.faction] : null
  assert.ok(roster, 'Expected a stock faction')
  assert.equal(report.published[806], 32, 'Expected ViseAI and a passive opponent')
  const evidence = report.ferryReturn
  assert.ok(evidence?.pass, 'The observer did not witness the ferry return')
  const telemetry = ferryCancelTelemetry(report.published)
  assert.deepEqual(evidence.telemetry, telemetry)
  assert.ok(telemetry && telemetry.requestedLoop > 0 && telemetry.finishedLoop > telemetry.requestedLoop &&
    telemetry.finishedLoop < gameplayEnd, 'Ferry recovery falls outside the game window')
  assert.deepEqual([telemetry.state, telemetry.aborts, telemetry.recovered, telemetry.lost], [5, 1, 1, 0],
    'Expected one cancellation and one recovery without cargo loss')
  const { load, landing, island } = evidence
  assert.equal(landing.tag, load.worker, 'Returned worker differs from boarding evidence')
  assert.ok(Number.isSafeInteger(load.loop) && Number.isSafeInteger(landing.loop) &&
    load.loop > 0 && Math.abs(load.loop - telemetry.requestedLoop) <= 8 &&
    landing.loop > Math.max(load.loop, telemetry.requestedLoop) && landing.loop < gameplayEnd &&
    Math.abs(landing.loop - telemetry.finishedLoop) <= 16, 'Invalid ferry observation times')
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
  assert.ok(distance(telemetry.shipAtRequest, telemetry.pickup) >= 3.9 &&
    distance(load, telemetry.shipAtRequest) <= 5 && distance(landing, telemetry.pickup) <= 12 &&
    distance(landing, island) > 11, 'The observed return did not take place on the pickup shore')

  const eventTag = event => replayTag(event.unitTagIndex, event.unitTagRecycle)
  const checkUnit = (id, type) => {
    const history = events.filter(event => eventTag(event) === id && event.gameloop <= telemetry.requestedLoop)
    const birth = history.find(event => event.event === 'UnitBorn' && event.controlPlayerId === 1)
    const latestForm = history.findLast(event => event.event === 'UnitBorn' || event.event === 'UnitTypeChange')
    assert.ok(birth && latestForm?.unitTypeName === type, 'Missing owned ' + type + ' with the observed tag')
    const through = Math.max(landing.loop, telemetry.finishedLoop)
    const interrupted = events.some(event => eventTag(event) === id && event.gameloop <= through &&
      (event.event === 'UnitDied' || event.event === 'UnitOwnerChange' && event.controlPlayerId !== 1))
    assert.ok(!interrupted, 'Carrier or passenger was lost before return')
    return latestForm.gameloop
  }
  return { ...evidence, replayLoops: { carrierReady: checkUnit(load.ship, roster.transport),
    workerReady: checkUnit(load.worker, roster.worker) } }
}

async function verify(file, preflightFile) {
  const prepared = JSON.parse(await readFile(preflightFile, 'utf8'))
  const scenario = prepared.match?.rules?.scenario
  assert.ok(['J1', 'J1Cancel'].includes(scenario), 'Expected a J1 or J1Cancel preflight')
  const { report, run, events } = await readEconomyScenario(file, scenario)
  assert.equal(report.status, 'completed', scenario + ' has no completed game proof')
  const expectedBuild = Object.hasOwn(prepared, 'expectedBaseBuild') ? prepared.expectedBaseBuild : 98310
  assert.ok(Number.isInteger(expectedBuild) && expectedBuild > 0, 'Invalid prepared SC2 base build')
  assert.equal(report.engineVersion?.baseBuild, expectedBuild, 'SC2 base build differs from preflight')
  assert.equal(report.faction, prepared.faction)
  assert.equal(report.observer, true)
  const { lobbyPlayers, ...planned } = report.match
  assert.deepEqual(planned, prepared.match)
  assert.deepEqual(report.opponent, prepared.opponent)
  requirePreparedPackages(prepared, report.mapSha256, report.packageEvidence.before)
  requirePreparedPackages(prepared, report.mapSha256, report.packageEvidence.after)
  const score = scenario === 'J1Cancel' ? scoreFerryReturn : scoreIslandFerry
  return { pass: true, scenario, report: file, replay: run.replay, ...score(report, events, run.gameplayEnd) }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [file, preflightFile] = process.argv.slice(2)
  assert.ok(file && preflightFile, 'Usage: node verify-island-ferry.mjs <report.json> <preflight.json>')
  console.log(JSON.stringify(await verify(file, preflightFile), null, 2))
}
