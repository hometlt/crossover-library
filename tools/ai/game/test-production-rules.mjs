// The rules a faction writes in its data (UniversalAIProduction) and their handlers, on a faction the AI knows nothing of.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { modkit } from '../workspace.mjs'
import { galaxyFunction } from './galaxy-function.mjs'
import { portReader } from './port-catalog.mjs'
const { parseCatalogXmlElements } = await import(modkit('modkit-extensions-blizzard/starcraft2/dist/modules/data/shared/catalog-engine/xml/index.js'))

const read = name => readFileSync(new URL(name, import.meta.url), 'utf8')
const army = read('../Army.galaxy')
const elements = text => parseCatalogXmlElements(text).flatMap(root => root.name === 'Catalog' ? root.children : [root])
const [schema, demo] = ['../UniversalAI.UserData.xml', 'demo-faction.xml'].map(name => elements(read(name)))
const NAMESPACES = [['Unit', /^CUnit$/u], ['User', /^CUser$/u], ['Race', /^CRace$/u], ['Behavior', /^CBehavior/u], ['Abil', /^CAbil/u], ['RequirementNode', /^CRequirement(?!$)/u], ['Requirement', /^CRequirement$/u]]
const PRODUCTS = ['Scout', 'Lancer', 'Titan', 'Mage', 'Rider', 'Golem', 'Priest', 'Wraith', 'Ogre', 'Veteran']
const [SCOUT, LANCER, TITAN, MAGE, RIDER, GOLEM, PRIEST, WRAITH, OGRE, VETERAN] = PRODUCTS.keys()

// `change` edits the rules (id -> element) before they are read; `makes` are more recipes.
function faction({ units = [], behaviors, handlers, change = () => {}, race = 'Demo', makes = [], ...rest } = {}) {
  const map = new Map()
  for (const element of structuredClone([...schema, ...demo])) {
    const key = NAMESPACES.find(([, kind]) => kind.test(element.name))[0] + '/' + element.attributes.id, had = map.get(key)
    if (had) had.children.push(...element.children)
    else map.set(key, element)
  }
  const table = map.get('User/UniversalAIProduction'), rule = id => table.children.find(row => row.name === 'Instances' && row.attributes.Id === id)
  change({ table, rule, set: (id, field, kind, value, index = 0) => {
    const row = rule(id), same = child => child.children[0].attributes.Id === field && Number(child.children[0].attributes.Index ?? 0) === index
    row.children = [...row.children.filter(child => !same(child)), { name: kind, attributes: { [kind]: value }, children: [{ name: 'Field', attributes: { Id: field, Index: String(index) }, children: [] }] }]
  } })
  const world = { units, handlers }
  if (behaviors) for (const [at, value] of behaviors.entries()) units[at].behaviors = value
  const catalog = { resolve: (namespace, id) => { const element = map.get(namespace + '/' + id); return element ? { typeId: element.name, element } : null } }
  const p = portReader(catalog, { units: ['Foundry'], world, makes: [...PRODUCTS.map((id, at) => ['Foundry', 'train', id, 'FoundryTrain', at]), ...makes], ...rest })
  if (race) p.load(race)
  const maker = p.type('Foundry')
  return { p, world, maker,
    asks: entry => Array.from({ length: p.MakeConds(maker, entry) }, (_, at) => [p.MakeCondKind(maker, entry, at), p.id(p.MakeCondWhat(1, maker, entry, at))]),
    open: (entry, uid = 0) => Array.from({ length: p.MakeConds(maker, entry) }, (_, at) => p.CondMet(1, uid, maker, entry, at)).every(Boolean) }
}
const foundry = { type: 'Foundry', x: 20, y: 20 }
const [HAVE, ATTACHED, BUFF] = [1, 2, 4]

test('without rules, or with those of another race, everything is read from the data as before', () => {
  for (const race of [null, 'Terr']) {
    const f = faction({ race, units: [foundry] })
    assert.deepEqual([LANCER, MAGE, WRAITH].map(f.asks), [[], [], []])
    assert.deepEqual(f.asks(VETERAN), [[ATTACHED, '']])
    assert.deepEqual([f.p.AddonLanes(f.maker, 1), f.p.TrainLanes(0), f.world.log], [0, 1, []])
  }
})

