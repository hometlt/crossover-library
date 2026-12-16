// Equal-budget control. Runtime owns movement, combat, acquisition and damage.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import { modkit } from '../workspace.mjs'
import { checkExchangeUnits, checkExchangeOrder } from './matchup-inventory.mjs'

const [catalogPath, slicePath, output, firstCount, secondCount, gasPrice, mode, ...extra] = process.argv.slice(2)
const intercept = mode === '--intercept'
const pursue = mode === '--pursue'
// A scripted observation window for side 2, independent of player slot. This
// exercises the Runtime hook, not cloak activation, energy or detector vision.
const visibility = extra[0]?.match(/^--visible-second=(always|never|reveal|lose)$/u)?.[1]
assert.ok((!extra.length || (extra.length === 1 && visibility && mode === '--advance')) &&
  (!mode || mode === '--advance' || intercept || pursue))
const advance = mode === '--advance' || intercept || pursue
const counts = [Number(firstCount), Number(secondCount)]
const gas = Number(gasPrice)
// One rank per side, a cell between centres and a cell clear of both edges.
const size = 24, combatSlots = 32
assert.ok(counts.every(n => Number.isSafeInteger(n) && n > 0 && n <= size - 1) &&
  counts[0] + counts[1] <= combatSlots && gas > 0 && Number.isFinite(gas))
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const catalogBytes = await readFile(catalogPath), sliceBytes = await readFile(slicePath)
const catalog = JSON.parse(catalogBytes), slice = JSON.parse(sliceBytes)
assert.equal(slice.catalogueSha256, hash(catalogBytes))
assert.equal(slice.selected.length, 2)
const { uvdName } = await import(modkit('modkit-extensions-blizzard/starcraft2/modules/data/services/uvd/unit-slice.ts'))
checkExchangeUnits(catalog, slice, uvdName)
const sides = slice.selected.map((id, i) => {
  const matches = Object.keys(catalog.$catalog.races).filter(k => catalog[k].types.some(t => t.id === id))
  assert.equal(matches.length, 1)
  const { types } = catalog[matches[0]]
  const index = types.findIndex(t => t.id === id), unit = types[index]
  assert.equal(unit.battle.shields, 0, 'Shield behavior unqualified')
  const makers = types.filter(t => t.makes.some(m => m.kind === 'train' && m.product === index))
  const recipes = makers.flatMap(t => t.makes.filter(m => m.kind === 'train' && m.product === index))
  assert.equal(recipes.length, 1)
  const { command, time } = recipes[0]
  const order = checkExchangeOrder(makers[0], recipes[0], index, counts[i])
  const [minerals, vespene] = unit.cost
  return { id, minerals, vespene, count: counts[i], ...order, command, time,
    budget: counts[i] * (minerals + gas * vespene) }
})
const budget = sides[0].budget
assert.ok(budget > 0 && budget === sides[1].budget, 'Unequal initial budgets')
const runtime = file => import(modkit('multiverse/runtime/' + file))
const { amphionCombatProgram } = await runtime('tools/amphion-combat.mjs')
const { compileLuau } = await runtime('compiler/index.ts')
const { encodeUvb } = await runtime('../specs/tools/uvb-binary.mjs')
const { verifiedScalarComposition } = await runtime('test/verified-composition.ts')
const { compileVerifiedScalarBindings } = await runtime('host/bindings.ts')
const { KernelBridge } = await runtime('host/kernel.ts')
const { decodeEvents } = await runtime('provider/provider.ts')
const ns = 'vise.exchange'
const switchTick = 16
const predicate = visibility && 'exchangeVisible'
const program = amphionCombatProgram(slice, { packageId: 'sample/world', path: 'pure.uvb' }, undefined, combatSlots, predicate)
assert.ok(program.receipt.units.every(u => u.weapons.length && !u.refused))
const movement = advance ? `
${visibility ? `function exchangeVisible(e:EntityRef,target:EntityRef):boolean
  if mv.entity.def(target)~=mv.option.requireDef(mv.query.def("blizzard.sc2/unit/${uvdName(sides[1].id)}")) then return true end
  return ${({always:'true', never:'false', reveal:'mv.world.tick()>='+switchTick, lose:'mv.world.tick()<'+switchTick})[visibility]}
