import assert from 'node:assert/strict'
import test from 'node:test'
import { cutFacts } from './catalog-facts.ts'

const entity = (namespace, typeId, entityId, fields) => ({ namespace, typeId, entityId, fields })
const entries = (...values) => values.map((value, index) => ({ index: String(index), value }))
const flags = (...names) => names.map(index => ({ index, value: 1 }))

test('battle export keeps glossary links in resolved order without expanding the production graph', () => {
  const data = [
    entity('Race', 'CRace', 'Example', { StartingUnitArray: entries({ Unit: 'ExampleFighter' }) }),
    entity('Unit', 'CUnit', 'ExampleFighter', { GlossaryStrongArray: ['Zergling', '$Null', 'Marine', 'Marine'],
      GlossaryWeakArray: entries('Roach', '', 'Zealot'), AIEvaluateAlias: 'Adept' }),
  ]
  const types = () => cutFacts(data, 'Example', undefined, true, undefined, true).types
  assert.equal(types().length, 2)
  assert.deepEqual(types()[1].glossary, { strong: ['Zergling', 'Marine', 'Marine'], weak: ['Roach', 'Zealot'], evaluateAlias: 'Adept' })
  assert.equal(cutFacts(data, 'Example').types[1].glossary, undefined)
  data[1].fields = { AIEvaluateAlias: '$Null' }
  assert.equal(types()[1].glossary, undefined)
})

test('a gas structure built on a geyser need not accept ordinary Harvest', () => {
  const data = [
    entity('Race', 'CRace', 'Example', { StartingUnitArray: entries({ Unit: 'Mine' }) }),
    entity('Unit', 'CUnit', 'Mine', { ResourceType: 'Vespene', BuiltOn: entries('Geyser'), Attributes: flags('Structure') }),
  ]
  const mine = () => cutFacts(data, 'Example', undefined, true).types.find(t => t.id === 'Mine')
  assert.equal(mine().resource, 2)
  assert.equal(mine().harvestable, false)
  data[1].fields.ResourceState = 'Harvestable'
  assert.equal(mine().resource, 2)
  assert.equal(mine().harvestable, true)
})

test('training keeps fractional command or fallback time to the next loop', () => {
  const facts = cutFacts([
    entity('Race', 'CRace', 'Example', { StartingUnitArray: entries({ Unit: 'Maker' }) }),
    entity('Unit', 'CUnit', 'Maker', { AbilArray: entries({ Link: 'Train' }) }),
    ...['A', 'B', 'C'].map(id => entity('Unit', 'CUnit', id, { BuildTime: 3.125 })),
    entity('Abil', 'CAbilTrain', 'Train', { InfoArray: entries(
      { Unit: entries('A'), Time: 44.8 }, { Unit: entries('B') }, { Unit: entries('C'), Time: 25 }) }),
  ], 'Example', undefined, true)
  assert.deepEqual(facts.types.find(t => t.id === 'Maker').makes.map(m => [m.time, m.trainLoops]),
    [[45, 717], [4, 50], [25, undefined]])
})

test('a visible player-charged warp recipe retains its command, shared pool and actual arrival delay', () => {
  const charge = { Location: 'Player', Link: 'Reserve', CountUse: 1, CountMax: 10 }
  const roster = [
    entity('Race', 'CRace', 'Example', { StartingUnitArray: entries({ Unit: 'Maker' }, { Unit: 'Form' }, { Unit: 'Supplier' }) }),
    entity('Unit', 'CUnit', 'Maker', { AbilArray: entries({ Link: 'Warp' }, { Link: 'Train' }, { Link: 'Morph' }),
      TrainCardCommands: ['Warp,Train1', 'Warp,Train4', 'Warp,Train9'] }),
    entity('Unit', 'CUnit', 'Form', { AbilArray: entries({ Link: 'Warp' }), TrainCardCommands: ['Warp,Train4'] }),
    entity('Unit', 'CUnit', 'Supplier', { AbilArray: entries({ Link: 'Warp' }) }),
    ...['Normal', 'Counter', 'Hidden'].map(id => entity('Unit', 'CUnit', id, {})),
    entity('Abil', 'CAbilTrain', 'Train', { InfoArray: entries({ Unit: entries('Normal') }) }),
    entity('Abil', 'CAbilMorph', 'Morph', { InfoArray: entries({ Unit: 'Form' }) }),
    entity('Abil', 'CAbilWarpTrain', 'Warp', { InfoArray: [
      { index: 'Train1', value: { Unit: 'Normal', Time: 5, Charge: charge } },
      { index: 'Train4', value: { Unit: 'Counter', Time: 5, Charge: charge } },
      { index: 'Train5', value: { Unit: 'Hidden', Time: 5, Charge: charge } },
      { index: 'Train9', value: { Unit: 'Hidden', Time: 5, Charge: { ...charge, Location: 'Unit' } } },
    ] }),
  ]
  const combat = cutFacts(roster, 'Example', undefined, true)
  const makes = id => combat.types.find(unit => unit.id === id).makes
  assert.deepEqual(makes('Maker').map(recipe => combat.types[recipe.product].id), ['Normal', 'Counter'])
  const [, warp] = makes('Maker')
  assert.equal(warp.time, 12)
  assert.deepEqual(warp.warp, { ability: 'Warp', command: 3, pool: 'Reserve', start: 0, use: 1, max: 10,
    chargeInterval: 0, cooldown: 0, materialize: 5 })
  assert.deepEqual(makes('Form'), [])
  assert.deepEqual(makes('Supplier'), [])
  assert.equal(cutFacts(roster, 'Example').types.find(unit => unit.id === 'Maker').makes.length, 1)
})

