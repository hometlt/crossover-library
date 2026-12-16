// Compile the raid target selector and marching logic against a controllable map and port.
import assert from 'node:assert/strict'
import { readFileSync as read } from 'node:fs'
import { MODKIT_ROOT, modkit } from '../workspace.mjs'

const get = (name: string) => import(modkit(name))
const { captureGalaxyRuntimeSources } = await get('modkit-extensions-blizzard/starcraft2/modules/galaxy/services/runtime/boolean-projection.ts')
const { prepareAuthoredGalaxyProgram } = await get('modkit-extensions-blizzard/starcraft2/modules/runtime/services/galaxy-authored-profile.ts')
const { compileLuau } = await get('multiverse/runtime/compiler/index.ts')
const { SIGNED32_ARITHMETIC_LUAU_SOURCE } = await get('multiverse/runtime/compiler/signed-integer.ts')
const { encodeUvb } = await get('multiverse/specs/tools/uvb-binary.mjs')
const { verifiedScalarComposition } = await get('multiverse/runtime/test/verified-composition.ts')
const { compileVerifiedScalarBindings } = await get('multiverse/runtime/host/bindings.ts')
const { KernelBridge } = await get('multiverse/runtime/host/kernel.ts')
const { runtimeArtifactPaths } = await get('multiverse/runtime/tools/kernel-artifacts.ts')
const kernelBytes = read(runtimeArtifactPaths().wasm)
const registry = JSON.parse(read(`${MODKIT_ROOT}/multiverse/specs/runtime/intrinsics.v1.json`, 'utf8'))
const source = read(new URL('../tactics/Raids.galaxy', import.meta.url), 'utf8').replaceAll('\r\n', '\n')
const constants = source.match(/^const (?:int|fixed) libCCAI_rd_(?:Size|Min|UrgentMin|Fresh|Forget|HallBonus|IslandSite|Rest|ReturnTime|ReturnRadius|MoveRetries) = -?\d+(?:\.\d+)?;$/gmu)
assert.equal(constants?.length, 11, 'Missing raid constants')

