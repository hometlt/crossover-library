// Verify that a glossary-only correction preserves the actual Runtime selection.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { join } from 'node:path'
import { matchupInventory } from './matchup-inventory.mjs'

const hash = data => createHash('sha256').update(data).digest('hex')
const stock = new Set(['Terr', 'Prot', 'Zerg'])
const key = t => t.race + '/' + t.id

function directTradeDirection(scenarios) {
  if (scenarios.some(s => s.unfinished || !s.noHitBySide || s.noHitBySide.some(Boolean))) return null
  if (scenarios.every(s => s.min > 0)) return 'positive'
  if (scenarios.every(s => s.max < 0)) return 'negative'
  return null
}

// Count economic outcomes, preserving each budget, valuation and distance.
// One favourable or unfinished placement cannot establish a general counter.
export function exchangeSummary(reports) {
  const groups = new Map()
  const seen = new Set()
  assert.ok(reports.length)
  for (const report of reports) {
    assert.ok(!report.visibility && !report.receipt?.acquisitionPredicate, 'Scripted visibility is diagnostic only')
    const { sides, gas, runs, wasm, catalogueSha256, sliceSha256 } = report
    assert.equal(wasm, reports[0].wasm)
    assert.equal(catalogueSha256, reports[0].catalogueSha256)
    assert.equal(report.advance, reports[0].advance, 'Different movement policies')
    assert.equal(report.intercept, reports[0].intercept, 'Different movement policies')
    assert.equal(report.pursue, reports[0].pursue, 'Different movement policies')
    if (report.pursue !== undefined) assert.ok(report.pursue === true && report.advance === true && !report.intercept)
    if (report.intercept !== undefined) assert.ok(report.intercept === true && report.advance === true)
    assert.equal(report.size, reports[0].size, 'Different arenas')
    if (report.advance !== undefined) {
      assert.equal(typeof report.advance, 'boolean')
      assert.equal(report.size, 24)
      assert.deepEqual([...new Set(runs.map(r => r.distance))].sort((a, b) => a - b),
        report.advance ? [2, 4, 5, 12] : [2, 4, 5])
    }
    assert.ok(sides.length === 2 && gas > 0 && runs.length > 0)
    const spacing = report.spacing ?? [1, 1]
    assert.ok(Array.isArray(spacing) && spacing.length === 2 && spacing.every((step, i) =>
      Number.isFinite(step) && step >= 1 && (sides[i].count - 1) * step <= (report.size ?? 24) - 2),
      'Invalid starting formation')
    const budget = sides[0].budget
    assert.ok(budget > 0 && sides.every(s => s.budget === budget && s.count * (s.minerals + gas * s.vespene) === budget))
    const pair = sides.map(s => s.id).join('/')
    const movement = report.pursue ? 'pursue' : report.intercept ? 'intercept' : report.advance ? 'centre' : 'stationary'
    const consumed = sides.map(s => s.consumedMaker ?? null)
    const group = groups.get(pair) ?? { pair, sliceSha256, advance: report.advance, movement, consumed,
      acquisition: report.acquisition, size: report.size, scenarios: [] }
    assert.deepEqual(group.acquisition, report.acquisition, 'Different acquisition for the same pair')
    assert.equal(group.sliceSha256, sliceSha256)
    assert.deepEqual(group.consumed, consumed)
    groups.set(pair, group)
    const seeds = new Set(runs.map(r => r.seed))
    assert.ok(seeds.size >= 2)
    for (const distance of new Set(runs.map(r => r.distance))) {
      const rows = runs.filter(r => r.distance === distance)
      const signature = JSON.stringify([pair, gas, budget, distance])
      assert.ok(!seen.has(signature), 'Duplicate economic scenario')
      seen.add(signature)
      assert.equal(rows.length, seeds.size * 2)
      for (const seed of seeds) for (const swapped of [false, true]) {
        assert.equal(rows.filter(r => r.seed === seed && r.swapped === swapped).length, 1, 'Missing mirrored run')
      }
      for (const r of rows) {
        if (report.advance !== undefined) {
          if (r.closest !== undefined) {
            assert.ok(report.advance && Number.isSafeInteger(r.closest.tick) && r.closest.tick > 0 && r.closest.tick <= r.tick)
            assert.ok(Number.isFinite(r.closest.centres) && r.closest.centres >= 0)
          }
          assert.ok(r.hitsReceived.length === 2 && r.hitsReceived.every(n => Number.isSafeInteger(n) && n >= 0))
          assert.equal(r.firstHit.length, 2)
          assert.ok(r.firstHit.every((tick, i) => r.hitsReceived[i] === 0 ? tick === null :
            Number.isSafeInteger(tick) && tick > 0 && tick <= r.tick), 'Invalid impact time')
          if (report.advance) {
            assert.equal(r.moved.length, 2)
            assert.ok(r.moved.every((n, i) => Number.isInteger(n) && n >= 0 && n <= sides[i].count))
            if (distance === 12) {
              assert.deepEqual(r.moved, sides.map(s => s.count))
              assert.ok(r.firstHit.some(t => t > 2) && r.firstHit.every(t => t === null || t > 2))
            }
          } else assert.equal(r.moved, undefined)
        }
        assert.equal(new Set(r.deaths.map(d => d.id)).size, r.deaths.length)
        assert.ok(r.deaths.every(d => [0, 1].includes(d.side) && d.tick > 0 && d.tick <= r.tick))
        assert.deepEqual(r.losses, sides.map((s, i) => r.deaths.filter(d => d.side === i).length))
        assert.ok(r.losses.every((n, i) => n <= sides[i].count))
        assert.equal(r.ended, sides.some((s, i) => s.count === r.losses[i]))
        assert.deepEqual(r.lost, sides.map((s, i) => [s.minerals * r.losses[i], s.vespene * r.losses[i]]))
        const [left, right] = r.lost.map(([m, g]) => m + g * gas)
        assert.equal(r.netShare, (right - left) / budget)
      }
      group.scenarios.push({ distance, gas, budget, spacing, count: sides.map(s => s.count), runs: rows.length,
        // Signed resources destroyed minus lost. Counts and orders stay fixed
        // when valuing the same trades at a different gas price.
        netResources: [0, 1].map(i => {
          const net = rows.map(r => r.lost[1][i] - r.lost[0][i])
          return [Math.min(...net), Math.max(...net)]
        }),
        ...(rows.every(r => r.closest) && {
          minCentres: Math.min(...rows.map(r => r.closest.centres)), maxCentres: Math.max(...rows.map(r => r.closest.centres)),
        }),
        ...(report.advance !== undefined && {
          // Indexed by attacker. No contact can be an acquisition or collision limitation.
          noHitBySide: sides.map((_, i) => rows.filter(r => r.hitsReceived[1 - i] === 0).length),
          favourable: rows.filter(r => r.ended && r.netShare > 0).length,
          unfavourable: rows.filter(r => r.ended && r.netShare < 0).length,
          even: rows.filter(r => r.ended && r.netShare === 0).length,
        }),
        unfinished: rows.filter(r => !r.ended).length, min: Math.min(...rows.map(r => r.netShare)),
        max: Math.max(...rows.map(r => r.netShare)) })
    }
  }
  return [...groups.values()].map(group => {
    const { scenarios } = group
    // Only a screening result. Effects and abilities still require a separate review.
    const trade = !group.consumed.some(Boolean) && group.movement === 'centre' && directTradeDirection(scenarios)
    const exchangeCandidate = trade === 'positive' ? 'strong' : trade === 'negative' ? 'weak' : null
    return { ...group, exchangeCandidate, signChanges: scenarios.some(s => s.min < 0) && scenarios.some(s => s.max > 0) }
  })
}

