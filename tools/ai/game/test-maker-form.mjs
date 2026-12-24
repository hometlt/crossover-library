// A requirement counted "at unit" that names a shape of the maker itself (Synoid: SuperGarrison), beside a real add-on.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { galaxyFunction } from './galaxy-function.mjs'

const [port, army] = ['EnginePortSC2', 'Army'].map(name => readFileSync(new URL('../' + name + '.galaxy', import.meta.url), 'utf8'))
const names = ['', 'Garrison', 'SuperGarrison', 'Lab', 'Barracks', 'BarracksTechLab', 'Soldier']
const [GARRISON, SUPER, LAB, BARRACKS, TECHLAB] = [1, 2, 3, 4, 5]

// Recipe 0: Soldier at `owner`, asking for `link` at the unit and a finished Lab. Recipe 1: the Barracks' add-on.
function world({ owner = GARRISON, link = 'SuperGarrison', units = [], counts = {} } = {}) {
  const nodes = { And: { cls: 'and', ops: ['Local', 'Global'] }, Local: { cls: 'unit', Link: link, State: 'CompleteOnlyAtUnit' }, Global: { cls: 'unit', Link: 'Lab', State: 'CompleteOnly' } }
  const list = () => []
  const s = {
    StringFind: (text, part) => text.indexOf(part) + 1, IntToString: String, c_stringCase: true, c_playerAny: -1, c_techCountCompleteOnly: 1, c_unitStateUnderConstruction: 1,
    c_gameCatalogAbil: 'abil', c_gameCatalogUnit: 'units', c_gameCatalogRequirement: 'requirement', c_gameCatalogRequirementNode: 'node',
    c_classIdCAbilWarpTrain: 1, c_classIdCAbilTrain: 2, c_classIdCAbilBuild: 3, c_classIdCAbilResearch: 4,
    c_classIdCRequirementNot: 'not', c_classIdCRequirementOr: 'or', c_classIdCRequirementCountUnit: 'unit', c_classIdCRequirementCountUpgrade: 'upgrade', c_classIdCRequirementCountBehavior: 'behavior',
    libCCAI_COND_Have: 1, libCCAI_COND_Attached: 2, libCCAI_COND_Upgrade: 3, libCCAI_COND_Behavior: 4, libCCAI_MAKE_Attach: 5,
    libCCAI_port_CondRule: Number(/const int libCCAI_port_CondRule = (\d+);/u.exec(port)[1]),
    libCCAI_port_CondForm: Number(/const int libCCAI_port_CondForm = (\d+);/u.exec(port)[1]),
    libCCAI_port_CondCarried: Number(/const int libCCAI_port_CondCarried = (\d+);/u.exec(port)[1]),
    libCCAI_port_RuleConds: () => {}, libCCAI_port_RuleDrops: () => false, libCCAI_port_CondRuleOf: list(),
    libCCAI_port_CondRead: list(), libCCAI_port_CondTotal: list(), libCCAI_port_CondKindOf: list(), libCCAI_port_CondWhatOf: list(), libCCAI_port_CondNameOf: list(),
    libCCAI_port_CondQueue: list(), libCCAI_port_CondQueueOr: list(), libCCAI_port_CondAltFirst: Array(8).fill(0), libCCAI_port_CondAltCount: Array(8).fill(0),
    libCCAI_port_MakeCommand: [0, 0], libCCAI_port_MakeAbil: ['Train', 'AddOns'], libCCAI_port_MakeOwnerOf: [owner, BARRACKS],
    libCCAI_port_MakeFirst: Array(8).fill(0), libCCAI_port_MakeTotal: [0, 1, 1, 0, 2], libCCAI_port_MakeKindOf: [1, 5], libCCAI_port_MakeProductOf: [6, TECHLAB],
    libCCAI_port_TypeName: names, libCCAI_port_ProductionInfo: () => 'InfoArray[0]', libCCAI_port_WarpInfo: () => '', libCCAI_port_UpgradeOf: () => 0, libCCAI_port_GiverOf: () => 0,
    libCCAI_port_MakeAt: (_type, entry) => entry, libCCAI_port_NameIs: (id, name) => id === name, libCCAI_port_TypeByLink: name => Math.max(0, names.indexOf(name)),
    libCCAI_port_TypeBase: type => type === SUPER ? GARRISON : type,
    CatalogEntryIsValid: () => true, CatalogEntryScope: (kind, id) => [kind, id], CatalogFieldExists: () => true,
    CatalogEntryClass: (kind, id) => kind === 'node' ? nodes[id].cls : 2, CatalogFieldValueCount: (_kind, id) => nodes[id].ops.length,
    CatalogFieldValueGet: (kind, id, field) => kind === 'abil' ? 'Need' : kind === 'requirement' ? 'And'
      : field.startsWith('Operand') ? nodes[id].ops[Number(/\d+/u.exec(field)[0])] : nodes[id][field.slice('Count.'.length)],
    libCCAI_port_UnitBy: uid => units[uid] ?? null, UnitGetType: unit => unit.type, UnitAddOnChild: (unit, index) => index === 0 ? unit.addon ?? null : null,
    UnitIsAlive: () => true, UnitTestState: () => false, TechTreeUnitCount: (_player, name) => counts[name] ?? 0,
  }
  const parts = ['ReadCondAlternatives', 'CondPut', 'ReadConds', 'MakeConds', 'MakeCondKind', 'MakeCondWhat', 'MakeCondForm', 'CondLeafMet', 'CondHolds', 'CondMet']
  return runInNewContext(parts.map(name => galaxyFunction(port, 'libCCAI_port_' + name)).join('\n') +
    '\n({ conds: libCCAI_port_MakeConds, kind: libCCAI_port_MakeCondKind, what: libCCAI_port_MakeCondWhat, form: libCCAI_port_MakeCondForm, met: libCCAI_port_CondMet })', s)
}