const declarations = [
  ...constants,
  'const int libCCAI_MAKE_Train = 2;',
  'const int libCCAI_JOB_Away = 5;', 'const int libCCAI_JOB_None = 0;', 'const int c_orderQueueReplace = 1;',
  'native int FixedToInt(fixed value);', 'native fixed IntToFixed(int value);',
  'int libCCAI_rd_Q = 1;', 'int libCCAI_SiteCount;',
  ...['libCCAI_SiteOwner','libCCAI_EcoHome','libCCAI_rd_Site','libCCAI_rd_State','libCCAI_rd_Looker','libCCAI_rd_LookSite',
    'libCCAI_rd_PassageCount','libCCAI_rd_PassageNext','libCCAI_rd_Passages','libCCAI_KnownType','libCCAI_KnownCount',
    'libCCAI_rd_SiteAt','libCCAI_rd_DangerAt','libCCAI_rd_DangerWorth','libCCAI_rd_WindowUntil','libCCAI_rd_EmptyUntil',
    'libCCAI_rd_HoldSince','libCCAI_rd_FrontHolds','libCCAI_rd_ProgressAt','libCCAI_rd_FrontAborts','libCCAI_rd_WindowAborts',
    'libCCAI_rd_Since','libCCAI_rd_RestUntil','libCCAI_rd_Unit','libCCAI_rd_Member','libCCAI_rd_MoveFailures','libCCAI_RouteLink',
    'libCCAI_port_UnitOf','libCCAI_UnitJob'].map(name=>'int[256] '+name+';'),
  ...['libCCAI_SiteX','libCCAI_SiteY','libCCAI_ArmyAimX','libCCAI_ArmyAimY','libCCAI_ArmyEnemyX','libCCAI_ArmyEnemyY',
    'libCCAI_ArmyRallyX','libCCAI_ArmyRallyY','libCCAI_KnownX','libCCAI_KnownY','libCCAI_rd_X','libCCAI_rd_Y',
    'libCCAI_LinkX','libCCAI_LinkY','libCCAI_rd_AirX','libCCAI_rd_AirY'].map(name=>'fixed[256] '+name+';'),
  ...['libCCAI_rd_AirApproach','libCCAI_rd_SurpriseOff','libCCAI_rd_FrontPushed'].map(name=>'bool[16] '+name+';'),
  'bool[32] libCCAI_rd_Contact;', 'bool[32] libCCAI_rd_WindowRaid;', 'bool libCCAI_rd_NearOnly;',
  'bool[256] libCCAI_UnitAirGuard;',
  'int time;', 'int defenceAtB;', 'bool constrainGround;', 'bool threatAtA;', 'bool threatAtB;',
  'int moves;', 'int returnMoves;', 'int stops;', 'int attempts;',
  'int[16] orderGoal;', 'bool[16] hasOrder;', 'bool[16] rejectMove;', 'bool[16] blockedPath;', 'bool[16] tacticalBusy;', 'fixed[16] positionX;',
  'int libCCAI_port_Time() { return time; }',
  'fixed libCCAI_port_Distance(fixed x, fixed y, fixed tx, fixed ty) { if (tx > x) { return tx - x; } return x - tx; }',
  'int libCCAI_sk_Defence(int p, int s) { if (s == 3) { return defenceAtB; } return 0; }',
  'bool libCCAI_port_TypeDropOff(int type) { return type == 1; }',
  'bool libCCAI_port_TypeGathers(int type) { return false; }',
  'int libCCAI_port_TypeMakes(int type) { return 0; }',
  'int libCCAI_port_MakeKind(int type, int e) { return 0; }',
  'int libCCAI_port_MakeProduct(int type, int e) { return 0; }',
  'bool libCCAI_gf_DzNear(int p, fixed x, fixed y, fixed d) { return false; }',
  'int libCCAI_rd_FrontPassage(int p) { return 1; }',
  'int libCCAI_gf_AreaAt(fixed x, fixed y) { return FixedToInt(x); }',
  'int libCCAI_gf_RouteFindAvoiding(int from, int to, int f, int p, int caution, int avoid) {',
  '    libCCAI_RouteLink[1] = 1; libCCAI_RouteLink[2] = 2; return 3;',
  '}',
  'int RegionPlayableMap() { return 1; }',
  'bool RegionContainsPoint(int area, int pt) { return true; }',
  'int libCCAI_port_PathCost(fixed x, fixed y, fixed tx, fixed ty) {',
  '    if (constrainGround && ((tx == 60.0 && x == 40.0) || (tx == 75.0 && x == 0.0))) { return -1; }',
  '    return 5;',
  '}',
  'bool libCCAI_gf_KnownThreatLegClear(int p, fixed x, fixed y, fixed tx, fixed ty, int plane) {',
  '    return !(threatAtA && tx == 60.0) && !(threatAtB && (tx == 75.0 || tx == 55.0));',
  '}',
  'bool libCCAI_rd_MainPressure(int p) { return true; }',
  'int Point(fixed x, fixed y) { return FixedToInt(x); }',
  'int libCCAI_port_UnitBy(int id) { if (id < 1) { return 0; } return libCCAI_port_UnitOf[id]; }',
  'int UnitGetOwner(int u) { return 1; }',
  'bool libCCAI_rd_CanReach(int u, int goal) { return !blockedPath[u]; }',
  'fixed libCCAI_port_UnitX(int u) { return positionX[u]; }',
  'fixed libCCAI_port_UnitY(int u) { return 0.0; }',
  'int UnitOrderCount(int u) { if (hasOrder[u]) { return 1; } return 0; }',
  'bool libCCAI_port_TacticalBusy(int u, int fighter) { return tacticalBusy[u]; }',
  'int AbilityCommand(int id, int command) { return id; }',
  'int Order(int command) { return command; }',
  'bool UnitIssueOrder(int u, int command, int queue) { hasOrder[u] = false; stops += 1; return true; }',
  'bool libCCAI_port_KeepMove(int u, fixed x, fixed y) {',
  '    int goal;',
  '    goal = FixedToInt(x);',
  '    if (hasOrder[u] && orderGoal[u] == goal) { return true; }',
  '    attempts += 1;',
  '    if (rejectMove[u]) { return false; }',
  '    orderGoal[u] = goal; hasOrder[u] = true;',
  '    if (goal == 0) { returnMoves += 1; } else { moves += 1; }',
  '    return true;',
  '}',
].join('\n')
const fixture = [
  'void sim_Group(bool supporting, int size) {',
  '    int i;',
  '    int u;',
  '    libCCAI_rd_Q = 1;',
  '    if (supporting) { libCCAI_rd_Q = 17; }',
  '    libCCAI_rd_State[libCCAI_rd_Q] = 1;',
  '    libCCAI_rd_Site[libCCAI_rd_Q] = 2;',
  '    libCCAI_rd_X[libCCAI_rd_Q] = 60.0;',
  '    libCCAI_rd_WindowRaid[libCCAI_rd_Q] = true;',
  '    libCCAI_rd_Contact[libCCAI_rd_Q] = false;',
  '    libCCAI_rd_PassageCount[1] = 0; libCCAI_rd_PassageNext[1] = 0;',
  '    libCCAI_rd_HoldSince[1] = 0; libCCAI_rd_FrontPushed[1] = false;',
  '    if (supporting) { libCCAI_rd_PassageCount[1] = 1; libCCAI_rd_Passages[32] = 1; libCCAI_LinkX[1] = 60.0; }',
  '    for (i = 0; i < libCCAI_rd_Size; i += 1) {',
  '        libCCAI_rd_ReleaseSlot(libCCAI_rd_Q * 8 + i);',
  '        if (i >= size) { continue; }',
  '        u = i + 3;',
  '        libCCAI_port_UnitOf[u] = u;',
  '        positionX[u] = 40.0; rejectMove[u] = false; blockedPath[u] = false; tacticalBusy[u] = false;',
  '        orderGoal[u] = -1; hasOrder[u] = false;',
  '        libCCAI_rd_AssignSlot(libCCAI_rd_Q * 8 + i, u);',
  '    }',
  '}',
  'void sim_Reset(int size) {',
  '    int i;',
  '    libCCAI_SiteCount = size;',
  '    libCCAI_ArmyEnemyX[1] = 100.0; libCCAI_ArmyAimX[1] = 100.0; libCCAI_ArmyRallyX[1] = 0.0;',
  '    libCCAI_EcoHome[1] = 1; libCCAI_SiteOwner[0] = 2;',
  '    libCCAI_SiteX[1] = 100.0; libCCAI_SiteX[2] = 60.0; libCCAI_SiteX[3] = 75.0;',
  '    libCCAI_KnownCount[1] = 3;',
  '    for (i = 1; i <= 3; i += 1) {',
  '        libCCAI_KnownType[63 + i] = 1; libCCAI_KnownX[63 + i] = libCCAI_SiteX[i];',
  '        libCCAI_rd_WindowUntil[64 + i] = 0; libCCAI_rd_EmptyUntil[64 + i] = 0;',
  '    }',
  '    libCCAI_rd_X[1] = 27.0; libCCAI_rd_Y[1] = 0.0;',
  '    libCCAI_rd_Site[1] = -1; libCCAI_rd_State[17] = 0; libCCAI_rd_Site[17] = -1;',
  '    libCCAI_rd_SurpriseOff[1] = false; libCCAI_rd_Looker[1] = 0; libCCAI_rd_NearOnly = false;',
  '    time = 500; defenceAtB = 4000; constrainGround = false; threatAtA = false; threatAtB = false;',
  '    moves = 0; stops = 0; attempts = 0; returnMoves = 0;',
  '    libCCAI_rd_WindowAborts[1] = 0; libCCAI_rd_FrontAborts[1] = 0;',
  '    libCCAI_rd_AirApproach[1] = false;',
  '    sim_Group(false, 1);',
  '    libCCAI_rd_Site[1] = -1; libCCAI_rd_X[1] = 27.0;',
  '}',
  'void sim_Scout(int site) { libCCAI_rd_Looker[1] = 2; libCCAI_rd_LookSite[1] = site; }',
  'void sim_OtherParty(int site) { libCCAI_rd_State[17] = 1; libCCAI_rd_Site[17] = site; }',
  'void sim_Open(int site, int until) { libCCAI_rd_WindowUntil[64 + site] = until; }',
  'void sim_Cooled(int site, int until) { libCCAI_rd_EmptyUntil[64 + site] = until; }',
  'void sim_NoSurprise() { libCCAI_rd_SurpriseOff[1] = true; }',
  'void sim_GroundRoutes() { constrainGround = true; }',
  'void sim_AirThreat(bool a, bool b) { threatAtA = a; threatAtB = b; }',
  'void sim_SetSite(int site) { libCCAI_rd_Site[1] = site; libCCAI_rd_X[1] = libCCAI_SiteX[site]; }',
  'int sim_X() { return FixedToInt(libCCAI_rd_X[1]); }',
  'int sim_Moves() { return moves; }',
  'int sim_Aborted() { return libCCAI_rd_WindowAborts[1]; }',
  'int sim_FrontAborted() { return libCCAI_rd_FrontAborts[1]; }',
  'int sim_Stopped() { return stops; }',
  'int sim_Attempts() { return attempts; }',
  'int sim_ReturnMoves() { return returnMoves; }',
  'int sim_OrderGoal(int uid) { return orderGoal[uid]; }',
  'int sim_Job(int uid) { return libCCAI_UnitJob[uid]; }',
  'int sim_State() { return libCCAI_rd_State[libCCAI_rd_Q]; }',
  'void sim_Stale(int uid) { hasOrder[uid] = true; orderGoal[uid] = 80; }',
  'void sim_Refuse(int uid, bool value) { rejectMove[uid] = value; }',
  'void sim_PathBlocked(int uid) { blockedPath[uid] = true; }',
  'bool sim_Approach(bool flying) {',
  '    libCCAI_LinkX[1] = 50.0; libCCAI_LinkX[2] = 55.0;',
  '    return libCCAI_rd_PlanApproach(1, true, flying, 1, 40.0, 0.0, 60.0, 0.0);',
  '}',
  'int sim_SavedLegs() { return libCCAI_rd_PassageCount[1]; }',
  'void sim_Tactical(int uid, bool busy) { tacticalBusy[uid] = busy; }',
  'void sim_BeginReturn(int now) { libCCAI_rd_State[libCCAI_rd_Q] = 3; libCCAI_rd_Since[libCCAI_rd_Q] = now; }',
  'void sim_Return(int now) { libCCAI_rd_Return(1, now); }',
].join('\n')
function extract(text: string, name: string) {
  const pattern = new RegExp('^(?:int|void|bool) libCCAI_rd_'+name+'\\([^\\n]*\\) \\{[\\s\\S]+?^\\}', 'mu')
  const match = text.match(pattern)
  assert.ok(match, name)
  return match[0]
}
async function compile() {
  const parts = ['AssignSlot', 'MemberId', 'ReleaseSlot', 'Release', 'RejoinSlot', 'MoveMember', 'Return',
    'AbortApproach', 'PlanApproach', 'TargetFrom', 'March'].map(name => extract(source, name)).join('\n')
    .replace(/\b(?:point|unit)\b/gu, 'int').replace(/\bnull\b/gu, '0').replace('"stop"', '1')
  const select = 'int sim_Target(bool strike, bool ground, bool flying, bool support, int here, int exclude) {' +
    ' return libCCAI_rd_TargetFrom(1, strike, ground, flying, support, IntToFixed(here), 0.0, exclude); }'
  const march = 'void sim_March(bool ground, bool start, int now) { libCCAI_rd_March(1, false, !ground, start, 40.0, 0.0, now); }'
  const flank = 'void sim_Flank(bool start, int now) { libCCAI_rd_March(1, true, false, start, 40.0, 0.0, now); }'
  const mixedFlank = 'void sim_MixedFlank(bool start, int now) { libCCAI_rd_March(1, true, true, start, 40.0, 0.0, now); }'
  const text = [declarations, parts, fixture, select, march, flank, mixedFlank].join('\n')
  const fileName = 'raid.galaxy'
  const input = captureGalaxyRuntimeSources([{ fileName, includeNames: ['raid'], text }], { root: fileName, prelude: [] })
  if (input.state !== 'admitted') throw new Error(JSON.stringify(input))
  const profile = prepareAuthoredGalaxyProgram({
    captured: input.value,
    namespace: 'ai.raid.target',
    integerLibrary: SIGNED32_ARITHMETIC_LUAU_SOURCE,
    typeOwner: { packageId: 'sample/world', path: 'pure.uvb' },
    natives: {
      FixedToInt: { name: 'probeFixedToInt', parameters: ['fixed64'], returns: 'i64' },
      IntToFixed: { name: 'probeIntToFixed', parameters: ['i64'], returns: 'fixed64' },
    },
    standIns: [
      'function probeFixedToInt(v:fixed64):i64 return mv.math.fixedToI64(v) end',
      'function probeIntToFixed(v:i64):fixed64 return mv.math.i64ToFixed(v) end',
    ].join('\n'),
  })
  if (profile.state !== 'prepared') throw new Error(JSON.stringify(profile.refusals))
  const module = compileLuau(profile.luau, { ...profile.compile, file: 'raid.luau' })
  const authored = { bytes: encodeUvb(module), requires: module.requires.intrinsics,
    registry, granted: ['read', 'mutate', 'control'] }
  const { receipt } = await verifiedScalarComposition(true, false, authored, true, profile.scenario)
  const binding = await compileVerifiedScalarBindings(receipt, { playerAddresses: ['sample/player/one'] })
  const kernel = await KernelBridge.instantiate(kernelBytes)
  kernel.initialize(binding.bytes, 7n, { entities: 16, events: 64, streams: 10, snapshotBytes: 1 << 20, ticksPerCall: 1000n })
  return (name: string, ...args: (number | boolean)[]) => {
    const values = args.map(value => typeof value === 'boolean' ? value : BigInt(value))
    return Number(kernel.execute(profile.entrypoint('sim_' + name), values, 2_000_000))
  }
}

