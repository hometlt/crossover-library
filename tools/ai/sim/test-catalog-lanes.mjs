import assert from 'node:assert/strict'
import test from 'node:test'
import { addOnSlots, cutFacts } from './catalog-facts.ts'

const entries = (...values) => values.map((value, index) => ({ index: String(index), value }))
const entity = (namespace, typeId, entityId, fields) => ({ namespace, typeId, entityId, fields })
const links = (...ids) => entries(...ids.map(Link => ({ Link })))

// A parent structure with one queue, two attachment points, and add-ons that differ only in data:
// a passive one and a technology one share the first point, a second passive one has the second point.
function facts({ queueCount = 1, extraQueue = false, orphan = false } = {}) {
  const entities = [
    entity('Race', 'CRace', 'ExampleRace', { StartingUnitArray: entries({ Unit: 'Workshop', Count: 1 }) }),
    entity('Unit', 'CUnit', 'Workshop', { Attributes: [{ index: 'Structure', value: 1 }],
      AbilArray: links(...(extraQueue ? ['QueueA', 'QueueB'] : ['QueueA']), 'Train', 'AddOns') }),
    entity('Unit', 'CUnit', 'Soldier', { BuildTime: 20 }),
    entity('Unit', 'CUnit', 'PassiveAddOn', { Attributes: [{ index: 'Structure', value: 1 }], AbilArray: links('Building'),
      AddedOnArray: entries({ UnitLink: 'Workshop', BehaviorLink: 'PassiveAddOnBehavior' }), AddOnOffsetX: 2.5, AddOnOffsetY: -0.5 }),
    entity('Unit', 'CUnit', 'LabAddOn', { Attributes: [{ index: 'Structure', value: 1 }], AbilArray: links('Building', 'LabTrain'),
      AddedOnArray: entries({ UnitLink: 'Workshop', BehaviorLink: 'LabBehavior' }), AddOnOffsetX: 2.5, AddOnOffsetY: -0.5 }),
    entity('Unit', 'CUnit', 'SideAddOn', { Attributes: [{ index: 'Structure', value: 1 }], AbilArray: links('Building'),
      AddedOnArray: entries({ UnitLink: orphan ? 'NoSuchParent' : 'Workshop', BehaviorLink: 'SideBehavior' }), AddOnOffsetX: -2.5, AddOnOffsetY: -0.5 }),
    entity('Abil', 'CAbilQueue', 'QueueA', { QueueCount: queueCount, QueueSize: 5 }),
    entity('Abil', 'CAbilQueue', 'QueueB', { QueueCount: 1, QueueSize: 5 }),
    entity('Abil', 'CAbilTrain', 'Train', { InfoArray: entries({ Time: 20, Unit: entries('Soldier') }) }),
    entity('Abil', 'CAbilTrain', 'LabTrain', { InfoArray: entries({ Time: 30, Unit: entries('Soldier') }) }),
    entity('Abil', 'CAbilBuild', 'AddOns', { Type: 'AddOn', InfoArray: [
      { index: 'Build1', value: { Unit: 'PassiveAddOn', Time: 40 } },
      { index: 'Build2', value: { Unit: 'LabAddOn', Time: 25 } },
      { index: 'Build3', value: { Unit: 'SideAddOn', Time: 30 } },
    ] }),
  ]
  return cutFacts(entities, 'ExampleRace')
}
const typeOf = (cut, id) => cut.types.find(type => type.id === id)

test('queue abilities give the base lane count and a unit without one has none', () => {
  assert.equal(typeOf(facts(), 'Workshop').lanes, 1)
  assert.equal(typeOf(facts({ queueCount: 2 }), 'Workshop').lanes, 2)
  assert.equal(typeOf(facts({ extraQueue: true }), 'Workshop').lanes, 2)
  assert.equal(typeOf(facts(), 'Soldier').lanes, undefined)
})

test('an add-on is recognised by the data and its role follows its own abilities', () => {
  const cut = facts()
  assert.deepEqual(typeOf(cut, 'PassiveAddOn').addOn, { parents: ['Workshop'], slot: '2.5,-0.5', role: 'passive' })
  assert.equal(typeOf(cut, 'LabAddOn').addOn.role, 'technology')
  assert.equal(typeOf(cut, 'Workshop').addOn, undefined)
})

test('add-ons that share an attachment point are grouped, so several points mean several add-ons', () => {
  const slots = addOnSlots(facts(), 'Workshop')
  assert.deepEqual([...slots.keys()].sort(), ['-2.5,-0.5', '2.5,-0.5'])
  assert.deepEqual(slots.get('2.5,-0.5').map(type => type.id).sort(), ['LabAddOn', 'PassiveAddOn'])
  assert.deepEqual(slots.get('-2.5,-0.5').map(type => type.id), ['SideAddOn'])
  assert.equal(addOnSlots(facts(), 'Soldier').size, 0)
})

test('an add-on that names only an unknown parent is not an add-on', () => {
  assert.equal(typeOf(facts({ orphan: true }), 'SideAddOn').addOn, undefined)
})
