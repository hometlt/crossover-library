import assert from 'node:assert/strict'
import { checkedReplayPlayer } from './game/tech-coverage.mjs'
import { verifiedMatchReplay } from './game/port-check-lib.mjs'
import { addViseExecutionProof, verifyViseExecutionMap, VISE_EXECUTION_CATALOG, VISE_EXECUTION_UPGRADE } from './game/vise-execution.mjs'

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

const plainScript = 'void InitMap() {\n}'
const instrumentedScript = addViseExecutionProof(plainScript)
verifyViseExecutionMap(instrumentedScript, VISE_EXECUTION_CATALOG)
assert.throws(() => verifyViseExecutionMap(plainScript, VISE_EXECUTION_CATALOG), /missing the ViseAI execution trigger/u)
assert.throws(() => verifyViseExecutionMap(instrumentedScript, ''), /missing the inert ViseAI execution upgrade/u)
assert.throws(() => verifyViseExecutionMap(instrumentedScript.replace('EcoWorkers[1] <= 0', 'EcoWorkers[2] <= 0'),
  VISE_EXECUTION_CATALOG), /missing the ViseAI execution trigger/u)
assert.throws(() => verifyViseExecutionMap(instrumentedScript + `\n// ${VISE_EXECUTION_UPGRADE}`, VISE_EXECUTION_CATALOG), /Unexpected use/u)

const marker = { event: 'Upgrade', upgradeTypeName: VISE_EXECUTION_UPGRADE, playerId: 1, gameloop: 32 }
const executionExpected = { ...expected('Terran', 'Protoss'), requireViseExecution: true }
const markedReplay = events => ({ ...replay('Terran', 'Protoss'), trackerEvents: [...trackerEvents, ...events] })
assert.equal(verifiedMatchReplay(markedReplay([marker]), executionExpected).viseExecutionLoop, 32)
const evidence = verifiedMatchReplay(replay('Terran', 'Protoss'), expected('Terran', 'Protoss'))
assert.equal(evidence.opponentStartingArmy, 0)
assert.equal(evidence.opponentPeakArmy, 175)
assert.deepEqual(evidence.opponentDevelopment, { baselineLoop: 1, firstGrowthLoop: 1000, peakLoop: 1000 })
const growthSample = trackerEvents.at(-1)
for (const sample of [{ ...growthSample, gameloop: 1 },
  { ...growthSample, gameloop: run.loop + 1 }, { ...growthSample, playerId: 1 }]) {
  const invalid = { ...replay('Terran', 'Protoss'), trackerEvents: [...trackerEvents.slice(0, -1), sample] }
  assert.match(verifiedMatchReplay(invalid, expected('Terran', 'Protoss')).error, /larger army/u)
}
for (const events of [[], [marker, marker], [{ ...marker, playerId: 2 }], [{ ...marker, gameloop: 0 }],
  [{ ...marker, gameloop: run.loop + 1 }]]) {
  assert.match(verifiedMatchReplay(markedReplay(events), executionExpected).error, /unique ViseAI execution marker/u)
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

const reordered = replay('Void Forces', 'Протоссы')
reordered.details.players.reverse()
const customExpected = { ...expected(undefined, 'Protoss'), ownStartingMarkers: ['CommandCenter'] }
const reorderedResult = verifiedMatchReplay(reordered, customExpected)
assert.equal(reorderedResult.ownRace, 'Void Forces')
assert.deepEqual(reorderedResult.playerSlots, [
  { playerId: 1, slotId: 0, source: 'working-set-slot' },
  { playerId: 2, slotId: 1, source: 'working-set-slot' },
])
assert.match(verifiedMatchReplay(reordered, { ...customExpected, outcome: 'defeat' }).error, /result disagrees/u)

const mirror = replay('Terran', 'Terran')
mirror.details.players.reverse()
assert.equal(verifiedMatchReplay(mirror, expected('Terran', 'Terran')).ownRace, 'Terran')
assert.match(verifiedMatchReplay(mirror, { ...expected('Terran', 'Terran'), outcome: 'defeat' }).error, /result disagrees/u)

const repeatedComputerSlot = replay('Void Forces', 'Протоссы')
repeatedComputerSlot.details.players[1].workingSetSlotId = 0
const repeatedSlotResult = verifiedMatchReplay(repeatedComputerSlot, customExpected)
assert.equal(repeatedSlotResult.ownRace, 'Void Forces')
assert.ok(repeatedSlotResult.playerSlots.every(({ source }) => source === 'details-order'))

const inconsistent = replay('Terran', 'Protoss')
inconsistent.details.players[1].workingSetSlotId = 9
assert.match(verifiedMatchReplay(inconsistent, expected('Terran', 'Protoss')).error, /player slots/u)
assert.throws(() => checkedReplayPlayer(inconsistent, run, { engineVersion, faction: 'Protoss' }, 2), /player slot/u)

const conflictingTracker = { ...mirror, trackerEvents: [...trackerEvents, { ...trackerEvents[0], slotId: 5 }] }
assert.match(verifiedMatchReplay(conflictingTracker, expected('Terran', 'Terran')).error, /player slots/u)
const sharedTrackerSlot = { ...mirror, trackerEvents: [trackerEvents[0], { ...trackerEvents[1], slotId: 0 }, ...trackerEvents.slice(2)] }
assert.match(verifiedMatchReplay(sharedTrackerSlot, expected('Terran', 'Terran')).error, /player slots/u)
console.log('Stock replay race checks passed')
