import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'

// SC2 replay details use the race label from the client localization.
const localizedStockRaces = new Map([
  ['Терраны', 'Terran'],
  ['Зерги', 'Zerg'],
  ['Протоссы', 'Protoss'],
])

export function canonicalReplayRace(name) {
  return localizedStockRaces.get(name) ?? name
}

export function replayPlayerSlot(details, trackerEvents, playerId) {
  const players = details.players ?? []
  const setups = trackerEvents.filter(event => event.event === 'PlayerSetup')
  const own = setups.filter(event => event.playerId === playerId)
  if (own.length !== 1 || !Number.isSafeInteger(own[0].slotId) || own[0].slotId < 0) return null
  const { slotId } = own[0]
  if (setups.some(event => event.playerId !== playerId && event.slotId === slotId)) return null

  const matches = players.filter(player => player.workingSetSlotId === slotId)
  if (matches.length === 1) return { slotId, player: matches[0], source: 'working-set-slot' }

  // Computer details can repeat a default slot id. The ordinal fallback may use only an
  // entry without distinct slot metadata, so mismatched unique slots never get reassigned.
  const fallback = players[playerId - 1]
  if (!fallback) return null
  const fallbackSlot = fallback.workingSetSlotId
  if (fallbackSlot !== undefined &&
      players.filter(player => player.workingSetSlotId === fallbackSlot).length === 1) return null
  return { slotId, player: fallback, source: 'details-order' }
}

export async function readCatalogOpening(file, race, packageGraphSha256) {
  const bytes = await readFile(file)
  const source = JSON.parse(bytes)
  const catalog = packageGraphSha256 === undefined ? source :
    source?.schema === 1 ? source.catalogs?.[packageGraphSha256] : undefined
  if (!catalog) throw new Error('Opening bundle is missing the planned package graph')
  return { file, sha256: createHash('sha256').update(bytes).digest('hex'), ...catalogOpening(catalog, race) }
}

export function catalogOpening(catalog, race) {
  if (!Array.isArray(catalog?.entities)) throw new Error('Expected a resolved production catalog')
  const startingCounts = entity => {
    const counts = new Map()
    for (const { value } of entity.fields?.StartingUnitArray ?? []) {
      const type = value?.Unit
      const count = Number(value?.Count ?? 1)
      if (typeof type !== 'string' || !type || !Number.isInteger(count) || count <= 0) continue
      counts.set(type, (counts.get(type) ?? 0) + count)
    }
    return Object.fromEntries([...counts].sort(([first], [second]) => first.localeCompare(second)))
  }
  const races = new Map(catalog.entities.filter(entity => entity.namespace === 'Race' && entity.entityId)
    .map(entity => [entity.entityId, startingCounts(entity)]))
  const counts = races.get(race) ?? {}
  const types = Object.keys(counts)
  if (types.length === 0) throw new Error('Catalog has no starting units for ' + race)
  const otherRaces = [...races].filter(([id]) => id !== race)
  const sameTypes = otherRaces.filter(([, other]) => JSON.stringify(Object.keys(other)) === JSON.stringify(types))
  const aliases = sameTypes.filter(([, other]) => JSON.stringify(other) === JSON.stringify(counts)).map(([id]) => id).sort()
  const variantCounts = Object.fromEntries(types.filter(type => sameTypes.some(([, other]) => other[type] !== counts[type]))
    .map(type => [type, counts[type]]))
  const incompatible = otherRaces.filter(([id]) => !sameTypes.some(([sameId]) => sameId === id))
  const markers = types.filter(type => !incompatible.some(([, other]) => Object.hasOwn(other, type)))
  if (markers.length === 0) throw new Error('Catalog has no distinguishing starting unit for ' + race)
  return { types, markers, variantCounts, aliases }
}

export function openingUnitCounts(trackerEvents, player, throughLoop = 112) {
  const counts = new Map()
  for (const event of trackerEvents) {
    if (event.gameloop > throughLoop) break
    if (event.event === 'UnitBorn' && event.controlPlayerId === player && event.unitTypeName) {
      counts.set(event.unitTypeName, (counts.get(event.unitTypeName) ?? 0) + 1)
    }
  }
  return Object.fromEntries(counts)
}

export function openingUnitTypes(trackerEvents, player) {
  return Object.keys(openingUnitCounts(trackerEvents, player)).sort()
}
