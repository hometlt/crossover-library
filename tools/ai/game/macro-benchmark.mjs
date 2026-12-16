// Score macro observations from run-factions.mjs against a matchup-specific benchmark.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { isDeepStrictEqual } from 'node:util'
import { LOOPS_PER_SECOND } from '../../../../crossover-tiberium/tools/sc2api/sc2api.mjs'

import { openingUnitCounts } from './match-opening.mjs'
import { checkedReplayPlayer, checkedTechRuns, gameplayEndLoop, replayTechEvents } from './tech-coverage.mjs'
import { modkit } from '../workspace.mjs'

const finite = Number.isFinite
const benchmarkerAlerts = [
  'minerals', 'gas', 'supply', 'supplyBlocked', 'macroEnergy',
  'upgrades', 'workerProduction', 'armyProduction', 'apm', 'armyIdle',
]
const optionalBenchmarkerAlerts = new Set(['gas', 'macroEnergy', 'upgrades'])
const withMacroCommon = row => row.macroCommon ? { ...row, ...row.macroCommon } : row
const metric = (value, threshold) => {
  if (!finite(threshold)) return { status: 'unconfigured', value }
  if (!finite(value)) return { status: 'not-observed', value }
  return { status: value >= threshold ? 'met' : 'below-target', value, threshold }
}

function prolonged(samples, { seconds, fromSecond = 0 }, maxGapLoops, endLoop, condition) {
  let first = null
  let last = null
  let longestLoops = 0
  let known = 0
  let activeSamples = 0
  let firstKnown = null
  let lastKnown = null
  let coveredLoops = 0
  const durationLoops = seconds * LOOPS_PER_SECOND
  const startLoop = fromSecond * LOOPS_PER_SECOND
  const alerts = []
  for (const row of samples) {
    if (row.loop < startLoop) continue
    const active = condition(row)
    if (active === null) {
      firstKnown = null
      lastKnown = null
    } else {
      known += 1
      if (lastKnown === null || row.loop - lastKnown > maxGapLoops) firstKnown = row.loop
      lastKnown = row.loop
      coveredLoops = Math.max(coveredLoops, row.loop - firstKnown)
    }
    if (!active || (last !== null && row.loop - last > maxGapLoops)) first = null
    if (!active) { last = null; continue }
    activeSamples += 1
    first ??= row.loop
    last = row.loop
    const elapsed = row.loop - first
    longestLoops = Math.max(longestLoops, elapsed)
    if (elapsed >= durationLoops) {
      if (alerts.at(-1)?.startLoop === first) alerts.at(-1).endLoop = row.loop
      else alerts.push({ startLoop: first, endLoop: row.loop })
    }
  }
  return { status: alerts.length ? 'alert' : coveredLoops >= durationLoops ? 'observed' : 'not-observed',
    knownSamples: known, activeSamples, coveredSeconds: coveredLoops / LOOPS_PER_SECOND,
    longestSeconds: longestLoops / LOOPS_PER_SECOND,
    windowCovered: firstKnown !== null && firstKnown - startLoop <= maxGapLoops &&
      endLoop - lastKnown <= maxGapLoops && lastKnown - firstKnown >= durationLoops,
    activeNow: last !== null && endLoop - last <= maxGapLoops && last - first >= durationLoops, alerts }
}

function unitSummary(row, types) {
  if (!row.macroUnits) return null
  let ready = 0
  let idle = 0
  for (const type of types) {
    ready += row.macroUnits[type]?.ready ?? 0
    idle += row.macroUnits[type]?.idle ?? 0
  }
  return { ready, idle }
}

function researchGap(row, rule) {
  if (!Number.isSafeInteger(row.researchAvailable) || row.researchAvailable < 0 || !Array.isArray(row.productionOrders)) return null
  if (row.researchAvailable === 0) return false
  return !row.productionOrders.some(order => order.products?.some(product =>
    product.kind === 'upgrade' && (!rule.upgrades || rule.upgrades.includes(product.name))))
}

function configuredResearchChecks(upgrades, events) {
  assert.ok(Array.isArray(upgrades) && upgrades.length > 0, 'Expected research opportunities')
  const text = value => typeof value === 'string' && value.length > 0
  const ids = values => Array.isArray(values) && values.every(text)
  const idsOrEmpty = values => values === undefined || ids(values)
  const byName = new Map()
  for (const rule of upgrades) {
    assert.ok(rule && text(rule.upgrade) && ids(rule.producers) && rule.producers.length > 0 &&
      ids(rule.armyTypes) && rule.armyTypes.length > 0 && idsOrEmpty(rule.requiredUnits) &&
      idsOrEmpty(rule.requiredUpgrades) && (rule.requireOffer === undefined || typeof rule.requireOffer === 'boolean') &&
      finite(rule.minerals) && rule.minerals >= 0 &&
      finite(rule.gas) && rule.gas >= 0 && (rule.minArmy === undefined ||
        Number.isSafeInteger(rule.minArmy) && rule.minArmy > 0), 'Invalid research opportunity')
    assert.ok(!byName.has(rule.upgrade), 'Duplicate research opportunity: ' + rule.upgrade)
    byName.set(rule.upgrade, rule)
  }
  const completed = new Map()
  for (const event of events ?? []) {
    if (event.event !== 'Upgrade' || event.playerId !== 1 || event.gameloop <= 0) continue
    const gameLoop = completed.get(event.upgradeTypeName) ?? Infinity
    completed.set(event.upgradeTypeName, Math.min(gameLoop, event.gameloop))
  }
  return { byName, completed, observed: events !== null }
}

