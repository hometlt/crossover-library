import assert from 'node:assert/strict'
import test from 'node:test'
import { LOOPS_PER_SECOND } from '../../../../crossover-tiberium/tools/sc2api/sc2api.mjs'
import { benchmarkerCoverage, compareMacroBenchmarks, compareMacroRepeat, createMacroLiveMonitor, macroReferenceConditions,
  macroReferenceDecision, macroReferenceMeasurements, publishedMacroOrderTrace, scoreMacroBenchmark } from './macro-benchmark.mjs'
import { playGame } from './port-check-lib.mjs'
import { checkMacroReset } from './macro-reset.mjs'
import { scoreGasRecovery } from './verify-gas-recovery.mjs'
import { scoreGasCommitment } from './verify-gas-commitment.mjs'

const loop = seconds => Math.round(seconds * LOOPS_PER_SECOND)
const sample = (seconds, values = {}) => ({ loop: loop(seconds), ...values })
const report = samples => ({ faction: 'Terran', opponent: { race: 'Protoss' }, match: {}, playerId: 1, samples })
const profile = settings => ({ faction: 'Terran', opponent: 'Protoss', ...settings })
const born = (seconds, unitTypeName, unitTagIndex) => ({
  event: 'UnitBorn', gameloop: loop(seconds), controlPlayerId: 1, unitTypeName, unitTagIndex, unitTagRecycle: 0,
})

test('the time limit excludes late observations and completion while preserving the last reached mark', () => {
  const rows = [sample(358, { foodUsed: 45 }), sample(362, { foodUsed: 49, minerals: 1500 })]
  const settings = profile({ finish: { kind: 'time', value: 360 }, supply: { 6: { total: 45 } },
    opening: [{ type: 'Marine', count: 1, bySecond: 360 }],
    alerts: { minerals: { threshold: 1000, seconds: 1 } } })
  const score = scoreMacroBenchmark(report(rows), settings, [born(361, 'Marine', 1)])
  assert.equal(score.finish.observedLoop, loop(362))
  assert.equal(score.finish.evaluatedThroughLoop, loop(360))
  assert.equal(score.marks[0].total.status, 'met')
  assert.equal(score.marks[1].loop, null)
  assert.equal(score.marks[0].opening.nextGoal.overdue, true)
  assert.equal(score.opening[0].status, 'missed')
  assert.equal(score.alerts.minerals.knownSamples, 0)
})

test('the supply finish stops at the first matching observation and reports ordered opening progress', () => {
  const rows = [sample(360, { foodUsed: 45 }), sample(480, { foodUsed: 70 }), sample(600, { foodUsed: 100 })]
  const events = [born(330, 'Marine', 1), born(420, 'Barracks', 2)]
  const settings = profile({ finish: { kind: 'supply', value: 70 }, opening: [
    { type: 'Barracks', count: 1, bySecond: 400 },
    { type: 'Marine', count: 1, bySecond: 440 },
  ] })
  const score = scoreMacroBenchmark(report(rows), settings, events)
  assert.equal(score.finish.evaluatedThroughLoop, loop(480))
  assert.equal(score.marks[0].opening.nextGoal.type, 'Barracks')
  assert.deepEqual(score.marks[1].opening, { completed: 2, total: 2, nextGoal: null })
  assert.equal(score.marks[2].opening, null)
  assert.deepEqual(score.opening.map(step => step.loop), [loop(420), loop(420)])
  assert.equal(scoreMacroBenchmark(report(rows), settings).marks[1].opening, null)
  assert.equal(compareMacroBenchmarks(score, score).openingCompletionDeltaLoops, 0)
})

test('a maxed supply finish requires observing 200 used supply, not only a 200 cap', () => {
  const settings = profile({ finish: { kind: 'supply', value: 200 } })
  const rows = [sample(360, { foodUsed: 199, foodCap: 200 }),
    sample(365, { foodUsed: 200, foodCap: 200 }),
    sample(370, { foodUsed: 197, foodCap: 200 })]
  assert.equal(scoreMacroBenchmark(report(rows.slice(0, 1)), settings).finish.observedLoop, null)
  const { finish } = scoreMacroBenchmark(report(rows), settings)
  assert.equal(finish.observedLoop, loop(365))
  assert.equal(finish.evaluatedThroughLoop, loop(365))
})

test('an opening can require a completed upgrade, with owner, deadline and goal kind checked', () => {
  const upgrade = { kind: 'upgrade', type: 'InfantryWeapons', count: 1, bySecond: 15 }
  const settings = profile({ finish: { kind: 'time', value: 20 }, opening: [
    { type: 'EngineeringBay', count: 1, bySecond: 8 }, upgrade,
  ] })
  const complete = (time, playerId = 1) => ({
    event: 'Upgrade', gameloop: loop(time), upgradeTypeName: upgrade.type, playerId,
  })
  const match = report([sample(10), sample(20), sample(25)])
  const score = events => scoreMacroBenchmark(match, settings, [born(7, 'EngineeringBay', 1), ...events])
  const met = score([complete(10)])
  assert.equal(met.opening[1].status, 'met')
  assert.equal(met.opening[1].loop, loop(10))
  assert.equal(score([complete(17)]).opening[1].status, 'late')
  assert.equal(score([complete(23), complete(9, 2), born(10, upgrade.type, 2)]).opening[1].status, 'missed')
  assert.equal(scoreMacroBenchmark(match, settings).opening[1].status, 'not-observed')
  assert.throws(() => scoreMacroBenchmark(match, { ...settings, opening: [{ ...upgrade, count: 2 }] }),
    /Invalid opening step 1/u)
  const unitProfile = { ...settings, opening: [settings.opening[0], { ...upgrade, kind: 'unit' }] }
  const unitScore = scoreMacroBenchmark(match, unitProfile, [born(7, 'EngineeringBay', 1), born(10, upgrade.type, 2)])
  assert.throws(() => compareMacroBenchmarks(unitScore, met), /Reference opening goal differs at step 2/u)
})

