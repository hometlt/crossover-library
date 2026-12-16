import assert from 'node:assert/strict'
import test from 'node:test'
import { J1_ROSTER, observedJ1, summarizeFerryCancel } from './port-check-lib.mjs'
import { scoreFerryReturn } from './verify-island-ferry.mjs'

const island = { x: 30, y: 53 }
const worker = { tag: String(10 * 2 ** 18 + 1), unitType: 1, owner: 1, health: 45, pos: { x: 35, y: 26 } }
const carrier = { tag: String(20 * 2 ** 18 + 1), unitType: 2, owner: 1, isFlying: true,
  pos: { x: 34, y: 33 }, passengers: [{ tag: worker.tag, unitType: 1 }] }
const catalog = { unitNames: new Map([[1, 'SCV'], [2, 'Medivac']]) }
const published = { 806: 32, 811: 200, 812: 300, 813: 5, 814: 1, 815: 1, 816: 0,
  817: 34 * 16, 818: 25 * 16, 819: 34 * 16, 820: 33 * 16 }
const events = [
  { event: 'UnitBorn', controlPlayerId: 1, unitTypeName: 'SCV', unitTagIndex: 10, unitTagRecycle: 1, gameloop: 1 },
  { event: 'UnitBorn', controlPlayerId: 1, unitTypeName: 'Medivac', unitTagIndex: 20, unitTagRecycle: 1, gameloop: 150 },
]

function observe(units, loop, carried = null) {
  return observedJ1(units, 1, catalog, J1_ROSTER.Terran, island, loop, carried)
}

test('a passenger is witnessed in the hold during cancellation and later at the pickup shore', () => {
  const carried = new Set([worker.tag])
  const departure = observe([carrier, worker], 200, carried)
  assert.deepEqual(departure.workers, [])
  assert.equal(departure.cargo[0].worker, worker.tag)
  assert.deepEqual(observe([worker], 296).workers, [])
  const arrival = observe([worker], 296, carried)
  const ferryReturn = summarizeFerryCancel([departure, arrival], island, published)
  assert.equal(ferryReturn.pass, true)
  assert.equal(ferryReturn.landing.tag, worker.tag)
  const report = { faction: 'Terran', ferryReturn, published }
  assert.deepEqual(scoreFerryReturn(report, events, 400).replayLoops, { carrierReady: 150, workerReady: 1 })
  const capture = { ...events[0], event: 'UnitOwnerChange', controlPlayerId: 2, gameloop: 240 }
  assert.throws(() => scoreFerryReturn(report, [...events, capture], 400), /before return/u)
  assert.throws(() => scoreFerryReturn(report, events, 300), /game window/u)
})

test('cancellation requires unique tagged cargo, a return near the pickup and unchanged losses', () => {
  const departure = observe([carrier], 200)
  const arrival = observe([worker], 300, new Set([worker.tag]))
  const summary = (rows, counters = published) => summarizeFerryCancel(rows, island, counters)
  assert.equal(summary([departure, arrival], { ...published, 816: 1 }).pass, false)
  assert.equal(summary([departure, { ...arrival, loop: 320 }]).pass, false)
  assert.equal(summary([departure, { ...arrival, workers: [{ ...arrival.workers[0], tag: '42' }] }]).pass, false)
  const ambiguous = { ...departure, cargo: [...departure.cargo, { ...departure.cargo[0], ship: '42' }] }
  assert.equal(summary([ambiguous, arrival]).pass, false)
  const islandArrival = observe([{ ...worker, pos: island }], 300, new Set([worker.tag]))
  assert.equal(summary([departure, islandArrival]).pass, false)
})
