import assert from 'node:assert/strict'
import test from 'node:test'
import { acceptedTechnologyRecipe, addStudy, chooseTechnology, economyPersonnel, probeMissingRequirements, projectProduction } from './runtime-map.ts'

import { lifeArmorEffect } from './catalog-facts.ts'

test('only explicit, unambiguous additive life armor counts at impact', () => {
  const effect = { value: { Reference: 'Unit,^ParamId^,LifeArmor', Value: 1 } }
  const level = { value: { Reference: 'Unit,^ParamId^,LifeArmorLevel', Value: 1 } }
  const data = { AffectedUnitArray: [{ value: 'A' }], EffectArrayTemplate: [effect, level] }
  assert.deepEqual(lifeArmorEffect(data), { lifeArmorBonus: 1 })
  for (const change of [{ AffectedUnitArray: [] }, { EffectArrayTemplate: [level] },
    { EffectArrayTemplate: [effect, effect] }, { EffectArray: [effect] },
    ...[{ Operation: 'Set' }, { Value: -1 }, { Value: 'expr' }].map(fields =>
      ({ EffectArrayTemplate: [{ value: { ...effect.value, ...fields } }] }))])
    assert.deepEqual(lifeArmorEffect({ ...data, ...change }), {})
})

test('direct life armor must cover each recipient once with a uniform amount', () => {
  const effect = (id, Value = 1) => ({ value: { Reference: 'Unit,' + id + ',LifeArmor', Operation: 'Add', Value } })
  const evaluate = (...EffectArray) => lifeArmorEffect({
    AffectedUnitArray: [{ value: 'A' }, { value: 'B' }], EffectArray })
  assert.deepEqual(evaluate(effect('B'), effect('A')), { lifeArmorBonus: 1 })
  assert.deepEqual(evaluate(effect('A')), {})
  assert.deepEqual(evaluate(effect('A'), effect('A')), {})
  assert.deepEqual(evaluate(effect('A'), effect('C')), {})
  assert.deepEqual(evaluate(effect('B'), effect('C'), effect('A')),
    { lifeArmorBonus: 1, lifeArmorRecipients: ['A', 'B', 'C'] })
  assert.deepEqual(evaluate(effect('B'), effect('C'), effect('A'), effect('C')), {})
  assert.deepEqual(evaluate(effect('A'), effect('B'), effect('C', 2)), {})
  assert.deepEqual(evaluate(effect('A'), effect('B', 2)), {})
})

const build = product => ({ product, time: 5, count: 1, kind: 'build', requires: false })
const train = (product, button, required = []) => ({ ...build(product), kind: 'train',
  command: { ability: 'Make', slot: 'Train5', button }, requires: required.length > 0,
  ...(required.length && { technology: { requirement: 'Gate', units: required } }) })
const unit = (makes = [], extra = {}) => ({ makes, structure: true, ...extra })
const fighter = unit([], { structure: false, speed: 2, combat: { hits: 3 } })
const fixture = types => ({ types: [unit(), ...types], races: [{ start: [{ type: 1, count: 1 }] }] })

test('production excludes a marker from the fighter census without rewriting combat facts', () => {
  const data = fixture([unit([train(2, 'card'), train(3, 'card')]),
    unit([], { structure: false, combat: { hits: 3, attackCommand: false } }), fighter])
  const view = projectProduction(data, true)
  assert.equal(view.types[2].combat.hits, 0)
  assert.equal(view.types[3].combat.hits, 3)
  assert.equal(data.types[2].combat.hits, 3)
})

test('only an automatic equivalent ready form satisfies a later construction gate', () => {
  const morph = { product: 3, ability: 'Transform', execution: { automatic: true, validators: [] } }
  const form = { food: 0, cost: [150, 0] }
  const facts = fixture([unit([build(2), { ...build(4), requires: true, technology: { units: [3] } }], { structure: false }),
    unit([], { ...form, structureMorphs: [morph] }), unit([], form), unit([train(5, 'card')]), fighter])
  const target = () => projectProduction(facts, true).types[1].makes[0].product
  assert.equal(target(), 3)
  assert.equal(facts.types[1].makes[0].product, 2)
  for (const patch of [{ time: 1 }, { requirement: 'Locked' }, { execution: { validators: [], automatic: false } },
    { execution: { automatic: true, validators: ['Near'] } }, { execution: { automatic: true, validators: [], abilityFeeOnly: [0, 5] } }]) {
    facts.types[2].structureMorphs = [{ ...morph, ...patch }]
    assert.equal(target(), 2)
  }
  facts.types[2].structureMorphs = [morph]
  facts.types[3].cost = [160, 0]
  assert.equal(target(), 2)
  facts.types[3].cost = [150, 0]
  facts.types[3].makes.push(train(5, 'card'))
  assert.equal(target(), 2)
})

