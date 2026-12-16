import assert from 'node:assert/strict'
import test from 'node:test'
import { evaluateRaidReply, raidWeaponStats, simulateRaid, warningControl } from './air-raid-outcome.mts'

const weapon = (plane, range, damage) => ({
  id: 'weapon', filters: plane, range, minimum: 0, period: 1,
  hits: [{ at: 0, damage, bonuses: {}, filters: '', projectile: false, validators: [] }],
})
const body = ({ id, speed = 0, structure = speed === 0, flies = false, life = 50, weapons = [] }) => ({
  id, speed, structure, combat: { flies },
  battle: { life, armor: 0, shields: 0, shieldArmor: 0, radius: 0.5, attributes: [], weapons, unsupported: [] },
})
const raider = body({ id: 'aircraft', speed: 2, flies: true, life: 36, weapons: [weapon('Ground', 4, 11)] })
const hall = body({ id: 'hall', life: 220 })
const reply = (unit, position, readyAt = 2) => ({ unit, position, readyAt, count: 1 })

test('warning changes readiness without changing the paid order or inventing a missing defence', () => {
  const control = simulateRaid(raider, hall)
  const order = reply(body({ id: 'tower', weapons: [weapon('Air', 6, 40)] }), [2, 0], 40)
  const trials = warningControl(raider, hall, control, () => [order], 'absent')
  assert.deepEqual(trials.map(t => t.lead), [0, 15, 30, 60])
  assert.equal(trials[0].status, 'failed')
  assert.equal(trials.at(-1).status, 'passed')
  assert.equal(order.readyAt, 40)
  assert.ok(warningControl(raider, hall, control, () => undefined, 'absent')
    .every(t => t.status === 'unresolved' && t.reason === 'absent'))
})

test('only a ready defender in weapon range harms aircraft and changes the paired outcome', () => {
  const control = simulateRaid(raider, hall)
  assert.equal(control.baseAlive, false)
  assert.equal(control.enemyLosses, 0)
  const ground = body({ id: 'ground-only', weapons: [weapon('Ground', 8, 100)] })
  assert.equal(simulateRaid(raider, hall, reply(ground, [2, 0])).inflicted, 0)
  const tower = body({ id: 'anti-air', weapons: [weapon('Air', 6, 40)] })
  assert.equal(simulateRaid(raider, hall, reply(tower, [-8, 0])).inflicted, 0)
  assert.equal(simulateRaid(raider, hall, reply(tower, [2, 0], 60)).inflicted, 0)
  const response = simulateRaid(raider, hall, reply(tower, [2, 0]))
  assert.equal(response.baseAlive, true)
  assert.equal(response.enemyLosses, 3)
  assert.equal(response.inflicted, 108)
  assert.ok(response.firstDamage >= 2)
})

test('parallel reinforcements use their own completion and arrival time', () => {
  const weakTower = body({ id: 'counter', weapons: [weapon('Air', 6, 7)] })
  const first = reply(weakTower, [2, 0], 2)
  const afterLoss = reply(weakTower, [1, 1], 60)
  const beforeLoss = reply(weakTower, [1, 1], 4)
  const single = simulateRaid(raider, hall, first)
  const delayed = simulateRaid(raider, hall, [first, afterLoss])
  const parallel = simulateRaid(raider, hall, [first, beforeLoss])
  assert.equal(delayed.inflicted, single.inflicted)
  assert.ok(parallel.inflicted > single.inflicted)
  assert.deepEqual(parallel.reinforcements.map(group => group.readyAt), [2, 4])
})

test('already trained defenders hold their old post until the guard order brings them into range', () => {
  const mobile = body({ id: 'guard', speed: 2, weapons: [weapon('Air', 6, 40)] })
  const reserve = simulateRaid(raider, hall, { ...reply(mobile, [-8, 0], 0), hold: true })
  const guard = simulateRaid(raider, hall, { ...reply(mobile, [2, 0], 3), hold: true })
  assert.deepEqual([reserve.baseAlive, reserve.inflicted], [false, 0])
  assert.deepEqual([guard.baseAlive, guard.enemyLosses], [true, 3])
})

