// Which way to more of the planned army (VISE_ADDONS_PLAN.md, steps 7 and 8): the prices compared. What acts on them is in test-capacity-lanes.mjs.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { galaxyFunction } from './galaxy-function.mjs'

const army = readFileSync(new URL('../Army.galaxy', import.meta.url), 'utf8').replaceAll('\r\n', '\n')
const names = ['AddonDemand', 'AddonResearches', 'AddonRule', 'TechCan', 'WaySource', 'WayLeft', 'WayBatches', 'WayOffer', 'WayRate', 'WayServed', 'CapacityWays'].map(name => 'libCCAI_gf_' + name)
// JavaScript divides without cutting, Galaxy cuts.
const code = names.map(name => galaxyFunction(army, name)).join('\n').replace(/^(\s+(?:let )?\w+ [-+]?= |\s+return )([^;]*\/[^;]*);$/gmu, '$1Math.trunc($2);')
const [STRUCTURE, LANES, ATTACH, SHAPE, GIVER] = [1, 2, 3, 4, 5], P = 1, AT = P * 30
const [BARRACKS, REACTOR, LAB, SUPER, FIELD, GRUNT, TANK] = [1, 2, 3, 4, 5, 6, 7]
const [HAVE, ATTACHED, UPGRADE, BUFF] = [1, 2, 3, 4]

