// What the capacity model would take, beside what the AI did (VISE_ADDONS_PLAN.md, step 7). Reads a report made with
// VISE_TRACE_PRODUCTION=1; changes nothing.
// CLI: node sim/capacity-ways.mjs <report.json>... [--facts=<facts.json>]
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export const WAYS = ['nothing', 'structure', 'lanes', 'add-on', 'shape', 'giver']

/** The judgements of a row, one each ten seconds: { at, best, offers, rule }. */
export function judgements(row) {
  const seen = new Map()
  for (const { ways } of [...row.dispatch ?? [], ...row.research840?.dispatch ?? [], ...row.researchExtended?.dispatch ?? []]) {
    if (ways && ways.at >= 0) seen.set(ways.at, ways)
  }
  return [...seen.values()].sort((a, b) => a.at - b.at)
}
/** Runs of the same answer: { from, to, way, type, unit, yield: [least, most] }. */
export function spells(list) {
  const out = []
  for (const { at, best, offers } of list) {
    const offer = offers.find(({ way }) => way === best), last = out.at(-1)
    if (last && last.way === best && last.type === offer?.type) {
      last.to = at
      if (offer) last.yield = [Math.min(last.yield[0], offer.yield), Math.max(last.yield[1], offer.yield)]
    } else out.push({ from: at, to: at, way: best, ...(offer && { type: offer.type, unit: offer.unit, yield: [offer.yield, offer.yield] }) })
  }
  return out
}
/** What was ordered and what the model said last before that. `wanted`: the types a way can name. */
export function compareOrders(row, wanted) {
  const list = judgements(row), events = [...row.events ?? [], ...row.research840?.events ?? [], ...row.researchExtended?.events ?? []]
  const changes = [...row.morphs ?? [], ...row.research840?.morphs ?? []].map(({ to, second }) => ({ type: to, second }))
  return [...events, ...changes].filter(({ type }) => wanted.has(type)).sort((a, b) => a.second - b.second).map(({ type, second }) => {
    const said = list.filter(({ at }) => at <= second).at(-1), offer = said?.offers.find(({ way }) => way === said.best)
    const own = said?.offers.filter(row => row.type === type).sort((a, b) => b.yield - a.yield)[0]
    return { second, type, said: offer ? `${WAYS[said.best]} ${offer.type} ${offer.yield}%` : 'nothing', same: offer?.type === type, own: own?.yield ?? null }
  })
}

/** For each way: at how many judgements it was priced, paid for itself (100% and more), and was the answer. `lanes`: how
 *  often an add-on with lanes was worth more than one more structure where both were priced and one of them paid. */
export function worth(row) {
  const list = judgements(row), at = (offers, way) => offers.find(offer => offer.way === way)?.yield ?? null
  const ways = Object.fromEntries(WAYS.map((name, way) => [name, { priced: list.filter(({ offers }) => at(offers, way) !== null).length,
    pays: list.filter(({ offers }) => at(offers, way) >= 100).length, taken: list.filter(({ best }) => best === way).length }]).filter(([, { priced }]) => priced))
  const both = list.filter(({ offers }) => at(offers, 1) !== null && at(offers, 2) !== null && Math.max(at(offers, 1), at(offers, 2)) >= 100)
  return { ways, lanes: [both.filter(({ offers }) => at(offers, 2) > at(offers, 1)).length, both.length] }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  for (const file of process.argv.slice(2).filter(argument => !argument.startsWith('--'))) for (const row of JSON.parse(readFileSync(file, 'utf8')).rows) {
    const list = judgements(row), wanted = new Set(list.flatMap(({ offers, rule }) => [...offers.map(({ type }) => type), ...rule ? [rule[1]] : []]))
    const answers = Object.fromEntries(WAYS.map((name, way) => [name, list.filter(({ best }) => best === way).length]).filter(([, times]) => times))
    console.log(`== ${row.race} ${row.air ? 'air' : 'ground'} ${row.status}: ${list.length} judgements ${JSON.stringify(answers)}`)
    const { ways, lanes } = worth(row)
    for (const [name, { priced, pays, taken }] of Object.entries(ways)) console.log(`  ${name}: priced ${priced}, pays ${pays}, taken ${taken}`)
    if (lanes[1]) console.log(`  lanes worth more than a structure: ${lanes[0]} of ${lanes[1]}`)
    for (const s of spells(list).filter(({ way }) => way)) console.log(`  ${s.from}-${s.to} ${WAYS[s.way]} ${s.type} for ${s.unit}, ${s.yield.join('-')}%`)
    for (const o of compareOrders(row, wanted)) console.log(`  ordered ${o.type} at ${o.second}: ${o.same ? 'the same' : 'said ' + o.said}${o.own === null || o.same ? '' : `, its own ${o.own}%`}`)
    const ruled = list.filter(({ rule }) => rule), agree = ruled.filter(({ rule, best, offers }) => offers.find(({ way }) => way === best)?.type === rule[1])
    if (ruled.length) console.log(`  rule of Addons.galaxy: ${JSON.stringify(Object.entries(Object.groupBy(ruled, ({ rule }) => rule.join('>'))).map(([name, rows]) => [name, rows.length]))}; the model agrees ${agree.length} of ${ruled.length}`)
  }
}
