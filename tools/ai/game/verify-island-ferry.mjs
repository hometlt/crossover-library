import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { requirePreparedPackages } from './package-fingerprints.mjs'
import { J1_ROSTER } from './port-check-lib.mjs'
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

async function verify(file, preflightFile) {
  const { report, run, events } = await readEconomyScenario(file, 'J1')
  const prepared = JSON.parse(await readFile(preflightFile, 'utf8'))
  assert.equal(report.status, 'completed', 'J1 has no completed game proof')
  assert.equal(report.engineVersion.baseBuild, 98310)
  assert.equal(report.faction, prepared.faction)
  assert.equal(report.observer, true)
  const { lobbyPlayers, ...planned } = report.match
  assert.deepEqual(planned, prepared.match)
  assert.deepEqual(report.opponent, prepared.opponent)
  requirePreparedPackages(prepared, report.mapSha256, report.packageEvidence.before)
  requirePreparedPackages(prepared, report.mapSha256, report.packageEvidence.after)
  return { pass: true, report: file, replay: run.replay, ...scoreIslandFerry(report, events, run.gameplayEnd) }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [file, preflightFile] = process.argv.slice(2)
  assert.ok(file && preflightFile, 'Usage: node verify-island-ferry.mjs <report.json> <preflight.json>')
  console.log(JSON.stringify(await verify(file, preflightFile), null, 2))
}
