import assert from 'node:assert/strict'
import { readEconomyScenario, SCENARIO_CLOCK_RATE as clockRate } from './read-economy-scenario.mjs'
import { replayTechEvents } from './tech-coverage.mjs'

const roster = {
  Terran: { structure: 'Barracks', army: ['Marine', 'Reaper', 'Marauder'] },
  Zerg: { structure: 'SpawningPool', army: ['Zergling', 'Queen'] },
  Protoss: { structure: 'Gateway', army: ['Zealot', 'Stalker', 'Adept'] },
}
const [file] = process.argv.slice(2)
assert.ok(file && process.argv.length === 3, 'Usage: node verify-cramped-base.mjs REPORT.json')
const { report, events, gameplayLoops } = await readEconomyScenario(file, 'F3')
assert.ok(Object.hasOwn(roster, report.faction), 'Expected a stock faction')
const v = report.published
const fields = Array.from({ length: 14 }, (_, index) => v[811 + index])
assert.ok(fields.every(Number.isInteger), 'Missing F3 numbers')
const [removed, minerals, gas, witness, denied, reopened, ground, first, last, samples, released, mined, halls, plannedRelease] = fields
const checks = {
  startsPreserved: removed === 120 && minerals === 16 && gas === 4,
  placementRestored: witness === 1 && denied === 1 && reopened === 1 && ground === 1,
  refusalsWhileClosed: first > 0 && last > first && last < released && samples >= 2,
  releaseObserved: plannedRelease === 180 && Math.abs(released - plannedRelease) <= 1,
  minedWhileClosed: mined > 0 && halls === 1,
}

const trace = replayTechEvents(events, 1)
const { structure, army } = roster[report.faction]
const start = trace.startedAt.get(structure)?.loop
const complete = trace.reached.find(row => row.name === structure && row.kind === 'structure')?.loop
const after = (released - 1) * clockRate
const end = gameplayLoops
const units = army.flatMap(type => (trace.completions.get(type) ?? [])
  .filter(unit => unit.kind === 'unit' && unit.loop > complete && unit.loop < end)
  .map(unit => ({ type, loop: unit.loop })))
checks.resumedConstruction = start >= after && start <= (released + 100) * clockRate && complete > start && complete < end
checks.resumedProduction = units.length > 0
const pass = Object.values(checks).every(Boolean)
console.log(JSON.stringify({ pass, faction: report.faction, checks, released, first, last, samples, mined,
  structure, startedAtLoop: start ?? null, completedAtLoop: complete ?? null, units }, null, 2))
if (!pass) process.exitCode = 1
