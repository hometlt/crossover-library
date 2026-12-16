import assert from 'node:assert/strict'
import './sc2-env.mjs'
import { Sc2Api } from '../../../crossover-tiberium/tools/sc2api/sc2api.mjs'

// Exercise the existing startup request builder without launching a game/client.
for (const disableFog of [undefined, true, false]) {
  const api = new Sc2Api()
  const sent = []
  api.request = async request => {
    sent.push(request)
    if (request.createGame) return { createGame: {} }
    if (request.joinGame) return { joinGame: { playerId: 1 } }
    if (request.gameInfo) return { gameInfo: {} }
    if (request.data) return { data: {} }
    throw new Error('Unexpected startup request')
  }
  const options = { realtime: false, cameraWidth: 36 }
  if (disableFog !== undefined) options.disableFog = disableFog
  await api.start('fog-startup-fixture.SC2Map', options)
  assert.equal(sent[0].createGame.disableFog, disableFog ?? true)
  assert.equal(sent[0].createGame.realtime, false)
  assert.equal(sent[1].joinGame.options.featureLayer.width, 36)
  assert.equal(sent[1].joinGame.options.raw, true)
}
for (const disableFog of ['false', 0, null]) {
  const api = new Sc2Api()
  let requested = false
  api.request = async () => { requested = true; throw new Error('Must reject before transport') }
  await assert.rejects(() => api.start('fog-startup-fixture.SC2Map', { disableFog }), TypeError)
  assert.equal(requested, false)
}
console.log('SC2 API startup fog: default/true/false and3 invalid inputs PASS; camera/realtime/raw retained')
