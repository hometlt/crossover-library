import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { matchupInventory, checkExchangeUnits, checkExchangeOrder } from './matchup-inventory.mjs'
import { coverage, exchangeSummary, compareContact } from './matchup-coverage.mjs'

if (process.env.VISE_VISIBILITY) test('scripted visibility is separate from ordinary exchanges and respects both spawn orientations', () => {
  const read = mode => JSON.parse(readFileSync(join(process.env.VISE_VISIBILITY, mode + '.json')))
  const baseline = read('always')
  for (const mode of ['always', 'never', 'reveal', 'lose']) {
    const report = read(mode)
    assert.deepEqual(report.visibility, { second: mode, switchTick: 16 })
    assert.equal(report.receipt.acquisitionPredicate, 'exchangeVisible')
    assert.throws(() => exchangeSummary([report]), /diagnostic only/)
    for (const key of ['wasm', 'catalogueSha256', 'sliceSha256', 'gas', 'sides']) assert.deepEqual(report[key], baseline[key])
    assert.equal(report.runs.length, 24)
    for (const [i, r] of report.runs.entries()) {
      for (const key of ['seed', 'distance', 'swapped']) assert.equal(r[key], baseline.runs[i][key])
      assert.deepEqual(r.impacts.map(a => a.length), r.hitsReceived)
      assert.deepEqual(r.impacts.map(a => a[0] ?? null), r.firstHit)
      assert.ok(r.ended)
      if (mode === 'never' || (mode === 'lose' && r.distance === 12)) assert.equal(r.hitsReceived[1], 0)
      if (mode === 'reveal') assert.ok(r.firstHit[1] >= 16)
      if (mode === 'always') assert.ok(r.hitsReceived[1] > 0)
    }
  }
})

test('single and paired larva orders retain the consumed maker and reject hidden costs', () => {
  const maker = { id: 'Larva', cost: [0, 0], food: 0 }
  const single = { count: 1, consumes: true, keeps: false }
  const pair = { ...single, count: 2, batch: { payUnitCost: true, fee: [0, 0], products: [7, 7] } }
  assert.deepEqual(checkExchangeOrder(maker, single, 7, 4), { orders: 4, consumedMaker: 'Larva' })
  assert.deepEqual(checkExchangeOrder(maker, pair, 7, 4), { orders: 2, consumedMaker: 'Larva' })
  for (const extra of [{ cost: [1, 0] }, { food: -1 }, { structure: true }, { combat: { hits: 1 } }])
    assert.throws(() => checkExchangeOrder({ ...maker, ...extra }, single, 7, 4))
  assert.throws(() => checkExchangeOrder(maker, { ...single, keeps: true }, 7, 4))
  assert.throws(() => checkExchangeOrder(maker, pair, 7, 3))
  assert.throws(() => checkExchangeOrder(maker, pair, 8, 4))
  assert.throws(() => checkExchangeOrder(maker, { ...pair, batch: { ...pair.batch, fee: [0, 1] } }, 7, 4))
})

if (process.env.VISE_CONTACT_DISTANCE) test('WASM acquisition boundary on ScrinBuzzers and Marine is independent of movement orders', () => {
  const read = mode => JSON.parse(readFileSync(join(process.env.VISE_CONTACT_DISTANCE, mode + '-ScrinBuzzers-Marine-1-1.json')))
  const centre = read('advance'), pursue = read('pursue')
  assert.deepEqual(centre.acquisition, pursue.acquisition)
  assert.deepEqual(centre.sides.map(s => s.id), ['ScrinBuzzers', 'Marine'])
  const { samples, contact } = centre.acquisition
  assert.equal(contact, 0.75)
  const at = d => samples.find(s => Math.abs(s.centres - d) < 1e-8)?.acquired
  assert.deepEqual(at(0.1), [true, true])
  assert.deepEqual(at(0.1 + 1 / 64), [false, true])
  assert.deepEqual(at(contact), [false, true])
  assert.deepEqual(at(5), [false, true])
  assert.deepEqual(at(5 + 1 / 64), [false, false])
  assert.equal(pursue.runs.length, 24)
  assert.ok(pursue.runs.every(r => r.closest.centres < contact && r.hitsReceived[1] > 0))
})

