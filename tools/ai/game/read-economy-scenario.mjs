import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { canonicalReplayRace } from './match-opening.mjs'
import { packPortCheckMap } from './port-check-archive.mjs'
import { verifyPlannedMatch } from './match-observation.mjs'
import { requirePreparedPackages } from './package-fingerprints.mjs'
import { checkedReplayPlayer, checkedTechRuns, SCENARIO_CLOCK_RATE } from './tech-coverage.mjs'
import { modkit } from '../workspace.mjs'
const { readReplay } = await import(modkit('modkit-extensions-blizzard/starcraft2/modules/replay/cli/replay-report.mjs'))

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
  const base = ['F4GasRecovery', 'F5GasCommitment', 'F6HallRecovery', 'F7YardRecovery', 'F8DepletedExpansion', 'F9ExhaustedHome', 'F10DepletedGas', 'F11AddonRecovery', 'C8NovaMotion', 'C9AreaDamage', 'C9FriendlyArea', 'C9LongFlight', 'C9AreaOverlap',
    'C10AreaAim'].includes(scenario) ?
    '5efa60398fb78e89f86ded1ef67d65b5f47574de9e636d993015acbd73d64922' : newkirk
  assert.equal(match.baseMapSha256, base)
  assert.equal(hash(await readFile(match.baseMap)), base)
  const map = mapRecipe
    ? (await packPortCheckMap(match.baseMap, mapRecipe)).bytes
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

export async function readPreparedEconomyRun(file, preflight, scenario, faction) {
  const [prepared, evidence] = await Promise.all([
    readFile(preflight, 'utf8').then(JSON.parse), readEconomyScenario(file, scenario),
  ])
  const { report, run, gameplayLoops } = evidence
  verifyPlannedMatch(report.match, prepared.match)
  assert.deepEqual(report.opponent, prepared.opponent)
  assert.equal(report.status, 'completed')
  assert.equal(report.observer, true)
  assert.equal(report.faction, faction)
  assert.equal(report.match.controller, 'installed ViseAI')
  assert.equal(report.published[806], 32)
  assert.equal(prepared.expectedBaseBuild, 98745)
  assert.equal(report.engineVersion?.baseBuild, prepared.expectedBaseBuild)
  assert.equal(run.gameplayEnd, gameplayLoops)
  requirePreparedPackages(prepared, report.mapSha256, report.packageEvidence.before)
  requirePreparedPackages(prepared, report.mapSha256, report.packageEvidence.after)
  return { prepared, ...evidence }
}

export function readPreparedTerranRun(file, preflight, scenario) {
  return readPreparedEconomyRun(file, preflight, scenario, 'Terran')
}

export function requireComparableTerranRuns(control, candidate) {
  assert.deepEqual(candidate.prepared.match, control.prepared.match)
  assert.deepEqual(candidate.report.engineVersion, control.report.engineVersion)
  assert.equal(candidate.prepared.mapSha256, control.prepared.mapSha256)
  const withoutViseDigest = run => ({
    ...run.prepared.packageEvidence.before,
    packages: run.prepared.packageEvidence.before.packages.map(item => item.reference.endsWith('/ViseAI.SC2Mod')
      ? { ...item, sha256: null } : item),
  })
  assert.deepEqual(withoutViseDigest(candidate), withoutViseDigest(control))
  assert.notDeepEqual(candidate.prepared.packageEvidence.before, control.prepared.packageEvidence.before)
  assert.notEqual(candidate.run.sha256, control.run.sha256)
}
