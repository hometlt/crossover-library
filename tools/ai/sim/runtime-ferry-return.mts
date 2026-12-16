// Project the ferry cancellation and recovery routines to WASM with a mocked engine.
// The fixture keeps transport membership, passenger state and ground pathing independent.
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
const ferry = read(new URL('../tactics/Ferry.galaxy', import.meta.url), 'utf8').replaceAll('\r\n', '\n')
const drops = read(new URL('../tactics/Drops.galaxy', import.meta.url), 'utf8').replaceAll('\r\n', '\n')
const routines = ['dr_Aboard', 'fy_Mark', 'fy_Release', 'fy_MissingCargo', 'fy_Abort', 'fy_AtReturnSite', 'fy_Return']
const timing = ferry.match(/^const int libCCAI_fy_(?:CargoGrace|RetryPeriod) = \d+;$/gmu)
assert.equal(timing?.length, 2, 'Missing ferry timing constants')

function extract(source: string, name: string) {
  const declaration = new RegExp('^(?:bool|void|int) libCCAI_' + name + '\\([^\\n]*\\) \\{', 'mu').exec(source)
  assert.ok(declaration, 'Missing Galaxy function: ' + name)
  const lineEnd = source.indexOf('\n', declaration.index)
  if (source.slice(declaration.index, lineEnd).endsWith('}')) return source.slice(declaration.index, lineEnd)
  const next = source.indexOf('\n}', declaration.index)
  return source.slice(declaration.index, next + 2)
}
const stub = [
 'const int c_unitStateInsideTransport = 1;', 'const int c_unitCargoUnitCount = 1;', 'const int c_orderQueueReplace = 0;',
 ...timing!,
 'const int libCCAI_JOB_Away = 3;', 'const int libCCAI_JOB_None = 0;',
 'int[16] libCCAI_port_UnitOf;','int[16] libCCAI_UnitJob;', 'int[16] libCCAI_EcoLookUnit;',
 ...['TransportUnit', 'Passenger', 'Ship', 'Destination', 'Worker', 'ReturnSpot', 'Seen', 'Turn', 'State',
   'CargoLost', 'RetryAt', 'Aborts', 'Since', 'ActAt', 'Log', 'PickupX', 'PickupY', 'Recovered']
   .map(id => 'int[16] libCCAI_fy_' + id + ';'),
 'bool[16] libCCAI_ArmyRallySet;','int[16] libCCAI_ArmyRallyX;', 'int[16] libCCAI_ArmyRallyY;',
 'int libCCAI_fy_SpotX;', 'int libCCAI_fy_SpotY;',
 'int owner;', 'bool alive;', 'int location;', 'bool road;', 'int carrier;', 'bool inside;', 'bool roster;',
 'int stops;', 'int advances;',
 'bool UnitTestState(int u, int kind) { return inside; }',
 'int UnitCargoValue(int u, int kind) { if (roster) { return 1; } return 0; }',
 'int UnitCargoGroup(int u) { return u; }',
 'bool UnitGroupHasUnit(int group, int u) { return roster; }',
 'int UnitTransport(int u) { return carrier; }',
 'bool UnitIsAlive(int u) { return alive; }',
 'int UnitGetOwner(int u) { return owner; }',
 'int libCCAI_port_UnitBy(int uid) { return libCCAI_port_UnitOf[uid]; }',
 'int UnitGetPosition(int u) { return location; }',
 'int Point(int x, int y) { return x; }',
 'int DistanceBetweenPoints(int a, int b) { if (a > b) { return a - b; } return b - a; }',
 'bool libCCAI_dr_SameLandingGround(int a, int b) { return road; }',
 'int AbilityCommand(string name, int i) { return 1; }',
 'int Order(int o) { return o; }',
 'bool UnitIssueOrder(int u, int o, int queue) { stops += 1; return true; }',
 'int libCCAI_fy_ReturnTarget(int p, int ship, int now) { return 200; }',
 'bool libCCAI_fy_Advance(int p, int ship, string abil, int at, int waypoint) { advances += 1; return true; }',
].join('\n')
const steps = [
 'void sim_Init(int state, int seen) {',
 '  libCCAI_fy_State[1] = state; libCCAI_fy_Seen[1] = seen;',
 '  libCCAI_fy_Ship[1] = 1; libCCAI_fy_Worker[1] = 2; libCCAI_fy_Passenger[1] = 77; libCCAI_fy_TransportUnit[1] = 41;',
 '  libCCAI_port_UnitOf[0] = 41; libCCAI_port_UnitOf[1] = 77; libCCAI_UnitJob[0] = 3; libCCAI_UnitJob[1] = 3;',
 '  libCCAI_fy_PickupX[1] = 100; libCCAI_fy_SpotX = 200; libCCAI_fy_ReturnSpot[1] = 0;',
 '  libCCAI_fy_Aborts[1] = 0; libCCAI_fy_Recovered[1] = 0; libCCAI_fy_CargoLost[1] = 0;',
 '  owner = 1; alive = true; location = 100; road = true; carrier = 0; inside = false; roster = false; stops = 0; advances = 0;',
 '}',
 'void sim_Load(int c, bool i, bool r) { carrier = c; inside = i; roster = r; }',
 'void sim_SetAlive(bool value) { alive = value; }',
 'void sim_Position(int at, bool reachable) { location = at; road = reachable; }',
 'void sim_Identity(int current, int owns) { libCCAI_port_UnitOf[1] = current; owner = owns; }',
 'void sim_Abort(int now) { libCCAI_fy_Abort(1, 41, 77, now); }',
 'void sim_Return(int now) { libCCAI_fy_Return(1, 41, 77, "transport", now); }',
 'int sim_Jobs() { return 10 * libCCAI_UnitJob[0] + libCCAI_UnitJob[1]; }',
 'int sim_State() { return libCCAI_fy_State[1]; }',
 'int sim_Seen() { return libCCAI_fy_Seen[1]; }',
 'int sim_Aborts() { return libCCAI_fy_Aborts[1]; }',
 'int sim_Stops() { return stops; }',
 'int sim_Advances() { return advances; }',
 'int sim_Recovered() { return libCCAI_fy_Recovered[1]; }',
 'int sim_Lost() { return libCCAI_fy_CargoLost[1]; }',
].join('\n')
const registry = JSON.parse(read(`${MODKIT_ROOT}/multiverse/specs/runtime/intrinsics.v1.json`, 'utf8'))
const wasm = read(runtimeArtifactPaths().wasm)
// These probes represent native handles with scalar IDs and distances with whole tiles.
const scalar = (text: string) => text.replace(/\b(?:unit|unitgroup|point|order|fixed)\b/gu, 'int')
  .replace(/\bnull\b/gu, '0').replace(/\b12\.0\b/gu, '12')
