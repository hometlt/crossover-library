import assert from 'node:assert/strict'
import test from 'node:test'
import { cutFacts } from './catalog-facts.ts'

const entries = (...values) => values.map((value, index) => ({ index: String(index), value }))
const unit = (entityId, fields) => ({ namespace: 'Unit', typeId: 'CUnit', entityId, fields })
const ability = (typeId, entityId, fields) => ({ namespace: 'Abil', typeId, entityId, fields })
const links = (...ids) => entries(...ids.map(Link => ({ Link })))
const structure = [{ index: 'Structure', value: 1 }]

function routes(trainProducts, profile, commandTime = 10, gatherer = false) {
  const entities = [
    { namespace: 'Race', typeId: 'CRace', entityId: 'Example', fields: { StartingUnitArray: entries({ Unit: 'Yard' }) } },
    unit('Yard', { Attributes: structure, AbilArray: links('Train') }),
    unit('Foundation', { AbilArray: gatherer ? links('DeployDepot', 'Gather') : links('DeployDepot'), BuildTime: 13.25 }),
    unit('Replacement', { AbilArray: links('DeployYard') }),
    unit('Depot', { Attributes: structure, BuildTime: 45 }),
    ability('CAbilTrain', 'Train', { InfoArray: entries(...trainProducts.map(id => ({ Unit: entries(id), Time: commandTime }))) }),
    ability('CAbilMorphPlacement', 'DeployDepot', { InfoArray: entries({ Unit: 'Depot' }) }),
    ability('CAbilMorphPlacement', 'DeployYard', { InfoArray: entries({ Unit: 'Yard' }) }),
    ability('CAbilHarvest', 'Gather', {}),
  ]
  const facts = cutFacts(entities, 'Example', profile)
  return facts.types[1].makes.map(({ kind, carrier, product, time }) => ({ kind, product: facts.types[product].id, time,
    ...(carrier && { carrier: facts.types[carrier].id }) }))
}

test('a dedicated queue builds through a carrier and retains its own mobile replacement recipe', () => {
  assert.deepEqual(routes(['Foundation', 'Replacement']), [
    { kind: 'build', carrier: 'Foundation', product: 'Depot', time: 10 },
    { kind: 'train', product: 'Replacement', time: 10 },
  ])
})

test('a single mobile building stays a train recipe unless the owner identifies the producer', () => {
  assert.deepEqual(routes(['Foundation']), [{ kind: 'train', product: 'Foundation', time: 10 }])
  assert.deepEqual(routes(['Foundation'], { id: 'Owner', carriers: ['Yard'], reach: 0 }), [
    { kind: 'build', carrier: 'Foundation', product: 'Depot', time: 10 },
  ])
})

test('a recipe without an explicit time takes the time of the unit originally produced', () => {
  assert.deepEqual(routes(['Foundation'], { id: 'Owner', carriers: ['Yard'], reach: 0 }, 0), [
    { kind: 'build', carrier: 'Foundation', product: 'Depot', time: 14 },
  ])
})

test('a gatherer that can deploy remains available to train from an ordinary hall', () => {
  assert.deepEqual(routes(['Foundation', 'Replacement'], undefined, 10, true), [
    { kind: 'train', product: 'Foundation', time: 10 },
    { kind: 'train', product: 'Replacement', time: 10 },
  ])
})