test('the air fixture keeps weapon planes, a flying mover and explicit batch prices', () => {
  const facts = cutFacts([
    entity('Race', 'CRace', 'Example', { StartingUnitArray: entries({ Unit: 'Yard' }) }),
    entity('Unit', 'CUnit', 'Yard', { Attributes: flags('Structure'), AbilArray: entries({ Link: 'Train' }) }),
    entity('Unit', 'CUnit', 'Interceptor', { WeaponArray: entries({ Link: 'AirWeapon' }), Mover: 'Flying', PlaneArray: flags('Air', 'Ground') }),
    entity('Unit', 'CUnit', 'Grounder', { WeaponArray: entries({ Link: 'GroundWeapon' }, { Link: 'MissingWeapon' }), PlaneArray: flags('Ground') }),
    entity('Unit', 'CUnit', 'Ship', { WeaponArray: entries({ Link: 'AirWeapon' }), Mover: 'Float', PlaneArray: flags('Ground') }),
    entity('Mover', 'CMover', 'Flying', { PathMode: 'Flying' }),
    entity('Mover', 'CMover', 'Float', { PathMode: 'Float' }),
    entity('Weapon', 'CWeaponLegacy', 'AirWeapon', { TargetFilters: 'Air;Ground,Dead' }),
    entity('Weapon', 'CWeaponLegacy', 'GroundWeapon', { TargetFilters: 'Ground;Air,Dead' }),
    entity('Abil', 'CAbilTrain', 'Train', { Flags: flags('IgnoreUnitCost'), InfoArray: entries(
      { Unit: entries('Interceptor', 'Interceptor'), Resource: [{ index: 'Minerals', value: 100 }, { index: 'Vespene', value: 25 }] },
      { Unit: entries('Grounder') }, { Unit: entries('Ship') },
    ) }),
  ], 'Example', undefined, true)
  const types = new Map(facts.types.map(type => [type.id, type]))
  assert.deepEqual(types.get('Interceptor').combat, { flies: true, hits: 2, weapons: [{ id: 'AirWeapon', filters: 'Air;Ground,Dead' }], unresolved: [] })
  assert.deepEqual(types.get('Grounder').combat, { flies: false, hits: 1, weapons: [{ id: 'GroundWeapon', filters: 'Ground;Air,Dead' }], unresolved: ['MissingWeapon'] })
  assert.equal(types.get('Ship').combat.waterOnly, true)
  assert.equal(types.get('Ship').combat.hits, 2)
  const first = types.get('Yard').makes[0]
  assert.deepEqual(first.batch, { products: [first.product, first.product], fee: [100, 25], payUnitCost: false })
})

test('a range marker cannot replace an attack command for army production', () => {
  const catalog = [
    entity('Race', 'CRace', 'Example', { StartingUnitArray: entries({ Unit: 'Unit' }) }),
    entity('Unit', 'CUnit', 'Unit', { WeaponArray: entries({ Link: 'Range' }), AbilArray: entries({ Link: 'Mode' }) }),
    entity('Abil', 'CAbilBehavior', 'Mode', {}),
    entity('Abil', 'CAbilAttack', 'Fire', {}),
    entity('Weapon', 'CWeaponLegacy', 'Range', { TargetFilters: 'Visible;Neutral' }),
  ]
  const combat = () => cutFacts(catalog, 'Example', undefined, true, new Set(['Range']), true)
    .types.find(t => t.id === 'Unit').combat
  assert.equal(combat().hits, 3)
  assert.equal(combat().attackCommand, false)
  catalog[1].fields.AbilArray = entries({ Link: 'Fire' })
  assert.equal(combat().attackCommand, true)
})

test('disabled slots and disabled weapon definitions do not grant starting target planes', () => {
  const catalog = [
    entity('Race', 'CRace', 'Example', { StartingUnitArray: entries({ Unit: 'Unit' }) }),
    entity('Unit', 'CUnit', 'Unit', { WeaponArray: entries({ Link: 'Enabled' }, { Link: 'Locked' },
      { Link: 'Slot', Options: flags('Disabled') }) }),
    entity('Weapon', 'CWeaponLegacy', 'Enabled', { TargetFilters: 'ground,Visible;Dead' }),
    entity('Weapon', 'CWeaponLegacy', 'Locked', { TargetFilters: 'air;Ground', Options: flags('Disabled') }),
    entity('Weapon', 'CWeaponLegacy', 'Slot', { TargetFilters: 'Air;Ground' }),
  ]
  for (const battle of [false, true]) {
    const t = cutFacts(catalog, 'Example', undefined, true, undefined, battle).types.find(t => t.id === 'Unit')
    assert.equal(t.combat.hits, 1)
    assert.deepEqual(t.combat.disabled, ['Locked', 'Slot'])
    assert.deepEqual(t.combat.weapons.map(w => w.id), ['Enabled'])
  }
  catalog[1].fields.BehaviorArray = entries({ Link: 'Initial' })
  const buff = { Modification: { WeaponEnableArray: entries('Locked', 'Slot') } }
  catalog.push(entity('Behavior', 'CBehaviorBuff', 'Initial', buff))
  for (const fields of [{}, { Duration: 2 }, { DisableValidatorArray: entries('Gate') },
    { RemoveValidatorArray: entries('Gate') }]) {
    catalog.at(-1).fields = { ...buff, ...fields }
    const t = cutFacts(catalog, 'Example', undefined, true).types.find(t => t.id === 'Unit')
    assert.equal(t.combat.hits, Object.keys(fields).length ? 1 : 3)
    assert.ok(t.combat.disabled.includes('Slot'))
  }
})

