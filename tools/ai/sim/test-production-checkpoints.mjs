import assert from 'node:assert/strict'
import test from 'node:test'
import { createHash } from 'node:crypto'
import { checkSiteProduction, checkSiteEconomy, checkPair, checkProbe, commonProductionInputs, checkMobileRelease, checkTargetPanel, checkYardExpansion, resolveAirTarget, verifyRoster } from './production-checkpoints.mjs'
import { productionMorphs } from './morph-catalog.mts'

test('mobile release binds the paid command, timer, spawned unit and deployed form', () => {
  const preparation = { prepare: 'Setup,Specialize2', release: 'Launch,Train2', seconds: 21 }
  const facts = { types: [{ deploy: { product: 1 } },
    { makes: [{ kind: 'train', product: 2, time: 0, preparation }] },
    { id: 'Carrier', cost: [50, 0], deploy: { product: 3, seconds: 30 } }, { id: 'Station' }] }
  const row = { start: [{ count: 1, type: 0 }], preparations: [
    { maker: 0, type: 'Carrier', cost: [50, 0], paidAt: 490, due: 511, uid: 8, ...preparation }],
    events: [{ uid: 8, type: 'Carrier', maker: 0, second: 511 }],
    outposts: [{ uid: 8, trained: 511, from: 'Carrier', into: 'Station', deployed: 553 }] }
  checkMobileRelease(row, facts)
  for (const change of [r => r.preparations[0].cost[0] *= 2, r => r.preparations[0].paidAt++,
    r => r.preparations[0].release = 'Other', r => r.preparations[0].prepare = 'Other',
    r => r.outposts[0].into = 'Other', r => r.outposts[0].deployed = 519, r => r.events[0].maker++,
    r => r.preparations.push(r.preparations[0]), r => { delete r.preparations; delete r.outposts }]) {
    const broken = structuredClone(row)
    change(broken)
    assert.throws(() => checkMobileRelease(broken, facts))
  }
})

test('yard admission binds deployment to payment, preparation, placement and a live second base', () => {
  const facts = { types: [
    { id: 'Base', structure: true, dropOff: true }, { deploy: { product: 2 } },
    { makes: [{ kind: 'train', product: 3 }, { kind: 'build', product: 0, time: 2 }] },
    { id: 'Carrier', deploy: { product: 4, seconds: 40.5 } }, { id: 'Station' },
  ], yards: [{ maker: 2, entry: 1, seconds: 40 }] }
  const outposts = [{ uid: 8, trained: 555, from: 'Carrier', into: 'Station' }]
  const row = { construction: 'yard', start: [{ type: 0, count: 1 }, { type: 1, count: 1 }],
    events: [{ uid: 8, type: 'Carrier', maker: 1, second: 555 }], outposts,
    expansion720: { preparations: [], outposts: [{ ...outposts[0], deployed: 606 }],
      checkpoints: [660, 720].map(second => ({ second, economy: { halls: 2 } })),
      halls: [{ uid: 12, maker: 1, type: 'Base', paidAt: 610, placedAt: 650, second: 652 }] } }
  assert.equal(checkYardExpansion(row, facts).waitForPayment, 4)
  for (const change of [r => r.halls.pop(), r => r.halls[0].paidAt++, r => r.halls[0].maker--,
    r => r.halls[0].second += 3, r => r.outposts[0].deployed = 611, r => r.checkpoints[1].economy.halls--,
    r => r.preparations.push({ paidAt: 520, due: 550 }), r => r.outposts[0].deployed = 605.5]) {
    const broken = structuredClone(row)
    change(broken.expansion720)
    assert.throws(() => checkYardExpansion(broken, facts))
  }
})

function pair() {
  return [false, true].map(air => {
    const type = air ? 'A' : 'B'
    const orders = Array.from({ length: 6 }, (_, i) => ({ uid: 3, type, second: 245 + 60 * i, count: 2, hits: air ? 3 : 1 }))
    const events = orders.flatMap(o => [0, 1].map(() => ({ maker: 3, type, second: o.second + 15 })))
    const checkpoints = Array.from({ length: 10 }, (_, i) => {
      const fighters = Math.max(0, i - 3) * 2
      return { second: (i + 1) * 60, fighters, aa: air ? fighters : 0, army: fighters ? { [type]: fighters } : {},
        bank: [10, 10], income: [10, 10], idle: 0 }
    })
    return { air, race: 'Test', checkpoints, orders, events, status: 'passed', firstAAOrder: air ? 245 : undefined,
      producerPauses: [], stock: [50, 0], spent: [50, 0], delta: [0, 0], balanced: true, sustained: true, completed: true,
      study: { seconds: 60 }, begin: 300, finish: 360, response: true, post: [{ aa: 0, total: 12 }, { aa: 12, total: 12 }] }
  })
}

test('army value uses completed units at each sample, including both members of a batch', () => {
  const rows = pair()
  const facts = { types: [{ id: 'A', cost: [50, 10] }, { id: 'B', cost: [25, 0] }] }
  const [ground, air] = checkPair(rows, facts).runs
  assert.deepEqual(ground.production.readyUnitValue, [[100, 0], [200, 0], [300, 0]])
  assert.deepEqual(air.production.readyUnitValue, [[200, 40], [400, 80], [600, 120]])
  facts.types[0].cost[0] = -1
  assert.throws(() => checkPair(rows, facts), /Invalid unit value/)
})

test('a ranked pair can choose different first studies from the same catalogue', () => {
  const rows = pair()
  const choices = [{ upgrade: 'Weapon', seconds: 60 }, { upgrade: 'Armor', seconds: 60 }]
  for (const [index, row] of rows.entries()) {
    row.study = choices[index]
    row.studyPeriod = 3
    row.studyLab = 3
    row.researchCandidates = choices
    row.rankedStudies = [{ ...row.study, uid: 3, origin: 'built', begin: 300, finish: 360, completed: true }]
  }
  assert.ok(checkPair(rows).passed)
  for (const [change, message] of [
    [row => { row.rankedStudies[0].upgrade = 'Other' }, /differs from catalogue/],
    [row => { row.rankedStudies[0].finish++ }, /research interval/],
    [row => { row.rankedStudies[0].completed = false }, /completion/],
    [row => { row.rankedStudies[0].uid++ }, /differs from production evidence/],
    [row => { row.rankedStudies.push(row.rankedStudies[0]) }, /Repeated ranked study/],
    [row => { row.rankedStudies.push({ ...row.rankedStudies[0], ...choices[0], begin: 303, finish: 363 }) },
      /research interval/],
    [row => { delete row.rankedStudies }, /Different research modes/],
  ]) {
    const broken = structuredClone(rows)
    change(broken[1])
    assert.throws(() => checkPair(broken), message)
  }
})

