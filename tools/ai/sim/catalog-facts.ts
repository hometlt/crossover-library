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
import { createHash } from 'node:crypto'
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
  /** One unconditional, timed catalog spawn rule. Counts are units per parent. */
  spawn?: { product: number; count: number; start: number; max: number; period: number }
}
export interface CatalogFacts {
  /** Index 0 is "no type". */
  types: TypeFacts[]
  races: { id: string; start: { type: number; count: number }[]; stock: [number, number]; foodCeiling: number }[]
}

type Entity = { namespace: string; typeId: string; entityId: string; fields: Record<string, any> }
const list = (value: any): { index: string; value: any }[] => Array.isArray(value) ? value : []
const catalogOf = (entities: Entity[], namespace: string) => new Map(entities.filter(e => e.namespace === namespace).map(e => [e.entityId, e]))
const flag = (value: any, name: string) => list(value).some(item => item.index === name && Number(item.value) === 1)
const keyed = (value: any, name: string) => Number(list(value).find(item => item.index === name)?.value ?? 0)

// Use the same explicit list or direct catalog fields as the in-game research valuation.
const directUpgradeFields = new Set([
  'LifeMax', 'LifeStart', 'LifeArmor', 'LifeArmorLevel', 'ShieldsMax', 'ShieldArmor', 'ShieldArmorLevel',
  'EnergyMax', 'LifeRegenRate', 'ShieldRegenRate', 'EnergyRegenRate', 'Speed', 'Mover',
])
const directWeaponFields = new Set(['Period', 'Range', 'MinimumRange', 'Level', 'TargetFilters'])
const directEffectFields = new Set(['Amount', 'AmmoUnit', 'ImpactEffect'])
function upgradeAffectedUnits(upgrade: Entity, units: Map<string, Entity>, weaponUsers: Map<string, string[]>, effectUsers: Map<string, string[]>, abils: Map<string, Entity>) {
  const explicit = list(upgrade.fields.AffectedUnitArray)
  let weaponMatched = false
  const training = new Map<string, { unit: string; ability: string; entry: string; distinguishable: boolean }>()
  const names = explicit.length > 0 ? explicit.map(entry => entry.value) : list(upgrade.fields.EffectArray).flatMap(entry => {
    const ref = entry.value?.Reference
    if (typeof ref !== 'string') return []
    const [namespace, name, field] = ref.split(',')
    if (namespace === 'Weapon' && directWeaponFields.has(field)) {
      const users = weaponUsers.get(name) ?? []
      if (users.length > 0) weaponMatched = true
      return users
    }
    if (namespace === 'Effect' && field &&
        (directEffectFields.has(field) || ['AttributeBonus[', 'AttributeFactor[', 'AreaArray['].some(prefix => field.startsWith(prefix)))) {
      const users = effectUsers.get(name) ?? []
      if (users.length > 0) weaponMatched = true
      return users
    }
    if (namespace === 'Abil' && field) {
      const abil = abils.get(name)
      const command = /^InfoArray\[(Train[0-9]+)\]\.Time$/u.exec(field)?.[1]
      if (abil?.typeId !== 'CAbilTrain' || !command) return []
      const info = list(abil.fields.InfoArray).find(row => row.index === command)?.value
      const before = Number(info?.Time)
      const value = Number(entry.value.Value)
      const operation = entry.value.Operation
      let after = before
      if (operation === 'Subtract') after = before - value
      else if (operation === 'Add') after = before + value
      else if (operation === 'Multiply') after = before * value
      else if (operation === 'Set') after = value
      if (after >= 0 && after < before) {
        for (const product of list(info.Unit).map(row => row.value)) {
          if (typeof product !== 'string' || !units.has(product)) continue
          const distinguishable = !list(abil.fields.InfoArray).some(row =>
            row.index !== command && list(row.value?.Unit).some(unit => unit.value === product))
          const recipe = { unit: product, ability: name, entry: command, distinguishable }
          training.set(JSON.stringify(recipe), recipe)
        }
      }
      return []
    }
    if (namespace !== 'Unit' || !field) return []
    return directUpgradeFields.has(field) || field.startsWith('CostResource[') || field.startsWith('SightBonus[')
      ? [name] : []
  })
  const combat = names.filter(name => typeof name === 'string' && units.has(name))
  return {
    source: explicit.length > 0 ? 'affected-unit-array' : weaponMatched ? 'direct-unit-or-weapon-effects' :
      combat.length === 0 && training.size > 0 ? 'production-time-effects' : 'direct-unit-effects',
    types: [...new Set(combat.length > 0 ? combat : [...training.values()].map(recipe => recipe.unit))].sort(),
    ...(combat.length === 0 && training.size > 0 ? { trainingRecipes: [...training.values()] } : {}),
  }
}