test('every relation asks the core for the right structure', () => {
  const f = faction()
  assert.deepEqual(f.world.log, [])
  assert.deepEqual([SCOUT, LANCER, TITAN, MAGE, RIDER, GOLEM, PRIEST, OGRE, VETERAN].map(f.asks), [[], [[ATTACHED, 'Smithy']], [[HAVE, 'Foundry']], [[BUFF, 'Shrine']], [[BUFF, 'Stable']],
    [[BUFF, 'Forge'], [BUFF, 'Press']], [[HAVE, 'Temple']], [[BUFF, 'Obelisk']], []])
  assert.equal(f.p.id(f.p.MakeCondForm(f.maker, TITAN, 0)), 'GreatFoundry')
  assert.deepEqual([MAGE, RIDER, OGRE].map(entry => f.p.MakeCondReach(1, f.maker, entry, 0)), [6, 3, 5])
})

test('a recipe opens at the maker whose surroundings fit and at no other one', () => {
  const at = (type, x, y, more) => ({ type, x, y, ...more })
  const cases = [
    [LANCER, [{ ...foundry, addons: [{ type: 'Smithy' }] }], [{ ...foundry, addons: [{ type: 'Shrine' }] }], [{ ...foundry, addons: [{ type: 'Smithy', ready: false }] }]],
    [TITAN, [{ ...foundry, type: 'GreatFoundry' }], [foundry, at('GreatFoundry', 40, 40)]],
    [MAGE, [foundry, at('Shrine', 26, 20)], [foundry, at('Shrine', 26.1, 20)], [foundry, at('Shrine', 24, 20, { ready: false })], [foundry, at('Shrine', 24, 20, { owner: 2 })], [foundry, at('Shrine', 24, 20, { dead: true })]],
    [MAGE, [foundry, at('HighShrine', 20, 25)]],
    [RIDER, [foundry, at('Stable', 23, 21)], [foundry, at('Stable', 24, 20)], [foundry, at('Stable', 23, 23)]],
    [GOLEM, [foundry, at('Forge', 23, 20), at('Pipe', 20, 22.5), at('Pipe', 20, 24.5), at('Press', 20, 27)], [foundry, at('Forge', 23, 20), at('Pipe', 20, 22.5), at('Press', 20, 27)],
      [foundry, at('Forge', 23, 20)], [foundry, at('Forge', 23, 20), at('Shrine', 20, 23), at('Press', 20, 26)]],
    [PRIEST, [foundry, at('Temple', 90, 90)], [foundry]],
    [OGRE, [{ ...foundry, behaviors: { Blessed: 2 } }], [{ ...foundry, behaviors: { Blessed: 1 } }, at('Obelisk', 22, 20), at('Obelisk', 18, 20)]],
  ]
  for (const [entry, right, ...wrong] of cases) {
    assert.equal(faction({ units: right }).open(entry), true, PRODUCTS[entry])
    for (const units of wrong) assert.equal(faction({ units }).open(entry), false, PRODUCTS[entry] + ' ' + JSON.stringify(units.slice(1)))
  }
})

test('modes: a rule adds to the data, replaces what it asks of the maker, or takes it away', () => {
  const set = (mode, source) => ({ set: put }) => { put('Veterans', 'Mode', 'String', mode); if (source) { put('Veterans', 'Relation', 'String', 'Player'); put('Veterans', 'Source', 'Unit', source) } }
  assert.deepEqual(faction({ change: set('Add', 'Temple') }).asks(VETERAN), [[HAVE, 'Temple'], [ATTACHED, '']])
  assert.deepEqual(faction({ change: set('Replace', 'Temple') }).asks(VETERAN), [[HAVE, 'Temple']])
  assert.deepEqual(faction({ change: ({ set: put }) => put('Veterans', 'Source', 'Unit', 'Shrine') }).asks(VETERAN), [[ATTACHED, '']], 'it names another source')
  assert.deepEqual(faction({ change: ({ set: put }) => put('Veterans', 'Source', 'Unit', '$Null') }).asks(VETERAN), [], 'no source: whatever is asked of the maker')
})

