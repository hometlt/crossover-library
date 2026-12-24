// The add-on with lanes the core orders by itself (VISE_ADDONS_PLAN.md, step 8): when, at which maker, and when not.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { galaxyFunction } from './galaxy-function.mjs'

const army = readFileSync(new URL('../Army.galaxy', import.meta.url), 'utf8').replaceAll('\r\n', '\n')
const code = ['WayAwaits', 'CapacityLanes'].map(name => galaxyFunction(army, 'libCCAI_gf_' + name)).join('\n')
const [BARRACKS, REACTOR, LAB, GRUNT, TANK] = [1, 2, 3, 6, 7], P = 1, AT = P * 30, LANES = P * 6 + 2

// A reactor (50/50) offered at barracks that train grunts (100). `left`: what the dispatcher leaves at a second.
function play({ units, left = () => [1000, 1000], worth = [200, 100], tank = false, refuse = false, seconds = 60 }) {
  const list = (size, value = 0) => Array(size).fill(value), orders = [], rests = []
  const s = {
    MaxI: Math.max, MinI: Math.min, libCCAI_COND_Attached: 2, libCCAI_MAKE_Attach: 5, libCCAI_UnitRestUntil: list(9), libCCAI_UnitAttachAt: list(9), libCCAI_UnitNoAttach: list(9, false), libCCAI_TechAttached: list(16),
    libCCAI_port_UnitAt: (_p, i) => i, libCCAI_port_UnitType: () => BARRACKS, libCCAI_port_UnitExactType: () => BARRACKS, libCCAI_port_UnitReady: u => units[u].ready !== false,
    libCCAI_port_UnitHasAddon: u => !!units[u].addon, libCCAI_port_UnitAddon: (u, slot) => slot ? 0 : units[u].addon ?? 0, libCCAI_port_UnitRemaining: u => units[u].left ?? 0,
    libCCAI_port_UnitQueue: u => units[u].left > 0 ? 1 : 0, libCCAI_port_UnitIdle: u => !(units[u].left > 0), libCCAI_port_TrainOpen: u => !(units[u].left > 0),
    libCCAI_port_MakeConds: (_t, e) => e, libCCAI_port_MakeCondKind: () => 2, libCCAI_port_MakeCondWhat: () => LAB, libCCAI_port_MakeFind: () => 2, libCCAI_port_MakeCost: () => 50, libCCAI_port_MakeTime: () => 36,
    libCCAI_port_TrainBatch: () => 0, libCCAI_port_TrainBatchCost: (_b, cost) => cost, libCCAI_gf_TechCan: () => true,
    libCCAI_port_OrderAttachRecipe: (u, type) => { orders.push([now, u, type]); if (!refuse) units[u].addon = type; return !refuse },
  }
  for (const [, type, size, name] of army.matchAll(/^(int|bool|fixed)\[(\d+)\] (libCCAI_(?:Way|Opt)\w+);/gmu)) s[name] ??= list(Number(size), type === 'bool' ? false : 0)
  for (const [, name, value] of army.matchAll(/^const int (libCCAI_(?:CAP|WAY)_\w+) = (\d+);/gmu)) s[name] = Number(value)
  for (const [i, [type, a]] of [[GRUNT, 100], [TANK, 100]].entries()) Object.entries({ On: i === 0 || tank, Type: type, Maker: BARRACKS, Struct: BARRACKS, Entry: i, CostA: a, CostB: 0, Weight: 10 }).forEach(([key, value]) => { s['libCCAI_Opt' + key][AT + i] = value })
  Object.assign(s.libCCAI_WayType, { [LANES]: REACTOR }); s.libCCAI_WayUnit[LANES] = GRUNT; s.libCCAI_WayYield[LANES] = worth[0]; s.libCCAI_WayYield[LANES - 1] = worth[1]
  s.libCCAI_WaySpareAt[P] = 100
  const step = runInNewContext(code + '\nlibCCAI_gf_CapacityLanes', s)
  let now = 100
  for (; now < 100 + seconds;) {
    now += 1
    // The dispatcher fills every free lane that is not kept back.
    for (const [u, unit] of units.entries()) if (unit.left > 0) unit.left -= 1; else if (unit.ready !== false && now >= s.libCCAI_UnitRestUntil[u] && !unit.idle && !(unit.addon && orders.some(([at, v]) => v === u && now < at + 36))) unit.left = 20
    step(P, units.length, 2, now, ...left(now))
    rests.push(s.libCCAI_WayLane[P])
  }
  return { orders, rests, s }
}

test('money left over for twenty seconds buys a reactor at the maker that is free first, after its batch', () => {
  const { orders, rests } = play({ units: [{ left: 60 }, { left: 30 }], seconds: 50 })
  assert.deepEqual(orders[0].slice(1), [1, REACTOR])
  assert.ok(orders[0][0] >= 120 && orders[0][0] <= 131, 'at ' + orders[0][0])
  assert.ok(rests.includes(2) && rests.at(-1) !== 2, 'kept from training, then let go')
})
test('no order while a lane stands open, one more maker is worth more, or the money is short', () => {
  assert.deepEqual(play({ units: [{ left: 60 }, { idle: true }] }).orders, [])
  assert.deepEqual(play({ units: [{ left: 60 }], worth: [90, 0] }).orders, [])
  assert.deepEqual(play({ units: [{ left: 60 }], worth: [200, 250] }).orders, [])
  assert.deepEqual(play({ units: [{ left: 60 }], left: () => [140, 60] }).orders, [])
})
test('a maker under way takes its batch out of the money first', () => {
  const units = () => [{ left: 25 }, { ready: false }]
  assert.deepEqual(play({ units: units(), left: () => [240, 60] }).orders, [])
  assert.equal(play({ units: units(), left: () => [260, 60] }).orders.length, 1)
})
test('the last free maker is kept for the add-on a planned unit waits for', () => {
  assert.deepEqual(play({ units: [{ left: 25 }], tank: true }).orders, [])
  assert.equal(play({ units: [{ left: 25 }, { left: 40 }], tank: true, seconds: 40 }).orders.length, 1)
  assert.equal(play({ units: [{ left: 25 }, { left: 90, addon: LAB }], tank: true }).orders.length, 1)
})
test('money spent elsewhere lets the kept maker train again', () => {
  const { orders, s } = play({ units: [{ left: 45 }], left: now => now < 125 ? [1000, 1000] : [0, 0], seconds: 40 })
  assert.deepEqual([orders, s.libCCAI_WayLane[P], s.libCCAI_UnitRestUntil[0]], [[], 0, 0])
})
test('a maker the engine refuses is left alone', () => {
  const { orders, s } = play({ units: [{ left: 25 }], refuse: true })
  assert.equal(orders.length, 1)
  assert.equal(s.libCCAI_UnitNoAttach[0], true)
})
