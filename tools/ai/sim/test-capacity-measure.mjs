import assert from 'node:assert/strict'
import test from 'node:test'
import { measureCapacity } from './capacity-measure.mjs'

const seconds = (busy, funded, high) => ({ bankSeconds: { busy, withFundedLine: funded, high }, workers: 30, target: 40 })
const point = (second, income, bank, supply, active, idle, expansion) => ({ second, income, bank, supply, active, idle, expansion })

test('capacity measurement derives spending from income and bank change, not from a faction or a second', () => {
  const row = {
    race: 'Any', air: false, status: 'passed',
    checkpoints: [
      point(300, [1000, 100], [100, 0], [60, 80], 100, 20, seconds(0, 0, 0)),
      point(600, [4000, 400], [400, 100], [120, 136], 400, 100, seconds(30, 6, 60)),
    ],
    events: [{ paidAt: 100, placedAt: 150 }, { paidAt: 200, placedAt: 210 }, { type: 'NoPayment', second: 5 }],
    producerPauses: [{ type: 'Hand', uid: 7, empty: 10, waiting: 8, longest: 4, from: 1, queueSeconds: {} }],
  }
  const [window] = measureCapacity(row, [[300, 600]]).windows
  assert.deepEqual(window.income, [600, 60])
  assert.deepEqual(window.bankGrowth, [60, 20])
  assert.deepEqual(window.spend, [540, 40])
  assert.equal(window.spendShare, 0.9)
  assert.equal(window.busySeconds, 30)
  assert.equal(window.fundedLineSeconds, 6)
  assert.equal(window.idleProducerShare, 0.21)
  assert.equal(window.supply, '120/136')
  const measured = measureCapacity(row, [[300, 600]])
  assert.deepEqual(measured.constructionWait, { count: 2, mean: 30, max: 50, over30: 1 })
  assert.equal(measured.supplyCapSecond, null)
  assert.equal(measured.supplyPerMinute300to600, 12)
  assert.deepEqual(measured.producerPauses, [{ type: 'Hand', uid: 7, empty: 10, waiting: 8, longest: 4 }])
})

test('capacity measurement skips windows without both checkpoints and reports the supply cap second', () => {
  const row = {
    checkpoints: [
      point(300, [0, 0], [0, 0], [100, 200], 1, 1, seconds(0, 0, 0)),
      point(900, [600, 0], [0, 0], [200, 200], 1, 1, seconds(0, 0, 0)),
    ],
  }
  const measured = measureCapacity(row, [[300, 600], [300, 900]])
  assert.equal(measured.windows.length, 1)
  assert.equal(measured.supplyCapSecond, 900)
})