test('a later ranked upgrade also needs an affected fighter at the time of purchase', () => {
  const rows = pair()
  const choices = [{ upgrade: 'Range', seconds: 60, affected: ['A', 'B'] },
    { upgrade: 'Armor', seconds: 90, affected: ['A', 'B'] }]
  for (const row of rows) {
    row.study = choices[0]
    row.studyPeriod = 3
    row.studyLab = 3
    row.researchCandidates = choices
    row.rankedStudies = choices.map((study, index) => ({ ...study, uid: 3, origin: 'built',
      begin: 300 + 60 * index, finish: 300 + 60 * index + study.seconds, completed: true }))
  }
  assert.ok(checkPair(rows).passed)
  choices[1].affected.splice(0, 2, 'A')
  assert.throws(() => checkPair(rows), /Missing ready beneficiary for Armor at 360/)
})

test('research timing distinguishes ordered and ready beneficiaries and checks the catalogue and lab', () => {
  const rows = pair()
  const study = { maker: 'Lab', upgrade: 'Range', card: true, price: [100, 100], seconds: 60, affected: ['A'] }
  const facts = { types: [{ id: 'Home' }], studies: [study] }
  for (const row of rows) {
    row.start = [{ type: 0, count: 1 }]
    row.study = structuredClone(study)
    row.begin = 250
    row.finish = 310
    row.events.push({ type: 'Lab', second: 249, uid: 1 })
    for (const c of row.checkpoints) c.research = c.second > row.begin ? row.finish : 0
  }
  const result = checkPair(rows, facts)
  assert.equal(result.runs[0].production.researchTiming.beneficiaries, 0)
  assert.deepEqual(result.runs[1].production.researchTiming, { labReady: 249, begin: 250, finish: 310,
    secondsRemaining: 290, firstOrder: 245, firstReady: 260, beneficiaries: 12 })
  const managed = structuredClone(rows)
  managed[1].studyLab = 1
  assert.throws(() => checkPair(managed, facts), /managed study/)
  Object.assign(managed[1], { begin: 260, finish: 320 })
  for (const c of managed[1].checkpoints) c.research = c.second > 260 ? 320 : 0
  assert.ok(checkPair(managed, facts).passed)
  const fast = structuredClone(managed)
  Object.assign(fast[1], { begin: 261, finish: 321 })
  for (const c of fast[1].checkpoints) c.research = c.second > 261 ? 321 : 0
  assert.throws(() => checkPair(fast, facts), /managed study/)
  fast[1].studyPeriod = 3
  assert.throws(() => checkPair(fast, facts), /Mixed study/)
  fast[0].studyPeriod = 3
  assert.ok(checkPair(fast, facts).passed)
  for (const trial of fast) trial.studyPeriod = 1
  assert.throws(() => checkPair(fast, facts), /Invalid study period/)
  managed[1].studyLab = 0
  assert.throws(() => checkPair(managed, facts), /producer/)
  for (const [bad, pattern] of [
    [row => { row.events.at(-1).second = 251 }, /lab/],
    [row => { row.study.price[0]++ }, /catalogue/],
    [row => { row.checkpoints[4].research = 0 }, /clock/],
  ]) {
    const changed = structuredClone(rows)
    changed.forEach(bad)
    assert.throws(() => checkPair(changed, facts), pattern)
  }
})

test('worker supply delay is cumulative, bounded and independent of full cap samples', () => {
  const rows = pair()
  for (const row of rows) {
    row.fullSupply = [{ from: 48, through: 67, cap: 14 }]
    for (const c of row.checkpoints) c.economy = { workerSupplyBlocked: c.second >= 480 ? 2 : 0 }
  }
  assert.deepEqual(checkPair(rows).runs[0].production.workerSupplyBlocked, [0, 2, 2])
  for (const value of [undefined, 1, 2.5, 63]) {
    rows[1].checkpoints.at(-1).economy.workerSupplyBlocked = value
    assert.throws(() => checkPair(rows), /Invalid worker supply delay/)
  }
})

test('post-contact windows split full supply across boundaries and sum idle producer seconds', () => {
  const rows = pair()
  for (const row of rows) {
    row.fullSupply = [{ from: 240, through: 241, cap: 10 }, { from: 359, through: 362, cap: 10 }]
    for (const c of row.checkpoints) {
      c.supply = [[240, 360].includes(c.second) ? 10 : 9, 10]
      c.active = c.second * 2
      c.idle = c.second
    }
    row.producerPauses = [{ empty: 600, waiting: 590 }]
  }
  const windows = checkPair(rows).runs[0].production.windows
  assert.deepEqual(windows.map(w => [w.through, w.full, w.active, w.idle, w.fighters]),
    [[360, 3, 240, 120, 4], [480, 2, 240, 120, 4], [600, 0, 240, 120, 4]])
  assert.deepEqual(windows[0].spent, [0, 0])
  for (const row of rows) {
    row.supplyWaits = [{ second: 241, producers: 0, recipes: 1 }, { second: 360, producers: 2, recipes: 3 },
      { second: 361, producers: 1, recipes: 1 }]
    for (const c of row.checkpoints) {
      c.supplyWaits = c.second < 360 ? 0 : c.second === 360 ? 2 : 3
      c.supplyRecipes = c.second < 241 ? 0 : c.second < 360 ? 1 : c.second === 360 ? 4 : 5
    }
  }
  assert.deepEqual(checkPair(rows).runs[0].production.windows.map(w => [w.waitSeconds, w.supplyWaits, w.supplyRecipes]),
    [[1, 2, 4], [1, 1, 1], [0, 0, 0]])
  for (const change of [r => r.supplyWaits[1].producers++, r => r.supplyWaits[0].second = 360,
    r => r.supplyWaits[2].recipes = 0, r => r.checkpoints.at(-1).supplyRecipes++, r => delete r.supplyWaits]) {
    const altered = structuredClone(rows)
    change(altered[1])
    assert.throws(() => checkPair(altered), /supply/)
  }
  rows[1].fullSupply[1].from = 241
  assert.throws(() => checkPair(rows), /interval/)
  rows[1].fullSupply[1].from = 361
  assert.throws(() => checkPair(rows), /sample/)
})

test('production separates sampled halls, paid fighters, tail gaps and post-signal spending', () => {
  const rows = pair()
  for (const row of rows) {
    for (const c of row.checkpoints) c.economy = { halls: c.second >= 420 ? 2 : 1 }
    row.checkpoints.at(-1).income = [110, 20]
    row.spent = [150, 10]
    row.events.push({ second: 100, type: 'Factory' })
  }
  assert.deepEqual(checkPair(rows).runs[0].production, {
    firstFighter: 260, longestGapAfterFirst: 60, firstMultipleHallsSample: 420,
    halls: [1, 2, 2], spentAfterSignal: [100, 10],
  })
  delete rows[0].checkpoints.at(-1).economy
  assert.throws(() => checkPair(rows), /Incomplete hall census/)
})

