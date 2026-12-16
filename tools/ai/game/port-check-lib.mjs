// What the single-game and the many-games runners of the engine port check share: the meaning of
// the published numbers, playing one game through, and judging it.
// What every published index means.
import { writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import path from 'node:path'
import { imageDataToPng, LOOPS_PER_SECOND } from '../../../../crossover-tiberium/tools/sc2api/sc2api.mjs'
import { canonicalReplayRace, openingUnitCounts, openingUnitTypes, replayPlayerSlot } from './match-opening.mjs'
import { AIR_BATTLE_BUDGET_TELEMETRY_END } from './match-observation.mjs'
import { viseExecutionLoop } from './vise-execution.mjs'
export const ROLES = ['', 'worker', 'hall', 'supply', 'extractor']
export const TELEMETRY_LIMIT = 825
const ADAPTATION_FIELDS = [
  'second', 'visibleFixtureUnits', 'enemyValue', 'enemyAirValue', 'groundSplashValue', 'airSplashValue',
  'groundArmoredValueWithForecast', 'airArmoredValueWithForecast',
  'weight', 'antiAirWeight', 'readyWeight', 'readyAntiAirWeight',
]
const ADAPTATION_START = { beforeSpawn: 768, afterContact: 784 }
const LEGACY_ADAPTATION_START = { beforeSpawn: 766, afterContact: 782 }
const ADAPTATION_LAYOUT_INDEX = 800

export function readArmyAdaptation(published) {
  const result = { firstSightSecond: published[760] > 0 ? published[760] : null }
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_'
  const layout = published[ADAPTATION_LAYOUT_INDEX]
  if (layout !== undefined && layout !== 1) return null
  const starts = layout === 1 ? ADAPTATION_START : LEGACY_ADAPTATION_START
  for (const [phase, start] of Object.entries(starts)) {
    const values = Array.from({ length: 16 }, (_, offset) => published[start + offset])
    result[phase] = null
    if (values.some(value => !Number.isSafeInteger(value) || value < 0) || values[0] === 0) continue
    const name = values.slice(12).map(part => [4096, 64, 1].map(divisor => {
      const digit = Math.floor(part / divisor) % 64
      return digit > 0 ? alphabet[digit - 1] : ''
    }).join('')).join('')
    result[phase] = {
      ...Object.fromEntries(ADAPTATION_FIELDS.map((key, offset) => [key, values[offset]])),
      leadingTypePrefix: name || null,
    }
  }
  return result.beforeSpawn || result.afterContact ? result : null
}

export function observedAttachments(rawUnits, player, catalog) {
  const owned = rawUnits.filter(unit => unit.owner === player && /^[1-9]\d*$/u.test(String(unit.tag)))
  const byTag = new Map(owned.map(unit => [String(unit.tag), unit]))
  return owned.flatMap(parent => {
    const addon = byTag.get(String(parent.addOnTag))
    if (addon === undefined || addon === parent || parent.isFlying === true) return []
    return [{
      parentTag: String(parent.tag),
      parent: catalog.unitNames.get(parent.unitType) ?? String(parent.unitType),
      addonTag: String(addon.tag),
      addon: catalog.unitNames.get(addon.unitType) ?? String(addon.unitType),
      parentProgress: parent.buildProgress ?? null,
      addonProgress: addon.buildProgress ?? null,
      orders: (parent.orders ?? []).map(order => ({
        ability: catalog.abilityNames.get(order.abilityId) ?? String(order.abilityId),
        progress: order.progress ?? null,
      })),
    }]
  })
}

export const J1_ROSTER = {
  Terran: { worker: 'SCV', hall: 'CommandCenter', transport: 'Medivac' },
  Zerg: { worker: 'Drone', hall: 'Hatchery', transport: 'OverlordTransport' },
  Protoss: { worker: 'Probe', hall: 'Nexus', transport: 'WarpPrism' },
}
const positiveTag = value => /^[1-9]\d*$/u.test(String(value))
const hasPosition = pos => Number.isFinite(pos?.x) && Number.isFinite(pos?.y)
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)

export function observedJ1(rawUnits, player, catalog, roster, island, loop, carriedBefore = null) {
  const owned = rawUnits.filter(unit => unit.owner === player && positiveTag(unit.tag))
  const type = id => catalog.unitNames.get(id)
  const buildAbilityId = catalog.unitData?.get(roster.hall)?.abilityId
  // The interior leaves clearance from the indestructible ring at radius 11.
  const onIsland = unit => hasPosition(unit.pos) && distance(unit.pos, island) < 8
  const cargo = []
  const workers = []
  const halls = []
  const loaded = new Set()
  for (const ship of owned) {
    for (const passenger of ship.passengers ?? []) {
      if (!positiveTag(passenger.tag)) continue
      const worker = String(passenger.tag)
      loaded.add(worker)
      if (type(ship.unitType) === roster.transport && type(passenger.unitType) === roster.worker && hasPosition(ship.pos)) {
        cargo.push({ ship: String(ship.tag), worker, x: ship.pos.x, y: ship.pos.y })
      }
    }
  }
  for (const unit of owned) {
    if (!hasPosition(unit.pos) || unit.isFlying || unit.isBurrowed) continue
    const tag = String(unit.tag)
    const onTarget = onIsland(unit)
    if (!onTarget && !carriedBefore?.has(tag)) continue
    const { x, y } = unit.pos
    if (type(unit.unitType) === roster.worker && unit.health > 0 && !loaded.has(tag)) {
      const order = unit.orders?.[0]
      const buildOrder = buildAbilityId > 0 && order?.abilityId === buildAbilityId ? {
        abilityId: order.abilityId,
        point: hasPosition(order.targetWorldSpacePos)
          ? { x: order.targetWorldSpacePos.x, y: order.targetWorldSpacePos.y } : null,
        targetTag: positiveTag(order.targetUnitTag) ? String(order.targetUnitTag) : null,
      } : null
      workers.push({ tag, x, y, buildOrder })
    }
    if (onTarget && type(unit.unitType) === roster.hall && unit.health > 0 && unit.buildProgress > 0 && unit.buildProgress <= 1) {
      halls.push({ tag, x, y, ready: unit.buildProgress === 1 })
    }
  }
  return { loop, cargo, workers, halls }
}

const ferryObservationStep = 8

export function ferryCancelTelemetry(published) {
  const fields = Array.from({ length: 10 }, (_, offset) => published[811 + offset])
  if (fields.some(value => !Number.isSafeInteger(value) || value < 0)) return null
  const [requestedLoop, finishedLoop, state, aborts, recovered, lost, pickupX, pickupY, shipX, shipY] = fields
  return { requestedLoop, finishedLoop, state, aborts, recovered, lost,
    pickup: { x: pickupX / 16, y: pickupY / 16 }, shipAtRequest: { x: shipX / 16, y: shipY / 16 } }
}

export function summarizeFerryCancel(samples, island, published) {
  const telemetry = ferryCancelTelemetry(published)
  if (!telemetry || telemetry.requestedLoop <= 0 || telemetry.finishedLoop <= telemetry.requestedLoop ||
      telemetry.state !== 5 || telemetry.aborts !== 1 || telemetry.recovered !== 1 || telemetry.lost !== 0) {
    return { pass: false, telemetry, reason: 'Expected one completed cancellation and recovery' }
  }
  const { requestedLoop, finishedLoop, pickup, shipAtRequest } = telemetry
  const boarding = samples.filter(row => Math.abs(row.loop - requestedLoop) <= ferryObservationStep)
    .flatMap(row => row.cargo.filter(ship => distance(ship, shipAtRequest) <= 5)
      .map(ship => ({ ...ship, loop: row.loop })))
  const pairs = new Set(boarding.map(({ ship, worker }) => ship + '/' + worker))
  if (pairs.size !== 1) return { pass: false, telemetry, reason: 'Expected one witnessed carrier and passenger at cancellation' }
  const load = boarding[0]
  const landing = samples.filter(row => row.loop > load.loop && row.loop > requestedLoop &&
      Math.abs(row.loop - finishedLoop) <= 2 * ferryObservationStep)
    .flatMap(row => row.workers.filter(worker => worker.tag === load.worker && distance(worker, pickup) <= 12 &&
        distance(worker, island) > 11).map(({ tag, x, y }) => ({ tag, x, y, loop: row.loop })))[0]
  return { pass: landing !== undefined, telemetry, island, load, landing: landing ?? null,
    ...(landing === undefined && { reason: 'The same worker was not observed at the pickup shore after return' }) }
}

export function summarizeJ1(samples, island, trips) {
  const initialHalls = new Set((samples[0]?.halls ?? []).map(hall => hall.tag))
  const loaded = new Map()
  const landed = new Map()
  const halls = new Map()
  const builds = new Map()
  for (const { loop, cargo, workers, halls: observed } of samples) {
    for (const ship of cargo) {
      if (distance(ship, island) > 11) loaded.set(ship.worker, { ...ship, loop })
    }
    for (const worker of workers) {
      const load = loaded.get(worker.tag)
      if (!load || load.loop >= loop) continue
      if (!landed.has(worker.tag)) {
        const { tag, x, y } = worker
        landed.set(tag, { load, landing: { tag, x, y, loop } })
      }
      if (worker.buildOrder) {
        if (!builds.has(worker.tag)) builds.set(worker.tag, [])
        builds.get(worker.tag).push({ ...worker.buildOrder, loop })
      }
    }
    for (const hall of observed) {
      if (initialHalls.has(hall.tag)) continue
      if (!halls.has(hall.tag)) halls.set(hall.tag, { firstSeenLoop: loop, ...hall, startedLoop: null, readyLoop: null })
      const base = halls.get(hall.tag)
      if (!hall.ready && base.startedLoop === null) base.startedLoop = loop
      if (hall.ready && base.readyLoop === null) base.readyLoop = loop
    }
  }
  const deliveries = [...landed.values()]
  const bases = [...halls.values()]
  let hallAfterLanding = false
  let evidence = null
  for (const delivery of deliveries) {
    for (const hall of bases) {
      if (hall.startedLoop === null || hall.readyLoop === null || hall.readyLoop <= hall.startedLoop ||
          delivery.landing.loop > hall.firstSeenLoop) continue
      hallAfterLanding = true
      const order = builds.get(delivery.landing.tag)?.findLast(build => build.loop < hall.readyLoop &&
        (build.targetTag !== null ? build.targetTag === hall.tag : build.loop <= hall.startedLoop &&
          build.point !== null && distance(build.point, hall) <= 1))
      if (order) { evidence = { ...delivery, order, hall }; break }
    }
    if (evidence) break
  }
  return { pass: trips > 0 && evidence !== null, island, trips: trips ?? null,
    loadedWorkers: loaded.size, deliveries, bases, hallAfterLanding, buildOrders: Object.fromEntries(builds), evidence }
}

