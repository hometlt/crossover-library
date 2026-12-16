import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { replayLateGame, summarizeMatchMatrix } from './port-check-lib.mjs'
import { matchStageStatus, verifyCampaignQueue } from './score-match-matrix.mjs'
import { compareProfilePackage } from './audit-profile-release.mjs'
import { checkScion, requireT11PackagePins } from './verify-t11.mjs'
import { stockOpponentCheck, STOCK_OPPONENT_OVERLAY_REF, STOCK_OPPONENT_VISE_REF,
  validateStockOpponentAudit } from './stock-opponent-evidence.mjs'
import { compareLibraries } from './audit-stock-opponent.mjs'

const from = 26880
const next = 33600
const through = next + 3
const event = (kind, gameloop, unitTagIndex, fields = {}) => ({
  event: kind, gameloop, unitTagIndex, unitTagRecycle: 0, ...fields,
})
const born = (loop, tag, controlPlayerId, unitTypeName, fields) =>
  event('UnitBorn', loop, tag, { controlPlayerId, unitTypeName, ...fields })
const death = (loop, tag, killerPlayerId, killerUnitTagIndex, fields) =>
  event('UnitDied', loop, tag, { killerPlayerId, killerUnitTagIndex, killerUnitTagRecycle: 0, ...fields })

test('counts births, confirmed losses and last hits by actual form and ownership in each late window', () => {
  const events = [
    born(0, 1, 1, 'TempleGuard'),
    born(0, 2, 2, 'SiegeTank'),
    born(from - 3, 3, 1, 'Acolyte'),
    born(from - 2, 4, 1, 'LightScout'),
    death(from - 1, 4, 2, 2),
    event('UnitTypeChange', from, 2, { unitTypeName: 'SiegeTankSieged' }),
    death(from, 1, 2, 2),
    death(from, 2, 1, 1),
    death(from + 1, 1, 2, 2),
    born(from + 2, 4, 1, 'TempleGuard', { unitTagRecycle: 1 }),
    born(from + 3, 5, 2, 'AutoTurret'),
    event('UnitOwnerChange', from + 4, 5, { controlPlayerId: 1 }),
    death(from + 5, 3, 1, 5),
    event('UnitInit', from + 8, 6, { controlPlayerId: 1, unitTypeName: 'Temple' }),
    death(next, 6, 2, 99),
    born(next + 1, 7, 2, 'SiegeTank'),
    born(next + 1, 7, 2, 'SiegeTank'),
    death(next + 2, 4, undefined, 7, { unitTagRecycle: 1 }),
    death(next + 3, 5, 2, 2),
    born(through + 1, 8, 2, 'Marine'),
  ]
  const late = replayLateGame(events, through)
  assert.equal(late.confirmed, false)
  const { players, windows, throughLoop } = late.composition
  assert.equal(throughLoop, through)
  assert.deepEqual(players, [
    { playerId: 1, bornByType: { TempleGuard: 1 },
      lostToOpponentByType: { TempleGuard: 2, Temple: 1, AutoTurret: 1 },
      lastHitsByType: { TempleGuard: 1 }, lastHitsWithoutUnitType: 0 },
    { playerId: 2, bornByType: { AutoTurret: 1, SiegeTank: 1 },
      lostToOpponentByType: { SiegeTankSieged: 1 },
      lastHitsByType: { SiegeTankSieged: 2, SiegeTank: 1 }, lastHitsWithoutUnitType: 1 },
  ])
  assert.deepEqual(windows.map(w => [w.fromLoop, w.throughLoop]), [[from, next - 1], [next, through]])
  assert.deepEqual(windows[0].players[1].lastHitsByType, { SiegeTankSieged: 1 })
  assert.deepEqual(windows[1].players[1].lastHitsByType, { SiegeTank: 1, SiegeTankSieged: 1 })
  assert.ok(!replayLateGame(events, from - 1))
})

