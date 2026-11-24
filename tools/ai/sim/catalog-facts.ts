/**
 * The facts of a catalog the AI's unit model is derived from, cut out of a resolved-catalog dump
 * (the product route's MODKIT_CATALOG_DUMP): for every unit type a race can start with or make,
 * what it costs, what it provides, whether it gathers or takes deliveries, and what it makes.
 * Nothing here names a race or a unit: the same cut works for any mod's catalog.
 *
 *   tsx catalog-facts.ts <catalog.json> <facts.json>     writes the facts and prints a summary
 *
 * The simulation twin of the port serves these facts to the core (see runtime-map.ts); in the
 * game the same facts come from the catalog natives.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'

export interface Make {
  /** 'train': the product comes out of the maker; 'build': the maker places it somewhere. */
  kind: 'train' | 'build'
  product: number
  time: number
  count: number
  /** The button has a tech requirement: not something a fresh player can count on. */
  requires: boolean
  /** The maker is gone when the product is finished. */
  consumes: boolean
  /** The maker stays with the product until it is finished. */
  keeps: boolean
  /** How far from itself the maker places the product (a build ability's Range); 0 when not said. */
  range: number
}
export interface TypeFacts {
  id: string
  race: string
  /** Supply: negative uses, positive provides. */
  food: number
  cost: [number, number]
  dropOff: boolean
  harvests: boolean
  /** 0 none, 1 raw (needs a structure first), 2 can be gathered. */
  resource: number
  resourceGas: boolean
  structure: boolean
  speed: number
  makes: Make[]
}
export interface CatalogFacts {
  /** Index 0 is "no type". */
  types: TypeFacts[]
  races: { id: string; start: { type: number; count: number }[]; stock: [number, number]; foodCeiling: number }[]
}

type Entity = { namespace: string; typeId: string; entityId: string; fields: Record<string, any> }
const list = (value: any): { index: string; value: any }[] => Array.isArray(value) ? value : []
const flag = (value: any, name: string) => list(value).some(item => item.index === name && Number(item.value) === 1)
const keyed = (value: any, name: string) => Number(list(value).find(item => item.index === name)?.value ?? 0)