test('queues of an attached structure', () => {
  const lanes = change => { const f = faction({ change }); f.asks(LANCER); return f.p.AddonLanes(f.maker, f.p.type('Smithy')) }
  assert.equal(lanes(), 1)
  assert.equal(lanes(({ set }) => { set('Veterans', 'Product', 'Unit', '$Null'); set('Veterans', 'Source', 'Unit', 'Smithy') }), 1, 'Disable takes the queues of the data, not of a rule')
})

test('a mistake switches off its rule alone, with its name in the log', () => {
  const wrong = [['Relation', 'String', 'Orbit'], ['Version', 'Int', '2'], ['Mode', 'String', 'Maybe'], ['Source', 'Unit', 'Nowhere'], ['Product', 'Unit', 'Nobody'], ['Radius', 'Fixed', '0'], ['Need', 'String', 'Some'], ['Count', 'Int', '-1'], ['Provides', 'Int', '1'], ['Queues', 'Int', '1']]
  for (const [field, kind, value] of wrong) {
    const f = faction({ change: ({ set }) => set('Mages', field, kind, value) })
    assert.deepEqual(f.world.log, ['ViseAI production rule Mages is left out: ' + field])
    assert.deepEqual([f.asks(MAGE), f.asks(RIDER), f.asks(LANCER)], [[], [[BUFF, 'Stable']], [[ATTACHED, 'Smithy']]])
  }
  const later = faction({ change: ({ table, set }) => { table.children.unshift({ name: 'Fields', attributes: { Id: 'Mood', Type: 'Color', Count: '1' }, children: [] }); set('Mages', 'Mood', 'Color', '1') } })
  assert.deepEqual([later.world.log, later.asks(MAGE)], [[], [[BUFF, 'Shrine']]], 'a field of a later version is passed over')
})

test('rules loaded after a recipe was read count from then on, and once for two players of a race', () => {
  const f = faction({ race: null, units: [foundry] })
  assert.deepEqual([f.asks(MAGE), f.asks(VETERAN)], [[], [[ATTACHED, '']]])
  f.p.load('Demo'); f.p.load('Demo')
  assert.deepEqual([f.asks(MAGE), f.asks(VETERAN), f.p.s.libCCAI_rule_Total], [[[BUFF, 'Shrine']], [], 9])
})

test('a handler decides when it knows, and the rule when it does not', () => {
  const asked = []
  let ritual = 0
  const f = faction({ units: [foundry, { type: 'Stable', x: 23, y: 20 }], change: ({ set }) => set('Riders', 'Handler', 'String', 'Demo/Ritual'),
    handlers: { 'Demo/Ritual': (question, call) => { asked.push([question, call.Rule, call.Product, call.Unit?.type]); return question === 2 ? 3 : question === 3 ? { Result: 1, Source: 'Obelisk' } : question === 1 && call.Rule === 'Wraiths' ? ritual : undefined } } })
  assert.deepEqual([f.open(WRAITH), f.open(RIDER)], [false, true], 'no answer about the riders: the stable is there')
  assert.deepEqual(asked, [[1, 'Wraiths', 'Wraith', 'Foundry'], [1, 'Riders', 'Rider', 'Foundry']])
  ritual = 1
  assert.equal(f.open(WRAITH), false, 'an answer is kept for a second')
  f.world.time = 1
  assert.equal(f.open(WRAITH), true)
  assert.deepEqual(f.asks(WRAITH), [[BUFF, 'Obelisk']])
  assert.equal(f.p.TrainLanes(0), 3)
})