test('a complete weapon index distinguishes an invalid link from an unparsed declaration', () => {
  const entities = [
    entity('Race', 'CRace', 'Example', { StartingUnitArray: entries(
      { Unit: 'WithInvalidLink' }, { Unit: 'WithUnparsedLink' },
    ) }),
    entity('Unit', 'CUnit', 'WithInvalidLink', { WeaponArray: entries({ Link: 'GroundWeapon' }, { Link: 'InvalidWeapon' }) }),
    entity('Unit', 'CUnit', 'WithUnparsedLink', { WeaponArray: entries({ Link: 'GroundWeapon' }, { Link: 'UnparsedWeapon' }) }),
    entity('Weapon', 'CWeapon', 'GroundWeapon', { TargetFilters: 'Ground;Air' }),
  ]
  const facts = cutFacts(entities, 'Example', undefined, true, new Set(['GroundWeapon', 'UnparsedWeapon']))
  const byId = new Map(facts.types.map(type => [type.id, type.combat]))
  assert.equal(byId.get('WithInvalidLink').hits, 1)
  assert.deepEqual(byId.get('WithInvalidLink').absent, ['InvalidWeapon'])
  assert.deepEqual(byId.get('WithInvalidLink').unresolved, [])
  assert.equal(byId.get('WithUnparsedLink').absent, undefined)
  assert.deepEqual(byId.get('WithUnparsedLink').unresolved, ['UnparsedWeapon'])
})

test('production preserves nested completed-building gates without flattening alternatives', () => {
  const requirement = (id, link) => entity('Requirement', 'CRequirement', id, {
    NodeArray: [{ index: 'Use', value: { Link: link } }],
  })
  const node = (id, kind, fields) => entity('RequirementNode', 'CRequirement' + kind, id, fields)
  const building = id => entity('Unit', 'CUnit', id, { Attributes: flags('Structure') })
  const facts = cutFacts([
    entity('Race', 'CRace', 'Example', { StartingUnitArray: entries({ Unit: 'Maker' }, { Unit: 'Lab' }, { Unit: 'Workshop' }) }),
    entity('Unit', 'CUnit', 'Maker', { Attributes: flags('Structure'), AbilArray: entries({ Link: 'Train' }) }),
    building('Lab'), building('Workshop'),
    ...['First', 'Second'].map(id => entity('Unit', 'CUnit', id, {})),
    entity('Abil', 'CAbilTrain', 'Train', { InfoArray: entries(
      { Unit: entries('First'), Time: 10, Button: { Requirements: 'Both' } },
      { Unit: entries('Second'), Time: 10, Button: { Requirements: 'Either' } },
    ) }),
    requirement('Both', 'And'), requirement('Either', 'Or'),
    node('And', 'And', { OperandArray: entries('LabReady', 'Nested') }),
    node('Nested', 'And', { OperandArray: entries('WorkshopReady', 'LabReady') }),
    node('Or', 'Or', { OperandArray: entries('LabReady', 'WorkshopReady') }),
    node('LabReady', 'CountUnit', { Count: { Link: 'Lab', State: 'CompleteOnly' } }),
    node('WorkshopReady', 'CountUnit', { Count: { Link: 'Workshop', State: 'CompleteOnly' } }),
  ], 'Example', undefined, true, undefined, true)
  const recipes = facts.types.find(unit => unit.id === 'Maker').makes
  const first = recipes.find(recipe => facts.types[recipe.product].id === 'First')
  const second = recipes.find(recipe => facts.types[recipe.product].id === 'Second')
  assert.deepEqual(first.technology.units.map(type => facts.types[type].id).sort(), ['Lab', 'Workshop'])
  assert.equal(first.technology.requirement, 'Both')
  assert.equal(second.requires, true)
  assert.deepEqual(second.technology, { requirement: 'Either' })
})

test('a unique directly buildable witness satisfies an alias or a complete-unit disjunction', () => {
  const node = (id, kind, fields) => entity('RequirementNode', 'CRequirement' + kind, id, fields)
  const data = [
    entity('Race', 'CRace', 'Example', { StartingUnitArray: entries({ Unit: 'Builder' }) }),
    entity('Unit', 'CUnit', 'Builder', { AbilArray: entries({ Link: 'Build' }) }),
    ...['Plant', 'Upgraded', 'First', 'Second'].map(id => entity('Unit', 'CUnit', id, {
      Attributes: flags('Structure'), TechAliasArray: ['Plant', 'Upgraded'].includes(id) ? entries('Power') : [],
    })),
    entity('Abil', 'CAbilBuild', 'Build', { InfoArray: entries({ Unit: 'Plant', Time: 5 },
      { Unit: 'Upgraded', Time: 5, Button: { Requirements: 'Other' } },
      { Unit: 'First', Time: 5, Button: { Requirements: 'Either' } },
      { Unit: 'Second', Time: 5, Button: { Requirements: 'Alias' } }) }),
    ...['Either', 'Alias'].map(id => entity('Requirement', 'CRequirement', id, {
      NodeArray: [{ index: 'Use', value: { Link: id } }],
    })),
    node('Either', 'Or', { OperandArray: entries('Base', 'Better') }),
    ...[['Alias', 'Power'], ['Base', 'Plant'], ['Better', 'Upgraded']].map(([id, Link]) =>
      node(id, 'CountUnit', { Count: { Link, State: 'CompleteOnly' } })),
  ]
  const facts = cutFacts(data, 'Example', undefined, true, undefined, true)
  const recipes = facts.types.find(t => t.id === 'Builder').makes
  for (const m of recipes.slice(2)) assert.deepEqual(m.technology.units.map(i => facts.types[i].id), ['Plant'])
  assert.equal(recipes.length, 4)
  // Neither alias form is initially buildable. Only Plant becomes reachable through the depot.
  data.push(entity('Unit', 'CUnit', 'Depot', { Attributes: flags('Structure') }),
    entity('Requirement', 'CRequirement', 'Unlock', { NodeArray: [{ index: 'Use', value: { Link: 'DepotCount' } }] }),
    node('DepotCount', 'CountUnit', { Count: { Link: 'Depot', State: 'CompleteOnly' } }))
  const build = data.find(e => e.entityId === 'Build').fields.InfoArray
  build[0].value.Button = { Requirements: 'Unlock' }
  build.push({ index: '4', value: { Unit: 'Depot', Time: 5 } })
  const nested = cutFacts(data, 'Example', undefined, true, undefined, true)
  const gated = nested.types.find(t => t.id === 'Builder').makes
  assert.deepEqual(gated[3].technology.units.map(i => nested.types[i].id), ['Plant'])
  assert.deepEqual(gated[0].technology.units.map(i => nested.types[i].id), ['Depot'])
  build[1].value.Button = { Requirements: 'Unlock' }
  const ambiguous = cutFacts(data, 'Example', undefined, true, undefined, true)
  assert.equal(ambiguous.types.find(t => t.id === 'Builder').makes[3].technology.units, undefined)
})

