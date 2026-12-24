// Cross-check completed Production600 reports, retaining the source identity of each pair.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { isDeepStrictEqual } from 'node:util'
import { MODKIT_ROOT } from '../workspace.mjs'
import { join } from 'node:path'
import { labIdle, studyInTime, supplyRestored } from './acceptance.mjs'
import { raidWeaponStats } from './air-raid-outcome.mts'
import { completeUnitGate, morphPrice, productionMorphs } from './morph-catalog.mts'

function checkMorphs(row, facts) {
  if (!row.morphs?.length && !facts?.races) return
  assert.ok(facts, 'Morph validation requires the sealed catalogue')
  const { edges, routes } = productionMorphs(facts)
  if (!edges.length && !row.morphs?.length) return
  const roster = row.start.flatMap(s => Array.from({ length: s.count }, () => ({ type: s.type, ready: 0 })))
  for (const event of row.events) if (event.uid !== undefined) {
    assert.ok(!roster[event.uid], 'Reused unit identity')
    roster[event.uid] = { type: facts.types.findIndex(t => t.id === event.type), ready: event.second }
  }
  const forms = []
  let last = 0
  for (const m of row.morphs ?? []) {
    const maker = roster[m.uid]
    assert.ok(Number.isSafeInteger(m.second) && m.second >= last && m.second < 600 &&
      maker && maker.ready <= m.second && facts.types[maker.type]?.id === m.from, 'Invalid morph origin or overlap')
    const edge = edges.find(e => e.origin === maker.type && e.ability === m.command && facts.types[e.product].id === m.to)
    assert.ok(edge, 'Unsupported structure morph')
    assert.deepEqual(m.cost, morphPrice(facts, edge), 'Incorrect morph charge')
    assert.equal(m.readyAt, m.second + edge.time, 'Incorrect morph duration')
    assert.equal(m.completed, m.readyAt <= 600, 'Incorrect morph completion')
    for (const gate of completeUnitGate(facts, edge.requirement))
      assert.ok(roster.some(u => u.ready <= m.second && gate.satisfiers.includes(u.type)), 'Missing morph prerequisite')
    assert.ok(!row.orders.some(o => o.uid === m.uid && o.second >= m.second && o.second < m.readyAt),
      'Order during a morph')
    maker.until = m.readyAt
    roster[m.uid] = { type: edge.product, ready: m.readyAt }
    forms.push(roster[m.uid])
    last = m.second
  }
  // Removing a morph from the log must not make an early dependent order legal.
  for (const order of row.orders) {
    const maker = roster[order.uid]
    const recipes = facts.types[maker?.type]?.makes.filter(m => m.kind === 'train' &&
      facts.types[m.product].id === order.type && m.command?.ability + ',' + m.command?.slot === order.command)
    assert.ok(maker && maker.ready <= order.second && recipes?.length, 'Missing producer or command')
    assert.ok(recipes.some(m => (m.technology?.atMaker?.shape ?? maker.type) === maker.type), 'Order at a maker of another shape')
    assert.ok(recipes.some(m => (m.technology?.units ?? m.technology?.atMaker?.units ?? []).every(unit => !routes.has(unit) ||
      forms.some(form => form.type === unit && form.ready <= order.second && order.second < (form.until ?? Infinity)))),
    'Missing completed prerequisite morph')
  }
}

export function checkMobileRelease(row, facts) {
  const records = row.preparations ?? []
  const outposts = row.outposts ?? []
  const mobile = facts?.types?.flatMap(t => (t.makes ?? []).filter(m => m.preparation)) ?? []
  if (!records.length && !mobile.length && !outposts.length) return
  assert.equal(new Set(outposts.map(o => o.uid)).size, outposts.length, 'Duplicate outpost')
  let freeAt = 0
  for (const p of records) {
    assert.ok(Number.isSafeInteger(p.paidAt) && p.paidAt >= freeAt && p.paidAt < 600 &&
      Number.isSafeInteger(p.due) && p.due > p.paidAt, 'Overlapping or invalid yard preparation')
    freeAt = p.due
    if (facts) {
      const start = row.start.flatMap(s => Array(s.count).fill(s.type))
      const yard = facts.types[facts.types[start[p.maker]]?.deploy?.product]
      const recipe = yard?.makes.find(m => m.preparation && facts.types[m.product].id === p.type)
      assert.ok(recipe && recipe.time === 0 && recipe.kind === 'train', 'Missing automatic yard release')
      assert.deepEqual(p.cost, facts.types[recipe.product].cost)
      assert.equal(p.prepare, recipe.preparation.prepare)
      assert.equal(p.release, recipe.preparation.release)
      assert.equal(p.due - p.paidAt, recipe.preparation.seconds)
    }
    if (p.due > 600) assert.equal(p.uid, undefined)
    else assert.ok(outposts.some(o => o.uid === p.uid && o.from === p.type && o.trained === p.due), 'Missing released outpost')
  }
  for (const o of outposts) {
    const event = row.events.find(e => e.uid === o.uid && e.type === o.from && e.second === o.trained)
    assert.ok(event, 'Missing mobile producer event')
    if (!facts) continue
    const type = facts.types.findIndex(t => t.id === o.from)
    const deploy = facts.types[type]?.deploy
    assert.ok(deploy && facts.types[deploy.product]?.id === o.into, 'Incorrect outpost form')
    if (o.deployed !== undefined) assert.ok(Number.isInteger(o.deployed) && o.deployed <= 600 &&
      o.deployed >= o.trained + Math.floor(deploy.seconds), 'Invalid deployment duration')
    if (mobile.some(m => m.product === type)) assert.ok(records.some(p => p.uid === o.uid && p.maker === event.maker),
      'Missing mobile preparation')
  }
  for (const event of row.events) {
    if (mobile.some(m => facts.types[m.product].id === event.type))
      assert.ok(outposts.some(o => o.uid === event.uid && o.from === event.type), 'Untracked mobile release')
  }
  if (row.expansion720) {
    const later = row.expansion720
    assert.deepEqual(later.checkpoints.map(c => c.second), [660, 720])
    for (const o of outposts) {
      const after = later.outposts.find(a => a.uid === o.uid)
      assert.ok(after && after.trained === o.trained && after.from === o.from && after.into === o.into)
      if (o.deployed !== undefined) assert.equal(after.deployed, o.deployed)
      else if (after.deployed !== undefined) assert.ok(after.deployed > 600 && after.deployed <= 720)
    }
    for (const hall of later.halls) {
      assert.ok(hall.paidAt < hall.placedAt && hall.placedAt <= hall.second && hall.second <= 720)
      if (hall.second <= 600) assert.deepEqual(row.events.find(e => e.uid === hall.uid), hall)
      if (facts) assert.ok(facts.types.some(t => t.id === hall.type && t.structure && t.dropOff))
    }
  }
}

// Optional admission for the single-yard expansion fixture. A diagnostic
// continuation alone does not prove that a second base was ever opened.
export function checkYardExpansion(row, facts) {
  assert.equal(row.construction, 'yard')
  const later = row.expansion720
  assert.ok(later && facts?.yards?.length, 'Missing yard continuation or catalogue')
  checkMobileRelease(row, facts)
  assert.deepEqual(later.preparations.filter(p => p.paidAt < 600).map(p => {
    if (p.due <= 600) return p
    const { uid, ...pending } = p
    return pending
  }), row.preparations ?? [], 'Preparation changed after snapshot')
  const start = row.start.flatMap(s => Array(s.count).fill(s.type))
  const initial = start.filter(i => facts.types[i].structure && facts.types[i].dropOff).length
  assert.equal(initial, 1, 'Expected one initial base')
  const hall = later.halls[0]
  assert.ok(hall && Number.isInteger(hall.second), 'No second base by 720')
  const maker = facts.types[start[hall.maker]]?.deploy?.product
  const yard = facts.types[maker]
  const carrier = later.outposts.find(o => o.deployed <= hall.paidAt &&
    row.events.some(e => e.uid === o.uid && e.type === o.from && e.second === o.trained && e.maker === hall.maker))
  assert.ok(carrier && row.outposts?.some(o => o.uid === carrier.uid), 'Missing prior deployment from the same yard')
  const deploy = facts.types.find(t => t.id === carrier.from)?.deploy
  assert.ok(Number.isInteger(carrier.deployed) && carrier.deployed >= carrier.trained + Math.floor(deploy.seconds),
    'Invalid deployment duration after snapshot')
  assert.ok(yard?.makes.some(m => m.kind === 'train' && facts.types[m.product].id === carrier.from),
    'Carrier not produced by this yard')
  assert.ok(facts.yards.some(y => {
    if (y.maker !== maker) return false
    const recipe = yard.makes[y.entry]
    return recipe?.kind === 'build' && facts.types[recipe.product].id === hall.type &&
      (hall.placedAt - hall.paidAt) * 16 >= Math.ceil(y.seconds * 16) &&
      Math.abs(hall.second - hall.placedAt - recipe.time) <= 1
  }), 'Invalid yard preparation or placement time')
  assert.ok(later.checkpoints.at(-1).economy.halls >= 2, 'Missing second base at 720')
  return { trained: carrier.trained, deployed: carrier.deployed, paid: hall.paidAt,
    placed: hall.placedAt, ready: hall.second, waitForPayment: hall.paidAt - carrier.deployed }
}

