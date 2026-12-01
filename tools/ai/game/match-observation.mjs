import assert from 'node:assert/strict'

export function verifyPlannedMatch(observed, expected) {
  // The runner adds these observations after the prepared match has been checked.
  const { lobbyPlayers, initializedPlayers, initializedAtLoop, initializedPlayersError, ...planned } = observed
  assert.deepEqual(planned, expected, 'The observed match settings differ from the prepared round')
}