test('an armed economic builder is distinct from a fighter placing field structures', () => {
  const facts = fixture([{ ...fighter, makes: [build(2)] }, unit(), unit([], { dropOff: true }), unit([], { resourceGas: true })])
  assert.equal(economyPersonnel(facts, 1), false)
  assert.equal(projectProduction(facts, true).types[1].combat.hits, 3)
  facts.types[1].makes.push({ ...build(3), requires: true }, { ...build(4), requires: true })
  assert.equal(economyPersonnel(facts, 1), true)
  const projected = projectProduction(facts, true).types[1]
  assert.equal(projected.makes.length, 1)
  assert.equal(projected.combat.hits, 0)
  assert.equal(facts.types[1].combat.hits, 3)
  for (const m of facts.types[1].makes) m.requires = false
  assert.equal(projectProduction(facts, true).types[1].combat.hits, 3)
})

test('production exposes a player warp only with a matching periodic source and consumer', () => {
  const warp = { ability: 'Materialize', command: 2, pool: 'shared', start: 0, use: 1, max: 100,
    chargeInterval: 0, cooldown: 0, materialize: 5 }
  const source = { pool: 'shared', amount: 1, cap: 3, period: 0.0625, cooldown: 29.4, consumers: [{ product: 'Scout' }] }
  const facts = fixture([unit([{ ...build(2), kind: 'train', warp, time: 12 }]), { ...fighter, id: 'Scout' },
    unit([], { warpSources: [source] })])
  const recipes = () => projectProduction(facts, true).types[1].makes
  assert.deepEqual(recipes()[0].command, { ability: 'Materialize', slot: 'Train3', button: 'card' })
  assert.equal(recipes()[0].trainLoops, 80)
  assert.equal(facts.types[1].makes[0].command, undefined)
  for (const patch of [{ pool: 'other' }, { consumers: [] }, { cooldown: 0 }, { amount: 2 }]) {
    facts.types[3].warpSources = [{ ...source, ...patch }]
    assert.deepEqual(recipes(), [])
  }
  facts.types[3].warpSources = [source]
  warp.start = 1
  assert.deepEqual(recipes(), [])
})

test('a default research button needs a matching zero-count gate and a reachable affected unit', () => {
  const source = fixture([unit([build(2)], { structure: false, harvests: true }),
    unit([train(3, 'default')], { id: 'Lab' }), { ...fighter, id: 'Fighter' }])
  source.studies = [{ upgrade: 'Range', maker: 'Lab', requirement: 'Available', card: false,
    defaultButton: true, seconds: 50, price: [75, 75], affected: ['Fighter'] }]
  const requirements = [
    { namespace: 'Requirement', entityId: 'Available', fields: { NodeArray: [{ index: 'Show', value: { Link: 'Eq' } }] } },
    { namespace: 'RequirementNode', entityId: 'Eq', typeId: 'CRequirementEq',
      fields: { OperandArray: [{ value: 'Count' }, { value: 0 }] } },
    { namespace: 'RequirementNode', entityId: 'Count', typeId: 'CRequirementCountUpgrade',
      fields: { Count: { Link: 'Range', State: 'QueuedOrBetter' } } },
  ]
  for (const change of [null, (f, r) => { r[1].fields.OperandArray[1].value = 1 },
    (f, r) => { r[2].fields.Count.Link = 'Other' }, f => { f.studies[0].defaultButton = false },
    f => { f.studies[0].affected = ['Other'] }, (f, r) => { r[0].fields.NodeArray.push({ index: 'Use', value: { Link: 'Gate' } }) }]) {
    const facts = projectProduction(source, true), nodes = structuredClone(requirements)
    change?.(facts, nodes)
    addStudy(facts, nodes)
    assert.equal(facts.studies.length, change ? 0 : 1)
    assert.equal(facts.types[2].makes.some(m => m.kind === 'research'), !change)
  }
  requirements[0].fields.NodeArray[0].value.Link = 'Wrapper'
  requirements[0].fields.NodeArray.push({ index: 'Use', value: { Link: 'Gate' } })
  requirements.push({ namespace: 'RequirementNode', entityId: 'Gate', typeId: 'CRequirementAnd', fields: {} },
    { namespace: 'RequirementNode', entityId: 'Wrapper', typeId: 'CRequirementAnd', fields: { OperandArray: [{ value: 'Eq' }] } })
  for (const index of [null, 3, 4]) {
    const facts = projectProduction(source, true), nodes = structuredClone(requirements)
    if (index) (nodes[index].fields.OperandArray ??= []).push({ value: 'AnotherGate' })
    addStudy(facts, nodes)
    assert.equal(facts.studies.length, index ? 0 : 1)
  }
})