const call = await compile()
const select = (strike = true, ground = false, support = false, x = 40, skip = -1, flying = !ground) =>
  call('Target', strike, ground, flying, support, x, skip)
call('Reset', 3)
assert.equal(select(true, false, false, 40, 2), -1, 'do not immediately select the site just cleared')
assert.equal(call('X'), 27, 'a failed retarget preserves the assigned target point')
call('Reset', 4)
call('GroundRoutes')
assert.equal(select(true, true), 3, 'walkability comes from the detachment')
call('Reset', 3)
call('Scout', 2)
assert.equal(select(false), -1, 'two lookouts do not claim a site')
assert.equal(select(), 2, 'a lookout can still pass its contact to a nearby strike')
call('Reset', 4)
call('AirThreat', true, false)
assert.equal(select(), 3, 'known static air defence rejects an independent raid route')
call('SetSite', 2)
call('March', false, true, 501)
assert.equal(call('Aborted'), 1, 'remembered air defence stops a raid en route')
assert.equal(call('Moves'), 0)

call('Reset', 3)
call('SetSite', 2)
call('March', false, true, 500)
assert.equal(call('Moves'), 1)
call('AirThreat', true, false)
call('March', false, false, 502)
assert.equal(call('Aborted'), 0)
call('March', false, false, 504)
assert.equal(call('Aborted'), 1, 'an already moving air raid checks newly discovered static fire')
assert.equal(call('Moves'), 1)