export function productionAbilityProducts(unitData, upgrades) {
  const products = new Map()
  for (const [kind, entries] of [['unit', unitData.values()], ['upgrade', upgrades]]) {
    for (const { name, abilityId, available } of entries) {
      if (available === false || !name || !Number.isSafeInteger(abilityId) || abilityId <= 0) continue
      if (!products.has(abilityId)) products.set(abilityId, new Map())
      products.get(abilityId).set(JSON.stringify([kind, name]), { name, kind })
    }
  }
  return products
}

export function observedProductionOrders(rawUnits, player, catalog, products, includeQueued = false) {
  const orders = []
  for (const unit of rawUnits) {
    const maker = catalog.unitNames.get(unit.unitType)
    const tag = String(unit.tag)
    if (unit.owner !== player || unit.buildProgress !== 1 || !maker || !/^[1-9]\d*$/u.test(tag)) continue
    for (const order of unit.orders ?? []) {
      const { abilityId, progress = 0 } = order
      const candidates = products.get(abilityId)
      const ability = catalog.abilityData.get(abilityId)?.linkName
      if (!ability || !candidates || !Number.isFinite(progress) || progress < 0 || progress > 1 ||
          (!includeQueued && progress === 0)) continue
      orders.push({ maker, tag, abilityId, ability, progress, products: [...candidates.values()] })
    }
  }
  return orders
}
function observedMacroQueue(unit, addon, capacities, products) {
  const orders = unit.orders ?? []
  const addonReady = addon?.addonProgress === 1
  const addonMissing = positiveTag(unit.addOnTag) &&
    (!addon || addon.addonProgress === null || /^[0-9]+$/u.test(addon.addon))
  const lane = addonReady ? capacities.get(addon.addon) : undefined
  const capacity = lane?.count ?? 1
  const active = lane ? orders.filter(({ abilityId, progress }) => {
    const candidates = products.get(abilityId)
    return progress > 0 && progress <= 1 && candidates &&
      [...candidates.values()].every(product => product.kind === 'unit' && lane.products.has(product.name))
  }).length : 0
  // Positive progress distinguishes an active lane from a merely queued order.
  let freeLanes = 0
  if (orders.length === 0) freeLanes = capacity
  else if (addonMissing) freeLanes = null
  else if (lane && active < capacity) freeLanes = active === orders.length ? capacity - active : null
  return { orderCount: orders.length, activeTraining: active, capacity, freeLanes,
    addon: addon?.addon ?? null, addonTag: addon?.addonTag ?? null, addonReady, addonMissing }
}

// Query only completed, owned producers with an observed opening in their queue.
async function observedMacroProduction(api, rawUnits, player, { makers, researchers, products, attachments, capacities }, report) {
  const addons = new Map(attachments.map(addon => [addon.parentTag, addon]))
  const observed = rawUnits.flatMap(unit => {
    const maker = api.catalog.unitNames.get(unit.unitType)
    if (unit.owner !== player || unit.buildProgress !== 1 || !makers.has(maker)) return []
    const tag = String(unit.tag)
    if (!positiveTag(tag)) return []
    return [{ unit, sample: { tag, maker, ...observedMacroQueue(unit, addons.get(tag), capacities, products), offers: null,
      ...(researchers.has(maker) && { researchOffers: null }) } }]
  })
  const available = observed.filter(({ sample }) => sample.freeLanes > 0)
  if (!available.length) return observed.map(({ sample }) => sample)
  let returned = []
  try {
    const answer = await api.request({ query: {
      abilities: available.map(({ sample }) => ({ unitTag: sample.tag })),
      ignoreResourceRequirements: false,
    } })
    if (!Array.isArray(answer.query?.abilities)) throw new Error('SC2 did not return producer abilities')
    returned = answer.query.abilities
  } catch (error) {
    report.macroProductionQueryError ??= String(error.message ?? error)
  }
  const responses = new Map()
  for (const entry of returned) {
    const tag = String(entry.unitTag)
    responses.set(tag, responses.has(tag) ? null : entry)
  }
  for (const { unit, sample } of available) {
    const entry = responses.get(sample.tag)
    if (entry?.unitTypeId !== unit.unitType || !Array.isArray(entry?.abilities)) {
      report.macroProductionQueryError ??= 'SC2 did not return abilities for every matching producer'
      continue
    }
    sample.offers = entry.abilities.flatMap(({ abilityId }) => {
      const candidates = [...(products.get(abilityId)?.values() ?? [])]
      const units = candidates.filter(product => product.kind === 'unit').map(product => product.name).sort()
      return units.length ? [{ abilityId, products: units, ...(units.length < candidates.length && { ambiguous: true }) }] : []
    })
    if (Object.hasOwn(sample, 'researchOffers')) {
      sample.researchOffers = entry.abilities.flatMap(({ abilityId }) => {
        const candidates = [...(products.get(abilityId)?.values() ?? [])]
        const upgrades = candidates.filter(product => product.kind === 'upgrade').map(product => product.name).sort()
        return upgrades.length ? [{ abilityId, upgrades, ambiguous: candidates.length !== 1 }] : []
      })
    }
  }
  return observed.map(({ sample }) => sample)
}

function observedMacroUnits(own, energyTypes = {}) {
  const types = Object.create(null)
  for (const unit of own) {
    if (unit.buildProgress !== 1) continue
    const type = types[unit.name] ??= { ready: 0, idle: 0 }
    type.ready += 1
    if (unit.orders.length === 0) type.idle += 1
    const energy = unit.energyMax > 0 && Number.isFinite(unit.energy) ? unit.energy : null
    if (energy !== null) type.energy = Math.max(type.energy ?? 0, energy)
    if (Object.hasOwn(energyTypes, unit.name)) {
      (type.energyOwners ??= []).push({ tag: String(unit.tag), energy })
      if (energy === null) type.energyMissing = true
    }
  }
  return types
}

function observedMacroUpgrades(rawData, names) {
  const ids = rawData?.player?.upgradeIds
  return names && Array.isArray(ids) && ids.every(id => names.get(id)) ? ids.map(id => names.get(id)) : undefined
}

export const LABELS = { 0: 'script alive (4242)', 1: 'own units at 1 s', 2: 'unit model worked out', 3: 'unit types met', 199: 'last stage reached (7 = all)',
  713: 'last supply order failure code times 1000 plus up to 999 failures',
  720: 'raid: observed defence openings', 721: 'raid: attacks on workers during an opening', 722: 'raid: opening raids aborted before contact',
  723: 'ferry: accepted transport morph orders',
  724: 'paths: rescued fighters delivered to the rally',
  725: 'paths: failed fighter rescues',
  726: 'installed ViseAI: player 1 economy active * 1000 + workers',
  727: 'installed ViseAI: player 2 economy active * 1000 + workers',
  728: 'army: remembered enemy combat aircraft value',
  729: 'army: anti-air option type * 10 + ready',
  730: 'army: options activated by the anti-air response',
  731: 'player 1: expansion orders using an offset hall position',
  732: 'player 2: expansion orders using an offset hall position',
  733: 'upgrades: surplus research orders without affected unit metadata',
  734: 'player 1 melee profile status (0 no schema, 1 no profile, 2 version, 3 applied, 4 conflict, 5 invalid schema, 6 invalid data)',
  735: 'player 2 melee profile status (0 no schema, 1 no profile, 2 version, 3 applied, 4 conflict, 5 invalid schema, 6 invalid data)',
  736: 'support raids held before the final leg for the main attack',
  737: 'support raids recalled before contact after split or stalled approach',
  738: 'detachment candidates held in the main army to maintain anti-air coverage',
  739: 'lookouts, raids and drops recalled to restore anti-air coverage',
  740: 'combat drop landings with a confirmed full squad on the ground',
  741: 'combat drops cancelled for short or unstable loading',
  742: 'combat drops recalled for passenger loss in flight',
  743: 'ferry trips cancelled for a changed site or a timeout',
  744: 'ferry workers safely unloaded after a cancelled trip',
  745: 'technology paths rejected for a prerequisite cycle',
  746: 'technology paths rejected for exceeding the planner graph limit',
  747: 'accepted military orders using an alternate producer type',
  748: 'accepted military orders using an alternate command on the preferred producer type',
  749: 'enemy workers killed by active independent raiders',
  750: 'enemy workers killed by active support raiders',
  751: 'enemy workers killed at the selected site during an opening raid',
  752: 'isolated fighter transports redirected to pickup',
  753: 'isolated fighters recovered alive near pickup',
  754: 'caster movements behind allied cover',
  755: 'disabled player 1 tactics mask',
  756: 'player 1 last builder call: handler * 10 + native ability result',
  757: 'player 2 last builder call: handler * 10 + native ability result',
  758: 'drop return unload orders at an alternate ground point',
  759: 'dummy combat units successfully spawned',
  760: 'game second of first visible dummy combat unit',
  761: 'peak simultaneous visible dummy combat units',
  762: 'peak enemy air worth after first dummy contact',
  763: 'peak enemy armored worth after first dummy contact',
  764: 'supply expected from observed production and construction',
  765: 'pending supply construction orders awaiting a structure',
  766: 'accepted morph orders for a combat drop transport',
  767: 'last configured training call (1 declined, 2 accepted, 3 blocked, 4 busy, 5 deferred)',
  [ADAPTATION_LAYOUT_INDEX]: 'adaptation checkpoint layout version',
  801: 'ViseAI startup P1 (0 no report, 1 waiting for model, 2 delayed model, 3 waiting for map, 4 running, 5 inactive before startup)',
  802: 'ViseAI startup P2 (same states as P1)',
  803: 'Generic AIMelee callbacks for P1',
  804: 'P1 uses the explicitly assigned map race',
  805: 'P2 uses the explicitly assigned map race',
  806: 'Effective melee modes (P1 * 10 + P2)',
  807: 'scenario B: completed resource grants',
  808: 'scenario B: minerals actually granted',
  809: 'scenario B: vespene actually granted',
  810: 'scenario B: last grant game second',
  50: 'resources of the map', 51: 'of them gas', 52: 'map width', 53: 'map height', 54: 'starts that exist (p1 + 10 p2 + 100 p3)', 55: 'start x', 56: 'start y',
  57: 'ground at the start, hundredths of a cliff level', 58: 'path cost start to start (5 below each hall)', 59: 'straight distance start to start',
  60: 'path cost to the map corner (1,1)', 61: 'starts connected', 62: 'start passable (a hall stands on it)', 63: 'hall fits on the start (a hall stands on it)',
  64: 'map corner passable', 65: 'path cost from a point to itself', 66: 'start connected to the map corner', 67: 'point 5 below the start passable', 68: 'path cost hall centre to hall centre',
  70: 'site steps', 71: 'sites', 72: 'valid sites', 73: 'home site of player 1',
  112: 'area stage reached', 113: 'area steps', 114: 'areas', 115: 'basins', 116: 'area grid width', 117: 'area grid height',
  120: 'route steps', 121: 'links', 122: 'chokes', 123: 'areas on the scout route between the starts', 124: 'its cost, s', 125: 'areas on the route of a front of 12', 126: 'its cost, s', 127: 'start areas (a * 1000 + b)',
  130: 'workers', 131: 'idle workers before any order', 132: 'hall ready', 133: 'hall idle', 134: 'hall queue', 135: 'hall making (type)', 136: 'hall seconds remaining', 137: 'hall position (x * 1000 + y)', 138: 'hall unit number', 139: 'first worker unit number',
  140: 'mineral node chosen', 141: 'gather order accepted', 142: 'worker idle 2 s after the gather order', 143: 'minerals before training', 144: 'maker unit number', 145: 'train order accepted',
  146: 'minerals 1 s after training', 147: 'maker queue', 148: 'maker is making the worker type', 149: 'maker seconds remaining', 150: 'maker type', 151: 'maker idle',
  156: 'worker makers making nothing', 157: 'of them without any order', 175: 'seconds at the supply cap while workers were wanted', 152: 'supply used', 153: 'supply cap', 154: 'supply max', 155: 'game seconds when the economy began',
  160: 'economy steps run', 161: 'workers the core counts', 162: 'halls (ready * 10 + unready)', 163: 'places to gather', 164: 'measured income per 100 s', 165: 'minerals gathered',
  166: 'gas gathered', 167: 'worker-seconds idle right after a step', 168: 'gas structures', 169: 'supply used', 170: 'supply cap', 171: 'builds pending', 172: 'home site + 1', 173: 'game seconds at the end', 174: 'minerals at the end' }
