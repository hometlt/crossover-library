// Verify a Medium win or score the Hard or VeryHard match matrix.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { matchOutcome, summarizeMatchMatrix, verifiedMatchReplay, verifyMatchMapRules } from './port-check-lib.mjs'
import { readReplay } from 'file:///C:/MODDING/modkit-extensions-blizzard/starcraft2/modules/replay/cli/replay-report.mjs'
import { consistentPackageIdentity, fingerprintArchivedMapPackages, fingerprintMapLayout, fingerprintMapPackages, readMapScript } from './package-fingerprints.mjs'
import { readCatalogOpening } from './match-opening.mjs'
import { packPortCheckMap } from './port-check-archive.mjs'
import { LOOPS_PER_SECOND } from '../../../../crossover-tiberium/tools/sc2api/sc2api.mjs'

const RACE_IDS = { Terran: 'Terr', Zerg: 'Zerg', Protoss: 'Prot' }
const RACES = Object.keys(RACE_IDS)
const DIFFICULTY_IDS = { Medium: 3, Hard: 5, VeryHard: 7 }
const VISE = 'file:Mods/crossover-library/mods/ViseAI.SC2Mod'
const SHA256 = /^[a-f0-9]{64}$/u
const hasText = value => typeof value === 'string' && value.trim().length > 0
const hashFile = file => createHash('sha256').update(readFileSync(file)).digest('hex')
const readJson = file => JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/u, ''))

const { factions } = readJson(fileURLToPath(new URL('./factions.json', import.meta.url)))

export function matchStagePrerequisites(plans, selected) {
  const difficulties = Object.keys(DIFFICULTY_IDS)
  const priorDifficulties = difficulties.slice(0, difficulties.indexOf(selected.difficulty))
  return priorDifficulties.map(difficulty => {
    const matches = plans.filter(plan => plan.faction === selected.faction && plan.difficulty === difficulty)
    if (matches.length > 1) throw new Error('Ambiguous prior stage for ' + selected.faction + ': ' + difficulty)
    return { difficulty, plan: matches[0] }
  })
}

export function matchStageStatus(difficulty, selectedVersion, previous) {
  if (!previous) return { difficulty, status: 'missing' }
  if (!previous.result.matrixPass) return { difficulty, status: 'failed' }
  if (!selectedVersion) return { difficulty, status: 'current-release-unverified' }
  if (previous.version !== selectedVersion) return { difficulty, status: 'different-release' }
  return { difficulty, status: 'verified' }
}

