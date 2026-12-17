import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import { parseAirContactBudget } from './match-observation.mjs'
import { compareResponses, scoreAirContactBudget, scoreAirLoss, scoreMixedAirRaid } from './verify-air-battle.mjs'
import { scoreNovaMotion } from './verify-nova-motion.mjs'

const published = { 815: 100, 816: 0, 825: 80, 826: 50, 827: 0, 828: 1, 829: 100, 830: 0, 831: 2, 832: 10 }
const marine = { maker: 'Barracks', tag: '1', abilityId: 10, progress: 0.1, products: [{ kind: 'unit', name: 'Marine' }] }
const hellion = { maker: 'Factory', tag: '2', abilityId: 11, progress: 0.1, products: [{ kind: 'unit', name: 'Hellion' }] }
const row = (loop, minerals, productionOrders, queuedProductionOrders = []) =>
  ({ loop, minerals, vespene: 0, foodCap: 30, foodUsed: 20, productionOrders, queuedProductionOrders })
const observations = (order, before = 100, after = before - (order === marine ? 50 : 100)) =>
  [row(76, 0, []), row(80, before, []), row(84, after, [order])]

function galaxyFunction(source, name) {
  const code = source.replaceAll('\r\n', '\n')
  const fn = code.match(new RegExp(`^(?:bool|int|void) ${name}\\(([^)]*)\\) \\{([\\s\\S]+?)^\\}`, 'mu'))
  assert.ok(fn, name)
  const args = fn[1].replace(/\b(?:bool|int|fixed|unit|unitfilter|point) /gu, '')
  const body = fn[2].replace(/^([ \t]+)(?:bool|int|fixed|unit|unitfilter|point|unitgroup|string|abilcmd|order) (\w+)(?=\s*[=;])/gmu, '$1let $2')
    .replace(/epoch = (.* \/ \(libCCAI_ARMY_Memory \/ libCCAI_ARMY_MemoryBuckets\));/gu, 'epoch = Math.trunc($1);')
  return `function ${name}(${args}) {${body}}`
}

test('an out-of-range C6 guard requires its own live tag and a separate completed defence', () => {
  const telemetry = Object.fromEntries([10, 450, 1200, 4, 5, 2, 3, 5, 20, 20, 60, 20, 1, 4100]
    .map((value, i) => [811 + i, value]))
  const unit = (unitTypeName, index, x, y, loop, playerId, event = 'UnitBorn') =>
    ({ event, unitTypeName, x, y, gameloop: loop, unitTagIndex: index, unitTagRecycle: 0, controlPlayerId: playerId })
  const oldGuard = unit('MissileTurret', 3, 32, 20, 147, 1)
  const newGuard = unit('MissileTurret', 4, 16, 20, 181, 1, 'UnitInit')
  const track = [
    unit('CommandCenter', 1, 20, 20, 0, 1), unit('CommandCenter', 2, 60, 20, 96, 1), oldGuard,
    ...Array.from({ length: 4 }, (_, i) => unit('SiegeTank', 10 + i, 63, 20 + i, 147, 2)),
    ...Array.from({ length: 5 }, (_, i) => unit('Banshee', 20 + i, 11, 20 + i, 150 + i * 15, 2)),
    newGuard, { ...newGuard, event: 'UnitDone', gameloop: 240 },
  ]
  const score = (events = track, evidence = telemetry) => scoreMixedAirRaid(evidence, events, 300, false, true)
  assert.equal(score().pass, true)
  assert.equal(score().existingGuard.closestDistance, 10)
  assert.notEqual(score().existingGuard.tag, score().defence.tag)
  assert.equal(score(track, { ...telemetry, 824: 4080 }).checks.guardOutsideRange, false)
  assert.equal(score(track, { ...telemetry, 824: 1100 }).checks.guardOutsideRange, false)
  assert.equal(score([...track, { ...oldGuard, event: 'UnitDied', gameloop: 159 }]).checks.guardOutsideRange, false)
  assert.equal(score(track.slice(0, -2)).checks.localResponse, false)
})