for (let role = 1; role <= 4; role += 1) for (const [offset, what] of ['type number', 'cost minerals', 'cost gas', 'supply used', 'supply provided', 'seconds', 'kind (1 train, 2 build)', 'maker used up', 'first maker type', 'finished units of that type'].entries())
  LABELS[role * 10 + offset] = `${ROLES[role]}: ${what}`
for (const role of [2, 3, 4]) {
  LABELS[184 + role * 2] = `${ROLES[role]}: why the last one was not ordered (0 ordered, 1 no free maker, 2 out of the maker's reach, 3 the engine refused the order, 4 no slot, 5 no place near home, 6 no free site, 7 the site is taken)`
  LABELS[185 + role * 2] = `${ROLES[role]}: times one was not ordered`
}
Object.assign(LABELS, { 200: 'army: unit type number (0: none found)', 201: 'army: the type that trains it', 202: 'army: production structure type (0: a starting type trains it)',
  203: 'army: structure its unit asks for first (0 none)', 204: 'army: units at the end', 205: 'army: most units at one time', 206: 'army: doing at the end (0 standing, 1 attacking, 2 defending)',
  207: 'army: where it stands (x * 1000 + y)', 208: 'the enemy start it knows (x * 1000 + y)', 209: 'scout: places looked at', 210: 'enemy structures remembered', 211: 'scout: its unit type at the end',
  218: 'yard: preparations started', 219: 'yard: structures placed by the order that prepared them', 220: 'yard: held structures let out', 221: 'yard: seconds it carried a preparing mark', 222: 'yard: seconds it carried a prepared mark (built or still building)', 225: 'yard: seconds a finished structure waited to be placed', 227: 'outpost carrier type (0: workers build anywhere)', 233: 'army: fighting units the race can get to (12 listed at most)', 240: 'gas: structures wanted * 100 + standing * 10 + worker bias + 5 (5: no bias)', 241: 'tech: add-ons ordered * 100 + researches ordered', 242: 'tech: types the race can get to by building (64 at most)', 243: 'bases allowed at the end', 244: 'name: what the tech slot points at', 245: 'name', 246: 'name', 247: 'name', 248: 'name: what the chain last ordered', 249: 'name', 250: 'name', 251: 'name', 252: 'name: a thing no maker was found for', 253: 'name', 254: 'name', 255: 'name', 256: 'name: first unit in use nobody can train', 257: 'name', 258: 'name', 259: 'name', 316: 'army: plan changes logged (the last 8 kept in 300-315)', 289: 'gas: add-ons got by holding a maker back', 320: 'unit in use 1: traits * 1000 + fit + 500', 321: 'unit in use 2: traits * 1000 + fit + 500', 322: 'unit in use 3: traits * 1000 + fit + 500', 323: 'unit in use 4: traits * 1000 + fit + 500', 179: 'opponent: difficulty * 10 + race (1 Terran, 2 Zerg, 3 Protoss)', 4: 'zerg queens: injects', 5: 'zerg queens: creep tumors', 6: 'zerg queens: transfusions', 7: 'zerg queens: trained', 8: 'warp-ins ordered (the order taken)', 400: 'army: looks that failed (the unit died or took too long)', 401: 'army: attacks on what was known, no look (risk taken)', 402: 'army: retreats that ended back by the rally', 403: 'army: retreats that ran out of time', 404: 'warp-ins seen to start', 405: 'warp-ins not seen to start (rejected)', 496: 'warp: last asked, command state (1 hidden, 2 disabled, 4 cooldown, 8 recharging, 16 no minerals, 32 no gas, 64 no supply, 128 cannot spend, 256 has charges, 512 max charges)', 497: 'warp: last asked, charges left on the command', 498: 'army: where the attack aims (x * 1000 + y)', 499: 'army: the group point (x * 1000 + y)',406: 'train: orders seen to start (taken: 269, dropped: 260)', 407: 'zerg creep: tumors put down by tumors', 408: 'zerg creep: ready tumors with no place to put one', 409: 'bases that came into danger (workers sent away)', 410: 'workers that left a base in danger', 411: 'worker steps away from an enemy in the way', 412: 'battle estimate: own army vs enemy known (100 even)', 413: 'battle estimate: own near the front vs enemy there', 414: 'army kind 1: dps vs ground * 10 * 10000 + life', 415: 'army kind 2: the same', 416: 'army kind 3: the same', 417: 'army kind 4: the same', 418: 'blockers on the map (rocks, debris, plates)', 419: 'blockers broken by the army', 420: 'base sites opened by breaking a blocker', 421: 'mineral walls mined out', 422: 'blocker being broken at the end + 1', 423: 'base sites under a blocker', 424: 'defences that sent only part of the army', 672: 'ferry: state (0 none, 1 loading, 2 flying, 3 out there, 4 delivered)', 674: 'wall: last order: distance * 10 + 1 move or 2 gather (3: both)', 675: 'wall: miner 1 job * 1000 + orders * 100 + idle * 10 + order is a move', 676: 'ferry: site asked for + 1', 678: 'ferry: transport type * 10 + can ferry', 679: 'ferry: transports standing', 680: 'ferry: ticks for the player', 681: 'ferry: type searches', 682: 'wall: node the economy wants mined + 1', 683: 'wall: node being mined + 1 + 1000 * minerals left in it', 679: 'wall: gather orders taken * 1000 + refused', 680: 'wall: node at x * 1000 + y', 681: 'wall: miner 1 at x * 1000 + y', 677: 'ferry: log of last 9 steps (0 reloading, 1-5 released from state 0-4, 6 flying or released while returning, 7 unloading, 8 delivered, 9 returning)', 9: 'protoss: warp gate research orders', 178: 'protoss: chrono boosts', 74: 'tower 1: spot x * 1000 + y', 75: 'tower 1: seconds an own unit held it', 76: 'tower 1: seconds of its sight', 77: 'tower 2: spot x * 1000 + y', 78: 'tower 2: seconds an own unit held it', 79: 'tower 2: seconds of its sight', 118: 'enemy workers that died', 119: 'enemy structures that died', 128: 'enemy halls that died', 129: 'attack aims moved onto enemy workers', 196: 'telemetry: numbers written by two writers (must be 0)', 197: 'telemetry: first number written twice (-1 none)', 337: 'strategy: bases decided on', 340: 'option 0: 1000 + fails * 100 + in use + 2 retired + 4 set aside + 8 ready', 341: 'option 1: 1000 + fails * 100 + in use + 2 retired + 4 set aside + 8 ready', 342: 'option 2: 1000 + fails * 100 + in use + 2 retired + 4 set aside + 8 ready', 343: 'option 3: 1000 + fails * 100 + in use + 2 retired + 4 set aside + 8 ready', 344: 'option 4: 1000 + fails * 100 + in use + 2 retired + 4 set aside + 8 ready', 345: 'option 5: 1000 + fails * 100 + in use + 2 retired + 4 set aside + 8 ready', 346: 'option 6: 1000 + fails * 100 + in use + 2 retired + 4 set aside + 8 ready', 347: 'option 7: 1000 + fails * 100 + in use + 2 retired + 4 set aside + 8 ready', 348: 'option 8: 1000 + fails * 100 + in use + 2 retired + 4 set aside + 8 ready', 349: 'option 9: 1000 + fails * 100 + in use + 2 retired + 4 set aside + 8 ready', 350: 'option 10: 1000 + fails * 100 + in use + 2 retired + 4 set aside + 8 ready', 351: 'option 11: 1000 + fails * 100 + in use + 2 retired + 4 set aside + 8 ready', 352: 'option name', 353: 'option name', 354: 'option name', 355: 'option name', 356: 'option name', 357: 'option name', 358: 'option name', 359: 'option name', 360: 'option name', 361: 'option name', 362: 'option name', 363: 'option name', 364: 'option name', 365: 'option name', 366: 'option name', 367: 'option name', 368: 'option name', 369: 'option name', 370: 'option name', 371: 'option name', 372: 'option name', 373: 'option name', 374: 'option name', 375: 'option name', 376: 'option name', 377: 'option name', 378: 'option name', 379: 'option name', 380: 'option name', 381: 'option name', 382: 'option name', 383: 'option name', 384: 'option name', 385: 'option name', 386: 'option name', 387: 'option name', 388: 'option name', 389: 'option name', 390: 'option name', 391: 'option name', 392: 'option name', 393: 'option name', 394: 'option name', 395: 'option name', 396: 'option name', 397: 'option name', 398: 'option name', 399: 'option name', 338: 'strategy: defences ordered * 10000 + defence type + 1 (0: none found)', 339: 'strategy: attacks called back by an alert', 330: 'map control: places to watch', 331: 'map control: watchers sent', 332: 'map control: watchers lost', 333: 'map control: alerts (an enemy force by a watched place)', 334: 'enemy bases known', 335: 'map control: places watched at the end', 336: 'map control: last alert at (s)', 324: 'enemy: armoured worth', 325: 'enemy: light worth', 326: 'enemy: flying worth', 327: 'enemy: fighting units known', 328: 'enemy: worth with a bonus vs armoured', 329: 'enemy: worth with a bonus vs light', 286: 'reinforcements: batches sent', 287: 'reinforcements: units that joined the army', 288: 'reinforcements: waiting at the rally at the end', 317: 'army: looks taken before an attack', 318: 'army: group point moved on', 319: 'army: seconds the group waited for stragglers', 290: 'army: worth at the end (minerals + 2 * gas)', 291: 'enemy: known worth of its fighting units', 292: 'enemy: fighting units known', 293: 'army: attacks begun', 294: 'army: retreats', 295: 'army: support units by the bases', 296: 'army: why it stands or what it last did (1 few, 2 weaker than the enemy, 3 waiting after a retreat, 4 went, 5 came back down to a few, 6 came back outmatched, 7 looking before going, 8 called back by an alert)', 297: 'enemy: first fighting unit seen at (s)', 298: 'army: first attack at (s)', 299: 'army: first retreat at (s)', 260: 'train: orders dropped afterwards', 262: 'train: maker busy', 263: 'train: option left alone', 264: 'train: no minerals', 265: 'train: no gas', 266: 'train: no supply', 267: 'train: conditions', 268: 'train: order refused', 269: 'train: trained', 270: 'name: unit in use 1', 271: 'name: unit in use 1', 272: 'name: unit in use 1', 273: 'name: unit in use 1', 274: 'name: unit in use 2', 275: 'name: unit in use 2', 276: 'name: unit in use 2', 277: 'name: unit in use 2', 278: 'name: unit in use 3', 279: 'name: unit in use 3', 280: 'name: unit in use 3', 281: 'name: unit in use 3', 282: 'name: unit in use 4', 283: 'name: unit in use 4', 284: 'name: unit in use 4', 285: 'name: unit in use 4', 234: 'army: kinds in use', 235: 'army kind 1: type * 1000 + hits (1 ground, 2 air, 3 both) * 100 + units at the end', 236: 'army kind 2: the same', 237: 'army kind 3: the same', 238: 'army kind 4: the same', 239: 'most enemy units seen at once: fliers * 1000 + others', 232: 'halls the economy counts at the end: ready * 10 + unready', 228: 'workers a node keeps busy: minerals * 10 + gas', 229: 'watchtowers on the map', 230: 'site wanted for the next base + 1', 231: 'unit sent to become the outpost + 1', 226: 'supply: seconds the model counts for one', 223: 'yard: type it holds at the end', 224: 'yard: behaviours on it at the end',
  216: 'workers left as builders at the end', 217: 'workers gathering at the end',
  212: 'production structure: why the last one was not ordered (codes as for the hall)', 213: 'production structure: times one was not ordered', 214: 'asked-for structure: why not ordered', 215: 'asked-for structure: times not ordered' })
