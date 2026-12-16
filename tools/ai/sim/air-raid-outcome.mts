// Turn orders observed in the Galaxy port into a paired, deterministic raid on one hall.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync as read, writeFileSync as write } from 'node:fs'
import { pathToFileURL } from 'node:url'
import type { BattleWeapon, CatalogFacts, TypeFacts } from './catalog-facts.ts'

type FighterFacts = TypeFacts & { battle: NonNullable<TypeFacts['battle']> }
type Position = readonly [number, number]
type Reply = { unit: FighterFacts; readyAt: number; count: number; position: Position; hold?: boolean; interceptSlot?: number
  behaviorCounts?: Readonly<Record<string, number>>; occupied?: boolean }
type Actor = {
  id: number; side: 'base' | 'defender' | 'raider'; facts: FighterFacts; readyAt: number
  x: number; y: number; life: number; shields: number; next: number; traits: Set<string>; hold: boolean; interceptSlot?: number
  behaviorCounts?: Reply['behaviorCounts']
  occupied?: boolean
}
type Impact = { from: Actor; target: Actor; hit: BattleWeapon['hits'][number] }
const TICKS = 16
const FLIGHT = 0.25
const raid = { entries: 3, start: 12, spacing: 1.5, seconds: 90 }

export function selectAirRaces<T>(races: Record<string, T>, flags: string[]) {
  const selected = new Set(flags.map(flag => flag.slice('--race='.length)))
  assert.equal(selected.size, flags.length, 'Duplicate race filter')
  for (const race of selected) assert.ok(Object.hasOwn(races, race), 'Race is absent from the battle catalogue: ' + race)
  return Object.entries(races).filter(([race]) => selected.size === 0 || selected.has(race))
}

function fighter(type: TypeFacts | undefined): FighterFacts {
  assert.ok(type?.battle && [type.battle.life, type.battle.armor, type.battle.shields, type.battle.shieldArmor, type.battle.radius, type.speed]
    .every(value => Number.isFinite(value) && value >= 0) && type.battle.life > 0, 'Missing body facts for ' + (type?.id ?? 'unit'))
  return type as FighterFacts
}

const supports = (traits: Set<string>, filters: string) => {
  const [required = '', excluded = ''] = filters.toLowerCase().split(';')
  const terms = (side: string) => side.split(',').map(term => term.trim()).filter(term => term && term !== '-')
  return terms(required).every(term => traits.has(term)) && terms(excluded).every(term => !traits.has(term))
}
const distance = (from: Actor, to: Actor) => Math.hypot(from.x - to.x, from.y - to.y)
const edgeDistance = (from: Actor, to: Actor) => Math.max(0, distance(from, to) - from.facts.battle.radius - to.facts.battle.radius)

function battleTraits(facts: TypeFacts) {
  const traits = new Set(facts.battle?.attributes.map(attribute => attribute.toLowerCase()))
  traits.add(facts.combat?.flies ? 'air' : 'ground')
  if (facts.structure) traits.add('structure')
  traits.add('visible')
  traits.add('enemy')
  return traits
}

function casterBehaviors(unit: FighterFacts, targetTraits: Set<string>) {
  const result = unit.battle.weapons.filter(weapon => supports(targetTraits, weapon.filters)).flatMap(weapon =>
    weapon.hits.filter(hit => supports(targetTraits, hit.filters)).flatMap(hit => hit.validators))
  return result.filter(rule => 'behavior' in rule)
}

function matchingHits(weapon: BattleWeapon, caster: Pick<Actor, 'traits' | 'behaviorCounts'>,
  target: Pick<Actor, 'traits'>, centres: number) {
  return weapon.hits.filter(hit => supports(target.traits, hit.filters) && hit.validators.every(condition => {
    if ('behavior' in condition) return caster.behaviorCounts?.[condition.behavior] === condition.count
    if ('filters' in condition) return supports(condition.subject === 'caster' ? caster.traits : target.traits, condition.filters)
    switch (condition.operator) {
      case 'LE': return centres <= condition.distance
      case 'LT': return centres < condition.distance
      case 'GE': return centres >= condition.distance
      case 'GT': return centres > condition.distance
    }
  }))
}

export function raidWeaponStats(unit: TypeFacts, target: TypeFacts) {
  if (!unit.battle || !target.battle || unit.battle.requiresOccupant) return
  const traits = battleTraits(fighter(target))
  const caster = { traits: battleTraits(unit) }
  const radii = unit.battle.radius + target.battle.radius
  const options = unit.battle.weapons.filter(weapon => supports(traits, weapon.filters)).map(weapon => {
    // The raid uses edge range for firing and centre distance for validators.
    // Each threshold and each open interval can admit a different set of hits.
    const thresholds = weapon.hits.flatMap(h => h.validators.flatMap(v => 'distance' in v ? [v.distance] : []))
    const minimum = weapon.minimum ?? 0
    const low = radii + minimum, high = radii + weapon.range
    const samples = [low]
    if (minimum > weapon.range || (thresholds.length && !Number.isFinite(radii))) samples.length = 0
    else if (thresholds.length) {
      const edges = [...new Set([low, high, ...thresholds.filter(x => x > low && x < high)])].sort((a, b) => a - b)
      for (let i = 1; i < edges.length; i++) samples.push((edges[i - 1] + edges[i]) / 2, edges[i])
    }
    let hit = 0
    for (const centres of samples) {
      const damage = matchingHits(weapon, caster, { traits }, centres)
        .reduce((sum, entry) => sum + Object.entries(entry.bonuses).reduce((total, [attribute, amount]) =>
          traits.has(attribute.toLowerCase()) ? total + amount : total, entry.damage), 0)
      hit = Math.max(hit, damage)
    }
    return { rate: hit / weapon.period, range: weapon.range }
  }).filter(option => option.rate > 0).sort((a, b) => b.rate - a.rate)
  return options[0]
}

function receive(target: Actor, hit: Impact['hit'], fraction: number) {
  const raw = fraction * Object.entries(hit.bonuses).reduce((value, [attribute, amount]) =>
    target.traits.has(attribute.toLowerCase()) ? value + amount : value, hit.damage)
  if (!(raw > 0)) return 0
  const before = target.life + target.shields
  let remaining = raw
  if (target.shields > 0) {
    const againstShields = Math.max(0.5, raw - target.facts.battle.shieldArmor)
    const removed = Math.min(target.shields, againstShields)
    target.shields -= removed
    remaining = againstShields - removed
  }
  if (remaining > 0) target.life = Math.max(0, target.life - Math.max(0.5, remaining - target.facts.battle.armor))
  return before - target.life - target.shields
}