async function run(text: string, name: string) {
  const project = { root: name + '.galaxy', prelude: [] }
  const capture = captureGalaxyRuntimeSources([{ fileName: project.root, includeNames: [name], text }], project)
  if (capture.state !== 'admitted') throw new Error(JSON.stringify(capture))
  const program = prepareAuthoredGalaxyProgram({ captured: capture.value, namespace: 'ai.' + name + '.probe',
    integerLibrary: SIGNED32_ARITHMETIC_LUAU_SOURCE, typeOwner: { packageId: 'sample/world', path: 'pure.uvb' } })
  if (program.state !== 'prepared') throw new Error(JSON.stringify(program.refusals))
  const module = compileLuau(program.luau, { ...program.compile, file: name + '.luau' })
  const authored = { bytes: encodeUvb(module), requires: module.requires.intrinsics,
    registry, granted: ['read', 'mutate', 'control'] }
  const { receipt } = await verifiedScalarComposition(true, false, authored, true, program.scenario)
  const binding = await compileVerifiedScalarBindings(receipt, { playerAddresses: ['sample/player/one'] })
  const kernel = await KernelBridge.instantiate(wasm)
  kernel.initialize(binding.bytes, 7n, { entities: 16, events: 64, streams: 10, snapshotBytes: 1 << 20, ticksPerCall: 1000n })
  const call = (name: string, ...args: (number | boolean)[]) => {
    const values = args.map(value => typeof value === 'boolean' ? value : BigInt(value))
    return kernel.execute(program.entrypoint('sim_' + name), values, 2_000_000)
  }
  const eq = (names: string, expected: number[]) => {
    assert.deepEqual(names.split(' ').map(name => Number(call(name))), expected, names)
  }
  return { call, eq }
}
const ferryRoutines = routines.map(name => extract(name === 'dr_Aboard' ? drops : ferry, name)).join('\n')
const { call, eq } = await run([stub, scalar(ferryRoutines), steps].join('\n'), 'ferry')
for (const state of [2, 3]) {
  call('Init', state, 0)
  call('Abort', 50)
  eq('State Jobs Stops Aborts', [5, 33, 0, 1])
  call('Return', 51)
  call('Return', 51)
  eq('State Jobs Seen Recovered Lost', [5, 33, 51, 0, 0])
  call('Return', 52)
  eq('State Jobs Recovered Lost', [0, 0, 1, 0])
}
call('Init', 2, 0)
call('Abort', 50)
call('Return', 51)
call('Load', 0, true, true)
call('Return', 52)
eq('State Jobs Seen Advances Recovered', [5, 33, 0, 1, 0])
call('Load', 0, false, false)
call('Position', 200, true)
call('Return', 53)
eq('State Seen Recovered', [5, 53, 0])
call('Return', 54)
eq('State Jobs Recovered', [0, 0, 1])
for (const scenario of ['disconnected', 'reused', 'captured', 'missing', 'dead', 'other-carrier']) {
  call('Init', 3, 0)
  call('Abort', 50)
  if (scenario === 'disconnected') call('Position', 100, false)
  if (scenario === 'reused') call('Identity', 78, 1)
  if (scenario === 'captured') call('Identity', 77, 2)
  if (scenario === 'missing') call('Position', 0, true)
  if (scenario === 'dead') call('SetAlive', false)
  if (scenario === 'other-carrier') call('Load', 42, true, false)
  call('Return', 51)
  call('Return', 52)
  eq('State Jobs Recovered Lost', [5, 33, 0, 0])
  call('Return', 54)
  eq('State Jobs Recovered Lost', [0, scenario === 'reused' ? 3 : 0, 0, 1])
}
call('Init', 1, 0)
call('Abort', 50)
eq('State Jobs Stops', [0, 0, 1])
for (const observed of [false, true]) {
  call('Init', 1, observed ? 49 : 0)
  if (!observed) call('Load', 0, true, false)
  call('Abort', 50)
  eq('State Jobs Stops', [5, 33, 0])
}
console.log('Ferry cancellation and recovery checks passed')