LABELS[176] = 'the maker a starting unit is put down to become: type number (0 none)'
LABELS[177] = 'the type that is put down'
LABELS[194] = 'put-down maker: why it was not put down (0 done or not needed, 3 the engine refused the order, 5 no place near home)'
LABELS[195] = 'put-down maker: times it was not put down'
for (const [phase, start] of Object.entries(ADAPTATION_START)) {
  ADAPTATION_FIELDS.forEach((field, offset) => { LABELS[start + offset] = `army plan ${phase}: ${field}` })
  for (let offset = 12; offset < 16; offset += 1) LABELS[start + offset] = `army plan ${phase}: leading type prefix`
}
for (let site = 0; site < 8; site += 1) LABELS[180 + site] = `site ${site}: ground, hundredths of a cliff level`
for (let site = 0; site < 16; site += 1) { LABELS[80 + site * 2] = `site ${site}: x * 1000 + y`; LABELS[81 + site * 2] = `site ${site}: valid * 10000 + minerals * 100 + geysers * 10 + start` }


/**
 * Play one started game to the end of the check: sample what the game shows of player 1 every ten
 * game seconds, optionally pause once (pauseSecond; hold() resolves to 'resume' or 'stop'), then
 * read the published numbers and judge them into report.checks.
 */
/**
 * Frames of one moment through the API's render interface (no screen capture): the minimap, the base
 * (camera on the first hall, or the first structure), the army (camera on the middle of the fighting
 * units that are not workers) and, when the army stands far from the base, also a frame between.
 */
async function saveFrames(api, own, prefix, { minute, loop }) {
  const out = { minute, loop, files: [] }
  const observation = await api.observe()
  const minimap = observation.observation.renderData?.minimap
  if (minimap?.data) { writeFileSync(`${prefix}-minimap.png`, imageDataToPng({ size: minimap.size, bitsPerPixel: minimap.bitsPerPixel, data: Buffer.from(minimap.data), channelOrder: 'rgb' })); out.files.push(`${prefix}-minimap.png`) }
  const hall = own.find(unit => /CommandCenter|OrbitalCommand|PlanetaryFortress|Hatchery|Lair|Hive|Nexus|Headquarters|ConstructionYard/u.test(unit.name)) ?? own[0]
  // Not a structure (attribute 8 of the API's unit type data), takes supply, is not a worker.
  const data = name => api.catalog.unitData.get(name) ?? {}
  const structure = unit => (data(unit.name).attributes ?? []).some(value => value === 8 || value === 'Structure')
  const army = own.filter(unit => !structure(unit) && (data(unit.name).foodRequired ?? 0) > 0 && !/SCV|Probe|Drone|MULE|Harvester|Salvager|Plodder/u.test(unit.name))
  // The camera goes to the thickest group: the unit with the most others within 10, and their middle.
  const near = unit => army.filter(other => Math.hypot(other.pos.x - unit.pos.x, other.pos.y - unit.pos.y) <= 10)
  const densest = army.reduce((best, unit) => best === undefined || near(unit).length > near(best).length ? unit : best, undefined)
  const group = densest ? near(densest) : []
  const middle = group.length > 0 ? { x: group.reduce((sum, unit) => sum + unit.pos.x, 0) / group.length, y: group.reduce((sum, unit) => sum + unit.pos.y, 0) / group.length } : undefined
  out.group = group.length
  out.army = army.length
  out.armyAt = middle ? { x: Math.round(middle.x), y: Math.round(middle.y) } : null
  if (hall && await api.frame(`${prefix}-base.png`, { x: hall.pos.x, y: hall.pos.y }).catch(() => false)) out.files.push(`${prefix}-base.png`)
  if (middle && await api.frame(`${prefix}-army.png`, middle).catch(() => false)) out.files.push(`${prefix}-army.png`)
  return out
}
// The replay of the game so far, written over the last one (the API saves one only while the game runs).
async function saveReplay(api, report, file, loop, final = false) {
  const response = await api.request({ saveReplay: {} }).catch(() => undefined)
  const data = response?.saveReplay?.data
  if (!data || data.length === 0) return
  const bytes = Buffer.from(data)
  writeFileSync(file, bytes)
  report.replay = { file, loop, final, sha256: createHash('sha256').update(bytes).digest('hex') }
}

export function matchOutcome(results, playerId, ended) {
  if (!ended) return 'timeout'
  const result = results?.find(entry => entry.playerId === playerId)?.result
  if (result === 1 || result === 'Victory') return 'victory'
  if (result === 2 || result === 'Defeat') return 'defeat'
  if (result === 3 || result === 'Tie') return 'tie'
  return 'unverified'
}
export function verifyMatchMapRules(script, { race, lobbyRace, opponentRace, difficulty }) {
  const expected = {
    ck_Race: JSON.stringify(race),
    ck_P1Race: JSON.stringify(lobbyRace),
    ck_OppRace: JSON.stringify(opponentRace),
    ck_OppDifficulty: String(difficulty),
    ck_OppSet: 'true',
    ck_OppMode: '1',
    ck_ToEnd: 'true',
    ck_Observer: 'true',
    ck_InstalledVise: 'true',
    ck_Dummy: 'false',
    ck_ScnKind: '0',
    ck_Probe: '0',
    ck_DisabledTactics: '0',
    ck_GrantMinerals: '0',
    ck_GrantGas: '0',
    ck_GrantPeriod: '0',
  }
  const values = new Map()
  const declaration = /^(?:const )?(?:int|string|bool) (ck_[A-Za-z0-9]+)\s*=\s*([^;\r\n]+);\r?$/gmu
  for (const [, key, value] of script.matchAll(declaration)) {
    if (!Object.hasOwn(expected, key)) continue
    if (values.has(key)) throw new Error('Duplicate harness setting: ' + key)
    values.set(key, value.trim())
  }
  for (const [key, value] of Object.entries(expected)) {
    const got = values.get(key)
    if (got !== value) throw new Error(`Harness setting ${key} is ${got ?? 'missing'}, expected ${value}`)
  }
}

