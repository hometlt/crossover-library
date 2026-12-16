// Decision only: the Galaxy waypoint and threat tests with an injected map and observations.
import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { galaxyFunction } from './galaxy-function.mjs'

const source = name => readFileSync(new URL('../tactics/' + name + '.galaxy', import.meta.url), 'utf8')
const drops = source('Drops')
const route = [
  galaxyFunction(source('Raids'), 'libCCAI_gf_KnownThreatLegClear'),
  galaxyFunction(drops, 'libCCAI_dr_AirLeg'),
  // The scalar adapter does not know point signatures. Preserve integer division in Galaxy.
  galaxyFunction(drops.replace('point libCCAI_dr_AirWaypoint(', 'int libCCAI_dr_AirWaypoint(')
    .replace('point from, point target', 'int from, int target'), 'libCCAI_dr_AirWaypoint')
    .replace('IntToFixed(i / 2)', 'IntToFixed(Math.trunc(i / 2))'),
  galaxyFunction(drops.replace('point from, fixed tx', 'int from, fixed tx'), 'libCCAI_dr_AirRoute')
].join('\n')

for (const reverse of [false, true]) test('drop route and cancellation, reverse=' + reverse, () => {
  const from = { x: reverse ? 90 : 10, y: 50 }
  const tx = 100 - from.x
  const state = {
    Point: (x, y) => ({ x, y }), PointGetX: p => p.x, PointGetY: p => p.y,
    MinF: Math.min, MaxF: Math.max, IntToFixed: Number,
    RegionPlayableMap: () => 100, RegionContainsPoint: (max, p) => p.x >= 0 && p.y >= 0 && p.x <= max && p.y <= max,
    libCCAI_port_Distance: (x, y, a, b) => Math.hypot(x - a, y - b),
    libCCAI_port_TypeFight: (type, plane) => type === plane ? 50 : 0,
    libCCAI_port_ThreatReach: () => 6,
    libCCAI_KnownCount: [0], libCCAI_KnownType: [1, 1, 1, 1, 1],
    libCCAI_KnownX: Array(5).fill(50), libCCAI_KnownY: [50, 66, 34, 78, 22],
    libCCAI_dr_Via: [], libCCAI_dr_ViaX: [], libCCAI_dr_ViaY: []
  }
  const select = runInNewContext(route + '\nlibCCAI_dr_AirRoute', state)
  for (const [known, allowed, via] of [[0, true, false], [1, true, true], [3, true, true], [5, false, false], [0, true, false]]) {
    state.libCCAI_KnownCount[0] = known
    assert.equal(select(0, from, tx, 50), allowed, 'contacts=' + known)
    assert.equal(state.libCCAI_dr_Via[0], via)
    if (via) {
      assert.equal(state.libCCAI_dr_ViaX[0], 50)
      assert.equal(Math.abs(state.libCCAI_dr_ViaY[0] - 50), known === 1 ? 16 : 28)
    }
  }
  // At reach 8 plus the Galaxy clearance, the slanted outer legs also
  // cross the two inner guards even though the waypoint itself is clear.
  state.libCCAI_KnownCount[0] = 3
  state.libCCAI_port_ThreatReach = () => 8
  assert.equal(select(0, from, tx, 50), false)
  assert.equal(state.libCCAI_dr_Via[0], false)
  state.libCCAI_KnownCount[0] = 5
  state.libCCAI_KnownType.fill(0)
  assert.ok(select(0, from, tx, 50))
  assert.equal(state.libCCAI_dr_Via[0], false, 'ground-only contacts do not close an air corridor')
})