test('a saved matchup benchmark requires full evidence and no regression in configured goals', () => {
  const settings = profile({
    maxGapSeconds: 60,
    finish: { kind: 'supply', value: 100 },
    supply: { 6: { total: 40, army: 15 }, 8: { total: 60 } },
    opening: [{ type: 'Barracks', count: 1, bySecond: 180 }, { type: 'Marine', count: 1, bySecond: 200 }],
    alerts: { minerals: { threshold: 1000, seconds: 30 } },
  })
  const score = ({ barracks = 100, marine = 120, army = 20, mineralBank = 100, finish = 540 } = {}) => {
    const samples = Array.from({ length: 9 }, (_, index) => sample(index * 60, {
      minerals: mineralBank, foodUsed: 10 + index * 7, foodArmy: army,
    }))
    samples.push(sample(finish, { minerals: mineralBank, foodUsed: 100, foodArmy: army }))
    return scoreMacroBenchmark(report(samples), settings, [born(barracks, 'Barracks', 1), born(marine, 'Marine', 2)])
  }
  const reference = score()
  assert.equal(reference.verdict.status, 'passed')
  assert.equal(macroReferenceDecision(reference, null, settings), 'first-reference')
  assert.equal(macroReferenceDecision(score({ marine: 118 }), reference, settings), 'improved')
  assert.equal(macroReferenceDecision(score({ finish: 530 }), reference, settings), 'improved')
  assert.equal(macroReferenceDecision(score({ army: 21 }), reference, settings), 'improved')
  assert.equal(macroReferenceDecision(score({ marine: 118, army: 19 }), reference, settings), 'keep-reference')
  assert.equal(macroReferenceDecision(score({ marine: 118, barracks: 102 }), reference, settings), 'keep-reference')
  assert.equal(macroReferenceDecision(score(), reference, settings), 'keep-reference')
  assert.equal(macroReferenceDecision(score({ mineralBank: 1500 }), reference, settings), 'candidate-unverified')
  const incomplete = scoreMacroBenchmark(report([]), settings)
  assert.equal(macroReferenceDecision(incomplete, null, settings), 'candidate-unverified')
  assert.equal(macroReferenceDecision(reference, incomplete, settings), 'reference-unverified')
})

test('low headroom and a full current cap produce separate alerts, maximum supply does not', () => {
  const rows = [sample(0, { foodUsed: 13, foodCap: 15 }), sample(5, { foodUsed: 14, foodCap: 15 }),
    sample(10, { foodUsed: 15, foodCap: 15 }), sample(15, { foodUsed: 15, foodCap: 15 }),
    sample(20, { foodUsed: 200, foodCap: 200 }), sample(25, { foodUsed: 200, foodCap: 200 })]
  const score = scoreMacroBenchmark(report(rows), profile({ alerts: {
    supply: { freeAtMost: 2, ceiling: 200, seconds: 5 },
    supplyBlocked: { ceiling: 200, seconds: 5 },
  } }))
  assert.deepEqual(score.alerts.supply.alerts, [{ startLoop: loop(0), endLoop: loop(15) }])
  assert.deepEqual(score.alerts.supplyBlocked.alerts, [{ startLoop: loop(10), endLoop: loop(15) }])
  assert.equal(score.alerts.supplyBlocked.activeSamples, 2)
})


test('bank, macro energy, production and army inactivity flag independently', () => {
  const settings = profile({ alerts: {
    minerals: { threshold: 1000, seconds: 10 },
    gas: { threshold: 750, seconds: 10 },
    macroEnergy: { types: { OrbitalCommand: 125 }, seconds: 10 },
    workerProduction: { types: ['OrbitalCommand'], maxWorkers: 60, minMinerals: 50, seconds: 10 },
    armyProduction: { types: ['Barracks'], minMinerals: 150, seconds: 10 },
    armyIdle: { types: ['Marine'], minReady: 8, idleFraction: 0.8, seconds: 10 },
  } })
  const idle = { OrbitalCommand: { ready: 1, idle: 1, energy: 125 }, Barracks: { ready: 1, idle: 1 },
    Marine: { ready: 10, idle: 8 } }
  const busy = { OrbitalCommand: { ready: 1, idle: 0, energy: 90 }, Barracks: { ready: 1, idle: 0 },
    Marine: { ready: 10, idle: 1 } }
  const run = (macroUnits, values) => [0, 5, 10].map(second => sample(second, {
    foodCap: 80, foodUsed: 45, workers: 30, macroUnits, ...values,
  }))
  const flagged = scoreMacroBenchmark(report(run(idle, { minerals: 1000, vespene: 750 })), settings)
  assert.ok(Object.values(flagged.alerts).every(check => check.status === 'alert'))
  const normal = scoreMacroBenchmark(report(run(busy, { minerals: 300, vespene: 500 })), settings)
  assert.ok(Object.values(normal.alerts).every(check => check.status === 'observed' && check.activeSamples === 0))
})

test('production alerts require an offered recipe when the profile lists products', () => {
  const settings = profile({ alerts: {
    workerProduction: { types: ['OrbitalCommand'], products: ['SCV'], maxWorkers: 60, seconds: 10 },
    armyProduction: { types: ['Factory'], products: ['SiegeTank'], seconds: 10 },
  } })
  const makers = [
    { tag: '10', maker: 'OrbitalCommand', offers: [{ abilityId: 1, products: ['SCV'] }] },
    { tag: '11', maker: 'Factory', offers: [] },
  ]
  const run = (macroProduction = makers, { missing = [], workers = 30, omit = false } = {}) => ({
    ...report([0, 5, 10].map(second => sample(second, {
      workers, foodCap: 80, foodUsed: 45, minerals: 1000, vespene: 500,
      macroUnits: { OrbitalCommand: { ready: 1, idle: 1 }, Factory: { ready: 1, idle: 1 } },
      ...(!omit && { macroProduction }),
    }))),
    macroProductionCatalog: ['SCV', 'SiegeTank'].filter(name => !missing.includes(name)),
  })
  const score = match => scoreMacroBenchmark(match, settings).alerts
  assert.equal(score(run()).workerProduction.status, 'alert')
  assert.equal(score(run()).armyProduction.status, 'observed', 'bank and an idle Factory do not prove a Tank can be ordered')
  assert.equal(score(run(makers, { workers: 60 })).workerProduction.activeSamples, 0)
  assert.equal(score(run(makers, { omit: true })).armyProduction.status, 'not-observed')
  assert.equal(score(run(makers, { missing: ['SiegeTank'] })).armyProduction.status, 'not-observed')
  assert.equal(score(run([makers[0]])).armyProduction.status, 'not-observed')
  const factory = offers => [makers[0], { ...makers[1], offers }]
  assert.equal(score(run(factory(null))).armyProduction.status, 'not-observed')
  assert.equal(score(run(factory([{ abilityId: 2, products: ['SiegeTank', 'Hellion'] }]))).armyProduction.status, 'not-observed')
  assert.equal(score(run(factory([{ abilityId: 2, products: ['SiegeTank'], ambiguous: true }]))).armyProduction.status, 'not-observed')
  assert.equal(score(run(factory([{ abilityId: 2, products: ['SiegeTank'] }]))).armyProduction.status, 'alert')
})