test('an intercept can close short weapon range inside the defended area', () => {
  const mobile = body({ id: 'interceptor', speed: 4, flies: true, weapons: [weapon('Air', 0.5, 40)] })
  const stationed = { ...reply(mobile, [10, 0], 4), hold: true }
  const intercept = { ...stationed, interceptSlot: 1 }
  assert.deepEqual([simulateRaid(raider, hall, stationed).baseAlive,
    simulateRaid(raider, hall, intercept).enemyLosses], [false, 3])
  const beyondReach = { ...intercept, position: [-15, 0] }
  assert.equal(simulateRaid(raider, hall, beyondReach).inflicted, 0)
})

test('a land defence cannot count a water-only unit', () => {
  const ship = body({ id: 'ship', speed: 4, weapons: [weapon('Air', 8, 100)] })
  ship.combat.waterOnly = true
  const baseline = simulateRaid(raider, hall)
  const result = evaluateRaidReply(raider, hall, baseline, () => reply(ship, [2, 0]), 'no order')
  assert.equal(result.status, 'unresolved')
  assert.equal(result.unit, ship.id)
})

test('splash applies one ring per nearby eligible aircraft and keeps the primary hit separate', () => {
  const burst = weapon('Air', 8, 20)
  burst.period = 100
  const hit = burst.hits[0]
  hit.area = { rings: [{ radius: 1.6, fraction: 0.5 }, { radius: 2.9, fraction: 0.25 }],
    filters: 'Air;Player,Self', excludeTarget: true, extendByTargetRadius: false, offsetByTargetRadius: false }
  const tower = body({ id: 'splash', weapons: [burst] })
  const ally = body({ id: 'ally', flies: true, life: 3 })
  const response = [reply(tower, [12, -1.5], 0), reply(ally, [12, 0], 0)]
  const first = simulateRaid(raider, hall, response)
  assert.deepEqual(first.events.map(event => [event.damage, Boolean(event.splash)]), [[20, false], [10, true], [5, true]])
  assert.equal(first.losses.some(unit => unit.type === 'ally'), false)

  hit.area.offsetByTargetRadius = true
  const limited = simulateRaid(raider, hall, response)
  assert.deepEqual(limited.events.map(event => [event.damage, Boolean(event.splash)]), [[20, false], [5, true]])
})

test('a failed raid remains open only when omitted fire could have reached the target in time', () => {
  const tower = body({ id: 'tower', weapons: [weapon('Ground', 8, 25)] })
  tower.battle.unsupported.push({ id: 'unknown', reason: 'unresolved effect' })
  tower.combat.weapons = [{ id: 'unknown', filters: 'Air' }]
  const baseline = simulateRaid(raider, hall)
  const outcome = time => evaluateRaidReply(raider, hall, baseline, () => reply(tower, [2, 0], time), 'no order')
  assert.equal(outcome(0).status, 'unresolved')
  assert.equal(outcome(60).status, 'failed')
  tower.combat.weapons[0].filters = 'Ground'
  assert.equal(outcome(0).status, 'failed')
})

test('a splash source exclusion protects the attacker and leaves the direct hit', () => {
  const burst = weapon('Air', 8, 40)
  burst.hits[0].area = { rings: [{ radius: 10, fraction: 1 }], filters: '',
    excludeTarget: true, excludeSource: true, extendByTargetRadius: false, offsetByTargetRadius: false }
  const splashTower = body({ id: 'tower', life: 20, weapons: [burst] })
  const towerResponse = reply(splashTower, [12, -1.5], 0)
  const enemy = body({ id: 'harmless', speed: 2, flies: true, life: 100, weapons: [] })
  const withExclusion = simulateRaid(enemy, hall, towerResponse)
  assert.equal(withExclusion.enemyLosses, 3)
  assert.equal(withExclusion.losses.some(loss => loss.side === 'defender'), false)
  assert.equal(withExclusion.events[0].damage, 40)
  assert.equal(withExclusion.events[0].splash, undefined)
  burst.hits[0].area.excludeSource = false
  const withoutExclusion = simulateRaid(enemy, hall, towerResponse)
  assert.equal(withoutExclusion.losses.some(loss => loss.side === 'defender'), true)
  assert.ok(withoutExclusion.inflicted < withExclusion.inflicted)
})

