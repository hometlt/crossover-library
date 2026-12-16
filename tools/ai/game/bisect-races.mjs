// Finds which race ids of a switch make a map lose its script: the switch (make-ai-switch.mjs, no engine) is built for a list of ids,
// a base map with it as the only added mod is played 60 s (vise-smoke.mjs --no-mod --dep=...), and a map that got no start units
// is a map whose script did not load. The list is halved until the ids that break it are left.
//
//   node bisect-races.mjs ABS_WORK_DIR id,id,id,... [--base=ABS_MAP]
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { SC2_ROOT } from '../workspace.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const [work, ids, ...rest] = process.argv.slice(2)
if (!work || !ids || !path.isAbsolute(work)) throw new Error('usage: bisect-races.mjs ABS_WORK_DIR id,id,... [--base=ABS_MAP]')
const base = rest.find(argument => argument.startsWith('--base='))?.slice(7) ?? path.join(SC2_ROOT, 'Maps/Amphion.SC2Map')
const modsDirectory = path.resolve(here, '..', 'mods', 'bisect')
let runs = 0
const fails = list => {
  runs += 1
  rmSync(path.join(modsDirectory, 'UniversalAISwitch.SC2Mod'), { recursive: true, force: true })
  mkdirSync(modsDirectory, { recursive: true })
  const made = spawnSync(process.execPath, [path.join(here, '..', 'mods', 'make-ai-switch.mjs'), modsDirectory, `--races=${list.join(',')}`], { encoding: 'utf8' })
  if (made.status !== 0) throw new Error(`switch build failed: ${made.stderr}`)
  const out = path.join(work, `run${runs}`)
  mkdirSync(out, { recursive: true })
  const played = spawnSync(process.execPath, [path.join(here, 'vise-smoke.mjs'), out, 'Terran', 'Protoss', '--no-mod', '--dep=file:Mods/crossover-library/tools/ai/mods/bisect/UniversalAISwitch.SC2Mod', '--seconds=60', `--port=${9600 + runs % 50}`, `--base=${base}`], { encoding: 'utf8' })
  const report = existsSync(path.join(out, 'report.json')) ? JSON.parse(readFileSync(path.join(out, 'report.json'), 'utf8')) : { samples: [] }
  const units = report.samples.at(-1)?.p1.units ?? -1
  console.log(`run ${runs}: ${list.length} ids [${list.slice(0, 4).join(',')}...] -> ${units > 0 ? 'loads' : 'NO UNITS'} (units ${units})`)
  return units <= 0
}
const find = list => {
  if (!fails(list)) return []
  if (list.length === 1) return list
  const half = list.length >> 1
  const left = find(list.slice(0, half)), right = find(list.slice(half))
  return left.length === 0 && right.length === 0 ? list : [...left, ...right]
}
const culprits = find(ids.split(',').filter(Boolean))
console.log(`CULPRITS: ${culprits.join(',') || '(none alone: only a combination or the size)'}`)