test('paid hall morph retains identity, needs a completed lab and occupies the whole interval', () => {
  const hall = { structure: true, dropOff: true, food: 10, makes: [] }
  const upgrade = { ability: 'Advance', product: 2, time: 90, requirement: 'NeedLab',
    execution: { button: 'Advance', validators: [] } }
  const facts = { types: [{ makes: [] }, { ...hall, id: 'Hall', cost: [250, 0], structureMorphs: [upgrade] },
    { ...hall, id: 'Keep', cost: [400, 100] }, { id: 'Lab', makes: ['A', 'B'].map((slot, i) =>
      ({ kind: 'train', product: 4 + i, command: { ability: 'Train', slot }, technology: { units: [2] } })) },
    { id: 'A', makes: [] }, { id: 'B', makes: [] }],
    races: [{ start: [{ type: 1, count: 1 }] }], morphGates: { NeedLab: { use: 'lab', nodes: {
      lab: { kind: 'CRequirementCountUnit', count: { link: 'Lab', state: 'CompleteOnly' } } } } } }
  const rows = pair()
  for (const row of rows) {
    row.start = facts.races[0].start
    row.events.push({ second: 140, type: 'Lab', uid: 3 })
    for (const o of row.orders) o.command = 'Train,' + o.type
    row.morphs = [{ uid: 0, from: 'Hall', to: 'Keep', second: 155, readyAt: 245, completed: true,
      command: 'Advance', cost: [150, 100] }]
  }
  assert.ok(checkPair(rows, facts).passed)
  for (const change of [r => { r.morphs[0].cost[1]-- }, r => { r.morphs[0].readyAt-- },
    r => { r.morphs[0].uid = 1 }, r => { r.morphs[0].completed = false },
    r => { r.events.pop() }, r => { r.morphs.push(r.morphs[0]) },
    r => { r.orders.push({ uid: 0, second: 244 }) }, r => { delete r.morphs },
    r => { r.orders[0].second = 244 }, r => { r.orders[0].command = 'Wrong' }]) {
    const changed = structuredClone(rows)
    changed.forEach(change)
    assert.throws(() => checkPair(changed, facts))
  }
  for (const change of [u => { u.execution.validators.push('Spatial') }, u => { u.execution.automatic = true },
    u => { u.time = 0 }, u => { u.requirement = 'Unknown' }]) {
    const altered = structuredClone(facts)
    change(altered.types[1].structureMorphs[0])
    assert.deepEqual(productionMorphs(altered).edges, [])
  }
  const spawn = { product: 5, count: 1, start: 0, max: 3, period: 15, requirement: 'SharedSpawn' }
  facts.types[1].spawn = { ...spawn }
  facts.types[2].spawn = { ...spawn }
  assert.equal(productionMorphs(facts).edges.length, 1)
  for (const change of [rule => { rule.period++ }, rule => { rule.requirement = 'AnotherSpawn' }]) {
    const altered = structuredClone(facts)
    change(altered.types[2].spawn)
    assert.deepEqual(productionMorphs(altered).edges, [])
  }
})

test('a shared queue accounts for workers, fighters and idle time exactly once', () => {
  const rows = pair()
  const facts = { types: [{ id: 'Shared', makes: [{ kind: 'train', product: 1 }, { kind: 'train', product: 2 }] },
    { id: 'Worker', harvests: true }, { id: 'Fighter' }] }
  for (const row of rows) {
    Object.assign(row.checkpoints.at(-1), { active: 120, idle: 10 })
    row.producerPauses = [{ uid: 3, type: 'Shared', empty: 10, waiting: 7, queueSeconds: { Worker: 80, Fighter: 30 } }]
  }
  assert.ok(checkPair(rows, facts).passed)
  const queue = rows[1].producerPauses[0].queueSeconds
  assert.deepEqual(checkPair(rows, facts).runs[1].production.sharedQueues,
    [{ uid: 3, type: 'Shared', harvesters: 80, other: 30, empty: 10, waiting: 7 }])
  queue.Worker++
  assert.throws(() => checkPair(rows, facts), /double-counted/)
  queue.Worker--
  queue.Other = 1
  assert.throws(() => checkPair(rows, facts), /Unknown queued product/)
})

test('a stalled final minute counts until the end of the campaign', () => {
  const rows = pair()
  for (const row of rows) {
    row.status = 'open'
    row.sustained = false
    row.events.splice(-2)
    row.checkpoints[9] = { ...row.checkpoints[8], second: 600 }
    row.post = [{ aa: 0, total: 10 }, { aa: 10, total: 10 }]
  }
  const result = checkPair(rows)
  assert.equal(result.passed, false)
  assert.equal(result.runs[0].production.longestGapAfterFirst, 100)
  assert.equal(result.runs[0].production.firstMultipleHallsSample, null)
})

test('one campaign needs matching catalogues, runners, sources, kernels and dependencies', () => {
  const digest = 'a'.repeat(64), other = 'b'.repeat(64)
  const inputs = { catalogueSha256: digest, runnerSha256: digest, galaxySha256: digest,
    kernelSha256: digest, runtimeInputs: { compiler: digest } }
  assert.deepEqual(commonProductionInputs([{ inputs }, { inputs: structuredClone(inputs) }]), inputs)
  assert.throws(() => commonProductionInputs([3, 5].map(studyPeriod => ({ inputs: { ...inputs, studyPeriod } }))), /Different campaign/)
  for (const key of Object.keys(inputs)) {
    const changed = { ...inputs, [key]: key === 'runtimeInputs' ? { compiler: other } : other }
    assert.throws(() => commonProductionInputs([{ inputs }, { inputs: changed }]), /Different campaign/)
    delete changed[key]
    assert.throws(() => commonProductionInputs([{ inputs: changed }]))
  }
})

