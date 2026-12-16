
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync as read, writeFileSync as write } from 'node:fs'
import { MODKIT_ROOT, modkit } from '../workspace.mjs'
import type { CatalogFacts } from './catalog-facts.ts'
import { raidWeaponStats, selectAirRaces } from './air-raid-outcome.mts'

const imports = {
  projection: 'modkit-extensions-blizzard/starcraft2/modules/galaxy/services/runtime/boolean-projection.ts',
  authored: 'modkit-extensions-blizzard/starcraft2/modules/runtime/services/galaxy-authored-profile.ts',
  compiler: 'multiverse/runtime/compiler/index.ts',
  int: 'multiverse/runtime/compiler/signed-integer.ts',
  uvb: 'multiverse/specs/tools/uvb-binary.mjs',
  verifier: 'multiverse/runtime/test/verified-composition.ts',
  binding: 'multiverse/runtime/host/bindings.ts',
  host: 'multiverse/runtime/host/kernel.ts',
  paths: 'multiverse/runtime/tools/kernel-artifacts.ts',
}
const { captureGalaxyRuntimeSources } = await import(modkit(imports.projection))
const { prepareAuthoredGalaxyProgram } = await import(modkit(imports.authored))
const { compileLuau } = await import(modkit(imports.compiler))
const { SIGNED32_ARITHMETIC_LUAU_SOURCE } = await import(modkit(imports.int))
const { encodeUvb } = await import(modkit(imports.uvb))
const { verifiedScalarComposition } = await import(modkit(imports.verifier))
const { compileVerifiedScalarBindings } = await import(modkit(imports.binding))
const { KernelBridge } = await import(modkit(imports.host))
const { runtimeArtifactPaths } = await import(modkit(imports.paths))

// Drive the actual catalogue selector and local air deficit rule with a simulated economy.
const army = read(new URL('../Army.galaxy', import.meta.url), 'utf8').replaceAll('\r\n', '\n')
const economy = read(new URL('../Economy.galaxy', import.meta.url), 'utf8').replaceAll('\r\n', '\n')
const model = read(new URL('../UnitModel.galaxy', import.meta.url), 'utf8').replaceAll('\r\n', '\n')
const stockConfig = read(new URL('../race-config.json', import.meta.url))
const fallbackSupport: Record<string, { support?: string[] }> = JSON.parse(stockConfig.toString('utf8')).races
const take = (source: string, name: string) => {
  const part = source.match(new RegExp('^(?:bool|int|fixed|void) libCCAI_gf_' + name + '\\([^\\n]*\\) \\{[\\s\\S]+?^\\}', 'mu'))
  assert.ok(part, 'Missing ' + name)
  return part[0]
}
const placement = ['EcoPlaceForSiteRange', 'EcoPlaceForSite'].map(name => take(economy, name))
const pending = ['EcoPendingCount', 'EcoPendingAdd', 'EcoPendingSeen', 'EcoPendingOf', 'EcoBuildGas', 'EcoSpendableGas', 'EcoAfford'].map(name => take(economy, name))
const pendingState = economy.match(/^(?:int|fixed)\[128\] libCCAI_Pending\w+;$/gmu)
assert.ok(pendingState?.length, 'Missing construction ledger')
const parts = ['ArmyMoney', 'ArmyAirRaider', 'ArmyAirDeficit', 'ArmyAirReview', 'ArmyAirGuardEligible', 'ArmyAirGuardPlan',
  'ArmyAirGuardOrder', 'StrategyDefenceHits',
  'StrategyDefenceType', 'StrategyDefenceRole'].map(name => take(army, name)).join('\n')
