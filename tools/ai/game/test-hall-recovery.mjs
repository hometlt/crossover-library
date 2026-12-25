import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { scoreHallRecovery } from './verify-hall-recovery.mjs'
import { scoreYardRecovery } from './verify-yard-recovery.mjs'
import { scoreDepletedExpansion } from './verify-depleted-expansion.mjs'
import { scoreExhaustedHome } from './verify-exhausted-home.mjs'
import { scoreDepletedGas } from './verify-depleted-gas.mjs'
import { scoreAddonRecovery } from './verify-addon-recovery.mjs'

const economy = await readFile(new URL('../Economy.galaxy', import.meta.url), 'utf8')
const surrender = await readFile(new URL('../tactics/Surrender.galaxy', import.meta.url), 'utf8')
const port = await readFile(new URL('../EnginePortSC2.galaxy', import.meta.url), 'utf8')
const army = await readFile(new URL('../Army.galaxy', import.meta.url), 'utf8')
const upgrades = await readFile(new URL('../tactics/Upgrades.galaxy', import.meta.url), 'utf8')
import { galaxyFunction } from './galaxy-function.mjs'

const names = ['EcoAfford', 'EcoMaker', 'EcoSave', 'EcoSiteHasMinerals', 'EcoHallThreatened', 'EcoRecoverySiteOpen', 'EcoRecoveryMaker',
  'EcoRecoverHall', 'EcoExpand', 'EcoOrderHallAtSite', 'EcoDeployWithoutHome']
const recovery = names.map(name => galaxyFunction(economy, 'libCCAI_gf_' + name)).join('\n')

test('production observes a weapon unlock for its owner without rewriting the base combat cache', () => {
  const scope = {
    libCCAI_port_TypeHits: () => 65, libCCAI_port_TypeKnown: t => t === 1,
    libCCAI_port_TypeLockedWeapons: [false, true], libCCAI_port_TypeName: ['', 'Maker'],
    c_gameCatalogWeapon: 1, c_gameCatalogUnit: 2, c_stringNoCase: 0, c_stringCase: 1,
    c_gameCatalogBehavior: 3, StringToFixed: Number,
    CatalogFieldValueCount: (_cat, _id, path) => path === 'WeaponArray' ? 3 : 0,
    CatalogEntryScope: () => 1, CatalogFieldExists: () => true,
    CatalogEntryIsValid: () => true, StringToInt: Number, IntToString: String,
    StringLength: s => s.length, StringSub: (s, start, end) => s.slice(start - 1, end),
    StringFind: (s, word, exact) => 1 + (exact ? s.indexOf(word) : s.toLowerCase().indexOf(word.toLowerCase())),
    CatalogFieldValueGet: (catalog, id, path, player) => {
      if (path === 'BehaviorArray[0].Link') return 'Initial'
      if (catalog === 3) return path === 'Duration' ? '0' : 'Unlock'
      if (catalog === 2 && path.endsWith('.Link')) return ['Main', 'Unlock', 'Slot'][Number(path[12])]
      if (catalog === 2) return Number(path === 'WeaponArray[2].Options[Disabled]')
      if (path === 'Options[Disabled]') return Number(id === 'Unlock' && player !== 2)
      assert.equal(path, 'TargetFilters')
      return id === 'Main' ? 'ground,Visible;Dead' : 'air,Visible;Dead'
    },
  }
  const commands = ['WeaponLocked', 'WeaponPlanes', 'ProductionHits'].map(name => galaxyFunction(port, 'libCCAI_port_' + name))
  const hits = runInNewContext(commands.join('\n') + '\nlibCCAI_port_ProductionHits', scope)
  assert.equal(hits(1, 1), 65)
  assert.equal(hits(2, 1), 67)
  assert.equal(hits(1, 1), 65)
  let conditional = 0
  scope.CatalogFieldValueCount = (_cat, _id, path) => ({
    WeaponArray: 3, BehaviorArray: 1, 'Modification.WeaponEnableArray': 1, DisableValidatorArray: conditional,
  })[path] ?? 0
  assert.equal(hits(1, 1), 67)
  conditional = 1
  assert.equal(hits(1, 1), 65)
})

test('structure morphs discover complete-unit prerequisites inside conjunctions', () => {
  const complete = new Set()
  const completeAliases = new Set()
  const nodes = {
    keep: { kind: 1, children: ['mill'] },
    mill: { kind: 2, link: 'hlum', state: 'CompleteOnly' },
    nested: { kind: 1, children: ['choice', 'negation', 'unfinished', 'keep', 'hallAlias'] },
    choice: { kind: 3, children: ['unrelated'] },
    negation: { kind: 4, children: ['unrelated'] },
    unrelated: { kind: 2, link: 'other', state: 'CompleteOnly' },
    unfinished: { kind: 2, link: 'other', state: 'QueuedOrBetter' },
    hallAlias: { kind: 2, link: 'FORT', unlock: 'fortress', state: 'CompleteOnly' },
    cycle: { kind: 1, children: ['cycle'] },
  }
  const requirements = { upgradeKeep: 'keep', upgradeNested: 'nested', upgradeDirect: 'mill', upgradeOther: 'choice', malformed: 'cycle' }
  const types = { hlum: 30, fortress: 80, other: 90 }
  const scope = {
    c_gameCatalogAbil: 'abil', c_gameCatalogRequirement: 'requirement', c_gameCatalogRequirementNode: 'node',
    c_gameCatalogUnit: 'unit', c_classIdCRequirementAnd: 1, c_classIdCRequirementCountUnit: 2,
    c_playerAny: 16, c_techCountCompleteOnly: 1, libCCAI_port_CondQueue: [], IntToString: String,
    CatalogEntryIsValid: (kind, id) => Object.hasOwn({ node: nodes, requirement: requirements, unit: types }[kind], id),
    CatalogEntryClass: (_kind, id) => nodes[id].kind,
    CatalogFieldValueCount: (_kind, id) => nodes[id].children.length,
    CatalogFieldValueGet: (kind, id, field) => {
      if (kind === 'abil') return Object.hasOwn(requirements, id) ? id : ''
      if (kind === 'requirement') return requirements[id]
      if (field === 'Count.Link') return nodes[id].link
      if (field === 'Count.State') return nodes[id].state
      if (field === 'Count.Unlock') return nodes[id].unlock ?? ''
      return nodes[id].children[Number(/^OperandArray\[(\d+)\]$/u.exec(field)[1])]
    },
    TechTreeUnitCount: (_player, id, mode) => { assert.equal(mode, 1); return Number(complete.has(id)) },
    TechTreeUnitAliasCount: (_player, id, mode) => { assert.equal(mode, 1); return Number(completeAliases.has(id)) },
    libCCAI_port_TypeOf: id => types[id] ?? 0, libCCAI_port_TypeByLink: () => 0,
  }
  const gate = runInNewContext([galaxyFunction(port, 'libCCAI_port_MorphMissingUnit'), 'libCCAI_port_MorphMissingUnit'].join('\n'), scope)
  assert.equal(gate(1, 'upgradeKeep'), 30, 'the Hyperwar Keep recipe wraps its Lumber Mill prerequisite in AND')
  assert.equal(gate(1, 'upgradeDirect'), 30)
  assert.equal(gate(1, 'upgradeNested'), 80, 'return a missing required unit, even behind an alias')
  completeAliases.add('FORT')
  assert.equal(gate(1, 'upgradeNested'), 30, 'continue to the remaining AND branch')
  complete.add('hlum')
  assert.equal(gate(1, 'upgradeKeep'), 0)
  assert.equal(gate(1, 'upgradeNested'), 0, 'OR, NOT and incomplete-count nodes do not become mandatory buildings')
  assert.equal(gate(1, 'upgradeOther'), 0)
  assert.equal(gate(1, 'absent'), 0)
  assert.equal(gate(1, 'malformed'), 0)
  assert.equal(scope.libCCAI_port_CondQueue.length, 24)
})

test('a production gate chooses a known alternative and waits for an alternative already queued', () => {
  const builds = new Map([[21, 0]])
  const morphs = []
  let queuedUpgrade = 0
  let queuedAlias = 0
  let met = false
  const scope = {
    libCCAI_COND_Have: 1, libCCAI_COND_Upgrade: 2, libCCAI_COND_Attached: 3, libCCAI_COND_Behavior: 4,
    libCCAI_MAKE_Build: 10, libCCAI_MAKE_Attach: 11, libCCAI_TECH_None: 0,
    c_gameCatalogUnit: 1, c_techCountQueuedOrBetter: 1,
    libCCAI_TECH_PathNodes: 32, libCCAI_TECH_PathEdges: 64,
    libCCAI_TechKnown: { 64: 50, 65: 51 }, libCCAI_TechKnownCount: { 1: 2 }, libCCAI_TechPathCost: 0,
    libCCAI_TechPathForms: [], libCCAI_TechPathFormCount: 0, libCCAI_TechPathLimits: [], libCCAI_TechPathCycles: [],
    libCCAI_TechQueueType: [], libCCAI_TechQueueEntry: [], libCCAI_TechQueueDegree: [], libCCAI_TechQueueTail: 0,
    libCCAI_TechEdgeFirst: [], libCCAI_TechEdgeTo: [], libCCAI_TechEdgeTail: 0, libCCAI_TechWalk: [],
    libCCAI_port_CondAltFirst: [0], libCCAI_port_CondAltCount: [2], libCCAI_port_CondAltKind: [2, 1],
    libCCAI_port_CondAltName: ['AuxiliaryUpgrade', 'TowerAlias'],
    libCCAI_port_MakeAt: () => 0, libCCAI_port_MakeConds: type => type === 90 ? 1 : 0,
    libCCAI_port_MakeCondKind: () => 1, libCCAI_port_MakeCondForm: () => 10, libCCAI_port_CondProvided: () => false,
    libCCAI_port_TypeByLink: name => name === 'TowerAlias' ? 22 : 0,
    libCCAI_port_TypeBase: form => form === 22 ? 21 : form,
    libCCAI_port_StructureMorphNext: (base, form) => base === 21 && form === 22 ? 22 : 0,
    libCCAI_port_CondMet: () => met, libCCAI_port_MorphCost: (_from, _to, resource) => resource === 0 ? 75 : 0,
    libCCAI_port_TypeCost: (_type, resource) => resource === 0 ? 100 : 20,
    libCCAI_gf_TechGiven: () => false,
    libCCAI_gf_TechMakerOf: (_player, type, kind) => kind === 10 ? builds.get(type) ?? -1 : -1,
    libCCAI_gf_TechStructureMorph: (_player, form) => { morphs.push(form); return -1 },
    CatalogEntryIsValid: () => false, TechTreeUnitCount: () => 0, TechTreeUnitAliasCount: () => queuedAlias,
    TechTreeUpgradeCount: () => queuedUpgrade,
  }
  const names = ['TechConditionForm', 'TechPathAdd', 'TechPathAddForm', 'TechPathAcyclic', 'TechPath', 'TechDo']
  const commands = names.map(name => galaxyFunction(army, 'libCCAI_gf_' + name))
  commands.push(galaxyFunction(port, 'libCCAI_port_MakeCondAlternativeForm'), galaxyFunction(port, 'libCCAI_port_MakeCondAlternativePending'),
    '({ path: libCCAI_gf_TechPath, act: libCCAI_gf_TechDo })')
  const { path, act } = runInNewContext(commands.join('\n'), scope)
  assert.equal(path(1, 90, 0), 375, 'an unavailable first branch cannot hide the known build and morph costs')
  assert.equal(act(1, 90, 0, 7, 6, 0, 0, false), true)
  assert.deepEqual(morphs, [22], 'the execution walk selects the same exact alternate form')
  builds.set(10, 256)
  assert.equal(path(1, 90, 0), 300, 'an available first branch retains catalog priority')
  queuedAlias = 1
  assert.equal(path(1, 90, 0), 0, 'an alternative already in the queue needs no duplicate reservation')
  assert.equal(act(1, 90, 0, 7, 6, 0, 0, false), true)
  assert.deepEqual(morphs, [22])
  queuedAlias = 0
  queuedUpgrade = 1
  assert.equal(path(1, 90, 0), 0, 'an OR branch with a queued upgrade can satisfy the gate later')
  assert.equal(act(1, 90, 0, 7, 6, 0, 0, false), true)
  queuedUpgrade = 0
  builds.clear()
  assert.equal(path(1, 90, 0), -1, 'cancelling the queued alternative does not open a gate without a recipe')
  met = true
  assert.equal(path(1, 90, 0), 0)
  assert.equal(act(1, 90, 0, 7, 6, 0, 0, false), false, 'the original production recipe is ready to proceed')
})

test('early research protects a developing base and the current production budget', () => {
  const scope = {
    libCCAI_EcoHalls: [0, 1], libCCAI_EcoArmyFirst: [false, false], libCCAI_ArmyCount: [0, 4],
    libCCAI_ArmyKeep: [0, 50], libCCAI_port_Time: () => 240,
    libCCAI_gf_ArmyMoney: (_p, keep) => 200 - keep, libCCAI_gf_EcoSpendableGas: () => 100,
  }
  const name = 'libCCAI_gf_TechEarlyStudy'
  const eligible = runInNewContext(galaxyFunction(army, name) + '\n' + name, scope)
  assert.equal(eligible(1, true), true)
  scope.libCCAI_ArmyKeep[1] = 100
  assert.equal(eligible(1, false), true)
  assert.equal(eligible(1, true), false)
  scope.libCCAI_ArmyKeep[1] = 101
  assert.equal(eligible(1, false), false)
  scope.libCCAI_ArmyKeep[1] = 50
  for (const [key, value] of Object.entries({
    libCCAI_EcoArmyFirst: [false, true], libCCAI_EcoHalls: [0, 0], libCCAI_ArmyCount: [0, 3],
    libCCAI_ArmyKeep: [0, 51], libCCAI_port_Time: () => 239, libCCAI_gf_EcoSpendableGas: () => 99,
  })) {
    const old = scope[key]
    scope[key] = value
    assert.equal(eligible(1, true), false, key)
    scope[key] = old
  }
  scope.libCCAI_ArmyGasRecentUntil = [0, 241]
  scope.libCCAI_gf_EcoSpendableGas = () => 75
  assert.equal(eligible(1, false), true)
  assert.equal(eligible(1, true), false)
  scope.libCCAI_gf_EcoSpendableGas = () => 66
  assert.equal(eligible(1, false), false)
  scope.libCCAI_EcoHalls[1] = 2
  scope.libCCAI_gf_EcoSpendableGas = () => 20
  scope.libCCAI_ArmyGasRecentUntil = [0, 241]
  assert.equal(eligible(1, true), true, 'two established bases with active gas can plan the actual lab price')
  scope.libCCAI_ArmyGasRecentUntil[1] = 240
  assert.equal(eligible(1, true), false)
})

test('an expensive small army can study without taking the worker budget or buying a lab', () => {
  const scope = {
    libCCAI_EcoHalls: [0, 1], libCCAI_EcoArmyFirst: [false, false], libCCAI_ArmyCount: [0, 2],
    libCCAI_EcoAirContact: [false, false], libCCAI_OwnValue: [0, 600], libCCAI_FoeValue: [0, 600],
    libCCAI_STRAT_RushWorth: 300, libCCAI_ROLE_Worker: 1, libCCAI_ModelCostA: { 9: 75 },
    libCCAI_ArmyKeep: [0, 25], libCCAI_port_Time: () => 240,
    libCCAI_gf_ArmyMoney: (_p, keep) => 200 - keep, libCCAI_gf_EcoSpendableGas: () => 100,
  }
  const name = 'libCCAI_gf_TechEarlyStudy'
  const eligible = runInNewContext(galaxyFunction(army, name) + '\n' + name, scope)
  assert.equal(eligible(1, false), true)
  assert.equal(eligible(1, true), false)
  for (const [field, value] of Object.entries({
    ArmyKeep: 26, ArmyCount: 1, FoeValue: 601, EcoAirContact: true, EcoArmyFirst: true,
  })) {
    const values = scope['libCCAI_' + field], old = values[1]
    values[1] = value
    assert.equal(eligible(1, false), false, field)
    values[1] = old
  }
  scope.libCCAI_FoeValue[1] = 0
  scope.libCCAI_OwnValue[1] = 599
  assert.equal(eligible(1, false), false)
})

