import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { verifyPlannedMatch } from './match-observation.mjs'
import { requirePreparedPackages } from './package-fingerprints.mjs'
import { packPortCheckMap } from './port-check-archive.mjs'
import { checkedReplayPlayer, checkedTechRuns, replayTag, replayTechEvents, SCENARIO_CLOCK_RATE } from './tech-coverage.mjs'
import { readReplay } from 'file:///C:/MODDING/modkit-extensions-blizzard/starcraft2/modules/replay/cli/replay-report.mjs'

// Same bit order as ck_C1MobileBit in AirBattle.galaxy.
const mobile = ['Marine', 'VikingFighter', 'Thor', 'ThorAP', 'Liberator', 'Cyclone', 'Ghost', 'Battlecruiser']
const read = async file => JSON.parse(await readFile(file, 'utf8'))
const sha = bytes => createHash('sha256').update(bytes).digest('hex')

export function scoreAirBattle(published, events, samples, gameplayEnd, scenario = 'C1Battle') {
  const groundControl = scenario === 'C2Battle'
  const telemetry = Array.from({ length: 14 }, (_, index) => published[811 + index])
  assert.ok(telemetry.every(value => Number.isSafeInteger(value) && value >= 0), 'Incomplete air-battle telemetry')
  const [spawned, orders, seen, peakAir, minerals, gas, airChoices, groundChoices, enemyHits, mobileHits, defenceHits, aircraftLost, engineering, hitMask] =
    telemetry
  assert.ok(hitMask < 2 ** mobile.length, 'Invalid mobile air-battle hit mask')
  const hitTypes = mobile.filter((_, index) => (hitMask & (1 << index)) !== 0)
  // The visibility timer has one-second resolution. Accept orders sampled after that whole second.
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
      if (order.products?.length !== 1 || product?.kind !== 'unit' || !mobile.includes(product.name) ||
          !(order.progress > 0)) continue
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
  const turretStarts = new Map()
  let defence = null
  for (const event of window) {
    const key = `${event.unitTagIndex}:${event.unitTagRecycle}`
    if (event.event === 'UnitInit' && event.controlPlayerId === 1 &&
        event.unitTypeName === 'MissileTurret' && event.gameloop >= afterContact) turretStarts.set(key, event.gameloop)
    if (event.event === 'UnitDone' && turretStarts.has(key) && event.gameloop > turretStarts.get(key)) {
      defence = { type: 'MissileTurret', startLoop: turretStarts.get(key), completeLoop: event.gameloop }
      break
    }
  }
  const checks = {
    setup: spawned === 5 && orders === 5 && minerals === 1500 && gas === 1000 && airChoices >= 1 && groundChoices >= 1 && engineering === 1,
    contact: seen > 0 && afterContact < gameplayEnd && (groundControl ? peakAir === 0 : peakAir > 0),
    battle: enemyHits > 0,
    mobileResponse: mobileHits > 0 && newMobile.some(row => hitTypes.includes(row.type)),
    staticResponse: defence !== null && defenceHits > 0,
  }
  return { pass: checks.setup && checks.contact && checks.battle && (groundControl || checks.mobileResponse || checks.staticResponse), checks,
    seen, peakAir, budget: { minerals, gas }, readyRecipes: { airChoices, groundChoices }, enemyHits, mobileHits, hitTypes, defenceHits,
    enemiesLost: aircraftLost, newMobile, defence, vikingOrderLoop, turretOrdered: turretStarts.size > 0 }
}

export function compareResponses(air, ground) {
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

export function scoreMixedAirRaid(published, events, gameplayEnd) {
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
  const checks = {
    setup: hall === 1 && frontHall && rearHall && Math.hypot(rearX - frontX, rearY - frontY) >= 26 &&
      airOrders === 5 && groundOrders >= 4 && born('Banshee', 2).length === airOrders && born('SiegeTank', 2).length >= groundOrders,
    contact: seen > 0 && after < gameplayEnd && air > 0 && 2 * air < total && raidHits > 0,
    localResponse: localChoice > 0 && defence !== null && turretHits > 0,
  }
  return { pass: Object.values(checks).every(Boolean), checks, seen, air, total, groundOrders, airOrders, raidHits, turretHits, localChoice,
    rear, front, defence }
}

async function verifyBattleRun(file, preflight, scenario) {
  const [report, prepared] = await Promise.all([read(file), read(preflight)])
  scenario ??= prepared.match?.rules?.scenario
  assert.ok(['C1Battle', 'C2Battle', 'C6AirRaid'].includes(scenario), 'Unsupported staged battle')
  assert.equal(report.status, 'completed')
  assert.equal(report.faction, 'Terran')
  assert.equal(report.engineVersion?.baseBuild, 98310)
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
  if (scenario === 'C6AirRaid') {
    result = scoreMixedAirRaid(report.published, replay.trackerEvents, run.gameplayEnd)
  } else {
    const enemyType = scenario === 'C2Battle' ? 'SiegeTank' : 'Banshee'
    const enemyRoster = replay.trackerEvents.filter(event => event.event === 'UnitBorn' &&
      event.controlPlayerId === 2 && event.unitTypeName === enemyType && event.gameloop < run.gameplayEnd)
    assert.equal(enemyRoster.length, 5, 'The replay lacks the staged enemy roster')
    result = scoreAirBattle(report.published, replay.trackerEvents, report.samples, run.gameplayEnd, scenario)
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