const constants = army.match(/^const (?:int|fixed) libCCAI_(?:PW_Guard|PW_Detach|PW_Danger|ARMY_DangerRange|ARMY_AirWarningRange|ARMY_AirWarningCover|ARMY_HarassMemory|ARMY_Threat|ARMY_Outmatched) = [0-9.]+;$/gmu)
assert.equal(constants?.length, 9)
const buildConstants = (army + '\n' + economy).match(/^const int libCCAI_(?:ARMY_(?:MakersPerHall|Surplus)|ECO_BuildSlack|JOB_(?:Build|Gather)|WHY_(?:NoSlot|NoMaker|NoPlace|OutOfReach|OrderRefused)) = [0-9]+;$/gmu)
assert.equal(buildConstants?.length, 10)
const fixture = [
  ...constants, ...buildConstants!, ...pendingState,
  'const int libCCAI_MAKE_Build = 1;',
  'int libCCAI_EcoReserve;',
  'int[16] libCCAI_EcoArmyWant;', 'int[16] libCCAI_EcoSaving;',
  'int[16] libCCAI_EcoMineralCapacity;',
  'int[16] libCCAI_TechKnownCount;',
  'int[128] libCCAI_TechKnown;',
  'fixed[64] libCCAI_SiteX;',
  'fixed[64] libCCAI_SiteY;',
  'int libCCAI_SiteCount;', 'int[64] libCCAI_SiteOwner;', 'bool[64] libCCAI_SiteHallReady;',
  'int[64] libCCAI_SiteHall;',
  'int[16] libCCAI_ArmyAirGuardSite;', 'int[16] libCCAI_ArmyAirReserve;',
  'fixed[16] libCCAI_ArmyAirGuardX;', 'fixed[16] libCCAI_ArmyAirGuardY;',
  'int[16] libCCAI_ArmyAirMemorySite;', 'int[16] libCCAI_ArmyAirMemoryUntil;', 'int[16] libCCAI_ArmyAirMemoryLife;',
  'int[16] libCCAI_ArmyAirMemoryRaiders;', 'int[16] libCCAI_ArmyAirMemoryReach;', 'int[16] libCCAI_ArmyAirPreparedUntil;',
  'bool[16] libCCAI_EcoAirPlacement;',
  'fixed[16] libCCAI_ArmyAirGuardRadius;', 'int[16] libCCAI_ArmyAirGuardStamp;', 'bool[64] libCCAI_UnitAirGuard;',
  'int[64] libCCAI_UnitAirInterceptTag;', 'int[16] probeIntercept;', 'int[16] probeInterceptCount;', 'bool rejectIntercept;',
  'const int libCCAI_JOB_None = 0;', 'bool guardCase;', 'int guardCount;',
  'int[16] probeType;', 'bool[16] probeReady;', 'bool[16] probePath;',
  'fixed[16] probeX;', 'fixed[16] probeY;', 'fixed[16] targetX;', 'fixed[16] targetY;', 'int[16] probeOrders;',
  'int[48] probeHits;', 'int[672] probeFight;', 'bool guardPassable;',
  'bool[16] libCCAI_EcoAirContact;', 'fixed[16] libCCAI_EcoAirContactX;', 'fixed[16] libCCAI_EcoAirContactY;',
  'int[64] libCCAI_SiteDangerUntil;', 'fixed[64] libCCAI_SiteDangerX;', 'fixed[64] libCCAI_SiteDangerY;',
  'int libCCAI_SiteResourceCount;', 'int[64] libCCAI_SiteResourceSite;',
  'fixed[64] libCCAI_SiteResourceX;', 'fixed[64] libCCAI_SiteResourceY;',
  'int[128] libCCAI_ModelRange;', 'int[128] libCCAI_ModelKind;', 'int[128] libCCAI_ModelType;',
  'int[128] libCCAI_ModelCostA;', 'int[128] libCCAI_ModelCostB;',
  'int[128] libCCAI_ModelTime;', 'int[128] libCCAI_ModelSupply;', 'int[128] libCCAI_ModelProvides;', 'bool[128] libCCAI_ModelConsumes;',
  'int[16] libCCAI_ModelOutpost;', 'int[16] libCCAI_CfgCalled;',
  'int[16] libCCAI_ArmyPlaceSite;', 'int[16] libCCAI_ArmyAirDefSite;', 'int[16] libCCAI_StratDefType;',
  'int[16] libCCAI_ArmyAirTargetLife;',
  'int[16] libCCAI_StratDefences;', 'const int libCCAI_STRAT_Defences = 1;',
  'int[16] libCCAI_EcoHome;', 'int[16] libCCAI_StratAt;', 'bool[16] libCCAI_ArmyAirWarning;',
  'int[16] libCCAI_FoeAirWorth;', 'int[16] libCCAI_FoeValue;', 'int[16] libCCAI_ArmyPowerKnown;',
  'int[16] libCCAI_WatchAlertAt;', 'int[16] libCCAI_EcoRushUntil;', 'int[16] libCCAI_EcoHarassAt;', 'int[16] libCCAI_EcoHarassSite;',
  'bool reservedForCounter;', 'int budgetSeconds;', 'int budgetMinerals;',
  'bool libCCAI_gf_ArmyAirBuildBudget(int p, int count, int a, int b, int seconds) {',
  '    budgetSeconds = seconds; budgetMinerals = a; return !reservedForCounter;',
  '}',
  'int[16] libCCAI_TechMorphAt;', 'int[16] libCCAI_TechMorphHoldUnit;', 'int[16] libCCAI_TechMorphRejected;',
  'int[16] libCCAI_TechMorphPendingForm;', 'int[16] libCCAI_TechMorphs;', 'int[16] libCCAI_TechWantA;', 'int[16] libCCAI_TechWantB;',
  'int[16] libCCAI_TechLast;', 'int[16] libCCAI_EcoMorphMaker;', 'int[16] libCCAI_EcoMorphBorn;', 'int[16] libCCAI_EcoMorphUntil;',
  'int[64] libCCAI_port_UnitBorn;',
  'int[16] libCCAI_EcoHalls;', 'int[16] libCCAI_EcoYardFull;', 'int[16] libCCAI_EcoHallBlock;', 'int[16] libCCAI_EcoLookUnit;',
  'int[128] libCCAI_EcoWhy;', 'int[128] libCCAI_EcoRefusedBuilder;', 'int[4] libCCAI_DbgB;',
  'int[64] libCCAI_UnitJob;', 'int[64] libCCAI_UnitNode;', 'int[64] libCCAI_NodeWorkers;',
  'const int libCCAI_ROLE_Worker = 1;',
  'int[512] libCCAI_ModelMaker;', 'const int libCCAI_ROLE_Deployed = 5;',
  'const int libCCAI_ROLE_None = 0;', 'const int libCCAI_ROLE_Hall = 2;', 'const int libCCAI_ROLE_Supply = 3;',
  'const int libCCAI_ROLE_Factory = 6;', 'const int libCCAI_ROLE_Tech = 7;',
  'int libCCAI_EcoPlaceSkip;', 'fixed libCCAI_EcoPlaceX;', 'fixed libCCAI_EcoPlaceY;',
  'bool unsafeOnly;', 'bool blockedLocal;', 'int clock;',
  'native int FixedToInt(fixed value);', 'native fixed IntToFixed(int value);',
  'native fixed ProbeDistance(fixed x, fixed y, fixed tx, fixed ty);',
  'int cash;',
  'int gas;',
  'bool highReady;',
  'bool lowReady;',
  'bool existingCore;',
  'int highPath;',
  'int lowPath;',
  'int lowCost;',
  'int airGuard;',
  'int guardType;',
  'bool guardReady;',
  'fixed guardX;',
  'fixed guardY;', 'int rearType;', 'bool rearReady;', 'fixed rearX;', 'fixed rearY;', 'int completedDefences;', 'int aircraftGroundReach;',
  'bool separateBuilder;',
  'fixed airX;',
  'fixed airY;', 'int contactHits;', 'int contactCostA;', 'int contactCostB;', 'bool contactFlies;',
  'bool catalogue;', 'bool builderStructure;', 'bool buildReady;', 'fixed builderX;', 'fixed builderY;',
  'int recipeCount;', 'int[2] recipeHits;', 'int[2] recipeMinerals;', 'int[2] recipeGas;', 'int[2] recipeTime;',
  'int[2] recipeRange;', 'int[2] recipeAirReach;', 'bool[2] recipeConsumes;',
  'bool morphReady;', 'int morphCount;', 'int morphBaseFood;', 'int[4] morphFinalFood;',
  'int[4] morphA;', 'int[4] morphB;', 'int[4] morphHits;', 'int[4] morphAirReach;', 'int[4] morphTime;',
  'int morphOrders;', 'int morphUid;', 'int morphForm;', 'bool morphPending;',
  'int ordered;', 'int orderType;', 'int orderBuilder;', 'int orderMaker;', 'int orderEntry;', 'fixed orderX;', 'fixed orderY;',
  'int libCCAI_port_Stock(int player, int kind) { if (kind == 0) { return cash; } return gas; }',
  'int MaxI(int a, int b) { if (a > b) { return a; } return b; }',
  'int FloorI(fixed value) { return FixedToInt(value); }',
  'int libCCAI_port_TypeMakes(int maker) { if (catalogue) { if (maker == 11) { return recipeCount; } return 0; } if (maker == 10) { return 2; } return 1; }',
  'int libCCAI_port_MakeKind(int maker, int entry) { return 1; }',
  'int libCCAI_port_MakeProduct(int maker, int entry) {',
  '    if (catalogue) { return 21 + entry; }',
  '    if (entry > 0) { return 22; }',
  '    if (maker == 10) { return 20; }',
  '    return 21;',
  '}',
  'bool libCCAI_port_TypeIsStructure(int type) {',
  '    if (guardCase) { return type == 33 || type == 39; }',
  '    return type >= 20 || (catalogue && type == 11 && builderStructure);',
  '}',
  'bool libCCAI_port_TypeStill(int type) { return type == 5; }',
  'bool libCCAI_port_TypeAttacks(int type) { return true; }',
  'bool libCCAI_port_TypeDropOff(int type) { return false; }',
  'const int libCCAI_CLASS_Hall = 2;',
  'int libCCAI_gf_TypeClass(int type) { if (libCCAI_port_TypeDropOff(type)) { return libCCAI_CLASS_Hall; } return 1; }',
  'bool libCCAI_gf_StructTrains(int type) { return type == 23; }',
  'int libCCAI_port_TypeHits(int type) { if (guardCase) { return probeHits[type]; } if (type == 6) { return contactHits; } if (catalogue && type >= 21 && type <= 22) { return recipeHits[type - 21]; } if (type >= 27 && type < 27 + morphCount) { return morphHits[type - 27]; } if (type == 20 || type == 21) { return 2; } return 1; }',
  'int libCCAI_gf_TechPreferReadyMaker(int player, int product, int kind, int count) {',
  '    if (catalogue) { if (buildReady) { return product - 21; } return -1; }',
  '    if (product == 20) { return 0; } if (product == 21) { return 256; } return 1;',
  '}',
  'int libCCAI_port_MakeCost(int maker, int entry, int kind) {',
  '    if (catalogue) { if (kind == 0) { return recipeMinerals[entry]; } return recipeGas[entry]; }',
  '    if (entry == 1) { return 0; }',
  '    if (maker == 10) { if (kind == 1) { return 75; } return 100; }',
  '    if (kind == 1) { return 0; }',
  '    return lowCost;',
  '}',
  'bool libCCAI_port_CoreStands(int player, int maker, int entry) { return existingCore && maker == 10; }',
  'int sim_BuildWorker() { if (separateBuilder && completedDefences > 0) { return 3; } return 0; }',
  'int libCCAI_gf_TechUnitForEntry(int player, int maker, int entry, bool bare, int count, bool checkConditions) {',
  '    if (catalogue) { if (buildReady) { return sim_BuildWorker(); } return -1; }',
  '    if ((maker == 10 && highReady) || (maker == 11 && lowReady)) { return 1; }',
  '    return -1;',
  '}',
  'int libCCAI_gf_TechPath(int player, int maker, int entry) { if (catalogue) { return -1; } if (maker == 10) { return highPath; } return lowPath; }',
  'int libCCAI_port_UnitAt(int player, int i) { if (i == 2 && rearType == 0 && separateBuilder) { return 3; } return i; }',
  'bool libCCAI_port_UnitReady(int uid) { if (guardCase) { return probeReady[uid]; } if (uid == 2) { return rearReady; } if (uid == 3) { return true; } if (uid == 0) { return !separateBuilder || completedDefences == 0; } return guardReady; }',
  'int libCCAI_port_UnitExactType(int uid) { if (guardCase) { return probeType[uid]; } if (uid == 0) { return 3; } if (uid == 3) { return 11; } if (uid == 2) { return rearType; } return guardType; }',
  'int libCCAI_port_UnitType(int uid) { if (catalogue && (uid == 0 || uid == 3)) { return 11; } return libCCAI_port_UnitExactType(uid); }',
  'int libCCAI_port_UnitCount(int player) { int total = 2; if (rearType > 0) { total += 1; } if (separateBuilder) { total += 1; } return total; }',
  'fixed libCCAI_port_UnitX(int uid) { if (guardCase) { return probeX[uid]; } if (uid == 3) { return 20.0; } if (uid == 0) { if (catalogue) { return builderX; } return 0.0; } if (uid == 2) { return rearX; } return guardX; }',
  'fixed libCCAI_port_UnitY(int uid) { if (guardCase) { return probeY[uid]; } if (uid == 3) { return 20.0; } if (uid == 2) { return rearY; } if (catalogue) { if (uid == 0) { return builderY; } return guardY; } return 0.0; }',
  'int libCCAI_port_TypeFight(int type, int plane) {',
  '    if (guardCase) { return probeFight[type * 14 + plane]; }',
  '    if (type == 6 && plane == 2) { return 140; }',
  '    if (type == 6 && plane == 12) { return aircraftGroundReach; }',
  '    if (catalogue && plane == 13 && type >= 21 && type <= 22) { return recipeAirReach[type - 21]; }',
  '    if (plane == 13 && type >= 27 && type < 27 + morphCount) { return morphAirReach[type - 27]; }',
  '    if (type != 4 && type != 5 && type != 20) { return 0; }',
  '    if (plane == 13) { return 70; }',
  '    if (plane == 3) { return 150; }',
  '    return 100;',
  '}',
  'fixed libCCAI_port_SeenX(int index) { return airX; }',
  'fixed libCCAI_port_SeenY(int index) { return airY + IntToFixed(index - 1) * 1.5; }',
  'int libCCAI_port_SeenType(int index) { return 6; }',
  'int libCCAI_port_SeenTag(int index) { return 100 + index; }',
  'bool libCCAI_port_SeenFlies(int index) { return contactFlies; }',
  'bool libCCAI_port_SeenStructure(int index) { return false; }',
  'bool libCCAI_port_TypeCombatThreat(int type) { return contactHits > 0; }',
  'bool libCCAI_port_TypeGathers(int type) { return guardCase && type == 32; }',
  'bool libCCAI_gf_ConfigIsSupport(int p, int type) { return guardCase && type == 34; }',
  'int libCCAI_gf_EcoGasWorker(int p) { return 0; }',
  'int libCCAI_gf_ArmyOptionOf(int p, int type) { if ((type >= 30 && type <= 35) || (type >= 40 && type < 48)) { return 0; } return -1; }',
  'bool libCCAI_gf_ArmyFighter(int p, int type) { return false; }',
  'bool libCCAI_port_UnitIdle(int u) { return false; }',
  'bool libCCAI_port_Connected(fixed x, fixed y, fixed gx, fixed gy) {',
  '    int u;',
  '    for (u = 0; u < guardCount; u += 1) { if (probeX[u] == x && probeY[u] == y) { return probePath[u]; } }',
  '    return false;',
  '}',
  'bool libCCAI_port_Passable(fixed x, fixed y) { return guardPassable; }',
  'void libCCAI_port_ArmyAttackTo(int u, fixed x, fixed y, bool refresh) {',
  '    if (refresh) { targetX[u] = x; targetY[u] = y; probeOrders[u] += 1; }',
  '}',
  'bool libCCAI_port_OrderAttackSeen(int u, int index) {',
  '    if (rejectIntercept) { return false; }',
  '    probeIntercept[u] = index; probeInterceptCount[u] += 1; return true;',
  '}',
  'fixed libCCAI_port_Distance(fixed x, fixed y, fixed tx, fixed ty) { return ProbeDistance(x, y, tx, ty); }',
  'void sim_MockPowerAdd(int player, int slot, int type, int n, bool flies) {',
  '    if (slot != libCCAI_PW_Guard) { return; }',
  '    if (type == 0) { airGuard = 0; } else { airGuard += 1; }',
  '}',
  'int sim_MockPowerVs(int player, int a, int b) { return 120 * airGuard; }',
  'int libCCAI_port_Time() { return clock; }',
  'int libCCAI_port_TypeBase(int type) { if (type == 24) { return 23; } return type; }',
  'int libCCAI_port_TypeDeploysInto(int type) { if (type == 50) { return 26; } return 0; }',
  'int libCCAI_gf_EcoMaker(int p, int role, fixed x, fixed y, bool train) { if (catalogue && !buildReady) { return -1; } return sim_BuildWorker(); }',
  'void libCCAI_gf_EcoRequestBuilder(int p, int role) {}',
  'bool libCCAI_gf_EcoPendingNear(int p, fixed x, fixed y, fixed distance) { return false; }',
  'bool libCCAI_port_Fits(int p, int type, fixed x, fixed y) {',
  '    if (x > 40.0) { return true; }',
  '    return !blockedLocal && (!unsafeOnly || x > 20.0);',
  '}',
  'bool libCCAI_port_AttachRoom(int p, int type, fixed x, fixed y) { return true; }',
  'bool libCCAI_gf_EcoZoneFree(int p, int type, fixed x, fixed y) { return true; }',
  'bool libCCAI_gf_EcoFitsApart(int p, int type, fixed x, fixed y) { return libCCAI_port_Fits(p, type, x, y); }',
  'bool libCCAI_gf_EcoPlaceNearBases(int p, int role) { return false; }',
  'void libCCAI_gf_EcoNote(int p, int role, int why) { libCCAI_EcoWhy[p * 8 + role] = why; }',
  'int libCCAI_port_TypeFood(int type) { if (morphCount > 0 && type == 21) { return morphBaseFood; } if (type >= 27 && type < 27 + morphCount) { return morphFinalFood[type - 27]; } return 0; }',
  'int libCCAI_port_TypeCost(int type, int kind) {',
  '    if (type == 6) { if (kind == 0) { return contactCostA; } return contactCostB; }',
  '    if (guardCase) { return 0; }',
  '    return libCCAI_port_MakeCost(11, type - 21, kind);',
  '}',
  'int libCCAI_port_MakeTime(int maker, int entry) { return recipeTime[entry]; }',
  'bool libCCAI_port_MakeConsumes(int maker, int entry) { return recipeConsumes[entry]; }',
  'int libCCAI_port_MakeRange(int maker, int entry) { return recipeRange[entry]; }',
  'int libCCAI_port_BuildCarrier(int u, int type, int maker, int entry) { return 0; }',
  'bool libCCAI_port_OrderBuildOn(int u, int type, int node, int maker, int entry) { return false; }',
  'bool libCCAI_port_OrderBuildRecipe(int u, int type, fixed x, fixed y, int maker, int entry) {',
  '    if (!buildReady || u != sim_BuildWorker() || maker != 11 || entry < 0 || entry >= recipeCount || type != 21 + entry) { return false; }',
  '    ordered += 1; orderType = type; orderBuilder = u; orderMaker = maker; orderEntry = entry; orderX = x; orderY = y;',
  '    return true;',
  '}',
  'int libCCAI_port_StructureMorphs(int type) { if (type == 21) { return 1 + morphCount; } return 0; }',
  'int libCCAI_port_StructureMorphAt(int index) { return 26 + index; }',
  'int libCCAI_port_StructureMorphGate(int p, int from, int to) { if (!morphReady) { return 24; } return 0; }',
  'int libCCAI_port_StructureMorphTime(int from, int to) { return morphTime[to - 27]; }',
  'int libCCAI_port_StructureMorphNext(int from, int goal) { if (from == 21 && goal >= 27 && goal < 27 + morphCount) { return goal; } return 0; }',
  'int libCCAI_port_MorphCost(int from, int form, int kind) { if (kind == 0) { return morphA[form - 27]; } return morphB[form - 27]; }',
  'bool libCCAI_port_UnitBusy(int u) { return u == 1 && morphPending; }',
  'bool libCCAI_port_MorphPending(int p, int form) { return form == morphForm && morphPending; }',
  'bool libCCAI_port_MorphBegun(int p, int form) { return form == morphForm && (morphPending || guardType == form); }',
  'int libCCAI_gf_TechMakerOf(int p, int product, int kind) { return -1; }',
  'bool libCCAI_gf_TechGasUnavailable(int p, int cost) { return false; }',
  'bool libCCAI_port_OrderMorph(int u, int form) {',
  '    if (!morphReady || u != 1 || form < 27 || form >= 27 + morphCount || guardType != 21 || morphPending) { return false; }',
  '    morphOrders += 1; morphUid = u; morphForm = form; morphPending = true;',
  '    cash -= morphA[form - 27]; gas -= morphB[form - 27]; return true;',
  '}',
].join('\n')
const calls = [
  'void sim_Reset() {',
  '    guardCase = false;',
  '    libCCAI_TechKnownCount[1] = 2; libCCAI_TechKnown[64] = 10; libCCAI_TechKnown[65] = 11;',
  '    cash = 200; gas = 0; lowCost = 150; highReady = false; lowReady = false; existingCore = false;',
  '    highPath = 500; lowPath = 80; guardX = 10.0; guardType = 3; guardReady = true; airX = -2.0; airY = 0.0;',
  '    guardY = 20.0; rearType = 0; rearReady = false; completedDefences = 0; aircraftGroundReach = 0; separateBuilder = false;',
  '}',
  'void sim_Funds(int a, int b) { cash = a; gas = b; }',
  'void sim_Ready(bool a, bool b) { highReady = a; lowReady = b; }',
  'void sim_Path(int a, int b) { highPath = a; lowPath = b; }',
  'void sim_Core() { existingCore = true; }',
  'void sim_LowCost(int cost) { lowCost = cost; }',
  'void sim_Guard(int form, bool distant, bool ready) { guardType = form; guardX = 10.0; if (distant) { guardX = 30.0; } guardReady = ready; }',
  'int sim_Defence(bool air) { return libCCAI_gf_StrategyDefenceType(1, air, 2); }',
  'bool sim_Deficit() { return libCCAI_gf_ArmyAirDeficit(1, 0, 2, libCCAI_PW_Detach, airX, airY); }',
  'void sim_AirX(int x) { airX = IntToFixed(x); }',
  'void sim_PlaceSetup() {',
  '    libCCAI_SiteCount = 2; libCCAI_SiteOwner[0] = 2; libCCAI_SiteOwner[1] = 2;',
  '    libCCAI_SiteHallReady[0] = true; libCCAI_SiteHallReady[1] = true;',
  '    libCCAI_SiteX[0] = 20.0; libCCAI_SiteY[0] = 20.0; libCCAI_SiteX[1] = 70.0; libCCAI_SiteY[1] = 20.0;',
  '    libCCAI_SiteDangerX[0] = 27.0; libCCAI_SiteDangerY[0] = 20.0; libCCAI_SiteDangerUntil[0] = 120;',
  '    clock = 100; unsafeOnly = false; blockedLocal = false; libCCAI_EcoAirContact[1] = false;',
  '    libCCAI_EcoHome[1] = 1; libCCAI_ArmyAirDefSite[1] = -1; libCCAI_ArmyAirWarning[1] = false;',
  '    libCCAI_ArmyAirMemorySite[1] = -1; libCCAI_ArmyAirMemoryUntil[1] = 0; libCCAI_EcoAirPlacement[1] = false;',
  '    libCCAI_ArmyAirMemoryRaiders[1] = 0; libCCAI_ArmyAirMemoryReach[1] = 0; libCCAI_ArmyAirPreparedUntil[1] = 0;',
  '    libCCAI_FoeValue[1] = 0; libCCAI_FoeAirWorth[1] = 0;',
  '    libCCAI_WatchAlertAt[1] = -1000; libCCAI_StratAt[1] = 120;',
  '}',
  'void sim_Contact(bool flying, int hits, int a, int b) { contactFlies = flying; contactHits = hits; contactCostA = a; contactCostB = b; }',
  'void sim_SingleBase() { libCCAI_SiteOwner[1] = 0; }',
  'void sim_LoseBase() { libCCAI_SiteOwner[0] = 0; }',
  'void sim_RestoreBase() { libCCAI_SiteOwner[0] = 2; }',
  'int sim_MemoryUntil() { return libCCAI_ArmyAirMemoryUntil[1]; }',
  'int sim_MemoryRaiders() { return libCCAI_ArmyAirMemoryRaiders[1]; }',
  'void sim_AirReach(int reach) { aircraftGroundReach = reach; }',
  'void sim_ConfirmAirPreparation() {',
  '    libCCAI_ArmyAirPreparedUntil[1] = libCCAI_ArmyAirMemoryUntil[1];',
  '    libCCAI_FoeAirWorth[1] = contactCostA + contactCostB; libCCAI_FoeValue[1] = libCCAI_FoeAirWorth[1];',
  '}',
  'int sim_Review(int at, int x10, int y, int count) {',
  '    clock = at; airX = IntToFixed(x10) / 10.0; airY = IntToFixed(y);',
  '    if (guardCase) { libCCAI_gf_ArmyAirReview(1, guardCount, count); }',
  '    else { libCCAI_gf_ArmyAirReview(1, 2, count); }',
  '    if (libCCAI_ArmyAirDefSite[1] < 0) { return 0; }',
  '    if (libCCAI_ArmyAirWarning[1]) { return 1; }',
  '    return 2;',
  '}',
  'int sim_DefenceAt() { return libCCAI_StratAt[1]; }',
  'int sim_SelectedSite() { return libCCAI_ArmyAirDefSite[1]; }',
  'int sim_ThreatX() { return FixedToInt(libCCAI_EcoAirContactX[1]); }',
  'int sim_AirTargetLife() { return libCCAI_ArmyAirTargetLife[1]; }',
  'void sim_GuardSetup() {',
  '    sim_Reset(); sim_PlaceSetup(); sim_SingleBase();',
  '    libCCAI_SiteHall[0] = 1; catalogue = false; guardCase = true; guardPassable = true; guardCount = 1; rejectIntercept = false;',
  '    libCCAI_ArmyAirGuardSite[1] = -1; libCCAI_ArmyAirGuardStamp[1] = 0; libCCAI_ArmyAirReserve[1] = 0;',
  '    probeType[0] = 39; probeReady[0] = true; probeX[0] = 20.0; probeY[0] = 20.0;',
  '}',
  'void sim_GuardStats(int type, int hits, int life, int ground, int air, int groundRange, int airRange) {',
  '    probeHits[type] = hits;',
  '    probeFight[type * 14] = ground; probeFight[type * 14 + 1] = air; probeFight[type * 14 + 2] = life;',
  '    probeFight[type * 14 + 3] = groundRange; probeFight[type * 14 + 13] = airRange;',
  '}',
  'void sim_GuardUnit(int u, int type, int x, int y, bool ready, bool path, int job) {',
  '    if (u >= guardCount) { guardCount = u + 1; }',
  '    probeType[u] = type; probeReady[u] = ready; probePath[u] = path;',
  '    probeX[u] = IntToFixed(x); probeY[u] = IntToFixed(y); probeOrders[u] = 0;',
  '    probeInterceptCount[u] = 0; libCCAI_UnitAirInterceptTag[u] = 0;',
  '    libCCAI_UnitJob[u] = job; libCCAI_UnitAirGuard[u] = false;',
  '}',
  'void sim_GuardPosition(int u, int x10, int y10) {',
  '    probeX[u] = IntToFixed(x10) / 10.0; probeY[u] = IntToFixed(y10) / 10.0;',
  '}',
  'int sim_GuardStep(int seen) {',
  '    int u;',
  '    int sent;',
  '    bool moved;',
  '    moved = libCCAI_gf_ArmyAirGuardPlan(1, guardCount, seen);',
  '    sent = 0;',
  '    for (u = 1; u < guardCount; u += 1) {',
  '        if (libCCAI_gf_ArmyAirGuardOrder(1, u, probeType[u], seen, moved)) { sent += 1; }',
  '    }',
  '    return sent;',
  '}',
  'int sim_GuardRadius() { return FixedToInt(libCCAI_ArmyAirGuardRadius[1]); }',
  'int sim_ReserveGuard() { return libCCAI_ArmyAirReserve[1] - 1; }',
  'void sim_GroundPressure(int worth) { libCCAI_FoeValue[1] = worth; }',
  'int sim_GuardOrders(int u) { return probeOrders[u]; }',
  'int sim_GuardIntercept(int u) { return probeIntercept[u]; }',
  'int sim_GuardInterceptCount(int u) { return probeInterceptCount[u]; }',
  'int sim_GuardInterceptTag(int u) { return libCCAI_UnitAirInterceptTag[u]; }',
  'void sim_GuardReject(bool reject) { rejectIntercept = reject; }',
  'int sim_GuardTarget(int u, bool y) { if (y) { return FixedToInt(targetY[u]); } return FixedToInt(targetX[u]); }',
  'void sim_GuardBlocked() { guardPassable = false; }',
  'bool sim_ActOnSight() {',
  '    int before;',
  '    if (clock < libCCAI_StratAt[1]) { return false; }',
  '    libCCAI_StratAt[1] = clock + 5;',
  '    before = ordered;',
  '    libCCAI_gf_StrategyDefendBases(1, 0, libCCAI_port_UnitCount(1), clock);',
  '    return ordered > before;',
  '}',
  'bool sim_Place(bool defend) { return libCCAI_gf_EcoPlaceForSite(1, 6, 0, defend); }',
  'void sim_AirContact(int x, int y) {',
  '    libCCAI_EcoAirContact[1] = true; libCCAI_EcoAirContactX[1] = IntToFixed(x); libCCAI_EcoAirContactY[1] = IntToFixed(y);',
  '}',
  'bool sim_PlaceWithReach(int reach) { return libCCAI_gf_EcoPlaceForSiteRange(1, 6, 0, true, IntToFixed(reach), false); }',
  'int sim_PlaceX() { return FixedToInt(libCCAI_EcoPlaceX); }',
  'void sim_UnsafeOnly() { unsafeOnly = true; }',
  'void sim_BlockLocal() { blockedLocal = true; }',
  'void sim_NoHall() { libCCAI_SiteHallReady[0] = false; }',
  'bool sim_OrderBuild(int p, int role, int type, int builder, int x, int carrier) {',
  '    libCCAI_ModelType[p * 8 + role] = type;',
  '    return libCCAI_gf_EcoPendingAdd(p, role, builder, IntToFixed(x), 10.0, -1, 140, carrier);',
  '}',
  'void sim_ModelTarget(int p, int role, int type) { libCCAI_ModelType[p * 8 + role] = type; }',
  'void sim_ModelPrice(int p, int role, int a, int b) {',
  '    int slot = p * 8 + role;',
  '    libCCAI_ModelCostA[slot] = a; libCCAI_ModelCostB[slot] = b;',
  '}',
  'bool sim_Afford(int p, int role) { return libCCAI_gf_EcoAfford(p, role, 0); }',
  'int sim_ArmyMoney(int p) { return libCCAI_gf_ArmyMoney(p, 0); }',
  'int sim_SpendableGas(int p) { return libCCAI_gf_EcoSpendableGas(p); }',
  'int sim_Pending(int p, int role) { return libCCAI_gf_EcoPendingCount(p, role); }',
  'bool sim_PendingBuilder(int p, int builder) { return libCCAI_gf_EcoPendingOf(p, builder); }',
  'void sim_BuildSeen(int p, int role, int type, int x) { libCCAI_gf_EcoPendingSeen(p, role, type, IntToFixed(x), 10.0); }',
  'int sim_DefenceRole(int type, bool urgent) { return libCCAI_gf_StrategyDefenceRole(1, type, urgent, 2); }',
  'void sim_LoadCatalogue(int count, bool structure, int minerals, int vespene) {',
  '    if (orderType > 0) { libCCAI_gf_EcoPendingSeen(1, 0, orderType, orderX, orderY); }',
  '    sim_Reset();',
  '    sim_PlaceSetup();',
  '    catalogue = true; recipeCount = count; builderStructure = structure; buildReady = true; builderX = 20.0; builderY = 20.0;',
  '    libCCAI_TechKnownCount[1] = 1; libCCAI_TechKnown[64] = 11;',
  '    libCCAI_ModelType[9] = 11; if (structure) { libCCAI_ModelType[9] = 0; }',
  '    morphCount = 0; morphReady = false; morphOrders = 0; morphPending = false; morphUid = -1; morphForm = 0;',
  '    reservedForCounter = false; budgetSeconds = 0; budgetMinerals = 0;',
  '    libCCAI_TechMorphAt[1] = 0; libCCAI_TechMorphPendingForm[1] = 0;',
  '    cash = minerals; gas = vespene; ordered = 0; orderType = 0; orderBuilder = -1; orderMaker = 0; orderEntry = -1;',
  '}',
  'void sim_Recipe(int entry, int hits, int minerals, int vespene, int time, int reach, bool consumes) {',
  '    recipeHits[entry] = hits; recipeMinerals[entry] = minerals; recipeGas[entry] = vespene;',
  '    recipeTime[entry] = time; recipeRange[entry] = reach; recipeAirReach[entry] = 0; recipeConsumes[entry] = consumes;',
  '}',
  'void sim_RecipeAirReach(int entry, int reach) { recipeAirReach[entry] = reach; }',
  'void sim_BuildReady(bool ready) { buildReady = ready; }',
  'void sim_ReserveCounter() { reservedForCounter = true; }',
  'void sim_MorphSetup(int food, int count) {',
  '    morphReady = true; morphCount = count; morphBaseFood = food;',
  '    libCCAI_TechKnown[65] = 21; libCCAI_TechKnownCount[1] = 2;',
  '}',
  'void sim_MorphRecipe(int index, int hits, int food, int a, int b, int reach, int seconds) {',
  '    morphHits[index] = hits; morphFinalFood[index] = food; morphA[index] = a; morphB[index] = b;',
  '    morphAirReach[index] = reach; morphTime[index] = seconds;',
  '}',
  'void sim_MorphReady(bool ready) { morphReady = ready; }',
  'void sim_MorphComplete() { morphPending = false; guardType = morphForm; }',
  'int sim_MorphOrders() { return morphOrders; }',
  'int sim_MorphUid() { return morphUid; }',
  'int sim_MorphForm() { return morphForm; }',
  'int sim_GuardType() { return guardType; }',
  'void sim_DistantYard() { builderX = 120.5; }',
  'void sim_BuilderAtGuard() { if (!builderStructure) { builderX = guardX; builderY = guardY; } }',
  'void sim_SeparateBuilder() { separateBuilder = true; }',
  'bool sim_Respond(bool air) {',
  '    int type;',
  '    int role;',
  '    int recipe;',
  '    bool accepted;',
  '    if (air && !sim_Deficit()) { return false; }',
  '    type = sim_Defence(air);',
  '    if (type <= 0) { if (air && morphCount > 0) { return libCCAI_gf_StrategyAirUpgrade(1, 0, 2, true); } return false; }',
  '    role = sim_DefenceRole(type, air);',
  '    if (role == 0) { return false; }',
  '    recipe = libCCAI_gf_TechPreferReadyMaker(1, type, libCCAI_MAKE_Build, 2);',
  '    if (recipe < 0) { return false; }',
  '    libCCAI_StratDefType[1] = type;',
  '    libCCAI_ArmyPlaceSite[1] = 0; libCCAI_ArmyAirDefSite[1] = -1;',
  '    if (air) { libCCAI_ArmyAirDefSite[1] = 0; }',
  '    accepted = libCCAI_gf_ArmyStructure(1, role, 11, recipe, 0);',
  '    libCCAI_ArmyPlaceSite[1] = -1;',
  '    return accepted;',
  '}',
  'int sim_BuildCount() { return ordered; }',
  'int sim_OrderEntry() { return orderEntry; }',
  'int sim_OrderX() { return FixedToInt(orderX); }',
  'int sim_OrderY() { return FixedToInt(orderY); }',
  'int sim_OrderMaker() { return orderMaker; }',
  'int sim_OrderBuilder() { return orderBuilder; }',
  'int sim_Stock(int kind) { return libCCAI_port_Stock(1, kind); }',
  'int sim_BudgetSeconds() { return budgetSeconds; }',
  'int sim_BudgetMinerals() { return budgetMinerals; }',
  'void sim_Foundation() {',
  '    cash -= recipeMinerals[orderEntry]; gas -= recipeGas[orderEntry];',
  '    libCCAI_gf_EcoPendingSeen(1, 0, orderType, orderX, orderY);',
  '    if (completedDefences == 0) { guardType = orderType; guardX = orderX; guardY = orderY; guardReady = morphCount > 0; }',
  '    else { rearType = orderType; rearX = orderX; rearY = orderY; rearReady = false; }',
  '}',
  'void sim_CompleteDefence() {',
  '    if (completedDefences == 0) { guardType = orderType; guardX = orderX; guardY = orderY; guardReady = true; }',
  '    else { rearType = orderType; rearX = orderX; rearY = orderY; rearReady = true; }',
  '    completedDefences += 1;',
  '}',
].join('\n')