function readyUnitValue(army, types) {
  return [0, 1].map(k => Object.entries(army).reduce((sum, [id, count]) => {
    const price = types.get(id)?.cost?.[k]
    assert.ok(Number.isFinite(price) && price >= 0, 'Invalid unit value ' + id)
    return sum + price * count
  }, 0))
}

function checkRun(row, facts) {
  checkMorphs(row, facts)
  checkMobileRelease(row, facts)
  const { orders, events, checkpoints, producerPauses } = row
  const capacity = []
  if (facts && (row.charges?.length || events.some(e => e.spawned))) {
    const types = new Map(facts.types.map(t => [t.id, t]))
    const roster = row.start.flatMap(s => Array.from({ length: s.count }, () => ({ type: facts.types[s.type].id, second: 0 })))
    for (const e of events) roster[e.uid] = e
    const sources = new Map()
    const pending = new Map()
    for (const item of [...events.filter(e => e.spawned), ...(row.charges ?? [])].sort((a, b) => a.second - b.second)) {
      const uid = item.spawned ? item.maker : item.source
      const source = roster[uid]
      assert.ok(source && source.second <= item.second, 'Incomplete capacity source')
      const type = types.get(source.type)
      const pool = item.spawned ? item.type : item.pool
      const key = JSON.stringify([uid, pool])
      const line = sources.get(key) ?? { uid, type: source.type, ready: source.second, pool, granted: 0, spent: 0 }
      if (item.spawned) {
        assert.equal(facts.types[type.spawn?.product]?.id, item.type, 'Unexpected spawn product')
        // The start batch appears on the same tick as its host. Subsequent
        // pulses are bounded even if every previous spawn was consumed.
        const elapsed = item.second - source.second
        const pulses = Math.floor(elapsed / type.spawn.period)
        assert.ok(line.granted < type.spawn.start + pulses * type.spawn.count, 'Spawn ahead of catalogue schedule')
        line.granted++
      } else {
        const grant = type.warpSources?.find(s => s.pool === pool)
        assert.ok(grant, 'Wrong charge source')
        // Reserved stock still occupies capacity until the consumer appears.
        // Each such completion restarts this supplier's cooldown.
        const state = pending.get(key) ?? { waiting: [], reset: line.ready }
        pending.set(key, state)
        const { waiting } = state
        while (waiting.length && waiting[0] <= item.second) state.reset = waiting.shift()
        if (item.change === 1) {
          const earliest = Math.max(state.reset, line.last ?? 0) + grant.cooldown
          assert.ok(item.second >= earliest, 'Charge before cooldown')
          line.last = item.second
          line.granted++
          assert.ok(line.granted - line.spent + waiting.length <= grant.cap, 'Source capacity exceeded')
        } else {
          const order = orders.find(o => o.uid === item.maker && o.second === item.second)
          assert.ok(order && grant.consumers.some(c => c.product === order.type), 'Wrong charge consumer')
          const maker = roster[item.maker]
          const warp = types.get(maker?.type)?.makes?.find(m => m.warp?.pool === pool &&
            facts.types[m.product]?.id === order.type)?.warp
          assert.ok(maker?.second <= item.second && warp?.materialize > 0, 'Missing charge recipe')
          const due = order.second + warp.materialize
          assert.ok(due > 600 || events.some(e => e.maker === item.maker && e.type === order.type &&
            e.second === due), 'Missing charge completion')
          waiting.push(due)
          waiting.sort((a, b) => a - b)
          line.spent++
        }
      }
      sources.set(key, line)
    }
    capacity.push(...sources.values())
  }
  if (row.charges) {
    const balances = new Map(), used = new Set()
    const initial = row.start.reduce((v, u) => v + u.count, 0)
    for (const c of [...row.charges].sort((a, b) => a.second - b.second)) {
      assert.ok(c.change === 1 || c.change === -1)
      assert.ok(c.source >= 0 && (c.source < initial || events.some(e => e.uid === c.source && e.second < c.second)))
      const key = c.source + '/' + c.pool
      const balance = (balances.get(key) ?? 0) + c.change
      assert.ok(balance >= 0, 'Charge spent without a grant')
      balances.set(key, balance)
      if (c.change < 0) {
        const order = orders.find(o => o.uid === c.maker && o.second === c.second)
        assert.ok(order && !used.has(order), 'Charge requires a distinct accepted order')
        used.add(order)
      }
    }
  }
  assert.deepEqual(checkpoints.map(c => c.second), Array.from({ length: 10 }, (_, i) => (i + 1) * 60))
  const completed = new Map()
  const points = checkpoints.filter(c => c.second % 120 === 0 && c.second >= 360)
  for (const c of checkpoints) {
    assert.ok(c.bank.every((v, k) => v >= 0 && v <= row.stock[k] + c.income[k]))
    assert.equal(c.fighters, Object.values(c.army).reduce((a, b) => a + b, 0))
    let aa = 0
    completed.clear()
    for (const e of events) {
      if (e.second > c.second || !Object.hasOwn(c.army, e.type)) continue
      const key = e.maker + '/' + e.type
      const count = (completed.get(key) ?? 0) + 1
      const issued = orders.filter(o => o.uid === e.maker && o.type === e.type && o.second < e.second)
      assert.ok(issued.reduce((sum, o) => sum + o.count, 0) >= count, 'Missing paid order for ' + key)
      completed.set(key, count)
      if (issued[0].hits & 2) aa++
    }
    assert.equal(aa, c.aa)
    for (const [type, count] of Object.entries(c.army))
      assert.equal(events.filter(e => e.type === type && e.second <= c.second).length, count)
  }
  const end = checkpoints.at(-1)
  const measured = row.supplyWaits !== undefined || checkpoints.some(c =>
    c.supplyWaits !== undefined || c.supplyRecipes !== undefined)
  if (measured) {
    assert.ok(Array.isArray(row.supplyWaits), 'Missing supply waits')
    let prior = 0
    for (const { second, producers, recipes } of row.supplyWaits) {
      assert.ok([second, producers, recipes].every(Number.isSafeInteger) &&
        second > prior && second <= end.second && recipes > 0 && producers >= 0 && producers <= recipes,
      'Invalid supply wait')
      prior = second
    }
    for (const c of checkpoints) {
      const entries = row.supplyWaits.filter(e => e.second <= c.second)
      assert.equal(c.supplyWaits, entries.reduce((sum, e) => sum + e.producers, 0), 'Wrong supply wait count')
      assert.equal(c.supplyRecipes, entries.reduce((sum, e) => sum + e.recipes, 0), 'Wrong supply recipe count')
    }
  }
  assert.equal(producerPauses.reduce((sum, line) => sum + line.empty, 0), end.idle)
  const sharedQueues = []
  if (producerPauses.some(line => line.queueSeconds)) {
    const occupied = producerPauses.reduce((total, line) => {
      assert.ok(line.queueSeconds && !Array.isArray(line.queueSeconds) && typeof line.queueSeconds === 'object', 'Missing producer queue census')
      const maker = facts?.types.find(t => t.id === line.type)
      const trains = maker?.makes.filter(m => m.kind === 'train').map(m => facts.types[m.product]) ?? []
      let harvesters = 0, other = 0
      for (const [product, seconds] of Object.entries(line.queueSeconds)) {
        assert.ok(product && Number.isSafeInteger(seconds) && seconds > 0, 'Invalid producer queue sample')
        if (facts) {
          const unit = trains.find(t => t?.id === product)
          assert.ok(unit, 'Unknown queued product ' + line.type + '/' + product)
          if (unit.harvests) harvesters += seconds
          else other += seconds
        }
        total += seconds
      }
      // Only producers tracked by Production600 are included. Other products
      // can include supply or support, so do not label every such second as combat.
      if (trains.some(t => t?.harvests)) {
        sharedQueues.push({ uid: line.uid, type: line.type, harvesters, other, empty: line.empty, waiting: line.waiting })
      }
      return total
    }, 0)
    assert.equal(occupied + end.idle, end.active, 'Missing or double-counted producer seconds')
  }
  assert.deepEqual(row.delta, end.income.map((v, k) => row.stock[k] + v - end.bank[k] - row.spent[k]))
  assert.equal(row.balanced, row.delta.every(d => d === 0) && end.income.every(v => v > 0))
  assert.equal(row.sustained, checkpoints.slice(6).every((c, i) => c.fighters > checkpoints[5 + i].fighters))
  if (row.rankedStudies) {
    assert.ok(row.researchCandidates?.length, 'Missing ranked research choices')
    const seen = new Set()
    const freeAt = new Map()
    let previousBegin = 240
    for (const { uid, origin, begin, finish, completed, ...study } of row.rankedStudies) {
      assert.ok(row.researchCandidates.some(candidate => isDeepStrictEqual(candidate, study)) &&
        (!facts || facts.studies?.some(candidate => isDeepStrictEqual(candidate, study))), 'Ranked study differs from catalogue')
      assert.ok(!seen.has(study.upgrade), 'Repeated ranked study')
      seen.add(study.upgrade)
      assert.ok(Number.isSafeInteger(uid) && uid >= 0 && ['starting', 'built'].includes(origin), 'Invalid ranked study producer')
      assert.ok(Number.isSafeInteger(begin) && begin >= previousBegin && begin >= (freeAt.get(uid) ?? 0) && begin < 600 &&
        begin % row.studyPeriod === 0 && study.seconds > 0 && finish === begin + study.seconds, 'Invalid ranked research interval')
      assert.equal(completed, finish <= 600, 'Invalid ranked research completion')
      if (facts) {
        let offset = 0
        const initial = row.start.find(s => (offset += s.count) > uid)
        const lab = initial ? { type: facts.types[initial.type].id, second: 0 } : events.find(e => e.uid === uid)
        assert.equal(origin, initial ? 'starting' : 'built', 'Invalid ranked study producer origin')
        assert.ok(lab && lab.second <= begin, 'Missing completed ranked study producer')
        let form = lab.type
        for (const morph of row.morphs ?? []) {
          if (morph.uid !== uid || morph.second > begin) continue
          assert.ok(morph.readyAt <= begin, 'Ranked study during a structure morph')
          form = morph.to
        }
        assert.equal(form, study.maker, 'Wrong producer form for ranked study')
      }
      // Check each purchase, even if the first upgrade alone would pass.
      // Construction events and orders still in the queue are not fighters.
      if (study.affected) {
        assert.ok(events.some(e => e.second <= begin && !e.builder &&
          Object.hasOwn(end.army, e.type) && study.affected.includes(e.type)),
          'Missing ready beneficiary for ' + study.upgrade + ' at ' + begin)
      }
      previousBegin = begin
      freeAt.set(uid, finish)
    }
    const first = row.rankedStudies[0]
    if (first) {
      const { uid, origin, begin, finish, completed, ...study } = first
      assert.deepEqual([uid, begin, finish, completed, study],
        [row.studyLab, row.begin, row.finish, row.completed, row.study], 'Initial ranked study differs from production evidence')
    } else {
      assert.ok(!row.completed && row.studyLab === undefined, 'Missing first ranked study')
    }
  }
  let researchTiming
  if (row.completed) {
    const { study, begin, finish } = row
    assert.ok(study && Number.isInteger(begin) && begin >= 0 && Number.isInteger(finish) &&
      finish > begin && finish - begin === study.seconds && finish <= 600, 'Invalid study interval')
    if (facts?.studies) {
      assert.ok(facts.studies.some(s => (s.card || s.defaultButton) && isDeepStrictEqual(s, study)),
        'Study differs from catalogue')
      const labReady = row.start.some(s => s.count > 0 && facts.types[s.type]?.id === study.maker)
        ? 0 : Math.min(...events.filter(e => e.type === study.maker).map(e => e.second))
      assert.ok(labReady <= begin, 'Study before first available lab')
      for (const c of checkpoints) {
        // The snapshot precedes the next order issued at this same second.
        assert.equal(c.research, c.second > begin ? finish : 0, 'Inconsistent research clock')
      }
      const affected = id => study.affected.includes(id) && Object.hasOwn(end.army, id)
      const firstOrder = Math.min(...orders.filter(o => affected(o.type)).map(o => o.second))
      const firstReady = Math.min(...events.filter(e => affected(e.type)).map(e => e.second))
      if (row.studyLab !== undefined) {
        const uid = row.studyLab
        assert.ok(Number.isSafeInteger(uid) && uid >= 0, 'Invalid lab ID')
        let offset = 0
        const initial = row.start.find(s => (offset += s.count) > uid)
        const lab = initial ? { type: facts.types[initial.type].id, second: 0 } : events.find(e => e.uid === uid)
        assert.ok(lab && lab.type === study.maker && lab.second <= begin, 'Missing completed study producer')
        assert.ok(begin >= 240 && begin % (row.studyPeriod ?? 5) === 0 && firstReady <= begin, 'Invalid managed study review')
      }
      researchTiming = { labReady, begin, finish, secondsRemaining: 600 - finish,
        firstOrder: Number.isFinite(firstOrder) ? firstOrder : null,
        firstReady: Number.isFinite(firstReady) ? firstReady : null,
        beneficiaries: Object.entries(end.army).reduce((sum, [id, count]) => sum + (affected(id) ? count : 0), 0) }
    }
  }
  // Receipts before 24.12.2026 were judged by the end of the first study, not by the idle lab.
  if (Object.hasOwn(row, 'studyInTime')) {
    if (facts?.types) assert.equal(row.labIdle, labIdle({ ...row, types: facts.types }), 'Lab idle')
    assert.equal(row.studyInTime, studyInTime(row.labIdle), 'Study in time')
  }
  if (row.status === 'passed') assert.ok(row.sustained && row.balanced && (row.studyInTime ?? row.completed))
  // Distinguish the first observed expansion from the exact completion of a
  // building. Several halls can serve one site and the census is minute-based.
  const halls = checkpoints.map(c => c.economy?.halls)
  if (halls.some(v => v !== undefined)) assert.ok(halls.every(v => Number.isInteger(v) && v >= 0), 'Incomplete hall census')
  const blocked = checkpoints.map(c => c.economy?.workerSupplyBlocked)
  if (blocked.some(v => v !== undefined)) {
    let previous = 0
    for (const seconds of blocked) {
      assert.ok(Number.isInteger(seconds) && seconds >= previous && seconds - previous <= 60, 'Invalid worker supply delay')
      previous = seconds
    }
  }
  const arrivals = events.filter(e => Object.hasOwn(end.army, e.type)).map(e => e.second).sort((a, b) => a - b)
  const gaps = arrivals.map((time, i) => (arrivals[i + 1] ?? end.second) - time)
  const signal = checkpoints[3]
  // Report two-minute windows after the signal. Producer seconds are summed
  // across lanes, while the supply cap is sampled once per simulation second.
  const windows = []
  if (row.fullSupply && end.active !== undefined) {
    let last = 0
    for (const { from, through, cap } of row.fullSupply) {
      assert.ok([from, through, cap].every(Number.isSafeInteger) && cap >= 0 &&
        from > last && through >= from && through <= end.second, 'Invalid full supply interval')
      last = through
    }
    for (const c of checkpoints) {
      const full = row.fullSupply.find(f => f.from <= c.second && c.second <= f.through)
      assert.equal(!!full, c.supply[0] >= c.supply[1], 'Supply sample disagrees with intervals')
      if (full) assert.equal(full.cap, c.supply[1])
    }
    let prior = signal
    for (const point of points) {
      const active = point.active - prior.active, idle = point.idle - prior.idle
      const income = point.income.map((v, k) => v - prior.income[k])
      const spent = income.map((v, k) => prior.bank[k] + v - point.bank[k])
      assert.ok([active, idle, ...income, ...spent].every(n => Number.isSafeInteger(n) && n >= 0) && idle <= active,
        'Invalid production window')
      const full = row.fullSupply.reduce((sum, f) => sum +
        Math.max(0, Math.min(f.through, point.second) - Math.max(f.from - 1, prior.second)), 0)
      windows.push({ through: point.second, income, spent, bank: point.bank, active, idle, full,
        ...(measured && { supplyWaits: point.supplyWaits - prior.supplyWaits,
          supplyRecipes: point.supplyRecipes - prior.supplyRecipes,
          waitSeconds: row.supplyWaits.filter(e => e.producers && e.second > prior.second && e.second <= point.second).length }),
        fighters: point.fighters - prior.fighters, aa: point.aa - prior.aa })
      prior = point
    }
  }
  const catalogue = new Map((facts?.types ?? []).map(t => [t.id, t]))
  const production = {
    ...(researchTiming && { researchTiming }),
    // Sum ready units at catalogue prices. This excludes orders in progress
    // and deliberately makes no claim about refunds, fees or combat power.
    ...(facts?.types && points.every(c => Object.keys(c.army).every(id =>
      facts.types.some(t => t.id === id && t.cost?.length === 2))) && {
      readyUnitValue: points.map(c => readyUnitValue(c.army, catalogue)),
    }),
    ...(sharedQueues.length && { sharedQueues }),
    ...(windows.length && { windows }),
    ...(row.expansion720 && { expansion720: row.expansion720 }),
    ...(row.preparations && { preparations: row.preparations }),
    ...(row.outposts && { outposts: row.outposts }),
    ...(row.morphs && { morphs: row.morphs }),
    firstFighter: arrivals[0] ?? null,
    longestGapAfterFirst: gaps.length ? Math.max(...gaps) : null,
    firstMultipleHallsSample: checkpoints.find(c => c.economy?.halls >= 2)?.second ?? null,
    halls: points.map(c => c.economy?.halls ?? null),
    ...(blocked[0] !== undefined && { workerSupplyBlocked: points.map(c => c.economy.workerSupplyBlocked) }),
    spentAfterSignal: end.income.map((v, k) => v - signal.income[k] + signal.bank[k] - end.bank[k]),
  }
  return { air: row.air, status: row.status, army: end.army, aa: end.aa, fighters: end.fighters, bank: end.bank, capacity,
    production,
    supply: points.map(c => c.supply), research: row.study?.upgrade, completed: row.completed, finish: row.finish,
    sustained: row.sustained, balanced: row.balanced, waiting: producerPauses.reduce((s, line) => s + line.waiting, 0) }
}