function researchOffer(row, rule, catalog) {
  if (!catalog.has(rule.upgrade) || !Array.isArray(row.macroProduction)) return null
  const makers = row.macroProduction.filter(entry => rule.producers.includes(entry.maker) && entry.orderCount === 0)
  let unknown = makers.length !== unitSummary(row, rule.producers).idle
  for (const entry of makers) {
    if (!Array.isArray(entry.researchOffers)) {
      unknown = true
      continue
    }
    for (const { upgrades, ambiguous } of entry.researchOffers) {
      if (!upgrades.includes(rule.upgrade)) continue
      if (!ambiguous && upgrades.length === 1) return true
      unknown = true
    }
  }
  return unknown ? null : false
}

function configuredResearchGap(row, rule, completed, catalog) {
  if (!row.macroUnits || !Array.isArray(row.productionOrders) ||
      !finite(row.minerals) || !finite(row.vespene)) return null
  const finished = id => completed === null ? row.macroUpgrades.includes(id) :
    (completed.get(id) ?? Infinity) <= row.loop
  if (finished(rule.upgrade) || row.minerals < rule.minerals || row.vespene < rule.gas ||
      unitSummary(row, rule.producers).idle === 0 || unitSummary(row, rule.armyTypes).ready < (rule.minArmy ?? 1) ||
      rule.requiredUnits?.some(type => !(row.macroUnits[type]?.ready > 0)) ||
      rule.requiredUpgrades?.some(id => !finished(id))) return false
  const orders = [...row.productionOrders, ...(row.queuedProductionOrders ?? [])]
    .filter(order => order.products?.some(product => product.kind === 'upgrade' && product.name === rule.upgrade))
  if (!rule.requireOffer) return orders.length === 0
  if (orders.some(order => order.products.length === 1)) return false
  if (orders.length || !Array.isArray(row.queuedProductionOrders)) return null
  return researchOffer(row, rule, catalog)
}

function scoreResearchOpportunities(samples, rule, maxGapLoops, endLoop, trackerEvents, report) {
  const { byName, completed, observed } = configuredResearchChecks(rule.opportunities, trackerEvents)
  const catalog = new Set(report.macroResearchCatalog ?? [])
  const byUpgrade = Object.fromEntries([...byName].map(([id, opportunity]) => {
    const check = prolonged(samples, rule, maxGapLoops, endLoop, row => {
      if (report.productionUpgradeDataError || (!observed && !Array.isArray(row.macroUpgrades))) return null
      return configuredResearchGap(row, opportunity, observed ? completed : null, catalog)
    })
    const exercised = check.activeSamples > 0 || (completed.get(id) ?? Infinity) <= endLoop
    return [id, { ...check, exercised }]
  }))
  const checks = Object.values(byUpgrade)
  const status = checks.some(check => check.status === 'alert') ? 'alert' :
    checks.some(check => check.status === 'not-observed') ? 'not-observed' : 'observed'
  return { status, byUpgrade }
}

function productionIdle(row, rule, readyAtLimit, catalogProducts) {
  const producers = unitSummary(row, rule.types)
  if (producers === null || (!rule.products && readyAtLimit === null)) return null
  const parallel = rule.parallelAttachments
  if ((parallel ? producers.ready : producers.idle) === 0) return false
  if (finite(rule.maxWorkers) && !finite(row.workers)) return null
  if (finite(rule.maxWorkers) && row.workers >= rule.maxWorkers) return false
  if ((finite(rule.minMinerals) && !finite(row.minerals)) || (finite(rule.minGas) && !finite(row.vespene))) return null
  if ((row.minerals ?? 0) < (rule.minMinerals ?? 0) || (row.vespene ?? 0) < (rule.minGas ?? 0)) return false
  if (!rule.products) return readyAtLimit > 0

  if (!Array.isArray(row.macroProduction)) return null
  const makers = row.macroProduction.filter(entry =>
    rule.types.includes(entry.maker) && (parallel || (entry.orderCount ?? 0) === 0))
  const missingProducts = rule.products.some(name => !catalogProducts.has(name))
  let unknown = makers.length !== (parallel ? producers.ready : producers.idle)
  for (const { offers, orderCount, addon, addonReady, addonMissing, capacity, freeLanes } of makers) {
    if (parallel && (!Number.isSafeInteger(orderCount) || (orderCount > 0 && addonMissing))) {
      unknown = true
      continue
    }
    if (orderCount > 0) {
      if (!parallel || !addonReady || !Object.hasOwn(parallel, addon)) continue
      if (capacity !== parallel[addon] || !Number.isSafeInteger(freeLanes) || freeLanes < 0 || freeLanes >= capacity) {
        unknown = true
        continue
      }
      if (freeLanes === 0) continue
    }
    if (!Array.isArray(offers)) {
      unknown = true
      continue
    }
    if (missingProducts) unknown = true
    for (const { products, ambiguous } of offers) {
      if (!products.some(name => rule.products.includes(name))) continue
      if (!ambiguous && products.every(name => rule.products.includes(name))) return true
      unknown = true
    }
  }
  return unknown ? null : false
}

export function publishedMacroOrderTrace(report) {
  const published = report.published
  if (!Object.hasOwn(published ?? {}, 825)) return null
  const count = published[825]
  assert.ok(published[0] === 4242 && published[199] === 7 && Number.isInteger(count) &&
    count >= 0 && count <= 180, 'Invalid macro telemetry header')
  let lastLoop = 0
  let lastOrders = 0
  return Array.from({ length: count }, (_, index) => {
    const loop = published[826 + 2 * index]
    const macroAcceptedOrders = published[827 + 2 * index]
    assert.ok(Number.isSafeInteger(loop) && loop > lastLoop && Number.isSafeInteger(macroAcceptedOrders) &&
      macroAcceptedOrders >= lastOrders, 'Incomplete or unordered macro telemetry at sample ' + (index + 1))
    lastLoop = loop
    lastOrders = macroAcceptedOrders
    return { loop, macroAcceptedOrders }
  })
}