const fileName = 'static-defence.galaxy'
const construction = [
  ...['ModelAddMaker', 'ModelOffer', 'ModelPoint'].map(name => take(model, name)),
  take(economy, 'EcoBuildRecipe'),
  ...['ArmyStructureAt', 'ArmyStructure', 'TechIssueStructureMorph', 'TechStructureMorphGoalAt',
    'StrategyAirUpgradeForm', 'StrategyAirUpgrade', 'StrategyAirFlank'].map(name => take(army, name)),
  `bool libCCAI_gf_TechDo(int p, int product, int entry, int uid, int role, int keep, int count, bool more) {
      int recipe;
      recipe = libCCAI_gf_TechPreferReadyMaker(p, product, libCCAI_MAKE_Build, count);
      if (recipe < 0 || !libCCAI_gf_ArmyStructure(p, role, 11, recipe, keep)) { return false; }
      libCCAI_TechLast[p] = product;
      return true;
  }`,
  take(army, 'StrategyDefendBases'),
]
const power = [
  ...(army.match(/^fixed\[\d+\] libCCAI_Pw\w+;$/gmu) ?? []),
  ...(army.match(/^const fixed libCCAI_ARMY_Melee(?:Reach|Share) = [0-9.]+;$/gmu) ?? []),
  ...['ArmyValue', 'PowerAdd', 'PowerDamage', 'PowerRatio', 'PowerVs'].map(name =>
    take(army, name).replace('libCCAI_gf_PowerAdd(', 'sim_GalaxyPowerAdd(').replace('libCCAI_gf_PowerVs(', 'sim_GalaxyPowerVs(')),
  `void libCCAI_gf_PowerAdd(int p, int slot, int type, int n, bool flies) {
      if (guardCase) { sim_GalaxyPowerAdd(p, slot, type, n, flies); }
      else { sim_MockPowerAdd(p, slot, type, n, flies); }
  }
  int libCCAI_gf_PowerVs(int p, int a, int b) {
      if (guardCase) { return sim_GalaxyPowerVs(p, a, b); }
      return sim_MockPowerVs(p, a, b);
  }`,
].join('\n')
const galaxy = [fixture, ...pending, power, parts, ...placement, ...construction, calls].join('\n')
const capture = captureGalaxyRuntimeSources([{ fileName, includeNames: ['static-defence'], text: galaxy }],
  { root: fileName, prelude: [] })