const dropTiming = drops.match(/^const int libCCAI_dr_(?:UnloadRetry|LandingStall|LandingLimit|LoadConfirm|Danger) = \d+;$/gmu)
assert.equal(dropTiming?.length, 5)
const dropInputs = [
  ...dropTiming!,
  'const int c_unitStateInsideTransport = 1;', 'const int c_unitCargoUnitCount = 1;', 'const int c_orderQueueReplace = 0;',
  'const int libCCAI_JOB_Away = 3;', 'const int libCCAI_JOB_None = 0;',
  ...['State', 'Since', 'Site', 'UnloadCargo', 'UnloadAt', 'LandingProgressAt', 'EmptyAt', 'MinCargo', 'ConfirmedLandings',
    'AirAborts', 'Cargo', 'Passenger', 'AboardAt', 'DepartedWith', 'CargoGapAt'].map(name => 'int[32] libCCAI_dr_' + name + ';'),
  'bool[16] libCCAI_dr_Landed;', 'int[128] libCCAI_rd_SiteAt;',
  'int[32] libCCAI_port_UnitOf;', 'int[32] libCCAI_UnitJob;',
  'int[32] owner;', 'int[32] position;', 'int[32] transport;', 'bool[32] inside;', 'bool[32] alive;', 'bool[32] roster;',
  'bool landingOpen;', 'bool airThreat;', 'bool allowUnload;', 'bool evaded;',
  'int otherCliff;', 'int rawCargo;', 'int unloadAttempts;', 'int backCalls;',
  'int MaxI(int a, int b) { if (a > b) { return a; } return b; }',
  'int UnitGetOwner(int unitId) { return owner[unitId]; }',
  'bool UnitIsAlive(int unitId) { return alive[unitId]; }',
  'int UnitGetPosition(int unitId) { return position[unitId]; }',
  'int UnitTransport(int unitId) { return transport[unitId]; }',
  'bool UnitTestState(int unitId, int flag) { return inside[unitId]; }',
  'int libCCAI_port_UnitBy(int uid) { return libCCAI_port_UnitOf[uid]; }',
  'int UnitCargoValue(int ship, int flag) { return rawCargo; }',
  'int UnitCargoGroup(int ship) { return ship; }',
  'bool UnitGroupHasUnit(int group, int unitId) { return roster[unitId]; }',
  'int DistanceBetweenPoints(int a, int b) { if (a > b) { return a - b; } return b - a; }',
  'bool libCCAI_dr_SameLandingGround(int at, int landing) { return at != otherCliff; }',
  'bool libCCAI_dr_LandingOpen(int ship, int landing, bool flying) { return landingOpen; }',
  'bool libCCAI_dr_AirThreatNear(int p, int ship, int landing) { return airThreat; }',
  'bool libCCAI_dr_Unload(int ship, string abil, int at) { unloadAttempts += 1; return allowUnload; }',
  'void libCCAI_dr_Back(int p, int foe, int ship, string abil, bool evade) {',
  '    libCCAI_dr_State[p] = 4; backCalls += 1; evaded = evade;',
  '}',
  'bool libCCAI_rd_CanReach(int unitId, int rally) { return true; }',
  'bool libCCAI_port_OrderMove(int uid, int x, int y) { return true; }',
  'int PointGetX(int at) { return at; }',
  'int PointGetY(int at) { return 0; }',
  'int UnitOrderCount(int unitId) { return 0; }',
  'int AbilityCommand(string name, int i) { return 1; }',
  'int Order(int command) { return command; }',
  'bool UnitIssueOrder(int unitId, int command, int queue) { return true; }',
].join('\n')
const dropSteps = [
  'void sim_Init() {',
  '    int i;',
  '    int unitId;',
  '    libCCAI_dr_MinCargo[1] = 4; libCCAI_dr_Site[1] = 1;',
  '    libCCAI_dr_ConfirmedLandings[1] = 0; libCCAI_dr_AirAborts[1] = 0; libCCAI_dr_EmptyAt[1] = -1;',
  '    otherCliff = 105; landingOpen = true; airThreat = false; allowUnload = true; evaded = false;',
  '    rawCargo = 4; unloadAttempts = 0; backCalls = 0;',
  '    for (i = 1; i <= 4; i += 1) {',
  '        unitId = 10 + i; owner[unitId] = 1; alive[unitId] = true; position[unitId] = 100;',
  '        inside[unitId] = true; transport[unitId] = 20; roster[unitId] = true;',
  '        libCCAI_port_UnitOf[i] = unitId; libCCAI_UnitJob[i] = libCCAI_JOB_Away;',
  '        libCCAI_dr_Cargo[7 + i] = i + 1; libCCAI_dr_Passenger[7 + i] = unitId;',
  '    }',
  '    libCCAI_dr_StartLanding(1, 4, 100);',
  '}',
  'void sim_Set(int i, int ship, bool isInside, int x) {',
  '    int u;',
  '    u = 10 + i; transport[u] = ship; inside[u] = isInside; roster[u] = false; position[u] = x;',
  '}',
  'void sim_ReadyOnGround() {',
  '    int i;',
  '    for (i = 1; i <= 4; i += 1) { sim_Set(i, 0, false, 100); }',
  '}',
  'bool sim_CargoIdentity(int carrier, int expected, bool listed, int raw) {',
  '    transport[11] = carrier; roster[11] = listed; rawCargo = raw;',
  '    return libCCAI_dr_Aboard(expected, 11);',
  '}',
  'void sim_Depart(int passengers) {',
  '    libCCAI_dr_DepartedWith[1] = passengers; libCCAI_dr_CargoGapAt[1] = -1;',
  '}',
  'bool sim_TransitLoss(int now, int aboard) { return libCCAI_dr_TransitLossConfirmed(1, now, aboard); }',
  'void sim_Captured(int i) { owner[10 + i] = 2; }',
  'void sim_Reused(int i) { libCCAI_port_UnitOf[i] = 30; }',
  'void sim_Hazard(bool open, bool threat) { landingOpen = open; airThreat = threat; }',
  'void sim_RejectUnload() { allowUnload = false; }',
  'bool sim_Landing(int now, int tracked, int raw, int size, int foe, bool flying) {',
  '    rawCargo = raw;',
  '    return libCCAI_dr_LandingReady(1, 20, "transport", 100, now, MaxI(tracked, raw), size, foe, 400, flying);',
  '}',
  'void sim_LeaveGround(int raw) { rawCargo = raw; libCCAI_dr_LeaveGround(1, 20, 0); }',
  'bool sim_ReturnEmpty(int now, int tracked, int raw) { return libCCAI_dr_ReturnUnloaded(1, now, MaxI(tracked, raw)); }',
  'int sim_Job(int i) { return libCCAI_UnitJob[i]; }',
  'int sim_Confirmed() { return libCCAI_dr_ConfirmedLandings[1]; }',
  'int sim_State() { return libCCAI_dr_State[1]; }',
  'int sim_Unloads() { return unloadAttempts; }',
  'int sim_Backs() { return backCalls; }',
  'int sim_AbortAir() { return libCCAI_dr_AirAborts[1]; }',
  'int sim_Evaded() { if (evaded) { return 1; } return 0; }',
].join('\n')
const dropRoutines = ['dr_Aboard', 'dr_TransitLossConfirmed', 'dr_ClearPassenger', 'dr_LeaveGround', 'dr_StartLanding', 'dr_PassengerOnGround',
  'dr_LandingCount', 'dr_LandingReady', 'dr_ReturnUnloaded'].map(name => extract(drops, name)).join('\n')