export function parseMacroOrderTrace(log, player = 1) {
  const snapshots = new Map()
  for (const match of log.matchAll(/\bVISE MACRO player=(\d+) loop=(\d+) accepted=(\d+)\b/gu)) {
    if (Number(match[1]) !== player) continue
    const loop = Number(match[2])
    const count = Number(match[3])
    assert.ok(Number.isSafeInteger(loop) && Number.isSafeInteger(count), 'Invalid macro trace sample')
    assert.ok(!snapshots.has(loop) || snapshots.get(loop) === count, 'Conflicting macro trace at loop ' + loop)
    snapshots.set(loop, count)
  }
  const samples = [...snapshots].sort(([a], [b]) => a - b).map(([loop, macroAcceptedOrders]) => ({ loop, macroAcceptedOrders }))
  assert.ok(samples.every((row, index) => index === 0 || row.macroAcceptedOrders >= samples[index - 1].macroAcceptedOrders),
    'Macro trace mixes order counters from different runs')
  return samples
}

function rate(samples, maxGapLoops) {
  let previous
  return samples.map(row => {
    const count = row.macroAcceptedOrders
    const before = previous
    previous = Number.isSafeInteger(count) && count >= 0 ? { loop: row.loop, count } : undefined
    const distance = before ? row.loop - before.loop : 0
    return { ...row, effectiveAPM: before && previous && previous.count >= before.count &&
      distance > 0 && distance <= maxGapLoops
      ? (previous.count - before.count) * 60 * LOOPS_PER_SECOND / distance : null }
  })
}

function scoreOpening(steps, events, lastLoop, unavailable = []) {
  const observed = events?.filter(row => row.gameloop <= lastLoop)
  const evidence = observed ? replayTechEvents(observed, 1) : null
  const initial = evidence === null ? {} : openingUnitCounts(observed, 1, 0)
  const initialUpgrades = new Set(observed?.filter(row => row.event === 'Upgrade' && row.playerId === 1 &&
    row.gameloop === 0).map(row => row.upgradeTypeName))
  let previousLoop = 0
  let missingEvidence = false
  return steps.map((step, index) => {
    const { type, count, bySecond, kind = 'unit' } = step
    assert.ok(typeof type === 'string' && type && Number.isSafeInteger(count) && count > 0 &&
      (kind === 'unit' || (kind === 'upgrade' && count === 1)) &&
      finite(bySecond) && bySecond > 0, 'Invalid opening step ' + (index + 1))
    const starting = kind === 'upgrade' ? Number(initialUpgrades.has(type)) : initial[type] ?? 0
    const completion = count <= starting ? 0 : evidence?.completions.get(type)
      ?.filter(entry => entry.kind === kind)[count - starting - 1]?.loop
    if (evidence === null || (completion === undefined && unavailable.includes(kind))) missingEvidence = true
    if (missingEvidence) return { ...step, status: 'not-observed' }
    const deadline = Math.round(bySecond * LOOPS_PER_SECOND)
    const loop = completion === undefined || previousLoop === null ? null : Math.max(previousLoop, completion)
    previousLoop = loop
    const status = loop !== null ? (loop <= deadline ? 'met' : 'late') : lastLoop >= deadline ? 'missed' : 'not-observed'
    return { ...step, loop, status }
  })
}

export function createMacroLiveMonitor(profile) {
  const steps = profile.opening ?? []
  const reference = profile.referenceMeasurements
  if (reference) {
    assert.match(profile.referenceReplaySha256 ?? '', /^[a-f0-9]{64}$/u, 'Live reference must pin the replay SHA-256')
    assert.ok(Array.isArray(reference.opening) && reference.opening.length === steps.length &&
      reference.opening.every(({ type, count, kind, bySecond, loop }, index) => {
        const step = steps[index]
        return type === step.type && count === step.count && kind === (step.kind ?? 'unit') &&
          bySecond === step.bySecond && Number.isSafeInteger(loop) && loop >= 0
      }), 'Live reference opening goals differ from the profile')
    assert.ok(Array.isArray(reference.supply) && reference.supply.length === 3 &&
      reference.supply.every(({ minute, total, army }, index) => minute === 6 + 2 * index &&
        [total, army].every(value => value === null || (finite(value) && value >= 0))), 'Invalid live reference supply')
  }
  const goalTypes = new Set(steps.filter(step => (step.kind ?? 'unit') === 'unit').map(step => step.type))
  const goalUpgrades = new Set(steps.filter(step => step.kind === 'upgrade').map(step => step.type))
  const seen = new Map()
  const seenUpgrades = new Set()
  const events = []
  let last
  return (report, sample, owned, orderTrace = null) => {
    if (last?.status === 'window-finished') return last
    for (const { name, tag, buildProgress } of owned ?? []) {
      const key = String(tag)
      if (!goalTypes.has(name) || buildProgress !== 1 || !/^[1-9]\d*$/u.test(key)) continue
      if (!seen.has(key)) seen.set(key, new Set())
      const types = seen.get(key)
      if (types.has(name)) continue
      types.add(name)
      events.push({ event: 'UnitBorn', gameloop: sample.loop, controlPlayerId: 1,
        unitTypeName: name, unitTagIndex: key, unitTagRecycle: 0 })
    }
    for (const name of sample.macroUpgrades ?? []) {
      if (!goalUpgrades.has(name) || seenUpgrades.has(name)) continue
      seenUpgrades.add(name)
      events.push({ event: 'Upgrade', gameloop: sample.loop, playerId: 1, upgradeTypeName: name })
    }
    if (report.samples.length === 0) return null
    const unavailable = []
    if (!Array.isArray(owned)) unavailable.push('unit')
    if (!Array.isArray(sample.macroUpgrades)) unavailable.push('upgrade')
    const score = scoreMacroBenchmark({ ...report, replay: undefined }, profile, null, orderTrace,
      unavailable.length === 2 ? null : events, unavailable)
    const status = score.finish.observedLoop === null ? 'active' : 'window-finished'
    const latestRaw = report.samples.findLast(row => row.loop <= score.finish.evaluatedThroughLoop)
    const latest = latestRaw && withMacroCommon(latestRaw)
    const warnings = Object.entries(score.alerts).flatMap(([name, check]) => {
      if (check.activeNow) return [name]
      return Object.entries(check.byUpgrade ?? {}).filter(([, item]) => item.activeNow)
        .map(([id]) => name + '/' + id)
    })
    const lastOrderLoop = orderTrace?.findLast(row => row.loop <= score.finish.evaluatedThroughLoop)?.loop ?? null
    const staleAPM = orderTrace !== null && (lastOrderLoop === null ||
      score.finish.evaluatedThroughLoop - lastOrderLoop > (profile.maxGapSeconds ?? 12) * LOOPS_PER_SECOND)
    return last = { source: 'sampled-observation', status, loop: score.finish.evaluatedThroughLoop,
      supply: { total: latest?.foodUsed ?? null, army: latest?.foodArmy ?? null, cap: latest?.foodCap ?? null },
      marks: score.marks, opening: score.openingProgress,
      openingSteps: score.openingProgress === null ? null : score.opening.map(({ type, count, kind, bySecond, loop, status }) => {
        const observedLoop = loop ?? null
        return { type, count, ...(kind && { kind }), bySecond, observedLoop,
          status: status === 'missed' ? 'overdue' : status === 'not-observed' && loop === null ? 'pending' : status,
          deltaSeconds: observedLoop === null ? null : (observedLoop - Math.round(bySecond * LOOPS_PER_SECOND)) / LOOPS_PER_SECOND }
      }),
      ...(reference && { reference: {
        replaySha256: profile.referenceReplaySha256,
        opening: score.opening.map((step, index) => {
          const referenceLoop = reference.opening[index].loop
          const elapsed = step.status === 'not-observed' && step.loop === undefined ? null :
            step.loop ?? score.finish.evaluatedThroughLoop
          return { type: step.type, referenceLoop, deltaSeconds: finite(step.loop) ?
            (step.loop - referenceLoop) / LOOPS_PER_SECOND : null,
          behindBySeconds: finite(elapsed) ? Math.max(0, elapsed - referenceLoop) / LOOPS_PER_SECOND : null }
        }),
        supply: score.marks.map((mark, index) => ({
          minute: mark.minute,
          totalDelta: delta(mark.total.value, reference.supply[index].total),
          armyDelta: delta(mark.army.value, reference.supply[index].army),
        })),
      } }),
      warnings,
      unavailableAlerts: Object.entries(score.alerts).filter(([name, check]) =>
        check.status === 'not-observed' || (name === 'apm' && staleAPM))
        .map(([name]) => name) }
  }
}