if (capture.state !== 'admitted') throw new Error(JSON.stringify(capture))
const program = prepareAuthoredGalaxyProgram({ captured: capture.value, namespace: 'ai.static.defence',
  integerLibrary: SIGNED32_ARITHMETIC_LUAU_SOURCE, typeOwner: { packageId: 'sample/world', path: 'pure.uvb' },
  natives: {
    FixedToInt: { name: 'probeFixedToInt', parameters: ['fixed64'], returns: 'i64' },
    IntToFixed: { name: 'probeIntToFixed', parameters: ['i64'], returns: 'fixed64' },
    ProbeDistance: { name: 'probeDistance', parameters: ['fixed64', 'fixed64', 'fixed64', 'fixed64'], returns: 'fixed64' },
  },
  standIns: [
    'function probeFixedToInt(v:fixed64):i64 return mv.math.fixedToI64(v) end',
    'function probeIntToFixed(v:i64):fixed64 return mv.math.i64ToFixed(v) end',
    'function probeDistance(x:fixed64,y:fixed64,tx:fixed64,ty:fixed64):fixed64 local s:fixed64=Fixed(4096) return mv.math.i64ToFixed(mv.math.hypotI64(mv.math.fixedToI64((x-tx)*s),mv.math.fixedToI64((y-ty)*s)))/s end',
  ].join('\n'),
})
if (program.state !== 'prepared') throw new Error(JSON.stringify(program.refusals))
const module = compileLuau(program.luau, { ...program.compile, file: 'static-defence.luau' })
const registry = JSON.parse(read(MODKIT_ROOT + '/multiverse/specs/runtime/intrinsics.v1.json', 'utf8'))
const authored = { bytes: encodeUvb(module), requires: module.requires.intrinsics,
  registry, granted: ['read', 'mutate', 'control'] }
const { receipt } = await verifiedScalarComposition(true, false, authored, true, program.scenario)
const binding = await compileVerifiedScalarBindings(receipt, { playerAddresses: ['sample/player/one'] })
const wasm = read(runtimeArtifactPaths().wasm)
const kernel = await KernelBridge.instantiate(wasm)
kernel.initialize(binding.bytes, 7n, { entities: 16, events: 64, streams: 10, snapshotBytes: 1 << 20, ticksPerCall: 1000n })
function call(name: string, ...args: (number | boolean)[]) {
  const values = args.map(value => typeof value === 'boolean' ? value : BigInt(value))
  return Number(kernel.execute(program.entrypoint('sim_' + name), values, 2_000_000))
}

type ContactFacts = CatalogFacts['types'][number]
const approachStart = 60
const sightLimits = [approachStart, 20]
const memoryRaidAt = 35
function approachContact(aircraft: ContactFacts) {
  call('SingleBase')
  call('Contact', true, aircraft.combat!.hits, ...aircraft.cost)
}
function reviewApproach(aircraft: ContactFacts, sightLimit: number, second: number) {
  const distance = Math.max(0, approachStart - second * aircraft.speed)
  const review = call('Review', 100 + second, Math.round((20 + distance) * 10), 20, distance <= sightLimit ? 3 : 0)
  return { distance, review }
}

function beginAirMemoryTrial(load: () => void, aircraft: ContactFacts, groundReach = 0) {
  const start = 100
  const at = 720
  const observe = () => {
    approachContact(aircraft)
    call('AirReach', Math.round(groundReach * 10))
    call('BuildReady', false)
    assert.equal(call('Review', start, at, 20, 3), 1, 'the earlier scouting contact is visible')
    const until = call('MemoryUntil')
    assert.ok(until > start + memoryRaidAt)
    assert.equal(call('ActOnSight'), 0, 'the builder was unavailable during the earlier sighting')
    assert.equal(call('MorphOrders'), 0)
    call('BuildReady', true)
    return until
  }
  const hide = (at: number) => {
    assert.equal(call('Review', at, 0, 0, 0), 0, 'hidden contacts do not trigger the active raid response')
  }
  const idle = () => {
    assert.equal(call('ActOnSight'), 0)
    assert.deepEqual([call('BuildCount'), call('MorphOrders')], [0, 0])
  }
  load()
  hide(start + 20)
  idle()
  load()
  call('Contact', true, 2, ...aircraft.cost)
  assert.equal(call('Review', start, at, 20, 3), 0, 'air-only fighters cannot raid the ground economy')
  assert.equal(call('MemoryUntil'), 0)
  hide(start + 20)
  idle()
  load()
  hide(observe())
  idle()
  load()
  observe()
  call('LoseBase')
  hide(start + 20)
  idle()
  load()
  const until = observe()
  const raiders = call('MemoryRaiders')
  assert.equal(raiders, 3, 'the memory counts the aircraft actually assigned to the approach')
  const nextSight = memoryRaidAt + Math.ceil((approachStart - sightLimits[1]!) / aircraft.speed)
  return {
    conditions: { start: approachStart, raidAt: memoryRaidAt, nextSight, scoutingDistance: at / 10 - 20, memorySeconds: until - start, raiders,
      controls: ['no-previous-contact', 'air-only-contact', 'expired-contact', 'lost-base'] },
    hide: (second: number) => hide(start + second),
    step: (second: number) => {
      hide(start + second)
      return call('ActOnSight')
    },
  }
}

call('Reset')
assert.equal(call('Defence', true), 21, 'choose the cheaper reachable path')
call('Path', -1, -1)
assert.equal(call('Defence', true), -1, 'reject unreachable paths')
call('Ready', false, true)
assert.equal(call('Defence', true), 21, 'retry when a formerly inaccessible defence becomes ready')
call('Ready', true, true)
assert.equal(call('Defence', true), 21, 'prefer the affordable anti-air weapon')
call('Funds', 0, 0)
call('Core')
assert.equal(call('Defence', true), 20, 'an existing core need not be paid for again')
assert.equal(call('Defence', false), 22, 'ground-only defence uses its own plane')
call('Reset')
call('Ready', true, false)
call('LowCost', 10)
assert.equal(call('Defence', true), 20, 'open recipe precedes a cheap locked recipe')
call('Ready', true, true)
assert.equal(call('Defence', true), 21)

call('Reset')
assert.equal(call('Deficit'), 1, 'ground-only fighters do not cover the air raid')
call('Guard', 4, false, true)
assert.equal(call('Deficit'), 0, 'nearby operating anti-air suppresses construction')
call('Guard', 4, true, true)
assert.equal(call('Deficit'), 1, 'distant anti-air does not cover the base')
call('Guard', 4, false, false)
assert.equal(call('Deficit'), 1, 'unfinished anti-air does not count as combat power')

call('Reset')
call('Guard', 20, false, true)
assert.equal(call('Deficit'), 1, 'a nearby tower with the aircraft outside its air range leaves a deficit')
call('AirX', 17)
assert.equal(call('Deficit'), 0, 'the same tower counts once its air weapon reaches the aircraft')
call('Guard', 5, false, true)
call('AirX', -2)
assert.equal(call('Deficit'), 1, 'an immobile combat form also needs its aircraft in range')
call('Guard', 4, false, true)
assert.equal(call('Deficit'), 0, 'nearby mobile anti-air can approach the contact')

call('PlaceSetup')
call('SingleBase')
call('Guard', 3, false, true)
call('Contact', true, 1, 20, 0)
assert.equal(call('Review', 101, 690, 20, 3), 0, 'small distant contacts leave the quota available')
call('Contact', true, 2, 150, 100)
assert.equal(call('Review', 102, 690, 20, 3), 0, 'air-to-air weapons pose no direct danger to this base')
call('Contact', false, 1, 150, 100)
assert.equal(call('Review', 103, 690, 20, 3), 0, 'ground forces use the original ground defence path')
call('Contact', true, 1, 150, 100)
assert.equal(call('Review', 104, 750, 20, 3), 0, 'sighting outside the warning range does not order local defence')
assert.equal(call('Review', 105, 690, 20, 3), 1, 'scouted ground-striking aircraft warn before the close-range assessment')
assert.equal(call('ThreatX'), 32, 'distant contact projects a firing lane near the hall')
assert.equal(call('AirTargetLife'), 140, 'pass the visible aircraft life to the production ranking')
assert.equal(call('DefenceAt'), 105, 'new warning makes the current tick eligible for a strategy pass')
assert.equal(call('Review', 106, 660, 20, 3), 1)
assert.equal(call('DefenceAt'), 105, 'unchanged warning does not repeatedly reschedule strategy')
assert.equal(call('Review', 107, 380, 20, 3), 2, 'aircraft in range escalate into a live raid')
assert.equal(call('DefenceAt'), 107)
assert.equal(call('Review', 108, 350, 20, 0), 0, 'lost vision clears the contact')
assert.equal(call('AirTargetLife'), 0, 'production does not retain the target after losing sight')
call('PlaceSetup')
assert.equal(call('Review', 109, 680, 20, 3), 2)
assert.equal(call('SelectedSite'), 1, 'a live raid at another owned hall outranks the early warning')

call('GuardSetup')
call('Contact', true, 1, 150, 100)
call('GuardStats', 6, 513, 140, 190, 0, 60, 0)
call('GuardStats', 39, 0, 500, 0, 0, 0, 0)
call('GuardStats', 30, 2, 800, 0, 800, 0, 70)
call('GuardStats', 33, 2, 800, 0, 800, 0, 70)
call('GuardUnit', 1, 30, 12, 20, true, true, 0)
assert.equal(call('Review', 110, 690, 20, 3), 0, 'a strong nearby guard already covers the construction deficit')
assert.equal(call('GuardStep', 3), 1, 'the same threat still gets a mobile guard')
call('GuardBlocked')
assert.equal(call('GuardStep', 3), 1)
assert.equal(call('GuardTarget', 1, false), 20, 'an impassable intercept point falls back to the hall')
call('GuardUnit', 2, 33, 28, 20, true, true, 0)
assert.equal(call('Review', 111, 690, 20, 3), 0)
assert.equal(call('GuardStep', 3), 0, 'a sufficient tower covering the line of fire leaves the army free')