test('keeps the window empty when there is no attributable play and preserves official killer ownership', () => {
  const setup = [born(0, 1, 1, 'Marine'), born(0, 2, 2, 'Zergling')]
  assert.deepEqual(replayLateGame(setup, through).composition.windows, [])
  const events = [...setup, event('UnitOwnerChange', from, 1, { controlPlayerId: 2 }),
    event('UnitOwnerChange', from, 2, { controlPlayerId: 1 }), death(from, 2, 2, 40),
    born(from + 1, 3, 1, 'Marine'), death(from + 2, 3, 2, 1, { killerUnitTagRecycle: 1 })]
  const { players } = replayLateGame(events, through).composition
  assert.equal(players[1].lastHitsWithoutUnitType, 2)
  assert.deepEqual(players[0].lostToOpponentByType, { Zergling: 1, Marine: 1 })
  assert.deepEqual(players[1].lastHitsByType, {})
})

test('a late victory needs resistance measured in two distinct late tracker samples', () => {
  const stats = (playerId, gameloop, army, killed = 0, lost = 0) => ({
    event: 'PlayerStats', playerId, gameloop, stats: {
      mineralsUsedCurrentArmy: army, vespeneUsedCurrentArmy: 0,
      mineralsKilledArmy: killed, vespeneKilledArmy: 0,
      mineralsLostArmy: lost, vespeneLostArmy: 0,
    },
  })
  const setup = [
    stats(1, 0, 0), stats(2, 0, 0),
    stats(1, from, 650), stats(2, from, 500, 300, 0),
  ]
  const score = (...late) => replayLateGame([...setup, ...late], through)

  const cleanup = score(stats(2, next, 450, 300, 50))
  assert.equal(cleanup.opponentActive, false, 'old units lost during cleanup do not create investment')
  assert.equal(cleanup.confirmed, false)

  const duplicate = score(stats(2, from, 500, 350, 0))
  assert.equal(duplicate.confirmed, false, 'two snapshots at the same loop do not form a late interval')

  const replacements = score(stats(2, next, 500, 300, 100))
  assert.equal(replacements.players[1].lateInvestment, 100)
  assert.equal(replacements.confirmed, true)
  assert.equal(score(stats(2, next, 450, 350, 50)).confirmed, true, 'new combat kills also prove resistance')
})

test('the strict Hard queue requires a confirmed long victory against every stock race', () => {
  const match = (opponentRace, seed, outcome, longWin) =>
    ({ opponentRace, seed, outcome, longWin, layoutSha256: 'map' + seed })
  const rows = [
    match('Terran', 1, 'victory', true), match('Terran', 2, 'defeat', false),
    match('Zerg', 1, 'victory', true), match('Zerg', 2, 'victory', false),
    match('Protoss', 1, 'victory', false), match('Protoss', 2, 'defeat', false),
  ]
  assert.equal(summarizeMatchMatrix(rows, 'Hard').matrixPass, true)
  const hash = 'a'.repeat(64)
  const amphion = rows.map(row => ({ ...row, layoutSha256: 'same-layout', baseMapSha256: hash }))
  const score = data => summarizeMatchMatrix(data, 'Hard', [], [], false, hash).matrixPass
  assert.equal(score(amphion), true)
  for (const [index, patch] of [[1, { seed: 1 }], [0, { layoutSha256: 'different' }],
    [2, { baseMapSha256: 'b'.repeat(64) }], [0, { longWin: false }], [3, { outcome: 'defeat' }]]) {
    assert.equal(score(amphion.map((r, i) => i === index ? { ...r, ...patch } : r)), false)
  }
  assert.equal(score(amphion.map(r => r.opponentRace === 'Protoss' ? { ...r, outcome: 'defeat' } :
    { ...r, outcome: 'victory' })), false)
  assert.equal(summarizeMatchMatrix(amphion, 'Hard').matrixPass, false)
  const incomplete = summarizeMatchMatrix(rows, 'Hard', [], [], true)
  assert.equal(incomplete.wins, 4)
  assert.equal(incomplete.matrixPass, false)
  assert.deepEqual(incomplete.problems, ['No long win against Protoss'])
  rows[4].longWin = true
  assert.equal(summarizeMatchMatrix(rows, 'Hard', [], [], true).matrixPass, true)
  assert.equal(summarizeMatchMatrix(rows, 'Hard', [], ['T7 pending'], true).matrixPass, false)
  assert.equal(summarizeMatchMatrix([rows[0]], 'Medium', [], [], true).matrixPass, true)
})