function openingProgress(loop, opening, evidence) {
  if (loop === null || !evidence || opening.length === 0) return null
  const next = opening.findIndex(step => !Number.isSafeInteger(step.loop) || step.loop > loop)
  const completed = next === -1 ? opening.length : next
  const waiting = opening[next]
  return { completed, total: opening.length, nextGoal: waiting ? {
    type: waiting.type, count: waiting.count, ...(waiting.kind && { kind: waiting.kind }), bySecond: waiting.bySecond,
    overdue: waiting.loop !== undefined && loop >= Math.round(waiting.bySecond * LOOPS_PER_SECOND),
  } : null }
}

export function scoreMacroBenchmark(report, profile, trackerEvents = null, orderTrace = null,
  openingEvents = trackerEvents, unavailableOpeningKinds = []) {
  const preflight = report.status === 'built' && report.playerId === undefined && report.samples?.length === 0
  assert.ok(report.match && (report.playerId === 1 || preflight), 'Expected player-one match observations')
  assert.equal(report.faction, profile.faction, 'Benchmark faction mismatch')
  assert.equal(report.opponent?.race, profile.opponent, 'Benchmark opponent mismatch')
  const sampleGapSeconds = profile.maxGapSeconds ?? 12
  assert.ok(finite(sampleGapSeconds) && sampleGapSeconds > 0, 'Invalid observation gap')
  const maxGapLoops = sampleGapSeconds * LOOPS_PER_SECOND
  assert.ok(Array.isArray(report.samples), 'Missing match samples')
  const gameplayEnd = report.replay?.loop > 0 ? gameplayEndLoop(report) : null
  const raw = report.samples.filter(row => Number.isSafeInteger(row.loop) && row.loop >= 0 &&
    (gameplayEnd === null || row.loop < gameplayEnd)).map(withMacroCommon)
  assert.ok(raw.every((row, index) => index === 0 || row.loop > raw[index - 1].loop), 'Expected ordered unique observations')
  const finish = profile.finish ?? {}
  assert.ok(finish.kind === undefined ||
    (['time', 'supply'].includes(finish.kind) && finite(finish.value) && finish.value > 0), 'Invalid benchmark finish')
  const timeLimit = finish.kind === 'time' ? Math.round(finish.value * LOOPS_PER_SECOND) : Infinity
  const observedEnd = raw.find(row => finish.kind === 'supply' ? row.foodUsed >= finish.value
    : finish.kind === 'time' && row.loop >= timeLimit)
  const endLoop = Math.min(timeLimit, observedEnd?.loop ?? raw.at(-1)?.loop ?? -1)
  const samples = raw.filter(row => row.loop <= endLoop)
  const opening = scoreOpening(profile.opening ?? [], openingEvents, endLoop, unavailableOpeningKinds)
  const marks = [6, 8, 10].map(minute => {
    const targetLoop = Math.round(minute * 60 * LOOPS_PER_SECOND)
    const sample = samples.findLast(row => row.loop <= targetLoop)
    const seen = sample && targetLoop - sample.loop <= maxGapLoops && endLoop >= targetLoop
    const goals = profile.supply?.[minute]
    return { minute, loop: seen ? sample.loop : null,
      opening: openingProgress(endLoop >= targetLoop ? targetLoop : null, opening, openingEvents !== null),
      total: metric(seen ? sample.foodUsed ?? null : null, goals?.total),
      army: metric(seen ? sample.foodArmy ?? null : null, goals?.army) }
  })
  const free = row => finite(row.foodCap) && finite(row.foodUsed) && row.foodCap > 0 ? row.foodCap - row.foodUsed : null
  const alerts = {}
  const catalogProducts = new Set(report.macroProductionCatalog ?? [])
  for (const [name, rule] of Object.entries(profile.alerts ?? {})) {
    assert.ok(finite(rule.seconds) && rule.seconds > 0, 'Invalid duration for ' + name)
    assert.ok(rule.fromSecond === undefined || (finite(rule.fromSecond) && rule.fromSecond >= 0), 'Invalid start time for ' + name)
    let observe
    if (name === 'minerals' || name === 'gas') {
      assert.ok(finite(rule.threshold) && rule.threshold >= 0, 'Invalid resource threshold')
      const field = name === 'minerals' ? 'minerals' : 'vespene'
      observe = row => finite(row[field]) ? row[field] >= rule.threshold : null
    } else if (name === 'supply' || name === 'supplyBlocked') {
      const freeAtMost = name === 'supplyBlocked' ? 0 : rule.freeAtMost
      assert.ok(finite(freeAtMost) && freeAtMost >= 0, 'Invalid supply threshold')
      assert.ok((name === 'supply' && rule.ceiling === undefined) ||
        (finite(rule.ceiling) && rule.ceiling > 0), 'Expected faction supply ceiling')
      const ceiling = rule.ceiling ?? Infinity
      observe = row => {
        const space = free(row)
        return space === null ? null : row.foodCap < ceiling && space <= freeAtMost
      }
    } else if (name === 'macroEnergy') {
      assert.ok(rule.types && Object.keys(rule.types).length > 0 &&
        Object.values(rule.types).every(value => finite(value) && value >= 0), 'Invalid macro energy thresholds')
      observe = row => {
        if (!row.macroUnits) return null
        let missing = false
        for (const [type, threshold] of Object.entries(rule.types)) {
          const caster = row.macroUnits[type]
          if (!caster) continue
          if (finite(caster.energy) && caster.energy >= threshold) return true
          if (caster.energyMissing || !finite(caster.energy)) missing = true
        }
        return missing ? null : false
      }
    } else if (name === 'upgrades') {
      if (rule.opportunities === undefined) observe = row => researchGap(row, rule)
      else {
        alerts[name] = scoreResearchOpportunities(samples, rule, maxGapLoops, endLoop, trackerEvents, report)
        continue
      }
    } else if (name === 'workerProduction' || name === 'armyProduction' || name === 'armyIdle') {
      assert.ok(Array.isArray(rule.types) && rule.types.length > 0 && rule.types.every(type => typeof type === 'string' && type), 'Missing unit types for ' + name)
      if (name !== 'armyIdle' && rule.products !== undefined) {
        assert.ok(Array.isArray(rule.products) && rule.products.length > 0 &&
          rule.products.every(type => typeof type === 'string' && type), 'Missing production products for ' + name)
      }
      if (rule.parallelAttachments !== undefined) {
        assert.ok(name !== 'armyIdle' && rule.products && rule.parallelAttachments &&
          typeof rule.parallelAttachments === 'object' && !Array.isArray(rule.parallelAttachments) &&
          Object.entries(rule.parallelAttachments).length > 0 &&
          Object.entries(rule.parallelAttachments).every(([type, count]) =>
            type && Number.isSafeInteger(count) && count >= 2), 'Invalid parallel queue capacity for ' + name)
      }
      observe = name === 'armyIdle' ? row => {
        const army = unitSummary(row, rule.types)
        if (army === null) return null
        return army.ready >= (rule.minReady ?? 1) && army.idle / army.ready >= (rule.idleFraction ?? 1)
      } : row => productionIdle(row, rule, free(row), catalogProducts)
    } else if (name === 'apm') {
      assert.ok(finite(rule.threshold) && rule.threshold >= 0, 'Invalid effective APM threshold')
      observe = row => finite(row.effectiveAPM) ? row.effectiveAPM < rule.threshold : null
    } else throw new Error('Unknown macro alert: ' + name)
    const trace = name === 'apm' && orderTrace !== null ?
      orderTrace.filter(row => row.loop >= (samples[0]?.loop ?? Infinity) && row.loop <= (samples.at(-1)?.loop ?? -1)) : samples
    const check = prolonged(name === 'apm' ? rate(trace, maxGapLoops) : trace, rule, maxGapLoops, endLoop, observe)
    alerts[name] = check
    const withinRule = row => row.loop >= (rule.fromSecond ?? 0) * LOOPS_PER_SECOND
    if (name === 'macroEnergy') {
      check.unseenEnergyTypes = Object.keys(rule.types).filter(type => !samples.some(row =>
        withinRule(row) && finite(row.macroUnits?.[type]?.energy)))
    } else if (name === 'armyIdle') {
      check.exercised = samples.some(row => withinRule(row) && unitSummary(row, rule.types)?.ready >= (rule.minReady ?? 1))
    } else if ((name === 'armyProduction' || name === 'workerProduction') && rule.products) {
      check.exercised = check.activeSamples > 0 || samples.some(row =>
        withinRule(row) && row.productionOrders?.some(order => rule.types.includes(order.maker) &&
          order.products?.length === 1 && order.products[0].kind === 'unit' && rule.products.includes(order.products[0].name)))
    }
  }
  const score = { faction: report.faction, opponent: profile.opponent, marks,
    finish: { ...finish, observedLoop: observedEnd?.loop ?? null, evaluatedThroughLoop: endLoop < 0 ? null : endLoop },
    opening, openingProgress: openingProgress(endLoop < 0 ? null : endLoop, opening, openingEvents !== null),
    nextOpeningGoal: opening.find(step => step.loop === null || step.status === 'not-observed') ?? null, alerts }
  return { ...score, verdict: benchmarkVerdict(score) }
}

