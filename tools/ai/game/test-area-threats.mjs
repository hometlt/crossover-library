import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { MODKIT_ROOT, modkit } from '../workspace.mjs'
import { scoreAreaDamage } from './verify-area-damage.mjs'
import { scoreAreaAim } from './verify-area-aim.mjs'

const provider = 'modkit-extensions-blizzard/starcraft2/dist/modules/data/'
const { parseCatalogXmlElements } = await import(modkit(provider + 'shared/catalog-engine/xml/index.js'))
const { createEngineCatalog } = await import(modkit(provider + 'services/catalog/engine-resolution.js'))
const root = path.join(MODKIT_ROOT, 'references', 'SC2GameData', 'mods')
const stock = ['core', 'liberty', 'swarm', 'void', 'voidmulti']
const layers = await Promise.all(stock.flatMap(mod => ['EffectData', 'BehaviorData', 'UpgradeData', 'ValidatorData', 'UnitData', 'MoverData', 'AbilData'].map(async file => {
  const member = `base.sc2data/GameData/${file}.xml`
  const text = await readFile(path.join(root, mod + '.sc2mod', member), 'utf8').catch(error => {
    if (error.code !== 'ENOENT') throw error
    return ''
  })
  return { rootId: mod, path: member, text, elements: parseCatalogXmlElements(text) }
})))
const fixture = `<Catalog>
  <CEffectLaunchMissile id="TestDelayed"><ImpactEffect value="TestSearch"/></CEffectLaunchMissile>
  <CEffectLaunchMissile id="TestSlowMissile"><AmmoUnit value="TestSlowAmmo"/><ImpactEffect value="TestSearch"/></CEffectLaunchMissile>
  <CEffectLaunchMissile id="TestCappedMissile" parent="TestSlowMissile"><AmmoLife value="5"/></CEffectLaunchMissile>
  <CEffectLaunchMissile id="TestOverrideMissile" parent="TestSlowMissile"><Movers Link="TestStartFromRest" IfRangeLTE="20"/></CEffectLaunchMissile>
  <CEffectLaunchMissile id="TestUnknownMissile" parent="TestSlowMissile"><Movers Link="TestComplexMover"/><AmmoLife value="6"/></CEffectLaunchMissile>
  <CUnit id="TestSlowAmmo"><Mover value="TestSlowMover"/></CUnit>
  <CMoverMissile id="TestSlowMover"><MotionPhases Driver="Guidance" Speed="2" MaxSpeed="2"/></CMoverMissile>
  <CMoverMissile id="TestStartFromRest"><MotionPhases Driver="Guidance" Speed="0" MaxSpeed="4" Acceleration="2"/></CMoverMissile>
  <CMoverMissile id="TestComplexMover"><MotionPhases Driver="Guidance" Speed="2"/><MotionPhases Driver="Throw" Speed="4"/></CMoverMissile>
  <CEffectEnumArea id="TestSearch">
    <SearchFilters value="Air;Ground"/>
    <AreaArray Radius="3.125" Effect="TestDamage"/>
  </CEffectEnumArea>
  <CEffectDamage id="TestDamage"><Amount value="25"/></CEffectDamage>
  <CEffectLaunchMissile id="TestSplash"><ImpactEffect value="TestSplashDamage"/></CEffectLaunchMissile>
  <CEffectDamage id="TestSplashDamage">
    <Amount value="10"/><AreaArray Radius="1.25" Fraction="1"/><AreaArray Radius="5" Fraction="0"/>
  </CEffectDamage>
  <CEffectLaunchMissile id="TestNarrowBlast"><ImpactEffect value="TestNarrowSearch"/></CEffectLaunchMissile>
  <CEffectEnumArea id="TestNarrowSearch">
    <SearchFilters value="Ground;Player,Ally"/><AreaArray Radius="0.6" Effect="TestDamage"/>
  </CEffectEnumArea>
  <CEffectDamage id="TestNarrowSplash">
    <Amount value="10"/><SearchFilters value="Air;Ground"/><AreaArray Radius="0.5" Fraction="0.5"/>
  </CEffectDamage>
  <CEffectCreatePersistent id="TestFriendlyZone">
    <PeriodicEffectArray value="TestFriendlySearch"/><PeriodicPeriodArray value="1"/><PeriodCount value="3"/>
  </CEffectCreatePersistent>
  <CEffectEnumArea id="TestFriendlySearch">
    <SearchFilters value="-;Enemy"/><AreaArray Radius="4" Effect="TestDamage"/>
  </CEffectEnumArea>
  <CEffectDamage id="TestCosmetic"><Amount value="0"/><AreaArray Radius="5" Fraction="1"/></CEffectDamage>
  <CEffectCreatePersistent id="TestCosmeticZone">
    <PeriodicEffectArray value="TestCosmetic"/><PeriodicPeriodArray value="0.5"/><PeriodCount value="4"/>
  </CEffectCreatePersistent>
  <CEffectCreatePersistent id="TestCyclicZone">
    <PeriodicEffectArray value="TestCycle"/><PeriodicPeriodArray value="0.5"/><PeriodCount value="6"/>
  </CEffectCreatePersistent>
  <CEffectCreatePersistent id="TestWaitingZone">
    <InitialDelay value="0.5"/><InitialEffect value="TestSearch"/><ExpireDelay value="0.75"/>
    <PeriodicPeriodArray value="0.25"/><PeriodicPeriodArray value="0.5"/><PeriodicPeriodArray value="0.75"/>
    <PeriodCount value="4"/>
  </CEffectCreatePersistent>
  <CEffectCreatePersistent id="FixtureNode21">
    <InitialEffect value="TestSearch"/><PeriodicEffectArray value="TestSearch"/>
    <PeriodicPeriodArray value="0.5"/><PeriodCount value="4"/>
  </CEffectCreatePersistent>
  <CEffectCreatePersistent id="FixtureNode22">
    <InitialDelay value="1.5"/><InitialEffect value="TestSearch"/>
  </CEffectCreatePersistent>
  <CEffectSet id="TestCycle"><EffectArray value="TestCycle"/><EffectArray value="TestSearch"/></CEffectSet>
  <CEffectCreatePersistent id="TestMixedTargets">
    <PeriodicEffectArray value="TestEnemyGround"/><PeriodicEffectArray value="TestAllyAir"/>
    <PeriodicEffectArray value="TestOwnedGround"/>
  </CEffectCreatePersistent>
  <CEffectEnumArea id="TestEnemyGround">
    <SearchFilters value="Ground;Player,Ally"/><AreaArray Radius="6" Effect="TestDamage"/>
  </CEffectEnumArea>
  <CEffectEnumArea id="TestAllyAir">
    <SearchFilters value="Air;Enemy,Player"/><AreaArray Radius="4" Effect="TestDamage"/>
  </CEffectEnumArea>
  <CEffectEnumArea id="TestOwnedGround">
    <SearchFilters value="Ground;Self,Enemy"/><AreaArray Radius="2" Effect="TestRestrictedDamage"/>
  </CEffectEnumArea>
  <CEffectDamage id="TestRestrictedDamage"><Amount value="10"/><ValidatorArray value="TestTargetAnd"/></CEffectDamage>
  <CValidatorCombine id="TestTargetAnd"><Type value="And"/><CombineArray value="TestCasterOnly"/>
    <CombineArray value="TestNoAllies"/></CValidatorCombine>
  <CValidatorUnitFilters id="TestCasterOnly"><WhichUnit Value="Caster"/><Filters value="Air;-"/></CValidatorUnitFilters>
  <CValidatorUnitFilters id="TestNoAllies"><Filters value="-;Ally"/></CValidatorUnitFilters>
  <CEffectCreatePersistent id="TestFilterBlocksFriend">
    <PeriodicEffectArray value="TestFilterBlocksFriendSearch"/>
  </CEffectCreatePersistent>
  <CEffectEnumArea id="TestFilterBlocksFriendSearch"><SearchFilters value="Ground;Enemy"/>
    <AreaArray Radius="8" Effect="TestSpecificallyHostile"/></CEffectEnumArea>
  <CEffectDamage id="TestSpecificallyHostile"><Amount value="10"/>
    <ValidatorArray value="TestEnemyOnly"/></CEffectDamage>
  <CValidatorUnitFilters id="TestEnemyOnly"><Filters value="Enemy;-"/></CValidatorUnitFilters>
  <CBehaviorBuff id="TestCarrier">
    <Duration value="3"/><PeriodicEffect value="TestCosmetic"/><ExpireEffect value="TestSearch"/>
  </CBehaviorBuff>
</Catalog>`
const db = createEngineCatalog([...layers, { rootId: 'fixture', path: 'Fixture.xml', text: fixture,
  elements: parseCatalogXmlElements(fixture) }])