const drop = await run([dropInputs, scalar(dropRoutines), dropSteps].join('\n'), 'drop-landing')
const landing = (now: number, tracked: number, raw: number, size = 4, foe = 0, flying = true) =>
  Number(drop.call('Landing', now, tracked, raw, size, foe, flying))

drop.call('Init')
assert.equal(Number(drop.call('CargoIdentity', 0, 20, true, 0)), 1, 'the exact cargo group can precede the raw count')
assert.equal(Number(drop.call('CargoIdentity', 20, 20, false, 0)), 1, 'the passenger reports its carrier directly')
assert.equal(Number(drop.call('CargoIdentity', 21, 20, true, 4)), 0, 'a stale list cannot override a different known carrier')
assert.equal(Number(drop.call('CargoIdentity', 0, 20, false, 4)), 0, 'a positive count does not identify the passenger')
drop.call('Depart', 4)
const transitLoss = (now: number, aboard: number) => Number(drop.call('TransitLoss', now, aboard))
assert.equal(transitLoss(101, 3), 0)
assert.equal(transitLoss(101, 3), 0)
assert.equal(transitLoss(103, 4), 0)
assert.equal(transitLoss(104, 3), 0)
assert.equal(transitLoss(106, 0), 0)
assert.equal(transitLoss(107, 3), 1)
drop.call('Depart', 3)
assert.equal(transitLoss(108, 2), 0, 'a new departure starts its own confirmation window')

