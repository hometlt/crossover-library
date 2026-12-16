// Watch-only ordinary mirror match. Galaxy owns every AI decision.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { rename } from 'node:fs/promises'
import { setTimeout as delay } from 'node:timers/promises'
import './sc2-env.mjs'
import { Sc2Api } from '../../../crossover-tiberium/tools/sc2api/sc2api.mjs'
const [manifestPath, output, portText = '5697'] = process.argv.slice(2)
if (!manifestPath || !output || !path.isAbsolute(manifestPath) || !path.isAbsolute(output)) throw new Error('Usage: ABS_MANIFEST ABS_OUTPUT [PORT]')
const port = Number(portText)
if (!/^\d+$/.test(portText) || !Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid port')
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
const startupTimeoutMs = manifest.startupTimeoutMs ?? 180_000
if (!Number.isInteger(startupTimeoutMs) || startupTimeoutMs < 1000 || startupTimeoutMs > 600_000) throw new Error('Invalid startupTimeoutMs')
if (manifest.maximumGameLoops !== undefined && (!Number.isInteger(manifest.maximumGameLoops) || manifest.maximumGameLoops < 128 || manifest.maximumGameLoops > 60480)) throw new Error('Invalid diagnostic match horizon')
for (const key of ['requireStockDevelopmentByLoop', 'requireStockMilitaryByLoop']) if (manifest[key] !== undefined && (!Number.isInteger(manifest[key]) || manifest[key] < 128 || manifest[key] > 60480)) throw new Error(`Invalid ${key}`)
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
if (!path.isAbsolute(manifest.map) || sha(readFileSync(manifest.map)) !== manifest.sha256) throw new Error('Map SHA mismatch')
if (!['Terran', 'Protoss', 'Zerg'].includes(manifest.race) || manifest.apiDifficulty !== 'VeryHard' || manifest.nativeDifficulty !== 7 || manifest.customAiPlayer !== 2 || manifest.opponentPlayer !== 1 || manifest.observedPlayerId !== 1 || manifest.disableFog !== false || manifest.requiresReplay !== true) throw new Error('Unsupported ordinary match manifest')
const proof = JSON.parse(readFileSync(manifest.packedByteVerification ?? path.join(path.dirname(manifestPath), 'ladder-v1-packed-byte-verification.json'), 'utf8'))
if (!proof.passed || proof.mapSHA256 !== manifest.sha256 || path.resolve(proof.map) !== path.resolve(manifest.map) || proof.checks.length !== manifest.verifiedMemberCount || proof.checks.some(x => !x.pass)) throw new Error('Packed-byte proof missing')
mkdirSync(output, { recursive: true })
const report = { kind: 'ordinary-historical-ladder-mirror-pilot', manifest, port, started: new Date().toISOString(), status: 'starting', samples: [], externalGameplayActions: [], disableFog: false, maximumGameLoops: manifest.maximumGameLoops ?? 60480, finalAcceptance: false }
const save = async () => {
  const file = path.join(output, 'report.json')
  writeFileSync(file + '.pending', JSON.stringify(report, null, 2))
  for (let attempt = 0; ; attempt++) {
    try { await rename(file + '.pending', file); return }
    catch (error) {
      if (!['EPERM', 'EBUSY'].includes(error.code)) throw error
      if (attempt >= 20) {
        // Monitoring must not abort a valid running game when Windows holds report.json.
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
let state
const countsFor = (units, owner) => { const counts = {}; for (const u of units.filter(u => u.owner === owner)) counts[u.name] = (counts[u.name] ?? 0) + 1; return counts }
const sample = async () => {
  state = await api.observe()
  const o = state.observation
  const units = await api.units(state)
  if (report.samples.length === 0) {
    report.initialObservedUnits = units.filter(u => u.owner === 1).map(u => ({ name: u.name, pos: u.pos, health: u.health }))
    report.startLocations = api.gameInfo.startRaw?.startLocations ?? []
    report.initialMapResourcesObserved = []
  }
  if (!report.initialMapResourcesObserved?.length) {
    const resources = (o?.rawData?.units ?? []).filter(u => (u.mineralContents ?? 0) > 0 || (u.vespeneContents ?? 0) > 0)
    if (resources.length) {
      report.resourceObservationLoop = o?.gameLoop
      report.initialMapResourcesObserved = resources.map(u => ({ tag: String(u.tag), owner: u.owner, alliance: u.alliance, unitType: u.unitType, pos: u.pos, displayType: u.displayType, mineralContents: u.mineralContents ?? 0, vespeneContents: u.vespeneContents ?? 0 }))
    }
  }
  const sample = { at: new Date().toISOString(), loop: o?.gameLoop, playerCommon: o?.playerCommon, score: o?.score, upgrades: o?.rawData?.player?.upgradeIds ?? [], opponentOwnCounts: countsFor(units, 1), customAiVisibleCounts: countsFor(units, 2), ...(manifest.bootstrapProbe === true ? { diagnosticMarkers: units.filter(u => u.owner === 1 && u.name === 'CommandCenter' && u.health >= 1000 && u.health < 1100).map(u => ({ pos: u.pos, health: u.health, encoded: Math.round((u.health - 1000) * 16) })) } : {}), playerResult: state.playerResult ?? [] }
  report.samples.push(sample)
  report.lastLoop = sample.loop
  report.playerResult = sample.playerResult
  await save()
  return sample
}
await save()
try {
  api = await Sc2Api.launch({ port, width: 640, height: 360, tempDir: path.join(output, 'client'), graphicsApi: 'Direct3D11', triggerDebug: false, startupTimeoutMs })
  report.launch = api.log.find(x => x.launched)
  await save()
  await api.start(manifest.map, { race: manifest.race, opponentRace: manifest.race, difficulty: 'VeryHard', computerPlayers: [{ race: manifest.race, difficulty: 'VeryHard' }, { race: manifest.race, difficulty: 'VeryHard' }], observedPlayerId: 1, disableFog: false, randomSeed: 1, width: 640, height: 360, realtime: false })
  report.mapIdentity = { mapName: api.gameInfo.mapName, localMapPath: api.gameInfo.localMapPath, modNames: api.gameInfo.modNames }
  report.mirrorVerification = 'requires-replay-actual-races'
  report.exclusiveControllerVerification = 'not-yet-qualified'
  report.players = api.gameInfo.playerInfo
  report.joinedPlayerId = api.playerId
  report.inGameAt = new Date().toISOString()
  if (report.players.filter(p => p.type === 'Computer').length !== 2 || report.players.some(p => p.type === 'Participant')) throw new Error('Expected two computer slots and one observer')
  report.status = 'playing'
  let current = await sample()
  while (!current.playerResult.length && current.loop < report.maximumGameLoops) {
    await api.step(Math.min(128, report.maximumGameLoops - current.loop))
    current = await sample()
    if (current.loop >= 512 && Object.keys(current.opponentOwnCounts).length === 0) { report.status = 'invalid-no-melee-start'; break }
    if (manifest.requireStockDevelopmentByLoop && current.loop >= manifest.requireStockDevelopmentByLoop && !report.samples.some(x => (x.score?.scoreDetails?.spentMinerals ?? 0) > 0)) { report.status = 'invalid-stock-opponent-no-spending'; break }
    if (manifest.requireStockMilitaryByLoop && current.loop >= manifest.requireStockMilitaryByLoop && !report.samples.some(x => (x.playerCommon?.foodArmy ?? 0) > 0)) { report.status = 'invalid-stock-opponent-no-military'; break }
  }
  if (report.status === 'playing') report.status = current.playerResult.length ? (current.loop < 512 ? 'invalid-early-result' : 'engine-result') : 'time-limit'
  report.customAiResult = current.playerResult.find(x => x.playerId === 2)?.result ?? null
  const workers = x => ['SCV', 'Probe', 'Drone'].reduce((n, key) => n + (x.opponentOwnCounts[key] ?? 0), 0)
  report.stockOpponentDeveloped = report.samples.some(x => workers(x) > workers(report.samples[0]))
} catch (error) { report.status = 'error'; report.error = String(error.stack ?? error) }
finally {
  if (api) {
    try {
      const response = await api.request({ saveReplay: {} })
      const data = response.saveReplay?.data
      if (!(data instanceof Uint8Array) || !data.length) throw new Error('Replay bytes absent')
      const file = path.join(output, 'match.SC2Replay')
      writeFileSync(file, data)
      report.replay = { file, bytes: data.length, sha256: sha(data) }
    } catch (error) { report.replayError = String(error.stack ?? error) }
    try { await api.close() } catch (error) { report.closeError = String(error.stack ?? error) }
    report.apiLog = api.log
  }
  report.finished = new Date().toISOString()
  writeFileSync(path.join(output, 'report-final.json'), JSON.stringify(report, null, 2))
  await save()
}
console.log(JSON.stringify({ status: report.status, result: report.customAiResult, loop: report.lastLoop, replay: report.replay, error: report.error, report: path.join(output, 'report.json') }, null, 2))
if (report.status !== 'engine-result' || !report.replay || !report.stockOpponentDeveloped) process.exitCode = 1
