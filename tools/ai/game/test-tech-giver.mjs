// The giver of a behaviour is got beside the maker that needs it, in the shape that gives it (VISE_ADDONS_PLAN.md, step 8).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { galaxyFunction } from './galaxy-function.mjs'

const army = readFileSync(new URL('../Army.galaxy', import.meta.url), 'utf8').replaceAll('\r\n', '\n')
// Barracks and a factory; a red laboratory (built) that changes into a blue one. Reach 8.
const [BARRACKS, FACTORY, RED, BLUE] = [1, 2, 3, 4], P = 1
// units: [type, x, ready]. Barracks need red, the factory blue; both recipes are in the plan.
function giver({ units, uid, goal = BLUE, type = FACTORY, money = 500, pending = false }) {
  const list = (size, value = 0) => Array(size).fill(value), morphs = []
  const s = {
    libCCAI_MAKE_Build: 1, libCCAI_COND_Behavior: 4, libCCAI_OptCount: list(16, 2), libCCAI_OptOn: list(480, true), libCCAI_OptMaker: list(480), libCCAI_OptEntry: list(480),
    libCCAI_TechWantA: list(16), libCCAI_TechWantB: list(16), libCCAI_TechMorphAt: list(16), libCCAI_EcoNearType: 0,
    libCCAI_gf_TechMakerOf: (_p, t) => t === BLUE ? -1 : 7, libCCAI_port_TypeBase: t => t === BLUE ? RED : t, libCCAI_port_UnitAt: (_p, i) => i,
    libCCAI_port_UnitType: u => units[u][0] === BLUE ? RED : units[u][0], libCCAI_port_UnitExactType: u => units[u][0], libCCAI_port_UnitReady: u => units[u][2] !== false,
    libCCAI_port_UnitX: u => units[u][1], libCCAI_port_UnitY: () => 0, libCCAI_port_Distance: (x, _y, x2) => Math.abs(x - x2),
    libCCAI_port_MakeConds: () => 1, libCCAI_port_MakeCondKind: () => 4, libCCAI_port_MakeCondWhat: (_p, t) => t === BARRACKS ? RED : BLUE, libCCAI_port_MakeCondReach: () => 8,
    libCCAI_port_StructureMorphNext: (from, to) => from !== to ? to : 0, libCCAI_port_StructureMorphGate: () => 0, libCCAI_port_MorphCost: () => 10, libCCAI_port_MorphPending: () => pending,
    libCCAI_gf_TechGasUnavailable: () => false, libCCAI_gf_ArmyMoney: () => money, libCCAI_gf_EcoSpendableGas: () => 500, libCCAI_port_UnitBusy: () => false, libCCAI_port_Time: () => 300,
    libCCAI_gf_TechIssueStructureMorph: (_p, u, form) => { morphs.push([u, form]); return true },
  }
  s.libCCAI_OptMaker[P * 30] = BARRACKS; s.libCCAI_OptMaker[P * 30 + 1] = FACTORY
  const answer = runInNewContext(['TechGiverServes', 'TechGiver'].map(n => galaxyFunction(army, 'libCCAI_gf_' + n)).join('\n') + '\nlibCCAI_gf_TechGiver', s)(P, uid ?? -1, type, goal, 8, 0, units.length)
  return { answer, morphs, near: s.libCCAI_EcoNearType && [s.libCCAI_EcoNearType, s.libCCAI_EcoNearX, s.libCCAI_EcoNearReach], want: s.libCCAI_TechWantA[P] }
}

test('without a giver in reach one is built beside the maker, in the shape that can be built', () => {
  const { answer, near, morphs } = giver({ units: [[FACTORY, 50], [RED, 0]] })
  assert.deepEqual([answer, near, morphs], [RED, [RED, 50, 8], []])
})
test('a giver in reach that nobody needs as it is changes its shape', () => {
  assert.deepEqual(giver({ units: [[FACTORY, 50], [RED, 45]] }).morphs, [[1, BLUE]])
  assert.equal(giver({ units: [[FACTORY, 50], [RED, 45]], money: 5 }).want, 10)
})
test('a giver that serves a planned recipe keeps its shape and another is built', () => {
  const { answer, morphs } = giver({ units: [[FACTORY, 50], [RED, 45], [BARRACKS, 40]] })
  assert.deepEqual([answer, morphs], [RED, []])
})
test('a giver going up in reach, or a change under way, is waited for', () => {
  assert.equal(giver({ units: [[FACTORY, 50], [RED, 45, false]] }).answer, -1)
  assert.equal(giver({ units: [[FACTORY, 50], [BLUE, 45, false]] }).answer, -1)
  assert.equal(giver({ units: [[FACTORY, 50], [BLUE, 45]] }).answer, 0, 'it stands and gives nothing')
  assert.equal(giver({ units: [[FACTORY, 50], [RED, 0]], pending: true }).answer, -1)
})
test('a giver by another maker of the type is enough', () => {
  assert.equal(giver({ units: [[FACTORY, 50], [FACTORY, 90], [BLUE, 88]], uid: 0 }).answer, 0)
  assert.deepEqual(giver({ units: [[FACTORY, 50], [FACTORY, 90], [RED, 88]], uid: 0 }).morphs, [[2, BLUE]])
})
test('the maker comes before its giver', () => {
  assert.equal(giver({ units: [[RED, 45]] }).answer, FACTORY)
})
