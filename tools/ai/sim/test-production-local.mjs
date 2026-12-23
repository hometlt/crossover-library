// What a recipe asks of its own maker on the bench: a shape of the maker and behaviours given by other structures.
import assert from 'node:assert/strict'
import test from 'node:test'
import { benchWorld, economy } from './bench-world.mjs'
import { productionMorphs } from './morph-catalog.mts'
import { BUFF, giverOf, localGates, localGoals, localPort, SHAPE } from './production-local.ts'

const train = (product, atMaker, units) => ({ kind: 'train', product, requires: !!atMaker || !!units, ...((atMaker || units) && { technology: { requirement: 'Need', ...(units && { units }), ...(atMaker && { atMaker: { units: [], attached: [], ...atMaker } }) } }) })
const build = product => ({ kind: 'build', product })
const change = product => ({ product, ability: 'To' + product, time: 50, execution: { button: 'Up', validators: [] } })
const structure = (id, makes = [], more = {}) => ({ id, structure: true, dropOff: false, food: 0, cost: [100, 0], makes, ...more })
const unit = id => ({ id, structure: false, makes: [] })
const none = { id: '', makes: [] }
const race = { races: [{ start: [{ type: 1, count: 1 }] }] }

test('a faction whose recipes ask their maker for nothing keeps its source to the byte', () => {
  const plain = { ...race, types: [none, structure('Hall', [build(2)]), structure('Barracks', [train(3)]), unit('Soldier')] }
  assert.ok(localPort(economy, plain, () => assert.fail('read for nothing')) === economy)
  assert.equal(localGoals(plain).size, 0)
  assert.deepEqual(productionMorphs(plain).edges, [])
})

// Synoid: the garrison itself becomes a super garrison.
const [GARRISON, SUPER, SOLDIER, BRUTE] = [2, 3, 4, 5]
const shaped = [train(SOLDIER), train(BRUTE, { shape: SUPER })]
const synoid = { ...race, types: [none, structure('Hall', [build(GARRISON)]), structure('Garrison', shaped, { structureMorphs: [change(SUPER)] }), structure('SuperGarrison', shaped, { cost: [200, 0] }), unit('Soldier'), unit('Brute')] }
test('a recipe for a shape is open at the structure in that shape only', () => {
  assert.deepEqual([localGates(synoid, GARRISON, shaped[1]), localGates(synoid, SUPER, shaped[1]), [...localGoals(synoid)]], [[[SUPER, SHAPE]], [[SUPER, SHAPE]], [SUPER]])
  const { edges, routes } = productionMorphs(synoid)
  assert.deepEqual([edges.map(({ origin, product }) => [origin, product]), [...routes]], [[[GARRISON, SUPER]], [[SUPER, GARRISON]]])
  const w = benchWorld({ facts: synoid, units: [[GARRISON, 10, 10], [GARRISON, 20, 10]], gates: [[GARRISON, 1, SUPER, SHAPE], [SUPER, 1, SUPER, SHAPE]] })
  assert.ok(w.train(0) && !w.train(1) && !w.CondMet(1, -1, GARRISON, 1, 0))
  assert.equal(w.MakeCondKind(GARRISON, 1, 0), 1, 'to the core it is a structure to have')
  w.s.SimEco_Type[1] = SUPER
  assert.deepEqual([w.CondMet(1, 0, GARRISON, 1, 0), w.CondMet(1, 1, GARRISON, 1, 0), w.CondMet(1, -1, GARRISON, 1, 0)], [false, true, true])
  assert.ok(w.train(1, 1) && !w.train(1, 0))
})
test('a check the place of the structure has met already does not close the route', () => {
  const placed = structuredClone(synoid)
  Object.assign(placed.types[GARRISON].structureMorphs[0].execution, { validators: ['Near'], placed: ['Near'] })
  assert.equal(productionMorphs(placed).edges.length, 1)
})
test('two ways to a shape, or a change the bench cannot play, open no route', () => {
  const two = structuredClone(synoid)
  two.types.push(structure('Fort', [], { structureMorphs: [change(SUPER)] })); two.types[1].makes.push(build(6))
  assert.deepEqual(productionMorphs(two).edges, [])
  for (const spoil of [morph => { morph.execution.validators.push('Near') }, morph => { morph.time = 0 }]) {
    const other = structuredClone(synoid); spoil(other.types[GARRISON].structureMorphs[0])
    assert.deepEqual(productionMorphs(other).edges, [])
  }
})

// Dragon: the pit a structure has built gives the behaviour to that structure.
const [DEEP, PIT, NEST, BEAST] = [2, 3, 4, 5]
const augmented = train(BEAST, { buffs: ['Augmented'] })
const dragon = { ...race, types: [none, structure('Hall', [build(DEEP)]), structure('DeepOne', [build(PIT), build(NEST), augmented]), structure('Pit'), structure('Nest', [augmented]), unit('Beast')],
  local: { sources: { Augmented: [{ unit: 'DeepOne', via: 'build', ability: 'Build', products: ['Nest', 'Pit'] }, { unit: 'Pit', via: 'ability', ability: 'Augmented' }] } } }