drop.call('Init')
drop.call('Set', 1, 0, false, 100)
assert.equal(landing(102, 3, 3), 0)
assert.equal(landing(106, 3, 3), 0)
drop.eq('Unloads Backs Confirmed', [0, 0, 0])
drop.call('RejectUnload')
assert.equal(landing(108, 3, 3), 0)
assert.equal(landing(109, 3, 3), 0)
drop.eq('Unloads Backs', [1, 0])
drop.call('Set', 2, 0, false, 100)
assert.equal(landing(111, 2, 2), 0)
assert.equal(landing(115, 2, 2), 0)
drop.eq('Unloads Backs', [1, 0])
drop.call('ReadyOnGround')
assert.equal(landing(116, 0, 1), 0, 'the native hold must be empty as well')
assert.equal(landing(117, 0, 0), 1)
assert.equal(landing(118, 0, 0), 1)
drop.eq('Confirmed Backs State', [1, 0, 3])

for (const missing of ['inside', 'wrong-carrier', 'other-cliff', 'reused', 'captured']) {
  drop.call('Init')
  drop.call('ReadyOnGround')
  if (missing === 'inside') drop.call('Set', 4, 0, true, 100)
  if (missing === 'wrong-carrier') drop.call('Set', 4, 21, false, 100)
  if (missing === 'other-cliff') drop.call('Set', 4, 0, false, 105)
  if (missing === 'reused') drop.call('Reused', 4)
  if (missing === 'captured') drop.call('Captured', 4)
  assert.equal(landing(101, 0, 0), 0, missing)
  assert.equal(landing(114, 0, 0), 0, missing)
  drop.eq('Confirmed Backs State', [0, 1, 4])
}