const source = (await readFile(new URL('../tactics/Focus.galaxy', import.meta.url), 'utf8')).replaceAll('\r\n', '\n')
const classes = ['CEffectSet', 'CEffectSwitch', 'CEffectEnumArea', 'CEffectDamage', 'CEffectApplyBehavior',
  'CEffectLaunchMissile', 'CEffectCreatePersistent', 'CEffectUseCalldown', 'CBehaviorBuff',
  'CValidatorUnitFilters', 'CValidatorCombine', 'CMoverMissile']
const lookup = (catalog, id) => db.entries.get(catalog, id)?.class
const fieldValue = (catalog, id, field, data = db) => {
  const fields = data.entries.getResolved(catalog, id)
  const parts = field.match(/[^.\[\]]+/gu) ?? []
  return parts.reduce((value, key) => {
    if (Array.isArray(value) && !/^\d+$/u.test(key)) {
      return value.find(entry => entry?.index === key)?.value
    }
    return value?.[key]
  }, fields)
}

// Execute the actual bounded Galaxy traversal with SC2 catalog calls backed by ModKit's resolved data.
// The fixture uses JavaScript numbers for Galaxy fixed arithmetic and supplies only the natively read fields.
const typed = '(?:void|bool|int|fixed|string|point|unitgroup|unitfilter|unit|abilcmd|order)'
const fn = new RegExp('^' + typed + ' (libCCAI_(?:fc_Area|cs_)\\w+)\\(([^\\n]*)\\) \\{([\\s\\S]+?)^\\}', 'gmu')
const names = new Set(['AreaField', 'AreaFilterTargets', 'AreaDamageTargets', 'AreaPush', 'AreaLinks', 'AreaAnalyze',
  'AreaRead', 'AreaPersistentTime', 'AreaMissileTime']
  .map(name => 'libCCAI_fc_' + name))
function extractGalaxyFunctions(text) {
  return new Map([...text.replaceAll('\r\n', '\n').matchAll(fn)].map(([, name, args, body]) => {
    const signature = args.replace(new RegExp('\\b' + typed + ' ', 'gu'), '')
    const locals = body.replace(new RegExp('^([ \\t]+)' + typed + ' (\\w+)(?=\\s*[=;])', 'gmu'), '$1let $2')
    return [name, `function ${name}(${signature}) {${locals}}`]
  }))
}
const functions = extractGalaxyFunctions(source)
for (const name of names) assert.ok(functions.has(name))
const state = source.match(/^const int libCCAI_fc_AreaGraphLimit = \d+;\n[\s\S]+?^string\[24\] libCCAI_fc_AreaValidators;/mu)?.[0]
assert.ok(state)
const declarations = state.replaceAll('const int ', 'const ')
  .replace(new RegExp('^' + typed + '\\[(\\d+)\\] (\\w+);', 'gmu'), 'const $2 = new Array($1);')
  .replace(new RegExp('^' + typed + ' (\\w+);', 'gmu'), 'let $1;')
const analysisCode = declarations + '\n' + [...names].map(name => functions.get(name)).join('\n')
const store = new Map()
const catalogApi = {
  ...Object.fromEntries(classes.map(name => ['c_classId' + name, name])),
  c_gameCatalogBehavior: 'Behavior',
  c_gameCatalogEffect: 'Effect',
  c_gameCatalogValidator: 'Validator',
  c_gameCatalogUnit: 'Unit',
  c_gameCatalogMover: 'Mover',
  c_stringCase: true,
  CatalogEntryScope: lookup,
  CatalogEntryClass: lookup,
  CatalogEntryIsValid: (catalog, id) => lookup(catalog, id) !== undefined,
  CatalogFieldExists: () => true,
  CatalogFieldValueCount: (catalog, id, field) => fieldValue(catalog, id, field)?.length ?? 0,
  CatalogFieldValueGet: (catalog, id, field) => fieldValue(catalog, id, field) ?? '',
  CatalogFieldValueGetAsInt: (catalog, id, field) => Math.trunc(Number(fieldValue(catalog, id, field) ?? 0)),
  DataTableGetBool: (_global, key) => store.get(key) ?? false,
  DataTableGetFixed: (_global, key) => store.get(key) ?? 0,
  DataTableSetBool: (_global, key, value) => store.set(key, value),
  DataTableSetFixed: (_global, key, value) => store.set(key, value),
  StringToFixed: Number,
  StringFind: (value, search) => value.includes(search) ? value.indexOf(search) + 1 : -1,
  StringLength: value => value.length,
  StringSub: (value, start, end) => value.slice(start - 1, end),
  IntToString: String,
  IntToFixed: Number,
  MaxF: Math.max,
  MinF: Math.min,
  MinI: Math.min,
}
const areaEvaluator = api => runInNewContext(`${analysisCode}
(catalog, id, relation) => {
  libCCAI_fc_AreaRead(catalog, id, 2);
  const duration = CatalogEntryClass(catalog, id) === c_classIdCEffectCreatePersistent
    ? libCCAI_fc_AreaPersistentTime(id, 2) : 0;
  return [libCCAI_fc_AreaGround[relation], libCCAI_fc_AreaAir[relation], libCCAI_fc_AreaSameCliff[relation], duration];
}`, api)
const evaluate = areaEvaluator(catalogApi)
const classify = (catalog, id, relation = 0) => Array.from(evaluate(catalog, id, relation))

async function tiberiumCatalog(members) {
  const documents = await Promise.all(members.map(async member => {
    const url = new URL('../../../../crossover-tiberium/mods/tib-data.SC2Mod/Base.SC2Data/GameData/' + member, import.meta.url)
    const text = await readFile(url, 'utf8')
    return { rootId: 'tib-data', path: member, text, elements: parseCatalogXmlElements(text) }
  }))
  return createEngineCatalog([...layers, ...documents])
}