async function scoreMatchMatrix(manifest, { manifestDirectory, gameRoot, packageCache }) {
  if (!hasText(manifest.faction) || !Object.hasOwn(DIFFICULTY_IDS, manifest.difficulty) || !Array.isArray(manifest.matches)) {
    throw new Error('Expected faction, difficulty (Medium, Hard or VeryHard), and matches in the manifest')
  }
  const pendingGates = manifest.gates === undefined ? [] : manifest.gates
  if (!Array.isArray(pendingGates) || !pendingGates.every(hasText) || new Set(pendingGates).size !== pendingGates.length) {
    throw new Error('Expected unique acceptance prerequisites in gates')
  }
  const faction = Object.hasOwn(factions, manifest.faction) ? factions[manifest.faction] : null
  if (!faction || !Object.hasOwn(RACE_IDS, faction.apiRace)) throw new Error('Unknown faction in the match registry')
  let opening
  if (faction.race) {
    const { file, sha256 } = manifest.openingCatalog ?? {}
    if (!hasText(file) || !SHA256.test(sha256)) throw new Error('Custom factions require a resolved openingCatalog with file and sha256')
    opening = await readCatalogOpening(path.resolve(manifestDirectory, file), faction.race)
    if (opening.sha256 !== sha256) throw new Error('Opening catalog bytes disagree with the manifest')
  }
  const reports = new Set()
  const replays = new Set()
  const rows = []
  const problems = []
  for (const entry of manifest.matches) {
    if (!hasText(entry?.report)) {
      problems.push('Missing report path')
      continue
    }
    const review = entry.review ?? {}
    const file = path.resolve(manifestDirectory, entry.report)
    const identity = process.platform === 'win32' ? file.toLowerCase() : file
    if (reports.has(identity)) {
      problems.push('Duplicate report: ' + entry.report)
      continue
    }
    reports.add(identity)
    const reject = message => problems.push(entry.report + ': ' + message)
    let report
    try {
      report = readJson(file)
      if (!report || typeof report !== 'object' || Array.isArray(report)) throw new Error('Expected a report object')
    } catch (error) {
      reject(error.code === 'ENOENT' ? 'Report not available' : 'Report could not be read: ' + error.message)
      continue
    }
    const match = report.match
    if (report.faction !== manifest.faction || (faction.race && report.modRace !== faction.race) ||
        report.playerId !== 1 || report.observer !== true ||
        match?.controller !== 'installed ViseAI' || match.toEnd !== true || !SHA256.test(report.mapSha256) ||
        !SHA256.test(match.baseMapSha256) || !Number.isInteger(match.seed)) {
      reject('Expected an installed ViseAI observer match with a known faction, map and seed')
      continue
    }
    if (entry.seed !== undefined && (!Number.isInteger(entry.seed) || match.seed !== entry.seed)) {
      reject('Match seed disagrees with the planned round')
      continue
    }
    try {
      let plannedMapHash = entry.mapSha256
      if (plannedMapHash === undefined && entry.map !== undefined) {
        if (!hasText(entry.map)) throw new Error('Invalid planned map path')
        plannedMapHash = hashFile(path.resolve(manifestDirectory, entry.map))
      }
      if (plannedMapHash !== undefined && (!SHA256.test(plannedMapHash) || match.baseMapSha256 !== plannedMapHash)) {
        throw new Error('Base map hash disagrees with the planned round')
      }
    } catch (error) {
      reject('Cannot verify planned map: ' + error.message)
      continue
    }
    const packageIdentity = consistentPackageIdentity(report.packageEvidence, VISE)
    const { gameVersion, dataVersion, dataBuild, baseBuild } = report.engineVersion ?? {}
    if (!packageIdentity || !hasText(gameVersion) || !hasText(dataVersion) ||
        !Number.isInteger(dataBuild) || dataBuild <= 0 || !Number.isInteger(baseBuild) || baseBuild <= 0) {
      reject('Missing SC2 build or incomplete/changed package evidence')
      continue
    }
    if (!RACES.includes(review.opponentRace) || report.opponent?.race !== review.opponentRace ||
        report.opponent?.difficulty !== manifest.difficulty || review.difficulty !== manifest.difficulty ||
        review.controller !== 'native' || match.rules?.opponentMode !== 1 ||
        match.rules.dummy !== false || match.rules.grant !== '0:0:0' ||
        !hasText(review.opponentDevelopment)) {
      reject('Missing evidence of a developed native opponent on the requested race and difficulty')
      continue
    }
    if ((match.rules.disabledTactics?.length ?? 0) !== 0) {
      reject('Tactic controls do not qualify for the acceptance matrix')
      continue
    }
    if ((match.rules.scenario ?? '') !== '') {
      reject('Diagnostic map scenarios do not qualify for the acceptance matrix')
      continue
    }
    if (opening?.aliases.length && !hasText(review.factionVariant)) {
      reject('Record how the assigned faction variant was verified. Same opening as: ' + opening.aliases.join(', '))
      continue
    }
    const initializedOpponent = Array.isArray(match.initializedPlayers)
      ? match.initializedPlayers.find(player => player?.playerId === 2)
      : undefined
    if (initializedOpponent && ((initializedOpponent.type !== undefined && initializedOpponent.type !== 'Computer') ||
        (initializedOpponent.difficulty !== undefined && initializedOpponent.difficulty !== manifest.difficulty) ||
        (initializedOpponent.raceActual !== undefined && initializedOpponent.raceActual !== review.opponentRace))) {
      reject('Post-initialization game info disagrees with the requested opponent')
      continue
    }
    const outcome = matchOutcome(report.result, 1, report.ended)
    const opponentOutcome = matchOutcome(report.result, 2, report.ended)
    const pairedResult = { victory: 'defeat', defeat: 'victory', tie: 'tie', timeout: 'timeout' }
    const expectedStatus = report.ended ? 'game over' : 'still going at the longest it may run'
    if (!Object.hasOwn(pairedResult, outcome) || outcome !== report.outcome || pairedResult[outcome] !== opponentOutcome ||
        report.status !== expectedStatus || !Number.isInteger(report.elapsedLoops) || report.elapsedLoops <= 0 ||
        Math.abs(report.gameClockSeconds - report.elapsedLoops / LOOPS_PER_SECOND) > 0.01 || !Number.isFinite(report.gameClockSeconds)) {
      reject('Missing or inconsistent terminal result or game clock')
      continue
    }
    const replay = report.replay
    if (!hasText(replay?.file) || !SHA256.test(replay.sha256) || replay.loop !== report.elapsedLoops ||
        replay.final !== report.ended) {
      reject('Missing replay saved at the reported final observation')
      continue
    }
    const replayFile = path.resolve(path.dirname(file), replay.file)
    let replayHash
    try {
      replayHash = hashFile(replayFile)
    } catch {
      reject('Replay file could not be read: ' + replay.file)
      continue
    }
    if (replayHash !== replay.sha256 || replays.has(replayHash)) {
      reject('Replay hash mismatches its report or duplicates another match')
      continue
    }
    let replayEvidence
    try {
      replayEvidence = verifiedMatchReplay(await readReplay(replayFile), {
        outcome, dataBuild, baseBuild, loop: report.elapsedLoops,
        opponentRace: review.opponentRace, ownRace: RACES.includes(manifest.faction) ? manifest.faction : undefined,
        ownStartingMarkers: opening?.markers,
        ownVariantCounts: opening?.variantCounts,
      })
      if (hashFile(replayFile) !== replayHash) {
        reject('Replay changed during decoding')
        continue
      }
    } catch (error) {
      reject('Replay could not be decoded: ' + error.message)
      continue
    }
    if (replayEvidence.error) {
      reject(replayEvidence.error + (replayEvidence.ownStartingUnits ? ': ' + replayEvidence.ownStartingUnits.join(', ') : ''))
      continue
    }
    let layoutSha256
    try {
      if (!hasText(report.map)) throw new Error('Missing generated map path')
      if (!hasText(match.baseMap)) throw new Error('Missing base map path')
      const mapFile = path.resolve(path.dirname(file), report.map)
      const baseMapFile = path.resolve(path.dirname(file), match.baseMap)
      if (hashFile(baseMapFile) !== match.baseMapSha256) throw new Error('Base map bytes disagree with the run')
      let map = mapFile
      if (report.mapRecipe !== undefined) {
        const { script, dependencies } = report.mapRecipe
        if (!hasText(script) || !Array.isArray(dependencies) || !dependencies.every(hasText)) throw new Error('Invalid working map recipe')
        const packed = await packPortCheckMap(baseMapFile, { script, dependencies })
        map = packed.bytes
      }
      const actualHash = typeof map === 'string' ? hashFile(map) : createHash('sha256').update(map).digest('hex')
      if (actualHash !== report.mapSha256) throw new Error('Generated map bytes disagree with the run')
      layoutSha256 = await fingerprintMapLayout(map)
      if (await fingerprintMapLayout(baseMapFile) !== layoutSha256) {
        throw new Error('Generated map layout differs from its base map')
      }
      verifyMatchMapRules(await readMapScript(map), {
        race: faction.race ?? '',
        lobbyRace: RACE_IDS[faction.apiRace],
        opponentRace: RACE_IDS[review.opponentRace],
        difficulty: DIFFICULTY_IDS[manifest.difficulty],
      })
      const { archiveRoot, before } = report.packageEvidence
      if (entry.packageGraphSha256 !== undefined && (!SHA256.test(entry.packageGraphSha256) ||
          createHash('sha256').update(JSON.stringify(before)).digest('hex') !== entry.packageGraphSha256)) {
        throw new Error('Package graph differs from the planned round')
      }
      if (archiveRoot !== undefined && !hasText(archiveRoot)) throw new Error('Invalid package archive location')
      const actual = archiveRoot === undefined
        ? await fingerprintMapPackages(gameRoot, map, packageCache)
        : await fingerprintArchivedMapPackages(gameRoot, map, path.resolve(path.dirname(file), archiveRoot), before, packageCache)
      if (actual.errors.length > 0) throw new Error(actual.errors.join(' / '))
      if (JSON.stringify(actual) !== JSON.stringify(before)) {
        throw new Error('Verified package chain differs from the run')
      }
      if (typeof map === 'string' && hashFile(mapFile) !== report.mapSha256) throw new Error('Generated map changed during verification')
      if (hashFile(baseMapFile) !== match.baseMapSha256) throw new Error('Base map changed during verification')
    } catch (error) {
      reject('Cannot verify map and package evidence: ' + error.message)
      continue
    }
    replays.add(replayHash)
    rows.push({
      report: file, replay: replayFile, replaySha256: replayHash, replayEvidence, opponentRace: review.opponentRace, seed: match.seed, map: match.baseMap,
      baseMapSha256: match.baseMapSha256, layoutSha256, versions: JSON.stringify([gameVersion, dataVersion, dataBuild, baseBuild, packageIdentity]), outcome,
      gameClockSeconds: report.gameClockSeconds,
      longWin: outcome === 'victory' && replayEvidence.lateGame?.confirmed === true && hasText(review.lateGame),
    })
  }
  const summary = summarizeMatchMatrix(rows, manifest.difficulty, problems, pendingGates)
  const version = rows[0]?.versions
  return {
    result: {
      faction: manifest.faction, difficulty: manifest.difficulty, ...summary,
      ...(opening ? { openingCatalog: opening } : {}),
      matches: rows.map(({ versions, ...row }) => row),
    },
    version: rows.every(row => row.versions === version) ? version : undefined,
  }
}

