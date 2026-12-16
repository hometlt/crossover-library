import assert from 'node:assert/strict'
import test from 'node:test'
import { cutFacts } from './catalog-facts.ts'

const entries = (...values) => values.map((value, index) => ({ index: String(index), value }))
const entity = (namespace, typeId, entityId, fields) => ({ namespace, typeId, entityId, fields })

function spawnFacts({ state = 'QueuedOrBetterAtUnit', activeBuff = false, effect = '', cap = 3 } = {}) {
  const behaviors = activeBuff ? ['Spawner', 'SpawnCooldown'] : ['Spawner']
  const facts = cutFacts([
    entity('Race', 'CRace', 'ExampleRace', { StartingUnitArray: entries({ Unit: 'SpawningHall', Count: 1 }) }),
    entity('Unit', 'CUnit', 'SpawningHall', { BehaviorArray: entries(...behaviors.map(Link => ({ Link }))) }),
    entity('Unit', 'CUnit', 'SpawnedMaker', {}),
    entity('Behavior', 'CBehaviorSpawn', 'Spawner', {
      InfoArray: entries({ Unit: 'SpawnedMaker', Count: 1, MaxCount: 5, Delay: 14, Requirements: 'MaySpawn', Effect: effect }),
    }),
    entity('Requirement', 'CRequirement', 'MaySpawn', { NodeArray: [{ index: 'Use', value: { Link: 'MaySpawnRoot' } }] }),
    entity('RequirementNode', 'CRequirementAnd', 'MaySpawnRoot', { OperandArray: entries('UnderLimit', 'Ready') }),
    entity('RequirementNode', 'CRequirementLT', 'UnderLimit', { OperandArray: entries('LocalCount', cap) }),
    entity('RequirementNode', 'CRequirementCountUnit', 'LocalCount', { Count: { Link: 'SpawnedMaker', State: state } }),
    entity('RequirementNode', 'CRequirementNot', 'Ready', { OperandArray: entries('HasCooldown') }),
    entity('RequirementNode', 'CRequirementCountBehavior', 'HasCooldown', {
      Count: { Link: 'SpawnCooldown', State: 'CompleteOnlyAtUnit' },
    }),
  ], 'ExampleRace')
  return facts.types.find(type => type.id === 'SpawningHall').spawn
}

test('quiet spawn uses the tighter per-maker cap from the data requirement', () => {
  const spawn = spawnFacts()
  assert.deepEqual(spawn, { product: 2, period: 14, max: 3, count: 1, start: 0, requirement: 'MaySpawn' })
  assert.equal(spawnFacts({ cap: 8 }).max, 5)
})

test('quiet spawn cannot assume a global count, a starting cooldown or an unmodelled effect', () => {
  assert.equal(spawnFacts({ state: 'QueuedOrBetter' }), undefined)
  assert.equal(spawnFacts({ activeBuff: true }), undefined)
  assert.equal(spawnFacts({ effect: 'ApplyCooldown' }), undefined)
})