export function cutFacts(entities: Entity[], raceId?: string): CatalogFacts {
  const units = catalogOf(entities, 'Unit'), abils = catalogOf(entities, 'Abil')
  const behaviors = catalogOf(entities, 'Behavior')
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
  const races: CatalogFacts['races'] = entities.filter(e => e.namespace === 'Race' && (!raceId || e.entityId === raceId) &&
    list(e.fields.StartingUnitArray).length > 0).map(e => ({ id: e.entityId,
    start: list(e.fields.StartingUnitArray).map(item => ({ type: typeOf(item.value.Unit), count: Number(item.value.Count ?? 1) })).filter(unit => unit.type > 0),
    stock: [keyed(e.fields.StartingResource, 'Minerals'), keyed(e.fields.StartingResource, 'Vespene')] as [number, number],
    foodCeiling: Number(e.fields.FoodCeiling ?? 0) }))
  if (raceId && races.length === 0) throw new Error(`No catalog starting units for ${raceId}`)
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
    let spawn: TypeFacts['spawn']
    for (const link of list(f.BehaviorArray)) {
      const behavior = behaviors.get(link.value?.Link)
      if (behavior?.typeId !== 'CBehaviorSpawn') continue
      for (const {value} of list(behavior.fields.InfoArray)) {
        if (!value || !units.has(value.Unit) || value.Requirements || value.Effect) continue
        const period = Number(value.Delay), max = Number(value.MaxCount), count = Number(value.Count ?? 1)
        const start = Number(value.StartCount ?? 0)
        if (!Number.isFinite(period) || period <= 0 || !Number.isSafeInteger(max) || max <= 0 ||
            !Number.isSafeInteger(count) || count <= 0 || !Number.isSafeInteger(start) || start < 0) continue
        spawn = { product: typeOf(value.Unit), count, start: Math.min(start, max), max, period }
        break
      }
      if (spawn) break
    }
    types[index.get(id)!] = { id, race: String(f.Race ?? ''), food: Number(f.Food ?? 0), cost: [keyed(f.CostResource, 'Minerals'), keyed(f.CostResource, 'Vespene')],
      dropOff: dropOff(f), harvests, resource: f.ResourceState === 'Raw' ? 1 : f.ResourceState === 'Harvestable' ? 2 : 0,
      resourceGas: f.ResourceType === 'Vespene', structure: flag(f.Attributes, 'Structure'), speed: Number(f.Speed ?? 0),
      makes: makes.map(({ id: product, ...make }) => ({ ...make, product: typeOf(product) })), ...(spawn && { spawn }) }
  }
  return { types, races }
}

/** Walk resolved production links from melee starting units. Keep a source for every candidate. */
export function cutTechTargets(entities: Entity[], race: string) {
  const units = catalogOf(entities, 'Unit'), abils = catalogOf(entities, 'Abil')
  const behaviors = catalogOf(entities, 'Behavior'), upgrades = catalogOf(entities, 'Upgrade')
  const raceEntry = catalogOf(entities, 'Race').get(race)
  if (!raceEntry) throw new Error(`Missing race ${race} in the catalog`)
  const queue = list(raceEntry.fields.StartingUnitArray).map(item => item.value?.Unit as string).filter(Boolean)
  if (queue.length === 0) throw new Error(`No catalog starting units for ${race}`)
  const visited = new Set<string>()
  const warnings = new Set<string>()
  const sources = new Map<string, { maker: string; ability: string; kind: string; entry: string; requirement?: string }[]>()
  const production = new Set(['CAbilBuild', 'CAbilTrain', 'CAbilWarpTrain', 'CAbilMorph', 'CAbilMorphPlacement', 'CAbilResearch'])
  while (queue.length > 0) {
    const maker = queue.shift()!
    if (visited.has(maker)) continue
    visited.add(maker)
    const unit = units.get(maker)
    if (!unit) { warnings.add(`Missing Unit ${maker}`); continue }
    // A passive spawn opens its unit's production, but the spawn itself is not an AI order.
    for (const entry of list(unit.fields.BehaviorArray)) {
      const behavior = behaviors.get(entry.value?.Link)
      if (!behavior && entry.value?.Link) warnings.add(`Missing Behavior ${entry.value.Link} on ${maker}`)
      if (behavior?.typeId !== 'CBehaviorSpawn') continue
      for (const item of list(behavior.fields.InfoArray)) {
        if (typeof item.value?.Unit === 'string' && item.value.Unit) queue.push(item.value.Unit)
      }
    }
    for (const entry of list(unit.fields.AbilArray)) {
      const id = entry.value?.Link
      if (typeof id !== 'string' || !id) continue
      const ability = abils.get(id)
      if (!ability) { warnings.add(`Missing Abil ${id} on ${maker}`); continue }
      if (ability.typeId === 'CAbilSpecialize') {
        warnings.add(`Review trigger-driven outputs for ${maker} / ${id}; placement recipes may cover them`)
      }
      if (!production.has(ability.typeId)) continue
      const research = ability.typeId === 'CAbilResearch'
      for (const item of list(ability.fields.InfoArray)) {
        const info = item.value
        const raw = research ? info?.Upgrade : info?.Unit
        const products = typeof raw === 'string' ? [raw] : list(raw).map(cell => cell.value)
        for (const name of new Set(products)) {
          if (typeof name !== 'string' || !name || name === '$Null' || (!research && name === maker)) continue
          if (!(research ? upgrades : units).has(name)) {
            warnings.add(`Missing ${research ? 'Upgrade' : 'Unit'} ${name} from ${maker} / ${id}`)
            continue
          }
          const requirement = info?.Button?.Requirements
          const row = { maker, ability: id, kind: ability.typeId, entry: item.index, ...(typeof requirement === 'string' && requirement ? { requirement } : {}) }
          const rows = sources.get(name) ?? []
          if (!rows.some(other => other.maker === row.maker && other.ability === row.ability && other.entry === row.entry && other.requirement === row.requirement)) rows.push(row)
          sources.set(name, rows)
          if (!research && !visited.has(name)) queue.push(name)
        }
      }
    }
  }
  if (sources.size === 0) {
    const detail = [...warnings].sort().join(', ')
    throw new Error(`No production targets for ${race}${detail ? ': ' + detail : '; use a complete resolved melee catalog'}`)
  }
  const weaponUsers = new Map<string, string[]>()
  for (const [unitId, unit] of units) {
    for (const { value } of list(unit.fields.WeaponArray)) {
      const weapon = value?.Link
      if (typeof weapon !== 'string' || !weapon || weapon === '$Null') continue
      const users = weaponUsers.get(weapon) ?? []
      users.push(unitId)
      weaponUsers.set(weapon, users)
    }
  }
  const effectUsers = new Map<string, string[]>()
  for (const weapon of catalogOf(entities, 'Weapon').values()) {
    const users = weaponUsers.get(weapon.entityId)
    if (!users) continue
    for (const effect of [weapon.fields.Effect, weapon.fields.DisplayEffect]) {
      if (typeof effect !== 'string' || !effect || effect === '$Null') continue
      const linked = effectUsers.get(effect) ?? []
      linked.push(...users)
      effectUsers.set(effect, linked)
    }
  }
  const upgradeAffected = Object.fromEntries([...sources].flatMap(([name, recipes]) => {
    const upgrade = upgrades.get(name)
    if (!upgrade || !recipes.some(recipe => recipe.kind === 'CAbilResearch')) return []
    const affected = upgradeAffectedUnits(upgrade, units, weaponUsers, effectUsers, abils)
    return affected.types.length > 0 ? [[name, affected]] : []
  }))
  return { targets: [...sources.keys()].sort(), sources: Object.fromEntries(sources), upgradeAffected, warnings: [...warnings].sort() }
}