// Compare the same openings under different orders. Never pool their outcomes
// into a single win rate that could hide a reversal at contact.
export function compareContact(reports, catalog) {
  const policies = new Map()
  for (const r of reports) {
    assert.ok(r.advance && r.wasm && r.sliceSha256 && r.catalogueSha256)
    const mode = r.pursue ? 'pursue' : r.intercept ? 'intercept' : 'centre'
    if (!policies.has(mode)) policies.set(mode, [])
    policies.get(mode).push(r)
  }
  assert.ok(policies.has('centre') && policies.has('pursue'), 'Need centre and pursuit')
  const openings = rows => rows.map(r => ({
    wasm: r.wasm, catalog: r.catalogueSha256, slice: r.sliceSha256, sides: r.sides, gas: r.gas, acquisition: r.acquisition,
    spacing: r.spacing ?? [1, 1],
    receipt: r.receipt,
    starts: r.runs.map(run => JSON.stringify([run.seed, run.swapped, run.distance])).sort(),
  })).sort((a, b) => a.slice.localeCompare(b.slice) || a.gas - b.gas || a.sides[0].budget - b.sides[0].budget)
  const reference = openings(policies.get('centre'))
  const byPair = new Map()
  for (const rows of policies.values()) {
    assert.deepEqual(openings(rows), reference, 'Different openings across movement policies')
    for (const group of exchangeSummary(rows)) {
      if (!byPair.has(group.pair)) byPair.set(group.pair, [])
      byPair.get(group.pair).push(group)
    }
  }
  return [...byPair].map(([pair, groups]) => {
    const scenarios = groups.flatMap(g => g.scenarios.map(s => ({ ...s, movement: g.movement })))
    const signChanges = scenarios.some(s => s.min < 0) && scenarios.some(s => s.max > 0)
    const directTrade = directTradeDirection(scenarios)
    const candidate = groups.find(g => g.movement === 'centre').exchangeCandidate
    const ids = pair.split('/')
    const bodies = ids.map(id => {
      const matches = Object.keys(catalog.$catalog.races).flatMap(r => catalog[r].types.filter(t => t.id === id))
      assert.equal(matches.length, 1, 'Missing or ambiguous unit ' + id)
      return matches[0].battle
    })
    const gaps = bodies.flatMap(({ unsupported, weapons }, i) => {
      const id = ids[i]
      return [
        ...unsupported.map(w => ({ unit: id, weapon: w.id, reason: w.reason })),
        ...weapons.flatMap(w => (w.absentDefaultValidators ?? []).map(v => ({ unit: id, weapon: w.id, ...v }))),
      ]
    })
    const receipts = reference.filter(r => r.slice === groups[0].sliceSha256).map(r => r.receipt)
    const receipt = receipts[0]
    for (const other of receipts) assert.deepEqual(other, receipt, 'Different combat receipts for the same pair')
    if (receipt === undefined) gaps.push({ reason: 'Missing Runtime combat receipt' })
    else {
      const unitAddress = id => 'blizzard.sc2/unit/e-' + Buffer.from(id).toString('hex')
      for (const id of ids) {
        const unit = receipt.units?.find(u => u.id === unitAddress(id))
        if (!Array.isArray(unit?.behaviorsNotExecuted)) {
          gaps.push({ unit: id, reason: 'Missing Runtime behavior coverage' })
          continue
        }
        for (const behavior of unit.behaviorsNotExecuted)
          gaps.push({ unit: id, behavior, reason: 'Runtime behavior not executed' })
      }
    }
    const acquisition = groups[0].acquisition
    if (!acquisition) gaps.push({ reason: 'Missing acquisition samples' })
    else {
      const { contact, samples } = acquisition
      assert.ok(Number.isFinite(contact) && contact > 0 &&
        Math.abs(contact - bodies[0].radius - bodies[1].radius) <= 2 / 2 ** 32, 'Wrong contact radius')
      assert.equal(new Set(samples.map(s => s.centres)).size, samples.length)
      assert.ok(samples.every(s => Number.isFinite(s.centres) && s.centres > 0 &&
        s.acquired.length === 2 && s.acquired.every(v => typeof v === 'boolean')))
      assert.ok(samples.some(s => s.centres === contact), 'Missing radius boundary')
      for (const [i, unit] of ids.entries()) {
        if (scenarios.some(s => s.count[i] > 1 && s.spacing[i] < 2 * bodies[i].radius))
          gaps.push({ unit, reason: 'Overlapping starting rank' })
        if (!samples.some(s => s.centres >= contact && s.acquired[i]))
          gaps.push({ unit, reason: 'No acquisition observed outside overlap' })
      }
    }
    if (scenarios.some(s => s.distance < bodies[0].radius + bodies[1].radius))
      gaps.push({ reason: 'Overlapping opposing ranks' })
    return { pair, acquisition, sliceSha256: groups[0].sliceSha256, consumed: groups[0].consumed,
      scenarios, gaps, signChanges, directTrade, exchangeCandidate: directTrade && !gaps.length ? candidate : null }
  })
}