test('a handler that waits or answers nonsense is left alone for a minute', () => {
  for (const bad of [world => { world.time += 1; return 1 }, () => 7]) {
    let calls = 0
    const f = faction({ units: [foundry], handlers: { 'Demo/Ritual': () => { calls += 1; return bad(f.world) } } })
    assert.equal(f.open(WRAITH), false)
    assert.match(f.world.log.join(), /handler Demo\/Ritual waited or gave a wrong answer to question 1 of rule Wraiths/u)
    f.world.time += 5
    assert.deepEqual([f.open(WRAITH), calls], [false, 1])
    f.world.time += 60
    f.open(WRAITH)
    assert.equal(calls, 2)
  }
})

// The core over the real port: what it does about a mechanic it knows nothing of.
const core = ['TechConditionForm', 'TechPathAdd', 'TechPathAddForm', 'TechPathAcyclic', 'TechPath', 'TechDo'].map(name => galaxyFunction(army, 'libCCAI_gf_' + name)).join('\n') +
  '\nglobalThis.path = libCCAI_gf_TechPath; globalThis.act = libCCAI_gf_TechDo;'
function planner(handler, entry = WRAITH) {
  const built = [], list = () => new Proxy([], { get: (target, key) => target[key] ?? 0 })
  const more = { globalThis: {}, libCCAI_TECH_None: 0, libCCAI_TECH_Build: 1, libCCAI_TECH_Attach: 2, libCCAI_TECH_Research: 3, libCCAI_TECH_PathNodes: 12, libCCAI_ARMY_AlternateRecipes: 4,
    ...Object.fromEntries([...army.matchAll(/^(?:int|bool)\[[^\]]+\] (libCCAI_(?:Tech|Unit)\w+);/gmu)].map(([, name]) => [name, list()])),
    ...Object.fromEntries([...army.matchAll(/^const int (libCCAI_TECH_\w+) = (\d+);/gmu)].map(([, name, value]) => [name, Number(value)])),
    libCCAI_TechQueueTail: 0, libCCAI_TechEdgeTail: 0, libCCAI_TechPathFormCount: 0, libCCAI_TechPathCost: 0,
    libCCAI_port_TypeCost: () => 100, libCCAI_port_MorphCost: () => 50, libCCAI_gf_TechGiven: () => false, libCCAI_gf_TechEntryOf: () => -1, libCCAI_gf_TechMakerOf: () => -1, libCCAI_gf_TechPreferReadyMaker: () => -1,
    libCCAI_gf_TechStructureMorph: (_player, type) => { built.push(type); return 0 }, libCCAI_gf_ArmyHas: () => 0 }
  const f = faction({ units: [foundry], handlers: { 'Demo/Ritual': handler }, core, more })
  return { ...f, path: () => more.globalThis.path(1, f.maker, entry), act: () => more.globalThis.act(1, f.maker, entry, 0, 5, 0, 1, false), built }
}
test('the core lets the faction get by itself what no structure gives', () => {
  let state = 'idle'
  const plan = planner(question => question === 1 ? Number(state === 'done') : question === 4 ? (state === 'idle' ? (state = 'chant', 1) : 2) : undefined)
  assert.equal(plan.path(), 0, 'the way is open although nobody builds anything for it')
  assert.deepEqual([plan.act(), state], [true, 'chant'], 'asked for, and waited for')
  plan.world.time = 2
  assert.equal(plan.act(), true)
  state = 'done'
  plan.world.time = 4
  assert.deepEqual([plan.open(WRAITH), plan.act()], [true, false], 'nothing left to get')
  assert.deepEqual(plan.built, [])
})
test('a handler that keeps refusing neither blocks the core nor keeps the way open', () => {
  let calls = 0
  const plan = planner(question => question === 4 ? (calls += 1, 0) : question === 1 ? 0 : undefined)
  for (const time of [0, 5, 11, 22]) { plan.world.time = time; assert.equal(plan.act(), false) }
  assert.equal(calls, 3, 'ten seconds between two requests')
  assert.equal(plan.path(), -1)
  plan.world.time = 83
  assert.equal(plan.path(), 0, 'tried again a minute later')
})
test('a rule whose handler is not there is closed, not taken for open', () => {
  const plan = planner(undefined)
  assert.deepEqual([plan.open(WRAITH), plan.path(), plan.act()], [false, -1, false])
})