export function cutFacts(entities: Entity[]): CatalogFacts {
  const of = (namespace: string) => new Map(entities.filter(e => e.namespace === namespace).map(e => [e.entityId, e]))
  const units = of('Unit'), abils = of('Abil')
  const types: TypeFacts[] = [{ id: '', race: '', food: 0, cost: [0, 0], dropOff: false, harvests: false, resource: 0, resourceGas: false, structure: false, speed: 0, makes: [] }]
  const index = new Map<string, number>()
  const queue: string[] = []
  const typeOf = (id: string) => {
    if (!units.has(id)) return 0
    if (!index.has(id)) { index.set(id, types.length); types.push(undefined as never); queue.push(id) }
    return index.get(id)!
  }
  // What a unit's abilities let it do, with products still by id.
  const abilities = (f: Record<string, any>) => {
    const makes: (Omit<Make, 'product'> & { id: string })[] = []
    let harvests = false
    for (const link of list(f.AbilArray).map(item => item.value?.Link as string)) {
      const abil = abils.get(link)
      if (abil === undefined) continue
      if (abil.typeId === 'CAbilHarvest') harvests = true
      if (abil.typeId !== 'CAbilTrain' && abil.typeId !== 'CAbilBuild') continue
      for (const info of list(abil.fields.InfoArray)) {
        const made = abil.typeId === 'CAbilBuild' ? [info.value.Unit as string | undefined] : list(info.value.Unit).map(item => item.value as string)
        if (made[0] === undefined || !units.has(made[0])) continue
        makes.push({ kind: abil.typeId === 'CAbilBuild' ? 'build' : 'train', id: made[0], time: Number(info.value.Time ?? 0), count: made.length,
          requires: typeof info.value.Button?.Requirements === 'string' && info.value.Button.Requirements !== '',
          consumes: abil.typeId === 'CAbilBuild' ? flag(abil.fields.FlagArray, 'PeonKillFinish') : flag(abil.fields.Flags, 'KillOnFinish'),
          keeps: abil.typeId === 'CAbilBuild' && flag(abil.fields.FlagArray, 'PeonMaintained'),
          range: abil.typeId === 'CAbilBuild' ? Math.floor(Number(abil.fields.Range ?? 0)) : 0 })
      }
    }
    return { harvests, makes }
  }
  const dropOff = (f: Record<string, any>) => list(f.ResourceDropOff).some(item => Number(item.value) === 1)
  const races: CatalogFacts['races'] = entities.filter(e => e.namespace === 'Race' && list(e.fields.StartingUnitArray).length > 0).map(e => ({ id: e.entityId,
    start: list(e.fields.StartingUnitArray).map(item => ({ type: typeOf(item.value.Unit), count: Number(item.value.Count ?? 1) })).filter(unit => unit.type > 0),
    stock: [keyed(e.fields.StartingResource, 'Minerals'), keyed(e.fields.StartingResource, 'Vespene')] as [number, number],
    foodCeiling: Number(e.fields.FoodCeiling ?? 0) }))
  if (races.length === 0) {
    // A dump without the Race catalog does not say what a race starts with. Assume a start for
    // every race value that has a gatherer able to build its own drop-off: one such hall (the
    // cheapest), six gatherers, 50 of the main resource, and as many of the race's supply units
    // as it takes to cover them. Six, not twelve: the halls of these dumps feed ten or eleven.
    const byRace = new Map<string, Entity[]>()
    for (const unit of units.values()) byRace.set(String(unit.fields.Race ?? ''), [...(byRace.get(String(unit.fields.Race ?? '')) ?? []), unit])
    const cost = (unit: Entity) => keyed(unit.fields.CostResource, 'Minerals')
    for (const [raceId, own] of [...byRace].sort(([a], [b]) => a.localeCompare(b))) {
      const free = (unit: Entity) => abilities(unit.fields).makes.filter(make => !make.requires)
      const gatherer = own.find(unit => abilities(unit.fields).harvests && free(unit).some(make => make.kind === 'build' && dropOff(units.get(make.id)!.fields)))
      if (raceId === '' || gatherer === undefined) continue
      const hall = free(gatherer).filter(make => make.kind === 'build').map(make => units.get(make.id)!).filter(unit => dropOff(unit.fields)).sort((a, b) => cost(a) - cost(b))[0]!
      const missing = 6 * -Number(gatherer.fields.Food ?? 0) - Number(hall.fields.Food ?? 0)
      const trained = new Set(own.flatMap(unit => free(unit).filter(make => make.kind === 'train').map(make => make.id)))
      const supplier = own.find(unit => Number(unit.fields.Food ?? 0) > 0 && !flag(unit.fields.Attributes, 'Structure') && trained.has(unit.entityId))
      races.push({ id: raceId, stock: [50, 0], foodCeiling: 200, start: [{ type: typeOf(hall.entityId), count: 1 }, { type: typeOf(gatherer.entityId), count: 6 },
        ...(missing > 0 && supplier !== undefined ? [{ type: typeOf(supplier.entityId), count: Math.ceil(missing / Number(supplier.fields.Food)) }] : [])] })
    }
  }
  // A playable race's makers that nothing makes (larvae) are part of it too.
  const playable = new Set(races.map(race => race.id))
  for (const unit of units.values()) if (playable.has(String(unit.fields.Race)) && list(unit.fields.AbilArray).some(item => abils.get(item.value?.Link)?.typeId === 'CAbilTrain')) typeOf(unit.entityId)
  while (queue.length > 0) {
    const id = queue.shift()!, f = units.get(id)!.fields
    const { harvests, makes } = abilities(f)
    types[index.get(id)!] = { id, race: String(f.Race ?? ''), food: Number(f.Food ?? 0), cost: [keyed(f.CostResource, 'Minerals'), keyed(f.CostResource, 'Vespene')],
      dropOff: dropOff(f), harvests, resource: f.ResourceState === 'Raw' ? 1 : f.ResourceState === 'Harvestable' ? 2 : 0,
      resourceGas: f.ResourceType === 'Vespene', structure: flag(f.Attributes, 'Structure'), speed: Number(f.Speed ?? 0),
      makes: makes.map(({ id: product, ...make }) => ({ ...make, product: typeOf(product) })) }
  }
  return { types, races }
}

/** The facts of a catalog dump, cut once and kept beside it. */
export function loadFacts(catalogPath: string, factsPath = catalogPath.replace(/\.json$/u, '-facts.json'), raw?: { entities: Entity[] }): CatalogFacts {
  if (existsSync(factsPath)) return JSON.parse(readFileSync(factsPath, 'utf8'))
  const facts = cutFacts((raw ?? JSON.parse(readFileSync(catalogPath, 'utf8'))).entities)
  writeFileSync(factsPath, `${JSON.stringify(facts)}\n`)
  return facts
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [catalogPath, factsPath] = process.argv.slice(2)
  const raw = JSON.parse(readFileSync(catalogPath!, 'utf8'))
  const facts = cutFacts(raw.entities)
  writeFileSync(factsPath!, `${JSON.stringify(facts)}\n`)
  console.log(`${facts.types.length - 1} types, races ${facts.races.map(race => `${race.id}: ${race.start.map(unit => `${unit.count} ${facts.types[unit.type]!.id}`).join(' + ')}, stock ${race.stock}, food ${race.foodCeiling}`).join('; ')}`)
  for (const type of facts.types.slice(1).filter(type => type.dropOff || type.harvests || type.food > 0 || type.resource > 0 || type.makes.some(make => make.consumes)))
    console.log(`  ${type.id} [${type.race}] food ${type.food} cost ${type.cost} ${type.dropOff ? 'dropoff ' : ''}${type.harvests ? 'harvests ' : ''}${type.resource ? `resource ${type.resource}${type.resourceGas ? ' gas' : ''} ` : ''}makes ${type.makes.filter(make => !make.requires).map(make => `${facts.types[make.product]!.id}(${make.kind} ${make.time}s${make.consumes ? ' consumes' : ''}${make.keeps ? ' keeps' : ''})`).join(' ')}`)
}
