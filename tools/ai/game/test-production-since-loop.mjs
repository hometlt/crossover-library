import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { observedProductionOrders, productionAbilityProducts } from './port-check-lib.mjs'
import { explainProductionUse, productionSinceLoop, replayTechEvents, verifyTechTargetGraph } from './tech-coverage.mjs'
import { resolveQueueCatalog } from './build-opening-catalog.mjs'
import { cascCatalogPackage } from './queue-casc.mjs'

const recipe = maker => ({ kind: 'CAbilTrain', maker, ability: 'Mutate' })

if (process.env.VISE_PROFILE_COMPARISON) test('explicit builder profile restores the reference production trace on current packages', () => {
  const dir = process.env.VISE_PROFILE_COMPARISON
  const read = name => readFileSync(join(dir, name + '.json'))
  const digest = data => createHash('sha256').update(data).digest('hex')
  const baseline = JSON.parse(read('prior-UED'))
  const installed = JSON.parse(read('current-UED'))
  const prepared = JSON.parse(read('fixture-UED'))
  const full = JSON.parse(read('profiles'))
  const control = JSON.parse(read('current'))
  const fixture = JSON.parse(read('ued-profile'))
  const previous = JSON.parse(read('../matchup/resolved'))
  assert.equal(baseline.catalogueSha256, digest(read('../matchup/resolved')))
  const changes = []
  for (const race of Object.keys(full.$catalog.races)) {
    for (const [i, unit] of full[race].types.entries()) {
      const prior = previous[race].types[i]
      if (JSON.stringify(unit.glossary) === JSON.stringify(prior.glossary)) continue
      assert.deepEqual(unit.glossary.weak, ['Marine'])
      assert.deepEqual(unit.glossary.strong, [])
      assert.equal(unit.glossary.evaluateAlias, prior.glossary.evaluateAlias)
      changes.push(unit.id)
      prior.glossary = unit.glossary
    }
    assert.deepEqual(full[race], previous[race])
  }
  assert.deepEqual(changes.sort(), ['GDIMissileTrooper', 'NodMilitantRocket', 'ScrinDisintegrator'])
  assert.deepEqual(full.UED, fixture.UED)
  assert.equal(full.$catalog.sha256, control.$catalog.sha256)
  assert.deepEqual(full.$catalog.races, control.$catalog.races)
  assert.equal(Object.keys(full.$catalog.races).length, 24)
  for (const race of Object.keys(full.$catalog.races)) {
    if (full.$catalog.offlineProfileFixtures.includes(race)) {
      assert.ok(full[race].profile && !control[race].profile)
      const graph = full.$catalog.graphs[full.$catalog.races[race].packageGraphSha256]
      assert.equal(graph.inputs.filter(i => i.package === 'offline-profile-fixture').length, 2)
    } else assert.deepEqual(full[race], control[race])
  }
  assert.equal(prepared.catalogueSha256, digest(read('ued-profile')))
  assert.equal(installed.catalogueSha256, digest(read('current')))
  // SimBuilderCall.galaxy is only linked when the profile requests it.
  assert.equal(prepared.galaxySha256, baseline.galaxySha256)
  assert.notEqual(prepared.galaxySha256, installed.galaxySha256)
  for (const key of ['runtimeInputs', 'kernelSha256', 'runnerSha256', 'morphCatalogSha256']) {
    assert.deepEqual(prepared[key], baseline[key])
    assert.deepEqual(prepared[key], installed[key])
  }
  assert.deepEqual(prepared.rows.map(r => r.air), [false, true])
  assert.deepEqual(installed.rows.map(r => r.air), [false, true])
  const trace = ({ graph, ...row }) => row
  assert.deepEqual(prepared.rows.map(trace), baseline.rows.map(trace))
  for (const row of prepared.rows) assert.ok(row.status === 'passed' && row.builderCalls > 0 && row.completed)
  for (const row of installed.rows) assert.ok(row.status === 'unresolved' && row.checkpoints.at(-1).fighters === 0)
})
const sources = {
  Swarmer: [recipe('Cocoon')],
  Guardian: [recipe('Hive')],
}
const make = (progress, products = ['Swarmer'], maker = 'Cocoon') => ({
  maker, tag: '786432', abilityId: 17, ability: 'Mutate', progress,
  products: products.map(name => ({ name, kind: 'unit' })),
})
const sample = (loop, productionOrders = [], queuedProductionOrders = []) =>
  ({ loop, productionOrders, queuedProductionOrders })