end` : ''}
function approach(e:EntityRef,goal:Pos):ResultBool
  return mv.order.move(e,goal,false)
end
function location(e:EntityRef):Pos
  return mv.entity.position(e)
end
function combatant(slot:i64):OptionalEntityRef
  return mv.index.find(sc2_combat_index,slot)
end
${pursue ? `
-- Give a movement destination only. Runtime still owns attack acquisition and effects.
function approachOpponent(e:EntityRef):void
  local nearest:OptionalEntityRef=nil
  local minimum:Fixed=mv.fixed.fromQuantum("0")
  local i:i64=0
  while i<${counts[0] + counts[1]} do
    local entry:OptionalEntityRef=combatant(i)
    if mv.option.hasEntity(entry) and not sc2_combat_rows[i].dying then
      local other:EntityRef=mv.option.requireEntity(entry)
      if mv.entity.owner(other)~=mv.entity.owner(e) then
        local d:Fixed=sc2CombatDistanceSquared(e,other)
        if not mv.option.hasEntity(nearest) or d<minimum then
          nearest=entry
          minimum=d
        end
      end
    end
    i=i+1
  end
  if mv.option.hasEntity(nearest) then
    mv.require(approach(e,mv.entity.position(mv.option.requireEntity(nearest))))
  end
end
` : ''}
function exchangeTick():void
  sc2CombatTick()
  local slot:i64=0
  while slot<${combatSlots} do
    local entry:OptionalEntityRef=mv.index.find(sc2_combat_index,slot)
    if mv.option.hasEntity(entry) then
      local e:EntityRef=mv.option.requireEntity(entry)
      local row:Sc2CombatRow=sc2_combat_rows[slot]
      if not row.dying and not mv.option.hasEntity(row.victim) and not mv.option.hasEntity(row.strikeTarget) then
        ${pursue ? 'if mv.world.tick()%16==0 then approachOpponent(e) end' : ''}
        local moved:boolean=mv.order.integrate(e)
      end
    end
    slot=slot+1
  end
end
` : ''
const module = compileLuau(program.luau + movement + `
function place(d:DefRef,p:PlayerRef,at:Pos):EntityRef
  local e:EntityRef=mv.entity.create(d,p,at)
  local armed:boolean=sc2CombatAttachUnit(e)
  return e
end`, { namespace: ns, file: 'exchange.luau', arrayTypes: program.arrayTypes, scenarioBindings: program.scenarioBindings })
const spec = async file => JSON.parse(await readFile(new URL(modkit('multiverse/specs/' + file))))
const world = await spec('world/fixtures/uvw-players.uvw.json')
const space = world.spaces[0]
space.players.push({ slot: 2, address: 'sample/player/two', name: 'Player Two' })
space.bounds.max = [size, 1, size]
space.startPositions = []
space.layers = [{ id: 'terrain', kind: 'heightfield', columns: 2, rows: 2, cellSize: size,
  origin: [0, 0, 0], samples: [[0, 0], [0, 0]] }]
const units = slice.documents.flatMap(d => d.definitions ?? []).filter(d => d.kind === 'unit')
if (advance || units.some(u => u.fields.movementClass)) {
  assert.ok(units.every(u => u.fields.movementClass === 'ground' && BigInt(u.fields.movementSpeedPerTick) > 0n))
  const grid = fn => Array.from({ length: size }, (_, y) => Array.from({ length: size }, (_, x) => fn(x, y)))
  space.layers.push({ schemaVersion: 1, id: 'traversal-ground', kind: 'traversal', classId: 'ground', surfaceLayerId: 'terrain',
    columns: size, rows: size, cellSize: 1, origin: [0, 0, 0], walkable: grid(() => true),
    exits: grid((x, y) => (x < size - 1 ? 1 : 0) | (x > 0 ? 2 : 0) | (y < size - 1 ? 4 : 0) | (y > 0 ? 8 : 0)) })
}
const { receipt } = await verifiedScalarComposition(true, false, { bytes: encodeUvb(module),
  requires: module.requires.intrinsics, registry: await spec('runtime/intrinsics.v1.json'),
  granted: ['read', 'mutate', 'control', 'present'] }, true, program.scenario, world,
  { ...slice.documents.find(d => d.kinds), kinds: slice.documents.flatMap(d => d.kinds ?? []) },
  { ...slice.documents.find(d => d.definitions), definitions: slice.documents.flatMap(d => d.definitions ?? []) },
  { schemaVersion: 2, worldMutation: 'none', tickDriver: { module: ns, function: advance ? 'exchangeTick' : program.tickDriver } })
