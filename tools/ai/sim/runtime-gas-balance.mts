// Exercise the current gas staffing policy over known reserves and extractor states.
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

const economy = read(new URL('../Economy.galaxy', import.meta.url), 'utf8').replaceAll('\r\n', '\n')
const policy = ['EcoBuildGas', 'EcoGasWorker', 'EcoGasRoom', 'EcoBalance'].map(name => {
  const part = economy.match(new RegExp(`^(?:int|void) libCCAI_gf_${name}\\([^\\n]*\\) \\{[\\s\\S]+?^\\}`, 'mu'))
  assert.ok(part, name)
  return part[0]
})
const state = economy.match(/^(?:int|bool)\[16\] libCCAI_Eco(?:BalanceAt|BalanceGas|AirGas|GasOnlyArmy|Workers|MineralCapacity|ArmyGasTarget|UpgradeGasTarget|GasNeed|GasWanted|GasBias|GasTaker|Extractors|Halls);$/gmu)
assert.equal(state?.length, 14)
const fixture = `
const int libCCAI_ROLE_Worker = 1;
const int libCCAI_ROLE_Extractor = 4;
const int libCCAI_ROLE_Deployed = 5;
int[128] libCCAI_ModelTime;
int[128] libCCAI_ModelType;
int[512] libCCAI_ModelMaker;
int[128] libCCAI_PendingRole;
int[128] libCCAI_PendingCarrier;
int[128] libCCAI_PendingCostB;
int[16] minerals;
int[16] gas;
int clock;
int MaxI(int a, int b) { if (a > b) { return a; } return b; }
int MinI(int a, int b) { if (a < b) { return a; } return b; }
int libCCAI_port_Time() { return clock; }
int libCCAI_port_Stock(int p, int resource) { if (resource == 0) { return minerals[p]; } return gas[p]; }
int libCCAI_port_TypeGatherers(int type, bool gas) { if (type == 10) { return 1; } return 3; }
bool libCCAI_port_TypeHarvestable(int type) { return type == 4; }
bool libCCAI_port_TypeIsStructure(int type) { return false; }
bool libCCAI_port_TypeHarvests(int type) { return type == 1; }
`
const calls = `
void SetBalance(int p, int mineralBank, int gasBank, int extractor, int wanted, int owned, int bias) {
    minerals[p] = mineralBank;
    gas[p] = gasBank;
    libCCAI_ModelType[p * 8 + libCCAI_ROLE_Worker] = 1;
    libCCAI_ModelType[p * 8 + libCCAI_ROLE_Extractor] = extractor;
    libCCAI_ModelMaker[(p * 8 + libCCAI_ROLE_Extractor) * 4] = 10;
    libCCAI_EcoBalanceAt[p] = 0;
    libCCAI_EcoExtractors[p] = owned;
    libCCAI_EcoGasWanted[p] = wanted;
    libCCAI_EcoHalls[p] = 1;
    libCCAI_EcoGasTaker[p] = 0;
    libCCAI_EcoGasBias[p] = bias;
}
void AirDemand(int p, bool active) { libCCAI_EcoAirGas[p] = active; }
void Demand(int p, int army, int research, bool legacy) {
    libCCAI_EcoArmyGasTarget[p] = army;
    libCCAI_EcoUpgradeGasTarget[p] = research;
    libCCAI_EcoGasNeed[p] = legacy;
}
void Build(int p, int cost, int carrier) {
    int slot = p * 8;
    libCCAI_PendingRole[slot] = 7;
    libCCAI_PendingCostB[slot] = cost;
    libCCAI_PendingCarrier[slot] = carrier;
}
void Balance(int p, int now) { clock = now; libCCAI_gf_EcoBalance(p); }
void Staff(int p, int workers, int capacity, int halls, int yard, int workerTime, int gasTime) {
    libCCAI_EcoWorkers[p] = workers;
    libCCAI_EcoMineralCapacity[p] = capacity;
    libCCAI_EcoHalls[p] = halls;
    libCCAI_ModelType[p * 8 + libCCAI_ROLE_Deployed] = yard;
    libCCAI_ModelTime[p * 8 + libCCAI_ROLE_Worker] = workerTime;
    libCCAI_ModelTime[p * 8 + libCCAI_ROLE_Extractor] = gasTime;
}
int Wanted(int p) { return libCCAI_EcoGasWanted[p]; }
int Bias(int p) { return libCCAI_EcoGasBias[p]; }
int Room(int p) { return libCCAI_gf_EcoGasRoom(p); }
`
const fileName = 'gas-balance.galaxy'
const source = [...state!, fixture, ...policy, calls].join('\n')
const captured = captureGalaxyRuntimeSources([{ fileName, includeNames: ['gas-balance'], text: source }], { root: fileName, prelude: [] })
if (captured.state !== 'admitted') throw new Error(JSON.stringify(captured))
const program = prepareAuthoredGalaxyProgram({ captured: captured.value, namespace: 'ai.gas.balance',
  integerLibrary: SIGNED32_ARITHMETIC_LUAU_SOURCE, typeOwner: { packageId: 'sample/world', path: 'pure.uvb' } })
