// Recheck the pinned first Amphion batch, run it sequentially or verify saved results.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { fingerprintMapLayout, fingerprintMapPackages, requirePreparedPackages } from './package-fingerprints.mjs'
import { packPortCheckMap } from './port-check-archive.mjs'
import { loadStockOpponentAudit } from './stock-opponent-evidence.mjs'
import { verifyViseExecutionMap, VISE_EXECUTION_FLAG } from './vise-execution.mjs'

const medium = 'Terran-Medium'
const diagnostics = ['C1Battle', 'C2Battle', 'C6GuardGap']
const cases = [medium, ...diagnostics]
const runner = fileURLToPath(new URL('./run-factions.mjs', import.meta.url))
const matrix = fileURLToPath(new URL('./score-match-matrix.mjs', import.meta.url))
const airVerifier = fileURLToPath(new URL('./verify-air-battle.mjs', import.meta.url))
const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const readJson = async file => JSON.parse((await readFile(file, 'utf8')).replace(/^\uFEFF/u, ''))
const [root, mode, one, ...extra] = process.argv.slice(2)
assert.ok(root && path.isAbsolute(root) && ['--check-only', '--run', '--verify'].includes(mode) &&
  (one === undefined || cases.includes(one)) && extra.length === 0,
'Usage: node run-initial-amphion.mjs ABS_STRICT_ROOT --check-only|--run|--verify [Terran-Medium|C1Battle|C2Battle|C6GuardGap]')

const queueFile = path.join(root, 'queue-98745-stock-audited.json')
const queue = await readJson(queueFile)
const plan = queue.plans.find(plan => plan.id === medium)
assert.ok(plan?.matches.length === 1 && queue.requireViseExecution, 'Missing strict Terran Medium plan')
assert.ok(path.isAbsolute(queue.runtime) && path.isAbsolute(queue.workingMap))
const [round] = plan.matches
const audit = loadStockOpponentAudit(queue, path.dirname(queueFile))
assert.equal(audit.get(round.packageGraphSha256)?.status, 'verified', 'Medium opponent is not audited as stock')
assert.equal(queue.expectedBaseBuild, 98745)
const executable = path.join(queue.runtime, 'Versions', 'Base98745', 'SC2_x64.exe')
assert.equal(sha(await readFile(executable)), '2400f6a90e082320238c01c9f812649366b6597ea528cd4c79372eade5fd5aa8',
  'SC2 executable differs from the prepared client')

const cache = new Map()
let baseLayout
async function prepare(id) {
  const ladder = id === medium
  const source = path.join(root, ladder ? 'preflight-execution' : 'preflight', id, 'Terran', 'report.json')
  const preflight = await readJson(source)
  const { match, opponent, mapRecipe } = preflight
  assert.equal(preflight.status, 'built')
  assert.equal(preflight.faction, 'Terran')
  assert.equal(preflight.map, queue.workingMap)
  assert.equal(preflight.expectedBaseBuild, queue.expectedBaseBuild)
  assert.equal(opponent.difficulty, 'Medium')
  assert.equal(match.seed, 5)
  assert.equal(match.controller, 'installed ViseAI')
  assert.equal(match.toEnd, ladder)
  assert.deepEqual(match.rules, {
    opponentMode: ladder ? 1 : 2, dummy: false, grant: '0:0:0', scenario: ladder ? '' : id, disabledTactics: [],
  })
  assert.equal(opponent.race, ladder ? 'Protoss' : 'Terran')
  assert.equal(match.seconds, ladder ? 3600 : 150)
  assert.equal(path.resolve(match.baseMap), path.resolve(round.map))
  assert.equal(sha(await readFile(match.baseMap)), round.mapSha256)
  assert.equal(match.baseMapSha256, round.mapSha256)
  const { bytes } = await packPortCheckMap(match.baseMap, mapRecipe)
  if (ladder) verifyViseExecutionMap(mapRecipe.script, mapRecipe.fixtureCatalogXml)
  baseLayout ??= await fingerprintMapLayout(match.baseMap)
  assert.equal(await fingerprintMapLayout(bytes), baseLayout, 'Prepared map layout differs from Amphion')
  const mapSha256 = sha(bytes)
  const graph = await fingerprintMapPackages(queue.runtime, bytes, cache)
  requirePreparedPackages(preflight, mapSha256, graph)
  assert.deepEqual(graph, queue.packageGraphs[round.packageGraphSha256], 'A first-batch graph differs from Terran Medium')

  let output, args
  if (ladder) {
    const [node, script, target, ...queued] = round.command
    assert.equal(node, 'node')
    assert.equal(path.resolve(script), path.resolve(runner))
    assert.ok(queued.includes(VISE_EXECUTION_FLAG) &&
      queued.includes('--expect-package-graph=' + round.packageGraphSha256))
    output = target
    args = queued
  } else {
    output = path.join(root, 'live', id)
    args = [match.baseMap, 'Terran', '--installed-vise', '--observer', '--opponent=Terran',
      '--opponent-ai=universal', '--difficulty=Medium', '--scenario=' + id, '--seed=5',
      '--seconds=150', '--pause=0', '--save-replay', '--package-evidence',
      '--expect-base-build=' + queue.expectedBaseBuild, '--expect-base-map-sha256=' + round.mapSha256,
      '--shared-map=' + queue.workingMap, '--expect-package-graph=' + round.packageGraphSha256]
  }
  const report = path.join(output, 'Terran', 'report.json')
  if (ladder) assert.equal(path.resolve(report), path.resolve(round.report))
  return { id, mapSha256, report, output, source, args: [runner, output, ...args, '--expect-preflight=' + source] }
}