test('a parallel producer can idle with one active lane and a verified affordable offer', () => {
  const settings = profile({ alerts: {
    armyProduction: { types: ['Barracks'], products: ['Marine'],
      parallelAttachments: { BarracksReactor: 2 }, seconds: 10 },
  } })
  const maker = { tag: '10', maker: 'Barracks', addon: 'BarracksReactor', addonReady: true,
    orderCount: 1, capacity: 2, freeLanes: 1, offers: [{ abilityId: 10, products: ['Marine'] }] }
  const score = (evidence, goal = settings) => scoreMacroBenchmark({
    ...report([0, 5, 10].map(second => sample(second, { macroUnits: { Barracks: { ready: 1, idle: 0 } },
      macroProduction: evidence }))),
    macroProductionCatalog: ['Marine'],
  }, goal).alerts.armyProduction
  assert.equal(score([maker]).status, 'alert')
  assert.equal(score([{ ...maker, offers: [] }]).status, 'observed')
  assert.equal(score([{ ...maker, orderCount: 2, freeLanes: 0, offers: null }]).status, 'observed')
  assert.equal(score([{ ...maker, addonReady: false, capacity: 1, freeLanes: 0, offers: null }]).status, 'observed')
  assert.equal(score([{ ...maker, addon: 'BarracksTechLab', capacity: 1, freeLanes: 0, offers: null }]).status, 'observed')
  assert.equal(score([{ ...maker, orderCount: 2, freeLanes: null, offers: null }]).status, 'not-observed')
  assert.equal(score([{ ...maker, addonMissing: true }]).status, 'not-observed')
  assert.equal(score([{ ...maker, offers: null }]).status, 'not-observed')
  assert.equal(score([]).status, 'not-observed')
  assert.equal(score([maker], profile({ alerts: {
    armyProduction: { types: ['Barracks'], products: ['Marine'], seconds: 10 },
  } })).activeSamples, 0, 'a profile can restrict the check to empty queues')
})

test('an affordable delayed upgrade and low order rate require continuous evidence', () => {
  const upgrade = 'TerranInfantryWeaponsLevel1'
  const settings = profile({ alerts: { apm: { threshold: 20, seconds: 10 },
    upgrades: { seconds: 10, opportunities: [{ upgrade, producers: ['EngineeringBay'],
      armyTypes: ['Marine'], minArmy: 8, minerals: 100, gas: 100 }] } } })
  const rows = [0, 5, 10, 15].map(second => sample(second, { minerals: 100, vespene: 100,
    macroUnits: { EngineeringBay: { ready: 1, idle: 1 }, Marine: { ready: 8, idle: 1 } },
    productionOrders: [] }))
  const trace = rows.map(({ loop }) => ({ loop, macroAcceptedOrders: 0 }))
  const delayed = scoreMacroBenchmark(report(rows), settings, [], trace)
  assert.equal(delayed.alerts.apm.status, 'alert')
  assert.equal(delayed.alerts.upgrades.byUpgrade[upgrade].status, 'alert')
  const completion = { event: 'Upgrade', playerId: 1, gameloop: loop(5), upgradeTypeName: upgrade }
  const completed = scoreMacroBenchmark(report(rows), settings, [completion], trace.map((row, index) =>
    ({ ...row, macroAcceptedOrders: index * 3 })))
  assert.equal(completed.alerts.apm.status, 'observed')
  assert.equal(completed.alerts.upgrades.byUpgrade[upgrade].status, 'observed')
  const absent = scoreMacroBenchmark(report([rows[0], rows[3]]), settings, null, [trace[0], trace[3]])
  assert.equal(absent.alerts.apm.status, 'not-observed')
  assert.equal(absent.alerts.upgrades.status, 'not-observed')
})

test('research availability requires the exact SC2 offer and accounts for already queued research', () => {
  const upgrade = 'TerranInfantryWeaponsLevel1'
  const goals = profile({ alerts: { upgrades: { seconds: 10, opportunities: [{
    upgrade, producers: ['EngineeringBay'], armyTypes: ['Marine'], minerals: 100, gas: 100, requireOffer: true,
  }] } } })
  const offer = { abilityId: 20, upgrades: [upgrade], ambiguous: false }
  const order = { products: [{ kind: 'upgrade', name: upgrade }] }
  const score = (researchOffers, extra = {}, catalog = [upgrade]) => {
    const samples = [0, 5, 10].map(second => sample(second, {
      minerals: 100, vespene: 100, productionOrders: [], queuedProductionOrders: [],
      macroUnits: { EngineeringBay: { ready: 1, idle: 1 }, Marine: { ready: 8, idle: 1 } },
      macroProduction: [{ maker: 'EngineeringBay', orderCount: 0, researchOffers }],
      ...extra,
    }))
    return scoreMacroBenchmark({ ...report(samples), macroResearchCatalog: catalog }, goals, []).alerts.upgrades.byUpgrade[upgrade]
  }
  assert.equal(score([offer]).status, 'alert')
  assert.equal(score([]).status, 'observed')
  assert.equal(score(null).status, 'not-observed')
  assert.equal(score([offer], {}, []).status, 'not-observed')
  assert.equal(score([{ ...offer, ambiguous: true }]).status, 'not-observed')
  assert.equal(score([offer], { queuedProductionOrders: [order] }).activeSamples, 0)
  assert.equal(score([offer], { productionOrders: [order] }).activeSamples, 0)
  const unknownOrder = { products: [...order.products, { kind: 'upgrade', name: 'AnotherUpgrade' }] }
  assert.equal(score([offer], { queuedProductionOrders: [unknownOrder] }).status, 'not-observed')
  assert.equal(score([offer], { queuedProductionOrders: undefined }).status, 'not-observed')
})