function benchmarkVerdict({ finish, marks, opening, alerts }) {
  const failed = []
  const unverified = []
  if (!finish.kind || finish.observedLoop === null) unverified.push('finish')
  for (const mark of marks) {
    for (const field of ['total', 'army']) {
      const { status } = mark[field]
      if (status === 'below-target') failed.push(`supply/${mark.minute}/${field}`)
      if (status === 'not-observed') unverified.push(`supply/${mark.minute}/${field}`)
    }
  }
  if (!opening.length) unverified.push('opening')
  opening.forEach(({ status }, index) => {
    if (status === 'missed' || status === 'late') failed.push(`opening/${index + 1}`)
    if (status === 'not-observed') unverified.push(`opening/${index + 1}`)
  })
  if (!Object.keys(alerts).length) unverified.push('alerts')
  for (const [name, check] of Object.entries(alerts)) {
    const checks = check.byUpgrade ? Object.entries(check.byUpgrade) : [['', check]]
    for (const [upgrade, result] of checks) {
      const key = upgrade ? `alerts/${name}/${upgrade}` : `alerts/${name}`
      if (result.status === 'alert') failed.push(key)
      if (!result.windowCovered) unverified.push(key)
    }
  }
  return { status: failed.length ? 'failed' : unverified.length ? 'incomplete' : 'passed', failed, unverified }
}

