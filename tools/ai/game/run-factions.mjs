// Runs the engine port check for several factions at once, each in its own StarCraft II window,
// the windows laid out in a grid (two columns) so that all can be watched together. Each game pauses once
// (default at game minute 5), saves a frame of its base, and waits to be told to go on.
//
//   node run-factions.mjs <absolute output dir> <base.SC2Map> <faction>[,<faction>...] [--pause=300] [--hold-minutes=50] [--port=5720]
//     [--seconds=420] [--frames=5,10] [--render=1024x640] [--difficulty=VeryEasy] [--opponent=Terran|Zerg|Protoss|Random|same] [--hide]
// --seconds: game seconds (game loop / 16) the AI plays before the check; --frames: minutes of the game clock
// (game loop / 22.4, what the game shows) at which frames of the base, the army and the minimap are saved;
// --opening-goals=JSON assigns the stock player-1 opening on the generated map.
// --macro-live=PROFILE.json writes sampled opening hints and macro warnings to the running report.
// --macro-live-orders-log=GAME_LOG reads the current match's accepted-order trace as it is written.
// --macro-reset-check runs the profile's opening window twice from an SC2 in-memory bookmark.
// --render: the rendered picture of a single game; --hide: the window is hidden once the map is loaded
// (the frames come from the API's render interface, not from the screen).
//
// Factions are the names in factions.json. A map is built per faction in the output dir.
// At the pause the runner writes <output>/paused.json and waits for a file <output>/resume.flag
// (go on to the end) or <output>/stop.flag (close now); after --hold-minutes it closes by itself.
// The games are stepped, not played in real time: they run as fast as the machine computes them.
// Never attaches to another client; every game is its own process on its own port.
import { execFile, spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { isDeepStrictEqual, promisify } from 'node:util'
import '../sc2-env.mjs'
import { Sc2Api } from '../../../../crossover-tiberium/tools/sc2api/sc2api.mjs'
import { playGame, verifyMatchMapRules } from './port-check-lib.mjs'
import { createMacroLiveMonitor, parseMacroOrderTrace } from './macro-benchmark.mjs'
import { checkMacroReset } from './macro-reset.mjs'
import { disabledTacticOptions } from './tactic-options.mjs'
import { parseAirContactBudget, resolveExpectedBaseBuild, verifySc2BaseBuild } from './match-observation.mjs'
import { lockWorkingMap } from './port-check-archive.mjs'
import { archiveMapPackages, fingerprintMapLayout, fingerprintMapPackages, readMapScript, requirePreparedPackages } from './package-fingerprints.mjs'
import { VISE_EXECUTION_FLAG } from './vise-execution.mjs'
import { STOCK_OPPONENT_OVERLAY_FLAG, STOCK_OPPONENT_OVERLAY_REF } from './stock-opponent-evidence.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const hashFile = file => createHash('sha256').update(readFileSync(file)).digest('hex')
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
const macroProfileFile = option('macro-live')
const macroProfileBytes = macroProfileFile === undefined ? null : readFileSync(macroProfileFile)
const macroProfile = macroProfileBytes === null ? null : JSON.parse(macroProfileBytes.toString('utf8').replace(/^\uFEFF/u, ''))
const macroProfileSha256 = macroProfileBytes === null ? null : createHash('sha256').update(macroProfileBytes).digest('hex')
const macroReset = process.argv.includes('--macro-reset-check')
const macroLiveOrdersLog = option('macro-live-orders-log')
const toEnd = process.argv.includes('--to-end')
// Save a partial replay for a diagnostic that ends at telemetry publication.
const replay = toEnd || process.argv.includes('--save-replay')
const render = option('render', '')
// --locale=ruRU: the language installed, when the game's own settings ask for another one (it then waits for a download
// and never opens its port).
// --watch=N: one game to be looked at: the game's own interface in a large window (no render
// interface, which replaces the view with the rendered picture), played at N times real time.
const watch = Number(option('watch', '0'))
// --build-only: build the maps into the output dir and stop (for games played on another machine);
// --prebuilt: play the maps already in the output dir (built elsewhere: the build needs the modkit).
// --shared-map=ABSOLUTE.SC2Map: build one game at a time into a reusable map without a script sidecar.
// --package-evidence records the map and dependency bytes even with --build-only.
// --expect-preflight=ABS_JSON checks those prepared bytes before launching a client.
// Build-only produces a single package snapshot. Client runs also fingerprint after play.
// A full prebuilt release round can refresh its receipt with --build-only --package-evidence.
// With a complete diagnostic receipt, check the build arguments before enabling its report checks.
const buildOnly = process.argv.includes('--build-only'), prebuilt = process.argv.includes('--prebuilt')
const airContactBudget = parseAirContactBudget(option('air-contact-budget'))
if (airContactBudget && (prebuilt || !['C1Battle', 'C2Battle'].includes(option('scenario')))) {
  throw new Error('--air-contact-budget needs a generated C1Battle or C2Battle')
}
const sharedMap = option('shared-map')
const expectedPreflightFile = option('expect-preflight', '')
if (expectedPreflightFile && (!path.isAbsolute(expectedPreflightFile) || names.length !== 1)) {
  throw new Error('--expect-preflight needs one faction and an absolute report path')
}
const expectedPreflight = expectedPreflightFile ? JSON.parse((await readFile(expectedPreflightFile, 'utf8')).replace(/^\uFEFF/u, '')) : null
const baseBuildOption = option('expect-base-build')
const expectedBaseBuild = resolveExpectedBaseBuild(
  baseBuildOption === undefined ? undefined : Number(baseBuildOption), expectedPreflight?.expectedBaseBuild,
)
if (sharedMap !== undefined && (!path.isAbsolute(sharedMap) || !/\.SC2Map$/iu.test(sharedMap) || prebuilt || names.length !== 1)) {
  throw new Error('--shared-map needs an absolute .SC2Map path and one faction in generated-map mode')
}
for (const name of names) {
  const directory = path.join(output, name)
  const report = path.join(directory, 'report.json')
  if (existsSync(path.join(directory, 'game.SC2Replay')) ||
      (existsSync(report) && JSON.parse(readFileSync(report, 'utf8').replace(/^\uFEFF/u, '')).status !== 'built')) {
    throw new Error(`Run evidence already exists in ${directory}. Use a different output directory.`)
  }
}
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
/** A hidden game must not show at all, not even in the taskbar while it starts (the user, 17.12.2026): the client
 * opens a normal window and hideWindow only runs once the map is loaded. Before the launch this watcher finds the
 * client by its own API port on the command line (never another client) and keeps every window of it hidden until
 * the process exits. */
function startHideWatcher(port) {
  const script = `Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
public static class HideAll {
  delegate bool EnumProc(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumProc f, IntPtr l);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] static extern bool ShowWindow(IntPtr h, int c);
  public static void Hide(uint pid) { EnumWindows((h, l) => { uint p; GetWindowThreadProcessId(h, out p); if (p == pid && IsWindowVisible(h)) { ShowWindow(h, 0); } return true; }, IntPtr.Zero); }
}
'@
$until = (Get-Date).AddMinutes(6); $id = $null
while (-not $id -and (Get-Date) -lt $until) {
  $id = (Get-CimInstance Win32_Process -Filter "Name like 'SC2%'" | Where-Object { $_.CommandLine -match '-listen' -and $_.CommandLine -match '-port\\s+${port}(\\s|$)' } | Select-Object -First 1).ProcessId
  if (-not $id) { Start-Sleep -Milliseconds 100 }
}
if (-not $id) { exit }
$process = [System.Diagnostics.Process]::GetProcessById($id)
while (-not $process.HasExited) { [HideAll]::Hide([uint32]$id); Start-Sleep -Milliseconds 30 }`
  const child = spawn('powershell', ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-EncodedCommand', Buffer.from(script, 'utf16le').toString('base64')], { stdio: 'ignore', windowsHide: true })
  child.unref()
  return child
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
if (!DIFFICULTIES.includes(difficulty) || !difficulty) throw new Error(`unknown difficulty: ${difficulty}`)
// --opponent-ai=native|universal|custom: the opponent's race is set by the map script, whatever the
// seed (the map depends on our UniversalAISwitch mod, ai/mods: its computer script plays every stock
// race), and it is played by the game's AI, by the universal AI (both sides ours), or by a custom AI.
// (The All Races AI mod does the same but needs its whole chain of mods.) 'switch' = native.
const opponentAi = option('opponent-ai', '')
// --observer: both players are computers' slots (the stock tactical AI then runs for ours too) and
// the API client observes player 1 and sees the whole map.
const observer = process.argv.includes('--observer')
const disabledTactics = disabledTacticOptions(process.argv.slice(2))
if (prebuilt && disabledTactics.mask !== 0) throw new Error('--disable-tactics cannot change a prebuilt map')
const installedViseTest = process.argv.includes('--installed-vise-test')
if (installedViseTest && process.argv.includes('--installed-vise')) throw new Error('Choose one installed ViseAI variant')
const expectedPackageGraph = option('expect-package-graph')
const expectedBaseMapHash = option('expect-base-map-sha256')
if (prebuilt && (expectedBaseMapHash !== undefined || expectedPackageGraph !== undefined)) {
  throw new Error('--expect-base-map-sha256 and --expect-package-graph apply to generated maps')
}
for (const hash of [expectedPackageGraph, expectedBaseMapHash]) {
  if (hash !== undefined && !/^[a-f0-9]{64}$/u.test(hash)) throw new Error('Expected a lowercase SHA-256 digest')
}
const capturePackages = process.argv.includes('--package-evidence') || Boolean(expectedPreflightFile) || expectedPackageGraph !== undefined || expectedBaseMapHash !== undefined
const installedVise = installedViseTest || process.argv.includes('--installed-vise')
if (macroLiveOrdersLog !== undefined && (!path.isAbsolute(macroLiveOrdersLog) || !macroProfile?.alerts?.apm ||
    !process.argv.includes('--macro-order-trace') || macroReset || names.length !== 1)) {
  throw new Error('--macro-live-orders-log needs an absolute log path, one match, macro order tracing and a live profile with APM')
}
if (macroReset && (!macroProfile || !installedVise || !observer || !sharedMap || names.length !== 1 || replay || pauseSecond > 0)) {
  throw new Error('--macro-reset-check needs one installed ViseAI observer diagnostic with --macro-live, --shared-map and --pause=0')
}
const packageArchive = option('archive-packages')
if (packageArchive !== undefined && (!installedVise || !path.isAbsolute(packageArchive))) {
  throw new Error('--archive-packages requires an absolute directory and an installed ViseAI package')
}
if (installedVise && !observer) throw new Error('--installed-vise requires --observer')
const AI_SWITCH = 'file:Mods/crossover-library/tools/ai/mods/UniversalAISwitch.SC2Mod'
const VISE_TEST = 'file:Mods/crossover-library/tools/ai/mods/ViseAITest.SC2Mod'
const VISE_RELEASE = 'file:Mods/crossover-library/mods/ViseAI.SC2Mod'
const gameRoot = process.env.MODKITX_SC2_ROOT ? path.resolve(process.env.MODKITX_SC2_ROOT) : path.resolve(here, '../../../../..')
const opponentMode = { switch: 1, native: 1, universal: 2, custom: 3 }[opponentAi] ?? (observer ? 1 : undefined)
const stockOpponentOverlay = process.argv.includes(STOCK_OPPONENT_OVERLAY_FLAG)
if (stockOpponentOverlay && (!installedVise || installedViseTest || prebuilt || !toEnd || opponentMode !== 1 ||
    process.argv.includes('--dummy') || (opponent !== 'same' && !Object.hasOwn(RACE_IDS, opponent)))) {
  throw new Error('--stock-opponent-overlay requires an ordinary generated ViseAI match against a stock opponent')
}
const opponentArgs = faction => {
  const race = oppFaction?.race || RACE_IDS[opponent === 'same' ? faction.apiRace : opponent] || ''
  const set = opponentMode ? ['--opponent-set', `--opponent-mode=${opponentMode}`] : []
  if (installedVise) set.push(installedViseTest ? '--installed-vise-test' : '--installed-vise')
  else if (opponentMode) set.push(`--dep=${AI_SWITCH}`)
  if (stockOpponentOverlay) set.push('--dep=' + STOCK_OPPONENT_OVERLAY_REF)
  if (disabledTactics.mask !== 0) set.push('--disable-tactics=' + disabledTactics.names.join(','))
  if (observer) set.push('--observer', `--p1-race=${RACE_IDS[faction.apiRace] ?? ''}`)
  return [`--opponent-race=${race}`, `--opponent-difficulty=${DIFFICULTIES.indexOf(difficulty)}`, ...set]
}
const openingGoals = option('opening-goals')
if (openingGoals !== undefined && (!installedVise || prebuilt || names.length !== 1 ||
    !['Terran', 'Protoss', 'Zerg'].includes(names[0]))) {
  throw new Error('--opening-goals needs one stock faction on a generated ViseAI map')
}
const diagnosticArgs = ['probe', 'dummy-army', 'dummy-guard-window', 'air-contact-budget'].flatMap(name => {
  const value = option(name, '')
  return value === '' ? [] : [`--${name}=${value}`]
})
if (openingGoals !== undefined) diagnosticArgs.push(`--opening-goals=${openingGoals}`)
const macroOrderTrace = process.argv.includes('--macro-order-trace')
const armyMixTrace = process.argv.includes('--army-mix-trace')
const armyAimTrace = process.argv.includes('--army-aim-trace')
const executionProof = process.argv.includes(VISE_EXECUTION_FLAG)
if ((armyMixTrace || armyAimTrace) && (!installedVise || prebuilt || !toEnd)) {
  throw new Error('Army tracing requires a generated ViseAI match to the end')
}
if (executionProof && (!installedVise || installedViseTest || prebuilt || !toEnd)) {
  throw new Error(VISE_EXECUTION_FLAG + ' requires a generated ordinary ViseAI match to the end')
}
const traceArgs = [...(macroOrderTrace ? ['--macro-order-trace'] : []), ...(armyMixTrace ? ['--army-mix-trace'] : []),
  ...(armyAimTrace ? ['--army-aim-trace'] : []), ...(executionProof ? [VISE_EXECUTION_FLAG] : [])]
if (macroOrderTrace && (!installedVise || prebuilt)) throw new Error('--macro-order-trace requires a generated map with installed ViseAI')
const buildMap = (name, out) => new Promise((resolve, reject) => {
  const faction = known[name]
  const child = spawn(process.execPath, [path.join(here, 'build-port-check-map.mjs'), baseMap, out, ...(faction.race ? [`--race=${faction.race}`] : []), ...[...new Set([...faction.deps, ...(oppFaction?.deps ?? [])])].map(dep => `--dep=${dep}`), ...[...new Set([...faction.libs, ...(oppFaction?.libs ?? [])])].map(lib => `--lib=${lib}`), `--seconds=${economySeconds}`, ...opponentArgs(faction), ...(toEnd ? ['--to-end'] : []), ...diagnosticArgs,
    // --scenario=H1..J5: a test topology (Scenarios.galaxy); --dummy: a passive, invulnerable opponent (TECH_COVERAGE_TESTS.md).
    ...(option('scenario', '') !== '' ? [`--scenario=${option('scenario', '')}`] : []), ...(process.argv.includes('--dummy') ? ['--dummy'] : []),
    ...(sharedMap ? ['--no-script-sidecar'] : []),
    ...traceArgs,
    ...(option('grant', '') !== '' ? [`--grant=${option('grant', '')}`] : [])], { stdio: ['ignore', 'pipe', 'pipe'] })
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
  const directory = path.join(output, name), map = sharedMap ?? path.join(output, `PortCheck-${name}.SC2Map`)
  mkdirSync(directory, { recursive: true })
  const report = { faction: name, map, race: known[name].apiRace, modRace: known[name].race, port: firstPort + slot, started: new Date().toISOString(), status: 'building the map', samples: [], published: {}, values: [] }
  // A reader holding report.json open makes the rename fail on Windows (EPERM): that must not end
  // the game - the next save writes it again (seen: two games of a run lost to a watcher's reads).
  const save = () => { const target = path.join(directory, 'report.json'); try { writeFileSync(`${target}.pending`, JSON.stringify(report, null, 1)); renameSync(`${target}.pending`, target) } catch (error) { report.saveFailures = (report.saveFailures ?? 0) + 1 } }
  if (expectedBaseBuild !== undefined) report.expectedBaseBuild = expectedBaseBuild
  if (macroProfileSha256) report.macroProfileSha256 = macroProfileSha256
  let api
  const faction = known[name]
  const opponentRace = oppFaction?.apiRace ?? (opponent === 'same' ? report.race : opponent)
  const actualOpponentMode = process.argv.includes('--dummy') ? 2 : opponentMode
  const plannedMatch = {
    seed: seedOf(name), baseMap, seconds: economySeconds, toEnd, baseMapSha256: null,
    rules: {
      ...(actualOpponentMode === undefined ? {} : { opponentMode: actualOpponentMode }),
      dummy: process.argv.includes('--dummy'),
      grant: option('grant', '0:0:0'),
      scenario: option('scenario', ''),
      disabledTactics: disabledTactics.names,
      ...(airContactBudget && { airContactBudget }),
    },
    controller: installedViseTest ? 'installed ViseAITest' : installedVise ? 'installed ViseAI' : 'embedded port check',
    buildArguments: [...opponentArgs(faction), ...diagnosticArgs, ...traceArgs],
  }
  try {
    if (macroProfile && (name !== macroProfile.faction || opponentRace !== macroProfile.opponent || !observer)) {
      throw new Error('--macro-live needs an observer and the faction pair in its profile')
    }
    if (prebuilt && existsSync(map)) report.build = 'prebuilt'
    else {
      plannedMatch.baseMapSha256 = hashFile(baseMap)
      if (expectedBaseMapHash !== undefined && plannedMatch.baseMapSha256 !== expectedBaseMapHash) {
        throw new Error('Base map changed from the planned round')
      }
      report.build = await buildMap(name, map)
      if (sharedMap) {
        const { dependencies, fixtureCatalogXml } = JSON.parse(report.build)
        report.mapRecipe = { script: await readMapScript(map), dependencies, fixtureCatalogXml }
      }
      if (plannedMatch.baseMapSha256 !== hashFile(baseMap)) {
        throw new Error('Base map changed while building the diagnostic map')
      }
    }
    report.mapSha256 = hashFile(map)
    report.opponent = { race: opponentRace, difficulty }
    const preparedMatch = report.build === 'prebuilt' && installedVise && !installedViseTest && toEnd &&
      (expectedPreflight !== null || (buildOnly && capturePackages))
    const preparedDiagnostic = report.build === 'prebuilt' && expectedPreflight !== null &&
      Boolean(plannedMatch.rules.scenario || expectedPreflight.match?.rules)
    const pinnedPrebuilt = preparedMatch || preparedDiagnostic
    if (pinnedPrebuilt) {
      plannedMatch.baseMapSha256 = hashFile(baseMap)
      if (expectedPreflight !== null && (expectedPreflight.faction !== name ||
          expectedPreflight.opponent?.race !== opponentRace || expectedPreflight.opponent?.difficulty !== difficulty ||
          !isDeepStrictEqual(plannedMatch, expectedPreflight.match))) {
        throw new Error('Requested match differs from the prepared round')
      }
    }
    if (preparedMatch || expectedPackageGraph !== undefined && installedVise && toEnd) {
      verifyMatchMapRules(await readMapScript(map), {
        race: faction.race ?? '', lobbyRace: RACE_IDS[faction.apiRace],
        opponentRace: RACE_IDS[opponentRace], difficulty: DIFFICULTIES.indexOf(difficulty),
      })
      if (await fingerprintMapLayout(map) !== await fingerprintMapLayout(baseMap)) {
        throw new Error('Prepared map layout differs from its base map')
      }
    }
    report.match = report.build !== 'prebuilt' || pinnedPrebuilt ? plannedMatch : {
      ...plannedMatch, baseMapSha256: null, rules: null, controller: null, buildArguments: null,
    }
    if (buildOnly && packageArchive === undefined && !capturePackages) { report.status = 'built'; return { name, status: report.status, stage: null, failed: [] } }
    report.status = buildOnly ? 'archiving packages' : 'launching'; save()
    if (capturePackages || packageArchive !== undefined || installedViseTest || installedVise && report.build !== 'prebuilt') {
      report.packageEvidence = { before: await fingerprintMapPackages(gameRoot, map) }
      if (expectedPreflightFile) requirePreparedPackages(expectedPreflight, report.mapSha256, report.packageEvidence.before)
      if (expectedPackageGraph !== undefined && createHash('sha256').update(JSON.stringify(report.packageEvidence.before)).digest('hex') !== expectedPackageGraph) {
        throw new Error('Package graph differs from the planned round')
      }
      if (capturePackages && report.packageEvidence.before.errors.length > 0) {
        throw new Error('Cannot read the dependency chain: ' + report.packageEvidence.before.errors.join('; '))
      }
      const { roots, packages } = report.packageEvidence.before
      if (installedViseTest && (!roots.includes(VISE_TEST) || !packages.some(item => item.reference === VISE_TEST) ||
          roots.includes(VISE_RELEASE) || packages.some(item => item.reference === VISE_RELEASE))) {
        throw new Error('Expected ViseAITest as the map AI dependency without the release package')
      }
      if (packageArchive !== undefined) {
        await archiveMapPackages(gameRoot, map, packageArchive, report.packageEvidence.before)
        report.packageEvidence.archiveRoot = path.resolve(packageArchive)
      }
      save()
    }
    const recheckMap = pinnedPrebuilt || expectedPackageGraph !== undefined || (buildOnly && report.packageEvidence)
    if (recheckMap && (hashFile(map) !== report.mapSha256 ||
        (plannedMatch.baseMapSha256 !== null && hashFile(baseMap) !== plannedMatch.baseMapSha256))) {
      throw new Error('Prepared map or base map changed during preflight')
    }
    if (buildOnly) { report.status = 'built'; return { name, status: report.status, stage: null, failed: [] } }
    if (macroLiveOrdersLog) {
      const existing = await readFile(macroLiveOrdersLog).catch(error => {
        if (error.code !== 'ENOENT') throw error
        return null
      })
      if (existing?.length) throw new Error('The live macro log must be absent or empty before launch')
      report.macroLiveOrdersLog = macroLiveOrdersLog
    }
    const monitor = macroProfile && !macroReset ? createMacroLiveMonitor(macroProfile) : undefined
    if (hide) startHideWatcher(report.port)
    api = await Sc2Api.launch({ port: report.port, width: WINDOW.width, height: WINDOW.height, tempDir: path.join(directory, 'client'), triggerDebug: true, startupTimeoutMs: 300_000, locale: option('locale') })
    report.launch = api.log.find(entry => entry.launched)
    if (report.packageEvidence || expectedBaseBuild !== undefined) {
      try {
        const { ping } = await api.request({ ping: {} })
        report.engineVersion = ping ?? null
      } catch (error) {
        report.engineVersionError = error.message
      }
    }
    verifySc2BaseBuild(report.engineVersion?.baseBuild, expectedBaseBuild)
    report.window = await placeWindow(report.launch.pid, slot)
    report.status = 'loading the map'; save()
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
    // Who is who in the window, the score screen and the replay: without names the two players read as "Computer 1" and "Player 2".
    {
      const send = api.request.bind(api)
      // The game's own names of the levels, not the API's: 'Hard' there is 'Harder' in game, 7 is the campaign's Brutal.
      const LEVELS = ['', 'VeryEasy', 'Easy', 'Medium', 'Hard', 'Harder', 'VeryHard', 'Expert', 'CheatVision', 'CheatMoney', 'CheatInsane']
      const names = ['ViseAI', `${LEVELS[DIFFICULTIES.indexOf(difficulty)]}AI`]
      api.request = request => {
        if (request?.createGame?.playerSetup) return send({ ...request, createGame: { ...request.createGame,
          playerSetup: request.createGame.playerSetup.map((player, index) => player.type === 'Computer' ? { ...player, playerName: names[index] } : player) } })
        if (request?.joinGame && !observer) return send({ ...request, joinGame: { ...request.joinGame, playerName: names[0] } })
        return send(request)
      }
    }
    await api.start(map, { race: report.race, opponentRace, difficulty, width: WINDOW.width, height: WINDOW.height, randomSeed: seedOf(name), disableFog: false, render: watch === 0,
      ...(observer ? { computerPlayers: [{ race: report.race, difficulty }, { race: opponentRace, difficulty }], observedPlayerId: 1 } : {}) })
    report.window = hide ? await hideWindow(report.launch.pid) : watch > 0 ? await frontWindow(report.launch.pid) : await placeWindow(report.launch.pid, slot)
    report.match.lobbyPlayers = api.gameInfo?.playerInfo ?? []
    report.playerId = api.observedPlayerId ?? api.playerId
    report.observer = observer
    report.status = 'running'; save()
    const updateMacro = !monitor || !macroLiveOrdersLog ? monitor : async (current, sample, owned) => {
      let trace = []
      try {
        const contents = await readFile(macroLiveOrdersLog, 'utf8')
        trace = parseMacroOrderTrace(contents.slice(0, contents.lastIndexOf('\n') + 1), current.playerId)
        delete current.macroLiveOrdersLogError
      } catch (error) {
        current.macroLiveOrdersLogError = error.code === 'ENOENT' ? 'Waiting for the live macro log' : error.message
      }
      return monitor(current, sample, owned, trace)
    }
    if (macroReset) {
      report.status = 'checking macro reset'; save()
      report.macroReset = await checkMacroReset(api, macroProfile, { allowanceLoops: 16 * economySeconds })
      report.status = report.macroReset.status === 'match' ? 'completed' : 'macro reset unverified'
    } else await playGame(api, report, { save, pauseSecond, economySeconds, frameMinutes, toEnd, watch, updateMacro, macroAlerts: macroProfile?.alerts, replayPath: replay ? path.join(directory, 'game.SC2Replay') : undefined, frameDir: directory, framePath: path.join(directory, 'pause.png'), hold: async held => {
      paused.add(name)
      summary.games[name] = { pausedAtSecond: held.pausedAtSecond, frame: held.frame, last: held.samples.at(-1) }
      saveSummary()
      return gate
    } })
  } catch (error) {
    report.failedPhase = report.progress?.phase ?? report.status
    report.status = 'error'
    report.error = String(error.stack ?? error).slice(0, 2000)
    summary.games[name] = { error: report.error.slice(0, 300) }
    saveSummary()
  } finally {
    report.finished = new Date().toISOString()
    if (api) { report.apiLog = api.log.slice(-12); await api.close().catch(() => {}) }
    if (!buildOnly && report.packageEvidence) {
      const { before } = report.packageEvidence
      const after = await fingerprintMapPackages(gameRoot, map)
      const mapAfter = await readFile(map).catch(() => null)
      report.packageEvidence.after = after
      report.packageEvidence.consistent = mapAfter !== null &&
        createHash('sha256').update(mapAfter).digest('hex') === report.mapSha256 &&
        before.errors.length === 0 && after.errors.length === 0 &&
        JSON.stringify(before) === JSON.stringify(after)
    }
    save()
  }
  return { name, status: report.status, stage: report.published[199] ?? null, failed: (report.checks ?? []).filter(entry => !entry.pass).map(entry => entry.name) }
}
const releaseMap = sharedMap ? await lockWorkingMap(sharedMap, baseMap) : null
let results
try {
  results = await Promise.all(names.map((name, slot) => play(name, slot)))
} finally {
  await releaseMap?.()
}
console.log(JSON.stringify({ verdict: verdict ?? 'no pause was reached', results }, null, 1))
process.exit(results.some(result => (macroReset && !['built', 'completed'].includes(result.status)) ||
  ((capturePackages || expectedBaseBuild !== undefined) && result.status === 'error')) ? 1 : 0)