test('the study reserve prices a reachable lab and yields to army technology', () => {
  const scope = {
    libCCAI_port_Time: () => 300, libCCAI_MAKE_Build: 1, libCCAI_TechKnown: { 64: 7 },
    libCCAI_gf_TechPreferReadyMaker: () => 0, libCCAI_gf_TechUnitInWindow: () => 2,
    libCCAI_port_MakeCost: (maker, entry, resource) => {
      assert.deepEqual([maker, entry, resource], [7, 0, 1])
      return 75
    },
    libCCAI_ArmyGasRecentUntil: [0, 315], libCCAI_gf_EcoSpendableGas: () => 60,
    libCCAI_EcoArmyFirst: [false, false], libCCAI_ArmyCount: [0, 4],
    libCCAI_TechWantA: [0, 0], libCCAI_TechWantB: [0, 0],
    libCCAI_StudyGas: [], libCCAI_StudyMoney: [], libCCAI_StudyUntil: [], libCCAI_EcoUpgradeGasTarget: [],
  }
  const name = 'libCCAI_gf_TechStudyWait'
  const wait = runInNewContext(galaxyFunction(army, name) + '\n' + name, scope)
  assert.equal(wait(1, 9, 10, 0, false), true)
  assert.equal(scope.libCCAI_StudyGas[1], 75)
  assert.equal(scope.libCCAI_StudyUntil[1], 306)
  assert.equal(wait(1, 0, 10, 100, false), true)
  assert.equal(scope.libCCAI_EcoUpgradeGasTarget[1], 100)
  for (const [key, value] of Object.entries({
    libCCAI_gf_TechPreferReadyMaker: () => -1, libCCAI_gf_TechUnitInWindow: () => -1,
    libCCAI_gf_EcoSpendableGas: () => 75, libCCAI_TechWantA: [0, 15], libCCAI_TechWantB: [0, 25],
    libCCAI_ArmyGasRecentUntil: [0, 300], libCCAI_EcoArmyFirst: [false, true], libCCAI_ArmyCount: [0, 3],
  })) {
    const old = scope[key]
    scope[key] = value
    scope.libCCAI_StudyUntil[1] = 0
    assert.equal(wait(1, 9, 10, 0, false), false, key)
    assert.equal(scope.libCCAI_StudyUntil[1], 0)
    scope[key] = old
  }
})

test('only budgeting can anticipate a single near-complete queue with an eligible lab recipe', () => {
  const scope = {
    libCCAI_port_Time: () => 408, libCCAI_TechKnown: { 64: 7 }, libCCAI_MAKE_Build: 1, libCCAI_MAKE_Research: 3,
    libCCAI_gf_TechPreferReadyMaker: () => 0, libCCAI_port_MakeKind: () => 1, libCCAI_port_MakeCost: () => 75,
    libCCAI_port_UnitAt: () => 41, libCCAI_port_UnitType: () => 7, libCCAI_port_UnitReady: () => true,
    libCCAI_port_UnitQueue: () => 1, libCCAI_port_UnitRemaining: () => 3, libCCAI_gf_TechCan: () => true,
    libCCAI_ArmyGasRecentUntil: [0, 420], libCCAI_gf_EcoSpendableGas: () => 50,
    libCCAI_EcoArmyFirst: [false, false], libCCAI_ArmyCount: [0, 4], libCCAI_TechWantA: [0, 0], libCCAI_TechWantB: [0, 0],
    libCCAI_StudyGas: [], libCCAI_StudyMoney: [], libCCAI_StudyUntil: [], libCCAI_EcoUpgradeGasTarget: [],
  }
  const functions = ['TechUnitInWindow', 'TechUnitForEntry', 'TechStudyWait'].map(n => galaxyFunction(army, 'libCCAI_gf_' + n))
  const [unit, wait] = runInNewContext(functions.join('\n') + '\n;[libCCAI_gf_TechUnitForEntry, libCCAI_gf_TechStudyWait]', scope)
  assert.equal(unit(1, 7, 0, false, 1, true), -1)
  assert.equal(wait(1, 9, 1, 0, false), true)
  for (const [name, value] of [['port_UnitQueue', 2], ['port_UnitRemaining', 4], ['port_UnitRemaining', 0],
    ['port_UnitReady', false], ['gf_TechCan', false], ['gf_EcoSpendableGas', 49]]) {
    const key = 'libCCAI_' + name
    const old = scope[key]
    scope[key] = () => value
    scope.libCCAI_StudyUntil[1] = 0
    assert.equal(wait(1, 9, 1, 0, false), false, key)
    assert.equal(scope.libCCAI_StudyUntil[1], 0)
    scope[key] = old
  }
})

test('one worker deferral requires a priced accessible lab within the next review', () => {
  let now = 294
  const scope = {
    libCCAI_port_Time: () => now, libCCAI_EcoStudyReview: [0, 0], libCCAI_EcoHalls: [0, 1],
    libCCAI_ModelType: { 10: 7 }, libCCAI_ROLE_Deployed: 2, libCCAI_ArmyCount: [0, 8],
    libCCAI_EcoArmyFirst: [false, false], libCCAI_TechWantA: [0, 0], libCCAI_TechWantB: [0, 0],
    libCCAI_gf_ArmyMoney: () => 135, libCCAI_ArmyKeep: [0, 0], libCCAI_EcoIncome: [0, 500],
    libCCAI_gf_TechPreferReadyMaker: () => 0, libCCAI_MAKE_Build: 1, libCCAI_TechKnown: { 64: 7 },
    libCCAI_port_MakeCost: (_maker, _entry, resource) => resource ? 100 : 150,
    libCCAI_gf_EcoSpendableGas: () => 100, libCCAI_gf_TechUnitForEntry: () => 3,
  }
  const name = 'libCCAI_gf_TechStudyReview'
  const review = runInNewContext(galaxyFunction(army, name) + '\n' + name, scope)
  for (const [key, value] of Object.entries({
    libCCAI_EcoIncome: [0, 400], libCCAI_EcoArmyFirst: [false, true], libCCAI_TechWantB: [0, 1],
    libCCAI_gf_EcoSpendableGas: () => 99, libCCAI_gf_TechUnitForEntry: () => -1,
    libCCAI_gf_TechPreferReadyMaker: () => -1, libCCAI_ModelType: { 10: 0 },
  })) {
    const old = scope[key]
    scope[key] = value
    review(1, 9, 10)
    assert.equal(scope.libCCAI_EcoStudyReview[1], 0, key)
    scope[key] = old
  }
  review(1, 9, 10)
  assert.equal(scope.libCCAI_EcoStudyReview[1], 297)
  now = 297
  review(1, 9, 10)
  assert.equal(scope.libCCAI_EcoStudyReview[1], 297)
})

test('a yard preview never makes an unfinished structure placeable', () => {
  const name = 'libCCAI_port_UnitMarkedProduct'
  let charged = false
  const scope = {
    libCCAI_port_UnitBy: uid => uid, UnitGetType: () => 'Yard',
    libCCAI_port_TypeOf: id => ({ Yard: 1, Lab: 2, Factory: 3 })[id] ?? 0,
    libCCAI_port_ReadMakes: () => {}, libCCAI_port_TypePrepares: [false, true],
    UnitBehaviorCountAll: () => 3, UnitBehaviorGet: (_u, i) =>
      ['', 'NotAProduct', 'Lab@ConstructionInProgress', 'Factory@ConstructionCompleted'][i],
    StringFind: (s, part) => s.indexOf(part) + 1, c_stringCase: 1, StringSub: (s, start, end) => s.slice(start - 1, end),
    libCCAI_port_ChargeFull: () => charged, libCCAI_port_MakeOut: () => 1,
  }
  const marked = runInNewContext(galaxyFunction(port, name) + '\n' + name, scope)
  assert.equal(marked(1, false), 2)
  assert.equal(marked(1, true), 0)
  charged = true
  assert.equal(marked(1, true), 3)
  assert.equal(marked(1, false), 2)
})

test('a paid lab can budget an unlocked first study but cannot bypass prerequisites', () => {
  const name = 'libCCAI_gf_TechStudyPreview'
  const scope = {
    libCCAI_port_TypeIsStructure: t => t === 4, libCCAI_port_TypeMakes: () => 2,
    libCCAI_port_MakeKind: () => 3, libCCAI_MAKE_Research: 3,
    libCCAI_port_MakeConds: (_t, e) => e === 0 ? 1 : 0,
    libCCAI_port_MakeProduct: (_t, e) => e + 1, libCCAI_port_UpgradeBegun: () => false,
    libCCAI_gf_EcoSpendableGas: () => 75, libCCAI_port_MakeCost: () => 100,
    libCCAI_ArmyKeep: [0, 30], libCCAI_gf_ArmyMoney: (_p, keep) => 130 - keep,
  }
  const preview = runInNewContext(galaxyFunction(army, name) + '\n' + name, scope)
  const pending = 'libCCAI_gf_TechStudyPending'
  Object.assign(scope, {
    libCCAI_port_UnitRemaining: () => 40, libCCAI_gf_TechCan: () => true,
    libCCAI_gf_TechStudyPreview: preview,
  })
  const eligible = runInNewContext(galaxyFunction(army, pending) + '\n' + pending, scope)
  assert.equal(eligible(1, 9, 4, 1), true)
  assert.equal(eligible(1, 9, 4, 0), false)
  scope.libCCAI_port_UnitRemaining = () => 41
  assert.equal(eligible(1, 9, 4, 1), false)
  scope.libCCAI_port_UnitRemaining = () => 36
  assert.equal(preview(1, 0), -1)
  assert.equal(preview(1, 4), 1)
  for (const [key, mock] of Object.entries({ libCCAI_port_UpgradeBegun: () => true,
    libCCAI_gf_EcoSpendableGas: () => 66, libCCAI_gf_ArmyMoney: () => 99, libCCAI_port_MakeConds: () => 1 })) {
    const old = scope[key]
    scope[key] = mock
    assert.equal(preview(1, 4), -1)
    assert.equal(eligible(1, 9, 4, 1), false)
    scope[key] = old
  }
})

test('a first laboratory can retry on a busy yard or a gas shortage with a ready maker', () => {
  let preparing = 0
  let holding = 0
  let accepts = false
  let orders = 0
  let gas = 75
  let ready = true
  const cooldowns = []
  const scope = {
    libCCAI_ug_BuildAt: [0, 0], libCCAI_ug_Built: [0, 0],
    libCCAI_EcoWhy: [], libCCAI_ug_Passing: why => why !== 0, libCCAI_ug_PassingAt: [0, 0],
    libCCAI_EcoHalls: [0, 1], libCCAI_ROLE_Deployed: 7, libCCAI_ModelType: {15: 9},
    libCCAI_MAKE_Build: 1, libCCAI_ROLE_Tech: 6, libCCAI_TechKnown: {64: 9}, libCCAI_ArmyKeep: [0, 0],
    libCCAI_gf_TechStudyWait: () => false, libCCAI_gf_TechPreferReadyMaker: () => 0,
    libCCAI_gf_TechUnitForEntry: () => 4,
    libCCAI_port_MakeCost: () => 75, libCCAI_gf_EcoSpendableGas: () => gas,
    libCCAI_gf_TechHasReady: () => ready,
    libCCAI_port_UnitPreparing: () => preparing, libCCAI_port_UnitHolding: () => holding,
    libCCAI_gf_TechDo: () => { orders++; return accepts },
    libCCAI_ug_BuildWaitKey: (_p, type) => type, DataTableSetInt: (_global, key, value) => cooldowns.push([key, value]),
  }
  const build = runInNewContext(galaxyFunction(upgrades, 'libCCAI_ug_TryBuild') + '\nlibCCAI_ug_TryBuild', scope)
  preparing = 10
  assert.equal(build(1, 12, 5, false, 309), false)
  assert.equal(scope.libCCAI_ug_BuildAt[1], 312)
  preparing = 0
  holding = 10
  assert.equal(build(1, 12, 5, false, 312), false)
  assert.equal(scope.libCCAI_ug_BuildAt[1], 315)
  assert.equal(orders, 0)
  assert.deepEqual(cooldowns, [])
  holding = 0
  accepts = true
  assert.equal(build(1, 12, 5, false, 315), true)
  assert.equal(scope.libCCAI_ug_Built[1], 1)
  accepts = false
  assert.equal(build(1, 13, 5, false, 318), false)
  assert.equal(orders, 2)
  assert.deepEqual(cooldowns, [[13, 378]], 'An idle yard refusal keeps its ordinary cooldown')
  gas = 74
  assert.equal(build(1, 14, 5, false, 321), false)
  assert.equal(scope.libCCAI_ug_BuildAt[1], 324)
  assert.equal(build(1, 15, 5, true, 324), false)
  ready = false
  assert.equal(build(1, 16, 5, false, 327), false)
  assert.deepEqual(cooldowns.slice(1), [[14, 324], [15, 384], [16, 387]])
})