test('stock ladder effects resolve to carrier, persistent and pre-impact area geometry', () => {
  assert.deepEqual(classify('Behavior', 'PurificationNovaTargettedTarget'), [1.5, 0, true, 0])
  const [ground, air, , seconds] = classify('Effect', 'PsiStormPersistent')
  assert.equal(ground, 2)
  assert.equal(air, 2)
  assert.ok(Math.abs(seconds - 7.84) < 0.001)
  assert.deepEqual(classify('Effect', 'FungalGrowthLaunchMissile').slice(0, 2), [2.25, 2.25])
  assert.deepEqual(classify('Behavior', 'FungalGrowth').slice(0, 2), [0, 0])
})

test('Nod Catalyst Missile leaves no damage window for the post-detonation visual', async () => {
  const data = await tiberiumCatalog(['Nod/Abilities/NodCatalystMissile.xml'])
  const get = (catalog, id, field) => fieldValue(catalog, id, field, data)
  const evaluateNod = areaEvaluator({
    ...catalogApi,
    CatalogEntryIsValid: (catalog, id) => !!data.entries.get(catalog, id),
    CatalogEntryClass: (catalog, id) => data.entries.get(catalog, id)?.class,
    CatalogFieldValueCount: (catalog, id, field) => get(catalog, id, field)?.length ?? 0,
    CatalogFieldValueGet: (catalog, id, field) => get(catalog, id, field) ?? '',
    CatalogFieldValueGetAsInt: (catalog, id, field) => Math.trunc(Number(get(catalog, id, field) ?? 0)),
  })
  const detonation = relation => Array.from(evaluateNod('Effect', 'GhostMengskNukeDetonateCP', relation))
  assert.deepEqual(detonation(0), [1.5, 1.5, false, 1.3])
  assert.deepEqual(detonation(1).slice(0, 2), [0, 0])
  assert.deepEqual(detonation(2).slice(0, 2), [0, 0])
  assert.deepEqual(Array.from(evaluateNod('Effect', 'GhostMengskNukeCP', 0)), [1.5, 1.5, false, 2.75])
})

test('the caster uses a point between two visible enemies only when the effect can hit both safely', async () => {
  const source = await readFile(new URL('../tactics/Casters.galaxy', import.meta.url), 'utf8')
  const casters = extractGalaxyFunctions(source)
  const caster = { pos: [0, 0] }
  const distance = ([x, y], [a, b]) => Math.hypot(x - a, y - b)
  const target = (x, y, ignored = false) => ({ pos: [x, y], ignored })
  const enemy = [target(5, -1.5), target(5, 1.5)]
  const run = ({ foes = enemy, friends = [], allies = [], permitsPoint = true, knownRadius = true,
    spell = 'PsiStorm', data = db, expectedRadius = 2 } = {}) => {
    const orders = []
    const get = (catalog, id, field) => fieldValue(catalog, id, field, data)
    const inCircle = (group, { center, radius }) => group.filter(unit => distance(unit.pos, center) <= radius)
    const runCaster = runInNewContext(`
      ${['Area', 'Foes', 'AreaHits', 'AreaWorth', 'AreaBetween', 'Player'].map(name => casters.get('libCCAI_cs_' + name)).join('\n')}
      () => {
        const learned = libCCAI_cs_Area(spell, 4);
        const radius = libCCAI_cs_AreaRadius[4];
        if (!knownRadius) libCCAI_cs_AreaRadius[4] = 0;
        const scores = foes.map(foe => libCCAI_cs_AreaWorth(1, 4, foe.pos));
        libCCAI_cs_Player(1);
        return { learned, radius, scores };
      }`, {
      ...catalogApi,
      foes, knownRadius, spell, c_gameCatalogAbil: 'Abil', c_unitCountAll: 0, c_unitAllianceAlly: 1, c_playerAny: -1,
      CatalogEntryIsValid: (catalog, id) => !!data.entries.get(catalog, id),
      CatalogEntryClass: (catalog, id) => data.entries.get(catalog, id)?.class,
      CatalogFieldValueCount: (catalog, id, field) => get(catalog, id, field)?.length ?? 0,
      CatalogFieldValueGet: (catalog, id, field) => get(catalog, id, field) ?? '',
      c_targetFilterStructure: 0, c_targetFilterMissile: 1, c_targetFilterDead: 33, c_cmdStateIsAutoCast: 1,
      libCCAI_cs_Queue: [], libCCAI_cs_Crowd: 2, libCCAI_cs_Own: Number(source.match(/const int libCCAI_cs_Own = (\d+)/u)[1]), libCCAI_cs_Blast: 2.5, libCCAI_cs_Rest: 3,
      libCCAI_cs_Cast: [0, 0], libCCAI_cs_RestUntil: [0, 0], libCCAI_cs_Known: [false, true],
      libCCAI_cs_Kind: [0, 0, 0, 0, 2, 0], libCCAI_cs_Abil: [null, null, null, null, spell],
      libCCAI_cs_Range: [0, 0, 0, 0, Number(get('Abil', spell, 'Range[0]'))],
      libCCAI_cs_AreaRadius: [], libCCAI_cs_AreaFilter: [null, null, null, null, null],
      libCCAI_port_Time: () => 10, libCCAI_port_UnitCount: () => 1, libCCAI_port_UnitAt: () => 1,
      libCCAI_port_UnitExactType: () => 1, libCCAI_port_UnitReady: () => true, libCCAI_port_TypeIsStructure: () => false,
      libCCAI_port_TypeGathers: () => false, libCCAI_fm_Stock: () => false, libCCAI_port_UnitBy: () => caster,
      libCCAI_port_TacticalBusy: () => false, libCCAI_cs_Cover: () => {},
      UnitOrderCount: () => 0, UnitCheckAbilCmdState: () => false, AbilityCommand: id => id,
      UnitGetPosition: unit => unit.pos, UnitGroupCount: group => group.length, UnitGroupUnit: (group, i) => group[i - 1],
      RegionCircle: (center, radius) => ({ center, radius }), UnitFilter: () => null, UnitFilterStr: value => value,
      UnitFilterMatch: unit => !unit.ignored, UnitGroup: (_unit, _player, circle) => inCircle(friends, circle),
      UnitGetTag: unit => foes.indexOf(unit),
      UnitGroupAlliance: (_player, _alliance, circle) => inCircle(allies, circle),
      libCCAI_port_VisibleEnemies: (_player, circle) => inCircle(foes, circle),
      Point: (x, y) => [x, y], PointGetX: p => p[0], PointGetY: p => p[1], DistanceBetweenPoints: distance,
      UnitOrderIsValid: (_caster, order) => order.unit !== undefined || permitsPoint,
      OrderTargetingPoint: (cmd, pos) => { assert.equal(cmd, spell); return { pos } },
      OrderTargetingUnit: (_cmd, unit) => ({ unit }),
      libCCAI_port_TryTacticalOrder: (_uid, _caster, order) => { orders.push(order); return true },
    })
    const { learned, radius, scores } = runCaster()
    assert.equal(learned, true)
    assert.equal(radius, expectedRadius)
    return { orders, scores: Array.from(scores) }
  }
  assert.deepEqual(run(), { orders: [{ pos: [5, 0] }], scores: [0, 0] })
  assert.deepEqual(run({ friends: [target(5, 0)] }).orders, [])
  assert.deepEqual(run({ allies: [target(5, 0)] }).orders, [])
  assert.deepEqual(run({ allies: [target(5, 0, true)] }).orders, [{ pos: [5, 0] }])
  const spread = [-4, -1.5, 1.5, 4].map(y => target(5, y))
  assert.deepEqual(run({ foes: spread, allies: [target(5, -3), target(5, 3)] }).orders, [{ pos: [5, 0] }])
  assert.deepEqual(run({ friends: [target(5, 0), target(5, 0.25)] }).orders, [])
  assert.deepEqual(run({ permitsPoint: false }).orders, [])
  assert.deepEqual(run({ knownRadius: false }).orders, [])
  assert.deepEqual(run({ foes: [target(7.75, 0), target(9.75, 1)] }).orders, [], 'cannot walk to cast')
  assert.deepEqual(run({ foes: [target(5, -1.5), target(5, 1.5, true)] }).orders, [])
  const close = [target(5, -0.5), target(5, 0.5)]
  assert.deepEqual(run({ foes: close }).orders, [{ unit: close[0] }])
  const catalyst = {
    spell: 'ConfessorCatalystMissile', data: await tiberiumCatalog(['Nod/Abilities/NodCatalystMissile.xml']),
    expectedRadius: 1.5, foes: [target(11, -1.25), target(11, 1.25)],
  }
  assert.deepEqual(run(catalyst), { orders: [{ pos: [11, 0] }], scores: [0, 0] })
  assert.deepEqual(run({ ...catalyst, permitsPoint: false }).orders, [])
})

