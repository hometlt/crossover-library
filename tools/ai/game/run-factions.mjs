// Runs the engine port check for several factions at once, each in its own StarCraft II window,
// the windows laid out in a grid (two columns) so that all can be watched together. Each game pauses once
// (default at game minute 5), saves a frame of its base, and waits to be told to go on.
//
//   node run-factions.mjs <absolute output dir> <base.SC2Map> <faction>[,<faction>...] [--pause=300] [--hold-minutes=50] [--port=5720]
//     [--seconds=420] [--frames=5,10] [--render=1024x640] [--difficulty=VeryEasy] [--opponent=Terran|Zerg|Protoss|Random|same] [--hide]
// --seconds: game seconds (game loop / 16) the AI plays before the check; --frames: minutes of the game clock
// (game loop / 22.4, what the game shows) at which frames of the base, the army and the minimap are saved;
// --render: the rendered picture of a single game; --hide: the window is hidden once the map is loaded
// (the frames come from the API's render interface, not from the screen).
//
// Factions are the names in factions.json. A map is built per faction in the output dir.
// At the pause the runner writes <output>/paused.json and waits for a file <output>/resume.flag
// (go on to the end) or <output>/stop.flag (close now); after --hold-minutes it closes by itself.
// The games are stepped, not played in real time: they run as fast as the machine computes them.
// Never attaches to another client; every game is its own process on its own port.
import { execFile, spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { Sc2Api } from '../../../../crossover-tiberium/tools/sc2api/sc2api.mjs'
import { playGame } from './port-check-lib.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const positional = process.argv.slice(2).filter(argument => !argument.startsWith('--'))
const option = (name, fallback) => process.argv.slice(2).find(argument => argument.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback
const [output, baseMap, list] = positional
if (!output || !baseMap || !list || !path.isAbsolute(output) || !path.isAbsolute(baseMap)) throw new Error('usage: run-factions.mjs ABSOLUTE_OUTPUT ABSOLUTE_BASE_MAP faction[,faction...] [--pause=300] [--hold-minutes=50] [--port=5720]')
const known = JSON.parse(readFileSync(path.join(here, 'factions.json'), 'utf8')).factions
const names = list.split(',')
for (const name of names) if (known[name] === undefined) throw new Error(`unknown faction ${name}; known: ${Object.keys(known).join(', ')}`)
// --seed=N for every game, or per faction: --seed=Terran:3,Zerg:1,Protoss:5. On Newkirk the computer's
// race comes from the map's lobby (Random) and the seed decides it: 1 Zerg, 2 Zerg, 3 Terran, 4 Zerg,
// 5 Protoss, 6 Zerg, 7 Protoss, 8 Zerg (probed 12.11.2026).
const seedOption = option('seed', '1')
const seedOf = name => Number(seedOption.includes(':') ? (seedOption.split(',').map(pair => pair.split(':')).find(([faction]) => faction === name)?.[1] ?? '1') : seedOption)
const pauseSecond = Number(option('pause', '300')), holdMinutes = Number(option('hold-minutes', '50')), firstPort = Number(option('port', '5720'))
const economySeconds = Number(option('seconds', '420')), difficulty = option('difficulty', 'VeryEasy'), hide = process.argv.includes('--hide')
// --opponent: the computer's race, or 'same' for the race of the faction played (a mirror match).
const opponent = option('opponent', 'Terran')
// A faction of factions.json as the opponent (--opponent=GDI, with --opponent-ai=universal: both sides are ours): the map script gives player 2
// its race, its mod and libraries come along, the game is joined with the faction's stock race.
const oppFaction = known[opponent]
const frameMinutes = option('frames', '').split(',').filter(text => text !== '').map(Number)
// --to-end: play each game to its end (victory or defeat; --seconds is then the longest it may run)
// and keep its replay as game.SC2Replay next to the report.
const toEnd = process.argv.includes('--to-end')
const render = option('render', '')
// --watch=N: one game to be looked at: the game's own interface in a large window (no render
// interface, which replaces the view with the rendered picture), played at N times real time.
const watch = Number(option('watch', '0'))
// --build-only: build the maps into the output dir and stop (for games played on another machine);
// --prebuilt: play the maps already in the output dir (built elsewhere: the build needs the modkit).
const buildOnly = process.argv.includes('--build-only'), prebuilt = process.argv.includes('--prebuilt')
mkdirSync(output, { recursive: true })
for (const flag of ['resume.flag', 'stop.flag', 'paused.json']) rmSync(path.join(output, flag), { force: true })

// The window grid: two columns, three rows that fill a 1920x1032 working area edge to edge.
// A game sizes its own window once the map is loaded, and resizing it from outside is ignored:
// the client area becomes the rendered picture plus the 256 wide minimap strip beside it
// (measured: render 944x305 gives a client of 1200x305), inside a frame of 16x39. So the picture
// asked for is the cell less the frame and the strip, and the window is only moved.
const CELL = { width: 960, height: 344 }, FRAME = { width: 16, height: 39 }, MINIMAP_STRIP = 256
const WINDOW = { width: CELL.width - FRAME.width - MINIMAP_STRIP, height: CELL.height - FRAME.height, columns: 2, columnStep: CELL.width, rowStep: CELL.height }
if (render !== '') { const [width, height] = render.split('x').map(Number); Object.assign(WINDOW, { width, height }) }
if (watch > 0) Object.assign(WINDOW, { width: 1600, height: 900 })
/** Hide a game's window (SW_HIDE): it goes on rendering for the API, nothing shows on the screen. */
async function hideWindow(pid) {
  const script = `Add-Type -Namespace W -Name H -MemberDefinition '[DllImport("user32.dll")] public static extern bool ShowWindow(System.IntPtr h, int c);'; ` +
    `$p = Get-Process -Id ${pid} -ErrorAction SilentlyContinue; if ($p -and $p.MainWindowHandle -ne 0) { [void][W.H]::ShowWindow($p.MainWindowHandle, 0); 'hidden' } else { 'no window' }`
  try { return (await promisify(execFile)('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], { timeout: 45_000 })).stdout.trim() } catch (error) { return `not hidden: ${error.message.slice(0, 120)}` }
}
/** Move a game's window to its cell and report the size it took; the harness opens every window at the top left corner. */
async function placeWindow(pid, slot) {
  const x = (slot % WINDOW.columns) * WINDOW.columnStep, y = Math.floor(slot / WINDOW.columns) * WINDOW.rowStep
  const script = `Add-Type -Namespace W -Name U -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetWindowPos(System.IntPtr h, System.IntPtr a, int x, int y, int cx, int cy, uint f); [DllImport("user32.dll")] public static extern bool GetWindowRect(System.IntPtr h, out RECT r); public struct RECT { public int L, T, R, B; }'; ` +
    `for ($i = 0; $i -lt 60; $i++) { $p = Get-Process -Id ${pid} -ErrorAction SilentlyContinue; if ($p -and $p.MainWindowHandle -ne 0) { [void][W.U]::SetWindowPos($p.MainWindowHandle, [System.IntPtr]::Zero, ${x}, ${y}, 0, 0, 0x0015); $r = New-Object 'W.U+RECT'; [void][W.U]::GetWindowRect($p.MainWindowHandle, [ref]$r); "placed at $($r.L),$($r.T) size $($r.R - $r.L)x$($r.B - $r.T)"; break }; Start-Sleep -Milliseconds 500 }`
  try { return (await promisify(execFile)('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], { timeout: 45_000 })).stdout.trim() } catch (error) { return `not placed: ${error.message.slice(0, 120)}` }
}
/** A watched game's window: in front of every other window (topmost) and shown, at the top left. */
async function frontWindow(pid) {
  const script = `Add-Type -Namespace W -Name F -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetWindowPos(System.IntPtr h, System.IntPtr a, int x, int y, int cx, int cy, uint f); [DllImport("user32.dll")] public static extern bool ShowWindow(System.IntPtr h, int c); [DllImport("user32.dll")] public static extern bool SetForegroundWindow(System.IntPtr h);'; ` +
    `for ($i = 0; $i -lt 60; $i++) { $p = Get-Process -Id ${pid} -ErrorAction SilentlyContinue; if ($p -and $p.MainWindowHandle -ne 0) { [void][W.F]::ShowWindow($p.MainWindowHandle, 9); [void][W.F]::SetWindowPos($p.MainWindowHandle, [System.IntPtr](-1), 0, 0, 0, 0, 0x0041); [void][W.F]::SetForegroundWindow($p.MainWindowHandle); 'in front'; break }; Start-Sleep -Milliseconds 500 }`
  try { return (await promisify(execFile)('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], { timeout: 45_000 })).stdout.trim() } catch (error) { return `not in front: ${error.message.slice(0, 120)}` }
}
// The opponent is set by the map's script (CreateGame's race and difficulty are not taken on these maps).
const RACE_IDS = { Terran: 'Terr', Zerg: 'Zerg', Protoss: 'Prot' }
const DIFFICULTIES = ['', 'VeryEasy', 'Easy', 'Medium', 'MediumHard', 'Hard', 'Harder', 'VeryHard', 'CheatVision', 'CheatMoney', 'CheatInsane']
// --opponent-ai=native|universal|custom: the opponent's race is set by the map script, whatever the
// seed (the map depends on our UniversalAISwitch mod, ai/mods: its computer script plays every stock
// race), and it is played by the game's AI, by the universal AI (both sides ours), or by a custom AI.
// (The All Races AI mod does the same but needs its whole chain of mods.) 'switch' = native.
const opponentAi = option('opponent-ai', '')
// --observer: both players are computers' slots (the stock tactical AI then runs for ours too) and
// the API client observes player 1 and sees the whole map.
const observer = process.argv.includes('--observer')
const AI_SWITCH = 'file:Mods/crossover-library/tools/ai/mods/UniversalAISwitch.SC2Mod'
const opponentArgs = faction => {
  const race = oppFaction?.race || RACE_IDS[opponent === 'same' ? faction.apiRace : opponent] || ''
  const mode = { switch: 1, native: 1, universal: 2, custom: 3 }[opponentAi] ?? (observer ? 1 : undefined)
  const set = mode ? ['--opponent-set', `--opponent-mode=${mode}`, `--dep=${AI_SWITCH}`] : []
  if (observer) set.push('--observer', `--p1-race=${RACE_IDS[faction.apiRace] ?? ''}`)
  return [`--opponent-race=${race}`, `--opponent-difficulty=${Math.max(0, DIFFICULTIES.indexOf(difficulty))}`, ...set]
}
const buildMap = (name, out) => new Promise((resolve, reject) => {
  const faction = known[name]
  const child = spawn(process.execPath, [path.join(here, 'build-port-check-map.mjs'), baseMap, out, ...(faction.race ? [`--race=${faction.race}`] : []), ...[...new Set([...faction.deps, ...(oppFaction?.deps ?? [])])].map(dep => `--dep=${dep}`), ...[...new Set([...faction.libs, ...(oppFaction?.libs ?? [])])].map(lib => `--lib=${lib}`), `--seconds=${economySeconds}`, ...opponentArgs(faction), ...(toEnd ? ['--to-end'] : []), ...(option('probe', '') !== '' ? [`--probe=${option('probe', '')}`] : []),
    // --scenario=H1..J5: a test topology (Scenarios.galaxy); --dummy: a passive, invulnerable opponent (TECH_COVERAGE_TESTS.md).
    ...(option('scenario', '') !== '' ? [`--scenario=${option('scenario', '')}`] : []), ...(process.argv.includes('--dummy') ? ['--dummy'] : []),
    ...(option('grant', '') !== '' ? [`--grant=${option('grant', '')}`] : []), ...(option('dummy-army', '') !== '' ? [`--dummy-army=${option('dummy-army', '')}`] : [])], { stdio: ['ignore', 'pipe', 'pipe'] })
  let text = ''
  child.stdout.on('data', chunk => { text += chunk }); child.stderr.on('data', chunk => { text += chunk })
  child.on('exit', code => code === 0 ? resolve(text.trim()) : reject(new Error(`map for ${name}: ${text.slice(-400)}`)))
})

// One gate for all games: they wait at the pause until a flag file appears or the hold runs out.
const paused = new Set()
let verdict
const gate = new Promise(resolve => {
  const deadline = Date.now() + holdMinutes * 60_000
  const timer = setInterval(() => {
    const found = existsSync(path.join(output, 'resume.flag')) ? 'resume' : existsSync(path.join(output, 'stop.flag')) ? 'stop' : Date.now() > deadline ? 'stop' : undefined
    if (found !== undefined) { verdict = found; clearInterval(timer); resolve(found) }
  }, 1000)
})
const summary = { started: new Date().toISOString(), baseMap, pauseSecond, games: {} }
const saveSummary = () => { const target = path.join(output, 'paused.json'); try { writeFileSync(`${target}.pending`, JSON.stringify(summary, null, 1)); renameSync(`${target}.pending`, target) } catch {} }

async function play(name, slot) {
  const directory = path.join(output, name), map = path.join(output, `PortCheck-${name}.SC2Map`)
  mkdirSync(directory, { recursive: true })
  const report = { faction: name, map, race: known[name].apiRace, modRace: known[name].race, port: firstPort + slot, started: new Date().toISOString(), status: 'building the map', samples: [], published: {}, values: [] }
  // A reader holding report.json open makes the rename fail on Windows (EPERM): that must not end
  // the game - the next save writes it again (seen: two games of a run lost to a watcher's reads).
  const save = () => { const target = path.join(directory, 'report.json'); try { writeFileSync(`${target}.pending`, JSON.stringify(report, null, 1)); renameSync(`${target}.pending`, target) } catch (error) { report.saveFailures = (report.saveFailures ?? 0) + 1 } }
  let api
  try {
    report.build = prebuilt && existsSync(map) ? 'prebuilt' : await buildMap(name, map)
    if (buildOnly) { report.status = 'built'; return { name, status: report.status, stage: null, failed: [] } }
    report.status = 'launching'; save()
    api = await Sc2Api.launch({ port: report.port, width: WINDOW.width, height: WINDOW.height, tempDir: path.join(directory, 'client'), triggerDebug: true, startupTimeoutMs: 300_000 })
    report.launch = api.log.find(entry => entry.launched)
    report.window = await placeWindow(report.launch.pid, slot)
    report.status = 'loading the map'; save()
    // The same seed for every game: the same start location for player 1, for comparing factions.
    const opponentRace = oppFaction?.apiRace ?? (opponent === 'same' ? report.race : opponent)
    // A watched observer game: the observer sees every player's units (observed player 0), not the
    // first bot's sight only; if the game refuses that, it joins as before.
    if (observer && watch > 0 && !process.argv.includes('--no-see-all')) {
      const send = api.request.bind(api)
      api.request = async request => {
        if (request?.joinGame?.observedPlayerId === undefined) return send(request)
        const reply = await send({ ...request, joinGame: { ...request.joinGame, observedPlayerId: 0 } })
        return reply.joinGame?.error ? send(request) : reply
      }
    }
    await api.start(map, { race: report.race, opponentRace, difficulty, width: WINDOW.width, height: WINDOW.height, randomSeed: seedOf(name), disableFog: false, render: watch === 0,
      ...(observer ? { computerPlayers: [{ race: report.race, difficulty }, { race: opponentRace, difficulty }], observedPlayerId: 1 } : {}) })
    report.window = hide ? await hideWindow(report.launch.pid) : watch > 0 ? await frontWindow(report.launch.pid) : await placeWindow(report.launch.pid, slot)
    report.opponent = { race: opponentRace, difficulty }
    report.playerId = api.observedPlayerId ?? api.playerId
    report.observer = observer
    report.status = 'running'; save()
    await playGame(api, report, { save, pauseSecond, economySeconds, frameMinutes, toEnd, watch, replayPath: path.join(directory, 'game.SC2Replay'), frameDir: directory, framePath: path.join(directory, 'pause.png'), hold: async held => {
      paused.add(name)
      summary.games[name] = { pausedAtSecond: held.pausedAtSecond, frame: held.frame, last: held.samples.at(-1) }
      saveSummary()
      return gate
    } })
  } catch (error) {
    report.status = 'error'
    report.error = String(error.stack ?? error).slice(0, 2000)
    summary.games[name] = { error: report.error.slice(0, 300) }
    saveSummary()
  } finally {
    report.finished = new Date().toISOString()
    if (api) { report.apiLog = api.log.slice(-12); await api.close().catch(() => {}) }
    save()
  }
  return { name, status: report.status, stage: report.published[199] ?? null, failed: (report.checks ?? []).filter(entry => !entry.pass).map(entry => entry.name) }
}
const results = await Promise.all(names.map((name, slot) => play(name, slot)))
console.log(JSON.stringify({ verdict: verdict ?? 'no pause was reached', results }, null, 1))
process.exit(0)