const evidence = samples => ({ replay: 'run', replayLoop: 300, samples,
  completions: new Map(), creators: new Map() })
const slice = (samples, after = 100) =>
  productionSinceLoop(['Swarmer'], sources, [evidence(samples)], after)

test('technology targets from a sealed campaign require the exact run graph', () => {
  const graph = 'a'.repeat(64)
  const identity = { roots: ['void', 'scion', 'vise'], packages: [['scion', 'b'.repeat(64)], ['vise', 'c'.repeat(64)]],
    builtInWithoutLocalBytes: ['void'] }
  const catalog = { expectedBaseBuild: 98745, bundledDataSource: 'SC2GameData reference XML',
    graphs: { [graph]: { identity, unavailableNativePackages: [] } },
    races: { Xayi: { faction: 'Xayid', packageGraphSha256: graph } } }
  const provenance = { faction: 'Xayid', raceId: 'Xayi', engineVersion: { baseBuild: 98745 }, controller: 'installed ViseAI', ...identity }
  assert.equal(verifyTechTargetGraph(catalog, 'Xayi', provenance).runGraphVerified, true)
  assert.equal(verifyTechTargetGraph(catalog, 'Xayi', undefined).runGraphVerified, false)
  assert.equal(verifyTechTargetGraph({ races: {} }, 'Xayi', provenance), null)
  assert.throws(() => verifyTechTargetGraph(catalog, 'Xayi', { ...provenance, roots: ['void', 'vise', 'scion'] }), /different.*graphs/u)
  assert.throws(() => verifyTechTargetGraph(catalog, 'Xayi', { ...provenance, packages: [['scion', 'd'.repeat(64)], identity.packages[1]] }), /different.*graphs/u)
  assert.throws(() => verifyTechTargetGraph(catalog, 'Xayi', { ...provenance, engineVersion: { baseBuild: 98310 } }), /different.*builds/u)
  assert.throws(() => verifyTechTargetGraph(catalog, 'Keir', provenance), /Missing pinned/u)
})

test('a catalog-free CASC mount is resolved separately from an absent mount', async () => {
  const paths = ['mods/art.sc2mod/base.sc2assets/metadata.xml', 'mods/art.sc2mod/enus.sc2data/enus.124',
    'mods/faction.sc2mod/base.sc2data/gamedata/unitdata.xml']
  const read = []
  const reader = { entryIndex: {
    lowerBound: key => paths.filter(name => name < key).length,
    keyAt: row => paths[row],
  }, readPath: async file => {
    read.push(file)
    return new TextEncoder().encode('<Catalog><CUnit id="TestProducer"/></Catalog>')
  } }
  const fromCasc = key => cascCatalogPackage(reader, key)
  const cache = new Map()
  const graph = { packages: [], roots: ['file:Mods/Art.SC2Mod', 'file:Mods/Faction.SC2Mod'] }
  const { resolved, nativePackages, unavailableNativePackages } = await resolveQueueCatalog('', graph, cache, () => true, fromCasc)
  assert.ok(resolved.resolve('Unit', 'TestProducer'))
  assert.deepEqual(nativePackages.map(({ indexedMembers, baseXmlMembers, selectedCatalogs }) =>
    [indexedMembers, baseXmlMembers, selectedCatalogs]), [[2, 0, 0], [1, 1, 1]])
  assert.deepEqual(unavailableNativePackages, [])
  assert.deepEqual(read, [paths[2]])
  const fixture = { schema: '<Catalog><CUser id="UniversalAI"/></Catalog>',
    instances: '<Catalog><CUser id="UniversalAI"><Instances Id="Example"/></CUser></Catalog>' }
  const staged = await resolveQueueCatalog('', graph, cache, () => true, fromCasc, fixture)
  assert.ok(staged.resolved.resolve('User', 'UniversalAI'))
  assert.deepEqual(staged.inputs.slice(-2).map(i => i.package), ['offline-profile-fixture', 'offline-profile-fixture'])
  assert.ok(!resolved.resolve('User', 'UniversalAI'))
  const conflict = { ...reader, readPath: async () => new TextEncoder().encode(fixture.schema) }
  await assert.rejects(resolveQueueCatalog('', graph, new Map(), () => true, key => cascCatalogPackage(conflict, key), fixture),
    /already present/)
  await assert.rejects(resolveQueueCatalog('', { packages: [], roots: ['file:Mods/Missing.SC2Mod'] }, cache, () => true, fromCasc),
    /absent from CASC/u)
})

