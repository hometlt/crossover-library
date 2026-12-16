// Exercises start with a stubbed transport and launch validation; launches no client.
import assert from 'node:assert/strict'
import './sc2-env.mjs'
import { Sc2Api } from '../../../crossover-tiberium/tools/sc2api/sc2api.mjs'
function fixture(onRequest) {
  const api = new Sc2Api()
  const requests = []
  api.request = async request => {
    requests.push(request); onRequest?.(request)
    if (request.createGame) return { createGame: {} }
    if (request.joinGame) return { joinGame: { playerId: 3 } }
    if (request.gameInfo) return { gameInfo: { mapName: 'fixture' } }
    if (request.data) return { data: { units: [{ name: 'Probe', unitId: 84 }], abilities: [], buffs: [] } }
    throw new Error('Unexpected request')
  }
  return { api, requests }
}
let cases = 0
{
  const { api, requests } = fixture()
  await api.start('C:/fixture.SC2Map')
  assert.deepEqual(requests[0].createGame.playerSetup, [{ type: 'Participant', race: 'Terran' }, { type: 'Computer', race: 'Terran', difficulty: 'VeryEasy' }])
  assert.equal(requests[0].createGame.disableFog, true)
  assert.equal('randomSeed' in requests[0].createGame, false)
  assert.equal(requests[1].joinGame.race, 'Terran')
  assert.equal('observedPlayerId' in requests[1].joinGame, false)
  assert.equal(api.catalog.units.get('Probe'), 84)
  cases++
}
{
  const players = [{ race: 'Terran' }, { race: 'Zerg', difficulty: 'CheatInsane' }]
  const { api, requests } = fixture(request => { if (request.createGame) players[1].race = 'Protoss' })
  await api.start('C:/fixture.SC2Map', { computerPlayers: players, observedPlayerId: 2, disableFog: false })
  assert.deepEqual(requests[0].createGame.playerSetup, [{ type: 'Computer', race: 'Terran', difficulty: 'VeryEasy' }, { type: 'Computer', race: 'Zerg', difficulty: 'CheatInsane' }, { type: 'Observer' }])
  assert.equal(requests[0].createGame.disableFog, false)
  assert.equal(requests[1].joinGame.observedPlayerId, 2)
  assert.equal('race' in requests[1].joinGame, false)
  assert.equal(api.observedPlayerId, 2)
  cases++
}
{
  const { api, requests } = fixture()
  await api.start('C:/fixture.SC2Map', { computerPlayers: Array.from({length:15}, () => ({ race: 'Random' })), observedPlayerId: 15 })
  assert.equal(requests[0].createGame.playerSetup.length, 16)
  cases++
}
for (const options of [
  { observedPlayerId: 1 }, { computerPlayers: [{ race: 'Terran' }] },
  { computerPlayers: [], observedPlayerId: 1 },
  { computerPlayers: Array(1), observedPlayerId: 1 },
  { computerPlayers: Array.from({length:16}, () => ({ race: 'Terran' })), observedPlayerId: 1 },
  ...[0,2,1.5,NaN].map(observedPlayerId => ({ computerPlayers: [{ race:'Terran' }], observedPlayerId })),
  ...[null,[],{race:'Unknown'},{race:'Terran',difficulty:'Brutal'},{race:'Terran',unexpected:true}].map(player => ({computerPlayers:[player],observedPlayerId:1}))
]) {
  const { api, requests } = fixture()
  await assert.rejects(api.start('C:/fixture.SC2Map', options), TypeError)
  assert.equal(requests.length, 0)
  cases++
}
for (const randomSeed of [0, 1, 0xffffffff]) {
  const { api, requests } = fixture()
  await api.start('C:/fixture.SC2Map', { randomSeed })
  assert.equal(requests[0].createGame.randomSeed, randomSeed)
  cases++
}
for (const randomSeed of [-1, 0x100000000, 1.5, NaN, Infinity, '1', null]) {
  const { api, requests } = fixture()
  await assert.rejects(api.start('C:/fixture.SC2Map', { randomSeed }), RangeError)
  assert.equal(requests.length, 0)
  cases++
}
for (const startupTimeoutMs of [0, 999, 600001, -1, 1.5, NaN, Infinity, '300000', null, true]) {
  await assert.rejects(Sc2Api.launch({ startupTimeoutMs }), TypeError)
  cases++
}
console.log(`${cases} observer/start protocol and validation cases passed; no game launched`)