test('Brood War Storm follows the delayed core effect and the direct balance override', async () => {
  const casters = extractGalaxyFunctions(await readFile(new URL('../tactics/Casters.galaxy', import.meta.url), 'utf8'))
  const documents = []
  for (const [mod, member, radius] of [
    ['core', 'SCBW_03.Protoss/02.Gateway/03.HighTemplarSCBW.xml', 1.6875],
    ['balance', 'AbilData.xml'],
    ['balance', 'EffectData.xml', 1.625],
  ]) {
    const file = new URL('../../../../crossover-broodwar/mods/scevo-' + mod + '.SC2Mod/Base.SC2Data/GameData/' + member, import.meta.url)
    const text = await readFile(file, 'utf8')
    documents.push({ rootId: mod, path: member, text, elements: parseCatalogXmlElements(text) })
    if (!radius) continue
    const data = createEngineCatalog(documents)
    const get = (catalog, id, field) => fieldValue(catalog, id, field, data)
    const spell = 'HighTemplarSCBWPsiStorm'
    assert.equal(get('Abil', spell, 'Effect[0]'), spell + (mod === 'core' ? '@CPDelayInital' : '@CP'))
    const radii = [], filters = []
    const learn = runInNewContext(casters.get('libCCAI_cs_Area') + '\nlibCCAI_cs_Area', {
      ...catalogApi, c_gameCatalogAbil: 'Abil', c_playerAny: -1, libCCAI_cs_Queue: [],
      libCCAI_cs_AreaRadius: radii, libCCAI_cs_AreaFilter: filters, UnitFilterStr: v => v,
      CatalogEntryIsValid: (catalog, id) => !!data.entries.get(catalog, id),
      CatalogEntryClass: (catalog, id) => data.entries.get(catalog, id)?.class,
      CatalogFieldValueCount: (...args) => get(...args.slice(0, 3))?.length ?? 0,
      CatalogFieldValueGet: (...args) => get(...args.slice(0, 3)) ?? '',
    })
    assert.equal(learn(spell, 4), true)
    assert.equal(radii[4], radius)
    assert.match(filters[4], /Structure/)
  }
})

test('an unarmed enemy caster only forces cover inside a compatible spell range', async () => {
  const functions = extractGalaxyFunctions(await readFile(new URL('../tactics/Casters.galaxy', import.meta.url), 'utf8'))
  const code = ['SpellRange', 'SpellReachesUnit', 'Foes', 'Cover'].map(name => functions.get('libCCAI_cs_' + name)).join('\n')
  const probe = (distance, anchor, matches = true) => {
    const caster = { pos: [0, 0] }, enemy = { pos: [distance, 0] }, ally = { pos: [anchor, 0] }
    const moves = []
    const check = runInNewContext(code + '\nlibCCAI_cs_Cover(1, 1, caster, 1, 10); libCCAI_cs_SpellReachesUnit', {
      ...catalogApi, caster, c_unitCountAll: 0, c_planeAir: 1, c_targetFilterStructure: 0, c_targetFilterDead: 33,
      libCCAI_cs_CoverType: [false, true, false], libCCAI_UnitJob: [], libCCAI_JOB_Away: 3,
      libCCAI_ArmyMode: [], libCCAI_ARMY_Gather: 2, libCCAI_gf_ArmyOptionOf: () => 0,
      libCCAI_cs_Known: [false, true, true], libCCAI_cs_Range: { 8: 5, 9: 9, 10: 13 },
      libCCAI_cs_TargetFilter: { 8: 'ground', 9: 'ground', 10: 'air' },
      libCCAI_cs_CoverScan: 14, libCCAI_cs_CoverSearch: 8, libCCAI_cs_CoverGap: 2.5, libCCAI_cs_CoverThreat: 8,
      libCCAI_port_UnitType: id => id, libCCAI_port_TypeOf: () => 2, libCCAI_port_TypeFight: () => 0,
      libCCAI_port_VisibleEnemies: () => [enemy], libCCAI_port_UnitId: () => 2,
      libCCAI_port_UnitReady: () => true, libCCAI_port_UnitExactType: () => 2, libCCAI_port_TypeAttacks: () => true,
      libCCAI_port_PathCost: () => 3, libCCAI_port_ReadMakes: () => {}, libCCAI_port_TypeMove: { 1: 'Move' },
      libCCAI_cs_CoverMoves: [0, 0], libCCAI_port_TryTacticalOrder: (_id, _unit, pos) => { moves.push(pos); return true },
      UnitGetPosition: u => u.pos, UnitTestPlane: () => false, UnitGetType: () => 'Caster', UnitGetOwner: () => 2,
      UnitFilterMatch: (u, owner, filter) => matches && owner === 2 && u === caster && filter === 'ground',
      UnitFilter: () => null, UnitGroup: () => [ally], UnitGroupCount: g => g.length, UnitGroupUnit: (g, i) => g[i - 1],
      RegionCircle: () => null, RegionPlayableMap: () => null, RegionContainsPoint: () => true,
      Point: (x, y) => [x, y], PointGetX: p => p[0], PointGetY: p => p[1],
      DistanceBetweenPoints: (a, b) => Math.abs(a[0] - b[0]), AbilityCommand: id => id,
      OrderTargetingPoint: (_cmd, pos) => pos, UnitOrderIsValid: () => true,
    })
    assert.equal(check(2, 2, caster, distance, 1), matches && distance <= 10)
    return moves
  }
  assert.deepEqual(probe(8, -1), [[-3.5, 0]])
  assert.deepEqual(probe(8, 1), [], 'anchor still inside longer spell range')
  assert.deepEqual(probe(8, -1, false), [])
  assert.deepEqual(probe(11, -1), [])
})

