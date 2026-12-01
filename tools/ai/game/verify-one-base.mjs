import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import { readEconomyScenario } from './read-economy-scenario.mjs'
import { replayTechEvents } from './tech-coverage.mjs'

const stock = {
  "Terran": {
    "halls": [
      "CommandCenter",
      "CommandCenterFlying",
      "OrbitalCommand",
      "OrbitalCommandFlying",
      "PlanetaryFortress"
    ],
    "technology": [
      "Factory",
      "Starport",
      "EngineeringBay",
      "Armory"
    ],
    "army": [
      "Marine",
      "Marauder",
      "Hellion",
      "SiegeTank",
      "VikingFighter",
      "Banshee"
    ]
  },
  "Zerg": {
    "halls": [
      "Hatchery",
      "Lair",
      "Hive"
    ],
    "technology": [
      "RoachWarren",
      "Lair",
      "HydraliskDen",
      "Spire",
      "EvolutionChamber"
    ],
    "army": [
      "Zergling",
      "Roach",
      "Hydralisk",
      "Mutalisk",
      "Corruptor"
    ]
  },
  "Protoss": {
    "halls": [
      "Nexus"
    ],
    "technology": [
      "CyberneticsCore",
      "RoboticsFacility",
      "Stargate",
      "TwilightCouncil",
      "Forge"
    ],
    "army": [
      "Zealot",
      "Stalker",
      "Adept",
      "Immortal",
      "Phoenix",
      "VoidRay"
    ]
  }
}
const labels = ['mainMinerals', 'mainGas', 'pocketMinerals', 'pocketGas', 'resourcesRemoved', 'legalHallSpots', 'rocks', 'gatheredMinerals', 'gatheredGas']

export function scoreOneBase(values,trace,roster){
  const {mainMinerals,mainGas,pocketMinerals,pocketGas,resourcesRemoved,legalHallSpots,rocks,gatheredMinerals,gatheredGas}=values
  const hallEvents=trace.supply.providers.filter(row=>row.event==='started'||row.event==='completed')
  const halls=new Set(hallEvents.map(row=>row.unit))
  const openingHalls=new Set(hallEvents.filter(row=>row.loop<=112).map(row=>row.unit))
  const initial=trace.playerStats.find(row=>row.loop<=160 && row.activeWorkers>0)?.activeWorkers??0
  const peak=trace.playerStats.reduce((count,row)=>Math.max(count,row.activeWorkers??0),0)
  const technology=trace.reached.filter(row=>roster.technology.includes(row.name)).map(({name,loop,kind})=>({name,loop,kind}))
  const units=roster.army.flatMap(type=>(trace.completions.get(type)??[]).filter(row=>row.loop>=300*16)
    .map(row=>({type,loop:row.loop}))).sort((a,b)=>a.loop-b.loop)
  const checks={
    lockedExpansion:mainMinerals>0&&mainGas>0&&pocketMinerals>0&&pocketGas>0&&resourcesRemoved>0&&
      legalHallSpots===0&&rocks>0,
    onlyOneHall:openingHalls.size===1&&halls.size===1,
    grewWorkforce:initial>0&&peak>initial,
    mining:gatheredMinerals>0&&gatheredGas>0,
    reachedTechnology:technology.length>0,
    continuedArmy:units.length>0,
  }
  return {pass:Object.values(checks).every(Boolean),checks,values,halls:[...halls],
    workers:{initial,peak},technology,afterFiveMinutes:{count:units.length,first:units[0]??null}}
}

async function main() {
  const [file] = process.argv.slice(2)
  assert.ok(file && process.argv.length === 3, 'Usage: node verify-one-base.mjs REPORT.json')
  const { report, player, run, events } = await readEconomyScenario(file, 'F1')
  assert.ok(Object.hasOwn(stock, report.faction), 'Expected a stock faction')
  const roster = stock[report.faction]
  const fields = labels.map((name, index) => [name, report.published[811 + index]])
  assert.ok(fields.every(([, value]) => Number.isInteger(value)), 'Missing one-base telemetry')
  assert.deepEqual(fields.slice(0, 5).map(([, value]) => value), [8, 2, 8, 2, 110], 'Unexpected Newkirk resource layout')
  const trace = replayTechEvents(events, 1, new Set(roster.halls))
  const result = scoreOneBase(Object.fromEntries(fields), trace, roster)
  console.log(JSON.stringify({ faction: report.faction, player, replay: run.replay, sha256: run.sha256, ...result }, null, 2))
  if (!result.pass) process.exitCode = 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main()