export function checkPair([ground, air, ...extra], facts, target) {
  assert.equal(ground.supplyWaits !== undefined, air.supplyWaits !== undefined, 'Different supply measurement')
  assert.ok(ground.studyPeriod === undefined || [3, 5].includes(ground.studyPeriod), 'Invalid study period')
  assert.equal(ground.studyPeriod, air.studyPeriod, 'Mixed study periods')
  assert.ok(!extra.length && ground.air === false && air.air === true && ground.race === air.race)
  for (const field of ['start', 'stock', 'graph', 'researchCandidates']) assert.deepEqual(ground[field], air[field])
  assert.equal(Array.isArray(ground.rankedStudies), Array.isArray(air.rankedStudies), 'Different research modes')
  if (!ground.rankedStudies) assert.deepEqual(ground.study, air.study)
  const openingMorphs = row => (row.morphs ?? []).filter(m => m.second < 240)
  assert.deepEqual(openingMorphs(ground), openingMorphs(air), 'Different opening morphs')
  for (const field of ['orders', 'events', 'checkpoints']) {
    const before = row => row[field].filter(item => field === 'orders' ? item.second < 240 : item.second <= 240)
    assert.deepEqual(before(ground), before(air), 'Different opening ' + field)
  }
  const runs = [checkRun(ground, facts), checkRun(air, facts)]
  const post = [ground, air].map(row => {
    const first = row.checkpoints[3], end = row.checkpoints.at(-1)
    return { aa: end.aa - first.aa, total: end.fighters - first.fighters }
  })
  assert.deepEqual(post, air.post)
  assert.equal(air.response, post[1].aa > post[0].aa && post[1].aa * post[0].total > post[0].aa * post[1].total)
  const passed = runs.every(r => r.status === 'passed')
  if (passed) assert.ok(air.response && air.firstAAOrder >= 240)
  const result = { race: ground.race, passed, response: air.response, post, runs }
  if (target) {
    assert.ok(target.combat?.flies && target.battle, 'Expected an airborne target with battle facts')
    const types = new Map(facts.types.map(t => [t.id, t]))
    const trials = [ground, air]
    for (const row of trials) for (const order of row.orders) {
      const combat = types.get(order.type)?.combat
      assert.equal(order.hits, combat?.attackCommand === false ? 0 : combat?.hits ?? 0,
        'Order mask differs from catalogue for ' + order.type)
    }
    const measure = second => {
      const checkpoints = trials.map(row => row.checkpoints.find(point => point.second === second))
      const totals = checkpoints.map((point, i) => point.fighters - trials[i].checkpoints[3].fighters)
      const replies = trials.map((row, i) => {
        const checkpoint = checkpoints[i]
        const ready = {}, unverified = {}, evidence = {}
        for (const [id, count] of Object.entries(checkpoint.army)) {
          const added = count - (row.checkpoints[3].army[id] ?? 0)
          const unit = types.get(id)
          assert.ok(unit, 'Missing fighter ' + id)
          if (added <= 0 || !(unit.combat?.hits & 2)) continue
          let stats = unit.combat.attackCommand === false ? undefined : raidWeaponStats(unit, target)
          if (!stats && unit.combat.attackCommand !== false) {
            for (const { weapon, ...proof } of unit.battle?.directHits ?? []) {
              const hit = raidWeaponStats({ ...unit, battle: { ...unit.battle, weapons: [weapon] } }, target)
              if (hit) {
                stats = { ...(proof.floor ? { minimumRate: hit.rate, range: hit.range } : hit),
                  directOnly: { ...proof, weapon: weapon.id } }
                break
              }
            }
          }
          if (stats) {
            ready[id] = added
            evidence[id] = stats
          } else {
            unverified[id] = added
            // Preserve unresolved links for the mod owner. Projected hits are
            // diagnostic only and must never contribute to the verified count.
            const locations = unit.battle?.candidateLocations?.map(({ effect, missing, weapon }) =>
              ({ effect, missing, weapon: weapon.id }))
            const links = unit.battle?.candidateWeaponLinks?.map(({ original, candidate, weapon }) =>
              ({ original, candidate, weapon: weapon.id }))
            evidence[id] = { attackCommand: unit.combat.attackCommand, requiresOccupant: unit.battle?.requiresOccupant,
              ...(locations?.length && { locations }), ...(links?.length && { links }),
              unsupported: unit.battle?.unsupported ?? [], unresolved: unit.combat.unresolved ?? [] }
          }
        }
        const sum = counts => Object.values(counts).reduce((s, n) => s + n, 0)
        return { ready, unverified, evidence, count: sum(ready), possible: sum(ready) + sum(unverified) }
      })
      const improved = replies[1].count > replies[0].count &&
        replies[1].count * totals[0] > replies[0].count * totals[1]
      // The initial catalogue and target are identical in both worlds. An
      // unresolved type either hits in both or in neither. Minimise the two
      // differences independently, avoiding any assumption about other types.
      const difference = (groundCount, airCount) => [airCount - groundCount,
        airCount * totals[0] - groundCount * totals[1]]
      let [minGain, minShareNumerator] = difference(replies[0].count, replies[1].count)
      for (const [id, count] of Object.entries(replies[0].unverified)) {
        const [gain, share] = difference(count, replies[1].unverified[id] ?? 0)
        minGain += Math.min(0, gain)
        minShareNumerator += Math.min(0, share)
      }
      const robust = minGain > 0 && minShareNumerator > 0
      return { replies, improved, robust, minGain, minShareNumerator, totals }
    }
    const final = measure(600)
    const checkpoints = [360, 480].map(second => {
      const { replies, robust, minGain, minShareNumerator, totals } = measure(second)
      return { second, totals, verified: replies.map(reply => reply.ready), unverified: replies.map(reply => reply.unverified),
        robust, minGain, minShareNumerator }
    })
    result.direct = { target: target.id, ...final, checkpoints }
    // A favourable subset of resolved attacks alone cannot establish a
    // response when unresolved units could reverse either comparison.
    result.passed = passed && final.robust
  }
  return result
}

