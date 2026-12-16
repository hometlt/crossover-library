// Project the periodic, capped warp sources that can be simulated on an undisturbed base.
const children = (node, key) => node?.children.filter(child => child.name === key) ?? []
const child = (node, key) => children(node, key)[0]
const value = (node, key) => node?.attributes[key] ?? child(node, key)?.attributes.value
const links = (node, key) => children(node, key).map(entry => entry.attributes.value)
const event = (node, key) => children(node, 'EffectArray').find(entry => entry.attributes.index === key)?.attributes.value

export function warpSourceFacts(catalog, entities) {
  const resolve = (ns, id, type) => {
    const node = id && catalog.resolve(ns, id)?.element
    return node?.name === type ? node : undefined
  }
  const commands = new Map()
  for (const ability of entities.filter(entry => entry.typeId === 'CAbilWarpTrain')) {
    for (const { index, value: recipe } of ability.fields.InfoArray ?? []) {
      const charge = recipe?.Charge
      if (charge?.Location !== 'Player' || !charge.Link || charge.Link === '$Null' ||
          !recipe.Unit || !(Number(charge.CountUse) > 0)) continue
      commands.set(ability.entityId + ',' + index, { pool: charge.Link, product: recipe.Unit, use: Number(charge.CountUse) })
    }
  }
  if (commands.size === 0) return
  const warpUnits = [...commands.values()]
  for (const unit of entities.filter(entry => entry.namespace === 'Unit')) {
    for (const { value: slot } of unit.fields.BehaviorArray ?? []) {
      const behavior = slot?.Link
      const buff = resolve('Behavior', behavior, 'CBehaviorBuff')
      if (!buff || !children(buff, 'BuffFlags').some(flag =>
        flag.attributes.index === 'DisableWhileUnderConstruction' && flag.attributes.value === '1')) continue
      const period = Number(value(buff, 'Period'))
      const disable = links(buff, 'DisableValidatorArray')
      if (!(period > 0) || !Number.isInteger(period * 16) || disable.length !== 2) continue
      const capped = disable.map(id => resolve('Validator', id, 'CValidatorEffectTreeUserData')).find(Boolean)
      const cooldownReady = disable.map(id => resolve('Validator', id, 'CValidatorUnitCompareCooldown')).find(Boolean)
      if (!capped || !cooldownReady || value(capped, 'Compare') !== 'LT' ||
          value(child(capped, 'BehaviorScope'), 'Behavior') !== behavior || value(cooldownReady, 'Compare') !== 'LE' ||
          Number(value(cooldownReady, 'Value') ?? 0) !== 0) continue
      const resetAbility = value(cooldownReady, 'Ability')
      const timer = resolve('Abil', resetAbility, 'CAbilEffectInstant')
      const cooldown = Number(value(child(child(timer, 'Cost'), 'Cooldown'), 'TimeUse'))
      const incId = value(buff, 'PeriodicEffect')
      const inc = resolve('Effect', incId, 'CEffectUserData')
      if (!inc || value(child(inc, 'BehaviorScope'), 'Behavior') !== behavior || !(cooldown > 0)) continue
      const capId = links(child(capped, 'Value'), 'AccumulatorArray')[0]
      const cap = Number(value(resolve('Accumulator', capId, 'CAccumulatorConstant'), 'Amount'))
      if (!Number.isSafeInteger(cap) || cap <= 0 || links(child(inc, 'ValidateMax'), 'AccumulatorArray')[0] !== capId) continue
      const node = resolve('Unit', unit.entityId, unit.typeId)
      const resetId = event(node, 'Birth')
      const reset = resolve('Effect', resetId, 'CEffectModifyUnit')
      if (!children(reset, 'Cost').some(cost =>
        [resetAbility + ',0', resetAbility + ',Execute'].includes(value(cost, 'Abil')) &&
        Number(value(child(cost, 'Fraction'), 'Cooldown')) === 1)) continue
      const onSuccess = resolve('Effect', value(inc, 'EffectSuccess'), 'CEffectSet')
      const follow = links(onSuccess, 'EffectArray')
      const grantId = value(inc, 'EffectFailure')
      if (follow.length !== 2 || !follow.includes(resetId) || !follow.includes(grantId)) continue
      const grant = resolve('Effect', grantId, 'CEffectModifyUnit')
      for (const cost of children(grant, 'Cost')) {
        const command = value(cost, 'Abil')
        const target = commands.get(command)
        const amount = -Number(value(cost, 'ChargeCountUse'))
        if (!target || !Number.isSafeInteger(amount) || amount <= 0) continue
        const consumers = warpUnits.filter(recipe => recipe.pool === target.pool && recipe.use === amount).flatMap(({ product }) => {
          const productUnit = catalog.resolve('Unit', product)?.element
          const create = resolve('Effect', event(productUnit, 'Create'), 'CEffectCreatePersistent')
          const search = resolve('Effect', value(create, 'ExpireEffect'), 'CEffectEnumArea')
          const area = children(search, 'AreaArray')
          if (area.length !== 1 || Number(value(area[0], 'MaxCount')) !== 1) return []
          const subtractId = value(area[0], 'Effect')
          const subtract = resolve('Effect', subtractId, 'CEffectUserData')
          const consumeId = value(subtract, 'EffectSuccess')
          const consume = resolve('Effect', consumeId, 'CEffectSet')
          if (value(subtract, 'Operation') !== 'Subtract' ||
              value(child(subtract, 'BehaviorScope'), 'Behavior') !== behavior ||
              consumeId !== value(subtract, 'EffectFailure') ||
              !links(consume, 'EffectArray').includes(resetId)) return []
          return [{ product, search: value(create, 'ExpireEffect'), subtract: subtractId, rearm: consumeId }]
        })
        if (!consumers.length) continue
        const source = { pool: target.pool, command, amount, cap, period, cooldown,
          behavior, grant: grantId, reset: resetId, consumers }
        ;(unit.fields.WarpSources ??= []).push(source)
      }
    }
  }
}
