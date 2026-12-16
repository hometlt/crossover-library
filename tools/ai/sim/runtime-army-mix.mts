// Exercise the Galaxy mix selector over changes to the enemy composition.
import assert from 'node:assert/strict'
import { readFileSync as read, writeFileSync as write } from 'node:fs'
import { createHash } from 'node:crypto'
import type { CatalogFacts } from './catalog-facts.ts'
import { raidWeaponStats, selectAirRaces } from './air-raid-outcome.mts'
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

const army = read(new URL('../Army.galaxy', import.meta.url), 'utf8').replaceAll('\r\n', '\n')
const stockRaceConfig: Record<string, { support?: string[] }> = JSON.parse(read(new URL('../race-config.json', import.meta.url), 'utf8')).races
const state = army.match(/^(?:bool|int)\[(?:16|480|1920|4096)\] libCCAI_(?:ArmyOn|ArmyHoldUnit|TechMorphHoldUnit|FoeValue|ForeTotal|UnitAsked|UnitRestUntil|Opt(?:On|Count|Type|Fails|Blocked|FailedMakerUid|FailedMakerBorn|Retired|RetiredUntil|Score|CostA|CostB|Struct|Ready|CanOrder|Maker|Entry|ReadyMaker|ReadyEntry|AltCount|AltMaker|AltEntry));(?: *\/\/[^\n]+)?$/gmu)
const constants = army.match(/^const int libCCAI_ARMY_(?:Better|MixRetry|TechFrom|TechDeep|EarlyPath|KindsPerStruct|AlternateRecipes) = \d+;$/gmu)
assert.equal(state?.length, 29)
assert.equal(constants?.length, 7)
const orderState = army.match(/^int\[(?:16|160|480|4096)\] libCCAI_(?:ArmyOrder(?:Batch|Share|Off)|ArmyAlt(?:Command)?Orders|ArmyWhy|Opt(?:Have|Supply)|UnitAsked(?:At|Maker|Entry));$/gmu)
assert.equal(orderState?.length, 11)
const dispatchState = army.match(/^(?:int(?:\[\d+\])? libCCAI_(?:ArmyCount|ArmyStarted|DbgDrop|DbgDrops|DbgPass|OptDrops|OptWeight)|const int libCCAI_ARMY_(?:GasRich|OrderConfirm|Spare|SupportFrom|SupportRatio|SupportWeight|TechStep) = \d+);$/gmu)
assert.equal(dispatchState?.length, 14)
const before = army.match(/^int\[(?:480\] libCCAI_OptBefore|16\] libCCAI_RefillUntil);$/gmu)
assert.equal(before?.length, 2)
dispatchState.push(...before)
const airState = army.match(/^(?:int\[(?:16|480)\] libCCAI_(?:OptHits|OptAirOpportunity|ArmyAirPrice|OptAirProducer|ArmyAirCounter|ArmyAirStarts|FoeAirWorth|ForeAir)|const int libCCAI_ARMY_Air(?:GasReady|Affordable|Open) = \d+);$/gmu)
assert.equal(airState?.length, 11)
const chargeState = army.match(/^(?:int\[16\] libCCAI_ArmyCharge(?:At|Seen|Asked|Taken)|const int libCCAI_ARMY_(?:ChargeSources|Surplus) = \d+);$/gmu)
assert.equal(chargeState?.length, 6)
// Final-cap packing reads the census's ready producer of each option.
const packState = army.match(/^(?:(?:bool|int)(?:\[\d+\])? libCCAI_(?:ArmyPack(?:able|Foods|Room)|OptReadyUnit)|const int libCCAI_ARMY_PackRoom = \d+);$/gmu)
assert.equal(packState?.length, 5)
const sightState = army.match(/^(?:(?:int|bool)\[\d+\] libCCAI_Foe(?:Type|History|Epoch|ContactTag|ContactForm|ContactEpoch|ContactSince|LossPending|SightForm|Now|Flies|Types|Armored|Light|AntiArmored|AntiLight|TraitWorth|BonusWorth|AntiAir|Siege|Splash|SplashRange|SplashCount|Count|FirstAt|SeenAt)|const (?:int|fixed) libCCAI_(?:ARMY_(?:Memory|MemoryBuckets|ContactSets|ContactWays|SiegeRange)|PW_FoeKnown) = [\d.]+);/gmu)
assert.ok(sightState)
const parts = ['ArmyBudgetBlock', 'ArmyBatchOff', 'ArmyRecordOrder', 'ArmyAirExtraWeight', 'ArmyPriorityAirMaker', 'ArmyTurnScore', 'ArmyOnOfStruct', 'ArmyOptionEligible', 'ArmyPickOption', 'ArmyUseOption', 'ArmyTurnOn',
  'ArmyMatchRecipe', 'ArmyRecipe', 'ArmyAirSpecialistAllowed', 'ArmyAirOpportunity', 'ArmyAirFireTime', 'ArmyAirOption', 'ArmyAirBuildBudget', 'ArmyUseAirOption',
  'ArmyProbeMixOption', 'ArmyReplaceMix', 'ArmyBlockProduction', 'ArmyRetryProduction', 'ArmyDuplicateFits', 'ArmyRestoresBatch',
  'TechEntryOf', 'ArmyTrainingPending', 'ArmyTrainBudget', 'ArmyTrainUnit', 'ArmyMakeUnit', 'ArmyBuildChargeSource', 'ArmyChargeSuppliers', 'ArmyValue',
  'ArmyGlossaryFit', 'ArmyIslandOrder', 'ArmyOtherProducer', 'ArmyDispatch', 'FoeResetContacts', 'FoeCompactMemory', 'FoeAdvanceMemory', 'FoeRemember', 'FoeRecordLoss', 'FoeNoteForm', 'FoeLearn'].map(name => {
  const body = army.match(new RegExp('^(?:bool|int|void) libCCAI_gf_' + name + '\\([^\\n]*\\) \\{[\\s\\S]+?^\\}', 'mu'))
  assert.ok(body, name)
  return body[0]
})
const opening = read(new URL('../tactics/Opening.galaxy', import.meta.url), 'utf8').replaceAll('\r\n', '\n')
const openingOrder = opening.match(/^bool libCCAI_bo_OrderArmyOption\([^\n]*\) \{[\s\S]+?^\}/mu)
assert.ok(openingOrder)
const standIns = `
const int libCCAI_ROLE_Extractor = 4;
const int libCCAI_ROLE_Worker = 1;
int[128] libCCAI_ModelType;
int[128] libCCAI_ModelSupply;
int[480] enemyFit;
int clock;
int units;
int[16] makerType;
int[16] exactMakerType;
int[16] libCCAI_port_UnitBorn;
int[16] unavailableEntry;
bool[16] makerReady;
bool[16] queueOpen;
bool[16] commandReady;
int starvationSignals;
int MaxI(int a, int b) { if (a > b) { return a; } return b; }
int MinI(int a, int b) { if (a < b) { return a; } return b; }
int libCCAI_port_Time() { return clock; }
int libCCAI_port_UnitAt(int p, int i) { return i; }
int libCCAI_port_UnitType(int uid) { return makerType[uid]; }
bool libCCAI_port_UnitReady(int uid) { return makerReady[uid]; }
bool libCCAI_port_TrainOpen(int uid) { return queueOpen[uid]; }
bool libCCAI_gf_TechCan(int p, int uid, int maker, int entry) {
    return (maker == makerType[uid] || maker == exactMakerType[uid]) && entry + 1 != unavailableEntry[uid];
}
bool libCCAI_port_TypeAttacks(int type) { return type > 0; }
bool libCCAI_gf_GasStarved(int p) { return false; }
int catalogGasIncome;
int libCCAI_port_Gathered(int p, int kind) { if (kind == 1) { return catalogGasIncome; } return 0; }
bool[16] libCCAI_FxSupport;
bool libCCAI_gf_ConfigIsSupport(int p, int type) { return type == 24; }
int libCCAI_gf_ArmyFitOpt(int p, int at) { return enemyFit[at]; }
int libCCAI_gf_ArmyEffAdj(int type) { return 0; }
`
const port = read(new URL('../EnginePortSC2.galaxy', import.meta.url), 'utf8').replaceAll('\r\n', '\n')
// Substitute numeric handles for the game's unit, ability and string values.
const actualPort = ['TypeMatchup', 'ReadTrainBatch', 'TrainBatch', 'TrainBatchCost', 'TrainBatchSupply', 'TrainBatchCount',
  'WarpCanCommand', 'AtProduceCap', 'TrainRecipeCheck'].map(name => {
  const body = port.match(new RegExp('^(?:bool|int|void) libCCAI_port_' + name + '\\([^\\n]*\\) \\{[\\s\\S]+?^\\}', 'mu'))
  assert.ok(body, name)
  return body[0]
}).join('\n').replace(/\b(?:unit|string|abilcmd)\b/gu, 'int').replace(/\bnull\b|""/gu, '0')
  .replace('libCCAI_port_TrainRecipeCheck(', 'NativeRecipeCheck(')
  .replace(/"Glossary(Strong|Weak)Array\[" \+ IntToString\(i\) \+ "\]"/gu, (_, key) => key === 'Strong' ? '30 + i' : '40 + i')
  .replace('"GlossaryStrongArray"', '30').replace('"GlossaryWeakArray"', '40')
  .replace('"TechAliasArray[" + IntToString(i) + "]"', '20 + i').replaceAll('"TechAliasArray"', '20')
  .replace('path + ".Unit[" + IntToString(i) + "]"', '10 + i')
  .replace('libCCAI_port_ProductionInfo(c_classIdCAbilTrain, libCCAI_port_MakeCommand[recipe]) + ".Unit["', '10')
  .replace('path + IntToString(i) + "]"', 'path + i')
  .replace(/path \+ "\.Resource\[(Minerals|Vespene)\]"/gu, (_, resource: string) => resource === 'Minerals' ? '1' : '2')
  .replace(/"CostResource\[(Minerals|Vespene)\]"/gu, (_, resource: string) => resource === 'Minerals' ? '1' : '2')
  .replace('"Flags[IgnoreUnitCost]"', '3').replace('"Food"', '4')
  .replace('StringToFixed(', 'TestFixed(').replace('CeilingI(food)', 'TestCeiling(food)').replace('MaxF(', 'TestMax(')
