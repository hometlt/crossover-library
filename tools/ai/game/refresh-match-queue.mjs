// Refresh dependency fingerprints without changing the installed packages or the shared map.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { collectOpeningCatalogs } from './build-opening-catalog.mjs'
import { fingerprintMapPackages } from './package-fingerprints.mjs'
import { packPortCheckMap } from './port-check-archive.mjs'
import { VISE_EXECUTION_FLAG } from './vise-execution.mjs'
import { loadStockOpponentAudit, stockOpponentOverlayAtEnd, STOCK_OPPONENT_OVERLAY_FLAG,
  STOCK_OPPONENT_OVERLAY_REF } from './stock-opponent-evidence.mjs'
import { auditStockOpponentGraph } from './audit-stock-opponent.mjs'

const sha = bytes => createHash('sha256').update(bytes).digest('hex')
const json = value => JSON.stringify(value, null, 2) + '\n'
const readJson = async file => JSON.parse((await readFile(file, 'utf8')).replace(/^\uFEFF/u, ''))
const hashGraph = graph => sha(JSON.stringify(graph))

async function inspectGraph(entry, previousGraphs, directory, runtime, cache) {
  const receipt = await readJson(path.resolve(directory, entry.packageSource))
  assert.equal(receipt.status, 'built', 'Expected a build-only receipt for ' + entry.packageSource)
  const previous = previousGraphs?.[entry.packageGraphSha256] ?? receipt.packageEvidence.before
  assert.equal(hashGraph(previous), entry.packageGraphSha256, 'Source receipt graph differs')
  const base = path.resolve(directory, receipt.match.baseMap)
  assert.equal(sha(await readFile(base)), receipt.match.baseMapSha256, 'Source receipt base map differs')
  const { bytes } = await packPortCheckMap(base, receipt.mapRecipe)
  assert.equal(sha(bytes), receipt.mapSha256, 'Source receipt map recipe differs')
  const graph = await fingerprintMapPackages(runtime, bytes, cache)
  assert.deepEqual(graph.errors, [], 'Cannot read the current dependency graph')
  assert.deepEqual(graph.roots, previous.roots, 'Source receipt map roots differ')
  const digest = hashGraph(graph)
  const previousHashes = new Map(previous.packages.map(item => [item.reference, item.sha256]))
  const changed = graph.packages.filter(item => previousHashes.get(item.reference) !== item.sha256)
    .map(item => item.reference)
  const currentRefs = new Set(graph.packages.map(item => item.reference))
  const removed = previous.packages.filter(item => !currentRefs.has(item.reference)).map(item => item.reference)
  return { graph, digest, changed, removed }
}

function refreshEntry(entry, planId, index, directory, liveRoot, digest, forceNewRound = false) {
  const oldFlag = '--expect-package-graph=' + entry.packageGraphSha256
  assert.equal(entry.command.filter(item => item === oldFlag).length, 1, 'Run command is missing its graph fingerprint')
  assert.equal(entry.command.filter(item => item.startsWith('--expect-package-graph=')).length, 1,
    'Run command has more than one graph fingerprint')
  assert.ok(path.isAbsolute(entry.command[2]), 'Expected an absolute output folder in the run command')
  const oldReport = path.resolve(directory, entry.report)
  const receipt = { ...entry, packageSource: path.resolve(directory, entry.packageSource), report: oldReport }
  if (!forceNewRound && entry.packageGraphSha256 === digest) return receipt
  const output = path.join(liveRoot, planId, String(index + 1))
  const relativeReport = path.relative(entry.command[2], oldReport)
  assert.ok(relativeReport && !path.isAbsolute(relativeReport) && !relativeReport.startsWith('..'),
    'Run report is outside the expected folder')
  const command = entry.command.map(item => item === oldFlag ? '--expect-package-graph=' + digest : item)
  command[2] = output
  const { opponentRace, difficulty, controller } = entry.review
  return { ...receipt, packageGraphSha256: digest, report: path.join(output, relativeReport),
    command, review: { opponentRace, difficulty, controller } }
}

