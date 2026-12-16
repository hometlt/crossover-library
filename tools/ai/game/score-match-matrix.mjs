// Verify a Medium win or score the Hard or VeryHard match matrix.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { matchOutcome, summarizeMatchMatrix, verifiedMatchReplay, verifyMatchMapRules } from './port-check-lib.mjs'
const { readReplay } = await import(modkit('modkit-extensions-blizzard/starcraft2/modules/replay/cli/replay-report.mjs'))
import { consistentPackageIdentity, fingerprintArchivedMapPackages, fingerprintMapLayout, fingerprintMapPackages, readMapFixtureCatalog, readMapScript } from './package-fingerprints.mjs'
import { readCatalogOpening } from './match-opening.mjs'
import { resolveExpectedBaseBuild, verifySc2BaseBuild } from './match-observation.mjs'
import { packPortCheckMap } from './port-check-archive.mjs'
import { LOOPS_PER_SECOND } from '../../../../crossover-tiberium/tools/sc2api/sc2api.mjs'
import { modkit } from '../workspace.mjs'
import { verifyViseExecutionMap, VISE_EXECUTION_FLAG } from './vise-execution.mjs'
import { loadStockOpponentAudit, stockOpponentCheck, STOCK_OPPONENT_GATE } from './stock-opponent-evidence.mjs'

const RACE_IDS = { Terran: 'Terr', Zerg: 'Zerg', Protoss: 'Prot' }
const RACES = Object.keys(RACE_IDS)
const DIFFICULTY_IDS = { Medium: 3, Hard: 5, VeryHard: 7 }
const VISE = 'file:Mods/crossover-library/mods/ViseAI.SC2Mod'
const SHA256 = /^[a-f0-9]{64}$/u
const hasText = value => typeof value === 'string' && value.trim().length > 0
const hashFile = file => createHash('sha256').update(readFileSync(file)).digest('hex')
const readJson = file => JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/u, ''))
const pathIdentity = file => process.platform === 'win32' ? file.toLowerCase() : file

const { factions } = readJson(fileURLToPath(new URL('./factions.json', import.meta.url)))
const phaseOne = readJson(fileURLToPath(new URL('./phase-one.json', import.meta.url)))

function checkAmphion(plan, expected) {
  if (!SHA256.test(expected) || plan.amphionSha256 !== expected || plan.requireLongWinByOpponent !== false || !Array.isArray(plan.matches) ||
      plan.matches.some(round => round.mapSha256 !== expected ||
        path.basename(round.map ?? '').toLowerCase() !== 'amphion.sc2map')) {
    throw new Error('Expected one pinned Amphion map with the two-opponent long-win rule')
  }
}