const bindings = await compileVerifiedScalarBindings(receipt)
const wasm = await readFile(process.env.MULTIVERSE_KERNEL_WASM)
// Ask the actual compiled acquisition function in an isolated two-unit world.
// Never change reach or positions in the exchange to compensate for a missed target.
const profiles = sides.map(s => program.receipt.units.find(u => u.id === 'blizzard.sc2/unit/' + uvdName(s.id)))
const contactRadius = profiles.reduce((sum, u) => sum + BigInt(u.radius.quantum), 0n)
// Round each diameter up to a quarter cell. A centred rank can then use
// eighth-cell positions without rounding either end into its neighbour.
const spacing = profiles.map(u => Math.max(1, Math.ceil(Number(u.radius.quantum) / 2 ** 29) / 4))
for (const [i, side] of sides.entries()) {
  assert.ok((side.count - 1) * spacing[i] <= size - 2, 'Rank exceeds arena width')
}
async function probeAcquisition() {
  const kernel = await KernelBridge.instantiate(wasm)
  try {
    kernel.initialize(bindings.bytes, 19371n, { entities: 64, events: 4096, streams: 128, snapshotBytes: 1048576, ticksPerCall: 1000n })
    const empty = kernel.snapshot()
    const distances = new Set([contactRadius])
    for (const doc of slice.documents) for (const def of doc.definitions ?? []) {
      if (def.kind !== 'weapon') continue
      const range = BigInt(def.fields.range)
      distances.add(range)
      distances.add(range + (1n << 26n))
      distances.add(range + contactRadius)
    }
    const samples = []
    for (const distance of distances) {
      if (distance <= 0n || distance > (BigInt(size - 2) << 32n)) continue
      kernel.restore(empty)
      const entities = profiles.map((profile, i) => {
        const defRef = bindings.definitionIds.get(profile.id)
        const playerRef = BigInt(bindings.playerIds.get('sample/player/' + (i ? 'two' : 'one')))
        const pos = { space: 'main', x: (1n << 32n) + BigInt(i) * distance, y: 0n, z: 12n << 32n }
        return kernel.execute(ns + '/place', [{ defRef }, { playerRef }, { pos }], 1000000)
      })
      const acquired = entities.map((e, i) => {
        const target = kernel.execute(ns + '/sc2CombatAcquire', [e, BigInt(profiles[i].armory)], 1000000).optionalEntityRef
        assert.ok(target === null || target === entities[1 - i].entityRef)
        return target !== null
      })
      samples.push({ centres: Number(distance) / 2 ** 32, acquired })
    }
    return { contact: Number(contactRadius) / 2 ** 32, samples }
  } finally { kernel.dispose() }
}
const acquisition = advance ? await probeAcquisition() : undefined
const runs = []
for (const distance of (advance ? [2, 4, 5, 12] : [2, 4, 5])) for (const swapped of [false, true]) for (const seed of [19371, 83, 991]) {
  const kernel = await KernelBridge.instantiate(wasm)
  try {
    kernel.initialize(bindings.bytes, BigInt(seed), { entities: 64, events: 4096, streams: 128, snapshotBytes: 1048576, ticksPerCall: 1000n })
    const owners = new Map(), starting = []
    for (const slot of [0, 1]) {
      const i = swapped ? 1 - slot : slot
      const side = sides[i]
      const defRef = bindings.definitionIds.get('blizzard.sc2/unit/' + uvdName(side.id))
      const playerRef = BigInt(bindings.playerIds.get('sample/player/' + (slot ? 'two' : 'one')))
      for (let j = 0; j < side.count; j++) {
        const x = (size - distance) / 2 + slot * distance
        const z = size / 2 + (j - (side.count - 1) / 2) * spacing[i]
        assert.ok(Math.min(x, z, size - x, size - z) >= 1)
        const pos = { space: 'main', x: BigInt(x * 2) << 31n, y: 0n, z: BigInt(z * 8) << 29n }
        const entity = kernel.execute(ns + '/place', [{ defRef }, { playerRef }, { pos }], 1000000)
        if (advance) {
          const goal = { pos: intercept ? { ...pos, x: (BigInt(size) << 32n) - pos.x } :
            { ...pos, x: 12n << 32n, z: 12n << 32n } }
          if (!pursue) assert.deepEqual(kernel.execute(ns + '/approach', [entity, goal], 1000000), { resultBool: { ok: true, value: true } })
          starting.push({ entity, side: i, pos, index: BigInt(starting.length) })
        }
        owners.set(String(entity.entityRef), i)
      }
    }
    assert.equal(owners.size, counts[0] + counts[1])
    if (pursue) for (const { entity } of starting) kernel.execute(ns + '/approachOpponent', [entity], 1000000)
    const fight = () => {
      const alive = new Map(owners), losses = [0, 0], hits = [0, 0], deaths = []
      let tick = 0
      const moved = [0, 0]
      const firstHit = [null, null]
      const impacts = [[], []]
      let closest = null
      while (tick < 16 * 60 && losses.every((n, i) => n < counts[i])) {
        tick++
        for (const event of decodeEvents(kernel.advance(1n))) {
          if (event.kind === 'damage.applied@1') {
            const side = owners.get(String(event.data.target))
            assert.ok(side !== undefined)
            hits[side]++
            firstHit[side] ??= tick
            if (visibility) impacts[side].push(tick)
          }
          if (event.kind !== 'entity.died@2') continue
          const id = String(event.data.entity), side = alive.get(id)
          assert.ok(alive.delete(id), 'Unexpected or duplicate death')
          losses[side]++
          deaths.push({ tick, side, id })
        }
        if (advance && (tick === 2 || owners.size <= 4)) {
          const positions = [[], []]
          for (const { entity, side, pos, index } of starting) {
            if (!alive.has(String(entity.entityRef))) continue
            // A lethal hit detaches the combatant before the death event is delivered.
            const current = kernel.execute(ns + '/combatant', [index], 1000000).optionalEntityRef
            if (current === null) continue
            assert.equal(current, entity.entityRef)
            const now = kernel.execute(ns + '/location', [entity], 1000000).pos
            if (tick === 2 && (now.x !== pos.x || now.z !== pos.z)) moved[side]++
            positions[side].push(now)
          }
          if (owners.size <= 4) for (const a of positions[0]) for (const b of positions[1]) {
            const centres = Math.hypot(Number(a.x - b.x), Number(a.z - b.z)) / 2 ** 32
            if (!closest || centres < closest.centres) closest = { tick, centres }
          }
        }
      }
      const lost = sides.map((s, i) => [s.minerals * losses[i], s.vespene * losses[i]])
      const value = lost.map(([m, g]) => m + gas * g)
      if (advance && distance === 12) {
        assert.deepEqual(moved, counts, 'Every unit must move before contact')
        assert.ok(firstHit.some(t => t > 2) && firstHit.every(t => t === null || t > 2), 'No verified approach')
      }
      return { tick, losses, hitsReceived: hits, firstHit, ...(visibility && { impacts }), ...(advance && { moved }), ...(closest && { closest }), lost, deaths, netShare: (value[1] - value[0]) / budget,
        ended: losses.some((n, i) => n === counts[i]), state: String(kernel.stateHash()) }
    }
    const snapshot = kernel.snapshot(), result = fight()
    kernel.restore(snapshot)
    assert.deepEqual(fight(), result)
    runs.push({ seed, distance, swapped, ...result })
  } finally { kernel.dispose() }
}
await writeFile(output, JSON.stringify({ scope: pursue ? 'pursue nearest opponent until acquired, basic attacks only' :
  intercept ? 'move to mirrored spawn until acquired, basic attacks only' :
  advance ? 'advance to centre until acquired, basic attacks only' : 'stationary basic attacks only',
  ...(intercept && { intercept }),
  ...(pursue && { pursue }),
  ...(visibility && { visibility: { second: visibility, switchTick } }),
  size, spacing, advance,
  catalogueSha256: hash(catalogBytes), sliceSha256: hash(sliceBytes), wasm: hash(wasm), gas, sides,
  receipt: program.receipt, acquisition, runs }, null, 2) + '\n', { flag: 'wx' })
console.log(sides.map(s => s.id), runs.length, 'verified replays')