async function main() {
  const [input, planId] = process.argv.slice(2)
  if (!input || process.argv.length > 4) throw new Error('Usage: node score-match-matrix.mjs <matrix.json> or <queue.json> <plan id>')
  const manifestPath = path.resolve(input)
  const manifestDirectory = path.dirname(manifestPath)
  const inputManifest = readJson(manifestPath)
  const manifest = planId === undefined ? inputManifest : inputManifest.plans?.find(plan => plan.id === planId)
  if (!manifest) throw new Error('Unknown plan: ' + planId)
  const runtimeOverride = process.env.MODKITX_SC2_ROOT
  const queuedRuntime = inputManifest.runtime
  if (!runtimeOverride && queuedRuntime !== undefined && (!hasText(queuedRuntime) || !path.isAbsolute(queuedRuntime))) {
    throw new Error('The queued SC2 runtime needs an absolute path')
  }
  const gameRoot = path.resolve(runtimeOverride || queuedRuntime || fileURLToPath(new URL('../../../../../', import.meta.url)))
  const packageCache = new Map()
  const scoreContext = { manifestDirectory, gameRoot, packageCache }
  const prerequisites = planId === undefined ? [] : matchStagePrerequisites(inputManifest.plans, manifest)
  const { result, version } = await scoreMatchMatrix(manifest, scoreContext)
  if (planId !== undefined) {
    result.priorStages = []
    for (const { difficulty, plan } of prerequisites) {
      const previous = plan ? await scoreMatchMatrix(plan, scoreContext) : null
      const stage = matchStageStatus(difficulty, version, previous)
      result.priorStages.push({ ...stage, ...(plan ? { planId: plan.id } : {}) })
      if (stage.status !== 'verified') {
        result.matrixPass = false
        result.problems.push('Prior ' + difficulty + ' stage: ' + stage.status)
      }
    }
  }
  console.log(JSON.stringify(result, null, 2))
  process.exitCode = result.matrixPass ? 0 : 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main()
