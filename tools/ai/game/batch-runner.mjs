// Runs several run-factions runs on this machine, a few at a time, each on its own ports.
// Started by remote-factions.mjs through the remote machine's job (job.cmd), not by hand.
//
//   node batch-runner.mjs <jobs.json> [--parallel=3]
//
// jobs.json: [{ "dir": "<absolute run dir>", "base": "<base map>", "factions": "Zerg,Protoss", "args": [...], "prebuilt": false }]
// Each run builds its maps here from the base map (run-factions, the bundled builder) or plays the
// maps already in its dir (prebuilt); its output goes to <dir>.log. Run i
// gets ports from 6420 + 20 * i (a run-factions run takes one port per faction from its first).
import { spawn } from 'node:child_process'
import { readFileSync, openSync, closeSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const [file] = process.argv.slice(2).filter(argument => !argument.startsWith('--'))
const parallel = Number(process.argv.slice(2).find(argument => argument.startsWith('--parallel='))?.slice(11) ?? '3')
const jobs = JSON.parse(readFileSync(file, 'utf8'))
const stamp = () => new Date().toISOString().slice(11, 19)

function run(job, index) {
  return new Promise(resolve => {
    const out = openSync(`${job.dir}.log`, 'w')
    const args = [path.join(here, 'run-factions.mjs'), job.dir, job.base ?? path.join(job.dir, 'base.SC2Map'), job.factions,
      ...job.args.filter(argument => !argument.startsWith('--port=')), `--port=${6420 + 20 * index}`, ...(job.prebuilt === false ? [] : ['--prebuilt'])]
    console.log(`[${stamp()}] start ${path.basename(job.dir)}: ${job.factions} ${job.args.join(' ')}`)
    const child = spawn(process.execPath, args, { stdio: ['ignore', out, out] })
    child.on('exit', code => {
      closeSync(out)
      console.log(`[${stamp()}] done ${path.basename(job.dir)} (exit ${code})`)
      resolve(code)
    })
  })
}

let next = 0
const workers = Array.from({ length: Math.min(parallel, jobs.length) }, async () => {
  while (next < jobs.length) {
    const index = next
    next += 1
    await run(jobs[index], index)
  }
})
await Promise.all(workers)
console.log(`[${stamp()}] all ${jobs.length} runs done`)
