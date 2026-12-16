import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { galaxyFunction } from './galaxy-function.mjs'

const port = readFileSync(new URL('../EnginePortSC2.galaxy', import.meta.url), 'utf8')
const code = galaxyFunction(port, 'libCCAI_port_TypeMatchup')

function check({ id, strong, weak }, targets) {
  const fields = { GlossaryStrongArray: strong, GlossaryWeakArray: weak }
  let reads = 0
  const score = runInNewContext(code + '\nlibCCAI_port_TypeMatchup', {
    libCCAI_port_TypeName: ['', id, ...targets], libCCAI_port_MatchFoe: [0, 0], libCCAI_port_MatchScore: [0, 0],
    c_gameCatalogUnit: 1, c_playerAny: 0, IntToString: String,
    CatalogFieldValueCount(_, unit, field) {
      assert.equal(unit, id)
      reads++
      return fields[field].length
    },
    CatalogFieldValueGet(_, unit, path) {
      assert.equal(unit, id)
      reads++
      const [, field, index] = /^(Glossary(?:Strong|Weak)Array)\[(\d+)\]$/u.exec(path)
      return fields[field][index]
    },
  })
  return targets.map((target, i) => {
    const expected = Number(strong.includes(target)) - Number(weak.includes(target))
    assert.equal(score(1, i + 2), expected, id + ' vs ' + target)
    const before = reads
    assert.equal(score(1, i + 2), expected)
    assert.equal(reads, before)
    return expected
  })
}

test('exact glossary paths and cache invalidation on opponent change', () => {
  assert.deepEqual(check({ id: 'Adept', strong: ['Zergling', 'Stalker', 'Marine'], weak: ['Roach', 'Zealot', 'Marauder'] },
    ['Marine', 'Marauder', 'marine', 'Stalker', 'Roach', 'Zealot', 'Zergling']), [1, -1, 0, 1, -1, -1, 1])
  assert.deepEqual(check({ id: 'A', strong: ['B'], weak: ['B', 'B'] }, ['B']), [0])
})

if (process.env.VISE_GLOSSARY_INVENTORY) test('resolved catalogue against stock opponents', () => {
  const { rows } = JSON.parse(readFileSync(process.env.VISE_GLOSSARY_INVENTORY, 'utf8'))
  const units = rows.filter(row => row.mobileAttack)
  const stock = units.filter(row => ['Terr', 'Prot', 'Zerg'].includes(row.race)).map(row => row.id)
  assert.ok(stock.length && units.length > stock.length)
  const scores = units.flatMap(row => check(row, stock))
  console.log({ types: units.length, stock: stock.length, pairs: scores.length,
    strong: scores.filter(s => s > 0).length, weak: scores.filter(s => s < 0).length })
})

if (process.env.VISE_GLOSSARY_NOD) test('Nod readback distinguishes inherited aliases', () => {
  const { rows } = JSON.parse(readFileSync(process.env.VISE_GLOSSARY_NOD, 'utf8'))
  for (const id of ['NodMilitantRocket', 'NodAwakened']) {
    const { glossary } = rows.find(row => row.id === id)
    assert.equal(glossary.evaluateAlias, 'Marine')
    assert.deepEqual(check({ id, ...glossary }, ['Marine']), [id === 'NodMilitantRocket' ? -1 : 0])
  }
})

if (process.env.VISE_GLOSSARY_TANK) test('mobile tank hint does not leak to siege mode or the inherited alias', () => {
  const { rows } = JSON.parse(readFileSync(process.env.VISE_GLOSSARY_TANK, 'utf8'))
  for (const id of ['SiegeTank', 'SiegeTankSieged']) assert.ok(rows.some(row => row.id === id && row.complete))
  for (const id of ['NodAwakened', 'GDIZoneTrooper', 'ScrinDisintegrator', 'GDISniper']) {
    const { glossary, complete } = rows.find(row => row.id === id)
    assert.ok(complete)
    assert.equal(glossary.evaluateAlias, 'Marine')
    assert.deepEqual(check({ id, ...glossary }, ['SiegeTank', 'SiegeTankSieged', 'Marine']),
      [id === 'GDISniper' ? 0 : 1, 0, id === 'ScrinDisintegrator' ? -1 : 0])
  }
})

if (process.env.VISE_GLOSSARY_TIB) test('resolved Marine hints distinguish economic losses from incomplete contact', () => {
  const { rows } = JSON.parse(readFileSync(process.env.VISE_GLOSSARY_TIB, 'utf8'))
  const weak = new Set(['GDIMissileTrooper', 'ScrinDisintegrator'])
  for (const id of [...weak, 'GDISniper', 'GDIZoneTrooper', 'ScrinBuzzers']) {
    const { glossary, complete } = rows.find(row => row.id === id)
    assert.ok(complete)
    assert.equal(glossary.evaluateAlias, 'Marine')
    assert.deepEqual(check({ id, ...glossary }, ['Marine']), [weak.has(id) ? -1 : 0])
  }
})
