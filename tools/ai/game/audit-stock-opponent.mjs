// Follow the effective melee framework and find replacements of Blizzard libraries.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { MODKIT_ROOT, modkit } from '../workspace.mjs'
import { fingerprintPackage, readPackageTriggerLibraries } from './package-fingerprints.mjs'
import { openQueueCasc } from './queue-casc.mjs'
import { verifyCampaignQueue } from './score-match-matrix.mjs'
import { loadStockOpponentAudit, stockOpponentOverlayAtEnd, STOCK_OPPONENT_OVERLAY_REF,
  STOCK_OPPONENT_VISE_REF, validateStockOpponentAudit } from './stock-opponent-evidence.mjs'

const { Scanner, SyntaxKind } = await import(modkit('modkit-extensions-blizzard/starcraft2/dist/modules/galaxy/language-core/index.js'))
const meleeRoots = ['triggerlibs/natives.galaxy', 'triggerlibs/computer.galaxy', 'triggerlibs/nativelib.galaxy']
const bundled = new Map([
  ['core.sc2mod', []], ['liberty.sc2mod', ['core.sc2mod']], ['swarm.sc2mod', ['liberty.sc2mod']],
  ['void.sc2mod', ['swarm.sc2mod']], ['voidmulti.sc2mod', ['void.sc2mod']],
  ['war3.sc2mod', []], ['warcoop.sc2mod', []],
])
const referencesRoot = path.join(MODKIT_ROOT, 'references', 'SC2GameData', 'mods')
const normalize = value => value.replaceAll('\\', '/').toLowerCase()
const readJson = async file => JSON.parse((await readFile(file, 'utf8')).replace(/^\uFEFF/u, ''))
const nativeEntry = /\b(DebugCallback|AINewUnit|AIGetScout|AIEarlyDefScout|AIWaveThink|AIMelee)(Terr|Zerg|Prot)Native\b/gu

function librarySource(member, text, reference, official) {
  const scanner = new Scanner()
  scanner.setText(text.replace(/^\uFEFF/u, ''))
  const hash = createHash('sha256')
  const includes = []
  let include = false
  for (let token = scanner.scan(); token !== SyntaxKind.EndOfFileToken; token = scanner.scan()) {
    if (token === SyntaxKind.SingleLineCommentTrivia) continue
    const value = scanner.getTokenText()
    if (include) {
      assert.equal(token, SyntaxKind.StringLiteral, 'Expected a Galaxy include path in ' + member)
      const target = normalize(value.slice(1, -1))
      includes.push(target.endsWith('.galaxy') ? target : target + '.galaxy')
    }
    hash.update(JSON.stringify([token, value]))
    include = token === SyntaxKind.IncludeKeyword
  }
  assert.equal(include, false, 'Incomplete Galaxy include in ' + member)
  return { path: normalize(member).slice('base.sc2data/'.length), reference, official, includes, sha256: hash.digest('hex') }
}

function computerLibraries(libraries) {
  const visited = new Map()
  const missing = new Set()
  const pending = [...meleeRoots]
  for (const member of pending) {
    if (visited.has(member) || missing.has(member)) continue
    const selected = libraries.get(member)
    if (!selected) missing.add(member)
    else {
      visited.set(member, selected)
      pending.push(...selected.includes)
    }
  }
  return { visited, missing: [...missing].sort() }
}

