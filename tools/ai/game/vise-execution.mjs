import assert from 'node:assert/strict'

export const VISE_EXECUTION_FLAG = '--prove-vise-execution'
export const VISE_EXECUTION_UPGRADE = 'ViseAIStandExecutionV1'
export const VISE_EXECUTION_CATALOG = `<Catalog>
    <CUpgrade id="${VISE_EXECUTION_UPGRADE}">
        <Flags index="UpgradeCheat" value="0"/>
        <Alert value=""/>
        <ScoreCount value=""/>
        <ScoreValue value=""/>
        <LeaderAlias value=""/>
        <WebPriority value="0"/>
    </CUpgrade>
</Catalog>
`

const init = 'void InitMap() {'
const installedProof = `trigger ck_ViseExecutionProbe;
bool ck_ViseExecutionTick(bool testConds, bool runActions) {
    if (!runActions || DataTableGetInt(true, "UniversalAI/Startup/1") != 4 ||
        !libVISE_EcoActive[1] || libVISE_EcoWorkers[1] <= 0) { return true; }
    if (TechTreeUpgradeCount(1, "${VISE_EXECUTION_UPGRADE}", c_techCountCompleteOnly) == 0) {
        TechTreeUpgradeAddLevel(1, "${VISE_EXECUTION_UPGRADE}", 1);
    }
    TriggerEnable(ck_ViseExecutionProbe, false);
    return true;
}
${init}
    ck_ViseExecutionProbe = TriggerCreate("ck_ViseExecutionTick");
    TriggerAddEventTimePeriodic(ck_ViseExecutionProbe, 1.0, c_timeGame);`

export function addViseExecutionProof(script) {
  assert.equal(script.split(init).length, 2, 'Expected one melee map initializer')
  assert.ok(!script.includes(VISE_EXECUTION_UPGRADE), 'Map already refers to the execution marker')
  return script.replace(init, () => installedProof)
}

export function verifyViseExecutionMap(script, fixtureCatalog) {
  assert.equal(fixtureCatalog, VISE_EXECUTION_CATALOG, 'The map is missing the inert ViseAI execution upgrade')
  assert.equal(script.split(installedProof).length, 2, 'The map is missing the ViseAI execution trigger')
  assert.equal(script.split(VISE_EXECUTION_UPGRADE).length, 3, 'Unexpected use of the ViseAI execution upgrade')
}

export function viseExecutionLoop(events, finalLoop) {
  const markers = events.filter(event => event.event === 'Upgrade' && event.upgradeTypeName === VISE_EXECUTION_UPGRADE)
  if (markers.length !== 1) return null
  const [{ gameloop, playerId }] = markers
  return playerId === 1 && Number.isSafeInteger(gameloop) && gameloop > 0 && gameloop <= finalLoop ? gameloop : null
}
