// Real Nod mechanics fixture, using the existing SC2 API owner.
import { mkdirSync, writeFileSync, renameSync } from 'node:fs'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import './sc2-env.mjs'
import { Sc2Api } from '../../../crossover-tiberium/tools/sc2api/sc2api.mjs'
const [map, output] = process.argv.slice(2)
if (!map || !output || !path.isAbsolute(map) || !path.isAbsolute(output)) throw new Error('Usage: ABSOLUTE_MAP ABSOLUTE_TEMP_OUTPUT')
mkdirSync(output, { recursive: true })
const report = { map, kind: 'autonomous-Nod-live-defense-and-separate-refinery-loss-recovery-debug-no-funding-not-Brutal', expectedTests: 50, port: 5697, started: new Date().toISOString(), samples: [], status: 'running', checks: [] }
const save = async () => {
  const target = path.join(output, 'report.json')
  writeFileSync(target + '.pending', JSON.stringify(report, null, 2))
  for (let attempt = 0; ; attempt++) {
    try { renameSync(target + '.pending', target); return }
    catch (error) {
      if (!['EPERM', 'EBUSY', 'EACCES'].includes(error.code) || attempt >= 7) throw error
      await delay(25)
    }
  }
}
let api
await save()
try {
  api = await Sc2Api.launch({ port: report.port, width: 640, height: 360, tempDir: path.join(output, 'client'), triggerDebug: true })
  report.launch = api.log.find(x => x.launched)
  await save()
  await api.start(map, { race: 'Terran', opponentRace: 'Terran', difficulty: 'VeryEasy', disableFog: false, width: 640, height: 360 })
  let common
  for (let i = 0; i < 250; i++) {
    await api.step(128)
    const observation = await api.observe()
    common = await api.player()
    const units = await api.units(observation)
    const counts = {}
    for (const u of units.filter(u => u.owner === 2)) counts[u.name] = (counts[u.name] ?? 0) + 1
    const attackers = units.filter(u => u.owner === 1 && ['Marauder', 'Banshee'].includes(u.name)).map(u => ({ tag: u.tag, name: u.name, health: u.health, pos: u.pos, orders: u.orders }))
    const defenders = units.filter(u => u.owner === 2 && ['NodMilitant', 'NodMilitantRocket'].includes(u.name)).map(u => ({ tag: u.tag, name: u.name, health: u.health, pos: u.pos, orders: u.orders }))
    report.samples.push({ defenders, attackers, loop: observation.observation?.gameLoop, counts, minerals: common.minerals, vespene: common.vespene })
    await save()
    if (common.minerals >= 1000 && common.vespene >= 1000) break
    if (i >= 1 && units.length === 0 && common.minerals < 1000 && common.vespene < 110) {
      report.earlyStopReason = 'Fixture did not reach unit setup after16 game seconds'; break
    }
  }
  report.counters = common
  const passed = (common?.minerals ?? 0) - 1000
  const failed = (common?.vespene ?? 0) - 1000
  report.checks.push({ name: 'Autonomous economy, live defense and refinery recovery completed', pass: passed === report.expectedTests && failed === 0, details: { passed, failed } })
  const units = await api.units()
  const marker = y => { const u = units.find(u => u.owner === 1 && u.name === 'CommandCenter' && Math.hypot(u.pos.x - 16, u.pos.y - y) < 1); return u ? u.health - 1000 : null }
  const metric = index => { const u = units.find(u => u.owner === 1 && u.name === 'CommandCenter' && Math.hypot(u.pos.x - (16 + Math.floor(index / 12) * 8), u.pos.y - (16 + (index % 12) * 8)) < 1); return u ? Math.round((u.health - 1000) * (index >= 10 && index < 14 ? 128 : 16)) : null }
  const names = ['firstFailure','productionAccepted','blueprintsAccepted','placementsStarted','harvestOrders','serviceFaults','remainingMinerals','computedSpent','pending','taskFailures','failureMask0','failureMask1','failureMask2','failureMask3','targetedOrders','hubMorphs','turretPlacements','freeTurretPlacements','reserveBeforeRaid','collectedAfterLoss','blueprintsAfterOpening','floorAfterDetach','newRefineryConfirmed','refineryAtWaveEnd']
  report.finalUnits = units.map(u => ({ tag: u.tag, owner: u.owner, name: u.name, health: u.health, pos: u.pos, orders: u.orders }))
  report.nativeCounters = Object.fromEntries(names.map((name, i) => [name, metric(i)]))
  report.failedChecks = [...Array(report.expectedTests).keys()].filter(i => (report.nativeCounters[`failureMask${Math.floor(i / 15)}`] & (1 << (i % 15))) !== 0).map(i => i + 1)
  report.status = report.checks.every(x => x.pass) ? 'passed' : 'failed'
} catch (error) { report.status = 'error'; report.error = String(error.stack ?? error) }
finally {
  report.finished = new Date().toISOString()
  try { if (api) { report.apiLog = api.log; await save() } }
  finally { if (api) await api.close() }
  await save()
}
console.log(JSON.stringify({ status: report.status, checks: report.checks, nativeCounters: report.nativeCounters, error: report.error, report: path.join(output, 'report.json') }, null, 2))
if (report.status !== 'passed') process.exitCode = 1
