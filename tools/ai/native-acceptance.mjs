// Uses the project's existing official SC2 API harness; never attaches to another client.
// This fixture tests strategy logic/order budgets, not race balance or Nod economy.
import { mkdirSync, renameSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import './sc2-env.mjs'
import { Sc2Api } from '../../../crossover-tiberium/tools/sc2api/sc2api.mjs'

const [map, output, size = '128', expected = '133'] = process.argv.slice(2)
const armySize = Number(size)
const expectedTests = Number(expected)
if (!Number.isInteger(expectedTests) || expectedTests < 1 || expectedTests > 2000) throw new Error('expected self-test count must match the fixture')
if (!map || !output || !path.isAbsolute(map) || !path.isAbsolute(output)) {
  throw new Error('Usage: node native-acceptance.mjs ABSOLUTE_MAP ABSOLUTE_TEMP_OUTPUT')
}
if (!Number.isInteger(armySize) || armySize < 1 || armySize > 1024) throw new Error('army size must match the fixture, 1..1024')
mkdirSync(output, { recursive: true })
const report = { map, armySize, expectedTests, kind: 'isolated-mechanic-fixture', port: 5697, started: new Date().toISOString(), samples: [], checks: [], status: 'running' }
const save = () => {
  const target = path.join(output, 'report.json')
  writeFileSync(target + '.pending', JSON.stringify(report, null, 2))
  renameSync(target + '.pending', target)
}
const check = (name, pass, details) => report.checks.push({ name, pass: Boolean(pass), details })
save()
let api
try {
  api = await Sc2Api.launch({ port: report.port, width: 640, height: 360, tempDir: path.join(output, 'client'), triggerDebug: true })
  report.launch = api.log.find(x => x.launched)
  save()
  await api.start(map, { race: 'Terran', opponentRace: 'Terran', difficulty: 'VeryEasy', width: 640, height: 360 })
  const firstPositions = new Map()
  const commanded = new Set()
  let maxNewOrders = 0
  let lastUnits = []
  // Native task/event checks yield before the movement phase begins.
  const sampleCount = Math.ceil((12 + armySize / 64) * 16 / 4)
  for (let i = 0; i < sampleCount; i++) {
    await api.step(4)
    const observation = await api.observe()
    const units = (await api.units(observation)).filter(u => u.owner === 2 && u.name === 'Marine')
    let newOrders = 0
    for (const u of units) {
      if (!firstPositions.has(u.tag)) firstPositions.set(u.tag, { ...u.pos })
      if (u.orders?.length && !commanded.has(u.tag)) { commanded.add(u.tag); newOrders++ }
    }
    maxNewOrders = Math.max(maxNewOrders, newOrders)
    lastUnits = units
    report.samples.push({ loop: observation.observation?.gameLoop, units: units.length, commanded: commanded.size, newOrders })
    if (i % 16 === 0) save()
  }
  const common = await api.player()
  report.counters = common
  const passed = (common.minerals ?? 0) - 1000
  const failed = (common.vespene ?? 0) - 1000
  check('Galaxy planner self-tests executed', passed === expectedTests && failed === 0, { passed, failed })
  check('Native fixture created the requested computer army', lastUnits.length === armySize, { expected: armySize, actual: lastUnits.length })
  const markers = (await api.units()).filter(u => u.owner === 1 && u.name === 'CommandCenter')
  const markerValue = y => {
    const marker = markers.find(u => Math.hypot(u.pos.x - 16, u.pos.y - y) < 1)
    return marker ? marker.health - 1000 : null
  }
  const acceptedValue = markerValue(96)
  const accepted = acceptedValue === null ? null : Math.round(acceptedValue * 16)
  const peak = markerValue(104)
  report.nativeCounters = { accepted, peak, slices: markerValue(112), firstFailure: markerValue(88) }
  report.observerOrderTelemetry = { commanded: commanded.size, maxNewOrders }
  check('Native army controller accepted one order per registered unit', accepted === armySize, { accepted, expected: armySize })
  check('Native work slice spent at most 16 orders', peak > 0 && peak <= 16, { peak })
  const moved = lastUnits.filter(u => {
    const first = firstPositions.get(u.tag)
    return first && u.pos.x - first.x > 1.5
  }).length
  check('At least half the army advanced toward the target', moved >= Math.ceil(armySize / 2), { moved })
  report.status = report.checks.every(x => x.pass) ? 'passed' : 'failed'
} catch (error) {
  report.status = 'error'
  report.error = String(error.stack ?? error)
} finally {
  report.finished = new Date().toISOString()
  if (api) {
    report.apiLog = api.log
    save()
    await api.close()
  }
  save()
}
console.log(JSON.stringify({ status: report.status, checks: report.checks, error: report.error, report: path.join(output, 'report.json') }, null, 2))
if (report.status !== 'passed') process.exitCode = 1
