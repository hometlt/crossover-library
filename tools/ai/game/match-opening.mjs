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

export async function readCatalogOpening(file, race) {
  const bytes = await readFile(file)
  return { file, sha256: createHash('sha256').update(bytes).digest('hex'), ...catalogOpening(JSON.parse(bytes), race) }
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
