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
  kind: 'train' | 'build' | 'research'
  product: number
  time: number
  /** Fractional train times must be rounded once, at the simulation loop boundary. */
  trainLoops?: number
  preparation?: { prepare: string; release: string; requirement: string; releaseGate: string; seconds: number; charge: string }
  /** Direct CAbilBuild placement. An add-on must use the attachment path. */
  placement?: 'direct' | 'attach'
  count: number
  /** The button has a tech requirement: not something a fresh player can count on. */
  requires: boolean
  /** The ready maker lacks the behavior that exposes the command on its current form. */
  blockedOnReadyMaker?: true
  /** Resolved complete-unit prerequisites for the construction and training simulation. */
  /** `atMaker`: the requirement also asks something of this very maker: add-ons (`attached`), its own shape (`shape`) or
   *  behaviours it carries (`buffs`, CatalogFacts.local names the givers); `units` are the ones to have anywhere. */
  technology?: { requirement: string; units?: number[]; atMaker?: { units: number[]; attached: number[]; shape?: number; buffs?: string[] }; showOnly?: { allowUnit: string; absentUpgrades: string[] } }
  command?: { ability: string; slot: string; button: 'card' | 'default' | 'unconfirmed' }
  /** The maker is gone when the product is finished. */
  consumes: boolean
  /** The maker stays with the product until it is finished. */
  keeps: boolean
  /** How far from itself the maker places the product (a build ability's Range); 0 when not said. */
  range: number
  /** Mobile unit trained before the finished structure can be placed. */
  carrier?: number
  batch?: { products: number[]; fee: [number, number]; payUnitCost: boolean }
  warp?: { ability: string; command: number; pool: string; start: number; use: number; max: number;
    chargeInterval: number; cooldown: number; materialize: number }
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
  // Built-on gas structures can require a special command instead of Harvest.
  harvestable?: boolean
  /** Resolved SC2 catalogue hints, not measured matchup results. */
  glossary?: { strong: string[]; weak: string[]; evaluateAlias?: string }
  structure: boolean
  speed: number
  /** Plane at rest and weapon target planes, using the game port's filters. */
  combat?: { flies: boolean; waterOnly?: true; hits: number; attackCommand?: boolean; weapons: { id: string; filters: string }[]; unresolved: string[]; absent?: string[]; disabled?: string[] }
  battle?: {
    life: number; armor: number; shields: number; shieldArmor: number; radius: number; attributes: string[]
    weapons: BattleWeapon[]; unsupported: { id: string; reason: string }[]
    /** Independently resolved single hits. Never used for simulated combat. */
    directHits?: { set: string; effect: string; omitted: string[]; weapon: BattleWeapon
      floor?: { formula: string; maximum: string; constant: string; minimum: number } }[]
    inertWeapons?: string[]
    /** Explicit-link candidates for offline comparison; never part of the installed weapon list. */
    candidateWeaponLinks?: { original: string; candidate: string; weapon: BattleWeapon }[]
    candidateLocations?: { effect: string; missing: string; weapon: BattleWeapon }[]
    /** The platform's own attack command is suppressed while its transport is empty. */
    requiresOccupant?: true
  }
  makes: Make[]
  warpSources?: { pool: string; command: string; amount: number; cap: number; period: number; cooldown: number;
    behavior: string; grant: string; reset: string; consumers: { product: string; search: string; subtract: string; rearm: string }[] }[]
  /** A mobile constructor's placed or in-place conversion into a completed structure. */
  deploy?: { product: number; inPlace: boolean; seconds: number; ability: string }
  /** Direct structure upgrades, exported for the combat scenarios. */
  structureMorphs?: { product: number; ability: string; requirement?: string; time?: number
    /** `placed`: the validators that every way to build this structure has asked of its place already. */
    execution?: { button?: string; automatic?: true; validators: string[]; placed?: string[]; abilityFeeOnly?: [number, number] } }[]
  /** One timed catalog spawn rule that the quiet economy can execute. Counts are units per parent. */
  spawn?: { product: number; count: number; start: number; max: number; period: number; requirement?: string }
  /**
   * Parallel production queues the unit's own queue abilities open (CAbilQueue.QueueCount, summed). Absent without one.
   * The queues an attached add-on opens are in `addOn.lanes` of that add-on, not here.
   */
  lanes?: number
  /**
   * The unit attaches to a parent structure. `parents` are the structures it may attach to, `slot` groups add-ons
   * that share one attachment point (the same footprint offset), and `role` says what the data shows it does:
   * 'technology' when it has abilities of its own (research, training), 'passive' when it has none.
   */
  // `lanes`: queues the add-on opens at a parent, by parent id (addOnLanes); absent when the data names none.
  addOn?: { parents: string[]; slot: string; role: 'technology' | 'passive'; lanes?: Record<string, number> }
}

/**
 * The attachment points of a parent structure and the add-ons that fit each one. Add-ons that share a point exclude
 * each other; a parent with several points can carry one add-on at each of them.
 */
export function addOnSlots(facts: CatalogFacts, parent: string): Map<string, TypeFacts[]> {
  const slots = new Map<string, TypeFacts[]>()
  for (const type of facts.types) {
    if (!type.addOn?.parents.includes(parent)) continue
    const same = slots.get(type.addOn.slot)
    if (same) same.push(type)
    else slots.set(type.addOn.slot, [type])
  }
  return slots
}
export interface BattleWeapon {
  commonImpact?: { switches: string[]; paths: string[]; damage: string }
  id: string; filters: string; range: number; minimum: number; period: number
  hits: { at: number; damage: number; bonuses: Record<string, number>; filters: string; projectile: boolean
    validators: BattleValidator[]; area?: BattleDamageArea }[]
  absentDefaultValidators?: { effect: string; validator: string }[]
  absentDefaultPhaseEffects?: { effect: string; field: string; link: string }[]
}
interface BattleDamageArea {
  rings: { radius: number; fraction: number }[]
  filters: string
  excludeTarget: boolean
  excludeSource?: true
  extendByTargetRadius: boolean
  offsetByTargetRadius: boolean
}
export type BattleValidator =
  { id: string; operator: 'LE' | 'LT' | 'GE' | 'GT'; distance: number } |
  { id: string; filters: string; subject?: 'caster' } |
  { id: string; behavior: string; count: number }
export interface CatalogFacts {
  /** What recipes ask of their own maker, by requirement, and the structures that give the behaviors asked for (local-sources.mjs). */
  local?: {
    needs: Record<string, { kind: 'unit' | 'behavior'; link: string; any?: true }[]>
    sources: Record<string, { unit: string; via: 'self' | 'area' | 'build' | 'ability'; radius?: number; ability?: string; products?: string[]; power?: string; conditional?: true }[]>
  }
  missingRequirements?: { maker: string; product: string; requirement: string }[]
  yards?: { maker: number; entry: number; prepare: string; place: string; requirement: string; placeGate: string
    readyAny?: number[]; readyAll?: number[]; support?: boolean; price: number[]; seconds: number; charge: string }[]
  studies?: { upgrade: string; maker: string; command: string; card: boolean; defaultButton?: boolean; requirement: string
    price: [number, number]; seconds: number; affected: string[] }[]
  productionCaps?: { link: string; types: number[]; limit: number }[]
  /** Index 0 is "no type". */
  types: TypeFacts[]
  races: { id: string; start: { type: number; count: number }[]; stock: [number, number]; foodCeiling: number }[]
  morphGates?: Record<string, { use: string; nodes: Record<string, MorphGateNode> }>
  morphAliases?: Record<string, number[]>
  profile?: {
    id: string
    hall: number
    supply: number
    extractor: number
    scout?: number[]
    support?: number[]
    busyBehaviors?: OwnerEconomyProfile['busyBehaviors']
    chargeEffects?: Record<string, unknown>
    abilityLists?: { id: string; links: string[] }[]
    chargeCommands?: { id: string; units: string[]; charge: Record<string, unknown> }[]
    unsupportedCarriers?: string[]
    call?: {
      builder: number
      caller: number
      ability: string
      reach: number
      cost: [number, number]
      charge: { max: number; start: number; use: number; interval: number }
    }
    unsupportedCall?: string
  }
}

export type MorphGateNode = {
  kind: string
  operands: string[]
  count?: { link: string; state: string; unlock?: string }
}

type OwnerEconomyProfile = {
  busyBehaviors?: { behavior: string; charge?: string; mode?: string; returnAbility?: string }[]
  id: string; hall?: string; supply?: string; extractor?: string
  scout?: string[]; support?: string[]; carriers?: string[]
  builder?: string; caller?: string; ability?: string; capability?: string; reach: number
}
type Entity = { namespace: string; typeId: string; entityId: string; fields: Record<string, any> }
const list = (value: any): { index: string; value: any }[] => Array.isArray(value) ? value : []
export function unitGlossary(fields: Record<string, unknown>) {
  const valid = (id: unknown): id is string => typeof id === 'string' && id !== '' && id !== '$Null'
  // ModKit resolves append arrays as plain links, indexed arrays as {index, value}.
  const read = (array: unknown) => Array.isArray(array)
    ? array.map(item => typeof item === 'string' ? item : item?.value).filter(valid) : []
  const strong = read(fields.GlossaryStrongArray), weak = read(fields.GlossaryWeakArray)
  const alias = fields.AIEvaluateAlias
  if (!strong.length && !weak.length && !valid(alias)) return
  return { strong, weak, ...(valid(alias) && { evaluateAlias: alias }) }
}
const catalogOf = (entities: Entity[], namespace: string) => new Map(entities.filter(e => e.namespace === namespace).map(e => [e.entityId, e]))
const flag = (value: any, name: string) => list(value).some(item => item.index === name && Number(item.value) === 1)
export const hasDefaultButton = (button: any) => flag(button?.Flags, 'CreateDefaultButton')
const keyed = (value: any, name: string) => Number(list(value).find(item => item.index === name)?.value ?? 0)