test('the optional budget is a pair of exact Galaxy resource integers', () => {
  assert.equal(parseAirContactBudget(undefined), undefined)
  assert.deepEqual(parseAirContactBudget('100:0'), { minerals: 100, gas: 0 })
  for (const invalid of ['100', ' 100:0', '0:0', '1e2:0', '100:-1', '100:', '2147483648:0']) {
    assert.throws(() => parseAirContactBudget(invalid))
  }
})

test('air-loss acceptance ties each memory change to its own replay death', () => {
  const telemetry = Object.fromEntries([8, 300, 600, 600, 300, 300, 640, 705, 768, 820]
    .map((value, i) => [811 + i, value]))
  const event = (unitTagIndex, gameloop, event = 'UnitBorn') =>
    ({ event, unitTagIndex, unitTagRecycle: 0, gameloop, controlPlayerId: 2, unitTypeName: 'VikingFighter' })
  const replay = [event(10, 401), event(11, 401), event(12, 640),
    event(12, 640, 'UnitDied'), event(10, 706, 'UnitDied'), event(11, 768, 'UnitDied')]
  const score = (values = telemetry, events = replay) => scoreAirLoss(values, events, 1920)
  assert.equal(score().pass, true)
  assert.equal(score({ ...telemetry, 814: 300 }).checks.untrackedPreserved, false)
  assert.equal(score({ ...telemetry, 815: 600, 816: 600 }).checks.witnessedRemoved, false)
  assert.equal(score({ ...telemetry, 816: 0 }).checks.fogPreserved, false)
  assert.equal(score(telemetry, replay.slice(0, -1)).checks.replayStages, false)
  assert.equal(score(telemetry, [...replay.slice(0, -1), event(10, 768, 'UnitDied')]).checks.replayStages, false)
  assert.equal(score(telemetry, [replay[0], replay[1], event(12, 630), ...replay.slice(3)]).checks.replayStages, false)
})

test('a constrained air/ground pair records different first observed paid orders', () => {
  const air = scoreAirContactBudget(published, observations(marine), 200, 'Marine')
  const ground = scoreAirContactBudget(published, observations(hellion), 200, 'Hellion')
  assert.equal(air.status, 'matched')
  assert.equal(air.first.abilityId, 10)
  assert.equal(air.first.tag, '1')
  assert.deepEqual(air.payment, { minerals: 50, gas: 0 })
  assert.equal(ground.status, 'matched')
  assert.equal(ground.first.observedLoop, 84)
  assert.equal(compareResponses({ pass: true, priority: air }, { pass: true, priority: ground }).pass, true)
  const same = scoreAirContactBudget(published, observations(marine), 200, 'Hellion')
  assert.equal(same.status, 'different')
  assert.equal(compareResponses({ pass: true, priority: air }, { pass: false, priority: same }).pass, false)
})

test('unavailable options, old orders and ambiguous resource changes do not count', () => {
  const assess = samples => scoreAirContactBudget(published, samples, 200, 'Marine')
  assert.equal(scoreAirContactBudget({}, observations(marine), 200, 'Marine').reason, 'missing-contact-quotes')
  assert.equal(scoreAirContactBudget({ ...published, 829: 0 }, observations(marine), 200, 'Marine').reason,
    'options-unavailable-at-contact')
  assert.equal(assess(observations(marine, 150)).reason, 'no-competing-budget')
  assert.equal(assess(observations(marine, 100, 45)).reason, 'unmatched-resource-change')
  assert.equal(assess([row(76, 0, []), row(84, 50, [marine])]).reason, 'missing-nearby-bank-snapshot')
  assert.equal(assess([row(76, 0, []), row(80, 100, []), row(85, 50, [marine])]).reason, 'missing-nearby-bank-snapshot')
  assert.equal(assess([row(76, 0, [marine]), row(80, 100, [marine]), row(84, 50, [marine])]).reason,
    'no-new-order-in-window')
  const waiting = { ...marine, progress: 0 }
  assert.equal(assess([row(76, 0, [], [waiting]), row(80, 100, [], [waiting]), row(84, 50, [marine])]).reason,
    'no-new-order-in-window')
  assert.equal(assess([row(76, 0, []), row(80, 100, []), row(84, 50, [], [waiting])]).status, 'matched')
  assert.equal(assess([row(76, 0, []), row(80, 100, []), row(84, 0, [marine, hellion])]).reason,
    'orders-in-same-sample')
})