call('GuardSetup')
call('Contact', true, 1, 150, 100)
call('GuardStats', 6, 513, 140, 190, 0, 60, 0)
call('GuardStats', 39, 0, 500, 0, 0, 0, 0)
call('GuardStats', 30, 514, 800, 0, 400, 0, 5)
call('GuardStats', 31, 514, 800, 0, 400, 0, 50)
call('GuardUnit', 1, 30, 32, 20, true, true, 0)
call('GuardUnit', 2, 31, 32, 20, true, true, 0)
call('Review', 110, 430, 20, 3)
assert.equal(call('GuardStep', 3), 2)
assert.equal(call('GuardInterceptCount', 1), 0, 'a short-range guard does not pursue past the defended area')
call('Review', 111, 360, 20, 3)
call('GuardReject', true)
call('GuardStep', 3)
assert.equal(call('GuardInterceptTag', 1), 0, 'a refused order leaves the target available for retry')
call('GuardReject', false)
call('GuardStep', 3)
assert.equal(call('GuardInterceptTag', 1), 101, 'intercept the nearest visible armed aircraft')
assert.equal(call('GuardInterceptCount', 2), 0, 'a ranged guard keeps its post')
call('GuardPosition', 1, 320, 185)
call('GuardStep', 3)
assert.equal(call('GuardInterceptCount', 1), 1, 'keep a valid target even when a nearer one passes')
const stagedBeforeReturn = call('GuardOrders', 1)
call('Review', 112, 425, 20, 3)
call('GuardStep', 3)
assert.equal(call('GuardInterceptTag', 1), 0)
assert.equal(call('GuardOrders', 1), stagedBeforeReturn + 1, 'return to the guard position when the target leaves the defended area')
call('GuardStep', 3)
assert.equal(call('GuardOrders', 1), stagedBeforeReturn + 1, 'return is issued once')

call('GuardSetup')
call('Contact', true, 1, 150, 100)
call('GuardStats', 6, 513, 140, 190, 0, 60, 0)
call('GuardStats', 39, 0, 500, 0, 0, 0, 0)
call('GuardStats', 30, 2, 150, 0, 80, 0, 50)
call('GuardStats', 35, 2, 150, 0, 120, 0, 50)
assert.equal(call('Review', 100, 720, 20, 3), 1)
const reserveExpiry = call('MemoryUntil')
call('GuardUnit', 1, 30, 16, 20, true, true, 0)
call('GuardUnit', 2, 35, 17, 20, true, true, 0)
call('GuardUnit', 3, 35, 50, 20, true, true, 0)
call('Review', 101, 200, 20, 0)
assert.equal(call('GuardStep', 0), 1, 'keep exactly one local guard after losing sight')
assert.equal(call('ReserveGuard'), 2)
assert.equal(call('GuardTarget', 2, false), 24, 'the hidden reserve stays within four map units of the hall')
assert.equal(call('GuardOrders', 1), 0)
assert.equal(call('GuardOrders', 3), 0)
call('Review', 102, 200, 20, 0)
assert.equal(call('GuardStep', 0), 1)
assert.equal(call('GuardOrders', 2), 1, 'a stable reserve keeps the same order')
call('GuardUnit', 2, 35, 17, 20, false, true, 0)
call('Review', 103, 200, 20, 0)
assert.equal(call('GuardStep', 0), 1)
assert.equal(call('ReserveGuard'), 1, 'an unavailable reserve can be replaced locally')
call('GroundPressure', 900)
call('Review', 104, 200, 20, 0)
assert.equal(call('GuardStep', 0), 0, 'the reserve is released for the stronger ground threat')
call('GroundPressure', 0)
call('LoseBase')
call('Review', 105, 200, 20, 0)
assert.equal(call('GuardStep', 0), 0, 'the reserve does not guard a lost base')
call('RestoreBase')
call('Review', reserveExpiry, 200, 20, 0)
assert.equal(call('GuardStep', 0), 0, 'an expired scouting contact does not hold the reserve')
call('Reset')

call('PlaceSetup')
assert.equal(call('Place', false), 1)
assert.ok(call('PlaceX') > 40, 'ordinary construction moves to the other base')
assert.equal(call('Place', true), 1)
assert.ok(call('PlaceX') <= 20, 'the defensive building stays behind the threatened hall')
call('UnsafeOnly')
assert.equal(call('Place', true), 0, 'open ground on the threat side is not selected')
call('PlaceSetup')
call('BlockLocal')
assert.equal(call('Place', true), 0, 'the other base cannot substitute for a blocked local defence')
call('PlaceSetup')
call('NoHall')
assert.equal(call('Place', true), 0, 'emergency defence requires a ready hall')
call('PlaceSetup')
call('AirContact', 32, 20)
assert.equal(call('PlaceWithReach', 7), 1)
assert.ok(call('PlaceX') >= 24, 'prefer a site in range of the observed aircraft')
call('PlaceSetup')
call('AirContact', 50, 20)
assert.equal(call('PlaceWithReach', 2), 1)
assert.ok(call('PlaceX') <= 20, 'fall back to shelter when no local site covers the contact')

assert.equal(call('OrderBuild', 1, 7, 24, 5, 20, 0), 1)
assert.equal(call('OrderBuild', 2, 7, 23, 8, 20, 0), 1)
call('ModelTarget', 1, 7, 22)
call('BuildSeen', 1, 0, 22, 20)
call('BuildSeen', 1, 0, 23, 24)
assert.equal(call('Pending', 1, 7), 1, 'wrong structure or distant location cannot clear the order')
assert.equal(call('PendingBuilder', 1, 5), 1)
call('BuildSeen', 1, 0, 23, 21)
assert.equal(call('Pending', 1, 7), 0, 'the foundation frees the technology slot before the timeout')
assert.equal(call('PendingBuilder', 1, 5), 0)
assert.equal(call('Pending', 2, 7), 1, 'the other player keeps its pending order')

assert.equal(call('OrderBuild', 1, 6, 26, 6, 24, 50), 1)
call('BuildSeen', 1, 0, 50, 24)
assert.equal(call('Pending', 1, 6), 1, 'the mobile carrier does not finish the build')
call('BuildSeen', 1, 0, 26, 24)
assert.equal(call('Pending', 1, 6), 0, 'the deployed structure closes a carrier order')

assert.equal(call('OrderBuild', 1, 3, 31, 6, 24, 0), 1)
call('BuildSeen', 1, 3, 31, 24)
assert.equal(call('Pending', 1, 3), 0, 'an economy role still clears once its structure appears')

assert.equal(call('OrderBuild', 1, 6, 23, 6, 24, 0), 1)
call('BuildSeen', 1, 3, 23, 24)
assert.equal(call('Pending', 1, 6), 0, 'a combined production and supply structure clears the original order')

call('Reset')
assert.equal(call('DefenceRole', 21, false), 7)
assert.equal(call('OrderBuild', 1, 7, 23, 5, 20, 0), 1)
assert.equal(call('DefenceRole', 21, false), 0, 'ordinary defence waits for the technology slot')
assert.equal(call('DefenceRole', 21, true), 0, 'urgent defence does not seize a slot for a missing prerequisite')
call('Ready', true, true)
assert.equal(call('DefenceRole', 21, true), 6, 'a ready emergency turret can use the free factory slot')
assert.equal(call('OrderBuild', 1, 6, 21, 6, 22, 0), 1)
assert.equal(call('DefenceRole', 20, true), 0, 'the pending emergency defence prevents a second order')
call('BuildSeen', 1, 0, 23, 20)
assert.equal(call('DefenceRole', 21, true), 0, 'a free technology slot does not duplicate the pending turret')
call('BuildSeen', 1, 0, 21, 22)
assert.equal(call('DefenceRole', 21, true), 7, 'the normal slot is available when the turret foundation appears')

call('ModelPrice', 1, 7, 150, 100)
assert.equal(call('OrderBuild', 1, 7, 23, 5, 20, 0), 1)
call('ModelPrice', 1, 7, 50, 0)
call('ModelPrice', 1, 6, 100, 25)
call('Funds', 300, 115)
assert.equal(call('Afford', 1, 6), 0, 'the cheaper replacement cannot release the gas already reserved')
assert.equal(call('ArmyMoney', 1), 150, 'the army keeps the original mineral reserve')
assert.equal(call('ArmyMoney', 2), 300, 'the other player does not inherit the reserve')
call('ModelPrice', 1, 7, 350, 250)
call('Funds', 300, 125)
assert.equal(call('Afford', 1, 6), 1, 'an expensive replacement cannot tie up additional resources')
call('BuildSeen', 1, 0, 23, 20)
call('Funds', 150, 25)
assert.equal(call('ArmyMoney', 1), 150, 'the foundation releases the reservation once the bank was charged')
assert.equal(call('Afford', 1, 6), 1)
call('ModelPrice', 1, 7, 70, 20)
assert.equal(call('OrderBuild', 1, 7, 24, 5, 20, 0), 1)
call('Funds', 300, 45)
assert.equal(call('ArmyMoney', 1), 230, 'the reused slot keeps the next order price')
assert.equal(call('Afford', 1, 6), 1, 'the reused slot reserves the next gas price')
call('ModelPrice', 1, 6, 60, 5)
assert.equal(call('OrderBuild', 1, 6, 21, 6, 24, 0), 1)
assert.equal(call('SpendableGas', 1), 20, 'two unpaid builds are both deducted')
assert.equal(call('SpendableGas', 2), 45)
call('ModelPrice', 1, 4, 100, 80)
assert.equal(call('OrderBuild', 1, 4, 26, 7, 28, 50), 1)
assert.equal(call('SpendableGas', 1), 20, 'a trained carrier pays no deployment gas')
call('Funds', 300, 10)
assert.equal(call('SpendableGas', 1), 0)
call('ModelPrice', 1, 3, 50, 0)
assert.equal(call('Afford', 1, 3), 1, 'a gas deficit still permits a zero-gas build')
call('BuildSeen', 1, 0, 23, 20)
call('BuildSeen', 1, 0, 21, 24)
call('BuildSeen', 1, 0, 26, 28)
assert.equal(call('Pending', 1, 6), 0)
assert.equal(call('Pending', 1, 7), 0)
for (const control of ['prepared', 'unprepared', 'mixed-army', 'blocked-flank', 'unaffordable', 'equal-range']) {
  const contact = { speed: 2.75, combat: { hits: 1 }, cost: [150, 100] } as ContactFacts
  const trial = beginAirMemoryTrial(() => {
    call('LoadCatalogue', 1, false, 300, 150)
    call('Recipe', 0, 2, 100, 0, 25, 0, true)
    call('RecipeAirReach', 0, control === 'equal-range' ? 60 : 50)
  }, contact, 6)
  assert.equal(trial.step(5), 1)
  call('Foundation')
  call('SeparateBuilder')
  call('Funds', control === 'unaffordable' ? 99 : 100, 100)
  if (control !== 'unprepared') call('ConfirmAirPreparation')
  if (control === 'mixed-army') call('GroundPressure', 500)
  if (control === 'blocked-flank') call('UnsafeOnly')
  assert.equal(trial.step(20), 0, 'The first tower is still under construction')
  call('CompleteDefence')
  assert.equal(trial.step(35), control === 'prepared' ? 1 : 0, control)
  if (control === 'prepared') {
    assert.deepEqual([call('OrderBuilder'), call('OrderX'), call('OrderY')], [3, 14, 20])
    assert.equal(trial.step(40), 0)
    call('Foundation')
  }
}
console.log('Static anti-air ranking, local guard, placement, pending-build, construction reserves and opposite approach regressions passed')

const [input, output, ...extra] = process.argv.slice(2)
const approach = extra.includes('--approach')
const guards = extra.includes('--air-guards')
const memory = extra.includes('--air-memory')
const preparedFile = extra.find(flag => flag.startsWith('--retained-mobile='))
const raceFlags = extra.filter(flag => flag.startsWith('--race='))
assert.ok(Boolean(input) === Boolean(output) && (!memory || approach) &&
  (!extra.length || output && extra.length === Number(approach) + Number(guards) + Number(memory) +
    Number(Boolean(preparedFile)) + raceFlags.length),
  'Usage: runtime-static-air-defence.mts [AIR-FACTS.json REPORT.json [--approach [--air-memory]] [--air-guards] [--retained-mobile=ORDERS.json] [--race=ID ...]]')