test('only a sole empty Use conjunction opens a recipe without a witness', () => {
  const ids = ['Empty', 'ShowGate', 'Nested', 'Broken', 'Missing', 'Alternative']
  const facts = cutFacts([
    entity('Race', 'CRace', 'Example', { StartingUnitArray: entries({ Unit: 'Maker' }) }),
    entity('Unit', 'CUnit', 'Maker', { AbilArray: entries({ Link: 'Train' }) }),
    ...ids.map(id => entity('Unit', 'CUnit', id, {})),
    entity('Abil', 'CAbilTrain', 'Train', { InfoArray: entries(...ids.map(id => ({
      Unit: entries(id), Time: 5, Button: { Requirements: id },
    }))) }),
    ...ids.map(id => entity('Requirement', 'CRequirement', id, {
      NodeArray: [{ index: 'Use', value: { Link: id } },
        ...(id === 'ShowGate' ? [{ index: 'Show', value: { Link: 'Unknown' } }] : [])],
    })),
    ...['Empty', 'ShowGate'].map(id => entity('RequirementNode', 'CRequirementAnd', id, {})),
    entity('RequirementNode', 'CRequirementAnd', 'Nested', { OperandArray: entries('Empty') }),
    entity('RequirementNode', 'CRequirementAnd', 'Broken', { OperandArray: 'bad' }),
    entity('RequirementNode', 'CRequirementOr', 'Alternative', {}),
  ], 'Example', undefined, true, undefined, true)
  const recipes = facts.types.find(t => t.id === 'Maker').makes
  assert.equal(recipes.length, ids.length)
  assert.deepEqual(recipes[0].technology.units, [])
  for (const m of recipes.slice(1)) assert.equal(m.technology.units, undefined)
})

test('a show-only command requires permission for this product and a supported no-upgrade condition', () => {
  const node = (id, kind, fields) => entity('RequirementNode', 'CRequirement' + kind, id, fields)
  const commands = ['Plant', 'Held', 'Other', 'Missing']
  const facts = cutFacts([
    entity('Race', 'CRace', 'Example', { StartingUnitArray: entries({ Unit: 'Maker' }) }),
    entity('Unit', 'CUnit', 'Maker', { AbilArray: entries({ Link: 'Build' }) }),
    ...commands.map(id => entity('Unit', 'CUnit', id, { Attributes: flags('Structure') })),
    entity('Abil', 'CAbilBuild', 'Build', { InfoArray: entries(...commands.map(Unit => ({
      Unit, Time: 5, Button: { Requirements: Unit === 'Other' ? 'Plant' : Unit },
    }))) }),
    ...['Plant', 'Held'].map(id => entity('Requirement', 'CRequirement', id, {
      NodeArray: [{ index: 'Show', value: { Link: id } }],
    })),
    node('Plant', 'And', { OperandArray: entries('Allowed', 'Single') }),
    node('Allowed', 'AllowUnit', { Link: 'Plant' }),
    node('Single', 'Not', { OperandArray: entries('Multiple') }),
    node('Multiple', 'CountUpgrade', { Count: { Link: 'MultiSelected', State: 'CompleteOnly' } }),
    node('Held', 'CountBehavior', { Count: { Link: 'Prepared', State: 'CompleteOnlyAtUnit' } }),
  ], 'Example', undefined, true, undefined, true)
  const [plant, ...unknown] = facts.types.find(unit => unit.id === 'Maker').makes
  assert.deepEqual(plant.technology, { requirement: 'Plant', units: [],
    showOnly: { allowUnit: 'Plant', absentUpgrades: ['MultiSelected'] } })
  for (const other of unknown) assert.equal(other.technology.units, undefined)
})