const portInputs = `
const int libCCAI_MAKE_Train = 1;
const int c_cmdStateHasCharges = 1;
const int c_cmdStateCooldown = 2;
const int c_unitAbilChargeCountLeft = 1;
const int c_unitAbilChargeCountUse = 2;
int[1024] libCCAI_port_MakeKindOf;
int[1024] libCCAI_port_MakeProductOf;
int[1024] libCCAI_port_MakeAbil;
int[1024] libCCAI_port_MakeCommand;
int[1024] libCCAI_port_MakeBatchSize;
int[1024] libCCAI_port_MakeBatchSupply;
int[1024] libCCAI_port_MakeCostAOf;
int[1024] libCCAI_port_MakeCostBOf;
const int c_gameCatalogAbil = 1;
const int c_gameCatalogUnit = 2;
const int c_playerAny = 0;
int[512] catalogProducts;
int[128] catalogFood;
int[128] catalogMinerals;
int[128] catalogGas;
bool[128] ignoreUnitCost;
int[128] orderMinerals;
int[128] orderGas;
int accepted;
int orderMaker;
int orderEntry;
int orderProduct;
bool debitCatalogOrder;
bool[16] refusedOrder;
const int c_techCatUnit = 1;
const int c_techCountQueuedOrBetter = 2;
int capUnit;
int capGroup;
int capUnitCount;
int capGroupCount;
void TestCaps(int individual, int group, int present, int total) {
    capUnit = individual;
    capGroup = group;
    capUnitCount = present;
    capGroupCount = total;
}
bool libCCAI_port_TypeKnown(int type) { return type > 0 && type < 128; }
int TechTreeGetProduceCap(int player, int id, int cat) {
    if (player != 1 || cat != c_techCatUnit) { return 0; }
    if (id == 21) { return capUnit; }
    if (id == 87) { return capGroup; }
    return 0;
}
int TechTreeUnitCount(int player, int id, int state) {
    if (player == 1 && id == 21 && state == c_techCountQueuedOrBetter) { return capUnitCount; }
    return 0;
}
int TechTreeUnitAliasCount(int player, int id, int state) {
    if (player == 1 && id == 87 && state == c_techCountQueuedOrBetter) { return capGroupCount; }
    return 0;
}
int CatalogEntryScope(int catalog, int id) { return id; }
bool CatalogFieldExists(int id, int field) { return id == 21 && field == 20; }
int[128] strongCount;
int[128] weakCount;
int CatalogFieldValueCount(int catalog, int id, int field, int player) {
    if (catalog == c_gameCatalogUnit && field == 30) { return strongCount[id]; }
    if (catalog == c_gameCatalogUnit && field == 40) { return weakCount[id]; }
    return 2;
}
bool libCCAI_port_Flag(int catalog, int ability, int field) { return ignoreUnitCost[ability]; }
bool CatalogEntryIsValid(int catalog, int product) { return product > 0; }
int[128] libCCAI_port_MatchFoe;
int[128] libCCAI_port_MatchScore;
int[1024] strongId;
int[1024] weakId;
int CatalogFieldValueGet(int catalog, int entry, int field, int player) {
    if (catalog == c_gameCatalogUnit && field >= 40) { return weakId[entry * 8 + field - 40]; }
    if (catalog == c_gameCatalogUnit && field >= 30) { return strongId[entry * 8 + field - 30]; }
    if (catalog == c_gameCatalogUnit && field == 20) { return 0; }
    if (catalog == c_gameCatalogUnit && field == 21) { return 87; }
    if (catalog == c_gameCatalogUnit) { return catalogFood[entry]; }
    return catalogProducts[entry * 4 + field - 10];
}
int CatalogFieldValueGetAsInt(int catalog, int entry, int field, int player) {
    if (catalog == c_gameCatalogUnit && field == 1) { return catalogMinerals[entry]; }
    if (catalog == c_gameCatalogUnit) { return catalogGas[entry]; }
    if (field == 1) { return orderMinerals[entry]; }
    return orderGas[entry];
}
native fixed IntToFixed(int n);
native int FloorI(fixed value);
fixed TestFixed(int cents) { return IntToFixed(cents) / 100.0; }
fixed TestMax(fixed a, fixed b) {
    if (a > b) { return a; }
    return b;
}
int TestCeiling(fixed value) {
    int n;
    for (n = 0; IntToFixed(n) < value; n += 1) {}
    return n;
}
int[256] libCCAI_port_TypeWarpAbil;
int[128] libCCAI_port_TypeName;
int warpCommand;
int chargedCommand;
bool cooldown;
int catalogWarpCount;
int[3] catalogWarpCommands;
int[3] catalogWarpPools;
int[3] catalogWarpUses;
int[3] catalogWarpBalances;
bool catalogWarpSite;
int catalogChargeSource;
int catalogChargePool;
int catalogChargeRequestedPool;
int catalogChargeCostA;
int catalogChargeCostB;
bool catalogChargeOrdered;
int catalogStarvedProduct;
int catalogStarvedPool;
int CatalogWarpIndex(int command) {
    int i;
    for (i = 0; i < catalogWarpCount; i += 1) {
        if (catalogWarpCommands[i] == command) { return i; }
    }
    return -1;
}
int libCCAI_port_UnitBy(int uid) {
    if (uid < 0 || uid >= units || !makerReady[uid]) { return 0; }
    return uid + 1;
}
int UnitGetType(int u) { return exactMakerType[u - 1]; }
int UnitGetOwner(int u) { return 1; }
int libCCAI_port_TypeOf(int type) { return type; }
void libCCAI_port_ReadMakes(int type) {}
int libCCAI_port_MakeAt(int maker, int entry) {
    int slot;
    if (entry < 0 || entry >= 4) { return -1; }
    slot = maker * 4 + entry;
    if (libCCAI_port_MakeKindOf[slot] == 0) { return -1; }
    return slot;
}
int libCCAI_port_MakeFind(int maker, int product, int kind) {
    int i;
    for (i = maker * 4; i < maker * 4 + 4; i += 1) {
        if (libCCAI_port_MakeKindOf[i] == kind && libCCAI_port_MakeProductOf[i] == product) { return i; }
    }
    return -1;
}
int libCCAI_port_TypeMakes(int maker) { return 4; }
int libCCAI_port_MakeKind(int maker, int entry) { return libCCAI_port_MakeKindOf[maker * 4 + entry]; }
int libCCAI_port_MakeProduct(int maker, int entry) { return libCCAI_port_MakeProductOf[maker * 4 + entry]; }
int libCCAI_port_FindWarpCommand(int ability, int name) { return warpCommand; }
int AbilityCommand(int ability, int command) { return ability * 32 + command; }
bool UnitCheckAbilCmdState(int u, int command, int state) {
    if (state == c_cmdStateHasCharges) { return true; }
    if (CatalogWarpIndex(command) >= 0) { return false; }
    return cooldown;
}
fixed UnitAbilityChargeInfo(int u, int command, int query) {
    int index;
    chargedCommand = command;
    index = CatalogWarpIndex(command);
    if (index >= 0) {
        if (query == c_unitAbilChargeCountUse) { return IntToFixed(catalogWarpUses[index]); }
        return IntToFixed(catalogWarpBalances[catalogWarpPools[index]]);
    }
    if (query == c_unitAbilChargeCountUse || commandReady[u - 1]) { return 1.0; }
    return 0.0;
}
int CatalogRecipeWarpIndex(int maker, int entry) {
    int recipe;
    if (catalogWarpCount == 0) { return -1; }
    recipe = libCCAI_port_MakeAt(maker, entry);
    if (recipe < 0) { return -1; }
    return CatalogWarpIndex(AbilityCommand(libCCAI_port_MakeAbil[recipe], libCCAI_port_MakeCommand[recipe]));
}
void libCCAI_port_RememberWarpStarvation(int p, int product, int ability, int command) {
    int warp;
    starvationSignals += 1;
    warp = CatalogWarpIndex(AbilityCommand(ability, command));
    if (warp >= 0) {
        catalogStarvedProduct = product;
        catalogStarvedPool = catalogWarpPools[warp];
    }
}
void NativeEntry(int maker, int entry, int kind, int product, int ability, int command) {
    int slot;
    slot = maker * 4 + entry;
    libCCAI_port_MakeKindOf[slot] = kind;
    libCCAI_port_MakeProductOf[slot] = product;
    libCCAI_port_MakeAbil[slot] = ability;
    libCCAI_port_MakeCommand[slot] = command;
}
void Warp(int maker, int ability, int command, bool cooling) {
    libCCAI_port_TypeWarpAbil[maker] = ability;
    warpCommand = command;
    cooldown = cooling;
}
int ChargedCommand() { return chargedCommand; }
const int libCCAI_ROLE_Tech = 7;
int[128] libCCAI_TechKnown;
int[16] libCCAI_TechKnownCount;
int[16] libCCAI_ArmyType;
int[16] libCCAI_ArmyMaker;
int[16] libCCAI_ArmyKeep;
int[16] libCCAI_EcoHalls;
int[128] chargeBuildingCount;
int chargeRejected;
int chargeAccepted;
bool chargeStarved;
int libCCAI_EcoReserve;
int minerals;
int vespene;
int buildGas;
int usedFood;
int limitFood;
int incomplete;
int requestedFood;
int[16] pendingInQueue;
int[16] queuedBatchSize;
int dispatchSupply;
bool[16] trainingStarted;
int[1024] recipeTime;
int[16] libCCAI_ArmyAirDefSite;
int[16] libCCAI_ArmyAirGuardSite;
int[16] libCCAI_ArmyAirMemorySite;
int[16] libCCAI_ArmyAirMemoryUntil;
int[16] libCCAI_ArmyAirMemoryLife;
int[16] libCCAI_ArmyAirMemoryRaiders;
int[16] libCCAI_ArmyAirPreparedUntil;
int libCCAI_SiteCount;
int[1] libCCAI_SiteOwner;
bool[1] libCCAI_SiteHallReady;
int[16] libCCAI_ArmyAirTargetLife;
int[16] libCCAI_ArmyAirSupplyHold;
int[16] libCCAI_ArmyAirBatchGas;
int[16] libCCAI_ArmyAirBatchFood;
int[16] libCCAI_ArmyGasRecentUntil;
int[128] airDamage;
int[128] airReach;
fixed[128] speed;
fixed[16] libCCAI_EcoAirContactX;
fixed[16] libCCAI_EcoAirContactY;
fixed[16] makerX;
fixed[1] libCCAI_SiteX;
fixed[1] libCCAI_SiteY;
const fixed libCCAI_ARMY_DangerRange = 20.0;
int[16] libCCAI_EcoArmyGasTarget;
int[16] libCCAI_EcoSupplyRate;
int[16] libCCAI_EcoSupplyWave;
int[16] libCCAI_EcoWorkers;
int[16] libCCAI_EcoIncome;
int[16] libCCAI_EcoMineralCapacity;
int[16] libCCAI_EcoQueued;
int[16] libCCAI_EcoArmyLane;
int[16] libCCAI_EcoArmyLaneUntil;
bool[16] libCCAI_EcoGasNeed;
bool[16] libCCAI_EcoYield;
bool[16] libCCAI_EcoAirContact;
int dispatchOrders;
int[16] dispatchProducer;
int dispatchOverBudget;
int libCCAI_port_MakeTime(int maker, int entry) { return recipeTime[maker * 4 + entry]; }
fixed libCCAI_port_UnitX(int uid) { return makerX[uid]; }
fixed libCCAI_port_UnitY(int uid) { return 0.0; }
fixed libCCAI_port_Distance(fixed x, fixed y, fixed sx, fixed sy) {
    if (x >= sx) { return x - sx; }
    return sx - x;
}
bool libCCAI_port_TrainStarted(int uid) { return trainingStarted[uid]; }
bool libCCAI_port_UnitIdle(int uid) { return pendingInQueue[uid] == 0; }
int libCCAI_port_TrainLanes(int uid) { return 1; }
int libCCAI_port_SupplyMax(int player) { return 200; }
int sharedMaker;
bool libCCAI_gf_ModelIsMaker(int player, int role, int type) { return sharedMaker > 0 && type == sharedMaker && role == libCCAI_ROLE_Worker; }
int contactType;
int contactHits;
int contactTagDelta;
bool contactFlies;
int libCCAI_port_SeenType(int i) { return contactType; }
int libCCAI_port_SeenTag(int i) { return 100 + contactTagDelta + i; }
bool libCCAI_port_SeenStructure(int i) { return false; }
bool libCCAI_port_SeenFlies(int i) { return contactFlies; }
bool libCCAI_port_TypeCombatThreat(int type) { return type == contactType && contactHits > 0; }
bool libCCAI_port_TypeGathers(int type) { return false; }
int libCCAI_port_TypeHits(int type) { if (type == contactType) { return contactHits; } return 0; }
int libCCAI_port_TypeFight(int type, int field) {
    if (field == 13 && type >= 0 && type < 128) { return airReach[type]; }
    if (field == 1 && type >= 0 && type < 128) { return airDamage[type]; }
    return 0;
}
fixed libCCAI_port_TypeSpeed(int type) { return speed[type]; }
void libCCAI_gf_PowerAdd(int p, int slot, int type, int count, bool flies) {}
void libCCAI_gf_FoeAddTraits(int p, int traits, int worth, bool flies) {}
void libCCAI_gf_FoeAddSplash(int p, int type, int worth, bool flies) {}
void libCCAI_gf_FoeForecast(int p) {}
void libCCAI_gf_FoeFortLearn(int p) {}
int libCCAI_port_IncompleteUnitCount(int p, int type) { return incomplete; }
bool libCCAI_port_TrainHas(int uid, int type) { return pendingInQueue[uid] == type; }
int libCCAI_gf_ArmyMoney(int p, int keep) { return minerals - keep; }
int libCCAI_gf_EcoSpendableGas(int p) { return MaxI(0, vespene - buildGas); }
int libCCAI_port_Stock(int p, int kind) {
    if (kind == 0) { return minerals; }
    return vespene;
}
int libCCAI_port_SupplyCap(int p) { return limitFood; }
int libCCAI_port_SupplyUsed(int p) { return usedFood; }
int libCCAI_port_TypeCost(int type, int kind) {
    if (kind == 0) { return catalogMinerals[type]; }
    return catalogGas[type];
}
int libCCAI_port_TypeFood(int type) { return 0 - TestCeiling(0.0 - TestFixed(catalogFood[type])); }
int libCCAI_gf_TechMakerOf(int p, int type, int kind) {
    if (libCCAI_port_MakeFind(libCCAI_TechKnown[p * 64], type, kind) >= 0) { return 0; }
    return -1;
}
int libCCAI_gf_TechUnitOf(int p, int type, bool bare, int count) {
    int i;
    for (i = 0; i < count; i += 1) {
        if (makerReady[i] && makerType[i] == type) { return i; }
    }
    return -1;
}
void libCCAI_gf_EcoSupplyFor(int p, int demand) { requestedFood = demand; }
int libCCAI_gf_ArmyOptionOf(int p, int type) {
    int i;
    for (i = 0; i < libCCAI_OptCount[p]; i += 1) {
        if (libCCAI_OptType[p * 30 + i] == type) { return i; }
    }
    return -1;
}
int libCCAI_port_UnitExactType(int uid) { return exactMakerType[uid]; }
bool libCCAI_port_WarpChargeRecipe(int p, int maker, int product, int entry) {
    int warp;
    if (product <= 0) { return false; }
    if (catalogChargeSource > 0) {
        if (maker == 0 && product == catalogStarvedProduct) {
            catalogChargeRequestedPool = catalogStarvedPool;
            return true;
        }
        warp = CatalogRecipeWarpIndex(maker, entry);
        if (warp < 0) { return false; }
        catalogChargeRequestedPool = catalogWarpPools[warp];
        return true;
    }
    return product == 72 && (maker == 90 || (maker == 0 && chargeStarved));
}
bool libCCAI_port_ChargeSupplier(int p, int building) {
    if (catalogChargeSource > 0) { return building == catalogChargeSource && catalogChargeRequestedPool == catalogChargePool; }
    return building == 110 || building == 111;
}
int libCCAI_gf_ArmyHas(int p, int type, int count) { return chargeBuildingCount[type]; }
bool libCCAI_gf_TechDo(int p, int maker, int entry, int uid, int role, int keep, int count, bool more) {
    if (catalogChargeSource > 0) {
        if (role != libCCAI_ROLE_Tech || !libCCAI_port_ChargeSupplier(p, maker) || catalogChargeOrdered ||
            minerals - keep < catalogChargeCostA || vespene < catalogChargeCostB) { return false; }
        minerals -= catalogChargeCostA;
        vespene -= catalogChargeCostB;
        catalogChargeOrdered = true;
        chargeAccepted = maker;
        return true;
    }
    if (maker == chargeRejected && chargeRejected > 0) { return false; }
    if (libCCAI_port_ChargeSupplier(p, maker)) { chargeAccepted = maker; }
    return true;
}
bool libCCAI_bo_SpawnMaker(int p, int maker, int n, int count) { return true; }
`
const calls = `
void Reset(int p) {
    int i;
    int slot;
    libCCAI_OptCount[p] = 9;
    libCCAI_ArmyOn[p] = 6;
    libCCAI_ModelType[p * 8 + libCCAI_ROLE_Extractor] = 1;
    libCCAI_FoeValue[p] = 100;
    libCCAI_ForeTotal[p] = 0;
    libCCAI_ArmyAirDefSite[p] = -1;
    libCCAI_ArmyAirGuardSite[p] = -1;
    libCCAI_ArmyAirMemorySite[p] = -1;
    libCCAI_ArmyAirMemoryUntil[p] = 0;
    libCCAI_ArmyAirMemoryRaiders[p] = 0;
    libCCAI_ArmyAirPreparedUntil[p] = 0;
    libCCAI_SiteCount = 1;
    libCCAI_SiteOwner[0] = p + 1;
    libCCAI_SiteHallReady[0] = true;
    libCCAI_ArmyAirTargetLife[p] = 0;
    libCCAI_ArmyAirSupplyHold[p] = 0;
    libCCAI_ArmyGasRecentUntil[p] = 0;
    catalogGasIncome = 0;
    libCCAI_EcoAirContact[p] = false;
    libCCAI_EcoIncome[p] = 0;
    libCCAI_EcoMineralCapacity[p] = 1;
    dispatchSupply = 0;
    libCCAI_TechMorphHoldUnit[p] = 0;
    libCCAI_ArmyHoldUnit[p] = 0;
    units = 0;
    buildGas = 0;
    starvationSignals = 0;
    catalogWarpCount = 0;
    libCCAI_OptBefore[p * 30] = 0;
    libCCAI_OptBefore[p * 30 + 1] = 0;
    libCCAI_RefillUntil[p] = -1;
    catalogWarpSite = true;
    catalogChargeSource = 0;
    catalogStarvedProduct = 0;
    for (i = 0; i < 9; i += 1) {
        slot = p * 30 + i;
        libCCAI_OptOn[slot] = i < 6;
        libCCAI_OptReady[slot] = i < 6;
        libCCAI_OptCanOrder[slot] = false;
        libCCAI_OptMaker[slot] = 100 + i;
        libCCAI_OptEntry[slot] = 0;
        libCCAI_OptAltCount[slot] = 0;
        libCCAI_OptReadyMaker[slot] = 0;
        libCCAI_OptReadyEntry[slot] = 0;
        libCCAI_OptRetired[slot] = false;
        libCCAI_OptRetiredUntil[slot] = 0;
        libCCAI_OptBlocked[slot] = 0;
        libCCAI_OptFailedMakerUid[slot] = 0;
        libCCAI_OptFailedMakerBorn[slot] = 0;
        libCCAI_OptFails[slot] = 0;
        libCCAI_OptType[slot] = i + 1;
        libCCAI_OptStruct[slot] = i + 1;
        libCCAI_OptScore[slot] = 800;
        libCCAI_OptCostA[slot] = 100;
        libCCAI_OptCostB[slot] = 0;
        enemyFit[slot] = 0;
        if (i > 0 && i < 6) { enemyFit[slot] = 45; }
    }
}
void Fit(int p, int i, int fit) { enemyFit[p * 30 + i] = fit; }
void Block(int i, int until) { libCCAI_OptBlocked[30 + i] = until; }
void FailedFrom(int i, int uid, int now) { libCCAI_gf_ArmyBlockProduction(1, 30 + i, uid, now); }
void RetryFrom(int i, int uid, int now) { libCCAI_gf_ArmyRetryProduction(1, 30 + i, uid, makerType[uid], now); }
int BlockedUntil(int i) { return libCCAI_OptBlocked[30 + i]; }
void NewBirth(int uid) { libCCAI_port_UnitBorn[uid] += 1; }
void Structure(int i, int maker) { libCCAI_OptStruct[30 + i] = maker; }
void Ready(int i, bool ready) { libCCAI_OptReady[30 + i] = ready; }
void Price(int i, int gas, int path) { libCCAI_OptCostB[30 + i] = gas; libCCAI_OptScore[30 + i] = path; }
void NoExtractor() { libCCAI_ModelType[8 + libCCAI_ROLE_Extractor] = 0; }
void Emergency(int i) { libCCAI_gf_ArmyUseOption(1, 30 + i); }
void Producer(int uid, int maker, bool ready, bool open, bool canTrain) {
    if (uid >= units) { units = uid + 1; }
    makerType[uid] = maker;
    makerX[uid] = 0.0;
    exactMakerType[uid] = maker;
    unavailableEntry[uid] = 0;
    makerReady[uid] = ready;
    queueOpen[uid] = open;
    commandReady[uid] = canTrain;
    refusedOrder[uid] = false;
    libCCAI_UnitAsked[uid] = 0;
    libCCAI_UnitRestUntil[uid] = 0;
}
void Alternative(int i, int maker, int command) {
    int slot;
    slot = (30 + i) * libCCAI_ARMY_AlternateRecipes;
    libCCAI_OptAltCount[30 + i] = 1;
    libCCAI_OptAltMaker[slot] = maker;
    libCCAI_OptAltEntry[slot] = command;
}
void Hold(int uid) { libCCAI_TechMorphHoldUnit[1] = uid + 1; }
void Enemy(int visible, int forecast) { libCCAI_FoeValue[1] = visible; libCCAI_ForeTotal[1] = forecast; }
int ObservedMaker(int i) { return libCCAI_OptReadyMaker[30 + i]; }
int ObservedEntry(int i) { return libCCAI_OptReadyEntry[30 + i]; }
// The production census normally records a ready producer for each option before dispatch.
void ReadyCensus(int i, int uid, int maker, int entry) {
    libCCAI_OptReadyUnit[i] = uid;
    libCCAI_OptReadyMaker[30 + i] = maker;
    libCCAI_OptReadyEntry[30 + i] = entry;
}
int Signals() { return starvationSignals; }
bool ReplaceAtSupply(int p, int now, int minerals, int gas, int room) {
    clock = now;
    return libCCAI_gf_ArmyReplaceMix(p, now, minerals, gas, 20, room, units, gas <= 100);
}
bool ReplaceWithBudget(int p, int now, int minerals, int gas) {
    return ReplaceAtSupply(p, now, minerals, gas, 30);
}
bool Replace(int p, int now, int gas) { return ReplaceWithBudget(p, now, 800, gas); }
bool Grow(int p, int now) { clock = now; return libCCAI_gf_ArmyTurnOn(p); }
bool On(int p, int i) { return libCCAI_OptOn[p * 30 + i]; }
int Until(int i) { return libCCAI_OptRetiredUntil[30 + i]; }
int Count(int p) { return libCCAI_ArmyOn[p]; }
void Product(int id, int minerals, int gas, int food) {
    catalogMinerals[id] = minerals;
    catalogGas[id] = gas;
    catalogFood[id] = food;
    libCCAI_port_TypeName[id] = id;
}
void Batch(int maker, int entry, int ability, int first, int second, int gas, bool ignoreCost) {
    int slot;
    NativeEntry(maker, entry, libCCAI_MAKE_Train, first, ability, entry);
    slot = libCCAI_port_MakeAt(maker, entry);
    catalogProducts[ability * 4] = first;
    catalogProducts[ability * 4 + 1] = second;
    orderGas[ability] = gas;
    ignoreUnitCost[ability] = ignoreCost;
    libCCAI_port_ReadTrainBatch(slot, ability, 0, 2);
}
void ProductOption(int at, int product, int minerals, int gas, int food, bool onPlan) {
    libCCAI_OptType[at] = product;
    libCCAI_OptCostA[at] = minerals;
    libCCAI_OptCostB[at] = gas;
    libCCAI_OptSupply[at] = food;
    libCCAI_OptHave[at] = 0;
    libCCAI_OptOn[at] = onPlan;
    libCCAI_OptReady[at] = true;
}
int Buy(int money, int gas, int supply) {
    return libCCAI_gf_ArmyIslandOrder(1, units, 30, money, gas, supply, 100);
}
int Commitments(int at) { return libCCAI_OptHave[at]; }
int Accepted() { return accepted; }
int OrderMaker() { return orderMaker; }
void RejectMaker(int uid) { refusedOrder[uid] = true; }
int OrderEntry() { return orderEntry; }
void ExactForm(int uid, int type) { exactMakerType[uid] = type; }
void BlockTrainingEntry(int uid, int entry) { unavailableEntry[uid] = entry + 1; }
int OffPlan() { return libCCAI_ArmyOrderOff[1]; }
int OrderedFood() { return libCCAI_port_TrainBatchSupply(libCCAI_ArmyOrderBatch[1], 1); }
int PlannedShare() { return libCCAI_ArmyOrderShare[1]; }
void OpeningBudget(int a, int b, int used, int limit) {
    minerals = a;
    vespene = b;
    usedFood = used;
    limitFood = limit;
    requestedFood = 0;
}
void ReserveGas(int gas) { buildGas = gas; }
void KnownMaker(int maker) { libCCAI_TechKnown[64] = maker; }
void Pending(int count, int product) {
    incomplete = count;
    pendingInQueue[0] = product;
}
int SupplyDemand() { return requestedFood; }
bool DirectOpening(int type) { return libCCAI_gf_ArmyTrainUnit(1, type, units, true); }
bool ModeledOpening(int type) { return libCCAI_bo_OrderArmyOption(1, type, units); }
bool RequestUnit(int type) { return libCCAI_gf_ArmyMakeUnit(1, type, units); }
void DedicatedSupport(bool enabled) { libCCAI_FxSupport[1] = enabled; }
void Air(int worth) {
    libCCAI_FoeAirWorth[1] = worth;
    libCCAI_FoeValue[1] = 100;
}
void AirRecipe(int i, int maker, int hits) {
    libCCAI_OptMaker[30 + i] = maker;
    libCCAI_OptHits[30 + i] = hits;
}
int AirOpportunity(int i, int money, int gas, int room) {
    int site;
    site = -1;
    if (libCCAI_EcoAirContact[1]) { site = libCCAI_ArmyAirDefSite[1]; }
    return libCCAI_gf_ArmyAirOpportunity(1, 30 + i, units, 100, money, gas, room, site, false);
}
int AirChoice(int money, int gas, int room) {
    return libCCAI_gf_ArmyAirOption(1, units, 100, money, gas, 20, room, -1);
}
int AirPrice() { return libCCAI_ArmyAirPrice[1]; }
int CachedAirOpportunity(int i) { return libCCAI_OptAirOpportunity[30 + i]; }
int AirCounter() { return libCCAI_ArmyAirCounter[1]; }
void UseAir(int at) { libCCAI_gf_ArmyUseAirOption(1, at); }
void ChargeSetup(int have, int rejected, bool starved) {
    libCCAI_ArmyType[1] = 72;
    libCCAI_ArmyMaker[1] = 90;
    libCCAI_OptCount[1] = 0;
    libCCAI_TechKnownCount[1] = 2;
    libCCAI_TechKnown[64] = 110;
    libCCAI_TechKnown[65] = 111;
    libCCAI_ArmyChargeAt[1] = 0;
    libCCAI_ArmyChargeAsked[1] = 0;
    chargeBuildingCount[110] = have;
    chargeBuildingCount[111] = 0;
    chargeRejected = rejected;
    chargeAccepted = 0;
    chargeStarved = starved;
}
void ChargeDemand(int stock, int gas, int have, bool ready) {
    minerals = stock;
    vespene = gas;
    buildGas = 0;
    libCCAI_ArmyKeep[1] = 100;
    libCCAI_EcoHalls[1] = 2;
    libCCAI_OptCount[1] = 1;
    libCCAI_OptOn[30] = true;
    libCCAI_OptType[30] = 72;
    libCCAI_OptMaker[30] = 90;
    libCCAI_OptHave[30] = have;
    libCCAI_OptCostB[30] = 25;
    libCCAI_OptReady[30] = ready;
}
int ChargeStep(int now, int openingType) {
    clock = now;
    chargeAccepted = 0;
    libCCAI_gf_ArmyChargeSuppliers(1, units, openingType);
    return chargeAccepted;
}
void CatalogChargeSetup(int type, int pool, int minerals, int gas, bool otherFirst) {
    catalogChargeSource = type;
    catalogChargePool = pool;
    catalogChargeRequestedPool = -1;
    catalogChargeCostA = minerals;
    catalogChargeCostB = gas;
    catalogChargeOrdered = false;
    libCCAI_ArmyType[1] = 0;
    libCCAI_ArmyMaker[1] = 0;
    libCCAI_ArmyKeep[1] = 0;
    libCCAI_TechKnownCount[1] = 1;
    libCCAI_TechKnown[64] = type;
    if (otherFirst) {
        libCCAI_TechKnownCount[1] = 2;
        libCCAI_TechKnown[64] = 111;
        libCCAI_TechKnown[65] = type;
    }
    libCCAI_ArmyChargeAt[1] = 0;
    chargeBuildingCount[type] = 0;
}
void CatalogChargeReady(int type) { chargeBuildingCount[type] = 1; }
void CatalogClock(int now) { clock = now; }
void ChargeStarvation(bool active) { chargeStarved = active; }
void OtherSuppliers(int count) { chargeBuildingCount[111] = count; }
int ChargeAttempts() { return libCCAI_ArmyChargeAsked[1]; }
int FirstAir(int money, int gas, int room, int supply, int counterSupply) {
    int at;
    at = libCCAI_gf_ArmyAirOption(1, units, 100, money, gas, supply, room, -1);
    return libCCAI_gf_ArmyPriorityAirMaker(1, at, supply, counterSupply);
}
int GroundBuy(int money, int room) {
    return libCCAI_gf_ArmyIslandOrder(1, units, 32, money, 0, room, 100);
}
void HintAt(int product, int index, int strong, int weak) {
    if (index == 0) { strongCount[product] = 0; weakCount[product] = 0; }
    if (strong > 0) { strongCount[product] = index + 1; }
    if (weak > 0) { weakCount[product] = index + 1; }
    strongId[product * 8 + index] = strong;
    weakId[product * 8 + index] = weak;
    libCCAI_port_MatchFoe[product] = 0;
}
void Hint(int product, int strong, int weak) { HintAt(product, 0, strong, weak); }
int HintScore(int product, int foe) {
    libCCAI_port_TypeName[foe] = foe;
    return libCCAI_port_TypeMatchup(product, foe);
}
void CatalogObserve(int now, int type, int hits, bool flies, int count) {
    contactType = type;
    contactHits = hits;
    contactFlies = flies;
    clock = now;
    libCCAI_gf_FoeLearn(1, count);
    libCCAI_ForeAir[1] = 0;
}
void CatalogContact(int type, int hits, bool flies, int count) {
    int i;
    libCCAI_OptCount[1] = 2;
    libCCAI_ArmyOn[1] = 2;
    libCCAI_FoeTypes[1] = 0;
    contactTagDelta = 0;
    libCCAI_gf_FoeResetContacts(1);
    CatalogObserve(100, type, hits, flies, count);
    libCCAI_EcoReserve = 0;
    libCCAI_FxSupport[1] = false;
    for (i = 0; i < 16; i += 1) {
        pendingInQueue[i] = 0;
        queuedBatchSize[i] = 0;
        trainingStarted[i] = false;
    }
    dispatchOrders = 0;
    incomplete = 0;
    debitCatalogOrder = true;
}
void CatalogNewContactTags() { contactTagDelta = 16; }
void CatalogOptionCount(int count) {
    libCCAI_OptCount[1] = count;
    libCCAI_ArmyOn[1] = count;
}
void CatalogBatch(int maker, int entry, int ability, int product, int count, int feeA, int feeB, bool payUnitCost) {
    int i;
    int recipe;
    for (i = 0; i < count; i += 1) { catalogProducts[ability * 4 + i] = product; }
    orderMinerals[ability] = feeA;
    orderGas[ability] = feeB;
    ignoreUnitCost[ability] = !payUnitCost;
    recipe = libCCAI_port_MakeAt(maker, entry);
    libCCAI_port_MakeBatchSize[recipe] = 0;
    libCCAI_port_ReadTrainBatch(recipe, ability, 0, count);
}
void CatalogRecipe(int option, int entry) { libCCAI_OptEntry[30 + option] = entry; }
void CatalogWarpRecipe(int maker, int ability, int command, int pool, int use) {
    libCCAI_port_TypeWarpAbil[maker] = ability;
    catalogWarpCommands[catalogWarpCount] = AbilityCommand(ability, command);
    catalogWarpPools[catalogWarpCount] = pool;
    catalogWarpUses[catalogWarpCount] = use;
    catalogWarpBalances[pool] = 0;
    catalogWarpCount += 1;
}
void CatalogWarpFund(int pool, int charges) { catalogWarpBalances[pool] += charges; }
int CatalogWarpStock(int pool) { return catalogWarpBalances[pool]; }
void CatalogWarpSite(bool ready) { catalogWarpSite = ready; }
void CatalogRecipeTime(int maker, int entry, int seconds) { recipeTime[maker * 4 + entry] = seconds; }
void CatalogLocalAirDeficit(bool active) { libCCAI_EcoAirContact[1] = active; }
void CatalogGuardSite() { libCCAI_ArmyAirGuardSite[1] = 0; }
void CatalogThreatenedSite() { libCCAI_ArmyAirDefSite[1] = 0; }
void CatalogRememberedSite(int until, int life, bool owned, bool ready, int raiders) {
    libCCAI_ArmyAirMemorySite[1] = 0;
    libCCAI_ArmyAirMemoryUntil[1] = until;
    libCCAI_ArmyAirMemoryLife[1] = life;
    libCCAI_ArmyAirMemoryRaiders[1] = raiders;
    libCCAI_SiteHallReady[0] = ready;
    libCCAI_SiteOwner[0] = 0;
    if (owned) { libCCAI_SiteOwner[0] = 2; }
    libCCAI_EcoAirContactX[1] = 12.0;
}
void CatalogNoCurrentIntelligence() {
    libCCAI_EcoAirContact[1] = false;
    libCCAI_FoeAirWorth[1] = 0;
    libCCAI_FoeValue[1] = 0;
}
int CatalogPreparedUntil() { return libCCAI_ArmyAirPreparedUntil[1]; }
void CatalogAirTargetLife(int life) { libCCAI_ArmyAirTargetLife[1] = life; }
void CatalogAirCombat(int product, int damage, int reach, int speed1024) {
    airDamage[product] = damage; airReach[product] = reach; speed[product] = IntToFixed(speed1024) / 1024.0;
}
void CatalogAirContactX(int x) { libCCAI_EcoAirContactX[1] = IntToFixed(x); }
void CatalogProducerX(int uid, int x) { makerX[uid] = IntToFixed(x); }
bool CatalogBuildBudget(int a, int b, int seconds) { return libCCAI_gf_ArmyAirBuildBudget(1, units, a, b, seconds); }
int CatalogPlannedAirOption() {
    return libCCAI_gf_ArmyAirOption(1, units, clock, minerals, vespene, 0, limitFood - usedFood, -1);
}
int CatalogDispatch(int now) {
    clock = now;
    dispatchOrders = 0;
    dispatchOverBudget = 0;
    libCCAI_gf_ArmyDispatch(1, units, libCCAI_OptCount[1], now,
        minerals, vespene, limitFood - usedFood, dispatchSupply, -1, 0);
    return dispatchOrders;
}
int CatalogOverBudget() { return dispatchOverBudget; }
int CatalogSharedTurn(int queued, int workerFood, int workers, int armyFood) {
    int priorSupply;
    priorSupply = dispatchSupply;
    dispatchSupply = armyFood;
    libCCAI_EcoWorkers[1] = workers;
    libCCAI_ModelSupply[9] = workerFood;
    libCCAI_EcoQueued[1] = queued;
    libCCAI_ModelType[9] = 83;
    sharedMaker = 100;
    pendingInQueue[0] = 83;
    CatalogDispatch(100);
    pendingInQueue[0] = 0;
    sharedMaker = 0;
    libCCAI_ModelType[9] = 0;
    libCCAI_EcoQueued[1] = 0;
    libCCAI_EcoWorkers[1] = 0;
    libCCAI_ModelSupply[9] = 0;
    dispatchSupply = priorSupply;
    return libCCAI_EcoArmyLane[1];
}
void ConfirmCatalogTraining(int uid) { trainingStarted[uid] = true; }
int CatalogPendingCount(int uid) { return queuedBatchSize[uid]; }
void CatalogComplete(int uid) {
    pendingInQueue[uid] = 0;
    queuedBatchSize[uid] = 0;
    trainingStarted[uid] = false;
    queueOpen[uid] = true;
}
void CatalogMining(int rate, int capacity) { libCCAI_EcoIncome[1] = rate; libCCAI_EcoMineralCapacity[1] = capacity; }
void CatalogIncome(int cash, int gas) { minerals += cash; vespene += gas; catalogGasIncome += gas; }
void CatalogRecentGas(int until) { libCCAI_ArmyGasRecentUntil[1] = until; }
void PriorCommitments(int first, int second) {
    libCCAI_OptBefore[30] = first;
    libCCAI_OptBefore[31] = second;
}
int RefillUntil() { return libCCAI_RefillUntil[1]; }
void CatalogFreezeFood() { limitFood = usedFood; }
void CatalogLoseFood(int food) { usedFood -= food; }
void CatalogCountArmy(int first, int second, int third) {
    int uid;
    int option;
    libCCAI_OptHave[30] = first;
    libCCAI_OptHave[31] = second;
    libCCAI_OptHave[32] = third;
    libCCAI_ArmyCount[1] = first + second + third;
    for (uid = 0; uid < units; uid += 1) {
        option = pendingInQueue[uid] - 80;
        if (option >= 0 && option < libCCAI_OptCount[1]) { libCCAI_OptHave[30 + option] += queuedBatchSize[uid]; }
    }
    dispatchSupply = libCCAI_OptHave[30] * libCCAI_OptSupply[30] + libCCAI_OptHave[31] * libCCAI_OptSupply[31];
    if (libCCAI_OptCount[1] > 2) { dispatchSupply += libCCAI_OptHave[32] * libCCAI_OptSupply[32]; }
}
int CatalogDispatchOrder(int i, int field) {
    int uid;
    uid = dispatchProducer[i];
    if (field == 0) { return uid; }
    if (field == 1) { return pendingInQueue[uid]; }
    if (field == 2) { return libCCAI_UnitAskedEntry[uid]; }
    return libCCAI_UnitAskedAt[uid];
}
void CatalogClearRecipes(int firstMaker) {
    int slot;
    for (slot = firstMaker; slot < firstMaker + 3; slot += 1) { libCCAI_port_TypeWarpAbil[slot] = 0; }
    for (slot = firstMaker * 4; slot < (firstMaker + 3) * 4; slot += 1) { libCCAI_port_MakeKindOf[slot] = 0; }
}
int CatalogCounter() {
    int option;
    option = libCCAI_gf_ArmyAirOption(1, units, 100, minerals, vespene, usedFood, limitFood - usedFood, -1);
    return libCCAI_gf_ArmyPriorityAirMaker(1, option, usedFood, 0);
}
int CatalogOrderFact(int field) {
    if (field == 0) { return minerals; }
    if (field == 1) { return vespene; }
    if (field == 2) { return usedFood; }
    if (field == 3) { return libCCAI_FoeAirWorth[1]; }
    if (field == 4) { return pendingInQueue[orderMaker]; }
    if (field == 6) { return libCCAI_ArmyWhy[11]; }
    if (field == 7) { return libCCAI_ArmyWhy[16]; }
    return orderProduct;
}
`
const recipeChecks = `
bool libCCAI_port_OrderTrainRecipe(int uid, int type, int maker, int entry) {
    int batch;
    int costA;
    int costB;
    int food;
    int warp;
    if (!queueOpen[uid] || refusedOrder[uid]) { return false; }
    if (debitCatalogOrder) {
        warp = CatalogRecipeWarpIndex(maker, entry);
        if (warp >= 0 && (!catalogWarpSite || !NativeRecipeCheck(uid, maker, entry, true))) { return false; }
        batch = libCCAI_port_TrainBatch(uid, type, maker, entry);
        costA = libCCAI_port_TrainBatchCost(batch, catalogMinerals[type], 0);
        costB = libCCAI_port_TrainBatchCost(batch, catalogGas[type], 1);
        food = libCCAI_port_TrainBatchSupply(batch, TestCeiling(0.0 - TestFixed(catalogFood[type])));
        if (costA > minerals || costB > vespene || food > limitFood - usedFood) {
            dispatchOverBudget += 1;
            return false;
        }
        minerals -= costA;
        vespene -= costB;
        usedFood += food;
        if (warp >= 0) { catalogWarpBalances[catalogWarpPools[warp]] -= catalogWarpUses[warp]; }
        queueOpen[uid] = false;
        pendingInQueue[uid] = type;
        queuedBatchSize[uid] = libCCAI_port_TrainBatchCount(batch, type);
        dispatchProducer[dispatchOrders] = uid;
        dispatchOrders += 1;
    }
    orderMaker = uid;
    orderEntry = entry;
    orderProduct = type;
    accepted += 1;
    return true;
}
bool libCCAI_port_OrderTrain(int uid, int type) { return libCCAI_port_OrderTrainRecipe(uid, type, 0, -1); }
bool libCCAI_port_TrainRecipeCheck(int uid, int maker, int entry, bool recordStarvation) {
    if (exactMakerType[uid] != makerType[uid] || CatalogRecipeWarpIndex(maker, entry) >= 0) {
        return NativeRecipeCheck(uid, maker, entry, recordStarvation);
    }
    if (!commandReady[uid] && recordStarvation) { starvationSignals += 1; }
    return commandReady[uid];
}
`
const fileName = 'army-mix.galaxy'
sightState.push(army.match(/^int\[16\] libCCAI_FoeMajoritySlot;.*$/mu)![0])
const source = [...state!, ...orderState!, ...dispatchState!, ...constants!, ...airState!, ...chargeState!, ...packState!, ...sightState, standIns, portInputs, actualPort, recipeChecks,
  ...parts, openingOrder[0], calls].join('\n')
