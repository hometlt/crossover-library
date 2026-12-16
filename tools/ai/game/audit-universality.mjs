// Collect evidence for sim/check-game-build.ts. Candidate roles describe
// the initial roster only. The actual role choice remains in UnitModel.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
const read = file => readFileSync(file, 'utf8')

export function rosterAudit(factsFile, stock) {
  const races = JSON.parse(read(new URL('phase-one.json', import.meta.url)))
  const facts = JSON.parse(read(factsFile))
  const ids = new Set()
  function links(race) {
    const row = facts[race]
    assert.ok(row?.types?.some(t => t.id), 'Missing roster ' + race)
    return [...row.types.flatMap(t => [t.id, ...(t.makes ?? []).map(m => m.command?.ability)]),
      ...(row.studies ?? []).flatMap(s => [s.upgrade, s.command?.split(',')[0]])].filter(Boolean).map(id => id.toLowerCase())
  }
  const shared = new Set(stock.flatMap(links))
  const coverage = {}
  for (const race of races) {
    for (const id of links(race)) if (!shared.has(id)) ids.add(id)
    ids.add(race.toLowerCase())
    const units = facts[race].types.filter(t => t.id)
    const strong = t => !!t.glossary?.strong?.length
    const weak = t => !!t.glossary?.weak?.length
    const gatherers = units.filter(t => t.harvests).map(t => t.id)
    const deployable = units.filter(t => t.deploy).map(t => ({unit:t.id, product:facts[race].types[t.deploy.product]?.id}))
    // Diagnostic only. Restrict potential role conflicts to actual starting
    // types or products of the starting yard, not every morph in the mod.
    const roster = facts[race].races.find(entry => entry.id === race)
    assert.ok(roster?.start?.length, 'Missing start for ' + race)
    const initial = [...new Set(roster.start.filter(s => s.count > 0).map(s => facts[race].types[s.type]))]
    const mobile = initial.filter(t => t.deploy?.product && !t.harvests &&
      !initial.includes(facts[race].types[t.deploy.product]))
    const yards = mobile.map(t => facts[race].types[t.deploy.product])
    const startingRoles = {
      harvesters: initial.filter(t => t.harvests).map(t => t.id),
      mobile: mobile.map(t => t.id),
      outposts: yards.map(y => ({yard:y.id, candidates:[...new Set(y.makes
        .filter(m => m.kind === 'train').map(m => facts[race].types[m.product])
        .filter(t => t?.deploy?.product && facts[race].types[t.deploy.product] !== y).map(t => t.id))]}))
    }
    coverage[race] = { startingRoles, units: units.length, strong: units.filter(strong).length, weak: units.filter(weak).length,
      both: units.filter(t => strong(t) && weak(t)).length, profile: facts[race].profile?.id ?? null,
      gatherers, deployable }
  }
  return { ids, summary: {
    factsSha256:createHash('sha256').update(readFileSync(factsFile)).digest('hex'),
    offlineProfileFixtures:facts.$catalog?.offlineProfileFixtures ?? [], coverage,
  } }
}
