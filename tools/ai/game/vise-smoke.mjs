// Smoke test of the mod ViseAI.SC2Mod: a map that knows nothing about the AI (the base map keeps its own MapScript),
// the mod as its only added dependency, two computers of the races asked for. The AI plays them if the game calls
// the melee entry points of the mod (TriggerLibs/Computer.galaxy -> switch -> libVISE_Start).
//
//   node vise-smoke.mjs ABS_OUTPUT_DIR Terran Protoss [--seconds=600] [--difficulty=VeryHard] [--port=9500]
//       [--test-mod] [--base=ABS_MAP] [--dep=file:Mods/...SC2Mod]... [--seed=1]
//       [--opening-snapshot] [--expect=ABS_JSON] [--package-evidence] [--expect-preflight=ABS_JSON] [--build-only]
//       [--expect-base-build=N] [--check-only]
//
// It prints, every 60 game seconds, what each computer owns (workers, halls, structures, army) and says PASS when both grew
// (more workers than at the start, a second hall or an army, structures). One game at a time.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import { readFile, readdir } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import '../sc2-env.mjs'
import { Sc2Api, LOOPS_PER_SECOND } from '../../../../crossover-tiberium/tools/sc2api/sc2api.mjs'
import { TELEMETRY_LIMIT, verifySmokeRoster } from './port-check-lib.mjs'
import { lockWorkingMap } from './port-check-archive.mjs'
import { resolveExpectedBaseBuild, verifySc2BaseBuild } from './match-observation.mjs'
import { fingerprintMapPackages, requirePreparedPackages } from './package-fingerprints.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)
const positional = args.filter(argument => !argument.startsWith('--'))
const option = (name, fallback) => args.find(argument => argument.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback
const [output, race1 = 'Terran', race2 = 'Terran'] = positional
if (!output || !path.isAbsolute(output)) throw new Error('usage: vise-smoke.mjs ABS_OUTPUT_DIR race1 race2 [--seconds=] [--difficulty=] [--port=] [--base=] [--dep=]... [--seed=]')
const seconds = Number(option('seconds', '600')), difficulty = option('difficulty', 'VeryHard'), port = Number(option('port', '9500'))
if (!Number.isFinite(seconds) || seconds <= 0) throw new Error('--seconds must be a positive number')
const seed = Number(option('seed', '1'))
if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new Error('--seed must be a uint32')
const base = option('base', path.resolve(here, '../../../../..', 'Maps', 'Newkirk.SC2Map'))
// --test-mod: the variant that plays stock races too (make-ai-switch.mjs --vise-test): the real mod leaves them to the game's AI.
// --no-mod: no ViseAI at all (the control: what the base map does by itself).
const deps = [...(args.includes('--no-mod') ? [] : [args.includes('--test-mod') ? 'file:Mods/crossover-library/tools/ai/mods/ViseAITest.SC2Mod' : 'file:Mods/crossover-library/mods/ViseAI.SC2Mod']), ...args.filter(argument => argument.startsWith('--dep=')).map(argument => argument.slice(6))]
// --build-arg=--opponent-set (repeatable): build the harness map (PortCheckMap, its script sets player 2's race) instead of keeping the base script.
// --published: after the run read the numbers the harness map publishes through player 1's resources (index = vespene - 100000, value = minerals - 500000, see port-check-lib.mjs);
// the map must be a harness map (--build-arg=...) built with --seconds=N and the run must be longer than N. The observer then watches player 1 (no see-all hack), fog off.
const readPublished = args.includes('--published')
// Visibility fixtures can publish player 1 resources while keeping normal game fog.
const disableFog = readPublished && !args.includes('--fog')
const expectationsFile = option('expect', '')
const expect = expectationsFile ? JSON.parse(await readFile(expectationsFile, 'utf8')) : null
if (expectationsFile && (!expect || typeof expect !== 'object' || Object.keys(expect).length === 0 ||
    Object.entries(expect).some(([id, row]) => !['1', '2'].includes(id) ||
      !['start', 'workers', 'production', 'army'].every(field => Array.isArray(row?.[field]) &&
        row[field].length > 0 && row[field].every(value => typeof value === 'string' && value.length > 0))))) {
  throw new Error('--expect requires player 1 and/or 2 with start, workers, production and army unit IDs')
}
const expectedPreflightFile = option('expect-preflight', '')
if (expectedPreflightFile && !path.isAbsolute(expectedPreflightFile)) throw new Error('--expect-preflight requires an absolute report path')
const expectedPreflight = expectedPreflightFile ? JSON.parse(await readFile(expectedPreflightFile, 'utf8')) : null
const baseBuildOption = option('expect-base-build')
const expectedBaseBuild = resolveExpectedBaseBuild(baseBuildOption === undefined ? undefined : Number(baseBuildOption),
  expectedPreflight?.expectedBaseBuild)
const checkOnly = args.includes('--check-only')
if (expectedPreflight && (checkOnly || expectedBaseBuild !== undefined)) {
  assert.deepEqual([expectedPreflight.races, expectedPreflight.seed, expectedPreflight.difficulty, expectedPreflight.seconds],
    [[race1, race2], seed, difficulty, seconds], 'Smoke settings differ from the prepared run')
}
if (checkOnly && (!expectedPreflight || args.includes('--build-only'))) {
  throw new Error('--check-only needs --expect-preflight and does not write a build')
}
const readOpening = Boolean(expect) || args.includes('--opening-snapshot')
const buildArgs = args.filter(argument => argument.startsWith('--build-arg=')).map(argument => argument.slice(12))
const sharedMap = option('shared-map')
if (sharedMap !== undefined && (!path.isAbsolute(sharedMap) || !/\.SC2Map$/iu.test(sharedMap))) {
  throw new Error('--shared-map needs an absolute .SC2Map path')
}
const map = sharedMap ?? path.join(output, 'ViseSmoke.SC2Map')
const gameRoot = process.env.MODKITX_SC2_ROOT ? path.resolve(process.env.MODKITX_SC2_ROOT) : path.resolve(here, '../../../../..')
const fileHash = bytes => createHash('sha256').update(bytes).digest('hex')
if (expectedBaseBuild !== undefined) {
  // Sc2Api launches the highest Base directory in the selected installation.
  const releases = await readdir(path.join(gameRoot, 'Versions'))
  const available = releases.filter(entry => /^Base[0-9]+$/u.test(entry)).map(entry => Number(entry.slice(4)))
  verifySc2BaseBuild(Math.max(0, ...available) || undefined, expectedBaseBuild)
}

function buildSmokeMap(destination) {
  const options = buildArgs.length > 0 ? buildArgs : ['--keep-script']
  const built = spawnSync(process.execPath, [path.join(here, 'build-port-check-map.mjs'), base, destination, ...options,
    ...deps.map(dep => `--dep=${dep}`), ...(sharedMap ? ['--no-script-sidecar'] : [])], { maxBuffer: 256 << 20 })
  if (built.error) throw built.error
  if (built.status !== 0) throw new Error(`map build failed: ${built.stderr?.toString() || built.stdout?.toString()}`)
  return built.stdout
}

async function checkPreparedSmoke() {
  const bytes = buildSmokeMap('-')
  const mapSha256 = fileHash(bytes)
  const before = await fingerprintMapPackages(gameRoot, bytes)
  requirePreparedPackages(expectedPreflight, mapSha256, before)
  console.log(JSON.stringify({ status: 'ready', mapSha256, expectedBaseBuild: expectedBaseBuild ?? null,
    localPackages: before.packages.length }))
}

async function run() {
  mkdirSync(output, { recursive: true })
  buildSmokeMap(map)

  const WORKERS = new Set(['SCV', 'Probe', 'Drone'])
  const HALLS = /^(CommandCenter|OrbitalCommand|PlanetaryFortress|Nexus|Hatchery|Lair|Hive)$/u
  const STRUCTURE_WORDS = /(Barracks|Factory|Starport|Gateway|Forge|Cybernetics|Depot|Pylon|Refinery|Assimilator|Extractor|SpawningPool|Roach|Hydralisk|Spire|Engineering|Armory|Stargate|Robotics|Twilight|Bunker|Turret|Cannon|Evolution|Infestation|Academy|FusionCore)/u
  const report = { map, races: [race1, race2], difficulty, seconds, seed, samples: [] }
  if (expectedBaseBuild !== undefined) report.expectedBaseBuild = expectedBaseBuild
  const save = () => writeFileSync(path.join(output, 'report.json'), JSON.stringify(report, null, 1))
  if (args.includes('--package-evidence') || expectedPreflightFile) {
    report.mapSha256 = fileHash(await readFile(map))
    report.packageEvidence = { before: await fingerprintMapPackages(gameRoot, map) }
    if (expectedPreflightFile) {
      try {
        requirePreparedPackages(expectedPreflight, report.mapSha256, report.packageEvidence.before)
      } catch (error) {
        report.status = 'error'
        report.error = error.message
        save()
        throw error
      }
    }
    save()
  }
  if (args.includes('--build-only')) {
    report.status = 'built'
    save()
    process.exitCode = report.packageEvidence?.before.errors.length > 0 ? 1 : 0
    return
  }
  let api
  try {
    api = await Sc2Api.launch({ port, width: 640, height: 360, tempDir: path.join(output, 'client'), triggerDebug: true, startupTimeoutMs: 300_000 })
    if (report.packageEvidence || expectedBaseBuild !== undefined) {
      try {
        const { ping } = await api.request({ ping: {} })
        report.engineVersion = ping ?? null
      } catch (error) { report.engineVersionError = error.message }
    }
    verifySc2BaseBuild(report.engineVersion?.baseBuild, expectedBaseBuild)
    // The observer sees every player's units (observed player 0); if the game refuses that, it joins as before.
    const send = api.request.bind(api)
    api.request = async request => {
      if (readPublished || request?.joinGame?.observedPlayerId === undefined) return send(request)
      const reply = await send({ ...request, joinGame: { ...request.joinGame, observedPlayerId: 0 } })
      return reply.joinGame?.error ? send(request) : reply
    }
    await api.start(map, { race: race1, opponentRace: race2, difficulty, width: 640, height: 360, randomSeed: seed, disableFog, render: false,
      computerPlayers: [{ race: race1, difficulty }, { race: race2, difficulty }], observedPlayerId: 1 })
    report.lobbyPlayers = api.gameInfo?.playerInfo ?? []
    let steppedLoops = 0
    if (readOpening) {
      steppedLoops = Math.round(Math.min(2, seconds) * LOOPS_PER_SECOND)
      if (steppedLoops > 0) await api.step(steppedLoops)
      const observation = await api.observe()
      const units = (await api.units(observation)).filter(unit => unit.owner === 1 || unit.owner === 2)
      report.opening = {
        loop: observation.observation?.gameLoop,
        units: units.map(({ owner, name, unitType, pos }) => ({ owner, name, unitType, pos })),
      }
      save()
    }
    for (let second = Math.min(60, seconds); ; second = Math.min(second + 60, seconds)) {
      const targetLoops = Math.round(second * LOOPS_PER_SECOND)
      const stepLoops = targetLoops - steppedLoops
      if (stepLoops > 0) await api.step(stepLoops)
      steppedLoops = targetLoops
      const units = await api.units()
      const own = owner => {
        const mine = units.filter(unit => unit.owner === owner)
        const count = test => mine.filter(unit => test(unit.name.replace(/ \(unfinished\)$/u, ''))).length
        return { units: mine.length, workers: count(name => WORKERS.has(name)), halls: count(name => HALLS.test(name)), structures: count(name => STRUCTURE_WORDS.test(name)), army: mine.length - count(name => WORKERS.has(name)) - count(name => HALLS.test(name)) - count(name => STRUCTURE_WORDS.test(name)) }
      }
      if (report.samples.length === 0) { const observation = await api.observe(); report.firstObservationKeys = Object.keys(observation); report.chat = observation.chat; report.errors = observation.actionErrors; report.apiLog = api.log?.slice(-20) }
      const owners = {}
      for (const unit of units) owners[unit.owner] = (owners[unit.owner] ?? 0) + 1
      const names = (owner, ready = false) => {
        const count = {}
        for (const unit of units) {
          if (unit.owner === owner && (!ready || (unit.buildProgress ?? 1) >= 1)) count[unit.name] = (count[unit.name] ?? 0) + 1
        }
        return count
      }
      const sample = { second, names1: names(1), names2: names(2), p1: own(1), p2: own(2), owners, observed: api.observedPlayerId, playerId: api.playerId }
      if (expect) { sample.readyNames1 = names(1, true); sample.readyNames2 = names(2, true) }
      report.samples.push(sample)
      console.log(JSON.stringify(sample))
      save()
      if (second === seconds) break
    }
    if (readPublished) {
      const published = {}, passes = new Map()
      let previousIndex = -1
      for (let step = 0; step < 4000; step += 1) {
        const common = (await api.observe()).observation.playerCommon
        const index = (common.vespene ?? 0) - 100000, value = (common.minerals ?? 0) - 500000
        if (index >= 0 && index < TELEMETRY_LIMIT) {
          published[index] = value
          if (index !== previousIndex) {
            passes.set(index, (passes.get(index) ?? 0) + 1)
            if (passes.size > 1 && [...passes.values()].every(count => count >= 2)) break
          }
        }
        previousIndex = index
        await api.step(2)
      }
      report.published = published
      console.log('PUBLISHED ' + JSON.stringify({ 0: published[0], 199: published[199], 553: published[553], 556: published[556], 684: published[684], 801: published[801], 802: published[802], count: Object.keys(published).length }))
    }
    const last = report.samples.at(-1), first = report.samples[0]
    const grew = player => last[player].workers > Math.max(12, first[player].workers) && last[player].structures >= 3 && (last[player].halls >= 2 || last[player].army > 0)
    if (expect) {
      report.rosterCheck = verifySmokeRoster(report, expect)
      report.verdict = report.rosterCheck.pass ? 'PASS' : 'FAIL'
    } else report.verdict = grew('p1') && grew('p2') ? 'PASS' : 'FAIL'
    save()
    console.log(`${report.verdict}: ${race1} and ${race2} lobby slots, ${seconds} s`)
  } finally {
    await api?.close().catch(() => {})
    if (report.packageEvidence) {
      const { before } = report.packageEvidence
      const after = await fingerprintMapPackages(gameRoot, map)
      report.packageEvidence.after = after
      const mapAfter = await readFile(map).catch(() => null)
      report.packageEvidence.consistent = before.errors.length === 0 && after.errors.length === 0 &&
        JSON.stringify(before) === JSON.stringify(after) && mapAfter !== null && fileHash(mapAfter) === report.mapSha256
      save()
    }
  }
}

if (checkOnly) await checkPreparedSmoke()
else {
  const releaseMap = sharedMap ? await lockWorkingMap(sharedMap, base) : null
  try {
    await run()
  } finally {
    await releaseMap?.()
  }
}