test('prior stages distinguish a missing report, a complete failed series and pending gates', () => {
  const base = { matrixPass: false, matchCriteriaPass: false, plannedMatches: 1, matches: [] }
  const status = (fields, version = 'current') => matchStageStatus('Medium', 'current', { version, result: { ...base, ...fields } }).status
  assert.equal(matchStageStatus('Medium', 'current', null).status, 'missing')
  assert.equal(status({}), 'incomplete')
  assert.equal(status({ matches: [{ outcome: 'defeat' }] }), 'failed')
  assert.equal(status({ matchCriteriaPass: true, matches: [{ outcome: 'victory' }] }), 'pending-gates')
  assert.equal(status({ matrixPass: true }, 'old'), 'different-release')
  assert.equal(status({ matrixPass: true }), 'verified')
})

test('the campaign requires the full roster, distinct rounds and one ViseAI release', () => {
  const packageRef = 'file:Mods/crossover-library/mods/ViseAI.SC2Mod'
  const graph = sha256 => ({ roots: [packageRef], packages: [{ reference: packageRef, sha256 }], errors: [] })
  const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
  const control = graph('a'.repeat(64))
  const differentlyBuilt = graph('b'.repeat(64))
  const plans = (faction, packageGraphSha256) => {
    const round = (id, opponentRace, map, seed, difficulty = 'Hard') => ({ report: `${faction}/${id}.json`, seed, mapSha256: map.repeat(64),
      review: { opponentRace, difficulty, controller: 'native' }, packageGraphSha256 })
    return [
      { id: faction + '-Medium', faction, difficulty: 'Medium', matches: [round('medium', 'Protoss', 'c', 1, 'Medium')] },
      { id: faction + '-Hard', faction, difficulty: 'Hard', requireLongWinByOpponent: true,
        matches: ['Terran', 'Zerg', 'Protoss'].flatMap(race => [round(race + '1', race, 'c', 1), round(race + '2', race, 'd', 2)]) },
    ]
  }
  const fixture = { expectedBaseBuild: 98745, packageGraphs: { [digest(control)]: control, [digest(differentlyBuilt)]: differentlyBuilt },
    plans: [...plans('Terran', digest(control)), ...plans('Zerg', digest(control))] }
  const registry = { Terran: {}, Zerg: {}, DeferredFaction: { acceptanceDeferred: true } }
  const check = update => {
    const queue = structuredClone(fixture)
    update?.(queue)
    return verifyCampaignQueue(queue, process.cwd(), registry)
  }
  assert.equal(check().plans.length, 4)
  assert.deepEqual(check().deferred, ['DeferredFaction'])
  assert.throws(() => check(queue => queue.plans.pop()), /Zerg requires one Medium/u)
  assert.throws(() => check(queue => queue.plans[1].requireLongWinByOpponent = false), /long win against every opponent/u)
  assert.throws(() => check(queue => queue.plans[1].matches[1].review.difficulty = 'Medium'), /planned native difficulty/u)
  assert.throws(() => check(queue => queue.plans[1].matches[1].seed = 1), /distinct maps and seeds/u)
  assert.throws(() => check(queue => queue.plans[1].matches[1].report = queue.plans[0].matches[0].report), /reuses a report path/u)
  assert.throws(() => check(queue => queue.plans[1].matches[1].packageGraphSha256 = digest(differentlyBuilt)), /mixes package graphs/u)
  assert.throws(() => check(queue => queue.plans.splice(2, 2, ...plans('Zerg', digest(differentlyBuilt)))), /mixes different ViseAI packages/u)
  const phase = JSON.parse(readFileSync(new URL('./phase-one.json', import.meta.url), 'utf8'))
  const all = JSON.parse(readFileSync(new URL('./factions.json', import.meta.url), 'utf8')).factions
  const selected = Object.keys(all).filter(id => phase.includes(all[id].race))
  assert.equal(selected.length, 21)
  assert.ok(!phase.includes('Esch'))
  for (const id of ['Nod', 'GDI', 'Scrin']) assert.ok(phase.includes(id))
  assert.ok(!phase.includes('LuxoriaCoop'))
  const amphion = { ...fixture, plans: selected.flatMap(id => plans(id, digest(control))).map(plan => ({
    ...plan, amphionSha256: 'c'.repeat(64), requireLongWinByOpponent: false,
    matches: plan.matches.map(round => ({ ...round, map: 'Amphion.SC2Map', mapSha256: 'c'.repeat(64) })),
  })) }
  assert.equal(verifyCampaignQueue(amphion, process.cwd()).active.length, 21)
  const wrong = structuredClone(amphion)
  wrong.plans[1].matches[2].mapSha256 = 'd'.repeat(64)
  assert.throws(() => verifyCampaignQueue(wrong, process.cwd()), /pinned Amphion/)
  delete amphion.plans[0].amphionSha256
  assert.throws(() => verifyCampaignQueue(amphion, process.cwd()), /pinned Amphion/)
})