test('Nova motion requires a real projectile and a preserved dodge with survival and retreat in the candidate', () => {
  const marineBorn = { event: 'UnitBorn', gameloop: 320, controlPlayerId: 1, unitTypeName: 'Marine',
    x: 30, y: 45, unitTagIndex: 3, unitTagRecycle: 1 }
  const novaBorn = { event: 'UnitBorn', gameloop: 325, controlPlayerId: 2, unitTypeName: 'DisruptorPhased',
    unitTagIndex: 4, unitTagRecycle: 1 }
  const events = [marineBorn, novaBorn]
  const prepared = [324, 326, 48, 335, 0, 1, 16, 366, 1, 375, 480, 720, 320, 336]
  const run = values => ({ published: Object.fromEntries(values.map((value, index) => [811 + index, value])) })
  const candidate = run(prepared)
  const control = run(prepared.map((value, index) => ({ 4: 1, 5: 0, 6: 0, 8: 0, 9: 0 })[index] ?? value))
  const score = (report, tracker, changed = true) => scoreNovaMotion(report, tracker, 1920, changed)
  assert.equal(score(candidate, events).status, 'passed')
  assert.equal(score(control, events, false).status, 'passed')
  assert.equal(score(control, events).status, 'failed')
  assert.equal(score(candidate, [marineBorn]).status, 'incomplete')
  assert.equal(score(candidate, [...events, { ...marineBorn, unitTagIndex: 5 }]).status, 'incomplete')
  assert.equal(score(run(prepared.map((value, index) => index === 6 ? 0 : value)), events).status, 'failed')
  const loss = { event: 'UnitDied', gameloop: 366, unitTagIndex: 3, unitTagRecycle: 1 }
  assert.equal(score(candidate, [...events, loss]).status, 'failed')
})

