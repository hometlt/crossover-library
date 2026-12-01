import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { canonicalReplayRace } from './match-opening.mjs'
import { packPortCheckMap } from './port-check-archive.mjs'
import { checkedReplayPlayer, checkedTechRuns, SCENARIO_CLOCK_RATE } from './tech-coverage.mjs'
import { readReplay } from 'file:///C:/MODDING/modkit-extensions-blizzard/starcraft2/modules/replay/cli/replay-report.mjs'

const newkirk = '185a38e6a827658ade9e90a97e0ddfc96fe591eb15756472175d7e157e2cfaf6'
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
export { SCENARIO_CLOCK_RATE }

export async function readEconomyScenario(file, scenario) {
  const report = JSON.parse(await readFile(file, 'utf8'))
  const { match, mapRecipe } = report
  assert.equal(match.rules.scenario, scenario)
  assert.equal(match.rules.dummy, true)
  assert.equal(match.rules.grant, '0:0:0')
  assert.equal(match.toEnd, false)
  assert.equal(match.baseMapSha256, newkirk)
  assert.equal(hash(await readFile(match.baseMap)), newkirk)
  const map = mapRecipe
    ? (await packPortCheckMap(match.baseMap, { script: mapRecipe.script, dependencies: mapRecipe.dependencies })).bytes
    : await readFile(path.resolve(path.dirname(file), report.map))
  assert.equal(hash(map), report.mapSha256)
  assert.ok(report.publishingFromSecond >= match.seconds)
  assert.deepEqual([report.published?.[0], report.published?.[199]], [4242, 7], 'Incomplete scenario telemetry')
  const { runs: [run], provenance } = checkedTechRuns([file], 1, report.faction)
  const replay = await readReplay(run.replay)
  assert.equal(hash(await readFile(run.replay)), run.sha256)
  const player = checkedReplayPlayer(replay, run, provenance, 1)
  const gameplayLoops = match.seconds * SCENARIO_CLOCK_RATE
  assert.ok(replay.header.elapsedGameLoops >= gameplayLoops)
  assert.equal(replay.details.players.length, 2)
  assert.ok(replay.details.players.every(entry => entry.control === 3))
  assert.equal(canonicalReplayRace(replay.details.players[1].race), report.opponent.race)
  // The harness changes resource counters to publish telemetry after this point.
  const events = replay.trackerEvents.filter(event => event.gameloop < run.gameplayEnd)
  return { report, run, player, events, gameplayLoops }
}