export function verifySmokeRoster(report, players) {
  const byPlayer = {}
  for (const [id, expected] of Object.entries(players)) {
    const opening = (report.opening?.units ?? []).filter(unit => unit.owner === Number(id))
    const startCounts = new Map()
    for (const unit of opening) startCounts.set(unit.name, (startCounts.get(unit.name) ?? 0) + 1)
    const missingStart = expected.start.filter(type => !startCounts.has(type))
    const startingWorkers = expected.workers.reduce((sum, type) => sum + (startCounts.get(type) ?? 0), 0)
    let peakWorkers = startingWorkers
    const production = new Set()
    const army = new Set()
    for (const sample of report.samples) {
      const counts = sample['readyNames' + id] ?? {}
      peakWorkers = Math.max(peakWorkers, expected.workers.reduce((sum, type) => sum + (counts[type] ?? 0), 0))
      for (const type of expected.production) if (counts[type] > (startCounts.get(type) ?? 0)) production.add(type)
      for (const type of expected.army) if (counts[type] > (startCounts.get(type) ?? 0)) army.add(type)
    }
    byPlayer[id] = {
      missingStart, startingWorkers, peakWorkers, production: [...production], army: [...army],
      pass: missingStart.length === 0 && peakWorkers > startingWorkers && production.size > 0 && army.size > 0,
    }
  }
  return { pass: Object.values(byPlayer).every(player => player.pass), byPlayer }
}

export function summarizeMatchMatrix(rows, difficulty, problems = [], pendingGates = [], requireLongWinByOpponent = false, amphionSha256) {
  const distinct = values => new Set(values).size
  const medium = difficulty === 'Medium'
  if (distinct(rows.map(row => row.versions)) > 1) problems.push('Accepted reports mix different SC2 or package versions')
  const layouts = amphionSha256 === undefined ? 2 : 1
  if (layouts === 1 && (!/^[a-f0-9]{64}$/u.test(amphionSha256) ||
      rows.some(row => row.baseMapSha256 !== amphionSha256 || !row.layoutSha256))) {
    problems.push('Reports must use the pinned Amphion map')
  }
  if (!medium && (rows.length !== 6 || distinct(rows.map(row => row.layoutSha256)) !== layouts)) {
    problems.push(layouts === 1 ? 'Expected six valid reports on one Amphion layout' : 'Expected six valid reports on two different base maps')
  }
  let wins = 0
  let longWinRaces = 0
  const byOpponent = {}
  for (const race of ['Terran', 'Zerg', 'Protoss']) {
    const games = rows.filter(row => row.opponentRace === race)
    const victories = games.filter(row => row.outcome === 'victory').length
    const longWins = games.filter(row => row.outcome === 'victory' && row.longWin).length
    if (!medium) {
      if (games.length !== 2 || distinct(games.map(row => row.seed)) !== 2 ||
          distinct(games.map(row => row.layoutSha256)) !== layouts) {
        problems.push(layouts === 1 ? 'Expected two different seeds on Amphion against ' + race :
          'Expected two games on different maps and with different seeds against ' + race)
      }
      if (victories === 0) problems.push('No win against ' + race)
    }
    wins += victories
    longWinRaces += Number(longWins > 0)
    byOpponent[race] = { games: games.length, victories, longWins }
  }
  if (medium) {
    if (wins === 0) problems.push('No verified victory against Medium')
  } else {
    if (wins < 4) problems.push('Fewer than four wins')
    if (requireLongWinByOpponent) {
      for (const [race, row] of Object.entries(byOpponent)) {
        if (row.longWins === 0) problems.push('No long win against ' + race)
      }
    } else if (longWinRaces < 2) {
      problems.push('Fewer than two long wins against distinct races')
    }
  }
  const matchCriteriaPass = problems.length === 0
  for (const gate of pendingGates) problems.push('Pending acceptance prerequisite: ' + gate)
  return { matrixPass: matchCriteriaPass && pendingGates.length === 0, matchCriteriaPass, pendingGates,
    wins, longWinRaces, byOpponent, problems }
}

function armyResources(stats, minerals, gas) {
  const a = stats?.[minerals]
  const b = stats?.[gas]
  return Number.isFinite(a) && a >= 0 && Number.isFinite(b) && b >= 0 ? a + b : null
}

function replayPlayerStats(trackerEvents, playerId, elapsedLoops) {
  return trackerEvents.filter(event => event.event === 'PlayerStats' && event.playerId === playerId &&
    Number.isInteger(event.gameloop) && event.gameloop >= 0 && event.gameloop <= elapsedLoops && event.stats)
    .sort((a, b) => a.gameloop - b.gameloop)
}

const currentArmy = stats => armyResources(stats, 'mineralsUsedCurrentArmy', 'vespeneUsedCurrentArmy')
const lostArmy = stats => armyResources(stats, 'mineralsLostArmy', 'vespeneLostArmy')
const killedArmy = stats => armyResources(stats, 'mineralsKilledArmy', 'vespeneKilledArmy')
const income = stats => armyResources(stats, 'mineralsCollectionRate', 'vespeneCollectionRate')
const armyInProgress = stats => armyResources(stats, 'mineralsUsedInProgressArmy', 'vespeneUsedInProgressArmy')

function investedArmy(stats) {
  const deployed = currentArmy(stats)
  const lost = lostArmy(stats)
  return deployed !== null && lost !== null ? deployed + lost : null
}

function counterGrowth(start, end) {
  return start !== null && end !== null && end >= start ? end - start : null
}

// Only compare observed values from different loops inside the late-game window.
function observedCounterGrowth(samples, read) {
  let baseline
  let peak = null
  let firstGrowthLoop = null
  let peakLoop = null
  for (const { gameloop, stats } of samples) {
    const value = read(stats)
    if (value === null) continue
    baseline ??= { loop: gameloop, value }
    if (gameloop <= baseline.loop) continue
    const growth = counterGrowth(baseline.value, value)
    if (growth === null) continue
    if (growth > 0) firstGrowthLoop ??= gameloop
    if (peak === null || growth > peak) {
      peak = growth
      peakLoop = gameloop
    }
  }
  return { growth: peak, baselineValue: baseline?.value ?? null, baselineLoop: baseline?.loop ?? null,
    firstGrowthLoop, peakLoop }
}

function summarizeActivity(samples, read) {
  let measured = 0
  let active = 0
  let firstActiveLoop = null
  let lastActiveLoop = null
  let peak = null
  for (const { gameloop, stats } of samples) {
    const value = read(stats)
    if (value === null) continue
    measured += 1
    peak = Math.max(peak ?? value, value)
    if (value <= 0) continue
    active += 1
    firstActiveLoop ??= gameloop
    lastActiveLoop = gameloop
  }
  return { measured, active, firstActiveLoop, lastActiveLoop, peak }
}

function compositionCounts() {
  return { bornByType: new Map(), lostToOpponentByType: new Map(), lastHitsByType: new Map(),
    lastHitsWithoutUnitType: 0 }
}

function compositionPlayers(counts) {
  return counts.map(({ bornByType, lostToOpponentByType, lastHitsByType, lastHitsWithoutUnitType }, index) => ({
    playerId: index + 1, bornByType: Object.fromEntries(bornByType),
    lostToOpponentByType: Object.fromEntries(lostToOpponentByType),
    lastHitsByType: Object.fromEntries(lastHitsByType), lastHitsWithoutUnitType,
  }))
}

function countType(counts, type) {
  counts.set(type, (counts.get(type) ?? 0) + 1)
}

function trackerUnitKey(index, recycle) {
  return Number.isSafeInteger(index) && Number.isSafeInteger(recycle) && index >= 0 && recycle >= 0
    ? index + ':' + recycle : null
}

function lateComposition(trackerEvents, fromLoop, throughLoop) {
  const windowSize = Math.round(5 * 60 * LOOPS_PER_SECOND)
  const totals = [compositionCounts(), compositionCounts()]
  const windows = new Map()
  const windowAt = loop => {
    const index = Math.floor((loop - fromLoop) / windowSize)
    if (!windows.has(index)) windows.set(index, [compositionCounts(), compositionCounts()])
    return windows.get(index)
  }
  const units = new Map()
  for (const event of trackerEvents) {
    const { gameloop: loop, unitTypeName: type, controlPlayerId: owner } = event
    if (!Number.isSafeInteger(loop) || loop < 0 || loop > throughLoop) continue
    const tag = trackerUnitKey(event.unitTagIndex, event.unitTagRecycle)
    if (tag === null) continue
    const unit = units.get(tag)
    switch (event.event) {
      case 'UnitBorn':
        if (unit?.born || unit?.dead) break
        if (loop >= fromLoop && totals[owner - 1] && type) {
          countType(totals[owner - 1].bornByType, type)
          countType(windowAt(loop)[owner - 1].bornByType, type)
        }
        units.set(tag, { owner, type, born: true })
        break
      case 'UnitInit':
        if (!unit) units.set(tag, { owner, type, born: false })
        break
      case 'UnitOwnerChange':
        if (unit && !unit.dead) unit.owner = owner
        break
      case 'UnitTypeChange':
        if (unit && !unit.dead && type) unit.type = type
        break
      case 'UnitDied': {
        if (!unit || unit.dead) break
        unit.dead = true
        if (loop < fromLoop || !totals[unit.owner - 1] || !unit.type) break
        // The source may already be dead: simultaneous trades and projectiles in flight still count.
        const killer = units.get(trackerUnitKey(event.killerUnitTagIndex, event.killerUnitTagRecycle))
        const killerId = event.killerPlayerId ?? killer?.owner
        if (!totals[killerId - 1] || killerId === unit.owner) break
        const window = windowAt(loop)
        countType(totals[unit.owner - 1].lostToOpponentByType, unit.type)
        countType(window[unit.owner - 1].lostToOpponentByType, unit.type)
        const killerType = killer?.owner === killerId && killer.type
        if (killerType) {
          countType(totals[killerId - 1].lastHitsByType, killerType)
          countType(window[killerId - 1].lastHitsByType, killerType)
        } else {
          totals[killerId - 1].lastHitsWithoutUnitType += 1
          window[killerId - 1].lastHitsWithoutUnitType += 1
        }
        break
      }
    }
  }
  const intervals = [...windows].map(([index, counts]) => {
    const start = fromLoop + index * windowSize
    return { fromLoop: start, throughLoop: Math.min(start + windowSize - 1, throughLoop),
      players: compositionPlayers(counts) }
  })
  return { throughLoop, players: compositionPlayers(totals), windows: intervals }
}