if (process.env.VISE_CONTACT) test('pursuit reaches Marine across every mirrored start, without granting a glossary hint', () => {
  const read = file => JSON.parse(readFileSync(join(process.env.VISE_CONTACT, file + '.json'), 'utf8'))
  const control = read('advance-ScrinBuzzers-Marine')
  for (const id of ['ScrinBuzzers', 'Zergling']) {
    const reports = ['advance', 'intercept', 'pursue'].map(mode => read(mode + '-' + id + '-Marine'))
    for (const report of reports) {
      assert.equal(report.wasm, control.wasm)
      assert.equal(report.catalogueSha256, control.catalogueSha256)
      assert.equal(report.sliceSha256, reports[0].sliceSha256)
      assert.deepEqual(report.sides, reports[0].sides)
      assert.deepEqual(report.sides.map(s => s.id), [id, 'Marine'])
      assert.equal(report.runs.length, 24)
      assert.equal(exchangeSummary([report])[0].exchangeCandidate, null)
    }
    const [centre, direct, pursuit] = reports
    assert.ok(centre.runs.every(r => r.hitsReceived[1] === 0))
    assert.ok(direct.intercept && pursuit.pursue)
    assert.ok(pursuit.runs.every(r => r.ended && r.hitsReceived.every(n => n > 0) && r.closest.centres <= 0.1))
    if (id === 'Zergling') assert.equal(pursuit.sides[0].consumedMaker, 'Larva')
  }
})

