// Read-only replay review through the existing protocol client; never drives live AI.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { rename } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import { createHash } from 'node:crypto'
import path from 'node:path'
import './sc2-env.mjs'
import { Sc2Api } from '../../../crossover-tiberium/tools/sc2api/sc2api.mjs'
const [matchReportPath, output, portText = '5697'] = process.argv.slice(2)
if (!matchReportPath || !output || !path.isAbsolute(matchReportPath) || !path.isAbsolute(output)) throw new Error('Usage: ABS_MATCH_REPORT ABS_OUTPUT [PORT]')
const port = Number(portText)
if (!/^\d+$/.test(portText) || !Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid port')
const match = JSON.parse(readFileSync(matchReportPath, 'utf8'))
const startupTimeoutMs = match.manifest?.startupTimeoutMs ?? 180_000
if (!Number.isInteger(startupTimeoutMs) || startupTimeoutMs < 1000 || startupTimeoutMs > 600_000) throw new Error('Invalid startupTimeoutMs')
const hash = data => createHash('sha256').update(data).digest('hex')
if (!match.replay || hash(readFileSync(match.replay.file)) !== match.replay.sha256 || hash(readFileSync(match.manifest.map)) !== match.manifest.sha256) throw new Error('Replay/map SHA mismatch')
mkdirSync(output, { recursive: true })
const report = { kind: 'read-only-replay-review', matchReportPath, replay: match.replay, started: new Date().toISOString(), status: 'starting', samples: [], gameplayActions: [] }
const save = async () => {
 const file = path.join(output, 'report.json')
 writeFileSync(file + '.pending', JSON.stringify(report, null, 2))
 for (let attempt = 0; ; attempt++) {
  try { await rename(file + '.pending', file); return }
  catch (error) {
   if (!['EPERM', 'EBUSY'].includes(error.code)) throw error
   if (attempt >= 20) {
    const warnings = report.persistenceWarnings ??= []
    const checkpoint = path.join(output, `report-checkpoint-${warnings.length + 1}.json`)
    warnings.push({ at: new Date().toISOString(), code: error.code, checkpoint })
    writeFileSync(checkpoint, JSON.stringify(report, null, 2))
    return
   }
   await delay(25)
  }
 }
}
let api
await save()
try {
 api = await Sc2Api.launch({ port, width: 640, height: 360, tempDir: path.join(output, 'client'), graphicsApi: 'Direct3D11', triggerDebug: false, startupTimeoutMs })
 report.launch = api.log.find(x => x.launched)
 await save()
 const info = (await api.request({ replayInfo: { replayPath: match.replay.file } })).replayInfo
 report.info = info
 if (info?.error) throw new Error(`Replay info: ${info.error} ${info.errorDetails ?? ''}`)
 const players = (info?.playerInfo ?? []).map(p => p.playerInfo)
 report.mirrorVerified = players.filter(p => p.type === 'Computer').length === 2 && players.filter(p => p.type === 'Computer').every(p => p.raceActual === match.manifest.race)
 const started = (await api.request({ startReplay: { replayPath: match.replay.file, observedPlayerId: 2, disableFog: false, realtime: false, options: { raw: true, score: true } } })).startReplay
 if (started?.error) throw new Error(`Replay start: ${started.error} ${started.errorDetails ?? ''}`)
 const data = (await api.request({ data: { unitTypeId: true, upgradeId: true } })).data
 report.upgradeCatalog = data.upgrades ?? []
 for (const u of data.units ?? []) if (u.name) api.catalog.unitNames.set(u.unitId, u.name)
 report.status = 'reviewing'
 const maximum = Math.min(info.gameDurationLoops ?? match.lastLoop ?? 60480, 60480)
 while (true) {
  const state = await api.observe()
  const o = state.observation
  const units = await api.units(state)
  const own = units.filter(u => u.owner === 2)
  const counts = {}
  for (const u of own) counts[u.name] = (counts[u.name] ?? 0) + 1
  report.samples.push({ loop: o?.gameLoop, playerCommon: o?.playerCommon, score: o?.score, upgrades: o?.rawData?.player?.upgradeIds ?? [], counts, units: own.map(u => ({ name: u.name, tag: u.tag, pos: u.pos, health: u.health, buildProgress: u.buildProgress, orders: u.orders })), playerResult: state.playerResult ?? [] })
  report.lastLoop = o?.gameLoop
  await save()
  if (state.playerResult?.length || report.lastLoop >= maximum) break
  await api.step(Math.min(128, maximum - report.lastLoop))
 }
 report.status = 'reviewed'
} catch (error) { report.status = 'error'; report.error = String(error.stack ?? error) }
finally {
 if (api) { try { await api.close() } catch (error) { report.closeError = String(error) }; report.apiLog = api.log }
 report.finished = new Date().toISOString()
 writeFileSync(path.join(output, 'report-final.json'), JSON.stringify(report, null, 2))
 await save()
}
console.log(JSON.stringify({ status: report.status, mirrorVerified: report.mirrorVerified, lastLoop: report.lastLoop, error: report.error, report: path.join(output, 'report.json') }, null, 2))
if (report.status !== 'reviewed') process.exitCode = 1