function impactRecipients({ from, target, hit }: Impact, active: Actor[]) {
  const recipients = [{ unit: target, fraction: 1, splash: false }]
  const area = hit.area
  if (!area) return recipients
  const radius = target.facts.battle.radius
  const extension = area.extendByTargetRadius ? radius : 0
  // Count a hit only within reach of every allowed offset of the centre. The model has no facing data.
  const centreUncertainty = area.offsetByTargetRadius ? radius : 0
  const unshifted = !area.offsetByTargetRadius && !area.extendByTargetRadius
  // A full-share centre already received its direct hit.
  const excludeTarget = area.excludeTarget || (unshifted && area.rings[0]?.fraction === 1)
  for (const unit of active) {
    if (unit.life <= 0 || (unit === target && excludeTarget) || (unit === from && area.excludeSource)) continue
    const recipientRadius = unshifted ? unit.facts.battle.radius : 0
    const separation = distance(target, unit) + centreUncertainty - extension - recipientRadius
    const ring = area.rings.find(candidate => separation <= candidate.radius)
    if (!ring || ring.fraction <= 0) continue
    const friendly = (unit.side === 'raider') === (from.side === 'raider')
    const traits = friendly ? new Set(unit.traits) : unit.traits
    if (friendly) {
      traits.delete('enemy')
      traits.add('player')
      if (unit === from) traits.add('self')
    }
    if (supports(traits, area.filters)) recipients.push({ unit, fraction: ring.fraction, splash: true })
  }
  return recipients
}

export function simulateRaid(aircraft: FighterFacts, home: FighterFacts, reply?: Reply | Reply[], start = raid.start) {
  const units: Actor[] = []
  function spawn(facts: FighterFacts, side: Actor['side'], position: Position, readyAt = 0, hold = false, interceptSlot?: number,
    behaviorCounts?: Reply['behaviorCounts'], occupied?: boolean) {
    const actor: Actor = { side, facts, id: units.length, readyAt, x: position[0], y: position[1],
      life: facts.battle.life, shields: facts.battle.shields, next: 0, traits: battleTraits(facts), hold, interceptSlot, behaviorCounts, occupied }
    units.push(actor)
    return actor
  }
  const base = spawn(home, 'base', [0, 0])
  for (let i = 0; i < raid.entries; i++) spawn(aircraft, 'raider', [start, (i - 1) * raid.spacing])
  const defenders = reply ? (Array.isArray(reply) ? reply : [reply]) : []
  for (const group of defenders) {
    for (let i = 0; i < group.count; i++) spawn(group.unit, 'defender',
      [group.position[0], group.position[1] + (i - (group.count - 1) / 2) * 0.75], group.readyAt, group.hold,
      group.interceptSlot, group.behaviorCounts, group.occupied)
  }
  const launched = new Map<number, Impact[]>()
  const losses: { side: Actor['side']; type: string; second: number }[] = []
  let inflicted = 0, firstDamage: number | null = null, baseDamage = 0
  const events: { type: string; target: string; second: number; damage: number; splash?: true }[] = []
  for (let frame = 0; frame <= raid.seconds * TICKS; frame++) {
    const second = frame / TICKS
    const active = units.filter(actor => actor.life > 0 && actor.readyAt <= second)
    const enemies = active.filter(actor => actor.side === 'raider')
    if (enemies.length === 0 || base.life <= 0) break
    const movement: { actor: Actor; dx: number; dy: number }[] = []
    for (const actor of active) {
      if (actor.side === 'base' || (actor.facts.battle.requiresOccupant && !actor.occupied)) continue
      const targets = actor.side === 'raider' ? [base] : [...enemies].sort((a, b) => distance(actor, a) - distance(actor, b) || a.id - b.id)
      const inDefenceArea = (enemy: Actor) => distance(base, enemy) <= 20 && distance(actor, enemy) <= 10
      const intercept = actor.interceptSlot === undefined || distance(base, actor) > 20 ? undefined :
        targets.find(enemy => enemy.id === actor.interceptSlot! + 1 && inDefenceArea(enemy)) ?? targets.find(inDefenceArea)
      if (intercept) actor.interceptSlot = intercept.id - 1
      const target = intercept ?? targets.find(enemy => actor.facts.battle.weapons.some(weapon => supports(enemy.traits, weapon.filters)))
      if (!target) continue
      const centres = distance(actor, target), reach = edgeDistance(actor, target)
      const choices = actor.facts.battle.weapons.filter(weapon => supports(target.traits, weapon.filters))
      const inRange = choices.filter(weapon => reach >= weapon.minimum - 1e-6 && reach <= weapon.range + 1e-6)
      const weapon = inRange.find(option => matchingHits(option, actor, target, centres).length > 0)
      if (weapon) {
        if (frame < actor.next) continue
        actor.next = frame + Math.max(1, Math.ceil(weapon.period * TICKS))
        for (const hit of matchingHits(weapon, actor, target, centres)) {
          const arrival = frame + Math.ceil((hit.at + (hit.projectile ? FLIGHT : 0)) * TICKS)
          if (!launched.has(arrival)) launched.set(arrival, [])
          launched.get(arrival)!.push({ from: actor, target, hit })
        }
      } else if ((!actor.hold || intercept) && !actor.facts.structure && actor.facts.speed > 0 && centres > 0) {
        const maxReach = Math.max(...choices.map(option => option.range))
        if (reach > maxReach) {
          const advance = Math.min(reach - maxReach, actor.facts.speed / TICKS) / centres
          movement.push({ actor, dx: (target.x - actor.x) * advance, dy: (target.y - actor.y) * advance })
        }
      }
    }
    for (const { actor, dx, dy } of movement) {
      actor.x += dx
      actor.y += dy
    }
    for (const impact of launched.get(frame) ?? []) {
      if (impact.target.life <= 0) continue
      for (const { unit, fraction, splash } of impactRecipients(impact, active)) {
        if (unit.life <= 0) continue
        const damage = receive(unit, impact.hit, fraction)
        if (damage > 0 && impact.from.side === 'defender' && unit.side === 'raider') {
          inflicted += damage
          firstDamage ??= second
          events.push({ type: impact.from.facts.id, target: unit.facts.id, second, damage, ...(splash && { splash: true }) })
        }
        if (unit === base) baseDamage += damage
        if (unit.life <= 0) losses.push({ side: unit.side, type: unit.facts.id, second })
      }
    }
    launched.delete(frame)
  }
  const enemyLosses = losses.filter(unit => unit.side === 'raider').length
  return { defender: defenders[0]?.unit.id ?? null, readyAt: defenders[0]?.readyAt ?? null,
    ...(Array.isArray(reply) ? { reinforcements: defenders.map(group => ({
      unit: group.unit.id, readyAt: group.readyAt, count: group.count, position: group.position,
    })) } : {}),
    baseAlive: base.life > 0, baseLife: base.life, baseShields: base.shields, baseDamage,
    enemyLosses, inflicted, firstDamage, losses, events }
}