test('a defence recipe preserves its slot but records a missing maker specialization', () => {
  const entities = [
    entity('Race', 'CRace', 'Example', { StartingUnitArray: entries({ Unit: 'AirHub' }, { Unit: 'GroundHub' }) }),
    entity('Unit', 'CUnit', 'AirHub', { AbilArray: entries({ Link: 'Build' }), BehaviorArray: entries({ Link: 'AirSpec' }) }),
    entity('Unit', 'CUnit', 'GroundHub', { AbilArray: entries({ Link: 'Build' }) }),
    entity('Unit', 'CUnit', 'Tower', {}),
    entity('Unit', 'CUnit', 'OtherTower', {}),
    entity('Abil', 'CAbilBuild', 'Build', { InfoArray: entries(
      { Unit: 'Tower', Button: { Requirements: 'HaveSpec' } },
      { Unit: 'OtherTower', Button: { Requirements: 'FoundationQueued' } },
    ) }),
    entity('Requirement', 'CRequirement', 'HaveSpec', { NodeArray: [{ index: 'Show', value: { Link: 'CountSpec' } }] }),
    entity('RequirementNode', 'CRequirementCountBehavior', 'CountSpec', { Count: { Link: 'AirSpec', State: 'CompleteOnlyAtUnit' } }),
    entity('Requirement', 'CRequirement', 'FoundationQueued', { NodeArray: [{ index: 'Show', value: { Link: 'CountQueued' } }] }),
    entity('RequirementNode', 'CRequirementCountBehavior', 'CountQueued', { Count: { Link: 'QueuedFoundation', State: 'CompleteOnlyAtUnit' } }),
  ]
  const facts = cutFacts(entities, 'Example', undefined, true, undefined, true)
  const makes = id => facts.types.find(type => type.id === id).makes
  assert.equal(makes('AirHub')[0].blockedOnReadyMaker, undefined)
  assert.equal(makes('GroundHub')[0].blockedOnReadyMaker, true)
  assert.equal(makes('GroundHub')[0].product, makes('AirHub')[0].product)
  assert.equal(makes('GroundHub')[1].requires, true)
  assert.equal(makes('GroundHub')[1].blockedOnReadyMaker, undefined)
})

test('battle facts preserve a validated two-hit volley and a catalogue-timed structure upgrade', () => {
  const entities = [
    entity('Race', 'CRace', 'Example', { StartingUnitArray: entries({ Unit: 'Platform' }) }),
    entity('Unit', 'CUnit', 'Platform', { LifeMax: 150, Attributes: flags('Structure'), AbilArray: entries({ Link: 'Convert' }),
      TechAliasArray: entries('BaseAlias', 'UnusedAlias') }),
    entity('Unit', 'CUnit', 'Turret', { LifeMax: 250, BuildTime: 35, Attributes: flags('Structure'),
      WeaponArray: entries({ Link: 'Burst' }) }),
    entity('Abil', 'CAbilMorph', 'Convert', {
      CmdButtonArray: [{ index: 'Execute', value: { DefaultButtonFace: 'Convert', Requirements: 'Ready' } }],
      Flags: flags('IgnoreUnitCost'), Cost: { Resource: [{ index: 'Minerals', value: 25 }] }, ValidatorArray: entries('UnitReady'),
      InfoArray: entries({ Unit: 'Turret', SectionArray: [{ index: 'Stats', value: { UseBuildTimeArray: flags('Delay') } }] }),
    }),
    entity('Requirement', 'CRequirement', 'Ready', { NodeArray: [{ index: 'Use', value: { Link: 'BaseCount' } }] }),
    entity('RequirementNode', 'CRequirementCountUnit', 'BaseCount', { Count: { Link: 'BaseAlias', State: 'CompleteOnly' } }),
    entity('Weapon', 'CWeaponLegacy', 'Burst', { Range: 7, Period: 1, DamagePoint: 0.25, TargetFilters: 'Air;Ground' }),
    entity('Effect', 'CEffectCreatePersistent', 'Burst', { PeriodCount: 2, WhichLocation: { Value: 'TargetUnit' },
      PeriodicEffectArray: entries('Missile'), PeriodicPeriodArray: entries(0, 0.125) }),
    entity('Effect', 'CEffectLaunchMissile', 'Missile', { ImpactEffect: 'Damage', ValidatorArray: entries('RangeGate'),
      AbsentDefaultTargetValidator: 'MissileTargetFilters' }),
    entity('Effect', 'CEffectDamage', 'Damage', { Amount: 10, AttributeBonus: [{ index: 'Armored', value: 4 }] }),
    entity('Validator', 'CValidatorLocationCompareRange', 'RangeGate', { WhichLocation: { Value: 'TargetUnit' }, Compare: 'LE', Range: 9 }),
  ]
  const facts = cutFacts(entities, 'Example', undefined, true, undefined, true)
  const base = facts.types.find(type => type.id === 'Platform')
  const [morph] = base.structureMorphs
  assert.equal(morph.time, 35)
  assert.deepEqual(morph.execution, { button: 'Convert', validators: ['UnitReady'], abilityFeeOnly: [25, 0] })
  assert.deepEqual(facts.morphGates.Ready.nodes.BaseCount, {
    kind: 'CRequirementCountUnit', operands: [], count: { link: 'BaseAlias', state: 'CompleteOnly' },
  })
  assert.deepEqual(Object.entries(facts.morphAliases), [['BaseAlias', [facts.types.indexOf(base)]]])
  const [weapon] = facts.types[morph.product].battle.weapons
  assert.deepEqual(weapon.hits.map(hit => [hit.at, hit.damage, hit.projectile, hit.bonuses.Armored]),
    [[0.25, 10, true, 4], [0.375, 10, true, 4]])
  assert.deepEqual(weapon.hits[0].validators, [{ id: 'RangeGate', operator: 'LE', distance: 9 }])
  assert.deepEqual(weapon.absentDefaultValidators, [{ effect: 'Missile', validator: 'MissileTargetFilters' }])
  const unsupported = cutFacts(entities.filter(item => item.entityId !== 'RangeGate'), 'Example', undefined, true, undefined, true)
  assert.deepEqual(unsupported.types[morph.product].battle.unsupported,
    [{ id: 'Burst', reason: 'Unmodelled weapon validator RangeGate' }])
})