test('caster learns stock and Tiberium combat spells and respects range, validity, autocast and ongoing orders', async () => {
  const fns = extractGalaxyFunctions(await readFile(new URL('../tactics/Casters.galaxy', import.meta.url), 'utf8'))
  const learn = (id, data = db) => {
    const names = [], kinds = [], ranges = [], radii = [], filters = []
    const get = (catalog, key, field) => fieldValue(catalog, key, field, data)
    const slot = runInNewContext(['Area', 'Learn'].map(name => fns.get('libCCAI_cs_' + name)).join('\n') +
      '\nlibCCAI_cs_Learn', {
      ...catalogApi, c_gameCatalogAbil: 'Abil', c_playerAny: -1, c_classIdCAbilEffectTarget: 'CAbilEffectTarget',
      c_classIdCAbilEffectInstant: 'CAbilEffectInstant', libCCAI_fm_Known: [false, true],
      libCCAI_fm_To: { 4: 0 }, libCCAI_fm_Back: { 1: '' }, libCCAI_port_TypeName: [null, id],
      libCCAI_cs_Known: [], libCCAI_cs_Abil: names, libCCAI_cs_Kind: kinds, libCCAI_cs_Range: ranges,
      libCCAI_cs_AreaRadius: radii, libCCAI_cs_Queue: [], libCCAI_cs_AreaFilter: filters, libCCAI_cs_TargetFilter: [],
      libCCAI_cs_CoverType: [], libCCAI_port_TypeFight: () => 0, UnitFilterStr: v => v,
      CatalogEntryIsValid: (catalog, key) => !!data.entries.get(catalog, key),
      CatalogEntryClass: (catalog, key) => data.entries.get(catalog, key)?.class,
      CatalogFieldValueCount: (catalog, key, field) => get(catalog, key, field)?.length ?? 0,
      CatalogFieldValueGet: (catalog, key, field) => get(catalog, key, field) ?? '',
      libCCAI_port_Flag: (cat, key, field) => Number(get(cat, key, field)) === 1,
      libCCAI_port_AbilOnCard: () => true,
    })
    slot(1)
    return names.slice(4).map((name, i) =>
      ({ name, kind: kinds[i + 4], range: ranges[i + 4], radius: radii[i + 4], filter: filters[i + 4] }))
  }
  const templar = learn('HighTemplar')
  const storm = templar.find(s => s.name === 'PsiStorm')
  assert.deepEqual([storm?.kind, storm?.range, storm?.radius], [2, 8, 2])
  assert.ok(templar.some(s => s.name === 'Feedback' && s.kind === 3))
  const infestor = learn('Infestor')
  assert.ok(infestor.some(s => s.kind === 2 && s.radius === 2.25), JSON.stringify(infestor))
  const cruiser = learn('Battlecruiser')
  const yamato = cruiser.find(s => s.name.includes('Yamato') && s.kind === 3)
  assert.ok(yamato?.range > 0, JSON.stringify(cruiser))
  assert.ok(!learn('Queen').some(s => s.name.includes('Transfusion')))
  const tibData = await tiberiumCatalog([
    'Nod/Infantry/NodAwakened.xml', 'Nod/Infantry/NodConfessor.xml', 'Nod/Abilities/NodCatalystMissile.xml',
    'GDI/Infantry/GDIGrenadier.xml',
  ])
  assert.ok(fieldValue('Unit', 'NodAwakened', 'AbilArray', tibData).some(ability => ability.Link === 'NodCyborgsEMP'))
  assert.equal(Number(fieldValue('Abil', 'NodCyborgsEMP', 'Flags[AutoCastOn]', tibData)), 1)
  assert.ok(!learn('NodAwakened', tibData).some(spell => spell.name === 'NodCyborgsEMP'))
  const grenade = learn('GDIGrenadier', tibData).find(spell => spell.name === 'GDIEMPGrenade')
  assert.deepEqual([grenade?.kind, grenade?.range, grenade?.radius], [2, 8, 1.5])
  assert.match(grenade.filter, /^Mechanical,Ground;Air,/u)
  const catalyst = learn('NodConfessor', tibData).find(spell => spell.name === 'ConfessorCatalystMissile')
  assert.deepEqual([catalyst?.kind, catalyst?.range, catalyst?.radius], [2, 12, 1.5],
    'the Catalyst Missile is a point-area calldown with delayed detonation')
  assert.match(catalyst.filter, /^Visible;Player,Ally,/u)
  const foe = (value, distance, valid = true) => ({ value, distance, valid })
  const target = foe(300, yamato.range)
  const nearby = [foe(99, 1), foe(150, 2), target, foe(500, 2, false), foe(700, yamato.range + 1)]
  const run = ({ auto = false, busy = false, ongoing = false, accept = true, visible = nearby } = {}) => {
    const cast = [0, 0], rest = [0, 0], orders = []
    const tick = runInNewContext(['Foes', 'Player'].map(n => fns.get('libCCAI_cs_' + n)).join('\n') +
      '\nlibCCAI_cs_Player', {
      c_unitCountAll: 0, c_targetFilterStructure: 0, c_cmdStateIsAutoCast: 1,
      libCCAI_port_Time: () => 12, libCCAI_port_UnitCount: () => 1, libCCAI_port_UnitAt: () => 1,
      libCCAI_port_UnitExactType: () => 1, libCCAI_port_UnitReady: () => true, libCCAI_port_TypeIsStructure: () => false,
      libCCAI_port_TypeGathers: () => false, libCCAI_fm_Stock: () => false, libCCAI_port_UnitBy: () => ({}),
      libCCAI_port_TacticalBusy: () => busy, libCCAI_cs_Cover: () => {}, libCCAI_cs_Known: [false, true],
      libCCAI_cs_Kind: { 4: yamato.kind, 5: 0 }, libCCAI_cs_Abil: { 4: yamato.name },
      libCCAI_cs_Range: { 4: yamato.range }, libCCAI_cs_Worth: 100, libCCAI_cs_Rest: 3,
      libCCAI_cs_RestUntil: rest, libCCAI_cs_Cast: cast, UnitOrderCount: () => Number(ongoing),
      UnitOrder: () => yamato.name, OrderGetAbilityCommand: v => v, AbilityCommandGetAbility: v => v,
      UnitCheckAbilCmdState: () => auto, AbilityCommand: v => v, UnitGetPosition: u => u.distance ?? 0,
      RegionCircle: (_pos, r) => r, libCCAI_port_VisibleEnemies: (_p, r) => visible.filter(u => u.distance <= r),
      UnitGroupCount: g => g.length, UnitGroupUnit: (g, i) => g[i - 1], UnitGetType: u => u.value,
      libCCAI_port_TypeOf: v => v, libCCAI_gf_ArmyValue: v => v,
      OrderTargetingUnit: (cmd, unit) => ({ cmd, unit }), OrderTargetingPoint: () => ({}),
      UnitOrderIsValid: (_u, order) => !!order.unit?.valid,
      libCCAI_port_TryTacticalOrder: (_id, _u, order) => { if (accept) orders.push(order); return accept },
    })
    tick(1)
    tick(1)
    return [orders, cast[1], rest[1]]
  }
  assert.deepEqual(run(), [[{ cmd: yamato.name, unit: target }], 1, 15])
  for (const opts of [{ auto: true }, { busy: true }, { ongoing: true }, { accept: false }, { visible: [nearby[0]] }]) {
    assert.deepEqual(run(opts), [[], 0, 0])
  }
})