const delta = (current, reference) => finite(current) && finite(reference) ? current - reference : null

export function macroReferenceMeasurements(score) {
  return {
    opening: score.opening.map(({ type, count, kind = 'unit', bySecond, loop }) => ({ type, count, kind, bySecond, loop })),
    supply: score.marks.map(({ minute, total, army }) => ({ minute, total: total.value, army: army.value })),
  }
}

export function benchmarkerCoverage(score, profile, { replayVerified = false } = {}) {
  const unconfigured = []
  const notApplicable = profile.notApplicableAlerts ?? {}
  assert.ok(typeof notApplicable === 'object' && !Array.isArray(notApplicable), 'Expected notApplicableAlerts reasons')
  for (const [name, reason] of Object.entries(notApplicable)) {
    assert.ok(optionalBenchmarkerAlerts.has(name) && !Object.hasOwn(score.alerts, name) &&
      typeof reason === 'string' && reason.trim().length > 0, 'Invalid Benchmarker exemption for ' + name)
  }
  for (const mark of score.marks) {
    if (mark.total.status === 'unconfigured') unconfigured.push('supply/' + mark.minute + '/total')
  }
  for (const name of benchmarkerAlerts) {
    if (!Object.hasOwn(score.alerts, name) && !Object.hasOwn(notApplicable, name)) unconfigured.push('alerts/' + name)
  }
  for (const name of ['workerProduction', 'armyProduction']) {
    if (score.alerts[name] && !profile.alerts?.[name]?.products) unconfigured.push('alerts/' + name + '/products')
  }
  if (score.alerts.upgrades && !profile.alerts?.upgrades?.opportunities?.every(rule => rule.requireOffer)) {
    unconfigured.push('alerts/upgrades/offers')
  }
  const failed = score.verdict.failed
  const unverified = [...score.verdict.unverified, ...(!replayVerified ? ['replay'] : [])]
  for (const [name, check] of Object.entries(score.alerts)) {
    if (check.exercised === false) unverified.push('alerts/' + name + '/opportunity')
    for (const type of check.unseenEnergyTypes ?? []) unverified.push('alerts/' + name + '/' + type + '/owner')
    for (const [id, result] of Object.entries(check.byUpgrade ?? {})) {
      if (!result.exercised) unverified.push('alerts/' + name + '/' + id + '/opportunity')
    }
  }
  return { status: failed.length ? 'failed' : unconfigured.length || unverified.length ? 'incomplete' : 'passed',
    failed, unverified, unconfigured, notApplicable }
}

export function compareMacroBenchmarks(current, reference) {
  assert.ok(Number.isSafeInteger(reference.finish.observedLoop) && reference.opening.length > 0 &&
    reference.opening.every(step => Number.isSafeInteger(step.loop)), 'Reference must finish the session and complete the opening')
  assert.equal(current.opening.length, reference.opening.length, 'Reference opening differs')
  assert.equal(current.faction, reference.faction, 'Reference faction differs')
  assert.equal(current.opponent, reference.opponent, 'Reference opponent differs')
  const opening = current.opening.map((step, index) => {
    const baseline = reference.opening[index]
    assert.ok(step.type === baseline.type && step.count === baseline.count && step.bySecond === baseline.bySecond &&
      (step.kind ?? 'unit') === (baseline.kind ?? 'unit'),
      'Reference opening goal differs at step ' + (index + 1))
    return { type: step.type, count: step.count, currentLoop: step.loop ?? null, referenceLoop: baseline.loop,
      deltaLoops: delta(step.loop, baseline.loop), status: step.status }
  })
  return {
    openingCompletionDeltaLoops: opening.at(-1).deltaLoops,
    opening,
    supply: current.marks.map((mark, index) => ({
      minute: mark.minute, totalDelta: delta(mark.total.value, reference.marks[index].total.value),
      armyDelta: delta(mark.army.value, reference.marks[index].army.value),
    })),
  }
}

export function macroReferenceDecision(current, reference, profile) {
  if (current.verdict.status !== 'passed') return 'candidate-unverified'
  if (!reference) return 'first-reference'
  if (reference.verdict.status !== 'passed') return 'reference-unverified'

  const changes = compareMacroBenchmarks(current, reference)
  const gains = changes.opening.map(({ deltaLoops }) => finite(deltaLoops) ? -deltaLoops : null)
  for (const mark of changes.supply) {
    const goals = profile.supply?.[mark.minute]
    if (finite(goals?.total)) gains.push(mark.totalDelta)
    if (finite(goals?.army)) gains.push(mark.armyDelta)
  }
  if (current.finish.kind === 'supply') {
    gains.push(reference.finish.observedLoop - current.finish.observedLoop)
  }
  return gains.every(gain => finite(gain) && gain >= 0) && gains.some(gain => gain > 0)
    ? 'improved' : 'keep-reference'
}

