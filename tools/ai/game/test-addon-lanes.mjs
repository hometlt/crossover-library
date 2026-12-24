// What the port reads of an add-on's queues, on the stock Terran values (Liberty: ReactorQueue, HaveAttachedNuclearReactor).
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { galaxyFunction } from './galaxy-function.mjs'

const port = readFileSync(new URL('../EnginePortSC2.galaxy', import.meta.url), 'utf8')
const code = ['NameIs', 'BehaviorQueues', 'ReadAddonLanes'].map(name => galaxyFunction(port, 'libCCAI_port_' + name)).join('\n')
const stock = () => ({
  unit: {
    Barracks: { 'BehaviorArray': ['TerranBuildingBurnDown', 'ReactorQueue'] },
    BarracksReactor: { 'TechAliasArray': ['Alias_Reactor'], 'AddedOnArray': [{ UnitLink: 'Barracks', ParentBehaviorLink: '' }, { UnitLink: 'Factory', ParentBehaviorLink: '' }] },
    BarracksTechLab: { 'TechAliasArray': ['Alias_TechLab'], 'AddedOnArray': [{ UnitLink: 'Barracks', ParentBehaviorLink: 'AddonIsWorking' }] },
  },
  behavior: { TerranBuildingBurnDown: {}, ReactorQueue: { Requirements: 'HaveAttachedNuclearReactor', queues: 1 }, AddonIsWorking: { queues: 0 }, Twice: { queues: 2 } },
  requirement: { HaveAttachedNuclearReactor: 'Node' },
  node: { Node: { cls: 'units', Link: 'Alias_Reactor', State: 'CompleteOnlyAtUnit' } },
})
function lanes(change = () => {}, type = 1, addon = 2) {
  const data = stock(), names = ['', 'Barracks', 'BarracksReactor', 'BarracksTechLab']
  change(data)
  const at = (kind, id) => data[kind][id]
  const s = {
    MaxI: Math.max, IntToString: String, StringToInt: text => Number.parseInt(text, 10) || 0, StringFind: (text, part) => text.indexOf(part) + 1, c_stringCase: true, c_playerAny: -1,
    c_gameCatalogUnit: 'unit', c_gameCatalogBehavior: 'behavior', c_gameCatalogRequirement: 'requirement', c_gameCatalogRequirementNode: 'node', c_classIdCRequirementCountUnit: 'units',
    libCCAI_rule_Total: 0, libCCAI_port_TypeName: names, libCCAI_port_TypeKnown: t => t > 0 && t < names.length,
    CatalogEntryIsValid: (kind, id) => at(kind, id) !== undefined, CatalogEntryClass: (kind, id) => at(kind, id).cls, CatalogEntryScope: (kind, id) => [kind, id],
    CatalogFieldExists: ([kind, id], field) => field === 'Modification' ? at(kind, id).queues !== undefined : at(kind, id)[field] !== undefined,
    CatalogFieldValueCount: (kind, id, field) => at(kind, id)[field]?.length ?? 0,
    CatalogFieldValueGet: (kind, id, field) => {
      const row = at(kind, id), [, list, index, member] = /^(\w+)\[(\w+)\](?:\.(\w+))?$/u.exec(field) ?? []
      if (kind === 'requirement') return row
      if (field === 'Modification.QueueCount') return String(row.queues)
      if (list) return member && member !== 'Link' ? row[list][index][member] : row[list][index]
      return row[field.replace('Count.', '')] ?? ''
    },
  }
  return runInNewContext(`${code}\nlibCCAI_port_ReadAddonLanes(${type}, ${addon})`, s)
}

test('the stock reactor opens one more queue and the lab none', () => {
  assert.equal(lanes(), 1)
  assert.equal(lanes(undefined, 1, 3), 0)
})

test('a behaviour the add-on puts on its parent counts for that parent only', () => {
  assert.equal(lanes(d => { d.unit.BarracksTechLab.AddedOnArray[0].ParentBehaviorLink = 'Twice' }, 1, 3), 2)
  assert.equal(lanes(d => { d.unit.BarracksTechLab.AddedOnArray[0] = { UnitLink: 'Factory', ParentBehaviorLink: 'Twice' } }, 1, 3), 0)
})

test('nothing is guessed from another requirement, an unknown type or a missing one', () => {
  assert.equal(lanes(d => { d.node.Node.State = 'CompleteOnly' }), 0)
  assert.equal(lanes(d => { d.node.Node.cls = 'upgrades' }), 0)
  assert.equal(lanes(d => { d.behavior.ReactorQueue.Requirements = '' }), 0)
  assert.equal(lanes(undefined, 9, 2), 0)
})