async function resolveLibraries(runtime, graph, cache, readBundled = key =>
  readPackageTriggerLibraries(path.join(referencesRoot, key)), retainText = false) {
  const packages = new Map(graph.packages.map(entry => [normalize(entry.reference), entry]))
  const visited = new Set()
  const unresolvedBundled = new Set()
  const verifiedScriptPackages = []
  const libraries = new Map()
  async function visit(reference) {
    const relative = /(?:^|,)file:Mods\/(.+\.sc2mod)$/iu.exec(reference)?.[1]
    if (!relative) throw new Error('Dependency lacks a local SC2Mod path: ' + reference)
    const key = normalize(relative)
    if (visited.has(key)) return
    visited.add(key)
    const expected = packages.get('file:mods/' + key)
    if (!expected && !bundled.has(key)) throw new Error('Unpinned mod in package graph: ' + reference)
    const file = expected ? path.resolve(runtime, 'Mods', relative) : path.join(referencesRoot, key)
    const rel = path.relative(expected ? path.resolve(runtime, 'Mods') : referencesRoot, file)
    assert.ok(rel && rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel), 'Mod path escapes its root')
    const dependencies = expected?.dependencies ?? bundled.get(key).map(child => 'file:Mods/' + child)
    for (const child of dependencies) await visit(child)
    const cacheKey = JSON.stringify([file, expected?.sha256 ?? null])
    if (!cache.has(cacheKey)) {
      cache.set(cacheKey, (async () => {
        const members = await (expected ? readPackageTriggerLibraries(file) : readBundled(key)).catch(error => {
          if (!expected && error.code === 'ENOENT' && error.path === file) return null
          throw error
        })
        if (members === null) return null
        // Data-only packages cannot win lookup of a TriggerLibs member.
        if (expected && members.length > 0) {
          const actual = await fingerprintPackage(file)
          assert.deepEqual(actual, { sha256: expected.sha256, dependencies: expected.dependencies }, 'Script package differs from the queue: ' + file)
        }
        const results = new Map()
        for (const [member, text] of members) {
          const source = librarySource(member, text, expected?.reference ?? 'file:Mods/' + key, bundled.has(key))
          assert.ok(!results.has(source.path), 'Ambiguous library path in ' + file + ': ' + member)
          if (retainText) source.text = text
          results.set(source.path, source)
        }
        return results
      })())
    }
    const layer = await cache.get(cacheKey)
    if (!layer) {
      unresolvedBundled.add(reference)
      return
    }
    if (expected && layer.size > 0) verifiedScriptPackages.push(expected.reference)
    for (const [member, descriptor] of layer) libraries.set(member, descriptor)
  }
  for (const reference of graph.roots) await visit(reference)
  return { ...computerLibraries(libraries), verifiedScriptPackages, unresolvedBundled: [...unresolvedBundled].sort() }
}

export async function readStockOpponentClosure(queueFile) {
  const file = path.resolve(queueFile)
  const queue = await readJson(file)
  const campaign = verifyCampaignQueue(queue, path.dirname(file))
  const baseline = campaign.plans.find(plan => plan.id === 'Terran-Medium')?.matches[0]?.packageGraphSha256
  const source = loadStockOpponentAudit(queue, path.dirname(file))
  assert.ok(baseline && source.get(baseline)?.status === 'verified', 'Expected an audited stock baseline')
  const graph = await resolveLibraries(queue.runtime, queue.packageGraphs[baseline], new Map(), undefined, true)
  assert.deepEqual(graph.unresolvedBundled, [], 'Inaccessible stock dependency in the baseline')
  assert.deepEqual(graph.missing, [], 'Unresolved Galaxy include in the baseline')
  assert.equal(graph.visited.size, source.get(baseline).resolvedFiles, 'The baseline closure changed')
  return { baseBuild: queue.expectedBaseBuild, libraries: [...graph.visited].map(([member, source]) => [member, source.text]) }
}

function sameLibraryTokens(reference, installed) {
  return [...new Set([...reference.keys(), ...installed.keys()])].sort().flatMap(member => {
    const expected = reference.get(member)
    const actual = installed.get(member)
    if (expected?.sha256 === actual?.sha256 && expected?.reference === actual?.reference) return []
    return [{ member, reference: expected?.reference ?? null, installed: actual?.reference ?? null,
      referenceSha256: expected?.sha256 ?? null, installedSha256: actual?.sha256 ?? null }]
  })
}