drop.call('Init')
landing(106, 4, 4)
landing(112, 4, 4)
drop.eq('Unloads Backs State', [1, 1, 4])
drop.call('Init')
landing(105, 3, 3)
landing(114, 2, 2)
landing(123, 1, 1)
landing(124, 1, 1)
drop.eq('Backs State', [1, 4])
drop.call('Init')
drop.call('Hazard', true, true)
landing(106, 4, 4)
drop.eq('Unloads Backs AbortAir Evaded', [0, 1, 1, 1])
drop.call('Init')
landing(104, 2, 2, 4, 320)
drop.eq('Unloads Backs Confirmed', [0, 1, 0])

drop.call('Init')
drop.call('Set', 1, 0, true, 100)
drop.call('Set', 2, 0, false, 100)
drop.call('LeaveGround', 0)
assert.equal(Number(drop.call('Job', 1)), 3, 'keep a possibly aboard passenger during a transient unload observation')
assert.equal(Number(drop.call('Job', 2)), 0, 'release a passenger known to have reached ground')
assert.equal(Number(drop.call('ReturnEmpty', 102, 0, 0)), 0)
assert.equal(Number(drop.call('ReturnEmpty', 102, 0, 0)), 0)
assert.equal(Number(drop.call('ReturnEmpty', 103, 1, 0)), 0)
assert.equal(Number(drop.call('ReturnEmpty', 104, 0, 0)), 0)
assert.equal(Number(drop.call('ReturnEmpty', 106, 0, 0)), 0)
assert.equal(Number(drop.call('ReturnEmpty', 107, 0, 0)), 1)
console.log('Drop landing, partial unload and return cargo regressions passed')


