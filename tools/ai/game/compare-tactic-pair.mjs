import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { canonicalReplayRace } from './match-opening.mjs'
import { verifyPlannedMatch } from './match-observation.mjs'
import { requirePreparedPackages } from './package-fingerprints.mjs'
import { packPortCheckMap } from './port-check-archive.mjs'
import { disabledTacticOptions } from './tactic-options.mjs'
import { checkedReplayPlayer, checkedTechRuns, SCENARIO_CLOCK_RATE } from './tech-coverage.mjs'
import { modkit } from '../workspace.mjs'
const { readReplay, replayReport } = await import(modkit('modkit-extensions-blizzard/starcraft2/modules/replay/cli/replay-report.mjs'))

const read = async file => JSON.parse((await readFile(file, 'utf8')).replace(/^\uFEFF/u, ''))
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const raceCodes = { Terran: 1, Zerg: 2, Protoss: 3 }
const disabledCounters = {
  harass: ['raidWorkerKills'],
  flank: ['secondFronts', 'flankWorkerKills'],
  surprise: ['surpriseWindows', 'surpriseStrikes', 'surpriseWorkerKills'],
  drop: ['dropLandings', 'shortLoads', 'cargoLostInFlight'],
}
const observedCounters = {
  harass: ['raidWorkerKills'],
  flank: ['secondFronts'],
  surprise: ['surpriseStrikes'],
  drop: ['dropLandings'],
}

export async function verifyTacticMaps(full, control, tactic) {
  assert.ok(Object.hasOwn(disabledCounters, tactic), 'Expected one supported tactic')
  const { mask } = disabledTacticOptions(['--disable-tactics=' + tactic])
  const normalize = ({ rules, buildArguments, ...match }) => ({ ...match,
    rules: { ...rules, disabledTactics: [] }, buildArguments: buildArguments.filter(arg => !arg.startsWith('--disable-tactics=')),
  })
  assert.deepEqual(full.match.rules.disabledTactics, [])
  assert.deepEqual(control.match.rules.disabledTactics, [tactic])
  assert.deepEqual(normalize(full.match), normalize(control.match), 'Paired settings differ')
  assert.equal(full.faction, control.faction, 'Paired factions differ')
  assert.deepEqual(full.opponent, control.opponent, 'Paired opponents differ')
  const { baseMap, baseMapSha256, controller, rules, toEnd } = full.match
  assert.equal(controller, 'installed ViseAI')
  assert.equal(toEnd, false)
  assert.deepEqual([rules.opponentMode, rules.dummy, rules.grant, rules.scenario], [1, false, '0:0:0', ''])
  assert.equal(full.opponent.difficulty, 'Hard')
  assert.ok(Object.hasOwn(raceCodes, full.opponent.race), 'Expected a stock opponent')
  assert.equal(sha(await readFile(baseMap)), baseMapSha256, 'Base map bytes differ')
  assert.deepEqual(full.mapRecipe.dependencies, control.mapRecipe.dependencies, 'Paired dependency order differs')
  const setting = 'const int ck_DisabledTactics = 0;'
  const source = full.mapRecipe.script
  assert.equal(source.split(setting).length, 2, 'Missing or ambiguous tactic mask in the full run')
  assert.equal(control.mapRecipe.script, source.replace(setting, `const int ck_DisabledTactics = ${mask};`),
    'Map scripts differ outside the tactic mask')
  for (const run of [full, control]) {
    const { bytes } = await packPortCheckMap(baseMap, run.mapRecipe)
    assert.equal(sha(bytes), run.mapSha256, 'Rebuilt map differs from the reported archive')
  }
  return mask
}

export function tacticCounters(published) {
  const get = key => {
    const value = published[key]
    assert.ok(Number.isSafeInteger(value) && value >= 0, 'Missing or invalid tactic counter ' + key)
    return value
  }
  const packed = get(198)
  return {
    raidWorkerKills: get(749), flankWorkerKills: get(750), surpriseWorkerKills: get(751),
    secondFronts: Math.floor(packed / 1_000_000), dropDetours: Math.floor(packed / 1_000) % 1_000, dropAirAborts: packed % 1_000,
    supportHolds: get(736), supportRecalls: get(737), surpriseWindows: get(720), surpriseStrikes: get(721), surpriseAborts: get(722),
    dropLandings: get(740), shortLoads: get(741), cargoLostInFlight: get(742), workerFerries: get(557), recoveryTrips: get(752), recoveredUnits: get(753),
  }
}