test('production keeps ordinary and consumed worker orders without bypassing unresolved gates', () => {
  const worker = unit([build(2), { ...build(3), consumes: true, requires: true, technology: { units: [2] } },
    { ...build(4), requires: true }], { harvests: true, structure: false })
  const facts = fixture([worker, unit(), unit([train(5, 'card'), train(5, 'unconfirmed')]), unit(), fighter])
  const projected = projectProduction(facts, true)
  assert.deepEqual(projected.types[1].makes, worker.makes.slice(0, 2))
  assert.equal(projected.types[3].makes.length, 1)
  assert.deepEqual(projected.yards, [])
  assert.throws(() => projectProduction(facts), /registered yard/)
  assert.equal(worker.makes.length, 3)
})

test('a ranged town hall can build directly, without treating attached add-ons as foundations', () => {
  const hall = unit([{ ...build(2), range: 500 }, { ...build(3), range: 0 }], { dropOff: true })
  const facts = projectProduction(fixture([hall, unit(), unit()]), true)
  assert.deepEqual(facts.types[1].makes.map(m => m.product), [2])
  const producer = unit([{ ...build(2), range: 7, placement: 'direct' }, { ...build(3), range: 7, placement: 'attach' }])
  const direct = projectProduction(fixture([producer, unit(), unit()]), true)
  assert.deepEqual(direct.types[1].makes.map(m => m.product), [2])
})

test('only the actual producer, command, product and complete prerequisites can prove the order', () => {
  const facts = fixture([unit([build(2), build(3), build(4), build(5)]),
    unit([train(6, 'card')]), unit([train(6, 'default', [4])]), unit(), unit([train(6, 'unconfirmed')]), fighter])
  const { alternatives, target } = chooseTechnology(facts)
  assert.equal(target.maker, 3)
  const accept = (maker, entry, product, ready = [2, 3, 5]) =>
    acceptedTechnologyRecipe(alternatives, maker, entry, product, type => ready.includes(type))
  assert.equal(accept(2, 0, 6).maker, 2)
  assert.equal(accept(3, 0, 6, [3, 4]).maker, 3)
  assert.throws(() => accept(3, 0, 6), /prerequisites/)
  assert.throws(() => accept(2, 0, 6, [3]), /prerequisites/)
  assert.throws(() => accept(5, 0, 6), /command/)
  assert.throws(() => accept(2, 1, 6), /command/)
  assert.throws(() => accept(2, 0, 4), /command/)
  delete facts.types[2].makes[0].command
  assert.throws(() => accept(2, 0, 6), /command/)
})

test('a producer from a new building needs a positive spawn and the shortest supported chain', () => {
  const spawn = { product: 3, max: 3, count: 1, period: 30, start: 1 }
  const facts = fixture([unit([build(2)]), unit([], { spawn }), unit([train(4, 'card')], { structure: false }), fighter])
  const { target } = chooseTechnology(facts)
  assert.equal(target.spawner, 2)
  assert.equal(target.maker, 3)
  assert.equal(target.product, 4)
  spawn.max = 0
  assert.equal(chooseTechnology(facts).target, undefined)
})

test('a called or trained builder must be reachable and cannot replace the new structure', () => {
  const facts = fixture([unit(), unit([build(3)], { structure: false }), unit([train(4, 'card')]), fighter])
  facts.profile = { call: { caller: 1, builder: 2, charge: { start: 0, max: 3, use: 1, interval: 0 } } }
  assert.equal(chooseTechnology(facts).target, undefined)
  facts.profile.call.charge.interval = 10
  assert.equal(chooseTechnology(facts).target.maker, 3)
  delete facts.profile
  facts.types[1].makes.push(train(2, 'card'))
  assert.equal(chooseTechnology(facts).target.maker, 3)
  facts.types[3].structure = false
  assert.equal(chooseTechnology(facts).target, undefined)
})

test('a missing requirement probe cannot alter the real catalog or unlock a known condition', () => {
  const recipe = { ...build(2), requires: true, technology: { requirement: 'Missing' } }
  const facts = fixture([unit([recipe], { id: 'Worker' }), unit([train(3, 'card')], { id: 'Factory' }), fighter])
  assert.throws(() => probeMissingRequirements(facts, ['Missing']))
  facts.missingRequirements = [{ maker: 'Worker', product: 'Factory', requirement: 'Missing' }]
  assert.equal(chooseTechnology(probeMissingRequirements(facts, ['Missing'])).target.maker, 2)
  assert.equal(chooseTechnology(facts).target, undefined)
  recipe.technology.units = [1]
  assert.throws(() => probeMissingRequirements(facts, ['Missing']))
})