test('attack is gated by an empty transport validator on the platform itself', () => {
  const units = [
    entity('Race', 'CRace', 'Example', { StartingUnitArray: entries({ Unit: 'Tower' }, { Unit: 'Ordinary' }) }),
    entity('Unit', 'CUnit', 'Tower', { LifeMax: 100, AbilArray: entries({ Link: 'Cargo' }), BehaviorArray: entries({ Link: 'Empty' }) }),
    entity('Unit', 'CUnit', 'Ordinary', { LifeMax: 100, BehaviorArray: entries({ Link: 'Empty' }) }),
    entity('Abil', 'CAbilTransport', 'Cargo', {}),
    entity('Behavior', 'CBehaviorBuff', 'Empty', { DisableValidatorArray: entries('NoCargo'),
      Modification: { AbilClassDisableArray: flags('CAbilAttack') } }),
    entity('Validator', 'CValidatorUnitCompareCargo', 'NoCargo', { Type: 'Load', WhichUnit: { Value: 'Target' } }),
  ]
  const exportUnits = () => new Map(cutFacts(units, 'Example', undefined, true, undefined, true).types.map(t => [t.id, t]))
  assert.equal(exportUnits().get('Tower').battle.requiresOccupant, true)
  assert.equal(exportUnits().get('Ordinary').battle.requiresOccupant, undefined)
  units.at(-1).fields.Negate = 1
  assert.equal(exportUnits().get('Tower').battle.requiresOccupant, undefined)
})

test('circular splash preserves radii and target exclusions and leaves directional effects open', () => {
  const entities = [
    entity('Race', 'CRace', 'Example', { StartingUnitArray: entries({ Unit: 'Guard' }) }),
    entity('Unit', 'CUnit', 'Guard', { LifeMax: 100, WeaponArray: entries({ Link: 'Burst' }, { Link: 'Cone' }) }),
    entity('Weapon', 'CWeaponLegacy', 'Burst', { Range: 6, Period: 2, TargetFilters: 'Air;Ground' }),
    entity('Weapon', 'CWeaponLegacy', 'Cone', { Range: 6, Period: 2, TargetFilters: 'Air;Ground' }),
    entity('Effect', 'CEffectDamage', 'Burst', { Amount: 25,
      ImpactLocation: { Value: 'TargetUnitOrPoint' }, SearchFilters: 'Air;Player',
      SearchFlags: flags('OffsetByUnitRadius'), AttributeFactor: [{ index: 'Armored', value: 1 }],
      ExcludeArray: entries({ Value: 'Target' }, { Value: 'Outer' }),
      AreaArray: entries({ Radius: 1, Fraction: 1 }, { Radius: 2, Fraction: 0.5 }) }),
    entity('Effect', 'CEffectDamage', 'Cone', { Amount: 25, AreaArray: entries({ Radius: 2, Arc: 90, Fraction: 1 }) }),
  ]
  const facts = cutFacts(entities, 'Example', undefined, true, undefined, true)
  const { weapons, unsupported } = facts.types.find(type => type.id === 'Guard').battle
  assert.deepEqual(weapons[0].hits[0].area, {
    rings: [{ radius: 1, fraction: 1 }, { radius: 2, fraction: 0.5 }],
    filters: 'Air;Player', excludeTarget: true, excludeSource: true, extendByTargetRadius: false, offsetByTargetRadius: true,
  })
  assert.deepEqual(unsupported, [{ id: 'Cone', reason: 'Unmodelled damage area geometry or conditions' }])
})

test('a deterministic impact keeps one independent damage path apart from unsupported side effects', () => {
  const data = [
    entity('Race', 'CRace', 'Example', { StartingUnitArray: entries({ Unit: 'Guard' }) }),
    entity('Unit', 'CUnit', 'Guard', { LifeMax: 100, WeaponArray: entries({ Link: 'Shot' }) }),
    entity('Weapon', 'CWeaponLegacy', 'Shot', { Range: 6, Period: 2, TargetFilters: 'Air;Ground', Effect: 'Launch' }),
    entity('Effect', 'CEffectLaunchMissile', 'Launch', { ImpactEffect: 'Set' }),
    entity('Effect', 'CEffectSet', 'Set', { EffectArray: entries('Side', 'Hit') }),
    entity('Effect', 'CEffectApplyBehavior', 'Side', { ValidatorArray: entries('Unknown') }),
    entity('Effect', 'CEffectDamage', 'Hit', { Amount: 7 }),
  ]
  const battle = () => cutFacts(data, 'Example', undefined, true, undefined, true).types.find(t => t.id === 'Guard').battle
  const result = battle()
  assert.equal(result.weapons.length, 0)
  assert.equal(result.unsupported[0].reason, 'Unmodelled weapon validator Unknown')
  assert.deepEqual(result.directHits[0].omitted, ['Side'])
  assert.deepEqual(result.directHits[0].weapon.hits.map(h => [h.damage, h.projectile]), [[7, true]])
  for (const [id, extra] of [['Set', { MaxCount: 1 }], ['Set', { Random: 1 }], ['Set', { Chance: 0.8 }],
    ['Set', { ValidatorArray: entries('Unknown') }], ['Launch', { ValidatorArray: entries('Unknown') }],
    ['Hit', { ValidatorArray: entries('Unknown') }], ['Hit', { AccumulatedFields: ['Amount'] }],
    ['Hit', { Chance: 0 }], ['Set', { EffectArray: entries('Missing', 'Hit') }]]) {
    const e = data.find(t => t.entityId === id)
    const old = e.fields
    e.fields = { ...old, ...extra }
    assert.equal(battle().directHits, undefined)
    e.fields = old
  }
  data[2].fields.Effect = 'Set'
  data[5].typeId = 'CEffectLaunchMissile'
  assert.equal(battle().directHits[0].weapon.hits[0].projectile, false)
})