test('a favourable exchange can reverse with distance and must include both orientations', () => {
  const sides = ['A', 'B'].map(id => ({ id, minerals: 25, vespene: 25, count: 1, budget: 75 }))
  const runs = [2, 5].flatMap(distance => [1, 2].flatMap(seed => [false, true].map(swapped => {
    const side = Number(distance === 2)
    return { distance, seed, swapped, tick: 10, ended: true, deaths: [{ side, tick: 10, id: '1' }],
      losses: [1 - side, side], lost: side ? [[0, 0], [25, 25]] : [[25, 25], [0, 0]], netShare: side ? 1 : -1 }
  })))
  const report = { sides, runs, gas: 2 }
  assert.equal(exchangeSummary([report])[0].signChanges, true)
  assert.throws(() => exchangeSummary([report, report]), /Duplicate/)
  const moving = { ...report, size: 24, advance: true, runs: [2, 4, 5, 12].flatMap(distance =>
    runs.slice(0, 4).map(r => ({ ...r, distance, firstHit: [null, 7], moved: [1, 1], hitsReceived: [0, 1] }))) }
  assert.equal(exchangeSummary([moving])[0].scenarios.at(-1).favourable, 4)
  assert.deepEqual(exchangeSummary([moving])[0].scenarios[0].noHitBySide, [0, 4])
  assert.equal(exchangeSummary([moving])[0].exchangeCandidate, null)
  const contact = structuredClone(moving)
  for (const run of contact.runs) { run.hitsReceived[0] = 1; run.firstHit[0] = 5 }
  assert.equal(exchangeSummary([contact])[0].exchangeCandidate, 'strong')
  const receipt = { units: sides.map(({ id }) => ({
    id: 'blizzard.sc2/unit/e-' + Buffer.from(id).toString('hex'), behaviorsNotExecuted: [],
  })) }
  const base = { ...contact, wasm: 'kernel', catalogueSha256: 'catalog', sliceSha256: 'pair', receipt,
    acquisition: { contact: 0.75, samples: [{ centres: 0.75, acquired: [true, true] }] } }
  const pursuit = structuredClone({ ...base, pursue: true })
  const catalog = { $catalog: { races: { Test: {} } },
    Test: { types: sides.map(({ id }) => ({ id, battle: { radius: 0.375, unsupported: [], weapons: [] } })) } }
  assert.equal(compareContact([base, pursuit], catalog)[0].exchangeCandidate, 'strong')
  const noReceipt = [base, pursuit].map(r => ({ ...r, receipt: undefined }))
  assert.equal(compareContact(noReceipt, catalog)[0].exchangeCandidate, null)
  const incomplete = structuredClone(receipt)
  incomplete.units[0].behaviorsNotExecuted.push('unpublished/jump')
  const diagnostic = compareContact([base, pursuit].map(r => ({ ...r, receipt: incomplete })), catalog)[0]
  assert.equal(diagnostic.directTrade, 'positive')
  assert.equal(diagnostic.exchangeCandidate, null)
  assert.deepEqual(diagnostic.gaps, [{ unit: sides[0].id, behavior: 'unpublished/jump', reason: 'Runtime behavior not executed' }])
  assert.throws(() => compareContact([base, { ...pursuit, receipt: incomplete }], catalog), /Different openings/)
  const consumed = structuredClone([base, pursuit])
  for (const report of consumed) report.sides[1].consumedMaker = 'Larva'
  const trade = compareContact(consumed, catalog)[0]
  assert.equal(trade.directTrade, 'positive')
  assert.deepEqual(trade.scenarios[0].netResources, [[25, 25], [25, 25]])
  assert.equal(trade.exchangeCandidate, null)
  assert.throws(() => compareContact([base, { ...pursuit, spacing: [1, 1.75] }], catalog), /Different openings/)
  const ranks = structuredClone([base, pursuit])
  for (const r of ranks) {
    for (const s of r.sides) { s.count *= 2; s.budget *= 2 }
    for (const run of r.runs) { run.moved = [2, 2]; run.netShare /= 2; run.ended = false }
  }
  const wide = structuredClone(catalog)
  wide.Test.types[1].battle.radius = 0.875
  for (const r of ranks) r.acquisition.contact = r.acquisition.samples[0].centres = 1.25
  assert.ok(compareContact(ranks, wide)[0].gaps.some(g => g.reason === 'Overlapping starting rank'))
  for (const r of ranks) r.spacing = [1, 1.75]
  assert.deepEqual(compareContact(ranks, wide)[0].gaps, [])
  assert.equal(compareContact(ranks, wide)[0].directTrade, null)
  const overlap = structuredClone(base.acquisition)
  overlap.samples[0].acquired[0] = false
  overlap.samples.push({ centres: 0.1, acquired: [true, true] })
  const withSamples = acquisition => [base, pursuit].map(r => ({ ...r, acquisition }))
  assert.equal(compareContact(withSamples(overlap), catalog)[0].exchangeCandidate, null)
  assert.equal(compareContact(withSamples(undefined), catalog)[0].exchangeCandidate, null)
  assert.throws(() => compareContact(withSamples({ ...overlap, contact: 0.5 }), catalog), /radius/)
  assert.throws(() => compareContact([base, { ...pursuit, acquisition: overlap }], catalog), /Different openings/)
  catalog.Test.types[1].battle.unsupported.push({ id: 'secondary', reason: 'unknown validator' })
  assert.equal(compareContact([base, pursuit], catalog)[0].exchangeCandidate, null)
  catalog.Test.types[1].battle.unsupported.pop()
  assert.throws(() => compareContact([base]), /Need centre/)
  assert.throws(() => compareContact([base, { ...pursuit, wasm: 'other' }]), /Different openings/)
  Object.assign(pursuit.runs[0], runs[4], { distance: 2 })
  const reversal = compareContact([base, pursuit], catalog)[0]
  assert.ok(reversal.signChanges)
  assert.equal(reversal.directTrade, null)
  assert.equal(reversal.exchangeCandidate, null)
  for (const mode of ['pursue', 'intercept']) {
    const diagnostic = { ...contact, [mode]: true }
    assert.equal(exchangeSummary([diagnostic])[0].movement, mode)
    assert.equal(exchangeSummary([diagnostic])[0].exchangeCandidate, null)
    assert.throws(() => exchangeSummary([diagnostic, contact]), /movement policies/)
  }
  const batch = structuredClone(contact)
  batch.sides[0].consumedMaker = 'Larva'
  assert.equal(exchangeSummary([batch])[0].exchangeCandidate, null)
  for (const r of batch.runs) r.closest = { tick: 4, centres: 0.0625 }
  assert.equal(exchangeSummary([batch])[0].scenarios[0].maxCentres, 0.0625)
  batch.runs[0].closest.centres = -1
  assert.throws(() => exchangeSummary([batch]))
  contact.runs[0].hitsReceived[0] = -1
  assert.throws(() => exchangeSummary([contact]))
  assert.equal(exchangeSummary([report])[0].exchangeCandidate, null)
  assert.throws(() => exchangeSummary([moving, report]), /movement policies/)
  moving.runs.at(-1).moved[1] = 0
  assert.throws(() => exchangeSummary([moving]))
  moving.runs.at(-1).moved[1] = 1
  moving.runs.at(-1).firstHit[1] = 1
  assert.throws(() => exchangeSummary([moving]))
  for (const change of [r => { r.runs[0].swapped = true }, r => { r.runs[0].lost[0][0]++ },
    r => { r.runs[0].netShare = 0 }, r => { r.runs[0].deaths = [] }, r => { r.gas = 1 }]) {
    const altered = structuredClone(report)
    change(altered)
    assert.throws(() => exchangeSummary([altered]))
  }
})