export function verifyCampaignQueue(queue, directory, registry = factions) {
  if (!Array.isArray(queue.plans) || !Number.isSafeInteger(queue.expectedBaseBuild) || queue.expectedBaseBuild <= 0) {
    throw new Error('The campaign needs a queue with a pinned SC2 base build')
  }
  const amphion = queue.plans.some(plan => plan?.amphionSha256 !== undefined)
  const active = Object.keys(registry).filter(faction => !registry[faction].acceptanceDeferred &&
    (!amphion || phaseOne.includes(registry[faction].race)))
  if (amphion && (active.length !== phaseOne.length || new Set(active.map(f => registry[f].race)).size !== phaseOne.length)) {
    throw new Error('The Amphion campaign needs every active phase-one race exactly once')
  }
  const deferred = Object.keys(registry).filter(faction => !active.includes(faction))
  if (!active.length) throw new Error('The campaign needs an active faction roster')

  const plansByFaction = new Map(active.map(faction => [faction, new Map()]))
  const ids = new Set()
  for (const plan of queue.plans) {
    if (amphion) checkAmphion(plan, queue.plans[0].amphionSha256)
    const stages = plansByFaction.get(plan?.faction)
    if (!stages || !Object.hasOwn(DIFFICULTY_IDS, plan.difficulty)) throw new Error('Unexpected campaign faction or difficulty: ' + plan?.id)
    if (!hasText(plan.id) || ids.has(plan.id) || stages.has(plan.difficulty)) throw new Error('Duplicate or invalid campaign plan: ' + plan.id)
    ids.add(plan.id)
    stages.set(plan.difficulty, plan)
  }
  const reports = new Set()
  const releases = new Map()
  const required = []
  for (const [faction, stages] of plansByFaction) {
    const medium = stages.get('Medium')
    const hard = stages.get('Hard')
    if (medium?.matches?.length !== 1 || hard?.matches?.length !== 6 || hard.requireLongWinByOpponent !== !amphion) {
      throw new Error(faction + ' requires one Medium round and six Hard rounds' +
        (amphion ? ' on Amphion' : ' with a long win against every opponent'))
    }
    if ([medium, hard].some(plan => plan.matches.some(round =>
      round?.review?.controller !== 'native' || round.review.difficulty !== plan.difficulty))) {
      throw new Error(faction + ' has a round without the planned native difficulty')
    }
    const rounds = [...medium.matches, ...hard.matches]
    for (const round of rounds) {
      if (!RACES.includes(round?.review?.opponentRace) || !hasText(round.report) ||
          !Number.isSafeInteger(round.seed) || !SHA256.test(round.mapSha256) || !SHA256.test(round.packageGraphSha256)) {
        throw new Error(faction + ' has a round without a pinned opponent, report, seed, map or package graph')
      }
      if (queue.requireViseExecution === true && (!Array.isArray(round.command) || !round.command.includes(VISE_EXECUTION_FLAG))) {
        throw new Error(faction + ' has a round without a ViseAI execution probe')
      }
      const file = pathIdentity(path.resolve(directory, round.report))
      if (reports.has(file)) throw new Error('Campaign reuses a report path: ' + round.report)
      reports.add(file)
      const key = round.packageGraphSha256
      if (releases.has(key)) continue
      const graph = queue.packageGraphs?.[key]
      const vise = Array.isArray(graph?.packages) ? graph.packages.filter(item => item?.reference === VISE) : []
      if (vise.length !== 1 || !SHA256.test(vise[0].sha256) || !Array.isArray(graph.errors) || graph.errors.length !== 0 ||
          !Array.isArray(graph.roots) || !graph.roots.includes(VISE) ||
          createHash('sha256').update(JSON.stringify(graph)).digest('hex') !== key) {
        throw new Error('Invalid pinned package graph: ' + key)
      }
      releases.set(key, vise[0].sha256)
    }
    if (new Set(rounds.map(round => round.packageGraphSha256)).size !== 1) {
      throw new Error(faction + ' mixes package graphs across the campaign')
    }
    const maps = new Set(hard.matches.map(round => round.mapSha256))
    if (maps.size !== (amphion ? 1 : 2) || RACES.some(race => {
      const games = hard.matches.filter(round => round.review.opponentRace === race)
      return games.length !== 2 || games[0].seed === games[1].seed || (!amphion && games[0].mapSha256 === games[1].mapSha256)
    })) throw new Error(faction + (amphion ? ' Hard needs two distinct seeds on Amphion against each stock race' :
      ' Hard needs two distinct maps and seeds against each stock race'))
    required.push(medium, hard)
  }
  const hashes = new Set(releases.values())
  if (hashes.size !== 1) throw new Error('Campaign mixes different ViseAI packages across factions')
  return { active, deferred, plans: required, viseSha256: [...hashes][0] }
}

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
  const { result } = previous
  if (!result.matrixPass) {
    const status = result.matchCriteriaPass ? 'pending-gates' :
      result.matches.length < result.plannedMatches ? 'incomplete' : 'failed'
    return { difficulty, status }
  }
  if (!selectedVersion) return { difficulty, status: 'current-release-unverified' }
  if (previous.version !== selectedVersion) return { difficulty, status: 'different-release' }
  return { difficulty, status: 'verified' }
}