// The production fixture has one selected maker, ordinary unit permissions and no upgrades.
// Only a positive product allow-list and negated completed upgrades are supported here.
// In particular, a yard's Show gate on a temporary behavior is NOT a free build.
function showOnlyRequirement(requirement: Entity | undefined, nodes: Map<string, Entity>, product: string) {
  const conditions = list(requirement?.fields.NodeArray)
  const use = conditions.find(item => item.index === 'Use')
  if (use) {
    const gate = nodes.get(use.value?.Link)
    if (gate?.typeId !== 'CRequirementAnd' || list(gate.fields.OperandArray).length) return
  }
  const root = nodes.get(conditions.find(item => item.index === 'Show')?.value?.Link)
  if (!root) return
  const terms = root.typeId === 'CRequirementAnd' ? list(root.fields.OperandArray).map(row => nodes.get(row.value)) : [root]
  let allowed = false
  const absentUpgrades: string[] = []
  for (const term of terms) {
    if (term?.typeId === 'CRequirementAllowUnit' && term.fields.Link === product) {
      allowed = true
      continue
    }
    if (term?.typeId !== 'CRequirementNot') return
    const operands = list(term.fields.OperandArray)
    const node = operands.length === 1 ? nodes.get(operands[0]!.value) : undefined
    const count = node?.fields.Count
    if (node?.typeId !== 'CRequirementCountUpgrade' || count?.State !== 'CompleteOnly' ||
        typeof count.Link !== 'string' || !count.Link || count.Link === '$Null') return
    absentUpgrades.push(count.Link)
  }
  if (allowed) return { allowUnit: product, absentUpgrades }
}

function completeUnitRequirements(name: string, requirements: Map<string, Entity>, nodes: Map<string, Entity>,
  unitOf: (link: string) => number | undefined, direct: Set<number>, atMaker?: (type: string, state: string, link: string) => boolean) {
  const use = list(requirements.get(name)?.fields.NodeArray).find(({ index }) => index === 'Use')?.value?.Link
  if (typeof use !== 'string' || !use || use === '$Null') return
  const queue = [{ id: use, ancestors: [] as string[] }]
  const units = new Set<number>()
  for (const { id, ancestors } of queue) {
    if (queue.length > 24 || ancestors.includes(id)) return
    const node = nodes.get(id)
    if (node?.typeId === 'CRequirementAnd') {
      if (!list(node.fields.OperandArray).length) {
        // Only a standalone, explicitly declared empty Use conjunction is
        // unconditional. Leave Show, malformed and nested gates unresolved.
        const terms = node.fields.OperandArray
        if (!ancestors.length && list(requirements.get(name)?.fields.NodeArray).length === 1 &&
            (terms === undefined || Array.isArray(terms))) return []
        return
      }
      for (const { value } of list(node.fields.OperandArray)) {
        if (typeof value !== 'string' || !value || value === '$Null') return
        queue.push({ id: value, ancestors: [...ancestors, id] })
      }
    } else if (node?.typeId === 'CRequirementOr') {
      // A single representable witness suffices. Never turn an OR into a conjunction.
      const witnesses = new Set<number>()
      for (const { value } of list(node.fields.OperandArray)) {
        const branch = nodes.get(value)
        if (branch?.typeId !== 'CRequirementCountUnit' || branch.fields.Count?.State !== 'CompleteOnly') return
        const unit = unitOf(branch.fields.Count.Link)
        if (unit) witnesses.add(unit)
      }
      const options = [...witnesses].filter(unit => witnesses.size === 1 || direct.has(unit))
      if (options.length !== 1) return
      units.add(options[0]!)
    } else if (node?.typeId === 'CRequirementCountUnit' && node.fields.Count?.State === 'CompleteOnly') {
      const link = node.fields.Count.Link
      const unit = typeof link === 'string' && unitOf(link)
      if (!unit) return
      units.add(unit)
    } else if (node && typeof node.fields.Count?.Link === 'string' &&
      atMaker?.(node.typeId, String(node.fields.Count.State), node.fields.Count.Link)) continue
    else return
  }
  return [...units]
}

function battleNeedsOccupant(unit: Entity, abils: Map<string, Entity>, behaviors: Map<string, Entity>,
  validators: Map<string, Entity>) {
  if (!list(unit.fields.AbilArray).some(({ value }) => abils.get(value?.Link)?.typeId === 'CAbilTransport')) return false
  return list(unit.fields.BehaviorArray).some(({ value }) => {
    const behavior = behaviors.get(value?.Link)
    if (behavior?.typeId !== 'CBehaviorBuff') return false
    const f = behavior.fields
    const disable = list(f.DisableValidatorArray)
    if (disable.length !== 1 || list(f.RemoveValidatorArray).some(({ value }) => value && value !== '$Null') ||
        Number(f.Duration ?? 0) !== 0 || !flag(f.Modification?.AbilClassDisableArray, 'CAbilAttack')) return false
    const validator = validators.get(disable[0]!.value)
    if (validator?.typeId !== 'CValidatorUnitCompareCargo') return false
    const v = validator.fields
    return v.Type === 'Load' && (v.Compare === undefined || v.Compare === 'Eq') && Number(v.Value ?? 0) === 0 &&
      Number(v.Negate ?? 0) === 0 && !v.WhichUnit?.Effect && ['Target', 'TargetUnit'].includes(v.WhichUnit?.Value ?? 'Target') &&
      !v.OtherUnit?.Effect && (v.OtherUnit?.Value ?? 'Unknown') === 'Unknown'
  })
}

// Resolve a whole weapon volley. An unknown leaf invalidates the volley instead of
// silently substituting the tooltip's damage or counting only its first projectile.
function battleValidator(validator: Entity): BattleValidator | undefined {
  const f = validator.fields
  const caster = !f.WhichUnit?.Effect && ['Caster', 'CasterUnit'].includes(f.WhichUnit?.Value)
  const unspecified = (field: any) => !field || (field.Value === 'Unknown' && !field.Effect)
  if (validator.typeId === 'CValidatorUnitFilters' && typeof f.Filters === 'string' &&
      unspecified(f.OtherUnit) && !f.WhichUnit?.Effect) {
    if (caster) return { id: validator.entityId, filters: f.Filters, subject: 'caster' }
    if (!f.WhichUnit?.Value || ['Target', 'TargetUnit'].includes(f.WhichUnit.Value)) {
      return { id: validator.entityId, filters: f.Filters }
    }
  }
  if (validator.typeId === 'CValidatorUnitCompareBehaviorCount' && caster && f.Compare === 'Eq' &&
      (f.BehaviorAlignment === undefined || f.BehaviorAlignment === 'Any') &&
      ['OtherUnit', 'ExcludeOriginPlayer', 'ExcludeCasterUnit', 'RequireOriginPlayer', 'RequireCasterUnit']
        .every(field => unspecified(f[field]))) {
    const count = Number(f.Value)
    if (typeof f.Behavior === 'string' && f.Behavior !== '' && f.Behavior !== '$Null' && Number.isInteger(count) && count >= 0) {
      return { id: validator.entityId, behavior: f.Behavior, count }
    }
  }
  if (validator.typeId !== 'CValidatorLocationCompareRange' || Number(f.Pathing ?? 0) !== 0 || f.WhichLocation?.Effect ||
      (f.WhichLocation?.Value && !['TargetUnit', 'TargetUnitOrPoint'].includes(f.WhichLocation.Value)) ||
      f.Value?.Effect || (f.Value?.Value && !['CasterUnit', 'CasterPoint', 'SourceUnit', 'SourcePoint'].includes(f.Value.Value))) return
  const operator = f.Compare
  const distance = Number(f.Range)
  if ((operator === 'LE' || operator === 'LT' || operator === 'GE' || operator === 'GT') && Number.isFinite(distance) && distance >= 0) {
    return { id: validator.entityId, operator, distance }
  }
}

function battleConditions(id: string, validators: Map<string, Entity>): BattleValidator[] | undefined {
  const pending = [id]
  const result: BattleValidator[] = []
  const visited = new Set<string>()
  // Only conjunctions can be flattened. A repeated leaf in independent branches is harmless.
  while (pending.length) {
    if (visited.size + pending.length > 32) return
    const link = pending.pop()!
    const validator = validators.get(link)
    if (!validator) return
    if (validator.typeId === 'CValidatorCombine') {
      if (visited.has(link) || validator.fields.Type !== 'And') return
      const children = list(validator.fields.CombineArray).map(item => item.value)
      if (!children.length || children.some(child => typeof child !== 'string' || !child || child === '$Null')) return
      visited.add(link)
      pending.push(...children.reverse())
      continue
    }
    const condition = battleValidator(validator)
    if (!condition) return
    if (!result.some(existing => existing.id === link)) result.push(condition)
  }
  return result
}