test('stock Storm threatens its owner and allies, while Fungal excludes both', () => {
  for (const relation of [1, 2]) {
    assert.deepEqual(classify('Effect', 'PsiStormPersistent', relation).slice(0, 2), [2, 2])
    assert.deepEqual(classify('Effect', 'FungalGrowthLaunchMissile', relation).slice(0, 2), [0, 0])
  }
})

test('damage branches retain separate radii for opponents, the owner and allies', () => {
  const mixed = relation => classify('Effect', 'TestMixedTargets', relation).slice(0, 2)
  assert.deepEqual(mixed(1), [2, 0])
  assert.deepEqual(mixed(0), [6, 0])
  assert.deepEqual(mixed(2), [0, 4])
  assert.deepEqual(classify('Effect', 'TestFilterBlocksFriend', 1).slice(0, 2), [0, 0])
  assert.deepEqual(mixed(2), [0, 4], 'reading another effect preserves the cached ally geometry')
})

test('the live dispatcher selects the relation-specific profile and skips safe players', () => {
  const calls = []
  const tick = runInNewContext(`${functions.get('libCCAI_fc_AreaRelation')}
    ${functions.get('libCCAI_fc_AreaCollect')}
    ${functions.get('libCCAI_fc_AreaTick_Func')}
    libCCAI_fc_AreaTick_Func`, {
    libCCAI_fc_AreaEnemy: 0, libCCAI_fc_AreaOwned: 1, libCCAI_fc_AreaAlly: 2, libCCAI_fc_AreaRelations: 3,
    libCCAI_fc_AreaSlots: 2, libCCAI_fc_AreaExpires: [32, 32],
    libCCAI_fc_AreaUnits: [null, null], libCCAI_fc_AreaPoints: [10, 20],
    libCCAI_fc_AreaOwners: [1, 1], libCCAI_fc_AreaPredicted: [false, true],
    libCCAI_fc_AreaObservers: [0, (1 << 1) | (1 << 2)], libCCAI_EcoActive: [false, true, true, true],
    libCCAI_fc_AreaGroundRadius: [3, 1, 0, 0, 5, 2], libCCAI_fc_AreaAirRadius: [0, 0, 0, 0, 0, 0],
    libCCAI_fc_AreaVisibleCount: 0, libCCAI_fc_AreaVisibleSlots: [], libCCAI_fc_AreaVisibleProfiles: [],
    libCCAI_fc_AreaVisibleCentres: [], libCCAI_fc_AreaVisibleLeads: [],
    libCCAI_fc_AreaDodge: (player, uid, fighter, threat, profile) => calls.push([threat, player, profile]),
    c_targetFilterVisible: 1, c_targetFilterDead: 33, c_unitCountAll: 0, c_allianceIdPassive: 2,
    PlayerGetAlliance: (owner, _id, player) => owner === 1 && player === 2,
    UnitFilter: () => null, GameGetMissionTime: () => 1, FixedToInt: Number, MaxF: Math.max,
    VisIsVisibleForPlayer: (player, at) => player !== 2 || at !== 20,
    UnitGroup: (_unit, player) => [player], UnitGroupCount: group => group.length, UnitGroupUnit: group => group[0],
    RegionCircle: () => null, DistanceBetweenPoints: (a, b) => Math.abs(a - b), libCCAI_port_UnitId: Number,
  })
  assert.equal(tick(false, true), true)
  assert.deepEqual(calls, [[0, 1, 1], [1, 1, 4], [0, 3, 0]])
})

test('dispatch prefers an exit clear of all visible hazards and retains an escape when none is clear', () => {
  const distance = ([x, y], [a, b]) => Math.hypot(x - a, y - b)
  const first = [0, 0]
  const second = [3, -3.5]
  const orders = []
  const run = (secondGroundRadius, secondVisible = true) => {
    orders.length = 0
    const execute = runInNewContext(`
      ${['AreaRelation', 'AreaAlong', 'AreaClosest', 'AreaExitSafe', 'AreaDodgeOrder', 'AreaDodge', 'AreaCollect', 'AreaTick_Func']
        .map(name => functions.get('libCCAI_fc_' + name)).join('\n')}
      () => libCCAI_fc_AreaTick_Func(false, true)`, {
      libCCAI_fc_AreaEnemy: 0, libCCAI_fc_AreaOwned: 1, libCCAI_fc_AreaAlly: 2, libCCAI_fc_AreaRelations: 3,
      libCCAI_fc_AreaSlots: 2, libCCAI_fc_AreaExpires: [32, 32], libCCAI_fc_AreaUnits: [null, null],
      libCCAI_fc_AreaPoints: [first, second], libCCAI_fc_AreaOwners: [2, 2],
      libCCAI_fc_AreaGroundRadius: [2, 0, 0, secondGroundRadius, 0, 0],
      libCCAI_fc_AreaAirRadius: [0, 0, 0, 2, 0, 0], libCCAI_fc_AreaCliffs: [],
      libCCAI_fc_AreaPredicted: [false, false], libCCAI_EcoActive: [false, true],
      libCCAI_fc_AreaVisibleCount: 0, libCCAI_fc_AreaVisibleSlots: [], libCCAI_fc_AreaVisibleProfiles: [],
      libCCAI_fc_AreaVisibleCentres: [], libCCAI_fc_AreaVisibleLeads: [], libCCAI_port_MacroOrderTrace: [],
      c_targetFilterVisible: 1, c_targetFilterDead: 33, c_unitCountAll: 0, c_allianceIdPassive: 2,
      c_unitStateHidden: 1, c_unitStateInsideTransport: 2, c_planeAir: 1, c_unitPropRadius: 1, c_unitPropCurrent: 1,
      PlayerGetAlliance: () => false, UnitFilter: () => null, GameGetMissionTime: () => 1,
      FixedToInt: Math.trunc, IntToFixed: Number, MinF: Math.min, MaxF: Math.max,
      UnitGroup: (_unit, _player, centre) => centre === first ? [2] : [],
      UnitGroupCount: group => group.length, UnitGroupUnit: group => group[0],
      RegionCircle: centre => centre, DistanceBetweenPoints: distance,
      VisIsVisibleForPlayer: (_player, centre) => centre === first || secondVisible,
      libCCAI_port_UnitId: Number, UnitIsAlive: () => true, UnitTestState: () => false, UnitTestPlane: () => false,
      libCCAI_port_TacticalBusy: () => false, UnitGetPosition: () => [1, 0], UnitGetPropertyFixed: () => 0.25,
      libCCAI_port_UnitExactType: () => 1, libCCAI_port_UnitType: () => 1, libCCAI_port_UnitReady: () => true,
      libCCAI_port_TypeStill: () => false, libCCAI_gf_ArmyOptionOf: () => 0, libCCAI_UnitJob: [],
      libCCAI_JOB_Away: 1, libCCAI_JOB_Build: 2, libCCAI_port_MoveCommand: () => 'move',
      Point: (x, y) => [x, y], PointGetX: p => p[0], PointGetY: p => p[1],
      AngleBetweenPoints: () => 0,
      PointWithOffsetPolar: ([x, y], length, degrees) =>
        [x + length * Math.cos(degrees * Math.PI / 180), y + length * Math.sin(degrees * Math.PI / 180)],
      RegionPlayableMap: () => null, RegionContainsPoint: () => true, PointPathingPassable: () => true,
      libCCAI_port_PathCost: () => 4, OrderTargetingPoint: (_move, exit) => exit, libCCAI_port_Time: () => 1,
      libCCAI_port_TryTacticalOrder: (_uid, _fighter, exit) => { orders.push(exit); return true },
    })
    assert.equal(execute(), true)
    assert.equal(orders.length, 1)
    assert.ok(distance(orders[0], first) > 2.75)
    return orders[0]
  }

  const clear = run(2)
  assert.ok(clear[1] > 0 && distance(clear, second) > 2.75)
  assert.ok(run(0)[1] < 0, 'an air-only hazard does not affect a ground exit')
  assert.ok(run(2, false)[1] < 0, 'a hidden hazard does not affect the player')
  assert.ok(run(10)[1] < 0, 'all exits overlap, so take the first reachable exit from the primary hazard')
})

