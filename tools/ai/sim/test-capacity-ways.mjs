import assert from 'node:assert/strict'
import test from 'node:test'
import { compareOrders, judgements, spells, worth } from './capacity-ways.mjs'

const says = (at, best, ...offers) => ({ ways: { at, best, offers: offers.map(([way, type, worth]) => ({ way, type, unit: 'Tank', yield: worth, cost: 75 })) } })
const row = { dispatch: [{ ways: { at: -10, best: 0, offers: [] } }, says(100, 0, [1, 'Barracks', 40]), says(110, 3, [3, 'Lab', 200], [1, 'Barracks', 50]), says(110, 3, [3, 'Lab', 200], [1, 'Barracks', 50])],
  research840: { dispatch: [says(120, 3, [3, 'Lab', 300]), says(130, 1, [1, 'Barracks', 150])], events: [{ type: 'Barracks', second: 133 }] },
  events: [{ type: 'Barracks', second: 104 }, { type: 'Lab', second: 119 }, { type: 'Depot', second: 119 }] }

test('a report shows each judgement once and joins the ones that stay', () => {
  assert.deepEqual(judgements(row).map(({ at }) => at), [100, 110, 120, 130])
  assert.deepEqual(spells(judgements(row)).map(({ from, to, way, type }) => [from, to, way, type]), [[100, 100, 0, undefined], [110, 120, 3, 'Lab'], [130, 130, 1, 'Barracks']])
})
test('what pays is told apart from what is taken, and lanes are held against a structure', () => {
  assert.deepEqual(worth(row), { ways: { structure: { priced: 3, pays: 1, taken: 1 }, 'add-on': { priced: 2, pays: 2, taken: 2 } }, lanes: [0, 0] })
  assert.deepEqual(worth({ dispatch: [says(10, 0, [1, 'Barracks', 700], [2, 'Reactor', 900]), says(20, 0, [1, 'Barracks', 700], [2, 'Reactor', 0]), says(30, 0, [1, 'Barracks', 0], [2, 'Reactor', 0])] }).lanes, [1, 2])
})
test('an order is held against the last judgement before it', () => {
  assert.deepEqual(compareOrders(row, new Set(['Barracks', 'Lab'])).map(({ type, same, own }) => [type, same, own]), [['Barracks', false, 40], ['Lab', true, 200], ['Barracks', true, 150]])
})