// A barracks (150) trains grunts (100, 20 s); the tank (100/100, 40 s) asks for `need` at it. Reactor 50/50, lab 50/25.
function world({ need, makers = [{}], money = 0, gas = 0, grow = [0, 0], spend = [0, 0], horizon = 600, growth = 20, short = 90, spare = short, weights = [10, 10], want = [0, 0], used = 100, reach = 8, builder = true, times = [280, 290, 300], flicker } = {}) {
  const units = makers.map((unit, uid) => ({ type: BARRACKS, x: uid * 5, y: 0, ...unit })), addon = u => units[u].addon ?? 0
  const makes = { [BARRACKS]: [[1, GRUNT, 20], [1, TANK, 40], [5, REACTOR, 36], [5, LAB, 18]], [LAB]: [[3, 0, 60]], [REACTOR]: [], 9: builder ? [[2, FIELD, 40]] : [] }
  const list = (size, value = 0) => Array(size).fill(value)
  const s = {
    MaxI: Math.max, MinI: Math.min, libCCAI_COND_Have: HAVE, libCCAI_COND_Attached: ATTACHED, libCCAI_COND_Upgrade: UPGRADE, libCCAI_COND_Behavior: BUFF, libCCAI_MAKE_Build: 2, libCCAI_MAKE_Research: 3, libCCAI_MAKE_Attach: 5, libCCAI_ROLE_Factory: 6,
    libCCAI_ModelTime: { [P * 8 + 6]: 46 }, libCCAI_TechKnown: { [P * 64]: 9 }, libCCAI_UnitNoAttach: units.map(u => !!u.noRoom), libCCAI_OptCount: { [P]: 2 },
    libCCAI_port_SupplyMax: () => 200, libCCAI_port_SupplyUsed: () => used, libCCAI_port_UnitAt: (_p, k) => k, libCCAI_port_UnitReady: u => units[u].ready !== false,
    libCCAI_port_UnitType: () => BARRACKS, libCCAI_port_UnitX: u => units[u].x, libCCAI_port_UnitY: u => units[u].y, libCCAI_port_Distance: (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by),
    libCCAI_port_UnitHasAddon: u => addon(u) > 0, libCCAI_port_UnitAddon: (u, slot) => slot === 0 ? addon(u) : 0, libCCAI_port_TrainLanes: u => addon(u) === REACTOR ? 2 : 1,
    libCCAI_port_TypeBase: type => type === SUPER ? BARRACKS : type, libCCAI_port_TypeIsStructure: () => true, libCCAI_port_TypeMakes: type => makes[type].length,
    libCCAI_port_TypeCost: (type, kind) => ({ [BARRACKS]: [150, 0], [REACTOR]: [50, 50], [LAB]: [50, 25], [FIELD]: [100, 0] })[type][kind], libCCAI_port_MorphCost: (_a, _b, kind) => kind ? 0 : 100, libCCAI_port_StructureMorphTime: () => 50,
    libCCAI_port_MakeKind: (type, e) => makes[type][e][0], libCCAI_port_MakeProduct: (type, e) => makes[type][e][1], libCCAI_port_MakeTime: (type, e) => makes[type][e][2], libCCAI_port_AddonLanes: (_type, a) => a === REACTOR ? 1 : 0,
    libCCAI_port_MakeConds: (_type, e) => e === 1 && need ? 1 : 0, libCCAI_port_MakeCondKind: () => need[0], libCCAI_port_MakeCondWhat: () => need[1], libCCAI_port_MakeCondForm: () => need[1], libCCAI_port_MakeCondReach: () => reach,
    libCCAI_port_CondMet: (_p, u) => u < 0 ? !!need[2] : need[0] === ATTACHED ? addon(u) === need[1] : !!units[u].met,
    libCCAI_gf_TechEntryOf: (type, what, kind) => makes[type].findIndex(m => m[0] === kind && m[1] === what), libCCAI_gf_TechMakerOf: () => builder ? 0 : -1,
    libCCAI_port_TrainBatch: () => 0, libCCAI_port_TrainBatchCost: (_b, cost) => cost, libCCAI_port_TrainBatchSupply: (_b, food) => food,
  }
  for (const [, type, size, name] of army.matchAll(/^(int|bool|fixed)\[(\d+)\] (libCCAI_(?:Way|Cap|Opt|TechWant)\w+);/gmu)) s[name] ??= list(Number(size), type === 'bool' ? false : 0)
  for (const [, name] of army.matchAll(/^(?:int|fixed) (libCCAI_Way\w+);/gmu)) s[name] ??= 0
  for (const [, name, value] of army.matchAll(/^const int (libCCAI_(?:CAP|WAY)_\w+) = (\d+);/gmu)) s[name] = Number(value)
  for (const [i, [type, a, b, food]] of [[GRUNT, 100, 0, 2], [TANK, 100, 100, 3]].entries()) Object.entries({ On: true, Type: type, Maker: BARRACKS, Struct: BARRACKS, Entry: i, CostA: a, CostB: b, Supply: food, Weight: weights[i] }).forEach(([key, value]) => { s['libCCAI_Opt' + key][AT + i] = value })
  Object.entries({ Horizon: horizon, Growth: growth, Short: short, GrowthA: grow[0], GrowthB: grow[1], SpendA: spend[0], SpendB: spend[1] }).forEach(([key, value]) => { s['libCCAI_Cap' + key][P] = value })
  s.libCCAI_WaySpare[P] = spare
  s.libCCAI_TechWantA = [0, want[0]]; s.libCCAI_TechWantB = [0, want[1]]
  const state = () => JSON.stringify(Object.entries(s).filter(([name]) => !/^libCCAI_(?:Way|gf_)/u.test(name))), before = state()
  const judge = runInNewContext(code + '\nlibCCAI_gf_CapacityWays', s)
  for (const now of times) { if (now === flicker) s.libCCAI_CapHorizon[P] = 0; judge(P, units.length, 2, now, money, gas); s.libCCAI_CapHorizon[P] = horizon }
  assert.equal(state(), before, 'an observation changes nothing')
  const way = k => s.libCCAI_WayType[P * 6 + k] ? { type: s.libCCAI_WayType[P * 6 + k], unit: s.libCCAI_WayUnit[P * 6 + k], yield: s.libCCAI_WayYield[P * 6 + k], cost: s.libCCAI_WayCost[P * 6 + k] } : null
  return { best: s.libCCAI_WayBest[P], rule: s.libCCAI_WayRule[P], ways: [null, ...[STRUCTURE, LANES, ATTACH, SHAPE, GIVER].map(way)] }
}

test('with money left over a reactor beats a barracks, and a barracks is left when there is no place for one', () => {
  const rich = { money: 1000, gas: 60, grow: [5000, 0] }, w = world({ ...rich, need: [ATTACHED, LAB], weights: [10, 1] })
  assert.equal(w.best, LANES)
  assert.deepEqual([w.ways[LANES].type, w.ways[LANES].unit, w.ways[LANES].cost, w.ways[STRUCTURE].cost], [REACTOR, GRUNT, 100, 150])
  assert.ok(w.ways[LANES].yield > w.ways[STRUCTURE].yield)
  for (const makers of [[{ addon: LAB }], [{ noRoom: true }]]) assert.deepEqual([world({ ...rich, makers }).best, world({ ...rich, makers }).ways[LANES]], [STRUCTURE, null])
  assert.equal(world({ ...rich, gas: 0 }).ways[LANES].yield, 0, 'no gas for the reactor itself')
})