export function compareMacroRepeat(current, repeat, profile, currentEvents, repeatEvents) {
  const seconds = profile.repeatThroughSecond ?? 180
  assert.ok(finite(seconds) && seconds > 0, 'Invalid repeat window')
  const end = Math.round(seconds * LOOPS_PER_SECOND)
  const maxGap = (profile.maxGapSeconds ?? 12) * LOOPS_PER_SECOND
  const initial = report => {
    const row = report.macroStart
    return row?.loop === 0 &&
      Array.isArray(row.units) && row.units.length > 0 &&
      [row.minerals, row.vespene, row.foodUsed, row.foodCap].every(finite) ? row : null
  }
  const samples = report => {
    const rows = report.samples.filter(row => row.loop > 0 && row.loop <= end).map(withMacroCommon)
    const covered = rows.length > 0 && end - rows.at(-1).loop <= maxGap && rows.every((row, index) => {
      const gap = row.loop - (rows[index - 1]?.loop ?? 0)
      return gap > 0 && gap <= maxGap && [row.minerals, row.vespene, row.foodUsed, row.foodCap, row.workers].every(finite) &&
        row.units && Object.keys(row.units).length > 0 && row.doing && Object.keys(row.doing).length > 0
    })
    return covered ? rows.map(({ loop, minerals, vespene, foodUsed, foodCap, workers, units, doing }) =>
      ({ loop, minerals, vespene, foodUsed, foodCap, workers, units, doing })) : null
  }
  const first = samples(current)
  const second = samples(repeat)
  const currentStart = initial(current)
  const repeatStart = initial(repeat)
  const through = report => !Number.isSafeInteger(report.replay?.loop) ? -1 :
    Math.min(report.replay.loop, (gameplayEndLoop(report) ?? Infinity) - 1)
  const opening = events => scoreOpening(profile.opening ?? [], events, end).map(step => step.loop)
  const startingCounts = events => Array.isArray(events) ? [1, 2].map(player => openingUnitCounts(events, player, 0)) : []
  const firstCounts = startingCounts(currentEvents)
  const secondCounts = startingCounts(repeatEvents)
  const hasStartingRoster = counts => counts.length === 2 && counts.every(units => Object.keys(units).length > 0)
  const firstMismatch = first && second ? Array.from({ length: Math.max(first.length, second.length) }, (_, index) => index)
    .find(index => !isDeepStrictEqual(first[index], second[index])) : undefined
  const replayStartsObserved = hasStartingRoster(firstCounts) && hasStartingRoster(secondCounts)
  const openingMatches = replayStartsObserved ? isDeepStrictEqual(opening(currentEvents), opening(repeatEvents)) : null
  const startMatches = currentStart && repeatStart && replayStartsObserved ?
    isDeepStrictEqual(currentStart, repeatStart) && isDeepStrictEqual(firstCounts, secondCounts) : null
  const observed = first && second && through(current) >= end && through(repeat) >= end &&
    startMatches !== null && openingMatches !== null
  return { status: observed ? (startMatches && openingMatches && firstMismatch === undefined ? 'match' : 'different') :
    'not-observed', throughSecond: seconds, startMatches, openingMatches,
    firstDifference: firstMismatch === undefined ? null : {
      current: first[firstMismatch] ?? null, repeat: second[firstMismatch] ?? null,
    } }
}

export function macroReferenceConditions(report, provenance, { sameBuild = false } = {}) {
  const { match, opponent } = report
  assert.ok(Number.isSafeInteger(match?.seed) && opponent?.race && opponent?.difficulty && match.rules &&
    [report.mapSha256, match.baseMapSha256].every(hash => /^[a-f0-9]{64}$/u.test(hash)), 'Incomplete reference match conditions')
  const packages = report.packageEvidence.before
  return {
    faction: report.faction, modRace: report.modRace, seed: match.seed, mapSha256: report.mapSha256,
    baseMapSha256: match.baseMapSha256, engineVersion: provenance.engineVersion,
    controller: match.controller, opponent, rules: match.rules, roots: packages.roots,
    packages: packages.packages.map(entry => !sameBuild && entry.reference === 'file:Mods/crossover-library/mods/ViseAI.SC2Mod'
      ? { ...entry, sha256: null } : entry),
  }
}

const readJson = async file => JSON.parse((await readFile(file, 'utf8')).replace(/^\uFEFF/u, ''))
const replayDigest = async file => createHash('sha256').update(await readFile(file)).digest('hex')

