import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { AIR_BATTLE_BUDGET_TELEMETRY_END, verifyPlannedMatch } from './match-observation.mjs'
import { requirePreparedPackages } from './package-fingerprints.mjs'
import { packPortCheckMap } from './port-check-archive.mjs'
import { checkedReplayPlayer, checkedTechRuns, replayTag, replayTechEvents, SCENARIO_CLOCK_RATE } from './tech-coverage.mjs'
import { modkit } from '../workspace.mjs'
const { readReplay } = await import(modkit('modkit-extensions-blizzard/starcraft2/modules/replay/cli/replay-report.mjs'))

// Same bit order as ck_C1MobileBit in AirBattle.galaxy.
const mobile = ['Marine', 'VikingFighter', 'Thor', 'ThorAP', 'Liberator', 'Cyclone', 'Ghost', 'Battlecruiser']
const read = async file => JSON.parse(await readFile(file, 'utf8'))
const sha = bytes => createHash('sha256').update(bytes).digest('hex')

// Only quote a budget conflict when both alternatives could issue separately at contact.
export function scoreAirContactBudget(published, samples, gameplayEnd, expectedFirst) {
  const numbers = Array.from({ length: AIR_BATTLE_BUDGET_TELEMETRY_END - 825 }, (_, index) => published[825 + index])
  if (!numbers.every(value => Number.isSafeInteger(value) && value >= 0)) {
    return { status: 'incomplete', reason: 'missing-contact-quotes' }
  }
  const [contactLoop, marineMinerals, marineGas, marineFood, hellionMinerals, hellionGas, hellionFood, room] = numbers
  const recipes = {
    Marine: { minerals: marineMinerals, gas: marineGas, food: marineFood, maker: 'Barracks' },
    Hellion: { minerals: hellionMinerals, gas: hellionGas, food: hellionFood, maker: 'Factory' },
  }
  const context = { contactLoop, recipes }
  const availableAtContact = Object.values(recipes).every(recipe => recipe.minerals > 0 && recipe.food > 0 &&
    published[815] >= recipe.minerals && published[816] >= recipe.gas && room >= recipe.food)
  if (contactLoop <= 0 || !availableAtContact) return { status: 'incomplete', reason: 'options-unavailable-at-contact', ...context }

  const producers = new Set(['Barracks', 'Factory', 'Starport'])
  const ordersAt = sample => Array.isArray(sample?.productionOrders) && Array.isArray(sample.queuedProductionOrders)
    ? [...sample.productionOrders, ...sample.queuedProductionOrders].filter(order =>
      producers.has(order.maker) && order.products?.some(product => product.kind === 'unit')) : null
  const key = order => [order.tag, order.abilityId].join('/')
  let before = samples.findLast(sample => sample.loop < contactLoop)
  for (const after of samples) {
    if (after.loop < contactLoop) continue
    if (after.loop >= gameplayEnd || after.loop > contactLoop + 4 * SCENARIO_CLOCK_RATE) break
    const previous = ordersAt(before)
    const current = ordersAt(after)
    if (!previous || !current) return { status: 'incomplete', reason: 'missing-order-sample', ...context }
    const keys = new Set(previous.map(key))
    const newOrders = current.filter(order => !keys.has(key(order)))
    if (!newOrders.length) { before = after; continue }
    if (newOrders.length > 1) return { status: 'incomplete', reason: 'orders-in-same-sample', ...context }

    const [order] = newOrders
    const [product] = order.products
    const first = { type: product?.name, products: order.products, maker: order.maker, tag: order.tag,
      abilityId: order.abilityId, beforeLoop: before.loop, observedLoop: after.loop }
    const evidence = { ...context, first }
    const recipe = order.products.length === 1 && Object.hasOwn(recipes, product?.name) ? recipes[product.name] : null
    if (!recipe || order.maker !== recipe.maker) return { status: 'incomplete', reason: 'first-command-not-quoted', ...evidence }
    if (before.loop < contactLoop || after.loop - before.loop > 4) {
      return { status: 'incomplete', reason: 'missing-nearby-bank-snapshot', ...evidence }
    }
    const values = [before.minerals, before.vespene, after.minerals, after.vespene, before.foodCap, before.foodUsed]
    if (!values.every(value => Number.isFinite(value) && value >= 0)) {
      return { status: 'incomplete', reason: 'missing-resource-snapshot', ...evidence }
    }
    const bank = { minerals: before.minerals, gas: before.vespene, food: before.foodCap - before.foodUsed }
    const payment = { minerals: bank.minerals - after.minerals, gas: bank.gas - after.vespene }
    const constrained = Object.values(recipes).every(choice => bank.minerals >= choice.minerals &&
      bank.gas >= choice.gas && bank.food >= choice.food) &&
      (bank.minerals < marineMinerals + hellionMinerals || bank.gas < marineGas + hellionGas)
    const priced = { ...evidence, bank, payment }
    if (!constrained) return { status: 'incomplete', reason: 'no-competing-budget', ...priced }
    if (payment.minerals !== recipe.minerals || payment.gas !== recipe.gas) {
      return { status: 'incomplete', reason: 'unmatched-resource-change', ...priced }
    }
    return { status: first.type === expectedFirst ? 'matched' : 'different', expectedFirst, ...priced }
  }
  return { status: 'incomplete', reason: 'no-new-order-in-window', ...context }
}