test('focus skips an undetected order target before reading health or reserving damage', async () => {
  const [focus, port] = await Promise.all(['tactics/Focus.galaxy', 'EnginePortSC2.galaxy']
    .map(file => readFile(new URL('../' + file, import.meta.url), 'utf8')))
  const alternate = { worth: 10 }
  const current = { worth: 100, cloak: true }
  let nearby = [alternate]
  const orders = [], inspected = [], reserved = []
  const code = ['ContactVisible', 'EnemyVisible'].map(n => galaxyFunction(port, 'libCCAI_port_' + n))
  code.push(galaxyFunction(focus, 'libCCAI_fc_Player'), 'libCCAI_fc_Player')
  const tick = runInNewContext(code.join('\n'), {
    libCCAI_port_Time: () => 5, libCCAI_fc_Pass: 0, libCCAI_port_UnitCount: () => 1, libCCAI_port_UnitAt: () => 0,
    libCCAI_fc_Until: [0], libCCAI_UnitAirInterceptTag: [0], libCCAI_port_UnitReady: () => true,
    libCCAI_port_UnitType: () => 2, libCCAI_port_UnitExactType: () => 2, libCCAI_gf_ArmyOptionOf: () => 0,
    libCCAI_port_TypeAttacks: () => true, libCCAI_UnitJob: [0], libCCAI_JOB_Away: 2,
    libCCAI_port_UnitBy: () => ({}), libCCAI_port_TacticalBusy: () => false, libCCAI_port_AttackCommand: () => 3,
    UnitOrderCount: () => 1, UnitOrder: () => current, OrderGetAbilityCommand: () => 3, OrderGetTargetUnit: x => x,
    UnitFilter: () => 'visible', UnitFilterMatch: u => !!u.detected, UnitIsAlive: () => true,
    UnitGetPosition: x => x, UnitTestState: (u, state) => !!u[state], VisIsVisibleForPlayer: () => true,
    c_targetFilterVisible: 1, c_targetFilterStructure: 2, c_unitStateHidden: 'hidden', c_unitStateInsideTransport: 'cargo',
    c_unitStateCloaked: 'cloak', c_unitStateBuried: 'buried', RegionEntireMap: () => null, RegionCircle: () => 1,
    libCCAI_port_VisibleEnemies: (_p, area) => area ? nearby : [], c_unitCountAll: 0,
    UnitGroupCount: g => g.length, UnitGroupUnit: (g, i) => g[i - 1], libCCAI_fc_Look: 14, libCCAI_fc_Better: 150,
    libCCAI_fc_Covered: () => false, libCCAI_fc_CanAttack: (_a, u) => !!u,
    libCCAI_fc_Worth: u => { inspected.push(u); return u.worth },
    libCCAI_fc_Commit: (_a, u) => { if (u) reserved.push(u) }, libCCAI_fc_Retargets: [0, 0],
    OrderTargetingUnit: (_cmd, u) => u, c_orderQueueReplace: 0, UnitIssueOrder: (_m, u) => orders.push(u),
  })
  tick(1)
  assert.deepEqual(inspected, [alternate])
  assert.deepEqual(orders, [alternate])
  nearby = []
  tick(1)
  assert.deepEqual(reserved, [alternate])
  current.detected = true
  nearby = [alternate]
  tick(1)
  assert.deepEqual(reserved, [alternate, current])
  assert.deepEqual(orders, [alternate])
})

test('cloak evaluates all nearby detectors, respects concealment and waits for the calm interval', async () => {
  const [cloak, port] = await Promise.all(['tactics/Cloak.galaxy', 'EnginePortSC2.galaxy']
    .map(file => readFile(new URL('../' + file, import.meta.url), 'utf8')))
  const code = ['ContactVisible', 'EnemyVisible'].map(n => galaxyFunction(port, 'libCCAI_port_' + n))
  code.push(galaxyFunction(cloak, 'libCCAI_ck2_DetectorNear'), galaxyFunction(cloak, 'libCCAI_ck2_Player'),
    'libCCAI_ck2_Player')
  const detectors = [{ cloak: true }, { buried: true }]
  const orders = []
  let time = 20, on = false, busy = true
  const tick = runInNewContext(code.join('\n'), {
    libCCAI_port_Time: () => time, libCCAI_port_UnitCount: () => 1, libCCAI_port_UnitAt: () => 0,
    libCCAI_port_UnitType: () => 1, libCCAI_port_UnitReady: () => true, libCCAI_fm_Stock: () => false,
    libCCAI_port_ExternalBusy: () => busy,
    libCCAI_ck2_Known: [false, true], libCCAI_ck2_Abil: ['', 'toggle'], libCCAI_ck2_Beh: ['', 'active'],
    libCCAI_ck2_Calm: 8, libCCAI_ck2_On: [0, 0], libCCAI_ck2_SeenAt: [0],
    libCCAI_port_UnitBy: () => ({}), UnitHasBehavior2: () => on, libCCAI_port_TypeHits: () => 1,
    libCCAI_port_VisibleEnemies: () => [{}], RegionCircle: (_p, radius) => radius,
    libCCAI_ck2_Near: 10, libCCAI_ck2_Detect: 13, UnitGetPosition: x => x, UnitGetType: () => 'enemy',
    libCCAI_port_TypeOf: () => 2, UnitTestState: (u, state) => !!u[state], c_unitStateUnderConstruction: 'building',
    UnitGroupCount: g => g.length, UnitGroupUnit: (g, i) => g[i - 1], c_unitCountAll: 0, c_unitAllianceEnemy: 1,
    UnitGroupAlliance: (_p, _a, radius, filter, limit) => {
      assert.equal(radius, 13)
      assert.deepEqual(filter, [0, 1, 0, 14])
      assert.equal(limit, 0)
      return detectors
    },
    UnitFilter: (...args) => args, UnitFilterMatch: u => !!u.detected, UnitIsAlive: () => true,
    VisIsVisibleForPlayer: () => true, c_targetFilterDetector: 32, c_targetFilterDead: 33,
    c_targetFilterUnderConstruction: 34, c_targetFilterHallucination: 35, c_targetFilterVisible: 1,
    c_unitStateHidden: 'hidden', c_unitStateInsideTransport: 'cargo', c_unitStateCloaked: 'cloak', c_unitStateBuried: 'buried',
    AbilityCommand: (_a, index) => index, Order: x => x, UnitOrderIsValid: () => true, c_orderQueueAddToFront: 0,
    UnitIssueOrder: (_u, command) => orders.push(command),
  })
  tick(1)
  assert.deepEqual(orders, [], 'cloak must not interrupt an externally held queue')
  busy = false
  tick(1)
  assert.deepEqual(orders, [0])
  on = true
  detectors[1].detected = true
  time = 27
  tick(1)
  assert.deepEqual(orders, [0])
  time = 28
  tick(1)
  assert.deepEqual(orders, [0, 1])
  on = false
  detectors[1] = {}
  tick(1)
  assert.deepEqual(orders, [0, 1])
})

