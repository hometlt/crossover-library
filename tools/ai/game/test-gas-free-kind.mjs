// A plan short of gas keeps one kind that costs none, and gets it back.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { galaxyFunction } from './galaxy-function.mjs'

const army = readFileSync(new URL('../Army.galaxy', import.meta.url), 'utf8').replaceAll('\r\n', '\n')
const list = value => Array(60).fill(value)
// Kinds in use: a cheap one without gas (the lowest score), two with gas, and one more waiting outside the plan.
function replace({ minerals, gas, free = 1 }) {
  const s = {
    libCCAI_ARMY_Spare: 400, libCCAI_ARMY_Better: 5, libCCAI_ARMY_MixRetry: 60, libCCAI_ROLE_Extractor: 3, libCCAI_ModelType: list(0), libCCAI_OptCount: list(4),
    libCCAI_OptOn: list(false), libCCAI_OptReady: list(true), libCCAI_OptCostB: list(100), libCCAI_OptType: list(1), libCCAI_OptRetired: list(false), libCCAI_OptRetiredUntil: list(0), libCCAI_ArmyOn: list(3),
    libCCAI_FoeValue: list(0), libCCAI_ForeTotal: list(0), libCCAI_port_TypeAttacks: () => true, libCCAI_gf_ArmyTurnScore: (_p, at) => [1, 2, 3, 9][at - 30],
    libCCAI_gf_ArmyPickOption: () => 33, libCCAI_gf_ArmyProbeMixOption: () => 0, libCCAI_gf_ArmyUseOption: (_p, at) => { s.libCCAI_OptOn[at] = true },
  }
  for (let i = 30; i < 33; i += 1) s.libCCAI_OptOn[i] = true
  for (let i = 0; i < free; i += 1) s.libCCAI_OptCostB[30 + i] = 0
  runInNewContext(['ArmyGasShort', 'ArmyReplaceMix'].map(n => galaxyFunction(army, 'libCCAI_gf_' + n)).join('\n') + '\nlibCCAI_gf_ArmyReplaceMix', s)(1, 700, minerals, gas, 50, 20, 9, false)
  return [30, 31, 32].filter(at => !s.libCCAI_OptOn[at]).map(at => at - 30)
}
test('the last kind without gas stays while minerals pile up beside empty gas', () => {
  assert.deepEqual(replace({ minerals: 900, gas: 140 }), [1])
})
test('with gas enough, or another such kind, the weakest kind goes as before', () => {
  assert.deepEqual(replace({ minerals: 900, gas: 500 }), [0])
  assert.deepEqual(replace({ minerals: 900, gas: 140, free: 2 }), [0])
})
test('the plan gets such a kind back whatever the number of kinds', () => {
  assert.match(army, /libCCAI_EcoGasOnlyArmy\[player\] && libCCAI_gf_ArmyGasShort\(money, gas\)/u)
})