test('the upgrade controller overlaps prerequisites and ranks affordable research', () => {
  const builds = []
  const research = []
  let now = 600
  let idle = false
  let lowerQueued = true
  let lowerDone = false
  let armoryQueued = false
  let armoryDone = false
  let buildingGlobal = true
  let beneficiary = false
  const scope = {
    libCCAI_ROLE_Worker: 1, libCCAI_ROLE_Tech: 6, libCCAI_ARMY_Spare: 200,
    libCCAI_ArmyCount: [0, 0], libCCAI_ug_From: 480, libCCAI_ug_Halls: 2, libCCAI_ug_Census: 0, libCCAI_ug_ProducerEpoch: [],
    libCCAI_ug_ChainAt: [0, 0], libCCAI_ug_Chains: [0, 0], libCCAI_ug_BuildAt: [0, 0],
    libCCAI_EcoHome: [0, 1], libCCAI_EcoArmyFirst: [false, false], libCCAI_EcoHalls: [0, 1],
    libCCAI_ArmyKeep: [0, 0], libCCAI_EcoUpgradeGasTarget: [0, 0], libCCAI_StudyUntil: [0, 0], libCCAI_StudyMoney: [0, 0], libCCAI_ModelType: { 9: 1 },
    libCCAI_StudyWaitSince: [0, 0], libCCAI_ARMY_StudyPatience: 60, libCCAI_EcoAirContact: [false, false],
    libCCAI_ArmyMode: [0, 0], libCCAI_ARMY_Defend: 2,
    libCCAI_TechWantA: [0, 0], libCCAI_TechWantB: [0, 0], libCCAI_TechKnown: { 64: 7 }, libCCAI_TechLast: [],
    libCCAI_MAKE_Build: 1, libCCAI_MAKE_Attach: 2, libCCAI_MAKE_Research: 3,
    libCCAI_COND_Have: 1, libCCAI_COND_Upgrade: 2, libCCAI_COND_Attached: 3, libCCAI_COND_Behavior: 4,
    libCCAI_TECH_None: 0, libCCAI_TECH_Build: 1, libCCAI_TECH_Attach: 2, libCCAI_TECH_Research: 3,
    libCCAI_port_UpgTotal: 2, libCCAI_port_Time: () => now, libCCAI_bo_Active: () => false,
    libCCAI_ug_Resolve: () => true, libCCAI_port_UnitCount: () => 1, libCCAI_port_UnitAt: () => 1,
    libCCAI_port_UnitPreparing: () => 0, libCCAI_port_UnitHolding: () => 0,
    libCCAI_port_UnitExactType: () => 40, libCCAI_port_TypeBase: type => type, libCCAI_port_TypeIsStructure: () => true,
    libCCAI_port_UnitReady: () => true, libCCAI_port_UnitIdle: () => idle, libCCAI_port_UnitBy: id => id,
    libCCAI_port_TypeMakes: () => 2, libCCAI_port_MakeKind: type => type === 40 ? 3 : 1,
    libCCAI_port_MakeProduct: (_type, entry) => entry + 1, libCCAI_port_MakeAt: (_type, entry) => entry,
    libCCAI_port_UpgradeBegun: (_player, upgrade) => upgrade === 1 && (lowerQueued || lowerDone),
    libCCAI_port_UpgradeQueued: (_player, upgrade) => upgrade === 1 && (lowerQueued || lowerDone),
    libCCAI_ug_BeneficiaryEpoch: [], libCCAI_ug_TrainingCount: [0, 0, 0],
    libCCAI_ug_Worth: (_p, upgrade) => {
      if (beneficiary) scope.libCCAI_ug_BeneficiaryEpoch[upgrade] = scope.libCCAI_ug_Census
      return 15
    }, libCCAI_ug_AddPlan: () => {}, libCCAI_ug_CoolingDown: () => false,
    libCCAI_ug_Blocked: () => false, libCCAI_ug_Reject: () => {},
    libCCAI_ug_Request: (_p, uid, type, entry) => { research.push([uid, type, entry]) },
    libCCAI_gf_ArmyMoney: () => 1000, libCCAI_gf_EcoSpendableGas: () => 1000, libCCAI_gf_TechGasUnavailable: () => false,
    libCCAI_gf_TechCan: () => lowerDone && armoryDone,
    libCCAI_port_MakeConds: (type, entry) => type === 40 && entry === 1 ? 2 : 0,
    libCCAI_port_CondMet: (_p, _uid, _type, _entry, index) => index === 0 ? lowerDone : armoryDone,
    libCCAI_port_MakeCondKind: (_type, _entry, index) => index === 0 ? 2 : buildingGlobal ? 1 : 3,
    libCCAI_port_MakeCondWhat: () => 1, libCCAI_port_MakeCondAlternativePending: () => false, libCCAI_port_CondProvided: () => false,
    libCCAI_gf_TechConditionForm: () => 64, libCCAI_port_MorphBegun: () => armoryQueued || armoryDone,
    libCCAI_gf_TechHasReady: () => armoryDone, libCCAI_gf_ArmyHas: () => Number(armoryQueued || armoryDone),
    libCCAI_gf_TechPreferReadyMaker: (_p, product, kind) => product === 64 && kind === 1 ? 0 : -1,
    libCCAI_gf_TechUnitForEntry: () => 2, libCCAI_port_CoreStands: () => false, libCCAI_port_MakeCost: () => 100,
    libCCAI_gf_ArmyStructure: (player, role, maker, entry) => {
      builds.push([player, role, maker, entry]); armoryQueued = true; return true
    },
  }
  const commands = ['CanPlanBusy', 'StudyWaiting', 'WatchStudy', 'Player'].map(name => galaxyFunction(upgrades, 'libCCAI_ug_' + name))
  commands.push(...['TechEarlyStudy', 'TechDo', 'TechStudyPending', 'TechStudyStarved', 'TechStudyWait', 'TechStudySave'].map(name => galaxyFunction(army, 'libCCAI_gf_' + name)), 'libCCAI_ug_Player')
  const tick = runInNewContext(commands.join('\n'), scope)
  buildingGlobal = false
  tick(1)
  assert.deepEqual(builds, [], 'a local attachment cannot be requested through a busy maker')
  buildingGlobal = true
  lowerQueued = false
  tick(1)
  assert.deepEqual(builds, [], 'the busy path does not bypass an unplanned lower-tier upgrade')
  lowerQueued = true
  tick(1)
  assert.deepEqual(builds, [[1, 6, 7, 0]], 'the independent building starts while the lower-tier research runs')
  assert.deepEqual(research, [])
  now += 31
  tick(1)
  assert.equal(builds.length, 1, 'an already ordered building is not ordered again')
  armoryDone = true
  idle = true
  tick(1)
  assert.deepEqual(research, [], 'a ready building does not replace completion of the lower tier')
  lowerDone = true
  idle = false
  tick(1)
  assert.deepEqual(research, [], 'the next upgrade respects the research facility queue')
  idle = true
  tick(1)
  assert.deepEqual(research, [], 'wait for a beneficiary of this upgrade')
  beneficiary = true
  tick(1)
  assert.deepEqual(research, [[1, 40, 1]])
  idle = false
  scope.libCCAI_port_UnitReady = () => false
  scope.libCCAI_ArmyCount[1] = 4
  scope.libCCAI_ArmyGasRecentUntil = [0, now + 20]
  scope.libCCAI_StudyGas = []
  scope.libCCAI_gf_EcoSpendableGas = () => 50
  scope.libCCAI_gf_TechStudyPreview = () => -1
  for (const [seconds, unlocked, money, reserve] of [
    [35, true, 500, true], [36, true, 500, false], [0, true, 500, false],
    [10, false, 500, false], [10, true, 99, false],
  ]) {
    scope.libCCAI_port_UnitRemaining = () => seconds
    scope.libCCAI_gf_TechCan = () => unlocked
    scope.libCCAI_gf_ArmyMoney = () => money
    tick(1)
    assert.equal(scope.libCCAI_StudyUntil[1], reserve ? now + 6 : 0)
    if (reserve) assert.equal(scope.libCCAI_StudyGas[1], 100)
    assert.equal(research.length, 1)
  }

  // Two unrelated upgrades at the same lab. The more useful option wins
  // when funded. A gas shortage leaves the affordable option available.
  idle = true
  scope.libCCAI_port_UnitReady = () => true
  scope.libCCAI_port_MakeConds = () => 0
  scope.libCCAI_port_UpgradeBegun = () => false
  scope.libCCAI_gf_TechCan = () => true
  const worth = scope.libCCAI_ug_Worth
  scope.libCCAI_ug_Worth = (player, upgrade) => worth(player, upgrade) + (upgrade === 2 ? 9 : 0)
  scope.libCCAI_port_MakeCost = (_type, entry, resource) => resource === 0 ? 100 : entry === 0 ? 25 : 100
  scope.libCCAI_gf_ArmyMoney = () => 500
  for (const [gas, expectedEntry] of [[50, 0], [100, 1]]) {
    scope.libCCAI_gf_EcoSpendableGas = () => gas
    research.length = 0
    tick(1)
    assert.deepEqual(research, [[1, 40, expectedEntry]])
  }
  // The gas is there and only minerals are short: hold the price of the most useful study
  // for one review instead of letting train orders spend it. A gas shortage keeps the gas reserve.
  scope.libCCAI_gf_ArmyMoney = () => 60
  for (const [gas, expected] of [[100, [100, 100]], [50, [100, 25]]]) {
    scope.libCCAI_gf_EcoSpendableGas = () => gas
    scope.libCCAI_StudyUntil[1] = 0
    research.length = 0
    tick(1)
    assert.deepEqual(research, [])
    assert.deepEqual([scope.libCCAI_StudyMoney[1], scope.libCCAI_StudyGas[1], scope.libCCAI_StudyUntil[1]], [...expected, now + 6])
  }
  // A study that could start, but stands behind a structure want, waits out its patience and is then
  // not charged for the want. Contact or a defence restarts the wait; a want alone never starts it.
  scope.libCCAI_gf_ArmyMoney = () => 200
  scope.libCCAI_gf_EcoSpendableGas = () => 100
  scope.libCCAI_StudyUntil[1] = 0
  scope.libCCAI_StudyMoney[1] = 0
  scope.libCCAI_TechWantA[1] = 150
  research.length = 0
  tick(1)
  assert.deepEqual(research, [], 'the wanted structure is paid first')
  assert.equal(scope.libCCAI_StudyWaitSince[1], now, 'the wait starts when the study could start')
  assert.equal(scope.libCCAI_StudyMoney[1], 0, 'no price is held while the study still yields')
  now += 59
  tick(1)
  assert.deepEqual(research, [], 'the study yields until its patience is over')
  scope.libCCAI_EcoAirContact[1] = true
  tick(1)
  assert.equal(scope.libCCAI_StudyWaitSince[1], 0, 'contact restarts the wait')
  scope.libCCAI_EcoAirContact[1] = false
  tick(1)
  now += 60
  tick(1)
  assert.equal(research.length, 1, 'a study that outwaited its patience is bought from the money beyond the keep')
  scope.libCCAI_gf_TechCan = () => false
  tick(1)
  assert.equal(scope.libCCAI_StudyWaitSince[1], 0, 'a study that cannot start has no wait')
})

test('a surviving producer replaces a lost add-on and retries after its footprint clears', () => {
  const orders = []
  let now = 200
  let child = null
  let alive = false
  const attachAt = [0, 0]
  const noAttach = [false, false]
  const make = (name, source = army) => galaxyFunction(source, `libCCAI_${name}`)
  const { hasAddon, observe, plan } = runInNewContext([
    make('port_UnitHasAddon', port), make('gf_TechObserveAttachment'), make('gf_TechDo'),
    '({ hasAddon: libCCAI_port_UnitHasAddon, observe: libCCAI_gf_TechObserveAttachment, plan: libCCAI_gf_TechDo })',
  ].join('\n'), {
    libCCAI_UnitAttachAt: attachAt, libCCAI_UnitNoAttach: noAttach, libCCAI_UnitRestUntil: [],
    libCCAI_TechAttached: [0, 0], libCCAI_TechLast: [],
    libCCAI_COND_Have: 1, libCCAI_COND_Behavior: 2, libCCAI_COND_Attached: 3,
    libCCAI_MAKE_Attach: 2,
    libCCAI_TECH_None: 0, libCCAI_TECH_Build: 1, libCCAI_TECH_Attach: 2, libCCAI_TECH_Research: 3,
    libCCAI_port_Time: () => now, libCCAI_port_UnitBy: id => id,
    UnitAddOnChild: (_builder, index) => index === 0 ? child : null, UnitIsAlive: () => alive,
    libCCAI_port_MakeConds: (_type, entry) => entry === 0 ? 1 : 0,
    libCCAI_port_CondMet: () => alive, libCCAI_port_MakeCondAlternativePending: () => false, libCCAI_port_CondProvided: () => false,
    libCCAI_port_MakeCondKind: () => 3, libCCAI_port_MakeCondWhat: () => 42,
    libCCAI_gf_TechEntryOf: () => 1, libCCAI_port_UnitQueue: () => 0,
    libCCAI_port_MakeCost: () => 25, libCCAI_port_MakeTime: () => 25,
    libCCAI_gf_TechGasUnavailable: () => false, libCCAI_gf_ArmyMoney: () => 1000,
    libCCAI_gf_EcoSpendableGas: () => 1000,
    libCCAI_port_OrderAttachRecipe: (...args) => { orders.push(args); return true },
  })
  const step = () => plan(1, 11, 0, 1, 6, 0, 1, false)
  assert.equal(step(), true)
  now = 201
  child = 55
  alive = true
  observe(1, now)
  assert.equal(attachAt[1], 0, 'even a foundation acknowledges the original order')
  now = 500
  alive = false
  assert.equal(hasAddon(1), false, 'a dead child handle does not occupy the slot')
  assert.equal(step(), true, 'the same producer can replace its lost add-on')
  assert.deepEqual(orders, [[1, 42, 11, 1], [1, 42, 11, 1]])

  now = 502
  assert.equal(step(), true, 'give the newly ordered foundation time to appear')
  now = 503
  assert.equal(step(), false, 'a rejected placement releases the technology plan')
  assert.equal(noAttach[1], true)
  now = 529
  observe(1, now)
  assert.equal(step(), false)
  assert.equal(orders.length, 2, 'an obstructed footprint is not ordered every tick')
  now = 530
  observe(1, now)
  assert.equal(step(), true)
  assert.deepEqual(orders[2], [1, 42, 11, 1])
})

test('the Amphion add-on diagnostic ties replacement and production to the surviving Barracks', () => {
  const event = (name, gameloop, unitTagIndex, unitTypeName, extra = {}) => ({
    event: name, gameloop, unitTagIndex, unitTagRecycle: 1, unitTypeName, controlPlayerId: 1, ...extra,
  })
  const apiTag = index => String(2 ** 32 + index * 2 ** 18 + 1)
  const attached = addon => ({ parent: 'Barracks', parentTag: apiTag(1), parentProgress: 1,
    addon: 'BarracksTechLab', addonTag: apiTag(addon), addonProgress: 1 })
  const proof = [event('UnitBorn', 320, 1, 'Barracks'), event('UnitInit', 340, 2, 'TechLab'),
    event('UnitDone', 700, 2), event('UnitDied', 752, 2), event('UnitInit', 776, 3, 'TechLab'),
    event('UnitDone', 1136, 3), event('UnitBorn', 1650, 4, 'Marauder', { creatorUnitTagIndex: 1, creatorUnitTagRecycle: 1 })]
  const samples = [{ loop: 720, attachments: [attached(2)] }, { loop: 1152, attachments: [attached(3)] },
    { loop: 1200, productionOrders: [{ maker: 'Barracks', tag: apiTag(1), progress: 0.1,
      products: [{ kind: 'unit', name: 'Marauder' }] }] }]
  const report = { published: { 811: 704, 812: 752, 813: 1140, 814: 1180 }, samples }
  const score = (evidence = proof, observations = samples) => scoreAddonRecovery({ ...report, samples: observations }, evidence, 2320)
  assert.equal(score().pass, true)
  assert.equal(score(proof.filter(row => row.event !== 'UnitDied')).pass, false)
  assert.equal(score(proof.filter(row => row.event !== 'UnitInit' || row.unitTagIndex !== 3)).pass, false)
  assert.equal(score([...proof.slice(0, -1), { ...proof.at(-1), creatorUnitTagIndex: 5 }]).pass, false)
  assert.equal(score([...proof, event('UnitTypeChange', 800, 1, 'BarracksFlying')]).pass, false)
  assert.equal(score(proof, [samples[0], { ...samples[1], attachments: [attached(2)] }, samples[2]]).pass, false)
  assert.equal(score(proof, [samples[0], { ...samples[1], attachments: [{ ...attached(3), parentTag: apiTag(5) }] }, samples[2]]).pass, false)
})

test('research from a structure upgrade is discovered and uses its exact producer form', () => {
  const known = { 64: 10, 65: 20 }
  const origins = []
  let members = []
  let exactType = 20
  let morphBegun = false
  const scope = {
    libCCAI_TechKnown: known, libCCAI_TechKnownCount: [0, 2], libCCAI_TechResearchKnownCount: [], libCCAI_TechResearchOrigin: origins,
    libCCAI_MAKE_Research: 3, libCCAI_MAKE_Build: 1, libCCAI_MAKE_Attach: 2,
    libCCAI_COND_Have: 1, libCCAI_COND_Upgrade: 2, libCCAI_COND_Attached: 3, libCCAI_COND_Behavior: 4,
    libCCAI_TECH_PathNodes: 32, libCCAI_TECH_PathEdges: 64, libCCAI_TechPathCost: 0,
    libCCAI_TechPathForms: [], libCCAI_TechPathFormCount: 0, libCCAI_TechPathLimits: [], libCCAI_TechPathCycles: [],
    libCCAI_TechQueueType: [], libCCAI_TechQueueEntry: [], libCCAI_TechQueueDegree: [], libCCAI_TechQueueTail: 0,
    libCCAI_TechEdgeFirst: [], libCCAI_TechEdgeTo: [], libCCAI_TechEdgeTail: 0, libCCAI_TechWalk: [],
    libCCAI_port_StructureMorphs: type => { members = type === 20 ? [20, 21, 22] : []; return members.length },
    libCCAI_port_StructureMorphAt: index => members[index],
    libCCAI_port_TypeMakes: type => [10, 22].includes(type) ? 1 : 0,
    libCCAI_port_MakeKind: type => type === 22 ? 3 : 1,
    libCCAI_port_MakeProduct: type => type === 22 ? 7 : 20,
    libCCAI_port_UnitAt: () => 5, libCCAI_port_UnitType: () => 20, libCCAI_port_UnitExactType: () => exactType,
    libCCAI_port_UnitReady: () => true, libCCAI_port_UnitQueue: () => 0,
    libCCAI_port_MakeConds: type => type === 90 ? 1 : 0, libCCAI_port_CondMet: () => false,
    libCCAI_port_MakeCondAlternativePending: () => false, libCCAI_port_CondProvided: () => false,
    libCCAI_port_MakeCondKind: () => 2, libCCAI_port_MakeCondWhat: () => 7,
    libCCAI_gf_TechGiven: (_player, type) => type === 10,
    libCCAI_port_MorphBegun: () => morphBegun, libCCAI_port_MorphCost: (_from, _form, resource) => resource === 0 ? 150 : 0,
    libCCAI_port_MakeCost: (_type, _entry, resource) => resource === 0 ? 100 : 0,
    libCCAI_port_TypeCost: (_type, resource) => resource === 0 ? 200 : 0,
  }
  const names = ['TechKnowResearchForms', 'TechEntryOf', 'TechMakerOf', 'TechCan', 'TechResearchEntry', 'TechUnitInWindow', 'TechUnitForEntry',
    'TechPreferReadyMaker', 'TechPathAdd', 'TechPathAddForm', 'TechPathAcyclic', 'TechPath']
  const commands = names.map(name => galaxyFunction(army, 'libCCAI_gf_' + name))
  commands.push(`({ know: libCCAI_gf_TechKnowResearchForms, maker: libCCAI_gf_TechMakerOf,
    prefer: libCCAI_gf_TechPreferReadyMaker, unit: libCCAI_gf_TechUnitForEntry, path: libCCAI_gf_TechPath })`)
  const tech = runInNewContext(commands.join('\n'), scope)
  tech.know(1)
  assert.equal(scope.libCCAI_TechKnownCount[1], 2, 'ordinary construction sees the original list')
  assert.equal(scope.libCCAI_TechResearchKnownCount[1], 3, 'skip an intermediate form with no research recipes')
  assert.equal(known[66], 22)
  assert.equal(origins[66], 20)
  assert.equal(tech.maker(1, 7, 3), 512)
  assert.equal(tech.maker(1, 20, 1), 0)
  assert.equal(tech.path(1, 90, 0), 450, 'price includes the base, morph and required research')
  assert.equal(tech.unit(1, 22, 0, false, 1, true), -1, 'an unupgraded structure does not expose the recipe')
  exactType = 22
  morphBegun = true
  assert.equal(tech.prefer(1, 7, 3, 1), 512)
  assert.equal(tech.unit(1, 22, 0, false, 1, true), 5, 'the normalized base type cannot hide the live producer')
  assert.equal(tech.path(1, 90, 0), 100, 'an existing upgraded producer adds only research cost')
})