export function replayLateGame(trackerEvents, elapsedLoops) {
  const fromLoop = Math.ceil(20 * 60 * LOOPS_PER_SECOND)
  if (!Number.isSafeInteger(elapsedLoops) || elapsedLoops < fromLoop) return null
  const measure = ({ gameloop, stats }) => ({
    loop: gameloop,
    workers: stats.workersActiveCount ?? null,
    army: currentArmy(stats),
    income: income(stats),
    armyInProgress: armyInProgress(stats),
  })
  const players = [1, 2].map(playerId => {
    const samples = replayPlayerStats(trackerEvents, playerId, elapsedLoops)
    const first = samples.find(event => event.gameloop < fromLoop && currentArmy(event.stats) !== null)
    const startingArmy = first ? currentArmy(first.stats) : null
    const baseline = samples.findLast(event => event.gameloop <= fromLoop)
    const late = samples.filter(event => event.gameloop >= fromLoop)
    const end = late.at(-1)
    const armies = late.map(event => currentArmy(event.stats))
      .filter(army => army !== null)
    const peakArmy = armies.reduce((peak, value) => Math.max(peak ?? value, value), null)
    const priorLoss = lostArmy(baseline?.stats)
    const endLoss = lostArmy(end?.stats)
    const investment = observedCounterGrowth(late, investedArmy)
    const kills = observedCounterGrowth(late, killedArmy)
    return {
      playerId,
      startingArmy,
      baseline: baseline ? measure(baseline) : null,
      last: end ? measure(end) : null,
      samples: late.length,
      peakArmy,
      developedArmy: startingArmy !== null && peakArmy !== null && peakArmy > startingArmy,
      armyLoss: counterGrowth(priorLoss, endLoss),
      activityFromLoop: late[0]?.gameloop ?? null,
      lateKills: kills.growth, lateInvestment: investment.growth,
      activity: { investment, kills, income: summarizeActivity(late, income),
        armyInProgress: summarizeActivity(late, armyInProgress) },
    }
  })
  const opponent = players[1]
  const opponentActive = opponent.lateKills > 0 || opponent.lateInvestment > 0
  return { fromLoop, players, opponentActive, confirmed: opponentActive && players.every(player => player.developedArmy),
    composition: lateComposition(trackerEvents, fromLoop, elapsedLoops) }
}

export function verifiedMatchReplay({ header, details, trackerEvents }, expected) {
  const slots = [1, 2].map(player => replayPlayerSlot(details, trackerEvents, player))
  if (details.players?.length !== 2 || slots.some(slot => !slot) || slots[0].player === slots[1].player) {
    return { error: 'Replay player slots are missing, ambiguous or disagree with the tracker' }
  }
  const players = slots.map(slot => slot.player)
  if (players.some(player => player.control !== 3) ||
      canonicalReplayRace(players[1].race) !== expected.opponentRace ||
      (expected.ownRace && canonicalReplayRace(players[0].race) !== expected.ownRace)) {
    return { error: 'Replay players or their races disagree with the match' }
  }
  if ((header.dataBuild ?? header.version?.build) !== expected.dataBuild || header.version?.baseBuild !== expected.baseBuild ||
      header.elapsedGameLoops !== expected.loop) {
    return { error: 'Replay build or elapsed loops disagree with the match' }
  }
  const resultCodes = { victory: [1, 2], defeat: [2, 1], tie: [3, 3], timeout: [0, 0] }
  const codes = resultCodes[expected.outcome]
  if (!codes || players.some((player, index) => player.result !== codes[index])) {
    return { error: 'Replay result disagrees with the match' }
  }
  const executionLoop = expected.requireViseExecution ? viseExecutionLoop(trackerEvents, header.elapsedGameLoops) : null
  if (expected.requireViseExecution && executionLoop === null) {
    return { error: 'Replay lacks a unique ViseAI execution marker for player 1' }
  }
  const army = observedCounterGrowth(replayPlayerStats(trackerEvents, 2, header.elapsedGameLoops), currentArmy)
  if (army.firstGrowthLoop === null) {
    return { error: 'Replay does not show the opponent developing a larger army' }
  }
  const startingArmy = army.baselineValue
  const ownStartingUnits = openingUnitTypes(trackerEvents, 1)
  const ownStartingMarkers = (expected.ownStartingMarkers ?? []).filter(type => ownStartingUnits.includes(type))
  if (expected.ownStartingMarkers?.length && ownStartingMarkers.length === 0) {
    return { error: 'Replay lacks an expected starting unit for the faction', ownStartingUnits, expected: expected.ownStartingMarkers }
  }
  const ownInitialCounts = openingUnitCounts(trackerEvents, 1, 0)
  for (const [type, count] of Object.entries(expected.ownVariantCounts ?? {})) {
    const actual = ownInitialCounts[type] ?? 0
    if (actual !== count) return { error: `Replay starts with ${actual} ${type}; the faction variant requires ${count}` }
  }
  return {
    ownRace: players[0].race, ownStartingUnits, ownStartingMarkers, ownInitialCounts,
    ...(executionLoop === null ? {} : { viseExecutionLoop: executionLoop }),
    playerSlots: slots.map(({ slotId, source }, index) => ({ playerId: index + 1, slotId, source })),
    opponentRace: players[1].race, opponentStartingArmy: startingArmy, opponentPeakArmy: startingArmy + army.growth,
    opponentDevelopment: { baselineLoop: army.baselineLoop, firstGrowthLoop: army.firstGrowthLoop, peakLoop: army.peakLoop },
    lateGame: replayLateGame(trackerEvents, header.elapsedGameLoops),
  }
}

function macroStartSnapshot(loop, common, units) {
  if (!common || units.length === 0 || units.some(unit => !hasPosition(unit.pos))) return null
  return { loop, minerals: common.minerals ?? null, vespene: common.vespene ?? null,
    foodUsed: common.foodUsed ?? null, foodCap: common.foodCap ?? null,
    units: units.map(unit => [unit.name, unit.pos.x, unit.pos.y]).sort() }
}

