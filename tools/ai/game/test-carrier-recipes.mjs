import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { runInNewContext } from 'node:vm'

const [port, army] = await Promise.all(['EnginePortSC2.galaxy', 'Army.galaxy'].map(async file =>
  (await readFile(new URL('../' + file, import.meta.url), 'utf8')).replaceAll('\r\n', '\n')))
const extract = (source, name) => {
  const match = source.match(new RegExp('^(?:bool|void|int) ' + name + '\\(([^\\n]*)\\) \\{([\\s\\S]+?)^\\}', 'mu'))
  assert.ok(match, name)
  const args = match[1].replace(/\b(?:int|bool) /gu, '')
  const body = match[2].replace(/^( +)(?:int|bool) (\w+);/gmu, '$1let $2;')
  return `function ${name}(${args}) {${body}}`
}
const source = [
  extract(port, 'libCCAI_port_MakeCarrierRecipe'),
  extract(port, 'libCCAI_port_CarrierSet'),
  extract(army, 'libCCAI_gf_TechEntryOf'),
  extract(army, 'libCCAI_gf_ArmyYards'),
].join('\n')

function prepare() {
  const yard = 1
  const mobileYard = 2
  const generator = 3
  const generatorCore = 4
  const train = 1
  const build = 2
  const products = [mobileYard, generatorCore]
  const kinds = [train, train]
  const carriers = [0, 0]
  const owned = [yard]
  const requests = []
  const entries = new Map([['mobile-yard', yard], ['generator-core', generator]])
  const execute = runInNewContext(`${source}
    ({ promote: libCCAI_port_MakeCarrierRecipe, profile: libCCAI_port_CarrierSet,
      entry: libCCAI_gf_TechEntryOf, yards: libCCAI_gf_ArmyYards })`, {
    c_gameCatalogAbil: 0, c_classIdCAbilTrain: 2, libCCAI_ROLE_Deployed: 3,
    libCCAI_MAKE_Train: train, libCCAI_MAKE_Build: build,
    libCCAI_port_TypeTime: [0, 0, 0, 0, 0],
    libCCAI_port_MakeTimeOf: [30, 10], libCCAI_port_MakeRangeOf: [5, 5],
    libCCAI_port_MakeOwnerOf: [yard, yard], libCCAI_port_MakeProductOf: products,
    libCCAI_port_MakeKindOf: kinds, libCCAI_port_MakeCarrierOf: carriers,
    libCCAI_port_MakeAbil: ['yard-train', 'yard-train'],
    libCCAI_port_TypeCarrier: [false, false], libCCAI_port_MakesRead: [false, true],
    libCCAI_port_MakeFirst: [0, 0], libCCAI_port_MakeTotal: [0, 2],
    libCCAI_port_TypeName: ['', 'yard', 'mobile-yard', 'generator', 'generator-core'],
    libCCAI_ModelType: { 11: yard }, libCCAI_ModelMaker: { 44: mobileYard },
    libCCAI_port_TypeKnown: type => type > 0 && type <= generatorCore,
    libCCAI_port_DeployTarget: name => entries.has(name) ? name : '',
    libCCAI_port_TypeOf: name => entries.get(name) ?? 0,
    CatalogEntryClass: () => 2,
    libCCAI_port_UnitType: unit => unit,
    libCCAI_port_UnitAt: (_player, index) => owned[index],
    libCCAI_port_UnitReady: () => true, libCCAI_ModelQueueMaker: [0, 0], libCCAI_EcoYardFull: [0, 0],
    libCCAI_DbgYard: [0, 0, 0, 0, 0, 0, 0, 0], libCCAI_port_Time: () => 0, libCCAI_EcoExpandSite: [0, 0], libCCAI_ModelOutpost: [0, 0], libCCAI_gf_EcoOutpostCovers: () => false,
    libCCAI_port_TypeMakes: type => type === yard ? products.length : 0,
    libCCAI_port_MakeKind: (_type, index) => kinds[index],
    libCCAI_port_MakeProduct: (_type, index) => products[index],
    libCCAI_gf_EcoYardWanted: (_player, yards) => yards === 1,
    libCCAI_gf_ArmyMakeUnit: (_player, type) => {
      if (execute.entry(yard, type, train) >= 0) requests.push(type)
    },
  })
  return { ...execute, products, kinds, carriers, owned, requests, yard, mobileYard, generator, generatorCore, train, build }
}