test('a depleted extractor keeps its geyser occupied but leaves room to develop usable gas', () => {
  const units = [
    { role: 2, x: 5 }, { role: 2, x: 50 },
    { role: 4, x: 10 }, { role: 4, x: 53, unfinished: true },
  ]
  const stock = [0, 500, 500]
  const orders = []
  let pending = 0
  let gasWorker = 0
  const scope = {
    libCCAI_ROLE_Worker: 1, libCCAI_ROLE_Hall: 2, libCCAI_ROLE_Supply: 3, libCCAI_ROLE_Extractor: 4,
    libCCAI_ECO_BuildSlack: 5, libCCAI_ECO_GasSitesPerStep: 4,
    libCCAI_ROLE_Deployed: 5, libCCAI_PendingUnit: [],
    libCCAI_SiteCount: 2, libCCAI_SiteResourceCount: 3, libCCAI_SiteResourceSite: [1, 2, 2],
    libCCAI_SiteX: [5, 50], libCCAI_SiteY: [0, 0], libCCAI_SiteOwner: [0, 0],
    libCCAI_SiteHall: [], libCCAI_SiteHallReady: [], libCCAI_SiteResourceWall: [], libCCAI_SiteDangerUntil: [0, 0],
    libCCAI_SiteResourceGas: [true, true, true], libCCAI_SiteResourceX: [10, 53, 58],
    libCCAI_SiteResourceY: [0, 0, 0], libCCAI_NodeStructure: [0, 0, 0], libCCAI_NodeWorkers: [],
    libCCAI_EcoWorkers: [], libCCAI_EcoQueued: [], libCCAI_EcoWorkerDue: [], libCCAI_EcoMakers: [], libCCAI_EcoHalls: [],
    libCCAI_EcoHallsUnready: [], libCCAI_EcoSupplyComing: [], libCCAI_EcoExtractors: [], libCCAI_EcoHome: [0, 0],
    libCCAI_EcoIncomeTime: [0, 100], libCCAI_EcoCapacity: [], libCCAI_EcoMineralCapacity: [], libCCAI_EcoWorkerPlaces: [], libCCAI_EcoNode: [],
    libCCAI_EcoNodeCount: 0, libCCAI_PendingRole: new Array(16).fill(0),
    libCCAI_ModelType: { 9: 1, 12: 4 }, libCCAI_ModelTime: { 9: 12, 11: 18, 12: 20 },
    libCCAI_EcoGasHold: [0, 0], libCCAI_EcoGasAttemptAt: [0, 0], libCCAI_EcoGasWanted: [0, 2],
    libCCAI_EcoGasSkip: [0, 0, 0], libCCAI_EcoGasLast: [0, 0, 0], libCCAI_EcoGasTries: [0, 0, 0],
    libCCAI_EcoReserve: 0,
    libCCAI_ECO_WorkersAim: 60, libCCAI_ModelCostA: {}, libCCAI_SiteValid: [], libCCAI_EcoSiteBan: {}, libCCAI_EcoSiteDepleted: {},
    libCCAI_EcoWallSkip: {}, libCCAI_EcoWorthCapacity: [], libCCAI_EcoWorkerAim: [], MaxI: Math.max, MinI: Math.min,
    libCCAI_port_Time: () => 100, libCCAI_port_UnitCount: () => units.length, libCCAI_port_UnitAt: (_p, i) => i,
    libCCAI_port_UnitType: i => units[i].role, libCCAI_port_UnitReady: i => !units[i].unfinished,
    libCCAI_port_UnitX: i => units[i].x, libCCAI_port_UnitY: () => 0,
    libCCAI_port_UnitMaking: () => 0, libCCAI_port_TypeFood: () => 0,
    libCCAI_port_ResourceAmount: node => stock[node],
    libCCAI_gf_ModelRole: (_p, type) => type, libCCAI_gf_ModelIsMaker: () => false,
    libCCAI_gf_EcoPendingSeen: () => {}, libCCAI_gf_EcoPendingOnNode: () => false,
    libCCAI_gf_EcoGasWorker: () => gasWorker, libCCAI_gf_EcoGasRoom: () => 3, libCCAI_gf_EcoNodeUsable: () => false,
    libCCAI_gf_EcoPendingCount: () => pending, libCCAI_gf_EcoAfford: () => true,
    libCCAI_gf_EcoBuild: (_p, _role, _x, _y, node) => { orders.push(node); return true },
  }
  const { census, build } = runInNewContext(['EcoCensus', 'EcoGasSiteOpen', 'EcoGas']
    .map(name => galaxyFunction(economy, 'libCCAI_gf_' + name))
    .concat('({ census: libCCAI_gf_EcoCensus, build: libCCAI_gf_EcoGas })').join('\n'), scope)
  census(1)
  assert.deepEqual(scope.libCCAI_NodeStructure, [3, -1, 0], 'both existing structures still occupy their geyser')
  assert.equal(scope.libCCAI_EcoExtractors[1], 1, 'only the live geyser under construction counts')
  pending = 1
  build(1)
  assert.deepEqual(orders, [], 'an accepted pending replacement counts as well')
  pending = 0
  build(1)
  assert.deepEqual(orders, [2], 'the next gas order goes to the untapped geyser')
  stock[0] = 500
  census(1)
  assert.equal(scope.libCCAI_EcoExtractors[1], 2, 'a productive original extractor counts again')
  assert.equal(scope.libCCAI_EcoCapacity[1], 6, 'shared workers can fill both live geysers')
  gasWorker = 5
  census(1)
  assert.equal(scope.libCCAI_EcoCapacity[1], 0, 'dedicated gas slots do not increase the mineral worker target')
  scope.libCCAI_port_UnitMaking = u => u < 2 ? 1 : 0
  scope.libCCAI_port_UnitRemaining = u => u === 0 ? 26 : 12
  census(1)
  assert.deepEqual([scope.libCCAI_EcoQueued[1], scope.libCCAI_EcoWorkerDue[1]], [2, 12])
  scope.libCCAI_port_UnitMaking = u => u === 0 ? 1 : 0
  census(1)
  assert.deepEqual([scope.libCCAI_EcoQueued[1], scope.libCCAI_EcoWorkerDue[1]], [1, 26])
  scope.libCCAI_port_UnitMaking = () => 0
  census(1)
  assert.deepEqual([scope.libCCAI_EcoQueued[1], scope.libCCAI_EcoWorkerDue[1]], [0, 0])
  scope.libCCAI_ModelType[13] = 6
  scope.libCCAI_PendingRole[8] = 4
  scope.libCCAI_PendingUnit[8] = 7
  Object.assign(scope, {
    libCCAI_PendingUntil: { 8: 105 }, libCCAI_PendingCarrier: { 8: 0 }, libCCAI_PendingType: { 8: 4 },
    libCCAI_PendingCostA: { 8: 75 }, libCCAI_PendingCostB: { 8: 25 },
    libCCAI_port_UnitAlive: u => u === 7, libCCAI_port_UnitType: i => i === 7 ? 6 : units[i].role,
    libCCAI_port_UnitPreparing: () => 3, libCCAI_port_UnitHolding: () => 0, libCCAI_port_TypeBase: t => t,
  })
  const pendingState = () => [scope.libCCAI_PendingRole[8], scope.libCCAI_PendingCostA[8], scope.libCCAI_PendingCostB[8]]
  census(1)
  assert.deepEqual(pendingState(), [4, 75, 25], 'another preparation cannot release the reservation')
  scope.libCCAI_port_UnitPreparing = () => 4
  census(1)
  assert.deepEqual(pendingState(), [4, 0, 0], 'the confirmed paid order retains only the lane')
  scope.libCCAI_PendingUntil[8] = 95
  census(1)
  assert.deepEqual(pendingState(), [4, 0, 0], 'a long preparation survives the ordinary pending timeout')
  scope.libCCAI_PendingUntil[8] = 79
  census(1)
  assert.equal(scope.libCCAI_PendingRole[8], 0, 'stale charge marks cannot hold a lane forever')
})

test('a gas producer that arrives after startup can unlock the configured extractor recipe', () => {
  const orders = []
  const offered = []
  let now = 10
  let ready = false
  const scope = {
    libCCAI_ROLE_Extractor: 4, libCCAI_MAKE_Build: 2, libCCAI_CLASS_Extractor: 4, libCCAI_ECO_GasSitesPerStep: 4,
    libCCAI_CfgRole: { 12: 9 }, libCCAI_ModelType: { 12: 0 }, libCCAI_ModelTime: { 12: 0 },
    libCCAI_EcoGasHold: [0, 0], libCCAI_EcoGasAttemptAt: [0, 0], libCCAI_EcoGasWanted: [0, 1],
    libCCAI_EcoExtractors: [0, 0], libCCAI_EcoReserve: 0, libCCAI_EcoGasTaker: [0, 1],
    libCCAI_SiteResourceCount: 1, libCCAI_SiteResourceGas: [true], libCCAI_NodeStructure: [0],
    libCCAI_SiteResourceSite: [1], libCCAI_SiteOwner: [2], libCCAI_SiteHallReady: [true], libCCAI_SiteDangerUntil: [0],
    libCCAI_SiteResourceX: [10], libCCAI_SiteResourceY: [0],
    libCCAI_EcoGasSkip: [0], libCCAI_EcoGasLast: [0], libCCAI_EcoGasTries: [0],
    libCCAI_port_Time: () => now, libCCAI_port_UnitCount: () => 1, libCCAI_port_UnitAt: () => 7,
    libCCAI_port_UnitReady: () => ready, libCCAI_port_UnitType: () => 6, libCCAI_port_TypeMakes: () => 3,
    libCCAI_port_MakeKind: (_maker, entry) => [2, 1, 2][entry],
    libCCAI_port_MakeProduct: (_maker, entry) => [4, 9, 9][entry], libCCAI_gf_TypeClass: () => 4,
    libCCAI_gf_ModelOffer: (player, role, maker, entry) => {
      offered.push([player, role, maker, entry])
      scope.libCCAI_ModelType[12] = scope.libCCAI_port_MakeProduct(maker, entry)
      scope.libCCAI_ModelTime[12] = 20
    },
    libCCAI_port_ResourceAmount: () => 500, libCCAI_gf_EcoPendingCount: () => 0,
    libCCAI_gf_EcoAfford: () => true, libCCAI_gf_EcoPendingOnNode: () => false,
    libCCAI_gf_EcoBuild: (_player, role, _x, _y, node) => { orders.push([role, node]); return true },
  }
  const gas = runInNewContext(['EcoFindExtractorRecipe', 'EcoGasSiteOpen', 'EcoGas']
    .map(name => galaxyFunction(economy, 'libCCAI_gf_' + name)).concat('libCCAI_gf_EcoGas').join('\n'), scope)
  gas(1)
  assert.deepEqual(orders, [])
  ready = true
  now = 11
  gas(1)
  assert.deepEqual(offered, [], 'a failed search backs off')
  now = 20
  gas(1)
  assert.deepEqual(offered, [[1, 4, 6, 2]], 'reject the fallback extractor and the non-building recipe')
  assert.deepEqual(orders, [[4, 0]])
  assert.equal(scope.libCCAI_EcoGasTaker[1], 0, 'the discovered producer invalidates the earlier worker decision')
})

test('new and prepared extractors skip geysers at an attacked base until danger expires', () => {
  const builds = []
  const placements = []
  let now = 100
  const scope = {
    libCCAI_ROLE_Hall: 2, libCCAI_ROLE_Extractor: 4, libCCAI_ROLE_Deployed: 5,
    libCCAI_ECO_GasSitesPerStep: 4, libCCAI_ModelType: { 12: 8, 13: 6 }, libCCAI_ModelTime: { 12: 20 },
    libCCAI_SiteResourceCount: 4, libCCAI_SiteResourceSite: [1, 2, 3, 2],
    libCCAI_SiteResourceGas: [true, true, true, true], libCCAI_NodeStructure: [0, 0, 0, 0],
    libCCAI_SiteOwner: [2, 2, 2], libCCAI_SiteHallReady: [true, true, false], libCCAI_SiteDangerUntil: [120, 0, 0],
    libCCAI_SiteResourceX: [4, 30, 50, 35], libCCAI_SiteResourceY: [0, 0, 0, 0],
    libCCAI_EcoHome: [0, 1], libCCAI_EcoExtractors: [0, 0], libCCAI_EcoGasWanted: [0, 1], libCCAI_EcoReserve: 0,
    libCCAI_EcoGasHold: [0, 0], libCCAI_EcoGasAttemptAt: [0, 0],
    libCCAI_EcoGasSkip: [0, 0, 0, 0], libCCAI_EcoGasLast: [0, 0, 0, 0], libCCAI_EcoGasTries: [0, 0, 0, 0],
    libCCAI_EcoHeldUntil: [0, 0], libCCAI_EcoHeldType: [], libCCAI_EcoHeldSince: [],
    libCCAI_EcoHeldBorn: [], libCCAI_EcoHeldOwner: [], libCCAI_EcoHeldTries: [], libCCAI_DbgHeldType: 0,
    libCCAI_port_Time: () => now, libCCAI_port_ResourceAmount: node => [500, 0, 500, 500][node],
    libCCAI_port_UnitCount: () => 1, libCCAI_port_UnitAt: () => 7, libCCAI_port_UnitBorn: { 7: 20 },
    libCCAI_port_UnitReady: () => true, libCCAI_port_UnitType: () => 6, libCCAI_port_UnitHolding: () => 8,
    libCCAI_port_PlacementExpired: () => false,
    libCCAI_gf_EcoPendingCount: () => 0, libCCAI_gf_EcoAfford: () => true, libCCAI_gf_EcoPendingOnNode: () => false,
    libCCAI_gf_EcoBuild: (_player, _role, _x, _y, node) => { builds.push(node); return true },
    libCCAI_port_OrderPlaceOn: (yard, type, node) => { placements.push([yard, type, node]); return true },
  }
  const names = ['EcoGasSiteOpen', 'EcoGas', 'EcoPlaceHeld']
  const { build, place } = runInNewContext(names.map(name => galaxyFunction(economy, 'libCCAI_gf_' + name))
    .concat('({ build: libCCAI_gf_EcoGas, place: libCCAI_gf_EcoPlaceHeld })').join('\n'), scope)
  build(1)
  place(1)
  assert.deepEqual(builds, [3])
  assert.deepEqual(placements, [[7, 8, 3]])
  now = 120
  place(1)
  build(1)
  assert.deepEqual(builds, [3], 'placement precedes the census that will see this extractor')
  now = 121
  build(1)
  assert.deepEqual(builds, [3, 0])
  assert.deepEqual(placements, [[7, 8, 3], [7, 8, 0]])
  // The same yard can release a supply foundation after its pending record expired.
  scope.libCCAI_ModelType[11] = 9
  Object.assign(scope, {
    libCCAI_ROLE_Supply: 3, libCCAI_EcoSupplyComing: [0, 0], libCCAI_EcoYardFull: [0, 0],
    libCCAI_port_UnitHolding: () => 9, libCCAI_gf_EcoPlace: () => true,
    libCCAI_EcoPlaceX: 3, libCCAI_EcoPlaceY: 5, libCCAI_DbgHeldOk: 0,
    libCCAI_port_TypeFood: type => type === 9 ? 12 : 0,
  })
  for (const [accepted, pending, expected] of [[false, false, 0], [true, true, 0], [true, false, 12]]) {
    now += 4
    scope.libCCAI_port_OrderPlace = () => accepted
    scope.libCCAI_gf_EcoPendingOf = () => pending
    place(1)
    assert.equal(scope.libCCAI_EcoSupplyComing[1], expected)
  }
})

test('gas growth can defer a second yard extractor only when the projected stock covers demand', () => {
  const name = 'libCCAI_gf_EcoBalance'
  for (const [yard, prior, target, expected] of [[6, 10, 100, 1], [6, 10, 120, 2], [6, 30, 100, 2], [0, 10, 100, 2]]) {
    const scope = {
      libCCAI_ROLE_Extractor: 4, libCCAI_ROLE_Deployed: 5, libCCAI_ModelType: { 12: 4, 13: yard },
      libCCAI_ModelTime: { 12: 42 }, libCCAI_EcoBalanceAt: [0, 0], libCCAI_EcoBalanceGas: [0, prior],
      libCCAI_port_Time: () => 10, libCCAI_port_Stock: (_, k) => k ? 30 : 350, libCCAI_gf_EcoBuildGas: () => 0,
      libCCAI_EcoArmyGasTarget: [0, target], libCCAI_EcoUpgradeGasTarget: [0, 0], libCCAI_EcoGasNeed: [false, true],
      libCCAI_EcoGasBias: [0, 0], libCCAI_EcoExtractors: [0, 1], libCCAI_EcoGasWanted: [0, 1],
      libCCAI_EcoHalls: [0, 1], MaxI: Math.max,
    }
    const balance = runInNewContext(galaxyFunction(economy, name) + '\n' + name, scope)
    balance(1)
    balance(1)
    assert.equal(scope.libCCAI_EcoGasWanted[1], expected)
    assert.equal(scope.libCCAI_EcoBalanceGas[1], 30)
  }
})