const travelTiming = drops.match(/^const int libCCAI_dr_(?:LoadTime|ReturnStall|ReturnMoveRetries) = \d+;$/gmu)
assert.equal(travelTiming?.length, 3)
const travelInputs = [
  ...travelTiming!,
  ...['LandX', 'LandY', 'ViaX', 'ViaY', 'Since', 'Detours', 'UnloadAt', 'UnloadCargo', 'UnloadCursor',
    'LandingProgressAt', 'EmptyAt', 'ReturnProgressAt', 'ReturnProgressX', 'ReturnProgressY', 'ReturnMoveFailures']
    .map(name => 'int[16] libCCAI_dr_' + name + ';'),
  'bool[16] libCCAI_dr_Via;', 'bool[16] libCCAI_dr_Returning;',
  'int[16] libCCAI_ArmyRallyX;', 'int[16] libCCAI_ArmyRallyY;',
  'int clock;', 'int attempts;', 'int ability;', 'int target;', 'int blockedFrom;', 'int blockedTo;',
  'int plannedWaypoint;', 'int replans;', 'bool acceptMove;', 'bool open;', 'bool visibleAA;', 'bool knownAA;',
  'bool busy;', 'bool connected;', 'bool air;',
  'int Point(int x, int y) { return x; }',
  'int PointGetX(int at) { return at; }',
  'int PointGetY(int at) { return 0; }',
  'int DistanceBetweenPoints(int a, int b) { if (a > b) { return a - b; } return b - a; }',
  'int libCCAI_port_Distance(int x, int y, int tx, int ty) { return DistanceBetweenPoints(x, tx); }',
  'string UnitGetType(int ship) { return "transport"; }',
  'int libCCAI_port_TypeOf(string type) { return 1; }',
  'int libCCAI_port_MoveCommand(int type) { return 1; }',
  'int libCCAI_port_UnitId(int ship) { return ship; }',
  'int UnitOrderCount(int ship) { if (ability == 0) { return 0; } return 1; }',
  'int UnitOrder(int ship, int index) { return target; }',
  'int OrderGetTargetPoint(int current) { return current; }',
  'int OrderGetAbilityCommand(int current) { return ability; }',
  'int OrderTargetingPoint(int move, int spot) { return spot; }',
  'bool libCCAI_port_Give(int ship, int command) {',
  '    attempts += 1; if (!acceptMove) { return false; }',
  '    target = command; ability = 1; return true;',
  '}',
  'bool libCCAI_port_TacticalBusy(int uid, int ship) { return busy; }',
  'bool libCCAI_port_Connected(int x, int y, int tx, int ty) { return connected; }',
  'bool libCCAI_dr_IsAir(int type) { return air; }',
  'int libCCAI_port_Time() { return clock; }',
  'void libCCAI_dr_LeaveGround(int p, int ship, int rally) {}',
  'bool libCCAI_dr_LandingOpen(int ship, int at, bool flying) { return open; }',
  'bool libCCAI_dr_AirThreatNear(int p, int ship, int at) { return visibleAA; }',
  'bool libCCAI_dr_AirLeg(int p, int x, int y, int tx, int ty) {',
  '    if (x == tx) { return !knownAA; }',
  '    return x != blockedFrom || tx != blockedTo;',
  '}',
  'bool libCCAI_dr_AirRoute(int p, int at, int tx, int ty) {',
  '    replans += 1; libCCAI_dr_Via[p] = plannedWaypoint > 0; libCCAI_dr_ViaX[p] = plannedWaypoint;',
  '    return plannedWaypoint >= 0;',
  '}',
].join('\n')
const travelSteps = [
  'void sim_Init(bool allow, bool flying) {',
  '    clock = 100; attempts = 0; ability = 2; target = 42; blockedFrom = 0; blockedTo = 0;',
  '    plannedWaypoint = 0; replans = 0; acceptMove = allow; open = true; visibleAA = false; knownAA = false;',
  '    busy = false; connected = true; air = flying; libCCAI_dr_Via[1] = false;',
  '    libCCAI_dr_Since[1] = clock; libCCAI_dr_LandX[1] = 150; libCCAI_ArmyRallyX[1] = 150;',
  '}',
  'void sim_Via(int x) { libCCAI_dr_Via[1] = true; libCCAI_dr_ViaX[1] = x; }',
  'void sim_Block(int x, int tx, int waypoint) { blockedFrom = x; blockedTo = tx; plannedWaypoint = waypoint; }',
  'void sim_Hazard(bool canLand, bool nearby, bool known) { open = canLand; visibleAA = nearby; knownAA = known; }',
  'void sim_Busy(bool value) { busy = value; }',
  'void sim_Disconnect() { connected = false; }',
  'bool sim_Outbound(int x) { return libCCAI_dr_KeepAirRoute(1, 20, x); }',
  'bool sim_Start(int x) { return libCCAI_dr_StartReturn(1, 20, x); }',
  'bool sim_Step(int x, int now) { return libCCAI_dr_ReturnTravel(1, 20, x, air, now); }',
  'int sim_Target() { return target; }',
  'int sim_Attempts() { return attempts; }',
  'int sim_Land() { return libCCAI_dr_LandX[1]; }',
  'int sim_Failures() { return libCCAI_dr_ReturnMoveFailures[1]; }',
  'int sim_Replans() { return replans; }',
].join('\n')
const travelRoutines = ['dr_KeepMove', 'dr_Fly', 'dr_CurrentAirRouteClear', 'dr_KeepAirRoute',
  'dr_StartReturn', 'dr_ReturnTravel'].map(name => extract(drops, name)).join('\n')