// Resolve circular unit-centred splash on the fixture's flat terrain. Leave directional,
// limited-count, accumulated or otherwise unmodelled damage in the unsupported ledger.
function battleDamageArea(f: Entity['fields']): BattleDamageArea | undefined {
  const unlimited = (count: unknown) => count === undefined || [-1, 4294967295].includes(Number(count))
  const active = (link: unknown) => link !== undefined && link !== '' && link !== '$Null'
  const searchFlags = list(f.SearchFlags).filter(entry => Number(entry.value) === 1).map(entry => entry.index)
  const safeSearchFlags = ['SameCliff', 'CallForHelp', 'OffsetAreaByAngle', 'OffsetByUnitRadius', 'ExtendByUnitRadius']
  const exclusions = list(f.ExcludeArray)
  const offset = f.AreaRelativeOffset
  if (f.ImpactLocation?.Effect || (f.ImpactLocation?.Value && !['TargetUnit', 'TargetUnitOrPoint'].includes(f.ImpactLocation.Value)) ||
      (offset !== undefined && !/^0(?:\.0+)?,\s*0(?:\.0+)?$/u.test(String(offset))) ||
      active(f.ImpactUnitValidator) || active(f.DamageInheritEffect) || list(f.IncludeArray).length > 0 ||
      exclusions.some(({ value }) => value?.Effect || !['Target', 'TargetUnit', 'Outer'].includes(value?.Value)) ||
      !unlimited(f.MaxCount) || Number(f.MinCount ?? 0) !== 0 || searchFlags.some(id => !safeSearchFlags.includes(id)) ||
      Number(f.Fraction ?? 1) !== 1 || Number(f.ArmorReduction ?? 1) !== 1 || Number(f.ShieldFactor ?? 1) !== 1 ||
      Number(f.ShieldBonus ?? 0) !== 0 || Number(f.Random ?? 0) !== 0 ||
      list(f.Flags).some(entry => entry.index !== 'Notification' && Number(entry.value) === 1) ||
      ['AttributeForced', 'VitalBonus', 'VitalFractionCurrent', 'VitalFractionMax', 'VitalBonusRandom',
        'VitalFractionCurrentRandom', 'VitalFractionMaxRandom'].some(field => list(f[field]).some(entry => Number(entry.value) !== 0))) return
  const rings: BattleDamageArea['rings'] = []
  for (const { value } of list(f.AreaArray)) {
    const radius = Number(value?.Radius), fraction = Number(value?.Fraction ?? 1)
    if (!(radius > 0) || !Number.isFinite(radius) || !Number.isFinite(fraction) || fraction < 0 ||
        Number(value?.Arc ?? 360) !== 360 || !unlimited(value?.MaxCount) || active(value?.Validator) ||
        ['RectangleWidth', 'RectangleHeight', 'RadiusBonus', 'FacingAdjustment', 'Bonus'].some(field => Number(value?.[field] ?? 0) !== 0)) return
    const previous = rings.at(-1)
    if (previous && (radius <= previous.radius || fraction > previous.fraction)) return
    rings.push({ radius, fraction })
  }
  return { rings, filters: String(f.SearchFilters ?? ''),
    excludeTarget: exclusions.some(({ value }) => value?.Value === 'Target' || value?.Value === 'TargetUnit'),
    ...(exclusions.some(({ value }) => value?.Value === 'Outer') && { excludeSource: true }),
    extendByTargetRadius: searchFlags.includes('ExtendByUnitRadius'), offsetByTargetRadius: searchFlags.includes('OffsetByUnitRadius') }
}

// A switch executes one branch. When every branch has the same immediate
// impact, source-side animation counters cannot change that first hit.
// Do not select a default on missing data, or add the mutually exclusive hits.
function commonImpact(root: string, effects: Map<string, Entity>, validators: Map<string, Entity>,
  missing?: Map<string, string>) {
  const pending = [root], switches: string[] = [], paths: string[] = []
  const compared = new Set<string>(), changed = new Set<string>()
  let damage: string | undefined
  for (const id of pending) {
    const e = effects.get(id)
    if (!e || pending.length > 64) return
    const f = e.fields
    if (list(f.ValidatorArray).length || Number(f.Chance ?? 1) !== 1) return
    if (e.typeId === 'CEffectSwitch') {
      if (!f.CaseDefault || !list(f.CaseArray).length) return
      switches.push(id)
      pending.push(f.CaseDefault)
      for (const { value } of list(f.CaseArray)) {
        const test = validators.get(value?.Validator)
        if (!value?.Effect || !test) return
        if (test.typeId === 'CValidatorUnitCompareBehaviorCount' && test.fields.WhichUnit?.Value === 'Source' &&
            !test.fields.WhichUnit.Effect && test.fields.Behavior) compared.add(test.fields.Behavior)
        pending.push(value.Effect)
      }
      continue
    }
    if (f.WhichLocation?.Effect) {
      if (!missing || f.WhichLocation.Effect !== f.MissingLocationEffect) return
      missing.set(id, f.MissingLocationEffect)
    }
    if (e.typeId !== 'CEffectCreatePersistent' || !f.InitialEffect || f.WhichLocation?.Value !== 'TargetUnit' ||
        Number(f.InitialDelay ?? 0) !== 0 || f.InitialOffset ||
        f.ExpireEffect || f.FinalEffect || f.PeriodicValidator || Number(f.PeriodCount) !== 1 ||
        list(f.PeriodicEffectArray).length !== 1 || list(f.PeriodicOffsetArray).length) return
    const counter = effects.get(list(f.PeriodicEffectArray)[0]!.value)
    if (counter?.fields.WhichUnit?.Value !== 'Source' || counter.fields.WhichUnit.Effect ||
        !['CEffectApplyBehavior', 'CEffectRemoveBehavior'].includes(counter.typeId)) return
    const marker = counter.typeId === 'CEffectApplyBehavior' ? counter.fields.Behavior : counter.fields.BehaviorLink
    if (typeof marker !== 'string' || !marker || marker === '$Null') return
    changed.add(marker)
    if (damage && damage !== f.InitialEffect) return
    paths.push(id)
    damage = f.InitialEffect
  }
  if (damage && effects.get(damage)?.typeId === 'CEffectDamage' && [...changed].every(id => compared.has(id))) {
    return { switches, paths, damage }
  }
}

function deterministicSet(f: Entity['fields']) {
  return !f.AccumulatedFields?.length && Number(f.Chance ?? 1) === 1 && Number(f.Random ?? 0) === 0 &&
    Number(f.MinCount ?? 0) === 0 && [-1, 4294967295].includes(Number(f.MaxCount ?? -1)) &&
    !f.SetSource && !f.TargetLocationType && !f.RecycleCount
}

// Prove only the positive lower bound of a clamp. The exact other operand
// (e.g. armour, shields and effect-tree data) is not a constant DPS value.
function damageFloor(damage: Entity['fields']) {
  const formula = damage.AmountExpression
  const links = list(damage.Amount?.AccumulatorArray)
  if (!formula?.id || links.length !== 1 || links[0]?.value !== formula.id) return
  if (damage.AccumulatedFields?.length !== 1 || damage.AccumulatedFields[0] !== 'Amount' ||
      Number(damage.Amount?.value) !== 0 || formula?.type !== 'CAccumulatorArithmetic' ||
      formula.unknown || formula.Operation || formula.inputs?.length !== 1 ||
      formula.MaxAccumulation !== undefined || Number(formula.MinAccumulation ?? 0) !== 0 ||
      list(damage.AttributeBonus).length || Number(damage.ArmorReduction) !== 0 || Number(damage.Fraction ?? 1) !== 1) return
  const clamp = formula.inputs[0]
  if (!clamp?.id || clamp.type !== 'CAccumulatorArithmetic' || clamp.unknown || clamp.Operation !== 'Maximum' ||
      clamp.MaxAccumulation !== undefined || clamp.inputs?.length !== 2 || !clamp.inputs.every((n: any) => n?.id)) return
  const limit = clamp.inputs.find((n: any) => n.type === 'CAccumulatorConstant')
  const minimum = Number(limit?.Amount)
  if (!(minimum > 0) || !Number.isFinite(minimum) || limit.unknown || limit.MaxAccumulation !== undefined) return
  return { formula: formula.id, maximum: clamp.id, constant: limit.id, minimum }
}

// Some weapons launch a secondary projectile or apply a buff alongside a
// direct hit. Isolate that hit only for non-selective sets. Preserve all
// ancestor validators and the original projectile path in battleWeapon.
function independentHit(weapon: Entity, effects: Map<string, Entity>, validators: Map<string, Entity>) {
  const root = effects.get(weapon.fields.Effect || weapon.entityId)
  if (!root || root.fields.AccumulatedFields?.length || Number(root.fields.Chance ?? 1) !== 1) return
  const set = root.typeId === 'CEffectLaunchMissile' ? effects.get(root.fields.ImpactEffect) : root
  if (set?.typeId !== 'CEffectSet' || !deterministicSet(set.fields)) return
  const entries = list(set.fields.EffectArray)
  if (entries.length < 2 || entries.length > 16) return
  const direct = entries.filter(({ value }) => effects.get(value)?.typeId === 'CEffectDamage')
  if (direct.length !== 1) return
  const effect = direct[0]!.value
  const damage = effects.get(effect)!.fields
  const floor = damageFloor(damage)
  if ((!floor && damage.AccumulatedFields?.length) || Number(damage.Chance ?? 1) !== 1 || damage.DamageInheritEffect ||
      damage.ImpactLocation?.Effect || list(damage.AreaArray).length) return
  const omitted = entries.filter(entry => entry.value !== effect).map(entry => entry.value)
  for (const id of omitted) {
    const sibling = effects.get(id)
    if (!sibling) return
    if (floor && sibling.typeId === 'CEffectUserData') {
      const f = sibling.fields
      if (f.Operation !== 'Set' || !f.Key || f.Key !== f.SourceKey || f.EffectSuccess || f.EffectFailure ||
          list(f.ValidatorArray).length || Number(f.Chance ?? 1) !== 1 || f.ValidateMax !== undefined ||
          Number(f.ValidateMin ?? 0) !== 0) return
      const amount = f.AmountExpression
      if (f.AccumulatedFields?.length && (f.AccumulatedFields.length !== 1 ||
          f.AccumulatedFields[0] !== 'Amount' || !amount?.id)) return
      if (amount && (amount.type !== 'CAccumulatorConstant' || amount.unknown || amount.MaxAccumulation !== undefined)) return
      if (!Number.isFinite(Number(amount?.Amount ?? f.Amount)) || Number(amount?.Amount ?? f.Amount) < 0) return
    } else if (!['CEffectApplyBehavior', 'CEffectLaunchMissile'].includes(sibling.typeId)) return
  }
  const subset = new Map(effects)
  if (floor) subset.set(effect, { ...effects.get(effect)!, fields: { ...damage, Amount: floor.minimum } })
  subset.set(set.entityId, { ...set, fields: { ...set.fields, EffectArray: direct } })
  const hit = battleWeapon(weapon, subset, validators)
  if (hit && typeof hit !== 'string' && hit.hits.length === 1) {
    return { set: set.entityId, effect, omitted, weapon: hit, ...(floor && { floor }) }
  }
}