export function scoreAirBattle(published, events, samples, gameplayEnd, scenario = 'C1Battle', contactBudget) {
  const groundControl = scenario === 'C2Battle'
  const telemetry = Array.from({ length: 14 }, (_, index) => published[811 + index])
  assert.ok(telemetry.every(value => Number.isSafeInteger(value) && value >= 0), 'Incomplete air-battle telemetry')
  const [spawned, orders, seen, peakAir, minerals, gas, airChoices, groundChoices, enemyHits, mobileHits, defenceHits, aircraftLost, engineering, hitMask] =
    telemetry
  assert.ok(hitMask < 2 ** mobile.length, 'Invalid mobile air-battle hit mask')
  const hitTypes = mobile.filter((_, index) => (hitMask & (1 << index)) !== 0)
  // The visibility timer has one-second resolution. Match air-response queues sampled after that whole second.
  const afterContact = (seen + 1) * SCENARIO_CLOCK_RATE
  const sightSecondStart = seen * SCENARIO_CLOCK_RATE
  const window = events.filter(event => event.gameloop < gameplayEnd)
  const { completions } = replayTechEvents(window, 1)
  const newMobile = []
  let vikingOrderLoop = null
  let previousOrders = new Map()
  for (const sample of samples) {
    if (sample.loop >= gameplayEnd) break
    const activeOrders = new Map()
    for (const order of sample.productionOrders ?? []) {
      const [product] = order.products ?? []
      if (order.products?.length !== 1 || product?.kind !== 'unit' || !mobile.includes(product.name)) continue
      if (groundControl && product.name === 'VikingFighter') vikingOrderLoop ??= sample.loop
      if (!(order.progress > 0)) continue
      const key = `${order.tag}:${order.abilityId}`
      const previous = previousOrders.get(key)
      const firstOrderLoop = previous && order.progress >= previous.progress ? previous.firstOrderLoop : sample.loop
      activeOrders.set(key, { progress: order.progress, firstOrderLoop })
      if (firstOrderLoop < sightSecondStart || sample.loop < afterContact) continue
      if (product.name === 'VikingFighter') vikingOrderLoop ??= sample.loop
      if (newMobile.some(row => row.type === product.name)) continue
      const complete = (completions.get(product.name) ?? []).find(row => row.kind === 'unit' && row.loop >= sample.loop)
      if (complete) newMobile.push({ type: product.name, maker: order.maker, observedOrderLoop: sample.loop, completeLoop: complete.loop })
    }
    previousOrders = activeOrders
  }
  // Damage telemetry already excludes turrets present at first sight. The replay can include starts in that second.
  const earliestTurretStart = groundControl ? 0 : sightSecondStart
  const turretStarts = new Map()
  let defence = null
  for (const event of window) {
    const key = `${event.unitTagIndex}:${event.unitTagRecycle}`
    if (event.event === 'UnitInit' && event.controlPlayerId === 1 &&
        event.unitTypeName === 'MissileTurret' && event.gameloop >= earliestTurretStart) turretStarts.set(key, event.gameloop)
    if (event.event === 'UnitDone' && turretStarts.has(key) && event.gameloop > turretStarts.get(key)) {
      defence = { type: 'MissileTurret', startLoop: turretStarts.get(key), completeLoop: event.gameloop }
      break
    }
  }
  const checks = {
    setup: spawned === 5 && orders === 5 && minerals === (contactBudget?.minerals ?? 1500) &&
      gas === (contactBudget?.gas ?? 1000) && airChoices >= 1 && groundChoices >= 1 && engineering === 1,
    contact: seen > 0 && afterContact < gameplayEnd && (groundControl ? peakAir === 0 : peakAir > 0),
    battle: enemyHits > 0,
    mobileResponse: mobileHits > 0 && newMobile.some(row => hitTypes.includes(row.type)),
    staticResponse: defence !== null && defenceHits > 0,
  }
  const priority = contactBudget ? scoreAirContactBudget(published, samples, gameplayEnd, groundControl ? 'Hellion' : 'Marine') : null
  return { pass: checks.setup && checks.contact && checks.battle && (groundControl || checks.mobileResponse || checks.staticResponse) &&
      (!priority || priority.status === 'matched'), checks, ...(priority && { priority }),
    seen, peakAir, budget: { minerals, gas }, readyRecipes: { airChoices, groundChoices }, enemyHits, mobileHits, hitTypes, defenceHits,
    enemiesLost: aircraftLost, newMobile, defence, vikingOrderLoop, turretOrdered: turretStarts.size > 0 }
}

