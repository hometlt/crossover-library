// Parallel lanes of the bench: the real queue code of SimEconomy.galaxy with SimLanes.galaxy over it.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { galaxyFunction } from '../game/galaxy-function.mjs'
import { extraLanes, lanesPort } from './production-lanes.ts'

const read = name => readFileSync(new URL(name, import.meta.url), 'utf8').replaceAll('\r\n', '\n')
const economy = read('SimEconomy.galaxy'), access = read('SimTechnology.galaxy') + '\n' + read('ProductionAccess.galaxy')
const [BARRACKS, SOLDIER, SCOUT] = [1, 2, 3]
const facts = lanes => ({ types: [{ id: '', makes: [] }, { id: 'Barracks', structure: true, makes: [], ...(lanes && { lanes }) }, { id: 'Soldier', structure: false, makes: [] }, { id: 'Scout', structure: false, makes: [] }] })

function world(lanes, { food = 40, stock = 10000, limit = 64, batch } = {}) {
  const ported = lanesPort(economy, access, facts(lanes), () => read('SimLanes.galaxy')).source
  const born = []
  const zero = () => Array(64).fill(0)
  const s = {
    libCCAI_MAKE_Train: 1, SimEco_ACT_Idle: 0, SimEco_Loops: 16, SimEco_Loop: 0, SimEco_UnitTotal: 2, SimEco_UnitLimit: limit, SimLane_Room: 64, SimLane_Total: 0,
    SimEco_Owner: [1, 1], SimEco_Type: [BARRACKS, BARRACKS], SimEco_Ready: [true, true], SimEco_Act: zero(), SimEco_Parent: zero(), SimEco_Uses: zero(), SimEco_X: zero(), SimEco_Y: zero(), SimEco_Timer: zero(),
    SimEco_BatchSize: Array(64).fill(1), SimEco_Stock: [0, 0, stock, stock],
    libCCAI_port_TypeFood: () => -1, libCCAI_port_TypeCost: (type, kind) => kind ? 0 : type === SOLDIER ? 50 : 75, libCCAI_port_SupplyCap: () => food, libCCAI_port_MakeConsumes: () => false,
    libCCAI_port_MakeKind: () => 1, libCCAI_port_MakeProduct: (_maker, entry) => [SOLDIER, SCOUT][entry], libCCAI_port_MakeFind: (_maker, type) => type === SOLDIER ? 0 : 1,
    SimEco_RecipeUnlocked: () => true, Sim_TrainLoops: (_maker, entry) => entry ? 160 : 320,
    SimEco_Spawn: (_player, type) => { born.push([s.clock, type]); s.SimEco_UnitTotal += 1; return s.SimEco_UnitTotal - 1 }, clock: 0,
  }
  for (const [, name] of ported.matchAll(/^int\[\d+\] (Sim(?:Eco_(?:Queue\w*|BatchFood)|Lane_\w+));$/gmu)) s[name] ??= zero()
  const names = [...ported.matchAll(/^(?:bool|int|void) ((?:SimLane_\w+|SimEco_QueueRecipe|libCCAI_port_(?:UnitIdle|UnitQueue|UnitBusy|TrainLanes|IncompleteUnitCount|UnitMaking|TrainHas|UnitRemaining|SupplyUsed|TrainOpen|OrderTrainRecipe)))\(/gmu)].map(match => match[1])
  // One-line functions of the port, written as galaxyFunction expects them.
  const text = ported.replace(/^((?:bool|int|void) \w+\([^\n]*\) \{) (.*) \}$/gmu, '$1\n    $2\n}')
  const api = runInNewContext(names.map(name => galaxyFunction(text, name)).join('\n') + `\n({ ${names} })`, s)
  if (batch) { s.SimEco_BatchSize[0] = batch; s.SimEco_BatchFood[0] = -batch }
  const run = (loops, uid = 0) => { for (let at = 0; at < loops; at += 8) { s.clock += 8; if (s.SimEco_Owner[uid] >= 0) api.SimLane_Steps(uid, BARRACKS, 8) } }
  return { s, born, run, order: (type, uid = 0) => api.libCCAI_port_OrderTrainRecipe(uid, type, BARRACKS, type === SOLDIER ? 0 : 1),
    ...Object.fromEntries(['UnitIdle', 'UnitQueue', 'UnitBusy', 'TrainLanes', 'TrainOpen', 'TrainHas', 'UnitMaking', 'UnitRemaining', 'SupplyUsed', 'IncompleteUnitCount'].map(name => [name, api['libCCAI_port_' + name]])) }
}

test('a faction with one lane everywhere keeps its source to the byte', () => {
  for (const lanes of [undefined, 1]) {
    assert.deepEqual(extraLanes(facts(lanes)), [])
    const same = lanesPort(economy, access, facts(lanes), () => read('SimLanes.galaxy'))
    assert.ok(same.source === economy && same.access === access)
  }
  assert.deepEqual(extraLanes(facts(3)), [[BARRACKS, 2]])
  assert.deepEqual(extraLanes(facts(9)), [[BARRACKS, 3]])
})

test('two lanes finish two orders in the time of one', () => {
  for (const [lanes, done] of [[2, 2], [3, 3], [4, 4]]) {
    const w = world(lanes)
    assert.equal(w.TrainLanes(0), lanes)
    for (let i = 0; i < lanes; i++) { assert.ok(w.TrainOpen(0), 'a lane is free'); assert.ok(w.order(SOLDIER)) }
    assert.equal(w.TrainOpen(0), false)
    assert.deepEqual([w.UnitQueue(0), w.SupplyUsed(1), w.IncompleteUnitCount(1, SOLDIER), w.s.SimEco_Stock[2]], [lanes, lanes, lanes, 10000 - 50 * lanes])
    w.run(320)
    assert.deepEqual(w.born, Array(done).fill([320, SOLDIER]))
    assert.ok(w.UnitIdle(0) && w.UnitQueue(0) === 0 && w.SupplyUsed(1) === 0)
  }
})

test('each lane has its own product and clock', () => {
  const w = world(2)
  assert.ok(w.order(SOLDIER))
  w.run(80)
  assert.ok(w.order(SCOUT))
  assert.ok(w.TrainHas(0, SOLDIER) && w.TrainHas(0, SCOUT) && w.UnitBusy(0))
  assert.equal(w.s.SimEco_Stock[2], 10000 - 125)
  w.run(160)
  assert.deepEqual(w.born, [[240, SCOUT]])
  assert.ok(w.TrainOpen(0) && !w.UnitIdle(0))
  w.run(80)
  assert.deepEqual(w.born, [[240, SCOUT], [320, SOLDIER]])
})

test('the first lane may be the empty one', () => {
  const w = world(2)
  w.order(SCOUT); w.order(SOLDIER)
  w.run(160)
  assert.deepEqual([w.UnitMaking(0), Math.floor(w.UnitRemaining(0)), w.UnitQueue(0)], [SOLDIER, 10, 1])
  assert.ok(w.TrainOpen(0) && w.order(SCOUT))
  assert.equal(w.UnitQueue(0), 2)
})

test('an order beyond the lanes waits and takes the first free one', () => {
  const w = world(2)
  w.order(SOLDIER); w.order(SCOUT)
  assert.ok(w.order(SOLDIER))
  assert.equal(w.order(SCOUT), false, 'the first lane queues one recipe')
  assert.deepEqual([w.UnitQueue(0), w.SupplyUsed(1)], [3, 3])
  w.run(480)
  assert.deepEqual(w.born, [[160, SCOUT], [320, SOLDIER], [480, SOLDIER]])
})

test('money and supply refuse a second lane as they refuse the first', () => {
  const poor = world(2, { stock: 60 }), full = world(2, { food: 1 })
  for (const w of [poor, full]) {
    assert.ok(w.order(SOLDIER))
    assert.equal(w.order(SOLDIER), false)
    assert.deepEqual([w.UnitQueue(0), w.SupplyUsed(1), w.s.SimLane_At[0]], [1, 1, 0])
  }
  assert.equal(poor.s.SimEco_Stock[2], 10)
})

test('a lost structure takes its orders along and its records are used again', () => {
  const w = world(2)
  w.order(SOLDIER); w.order(SOLDIER)
  w.s.SimEco_Owner[0] = -1
  assert.deepEqual([w.SupplyUsed(1), w.IncompleteUnitCount(1, SOLDIER)], [0, 0])
  w.order(SOLDIER, 1); w.order(SCOUT, 1)
  assert.deepEqual([w.s.SimLane_Total, w.UnitQueue(1)], [1, 2])
})

test('an order whose lane is gone waits for the first lane', () => {
  const w = world(2)
  w.order(SCOUT); w.order(SOLDIER)
  w.run(80)
  w.s.SimEco_Type[0] = SOLDIER
  assert.equal(w.TrainLanes(0), 1)
  w.run(80)
  assert.deepEqual(w.born, [[160, SCOUT]])
  assert.equal(w.UnitQueue(0), 1)
  w.run(240)
  assert.deepEqual(w.born, [[160, SCOUT], [400, SOLDIER]])
})

test('a full unit table holds the finished order instead of losing it', () => {
  const w = world(2, { limit: 3 })
  w.order(SOLDIER); w.order(SOLDIER)
  w.run(400)
  assert.equal(w.born.length, 1)
  assert.equal(w.UnitQueue(0), 1)
  w.s.SimEco_UnitLimit = 10
  w.run(8)
  assert.equal(w.born.length, 2)
})

test('the bench advances every structure through its lanes and orders once a step', () => {
  const source = lanesPort(economy.replace('SimEco_QueueEntry[uid] = entry;', 'SimEco_QueueEntry[uid] = entry;\n    SimProd_Order[uid] = (SimEco_Loop + 1) * 256 + entry;'), access, facts(2), () => read('SimLanes.galaxy')).source
  const tick = source.slice(source.indexOf('void SimEco_Tick('), source.indexOf('// ---- orders ----'))
  assert.ok(tick.includes('if (!SimLane_Steps(u, type, loops)) { continue; }') && !tick.includes('SimEco_QueueTimer['))
  assert.ok(source.includes('return SimProd_Order[uid] / 256 != SimEco_Loop + 1 && used > 0 &&'))
})