test('an unshifted full-share centre strikes the target once and counts the radius of other recipients', () => {
  const burst = weapon('Air', 8, 20)
  burst.period = 100
  burst.hits[0].area = { rings: [{ radius: 0.1, fraction: 1 }, { radius: 1.1, fraction: 0.5 }],
    filters: 'Air', excludeTarget: false, extendByTargetRadius: false, offsetByTargetRadius: false }
  const tower = body({ id: 'tower', weapons: [burst] })
  const enemy = body({ id: 'harmless', speed: 2, flies: true, life: 100 })
  const fight = simulateRaid(enemy, hall, reply(tower, [12, -1.5], 0))
  assert.deepEqual(fight.events.map(event => [event.damage, Boolean(event.splash)]), [[20, false], [10, true]])
})

test('a platform ordered and completed empty cannot fire its own weapon', () => {
  const tower = body({ id: 'crewed tower', weapons: [weapon('Air', 8, 40)] })
  tower.battle.requiresOccupant = true
  const defence = reply(tower, [2, 0], 0)
  const unstaffed = simulateRaid(raider, hall, defence)
  assert.equal(unstaffed.inflicted, 0)
  assert.equal(unstaffed.baseAlive, false)
  assert.equal(raidWeaponStats(tower, raider), undefined)
  const crewed = simulateRaid(raider, hall, { ...defence, occupied: true })
  assert.equal(crewed.enemyLosses, 3)
  assert.equal(crewed.baseAlive, true)
})

test('caster behavior counts are explicit and unknown power cannot become either a win or a loss', () => {
  const guarded = weapon('Air', 8, 40)
  guarded.hits[0].validators = [
    { id: 'Completed', filters: 'Structure;UnderConstruction', subject: 'caster' },
    { id: 'Active', behavior: 'Outage', count: 0 },
  ]
  const tower = body({ id: 'watch', weapons: [guarded] })
  const defence = reply(tower, [2, 0], 0)
  const baseline = simulateRaid(raider, hall)
  const unresolved = evaluateRaidReply(raider, hall, baseline, () => defence, 'no order')
  assert.equal(unresolved.status, 'unresolved')
  assert.deepEqual(unresolved.behaviors, ['Outage'])
  const powered = simulateRaid(raider, hall, { ...defence, behaviorCounts: { Outage: 0 } })
  const inactive = simulateRaid(raider, hall, { ...defence, behaviorCounts: { Outage: 1 } })
  assert.deepEqual([powered.enemyLosses, inactive.inflicted], [3, 0])
})

test('air response requires a reachable firing distance and does not stack mutually exclusive hits', () => {
  const gun = weapon('Air', 6, 9)
  gun.minimum = 2
  const tower = body({ id: 'guard', weapons: [gun] })
  const hit = gun.hits[0]
  const rule = (operator, distance) => ({ id: 'range', operator, distance })
  const rate = () => raidWeaponStats(tower, raider)?.rate
  hit.validators = [rule('LT', 3)]
  assert.equal(rate(), undefined)
  hit.validators = [rule('GT', 7)]
  assert.equal(rate(), undefined)
  hit.validators = [rule('GE', 7), rule('LE', 7)]
  assert.equal(rate(), 9)
  hit.validators = [rule('GT', 4), rule('LT', 5)]
  gun.hits.push({ ...hit, damage: 4, validators: [rule('GE', 5)] })
  assert.equal(rate(), 9)
  gun.hits[1].validators = [rule('GE', 4)]
  assert.equal(rate(), 13)
  gun.minimum = 7
  assert.equal(rate(), undefined)
})

test('catalogue fire selection can score a weapon before all body facts are known', () => {
  const pending = body({ id: 'candidate', life: 0, weapons: [weapon('Air', 8, 9)] })
  assert.deepEqual(raidWeaponStats(pending, raider), { range: 8, rate: 9 })
})
