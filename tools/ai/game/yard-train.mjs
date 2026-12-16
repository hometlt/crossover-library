// A yard can pay on Specialize and issue Train itself when the charge is ready.
// Keep the zero-time release intact in the raw catalogue. Only the production
// projection may fold a verified preparation into its existing paid queue.
export function yardTrainPreparation(catalog, registration, recipe, unit) {
  const { abilityBuildAdvanced: build, abilityTrain: train } = registration
  const slot = recipe.command?.slot
  if (!train || !build || train !== recipe.command?.ability || !/^Train[1-9]\d*$/u.test(slot) ||
      recipe.kind !== 'train' || recipe.time !== 0 || recipe.count !== 1 || recipe.consumes ||
      recipe.batch || recipe.warp || !unit.deploy || unit.structure || unit.food !== 0) return
  const product = unit.id
  const nodes = (row, name) => row?.children.filter(n => n.name === name) ?? []
  const one = (row, name) => {
    const list = nodes(row, name)
    if (list.length === 1) return list[0].attributes
  }
  const resolve = (kind, id, type) => {
    const record = id && catalog.resolve(kind, id)
    return record?.typeId === type ? record.element : undefined
  }
  const info = (ability, type, index) => nodes(resolve('Abil', ability, type), 'InfoArray')
    .find(item => item.attributes.index === index)
  const index = Number(slot.slice(5))
  const key = 'Specialize' + index
  const prep = info(build, 'CAbilSpecialize', key)
  const release = info(train, 'CAbilTrain', slot)
  const progress = product + '@ConstructionInProgress'
  const done = product + '@ConstructionCompleted'
  if (prep?.attributes.Effect !== product + '@Construction' || release?.attributes.Time !== '0' ||
      one(release, 'Unit')?.value !== product) return
  const requirement = one(prep, 'Button')?.Requirements
  const gates = nodes(resolve('Requirement', requirement, 'CRequirement'), 'NodeArray')
  const use = gates.find(g => g.attributes.index === 'Use')?.attributes.Link
  const condition = resolve('RequirementNode', use, 'CRequirementAnd')
  const unlocked = condition ? !nodes(condition, 'OperandArray').length :
    one(resolve('RequirementNode', use, 'CRequirementConst'), 'Value')?.value === '1'
  if (!unlocked || gates.length !== 2 ||
      !gates.some(g => g.attributes.index === 'Show' && g.attributes.Link === 'RTSSupportQueueNotOccupied')) return
  const releaseGate = one(release, 'Button')?.Requirements
  const show = one(resolve('Requirement', releaseGate, 'CRequirement'), 'NodeArray')
  if (!releaseGate || releaseGate !== recipe.technology?.requirement || show?.index !== 'Show') return
  const operands = nodes(resolve('RequirementNode', show.Link, 'CRequirementOr'), 'OperandArray')
  const states = operands.map(n => one(resolve('RequirementNode', n.attributes.value, 'CRequirementCountBehavior'), 'Count'))
  if (states.length !== 2 || ![progress, done].every(link =>
    states.some(c => c?.Link === link && c.State === 'CompleteOnlyAtUnit'))) return

  const effects = id => nodes(resolve('Effect', id, 'CEffectSet'), 'EffectArray').map(n => n.attributes.value)
  const construction = effects(prep.attributes.Effect)
  if (!['RTSSupportQueueOccupied', progress, done].every(id => construction.includes(id)) ||
      ![progress, done].every(id => one(resolve('Effect', id, 'CEffectApplyBehavior'), 'Behavior')?.value === id)) return
  const reset = one(resolve('Behavior', progress, 'CBehaviorBuff'), 'InitialEffect')?.value
  const start = product + '@ResetChargeTimeStart'
  if (!effects(reset).includes(start)) return
  const cost = one(resolve('Effect', start, 'CEffectModifyUnit'), 'Cost')
  const charge = one(release, 'Charge')
  const seconds = Number(cost?.ChargeTimeUse)
  if (cost?.Abil !== train + ',' + slot || cost.index !== '0' || !Number.isSafeInteger(seconds) || seconds < 1 ||
      charge?.Location !== 'Unit' || !charge.Link || charge.CountUse !== '1' || charge.CountStart !== '0' ||
      charge.CountMax !== '1' || Number(charge.TimeUse) !== seconds) return
  const buff = resolve('Behavior', done, 'CBehaviorBuff')
  const validator = resolve('Validator', one(buff, 'DisableValidatorArray')?.value, 'CValidatorUnitCompareChargeUsed')
  if (one(validator, 'Ability')?.value !== train || one(validator, 'ChargeLink')?.value !== charge.Link ||
      one(validator, 'Location')?.value !== 'Unit' || one(validator, 'Compare')?.value !== 'Eq' ||
      one(validator, 'Value')?.value !== '0' || one(buff, 'PeriodCount')?.value !== '1' ||
      Number(one(buff, 'Period')?.value) !== 1 / 16) return
  const orders = effects(one(buff, 'PeriodicEffect')?.value)
    .map(id => resolve('Effect', id, 'CEffectIssueOrder')).filter(Boolean)
  if (orders.length !== 1 || one(orders[0], 'WhichUnit')?.Value !== 'Caster' ||
      one(orders[0], 'Abil')?.value !== train || Number(one(orders[0], 'AbilCmdIndex')?.value) !== index - 1) return
  const resources = ['Minerals', 'Vespene']
  for (const row of [prep, release]) {
    const entries = nodes(row, 'Resource')
    if (new Set(entries.map(n => n.attributes.index)).size !== entries.length ||
        entries.some(n => !resources.includes(n.attributes.index))) return
    for (const [i, resource] of resources.entries()) {
      const amount = Number(entries.find(n => n.attributes.index === resource)?.attributes.value ?? 0)
      if (!Number.isSafeInteger(amount) || amount !== (row === prep ? 1 : -1) * unit.cost[i]) return
    }
  }
  if (!unit.cost.some(c => c > 0) || unit.cost.some(c => c < 0)) return
  return { prepare: build + ',' + key, release: train + ',' + slot, requirement, releaseGate, seconds, charge: charge.Link }
}
