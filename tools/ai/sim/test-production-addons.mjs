// Add-ons of the bench: the real economy, technology and queue code with SimAddons.galaxy and SimLanes.galaxy over it.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { galaxyFunction } from '../game/galaxy-function.mjs'
import { addonsPort, attachments } from './production-addons.ts'
import { hasLanes, lanesPort } from './production-lanes.ts'

const read = name => readFileSync(new URL(name, import.meta.url), 'utf8').replaceAll('\r\n', '\n')
const technology = read('SimTechnology.galaxy')
const access = technology.slice(technology.indexOf('// Exercise a requested')) + '\n' + read('ProductionAccess.galaxy')
// As runtime-map.ts puts the recipe conditions into the economy.
const economy = read('SimEconomy.galaxy').replace(/^\/\/ BEGIN quiet recipe checks[\s\S]*?^\/\/ END quiet recipe checks$/mu,
  () => technology.slice(0, technology.indexOf('// Exercise a requested')))
  .replace('return libCCAI_COND_Have; }', 'if (SimEco_TechForm(type, entry, index, false) < 0) { return libCCAI_COND_Upgrade; } return libCCAI_COND_Have; }')
const [BARRACKS, SOLDIER, TANK, LAB, REACTOR, RADAR, ACADEMY, HERO] = [1, 2, 3, 4, 5, 6, 7, 8]
const attach = product => ({ kind: 'build', placement: 'attach', product })
const addOn = (slot, lanes) => ({ parents: ['Barracks'], slot, role: lanes ? 'passive' : 'technology', ...(lanes && { lanes: { Barracks: lanes } }) })
const facts = { types: [{ id: '', makes: [] },
  { id: 'Barracks', structure: true, makes: [{ kind: 'train', product: SOLDIER }, { kind: 'train', product: TANK }, attach(LAB), attach(REACTOR), attach(RADAR), { kind: 'train', product: HERO }] },
  { id: 'Soldier', makes: [] }, { id: 'Tank', makes: [] },
  { id: 'Lab', structure: true, makes: [], addOn: addOn('2.5,-0.5') }, { id: 'Reactor', structure: true, makes: [], addOn: addOn('2.5,-0.5', 1) },
  { id: 'Radar', structure: true, makes: [], addOn: addOn('0,3') }, { id: 'Academy', structure: true, makes: [] }, { id: 'Hero', makes: [] }] }
const [TRAIN, TANKS, LABS, REACTORS, RADARS, HEROES] = [0, 1, 2, 3, 4, 5]
const compose = () => lanesPort(addonsPort(economy, facts, () => read('SimAddons.galaxy')), access, facts, () => read('SimLanes.galaxy')).source