test('multiple hazards on one carrier share its motion sample and apply their own cliff limits', () => {
  const forecast = runInNewContext(`
    ${functions.get('libCCAI_fc_AreaLeadScale')}
    ${functions.get('libCCAI_fc_AreaForecast')}
    libCCAI_fc_AreaForecast`, {
    libCCAI_fc_AreaSeenUnit: Array(1024).fill(null), libCCAI_fc_AreaSeenAt: [],
    libCCAI_fc_AreaSeenTick: [], libCCAI_fc_AreaSeenLead: [], libCCAI_fc_AreaSeenCliffChanged: [],
    Point: (x, y) => [x, y], PointGetX: p => p[0], PointGetY: p => p[1],
    CliffLevel: ([x]) => Number(x >= 3), IntToFixed: Number,
    RegionPlayableMap: () => null, RegionContainsPoint: () => true,
  })
  assert.deepEqual(forecast(1, 'carrier', [1, 0], 16, false), [1, 0])
  assert.deepEqual(forecast(1, 'carrier', [2, 0], 20, true), [2, 0], 'ground threat stays on its cliff')
  assert.deepEqual(forecast(1, 'carrier', [2, 0], 20, false), [4, 0], 'air threat keeps the lead')
  assert.deepEqual(forecast(2, 'carrier', [2, 0], 20, false), [2, 0], 'another observer has no prior sample')
  assert.deepEqual(forecast(1, 'carrier', [3, 0], 24, false), [5, 0])
  assert.deepEqual(forecast(1, 'carrier', [3, 0], 24, true), [3, 0], 'ground threat requires a same-cliff history')
})

test('custom carrier and missile inherit damage geometry, including an air-only target filter', () => {
  assert.deepEqual(classify('Behavior', 'TestCarrier'), [0, 3.125, true, 0])
  assert.deepEqual(classify('Effect', 'TestDelayed'), [0, 3.125, true, 0])
  assert.deepEqual(classify('Effect', 'TestSplash'), [1.25, 1.25, false, 0])
  assert.deepEqual(classify('Effect', 'TestCyclicZone'), [0, 3.125, true, 3])
  assert.deepEqual(classify('Effect', 'TestWaitingZone'), [0, 3.125, true, 0.5])
})

test('Galaxy event handlers dispatch custom zones, delayed impacts and carriers by catalog class', () => {
  store.clear()
  const recorded = []
  const subscribed = []
  let id
  let casterVisible = false
  const dispatch = runInNewContext(`${analysisCode}
    ${['AreaEffect_Func', 'AreaBuff_Func', 'AreaEffectPoint', 'AreaRelation']
      .map(name => functions.get('libCCAI_fc_' + name)).join('\n')}
    carrier => (carrier ? libCCAI_fc_AreaBuff_Func : libCCAI_fc_AreaEffect_Func)(false, true)`, {
    ...catalogApi,
    c_effectPlayerCaster: 0, c_effectUnitCaster: 0, c_effectLocationTargetUnitOrPoint: 0,
    c_targetFilterVisible: 1, c_targetFilterDead: 33, c_playerAny: -1,
    libCCAI_EcoActive: [false, true], libCCAI_fc_AreaImpact: 'impact',
    libCCAI_fc_AreaEnemy: 0, libCCAI_fc_AreaOwned: 1, libCCAI_fc_AreaAlly: 2,
    c_allianceIdPassive: 0,
    EventPlayerEffectUsed: () => id, EventPlayerEffectUsedUnitOwner: () => 2,
    EventPlayerEffectUsedUnit: () => 'caster', EventPlayerEffectUsedPoint: () => 'point',
    EventUnit: () => 'carrier', EventUnitBehavior: () => id,
    UnitBehaviorEffectPlayer: () => 2, UnitBehaviorDuration: () => 3,
    UnitGetPosition: () => 'launch', DistanceBetweenPoints: () => 20,
    GameGetMissionTime: () => 50, FixedToInt: Math.trunc,
    PlayerGetAlliance: () => false, UnitFilter: () => null,
    libCCAI_port_EnemyVisible: () => casterVisible,
    libCCAI_fc_AreaRecord: (...args) => recorded.push(args),
    TriggerAddEventPlayerEffectUsed: (...args) => subscribed.push(args),
  })
  id = 'TestCosmeticZone'
  assert.equal(dispatch(false), true)
  id = 'FixtureNode21'
  assert.equal(dispatch(false), true)
  id = 'FixtureNode22'
  assert.equal(dispatch(false), true)
  id = 'TestWaitingZone'
  assert.equal(dispatch(false), true)
  id = 'TestDelayed'
  assert.equal(dispatch(false), true)
  casterVisible = true
  assert.equal(dispatch(false), true)
  id = 'TestSlowMissile'
  assert.equal(dispatch(false), true)
  id = 'TestNarrowBlast'
  assert.equal(dispatch(false), true)
  id = 'TestCarrier'
  assert.equal(dispatch(true), true)
  assert.deepEqual(recorded, [
    ['FixtureNode21', 2, null, 'point', 36, 0, false, '', ''],
    ['FixtureNode22', 2, null, 'point', 28, 0, false, '', ''],
    ['TestWaitingZone', 2, null, 'point', 12, 0, false, '', ''],
    ['TestDelayed', 2, null, 'point', 36, 1 << 1, true, '', 'TestSearch'],
    ['TestSlowMissile', 2, null, 'point', 164, 1 << 1, true, '', 'TestSearch'],
    ['TestNarrowBlast', 2, null, 'point', 36, 1 << 1, true, '', 'TestNarrowSearch'],
    ['TestCarrier', 2, 'carrier', null, 52, 0, false, 'TestCarrier', ''],
  ])
  assert.deepEqual(subscribed, [['impact', -1, 'TestSearch'], ['impact', -1, 'TestNarrowSearch']])
})

test('missile projections use the catalog mover, range override and ammo lifetime', () => {
  const window = runInNewContext(`${analysisCode}\n(effect, distance) => libCCAI_fc_AreaMissileTime(effect, 2, distance)`, { ...catalogApi })
  assert.equal(window('TestDelayed', 20), 2)
  assert.equal(window('TestSlowMissile', 20), 10)
  assert.equal(window('TestSlowMissile', 80), 30)
  assert.equal(window('TestCappedMissile', 20), 5)
  assert.equal(window('TestOverrideMissile', 20), 7)
  assert.equal(window('TestOverrideMissile', 24), 12)
  assert.equal(window('TestUnknownMissile', 20), 6)
  assert.equal(window('FungalGrowthLaunchMissile', 8), 2)
  assert.equal(window('FungalGrowthLaunchMissile', 48), 4)
})

