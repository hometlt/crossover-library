// Real Nod mechanics fixture, using the existing SC2 API owner.
import { mkdirSync, writeFileSync, renameSync } from 'node:fs'
import path from 'node:path'
import './sc2-env.mjs'
import { Sc2Api } from '../../../crossover-tiberium/tools/sc2api/sc2api.mjs'
const [map, output] = process.argv.slice(2)
if (!map || !output || !path.isAbsolute(map) || !path.isAbsolute(output)) throw new Error('Usage: ABSOLUTE_MAP ABSOLUTE_TEMP_OUTPUT')
mkdirSync(output, { recursive: true })
const report = { map, kind: 'worker-threat-retreat-and-return-to-harvest-not-Brutal-acceptance', expectedTests: 63, port: 5697, started: new Date().toISOString(), samples: [], status: 'running', checks: [] }
const save = () => { const target = path.join(output, 'report.json'); writeFileSync(target + '.pending', JSON.stringify(report, null, 2)); renameSync(target + '.pending', target) }
let api
save()
try {
  api = await Sc2Api.launch({ port: report.port, width: 640, height: 360, tempDir: path.join(output, 'client'), triggerDebug: true })
  report.launch = api.log.find(x => x.launched)
  save()
  await api.start(map, { race: 'Terran', opponentRace: 'Terran', difficulty: 'VeryEasy', width: 640, height: 360 })
  let common
  for (let i = 0; i < 150; i++) {
    await api.step(128)
    const observation = await api.observe()
    common = await api.player()
    const units = await api.units(observation)
    const counts = {}
    for (const u of units.filter(u => u.owner === 2)) counts[u.name] = (counts[u.name] ?? 0) + 1
    report.samples.push({ loop: observation.observation?.gameLoop, counts, minerals: common.minerals, vespene: common.vespene })
    save()
    if (common.minerals >= 1000 && common.vespene >= 1000) break
    if (i >= 1 && units.length === 0 && common.minerals < 1000 && common.vespene < 110) {
      report.earlyStopReason = 'Fixture did not reach unit setup after16 game seconds'; break
    }
  }
  report.counters = common
  const passed = (common?.minerals ?? 0) - 1000
  const failed = (common?.vespene ?? 0) - 1000
  report.checks.push({ name: 'Real Nod construction tests completed', pass: passed === report.expectedTests && failed === 0, details: { passed, failed } })
  const units = await api.units()
  const marker = y => { const u = units.find(u => u.owner === 1 && u.name === 'CommandCenter' && Math.hypot(u.pos.x - 16, u.pos.y - y) < 1); return u ? u.health - 1000 : null }
  report.nativeCounters = { firstFailure: marker(88), acceptedBlueprints: marker(96), placementsStarted: marker(104), remainingMinerals: marker(112) === null ? null : marker(112) * 16, legacyTriggersStopped: marker(80), usedOriginalMechanics: marker(72) }
  report.failedTestNumbers = []
  for (let group = 0; group < 4; group++) {
    const mask = Math.round((marker(40 + group * 8) ?? 0) * 128)
    for (let bit = 0; bit < 15; bit++) if (mask & (1 << bit)) report.failedTestNumbers.push(group * 15 + bit + 1)
  }
  const catalogMarker = y => units.find(u => u.owner === 1 && u.name === 'CommandCenter' && Math.hypot(u.pos.x - 24, u.pos.y - y) < 1)?.health
  report.catalog = { nodes: ((catalogMarker(112) ?? 1000) - 1000) * 16, capped: catalogMarker(104) === 1001 }
  report.status = report.checks.every(x => x.pass) ? 'passed' : 'failed'
} catch (error) { report.status = 'error'; report.error = String(error.stack ?? error) }
finally {
  report.finished = new Date().toISOString()
  if (api) { report.apiLog = api.log; save(); await api.close() }
  save()
}
console.log(JSON.stringify({ status: report.status, checks: report.checks, nativeCounters: report.nativeCounters, error: report.error, report: path.join(output, 'report.json') }, null, 2))
if (report.status !== 'passed') process.exitCode = 1