try {
  if (input && output) {
    const source = read(input)
    const catalogue = JSON.parse(source.toString())
    assert.ok(catalogue.$catalog?.aircraftFixtures && catalogue.$catalog.nativeCasc, 'Expected a sealed air facts export')
    const races = selectAirRaces(catalogue.$catalog.races, raceFlags)
    const digest = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex')
    const preparedBytes = preparedFile ? read(preparedFile.slice('--retained-mobile='.length)) : undefined
    const prepared = preparedBytes ? JSON.parse(preparedBytes.toString()) : undefined
    if (prepared) {
      assert.equal(prepared.factsSha256, digest(source), 'Prepared orders refer to a different catalogue')
      assert.equal(prepared.kernelSha256, digest(wasm), 'Prepared orders use a different Galaxy kernel')
      assert.ok(Array.isArray(prepared.rememberedBudgetResults), 'Expected paired production receipts')
      for (const [race, graph] of races) {
        const receipts = prepared.rememberedBudgetResults.filter((candidate: { race: string }) => candidate.race === race)
        assert.equal(receipts.length, 1, 'Expected one paired production receipt for ' + race)
        assert.deepEqual(receipts[0].graph, graph)
      }
    }
    const aircraft = (catalogue.Terr as CatalogFacts | undefined)?.types.find(unit => unit.id === 'Banshee')
    if (approach || guards || prepared) assert.ok(aircraft?.combat?.flies && aircraft.combat.hits & 1 && aircraft.speed > 0,
      'Approach needs the sealed air-to-ground contact facts')
    const rows = races.map(([race, graph]) => {
      const facts: CatalogFacts = catalogue[race]
      const setup = catalogueDefences(facts)
      if (!setup) {
        const upgrade = catalogueDefenceUpgrade(facts)
        if (!upgrade) return { race, graph, status: 'unresolved', reason: 'No supported static anti-air recipe or structure upgrade with resolved weapon planes' }
        try {
          return { race, graph, status: 'passed', upgrade: exerciseDefenceUpgrade(upgrade, approach ? aircraft : undefined, memory) }
        } catch (error) {
          return { race, graph, status: 'failed', phase: 'structure defence upgrade', reason: String(error) }
        }
      }
      const { maker, recipes } = setup
      let phase = 'setup'
      try {
        const wallet = [Math.max(...recipes.map(recipe => recipe.product.cost[0])) + 200, Math.max(...recipes.map(recipe => recipe.product.cost[1])) + 150]
        const load = () => {
          call('LoadCatalogue', recipes.length, maker.structure, wallet[0]!, wallet[1]!)
          recipes.forEach(({ product, make }, entry) => {
            call('Recipe', entry, product.combat!.hits, ...product.cost, make.time, make.range, make.consumes)
            call('RecipeAirReach', entry, Math.floor(airReach(product) * 10))
          })
        }
        const exercise = (air: boolean) => {
          phase = air ? 'air order' : 'ground order'
          load()
          if (air) call('AirContact', 32, 20)
          assert.equal(call('Respond', air), 1, 'Galaxy sends a real construction order to the simulated port')
          assert.deepEqual([call('OrderBuilder'), call('OrderMaker')], [0, 11], 'the simulated owner builder gets the order')
          const recipe = recipes[call('OrderEntry')]!
          assert.notEqual(recipe.product.combat!.hits & (air ? 2 : 1), 0, 'the ordered structure can hit the contact plane')
          const position = [call('OrderX'), call('OrderY')]
          if (air) assert.ok(Math.hypot(position[0]! - 20, position[1]! - 20) <= 17, 'air defence stays near the threatened hall')
          else if (!maker.structure) assert.ok(position[0]! > 40, 'a walking builder can serve the safer base')
          const before = [call('Stock', 0), call('Stock', 1)]
          const remaining = before.map((bank, kind) => bank - recipe.product.cost[kind]!)
          assert.deepEqual(before, wallet, 'sending the order reserves the bank without charging it')
          assert.equal(call('Pending', 1, 7), 1, 'construction is pending')
          assert.deepEqual([call('ArmyMoney', 1), call('SpendableGas', 1)], remaining, 'reserved resources are unavailable for another order')
          assert.equal(call('Respond', air), 0, 'the planner does not emit a second order while the foundation is pending')
          assert.equal(call('BuildCount'), 1)
          call('Foundation')
          assert.equal(call('Pending', 1, 7), 0, 'observing the foundation settles the pending order')
          assert.deepEqual([call('Stock', 0), call('Stock', 1)], remaining, 'the simulated foundation charges once')
          assert.deepEqual([call('ArmyMoney', 1), call('SpendableGas', 1)], remaining, 'the foundation clears the reservation')
          return { product: recipe.product.id, maker: maker.id, entry: recipe.sourceEntry, position, hits: recipe.product.combat!.hits,
            ...(air && airReach(recipe.product) > 0 && { airReach: airReach(recipe.product),
              coversContact: Math.hypot(position[0]! - 32, position[1]! - 20) <= airReach(recipe.product) + 1 }),
            prerequisitesSimulatedReady: recipe.make.requires, bankBefore: before, bankAfter: remaining }
        }
        const air = exercise(true)
        let ground: ReturnType<typeof exercise> | null = null
        if (recipes.some(recipe => recipe.product.combat!.hits & 1)) {
          ground = exercise(false)
        } else {
          phase = 'ground without a counter'
          load()
          assert.equal(call('Respond', false), 0, 'an air-only tower is not a ground counter')
          assert.equal(call('BuildCount'), 0)
        }
        phase = 'locked or unaffordable'
        load()
        call('BuildReady', false)
        assert.equal(call('Respond', true), 0, 'a closed recipe cannot issue an order')
        call('BuildReady', true)
        call('Funds', 0, 0)
        assert.equal(call('Respond', true), 0, 'an unaffordable recipe cannot issue an order')
        phase = 'blocked local site'
        load()
        call('BlockLocal')
        assert.equal(call('Respond', true), 0, 'air defence is not ordered across the map when the threatened base has no space')
        assert.equal(call('BuildCount'), 0)
        const controls = ['closed-recipe', 'unaffordable', 'local-space-blocked', 'pending-order']
        if (approach) {
          load()
          approachContact(aircraft!)
          call('ReserveCounter')
          assert.equal(reviewApproach(aircraft!, approachStart, 4).review, 1)
          assert.equal(call('ActOnSight'), 0, 'a static order must respect the mobile budget')
          assert.equal(call('BuildCount'), 0)
          controls.push('reserved-mobile-counter')
        }
        if (maker.structure && recipes.find(recipe => recipe.sourceEntry === air.entry)!.make.range >= 120) {
          phase = 'distant yard'
          load()
          call('DistantYard')
          assert.equal(call('Respond', true), 1, 'the distant yard can still protect a hall inside its reach')
          assert.ok(call('OrderX') <= 20)
          call('Foundation')
          phase = 'distant yard with blocked local site'
          load()
          call('DistantYard')
          call('BlockLocal')
          assert.equal(call('Respond', true), 0, 'a distant yard with a blocked target stays within the same execution budget')
          controls.push('distant-yard', 'distant-yard-blocked')
        }
        const approachRuns = !approach ? undefined : sightLimits.map(sightLimit => {
          phase = 'scouted approach and paid foundation'
          load()
          approachContact(aircraft!)
          for (let second = 0; second <= Math.ceil(approachStart / aircraft!.speed); second++) {
            const { distance, review } = reviewApproach(aircraft!, sightLimit, second)
            if (!call('ActOnSight')) continue
            assert.equal(review, sightLimit === approachStart ? 1 : 2, 'the early and close approach qualify at their own ranges')
            assert.equal(call('SelectedSite'), 0)
            assert.deepEqual([call('OrderBuilder'), call('OrderMaker')], [0, 11])
            const recipe = recipes[call('OrderEntry')]!
            assert.ok(recipe.product.combat!.hits & 2)
            const position = [call('OrderX'), call('OrderY')]
            assert.ok(Math.hypot(position[0]! - 20, position[1]! - 20) <= 17)
            assert.equal(call('Pending', 1, 7), 1)
            const paid = wallet.map((amount, resource) => amount - recipe.product.cost[resource]!)
            assert.deepEqual([call('ArmyMoney', 1), call('SpendableGas', 1)], paid)
            call('Foundation')
            assert.deepEqual([call('Stock', 0), call('Stock', 1)], paid)
            return { sightLimit, start: approachStart, second, contactDistance: distance, warning: review === 1,
              position, product: recipe.product.id, maker: maker.id, entry: recipe.sourceEntry,
              bankBefore: wallet, bankAfter: paid, prerequisitesSimulatedReady: recipe.make.requires }
          }
          return { sightLimit, start: approachStart, reason: 'No accepted direct defence recipe during the approach' }
        })
        let memoryRun
        let flankTrial
        if (memory) {
          phase = 'defence after losing sight'
          const sequence = beginAirMemoryTrial(load, aircraft!)
          for (let second = 1; second < sequence.conditions.nextSight; second++) {
            if (!sequence.step(second)) continue
            const recipe = recipes[call('OrderEntry')]!
            assert.ok(recipe.product.combat!.hits & 2)
            const position = [call('OrderX'), call('OrderY')]
            assert.ok(Math.hypot(position[0]! - 20, position[1]! - 20) <= 17)
            assert.equal(call('Pending', 1, 7), 1)
            const paid = wallet.map((amount, resource) => amount - recipe.product.cost[resource]!)
            assert.deepEqual([call('ArmyMoney', 1), call('SpendableGas', 1)], paid)
            assert.equal(sequence.step(second + 5), 0, 'a pending remembered foundation is not ordered twice')
            call('Foundation')
            call('CompleteDefence')
            assert.equal(sequence.step(second + 10), 0, 'one completed remembered defence is enough')
            assert.deepEqual([call('Stock', 0), call('Stock', 1)], paid)
            memoryRun = { ...sequence.conditions, second, position, product: recipe.product.id, maker: maker.id,
              entry: recipe.sourceEntry, bankBefore: wallet, bankAfter: paid, prerequisitesSimulatedReady: recipe.make.requires }
            break
          }
          memoryRun ??= { ...sequence.conditions, reason: 'No accepted static order while the contact was hidden' }
          const receipt: PreparedReceipt | undefined = prepared?.rememberedBudgetResults.find((candidate: { race: string }) => candidate.race === race)
          const mobile = receipt?.flankPreparation
          const home = facts.races[0]?.start.map(item => facts.types[item.type]).find(type => type?.dropOff)
          const againstHall = home && raidWeaponStats(aircraft!, home)
          if (mobile?.preparedOrder && mobile.orders.length && againstHall && 'position' in memoryRun) {
            phase = 'opposite approach from the shared defence bank'
            const original = memoryRun
            const trial = beginAirMemoryTrial(load, aircraft!, againstHall.range)
            assert.equal(trial.step(original.second), 1)
            const recipe = recipes[call('OrderEntry')]!
            const firstPosition: [number, number] = [call('OrderX'), call('OrderY')]
            const firstBuilder = call('OrderBuilder')
            assert.equal(recipe.product.id, original.product)
            assert.deepEqual(firstPosition, original.position)
            const bankFromOrders = original.bankAfter.map((value, index) => value - mobile.orders.reduce(
              (spent, order) => spent + (index === 0 ? order.payment.minerals : order.payment.vespene), 0))
            assert.deepEqual(mobile.bankAfter, bankFromOrders, 'Mobile orders and the first foundation must debit the same bank')
            call('Foundation')
            if (recipe.make.consumes) call('SeparateBuilder')
            call('Funds', ...bankFromOrders)
            call('ConfirmAirPreparation')
            const travel = (from: number[], to: number[]) => maker.structure ? 0 :
              Math.hypot(to[0]! - from[0]!, to[1]! - from[1]!) / maker.speed
            const firstReadyAt = original.second + travel([20, 20], firstPosition) + recipe.make.time
            for (let second = original.second + 1; second < trial.conditions.nextSight; second++) {
              if (second === Math.ceil(firstReadyAt)) {
                call('CompleteDefence')
                if (!recipe.make.consumes) call('BuilderAtGuard')
              }
              if (!trial.step(second)) continue
              assert.ok(second >= firstReadyAt, 'The first defence must be ready before the second order')
              assert.equal(recipes[call('OrderEntry')]!.product.id, original.product)
              const position: [number, number] = [call('OrderX'), call('OrderY')]
              const secondBuilder = call('OrderBuilder')
              assert.equal(secondBuilder === firstBuilder, !recipe.make.consumes, 'A consumed constructor may not take the new order')
              assert.ok((firstPosition[0] - 20) * (position[0] - 20) + (firstPosition[1] - 20) * (position[1] - 20) < 0,
                'The new tower must actually cover the opposite side')
              const bankAfter = bankFromOrders.map((value, index) => value - recipe.product.cost[index]!)
              assert.deepEqual([call('ArmyMoney', 1), call('SpendableGas', 1)], bankAfter)
              assert.equal(trial.step(second + 5), 0, 'The second pending order must not be duplicated')
              call('Foundation')
              const builderPosition = maker.structure || recipe.make.consumes ? [20, 20] : firstPosition
              const readyAt = second + travel(builderPosition, position) + recipe.make.time
              assert.deepEqual([call('Stock', 0), call('Stock', 1)], bankAfter)
              assert.equal(trial.step(second + 10), 0, 'The visible second foundation must not be duplicated')
              call('CompleteDefence')
              assert.equal(trial.step(Math.max(second + 15, Math.ceil(readyAt))), 0, 'A covered site may not order a third tower')
              flankTrial = { status: 'passed', readyAt, order: { start: original.start, second, position, builderPosition,
                product: original.product, maker: original.maker, entry: original.entry }, builders: [firstBuilder, secondBuilder],
                consumedBuilders: recipe.make.consumes ? 2 : 0, bankBefore: bankFromOrders, bankAfter }
              break
            }
            flankTrial ??= { status: 'unresolved', reason: 'No payable second foundation covering the reverse approach before repeat sight' }
          }
        }
        return { race, graph, status: 'passed', air, ground, controls, approachRuns, memoryRun, flankTrial }
      } catch (error) {
        return { race, graph, status: 'failed', phase, reason: String(error) }
      }
    })
    const guardRows = guards ? races.map(([race, graph]) => {
      try {
        return { race, graph, ...exerciseAirGuards(catalogue[race] as CatalogFacts, aircraft!) }
      } catch (error) {
        return { race, graph, status: 'failed', reason: error instanceof Error ? error.message : String(error) }
      }
    }) : undefined
    const retainedRows = prepared ? races.map(([race, graph]) => {
      const receipt = prepared.rememberedBudgetResults.find((candidate: { race: string }) => candidate.race === race)
      try {
        const facts: CatalogFacts = catalogue[race]
        const retained = exerciseRetainedGuard(facts, aircraft!, receipt)
        const flankTrial = rows.find(row => row.race === race)?.flankTrial
        const flankReserve = flankTrial?.status === 'passed' && receipt.flankPreparation
          ? exerciseRetainedGuard(facts, aircraft!, { ...receipt, preparation: [receipt.flankPreparation] }, true) : undefined
        return { race, graph, ...retained, flankReserve }
      } catch (error) {
        return { race, graph, status: 'failed', reason: String(error) }
      }
    }) : undefined
    write(output, JSON.stringify({ scenario: 'StaticAirDefence', input, catalogueSha256: digest(source), galaxySha256: digest(galaxy),
      runnerSha256: digest(read(new URL(import.meta.url))), fallbackSupportSha256: digest(stockConfig),
      kernelSha256: digest(wasm), completeRoster: rows.length === catalogue.$catalog.activeFactionCount,
      ...(guardRows && { guardRows }),
      ...(retainedRows && { retainedRows, preparedMobileSha256: digest(preparedBytes!) }), rows }, null, 2) + '\n')
    const count = (status: string) => rows.filter(row => row.status === status).length
    console.log(`Static air reply: ${count('passed')} passed, ${count('failed')} failed, ${count('unresolved')} unresolved: ${output}`)
    if (guardRows) console.log('Ready air guard orders: ' + guardRows.map(row => `${row.race}: ${row.status}`).join(', '))
    if (retainedRows) console.log('Retained reserve after production: ' + retainedRows.map(row => `${row.race}: ${row.status}`).join(', '))
    if ([...rows, ...(guardRows ?? []), ...(retainedRows ?? [])].some(row => row.status !== 'passed')) process.exitCode = 1
  }
} finally {
  kernel.dispose()
}