test('the raw order observer keeps known queues whose progress was omitted by SC2', () => {
  const catalog = { unitNames: new Map([[12, 'Cocoon']]), abilityData: new Map([[17, { linkName: 'Mutate' }]]) }
  const products = productionAbilityProducts(new Map([[99, { name: 'Swarmer', abilityId: 17 }]]), [])
  const raw = [{ owner: 1, tag: '786432', unitType: 12, buildProgress: 1, orders: [
    { abilityId: 17 }, { abilityId: 17, progress: 0.5 }, { abilityId: 0 },
  ] }]
  assert.deepEqual(observedProductionOrders(raw, 1, catalog, products).map(order => order.progress), [0.5])
  assert.deepEqual(observedProductionOrders(raw, 1, catalog, products, true).map(order => order.progress), [0, 0.5])
})

test('only the interval after contact can prove a new order', () => {
  const result = slice([
    sample(95, [], [make(0)]),
    sample(100, [], [make(0)]),
    sample(106, [make(0.1)]),
    sample(110, [make(0.2, ['Swarmer'], 'CocoonReady')]),
    sample(112),
    sample(116, [], [make(0)]),
    sample(120, [make(0.2)]),
  ])
  assert.equal(result.comparedOrderIntervals, 5)
  const [{ orders, ordersStartedAfter }] = result.products
  assert.equal(orders[0].firstOrder.loop, 106, 'the crossing order is still reported as observed')
  assert.equal(ordersStartedAfter.length, 1)
  assert.deepEqual(ordersStartedAfter[0].firstOrder, { loop: 116, time: '0:05', progress: 0, afterObservationLoop: 112 })
})

test('a missing replay sample or an old report cannot prove a start across the gap', () => {
  const before = sample(98)
  const active = sample(104, [make(0.1)])
  const later = sample(110, [make(0.2)])
  const open = slice([before, active, later])
  assert.equal(open.products[0].ordersStartedAfter.length, 0)
  const gap = slice([sample(100), { loop: 102 }, active, later])
  assert.equal(gap.comparedOrderIntervals, 1)
  assert.equal(gap.products[0].ordersStartedAfter.length, 0)
  const old = slice([sample(100), { loop: 104, productionOrders: [] }, later])
  assert.equal(old.comparedOrderIntervals, 0)
  assert.equal(old.products[0].ordersStartedAfter.length, 0)
})

test('parallel orders with the same ability preserve known progress per lane', () => {
  const result = slice([
    sample(100, [make(0.4), make(0.8)]),
    sample(104, [make(0.85), make(0.45)]),
    sample(108, [make(0.9), make(0.1)]),
  ])
  assert.equal(result.comparedOrderIntervals, 2)
  assert.equal(result.products[0].ordersStartedAfter[0].firstOrder.loop, 108)
})

test('the producer resolves a shared ability only when the full catalog distinguishes the alternatives', () => {
  const rows = [evidence([sample(104, [make(0.5, ['Guardian', 'Swarmer'])])])]
  const score = catalog => explainProductionUse(['Swarmer'], catalog, rows, new Set()).targets[0]
  assert.equal(score(sources).status, 'command-observed')
  assert.equal(score({ ...sources, Guardian: [recipe('Cocoon')] }).status, 'not-observed')
  assert.equal(score({ Swarmer: sources.Swarmer }).status, 'not-observed')
})


const xayidOrder = { maker: 'XayidCocoon', tag: '4375707649', abilityId: 5094,
  ability: 'MutateXayidUnits', progress: 0.125, products: [{ name: 'Xayidling', kind: 'unit' }] }