test('explicitly missing observer fields cannot satisfy a macro benchmark', () => {
  const samples = [350, 355, 360].map(second => sample(second, {
    minerals: 0, vespene: 0, foodUsed: 45, foodCap: 46, macroCommon: {
      minerals: null, vespene: 0, foodUsed: null, foodCap: 46,
    },
  }))
  const goals = profile({ finish: { kind: 'time', value: 360 }, supply: { 6: { total: 40 } },
    alerts: { minerals: { threshold: 1000, seconds: 10, fromSecond: 350 },
      gas: { threshold: 750, seconds: 10, fromSecond: 350 },
      supply: { freeAtMost: 2, seconds: 10, fromSecond: 350 } } })
  const score = scoreMacroBenchmark(report(samples), goals)
  assert.equal(score.marks[0].total.status, 'not-observed')
  assert.equal(score.alerts.minerals.status, 'not-observed')
  assert.equal(score.alerts.gas.status, 'observed')
  assert.equal(score.alerts.supply.status, 'not-observed')
})


test('the benchmark verdict separates failures from missing evidence across the whole practice window', () => {
  const opening = [born(3, 'Marine', 1)]
  const settings = profile({ finish: { kind: 'time', value: 570 }, maxGapSeconds: 6,
    supply: { 6: { total: 45 }, 8: { total: 70 } }, opening: [{ type: 'Marine', count: 1, bySecond: 5 }],
    alerts: { minerals: { threshold: 1000, seconds: 10, fromSecond: 30 },
      macroEnergy: { types: { OrbitalCommand: 125, Queen: 160 }, seconds: 10 } } })
  const rows = Array.from({ length: 115 }, (_, i) => sample(i * 5, {
    foodUsed: i < 90 ? 45 : 80, minerals: 200,
    macroUnits: i < 20 ? {} : { OrbitalCommand: { energy: 25 } },
  }))
  const score = (values, events = opening) => scoreMacroBenchmark(report(values), settings, events)
  assert.deepEqual(score(rows).verdict, { status: 'passed', failed: [], unverified: [] })

  const gap = structuredClone(rows)
  gap[50].macroUnits = { OrbitalCommand: { energy: 25 }, Queen: { ready: 1 } }
  const incomplete = score(gap, null)
  assert.equal(incomplete.alerts.macroEnergy.status, 'observed')
  assert.equal(incomplete.alerts.macroEnergy.windowCovered, false)
  assert.deepEqual(incomplete.verdict, { status: 'incomplete', failed: [],
    unverified: ['opening/1', 'alerts/macroEnergy'] })

  const energyGap = structuredClone(rows)
  energyGap[50].macroUnits.OrbitalCommand.energyMissing = true
  assert.equal(score(energyGap).alerts.macroEnergy.windowCovered, false)
  energyGap[50].macroUnits.OrbitalCommand.energy = 125
  assert.equal(score(energyGap).alerts.macroEnergy.windowCovered, true)
  assert.equal(score(energyGap).alerts.macroEnergy.activeSamples, 1)

  for (const row of gap.slice(52, 55)) {
    row.minerals = 1500
    row.macroUnits.OrbitalCommand.energy = 125
  }
  const failed = score(gap, [born(6, 'Marine', 1)])
  assert.deepEqual(failed.verdict, { status: 'failed',
    failed: ['opening/1', 'alerts/minerals', 'alerts/macroEnergy'], unverified: ['alerts/macroEnergy'] })
})

test('a build-only preflight is incomplete and cannot supply observations', () => {
  const preflight = report([])
  delete preflight.playerId
  preflight.status = 'built'
  const settings = profile({ finish: { kind: 'time', value: 600 }, supply: { 10: { total: 100 } },
    alerts: { apm: { threshold: 20, seconds: 30 } } })
  const { verdict } = scoreMacroBenchmark(preflight, settings)
  assert.deepEqual(verdict, { status: 'incomplete', failed: [],
    unverified: ['finish', 'supply/10/total', 'opening', 'alerts/apm'] })
  preflight.samples.push(sample(600, { foodUsed: 100 }))
  assert.throws(() => scoreMacroBenchmark(preflight, settings), /Expected player-one match observations/u)
})

test('complete Benchmarker coverage requires all marks, applicable alerts and verified replay evidence', () => {
  const settings = profile({ alerts: { workerProduction: { products: ['SCV'] },
    armyProduction: { products: ['Marine'] } } })
  const mark = minute => ({ minute, total: { status: 'met' } })
  const observed = { status: 'observed', windowCovered: true }
  const score = { marks: [mark(6), mark(8), { minute: 10, total: { status: 'unconfigured' } }],
    verdict: { status: 'passed', failed: [], unverified: [] },
    alerts: { minerals: observed, supply: observed, supplyBlocked: observed, workerProduction: observed,
      armyProduction: observed, apm: observed, armyIdle: observed, macroEnergy: observed } }
  const coverage = benchmarkerCoverage(score, settings)
  assert.equal(coverage.status, 'incomplete')
  assert.deepEqual(coverage.unconfigured, ['supply/10/total', 'alerts/gas', 'alerts/upgrades'])
  assert.deepEqual(coverage.unverified, ['replay'])
  score.marks[2] = mark(10)
  settings.notApplicableAlerts = { gas: 'The faction has no gas resource', upgrades: 'No research recipes' }
  assert.equal(benchmarkerCoverage(score, settings, { replayVerified: true }).status, 'passed')
  assert.equal(benchmarkerCoverage(score, settings).status, 'incomplete')
  score.verdict.unverified.push('alerts/apm')
  assert.equal(benchmarkerCoverage(score, settings, { replayVerified: true }).status, 'incomplete')
  score.verdict.failed.push('alerts/minerals')
  assert.equal(benchmarkerCoverage(score, settings, { replayVerified: true }).status, 'failed')
  assert.throws(() => benchmarkerCoverage(score, profile({ notApplicableAlerts: { apm: 'no data' } })),
    /Invalid Benchmarker exemption for apm/u)
  assert.throws(() => benchmarkerCoverage(score, profile({ notApplicableAlerts: { gas: '  ' } })),
    /Invalid Benchmarker exemption for gas/u)
})