function world({ stock = 10000, at = [[10, 10], [30, 10]], extra = [] } = {}) {
  const ported = compose(), born = []
  const zero = () => Array(64).fill(0)
  const units = [...at.map(([x, y]) => [BARRACKS, x, y]), ...extra]
  const fill = values => Object.assign(zero(), values)
  const s = {
    libCCAI_MAKE_Train: 1, libCCAI_MAKE_Build: 2, libCCAI_MAKE_Attach: 5, libCCAI_COND_Have: 1, libCCAI_COND_Attached: 2, libCCAI_COND_Upgrade: 3,
    SimEco_ACT_Idle: 0, SimEco_ACT_Building: 5, SimEco_ACT_Deploying: 6, SimEco_Loops: 16, SimEco_Loop: 0, SimEco_UnitLimit: 64, SimLane_Room: 64, SimLane_Total: 0, SimAdd_Room: 64, SimAdd_Total: 0, SimEco_TechGateCount: 0,
    SimEco_UnitTotal: units.length, SimEco_Owner: fill(units.map(() => 1)), SimEco_Type: fill(units.map(([type]) => type)), SimEco_Ready: fill(units.map(() => true)),
    SimEco_X: fill(units.map(([, x]) => x)), SimEco_Y: fill(units.map(([, , y]) => y)), SimEco_Parent: fill(units.map(() => -1)),
    SimEco_BatchSize: Array(64).fill(1), SimEco_Stock: [0, 0, stock, stock], SimYard_TrainedBy: zero(), SimEco_TechRecipe: Array(512).fill(0), SimEco_TechUnit: Array(512).fill(0), SimEco_TechAlternate: Array(512).fill(0),
    Sim_SPAWN_Product: 0, Sim_SpawnFact: () => 0, libCCAI_port_Passable: x => x < 60, libCCAI_port_TypeDropOff: () => false,
    libCCAI_port_TypeFood: type => [SOLDIER, TANK, HERO].includes(type) ? -1 : 0, libCCAI_port_TypeCost: (type, kind) => kind ? 25 : [LAB, REACTOR, RADAR].includes(type) ? 60 : 50, libCCAI_port_SupplyCap: () => 200,
    libCCAI_port_MakeConsumes: () => false, libCCAI_port_MakeRequires: (_type, entry) => [TANKS, RADARS, HEROES].includes(entry),
    libCCAI_port_MakeKind: (type, entry) => { const make = facts.types[type].makes[entry]; return !make ? 0 : make.kind === 'train' ? 1 : 5 },
    libCCAI_port_MakeProduct: (type, entry) => facts.types[type].makes[entry]?.product ?? 0, libCCAI_port_TypeMakes: type => facts.types[type].makes.length,
    libCCAI_port_MakeTime: () => 25, Sim_TrainLoops: () => 320,
    SimEco_Spawn: (owner, type, x, y, ready, parent) => {
      const u = s.SimEco_UnitTotal++
      for (const [name, value] of Object.entries({ Owner: owner, Type: type, X: x, Y: y, Ready: ready, Parent: parent, Act: 0, Timer: 0, Queue: 0, BatchSize: 1 })) s['SimEco_' + name][u] = value
      if (ready) born.push([s.SimEco_Loop, type])
      return u
    },
  }
  for (const [, name] of ported.matchAll(/^(?:int|fixed|bool)\[\d+\] (Sim(?:Eco|Lane|Add)_\w+);$/gmu)) s[name] ??= zero()
  const wanted = /^(?:SimLane_\w+|SimAdd_\w+|SimEco_(?:QueueRecipe|TechForm|RecipeUnlocked|Tick)|Sim_EcoTechGate|libCCAI_port_(?:UnitIdle|UnitQueue|TrainLanes|IncompleteUnitCount|SupplyUsed|TrainOpen|OrderTrainRecipe|OrderAttachRecipe|MakeFind|MakeConds|MakeCondForm|MakeCondKind|MakeCondWhat|CondMet|UpgradeDone|AddonLanes|UnitHasAddon|AttachPending|AttachRoom|AttachZone))$/u
  const names = [...ported.matchAll(/^(?:bool|int|void|fixed) (\w+)\([^\n]*\{/gmu)].map(match => match[1]).filter(name => wanted.test(name))
  const text = ported.replace(/^((?:bool|int|void|fixed) \w+\([^\n]*\) \{) (.*) \}$/gmu, '$1\n    $2\n}').replace(/^\w+ \w+\([^\n]*\);$/gmu, '')
  const api = runInNewContext(names.map(name => galaxyFunction(text, name)).join('\n') + `\n({ ${names} })`, s)
  const port = Object.fromEntries(names.filter(name => name.startsWith('libCCAI_port_')).map(name => [name.slice(13), api[name]]))
  // The tank asks for a lab of its maker; the radar for an academy anywhere; the hero for both add-ons of its maker.
  api.Sim_EcoTechGate(BARRACKS, TANKS, LAB, -1)
  api.Sim_EcoTechGate(BARRACKS, RADARS, ACADEMY, 0)
  api.Sim_EcoTechGate(BARRACKS, HEROES, LAB, -1)
  api.Sim_EcoTechGate(BARRACKS, HEROES, RADAR, -1)
  const product = [SOLDIER, TANK, LAB, REACTOR, RADAR, HERO]
  return { s, born, ...port, run: loops => { for (let i = 0; i < loops; i += 8) api.SimEco_Tick(8) },
    train: (entry, uid = 0) => port.OrderTrainRecipe(uid, product[entry], BARRACKS, entry),
    attach: (entry, uid = 0) => port.OrderAttachRecipe(uid, product[entry], BARRACKS, entry) }
}

test('a faction without add-ons keeps its source to the byte', () => {
  const plain = { types: facts.types.map(({ addOn: _, ...type }) => type) }
  assert.deepEqual(attachments(plain), [])
  assert.equal(hasLanes(plain), false)
  assert.ok(addonsPort(economy, plain, () => assert.fail('read for nothing')) === economy)
})

test('add-ons at one offset share a place, others have their own', () => {
  assert.deepEqual(attachments(facts).map(({ addOn, place, lanes }) => [addOn, place, lanes]), [[LAB, 0, 0], [REACTOR, 0, 1], [RADAR, 1, 0]])
  const w = world()
  assert.deepEqual([0, 1, 2, 4, 5, 6, 8].map(what => w.AttachZone(BARRACKS, what)), [2.5, -0.5, 1, 0, 3, 1, 0])
  assert.ok(w.AttachZone(SOLDIER, 2) === 0 && w.AttachZone(BARRACKS, 16) === 1.5)
})

test('a lab is paid at once, keeps its maker busy and opens the recipe at this maker only', () => {
  const w = world()
  assert.deepEqual([w.MakeCondKind(BARRACKS, TANKS, 0), w.MakeCondWhat(1, BARRACKS, TANKS, 0), w.MakeCondKind(BARRACKS, RADARS, 0)], [2, LAB, 1])
  assert.equal(w.train(TANKS), false)
  assert.ok(w.attach(LABS))
  assert.deepEqual([w.s.SimEco_Stock[2], w.s.SimEco_Stock[3], w.s.SimYard_TrainedBy[2]], [9940, 9975, 1])
  assert.ok(w.UnitHasAddon(0) && w.AttachPending(0, BARRACKS, TANKS, 0) && !w.UnitHasAddon(1))
  assert.ok(!w.UnitIdle(0) && !w.TrainOpen(0) && !w.train(TRAIN) && !w.attach(REACTORS))
  w.run(25 * 16 - 8)
  assert.equal(w.train(TANKS), false)
  w.run(16)
  assert.ok(w.UnitIdle(0) && !w.AttachPending(0, BARRACKS, TANKS, 0))
  assert.ok(w.CondMet(1, 0, BARRACKS, TANKS, 0) && !w.CondMet(1, 1, BARRACKS, TANKS, 0) && !w.CondMet(1, -1, BARRACKS, TANKS, 0))
  assert.ok(w.train(TANKS) && !w.train(TANKS, 1))
})

test('a reactor opens a second lane while it stands', () => {
  const w = world()
  assert.equal(w.AddonLanes(BARRACKS, REACTOR), 1)
  assert.ok(w.attach(REACTORS))
  assert.equal(w.TrainLanes(0), 1)
  w.run(26 * 16)
  assert.deepEqual([w.TrainLanes(0), w.TrainLanes(1)], [2, 1])
  assert.ok(w.train(TRAIN) && w.TrainOpen(0) && w.train(TRAIN) && !w.TrainOpen(0))
  w.run(320)
  assert.deepEqual(w.born.map(([, type]) => type), [SOLDIER, SOLDIER])
  assert.equal(w.born[0][0], w.born[1][0])
  // Its loss leaves the running order of the first lane and one lane.
  assert.ok(w.train(TRAIN) && w.train(TRAIN))
  w.s.SimEco_Owner[2] = -1
  assert.deepEqual([w.TrainLanes(0), w.UnitHasAddon(0), w.TrainOpen(0)], [1, false, false])
  w.run(320)
  assert.equal(w.born.length, 3)
  w.run(328)
  assert.equal(w.born.length, 4)
})

test('one place holds one add-on, two places hold both, and a recipe can ask for two', () => {
  const w = world({ extra: [[ACADEMY, 50, 50]] })
  assert.ok(w.attach(LABS))
  w.run(26 * 16)
  assert.equal(w.attach(REACTORS), false, 'the place is taken')
  assert.equal(w.train(HEROES), false)
  assert.ok(w.attach(RADARS))
  w.run(26 * 16)
  assert.ok(w.train(HEROES))
  w.s.SimEco_Owner[w.s.SimAdd_Unit[0]] = -1
  assert.ok(!w.CondMet(1, 0, BARRACKS, HEROES, 0) && w.CondMet(1, 0, BARRACKS, HEROES, 1))
  w.run(328)
  assert.ok(w.attach(REACTORS), 'the freed place takes another add-on')
  assert.equal(w.s.SimAdd_Total, 2)
})

test('the usual refusals hold: money, condition, maker at work, no room', () => {
  assert.equal(world({ stock: 40 }).attach(LABS), false)
  const w = world()
  assert.equal(w.attach(RADARS), false, 'no academy')
  assert.ok(w.train(TRAIN) && !w.attach(LABS))
  const tight = world({ at: [[10, 10], [13.5, 10]] })
  assert.ok(!tight.AttachRoom(1, BARRACKS, 7, 10) && tight.AttachRoom(1, BARRACKS, 30, 10))
  assert.ok(!tight.attach(LABS) && tight.attach(LABS, 1))
  assert.equal(world({ at: [[58, 10]] }).attach(LABS), false, 'no ground')
})

test('an add-on lost while it goes up frees its maker', () => {
  const w = world()
  assert.ok(w.attach(LABS))
  w.run(80)
  w.s.SimEco_Owner[2] = -1
  w.run(8)
  assert.ok(w.UnitIdle(0) && !w.UnitHasAddon(0) && w.attach(LABS))
})
