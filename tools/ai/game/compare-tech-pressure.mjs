import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { checkedReplayPlayer, checkedTechRuns, replayTechEvents, resolveTechExclusions } from './tech-coverage.mjs'
import { requirePreparedPackages } from './package-fingerprints.mjs'
import { verifyPlannedMatch } from './match-observation.mjs'
import { canonicalReplayRace } from './match-opening.mjs'
import { modkit } from '../workspace.mjs'

const cutoff = 25 * 60 * 22.4
const openingRadius = 18
const read = async file => JSON.parse(await readFile(file, 'utf8'))
const hash = async file => createHash('sha256').update(await readFile(file)).digest('hex')

export function observedPressure(events, throughLoop) {
  const units = new Map()
  const opening = []
  const losses = []
  const homeLosses = []
  for (const event of events) {
    const { gameloop: loop, event: kind, unitTagIndex: index, unitTagRecycle: recycle, x, y } = event
    if (!Number.isInteger(index) || !Number.isInteger(recycle) || loop > throughLoop) continue
    const key = index + ':' + recycle
    const previous = units.get(key)
    if (kind === 'UnitBorn' || kind === 'UnitInit') {
      units.set(key, { owner: event.controlPlayerId, type: event.unitTypeName })
      if (loop === 0 && event.controlPlayerId === 1 && Number.isFinite(x) && Number.isFinite(y)) opening.push([x, y])
    } else if (kind === 'UnitTypeChange' && previous) {
      previous.type = event.unitTypeName
    } else if (kind === 'UnitOwnerChange' && previous) {
      previous.owner = event.controlPlayerId
    } else if (kind === 'UnitDied') {
      units.delete(key)
      if (previous?.owner !== 1 || event.killerPlayerId !== 2) continue
      const loss = { loop, type: previous.type, x, y }
      losses.push(loss)
      if (opening.some(([sx, sy]) => (x - sx) ** 2 + (y - sy) ** 2 <= openingRadius ** 2)) homeLosses.push(loss)
    }
  }
  return { opponentKills: losses.length, nearOpening: homeLosses.length, openingRadius,
    firstCombatLoss: losses[0] ?? null, firstLossNearOpening: homeLosses[0] ?? null }
}

export function compareProgress(wanted, a, d, throughLoop, pressure) {
  const accepted = (rows) => new Set(rows.filter(row => row.loop <= throughLoop && wanted.has(row.name)).map(row => row.name))
  const control = accepted(a)
  const pressured = accepted(d)
  const required = Math.ceil(control.size * 9 / 10)
  const judgeable = control.size > 0 && pressure.nearOpening > 0
  return {
    verdict: judgeable ? pressured.size >= required ? 'pass' : 'fail' : 'inconclusive',
    control: control.size, pressured: pressured.size, required,
    onlyControl: [...control].filter(type => !pressured.has(type)),
    onlyPressured: [...pressured].filter(type => !control.has(type)),
  }
}

async function analyze() {
  const [installation, a, d, output] = process.argv.slice(2)
  assert.ok(installation && a && d && output, 'Usage: compare-tech-pressure.mjs INSTALLATION A_REPORT D_REPORT OUT')
  const { engine, cases } = await read(installation)
  assert.equal(cases.length, 2)
  assert.deepEqual(cases.map(test => test.id[0]), ['A','D'])
  const [control, pressured] = cases
  assert.deepEqual(control.targets, pressured.targets)
  const targets = control.targets
  assert.equal(await hash(targets.file), targets.sha256)
  const { runs, provenance } = checkedTechRuns([a, d], 1, targets.race)
  const { readReplay } = await import(modkit('modkit-extensions-blizzard/starcraft2/modules/replay/cli/replay-report.mjs'))
  const evidence = []
  for (const [index, file] of [a, d].entries()) {
    const test = cases[index]
    const [report, expected] = await Promise.all([read(file), read(test.expected)])
    assert.equal(report.engineVersion?.baseBuild, engine.baseBuild)
    assert.equal(report.faction, test.faction)
    assert.equal(report.mapSha256, test.mapSha256)
    assert.equal(await hash(report.map), test.mapSha256)
    verifyPlannedMatch(report.match, expected.match)
    assert.deepEqual(report.opponent, expected.opponent)
    assert.equal(report.published?.[179], test.opponentTelemetry)
    assert.equal(report.match.rules.dummy, index === 0)
    assert.equal(report.match.rules.opponentMode, index === 0 ? 2 : 1)
    assert.ok(report.publishingFromSecond >= expected.match.seconds)
    assert.deepEqual([report.published?.[0], report.published?.[199], report.published?.[801]], [4242,7,4])
    assert.equal(report.packageEvidence?.consistent,true)
    requirePreparedPackages(expected, report.mapSha256, report.packageEvidence.before)
    requirePreparedPackages(expected, report.mapSha256, report.packageEvidence.after)
    const run = runs[index]
    const replay = await readReplay(run.replay)
    assert.equal(await hash(run.replay), run.sha256, 'Replay changed during parsing')
    const player = checkedReplayPlayer(replay, run, provenance, 1)
    assert.ok(replay.header.elapsedGameLoops >= cutoff, 'Replay ends before the 25-minute cutoff')
    assert.equal(replay.details.players.length, 2)
    assert.ok(replay.details.players.every(entry => entry.control === 3), 'Expected two computer slots in replay')
    assert.equal(canonicalReplayRace(replay.details.players[1].race), test.opponentRace)
    evidence.push({ run, player, reached: replayTechEvents(replay.trackerEvents, 1).reached,
      pressure: observedPressure(replay.trackerEvents, cutoff) })
  }
  const data = await read(targets.file)
  const exclusions = (await read(new URL('./tech-coverage-exclusions.json', import.meta.url)))[targets.race] ?? []
  const { applied } = resolveTechExclusions(data[targets.race], data.$catalog?.races?.[targets.race]?.sources, exclusions)
  const wanted = new Set(data[targets.race].filter(id => !applied.has(id)))
  assert.ok(wanted.size > 0)
  const [baseline,battle] = evidence
  assert.equal(baseline.pressure.opponentKills, 0, 'The passive control inflicted casualties')
  const pressure = battle.pressure
  const score = compareProgress(wanted,baseline.reached,battle.reached,cutoff,pressure)
  const result = { faction: control.faction, cutoffLoop: cutoff, totalTargets: wanted.size,
    ...score, pressure, runs: evidence.map(({ run, player }) => ({ report:run.report, replay:run.replay, sha256:run.sha256, player })), provenance }
  await writeFile(output, JSON.stringify(result, null, 2) + '\n', { flag: 'wx' })
  console.log(JSON.stringify({ verdict:score.verdict, control:score.control, pressured:score.pressured, required:score.required, pressure }))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await analyze()