test('a quiet alert window does not prove the army, production or macro ability was exercised', () => {
  const settings = profile({ alerts: {
    macroEnergy: { types: { OrbitalCommand: 125 }, seconds: 5 },
    armyIdle: { types: ['Marine'], minReady: 2, seconds: 5 },
    armyProduction: { types: ['Barracks'], products: ['Marine'], seconds: 5 },
  } })
  const rows = [0, 5, 10].map(second => sample(second, { macroUnits: {} }))
  const checks = () => benchmarkerCoverage(scoreMacroBenchmark(report(rows), settings), settings).unverified
  assert.ok(checks().includes('alerts/macroEnergy/OrbitalCommand/owner'))
  assert.ok(checks().includes('alerts/armyIdle/opportunity'))
  assert.ok(checks().includes('alerts/armyProduction/opportunity'))
  rows[1].macroUnits = { OrbitalCommand: { ready: 1, energy: 0 }, Marine: { ready: 2, idle: 0 } }
  rows[1].productionOrders = [{ maker: 'Barracks', products: [{ kind: 'unit', name: 'Marine' }] }]
  assert.ok(checks().every(name => !name.endsWith('/opportunity') && !name.endsWith('/owner')))
})

test('only comparison against a baseline may change the ViseAI package bytes', () => {
  const sha = digit => digit.repeat(64)
  const reference = 'file:Mods/crossover-library/mods/ViseAI.SC2Mod'
  const match = { seed: 5, baseMapSha256: sha('a'), rules: {}, controller: 'installed ViseAI' }
  const run = (vise, other = 'd') => ({ faction: 'Terran', mapSha256: sha('b'),
    opponent: { race: 'Protoss', difficulty: 'Medium' }, match,
    packageEvidence: { before: { roots: [reference],
      packages: [{ reference, sha256: sha(vise) }, { reference: 'file:Mods/Void.SC2Mod', sha256: sha(other) }] } } })
  const version = { engineVersion: { baseBuild: 98745 } }
  const conditions = (data, sameBuild) => macroReferenceConditions(data, version, { sameBuild })
  assert.deepEqual(conditions(run('e'), false), conditions(run('f'), false))
  assert.notDeepEqual(conditions(run('e'), true), conditions(run('f'), true))
  assert.notDeepEqual(conditions(run('e'), false), conditions(run('e', 'f'), false))
})

test('the live monitor uses ready unit identities, current alerts and the current observation despite a stale replay checkpoint', () => {
  const match = report([])
  match.match = { toEnd: false, seconds: 900 }
  match.replay = { loop: loop(1) }
  const monitor = createMacroLiveMonitor(profile({ finish: { kind: 'time', value: 20 },
    opening: [{ type: 'Marine', count: 2, bySecond: 12 }],
    alerts: { minerals: { threshold: 500, seconds: 5 }, apm: { threshold: 20, seconds: 5 } } }))
  const unit = (tag, buildProgress = 1) => ({ tag, name: 'Marine', buildProgress })
  const update = (second, minerals, owned) => {
    const row = sample(second, { minerals, foodUsed: 20 })
    match.samples.push(row)
    return monitor(match, row, owned)
  }
  assert.equal(update(5, 600, [unit(1)]).opening.nextGoal.type, 'Marine')
  const active = update(10, 600, [unit('1'), unit(2, 0.9)])
  assert.equal(active.opening.completed, 0)
  assert.deepEqual(active.openingSteps, [{ type: 'Marine', count: 2, bySecond: 12, observedLoop: null,
    status: 'pending', deltaSeconds: null }])
  assert.deepEqual(active.warnings, ['minerals'])
  assert.deepEqual(active.unavailableAlerts, ['apm'])
  const caughtUp = update(15, 400, [unit('1'), unit(2)])
  assert.equal(caughtUp.opening.completed, 1)
  assert.deepEqual(caughtUp.openingSteps, [{ type: 'Marine', count: 2, bySecond: 12, observedLoop: loop(15),
    status: 'late', deltaSeconds: (loop(15) - loop(12)) / LOOPS_PER_SECOND }])
  assert.deepEqual(caughtUp.warnings, [])
  const unknown = update(17, 400, null)
  assert.equal(unknown.opening, null)
  assert.equal(unknown.openingSteps, null)
  const finished = update(21, 2000, [unit(3)])
  assert.equal(finished.status, 'window-finished')
  assert.equal(finished.loop, loop(20))
  assert.equal(update(30, 2000, []), finished)
})

test('live hints advance on observed completed upgrades and mark missing evidence separately', () => {
  const upgrade = { kind: 'upgrade', type: 'InfantryWeapons', count: 1, bySecond: 10 }
  const monitor = createMacroLiveMonitor(profile({ opening: [
    { type: 'EngineeringBay', count: 1, bySecond: 8 }, upgrade,
    { type: 'Marine', count: 1, bySecond: 18 },
  ] }))
  const match = report([])
  const update = (second, macroUpgrades) => {
    const row = sample(second, { macroUpgrades })
    match.samples.push(row)
    return monitor(match, row, [{ name: 'EngineeringBay', tag: 1, buildProgress: 1 }])
  }
  assert.equal(update(5, []).opening.nextGoal.kind, 'upgrade')
  const unknown = update(12)
  assert.equal(unknown.opening.nextGoal.overdue, false)
  assert.equal(unknown.openingSteps[1].status, 'not-observed')
  assert.equal(unknown.openingSteps[1].observedLoop, null)
  assert.equal(update(13, []).openingSteps[1].status, 'overdue')
  const completed = update(15, [upgrade.type])
  assert.equal(completed.opening.nextGoal.type, 'Marine')
  assert.equal(completed.openingSteps[1].observedLoop, loop(15))
  assert.equal(completed.openingSteps[1].status, 'late')
})