export function compareResponses(air, ground) {
  if (air.priority || ground.priority) {
    const changedFirstOrder = air.priority?.status === 'matched' && ground.priority?.status === 'matched' &&
      air.priority.first.type !== ground.priority.first.type
    return { pass: air.pass && ground.pass && changedFirstOrder, changedFirstOrder }
  }
  const vikingHit = air.newMobile.some(row => row.type === 'VikingFighter') && air.hitTypes.includes('VikingFighter')
  const additionalViking = vikingHit && ground.vikingOrderLoop === null
  const additionalTurret = air.checks.staticResponse && !ground.turretOrdered
  return { pass: air.pass && ground.pass && (additionalViking || additionalTurret), additionalViking, additionalTurret }
}

export function verifyBattlePair(air, ground) {
  const normalize = ({ rules, ...match }, scenario) => {
    assert.equal(rules.scenario, scenario)
    return { ...match, rules: { ...rules, scenario: '' } }
  }
  assert.deepEqual(normalize(air.match, 'C1Battle'), normalize(ground.match, 'C2Battle'),
    'The control changes more than the battle scenario')
  assert.deepEqual(air.opponent, ground.opponent)
  assert.deepEqual(air.mapRecipe.dependencies, ground.mapRecipe.dependencies)
  assert.deepEqual(air.packageEvidence.before, ground.packageEvidence.before)
  assert.notEqual(air.mapSha256, ground.mapSha256)
}