const env = { ...process.env, MODKITX_SC2_ROOT: queue.runtime, PROBE_STEP: '16' }
const closeCode = child => new Promise((resolve, reject) => {
  child.once('error', reject)
  child.once('close', resolve)
})

async function verifySavedResults(id, inputs, args) {
  const reports = inputs.map(input => input.report)
  const missing = reports.filter(file => !existsSync(file))
  if (missing.length > 0) return { id, status: 'pending', reports, missing }
  const child = spawn(process.execPath, args, { env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
  let output = ''
  let errors = ''
  child.stdout.setEncoding('utf8').on('data', chunk => { output += chunk })
  child.stderr.setEncoding('utf8').on('data', chunk => { errors += chunk })
  const code = await closeCode(child)
  let result
  try {
    result = JSON.parse(output)
  } catch {
    return { id, status: 'invalid', reports, reason: (errors || output || 'Verifier produced no verdict').trim().slice(0, 1800) }
  }
  const passed = id === medium ? result.matrixPass === true : result.pass === true
  return { id, status: code === 0 && passed ? 'passed' : 'not-passed', reports, result }
}

const batch = []
const airPair = diagnostics.slice(0, 2)
const selected = one === undefined ? cases : mode === '--verify' && airPair.includes(one) ? airPair : [one]
for (const id of selected) batch.push(await prepare(id))
if (mode === '--check-only') {
  console.log(JSON.stringify({ status: 'ready', baseBuild: queue.expectedBaseBuild, workingMap: queue.workingMap,
    packageGraphSha256: round.packageGraphSha256, cases: batch.map(({ id, mapSha256, report }) => ({ id, mapSha256, report })) }, null, 2))
} else if (mode === '--run') {
  for (const { id, args, report, output } of batch) {
    assert.ok(!existsSync(output), 'Output already exists for ' + id + ': ' + output)
    const child = spawn(process.execPath, args, { env, stdio: 'inherit', windowsHide: true })
    const exitCode = await closeCode(child)
    assert.equal(exitCode, 0, 'Runner failed for ' + id + ': ' + report)
    const saved = await readJson(report)
    const expected = id === medium ? ['game over', 'still going at the longest it may run'] : ['completed', 'failed']
    assert.ok(saved.finished && saved.replay?.sha256 && expected.includes(saved.status),
      'Runner did not save a usable report and replay for ' + id + ': ' + report)
  }
} else {
  const results = []
  const ladder = batch.find(input => input.id === medium)
  if (ladder) results.push(await verifySavedResults(medium, [ladder], [matrix, queueFile, medium]))
  const air = batch.filter(input => airPair.includes(input.id))
  if (air.length > 0) {
    results.push(await verifySavedResults('C1Battle/C2Battle', air,
      [airVerifier, ...air.flatMap(input => [input.report, input.source])]))
  }
  const guard = batch.find(input => input.id === 'C6GuardGap')
  if (guard) results.push(await verifySavedResults(guard.id, [guard], [airVerifier, guard.report, guard.source]))
  const pass = results.every(result => result.status === 'passed')
  console.log(JSON.stringify({ pass, results }, null, 2))
  if (!pass) process.exitCode = 1
}