test('a large search or zero-damage effect does not become a damage threat', () => {
  assert.deepEqual(classify('Effect', 'TestCosmeticZone'), [0, 0, true, 2])
  assert.deepEqual(classify('Effect', 'TestFriendlyZone'), [0, 0, true, 3])
  assert.deepEqual(classify('Effect', 'GuardianShieldPersistent').slice(0, 2), [0, 0])
})

test('positive damage radii below a map cell still count as area threats', () => {
  assert.deepEqual(classify('Effect', 'TestNarrowBlast').slice(0, 2), [0.6, 0])
  assert.deepEqual(classify('Effect', 'TestNarrowBlast', 1).slice(0, 2), [0, 0])
  assert.deepEqual(classify('Effect', 'TestNarrowSplash').slice(0, 2), [0, 0.5])
  assert.deepEqual(classify('Effect', 'TestDamage').slice(0, 2), [0, 0])
})

test('a reported impact consumes one nearby matching prediction and leaves other launches live', () => {
  const expires = [130, 150, 135, 125, 160]
  const consume = runInNewContext(`${functions.get('libCCAI_fc_AreaConsumeImpact')}
    libCCAI_fc_AreaConsumeImpact`, {
    libCCAI_fc_AreaSlots: expires.length,
    libCCAI_fc_AreaExpires: expires,
    libCCAI_fc_AreaPredicted: [true, true, true, true, false],
    libCCAI_fc_AreaOwners: [2, 2, 3, 2, 2],
    libCCAI_fc_AreaImpactIds: ['test', 'test', 'test', 'test', 'test'],
    libCCAI_fc_AreaPoints: [10, 10, 10, 15, 10],
    DistanceBetweenPoints: (a, b) => Math.abs(a - b),
  })
  assert.equal(consume('other', 2, 10, 110), false)
  assert.equal(consume('test', 2, 10, 110), true)
  assert.deepEqual(expires, [0, 150, 135, 125, 160])
  assert.equal(consume('test', 2, 10, 111), true)
  assert.deepEqual(expires, [0, 0, 135, 125, 160])
  assert.equal(consume('test', 2, 15, 126), false)
})

test('the Amphion area diagnostic requires timely movement, impact cleanup and a quiet ground control', () => {
  const published = {}
  const events = []
  function born(loop, unitTypeName, controlPlayerId, x) {
    events.push({ event: 'UnitBorn', gameloop: loop, unitTypeName, controlPlayerId, x, y: 40,
      unitTagIndex: events.length + 1, unitTagRecycle: 0 })
  }
  for (const [stage, time] of [24, 50, 76].entries()) {
    const loop = time * 16
    born(loop, stage === 2 ? 'VikingFighter' : 'Marine', 1, 30)
    born(loop, ['HighTemplar', 'Infestor', 'Marine'][stage], stage === 2 ? 1 : 2, stage === 2 ? 30 : 38)
    const values = [loop, loop + 2, loop + 4, loop + [4, 21, 36][stage],
      loop + 8, 38, stage === 1 ? 0 : loop + 25, 1, 480, 640, 1, stage ? 8 : 0]
    values.forEach((value, offset) => { published[811 + stage * 12 + offset] = value })
  }
  const score = (values, evidence = events) => scoreAreaDamage({ published: values }, evidence, 120 * 16)
  assert.equal(score(published).pass, true)
  assert.equal(score({ ...published, 827: published[826] }).phases.projectile.checks.promptResponse, false)
  assert.equal(score({ ...published, 834: -1 }).phases.projectile.checks.control, false)
  assert.equal(score({ ...published, 846: -1 }).phases.airOnly.checks.control, false)
  assert.equal(score(published, events.slice(0, 5)).phases.airOnly.status, 'incomplete')
  const friendly = { published, match: { rules: { scenario: 'C9FriendlyArea' } } }
  assert.equal(scoreAreaDamage(friendly, events, 120 * 16).phases.persistent.checks.replay, false)
  const friendlyEvents = events.map(event => event.unitTypeName === 'HighTemplar' ? { ...event, controlPlayerId: 1 } : event)
  assert.equal(scoreAreaDamage(friendly, friendlyEvents, 120 * 16).pass, true)
  const delayed = fields => scoreAreaDamage({ match: { rules: { scenario: 'C9LongFlight' } },
    published: { ...published, 826: published[825] + 64, 847: published[825] + 48, ...fields } }, events, 120 * 16)
  assert.equal(delayed({}).pass, true)
  assert.equal(delayed({ 847: 0 }).phases.projectile.checks.retainedPrediction, false)
  assert.equal(delayed({ 847: published[825] + 64 }).phases.projectile.checks.retainedPrediction, false)
  assert.equal(delayed({ 834: -1 }).phases.projectile.checks.control, false)
  const overlap = fields => scoreAreaDamage({ match: { rules: { scenario: 'C9AreaOverlap' } },
    published: { ...published, 847: 1, 848: 100, 849: published[839] + 1, ...fields } }, events, 120 * 16)
  assert.equal(overlap({}).pass, true)
  assert.equal(overlap({ 847: 0 }).phases.airOnly.status, 'incomplete')
  assert.equal(overlap({ 848: 64 }).phases.airOnly.checks.overlapExit, false)
  assert.equal(overlap({ 849: published[838] }).phases.airOnly.checks.overlapExit, false)
})

test('the staged Storm uses the actual research upgrade', async () => {
  const fixture = await readFile(new URL('./AreaDamage.galaxy', import.meta.url), 'utf8')
  const research = fixture.match(/TechTreeUpgradeAddLevel\(2, "([^"]+)", 1\)/u)?.[1]
  assert.equal(research, 'PsiStormTech')
  assert.equal(db.entries.get('Upgrade', research)?.class, 'CUpgrade')
})

test('the offensive area probe requires a native impact and damage to both replay-identified targets', () => {
  const born = 24 * 16
  const staged = { 811: born, 812: born + 2, 813: 0, 814: 0, 815: 0,
    816: 0, 817: 0, 818: 640, 819: 480, 820: 48, 821: 0 }
  const events = [
    { unitTypeName: 'HighTemplar', controlPlayerId: 1, x: 34, y: 30 },
    { unitTypeName: 'Medivac', controlPlayerId: 2, x: 40, y: 28 },
    { unitTypeName: 'Medivac', controlPlayerId: 2, x: 40, y: 31 },
  ].map((unit, index) => ({ ...unit, gameloop: born, event: 'UnitBorn', unitTagIndex: index + 1, unitTagRecycle: 0 }))
  const observed = { ...staged, 813: born + 16, 814: born + 17, 815: 2, 816: 100, 817: 100, 821: 3 }
  assert.equal(scoreAreaAim({ published: staged }, events, 60 * 16, true).pass, true)
  assert.equal(scoreAreaAim({ published: observed }, events, 60 * 16, true).pass, false)
  assert.equal(scoreAreaAim({ published: observed }, events, 60 * 16).pass, true)
  assert.equal(scoreAreaAim({ published: { ...observed, 817: 0 } }, events, 60 * 16).pass, false)
  assert.equal(scoreAreaAim({ published: { ...observed, 821: 11 } }, events, 60 * 16).pass, false)
  assert.equal(scoreAreaAim({ published: observed }, events.slice(0, 2), 60 * 16).pass, false)
})