export function coverage(original, corrected, reports) {
  // Require the same unit definitions, costs, graph identities and attacks.
  const clean = c => JSON.parse(JSON.stringify(c, (k, v) => k === 'glossary' ? undefined : v))
  assert.deepEqual(clean(original), clean(corrected), 'Non-glossary inputs changed')
  const survey = matchupInventory(corrected)
  const groups = Object.keys(corrected.$catalog.races).filter(r => !stock.has(r))
  const byUnit = new Map()
  for (const report of reports) {
    assert.ok(report.layers?.length && report.target && report.results?.length)
    for (const result of report.results) {
      assert.ok(!byUnit.has(key(result)), 'Duplicate result ' + key(result))
      if (result.status === 'lowered') {
        const [unit] = result.receipt.units
        assert.ok(unit.weapons.length && !unit.refused && result.receipt.nodes.length)
      } else {
        assert.ok(result.status === 'unarmed-or-refused' ||
          (result.status === 'unresolved' && result.error && ['data', 'runtime'].includes(result.phase)))
      }
      byUnit.set(key(result), result)
    }
  }
  const expected = survey.rows.filter(t => !stock.has(t.race) && t.mobileAttack)
  assert.deepEqual([...byUnit.keys()].sort(), expected.map(key).sort(), 'Incomplete or extra Runtime selection')
  const summarize = rows => {
    const status = t => byUnit.get(key(t))
    const count = predicate => rows.filter(predicate).length
    return { selected: rows.length, bothLists: count(t => t.strong.length && t.weak.length),
      neitherList: count(t => !t.strong.length && !t.weak.length),
      issues: count(t => t.issues.length), lowered: count(t => status(t).status === 'lowered'),
      unarmedOrRefused: count(t => status(t).status === 'unarmed-or-refused'),
      dataErrors: count(t => status(t).phase === 'data'), runtimeErrors: count(t => status(t).phase === 'runtime') }
  }
  return { total: summarize(expected), races: Object.fromEntries(groups.map(r =>
    [r, summarize(expected.filter(t => t.race === r))])),
    issues: expected.filter(t => t.issues.length).map(({race, id, issues, strong, weak}) => ({race, id, issues, strong, weak})) }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (['--exchange', '--compare-contact'].includes(process.argv[2])) {
    const [catalog, pairs, output, ...files] = process.argv.slice(3)
    const bytes = readFileSync(catalog)
    const digest = hash(bytes)
    const sources = {}
    const reports = files.map(file => {
      const bytes = readFileSync(file), report = JSON.parse(bytes)
      assert.equal(report.catalogueSha256, digest)
      const ids = report.sides.map(s => s.id)
      assert.ok(ids.every(id => /^[a-z0-9_]+$/iu.test(id)))
      const slice = readFileSync(join(pairs, ids.join('-') + '.json'))
      assert.equal(report.sliceSha256, hash(slice))
      assert.deepEqual(JSON.parse(slice).selected, ids)
      sources[file] = hash(bytes)
      return report
    })
    const groups = process.argv[2] === '--compare-contact' ? compareContact(reports, JSON.parse(bytes)) : exchangeSummary(reports)
    writeFileSync(output, JSON.stringify({ groups, sources }, null, 2), { flag: 'wx' })
    for (const group of groups) console.log(group.pair, group.scenarios.length, 'scenarios, sign changes:', group.signChanges)
    process.exit(0)
  }
  const [before, after, inventory, output, ...files] = process.argv.slice(2)
  const first = readFileSync(before), second = readFileSync(after), input = readFileSync(inventory)
  const original = JSON.parse(first), corrected = JSON.parse(second)
  const previous = JSON.parse(input)
  assert.equal(previous.catalogueSha256, hash(first))
  const selected = survey => survey.rows.filter(t => t.mobileAttack).map(key)
  assert.deepEqual(selected(previous), selected(matchupInventory(corrected)))
  const sources = {}
  const reports = files.map(file => {
    const data = readFileSync(file), report = JSON.parse(data)
    assert.equal(report.inventorySha256, hash(input))
    assert.equal(report.catalogueSha256, hash(first))
    sources[file] = hash(data)
    return report
  })
  const result = coverage(original, corrected, reports)
  writeFileSync(output, JSON.stringify({ before: hash(first), after: hash(second), sources, ...result }, null, 2) + '\n', { flag: 'wx' })
  console.table(result.races)
  console.log(result.total)
  if (result.total.lowered !== result.total.selected) process.exitCode = 1
}