function battleWeapon(weapon: Entity, effects: Map<string, Entity>, validators: Map<string, Entity>): BattleWeapon | string | undefined {
  const w = weapon.fields
  const range = Number(w.Range), minimum = Number(w.MinimumRange ?? 0)
  const period = Number(w.Period), windup = Number(w.DamagePoint ?? 0)
  if (!Number.isFinite(range) || !Number.isFinite(minimum) || !Number.isFinite(period) || !Number.isFinite(windup) ||
      range < minimum || minimum < 0 || period <= 0 || windup < 0) return 'Invalid weapon timing or range'
  const root = typeof w.Effect === 'string' && w.Effect ? w.Effect : weapon.entityId
  const common = effects.get(root)?.typeId === 'CEffectSwitch' ? commonImpact(root, effects, validators) : undefined
  const queue = [{ id: common?.damage ?? root, at: windup, projectile: false, ancestors: [] as string[], validators: [] as BattleValidator[] }]
  const hits: BattleWeapon['hits'] = []
  const absentDefaultValidators = new Map<string, string>()
  const absentDefaultPhaseEffects: NonNullable<BattleWeapon['absentDefaultPhaseEffects']> = []
  const links = (values: any) => list(values).map(item => item.value).filter((id): id is string => typeof id === 'string' && id !== '' && id !== '$Null')
  const active = (value: unknown): value is string => typeof value === 'string' && value !== '' && value !== '$Null'
  for (const current of queue) {
    if (queue.length > 64 || current.ancestors.includes(current.id)) return 'Cyclic or long weapon effect chain'
    const effect = effects.get(current.id)
    if (!effect) return 'Missing weapon effect ' + current.id
    const f = effect.fields
    if (typeof f.AbsentDefaultTargetValidator === 'string') {
      absentDefaultValidators.set(effect.entityId, f.AbsentDefaultTargetValidator)
    }
    for (const { field, link } of f.AbsentDefaultPhaseEffects ?? []) {
      if (!absentDefaultPhaseEffects.some(phase => phase.effect === effect.entityId && phase.field === field)) {
        absentDefaultPhaseEffects.push({ effect: effect.entityId, field, link })
      }
    }
    const ancestors = [...current.ancestors, current.id]
    const conditions = [...current.validators]
    for (const id of links(f.ValidatorArray)) {
      const rules = battleConditions(id, validators)
      if (!rules) return 'Unmodelled weapon validator ' + id
      for (const rule of rules) {
        if (!conditions.some(condition => condition.id === rule.id)) conditions.push(rule)
      }
    }
    if (effect.typeId === 'CEffectDamage') {
      if (list(f.AttributeFactor).some(entry => Number(entry.value) !== 1) ||
          (f.WhichUnit?.Value && !['Target', 'TargetUnit'].includes(f.WhichUnit.Value))) return 'Unmodelled damage target or area'
      const area = list(f.AreaArray).length > 0 ? battleDamageArea(f) : undefined
      if (!area && list(f.AreaArray).length > 0) return 'Unmodelled damage area geometry or conditions'
      const damage = Number(f.Amount)
      const bonuses = Object.fromEntries(list(f.AttributeBonus).map(({ index, value }) => [index, Number(value)]))
      if (!(damage > 0) || !Number.isFinite(damage) || Object.values(bonuses).some(value => !Number.isFinite(value))) {
        return 'Unresolved damage amount'
      }
      hits.push({ at: current.at, damage, bonuses, filters: area ? '' : String(f.SearchFilters ?? ''), projectile: current.projectile,
        validators: conditions, ...(area && { area }) })
    } else if (effect.typeId === 'CEffectLaunchMissile') {
      if (!active(f.ImpactEffect) || active(f.LaunchEffect)) return 'Unmodelled missile launch or impact'
      queue.push({ id: f.ImpactEffect, at: current.at, projectile: true, ancestors, validators: conditions })
    } else if (effect.typeId === 'CEffectSet') {
      if (!deterministicSet(f)) return 'Unmodelled effect set selection'
      for (const id of links(f.EffectArray)) queue.push({ id, at: current.at, projectile: current.projectile, ancestors, validators: conditions })
    } else if (effect.typeId === 'CEffectCreatePersistent') {
      const count = Number(f.PeriodCount ?? 0)
      const steps = links(f.PeriodicEffectArray)
      const durations = list(f.PeriodicPeriodArray).map(item => Number(item.value))
      const unitLocation = f.WhichLocation?.Value
      const zeroOffset = (offset: unknown) => offset === undefined ||
        typeof offset === 'string' && /^0(?:\.0+)?(?:,\s*0(?:\.0+)?){1,2}$/u.test(offset)
      if (!Number.isInteger(count) || count < 0 || count > 16 ||
          (steps.length !== count && !(count > 0 && steps.length === 1)) ||
          (durations.length > 1 && durations.length !== count) ||
          durations.some(value => value < 0 || !Number.isFinite(value)) || active(f.FinalEffect) || active(f.ExpireEffect) ||
          (unitLocation && !['TargetUnit', 'TargetUnitOrPoint'].includes(unitLocation)) || f.WhichLocation?.Effect ||
          Number(f.Chance ?? 1) !== 1 || Number(f.InitialDelay ?? 0) !== 0 || !zeroOffset(f.InitialOffset) ||
          list(f.PeriodicOffsetArray).some(entry => !zeroOffset(entry.value)) || active(f.PeriodicValidator) ||
          (unitLocation === 'TargetUnitOrPoint' && list(f.Flags).some(entry => Number(entry.value) === 1)) ||
          Number(f.PeriodicEffectRateMultiplier ?? 1) !== 1) return 'Unmodelled persistent effect'
      if (active(f.InitialEffect)) queue.push({ id: f.InitialEffect, at: current.at, projectile: current.projectile, ancestors, validators: conditions })
      let at = current.at
      for (let i = 0; i < count; i++) {
        at += durations[i] ?? durations[0] ?? 0
        queue.push({ id: (steps[i] ?? steps[0])!, at, projectile: current.projectile, ancestors, validators: conditions })
      }
    } else {
      return 'Unmodelled weapon effect ' + effect.typeId
    }
  }
  return hits.length > 0 ? { id: weapon.entityId, filters: String(w.TargetFilters ?? ''), range, minimum, period,
    hits: hits.sort((a, b) => a.at - b.at),
    ...(common && { commonImpact: common }),
    ...(absentDefaultValidators.size > 0 && {
      absentDefaultValidators: [...absentDefaultValidators].map(([effect, validator]) => ({ effect, validator })),
    }),
    ...(absentDefaultPhaseEffects.length > 0 && { absentDefaultPhaseEffects }) } : undefined
}