function findType(facts: CatalogFacts, id: string | undefined) {
  return facts.types.find(type => type.id === id)
}

type ProductionOrder = { maker: string; product: string; recipe: number; countOrdered?: number;
  warp?: { ability: string; command: number; pool: string; chargeBefore: number; chargeAfter: number; materialize: number } }
type DispatchOrder = ProductionOrder & { uid: number; issuedAt: number; planeMask: number }
function recipeReply(facts: CatalogFacts, candidate: ProductionOrder,
  position: Position, expected: 'train' | 'build', assumedTime?: number): Reply {
  const maker = findType(facts, candidate.maker)
  const make = maker?.makes[candidate.recipe]
  const time = assumedTime ?? make?.warp?.materialize ?? (make?.trainLoops !== undefined ? make.trainLoops / 16 : make?.time)
  assert.ok(make && make.kind === expected && time !== undefined && (assumedTime === undefined ? time > 0 : time >= 0) &&
    facts.types[make.product]?.id === candidate.product,
    'Missing matching production time for ' + candidate.product)
  assert.equal(make.count, candidate.countOrdered ?? 1, 'Response report and catalogue disagree on order quantity')
  if (make.warp) {
    const { ability, command, pool, materialize, use } = make.warp
    const accepted = candidate.warp
    assert.ok(accepted && accepted.ability === ability && accepted.command === command && accepted.pool === pool &&
      accepted.materialize === materialize && accepted.chargeAfter >= 0 && accepted.chargeBefore - accepted.chargeAfter === use,
      'Missing charge receipt for ' + candidate.product)
  }
  return { unit: fighter(facts.types[make.product]), readyAt: time, count: make.count, position }
}

function dispatchReplies(facts: CatalogFacts, dispatch?: { second: number; producers: number; orders: DispatchOrder[] }) {
  if (!dispatch) return
  const groups = dispatch.orders.filter(order => (order.planeMask & 2) !== 0).map(order => {
    const delay = order.issuedAt - dispatch.second
    assert.ok(Number.isFinite(delay) && delay >= 0, 'Invalid order timestamp for ' + order.product)
    const position: Position = [-4, (order.uid - (dispatch.producers - 1) / 2) * 0.75]
    const group = recipeReply(facts, order, position, 'train')
    return { ...group, readyAt: delay + group.readyAt }
  })
  return groups.length ? groups : undefined
}

type StructureUpgrade = { maker: string; product: string; origin: string; ability: string; foundationEntry: number; position: Position }
function structureReply(facts: CatalogFacts, order: {
  air?: { maker: string; product: string; entry: number; position: Position }
  upgrade?: StructureUpgrade
}): Reply | undefined {
  const offset = (position: Position): Position => [position[0] - 20, position[1] - 20]
  const { air, upgrade } = order
  if (air) return recipeReply(facts, { ...air, recipe: air.entry }, offset(air.position), 'build')
  if (!upgrade) return
  const base = recipeReply(facts, { maker: upgrade.maker, product: upgrade.origin, recipe: upgrade.foundationEntry },
    offset(upgrade.position), 'build')
  const form = base.unit.structureMorphs?.find(recipe => recipe.ability === upgrade.ability &&
    facts.types[recipe.product]?.id === upgrade.product)
  if (!form?.time) return
  return { ...base, unit: fighter(facts.types[form.product]), readyAt: base.readyAt + form.time }
}

export function evaluateRaidReply(aircraft: FighterFacts, home: FighterFacts, baseline: ReturnType<typeof simulateRaid>,
  plan: () => Reply | Reply[] | undefined, absent: string, start = raid.start) {
  try {
    const response = plan()
    if (!response) return { status: 'unresolved', reason: absent }
    const replies = Array.isArray(response) ? response : [response]
    const waterOnly = replies.find(({ unit }) => unit.combat?.waterOnly)
    if (waterOnly) return { status: 'unresolved', reason: 'A water-only defender cannot approach this land base', unit: waterOnly.unit.id }
    const facts = battleTraits(aircraft)
    const fight = simulateRaid(aircraft, home, response, start)
    if (fight.inflicted > 0 && fight.enemyLosses > baseline.enemyLosses && fight.baseAlive) {
      return { status: 'passed', fight }
    }
    // A fully understood volley can supply a conservative win. A loss is inconclusive if
    // an omitted weapon could have hit this target before the base fell.
    const end = fight.losses.find(unit => unit.side === 'base')?.second ?? raid.seconds
    for (const { unit, readyAt, behaviorCounts, occupied } of replies) {
      if (readyAt > end || (unit.battle.requiresOccupant && !occupied)) continue
      const weapons = unit.battle.unsupported.filter(weapon => {
        const filters = unit.combat?.weapons.find(candidate => candidate.id === weapon.id)?.filters
        return filters === undefined || supports(facts, filters)
      })
      if (weapons.length) return { status: 'unresolved', reason: 'A weapon that can target the raid is not modelled', unit: unit.id,
        weapons, fight }
      const unknown = casterBehaviors(unit, facts).filter(rule => behaviorCounts?.[rule.behavior] === undefined)
        .map(rule => rule.behavior)
      if (unknown.length) return { status: 'unresolved', reason: 'Missing caster behavior counts', unit: unit.id,
        behaviors: [...new Set(unknown)], fight }
    }
    return { status: 'failed', fight }
  } catch (error) {
    return { status: 'unresolved', reason: error instanceof Error ? error.message : String(error) }
  }
}

// Hold orders, quantities and placement fixed. This isolates readiness from changes in spending.
export function warningControl(aircraft: FighterFacts, home: FighterFacts, baseline: ReturnType<typeof simulateRaid>,
  plan: () => Reply | Reply[] | undefined, absent: string) {
  return [0, 15, 30, 60].map(lead => {
    const result = evaluateRaidReply(aircraft, home, baseline, () => {
      const response = plan()
      if (!response) return
      return (Array.isArray(response) ? response : [response]).map(group =>
        ({ ...group, readyAt: Math.max(0, group.readyAt - lead) }))
    }, absent)
    const fight = result.fight
    return { lead, status: result.status, reason: result.reason, baseAlive: fight?.baseAlive,
      enemyLosses: fight?.enemyLosses, firstDamage: fight?.firstDamage }
  })
}