// A campaign can still be analysed across releases, but it cannot then
// establish that a single build passed the roster.
export function commonProductionInputs(rows) {
  assert.ok(rows.length)
  const first = rows[0].inputs
  for (const key of ['catalogueSha256', 'kernelSha256', 'galaxySha256', 'runnerSha256']) {
    assert.match(first[key], /^[a-f0-9]{64}$/u, 'Missing or malformed ' + key)
  }
  assert.ok(first.runtimeInputs && Object.keys(first.runtimeInputs).length, 'Missing Runtime dependencies')
  for (const digest of Object.values(first.runtimeInputs)) assert.match(digest, /^[a-f0-9]{64}$/u)
  for (const row of rows) assert.deepEqual(row.inputs, first, 'Different campaign inputs for ' + row.race)
  return first
}

// Individual runs can include different optional simulation ports. Verify
// each actual source set against the checkout before comparing common inputs.
export function verifyRoster(rows, expected, read = name => readFileSync(new URL('../' + name, import.meta.url))) {
  assert.ok(expected.length && expected.every(Boolean) && new Set(expected).size === expected.length)
  assert.deepEqual(rows.map(r => r.race).sort(), [...expected].sort(), 'Wrong production roster')
  const hash = data => createHash('sha256').update(data).digest('hex')
  const groups = new Map()
  const common = rows.map(({ race, inputs }) => {
    const { galaxyFiles, galaxySha256, ...rest } = inputs
    assert.ok(Array.isArray(galaxyFiles) && galaxyFiles.every(f =>
      /^(?:sim\/)?[A-Za-z0-9_]+\.galaxy$/u.test(f) || f === 'tactics/Upgrades.galaxy'))
    assert.deepEqual(galaxyFiles, [...new Set(galaxyFiles)].sort((a, b) => a.localeCompare(b)))
    const core = galaxyFiles.filter(f => !['sim/SimBuilderCall.galaxy', 'sim/SimProductionMorph.galaxy', 'sim/SimLanes.galaxy', 'sim/SimAddons.galaxy', 'sim/SimBuffs.galaxy'].includes(f))
    for (const f of ['Army.galaxy', 'Economy.galaxy', 'sim/SimProduction.galaxy']) assert.ok(core.includes(f), f)
    const sources = Object.fromEntries(galaxyFiles.map(f => [f, read(f).toString()]))
    assert.equal(hash(JSON.stringify(sources)), galaxySha256, 'Different Galaxy sources for ' + race)
    if (!groups.has(galaxySha256)) groups.set(galaxySha256, { galaxyFiles, races: [] })
    groups.get(galaxySha256).races.push(race)
    const coreHash = hash(JSON.stringify(Object.fromEntries(core.map(f => [f, sources[f]]))))
    return { race, inputs: { ...rest, galaxySha256: coreHash } }
  })
  const { galaxySha256: coreSha256, ...shared } = commonProductionInputs(common)
  assert.equal(shared.runnerSha256, hash(read('sim/runtime-map.ts')))
  assert.equal(shared.morphCatalogSha256, hash(read('sim/morph-catalog.mts')))
  if (shared.lanesSha256 !== undefined) assert.equal(shared.lanesSha256, hash(read('sim/production-lanes.ts')))
  if (shared.addonsSha256 !== undefined) assert.equal(shared.addonsSha256, hash(read('sim/production-addons.ts')))
  if (shared.localSha256 !== undefined) assert.equal(shared.localSha256, hash(read('sim/production-local.ts')))
  return { ...shared, coreSha256, sourceSets: Object.fromEntries(groups) }
}