export function compareTacticCounters(tactic, full, control) {
  for (const name of disabledCounters[tactic]) assert.equal(control[name], 0, 'Disabled tactic emitted ' + name)
  const observed = observedCounters[tactic].some(name => full[name] > 0)
  return { observation: observed ? 'tactic-observed' : 'inconclusive',
    delta: Object.fromEntries(Object.entries(full).map(([name, value]) => [name, value - control[name]])) }
}

export function timedTacticActivity(replay, gameplayEnd) {
  return replayReport({ ...replay, header: { ...replay.header, elapsedGameLoops: gameplayEnd - 1 },
    trackerEvents: replay.trackerEvents.filter(event => event.gameloop < gameplayEnd) })
}

async function main() {
  const [tactic, ...args] = process.argv.slice(2)
  assert.ok(Object.hasOwn(disabledCounters, tactic) && args.length === 4,
    'Usage: node compare-tactic-pair.mjs TACTIC FULL_REPORT CONTROL_REPORT FULL_PREFLIGHT CONTROL_PREFLIGHT')
  const [fullFile, controlFile] = args
  const [fullReport, controlReport, fullPreflight, controlPreflight] = await Promise.all(args.map(read))
  const expectedBuild = Object.hasOwn(fullPreflight, 'expectedBaseBuild') ? fullPreflight.expectedBaseBuild : 98310
  const controlBuild = Object.hasOwn(controlPreflight, 'expectedBaseBuild') ? controlPreflight.expectedBaseBuild : 98310
  assert.ok(Number.isSafeInteger(expectedBuild) && expectedBuild > 0, 'Invalid expected SC2 base build')
  assert.equal(controlBuild, expectedBuild, 'Preflight reports target different SC2 base builds')
  const mask = await verifyTacticMaps(fullReport, controlReport, tactic)
  const { runs, provenance } = checkedTechRuns([fullFile, controlFile], 1, fullReport.faction)
  const expectedEnd = fullReport.match.seconds * SCENARIO_CLOCK_RATE
  const evidence = []
  for (const [index, [report, prepared]] of [[fullReport, fullPreflight], [controlReport, controlPreflight]].entries()) {
    assert.equal(report.status, 'completed', 'The timed run must finish and publish telemetry')
    assert.equal(report.observer, true)
    assert.equal(report.engineVersion.baseBuild, expectedBuild, 'SC2 base build differs from the preflight')
    assert.equal(report.faction, prepared.faction)
    verifyPlannedMatch(report.match, prepared.match)
    assert.deepEqual(report.opponent, prepared.opponent)
    requirePreparedPackages(prepared, report.mapSha256, report.packageEvidence.before)
    requirePreparedPackages(prepared, report.mapSha256, report.packageEvidence.after)
    const v = report.published
    assert.deepEqual([v[0], v[199], v[179], v[755], v[805], v[806]],
      [4242, 7, 50 + raceCodes[report.opponent.race], index === 0 ? 0 : mask, 1, 31])
    assert.ok(report.publishingFromSecond >= report.match.seconds)

    const run = runs[index]
    assert.equal(run.gameplayEnd, expectedEnd, 'Replays must share the full diagnostic window')
    const replay = await readReplay(run.replay)
    assert.equal(sha(await readFile(run.replay)), run.sha256, 'Replay changed while parsing')
    const player = checkedReplayPlayer(replay, run, provenance, 1)
    assert.equal(replay.details.players.length, 2)
    assert.ok(replay.details.players.every(entry => entry.control === 3), 'Expected two computer slots in replay')
    assert.equal(canonicalReplayRace(replay.details.players[1].race), report.opponent.race)
    const { players, series, fights } = timedTacticActivity(replay, expectedEnd)
    assert.ok(players.find(entry => entry.playerId === 2)?.peakArmy > 0, 'The stock opponent did not field an army')
    evidence.push({ ...run, player, mask: v[755], counters: tacticCounters(v), players, series, fights })
  }
  assert.deepEqual(evidence[0].player.initialCounts, evidence[1].player.initialCounts, 'Starting rosters differ across the pair')
  console.log(JSON.stringify({ faction: fullReport.faction, tactic, throughLoop: expectedEnd - 1, provenance,
    ...compareTacticCounters(tactic, evidence[0].counters, evidence[1].counters), runs: evidence }, null, 2))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main()