test('the stock opponent gate distinguishes exact sources, changed scripts and unresolved dependencies', () => {
  const reference = 'file:Mods/crossover-library/mods/ViseAI.SC2Mod'
  const release = 'a'.repeat(64)
  const graph = extra => ({ roots: [reference, ...extra], packages: [{ reference, sha256: release }], errors: [] })
  const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
  const packages = [graph([]), graph(['file:Mods/OverridingAI.SC2Mod']), graph(['file:Mods/War3.SC2Mod'])]
  const [baselineGraph, changed, unresolved] = packages.map(hash)
  const queue = { expectedBaseBuild: 98745,
    plans: [baselineGraph, changed, unresolved].map((packageGraphSha256, index) => ({
      id: ['Terran-Medium', 'Edited-Hard', 'Unavailable-Medium'][index], matches: [{ packageGraphSha256 }],
    })),
    packageGraphs: Object.fromEntries(packages.map(value => [hash(value), value])),
  }
  const group = (sha256, sameSources, fields = {}) => ({
    sha256, sameSources, resolvedFiles: 211, overrides: [], missingIncludes: [], unresolvedBundled: [], ...fields,
  })
  const fixture = { baselineGraph, baseBuild: 98745, viseSha256: release, baselineFiles: 211,
    groups: [group(baselineGraph, true),
      group(changed, false, { overrides: [{ path: 'triggerlibs/baseai.galaxy', selected: 'file:Mods/OverridingAI.SC2Mod' }] }),
      group(unresolved, false, { unresolvedBundled: ['file:Mods/War3.SC2Mod'] })],
  }
  const checks = validateStockOpponentAudit(fixture, queue)
  assert.equal(stockOpponentCheck(checks, baselineGraph).status, 'verified')
  assert.equal(stockOpponentCheck(checks, changed).status, 'changed')
  assert.equal(stockOpponentCheck(checks, unresolved).status, 'unresolved')
  assert.equal(stockOpponentCheck(checks, '0'.repeat(64)).status, 'missing')
  assert.throws(() => validateStockOpponentAudit({ ...fixture, baseBuild: 98744 }, queue), /different SC2 build/u)
  assert.throws(() => validateStockOpponentAudit({ ...fixture, groups: fixture.groups.slice(0, 2) }, queue), /full queue/u)
  assert.throws(() => validateStockOpponentAudit({ ...fixture, groups: [...fixture.groups, fixture.groups[1]] }, queue), /repeated graph/u)
  const impossible = fixture.groups.map(item => ({ ...item, sameSources: true }))
  assert.throws(() => validateStockOpponentAudit({ ...fixture, groups: impossible }, queue), /conflicting or incomplete/u)
  const mismatched = structuredClone(queue)
  mismatched.packageGraphs[changed].roots.pop()
  assert.throws(() => validateStockOpponentAudit(fixture, mismatched), /bytes disagree/u)

  const installed = { ...fixture, cascBaseline: {
    version: '5.0.17.98745', buildKey: 'b'.repeat(32), clientSha256: release,
    files: 211, changes: [], missingIncludes: [], sameSources: true,
    nativeCopies: ['terran', 'zerg', 'protoss'].map(race => ({
      race, stockSha256: release, copySha256: release, same: true,
    })),
  } }
  assert.equal(validateStockOpponentAudit(installed, queue).get(unresolved).status, 'unresolved')
  const wrongBuild = structuredClone(installed)
  wrongBuild.cascBaseline.version = '5.0.17.98744'
  assert.throws(() => validateStockOpponentAudit(wrongBuild, queue), /conflicting CASC evidence/u)
  const missingCopy = structuredClone(installed)
  missingCopy.cascBaseline.nativeCopies.pop()
  assert.throws(() => validateStockOpponentAudit(missingCopy, queue), /all three native AI scripts/u)
  const wrongCopy = structuredClone(installed)
  wrongCopy.cascBaseline.nativeCopies[0].copySha256 = 'c'.repeat(64)
  assert.throws(() => validateStockOpponentAudit(wrongCopy, queue), /installed CASC original/u)
})