const travelCode = scalar(travelRoutines).replace(/\babilcmd\b/gu, 'int').replace(/\b(1|2|3|8)\.0\b/gu, '$1')
const travel = await run([travelInputs, travelCode, travelSteps].join('\n'), 'drop-travel')
const travelStep = (at: number, now: number) => Number(travel.call('Step', at, now))

travel.call('Init', true, true)
travel.call('Via', 60)
assert.equal(Number(travel.call('Outbound', 30)), 1)
assert.equal(Number(travel.call('Outbound', 30)), 1)
travel.eq('Target Attempts Replans', [60, 1, 0])
travel.call('Block', 60, 150, 80)
assert.equal(Number(travel.call('Outbound', 30)), 1)
travel.eq('Target Attempts Replans', [80, 2, 1])

travel.call('Init', true, true)
assert.equal(Number(travel.call('Start', 30)), 1)
assert.equal(travelStep(32, 115), 1)
assert.equal(travelStep(32, 130), 1)
travel.eq('Target Attempts Replans', [150, 1, 1])
assert.equal(travelStep(32, 131), 0)
travel.eq('Land', [32])

travel.call('Init', false, true)
travel.call('Start', 30)
for (const now of [101, 102, 103]) assert.equal(travelStep(30, now), 1)
travel.eq('Target Attempts Failures', [42, 4, 3])
assert.equal(travelStep(30, 104), 0)
travel.eq('Land Attempts', [30, 4])

travel.call('Init', true, true)
travel.call('Start', 30)
travel.call('Block', 30, 150, 90)
assert.equal(travelStep(30, 117), 1, 'try a newly safe route even after the first route stalled')
travel.eq('Target Attempts Replans', [90, 2, 2])
assert.equal(travelStep(89, 120), 1)
travel.eq('Target Attempts Replans', [150, 3, 2])
assert.equal(travelStep(143, 125), 0)
travel.eq('Land', [150])

for (const hazard of [[false, false, false], [true, true, false], [true, false, true]]) {
  travel.call('Init', false, true)
  travel.call('Start', 30)
  travel.call('Hazard', ...hazard)
  assert.equal(travelStep(30, 116), 1, 'retain the passengers above unsafe ground')
  travel.eq('Land Attempts', [150, 2])
}

travel.call('Init', true, true)
travel.call('Start', 30)
travel.call('Busy', true)
assert.equal(travelStep(145, 116), 1, 'finish the active ability before attempting the unload')
travel.eq('Land Attempts', [150, 1])
travel.call('Busy', false)
assert.equal(travelStep(145, 117), 0)

travel.call('Init', true, false)
travel.call('Start', 30)
travel.call('Disconnect')
assert.equal(travelStep(31, 101), 0)
travel.eq('Land Attempts', [31, 1])
console.log('Drop return travel, stale orders, rerouting and safe fallback regressions passed')
