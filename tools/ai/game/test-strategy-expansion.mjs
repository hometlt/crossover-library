import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { galaxyFunction } from './galaxy-function.mjs'

const army = readFileSync(new URL('../Army.galaxy', import.meta.url), 'utf8')
const code = ['ArmyRally', 'SiteBans'].map(name => galaxyFunction(army, 'libCCAI_gf_' + name)).join('\n')
function bans() {
  const s = { clock: 0, start: null, hazard: false }
  const state = {
    libCCAI_port_Time: () => s.clock,
    libCCAI_port_StartExists: i => i === 2 && s.start !== null,
    libCCAI_port_StartX: () => s.start, libCCAI_port_StartY: () => 40,
    libCCAI_port_Distance: (a,b,c,d) => Math.hypot(a-c,b-d),
    libCCAI_gf_AreaAt: () => 1, libCCAI_gf_RouteFind: () => 1,
    libCCAI_port_Ground: () => 0, libCCAI_port_GroundAround: () => 0,
    libCCAI_port_TypeDropOff: () => false, libCCAI_port_TypeAttacks: () => true,
    libCCAI_gf_Detour: () => s.hazard, libCCAI_SiteCount: 2,
    libCCAI_SiteX: [60, 85], libCCAI_SiteY: [40, 24],
    libCCAI_SiteOwner: [2, 0], libCCAI_SiteValid: [true, true],
    libCCAI_EcoHome: [0, 1], libCCAI_BanAt: [0, 0], libCCAI_KnownCount: [0, 0],
    libCCAI_ArmyRallySet: [], libCCAI_ArmyRallyX: [], libCCAI_ArmyRallyY: [],
    libCCAI_ArmyStartCleared: [], libCCAI_ArmyEnemyX: [], libCCAI_ArmyEnemyY: [],
    libCCAI_ArmyHasStart: [], libCCAI_EcoSiteBan: [], libCCAI_EcoArmyFirst: [false, true],
    libCCAI_KnownType: [], libCCAI_KnownX: [], libCCAI_KnownY: []
  }
  const api = runInNewContext(code + '\n;[libCCAI_gf_ArmyRally,libCCAI_gf_SiteBans]', state)
  return { s, state, check() {
    s.clock += 11
    api[0](1, 60, 40)
    api[1](1)
    return state.libCCAI_EcoSiteBan[65]
  } }
}

test('a fallback rally at our own base cannot ban a neighbouring expansion', () => {
  const { s, check } = bans()
  assert.equal(check(), false)
  s.start = 90
  assert.equal(check(), true)
  s.start = 62
  assert.equal(check(), false)
  s.start = 10
  assert.equal(check(), false)
})

test('without a start, known defenders and dangerous approaches still block expansion', () => {
  const { s, state, check } = bans()
  s.hazard = true
  assert.equal(check(), true)
  s.hazard = false
  state.libCCAI_KnownCount[1] = 1
  state.libCCAI_KnownType[64] = 3
  state.libCCAI_KnownX[64] = 85
  state.libCCAI_KnownY[64] = 24
  assert.equal(check(), true)
  state.libCCAI_KnownCount[1] = 0
  assert.equal(check(), false)
})
