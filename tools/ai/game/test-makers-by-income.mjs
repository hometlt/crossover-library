// One more maker by income and the lab that is not lost to it (VISE_ADDONS_PLAN.md, step 8.3).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { galaxyFunction } from './galaxy-function.mjs'

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8').replaceAll('\r\n', '\n')
const army = read('Army.galaxy'), upgrades = read('tactics/Upgrades.galaxy')
const list = (size, value = 0) => Array(size).fill(value)
const [BARRACKS, FACTORY] = [1, 2], P = 1, FACTORY_ROLE = 6

// Marines (50 in 20 s) and marauders (100/25 in 20 s) out of barracks; `units` are lanes by structure.
function measure({ units, income = 0, bank = 0, gas = 0, gasIncome = 9000, pending = [], workers = 60, weights = [10, 10] }) {
  const s = {
    MaxI: Math.max, MinI: Math.min, libCCAI_ROLE_Worker: 1, libCCAI_ROLE_Supply: 2, libCCAI_ROLE_Factory: FACTORY_ROLE,
    libCCAI_port_MakeTime: () => 20, libCCAI_port_UnitAt: (_p, i) => i, libCCAI_port_UnitType: u => units[u][0], libCCAI_port_TrainLanes: u => units[u][1],
    libCCAI_gf_EcoWorkerTarget: () => 60, libCCAI_EcoIncome: list(16, income), libCCAI_EcoWorkers: list(16, workers), libCCAI_EcoQueued: list(16), libCCAI_EcoMakers: list(16, 1),
    libCCAI_ModelCostA: list(128, 50), libCCAI_ModelTime: list(128, 10), libCCAI_ModelProvides: list(128), libCCAI_PendingRole: list(128), libCCAI_PendingType: list(128),
    libCCAI_CapHorizon: list(16, 100), libCCAI_CapSpendB: list(16, gasIncome), libCCAI_CapGrowthB: list(16),
    libCCAI_OptOn: list(480, false), libCCAI_OptWeight: list(480), libCCAI_OptMaker: list(480), libCCAI_OptEntry: list(480), libCCAI_OptCostA: list(480), libCCAI_OptCostB: list(480), libCCAI_OptSupply: list(480),
  }
  for (const [i, [a, b]] of [[50, 0], [100, 25]].entries()) Object.entries({ On: true, Maker: BARRACKS, CostA: a, CostB: b, Weight: weights[i] }).forEach(([k, v]) => { s['libCCAI_Opt' + k][P * 30 + i] = v })
  pending.forEach((type, i) => { s.libCCAI_PendingRole[P * 8 + i] = FACTORY_ROLE; s.libCCAI_PendingType[P * 8 + i] = type })
  runInNewContext(['FlowLane', 'FlowMeasure'].map(n => galaxyFunction(army, 'libCCAI_gf_' + n)).join('\n') + '\nlibCCAI_gf_FlowMeasure', s)(P, units.length, 2, bank, gas)
  return { in: s.libCCAI_FlowIn, out: s.libCCAI_FlowOut, short: s.libCCAI_FlowGasShort }
}

test('what the lanes spend counts every lane, those going up and those ordered', () => {
  assert.equal(measure({ units: [[BARRACKS, 1]] }).out, 3750)
  assert.equal(measure({ units: [[BARRACKS, 2]] }).out, 7500)
  assert.equal(measure({ units: [[BARRACKS, 1]], pending: [BARRACKS, FACTORY] }).out, 7500)
})
test('gas that does not feed the lanes leaves them to the units that cost none', () => {
  const { out, short } = measure({ units: [[BARRACKS, 2]], gasIncome: 0 })
  assert.deepEqual([out, short], [5000, true])
})
test('the army has the income less the workers still wanted, and the bank by the supply cap', () => {
  assert.equal(measure({ units: [], income: 900 }).in, 9000)
  assert.equal(measure({ units: [], income: 900, workers: 30 }).in, 4000)
  assert.equal(measure({ units: [], income: 900, bank: 100 }).in, 10000)
})