export function scoreMixedAirRaid(published, events, gameplayEnd, localMix = false, guardGap = false) {
  const telemetry = Array.from({ length: 13 }, (_, index) => published[811 + index])
  assert.ok(telemetry.every(value => Number.isSafeInteger(value) && value >= 0), 'Incomplete mixed air-raid telemetry')
  const [seen, air, total, groundOrders, airOrders, raidHits, turretHits, localChoice, rearX, rearY, frontX, frontY, hall] = telemetry
  const rear = [rearX, rearY]
  const front = [frontX, frontY]
  const distance = (event, at) => Math.hypot(event.x - at[0], event.y - at[1])
  const before = seen * SCENARIO_CLOCK_RATE
  const after = (seen + 1) * SCENARIO_CLOCK_RATE
  const window = events.filter(event => event.gameloop < gameplayEnd)
  const born = (type, player) => window.filter(event => event.event === 'UnitBorn' &&
    event.unitTypeName === type && event.controlPlayerId === player)
  const frontHall = born('CommandCenter', 1).some(event => event.gameloop <= before && distance(event, front) <= 5)
  const rearHall = born('CommandCenter', 1).some(event => event.gameloop <= before && distance(event, rear) <= 5)
  const starts = new Map()
  let defence = null
  for (const event of window) {
    const tag = replayTag(event.unitTagIndex, event.unitTagRecycle)
    if (!tag) continue
    if (event.event === 'UnitInit' && event.controlPlayerId === 1 && event.unitTypeName === 'MissileTurret' &&
        event.gameloop >= before && distance(event, rear) <= 17.5 && distance(event, rear) < distance(event, front)) {
      starts.set(tag, event)
    }
    const start = starts.get(tag)
    if (event.event === 'UnitDone' && start && event.gameloop > start.gameloop) {
      defence = { tag, x: start.x, y: start.y, started: start.gameloop, completed: event.gameloop }
      break
    }
  }
  const groundRoster = born('SiegeTank', 2)
  const groundAtContact = localMix ? groundRoster.filter(event => {
    const tag = replayTag(event.unitTagIndex, event.unitTagRecycle)
    return tag && event.gameloop <= before && distance(event, rear) <= 20 &&
      !window.some(other => other.event === 'UnitDied' && other.gameloop <= after &&
        replayTag(other.unitTagIndex, other.unitTagRecycle) === tag)
  }).length : null
  const checks = {
    setup: hall === 1 && frontHall && rearHall && Math.hypot(rearX - frontX, rearY - frontY) >= 26 &&
      airOrders === 5 && groundOrders >= 4 && born('Banshee', 2).length === airOrders && groundRoster.length >= groundOrders &&
      (!localMix || (groundAtContact >= 4 && Number.isSafeInteger(published[824]) && published[824] >= 4)),
    contact: seen > 0 && after < gameplayEnd && air > 0 && 2 * air < total && raidHits > 0,
    localResponse: localChoice > 0 && defence !== null && turretHits > 0,
  }
  let existingGuard
  if (guardGap) {
    const observation = published[824] ?? 0
    const valid = Number.isSafeInteger(observation) && observation >= 0
    const samples = valid ? Math.floor(observation / 1000) : 0
    const closestTenths = valid ? observation % 1000 : 0
    const localGuards = born('MissileTurret', 1).filter(event => event.gameloop <= before &&
      distance(event, rear) >= 9 && distance(event, rear) <= 16)
    const guard = localGuards.length === 1 ? replayTag(localGuards[0].unitTagIndex, localGuards[0].unitTagRecycle) : null
    const aliveAtContact = guard !== null && !window.some(event => event.event === 'UnitDied' && event.gameloop <= after &&
      replayTag(event.unitTagIndex, event.unitTagRecycle) === guard)
    existingGuard = { tag: guard, samples, closestDistance: closestTenths / 10, aliveAtContact }
    checks.guardOutsideRange = aliveAtContact && samples >= 2 && samples <= 6 && closestTenths > 80
  }
  return { pass: Object.values(checks).every(Boolean), checks, seen, air, total, groundOrders, airOrders, raidHits, turretHits, localChoice,
    rear, front, defence, ...(localMix && { groundAtContact, visibleLocalGround: published[824] ?? null }),
    ...(guardGap && { existingGuard }) }
}