function behaviorControls(aircraft: FighterFacts, home: FighterFacts, baseline: ReturnType<typeof simulateRaid>,
  guarded: Reply | undefined, other: Reply[], start: number) {
  if (!guarded) return
  const conditions = casterBehaviors(guarded.unit, battleTraits(aircraft))
  if (!conditions.length || conditions.some(rule => rule.count !== 0)) return
  const names = [...new Set(conditions.map(rule => rule.behavior))]
  const ready = Object.fromEntries(names.map(name => [name, 0]))
  return [null, ...names].map(blocked => {
    const behaviorCounts = blocked === null ? ready : { ...ready, [blocked]: 1 }
    const { status, fight } = evaluateRaidReply(aircraft, home, baseline, () => [...other, { ...guarded, behaviorCounts }],
      'No defender with explicit caster behavior counts', start)
    return { behaviorCounts, status, repelled: Boolean(fight?.baseAlive && fight.enemyLosses === raid.entries),
      destroyed: fight?.enemyLosses, baseLife: fight?.baseLife, guardDamage: fight?.events.filter(event =>
        event.type === guarded.unit.id).reduce((total, event) => total + event.damage, 0) }
  })
}

type ConstructionOrder = {
  start: number; second?: number; position?: Position; entry?: number; maker?: string; product?: string; reason?: string
  morphSecond?: number; origin?: string; ability?: string; foundationEntry?: number
  builderPosition?: Position
}
type ApproachOrder = ConstructionOrder & { sightLimit: number }
type RememberedOrder = ConstructionOrder & { raidAt: number; nextSight: number }
function approachReply(facts: CatalogFacts, order: ConstructionOrder, assumedTime?: number) {
  if (order.second === undefined) return
  assert.ok(order.second >= 0 && order.position && order.maker && order.product,
    'Missing accepted approach order facts')
  const position: Position = [order.position[0] - 20, order.position[1] - 20]
  const builder = findType(facts, order.maker)
  assert.ok(builder && (builder.structure || builder.speed > 0), 'Missing builder movement facts')
  const [builderX, builderY] = order.builderPosition ?? [20, 20]
  const travel = builder.structure ? 0 : Math.hypot(order.position[0] - builderX, order.position[1] - builderY) / builder.speed
  if (order.morphSecond !== undefined) {
    assert.ok(order.origin && order.ability && order.foundationEntry !== undefined, 'Missing accepted upgrade recipe facts')
    const foundation = recipeReply(facts, { maker: order.maker, product: order.origin, recipe: order.foundationEntry }, position, 'build')
    assert.ok(order.morphSecond >= order.second + travel + foundation.readyAt, 'Upgrade was ordered before the foundation completed')
    const upgrade = structureReply(facts, { upgrade: { maker: order.maker, product: order.product, origin: order.origin,
      ability: order.ability, foundationEntry: order.foundationEntry, position: order.position } })
    if (!upgrade) throw new Error('Upgrade completion time not modelled')
    return { travel, response: { ...upgrade, readyAt: order.morphSecond + upgrade.readyAt - foundation.readyAt } }
  }
  assert.ok(order.entry !== undefined, 'Missing accepted construction recipe')
  const completed = recipeReply(facts, { maker: order.maker, product: order.product, recipe: order.entry }, position, 'build', assumedTime)
  return { travel, response: { ...completed, readyAt: order.second + travel + completed.readyAt } }
}

function approachOutcomes(facts: CatalogFacts, aircraft: FighterFacts, home: FighterFacts, orders?: ApproachOrder[]) {
  if (!orders?.length) return
  const start = orders[0]!.start
  assert.ok(start > raid.start && orders.every(order => order.start === start), 'Approach compares one starting position')
  const baseline = simulateRaid(aircraft, home, undefined, start)
  return orders.map(order => {
    let travel: number | undefined
    const outcome = evaluateRaidReply(aircraft, home, baseline, () => {
      const build = approachReply(facts, order)
      travel = build?.travel
      return build?.response
    }, order.reason ?? 'No early or late construction order', start)
    return { sightLimit: order.sightLimit, issueSecond: order.second, morphSecond: order.morphSecond, builderTravelSeconds: travel, ...outcome }
  })
}

function memoryOutcome(facts: CatalogFacts, aircraft: FighterFacts, home: FighterFacts, order?: RememberedOrder) {
  if (!order) return
  assert.ok(order.raidAt > 0 && order.nextSight >= order.raidAt && order.start > raid.start,
    'Remembered defence needs a later raid from the same starting distance')
  const baseline = simulateRaid(aircraft, home, undefined, order.start)
  let readySecond: number | undefined
  let guarded: Reply | undefined
  const outcome = evaluateRaidReply(aircraft, home, baseline, () => {
    const build = approachReply(facts, order)
    if (!build) return
    readySecond = build.response.readyAt
    guarded = { ...build.response, readyAt: Math.max(0, readySecond - order.raidAt) }
    return guarded
  }, order.reason ?? 'No accepted defence order after losing sight', order.start)
  return { raidAt: order.raidAt, nextSight: order.nextSight, issueSecond: order.second, morphSecond: order.morphSecond,
    readySecond, readyBeforeSight: readySecond !== undefined && readySecond <= order.nextSight,
    repelled: Boolean(outcome.fight?.baseAlive && outcome.fight.enemyLosses === raid.entries), ...outcome,
    uncertainConstruction: uncertainConstructionWindow(facts, aircraft, home, order, order.raidAt),
    behaviorControls: behaviorControls(aircraft, home, baseline, guarded, [], order.start) }
}