test('saved matchup measurements show live progress against the verified reference', () => {
  const settings = profile({ finish: { kind: 'time', value: 600 }, supply: { 6: { total: 40 } },
    opening: [{ type: 'Marine', count: 1, bySecond: 300 }] })
  const baseline = scoreMacroBenchmark(report([sample(360, { foodUsed: 45, foodArmy: 20 }), sample(600)]),
    settings, [born(120, 'Marine', 1)])
  const saved = { ...settings, referenceReplaySha256: 'f'.repeat(64),
    referenceMeasurements: macroReferenceMeasurements(baseline) }
  const match = report([])
  const monitor = createMacroLiveMonitor(saved)
  const update = (second, owned, values) => {
    const row = sample(second, values)
    match.samples.push(row)
    return monitor(match, row, owned)
  }
  const waiting = update(125, [])
  assert.equal(waiting.reference.opening[0].deltaSeconds, null)
  assert.equal(waiting.reference.opening[0].behindBySeconds, 5)
  const marine = { name: 'Marine', tag: '1', buildProgress: 1 }
  assert.equal(update(130, [marine]).reference.opening[0].deltaSeconds, 10)
  const checkpoint = update(360, [marine], { foodUsed: 48, foodArmy: 15 })
  assert.equal(checkpoint.reference.replaySha256, saved.referenceReplaySha256)
  assert.deepEqual(checkpoint.reference.supply[0], { minute: 6, totalDelta: 3, armyDelta: -5 })
  assert.throws(() => createMacroLiveMonitor({ ...saved, opening: [{ type: 'Reaper', count: 1, bySecond: 300 }] }),
    /Live reference opening goals differ/u)
})

test('the runner saves a live benchmark from the existing observer samples', async () => {
  let currentLoop = 0
  let saves = 0
  let queries = 0
  let abilityResponse = true
  const unit = (tag, unitType, name, owner, orders = []) =>
    ({ tag, unitType, name, owner, pos: { x: 4, y: 6 }, buildProgress: 1, orders, buffs: [] })
  const training = { abilityId: 1002, progress: 0.5 }
  const facility = (tag, addOnTag, orders) => ({ ...unit(tag, 102, 'Factory', 1, orders), addOnTag })
  const addon = tag => unit(tag, 104, 'FactoryReactor', 1)
  const owned = [unit('1', 101, 'Marine', 1), unit('2', 102, 'Factory', 1),
    facility('3', '13', [training]), facility('5', '15', [training, training]),
    facility('6', '16', [training, { ...training, progress: 0 }]),
    facility('7', '17', [training]), facility('8', '18', [training]),
    facility('9', '19', [{ abilityId: 1003, progress: 0.5 }]),
    addon('13'), addon('15'), addon('16'), { ...addon('17'), buildProgress: 0.5 }, addon('19'),
    unit('20', 105, 'EngineeringBay', 1),
    { ...unit('21', 106, 'OrbitalCommand', 1), energyMax: 200, energy: 25 },
    { ...unit('22', 106, 'OrbitalCommand', 1), energyMax: 200 }]
  const raw = [...owned, unit('4', 102, 'Factory', 2)]
  const fields = { minerals: 75, vespene: 0, foodUsed: 12, foodCap: 15, foodWorkers: 12 }
  const state = () => ({ observation: { gameLoop: currentLoop, playerCommon: fields,
    rawData: { units: raw, player: { upgradeIds: [7] } } } })
  const api = { playerId: 1, catalog: {
    unitNames: new Map([[101, 'Marine'], [102, 'Factory'], [104, 'FactoryReactor'], [105, 'EngineeringBay']]),
    unitData: new Map([[103, { name: 'Hellion', abilityId: 1002 }], [104, { name: 'FactoryReactor', abilityId: 1003 }]]),
    abilityData: new Map([[1002, { linkName: 'FactoryTrain' }], [1003, { linkName: 'FactoryAddon' }]]),
    abilityNames: new Map([[1002, 'FactoryTrain'], [1003, 'FactoryAddon']]),
  },
    observe: async () => state(), units: async () => owned,
    step: async count => { currentLoop += count },
    request: async message => {
      if (message.data) return { data: { upgrades: [
        { upgradeId: 7, name: 'TestUpgrade' }, { upgradeId: 8, name: 'InfantryWeapons', abilityId: 1004 },
      ] } }
      if (message.query) {
        queries += 1
        assert.deepEqual(message.query, { abilities: ['2', '3', '20'].map(unitTag => ({ unitTag })), ignoreResourceRequirements: false })
        const abilities = abilityResponse ? ['2', '3', '20'].map(unitTag =>
          ({ unitTag, unitTypeId: unitTag === '20' ? 105 : 102, abilities: [{ abilityId: unitTag === '20' ? 1004 : 1002 }] })) : []
        return { query: { abilities } }
      }
      return { observation: state() }
    } }
  const match = report([])
  const goals = profile({ opening: [{ type: 'Marine', count: 1, bySecond: 1 }],
    alerts: { macroEnergy: { types: { OrbitalCommand: 125 }, seconds: 1 },
      armyProduction: { types: ['Factory'], products: ['Hellion'],
      parallelAttachments: { FactoryReactor: 2 }, seconds: 1 }, upgrades: { seconds: 1, opportunities: [{
      upgrade: 'InfantryWeapons', producers: ['EngineeringBay'], armyTypes: ['Marine'], minerals: 50, gas: 0, requireOffer: true,
    }] } } })
  await playGame(api, match, { toEnd: true, economySeconds: 2, save: () => { saves += 1 },
    updateMacro: createMacroLiveMonitor(goals), macroAlerts: goals.alerts })
  assert.equal(match.macroStart.loop, 0)
  assert.equal(match.macroStart.vespene, 0)
  assert.equal(match.macroStart.units.filter(([type]) => type === 'Marine').length, 1)
  assert.deepEqual(match.samples[0].macroUpgrades, ['TestUpgrade'])
  assert.deepEqual(match.samples[0].macroUnits.OrbitalCommand,
    { ready: 2, idle: 2, energy: 25, energyMissing: true,
      energyOwners: [{ tag: '21', energy: 25 }, { tag: '22', energy: null }] })
  assert.deepEqual(match.samples[0].macroCommon, { minerals: 75, vespene: 0, foodUsed: 12, foodCap: 15 })
  assert.equal(match.samples[0].productionOrders[0].tag, '3')
  assert.deepEqual(match.samples[0].queuedProductionOrders.map(({ tag, progress }) => [tag, progress]), [['6', 0]])
  assert.deepEqual(match.macroProductionCatalog, ['Hellion'])
  assert.deepEqual(match.macroResearchCatalog, ['InfantryWeapons'])
  const production = match.samples[0].macroProduction
  assert.deepEqual(production.find(({ tag }) => tag === '20').researchOffers,
    [{ abilityId: 1004, upgrades: ['InfantryWeapons'], ambiguous: false }])
  const queues = production.filter(({ maker }) => maker === 'Factory')
  assert.deepEqual(queues.map(({ tag, capacity, freeLanes }) => [tag, capacity, freeLanes]), [
    ['2', 1, 1], ['3', 2, 1], ['5', 2, 0], ['6', 2, null], ['7', 1, 0], ['8', 1, null], ['9', 2, null],
  ])
  assert.deepEqual(queues.filter(({ offers }) => offers !== null).map(({ tag, offers }) => [tag, offers]), [
    ['2', [{ abilityId: 1002, products: ['Hellion'] }]], ['3', [{ abilityId: 1002, products: ['Hellion'] }]],
  ])
  assert.equal(queries, 1)
  assert.equal(match.macroLive.opening.completed, 1)
  assert.ok(saves >= 2)

  currentLoop = 0
  delete fields.vespene
  abilityResponse = false
  const missing = report([])
  await playGame(api, missing, { toEnd: true, economySeconds: 2,
    updateMacro: createMacroLiveMonitor(goals), macroAlerts: goals.alerts })
  assert.match(missing.macroProductionQueryError, /matching producer/u)
  assert.equal(missing.macroStart.vespene, null)
  assert.equal(missing.samples[0].macroCommon.vespene, null)
  assert.ok(missing.samples[0].macroProduction.every(({ offers }) => offers === null))
  assert.ok(missing.macroLive.unavailableAlerts.includes('armyProduction'))
})