export async function refreshMatchQueue(queue, directory, liveRoot) {
  assert.ok(path.isAbsolute(queue.runtime) && path.isAbsolute(queue.workingMap), 'Expected absolute runtime and working map paths')
  assert.ok(Number.isSafeInteger(queue.expectedBaseBuild) && queue.expectedBaseBuild > 0, 'Expected a pinned SC2 build')
  const packageGraphs = {}
  const inspected = new Map()
  const cache = new Map()
  const plans = []
  for (const plan of queue.plans) {
    assert.match(plan.id, /^[\w-]+$/u, 'Invalid plan id')
    const matches = []
    for (const [index, entry] of plan.matches.entries()) {
      assert.ok(entry.command.includes('--expect-base-build=' + queue.expectedBaseBuild), 'Run command has no queue build pin')
      assert.ok(entry.command.includes('--shared-map=' + queue.workingMap), 'Run command uses a different working map')
      const old = entry.packageGraphSha256
      if (!inspected.has(old)) {
        const inspection = await inspectGraph(entry, queue.packageGraphs, directory, queue.runtime, cache)
        inspected.set(old, inspection)
        packageGraphs[inspection.digest] = inspection.graph
      }
      const inspection = inspected.get(old)
      matches.push(refreshEntry(entry, plan.id, index, directory, liveRoot, inspection.digest))
    }
    plans.push({ ...plan, matches })
  }
  const dependencyChanges = [...inspected].filter(([old, current]) => old !== current.digest)
    .map(([previous, { digest: current, changed, removed }]) => ({ previous, current, changed, removed }))
  const { stockOpponentAudit, ...snapshot } = queue
  return { ...snapshot, plans, packageGraphs, dependencyChanges,
    ...(stockOpponentAudit && dependencyChanges.length === 0 && {
      stockOpponentAudit: { ...stockOpponentAudit, file: path.resolve(directory, stockOpponentAudit.file) },
    }) }
}

export async function queueStockOpponentOverlay(queue, directory, runtime, liveRoot, receipts) {
  assert.ok(path.isAbsolute(runtime), 'Expected an absolute runtime with the stock opponent overlay')
  const audit = loadStockOpponentAudit(queue, directory)
  const cache = new Map()
  const replacements = new Map()
  const overlay = STOCK_OPPONENT_OVERLAY_REF
  const baseline = queue.plans.find(plan => plan.id === 'Terran-Medium')?.matches[0]?.packageGraphSha256
  for (const source of receipts) {
    const file = path.resolve(source)
    const receipt = await readJson(file)
    const graph = receipt.packageEvidence?.before
    const { rules, buildArguments } = receipt.match ?? {}
    assert.ok(receipt.status === 'built' && receipt.expectedBaseBuild === queue.expectedBaseBuild &&
      receipt.match?.controller === 'installed ViseAI' && receipt.match.toEnd === true &&
      rules?.opponentMode === 1 && rules.dummy === false && rules.scenario === '' &&
      rules.grant === '0:0:0' && rules.disabledTactics?.length === 0 &&
      Array.isArray(buildArguments) && buildArguments.includes('--observer') &&
      buildArguments.includes('--dep=' + overlay) && (!queue.requireViseExecution || buildArguments.includes(VISE_EXECUTION_FLAG)),
    'Expected an ordinary stock opponent overlay preflight')
    assert.equal(graph.roots.filter(ref => ref === overlay).length, 1, 'Overlay must be one direct map dependency')
    assert.ok(stockOpponentOverlayAtEnd(graph.roots), 'Only pinned ViseAI may follow the stock opponent overlay')
    assert.equal(graph.packages.filter(pkg => pkg.reference === overlay).length, 1, 'Overlay must be one pinned package')
    assert.deepEqual(graph.errors, [])
    const original = {
      roots: graph.roots.filter(ref => ref !== overlay),
      packages: graph.packages.filter(pkg => pkg.reference !== overlay),
      errors: graph.errors,
    }
    const previous = hashGraph(original)
    const priorStatus = audit.get(previous)?.status
    assert.ok(priorStatus === 'changed' || priorStatus === 'unresolved',
      'Overlay preflight is not for an audited graph with changed or unresolved libraries')
    assert.deepEqual(original, queue.packageGraphs[previous], 'Overlay preflight changed another package or the dependency order')
    assert.ok(!replacements.has(previous), 'More than one preflight for the same original graph')
    const represented = queue.plans.some(plan => plan.faction === receipt.faction && plan.difficulty === receipt.opponent.difficulty &&
      plan.matches.some(entry => entry.packageGraphSha256 === previous && entry.seed === receipt.match.seed &&
        entry.mapSha256 === receipt.match.baseMapSha256 && entry.review.opponentRace === receipt.opponent.race))
    assert.ok(represented, 'Overlay preflight does not match a planned round')
    const current = hashGraph(graph)
    const inspection = await inspectGraph({ packageSource: file, packageGraphSha256: current }, { [current]: graph },
      directory, runtime, cache)
    assert.equal(inspection.digest, current, 'The runtime packages differ from the overlay preflight')
    if (priorStatus === 'unresolved') {
      assert.ok(baseline, 'Expected the stock opponent comparison group')
      const proof = await auditStockOpponentGraph(runtime, queue.packageGraphs[baseline], graph)
      assert.ok(proof.sameSources && proof.fullyProvided, 'The final overlay must supply the full stock script closure')
    }
    replacements.set(previous, { current, graph, file })
  }
  assert.ok(replacements.size > 0, 'At least one overlay preflight is required')
  const { stockOpponentAudit, ...snapshot } = queue
  const packageGraphs = { ...queue.packageGraphs }
  const changes = []
  for (const [previous, { current, graph }] of replacements) {
    delete packageGraphs[previous]
    packageGraphs[current] = graph
    changes.push({ previous, current, changed: [overlay], removed: [] })
  }
  const plans = queue.plans.map(plan => ({
    ...plan,
    ...(plan.openingCatalog && { openingCatalog: { ...plan.openingCatalog, file: path.resolve(directory, plan.openingCatalog.file) } }),
    matches: plan.matches.map((entry, index) => {
      const replacement = replacements.get(entry.packageGraphSha256)
      const round = refreshEntry(entry, plan.id, index, directory, liveRoot, replacement?.current ?? entry.packageGraphSha256)
      if (replacement) {
        assert.ok(!round.command.includes(STOCK_OPPONENT_OVERLAY_FLAG))
        round.command.push(STOCK_OPPONENT_OVERLAY_FLAG)
        round.packageSource = replacement.file
      }
      return { ...round, ...(round.map && { map: path.resolve(directory, round.map) }) }
    }),
  }))
  return { ...snapshot, runtime, plans, packageGraphs, dependencyChanges: changes }
}