export function scoreAirLanding(published, events, samples, gameplayEnd) {
  const telemetry = Array.from({ length: 14 }, (_, index) => published[811 + index])
  assert.ok(telemetry.every(value => Number.isSafeInteger(value) && value >= 0), 'Incomplete air-landing telemetry')
  const [spawned, landOrders, airBefore, valueBefore, airFirst, valueFirst, airLast, valueLast,
    seededOrders, initialIncomplete, peakCommitted, queueStart, queueEnd, plannerCommitted] = telemetry
  const start = queueStart * SCENARIO_CLOCK_RATE
  const end = queueEnd * SCENARIO_CLOCK_RATE
  const enemyTags = new Set(events.filter(event => event.event === 'UnitBorn' && event.controlPlayerId === 2 &&
    event.unitTypeName === 'VikingFighter' && event.gameloop < start)
    .map(event => replayTag(event.unitTagIndex, event.unitTagRecycle)).filter(Boolean))
  const landings = events.filter(event => event.event === 'UnitTypeChange' && event.unitTypeName === 'VikingAssault' &&
    event.gameloop > 0 && event.gameloop < start &&
    enemyTags.has(replayTag(event.unitTagIndex, event.unitTagRecycle)))
  const landed = new Set(landings.map(event => replayTag(event.unitTagIndex, event.unitTagRecycle)))
  const vikingMakers = new Set()
  let groundOrder = null
  const groundTypes = new Set(['Marine', 'Marauder', 'Reaper', 'Hellion'])
  for (const sample of samples) {
    if (sample.loop < start || sample.loop > end) continue
    for (const order of sample.productionOrders ?? []) {
      for (const product of order.products ?? []) {
        if (product.kind !== 'unit') continue
        if (order.maker === 'Starport' && product.name === 'VikingFighter' && order.tag) vikingMakers.add(order.tag)
        if (groundOrder === null && groundTypes.has(product.name)) {
          groundOrder = { type: product.name, maker: order.maker, loop: sample.loop }
        }
      }
    }
  }
  const checks = {
    morphs: spawned === 2 && landOrders === 2 && enemyTags.size === 2 && landings.length === 2 &&
      landed.size === 2 && landings[0].gameloop < landings[1].gameloop,
    airRemovedOnSight: airBefore > 0 && valueBefore === airBefore && 2 * airFirst === airBefore &&
      valueFirst > airFirst && airLast === 0 && valueLast > 0,
    reserveObserved: queueStart > 0 && queueEnd - queueStart === 12 && end < gameplayEnd &&
      seededOrders === 2 && initialIncomplete === 2 && vikingMakers.size === 2,
    reserveMaintained: peakCommitted === 2 && plannerCommitted === 2 && groundOrder !== null,
  }
  return { pass: Object.values(checks).every(Boolean), checks,
    enemy: { airBefore, valueBefore, airFirst, valueFirst, airLast, valueLast,
      landingLoops: landings.map(event => event.gameloop) },
    production: { seededOrders, initialIncomplete, peakCommitted, plannerCommitted, queueStart, queueEnd,
      vikingMakers: [...vikingMakers], groundOrder } }
}

export function scoreAirLoss(published, events, gameplayEnd) {
  const values = Array.from({ length: 10 }, (_, i) => published[811 + i])
  if (!values.every(value => Number.isSafeInteger(value) && value >= 0)) {
    return { pass: false, reason: 'incomplete-air-loss-telemetry' }
  }
  const [phase, worth, before, afterUntracked, afterVisible, afterFog, untracked, visible, fog, end] = values
  const tagOf = event => replayTag(event.unitTagIndex, event.unitTagRecycle)
  const births = events.filter(event => event.event === 'UnitBorn' && event.controlPlayerId === 2 &&
    event.unitTypeName === 'VikingFighter' && event.gameloop < end && tagOf(event))
  const birthsByTag = new Map(births.map(event => [tagOf(event), event.gameloop]))
  const deaths = events.filter(event => event.event === 'UnitDied' && birthsByTag.has(tagOf(event)) && event.gameloop < end)
  const links = [untracked, visible, fog].map(loop => deaths.filter(event => Math.abs(event.gameloop - loop) <= 2))
  const deathTags = new Set(links.flat().map(tagOf))
  const sameTick = links[0].length === 1 && Math.abs(birthsByTag.get(tagOf(links[0][0])) - untracked) <= 2
  const trackedBefore = links.slice(1).every(row => row.length === 1 && birthsByTag.get(tagOf(row[0])) < untracked - 2)
  const checks = {
    scriptCompleted: phase === 8 && worth > 0 && untracked > 0 && untracked < visible && visible < fog && fog < end && end < gameplayEnd,
    replayStages: births.length === 3 && birthsByTag.size === 3 && deaths.length === 3 && deathTags.size === 3 && sameTick && trackedBefore,
    establishedContacts: before === 2 * worth,
    untrackedPreserved: afterUntracked === before,
    witnessedRemoved: afterVisible === worth,
    fogPreserved: afterFog === afterVisible,
  }
  return { pass: Object.values(checks).every(Boolean), checks, threat: { worth, before, afterUntracked, afterVisible, afterFog },
    loops: { untracked, visible, fog, end }, replayDeaths: [...deathTags] }
}

