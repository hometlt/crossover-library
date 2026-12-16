// Controlled native AI fixtures, using the existing SC2 API owner.
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { rename } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import './sc2-env.mjs'
import { Sc2Api } from '../../../crossover-tiberium/tools/sc2api/sc2api.mjs'
const [map, output, manifestPath, graphicsApi, portArgument] = process.argv.slice(2)
const port = portArgument === undefined ? 5697 : Number(portArgument)
if ((portArgument !== undefined && !/^\d+$/.test(portArgument)) || !Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Port must be an integer1024..65535')
if (graphicsApi !== undefined && !["Direct3D9", "Direct3D11"].includes(graphicsApi)) throw new Error("Unsupported graphics API")
if (!map || !output || !path.isAbsolute(map) || !path.isAbsolute(output)) throw new Error('Usage: ABSOLUTE_MAP ABSOLUTE_TEMP_OUTPUT [ABSOLUTE_MAP_MANIFEST] [Direct3D9|Direct3D11] [PORT]')
let expectedTests = 139
let opponentRace = 'Terran'
let observer = false
let plannerSnapshot = false
let gasEconomy = false
let expansion = false
let expansionSnapshot = false
let stepLoops = 128
let startupTimeoutMs = 180_000
if (manifestPath) {
  if (!path.isAbsolute(manifestPath)) throw new Error('Manifest must be absolute')
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
  const hash = createHash('sha256').update(readFileSync(map)).digest('hex')
  if (path.resolve(manifest.map) !== path.resolve(map) || manifest.sha256 !== hash || !Number.isInteger(manifest.expectedTests) || manifest.expectedTests < 1 || manifest.expectedTests > 150) throw new Error('Map/manifest mismatch')
  expectedTests = manifest.expectedTests
  opponentRace = manifest.opponentRace ?? 'Terran'
  observer = manifest.observer ?? false
  plannerSnapshot = manifest.plannerSnapshot ?? false
  gasEconomy = manifest.gasEconomy ?? false
  expansion = manifest.expansion ?? false
  expansionSnapshot = manifest.expansionSnapshot ?? false
  if (expansionSnapshot === true) expansionSnapshot = 'priority'
  stepLoops = manifest.stepLoops ?? 128
  startupTimeoutMs = manifest.startupTimeoutMs ?? 180_000
  if (!Number.isInteger(startupTimeoutMs) || startupTimeoutMs < 1000 || startupTimeoutMs > 600_000) throw new Error('Fixture startupTimeoutMs must be an integer1000..600000')
  if (![128, 256, 512].includes(stepLoops)) throw new Error('Fixture stepLoops must be128,256 or512')
  if (![false, 'priority', 'provider', 'planner', 'progress', 'placement'].includes(expansionSnapshot) || (expansionSnapshot && !expansion)) throw new Error('Fixture expansionSnapshot requires expansion and a known diagnostic kind')
  if (typeof expansion !== 'boolean') throw new Error('Fixture expansion must be boolean')
  if (typeof gasEconomy !== 'boolean') throw new Error('Fixture gasEconomy must be boolean')
  if (typeof plannerSnapshot !== 'boolean') throw new Error('Fixture plannerSnapshot must be boolean')
  if (typeof observer !== 'boolean') throw new Error('Fixture observer must be boolean')
  if (!['Terran', 'Protoss', 'Zerg'].includes(opponentRace)) throw new Error('Unsupported fixture opponent race')
}
mkdirSync(output, { recursive: true })
const report = { map, kind: 'controlled-universal-ai-native-fixture-not-Brutal', expectedTests, opponentRace, observer, graphicsApi: graphicsApi ?? null, port, stepLoops, startupTimeoutMs, started: new Date().toISOString(), samples: [], status: 'running', checks: [] }
const save = async () => {
  const target = path.join(output, 'report.json')
  writeFileSync(target + '.pending', JSON.stringify(report, null, 2))
  // Windows readers may temporarily deny atomic replacement of an open report.
  for (let attempt = 0; ; attempt++) {
    try { await rename(target + '.pending', target); return }
    catch (error) {
      if (!['EPERM', 'EBUSY'].includes(error.code) || attempt >= 20) throw error
      await delay(25)
    }
  }
}
let api
await save()
try {
  api = await Sc2Api.launch({ port: report.port, width: 640, height: 360, tempDir: path.join(output, 'client'), triggerDebug: true, graphicsApi, startupTimeoutMs })
  report.launch = api.log.find(x => x.launched)
  await save()
  await api.start(map, { race: 'Terran', opponentRace, difficulty: 'VeryEasy', width: 640, height: 360,
    ...(observer ? { computerPlayers: [{ race: 'Terran' }, { race: opponentRace }], observedPlayerId: 1 } : {}) })
  report.players = api.gameInfo.playerInfo
  report.joinedPlayerId = api.playerId
  report.observedPlayerId = api.observedPlayerId
  report.inGameAt = new Date().toISOString()
  await save()
  let common
  for (let i = 0; i < Math.ceil(46080 / stepLoops); i++) {
    await api.step(stepLoops)
    const observation = await api.observe()
    common = await api.player()
    const units = await api.units(observation)
    const counts = {}
    for (const u of units.filter(u => u.owner === 2)) counts[u.name] = (counts[u.name] ?? 0) + 1
    report.samples.push({ loop: observation.observation?.gameLoop, counts, minerals: common.minerals, vespene: common.vespene })
    await save()
    if (common.minerals >= 1000 && common.vespene >= 1000) break
    if (i >= 1 && units.length === 0 && common.minerals < 1000 && common.vespene < 110) {
      report.earlyStopReason = `Fixture did not reach unit setup after${stepLoops * 2} game loops`; break
    }
  }
  report.counters = common
  const passed = (common?.minerals ?? 0) - 1000
  const failed = (common?.vespene ?? 0) - 1000
  report.checks.push({ name: 'Native Galaxy fixture completed', pass: passed === report.expectedTests && failed === 0, details: { passed, failed } })
  if (observer) report.checks.push({ name: 'Observer watches computer player1 with two computer slots', pass: common?.playerId === 1 && api.observedPlayerId === 1 && report.players?.filter(p => p.type === 'Computer').length === 2 && !report.players?.some(p => p.type === 'Participant'), details: { playerCommonId: common?.playerId, observedPlayerId: api.observedPlayerId, players: report.players } })
  const units = await api.units()
  const marker = units.find(u => u.owner === 1 && u.name === 'CommandCenter' && Math.hypot(u.pos.x - 16, u.pos.y - 16) < 1)
  report.firstFailure = marker ? Math.round(marker.health - 1000) : null
  report.failedTestNumbers = []
  for (let group = 0; group < 10; group++) {
    const marker = units.find(u => u.owner === 1 && u.name === 'CommandCenter' && Math.hypot(u.pos.x - 16, u.pos.y - (24 + group * 8)) < 1)
    const mask = Math.round(((marker?.health ?? 1000) - 1000) * 128)
    for (let bit = 0; bit < 15; bit++) if (mask & (1 << bit)) report.failedTestNumbers.push(group * 15 + bit + 1)
  }
  report.policyProvider = units.find(u => u.owner === 1 && Math.hypot(u.pos.x - 112, u.pos.y - 16) < 3)?.name ?? null
  report.construction = {}
  const metricNames = ['serial','probes','probe','issuedAt','bank','reservedMinerals','searchStage','workers','demandIndexPlusOne','abilityNode','command','builderOrders','builderKind','hatcheryMinerals','hatcherySupply','tasksBeforeDetach','taskLastReason','taskFailures','registeredSCV','registeredProbe','registeredDrone','workerIncome','workerProductionOrders','requirementNode','requirementUse','requirementDependency','catalogNodes','catalogCapped','firstSetRecipeMinerals','firstSetBank','hatcheryRecipeMinerals']
  for (let i = 0; i < metricNames.length; i++) {
    const unit = units.find(u => u.owner === 1 && u.name === 'CommandCenter' && Math.hypot(u.pos.x - (24 + Math.floor(i / 12) * 8), u.pos.y - (16 + (i % 12) * 8)) < 1)
    report.construction[metricNames[i]] = unit ? Math.round((unit.health - 1000) * 16) : null
  }
  report.autonomous = {}
  const coldMetrics = ['armyTarget','registeredArmy','selectionScore','incomeCapped4096','bankCapped4096','serviceFaults','workers','producerCount','unitCount','revision','peakOrders','catalogNodes','catalogCapped','focusSteps','pendingArmyUnits','producerScanRoot','scvAllowed','barracksAllowed','marineAllowed','barracksStructureRole','workerSelected','productionActors','hqBlocked','hqOrders','hqQueueUsed','resourceSites','supplyLimit','armyObserveVisits','armyScanStarts','armyWorkRuns','nativeHqTrainExists','nativeHqTrainEnabled','nativeHqTrainOrderValid','workerDesired','initialRestrictions','initialSCVAllowed','initialBarracksAllowed','initialRequirements','settingsStatus','registeredWorkers','macroPhase','economyRevisionCurrent','armyRevisionCurrent','productionPending','constructionStage','producerGoal','producerCountBeforeLoss','armyBeforeLoss','producerRecovery','producerParallelUsed','knownCombatRegistered','knownWorkerExcluded','unknownDeferred','unknownRecovered','quantityChurnUpdates','demandVersionChangesCapped4096','plannerSearchStage','plannerIssuedAt','plannerJobActive','plannerRecipeCode','plannerArmyScanCode','plannerProducerWanted','plannerPriority','plannerProducerCode','plannerProductMarine','plannerArmyWorkRuns','plannerArmyObserveVisits','plannerArmyScanStarts']
  for (let i = 0; i < coldMetrics.length; i++) {
    if (expansion || gasEconomy || (i >= 56 && !plannerSnapshot) || (plannerSnapshot && i >= 48 && i < 56)) { report.autonomous[coldMetrics[i]] = null; continue }
    const marker = units.find(u => u.owner === 1 && u.name === 'CommandCenter' && Math.hypot(u.pos.x - (i >= 56 ? 112 : 80 + Math.floor(i / 12) * 8), u.pos.y - (i >= 56 ? 16 + (i - 56) * 8 : 16 + (i % 12) * 8)) < 1)
    report.autonomous[coldMetrics[i]] = marker ? Math.round((marker.health - 1000) * 16) : null
  }
  if (gasEconomy) {
    report.gasEconomy = {}
    const names = ['productKnown','refineryRole','nodePhase','nodeRule','buildOnCount','buildOnGasType','gasDemand','gasPriority','constructionBuiltOn','searchStage','workers','gasCollected','nativeIgnoredRole','recipeVisits','recipeRoleSeen','recipePhaseSeen','recipeBuildSeen','recipeReturnsFalse','economyRevisionMatches','settingsStatus','gasProductAnyKnown','gasProductDifferent','gasBuildingRegisteredAsWorker','registeredWorkerTotal','gasBuildingNativeWorkerFlag','gasBuildingInferredWorkerRole']
    for (let i = 0; i < names.length; i++) {
      const marker = units.find(u => u.owner === 1 && u.name === 'CommandCenter' && Math.hypot(u.pos.x - (i < 13 ? 112 : 104), u.pos.y - (16 + (i < 13 ? i : i - 13) * 8)) < 1)
      report.gasEconomy[names[i]] = marker ? Math.round((marker.health - 1000) * 16) : null
    }
  }
  if (expansion) {
    report.fixtureMarkers = units.filter(u => u.owner === 1).map(u => ({ name: u.name, pos: u.pos, health: u.health }))
    report.markerAdjustments = []
    report.expansion = {}
    const diagnosticNames = {
      placement: ['baseWork','endedWithSupplyNeed','endedWithWorkerNeed','endedWithDefend','endedOther','placementCalls','placementNull','placementFar','orderInvalid','baseAccepted','maxProbe','lastReason','maxReservation'],

      progress: ['needExpansionSamples','baseDemandSamples','baseSavingSamples','baseJobSamples','maxBaseReservation','needSupply','needWorkers','needArmy','freeSupply','baseDesired','basePriority','bank','searchStage'],

      priority: ['needWorkers','needSupply','needArmy','mode','needExpansion','canExpand','freeSupply','baseDesired','basePriority','searchStage','jobProductCode','savingJob','supplyDesired'],
      provider: ['usesSupply','needSupply','supplyComplete','supplyQueued','supplyDesired','supplyPriority','supplyPolicyPlusOne','supplyMade','supplyLimit','baseTarget','baseCount','basePolicyPlusOne','supplyIsDepot'],
      planner: ['selectionResets','epochResets','otherResets','economyDefers','armyDefers','searchStage','jobActive','supplyDesired','supplyPriority','bank','currentRecipePhase','currentRecipeRule','scansLeft'],
    }
    const names = expansionSnapshot ? diagnosticNames[expansionSnapshot] : ['mapReady','resourceNodes','clusters','activeBases','baseProductKnown','workerGoal','workerCeiling','needExpansion','hasAnchor','savingJob','partialSeen','mapSteps','snapshots']
    if (expansionSnapshot) report.diagnosticScope = `pre-depletion-${expansionSnapshot}-snapshot; setup/cleanup checks only, not expansion acceptance`
    for (let i = 0; i < names.length; i++) {
      const candidates = units.filter(u => u.owner === 1 && u.name === 'CommandCenter' && Math.hypot(u.pos.x - 112, u.pos.y - (16 + i * 8)) < 3)
      const marker = candidates.length === 1 ? candidates[0] : undefined
      if (marker && Math.hypot(marker.pos.x - 112, marker.pos.y - (16 + i * 8)) >= 1) report.markerAdjustments.push({ metric: names[i], expected: { x: 112, y: 16 + i * 8 }, actual: marker.pos })
      report.expansion[names[i]] = marker ? Math.round((marker.health - 1000) * 16) : null
    }
  }
  report.finalUnits = units.filter(u => u.owner === 2).map(u => ({name:u.name,pos:u.pos,health:u.health,orders:u.orders}))
  report.finalCounts = {}
  for (const u of units.filter(u => u.owner === 2)) report.finalCounts[u.name] = (report.finalCounts[u.name] ?? 0) + 1
  report.status = report.checks.every(x => x.pass) ? 'passed' : 'failed'
} catch (error) { report.status = 'error'; report.error = String(error.stack ?? error) }
finally {
  report.finished = new Date().toISOString()
  if (api) { report.apiLog = api.log; try { await save() } finally { await api.close() } }
  await save()
}
console.log(JSON.stringify({ status: report.status, checks: report.checks, nativeCounters: report.nativeCounters, error: report.error, report: path.join(output, 'report.json') }, null, 2))
if (report.status !== 'passed') process.exitCode = 1