test('combat proof rejects different unit bodies and weapons from an installed mod', () => {
  const selected = ['Left', 'Right']
  const types = selected.map(id => ({ id, combat: { hits: 1, weapons: [{ id: 'Shot' }] },
    battle: { life: 1, armor: 0, radius: 0.5, attributes: [], weapons: [{ id: 'Shot', range: 2, period: 1 }] } }))
  const catalog = { $catalog: { races: { Example: {} } }, Example: { types } }
  const one = 2 ** 32
  const definitions = selected.map(name => ({ name, kind: 'unit', fields: { healthMax: one,
    healthStart: one, healthCurrent: one, radius: one / 2, weaponLinks: ['Shot'] } }))
  const weapon = { name: 'Shot', kind: 'weapon', fields: { range: one * 2, period: one } }
  const run = () => checkExchangeUnits(catalog, { selected, documents: [{ definitions: [...definitions, weapon] }] }, id => id)
  run()
  weapon.fields.period *= 2
  assert.throws(run, /period/)
  weapon.fields.period = one
  definitions[1].fields.healthStart /= 2
  assert.throws(run, /healthStart/)
})

test('matchup survey separates hints, nominal attacks, missing evidence and costs', () => {
  const fighter = { structure: false, speed: 2, cost: [50, 0], food: -1, makes: [],
    combat: { hits: 1, flies: false }, battle: { life: 50, shields: 0, radius: 0.5, shieldArmor: 0,
      armor: 0, attributes: [], unsupported: [], weapons: [{ filters: 'Ground', range: 4, period: 2,
        hits: [{ damage: 10, bonuses: {}, filters: '', validators: [] }] }] } }
  const catalog = { $catalog: { battleFixtures: true, nativeCasc: true, races: {} } }
  for (const race of ['Terr', 'Prot', 'Zerg', 'Example']) {
    catalog.$catalog.races[race] = {}
    catalog[race] = { types: [{ id: '', makes: [] }, { ...fighter, id: race + 'Unit' }] }
  }
  const unit = catalog.Example.types[1]
  unit.glossary = { strong: ['TerrUnit', 'TerrUnit'], weak: ['TerrUnit', 'Other'], evaluateAlias: 'ZergUnit' }
  unit.battle = { ...unit.battle, weapons: [], unsupported: [{ id: 'Unknown' }] }
  catalog.Example.types.push({ id: 'Support', makes: [{ kind: 'train', product: 1, count: 2, time: 15 }] })
  const { controls, rows } = matchupInventory(catalog)
  assert.equal(controls, 3)
  const example = rows.find(r => r.race === 'Example')
  assert.deepEqual(example.issues, ['opposite-hints', 'duplicate-hints'])
  assert.deepEqual(example.outsideControls, ['Other'])
  assert.ok(example.review.includes('partial-attack'))
  assert.equal(example.recipes[0].count, 2)
  assert.equal(example.against.length, 3)
  assert.ok(example.against.every(a => a.forward === undefined && a.reverse.rate === 5))
  assert.deepEqual(rows.at(-1).against, [])
  const report = { target: 'Example', layers: ['base'], results: [
    { race: 'Example', id: unit.id, phase: 'data', status: 'unresolved', error: 'unsupported' }] }
  const before = structuredClone(catalog)
  delete before.Example.types[1].glossary
  assert.equal(coverage(before, catalog, [report]).total.dataErrors, 1)
  assert.throws(() => coverage(before, catalog, []), /Incomplete/)
  assert.throws(() => coverage(before, catalog, [report, report]), /Duplicate/)
  unit.battle.armor = -2
  assert.throws(() => coverage(before, catalog, [report]), /Non-glossary/)
  const hero = matchupInventory(catalog).rows.find(r => r.race === 'Example')
  assert.ok(hero.review.includes('negative-armor'))
  assert.deepEqual(hero.against, [])
  delete catalog.$catalog.races.Prot
  assert.throws(() => matchupInventory(catalog), /Missing stock control/)
})
