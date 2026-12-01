import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { readEconomyScenario, SCENARIO_CLOCK_RATE as clockRate } from './read-economy-scenario.mjs'
import { replayTechEvents } from './tech-coverage.mjs'

const geometry = { minerals:112, gas:28 }
const stock = {
  "Terran": {
    "unlock": "Barracks",
    "mineralArmy": [
      "Marine"
    ],
    "gasTargets": [
      "Factory",
      "Starport",
      "BarracksTechLab",
      "BarracksReactor",
      "Reaper",
      "Marauder",
      "Stimpack",
      "TerranInfantryWeaponsLevel1"
    ]
  },
  "Zerg": {
    "unlock": "SpawningPool",
    "mineralArmy": [
      "Zergling",
      "Queen"
    ],
    "gasTargets": [
      "Lair",
      "Hive",
      "HydraliskDen",
      "Spire",
      "Roach",
      "Baneling",
      "OverlordTransport",
      "zerglingmovementspeed",
      "ZergMeleeWeaponsLevel1"
    ]
  },
  "Protoss": {
    "unlock": "Gateway",
    "mineralArmy": [
      "Zealot"
    ],
    "gasTargets": [
      "RoboticsFacility",
      "Stargate",
      "TwilightCouncil",
      "Stalker",
      "Adept",
      "Sentry",
      "WarpGateResearch",
      "ProtossGroundWeaponsLevel1"
    ]
  }
}

const labels = ['removedGas','initialMinerals','remainingGas','peakGas','gatheredMinerals','gatheredGas',
  'missingGas','firstBlockedAt','samples']

export function scoreNoGas(values, trace, test, geometry, duration) {
  const finish = duration * clockRate
  const firstLate = finish / 2
  const secondLate = finish * 3 / 4
  // Publication writes the numbers into the resource counters. Use only gameplay before it.
  const stats = trace.playerStats.filter(row => row.loop < finish)
  const initial = stats.find(row => row.loop <= 160 && row.activeWorkers > 0)?.activeWorkers ?? 0
  const peak = stats.reduce((count, row) => Math.max(count, row.activeWorkers ?? 0), 0)
  const completed = test.mineralArmy.flatMap(type => (trace.completions.get(type) ?? [])
    .filter(row => row.kind === 'unit' && row.loop < finish)
    .map(row => ({type, loop:row.loop}))).sort((a,b) => a.loop - b.loop)
  const firstWave = completed.filter(row => row.loop >= firstLate && row.loop < secondLate)
  const secondWave = completed.filter(row => row.loop >= secondLate)
  const saturated = stats.filter(row => row.loop >= secondLate && row.foodCap === 200 && row.foodUsed >= 195)
  const stayedAtCap = saturated.length >= 2 && (stats.at(-1)?.foodUsed ?? 0) >= 195 && completed.length >= 20
  const structure = trace.reached.find(row => row.name === test.unlock && row.loop < finish && row.kind !== 'shape')
  const gasReached = trace.reached.filter(row => row.loop < finish && test.gasTargets.includes(row.name))
  const gasStarted = test.gasTargets.filter(name => (trace.startedAt.get(name)?.loop ?? finish) < finish)
  const checks = {
    removedOnlyGas: values.removedGas === geometry.gas && values.initialMinerals === geometry.minerals && values.remainingGas === 0,
    noGasIncomeOrBank: values.peakGas === 0 && values.gatheredGas === 0 && stats.length > 2 &&
      stats.at(-1).loop >= (duration - 30) * clockRate && stats.every(row => row.vespene === 0),
    publishedGasShortage: values.missingGas > 0 && values.firstBlockedAt > 240 && values.firstBlockedAt <= duration &&
      values.samples >= duration - 2 && values.samples <= duration + 2,
    grewWorkforceAndMined: initial > 0 && peak > initial && values.gatheredMinerals > 0,
    unlockedMineralArmy: Boolean(structure) && completed.some(row => row.loop >= structure.loop),
    keptProducing: firstWave.length > 0 && (secondWave.length > 0 || stayedAtCap),
    paidGasTargetsAbsent: gasReached.length === 0 && gasStarted.length === 0,
  }
  return { pass:Object.values(checks).every(Boolean), checks, values, workers:{initial,peak}, structure:structure??null,
    production:{total:completed.length, firstWave:firstWave.length, secondWave:secondWave.length, stayedAtCap},
    gasReached, gasStarted, lastGameplayStat:stats.at(-1)??null }
}

async function main() {
  const [file] = process.argv.slice(2)
  assert.ok(file && process.argv.length === 3, 'Usage: node verify-no-gas.mjs REPORT.json')
  const { report, run, player, events } = await readEconomyScenario(file, 'F2')
  assert.ok(Object.hasOwn(stock, report.faction), 'Expected a stock faction')
  const fields = labels.map((name, index) => [name, report.published[811 + index]])
  assert.ok(fields.every(([, value]) => Number.isInteger(value)), 'Missing no-gas telemetry')
  const trace = replayTechEvents(events, 1)
  const result = scoreNoGas(Object.fromEntries(fields), trace, stock[report.faction], geometry, report.match.seconds)
  console.log(JSON.stringify({ faction: report.faction, player, replay: run.replay, sha256: run.sha256, ...result }, null, 2))
  if (!result.pass) process.exitCode = 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main()