async function scoreMatchMatrix(manifest, context) {
  const { manifestDirectory, gameRoot, packageCache, expectedQueueBuild, requireViseExecution, stockOpponentAudit } = context
  const expectedBaseBuild = resolveExpectedBaseBuild(expectedQueueBuild, manifest.expectedBaseBuild)
  if (!hasText(manifest.faction) || !Object.hasOwn(DIFFICULTY_IDS, manifest.difficulty) || !Array.isArray(manifest.matches)) {
    throw new Error('Expected faction, difficulty (Medium, Hard or VeryHard), and matches in the manifest')
  }
  const requireLongWinByOpponent = manifest.requireLongWinByOpponent ?? false
  if (manifest.amphionSha256 !== undefined) checkAmphion(manifest, manifest.amphionSha256)
  if (typeof requireLongWinByOpponent !== 'boolean') throw new Error('Expected boolean requireLongWinByOpponent')
  if (manifest.requireViseExecution !== undefined && typeof manifest.requireViseExecution !== 'boolean') {
    throw new Error('Expected boolean requireViseExecution')
  }
  const requireExecution = requireViseExecution || manifest.requireViseExecution === true
  const declaredGates = manifest.gates === undefined ? [] : manifest.gates
  if (!Array.isArray(declaredGates) || !declaredGates.every(hasText) || new Set(declaredGates).size !== declaredGates.length) {
    throw new Error('Expected unique acceptance prerequisites in gates')
  }
  const pendingGates = [...declaredGates]
  const stockOpponent = stockOpponentAudit && new Map(manifest.matches.map(round => [
    round.packageGraphSha256, stockOpponentCheck(stockOpponentAudit, round.packageGraphSha256),
  ]))
  if (stockOpponent && [...stockOpponent.values()].some(check => check.status !== 'verified') &&
      !pendingGates.includes(STOCK_OPPONENT_GATE)) pendingGates.push(STOCK_OPPONENT_GATE)
  const faction = Object.hasOwn(factions, manifest.faction) ? factions[manifest.faction] : null
  if (!faction || !Object.hasOwn(RACE_IDS, faction.apiRace)) throw new Error('Unknown faction in the match registry')
  let opening
  if (faction.race) {
    const { file, sha256, packageGraphSha256 } = manifest.openingCatalog ?? {}
    if (!hasText(file) || !SHA256.test(sha256)) throw new Error('Custom factions require a resolved openingCatalog with file and sha256')
    if (packageGraphSha256 !== undefined && (!SHA256.test(packageGraphSha256) ||
        !manifest.matches.every(round => round.packageGraphSha256 === packageGraphSha256))) {
      throw new Error('Opening catalog graph differs from the planned matches')
    }
    opening = await readCatalogOpening(path.resolve(manifestDirectory, file), faction.race, packageGraphSha256)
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
    const identity = pathIdentity(file)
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
    const stockCheck = stockOpponent?.get(entry.packageGraphSha256)
    if (stockCheck && stockCheck.status !== 'verified') {
      reject('Stock opponent library evidence is ' + stockCheck.status)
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
    if (requireExecution && (!Array.isArray(match.buildArguments) || !match.buildArguments.includes(VISE_EXECUTION_FLAG))) {
      reject('Missing the ViseAI execution probe in the match build arguments')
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
    try {
      verifySc2BaseBuild(baseBuild, expectedBaseBuild)
    } catch (error) {
      reject(error.message)
      continue
    }
    if (!RACES.includes(review.opponentRace) || report.opponent?.race !== review.opponentRace ||
        report.opponent?.difficulty !== manifest.difficulty || review.difficulty !== manifest.difficulty ||
        review.controller !== 'native' || match.rules?.opponentMode !== 1 ||
        match.rules.dummy !== false || match.rules.grant !== '0:0:0') {
      reject('Expected a native opponent on the requested race and difficulty')
      continue
    }
    const auditedOpponent = stockCheck?.status === 'verified'
    if (!auditedOpponent && !hasText(review.opponentDevelopment)) {
      reject('Record the native opponent development for a match outside a stock-audited queue')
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
        requireViseExecution: requireExecution,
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
        const { script, dependencies, fixtureCatalogXml } = report.mapRecipe
        if (!hasText(script) || !Array.isArray(dependencies) || !dependencies.every(hasText)) throw new Error('Invalid working map recipe')
        const packed = await packPortCheckMap(baseMapFile, { script, dependencies, fixtureCatalogXml })
        map = packed.bytes
      }
      const actualHash = typeof map === 'string' ? hashFile(map) : createHash('sha256').update(map).digest('hex')
      if (actualHash !== report.mapSha256) throw new Error('Generated map bytes disagree with the run')
      layoutSha256 = await fingerprintMapLayout(map)
      if (await fingerprintMapLayout(baseMapFile) !== layoutSha256) {
        throw new Error('Generated map layout differs from its base map')
      }
      const script = await readMapScript(map)
      verifyMatchMapRules(script, {
        race: faction.race ?? '',
        lobbyRace: RACE_IDS[faction.apiRace],
        opponentRace: RACE_IDS[review.opponentRace],
        difficulty: DIFFICULTY_IDS[manifest.difficulty],
      })
      if (requireExecution) verifyViseExecutionMap(script, await readMapFixtureCatalog(map))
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
      engine: { gameVersion, dataVersion, dataBuild, baseBuild },
      gameClockSeconds: report.gameClockSeconds,
      longWin: outcome === 'victory' && replayEvidence.lateGame?.confirmed === true &&
        (auditedOpponent || hasText(review.lateGame)),
    })
  }
  const summary = summarizeMatchMatrix(rows, manifest.difficulty, problems, pendingGates, requireLongWinByOpponent, manifest.amphionSha256)
  const version = rows[0]?.versions
  return {
    result: {
      faction: manifest.faction, difficulty: manifest.difficulty, ...summary,
      plannedMatches: manifest.matches.length,
      ...(expectedBaseBuild === undefined ? {} : { expectedBaseBuild }),
      ...(opening ? { openingCatalog: opening } : {}),
      ...(stockOpponent ? { stockOpponent: [...stockOpponent.values()] } : {}),
      matches: rows.map(({ versions, engine, ...row }) => row),
    },
    engines: rows.map(row => row.engine),
    version: rows.every(row => row.versions === version) ? version : undefined,
  }
}