test('an unresolved package is covered only when the final overlay supplies the entire matching include chain', () => {
  const overlay = STOCK_OPPONENT_OVERLAY_REF
  const native = 'file:Mods/Core.SC2Mod'
  const unknown = 'file:Mods/WarCoop.SC2Mod'
  const libraries = ['triggerlibs/natives.galaxy', 'triggerlibs/computer.galaxy', 'triggerlibs/meleeai.galaxy']
  const visited = new Map(libraries.map((member, index) =>
    [member, { path: member, reference: native, official: true, sha256: String(index).repeat(64) }]))
  const stock = { visited, missing: [], unresolvedBundled: [], verifiedScriptPackages: [] }
  const observed = {
    ...stock, unresolvedBundled: [unknown],
    visited: new Map([...visited].map(([member, source]) => [member, { ...source, reference: overlay, official: false }])),
  }
  const graph = { roots: [unknown, overlay], packages: [{ reference: overlay, sha256: 'a'.repeat(64) }] }
  const check = (sources = observed, packageGraph = graph) => compareLibraries(stock, sources, packageGraph)
  assert.deepEqual(check().fullyProvided?.coveredBundled, [unknown])
  assert.equal(check().sameSources, true)
  assert.equal(check(observed, { ...graph, roots: [overlay, unknown] }).sameSources, false)
  const runtimeOrder = { roots: [...graph.roots, STOCK_OPPONENT_VISE_REF], packages: [...graph.packages,
    { reference: STOCK_OPPONENT_VISE_REF, sha256: 'b'.repeat(64) }] }
  const runtimeObserved = structuredClone(observed)
  runtimeObserved.visited.get(libraries[1]).reference = STOCK_OPPONENT_VISE_REF
  assert.equal(check(runtimeObserved, runtimeOrder).sameSources, true)
  assert.equal(check(runtimeObserved, { ...runtimeOrder, roots: [...runtimeOrder.roots, native] }).sameSources, false)
  const missing = structuredClone(observed)
  missing.visited.delete(libraries[2])
  assert.deepEqual(check(missing).unresolvedBundled, [unknown])
  const partial = structuredClone(observed)
  partial.visited.get(libraries[2]).reference = native
  assert.equal(check(partial).sameSources, false)
  const changed = structuredClone(observed)
  changed.visited.get(libraries[2]).sha256 = 'f'.repeat(64)
  assert.equal(check(changed).sameSources, false)
})

