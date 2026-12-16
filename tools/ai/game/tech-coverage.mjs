// Audit completed tech targets across one or more replays from the same faction and build.
// node tech-coverage.mjs <replay> [...] or --run=<report.json> [...], with --targets=<json> --race=<key> --out=<json>
// Multiple inputs are complementary scenarios. Do not mix factions or balance revisions.
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { isDeepStrictEqual } from 'node:util'
import { consistentPackageIdentity } from './package-fingerprints.mjs'
import { canonicalReplayRace, openingUnitCounts, openingUnitTypes, replayPlayerSlot } from './match-opening.mjs'
import { modkit } from '../workspace.mjs'

const AI_PACKAGE = {
  'installed ViseAI': 'file:Mods/crossover-library/mods/ViseAI.SC2Mod',
  'installed ViseAITest': 'file:Mods/crossover-library/tools/ai/mods/ViseAITest.SC2Mod',
}
const fileHash = file => createHash('sha256').update(readFileSync(file)).digest('hex')
const techPauseLoops = 5 * 60 * 22.4
const stockRaceIds = { Terran: 'Terr', Zerg: 'Zerg', Protoss: 'Prot' }

const clock = loop => {
  const s = Math.round(loop / 22.4)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export function replayTag(index, recycle) {
  const stride = 2 ** 18
  if (!Number.isSafeInteger(index) || index < 0 || !Number.isInteger(recycle) || recycle < 0 || recycle >= stride) return null
  const tag = index * stride + recycle
  return Number.isSafeInteger(tag) && tag > 0 ? String(tag) : null
}

// The API can prefix its 32-bit replay tag with a high word of one.
export function trackerTagForOrder(tag) {
  const low = Number(tag) - 2 ** 32
  return Number.isSafeInteger(low) && low > 0 && low < 2 ** 32 ? String(low) : String(tag)
}

export function replayTechEvents(trackerEvents, player, supplyTypes = new Set(), upgradeAffected = {}, spawnedTypes = new Set(), supplyLimit = null) {
  const units = new Map()
  const reached = new Map()
  const started = new Map()
  const completedMakers = new Map()
  const completions = new Map()
  const creators = new Map()
  const makerForms = new Map()
  const upgradeRosters = new Map()
  const shapes = new Map()
  const formEntries = new Map()
  const spawnedMakers = new Map()
  const supply = { providers: [], snapshots: [], limit: supplyLimit, capBasis: supplyLimit === null ? 'tracker-food-made' : 'provided-supply-limit' }
  const pendingSupply = new Set()
  const playerStats = []
  const supplyEvent = (event, name, key, loop, pending = false) => {
    if (!supplyTypes.has(name)) return
    supply.providers.push({ event, name, unit: key, loop, time: clock(loop), pending })
    if (pending && (event === 'started' || event === 'gained' || event === 'changed-to')) pendingSupply.add(key)
    else pendingSupply.delete(key)
  }
  const remember = (map, name, loop) => {
    if (name && !map.has(name)) map.set(name, { loop, first: clock(loop) })
  }
  const note = (name, loop, kind) => {
    if (!name || loop <= 0) return
    if (kind !== 'shape') {
      if (!completions.has(name)) completions.set(name, [])
      completions.get(name).push({ loop, kind: kind === 'upgrade' ? 'upgrade' : 'unit' })
    }
    const was = reached.get(name)
    if (was) { was.count += 1; return }
    reached.set(name, { name, kind, first: clock(loop), loop, count: 1 })
  }
  const endMakerForm = e => {
    const forms = makerForms.get(replayTag(e.unitTagIndex, e.unitTagRecycle))
    if (forms) forms.push({ loop: e.gameloop, from: null, to: null })
  }
  for (const e of trackerEvents) {
    const key = `${e.unitTagIndex}:${e.unitTagRecycle}`
    const unit = units.get(key)
    if (e.event === 'UnitInit') {
      endMakerForm(e)
      pendingSupply.delete(key)
      units.set(key, { owner: e.controlPlayerId, builder: e.controlPlayerId, name: e.unitTypeName, created: e.gameloop, pending: true })
      if (e.controlPlayerId === player && e.gameloop > 0) remember(started, e.unitTypeName, e.gameloop)
      if (e.controlPlayerId === player) supplyEvent('started', e.unitTypeName, key, e.gameloop, true)
    }
    else if (e.event === 'UnitBorn') {
      if (unit?.name !== e.unitTypeName || unit?.owner !== e.controlPlayerId) endMakerForm(e)
      pendingSupply.delete(key)
      if (e.controlPlayerId === player) {
        if (spawnedTypes.has(e.unitTypeName) && !spawnedMakers.has(key)) {
          const tag = replayTag(e.unitTagIndex, e.unitTagRecycle)
          if (tag) spawnedMakers.set(key, {
            tag, type: e.unitTypeName, born: e.gameloop,
            parentTag: replayTag(e.creatorUnitTagIndex, e.creatorUnitTagRecycle), forms: [], products: [],
          })
        }
        remember(completedMakers, e.unitTypeName, e.gameloop)
        // A UnitDone and a UnitBorn for the same completed type and tag are one object.
        if (!unit || (unit.pending && unit.builder === player && unit.created > 0) ||
            (!unit.pending && unit.owner === player && unit.name !== e.unitTypeName)) {
          note(e.unitTypeName, e.gameloop, 'unit')
        }
        if (!unit || unit.pending || unit.owner !== player || unit.name !== e.unitTypeName) {
          supplyEvent('completed', e.unitTypeName, key, e.gameloop)
        }
        const makerTag = replayTag(e.creatorUnitTagIndex, e.creatorUnitTagRecycle)
        const productTag = replayTag(e.unitTagIndex, e.unitTagRecycle)
        if (e.gameloop > 0 && productTag && makerTag && e.unitTypeName && e.creatorAbilityName) {
          const maker = units.get(`${e.creatorUnitTagIndex}:${e.creatorUnitTagRecycle}`)
          if (!creators.has(e.unitTypeName)) creators.set(e.unitTypeName, new Map())
          const births = creators.get(e.unitTypeName)
          const source = spawnedMakers.get(`${e.creatorUnitTagIndex}:${e.creatorUnitTagRecycle}`)
          // Consuming a maker and spawning its product can be reported in either order in the same loop.
          if (!births.has(productTag) && source && source.exit?.kind !== 'lost' &&
              (!source.exit || source.exit.loop === e.gameloop)) {
            source.products.push({ tag: productTag, type: e.unitTypeName, loop: e.gameloop, ability: e.creatorAbilityName })
          }
          if (!births.has(productTag)) births.set(productTag, {
            loop: e.gameloop, productTag, makerTag, makerAtBirth: maker?.name ?? null, ability: e.creatorAbilityName,
          })
        }
      }
      units.set(key, { owner: e.controlPlayerId, name: e.unitTypeName, pending: false })
    }
    else if (e.event === 'UnitDone' && unit?.pending) {
      unit.pending = false
      if (unit.owner === player) {
        remember(completedMakers, unit.name, e.gameloop)
        if (unit.builder === player && unit.created > 0) note(unit.name, e.gameloop, 'structure')
        supplyEvent('completed', unit.name, key, e.gameloop)
      }
    }
    else if (e.event === 'UnitTypeChange' && unit) {
      if (e.unitTypeName !== unit.name && unit.owner === player) {
        supplyEvent('changed-from', unit.name, key, e.gameloop, unit.pending)
        supplyEvent('changed-to', e.unitTypeName, key, e.gameloop, unit.pending)
      }
      if (e.unitTypeName !== unit.name && !unit.pending && unit.owner === player) {
        const source = spawnedMakers.get(key)
        if (source && !source.exit) {
          source.forms.push({ from: unit.name, to: e.unitTypeName, loop: e.gameloop })
        }
        remember(completedMakers, e.unitTypeName, e.gameloop)
        note(e.unitTypeName, e.gameloop, 'shape')
        if (e.gameloop > 0) {
          const tag = replayTag(e.unitTagIndex, e.unitTagRecycle)
          if (tag) {
            if (!makerForms.has(tag)) makerForms.set(tag, [])
            makerForms.get(tag).push({ loop: e.gameloop, from: unit.name, to: e.unitTypeName })
          }
          const from = shapes.get(e.unitTypeName) ?? new Map()
          remember(from, unit.name, e.gameloop)
          shapes.set(e.unitTypeName, from)
          // Store the last entry by tag so repeated toggles do not create extra units.
          if (!formEntries.has(e.unitTypeName)) formEntries.set(e.unitTypeName, new Map())
          formEntries.get(e.unitTypeName).set(key, e.gameloop)
        }
      }
      unit.name = e.unitTypeName
    }
    else if (e.event === 'UnitOwnerChange' && unit) {
      if (unit.owner !== e.controlPlayerId) endMakerForm(e)
      const source = spawnedMakers.get(key)
      if (source && !source.exit && e.controlPlayerId !== player) source.exit = { kind: 'lost', loop: e.gameloop }
      if (unit.owner === player && e.controlPlayerId !== player) supplyEvent('lost', unit.name, key, e.gameloop, unit.pending)
      if (unit.owner !== player && e.controlPlayerId === player) supplyEvent('gained', unit.name, key, e.gameloop, unit.pending)
      unit.owner = e.controlPlayerId
      if (!unit.pending && unit.owner === player) remember(completedMakers, unit.name, e.gameloop)
    }
    else if (e.event === 'UnitDied') {
      endMakerForm(e)
      const source = spawnedMakers.get(key)
      if (source && !source.exit) source.exit = { kind: 'died', loop: e.gameloop }
      if (unit?.owner === player) supplyEvent('died', unit.name, key, e.gameloop, unit.pending)
      units.delete(key)
    }
    else if (e.event === 'Upgrade' && e.playerId === player) {
      note(e.upgradeTypeName, e.gameloop, 'upgrade')
      const types = Object.hasOwn(upgradeAffected, e.upgradeTypeName) ? upgradeAffected[e.upgradeTypeName].types : []
      if (e.gameloop > 0 && types.length > 0) {
        const counts = new Map(types.map(type => [type, 0]))
        for (const unit of units.values()) {
          if (unit.owner === player && !unit.pending && counts.has(unit.name)) counts.set(unit.name, counts.get(unit.name) + 1)
        }
        if (!upgradeRosters.has(e.upgradeTypeName)) upgradeRosters.set(e.upgradeTypeName, [])
        upgradeRosters.get(e.upgradeTypeName).push({ loop: e.gameloop, ready: Object.fromEntries(counts) })
      }
    }
    else if (e.event === 'PlayerStats' && e.playerId === player && e.stats) {
      const { foodMade, foodUsed, mineralsCurrent, vespeneCurrent, workersActiveCount } = e.stats
      const foodCap = supplyLimit === null || !Number.isFinite(foodMade) ? foodMade : Math.min(foodMade, supplyLimit)
      playerStats.push({
        loop: e.gameloop, minerals: mineralsCurrent, vespene: vespeneCurrent,
        foodCap, foodUsed, activeWorkers: workersActiveCount,
      })
      if (supplyTypes.size > 0 && foodMade > 0 && Number.isFinite(foodUsed)) {
        supply.snapshots.push({
          loop: e.gameloop, time: clock(e.gameloop), cap: foodCap, provided: foodMade, used: foodUsed,
          atOrOverCap: foodUsed >= foodCap, atSupplyLimit: supplyLimit === null ? null : foodUsed >= supplyLimit,
          pendingProviders: pendingSupply.size,
          minerals: mineralsCurrent, vespene: vespeneCurrent,
        })
      }
    }
  }
  return { reached: [...reached.values()], started: new Set(started.keys()), startedAt: started, completedMakers, completions, creators, makerForms, upgradeRosters, shapes, formEntries, supply, spawnedMakers, playerStats }
}

function summarizeSpawnedMakers(types, makers) {
  return Object.fromEntries([...types].map(type => {
    const lives = [...makers.values()].filter(maker => maker.type === type)
    const products = new Map()
    for (const maker of lives) {
      for (const product of maker.products) products.set(product.type, (products.get(product.type) ?? 0) + 1)
    }
    return [type, {
      born: lives.length,
      withFormChange: lives.filter(maker => maker.forms.length > 0).length,
      withCompletedProduct: lives.filter(maker => maker.products.length > 0).length,
      products: Object.fromEntries(products),
      lives,
    }]
  }))
}

export function explainUpgradeUse(targets, sources, affected, evidence) {
  return targets.flatMap(name => {
    if (!sources?.[name]?.some(recipe => recipe.kind === 'CAbilResearch')) return []
    const known = Object.hasOwn(affected, name) ? affected[name] : null
    const completed = evidence.flatMap(({ replay, completions, creators, upgradeRosters, formEntries }) => {
      const rows = (completions.get(name) ?? []).filter(row => row.kind === 'upgrade')
      const byLoop = new Map(upgradeRosters?.get(name)?.map(row => [row.loop, row.ready]))
      return rows.map(({ loop }) => {
        const ready = byLoop.get(loop) ?? null
        const laterCompleted = known ? Object.fromEntries(known.types.map(type => [
          type, (completions.get(type) ?? []).filter(row => row.kind === 'unit' && row.loop > loop).length,
        ])) : null
        const laterEnteredForms = known && formEntries ? Object.fromEntries(known.types.map(type => [
          type, [...(formEntries.get(type)?.values() ?? [])].filter(at => at > loop).length,
        ])) : null
        const training = known?.source === 'production-time-effects'
        const laterProducedByAffectedRecipe = training ? Object.fromEntries(known.types.map(type => [
          type, [...(creators?.get(type)?.values() ?? [])].filter(birth => birth.loop > loop &&
            known.trainingRecipes?.some(recipe => recipe.unit === type && recipe.ability === birth.ability && recipe.distinguishable)).length,
        ])) : null
        return { replay, loop, time: clock(loop), ready, laterCompleted, laterEnteredForms,
          ...(training ? { laterProducedByAffectedRecipe } : {}) }
      })
    })
    const relevant = completed.some(row =>
      (known?.source === 'production-time-effects' ? [row.laterProducedByAffectedRecipe] : [row.ready, row.laterCompleted, row.laterEnteredForms]).some(counts =>
        Object.values(counts ?? {}).some(count => count > 0)))
    const status = completed.length === 0 ? 'research-not-observed' : !known ? 'affected-types-unknown' :
      relevant ? 'affected-types-observed' : 'affected-types-not-observed'
    return [{ name, affected: known, status, completed }]
  })
}

export function explainMorphTargets(targets, sources, evidence, reached) {
  const morphKinds = new Set(['CAbilMorph', 'CAbilMorphPlacement'])
  return targets.flatMap(name => {
    const recipes = sources?.[name] ?? []
    const morphs = recipes.filter(recipe => morphKinds.has(recipe.kind))
    if (morphs.length === 0) return []
    const transitions = evidence.flatMap(({ replay, shapes }) =>
      [...(shapes.get(name) ?? [])].map(([from, at]) => ({
        replay, from, ...at,
        matchingRecipes: morphs.filter(recipe => recipe.maker === from),
      })))
    return [{
      name,
      morphOnly: morphs.length === recipes.length,
      status: transitions.some(edge => edge.matchingRecipes.length > 0) ? 'catalog-transition-observed' :
        reached.has(name) ? 'product-observed-without-catalog-transition' : 'product-not-observed',
      transitions,
    }]
  })
}

export function explainTechGaps(missing, sources, evidence) {
  return missing.map(name => {
    const startedIn = evidence.flatMap(({ replay, startedAt }) =>
      startedAt.has(name) ? [{ replay, ...startedAt.get(name) }] : [])
    const recipes = (sources?.[name] ?? []).map(recipe => ({
      ...recipe,
      makerSeenIn: evidence.flatMap(({ replay, completedMakers }) =>
        completedMakers.has(recipe.maker) ? [{ replay, ...completedMakers.get(recipe.maker) }] : []),
    }))
    let status = 'maker-not-observed'
    if (startedIn.length > 0) status = 'started-only'
    else if (recipes.length === 0) status = 'no-catalog-recipe'
    else if (recipes.some(recipe => recipe.makerSeenIn.length > 0)) status = 'maker-observed'
    return { name, status, startedIn, recipes }
  })
}

export function techProgressPauses(targets, reached, elapsedLoops, observerSamples, trackerSamples) {
  const wanted = new Set(targets)
  const milestones = reached.filter(row => wanted.has(row.name) && row.loop > 0 && row.loop <= elapsedLoops)
    .sort((a, b) => a.loop - b.loop)
  const snapshots = rows => (rows ?? []).filter(sample => Number.isInteger(sample?.loop) && sample.loop >= 0)
    .sort((a, b) => a.loop - b.loop)
  const observer = snapshots(observerSamples)
  const tracker = snapshots(trackerSamples)
  const pauses = []
  let since = 0
  let lastTarget = null
  let remaining = wanted.size
  for (const milestone of [...milestones, { loop: elapsedLoops, name: null }]) {
    if (remaining === 0) break
    const detected = since + techPauseLoops
    if (milestone.loop >= detected) {
      const beforeNextGoal = sample => sample.loop >= detected &&
        (sample.loop < milestone.loop || milestone.name === null && sample.loop === milestone.loop)
      const observed = observer.find(beforeNextGoal)
      const sample = observed ?? tracker.find(beforeNextGoal)
      let snapshot = null
      if (sample) {
        const {
          loop, minerals, vespene, foodCap, foodUsed, workers, activeWorkers, idleWorkers,
          productionOrders, gas, doing, marks,
        } = sample
        snapshot = {
          source: observed ? 'observer' : 'tracker', loop, minerals, vespene, foodCap, foodUsed,
          workers, activeWorkers, idleWorkers, productionOrders, gas, doing, marks,
        }
      }
      pauses.push({ since, detected, until: milestone.loop, lastTarget, nextTarget: milestone.name, remaining, snapshot })
    }
    since = milestone.loop
    lastTarget = milestone.name
    remaining -= 1
  }
  return pauses
}

export function resolveTechExclusions(targets, sources, exclusions) {
  if (!Array.isArray(exclusions)) throw new Error('Expected a list of tech exclusions')
  const available = new Set(targets)
  const applied = new Map()
  const unapplied = []
  const seen = new Set()
  for (const entry of exclusions) {
    const { name, why, onlyFromAbility } = entry ?? {}
    if (typeof name !== 'string' || !name || typeof why !== 'string' || !why.trim() || seen.has(name) ||
        (onlyFromAbility !== undefined && (typeof onlyFromAbility !== 'string' || !onlyFromAbility.trim()))) {
      throw new Error(`Invalid or duplicate tech exclusion: ${name}`)
    }
    seen.add(name)
    if (!available.has(name)) {
      unapplied.push({ name, reason: 'target-not-listed' })
      continue
    }
    if (onlyFromAbility !== undefined) {
      const recipes = sources?.[name]
      const abilities = Array.isArray(recipes) ? [...new Set(recipes.map(recipe => recipe?.ability))] : []
      if (abilities.length !== 1 || abilities[0] !== onlyFromAbility) {
        unapplied.push({ name, reason: 'catalog-ability-mismatch', onlyFromAbility, abilities })
        continue
      }
    }
    applied.set(name, why)
  }
  return { applied, unapplied }
}

export function summarizeAddonObservations(samples, replayLoop) {
  const timeline = (samples ?? []).filter(sample => Array.isArray(sample?.attachments) &&
    Number.isInteger(sample.loop) && sample.loop >= 0 && sample.loop <= replayLoop)
    .sort((a, b) => a.loop - b.loop)
  if (timeline.length === 0) return null
  const links = new Map()
  for (const { loop, attachments } of timeline) {
    const observation = { loop, at: clock(loop) }
    for (const link of attachments) {
      const { parentTag, addonTag, parent, addon } = link
      // A landed add-on may be reused by a different parent. Track each observed pair.
      const key = JSON.stringify([parentTag, addonTag, parent, addon])
      if (!links.has(key)) links.set(key, {
        parentTag, addonTag, parent, addon, firstObserved: observation,
        firstReady: null, firstOrders: new Map(), maxProgressingOrders: 0, firstConcurrentProgress: null,
      })
      const row = links.get(key)
      if (!Number.isFinite(link.parentProgress) || link.parentProgress < 1 ||
          !Number.isFinite(link.addonProgress) || link.addonProgress < 1) continue
      row.firstReady ??= observation
      const progressing = (link.orders ?? []).filter(order => Number.isFinite(order.progress) && order.progress > 0)
      for (const { ability } of progressing) {
        if (!row.firstOrders.has(ability)) row.firstOrders.set(ability, { ability, ...observation })
      }
      row.maxProgressingOrders = Math.max(row.maxProgressingOrders, progressing.length)
      if (progressing.length > 1) row.firstConcurrentProgress ??= observation
    }
  }
  return {
    sampledThrough: timeline.at(-1).loop,
    pairs: [...links.values()].map(({ firstOrders, ...row }) => ({ ...row, firstOrders: [...firstOrders.values()] })),
  }
}

const producible = new Set(['CAbilTrain', 'CAbilWarpTrain', 'CAbilBuild', 'CAbilResearch'])

function catalogOrderMatches(order, sources, maker) {
  const matches = []
  for (const product of order.products) {
    if (!product || !['unit', 'upgrade'].includes(product.kind)) return null
    const known = sources && Object.hasOwn(sources, product.name) ? sources[product.name] : []
    // A catalog omission cannot rule out another product from a shared ability.
    if (order.products.length > 1 && known.length === 0) return null
    const matchingRecipes = known.filter(recipe => producible.has(recipe.kind) &&
      (recipe.kind === 'CAbilResearch') === (product.kind === 'upgrade') &&
      recipe.maker === maker && recipe.ability === order.ability)
    if (matchingRecipes.length > 0) matches.push({ product, matchingRecipes })
  }
  return matches
}

function makerBeforeOrder(order, loop, previous, forms) {
  let after = order.observedAfterLoop
  if (after === undefined) {
    if (!Array.isArray(previous?.productionOrders) || !Array.isArray(previous.queuedProductionOrders) ||
        [...previous.productionOrders, ...previous.queuedProductionOrders].some(prior =>
          prior.tag === order.tag && prior.abilityId === order.abilityId)) return null
    after = previous.loop
  }
  if (after >= loop) return null
  const transition = forms?.findLast(form => form.loop <= loop)
  return transition && transition.to === order.maker && transition.from && transition.loop > after ? transition : null
}

function trackedProductionOrder(order, includeQueued) {
  return Number.isSafeInteger(order?.abilityId) && order.abilityId > 0 && /^[1-9]\d*$/u.test(order.tag) &&
    Number.isFinite(order.progress) && order.progress >= 0 && order.progress <= 1 &&
    (includeQueued || order.progress > 0) && Array.isArray(order.products) && order.products.length > 0
}

export function explainProductionUse(targets, sources, evidence, reached, { includeQueued = false } = {}) {
  const recipes = new Map()
  for (const name of targets) {
    const entries = sources && Object.hasOwn(sources, name) ? sources[name] : []
    const eligible = entries.filter(recipe => producible.has(recipe.kind))
    if (eligible.length > 0) recipes.set(name, eligible)
  }
  const orders = new Map()
  let ordersAvailable = false
  for (const { replay, samples, replayLoop, completions, creators, makerForms } of evidence) {
    const seen = new Set()
    const timeline = (samples ?? []).filter(sample =>
      Number.isInteger(sample?.loop) && sample.loop >= 0 && sample.loop <= replayLoop)
      .sort((a, b) => a.loop - b.loop)
    for (const [index, { loop, productionOrders }] of timeline.entries()) {
      if (loop === 0 || !Array.isArray(productionOrders)) continue
      ordersAvailable = true
      for (const order of productionOrders) {
        if (!trackedProductionOrder(order, includeQueued) || !order.products.some(product => recipes.has(product?.name))) continue
        let matches = catalogOrderMatches(order, sources, order.maker)
        const trackerTag = trackerTagForOrder(order.tag)
        const formTag = makerForms?.has(order.tag) ? order.tag : trackerTag
        let transition = null
        if (matches?.length === 0) {
          transition = makerBeforeOrder(order, loop, timeline[index - 1], makerForms?.get(formTag))
          if (transition) matches = catalogOrderMatches(order, sources, transition.from)
        }
        if (matches?.length !== 1 || !recipes.has(matches[0].product.name)) continue
        const [{ product, matchingRecipes }] = matches
        const maker = transition?.from ?? order.maker
        const key = JSON.stringify([product.name, maker, order.tag, order.abilityId])
        if (seen.has(key)) continue
        seen.add(key)
        const later = (completions.get(product.name) ?? []).find(row => row.loop > loop && row.kind === product.kind)
        const births = creators?.get(product.name)
        const makerCompletion = product.kind === 'unit' && births
          ? [...births.values()].find(birth => birth.loop > loop && birth.ability === order.ability &&
            (birth.makerTag === order.tag || (birth.makerTag === trackerTag && (transition || birth.makerAtBirth === order.maker))))
          : null
        const linkedTag = makerCompletion?.makerTag ?? (transition ? formTag : order.tag)
        if (!orders.has(product.name)) orders.set(product.name, [])
        orders.get(product.name).push({
          replay, maker, makerTag: order.tag, ability: order.ability, abilityId: order.abilityId,
          ...(transition && { observedMaker: order.maker, makerTransition: transition }),
          ...(linkedTag !== order.tag && { trackerMakerTag: linkedTag }),
          firstOrder: { loop, time: clock(loop), progress: order.progress,
            ...(order.observedAfterLoop !== undefined && { afterObservationLoop: order.observedAfterLoop }) },
          laterCompletion: later ? { loop: later.loop, time: clock(later.loop) } : null, matchingRecipes,
          makerCompletion: makerCompletion ? { ...makerCompletion, time: clock(makerCompletion.loop) } : null,
        })
      }
    }
  }
  return {
    ordersAvailable,
    targets: [...recipes.keys()].map(name => {
      const matches = orders.get(name) ?? []
      const trackerOrigins = evidence.flatMap(({ replay, creators }) => {
        const origins = new Map()
        for (const birth of creators?.get(name)?.values() ?? []) {
          const key = JSON.stringify([birth.makerTag, birth.makerAtBirth, birth.ability])
          const previous = origins.get(key)
          if (previous) { previous.count += 1; continue }
          const catalogMakers = recipes.get(name).filter(recipe => recipe.kind !== 'CAbilResearch' && recipe.ability === birth.ability)
            .map(recipe => recipe.maker)
          origins.set(key, { replay, ...birth, time: clock(birth.loop), count: 1, catalogMakers: [...new Set(catalogMakers)] })
        }
        return [...origins.values()]
      })
      const status = matches.some(row => row.makerCompletion) ? 'observed-command-and-same-producer-birth' :
        matches.some(row => row.laterCompletion) ? 'observed-command-and-later-completion' :
        matches.length > 0 ? 'command-observed' : trackerOrigins.length > 0 ? 'tracker-creator-observed' :
        reached.has(name) ? 'completion-only' : 'not-observed'
      return { name, status, orders: matches, trackerOrigins }
    }),
  }
}

// Match existing lanes by monotonic progress, keeping zero-progress orders across the boundary.
function ordersStartedAfter(samples, afterLoop, replayLoop) {
  let previous = null
  let comparedIntervals = 0
  const starts = []
  const timeline = (samples ?? []).filter(sample => Number.isSafeInteger(sample?.loop) &&
    sample.loop >= afterLoop && sample.loop <= replayLoop).sort((a, b) => a.loop - b.loop)
  for (const { loop, productionOrders, queuedProductionOrders } of timeline) {
    if (!Array.isArray(productionOrders) || !Array.isArray(queuedProductionOrders)) {
      previous = null
      continue
    }
    const groups = new Map()
    for (const order of [...productionOrders, ...queuedProductionOrders]) {
      if (!trackedProductionOrder(order, true)) continue
      const key = JSON.stringify([order.tag, order.abilityId])
      if (!groups.has(key)) groups.set(key, [])
      groups.get(key).push(order)
    }
    const newOrders = []
    const comparable = previous && previous.loop < loop
    if (comparable) comparedIntervals += 1
    for (const [key, current] of groups) {
      current.sort((a, b) => a.progress - b.progress)
      if (!comparable) continue
      const pending = previous.groups.get(key) ?? []
      let matched = 0
      for (const order of current) {
        if (matched < pending.length && order.progress >= pending[matched].progress) matched += 1
        else newOrders.push({ ...order, observedAfterLoop: previous.loop })
      }
    }
    if (newOrders.length) starts.push({ loop, productionOrders: newOrders })
    previous = { loop, groups }
  }
  return { starts, comparedIntervals }
}

export function productionSinceLoop(targets, sources, evidence, afterLoop) {
  const filteredEvidence = evidence.map(entry => ({
    ...entry,
    samples: entry.samples?.filter(sample => sample.loop > afterLoop),
    completions: new Map([...entry.completions].map(([name, rows]) =>
      [name, rows.filter(row => row.loop > afterLoop)])),
    creators: new Map([...entry.creators].map(([name, births]) =>
      [name, new Map([...births].filter(([, birth]) => birth.loop > afterLoop))])),
  }))
  const completed = new Set()
  for (const entry of filteredEvidence) {
    for (const [name, rows] of entry.completions) {
      if (rows.length > 0) completed.add(name)
    }
  }
  const orders = explainProductionUse(targets, sources, filteredEvidence, completed)
  const observedStarts = evidence.map(entry => ordersStartedAfter(entry.samples, afterLoop, entry.replayLoop))
  const newOrders = explainProductionUse(targets, sources,
    filteredEvidence.map((entry, index) => ({ ...entry, samples: observedStarts[index].starts })),
    completed, { includeQueued: true })
  const newOrdersByType = new Map(newOrders.targets.map(target => [target.name, target]))
  return {
    afterLoop,
    afterTime: clock(afterLoop),
    ordersAvailable: orders.ordersAvailable,
    comparedOrderIntervals: observedStarts.reduce((total, entry) => total + entry.comparedIntervals, 0),
    products: orders.targets.flatMap(({ name, status, orders: observed, trackerOrigins }) => {
      const starts = newOrdersByType.get(name)
      const confirmedOrders = starts?.orders ?? []
      if (status === 'not-observed' && confirmedOrders.length === 0) return []
      const completionsByReplay = filteredEvidence.flatMap(({ replay, completions }) => {
        const rows = completions.get(name)
        if (!rows?.length) return []
        return [{ replay, count: rows.length, firstLoop: rows[0].loop, lastLoop: rows.at(-1).loop }]
      })
      return [{ name, status: status === 'not-observed' ? starts.status : status, orders: observed, ordersStartedAfter: confirmedOrders,
        trackerOrigins, completions: completionsByReplay }]
    }),
  }
}

export const SCENARIO_CLOCK_RATE = 16

// Diagnostic maps repurpose the resource counters at the end of the gameplay window.
export function gameplayEndLoop(report) {
  const { match, replay, publishingFromSecond } = report
  if (match?.toEnd !== false) return null
  if (!Number.isSafeInteger(match.seconds) || match.seconds <= 0) throw new Error('Invalid diagnostic match duration')
  const scheduled = match.seconds * SCENARIO_CLOCK_RATE
  const observed = Number.isSafeInteger(publishingFromSecond) && publishingFromSecond > 0
    ? publishingFromSecond * SCENARIO_CLOCK_RATE : scheduled
  return Math.min(scheduled, observed, replay.loop + 1)
}

export function checkedTechRuns(files, player, race) {
  const { factions } = JSON.parse(readFileSync(new URL('./factions.json', import.meta.url), 'utf8'))
  let identity
  let provenance
  const runs = []
  const orderSamples = []
  const observerSamples = []
  const seen = new Set()
  for (const file of files) {
    const report = JSON.parse(readFileSync(file, 'utf8').replace(/^\uFEFF/u, ''))
    const { faction, match, replay, engineVersion } = report
    const registered = Object.hasOwn(factions, faction) ? factions[faction] : undefined
    const raceId = registered?.race || stockRaceIds[registered?.apiRace]
    if (registered && (registered.race || report.modRace !== undefined) && report.modRace !== registered.race) {
      throw new Error('Run race disagrees with the faction registry: ' + file)
    }
    const root = Object.hasOwn(AI_PACKAGE, match?.controller) ? AI_PACKAGE[match.controller] : undefined
    const packageIdentity = root && consistentPackageIdentity(report.packageEvidence, root)
    const { gameVersion, dataVersion, dataBuild, baseBuild } = engineVersion ?? {}
    if (!registered || !raceId || report.playerId !== player || (race && faction !== race && raceId !== race) ||
        !packageIdentity || typeof gameVersion !== 'string' || !gameVersion.trim() || typeof dataVersion !== 'string' || !dataVersion.trim() ||
        !Number.isInteger(dataBuild) || dataBuild <= 0 ||
        !Number.isInteger(baseBuild) || baseBuild <= 0 || typeof replay?.file !== 'string' || !replay.file ||
        !Number.isInteger(replay.loop) || replay.loop <= 0 || !/^[a-f0-9]{64}$/u.test(replay.sha256)) {
      throw new Error('Incomplete or mismatched run evidence: ' + file)
    }
    const key = JSON.stringify([faction, match.controller, gameVersion, dataVersion, dataBuild, baseBuild, packageIdentity])
    if (identity !== undefined && key !== identity) throw new Error('Tech runs mix factions or game/package versions: ' + file)
    identity = key
    provenance = { faction, raceId: raceId ?? null, controller: match.controller, engineVersion: { gameVersion, dataVersion, dataBuild, baseBuild }, ...packageIdentity }
    const replayPath = path.resolve(path.dirname(file), replay.file)
    if (fileHash(replayPath) !== replay.sha256) throw new Error('Replay does not match the saved run: ' + replayPath)
    if (seen.has(replay.sha256)) throw new Error('Duplicate replay bytes: ' + replayPath)
    seen.add(replay.sha256)
    const gameplayEnd = gameplayEndLoop(report)
    const samples = gameplayEnd === null ? report.samples : report.samples?.filter(sample => sample?.loop < gameplayEnd)
    runs.push({ report: file, replay: replayPath, sha256: replay.sha256, loop: replay.loop, gameplayEnd,
      addonObservations: summarizeAddonObservations(samples, gameplayEnd === null ? replay.loop : gameplayEnd - 1) })
    observerSamples.push(samples)
    orderSamples.push(samples?.filter(sample => Array.isArray(sample?.productionOrders))
      .map(({ loop, productionOrders }) => ({ loop, productionOrders })))
  }
  return { runs, provenance, orderSamples, observerSamples }
}

export function verifyTechTargetGraph(catalog, race, provenance) {
  if (catalog?.graphs === undefined) return null
  const row = catalog.races?.[race]
  const graph = catalog.graphs[row?.packageGraphSha256]
  if (!row || !graph?.identity || !Array.isArray(graph.unavailableNativePackages)) {
    throw new Error('Missing pinned technology graph for ' + race)
  }
  if (provenance) {
    const { faction, raceId, engineVersion, controller: _controller, ...identity } = provenance
    if (raceId !== race || faction !== row.faction || engineVersion?.baseBuild !== catalog.expectedBaseBuild ||
        !isDeepStrictEqual(identity, graph.identity)) {
      throw new Error('Technology targets and run use different factions, SC2 builds or package graphs')
    }
  }
  return { packageGraphSha256: row.packageGraphSha256, runGraphVerified: Boolean(provenance),
    bundledDataSource: catalog.bundledDataSource, unavailableNativePackages: graph.unavailableNativePackages,
    ...(catalog.nativeCasc && { nativeCasc: catalog.nativeCasc, nativePackages: graph.nativePackages }) }
}

export function checkedReplayPlayer({ header, details, trackerEvents }, run, provenance, player) {
  const { dataBuild, baseBuild } = provenance.engineVersion
  if ((header.dataBuild ?? header.version?.build) !== dataBuild || header.version?.baseBuild !== baseBuild ||
      header.elapsedGameLoops !== run.loop) {
    throw new Error('Replay build or elapsed loops disagree with the run: ' + run.replay)
  }
  const slot = replayPlayerSlot(details, trackerEvents, player)
  if (!slot) throw new Error('Replay is missing the reported player slot: ' + run.replay)
  const actual = slot.player
  if (Object.hasOwn(stockRaceIds, provenance.faction) && canonicalReplayRace(actual.race) !== provenance.faction) {
    throw new Error('Replay stock race disagrees with the run: ' + run.replay)
  }
  // The replay lobby race can stay stock when a trigger assigns a mod race after join.
  return {
    slot: slot.slotId, lobbyRace: actual.race,
    openingTypes: openingUnitTypes(trackerEvents, player),
    initialCounts: openingUnitCounts(trackerEvents, player, 0),
  }
}

async function main() {
  const args = process.argv.slice(2)
  const option = (name, fallback) => args.find(argument => argument.startsWith(`--${name}=`))?.slice(name.length + 3) ?? fallback
  const rawReplays = [...new Set(args.filter(argument => !argument.startsWith('--')))]
  const runFiles = args.filter(argument => argument.startsWith('--run=')).map(argument => argument.slice(6))
  const supplyTypes = new Set(args.filter(argument => argument.startsWith('--supply-unit=')).map(argument => argument.slice(14)))
  if (supplyTypes.has('')) throw new Error('Supply unit IDs cannot be empty')
  const supplyLimitOption = option('supply-limit')
  const supplyLimit = supplyLimitOption === undefined ? null : Number(supplyLimitOption)
  if (supplyLimit !== null && (!/^\d+$/u.test(supplyLimitOption) || !Number.isSafeInteger(supplyLimit) || supplyLimit <= 0)) {
    throw new Error('--supply-limit must be a positive integer')
  }
  const spawnedTypes = new Set(args.filter(argument => argument.startsWith('--spawned-maker=')).map(argument => argument.slice(16)))
  if (spawnedTypes.has('')) throw new Error('Spawned maker IDs cannot be empty')
  const output = option('out', '')
  const after = option('after-loop')
  const afterLoop = after === undefined ? null : Number(after)
  if (after !== undefined && (!/^\d+$/u.test(after) || !Number.isSafeInteger(afterLoop))) {
    throw new Error('--after-loop requires a nonnegative integer SC2 loop')
  }
  const inputCount = rawReplays.length + runFiles.length
  if (inputCount === 0 || (rawReplays.length > 0 && runFiles.length > 0) || (inputCount > 1 && !output)) {
    throw new Error('usage: tech-coverage.mjs <game.SC2Replay> [...] or --run=<report.json> [...] [--player=1 --targets=<json> --race=<key> --exclusions=<json> --after-loop=<integer> --spawned-maker=<unitId> --supply-limit=<integer> --out=<json>]')
  }
  const player = Number(option('player', '1'))
  if (!Number.isInteger(player) || player < 1 || player > 15) throw new Error('invalid --player')
  const race = option('race', '')
  const targetsFile = option('targets', '')
  const targetData = targetsFile ? JSON.parse(readFileSync(targetsFile, 'utf8')) : null
  const candidates = targetData?.$catalog?.races?.[race]
  if (afterLoop !== null && (!candidates?.sources || inputCount !== 1)) {
    throw new Error('--after-loop needs one replay or run plus matching --targets and --race')
  }
  const checked = runFiles.length === 0 ? null : checkedTechRuns(runFiles, player, race)
  const targetGraph = verifyTechTargetGraph(targetData?.$catalog, race, checked?.provenance)
  const files = checked?.runs.map(run => run.replay) ?? rawReplays
  const { readReplay } = await import(modkit('modkit-extensions-blizzard/starcraft2/modules/replay/cli/replay-report.mjs'))
  const allReached = new Map()
  const allStarted = new Set()
  const evidence = []
  const supply = []
  const spawned = []
  for (const [index, replay] of files.entries()) {
    const decoded = await readReplay(replay)
    const run = checked?.runs[index]
    const gameplayEnd = run?.gameplayEnd ?? null
    const elapsedLoops = gameplayEnd === null ? decoded.header.elapsedGameLoops : Math.min(gameplayEnd - 1, decoded.header.elapsedGameLoops)
    if (afterLoop !== null && (afterLoop >= decoded.header.elapsedGameLoops || afterLoop >= elapsedLoops)) {
      throw new Error('--after-loop must precede the end of gameplay: ' + replay)
    }
    if (checked) {
      if (fileHash(replay) !== run.sha256) throw new Error('Replay changed during parsing: ' + replay)
      run.player = checkedReplayPlayer(decoded, run, checked.provenance, player)
    }
    const trackerEvents = gameplayEnd === null ? decoded.trackerEvents : decoded.trackerEvents.filter(event => event.gameloop < gameplayEnd)
    const { reached, started, startedAt, completedMakers, completions, creators, makerForms, upgradeRosters, shapes, formEntries, supply: supplyTrack, spawnedMakers, playerStats } =
      replayTechEvents(trackerEvents, player, supplyTypes, candidates?.upgradeAffected, spawnedTypes, supplyLimit)
    if (supplyTypes.size > 0) supply.push({ replay, ...supplyTrack })
    if (spawnedTypes.size > 0) spawned.push({ replay, makers: summarizeSpawnedMakers(spawnedTypes, spawnedMakers) })
    evidence.push({
      replay, startedAt, completedMakers, completions, creators, makerForms, upgradeRosters, shapes, formEntries,
      samples: checked?.observerSamples[index], replayLoop: run ? elapsedLoops : undefined, reached, playerStats, elapsedLoops,
    })
    for (const name of started) allStarted.add(name)
    for (const row of reached) {
      const old = allReached.get(row.name)
      if (old === undefined || row.loop < old.loop) allReached.set(row.name, { ...row, replay, count: row.count + (old?.count ?? 0) })
      else old.count += row.count
    }
  }
  const rows = [...allReached.values()].sort((a, b) => a.loop - b.loop)
  for (const row of rows) console.log(row.first.padStart(6), row.kind.padEnd(9), String(row.count).padStart(4), row.name)
  const startedOnly = [...allStarted].filter(name => !allReached.has(name)).sort()
  const result = { replay: files[0], replays: files, player, reached: rows, startedOnly }
  if (checked) result.provenance = { runs: checked.runs, provenance: checked.provenance }
  if (supplyTypes.size > 0) result.supply = { types: [...supplyTypes], replays: supply }
  if (spawnedTypes.size > 0) result.spawnedMakers = { types: [...spawnedTypes], replays: spawned }
  if (targetData) {
    const targets = targetData[race]
    if (!Array.isArray(targets) || targets.length === 0 || targets.some(name => typeof name !== 'string' || !name)) {
      throw new Error(`missing or invalid tech targets for ${race || '(set --race)'}`)
    }
    const exclusionsFile = option('exclusions', new URL('./tech-coverage-exclusions.json', import.meta.url))
    const exclusions = exclusionsFile === '' ? [] : (JSON.parse(readFileSync(exclusionsFile, 'utf8'))[race] ?? [])
    const catalog = targetData.$catalog
    const { applied: excluded, unapplied } = resolveTechExclusions(targets, candidates?.sources, exclusions)
    const wanted = [...new Set(targets)].filter(name => !excluded.has(name))
    if (wanted.length === 0) throw new Error(`all ${race} targets were excluded`)
    const missing = wanted.filter(name => !allReached.has(name))
    result.targets = { race, total: wanted.length, reached: wanted.length - missing.length, missing, excluded: [...excluded.keys()], exclusions: Object.fromEntries(excluded) }
    if (unapplied.length > 0) {
      result.targets.unappliedExclusions = unapplied
      console.log(`Unapplied exclusions for ${race}: ${unapplied.map(row => `${row.name} (${row.reason})`).join(', ')}`)
    }
    result.targets.gaps = explainTechGaps(missing, candidates?.sources, evidence)
    result.targets.progressPauses = evidence.map(({ replay, reached, elapsedLoops, playerStats }, index) => ({
      replay,
      pauses: techProgressPauses(wanted, reached, elapsedLoops, checked?.observerSamples[index], playerStats),
    }))
    if (candidates) {
      result.targets.catalog = { input: catalog.input, sha256: catalog.sha256, warnings: candidates.warnings, ...targetGraph }
      result.targets.morphs = explainMorphTargets(wanted, candidates.sources, evidence, allReached)
      result.targets.production = explainProductionUse(wanted, candidates.sources, evidence, allReached)
      if (afterLoop !== null) result.targets.productionSinceLoop = productionSinceLoop(wanted, candidates.sources, evidence, afterLoop)
      if (candidates.upgradeAffected) {
        result.targets.upgradeUse = explainUpgradeUse(wanted, candidates.sources, candidates.upgradeAffected, evidence)
      }
      result.targets.unconfirmedMorphs = result.targets.morphs.filter(row =>
        row.morphOnly && row.status === 'product-observed-without-catalog-transition').map(row => row.name)
      console.log(`Catalog candidates require review. Warnings: ${result.targets.catalog.warnings?.length ?? 0}`)
      if (result.targets.unconfirmedMorphs.length > 0) {
        console.log(`Morph products without a matching tracker transition: ${result.targets.unconfirmedMorphs.join(', ')}`)
      }
    }
    console.log(`\n${race}: ${wanted.length - missing.length} / ${wanted.length} reached; missing: ${missing.join(', ') || 'none'}`)
    for (const { name, status, recipes } of result.targets.gaps) {
      const makers = [...new Set(recipes.map(recipe => recipe.maker))]
      console.log(`  ${name}: ${status}${makers.length > 0 ? ' (' + makers.join(', ') + ')' : ''}`)
    }
  }
  writeFileSync(output || files[0].replace(/\.SC2Replay$/iu, '') + '.coverage.json', JSON.stringify(result, null, 1))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main()