// An accepted foundation with unknown duration can still show how much time the raid leaves.
// The sweep is separate from the battle verdict and does not impute an engine build time.
function uncertainConstructionWindow(facts: CatalogFacts, aircraft: FighterFacts, home: FighterFacts, order: ConstructionOrder, raidAt = 0) {
  const { second, position, maker: makerId, product, entry, start } = order
  if (!position || second === undefined || entry === undefined || !product || !makerId || order.morphSecond !== undefined) return
  const maker = findType(facts, makerId)
  const make = maker?.makes[entry]
  if (make?.kind !== 'build' || make.time !== 0 || make.carrier || !maker || !(maker.structure || maker.speed > 0)) return
  const offset: Position = [position[0] - 20, position[1] - 20]
  const travel = maker.structure ? 0 : Math.hypot(...offset) / maker.speed
  const baseline = simulateRaid(aircraft, home, undefined, start)
  const samples = Array.from({ length: 61 }, (_, seconds) => {
    const result = evaluateRaidReply(aircraft, home, baseline, () => {
      const reply = recipeReply(facts, { maker: makerId, product, recipe: entry }, offset, 'build', seconds)
      return { ...reply, readyAt: Math.max(0, second + travel + reply.readyAt - raidAt) }
    }, 'No accepted direct construction order', start)
    return { seconds, status: result.status, baseLife: result.fight?.baseLife, destroyed: result.fight?.enemyLosses,
      inflicted: result.fight?.inflicted }
  })
  return { product, issueSecond: second, builderTravelSeconds: travel,
    latestTestedWin: samples.findLast(sample => sample.status === 'passed' && sample.destroyed === raid.entries)?.seconds ?? null, samples }
}

function uncertainConstructionOutcomes(facts: CatalogFacts, aircraft: FighterFacts, home: FighterFacts, orders?: ApproachOrder[]) {
  return orders?.flatMap(order => {
    const window = uncertainConstructionWindow(facts, aircraft, home, order)
    return window ? [{ sightLimit: order.sightLimit, ...window }] : []
  })
}

type SharedOrders = {
  construction: { order: ApproachOrder; upgradeCost?: number[] }
  cases: { abundant: boolean; modes: {
    foundationOrdered: boolean; protectCounter: boolean; second: number; producers: number; orders: DispatchOrder[]; bankAfter: number[]
  }[] }[]
}
type GuardOrders = {
  unit: string
  hall: string
  runs: { sightLimit: number; start: number
    orders: { uid: number; position: Position; second?: number; point?: Position }[]
    interceptions?: { uid: number; second: number; target: number; position: Position }[]
  }[]
}
function readyGuardOutcomes(facts: CatalogFacts, aircraft: FighterFacts, home: FighterFacts, receipt?: GuardOrders) {
  if (!receipt) return
  assert.equal(receipt.hall, home.id)
  const unit = fighter(findType(facts, receipt.unit))
  assert.ok(unit.speed > 0, 'A guard ordered to reposition must be mobile')
  const relative = (at: Position): Position => [at[0] - 20, at[1] - 20]
  return receipt.runs.map(run => {
    const baseline = simulateRaid(aircraft, home, undefined, run.start)
    const compare = (useOrders: boolean, intercept = false) => evaluateRaidReply(aircraft, home, baseline, () => run.orders.map(order => {
      const command = intercept ? run.interceptions?.find(entry => entry.uid === order.uid) : undefined
      if (command) return { unit, count: 1, position: relative(command.position), readyAt: command.second,
        hold: true, interceptSlot: command.target }
      const position = order.point && useOrders ? order.point : order.position
      const travel = Math.hypot(position[0] - order.position[0], position[1] - order.position[1]) / unit.speed
      const issue = order.point && useOrders ? order.second! : 0
      return { unit, count: 1, position: relative(position), readyAt: issue + travel, hold: true }
    }), 'No ready guard', run.start)
    return { sightLimit: run.sightLimit, unit: unit.id, hold: compare(false), reposition: compare(true),
      ...(run.interceptions && { interceptOrders: run.interceptions.length, intercept: compare(true, true) }) }
  })
}

function sharedBudgetOutcomes(facts: CatalogFacts, aircraft: FighterFacts, home: FighterFacts, shared?: SharedOrders) {
  if (!shared) return
  const { order, upgradeCost } = shared.construction
  const baseline = simulateRaid(aircraft, home, undefined, order.start)
  return shared.cases.map(({ abundant, modes }) => ({ abundant, modes: modes.map(mode => {
    const fundUpgrade = !upgradeCost || upgradeCost.every((cost, resource) => mode.bankAfter[resource]! >= cost)
    const outcome = evaluateRaidReply(aircraft, home, baseline, () => {
      const units = dispatchReplies(facts, mode) ?? []
      if (mode.foundationOrdered && fundUpgrade) {
        const build = approachReply(facts, order)
        if (build) units.push(build.response)
      }
      return units
    }, 'No accepted shared-budget defence', order.start)
    return { protectCounter: mode.protectCounter, foundationOrdered: mode.foundationOrdered,
      ...(upgradeCost && { upgradeFunded: mode.foundationOrdered && fundUpgrade }), ...outcome }
  }) }))
}

type BudgetMode = { includeFoundation: boolean; second: number; producers: number; orders: DispatchOrder[]; bankAfter: number[]
  prepared?: boolean; preparedOrder?: boolean; earlyOrders?: number }
type GuardPost = { index: number; member: number; product: string; position: Position; stationed: boolean }
type ConstructionProbe = { assumedTime: number } | { silent: true }

function useGuardPost(orders: DispatchOrder[], mobile: Reply[], post: GuardPost) {
  const order = orders[post.index]
  assert.ok(order && (order.planeMask & 2) && order.product === post.product, 'The held guard must match the accepted order')
  const slot = orders.slice(0, post.index).filter(candidate => candidate.planeMask & 2).length
  const batch = mobile[slot]
  assert.ok(batch?.unit.id === post.product && batch.readyAt === 0 && post.member >= 0 && post.member < batch.count,
    'The exact guard must be ready before this raid')
  const members = Array.from({ length: batch.count }, (_, member) => {
    const position: Position = member === post.member ? [post.position[0] - 20, post.position[1] - 20] :
      [batch.position[0], batch.position[1] + (member - (batch.count - 1) / 2) * 0.75]
    return { ...batch, position, count: 1 }
  })
  return [...mobile.slice(0, slot), ...members, ...mobile.slice(slot + 1)]
}

