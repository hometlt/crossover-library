// Name each dumped registry by the catalog it belongs to and count its ghosts: names no loaded mod
// declares. Declarations come from ghost-links-mod.mjs --mode ids (one file per loaded chain; several
// files are merged). Snapshot copies of one registry (same names) are counted once.
//   node tools/symbol-registry/classify.mjs <dump.jsonl> <ids.json>[,<ids.json>...] [--compare <dump.jsonl>]
import { readFile } from 'node:fs/promises'

const [dumpPath, idsPaths] = process.argv.slice(2)
const compareAt = process.argv.indexOf('--compare')
const declared = new Map()
for (const file of idsPaths.split(','))
  for (const [namespace, ids] of Object.entries(JSON.parse(await readFile(file, 'utf8')))) {
    const set = declared.get(namespace) ?? new Set()
    for (const id of ids) set.add(id)
    declared.set(namespace, set)
  }

async function classify(file) {
  const rows = (await readFile(file, 'utf8')).split('\n').filter(Boolean).map(line => JSON.parse(line))
  const seen = new Set(), out = new Map()
  for (const row of rows) {
    const key = row.count + '\0' + row.names.slice(0, 8).join('\0')
    if (seen.has(key)) continue
    seen.add(key)
    let best, overlap = 0
    for (const [namespace, ids] of declared) {
      let n = 0
      for (const name of row.names) if (ids.has(name)) n++
      if (n > overlap) { overlap = n; best = namespace }
    }
    // A string table or path list overlaps no catalog by much: leave it unnamed.
    if (best === undefined || overlap < row.count * 0.2) continue
    const ids = declared.get(best)
    const ghosts = row.names.filter(name => name && !ids.has(name) && !name.includes('##') && !/^C[A-Z]/.test(name))
    const previous = out.get(best)
    // The table holding most of the catalog's declared names, not the largest one: DataCollection ids
    // repeat Abil ids and its larger table was reported as Abil (23.12).
    if (previous === undefined || previous.declared < overlap || (previous.declared === overlap && previous.count < row.count)) out.set(best, { count: row.count, declared: overlap, ghosts: ghosts.length, examples: ghosts.slice(0, 5) })
  }
  return out
}

const result = await classify(dumpPath)
const other = compareAt > 0 ? await classify(process.argv[compareAt + 1]) : undefined
const lines = [...result].sort((a, b) => b[1].count - a[1].count).map(([namespace, row]) => {
  const before = other?.get(namespace)
  return [namespace, row.count, row.declared, row.ghosts, ...(other ? [before?.count ?? '-', before?.ghosts ?? '-'] : []), row.examples.join(' ')].join('\t')
})
console.log(['catalog', 'total', 'declared', 'ghosts', ...(other ? ['compare total', 'compare ghosts'] : []), 'ghost examples'].join('\t'))
console.log(lines.join('\n'))