call('Reset', 2)
call('Open', 1, 525)
assert.equal(select(), 1, 'independent attack can exploit an opening at the enemy start')
assert.equal(select(true, false, true), -1, 'support remains on a separate front')
call('NoSurprise')
assert.equal(select(), -1, 'disabling surprise closes the main-base exception')
call('Reset', 3)
call('Cooled', 2, 520)
assert.equal(select(), -1, 'recently cleared sites wait before becoming eligible')
call('Open', 2, 525)
assert.equal(select(), 2, 'fresh intelligence overrides the wait')
call('OtherParty', 2)
assert.equal(select(), -1, 'two fighting detachments do not share one objective')
call('Reset', 3)
call('SetSite', 2)
call('AirThreat', true, false)
call('March', true, true, 501)
assert.equal(call('Aborted'), 0, 'ground detachment does not respond to air-only defences')
assert.equal(call('Moves'), 1)

call('Reset', 4)
call('AirThreat', true, false)
assert.equal(select(true, true), 2, 'ground raid can choose the site defended only against air')
assert.equal(select(true, true, false, 40, -1, true), 3, 'mixed raid selects an alternative safe for aircraft')
call('Group', true, 3)
call('AirThreat', false, true)
assert.equal(call('Approach', true), 0, 'mixed flank rejects a defended intermediate waypoint')
assert.equal(call('SavedLegs'), 1, 'a rejected route does not replace the previously saved approach')
call('AirThreat', true, false)
assert.equal(call('Approach', true), 0, 'mixed flank also checks the final leg after the last waypoint')
assert.equal(call('Approach', false), 1, 'ground-only flank can use the same route')
assert.equal(call('SavedLegs'), 2)
call('AirThreat', false, false)
assert.equal(call('Approach', true), 1, 'mixed flank accepts the route once the air threat has cleared')