test('a positive constant in a maximum proves only a lower bound for nominal damage', () => {
  const minimum = { id: 'Min', type: 'CAccumulatorConstant', Amount: '0.5' }
  const clamp = { id: 'Clamp', type: 'CAccumulatorArithmetic', Operation: 'Maximum',
    inputs: [{ id: 'Dynamic', type: 'CAccumulatorArithmetic' }, minimum] }
  const formula = { id: 'Formula', type: 'CAccumulatorArithmetic', inputs: [clamp] }
  const damage = { ArmorReduction: 0, Amount: { value: 0, AccumulatorArray: entries('Formula') },
    AccumulatedFields: ['Amount'], AmountExpression: formula }
  const setup = { Key: 'K', SourceKey: 'K', Operation: 'Set', Amount: 10 }
  const data = [
    entity('Race', 'CRace', 'Example', { StartingUnitArray: entries({ Unit: 'Guard' }) }),
    entity('Unit', 'CUnit', 'Guard', { LifeMax: 100, WeaponArray: entries({ Link: 'Shot' }) }),
    entity('Weapon', 'CWeaponLegacy', 'Shot', { Range: 6, Period: 2, TargetFilters: 'Air;Ground', Effect: 'Set' }),
    entity('Effect', 'CEffectSet', 'Set', { EffectArray: entries('Setup', 'Hit') }),
    entity('Effect', 'CEffectUserData', 'Setup', setup),
    entity('Effect', 'CEffectDamage', 'Hit', damage),
  ]
  const battle = () => cutFacts(data, 'Example', undefined, true, undefined, true).types.find(t => t.id === 'Guard').battle
  assert.deepEqual(battle().weapons, [])
  assert.equal(battle().directHits[0].floor.minimum, 0.5)
  assert.equal(battle().directHits[0].weapon.hits[0].damage, 0.5)
  for (const [obj, key, value] of [[minimum, 'Amount', 0], [minimum, 'type', 'Unknown'],
    [formula, 'id', 'Unrelated'], [clamp, 'Operation', 'Minimum'], [formula, 'MaxAccumulation', 0],
    [damage, 'ArmorReduction', 1], [setup, 'ValidatorArray', entries('Missing')], [setup, 'Operation', 'Add']]) {
    const old = obj[key]
    obj[key] = value
    assert.equal(battle().directHits, undefined, key)
    obj[key] = old
  }
})

test('a nested source-counter switch contributes one shared hit only when all branches agree', () => {
  const branch = (id, validator, effect, fallback) => entity('Effect', 'CEffectSwitch', id,
    { CaseArray: entries({ Validator: validator, Effect: effect }), CaseDefault: fallback })
  const path = id => entity('Effect', 'CEffectCreatePersistent', id, {
    InitialEffect: 'Impact', WhichLocation: { Value: 'TargetUnit' }, PeriodCount: 1, PeriodicEffectArray: entries('Next'),
  })
  const right = path('Right')
  const data = [
    entity('Race', 'CRace', 'Example', { StartingUnitArray: entries({ Unit: 'Guard' }) }),
    entity('Unit', 'CUnit', 'Guard', { LifeMax: 100, WeaponArray: entries({ Link: 'Volley' }) }),
    entity('Weapon', 'CWeaponLegacy', 'Volley', { Range: 6, Period: 2, TargetFilters: 'Air;Ground' }),
    branch('Volley', 'Mode', 'Inner', 'Right'), branch('Inner', 'Mode', 'Left', 'Top'),
    entity('Validator', 'CValidatorUnitCompareBehaviorCount', 'Mode', { Behavior: 'Stack', WhichUnit: { Value: 'Source' } }),
    right, path('Left'), path('Top'),
    entity('Effect', 'CEffectApplyBehavior', 'Next', { WhichUnit: { Value: 'Source' }, Behavior: 'Stack' }),
    entity('Effect', 'CEffectDamage', 'Impact', { Amount: 7 }),
  ]
  const battle = () => cutFacts(data, 'Example', undefined, true, undefined, true).types.find(t => t.id === 'Guard').battle
  assert.deepEqual(battle().weapons[0].hits.map(hit => hit.damage), [7])
  assert.equal(battle().weapons[0].commonImpact.paths.length, 3)
  right.fields.WhichLocation.Effect = 'TargetUnit'
  assert.equal(battle().weapons.length, 0)
  assert.equal(battle().candidateLocations, undefined)
  right.fields.MissingLocationEffect = 'TargetUnit'
  assert.equal(battle().candidateLocations[0].weapon.hits[0].damage, 7)
  assert.equal(battle().weapons.length, 0)
  delete right.fields.WhichLocation.Effect
  for (const change of [{ InitialEffect: 'Other' }, { PeriodCount: 2 }, { InitialDelay: 1 },
    { ValidatorArray: entries('Mode') }, { FinalEffect: 'Impact' }, { PeriodicEffectArray: entries('Impact') }]) {
    const old = right.fields
    right.fields = { ...old, ...change }
    assert.equal(battle().weapons.length, 0)
    right.fields = old
  }
  const counter = data.find(record => record.entityId === 'Next')
  counter.fields.Behavior = 'Unrelated'
  assert.equal(battle().weapons.length, 0)
  counter.fields.Behavior = 'Stack'
  data[3].fields.CaseDefault = 'Volley'
  assert.equal(battle().weapons.length, 0)
})

