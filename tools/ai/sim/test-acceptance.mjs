import assert from 'node:assert/strict'
import test from 'node:test'
import { armySupply, labIdle, studyInTime, supplyRestored } from './acceptance.mjs'

const types = [{ id: 'Lab' }, { id: 'Light', food: -0.5, combat: { hits: 1 } }, { id: 'Tank', food: -3, combat: { hits: 1 } }, { id: 'Flak', food: -2, combat: { hits: 3 } }]
test('losses are made good by supply, not by heads', () => {
  assert.equal(armySupply({ Light: 3, Tank: 1 }, types), 4.5)
  assert.ok(supplyRestored({ Light: 6 }, { Tank: 1 }, types, false), 'a heavier army with fewer fighters')
  assert.ok(!supplyRestored({ Tank: 2 }, { Light: 10 }, types, false), 'more fighters of less supply')
})
test('against the air the anti-air holds its supply too', () => {
  assert.ok(!supplyRestored({ Flak: 3 }, { Tank: 4 }, types, true))
  assert.ok(supplyRestored({ Flak: 3 }, { Flak: 3, Light: 1 }, types, true))
})
const row = (lab, fighter, begin) => ({ start: [], types, study: { maker: 'Lab', affected: ['Tank'] }, begin, studyLab: 5,
  events: [{ type: 'Lab', second: lab }, { type: 'Tank', second: fighter }] })
test('a lab is idle from the second its study could begin', () => {
  assert.equal(labIdle(row(100, 120, 300)), 60)
  assert.equal(labIdle(row(400, 120, 430)), 30)
  assert.equal(labIdle(row(300, 420, 430)), 10)
  assert.equal(labIdle({ ...row(300, 320, 0), studyLab: undefined }), undefined)
  assert.deepEqual([120, 121, undefined].map(studyInTime), [true, false, false])
})