test('what a structure has built gives a behaviour to its builder while it stands', () => {
  assert.deepEqual(localGates(dragon, DEEP, augmented), [[PIT, BUFF]])
  const w = benchWorld({ facts: dragon, units: [[DEEP, 10, 10], [DEEP, 14, 10], [PIT, 12, 14], [NEST, 8, 10]], gates: [[DEEP, 2, PIT, BUFF]] })
  assert.deepEqual([w.MakeCondKind(DEEP, 2, 0), w.MakeCondWhat(1, DEEP, 2, 0)], [4, PIT])
  w.s.SimYard_TrainedBy[3] = 1
  assert.equal(w.train(2), false, 'the nest gives nothing')
  w.s.SimYard_TrainedBy[2] = 1
  assert.ok(w.train(2) && !w.train(2, 1), 'the other one stands next to it and has built none')
  assert.equal(w.CondMet(1, -1, DEEP, 2, 0), false)
  w.s.SimEco_Ready[2] = false
  assert.equal(w.CondMet(1, 0, DEEP, 2, 0), false, 'unfinished')
  w.s.SimEco_Ready[2] = true; w.s.SimEco_Owner[2] = -1
  assert.equal(w.CondMet(1, 0, DEEP, 2, 0), false, 'lost')
})

// Umojan: a facility with a field of 8.5, and its other shape that gives another behaviour.
const [BARRACKS, RED, BLUE, COMMANDO, TANK] = [2, 3, 4, 5, 6]
const red = train(COMMANDO, { buffs: ['InRed'] }), both = train(TANK, { buffs: ['InBlue', 'InRed'] })
const area = (unit, radius) => [{ unit, via: 'area', radius, power: unit }]
const umojan = { ...race, types: [none, structure('Hall', [build(BARRACKS), build(RED)]), structure('Barracks', [red, both]), structure('Red', [], { structureMorphs: [change(BLUE)] }), structure('Blue'), unit('Commando'), unit('Tank')],
  local: { sources: { InRed: area('Red', 8.5), InBlue: area('Blue', 8.5) } } }
test('a field opens the recipe inside its radius only', () => {
  assert.deepEqual(localGates(umojan, BARRACKS, both), [[BLUE, BUFF], [RED, BUFF - 1]])
  assert.deepEqual(productionMorphs(umojan).edges.map(({ origin, product }) => [origin, product]), [[RED, BLUE]])
  const w = benchWorld({ facts: umojan, units: [[BARRACKS, 10, 10], [BARRACKS, 18.6, 10], [RED, 10, 1.5]], gates: [[BARRACKS, 0, RED, BUFF - 1], [BARRACKS, 1, BLUE, BUFF], [BARRACKS, 1, RED, BUFF - 1]] })
  assert.ok(w.CondMet(1, 0, BARRACKS, 0, 0), 'exactly 8.5')
  assert.ok(!w.CondMet(1, 1, BARRACKS, 0, 0) && !w.train(0, 1))
  assert.ok(w.train(0) && !w.CondMet(1, 0, BARRACKS, 1, 0) && w.CondMet(1, 0, BARRACKS, 1, 1), 'the second behaviour is missing')
  w.s.SimEco_Type[2] = BLUE
  assert.deepEqual([w.CondMet(1, 0, BARRACKS, 0, 0), w.CondMet(1, 0, BARRACKS, 1, 0)], [false, true], 'the changed facility gives the other one')
  w.s.SimEco_Owner[2] = 2
  assert.equal(w.CondMet(1, 0, BARRACKS, 1, 0), false, 'of another player')
})

test('a structure that carries the behaviour itself is its own giver', () => {
  const charged = train(3, { buffs: ['Charged'] })
  const facts = { ...race, types: [none, structure('Hall', [build(2)]), structure('Citadel', [charged]), unit('Aegis')], local: { sources: { Charged: [{ unit: 'Citadel', via: 'self' }] } } }
  assert.deepEqual([localGates(facts, 2, charged), localGoals(facts).size], [[[2, BUFF]], 0])
  assert.ok(benchWorld({ facts, units: [[2, 10, 10]], gates: [[2, 0, 2, BUFF]] }).train(0))
})
test('a giver the data does not settle leaves the recipe closed', () => {
  const sources = [undefined, [{ unit: 'Red', via: 'ability', ability: 'Give' }], [{ unit: 'Red', via: 'self', conditional: true }], [{ unit: 'Red', via: 'area' }]]
  for (const InRed of sources) {
    const facts = { ...umojan, local: { sources: { ...(InRed && { InRed }) } } }
    assert.equal(giverOf(facts, BARRACKS, 'InRed'), undefined)
    assert.equal(localGates(facts, BARRACKS, red), undefined)
  }
})