if (program.state !== 'prepared') throw new Error(JSON.stringify(program.refusals))
const module = compileLuau(program.luau, { ...program.compile, file: 'gas-balance.luau' })
const registry = JSON.parse(read(MODKIT_ROOT + '/multiverse/specs/runtime/intrinsics.v1.json', 'utf8'))
const authored = { bytes: encodeUvb(module), requires: module.requires.intrinsics, registry, granted: ['read', 'mutate', 'control'] }
const { receipt } = await verifiedScalarComposition(true, false, authored, true, program.scenario)
const bindings = await compileVerifiedScalarBindings(receipt, { playerAddresses: ['sample/player/one'] })
const kernel = await KernelBridge.instantiate(read(runtimeArtifactPaths().wasm))
kernel.initialize(bindings.bytes, 7n, { entities: 16, events: 64, streams: 10, snapshotBytes: 1 << 20, ticksPerCall: 1000n })
try {
  const call = (name: string, ...args: (number | boolean)[]) =>
    Number(kernel.execute(program.entrypoint(name), args.map(value => typeof value === 'boolean' ? value : BigInt(value)), 2_000_000))
  call('SetBalance', 1, 450, 175, 4, 1, 1, -3)
  call('SetBalance', 2, 450, 175, 4, 1, 1, -3)
  call('Demand', 1, 0, 0, true)
  call('Balance', 1, 100)
  assert.equal(call('Room', 1), 0, 'the legacy rule leaves the mid-bank stall intact')
  call('Demand', 1, 250, 0, false)
  call('Balance', 1, 109)
  assert.equal(call('Room', 1), 0, 'respect the balance cadence')
  call('Balance', 1, 110)
  assert.equal(call('Room', 1), 3, 'a blocked army order restores extractors to normal staffing')
  assert.equal(call('Wanted', 1), 2)
  assert.equal(call('Room', 2), 0, 'another player does not inherit the demand')

  call('SetBalance', 1, 450, 160, 4, 2, 2, -3)
  call('Balance', 1, 120)
  assert.equal(call('Wanted', 1), 2, 'retain the extractor limit per hall')
  call('SetBalance', 1, 100, 575, 5, 1, 1, -3)
  call('Demand', 1, 500, 650, false)
  call('Balance', 1, 130)
  assert.equal(call('Room', 1), 1, 'an unfunded upgrade restores the special gas worker capacity')
  assert.equal(call('Wanted', 1), 1, 'mineral scarcity precludes new extractors')
  call('Demand', 1, 0, 575, false)
  call('Balance', 1, 140)
  assert.equal(call('Bias', 1), -1, 'the funded target allows the usual surplus reduction')

  call('SetBalance', 1, 450, 175, 0, 0, 0, -3)
  call('Demand', 1, 250, 0, false)
  call('Balance', 1, 150)
  assert.equal(call('Wanted', 1), 0, 'no phantom extractor when there is no catalogue recipe')
  assert.equal(call('Bias', 1), -3)
  call('SetBalance', 1, 450, 95, 4, 1, 1, -3)
  call('Demand', 1, 0, 0, true)
  call('Balance', 1, 160)
  assert.equal(call('Room', 1), 1, 'low-bank fallback still restores one slot per interval')
  assert.equal(call('Wanted', 1), 2)
  call('SetBalance', 1, 450, 575, 4, 1, 1, -3)
  call('Build', 1, 100, 0)
  call('Demand', 1, 0, 500, false)
  call('Balance', 1, 170)
  assert.equal(call('Room', 1), 3, 'the apparent surplus would spend the reserved construction gas')
  call('SetBalance', 1, 450, 600, 4, 1, 1, -3)
  call('Balance', 1, 180)
  assert.equal(call('Room', 1), 0, 'the same research is funded at the combined target')
  call('SetBalance', 1, 450, 575, 4, 1, 1, -3)
  call('Build', 1, 100, 10)
  call('Balance', 1, 190)
  assert.equal(call('Room', 1), 0, 'a prepaid carrier does not create gas demand again')
  call('SetBalance', 1, 100, 0, 4, 1, 1, 0)
  for (const [workers, halls, yard, gasTime, expected] of [
    [6, 1, 5, 40, 1], [10, 1, 5, 40, 2], [11, 1, 5, 40, 3],
    [6, 2, 5, 40, 3], [6, 1, 0, 40, 3], [6, 1, 5, 34, 3],
  ] as const) {
    call('Staff', 1, workers, 16, halls, yard, 34, gasTime)
    assert.equal(call('Room', 1), expected, 'staff a slow yard extractor as mineral saturation recovers')
  }
  // A falling gas bank matters only to the player funding anti-air.
  for (const [p, active] of [[3, true], [4, false]] as const) {
    call('AirDemand', p, active)
    for (const [now, bank, expected] of [[100, 550, -3], [110, 500, -3], [120, 499, active ? -2 : -3], [130, 499, -3]]) {
      call('SetBalance', p, 600, bank, 4, 1, 1, -3)
      call('Balance', p, now)
      assert.equal(call('Bias', p), expected, 'air gas recovery ' + [p, now])
    }
  }
  console.log('Gas staffing, research demand, extractor quotas and player isolation passed')
} finally {
  kernel.dispose()
}