function rememberedBudgetOutcomes(facts: CatalogFacts, aircraft: FighterFacts, home: FighterFacts,
  construction?: RememberedOrder, modes?: BudgetMode[], post?: GuardPost, direction = 1, atContact = false,
  probe?: ConstructionProbe) {
  if (!construction || !modes) return
  const begin = atContact ? construction.nextSight : construction.raidAt
  const start = (construction.start - (begin - construction.raidAt) * aircraft.speed) * direction
  assert.ok(start * direction > 0, 'The raid must start outside the hall')
  const baseline = simulateRaid(aircraft, home, undefined, start)
  return modes.map(mode => {
    if (mode.prepared === undefined) assert.equal(mode.second, construction.nextSight)
    else assert.ok(mode.second < construction.nextSight, 'the production comparison starts before the second contact')
    let guarded: Reply | undefined
    let mobile: Reply[] = []
    const outcome = evaluateRaidReply(aircraft, home, baseline, () => {
      mobile = (dispatchReplies(facts, mode) ?? []).map(reply =>
        ({ ...reply, readyAt: Math.max(0, mode.second - begin + reply.readyAt) }))
      if (post) mobile = useGuardPost(mode.orders, mobile, post)
      if (mode.includeFoundation && !(probe && 'silent' in probe)) {
        const build = approachReply(facts, construction, probe && 'assumedTime' in probe ? probe.assumedTime : undefined)
        assert.ok(build, 'Missing paid static construction')
        guarded = { ...build.response, readyAt: Math.max(0, build.response.readyAt - begin) }
      }
      return guarded ? [...mobile, guarded] : mobile.length ? mobile : undefined
    }, 'No accepted land defence from the shared bank', start)
    return { includeFoundation: mode.includeFoundation, bankAfter: mode.bankAfter,
      ...(mode.prepared !== undefined && { prepared: mode.prepared, preparedOrder: mode.preparedOrder, earlyOrders: mode.earlyOrders }),
      trainingOrders: mode.orders.length, repelled: Boolean(outcome.fight?.baseAlive && outcome.fight.enemyLosses === raid.entries), ...outcome,
      behaviorControls: behaviorControls(aircraft, home, baseline, guarded, mobile, start) }
  })
}

function retainedGuardOutcomes(facts: CatalogFacts, aircraft: FighterFacts, home: FighterFacts, construction?: RememberedOrder,
  modes?: BudgetMode[], post?: GuardPost, atContact = false, probe?: ConstructionProbe) {
  const mode = modes?.find(candidate => candidate.prepared)
  if (!construction || !mode || !post?.stationed) return
  return [1, -1].map(direction => ({
    approach: direction > 0 ? 'from-last-sighting' : 'from-opposite-side',
    modes: [undefined, post].map(position => {
      const [result] = rememberedBudgetOutcomes(facts, aircraft, home, construction, [mode], position, direction, atContact, probe)!
      return { atPost: !!position, status: result!.status, repelled: result!.repelled, reason: result!.reason,
        baseLife: result!.fight?.baseLife, enemyLosses: result!.fight?.enemyLosses, inflicted: result!.fight?.inflicted }
    }),
  }))
}

function retainedConstructionProbes(facts: CatalogFacts, aircraft: FighterFacts, home: FighterFacts,
  construction?: RememberedOrder, modes?: BudgetMode[], post?: GuardPost) {
  if (!construction || construction.entry === undefined || construction.morphSecond !== undefined || !post?.stationed) return
  const maker = findType(facts, construction.maker)
  const make = maker?.makes[construction.entry]
  if (make?.kind !== 'build' || make.carrier) return
  const product = facts.types[make.product]
  const battle = product?.battle
  const candidates = battle?.candidateWeaponLinks
  if (!battle || (make.time !== 0 && !battle.unsupported.length)) return
  const compare = (data: CatalogFacts, probe?: ConstructionProbe) =>
    retainedGuardOutcomes(data, aircraft, home, construction, modes, post, true, probe)
  const silentFoundation = compare(facts, { silent: true })
  const assumedBuildTime = make.time === 0 ? Array.from({ length: 61 }, (_, seconds) => ({
    seconds, outcomes: compare(facts, { assumedTime: seconds }),
  })) : undefined
  let explicitWeaponLinks
  if (candidates?.length) {
    const replaced = new Set(candidates.map(({ weapon }) => weapon.id))
    const hypothetical = { ...battle, weapons: [...battle.weapons, ...candidates.map(({ weapon }) => weapon)],
      unsupported: battle.unsupported.filter(({ id }) => !replaced.has(id)) }
    const types = facts.types.slice()
    types[make.product] = { ...product, battle: hypothetical }
    explicitWeaponLinks = { links: candidates.map(({ original, candidate, weapon }) => ({ original, candidate, weapon: weapon.id })),
      outcomes: compare({ ...facts, types }) }
  }
  return { verdict: 'conditional', product: product.id, silentFoundation, assumedBuildTime, explicitWeaponLinks }
}

type FlankTrial = { status: string; order?: ConstructionOrder; readyAt?: number; bankAfter?: number[] }
type DefenceFormation = { product: string; position: Position; ready: number }[]

function flankOutcomes(facts: CatalogFacts, aircraft: FighterFacts, home: FighterFacts, construction: RememberedOrder,
  trial: FlankTrial, formation: DefenceFormation | undefined) {
  if (trial.status !== 'passed' || !trial.order || !formation?.length) return
  const first = approachReply(facts, construction)?.response
  const second = approachReply(facts, trial.order)?.response
  assert.ok(first && second && second.readyAt === trial.readyAt, 'The second tower must match the recorded build and travel time')
  const contact = construction.nextSight
  const distance = Math.max(0, construction.start - (contact - construction.raidAt) * aircraft.speed)
  const relative = (reply: Reply) => ({ ...reply, readyAt: Math.max(0, reply.readyAt - contact) })
  const mobile = formation.map(({ product, position, ready }) => relative({
    unit: fighter(findType(facts, product)), position: [position[0] - 20, position[1] - 20], readyAt: ready, count: 1,
  }))
  return [distance, -distance].map(start => {
    const baseline = simulateRaid(aircraft, home, undefined, start)
    return { approach: start >= 0 ? 'from-last-sighting' : 'from-opposite-side',
      modes: [false, true].map(secondTower => {
        const result = evaluateRaidReply(aircraft, home, baseline,
          () => [...mobile, relative(first), ...(secondTower ? [relative(second)] : [])], 'No verified defence', start)
        return { secondTower, repelled: Boolean(result.fight?.baseAlive && result.fight.enemyLosses === raid.entries), ...result }
      }) }
  })
}

function timingOutcomes(facts: CatalogFacts, aircraft: FighterFacts, home: FighterFacts,
  timing?: { controls: { useTargetLife: boolean; orders: DispatchOrder[] }[] }) {
  if (!timing) return
  return [20, 54].map(start => {
    const baseline = simulateRaid(aircraft, home, undefined, start)
    return { start, modes: timing.controls.map(({ useTargetLife, orders }) => ({
      useTargetLife, response: orders[0]?.product,
      ...evaluateRaidReply(aircraft, home, baseline, () => orders[0] && recipeReply(facts, orders[0], [-4, 0], 'train'),
        'No accepted response', start),
    })) }
  })
}