test('the repeat compares starts, openings and sampled orders, and requires continuous evidence', () => {
  const settings = profile({ repeatThroughSecond: 20, maxGapSeconds: 6,
    opening: [{ type: 'Marine', count: 1, bySecond: 20 }] })
  const first = report([5, 10, 15, 20].map(second => sample(second, {
    minerals: 50, vespene: 0, foodUsed: 12, foodCap: 15, workers: 12, units: { SCV: 12 }, doing: { 'SCV: Gather': 12 },
  })))
  first.macroStart = { loop: 0, minerals: 50, vespene: 0, foodUsed: 12, foodCap: 15, units: [['SCV', 4, 6]] }
  first.replay = { loop: loop(23) }
  const second = structuredClone(first)
  const events = [born(0, 'SCV', 1), { ...born(0, 'Probe', 2), controlPlayerId: 2 }, born(15, 'Marine', 3)]
  const compare = (other = second, replay = events) => compareMacroRepeat(first, other, settings, events, replay)
  assert.equal(compare().status, 'match')
  assert.equal(compare(second, events.slice(0, 1)).status, 'not-observed')
  second.macroStart.loop = loop(5)
  assert.equal(compare().status, 'not-observed')
  second.macroStart.loop = 0
  assert.equal(compare(second, [...events.slice(0, 2), born(16, 'Marine', 3)]).openingMatches, false)
  second.macroStart.units[0][1] += 1
  assert.equal(compare().startMatches, false)
  second.samples[1].doing = { 'SCV: idle': 12 }
  assert.equal(compare().firstDifference.repeat.loop, loop(10))
  second.samples.splice(2, 1)
  assert.equal(compare().status, 'not-observed')
})

test('the bookmark check requires rollback and a repeat of the same opening in one game', async () => {
  const simulate = async ({ incompleteStart, noOrder, reject, changeStart, changeRepeat } = {}) => {
    let gameLoop = 0, mark, restored = false
    const calls = []
    const api = {
      observedPlayerId: 1,
      step: async distance => { gameLoop += distance },
      observe: async () => ({ observation: { gameLoop, playerCommon: { minerals: gameLoop > (mark ?? 0) ? 25 : 50,
        vespene: 0, foodUsed: 12, foodCap: 15, foodWorkers: 12 }, rawData: {
        player: { upgradeIds: [] },
        units: incompleteStart && gameLoop === 0 ? [] : [
          { tag: '11', unitType: 12, owner: 1, pos: { x: 10 + Number(Boolean(restored && changeStart)), y: 12 },
            orders: gameLoop > (mark ?? 0) && !noOrder
              ? [{ abilityId: restored && changeRepeat ? 24 : 23, progress: 0.4 }] : [] },
          { tag: '21', unitType: 22, owner: 2, pos: { x: 46, y: 36 } },
        ],
      } } }),
      request: async request => {
        const [command] = Object.keys(request)
        calls.push(command)
        if (command === 'quickSave') mark = gameLoop
        else if (command === 'quickLoad') {
          if (reject) throw new Error('bookmark unavailable')
          restored = true
          gameLoop = mark
        } else assert.fail('Unexpected request ' + command)
        return { [command]: {} }
      },
    }
    const result = await checkMacroReset(api, profile({ repeatThroughSecond: 10 }), { allowanceLoops: 900, stepLoops: 80 })
    assert.deepEqual(calls, ['quickSave', 'quickLoad'])
    return result
  }
  const match = await simulate()
  assert.equal(match.status, 'match')
  assert.equal(match.phase, 'complete')
  assert.equal(match.start.loop, 0)
  assert.deepEqual(match.start, match.restored)
  assert.equal(match.end.loop, loop(10))
  assert.equal(match.sampled, 3)
  assert.equal(match.orderProgressObserved, true)
  assert.equal((await simulate({ incompleteStart: true })).start.loop, 16)
  assert.equal((await simulate({ noOrder: true })).status, 'not-observed')
  assert.equal((await simulate({ reject: true })).phase, 'quickLoad')
  assert.equal((await simulate({ changeStart: true })).phase, 'restored-start')
  const diverged = await simulate({ changeRepeat: true })
  assert.equal(diverged.phase, 'repeat-window')
  assert.deepEqual(diverged.changed, ['roster'])
})