export function checkProbe(trial, facts, target) {
  const { race, graph, status, missing, hypothetical } = trial
  assert.equal(status, 'unresolved')
  assert.ok(missing.length && new Set(missing).size === missing.length)
  for (const id of missing) {
    assert.ok(facts.missingRequirements?.some(row => row.requirement === id), 'Unknown missing requirement ' + id)
  }
  for (const row of hypothetical) {
    assert.equal(row.race, race)
    assert.deepEqual(row.graph, graph)
  }
  return { race, status, missing, passed: false, hypothetical: checkPair(hypothetical, facts, target) }
}

export function resolveAirTarget(catalog, selector) {
  const parts = selector.split('/')
  assert.ok(parts.length <= 2 && parts.every(Boolean), 'Expected ID or race/ID')
  const [race, id] = parts.length === 2 ? parts : [undefined, selector]
  const matches = Object.entries(catalog).filter(([key]) => !race || key === race)
    .flatMap(([, group]) => group.types ?? []).filter(t => t.id === id)
  assert.equal(matches.length, 1, 'Missing or ambiguous target ' + selector)
  return race ? { ...matches[0], id: selector } : matches[0]
}

// Same production orders, different visible target traits. This does not
// simulate additional contacts or imply that the army defeats those units.
export function checkTargetPanel(trials, facts, targets) {
  assert.ok(targets.length && new Set(targets.map(t => t.id)).size === targets.length, 'Expected distinct targets')
  const [first, ...others] = targets
  const result = checkPair(trials, facts, first)
  if (others.length) {
    result.additionalTargets = others.map(target => checkPair(trials, facts, target).direct)
    result.passed = result.passed && result.additionalTargets.every(t => t.robust)
  }
  return result
}

