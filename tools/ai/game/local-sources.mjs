// What a recipe asks of its own maker, and who can give it: a shape of the maker, an attached structure, or a behaviour
// that a structure carries itself, spreads over an area, or puts on the maker that built it. Read from the catalog
// alone; what is not found here is not guessed, a profile or a handler of the faction names it.
const children = (node, key) => node?.children.filter(child => child.name === key && child.attributes.removed !== '1') ?? []
const read = (node, key) => node?.attributes[key] ?? children(node, key)[0]?.attributes.value
const real = link => typeof link === 'string' && link !== '' && link !== '$Null'
const DEPTH = 8
const FOLLOW = ['EffectArray', 'InitialEffect', 'PeriodicEffectArray', 'FinalEffect', 'ExpireEffect', 'ImpactEffect', 'CaseDefault']

// Leaves of a requirement's Use tree that count something at the maker. `any` marks a leaf below an Or.
export function makerNeeds(catalog, requirement) {
  const needs = []
  const visit = (id, any, depth) => {
    const found = real(id) && depth < DEPTH ? catalog.resolve('RequirementNode', id) : null
    if (!found) return
    const kind = found.typeId ?? found.element.name
    const count = children(found.element, 'Count')[0]
    const link = read(count, 'Link')
    if (['CRequirementCountUnit', 'CRequirementCountBehavior'].includes(kind) && read(count, 'State') === 'CompleteOnlyAtUnit' && real(link)) {
      needs.push({ kind: kind === 'CRequirementCountUnit' ? 'unit' : 'behavior', link, ...(any && { any: true }) })
    } else if (['CRequirementAnd', 'CRequirementOr'].includes(kind)) {
      for (const { attributes } of children(found.element, 'OperandArray')) visit(attributes.value, any || kind === 'CRequirementOr', depth + 1)
    }
  }
  const element = real(requirement) ? catalog.resolve('Requirement', requirement)?.element : null
  for (const node of children(element, 'NodeArray')) if (node.attributes.index === 'Use') visit(read(node, 'Link'), false, 0)
  return needs
}

// What switches a carried behaviour on: the power field its validators ask for, and whether they ask for anything else.
function switchedBy(catalog, behavior) {
  const buff = catalog.resolve('Behavior', behavior)?.element
  let field, other = false
  for (const row of ['DisableValidatorArray', 'RemoveValidatorArray'].flatMap(key => children(buff, key))) {
    if (!real(row.attributes.value)) continue
    const check = catalog.resolve('Validator', row.attributes.value)
    const node = check?.element
    if ((check?.typeId ?? node?.name) === 'CValidatorLocationComparePower' && ['GE', 'GT'].includes(read(node, 'Compare')) &&
      real(read(node, 'PowerSource')) && field === undefined) field = read(node, 'PowerSource')
    else other = true
  }
  return { field, other }
}

// Every way a structure gives one of the wanted behaviours: { behavior, via: 'self' | 'area' | 'build' | 'ability', ... }.
// `fields`: power field -> the behaviours it switches on at whoever carries them (switchedBy); those are not given by the
// carrier. `conditional` marks a carried behaviour that asks for something this file does not read.
export function behaviorSources(catalog, unit, wanted, fields = new Map()) {
  const sources = new Map()
  const add = (behavior, source) => {
    const row = { behavior, ...source }
    sources.set(JSON.stringify(row), row)
  }
  const behaviorEffects = (id, route, seen, depth) => {
    const buff = catalog.resolve('Behavior', id)?.element
    for (const key of ['InitialEffect', 'PeriodicEffect']) effect(read(buff, key), route, seen, depth + 1)
  }
  const effect = (id, route, seen, depth) => {
    if (!real(id) || depth > DEPTH || seen.has(id)) return
    const found = catalog.resolve('Effect', id)
    if (!found) return
    const node = found.element, next = new Set(seen).add(id)
    if ((found.typeId ?? node.name) === 'CEffectApplyBehavior') {
      const behavior = read(node, 'Behavior')
      if (wanted.has(behavior)) add(behavior, route.radius === undefined || route.via !== 'self' ? route : { via: 'area', radius: route.radius })
      else if (real(behavior)) behaviorEffects(behavior, route, next, depth)
      return
    }
    for (const area of children(node, 'AreaArray')) {
      const radius = Number(read(area, 'Radius'))
      effect(read(area, 'Effect'), Number.isFinite(radius) && radius > 0 ? { ...route, radius } : route, next, depth + 1)
    }
    for (const row of children(node, 'CaseArray')) effect(read(row, 'Effect'), route, next, depth + 1)
    for (const key of FOLLOW) for (const row of children(node, key)) effect(row.attributes.value, route, next, depth + 1)
  }
  const element = catalog.resolve('Unit', unit)?.element
  for (const row of children(element, 'BehaviorArray')) {
    const link = read(row, 'Link')
    if (!real(link)) continue
    if (wanted.has(link)) {
      const { field, other } = switchedBy(catalog, link)
      if (field === undefined) add(link, { via: 'self', ...(other && { conditional: true }) })
    }
    for (const behavior of fields.get(link) ?? []) {
      const radius = Number(read(catalog.resolve('Behavior', link)?.element, 'Radius'))
      add(behavior, { via: 'area', ...(radius > 0 && { radius }), power: link })
    }
    behaviorEffects(link, { via: 'self' }, new Set(), 0)
  }
  for (const row of children(element, 'AbilArray')) {
    const ability = read(row, 'Link')
    const found = real(ability) ? catalog.resolve('Abil', ability) : null
    if (!found) continue
    if ((found.typeId ?? found.element.name) === 'CAbilBuild') {
      const products = children(found.element, 'InfoArray').map(info => read(info, 'Unit')).filter(real)
      for (const event of children(found.element, 'EffectArray')) {
        if (event.attributes.index === 'Finish') effect(event.attributes.value, { via: 'build', ability, products }, new Set(), 0)
      }
    } else for (const row of children(found.element, 'Effect')) effect(row.attributes.value, { via: 'ability', ability }, new Set(), 0)
  }
  return [...sources.values()]
}

// { needs: requirement -> leaves, sources: behaviour -> givers } of one faction's facts, or null when no recipe asks its maker for anything.
export function localProduction(catalog, facts) {
  const needs = {}
  for (const { technology } of facts.types.flatMap(type => type.makes ?? [])) {
    if (!technology || Object.hasOwn(needs, technology.requirement)) continue
    const leaves = makerNeeds(catalog, technology.requirement)
    if (leaves.length) needs[technology.requirement] = leaves
  }
  if (!Object.keys(needs).length) return null
  const wanted = new Set(Object.values(needs).flat().filter(need => need.kind === 'behavior').map(need => need.link))
  const sources = {}, fields = new Map()
  for (const behavior of wanted) {
    const { field } = switchedBy(catalog, behavior)
    if (field !== undefined) fields.set(field, [...fields.get(field) ?? [], behavior])
  }
  for (const { id, structure } of wanted.size ? facts.types : []) {
    if (!structure) continue
    for (const { behavior, ...source } of behaviorSources(catalog, id, wanted, fields)) (sources[behavior] ??= []).push({ unit: id, ...source })
  }
  return { needs, sources }
}