async function scoreMatchCampaign(queue, context) {
  const campaign = verifyCampaignQueue(queue, context.manifestDirectory)
  const previous = new Map()
  const replayPlans = new Map()
  const engineVariants = new Map()
  const pendingGates = new Map()
  const totals = { Medium: { planned: 0, verified: 0, passedSeries: 0 }, Hard: { planned: 0, verified: 0, passedSeries: 0 } }
  const series = []
  for (const plan of campaign.plans) {
    const score = await scoreMatchMatrix(plan, context)
    const { result, version } = score
    const prior = plan.difficulty === 'Hard' ? matchStageStatus('Medium', version, previous.get(plan.faction)) : null
    if (!prior) previous.set(plan.faction, score)
    const status = result.matrixPass && prior && prior.status !== 'verified' ? 'pending-prerequisites' :
      matchStageStatus(plan.difficulty, version, score).status
    const count = totals[plan.difficulty]
    count.planned += result.plannedMatches
    for (const engine of score.engines) engineVariants.set(JSON.stringify(engine), engine)
    for (const gate of result.pendingGates) pendingGates.set(gate, (pendingGates.get(gate) ?? 0) + 1)
    for (const row of result.matches) {
      if (!replayPlans.has(row.replaySha256)) replayPlans.set(row.replaySha256, [])
      replayPlans.get(row.replaySha256).push({ planId: plan.id, report: row.report })
    }
    series.push({ id: plan.id, faction: plan.faction, difficulty: plan.difficulty, status,
      planned: result.plannedMatches, verified: result.matches.length, wins: result.wins,
      pendingGates: result.pendingGates, ...(prior && { priorMedium: prior.status }),
      stockOpponent: result.stockOpponent,
      ...(result.problems.length > 0 && { firstProblem: result.problems[0] }) })
  }
  const seriesById = new Map(series.map(row => [row.id, row]))
  const duplicateReplays = []
  for (const [sha256, used] of replayPlans) {
    if (used.length === 1) {
      totals[seriesById.get(used[0].planId).difficulty].verified += 1
      continue
    }
    duplicateReplays.push({ sha256, used })
    for (const { planId } of used) {
      const row = seriesById.get(planId)
      row.status = 'duplicate-replay'
      row.verified -= 1
    }
  }
  const mediumByFaction = new Map(series.filter(row => row.difficulty === 'Medium').map(row => [row.faction, row]))
  for (const row of series) {
    if (row.difficulty === 'Hard' && mediumByFaction.get(row.faction).status === 'duplicate-replay') {
      row.priorMedium = 'duplicate-replay'
      if (row.status === 'verified') row.status = 'pending-prerequisites'
    }
    totals[row.difficulty].passedSeries += Number(row.status === 'verified')
  }
  const problems = []
  if (!series.every(row => row.status === 'verified')) problems.push('One or more required series are open')
  if (engineVariants.size === 0) problems.push('No verified SC2 game reports')
  if (engineVariants.size > 1) problems.push('Accepted reports mix different SC2 builds or data versions')
  if (duplicateReplays.length > 0) problems.push('One or more replays were submitted to multiple series')
  return { matrixPass: problems.length === 0, problems,
    expectedBaseBuild: queue.expectedBaseBuild, viseSha256: campaign.viseSha256,
    activeFactions: campaign.active, deferredFactions: campaign.deferred,
    totals, pendingGates: Object.fromEntries(pendingGates), engineVariants: [...engineVariants.values()], duplicateReplays, series }
}