function lifecycleOutcomes(facts: CatalogFacts, aircraft: FighterFacts, home: FighterFacts,
  lifecycle?: { raidAt: number; runs: {
    warningAt: number; readyAtRaid: number; defence: (DispatchOrder & { readyAt: number })[]
  }[] }) {
  if (!lifecycle) return
  const start = 20
  const baseline = simulateRaid(aircraft, home, undefined, start)
  return lifecycle.runs.map(run => ({
    warningLead: lifecycle.raidAt - run.warningAt,
    readyAtRaid: run.readyAtRaid,
    ...evaluateRaidReply(aircraft, home, baseline, () => {
      const replies = run.defence.filter(order => (order.planeMask & 2) !== 0).map(order => {
        const response = recipeReply(facts, order, [-4, (order.uid - 1.5) * 0.75], 'train')
        assert.equal(order.readyAt, order.issuedAt + Math.ceil(response.readyAt), 'Recorded lifecycle completion disagrees with the recipe')
        return { ...response, readyAt: Math.max(0, order.readyAt - lifecycle.raidAt) }
      })
      return replies.length ? replies : undefined
    }, 'No accepted anti-air orders in the lifecycle', start),
  }))
}

function main() {
  const [input, mobilePath, staticPath, output, ...other] = process.argv.slice(2)
  const retainedPath = other.find(arg => arg.startsWith('--retained='))
  const raceFlags = other.filter(arg => arg.startsWith('--race='))
  assert.ok(input && mobilePath && staticPath && output && other.length === Number(Boolean(retainedPath)) + raceFlags.length,
    'Usage: air-raid-outcome.mts BATTLE-FACTS.json MOBILE.json STATIC.json REPORT.json [--retained=GUARDS.json] [--race=ID ...]')
  const digest = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
  const source = read(input)
  const facts = JSON.parse(source.toString('utf8'))
  assert.ok(facts.$catalog?.battleFixtures && facts.$catalog.nativeCasc, 'Expected a sealed battle catalogue')
  const races = selectAirRaces(facts.$catalog.races, raceFlags)
  const mobileBytes = read(mobilePath), staticBytes = read(staticPath)
  const mobile = JSON.parse(mobileBytes.toString()), fort = JSON.parse(staticBytes.toString())
  const catalogueSha256 = digest(source)
  assert.equal(mobile.factsSha256, catalogueSha256, 'Mobile orders refer to a different catalogue')
  assert.equal(fort.catalogueSha256, catalogueSha256, 'Static orders refer to a different catalogue')
  assert.equal(mobile.kernelSha256, fort.kernelSha256, 'Order reports use different Galaxy kernels')
  if (mobile.sharedResults) assert.equal(mobile.staticSha256, digest(staticBytes), 'Shared bank uses a different static report')
  const retainedBytes = retainedPath ? read(retainedPath.slice('--retained='.length)) : undefined
  const retained = retainedBytes ? JSON.parse(retainedBytes.toString()) : undefined
  if (retained) {
    assert.equal(retained.catalogueSha256, catalogueSha256)
    assert.equal(retained.kernelSha256, mobile.kernelSha256)
    assert.equal(retained.preparedMobileSha256, digest(mobileBytes))
    const selected = new Set(races.map(([race]) => race))
    const scoped = (rows: { race: string }[]) => rows.filter(row => selected.has(row.race))
    const firstOrders = (retained.rows as { race: string; flankTrial?: FlankTrial }[])
      .map(({ flankTrial, ...row }) => row)
    assert.deepEqual(scoped(firstOrders), scoped(fort.rows), 'The held guard report must reproduce the selected paid construction')
  }
  const aircraft = fighter(findType(facts.Terr, 'Banshee'))
  assert.ok(aircraft.combat?.flies && aircraft.battle.weapons.length, 'Raider facts must support the raid model')
  const rows = races.map(([race, graph]) => {
    const data: CatalogFacts = facts[race]
    const unitOrder = mobile.results.find((row: { race: string }) => row.race === race)
    const fortOrder = fort.rows.find((row: { race: string }) => row.race === race)
    assert.deepEqual(unitOrder?.graph, graph)
    assert.deepEqual(fortOrder?.graph, graph)
    try {
      const hall = data.types[data.profile?.hall ?? 0]?.dropOff ? data.types[data.profile!.hall] :
        data.races[0]?.start.map(start => data.types[start.type]).find(type => type?.dropOff)
      const home = fighter(hall)
      const control = simulateRaid(aircraft, home)
      assert.ok(control.baseDamage > 0, 'Raider never reached the base in the control')
      const air = unitOrder.observations?.find((row: { airborne: boolean }) => row.airborne)
      const mobilePlan = () => air && recipeReply(data, air, [-4, 0], 'train')
      const mobileResult = evaluateRaidReply(aircraft, home, control, mobilePlan, 'No accepted mobile order')
      const scheduled = unitOrder.dispatchRuns?.find((row: { localAirDeficit?: boolean; airborne: boolean }) =>
        row.localAirDeficit ?? row.airborne)
      const dispatch = scheduled ? evaluateRaidReply(aircraft, home, control, () => dispatchReplies(data, scheduled),
        'No accepted mobile anti-air orders in the shared production budget') : undefined
      const staticResult = evaluateRaidReply(aircraft, home, control,
        () => structureReply(data, fortOrder), fortOrder.upgrade ? 'Upgrade completion time not modelled' : 'No accepted static order')
      const results = [mobileResult, staticResult, ...(dispatch ? [dispatch] : [])]
      const budget = mobile.sharedResults?.find((row: { race: string }) => row.race === race)
      if (budget) assert.deepEqual(budget.graph, graph)
      const rememberedBudget = mobile.rememberedBudgetResults?.find((row: { race: string }) => row.race === race)
      if (rememberedBudget) assert.deepEqual(rememberedBudget.graph, graph)
      const budgetTrial = rememberedBudget?.status === 'passed' ? rememberedBudget : undefined
      const timing = mobile.timingResults?.find((row: { race: string }) => row.race === race)
      if (timing) assert.deepEqual(timing.graph, graph)
      const lifecycle = mobile.lifecycleResults?.find((row: { race: string }) => row.race === race)
      if (lifecycle) assert.deepEqual(lifecycle.graph, graph)
      const guard = fort.guardRows?.find((row: { race: string }) => row.race === race)
      if (guard) assert.deepEqual(guard.graph, graph)
      const station = retained?.retainedRows.find((row: { race: string }) => row.race === race)
      if (retained) assert.deepEqual(station?.graph, graph, 'Missing or incompatible reserve receipt for ' + race)
      const flankTrial = retained?.rows.find((row: { race: string }) => row.race === race)?.flankTrial as FlankTrial | undefined
      return { race, graph, status: results.some(result => result.status === 'passed') ? 'passed' :
        results.some(result => result.status === 'failed') ? 'failed' : 'unresolved',
      home: home.id, control, mobile: mobileResult, static: staticResult, dispatch,
      warningControl: {
        mobile: warningControl(aircraft, home, control, mobilePlan, 'No accepted mobile order'),
        static: warningControl(aircraft, home, control, () => structureReply(data, fortOrder), 'No accepted static order'),
        dispatch: warningControl(aircraft, home, control, () => scheduled && dispatchReplies(data, scheduled), 'No dispatch'),
      },
      approach: approachOutcomes(data, aircraft, home, fortOrder.approachRuns ?? fortOrder.upgrade?.approachRuns),
      rememberedDefence: memoryOutcome(data, aircraft, home, fortOrder.memoryRun ?? fortOrder.upgrade?.memoryRun),
      uncertainConstruction: uncertainConstructionOutcomes(data, aircraft, home, fortOrder.approachRuns),
      sharedBudget: sharedBudgetOutcomes(data, aircraft, home, budget?.status === 'passed' ? budget : undefined),
      rememberedBudget: rememberedBudgetOutcomes(data, aircraft, home, budgetTrial?.construction, budgetTrial?.modes),
      rememberedPreparation: rememberedBudgetOutcomes(data, aircraft, home, budgetTrial?.construction, budgetTrial?.preparation),
      retainedPreparation: retainedGuardOutcomes(data, aircraft, home, budgetTrial?.construction, budgetTrial?.preparation, station?.atRaid),
      retainedAtContact: retainedGuardOutcomes(data, aircraft, home, budgetTrial?.construction, budgetTrial?.preparation, station?.beforeSight, true),
      retainedConstructionProbes: retainedConstructionProbes(data, aircraft, home, budgetTrial?.construction,
        budgetTrial?.preparation, station?.beforeSight),
      flankAtContact: flankTrial && budgetTrial && flankOutcomes(data, aircraft, home, budgetTrial.construction,
        flankTrial, station?.flankReserve?.formation),
      timing: timingOutcomes(data, aircraft, home, timing?.status === 'passed' && timing.changed ? timing : undefined),
      lifecycle: lifecycleOutcomes(data, aircraft, home, lifecycle?.runs ? lifecycle : undefined),
      lifecycleAlternatives: lifecycleOutcomes(data, aircraft, home,
        lifecycle?.alternatives && { raidAt: lifecycle.raidAt, runs: lifecycle.alternatives.runs }),
      readyGuards: readyGuardOutcomes(data, aircraft, home, guard?.status === 'passed' ? guard : undefined) }
    } catch (error) {
      return { race, graph, status: 'unresolved', reason: error instanceof Error ? error.message : String(error) }
    }
  })
  write(output, JSON.stringify({ scenario: 'DirectFireRaid', catalogueSha256, mobileSha256: digest(mobileBytes), staticSha256: digest(staticBytes),
    ...(retainedBytes && { retainedSha256: digest(retainedBytes) }),
    runnerSha256: digest(read(new URL(import.meta.url))), completeRoster: rows.length === facts.$catalog.activeFactionCount,
    assumptions: { raider: aircraft.id, ...raid, ticksPerSecond: TICKS, projectileFlightSeconds: FLIGHT,
      warningControl: 'advance readiness of the same paid groups by lead seconds, capped at raid start, without extra orders or repositioning',
      focus: 'raiders target the hall, mobile defenders approach the nearest compatible raider',
      production: 'accepted orders start at their issue time, with no builder travel or queue latency; ready production lanes are placed near the hall',
      approach: 'the same raid starts at the recorded approach distance; mobile builders travel straight to the order site before construction',
      rememberedDefence: 'construction and any upgrade are ordered with no current sight; the later raid starts from the paired approach distance',
      casterBehaviorControls: 'where a weapon demands zero caster behaviors, compare explicit zero counts with each behavior applied separately',
      uncertainConstruction: 'when an accepted direct recipe has no confirmed duration, the sweep measures possible outcomes without assigning an engine build time',
      spending: 'the multi-producer mobile pass uses one bank; construction and training are separate experiments',
      sharedBudget: 'the opening bank pays for the accepted foundation and mobile orders; an upgrade uses the remaining bank; subsequent income is excluded',
      rememberedBudget: 'the captured foundation and upgrade debit one bank before the late contact; the same four producers then spend the balance on one dispatch',
      rememberedPreparation: 'the paired modes pay for the same defence and open the same available lines before contact; only one mode remembers the local raid in production',
      retainedPreparation: 'compare the same completed defender at the producer or at the measured reserve post at raid start, against both approach directions',
      retainedAtContact: 'start a fresh fight at the recorded repeat-sight distance and time with one completed defender at the producer or at the measured reserve post',
      retainedConstructionProbes: 'conditional only: replay the paid defence with a silent tower, an assumed build time, or verified effect declarations reached by hypothetical explicit links',
      flankAtContact: 'pay both towers and early mobile orders with one bank; compare both approaches with and without the second tower from the recorded mobile positions',
      timing: 'the first accepted order in each timing control is compared from the same production point with no other reinforcements',
      lifecycle: 'accepted orders before the loss probe enter combat at their recorded completion time; defenders ready at contact begin beside the hall',
      lifecycleAlternatives: 'the paired runs enable an extra recipe while keeping the same producers, bank, income and supply',
      readyGuards: 'already trained units hold their starting position without an order; ordered guards begin firing from the issued point after straight-line travel',
      intercept: 'first accepted attack order and issue position come from Galaxy; the model can reacquire a fallen target within 20 of the hall and 10 of the guard',
      terrain: 'open and fully visible land',
      splash: 'target-centred circular rings use recipient radius when no centre offset or extension is active. Uncertain centre offsets use the intersection of possible areas',
      limits: 'fixed projectile flight delay, no fog, buffs, directional areas, or moving ability hazards' }, rows }, null, 2) + '\n')
  console.log(rows.map(row => `${row.race}: ${row.status}`).join(', '))
  if (rows.some(row => row.status !== 'passed')) process.exitCode = 1
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main()