async function attachOverlayOpenings(queue, directory, openingFile) {
  const previousGraphs = new Map(queue.dependencyChanges.map(({ previous, current }) => [current, previous]))
  const plans = queue.plans.filter(plan => previousGraphs.has(plan.matches[0].packageGraphSha256))
  const { bundle, factionCount } = await collectOpeningCatalogs({ ...queue, plans }, directory)
  const openingBytes = json(bundle)
  const cache = new Map()
  for (const plan of plans) {
    const current = plan.matches[0].packageGraphSha256
    const previous = previousGraphs.get(current)
    const { file, sha256, packageGraphSha256 } = plan.openingCatalog
    assert.equal(packageGraphSha256, previous, 'The original opening catalog is for a different graph')
    if (!cache.has(file)) cache.set(file, await readFile(file))
    const priorBytes = cache.get(file)
    assert.equal(sha(priorBytes), sha256, 'The original opening catalog changed')
    const prior = JSON.parse(priorBytes).catalogs[previous]
    assert.ok(prior, 'The original opening catalog is missing the faction graph')
    assert.deepEqual(bundle.catalogs[current], prior, 'Adding the stock opponent scripts changed faction data')
    plan.openingCatalog = { file: openingFile, sha256: sha(openingBytes), packageGraphSha256: current }
  }
  return { openingBytes, factionCount }
}

export function addViseExecutionProofToQueue(queue, directory, liveRoot) {
  assert.ok(!queue.requireViseExecution, 'The queue already requires ViseAI execution evidence')
  const plans = queue.plans.map(plan => {
    assert.match(plan.id, /^[\w-]+$/u, 'Invalid plan id')
    const matches = plan.matches.map((entry, index) => {
      assert.ok(['--installed-vise', '--observer', '--to-end'].every(flag => entry.command.includes(flag)),
        'Expected a generated ordinary ViseAI observer match')
      const round = refreshEntry(entry, plan.id, index, directory, liveRoot, entry.packageGraphSha256, true)
      if (!round.command.includes(VISE_EXECUTION_FLAG)) round.command.push(VISE_EXECUTION_FLAG)
      return round
    })
    const openingCatalog = plan.openingCatalog && { ...plan.openingCatalog, file: path.resolve(directory, plan.openingCatalog.file) }
    return { ...plan, matches, ...(openingCatalog && { openingCatalog }) }
  })
  const stockOpponentAudit = queue.stockOpponentAudit
  return { ...queue, requireViseExecution: true, plans,
    ...(stockOpponentAudit && { stockOpponentAudit: { ...stockOpponentAudit, file: path.resolve(directory, stockOpponentAudit.file) } }) }
}

