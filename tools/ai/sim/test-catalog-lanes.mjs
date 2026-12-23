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

// The stock reactor: a behavior of the parent with one more queue asks for the add-on (by tech alias) at the unit. The
// second add-on puts such a behavior on the parent itself.
function reactor({ structure = 1, link = 'AnyReactor', state = 'CompleteOnlyAtUnit', node = 'CRequirementCountUnit', parentBehavior } = {}) {
  const attached = (id, extra) => entity('Unit', 'CUnit', id, { Attributes: [{ index: 'Structure', value: structure }], AbilArray: links('Building'),
    AddedOnArray: entries({ UnitLink: 'Workshop', ...extra }), AddOnOffsetX: 2.5, AddOnOffsetY: -0.5 })
  const first = attached('First', {}), second = attached('Second', { ParentBehaviorLink: parentBehavior })
  first.fields.TechAliasArray = entries('AnyReactor')
  return cutFacts([
    entity('Race', 'CRace', 'ExampleRace', { StartingUnitArray: entries({ Unit: 'Workshop', Count: 1 }) }),
    entity('Unit', 'CUnit', 'Workshop', { Attributes: [{ index: 'Structure', value: 1 }], AbilArray: links('Queue', 'AddOns'), BehaviorArray: links('Burning', 'MoreQueues') }),
    first, second, entity('Abil', 'CAbilQueue', 'Queue', { QueueCount: 1 }),
    entity('Behavior', 'CBehaviorBuff', 'Burning', {}),
    entity('Behavior', 'CBehaviorBuff', 'MoreQueues', { Requirements: 'HaveReactor', Modification: { QueueCount: 1, QueueSize: 3 } }),
    entity('Behavior', 'CBehaviorBuff', 'TwoQueues', { Modification: { QueueCount: 2 } }),
    entity('Requirement', 'CRequirement', 'HaveReactor', { NodeArray: [{ index: 'Use', value: { Link: 'Node' } }] }),
    entity('RequirementNode', node, 'Node', { Count: { Link: link, State: state } }),
    entity('Abil', 'CAbilBuild', 'AddOns', { Type: 'AddOn', InfoArray: [{ index: 'Build1', value: { Unit: 'First', Time: 36 } }, { index: 'Build2', value: { Unit: 'Second', Time: 18 } }] }),
  ], 'ExampleRace')
}

test('the queues an add-on opens come from the behavior that asks for it', () => {
  const cut = reactor()
  assert.deepEqual(typeOf(cut, 'First').addOn.lanes, { Workshop: 1 })
  assert.equal(typeOf(cut, 'Second').addOn.lanes, undefined, 'the other add-on opens none')
  assert.equal(typeOf(cut, 'Workshop').lanes, 1, 'the base queue stays apart')
  assert.deepEqual(typeOf(reactor({ link: 'Second' }), 'Second').addOn.lanes, { Workshop: 1 }, 'named by its id')
})

test('a technical object attached to a structure is no add-on', () => {
  assert.equal(typeOf(reactor({ structure: 0 }), 'First').addOn, undefined)
})

test('a behavior the add-on puts on its parent counts too', () => {
  assert.deepEqual(typeOf(reactor({ parentBehavior: 'TwoQueues' }), 'Second').addOn.lanes, { Workshop: 2 })
  assert.equal(typeOf(reactor({ parentBehavior: 'Burning' }), 'Second').addOn.lanes, undefined)
})

test('a requirement of another shape opens nothing', () => {
  for (const other of [{ state: 'CompleteOnly' }, { node: 'CRequirementCountUpgrade' }, { link: 'Elsewhere' }]) {
    assert.equal(typeOf(reactor(other), 'First').addOn.lanes, undefined, JSON.stringify(other))
  }
})

test('a recipe that asks for an add-on of its own maker says which, and stays closed to who does not read it', () => {
  const structure = (id, extra) => entity('Unit', 'CUnit', id, { Attributes: [{ index: 'Structure', value: 1 }], ...extra })
  const count = (id, Link, State) => entity('RequirementNode', 'CRequirementCountUnit', id, { Count: { Link, State } })
  const recipe = (link, extra = []) => {
    const cut = cutFacts([
      entity('Race', 'CRace', 'ExampleRace', { StartingUnitArray: entries({ Unit: 'Workshop', Count: 1 }) }),
      structure('Workshop', { AbilArray: links('Queue', 'Train', 'AddOns') }), entity('Unit', 'CUnit', 'Tank', { BuildTime: 20 }),
      structure('Lab', { AddedOnArray: entries({ UnitLink: 'Workshop' }), TechAliasArray: entries('AnyLab') }),
      entity('Abil', 'CAbilQueue', 'Queue', { QueueCount: 1 }),
      entity('Abil', 'CAbilTrain', 'Train', { InfoArray: entries({ Time: 20, Unit: entries('Tank'), Button: { Requirements: 'Need' } }) }),
      entity('Abil', 'CAbilBuild', 'AddOns', { Type: 'AddOn', InfoArray: [{ index: 'Build1', value: { Unit: 'Lab', Time: 25 } }] }),
      entity('Requirement', 'CRequirement', 'Need', { NodeArray: [{ index: 'Use', value: { Link: 'And' } }] }),
      entity('RequirementNode', 'CRequirementAnd', 'And', { OperandArray: entries('Attached', 'Have', ...extra.map(node => node.entityId)) }),
      count('Attached', link, 'CompleteOnlyAtUnit'), count('Have', 'Workshop', 'CompleteOnly'), ...extra,
    ], 'ExampleRace', undefined, true, undefined, true)
    return { technology: typeOf(cut, 'Workshop').makes.find(make => make.kind === 'train').technology, id: at => cut.types[at].id }
  }
  for (const link of ['Lab', 'AnyLab']) {
    const { technology, id } = recipe(link)
    assert.equal(technology.units, undefined)
    assert.deepEqual([technology.atMaker.attached.map(id), technology.atMaker.units.map(id)], [['Lab'], ['Workshop']])
  }
  assert.equal(recipe('Elsewhere').technology.atMaker, undefined, 'no such add-on')
  assert.equal(recipe('Lab', [entity('RequirementNode', 'CRequirementNot', 'Odd', {})]).technology.atMaker, undefined, 'an unread part closes it')
})

