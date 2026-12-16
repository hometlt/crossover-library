import { createHash } from 'node:crypto'
import { LOOPS_PER_SECOND } from '../../../../crossover-tiberium/tools/sc2api/sc2api.mjs'

const positiveTag = tag => /^[1-9]\d*$/u.test(String(tag))
const location = point => point ? [point.x, point.y, point.z ?? null] : null
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')

function snapshot(observation, player) {
  const { gameLoop: loop, playerCommon, rawData } = observation?.observation ?? {}
  if (!Number.isSafeInteger(loop) || loop < 0 || !Array.isArray(rawData?.units) ||
      !Array.isArray(rawData.player?.upgradeIds)) return null
  const common = ['minerals', 'vespene', 'foodUsed', 'foodCap', 'foodWorkers'].map(key => playerCommon?.[key])
  if (!common.every(Number.isFinite) || !rawData.units.some(unit => unit.owner === player)) return null
  const units = rawData.units.filter(unit => unit.owner === 1 || unit.owner === 2 ||
    Number.isFinite(unit.mineralContents) || Number.isFinite(unit.vespeneContents))
  if (units.some(unit => !positiveTag(unit.tag) || !Number.isFinite(unit.pos?.x) || !Number.isFinite(unit.pos?.y))) return null
  const own = units.filter(unit => unit.owner === player)
  const roster = units.map(unit => [
    String(unit.tag), unit.unitType, unit.owner, location(unit.pos), unit.buildProgress ?? null,
    unit.health ?? null, unit.shield ?? null, unit.energy ?? null, unit.addOnTag ?? null,
    unit.mineralContents ?? null, unit.vespeneContents ?? null, unit.cargoSpaceTaken ?? null,
    (unit.passengers ?? []).map(passenger => String(passenger.tag)).sort(),
    [...(unit.buffIds ?? [])].sort((a, b) => a - b),
    (unit.orders ?? []).map(order => [order.abilityId, order.progress ?? null,
      order.targetUnitTag ?? null, location(order.targetWorldSpacePos)]),
  ]).sort((a, b) => a[0].localeCompare(b[0]))
  return { loop, resources: common, roster: hash(roster),
    upgrades: [...rawData.player.upgradeIds].sort((a, b) => a - b), ownUnits: own.length,
    paidProgress: own.some(unit => unit.buildProgress > 0 && unit.buildProgress < 1 ||
      unit.orders?.some(order => order.progress > 0)) }
}

function difference(first, second) {
  return Object.keys(first).filter(key => JSON.stringify(first[key]) !== JSON.stringify(second[key]))
}

// A diagnostic bookmark, using one game instance and one map. It never publishes match or replay results.
export async function checkMacroReset(api, profile, { allowanceLoops, stepLoops = 160 } = {}) {
  const throughSeconds = profile.repeatThroughSecond ?? 180
  const span = Math.round(throughSeconds * LOOPS_PER_SECOND)
  if (!(Number.isSafeInteger(span) && span > 0 && Number.isSafeInteger(stepLoops) && stepLoops > 0 &&
      span + 16 < allowanceLoops)) {
    throw new Error('Macro reset window must fit before the diagnostic map publishes its results')
  }
  const player = api.observedPlayerId ?? api.playerId
  const observed = async () => snapshot(await api.observe(), player)
  let start = await observed()
  if (!start) {
    await api.step(16)
    start = await observed()
  }
  if (!start || start.loop > 16) return { status: 'not-observed', phase: 'start' }
  const result = { start, throughSeconds, sampled: 0, orderProgressObserved: false }
  const bookmark = async request => {
    try {
      const reply = await api.request({ [request]: {} })
      return reply?.[request] ? null : 'SC2 did not acknowledge the bookmark request'
    } catch (error) {
      return String(error.message ?? error)
    }
  }
  const saveError = await bookmark('quickSave')
  if (saveError) return { ...result, status: 'not-observed', phase: 'quickSave', reason: saveError }
  const first = []
  const readAfter = async (distance, target) => {
    const response = await api.step(distance)
    if (response?.status === 'ended') return null
    const sample = await observed()
    return sample?.loop === target ? sample : null
  }
  for (let distance = stepLoops; ; distance += stepLoops) {
    const target = start.loop + Math.min(distance, span)
    const sample = await readAfter(target - (first.at(-1)?.loop ?? start.loop), target)
    if (!sample) return { ...result, status: 'not-observed', phase: 'first-window', loop: target }
    first.push(sample)
    if (target - start.loop === span) break
  }
  result.end = first.at(-1)
  result.orderProgressObserved = first.some(row => row.paidProgress)
  const loadError = await bookmark('quickLoad')
  if (loadError) return { ...result, status: 'not-observed', phase: 'quickLoad', reason: loadError }
  const restored = await observed()
  if (!restored) return { ...result, status: 'not-observed', phase: 'restored-start' }
  result.restored = restored
  const changed = difference(start, restored)
  if (changed.length) return { ...result, status: 'different', phase: 'restored-start', changed }
  let previous = start.loop
  for (const expected of first) {
    const sample = await readAfter(expected.loop - previous, expected.loop)
    if (!sample) return { ...result, status: 'not-observed', phase: 'repeat-window', loop: expected.loop }
    const changed = difference(expected, sample)
    if (changed.length) return { ...result, status: 'different', phase: 'repeat-window', changed, expected, observed: sample }
    result.sampled += 1
    previous = sample.loop
  }
  return { ...result, status: result.orderProgressObserved ? 'match' : 'not-observed', phase: 'complete' }
}
