// Stage 0 of VISE_CAPACITY_PLAN.md: measure production capacity from a campaign report row. Reads only; changes no decision.
// CLI: node sim/capacity-measure.mjs <report.json>...
import { readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export const CAPACITY_WINDOWS = [[300, 600], [600, 900], [900, 1200], [1200, 1500], [1500, 1800]]

function checkpoints(row) {
  const byTime = new Map()
  for (const list of [row.checkpoints, row.research840?.checkpoints, row.researchExtended?.checkpoints]) {
    for (const point of list ?? []) byTime.set(point.second, point)
  }
  return [...byTime.values()].sort((a, b) => a.second - b.second)
}

// Income is cumulative, so a window rate is a difference. Spending is income minus the bank change (money is conserved).
export function measureCapacity(row, windows = CAPACITY_WINDOWS) {
  const points = checkpoints(row)
  const at = second => points.find(point => point.second === second)
  const result = { race: row.race, air: Boolean(row.air), status: row.status, windows: [] }
  for (const [from, to] of windows) {
    const a = at(from), b = at(to)
    if (!a || !b) continue
    const scale = 60 / (to - from)
    const income = [0, 1].map(i => (b.income[i] - a.income[i]) * scale)
    const bankGrowth = [0, 1].map(i => (b.bank[i] - a.bank[i]) * scale)
    const spend = income.map((value, i) => value - bankGrowth[i])
    const seconds = key => b.expansion.bankSeconds[key] - a.expansion.bankSeconds[key]
    const active = b.active - a.active, idle = b.idle - a.idle
    result.windows.push({
      from, to,
      income: income.map(Math.round), spend: spend.map(Math.round), bankGrowth: bankGrowth.map(Math.round),
      spendShare: income[0] > 0 ? Number((spend[0] / income[0]).toFixed(2)) : null,
      busySeconds: seconds('busy'), fundedLineSeconds: seconds('withFundedLine'), highBankSeconds: seconds('high'),
      idleProducerShare: active + idle > 0 ? Number((idle / (active + idle)).toFixed(2)) : null,
      supply: b.supply.join('/'), workers: `${b.expansion.workers}/${b.expansion.target}`,
    })
  }
  const full = points.find(point => point.supply[0] >= 200 && point.supply[1] >= 200)
  result.supplyCapSecond = full ? full.second : null
  const first = at(300), second = at(600)
  result.supplyPerMinute300to600 = first && second ? Number(((second.supply[0] - first.supply[0]) * 60 / 300).toFixed(1)) : null
  // A structure paid long before it is placed shows the construction queue (or the walk to the site) as the limit.
  const events = [...(row.events ?? []), ...(row.researchExtended?.events ?? [])].filter(event => event.paidAt != null && event.placedAt != null)
  const waits = events.map(event => event.placedAt - event.paidAt)
  result.constructionWait = {
    count: waits.length,
    mean: waits.length ? Math.round(waits.reduce((sum, value) => sum + value, 0) / waits.length) : null,
    max: waits.length ? Math.max(...waits) : null,
    over30: waits.filter(value => value > 30).length,
  }
  result.producerPauses = (row.producerPauses ?? []).map(({ type, uid, empty, waiting, longest }) => ({ type, uid, empty, waiting, longest }))
  return result
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const out = []
  for (const file of process.argv.slice(2)) {
    const report = JSON.parse(readFileSync(file, 'utf8'))
    for (const row of report.rows) out.push({ file: file.split(/[\\/]/).pop().replace('.json', ''), ...measureCapacity(row) })
  }
  if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(out, null, 1))
  for (const item of out) {
    const wait = item.constructionWait
    console.log(`== ${item.file} ${item.air ? 'air' : 'gnd'} ${item.status} cap ${item.supplyCapSecond} supply/min ${item.supplyPerMinute300to600} wait n${wait.count} mean ${wait.mean} max ${wait.max} >30s ${wait.over30}`)
    for (const w of item.windows) console.log(`  ${w.from}-${w.to} income ${w.income} spend ${w.spend} (${w.spendShare}) busy ${w.busySeconds}s funded ${w.fundedLineSeconds}s high ${w.highBankSeconds}s idle ${w.idleProducerShare} supply ${w.supply} wk ${w.workers}`)
  }
}