test('a gas-priced air response restores gatherers only while spending a former surplus', () => {
  const name = 'libCCAI_gf_EcoBalance'
  const scope = {
    libCCAI_ROLE_Extractor: 4, libCCAI_ModelType: { 12: 4 }, libCCAI_ModelTime: { 12: 42 },
    libCCAI_EcoBalanceAt: [0, 0], libCCAI_EcoBalanceGas: [0, 0], libCCAI_port_Time: () => 10,
    libCCAI_gf_EcoBuildGas: () => 0, libCCAI_EcoArmyGasTarget: [0, 0], libCCAI_EcoUpgradeGasTarget: [0, 0],
    libCCAI_EcoGasNeed: [false, true], libCCAI_EcoGasBias: [0, -3], libCCAI_EcoGasOnlyArmy: [false, false],
    libCCAI_EcoAirGas: [false, true], MaxI: Math.max,
  }
  const balance = runInNewContext(galaxyFunction(economy, name) + '\n' + name, scope)
  for (const [air, minerals, prior, gas, bias] of [
    [true, 850, 486, 436, -2], [false, 850, 486, 436, -3], [true, 850, 436, 436, -3],
    [true, 850, 420, 436, -3], [true, 436, 486, 436, -3], [true, 850, 510, 500, -3],
    [false, 850, 160, 149, -2],
  ]) {
    scope.libCCAI_EcoBalanceAt[1] = 0
    scope.libCCAI_EcoBalanceGas[1] = prior
    scope.libCCAI_EcoGasBias[1] = -3
    scope.libCCAI_EcoAirGas[1] = air
    scope.libCCAI_port_Stock = (_, k) => k ? gas : minerals
    balance(1)
    balance(1)
    assert.equal(scope.libCCAI_EcoGasBias[1], bias)
  }
})

test('a long yard opening fills gas gradually without limiting dedicated gatherers or a second base', () => {
  const scope = {
    libCCAI_ROLE_Worker: 1, libCCAI_ROLE_Extractor: 4, libCCAI_ROLE_Deployed: 5,
    libCCAI_ModelType: { 9: 7, 13: 8 }, libCCAI_ModelTime: { 9: 34, 12: 42 },
    libCCAI_gf_EcoGasWorker: () => 0, libCCAI_port_TypeGatherers: () => 3,
    libCCAI_EcoWorkers: [0, 8], libCCAI_EcoHalls: [0, 1], libCCAI_EcoMineralCapacity: [0, 16],
    libCCAI_EcoGasBias: [0, 0], MinI: Math.min, MaxI: Math.max,
  }
  const name = 'libCCAI_gf_EcoGasRoom'
  const room = runInNewContext(galaxyFunction(economy, name) + '\n' + name, scope)
  for (const [workers, expected] of [[8, 1], [9, 1], [10, 2], [11, 3]]) {
    scope.libCCAI_EcoWorkers[1] = workers
    assert.equal(room(1), expected)
  }
  scope.libCCAI_EcoWorkers[1] = 8
  scope.libCCAI_EcoHalls[1] = 2
  assert.equal(room(1), 3)
  scope.libCCAI_EcoHalls[1] = 1
  scope.libCCAI_ModelTime[12] = 22
  assert.equal(room(1), 3)
  scope.libCCAI_ModelTime[12] = 42
  scope.libCCAI_gf_EcoGasWorker = () => 9
  assert.equal(room(1), 3)
})

test('a long expansion reserves supply only for a shared yard with one wave of headroom', () => {
  let orders = 0, room = 10
  const scope = {
    libCCAI_ROLE_Hall: 2, libCCAI_ROLE_Supply: 3, libCCAI_ROLE_Deployed: 5,
    libCCAI_ModelProvides: { 11: 8 }, libCCAI_ModelType: { 11: 9, 13: 5 },
    libCCAI_ModelTime: { 11: 22, 10: 77 }, libCCAI_ModelMaker: { 44: 5, 40: 5 },
    libCCAI_ModelKind: { 11: 1 }, libCCAI_MAKE_Train: 2, libCCAI_ECO_BuildSlack: 10,
    libCCAI_EcoHome: [0, 1], libCCAI_EcoSaving: [0, 350], libCCAI_EcoOutpostUnit: [0, 7],
    libCCAI_EcoAirGas: [false, false],
    libCCAI_EcoSupplyComing: [0, 0], libCCAI_EcoSupplyWave: [0, 2], libCCAI_EcoSupplyRate: [0, 100],
    libCCAI_EcoSupplyGrowth: [0, 14], libCCAI_EcoIslandSupply: [0, 0], libCCAI_EcoMineralCapacity: [0, 16],
    libCCAI_port_Stock: () => 250, libCCAI_ModelCostA: { 11: 100 },
    libCCAI_EcoWorkers: [0, 16], libCCAI_EcoQueued: [0, 0], libCCAI_EcoHalls: [0, 1],
    libCCAI_EcoRushUntil: [0, 0], libCCAI_port_SupplyCap: () => 80, libCCAI_port_SupplyUsed: () => 80 - room,
    libCCAI_port_SupplyMax: () => 200, libCCAI_port_GridYield: () => 0, libCCAI_port_GridBalance: () => 1000000, libCCAI_ECO_GridMargin: 20, libCCAI_gf_EcoPendingCount: () => 0, libCCAI_gf_EcoWorkerTarget: () => 16,
    libCCAI_port_PrepStuck: [false, false], libCCAI_port_Time: () => 510, libCCAI_port_UnitCount: () => 1,
    libCCAI_port_UnitAt: () => 4, libCCAI_port_UnitType: () => 9, libCCAI_gf_EcoAfford: () => true,
    libCCAI_EcoPlaceX: 1, libCCAI_EcoPlaceY: 1,
    libCCAI_gf_EcoPlaceNearBases: () => true, libCCAI_gf_EcoBuild: () => { orders++ },
  }
  const supply = runInNewContext(galaxyFunction(economy, 'libCCAI_gf_EcoSupplyFor') + '\nlibCCAI_gf_EcoSupplyFor', scope)
  supply(1, 0)
  assert.equal(orders, 1)
  for (const [name, slot, value] of [
    ['EcoSaving', 1, 0], ['EcoOutpostUnit', 1, 0], ['EcoSupplyComing', 1, 8],
    ['EcoSupplyGrowth', 1, 12], ['EcoSaving', 1, 349],
    ['EcoMineralCapacity', 1, 0], ['ModelMaker', 40, 7], ['ModelMaker', 44, 7], ['ModelTime', 10, 22],
  ]) {
    const values = scope['libCCAI_' + name], old = values[slot]
    values[slot] = value
    supply(1, 0)
    assert.equal(orders, 1, name)
    values[slot] = old
  }
  scope.libCCAI_EcoSupplyGrowth[1] = 15
  room = 11
  supply(1, 0)
  assert.equal(orders, 1)

  // At two halls the base forecast is exactly four. Five free places
  // only trigger an order if the builder and burst budget allow it.
  Object.assign(scope, {
    libCCAI_MAKE_Build: 1, libCCAI_ROLE_Worker: 1, libCCAI_CfgCalled: [0, 0],
    libCCAI_gf_ModelIsMaker: (_p, _role, maker) => maker === 41 || maker === 42,
    libCCAI_port_Stock: () => 700,
  })
  scope.libCCAI_ModelType[13] = 0
  scope.libCCAI_ModelType[9] = 41
  scope.libCCAI_EcoSupplyRate[1] = 125
  scope.libCCAI_EcoSupplyGrowth[1] = 0
  scope.libCCAI_EcoHalls[1] = 2
  scope.libCCAI_EcoOutpostUnit[1] = 0
  room = 5
  for (const [called, wave, saving, coming, expected, airGas = false] of [
    [0, 4, 401, 0, 0, true], [0, 4, 400, 0, 1, true], [0, 4, 400, 0, 0],
    [0, 3, 400, 0, 0, true], [0, 4, 400, 8, 0, true],
    [0, 4, 101, 0, 0], [0, 4, 100, 0, 1], [0, 3, 100, 0, 0],
    [42, 2, 350, 0, 1], [43, 2, 350, 0, 0], [42, 4, 350, 8, 0],
  ]) {
    scope.libCCAI_CfgCalled[1] = called
    scope.libCCAI_EcoAirGas[1] = airGas
    scope.libCCAI_EcoSupplyWave[1] = wave
    scope.libCCAI_EcoSaving[1] = saving
    scope.libCCAI_EcoSupplyComing[1] = coming
    orders = 0
    supply(1, 0)
    assert.equal(orders, expected)
  }
})

test('a yard trains the outpost from current funds and preserves a floor for its future hall', () => {
  const commands = []
  let minerals = 299, income = 1200, gas = 25
  const scope = {
    libCCAI_ROLE_Hall: 2, libCCAI_ROLE_Supply: 3, libCCAI_ROLE_Deployed: 5, libCCAI_ModelOutpost: [0, 4],
    libCCAI_ModelType: { 13: 5 }, libCCAI_ModelCostA: { 10: 400 }, libCCAI_ModelCostB: { 10: 0 },
    libCCAI_EcoReserve: 0, libCCAI_EcoArmyWant: [0, 0], libCCAI_EcoMineralCapacity: [0, 16],
    libCCAI_EcoSaving: [0, 0], libCCAI_EcoSavingSince: [0, 0], libCCAI_EcoSavingSeen: [0, 0],
    libCCAI_EcoIncome: [0, income], libCCAI_PendingRole: Array(16).fill(0),
    libCCAI_SiteX: [50], libCCAI_SiteY: [60], libCCAI_port_Time: () => 420,
    libCCAI_port_TypeDeploysInto: () => 6, libCCAI_port_UnitCount: () => 1, libCCAI_port_UnitAt: () => 7,
    libCCAI_port_UnitType: () => 5, libCCAI_port_UnitReady: () => true, libCCAI_port_UnitMaking: () => 0,
    libCCAI_port_UnitPreparing: () => 0, libCCAI_port_UnitHolding: () => 0,
    libCCAI_port_UnitX: () => 0, libCCAI_port_UnitY: () => 0, libCCAI_port_Distance: () => 50,
    libCCAI_port_UnitBusy: () => false, libCCAI_port_MakeFind: () => 2, libCCAI_MAKE_Train: 1,
    libCCAI_port_MakeTime: () => 21, libCCAI_port_TypeCost: (_, k) => k ? 25 : 100,
    libCCAI_port_Stock: () => minerals, libCCAI_gf_EcoSpendableGas: () => gas,
    libCCAI_gf_EcoNote: () => {}, libCCAI_WHY_NoMoney: 1, MinI: Math.min,
    libCCAI_port_OrderTrainRecipe: (...args) => { commands.push(args); return true },
  }
  const send = runInNewContext(recovery + '\n' + galaxyFunction(economy, 'libCCAI_gf_EcoExpandOutpost') +
    '\nlibCCAI_gf_EcoExpandOutpost', scope)
  send(1, 0)
  assert.equal(scope.libCCAI_EcoSaving[1], 300)
  minerals = 300
  gas = 24
  send(1, 0)
  gas = 25
  scope.libCCAI_EcoIncome[1] = 0
  send(1, 0)
  assert.equal(scope.libCCAI_EcoSaving[1], 500)
  scope.libCCAI_EcoIncome[1] = income
  scope.libCCAI_EcoReserve = 1
  send(1, 0)
  assert.deepEqual(commands, [])
  minerals += 1
  send(1, 0)
  assert.deepEqual(commands, [[7, 4, 5, 2]])
  for (const method of ['UnitMaking', 'UnitPreparing', 'UnitHolding']) {
    const name = 'libCCAI_port_' + method
    scope[name] = () => 4
    scope.libCCAI_EcoSaving[1] = 0
    send(1, 0)
    assert.equal(scope.libCCAI_EcoSaving[1], 0)
    scope[name] = () => 0
  }
  scope.libCCAI_port_UnitType = () => 6
  scope.libCCAI_port_UnitReady = () => false
  scope.libCCAI_port_Distance = () => 7
  send(1, 0)
  assert.equal(scope.libCCAI_EcoSaving[1], 400)
  scope.libCCAI_port_UnitType = () => 4
  scope.libCCAI_port_UnitReady = () => true
  scope.libCCAI_EcoOutpostUnit = [0, 8]
  scope.libCCAI_EcoOutpostUntil = [0, 480]
  scope.libCCAI_port_UnitIdle = () => false
  scope.libCCAI_EcoSaving[1] = 0
  send(1, 0)
  assert.equal(scope.libCCAI_EcoSaving[1], 0)
  assert.equal(commands.length, 1)
})

test('staffing a dedicated extractor leaves mineral gathering orders in place', () => {
  const orders = []
  const scope = {
    libCCAI_ROLE_Worker: 1, libCCAI_ROLE_Extractor: 4,
    libCCAI_JOB_None: 0, libCCAI_JOB_Gather: 1, libCCAI_JOB_Build: 2, libCCAI_JOB_Away: 3,
    libCCAI_UnitJob: [1, 0], libCCAI_UnitNode: [1, 0], libCCAI_NodeWorkers: [1, 0], libCCAI_NodeStructure: [0, 3],
    libCCAI_ModelType: { 9: 1, 12: 4 }, libCCAI_EcoNode: [0, 1], libCCAI_EcoNodeCount: 2,
    libCCAI_SiteCount: 1, libCCAI_SiteOwner: [2], libCCAI_SiteDangerUntil: [0],
    libCCAI_SiteResourceSite: [1, 1], libCCAI_SiteResourceGas: [false, true],
    libCCAI_SiteResourceX: [7, 12], libCCAI_SiteResourceY: [0, 0],
    libCCAI_port_Time: () => 10, libCCAI_port_UnitCount: () => 2, libCCAI_port_UnitAt: (_p, i) => i,
    libCCAI_port_UnitType: i => [1, 5][i], libCCAI_port_UnitReady: () => true,
    libCCAI_port_UnitIdle: () => false, libCCAI_port_UnitX: () => 7, libCCAI_port_UnitY: () => 0,
    libCCAI_gf_EcoGasWorker: () => 5, libCCAI_gf_EcoNodeRoom: () => 2,
    libCCAI_gf_EcoPick: (_p, worker) => worker === 0 ? 0 : 1,
    libCCAI_port_OrderGather: (worker, node) => { orders.push([worker, node]); return true },
    libCCAI_port_UnitAimsAt: () => false,
  }
  const funcs = ['EcoGasRoomAt', 'EcoAimsAtGas', 'EcoAssign'].map(name => galaxyFunction(economy, 'libCCAI_gf_' + name))
  const assign = () => runInNewContext([...funcs, 'libCCAI_gf_EcoAssign'].join('\n'), scope)(1)
  assign()
  assert.deepEqual(orders, [[1, 1]])
  assert.deepEqual(scope.libCCAI_NodeWorkers, [1, 1])
  orders.length = 0
  scope.libCCAI_NodeWorkers[0] = 3
  assign()
  assert.deepEqual(orders, [], 'a gas-only vacancy cannot reshuffle an oversaturated mineral line')
  scope.libCCAI_NodeWorkers = [1, 0]
  scope.libCCAI_gf_EcoGasWorker = () => 0
  scope.libCCAI_port_TypeHarvestable = () => false
  scope.libCCAI_port_UnitCount = () => 1
  scope.libCCAI_gf_EcoPick = () => 1
  assign()
  assert.deepEqual(orders, [[0, 1]], 'a shared worker can still transfer from minerals to gas')
  // Counted on minerals, still going to the gas structure (unit 3 - 1): the mineral order is given again.
  orders.length = 0
  scope.libCCAI_UnitNode[0] = 1
  scope.libCCAI_NodeWorkers = [1, 0]
  scope.libCCAI_gf_EcoNodeRoom = (_p, node) => node === 0 ? 2 : 0
  scope.libCCAI_port_UnitAimsAt = (worker, target) => worker === 0 && target === 2
  assign()
  assert.deepEqual(orders, [[0, 0]])
  assert.equal(scope.libCCAI_UnitNode[0], 1)
})

