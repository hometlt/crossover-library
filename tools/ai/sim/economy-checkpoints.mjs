// Compare complete Economy600 timelines, including finished rows in a stopped run.
// Keep per-batch source identities: a builder-call profile includes an extra Galaxy file.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'

const [output, baseline, ...inputs] = process.argv.slice(2)
assert.ok(output && baseline && inputs.length, 'Usage: economy-checkpoints.mjs OUT.json BASELINE.json RUN.json[l] ...')
const previous = JSON.parse(readFileSync(baseline, 'utf8'))
const hashes = data => createHash('sha256').update(data).digest('hex')
const sources = []
const rows = []
let identity
for (const file of inputs) {
  const bytes = readFileSync(file)
  const text = bytes.toString('utf8')
  const [head, ...records] = file.endsWith('.jsonl') ? text.trimEnd().split('\n').map(line => JSON.parse(line)) : [JSON.parse(text)]
  const batch = head.rows ?? records
  const { scenario, factsSha256, queueSha256, runnerSha256, kernelSha256, nativeCasc, fuel } = head
  assert.equal(scenario, 'Economy600')
  assert.ok(!head.openingHallFood && !head.traceSupply && batch.length > 0)
  const current = { scenario, factsSha256, queueSha256, runnerSha256, kernelSha256, nativeCasc, fuel }
  identity ??= current
  assert.deepEqual(current, identity, 'Inconsistent economy inputs')
  const races = batch.map(row => row.race)
  assert.deepEqual(races, head.races.slice(0, batch.length))
  sources.push({ file, sha256: hashes(bytes), sourceSha256: head.sourceSha256, races })
  for (const row of batch) {
    const { race, faction, status, failures, result, packageGraphSha256 } = row
    assert.ok(!rows.some(other => other.race === race), 'Duplicate ' + race)
    assert.ok(['passed', 'failed'].includes(status) && result.race === race)
    assert.equal(status === 'passed', failures.length === 0)
    const t = result.timeline
    assert.deepEqual(t.map(sample => sample.time), Array.from({ length: 60 }, (_, i) => (i + 1) * 10))
    const old = previous.rows.find(other => other.race === race)
    const checkpoints = t.filter(sample => [360, 480, 600].includes(sample.time))
    rows.push({ race, faction, status, failures, packageGraphSha256, checkpoints,
      sameGraph: packageGraphSha256 === old?.packageGraphSha256,
      sameTimeline: JSON.stringify(t) === JSON.stringify(old?.result?.timeline),
      blockedSeconds: t.reduce((sum, s) => sum + s.blocked, 0), idleWorkerSeconds: t.reduce((sum, s) => sum + s.idle, 0) })
  }
}
const passed = rows.filter(row => row.status === 'passed').length
writeFileSync(output, JSON.stringify({ ...identity, baseline, sources, passed, total: rows.length, rows }, null, 2) + '\n', { flag: 'wx' })
console.table(rows.map(row => ({ race: row.race, status: row.status, sameGraph: row.sameGraph, sameTimeline: row.sameTimeline,
  blocked: row.blockedSeconds, idle: row.idleWorkerSeconds,
  supply: row.checkpoints.map(s => s.supplyUsed + '/' + s.supplyCap).join(' '), gas: row.checkpoints.at(-1).gathered[1] })))
if (passed !== rows.length) process.exitCode = 1
