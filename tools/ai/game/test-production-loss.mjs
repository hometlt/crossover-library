import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { galaxyFunction } from './galaxy-function.mjs'

const access = readFileSync(new URL('../sim/ProductionAccess.galaxy', import.meta.url), 'utf8')
const loss = galaxyFunction(access, 'Sim_ProductionLoseFighter')
function fixture() {
  const state = {
    SimEco_UnitTotal: 2, SimEco_Owner: [1, 1], SimEco_Ready: [true, true], SimEco_Queue: [0, 0],
    SimEco_Type: [1, 1], SimEco_Uses: [1, 0], SimEco_Provides: [0, 0], libCCAI_OwnValue: [0, 50],
    libCCAI_port_TypeFood: () => -1, libCCAI_port_TypeIsStructure: () => false,
    libCCAI_port_TypeHarvests: () => false, libCCAI_gf_ArmyValue: () => 25
  }
  return { state, remove: runInNewContext(loss + '\nSim_ProductionLoseFighter', state) }
}

test('a batch sharing one supply loses each fighter once, in either order', () => {
  for (const order of [[1, 0], [0, 1]]) {
    const { state, remove } = fixture()
    let released = 0
    for (const uid of order) {
      const used = remove(1, uid)
      assert.equal(used, state.SimEco_Uses[uid])
      assert.equal(state.SimEco_Owner[uid], -1)
      assert.equal(state.SimEco_Ready[uid], false)
      assert.equal(remove(1, uid), -1)
      released += used
    }
    assert.equal(released, 1)
    assert.equal(state.libCCAI_OwnValue[1], 0)
  }
})

test('a zero share does not admit a free type, provider, worker, structure, queued or unfinished unit', () => {
  for (const changes of [
    { libCCAI_port_TypeFood: () => 0 }, { SimEco_Provides: [0, 1] },
    { libCCAI_port_TypeHarvests: () => true }, { libCCAI_port_TypeIsStructure: () => true },
    { SimEco_Queue: [0, 1] }, { SimEco_Ready: [true, false] }, { SimEco_Uses: [1, -1] }
  ]) {
    const { state, remove } = fixture()
    Object.assign(state, changes)
    assert.equal(remove(1, 1), -1)
    assert.equal(state.SimEco_Owner[1], 1)
    assert.equal(state.libCCAI_OwnValue[1], 50)
  }
})