test('roster proof checks actual Galaxy variants, common sources and the complete race list', () => {
  const hash = s => createHash('sha256').update(s).digest('hex')
  const read = name => name + ' source'
  const row = (race, ...extra) => {
    const galaxyFiles = ['Army.galaxy', 'Economy.galaxy', 'sim/SimProduction.galaxy', ...extra]
      .sort((a, b) => a.localeCompare(b))
    return { race, inputs: { galaxyFiles,
      galaxySha256: hash(JSON.stringify(Object.fromEntries(galaxyFiles.map(f => [f, read(f)])))),
      catalogueSha256: hash('catalog'), runnerSha256: hash(read('sim/runtime-map.ts')),
      morphCatalogSha256: hash(read('sim/morph-catalog.mts')), kernelSha256: hash('kernel'),
      runtimeInputs: { compiler: hash('compiler') } } }
  }
  const cases = [row('A'), row('B', 'sim/SimBuilderCall.galaxy'), row('C', 'sim/SimProductionMorph.galaxy')]
  const names = ['A', 'B', 'C']
  assert.equal(Object.keys(verifyRoster(cases, names, read).sourceSets).length, 3)
  assert.equal(Object.keys(verifyRoster([row('A'), row('D', 'sim/SimAddons.galaxy', 'sim/SimBuffs.galaxy', 'sim/SimLanes.galaxy')], ['A', 'D'], read).sourceSets).length, 2)
  const ranked = names.map(name => row(name, 'tactics/Upgrades.galaxy'))
  assert.equal(Object.keys(verifyRoster(ranked, names, read).sourceSets).length, 1)
  assert.throws(() => verifyRoster(names.map(name => row(name, 'tactics/Other.galaxy')), names, read))
  assert.throws(() => commonProductionInputs(cases), /Different campaign/)
  assert.throws(() => verifyRoster(cases.slice(1), names, read), /roster/)
  assert.throws(() => verifyRoster([cases[0], cases[0], cases[2]], names, read), /roster/)
  assert.throws(() => verifyRoster([...cases.slice(0, 2), row('C', 'Other.galaxy')], names, read), /Different campaign/)
  assert.throws(() => verifyRoster(cases, names, f => f.includes('Builder') ? 'changed' : read(f)), /Different Galaxy/)
  assert.throws(() => verifyRoster(cases, names, f => f.endsWith('.ts') ? 'changed' : read(f)))
  cases[1].inputs.galaxyFiles.push('../Other.galaxy')
  assert.throws(() => verifyRoster(cases, names, read))
})

test('a successful conditional pair cannot count as a verified faction', () => {
  const trial = { race: 'Test', status: 'unresolved', missing: ['Gate'], hypothetical: pair() }
  const facts = { missingRequirements: [{ requirement: 'Gate' }] }
  const result = checkProbe(trial, facts)
  assert.ok(result.hypothetical.passed)
  assert.equal(result.passed, false)
  assert.throws(() => checkProbe(trial, {}), /Unknown missing/)
  assert.throws(() => checkProbe({ ...trial, race: 'Other' }, facts))
  assert.throws(() => checkProbe({ ...trial, status: 'passed' }, facts))
})

test('the production ledger checks producer, timing and paid quantity in both worlds', () => {
  assert.equal(checkPair(pair()).passed, true)
  for (const change of [r => { r.orders[0].count = 1 }, r => { r.events[1].maker = 4 },
    r => { r.orders[0].second = 260 }, r => { r.stock[0] = 100 }, r => { r.response = false }]) {
    const rows = pair()
    change(rows[1])
    assert.throws(() => checkPair(rows))
  }
})

test('an air target shared by two races needs an explicit catalogue scope', () => {
  const catalog = { Terr: { types: [{ id: 'Liberator', speed: 2 }] }, Synd: { types: [{ id: 'Liberator', speed: 3 }] } }
  assert.throws(() => resolveAirTarget(catalog, 'Liberator'), /ambiguous/)
  assert.throws(() => resolveAirTarget(catalog, 'Prot/Liberator'), /Missing/)
  assert.deepEqual(resolveAirTarget(catalog, 'Terr/Liberator'), { id: 'Terr/Liberator', speed: 2 })
  assert.equal(resolveAirTarget(catalog, 'Synd/Liberator').speed, 3)
  assert.equal(catalog.Terr.types[0].id, 'Liberator')
})

test('target verification separates plane filters from a usable direct attack', () => {
  const target = { id: 'Air', combat: { flies: true }, speed: 2,
    battle: { life: 10, armor: 0, shields: 0, shieldArmor: 0, radius: 1, attributes: [] } }
  const weapon = { filters: 'Air', period: 2, range: 5, hits: [] }
  const facts = { types: [{ id: 'A', combat: { hits: 3 }, battle: { attributes: [], weapons: [weapon] } },
    { id: 'B', combat: { hits: 1 } }] }
  const result = checkPair(pair(), facts, target)
  assert.equal(result.passed, false)
  assert.deepEqual(result.direct.replies[1].unverified, { A: 12 })
  const projection = { id: 'Conditional', filters: 'Air', period: 1, range: 6,
    hits: [{ damage: 7, filters: 'Air', validators: [], bonuses: {} }] }
  facts.types[0].battle.candidateLocations = [{ effect: 'Right', missing: 'TargetUnit', weapon: projection }]
  facts.types[0].battle.candidateWeaponLinks = [{ original: '##id##CP', candidate: 'ConditionalCP', weapon: projection }]
  const unresolved = checkPair(pair(), facts, target)
  assert.equal(unresolved.passed, false)
  const reply = unresolved.direct.replies[1]
  assert.equal(reply.count, 0)
  assert.deepEqual(reply.evidence.A.locations, [{ effect: 'Right', missing: 'TargetUnit', weapon: 'Conditional' }])
  assert.deepEqual(reply.evidence.A.links, [{ original: '##id##CP', candidate: 'ConditionalCP', weapon: 'Conditional' }])
  delete facts.types[0].battle.candidateLocations
  delete facts.types[0].battle.candidateWeaponLinks
  weapon.hits.push({ damage: 4, filters: 'Ground', validators: [], bonuses: {} })
  assert.equal(checkPair(pair(), facts, target).passed, false)
  weapon.hits[0].filters = 'Air'
  facts.types[0].battle.directHits = [{ set: 'Impact', effect: 'Hit', omitted: ['Extra'], weapon }]
  facts.types[0].battle.weapons = []
  const partial = checkPair(pair(), facts, target)
  assert.equal(partial.passed, true)
  assert.deepEqual(partial.direct.replies[1].evidence.A.directOnly.omitted, ['Extra'])
  facts.types[0].battle.directHits[0].floor = { minimum: 4 }
  const lower = checkPair(pair(), facts, target).direct.replies[1].evidence.A
  assert.equal(lower.minimumRate, partial.direct.replies[1].evidence.A.rate)
  assert.ok(lower.minimumRate > 0 && !('rate' in lower))
  assert.equal(facts.types[0].battle.weapons.length, 0)
  facts.types[0].battle.weapons = [weapon]
  delete facts.types[0].battle.directHits
  assert.equal(checkPair(pair(), facts, target).passed, true)
  assert.equal(checkPair(pair(), facts, target).direct.robust, true)
  const points = checkPair(pair(), facts, target).direct.checkpoints
  assert.deepEqual(points.map(({ second, totals, verified, robust, minGain }) => [second, totals, verified, robust, minGain]),
    [[360, [4, 4], [{}, { A: 4 }], true, 4], [480, [8, 8], [{}, { A: 8 }], true, 8]])
  const other = { ...target, id: 'Other', battle: { ...target.battle, attributes: ['Armored'] } }
  assert.deepEqual(checkTargetPanel(pair(), facts, [target]), checkPair(pair(), facts, target))
  assert.throws(() => checkTargetPanel(pair(), facts, [target, target]), /distinct/)
  assert.equal(checkTargetPanel(pair(), facts, [target, other]).passed, true)
  weapon.filters = 'Air;Armored'
  const restricted = checkTargetPanel(pair(), facts, [target, other])
  assert.equal(restricted.direct.robust, true)
  assert.equal(restricted.additionalTargets[0].robust, false)
  assert.equal(restricted.passed, false)
  weapon.filters = 'Air'
  facts.types[0].combat.attackCommand = false
  assert.throws(() => checkPair(pair(), facts, target), /Order mask/)
  facts.types[0].combat.attackCommand = true
  const rows = pair()
  facts.types.push({ id: 'C', combat: { hits: 3 } })
  function addUnknown(row, count) {
    const hit = { uid: 4, type: 'C', second: 246, count, hits: 3 }
    row.orders.push(hit)
    for (let i = 0; i < count; i++) row.events.push({ maker: 4, type: 'C', second: 261 })
    for (const point of row.checkpoints.slice(4)) {
      point.army.C = count
      point.fighters += count
      point.aa += count
    }
    const post = rows[1].post[Number(row.air)]
    post.aa += count
    post.total += count
  }
  addUnknown(rows[0], 12)
  addUnknown(rows[1], 1)
  const uncertain = checkPair(rows, facts, target)
  assert.equal(uncertain.direct.improved, true)
  assert.equal(uncertain.direct.replies[0].possible, 12)
  assert.equal(uncertain.direct.minGain, 1)
  assert.equal(uncertain.direct.robust, true)
  facts.types.push({ id: 'D', combat: { hits: 3 } })
  rows[1].orders.at(-1).type = rows[1].events.at(-1).type = 'D'
  for (const point of rows[1].checkpoints.slice(4)) {
    delete point.army.C
    point.army.D = 1
  }
  assert.equal(checkPair(rows, facts, target).direct.robust, false)
  assert.equal(checkPair(rows, facts, target).passed, false)
  assert.equal(checkPair(rows, facts).passed, true)
})

