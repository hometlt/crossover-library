// One more maker changed into the shape a planned recipe asks for (VISE_ADDONS_PLAN.md, step 8).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { galaxyFunction } from './galaxy-function.mjs'

const army = readFileSync(new URL('../Army.galaxy', import.meta.url), 'utf8').replaceAll('\r\n', '\n')
const [BARRACKS, SUPER, BRUTE] = [1, 2, 7], P = 1, AT = P * 30, SHAPE = P * 6 + 4
// Barracks (`units`: their exact shape) change into a better shape for 50/75; the unit it opens costs 100/50.
function play({ units = [SUPER, BARRACKS], worth = [200, 100], left = () => [1000, 1000], gate = 0, seconds = 40, pending = false }) {
  const list = (size, value = 0) => Array(size).fill(value), orders = []
  const s = {
    MaxI: Math.max, MinI: Math.min, libCCAI_CAP_ShortFull: 90, libCCAI_WAY_Shape: 4, libCCAI_WAY_Structure: 1, libCCAI_WAY_Stand: 20,
    libCCAI_WayShapeAt: list(16, 100), libCCAI_WayShapeSpare: list(16), libCCAI_WayType: list(96), libCCAI_WayUnit: list(96), libCCAI_WayYield: list(96),
    libCCAI_OptOn: list(480, false), libCCAI_OptType: list(480), libCCAI_OptMaker: list(480), libCCAI_OptCostA: list(480, 100), libCCAI_OptCostB: list(480, 50),
    libCCAI_ArmyKeep: list(16), libCCAI_TechMorphPendingForm: list(16), libCCAI_TechMorphAt: list(16),
    libCCAI_port_UnitAt: (_p, i) => i, libCCAI_port_UnitType: () => BARRACKS, libCCAI_port_UnitExactType: u => units[u], libCCAI_port_UnitReady: () => true,
    libCCAI_port_MorphPending: () => pending || orders.length > 0, libCCAI_port_StructureMorphNext: (from, goal) => from === BARRACKS ? goal : 0, libCCAI_port_StructureMorphGate: () => gate,
    libCCAI_port_MorphCost: (_f, _t, gas) => gas ? 75 : 50,
    libCCAI_gf_TechStructureMorphGoalAt: (_p, form) => { orders.push(now); s.libCCAI_TechMorphPendingForm[P] = form; s.libCCAI_TechMorphAt[P] = now + 5; return -1 },
  }
  Object.assign(s.libCCAI_WayType, { [SHAPE]: SUPER }); s.libCCAI_WayUnit[SHAPE] = BRUTE; s.libCCAI_WayYield[SHAPE] = worth[0]; s.libCCAI_WayYield[P * 6 + 1] = worth[1]
  s.libCCAI_OptOn[AT] = true; s.libCCAI_OptType[AT] = BRUTE; s.libCCAI_OptMaker[AT] = BARRACKS
  const step = runInNewContext(galaxyFunction(army, 'libCCAI_gf_CapacityShape') + '\nlibCCAI_gf_CapacityShape', s)
  let now = 100
  while (now < 100 + seconds) step(P, units.length, 1, ++now, ...left(now))
  return orders
}
test('money left over for twenty seconds changes one more maker, one at a time', () => {
  assert.deepEqual(play({}), [120])
})
test('no order for the only maker, for a shape under way, for one that is not unlocked or has no maker left to change', () => {
  assert.deepEqual(play({ units: [BARRACKS] }), [])
  assert.deepEqual(play({ pending: true }), [])
  assert.deepEqual(play({ gate: 5 }), [])
  assert.deepEqual(play({ units: [SUPER, SUPER] }), [])
})
test('no order when another maker is worth more, it does not pay, or its price and a batch are not left over', () => {
  assert.deepEqual(play({ worth: [200, 250] }), [])
  assert.deepEqual(play({ worth: [90, 0] }), [])
  assert.deepEqual(play({ left: () => [140, 1000] }), [])
  assert.deepEqual(play({ left: now => now % 2 ? [1000, 1000] : [0, 0] }), [])
})
