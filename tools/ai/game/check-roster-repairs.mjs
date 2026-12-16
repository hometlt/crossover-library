// Regression for the installed Hyperwar prerequisites and the Synoid
// six-position attack. Input is the sealed build-tech-targets battle export.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

const [input, output] = process.argv.slice(2)
assert.ok(input && output, 'Usage: node game/check-roster-repairs.mjs FACTS.json REPORT.json')
const bytes = readFileSync(input)
const facts = JSON.parse(bytes)
const metadata = facts.$catalog
assert.ok(metadata?.nativeCasc && metadata.battleFixtures)
const phase = JSON.parse(readFileSync(new URL('./phase-one.json', import.meta.url)))
assert.deepEqual(Object.keys(metadata.races).sort(), [...phase, 'Terr', 'Prot', 'Zerg'].sort())
const expected = {
  Human: { hbar: ['hfoo'] },
  NightElf: { ewsp: ['etol', 'emow', 'eaom'], eaom: ['earc'] },
  Orc: { opeo: ['ogre', 'otrb', 'obar'], obar: ['ogru'] },
  Undead: { uaco: ['unpl', 'uzig', 'usep', 'ugol'], usep: ['ugho'] },
}
const gates = []
const remaining = {}
for (const [race, makers] of Object.entries(expected)) {
  const { types, missingRequirements } = facts[race]
  remaining[race] = missingRequirements
  for (const [maker, products] of Object.entries(makers)) {
    const unit = types.find(t => t.id === maker)
    for (const product of products) {
      const action = unit.makes.find(m => types[m.product]?.id === product && m.technology?.requirement === product)
      assert.ok(action?.requires, maker + ' missing gate for ' + product)
      const resolved = Array.isArray(action.technology.units) &&
        !missingRequirements.some(m => m.maker === maker && m.product === product)
      gates.push({ race, maker, product, command: action.command, kind: action.kind, resolved,
        prerequisites: action.technology.units?.map(i => types[i]?.id) })
    }
  }
}
const griffon = facts.Synd.types.find(t => t.id === 'SynoidGriffon')
const attack = griffon.battle.weapons.find(w => w.id === 'Synoifbiobattery')
const paths = attack?.commonImpact?.paths ?? []
const expectedPaths = ['AR2Synoid@BioBattery', ...['Right', 'FarRight', 'FarLeft', 'TopLeft', 'TopRight']
  .map(side => 'Synoid@BioBattery' + side)]
const resolved = paths.length === expectedPaths.length && expectedPaths.every(id => paths.includes(id)) &&
  attack.commonImpact.damage === 'SynoidBioBatteryDamage' && attack.hits.length === 1 && attack.hits[0].damage > 0
const synoid = { resolved, paths, hits: attack?.hits, unsupported: griffon.battle.unsupported }
const passed = resolved && gates.every(g => g.resolved)
const report = { passed, sha256: createHash('sha256').update(bytes).digest('hex'),
  queue: metadata.sha256, graphs: metadata.races, gates, remaining, synoid }
writeFileSync(output, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' })
console.log('Hyperwar', gates.filter(g => g.resolved).length, '/', gates.length, 'Synoid positions', paths.length)
if (!passed) process.exitCode = 1