test('a witnessed loss updates remembered air strength without revealing losses through fog', async () => {
  const [army, port, races] = await Promise.all(['Army.galaxy', 'EnginePortSC2.galaxy', 'races/Races.galaxy']
    .map(file => readFile(new URL('../' + file, import.meta.url), 'utf8')))
  const types = ['Type', 'History', 'Epoch', 'ContactTag', 'ContactForm', 'ContactEpoch', 'ContactSince', 'LossPending', 'SightForm', 'Now',
    'Flies', 'Types', 'Armored', 'Light', 'AirWorth', 'AntiArmored', 'AntiLight', 'TraitWorth', 'BonusWorth', 'AntiAir',
    'Siege', 'Splash', 'SplashRange', 'SplashCount', 'Value', 'Count', 'FirstAt', 'SeenAt', 'MajoritySlot']
  const scope = Object.fromEntries(types.map(name => ['libCCAI_Foe' + name, Array(4096).fill(0)]))
  const seen = [51, 52]
  let time = 100
  let victim
  Object.assign(scope, {
    libCCAI_ForeTotal: [0, 0, 200],
    libCCAI_ARMY_Memory: 240, libCCAI_ARMY_MemoryBuckets: 8, libCCAI_ARMY_ContactSets: 61, libCCAI_ARMY_ContactWays: 4,
    libCCAI_ARMY_SiegeRange: 7, libCCAI_PW_FoeKnown: 1, libCCAI_ArmyActive: [false, true, true],
    libCCAI_port_Time: () => time, libCCAI_port_SeenType: () => 12, libCCAI_port_SeenTag: i => seen[i],
    libCCAI_port_SeenStructure: () => false, libCCAI_port_SeenFlies: () => true, libCCAI_port_TypeCombatThreat: () => true,
    libCCAI_port_TypeGathers: () => false, libCCAI_port_TypeHits: () => 513, libCCAI_port_TypeFight: () => 0,
    libCCAI_gf_ArmyValue: () => 100, libCCAI_gf_PowerAdd: () => {}, libCCAI_gf_FoeAddTraits: () => {},
    libCCAI_gf_FoeForecast: () => {}, libCCAI_gf_FoeFortLearn: () => {}, MaxI: Math.max, IntToFixed: value => value,
    EventUnit: () => victim, UnitGetOwner: unit => unit.owner, UnitGetTag: unit => unit.tag, UnitFilter: () => 'visible',
    UnitFilterMatch: (unit, player) => unit.detected === player, UnitIsAlive: () => false,
    UnitTestState: (unit, state) => Boolean(unit[state]), UnitGetPosition: unit => unit,
    VisIsVisibleForPlayer: (player, unit) => unit.terrainVisible === player,
    PlayerGetAlliance: () => false, c_allianceIdPassive: 0, c_targetFilterVisible: 1,
    c_unitStateHidden: 'hidden', c_unitStateInsideTransport: 'transport', c_unitStateCloaked: 'cloak', c_unitStateBuried: 'buried',
  })
  const commands = ['FoeCompactMemory', 'FoeAdvanceMemory', 'FoeRemember', 'FoeRecordLoss', 'FoeNoteForm', 'FoeConfirmDeath', 'FoeLearn']
    .map(name => galaxyFunction(army, 'libCCAI_gf_' + name))
  commands.push(galaxyFunction(port, 'libCCAI_port_ContactVisible'), galaxyFunction(port, 'libCCAI_port_EnemyVisible'),
    galaxyFunction(races, 'libCCAI_fx_FoeDeath_Func'),
    '({ learn: libCCAI_gf_FoeLearn, death: libCCAI_fx_FoeDeath_Func, livingContact: libCCAI_port_EnemyVisible })')
  const { learn, death, livingContact } = runInNewContext(commands.join('\n'), scope)
  const strength = () => scope.libCCAI_FoeAirWorth.slice(1, 3)
  learn(1, 2)
  learn(2, 2)
  assert.deepEqual(strength(), [200, 200])
  assert.deepEqual(scope.libCCAI_FoeMajoritySlot.slice(1, 3), [33, 0], 'exactly half including forecast gives no bonus')
  time = 101
  victim = { owner: 3, tag: 51, terrainVisible: 1 }
  assert.equal(livingContact(1, victim, 'visible'), false, 'dead units cannot enter the normal live snapshot')
  death(false, true)
  death(false, true)
  learn(1, 0)
  learn(2, 0)
  assert.deepEqual(strength(), [100, 200], 'a visible loss updates only the witness, once')
  assert.deepEqual(scope.libCCAI_FoeMajoritySlot.slice(1, 3), [0, 0], 'memory alone gives no bonus')
  victim = { owner: 3, tag: 52, terrainVisible: 1, cloak: true }
  death(false, true)
  learn(1, 0)
  assert.deepEqual(strength(), [100, 200], 'terrain vision alone does not detect a cloaked loss')
  victim.detected = 1
  death(false, true)
  learn(1, 0)
  assert.deepEqual(strength(), [0, 200])
  assert.equal(scope.libCCAI_FoeTypes[1], 0, 'the empty type slot can accept a new threat in the same time bucket')
  time = 360
  learn(2, 0)
  assert.deepEqual(strength(), [0, 0], 'contacts lost in fog still expire normally')

  time = 370
  seen[0] = 61
  learn(1, 1)
  time = 410
  seen[0] = 62
  learn(1, 1)
  time = 425
  learn(1, 1)
  victim = { owner: 3, tag: 63, terrainVisible: 1 }
  death(false, true)
  learn(1, 0)
  assert.deepEqual(strength(), [100, 0], 'a visible death for an untracked tag does not subtract remembered units')
  victim.tag = 62
  death(false, true)
  learn(1, 0)
  assert.deepEqual(strength(), [100, 0], 'an older distinct contact survives a later loss of the same type')
  victim.tag = 61
  death(false, true)
  learn(1, 0)
  assert.deepEqual(strength(), [0, 0])
})

