// Qualify the installed mod independently of the sealed campaign catalogue.
// No substitutes for unavailable combat nodes. A lowered program is not a fight.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { modkit, MODS_ROOT, SC2_ROOT } from '../workspace.mjs'

const [inventory, target, work, output, ...args] = process.argv.slice(2)
const ground = args.includes('--ground')
const races = args.filter(r => !r.startsWith('--pair=') && r !== '--ground')
const pairs = args.filter(r => r.startsWith('--pair=')).map(arg => arg.slice(7).split(','))
assert.ok(inventory && target && work && output && races.length, 'Expected INVENTORY MOD WORK OUTPUT RACE ...')
const input = await readFile(inventory)
const { rows, catalogueSha256 } = JSON.parse(input.toString())
const selected = rows.filter((r: any) => races.includes(r.race) && r.mobileAttack)
for (const race of races) assert.ok(selected.some((r: any) => r.race === race), 'Missing combat roster ' + race)
const base = 'modkit-extensions-blizzard/starcraft2/'
const { createContentSources } = await import(modkit(base + 'dist/modules/game/battlenet/content-sources/local-content-sources.js'))
const { lowerSc2CombatUnits, modContextCombatSource } = await import(modkit(base + 'modules/data/services/uvd/combat-slice.ts'))
const { quantizeFixed64Decimal } = await import(modkit('multiverse/specs/tools/uv-fixed-point.mjs'))
assert.ok(!ground || pairs.length)
const movement = ground ? { unit: { approximateMovement: { classId: 'ground', ticksPerSecond: 16 } } } : undefined
const { amphionCombatProgram } = await import(modkit('multiverse/runtime/tools/amphion-combat.mjs'))
const dir = path.resolve(work)
await mkdir(dir, { recursive: true })
const sources = await createContentSources({ installationDirectory: SC2_ROOT, documentsDirectory: dir,
  battleNetCacheDirectory: dir, sc2MapsCacheDirectory: dir, sources: [{ type: 'mods', path: MODS_ROOT }] })
try {
  const context = await sources.openModContext({ schemaVersion: 1, target: path.resolve(target) })
  try {
    const source = modContextCombatSource(context)
    for (const ids of pairs) {
      assert.ok(ids.length === 2 && ids[0] !== ids[1] && ids.every(id => /^[a-z0-9_]+$/iu.test(id) &&
        selected.some((t: any) => t.id === id)), 'Expected two distinct selected units')
      const combat = await lowerSc2CombatUnits(source, ids.map(entityId => ({ namespace: 'Unit', entityId })), quantizeFixed64Decimal, movement)
      if (ground) for (const { fields } of combat.units.definitions.definitions) {
        assert.ok(fields.planes?.Ground && !fields.planes.Air && BigInt(fields.movementSpeedPerTick) > 0n,
          'Ground trials require a ground plane and positive speed')
      }
      await writeFile(path.join(dir, ids.join('-') + '.json'), JSON.stringify({ selected: ids, catalogueSha256,
        target: path.resolve(target), ...combat }), { flag: 'wx' })
    }
    const results = []
    for (const { race, id } of selected) {
      let phase = 'data'
      try {
        const combat = await lowerSc2CombatUnits(source, [{ namespace: 'Unit', entityId: id }], quantizeFixed64Decimal)
        phase = 'runtime'
        const { receipt } = amphionCombatProgram({ ...combat, selected: [id] },
          { packageId: 'sample/world', path: 'pure.uvb' }, undefined, 16)
        const unit = receipt.units[0]
        const status = unit.refused || !unit.weapons.length ? 'unarmed-or-refused' : 'lowered'
        results.push({ race, id, status, receipt })
      } catch (error) {
        results.push({ race, id, status: 'unresolved', phase, error: String(error) })
      }
    }
    const layers = context.layers.map((l: any) => l.sourcePath ?? l.path ?? l.id)
    await writeFile(output, JSON.stringify({ catalogueSha256,
      inventorySha256: createHash('sha256').update(input).digest('hex'), target: path.resolve(target),
      layers, results }, null, 2) + '\n', { flag: 'wx' })
    for (const race of races) {
      const group = results.filter(r => r.race === race)
      console.log(race, group.filter(r => r.status === 'lowered').length, '/', group.length, 'lowered')
    }
    if (results.some(r => r.status !== 'lowered')) process.exitCode = 1
  } finally { await context.dispose() }
} finally { await sources.dispose() }
