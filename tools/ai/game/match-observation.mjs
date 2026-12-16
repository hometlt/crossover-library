import assert from 'node:assert/strict'

export const AIR_BATTLE_BUDGET_TELEMETRY_END = 833

export function parseAirContactBudget(value) {
  if (value === undefined) return undefined
  assert.match(value, /^[1-9]\d*:(?:0|[1-9]\d*)$/u, 'Expected --air-contact-budget=<positive minerals>:<nonnegative gas>')
  const [minerals, gas] = value.split(':').map(Number)
  assert.ok(minerals <= 0x7fff_ffff && gas <= 0x7fff_ffff, 'Air contact budget exceeds the Galaxy integer range')
  return { minerals, gas }
}

export function resolveExpectedBaseBuild(...pins) {
  let expected
  for (const pin of pins) {
    if (pin === undefined) continue
    if (!Number.isSafeInteger(pin) || pin <= 0) throw new Error('Expected a positive SC2 base build')
    if (expected !== undefined && expected !== pin) throw new Error('Conflicting expected SC2 base builds')
    expected = pin
  }
  return expected
}

export function verifySc2BaseBuild(observed, expected) {
  if (expected !== undefined && observed !== expected) {
    throw new Error('Expected SC2 base build ' + expected + ', observed ' + (observed ?? 'unknown'))
  }
}

export function verifyPlannedMatch(observed, expected) {
  // The runner adds these observations after the prepared match has been checked.
  const { lobbyPlayers, initializedPlayers, initializedAtLoop, initializedPlayersError, ...planned } = observed
  assert.deepEqual(planned, expected, 'The observed match settings differ from the prepared round')
}