function catalogueDefences(facts: CatalogFacts) {
  // This probe begins with a usable builder and no mobile anti-air. Carrier deployment, missing
  // prerequisite paths, engineering upgrades and the physics of combat have independent scenarios.
  const choices = facts.types.flatMap(maker => maker.makes.flatMap((make, sourceEntry) => {
    const product = facts.types[make.product]
    if (!landDefenceBuilder(maker) || make.kind !== 'build' || make.blockedOnReadyMaker || make.carrier || make.count !== 1 ||
        make.batch || (make.range > 0 && make.range < 4 && maker.structure) || !product?.structure ||
        product.dropOff || !product.combat?.hits || product.battle?.requiresOccupant ||
        product.combat.unresolved.length || product.cost[0] <= 0 ||
        product.makes.some(recipe => recipe.kind === 'train')) return []
    return [{ maker, make, product, sourceEntry }]
  })).sort((a, b) => (a.product.cost[0] + a.product.cost[1]) - (b.product.cost[0] + b.product.cost[1]))
  const air = choices.find(choice => choice.product.combat!.hits & 2)
  if (!air) return undefined
  const ground = choices.find(choice => choice.maker === air.maker && choice.product.combat!.hits === 1)
  return { maker: air.maker, recipes: ground ? [air, ground] : [air] }
}

function landDefenceBuilder(maker: CatalogFacts['types'][number]) {
  return maker.structure || (maker.speed > 0 && !maker.combat?.flies && !maker.combat?.waterOnly)
}

function airReach(type: CatalogFacts['types'][number]) {
  return Math.max(0, ...(type.battle?.weapons ?? []).filter(weapon => {
    const [required = '', excluded = ''] = weapon.filters.toLowerCase().split(';')
    return !required.split(',').includes('ground') && !excluded.split(',').includes('air')
  }).map(weapon => weapon.range))
}

function catalogueDefenceUpgrade(facts: CatalogFacts) {
  for (const maker of facts.types) {
    for (const [entry, make] of maker.makes.entries()) {
      if (!landDefenceBuilder(maker) || make.kind !== 'build' || make.blockedOnReadyMaker || make.carrier || make.count !== 1 || make.batch ||
          (maker.structure && make.range > 0 && make.range < 4)) continue
      const origin = facts.types[make.product]
      if (!origin?.structure || origin.dropOff || !origin.combat || origin.combat.unresolved.length ||
          (origin.combat.hits & 2) || origin.makes.some(recipe => recipe.kind === 'train')) continue
      const upgrades = (origin.structureMorphs ?? []).flatMap(({ product, ability, requirement, time, execution }) => {
        const target = facts.types[product]
        if (!target?.structure || target.dropOff || target.food < origin.food || target.battle?.requiresOccupant ||
            target.combat?.unresolved.length ||
            !target.combat || !(target.combat.hits & 2) || target.makes.some(recipe => recipe.kind === 'train')) return []
        const price = execution?.abilityFeeOnly ??
          target.cost.map((cost, kind) => cost >= origin.cost[kind]! ? cost - origin.cost[kind]! : cost)
        return [{ target, ability, requirement, price, time }]
      })
      if (upgrades.length > 0 && upgrades.length <= 4) return { maker, entry, make, origin, upgrades }
    }
  }
}

type PreparedReceipt = {
  status: string
  construction?: { raidAt: number; nextSight: number; scoutingDistance: number; memorySeconds: number }
  preparation?: Preparation[]
  flankPreparation?: Preparation & { preparedOrder: boolean; bankAfter: number[] }
}
type Preparation = { prepared: boolean; producers: number; orders: {
  uid: number; maker: string; recipe: number; product: string; countOrdered: number; planeMask: number; issuedAt: number
  payment: { minerals: number; vespene: number }
}[] }

function exerciseRetainedGuard(facts: CatalogFacts, aircraft: ContactFacts, receipt: PreparedReceipt, recordFormation = false) {
  const { construction } = receipt
  const mode = receipt.preparation?.find(candidate => candidate.prepared)
  if (receipt.status !== 'passed' || !construction || !mode) return { status: 'unresolved', reason: 'No paired production receipt' }
  const { raidAt, nextSight, scoutingDistance, memorySeconds } = construction
  const home = facts.types[facts.profile?.hall ?? 0]?.dropOff ? facts.types[facts.profile!.hall] :
    facts.races[0]?.start.map(start => facts.types[start.type]).find(type => type?.dropOff)
  const threat = home && raidWeaponStats(aircraft, home)
  if (!home?.battle || !threat) return { status: 'unresolved', reason: 'No modelled attack against the starting hall' }
  const actors = mode.orders.flatMap((order, index) => {
    if (!(order.planeMask & 2) || order.issuedAt >= nextSight) return []
    const maker = facts.types.find(type => type.id === order.maker)
    const make = maker?.makes[order.recipe]
    assert.ok(make?.kind === 'train' && make.count === order.countOrdered && facts.types[make.product]?.id === order.product,
      'The reserve must come from the accepted production recipe')
    const unit = facts.types[make.product]!
    const fire = raidWeaponStats(unit, aircraft)
    if (!fire || !unit.battle || unit.speed <= 0 || unit.combat?.waterOnly) return []
    const ready = order.issuedAt + (make.warp?.materialize ?? make.time)
    if (ready >= nextSight) return []
    return Array.from({ length: make.count }, (_, member) => {
      const y = 20 + (order.uid - (mode.producers - 1) / 2 + member - (make.count - 1) / 2) * 0.75
      return { index, member, unit, fire, ready, position: [16, y] as [number, number],
        type: 40 + index, point: undefined as [number, number] | undefined, issued: 0 }
    })
  })
  if (!actors.length) return { status: 'unresolved', reason: 'No ready, modelled mobile counter before the next sighting' }
  assert.ok(actors.length < 16 && actors.every(actor => actor.type < 48), 'The fixture supports up to 15 units from eight orders')
  call('GuardSetup')
  approachContact(aircraft)
  const life = (type: ContactFacts) => Math.round(type.battle!.life + type.battle!.shields)
  const rate = (value: number) => Math.round(value * 10)
  call('GuardStats', 6, 513, life(aircraft), rate(threat.rate), 0, rate(threat.range), 0)
  call('GuardStats', 39, 0, life(home), 0, 0, 0, 0)
  const units = actors.map((actor, i) => {
    const uid = i + 1
    const mask = actor.unit.combat!.hits | (actor.unit.combat!.flies ? 512 : 0)
    call('GuardStats', actor.type, mask, life(actor.unit), 0, rate(actor.fire.rate), 0, rate(actor.fire.range))
    call('GuardUnit', uid, actor.type, 16, Math.round(actor.position[1]), false, true, 0)
    return { ...actor, uid }
  })
  assert.equal(call('Review', 100, Math.round((20 + scoutingDistance) * 10), 20, 3), 1)
  const expiry = call('MemoryUntil')
  assert.equal(expiry, 100 + memorySeconds)
  const orders: { index: number; member: number; at: number; ready: number; product: string; point: [number, number] }[] = []
  let atRaid
  let beforeSight
  let firstHeld = 0
  for (let second = 1; second < nextSight; second++) {
    for (const guard of units) {
      const { uid, type, position } = guard
      if (second === Math.ceil(guard.ready)) {
        call('GuardUnit', uid, type, Math.round(position[0]), Math.round(position[1]), true, true, 0)
      }
      if (second < guard.ready) continue
      if (guard.point) {
        const dx = guard.point[0] - position[0], dy = guard.point[1] - position[1]
        const step = Math.min(1, guard.unit.speed / Math.max(0.01, Math.hypot(dx, dy)))
        position[0] += dx * step
        position[1] += dy * step
      }
      call('GuardPosition', uid, Math.round(position[0] * 10), Math.round(position[1] * 10))
    }
    call('Review', 100 + second, 200, 20, 0)
    const selected = call('GuardStep', 0)
    const reserve = call('ReserveGuard')
    if (selected === 0) {
      assert.equal(reserve, -1)
      continue
    }
    assert.equal(selected, 1)
    const guard = units[reserve - 1]!
    assert.ok(guard && second >= guard.ready)
    const issued = call('GuardOrders', guard.uid)
    if (issued > guard.issued) {
      guard.issued = issued
      guard.point = [call('GuardTarget', guard.uid, false), call('GuardTarget', guard.uid, true)]
      orders.push({ index: guard.index, member: guard.member, at: second, ready: guard.ready, product: guard.unit.id, point: guard.point })
    }
    assert.ok(guard.point && call('GuardInterceptCount', guard.uid) === 0)
    if (firstHeld === 0) firstHeld = reserve
    assert.equal(firstHeld, reserve, 'later arrivals do not displace an eligible reserve')
    const snapshot = { index: guard.index, member: guard.member, product: guard.unit.id, point: guard.point,
      position: guard.position.slice(), stationed: Math.hypot(guard.point[0] - guard.position[0], guard.point[1] - guard.position[1]) < 0.01 }
    if (second === raidAt) atRaid = snapshot
    if (second === nextSight - 1) beforeSight = snapshot
  }
  if (!beforeSight) return { status: 'unresolved', reason: 'No local reserve held until the next sighting' }
  const formation = recordFormation ? units.map(unit => ({ index: unit.index, member: unit.member, product: unit.unit.id,
    position: unit.position, ready: unit.ready })) : undefined
  call('Review', expiry, 200, 20, 0)
  assert.equal(call('GuardStep', 0), 0)
  return { status: 'passed', raidAt, nextSight, orders, atRaid, beforeSight, formation, expired: true }
}

