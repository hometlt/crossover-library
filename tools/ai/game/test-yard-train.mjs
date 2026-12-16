import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { resolveQueueCatalog } from './build-opening-catalog.mjs'
import { openQueueCasc, cascCatalogPackage } from './queue-casc.mjs'
import { yardTrainPreparation } from './yard-train.mjs'

if (process.env.VISE_YARD_RELEASE) test('the installed support charge releases only the paid mobile constructor', async () => {
  const dir = process.env.VISE_YARD_RELEASE
  const facts = JSON.parse(readFileSync(join(dir, 'profiles.json')))
  const prior = JSON.parse(readFileSync(join(dir, '../contact/profiles.json')))
  const data = readFileSync(facts.$catalog.input)
  assert.equal(createHash('sha256').update(data).digest('hex'), facts.$catalog.sha256)
  const queue = JSON.parse(data)
  const graph = queue.packageGraphs[facts.$catalog.races.Nod.packageGraphSha256]
  const casc = await openQueueCasc(process.env.MODKITX_SC2_ROOT, queue)
  try {
    const { resolved } = await resolveQueueCatalog(queue.runtime, graph, new Map(),
      text => /CAbil|CRequirement|CBehavior|CEffect|CValidator/u.test(text), key => cascCatalogPackage(casc.reader, key))
    const verified = []
    for (const race of Object.keys(facts.$catalog.races)) {
      const types = facts[race].types
      for (const maker of types) for (const m of maker.makes) {
        if (!m.preparation) continue
        const unit = types[m.product]
        const expected = m.preparation
        delete m.preparation
        const registration = { abilityBuildAdvanced: expected.prepare.split(',')[0], abilityTrain: m.command.ability }
        assert.equal(expected.seconds, 21)
        assert.deepEqual(unit.cost, [50, 0])
        assert.deepEqual(yardTrainPreparation(resolved, registration, m, unit), expected)
        verified.push(unit.id)
        for (const [kind, id, name, field, value] of [
          ['Effect', unit.id + '@TrainIO', 'AbilCmdIndex', 'value', '20'],
          ['Validator', unit.id + '@ConstructionInProgress', 'ChargeLink', 'value', 'Other'],
          ['Effect', unit.id + '@ResetChargeTimeStart', 'Cost', 'ChargeTimeUse', '0'],
          ['Behavior', unit.id + '@ConstructionCompleted', 'PeriodicEffect', 'value', 'Absent'],
          ['Abil', m.command.ability, 'Resource', 'value', '0'],
          ['Abil', registration.abilityBuildAdvanced, 'Resource', 'value', '1'],
        ]) {
          const original = resolved.resolve(kind, id)
          const children = structuredClone(original.element.children)
          const items = kind === 'Abil' ? children.find(n => n.name === 'InfoArray' &&
            n.attributes.index === (id === m.command.ability ? 'Train20' : 'Specialize20')).children : children
          items.find(n => n.name === name).attributes[field] = value
          const changed = { resolve: (k, key) => k === kind && key === id ?
            { typeId: original.typeId, element: { children } } : resolved.resolve(k, key) }
          assert.equal(yardTrainPreparation(changed, registration, m, unit), undefined, id + '/' + field)
        }
      }
      assert.deepEqual(facts[race], prior[race])
    }
    assert.deepEqual(verified.sort(), ['GDISurveyor', 'NodEmissary'])
  } finally { await casc.reader.close() }
})
