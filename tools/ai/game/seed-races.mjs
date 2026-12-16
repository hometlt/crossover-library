// Which race the computer gets on a map for each random seed (on the test maps the seed decides it,
// see run-factions.mjs). Runs a few clients at once; prints and writes <out.json>.
//
//   node seed-races.mjs <map.SC2Map> <first seed> <last seed> <out.json> [--parallel=3] [--port=6500]
import { writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import '../sc2-env.mjs'
import { Sc2Api } from '../../../../crossover-tiberium/tools/sc2api/sc2api.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const [map, first, last, out] = process.argv.slice(2).filter(argument => !argument.startsWith('--'))
const option = (name, fallback) => process.argv.slice(2).find(argument => argument.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback
const parallel = Number(option('parallel', '3')), port = Number(option('port', '6500'))
const found = {}
const seeds = []
for (let seed = Number(first); seed <= Number(last); seed += 1) seeds.push(seed)

async function worker(slot) {
  while (seeds.length > 0) {
    const seed = seeds.shift()
    const api = await Sc2Api.launch({ port: port + slot, width: 320, height: 200, tempDir: path.join(tmpdir(), 'universal-ai-probe', `client-${slot}`), startupTimeoutMs: 300_000 })
    try {
      await api.start(map, { race: 'Terran', opponentRace: 'Terran', difficulty: 'VeryEasy', width: 320, height: 200, randomSeed: seed, disableFog: true })
      // The game info says Random until the game has begun: the race is read from the opponent's
      // starting hall after a step.
      await api.step(22)
      const hall = (await api.units()).find(unit => unit.owner !== api.playerId && unit.owner !== 16 && /^(CommandCenter|Hatchery|Nexus)$/u.test(unit.name))
      found[seed] = { CommandCenter: 'Terran', Hatchery: 'Zerg', Nexus: 'Protoss' }[hall?.name] ?? 'unknown'
      console.log(`seed ${seed}: ${found[seed]}`)
    } catch (error) { console.log(`seed ${seed}: error ${String(error.message ?? error).slice(0, 120)}`) } finally {
      await api.close().catch(() => {})
      try { process.kill(api.log.find(entry => entry.launched)?.pid) } catch {}
    }
  }
}
await Promise.all(Array.from({ length: parallel }, (_, slot) => worker(slot)))
writeFileSync(out, JSON.stringify(found, null, 1))
process.exit(0)