test('production capacity comes from the matching completed source at catalogue speed', () => {
  const rows = pair()
  for (const row of rows) row.start = [{ type: 1, count: 2 }]
  const grant = { pool: 'Shared', cap: 1, cooldown: 30, consumers: [{ product: 'A' }] }
  const facts = { types: [{ id: '' }, { id: 'Source', warpSources: [grant], spawn: { product: 2, count: 1, start: 1, period: 35 } },
    { id: 'Maker', makes: [{ product: 3, warp: { pool: 'Shared', materialize: 15 } }] }, { id: 'A' }] }
  const first = { second: 240, source: 1, pool: 'Shared', change: 1 }
  const spend = { ...first, second: 245, maker: 3, change: -1 }
  const next = { ...first, second: 290 }
  for (const row of rows) row.start.push({ type: 2, count: 2 })
  rows[1].events.push({ second: 250, uid: 6, maker: 0, type: 'Source' },
    { second: 250, uid: 4, maker: 6, spawned: true, type: 'Maker' })
  rows[1].charges = [first, spend, next]
  const result = checkPair(rows, facts)
  assert.deepEqual(result.runs[1].capacity.map(s => [s.pool, s.granted, s.spent]), [['Shared', 2, 1], ['Maker', 1, 0]])
  for (const bad of [[first, spend, { ...next, second: 289 }], [first, next], [{ ...first, pool: 'Other' }]]) {
    rows[1].charges = bad
    assert.throws(() => checkPair(rows, facts), /cooldown|capacity|charge source/)
  }
  rows[1].charges = [first, spend]
  grant.cooldown = 5
  rows[1].charges.push({ ...next, second: 255 })
  assert.throws(() => checkPair(rows, facts), /capacity/)
  rows[1].charges.pop()
  facts.types[2].makes[0].warp.materialize++
  assert.throws(() => checkPair(rows, facts), /completion/)
  facts.types[2].makes[0].warp.materialize--
  grant.consumers = []
  assert.throws(() => checkPair(rows, facts), /consumer/)
  rows[1].charges = []
  rows[1].events.push({ ...rows[1].events.at(-1), uid: 5, second: 284 })
  assert.throws(() => checkPair(rows, facts), /schedule/)
  rows[1].events.at(-1).second = 285
  assert.equal(checkPair(rows, facts).runs[1].capacity[0].granted, 2)
  rows[1].events.at(-1).type = 'Other'
  assert.throws(() => checkPair(rows, facts), /spawn product/)
})

test('a shared charge requires an earlier grant on the same source and a distinct order', () => {
  const rows = pair()
  for (const r of rows) r.start = [{ type: 1, count: 2 }]
  const grant = { source: 1, pool: 'A', second: 240, change: 1 }
  const spend = { ...grant, second: 245, maker: 3, change: -1 }
  rows[1].charges = [grant, spend]
  assert.equal(checkPair(rows).passed, true)
  for (const charges of [[spend], [{ ...grant, second: 246 }, spend], [grant, { ...spend, pool: 'B' }], [grant, grant, spend, spend]]) {
    rows[1].charges = charges
    assert.throws(() => checkPair(rows))
  }
})