async function main() {
  const args = process.argv.slice(2)
  const longWins = args.includes('--long-win-every-opponent')
  const executionProof = args.includes('--add-vise-execution-proof')
  const receiptFlag = '--stock-opponent-receipt='
  const overlayReceipts = args.filter(arg => arg.startsWith(receiptFlag)).map(arg => arg.slice(receiptFlag.length))
  const [inputFile, outputFile, runtime, ...extra] = args.filter(arg =>
    arg !== '--long-win-every-opponent' && arg !== '--add-vise-execution-proof' && !arg.startsWith(receiptFlag))
  assert.ok(inputFile && outputFile && extra.length === 0 && (runtime === undefined || path.isAbsolute(runtime)),
    'Usage: node refresh-match-queue.mjs SOURCE.json NEW-QUEUE.json [ABSOLUTE_SC2_RUNTIME] [--long-win-every-opponent | --add-vise-execution-proof | --stock-opponent-receipt=REPORT.json ...]')
  assert.ok(!executionProof || (runtime === undefined && !longWins), 'Execution proof alone preserves the runtime and match rules')
  assert.ok(!overlayReceipts.length || (runtime && overlayReceipts.every(Boolean) && !executionProof && !longWins),
    'Use ABSOLUTE_SC2_RUNTIME and --stock-opponent-receipt=REPORT.json to rebind only the audited overlay graphs')
  const source = path.resolve(inputFile)
  const target = path.resolve(outputFile)
  assert.notEqual(target, source, 'Use a separate queue path for the refreshed snapshot')
  const sourceDirectory = path.dirname(source)
  const outputDirectory = path.dirname(target)
  const liveRoot = path.join(outputDirectory, path.basename(target, '.json') + '-live')
  const previous = await readJson(source)
  if (overlayReceipts.length > 0) {
    const queue = await queueStockOpponentOverlay(previous, sourceDirectory, runtime, liveRoot, overlayReceipts)
    const openingFile = path.join(outputDirectory, path.basename(target, '.json') + '-openings.json')
    const { openingBytes, factionCount } = await attachOverlayOpenings(queue, outputDirectory, openingFile)
    await mkdir(outputDirectory, { recursive: true })
    await writeFile(openingFile, openingBytes, { flag: 'wx' })
    await writeFile(target, json(queue), { flag: 'wx' })
    console.log(JSON.stringify({ outputFile: target, openingFile, overlayFactions: factionCount,
      graphs: Object.keys(queue.packageGraphs).length, changedGraphs: queue.dependencyChanges.length }))
    return
  }
  if (executionProof) {
    const queue = addViseExecutionProofToQueue(previous, sourceDirectory, liveRoot)
    await mkdir(outputDirectory, { recursive: true })
    await writeFile(target, json(queue), { flag: 'wx' })
    console.log(JSON.stringify({ outputFile: target, plans: queue.plans.length,
      matches: queue.plans.reduce((total, plan) => total + plan.matches.length, 0) }))
    return
  }
  if (runtime !== undefined) previous.runtime = path.resolve(runtime)
  const queue = await refreshMatchQueue(previous, sourceDirectory, liveRoot)
  const { bundle, factionCount } = await collectOpeningCatalogs(queue, outputDirectory)
  const openingBytes = json(bundle)
  const openingFile = path.resolve(outputDirectory, path.basename(outputFile, '.json') + '-openings.json')
  const openingCatalog = { file: openingFile, sha256: sha(openingBytes) }
  for (const plan of queue.plans) {
    if (longWins && plan.amphionSha256 !== undefined) throw new Error('Amphion uses long wins against two different opponents')
    if (longWins && plan.difficulty !== 'Medium') plan.requireLongWinByOpponent = true
    const packageGraphSha256 = plan.matches[0].packageGraphSha256
    if (Object.hasOwn(bundle.catalogs, packageGraphSha256)) {
      plan.openingCatalog = { ...openingCatalog, packageGraphSha256 }
    }
  }
  await mkdir(outputDirectory, { recursive: true })
  await writeFile(openingFile, openingBytes, { flag: 'wx' })
  await writeFile(target, json(queue), { flag: 'wx' })
  console.log(JSON.stringify({ outputFile: target, openingCatalog, factionCount,
    plans: queue.plans.length, matches: queue.plans.reduce((total, plan) => total + plan.matches.length, 0),
    graphs: Object.keys(queue.packageGraphs).length, changedGraphs: queue.dependencyChanges.length }))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main()

