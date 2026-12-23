import { isDeepStrictEqual } from 'node:util'
import type { CatalogFacts } from './catalog-facts.ts'
import { localGoals } from './production-local.ts'

export type Morph = NonNullable<CatalogFacts['types'][number]['structureMorphs']>[number] & { origin: number }

export function catalogueRoute(morphs: Morph[], origin: number, goal: number) {
  const pending = new Map([[origin, [] as Morph[]]])
  for (const [from, taken] of pending) {
    for (const morph of morphs.filter(edge => edge.origin === from)) {
      if (pending.has(morph.product)) continue
      const path = [...taken, morph]
      if (morph.product === goal) return path
      pending.set(morph.product, path)
    }
  }
  return []
}


export function completeUnitGate(facts: CatalogFacts, requirement?: string) {
  if (!requirement) return []
  const gate = facts.morphGates?.[requirement]
  if (!gate) return
  const pending = [{ name: gate.use, ancestors: [] as string[] }]
  const units = []
  for (const { name, ancestors } of pending) {
    if (ancestors.includes(name) || pending.length > 256) return
    const node = gate.nodes[name]
    if (node?.kind === 'CRequirementAnd') {
      for (const child of node.operands) pending.push({ name: child, ancestors: [...ancestors, name] })
    } else if (node?.kind === 'CRequirementCountUnit' && node.count?.state === 'CompleteOnly') {
      const { link, unlock } = node.count
      const exact = facts.types.findIndex(type => type.id === link)
      const aliases = facts.morphAliases?.[link]
      const unlocked = unlock ? facts.types.findIndex(type => type.id === unlock) : -1
      const satisfiers = exact > 0 ? [exact] : aliases
      const target = unlocked > 0 && exact <= 0 ? unlocked : satisfiers?.[0]
      if (!target || !satisfiers?.includes(target)) return
      units.push({ target, satisfiers })
    } else return
  }
  return [...units]
}


export function catalogueMorphs(facts: CatalogFacts) {
  return facts.types.flatMap((type, origin) => type.structureMorphs?.map(morph => ({ origin, ...morph })) ?? [])
}

export function morphPrice(facts: CatalogFacts, hop: Morph) {
  const { origin, product } = hop
  const from = facts.types[origin]!, to = facts.types[product]!
  return hop.execution?.abilityFeeOnly ??
    to.cost.map((amount, resource) => amount >= from.cost[resource]! ? amount - from.cost[resource]! : amount)
}

// A structure stays on the same site with the same food, worker roles and queue.
// An existing spawn pool can carry across forms with identical rules.
// Exclude relocations, spatial validators and ambiguous commands.
export function productionMorphs(facts: CatalogFacts) {
  const all = catalogueMorphs(facts)
  const roots = facts.races.flatMap(r => r.start.map(u => u.type)).filter(i => facts.types[i]?.dropOff)
  const needed = new Set(facts.types.flatMap(t => t.makes.flatMap(m => m.technology?.units ?? [])))
  const possible = all.filter(h => {
    const from = facts.types[h.origin]!, to = facts.types[h.product]!
    return from.structure && to?.structure && from.dropOff === to.dropOff && isDeepStrictEqual(from.spawn, to.spawn) &&
      from.food === to.food && !roots.includes(h.product) && !!h.execution?.button && !h.execution.automatic &&
      h.execution.validators.every(id => h.execution!.placed?.includes(id)) && Number.isSafeInteger(h.time) && h.time! > 0 &&
      all.filter(m => m.origin === h.origin && (m.ability === h.ability || m.product === h.product)).length === 1 &&
      morphPrice(facts, h).every(n => Number.isSafeInteger(n) && n >= 0) &&
      completeUnitGate(facts, h.requirement) !== undefined
  })
  const supported = possible.filter(h => facts.types[h.origin]!.dropOff)
  const routes = new Map<number, number>()
  const used = new Set<Morph>()
  for (const target of needed) {
    const paths = [...new Set(roots)].map(r => catalogueRoute(supported, r, target)).filter(path => path.length)
    if (paths.length !== 1) continue
    for (const hop of paths[0]!) {
      routes.set(hop.product, paths[0]![0]!.origin)
      used.add(hop)
    }
  }
  // A shape that recipes ask of their own maker, or of the structure that gives the maker a behaviour: from the one shape
  // somebody builds, with the changes between the shapes of the same structure.
  const goals = localGoals(facts)
  if (goals.size) {
    const others = possible.filter(h => !facts.types[h.origin]!.dropOff)
    const built = new Set(facts.types.flatMap(t => t.makes.flatMap(m => m.kind === 'build' ? [m.product] : [])))
    for (const goal of goals) {
      if (built.has(goal)) continue
      const paths = [...built].map(from => catalogueRoute(others, from, goal)).filter(path => path.length)
      if (paths.length !== 1) continue
      for (const hop of paths[0]!) {
        routes.set(hop.product, paths[0]![0]!.origin)
        used.add(hop)
      }
    }
    for (const hop of others) if (routes.has(hop.origin) && routes.get(hop.origin) === routes.get(hop.product)) used.add(hop)
  }
  return { routes, edges: [...used] }
}