test('a recipe says which shape and behaviours it asks of its own maker, and a behaviour counted anywhere names its carrier', () => {
  const structure = (id, extra) => entity('Unit', 'CUnit', id, { Attributes: [{ index: 'Structure', value: 1 }], ...extra })
  const count = (kind, id, Link, State) => entity('RequirementNode', 'CRequirementCount' + kind, id, { Count: { Link, State } })
  const recipe = nodes => {
    const cut = cutFacts([
      entity('Race', 'CRace', 'ExampleRace', { StartingUnitArray: entries({ Unit: 'Workshop', Count: 1 }) }),
      structure('Workshop', { AbilArray: links('Queue', 'Train', 'Grow', 'AddOns') }), entity('Unit', 'CUnit', 'Tank', { BuildTime: 20 }),
      structure('Factory'), structure('Tower', { BehaviorArray: links('Watched') }), structure('Bunker', { BehaviorArray: links('Shared') }), structure('Keep', { BehaviorArray: links('Shared') }),
      structure('Lab', { AddedOnArray: entries({ UnitLink: 'Workshop', BehaviorLink: 'LabHere' }) }),
      entity('Abil', 'CAbilQueue', 'Queue', { QueueCount: 1 }),
      entity('Abil', 'CAbilMorph', 'Grow', { InfoArray: [{ index: '0', value: { Unit: 'Factory' } }] }),
      entity('Abil', 'CAbilTrain', 'Train', { InfoArray: entries({ Time: 20, Unit: entries('Tank', 'Tower', 'Bunker', 'Keep'), Button: { Requirements: 'Need' } }) }),
      entity('Abil', 'CAbilBuild', 'AddOns', { Type: 'AddOn', InfoArray: [{ index: 'Build1', value: { Unit: 'Lab', Time: 25 } }] }),
      entity('Requirement', 'CRequirement', 'Need', { NodeArray: [{ index: 'Use', value: { Link: 'And' } }] }),
      entity('RequirementNode', 'CRequirementAnd', 'And', { OperandArray: entries(...nodes.map(node => node.entityId)) }), ...nodes,
    ], 'ExampleRace', undefined, true, undefined, true)
    const { technology } = typeOf(cut, 'Workshop').makes.find(make => make.kind === 'train')
    assert.equal(technology.units, undefined)
    const need = technology.atMaker, id = at => cut.types[at].id
    return need && { ...need, units: need.units.map(id), attached: need.attached.map(id), ...(need.shape && { shape: id(need.shape) }) }
  }
  const own = 'CompleteOnlyAtUnit', any = 'CompleteOnly'
  assert.deepEqual(recipe([count('Unit', 'A', 'Factory', own), count('Behavior', 'B', 'Lit', own)]), { units: [], attached: [], shape: 'Factory', buffs: ['Lit'] })
  assert.deepEqual(recipe([count('Unit', 'A', 'Workshop', own)]), { units: [], attached: [], shape: 'Workshop' })
  assert.deepEqual(recipe([count('Behavior', 'A', 'LabHere', any), count('Unit', 'B', 'Lab', own)]), { units: ['Lab'], attached: ['Lab'] })
  assert.deepEqual(recipe([count('Behavior', 'A', 'Watched', any)]), { units: ['Tower'], attached: [] })
  assert.equal(recipe([count('Behavior', 'A', 'Shared', any)]), undefined, 'two carriers')
  assert.equal(recipe([count('Behavior', 'A', 'Lit', 'QueuedOrBetter')]), undefined)
  assert.equal(recipe([count('Unit', 'A', 'Tower', own)]), undefined, 'no shape of this maker')
})

test('a check on a change of shape that every way to build the structure asks too is met by its place', () => {
  const structure = (id, extra) => entity('Unit', 'CUnit', id, { Attributes: [{ index: 'Structure', value: 1 }], ...extra })
  const morph = (...asked) => typeOf(cutFacts([
    entity('Race', 'CRace', 'ExampleRace', { StartingUnitArray: entries({ Unit: 'Hall', Count: 1 }) }),
    structure('Hall', { AbilArray: links('Build', 'Drop') }), structure('Barracks', { AbilArray: links('Grow') }), structure('Fortress'),
    ...['Build', 'Drop'].map((id, at) => entity('Abil', 'CAbilBuild', id, { InfoArray: [{ index: 'Build1', value: { Unit: 'Barracks', Time: 25, ValidatorArray: entries(...asked[at]) } }] })),
    entity('Abil', 'CAbilMorph', 'Grow', { ValidatorArray: entries('InRange'), InfoArray: [{ index: '0', value: { Unit: 'Fortress' } }] }),
  ], 'ExampleRace', undefined, true, undefined, true), 'Barracks').structureMorphs[0].execution
  assert.deepEqual(morph(['InRange', 'HasVision'], ['InRange']), { validators: ['InRange'], placed: ['InRange'] })
  assert.deepEqual(morph(['InRange'], ['HasVision']), { validators: ['InRange'] }, 'one way asks nothing')
})