function scenario({
  minerals = 400, readyHalls = 0, hallUnderway = 0, pending = 0, known = true, units = [0, 1],
  siteMinerals = [0, 500, 500, 500], seen = [25], hidden = false,
} = {}) {
  const orders = []
  const money = []
  const notes = []
  const hallSlot = 10
  const zeros = new Array(128).fill(0)
  const siteX = [5, 25, 48, 87]
  let clock = 720
  let visible = !hidden
  const scope = {
    libCCAI_ROLE_Worker: 1, libCCAI_ROLE_Hall: 2, libCCAI_ROLE_Supply: 3, libCCAI_ROLE_Extractor: 4, libCCAI_ROLE_Deployed: 5,
    libCCAI_MAKE_Build: 2, libCCAI_MAKE_Train: 1, libCCAI_JOB_None: 0, libCCAI_JOB_Gather: 1, libCCAI_JOB_Away: 3,
    libCCAI_ECO_MaxWorkers: 70, libCCAI_ECO_ClaimMoney: 450,
    libCCAI_WHY_NoSite: 7, libCCAI_WHY_NoMaker: 6, libCCAI_WHY_OrderRefused: 8,
    libCCAI_ModelType: Object.assign([...zeros], { 9: 1, [hallSlot]: 2 }),
    libCCAI_ModelTime: Object.assign([...zeros], { [hallSlot]: known ? 72 : 0 }),
    libCCAI_ModelCostA: Object.assign([...zeros], { [hallSlot]: 400 }), libCCAI_ModelCostB: [...zeros],
    libCCAI_ModelKind: Object.assign([...zeros], { [hallSlot]: 2 }), libCCAI_ModelRange: [...zeros],
    libCCAI_ModelOutpost: [...zeros],
    libCCAI_UnitJob: [...zeros], libCCAI_UnitNode: [...zeros],
    libCCAI_EcoHalls: [0, readyHalls], libCCAI_EcoHallsUnready: [0, hallUnderway],
    libCCAI_EcoBaseLimit: [0, 1], libCCAI_EcoCapacity: [0, 0],
    libCCAI_EcoMineralCapacity: [0, readyHalls > 0 ? 8 : 0],
    libCCAI_EcoWorkers: [0, units.length], libCCAI_EcoReserve: 100,
    libCCAI_EcoArmyWant: [0, 150], libCCAI_EcoRushUntil: [0, 900], libCCAI_EcoArmyFirst: [false, false],
    libCCAI_EcoSaving: [...zeros], libCCAI_EcoSavingSince: [...zeros], libCCAI_EcoSavingSeen: [...zeros],
    libCCAI_EcoLookUnit: [...zeros], libCCAI_EcoLookUntil: [...zeros],
    libCCAI_EcoExpandSite: [...zeros], libCCAI_EcoExpandRetry: [...zeros],
    libCCAI_EcoWhy: [...zeros], libCCAI_EcoRefusedBuilder: [...zeros],
    libCCAI_EcoSiteBan: [], libCCAI_EcoSiteBlocked: [], libCCAI_EcoSiteFerry: [], libCCAI_EcoSiteDepleted: [],
    libCCAI_EcoFerrySite: [...zeros], libCCAI_EcoWallWant: [...zeros], libCCAI_EcoBlockWant: [...zeros],
    libCCAI_EcoRockSince: [...zeros],
    libCCAI_EcoHallSpotX: 0, libCCAI_EcoHallSpotY: 0, libCCAI_EcoShiftedHallOrders: [...zeros],
    libCCAI_SiteCount: siteX.length, libCCAI_SiteValid: siteX.map(() => true), libCCAI_SiteOwner: [...zeros],
    libCCAI_SiteDangerUntil: [...zeros], libCCAI_SiteX: siteX, libCCAI_SiteY: [...zeros],
    libCCAI_SiteResourceCount: siteX.length, libCCAI_SiteResourceSite: [1, 2, 3, 4],
    libCCAI_SiteResourceGas: [], libCCAI_SiteResourceWall: [], libCCAI_SiteResourceX: siteX, libCCAI_SiteResourceY: [...zeros],
    libCCAI_PendingRole: [...zeros], libCCAI_PendingCarrier: [...zeros], libCCAI_PendingCostA: [...zeros],
    libCCAI_port_Time: () => clock, libCCAI_port_Stock: (_player, resource) => resource === 0 ? minerals : 0,
    libCCAI_port_SeenRefresh: () => seen.length, libCCAI_port_SeenX: i => seen[i], libCCAI_port_SeenY: () => 0,
    libCCAI_port_SeenType: () => 5, libCCAI_port_TypeAttacks: type => type === 5, libCCAI_port_TypeGathers: type => type === 1,
    libCCAI_port_ResourceAmount: node => siteMinerals[node],
    libCCAI_port_Visible: () => true,
    libCCAI_port_Distance: (x, y, a, b) => Math.hypot(x - a, y - b),
    libCCAI_port_PathCost: (x, _y, target) => target === 49 && x === 5 ? -1 : Math.abs(target - x),
    libCCAI_port_UnitType: () => 1, libCCAI_port_TypeIsStructure: () => false, libCCAI_port_UnitReady: () => true,
    libCCAI_port_UnitIdle: () => true, libCCAI_port_UnitGathering: () => false,
    libCCAI_port_UnitAlive: u => units.includes(u), libCCAI_port_UnitCount: () => units.length,
    libCCAI_port_UnitAt: (_player, i) => units[i], libCCAI_port_UnitX: uid => uid === 0 ? 5 : 9, libCCAI_port_UnitY: () => 0,
    libCCAI_gf_ModelIsMaker: (_player, role, type) => role === 2 && type === 1,
    libCCAI_gf_EcoPendingCount: () => pending, libCCAI_gf_EcoFindHallRecipe: () => false,
    libCCAI_gf_EcoRequestBuilder: () => orders.push('request-builder'), libCCAI_gf_EcoSpendableGas: () => 0,
    libCCAI_gf_EcoHallSpot: (_player, site) => {
      scope.libCCAI_EcoHallSpotX = siteX[site] + 1
      scope.libCCAI_EcoHallSpotY = 0
      return true
    },
    libCCAI_gf_EcoLook: (_player, site) => {
      if (visible) return false
      orders.push(['look', site])
      return true
    },
    libCCAI_gf_EcoBuild: (player, role, x, y, node) => {
      const maker = runInNewContext(recovery + '\nlibCCAI_gf_EcoMaker', scope)(player, role, x, y, false)
      assert.ok(maker >= 0)
      orders.push(['build', maker, role, x, y, node])
      pending += 1
      return true
    },
    libCCAI_gf_EcoNote: (_player, _role, why) => notes.push(why),
    IntToFixed: Number,
  }
  const step = runInNewContext(recovery + '\nlibCCAI_gf_EcoExpand', scope)
  const readSavings = () => money.push(scope.libCCAI_EcoSaving[1])
  return { orders, notes, money, scope, step: () => { step(1); readSavings(); clock += 1 }, reveal: () => { visible = true } }
}

test('a paid yard keeps its construction lane until placement, independently of a unit charge', () => {
  const { scope } = scenario()
  scope.libCCAI_ModelType[13] = 8
  scope.libCCAI_ModelKind[12] = 2
  const preparing = [9, 0], holding = [0, 0]
  Object.assign(scope, {
    libCCAI_gf_ModelIsMaker: () => true, libCCAI_port_UnitType: () => 8,
    libCCAI_port_TypeIsStructure: type => type === 8 || type === 9,
    libCCAI_port_UnitPreparing: u => preparing[u], libCCAI_port_UnitHolding: u => holding[u],
    libCCAI_gf_EcoPendingOf: () => false,
  })
  const select = runInNewContext(recovery + '\nlibCCAI_gf_EcoMaker', scope)
  const gas = () => select(1, 4, 5, 0, false)
  assert.equal(gas(), 1)
  holding[1] = 9
  assert.equal(gas(), -1)
  preparing[0] = 10
  assert.equal(gas(), 0)
  holding[0] = 9
  assert.equal(gas(), -1)
  assert.equal(select(1, 3, 5, 0, false), 0, 'a held supply building still needs its placement origin')
  holding[0] = 0
  assert.equal(gas(), 0)
})

test('a saturated economy trains ahead only when a free site remains eligible for expansion', () => {
  const orders = []
  let now = 1200
  const scope = {
    libCCAI_ROLE_Worker: 1, libCCAI_ECO_WorkersAim: 60, libCCAI_ECO_MaxWorkers: 70,
    libCCAI_ECO_WorkerSupply: 80, libCCAI_ECO_Ahead: 12,
    libCCAI_SiteCount: 6, libCCAI_SiteValid: [true, true, true, true, true, false],
    libCCAI_SiteOwner: [2, 0, 0, 0, 0, 0], libCCAI_SiteDangerUntil: [0, 0, 0, 1230, 0, 0],
    libCCAI_EcoSiteBan: { 66: true }, libCCAI_EcoSiteDepleted: { 65: true },
    libCCAI_EcoWallSkip: Object.assign(new Array(70).fill(0), { 68: 1230 }),
    libCCAI_EcoCapacity: [0, 18], libCCAI_EcoWorkerPlaces: [0, 24], libCCAI_EcoArmyFirst: [false, false],
    libCCAI_EcoWorkers: [0, 18], libCCAI_EcoQueued: [0, 0], libCCAI_EcoYield: [false, false],
    libCCAI_EcoArmyLane: [0, 0], libCCAI_EcoArmyLaneUntil: [0, 0],
    libCCAI_EcoStudyReview: [0, 0],
    libCCAI_EcoHoldWorkers: [false, false], libCCAI_EcoIslandSupply: [0, 0], libCCAI_EcoReserve: 0,
    libCCAI_ModelCostA: { 9: 50 }, libCCAI_ModelCostB: { 9: 0 },
    libCCAI_ModelType: { 9: 1 }, libCCAI_ModelSupply: { 9: 1 },
    libCCAI_gf_EcoWorkerWeight: () => 1, libCCAI_gf_EcoWorkerPriority: () => 100,
    libCCAI_port_Time: () => now, libCCAI_port_Stock: () => 500,
    libCCAI_port_SupplyUsed: () => 29, libCCAI_port_SupplyCap: () => 36,
    libCCAI_port_UnitCount: () => 1, libCCAI_port_UnitAt: () => 0, libCCAI_port_UnitType: () => 2,
    libCCAI_port_UnitReady: () => true, libCCAI_port_UnitBusy: () => false, libCCAI_port_TypeIsCarrier: () => false,
    libCCAI_gf_ModelIsMaker: () => true, libCCAI_gf_EcoMorphHeld: () => false, libCCAI_gf_EcoAfford: () => true,
    libCCAI_port_OrderTrain: (_producer, type) => { orders.push(type); return true },
    MaxI: Math.max, MinI: Math.min, libCCAI_EcoWorkerAim: [0, 0],
  }
  scope.libCCAI_EcoWorthCapacity = scope.libCCAI_EcoCapacity
  const { train, target } = runInNewContext(['EcoFreeSites', 'EcoAim', 'EcoWorkerTarget', 'EcoTrain']
    .map(name => galaxyFunction(economy, 'libCCAI_gf_' + name))
    .concat('({ train: libCCAI_gf_EcoTrain, target: libCCAI_gf_EcoWorkerTarget })').join('\n'), scope)
  assert.equal(target(1), 18)
  train(1)
  assert.deepEqual(orders, [])
  now = 1230
  assert.equal(target(1), 24, 'training ahead uses the available mining places after the danger and retry expire')
  scope.libCCAI_EcoArmyLane[1] = 1
  scope.libCCAI_EcoArmyLaneUntil[1] = now + 2
  train(1)
  assert.deepEqual(orders, [], 'the shared queue gives the army one turn')
  assert.equal(scope.libCCAI_EcoArmyLane[1], 0)
  scope.libCCAI_EcoStudyReview[1] = now + 3
  train(1)
  assert.deepEqual(orders, [])
  now += 3
  train(1)
  assert.deepEqual(orders, [1])
  scope.libCCAI_EcoWorkers[1] = 24
  train(1)
  assert.deepEqual(orders, [1], 'a free expansion alone does not give a worker a place to mine')
  scope.libCCAI_EcoWorkers[1] = 0
  scope.libCCAI_EcoCapacity[1] = 0
  scope.libCCAI_EcoWorkerPlaces[1] = 0
  scope.libCCAI_EcoArmyLane[1] = 1
  now = 1200
  train(1)
  assert.deepEqual(orders, [1, 1], 'the first recovery worker retains priority with no free sites')
})

test('the worker aim follows the mining places left on own and free sites, never above 60', () => {
  // Site 0 is the player's: one full line, one near its end, one mined out. Site 1 is free,
  // site 2 banned, site 3 free but not yet safe.
  const stock = [1000, 60, 0, 1500, 1500, 300, 1500, 1500]
  const scope = {
    libCCAI_ROLE_Worker: 1, libCCAI_ROLE_Hall: 2, libCCAI_ROLE_Supply: 3, libCCAI_ROLE_Extractor: 4, libCCAI_ROLE_Deployed: 5,
    libCCAI_ECO_WorkersAim: 60, libCCAI_ECO_MaxWorkers: 70, libCCAI_ECO_WorkerSupply: 80, libCCAI_ECO_Ahead: 12,
    libCCAI_ModelCostA: { 9: 50 }, libCCAI_ModelType: { 9: 1 }, libCCAI_ModelSupply: { 9: 1 }, libCCAI_ModelTime: { 9: 12 },
    libCCAI_ECO_BuildSlack: 5,
    libCCAI_SiteCount: 4, libCCAI_SiteValid: [true, true, true, true], libCCAI_SiteOwner: [2, 0, 0, 0],
    libCCAI_SiteDangerUntil: [0, 0, 0, 500], libCCAI_SiteHall: [1], libCCAI_SiteHallReady: [true],
    libCCAI_SiteResourceCount: 8, libCCAI_SiteResourceSite: [1, 1, 1, 2, 2, 2, 3, 4],
    libCCAI_SiteResourceGas: [false, false, false, false, false, true, false, false], libCCAI_SiteResourceWall: [],
    libCCAI_SiteResourceX: [], libCCAI_SiteResourceY: [], libCCAI_NodeStructure: [], libCCAI_NodeWorkers: [],
    libCCAI_EcoSiteBan: { 66: true }, libCCAI_EcoSiteDepleted: {}, libCCAI_EcoWallSkip: new Array(70).fill(0),
    libCCAI_EcoWorkers: [], libCCAI_EcoQueued: [0, 0], libCCAI_EcoHalls: [], libCCAI_EcoHallsUnready: [], libCCAI_EcoMakers: [],
    libCCAI_EcoWorkerDue: [], libCCAI_EcoSupplyComing: [], libCCAI_EcoExtractors: [], libCCAI_EcoHome: [0, 0],
    libCCAI_EcoIncomeTime: [0, 100], libCCAI_EcoCapacity: [], libCCAI_EcoMineralCapacity: [], libCCAI_EcoWorkerPlaces: [],
    libCCAI_EcoWorthCapacity: [], libCCAI_EcoWorkerAim: [], libCCAI_EcoNode: [], libCCAI_EcoNodeCount: 0,
    libCCAI_EcoArmyFirst: [false, false], libCCAI_PendingRole: new Array(16).fill(0), libCCAI_PendingUnit: [],
    libCCAI_SiteX: [0, 50, 100, 150], libCCAI_SiteY: [0, 0, 0, 0],
    libCCAI_port_Time: () => 100, libCCAI_port_UnitCount: () => 1, libCCAI_port_UnitAt: () => 0,
    libCCAI_port_UnitType: () => 2, libCCAI_port_UnitReady: () => true, libCCAI_port_UnitX: () => 0, libCCAI_port_UnitY: () => 0,
    libCCAI_port_UnitMaking: () => 0, libCCAI_port_TypeFood: () => 0,
    libCCAI_port_ResourceAmount: node => stock[node], libCCAI_port_TypeGatherers: () => 2,
    libCCAI_gf_ModelRole: (_p, type) => type, libCCAI_gf_ModelIsMaker: () => false,
    libCCAI_gf_EcoPendingSeen: () => {}, libCCAI_gf_EcoPendingOnNode: () => false,
    libCCAI_gf_EcoGasWorker: () => 0, libCCAI_gf_EcoGasRoom: () => 3, libCCAI_gf_EcoNodeUsable: () => true,
    libCCAI_gf_EcoWorkerWeight: () => 1, MaxI: Math.max, MinI: Math.min,
  }
  const { census, target } = runInNewContext(['EcoCensus', 'EcoFreeSites', 'EcoAim', 'EcoWorkerTarget']
    .map(name => galaxyFunction(economy, 'libCCAI_gf_' + name))
    .concat('({ census: libCCAI_gf_EcoCensus, target: libCCAI_gf_EcoWorkerTarget })').join('\n'), scope)
  census(1)
  assert.equal(scope.libCCAI_EcoCapacity[1], 4, 'the line near its end still has places for the workers already there')
  assert.equal(scope.libCCAI_EcoWorthCapacity[1], 2, 'only the full line repays a new worker')
  assert.equal(scope.libCCAI_EcoWorkerAim[1], 2 + 2 + 2 + 3, 'own repaying places plus the free site\'s lines and gas')
  assert.equal(target(1), 6, 'training ahead is held to the places at the own lines')
  scope.libCCAI_EcoWorkerPlaces[1] = 40
  assert.equal(target(1), 9, 'and to the aim the map allows')
  scope.libCCAI_SiteResourceCount = 3
  census(1)
  assert.equal(scope.libCCAI_EcoWorkerAim[1], 2, 'no free site: the aim falls with the own lines')
  assert.equal(target(1), 2, 'a mostly mined-out base asks for fewer workers')
  scope.libCCAI_SiteResourceCount = 8
  scope.libCCAI_port_TypeGatherers = () => 16
  scope.libCCAI_gf_EcoGasRoom = () => 16
  census(1)
  assert.equal(scope.libCCAI_EcoWorkerAim[1], 16 + 16 + 16 + 16, 'the census keeps the places the map offers')
  scope.libCCAI_EcoWorkerPlaces[1] = 100
  scope.libCCAI_EcoWorthCapacity[1] = 70
  assert.equal(target(1), 60, 'a rich map is capped at ECO_WorkersAim')
})