async function main() {
  const [input, planId] = process.argv.slice(2)
  if (!input || process.argv.length > 4) throw new Error('Usage: node score-match-matrix.mjs <matrix.json> or <queue.json> <plan id|--campaign>')
  const manifestPath = path.resolve(input)
  const manifestDirectory = path.dirname(manifestPath)
  const inputManifest = readJson(manifestPath)
  const campaign = planId === '--campaign'
  const manifest = planId === undefined || campaign ? inputManifest : inputManifest.plans?.find(plan => plan.id === planId)
  if (!manifest) throw new Error('Unknown plan: ' + planId)
  const runtimeOverride = process.env.MODKITX_SC2_ROOT
  const queuedRuntime = inputManifest.runtime
  if (!runtimeOverride && queuedRuntime !== undefined && (!hasText(queuedRuntime) || !path.isAbsolute(queuedRuntime))) {
    throw new Error('The queued SC2 runtime needs an absolute path')
  }
  const gameRoot = path.resolve(runtimeOverride || queuedRuntime || fileURLToPath(new URL('../../../../../', import.meta.url)))
  const packageCache = new Map()
  const scoreContext = { manifestDirectory, gameRoot, packageCache, expectedQueueBuild: inputManifest.expectedBaseBuild,
    requireViseExecution: campaign || inputManifest.requireViseExecution === true,
    ...(planId !== undefined && { stockOpponentAudit: loadStockOpponentAudit(inputManifest, manifestDirectory) }) }
  if (campaign) {
    const result = await scoreMatchCampaign(inputManifest, scoreContext)
    console.log(JSON.stringify(result, null, 2))
    process.exitCode = result.matrixPass ? 0 : 1
    return
  }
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