test('site income must increase at ready halls in the same minute, with strict worker thresholds', () => {
  const points = Array.from({ length: 30 }, (_, i) => {
    const n = i + 1
    return { second: n * 60, income: [n * 15, n], active: n * 4, idle: n * 3, economy: { workerSupplyBlocked: n === 30 ? 54 : 0 },
      expansion: { sites: [0, 1, 2].map(k => ({ ready: i >= k, delivered: [5 * n, k ? 0 : n] })),
        workerSeconds: n * 100, idleWorkers: n * 3, emptyAtMax: n, emptyAtTemporaryCap: n, emptyWithRoom: n } }
  })
  const report = { scenario: 'SiteEconomyChain', economySites: 3, rows: [false, true].map(air => ({
    race: 'fixture', air, checkpoints: points.slice(0, 10), research840: { checkpoints: points.slice(10, 14) },
    researchExtended: { through: 1800, checkpoints: points.slice(14) } })) }
  const observe = () => checkSiteEconomy(report).branches[0]
  const result = observe()
  assert.equal(result.dispatch, undefined)
  const mixed = structuredClone(report)
  for (const p of points) p.expansion.dispatch = { open: 0, considered: 0, issued: 0, refused: 0 }
  assert.equal(observe().dispatch.unusedFraction, null)
  mixed.rows[1] = report.rows[1]
  assert.throws(() => checkSiteEconomy(mixed), /Mixed dispatch coverage/)
  for (const [i, p] of points.entries()) p.expansion.dispatch = { open: 4 * i, considered: 3 * i, issued: i, refused: i }
  assert.deepEqual(observe().dispatch, { open: 116, held: 29, issued: 29, skipped: 29, refused: 29, unusedFraction: 0.75 })
  for (const change of [q => delete q.dispatch, q => q.dispatch.refused++, q => q.dispatch.issued = -1,
    q => q.dispatch.open = 1.5, q => q.dispatch.considered = 5, q => q.dispatch.issued = 2]) {
    const broken = structuredClone(report)
    change(broken.rows[0].checkpoints[0].expansion)
    assert.throws(() => checkSiteEconomy(broken))
  }
  // Each cumulative snapshot is plausible, but it cannot spend an earlier unused opportunity.
  const backdated = structuredClone(report)
  backdated.rows[0].researchExtended.checkpoints.at(-1).expansion.dispatch.issued += 2
  assert.throws(() => checkSiteEconomy(backdated))
  const legacy = structuredClone(report)
  for (const [i, p] of points.entries()) p.expansion.dispatch.reasons = {
    unknown: 0, specialist: 0, airSupply: 0, refill: Math.floor(i / 2), airGas: 0,
    groundShare: i % 2 + Math.floor(i / 2), airSavings: 0, mixed: 0,
  }
  assert.equal(observe().dispatch.reasons.refill, 14)
  assert.equal(observe().dispatch.reasons.groundShare, 15)
  legacy.rows[1] = report.rows[1]
  assert.throws(() => checkSiteEconomy(legacy), /Mixed dispatch reasons/)
  for (const change of [q => delete q.reasons, q => delete q.reasons.airGas, q => q.reasons.extra = 0,
    q => q.reasons.airSupply++, q => q.reasons.refill--, q => q.reasons.mixed = 0.5,
    q => { q.reasons.refill -= 2; q.reasons.groundShare += 2 }]) {
    const broken = structuredClone(report)
    change(broken.rows[0].researchExtended.checkpoints.at(-1).expansion.dispatch)
    assert.throws(() => checkSiteEconomy(broken))
  }
  const idle = structuredClone(report)
  const samples = r => [...r.checkpoints, ...r.research840.checkpoints, ...r.researchExtended.checkpoints]
  for (const [i, point] of samples(idle.rows[0]).entries()) {
    point.expansion.idleReasons = { unexamined: 0, noSlot: i + 1, full: 2 * (i + 1), unreachable: 0, selected: 0 }
  }
  assert.equal(checkSiteEconomy(idle).branches[0].idleReasons.full, 60)
  const stocked = structuredClone(idle)
  stocked.mineralsPerPatch = 1500
  for (const point of samples(stocked.rows[0])) {
    const e = point.expansion
    e.workers = 12
    e.target = 16
    for (const site of e.sites) {
      site.minerals = { initial: 12000, left: 12000 - site.delivered[0], patches: 8,
        slots: site.ready ? 16 : 0, assigned: site.ready ? 4 : 0, free: site.ready ? 12 : 0 }
    }
  }
  const measured = checkSiteEconomy(stocked).branches[0]
  assert.equal(measured.firstIdleBy, 60)
  assert.equal(measured.firstDepletionBy, null)
  assert.equal(measured.milestones.at(-1).minerals.free, 36)
  for (const change of [m => m.initial++, m => m.left++, m => m.free--, m => m.patches--,
    m => m.assigned = -1, m => delete m.slots]) {
    const broken = structuredClone(stocked)
    change(broken.rows[0].checkpoints[5].expansion.sites[0].minerals)
    assert.throws(() => checkSiteEconomy(broken))
  }
  const missingStock = structuredClone(stocked)
  delete missingStock.mineralsPerPatch
  assert.throws(() => checkSiteEconomy(missingStock))
  const partial = structuredClone(idle)
  partial.rows[1] = report.rows[1]
  assert.throws(() => checkSiteEconomy(partial), /Mixed idle coverage/)
  for (const change of [e => delete e.idleReasons, e => e.idleReasons.selected++,
    e => { e.idleReasons.noSlot -= 2; e.idleReasons.full += 2 }]) {
    const broken = structuredClone(idle)
    change(samples(broken.rows[0]).at(-1).expansion)
    assert.throws(() => checkSiteEconomy(broken))
  }
  assert.equal(result.sites[2].incomeAt, 240)
  assert.equal(result.allSitesMining, true)
  assert.equal(result.belowIdleTarget, false)
  assert.equal(result.belowBlockTarget, false)
  points.at(-1).expansion.idleWorkers--
  points.at(-1).economy.workerSupplyBlocked--
  assert.equal(observe().belowIdleTarget, true)
  assert.equal(observe().belowBlockTarget, true)
  for (const [i, point] of points.entries()) {
    point.expansion.sites[0].ready = i < 10
    point.expansion.sites[2].ready = i >= 10
  }
  assert.equal(observe().concurrent, 2)
  assert.equal(observe().allSitesMining, false)
  for (const change of [p => p.expansion.sites[0].delivered[0]++, p => p.expansion.emptyAtMax++,
    p => p.expansion.workerSeconds = 1, p => p.expansion.idleWorkers += 101, p => p.second++, p => p.expansion.sites.pop()]) {
    const broken = structuredClone(report)
    change(broken.rows[0].checkpoints[0])
    assert.throws(() => checkSiteEconomy(broken))
  }
  for (const p of points) {
    p.expansion.sites[0].ready = p.expansion.sites[2].ready = true
    p.expansion.sites[1].delivered[0] += p.expansion.sites[2].delivered[0]
    p.expansion.sites[2].delivered[0] = 0
  }
  assert.equal(observe().allSitesMining, false)
  assert.equal(observe().sites[2].incomeAt, null)
})

function siteReceipts() {
  const facts = { types: [{ id: 'A', cost: [75, 20], combat: { hits: 3 } }] }
  const order = (second, count = 1) => ({ second, uid: 4, type: 'A', count, hits: 3, paid: [75 * count, 20 * count] })
  const event = (second, uid) => ({ second, uid, type: 'A', maker: 4 })
  const points = Array.from({ length: 30 }, (_, i) => {
    const second = 60 * (i + 1)
    const aa = second < 660 ? 0 : second <= 840 ? 2 : 3
    return { second, fighters: aa, aa, army: aa ? { A: aa } : {} }
  })
  const row = { orders: [], events: [], checkpoints: points.slice(0, 10),
    research840: { orders: [order(600, 2), order(840)], events: [event(630, 5), event(630, 6)], checkpoints: points.slice(10, 14) },
    researchExtended: { orders: [order(1199), order(1799)], events: [event(870, 7), event(1230, 8)],
      checkpoints: points.slice(14), through: 1800 },
    recovery: { second: 1200, before: { fighters: 3, aa: 3 }, after: { fighters: 2, aa: 2 },
      removed: [{ uid: 6, type: 'A', antiAir: true }], orders: [order(1799)] } }
  return { row, facts }
}