const captured = captureGalaxyRuntimeSources([{ fileName, includeNames: ['army-mix'], text: source }], { root: fileName, prelude: [] })
if (captured.state !== 'admitted') throw new Error(JSON.stringify(captured))
const program = prepareAuthoredGalaxyProgram({ captured: captured.value, namespace: 'ai.army.mix',
  natives: { IntToFixed: { name: 'testIntToFixed', parameters: ['i64'], returns: 'fixed64' },
    FloorI: { name: 'testFloor', parameters: ['fixed64'], returns: 'i64' } },
  standIns: `
function testIntToFixed(n: i64): fixed64 return mv.math.i64ToFixed(n) end
function testFloor(value: fixed64): i64
    local whole: i64 = mv.math.fixedToI64(value)
    if mv.math.i64ToFixed(whole) > value then return whole - 1 end
    return whole
end`,
  integerLibrary: SIGNED32_ARITHMETIC_LUAU_SOURCE, typeOwner: { packageId: 'sample/world', path: 'pure.uvb' } })
if (program.state !== 'prepared') throw new Error(JSON.stringify(program.refusals))
const module = compileLuau(program.luau, { ...program.compile, file: 'army-mix.luau' })
const registry = JSON.parse(read(MODKIT_ROOT + '/multiverse/specs/runtime/intrinsics.v1.json', 'utf8'))
const authored = { bytes: encodeUvb(module), requires: module.requires.intrinsics, registry, granted: ['read', 'mutate', 'control'] }
const { receipt } = await verifiedScalarComposition(true, false, authored, true, program.scenario)
const binding = await compileVerifiedScalarBindings(receipt, { playerAddresses: ['sample/player/one'] })
const kernelBytes = read(runtimeArtifactPaths().wasm)
const kernel = await KernelBridge.instantiate(kernelBytes)
kernel.initialize(binding.bytes, 7n, { entities: 16, events: 64, streams: 10, snapshotBytes: 1 << 20, ticksPerCall: 1000n })
try {
  const call = (name: string, ...args: (number | boolean)[]) =>
    Number(kernel.execute(program.entrypoint(name), args.map(value => typeof value === 'boolean' ? value : BigInt(value)), 2_000_000))
  call('Reset', 1)
  call('Producer', 0, 100, true, true, true)
  for (const second of [200, 215, 230]) call('FailedFrom', 0, 0, second)
  assert.equal(call('BlockedUntil', 0), 410)
  assert.equal(call('On', 1, 0), 0)
  call('RetryFrom', 0, 0, 250)
  assert.equal(call('BlockedUntil', 0), 410, 'the original producer still observes its cooldown')
  call('Alternative', 0, 106, 1)
  call('Producer', 1, 106, true, false, true)
  call('RetryFrom', 0, 1, 251)
  assert.equal(call('BlockedUntil', 0), 410, 'a busy producer is not evidence of an available lane')
  call('Producer', 1, 106, true, true, false)
  call('RetryFrom', 0, 1, 252)
  assert.equal(call('BlockedUntil', 0), 410, 'a gated recipe is not evidence of recovery')
  call('Producer', 1, 106, true, true, true)
  call('Hold', 1)
  call('RetryFrom', 0, 1, 253)
  assert.equal(call('BlockedUntil', 0), 410, 'an existing technology reservation is respected')
  call('Hold', -1)
  call('RetryFrom', 0, 1, 254)
  assert.equal(call('BlockedUntil', 0), 0, 'an available alternate opens the option ahead of the cooldown')
  call('FailedFrom', 0, 1, 255)
  assert.equal(call('BlockedUntil', 0), 270, 'the replacement maker starts with a fresh failure count')
  call('NewBirth', 1)
  call('RetryFrom', 0, 1, 256)
  assert.equal(call('BlockedUntil', 0), 0, 'slot reuse does not inherit the lost producer’s cooldown')

  call('Reset', 1)
  call('Reset', 2)
  call('Producer', 0, 106, true, true, true)
  call('Producer', 1, 100, true, true, true)
  call('Fit', 1, 6, 60)
  assert.equal(call('Replace', 1, 900, 500), 1)
  assert.equal(call('On', 1, 0), 0)
  assert.equal(call('On', 1, 6), 1)
  assert.equal(call('Until', 0), 990)
  assert.equal(call('Count', 1), 6)
  call('Fit', 1, 0, 80)
  call('Fit', 1, 6, 0)
  assert.equal(call('Replace', 1, 989, 500), 0, 'a brief reversal does not rotate the mix again')
  assert.equal(call('Replace', 1, 990, 500), 1, 'a retired ground option can return when enemy composition reverses')
  assert.equal(call('On', 1, 0), 1)
  assert.equal(call('On', 1, 6), 0)
  assert.equal(call('Until', 0), 0)
  assert.equal(call('Count', 1), 6)
  assert.equal(call('On', 2, 0), 1, 'the opponent has an independent mix')
  assert.equal(call('On', 2, 6), 0)
  call('Emergency', 6)
  assert.equal(call('Until', 6), 0, 'emergency activation clears the cooldown')

  call('Reset', 1)
  call('Fit', 1, 6, 40)
  call('Fit', 1, 7, 13)
  call('Price', 7, 0, 820)
  call('Block', 6, 920)
  assert.equal(call('Replace', 1, 900, 500), 0, 'a blocked winner cannot justify a swap below or at the margin')
  call('Ready', 1, false)
  assert.equal(call('Replace', 1, 920, 500), 0, 'give an active technology a chance to finish')
  call('Ready', 1, true)
  assert.equal(call('Replace', 1, 920, 500), 1)
  assert.equal(call('On', 1, 6), 1)

  call('Reset', 1)
  call('Fit', 1, 6, 40)
  call('Fit', 1, 7, 20)
  call('Structure', 1, 1)
  call('Structure', 6, 1)
  assert.equal(call('Replace', 1, 900, 500), 1)
  assert.equal(call('On', 1, 6), 1, 'the outgoing option frees its producer-family slot')

  call('Reset', 1)
  call('Fit', 1, 6, 80)
  call('Fit', 1, 7, 40)
  call('Price', 6, 50, 800)
  assert.equal(call('Replace', 1, 900, 0), 0, 'the existing low-gas gate applies if gas can be extracted')
  call('NoExtractor')
  assert.equal(call('Replace', 1, 900, 0), 1)
  assert.equal(call('On', 1, 6), 0, 'no-gas mix skips the gas-priced option')
  assert.equal(call('On', 1, 7), 1)
  assert.equal(call('On', 1, 0), 0)
  call('Fit', 1, 6, -1)
  call('Fit', 1, 0, 85)
  assert.equal(call('Grow', 1, 1100), 1)
  assert.equal(call('On', 1, 0), 1, 'normal growth also uses eligible former options')
  call('Reset', 1)
  call('Ready', 0, false)
  call('Fit', 1, 6, 80)
  call('Fit', 1, 7, 70)
  call('Producer', 0, 106, true, true, false)
  call('Producer', 1, 207, true, false, true)
  call('Alternative', 7, 207, 3)
  assert.equal(call('Replace', 1, 900, 500), 0, 'a busy producer and a command without charges must wait')
  assert.equal(call('Signals'), 0, 'probing a replacement does not request charge support')
  call('Producer', 1, 207, true, true, true)
  call('Hold', 1)
  assert.equal(call('Replace', 1, 905, 500), 0, 'a morph reservation protects that producer')
  call('Hold', -1)
  call('Enemy', 0, 0)
  assert.equal(call('Replace', 1, 910, 500), 0, 'keep the plan while no enemy is known')
  call('Enemy', 0, 500)
  assert.equal(call('ReplaceWithBudget', 1, 915, 99, 500), 0, 'a ready replacement must fit the budget')
  assert.equal(call('Replace', 1, 920, 500), 1, 'switch a ready line while preserving the pending tech')
  assert.equal(call('On', 1, 0), 1, 'pending technology stays selected even if it has the lowest score')
  assert.equal(call('On', 1, 1), 0)
  assert.equal(call('On', 1, 6), 0, 'the higher-ranked command without charges remains inactive')
  assert.equal(call('On', 1, 7), 1)
  assert.equal(call('ObservedMaker', 7), 207)
  assert.equal(call('ObservedEntry', 7), 3)
  assert.equal(call('Count', 1), 6)
  call('Reset', 1)
  call('NativeEntry', 100, 0, 1, 21, 50, 0)
  call('NativeEntry', 100, 1, 2, 21, 50, 1)
  call('Producer', 0, 100, true, true, true)
  call('Product', 21, 25, 0, -50)
  for (const [one, group, expected] of [[0, 2, 1], [1, 2, 0], [0, 3, 0], [0, 1, 1]]) {
    call('TestCaps', 1, 3, one, group)
    assert.equal(call('NativeRecipeCheck', 0, 100, 0, false), expected, 'individual and shared production caps')
  }
  call('TestCaps', 0, 0, 0, 0)
  assert.equal(call('NativeRecipeCheck', 0, 100, 0, false), 1)
  assert.equal(call('NativeRecipeCheck', 0, 100, 1, false), 0, 'research entries are not unit production')
  assert.equal(call('NativeRecipeCheck', 0, 100, -1, false), 0)
  assert.equal(call('NativeRecipeCheck', 1, 100, 0, false), 0, 'no current unit')
  call('Producer', 0, 101, true, true, true)
  assert.equal(call('NativeRecipeCheck', 0, 100, 0, false), 0, 'a changed form lost the production command')
  call('NativeEntry', 101, 2, 1, 23, 51, 2)
  assert.equal(call('NativeRecipeCheck', 0, 100, 0, false), 0, 'a production command for another target is insufficient')
  call('NativeEntry', 101, 2, 1, 21, 51, 2)
  assert.equal(call('NativeRecipeCheck', 0, 100, 0, false), 1, 'use the current form’s alternate command')

  call('Producer', 0, 102, true, true, false)
  call('Warp', 102, 54, -1, false)
  assert.equal(call('NativeRecipeCheck', 0, 100, 0, false), 0, 'a warp ability without this product is unavailable')
  call('NativeEntry', 102, 2, 1, 21, 52, 2)
  assert.equal(call('NativeRecipeCheck', 0, 100, 0, false), 1, 'no matching warp command permits the ordinary fallback')
  call('Warp', 102, 54, 7, false)
  assert.equal(call('NativeRecipeCheck', 0, 100, 0, false), 0, 'a mapped warp command needs charges')
  assert.equal(call('Signals'), 0, 'the quiet native probe does not ask for charges')
  assert.equal(call('NativeRecipeCheck', 0, 100, 0, true), 0)
  assert.equal(call('Signals'), 1)
  call('Producer', 0, 102, true, true, true)
  call('Warp', 102, 54, 7, true)
  assert.equal(call('NativeRecipeCheck', 0, 100, 0, false), 0, 'a cooldown on the actual mapped command blocks the order')
  call('Warp', 102, 54, 7, false)
  assert.equal(call('NativeRecipeCheck', 0, 100, 0, false), 1)
  assert.equal(call('ChargedCommand'), 54 * 32 + 7)
  call('Reset', 1)
  call('Product', 21, 25, 0, -50)
  call('Product', 22, 75, 15, -150)
  call('Batch', 100, 0, 50, 21, 21, 0, false)
  call('Batch', 101, 0, 51, 21, 22, 5, false)
  call('Batch', 103, 0, 53, 21, 21, 5, true)
  call('Producer', 0, 100, true, true, true)
  call('Producer', 1, 100, true, true, true)
  call('ProductOption', 30, 21, 25, 0, 1, true)
  call('ProductOption', 31, 22, 75, 15, 2, false)
  const pair = call('libCCAI_port_TrainBatch', 0, 21, 100, 0)
  assert.ok(pair > 0)
  const price = call('libCCAI_port_TrainBatchCost', pair, 25, 0)
  const food = call('libCCAI_port_TrainBatchSupply', pair, 1)
  assert.equal(price, 50)
  assert.equal(food, 1, 'the two half-food outputs are rounded only once')
  assert.equal(call('Buy', 49, 0, 2), -1)
  assert.equal(call('Buy', 50, 0, 0), -1)
  assert.equal(call('Buy', 75, 0, 2), 0)
  assert.equal(call('Commitments', 30), 2)
  assert.equal(call('Buy', 75 - price, 0, 2 - food), -1, 'the remainder cannot fund a second pair')
  assert.equal(call('Accepted'), 1)
  call('Producer', 0, 101, true, true, true)
  call('Producer', 1, 100, true, false, true)
  call('Alternative', 0, 101, 0)
  const mixed = call('libCCAI_port_TrainBatch', 0, 21, 100, 0)
  assert.notEqual(mixed, pair, 'price the command on the producer’s current form')
  assert.equal(call('libCCAI_port_TrainBatchCost', mixed, 25, 0), 100)
  assert.equal(call('libCCAI_port_TrainBatchCost', mixed, 0, 1), 20, 'include the command fee')
  assert.equal(call('libCCAI_port_TrainBatchSupply', mixed, 1), 2)
  call('PriorCommitments', 3, 0)
  assert.equal(call('libCCAI_gf_ArmyRestoresBatch', 1, 30, mixed), 0, 'secondary product exceeds its prior commitment')
  assert.equal(call('libCCAI_gf_ArmyRestoresBatch', 1, 30, pair), 0, 'one loss cannot exempt a pair')
  call('PriorCommitments', 3, 1)
  assert.equal(call('libCCAI_gf_ArmyRestoresBatch', 1, 30, mixed), 1)
  call('PriorCommitments', 4, 0)
  assert.equal(call('libCCAI_gf_ArmyRestoresBatch', 1, 30, pair), 1)
  call('PriorCommitments', 0, 0)
  assert.equal(call('Buy', 100, 19, 2), -1)
  assert.equal(call('Buy', 100, 20, 2), 0)
  assert.equal(call('Commitments', 30), 3)
  assert.equal(call('Commitments', 31), 1, 'commit the tracked secondary output as well')
  assert.equal(call('PlannedShare'), 3)
  assert.equal(call('OffPlan'), 2)
  call('Producer', 0, 103, true, true, true)
  const noUnitCost = call('libCCAI_port_TrainBatch', 0, 21, 103, 0)
  assert.equal(call('libCCAI_port_TrainBatchCost', noUnitCost, 25, 0), 0)
  assert.equal(call('libCCAI_port_TrainBatchCost', noUnitCost, 0, 1), 5)
  call('Producer', 0, 102, true, true, true)
  assert.equal(call('libCCAI_port_TrainBatch', 0, 21, 100, 0), 0, 'an actual warp command uses single-unit pricing')
  call('Reset', 1)
  call('ProductOption', 30, 21, 25, 0, 1, true)
  call('Producer', 0, 100, true, true, true)
  call('KnownMaker', 100)
  const beforeOpening = call('Accepted')
  assert.equal(call('libCCAI_port_TrainBatch', 0, 21, 0, -1), pair, 'automatic orders must quote the same batch')
  call('OpeningBudget', 49, 0, 14, 15)
  assert.equal(call('DirectOpening', 21), 0)
  assert.equal(call('Accepted'), beforeOpening)
  call('OpeningBudget', 50, 0, 14, 15)
  assert.equal(call('DirectOpening', 21), 1)
  assert.equal(call('Accepted'), beforeOpening + 1)
  call('Pending', 0, 21)
  assert.equal(call('RequestUnit', 21), 0, 'an order outside the front queue still counts as outstanding')
  call('Pending', 1, 0)
  assert.equal(call('RequestUnit', 21), 0, 'a staged product should finish before another order')
  call('Pending', 0, 0)
  call('Producer', 0, 101, true, true, true)
  call('Alternative', 0, 101, 0)
  call('KnownMaker', 101)
  call('NativeEntry', 101, 2, 0, 0, 0, 0)
  call('OpeningBudget', 100, 19, 14, 15)
  assert.equal(call('DirectOpening', 21), 0, 'the command gas fee is included')
  assert.equal(call('SupplyDemand'), 0)
  call('OpeningBudget', 100, 20, 14, 15)
  assert.equal(call('DirectOpening', 21), 1)
  assert.equal(call('SupplyDemand'), 2, 'the ready batch asks for its full supply')
  assert.equal(call('Accepted'), beforeOpening + 1)
  call('KnownMaker', 0)
  assert.equal(call('ModeledOpening', 21), 1)
  assert.equal(call('SupplyDemand'), 2, 'a temporary producer uses the same supply threshold')
  call('OpeningBudget', 100, 20, 13, 15)
  assert.equal(call('ModeledOpening', 21), 1)
  assert.equal(call('Accepted'), beforeOpening + 2)
  call('Product', 24, 50, 50, -100)
  call('NativeEntry', 104, 0, 1, 24, 55, 0)
  call('Producer', 0, 104, true, true, true)
  call('KnownMaker', 104)
  call('OpeningBudget', 50, 49, 14, 15)
  assert.equal(call('DirectOpening', 24), 0, 'a single-unit gas price is still enforced')
  call('ReserveGas', 100)
  call('OpeningBudget', 50, 149, 14, 15)
  assert.equal(call('DirectOpening', 24), 0, 'the actual bank cannot fund a unit with gas spoken for by a build')
  call('OpeningBudget', 50, 150, 14, 15)
  assert.equal(call('DirectOpening', 24), 1)
  assert.equal(call('Accepted'), beforeOpening + 3)
  call('Reset', 1)
  call('NativeEntry', 104, 0, 1, 24, 55, 0)
  call('KnownMaker', 104)
  call('Producer', 0, 104, true, true, true)
  call('Producer', 1, 104, true, true, true)
  call('RejectMaker', 0)
  call('OpeningBudget', 50, 50, 14, 15)
  assert.equal(call('RequestUnit', 24), 1, 'a refusal must leave the second maker available for the same request')
  assert.equal(call('OrderMaker'), 1)
  call('Producer', 0, 104, true, false, true)
  call('NativeEntry', 106, 0, 1, 24, 56, 0)
  call('Producer', 1, 106, true, true, true)
  assert.equal(call('RequestUnit', 24), 1, 'a second live producer type can fulfill the specialty request')
  assert.equal(call('OrderMaker'), 1)
  call('Producer', 0, 104, true, true, true)
  call('ExactForm', 0, 109)
  call('Hold', 1)
  assert.equal(call('RequestUnit', 24), 0, 'a changed form without the command and a reserved maker cannot serve the request')
  call('Warp', 109, 33, 2, false)
  assert.equal(call('RequestUnit', 24), 1, 'a warp form can still use its base producer recipe')
  assert.equal(call('OrderMaker'), 0)
  call('Hold', -1)
  call('Reset', 1)
  call('Producer', 0, 101, true, true, true)
  call('NativeEntry', 101, 1, 1, 21, 56, 1)
  call('OpeningBudget', 100, 50, 14, 15)
  assert.equal(call('DirectOpening', 21), 1, 'use the one-unit command when a paired command cannot fit')
  assert.equal(call('OrderEntry'), 1)
  assert.equal(call('SupplyDemand'), 0, 'an eligible alternative prevents a supply request')
  call('OpeningBudget', 100, 50, 14, 15)
  call('BlockTrainingEntry', 0, 1)
  const beforeSupply = call('Accepted')
  assert.equal(call('DirectOpening', 21), 1, 'preserve the full batch supply request when no order fits')
  assert.equal(call('SupplyDemand'), 2)
  assert.equal(call('Accepted'), beforeSupply)
  call('NativeEntry', 101, 1, 0, 0, 0, 0)
  assert.equal(call('libCCAI_gf_ArmyBudgetBlock', 50, 0, -5, 50, 0, 0), 0, 'no food is required for a zero-food request')
  for (const [remaining, food, available, expected] of [
    [0, 1, false, 0], [-1, 0, true, 1], [1, 1, true, 0], [1, 1, false, 1],
    [1, 2, false, 0], [2, 2, false, 1], [3, 2, true, 0], [4, 2, true, 1],
    [50, 2, true, 1]
  ] as const) {
    assert.equal(call('libCCAI_gf_ArmyDuplicateFits', remaining, food, available), expected,
      'concurrent batch demand vs permanent room ' + [remaining, food, available])
  }
  call('Reset', 1)
  call('ProductOption', 30, 21, 25, 0, 1, true)
  call('ProductOption', 31, 24, 50, 50, 1, false)
  call('AirRecipe', 0, 101, 3)
  call('AirRecipe', 1, 104, 3)
  call('Producer', 0, 101, true, true, true)
  call('Producer', 1, 104, true, true, true)
  call('Air', 0)
  assert.equal(call('AirChoice', 75, 50, 2), -1, 'no confirmed air threat')
  call('Air', 80)
  call('Ready', 0, false)
  call('Ready', 1, false)
  call('Price', 0, 0, 100)
  call('Price', 1, 50, 800)
  assert.equal(call('AirChoice', 100, 50, 2), 30, 'start with the cheaper path if neither counter is owned')
  call('CatalogCountArmy', 1, 0, 0)
  assert.equal(call('AirChoice', 100, 50, 2), 31, 'seek another path when the fielded counter has no repeat command')
  call('Ready', 0, true)
  assert.equal(call('AirChoice', 100, 50, 2), 30, 'a repeatable order retains priority over a new path')
  call('CatalogCountArmy', 0, 0, 0)
  call('Price', 0, 0, 800)
  call('Ready', 1, true)
  assert.equal(call('AirOpportunity', 0, 75, 50, 2), 1)
  assert.equal(call('AirChoice', 75, 50, 2), 31, 'choose the affordable anti-air order instead of an expensive batch')
  assert.equal(call('AirPrice'), 50)
  call('DedicatedSupport', true)
  assert.equal(call('AirChoice', 75, 50, 2), 30, 'skip a support type reserved for its own trainer')
  call('DedicatedSupport', false)
  assert.equal(call('AirOpportunity', 0, 100, 19, 2), 0, 'include the gas fee and secondary product')
  assert.equal(call('AirPrice'), -1)
  assert.equal(call('AirChoice', 100, 50, 1), 31, 'one free food cannot fit a two-food batch')
  assert.equal(call('AirPrice'), 50)
  const beforeTech = call('AirChoice', 100, 50, 2)
  assert.equal(call('AirPrice'), 100, 'the first choice keeps its price after the second is scanned')
  assert.equal(beforeTech, 30, 'prefer the planned option when both commands can issue')
  call('UseAir', beforeTech)
  assert.equal(call('AirCounter'), 211)
  const afterTech = call('AirChoice', 75, 50, 2)
  assert.equal(afterTech, 31, 're-evaluating after spending can identify a different open option')
  assert.equal(call('CachedAirOpportunity', 0), 1)
  assert.equal(call('CachedAirOpportunity', 1), 3)
  call('UseAir', afterTech)
  assert.equal(call('AirCounter'), 241)
  assert.equal(call('On', 1, 1), 1)
  call('ProductOption', 31, 24, 50, 50, 1, false)
  call('Hold', 0)
  assert.equal(call('AirOpportunity', 0, 100, 50, 2), 2, 'a producer reserved for morph has no open lane')
  assert.equal(call('AirPrice'), -1)
  assert.equal(call('AirChoice', 100, 50, 2), 31)
  call('Hold', -1)
  call('Producer', 0, 101, true, false, true)
  assert.equal(call('AirChoice', 100, 50, 2), 31, 'an affordable order on a busy producer still waits')
  assert.equal(call('AirPrice'), 50)
  assert.equal(call('AirOpportunity', 0, 100, 50, 2), 2)
  assert.equal(call('AirPrice'), 100, 'a busy producer keeps its batch price')
  call('NativeEntry', 106, 0, 1, 21, 56, 0)
  call('Producer', 2, 106, true, true, true)
  call('Alternative', 0, 106, 0)
  assert.equal(call('AirOpportunity', 0, 75, 19, 1), 3, 'try another command for the same product')
  assert.equal(call('AirPrice'), 25)
  assert.equal(call('ObservedMaker', 0), 106)
  call('Producer', 2, 106, true, true, false)
  assert.equal(call('AirOpportunity', 0, 75, 19, 1), 0)
  assert.equal(call('Signals'), 0, 'checking anti-air options must not request charges')
  const contendedBudget = () => {
    call('Reset', 1)
    call('Air', 100)
    call('ProductOption', 30, 21, 25, 0, 1, true)
    call('ProductOption', 32, 24, 90, 0, 1, true)
    call('AirRecipe', 0, 101, 3)
    call('AirRecipe', 1, 104, 1)
    call('AirRecipe', 2, 104, 1)
    call('NativeEntry', 104, 0, 1, 24, 55, 0)
    call('Producer', 0, 104, true, true, true)
    call('Producer', 1, 101, true, true, true)
  }
  contendedBudget()
  // The first producer can consume the budget on ground units if it gets the normal turn first.
  assert.equal(call('GroundBuy', 100, 2), 0)
  contendedBudget()
  const startAirOrders = call('Accepted')
  assert.equal(call('FirstAir', 90, 50, 2, 20, 0), -1, 'the full air batch needs 100 minerals')
  assert.equal(call('FirstAir', 100, 50, 1, 20, 0), -1, 'both units of the air batch need room')
  assert.equal(call('FirstAir', 100, 19, 2, 20, 0), -1, 'the mixed air batch needs its gas')
  assert.equal(call('FirstAir', 100, 50, 2, 20, 0), 1, 'the viable counter producer moves ahead of the first ground producer')
  assert.equal(call('Buy', 100, 50, 2), 1)
  assert.equal(call('Accepted'), startAirOrders + 1)
  assert.equal(call('Commitments', 30), 1)
  assert.equal(call('PlannedShare'), 1, 'the secondary product is outside the composition model')
  assert.equal(call('OrderedFood'), 2, 'the secondary product still consumes supply')
  assert.equal(call('GroundBuy', 0, 0), -1)

  contendedBudget()
  assert.equal(call('FirstAir', 100, 50, 2, 20, 16), -1, 'sufficient committed counters leave the budget to the normal mix')
  assert.equal(call('GroundBuy', 100, 2), 0)
  contendedBudget()
  call('Air', 0)
  assert.equal(call('FirstAir', 100, 50, 2, 20, 0), -1, 'ground contact leaves the normal order of producers')
  contendedBudget()
  call('Producer', 1, 101, true, false, true)
  assert.equal(call('FirstAir', 100, 50, 2, 20, 0), -1, 'a busy maker cannot be moved to the front of the queue')

  const pendingMix = () => {
    call('Reset', 1)
    call('Ready', 0, false)
    call('Fit', 1, 6, 80)
    call('Fit', 1, 7, 70)
    call('ProductOption', 36, 21, 25, 0, 1, false)
    call('ProductOption', 37, 24, 50, 50, 1, false)
    call('Ready', 6, false)
    call('Ready', 7, false)
    call('Alternative', 6, 101, 0)
    call('Alternative', 7, 104, 0)
    call('Producer', 0, 101, true, true, true)
    call('Producer', 1, 104, true, false, true)
  }
  pendingMix()
  assert.equal(call('ReplaceAtSupply', 1, 900, 75, 120, 2), 0, 'a batch cannot evict an active unit while it exceeds the budget')
  assert.equal(call('On', 1, 1), 1)
  assert.equal(call('ReplaceAtSupply', 1, 900, 100, 120, 1), 0, 'the whole batch must fit the remaining supply')
  call('Producer', 1, 104, true, true, true)
  assert.equal(call('ReplaceAtSupply', 1, 900, 75, 120, 2), 1, 'rotate to the affordable lower-scoring option')
  assert.equal(call('On', 1, 7), 1)
  assert.equal(call('On', 1, 6), 0)
  assert.equal(call('On', 1, 0), 1, 'keep the unfinished technology')
  assert.equal(call('ObservedMaker', 7), 104)
  assert.equal(call('Count', 1), 6)
  pendingMix()
  call('NoExtractor')
  assert.equal(call('ReplaceAtSupply', 1, 900, 100, 80, 2), 0, 'a batch with a gas surcharge is not a mineral-only option')
  assert.equal(call('ReplaceAtSupply', 1, 900, 100, 120, 2), 1)
  assert.equal(call('On', 1, 6), 1)
  assert.equal(call('ObservedMaker', 6), 101)
  call('ChargeSetup', 4, 0, true)
  assert.equal(call('ChargeStep', 100, 0), 111, 'a capped supplier must not block another eligible charge source')
  assert.equal(call('ChargeAttempts'), 1)
  assert.equal(call('ChargeStep', 114, 0), 0, 'do not repeat a supplier request inside the order interval')
  call('OtherSuppliers', 4)
  assert.equal(call('ChargeStep', 115, 0), 0)
  assert.equal(call('ChargeAttempts'), 1, 'neither capped supplier receives a request')
  for (const [stock, gas, have, ready, starved, built, expected] of [
    [701, 25, 1, false, true, 4, 110], [701, 25, 1, false, true, 5, 110],
    [701, 25, 1, false, true, 6, 0], [700, 25, 1, false, true, 4, 0],
    [701, 24, 1, false, true, 4, 0], [701, 25, 0, false, true, 4, 0],
    [701, 25, 1, true, true, 4, 0], [701, 25, 1, false, false, 4, 0],
    [1299, 25, 1, false, true, 6, 0], [1300, 25, 1, false, true, 6, 110],
    [1899, 25, 1, false, true, 7, 0], [1900, 25, 1, false, true, 7, 110],
    // Two mining bases allow four surplus sources beyond the first six.
    [2499, 25, 1, false, true, 8, 0], [2500, 25, 1, false, true, 8, 110],
    [3099, 25, 1, false, true, 9, 0], [3100, 25, 1, false, true, 9, 110],
    [4000, 25, 1, false, true, 8, 110], [4000, 25, 1, false, true, 10, 0],
    [4000, 24, 1, false, true, 6, 0],
    [4000, 25, 1, true, true, 6, 0], [4000, 25, 1, false, false, 6, 0],
  ] as const) {
    call('ChargeSetup', built, 0, starved)
    call('OtherSuppliers', 10)
    call('ChargeDemand', stock, gas, have, ready)
    assert.equal(call('ChargeStep', 100, 0), expected, 'surplus capacity needs affordable unmet demand and room ' +
      JSON.stringify({ stock, gas, have, ready, starved, built }))
  }

  call('ChargeSetup', 0, 110, false)
  assert.equal(call('ChargeStep', 100, 0), 111, 'a refused supplier leaves another ready path available')
  assert.equal(call('ChargeAttempts'), 2)
  call('ChargeSetup', 0, 0, false)
  assert.equal(call('ChargeStep', 100, 72), 0, 'an opening does not spend on speculative charges')
  call('ChargeStarvation', true)
  assert.equal(call('ChargeStep', 100, 73), 0, 'do not divert another opening goal')
  assert.equal(call('ChargeStep', 100, 72), 110, 'a real shortage can build a supplier during the opening')
  assert.equal(call('ChargeStep', 101, 72), 0)
  assert.equal(call('ChargeAttempts'), 1)
  call('ChargeStarvation', false)
  assert.equal(call('ChargeStep', 115, 72), 0, 'stop diverting the opening when the shortage clears')
  assert.equal(call('ChargeAttempts'), 1)

  call('Reset', 1)
  call('CatalogClearRecipes', 100)
  for (const [i, cost, time] of [[0, 100, 40], [1, 50, 18]]) {
    const [maker, product, ability] = [100 + i!, 84 + i!, 60 + i!]
    call('Product', product, cost!, 0, -100)
    call('NativeEntry', maker, 0, 1, product, ability, 0)
    call('CatalogBatch', maker, 0, ability, product, 1, 0, 0, true)
    call('ProductOption', 30 + i!, product, cost!, 0, 1, true)
    call('AirRecipe', i!, maker, 3)
    call('CatalogRecipeTime', maker, 0, time!)
    call('Producer', i!, maker, true, true, true)
  }
  call('Product', 86, 150, 100, 0)
  call('CatalogContact', 86, 1, true, 3)
  call('CatalogOptionCount', 1)
  call('Ready', 0, true)
  call('Producer', 0, 100, true, false, true)
  for (const [queued, money, cap, expected] of [[2, 800, 22, 1], [1, 800, 22, 0], [2, 800, 20, 0], [2, 100, 22, 0]] as const) {
    call('OpeningBudget', money, 0, 20, cap)
    assert.equal(call('CatalogSharedTurn', queued, 1, 12, 4), expected, 'ordinary shared queue needs spare funds, food and overlapping workers')
    assert.equal(call('CatalogOrderFact', 0), money)
  }
  for (const [queued, workers, army, money, cap, expected] of [
    [1, 10, 12, 100, 21, 1], [1, 10, 20, 100, 21, 0], [1, 10, 12, 99, 21, 0],
    [1, 10, 12, 100, 20, 0], [0, 10, 12, 100, 21, 0], [1, 0, 0, 100, 21, 0],
  ] as const) {
    call('OpeningBudget', money, 0, 20, cap)
    assert.equal(call('CatalogSharedTurn', queued, 2, workers, army), expected, 'shared queue respects worker supply, available food and budget')
    assert.equal(call('CatalogOrderFact', 0), money)
  }
  call('Producer', 0, 100, true, true, true)
  call('CatalogContact', 86, 1, true, 3)
  call('CatalogLocalAirDeficit', true)
  call('CatalogThreatenedSite')
  call('OpeningBudget', 100, 0, 20, 22)
  call('Ready', 1, false)
  assert.equal(call('CatalogPlannedAirOption'), 31, 'a faster legal counter does not need a cached ready flag')
  call('CatalogProducerX', 1, 31)
  assert.equal(call('CatalogPlannedAirOption'), 30, 'a distant producer does not outrank a local contender')
  call('CatalogProducerX', 1, 0)
  assert.equal(call('CatalogBuildBudget', 100, 0, 45), 0, 'slow construction would consume the only money for a quicker counter')
  assert.equal(call('CatalogBuildBudget', 100, 0, 21), 1, 'the small time difference does not defer construction')
  assert.equal(call('CatalogBuildBudget', 50, 0, 45), 1, 'the same bank can pay the building and the counter')
  call('OpeningBudget', 100, 0, 20, 20)
  assert.equal(call('CatalogBuildBudget', 100, 0, 45), 1, 'with no supply left, the bank remains available for construction')
  call('OpeningBudget', 100, 0, 20, 22)
  call('Ready', 1, true)
  assert.equal(call('CatalogDispatch', 100), 1)
  assert.equal(call('CatalogDispatchOrder', 0, 1), 85, 'ordinary dispatch trains the counter protected by the shared budget')
  assert.equal(call('CatalogOrderFact', 0), 50)
  call('CatalogContact', 86, 1, true, 3)
  call('Reset', 1)
  call('CatalogClearRecipes', 100)
  // Same cost, one queue and one free supply. Only exact, observed counters break the tie.
  for (const [strong, weak, expected, firstWeak = 0] of [
    [0, 0, 84], [86, 0, 85], [86, 86, 84], [87, 0, 84], [0, 86, 84], [0, 0, 85, 86],
  ] as const) {
    call('Reset', 1)
    call('Product', 86, 50, 0, -100)
    for (const i of [0, 1]) {
      call('Product', 84 + i, 75, 0, -100)
      call('NativeEntry', 100, i, 1, 84 + i, 60 + i, i)
      call('CatalogBatch', 100, i, 60 + i, 84 + i, 1, 0, 0, true)
      call('ProductOption', 30 + i, 84 + i, 75, 0, 1, true)
      call('AirRecipe', i, 100, 1)
      call('CatalogRecipe', i, i)
      call('Fit', 1, i, 0)
    }
    call('Hint', 84, 0, firstWeak)
    call('Hint', 85, strong, weak)
    call('Producer', 0, 100, true, true, true)
    call('CatalogContact', 86, 1, false, 3)
    call('OpeningBudget', 75, 0, 20, 21)
    assert.equal(call('libCCAI_gf_ArmyGlossaryFit', 1, 31), 4 * (Number(strong === 86) - Number(weak === 86)))
    assert.equal(call('CatalogDispatch', 100), 1)
    assert.equal(call('CatalogDispatchOrder', 0, 1), expected)
    call('CatalogObserve', 101, 86, 1, false, 0)
    assert.equal(call('libCCAI_gf_ArmyGlossaryFit', 1, 31), 0)
    call('CatalogContact', 86, 1, true, 3)
    assert.equal(call('libCCAI_gf_ArmyGlossaryFit', 1, 31), 0)
  }
  call('Hint', 84, 0, 0)
  call('Hint', 85, 0, 0)
  console.log('Glossary dispatch passed (neutral, strong, conflict, other ID, weak second, weak first, hidden, wrong plane)')
  call('Reset', 1)
  call('CatalogClearRecipes', 100)
  for (const [i, time, damage] of [[0, 15, 20], [1, 19, 400]]) {
    const product = 84 + i!, ability = 60 + i!
    call('Product', product, 75, 0, -100)
    call('NativeEntry', 100, i!, 1, product, ability, i!)
    call('CatalogBatch', 100, i!, ability, product, 1, 0, 0, true)
    call('ProductOption', 30 + i!, product, 75, 0, 1, true)
    call('AirRecipe', i!, 100, 3)
    call('CatalogRecipe', i!, i!)
    call('CatalogRecipeTime', 100, i!, time!)
    call('CatalogAirCombat', product, damage!, 60, 3072)
  }
  call('Producer', 0, 100, true, true, true)
  call('Fit', 1, 0, 100)
  call('Fit', 1, 1, 0)
  call('CatalogContact', 86, 1, true, 3)
  call('CatalogLocalAirDeficit', true)
  call('CatalogThreatenedSite')
  call('CatalogAirContactX', 9)
  call('OpeningBudget', 75, 0, 20, 21)
  assert.equal(call('CatalogPlannedAirOption'), 30, 'missing target data keeps the faster legal option')
  call('CatalogAirTargetLife', 140)
  call('CatalogRecipeTime', 100, 1, 17)
  assert.equal(call('CatalogPlannedAirOption'), 31, 'compare training and effective fire on the current threat')
  call('CatalogAirCombat', 85, 400, 25, 2048)
  assert.equal(call('CatalogPlannedAirOption'), 30, 'keep the long-range answer if the harder hitter arrives too late')
  call('CatalogAirCombat', 85, 400, 60, 3072)
  call('CatalogRecipeTime', 100, 1, 30)
  assert.equal(call('CatalogPlannedAirOption'), 30, 'additional fire cannot justify a long delay')
  call('CatalogRecipeTime', 100, 1, 17)
  assert.equal(call('CatalogDispatch', 100), 1)
  assert.equal(call('CatalogDispatchOrder', 0, 1), 85, 'the chosen response wins on a shared producer')
  assert.equal(call('CatalogOrderFact', 0), 0, 'the order pays once from the common bank')
  const setupMemory = (expires: number, owned: boolean, ready: boolean, x: number, foe: number, raiders = 1, airBatch = 1) => {
    call('Reset', 1)
    call('CatalogClearRecipes', 100)
    for (const i of [0, 1]) {
      const product = 84 + i, ability = 60 + i
      call('Product', product, 75, 0, -100)
      call('NativeEntry', 100, i, 1, product, ability, i)
      call('CatalogBatch', 100, i, ability, product, i === 1 ? airBatch : 1, 0, 0, true)
      call('ProductOption', 30 + i, product, 75, 0, 1, true)
      call('AirRecipe', i, 100, i === 0 ? 1 : 3)
      call('CatalogRecipe', i, i)
      call('CatalogRecipeTime', 100, i, 15)
      call('CatalogAirCombat', product, i === 0 ? 0 : 150, 60, 3072)
    }
    call('Producer', 0, 100, true, true, true)
    call('CatalogProducerX', 0, x)
    call('Fit', 1, 0, 100)
    call('Fit', 1, 1, 0)
    call('CatalogContact', 86, 1, true, 3)
    call('CatalogNoCurrentIntelligence')
    call('Enemy', foe, 0)
    call('CatalogRememberedSite', expires, 140, owned, ready, raiders)
    call('OpeningBudget', 75, 0, 20, 21)
  }
  for (const { expires, owned, ready, x, foe } of [
    { expires: 100, owned: true, ready: true, x: -4, foe: 0 },
    { expires: 120, owned: false, ready: true, x: -4, foe: 0 },
    { expires: 120, owned: true, ready: false, x: -4, foe: 0 },
    { expires: 120, owned: true, ready: true, x: 30, foe: 0 },
    { expires: 120, owned: true, ready: true, x: -4, foe: 600 },
  ]) {
    setupMemory(expires, owned, ready, x, foe)
    assert.equal(call('CatalogDispatch', 100), 1)
    assert.equal(call('CatalogDispatchOrder', 0, 1), 84, 'stale, unsafe, or distant memories leave the ordinary choice in place')
    assert.equal(call('CatalogPreparedUntil'), 0)
  }
  setupMemory(120, true, true, -4, 0)
  assert.equal(call('CatalogDispatch', 100), 1)
  assert.equal(call('CatalogDispatchOrder', 0, 1), 85)
  assert.equal(call('CatalogPreparedUntil'), 120)
  call('ConfirmCatalogTraining', 0)
  assert.equal(call('CatalogDispatch', 101), 0)
  call('CatalogComplete', 0)
  call('OpeningBudget', 75, 0, 21, 22)
  call('CatalogCountArmy', 0, 1, 0)
  assert.equal(call('CatalogDispatch', 116), 1)
  assert.equal(call('CatalogDispatchOrder', 0, 1), 84, 'an accepted batch does not keep diverting normal production')
  for (const { raiders = 3, far = false, committed = false, supply = 3, minerals = 225, airBatch = 1, expected } of [
    { expected: [85, 85, 84] },
    { raiders: 2, expected: [85, 84] },
    { far: true, expected: [85, 84] },
    { committed: true, expected: [85, 84] },
    { supply: 1, expected: [85] },
    { minerals: 149, expected: [85] },
    { airBatch: 2, supply: 5, minerals: 375, expected: [85, 85, 84] },
    { airBatch: 3, supply: 6, minerals: 450, expected: [85, 84] },
    { airBatch: 2, supply: 3, minerals: 375, expected: [85, 84] },
    { airBatch: 2, supply: 5, minerals: 299, expected: [85, 84] },
  ]) {
    setupMemory(120, true, true, -4, 0, raiders, airBatch)
    for (const uid of [1, 2]) {
      call('Producer', uid, 100, true, true, true)
      call('CatalogProducerX', uid, far ? 60 : -4)
    }
    call('OpeningBudget', minerals, 0, 20, 20 + supply)
    if (committed) call('CatalogCountArmy', 0, 1, 0)
    const orders = call('CatalogDispatch', 100)
    const products = Array.from({ length: orders }, (_, i) => call('CatalogDispatchOrder', i, 1))
    assert.deepEqual(products.slice(0, expected.length), expected, 'only a funded local batch below the observed raid size receives a second priority')
    assert.equal(products.length >= expected.length, true)
    assert.equal(call('CatalogPreparedUntil'), 120)
  }
  // Three independent lanes. The first order changes the budget of the other two.
  for (const [gas, room, expected, local] of [
    [50, 4, [80, 81], false], [100, 3, [80, 81], false], [100, 4, [80], false], [100, 5, [80], true],
  ] as const) {
    call('Reset', 1)
    for (const [i, minerals, costB, food] of [[0, 25, 50, 2], [1, 75, 0, 1], [2, 175, 50, 2]] as const) {
      const product = 80 + i, maker = 100 + i
      call('CatalogClearRecipes', maker)
      call('Product', product, minerals, costB, -100 * food)
      call('NativeEntry', maker, 0, 1, product, 60 + i, 0)
      call('CatalogBatch', maker, 0, 60 + i, product, 1, 0, 0, true)
      call('ProductOption', 30 + i, product, minerals, costB, food, true)
      call('AirRecipe', i, maker, i === 2 ? 3 : 1)
      call('CatalogRecipe', i, 0)
      call('CatalogRecipeTime', maker, 0, 15)
      call('CatalogAirCombat', product, i === 2 ? 150 : 0, 60, 3072)
      call('Producer', i, maker, true, true, true)
      call('Fit', 1, i, 50)
    }
    call('CatalogContact', 86, 1, true, 3)
    call('CatalogNoCurrentIntelligence')
    call('CatalogOptionCount', 3)
    call('CatalogCountArmy', 0, 8, 0)
    call('Air', 100)
    if (local) {
      call('CatalogLocalAirDeficit', true)
      call('CatalogThreatenedSite')
      call('Ready', 2, false)
    }
    call('OpeningBudget', 125, gas, 20, 20 + room)
    const orders = call('CatalogDispatch', 100)
    const products = Array.from({ length: orders }, (_, i) => call('CatalogDispatchOrder', i, 1))
    assert.deepEqual(products, expected, 'remaining gas and supply ' + [gas, room])
    assert.equal(call('CatalogOrderFact', 0), expected.length === 1 ? 100 : 25)
    assert.equal(call('CatalogOrderFact', 1), gas - 50)
    assert.equal(call('CatalogOverBudget'), 0)
    if (expected.length === 1) {
      // The next planning pass confirms the local producer before dispatch.
      if (local) call('Ready', 2, true)
      call('CatalogIncome', 75, 0)
      assert.equal(call('CatalogDispatch', 101), 1)
      assert.equal(call('CatalogDispatchOrder', 0, 1), 82)
    }
  }
  for (const [rate, capacity, orders] of [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as const) {
    setupMemory(0, false, false, 0, 0, 1, 2)
    call('CatalogBatch', 100, 1, 61, 85, 2, 25, 50, true)
    call('CatalogCountArmy', 4, 0, 0)
    call('Air', 100)
    call('OpeningBudget', 150, 50, 20, 23)
    call('CatalogMining', rate, capacity)
    assert.equal(call('CatalogDispatch', 100), orders, 'income and mineral capacity ' + [rate, capacity])
    assert.equal(call('CatalogOrderFact', 0), 150 - orders * 75)
    if (orders) assert.equal(call('CatalogDispatchOrder', 0, 1), 84)
  }
  // The real command includes two units and a fee. A ground purchase
  // must not spend the missing minerals when the other lane can use them.
  for (const [money, gas, room, air, expected] of [
    [150, 50, 3, 100, 0], [174, 50, 3, 100, 0], [150, 49, 3, 100, 1],
    [140, 50, 1, 100, 1], [150, 50, 3, 99, 1],
  ] as const) {
    setupMemory(0, false, false, 0, 0, 1, 2)
    call('CatalogBatch', 100, 1, 61, 85, 2, 25, 50, true)
    call('CatalogCountArmy', 4, 0, 0)
    call('Air', air)
    call('OpeningBudget', money, gas, 20, 20 + room)
    assert.equal(call('CatalogDispatch', 100), expected, 'full air price ' + [money, gas, room, air])
    assert.equal(call('CatalogOrderFact', 0), money - 75 * expected)
    if (!expected) {
      call('CatalogIncome', 175 - money, 0)
      assert.equal(call('CatalogDispatch', 101), 1)
      assert.equal(call('CatalogDispatchOrder', 0, 1), 85)
      assert.equal(call('CatalogOrderFact', 0), 0)
      assert.equal(call('CatalogOrderFact', 1), 0)
    }
  }
  // A legal counter costs more than the ground order. Keep the bank only
  // when the army already exceeds the planned share of ground-only units.
  for (const [airWorth, ground, gas, expected] of [
    [100, 4, 50, 0], [99, 4, 50, 1], [100, 3, 50, 1], [100, 4, 0, 1],
  ] as const) {
    setupMemory(0, false, false, 0, 0)
    call('Product', 85, 125, 50, -100)
    call('CatalogBatch', 100, 1, 61, 85, 1, 0, 0, true)
    call('ProductOption', 31, 85, 125, 50, 1, true)
    call('CatalogCountArmy', ground, 0, 0)
    call('Air', airWorth)
    call('OpeningBudget', 75, gas, 20, 25)
    assert.equal(call('CatalogDispatch', 100), expected, 'ground spending with air share ' + airWorth + ', ground ' + ground + ', gas ' + gas)
    assert.equal(call('CatalogOrderFact', 0), 75 - expected * 75)
  }
  for (const [airWorth, recentUntil, blocked, expected] of [
    [100, 120, false, 0], [99, 120, false, 1], [100, 100, false, 1], [100, 120, true, 1],
  ] as const) {
    setupMemory(0, false, false, 0, 0)
    call('Product', 84, 75, 15, -100)
    call('Product', 85, 125, 50, -100)
    call('ProductOption', 30, 84, 75, 15, 1, true)
    call('ProductOption', 31, 85, 125, 50, 1, true)
    call('CatalogCountArmy', 60, 1, 0)
    call('Air', airWorth)
    call('CatalogRecentGas', recentUntil)
    if (blocked) call('BlockTrainingEntry', 0, 1)
    call('OpeningBudget', 145, 35, 180, 200)
    assert.equal(call('CatalogDispatch', 100), expected, 'only a legal counter with current gas income may hold the bank')
    assert.equal(call('CatalogOrderFact', 1), 35 - expected * 15)
    if (!expected) {
      call('CatalogIncome', 0, 15)
      assert.equal(call('CatalogDispatch', 101), 1)
      assert.equal(call('CatalogDispatchOrder', 0, 1), 85, 'saving one deposit funds the next counter')
      assert.equal(call('CatalogOrderFact', 1), 0)
    }
  }
  // Two separate factories compete for one last slot. Only the second
  // fighter has just disappeared. The production census runs once per step.
  for (const [cap, prior, open, expected, offPlan] of [[200, 0, true, 0, false], [150, 1, true, 0, false],
    [200, 1, true, 1, false], [200, 1, false, -1, false],
    [200, 50, true, 0, true], [200, 51, true, 1, true], [200, 52, true, 1, true], [200, 53, true, 1, true], [200, 60, true, 1, true]] as const) {
    call('Reset', 1)
    call('CatalogClearRecipes', 100)
    for (let i = 0; i < 2; i++) {
      call('Product', 80+i, 50, 0, -100)
      call('NativeEntry', 100+i, 0, 1, 80+i, 60+i, 0)
      call('CatalogBatch', 100+i, 0, 60+i, 80+i, 1, 0, 0, true)
      call('ProductOption', 30+i, 80+i, 50, 0, 1, i === 0 || !offPlan)
      call('AirRecipe', i, 100+i, 1)
      call('CatalogRecipe', i, 0)
      call('CatalogRecipeTime', 100+i, 0, 20)
      call('Producer', i, 100+i, true, i === 0 || open, true)
    }
    call('Product', 90, 50, 0, -100)
    call('CatalogContact', 90, 1, false, 1)
    call('OpeningBudget', 1000, 0, cap-1, cap)
    call('CatalogCountArmy', 10, offPlan ? 50 : 0, 0)
    call('PriorCommitments', 10, prior)
    assert.equal(call('CatalogDispatch', 100), expected < 0 ? 0 : 1)
    assert.equal(call('RefillUntil'), prior >= 53 ? 140 : prior === 52 ? 120 : -1, 'only a paid partial replacement can keep a reservation')
    if (expected >= 0) assert.equal(call('OrderMaker'), expected)
    else {
      call('PriorCommitments', 10, 0)
      assert.equal(call('CatalogDispatch', 101), 1, 'an unavailable replacement cannot hold the last slot forever')
      assert.equal(call('OrderMaker'), 0)
    }
  }
  // A missing half-pair cannot justify another production cycle. Further
  // paid batches in an active window cannot move its original deadline.
  for (const [missing, air, local, until, guard = false, size = 2] of [
    [4, 0, false, 120], [5, 0, false, 120], [6, 0, false, 140], [10, 0, false, 140],
    [6, 99, false, 140], [6, 100, false, 120], [7, 100, false, 120],
    [8, 100, false, 120, true], [8, 100, false, 120, false, 1], [8, 99, false, 140],
    [8, 100, false, 160], [10, 100, false, 160], [8, 100, true, 120],
  ] as const) {
    call('Reset', 1)
    call('CatalogClearRecipes', 100)
    call('Product', 80, 50, 0, -100)
    call('NativeEntry', 100, 0, 1, 80, 60, 0)
    call('CatalogBatch', 100, 0, 60, 80, size, 0, 0, true)
    call('ProductOption', 30, 80, 50, 0, 1, true)
    call('AirRecipe', 0, 100, 3)
    call('CatalogRecipe', 0, 0)
    call('CatalogRecipeTime', 100, 0, 20)
    call('Producer', 0, 100, true, true, true)
    call('CatalogComplete', 0)
    call('OpeningBudget', 1000, 0, 200 - missing, 200)
    call('CatalogCountArmy', 10, 0, 0)
    call('PriorCommitments', 10 + missing, 0)
    call('CatalogLocalAirDeficit', local)
    if (guard) call('CatalogGuardSite')
    call('Air', air)
    assert.equal(call('CatalogDispatch', 100), 1)
    assert.equal(call('Commitments', 30), 10 + size)
    assert.equal(call('RefillUntil'), until, 'replacement window ' + [missing, air, local])
    if (missing === 10) {
      call('CatalogComplete', 0)
      call('CatalogCountArmy', 12, 0, 0)
      call('Producer', 0, 100, true, true, true)
      assert.equal(call('CatalogDispatch', 120), 1)
      assert.equal(call('Commitments', 30), 14)
      assert.equal(call('RefillUntil'), until)
    }
  }
  // At the final supply cap an order must not strand the last room that ready batches fill exactly.
  // Option 84 takes 3 supply and has the larger share; option 85 takes 2. With one producer the
  // choice falls to 85 only where 84 would leave an unfillable remainder. Below the cap nothing changes.
  // With two producers the choice is per producer: one that can only strand still orders, because
  // an off-plan spare batch outside the table may fill the rest.
  for (const [cap, used, split, expected, orders] of [
    [200, 196, false, 85, 1], [200, 197, false, 84, 1], [200, 195, false, 84, 1], [150, 146, false, 84, 1],
    [200, 196, true, 84, 1], [200, 197, true, 84, 1], [150, 145, true, 84, 2],
  ] as const) {
    call('Reset', 1)
    call('CatalogClearRecipes', 100)
    call('Product', 86, 50, 0, -100)
    for (const [i, food] of [[0, 3], [1, 2]] as const) {
      const maker = split ? 100 + i : 100, entry = split ? 0 : i
      call('Product', 84 + i, 75, 0, -100 * food)
      call('NativeEntry', maker, entry, 1, 84 + i, 60 + i, entry)
      call('CatalogBatch', maker, entry, 60 + i, 84 + i, 1, 0, 0, true)
      call('ProductOption', 30 + i, 84 + i, 75, 0, food, true)
      call('AirRecipe', i, maker, 1)
      call('CatalogRecipe', i, entry)
      call('ReadyCensus', i, split ? i : 0, maker, entry)
    }
    call('Producer', 0, 100, true, true, true)
    if (split) call('Producer', 1, 101, true, true, true)
    call('CatalogContact', 86, 1, false, 3)
    call('OpeningBudget', 1000, 0, used, cap)
    call('CatalogCountArmy', 0, 20, 0)
    assert.equal(call('CatalogDispatch', 100), orders, 'packing orders ' + [cap, used, split])
    assert.equal(call('CatalogDispatchOrder', 0, 1), expected, 'packing choice ' + [cap, used, split])
  }
  console.log('Final-cap packing passed (strand, exact, fillable, below cap, lone lane, exact lane, free lanes)')
  // Room below every on-plan footprint at the final cap: the off-plan share limit no longer holds a
  // spare batch back. Option 84 (on plan) takes 2 supply, option 85 (off plan) 1; 60 off-plan units
  // exceed a quarter of the 200 limit. Below the cap, or with room for 84, the limit still applies.
  for (const [cap, used, expected] of [[200, 199, 85], [150, 149, 0], [200, 198, 84]] as const) {
    call('Reset', 1)
    call('CatalogClearRecipes', 100)
    call('Product', 86, 50, 0, -100)
    for (const [i, food] of [[0, 2], [1, 1]] as const) {
      call('Product', 84 + i, 75, 0, -100 * food)
      call('NativeEntry', 100, i, 1, 84 + i, 60 + i, i)
      call('CatalogBatch', 100, i, 60 + i, 84 + i, 1, 0, 0, true)
      call('ProductOption', 30 + i, 84 + i, 75, 0, food, i === 0)
      call('AirRecipe', i, 100, 1)
      call('CatalogRecipe', i, i)
      call('ReadyCensus', i, 0, 100, i)
    }
    call('Producer', 0, 100, true, true, true)
    call('CatalogContact', 86, 1, false, 3)
    call('OpeningBudget', 1000, 0, used, cap)
    call('CatalogCountArmy', 10, 60, 0)
    assert.equal(call('CatalogDispatch', 100), expected ? 1 : 0, 'stranded room orders ' + [cap, used])
    if (expected) assert.equal(call('CatalogDispatchOrder', 0, 1), expected, 'stranded room choice ' + [cap, used])
  }
  console.log('Stranded room passed (off-plan fill at the cap, limit below the cap, plan first with room)')
  console.log('Army mix, production, opening and shared budgets passed')
  const [catalogPath, reportPath, ...flags] = process.argv.slice(2)
  if (catalogPath) {
    const readyTech = flags.includes('--ready-tech')
    const dispatch = flags.includes('--dispatch')
    const contract = flags.includes('--batch-contract')
    const glossary = flags.includes('--glossary')
    const prices = flags.includes('--air-prices')
    const staticFlag = flags.find(flag => flag.startsWith('--shared-static='))
    const lifecycle = flags.includes('--air-lifecycle')
    const warpLifecycle = flags.includes('--warp-lifecycle')
    const raceFlags = flags.filter(flag => flag.startsWith('--race='))
    assert.ok(reportPath && (!(contract || glossary) || flags.length === 1) && (!(lifecycle || prices) || dispatch) && flags.length === Number(contract) + Number(glossary) + Number(readyTech) + Number(dispatch) +
      Number(lifecycle) + Number(prices) + Number(warpLifecycle) + Number(Boolean(staticFlag)) + raceFlags.length,
      'Usage: runtime-army-mix.mts [AIR-FACTS.json REPORT.json [--glossary | --batch-contract | [--ready-tech] [--dispatch [--air-prices] [--air-lifecycle]] [--warp-lifecycle] [--shared-static=REPORT.json] [--race=ID ...]]]')
    const bytes = read(catalogPath)
    const digest = (content: Buffer | string) => createHash('sha256').update(content).digest('hex')
    const factsSha256 = digest(bytes)
    const catalog = JSON.parse(bytes.toString('utf8'))
    assert.ok(catalog.$catalog?.aircraftFixtures && catalog.$catalog.nativeCasc, 'Expected a sealed air facts export')
    const staticBytes = staticFlag ? read(staticFlag.slice('--shared-static='.length)) : undefined
    const fixedDefence = staticBytes ? JSON.parse(staticBytes.toString('utf8')) : undefined
    if (fixedDefence) {
      assert.equal(fixedDefence.catalogueSha256, factsSha256)
      assert.equal(fixedDefence.kernelSha256, digest(kernelBytes))
    }
    const contacts = catalog.Terr?.types as CatalogFacts['types'] | undefined
    const air = contacts?.find(unit => unit.id === 'Banshee')
    const ground = contacts?.find(unit => unit.id === 'Marauder')
    assert.ok(air?.combat?.flies && air.combat.hits > 0 && ground?.combat && !ground.combat.flies && ground.combat.hits > 0,
      'The Terran control catalog must resolve an armed aircraft and an armed ground unit')
    const prepare = (recipes: TrainingRecipe[], contact: CatalogFacts['types'][number], parallel: boolean, fixedLanes?: string[]) => {
      const families = [...new Set([...recipes.map(recipe => recipe.maker), ...(fixedLanes ?? [])])]
      const warpPools = [...new Set(recipes.flatMap(recipe => recipe.warp ? [recipe.warp.pool] : []))]
      assert.ok(families.length <= 3 && recipes.length <= 3)
      const counts = new Map<string, number>()
      call('Reset', 1)
      call('CatalogClearRecipes', 100)
      const entries = recipes.map((option, i) => {
        const entry = counts.get(option.maker) ?? 0
        counts.set(option.maker, entry + 1)
        const family = families.indexOf(option.maker)
        const maker = 100 + family, product = 80 + i, ability = option.warp ? 70 + family : 60 + i
        call('Product', product, ...option.product.cost, Math.round(option.product.food * 100))
        call('NativeEntry', maker, entry, 1, product, ability, option.warp?.command ?? entry)
        if (option.warp) call('CatalogWarpRecipe', maker, ability, option.warp.command, warpPools.indexOf(option.warp.pool), option.warp.use)
        else if (option.batch) call('CatalogBatch', maker, entry, ability, product, option.count, ...option.batch.fee, option.batch.payUnitCost)
        else call('CatalogBatch', maker, entry, ability, product, 1, 0, 0, true)
        call('ProductOption', 30 + i, product, ...option.product.cost, Math.ceil(-option.product.food), true)
        call('AirRecipe', i, maker, option.product.combat!.hits)
        call('CatalogRecipe', i, entry)
        call('CatalogRecipeTime', maker, entry, Math.ceil(option.time))
        return entry
      })
      if (recipes.length === 1) {
        call('ProductOption', 31, 0, 0, 0, 0, false)
        call('AirRecipe', 1, 0, 0)
      }
      const indices = families.length === 1 ? [0, 0, 0, 0, 0, 0] : [0, 1, 0, 1, 1, 1]
      const lanes = fixedLanes ?? (parallel ? indices.map(i => families[i]!) : families)
      for (const [uid, family] of lanes.entries()) call('Producer', uid, 100 + families.indexOf(family), true, true, true)
      call('Product', 90, ...contact.cost, 0)
      call('CatalogContact', 90, contact.combat!.hits, contact.combat!.flies, 3)
      return { lanes, entries, warpPools }
    }
    const dispatchOrders = (recipes: TrainingRecipe[], producers: ReturnType<typeof prepare>, bank: number[], second: number, used = 20) => {
      const accepted = call('Accepted')
      const charges = producers.warpPools.map((_, pool) => call('CatalogWarpStock', pool))
      const count = call('CatalogDispatch', second)
      assert.equal(call('CatalogOverBudget'), 0, 'Galaxy must not send requests that exceed the remaining bank')
      assert.equal(call('Accepted') - accepted, count, 'every accepted order is recorded in this dispatch')
      const pending = bank.slice()
      const orders = Array.from({ length: count }, (_, i) => {
        const [uid, product, recipe, issuedAt] = [0, 1, 2, 3].map(field => call('CatalogDispatchOrder', i, field)) as
          [number, number, number, number]
        const option = recipes[product - 80]!
        assert.ok(option, 'the queue must contain a catalog product')
        assert.equal(issuedAt, second)
        assert.equal(recipe, producers.entries[product - 80])
        assert.equal(producers.lanes[uid], option.maker, 'the producer must own the chosen recipe')
        pending[0]! -= option.price[0]!
        pending[1]! -= option.price[1]!
        pending[2]! -= option.supply
        assert.ok(pending.every(amount => amount >= 0), 'the shared budget must remain nonnegative after every order')
        let warp
        if (option.warp) {
          const pool = producers.warpPools.indexOf(option.warp.pool)
          const before = charges[pool]!
          charges[pool] = before - option.warp.use
          assert.ok(charges[pool]! >= 0, 'another producer cannot reuse a spent player charge')
          warp = { ability: option.warp.ability, command: option.warp.command, pool: option.warp.pool,
            chargeBefore: before, chargeAfter: charges[pool], materialize: option.warp.materialize }
        }
        return { uid, maker: option.maker, recipe: option.entry, product: option.product.id, issuedAt,
          countOrdered: option.count, planeMask: option.product.combat!.hits,
          payment: { minerals: option.price[0], vespene: option.price[1], supply: option.supply }, ...(warp && { warp }) }
      })
      assert.equal(new Set(orders.map(order => order.uid)).size, count, 'each order must use a distinct available lane')
      assert.deepEqual([0, 1, 2].map(field => call('CatalogOrderFact', field)),
        [pending[0], pending[1], used + bank[2]! - pending[2]!], 'all orders must debit the same bank and supply')
      assert.deepEqual(producers.warpPools.map((_, pool) => call('CatalogWarpStock', pool)), charges)
      return { count, orders, pending }
    }
    if (glossary) {
      const { matchupInventory } = await import('./matchup-inventory.mjs')
      const inventory = matchupInventory(catalog)
      const attackers = inventory.rows.filter(row => row.mobileAttack)
      const controls = attackers.filter(row => ['Terr', 'Zerg', 'Prot'].includes(row.race)).map(row => row.id)
      assert.equal(new Set(controls).size, inventory.controls)
      const adept = attackers.find(row => row.race === 'Prot' && row.id === 'Adept')
      assert.deepEqual(adept?.strong, ['Zergling', 'Stalker', 'Marine'])
      assert.deepEqual(adept?.weak, ['Roach', 'Zealot', 'Marauder'])
      assert.equal(adept?.evaluateAlias, 'Adept')
      call('Product', 85, 75, 0, -100)
      const rows = attackers.map(({ race, id, strong, weak, evaluateAlias, issues }) => {
        assert.deepEqual(issues, [], race + '/' + id)
        const ids = [...new Set([...controls, ...strong, ...weak])]
        assert.ok(ids.length < 85 && Math.max(strong.length, weak.length) <= 8)
        for (let i = 0; i < Math.max(1, strong.length, weak.length); i++)
          call('HintAt', 85, i, ids.indexOf(strong[i]) + 1, ids.indexOf(weak[i]) + 1)
        const scores = ids.map((target, i) => {
          const score = call('HintScore', 85, i + 1)
          assert.equal(score, Number(strong.includes(target)) - Number(weak.includes(target)), race + '/' + id + ' vs ' + target)
          return score
        })
        return { race, id, evaluateAlias, strong, weak, checked: scores.length,
          stockStrong: controls.filter((_, i) => scores[i] > 0), stockWeak: controls.filter((_, i) => scores[i] < 0) }
      })
      write(reportPath, JSON.stringify({ scenario: 'Glossary', factsSha256, kernelSha256: digest(kernelBytes),
        sourceSha256: digest(source), uvbSha256: digest(authored.bytes), controls, rows }, null, 2) + '\n', { flag: 'wx' })
      console.log('Glossary lookup passed', rows.length, rows.reduce((n, r) => n + r.checked, 0))
    } else if (contract) {
      // One ready producer. Test the recipe lookup and debit independently of opening selection.
      const rows = []
      for (const [race, id] of [['Terr', 'Marine'], ['Terr', 'Reaper'], ['Nod', 'NodMilitant'],
        ['GDI', 'GDIMissileTrooper'], ['Scrin', 'ScrinShockTrooper']] as const) {
        const data: CatalogFacts = catalog[race]
        const recipe = trainingRecipes(data, true).find(r => r.product.id === id)!
        assert.ok(recipe && recipe.time > 0)
        const make = data.types.find(t => t.id === recipe.maker)!.makes[recipe.entry]!
        assert.equal(make.command?.button, 'card')
        const setup = () => {
          prepare([recipe], ground, false)
          call('CatalogOptionCount', 1)
          return call('libCCAI_port_TrainBatch', 0, 80, 100, 0)
        }
        const batch = setup()
        const count = call('libCCAI_port_TrainBatchCount', batch, 80)
        const quote = [0, 1].map(k => call('libCCAI_port_TrainBatchCost', batch, recipe.product.cost[k]!, k))
        quote.push(call('libCCAI_port_TrainBatchSupply', batch, Math.ceil(-recipe.product.food)))
        assert.equal(count, make.count)
        assert.equal(batch === 0, count === 1)
        assert.deepEqual(quote, [...recipe.price, recipe.supply])
        const cases = []
        const state = () => ({ bank: [0, 1].map(i => call('CatalogOrderFact', i)), used: call('CatalogOrderFact', 2),
          queued: call('CatalogPendingCount', 0) })
        for (const deficit of [-1, 0, 1, 2]) {
          if (deficit >= 0 && !quote[deficit]) continue
          assert.equal(setup(), batch)
          const available = quote.map((v, i) => v - Number(i === deficit))
          call('OpeningBudget', available[0]!, available[1]!, 20, 20 + available[2]!)
          const before = state()
          const block = call('libCCAI_gf_ArmyBudgetBlock', ...available, ...quote)
          assert.equal(block, deficit < 0 ? 0 : 4 + deficit)
          const supplyCounts = () => [6, 7].map(i => call('CatalogOrderFact', i))
          const initialCounts = supplyCounts()
          const accepted = call('CatalogDispatch', 100)
          assert.deepEqual(supplyCounts(), initialCounts.map(value => value + Number(block === 6)), id + ' supply accounting')
          assert.equal(call('CatalogOverBudget'), 0)
          assert.equal(accepted, Number(!block), JSON.stringify({ id, available, quote, block }))
          const after = state()
          if (block) assert.deepEqual(after, before)
          else {
            assert.deepEqual(after, { bank: [0, 0], used: 20 + quote[2]!, queued: count })
            assert.deepEqual([0, 1, 2].map(i => call('CatalogDispatchOrder', 0, i)), [0, 80, 0])
          }
          cases.push({ scenario: ['exact', 'minerals', 'gas', 'supply'][deficit + 1], second: 100, available, block, accepted, before, after })
          if (!block) {
            call('ConfirmCatalogTraining', 0)
            // Refill the budget to isolate an occupied lane from resource starvation.
            call('OpeningBudget', quote[0]!, quote[1]!, after.used, after.used + quote[2]!)
            const busy = state()
            const busyCounts = supplyCounts()
            assert.equal(call('CatalogDispatch', 101), 0)
            assert.deepEqual(supplyCounts(), busyCounts)
            assert.deepEqual(state(), busy)
            cases.push({ scenario: 'occupied', second: 101, available: quote, block: null, accepted: 0, before: busy, after: state() })
            call('CatalogComplete', 0)
            assert.deepEqual(state(), { ...busy, queued: 0 })
          }
        }
        rows.push({ race, id, maker: recipe.maker, command: make.command, entry: recipe.entry, localRecipe: 0,
          graph: catalog.$catalog.races[race], batch, quote, count, durationSeconds: recipe.time, cases })
      }
      write(reportPath, JSON.stringify({ scenario: 'BatchContract', seed: 7, player: 1, factsSha256,
        kernelSha256: digest(kernelBytes), sourceSha256: digest(source), uvbSha256: digest(authored.bytes), rows }, null, 2) + '\n', { flag: 'wx' })
      console.log('Batch contract passed', rows.map(row => [row.id, row.quote, row.count]))
    } else {
    const exerciseAirLifecycle = ([race, graph]: [string, unknown]) => {
      const data: CatalogFacts = catalog[race]
      const fallback = ['Terr', 'Prot', 'Zerg'].includes(race) ? stockRaceConfig[race]?.support : undefined
      const support = new Set(data.profile ? data.profile.support?.map(index => data.types[index]?.id) : fallback)
      const available = trainingRecipes(data, readyTech).filter(recipe => recipe.time > 0 &&
        !recipe.product.combat?.waterOnly && !support.has(recipe.product.id))
      const antiAir = available.flatMap(recipe => {
        if (!(recipe.product.combat!.hits & 2) || recipe.product.speed < 0.125) return []
        const fire = raidWeaponStats(recipe.product, air!)
        return fire ? [{ recipe, fire }] : []
      })
      const counter = antiAir[0]?.recipe
      if (!counter) return { race, graph, status: 'unresolved', reason: 'No timed train recipe with modelled air fire at a land base' }
      const groundOnly = available.find(recipe => recipe.product.combat!.hits === 1)
      const control = groundOnly ? [groundOnly, counter] : [counter]
      const primaryFamily = groundOnly?.maker ?? counter.maker
      const lanes = [primaryFamily, counter.maker, primaryFamily, counter.maker]
      const targetLife = Math.round(air!.battle!.life + air!.battle!.shields)
      const alternatives = antiAir.filter(({ recipe }) => recipe.product.id !== counter.product.id).map(({ recipe, fire }) => {
        const reach = (16 - fire.range) / recipe.product.speed
        const fireAt = Math.ceil(recipe.time) + Math.ceil(Math.max(0, reach))
        return { recipe, fireAt, response: fireAt + Math.ceil(targetLife / (fire.rate * recipe.count)) }
      }).sort((a, b) => a.fireAt - b.fireAt || a.response - b.response)
      const earliest = alternatives[0]
      const alternate = earliest && alternatives.filter(option => option.fireAt <= earliest.fireAt + 2)
        .reduce((best, option) => option.response < best.response ? option : best).recipe
      const expanded = alternate ? [...control, alternate] : undefined
      if (alternate && !lanes.includes(alternate.maker)) lanes[3] = alternate.maker
      const start = 100
      const raidAt = 160
      const lossAt = raidAt + 45
      const period = 5
      const income = [40, 20] as const
      const budgetRecipes = expanded ?? control
      const initial = [Math.max(...budgetRecipes.map(r => r.price[0]!)) * 2, Math.max(...budgetRecipes.map(r => r.price[1]!)) * 2]
      const cap = 20 + Math.max(...budgetRecipes.map(r => r.supply)) * 12
      const runLifecycle = (recipes: TrainingRecipe[], warningAt: number) => {
        const producers = prepare(recipes, ground!, true, lanes)
        call('CatalogOptionCount', recipes.length)
        for (const [index, option] of recipes.entries()) {
          const fire = raidWeaponStats(option.product, air!)
          call('CatalogAirCombat', 80 + index, Math.round((fire?.rate ?? 0) * 10), Math.round((fire?.range ?? 0) * 10),
            Math.floor(option.product.speed * 1024))
          call('Fit', 1, index, 0)
        }
        for (const [uid] of producers.lanes.entries()) call('CatalogProducerX', uid, -4)
        call('Product', 91, ...air!.cost, 0)
        call('OpeningBudget', initial[0]!, initial[1]!, 20, cap)
        type Ordered = ReturnType<typeof dispatchOrders>['orders'][number]
        type Delivery = Ordered & { readyAt: number; ready: number }
        const orders: Delivery[] = []
        const pending = new Map<number, Delivery>()
        const completeAt = (second: number) => {
          for (const [uid, order] of pending) {
            if (second < order.readyAt) continue
            call('CatalogComplete', uid)
            order.ready = order.countOrdered
            pending.delete(uid)
          }
        }
        const readyAir = () => orders.filter(order => order.planeMask & 2).reduce((sum, order) => sum + order.ready, 0)
        let limit = cap
        const dispatchAt = (second: number) => {
          const ready = recipes.map(recipe => orders.filter(order => order.product === recipe.product.id)
            .reduce((sum, order) => sum + order.ready, 0))
          call('CatalogCountArmy', ready[0]!, ready[1] ?? 0, ready[2] ?? 0)
          const used = call('CatalogOrderFact', 2)
          const bank = [call('CatalogOrderFact', 0), call('CatalogOrderFact', 1), limit - used]
          const { orders: accepted } = dispatchOrders(recipes, producers, bank, second, used)
          return accepted.map(order => {
            assert.ok(!pending.has(order.uid), 'a busy producer cannot accept another order')
            const recipe = recipes.find(option => option.product.id === order.product)!
            const delivery = { ...order, readyAt: second + Math.ceil(recipe.time), ready: 0 }
            pending.set(order.uid, delivery)
            orders.push(delivery)
            call('ConfirmCatalogTraining', order.uid)
            return delivery
          })
        }
        let readyAtWarning = 0, readyAtRaid = 0
        for (let second = start; second <= lossAt; second++) {
          completeAt(second)
          if (second === warningAt) {
            readyAtWarning = readyAir()
            call('CatalogNewContactTags')
            call('CatalogObserve', second, 91, air!.combat!.hits, true, 3)
            call('CatalogThreatenedSite')
            call('CatalogLocalAirDeficit', true)
            call('CatalogAirTargetLife', targetLife)
            call('CatalogAirContactX', 12)
          }
          if (second === raidAt) readyAtRaid = readyAir()
          if (second === lossAt) break
          if (second > start && (second - start) % period === 0) call('CatalogIncome', ...income)
          dispatchAt(second)
        }
        const defence = orders.map(({ ready, ...order }) => order)
        const victim = orders.find(order => {
          const recipe = recipes.find(option => option.product.id === order.product)!
          return (order.planeMask & 2) !== 0 && order.ready > 0 &&
            Math.ceil(-recipe.product.food * order.ready) > Math.ceil(-recipe.product.food * (order.ready - 1))
        })
        if (!victim) return { warningAt, readyAtWarning, readyAtRaid, defence, replacement: { status: 'unresolved', reason: 'No ready defender with refundable supply' } }
        limit = call('CatalogOrderFact', 2)
        call('CatalogFreezeFood')
        assert.deepEqual(dispatchAt(lossAt), [], 'control with the same bank and no lost unit cannot add to full supply')
        const busyAtLoss = [...pending.values()].map(({ uid, product, readyAt }) => ({ uid, product, readyAt }))
        const victimRecipe = recipes.find(recipe => recipe.product.id === victim.product)!
        const minimumReplacement = Math.min(...recipes.filter(r => r.product.combat!.hits & 2).map(r => r.supply))
        const refund = (casualties: number) => Math.ceil(-victimRecipe.product.food * victim.ready) -
          Math.ceil(-victimRecipe.product.food * (victim.ready - casualties))
        const singleLossRoom = refund(1)
        let casualties = 1
        while (casualties < victim.ready && refund(casualties) < minimumReplacement) casualties++
        const freed = refund(casualties)
        const singleLoss = singleLossRoom < minimumReplacement
          ? { status: 'blocked-by-batch', room: singleLossRoom, required: minimumReplacement } : { room: singleLossRoom }
        victim.ready -= casualties
        call('CatalogLoseFood', freed)
        let reply: Delivery | undefined
        const recoveryOrders: Delivery[] = []
        let end = lossAt
        const recovery = Math.ceil(Math.max(...recipes.map(option => option.time))) * 2 + period
        for (; end <= lossAt + recovery; end++) {
          completeAt(end)
          if (reply?.ready) break
          if ((end - start) % period === 0) call('CatalogIncome', ...income)
          const accepted = dispatchAt(end)
          recoveryOrders.push(...accepted)
          reply ??= accepted.find(order => (order.planeMask & 2) !== 0)
        }
        return { warningAt, readyAtWarning, readyAtRaid, defence, replacement: {
          status: reply?.ready ? 'passed' : 'failed', lossAt, lost: victim.product, casualties, freed, singleLoss,
          end, order: reply, busyAtLoss, recoveryOrders,
        } }
      }
      const configuration = (recipes: TrainingRecipe[]) => ({
        recipes: recipes.map(r => ({ product: r.product.id, maker: r.maker, prerequisitesSimulatedReady: r.requires })),
        runs: [raidAt - 12, raidAt].map(warningAt => runLifecycle(recipes, warningAt)),
      })
      const { recipes, runs } = configuration(control)
      return { race, graph, status: runs.every(run => run.replacement.status === 'passed') ? 'passed' : 'failed',
        start, raidAt, lossAt, initial, cap, income, period, lanes, recipes, runs,
        ...(expanded && { alternatives: configuration(expanded) }) }
    }
    const exerciseAirTiming = ([race, graph]: [string, unknown]) => {
      const data: CatalogFacts = catalog[race]
      const fallback = ['Terr', 'Prot', 'Zerg'].includes(race) ? stockRaceConfig[race]?.support : undefined
      const support = new Set(data.profile ? data.profile.support?.map(index => data.types[index]?.id) : fallback)
      const targetLife = Math.round(air!.battle!.life + air!.battle!.shields)
      const options = trainingRecipes(data, readyTech).flatMap(recipe => {
        if (!(recipe.product.combat!.hits & 2) || recipe.product.combat!.waterOnly ||
            support.has(recipe.product.id) || !(recipe.time > 0)) return []
        const fire = raidWeaponStats(recipe.product, air!)
        if (!fire || fire.range <= 0 || recipe.product.speed < 0.125) return []
        const damage = Math.round(fire.rate * 10)
        if (!damage) return []
        const seconds = Math.ceil(recipe.time)
        const reach = Math.round(fire.range * 10)
        const speed = Math.floor(recipe.product.speed * 1024)
        const fireAt = seconds + Math.ceil(Math.max(0, 16 - reach / 10) / (speed / 1024))
        return [{ recipe, damage, reach, speed, seconds, fireAt, response: fireAt + Math.ceil(targetLife * 10 /
          (Math.min(damage, 10000) * Math.min(recipe.count, 8))) }]
      }).sort((a, b) => a.seconds - b.seconds || a.recipe.product.id.localeCompare(b.recipe.product.id))
      const fastest = options[0]
      const alternatives = options.filter(option => option.recipe.product.id !== fastest?.recipe.product.id)
      if (!fastest || !alternatives.length) return { race, graph, status: 'unresolved', reason: 'No pair of land-accessible anti-air recipes with timed fire' }
      const prefer = (option: typeof fastest, other: typeof fastest) => {
        if (Math.abs(option.fireAt - other.fireAt) > 2) return option.fireAt < other.fireAt
        return option.response < other.response || option.response === other.response && option.seconds < other.seconds
      }
      const rival = alternatives.reduce((best, option) => prefer(option, best) ? option : best)
      const pair = [fastest.recipe, rival.recipe]
      const bank = [Math.max(...pair.map(recipe => recipe.price[0]!)), Math.max(...pair.map(recipe => recipe.price[1]!)),
        Math.max(...pair.map(recipe => recipe.supply))]
      const selected = Number(prefer(rival, fastest))
      const controls = [false, true].map(useTargetLife => {
        const producers = prepare(pair, air!, false)
        const expected = useTargetLife ? selected : 0
        for (const [index, rated] of [fastest, rival].entries()) {
          call('CatalogAirCombat', 80 + index, rated.damage, rated.reach, rated.speed)
        }
        for (const [uid] of producers.lanes.entries()) call('CatalogProducerX', uid, -4)
        call('CatalogThreatenedSite')
        call('CatalogLocalAirDeficit', true)
        call('CatalogAirContactX', 12)
        call('CatalogAirTargetLife', useTargetLife ? targetLife : 0)
        call('OpeningBudget', bank[0]!, bank[1]!, 20, 20 + bank[2]!)
        assert.equal(call('CatalogPlannedAirOption'), 30 + expected, 'the local ranking must select the expected recipe')
        const { orders } = dispatchOrders(pair, producers, bank, 100)
        assert.equal(orders[0]?.product, pair[expected]!.product.id, 'dispatch must queue the ranked local response first')
        return { useTargetLife, second: 100, orders }
      })
      const ratings = [fastest, rival].map(({ recipe, damage, reach, seconds, fireAt, response }) => ({
        product: recipe.product.id, maker: recipe.maker, seconds, antiAirDps: damage / 10, antiAirRange: reach / 10,
        estimatedFirstFireSeconds: fireAt, estimatedResponseSeconds: response,
        price: recipe.price, prerequisitesSimulatedReady: recipe.requires,
      }))
      return { race, graph, status: 'passed', target: air!.id, targetLife, changed: selected === 1, bank, ratings, controls }
    }
    const exerciseShared = ([race, graph]: [string, unknown]) => {
      const facts: CatalogFacts = catalog[race]
      const availability = fixedDefence.rows.find((row: { race: string }) => row.race === race)
      assert.deepEqual(availability?.graph, graph)
      const construction = (availability.approachRuns ?? availability.upgrade?.approachRuns)?.find((candidate: { warning?: boolean; sightLimit: number }) =>
        candidate.warning ?? candidate.sightLimit === 60)
      const maker = facts.types.find(type => type.id === construction?.maker)
      const make = maker && maker.makes[construction.entry ?? construction.foundationEntry]
      const foundation = make && facts.types[make.product]
      if (!foundation || !make) return { race, graph, status: 'unresolved', detail: 'No scouted construction order' }
      if (!(make.time > 0)) return { race, graph, status: 'unresolved', detail: 'Accepted construction has no verified completion time' }
      const allowed = trainingRecipes(facts, readyTech).filter(recipe => (recipe.product.combat!.hits & 2) !== 0 && recipe.time > 0)
      const first = [...allowed].sort((a, b) => a.time - b.time)[0]
      if (!first) return { race, graph, status: 'unresolved', detail: 'No supported mobile counter recipe' }
      const cheap = allowed.find(recipe => recipe.product.id !== first.product.id)
      const candidates = cheap ? [cheap, first] : [first]
      const completeOrder = Math.max(...candidates.map(recipe => recipe.supply))
      const costs = foundation.cost
      const totalBuildCost = costs.map((cost, resource) => cost + (availability.upgrade?.upgradeCost[resource] ?? 0))
      const completeAt = make.time + Math.ceil(availability.upgrade?.upgradeTime ?? 0)
      const cases = [false, true].map(abundant => {
        const bank = totalBuildCost.map((cost, resource) => {
          const max = Math.max(...candidates.map(recipe => recipe.price[resource]!))
          return abundant ? cost + max * 4 : Math.max(cost, max)
        })
        const room = completeOrder * 4
        const modes = [false, true].map(protectCounter => {
          const makers = prepare(candidates, air, true)
          call('CatalogLocalAirDeficit', true)
          call('CatalogThreatenedSite')
          call('OpeningBudget', bank[0]!, bank[1]!, 20, 20 + room)
          const allowedToBuild = !protectCounter || call('CatalogBuildBudget', ...totalBuildCost, completeAt) === 1
          const remainder = [...bank.map((amount, resource) => amount - (allowedToBuild ? costs[resource]! : 0)), room]
          call('OpeningBudget', remainder[0]!, remainder[1]!, 20, 20 + room)
          const { orders, pending } = dispatchOrders(candidates, makers, remainder, 100 + construction.second)
          if (!allowedToBuild) assert.ok(orders.every(order => (order.planeMask & 2) !== 0) && orders.length > 0,
            'a deferred building must leave an actual counter in the queue')
          return { protectCounter, foundationOrdered: allowedToBuild, second: 100, producers: makers.lanes.length, orders,
            bankAfter: pending.slice(0, 2), supplyRemaining: pending[2] }
        })
        return { abundant, bank, supply: room, modes }
      })
      return { race, graph, status: 'passed', construction: { order: construction, product: foundation.id,
        cost: costs, time: make.time, completeAt, totalBuildCost, upgradeCost: availability.upgrade?.upgradeCost },
      mobile: candidates.map(recipe => ({ product: recipe.product.id, maker: recipe.maker, price: recipe.price,
        supply: recipe.supply, time: recipe.time, prerequisitesSimulatedReady: recipe.requires })), cases }
    }
    const exerciseWarpLifecycle = ([race, graph]: [string, unknown]) => {
      const facts: CatalogFacts = catalog[race]
      if (!facts.types.some(type => type.makes.some(make => make.warp))) return { race, graph, status: 'not-applicable' }
      const builds = facts.types.flatMap(builder => builder.makes.flatMap((make, entry) => {
        const type = facts.types[make.product]
        if (make.kind !== 'build' || make.carrier || !(make.time > 0) || (make.requires && !readyTech)) return []
        return (type?.warpSources ?? []).map(source => ({ type, builder, make, entry, source }))
      }))
      const support = new Set(facts.profile?.support?.map(index => facts.types[index]?.id))
      const candidates = trainingRecipes(facts, readyTech, true).flatMap(recipe => {
        if (!recipe.warp || !(recipe.product.combat!.hits & 2) || recipe.product.combat?.waterOnly ||
            support.has(recipe.product.id) || recipe.product.speed < 0.125) return []
        const fire = raidWeaponStats(recipe.product, air!)
        const build = builds.find(b => b.source.pool === recipe.warp!.pool &&
          b.source.amount === recipe.warp!.use && b.source.consumers.some(c => c.product === recipe.product.id))
        return build ? [{ recipe, fire, build }] : []
      })
      if (!candidates.length) return { race, graph, status: 'unresolved', reason: 'No air counter with a verified periodic warp source' }
      const runs = candidates.map(({ recipe, fire, build }) => {
        const warp = recipe.warp!
        const source = build.source
        const start = 100
        const funds = build.type.cost.map((cost, resource) => cost + recipe.price[resource]! * 2)
        const alternative = builds.find(other => other.type.id !== build.type.id && other.source.pool !== source.pool)
        const setup = (bank: number[], linkedPool = 0) => {
          const makers = prepare([recipe], air!, false, [recipe.maker, recipe.maker])
          call('CatalogOptionCount', 1)
          call('CatalogThreatenedSite')
          call('CatalogLocalAirDeficit', true)
          call('CatalogAirContactX', 20)
          call('CatalogAirCombat', 80, Math.round((fire?.rate ?? 0) * 10), Math.round((fire?.range ?? 0) * 10),
            Math.floor(recipe.product.speed * 1024))
          call('CatalogAirTargetLife', Math.round(air!.battle!.life + air!.battle!.shields))
          call('OpeningBudget', bank[0]!, bank[1]!, 20, 20 + recipe.supply)
          call('CatalogChargeSetup', 110, linkedPool, ...build.type.cost, !!alternative)
          return makers
        }
        setup(funds, 1)
        assert.equal(call('ChargeStep', start, 0), 0, 'a different warp pool cannot induce this build')
        assert.deepEqual([call('CatalogOrderFact', 0), call('CatalogOrderFact', 1), call('CatalogWarpStock', 0)], [...funds, 0])
        const short = [Math.max(0, build.type.cost[0] - 1), funds[1]!]
        if (build.type.cost[0] > 0) {
          setup(short)
          assert.equal(call('ChargeStep', start, 0), 0, 'an unaffordable supplier cannot start the charge clock')
          assert.deepEqual([call('CatalogOrderFact', 0), call('CatalogOrderFact', 1), call('CatalogWarpStock', 0)], [...short, 0])
        }
        const makers = setup(funds)
        const bank = () => [call('CatalogOrderFact', 0), call('CatalogOrderFact', 1)]
        const dispatchAt = (at: number) => {
          const used = call('CatalogOrderFact', 2)
          return dispatchOrders([recipe], makers, [...bank(), 20 + recipe.supply - used], at, used).orders
        }
        assert.deepEqual(dispatchAt(start), [], 'the empty player pool blocks both producers')
        assert.deepEqual(bank(), funds)
        assert.equal(call('ChargeStep', start, 0), 110, 'Galaxy asks the supplier linked to the chosen charge pool')
        const afterConstruction = bank()
        assert.deepEqual(afterConstruction, funds.map((amount, resource) => amount - build.type.cost[resource]!))
        const completed = start + build.make.time
        assert.equal(call('ChargeStep', start + 15, 0), 0, 'a pending structure must not be paid again')
        assert.deepEqual(bank(), afterConstruction)
        assert.equal(call('CatalogWarpStock', 0), 0)
        call('CatalogClock', completed)
        call('CatalogChargeReady', 110)
        // Birth and consumption reset the local cooldown. Round up to the first eligible behavior
        // tick, then to the next integer-second Galaxy planner pass.
        const pulseAt = (reset: number) => Math.ceil((reset + source.cooldown) / source.period) * source.period
        const release = (pulse: number) => {
          const second = Math.ceil(pulse)
          assert.deepEqual(dispatchAt(second - 1), [], 'Galaxy cannot materialize before the periodic effect awards a charge')
          assert.equal(call('CatalogWarpStock', 0), 0)
          call('CatalogWarpFund', 0, Math.min(source.amount, source.cap, warp.max))
          const orders = dispatchAt(second)
          assert.equal(orders.length, 1, 'exactly one producer can consume this charge')
          const order = orders[0]!
          assert.equal(order.warp?.chargeAfter, 0)
          call('ConfirmCatalogTraining', order.uid)
          const readyAt = second + warp.materialize
          assert.deepEqual(dispatchAt(Math.ceil(readyAt) - 1), [], 'the pending materialization holds its supply')
          call('CatalogClock', Math.ceil(readyAt))
          call('CatalogComplete', order.uid)
          call('CatalogCountArmy', 1, 0, 0)
          return { chargeAt: pulse, order, readyAt }
        }
        const first = release(pulseAt(completed))
        // Completed materialization is the conservative rearm point in this port scenario.
        const replacementPulse = pulseAt(first.readyAt)
        const lostAt = Math.min(Math.ceil(first.readyAt) + 10, Math.ceil(replacementPulse) - 1)
        assert.ok(lostAt >= Math.ceil(first.readyAt), 'the loss probe requires a completed defender before the next pulse')
        assert.equal(call('CatalogOrderFact', 2), 20 + recipe.supply)
        assert.deepEqual(dispatchAt(lostAt), [], 'the surviving defender keeps the position and its supply')
        call('CatalogLoseFood', recipe.supply)
        call('CatalogCountArmy', 0, 0, 0)
        assert.deepEqual(dispatchAt(lostAt), [], 'refunded supply alone does not create a player charge')
        const replacement = release(replacementPulse)
        assert.equal(call('CatalogOrderFact', 2), 20 + recipe.supply)
        return { product: recipe.product.id, fireModelled: !!fire, site: 'prepared local power and builder',
          budget: funds, supplier: { type: build.type.id, maker: build.builder.id, recipe: build.entry,
            prerequisitesSimulatedReady: build.make.requires, orderedAt: start, completed, cost: build.type.cost, afterConstruction, source,
            otherKnownSupplier: alternative?.type.id },
          first, lostAt, replacement, bankAfter: bank() }
      })
      return { race, graph, status: 'passed', runs }
    }
    const exerciseRememberedBudget = ([race, graph]: [string, unknown]) => {
      const facts: CatalogFacts = catalog[race]
      const row = fixedDefence.rows.find((candidate: { race: string }) => candidate.race === race)
      assert.deepEqual(row?.graph, graph)
      const construction = row.memoryRun ?? row.upgrade?.memoryRun
      if (construction?.second === undefined) {
        return { race, graph, status: 'unresolved', detail: 'No accepted defence order before the repeat contact' }
      }
      const { second, raidAt, nextSight, bankBefore: bank, bankAfter } = construction
      assert.ok(second < nextSight && raidAt < nextSight)
      const maker = facts.types.find(type => type.id === construction.maker)
      const make = maker?.makes[construction.entry ?? construction.foundationEntry]
      const foundation = make && facts.types[make.product]
      assert.ok(foundation && make?.kind === 'build' && foundation.id === (construction.origin ?? construction.product),
        'Remembered foundation must match the captured recipe')
      const upgradeCost: number[] | undefined = construction.morphSecond === undefined ? undefined : row.upgrade?.upgradeCost
      if (construction.morphSecond !== undefined) {
        assert.ok(upgradeCost?.length === 2 && construction.morphSecond < nextSight,
          'The upgrade must be paid before the same contact')
      }
      const paid = foundation.cost.map((amount, resource) => amount + (upgradeCost?.[resource] ?? 0))
      assert.deepEqual(bankAfter, paid.map((amount, resource) => bank[resource] - amount),
        'The static receipt must reconcile with the one opening bank')
      const support = new Set(facts.profile ? facts.profile.support?.map(index => facts.types[index]?.id) : stockRaceConfig[race]?.support)
      const options = trainingRecipes(facts, readyTech, true).flatMap(recipe => {
        if (!(recipe.product.combat!.hits & 2) || !(recipe.time > 0) || recipe.product.speed < 0.125 ||
            recipe.product.combat!.waterOnly || support.has(recipe.product.id) ||
            (recipe.warp && recipe.price.some((amount, resource) => amount > bankAfter[resource]))) return []
        return [{ recipe, fire: raidWeaponStats(recipe.product, air) }]
      }).sort((a, b) => a.recipe.time - b.recipe.time || (b.fire?.rate ?? 0) - (a.fire?.rate ?? 0))
      const rated = options.filter(({ fire }) => fire)
      const pool = rated.length ? rated : options
      const primary = pool[0]
      if (!primary) return { race, graph, status: 'unresolved', detail: 'No timed mobile air counter for the late contact' }
      const alternate = pool.find(({ recipe }) => recipe.product.id !== primary.recipe.product.id)
      const candidates = alternate ? [primary, alternate] : [primary]
      const recipes = candidates.map(({ recipe }) => recipe)
      const secondMaker = alternate?.recipe.maker ?? primary.recipe.maker
      const lanes = [primary.recipe.maker, secondMaker, primary.recipe.maker, secondMaker]
      const room = 4 * Math.max(...recipes.map(recipe => recipe.supply))
      const targetLife = Math.round(air.battle!.life + air.battle!.shields)
      const distance = Math.max(0, construction.start - (nextSight - raidAt) * air.speed)
      const runMode = (includeFoundation: boolean, grantCharges: boolean, poweredSpot: boolean) => {
        const producers = prepare(recipes, air, false, lanes)
        for (const [index, { recipe, fire }] of candidates.entries()) {
          if (fire) call('CatalogAirCombat', 80 + index, Math.round(fire.rate * 10), Math.round(fire.range * 10),
            Math.floor(recipe.product.speed * 1024))
          call('Fit', 1, index, 0)
        }
        for (const [uid] of producers.lanes.entries()) call('CatalogProducerX', uid, -4)
        call('CatalogThreatenedSite')
        call('CatalogLocalAirDeficit', true)
        call('CatalogAirContactX', Math.round(distance))
        call('CatalogAirTargetLife', targetLife)
        const available = includeFoundation ? bankAfter : bank
        call('OpeningBudget', available[0], available[1], 20, 20 + room)
        const warp = primary.recipe.warp
        if (warp && grantCharges) call('CatalogWarpFund', producers.warpPools.indexOf(warp.pool), warp.use)
        call('CatalogWarpSite', poweredSpot)
        const { orders, pending } = dispatchOrders(recipes, producers, [...available, room], nextSight)
        const totalPaid = paid.map((amount, resource) => (includeFoundation ? amount : 0) +
          orders.reduce((spent, order) => spent + (resource === 0 ? order.payment.minerals : order.payment.vespene), 0))
        assert.deepEqual(pending.slice(0, 2), totalPaid.map((amount, resource) => bank[resource] - amount))
        return { includeFoundation, second: nextSight, producers: producers.lanes.length, orders, totalPaid,
          bankAfter: pending.slice(0, 2), supplyRemaining: pending[2] }
      }
      const modes = [false, true].map(includeFoundation => runMode(includeFoundation, true, true))
      let warpControls
      if (recipes.every(recipe => recipe.warp)) {
        const empty = runMode(true, false, true)
        const unpowered = runMode(true, true, false)
        for (const control of [empty, unpowered]) {
          assert.deepEqual(control.orders, [])
          assert.deepEqual(control.bankAfter, bankAfter)
          assert.equal(control.supplyRemaining, room)
        }
        assert.equal(modes[1]!.orders.length, 1, 'one funded player charge must give exactly one warp-in across ready producers')
        warpControls = { empty, unpowered }
      }
      const groundOption = trainingRecipes(facts, readyTech).find(recipe => recipe.product.combat!.hits === 1 &&
        !recipe.product.combat!.waterOnly && recipe.time > 0 && !support.has(recipe.product.id))
      const prepOptions = groundOption ? [groundOption, ...recipes] : recipes
      const prepLanes = [groundOption?.maker ?? primary.recipe.maker, primary.recipe.maker,
        groundOption?.maker ?? primary.recipe.maker, secondMaker]
      const clockOffset = 100
      const prepareBeforeRepeat = (prepared: boolean, availableLanes: string[]) => {
        const producers = prepare(prepOptions, air!, false, availableLanes)
        const early = second + 1
        assert.ok(early < nextSight)
        call('CatalogOptionCount', prepOptions.length)
        for (const [index, recipe] of prepOptions.entries()) {
          const fire = raidWeaponStats(recipe.product, air!)
          call('CatalogAirCombat', 80 + index, Math.round((fire?.rate ?? 0) * 10), Math.round((fire?.range ?? 0) * 10),
            Math.floor(recipe.product.speed * 1024))
          call('Fit', 1, index, 0)
        }
        for (const [uid] of availableLanes.entries()) call('CatalogProducerX', uid, -4)
        call('CatalogNoCurrentIntelligence')
        const expiry = clockOffset + construction.memorySeconds
        if (prepared) call('CatalogRememberedSite', expiry, targetLife, true, true, construction.raiders ?? 0)
        call('OpeningBudget', bankAfter[0], bankAfter[1], 20, 20 + room)
        const warp = primary.recipe.warp
        if (warp) call('CatalogWarpFund', producers.warpPools.indexOf(warp.pool), warp.use)
        const dispatch = dispatchOrders(prepOptions, producers, [...bankAfter, room], clockOffset + early)
        const earlyOrders = dispatch.orders
        const preparedOrder = call('CatalogPreparedUntil') === expiry
        assert.ok(!preparedOrder || (prepared && ((earlyOrders[0]?.planeMask ?? 0) & 2) === 2),
          'the memory must commit an actual anti-air order first')
        return { preparedOrder, early, producers, earlyOrders, remaining: dispatch.pending }
      }
      const preparation = [false, true].map(prepared => {
        const { early, producers, earlyOrders, preparedOrder } = prepareBeforeRepeat(prepared, prepLanes)
        const have = prepOptions.map(() => 0)
        for (const order of earlyOrders) {
          const index = prepOptions.findIndex(recipe => recipe.entry === order.recipe && recipe.maker === order.maker)
          const recipe = prepOptions[index]!
          call('ConfirmCatalogTraining', order.uid)
          if (early + (recipe.warp?.materialize ?? recipe.time) <= nextSight) {
            call('CatalogComplete', order.uid)
            have[index]! += order.countOrdered
          }
        }
        call('CatalogCountArmy', have[0] ?? 0, have[1] ?? 0, have[2] ?? 0)
        call('CatalogNewContactTags')
        call('CatalogObserve', clockOffset + nextSight, 90, air!.combat!.hits, true, 3)
        call('CatalogThreatenedSite')
        call('CatalogLocalAirDeficit', true)
        call('CatalogAirContactX', Math.round(distance))
        call('CatalogAirTargetLife', targetLife)
        const used = call('CatalogOrderFact', 2)
        const remaining = [call('CatalogOrderFact', 0), call('CatalogOrderFact', 1), 20 + room - used]
        const late = dispatchOrders(prepOptions, producers, remaining, clockOffset + nextSight, used)
        const orders = [...earlyOrders, ...late.orders].map(order => ({ ...order, issuedAt: order.issuedAt - clockOffset }))
        const totalPaid = paid.map((amount, resource) => amount + orders
          .reduce((sum, order) => sum + (resource === 0 ? order.payment.minerals : order.payment.vespene), 0))
        assert.deepEqual(late.pending.slice(0, 2), totalPaid.map((amount, resource) => bank[resource] - amount))
        return { prepared, preparedOrder, includeFoundation: true, second: early, producers: prepLanes.length,
          earlyOrders: earlyOrders.length, orders, totalPaid, bankAfter: late.pending.slice(0, 2), supplyRemaining: late.pending[2] }
      })
      const takingGroundFire = raidWeaponStats(air, facts.types.find(type => type.dropOff && type.battle) ?? foundation)
      const stationaryFire = raidWeaponStats(foundation, air)
      let flankPreparation
      if (make.time > 0 && !make.carrier && takingGroundFire && stationaryFire && stationaryFire.range < takingGroundFire.range) {
        const early = prepareBeforeRepeat(true, [primary.recipe.maker, secondMaker])
        const orders = early.earlyOrders.map(order => ({ ...order, issuedAt: order.issuedAt - clockOffset }))
        flankPreparation = { prepared: true, preparedOrder: early.preparedOrder, producers: early.producers.lanes.length, orders,
          bankAfter: early.remaining.slice(0, 2) }
      }
      return { race, graph, status: 'passed', construction, bank, paid, room, distance,
        candidates: candidates.map(({ recipe, fire }) => ({ product: recipe.product.id, fireModelled: !!fire, warp: recipe.warp })),
        modes, warpControls, preparation, flankPreparation }
    }
    const exercise = ([race, graph]: [string, unknown]) => {
      const data: CatalogFacts = catalog[race]
      const ordinary = catalogueRecipes(data, false) ?? (readyTech ? catalogueRecipes(data, true) : undefined)
      // Separate prepared-charge experiment. Never grant four simultaneous
      // orders when the shared source can only store three.
      const charged = !ordinary && warpLifecycle && readyTech ? sharedChargePair(data) : undefined
      const pair = ordinary ?? charged?.pair
      if (!pair) return { race, graph, status: 'unresolved', detail: readyTech
        ? 'No supported ground and anti-air training pair even with prerequisites assumed ready'
        : 'No suitable open ground and anti-air training recipes in the reachable catalog' }
      const sameMaker = pair[0]!.maker === pair[1]!.maker
      const budget = [Math.max(...pair.map(option => option.price[0])), Math.max(...pair.map(option => option.price[1])),
        Math.max(...pair.map(option => option.supply))]
      const cases = [{ contact: ground, localAirDeficit: false }, { contact: air, localAirDeficit: true },
        { contact: air, localAirDeficit: false }]
      const dispatchRuns = !dispatch ? undefined : cases.map(({ contact, localAirDeficit }) => {
        const producers = prepare(pair, contact, true)
        if (charged) call('CatalogWarpFund', 0, charged.balance)
        call('CatalogLocalAirDeficit', localAirDeficit)
        const bank = budget.map(amount => amount * 4)
        const second = 100
        call('OpeningBudget', bank[0]!, bank[1]!, 20, 20 + bank[2]!)
        const { count, orders, pending } = dispatchOrders(pair, producers, bank, second)
        assert.ok(count >= 2, `${race}: several vacant producers must commit orders`)
        if (contact.combat!.flies) assert.ok(orders[0]!.planeMask & 2, `${race}: first order must answer air pressure`)
        const affordable = charged ? Math.min(4, Math.floor(charged.balance / pair[1]!.warp!.use)) : 4
        if (localAirDeficit && sameMaker) assert.ok(orders.slice(0, affordable).length === affordable &&
          orders.slice(0, affordable).every(order => order.planeMask & 2), `${race}: answer local air pressure within all budgets`)
        for (const { uid } of orders) call('ConfirmCatalogTraining', uid)
        // An unused lane may still afford a cheaper product. Verify its actual
        // debit against the remainder, with no income or queue completions.
        const next = dispatchOrders(pair, producers, pending, second + 1, 20 + bank[2]! - pending[2]!)
        const occupied = new Set(orders.map(order => order.uid))
        for (const order of next.orders) assert.ok(!occupied.has(order.uid), 'second dispatch reused a busy producer')
        for (const order of orders) {
          assert.equal(call('CatalogPendingCount', order.uid), order.countOrdered, 'a committed batch disappeared')
          assert.equal(call('libCCAI_port_TrainHas', order.uid, 80 + pair.findIndex(option => option.product.id === order.product)), 1)
        }
        return { contact: contact.id, airborne: contact.combat!.flies, localAirDeficit, second, producers: producers.lanes.length,
          budget: { minerals: bank[0], vespene: bank[1], supply: bank[2] },
          remaining: { minerals: pending[0], vespene: pending[1], supply: pending[2] }, orders, next }
      })
      const observations = [ground, air].map(contact => {
        prepare(pair, contact, false)
        if (charged) call('CatalogWarpFund', 0, charged.balance)
        call('OpeningBudget', budget[0]!, budget[1]!, 20, 20 + budget[2]!)
        const priority = call('CatalogCounter')
        const airWorth = call('CatalogOrderFact', 3)
        assert.equal(airWorth, contact.combat!.flies ? 3 * (contact.cost[0] + 2 * contact.cost[1]) : 0)
        assert.equal(priority, contact.combat!.flies ? (sameMaker ? 0 : 1) : -1, `${race}: ${contact.id} pressure`)
        const index = priority < 0 ? 0 : 1
        const chosen = pair[index]!
        const product = 80 + index
        const before = call('Accepted')
        if (contact.combat!.flies) {
          call('OpeningBudget', budget[0]!, budget[1]!, 20, 20 + chosen.supply - 1)
          assert.equal(call('CatalogCounter'), -1, `${race}: the complete counter order needs enough supply`)
          assert.equal(call('RequestUnit', product), 0, `${race}: reject the order before enough supply is available`)
          assert.equal(call('Accepted'), before)
          call('OpeningBudget', budget[0]!, budget[1]!, 20, 20 + budget[2]!)
          assert.equal(call('CatalogCounter'), priority, `${race}: restore the counter after supply becomes available`)
        }
        assert.equal(call('RequestUnit', product), 1, `${race}: issue training for ${chosen.product.id}`)
        const warp = charged && chosen.warp && { ability: chosen.warp.ability, command: chosen.warp.command,
          pool: chosen.warp.pool, materialize: chosen.warp.materialize, chargeBefore: charged.balance,
          chargeAfter: call('CatalogWarpStock', 0) }
        if (warp) assert.equal(warp.chargeAfter, warp.chargeBefore - chosen.warp!.use)
        const after = [0, 1, 2].map(field => call('CatalogOrderFact', field))
        assert.deepEqual(after, [budget[0]! - chosen.price[0], budget[1]! - chosen.price[1], 20 + chosen.supply])
        assert.equal(call('Accepted'), before + 1)
        assert.equal(call('OrderMaker'), priority < 0 ? 0 : priority, `${race}: order on the selected producer`)
        assert.equal(call('CatalogOrderFact', 4), product)
        assert.equal(call('CatalogOrderFact', 5), product)
        assert.equal(call('RequestUnit', product), 0, 'the queued unit must prevent a duplicate request')
        return { contact: contact.id, count: 3, airborne: contact.combat!.flies, airWorth, second: 100,
          maker: chosen.maker, product: chosen.product.id, recipe: chosen.entry, countOrdered: chosen.count,
          prerequisitesSimulatedReady: chosen.requires, ...(warp && { warp }),
          weaponTargetPlanes: chosen.product.combat!.hits, weapons: chosen.product.combat!.weapons,
          payment: { minerals: chosen.price[0], vespene: chosen.price[1], supply: chosen.supply },
          remaining: { minerals: after[0], vespene: after[1], supplyUsed: after[2] } }
      })
      return { race, graph, status: 'passed', readiness: charged ? 'prepared-charges' : pair.some(option => option.requires) ? 'prepared-tech' : 'open-recipes',
        ...(charged && { initialCharges: charged.balance, source: charged.source }),
        budget, observations, dispatchRuns }
    }
    const races = selectAirRaces(catalog.$catalog.races, raceFlags)
    const results = races.map(entry => {
      try {
        return exercise(entry)
      } catch (error) {
        const [race, graph] = entry
        return { race, graph, status: 'failed', detail: error instanceof Error ? error.message : String(error) }
      }
    })
    const sharedResults = fixedDefence && races.map(entry => {
      try {
        return exerciseShared(entry)
      } catch (error) {
        return { race: entry[0], graph: entry[1], status: 'failed', detail: error instanceof Error ? error.message : String(error) }
      }
    })
    const rememberedBudgetResults = fixedDefence?.rows.some((row: { memoryRun?: unknown; upgrade?: { memoryRun?: unknown } }) =>
      row.memoryRun || row.upgrade?.memoryRun) ? races.map(entry => {
        try {
          return exerciseRememberedBudget(entry)
        } catch (error) {
          return { race: entry[0], graph: entry[1], status: 'failed', detail: error instanceof Error ? error.message : String(error) }
        }
      }) : undefined
    const timingResults = dispatch && air?.battle && races.map(entry => {
      try {
        return exerciseAirTiming(entry)
      } catch (error) {
        return { race: entry[0], graph: entry[1], status: 'failed', detail: error instanceof Error ? error.message : String(error) }
      }
    })
    const lifecycleResults = lifecycle && air?.battle && races.map(entry => {
      try {
        return exerciseAirLifecycle(entry)
      } catch (error) {
        return { race: entry[0], graph: entry[1], status: 'failed', detail: error instanceof Error ? error.message : String(error) }
      }
    })
    const warpLifecycleResults = warpLifecycle && air?.battle && races.map(entry => {
      try {
        return exerciseWarpLifecycle(entry)
      } catch (error) {
        return { race: entry[0], graph: entry[1], status: 'failed', detail: error instanceof Error ? error.message : String(error) }
      }
    })
    // Exercise the same catalogue pair just short of the air order, then
    // after one mineral of income. No new recipe or additional lane.
    const priceResults = prices && races.map(([race, graph]) => {
      const recipes = trainingRecipes(catalog[race], readyTech)
      const groundOrder = recipes.find(o => o.product.combat!.hits === 1 && o.price[0]! > 0)
      const candidates = recipes.filter(o => (o.product.combat!.hits & 2) !== 0 &&
        groundOrder && o.price[0]! > groundOrder.price[0]!)
      if (!groundOrder || !candidates.length) return { race, graph, status: 'not-applicable' }
      const samples = candidates.map(counter => {
        const pair = [groundOrder, counter]
        const producers = prepare(pair, air, false)
        const bank = [counter.price[0]! - 1, Math.max(groundOrder.price[1]!, counter.price[1]!),
          Math.max(groundOrder.supply, counter.supply)]
        const used = 4 * groundOrder.supply
        call('CatalogCountArmy', 4, 0, 0)
        call('OpeningBudget', bank[0]!, bank[1]!, used, used + bank[2]!)
        const first = dispatchOrders(pair, producers, bank, 100, used)
        call('CatalogIncome', 1, 0)
        const left = [...first.pending]
        left[0]! += 1
        const next = dispatchOrders(pair, producers, left, 101, used + bank[2]! - left[2]!)
        // Replay the same shortfall after the last mineral site and
        // measured income are both gone. All other budgets are identical.
        const dryLanes = prepare(pair, air, false)
        call('CatalogCountArmy', 4, 0, 0)
        call('OpeningBudget', bank[0]!, bank[1]!, used, used + bank[2]!)
        call('CatalogMining', 0, 0)
        const dry = dispatchOrders(pair, dryLanes, bank, 100, used)
        const released = dry.count === 1 && dry.orders[0]?.product === groundOrder.product.id
        const protectedOrder = first.count === 0 && next.orders[0]?.product === counter.product.id
        return { ground: groundOrder.product.id, maker: counter.maker, entry: counter.entry,
          product: counter.product.id, bank, price: counter.price, count: counter.count,
          preparedTech: groundOrder.requires || counter.requires,
          before: first.orders, after: next.orders, protectedOrder, dry: dry.orders, released }
      })
      return { race, graph, status: samples.every(s => s.protectedOrder && s.released) ? 'passed' : 'failed', samples }
    })
    write(reportPath, JSON.stringify({ scenario: 'AirProduction',
      ...(priceResults && { priceResults }),
      scope: dispatch ? 'contact, first order and dispatch across ready producers' : 'contact and first training order', readyTech,
      factsSha256, sourceSha256: digest(source), runnerSha256: digest(read(new URL(import.meta.url))), kernelSha256: digest(kernelBytes),
      completeRoster: results.length === catalog.$catalog.activeFactionCount,
      ...(sharedResults && { staticSha256: digest(staticBytes!), sharedResults }),
      ...(rememberedBudgetResults && { rememberedBudgetResults }), ...(timingResults && { timingResults }),
      ...(lifecycleResults && { lifecycleResults }), ...(warpLifecycleResults && { warpLifecycleResults }),
      results }, null, 2) + '\n', { flag: 'wx' })
    console.log(results.map(({ race, status }) => `${race}: ${status}`).join(', '))
    if (priceResults) console.log('Air price boundaries', priceResults.map(r => [r.race, r.status, r.samples?.length ?? 0]))
    if (sharedResults) console.log('Shared static and mobile budget: ' + sharedResults.map(({ race, status }) => `${race}: ${status}`).join(', '))
    if (rememberedBudgetResults) console.log('Remembered defence and mobile budget: ' +
      rememberedBudgetResults.map(({ race, status }) => `${race}: ${status}`).join(', '))
    if (timingResults) console.log('Timing of local counters: ' + timingResults.map(({ race, status }) => `${race}: ${status}`).join(', '))
    if (lifecycleResults) console.log('Counter lifecycle: ' + lifecycleResults.map(({ race, status }) => `${race}: ${status}`).join(', '))
    if (warpLifecycleResults) console.log('Player-charged counter lifecycle: ' +
      warpLifecycleResults.map(({ race, status }) => `${race}: ${status}`).join(', '))
    if ([...results, ...(priceResults || []), ...(sharedResults ?? []), ...(rememberedBudgetResults ?? []), ...(timingResults || []),
      ...(lifecycleResults || []), ...(warpLifecycleResults || [])].some(({ status }) =>
        status !== 'passed' && status !== 'not-applicable')) process.exitCode = 1
    }
  }
} finally {
  kernel.dispose()
}

function trainingRecipes(facts: CatalogFacts, allowRequirements: boolean, allowWarp = false) {
  return facts.types.flatMap(maker => maker.makes.flatMap((make, entry) => {
    const product = facts.types[make.product]
    if (make.kind !== 'train' || (make.requires && !allowRequirements) || !product?.combat?.hits || product.combat.unresolved.length ||
        product.harvests || product.structure || product.food >= 0 || product.cost[0] <= 0) return []
    if (make.warp && (!allowWarp || make.warp.chargeInterval !== 0 || make.warp.cooldown !== 0)) return []
    const { batch, count } = make
    if (count > 1 && (!batch || count > 4 || batch.products.length !== count || batch.products.some(id => id !== make.product))) return []
    const price = product.cost.map((unitCost, resource) => (batch?.fee[resource] ?? 0) + (batch?.payUnitCost === false ? 0 : unitCost * count))
    return [{ maker: maker.id, product, entry, count, batch, price, supply: Math.ceil(-product.food * count),
      requires: make.requires, time: make.time, warp: make.warp }]
  })).sort((a, b) => a.price[0]! - b.price[0]! || a.price[1]! - b.price[1]! || a.product.id.localeCompare(b.product.id))
}

type TrainingRecipe = ReturnType<typeof trainingRecipes>[number]
function sharedChargePair(facts: CatalogFacts) {
  const recipes = trainingRecipes(facts, true, true).filter(r => r.warp)
  for (const type of facts.types) for (const source of type.warpSources ?? []) {
    const eligible = recipes.filter(r => r.warp!.pool === source.pool &&
      source.consumers.some(c => c.product === r.product.id))
    for (const ground of eligible) {
      if (ground.product.combat!.hits !== 1) continue
      const air = eligible.find(r => r.maker === ground.maker && r.warp!.ability === ground.warp!.ability &&
        r.warp!.use === ground.warp!.use && (r.product.combat!.hits & 2))
      if (!air) continue
      const balance = Math.min(source.cap, ground.warp!.max, air.warp!.max)
      if (balance >= 2 * air.warp!.use) return { pair: [ground, air], balance, source: type.id }
    }
  }
}

function catalogueRecipes(facts: CatalogFacts, allowRequirements: boolean) {
  const open = trainingRecipes(facts, allowRequirements)
  for (const ground of open) {
    if (ground.product.combat?.hits !== 1) continue
    const air = open.find(option => (option.product.combat!.hits & 2) !== 0)
    if (air) return [ground, air]
  }
  return undefined
}
