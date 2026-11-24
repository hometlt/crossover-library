// Smoke test of the mod ViseAI.SC2Mod: a map that knows nothing about the AI (the base map keeps its own MapScript),
// the mod as its only added dependency, two computers of the races asked for. The AI plays them if the game calls
// the melee entry points of the mod (TriggerLibs/Computer.galaxy -> switch -> libVISE_Start).
//
//   node vise-smoke.mjs ABS_OUTPUT_DIR Terran Protoss [--seconds=600] [--difficulty=VeryHard] [--port=9500]
//       [--test-mod] [--base=ABS_MAP] [--dep=file:Mods/...SC2Mod]... [--seed=1]
//
// It prints, every 60 game seconds, what each computer owns (workers, halls, structures, army) and says PASS when both grew
// (more workers than at the start, a second hall or an army, structures). One game at a time.
import { spawnSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { Sc2Api, LOOPS_PER_SECOND } from '../../../../crossover-tiberium/tools/sc2api/sc2api.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)
const positional = args.filter(argument => !argument.startsWith('--'))
const option = (name, fallback) => args.find(argument => argument.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback
const [output, race1 = 'Terran', race2 = 'Terran'] = positional
if (!output || !path.isAbsolute(output)) throw new Error('usage: vise-smoke.mjs ABS_OUTPUT_DIR race1 race2 [--seconds=] [--difficulty=] [--port=] [--base=] [--dep=]... [--seed=]')
const seconds = Number(option('seconds', '600')), difficulty = option('difficulty', 'VeryHard'), port = Number(option('port', '9500'))
const base = option('base', 'F:/GAMES/Blizzard/StarCraft II/Maps/Newkirk.SC2Map')
// --test-mod: the variant that plays stock races too (make-ai-switch.mjs --vise-test): the real mod leaves them to the game's AI.
// --no-mod: no ViseAI at all (the control: what the base map does by itself).
const deps = [...(args.includes('--no-mod') ? [] : [args.includes('--test-mod') ? 'file:Mods/crossover-library/tools/ai/mods/ViseAITest.SC2Mod' : 'file:Mods/crossover-library/mods/ViseAI.SC2Mod']), ...args.filter(argument => argument.startsWith('--dep=')).map(argument => argument.slice(6))]
// --build-arg=--opponent-set (repeatable): build the harness map (PortCheckMap, its script sets player 2's race) instead of keeping the base script.
// --published: after the run read the numbers the harness map publishes through player 1's resources (index = vespene - 100000, value = minerals - 500000, see port-check-lib.mjs);
// the map must be a harness map (--build-arg=...) built with --seconds=N and the run must be longer than N. The observer then watches player 1 (no see-all hack), fog off.
const readPublished = args.includes('--published')
const buildArgs = args.filter(argument => argument.startsWith('--build-arg=')).map(argument => argument.slice(12))
mkdirSync(output, { recursive: true })
const map = path.join(output, 'ViseSmoke.SC2Map')
const built = spawnSync(process.execPath, [path.join(here, 'build-port-check-map.mjs'), base, map, ...(buildArgs.length > 0 ? buildArgs : ['--keep-script']), ...deps.map(dep => `--dep=${dep}`)], { encoding: 'utf8' })
if (built.status !== 0) throw new Error(`map build failed: ${built.stderr || built.stdout}`)

const WORKERS = new Set(['SCV', 'Probe', 'Drone'])
const HALLS = /^(CommandCenter|OrbitalCommand|PlanetaryFortress|Nexus|Hatchery|Lair|Hive)$/u
const STRUCTURE_WORDS = /(Barracks|Factory|Starport|Gateway|Forge|Cybernetics|Depot|Pylon|Refinery|Assimilator|Extractor|SpawningPool|Roach|Hydralisk|Spire|Engineering|Armory|Stargate|Robotics|Twilight|Bunker|Turret|Cannon|Evolution|Infestation|Academy|FusionCore)/u
const report = { map, races: [race1, race2], difficulty, samples: [] }
let api
try {
  api = await Sc2Api.launch({ port, width: 640, height: 360, tempDir: path.join(output, 'client'), triggerDebug: true, startupTimeoutMs: 300_000 })
  // The observer sees every player's units (observed player 0); if the game refuses that, it joins as before.
  const send = api.request.bind(api)
  api.request = async request => {
    if (readPublished || request?.joinGame?.observedPlayerId === undefined) return send(request)
    const reply = await send({ ...request, joinGame: { ...request.joinGame, observedPlayerId: 0 } })
    return reply.joinGame?.error ? send(request) : reply
  }
  await api.start(map, { race: race1, opponentRace: race2, difficulty, width: 640, height: 360, randomSeed: Number(option('seed', '1')), disableFog: readPublished, render: false,
    computerPlayers: [{ race: race1, difficulty }, { race: race2, difficulty }], observedPlayerId: 1 })
  const stepLoops = Math.round(60 * LOOPS_PER_SECOND)
  for (let second = 60; second <= seconds; second += 60) {
    await api.step(stepLoops)
    const units = await api.units()
    const own = owner => {
      const mine = units.filter(unit => unit.owner === owner)
      const count = test => mine.filter(unit => test(unit.name.replace(/ \(unfinished\)$/u, ''))).length
      return { units: mine.length, workers: count(name => WORKERS.has(name)), halls: count(name => HALLS.test(name)), structures: count(name => STRUCTURE_WORDS.test(name)), army: mine.length - count(name => WORKERS.has(name)) - count(name => HALLS.test(name)) - count(name => STRUCTURE_WORDS.test(name)) }
    }
    if (second === 60) { const observation = await api.observe(); report.firstObservationKeys = Object.keys(observation); report.chat = observation.chat; report.errors = observation.actionErrors; report.apiLog = api.log?.slice(-20) }
    const owners = {}
    for (const unit of units) owners[unit.owner] = (owners[unit.owner] ?? 0) + 1
    const names = owner => { const count = {}; for (const unit of units) if (unit.owner === owner) count[unit.name] = (count[unit.name] ?? 0) + 1; return count }
    const sample = { second, names1: names(1), names2: names(2), p1: own(1), p2: own(2), owners, observed: api.observedPlayerId, playerId: api.playerId }
    report.samples.push(sample)
    console.log(JSON.stringify(sample))
    writeFileSync(path.join(output, 'report.json'), JSON.stringify(report, null, 1))
  }
  if (readPublished) {
    const published = {}, passes = new Map()
    for (let step = 0; step < 4000; step += 1) {
      const common = (await api.observe()).observation.playerCommon
      const index = (common.vespene ?? 0) - 100000, value = (common.minerals ?? 0) - 500000
      if (index >= 0 && index < 720) { published[index] = value; passes.set(index, (passes.get(index) ?? 0) + 1); if (passes.size > 1 && [...passes.values()].every(count => count >= 2)) break }
      await api.step(2)
    }
    report.published = published
    console.log('PUBLISHED ' + JSON.stringify({ 0: published[0], 199: published[199], 553: published[553], 684: published[684], count: Object.keys(published).length }))
  }
  const last = report.samples.at(-1), first = report.samples[0]
  const grew = player => last[player].workers > Math.max(12, first[player].workers) && last[player].structures >= 3 && (last[player].halls >= 2 || last[player].army > 0)
  report.verdict = grew('p1') && grew('p2') ? 'PASS' : 'FAIL'
  writeFileSync(path.join(output, 'report.json'), JSON.stringify(report, null, 1))
  console.log(`${report.verdict}: ${race1} and ${race2} computers, ${seconds} s, ViseAI the only mod added to the map`)
} finally {
  await api?.close().catch(() => {})
}
