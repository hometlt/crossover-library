// Exercise the current Galaxy retreat policies over a controllable army, catalogue and map.
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { MODKIT_ROOT, modkit } from '../workspace.mjs'

const get = (file: string) => import(modkit(file))
const { captureGalaxyRuntimeSources } = await get('modkit-extensions-blizzard/starcraft2/modules/galaxy/services/runtime/boolean-projection.ts')
const { prepareAuthoredGalaxyProgram } = await get('modkit-extensions-blizzard/starcraft2/modules/runtime/services/galaxy-authored-profile.ts')
const { compileLuau } = await get('multiverse/runtime/compiler/index.ts')
const { SIGNED32_ARITHMETIC_LUAU_SOURCE } = await get('multiverse/runtime/compiler/signed-integer.ts')
const { encodeUvb } = await get('multiverse/specs/tools/uvb-binary.mjs')
const { verifiedScalarComposition } = await get('multiverse/runtime/test/verified-composition.ts')
const { compileVerifiedScalarBindings } = await get('multiverse/runtime/host/bindings.ts')
const { KernelBridge } = await get('multiverse/runtime/host/kernel.ts')
const { runtimeArtifactPaths } = await get('multiverse/runtime/tools/kernel-artifacts.ts')
const galaxy = (relative: string) => read(new URL('../' + relative, import.meta.url), 'utf8').replaceAll('\r\n', '\n')
const army = galaxy('Army.galaxy')
const port = galaxy('EnginePortSC2.galaxy')
const siege = galaxy('tactics/Siege.galaxy')
const forms = galaxy('tactics/Forms.galaxy')
const focus = galaxy('tactics/Focus.galaxy')
function functionAt(source: string, name: string) {
  const result = source.match(new RegExp('^(?:bool|void|fixed|int|point) '+name+'\\([^\\n]*\\) \\{[\\s\\S]+?^\\}', 'mu'))
  assert.ok(result, name)
  return result[0]
}
const constants = army.match(/^const (?:int|fixed) libCCAI_ARMY_(?:Attack|Gather|Defend|RetreatSafe|FailedAimTime|FailedAimRadius|FailedAimPenalty|FailedAimSlots|AimHall|AimGuard|LookTime|LookRetry|LookGiveUp|Fresh) = [0-9.]+;$/gmu)
const failedAimState = army.match(/^(?:int|fixed)\[\d+\] libCCAI_ArmyFailedAim(?:Until|X|Y);$/gmu)
const siegeState = siege.match(/^(?:const )?(?:int|fixed)(?:\[4096\]|\[16\])? libCCAI_sg_[^(\n]+;$/gmu)
const areaState = focus.match(/^(?:int|bool|point|unit)\[1024\] libCCAI_fc_AreaSeen\w+;$/gmu)
assert.ok(constants?.length === 14 && failedAimState?.length === 3 && siegeState?.length, 'Missing army or siege declarations')
assert.ok(areaState?.length, 'Missing area sight declarations')
const factsPath = process.argv.find(arg => arg.startsWith('--flight-facts='))?.slice('--flight-facts='.length)
const facts = factsPath ? JSON.parse(read(factsPath, 'utf8')) : undefined
const orderRoster=process.argv.includes('--order-roster')
if(orderRoster) {
  assert.ok(facts?.$catalog?.battleFixtures && facts.$catalog.nativeCasc,'--order-roster needs --flight-facts with a sealed battle catalog')
  const phase=JSON.parse(read(new URL('../game/phase-one.json',import.meta.url),'utf8'))
  assert.deepEqual(Object.keys(facts.$catalog.races).sort(),[...phase,'Terr','Prot','Zerg'].sort(),'Expected phase one and stock controls')
  assert.ok(facts.Nod.profile?.chargeEffects?.NodVertigo?.landing?.launches,'Missing landing and launch facts')
}
const flight = facts?.Nod?.profile?.abilityLists
  ? await (await import('./flight-charges.mts')).flightChargeFixture(facts,forms,port) : undefined
if (flight) await (await import('./flight-charges.mts')).verifyModeInputs(facts)
const arrive=flight && Object.values<any>(facts.Nod.profile.chargeEffects).some(row=>row.landing)
  ? await (await import('./flight-landing.mts')).landingEvents(facts) : undefined
const globals = [
  ...(flight ? ['native int FlightTick();','native void FlightRate(int k,int rate);','native bool FlightUse(int k);','native unit FlightUnit();', 'native string FlightName(int key);', 'native abilcmd FlightCommand(int key);',
    'native string UnitGetType(unit u);', 'native bool UnitAbilityExists(unit u, string name);',
    'native fixed UnitAbilityChargeInfo(unit u, abilcmd cmd, int query);'] : []),
  ...constants,...failedAimState,...siegeState,
  'native int FixedToInt(fixed value);','native fixed IntToFixed(int value);',
  'const int c_unitAllianceEnemy = 1;', 'const int c_unitCountAll = 1;', 'const int c_orderQueueReplace = 1;',
  'const int c_orderQueueAddToFront = 2;', 'const int c_orderTargetPoint = 1;',
  'const int c_targetFilterVisible = 1;', 'const int c_targetFilterGround = 2;', 'const int c_targetFilterStructure = 3;',
  'const int c_targetFilterAir = 4;', 'const int c_targetFilterDead = 48;', 'const int c_unitStateUnderConstruction = 1;',
  'const int libCCAI_JOB_None = 0;', 'const int libCCAI_JOB_Away = 2;', 'const int libCCAI_fm_Calm = 5;', 'const int libCCAI_fm_Rest = 4;',
  'const int libCCAI_fm_Better = 130;', 'const fixed libCCAI_fm_Near = 12.0;',
  'int[16] libCCAI_ArmyMode;', 'int[16] libCCAI_ArmyWaveMain;', 'int[16] libCCAI_ArmyBatchWave;',
  'int[16] libCCAI_ArmyRetreatUntil;', 'int[16] libCCAI_ArmyRetreatsDone;', 'int[16] libCCAI_ArmyRetreatsTimedOut;',
  'int[16] libCCAI_KnownCount;', 'int[16] libCCAI_ArmyIslandTarget;',
  'int[16] libCCAI_FoeTypes;', 'int[64] libCCAI_FoeNow;', 'bool[64] libCCAI_FoeFlies;',
  'int[16] libCCAI_WatchAlertAt;', 'int[16] libCCAI_FoeSeenAt;',
  ...['ArmyAimX','ArmyAimY','ArmyFoeX','ArmyFoeY','ArmyRallyX','ArmyRallyY',
      'ArmyGroupX','ArmyGroupY','ArmyTargetX','ArmyTargetY','ArmyEnemyX','ArmyEnemyY','WatchAlertX','WatchAlertY']
     .map(name=>'fixed[16] libCCAI_'+name+';'),
  ...['UnitWave','UnitJob','KnownType','fm_To','fm_Abil','fm_Back','fm_RestUntil','fm_IdleSince','fm_Changes']
    .map(name=>'int[256] libCCAI_'+name+';'),
  'fixed[256] libCCAI_KnownX;', 'fixed[256] libCCAI_KnownY;', 'fixed[256] libCCAI_fm_Speed;',
  'bool[256] libCCAI_fm_Known;', 'bool[16] libCCAI_ArmyGroupSet;', 'bool[16] libCCAI_ArmyStartCleared;',
  'bool[256] libCCAI_UnitAirGuard;',
  'bool libCCAI_CellsMade;', 'fixed libCCAI_HuntX;', 'fixed libCCAI_HuntY;', 'fixed libCCAI_WpX;', 'fixed libCCAI_WpY;',
  'int clock;', 'int currentForm;', 'int positionX;', 'bool enemyNear;', 'bool repeated;', 'bool alternativeBlocked;',
  'int moves;', 'int lastAbility;',
  'int activeOrder;', 'int orderPoint;', 'int attackPoint;', 'int unitHandle;', 'bool orderRejected;',
  'int deferredCount;', 'int resumedCount;',
  'const int libCCAI_port_TacticalWindow = 6;',
  'int[4096] libCCAI_port_TacticalUnit;', 'int[4096] libCCAI_port_TacticalOrder;',
  'int[128] libCCAI_port_BusyReturn;', 'int[4096] libCCAI_port_ReturnUnit;', 'int[4096] libCCAI_port_ReturnDue;', 'int[4096] libCCAI_port_ReturnAttempts;',
  'int returnCmd;', 'int returnOrders;', 'bool rejectReturn;',
  'int[4096] libCCAI_port_TacticalUntil;', 'int[4096] libCCAI_port_ArmyAttackDeferred;',
  ...areaState.map(declaration => declaration.replace(/^(?:point|unit)/u, 'int')),
  'bool scoutRejected;', 'bool scoutAlive;', 'bool scoutDetour;', 'int scoutPick;', 'int scoutOrders;', 'int scoutDanger;', 'int scoutRoutes;',
  ...['ArmyLookUnit','ArmyLookSince','ArmyLookFailedAt','ArmyLookedAt','ArmyLookFails','ArmyLooksFailed','ArmyLookRisks','ArmyLooks']
    .map(name => 'int[16] libCCAI_' + name + ';'),
  'fixed[16] libCCAI_ArmyLookX;', 'fixed[16] libCCAI_ArmyLookY;',
].join('\n')
const nativeMocks = [
  'int libCCAI_port_Time() { return clock; }',
  'int libCCAI_port_UnitCount(int player) { return 1; }',
  'int libCCAI_port_UnitAt(int player, int index) { return index; }',
  'bool libCCAI_port_UnitReady(int uid) { return true; }',
  'int libCCAI_port_UnitBy(int uid) { if (uid < 0) { return 0; } if (uid == 0) { return unitHandle; } return uid + 1; }',
  'int libCCAI_port_UnitType(int uid) { return uid + 1; }',
  'int libCCAI_port_UnitExactType(int uid) { if (uid == 0) { return currentForm; } return 1; }',
  'bool libCCAI_port_TypeStill(int type) { return type == 2 || type == 3; }',
  'bool libCCAI_port_UnitAlive(int uid) { return scoutAlive; }',
  'bool libCCAI_port_UnitIdle(int uid) { return true; }',
  'bool libCCAI_gf_ConfigIsSupport(int p, int type) { return false; }',
  'void libCCAI_gf_DzAdd(int p, fixed x, fixed y) { scoutDanger += 1; }',
  'bool libCCAI_gf_Detour(int p, fixed x, fixed y, fixed tx, fixed ty) { return scoutDetour; }',
  'bool libCCAI_port_OrderRoute(int u, fixed x, fixed y, fixed tx, fixed ty, bool attack) { scoutRoutes += 1; return !scoutRejected; }',
  'bool libCCAI_port_OrderMove(int u, fixed x, fixed y) { scoutOrders += 1; scoutPick = u + 1; return !scoutRejected; }',
  'int UnitGetType(int u) { return currentForm; }',
  'int libCCAI_port_TypeOf(int type) { return type; }',
  'int libCCAI_gf_ArmyOptionOf(int p, int t) { return 0; }',
  'void libCCAI_fm_Learn(int t) {}',
  'bool libCCAI_fm_Stock(int p, int t) { return false; }',
  'bool libCCAI_fm_Pair(int t) { return false; }',
  'int libCCAI_port_MoveCommand(int type) { if (type == 2 || type == 3) { return 0; } return 5; }',
  'int libCCAI_port_TypeFight(int type, int plane) { return 80; }',
  'int libCCAI_port_TypeHits(int type) { if (type == 4) { return 513; } return 1; }',
  'bool libCCAI_port_TypeIsStructure(int type) { return false; }',
  'bool libCCAI_port_TypeAttacks(int type) { return false; }',
  'bool libCCAI_port_TypeCombatThreat(int type) { return false; }',
  'bool libCCAI_port_TypeGathers(int type) { return false; }',
  'bool libCCAI_port_TypeDropOff(int type) { return true; }',
  'int libCCAI_gf_ArmyValue(int type) { return 50 + 50 * type; }',
  'int libCCAI_fm_Score(int type, int ground, int air) { return 0; }',
  'fixed libCCAI_port_UnitX(int uid) { return IntToFixed(positionX); }',
  'fixed libCCAI_port_UnitY(int uid) { return 0.0; }',
  'int Point(fixed x, fixed y) { return FixedToInt(x); }',
  'int UnitGetPosition(int unitId) { return positionX; }',
  'fixed PointGetX(int pt) { return IntToFixed(pt); }',
  'fixed PointGetY(int pt) { return 0.0; }',
  'int CliffLevel(int pt) { if (pt >= 50) { return 2; } return 1; }',
  'int RegionPlayableMap() { return 1; }',
  'bool RegionContainsPoint(int area, int pt) { return pt > 0 && pt < 100; }',
  'fixed libCCAI_port_Distance(fixed x, fixed y, fixed tx, fixed ty) { if (tx > x) { return tx - x; } return x - tx; }',
  'fixed DistanceBetweenPoints(int a, int b) { return libCCAI_port_Distance(IntToFixed(a), 0.0, IntToFixed(b), 0.0); }',
  'fixed AngleBetweenPoints(int a, int b) { return 0.0; }',
  'int PointWithOffsetPolar(int p, fixed r, fixed angle) { return p; }',
  'int AbilityCommand(int ability, int index) { return ability; }',
  'int Order(int cmd) { return cmd; }',
  'int OrderTargetingPoint(int cmd, int target) { orderPoint = target; return cmd; }',
  'bool libCCAI_port_RepeatOrder(int u, int cmd) { return repeated || cmd == activeOrder; }',
  'bool libCCAI_port_Give(int u, int cmd) { if (returnCmd != 0 && cmd == returnCmd) { returnOrders += 1; return !rejectReturn; } moves += 1; if (orderRejected) { return false; } attackPoint = orderPoint; return true; }',
  'bool UnitIssueOrder(int u, int cmd, int queue) { lastAbility = cmd; if (queue == c_orderQueueAddToFront) { activeOrder = cmd; } return true; }',
  'int UnitOrderCount(int u) { if (activeOrder == 0) { return 0; } return 1; }',
  'int UnitOrder(int u, int slot) { return activeOrder; }',
  'int OrderGetAbilityCommand(int cmd) { if (cmd == 32) { return 31; } return cmd; }',
  'int OrderGetTargetType(int cmd) { if (cmd == 31 || cmd == 32) { return c_orderTargetPoint; } return 0; }',
  'int libCCAI_port_AttackCommand(int type) { return 27; }',
  'void libCCAI_port_ArmyAttackTrace(int u, fixed x, fixed y, bool retrying) { if (retrying) { resumedCount += 1; } else { deferredCount += 1; } }',
  'bool UnitTestState(int u, int test) { return false; }',
  'int RegionCircle(int at, fixed reach) { return at; }',
  'int UnitFilter(int a, int b, int c, int d) { return 0; }',
  'int UnitGroupAlliance(int p, int a, int r, int f, int flags) { return 1; }',
  'int visiblePlanes;',
  'int UnitGroupCount(int g, int mask) { if (visiblePlanes == 3) { return 2; } if (enemyNear) { return 1; } return 0; }',
  'int UnitGroupUnit(int g, int u) { return u; }',
  'bool UnitFilterMatch(int u, int p, int filter) { return visiblePlanes == 2 || (visiblePlanes == 3 && u == 2); }',
  'bool UnitOrderIsValid(int u, int command) { return !orderRejected; }',
  'int libCCAI_gf_ArmySweepWalker(int p, fixed x, fixed y) { return 0; }',
  'bool libCCAI_gf_ArmyAimReachable(fixed x, fixed y, int t, fixed tx, fixed ty) { return tx < 70.0 || !alternativeBlocked; }',
  'void libCCAI_gf_ThreatClear(int p) {}',
  'void libCCAI_gf_ThreatAdd(int p, fixed x, fixed y, fixed r, fixed weight) {}',
  'bool libCCAI_port_SeenStructure(int index) { return false; }',
  'int libCCAI_port_SeenType(int index) { return 0; }',
  'fixed libCCAI_port_SeenX(int index) { return 0.0; }',
  'fixed libCCAI_port_SeenY(int index) { return 0.0; }',
  'bool libCCAI_port_Visible(int p, fixed x, fixed y) { return false; }',
  'bool libCCAI_gf_OwnWithin(int p, fixed x, fixed y, fixed reach) { return false; }',
  'bool libCCAI_gf_Hunting(int p) { return false; }',
  'int libCCAI_gf_StalestCell(int p, int recent, int walker) { return -1; }',
].join('\n')
const parts = [
  ...['ArmyRememberFailedAim','ArmyFailedAimCost','ArmyAim','ScoutGo','ArmyLooked','ArmyRetreatMember','ArmyRetreatActive','ArmyFinishRetreat']
    .map(name=>functionAt(army,'libCCAI_gf_'+name)),
  'int[16] libCCAI_port_BusyCount;', 'int[128] libCCAI_port_BusyLink;', 'int behavior;', 'int owner;', 'int mode;', 'int[128] libCCAI_port_BusyMode;',
  'int[128] libCCAI_port_BusyEquip;', 'int preparing;',
  'int UnitGetOwner(int u) { return owner; }',
  'int UnitBehaviorCount(int u, int link) { if (link == behavior || link == mode || (preparing != 0 && link == preparing)) { return 1; } return 0; }',
  'int[128] libCCAI_port_BusyCharge;', 'int missingCharge;', 'int primaryAmmo;', 'int secondaryAmmo;', 'const int c_unitAbilChargeCountLeft = 2;', 'const int c_unitAbilChargeCountMax = 0;',
  `bool ProbeAbilityExists(int u, int link) { ${flight ? 'if (link >= 1000) { return UnitAbilityExists(FlightUnit(), FlightName(link)); }' : ''} return link == primaryAmmo || link == secondaryAmmo || (returnCmd != 0 && link == returnCmd); }`,
  `fixed ProbeAbilityChargeInfo(int u, int cmd, int query) { ${flight ? 'if (cmd >= 1000) { return UnitAbilityChargeInfo(FlightUnit(), FlightCommand(cmd), query); }' : ''} if (query == c_unitAbilChargeCountLeft && missingCharge == cmd) { return 0.0; } return 1.0; }`,
  ...['ExternalBusy','TryTacticalOrder','TacticalBusy','KeepMove','OrderAttackTo','RetryEmpty','ArmyAttackTo'].map(name => functionAt(port, 'libCCAI_port_' + name)
    .replaceAll('UnitAbilityExists(', 'ProbeAbilityExists(').replaceAll('UnitAbilityChargeInfo(', 'ProbeAbilityChargeInfo(')),
  ...['StandingOf','Dest','Player'].map(name=>functionAt(siege,'libCCAI_sg_'+name)),
  'int[128] libCCAI_fm_ModeType;', 'int[128] libCCAI_fm_ModePlane;', 'int[128] libCCAI_fm_ModeFrom;',
  'int[128] libCCAI_fm_ModeCommand;', 'int[128] libCCAI_fm_ModeDelay;',
  'void libCCAI_fm_ReadMode(int t, int slot) {}',
  functionAt(forms,'libCCAI_fm_Alternate').replaceAll('UnitAbilityExists(', 'ProbeAbilityExists('),
  functionAt(forms,'libCCAI_fm_Player'),
  ...['AreaLeadScale', 'AreaForecast', 'AreaAlong', 'AreaClosest'].map(name => functionAt(focus, 'libCCAI_fc_' + name)),
].join('\n').replace('string ability;', 'int ability;').replace(/\b(?:unit|point|order|abilcmd|unitgroup)\b/gu,'int').replace(/\bnull\b|""/gu,'0')
const fixture = [
  'void sim_Reset() {',
  '    int k;',
  '    clock = 500; currentForm = 2; positionX = 25; enemyNear = true; repeated = false; alternativeBlocked = false;',
  '    libCCAI_ArmyMode[1] = 0; libCCAI_ArmyWaveMain[1] = 6; libCCAI_ArmyBatchWave[1] = 7; libCCAI_UnitWave[0] = 6;',
  '    libCCAI_ArmyRetreatUntil[1] = 530; libCCAI_ArmyRetreatsDone[1] = 0; libCCAI_ArmyRetreatsTimedOut[1] = 0;',
  '    for (k = libCCAI_ARMY_FailedAimSlots; k < 2 * libCCAI_ARMY_FailedAimSlots; k += 1) { libCCAI_ArmyFailedAimUntil[k] = 0; }',
  '    libCCAI_ArmyGroupSet[1] = true; libCCAI_ArmyIslandTarget[1] = 0; libCCAI_ArmyAimX[1] = 50.0;',
  '    libCCAI_ArmyFoeX[1] = 50.0; libCCAI_KnownCount[1] = 2; libCCAI_KnownX[64] = 50.0; libCCAI_KnownX[65] = 75.0;',
  '    libCCAI_KnownType[64] = 1; libCCAI_KnownType[65] = 1;',
  '    libCCAI_fm_Known[1] = true; libCCAI_fm_Known[2] = true; libCCAI_fm_Known[3] = true;',
  '    libCCAI_fm_Speed[1] = 3.0; libCCAI_fm_Speed[2] = 0.0; libCCAI_fm_Speed[3] = 0.0;',
  '    libCCAI_fm_To[4] = 2; libCCAI_fm_To[8] = 1; libCCAI_fm_Abil[4] = 7; libCCAI_fm_Abil[8] = 8; libCCAI_fm_Back[3] = 9;',
  '    libCCAI_sg_LastAt[0] = 1; libCCAI_sg_RestUntil[0] = 0; libCCAI_sg_DeployedAt[0] = 499; libCCAI_sg_PackedAt[0] = 0;',
  '    libCCAI_fm_RestUntil[0] = 0; libCCAI_fm_IdleSince[0] = 0; libCCAI_UnitJob[0] = 0; moves = 0; lastAbility = 0;',
  '    libCCAI_UnitJob[1] = 0; libCCAI_ArmyLookFailedAt[1] = -1000; libCCAI_ArmyLookUnit[1] = 0;',
  '    libCCAI_UnitAirGuard[1] = false;',
  '    libCCAI_ArmyLookedAt[1] = 0; libCCAI_ArmyLookFails[1] = 0;',
  '    scoutRejected = false; scoutAlive = true; scoutDetour = false; scoutPick = 0; scoutOrders = 0; scoutDanger = 0; scoutRoutes = 0;',
  '    unitHandle = 1; activeOrder = 0; attackPoint = 0; orderRejected = false; deferredCount = 0; resumedCount = 0;',
  '    libCCAI_port_TacticalUnit[0] = 0; libCCAI_port_TacticalUntil[0] = 0; libCCAI_port_ArmyAttackDeferred[0] = 0;',
  '}',
  'void sim_Mode(int mode) { libCCAI_ArmyMode[1] = mode; }',
  'void sim_FoeX(int value) { libCCAI_ArmyFoeX[1] = IntToFixed(value); }',
  'void sim_AddThirdAim() { libCCAI_KnownCount[1] = 3; libCCAI_KnownX[66] = 100.0; libCCAI_KnownType[66] = 1; }',
  'void sim_Time(int value) { clock = value; }',
  'void sim_Form(int value) { currentForm = value; }',
  'void sim_Position(int value) { positionX = value; }',
  'void sim_Repeat(bool value) { repeated = value; }',
  'void sim_AlternateBlocked(bool value) { alternativeBlocked = value; }',
  'void sim_Wave(int value) { libCCAI_UnitWave[0] = value; }',
  'bool sim_Retreating() { return libCCAI_gf_ArmyRetreatActive(1, clock); }',
  'bool sim_Member() { return libCCAI_gf_ArmyRetreatMember(1, 0); }',
  'void sim_Finish(int now, int survivors, int outside) { libCCAI_gf_ArmyFinishRetreat(1, now, survivors, outside); }',
  'int sim_Done() { return libCCAI_ArmyRetreatsDone[1]; }',
  'int sim_Expired() { return libCCAI_ArmyRetreatsTimedOut[1]; }',
  'int sim_Until() { return libCCAI_ArmyRetreatUntil[1]; }',
  'void sim_Move() { libCCAI_port_KeepMove(0, 0.0, 0.0); }',
  'int sim_Moves() { return moves; }',
  'void sim_Remember() { libCCAI_gf_ArmyRememberFailedAim(1, clock); }',
  'void sim_FailAt(int x) { libCCAI_ArmyAimX[1] = IntToFixed(x); sim_FoeX(x); sim_Remember(); }',
  'int sim_Cost(int player, int x) { return FixedToInt(libCCAI_gf_ArmyFailedAimCost(player, clock, IntToFixed(x), 0.0)); }',
  'void sim_Island(int index) { libCCAI_ArmyIslandTarget[1] = index; }',
  'int sim_SelectAim() { return libCCAI_gf_ArmyAim(1, 0); }',
  'void sim_Siege() { libCCAI_sg_Player(1); }',
  'void sim_ChoiceState(int now, bool retreat, bool moving) { clock = now; libCCAI_ArmyRetreatUntil[1] = 0; if (retreat) { libCCAI_ArmyRetreatUntil[1] = now + 30; } if (moving) { activeOrder = 5; } }',
  'void sim_Remote(int plane, bool stale) { libCCAI_FoeTypes[1] = 2; libCCAI_FoeNow[32] = plane % 2; libCCAI_FoeNow[33] = plane / 2; libCCAI_FoeFlies[33] = true; libCCAI_FoeSeenAt[1] = clock; if (stale) { libCCAI_FoeSeenAt[1] -= libCCAI_ARMY_Fresh + 1; } }',
  'void sim_SeenPlanes(int planes) { visiblePlanes = planes; enemyNear = planes != 0; lastAbility = 0; }',
  'void sim_ReadMode(int slot, int plane, int from, int cmd, int delay, int waiting) { libCCAI_port_BusyEquip[slot] = waiting; libCCAI_fm_ModeType[slot] = 4; libCCAI_fm_ModePlane[slot] = plane; libCCAI_fm_ModeFrom[slot] = from; libCCAI_fm_ModeCommand[slot] = cmd; libCCAI_fm_ModeDelay[slot] = delay; }',
  'void sim_Forms() { libCCAI_fm_Player(1); }',
  'int sim_Ability() { return lastAbility; }',
  'bool sim_Looked(int count, bool send) { return libCCAI_gf_ArmyLooked(1, count, send); }',
  'int sim_ScoutPick() { return scoutPick; }',
  'int sim_ScoutOrders() { return scoutOrders; }',
  'int sim_ScoutRoutes() { return scoutRoutes; }',
  'int sim_ScoutDanger() { return scoutDanger; }',
  'int sim_ScoutAssigned() { return libCCAI_ArmyLookUnit[1]; }',
  'int sim_ScoutFailures() { return libCCAI_ArmyLookFails[1]; }',
  'int sim_ScoutJob(int u) { return libCCAI_UnitJob[u]; }',
  'void sim_ScoutReject(bool reject) { scoutRejected = reject; }',
  'void sim_AssignAirGuard() { libCCAI_UnitAirGuard[1] = true; }',
  'void sim_ScoutAlive(bool alive) { scoutAlive = alive; }',
  'void sim_ScoutDetour(bool enabled) { scoutDetour = enabled; }',
  'void sim_Magazines(int first, int second) { primaryAmmo = first; secondaryAmmo = second; }',
  'void sim_ClearBusy() { libCCAI_port_BusyCount[1] = 0; }',
  'void sim_BusyRule(int slot, int buff, int charge, int selected) { libCCAI_port_BusyCount[1] = slot + 1; libCCAI_port_BusyLink[8 + slot] = buff; libCCAI_port_BusyCharge[8 + slot] = charge; libCCAI_port_BusyMode[8 + slot] = selected; }',
  'void sim_Dock(int buff) { owner = 1; behavior = buff; }',
  'void sim_FlightState(int buff, int selected, int missing) { owner = 1; behavior = buff; mode = selected; missingCharge = missing; }',
  'void sim_Loadout(int value) { mode = value; libCCAI_port_BusyMode[9] = 61; libCCAI_port_BusyMode[10] = 62; }',
  'void sim_Charge(int link) { missingCharge = link; libCCAI_port_BusyCount[1] = 4; libCCAI_port_BusyCharge[9] = 51; libCCAI_port_BusyLink[10] = 42; libCCAI_port_BusyCharge[10] = 52; libCCAI_port_BusyLink[11] = 42; libCCAI_port_BusyCharge[11] = 53; }',
  'void sim_Behavior(int player, int link) { owner = player; behavior = link; libCCAI_port_BusyCount[1] = 2; libCCAI_port_BusyLink[8] = 41; libCCAI_port_BusyLink[9] = 42; }',
  ...(flight ? [flight.modeProbe] : []),
  ...(flight ? ['bool sim_LiveAbility(int k) { return UnitAbilityExists(FlightUnit(), FlightName(k)); }'] : []),
  'int sim_ActiveOrder() { return activeOrder; }',
  'void sim_Tactical() { libCCAI_port_TryTacticalOrder(0, unitHandle, 31, clock); }',
  'void sim_ResumeOldOrder() { activeOrder = 27; }',
  'void sim_ResumeMoveOrder() { activeOrder = 32; }',
  'void sim_Service(int index, int ability, int available) { libCCAI_port_BusyReturn[8 + index] = ability; returnCmd = available; }',
  'void sim_ReturnActive(bool pending, bool rejected) { rejectReturn = rejected; activeOrder = 0; if (pending) { activeOrder = returnCmd; } }',
  'int sim_ReturnOrders() { return returnOrders; }',
  'void sim_GroupAttack(int x, bool refresh) { libCCAI_port_ArmyAttackTo(0, IntToFixed(x), 0.0, refresh); }',
  'int sim_AttackPoint() { return attackPoint; }',
  'void sim_ChangeHandle() { unitHandle += 1; }',
  'void sim_RejectOrder() { orderRejected = true; }',
  'int sim_Deferred() { return deferredCount; }',
  'int sim_Resumed() { return resumedCount; }',
  'int sim_AreaForecast(int p, int u, int at, int tick) { return libCCAI_fc_AreaForecast(p, u, at, tick, true); }',
  'int sim_AreaAcrossCliff(int p, int u, int at, int tick) { return libCCAI_fc_AreaForecast(p, u, at, tick, false); }',
  'int sim_AreaClosest(int at, int start, int lead) { return libCCAI_fc_AreaClosest(at, start, lead); }',
  'int sim_AreaAlong(int x, int y, int dx, int dy) {',
  '    return FixedToInt(100.0 * libCCAI_fc_AreaAlong(IntToFixed(x), IntToFixed(y), IntToFixed(dx), IntToFixed(dy)));',
  '}',
].join('\n')
const text = [globals, [nativeMocks, parts, fixture].join('\n').replaceAll('UnitGetType(', 'ProbeUnitGetType(')].join('\n')
const fileName = 'retreat.galaxy'
const capture = captureGalaxyRuntimeSources([{ fileName, includeNames: ['retreat'], text }], { root: fileName, prelude: [] })
if (capture.state !== 'admitted') throw new Error(JSON.stringify(capture))
const program = prepareAuthoredGalaxyProgram({
  captured: capture.value,
  ...(flight && {chargeBindings:flight.bindings(capture.value)}),
  namespace: 'ai.retreat',
  integerLibrary: SIGNED32_ARITHMETIC_LUAU_SOURCE,
  typeOwner: { packageId: 'sample/world', path: 'pure.uvb' },
  natives: {
    ...(flight && {
      FlightTick: {name:'flightTick',parameters:[],returns:'i64'},
      FlightRate: {name:'flightRate',parameters:['i64','i64'],returns:'void'},
      FlightUse: {name:'flightUse',parameters:['i64'],returns:'boolean'},
      FlightUnit: {name:'flightUnit',parameters:[],returns:'OptionalEntityRef'},
      FlightName: {name:'flightName',parameters:['i64'],returns:'NativeSc2String'},
      FlightCommand: {name:'flightCommand',parameters:['i64'],returns:'NativeSc2Abilcmd'},
    }),
    FixedToInt: { name: 'probeFixedToInt', parameters: ['fixed64'], returns: 'i64' },
    IntToFixed: { name: 'probeIntToFixed', parameters: ['i64'], returns: 'fixed64' },
  },
  standIns: [
    flight?.helpers ?? '',
    'function probeFixedToInt(v:fixed64):i64 return mv.math.fixedToI64(v) end',
    'function probeIntToFixed(v:i64):fixed64 return mv.math.i64ToFixed(v) end',
  ].join('\n'),
})
if (program.state !== 'prepared') throw new Error(JSON.stringify(program.refusals))
const linked = flight ? await (await get('multiverse/runtime/compiler/link-library.ts')).linkPrivateLuauLibrary(
  program.privateLibrary, program.application, ['sc2ChargeCount','sc2ChargeSpend','sc2ChargeSetRate','sc2ChargeBehavior']) : program.luau
const module = compileLuau(linked, { ...program.compile, file: 'retreat.luau',
  ...(flight && {arrayTypes:[...program.compile.arrayTypes,...program.chargeStorage.arrayTypes],
    constants:[...program.compile.constants,...program.chargeStorage.constants],
    scenarioBindings:[...program.compile.scenarioBindings,...program.chargeStorage.bindings]}) })
const registry = JSON.parse(read(`${MODKIT_ROOT}/multiverse/specs/runtime/intrinsics.v1.json`, 'utf8'))
const authored = { bytes: encodeUvb(module), requires: module.requires.intrinsics,
  registry, granted: ['read', 'mutate', 'control'] }
const { receipt } = await verifiedScalarComposition(true, false, authored, true, program.scenario, ...(flight?.inputs(program) ?? []))
const binding = await compileVerifiedScalarBindings(receipt, { playerAddresses: ['sample/player/one'] })
const kernel = await KernelBridge.instantiate(read(runtimeArtifactPaths().wasm))
kernel.initialize(binding.bytes, 7n, { entities: 16, events: 64, streams: 10, snapshotBytes: 1 << 20, ticksPerCall: 1000n })

function call(name: string, ...args: (number | boolean)[]) {
  const values = args.map(value => typeof value === 'boolean' ? value : BigInt(value))
  return Number(kernel.execute(program.entrypoint('sim_' + name), values, 2_000_000))
}

call('Reset')
call('Magazines', 51, 52)
call('Behavior', 1, 41)
call('GroupAttack', 50, true)
call('Tactical')
assert.equal(call('ActiveOrder'), 0, 'a tactical order cannot take over an externally reserved queue')
call('ResumeMoveOrder')
call('Time', 540)
call('Behavior', 1, 42)
call('Charge', 51)
call('GroupAttack', 55, false)
assert.equal(call('Moves'), 0)
call('Charge', 52)
call('GroupAttack', 60, false)
assert.equal(call('Moves'), 0, 'external ownership survives a move and the tactical timeout')
assert.equal(call('Deferred'), 1)
call('Charge', 53)
call('GroupAttack', 70, false)
assert.equal(call('AttackPoint'), 70, 'full magazines release while still docked, absent ability ignored')
assert.equal(call('Resumed'), 1)
// The aircraft deliberately drains the disabled magazine on a loadout change.
call('Loadout', 61)
call('Charge', 52)
call('GroupAttack', 71, true)
assert.equal(call('AttackPoint'), 71, 'inactive empty magazine must not strand a fully armed aircraft')
call('Loadout', 62)
call('GroupAttack', 72, true)
assert.equal(call('AttackPoint'), 71, 'same empty magazine now belongs to the selected loadout')
call('Charge', 51)
call('GroupAttack', 73, false)
assert.equal(call('AttackPoint'), 73, 'changed loadout releases the latest waypoint once ready')
call('Behavior', 2, 41)
call('GroupAttack', 80, true)
assert.equal(call('AttackPoint'), 80, 'the other player has no reservation profile')
// Intern only the actual profile links. The scenarios name the expected active
// ability independently, so swapped/missing mode predicates fail the replay.

if (factsPath) {

  const links = new Map<string, number>()
  function key(id?: string) {
    if (!id) return 0
    if (!links.has(id)) links.set(id, links.size + 100)
    return links.get(id)!
  }
  // Production600 uses EnginePort, not the order port. Exercise the actual
  // ArmyAttackTo here for each profile's ordinary, non-service members.
  // Group identical inputs rather than counting repeated synthetic orders.
  if(orderRoster) {
    const races=Object.keys(facts.$catalog.races)
    const configured:string[]=[]
    const clean=kernel.snapshot()
    for(const race of races) {
      const {profile,types}=facts[race]
      const rules=profile?.busyBehaviors ?? []
      const commands=profile?.chargeCommands ?? []
      const service=new Set<string>()
      for(const rule of rules) {
        if(!rule.returnAbility) continue
        configured.push(rule.charge)
        const spec=commands.find((c:any)=>c.id===rule.charge)
        assert.ok(spec?.units.length,race+' missing charged unit')
        for(const id of spec.units) {
          const list=profile.abilityLists.find((a:any)=>a.id===id)
          assert.ok(list?.links.includes(rule.returnAbility) && list.links.includes(rule.charge),id+' missing return or charge')
          service.add(id)
        }
      }
      const ordinary=types.filter((t:any)=>!t.structure && !t.harvests && t.combat?.attackCommand && !service.has(t.id))
      assert.ok(ordinary.length,race+' no ordinary attack profile')
      kernel.restore(clean)
      call('Reset')
      call('Magazines',0,0)
      call('FlightState',0,0,0)
      call('ClearBusy')
      for(const [i,b] of rules.entries()) {
        call('BusyRule',i,key(b.behavior),key(b.charge),key(b.mode))
        call('Service',i,key(b.returnAbility),0)
      }
      call('GroupAttack',51,false)
      assert.equal(call('Moves'),0,race+' unchanged waypoint')
      call('GroupAttack',52,true)
      assert.equal(call('AttackPoint'),52,race+' initial attack')
      for(const time of [503,506,509]) {
        call('Time',time)
        call('GroupAttack',53,false)
      }
      assert.equal(call('Moves'),1,race+' ordinary order replaced')
      assert.equal(call('Deferred'),0,race+' unexpected service delay')
      assert.equal(call('ReturnOrders'),0)
      call('GroupAttack',54,true)
      assert.equal(call('AttackPoint'),54)
      assert.equal(call('Moves'),2)
      console.log('Order profile',race,'ordinary',ordinary.length,'sample',ordinary[0].id,'service',[...service].join(',')||'-','passed')
    }
    assert.deepEqual(configured.sort(),flight!.commands.map(c=>c.id).sort(),'Return profile and live charge tests differ')
    kernel.restore(clean)
  }
  for (const [race, aircraft, active, inactive, selected] of [
    ['Nod', 'NodVertigo', 'NodVertigoBomb', '', ''],
    ['GDI', 'GDIOrca', 'GDIOrcaRocketsAmmo', 'GDIOrcaSonicAmmo', 'GDIOrcaRocketsLoadoutBuff'],
    ['GDI', 'GDIOrca', 'GDIOrcaSonicAmmo', 'GDIOrcaRocketsAmmo', 'GDIOrcaSonicLoadoutBuff'],
    ['GDI', 'GDIFirehawk', 'GDIFirehawkRocketsAA@Ammo', 'GDIFirehawkBomb', 'GDIFirehawkAALoadout'],
    ['GDI', 'GDIFirehawk', 'GDIFirehawkBomb', 'GDIFirehawkRocketsAA@Ammo', 'GDIFirehawkAGLoadout'],
  ] as const) {
    const { profile, types } = facts[race]
    assert.ok(types.some((t: {id:string}) => t.id === aircraft), aircraft)
    assert.ok(profile.busyBehaviors.length > 0 && profile.busyBehaviors.length <= 8)
    call('Reset')
    call('Magazines', key(active), key(inactive))
    for (const [i, row] of profile.busyBehaviors.entries()) {
      call('BusyRule', i, key(row.behavior), key(row.charge), key(row.mode))
    }
    call('FlightState', key('RTSAirplaneLocked'), key(selected), key(active))
    call('GroupAttack', 81, true)
    assert.equal(call('Deferred'), 1, aircraft + ' approach')
    call('FlightState', key('RTSAirplaneDocked'), key(selected), key(active))
    call('GroupAttack', 82, false)
    assert.equal(call('Moves'), 0, active + ' still reloading')
    call('FlightState', key('RTSAirplaneDocked'), key(selected), key(inactive))
    call('GroupAttack', 83, false)
    assert.equal(call('AttackPoint'), 83, active + ' full with inactive magazine empty')
    assert.equal(call('Resumed'), 1)
    call('GroupAttack', 84, false)
    assert.equal(call('Moves'), 1, 'no second release')
    if (!flight) {
      console.log(aircraft, active, 'profile passed with simulated charge state')
      continue
    }
    const control = kernel.snapshot()
    const exec = (name:string,...args:unknown[])=>kernel.execute('ai.retreat/'+name,args,2_000_000)
    const unitIndex = flight.units.indexOf(aircraft)
    const command = flight.commands.find(row=>row.id===active)
    assert.ok(unitIndex>=0 && command && command.unit==='sample/unit/aircraft'+unitIndex)
    const entity = exec('flightSpawn', BigInt(unitIndex))
    for (const candidate of flight.commands) {
      assert.equal(call('LiveAbility', candidate.key), Number(candidate.id===active || candidate.id===inactive),
        aircraft + ': wrong ability presence for ' + candidate.id)
    }
    const k = BigInt(command.key)
    const count = () => Number(exec('sc2ChargeCount',entity,k))
    const advance = (ticks:number) => { for(let i=0;i<ticks;i++) kernel.advance(1n) }
    call('Reset')
    const initial=flight.loadouts.find(s=>s.id===aircraft && s.initial && s.enter.id===active)
    if(initial) {
      const alternate=flight.loadouts.find(s=>s.id===aircraft && !s.initial)
      assert.ok(alternate && alternate.leave===initial.enter && alternate.enter===initial.leave)
      const clean=kernel.snapshot()
      const left=(c:typeof command)=>Number(exec('sc2ChargeCount',entity,BigInt(c.key)))
      for(const suspend of [true,false]) {
        kernel.restore(clean)
        call('ModeStart',initial.enter.key,initial.leave.key,suspend)
        for(const [i,row] of profile.busyBehaviors.entries()) {
          const c=flight.commands.find(c=>c.id===row.charge)
          call('BusyRule',i,key(row.behavior),c?.key ?? 0,c?.key ?? 0)
          const selectedMode=flight.loadouts.find(s=>s.id===aircraft && s.mode===row.mode)
          if(selectedMode) {
            const cache=selectedMode.cache!
            const previous=flight.loadouts.find(s=>s.id===aircraft && s.mode===cache.from)!
            call('ReadMode',8+i,cache.plane,previous.enter.key,key(cache.ability),cache.delay,key(cache.waiting))
          }
        }
        for(const step of [alternate,initial]) {
          const {enter,leave,ticks}=step
          advance(16*Number(leave.chargeTimeUse)*leave.max)
          assert.equal(left(leave),leave.max)
          assert.equal(call('Equip',leave.key),0)
          const preChoice=kernel.snapshot()
          const plane=step.cache!.plane
          const samePlane=initial.cache!.plane===alternate.cache!.plane
          assert.equal(samePlane,aircraft==='GDIOrca')
          const now=600+Number(step.initial)*130
          const decide=(seen:number,block='',remote=0)=>{
            kernel.restore(preChoice)
            call('Form',4)
            call('ChoiceState',now,block==='retreat',block==='moving')
            call('Dock',block==='airborne' ? 0 : block==='approach' ? key('RTSAirplaneLocked') : key(flight.modifiers[unitIndex].dock))
            if(block==='invalid') call('RejectOrder')
            if(block==='busy') call('Tactical')
            call('Remote',remote,block==='stale')
            call('SeenPlanes',seen)
            call('Forms')
            return call('Ability')
          }
          for(const block of ['retreat','airborne','approach','invalid','busy','moving']) assert.equal(decide(plane,block),0,step.ability+' '+block)
          for(const seen of [0,3,3-plane]) assert.equal(decide(seen),0,step.ability+' planes '+seen)
          decide(0)
          assert.equal(call('Equip',leave.key),0,'already active on dock')
          assert.equal(exec('sc2ChargeSpend',entity,BigInt(leave.key)),true)
          call('ChoiceState',now,false,false)
          call('SeenPlanes',plane)
          call('Forms')
          assert.equal(call('Ability'),0,'defer until active magazine is full')
          assert.equal(decide(0,'stale',plane),0,'stale remote report')
          assert.equal(decide(0,'',3),0,'mixed remote contacts')
          assert.equal(decide(3-plane,'',plane),0,'local target has priority')
          assert.equal(decide(0,'',plane),samePlane ? 0 : key(step.ability),'remote target at dock')
          decide(plane,'airborne')
          assert.equal(call('Equip',enter.key),0,'native gate rejects airborne switch')
          decide(plane,'approach')
          assert.equal(call('Equip',enter.key),0,'reservation alone is not landing')
          const chosen=decide(plane)
          assert.equal(chosen,samePlane ? 0 : key(step.ability),step.ability)
          if(chosen) {
            const accepted=flight.loadouts.find(s=>key(s.ability)===call('ActiveOrder'))
            assert.equal(accepted,step)
            assert.equal(call('Equip',accepted.enter.key),1)
            call('Time',now+step.cache!.delay-1)
            call('SeenPlanes',plane)
            call('Forms')
            assert.equal(call('Ability'),0,'no repeat while equipping')
          }
          console.log('Forms',step.ability,'planes',plane,chosen ? 'selected' : 'same plane held','guards passed')
          if(!chosen) assert.equal(call('Equip',enter.key),1) // Explicit control for same-plane modes.
          advance(ticks-1)
          assert.equal(call('EquipStep'),leave.key)
          assert.equal(call('Equipping'),1)
          assert.equal(call('Equip',enter.key),0)
          // Even after the tactical order window expires, no takeoff during preparation.
          call('Time',now+step.cache!.delay-1)
          call('GroupAttack',95,true)
          assert.equal(call('Moves'),0)
          assert.equal(call('Deferred'),1)
          const before=kernel.snapshot()
          // Dock is lost during preparation: UI orders must wait for the behavior,
          // then resume even if no airport remains for the new magazine.
          call('Dock',0)
          call('GroupAttack',94,false)
          assert.equal(call('Moves'),0)
          advance(1)
          assert.equal(call('EquipStep'),enter.key)
          call('GroupAttack',93,false)
          assert.equal(call('Resumed'),1)
          assert.equal(call('AttackPoint'),93)
          kernel.restore(before)
          const drain=()=>{
            for(let t=0;t<=leave.max;t++) {
              advance(1)
              assert.equal(call('EquipStep'),enter.key)
              assert.equal(call('Equipping'),0)
              assert.equal(left(leave),Math.max(0,leave.max-t-1-Number(t>=1)))
            }
            return kernel.snapshot()
          }
          const end=drain()
          kernel.restore(before)
          assert.deepEqual(drain(),end)
          assert.equal(left(enter),suspend ? 0 : enter.max)
          const docked=kernel.snapshot()
          if(!suspend) {
            call('GroupAttack',96,false)
            assert.equal(call('AttackPoint'),96,'already full on expiry')
            assert.equal(call('Resumed'),1)
            kernel.restore(docked)
            assert.equal(exec('sc2ChargeSpend',entity,BigInt(enter.key)),true)
          }
          call('GroupAttack',96,false)
          assert.equal(call('Moves'),0)
          assert.equal(call('Deferred'),1)
          advance(1)
          exec('flightPeriodic',entity,true)
          const start=left(enter)
          let elapsed=1
          while(left(enter)<enter.max && elapsed<=16*Number(enter.chargeTimeUse)*enter.max) {
            advance(1)
            elapsed++
          }
          assert.equal(left(enter),enter.max)
          call('GroupAttack',97,false)
          assert.equal(call('AttackPoint'),97)
          assert.equal(call('Resumed'),1)
          console.log(step.ability,'airborne and approach refused, docked switch, dock loss and deferred attack passed, suspend',suspend,'switch ticks',ticks,'previous pool drained, active',start,'of',enter.max,'dock ticks',elapsed,'replay passed')
          call('GroupAttack',97,false)
          assert.equal(call('Moves'),1,'one release only')
          call('Dock',0)
          exec('flightPeriodic',entity,false)
          call('Reset')
          const modifier=flight.modifiers[unitIndex]
          if(!modifier.triggers.some((c:any)=>c.id===enter.id)) {
            const launched=kernel.snapshot()
            // Same flight time and one missing active charge after a real mode transition.
            advance(16*Number(leave.chargeTimeUse)*leave.max)
            assert.equal(left(leave),suspend ? 0 : leave.max)
            assert.equal(left(enter),enter.max)
            assert.equal(exec('sc2ChargeSpend',entity,BigInt(enter.key)),true)
            call('Dock',key(modifier.dock))
            advance(1)
            exec('flightPeriodic',entity,true)
            const expected=1+Math.ceil((Number(enter.chargeTimeUse)*16-1)/(suspend ? modifier.multiplier : 1))
            advance(expected-2)
            call('GroupAttack',98,true)
            assert.equal(call('Deferred'),1)
            assert.equal(left(enter),enter.max-1)
            advance(1)
            call('GroupAttack',99,false)
            assert.equal(left(enter),enter.max)
            assert.equal(call('Resumed'),1)
            assert.equal(call('AttackPoint'),99)
            console.log(step.ability,'after round trip, inactive',left(leave),'single refill ticks',expected)
            kernel.restore(launched)
          }
        }
      }
      kernel.restore(clean)
    }
    const other = flight.commands.find(row=>row.id===inactive)
    if (inactive) {
      assert.ok(other && other.unit===command.unit && other.chargeLink!==command.chargeLink)
      exec('sc2ChargeSetRate',entity,BigInt(other.key),0n)
      assert.equal(exec('sc2ChargeCount',entity,BigInt(other.key)),0n)
    }
    call('Magazines',0,0) // A selected aircraft must use the profile lookup, even for an empty magazine.
    for (const [i,row] of profile.busyBehaviors.entries()) {
      call('BusyRule',i,key(row.behavior),flight.commands.find(c=>c.id===row.charge)?.key ?? 0,key(row.mode))
    }
    assert.equal(count(),command.start)
    const period=Number(command.chargeTimeUse)*16
    if (command.start<command.max) advance(Number(command.timeStart)*16+(command.max-command.start-1)*period)
    assert.equal(count(),command.max)
    const mod=flight.modifiers[unitIndex]
    assert.equal(mod.dock,'RTSAirplaneDocked')
    if(other && !mod.triggers.some((c:any)=>c.id===active)) {
      const before=kernel.snapshot()
      for(const full of [true,false]) {
        if(full) exec('sc2ChargeSetRate',entity,BigInt(other.key),1n)
        advance(Number(other.chargeTimeUse)*16*other.max)
        exec('sc2ChargeSetRate',entity,BigInt(other.key),0n)
        assert.equal(exec('sc2ChargeCount',entity,BigInt(other.key)),full ? BigInt(other.max) : 0n)
        assert.equal(exec('sc2ChargeSpend',entity,k),true)
        call('FlightState',key(mod.dock),key(selected),0)
        advance(1)
        exec('flightPeriodic',entity,true)
        const ticks=1+Math.ceil((period-1)/(full ? 1 : mod.multiplier))
        advance(ticks-2)
        assert.equal(count(),command.max-1)
        advance(1)
        assert.equal(count(),command.max)
        console.log(active,full ? 'full' : 'empty',inactive,'single refill ticks',ticks)
        kernel.restore(before)
      }
    }
    const row=profile.chargeEffects[aircraft]
    const signal=arrive && row.landing.launches
      ? (await import('./flight-landing.mts')).returnSignal(row,command) : undefined
    const serviceIndex=profile.busyBehaviors.findIndex((b:any)=>b.charge===active && b.returnAbility)
    if(serviceIndex>=0 && arrive && signal) {
      const service=profile.busyBehaviors[serviceIndex].returnAbility
      assert.equal(row.landing.commands.find((c:any)=>c.branches).ability.entityId,service)
      const full=kernel.snapshot()
      const configure=(present=true)=>{
        for(const [i,b] of profile.busyBehaviors.entries()) call('Service',i,key(b.returnAbility),present?key(service):0)
        call('FlightState',0,key(selected),0)
      }
      configure()
      call('GroupAttack',78,true)
      assert.equal(call('AttackPoint'),78,'full active magazine must ignore drained alternate')
      kernel.restore(full)
      configure()
      for(let i=0;i<command.max;i++) assert.equal(exec('sc2ChargeSpend',entity,k),true)
      const dry=kernel.snapshot()
      configure(false)
      call('GroupAttack',79,true)
      assert.equal(call('AttackPoint'),79,'absent service command must not hold a unit')
      kernel.restore(dry)
      call('GroupAttack',80,false)
      assert.equal(call('Deferred'),1,'unchanged waypoint must still detect an empty active magazine')
      assert.equal(call('Moves'),0)
      const poll=(seconds:number,x:number,refresh=false)=>{
        advance(16*seconds)
        elapsed+=seconds
        call('Time',500+elapsed)
        call('GroupAttack',x,refresh)
      }
      let elapsed=0
      poll(2,81)
      assert.equal(call('ReturnOrders'),0)
      const expired=kernel.snapshot()
      call('ReturnActive',true,false)
      poll(1,82,true)
      assert.equal(call('ReturnOrders'),0,'do not replace pending return')
      kernel.restore(expired)
      elapsed=2
      call('ChangeHandle')
      poll(1,83)
      assert.equal(call('ReturnOrders'),0,'stale deferred order crossed handles')
      assert.equal(call('Moves'),0)
      kernel.restore(expired)
      elapsed=2
      call('ReturnActive',false,true)
      poll(1,84)
      assert.equal(call('ReturnOrders'),1)
      poll(2,85,true)
      assert.equal(call('ReturnOrders'),1,'retry spam')
      poll(1,86)
      const recovered=count()>0
      assert.equal(call('ReturnOrders'),recovered?1:2)
      if(!recovered) poll(3,87)
      assert.equal(call('AttackPoint'),recovered?86:87)
      assert.equal(call('Resumed'),1)
      assert.equal(call('Moves'),1)
      poll(1,88,true)
      assert.equal(call('ReturnOrders'),recovered?1:2,'exhausted retry budget restarted')
      kernel.restore(expired)
      elapsed=2
      const retryAndLand=()=>{
        poll(1,89)
        assert.equal(call('ReturnOrders'),1)
        assert.equal(count(),0)
        const slot=arrive.reserve(aircraft,signal.duration)
        call('FlightState',key('RTSAirplaneLocked'),key(selected),0)
        poll(1,90,true)
        const result=arrive(aircraft,slot,advance,()=>{
          call('GroupAttack',91,false)
          assert.equal(call('Moves'),0)
        })
        call('Dock',key(result.dock))
        advance(1)
        exec('flightPeriodic',entity,true)
        let waited=0
        while(count()<command.max && waited<period*command.max) {
          call('GroupAttack',92,false)
          assert.equal(call('Moves'),0)
          advance(1)
          waited++
        }
        assert.equal(count(),command.max)
        call('GroupAttack',93,false)
        assert.equal(call('AttackPoint'),93)
        assert.equal(call('ReturnOrders'),1)
        assert.equal(call('Resumed'),1)
        return kernel.snapshot()
      }
      const completed=retryAndLand()
      kernel.restore(expired)
      elapsed=2
      assert.deepEqual(retryAndLand(),completed)
      console.log(aircraft,active,'expired autocast, pending, missing, handle reuse, rejected x'+(recovered?1:2),
        recovered?'airborne refill':'budget released','and retry landing replay passed')
      kernel.restore(full)
    }
    const expendAndReturn=()=>{
      assert.equal(count(),command.max)
      if(signal) assert.equal(signal(count()),false)
      for(let i=0;i<command.max;i++) {
        assert.equal(exec('sc2ChargeSpend',entity,k),true)
        if(signal) assert.equal(signal(count()),i===command.max-1,active+' early or absent return')
      }
      assert.equal(exec('sc2ChargeSpend',entity,k),false)
      assert.equal(count(),0)
      let reserved=1
      if(signal) {
        advance(signal.delay)
        assert.ok(signal(count()),active+' signal lost before autocast')
        reserved=arrive!.reserve(aircraft,signal.duration)
      }
      call('FlightState',key('RTSAirplaneLocked'),key(selected),0)
      return reserved
    }
    const firstSlot=expendAndReturn()
    if(signal) console.log(aircraft,active,'empty-only return after',command.max,'charges, delay',signal.delay,'window',signal.duration,'alternate pad',firstSlot)
    call('GroupAttack',91,true)
    const approach=16
    advance(approach)
    let landingTicks=0
    let depart:((idle:boolean)=>{releaseTicks:number,ascentTicks:number}|null)|undefined
    if(arrive) {
      const arrival=kernel.snapshot()
      for(let slot=1;slot<=4;slot++) {
        kernel.restore(arrival)
        const result=arrive(aircraft,slot,advance,()=>{
          call('GroupAttack',92,false)
          assert.equal(call('Moves'),0,'order replaced during descent')
          assert.equal(call('Deferred'),1)
        })
        landingTicks=result.ticks
        depart=result.depart
        assert.equal(result.dock,mod.dock)
        call('Dock',key(result.dock))
        call('GroupAttack',92,false)
        assert.equal(call('Moves'),0,'empty magazine released at touchdown')
      }
      console.log(aircraft,active,'4 pad slots finalized after',landingTicks,'ticks of protected descent')
    } else call('FlightState',key(mod.dock),key(selected),0)
    call('GroupAttack',92,false)
    assert.equal(call('Moves'),0)
    // Exercise both clocks independently of whether the mod actually applies
    // a speed modifier. The AA and AG behaviors need separate SC2 observation.
    const docked=kernel.snapshot()
    // A cancelled reservation releases the current target even if the magazine is empty.
    call('FlightState',0,key(selected),0)
    call('GroupAttack',95,false)
    assert.equal(call('AttackPoint'),95)
    assert.equal(call('Resumed'),1)
    assert.equal(count(),0)
    console.log(aircraft,active,'5 live ability checks and release after cancellation passed')
    for (const source of ['control1','control5','catalog']) {
      const rate=source==='catalog' ? mod.multiplier : source==='control5' ? 5 : 1
      kernel.restore(docked)
      const delay=source==='catalog' ? 1 : 0
      if(delay) {
        advance(delay)
        exec('flightPeriodic',entity,true)
      } else exec('sc2ChargeSetRate',entity,k,BigInt(rate))
      const reload=delay+Math.ceil((period*command.max-(signal?.delay ?? 0)-approach-landingTicks-delay)/rate)
      advance(reload-delay-1)
      call('GroupAttack',93,false)
      assert.equal(call('Moves'),0)
      assert.equal(count(),command.max-1)
      const saved=kernel.snapshot()
      const launch=()=>{
        advance(1)
        call('GroupAttack',94,false)
        assert.equal(call('AttackPoint'),94)
        assert.equal(call('Resumed'),1)
        assert.equal(count(),command.max)
        if (other) assert.equal(exec('sc2ChargeCount',entity,BigInt(other.key)),0n)
        if(delay) {
          call('FlightState',0,key(selected),0)
          exec('flightPeriodic',entity,false)
          if(depart) {
            const timing=depart(false)
            assert.ok(timing)
            advance(timing.releaseTicks)
            advance(timing.ascentTicks)
            assert.equal(count(),command.max)
          }
        } else exec('sc2ChargeSetRate',entity,k,1n)
        assert.equal(exec('sc2ChargeSpend',entity,k),true)
        if(delay) {
          advance(period-1)
          assert.equal(count(),command.max-1)
          advance(1)
          assert.equal(count(),command.max)
        }
        return kernel.snapshot()
      }
      const after=launch()
      kernel.restore(saved)
      assert.deepEqual(launch(),after)
      if(delay && depart && arrive) {
        // No Reset or fixture reload between the two sorties.
        const again=()=>{
          const slot=expendAndReturn()
          call('GroupAttack',96,true)
          assert.equal(call('Deferred'),2)
          advance(approach)
          const next=arrive(aircraft,slot,advance,()=>{
            call('GroupAttack',97,false)
            assert.equal(call('AttackPoint'),94)
            assert.equal(call('Deferred'),2)
          })
          assert.equal(next.ticks,landingTicks)
          call('Dock',key(next.dock))
          advance(1)
          exec('flightPeriodic',entity,true)
          advance(reload-2)
          assert.equal(count(),command.max-1)
          call('GroupAttack',98,false)
          assert.equal(call('AttackPoint'),94)
          assert.equal(call('Resumed'),1)
          advance(1)
          assert.equal(count(),command.max)
          call('GroupAttack',99,false)
          assert.equal(call('AttackPoint'),99)
          assert.equal(call('Resumed'),2)
          const timing=depart(false)
          assert.ok(timing)
          call('FlightState',0,key(selected),0)
          exec('flightPeriodic',entity,false)
          advance(timing.releaseTicks+timing.ascentTicks)
          assert.equal(exec('sc2ChargeSpend',entity,k),true)
          assert.equal(count(),command.max-1)
          return kernel.snapshot()
        }
        const second=again()
        kernel.restore(after)
        assert.deepEqual(again(),second)
        console.log(aircraft,active,'second service on same handle, latest order resumed twice and second spend replay passed')
      }
      if(delay && depart) console.log(aircraft,active,'accepted order fixture, release +1, ascent +12, post-ascent spend replay passed')
      console.log(aircraft,active,source,'UVB charge pool, approach',approach,'landing',landingTicks,'rate',rate,'dock ticks',reload,'replay passed')
    }
    kernel.restore(control)
  }
  assert.deepEqual(facts.Scrin.profile.busyBehaviors ?? [], [])
}
call('Behavior', 1, 0)
call('Reset')
assert.equal(call('Retreating'), 1)
assert.equal(call('Member'), 1)
call('Wave', 7)
assert.equal(call('Member'), 1)
call('Wave', 0)
assert.equal(call('Member'), 0)
call('Wave', 1)
assert.equal(call('Member'), 0)
call('Mode', 2)
assert.equal(call('Retreating'), 0)
call('Finish', 523, 2, 1)
assert.equal(call('Until'), 530)
assert.equal(call('Done'), 0)
call('Finish', 530, 2, 1)
assert.equal(call('Until'), 0)
assert.equal(call('Expired'), 1)
call('Finish', 531, 2, 0)
assert.equal(call('Done'), 0)
call('Reset')
call('Finish', 520, 2, 0)
assert.equal(call('Done'), 1)
assert.equal(call('Until'), 0)
call('Reset')
call('Finish', 520, 0, 0)
assert.equal(call('Until'), 530)
call('Finish', 530, 0, 0)
assert.equal(call('Done'), 0)
assert.equal(call('Expired'), 1)

call('Reset')
call('Move')
assert.equal(call('Moves'), 0)
call('Form', 1)
call('Move')
assert.equal(call('Moves'), 1)
call('Repeat', true)
call('Move')
assert.equal(call('Moves'), 1)

call('Reset')
call('Mode', 1)
assert.equal(call('SelectAim'), 0)
call('Remember')
assert.equal(call('SelectAim'), 1)
call('AlternateBlocked', true)
assert.equal(call('SelectAim'), 0)
call('AlternateBlocked', false)
call('Time', 645)
assert.equal(call('SelectAim'), 1)
call('Time', 740)
assert.equal(call('SelectAim'), 0)
call('Reset')
call('Mode', 1)
call('FoeX', 15)
call('Remember')
assert.equal(call('SelectAim'), 0)

call('Reset')
call('Mode', 1)
call('AddThirdAim')
assert.equal(call('SelectAim'), 0)
call('Remember')
assert.equal(call('SelectAim'), 1)
call('Time', 520)
call('FoeX', 75)
call('Remember')
assert.equal(call('SelectAim'), 2, 'a second failed assault leaves the first objective penalized')
call('Time', 740)
assert.equal(call('SelectAim'), 0, 'the first failure expires independently of the second')

call('Reset')
call('Mode', 1)
for (const [second, x] of [[500, 20], [510, 50], [520, 80], [530, 110], [535, 51], [540, 140]]) {
  call('Time', second)
  call('FailAt', x)
}
assert.equal(call('Cost', 1, 20), 0, 'a fifth distinct failure replaces the oldest entry')
assert.equal(call('Cost', 1, 50), 63, 'a nearby failure refreshes the existing entry')
assert.equal(call('Cost', 1, 65), 63, 'overlapping failures do not stack the cost')
assert.equal(call('Cost', 1, 140), 65)
assert.equal(call('Cost', 2, 140), 0, 'the memory is private to each computer player')
call('Island', 1)
call('FailAt', 170)
assert.equal(call('Cost', 1, 170), 0, 'an island fallback position is not an assault objective')

call('Reset')
call('Siege')
assert.equal(call('Ability'), 8)
call('Reset')
call('Mode', 2)
call('Siege')
assert.equal(call('Ability'), 0)
call('Reset')
call('Position', 13)
call('Siege')
assert.equal(call('Ability'), 0)
call('Reset')
call('Form', 1)
call('Siege')
assert.equal(call('Ability'), 0)
call('Wave', 0)
call('Siege')
assert.equal(call('Ability'), 7)
call('Reset')
call('Form', 3)
call('Forms')
assert.equal(call('Ability'), 9)
call('Reset')
call('Form', 3)
call('Mode', 2)
call('Forms')
assert.equal(call('Ability'), 0)
call('Reset')
assert.equal(call('Looked', 2, true), 0)
assert.equal(call('ScoutPick'), 2, 'a cheap unit in an immobile form cannot scout')
assert.equal(call('ScoutJob', 0), 0)
assert.equal(call('ScoutAssigned'), 2)
call('Position', 50)
assert.equal(call('Looked', 2, false), 0, 'reaching the objective closes the assignment')
assert.equal(call('ScoutJob', 1), 0)
assert.equal(call('Looked', 2, true), 1, 'arrival supplies a fresh look')

call('Reset')
call('AssignAirGuard')
assert.equal(call('Looked', 2, true), 1, 'planning continues when there is nobody free to scout')
assert.equal(call('ScoutOrders'), 0, 'the air guard remains available for base defence')

call('Reset')
call('ScoutReject', true)
assert.equal(call('Looked', 2, true), 0)
assert.equal(call('ScoutAssigned'), 0, 'a rejected order does not create an active scout')
assert.equal(call('ScoutJob', 1), 0)
assert.equal(call('ScoutFailures'), 1)
assert.equal(call('ScoutDanger'), 0, 'an order refusal reveals no enemy position')
call('Time', 505)
assert.equal(call('Looked', 2, true), 0)
assert.equal(call('ScoutOrders'), 1, 'the existing cooldown throttles rejected orders')
call('Time', 520)
call('ScoutReject', false)
assert.equal(call('Looked', 2, true), 0)
assert.equal(call('ScoutAssigned'), 2)
call('ScoutAlive', false)
assert.equal(call('Looked', 2, false), 0)
assert.equal(call('ScoutAssigned'), 0)
assert.equal(call('ScoutDanger'), 1, 'only a lost scout marks a danger zone')

call('Reset')
assert.equal(call('Looked', 1, true), 1, 'with no movable fighter, use the existing no-scout fallback')
assert.equal(call('ScoutOrders'), 0)

call('Reset')
call('ScoutDetour', true)
assert.equal(call('Looked', 2, true), 0)
assert.equal(call('ScoutAssigned'), 2)
assert.equal(call('ScoutRoutes'), 1)
call('Time', 501)
assert.equal(call('Looked', 2, false), 0)
assert.equal(call('ScoutRoutes'), 2, 'an idle scout retries its detour')
assert.equal(call('ScoutOrders'), 0, 'a detour retry does not send a direct move through danger')

call('Reset')
call('Form', 1)
call('Tactical')
call('Move')
assert.equal(call('Moves'), 0, 'the retreat must not replace a move or ability at the front of the tactical queue')
call('ResumeOldOrder')
call('Move')
assert.equal(call('Moves'), 1, 'the retreat resumes towards its rally when the tactical order releases the unit')

call('Reset')
call('Form', 1)
call('Tactical')
call('ResumeMoveOrder')
call('Move')
assert.equal(call('Moves'), 1, 'a prior move to a different point is distinct from the finished dodge')

call('Reset')
call('Tactical')
call('GroupAttack', 50, true)
assert.equal(call('Moves'), 0, 'the army update cannot interrupt an active tactical order')
call('GroupAttack', 70, false)
assert.equal(call('Moves'), 0)
assert.equal(call('Deferred'), 1, 'consecutive busy samples produce one deferral')
call('ResumeOldOrder')
call('GroupAttack', 70, false)
assert.equal(call('AttackPoint'), 70, 'once the old order resumes, the unit receives the current army waypoint')
call('GroupAttack', 70, false)
assert.equal(call('Moves'), 1, 'retry clears after the new order')
assert.equal(call('Resumed'), 1)

call('Reset')
call('Tactical')
call('GroupAttack', 50, true)
call('ChangeHandle')
call('GroupAttack', 50, false)
assert.equal(call('Moves'), 0, 'a new unit in the same slot does not inherit a deferred order')
assert.equal(call('Resumed'), 0)

call('Reset')
call('RejectOrder')
call('GroupAttack', 50, true)
call('GroupAttack', 50, false)
assert.equal(call('Moves'), 1, 'a non-tactical rejection does not create a new retry loop')
assert.equal(call('Deferred'), 0)

assert.equal(call('AreaForecast', 1, 7, 10, 100), 10)
assert.equal(call('AreaForecast', 1, 8, 25, 100), 25)
assert.equal(call('AreaForecast', 1, 7, 11, 104), 13, 'another carrier does not replace the first observation')
assert.equal(call('AreaForecast', 2, 7, 11, 104), 11, 'a player cannot use another player\'s observation')
assert.equal(call('AreaForecast', 1, 7, 12, 116), 12, 'a gap in observations invalidates the velocity')
assert.equal(call('AreaForecast', 1, 7, 20, 120), 20, 'a large position jump does not predict a dash')
assert.equal(call('AreaForecast', 1, 10, 48, 120), 48)
assert.equal(call('AreaForecast', 1, 10, 49, 124), 49, 'a cliff boundary limits the projected danger')
assert.equal(call('AreaAcrossCliff', 1, 11, 48, 120), 48)
assert.equal(call('AreaAcrossCliff', 1, 11, 49, 124), 51, 'an area that crosses cliffs still projects its carrier')
assert.equal(call('AreaAlong', 3, 2, 4, 0), 75)
assert.equal(call('AreaAlong', 7, 2, 4, 0), 100)
assert.equal(call('AreaAlong', -2, 2, 4, 0), 0)
assert.equal(call('AreaClosest', 13, 10, 10), 10, 'a stationary area has one threat centre')
assert.equal(call('AreaClosest', 13, 10, 14), 13, 'an exit clear of the old centre can still lie in the path')

console.log('Retreat, siege, target selection, scouting, external order ownership, tactical orders and visible area projection passed')