export async function playGame(api, report, { save = () => {}, pauseSecond = 0, hold, framePath, economySeconds = 420, frameMinutes = [], frameDir, toEnd = false, replayPath, watch = 0, updateMacro, macroAlerts } = {}) {
  // While the economy runs: what the game shows of player 1, every ten game seconds.
  const maxLoops = 16 * (economySeconds + (toEnd ? 0 : 240))
  const framesDue = [...frameMinutes].sort((a, b) => a - b)
  report.frames = []
  const scenario = report.match?.rules?.scenario
  const j1Roster = ['J1', 'J1Cancel'].includes(scenario) &&
    path.basename(report.match.baseMap ?? '').toLowerCase() === 'newkirk.sc2map' && J1_ROSTER[report.faction]
  const cancelledFerry = scenario === 'J1Cancel'
  const carriedBefore = cancelledFerry ? new Set() : null
  const regularObservationStep = Number(process.env.PROBE_STEP) || 160
  // A transport can cross the ring, or a Drone can start morphing, between normal samples.
  const fastStep = j1Roster ? Math.min(regularObservationStep, ferryObservationStep) : regularObservationStep
  const watchedStep = j1Roster ? ferryObservationStep : 32
  const watchedStepsPerObservation = j1Roster ? 1 : 5
  let island
  let nextRegularSample = 0
  const j1Samples = []
  let productionProducts
  let macroUpgradeNames
  const productionRules = [macroAlerts?.workerProduction, macroAlerts?.armyProduction]
    .filter(rule => Array.isArray(rule?.products) && Array.isArray(rule.types))
  const researchRules = (macroAlerts?.upgrades?.opportunities ?? []).filter(rule => rule.requireOffer === true)
  const macroResearchers = new Set(researchRules.flatMap(rule => rule.producers))
  const macroMakers = new Set([...productionRules.flatMap(rule => rule.types), ...macroResearchers])
  const macroCapacities = new Map()
  for (const rule of productionRules) {
    for (const [addon, count] of Object.entries(rule.parallelAttachments ?? {})) {
      const prior = macroCapacities.get(addon)
      if (!Number.isSafeInteger(count) || count < 2 || (prior && prior.count !== count)) {
        throw new Error('Invalid or conflicting queue capacity for ' + addon)
      }
      macroCapacities.set(addon, { count, products: new Set([...(prior?.products ?? []), ...rule.products]) })
    }
  }
  if (replayPath !== undefined || updateMacro || macroMakers.size) {
    let upgrades = []
    try {
      const { data } = await api.request({ data: { upgradeId: true } })
      if (!data) throw new Error('SC2 did not return upgrade data')
      upgrades = data.upgrades ?? []
      if (updateMacro) macroUpgradeNames = new Map(upgrades.map(entry => [entry.upgradeId, entry.name]))
    } catch (error) {
      report.productionUpgradeDataError = String(error.message ?? error)
    }
    productionProducts = productionAbilityProducts(api.catalog.unitData, upgrades)
    if (macroMakers.size) {
      const entries = [...productionProducts.values()].flatMap(entries => [...entries.values()])
      const known = new Set(entries.filter(entry => entry.kind === 'unit').map(entry => entry.name))
      report.macroProductionCatalog = [...new Set(productionRules.flatMap(rule => rule.products))]
        .filter(name => known.has(name)).sort()
      if (researchRules.length) {
        const knownUpgrades = new Set(entries.filter(entry => entry.kind === 'upgrade').map(entry => entry.name))
        report.macroResearchCatalog = [...new Set(researchRules.map(rule => rule.upgrade))]
          .filter(name => knownUpgrades.has(name)).sort()
      }
    }
  }
  let loop = 0, publishing = false, lastResults = null
  if (updateMacro) {
    const initial = await api.observe()
    const state = initial?.observation
    if (state?.gameLoop === 0 && Array.isArray(state.rawData?.units)) {
      const mine = api.observedPlayerId ?? api.playerId
      const units = (await api.units(initial)).filter(unit => unit.owner === mine)
      report.macroStart = macroStartSnapshot(0, state.playerCommon, units)
      await updateMacro(report, { loop: 0, macroUpgrades: observedMacroUpgrades(state.rawData, macroUpgradeNames) }, units)
    }
  }
  let unchanged = 0, nextReplayLoop = 1
  const progress = report.progress = { phase: 'step', lastObservedLoop: null, requestedLoops: 0 }
  while (loop < maxLoops && !publishing) {
    // Ten game seconds at a time: the game is stepped, not played, so it runs as fast as it computes.
    // A game played to its end: the API may answer the step after the end with an error.
    let stepped
    progress.phase = 'step'
    progress.requestedLoops = 0
    try {
      if (watch > 0) {
        // Watched: hold each step to its share of real time (22.4 loops a second at N times).
        for (let k = 0; k < watchedStepsPerObservation && stepped?.status !== 'ended'; k += 1) {
          const begun = Date.now()
          const count = Math.min(watchedStep, maxLoops - loop - k * watchedStep)
          if (count <= 0) break
          progress.requestedLoops += count
          stepped = await api.step(count)
          const due = count / 22.4 / watch * 1000 - (Date.now() - begun)
          if (due > 0) await new Promise(resolve => setTimeout(resolve, due))
        }
      }
      else {
        progress.requestedLoops = Math.min(fastStep, maxLoops - loop)
        stepped = await api.step(progress.requestedLoops)
      }
    } catch (error) {
      if (toEnd && /already ended/u.test(String(error))) { report.ended = true; break }
      throw error
    }
    // A game played to its end: over when the game says so; its replay kept every game minute.
    if (toEnd && stepped?.status === 'ended') { report.ended = true; break }
    progress.phase = 'observe'
    const observation = await api.observe()
    const observed = observation?.observation?.gameLoop
    if (!Number.isInteger(observed) || observed < loop) throw new Error(`Invalid SC2 observation loop after ${loop}: ${observed}`)
    unchanged = observed === progress.lastObservedLoop ? unchanged + 1 : 0
    progress.lastObservedLoop = observed
    loop = observed
    if (toEnd && report.match?.controller === 'installed ViseAI' && report.match.initializedPlayers === undefined && loop > 0) {
      try {
        report.match.initializedPlayers = (await api.request({ gameInfo: {} })).gameInfo?.playerInfo ?? []
        report.match.initializedAtLoop = loop
      } catch (error) {
        report.match.initializedPlayers = []
        report.match.initializedPlayersError = String(error.message ?? error)
      }
    }
    if (toEnd && observation.playerResult?.length > 0) {
      lastResults = observation.playerResult
      report.ended = true
      break
    }
    if (unchanged >= 3) throw new Error(`SC2 observation did not advance from loop ${loop} after three steps`)
    if (unchanged > 0) continue
    if (replayPath !== undefined && loop >= nextReplayLoop) {
      progress.phase = 'checkpoint'
      await saveReplay(api, report, replayPath, loop)
      nextReplayLoop = loop + 60 * LOOPS_PER_SECOND
    }
    progress.phase = 'sample'
    const common = observation.observation.playerCommon ?? {}
    publishing = (common.vespene ?? 0) >= 100000
    if (!publishing) {
      const mine = api.observedPlayerId ?? api.playerId
      const rawUnits = observation.observation.rawData?.units ?? []
      if (j1Roster) {
        if (!island) {
          const hall = rawUnits.find(unit => unit.owner === mine && unit.buildProgress === 1 && !unit.isFlying &&
            api.catalog.unitNames.get(unit.unitType) === j1Roster.hall && Number.isFinite(unit.pos?.x))
          // Match the starter-side mirror of the Newkirk J1 fixture in Scenarios.galaxy.
          if (hall) island = { x: hall.pos.x > 104 ? 178 : 30, y: 53 }
        }
        if (island) {
          const sample = observedJ1(rawUnits, mine, api.catalog, j1Roster, island, loop, carriedBefore)
          j1Samples.push(sample)
          if (carriedBefore) for (const { worker } of sample.cargo) carriedBefore.add(worker)
        }
        if (loop < nextRegularSample) continue
        nextRegularSample = loop + regularObservationStep
      }
      const all = await api.units(observation)
      const own = all.filter(unit => unit.owner === mine)
      // What of the enemy is in sight: its unit types.
      const enemy = {}
      for (const unit of all) if (unit.alliance === 'Enemy' || unit.alliance === 4 || (api.observedPlayerId != null && unit.owner !== mine && unit.owner >= 1 && unit.owner <= 15)) enemy[unit.name] = (enemy[unit.name] ?? 0) + 1
      // What every unit type is doing: its first order's ability, or idle. Gathering aside, this
      // is how a refused or forgotten order shows in the report.
      const names = {}, doing = {}
      for (const unit of own) { const what = `${unit.name}: ${unit.orders[0]?.ability ?? 'idle'}`; doing[what] = (doing[what] ?? 0) + 1 }
      // Construction marks a unit carries (the "@" behaviours of a C&C yard): what it is preparing or holding.
      const marks = {}
      for (const unit of own) for (const buff of unit.buffs) if (buff.includes('@')) (marks[unit.name] ??= []).push(buff)
      for (const unit of own) { const key = unit.buildProgress !== undefined && unit.buildProgress < 1 ? `${unit.name} (unfinished)` : unit.name; names[key] = (names[key] ?? 0) + 1 }
      // What the orders aim at (a mineral field, a gas structure: the target's type), and each own gas structure's
      // harvesters as the game counts them (assigned / ideal, gas left): where gas stalls shows here.
      const byTag = new Map(all.map(unit => [String(unit.tag), unit]))
      const aimedAt = {}
      for (const unit of own) { const target = unit.orders[0]?.target; if (target === undefined || target === null) continue; const of = byTag.get(String(target)); if (of !== undefined) { const what = `${unit.name} -> ${of.name}`; aimedAt[what] = (aimedAt[what] ?? 0) + 1 } }
      const gas = (observation.observation.rawData?.units ?? []).filter(raw => raw.owner === mine && (raw.vespeneContents ?? 0) > 0).map(raw => `${api.catalog.unitNames.get(raw.unitType) ?? raw.unitType} ${raw.assignedHarvesters ?? 0}/${raw.idealHarvesters ?? 0} left ${raw.vespeneContents} at ${Math.round(raw.pos?.x ?? 0)},${Math.round(raw.pos?.y ?? 0)}`)
      // For the topology tests (Scenarios.galaxy): nearly empty mineral fields left (a wall), and where the own large
      // units (structures, radius 1.8 or more) stand.
      const walls = rawUnits.filter(raw => (raw.mineralContents ?? 0) > 0 && raw.mineralContents <= 20).length
      const big = own.filter(unit => (unit.radius ?? 0) >= 1.8).map(unit => `${unit.name}@${Math.round(unit.pos?.x ?? 0)},${Math.round(unit.pos?.y ?? 0)}`)
      // Probe (topology tests): the four own gatherers nearest the ring of the H and J scenarios (30, 53): where each stands,
      // its first order and what that order aims at.
      const probe = own.filter(unit => /SCV|Probe|Drone|Harvester|Converter/.test(unit.name) && (unit.orders[0]?.ability === 'move' || (rawUnits.find(raw => String(raw.tag) === String(unit.orders[0]?.target))?.mineralContents ?? 99999) <= 20)).slice(0, 6).map(unit => { const order = unit.orders[0]; const of = order?.target === undefined || order?.target === null ? undefined : byTag.get(String(order.target)); return { at: [Math.round(unit.pos?.x ?? 0), Math.round(unit.pos?.y ?? 0)], order: order?.ability ?? 'idle', aim: of === undefined ? null : of.name + '@' + Math.round(of.pos?.x ?? 0) + ',' + Math.round(of.pos?.y ?? 0), point: order?.point ? [Math.round(order.point.x ?? 0), Math.round(order.point.y ?? 0)] : null } })
      // The army as it stands (late games that never end): own small units that gather nothing - how many, their middle,
      // how many aim at an enemy unit, how many are idle, the order points they go to (to 10); and the middle of the
      // enemy's large units in sight (its bases).
      const gatherer = unit => /arvest|ather/.test(unit.orders[0]?.ability ?? '') || /SCV|Probe|Drone|Harvester|Converter|Salvager|opeo|hpea|ewsp|uaco|ugho/.test(unit.name)
      const movers = own.filter(unit => (unit.radius ?? 0) < 1.8 && !gatherer(unit))
      const mid = list => list.length === 0 ? null : [Math.round(list.reduce((a, u) => a + (u.pos?.x ?? 0), 0) / list.length), Math.round(list.reduce((a, u) => a + (u.pos?.y ?? 0), 0) / list.length)]
      const goes = {}
      for (const unit of movers) { const point = unit.orders[0]?.point; if (point) { const key = `${Math.round((point.x ?? 0) / 10) * 10},${Math.round((point.y ?? 0) / 10) * 10}`; goes[key] = (goes[key] ?? 0) + 1 } }
      const foe = unit => unit.alliance === 'Enemy' || unit.alliance === 4 || (api.observedPlayerId != null && unit.owner !== mine && unit.owner >= 1 && unit.owner <= 15)
      const foeBig = all.filter(unit => foe(unit) && (unit.radius ?? 0) >= 1.8)
      const front = { units: movers.length, at: mid(movers), aiming: movers.filter(unit => { const t = unit.orders[0]?.target; return t != null && byTag.get(String(t)) !== undefined && foe(byTag.get(String(t))) }).length, idle: movers.filter(unit => unit.orders.length === 0).length, goes, foeBases: mid(foeBig), foeBig: foeBig.length }
      const hasObservedUnits = Array.isArray(observation.observation.rawData?.units)
      const macroUpgrades = observedMacroUpgrades(observation.observation.rawData, macroUpgradeNames)
      const attachments = observedAttachments(rawUnits, mine, api.catalog)
      const observedOrders = productionProducts && hasObservedUnits
        ? observedProductionOrders(rawUnits, mine, api.catalog, productionProducts, true) : undefined
      const macroProduction = macroMakers.size && hasObservedUnits
        ? await observedMacroProduction(api, rawUnits, mine, { makers: macroMakers, researchers: macroResearchers,
          products: productionProducts, attachments, capacities: macroCapacities }, report)
        : undefined
      report.samples.push({ loop, second: Math.round(loop / 16), minerals: common.minerals ?? 0, vespene: common.vespene ?? 0, foodUsed: common.foodUsed ?? 0, foodCap: common.foodCap ?? 0,
        foodArmy: common.foodArmy ?? null, macroUnits: hasObservedUnits ? observedMacroUnits(own, macroAlerts?.macroEnergy?.types) : null,
        workers: common.foodWorkers ?? null, idleWorkers: common.idleWorkerCount ?? 0, units: names, doing, aimedAt, gas, walls, big, marks, enemy, probe, front,
        attachments,
        ...(updateMacro && { macroCommon: { minerals: common.minerals ?? null, vespene: common.vespene ?? null,
          foodUsed: common.foodUsed ?? null, foodCap: common.foodCap ?? null } }),
        ...(macroUpgrades !== undefined && { macroUpgrades }),
        ...(macroProduction !== undefined && { macroProduction }),
        ...(observedOrders && {
          productionOrders: observedOrders.filter(order => order.progress > 0),
          queuedProductionOrders: observedOrders.filter(order => order.progress === 0),
        }) })
      if (updateMacro) {
        if (hasObservedUnits) report.macroStart ??= macroStartSnapshot(loop, common, own)
        report.macroLive = await updateMacro(report, report.samples.at(-1), hasObservedUnits ? own : null)
      }
      save()
      // Frames at minutes of the game clock (loop / 22.4): the base, the army and the minimap.
      while (framesDue.length > 0 && frameDir !== undefined && loop >= framesDue[0] * 60 * 22.4) {
        const minute = framesDue.shift()
        report.frames.push(await saveFrames(api, own, path.join(frameDir, `frames-${String(minute).padStart(2, '0')}min`), { minute, loop }))
        save()
      }
      // The pause the watcher asked for: a frame of the base, then nothing moves until told.
      if (pauseSecond > 0 && report.pausedAtSecond === undefined && Math.round(loop / 16) >= pauseSecond) {
        report.pausedAtSecond = Math.round(loop / 16)
        if (framePath !== undefined) report.frame = (await api.frame(framePath).catch(() => false)) ? framePath : null
        save()
        if (hold !== undefined && (await hold(report)) === 'stop') { report.status = 'stopped at the pause'; return }
      }
    }
  }
  if (toEnd) {
    progress.phase = 'final observation'
    // The result as the game gives it, the replay once more (it may refuse after the end).
    const last = await api.request({ observation: {} }).catch(() => undefined)
    const finalResults = last?.observation?.playerResult
    report.result = finalResults?.length > 0 ? finalResults : lastResults
    if (report.result?.length > 0) report.ended = true
    const finalLoop = last?.observation?.observation?.gameLoop
    if (finalLoop !== undefined) {
      if (!Number.isInteger(finalLoop) || finalLoop < loop) throw new Error(`Invalid final SC2 observation loop after ${loop}: ${finalLoop}`)
      loop = finalLoop
      progress.lastObservedLoop = loop
    }
    report.elapsedLoops = loop
    report.gameClockSeconds = loop / LOOPS_PER_SECOND
    report.outcome = matchOutcome(report.result, report.playerId ?? 1, report.ended)
    if (replayPath !== undefined) {
      progress.phase = 'final replay'
      await saveReplay(api, report, replayPath, loop, !!report.ended)
    }
    report.status = report.ended ? 'game over' : 'still going at the longest it may run'
    report.checks = []
    progress.phase = 'finished'
    save()
    return
  }
  if (replayPath !== undefined) {
    progress.phase = 'diagnostic replay'
    await saveReplay(api, report, replayPath, loop)
  }
  progress.phase = 'telemetry'
  report.publishingFromSecond = publishing ? Math.round(loop / 16) : null
  // The published numbers: every pair is shown for two loops; read every second loop (each pair
  // once a round) until each index has been read at least three times, and take for each the value
  // read most often (a late delivery of a stopped worker can add to one reading). Reading every
  // loop five times took over ten minutes of observations once there were 230 numbers.
  // Read each number twice (three times took the better part of an hour for a long run; PORT_READS=3 for the old care).
  const reads = Number(process.env.PORT_READS ?? 2)
  let telemetryLimit = TELEMETRY_LIMIT
  if (['C9AreaDamage', 'C9FriendlyArea'].includes(report.match?.rules?.scenario)) telemetryLimit = 847
  if (report.match?.rules?.scenario === 'C9LongFlight') telemetryLimit = 848
  if (report.match?.rules?.scenario === 'C9AreaOverlap') telemetryLimit = 850
  if (report.match?.rules?.scenario === 'C10AreaAim') telemetryLimit = 822
  if (['F6HallRecovery', 'F7YardRecovery', 'F9ExhaustedHome'].includes(report.match?.rules?.scenario)) telemetryLimit = 821
  if (report.match?.rules?.scenario === 'F8DepletedExpansion') telemetryLimit = 820
  if (report.match?.buildArguments?.includes('--macro-order-trace')) telemetryLimit = 1186
  if (report.match?.rules?.airContactBudget) telemetryLimit = AIR_BATTLE_BUDGET_TELEMETRY_END
  const passes = new Map(), readings = new Map()
  for (let step = 0; publishing && step < 4000; step += 1) {
    const common = (await api.observe()).observation.playerCommon
    const index = (common.vespene ?? 0) - 100000, value = (common.minerals ?? 0) - 500000
    if (index >= 0 && index < telemetryLimit) {
      if (report.published[index] !== undefined && report.published[index] !== value) report.unstable = [...(report.unstable ?? []), { index, was: report.published[index], now: value }]
      report.published[index] = value
      passes.set(index, (passes.get(index) ?? 0) + 1)
      const seen = readings.get(index) ?? new Map()
      seen.set(value, (seen.get(value) ?? 0) + 1)
      readings.set(index, seen)
      if (passes.size > 1 && [...passes.values()].every(count => count >= reads)) break
    }
    await api.step(2)
  }
  for (const [index, seen] of readings) report.published[index] = [...seen].sort((a, b) => b[1] - a[1])[0][0]
  report.values = Object.entries(report.published).map(([index, value]) => ({ index: Number(index), value, meaning: LABELS[index] ?? '' })).filter(entry => entry.meaning !== '' || entry.value !== 0)
  const adaptation = readArmyAdaptation(report.published)
  if (adaptation !== null) report.adaptation = adaptation
  report.status = report.published[0] === 4242 ? (report.published[199] === 7 ? 'completed' : 'script stopped early') : 'script did not run'
  // What must hold for any race, judged from the numbers and from what the game itself showed.
  const v = index => report.published[index]
  const last = report.samples.at(-1) ?? { units: {} }
  const check = (name, pass, details) => report.checks.push({ name, pass: Boolean(pass), details })
  report.checks = []
  // A stopped worker may still deliver once: a number counts as read when one value clearly wins.
  const doubtful = [...readings].filter(([, seen]) => { const counts = [...seen.values()].sort((a, b) => b - a); return counts.length > 1 && counts[0] < counts[1] * 2 }).map(([index]) => index)
  check('every published number was read clearly', doubtful.length === 0, { doubtful, changedReadings: (report.unstable ?? []).length })
  check('the script ran to the end', v(0) === 4242 && v(199) === 7, { stage: v(199) })
  if (j1Roster && cancelledFerry) {
    report.ferryReturn = island ? summarizeFerryCancel(j1Samples, island, report.published) :
      { pass: false, reason: 'Starting hall was not observed' }
    check('the cancelled ferry returned its original worker safely', report.ferryReturn.pass, report.ferryReturn)
  } else if (j1Roster) {
    report.islandFerry = island ? summarizeJ1(j1Samples, island, v(557)) : { pass: false, reason: 'Starting hall was not observed' }
    check('a worker crossed by transport and built a new island hall', report.islandFerry.pass, report.islandFerry)
  }
  if (report.match?.controller === 'installed ViseAI' || report.match?.controller === 'installed ViseAITest') {
    check('the installed driver started player 1 economy', v(726) >= 1000, { state: v(726) })
    if (report.status === 'completed' && !report.checks.every(entry => entry.pass)) report.status = 'failed'
    report.endOfEconomy = last
    return
  }
  check('the unit model was worked out', v(2) === 1 && [10, 20, 30, 40].every(index => v(index) > 0), { types: [v(10), v(20), v(30), v(40)] })
  check('the worker type is the type of the starting workers', v(19) === v(130) && v(130) > 0, { ofType: v(19), workers: v(130) })
  check('the hall type is the type of the starting hall and is placed by a builder', v(29) === 1 && v(26) === 2, { ofType: v(29), kind: v(26) })
  check('the gas structure is placed by a builder', v(46) === 2 && v(41) > 0, { kind: v(46), cost: v(41) })
  check('supply provides supply', v(34) > 0 && v(35) > 0, { provides: v(34), seconds: v(35), kind: v(36) })
  check('the map has resources and two connected starts', v(50) > 0 && v(51) > 0 && v(54) % 100 === 11 && v(61) === 1 && v(58) > 0, { resources: v(50), gas: v(51), pathCost: v(58), straight: v(59) })
  check('"no path" comes out negative', v(60) < 0 && v(66) === 0 && v(64) === 0, { toCorner: v(60), connected: v(66) })
  check('a hall does not fit where a hall stands', v(63) === 0 && v(62) === 0, {})
  check('base sites were found and the start is one of them', v(71) >= 2 && v(72) >= 2 && v(73) >= 0, { sites: v(71), valid: v(72), home: v(73) })
  check('the area partition finished', v(112) === 9 && v(114) > 2, { stage: v(112), areas: v(114), steps: v(113) })
  check('passages were found and a route joins the starts', v(121) > 0 && v(123) > 1 && v(124) > 0, { links: v(121), chokes: v(122), areas: v(123), seconds: v(124) })
  check('a gather order is accepted and the worker goes', v(141) === 1 && v(142) === 0, {})
  check('a train order is accepted, queued and seen as the worker type', v(145) === 1 && v(147) >= 1 && v(148) === 1 && v(149) > 0, { queue: v(147), remaining: v(149) })
  // A worker that has just put a structure down stands for a second or so until its order is seen as done: a few
  // such seconds in a game are not idleness (18 of some 7000 worker-seconds with the army's structures being built).
  check('workers hardly ever stood idle after a step of the economy', v(167) <= 40, { idleSeconds: v(167) })
  check('the player was hardly ever at its supply cap while it wanted workers', v(175) <= 30, { seconds: v(175) })
  check('the economy built a second hall, supply and the gas structure asked for', Math.floor(v(162) / 10) + v(162) % 10 >= 2 && v(168) >= 1 && v(170) > v(153), { halls: v(162), gas: v(168), supplyCap: v(170) })
  check('a fighting unit was found for the race and some were trained', v(200) > 0 && v(205) > 0, { unitType: v(200), trainedBy: v(201), productionStructure: v(202), askedForStructure: v(203), most: v(205), atEnd: v(204) })
  check('a scout looked at places around', v(209) >= 1, { places: v(209), enemyStructuresRemembered: v(210), scoutType: v(211) })
  check('minerals and gas were gathered and workers were added', v(165) > 1000 && v(166) > 0 && v(161) > v(130), { minerals: v(165), gas: v(166), workers: v(161), income: v(164) })
  if (report.status === 'completed' && !report.checks.every(entry => entry.pass)) report.status = 'failed'
  report.endOfEconomy = last
}