async function checkCascBaseline(installation, queue, graph, reference) {
  for (const { reference: packageRef } of graph.packages) {
    assert.ok(!bundled.has(normalize(packageRef).replace(/^file:mods\//u, '')),
      'Stock baseline shadows a CASC dependency with a local package: ' + packageRef)
  }
  const { reader, version, buildKey, clientSha256, assertStable } = await openQueueCasc(installation, queue)
  try {
    const decoder = new TextDecoder()
    const installedText = async name => decoder.decode(await reader.readPath(name))
    async function readStock(key) {
      const prefix = 'mods/' + key + '/'
      const start = prefix + 'base.sc2data/triggerlibs/'
      const index = reader.entryIndex
      const end = index.lowerBound(start + '\uffff')
      const libraries = []
      for (let row = index.lowerBound(start); row < end; row += 1) {
        const name = index.keyAt(row)
        if (name.endsWith('.galaxy')) libraries.push([name.slice(prefix.length), await installedText(name)])
      }
      assert.ok(libraries.length > 0, 'No installed Blizzard libraries under ' + start)
      return libraries
    }
    const installed = await resolveLibraries(queue.runtime, graph, new Map(), readStock)
    const changes = sameLibraryTokens(reference.visited, installed.visited)
    const missingIncludes = [...new Set([...installed.missing, ...installed.unresolvedBundled])].sort()
    const viseRoot = path.resolve(queue.runtime, 'Mods/crossover-library/mods/ViseAI.SC2Mod')
    const vise = new Map((await readPackageTriggerLibraries(viseRoot)).map(([name, source]) => [normalize(name), source]))
    const nativeCopies = []
    for (const race of ['terran', 'zerg', 'protoss']) {
      const member = 'base.sc2data/triggerlibs/' + race + '/' + race + '.galaxy'
      const source = vise.get(member)
      assert.ok(source, 'Missing stock AI copy in ViseAI: ' + member)
      const stock = await installedText('mods/void.sc2mod/' + member)
      const stockSha256 = librarySource(member, stock, 'CASC Void', true).sha256
      const copySha256 = librarySource(member, source.replace(nativeEntry, '$1$2'), viseRoot, false).sha256
      nativeCopies.push({ race, stockSha256, copySha256, same: stockSha256 === copySha256 })
    }
    await assertStable()
    return { version, buildKey, clientSha256, files: installed.visited.size, changes, missingIncludes, nativeCopies,
      sameSources: changes.length === 0 && missingIncludes.length === 0 && nativeCopies.every(copy => copy.same) }
  } finally {
    await reader.close()
  }
}

export function changedBlizzardLibraries(baseline, actual) {
  return [...baseline.values()].filter(stock => stock.official).flatMap(stock => {
    const selected = actual.get(stock.path)
    if (!selected || selected.official || selected.sha256 === stock.sha256) return []
    return [{ path: stock.path, stock: stock.reference, stockSha256: stock.sha256,
      selected: selected.reference, selectedSha256: selected.sha256 }]
  }).sort((a, b) => a.path.localeCompare(b.path, 'en'))
}

export async function readAuditedBlizzardLibraries(report) {
  const requested = new Map()
  for (const { overrides } of report.groups) {
    for (const entry of overrides) {
      assert.ok(/^triggerlibs\/(?:[a-z0-9_]+\/)*[a-z0-9_]+\.galaxy$/u.test(entry.path), 'Invalid stock library path')
      const relative = /^file:Mods\/([a-z0-9]+\.sc2mod)$/iu.exec(entry.stock)?.[1]?.toLowerCase()
      assert.ok(bundled.has(relative), 'Unknown Blizzard library source')
      assert.match(entry.stockSha256, /^[a-f0-9]{64}$/u)
      const previous = requested.get(entry.path)
      if (previous) assert.deepEqual(previous, { relative, sha256: entry.stockSha256 }, 'Conflicting stock library copies')
      else requested.set(entry.path, { relative, sha256: entry.stockSha256 })
    }
  }
  const templates = new Map()
  const result = []
  for (const [member, { relative, sha256 }] of requested) {
    if (!templates.has(relative)) {
      const sources = await readPackageTriggerLibraries(path.join(referencesRoot, relative))
      templates.set(relative, new Map(sources.map(([name, text]) => [normalize(name), text])))
    }
    const name = 'base.sc2data/' + member
    const text = templates.get(relative).get(name)
    assert.ok(text, 'Missing audited Blizzard library: ' + member)
    assert.equal(librarySource(name, text, relative, true).sha256, sha256, 'Blizzard library changed after audit: ' + member)
    result.push([member, text])
  }
  return result
}

export function compareLibraries(stock, observed, graph) {
  const unknownBundled = [...new Set([...stock.unresolvedBundled, ...observed.unresolvedBundled])]
  const missingIncludes = [...new Set([...stock.missing, ...observed.missing])]
  const sameTokens = missingIncludes.length === 0 && stock.visited.size === observed.visited.size &&
    [...stock.visited].every(([member, source]) => observed.visited.get(member)?.sha256 === source.sha256)
  const provider = stockOpponentOverlayAtEnd(graph.roots) &&
    graph.packages.find(entry => entry.reference === STOCK_OPPONENT_OVERLAY_REF)
  const finalVise = graph.roots.at(-1) === STOCK_OPPONENT_VISE_REF &&
    graph.packages.some(entry => entry.reference === STOCK_OPPONENT_VISE_REF)
  // Every reachable member must come from the overlay or the pinned ViseAI layer after it.
  // This proof covers script lookup; the native data and asset dependencies still load.
  const covered = unknownBundled.length > 0 && stock.unresolvedBundled.length === 0 && provider && sameTokens &&
    [...observed.visited.values()].every(source => source.reference === STOCK_OPPONENT_OVERLAY_REF ||
      (finalVise && source.reference === STOCK_OPPONENT_VISE_REF))
  const unresolvedBundled = covered ? [] : unknownBundled
  const sameSources = unresolvedBundled.length === 0 && sameTokens
  return { baselineFiles: stock.visited.size, resolvedFiles: observed.visited.size, sameSources,
    unresolvedBundled, missingIncludes,
    ...(covered && { fullyProvided: { reference: provider.reference, sha256: provider.sha256, coveredBundled: unknownBundled } }),
    verifiedScriptPackages: observed.verifiedScriptPackages,
    overrides: changedBlizzardLibraries(stock.visited, observed.visited) }
}

export async function auditStockOpponentGraph(runtime, stockGraph, observedGraph) {
  const cache = new Map()
  const stock = await resolveLibraries(runtime, stockGraph, cache)
  const observed = await resolveLibraries(runtime, observedGraph, cache)
  return compareLibraries(stock, observed, observedGraph)
}

async function audit(queue, queueFile, installation) {
  const campaign = verifyCampaignQueue(queue, path.dirname(queueFile))
  assert.ok(path.isAbsolute(queue.runtime), 'Expected the installed SC2 runtime from the queue')
  const groups = new Map()
  for (const plan of queue.plans) {
    for (const { packageGraphSha256 } of plan.matches) {
      if (!groups.has(packageGraphSha256)) groups.set(packageGraphSha256, new Set())
      groups.get(packageGraphSha256).add(plan.faction)
    }
  }
  const baselineGraph = campaign.plans.find(plan => plan.id === 'Terran-Medium')?.matches[0]?.packageGraphSha256
  assert.ok(baselineGraph, 'Expected a stock Terran baseline')
  const cache = new Map()
  const baseline = await resolveLibraries(queue.runtime, queue.packageGraphs[baselineGraph], cache)
  assert.deepEqual(baseline.unresolvedBundled, [], 'The reference stock chain is unavailable')
  assert.deepEqual(baseline.missing, [], 'The stock graph has unresolved Galaxy includes')
  const cascBaseline = installation === undefined ? undefined :
    await checkCascBaseline(installation, queue, queue.packageGraphs[baselineGraph], baseline)
  const results = []
  for (const [sha256, factions] of groups) {
    assert.ok(queue.packageGraphs[sha256], 'Missing package graph for the stock opponent audit: ' + sha256)
    const actual = sha256 === baselineGraph ? baseline : await resolveLibraries(queue.runtime, queue.packageGraphs[sha256], cache)
    results.push({ sha256, factions: [...factions], ...compareLibraries(baseline, actual, queue.packageGraphs[sha256]) })
  }
  return { baseBuild: queue.expectedBaseBuild, viseSha256: campaign.viseSha256, meleeRoots,
    baselineGraph, baselineFiles: baseline.visited.size, groups: results,
    ...(cascBaseline !== undefined && { cascBaseline }) }
}

function withAuditReceipt(queue, directory, file, bytes) {
  const plans = queue.plans.map(plan => ({
    ...plan,
    ...(plan.openingCatalog && { openingCatalog: { ...plan.openingCatalog, file: path.resolve(directory, plan.openingCatalog.file) } }),
    matches: plan.matches.map(round => ({ ...round, report: path.resolve(directory, round.report),
      ...(round.map && { map: path.resolve(directory, round.map) }),
      ...(round.packageSource && { packageSource: path.resolve(directory, round.packageSource) }) })),
  }))
  return { ...queue, plans, stockOpponentAudit: {
    file: path.resolve(file), sha256: createHash('sha256').update(bytes).digest('hex'),
  } }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2)
  const casc = args.filter(arg => arg.startsWith('--casc='))
  const [input, output, pinnedQueue, ...extra] = args.filter(arg => !arg.startsWith('--casc='))
  assert.ok(input && !extra.length && casc.length <= 1,
    'Usage: node audit-stock-opponent.mjs QUEUE.json [REPORT.json [NEW-QUEUE.json]] [--casc=ABS_SC2_INSTALL]')
  const queueFile = path.resolve(input)
  const queue = await readJson(queueFile)
  const report = await audit(queue, queueFile, casc[0]?.slice('--casc='.length))
  const installedMatches = report.cascBaseline?.sameSources !== false
  if (installedMatches) validateStockOpponentAudit(report, queue)
  const bytes = JSON.stringify(report, null, 2) + '\n'
  if (output) await writeFile(output, bytes, { flag: 'wx' })
  else process.stdout.write(bytes)
  assert.ok(installedMatches, 'Audit differs from the installed SC2 libraries')
  if (pinnedQueue) {
    const snapshot = withAuditReceipt(queue, path.dirname(queueFile), output, bytes)
    await writeFile(pinnedQueue, JSON.stringify(snapshot, null, 2) + '\n', { flag: 'wx' })
  }
}