test('depleted gas evidence requires the original refinery, a new refinery on the other geyser and resumed income', () => {
  const dry = { 811: 960, 812: 961, 813: 2184, 814: 0, 815: 1, 816: 0, 817: 0, 818: 0, 819: 0,
    820: 160, 821: 320, 822: 320, 823: 320, 824: 1 }
  const recovered = { ...dry, 816: 1000, 817: 1570, 818: 1696, 819: 4 }
  const old = [
    { event: 'UnitInit', unitTypeName: 'Refinery', controlPlayerId: 1, unitTagIndex: 11, unitTagRecycle: 1, gameloop: 125, x: 10, y: 20 },
    { event: 'UnitDone', unitTagIndex: 11, unitTagRecycle: 1, gameloop: 690 },
  ]
  const next = [
    { event: 'UnitInit', unitTypeName: 'Refinery', controlPlayerId: 1, unitTagIndex: 15, unitTagRecycle: 1, gameloop: 1000, x: 20, y: 20 },
    { event: 'UnitDone', unitTagIndex: 15, unitTagRecycle: 1, gameloop: 1568 },
  ]
  const end = 270 * 16
  assert.equal(scoreDepletedGas({ published: dry }, old, end, true).pass, true)
  assert.equal(scoreDepletedGas({ published: dry }, [...old, ...next], end, true).pass, false)
  assert.equal(scoreDepletedGas({ published: recovered }, [...old, ...next], end).pass, true)
  assert.equal(scoreDepletedGas({ published: recovered }, [...old, next[0]], end).pass, false)
  assert.equal(scoreDepletedGas({ published: recovered }, [...old, { ...next[0], x: 10 }, next[1]], end).pass, false)
  assert.equal(scoreDepletedGas({ published: { ...recovered, 819: 0 } }, [...old, ...next], end).pass, false)
  assert.equal(scoreDepletedGas({ published: recovered }, [...old, ...next,
    { ...old[1], event: 'UnitDied', gameloop: 1800 }], end).pass, false)
})

test('expansion passes over an exhausted mineral line and never reads reserves hidden in fog', () => {
  const { scope } = scenario({ siteMinerals: [500, 0, 500, 500] })
  let scouted = false
  let restored = false
  const read = scope.libCCAI_port_ResourceAmount
  Object.assign(scope, {
    libCCAI_ECO_ClaimRange: 55,
    libCCAI_EcoClaimAt: [], libCCAI_EcoClaimOk: [], libCCAI_EcoWallSkip: [],
    libCCAI_SiteOwner: [2, 0, 0, 0],
    libCCAI_port_Visible: (_player, x) => x !== 25 || scouted,
    libCCAI_port_ResourceAmount: node => {
      assert.ok(node !== 1 || scouted, 'hidden resource amounts are private')
      return node === 1 && restored ? 200 : read(node)
    },
    libCCAI_gf_AreaAt: () => 1, libCCAI_AreaCenterX: [0, 5], libCCAI_AreaCenterY: [0, 0],
    libCCAI_gf_EcoWallNear: () => false, libCCAI_gf_EcoReaches: () => true, libCCAI_EcoCanFerry: [],
  })
  const functions = ['EcoChooseSite', 'EcoClaim'].map(name => galaxyFunction(economy, 'libCCAI_gf_' + name))
  const { choose, claim } = runInNewContext([recovery, ...functions,
    '({ choose: libCCAI_gf_EcoChooseSite, claim: libCCAI_gf_EcoClaim })'].join('\n'), scope)
  assert.equal(choose(1), 1, 'an unscouted mineral line can be explored')
  scouted = true
  assert.equal(choose(1), 2, 'a fully observed depleted mineral line is excluded')
  scouted = false
  assert.equal(choose(1), 2, 'remember the result when the area is dark')
  scope.libCCAI_EcoSiteBan[64 + 2] = true
  assert.equal(claim(1), false, 'the only nearby candidate is known to be empty')
  restored = true
  scouted = true
  assert.equal(choose(1), 1, 'a visibly restored resource line is eligible again')
})

test('an expansion already being scouted releases its worker and ferry after depletion', () => {
  const probe = scenario({ readyHalls: 1, siteMinerals: [500, 0, 500, 500] })
  const { scope } = probe
  scope.libCCAI_EcoExpandSite[1] = 2
  scope.libCCAI_EcoExpandRetry[1] = 780
  scope.libCCAI_EcoLookUnit[1] = 2
  scope.libCCAI_EcoLookUntil[1] = 780
  scope.libCCAI_UnitJob[1] = scope.libCCAI_JOB_Away
  scope.libCCAI_EcoFerrySite[1] = 2
  scope.libCCAI_EcoWallWant[1] = 1
  scope.libCCAI_EcoBlockWant[1] = 1
  probe.step()
  for (const field of ['EcoExpandSite', 'EcoExpandRetry', 'EcoLookUnit', 'EcoFerrySite', 'EcoWallWant', 'EcoBlockWant']) {
    assert.equal(scope['libCCAI_' + field][1], 0, field)
  }
  assert.equal(scope.libCCAI_UnitJob[1], scope.libCCAI_JOB_None)
})

test('an exhausted base can fund and order a new hall from a reachable free worker at the base limit', () => {
  const prepare = ({ activeMineralSlots = 0, enemy = [], gasWorker = false } = {}) => {
    const probe = scenario({ readyHalls: 1, seen: enemy })
    const { scope } = probe
    scope.libCCAI_EcoMineralCapacity[1] = activeMineralSlots
    scope.libCCAI_EcoCapacity[1] = 20
    scope.libCCAI_EcoRushUntil[1] = 0
    scope.libCCAI_EcoExpandSite[1] = 3
    scope.libCCAI_SiteOwner[0] = 2
    scope.libCCAI_gf_EcoWalled = () => false
    scope.libCCAI_WHY_SiteTaken = 10
    if (gasWorker) {
      scope.libCCAI_UnitJob[1] = scope.libCCAI_JOB_Gather
      scope.libCCAI_UnitNode[1] = 1
      scope.libCCAI_SiteResourceGas[0] = true
    }
    return probe
  }
  const dry = prepare()
  dry.step()
  assert.deepEqual(dry.orders, [['build', 1, 2, 49, 0, -1]])
  const gas = prepare({ gasWorker: true })
  gas.step()
  assert.deepEqual(gas.orders, dry.orders)
  // A dry economy takes its hall even behind the enemy.
  const behind = prepare()
  behind.scope.libCCAI_EcoArmyFirst[1] = true
  behind.step()
  assert.deepEqual(behind.orders, dry.orders)
  const live = prepare({ activeMineralSlots: 1 })
  live.step()
  assert.deepEqual(live.orders, [])
  const danger = prepare({ enemy: [48] })
  danger.step()
  assert.deepEqual(danger.orders, [])
  assert.equal(danger.scope.libCCAI_EcoExpandSite[1], 0)
})

test('a saturated economy replaces only confirmed depleted lines before the last income stops', () => {
  const prepare = ({ left = 0, visible = true, minerals = 650, seen = [], pending = 0, hallUnderway = 0 } = {}) => {
    const probe = scenario({ readyHalls: 2, siteMinerals: [left, 500, 500, 500], minerals, seen, pending, hallUnderway })
    const { scope } = probe
    scope.libCCAI_EcoBaseLimit[1] = 2
    scope.libCCAI_EcoMineralCapacity[1] = 2
    scope.libCCAI_EcoCapacity[1] = 2
    scope.libCCAI_EcoRushUntil[1] = 0
    scope.libCCAI_EcoExpandSite[1] = 3
    scope.libCCAI_SiteOwner[0] = scope.libCCAI_SiteOwner[1] = 2
    scope.libCCAI_SiteHallReady = [true, true, false, false]
    scope.libCCAI_UnitJob[1] = scope.libCCAI_JOB_Gather
    scope.libCCAI_UnitNode[1] = 2
    scope.libCCAI_ModelTime[9] = 12
    scope.libCCAI_EcoQueued = [0, 0]
    scope.libCCAI_EcoMakers = [0, 2]
    scope.libCCAI_gf_EcoWalled = () => false
    scope.libCCAI_WHY_SiteTaken = 10
    scope.libCCAI_WHY_NoMoney = 11
    scope.libCCAI_port_SeenStructure = () => false
    scope.libCCAI_port_Visible = (_player, x) => x !== 5 || visible
    if (!visible) {
      const amount = scope.libCCAI_port_ResourceAmount
      scope.libCCAI_port_ResourceAmount = node => {
        assert.notEqual(node, 0, 'no resource read in fog')
        return amount(node)
      }
    }
    return probe
  }
  const dryLine = prepare()
  dryLine.step()
  dryLine.step()
  assert.deepEqual(dryLine.orders, [['build', 1, 2, 49, 0, -1]])
  assert.equal(dryLine.scope.libCCAI_EcoBaseLimit[1], 2)
  // Behind the enemy seen: the exhausted line is still replaced, one more base is not built.
  const replacing = prepare()
  replacing.scope.libCCAI_EcoArmyFirst[1] = true
  replacing.step()
  replacing.step()
  assert.deepEqual(replacing.orders, dryLine.orders)
  for (const behind of [false, true]) {
    const another = prepare({ left: 500 })
    another.scope.libCCAI_EcoBaseLimit[1] = 3
    another.scope.libCCAI_EcoWorkers[1] = 2
    another.scope.libCCAI_EcoArmyFirst[1] = behind
    another.step()
    another.step()
    assert.equal(another.orders.length, behind ? 0 : 1, `behind ${behind}`)
  }
  const saving = prepare({ minerals: 649 })
  saving.step()
  assert.deepEqual(saving.orders, [])
  assert.deepEqual(saving.money, [400])
  for (const input of [{ left: 1 }, { visible: false }, { seen: [48] }, { pending: 1 }, { hallUnderway: 1 }]) {
    const blocked = prepare(input)
    blocked.step()
    assert.deepEqual(blocked.orders, [], JSON.stringify(input))
  }
  for (const change of [s => { s.libCCAI_EcoWorkers[1] = 1 }, s => { s.libCCAI_EcoRushUntil[1] = 800 },
    s => { s.libCCAI_ModelTime[9] = 0 }, s => { s.libCCAI_SiteHallReady[0] = false }]) {
    const blocked = prepare()
    change(blocked.scope)
    blocked.step()
    assert.deepEqual(blocked.orders, [])
  }
})

test('income restoration uses the first spending opportunity and leaves the bank reserved during scouting', () => {
  const calls = []
  const scope = {
    libCCAI_EcoActive: [false, true], libCCAI_DbgB: [0, 0, 0],
    libCCAI_EcoWorkers: [0, 4], libCCAI_EcoMineralCapacity: [0, 0], libCCAI_EcoQueued: [0, 0],
    libCCAI_EcoSaving: [0, 0], libCCAI_EcoExtractors: [0, 1],
    libCCAI_ROLE_Hall: 2, libCCAI_ROLE_Supply: 3, libCCAI_ModelProvides: { 10: 0, 11: 8 },
    libCCAI_EcoExpandSite: [0, 0], libCCAI_EcoOutpostUnit: [0, 0],
    libCCAI_port_SupplyCap: () => 15,
    libCCAI_gf_EcoMaintain: () => calls.push('maintain'),
    libCCAI_gf_EcoExpand: player => { calls.push('expand'); scope.libCCAI_EcoSaving[player] = 400 },
    libCCAI_gf_EcoSupply: () => calls.push('supply'),
    libCCAI_gf_EcoTrain: () => calls.push('workers'),
    libCCAI_gf_EcoTrainGasTakers: () => calls.push('gas workers'),
    libCCAI_gf_EcoGas: () => calls.push('gas'),
  }
  const step = runInNewContext(galaxyFunction(economy, 'libCCAI_gf_EcoStep') + '\nlibCCAI_gf_EcoStep', scope)
  step(1)
  assert.deepEqual(calls, ['maintain', 'expand'])
  calls.length = 0
  scope.libCCAI_EcoMineralCapacity[1] = 8
  step(1)
  assert.deepEqual(calls, ['maintain', 'supply', 'workers', 'gas workers', 'gas', 'expand'])
  calls.length = 0
  scope.libCCAI_EcoExpandSite[1] = 1
  scope.libCCAI_EcoOutpostUnit[1] = 42
  step(1)
  assert.deepEqual(calls, ['maintain', 'supply', 'workers', 'gas workers', 'expand', 'gas'])
  calls.length = 0
  scope.libCCAI_EcoExtractors[1] = 0
  scope.libCCAI_port_SupplyUsed = () => 10
  step(1)
  assert.deepEqual(calls, ['maintain', 'gas', 'supply', 'workers', 'gas workers', 'gas', 'expand'])
})

test('the exhausted home probe requires two distinct halls and mineral income after the new one finishes', () => {
  const dry = { 811: 512, 812: 8, 813: 400, 814: 513, 815: 1, 816: 0, 817: 0, 818: 0, 819: 0, 820: 0 }
  const rebuilt = { ...dry, 816: 560, 817: 480, 818: 640, 819: 1700, 820: 1710 }
  const starting = { event: 'UnitBorn', unitTypeName: 'CommandCenter', controlPlayerId: 1,
    unitTagIndex: 1, unitTagRecycle: 0, gameloop: 0, x: 10, y: 10 }
  const newHall = { ...starting, event: 'UnitInit', unitTagIndex: 2, gameloop: 800, x: 30, y: 40 }
  const complete = [starting, newHall, { ...newHall, event: 'UnitDone', gameloop: 1695 }]
  assert.equal(scoreExhaustedHome({ published: dry }, [starting], 3360, true).pass, true)
  assert.equal(scoreExhaustedHome({ published: rebuilt }, complete, 3360).pass, true)
  assert.equal(scoreExhaustedHome({ published: rebuilt }, [...complete, { ...starting, event: 'UnitDied', gameloop: 1980 }], 3360).pass, false)
  assert.equal(scoreExhaustedHome({ published: rebuilt }, complete.slice(0, -1), 3360).pass, false)
  assert.equal(scoreExhaustedHome({ published: { ...rebuilt, 820: 1700 } }, complete, 3360).pass, false)
})

test('the depletion probe requires a confirmed first foundation at the reported target', () => {
  const dry = { 811: 512, 812: 8, 813: 160, 814: 160, 815: 513, 816: 530, 817: 160, 818: 160, 819: 0 }
  const wet = { ...dry, 817: 480, 818: 640, 819: 7500 }
  const foundation = { event: 'UnitInit', unitTypeName: 'CommandCenter', controlPlayerId: 1,
    unitTagIndex: 12, unitTagRecycle: 0, gameloop: 600, x: 10, y: 10 }
  const elsewhere = { ...foundation, x: 30, y: 40 }
  assert.equal(scoreDepletedExpansion({ published: dry }, [foundation], 2880, true).pass, true)
  assert.equal(scoreDepletedExpansion({ published: wet }, [elsewhere], 2880).pass, true)
  assert.equal(scoreDepletedExpansion({ published: wet }, [foundation, elsewhere], 2880).pass, false)
  assert.equal(scoreDepletedExpansion({ published: { ...wet, 819: 0 } }, [elsewhere], 2880).pass, false)
})