test('unit-target volleys allow proven absent template hooks and still reject an unresolved authored hook', () => {
  const entities = [
    entity('Race', 'CRace', 'Example', { StartingUnitArray: entries({ Unit: 'Guard' }) }),
    entity('Unit', 'CUnit', 'Guard', { LifeMax: 100, WeaponArray: entries({ Link: 'Volley' }, { Link: 'Tracking' }, { Link: 'Unknown' }) }),
    ...['Volley', 'Tracking', 'Unknown'].map(id =>
      entity('Weapon', 'CWeaponLegacy', id, { Range: 6, Period: 2, TargetFilters: 'Air;Ground' })),
    entity('Effect', 'CEffectCreatePersistent', 'Volley', { WhichLocation: { Value: 'TargetUnitOrPoint' },
      PeriodCount: 2, PeriodicEffectArray: entries('Missile', 'Missile'),
      AbsentDefaultPhaseEffects: [{ field: 'FinalEffect', link: 'VolleyFinal' }] }),
    entity('Effect', 'CEffectCreatePersistent', 'Tracking', { WhichLocation: { Value: 'TargetUnitOrPoint' } }),
    entity('Effect', 'CEffectCreatePersistent', 'Unknown', { WhichLocation: { Value: 'TargetUnitOrPoint' },
      ExpireEffect: 'UnknownExpire' }),
    entity('Effect', 'CEffectLaunchMissile', 'Missile', { ImpactEffect: 'Damage' }),
    entity('Effect', 'CEffectDamage', 'Damage', { Amount: 12 }),
  ]
  const facts = cutFacts(entities, 'Example', undefined, true, undefined, true)
  const { weapons, unsupported, inertWeapons } = facts.types.find(type => type.id === 'Guard').battle
  assert.deepEqual(weapons[0].hits.map(hit => [hit.damage, hit.projectile]), [[12, true], [12, true]])
  assert.deepEqual(weapons[0].absentDefaultPhaseEffects, [{ effect: 'Volley', field: 'FinalEffect', link: 'VolleyFinal' }])
  assert.deepEqual(inertWeapons, ['Tracking'])
  assert.deepEqual(unsupported, [{ id: 'Unknown', reason: 'Unmodelled persistent effect' }])
})

test('weapon guards distinguish caster filters and declared conjunctions from unknown validator graphs', () => {
  const entities = [
    entity('Race', 'CRace', 'Example', { StartingUnitArray: entries({ Unit: 'Guard' }) }),
    entity('Unit', 'CUnit', 'Guard', { LifeMax: 100, WeaponArray: entries({ Link: 'Attack' }) }),
    entity('Weapon', 'CWeaponLegacy', 'Attack', { Range: 6, Period: 2, TargetFilters: 'Air;Ground' }),
    entity('Effect', 'CEffectDamage', 'Attack', { Amount: 12, ValidatorArray: entries('Both') }),
    entity('Validator', 'CValidatorCombine', 'Both', { Type: 'And', CombineArray: entries('Ready', 'Active') }),
    entity('Validator', 'CValidatorUnitFilters', 'Ready', {
      WhichUnit: { Value: 'Caster' }, OtherUnit: { Value: 'Unknown' }, Filters: '-;UnderConstruction',
    }),
    entity('Validator', 'CValidatorUnitCompareBehaviorCount', 'Active', {
      WhichUnit: { Value: 'Caster' }, Compare: 'Eq', Behavior: 'Disabled', Value: 0, BehaviorAlignment: 'Any',
    }),
  ]
  const battle = catalog => cutFacts(catalog, 'Example', undefined, true, undefined, true).types.find(x => x.id === 'Guard').battle
  assert.deepEqual(battle(entities).weapons[0].hits[0].validators, [
    { id: 'Ready', filters: '-;UnderConstruction', subject: 'caster' }, { id: 'Active', behavior: 'Disabled', count: 0 },
  ])
  const combined = entities.find(row => row.entityId === 'Both')
  for (const fields of [{ Type: 'Or' }, { Type: 'And', CombineArray: entries('Both') }]) {
    Object.assign(combined.fields, fields)
    assert.deepEqual(battle(entities).unsupported, [{ id: 'Attack', reason: 'Unmodelled weapon validator Both' }])
  }
})

test('a declared explicit weapon link remains separate from a literal installed link', () => {
  const entities = [
    entity('Race', 'CRace', 'Example', { StartingUnitArray: entries({ Unit: 'Defence' }) }),
    entity('Unit', 'CUnit', 'Defence', { LifeMax: 100, WeaponArray: entries({ Link: 'Burst' }, { Link: 'Missing' }, { Link: 'Disabled' }) }),
    entity('Weapon', 'CWeaponLegacy', 'Burst', { Range: 6, Period: 2, TargetFilters: 'Air;Ground', Effect: '##id##Sequence' }),
    entity('Weapon', 'CWeaponLegacy', 'Missing', { Range: 6, Period: 2, TargetFilters: 'Air;Ground', Effect: '##id##Sequence' }),
    entity('Weapon', 'CWeaponLegacy', 'Disabled', { Range: 6, Period: 2, TargetFilters: 'Air;Ground',
      Effect: '##id##Sequence', Options: flags('Disabled') }),
    entity('Effect', 'CEffectCreatePersistent', 'BurstSequence', {
      PeriodCount: 2, PeriodicPeriodArray: entries(0, 0.15), PeriodicEffectArray: entries('Damage'),
    }),
    entity('Effect', 'CEffectDamage', 'Damage', { Amount: 9 }),
    entity('Effect', 'CEffectDamage', 'DisabledSequence', { Amount: 99 }),
  ]
  const facts = cutFacts(entities, 'Example', undefined, true, undefined, true)
  const { weapons, unsupported, candidateWeaponLinks } = facts.types.find(type => type.id === 'Defence').battle
  assert.deepEqual(weapons, [])
  assert.deepEqual(unsupported.map(weapon => weapon.id), ['Burst', 'Missing'])
  assert.equal(candidateWeaponLinks.length, 1)
  const [{ original, candidate, weapon }] = candidateWeaponLinks
  assert.deepEqual([original, candidate, weapon.id], ['##id##Sequence', 'BurstSequence', 'Burst'])
  assert.deepEqual(weapon.hits.map(hit => [hit.at, hit.damage]), [[0, 9], [0.15, 9]])
})
