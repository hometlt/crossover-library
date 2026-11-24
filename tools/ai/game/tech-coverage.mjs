// What a player got of its tech tree in a game (TECH_COVERAGE_TESTS.md): every unit and structure type it made,
// every shape it changed into and every upgrade it researched, with the game time each first appeared (the replay's
// clock, loop / 22.4) and how many. With --targets=<json> ({"<race or faction>": ["type or upgrade", ...]}) the
// targets not reached are listed as well, minus --exclusions=<json> (the same shape; each entry "name" or
// {"name": ..., "why": ...}).
//
//   node tech-coverage.mjs <game.SC2Replay> [--player=1] [--targets=<json> --race=<key>] [--exclusions=<json>]
// Prints a table and writes <replay>.coverage.json next to the replay.
import { readFileSync, writeFileSync } from 'node:fs'
import { readReplay } from 'file:///C:/MODDING/modkit-extensions-blizzard/starcraft2/modules/replay/cli/replay-report.mjs'

const args = process.argv.slice(2)
const option = (name, fallback) => args.find(argument => argument.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback
const file = args.find(argument => !argument.startsWith('--'))
if (!file) { console.error('usage: tech-coverage.mjs <game.SC2Replay> [--player=1] [--targets=<json> --race=<key>] [--exclusions=<json>]'); process.exit(2) }
const player = Number(option('player', '1'))
const { trackerEvents } = await readReplay(file)
const clock = loop => { const s = Math.round(loop / 22.4); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }
const seen = new Map()
const owner = new Map()
const note = (name, loop, kind) => {
  if (!name) return
  const was = seen.get(name)
  if (was) { was.count += 1; return }
  seen.set(name, { name, kind, first: clock(loop), loop, count: 1 })
}
for (const e of trackerEvents) {
  const key = `${e.unitTagIndex}:${e.unitTagRecycle}`
  if (e.event === 'UnitBorn' || e.event === 'UnitInit') {
    owner.set(key, e.controlPlayerId)
    // The starting units (loop 0) are given, not made.
    if (e.controlPlayerId === player && e.gameloop > 0) note(e.unitTypeName, e.gameloop, 'unit')
  }
  if (e.event === 'UnitTypeChange' && owner.get(key) === player && e.gameloop > 0) note(e.unitTypeName, e.gameloop, 'shape')
  if (e.event === 'Upgrade' && e.playerId === player && e.gameloop > 0) note(e.upgradeTypeName, e.gameloop, 'upgrade')
}
const rows = [...seen.values()].sort((a, b) => a.loop - b.loop)
for (const row of rows) console.log(row.first.padStart(6), row.kind.padEnd(7), String(row.count).padStart(4), row.name)
const result = { replay: file, player, reached: rows }
const targetsFile = option('targets', '')
if (targetsFile !== '') {
  const race = option('race', '')
  const targets = JSON.parse(readFileSync(targetsFile, 'utf8'))[race] ?? []
  const exclusionsFile = option('exclusions', '')
  const excluded = new Map((exclusionsFile === '' ? [] : JSON.parse(readFileSync(exclusionsFile, 'utf8'))[race] ?? []).map(entry => typeof entry === 'string' ? [entry, ''] : [entry.name, entry.why ?? '']))
  const wanted = targets.filter(name => !excluded.has(name))
  const missing = wanted.filter(name => !seen.has(name))
  result.targets = { race, total: wanted.length, reached: wanted.length - missing.length, missing, excluded: [...excluded.keys()] }
  console.log(`\n${race}: ${wanted.length - missing.length} / ${wanted.length} reached; missing: ${missing.join(', ') || 'none'}`)
}
writeFileSync(file.replace(/\.SC2Replay$/iu, '') + '.coverage.json', JSON.stringify(result, null, 1))