test('the worker picks a reachable resource of the right kind even when the closer node ranks higher', () => {
  let dedicated = 0
  let workerType = 1
  let canReachNear = false
  const calls = []
  const pick = runInNewContext(galaxyFunction(economy, 'libCCAI_gf_EcoPick') + '\nlibCCAI_gf_EcoPick', {
    libCCAI_gf_EcoGasWorker: () => dedicated, libCCAI_port_UnitType: () => workerType,
    libCCAI_port_UnitX: () => 0, libCCAI_port_UnitY: () => 0,
    libCCAI_SiteCount: 2, libCCAI_SiteOwner: [2, 2], libCCAI_SiteX: [0, 30], libCCAI_SiteY: [0, 0],
    libCCAI_EcoSiteFerry: [], libCCAI_EcoNodeCount: 3, libCCAI_EcoNode: [0, 1, 2],
    libCCAI_SiteResourceSite: [1, 2, 2], libCCAI_SiteResourceGas: [false, false, true],
    libCCAI_SiteResourceX: [2, 35, 40], libCCAI_SiteResourceY: [0, 0, 0],
    libCCAI_NodeWorkers: [0, 0, 2], libCCAI_NodeStructure: [0, 0, 13],
    libCCAI_gf_EcoNodeRoom: () => 3, libCCAI_port_Distance: (x, y, a, b) => Math.hypot(x - a, y - b), FloorI: Math.floor,
    libCCAI_port_CanReachResource: (_worker, node, extractor) => {
      calls.push([node, extractor])
      return node !== 0 || canReachNear
    },
  })
  dedicated = 2
  assert.equal(pick(1, 3, 0), 1)
  assert.deepEqual(calls, [[0, -1], [1, -1]])
  canReachNear = true
  assert.equal(pick(1, 3, 0), 0)
  workerType = dedicated
  assert.equal(pick(1, 3, 0), 2)
  assert.deepEqual(calls.at(-1), [2, 12])
  dedicated = 0
  assert.equal(pick(1, 3, 0), 2, 'a worker that handles both resources keeps the gas preference')
})

test('the engine checks the interaction path to the actual extraction target', () => {
  const calls = []
  const reachable = runInNewContext(galaxyFunction(port, 'libCCAI_port_CanReachResource') +
    '\nlibCCAI_port_CanReachResource', {
    libCCAI_port_UnitBy: id => ({ 1: 'worker', 3: 'extractor' })[id] ?? null,
    libCCAI_port_Resources: ['patch', 'geyser'], libCCAI_port_ResourceTotal: 2,
    UnitIsAlive: () => true,
    UnitPathableToUnit: (worker, target) => { calls.push([worker, target]); return target === 'extractor' },
  })
  assert.equal(reachable(1, 0, -1), false)
  assert.equal(reachable(1, 1, 3), true)
  assert.equal(reachable(1, 1, 4), false)
  assert.deepEqual(calls, [['worker', 'patch'], ['worker', 'extractor']])
})

test('after losing its last hall the AI can order a replacement from a reachable idle worker', () => {
  const probe = scenario()
  probe.step()
  assert.deepEqual(probe.orders, [['build', 1, 2, 49, 0, -1]])
  assert.equal(probe.scope.libCCAI_EcoShiftedHallOrders[1], 1)
  probe.step()
  assert.equal(probe.orders.length, 1, 'the pending hall already covers the request')
})

test('recovery keeps the hall budget, waits for vision and leaves existing expansion rules in force', () => {
  const poor = scenario({ minerals: 399 })
  poor.step()
  assert.deepEqual(poor.orders, [])
  assert.deepEqual(poor.money, [400])
  const fog = scenario({ hidden: true })
  fog.step()
  assert.deepEqual(fog.orders, [['look', 2]])
  assert.deepEqual(fog.money, [400])
  fog.reveal()
  fog.step()
  assert.deepEqual(fog.orders, [['look', 2], ['build', 1, 2, 49, 0, -1]])
  for (const mode of [{ hallUnderway: 1 }, { pending: 1 }, { readyHalls: 1 }, { known: false }]) {
    const probe = scenario(mode)
    probe.step()
    assert.deepEqual(probe.orders, [])
  }
})

test('recovery avoids enemy fire, dead mineral lines and sites with no path from a surviving maker', () => {
  const unreachable = scenario({ units: [0] })
  unreachable.step()
  assert.deepEqual(unreachable.orders, [['build', 0, 2, 88, 0, -1]])
  const exhausted = scenario({ siteMinerals: [0, 0, 0, 0] })
  exhausted.step()
  exhausted.step()
  assert.deepEqual(exhausted.orders, ['request-builder'], 'retry is throttled')
  const absent = scenario({ units: [] })
  absent.step()
  assert.deepEqual(absent.orders, ['request-builder'])
})

test('a mobile hall producer deploys close enough to a safe live mineral line', () => {
  const units = [0, 1]
  const { scope } = scenario({ units })
  let now = 720
  let refuse = true
  const requests = []
  const types = [5, 5, 6]
  Object.assign(scope, {
    libCCAI_ROLE_Deployed: 5, libCCAI_WHY_NoPlace: 9,
    libCCAI_ModelMaker: { 52: 5 }, libCCAI_ModelType: { 9: 1, 10: 2, 13: 6 },
    libCCAI_EcoDeployUntil: [0, 0], libCCAI_EcoYardSite: [0, 0], libCCAI_EcoYardCarrier: [0, 0],
    libCCAI_EcoYardRetrySite: [0, 0], libCCAI_EcoYardX: [0, 0], libCCAI_EcoYardY: [0, 0],
    libCCAI_port_Time: () => now, libCCAI_port_UnitType: uid => types[uid],
    libCCAI_port_TypeDeploysInto: type => type === 5 ? 6 : 0,
    libCCAI_port_ExpansionRecipe: (yard, hall) => yard === 6 && hall === 2 ? 3 : -1,
    libCCAI_gf_EcoPlace: (_player, _role, site) => {
      scope.libCCAI_EcoPlaceX = scope.libCCAI_SiteX[site] + 1
      scope.libCCAI_EcoPlaceY = 8
      return true
    },
    libCCAI_port_ContinueCarrierAt: (player, type, x, y, uid) => {
      requests.push([player, type, x, y, uid])
      return refuse ? -1 : 1
    },
    MinF: Math.min,
  })
  const deploy = runInNewContext(recovery + '\nlibCCAI_gf_EcoDeployWithoutHome', scope)
  deploy(1)
  assert.deepEqual(requests, [[1, 5, 49, 8, 1]])
  assert.equal(scope.libCCAI_EcoYardSite[1], 0)
  refuse = false
  now += 8
  deploy(1)
  assert.deepEqual(requests.at(-1), [1, 5, 88, 8, 1], 'try another reachable site after a rejection')
  now += 8
  deploy(1)
  assert.deepEqual(requests.at(-1), [1, 5, 88, 8, 1], 'keep the approved site and mobile producer')
  assert.equal(requests.length, 3)
  now += 8
  units.push(2)
  deploy(1)
  assert.equal(requests.length, 3, 'a yard already present covers recovery')
})

test('a pinned carrier can change a stale move while ordinary carrier orders are preserved', () => {
  const orders = []
  const carriers = [{ uid: 0, active: 'move' }, { uid: 1, active: 'move' }]
  const deploy = runInNewContext(galaxyFunction(port, 'libCCAI_port_ContinueCarrierAt') + '\nlibCCAI_port_ContinueCarrierAt', {
    libCCAI_port_UnitCount: () => carriers.length, libCCAI_port_UnitAt: (_player, i) => i,
    libCCAI_port_UnitBy: i => carriers[i], libCCAI_port_UnitReady: () => true,
    libCCAI_port_TypeDeploysInto: () => 3, libCCAI_port_DeployPoint: (_player, _type, x) => x,
    libCCAI_port_TypeName: { 2: 'Carrier' }, libCCAI_port_TypeDeployHere: { 2: true },
    libCCAI_port_TypeDeployAbil: { 2: 'deploy' }, libCCAI_port_TypeMove: { 2: 'move' },
    libCCAI_port_DbgCoreSeen: 0, libCCAI_port_DbgCoreWhy: 0, c_unitQueuePropertyUsed: 0, c_unitStateUnderConstruction: 1,
    UnitGetType: () => 'Carrier', UnitGetPosition: () => 10, DistanceBetweenPoints: (x, y) => Math.abs(x - y),
    UnitTestState: () => false, UnitOrderCount: () => 1, UnitOrder: unit => unit.active,
    UnitQueueGetProperty: () => 0, libCCAI_port_WarpState: () => 0, libCCAI_port_DeployMatches: () => false,
    AbilityCommandGetAbility: id => id, OrderGetAbilityCommand: order => order, AbilityCommand: id => id,
    OrderTargetingPoint: (command, point) => ({ command, point }),
    libCCAI_port_Give: (unit, order) => { orders.push([unit.uid, order]); return true },
  })
  assert.equal(deploy(1, 2, 30, 0, -1), 0)
  assert.deepEqual(orders, [])
  assert.equal(deploy(1, 2, 30, 0, 1), 1)
  assert.deepEqual(orders, [[1, { command: 'move', point: 30 }]])
})

test('an active hall foundation prevents premature surrender while recovery is underway', () => {
  let defeat = 0
  let now = 720
  const options = {
    libCCAI_EcoWorkers: [0, 1], libCCAI_EcoHalls: [0, 0], libCCAI_EcoHallsUnready: [0, 0],
    libCCAI_sr_MostWorkers: [0, 30], libCCAI_sr_MostHalls: [0, 2], libCCAI_sr_From: 480, libCCAI_sr_Gone: [],
    libCCAI_sr_Since: [0, 620], libCCAI_sr_HallGrace: [0, 0], libCCAI_SiteCount: 0,
    libCCAI_OwnValue: [0, 0], libCCAI_FoeValue: [0, 2000],
    libCCAI_sr_ArmyLeast: 1000, libCCAI_sr_ArmyShare: 10, libCCAI_sr_Workers: 12, libCCAI_sr_WorkerShare: 25,
    libCCAI_sr_Hold: 60, libCCAI_sr_ExternalResult: false, libCCAI_ROLE_Hall: 2,
    libCCAI_ModelTime: { 10: 72 }, libCCAI_ECO_BuildSlack: 10, MaxI: Math.max,
    libCCAI_port_Time: () => now, libCCAI_gf_EcoPendingCount: () => 1,
    PlayerGroupAll: () => null, UIDisplayMessage: () => {}, c_messageAreaChat: 0, StringToText: String,
    GameOver: () => { defeat += 1 }, c_gameOverDefeat: 1,
  }
  const judge = runInNewContext(galaxyFunction(surrender, 'libCCAI_sr_Player') + '\nlibCCAI_sr_Player', options)
  judge(1)
  assert.equal(options.libCCAI_sr_Since[1], 0)
  assert.equal(options.libCCAI_sr_HallGrace[1], 802)
  options.libCCAI_gf_EcoPendingCount = () => 0
  options.libCCAI_EcoHallsUnready[1] = 1
  options.libCCAI_sr_Since[1] = 620
  judge(1)
  assert.equal(defeat, 0)
  now = 803
  options.libCCAI_sr_Since[1] = 0
  judge(1)
  now += 60
  judge(1)
  assert.equal(defeat, 1, 'an abandoned foundation cannot postpone surrender indefinitely')
})

test('the match needs the original loss, a distinct completed hall and renewed mining', () => {
  const loss = 512
  const staged = { 811: loss, 812: 8, 813: 400, 814: 160, 815: 320, 816: 0, 817: 0, 818: 0, 819: 0, 820: 0 }
  const restarted = { ...staged, 816: loss + 32, 817: 480, 818: 640, 819: 1600, 820: 1632 }
  const old = { controlPlayerId: 1, unitTypeName: 'CommandCenter', x: 10, y: 20, unitTagIndex: 1, unitTagRecycle: 0 }
  const replacement = { ...old, x: 30, y: 40, unitTagIndex: 2 }
  const baseEvents = [{ ...old, event: 'UnitBorn', gameloop: 0 }, { ...old, event: 'UnitDied', gameloop: loss }]
  const events = [...baseEvents,
    { ...replacement, event: 'UnitInit', gameloop: loss + 40 },
    { ...replacement, event: 'UnitDone', gameloop: 1594 },
  ]
  assert.equal(scoreHallRecovery({ published: staged }, baseEvents, 2880, true).pass, true)
  assert.equal(scoreHallRecovery({ published: staged }, events, 2880, true).pass, false)
  assert.equal(scoreHallRecovery({ published: restarted }, events, 2880).pass, true)
  assert.equal(scoreHallRecovery({ published: restarted }, events.slice(0, 3), 2880).pass, false)
  assert.equal(scoreHallRecovery({ published: { ...restarted, 820: 0 } }, events, 2880).pass, false)
})

test('Empire recovery ties the actual yard and refinery morphs to the surviving MCV and new core', () => {
  const loss = 800
  const staged = { 811: loss, 812: 6, 813: 1000, 814: 160, 815: 320, 816: 0, 817: 0, 818: 0, 819: 0, 820: 0 }
  const recovery = { ...staged, 816: 900, 817: 960, 818: 970, 819: 1600, 820: 1660 }
  const event = (unitTypeName, unitTagIndex, gameloop, kind = 'UnitBorn') =>
    ({ event: kind, unitTypeName, unitTagIndex, gameloop, unitTagRecycle: 0, controlPlayerId: 1, x: 10, y: 20 })
  const lossEvents = [
    event('EmpireMCV', 1, 0), event('EmpireOreRefinery', 2, 0),
    event('EmpireConstructionYard', 1, 100, 'UnitTypeChange'),
    event('EmpireMCV', 3, loss),
    event(undefined, 1, loss, 'UnitDied'), event(undefined, 2, loss, 'UnitDied'),
  ]
  const complete = [
    ...lossEvents,
    event('EmpireConstructionYard', 3, 935, 'UnitTypeChange'),
    { ...event('EmpireOreRefineryNanoCore', 4, 1110), creatorUnitTagIndex: 3, creatorUnitTagRecycle: 0 },
    event('EmpireOreRefinery', 4, 1570, 'UnitTypeChange'),
  ]
  assert.equal(scoreYardRecovery({ published: staged }, lossEvents, 3840, true).pass, true)
  assert.equal(scoreYardRecovery({ published: staged }, complete, 3840, true).pass, false)
  assert.equal(scoreYardRecovery({ published: recovery }, complete, 3840).pass, true)
  assert.equal(scoreYardRecovery({ published: recovery }, complete.slice(0, -1), 3840).pass, false)
  assert.equal(scoreYardRecovery({ published: recovery },
    complete.map(row => row.gameloop === 935 ? { ...row, unitTagIndex: 8 } : row), 3840).pass, false)
  assert.equal(scoreYardRecovery({ published: recovery },
    complete.map(row => row.gameloop === 1110 ? { ...row, creatorUnitTagIndex: 8 } : row), 3840).pass, false)
  assert.equal(scoreYardRecovery({ published: { ...recovery, 820: 0 } }, complete, 3840).pass, false)
})

test('an army structure does not pay the next base saving twice when the keep is the army\'s own', () => {
  let minerals = 550
  const scope = {
    libCCAI_ROLE_Supply: 3, libCCAI_ROLE_Hall: 2, libCCAI_EcoArmyWant: [0, 0], libCCAI_EcoMineralCapacity: [0, 16],
    libCCAI_EcoSaving: [0, 400], libCCAI_EcoSavingKeep: [0, 400], libCCAI_EcoSavingInKeep: [0, 400],
    libCCAI_PendingRole: Array(16).fill(0), libCCAI_PendingCarrier: Array(16).fill(0), libCCAI_PendingCostA: Array(16).fill(0),
    libCCAI_ModelCostA: { 15: 150 }, libCCAI_ModelCostB: { 15: 0 },
    libCCAI_port_Stock: () => minerals, libCCAI_gf_EcoSpendableGas: () => 0, MaxI: Math.max,
  }
  const afford = runInNewContext(galaxyFunction(economy, 'libCCAI_gf_EcoAfford') + '\nlibCCAI_gf_EcoAfford', scope)
  assert.equal(afford(1, 7, 400), true, 'the 400 kept by the army is the saving itself')
  minerals = 549
  assert.equal(afford(1, 7, 400), false)
  minerals = 950
  assert.equal(afford(1, 7, 0), true, 'another keep still leaves the whole saving alone')
  minerals = 549
  assert.equal(afford(1, 7, 0), false)
  scope.libCCAI_EcoSavingInKeep[1] = 100
  minerals = 850
  assert.equal(afford(1, 7, 400), true, 'only the part of the saving not in the keep is taken')
  minerals = 849
  assert.equal(afford(1, 7, 400), false)
})