async function decodeMacroReplay(report, file, readReplay, checked = null) {
  const replay = checked?.runs[0].replay ?? path.resolve(path.dirname(file), report.replay.file)
  const expected = checked?.runs[0].sha256 ?? report.replay.sha256
  assert.equal(await replayDigest(replay), expected, 'Replay fingerprint mismatch')
  const decoded = await readReplay(replay)
  assert.equal(await replayDigest(replay), expected, 'Replay changed during decoding')
  if (checked) checkedReplayPlayer(decoded, checked.runs[0], checked.provenance, 1)
  return decoded.trackerEvents
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [file, profile, ...options] = process.argv.slice(2)
  const orders = options.find(arg => arg.startsWith('--orders-log='))?.slice('--orders-log='.length)
  const reference = options.find(arg => arg.startsWith('--reference='))?.slice('--reference='.length)
  const repeat = options.find(arg => arg.startsWith('--repeat='))?.slice('--repeat='.length)
  const requirePass = options.includes('--require-pass')
  const requireBenchmarker = options.includes('--require-benchmarker')
  const saveReference = options.find(arg => arg.startsWith('--save-reference='))?.slice('--save-reference='.length)
  assert.ok(file && profile && !(repeat && reference) && !(saveReference && (repeat || orders)) &&
    options.length === [orders, reference, repeat, requirePass, requireBenchmarker, saveReference].filter(Boolean).length,
    'Usage: node macro-benchmark.mjs REPORT.json PROFILE.json [--orders-log=GAME_LOG] [--reference=REPORT.json | --repeat=REPORT.json] [--require-pass] [--require-benchmarker] [--save-reference=NEW_PROFILE.json]')
  const [report, goals] = await Promise.all([readJson(file), readJson(profile)])
  const referenceFile = repeat ? null : reference ? path.resolve(reference) :
    goals.referenceReport ? path.resolve(path.dirname(profile), goals.referenceReport) : null

  let trackerEvents = null
  let replayVerified = false
  let comparison = null
  let repeatResult = null
  if (repeat) {
    const repeatPath = path.resolve(repeat)
    assert.notEqual(path.resolve(file), repeatPath, 'Repeat requires a second run')
    const [second, { readReplay }] = await Promise.all([readJson(repeatPath),
      import(modkit('modkit-extensions-blizzard/starcraft2/modules/replay/cli/replay-report.mjs'))])
    const checked = checkedTechRuns([file, repeatPath], 1, goals.faction)
    assert.ok(isDeepStrictEqual(macroReferenceConditions(report, checked.provenance, { sameBuild: true }),
      macroReferenceConditions(second, checked.provenance, { sameBuild: true })), 'Repeat match conditions or ViseAI build differ')
    const events = await Promise.all([report, second].map((run, index) =>
      decodeMacroReplay(run, [file, repeatPath][index], readReplay, { ...checked, runs: [checked.runs[index]] })))
    trackerEvents = events[0]
    replayVerified = true
    repeatResult = { report: repeatPath, replaySha256: second.replay.sha256,
      ...compareMacroRepeat(report, second, goals, ...events) }
  } else if (referenceFile) {
    const [baseline, { readReplay }] = await Promise.all([readJson(referenceFile),
      import(modkit('modkit-extensions-blizzard/starcraft2/modules/replay/cli/replay-report.mjs'))])
    if (!reference) {
      assert.match(goals.referenceReplaySha256 ?? '', /^[a-f0-9]{64}$/u, 'Profile must pin the reference replay SHA-256')
      assert.equal(baseline.replay?.sha256, goals.referenceReplaySha256, 'Profile reference replay fingerprint differs')
    }
    const currentRun = checkedTechRuns([file], 1, goals.faction)
    const baselineRun = checkedTechRuns([referenceFile], 1, goals.faction)
    assert.ok(isDeepStrictEqual(macroReferenceConditions(report, currentRun.provenance),
      macroReferenceConditions(baseline, baselineRun.provenance)), 'Reference match conditions differ')
    assert.notEqual(report.replay.sha256, baseline.replay.sha256, 'Reference is the same replay')
    const [currentEvents, referenceEvents] = await Promise.all([
      decodeMacroReplay(report, file, readReplay, currentRun),
      decodeMacroReplay(baseline, referenceFile, readReplay, baselineRun),
    ])
    trackerEvents = currentEvents
    comparison = { file: referenceFile, replaySha256: baseline.replay.sha256,
      score: scoreMacroBenchmark(baseline, goals, referenceEvents, publishedMacroOrderTrace(baseline)) }
    if (!reference && goals.referenceMeasurements) {
      assert.deepEqual(macroReferenceMeasurements(comparison.score), goals.referenceMeasurements,
        'Saved measurements differ from the verified reference')
    }
    replayVerified = true
  } else if ((requireBenchmarker || saveReference || goals.opening?.length || goals.alerts?.upgrades?.opportunities?.length) && report.replay?.file) {
    const { readReplay } = await import(modkit('modkit-extensions-blizzard/starcraft2/modules/replay/cli/replay-report.mjs'))
    const checked = saveReference || requireBenchmarker ? checkedTechRuns([file], 1, goals.faction) : null
    if (checked) macroReferenceConditions(report, checked.provenance)
    trackerEvents = await decodeMacroReplay(report, file, readReplay, checked)
    replayVerified = checked !== null
  }
  const trace = orders ? parseMacroOrderTrace(await readFile(orders, 'utf8'), report.playerId) : publishedMacroOrderTrace(report)
  const score = scoreMacroBenchmark(report, goals, trackerEvents, trace)
  if (requireBenchmarker) {
    score.benchmarker = benchmarkerCoverage(score, goals, { replayVerified })
    if (score.benchmarker.status !== 'passed') process.exitCode = 1
  }
  if (comparison) {
    score.reference = { report: comparison.file, replaySha256: comparison.replaySha256,
      currentReplaySha256: report.replay.sha256, ...compareMacroBenchmarks(score, comparison.score) }
  }
  if (repeatResult) {
    score.repeat = repeatResult
    if (repeatResult.status !== 'match') process.exitCode = 1
  }
  if (saveReference) {
    const status = requireBenchmarker && score.benchmarker.status !== 'passed' ? 'candidate-unverified' :
      macroReferenceDecision(score, comparison?.score, goals)
    score.referenceSave = { status }
    if (status === 'first-reference' || status === 'improved') {
      const output = path.resolve(saveReference)
      const profileSnapshot = { ...goals,
        referenceReport: path.relative(path.dirname(output), path.resolve(file)).split(path.sep).join('/'),
        referenceReplaySha256: report.replay.sha256, referenceMeasurements: macroReferenceMeasurements(score) }
      await writeFile(output, JSON.stringify(profileSnapshot, null, 2) + '\n', { flag: 'wx' })
      score.referenceSave.file = output
    }
    if (status.endsWith('-unverified')) process.exitCode = 1
  }
  if (requirePass && score.verdict.status !== 'passed') process.exitCode = 1
  console.log(JSON.stringify(score, null, 2))
}