test('a full sight snapshot rechecks visible targets within budget and keeps the island target indexed', async () => {
  const [army, port] = await Promise.all(['Army.galaxy', 'EnginePortSC2.galaxy']
    .map(file => readFile(new URL('../' + file, import.meta.url), 'utf8')))
  const filled = () => Array(1024).fill(0)
  const known = [10, 20, 30, 40, 50, 60, 70, 80]
  const contacts = new Map([
    [10, [{ id: 'OutOfRange', x: 12, type: 90, attribute: true, seen: true }]],
    [30, [{ id: 'Morphed', x: 30.5, type: 33, attribute: true, seen: true },
      { id: 'Hidden', x: 30, type: 35, attribute: true, seen: false }]],
    [50, [{ id: 'Unknown', x: 50, type: 0, structure: true, seen: true }]],
    [60, [{ id: 'CatalogStructure', x: 60, type: 66, structure: true, seen: true },
      { id: 'Fighter', x: 60, type: 77, seen: true }]],
    [80, [{ id: 'IslandHall', x: 80, type: 88, attribute: true, seen: true }]],
  ])
  const looked = []
  const lookupType = (id, prop) => [...contacts.values()].flat().find(unit => unit.id === id)?.[prop]
  const distance = (x, y) => Math.abs(x - y)
  const scope = {
    libCCAI_KnownCount: [0, 8], libCCAI_KnownReview: [0, 0], libCCAI_ARMY_KnownProbes: 4,
    libCCAI_KnownX: filled(), libCCAI_KnownY: filled(), libCCAI_KnownType: filled(), libCCAI_KnownScan: [],
    libCCAI_EnemyAir: [0, 0], libCCAI_EnemyGround: [0, 0], libCCAI_DbgKnown: [0, 0], libCCAI_ArmyIslandTarget: [0, 8], libCCAI_FoeUnitX: [0, 0], libCCAI_FoeUnitY: [0, 0], libCCAI_FoeUnitAt: [0, 0], libCCAI_port_Time: () => 600,
    libCCAI_port_SeenStructure: index => index === 0, libCCAI_port_SeenFlies: () => false,
    libCCAI_port_SeenType: () => 42, libCCAI_port_SeenX: () => 40, libCCAI_port_SeenY: () => 0,
    libCCAI_port_Distance: (x, _y, tx) => distance(x, tx), libCCAI_port_Visible: (_player, x) => x !== 20,
    libCCAI_port_EnemyVisible: (_player, unit) => unit.seen, libCCAI_port_TypeOf: id => lookupType(id, 'type'),
    Point: x => x, RegionCircle: x => x, DistanceBetweenPoints: distance, UnitGetPosition: unit => unit.x,
    UnitGroupAlliance: (_player, _alliance, x) => { looked.push(x); return contacts.get(x) ?? [] },
    UnitGroupCount: group => group.length, UnitGroupUnit: (group, index) => group[index - 1],
    UnitFilter: required => required, UnitGetType: unit => unit.id,
    UnitFilterMatch: (unit, _player, filter) => filter === 1 << 2 && Boolean(unit.structure),
    UnitTypeTestAttribute: id => Boolean(lookupType(id, 'attribute')),
    c_unitAllianceEnemy: 1, c_unitCountAll: 1, c_targetFilterMissile: 0, c_targetFilterDead: 32,
    c_targetFilterVisible: 1, c_targetFilterStructure: 2, c_unitAttributeStructure: 1,
  }
  for (const [i, x] of known.entries()) {
    scope.libCCAI_KnownX[64 + i] = x
    scope.libCCAI_KnownType[64 + i] = x
  }
  const review = runInNewContext([galaxyFunction(port, 'libCCAI_port_VisibleStructureAt'),
    galaxyFunction(army, 'libCCAI_gf_ArmyKnow'), 'libCCAI_gf_ArmyKnow'].join('\n'), scope)
  review(1, 128)
  assert.deepEqual(looked, [10, 30, 50, 60], 'four actual queries, skipping fog and current contacts')
  assert.equal(scope.libCCAI_KnownCount[1], 7)
  assert.equal(scope.libCCAI_ArmyIslandTarget[1], 1, 'the relocated island hall keeps its target index')
  const knownTypes = () => Object.fromEntries(scope.libCCAI_KnownX.slice(64, 64 + scope.libCCAI_KnownCount[1])
    .map((x, i) => [x, scope.libCCAI_KnownType[64 + i]]))
  assert.deepEqual(knownTypes(), { 20: 20, 30: 33, 40: 42, 50: 50, 60: 66, 70: 70, 80: 80 })
  looked.length = 0
  review(1, 128)
  assert.deepEqual(looked, [70, 80, 30, 50], 'the next pass reaches positions beyond the original budget')
  assert.deepEqual(knownTypes(), { 20: 20, 30: 33, 40: 42, 50: 50, 60: 66, 80: 88 })
  looked.length = 0
  review(1, 1)
  assert.deepEqual(looked, [], 'a complete snapshot needs no extra local queries')
  assert.deepEqual(knownTypes(), { 20: 20, 40: 42 })
  assert.equal(scope.libCCAI_ArmyIslandTarget[1], 0, 'a confirmed empty target is cleared')
})