test('site receipts distinguish payment, completed batches, in-flight replacements and the 600/840 boundaries', () => {
  const { row, facts } = siteReceipts()
  const result = checkSiteProduction(row, facts)
  // The fixture types carry no food: army supply stays at zero and is restored with the first arrival.
  assert.deepEqual(result.recovery, { restoredAt: 1230, missing: 0, missingAA: 0, armySupply: [0, 0], missingSupply: 0, restoredSupplyAt: 1230 })
  assert.deepEqual([result.firstAAOrder, result.firstReadyAA, result.restoredAA, result.pending], [600, 630, 1230, 1])
  assert.deepEqual(result.milestones[2].paid, [0, 0])
  assert.deepEqual(result.milestones[3].paidAA, [150, 40])
  assert.deepEqual(result.milestones[4].readyAA, [225, 60])
  assert.deepEqual(result.milestones[4].paidAA, [300, 80])
  assert.deepEqual(result.milestones.at(-1).paidAA, [375, 100])
  for (const mutate of [r => delete r.research840.orders, r => r.research840.orders[0].paid[1]--,
    r => r.research840.orders[0].second--, r => r.research840.orders[1].second++,
    r => r.research840.events[1].uid--, r => r.research840.events[0].maker++,
    r => r.research840.events[0].second = 600, r => r.research840.orders[1].second = 600,
    r => r.recovery.removed[0].uid = 8, r => r.researchExtended.checkpoints[5].aa++]) {
    const bad = structuredClone(row)
    mutate(bad)
    assert.throws(() => checkSiteProduction(bad, facts))
  }
})

test('a replacement order and a return to strength are independent observations', () => {
  const { row, facts } = siteReceipts()
  row.air = true
  row.status = 'passed'
  const r = row.recovery
  const point = row.researchExtended.checkpoints.find(p => p.second === r.second)
  point.bank = [90, 20]
  point.supply = [40, 50]
  Object.assign(r.before, { supply: [40, 50], bank: [90, 20] })
  r.after.supply = [39, 50]
  r.removed[0].supply = 1
  Object.assign(r, { released: 1, firstOrder: 1799, firstAAOrder: 1799, restored: true, restoredAA: true, passed: true })
  assert.equal(checkSiteProduction(row, facts).recovery.restoredAt, 1230)
  const drill = { second: 1200, count: 1 }
  assert.equal(checkSiteProduction(row, facts, drill).recovery.restoredAt, 1230)
  assert.throws(() => checkSiteProduction(row, facts, { ...drill, count: 2 }), /Loss count/)
  assert.throws(() => checkSiteProduction(row, facts, { ...drill, second: 1140 }), /Loss time/)
  assert.throws(() => checkSiteProduction({ ...row, recovery: undefined }, facts, drill), /Missing planned/)
  for (const change of [v => { delete v.passed; delete v.released }, v => v.firstOrder = 1230, v => delete v.firstAAOrder, v => v.restored = false,
    v => v.restoredAA = false, v => v.passed = false, v => delete v.passed, v => v.before.bank[0]++,
    v => v.before.supply[0]++, v => delete v.released, v => v.released++, v => v.removed[0].supply--, v => v.after.supply[1]++]) {
    const bad = structuredClone(row)
    change(bad.recovery)
    assert.throws(() => checkSiteProduction(bad, facts))
  }

  // A pending order is not a ready fighter. A failed drill is a valid observation.
  row.researchExtended.events.pop()
  for (const p of row.researchExtended.checkpoints.filter(p => p.second > r.second))
    p.fighters = p.aa = p.army.A = 2
  r.restored = r.restoredAA = r.passed = false
  assert.throws(() => checkSiteProduction(row, facts), /Failed drill/)
  row.status = 'unresolved'
  assert.deepEqual(checkSiteProduction(row, facts).recovery,
    { restoredAt: undefined, missing: 1, missingAA: 1, armySupply: [0, 0], missingSupply: 0, restoredSupplyAt: undefined })
  r.passed = true
  assert.throws(() => checkSiteProduction(row, facts), /recovery.passed/)
})

test('air recovery requires a fresh anti-air order even if an earlier batch restored the army', () => {
  const { row, facts } = siteReceipts()
  const r = row.recovery
  row.researchExtended.orders.pop()
  r.orders = []
  row.air = true
  Object.assign(r, { restored: true, restoredAA: true, passed: false })
  assert.equal(checkSiteProduction(row, facts).recovery.restoredAt, 1230)
  facts.types.push({ id: 'B', cost: [50, 0], combat: { hits: 1 } })
  const order = { second: 1200, uid: 8, type: 'B', count: 1, hits: 1, paid: [50, 0] }
  row.researchExtended.orders.push(order)
  r.orders.push(order)
  r.firstOrder = 1200
  assert.equal(checkSiteProduction(row, facts).pending, 1)
  r.passed = true
  assert.throws(() => checkSiteProduction(row, facts), /recovery.passed/)
  row.air = false
  assert.equal(checkSiteProduction(row, facts).pending, 1)
})

test('an entire paid fighter type missing from the census cannot masquerade as pending', () => {
  const facts = { types: [{ id: 'A', cost: [10, 0], combat: { hits: 1 } }] }
  const points = Array.from({ length: 15 }, (_, i) => ({ second: 60 * (i + 1), fighters: 0, aa: 0, army: {} }))
  const row = { orders: [{ second: 10, uid: 1, type: 'A', count: 1, paid: [10, 0], hits: 1 }],
    events: [], checkpoints: points.slice(0, 10),
    research840: { orders: [], events: [], checkpoints: points.slice(10, 14) },
    researchExtended: { through: 900, orders: [], events: [], checkpoints: points.slice(14) } }
  assert.equal(checkSiteProduction(row, facts).pending, 1)
  row.events.push({ second: 20, uid: 2, type: 'A', maker: 1 })
  assert.throws(() => checkSiteProduction(row, facts))
})