// Reconcile ready fighters against successful queue transactions. Receipts
// describe all outputs paid for, including units in progress and later losses.
// Pass the planned loss time and count separately when the drill is mandatory.
// The same campaign can be run without losses, so the report alone cannot prove intent.
export function checkSiteProduction(row, facts, expectedLoss) {
  const { research840: middle, researchExtended: end, recovery } = row
  const fullReceipt = expectedLoss !== undefined || Object.hasOwn(row, 'status')
  if (expectedLoss !== undefined) {
    assert.ok(recovery, 'Missing planned loss drill')
    assert.equal(recovery.second, expectedLoss.second, 'Loss time')
    assert.equal(recovery.removed.length, expectedLoss.count, 'Loss count')
  }
  const checkpoints = [...row.checkpoints, ...middle.checkpoints, ...end.checkpoints]
  assert.ok(Number.isSafeInteger(end.through) && end.through > 840 && end.through <= 1800 && end.through % 60 === 0)
  assert.deepEqual([row.checkpoints.length, middle.checkpoints.length], [10, 4])
  assert.deepEqual(checkpoints.map(p => p.second), Array.from({ length: end.through / 60 }, (_, i) => (i + 1) * 60))
  const types = new Map(facts.types.map(t => [t.id, t]))
  const queues = new Map(), alive = new Map(), seen = new Set()
  const fighterTypes = new Set(checkpoints.flatMap(p => Object.keys(p.army)))
  const paid = [0, 0], paidAA = [0, 0]
  const milestones = [], completions = []
  let aa = 0, firstAAOrder, firstReadyAA, restoredAA, restoredAt
  // Army supply from catalogue food, exact for half-supply units. A measurement only:
  // the verdict stays on fighter counts, so a heavier refilled army is visible, not credited.
  const foodOf = type => Math.max(0, -(types.get(type)?.food ?? 0))
  let armyFood = 0, beforeFood, restoredFoodAt
  const orders = [], events = []
  for (const [segment, from, through] of [[row, 0, 600], [middle, 600, 840], [end, 840, end.through]]) {
    assert.ok(Array.isArray(segment.orders), 'Missing site order history')
    for (const order of segment.orders) {
      const s = order.second
      assert.ok(Number.isSafeInteger(s) && s >= from && s <= through &&
        (segment !== end || s > from) && (segment === middle || s < through) &&
        s >= (orders.at(-1)?.second ?? 0), 'Order outside reporting window')
      if (types.get(order.type)?.combat?.hits) fighterTypes.add(order.type)
      orders.push(order)
    }
    for (const event of segment.events) {
      assert.ok(Number.isSafeInteger(event.second) && event.second > from && event.second <= through &&
        event.second >= (events.at(-1)?.second ?? 0))
      events.push(event)
    }
  }
  if (recovery) {
    assert.deepEqual(recovery.orders, orders.filter(o => o.second >= recovery.second))
    const point = checkpoints.find(p => p.second === recovery.second)
    assert.ok(point && recovery.removed.length > 0)
    if (fullReceipt || recovery.released !== undefined) {
      assert.deepEqual(recovery.before.bank, point.bank)
      assert.deepEqual(recovery.before.supply, point.supply)
      const released = recovery.removed.reduce((sum, u) => {
        // Supply is released per output, including split batches.
        assert.ok(Number.isSafeInteger(u.supply) && u.supply >= 0)
        return sum + u.supply
      }, 0)
      assert.equal(recovery.released, released)
      assert.ok(released <= point.supply[0])
      assert.deepEqual(recovery.after.supply, [point.supply[0] - released, point.supply[1]])
    }
  }
  let oi = 0, ei = 0, ci = 0
  for (let second = 0; second <= end.through; second++) {
    // A completion at t precedes the snapshot, losses and orders at t.
    while (events[ei]?.second === second) {
      const e = events[ei++]
      if (!fighterTypes.has(e.type)) continue
      assert.ok(Number.isSafeInteger(e.uid) && e.uid >= 0 && !seen.has(e.uid), 'Duplicate or invalid fighter')
      seen.add(e.uid)
      const queue = queues.get(e.maker), batch = queue?.[0]
      assert.ok(batch && batch.type === e.type, 'Unmatched completion ' + e.type)
      if (--batch.remaining === 0) queue.shift()
      alive.set(e.uid, batch)
      armyFood += foodOf(e.type)
      // Work already in the queue may finish before any new order.
      if (recovery && second > recovery.second && alive.size >= recovery.before.fighters) restoredAt ??= second
      if (recovery && second > recovery.second && armyFood >= beforeFood) restoredFoodAt ??= second
      if (batch.hits & 2) {
        aa++
        firstReadyAA ??= second
        if (recovery && second > recovery.second && aa >= recovery.before.aa) restoredAA ??= second
      }
      completions.push({ second, type: e.type, ordered: batch.second, uid: e.uid, antiAir: !!(batch.hits & 2) })
    }
    if (checkpoints[ci]?.second === second) {
      const point = checkpoints[ci++]
      const counts = Object.create(null), antiAir = Object.create(null)
      for (const unit of alive.values()) {
        counts[unit.type] = (counts[unit.type] ?? 0) + 1
        if (unit.hits & 2) antiAir[unit.type] = (antiAir[unit.type] ?? 0) + 1
      }
      assert.deepEqual([alive.size, aa], [point.fighters, point.aa])
      for (const id of new Set([...Object.keys(counts), ...Object.keys(point.army)]))
        assert.equal(counts[id] ?? 0, point.army[id] ?? 0, id)
      if ([360, 480, 600, 840, 1200, 1320, 1800].includes(second))
        milestones.push({ second, fighters: alive.size, aa, paid: [...paid], paidAA: [...paidAA],
          ready: readyUnitValue(counts, types), readyAA: readyUnitValue(antiAir, types) })
    }
    if (second === recovery?.second) {
      assert.deepEqual([alive.size, aa], [recovery.before.fighters, recovery.before.aa])
      beforeFood = armyFood
      for (const u of recovery.removed) {
        const lost = alive.get(u.uid)
        assert.ok(lost && lost.type === u.type && !!(lost.hits & 2) === u.antiAir, 'Unmatched loss')
        if (row.air) assert.ok(u.antiAir, 'Air drill must remove anti-air fighters')
        if (u.antiAir) aa--
        armyFood -= foodOf(u.type)
        alive.delete(u.uid)
      }
      assert.deepEqual([alive.size, aa], [recovery.after.fighters, recovery.after.aa])
    }
    const producers = new Set()
    while (orders[oi]?.second === second) {
      const o = orders[oi++], unit = types.get(o.type)
      assert.ok(unit && Number.isSafeInteger(o.uid) && o.uid >= 0 && !producers.has(o.uid), 'Ambiguous producer receipt')
      producers.add(o.uid)
      assert.ok(Number.isSafeInteger(o.count) && o.count > 0)
      assert.equal(o.hits, unit.combat?.hits ?? 0)
      // SimEco_QueueRecipe currently debits unit price times batch size.
      assert.deepEqual(o.paid, readyUnitValue({ [o.type]: o.count }, types), 'Queue debit ' + o.type)
      if (o.hits & 2) firstAAOrder ??= second
      for (const k of [0, 1]) {
        paid[k] += o.paid[k]
        if (o.hits & 2) paidAA[k] += o.paid[k]
      }
      if (!queues.has(o.uid)) queues.set(o.uid, [])
      queues.get(o.uid).push({ type: o.type, hits: o.hits, second, remaining: o.count })
    }
  }
  assert.deepEqual([oi, ei, ci], [orders.length, events.length, checkpoints.length])
  const pending = [...queues.values()].flat().reduce((n, o) => n + o.remaining, 0)
  assert.equal(completions.length + pending, orders.reduce((sum, o) => sum + o.count, 0))
  const result = { firstAAOrder, firstReadyAA, restoredAA, milestones, completions, pending }
  if (recovery) {
    const first = recovery.orders[0]?.second
    const firstAA = recovery.orders.find(o => o.hits & 2)?.second
    const missing = Math.max(0, recovery.before.fighters - alive.size)
    const missingAA = Math.max(0, recovery.before.aa - aa)
    // Older receipts can describe losses without reporting a verdict.
    const complete = fullReceipt || Object.hasOwn(recovery, 'passed')
    const expected = { firstOrder: first, firstAAOrder: firstAA, restored: !missing, restoredAA: !missingAA }
    for (const [key, value] of Object.entries(expected))
      if (complete || Object.hasOwn(recovery, key)) assert.equal(recovery[key], value, 'recovery.' + key)
    if (complete) {
      assert.equal(typeof row.air, 'boolean')
      // Receipts before 24.12.2026 were judged by the number of fighters.
      const whole = recovery.criterion === 'supply'
        ? supplyRestored(checkpoints.find(p => p.second === recovery.second).army, checkpoints.at(-1).army, facts.types, row.air)
        : !missing && (!row.air || !missingAA)
      const passed = first !== undefined && whole && (!row.air || firstAA !== undefined)
      assert.equal(recovery.passed, passed, 'recovery.passed')
      if (!passed) assert.notEqual(row.status, 'passed', 'Failed drill credited as passed')
    }
    result.recovery = { restoredAt, missing, missingAA,
      armySupply: [beforeFood, armyFood], missingSupply: Math.max(0, beforeFood - armyFood), restoredSupplyAt: restoredFoodAt }
  }
  return result
}

const dispatchKeys = ['unknown', 'specialist', 'airSupply', 'refill', 'airGas', 'groundShare', 'airSavings', 'mixed']
const workerKeys = ['unexamined', 'noSlot', 'full', 'unreachable', 'selected']
// The first measurement (fbeb2910) had one 'stock' reason; it is now split into minerals and gas.
const roomKeySets = [['noRecipe', 'stock', 'supply', 'reserved', 'funded'], ['noRecipe', 'minerals', 'gas', 'supply', 'reserved', 'funded']]
// The first bank measurement (74ff5cc0) did not split withFundedLine by the dispatcher's skip record.
const bankKeySets = [['open', 'high', 'highMinerals', 'highGas', 'withFundedLine', 'busy', 'unbuyable'],
  ['open', 'high', 'highMinerals', 'highGas', 'withFundedLine', 'busy', 'unbuyable', 'heldByShare', 'heldByOther']]

function checkReasonDeltas(counts, prior, keys, expected) {
  assert.ok(counts && Object.keys(counts).length === keys.length, 'Missing or unexpected reasons')
  let accounted = 0
  for (const key of keys) {
    const count = counts[key]
    assert.ok(Number.isSafeInteger(count) && count >= (prior?.[key] ?? 0), 'Invalid count for ' + key)
    accounted += count - (prior?.[key] ?? 0)
  }
  assert.equal(accounted, expected, 'Each observation needs one reason in the same minute')
}