test('profile release checks distinguish a package mismatch from either missing side', () => {
  const reference = 'file:Mods/crossover-library/mods/ViseAIData.SC2Mod'
  const prepared = new Map([[reference, 'a'.repeat(64)]])
  const different = new Map([[reference, 'b'.repeat(64)]])
  assert.deepEqual(compareProfilePackage(reference, prepared, different), {
    reference, prepared: 'a'.repeat(64), planned: 'b'.repeat(64), status: 'different',
  })
  assert.equal(compareProfilePackage(reference, prepared, prepared).status, 'exact')
  assert.equal(compareProfilePackage(reference, prepared, new Map()).status, 'missing-queued')
  assert.equal(compareProfilePackage(reference, new Map(), prepared).status, 'missing-preflight')
})

test('T11 distinguishes the queued controller from either copy of the Scion data', () => {
  const vise = 'file:Mods/crossover-library/mods/ViseAI.SC2Mod'
  const scion = 'file:Mods/crossover-allraces/mods/scion-data.SC2Mod'
  const releaseSha256 = 'a'.repeat(64)
  const scionSha256 = 'b'.repeat(64)
  const receipt = (...packages) => ({ packageEvidence: { before: { packages } } })
  const data = { reference: scion, sha256: scionSha256 }
  const controller = { reference: vise, sha256: releaseSha256 }
  assert.doesNotThrow(() => requireT11PackagePins(receipt(data, controller), { releaseSha256, scionSha256 }))
  assert.throws(() => requireT11PackagePins(receipt(data), { releaseSha256, scionSha256 }), /T11 ViseAI release differs/u)
  assert.throws(() => requireT11PackagePins(receipt(data, controller), { releaseSha256: null, scionSha256 }),
    /T11 ViseAI release differs/u)
  assert.throws(() => requireT11PackagePins(receipt(controller, { ...data, sha256: 'c'.repeat(64) }),
    { releaseSha256, scionSha256 }), /T11 Scion package differs/u)
})

test('the scored Scion graph must prove generic dispatch without replacing the owner bridge check', () => {
  const faction = { form: 'lobby', race: 'Xayi', code: 3, mask: 32, mode: 3, withVise: true,
    roster: { worker: 'Scavenger', hall: 'ScavengerNest' } }
  const generic = { ...faction, route: 'generic', patched: false }
  const owner = { ...faction, patched: true }
  const report = { published: { 0: 4242, 161: 3, 162: 0, 163: 1, 164: 1, 165: 3, 166: 32,
    167: 3, 168: 3, 171: 4 }, opening: { loop: 1,
    units: [{ owner: 2, name: 'Scavenger' }, { owner: 2, name: 'ScavengerNest' }] },
    samples: [{ second: 345, names2: { Scavenger: 2 } }] }
  assert.equal(checkScion(report, generic).genericCalls, 1)
  assert.throws(() => checkScion(report, owner), /instead of the owner entry/u)
  const change = fields => ({ ...report, published: { ...report.published, ...fields } })
  assert.throws(() => checkScion(change({ 162: 1, 164: 2 }), generic), /only generic melee dispatch/u)
  assert.throws(() => checkScion(change({ 171: 3 }), generic), /did not start ViseAI/u)
  assert.equal(checkScion(change({ 162: 1, 163: 0, 169: 3, 170: 1 }), owner).bridgeCalls, 1)
  const graph = { roots: ['Scion', 'Overlay', 'ViseAI'], packages: [], errors: [] }
  const packageGraphSha256 = createHash('sha256').update(JSON.stringify(graph)).digest('hex')
  assert.doesNotThrow(() => requireT11PackagePins({ packageEvidence: { before: graph } }, { ...generic, packageGraphSha256 }))
  const withoutOverlay = { ...graph, roots: ['Scion', 'ViseAI'] }
  assert.throws(() => requireT11PackagePins({ packageEvidence: { before: withoutOverlay } }, { ...generic, packageGraphSha256 }),
    /must use the scored Scion graph/u)
})