test('a shape of the maker is asked for as a structure to have in that shape', () => {
  for (const owner of [GARRISON, SUPER]) {
    const w = world({ owner })
    assert.equal(w.conds(owner, 0), 2)
    assert.deepEqual([w.kind(owner, 0, 0), w.what(1, owner, 0, 0), w.form(owner, 0, 0)], [1, GARRISON, SUPER])
    assert.deepEqual([w.kind(owner, 0, 1), w.what(1, owner, 0, 1)], [1, LAB], 'the other condition reads as before')
  }
})

test('it is met by the maker that has the shape and by no other one', () => {
  const w = world({ units: [{ type: 'Garrison' }, { type: 'SuperGarrison' }], counts: { SuperGarrison: 1 } })
  assert.equal(w.met(1, 0, GARRISON, 0, 0), false, 'the plain one beside it')
  assert.equal(w.met(1, 1, GARRISON, 0, 0), true)
  assert.equal(w.met(1, 7, GARRISON, 0, 0), false, 'a dead one')
  assert.equal(w.met(1, -1, GARRISON, 0, 0), true, 'the player has the shape: no path is needed')
  assert.equal(world().met(1, -1, GARRISON, 0, 0), false, 'nobody has it')
})

test('an add-on is still an add-on', () => {
  const w = world({ owner: BARRACKS, link: 'BarracksTechLab', units: [{ type: 'Barracks' }, { type: 'Barracks', addon: { type: 'BarracksTechLab' } }], counts: { BarracksTechLab: 1 } })
  assert.deepEqual([w.kind(BARRACKS, 0, 0), w.what(1, BARRACKS, 0, 0), w.form(BARRACKS, 0, 0)], [2, TECHLAB, 0])
  assert.deepEqual([w.met(1, 0, BARRACKS, 0, 0), w.met(1, 1, BARRACKS, 0, 0)], [false, true])
})

test('what is neither an add-on nor a shape of the maker stays unknown', () => {
  const w = world({ owner: BARRACKS, link: 'SuperGarrison' })
  assert.deepEqual([w.kind(BARRACKS, 0, 0), w.what(1, BARRACKS, 0, 0)], [2, 0])
})

test('the core changes a maker into the shape once and lets the changed one work', () => {
  const morphs = []
  let has = false
  const plan = runInNewContext(galaxyFunction(army, 'libCCAI_gf_TechDo') + '\nlibCCAI_gf_TechDo', {
    libCCAI_COND_Have: 1, libCCAI_COND_Attached: 2, libCCAI_COND_Upgrade: 3, libCCAI_COND_Behavior: 4, libCCAI_TECH_None: 0, libCCAI_TECH_Build: 1,
    libCCAI_port_MakeConds: () => 1, libCCAI_port_CondMet: (_player, uid) => has && uid !== 0, libCCAI_port_MakeCondAlternativePending: () => false, libCCAI_port_CondProvided: () => false,
    libCCAI_port_MakeCondKind: () => 1, libCCAI_gf_TechConditionForm: () => SUPER, libCCAI_port_TypeBase: () => GARRISON,
    libCCAI_gf_TechStructureMorph: (_player, form) => { morphs.push(form); return -1 }, libCCAI_gf_TechHasReady: () => true,
  })
  assert.equal(plan(1, GARRISON, 0, 0, 5, 0, 1, false), true, 'the change is ordered')
  assert.deepEqual(morphs, [SUPER])
  has = true
  assert.equal(plan(1, GARRISON, 0, 0, 5, 0, 2, false), false, 'another one has the shape: nothing to wait for at this one')
  assert.deepEqual(morphs, [SUPER])
})