call('Reset', 3)
call('Group', true, 3)
call('MixedFlank', true, 500)
assert.equal(call('Moves'), 3)
call('AirThreat', true, false)
call('MixedFlank', false, 502)
assert.equal(call('FrontAborted'), 0, 'the new threat is evaluated on the next periodic check')
call('MixedFlank', false, 504)
assert.equal(call('FrontAborted'), 1, 'a new air-only defence recalls a mixed flank on a ground waypoint')
assert.equal(call('ReturnMoves'), 3)

call('Reset', 3)
call('Group', true, 4)
call('Stale', 3)
call('Refuse', 3, true)
call('Flank', true, 500)
assert.equal(call('Moves'), 3, 'healthy members take the waypoint')
call('Flank', false, 501)
assert.equal(call('Moves'), 3, 'retain matching moves while retrying the stale order')
assert.equal(call('Attempts'), 5)
assert.equal(call('Job', 3), 5)
call('Flank', false, 502)
assert.equal(call('Job', 3), 0, 'return the rejecting unit to the army')
assert.equal(call('Stopped'), 1, 'clear its stale raid order')
assert.equal(call('State'), 1, 'three healthy members can finish the flank')
assert.equal(call('FrontAborted'), 0)

call('Reset', 3)
call('Group', true, 4)
call('PathBlocked', 3)
call('Flank', true, 501)
assert.equal(call('Job', 3), 0, 'send the stranded unit to army path recovery')
assert.equal(call('Moves'), 3)
assert.equal(call('State'), 1)

