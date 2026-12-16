// Input to matchup trials. A resolved attack or an authored hint is not a victory.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { raidWeaponStats } from './air-raid-outcome.mts'

const stock = ['Terr', 'Prot', 'Zerg']
const mobileAttack = t => !t.structure && t.combat?.hits > 0 && t.combat.attackCommand !== false

// Count the producer separately even when its direct resource price is zero.
export function checkExchangeOrder(maker, recipe, product, quantity) {
  const { batch, count, consumes } = recipe
  if (consumes) {
    assert.deepEqual(maker.cost, [0, 0], 'Consumed maker has a resource cost')
    assert.equal(maker.food, 0)
    assert.ok(!maker.structure && !maker.combat?.hits && recipe.keeps === false,
      'Only free noncombat makers consumed by the order')
  }
  assert.ok(Number.isSafeInteger(count) && count > 0 && quantity % count === 0 && (!batch ? count === 1 :
    batch.payUnitCost && batch.fee.every(n => n === 0) && batch.products.length === count && batch.products.every(t => t === product)),
  'Need whole ordinary paid batches')
  return { orders: quantity / count, ...(consumes && { consumedMaker: maker.id }) }
}

// The campaign export and the installed mod are separate inputs. The catalogue
// hash in a slice identifies the selection, not the stats of the deployed unit.
export function checkExchangeUnits(catalog, slice, uvdName) {
  const definitions = slice.documents.flatMap(doc => doc.definitions ?? [])
  const units = definitions.filter(d => d.kind === 'unit')
  assert.equal(new Set(slice.selected).size, 2)
  assert.equal(units.length, 2)
  const fixed = (raw, expected, label) => {
    assert.ok(Number.isFinite(expected) && Number.isFinite(Number(raw)) &&
      Math.abs(Number(raw) / 2 ** 32 - expected) <= 1 / 2 ** 32, label)
  }
  for (const id of slice.selected) {
    const matches = Object.keys(catalog.$catalog.races).flatMap(r => catalog[r].types.filter(t => t.id === id))
    assert.equal(matches.length, 1, 'Ambiguous unit ' + id)
    const [t] = matches
    const f = units.find(u => u.name === uvdName(id))?.fields
    assert.ok(f && t.battle && mobileAttack(t), 'Missing mobile attacker ' + id)
    for (const field of ['healthMax', 'healthStart', 'healthCurrent']) fixed(f[field], t.battle.life, id + ' ' + field)
    fixed(f.armor ?? 0, t.battle.armor, id + ' armor')
    fixed(f.radius, t.battle.radius, id + ' radius')
    assert.equal(Boolean(f.planes?.Air), Boolean(t.combat.flies), id + ' plane')
    const attributes = Object.keys(f.attributes ?? {}).filter(key => f.attributes[key])
    assert.deepEqual(attributes.sort(), [...t.battle.attributes].sort(), id + ' attributes')
    assert.deepEqual(f.weaponLinks, t.combat.weapons.map(w => w.id), id + ' weapon order')
    for (const weapon of t.battle.weapons) {
      const gun = definitions.find(w => w.kind === 'weapon' && w.name === uvdName(weapon.id))
      assert.ok(gun, id + ' missing ' + weapon.id)
      fixed(gun.fields.period, weapon.period, weapon.id + ' period')
      fixed(gun.fields.range, weapon.range, weapon.id + ' range')
    }
  }
}

export function matchupInventory(catalog) {
  assert.ok(catalog.$catalog?.battleFixtures && catalog.$catalog.nativeCasc)
  const races = Object.keys(catalog.$catalog.races)
  for (const id of stock) assert.ok(races.includes(id), 'Missing stock control ' + id)
  const controls = stock.flatMap(race => catalog[race].types.filter(mobileAttack).map(unit => ({ race, unit })))
  const stockIds = new Set(controls.map(c => c.unit.id))
  const rows = []
  for (const race of races) {
    const { types } = catalog[race]
    for (const [index, t] of types.entries()) {
      if (!t.id) continue
      const { strong = [], weak = [], evaluateAlias } = t.glossary ?? {}
      const hints = [...strong, ...weak]
      const issues = []
      if (strong.some(id => weak.includes(id))) issues.push('opposite-hints')
      if (new Set(strong).size < strong.length || new Set(weak).size < weak.length) issues.push('duplicate-hints')
      if (hints.includes(t.id)) issues.push('self-reference')
      const review = []
      if (t.battle?.armor < 0 || t.battle?.shieldArmor < 0) review.push('negative-armor')
      if (t.battle?.shields) review.push('shields')
      if (t.battle?.requiresOccupant) review.push('requires-occupant')
      if (t.combat?.unresolved?.length || t.battle?.unsupported?.length) review.push('partial-attack')
      if (!t.battle?.weapons?.length || !mobileAttack(t)) review.push('outside-mobile-direct')
      const recipes = types.flatMap(maker => maker.makes.filter(m => m.product === index).map(m => ({
        maker: maker.id, kind: m.kind, count: m.count, time: m.time, command: m.command,
      })))
      const against = []
      if (mobileAttack(t) && t.battle && !review.includes('negative-armor')) for (const { race: reference, unit } of controls) {
        if (unit.battle?.armor < 0 || unit.battle?.shieldArmor < 0) continue
        if (race === reference && unit.id === t.id) continue
        const forward = raidWeaponStats(t, unit), reverse = raidWeaponStats(unit, t)
        // Absent results include unsupported effects. Never treat them as immunity.
        if (forward || reverse) against.push({ reference, id: unit.id, forward, reverse })
      }
      rows.push({ race, id: t.id, mobileAttack: mobileAttack(t), cost: t.cost, food: t.food,
        strong, weak, evaluateAlias, issues, review, outsideControls: [...new Set(hints.filter(h => !stockIds.has(h)))],
        recipes, against })
    }
  }
  return { controls: controls.length, rows }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , input, output] = process.argv
  const bytes = readFileSync(input)
  const inventory = matchupInventory(JSON.parse(bytes))
  writeFileSync(output, JSON.stringify({ catalogueSha256: createHash('sha256').update(bytes).digest('hex'),
    ...inventory }) + '\n', { flag: 'wx' })
  console.log(inventory.rows.length, 'catalogue entries,', inventory.controls, 'stock controls')
}