test('automatic carrier promotion preserves the train recipe for a replacement yard', () => {
  const p = prepare()
  assert.equal(p.promote(0, p.yard, false), false)
  assert.equal(p.promote(1, p.generator, false), true)
  assert.deepEqual(p.products, [p.mobileYard, p.generator])
  assert.deepEqual(p.kinds, [p.train, p.build])
  assert.deepEqual(p.carriers, [0, p.generatorCore])
  p.yards(1, p.owned.length)
  assert.deepEqual(p.requests, [p.mobileYard])
  p.owned.push(p.mobileYard)
  p.yards(1, p.owned.length)
  assert.deepEqual(p.requests, [p.mobileYard], 'the army waits for an existing mobile yard')
})

test('an owner profile loaded after discovery makes the same distinction', () => {
  const p = prepare()
  p.profile(p.yard)
  assert.deepEqual(p.products, [p.mobileYard, p.generator])
  assert.deepEqual(p.kinds, [p.train, p.build])
  assert.deepEqual(p.carriers, [0, p.generatorCore])
  p.yards(1, p.owned.length)
  assert.deepEqual(p.requests, [p.mobileYard])
})

test('an explicit expansion can still use a mobile copy of its own hall', () => {
  const p = prepare()
  assert.equal(p.promote(0, p.yard, true), true)
  assert.deepEqual(p.products, [p.yard, p.generatorCore])
  assert.deepEqual(p.kinds, [p.build, p.train])
  assert.deepEqual(p.carriers, [p.mobileYard, 0])
})

test('another build queue is a crane unless an uncovered expansion also wants a yard', () => {
  const run = (expandSite, covered, outpost = 0) => {
    const made = []
    const tech = []
    const yards = runInNewContext(`${extract(army, 'libCCAI_gf_ArmyYards')}\nlibCCAI_gf_ArmyYards`, {
      libCCAI_ROLE_Deployed: 3, libCCAI_ROLE_Tech: 5, libCCAI_DbgYard: [0, 0, 0, 0, 0, 0, 0, 0], libCCAI_port_Time: () => 0,
      libCCAI_ModelType: { 3: 1 }, libCCAI_ModelMaker: { 12: 2 }, libCCAI_ModelQueueMaker: [9],
      libCCAI_EcoExpandSite: [expandSite], libCCAI_ModelOutpost: [outpost], libCCAI_ArmyKeep: [0],
      libCCAI_port_UnitAt: (_player, index) => [1][index],
      libCCAI_port_UnitType: unit => unit, libCCAI_port_UnitReady: () => true,
      libCCAI_gf_EcoYardWanted: () => true, libCCAI_gf_EcoOutpostCovers: () => covered,
      libCCAI_gf_EcoPendingCount: () => 0,
      libCCAI_gf_TechDo: (_player, type) => { tech.push(type) },
      libCCAI_gf_ArmyMakeUnit: (_player, type) => { made.push(type) },
    })
    yards(0, 1)
    return { made, tech }
  }
  assert.deepEqual(run(0, false), { made: [], tech: [9] }, 'no expansion: a crane')
  assert.deepEqual(run(3, true), { made: [], tech: [9] }, 'an outpost already holds the site: a crane')
  assert.deepEqual(run(3, false), { made: [2], tech: [] }, 'an uncovered expansion and no outpost: the mobile yard')
  assert.deepEqual(run(3, false, 7), { made: [], tech: [9] }, 'an outpost founds the base: a crane')
})