function exerciseAirGuards(facts: CatalogFacts, aircraft: ContactFacts) {
  const home = facts.types[facts.profile?.hall ?? 0]?.dropOff ? facts.types[facts.profile!.hall] :
    facts.races[0]?.start.map(start => facts.types[start.type]).find(type => type?.dropOff)
  if (!home?.battle || home.battle.life <= 0) return { status: 'unresolved', reason: 'No modelled starting hall' }
  const threat = raidWeaponStats(aircraft, home)
  if (!threat) return { status: 'unresolved', reason: 'No resolved air strike against the hall' }
  const trained = new Set(facts.types.flatMap(type => type.makes.filter(make => make.kind === 'train').map(make => make.product)))
  const race = facts.races[0]?.id
  const support = new Set(facts.profile ? facts.profile.support?.map(index => facts.types[index]?.id) :
    race === 'Terr' || race === 'Zerg' || race === 'Prot' ? fallbackSupport[race]?.support : undefined)
  const choices = [...trained].map(index => facts.types[index]!).filter(type =>
    !support.has(type.id) && !type.structure && !type.harvests && type.food < 0 && type.speed > 0 &&
    type.battle && !type.combat?.waterOnly && ((type.combat?.hits ?? 0) & 2) !== 0)
    .flatMap(unit => {
      const fire = raidWeaponStats(unit, aircraft)
      return fire ? [{ unit, fire }] : []
    }).sort((a, b) => a.unit.cost[0] + 2 * a.unit.cost[1] - b.unit.cost[0] - 2 * b.unit.cost[1] ||
      b.fire.rate - a.fire.rate || a.unit.id.localeCompare(b.unit.id))
  const choice = choices[0]
  if (!choice) return { status: 'unresolved', reason: 'No trained mobile counter with a modelled shot against the raiders' }
  const { unit, fire } = choice
  const coordinates = [[9, 19], [9, 21], [3, 19], [3, 21], [0, 18], [0, 22]] as const
  const mask = (unit.combat!.hits & 3) + (unit.combat!.flies ? 512 : 0)
  const life = (type: ContactFacts) => Math.round(type.battle!.life + type.battle!.shields)
  const range = (value: number) => Math.round(value * 10)
  const runs = sightLimits.map(sightLimit => {
    call('GuardSetup')
    approachContact(aircraft)
    call('GuardStats', 6, 513, life(aircraft), range(threat.rate), 0, range(threat.range), 0)
    call('GuardStats', 39, 0, life(home), 0, 0, 0, 0)
    call('GuardStats', 30, mask, life(unit), 0, range(fire.rate), 0, range(fire.range))
    call('GuardStats', 35, 2, life(unit), 0, range(fire.rate), 0, range(fire.range))
    for (const [i, [x, y]] of coordinates.entries()) call('GuardUnit', i + 1, 30, x, y, true, true, 0)
    call('GuardUnit', 7, 31, 15, 22, true, true, 0)
    call('GuardUnit', 8, 30, 15, 18, true, true, 3)
    call('GuardUnit', 9, 35, 16, 21, true, false, 0)
    call('GuardUnit', 10, 30, 65, 21, true, true, 0)
    call('GuardUnit', 11, 30, 15, 24, false, true, 0)
    call('GuardUnit', 12, 34, 15, 26, true, true, 0)
    call('GuardUnit', 13, 32, 15, 28, true, true, 0)
    // Give the excluded units compelling weapon data; their assignment still takes precedence.
    for (const type of [32, 34]) call('GuardStats', type, 2, 500, 0, 500, 0, 100)
    call('GuardStats', 31, 1, 150, 400, 0, 60, 0)
    const seenAt = Math.ceil((approachStart - sightLimit) / aircraft.speed)
    for (let second = seenAt; second <= Math.ceil(approachStart / aircraft.speed); second++) {
      const { distance } = reviewApproach(aircraft, sightLimit, second)
      const count = call('GuardStep', distance <= sightLimit ? 3 : 0)
      if (!count) continue
      const orders = coordinates.map((position, i) => {
        const uid = i + 1
        const issued = call('GuardOrders', uid) === 1
        return { uid, position, ...(issued && { second,
          point: [call('GuardTarget', uid, false), call('GuardTarget', uid, true)] }) }
      })
      assert.equal(orders.filter(order => order.point).length, count)
      for (let i = 7; i <= 13; i++) assert.equal(call('GuardOrders', i), 0, 'keep other duties and unavailable fighters out of the group')
      const radius = call('GuardRadius')
      assert.ok(radius > 0 && radius <= 42)
      call('GuardStep', 3)
      assert.ok(orders.every(order => call('GuardOrders', order.uid) === Number(Boolean(order.point))),
        'repeat sight must not reissue a stable guard order')
      const known = orders.flatMap(order => order.point ? [{ order, point: order.point,
        position: [...order.position], stages: 1 }] : [])
      const interceptions: { uid: number; second: number; target: number; position: number[] }[] = []
      const stopsAt = Math.ceil(approachStart / aircraft.speed) + 8
      const strikeDistance = Math.max(0.1, threat.range + aircraft.battle!.radius + home.battle!.radius)
      for (let at = second + 1; at <= stopsAt; at++) {
        for (const guard of known) {
          if (interceptions.some(order => order.uid === guard.order.uid)) continue
          const dx = guard.point[0]! - guard.position[0]!
          const dy = guard.point[1]! - guard.position[1]!
          const scale = Math.min(1, unit.speed / Math.max(0.01, Math.hypot(dx, dy)))
          guard.position[0]! += dx * scale
          guard.position[1]! += dy * scale
          call('GuardPosition', guard.order.uid, Math.round(guard.position[0]! * 10), Math.round(guard.position[1]! * 10))
        }
        const distance = Math.max(strikeDistance, approachStart - at * aircraft.speed)
        call('Review', 100 + at, Math.round((20 + distance) * 10), 20, 3)
        call('GuardStep', 3)
        for (const guard of known) {
          const { uid } = guard.order
          if (interceptions.some(order => order.uid === uid)) continue
          if (call('GuardInterceptCount', uid) > 0) {
            const target = call('GuardIntercept', uid)
            assert.ok(distance <= 20 && target >= 0 && target < 3)
            interceptions.push({ uid, second: at, target, position: [...guard.position] })
          } else if (call('GuardOrders', uid) !== guard.stages) {
            guard.point = [call('GuardTarget', uid, false), call('GuardTarget', uid, true)]
            guard.stages = call('GuardOrders', uid)
          }
        }
      }
      assert.ok(!interceptions.length || fire.range <= 1.5, 'only short-range anti-air issues an intercept')
      call('Review', call('MemoryUntil') + 1, 200, 20, 0)
      assert.equal(call('GuardStep', 0), 0, 'expired memories release the guard assignment')
      return { sightLimit, start: approachStart, horizon: radius, detail: 'Orders issued to selected ready fighters', orders, interceptions }
    }
    return { sightLimit, start: approachStart, detail: 'No attack-move orders', orders: coordinates.map((position, i) => ({ uid: i + 1, position })) }
  })
  const status = runs.every(run => run.orders.some(order => 'point' in order)) ? 'passed' : 'failed'
  return { status, unit: unit.id, hall: home.id, runs }
}

function exerciseDefenceUpgrade({ maker, entry, make, origin, upgrades }: NonNullable<ReturnType<typeof catalogueDefenceUpgrade>>,
  aircraft?: ContactFacts, memory = false) {
  const score = (option: typeof upgrades[number]) => option.price[0]! + 10 * option.price[1]!
  const best = upgrades.reduce((current, option) => score(option) < score(current) ? option : current)
  const expectedForm = 27 + upgrades.indexOf(best)
  const wallet = origin.cost.map((cost, kind) => cost + Math.max(...upgrades.map(choice => choice.price[kind]!)) + 200)
  const load = () => {
    call('LoadCatalogue', 1, maker.structure, wallet[0]!, wallet[1]!)
    call('Recipe', 0, origin.combat!.hits, ...origin.cost, make.time, make.range, make.consumes)
    call('MorphSetup', origin.food, upgrades.length)
    upgrades.forEach(({ target, price, time }, index) =>
      call('MorphRecipe', index, target.combat!.hits, target.food, price[0]!, price[1]!, Math.floor(airReach(target) * 10), Math.ceil(time ?? 0)))
  }
  load()
  call('AirContact', 32, 20)
  assert.equal(call('Respond', true), 1, 'order the base structure at the site under air attack')
  assert.deepEqual([call('BuildCount'), call('MorphOrders')], [1, 0])
  const position = [call('OrderX'), call('OrderY')]
  assert.ok(Math.hypot(position[0]! - 20, position[1]! - 20) <= 17)
  call('Respond', true)
  assert.deepEqual([call('BuildCount'), call('MorphOrders')], [1, 0], 'one foundation waits for completion')
  call('Foundation')
  assert.equal(call('Pending', 1, 7), 0)
  assert.equal(call('Respond', true), 1, 'upgrade the completed base structure')
  assert.deepEqual([call('BuildCount'), call('MorphOrders'), call('MorphUid'), call('MorphForm')], [1, 1, 1, expectedForm])
  assert.deepEqual([call('Stock', 0), call('Stock', 1)], wallet.map((bank, kind) => bank - origin.cost[kind]! - best.price[kind]!),
    'construction and upgrade charge their separate prices once')
  call('Respond', true)
  assert.deepEqual([call('BuildCount'), call('MorphOrders')], [1, 1], 'one upgrade waits for completion')
  call('MorphComplete')
  assert.equal(call('GuardType'), expectedForm)
  load()
  call('MorphReady', false)
  assert.equal(call('Respond', true), 0, 'a locked upgrade does not induce an unarmed foundation')
  call('MorphReady', true)
  const minimumTotal = [0, 1].map(kind => origin.cost[kind]! + Math.min(...upgrades.map(option => option.price[kind]!)))
  if (minimumTotal.some(value => value > 0)) {
    call('Funds', Math.max(0, minimumTotal[0]! - 1), Math.max(0, minimumTotal[1]! - 1))
    assert.equal(call('Respond', true), 0, 'the available bank must cover both stages')
  }
  assert.equal(call('BuildCount'), 0)
  load()
  call('BlockLocal')
  assert.equal(call('Respond', true), 0, 'no foundation is ordered away from the defended base')
  assert.equal(call('BuildCount'), 0)
  load()
  call('ReserveCounter')
  assert.equal(call('Respond', true), 1, 'the defence slot is handled while the budget goes to a mobile counter')
  assert.deepEqual([call('BuildCount'), call('MorphOrders')], [0, 0], 'the deferred order does not start either stage')
  assert.equal(call('BudgetSeconds'), make.time + Math.ceil(best.time ?? 0))
  assert.equal(call('BudgetMinerals'), origin.cost[0] + best.price[0]!)
  if (origin.combat!.hits === 0) {
    load()
    assert.equal(call('Respond', false), 0, 'a ground contact alone does not request this upgrade')
    assert.equal(call('BuildCount'), 0)
  }
  const buildAndMorph = (first: number, limit: number, review: (second: number) => { distance?: number; review: number },
    expectedReview: number) => {
    let foundation: { second: number; position: [number, number]; readyAt: number; contactDistance?: number } | undefined
    for (let second = first; second <= limit; second++) {
      const observed = review(second)
      if (foundation && second === foundation.readyAt) call('Foundation')
      if (call('ActOnSight') && !foundation) {
        assert.equal(observed.review, expectedReview)
        assert.equal(call('Pending', 1, 7), 1)
        assert.deepEqual([call('BuildCount'), call('MorphOrders')], [1, 0])
        const position = [call('OrderX'), call('OrderY')] as [number, number]
        assert.ok(maker.structure || maker.speed > 0, 'Missing builder movement facts')
        const travel = maker.structure ? 0 : Math.hypot(position[0] - 20, position[1] - 20) / maker.speed
        foundation = { second, position, readyAt: Math.ceil(second + travel + make.time), contactDistance: observed.distance }
      }
      if (call('MorphOrders') === 0) continue
      assert.ok(foundation && second >= foundation.readyAt, 'the upgrade must wait for a finished base structure')
      assert.deepEqual([call('BuildCount'), call('MorphOrders'), call('MorphUid'), call('MorphForm')], [1, 1, 1, expectedForm])
      const paid = wallet.map((amount, resource) => amount - origin.cost[resource]! - best.price[resource]!)
      assert.deepEqual([call('Stock', 0), call('Stock', 1)], paid)
      return { second: foundation.second, morphSecond: second, foundationReadyAt: foundation.readyAt,
        contactDistance: foundation.contactDistance, position: foundation.position, product: best.target.id, maker: maker.id,
        origin: origin.id, ability: best.ability, foundationEntry: entry, bankBefore: wallet, bankAfter: paid,
        prerequisitesSimulatedReady: { foundation: make.requires, upgrade: best.requirement } }
    }
    return { reason: foundation ? 'Foundation ordered, upgrade not yet accepted' : 'No accepted foundation and upgrade sequence',
      pendingFoundation: foundation }
  }
  const approachRuns = aircraft && sightLimits.map(sightLimit => {
    load()
    approachContact(aircraft)
    const limit = Math.ceil(approachStart / aircraft.speed + make.time + 30)
    return { sightLimit, start: approachStart,
      ...buildAndMorph(0, limit, second => reviewApproach(aircraft, sightLimit, second), sightLimit === approachStart ? 1 : 2) }
  })
  let memoryRun
  if (memory && aircraft) {
    const sequence = beginAirMemoryTrial(load, aircraft)
    const order = buildAndMorph(1, sequence.conditions.nextSight - 1, second => {
      sequence.hide(second)
      return { review: 0 }
    }, 0)
    if (order.morphSecond !== undefined) {
      call('MorphComplete')
      assert.equal(sequence.step(order.morphSecond + 5), 0)
      assert.deepEqual([call('BuildCount'), call('MorphOrders')], [1, 1], 'a finished upgraded defence satisfies a remembered raid')
    }
    memoryRun = { ...sequence.conditions, ...order }
  }
  return { origin: origin.id, product: best.target.id, maker: maker.id, foundationEntry: entry, ability: best.ability, requirement: best.requirement, position,
    hits: best.target.combat!.hits, foundationCost: origin.cost, upgradeCost: best.price, upgradeTime: best.time,
    alternatives: upgrades.map(({ target, price, requirement }) => ({ product: target.id, price, requirement })),
    controls: ['pending-foundation', 'pending-upgrade', 'locked-upgrade', 'total-cost', 'local-space-blocked'], approachRuns, memoryRun }
}
