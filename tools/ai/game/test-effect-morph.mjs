// A structure that changes itself by an ability whose effect is a morph (the Keiron citadel): form, price, time and order.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { galaxyFunction } from './galaxy-function.mjs'
import { catalogNatives } from './port-catalog.mjs'

const port = readFileSync(new URL('../EnginePortSC2.galaxy', import.meta.url), 'utf8').replaceAll('\r\n', '\n')
const node = (name, attributes = {}, ...children) => ({ name, attributes, children })
const value = (name, text, extra = {}) => node(name, { value: text, ...extra })
const entries = [
  ['Unit', 'Citadel', node('CUnit', {}, node('AbilArray', { Link: 'Move' }), node('AbilArray', { Link: 'Charge' }), node('AbilArray', { Link: 'Raise' }))], ['Unit', 'Charged', node('CUnit', {}, node('AbilArray', { Link: 'Heal' }))],
  ['Unit', 'Tower', node('CUnit', {})],
  ['Abil', 'Move', node('CAbilMove')], ['Abil', 'Heal', node('CAbilEffectInstant')], ['Effect', 'Heal', node('CEffectModifyUnit')],
  ['Abil', 'Charge', node('CAbilEffectInstant', {}, node('Cost', {}, value('Resource', '175', { index: 'Minerals' })))], ['Effect', 'Charge', node('CEffectMorph', {}, value('MorphUnit', 'Charged'))],
  ['Abil', 'Raise', node('CAbilMorph', {}, node('InfoArray', { Unit: 'Tower' }))],
]
const catalog = new Map(entries.map(([kind, id, element]) => [kind + '/' + id, { typeId: element.name, element }]))
const names = ['', 'Citadel', 'Charged', 'Tower'], bodies = port.replace(/^\w+ libCCAI_port_\w+\([^)]*\);\n/gmu, '')
const text = name => bodies.replace(new RegExp(`^string ${name}\\(`, 'mu'), `int ${name}(`)
const natives = catalogNatives({ resolve: (kind, id) => catalog.get(kind + '/' + id) ?? null })
const s = { ...natives, libCCAI_port_TypeKnown: t => t > 0 && t < names.length, libCCAI_port_TypeName: names, libCCAI_port_TypeCost: (t, kind) => kind ? 0 : [0, 400, 575, 500][t], libCCAI_port_Flag: () => false,
  CatalogFieldValueGetAsInt: (...at) => Number(natives.CatalogFieldValueGet(...at)) || 0 }
for (const id of ['CAbilMorph', 'CAbilEffectInstant', 'CEffectMorph']) s['c_classId' + id] = id
const api = runInNewContext(['MorphEffect', 'MorphInfoCount', 'MorphInfoUnit', 'MorphAbility', 'MorphCost', 'StructureMorphTime'].map(name => galaxyFunction(text('libCCAI_port_' + name), 'libCCAI_port_' + name)).join('\n') +
  '\n({ ability: libCCAI_port_MorphAbility, cost: libCCAI_port_MorphCost, time: libCCAI_port_StructureMorphTime, count: libCCAI_port_MorphInfoCount })', s)

test('the ability, its own price and no time of its own', () => {
  assert.equal(api.ability(1, 2), 'Charge')
  assert.deepEqual([api.cost(1, 2, 0), api.cost(1, 2, 1), api.time(1, 2)], [175, 0, 0])
})
test('an effect that is no morph changes nothing, a plain morph is read as before', () => {
  assert.deepEqual([api.count('Heal'), api.count('Move'), api.count('')], [0, 0, 0])
  assert.equal(api.ability(1, 3), 'Raise')
  assert.equal(api.cost(1, 3, 0), 100)
})