// Up to three makers of the kind ordered by income may wait for their foundations together; nothing else shares the slot.
function structure({ pending, more, product = BARRACKS, slot = BARRACKS }) {
  const s = {
    libCCAI_FlowMore: more, libCCAI_ModelType: list(128, slot), libCCAI_gf_EcoPendingCount: () => pending, libCCAI_port_MakeProduct: () => product,
    libCCAI_port_TypeIsStructure: () => false, libCCAI_gf_StructTrains: () => false, libCCAI_gf_ModelPoint() {}, libCCAI_port_CoreStands: () => true, libCCAI_gf_EcoAfford: () => true,
    libCCAI_gf_EcoPlaceNearBases: () => true, libCCAI_EcoYardFull: list(16), libCCAI_EcoPlaceX: 0, libCCAI_EcoPlaceY: 0, ordered: 0, libCCAI_gf_EcoBuildRecipe: () => { s.ordered += 1; return true },
  }
  runInNewContext(galaxyFunction(army, 'libCCAI_gf_ArmyStructureAt') + '\nlibCCAI_gf_ArmyStructureAt', s)(P, FACTORY_ROLE, 9, 0, 0, -1, 0, false)
  return s.ordered
}
test('makers by income go up side by side, three at most, and only of the kind being ordered', () => {
  assert.equal(structure({ pending: 0, more: 0 }), 1)
  assert.equal(structure({ pending: 1, more: 0 }), 0)
  assert.equal(structure({ pending: 2, more: BARRACKS }), 1)
  assert.equal(structure({ pending: 3, more: BARRACKS }), 0)
  assert.equal(structure({ pending: 1, more: BARRACKS, slot: FACTORY }), 0)
  assert.equal(structure({ pending: 1, more: BARRACKS, product: FACTORY }), 0)
})

// The tries of a first lab: seconds at which it may be tried again, by the reason the order was refused for.
const [BUSY, NO_PLACE] = [1, 5]
function lab(why, seconds) {
  const at = P * 8 + 7, waits = {}, tries = []
  const s = {
    libCCAI_WHY_NoMaker: BUSY, libCCAI_WHY_OrderRefused: 3, libCCAI_WHY_NoSlot: 4, libCCAI_WHY_NoMoney: 8, libCCAI_ROLE_Tech: 7, libCCAI_ROLE_Deployed: 5, libCCAI_MAKE_Build: 1,
    libCCAI_ug_BuildAt: list(16), libCCAI_ug_PassingAt: list(16), libCCAI_ug_Built: list(16), libCCAI_EcoWhy: list(128), libCCAI_EcoHalls: list(16, 2), libCCAI_ModelType: list(128), libCCAI_ArmyKeep: list(16),
    libCCAI_gf_TechStudyWait: () => false, libCCAI_gf_TechPreferReadyMaker: () => -1, libCCAI_ug_BuildWaitKey: () => 'lab', DataTableSetInt: (_g, key, value) => { waits[key] = value },
    libCCAI_gf_TechDo: () => { s.libCCAI_EcoWhy[at] = why; return false },
  }
  const run = runInNewContext(['Passing', 'TryBuild'].map(n => galaxyFunction(upgrades, 'libCCAI_ug_' + n)).join('\n') + '\nlibCCAI_ug_TryBuild', s)
  for (let now = 300; now <= 300 + seconds; now += 3) if (now >= s.libCCAI_ug_BuildAt[P] && now >= (waits.lab ?? 0)) { run(P, 9, 1, false, now); tries.push(now) }
  return tries
}
test('a lab refused by a busy builder is tried at every review, for a minute; no room for it waits as before', () => {
  assert.deepEqual(lab(BUSY, 9), [300, 303, 306, 309])
  assert.deepEqual(lab(NO_PLACE, 63), [300, 360])
  const tries = lab(BUSY, 117)
  assert.equal(tries.at(-1), 360, 'then the branch gives way')
})