async function verifyBattleRun(file, preflight, scenario) {
  const [report, prepared] = await Promise.all([read(file), read(preflight)])
  scenario ??= prepared.match?.rules?.scenario
  assert.ok(['C1Battle', 'C2Battle', 'C6AirRaid', 'C6LocalMix', 'C6GuardGap', 'C7AirLanding', 'C11AirLoss'].includes(scenario), 'Unsupported staged battle')
  assert.equal(report.status, 'completed')
  assert.equal(report.faction, 'Terran')
  const expectedBuild = Object.hasOwn(prepared, 'expectedBaseBuild') ? prepared.expectedBaseBuild : 98310
  assert.ok(Number.isInteger(expectedBuild) && expectedBuild > 0, 'Invalid prepared SC2 base build')
  assert.equal(report.engineVersion?.baseBuild, expectedBuild, 'SC2 base build differs from preflight')
  assert.equal(report.match.controller, 'installed ViseAI')
  assert.deepEqual([report.match.rules.scenario, report.match.rules.opponentMode, report.match.rules.dummy, report.match.rules.grant],
    [scenario, 2, false, '0:0:0'])
  verifyPlannedMatch(report.match, prepared.match)
  assert.deepEqual(report.opponent, prepared.opponent)
  assert.equal(sha(await readFile(report.match.baseMap)), report.match.baseMapSha256)
  assert.equal(sha((await packPortCheckMap(report.match.baseMap, report.mapRecipe)).bytes), report.mapSha256)
  requirePreparedPackages(prepared, report.mapSha256, report.packageEvidence.before)
  requirePreparedPackages(prepared, report.mapSha256, report.packageEvidence.after)
  assert.deepEqual([report.published[0], report.published[199], report.published[806]], [4242, 7, 32])
  const { runs: [run], provenance } = checkedTechRuns([file], 1, 'Terr')
  const replay = await readReplay(run.replay)
  assert.equal(sha(await readFile(run.replay)), run.sha256)
  checkedReplayPlayer(replay, run, provenance, 1)
  assert.equal(run.gameplayEnd, report.match.seconds * SCENARIO_CLOCK_RATE)
  let result
  if (['C6AirRaid', 'C6LocalMix', 'C6GuardGap'].includes(scenario)) {
    result = scoreMixedAirRaid(report.published, replay.trackerEvents, run.gameplayEnd,
      scenario === 'C6LocalMix', scenario === 'C6GuardGap')
  } else if (scenario === 'C7AirLanding') {
    result = scoreAirLanding(report.published, replay.trackerEvents, report.samples, run.gameplayEnd)
  } else if (scenario === 'C11AirLoss') {
    result = scoreAirLoss(report.published, replay.trackerEvents, run.gameplayEnd)
  } else {
    const enemyType = scenario === 'C2Battle' ? 'SiegeTank' : 'Banshee'
    const enemyRoster = replay.trackerEvents.filter(event => event.event === 'UnitBorn' &&
      event.controlPlayerId === 2 && event.unitTypeName === enemyType && event.gameloop < run.gameplayEnd)
    assert.equal(enemyRoster.length, 5, 'The replay lacks the staged enemy roster')
    result = scoreAirBattle(report.published, replay.trackerEvents, report.samples, run.gameplayEnd, scenario,
      report.match.rules.airContactBudget)
  }
  return { result: { ...result, replay: run.replay }, prepared, engine: report.engineVersion, replayHash: run.sha256 }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [file, preflight, controlFile, controlPreflight] = process.argv.slice(2)
  assert.ok(file && preflight && Boolean(controlFile) === Boolean(controlPreflight),
    'Usage: node verify-air-battle.mjs RUN.json PREFLIGHT.json [GROUND.json GROUND_PREFLIGHT.json]')
  const air = await verifyBattleRun(file, preflight, controlFile ? 'C1Battle' : undefined)
  let result = air.result
  if (controlFile) {
    const ground = await verifyBattleRun(controlFile, controlPreflight, 'C2Battle')
    verifyBattlePair(air.prepared, ground.prepared)
    assert.deepEqual(air.engine, ground.engine)
    assert.notEqual(air.replayHash, ground.replayHash)
    result = { ...compareResponses(air.result, ground.result), air: air.result, ground: ground.result }
  }
  console.log(JSON.stringify(result, null, 2))
  if (!result.pass) process.exitCode = 1
}
