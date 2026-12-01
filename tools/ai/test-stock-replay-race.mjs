import assert from 'node:assert/strict'
import { checkedReplayPlayer } from './game/tech-coverage.mjs'
import { verifiedMatchReplay } from './game/port-check-lib.mjs'

const cases = [['Terran', 'Терраны'], ['Zerg', 'Зерги'], ['Protoss', 'Протоссы']]
const engineVersion = { dataBuild: 98310, baseBuild: 98310 }
const header = { version: { build: 98310, baseBuild: 98310 }, elapsedGameLoops: 3200 }
const run = { replay: 'stock-replay-race-fixture.SC2Replay', loop: header.elapsedGameLoops }
const trackerEvents = [
  { event: 'PlayerSetup', playerId: 1, slotId: 0, gameloop: 0 },
  { event: 'PlayerSetup', playerId: 2, slotId: 1, gameloop: 0 },
  { event: 'UnitBorn', controlPlayerId: 1, unitTypeName: 'CommandCenter', gameloop: 0 },
  {
    event: 'PlayerStats', playerId: 2, gameloop: 1,
    stats: { mineralsUsedCurrentArmy: 0, vespeneUsedCurrentArmy: 0 },
  },
  {
    event: 'PlayerStats', playerId: 2, gameloop: 1000,
    stats: { mineralsUsedCurrentArmy: 150, vespeneUsedCurrentArmy: 25 },
  },
]
function replay(ownRace, opponentRace) {
  return {
    header, trackerEvents,
    details: {
      players: [
        { race: ownRace, control: 3, result: 1, workingSetSlotId: 0 },
        { race: opponentRace, control: 3, result: 2, workingSetSlotId: 1 },
      ],
    },
  }
}

function expected(ownRace, opponentRace) {
  return { ...engineVersion, loop: run.loop, outcome: 'victory', ownRace, opponentRace }
}

for (const [index, [race, localized]] of cases.entries()) {
  const [other, otherLocalized] = cases[(index + 1) % cases.length]
  for (const [first, second] of [[race, other], [localized, otherLocalized]]) {
    const decoded = replay(first, second)
    assert.equal(verifiedMatchReplay(decoded, expected(race, other)).opponentRace, second)
    const player = checkedReplayPlayer(decoded, run, { engineVersion, faction: race }, 1)
    assert.equal(player.lobbyRace, first)
    assert.throws(() => checkedReplayPlayer(decoded, run, { engineVersion, faction: other }, 1), /race disagrees/u)
    assert.match(verifiedMatchReplay(decoded, expected(other, other)).error, /races disagree/u)
    assert.match(verifiedMatchReplay(decoded, expected(race, race)).error, /races disagree/u)
  }
}

const custom = replay('Void Forces', 'Протоссы')
assert.match(verifiedMatchReplay(custom, expected('Terran', 'Protoss')).error, /races disagree/u)
assert.equal(verifiedMatchReplay(custom, {
  ...expected(undefined, 'Protoss'), ownStartingMarkers: ['CommandCenter'],
}).ownRace, 'Void Forces')
assert.match(verifiedMatchReplay(custom, {
  ...expected(undefined, 'Protoss'), ownStartingMarkers: ['Nexus'],
}).error, /starting unit/u)
console.log('Stock replay race checks passed')