const xayidCatalog = { Xayidling: [{ kind: 'CAbilTrain', maker: 'Worm', ability: 'MutateXayidUnits' }] }
const brood = [
  { event: 'UnitBorn', gameloop: 95, unitTagIndex: 308, unitTagRecycle: 1,
    controlPlayerId: 1, unitTypeName: 'Worm' },
  { event: 'UnitTypeChange', gameloop: 110, unitTagIndex: 308, unitTagRecycle: 1,
    unitTypeName: 'XayidCocoon' },
]
const birth = { event: 'UnitBorn', gameloop: 145, unitTagIndex: 402, unitTagRecycle: 1,
  controlPlayerId: 1, unitTypeName: 'Xayidling', creatorUnitTagIndex: 308, creatorUnitTagRecycle: 1,
  creatorAbilityName: 'MutateXayidUnits' }
const morphEvidence = (events, samples) => ({ ...evidence(samples), ...replayTechEvents(events, 1) })
const explainXayid = (events, samples) =>
  explainProductionUse(['Xayidling'], xayidCatalog, [morphEvidence(events, samples)], new Set()).targets[0]

test('resolves the recipe on a producer that changes form as the order enters its queue', () => {
  const response = explainXayid([...brood, birth], [sample(100), sample(112, [xayidOrder])])
  assert.equal(response.status, 'observed-command-and-same-producer-birth')
  const [order] = response.orders
  assert.equal(order.maker, 'Worm')
  assert.equal(order.observedMaker, 'XayidCocoon')
  assert.equal(order.makerTag, '4375707649')
  assert.equal(order.trackerMakerTag, '80740353')
  assert.deepEqual(order.makerTransition, { from: 'Worm', to: 'XayidCocoon', loop: 110 })
  assert.equal(order.makerCompletion.loop, 145)
})

test('a zero-progress mutation can be confirmed after contact without claiming a completed unit', () => {
  const samples = [sample(100), sample(112, [], [{ ...xayidOrder, progress: 0 }])]
  const score = productionSinceLoop(['Xayidling'], xayidCatalog, [morphEvidence(brood, samples)], 100)
  const [product] = score.products
  assert.equal(product.status, 'command-observed')
  assert.equal(product.ordersStartedAfter[0].maker, 'Worm')
  assert.equal(product.ordersStartedAfter[0].firstOrder.afterObservationLoop, 100)
  assert.deepEqual(product.completions, [])
})

test('an earlier morph, a reused handle, and a capture do not authorize a recipe alias', () => {
  const active = sample(112, [xayidOrder])
  assert.equal(explainXayid(brood, [sample(111), active]).status, 'not-observed')
  assert.equal(explainXayid(brood, [sample(100), { loop: 109 }, active]).status, 'not-observed')
  assert.equal(explainXayid(brood, [sample(100, [], [{ ...xayidOrder, progress: 0 }]), active]).status, 'not-observed')
  const capture = [2, 1].map((playerId, index) => ({
    event: 'UnitOwnerChange', gameloop: 111 + index, unitTagIndex: 308, unitTagRecycle: 1, controlPlayerId: playerId,
  }))
  assert.equal(explainXayid([...brood, ...capture], [sample(100), active]).status, 'not-observed')
  const recycled = { ...xayidOrder, tag: '4375707650' }
  assert.equal(explainXayid(brood, [sample(100), sample(112, [recycled])]).status, 'not-observed')
  const unverifiedPrefix = { ...xayidOrder, tag: '8670674945' }
  assert.equal(explainXayid(brood, [sample(100), sample(112, [unverifiedPrefix])]).status, 'not-observed')
})

test('exact producer matches retain a birth when the API tag has the observed prefix', () => {
  const sameForm = { ...xayidOrder, maker: 'Worm' }
  const result = explainXayid([brood[0], birth], [sample(105, [sameForm])])
  assert.equal(result.status, 'observed-command-and-same-producer-birth')
  assert.equal(result.orders[0].trackerMakerTag, '80740353')
  assert.equal(result.orders[0].observedMaker, undefined)
})
