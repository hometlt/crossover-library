import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'

export const STOCK_OPPONENT_GATE = 'Stock opponent libraries'
export const STOCK_OPPONENT_OVERLAY_FLAG = '--stock-opponent-overlay'
export const STOCK_OPPONENT_OVERLAY_REF = 'file:Mods/ViseAIStockOpponent.SC2Mod'
export const STOCK_OPPONENT_VISE_REF = 'file:Mods/crossover-library/mods/ViseAI.SC2Mod'
const sha256 = /^[a-f0-9]{64}$/u

export function stockOpponentOverlayAtEnd(roots) {
  return roots.at(-1) === STOCK_OPPONENT_OVERLAY_REF ||
    (roots.at(-1) === STOCK_OPPONENT_VISE_REF && roots.at(-2) === STOCK_OPPONENT_OVERLAY_REF)
}

function groupCheck(group, baselineFiles) {
  assert.ok(Number.isSafeInteger(group.resolvedFiles) && group.resolvedFiles > 0)
  assert.equal(typeof group.sameSources, 'boolean', 'Expected a complete source comparison for every graph')
  assert.ok([group.overrides, group.missingIncludes, group.unresolvedBundled].every(Array.isArray), 'Invalid stock opponent evidence')
  const unresolved = [...group.unresolvedBundled, ...group.missingIncludes]
  assert.ok(!group.sameSources || (group.overrides.length === 0 && unresolved.length === 0 && group.resolvedFiles === baselineFiles),
    'Stock opponent audit claims a match with conflicting or incomplete library evidence')
  const status = unresolved.length > 0 ? 'unresolved' : group.sameSources ? 'verified' : 'changed'
  return { status, resolvedFiles: group.resolvedFiles,
    ...(unresolved.length > 0 && { unresolved }),
    ...(group.overrides.length > 0 && { overrides: group.overrides.map(entry => ({
      path: entry.path, selected: entry.selected,
    })) }) }
}

export function validateStockOpponentAudit(audit, queue) {
  const baseline = queue.plans?.find(plan => plan.id === 'Terran-Medium')?.matches?.[0]?.packageGraphSha256
  const release = queue.packageGraphs?.[baseline]?.packages?.find(entry => entry.reference === STOCK_OPPONENT_VISE_REF)?.sha256
  assert.ok(sha256.test(baseline) && sha256.test(release), 'Expected a pinned stock Terran baseline')
  assert.equal(audit.baseBuild, queue.expectedBaseBuild, 'Stock opponent audit is for a different SC2 build')
  assert.equal(audit.viseSha256, release, 'Stock opponent audit is for a different ViseAI release')
  assert.equal(audit.baselineGraph, baseline, 'Stock opponent audit is for a different reference graph')
  assert.ok(Number.isSafeInteger(audit.baselineFiles) && audit.baselineFiles > 0 && Array.isArray(audit.groups),
    'Expected the reference library count and audited dependency graphs')
  if (audit.cascBaseline !== undefined) {
    const installed = audit.cascBaseline
    assert.ok(installed?.sameSources === true && installed.files === audit.baselineFiles &&
      Array.isArray(installed.changes) && installed.changes.length === 0 &&
      Array.isArray(installed.missingIncludes) && installed.missingIncludes.length === 0 &&
      sha256.test(installed.clientSha256) && /^[a-f0-9]{32}$/u.test(installed.buildKey) &&
      typeof installed.version === 'string' && Number(installed.version.split('.').at(-1)) === queue.expectedBaseBuild,
    'Stock opponent baseline has incomplete or conflicting CASC evidence')
    assert.deepEqual(Array.isArray(installed.nativeCopies) && installed.nativeCopies.map(copy => copy.race).sort(),
      ['protoss', 'terran', 'zerg'],
      'CASC evidence must cover all three native AI scripts')
    assert.ok(installed.nativeCopies.every(copy => copy.same === true &&
      sha256.test(copy.stockSha256) && copy.copySha256 === copy.stockSha256),
    'A native AI script differs from its installed CASC original')
  }
  const planned = new Set(queue.plans.flatMap(plan => plan.matches.map(round => round.packageGraphSha256)))
  const checks = new Map()
  for (const group of audit.groups) {
    const key = group.sha256
    assert.ok(sha256.test(key) && planned.has(key) && !checks.has(key), 'Unexpected or repeated graph in stock opponent audit')
    const graph = queue.packageGraphs[key]
    assert.ok(graph?.packages?.some(entry => entry.reference === STOCK_OPPONENT_VISE_REF && entry.sha256 === release) &&
      createHash('sha256').update(JSON.stringify(graph)).digest('hex') === key, 'Audited package graph bytes disagree with the queue')
    if (group.fullyProvided !== undefined) {
      const { reference, sha256: digest, coveredBundled } = group.fullyProvided
      const knownReferences = new Set([...graph.roots, ...graph.packages.flatMap(entry => entry.dependencies ?? [])])
      assert.ok(group.sameSources && stockOpponentOverlayAtEnd(graph.roots) &&
        reference === STOCK_OPPONENT_OVERLAY_REF && sha256.test(digest) &&
        graph.packages.some(entry => entry.reference === reference && entry.sha256 === digest) &&
        Array.isArray(coveredBundled) && coveredBundled.length > 0 &&
        new Set(coveredBundled).size === coveredBundled.length && coveredBundled.every(ref => knownReferences.has(ref)),
      'Incomplete proof of the final stock opponent overlay')
    }
    checks.set(key, groupCheck(group, audit.baselineFiles))
  }
  assert.equal(checks.size, planned.size, 'Stock opponent audit does not cover the full queue')
  assert.equal(checks.get(baseline)?.status, 'verified', 'The stock opponent baseline was not verified')
  return checks
}

export function loadStockOpponentAudit(queue, directory) {
  const descriptor = queue.stockOpponentAudit
  if (descriptor === undefined) return new Map()
  assert.ok(typeof descriptor?.file === 'string' && descriptor.file.trim() && sha256.test(descriptor.sha256),
    'Expected a stock opponent audit path and SHA-256')
  const file = path.resolve(directory, descriptor.file)
  const bytes = readFileSync(file)
  assert.equal(createHash('sha256').update(bytes).digest('hex'), descriptor.sha256, 'Stock opponent audit bytes disagree with the queue')
  return validateStockOpponentAudit(JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/u, '')), queue)
}

export function stockOpponentCheck(checks, packageGraphSha256) {
  return { packageGraphSha256, ...(checks.get(packageGraphSha256) ?? { status: 'missing' }) }
}