// A site must actually deliver resources between two consecutive ready observations.
// This measures expansion and worker use, independently of combat and production acceptance.
export function checkSiteEconomy(report) {
  const { scenario, economySites: count, rows } = report
  assert.equal(scenario, 'SiteEconomyChain')
  const stock = report.mineralsPerPatch
  // A real map records its file and catalogue in place of the synthetic patch size. Its sites
  // differ in patches and stock, so each site is checked against its own first reading.
  const mapped = Object.hasOwn(report, 'map')
  if (mapped) {
    assert.ok(!Object.hasOwn(report, 'mineralsPerPatch') && !Object.hasOwn(report, 'terrainSha256'), 'A map has no synthetic terrain')
    assert.ok(/^[0-9a-f]{64}$/u.test(report.map.sha256) && /^[0-9a-f]{64}$/u.test(report.map.catalogSha256), 'Unidentified map')
    assert.ok(Number.isSafeInteger(count) && count >= 2, 'A map needs at least two sites')
  } else assert.ok([2, 3, 4].includes(count))
  const measuredStock = Object.hasOwn(report, 'mineralsPerPatch') || mapped
  if (measuredStock && !mapped) assert.ok(Number.isInteger(stock) && stock > 0 && stock <= 99999, 'Invalid patch size')
  assert.deepEqual(rows.map(r => r.air), [false, true])
  assert.ok(rows[0].race && rows[0].race === rows[1].race)
  const branches = rows.map(row => {
    assert.equal(row.researchExtended.through, 1800)
    assert.equal(row.checkpoints.length, 10)
    assert.equal(row.research840.checkpoints.length, 4)
    const samples = [...row.checkpoints, ...row.research840.checkpoints, ...row.researchExtended.checkpoints]
    const measured = samples.some(p => Object.hasOwn(p.expansion, 'dispatch'))
    const explained = samples.some(p => Object.hasOwn(p.expansion.dispatch ?? {}, 'reasons'))
    const workers = samples.some(p => Object.hasOwn(p.expansion, 'idleReasons'))
    // Idle producer-seconds with supply room, split by the best planned batch the line could queue.
    const lines = samples.some(p => Object.hasOwn(p.expansion, 'roomReasons'))
    const roomKeys = roomKeySets.find(keys => keys.length === Object.keys(samples.at(-1).expansion.roomReasons ?? {}).length) ?? roomKeySets[1]
    const room = Object.fromEntries(roomKeys.map(key => [key, 0]))
    const banked = samples.some(p => Object.hasOwn(p.expansion, 'bankSeconds'))
    const bankKeys = bankKeySets.find(keys => keys.length === Object.keys(samples.at(-1).expansion.bankSeconds ?? {}).length) ?? bankKeySets[1]
    const held = bankKeys.includes('heldByShare')
    const bank = Object.fromEntries(bankKeys.map(key => [key, 0]))
    let dispatch
    assert.equal(samples.length, 30)
    const sites = Array.from({ length: count }, () => ({ readyAt: null, incomeAt: null, delivered: [0, 0] }))
    const total = { workerSeconds: 0, idleWorkers: 0, emptyAtMax: 0, emptyAtTemporaryCap: 0, emptyWithRoom: 0 }
    let firstIdleBy = null, firstDepletionBy = null
    let blocked = 0, active = 0, idle = 0, concurrent = 0
    const milestones = []
    for (const [i, point] of samples.entries()) {
      const { second, income, economy, expansion: e } = point
      assert.equal(second, 60 * (i + 1))
      assert.equal(e.sites.length, count)
      const prior = samples[i - 1]?.expansion
      if (measured) {
        // The order pass may retry several recipes on the same producer. Count
        // the final outcome once, and reject impossible per-minute deltas.
        const q = e.dispatch
        assert.ok(q, 'Missing dispatch interval')
        const [open, considered, issued, refused] = ['open', 'considered', 'issued', 'refused'].map(key => {
          assert.ok(Number.isSafeInteger(q[key]))
          const change = q[key] - (prior?.dispatch[key] ?? 0)
          assert.ok(change >= 0)
          return change
        })
        assert.ok(considered <= open && issued + refused <= considered)
        dispatch = { open: q.open, held: q.open - q.considered, skipped: q.considered - q.issued - q.refused,
          refused: q.refused, issued: q.issued, unusedFraction: q.open ? (q.open - q.issued) / q.open : null }
        if (explained) {
          checkReasonDeltas(q.reasons, prior?.dispatch.reasons, dispatchKeys, considered - issued - refused)
          dispatch.reasons = { ...q.reasons }
        }
      }
      const sum = [0, 0]
      let mining = 0
      // Idle reasons cover the preceding minute. These counts describe only
      // its final instant, so a new vacancy cannot reclassify earlier idle time.
      const snapshot = { workers: e.workers, target: e.target, left: 0, patches: 0, slots: 0, assigned: 0, free: 0 }
      assert.equal(Object.hasOwn(e, 'workers'), measuredStock)
      assert.equal(Object.hasOwn(e, 'target'), measuredStock)
      if (measuredStock) {
        assert.ok(workers && [e.workers, e.target].every(n => Number.isSafeInteger(n) && n >= 0))
        if (e.idleWorkers > total.idleWorkers) firstIdleBy ??= second
      }
      for (const [index, { ready, delivered }] of e.sites.entries()) {
        assert.equal(Object.hasOwn(e.sites[index], 'minerals'), measuredStock, 'Mixed mineral coverage')
        if (measuredStock) {
          const m = e.sites[index].minerals
          const last = prior?.sites[index].minerals
          // Each synthetic site has eight patches. The isolated debris node
          // is outside the sites. Cargo in transit is mined but not delivered.
          // A map site keeps the stock and patch count of its first reading.
          if (mapped) {
            sites[index].initial ??= m.initial
            sites[index].patches ??= m.patches
            assert.ok(Number.isSafeInteger(m.initial) && m.initial >= 0 && m.initial === sites[index].initial, 'Map site stock changed')
          } else assert.equal(m.initial, 8 * stock)
          for (const key of ['left', 'patches', 'slots', 'assigned', 'free']) {
            assert.ok(Number.isSafeInteger(m[key]) && m[key] >= 0, 'Invalid mineral ' + key)
            snapshot[key] += m[key]
          }
          assert.ok(m.left <= (last?.left ?? m.initial) && m.left + delivered[0] <= m.initial)
          assert.ok(m.patches <= (last?.patches ?? (mapped ? sites[index].patches : 8)) && m.patches <= m.left &&
            (mapped || m.left <= m.patches * stock))
          assert.ok(m.free <= m.slots && m.slots - m.free <= m.assigned)
          if (!ready || !m.patches) assert.equal(m.slots + m.assigned + m.free, 0)
          if (m.patches < (mapped ? sites[index].patches : 8)) firstDepletionBy ??= second
        }
        assert.equal(typeof ready, 'boolean')
        assert.equal(delivered.length, 2)
        const site = sites[index]
        if (ready) site.readyAt ??= second
        let increased = false
        for (const k of [0, 1]) {
          assert.ok(Number.isSafeInteger(delivered[k]) && delivered[k] >= site.delivered[k])
          if (delivered[k] > site.delivered[k]) increased = true
          sum[k] += delivered[k]
        }
        if (ready && prior?.sites[index].ready && increased) {
          site.incomeAt ??= second
          mining++
        }
        site.delivered = delivered
      }
      assert.deepEqual(sum, income)
      concurrent = Math.max(concurrent, mining)
      if (workers) checkReasonDeltas(e.idleReasons, prior?.idleReasons, workerKeys, e.idleWorkers - total.idleWorkers)
      const seconds = e.workerSeconds - total.workerSeconds
      assert.ok(e.idleWorkers - total.idleWorkers <= seconds)
      for (const key of Object.keys(total)) {
        assert.ok(Number.isSafeInteger(e[key]) && e[key] >= total[key])
        total[key] = e[key]
      }
      assert.ok(Number.isSafeInteger(point.active) && point.active >= active)
      assert.ok(Number.isSafeInteger(point.idle) && point.idle >= idle && point.idle - idle <= point.active - active)
      active = point.active
      idle = point.idle
      assert.equal(e.emptyAtMax + e.emptyAtTemporaryCap + e.emptyWithRoom, idle)
      assert.equal(Object.hasOwn(e, 'roomReasons'), lines, 'Mixed line coverage')
      if (lines) {
        assert.deepEqual(Object.keys(e.roomReasons), roomKeys)
        for (const key of roomKeys) {
          assert.ok(Number.isSafeInteger(e.roomReasons[key]) && e.roomReasons[key] >= room[key], 'Invalid room reason ' + key)
          room[key] = e.roomReasons[key]
        }
        assert.equal(roomKeys.reduce((sum, key) => sum + room[key], 0), e.emptyWithRoom, 'Room reasons must cover the idle time with room')
      }
      assert.equal(Object.hasOwn(e, 'bankSeconds'), banked, 'Mixed bank coverage')
      if (banked) {
        assert.deepEqual(Object.keys(e.bankSeconds), bankKeys)
        const change = Object.fromEntries(bankKeys.map(key => {
          assert.ok(Number.isSafeInteger(e.bankSeconds[key]) && e.bankSeconds[key] >= bank[key], 'Invalid bank count ' + key)
          return [key, e.bankSeconds[key] - bank[key]]
        }))
        assert.ok(change.open <= 60 && change.high <= change.open)
        assert.ok(change.highMinerals <= change.high && change.highGas <= change.high && change.highMinerals + change.highGas >= change.high)
        assert.equal(change.withFundedLine + change.busy + change.unbuyable, change.high)
        if (held) assert.ok(change.heldByShare + change.heldByOther <= change.withFundedLine, 'Held bank exceeds the excess bank')
        Object.assign(bank, e.bankSeconds)
      }
      assert.ok(Number.isSafeInteger(economy.workerSupplyBlocked) &&
        economy.workerSupplyBlocked >= blocked && economy.workerSupplyBlocked - blocked <= 60)
      blocked = economy.workerSupplyBlocked
      if ([360, 480, 600, 1200, 1800].includes(second)) milestones.push({ second, income, bank: point.bank,
        supply: point.supply, halls: economy.halls, mining, limit: e.limit, active, idle, blocked, ...total,
        ...(measuredStock && { minerals: snapshot }), ...(measured && { dispatch }), ...(workers && { idleReasons: e.idleReasons }),
        ...(lines && { roomReasons: { ...room } }), ...(banked && { bankSeconds: { ...bank } }) })
    }
    assert.ok(total.workerSeconds > 0)
    // Plan stage 2: funded idle time of suitable lines below 15 percent. The base is producer
    // time not held by the supply cap; reserved stock is reported apart, not counted as funded.
    const open = active - total.emptyAtMax - total.emptyAtTemporaryCap
    const lineIdle = lines && { ...room, open, fundedFraction: open > 0 ? room.funded / open : 0,
      reservedFraction: open > 0 ? room.reserved / open : 0, belowLineTarget: room.funded * 100 < 15 * open }
    // Plan stage 2: an excess bank under 10 percent of the time while spending is available.
    // Only seconds below the supply cap with a funded idle line count against the target.
    const bankIdle = banked && { ...bank, excessFraction: bank.open ? bank.withFundedLine / bank.open : 0,
      busyFraction: bank.open ? bank.busy / bank.open : 0, unbuyableFraction: bank.open ? bank.unbuyable / bank.open : 0, belowBankTarget: bank.withFundedLine * 100 < 10 * bank.open,
      // Seconds the dispatcher itself passed over a funded option are held by its composition rules,
      // not idle money; the rest is the free excess bank. The old verdict above is kept unchanged.
      ...(held && { shareFraction: bank.open ? bank.heldByShare / bank.open : 0, otherHeldFraction: bank.open ? bank.heldByOther / bank.open : 0,
        freeExcessFraction: bank.open ? (bank.withFundedLine - bank.heldByShare - bank.heldByOther) / bank.open : 0,
        belowFreeBankTarget: (bank.withFundedLine - bank.heldByShare - bank.heldByOther) * 100 < 10 * bank.open }) }
    return { air: row.air, concurrent, sites, milestones, ...(lines && { lineIdle }), ...(banked && { bankIdle }), ...(measuredStock && { firstIdleBy, firstDepletionBy }), ...(measured && { dispatch }),
      ...(workers && { idleReasons: samples.at(-1).expansion.idleReasons }), workerIdleFraction: total.idleWorkers / total.workerSeconds,
      workerBlockedFraction: blocked / 1800, belowIdleTarget: total.idleWorkers * 100 < 3 * total.workerSeconds,
      belowBlockTarget: blocked * 100 < 3 * 1800,
      // On a map with many free sites only the number mined at once is meaningful.
      ...(!mapped && { allSitesMining: concurrent === count }) }
  })
  assert.equal(Boolean(branches[0].dispatch), Boolean(branches[1].dispatch), 'Mixed dispatch coverage')
  assert.equal(Boolean(branches[0].dispatch?.reasons), Boolean(branches[1].dispatch?.reasons), 'Mixed dispatch reasons')
  assert.equal(Boolean(branches[0].idleReasons), Boolean(branches[1].idleReasons), 'Mixed idle coverage')
  assert.equal(Boolean(branches[0].lineIdle), Boolean(branches[1].lineIdle), 'Mixed line coverage between branches')
  assert.equal(Boolean(branches[0].bankIdle), Boolean(branches[1].bankIdle), 'Mixed bank coverage between branches')
  return { race: rows[0].race, count, branches }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [output, ...args] = process.argv.slice(2)
  const files = args.filter(s => !s.startsWith('--'))
  const catalogues = new Map()
  const conditional = args.includes('--conditional')
  const ranked = args.includes('--ranked-research')
  const uniform = args.includes('--uniform')
  const expansion = args.includes('--require-yard-expansion')
  if (expansion) assert.ok(!conditional && args.some(s => s.startsWith('--catalog=')), 'Expansion requires a production catalogue')
  const roster = args.find(s => s.startsWith('--roster='))?.slice(9).split(',')
  if (roster) assert.ok(!conditional && !uniform && args.filter(s => s.startsWith('--roster=')).length === 1)
  const targetIds = []
  for (const arg of args.filter(s => s.startsWith('--'))) {
    if (['--conditional', '--ranked-research', '--uniform', '--require-yard-expansion'].includes(arg) || arg.startsWith('--roster=')) continue
    if (arg.startsWith('--target=')) { targetIds.push(arg.slice(9)); continue }
    assert.ok(arg.startsWith('--catalog='))
    const bytes = readFileSync(arg.slice(10))
    catalogues.set(createHash('sha256').update(bytes).digest('hex'), JSON.parse(bytes))
  }
  assert.ok(catalogues.size ? targetIds.length && targetIds.every(Boolean) : !targetIds.length,
    'Supply both --target=ID and --catalog=FILE')
  if (conditional) assert.equal(targetIds.length, 1, 'A conditional probe requires one target')
  if (ranked) assert.ok(!conditional && catalogues.size, 'Ranked research requires its catalogue')
  assert.ok(output && files.length, 'Usage: production-checkpoints.mjs OUT.json RUN.json ...')
  const rows = []
  const referenceTargets = new Map()
  for (const file of files) {
    const bytes = readFileSync(file)
    const { scenario, rows: trials, ...inputs } = JSON.parse(bytes)
    assert.equal(scenario, conditional ? 'ProductionRequirementProbe' : ranked ? 'RankedProduction600' : 'Production600')
    for (const trial of trials) {
      for (const run of conditional ? trial.hypothetical : [trial]) {
        assert.equal(run.studyPeriod, inputs.studyPeriod, 'Study period differs from report')
        assert.equal(Array.isArray(run.rankedStudies), ranked, 'Missing ranked research timeline or mixed research mode')
      }
    }
    if (ranked) assert.ok(inputs.galaxyFiles?.includes('tactics/Upgrades.galaxy'), 'Missing ranked Galaxy controller')
    if (conditional) assert.ok(catalogues.size && trials.length === 1, 'A probe needs its source catalogue and one race')
    for (const race of new Set(trials.map(t => t.race))) {
      assert.ok(!rows.some(row => row.race === race), 'Duplicate pair ' + race)
      const catalog = catalogues.get(inputs.catalogueSha256)
      if (roster) {
        assert.ok(catalog?.$catalog?.races?.[race] && targetIds.length)
        // Rebuild the eligible set from the sealed catalogue. Matching two
        // equally truncated branches is insufficient evidence of a free choice.
        if (ranked) {
          const { projectProduction, addStudy } = await import('./runtime-map.ts')
          const expected = projectProduction(catalog[race], true)
          const graph = catalog.$catalog.races[race].packageGraphSha256
          addStudy(expected, catalog.$catalog.graphs[graph].requirements, Infinity)
          for (const trial of trials.filter(t => t.race === race)) {
            assert.deepEqual(trial.researchCandidates, expected.studies, 'Incomplete ranked research choices for ' + race)
          }
        }
        for (const trial of trials.filter(t => t.race === race)) {
          assert.deepEqual(trial.graph, catalog.$catalog.races[race], 'Wrong dependency graph for ' + race)
          if (!conditional && trial.completed) {
            assert.ok(Number.isSafeInteger(trial.studyLab) && catalog[race].studies?.length,
              'Missing managed research evidence for ' + race)
          }
        }
      }
      const targets = targetIds.map(targetId => {
        assert.ok(catalog?.[race], 'Missing matching catalogue for ' + race)
        const target = resolveAirTarget(catalog, targetId)
        const traits = { flies: target.combat?.flies, structure: target.structure, attributes: target.battle?.attributes }
        if (!referenceTargets.has(targetId)) referenceTargets.set(targetId, traits)
        assert.deepEqual(traits, referenceTargets.get(targetId), 'Different target traits across catalogues')
        return target
      })
      const pair = trials.filter(t => t.race === race)
      rows.push({ file, sha256: createHash('sha256').update(bytes).digest('hex'), inputs,
        ...(expansion && { expansion: pair.map(t => ({ air: t.air, ...checkYardExpansion(t, catalog[race]) })) }),
        ...(conditional ? checkProbe(trials[0], catalog[race], targets[0]) :
          targets.length ? checkTargetPanel(pair, catalog[race], targets) : checkPair(pair)) })
    }
  }
  assert.ok(rows.length)
  const common = roster ? verifyRoster(rows, roster) : uniform ? commonProductionInputs(rows) : undefined
  if (roster) {
    for (const [file, digest] of Object.entries(common.runtimeInputs)) {
      assert.ok(/^(?:multiverse|modkit-extensions-blizzard)\/[\w./-]+$/u.test(file) && !file.includes('..'))
      assert.equal(createHash('sha256').update(readFileSync(join(MODKIT_ROOT, file))).digest('hex'), digest, file)
    }
    assert.equal(createHash('sha256').update(readFileSync(process.env.MULTIVERSE_KERNEL_WASM)).digest('hex'), common.kernelSha256)
  }
  writeFileSync(output, JSON.stringify({ common, rows }, null, 2) + '\n', { flag: 'wx' })
  if (rows.some(row => !row.passed)) process.exitCode = 1
}
