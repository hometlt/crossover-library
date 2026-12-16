// Runs the engine port check map in StarCraft II through the mod's SC2 API harness and writes
// report.json: what the game showed while the AI's economy ran, and the numbers the map script
// published at the end (see game/PortCheckMap.galaxy), each with its meaning.
// Never attaches to another client: it starts its own on its own port and closes it.
//
//   node run-port-check.mjs <absolute map> <absolute output dir> [Terran|Protoss|Zerg] [port]
import { mkdirSync, renameSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import '../sc2-env.mjs'
import { Sc2Api } from '../../../../crossover-tiberium/tools/sc2api/sc2api.mjs'
import { playGame } from './port-check-lib.mjs'

const [map, output, race = 'Terran', portArgument = '5711'] = process.argv.slice(2)
if (!map || !output || !path.isAbsolute(map) || !path.isAbsolute(output)) throw new Error('usage: run-port-check.mjs ABSOLUTE_MAP ABSOLUTE_OUTPUT [race] [port]')
if (!['Terran', 'Protoss', 'Zerg'].includes(race)) throw new Error('race must be Terran, Protoss or Zerg')

mkdirSync(output, { recursive: true })
const report = { map, race, port: Number(portArgument), started: new Date().toISOString(), status: 'running', samples: [], published: {}, values: [] }
const save = () => { const target = path.join(output, 'report.json'); writeFileSync(`${target}.pending`, JSON.stringify(report, null, 1)); renameSync(`${target}.pending`, target) }
save()
let api
try {
  api = await Sc2Api.launch({ port: report.port, width: 640, height: 360, tempDir: path.join(output, 'client'), triggerDebug: true })
  report.launch = api.log.find(entry => entry.launched)
  save()
  // No rendered frames: this check reads numbers, and rendering is most of what a step costs.
  await api.start(map, { race, opponentRace: 'Terran', difficulty: 'VeryEasy', width: 640, height: 360, render: false, randomSeed: 1 })
  report.playerId = api.playerId
  await playGame(api, report, { save })
} catch (error) {
  report.status = 'error'
  report.error = String(error.stack ?? error)
} finally {
  report.finished = new Date().toISOString()
  if (api) { report.apiLog = api.log.slice(-20); await api.close().catch(() => {}) }
  save()
}
console.log(JSON.stringify({ status: report.status, stage: report.published[199] ?? null, failed: (report.checks ?? []).filter(entry => !entry.pass).map(entry => entry.name), report: path.join(output, 'report.json') }))