/** The facts of a catalog dump, cut once and kept beside it. */
export function loadFacts(catalogPath: string, factsPath = catalogPath.replace(/\.json$/u, '-facts.json'), raw?: { entities: Entity[] }): CatalogFacts {
  if (existsSync(factsPath)) return JSON.parse(readFileSync(factsPath, 'utf8'))
  const facts = cutFacts((raw ?? JSON.parse(readFileSync(catalogPath, 'utf8'))).entities)
  writeFileSync(factsPath, `${JSON.stringify(facts)}\n`)
  return facts
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [catalogPath, factsPath, mode] = process.argv.slice(2)
  const bytes = readFileSync(catalogPath!)
  const raw = JSON.parse(bytes.toString('utf8'))
  if (mode?.startsWith('--tech-targets=')) {
    const races = [...new Set(mode.slice('--tech-targets='.length).split(',').filter(Boolean))]
    if (races.length === 0) throw new Error('Select at least one Race id')
    const targets = Object.create(null)
    const provenance = Object.create(null)
    for (const race of races) {
      if (race === '$catalog') throw new Error('Reserved Race id')
      const { targets: names, sources, upgradeAffected, warnings } = cutTechTargets(raw.entities, race)
      targets[race] = names
      provenance[race] = { sources, upgradeAffected, warnings }
      console.log(`${race}: ${names.length} candidates, ${warnings.length} catalog warnings`)
    }
    targets.$catalog = { input: catalogPath, sha256: createHash('sha256').update(bytes).digest('hex'), races: provenance }
    writeFileSync(factsPath!, `${JSON.stringify(targets, null, 2)}\n`)
    process.exit(0)
  }
  const facts = cutFacts(raw.entities)
  writeFileSync(factsPath!, `${JSON.stringify(facts)}\n`)
  console.log(`${facts.types.length - 1} types, races ${facts.races.map(race => `${race.id}: ${race.start.map(unit => `${unit.count} ${facts.types[unit.type]!.id}`).join(' + ')}, stock ${race.stock}, food ${race.foodCeiling}`).join('; ')}`)
  for (const type of facts.types.slice(1).filter(type => type.dropOff || type.harvests || type.food > 0 || type.resource > 0 || type.makes.some(make => make.consumes)))
    console.log(`  ${type.id} [${type.race}] food ${type.food} cost ${type.cost} ${type.dropOff ? 'dropoff ' : ''}${type.harvests ? 'harvests ' : ''}${type.resource ? `resource ${type.resource}${type.resourceGas ? ' gas' : ''} ` : ''}makes ${type.makes.filter(make => !make.requires).map(make => `${facts.types[make.product]!.id}(${make.kind} ${make.time}s${make.consumes ? ' consumes' : ''}${make.keeps ? ' keeps' : ''})`).join(' ')}`)
}