call('Reset', 3)
call('Group', true, 3)
call('Stale', 3)
call('Refuse', 3, true)
call('Flank', true, 500)
call('Flank', false, 501)
call('Flank', false, 502)
assert.equal(call('State'), 3, 'end the flank if too few members can continue')
assert.equal(call('FrontAborted'), 1)
assert.equal(call('ReturnMoves'), 2)

call('Reset', 3)
call('Stale', 3)
call('Refuse', 3, true)
call('BeginReturn', 500)
call('Return', 500)
call('Return', 501)
assert.equal(call('Job', 3), 5, 'allow a transient refusal of the rally order')
call('Return', 502)
assert.equal(call('Job', 3), 0)
assert.equal(call('State'), 0)
assert.equal(call('Stopped'), 1)

call('Reset', 3)
call('Stale', 3)
call('BeginReturn', 500)
call('Return', 560)
assert.equal(call('Job', 3), 0, 'release members that exceed the return window')
assert.equal(call('Stopped'), 1)
assert.equal(call('ReturnMoves'), 0)

call('Reset', 3)
call('Stale', 3)
call('SetSite', 2)
call('March', true, false, 502)
assert.equal(call('OrderGoal', 3), 60, 'replace a stale order even off the waypoint tick')
assert.equal(call('Moves'), 1)
call('Reset', 4)
call('Group', false, 3)
call('Stale', 3)
call('Refuse', 3, true)
call('March', true, true, 500)
call('March', true, false, 501)
call('Refuse', 3, false)
call('March', true, false, 502)
assert.equal(call('OrderGoal', 3), 60)
call('Refuse', 3, true)
call('SetSite', 3)
call('March', true, true, 503)
assert.equal(call('Job', 3), 5, 'a successful retry resets the refusal count for later legs')
assert.equal(call('State'), 1)

call('Reset', 3)
call('Stale', 3)
call('SetSite', 2)
call('Tactical', 3, true)
for (let now = 500; now < 504; now += 1) call('March', true, now === 500, now)
assert.equal(call('Attempts'), 0, 'let a tracked tactical command finish before issuing movement')
assert.equal(call('Job', 3), 5)
call('Tactical', 3, false)
call('March', true, false, 504)
assert.equal(call('OrderGoal', 3), 60)
assert.equal(call('Moves'), 1)

call('Reset', 3)
call('Stale', 3)
call('Tactical', 3, true)
call('BeginReturn', 500)
call('Return', 560)
assert.equal(call('Job', 3), 0, 'a timed-out group releases its fighter')
assert.equal(call('Stopped'), 0, 'rejoining must not cancel a tracked tactical command')
console.log('Raid targeting, approach, rejected orders and return checks passed')