test('idle lines with supply room and the spendable bank are split by one reason each second', () => {
  const points = Array.from({ length: 30 }, (_, i) => {
    const n = i + 1
    return { second: n * 60, income: [n * 15, n], active: n * 4, idle: n * 3, economy: { workerSupplyBlocked: 0 },
      expansion: { sites: [{ ready: true, delivered: [15 * n, n] }, { ready: false, delivered: [0, 0] }], workerSeconds: n * 100, idleWorkers: 0,
        emptyAtMax: n, emptyAtTemporaryCap: n, emptyWithRoom: n,
        roomReasons: { noRecipe: 0, minerals: 0, gas: n - Math.floor(n / 2), supply: 0, reserved: 0, funded: Math.floor(n / 2) },
        bankSeconds: { open: 40 * n, high: 20 * n, highMinerals: 20 * n, highGas: 5 * n, withFundedLine: 2 * n, busy: 10 * n, unbuyable: 8 * n } } }
  })
  const report = { scenario: 'SiteEconomyChain', economySites: 2, rows: [false, true].map(air => ({
    race: 'fixture', air, checkpoints: points.slice(0, 10), research840: { checkpoints: points.slice(10, 14) },
    researchExtended: { through: 1800, checkpoints: points.slice(14) } })) }
  const branch = checkSiteEconomy(report).branches[0]
  // Open producer time: 120 active seconds less 30 at the cap and 30 at a temporary cap.
  assert.deepEqual([branch.lineIdle.open, branch.lineIdle.funded, branch.lineIdle.gas], [60, 15, 15])
  assert.equal(branch.lineIdle.belowLineTarget, false)
  assert.equal(branch.bankIdle.excessFraction, 60 / 1200)
  assert.equal(branch.bankIdle.belowBankTarget, true)
  assert.deepEqual(branch.milestones.at(-1).bankSeconds.busy, 300)
  const samples = r => [...r.checkpoints, ...r.research840.checkpoints, ...r.researchExtended.checkpoints]
  // The first measurement had one stock reason in place of minerals and gas.
  const legacy = structuredClone(report)
  // Both branches share the same point objects, so convert each point once.
  for (const p of new Set(legacy.rows.flatMap(samples))) {
    const { noRecipe, minerals, gas, supply, reserved, funded } = p.expansion.roomReasons
    p.expansion.roomReasons = { noRecipe, stock: minerals + gas, supply, reserved, funded }
    delete p.expansion.bankSeconds
  }
  const old = checkSiteEconomy(legacy).branches[0]
  assert.equal(old.lineIdle.stock, 15)
  assert.equal(old.bankIdle, undefined)
  for (const change of [e => e.roomReasons.funded++, e => { e.roomReasons.gas--; e.roomReasons.supply++ ; e.roomReasons.funded -= 2 },
    e => delete e.roomReasons.supply, e => delete e.roomReasons, e => delete e.bankSeconds,
    e => e.bankSeconds.busy++, e => e.bankSeconds.withFundedLine--, e => { e.bankSeconds.open += 61; e.bankSeconds.open -= 0 },
    e => { e.bankSeconds.highMinerals = 0; e.bankSeconds.highGas = 0 }]) {
    const broken = structuredClone(report)
    change(samples(broken.rows[0])[7].expansion)
    assert.throws(() => checkSiteEconomy(broken))
  }
  for (const key of ['roomReasons', 'bankSeconds']) {
    const mixed = structuredClone(report)
    mixed.rows[1] = structuredClone(mixed.rows[1])
    for (const p of samples(mixed.rows[1])) delete p.expansion[key]
    assert.throws(() => checkSiteEconomy(mixed), /between branches/)
  }
})

test('a real map site is checked against its own first stock and patch count', () => {
  // Three sites of different stock and patch count; only the first is mined.
  const first = [{ initial: 10800, patches: 8 }, { initial: 7200, patches: 6 }, { initial: 0, patches: 0 }]
  const points = Array.from({ length: 30 }, (_, i) => {
    const n = i + 1
    return { second: n * 60, income: [n * 15, 0], active: n * 4, idle: n * 3, economy: { workerSupplyBlocked: 0 },
      expansion: { workers: 12, target: 16, workerSeconds: n * 100, idleWorkers: 0,
        idleReasons: { unexamined: 0, noSlot: 0, full: 0, unreachable: 0, selected: 0 },
        emptyAtMax: n, emptyAtTemporaryCap: n, emptyWithRoom: n,
        sites: first.map((site, k) => ({ ready: k === 0, delivered: [k ? 0 : 15 * n, 0],
          minerals: { initial: site.initial, left: site.initial - (k ? 0 : 15 * n), patches: site.patches,
            slots: k ? 0 : 16, assigned: k ? 0 : 12, free: k ? 0 : 4 } })) } }
  })
  const report = { scenario: 'SiteEconomyChain', economySites: 3,
    map: { file: 'Newkirk.SC2Map', sha256: 'a'.repeat(64), catalogSha256: 'b'.repeat(64), resources: 140, start: [34.5, 25.5] },
    rows: [false, true].map(air => ({ race: 'fixture', air, checkpoints: points.slice(0, 10),
      research840: { checkpoints: points.slice(10, 14) }, researchExtended: { through: 1800, checkpoints: points.slice(14) } })) }
  const branch = checkSiteEconomy(report).branches[0]
  assert.equal(branch.sites[1].initial, 7200)
  assert.equal(branch.firstDepletionBy, null)
  assert.equal(branch.allSitesMining, undefined)
  const samples = r => [...r.checkpoints, ...r.research840.checkpoints, ...r.researchExtended.checkpoints]
  for (const change of [r => { r.mineralsPerPatch = 1500 }, r => { r.map.sha256 = 'x' }, r => { r.economySites = 1 },
    r => { samples(r.rows[0])[9].expansion.sites[1].minerals.initial += 1 },
    r => { samples(r.rows[0])[9].expansion.sites[1].minerals.patches = 7 }]) {
    const broken = structuredClone(report)
    change(broken)
    assert.throws(() => checkSiteEconomy(broken))
  }
})

test('the excess bank is split by the dispatcher skip record of the same second', () => {
  const points = Array.from({ length: 30 }, (_, i) => {
    const n = i + 1
    return { second: n * 60, income: [n * 15, n], active: n * 4, idle: n * 3, economy: { workerSupplyBlocked: 0 },
      expansion: { sites: [{ ready: true, delivered: [15 * n, n] }, { ready: false, delivered: [0, 0] }], workerSeconds: n * 100, idleWorkers: 0,
        emptyAtMax: n, emptyAtTemporaryCap: n, emptyWithRoom: n,
        roomReasons: { noRecipe: 0, minerals: 0, gas: n - Math.floor(n / 2), supply: 0, reserved: 0, funded: Math.floor(n / 2) },
        bankSeconds: { open: 40 * n, high: 20 * n, highMinerals: 20 * n, highGas: 5 * n, withFundedLine: 6 * n, busy: 6 * n, unbuyable: 8 * n,
          heldByShare: 3 * n, heldByOther: n } } }
  })
  const report = { scenario: 'SiteEconomyChain', economySites: 2, rows: [false, true].map(air => ({
    race: 'fixture', air, checkpoints: points.slice(0, 10), research840: { checkpoints: points.slice(10, 14) },
    researchExtended: { through: 1800, checkpoints: points.slice(14) } })) }
  const samples = r => [...r.checkpoints, ...r.research840.checkpoints, ...r.researchExtended.checkpoints]
  const bank = checkSiteEconomy(report).branches[0].bankIdle
  // 180 funded seconds of 1200 open: 90 held by the ground share, 30 by other skips, 60 free.
  assert.equal(bank.excessFraction, 180 / 1200)
  assert.equal(bank.belowBankTarget, false)
  assert.deepEqual([bank.shareFraction, bank.otherHeldFraction, bank.freeExcessFraction], [90 / 1200, 30 / 1200, 60 / 1200])
  assert.equal(bank.belowFreeBankTarget, true)
  for (const change of [e => { e.bankSeconds.heldByShare += 5 }, e => { e.bankSeconds.heldByOther = 0 }, e => delete e.bankSeconds.heldByOther]) {
    const broken = structuredClone(report)
    change(samples(broken.rows[0])[7].expansion)
    assert.throws(() => checkSiteEconomy(broken))
  }
})