test('temporary order ownership keeps behavior and charge slots aligned across profiles', async () => {
  const { raceProfileXml, readRaceConfig } = await import('./race-config.mjs')
  const source = JSON.parse(await readFile(new URL('../race-config.json', import.meta.url), 'utf8'))
  const stock = readRaceConfig(['Terr', 'Zerg', 'Prot'])
  for (const race of ['Nod', 'GDI', 'Scrin']) {
    const xml = raceProfileXml(source, [race])
    const rows = source.races[race].busyBehaviors ?? []
    assert.equal(rows.length, { Nod: 2, GDI: 5, Scrin: 0 }[race])
    assert.equal(xml.match(/Id="BusyCharge"/gu)?.length ?? 0, rows.filter(row => row.charge).length)
    for (const [index, row] of rows.entries()) {
      for (const [field, link] of [['BusyBehavior', row.behavior], ['BusyCharge', row.charge], ['BusyMode', row.mode], ['BusyReturn', row.returnAbility]]) {
        if (!link) continue
        assert.ok(xml.includes(`GameLink="${link}"><Field Id="${field}" Index="${index}"`))
        assert.ok(!stock.includes(link))
      }
    }
  }
  for (const busyBehaviors of [[{ behavior: 'Dock', returnAbility: 'NoCharge' }], [{behavior:'Dock',charge:'Ammo',returnAbility:'bad"'}], [{ behavior: 'Dock', mode: 'NoCharge' }], [{ charge: 'Orphan' }], [{ behavior: 'A', charge: 'bad"' }],
    [{ behavior: 'A' }, { behavior: 'A' }], Array.from({ length: 9 }, (_, i) => ({ behavior: 'B' + i }))]) {
    assert.throws(() => raceProfileXml({ races: { Demo: { busyBehaviors } } }, ['Demo']))
  }
})

test('builder calls export a registered capability with an optional native fallback', async () => {
  const { raceProfileXml, raceConfigGalaxy } = await import('./race-config.mjs')
  const make = fields => ({ races: { Demo: { builder: { unit: 'Helper', calledBy: 'Hub', ...fields } } } })
  const exportProfile = fields => raceProfileXml(make(fields), ['Demo'])
  const capability = 'Demo/call-helper'
  const xml = exportProfile({ capability })
  assert.ok(xml.includes('<String String="Demo/call-helper"><Field Id="BuilderCallCapability" Index="0"'))
  assert.ok(!xml.includes('BuilderAbility'))
  assert.ok(raceConfigGalaxy(make({ capability })).includes('libCCAI_port_CallCapability[player] = "Demo/call-helper";'))
  const both = exportProfile({ capability, ability: 'RequestHelper' })
  assert.ok(both.includes('BuilderCallCapability') && both.includes('BuilderAbility'))
  assert.ok(!exportProfile({ ability: 'RequestHelper' }).includes('BuilderCallCapability'))
  for (const value of [undefined, null, '', 'unsafe"', 'x&y', 'x'.repeat(129)]) {
    assert.throws(() => exportProfile({ capability: value }))
  }
})

