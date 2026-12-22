// The capacity model of VISE_CAPACITY_PLAN.md: when the lanes, and nothing else, hold the army back.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { galaxyFunction } from './galaxy-function.mjs'

const army = readFileSync(new URL('../Army.galaxy', import.meta.url), 'utf8')
const code = ['libCCAI_gf_ArmyBudgetBlock', 'libCCAI_gf_CapacityWatch'].map(name => galaxyFunction(army, name)).join('\n')
const P = 1, FACTORY = 7, UNIT = 9, AT = P * 30

// One planned unit (100 minerals, 50 gas, 2 supply, 20 s) of one 200-mineral factory built in 40 s.
function game(over = {}) {
  const s = {
    MaxI: Math.max, MinI: Math.min, stock: [0, 0], used: 100, open: false, gasCost: 50,
    libCCAI_ROLE_Factory: 6, libCCAI_ModelTime: { [P * 8 + 6]: 40 }, libCCAI_EcoSupplyGrowth: { [P]: 0 },
    libCCAI_OptOn: { [AT]: true }, libCCAI_OptReady: { [AT]: true }, libCCAI_OptWeight: { [AT]: 10 },
    libCCAI_OptReadyUnit: [0], libCCAI_OptReadyMaker: { [AT]: FACTORY }, libCCAI_OptReadyEntry: { [AT]: 0 },
    libCCAI_OptType: { [AT]: UNIT }, libCCAI_OptStruct: { [AT]: FACTORY }, libCCAI_OptSupply: { [AT]: 2 },
    libCCAI_OptCostA: { [AT]: 100 }, libCCAI_OptCostB: { [AT]: over.gasCost ?? 50 },
    libCCAI_port_Stock: (_p, kind) => s.stock[kind], libCCAI_port_SupplyUsed: () => s.used, libCCAI_port_SupplyMax: () => 200,
    libCCAI_port_TrainBatch: () => 0, libCCAI_port_TrainBatchCost: (_b, cost) => cost, libCCAI_port_TrainBatchSupply: (_b, food) => food,
    libCCAI_port_UnitAt: (_p, k) => k, libCCAI_port_UnitReady: uid => uid !== 1, libCCAI_port_TrainOpen: () => s.open, libCCAI_port_UnitType: uid => uid === 1 ? s.building : FACTORY,
    libCCAI_port_TypeIsStructure: () => true, libCCAI_port_TypeCost: (_t, kind) => [200, 0][kind], libCCAI_port_MakeTime: () => 20,
    ...over,
  }
  for (const [, type, size, name] of army.matchAll(/^(int|bool)\[(\d+)\] (libCCAI_Cap\w+);/gmu)) s[name] = Array(Number(size)).fill(type === 'int' ? 0 : false)
  for (const [, name, value] of army.matchAll(/^const int (libCCAI_CAP_\w+) = (\d+);/gmu)) s[name] = Number(value)
  const watch = runInNewContext(code + '\nlibCCAI_gf_CapacityWatch', s)
  s.run = (from, to, state) => {
    let picks = 0
    for (let now = from; now < to; now += 1) {
      const { money, gas, room = 50, paid = 0 } = state(now)
      s.stock = [money, gas]
      watch(P, s.building ? 2 : 1, 1, now, money, gas, room, paid, 0)
      picks += s.libCCAI_CapPick[P]
    }
    return picks
  }
  return s
}

test('a paid batch with every lane busy for a minute asks for one more structure', () => {
  const s = game()
  s.run(99, 100, () => ({ money: 0, gas: 0 }))
  assert.equal(s.run(100, 159, () => ({ money: 500, gas: 300 })), 0, 'not before the shortage stands')
  assert.ok(s.run(159, 180, () => ({ money: 500, gas: 300 })) > 0)
  assert.equal(s.libCCAI_CapCandidate[P], FACTORY)
  assert.equal(s.libCCAI_CapRuns[P], 3, 'the bank pays three batches besides the structure')
})

test('a bank that swings around any fixed level still shows the shortage', () => {
  const s = game()
  assert.ok(s.run(100, 400, now => ({ money: now % 4 === 0 ? 90 : 420, gas: 300 })) > 0)
})

test('an empty gas bank is not a shortage of lanes', () => {
  const s = game()
  assert.equal(s.run(100, 400, () => ({ money: 2000, gas: 20 })), 0)
  assert.equal(s.libCCAI_CapShort[P], 0)
  const poor = game()
  assert.equal(poor.run(100, 400, () => ({ money: 2000, gas: 60 })), 0, 'gas for one batch does not pay for a structure')
  assert.equal(Math.trunc(poor.libCCAI_CapRuns[P]), 1)
})

test('a free lane, a full supply or the final cap close to hand ask for nothing', () => {
  assert.equal(game({ open: true }).run(100, 400, () => ({ money: 2000, gas: 900 })), 0)
  const free = game(); free.open = true
  assert.equal(free.run(100, 400, () => ({ money: 2000, gas: 900 })), 0)
  assert.equal(game().run(100, 400, () => ({ money: 2000, gas: 900, room: 0 })), 0)
  const near = game({ libCCAI_EcoSupplyGrowth: { [P]: 20 } }); near.used = 192 // 40 s to the cap: the structure would only just stand
  assert.equal(near.run(200, 400, () => ({ money: 2000, gas: 900 })), 0)
})

test('one burst of money is not a standing shortage', () => {
  const s = game()
  assert.equal(s.run(100, 400, now => now >= 200 && now < 240 ? { money: 900, gas: 300 } : { money: 60, gas: 300 }), 0)
  assert.equal(s.libCCAI_CapShort[P], 0)
})

test('money spent elsewhere leaves nothing for a structure', () => {
  const s = game()
  assert.equal(s.run(100, 400, () => ({ money: 210, gas: 300 })), 0, 'a steady small bank pays the structure and no batch')
})

test('the army spending and the unspent flow are read over the last minute', () => {
  const s = game()
  s.run(100, 200, now => ({ money: 5 * now, gas: 300, paid: 10 }))
  assert.equal(s.libCCAI_CapSpendA[P], 10000)
  assert.equal(s.libCCAI_CapGrowthA[P], 5000)
})

test('capacity on its way stops the count, and a new minute starts once it works', () => {
  const s = game(), rich = () => ({ money: 2000, gas: 900 })
  s.run(99, 100, () => ({ money: 0, gas: 0 }))
  assert.ok(s.run(100, 200, rich) > 0)
  s.building = 8
  assert.ok(s.run(200, 201, rich) > 0, 'a new base or another structure is no lane')
  s.building = FACTORY
  assert.equal(s.run(201, 260, rich), 0)
  assert.equal(s.libCCAI_CapShort[P], 0)
  s.building = false
  assert.equal(s.run(260, 319, rich), 0)
  assert.ok(s.run(319, 330, rich) > 0)
})
