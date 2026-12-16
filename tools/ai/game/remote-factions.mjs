// Plays run-factions games on another machine over SSH and brings the results back.
//
//   node remote-factions.mjs <absolute local output dir> <base.SC2Map> <faction>[,<faction>...] [run-factions options]
//   node remote-factions.mjs --batch=<batch.json>
//     [--host=pc2] [--remote=C:/sc2-ai-runner] [--parallel=3] [--poll=20]
//
// A batch is several runs in one job, played there --parallel at a time (each on its own ports):
//   { "base": "<base.SC2Map>", "args": [options for every run],
//     "runs": [{ "out": "<absolute local output dir>", "factions": "Zerg", "args": ["--seed=Zerg:4"], "prebuilt": false }] }
// A run's "prebuilt": true plays the maps already in its output dir (copied from an older run, to
// compare versions) instead of building them; on the command line that is --prebuilt.
//
// The maps are built here (the build needs the modkit), copied to <remote>/runs/<name of the output
// dir>, and played there (batch-runner.mjs, run-factions --prebuilt). StarCraft II needs a desktop,
// which an SSH session has not: the remote machine runs <remote>/job.cmd through its scheduled task
// "sc2ai-runner" (interactive, the logged-on user's session; see run.bat there), which marks
// job.running while it runs and job.done after. One job at a time, so a batch is the way to use
// the machine fully. When the job is done each run's files (reports, frames, replays; not the maps
// or the client folders) come back into its local output dir. Pass --hide to keep the windows off
// the remote screen.
//
// Set up once on the remote machine: <remote>/tools/sc2api (sc2api.mjs, proto, node_modules),
// <remote>/run.bat and the task (both made 14.11.2026 on pc2); this script copies the runner itself
// (run-factions.mjs, port-check-lib.mjs, batch-runner.mjs, factions.json) every time.
import { execFileSync, spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { MODKIT_ROOT } from '../workspace.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const args = process.argv.slice(2)
const own = ['host', 'remote', 'poll', 'parallel', 'batch']
const option = (name, fallback) => args.find(argument => argument.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback
const host = option('host', 'pc2'), remote = option('remote', 'C:/sc2-ai-runner'), pollSeconds = Number(option('poll', '20'))
const parallel = Number(option('parallel', '3'))
const SSH = ['-o', 'BatchMode=yes', '-o', 'LogLevel=ERROR', '-o', 'ConnectTimeout=15']
// The connection (over a VPN) drops now and then ("Connection reset by peer" lost a whole batch):
// every remote step is tried up to five times, half a minute apart.
function exec(file, list, options = {}) {
  for (let attempt = 1; ; attempt += 1) {
    try { return execFileSync(file, list, { encoding: 'utf8', ...options }) } catch (error) {
      if (attempt >= 5) throw error
      console.log(`[${new Date().toISOString().slice(11, 19)}] ${file} failed (${String(error.stderr ?? error.message).trim().split('\n').at(-1)}); again in 30 s`)
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 30_000)
    }
  }
}
const ssh = command => exec('ssh', [...SSH, host, command])
const win = text => text.replaceAll('/', '\\')
const sleep = seconds => new Promise(resolve => setTimeout(resolve, seconds * 1000))
const log = text => console.log(`[${new Date().toISOString().slice(11, 19)}] ${text}`)

// The runs: a batch file, or one run from the command line.
let base, runs
if (option('batch', '') !== '') {
  const batch = JSON.parse(readFileSync(option('batch', ''), 'utf8'))
  base = batch.base
  runs = batch.runs.map(run => ({ out: run.out, factions: run.factions, args: [...(batch.args ?? []), ...(run.args ?? [])], prebuilt: run.prebuilt === true }))
} else {
  const passed = args.filter(argument => !own.some(name => argument.startsWith(`--${name}=`)))
  const [output, baseMap, list] = passed.filter(argument => !argument.startsWith('--'))
  base = baseMap
  runs = [{ out: output, factions: list, args: passed.filter(argument => argument.startsWith('--') && argument !== '--prebuilt' && argument !== '--build-only'), prebuilt: args.includes('--prebuilt') }]
}
for (const run of runs) if (!run.out || !run.factions || !path.isAbsolute(run.out)) throw new Error('usage: remote-factions.mjs ABSOLUTE_OUTPUT BASE_MAP faction[,faction...] [options] | --batch=batch.json')
const names = runs.map(run => path.basename(run.out))
if (new Set(names).size !== names.length) throw new Error('two runs have output dirs of the same name')

// Busy: another job still runs there.
if (ssh(`if exist ${win(remote)}\\job.running (echo busy) else (echo free)`).trim() === 'busy') throw new Error(`${host} is running another job (${remote}/job.running)`)

// 1. The sources and the map builder, there. The maps are built there (a map is 11 MB and only its
// script differs: 36 maps over the VPN broke off again and again; the sources are 1.6 MB). The
// builder imports the modkit, which the remote machine has not: it goes as one bundle (esbuild),
// which builds the same map byte for byte (checked 14.11.2026 by sha256).
const tools = path.resolve(here, '..', '..')
const stage = path.join(tmpdir(), 'universal-ai-remote-stage')
rmSync(stage, { recursive: true, force: true })
mkdirSync(path.join(stage, 'ai', 'game'), { recursive: true })
for (const name of readdirSync(path.join(tools, 'ai'))) if (name.endsWith('.galaxy') || name === 'race-config.json') copyFileSync(path.join(tools, 'ai', name), path.join(stage, 'ai', name))
// The race modules (races/<race>/units, .../strategy) and the universal tactics scripts.
for (const dir of ['races', 'tactics']) for (const name of readdirSync(path.join(tools, 'ai', dir), { recursive: true })) {
  if (!String(name).endsWith('.galaxy')) continue
  mkdirSync(path.dirname(path.join(stage, 'ai', dir, String(name))), { recursive: true })
  copyFileSync(path.join(tools, 'ai', dir, String(name)), path.join(stage, 'ai', dir, String(name)))
}
for (const name of ['PortCheckPrelude.galaxy', 'PortCheckMap.galaxy', 'run-factions.mjs', 'port-check-lib.mjs', 'batch-runner.mjs', 'factions.json', 'seed-races.mjs']) copyFileSync(path.join(here, name), path.join(stage, 'ai', 'game', name))
const entry = path.join(stage, 'builder-entry.mjs')
writeFileSync(entry, readFileSync(path.join(here, 'build-port-check-map.mjs'), 'utf8'))
copyFileSync(path.join(here, 'race-config.mjs'), path.join(stage, 'race-config.mjs'))
writeFileSync(path.join(stage, 'port-check-archive.mjs'), readFileSync(path.join(here, 'port-check-archive.mjs'), 'utf8')
  .replace(/^import \{ modkit \} from .*$/mu, '').replace(/^const (\{.*\}) = await import\(modkit\('([^']+)'\)\)$/gmu, `import $1 from '${MODKIT_ROOT}/$2'`))
const esbuild = readdirSync(`${MODKIT_ROOT}/node_modules/.pnpm`).filter(name => name.startsWith('esbuild@')).map(name => `${MODKIT_ROOT}/node_modules/.pnpm/${name}/node_modules/esbuild/bin/esbuild`)[0]
const bundled = spawnSync(process.execPath, [esbuild, entry, '--bundle', '--platform=node', '--format=esm', `--outfile=${path.join(stage, 'ai', 'game', 'build-port-check-map.mjs')}`, '--log-level=warning'], { encoding: 'utf8' })
if (bundled.status !== 0) throw new Error(`bundling the map builder failed: ${bundled.stderr}`)
log(`copying the sources and the builder to ${host}`)
exec('sh', ['-c', `tar -cf - -C "${stage}" ai | ssh ${SSH.join(' ')} ${host} "tar -xf - -C ${remote}/tools"`])
// The base map, once (by its name).
const remoteBase = `${remote}/maps/${path.basename(base)}`
if (ssh(`if exist "${win(remoteBase)}" (echo there) else (echo missing)`).trim() !== 'there') {
  log(`copying the base map ${path.basename(base)}`)
  ssh(`if not exist "${win(remote)}\\maps" mkdir "${win(remote)}\\maps"`)
  exec('scp', ['-q', ...SSH, base, `${host}:${remoteBase}`])
}
for (const run of runs) {
  mkdirSync(run.out, { recursive: true })
  run.remote = `${remote}/runs/${path.basename(run.out)}`
  ssh(`(if exist "${win(run.remote)}" rmdir /s /q "${win(run.remote)}") & mkdir "${win(run.remote)}"`)
  // A prebuilt run: its maps go as they are.
  if (run.prebuilt) {
    run.maps = readdirSync(run.out).filter(file => /^PortCheck-.*\.SC2Map$/u.test(file))
    if (run.maps.length === 0) throw new Error(`no maps in ${run.out}`)
    exec('scp', ['-q', ...SSH, ...run.maps.map(file => path.join(run.out, file)), `${host}:${run.remote}/`])
  }
}

// 2. The job: the batch runner over the runs (each builds its maps there unless prebuilt).
const jobs = runs.map(run => ({ dir: run.remote, base: remoteBase, factions: run.factions, args: run.args, prebuilt: run.prebuilt }))
const jobsFile = path.join(runs[0].out, 'jobs.json'), jobFile = path.join(runs[0].out, 'job.cmd')
writeFileSync(jobsFile, JSON.stringify(jobs, null, 1))
writeFileSync(jobFile, `node tools/ai/game/batch-runner.mjs ${remote}/jobs.json --parallel=${parallel}\r\n`)
exec('scp', ['-q', ...SSH, jobsFile, `${host}:${remote}/jobs.json`])
exec('scp', ['-q', ...SSH, jobFile, `${host}:${remote}/job.cmd`])
ssh(`del /q ${win(remote)}\\job.done 2>nul & schtasks /Run /TN sc2ai-runner`)
log(`started on ${host}: ${runs.length} runs, ${parallel} at a time`)

// 4. Wait for it.
const started = Date.now()
for (;;) {
  await sleep(pollSeconds)
  const state = ssh(`if exist ${win(remote)}\\job.done (echo done) else if exist ${win(remote)}\\job.running (echo running) else (echo waiting)`).trim()
  if (state === 'done') break
  if (state === 'waiting' && Date.now() - started > 120_000) throw new Error(`the job did not start on ${host} (is the user logged on? the task runs in that session)`)
}
log(`done after ${Math.round((Date.now() - started) / 60000)} min; bringing the results back`)

// 5. The results, here (not the maps, not the client folders).
for (const run of runs) {
  exec('sh', ['-c', `ssh ${SSH.join(' ')} ${host} "tar -cf - -C ${run.remote} --exclude=*.SC2Map --exclude=client ." | tar -xf - -m -C "${run.out}"`])
  writeFileSync(path.join(run.out, 'remote-run.log'), ssh(`type "${win(run.remote)}.log"`))
  const summary = ssh(`type "${win(run.remote)}.log"`).match(/"results": \[[\s\S]*\]/u)?.[0] ?? '(no summary)'
  log(`${path.basename(run.out)}: ${summary.replace(/\s+/gu, ' ').slice(0, 300)}`)
}
writeFileSync(path.join(runs[0].out, 'remote-job.log'), ssh(`type ${win(remote)}\\job.log`))