export function literalWeaponEffectCandidate(weapon: string, effect: unknown) {
  if (typeof effect === 'string' && /^##id##[A-Za-z0-9_@]+$/u.test(effect)) return weapon + effect.slice(6)
}

// The quiet economy counts a maker's own spawned units, including a unit still training,
// and does not apply temporary effects. Resolve only gates described by those two facts.
/**
 * Production queues an add-on opens at its parent. Two routes in the data: the parent carries a behavior with
 * Modification.QueueCount whose requirement is that add-on attached to it (the stock reactor), or the add-on puts such
 * a behavior on the parent (AddedOnArray.ParentBehaviorLink). A requirement of any other shape counts as none.
 */
function addOnLanes(parent: Entity, addOn: Entity, behaviors: Map<string, Entity>, requirements: Map<string, Entity>, nodes: Map<string, Entity>) {
  const names = new Set([addOn.entityId, ...list(addOn.fields.TechAliasArray).map(({ value }) => value)])
  const queues = (link: unknown) => {
    const count = Number(typeof link === 'string' ? behaviors.get(link)?.fields.Modification?.QueueCount ?? 0 : 0)
    return Number.isSafeInteger(count) && count > 0 ? count : 0
  }
  let lanes = 0
  for (const { value } of list(parent.fields.BehaviorArray)) {
    const root = list(requirements.get(behaviors.get(value?.Link)?.fields.Requirements)?.fields.NodeArray).find(entry => entry.index === 'Use')?.value?.Link
    const node = nodes.get(root)
    if (node?.typeId === 'CRequirementCountUnit' && String(node.fields.Count?.State).endsWith('AtUnit') &&
        names.has(node.fields.Count?.Link)) lanes += queues(value?.Link)
  }
  for (const { value } of list(addOn.fields.AddedOnArray)) {
    if (value?.UnitLink === parent.entityId) lanes += queues(value.ParentBehaviorLink)
  }
  return lanes
}

function quietSpawnLimit(requirement: Entity | undefined, nodes: Map<string, Entity>, product: string, owner: Entity) {
  const root = list(requirement?.fields.NodeArray).find(entry => entry.index === 'Use')?.value?.Link
  if (typeof root !== 'string' || !root) return null
  const pending = [root]
  const seen = new Set<string>()
  let limit = Infinity
  for (const id of pending) {
    const node = nodes.get(id)
    if (!node || seen.has(id)) return null
    seen.add(id)
    const children = list(node.fields.OperandArray)
    const operand = (index: number) => children.find(entry => Number(entry.index) === index)?.value
    if (node.typeId === 'CRequirementAnd' && children.length > 0 && children.every(entry => typeof entry.value === 'string')) {
      pending.push(...children.map(entry => entry.value))
      continue
    }
    if (node.typeId === 'CRequirementLT' && children.length === 2) {
      const counted = nodes.get(operand(0))
      const max = Number(operand(1))
      if (counted?.typeId === 'CRequirementCountUnit' && counted.fields.Count?.Link === product &&
          counted.fields.Count?.State === 'QueuedOrBetterAtUnit' && Number.isSafeInteger(max) && max > 0) {
        limit = Math.min(limit, max)
        continue
      }
    }
    if (node.typeId === 'CRequirementNot' && children.length === 1) {
      const counted = nodes.get(operand(0))
      const behavior = counted?.fields.Count?.Link
      if (counted?.typeId === 'CRequirementCountBehavior' && typeof behavior === 'string' && behavior &&
          counted.fields.Count?.State === 'CompleteOnlyAtUnit' &&
          !list(owner.fields.BehaviorArray).some(entry => entry.value?.Link === behavior)) continue
    }
    return null
  }
  return Number.isFinite(limit) ? limit : null
}

// Use the same explicit list or direct catalog fields as the in-game research valuation.
const directUpgradeFields = new Set([
  'LifeMax', 'LifeStart', 'LifeArmor', 'LifeArmorLevel', 'ShieldsMax', 'ShieldArmor', 'ShieldArmorLevel',
  'EnergyMax', 'LifeRegenRate', 'ShieldRegenRate', 'EnergyRegenRate', 'Speed', 'Mover',
])
const directWeaponFields = new Set(['Period', 'Range', 'MinimumRange', 'Level', 'TargetFilters'])
const directEffectFields = new Set(['Amount', 'AmmoUnit', 'ImpactEffect'])
export function unitDurability(fields?: Entity['fields']) {
  const life = Number(fields?.LifeMax)
  if (!Number.isFinite(life) || life <= 0) return
  return { life, armor: Number(fields?.LifeArmor ?? 0), shields: Number(fields?.ShieldsMax ?? 0),
    shieldArmor: Number(fields?.ShieldArmor ?? 0) }
}

// A uniform bonus requires one template or exactly one matching effect per recipient.
export function lifeArmorEffect(fields?: Entity['fields']) {
  const expected = new Set(list(fields?.AffectedUnitArray).map(row => 'Unit,' + row.value + ',LifeArmor'))
  const listed = expected.size
  if (!listed) return {}
  const armor = (entry: { value: any }) => entry.value?.Reference?.split?.(',')?.[2] === 'LifeArmor'
  const templates = list(fields?.EffectArrayTemplate).filter(armor)
  const direct = list(fields?.EffectArray).filter(armor)
  const recipients = new Set<string>()
  if (templates.length) {
    if (direct.length || templates.length !== 1 || templates[0].value.Reference !== 'Unit,^ParamId^,LifeArmor') return {}
  } else {
    // Explicit effects can also cover transitional forms omitted from the UI.
    for (const { value: { Reference } } of direct) {
      const id = /^Unit,([a-zA-Z0-9_@]+),LifeArmor$/u.exec(Reference)?.[1]
      if (!id || recipients.has(id)) return {}
      recipients.add(id)
      expected.delete(Reference)
    }
    if (expected.size) return {}
  }
  const effects = templates.length ? templates : direct
  const bonus = effects[0].value.Value
  if (!Number.isSafeInteger(bonus) || bonus <= 0 || bonus >= 2 ** 31 ||
      effects.some(({ value }) => (value.Operation ?? 'Add') !== 'Add' || value.Value !== bonus)) return {}
  const extra = recipients.size > listed
  return { lifeArmorBonus: bonus, ...(extra && { lifeArmorRecipients: [...recipients].sort() }) }
}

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
      else if (operation === 'AddBaseMultiply') after = before + before * value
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

export function cutFacts(entities: Entity[], raceId?: string, owner?: OwnerEconomyProfile, includeCombat = false,
  declaredWeapons?: ReadonlySet<string>, includeBattle = false): CatalogFacts {
  const units = catalogOf(entities, 'Unit'), abils = catalogOf(entities, 'Abil')
  const behaviors = catalogOf(entities, 'Behavior')
  const effects = catalogOf(entities, 'Effect')
  const weapons = catalogOf(entities, 'Weapon'), movers = catalogOf(entities, 'Mover')
  const weaponValidators = includeBattle ? catalogOf(entities, 'Validator') : new Map<string, Entity>()
  const requirements = catalogOf(entities, 'Requirement'), requirementNodes = catalogOf(entities, 'RequirementNode')
  const types: TypeFacts[] = [{ id: '', race: '', food: 0, cost: [0, 0], dropOff: false, harvests: false, resource: 0, resourceGas: false, structure: false, speed: 0, makes: [] }]
  const index = new Map<string, number>()
  const queue: string[] = []
  const carrierMakers = new Set(owner?.carriers ?? [])
  const buildFormBehaviors = new Map<string, Set<string>>()
  if (includeBattle) {
    for (const unit of units.values()) {
      const behaviors = list(unit.fields.BehaviorArray).map(item => item.value?.Link)
        .filter((link): link is string => typeof link === 'string' && link !== '' && link !== '$Null')
      if (!behaviors.length) continue
      for (const { value } of list(unit.fields.AbilArray)) {
        const ability = abils.get(value?.Link)
        if (ability?.typeId !== 'CAbilBuild') continue
        let linked = buildFormBehaviors.get(ability.entityId)
        if (!linked) {
          linked = new Set()
          buildFormBehaviors.set(ability.entityId, linked)
        }
        for (const behavior of behaviors) linked.add(behavior)
      }
    }
  }
  const warpForms = new Set<string>()
  if (includeCombat) {
    for (const unit of units.values()) {
      const links = list(unit.fields.AbilArray).map(item => abils.get(item.value?.Link))
      if (!links.some(ability => ability?.typeId === 'CAbilTrain')) continue
      for (const ability of links) {
        if (ability?.typeId !== 'CAbilMorph') continue
        for (const { value } of list(ability.fields.InfoArray)) {
          if (typeof value?.Unit === 'string' && value.Unit !== unit.entityId) warpForms.add(value.Unit)
        }
      }
    }
  }
  const typeOf = (id: string) => {
    if (!id || id === '$Null' || !units.has(id)) return 0
    if (!index.has(id)) { index.set(id, types.length); types.push(undefined as never); queue.push(id) }
    return index.get(id)!
  }
  const deployment = (f: Record<string, any>) => {
    let deploy: (Omit<NonNullable<TypeFacts['deploy']>, 'product'> & { id: string }) | undefined
    for (const link of list(f.AbilArray).map(item => item.value?.Link as string)) {
      const abil = abils.get(link)
      if (!abil || !['CAbilMorph', 'CAbilMorphPlacement'].includes(abil.typeId)) continue
      const inPlace = abil.typeId === 'CAbilMorph'
      if (deploy && (inPlace || !deploy.inPlace)) continue
      const info = list(abil.fields.InfoArray).find(item => String(item.index) === '0')?.value
      const product = units.get(info?.Unit)
      if (!product || (inPlace && (flag(f.Attributes, 'Structure') || !flag(product.fields.Attributes, 'Structure')))) continue
      const stats = list(info.SectionArray).find(section => section.index === 'Stats')?.value
      const seconds = list(stats?.DurationArray).reduce((time, phase) =>
        time + Math.max(0, Number(phase.value) || 0), 0)
      deploy = { id: product.entityId, ability: link, inPlace, seconds }
    }
    return deploy
  }
  const singleTrainBuilding = (products: string[]) => {
    const mobile = products.length === 1 ? units.get(products[0]!) : undefined
    if (!mobile || flag(mobile.fields.Attributes, 'Structure')) return undefined
    const deploy = deployment(mobile.fields)
    if (deploy && !deploy.inPlace && flag(units.get(deploy.id)?.fields.Attributes, 'Structure')) return deploy.id
    return undefined
  }
  // What a unit's abilities let it do, with products still by id.
  const abilities = (f: Record<string, any>, maker?: string) => {
    const makes: (Omit<Make, 'product' | 'carrier' | 'batch'> & { id: string; carrier?: string;
      batch?: { products: string[]; fee: [number, number]; payUnitCost: boolean } })[] = []
    let harvests = false
    for (const link of list(f.AbilArray).map(item => item.value?.Link as string)) {
      const abil = abils.get(link)
      if (!abil) continue
      if (abil.typeId === 'CAbilHarvest') harvests = true
      if (abil.typeId !== 'CAbilTrain' && abil.typeId !== 'CAbilBuild') continue
      const direct = abil.typeId === 'CAbilBuild'
      const entries = list(abil.fields.InfoArray).map(info => {
        const products = direct ? [info.value.Unit as string] : list(info.value.Unit).map(item => item.value as string)
        const building = direct ? undefined : singleTrainBuilding(products)
        const gatherer = building !== undefined && list(units.get(products[0]!)?.fields.AbilArray)
          .some(item => abils.get(item.value?.Link)?.typeId === 'CAbilHarvest')
        return { info, products, building, gatherer }
      })
      const explicit = maker !== undefined && carrierMakers.has(maker)
      const dedicated = !direct && flag(f.Attributes, 'Structure') &&
        new Set(entries.filter(entry => !entry.gatherer).flatMap(entry => entry.building ?? [])).size >= 2
      for (const { info, products, building, gatherer } of entries) {
        const made = products[0]
        const product = made === undefined ? undefined : units.get(made)
        if (!product) continue
        const placed = (explicit || (dedicated && !gatherer)) && building !== maker ? building : undefined
        const commandTime = Number(info.value.Time ?? 0)
        const seconds = commandTime > 0 ? commandTime : Number(product.fields.BuildTime ?? 0)
        const time = Math.ceil(seconds)
        const requirement = includeBattle && direct ? requirements.get(info.value.Button?.Requirements) : undefined
        const show = list(requirement?.fields.NodeArray).find(entry => entry.index === 'Show')?.value?.Link
        const node = requirementNodes.get(show)
        const behavior = node?.typeId === 'CRequirementCountBehavior' && node.fields.Count?.State === 'CompleteOnlyAtUnit'
          ? node.fields.Count.Link : undefined
        // A queued build can acquire a temporary unlock. Infer a form restriction only
        // when the required behavior is already part of some maker of this same ability.
        const blockedOnReadyMaker = typeof behavior === 'string' && buildFormBehaviors.get(link)?.has(behavior) &&
          !list(f.BehaviorArray).some(item => item.value?.Link === behavior)
        const batch = includeCombat && !direct && !placed && products.length > 1 ? {
          products, fee: [keyed(info.value.Resource, 'Minerals'), keyed(info.value.Resource, 'Vespene')] as [number, number],
          payUnitCost: !flag(abil.fields.Flags, 'IgnoreUnitCost'),
        } : undefined
        makes.push({ kind: direct || placed ? 'build' : 'train', id: placed ?? product.entityId, time, count: products.length,
          ...(includeBattle && direct && { placement: abil.fields.Type === 'AddOn' ? 'attach' as const : 'direct' as const }),
          ...(!direct && !placed && seconds > 0 && seconds !== time && { trainLoops: Math.ceil(seconds * 16) }),
          ...(includeBattle && !direct && { command: { ability: link, slot: info.index,
            button: f.TrainCardCommands?.includes(link + ',' + info.index) ? 'card' as const :
              hasDefaultButton(info.value.Button) ? 'default' as const : 'unconfirmed' as const } }),
          ...(placed && { carrier: product.entityId }), ...(batch && { batch }),
          ...(blockedOnReadyMaker && { blockedOnReadyMaker: true }),
          ...(includeBattle && typeof info.value.Button?.Requirements === 'string' &&
            info.value.Button.Requirements && info.value.Button.Requirements !== '$Null' &&
            { technology: { requirement: info.value.Button.Requirements } }),
          requires: typeof info.value.Button?.Requirements === 'string' && info.value.Button.Requirements !== '',
          consumes: direct ? flag(abil.fields.FlagArray, 'PeonKillFinish') : flag(abil.fields.Flags, 'KillOnFinish'),
          keeps: direct && flag(abil.fields.FlagArray, 'PeonMaintained'),
          range: direct ? Math.floor(Number(abil.fields.Range ?? 0)) : 0 })
      }
    }
    if (includeCombat && maker && !warpForms.has(maker) && Array.isArray(f.TrainCardCommands)) {
      const warp = list(f.AbilArray).map(item => abils.get(item.value?.Link)).findLast(ability => ability?.typeId === 'CAbilWarpTrain')
      if (warp && !flag(warp.fields.Flags, 'IgnoreUnitCost')) {
        const commands = new Set(f.TrainCardCommands)
        const trained = new Set(makes.filter(recipe => recipe.kind === 'train').map(recipe => recipe.id))
        for (const { index, value } of list(warp.fields.InfoArray)) {
          const slot = /^Train([1-9]|1\d|20)$/u.exec(index)
          if (!slot || !commands.has(warp.entityId + ',' + index) || !units.has(value?.Unit) || trained.has(value.Unit)) continue
          const { Charge: charge, Cooldown: cooldown } = value
          if (charge?.Location !== 'Player' || typeof charge.Link !== 'string' || !charge.Link || charge.Link === '$Null' ||
              list(value.Resource).some(entry => Number(entry.value) !== 0)) continue
          const [start, use, max] = [Number(charge.CountStart ?? 0), Number(charge.CountUse), Number(charge.CountMax)]
          const [materialize, chargeInterval, cooldownTime] = [Number(value.Time), Number(charge.TimeUse ?? 0), Number(cooldown?.TimeUse ?? 0)]
          if (![start, use, max].every(Number.isSafeInteger) || start < 0 || use <= 0 || start > max || use > max ||
              ![materialize, chargeInterval, cooldownTime].every(Number.isFinite) ||
              materialize <= 0 || chargeInterval < 0 || cooldownTime < 0) continue
          makes.push({ kind: 'train', id: value.Unit, count: 1, time: Math.max(12, Math.ceil(materialize + chargeInterval + cooldownTime)),
            requires: typeof value.Button?.Requirements === 'string' && !['', '$Null'].includes(value.Button.Requirements),
            consumes: false, keeps: false, range: 0, warp: { ability: warp.entityId, command: Number(slot[1]) - 1,
              pool: charge.Link, start, use, max, chargeInterval, cooldown: cooldownTime, materialize } })
        }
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
  if (!raceId) {
    const playable = new Set(races.map(race => race.id))
    for (const unit of units.values()) if (playable.has(String(unit.fields.Race)) && list(unit.fields.AbilArray).some(item => abils.get(item.value?.Link)?.typeId === 'CAbilTrain')) typeOf(unit.entityId)
  }
  function commandGate(requirement: string, links?: Set<string>) {
    const use = list(requirements.get(requirement)?.fields.NodeArray).find(({ index }) => index === 'Use')?.value?.Link
    if (typeof use !== 'string' || !use || use === '$Null') return undefined
    const nodes: Record<string, MorphGateNode> = Object.create(null)
    const pending = new Set([use])
    for (const link of pending) {
      const node = requirementNodes.get(link)
      if (!node) continue
      const operands = list(node.fields.OperandArray).map(({ value }) => value)
        .filter((value): value is string => typeof value === 'string' && value !== '' && value !== '$Null')
      const { Link, State, Unlock } = node.fields.Count ?? {}
      const count = typeof Link === 'string' && typeof State === 'string' ?
        { link: Link, state: State, ...(Unlock && Unlock !== '$Null' && { unlock: Unlock }) } : undefined
      if (count) links?.add(count.link)
      nodes[link] = { kind: node.typeId, operands, ...(count && { count }) }
      for (const operand of operands) pending.add(operand)
    }
    return { use, nodes }
  }
  let profile: CatalogFacts['profile']
  if (owner) {
    profile = { id: owner.id, hall: typeOf(owner.hall ?? ''), supply: typeOf(owner.supply ?? ''),
      extractor: typeOf(owner.extractor ?? '') }
    if (owner.busyBehaviors?.length) {
      profile.busyBehaviors = owner.busyBehaviors
      const links = new Set(owner.busyBehaviors.flatMap(row => row.charge ? [row.charge] : []))
      profile.chargeCommands = [...links].map(id => {
        const ability = abils.get(id)
        const cost = list(ability?.fields.Cost).find(item => item.index === '0')?.value
        const bound = [...units.values()].filter(unit => list(unit.fields.AbilArray).some(a => a.value?.Link === id))
        if (!cost?.Charge || !bound.length) throw new Error(owner.id + ': missing unit charge for ' + id)
        return { id, units: bound.map(unit => unit.entityId), charge: cost.Charge }
      })
      const boundTypes = new Set(profile.chargeCommands.flatMap(command => command.units))
      profile.chargeEffects = Object.fromEntries([...boundTypes].map(id => {
        const row = units.get(id)!.fields.ChargeEffects
        return [id, row && { ...row, switches: row.switches.map((s: {requirement?: string}) =>
          ({ ...s, gate: s.requirement && commandGate(s.requirement) })) }]
      }))
      profile.abilityLists = [...boundTypes].map(id => ({
        id, links: list(units.get(id)!.fields.AbilArray).flatMap(({ value }) =>
          value?.Link && value.Link !== '$Null' ? [value.Link] : []),
      }))
    }
    for (const role of ['hall', 'supply', 'extractor'] as const) {
      if (owner[role] && !profile[role]) throw new Error(`${owner.id}: unknown ${role} ${owner[role]}`)
    }
    for (const role of ['scout', 'support'] as const) {
      const links = [...new Set(owner[role] ?? [])]
      if (links.length === 0) continue
      profile[role] = links.map(link => {
        const type = typeOf(link)
        if (type === 0) throw new Error(`${owner.id}: unknown ${role} ${link}`)
        return type
      })
    }
    for (const maker of carrierMakers) {
      if (!typeOf(maker)) throw new Error(`${owner.id}: unknown carrier producer ${maker}`)
    }
    const { builder, caller, ability, capability, reach } = owner
    if (builder || caller || ability || capability || reach) {
      const command = abils.get(ability ?? '')
      const effectLinks = list(command?.fields.Effect).filter(entry => entry.value && entry.value !== '$Null')
      const effect = effects.get(effectLinks[0]?.value)
      const cost = list(command?.fields.Cost).find(entry => entry.index === '0')?.value
      const spawned = list(effect?.fields.SpawnUnit).filter(entry => entry.value && entry.value !== '$Null')
      const charge = { max: Number(cost?.Charge?.CountMax ?? 0), start: Number(cost?.Charge?.CountStart ?? 0),
        use: Number(cost?.Charge?.CountUse ?? 0), interval: Number(cost?.Charge?.TimeUse ?? 0) }
      const minerals = keyed(cost?.Resource, 'Minerals'), gas = keyed(cost?.Resource, 'Vespene')
      const builderType = typeOf(builder ?? ''), callerType = typeOf(caller ?? '')
      const bound = list(units.get(caller ?? '')?.fields.AbilArray).some(item => item.value?.Link === ability)
      if (capability || !builderType || !callerType || !bound || !ability || !Number.isInteger(reach) || reach < 4 ||
          command?.typeId !== 'CAbilEffectTarget' || effectLinks.length !== 1 || effect?.typeId !== 'CEffectCreateUnit' ||
          spawned.length !== 1 || spawned[0]?.value !== builder || Number(effect.fields.SpawnCount ?? 1) !== 1 ||
          !['TargetPoint', 'TargetUnitOrPoint'].includes(effect.fields.WhichLocation?.Value) ||
          [minerals, gas, charge.max, charge.start, charge.use].some(value => !Number.isSafeInteger(value) || value < 0) ||
          charge.start > charge.max || charge.use > charge.max || (charge.use > 0 && !(charge.interval > 0))) {
        profile.unsupportedCall = capability ?? ability ?? 'missing builder call'
      } else {
        profile.call = { builder: builderType, caller: callerType, ability, reach, cost: [minerals, gas], charge }
      }
    }
  }
  while (queue.length > 0) {
    const id = queue.shift()!, ownerUnit = units.get(id)!, f = ownerUnit.fields
    const { harvests, makes } = abilities(f, id)
    const deploy = deployment(f)
    const lanes = list(f.AbilArray).reduce((sum, { value }) => {
      const queued = abils.get(value?.Link)
      const count = queued?.typeId === 'CAbilQueue' ? Math.floor(Number(queued.fields.QueueCount ?? 1)) : 0
      return Number.isSafeInteger(count) && count > 0 ? sum + count : sum
    }, 0)
    const attachTo = list(f.AddedOnArray).map(({ value }) => value?.UnitLink)
      .filter((link): link is string => typeof link === 'string' && units.has(link))
    const addOn: TypeFacts['addOn'] = attachTo.length ? { parents: [...new Set(attachTo)],
      slot: `${Number(f.AddOnOffsetX ?? 0)},${Number(f.AddOnOffsetY ?? 0)}`, role: makes.length || list(f.AbilArray).some(({ value }) => ['CAbilResearch', 'CAbilTrain', 'CAbilBuild'].includes(abils.get(value?.Link)?.typeId ?? '')) ? 'technology' : 'passive' } : undefined
    let spawn: TypeFacts['spawn']
    for (const link of list(f.BehaviorArray)) {
      const behavior = behaviors.get(link.value?.Link)
      if (behavior?.typeId !== 'CBehaviorSpawn') continue
      for (const {value} of list(behavior.fields.InfoArray)) {
        if (!value || !units.has(value.Unit) || (value.Effect && value.Effect !== '$Null')) continue
        const requirement = value.Requirements && value.Requirements !== '$Null' ? String(value.Requirements) : ''
        const cap = requirement ? quietSpawnLimit(requirements.get(requirement), requirementNodes, value.Unit, ownerUnit) : Infinity
        if (cap === null) continue
        const period = Number(value.Delay), max = Math.min(Number(value.MaxCount), cap), count = Number(value.Count ?? 1)
        const start = Number(value.StartCount ?? 0)
        if (!Number.isFinite(period) || period <= 0 || !Number.isSafeInteger(max) || max <= 0 ||
            !Number.isSafeInteger(count) || count <= 0 || !Number.isSafeInteger(start) || start < 0) continue
        spawn = { product: typeOf(value.Unit), count, start: Math.min(start, max), max, period,
          ...(requirement && { requirement }) }
        break
      }
      if (spawn) break
    }
    const resourceGas = f.ResourceType === 'Vespene'
    // Match the game port's resource role for a gas building with its own harvest mechanic.
    const builtOnGas = resourceGas && list(f.BuiltOn).some(({ value }) => typeof value === 'string' && value !== '' && value !== '$Null')
    const resource = f.ResourceState === 'Raw' ? 1 : (f.ResourceState === 'Harvestable' || builtOnGas ? 2 : 0)
    let combat: TypeFacts['combat']
    let battle: TypeFacts['battle']
    let structureMorphs: TypeFacts['structureMorphs']
    if (includeCombat) {
      const durability = includeBattle && unitDurability(f)
      if (durability) {
        battle = { ...durability, radius: Number(f.Radius ?? 0),
          attributes: list(f.Attributes).filter(entry => Number(entry.value) === 1).map(entry => entry.index),
          weapons: [], unsupported: [],
          ...(battleNeedsOccupant(ownerUnit, abils, behaviors, weaponValidators) && { requiresOccupant: true }) }
      }
      const pathMode = movers.get(f.Mover)?.fields.PathMode
      const flies = flag(f.PlaneArray, 'Air') && (!flag(f.PlaneArray, 'Ground') || pathMode === 'Flying')
      combat = { flies, ...(pathMode === 'Float' && { waterOnly: true }), hits: 0, weapons: [], unresolved: [] }
      // EnginePortSC2.ReadMakes records CAbilAttack independently of weapon
      // target filters. A detector or caster may carry a range marker only.
      if (includeBattle && declaredWeapons) {
        combat.attackCommand = list(f.AbilArray).some(({ value }) => abils.get(value?.Link)?.typeId === 'CAbilAttack')
      }
      for (const { value } of list(f.WeaponArray)) {
        const link = value?.Link
        if (!link || link === '$Null') continue
        const weapon = weapons.get(link)
        // Galaxy skips an invalid catalog entry. Only a complete declaration index can show
        // that a missing weapon is invalid rather than missing from the simulation export.
        if (!weapon && declaredWeapons && !declaredWeapons.has(link)) {
          (combat.absent ??= []).push(link)
          continue
        }
        if (!weapon || (weapon.fields.TargetFilters !== undefined && typeof weapon.fields.TargetFilters !== 'string')) {
          combat.unresolved.push(link)
          battle?.unsupported.push({ id: link, reason: 'Unresolved weapon declaration' })
          continue
        }
        // A permanent starting loadout can activate an otherwise disabled weapon.
        // An optional switch or a conditional buff is not a starting loadout.
        if (flag(value.Options, 'Disabled') || (flag(weapon.fields.Options, 'Disabled') &&
            !list(f.BehaviorArray).some(({ value: slot }) => {
              const buff = behaviors.get(slot?.Link)
              if (buff?.typeId !== 'CBehaviorBuff') return false
              const fields = buff.fields
              return !list(fields.DisableValidatorArray).length && !list(fields.RemoveValidatorArray).length &&
                Number(fields.Duration ?? 0) === 0 &&
                list(fields.Modification?.WeaponEnableArray).some(entry => entry.value === link)
            }))) {
          (combat.disabled ??= []).push(link)
          continue
        }
        const filters = weapon.fields.TargetFilters ?? ''
        const [required = '', excluded = ''] = filters.toLowerCase().split(';', 2)
        if (!excluded.includes('ground') && !required.includes('air')) combat.hits |= 1
        if (!excluded.includes('air') && !required.includes('ground')) combat.hits |= 2
        combat.weapons.push({ id: link, filters })
        if (battle) {
          const attack = battleWeapon(weapon, effects, weaponValidators)
          if (typeof attack === 'string') {
            battle.unsupported.push({ id: link, reason: attack })
            const independent = independentHit(weapon, effects, weaponValidators)
            if (independent) (battle.directHits ??= []).push(independent)
            const original = weapon.fields.Effect
            const root = original || weapon.entityId
            if (effects.get(root)?.typeId === 'CEffectSwitch') {
              const missing = new Map<string, string>()
              const impact = commonImpact(root, effects, weaponValidators, missing)
              if (impact && missing.size === 1) {
                const [effect, link] = [...missing][0]!
                const projected = battleWeapon({ ...weapon, fields: { ...weapon.fields, Effect: impact.damage } }, effects, weaponValidators)
                if (projected && typeof projected !== 'string') {
                  (battle.candidateLocations ??= []).push({ effect, missing: link, weapon: { ...projected, commonImpact: impact } })
                }
              }
            }
            const candidate = literalWeaponEffectCandidate(link, original)
            if (candidate && effects.has(candidate)) {
              const projected = battleWeapon({ ...weapon, fields: { ...weapon.fields, Effect: candidate } }, effects, weaponValidators)
              if (projected && typeof projected !== 'string') {
                (battle.candidateWeaponLinks ??= []).push({ original, candidate, weapon: projected })
              }
            }
          } else if (attack) battle.weapons.push(attack)
          else (battle.inertWeapons ??= []).push(link)
        }
      }
      if (flag(f.Attributes, 'Structure')) {
        for (const { value } of list(f.AbilArray)) {
          const ability = abils.get(value?.Link)
          if (ability?.typeId !== 'CAbilMorph') continue
          const command = list(ability.fields.CmdButtonArray).find(item => item.index === 'Execute')?.value
          const requirement = command?.Requirements
          const button = command?.DefaultButtonFace
          const execution: NonNullable<NonNullable<TypeFacts['structureMorphs']>[number]['execution']> | undefined = includeBattle ? {
            ...(typeof button === 'string' && button && button !== '$Null' && { button }),
            ...(flag(ability.fields.Flags, 'Automatic') && { automatic: true }),
            validators: list(ability.fields.ValidatorArray).map(({ value }) => value)
              .filter((value): value is string => typeof value === 'string' && value !== '' && value !== '$Null'),
            ...(flag(ability.fields.Flags, 'IgnoreUnitCost') && { abilityFeeOnly: [
              Math.max(0, keyed(ability.fields.Cost?.Resource, 'Minerals')),
              Math.max(0, keyed(ability.fields.Cost?.Resource, 'Vespene')),
            ] }),
          } : undefined
          for (const { value: info } of list(ability.fields.InfoArray)) {
            const product = units.get(info?.Unit)
            if (!product || product.entityId === id || !flag(product.fields.Attributes, 'Structure')) continue
            const stats = includeBattle ? list(info.SectionArray).find(section => section.index === 'Stats')?.value : undefined
            const usesBuildTime = list(stats?.UseBuildTimeArray).some(({ index, value }) =>
              (index === 'Delay' || index === 'Duration') && Number(value) === 1)
            const time = usesBuildTime ? Number(product.fields.BuildTime) : list(stats?.DurationArray)
              .reduce((sum, phase) => sum + Math.max(0, Number(phase.value) || 0), 0)
            structureMorphs ??= []
            structureMorphs.push({ product: typeOf(product.entityId), ability: ability.entityId,
              ...(execution && { execution }),
              ...(Number.isFinite(time) && time > 0 && { time }),
              ...(typeof requirement === 'string' && requirement && requirement !== '$Null' && { requirement }) })
          }
        }
      }
    }
    const glossary = includeBattle ? unitGlossary(f) : undefined
    types[index.get(id)!] = { id, race: String(f.Race ?? ''), food: Number(f.Food ?? 0), cost: [keyed(f.CostResource, 'Minerals'), keyed(f.CostResource, 'Vespene')],
      ...(glossary && { glossary }),
      dropOff: dropOff(f), harvests, resource,
      ...(resource === 2 && { harvestable: f.ResourceState === 'Harvestable' }),
      resourceGas, structure: flag(f.Attributes, 'Structure'), speed: Number(f.Speed ?? 0), ...(combat && { combat }),
      ...(structureMorphs && { structureMorphs }), ...(battle && { battle }),
      makes: makes.map(({ id: product, carrier, batch, ...make }) => ({ ...make, product: typeOf(product),
        ...(carrier && { carrier: typeOf(carrier) }), ...(batch && { batch: { ...batch, products: batch.products.map(typeOf) } }) })),
      ...(includeBattle && f.WarpSources?.length && { warpSources: f.WarpSources }),
      ...(deploy && { deploy: { product: typeOf(deploy.id), inPlace: deploy.inPlace, seconds: deploy.seconds, ability: deploy.ability } }), ...(spawn && { spawn }),
      ...(lanes > 0 && { lanes }), ...(addOn && { addOn }) }
  }
  // A shared add-on entry can name every structure of a family; only the structures whose own ability builds it attach it.
  for (const type of types) {
    if (!type.addOn) continue
    const builders = new Set(types.filter(maker => maker.makes.some(make => make.kind === 'build' && types[make.product] === type)).map(maker => maker.id))
    const parents = type.addOn.parents.filter(parent => builders.has(parent))
    const gains = parents.map(parent => [parent, addOnLanes(units.get(parent)!, units.get(type.id)!, behaviors, requirements, requirementNodes)] as const)
      .filter(([, count]) => count > 0)
    // A technical object attached to steer a structure (its command priority) is no structure, so no add-on to order.
    if (parents.length && type.structure) type.addOn = { ...type.addOn, parents, ...(gains.length && { lanes: Object.fromEntries(gains) }) }
    else delete type.addOn
  }
  const unsupportedCarriers = [...carrierMakers].filter(maker => !types[index.get(maker)!]!.makes.some(make => make.carrier))
  if (profile && unsupportedCarriers.length > 0) profile.unsupportedCarriers = unsupportedCarriers
  const morphGates: NonNullable<CatalogFacts['morphGates']> = Object.create(null)
  const morphAliases: NonNullable<CatalogFacts['morphAliases']> = Object.create(null)
  if (includeBattle) {
    const aliases = new Map<string, Set<number>>()
    for (const type of types) {
      const unit = index.get(type.id)
      if (!unit || !type.structure) continue
      for (const { value } of list(units.get(type.id)?.fields.TechAliasArray)) {
        if (typeof value !== 'string' || !value || value === '$Null') continue
        const matches = aliases.get(value) ?? new Set<number>()
        matches.add(unit)
        aliases.set(value, matches)
      }
    }
    const starting = new Set(races.flatMap(race => race.start.map(u => u.type)))
    const builders = new Set([...starting, ...(profile?.call ? [profile.call.builder] : [])])
    const direct = new Set([...builders].flatMap(builder => types[builder]!.makes
      .filter(m => m.kind === 'build' && !m.requires && !m.carrier && !m.blockedOnReadyMaker).map(m => m.product)))
    const techUnit = (link: string) => {
      if (units.has(link)) {
        const unit = index.get(link)
        return unit && types[unit]?.structure ? unit : undefined
      }
      const matches = aliases.get(link)
      if (!matches || matches.size === 1) return matches && [...matches][0]
      // Prove a sufficient form of an alias, without assuming the other forms are available.
      for (const allowed of [starting, direct]) {
        const options = [...matches].filter(type => allowed.has(type))
        if (options.length === 1) return options[0]
      }
      return undefined
    }
    // Grow one construction depth at a time. An alias can acquire a witness only after
    // the builder has a proven route to that form (for example a grounded production building).
    const recipes = types.flatMap(type => type.makes)
    for (;;) {
      const conditions = new Map<string, number[] | undefined>()
      for (const { technology, product } of recipes) {
        if (!technology || technology.units !== undefined) continue
        const { requirement } = technology
        if (!conditions.has(requirement)) conditions.set(requirement,
          completeUnitRequirements(requirement, requirements, requirementNodes, techUnit, direct))
        const gates = conditions.get(requirement)
        if (gates) technology.units = gates
        else {
          const showOnly = showOnlyRequirement(requirements.get(requirement), requirementNodes, types[product]!.id)
          if (showOnly) Object.assign(technology, { units: [], showOnly })
        }
      }
      const next = [...builders].flatMap(builder => types[builder]!.makes.filter(m =>
        m.kind === 'build' && !direct.has(m.product) && !m.carrier && !m.blockedOnReadyMaker && m.time > 0 &&
        (!m.requires || m.technology?.units?.every(t => starting.has(t) || direct.has(t)))))
      if (!next.length) break
      for (const m of next) direct.add(m.product)
    }
    for (const type of types) for (const { execution } of type.structureMorphs ?? []) {
      if (!execution?.validators.length) continue
      const places = [...abils.values()].flatMap(({ typeId, fields }) => typeId === 'CAbilBuild' ? list(fields.InfoArray)
        .filter(({ value }) => list(value?.Unit).some(({ value: unit }) => unit === type.id) || value?.Unit === type.id)
        .map(({ value }) => new Set(list(value.ValidatorArray).map(row => row.value))) : [])
      const placed = execution.validators.filter(id => places.length && places.every(place => place.has(id)))
      if (placed.length) execution.placed = placed
    }
    // A recipe that asks something of its own maker stays without `units`, so nothing takes it for an open one.
    const named = (type: TypeFacts, link: string) => type.id === link ||
      list(units.get(type.id)?.fields.TechAliasArray).some(({ value }) => value === link)
    for (const maker of types) {
      const shapes = new Set([types.indexOf(maker)])
      for (const shape of shapes) for (const { product } of types[shape]!.structureMorphs ?? []) shapes.add(product)
      for (const { technology } of maker.makes) {
        if (!technology || technology.units !== undefined) continue
        const attached = new Set<number>(), shape = new Set<number>(), buffs = new Set<string>(), carriers = new Set<number>()
        const present = completeUnitRequirements(technology.requirement, requirements, requirementNodes, techUnit, direct, (type, state, link) => {
          if (type === 'CRequirementCountBehavior') {
            if (state === 'CompleteOnlyAtUnit') return !!buffs.add(link)
            // Counted for the whole player: the one structure that carries it, or the add-on that brings it along when
            // it is attached, has to stand somewhere.
            const carry = state === 'CompleteOnly' ? types.flatMap((unit, at) => {
              const fields = units.get(unit.id)?.fields
              return unit.structure && (list(fields?.BehaviorArray).some(({ value }) => value?.Link === link) || unit.addOn &&
                list(fields?.AddedOnArray).some(({ value }) => value?.BehaviorLink === link || value?.ParentBehaviorLink === link)) ? [at] : []
            }) : []
            if (carry.length === 1) carriers.add(carry[0]!)
            return carry.length === 1
          }
          if (type !== 'CRequirementCountUnit' || state !== 'CompleteOnlyAtUnit') return false
          const fits = types.flatMap((unit, at) => unit.addOn?.parents.includes(maker.id) && named(unit, link) ? [at] : [])
          if (fits.length === 1) return !!attached.add(fits[0]!)
          const own = fits.length ? [] : [...shapes].filter(at => named(types[at]!, link))
          if (own.length === 1) shape.add(own[0]!)
          return own.length === 1
        })
        if (present && shape.size < 2 && attached.size + shape.size + buffs.size + carriers.size)
          technology.atMaker = { units: [...new Set([...present, ...carriers])], attached: [...attached],
            ...(shape.size && { shape: [...shape][0]! }), ...(buffs.size && { buffs: [...buffs] }) }
      }
    }
    const required = new Set(types.flatMap(({ structureMorphs }) => structureMorphs?.flatMap(morph => morph.requirement ? [morph.requirement] : []) ?? []))
    const links = new Set<string>()
    for (const requirement of required) {
      const gate = commandGate(requirement, links)
      if (gate) morphGates[requirement] = gate
    }
    for (const type of types) {
      for (const { value } of list(units.get(type.id)?.fields.TechAliasArray)) {
        if (links.has(value)) (morphAliases[value] ??= []).push(index.get(type.id)!)
      }
    }
  }
  return { types, races, ...(profile && { profile }), ...(Object.keys(morphGates).length && { morphGates }),
    ...(Object.keys(morphAliases).length && { morphAliases }) }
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