test('accepted order telemetry flags prolonged inactivity and rejects decreasing counters', () => {
  const published = { 0: 4242, 199: 7, 825: 4,
    826: loop(5), 827: 10, 828: loop(10), 829: 10, 830: loop(15), 831: 10, 832: loop(20), 833: 10 }
  const match = report([5, 10, 15, 20].map(second => sample(second)))
  const settings = profile({ alerts: { apm: { threshold: 20, seconds: 10 } } })
  const trace = publishedMacroOrderTrace({ published })
  assert.equal(scoreMacroBenchmark(match, settings, null, trace).alerts.apm.status, 'alert')
  published[833] = 9
  assert.throws(() => publishedMacroOrderTrace({ published }), /unordered macro telemetry/u)
})

test('live APM warns on recent accepted-order counters and becomes unavailable when they stop', () => {
  const settings = profile({ maxGapSeconds: 6, alerts: { apm: { threshold: 20, seconds: 5 } } })
  const match = report([])
  const monitor = createMacroLiveMonitor(settings)
  const update = (second, rows) => {
    const row = sample(second)
    match.samples.push(row)
    return monitor(match, row, [], rows)
  }
  assert.deepEqual(update(0, []).unavailableAlerts, ['apm'])
  update(5, [])
  const low = [0, 5, 10].map(second => sample(second, { macroAcceptedOrders: 10 }))
  assert.deepEqual(update(10, low).warnings, ['apm'])
  assert.deepEqual(update(15, [...low, sample(15, { macroAcceptedOrders: 20 })]).warnings, [])
  const stale = update(25, low)
  assert.deepEqual(stale.warnings, [])
  assert.deepEqual(stale.unavailableAlerts, ['apm'])
})

test('gas recovery requires isolated resource demand, a real order and a replayed upgrade', () => {
  const upgrade = 'TerranInfantryWeaponsLevel3'
  const reportOf = values => ({ published: Object.fromEntries(values.map((value, i) => [811 + i, value])), samples: [] })
  const control = reportOf([2, 489, 1, 9, 1600, 175, 0, 0, 0, 175, 0, 0, 0, 2])
  assert.equal(scoreGasRecovery(control, [], 14400, 'control').pass, true)
  assert.equal(scoreGasRecovery({ ...control, published: { ...control.published, 820: 149 } }, [], 14400, 'control').pass, false)
  const candidate = reportOf([4, 489, 1, 9, 1600, 175, 493, 494, 501, 175, 530, 750, 272, 2])
  const events = [{ event: 'Upgrade', playerId: 1, upgradeTypeName: upgrade, gameloop: 750 * 16 }]
  assert.equal(scoreGasRecovery(candidate, events, 14400, 'candidate').pass, false)
  candidate.samples.push({ loop: 531 * 16, productionOrders: [{ maker: 'EngineeringBay', progress: 0.1,
    products: [{ kind: 'upgrade', name: upgrade }] }] })
  assert.equal(scoreGasRecovery(candidate, [], 14400, 'candidate').pass, false)
  assert.equal(scoreGasRecovery(candidate, events, 14400, 'candidate').pass, true)
  candidate.published[823] = 74
  assert.equal(scoreGasRecovery(candidate, events, 14400, 'candidate').pass, false)
})

test('gas commitment requires the competing orders, exact spend and native corroboration', () => {
  const tick = 400
  const events = [
    { event: 'UnitInit', controlPlayerId: 1, unitTypeName: 'Factory', gameloop: 550, x: 60, y: 62 },
    { event: 'UnitBorn', controlPlayerId: 1, unitTypeName: 'Reaper', gameloop: 910,
      creatorUnitTagIndex: 7, creatorUnitTagRecycle: 2 },
  ]
  const quote = [4, tick, 100, 50, 149, 0, 149, 1, 100, 1, tick + 4, 60, 62]
  const make = values => ({
    published: Object.fromEntries(values.map((value, i) => [811 + i, value])),
    samples: [{ loop: 480, productionOrders: [{ maker: 'Barracks', progress: 0.1,
      tag: String(7 * 2 ** 18 + 2), products: [{ kind: 'unit', name: 'Reaper' }] }] }],
  })
  const candidate = make(quote)
  assert.equal(scoreGasCommitment(candidate, events, 5760, true).status, 'passed')
  const control = make(quote.map((value, index) => ({ 5: 1, 6: 99, 7: 0, 8: 0 })[index] ?? value))
  assert.equal(scoreGasCommitment(control, [events[1]], 5760, false).status, 'passed')
  assert.equal(scoreGasCommitment(control, events, 5760, true).status, 'failed')
  assert.equal(scoreGasCommitment(candidate, [events[1]], 5760, true).status, 'incomplete')
  assert.equal(scoreGasCommitment(candidate, [{ ...events[0], gameloop: tick }, events[1]], 5760, true).status, 'incomplete')
  assert.equal(scoreGasCommitment(candidate, [events[0], { ...events[1], creatorUnitTagIndex: 8 }], 5760, true).status, 'incomplete')
  assert.equal(scoreGasCommitment({ ...candidate, samples: [] }, events, 5760, true).status, 'incomplete')
})