test('no lanes are asked for without a standing shortage or money, nor close to the supply cap', () => {
  const rich = { money: 1000, gas: 60, grow: [5000, 0] }
  assert.equal(world({ ...rich, short: 10 }).best, 0)
  assert.equal(world({ ...rich, short: 0, spare: 20 }).best, LANES, 'money left over is enough for lanes at a maker that stands')
  assert.equal(world({ ...rich, short: 90, spare: 0 }).best, STRUCTURE)
  assert.equal(world({}).best, 0)
  assert.equal(world({ ...rich, horizon: 40 }).best, 0)
  const near = world({ ...rich, horizon: 65 })
  assert.deepEqual([near.best, near.ways[STRUCTURE].yield, near.ways[LANES].yield], [0, 0, 0], 'one batch does not pay')
  assert.equal(world({ ...rich, used: 200, horizon: 0 }).best, 0)
})

test('an offer has to stand for twenty seconds, and starts again after a gap', () => {
  const rich = { money: 1000, gas: 60, grow: [5000, 0] }, best = more => world({ ...rich, ...more }).best
  assert.deepEqual([best({ times: [280, 290] }), best({}), best({ flicker: 290 }), best({ times: [280, 290, 300, 310, 320], flicker: 300 })], [0, LANES, 0, 0])
  assert.equal(best({ times: [280, 290, 300, 310, 320, 330], flicker: 300 }), LANES)
})

test('the price of a way comes out of the bank, not out of a shrinking forecast', () => {
  const w = gas => world({ money: 1000, gas, grow: [5000, -2000] }).ways[LANES].yield
  assert.ok(w(60) > 100)
  assert.equal(w(40), 0)
})

test('what research holds back is not there for more lanes', () => {
  const rich = { money: 400, gas: 60 }
  assert.equal(world(rich).best, LANES)
  assert.equal(world({ ...rich, want: [400, 0] }).best, 0)
})

test('a recipe the plan wants is opened by what it waits for, though nothing is left over', () => {
  const flow = { spend: [8000, 4000], short: 0 }
  const lab = world({ ...flow, need: [ATTACHED, LAB], makers: [{}, {}] })
  assert.deepEqual([lab.best, lab.ways[ATTACH].type, lab.ways[ATTACH].unit, lab.ways[ATTACH].cost], [ATTACH, LAB, TANK, 75])
  const shape = world({ ...flow, need: [HAVE, SUPER] })
  assert.deepEqual([shape.best, shape.ways[SHAPE].type, shape.ways[SHAPE].cost], [SHAPE, SUPER, 100])
  const giver = world({ ...flow, need: [BUFF, FIELD] })
  assert.deepEqual([giver.best, giver.ways[GIVER].type, giver.ways[GIVER].cost], [GIVER, FIELD, 100])
  assert.equal(world({ ...flow, need: [BUFF, FIELD], builder: false }).best, 0, 'nobody builds it')
  assert.equal(world({ ...flow, need: [HAVE, FIELD] }).best, 0, 'a structure of the player is technology, not capacity')
})

test('it is not opened without gas for the unit, nor when enough makers have it already', () => {
  const need = [ATTACHED, LAB]
  assert.equal(world({ need, spend: [8000, 0], short: 0 }).best, 0)
  const enough = world({ need, spend: [8000, 4000], short: 0, makers: [{ addon: LAB }, { addon: LAB }, {}], growth: 5 })
  assert.deepEqual([enough.best, enough.ways[ATTACH].yield], [0, 0])
})

test('one giver counts for every maker it reaches', () => {
  const at = xs => world({ need: [BUFF, FIELD], spend: [8000, 8000], short: 0, horizon: 300, growth: 33, weights: [1, 30], makers: xs.map(x => ({ x })) }).ways[GIVER].yield
  assert.ok(at([0, 6]) > at([0, 20]))
  assert.equal(at([0, 20]), at([0]))
})

test('the rule of the tactics script is reported beside it', () => {
  const need = [ATTACHED, LAB]
  assert.equal(world({ need }).rule, LAB, 'no lab yet and a unit that needs one')
  assert.equal(world({ need, makers: [{ addon: LAB }, {}] }).rule, REACTOR, 'the lab is there: the most weight a copy')
  assert.equal(world({ need, makers: [{ addon: LAB }] }).rule, 0)
})
