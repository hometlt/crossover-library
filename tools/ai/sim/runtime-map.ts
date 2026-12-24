/**
 * The AI's real Galaxy sources executed in the Multiverse Runtime kernel (Rust/WASM), no game:
 * base sites, strategic areas, passages and routes with danger, and one player's economy run
 * against a simulated worker economy (sim/SimEconomy.galaxy, the economy twin of the port).
 *
 * Without arguments: a small synthetic world with one trap, a mineral line whose nearest hall
 * positions lie across a cliff. The engine port is plain Luau.
 *
 * With a map: the real map becomes a Runtime world (the navigation owner's quarter-cell ground
 * traversal, a buildable grid, every resource an entity) and the engine port is bound to
 * kernel queries: mv.world.canOccupy / canPlace / pathExists / pathLength and entity reads.
 *
 * Run from <Modkit>/modkit-extensions-blizzard/starcraft2 (CARGO_TARGET_DIR must point at a
 * built kernel, see multiverse/runtime/tools/kernel-artifacts.ts):
 *   node_modules/.bin/tsx --tsconfig tsconfig.sc2-map.json <this file>
 *   node_modules/.bin/tsx --tsconfig tsconfig.sc2-map.json <this file> <map.SC2Map> <outDir> <name> --catalog=<resolved-catalog.json> [--race=<id>]
 *   node_modules/.bin/tsx <this file> --economy-campaign <facts.json> <report.json> [--race=<id> ...]
 * Exit code 1 when a check fails. With a map it writes <outDir>/<name>-runtime-sites.json.
 *
 * ponytail: the world is assembled here from the navigation owner's functions, not by the
 * product SC2->UVW converter; map x/y become world x/z without the converter's axis flip.
 * Hall placement asks mv.world.canPlace for 5x5 buildable cells; not the engine's footprint
 * shape, power or creep.
 */
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { cutFacts, type CatalogFacts } from './catalog-facts.ts'
import { catalogueRoute, completeUnitGate, morphPrice, productionMorphs } from './morph-catalog.mts'
import { addonsPort, attachments, isAttach } from './production-addons.ts'
import { hasLanes, lanesPort } from './production-lanes.ts'
import { ATTACHED, localGates, localPort } from './production-local.ts'
import { labIdle, studyInTime, supplyRestored } from './acceptance.mjs'
import { MODKIT_ROOT } from '../workspace.mjs'

const MODDING = `${MODKIT_ROOT}/`
const blizzard = (path: string) => import(pathToFileURL(`${MODDING}modkit-extensions-blizzard/starcraft2/modules/${path}`).href)
const multiverse = (path: string) => import(pathToFileURL(`${MODDING}multiverse/${path}`).href)
const here = fileURLToPath(new URL('.', import.meta.url))
const galaxySources = new Map<string, string>()
const galaxy = (name: string) => {
  const cached = galaxySources.get(name)
  if (cached !== undefined) return cached
  const source = readFileSync(join(here, '..', name), 'utf8')
  galaxySources.set(name, source)
  return source
}

const F = 'fixed64'
const I = 'i64'
const native = (name: string, parameters: string[], returns: string) => ({ name, parameters, returns })
const NATIVES = {
  libCCAI_port_ResourceCount: native('portResourceCount', [], I),
  libCCAI_port_ResourceX: native('portResourceX', [I], F),
  libCCAI_port_ResourceY: native('portResourceY', [I], F),
  Sim_ResourceStart: native('portResourceAmount', [I], I),
  libCCAI_port_ResourceIsGas: native('portResourceIsGas', [I], 'boolean'),
  libCCAI_port_StartExists: native('portStartExists', [I], 'boolean'),
  libCCAI_port_StartX: native('portStartX', [I], F),
  libCCAI_port_StartY: native('portStartY', [I], F),
  libCCAI_port_HallFits: native('portHallFits', [F, F], 'boolean'),
  libCCAI_port_Passable: native('portPassable', [F, F], 'boolean'),
  libCCAI_port_Connected: native('portConnected', [F, F, F, F], 'boolean'),
  libCCAI_port_PathCost: native('portPathCost', [F, F, F, F], I),
  libCCAI_port_Distance: native('portDistance', [F, F, F, F], F),
  libCCAI_port_TypeCount: native('portTypeCount', [], I),
  libCCAI_port_TypeCost: native('portTypeCost', [I, I], I),
  libCCAI_port_TypeFood: native('portTypeFood', [I], I),
  libCCAI_port_TypeDropOff: native('portTypeDropOff', [I], 'boolean'),
  libCCAI_port_TypeHarvests: native('portTypeHarvests', [I], 'boolean'),
  libCCAI_port_TypeResource: native('portTypeResource', [I], I),
  libCCAI_port_TypeIsStructure: native('portTypeIsStructure', [I], 'boolean'),
  libCCAI_port_TypeMakes: native('portTypeMakes', [I], I),
  libCCAI_port_MakeProduct: native('portMakeProduct', [I, I], I),
  libCCAI_port_MakeTime: native('portMakeTime', [I, I], I),
  libCCAI_port_MakeKind: native('portMakeKind', [I, I], I),
  libCCAI_port_MakeRequires: native('portMakeRequires', [I, I], 'boolean'),
  libCCAI_port_MakeConsumes: native('portMakeConsumes', [I, I], 'boolean'),
  libCCAI_port_MakeKeeps: native('portMakeKeeps', [I, I], 'boolean'),
  libCCAI_port_MakeRange: native('portMakeRange', [I, I], I),
  Sim_SpawnFact: native('simSpawnFact', [I,I], I),
  Sim_DeployFact: native('simDeployFact', [I,I], I),
  Sim_CarrierFact: native('simCarrierFact', [I, I], I),
  Sim_TrainLoops: native('simTrainLoops', [I, I], I),
  Sim_ProfileFact: native('simProfileFact', [I], I),
  libCCAI_port_MapWidth: native('portMapWidth', [], F),
  libCCAI_port_MapHeight: native('portMapHeight', [], F),
  libCCAI_port_Ground: native('portGround', [F, F], F),
  FloorI: native('portFloor', [F], I),
  IntToFixed: native('portIntToFixed', [I], F),
}
/** Port functions that are arithmetic in any world. */
const COMMON_STAND_INS = `
function portDistance(ax: fixed64, ay: fixed64, bx: fixed64, by: fixed64): fixed64
  local scale: fixed64 = Fixed(4096)
  return mv.math.i64ToFixed(mv.math.hypotI64(mv.math.fixedToI64((ax - bx) * scale), mv.math.fixedToI64((ay - by) * scale))) / scale
end
function portFloor(value: fixed64): i64
  local whole: i64 = mv.math.fixedToI64(value)
  if mv.math.i64ToFixed(whole) > value then return whole - 1 end
  return whole
end
function portIntToFixed(value: i64): fixed64 return mv.math.i64ToFixed(value) end
`
const PROFILE_FIELDS = ['Builder', 'Caller', 'Reach', 'Minerals', 'Gas',
  'ChargeMax', 'ChargeStart', 'ChargeCost', 'ChargeInterval']
const PROFILE_PORT = 'native int Sim_ProfileFact(int field);\n' +
  PROFILE_FIELDS.map((field, index) => `const int Sim_PROFILE_${field} = ${index};`).join('\n') + '\n'
const OPENING_SUPPLY_ACCESSORS = `
int Sim_EcoOpeningHallFood(int player, int extra) {
    int u;
    for (u = 0; u < SimEco_UnitTotal; u += 1) {
        if (SimEco_Owner[u] != player || !SimEco_Ready[u] || !SimEco_DropOff[u] || SimEco_Provides[u] <= 0) { continue; }
        SimEco_Provides[u] += extra;
        return u;
    }
    return -1;
}
int Sim_EcoUnitFoodProvided(int uid) { return SimEco_Provides[uid]; }
`
const CAMPAIGN_ACCESSOR = `
bool Sim_EcoCarrierOrder(int player, int maker, int entry, fixed x, fixed y) {
    libCCAI_gf_ModelPoint(player, 6, maker, entry);
    return libCCAI_gf_EcoBuildRecipe(player, 6, x, y, -1, maker, entry);
}
int Sim_EcoCarrierPhase(int player, int carrier, int product, bool advance) {
    int u;
    int phase;
    phase = 0;
    if (advance) {
        libCCAI_gf_EcoCensus(player);
        SimEco_Tick(8);
        SimEco_Tick(8);
    }
    for (u = 0; u < SimEco_UnitTotal; u += 1) {
        if (SimEco_Owner[u] != player) { continue; }
        if (SimEco_Type[u] == product && SimEco_Ready[u]) { return 4; }
        if (SimEco_Type[u] == carrier && SimEco_Act[u] == SimEco_ACT_Deploying) { phase = MaxI(phase, 3); }
        else if (SimEco_Type[u] == carrier) { phase = MaxI(phase, 2); }
        else if (SimEco_Queue[u] > 0 && SimEco_QueueType[u] == carrier) { phase = MaxI(phase, 1); }
    }
    return phase;
}
int Sim_EcoConstruction(int player, int field) {
    int site;
    int readySites;
    if (field == 0) { return libCCAI_EcoWhy[player * 8 + libCCAI_ROLE_Hall]; }
    if (field == 1) { return libCCAI_EcoWhy[player * 8 + libCCAI_ROLE_Extractor]; }
    if (field == 2) { return libCCAI_EcoExpandSite[player]; }
    if (field == 3) { return libCCAI_ModelOutpost[player]; }
    if (field == 5) { return libCCAI_gf_EcoPendingCount(player, 6); }
    readySites = 0;
    for (site = 0; site < libCCAI_SiteCount; site += 1) {
        if (libCCAI_SiteOwner[site] == player + 1 && libCCAI_SiteHallReady[site] && libCCAI_SiteMinerals[site] > 0) {
            readySites += 1;
        }
    }
    return readySites;
}
int Sim_EcoSupplyTrace(int player, int field) {
    int u;
    int type;
    int remaining;
    int nextHall;
    int nextSupplier;
    if (field == 0) { return libCCAI_gf_EcoWorkerTarget(player); }
    if (field == 1) { return libCCAI_EcoQueued[player]; }
    if (field == 2) { return libCCAI_EcoSupplyComing[player]; }
    if (field == 3) { return libCCAI_gf_EcoPendingCount(player, libCCAI_ROLE_Supply); }
    if (field == 4) { return libCCAI_EcoWhy[player * 8 + libCCAI_ROLE_Supply]; }
    nextHall = -1;
    nextSupplier = -1;
    for (u = 0; u < SimEco_UnitTotal; u += 1) {
        if (SimEco_Owner[u] != player) { continue; }
        type = SimEco_Type[u];
        remaining = libCCAI_port_UnitRemaining(u);
        if (!SimEco_Ready[u] && libCCAI_port_TypeDropOff(type) && libCCAI_port_TypeFood(type) > 0) {
            if (nextHall < 0 || remaining < nextHall) { nextHall = remaining; }
        } else {
            if (SimEco_Ready[u]) { type = libCCAI_port_UnitMaking(u); }
            if (type > 0 && libCCAI_gf_TypeClass(type) == libCCAI_CLASS_Supplier &&
                (nextSupplier < 0 || remaining < nextSupplier)) { nextSupplier = remaining; }
        }
    }
    if (field == 5) { return nextHall; }
    return nextSupplier;
}
`
// Synthetic world: y < 10.5 is low ground, y >= 10.5 high ground, no ramp between them.
// Group A (ten resources) sits on the high ground right at the cliff, so the hall positions
// nearest by straight distance are on the low ground. Group B surrounds player 1's start.
const SYNTHETIC_STAND_INS = `
function portResourceCount(): i64 return 19 end
function portResourceX(index: i64): fixed64
  if index < 8 then return mv.math.i64ToFixed(20 + index * 2) end
  if index == 8 then return Fixed(17) end
  if index == 9 then return Fixed(37) end
  if index < 18 then return mv.math.i64ToFixed(52 + (index - 10) * 2) end
  return Fixed(80)
end
function portResourceY(index: i64): fixed64
  if index < 10 then return Fixed(12) end
  if index < 18 then return Fixed(46) end
  return Fixed(80)
end
function portResourceAmount(index: i64): i64
  if index == 8 or index == 9 then return 2250 end
  if index == 18 then return 10 end
  return 1500
end
function portResourceIsGas(index: i64): boolean return index == 8 or index == 9 end
function portStartExists(player: i64): boolean return player == 1 end
function portStartX(player: i64): fixed64 return Fixed(59.5) end
function portStartY(player: i64): fixed64 return Fixed(40.5) end
function portHigh(y: fixed64): boolean return y >= Fixed(10.5) end
function portMapWidth(): fixed64 return Fixed(100) end
function portMapHeight(): fixed64 return Fixed(100) end
function portGround(x: fixed64, y: fixed64): fixed64
  if not portHigh(y) then return Fixed(0) end
  if x < Fixed(68) then return Fixed(1) end
  if x >= Fixed(74) then return Fixed(2) end
  return Fixed(1) + (x - Fixed(68)) / Fixed(6)
end
function portPassable(x: fixed64, y: fixed64): boolean
  if x < Fixed(0) or y < Fixed(0) or x >= Fixed(100) or y >= Fixed(100) then return false end
  -- A wall on the high ground with two four-unit doors: the room behind it is its own area.
  if x >= Fixed(70) and x < Fixed(72) and y >= Fixed(10.5) and not (y >= Fixed(60) and y < Fixed(64)) and not (y >= Fixed(84) and y < Fixed(88)) then return false end
  local index: i64 = 0
  while index < 19 do
    local dx: fixed64 = x - portResourceX(index)
    local dy: fixed64 = y - portResourceY(index)
    if dx > Fixed(-1) and dx < Fixed(1) and dy > Fixed(-1) and dy < Fixed(1) then return false end
    index = index + 1
  end
  return true
end
function portHallFits(x: fixed64, y: fixed64): boolean return portPassable(x, y) end
function portConnected(ax: fixed64, ay: fixed64, bx: fixed64, by: fixed64): boolean return portHigh(ay) == portHigh(by) end
function portPathCost(ax: fixed64, ay: fixed64, bx: fixed64, by: fixed64): i64
  if not portConnected(ax, ay, bx, by) then return -1 end
  local dx: fixed64 = ax - bx
  local dy: fixed64 = ay - by
  if dx < Fixed(0) then dx = Fixed(0) - dx end
  if dy < Fixed(0) then dy = Fixed(0) - dy end
  return mv.math.fixedToI64(dx + dy)
end
`
// The two original deposits and the isolated ten-mineral node retain their IDs.
// Additional mineral lines are on connected high ground. Gas stays by the starting hall.
function productionTerrain(sites: number, mineralsPerPatch = 1500) {
  const base = SYNTHETIC_STAND_INS.replace('return 1500', 'return ' + mineralsPerPatch).replace('Fixed(17)', 'Fixed(52)').replace('Fixed(37)', 'Fixed(66)')
    .replace('if index < 10 then return Fixed(12)', 'if index < 8 then return Fixed(12) end\n  if index < 10 then return Fixed(40)')
  if (sites <= 2) return base
  const nodes = 19 + 8 * (sites - 2)
  return base.replace('return 19 end', 'return ' + nodes + ' end').replace('index < 19 do', 'index < ' + nodes + ' do')
    .replace('function portResourceX(index: i64): fixed64', `function portResourceX(index: i64): fixed64
  if index >= 27 then return mv.math.i64ToFixed(78 + (index - 27) * 2) end
  if index >= 19 then return mv.math.i64ToFixed(22 + (index - 19) * 2) end`)
    .replace('function portResourceY(index: i64): fixed64', `function portResourceY(index: i64): fixed64
  if index >= 27 then return Fixed(24) end
  if index >= 19 then return Fixed(80) end`)
}

/** The port over kernel queries: the world is real State, not Luau tables. */
const worldStandIns = (starts: readonly (readonly number[])[], width: number, height: number) => `
function portMapWidth(): fixed64 return Fixed(${width}) end
function portMapHeight(): fixed64 return Fixed(${height}) end
function portGround(x: fixed64, y: fixed64): fixed64
  if x < Fixed(0) or y < Fixed(0) or x >= Fixed(${width}) or y >= Fixed(${height}) then return Fixed(0) end
  return mv.world.heightfieldSample("main", "level", mv.math.fixedToI64(x), mv.math.fixedToI64(y))
end
function portAt(x: fixed64, y: fixed64): Pos return mv.pos("main", x, Fixed(0), y) end
function addResource(def: DefRef, owner: PlayerRef, at: Pos, amount: fixed64, gas: fixed64): EntityRef
  local e: EntityRef = mv.entity.create(def, owner, at)
  mv.require(mv.entity.setStatModifier(e, "resources", "map", amount))
  mv.require(mv.entity.setStatModifier(e, "gas", "map", gas))
  roster = mv.group.append(roster, e)
  return e
end
function portResourceCount(): i64 return mv.group.length(roster) end
function portResourceX(index: i64): fixed64 return mv.entity.position(mv.group.get(roster, index)).x end
function portResourceY(index: i64): fixed64 return mv.entity.position(mv.group.get(roster, index)).z end
function portResourceAmount(index: i64): i64 return mv.math.fixedToI64(mv.entity.stat(mv.group.get(roster, index), "resources")) end
function portResourceIsGas(index: i64): boolean return mv.entity.stat(mv.group.get(roster, index), "gas") > Fixed(0) end
function portStartExists(player: i64): boolean return player >= 1 and player <= ${starts.length} end
function portStartX(player: i64): fixed64
${starts.map((start, index) => `  if player == ${index + 1} then return Fixed(${start[0]}) end`).join('\n')}
  return Fixed(0)
end
function portStartY(player: i64): fixed64
${starts.map((start, index) => `  if player == ${index + 1} then return Fixed(${start[1]}) end`).join('\n')}
  return Fixed(0)
end
function portHallFits(x: fixed64, y: fixed64): boolean return mv.world.canPlace(portAt(x, y), "build", 5, 5) end
function portPassable(x: fixed64, y: fixed64): boolean return mv.world.canOccupy(portAt(x, y), "ground") end
function portConnected(ax: fixed64, ay: fixed64, bx: fixed64, by: fixed64): boolean
  return mv.result.valueOrFalse(mv.world.pathExists(portAt(ax, ay), portAt(bx, by), "ground"))
end
function portPathCost(ax: fixed64, ay: fixed64, bx: fixed64, by: fixed64): i64
  local length: fixed64 = mv.world.pathLength(portAt(ax, ay), portAt(bx, by), "ground")
  if length < Fixed(0) then return -1 end
  return mv.math.fixedToI64(length)
end
`
/** Serve the port's catalog facts from a cut of a real catalog. */
// Spawned producers consume a permanent UID even when training uses them up.
function rosterCapacity(facts: CatalogFacts, extendedResearch = false) {
  // The fourteen-minute trial retains every completed unit, including workers and summons.
  // Only consumed producers keep allocating new IDs. A passive spawn
  // (for example, a repair drone) does not need larger per-unit tables.
  if (extendedResearch) {
    // Consumed spawned producers (larvae) keep allocating IDs: a Zerg used 431 IDs by 840 s.
    // 512 put Xayid's RankedProduction600 State 159 cells over the Runtime's 262144 (about 61
    // cells per ID), so such factions get 448 (480 until 24.12.2026, when the tables of the ways to more army took the rest);
    // the others stay at 384. The roster
    // assertion stops the run if a trial ever needs more.
    const replenished = facts.types.some(t => t.spawn &&
      facts.types[t.spawn.product]?.makes.some(m => m.kind === 'train' && m.consumes))
    return replenished ? 448 : 384
  }
  return facts.types.some(t => t.spawn) ? 256 : 192
}

function recipeLoops(make: { trainLoops?: number; time: number }) {
  return make.trainLoops ?? Math.round(make.time) * 16
}

function factsStandIns(facts: CatalogFacts) {
  const chain = (name: string, parameters: string, returns: string, fallback: string, rows: (readonly [string, string | number | boolean])[], prefix = '') =>
    `function ${name}(${parameters}): ${returns}\n${prefix}${rows.map(([when, value]) => `  if ${when} then return ${value} end`).join('\n')}\n  return ${fallback}\nend`
  const types = facts.types.map((type, index) => [type, index] as const).slice(1)
  type Value = string | number | boolean
  const runs = (key: string, values: readonly (readonly [number, Value])[]) => {
    const cases: (readonly [string, Value])[] = []
    for (let i = 0; i < values.length;) {
      const [first, value] = values[i]!
      let end = i + 1
      while (end < values.length && values[end]![0] === first + end - i && values[end]![1] === value) end++
      if (end - i >= 3) cases.push([`${key} >= ${first} and ${key} <= ${first + end - i - 1}`, value])
      else for (let current = i; current < end; current++) cases.push([`${key} == ${values[current]![0]}`, value])
      i = end
    }
    return cases
  }
  const perType = (name: string, returns: string, fallback: string, value: (type: CatalogFacts['types'][number]) => Value | undefined) => {
    const values = types.flatMap(([type, index]) => {
      const found = value(type)
      return found === undefined ? [] : [[index, found] as const]
    })
    return chain(name, 't: i64', returns, fallback, runs('t', values))
  }
  // One bounded key saves a comparison and branch per catalog row in the executable image.
  const perPair = (name: string, returns: string, fallback: string, slots: number, rows: (type: CatalogFacts['types'][number]) => readonly (Value | undefined)[]) => {
    const prefix = `  if t < 1 or t >= ${facts.types.length} or e < 0 or e >= ${slots} then return ${fallback} end\n  local key: i64 = t * ${slots} + e\n`
    const values = types.flatMap(([type, index]) => rows(type).flatMap((value, entry) =>
      value === undefined ? [] : [[index * slots + entry, value] as const]))
    return chain(name, 't: i64, e: i64', returns, fallback, runs('key', values), values.length > 0 ? prefix : '')
  }
  const makeSlots = Math.max(1, ...types.map(([type]) => type.makes.length))
  // EnginePortSC2 adds preparation to MakeTime. The placement timer uses
  // the original recipe loops, since the yard has already waited for its charge.
  const yardTimes = (facts.yards ?? []).map(({ maker, entry, seconds }) => {
    const make = facts.types[maker]!.makes[entry]!
    assert.equal(make.kind, 'build')
    return [maker * makeSlots + entry, Math.ceil(seconds) + Math.ceil(recipeLoops(make) / 16)] as const
  }).sort(([a], [b]) => a - b)
  const perMake = (name: string, value: (make: CatalogFacts['types'][number]['makes'][number]) => number | undefined) =>
    perPair(name, 'i64', '0', makeSlots, type => type.makes.map(value))
  // One catalog dispatch for all recipe fields keeps the executable within the UVB budget.
  const productBase = facts.types.length
  const timeBase = Math.max(1, ...types.flatMap(([type]) => type.makes.map(make => recipeLoops(make) + 1)))
  const rangeBase = Math.max(1, ...types.flatMap(([type]) => type.makes.map(make => (make.range ?? 0) + 1)))
  // The free code of the packed kind stands for an add-on.
  const attached = new Set(attachments(facts).map(({ maker, entry }) => facts.types[maker]!.makes[entry]!))
  const makeData = perMake('portMakeData', make => {
    const flags = (make.kind === 'train' ? 1 : make.kind === 'research' ? 3 : attached.has(make) ? 0 : 2) + (make.requires ? 4 : 0) + (make.consumes ? 8 : 0) + (make.keeps ? 16 : 0)
    const packed = make.product + productBase * (recipeLoops(make) + timeBase * ((make.range ?? 0) + rangeBase * flags))
    assert.ok(Number.isSafeInteger(packed) && packed >= 0, 'Recipe facts are out of range')
    return packed
  })
  const whole = (food: number) => food < 0 ? -Math.ceil(-food) : Math.ceil(food)
  const gasBase = Math.max(1, ...types.map(([type]) => type.cost[1] + 1))
  const call = facts.profile?.call
  const profileValues = [call?.builder, call?.caller, call?.reach, call?.cost[0], call?.cost[1],
    call?.charge.max, call?.charge.start, call?.charge.use, call && Math.ceil(call.charge.interval * 16)]
  return [
    `function portTypeCount(): i64 return ${facts.types.length - 1} end`,
    perType('portTypePrice', 'i64', '0', type => (type.cost[0] * gasBase + type.cost[1]) || undefined),
    `function portTypeCost(t: i64, e: i64): i64
  local price: i64 = portTypePrice(t)
  if e == 0 then return price / ${gasBase} end
  if e == 1 then return price % ${gasBase} end
  return 0
end`,
    perType('portTypeFood', 'i64', '0', type => type.food === 0 ? undefined : whole(type.food)),
    perType('portTypeDropOff', 'boolean', 'false', type => type.dropOff || undefined),
    perType('portTypeHarvests', 'boolean', 'false', type => type.harvests || undefined),
    perType('portTypeResource', 'i64', '0', type => type.resource || undefined),
    perType('portTypeIsStructure', 'boolean', 'false', type => type.structure || undefined),
    perType('portTypeMakes', 'i64', '0', type => type.makes.length || undefined),
    makeData,
    perMake('simCarrierFact', make => make.carrier),
    `function portMakeProduct(t: i64, e: i64): i64 return portMakeData(t, e) % ${productBase} end
function simTrainLoops(t: i64, e: i64): i64 return (portMakeData(t, e) / ${productBase}) % ${timeBase} end
${chain('portMakeTime', 't: i64, e: i64', 'i64', '(simTrainLoops(t, e) + 15) / 16', runs('key', yardTimes),
  yardTimes.length ? `  if e < 0 or e >= ${makeSlots} then return 0 end\n  local key: i64 = t * ${makeSlots} + e\n` : '')}
function portMakeRange(t: i64, e: i64): i64 return (portMakeData(t, e) / ${productBase * timeBase}) % ${rangeBase} end
function portMakeProperties(t: i64, e: i64): i64 return portMakeData(t, e) / ${productBase * timeBase * rangeBase} end
function portMakeKind(t: i64, e: i64): i64
  local kind: i64 = portMakeProperties(t, e) % 4
  if kind == 3 then return 4 end${attached.size ? '\n  if kind == 0 and portMakeData(t, e) > 0 then return 5 end' : ''}
  return kind
end
function portMakeRequires(t: i64, e: i64): boolean return portMakeProperties(t, e) % 8 >= 4 end
function portMakeConsumes(t: i64, e: i64): boolean return portMakeProperties(t, e) % 16 >= 8 end
function portMakeKeeps(t: i64, e: i64): boolean return portMakeProperties(t, e) >= 16 end`,
    perPair('simSpawnFact', 'i64', '0', 5, ({ spawn }) => spawn
      ? [spawn.product, spawn.max, Math.ceil(spawn.period), spawn.count, spawn.start || undefined] : []),
    perPair('simDeployFact', 'i64', '0', 4, ({ deploy, speed }) => [deploy?.product, deploy?.inPlace ? 1 : undefined,
      deploy ? Math.ceil(deploy.seconds * 16) : undefined, speed > 0 ? Math.round(speed * 10000) : undefined]),
    chain('simProfileFact', 'field: i64', 'i64', '0', profileValues.flatMap((value, index) =>
      value ? [[`field == ${index}`, value] as const] : [])),
  ].join('\n') + '\n'
}
// Read-back accessors: sim-only Galaxy over the core's own globals.
const ACCESSORS = `
int Sim_SiteCount() { return libCCAI_SiteCount; }
// One accessor for both coordinates (axis 0 x, 1 y): the projection takes 256 functions at most.
fixed Sim_SiteAt(int site, int axis) { if (axis == 0) { return libCCAI_SiteX[site]; } return libCCAI_SiteY[site]; }
// A site's facts by number: 0 valid (1/0), 1 start, 2 minerals, 3 geysers, 4 path cost.
int Sim_SiteInfo(int site, int what) {
    if (what == 0) { if (libCCAI_SiteValid[site]) { return 1; } return 0; }
    if (what == 1) { return libCCAI_SiteStart[site]; }
    if (what == 2) { return libCCAI_SiteMinerals[site]; }
    if (what == 3) { return libCCAI_SiteGeysers[site]; }
    return libCCAI_SitePathCost[site];
}
int Sim_ResourceSite(int index) { return libCCAI_SiteResourceSite[index]; }
int Sim_AreaCount() { return libCCAI_AreaCount; }
int Sim_AreaGrid(int axis) { if (axis == 0) { return libCCAI_AreaGW; } return libCCAI_AreaGH; }
int Sim_AreaAt(int cell) { return libCCAI_AreaOf[cell]; }
fixed Sim_AreaCenter(int area, int axis) { if (axis == 0) { return libCCAI_AreaCenterX[area]; } return libCCAI_AreaCenterY[area]; }
// An area's facts: 0 cells, 1 site, 2 peak.
int Sim_AreaInfo(int area, int what) {
    if (what == 0) { return libCCAI_AreaCellCount[area]; }
    if (what == 1) { return libCCAI_AreaSite[area]; }
    return libCCAI_AreaPeak[area];
}
int Sim_BasinCount() { return libCCAI_BasinCount; }
int Sim_LinkCount() { return libCCAI_LinkCount; }
// A link's facts: 0 area A, 1 area B, 2 width, 3 walk; its place by axis.
int Sim_LinkInfo(int link, int what) {
    if (what == 0) { return libCCAI_LinkA[link]; }
    if (what == 1) { return libCCAI_LinkB[link]; }
    if (what == 2) { return libCCAI_LinkWidth[link]; }
    return libCCAI_LinkWalk[link];
}
fixed Sim_LinkAt(int link, int axis) { if (axis == 0) { return libCCAI_LinkX[link]; } return libCCAI_LinkY[link]; }
int Sim_RouteArea(int index) { return libCCAI_RouteArea[index]; }
int Sim_RouteLink(int index) { return libCCAI_RouteLink[index]; }
fixed Sim_RouteCost() { return libCCAI_RouteCost; }
// The economy: a player's starting units and money, its model, then whole seconds of the AI and
// the world together.
void Sim_EcoMoney(int player, int minerals, int gas) { SimEco_Money(player, minerals, gas); }
void Sim_EcoUnits(int player, int type, int count, fixed x, fixed y) { SimEco_Start(player, type, count, x, y); }
bool Sim_EcoBegin(int player, int gasWanted) {
    if (!libCCAI_gf_ModelBegin(player)) { return false; }
    libCCAI_gf_EcoBegin(player);
    libCCAI_gf_ArmyBegin(player);
    libCCAI_EcoGasWanted[player] = gasWanted;
    return true;
}
int Sim_ModelType(int player, int role) { return libCCAI_ModelType[player * 8 + role]; }
// The role facts share one entry point to fit the UVB function limit.
int Sim_ModelFact(int player, int role, int field) {
    int slot;
    slot = player * 8 + role;
    if (field == 0) { return libCCAI_ModelCostA[slot]; }
    if (field == 1) { return libCCAI_ModelCostB[slot]; }
    if (field == 2) { return libCCAI_ModelSupply[slot]; }
    if (field == 3) { return libCCAI_ModelProvides[slot]; }
    if (field == 4) { return libCCAI_ModelTime[slot]; }
    if (field == 5) { return libCCAI_ModelKind[slot]; }
    if (libCCAI_ModelConsumes[slot]) { return 1; }
    return 0;
}
int Sim_ModelMaker(int player, int role, int k) { return libCCAI_ModelMaker[(player * 8 + role) * 4 + k]; }
int Sim_EcoTime() { return libCCAI_port_Time(); }
int Sim_EcoStock(int player, int kind) { return libCCAI_port_Stock(player, kind); }
int Sim_EcoGathered(int player, int kind) { return SimEco_Gathered[player * 2 + kind]; }
int Sim_EcoSupply(int player, bool used) {
    if (used) { return libCCAI_port_SupplyUsed(player); }
    return libCCAI_port_SupplyCap(player);
}
int Sim_EcoCapacity(int player) { return libCCAI_EcoCapacity[player]; }
int Sim_EcoCount(int player, int role, bool ready) {
    int u;
    int count;
    count = 0;
    for (u = 0; u < SimEco_UnitTotal; u += 1) {
        if (SimEco_Owner[u] == player && libCCAI_gf_ModelRole(player, SimEco_Type[u]) == role && SimEco_Ready[u] == ready) { count += 1; }
    }
    return count;
}
int Sim_EcoIdle(int player) {
    int u;
    int count;
    count = 0;
    for (u = 0; u < SimEco_UnitTotal; u += 1) {
        if (SimEco_Owner[u] == player && SimEco_Gathers[u] && SimEco_Act[u] == SimEco_ACT_Idle) { count += 1; }
    }
    return count;
}
// Worker-seconds left idle right after the AI's step: it had its chance and gave no order.
int Sim_IdleSeconds;
// Seconds in which a worker was wanted and paid for, something stood ready to train it, and
// only supply was missing.
int Sim_BlockedSeconds;
bool Sim_EcoMakerFree(int player) {
    int u;
    for (u = 0; u < SimEco_UnitTotal; u += 1) {
        if (SimEco_Owner[u] == player && SimEco_Ready[u] && SimEco_Queue[u] == 0 && libCCAI_gf_ModelIsMaker(player, libCCAI_ROLE_Worker, SimEco_Type[u])) { return true; }
    }
    return false;
}
void Sim_EcoRun(int player, int seconds) {
    int s;
    for (s = 0; s < seconds; s += 1) {
        libCCAI_gf_EcoStep(player);
        libCCAI_gf_ArmyStep(player);
        Sim_IdleSeconds += Sim_EcoIdle(player);
        if (libCCAI_EcoWorkers[player] + libCCAI_EcoQueued[player] < libCCAI_gf_EcoWorkerTarget(player)
            && libCCAI_port_SupplyUsed(player) + libCCAI_ModelSupply[player * 8 + libCCAI_ROLE_Worker] > libCCAI_port_SupplyCap(player)
            && libCCAI_port_Stock(player, 0) >= libCCAI_ModelCostA[player * 8 + libCCAI_ROLE_Worker] && Sim_EcoMakerFree(player)) { Sim_BlockedSeconds += 1; }
        SimEco_Tick(8);
        SimEco_Tick(8);
    }
}
int Sim_EcoLostSeconds(bool blocked) {
    if (blocked) { return Sim_BlockedSeconds; }
    return Sim_IdleSeconds;
}
int Sim_EcoMostOnNode(int player, bool gas) {
    int k;
    int most;
    most = 0;
    for (k = 0; k < libCCAI_SiteResourceCount; k += 1) {
        if (libCCAI_SiteResourceGas[k] == gas && libCCAI_NodeWorkers[k] > most) { most = libCCAI_NodeWorkers[k]; }
    }
    return most;
}
int Sim_EcoUnitTotal() { return SimEco_UnitTotal; }
int Sim_EcoDeployments(int player) { return SimEco_Deployments[player]; }
// The role of a unit that is still there; 0 for anything else.
int Sim_EcoUnitRole(int uid) {
    if (SimEco_Owner[uid] < 0) { return 0; }
    return libCCAI_gf_ModelRole(SimEco_Owner[uid], SimEco_Type[uid]);
}
bool Sim_EcoUnitReady(int uid) { return SimEco_Ready[uid]; }
fixed Sim_EcoUnitAt(int uid, bool y) {
    if (y) { return SimEco_Y[uid]; }
    return SimEco_X[uid];
}
int Sim_EcoSiteOwner(int site) { return libCCAI_SiteOwner[site]; }
bool Sim_ResourceWall(int index) { return libCCAI_SiteResourceWall[index]; }
`
const FUEL = Number(process.env.SITES_FUEL ?? '50000000')
const toFixed = (value: number) => ({ fixed64: BigInt(Math.round(value * 2 ** 32)) })
const fromFixed = (value: unknown) => Number((value as { fixed64: bigint }).fixed64) / 2 ** 32

/** Select the fixture's closed call graph before compiling to the bounded UVB format. */
async function reachableSimulationSource(source: string, roots: string[]) {
  const require = createRequire(pathToFileURL(`${MODDING}multiverse/package.json`))
  const { luaSyntax } = await import(pathToFileURL(require.resolve('modkit-extension-lua/syntax')).href)
  const parsed = (await luaSyntax()).parse(source, 'luau')
  assert.equal(parsed.errors.length, 0, 'The projected simulation must be valid Luau')
  const functions = new Map<string, { range: readonly [number, number]; body: unknown }>()
  for (const node of parsed.chunk.body) {
    if (node.type !== 'AstStatFunction' || node.name.type !== 'AstExprName') continue
    const name = node.name.name
    assert.ok(!functions.has(name), `Duplicate simulation function: ${name}`)
    functions.set(name, { range: node.range, body: node.func.body })
  }
  const pending = [...roots]
  const reachable = new Set<string>()
  for (const name of pending) {
    if (reachable.has(name)) continue
    const fn = functions.get(name)
    if (!fn) throw new Error(`Missing simulator function: ${name}`)
    reachable.add(name)
    const subtree: unknown[] = [fn.body]
    while (subtree.length > 0) {
      const node = subtree.pop()
      if (!node || typeof node !== 'object') continue
      const fields = node as Record<string, unknown>
      if (fields.type === 'AstExprCall' && fields.func && typeof fields.func === 'object') {
        const target = fields.func as Record<string, unknown>
        if (target.type === 'AstExprName' && typeof target.name === 'string' && functions.has(target.name)) {
          pending.push(target.name)
        }
      }
      for (const child of Object.values(fields)) subtree.push(child)
    }
  }
  const parts = []
  let end = 0
  for (const [name, { range: [first, last] }] of functions) {
    if (reachable.has(name)) continue
    parts.push(source.slice(end, first), source.slice(first, last).replace(/[^\r\n]/gu, ' '))
    end = last
  }
  parts.push(source.slice(end))
  return { text: parts.join(''), kept: reachable.size, total: functions.size }
}

/** Compile and verify one simulation image, then start a clean kernel for each case. */
async function prepareSimulation(standIns: string, world?: { document: unknown; withRoster: boolean },
  campaign?: { profile?: CatalogFacts['profile']; typeCount: number; wasm: Uint8Array; openingHallFood: number
    technology?: boolean; carrier?: boolean; traceSupply?: boolean; yard?: boolean; autonomous?: CatalogFacts; production?: boolean;
    researchReplay?: boolean; chainResearch?: boolean; rankResearch?: boolean; morphReplay?: boolean; lossDrill?: boolean; economySites?: number }) {
  const projection = await blizzard('galaxy/services/runtime/boolean-projection.ts')
  const authored = await blizzard('runtime/services/galaxy-authored-profile.ts')
  const { compileLuau } = await multiverse('runtime/compiler/index.ts')
  const { reuseModuleConstants } = await multiverse('runtime/compiler/constants.ts')
  const { SIGNED32_ARITHMETIC_LUAU_SOURCE } = await multiverse('runtime/compiler/signed-integer.ts')
  const { encodeUvb } = await multiverse('specs/tools/uvb-binary.mjs')
  const { decodeCanonicalValue, encodeCanonicalValue } = await multiverse('specs/tools/uv-value.mjs')
  const composition = await multiverse('runtime/test/verified-composition.ts')
  const { compileVerifiedScalarBindings } = await multiverse('runtime/host/bindings.ts')
  const { KernelBridge } = await multiverse('runtime/host/kernel.ts')
  const { runtimeArtifactPaths } = await multiverse('runtime/tools/kernel-artifacts.ts')
  const registry = JSON.parse(readFileSync(`${MODDING}multiverse/specs/runtime/intrinsics.v1.json`, 'utf8'))

  let simulatedPort = galaxy('sim/SimEconomy.galaxy')
  const autonomous = campaign?.autonomous
  const extendedResearch = !!campaign?.rankResearch && !campaign.researchReplay
  const specialGas = autonomous?.types.flatMap((t, i) =>
    t.resource === 2 && t.harvestable === false ? ['type != ' + i] : []) ?? []
  if (specialGas.length) {
    const ordinary = 'bool libCCAI_port_TypeHarvestable(int type) { return libCCAI_port_TypeResource(type) == 2; }'
    assert.ok(simulatedPort.includes(ordinary))
    simulatedPort = simulatedPort.replace(ordinary,
      'bool libCCAI_port_TypeHarvestable(int type) { return libCCAI_port_TypeResource(type) == 2 && ' + specialGas.join(' && ') + '; }')
  }
  if (campaign?.yard || autonomous) {
    const noPlacement = /^int libCCAI_port_UnitPreparing\([^\r\n]+\r?\nint libCCAI_port_UnitHolding\([^\r\n]+\r?\nbool libCCAI_port_OrderPlace\([^\r\n]+$/mu
    const directOrder = 'if (carrier == 0) { return SimEco_SendBuilder(uid, type, x, y, -1, own, entry); }'
    assert.ok(noPlacement.test(simulatedPort) && simulatedPort.includes(directOrder), 'Missing construction port')
    simulatedPort = simulatedPort.replace(noPlacement, () => galaxy('sim/SimYard.galaxy'))
      .replace(directOrder, autonomous && !autonomous.yards?.length ? directOrder :
        'if (carrier == 0) { return SimYard_Prepare(uid, type, own, entry); }')
    if (autonomous) {
      // Single-player mobile scenarios. Resource slots and
      // technology gates retain their original bounds, only uid-indexed tables shrink.
      const capacity = rosterCapacity(autonomous, extendedResearch)
      simulatedPort = simulatedPort.replace('const int SimEco_UnitLimit = 512;', 'const int SimEco_UnitLimit = ' + capacity + ';')
        .replace(/\[512\] (SimEco_(?!Node)|SimYard_)/gu, '[' + capacity + '] $1')
      const registrations = autonomous.yards!.map(y =>
        '    if (maker == ' + y.maker + ' && entry == ' + y.entry + ') { return Sim_EcoYardConfigure(uid, maker, entry, ' +
        Math.ceil(y.seconds * 16) + ', ' + (y.readyAny?.[0] ?? 0) + ', ' + (y.readyAny?.[1] ?? 0) + '); }')
      const weapons = autonomous.types.flatMap((type, i) => type.combat?.hits ?
        ['    if (type == ' + i + ') { return ' + type.combat.hits + '; }'] : [])
      const ids = new Map(autonomous.types.map((type, i) => [type.id, i]))
      const hints = autonomous.types.flatMap(({ glossary }, i) => {
        if (!i || !glossary) return []
        return [...new Set([...glossary.strong, ...glossary.weak])].flatMap(id => {
          const foe = ids.get(id)
          const score = Number(glossary.strong.includes(id)) - Number(glossary.weak.includes(id))
          return foe && score ? [`    if (type == ${i} && foe == ${foe}) { return ${score}; }`] : []
        })
      })
      const batches = autonomous.types.flatMap((type, maker) => type.makes.flatMap((m, entry) =>
        m.kind === 'train' && m.count > 1 ? ['    if (SimEco_Type[uid] == ' + maker + ' && entry == ' + entry +
          ') { SimEco_BatchSize[uid] = ' + m.count + '; SimEco_BatchFood[uid] = ' + autonomous.types[m.product]!.food * m.count + '; }'] : []))
      simulatedPort = simulatedPort
        .replace('int SimEco_UnitTotal;', 'int SimEco_UnitTotal;\nint[' + capacity + '] SimYard_TrainedBy;')
        .replace('SimEco_Timer[made] = libCCAI_port_MakeTime(SimEco_Type[u],',
          'SimYard_TrainedBy[made] = u + 1;\n    SimEco_Timer[made] = libCCAI_port_MakeTime(SimEco_Type[u],')
        .replace(/^( +)(if \(SimEco_Spawn\(SimEco_Owner\[u\], SimEco_QueueType\[u\],[^\r\n]+)$/mu,
          '$1$2\n$1SimYard_TrainedBy[SimEco_UnitTotal - 1] = u + 1;')
        .replace('return SimYard_PlacedLoop[uid];', 'if (field == 3) { return SimYard_TrainedBy[uid] - 1; }\n    return SimYard_PlacedLoop[uid];')
        .replace('bool SimYard_Prepare(', 'bool SimYard_Select(int uid, int maker, int entry) {\n' +
          registrations.join('\n') + '\n    return false;\n}\nbool SimYard_Prepare(')
        .replace('maker != SimYard_Maker[uid] ||', '!SimYard_Select(uid, maker, entry) || maker != SimYard_Maker[uid] ||')
        .replace('bool libCCAI_port_TypeAttacks(int type) { return false; }',
          'int SimYard_Hits(int type) {\n' + weapons.join('\n') + '\n    return 0;\n}\nbool libCCAI_port_TypeAttacks(int type) { return SimYard_Hits(type) > 0; }')
        .replace('int libCCAI_port_TypeHits(int type) { return 0; }', 'int libCCAI_port_TypeHits(int type) { return SimYard_Hits(type); }')
        .replace('int libCCAI_port_TypeMatchup(int type, int foe) { return 0; }',
          'int libCCAI_port_TypeMatchup(int type, int foe) {\n' + hints.join('\n') + '\n    return 0;\n}')
        .replace('return SimEco_QueueRecipe(uid, type, entry);', batches.join('\n') +
          '\n    if (SimEco_QueueRecipe(uid, type, entry)) { return true; }\n    if (SimEco_Queue[uid] == 0) { SimEco_BatchSize[uid] = 1; }\n    return false;')
        .replace('bool libCCAI_port_UnitBusy(int uid) { return SimEco_Queue[uid] > 0; }',
          'bool libCCAI_port_UnitBusy(int uid) { return SimYard_Release[uid] > 0 || SimEco_Queue[uid] > 0; }')
        .replace(/^(bool libCCAI_port_OrderBuildOn\([^\n]+\{)\r?$/mu, autonomous.yards!.length ?
          '$1\n    if (libCCAI_port_TypeIsStructure(SimEco_Type[uid])) { return false; }' : '$1')
    }
  }
  if (autonomous) assert.ok(simulatedPort.includes('SimYard_TrainedBy[SimEco_UnitTotal - 1] = u + 1;'))
  let technologySource = ''
  if (campaign?.technology) {
    // Do not bring the catalogue gate tables or their call graph into Economy600.
    const quiet = /^\/\/ BEGIN quiet recipe checks[\s\S]*?^\/\/ END quiet recipe checks\r?$/mu
    assert.ok(quiet.test(simulatedPort), 'Missing quiet recipe checks')
    const technology = galaxy('sim/SimTechnology.galaxy')
    const split = technology.indexOf('// Exercise a requested production recipe')
    assert.ok(split > 0, 'Missing technology entry points')
    // Galaxy requires declarations before the orders and the AI that consume them.
    simulatedPort = simulatedPort.replace(quiet, () => technology.slice(0, split))
      .replace('return libCCAI_COND_Have; }', 'if (SimEco_TechForm(type, entry, index, false) < 0) { return libCCAI_COND_Upgrade; } return libCCAI_COND_Have; }')
      .replace('return libCCAI_port_MakeCondForm(type, entry, index); }',
        'int need; need = SimEco_TechForm(type, entry, index, false); if (need < 0) { return 0 - need; } return need; }')
    technologySource = technology.slice(split)
  }
  if (campaign?.production) {
    const warps = productionWarps(autonomous!)
    if (warps.length) {
      const check = 'bool libCCAI_port_TrainRecipeCheck(int uid, int maker, int entry, bool recordStarvation) {'
      const accepted = 'SimEco_Queue[uid] = SimEco_Queue[uid] + 1;'
      assert.ok(simulatedPort.includes(check) && simulatedPort.includes(accepted))
      const recipes = warps.map(w => '    if (maker == ' + w.maker + ' && entry == ' + w.entry + ') { return ' + w.pool + '; }')
      const sources = [...new Set(warps.map(w => '    if (building == ' + w.source + ') { return SimWarp_Wanted == ' + w.pool + '; }'))]
      simulatedPort = simulatedPort.replace(check, () => `int[${warps.length + 1}] SimWarp_Stock;
int SimWarp_Wanted;
// Production600 has one controlled player. Remember each missing product
// for the same interval as EnginePortSC2, including the selected pool.
int[${autonomous!.types.length}] SimWarp_Until;
int[${autonomous!.types.length}] SimWarp_MissingPool;
int SimWarp_Set(int pool, int amount) {
    int old;
    old = SimWarp_Stock[pool];
    SimWarp_Stock[pool] = amount;
    return old;
}
int SimWarp_Pool(int maker, int entry) {
${recipes.join('\n')}
    return 0;
}
${check}
    int pool;
    int product;
    pool = SimWarp_Pool(maker, entry);
    if (pool > 0 && SimWarp_Stock[pool] <= 0) {
        product = libCCAI_port_MakeProduct(maker, entry);
        if (recordStarvation && SimWarp_Until[product] <= libCCAI_port_Time()) {
            SimWarp_Until[product] = libCCAI_port_Time() + 30;
            SimWarp_MissingPool[product] = pool;
        }
        return false;
    }`)
        // As in EnginePortSC2, a quote checks charges independently of lane
        // occupancy. An accepted materialization still owns the entire lane.
        .replace('room = 5;', 'if (!libCCAI_port_TrainRecipeCheck(uid, SimEco_Type[uid], entry, true)) { return false; }\n    room = 5;\n    if (SimWarp_Pool(SimEco_Type[uid], entry) > 0) { room = 1; }')
        .replace(accepted, accepted + '\n    if (SimWarp_Pool(SimEco_Type[uid], entry) > 0) { SimWarp_Stock[SimWarp_Pool(SimEco_Type[uid], entry)] -= 1; SimWarp_Until[type] = 0; }')
        .replace(/^bool libCCAI_port_WarpChargeRecipe\([^\n]+/mu, () => `bool libCCAI_port_WarpChargeRecipe(int player, int maker, int product, int entry) {
    if (product <= 0 || product >= ${autonomous!.types.length}) { return false; }
    if (SimWarp_Until[product] > libCCAI_port_Time()) { SimWarp_Wanted = SimWarp_MissingPool[product]; return true; }
    if (maker == 0) { return false; }
    if (entry >= 0) { SimWarp_Wanted = SimWarp_Pool(maker, entry); return SimWarp_Wanted > 0; }
${warps.map(w => '    if (product == ' + w.product + ' && (maker == 0 || maker == ' + w.maker + ')) { SimWarp_Wanted = ' + w.pool + '; return true; }').join('\n')}
    return false;
}`)
        .replace(/^bool libCCAI_port_ChargeSupplier\([^\n]+/mu, () => `bool libCCAI_port_ChargeSupplier(int player, int building) {
${sources.join('\n')}
    return false;
}`)
    }
    if (autonomous!.productionCaps?.length) {
      const caps = autonomous!.productionCaps.map(({ types, limit }) => {
        assert.ok(types.length && types.every(t => Number.isInteger(t) && t > 0 && t < autonomous!.types.length))
        assert.ok(Number.isSafeInteger(limit) && limit >= 0)
        const member = (expr: string) => types.map(t => expr + ' == ' + t).join(' || ')
        return `    if (${member('product')}) {
        count = quantity;
        for (u = 0; u < SimEco_UnitTotal; u += 1) {
            if (SimEco_Owner[u] != player) { continue; }
            if (${member('SimEco_Type[u]')}) { count += 1; }
            if (${member('SimEco_QueueType[u]')}) { count += SimEco_Queue[u] * SimEco_BatchSize[u]; }
        }
        if (count > ${limit}) { return false; }
    }`
      })
      const check = 'bool libCCAI_port_TrainRecipeCheck(int uid, int maker, int entry, bool recordStarvation) { return true; }'
      const queue = 'room = 5;'
      assert.ok(simulatedPort.includes(check) && simulatedPort.includes(queue))
      simulatedPort = simulatedPort.replace(check, () => `bool SimProd_UnderCap(int player, int product, int quantity) {
    int u;
    int count;
${caps.join('\n')}
    return true;
}
bool libCCAI_port_TrainRecipeCheck(int uid, int maker, int entry, bool recordStarvation) {
    return SimProd_UnderCap(SimEco_Owner[uid], libCCAI_port_MakeProduct(maker, entry), 1);
}`).replace(queue, 'if (!SimProd_UnderCap(owner, type, SimEco_BatchSize[uid])) { return false; }\n    ' + queue)
    }
    const batchFacts = autonomous!.types.flatMap((type, maker) => type.makes.flatMap((m, entry) => {
      if (m.kind !== 'train' || m.count <= 1) return []
      // Homogeneous batches only. Preserve product identity in the high bits so the
      // composition census can query the same order for every candidate type.
      assert.ok(m.batch?.payUnitCost && m.batch.fee.every(v => !v) &&
        m.batch.products.length === m.count && m.batch.products.every(t => t === m.product))
      assert.ok(Number.isInteger(m.product) && m.product > 0 && m.product < 32768 && m.count < 256)
      const food = -autonomous!.types[m.product]!.food * m.count
      assert.ok(Number.isInteger(food) && food >= 0 && food < 256)
      return ['if (maker == ' + maker + ' && entry == ' + entry + ') { return ' + (m.product * 65536 + m.count * 256 + food) + '; }']
    }))
    simulatedPort = simulatedPort
      .replace('int libCCAI_port_TrainBatch(int uid, int type, int maker, int entry) { return 0; }',
        'int libCCAI_port_TrainBatch(int uid, int type, int maker, int entry) {\n' + batchFacts.join('\n') + '\nreturn 0; }')
      .replace('int kind) { return perUnit; }', 'int kind) { if (batch > 0) { return perUnit * ((batch / 256) % 256); } return perUnit; }')
      .replace('int perUnit) { return perUnit; }', 'int perUnit) { if (batch > 0) { return batch % 256; } return perUnit; }')
      .replace('TrainBatchCount(int batch, int type) { return 1; }', 'TrainBatchCount(int batch, int type) { if (batch == 0) { return 1; } if (batch / 65536 != type) { return 0; } return (batch / 256) % 256; }')
      .replace('if (SimYard_First[uid] > 0)', 'if (!SimEco_RecipeUnlocked(player, uid, maker, entry)) { return false; }\n    if (SimYard_First[uid] > 0)')
      .replace('if (libCCAI_port_TypeIsStructure(SimEco_Type[uid])) { return false; }',
        'if (libCCAI_port_TypeIsStructure(SimEco_Type[uid])) {\n' +
        '        if (entry < 0 || maker != SimEco_Type[uid]) { maker = SimEco_Type[uid]; entry = libCCAI_port_MakeFind(maker, type, libCCAI_MAKE_Build); }\n' +
        '        return entry >= 0 && libCCAI_port_TypeResource(type) == 2 && resource >= 0 && resource < SimEco_ResourceTotal && libCCAI_port_ResourceIsGas(resource) && SimEco_NodeStructure[resource] == 0 && SimYard_Prepare(uid, type, maker, entry);\n    }')
      .replace('bool libCCAI_port_OrderPlaceOn(int uid, int type, int resource) { return false; }', () => galaxy('sim/SimProduction.galaxy'))
      .replace(/^bool libCCAI_port_(UpgradeBegun|UpgradeQueued|OrderResearchRecipe)\([^\n]+\{ return false; \}\r?$/gmu, '')
      .replace('bool libCCAI_port_UpgradeDone(int player, int upgrade) { return false; }',
        'bool libCCAI_port_UpgradeDone(int player, int upgrade);')
      .replace('int SimEco_UnitTotal;', 'int SimEco_UnitTotal;\nint SimStudy_Start;\nint SimStudy_End;\nint SimStudy_Lab;\n' +
        'const int SimResearch_Types = ' + autonomous!.types.length + ';\nint[' + (autonomous!.types.length * 16) +
        '] SimResearch_Maker;\nint[' + (autonomous!.types.length * 16) + '] SimResearch_At;\nint[' +
        (autonomous!.types.length * 16) + '] SimResearch_DoneAt;\nint[' +
        rosterCapacity(autonomous!, extendedResearch) + '] SimResearch_Finish;\nint[' +
        rosterCapacity(autonomous!, extendedResearch) + '] SimProd_Order;')
      .replace('SimEco_QueueEntry[uid] = entry;', 'SimEco_QueueEntry[uid] = entry;\n    SimProd_Order[uid] = (SimEco_Loop + 1) * 256 + entry;')
      .replace('int libCCAI_port_UnitQueue(int uid) {', 'int libCCAI_port_UnitQueue(int uid) { if (SimResearch_Finish[uid] > SimEco_Loop) { return 1; }')
      .replace('bool libCCAI_port_UnitIdle(int uid) { return ', 'bool libCCAI_port_UnitIdle(int uid) { return SimResearch_Finish[uid] <= SimEco_Loop && ')
      .replace('bool libCCAI_port_UnitBusy(int uid) { return ', 'bool libCCAI_port_UnitBusy(int uid) { return SimResearch_Finish[uid] > SimEco_Loop || ')
      .replace('if (owner < 0 || !SimEco_Ready[uid] ||',
        'if (owner < 0 || SimResearch_Finish[uid] > SimEco_Loop || !SimEco_Ready[uid] ||')
      .replace('return SimYard_Release[uid] > 0 || SimEco_Queue[uid] > 0;', 'return SimYard_Release[uid] > 0 || libCCAI_port_UnitQueue(uid) > 0;')
    technologySource += '\n' + galaxy('sim/ProductionAccess.galaxy')
    simulatedPort = productionMorphPort(simulatedPort, autonomous!)
  }
  if (campaign?.profile?.call) {
    const noCall = /^bool libCCAI_port_OrderCall\([^\r\n]+\) \{ return false; \}$/mu
    assert.ok(noCall.test(simulatedPort), 'Missing unused builder call port')
    const builder = galaxy('sim/SimBuilderCall.galaxy')
    simulatedPort = PROFILE_PORT + simulatedPort.replace(noCall, () => campaign.production ?
      builder.replace('SimEco_BuildersCalled[player] += 1;', 'SimYard_TrainedBy[SimEco_UnitTotal - 1] = uid + 1;\n    SimEco_BuildersCalled[player] += 1;') : builder)
  }
  if (campaign?.rankResearch) technologySource += '\n' + rankedResearchSource(autonomous!)
  const strategy = process.argv[2] === '--strategy'
  if (strategy) {
    // The economy port has no combat. Record requests at that boundary without
    // advancing positions, accepting the commands or simulating damage.
    simulatedPort = 'int SimOrders; fixed SimOrderX; fixed SimOrderY; fixed SimDoorY; int SimGuard; bool SimIntel; bool SimVisible;\n' + simulatedPort
      .replace('bool libCCAI_port_TypeAttacks(int type) { return false; }', 'bool libCCAI_port_TypeAttacks(int type) { return type != 3; }')
      .replace('bool libCCAI_port_SeenStructure(int index) { return false; }', 'bool libCCAI_port_SeenStructure(int index) { return SimIntel; }')
      .replace('bool libCCAI_port_Visible(int player, fixed x, fixed y) { return true; }',
        'bool libCCAI_port_Visible(int player, fixed x, fixed y) { return !SimIntel || SimVisible; }')
      .replace('int libCCAI_port_TypeFight(int type, int what) { return 0; }',
        'int libCCAI_port_TypeFight(int type, int what) { if (type == 5) { return 0; } if ((what == 0 && type != 4) || (what == 1 && type == 4)) { return 10; } return 0; }')
      .replace('fixed libCCAI_port_SeenX(int index) { return 0.0; }',
        'fixed libCCAI_port_SeenX(int index) { if (!SimIntel) { return 71.0; } if (index == 0) { return 40.0; } if (index == 1) { return 60.0; } return 44.0; }')
      .replace('fixed libCCAI_port_SeenY(int index) { return 0.0; }',
        'fixed libCCAI_port_SeenY(int index) { if (SimIntel) { return 70.0; } return SimDoorY + 24.0 * IntToFixed(index); }')
      .replace('int libCCAI_port_SeenType(int index) { return 0; }',
        'int libCCAI_port_SeenType(int index) { if (SimIntel && index < 2) { return 3; } return SimGuard; }')
      .replace('void libCCAI_port_ArmyAttackTo(int uid, fixed x, fixed y, bool refresh) {}',
        'void libCCAI_port_ArmyAttackTo(int uid, fixed x, fixed y, bool refresh) { SimOrders += 1; SimOrderX = x; SimOrderY = y; }')
      .replace('bool libCCAI_port_OrderMove(int uid, fixed x, fixed y) { return false; }',
        'bool libCCAI_port_OrderMove(int uid, fixed x, fixed y) { SimOrders -= 1; SimOrderX = x; SimOrderY = y; return false; }')
  }
  let strategyAccess = strategy ? galaxy('sim/StrategyAccess.galaxy') : ''
  if (strategy && !galaxy('Army.galaxy').includes('bool libCCAI_gf_ArmyReviewAdvance(')) {
    assert.ok(process.argv.includes('--observe'), 'The old ArmyAdvance can only be measured as a control')
    strategyAccess = strategyAccess.replace('libCCAI_gf_ArmyReviewAdvance(1, 100, tx, ty);',
      'libCCAI_gf_ArmyAdvance(1, x, y, tx, ty);')
  }
  let commonAccess = ACCESSORS
  if (campaign?.economySites) {
    // One observation per producer in the existing dispatch scan, after economy,
    // technology and competing orders have taken their reserves. No second recipe scan.
    simulatedPort += '\nint SimPlan_Open;\nint SimPlan_Considered;\nint SimPlan_Issued;\nint SimPlan_Refused;\nbool[480] SimPlan_Funded;\nint[8] SimPlan_Reasons;\nint[512] SimPlan_Pick;\nint[5] SimPlan_Idle;\nint SimPlan_HoldA;\nint SimPlan_HoldB;\nint SimPlan_HoldRoom;\n'
    // Capture the stock change inside the successful queue transaction. The
    // order stamp identifies one recipe per producer per step. Fail closed
    // if a second recipe would overwrite the receipt on the same tick.
    const debit = 'SimEco_Stock[owner * 2] -= libCCAI_port_TypeCost(type, 0) * SimEco_BatchSize[uid];'
    const stamp = 'SimProd_Order[uid] = (SimEco_Loop + 1) * 256 + entry;'
    for (const marker of [debit, stamp])
      assert.equal(simulatedPort.split(marker).length, 2, 'Queue transaction marker changed: ' + marker)
    assert.ok(simulatedPort.indexOf(debit) < simulatedPort.indexOf(stamp))
    const size = rosterCapacity(autonomous!, extendedResearch)
    simulatedPort = simulatedPort
      .replace('] SimProd_Order;', '] SimProd_Order;\nint[' + size + '] SimProd_Minerals;\nint[' + size + '] SimProd_Gas;')
      .replace(debit, `SimProd_Minerals[uid] = SimEco_Stock[owner * 2];
    SimProd_Gas[uid] = SimEco_Stock[owner * 2 + 1];
    ${debit}`)
      .replace(stamp, `SimProd_Minerals[uid] -= SimEco_Stock[owner * 2];
    SimProd_Gas[uid] -= SimEco_Stock[owner * 2 + 1];
    if (SimProd_Order[uid] / 256 == SimEco_Loop + 1) { SimProd_Minerals[uid] = -1; }
    ${stamp}`)
    // Count only cargo credited to the stockpile. The node's assigned site comes from MapSites.
    const credit = 'SimEco_Gathered[owner * 2 + kind] = SimEco_Gathered[owner * 2 + kind] + SimEco_Cargo[u];'
    assert.ok(simulatedPort.includes(credit))
    // One slot per resource node, bounded like the other node tables (a real map has hundreds).
    simulatedPort = simulatedPort.replace('int[32] SimEco_Gathered;', 'int[32] SimEco_Gathered;\nint[512] SimEco_Delivered;')
      .replace(credit, credit + '\n        SimEco_Delivered[node] += SimEco_Cargo[u];')
    commonAccess = commonAccess.replace('int Sim_EcoIdle(int player) {', 'int Sim_WorkerSeconds;\nint Sim_EcoIdle(int player) {')
      .replace('SimEco_Gathers[u] && SimEco_Act[u] == SimEco_ACT_Idle) { count += 1; }',
        'SimEco_Gathers[u] && SimEco_Ready[u]) { Sim_WorkerSeconds += 1; if (SimEco_Act[u] == SimEco_ACT_Idle) { count += 1; SimPlan_Idle[SimPlan_Pick[u]] += 1; } SimPlan_Pick[u] = 0; }')
    technologySource += `
int Sim_ProductionSite(int site, int field) {
    int i;
    int amount;
    int at;
    int maker;
    int recipe;
    int batch;
    int costA;
    int costB;
    int food;
    int room;
    if (field == 0) { return libCCAI_SiteCount; }
    // Producer site: the best wanted batch this ready line could queue now, by the
    // dispatch's own recipe, batch price, supply and weight. 0 no wanted recipe on this
    // line, 1 short of minerals, 2 minerals enough but short of gas, 3 short of supply,
    // 4 held by a reserve of the dispatch budget, 5 funded from that budget.
    if (field == 37) { return libCCAI_gf_ArmyMoney(1, libCCAI_ArmyKeep[1]) - SimPlan_HoldA; }
    if (field == 38) { return libCCAI_gf_EcoSpendableGas(1) - SimPlan_HoldB; }
    // Can the dispatch budget pay one unit of a wanted option that has a ready recipe somewhere?
    if (field == 39) {
        for (at = 30; at < 30 + libCCAI_OptCount[1]; at += 1) {
            if (libCCAI_OptWeight[at] > 0 && libCCAI_OptReady[at] &&
                libCCAI_gf_ArmyMoney(1, libCCAI_ArmyKeep[1]) - SimPlan_HoldA >= libCCAI_OptCostA[at] &&
                libCCAI_gf_EcoSpendableGas(1) - SimPlan_HoldB >= libCCAI_OptCostB[at]) { return 1; }
        }
        return 0;
    }
    if (field == 36) {
        if (!libCCAI_port_UnitReady(site)) { return 0; }
        maker = libCCAI_port_UnitType(site);
        room = libCCAI_port_SupplyCap(1) - libCCAI_port_SupplyUsed(1);
        amount = 0;
        for (at = 30; at < 30 + libCCAI_OptCount[1]; at += 1) {
            if (libCCAI_OptWeight[at] <= 0) { continue; }
            recipe = libCCAI_gf_ArmyMatchRecipe(1, site, at, maker, false);
            if (recipe < 0) { continue; }
            batch = libCCAI_port_TrainBatch(site, libCCAI_OptType[at], maker, recipe);
            costA = libCCAI_port_TrainBatchCost(batch, libCCAI_OptCostA[at], 0);
            costB = libCCAI_port_TrainBatchCost(batch, libCCAI_OptCostB[at], 1);
            food = libCCAI_port_TrainBatchSupply(batch, libCCAI_OptSupply[at]);
            if (libCCAI_port_Stock(1, 0) < costA) { i = 1; }
            else if (libCCAI_port_Stock(1, 1) < costB) { i = 2; }
            else if (food > 0 && room < food) { i = 3; }
            else if (libCCAI_gf_ArmyMoney(1, libCCAI_ArmyKeep[1]) - SimPlan_HoldA < costA ||
                libCCAI_gf_EcoSpendableGas(1) - SimPlan_HoldB < costB || (food > 0 && room - SimPlan_HoldRoom < food)) { i = 4; }
            else { i = 5; }
            amount = MaxI(amount, i);
        }
        return amount;
    }
    if (field == 1) { return Sim_WorkerSeconds; }
    if (field == 2) { return libCCAI_EcoBaseLimit[1]; }
    if (field == 3) {
        if (libCCAI_SiteOwner[site] == 2 && libCCAI_SiteHallReady[site]) { return 1; }
        return 0;
    }
    if (field == 6) { return libCCAI_port_SupplyMax(1); }
    if (field == 7) { return SimPlan_Open; }
    if (field == 8) { return SimPlan_Considered; }
    if (field == 9) { return SimPlan_Issued; }
    if (field == 10) { return SimPlan_Refused; }
    if (field >= 11 && field <= 18) { return SimPlan_Reasons[field - 11]; }
    if (field >= 19 && field <= 23) { return SimPlan_Idle[field - 19]; }
    if (field == 24) { return Sim_IdleSeconds; }
    if (field == 25) { return Sim_BlockedSeconds; }
    if (field == 26) { return SimProd_Minerals[site]; }
    if (field == 27) { return SimProd_Gas[site]; }
    if (field == 28) { return libCCAI_EcoWorkers[1]; }
    if (field == 29) { return libCCAI_gf_EcoWorkerTarget(1); }
    amount = 0;
    for (i = 0; i < SimEco_ResourceTotal; i += 1) {
        if (libCCAI_SiteResourceSite[i] == site + 1 && libCCAI_port_ResourceIsGas(i) == (field == 5)) {
            if (field <= 5) { amount += SimEco_Delivered[i]; }
            else if (field == 30) { amount += Sim_ResourceStart(i); }
            else if (field == 31) { amount += libCCAI_port_ResourceAmount(i); }
            else if (field == 32) {
                if (libCCAI_port_ResourceAmount(i) > 0) { amount += 1; }
            }
            else if (libCCAI_gf_EcoNodeUsable(1, i)) {
                if (field == 33) { amount += libCCAI_gf_EcoNodeRoom(1, i); }
                if (field == 34) { amount += libCCAI_NodeWorkers[i]; }
                if (field == 35) { amount += MaxI(0, libCCAI_gf_EcoNodeRoom(1, i) - libCCAI_NodeWorkers[i]); }
            }
        }
    }
    return amount;
}
`
  }
  // Last, over every other rewrite of the queue. Nothing changes for a faction without add-ons, local conditions or parallel lanes.
  if (campaign?.production) ({ source: simulatedPort, access: technologySource } =
    lanesPort(localPort(addonsPort(simulatedPort, autonomous!, () => galaxy('sim/SimAddons.galaxy')), autonomous!, () => galaxy('sim/SimBuffs.galaxy')), technologySource, autonomous!, () => galaxy('sim/SimLanes.galaxy')))
  const accessorsSource = commonAccess + strategyAccess + (campaign && !campaign.technology ? CAMPAIGN_ACCESSOR : '') +
    (campaign?.openingHallFood ? OPENING_SUPPLY_ACCESSORS : '') +
    technologySource
  const unitLimit = simulatedPort.match(/^const int SimEco_UnitLimit = (\d+);$/m)?.[1]
  assert.ok(unitLimit, 'SimEconomy must declare its unit limit')
  const portRoles = galaxy('PortRoles.galaxy').replace(/^int\[4096\] libCCAI_port_UnitBorn;$/mu,
    `int[${unitLimit}] libCCAI_port_UnitBorn;`)
  const typeCount = campaign?.typeCount ?? 2048
  const unitModel = galaxy('UnitModel.galaxy').replace(/^int\[2048\] libCCAI_TypeClass;$/mu,
    `int[${typeCount}] libCCAI_TypeClass;`)
  // These tables are indexed only by unit IDs from SimEconomy. Map cells, paths, type IDs and
  // per-player tables keep their original dimensions.
  const unitTables = new Set(['UnitJob', 'UnitNode', 'UnitAirGuard', 'UnitAirInterceptTag', 'UnitAsked', 'UnitAskedAt', 'UnitAskedMaker',
    'UnitAskedEntry', 'UnitAttachAt', 'UnitRestUntil', 'UnitNoAttach', 'UnitWave', 'UnitBornSeen'])
  // The game harness reads these counters; the simulator does not need their write-only increments.
  const armyTrace = [
    'Army(?:Started|FirstAttack|FirstRetreat|Attacks|Retreats|Advances|Waits|LookRisks|LooksFailed|RetreatsDone|RetreatsTimedOut|Looks|Batches|Joined|AirCounter|ChargeSeen|ChargeAsked|ChargeTaken|AimWorkers|DefendPart|GasAddons|ThreatWorth)',
    'Army(?:CostA|CostB|Supply|Time|Support|TargetX|TargetY|Clears)',
    'Tech(?:Attached|Researched|Stuck|Morphs|MorphRejected)|Strat(?:Defences|Recalls|Expansions|Rushes)',
    'Watch(?:Sent|Lost|Alerts|Halls)|ScoutLooked|SitesOpened|WallsMined|EcoDangers',
  ].join('|')
  const economyTrace = '(?:Eco(?:Dangers|Fled|Stepped|ShiftedHallOrders)|DbgHeld(?:Type|Fail|Ok|Role))'
  let army = galaxy('Army.galaxy')
    .replace(/^(int|bool)\[2048\] libCCAI_(ForeMarked|ForeMakers);$/gmu, `$1[${typeCount}] libCCAI_$2;`)
    // SimEconomy never reports visible contacts. Omit the contact lifecycle and its state.
    .replace(/^    libCCAI_gf_ArmyKnow\(player, seen\);\r?$/mu, '')
    .replace(/^void libCCAI_gf_ArmyKnow\([^\r\n]*\) \{\r?\n[\s\S]*?^\}\r?$/mu, strategy ? '$&' : '')
    .replace(/^    libCCAI_gf_ArmyAirReview\(player, count, seen\);\r?$/mu, '')
    .replace(/^void libCCAI_gf_ArmyAirReview\([^\r\n]*\) \{\r?\n[\s\S]*?^\}\r?$/mu, '')
    .replace(/^    bool guardMoved;\r?$/mu, '')
    .replace(/^    guardMoved = libCCAI_gf_ArmyAirGuardPlan\(player, count, seen\);\r?$/mu, '')
    .replace(/^        if \(libCCAI_gf_ArmyAirGuardOrder\(player, u, type, seen, guardMoved\)\) \{ continue; \}\r?$/mu, '')
    // Without visible raids, quiet economy never reserves a counter before a building.
    .replace(/^        if \(!libCCAI_gf_ArmyAirBuildBudget\(player, count,[^{}]+?\)\) \{ return true; \}\r?$/mu, '')
    .replace(/^                    if \(!libCCAI_port_CoreStands\(player, builder, entry\) &&\r?\n[ \t]+!libCCAI_gf_ArmyAirBuildBudget\([^{}]+?\)\) \{ return; \}\r?$/mu, '')
    .replace(/^    libCCAI_KnownReview\[player\] = 0;\r?$/mu, '')
    .replace(/^    libCCAI_gf_FoeLearn\(player, seen\);\r?$/mu, '')
    .replace(/^    libCCAI_gf_FoeResetContacts\(player\);\r?$/mu, '')
    .replace(/^(?:void|bool) libCCAI_gf_Foe(?:Learn|ResetContacts|NoteForm|ConfirmDeath|RecordLoss)\([^\r\n]*\) \{\r?\n[\s\S]*?^\}\r?$/gmu, '')
    .replace(/^(?:int|bool)\[\d+\] libCCAI_(?:Foe(?:Contact\w+|SightForm|LossPending)|Known(?:Review|Scan));\r?$/gmu,
      line => strategy && line.includes('libCCAI_Known') ? line : '')
    .replace(/^[ \t]*if \([^\r\n]+\) \{ (libCCAI_DbgMk\[\d+\]) = \1 \+ 1; \}\r?$/gm, '')
    .replace(/^[ \t]*if \([^\r\n]+\) \{ libCCAI_DbgTrail\[[^\r\n]+; \}\r?$/gm, '')
    .replace(/(libCCAI_Dbg(?:Mk|Pass|Known)\[\d+\]) = \1 \+ 1;/g, '')
    .replace(/^[ \t]*if \(libCCAI_DbgDrops < 4\) \{\r?\n(?:[ \t]*libCCAI_DbgDrops?(?:\[.+?\] = | \+= )[^\r\n]+;\r?\n)+[ \t]*\}/gm, '')
    // Production600 consumes the same budget and supply counters as PortCheckMap.
    .replace(/^void libCCAI_gf_ArmyNote\([^\r\n]*\) \{\r?\n[\s\S]*?^\}\r?$/gm, '')
    .replace(/^[ \t]*libCCAI_gf_ArmyNote\([^\r\n]+\);\r?$/gm, '')
    .replace(/^[ \t]*libCCAI_ArmyLogged\[player\] = 0;\r?$/gm, '')
    .replace(/^[ \t]*if \(pass == 0(?: && recipe == -2)?\) \{ libCCAI_ArmyWhy\[[^\r\n]+; \}\r?$/gm, '')
    .replace(/^[ \t]*libCCAI_ArmyWhy\[[^\r\n]+;\r?$/gm, line =>
      campaign?.production && line.includes('+ candidate]') ? line : '')
    .replace(/^[ \t]*if \(supplyBlocked && !ordered && firstRefusal < 0\) \{ libCCAI_ArmyWhy\[[^\r\n]+; \}\r?$/gm,
      line => campaign?.production ? line : '')
    .replace(/^[ \t]*libCCAI_Army(?:AltOrders|AltCommandOrders|AirStarts)\[player\] = [^;\r\n]+;\r?$/gm, '')
    .replace(/^[ \t]*if \(libCCAI_OptReady\[at\]\) \{ libCCAI_ArmyAirCounter\[player\] = [^;\r\n]+; \}\r?$/gm, '')
    .replace(/^[ \t]*(?:else )?if \([^\r\n]+\) \{ libCCAI_ArmyAlt(?:Command)?Orders\[player\] = [^;\r\n]+; \}\r?$/gm, '')
    .replace(/^int\[\d+\] libCCAI_Army(?:Why|Log(?:ged|Own|Foe)?|AltOrders|AltCommandOrders|AirStarts);\r?$/gm,
      line => campaign?.production && line.includes('ArmyWhy') ? line : '')
    .replace(/^[ \t]*if \(now >= libCCAI_SiteDangerUntil\[k\]\) \{ libCCAI_EcoDangers\[player\] = [^;]+; \}\r?$/gmu, '')
    .replace(new RegExp(`^(?:int|fixed)\\[16\\] libCCAI_(?:${armyTrace});\\r?$`, 'gmu'), '')
    .replace(new RegExp(`^[ \\t]*(?:if \\(libCCAI_(?:${armyTrace})\\[player\\] == 0\\)|else) \\{ libCCAI_(?:${armyTrace})\\[player\\][^;]+; \\}\\r?$`, 'gmu'), '')
    .replace(new RegExp(`libCCAI_(?:${armyTrace})\\[player\\] (?:=|\\+=) [^;]+;`, 'gu'), '')
  assert.ok(!new RegExp(`libCCAI_(?:${armyTrace})\\b`, 'u').test(army), 'A game-only army trace is used by the scenario')
  assert.equal(army.match(/libCCAI_ArmyWhy\[/g)?.length ?? 0, campaign?.production ? 2 : 0, 'Unexpected production counters')
  assert.ok(!/libCCAI_Dbg(?:Mk|Pass|Known|Trail|Drop)\[|libCCAI_DbgDrops\s*[<+]|libCCAI_Army(?:Log(?:ged|Own|Foe)?|AltOrders|AltCommandOrders|AirStarts)\[|libCCAI_gf_ArmyNote\(/.test(army), 'A game-only counter is used by the scenario')
  if (campaign?.economySites) {
    // ArmyRecipe already checked tech and queue-specific limits. This point is
    // reached only for on-plan recipes whose whole batch fits the gas budget.
    const funded = 'if (money >= costA) { workerYield = true; }'
    const released = 'firstRefusal = -1;'
    const closing = 'if (supplyBlocked && !ordered && firstRefusal < 0)'
    const guard = 'if (u + 1 == libCCAI_TechMorphHoldUnit[player] || u == libCCAI_ArmyHoldUnit[player] - 1 || now < libCCAI_UnitRestUntil[u])'
    // Track the exact funded options on this producer. Use the real rejection
    // branches, never infer a reason from an unrelated or unaffordable recipe.
    const resetOption = 'onPlan = libCCAI_OptOn[at];'
    const rejects = [
      '!libCCAI_gf_ArmyAirSpecialistAllowed(player, at, supply))',
      'room - food < airSupplyHold && (libCCAI_OptHits[at] / 2) % 2 == 0)',
      'u != airMaker && libCCAI_ArmyAirGuardSite[player] < 0)',
      'gas - costB < airGasHold &&\n                        (libCCAI_OptHits[at] / 2) % 2 == 0)',
      'libCCAI_OptSupply[at] * total > libCCAI_OptWeight[at] * supply))',
      'libCCAI_OptAirOpportunity[airOption] >= libCCAI_ARMY_AirGasReady)',
    ]
    for (const marker of ['bool workerYield;', 'workerYield = false;', funded, guard, released, closing, resetOption])
      assert.equal(army.split(marker).length, 2, 'Dispatch marker changed: ' + marker)
    const start = army.indexOf(released), end = army.indexOf(closing)
    let selection = army.slice(start, end)
    for (const [index, tail] of rejects.entries()) {
      const marker = tail.replace('\n', selection.includes('\r\n') ? '\r\n' : '\n') + ' { continue; }'
      assert.equal(selection.split(marker).length, 2, 'Missing or ambiguous rejection: ' + tail)
      const code = index + 1
      selection = selection.replace(marker, tail + ` {
                        if (pass == 0 && SimPlan_Funded[at]) {
                            pendingReasons -= 1;
                            if (skipReason == 0) { skipReason = ${code}; }
                            else if (skipReason != ${code}) { skipReason = 7; }
                        }
                        continue;
                    }`)
    }
    army = army.slice(0, start) + selection + army.slice(end)
    // What ArmyProduce holds back from the dispatch budget beyond the spendable stock:
    // technology chains, study and air-counter gas, the first island aircraft's food.
    const dispatchCall = 'libCCAI_gf_ArmyDispatch(player, count, n, now, money, gas, room, supply, islandMaker, gasKeep);'
    assert.equal(army.split(dispatchCall).length, 2, 'Dispatch call changed')
    army = army.replace(dispatchCall, `SimPlan_HoldA = libCCAI_gf_ArmyMoney(player, keep) - money;
    SimPlan_HoldB = libCCAI_gf_EcoSpendableGas(player) - gas;
    SimPlan_HoldRoom = libCCAI_port_SupplyCap(player) - libCCAI_port_SupplyUsed(player) - room;
    ` + dispatchCall)
    army = army.replace('bool workerYield;', 'bool workerYield;\n    bool observePlan;\n    int pendingReasons;\n    int skipReason;')
      .replace(resetOption, resetOption + '\n            SimPlan_Funded[at] = false;')
      .replace('workerYield = false;', 'workerYield = false;\n        observePlan = false;\n        pendingReasons = 0;\n        skipReason = 0;')
      .replace(funded, funded + '\n            if (money >= costA && room >= food && libCCAI_OptWeight[at] > 0) { observePlan = true; SimPlan_Funded[at] = true; pendingReasons += 1; }')
      .replace(guard, 'if (observePlan) { SimPlan_Open += 1; }\n        ' + guard)
      .replace(released, 'if (observePlan) { SimPlan_Considered += 1; }\n        ' + released)
      .replace(closing, `if (observePlan && ordered) { SimPlan_Issued += 1; }
        if (observePlan && !ordered && firstRefusal >= 0) { SimPlan_Refused += 1; }
        if (observePlan && !ordered && firstRefusal < 0) {
            if (pendingReasons != 0) { skipReason = 0; }
            SimPlan_Reasons[skipReason] += 1;
        }
        ` + closing)
  }
  let economy = galaxy('Economy.galaxy')
    // The simulated port has no contacts or fog. Both predicates always return false in this workload.
    .replace(/^(bool libCCAI_gf_Eco(?:HallThreatened|Look)\([^\r\n]*\) \{)[\s\S]*?^\}/gmu, '$1\n    return false;\n}')
  if (campaign?.economySites) {
    // Follow the actual assignment attempt. Only an idle worker at the end
    // of this same step contributes time. A rebalance probe is not a final pick.
    const pick = 'if (node < 0) { node = libCCAI_gf_EcoPick(player, u, spareGas); }'
    const full = 'if (room <= 0 || load >= room) { continue; }'
    const begin = 'gasWorker = taker != 0 && libCCAI_port_UnitType(uid) == taker;'
    const probe = 'next = libCCAI_gf_EcoPick(player, u, 0);'
    for (const marker of [pick, full, begin, probe])
      assert.equal(economy.split(marker).length, 2, 'Worker assignment marker changed: ' + marker)
    economy = economy
      .replace(begin, 'SimPlan_Pick[uid] = 1;\n    ' + begin)
      .replace(full, `if (room > 0 && SimPlan_Pick[uid] == 1) { SimPlan_Pick[uid] = 2; }
            ${full}
            SimPlan_Pick[uid] = 3;`)
      .replace(probe, probe + '\n                    SimPlan_Pick[u] = 0;')
      .replace(pick, pick + '\n        if (node >= 0) { SimPlan_Pick[u] = 4; }')
  }
  if (campaign) {
    // Campaigns run production and economic decisions without issuing combat or scouting orders.
    army = army.replace(/^    libCCAI_gf_(?:ArmyCommand|ScoutStep|WatchStep|ClearStep)\(player, count[^\n]*$/gmu, '')
  }
  if (autonomous) {
    economy = economy.replace(/^int\[4096\] libCCAI_EcoHeld/gmu, 'int[' + unitLimit + '] libCCAI_EcoHeld')
  } else economy = economy
    .replace(/^void libCCAI_gf_Eco(?:Learn|PlaceHeld)\([^\r\n]*\) \{[\s\S]*?^\}\r?$/gmu, '')
    .replace(/^    libCCAI_gf_Eco(?:Learn|PlaceHeld)\(player\);\r?$/gmu, '')
    .replace(/^int\[(?:16|4096)\] libCCAI_Eco(?:Learn(?:At|N)|Held\w+);\r?$/gmu, '')
    .replace(/^    libCCAI_EcoHeldUntil\[player\] = 0;\r?$/mu, '')
  economy = economy
    .replace(/^[^\r\n]*\blibCCAI_DbgB\b[^\r\n]*\/\/ DBG\r?$/gm, '')
    .replace(/^[ \t]*if \([^\r\n]+\) \{ libCCAI_EcoFled\[player\] = [^;]+; \}\r?$/gmu, '')
    .replace(new RegExp(`^int(?:\\[16\\])? libCCAI_${economyTrace};\\r?$`, 'gmu'), '')
    .replace(new RegExp(`libCCAI_${economyTrace}(?:\\[player\\])? (?:=|\\+=) [^;\\r\\n]+;`, 'gu'), '')
  if (!campaign) {
    // The map comparison and stock synthetic fixtures have no mobile constructor workflow.
    economy = economy
      .replace(/^void libCCAI_gf_EcoDeployWithoutHome\([^\r\n]*\) \{[\s\S]*?^\}\r?$/mu, '')
      .replace(/^    if \(libCCAI_EcoHome\[player\] == 0 && libCCAI_EcoHalls\[player\] == 0\) \{ libCCAI_gf_EcoDeployWithoutHome\(player\); \}\r?\n    else \{ libCCAI_EcoYardSite\[player\] = 0; libCCAI_gf_EcoDeploy\(player\); \}/mu, '')
  }
  assert.ok(!new RegExp(`libCCAI_(?:DbgB|${economyTrace})\\b`, 'u').test(economy), 'A game-only economy probe is used by the scenario')
  const model = [economy, army].map(text => text.replace(
    /^(int|bool)\[4096\] libCCAI_(\w+);$/gm,
    (line, type, field) => unitTables.delete(field) ? `${type}[${unitLimit}] libCCAI_${field};` : line))
  assert.equal(unitTables.size, 0, 'Unrecognized layout of the per-unit tables')
  let lap = Date.now()
  const took = (what: string) => { console.log(`  ${what}: ${Date.now() - lap} ms`); lap = Date.now() }
  const technologyAccessors = new Set(['Sim_EcoMoney', 'Sim_EcoUnits', 'Sim_EcoBegin', 'Sim_EcoStock',
    'Sim_EcoUnitTotal', 'Sim_EcoSupply'])
  const accessors = [...accessorsSource.matchAll(/^(?:int|bool|fixed|void) (Sim_\w+)\(/gm)]
    .map(match => match[1]!)
    .filter(name => {
      if (strategy) return !name.startsWith('Sim_Eco')
      if (!campaign) return true
      if (campaign.rankResearch && campaign.researchReplay) return ['Sim_EcoMoney', 'Sim_EcoUnits', 'Sim_EcoStock', 'Sim_EcoUnitTotal',
        'Sim_ResearchSetup', 'Sim_ResearchReview', 'Sim_ResearchState'].includes(name)
      if (campaign.rankResearch && name === 'Sim_ProductionStudy') return false
      if (name === 'Sim_ProductionLoseFighter') return !!campaign.lossDrill
      if (campaign.rankResearch && (name === 'Sim_ResearchReview' || name === 'Sim_ResearchState')) return true
      // The production chain never runs the technology diagnostic or the mobile-start probe.
      if (campaign.economySites && (name === 'Sim_EcoLostSeconds' || name === 'Sim_EcoDeployments' || name === 'Sim_EcoTechStatus')) return false
      if (autonomous) return (campaign.production && name === 'Sim_EcoLostSeconds') || name.startsWith('Sim_Production') || technologyAccessors.has(name) || ['Sim_EcoRun', 'Sim_EcoGathered', 'Sim_EcoTechUnit',
        'Sim_EcoDeployments', 'Sim_EcoTechStatus'].includes(name)
      if (campaign.yard) return ['Sim_EcoMoney', 'Sim_EcoUnits', 'Sim_EcoStock', 'Sim_EcoUnitTotal',
        'Sim_EcoUnitReady', 'Sim_EcoUnitAt'].includes(name)
      if (campaign.technology) return name.startsWith('Sim_EcoTech') || technologyAccessors.has(name)
      if (name.startsWith('Sim_EcoCarrier')) return campaign.carrier
      if (name === 'Sim_EcoSupplyTrace') return campaign.traceSupply
      return name !== 'Sim_EcoSiteOwner' && /^Sim_(?:Eco|Model)/u.test(name)
    })
  if (campaign?.technology && !campaign.researchReplay) accessors.push('Sim_EcoTechGate')
  if (autonomous) accessors.push('SimYard_Record', 'SimEco_RecipeUnlocked')
  if (campaign?.production && !campaign.morphReplay && !campaign.researchReplay)
    accessors.push('libCCAI_port_TrainBatch', 'libCCAI_port_TrainBatchCount', 'libCCAI_port_TrainBatchCost', 'libCCAI_port_TrainBatchSupply')
  if (campaign?.production && productionWarps(autonomous!).length) accessors.push('SimWarp_Set')
  if (campaign?.production && productionMorphs(autonomous!).edges.length) accessors.push('SimMorph_Record')
  if (campaign?.production && autonomous?.productionCaps?.length)
    accessors.push('libCCAI_port_OrderTrainRecipe', 'libCCAI_port_TrainRecipeCheck')
  if (campaign?.researchReplay) accessors.push('libCCAI_port_OrderResearchRecipe', 'libCCAI_port_UpgradeBegun',
    'libCCAI_port_UpgradeQueued', 'libCCAI_port_UnitQueue', 'SimEco_Tick')
  if (campaign?.chainResearch) accessors.push('Sim_EcoTechGate', 'libCCAI_port_UpgradeDone')
  if (campaign?.yard) accessors.push('Sim_EcoYardConfigure', 'Sim_EcoYardTrain', 'SimEco_Tick',
    'libCCAI_port_SupplyUsed', 'libCCAI_port_UnitQueue',
    'libCCAI_port_OrderBuildRecipe', 'libCCAI_port_UnitHolding', 'libCCAI_port_OrderPlace', 'libCCAI_port_UnitType')
  if (campaign?.profile?.call && (!campaign.technology || campaign.production)) accessors.push('Sim_CalledBuilders')
  const coreFunctions = ['SitesBegin', 'SitesStep', 'AreasBegin', 'AreasStep', 'RoutesBegin', 'RoutesStep']
  if (!campaign) coreFunctions.push('LinkIsChoke', 'AreaAt', 'RouteFind', 'RouteFindAvoiding', 'ThreatAdd', 'ThreatClear', 'ArmyAirExtraWeight')
  const galaxyRoots = campaign?.morphReplay ? ['Sim_EcoMoney', 'Sim_EcoUnits', 'Sim_EcoStock', 'Sim_EcoTechUnit',
    'libCCAI_port_OrderMorph', 'SimMorph_Record', 'SimEco_Spawned', 'SimEco_Tick'] :
    campaign?.chainResearch && campaign.researchReplay ? ['Sim_EcoMoney', 'Sim_EcoUnits', 'Sim_EcoStock', 'Sim_EcoUnitTotal',
      'Sim_EcoTechGate', 'libCCAI_port_UpgradeDone', 'libCCAI_port_OrderResearchRecipe', 'SimEco_Tick'] :
    [...accessors, ...coreFunctions.map(name => 'libCCAI_gf_' + name)]
  const galaxyText = [portRoles, galaxy('EnginePort.galaxy'), simulatedPort, galaxy('MapSites.galaxy'), galaxy('MapAreas.galaxy'),
    galaxy('MapRoutes.galaxy'), unitModel, ...model, accessorsSource].join('\n')
  const capture = (text: string) => {
    const captured = projection.captureGalaxyRuntimeSources([{ fileName: 'sites.galaxy', includeNames: ['sites'], text }],
      { root: 'sites.galaxy', prelude: [] })
    assert.equal(captured.state, 'admitted', JSON.stringify(captured).slice(0, 800))
    return captured.value
  }
  let captured = capture(galaxyText)
  const engineModule = captured.modules[0]!
  const functions = engineModule.functions.filter(fn => !fn.flags.native && fn.flags.hasBody)
  if (strategy || functions.length > 512) {
    const { analyzeGalaxyRuntimeClosure } = await blizzard('runtime/services/galaxy-runtime-closure.ts')
    const closures = galaxyRoots.map(name => analyzeGalaxyRuntimeClosure(engineModule, name))
    const included = new Set(closures.flatMap(closure => closure.functions))
    assert.ok(included.size <= 512, 'Scenario Galaxy closure exceeds UVB function limit')
    const excludedDeclarations = functions.filter(fn => !included.has(fn.name))
    const usedGlobals = new Set(closures.flatMap(closure => closure.globals))
    // Profile seeding and map inspection use the host's global-address API.
    for (const name of ['CfgRole', 'CfgScout', 'CfgSupport', 'CfgCalled', 'CfgCaller', 'CfgCallReach', 'AreaOf'])
      usedGlobals.add('libCCAI_' + name)
    const unusedStorage = extendedResearch || strategy ? engineModule.globals.filter(global =>
      !global.initialValue && !usedGlobals.has(global.name)) : []
    const excluded = [...excludedDeclarations, ...unusedStorage].map(declaration => {
      assert.ok(declaration.source?.span, declaration.name)
      return declaration.source.span
    }).sort((a, b) => b.start - a.start)
    let projectedText = galaxyText
    for (const {start, end} of excluded) projectedText = projectedText.slice(0, start) +
      projectedText.slice(start, end).replace(/[^\r\n]/g, ' ') + projectedText.slice(end)
    captured = capture(projectedText)
    console.log(`Galaxy entrypoint closure: ${included.size}/${functions.length} functions`)
  }
  const program = authored.prepareAuthoredGalaxyProgram({ captured, namespace: 'ai.sites',
    integerLibrary: SIGNED32_ARITHMETIC_LUAU_SOURCE, natives: NATIVES, standIns: COMMON_STAND_INS + standIns,
    typeOwner: { packageId: 'sample/world', path: 'pure.uvb' } })
  if (program.state !== 'prepared') {
    for (const refusal of program.refusals) console.log(`refused ${refusal.line}: ${refusal.rule}: ${refusal.reason} | ${refusal.fragment.slice(0, 80)}`)
    throw new Error('the AI sources were not admitted')
  }
  const scenario = structuredClone(program.scenario) as any
  const scenarioBindings = [...program.compile.scenarioBindings]
  if (world?.withRoster) {
    scenario.charts[0].variables.push({ name: 'roster', type: 'list<ref<entity>>', initial: [] })
    scenarioBindings.push({ name: 'roster', type: 'EntityGroup', address: 'ai.sites.source/globals/roster' })
  }
  const entrypoint = (name: string) => program.entrypoint(name).split('/').at(-1)!
  const roots = [
    ...galaxyRoots.map(entrypoint),
    ...program.scenario.charts.flatMap(chart => (chart.initialize ?? []).map(action => action.function)),
    ...(world?.withRoster ? ['addResource'] : []),
  ]
  const { text, kept, total } = await reachableSimulationSource(program.luau, roots)
  console.log(`simulation call closure: ${kept}/${total} source functions`)
  // Inlining grows this workload beyond the executable module budget.
  const compiled = compileLuau(text, { ...program.compile, scenarioBindings, file: 'sites.luau', optimize: false })
  const optimized = reuseModuleConstants(compiled)
  // UVB stores a callee name at every internal call. Keep the harness entry points and
  // startup names, and shorten only functions called from inside this module.
  const entryPoints = new Set(roots)
  const originalNames = new Set(optimized.functions.map(fn => fn.name))
  const internalNames = new Map<string, string>()
  let nextInternalName = 0
  for (const fn of optimized.functions) {
    if (entryPoints.has(fn.name)) continue
    let alias: string
    do { alias = `f${(nextInternalName++).toString(36)}` } while (originalNames.has(alias))
    internalNames.set(fn.name, alias)
  }
  const module = { ...optimized, functions: optimized.functions.map(fn => ({ ...fn,
    name: internalNames.get(fn.name) ?? fn.name,
    body: fn.body.map(instruction => {
      if (instruction.op !== 'call' || instruction.function === undefined) return instruction
      const callee = internalNames.get(instruction.function)
      return callee === undefined ? instruction : { ...instruction, function: callee }
    }),
  })) }
  console.log(`compiled: ${module.functions.length} functions, ${encodeUvb(module, { sourceMap: false }).byteLength} executable bytes`)
  took('compile')
  const schema = structuredClone(composition.scalarSchema)
  const definitions = structuredClone(composition.scalarAuthored)
  schema.kinds[0].fields.push({ name: 'resources', type: 'fixed64', unit: 'resource' }, { name: 'gas', type: 'fixed64', unit: 'flag' })
  definitions.definitions.push({ kind: 'unit', kindVersion: 1, name: 'resource', parent: 'sample/unit/base', fields: { resources: '0', gas: '0' } })
  const { receipt } = await composition.verifiedScalarComposition(true, false, { bytes: encodeUvb(module),
    requires: module.requires.intrinsics, registry, granted: ['read', 'mutate', 'control'] }, true, scenario,
  world?.document ?? composition.scalarWorld, schema, definitions)
  took('verified composition')
  const binding = await compileVerifiedScalarBindings(receipt, { playerAddresses: ['sample/player/one'] })
  took('bindings')
  const wasm = campaign?.wasm ?? new Uint8Array(readFileSync(runtimeArtifactPaths().wasm))
  return async () => {
    const started = Date.now()
    const kernel = await KernelBridge.instantiate(wasm)
    try {
      kernel.initialize(binding.bytes, 7n, { entities: 1024, events: 4096, streams: 100, snapshotBytes: 8 << 20, ticksPerCall: 1000n })
      if (campaign?.profile) {
        // This fixture owns player one. Seed the same role and builder arrays that RaceConfig sets.
        const player = 1
        const { profile } = campaign
        const set = (name: string, offset: number, values: number[]) => {
          if (values.every(value => value === 0)) return
          const address = program.address('libCCAI_Cfg' + name)
          const array = decodeCanonicalValue(kernel.scenarioValue(address), program.compile.arrayTypes)
          assert.ok(Array.isArray(array.value) && offset + values.length <= array.value.length)
          for (const [index, value] of values.entries()) array.value[offset + index] = String(value)
          kernel.setScenarioValue(address, encodeCanonicalValue(array, program.compile.arrayTypes))
        }
        set('Role', player * 8 + 2, [profile.hall, profile.supply, profile.extractor])
        set('Scout', player * 4, profile.scout ?? [])
        set('Support', player * 8, profile.support ?? [])
        if (profile.call) {
          set('Called', player, [profile.call.builder])
          set('Caller', player, [profile.call.caller])
          set('CallReach', player, [profile.call.reach])
        }
      }
    } catch (error) {
      kernel.dispose()
      if (error instanceof Error && 'causeCode' in error && typeof error.causeCode === 'string') {
        throw new Error(`${error.message} (${error.causeCode})`, { cause: error })
      }
      throw error
    }
    console.log(`  kernel initialize: ${Date.now() - started} ms`)
    const call = (name: string, ...args: unknown[]) => kernel.execute(name.includes('/') ? name : program.entrypoint(name), args as never, FUEL)
    // The area grid in one State read through the canonical decoder.
    const areaGrid = (count: number): number[] => {
      if (!Number.isSafeInteger(count) || count < 0) throw new RangeError('Invalid area grid length')
      const value = decodeCanonicalValue(kernel.scenarioValue(program.address('libCCAI_AreaOf')), program.compile.arrayTypes)
      if (!Array.isArray(value.value) || count > value.value.length) throw new RangeError('Area grid exceeds its declared State array')
      return value.value.slice(0, count).map(Number)
    }
    return { kernel, call, areaGrid, resourceDefinition: binding.definitionIds.get('sample/unit/resource') }
  }
}

function analyse(call: (name: string, ...args: unknown[]) => unknown) {
  call('libCCAI_gf_SitesBegin')
  let steps = 0
  while (call('libCCAI_gf_SitesStep') === true) steps += 1
  const count = Number(call('Sim_SiteCount'))
  return { steps, sites: Array.from({ length: count }, (_, site) => ({
    id: `S${site + 1}`, position: [fromFixed(call('Sim_SiteAt', BigInt(site), 0n)), fromFixed(call('Sim_SiteAt', BigInt(site), 1n))],
    valid: Number(call('Sim_SiteInfo', BigInt(site), 0n)) === 1, start: Number(call('Sim_SiteInfo', BigInt(site), 1n)),
    minerals: Number(call('Sim_SiteInfo', BigInt(site), 2n)), geysers: Number(call('Sim_SiteInfo', BigInt(site), 3n)),
    walk: Number(call('Sim_SiteInfo', BigInt(site), 4n)) })) }
}

/** Run the area partition; returns the areas and the grid of area numbers (0 = no area). */
function partition(call: (name: string, ...args: unknown[]) => unknown, areaGrid: (count: number) => number[]) {
  call('libCCAI_gf_AreasBegin')
  let steps = 0
  while (call('libCCAI_gf_AreasStep') === true) steps += 1
  const gw = Number(call('Sim_AreaGrid', 0n)), gh = Number(call('Sim_AreaGrid', 1n)), count = Number(call('Sim_AreaCount'))
  const grid = areaGrid(gw * gh)
  const areas = Array.from({ length: count }, (_, index) => { const area = BigInt(index + 1); return {
    id: index + 1, center: [fromFixed(call('Sim_AreaCenter', area, 0n)), fromFixed(call('Sim_AreaCenter', area, 1n))],
    cells: Number(call('Sim_AreaInfo', area, 0n)), site: Number(call('Sim_AreaInfo', area, 1n)), peak: Number(call('Sim_AreaInfo', area, 2n)) } })
  return { steps, gw, gh, cell: 2, basins: Number(call('Sim_BasinCount')), areas, grid }
}

type Call = (name: string, ...args: unknown[]) => unknown
/** Build the passages between the areas. */
function passages(call: Call) {
  call('libCCAI_gf_RoutesBegin')
  let steps = 0
  while (call('libCCAI_gf_RoutesStep') === true) steps += 1
  const links = Array.from({ length: Number(call('Sim_LinkCount')) }, (_, index) => { const link = BigInt(index + 1); return {
    id: index + 1, areas: [Number(call('Sim_LinkInfo', link, 0n)), Number(call('Sim_LinkInfo', link, 1n))],
    position: [fromFixed(call('Sim_LinkAt', link, 0n)), fromFixed(call('Sim_LinkAt', link, 1n))], width: Number(call('Sim_LinkInfo', link, 2n)),
    walk: Number(call('Sim_LinkInfo', link, 3n)), choke: call('libCCAI_gf_LinkIsChoke', link) as boolean } })
  return { steps, links }
}
/** The cheapest route between two positions for a force with this front, as cautious (percent) as
 * asked about the danger this player knows; undefined when there is none. */
function route(call: Call, from: readonly number[], to: readonly number[], front: number, player = 0, caution = 0, avoidLink = 0) {
  const area = (at: readonly number[]) => call('libCCAI_gf_AreaAt', toFixed(at[0]!), toFixed(at[1]!))
  const args = [area(from), area(to), BigInt(front), BigInt(player), BigInt(caution)]
  const count = Number(avoidLink === 0
    ? call('libCCAI_gf_RouteFind', ...args)
    : call('libCCAI_gf_RouteFindAvoiding', ...args, BigInt(avoidLink)))
  if (count === 0) return undefined
  return { front, caution, cost: fromFixed(call('Sim_RouteCost')),
    areas: Array.from({ length: count }, (_, index) => Number(call('Sim_RouteArea', BigInt(index)))),
    links: Array.from({ length: count - 1 }, (_, index) => Number(call('Sim_RouteLink', BigInt(index + 1)))) }
}

const ROLES = ['', 'worker', 'hall', 'supply', 'extractor']
/** The map analysis without reading anything back: what the economy needs before it starts. */
function prepare(call: Call) {
  for (const stage of ['Sites', 'Areas', 'Routes']) { call(`libCCAI_gf_${stage}Begin`); while (call(`libCCAI_gf_${stage}Step`) === true); }
}
/** Run one player's economy as a race of the catalog from its standing start; a sample every ten game seconds. */
function economy(call: Call, player: number, start: readonly number[], seconds: number, gasWanted: number, facts: CatalogFacts,
  raceId: string, traceSupply = false, openingHallFood = 0) {
  const p = BigInt(player), count = (role: number, ready: boolean) => Number(call('Sim_EcoCount', p, BigInt(role), ready))
  const race = facts.races.find(candidate => candidate.id === raceId)!
  call('Sim_EcoMoney', p, BigInt(race.stock[0]), BigInt(race.stock[1]))
  for (const unit of race.start) call('Sim_EcoUnits', p, BigInt(unit.type), BigInt(unit.count), toFixed(start[0]!), toFixed(start[1]!))
  const getFood = (used: boolean) => Number(call('Sim_EcoSupply', p, used))
  let openingSupply: { uid: number; used: number; capBefore: number; capAfter: number } | undefined
  if (openingHallFood) {
    const capBefore = getFood(false)
    const uid = Number(call('Sim_EcoOpeningHallFood', p, BigInt(openingHallFood)))
    assert.ok(uid >= 0, 'The fixture needs a ready supply-providing starting hall')
    const capAfter = getFood(false)
    assert.equal(capAfter - capBefore, openingHallFood, 'The opening boost must apply to exactly one hall')
    openingSupply = { uid, used: getFood(true), capBefore, capAfter }
  }
  assert.equal(call('Sim_EcoBegin', p, BigInt(gasWanted)), true, `no unit model for ${raceId}`)
  const startingWorkers = count(1, true)
  // What the core worked out by itself, with the catalog's names put back for people.
  const name = (type: unknown) => facts.types[Number(type)]!.id
  const model = [1, 2, 3, 4].map(role => {
    const r = BigInt(role)
    const fact = (field: bigint) => Number(call('Sim_ModelFact', p, r, field))
    return { role: ROLES[role]!, type: name(call('Sim_ModelType', p, r)),
      cost: [fact(0n), fact(1n)], supply: fact(2n), provides: fact(3n), time: fact(4n),
      kind: ['', 'train', 'build'][fact(5n)]!, consumes: fact(6n) > 0,
      makers: [0n, 1n, 2n, 3n].map(k => name(call('Sim_ModelMaker', p, r, k))).filter(id => id !== '') }
  })
  const timeline = []
  const supplyTrace = []
  const supplyFields = ['workerTarget', 'workersQueued', 'supplyComing', 'pendingSupply', 'reason', 'hallETA', 'supplierETA']
  let idleBefore = Number(call('Sim_EcoLostSeconds', false)), blockedBefore = Number(call('Sim_EcoLostSeconds', true))
  for (let elapsed = 0; elapsed < seconds; elapsed += 10) {
    if (traceSupply) {
      for (let second = elapsed; second < elapsed + 10; second++) {
        call('Sim_EcoRun', p, 1n)
        supplyTrace.push({ second: second + 1, supplyUsed: Number(call('Sim_EcoSupply', p, true)), supplyCap: Number(call('Sim_EcoSupply', p, false)),
          ...Object.fromEntries(supplyFields.map((field, index) => [field, Number(call('Sim_EcoSupplyTrace', p, BigInt(index)))])) })
      }
    } else {
      call('Sim_EcoRun', p, 10n)
    }
    const idleNow = Number(call('Sim_EcoLostSeconds', false)), idle = idleNow - idleBefore
    idleBefore = idleNow
    const blockedNow = Number(call('Sim_EcoLostSeconds', true)), blocked = blockedNow - blockedBefore
    blockedBefore = blockedNow
    timeline.push({ time: Number(call('Sim_EcoTime')), workers: count(1, true), halls: count(2, true), hallsBuilding: count(2, false),
      supplyStructures: count(3, true), extractors: count(4, true), minerals: Number(call('Sim_EcoStock', p, 0n)), gas: Number(call('Sim_EcoStock', p, 1n)),
      gathered: [Number(call('Sim_EcoGathered', p, 0n)), Number(call('Sim_EcoGathered', p, 1n))],
      supplyUsed: Number(call('Sim_EcoSupply', p, true)), supplyCap: Number(call('Sim_EcoSupply', p, false)), capacity: Number(call('Sim_EcoCapacity', p)),
      idle, blocked, mostOnMineral: Number(call('Sim_EcoMostOnNode', p, false)), mostOnGas: Number(call('Sim_EcoMostOnNode', p, true)) })
  }
  const structures = Array.from({ length: Number(call('Sim_EcoUnitTotal')) }, (_, unit) => ({ role: Number(call('Sim_EcoUnitRole', BigInt(unit))),
    ready: call('Sim_EcoUnitReady', BigInt(unit)) as boolean,
    ...(openingSupply ? { provides: Number(call('Sim_EcoUnitFoodProvided', BigInt(unit))), startingHall: openingSupply.uid === unit } : {}),
    position: [fromFixed(call('Sim_EcoUnitAt', BigInt(unit), false)), fromFixed(call('Sim_EcoUnitAt', BigInt(unit), true))] }))
    .filter(unit => unit.role > 1)
  const builderCalls = facts.profile?.call ? Number(call('Sim_CalledBuilders', p)) : undefined
  const deployments = Number(call('Sim_EcoDeployments', p))
  return { player, race: raceId, startingWorkers, model, timeline, structures, builderCalls, deployments, profile: facts.profile?.id,
    ...(openingSupply && { openingSupply }),
    ...(traceSupply && { supplyTrace }) }
}
const blockedSeconds = (grown: { timeline: { blocked: number }[] }) => grown.timeline.reduce((sum, sample) => sum + sample.blocked, 0)
const modelLine = (grown: ReturnType<typeof economy>) => `  model ${grown.race}: ${grown.model.map(m => `${m.role} ${m.type || 'none'} ${m.cost.join('/')} ${m.time} s ${m.kind} by ${m.makers.join(', ') || 'nothing'}${m.consumes ? ' (used up)' : ''}${m.provides ? ` +${m.provides}` : ''}`).join('; ')}`
/** Seconds a worker could not be trained for want of supply alone. A poor start cannot avoid a few:
 * the money for supply and for the worker that fills the cap arrive together. */
const BLOCKED_LIMIT = 20
/** A quiet economy must be able to train workers and grow into its available capacity. */
function economyFaults(grown: ReturnType<typeof economy>) {
  const failures = grown.timeline.flatMap(sample => [
    ...(sample.idle > 0 ? [`economy ${grown.race}: ${sample.idle} worker-seconds left idle in the ten seconds to ${sample.time} s`] : []),
    ...(sample.mostOnMineral > 3 ? [`economy ${grown.race}: ${sample.mostOnMineral} workers on one mineral node at ${sample.time} s`] : []),
  ])
  if (!grown.model[0]?.makers.length) failures.push(`economy ${grown.race}: no worker production recipe`)
  const last = grown.timeline.at(-1)
  if (last && last.capacity > grown.startingWorkers && last.workers <= grown.startingWorkers) {
    failures.push(`economy ${grown.race}: workers did not grow beyond the starting ${grown.startingWorkers} despite spare capacity`)
  }
  const blocked = blockedSeconds(grown)
  if (blocked > BLOCKED_LIMIT) failures.push(`economy ${grown.race}: out of supply for ${blocked} s`)
  return failures
}
const economyLine = (s: ReturnType<typeof economy>['timeline'][number]) =>
  `  ${String(s.time).padStart(4)} s: workers ${s.workers}/${s.capacity} idle ${s.idle} blocked ${s.blocked} halls ${s.halls}+${s.hallsBuilding} supply ${s.supplyUsed}/${s.supplyCap} gas structures ${s.extractors} bank ${s.minerals}/${s.gas} gathered ${s.gathered.join('/')} most on a node ${s.mostOnMineral}/${s.mostOnGas}`

async function synthetic(strategy = false) {
  const facts: CatalogFacts = JSON.parse(readFileSync(join(here, 'catalog-facts.newkirk.json'), 'utf8'))
  const catalog = strategy ? JSON.parse(readFileSync(process.argv[3]!, 'utf8')) : undefined
  if (strategy) {
    const nod = (catalog.Nod as CatalogFacts).types.find(u => u.id === 'NodMilitant')
    assert.ok(nod?.combat?.attackCommand && !nod.combat.flies && nod.combat.hits % 2 === 1)
    // Synthetic port IDs: 1 fighter, 2 ground threat, 3 hall, 4 AA, 5 unknown DPS.
    facts.types[1]!.cost = nod.cost
    facts.types[1]!.dropOff = false
    facts.types[2]!.cost = [2000, 0]
    facts.types[4]!.cost = [2000, 0]
    facts.types[5]!.cost = [2000, 0]
  }
  const boot = await prepareSimulation(SYNTHETIC_STAND_INS + factsStandIns(facts))
  const { kernel, call, areaGrid } = await boot()
  try {
    assert.equal(call('libCCAI_gf_ArmyAirExtraWeight', 0n, 100n, 40n, 10n), 0n, 'no air threat leaves the plan alone')
    assert.equal(call('libCCAI_gf_ArmyAirExtraWeight', 50n, 100n, 40n, 10n), 10n, 'mixed threat brings the anti-air share to 40 percent')
    assert.equal(call('libCCAI_gf_ArmyAirExtraWeight', 50n, 100n, 41n, 10n), 11n, 'round up to meet the target share')
    assert.equal(call('libCCAI_gf_ArmyAirExtraWeight', 100n, 100n, 40n, 10n), 110n, 'all-air threat brings the anti-air share to 80 percent')
    assert.equal(call('libCCAI_gf_ArmyAirExtraWeight', 50n, 100n, 40n, 16n), 0n, 'sufficient anti-air needs no extra weight')
    console.log('Army production weights: all checks passed')
    const { steps, sites } = analyse(call)
    console.log(`steps ${steps}, sites ${JSON.stringify(sites)}`)
    assert.equal(sites.length, 2, 'two resource groups are bases; the nearly empty field is a wall')
    assert.equal(call('Sim_ResourceWall', 18n), true)
    const [cliff, home] = sites
    assert.deepEqual({ valid: cliff!.valid, minerals: cliff!.minerals, geysers: cliff!.geysers, start: cliff!.start }, { valid: true, minerals: 8, geysers: 2, start: 0 })
    const [x, y] = cliff!.position
    assert.ok(y! >= 15 && y! <= 16 && x! > 24 && x! < 30, `hall at ${x},${y}: expected the connected side of the cliff`)
    assert.ok(cliff!.walk > 0)
    assert.deepEqual(home, { id: 'S2', position: [59.5, 40.5], valid: true, start: 1, minerals: 8, geysers: 0, walk: 0 })
    for (let index = 0; index < 18; index += 1) assert.equal(call('Sim_ResourceSite', BigInt(index)), index < 10 ? 1n : 2n)
    const result = partition(call, areaGrid)
    const areaAt = (x: number, y: number) => result.grid[Math.floor(y / 2) * result.gw + Math.floor(x / 2)]!
    console.log(`areas: ${result.steps} steps, ${result.basins} basins -> ${result.areas.length} areas ${JSON.stringify(result.areas.map(a => [a.id, a.cells, a.site]))}`)
    // No area spans the cliff: rows 0..4 are low ground, rows 5.. are high ground.
    for (const area of result.areas) {
      const sides = new Set(result.grid.flatMap((value, cell) => value === area.id ? [Math.floor(cell / result.gw) >= 5] : []))
      assert.equal(sides.size, 1, `area ${area.id} spans the cliff`)
    }
    // Each base owns the ground around its hall; the room behind the door is not the open field.
    assert.equal(result.areas[areaAt(26.5, 15.5) - 1]!.site, 1)
    assert.equal(result.areas[areaAt(59.5, 40.5) - 1]!.site, 2)
    assert.notEqual(areaAt(85, 50), areaAt(40, 70), 'the walled room merged with the open field through its door')
    assert.equal(areaAt(85, 30), areaAt(85, 90), 'the walled room is one area')
    assert.equal(areaAt(71, 30), 0, 'a wall cell has no area')
    assert.ok(result.areas.length >= 4 && result.areas.length <= 8, `unexpected area count ${result.areas.length}`)
    const { steps: linkSteps, links } = passages(call)
    console.log(`links: ${linkSteps} steps ${JSON.stringify(links)}`)
    const field = areaAt(40, 70), room = areaAt(85, 50)
    const doors = links.filter(link => link.areas.includes(field) && link.areas.includes(room)).sort((a, b) => a.position[1]! - b.position[1]!)
    assert.equal(doors.length, 2, 'each door is a passage of its own between the field and the room')
    for (const door of doors) assert.deepEqual({ width: door.width, choke: door.choke, x: door.position[0] }, { width: 4, choke: true, x: 71 })
    assert.ok(doors[0]!.position[1] === 61 || doors[0]!.position[1] === 63, `first door at y ${doors[0]!.position[1]}`)
    assert.ok(doors[1]!.position[1] === 85 || doors[1]!.position[1] === 87, `second door at y ${doors[1]!.position[1]}`)
    assert.ok(links.every(link => !link.areas.includes(areaAt(50, 4))), 'nothing links the low ground: a cliff, no ramp')
    // Home base -> field -> through the door up into the room.
    const scout = route(call, [59.5, 40.5], [85, 50], 0)!, army = route(call, [59.5, 40.5], [85, 50], 12)!
    const back = route(call, [85, 50], [59.5, 40.5], 0)!
    console.log(`routes: scout ${JSON.stringify(scout)} army ${JSON.stringify(army)} back ${JSON.stringify(back)}`)
    assert.deepEqual(scout.areas, [areaAt(59.5, 40.5), field, room])
    const door = doors.find(candidate => candidate.id === scout.links.at(-1))!, other = doors.find(candidate => candidate !== door)!
    assert.ok(door !== undefined, 'the route enters the room through a door')
    assert.deepEqual(back.areas, [...scout.areas].reverse())
    assert.equal(route(call, [59.5, 40.5], [85, 50], 0, 1, 0, door.id)!.links.at(-1), other.id,
      'a supporting force uses the other door even with no threat on the main passage')
    const narrow = scout.links.map(id => links[id - 1]!.width).reduce((sum, width) => sum + (width < 12 ? 4 * (12 / width - 1) : 0), 0)
    assert.ok(narrow >= 8, 'a front of 12 through a door of 4')
    assert.ok(Math.abs(army.cost - scout.cost - narrow) < 0.01, `narrow passages cost ${army.cost - scout.cost}, expected ${narrow}`)
    assert.ok(Math.abs(scout.cost - back.cost - 6) < 0.01, `the climb into the room costs ${scout.cost - back.cost}, expected 6`)
    assert.equal(route(call, [59.5, 40.5], [50, 4], 0), undefined, 'no way down the cliff')
    // Danger: a threat deep in the room costs its power times the caution, for the player who knows it.
    const hall = [59.5, 40.5], target = [85, 50]
    call('libCCAI_gf_ThreatAdd', 1n, toFixed(90), toFixed(50), toFixed(3), toFixed(10))
    assert.ok(Math.abs(route(call, hall, target, 0, 1, 100)!.cost - scout.cost - 10) < 0.01, 'full caution counts the whole danger')
    assert.ok(Math.abs(route(call, hall, target, 0, 1, 50)!.cost - scout.cost - 5) < 0.01, 'half caution counts half of it')
    assert.equal(route(call, hall, target, 0, 1, 0)!.cost, scout.cost, 'no caution ignores danger')
    assert.equal(route(call, hall, target, 0, 2, 100)!.cost, scout.cost, 'another player does not know this threat')
    // A guarded door: the careful force takes the other one, the careless one does not care.
    call('libCCAI_gf_ThreatAdd', 1n, toFixed(door.position[0]!), toFixed(door.position[1]!), toFixed(6), toFixed(50))
    const careful = route(call, hall, target, 0, 1, 100)!
    console.log(`threat at door ${door.id}: careful ${JSON.stringify(careful)}`)
    assert.equal(careful.links.at(-1), other.id, 'the careful route avoids the guarded door')
    assert.equal(route(call, hall, target, 0, 1, 0)!.links.at(-1), door.id)
    call('libCCAI_gf_ThreatClear', 1n)
    assert.deepEqual(route(call, hall, target, 0, 1, 100), { ...scout, caution: 100 }, 'cleared danger is gone')
    if (strategy) {
      for (const [seen, guard, expected] of [[0, 2, 3], [1, 2, 4], [2, 2, 0], [1, 4, 3], [1, 5, 4], [0, 2, 3]] as const) {
        const orders = Number(call('Sim_Command', BigInt(seen), BigInt(guard), toFixed(door.position[1]!),
          toFixed(40), toFixed(70), toFixed(85), toFixed(50)))
        const goal = [0n, 1n].map(i => fromFixed(call('Sim_OrderAt', i)))
        console.log(JSON.stringify({seen, guard, expected, orders, goal}))
        if (!process.argv.includes('--observe')) {
          assert.equal(orders, expected ? 12 : -12)
          if (!expected) assert.deepEqual(goal, [20, 70])
          else assert.ok(goal[0]! > 40 && (expected === 3 ? goal[1]! < 70 : goal[1]! > 70))
        }
      }
      // The two halls are unchanged. Scout the nearer guard, lose sight,
      // change the hidden guard, then positively confirm the empty position.
      for (const [seen, visible, guard, expected] of [[2, true, 2, 40], [3, true, 2, 60],
        [0, false, 2, 60], [0, false, 4, 60], [2, true, 2, 40]] as const) {
        const aim = Number(call('Sim_Memory', BigInt(seen), visible, BigInt(guard)))
        console.log(JSON.stringify({seen, visible, guard, expected, aim}))
        assert.equal(aim, expected)
      }
      const phase: string[] = JSON.parse(readFileSync(join(here, '../game/phase-one.json'), 'utf8'))
      assert.ok(catalog.$catalog.battleFixtures && catalog.$catalog.nativeCasc && phase.includes('Nod'))
      for (const race of ['Nod', ...phase.filter(id => id !== 'Nod')]) {
        const price = (u: CatalogFacts['types'][number]) => u.cost[0] + 2 * u.cost[1]
        const unit = (catalog[race] as CatalogFacts).types.filter(u => u.combat && u.combat.hits % 2 === 1 && !u.combat.flies &&
          u.speed > 0 && !u.structure && !u.harvests && !u.dropOff && u.combat.attackCommand && u.cost[0] > 0)
          .sort((a, b) => price(a) - price(b))[0]
        assert.ok(unit, race)
        const worth = 12 * price(unit)
        for (const [from, to] of [[[40, 70], target], [target, [40, 70]]] as const) {
          call('libCCAI_gf_ThreatClear', 1n)
          const direct = route(call, from, to, 0, 1, 100)!.links[0]!
          const alternate = doors.find(d => d.id !== direct)!.id
          for (const [label, primary, secondary, expected] of [
            ['open', 0, 0, direct], ['guard', 100, 0, alternate],
            ['sealed', 100, 100, 0], ['rush', 100, 100, 0], ['reinforced', 100, 100, 0], ['reopen', 0, 100, direct],
            ['cleared', 0, 0, direct], ['light', 5, 5, direct]
          ] as const) {
            call('libCCAI_gf_ThreatClear', 1n)
            for (const d of doors) {
              const power = d.id === direct ? primary : secondary
              if (power) call('libCCAI_gf_ThreatAdd', 1n, ...d.position.map(toFixed), toFixed(6), toFixed(power))
            }
            const mode = Number(call('Sim_Review', BigInt(worth), label === 'reinforced', label === 'rush', ...from.map(toFixed), ...to.map(toFixed)))
            const armyFirst = call('Sim_ArmyFirst')
            const step = [0n, 1n].map(i => fromFixed(call('Sim_Step', i)))
            const link = Number(call('Sim_RouteLink', 1n))
            const actual = step.every((v, i) => v === from[i]) ? 0 : link
            const expectedMode = expected ? 1 : label === 'reinforced' ? 2 : 0
            console.log(JSON.stringify({race, unit: unit.id, worth, label, from, to, primary, secondary, step, link, actual, expected, mode, expectedMode, armyFirst}))
            if (expected) {
              const [x, y] = links[expected - 1]!.position
              const dx = step[0]! - from[0], dy = step[1]! - from[1]
              assert.ok(Math.abs(dx * (y! - from[1]) - dy * (x! - from[0])) < 0.01)
              assert.ok(dx * (x! - from[0]) + dy * (y! - from[1]) > 0)
            }
            if (!process.argv.includes('--observe')) assert.deepEqual([actual, mode, armyFirst], [expected, expectedMode, label !== 'sealed'], label)
          }
        }
      }
      return
    }
    console.log('map analysis: all checks passed')
  } finally { kernel.dispose() }
  // The unit model the core derives for every race of the catalog, and its economy.
  const expected: Record<string, string> = {
    Terr: 'worker SCV 50/0 17 train CommandCenter; hall CommandCenter 400/0 100 build SCV; supply SupplyDepot 100/0 30 build SCV; extractor Refinery 75/0 30 build SCV',
    Prot: 'worker Probe 50/0 17 train Nexus; hall Nexus 400/0 100 build Probe; supply Pylon 100/0 25 build Probe; extractor Assimilator 75/0 30 build Probe',
    Zerg: 'worker Drone 50/0 17 train Larva used up; hall Hatchery 350/0 100 build Drone used up; supply Overlord 100/0 25 train Larva used up; extractor Extractor 75/0 30 build Drone used up' }
  for (const race of facts.races) {
    const next = await boot()
    try {
      prepare(next.call)
      const grown = economy(next.call, 1, [59.5, 40.5], 600, 1, facts, race.id)
      console.log(modelLine(grown))
      for (const sample of grown.timeline) if (sample.time % 60 === 0 || sample.time === 10) console.log(economyLine(sample))
      if (expected[race.id] !== undefined) assert.equal(grown.model.map(m => `${m.role} ${m.type} ${m.cost.join('/')} ${m.time} ${m.kind} ${m.makers.join(',')}${m.consumes ? ' used up' : ''}`).join('; '), expected[race.id])
      assert.deepEqual(economyFaults(grown), [])
      const at = (time: number) => grown.timeline.find(sample => sample.time === time)!
      // The first seconds: every starting worker has a node, nobody shares one while another is empty.
      assert.deepEqual({ idle: at(10).idle, most: at(10).mostOnMineral }, { idle: 0, most: 1 })
      // The second base goes to the other site, exactly on it, and the gas structure asked for
      // goes to the base that has a geyser and is manned.
      assert.equal(at(300).halls, 2, `${race.id}: the second hall stands at 300 s`)
      assert.equal(next.call('Sim_EcoSiteOwner', 0n), 2n, `${race.id}: the other site is held`)
      assert.deepEqual(grown.structures.filter(unit => unit.role === 2).map(unit => unit.position), [[59.5, 40.5], [26.5, 15.5]], 'halls stand exactly on the sites')
      const last = grown.timeline.at(-1)!
      // The strategy wants one gas structure a base once the second base stands: both geysers of the
      // synthetic world (they are at the first site) get one.
      assert.deepEqual({ extractors: last.extractors, onGas: last.mostOnGas, onMinerals: last.mostOnMineral }, { extractors: 2, onGas: 3, onMinerals: 2 })
      // Both bases fully manned: 2 x 8 mineral nodes x 2 + 2 x 3 on gas.
      assert.deepEqual({ workers: last.workers, capacity: last.capacity }, { workers: 38, capacity: 38 }, `${race.id}: workers at 600 s`)
    } finally { next.kernel.dispose() }
  }
  console.log('MapSites, MapAreas, MapRoutes, UnitModel and Economy in the Runtime kernel, synthetic world: all checks passed')
}

/** A real map's world for the kernel: the UVW document, the port's world stand-ins and the
 * map's mineral and gas resources, read through the existing map readers. */
async function loadMapWorld(source: string, catalogPath: string) {
  const lab = await import(pathToFileURL(join(here, 'map-lab.ts')).href)
  const { map, catalog, nav, spatial } = await lab.loadMap(source, catalogPath)
  if (!Array.isArray(catalog?.entities) || catalog.entities.length === 0) {
    throw new Error('--catalog must point to the map\'s resolved catalog with a nonempty entities array')
  }
  const { projectSc2GroundTraversal } = await blizzard('map/shared/navigation/ground-traversal.ts')
  // The navigation owner's own ground policy: quarter cells, cliff steps, placed footprints.
  const ground = projectSc2GroundTraversal(map, catalog, { heightMap: { dim: [map.height.sizeX, map.height.sizeY],
    offset: { x: 0, y: 0 }, scale: { x: 1, y: 1 } }, bounds: { minimum: { z: 0 } } }, { maxCells: 1 << 20, maxSamples: 1 << 20 })
  const rows = <T>(width: number, height: number, at: (x: number, y: number) => T) =>
    Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => at(x, y)))
  const sample = (x: number, y: number) => ground.samples[y * ground.width + x]
  // Buildable whole cells, minus the cells next to resources; the kernel tests the 5x5 footprint.
  const build: Uint8Array = nav.buildableMask(spatial)
  for (const blocker of spatial.blockers) for (const cell of blocker.nearResourceCells ?? []) build[cell] = 0
  const extent = Math.max(spatial.width, spatial.height)
  const document = { uv: { format: 'UVW', version: '1.0', status: 'profile' }, spaces: [{ id: 'main', topology: 'heightfield',
    basis: { handedness: 'right', upAxis: 'y', forwardAxis: '+z', unit: 'meter', metersPerUnit: 1, unitsPerCell: 1 },
    bounds: { min: [0, 0, 0], max: [extent, 1, extent] },
    layers: [
      // Layers are ordered by id, as the binder requires.
      // Cliff level per whole cell (ramps in between), read by the port's Ground.
      { id: 'level', kind: 'heightfield', columns: spatial.width, rows: spatial.height, cellSize: 1, origin: [0, 0, 0],
        samples: rows(spatial.width, spatial.height, (x, y) => Math.round(spatial.level[y * spatial.width + x] * 100) / 100) },
      { schemaVersion: 1, id: 'placement-build', kind: 'traversal', classId: 'build', columns: spatial.width, rows: spatial.height,
        cellSize: 1, origin: [0, 0, 0], walkable: rows(spatial.width, spatial.height, (x, y) => build[y * spatial.width + x] === 1),
        exits: rows(spatial.width, spatial.height, () => 0) },
      { id: 'terrain', kind: 'heightfield', columns: 2, rows: 2, cellSize: extent, origin: [0, 0, 0], samples: [[0, 0], [0, 0]] },
      { schemaVersion: 1, id: 'traversal-ground', kind: 'traversal', classId: 'ground', columns: ground.width, rows: ground.height,
        cellSize: 0.25, origin: [0, 0, 0], walkable: rows(ground.width, ground.height, (x, y) => sample(x, y).walkable),
        exits: rows(ground.width, ground.height, (x, y) => sample(x, y).exits) },
    ] }], connections: [] }
  console.log(`world: ground ${ground.width}x${ground.height} quarter cells, build grid ${spatial.width}x${spatial.height}`)
  const resources: { kind: string; x: number; y: number; resources?: number }[] =
    spatial.blockers.filter((blocker: { kind: string }) => blocker.kind === 'mineral' || blocker.kind === 'geyser')
  const standIns = worldStandIns(spatial.startLocations, spatial.width, spatial.height)
  /** Put the map's resources into a freshly booted kernel, as the map editor placed them. */
  const placeResources = (booted: { call: Call; resourceDefinition: unknown }) => {
    for (const resource of resources)
      booted.call('ai.sites/addResource', { defRef: booted.resourceDefinition }, { playerRef: 1n },
        { pos: { space: 'main', x: toFixed(resource.x).fixed64, y: 0n, z: toFixed(resource.y).fixed64 } },
        toFixed(resource.resources ?? 0), toFixed(resource.kind === 'geyser' ? 1 : 0))
  }
  const fileHash = (path: string) => createHash('sha256').update(readFileSync(path)).digest('hex')
  return { map, catalog, nav, spatial, document, resources, standIns, placeResources, source,
    starts: spatial.startLocations as number[][], sha256: fileHash(source), catalogSha256: fileHash(catalogPath) }
}
type MapWorld = Awaited<ReturnType<typeof loadMapWorld>>

async function onMap(source: string, outDir: string, name: string, catalogPath: string, race?: string) {
  const { map, catalog, nav, spatial, document, resources, standIns, placeResources } = await loadMapWorld(source, catalogPath)
  const facts = cutFacts(catalog.entities, race)
  if (spatial.startLocations.length > 0 && facts.races.length > 0 &&
      !resources.some((resource: { kind: string; resources?: number }) => resource.kind === 'mineral' && (resource.resources ?? 0) > 0)) {
    throw new Error('No mineable minerals resolved for the starting locations. Check the map objects and resource behaviors in --catalog.')
  }
  const started = Date.now()
  const bootKernel = await prepareSimulation(standIns + factsStandIns(facts), { document, withRoster: true })
  const boot = async () => {
    const booted = await bootKernel()
    try {
      placeResources(booted)
      return booted
    } catch (error) {
      booted.kernel.dispose()
      throw error
    }
  }
  const { kernel, call, areaGrid } = await boot()
  try {
    console.log(`kernel ready with ${resources.length} resource entities in ${Date.now() - started} ms`)
    const analysed = Date.now()
    const { steps, sites } = analyse(call)
    console.log(`analysis: ${steps} steps, ${sites.length} sites, ${Date.now() - analysed} ms`)
    for (const site of sites)
      console.log(`  ${site.id} @${site.position.join(',')} ${site.valid ? 'valid' : 'INVALID'}${site.start ? ` startP${site.start}` : ''} minerals ${site.minerals} geysers ${site.geysers} walk ${site.walk}`)

    const partitioned = Date.now()
    const areas = partition(call, areaGrid)
    console.log(`areas: ${areas.steps} steps, ${areas.basins} basins -> ${areas.areas.length} areas (${areas.areas.filter(a => a.site > 0).length} bases), ${Date.now() - partitioned} ms`)

    const navigation = nav.analyzeMapNavigation(spatial)
    // How far the two partitions agree: each area is credited with its best-matching counterpart.
    const latticeArea = new Int32Array(spatial.width * spatial.height)
    for (let i = 0; i < navigation.areaRuns.length; i += 3) latticeArea.fill(navigation.areaRuns[i + 2], navigation.areaRuns[i], navigation.areaRuns[i] + navigation.areaRuns[i + 1])
    const overlap = new Map<string, number>()
    let shared = 0
    areas.grid.forEach((area, cell) => {
      const x = (cell % areas.gw) * 2 + 1, y = Math.floor(cell / areas.gw) * 2 + 1
      const other = x < spatial.width && y < spatial.height ? latticeArea[y * spatial.width + x]! : 0
      if (area === 0 || other === 0) return
      shared += 1
      overlap.set(`${area}:${other}`, (overlap.get(`${area}:${other}`) ?? 0) + 1)
    })
    const best = (side: 0 | 1) => { const top = new Map<string, number>()
      for (const [key, count] of overlap) { const id = key.split(':')[side]!; top.set(id, Math.max(top.get(id) ?? 0, count)) }
      return Math.round([...top.values()].reduce((sum, count) => sum + count, 0) / Math.max(shared, 1) * 100) }
    const agreement = { latticeAreas: navigation.areas.length, runtimeAreas: areas.areas.length, runtimeInsideLattice: best(0), latticeInsideRuntime: best(1) }
    console.log(`areas vs lattice: ${JSON.stringify(agreement)}`)

    const linked = Date.now()
    const { steps: linkSteps, links } = passages(call)
    console.log(`links: ${linkSteps} steps, ${links.length} links, ${links.filter(link => link.choke).length} chokes, ${Date.now() - linked} ms`)
    const centre = (id: number) => areas.areas[id - 1]!.center
    const between = (front: number) => { const found = spatial.startLocations.length < 2 ? undefined : route(call, spatial.startLocations[0], spatial.startLocations[1], front)
      return found && { ...found, chokes: found.links.filter(id => links[id - 1]!.choke),
        points: found.areas.flatMap((id, index) => index === 0 ? [centre(id)] : [links[found.links[index - 1]! - 1]!.position, centre(id)]) } }
    const routes = [between(0), between(12)].filter(found => found !== undefined)
    // A trial threat, not knowledge of any enemy: the tightest passage of the army's route is guarded.
    const threats: { position: number[]; range: number; power: number }[] = []
    const army = routes.find(found => found.front === 12)
    if (army !== undefined && army.links.length > 0) {
        const guarded = army.links.map(id => links[id - 1]!).reduce((tight, link) => link.width < tight.width ? link : tight)
        threats.push({ position: guarded.position, range: 10, power: 60 })
        call('libCCAI_gf_ThreatAdd', 1n, toFixed(guarded.position[0]!), toFixed(guarded.position[1]!), toFixed(10), toFixed(60))
        const careful = spatial.startLocations.length < 2 ? undefined : route(call, spatial.startLocations[0], spatial.startLocations[1], 12, 1, 100)
        if (careful !== undefined) routes.push({ ...careful, chokes: careful.links.filter(id => links[id - 1]!.choke),
          points: careful.areas.flatMap((id, index) => index === 0 ? [centre(id)] : [links[careful.links[index - 1]! - 1]!.position, centre(id)]) })
        console.log(`trial threat at link ${guarded.id} @${guarded.position.join(',')}: careful route ${careful === undefined ? 'none' : `${careful.cost.toFixed(1)} s through ${careful.areas.length} areas, ${careful.links.includes(guarded.id) ? 'still through' : 'around'} the guarded passage`}`)
    }
    const starts = navigation.expansions.filter((e: { startLocation?: number }) => e.startLocation !== undefined)
    const latticeRoute = (costs?: object) => { const found = starts.length < 2 ? undefined : nav.findRoute(navigation, starts[0].id, starts[1].id, costs && { costs })
      return found && { cost: Number(found.cost.toFixed(1)), chokes: found.nodes.filter((id: string) => id.startsWith('CHOKE')).length } }
    for (const found of routes) console.log(`route front ${found.front} caution ${found.caution}: ${found.cost.toFixed(1)} s through ${found.areas.length} areas, ${found.chokes.length} chokes`)
    console.log(`lattice routes: scout ${JSON.stringify(latticeRoute())} army ${JSON.stringify(latticeRoute({ ...nav.DEFAULT_ROUTE_COSTS, armyWidth: 12, narrowPenalty: 4, uphill: 6 }))}; lattice chokes ${navigation.chokes.length}`)

    // Every race of the catalog from player 1's start, ten game minutes each: the first on this
    // kernel, the others on a fresh one. The trial threat is not the player's knowledge.
    call('libCCAI_gf_ThreatClear', 1n)
    const grownAll: ReturnType<typeof economy>[] = []
    for (const [index, race] of (spatial.startLocations.length === 0 ? [] : facts.races).entries()) {
      const economyStarted = Date.now()
      const next = index === 0 ? undefined : await boot()
      try {
        if (next !== undefined) prepare(next.call)
        const grown = economy(next?.call ?? call, 1, spatial.startLocations[0], 600, 2, facts, race.id)
        grownAll.push(grown)
        console.log(`economy ${race.id}: 600 game seconds in ${Date.now() - economyStarted} ms`)
        console.log(modelLine(grown))
        for (const sample of grown.timeline) if (sample.time % 120 === 0) console.log(economyLine(sample))
        console.log(`  halls at ${grown.structures.filter(unit => unit.role === 2).map(unit => unit.position.join(',')).join(' ')}`)
      } finally { next?.kernel.dispose() }
    }
    const economyFailures = grownAll.flatMap(economyFaults)

    const lattice = navigation.expansions.map((e: any) => ({ id: e.id, position: e.position, state: e.placementState }))
    const near = (a: readonly number[], b: readonly number[], limit: number) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!) <= limit
    const failures: string[] = [...economyFailures]
    spatial.startLocations.forEach((at: number[], index: number) => {
      if (!sites.some(site => site.start === index + 1 && near(site.position, at, 0.01))) failures.push(`start location P${index + 1} @${at.join(',')} is not a site`)
    })
    const differences = [
      ...lattice.filter((e: any) => e.state === 'AVAILABLE' && !sites.some(site => site.valid && near(site.position, e.position, 3)))
        .map((e: any) => `lattice ${e.id} @${e.position.join(',')} has no valid Runtime site within 3`),
      ...sites.filter(site => site.valid && !lattice.some((e: any) => near(site.position, e.position, 3)))
        .map(site => `Runtime ${site.id} @${site.position.join(',')} has no lattice site within 3`),
      ...sites.filter(site => !site.valid && !lattice.some((e: any) => e.state !== 'AVAILABLE' && near(site.position, e.position, 8)))
        .map(site => `Runtime ${site.id} @${site.position.join(',')} found no hall position where lattice has no blocked site`),
    ]
    writeFileSync(join(outDir, `${name}-runtime-sites.json`), `${JSON.stringify({ name, sites, lattice, failures, differences, agreement, areas, links, routes, threats, economy: grownAll })}\n`)
    lab.writeIndex(outDir)
    console.log(`checks failed ${failures.length}${failures.map(f => `\n  ${f}`).join('')}`)
    console.log(`differences from lattice ${differences.length}${differences.map(d => `\n  ${d}`).join('')}`)
    if (failures.length > 0) process.exitCode = 1
  } finally { kernel.dispose() }
}

const LOSS_DRILL_SECOND = 1200
const LOSS_DRILL_COUNT = 12

async function main() {
  if (['--research-chain-campaign', '--research-chain-replay'].includes(process.argv[2]!)) {
    const [facts, output, race, ability, maker, firstSlot = '1', through = '840', ...flags] = process.argv.slice(3)
    const stock = flags.filter(f => f.startsWith('--minerals-per-patch='))
    assert.ok(stock.length <= 1 && stock.every(f => /^--minerals-per-patch=[1-9]\d{0,4}$/u.test(f)) &&
      (!stock.length || flags.some(f => f.startsWith('--economy-sites='))), 'Invalid mineral stock or missing site count')
    const mineralsPerPatch = Number(stock[0]?.split('=')[1] ?? 1500)
    // A real map (with its resolved catalogue) replaces the synthetic sites: --map=<SC2Map> --map-catalog=<json>.
    const mapFlags = flags.filter(f => /^--map(?:-catalog)?=.+$/u.test(f))
    const mapFile = mapFlags.find(f => f.startsWith('--map='))?.slice('--map='.length)
    const mapCatalog = mapFlags.find(f => f.startsWith('--map-catalog='))?.slice('--map-catalog='.length)
    assert.ok(mapFlags.length === 0 || (mapFlags.length === 2 && mapFile && mapCatalog && !stock.length &&
      !flags.some(f => f.startsWith('--economy-sites=')) && process.argv[2] === '--research-chain-campaign'),
      'A map needs --map and --map-catalog and replaces --economy-sites and --minerals-per-patch')
    assert.ok(facts && output && race && ability && maker && /^\d+$/u.test(firstSlot) &&
      flags.filter(f => f === '--loss-drill').length <= 1 && flags.filter(f => /^--economy-sites=[234]$/u.test(f)).length <= 1 &&
      flags.every(f => f === '--loss-drill' || stock.includes(f) || mapFlags.includes(f) || /^--economy-sites=[234]$/u.test(f)))
    const chain = { ability, maker, firstSlot: Number(firstSlot) }
    assert.ok(chain.firstSlot >= 1 && chain.firstSlot <= 28, 'Three research slots must fit in the catalogue ability')
    if (process.argv[2] === '--research-chain-replay') {
      assert.ok(process.argv.length <= 9, 'Only the autonomous campaign accepts a time limit')
      await replayResearch(facts, output, race, false, chain)
    } else {
      const researchThrough = Number(through)
      assert.ok(/^\d+$/u.test(through) && researchThrough >= 840 && researchThrough <= 1800 && researchThrough % 60 === 0,
        'Research time limit must be a whole minute from 840 to 1800 seconds')
      const lossDrill = flags.includes('--loss-drill')
      const economySites = Number(flags.find(f => f.startsWith('--economy-sites='))?.split('=')[1] ?? 0)
      assert.ok(!lossDrill || researchThrough >= LOSS_DRILL_SECOND + 120, 'Allow two minutes after the loss drill')
      const mapWorld = mapFile && mapCatalog ? await loadMapWorld(mapFile, mapCatalog) : undefined
      await technologyCampaign(facts, output, [race], undefined, true, true, undefined, true, 3, true, false, chain, researchThrough, lossDrill, economySites, mineralsPerPatch, mapWorld)
    }
    return
  }
  if (process.argv[2] === '--morph-replay') {
    const [facts, output, race] = process.argv.slice(3)
    assert.ok(facts && output && race && process.argv.length === 6)
    await technologyCampaign(facts, output, [race], undefined, true, true, undefined, true, 5, false, true)
    return
  }
  if (process.argv[2] === '--research-replay') {
    const [facts, output, race, ...flags] = process.argv.slice(3)
    assert.ok(facts && output && race && (flags.length === 0 || flags.length === 1 && flags[0] === '--ranked'))
    await replayResearch(facts, output, race, flags.length > 0)
    return
  }
  if (process.argv[2] === '--batch-replay') {
    const [facts, contract, output] = process.argv.slice(3)
    assert.ok(facts && contract && output && process.argv.length === 6)
    await replayBatchContract(facts, contract, output)
    return
  }
  if (['--yard-campaign', '--mcv-campaign', '--production-campaign'].includes(process.argv[2]!)) {
    const [input, output, ...flags] = process.argv.slice(3)
    const production = process.argv[2] === '--production-campaign'
    const races = flags.filter(flag => /^--race=\w+$/u.test(flag))
    const periods = flags.filter(flag => production && /^--study-period=[35]$/u.test(flag))
    const rankResearch = production && flags.includes('--ranked-research')
    assert.ok(input && output && races.length && periods.length <= 1 && races.length + periods.length + Number(rankResearch) === flags.length,
      'Expected FACTS.json REPORT.json --race=ID ... and optionally --study-period=3|5 and --ranked-research for production')
    await technologyCampaign(input, output, races.map(flag => flag.slice(7)), undefined, true, process.argv[2] !== '--yard-campaign',
      undefined, production, Number(periods[0]?.split('=')[1] ?? (rankResearch ? 3 : 5)), rankResearch)
    return
  }
  if (process.argv[2] === '--probe-production-requirements') {
    const [input, output, race, ...missing] = process.argv.slice(3)
    assert.ok(input && output && race && missing.length && new Set(missing).size === missing.length,
      'Usage: runtime-map.ts --probe-production-requirements FACTS REPORT RACE REQUIREMENT ...')
    await technologyCampaign(input, output, [race], undefined, true, true, missing, true)
    return
  }
  if (process.argv[2] === '--probe-missing-requirements') {
    const [input, output, race, product, ...missing] = process.argv.slice(3)
    assert.ok(input && output && race && product && missing.length && new Set(missing).size === missing.length,
      'Usage: runtime-map.ts --probe-missing-requirements FACTS REPORT RACE PRODUCT REQUIREMENT ...')
    await technologyCampaign(input, output, [race], product, false, false, missing)
    return
  }
  if (process.argv[2] === '--tech-production-campaign') {
    const [input, output, ...flags] = process.argv.slice(3)
    const products = flags.filter(flag => flag.startsWith('--product='))
    const races = flags.filter(flag => flag.startsWith('--race=')).map(flag => flag.slice('--race='.length))
    assert.ok(input && output && races.length && products.length + races.length === flags.length &&
      (!products.length || (races.length === 1 && products.length === 1 && products[0]!.length > 10)),
      'Usage: runtime-map.ts --tech-production-campaign FACTS.json REPORT.json --race=ID ... [--product=ID for one race]')
    await technologyCampaign(input, output, races, products[0]?.slice('--product='.length))
    return
  }
  if (process.argv[2] === '--economy-campaign') {
    const [input, output, ...flags] = process.argv.slice(3)
    const openingFood = flags.filter(flag => /^--opening-hall-food=[1-9]\d?$/u.test(flag))
    assert.ok(input && output && openingFood.length <= 1 && flags.every(flag =>
      flag === '--resume' || flag === '--trace-supply' || /^--race=\w+$/u.test(flag) || openingFood.includes(flag)),
      'Usage: runtime-map.ts --economy-campaign FACTS.json REPORT.json [--race=ID ...] [--resume] [--trace-supply] [--opening-hall-food=N]')
    const selected = flags.filter(flag => flag.startsWith('--race=')).map(flag => flag.slice('--race='.length))
    const bonus = openingFood.length ? Number(openingFood[0]!.slice('--opening-hall-food='.length)) : 0
    await economyCampaign(input, output, selected, flags.includes('--resume'), flags.includes('--trace-supply'), bonus)
    return
  }
  const [source, outDir, name, ...flags] = process.argv.slice(2)
  if (source === undefined) { await synthetic(); return }
  if (source === '--strategy') { await synthetic(true); return }
  const catalogPath = flags.find(flag => flag.startsWith('--catalog='))?.slice('--catalog='.length)
  const race = flags.find(flag => flag.startsWith('--race='))?.slice('--race='.length)
  if (!outDir || !name || !catalogPath) {
    throw new Error('usage: runtime-map.ts <map.SC2Map> <outDir> <name> --catalog=<resolved-catalog.json> [--race=<id>]')
  }
  await onMap(source, outDir, name, catalogPath, race)
}

/** Run one open carrier recipe through the AI's build order and pending construction poll. */
async function carrierExercise(boot: Awaited<ReturnType<typeof prepareSimulation>>, facts: CatalogFacts) {
  const recipe = facts.types.flatMap((type, maker) => type.makes.map((make, entry) => ({ maker, make, entry })))
    .find(({ make }) => make.carrier && !make.requires && facts.types[make.product]?.structure && !facts.types[make.product]?.dropOff)
  if (!recipe) return undefined
  const { maker, make, entry } = recipe
  const carrier = facts.types[make.carrier!]!
  const player = 1n
  const { kernel, call } = await boot()
  try {
    prepare(call)
    const initial = carrier.cost.map(cost => cost + 17)
    call('Sim_EcoMoney', player, BigInt(initial[0]!), BigInt(initial[1]!))
    call('Sim_EcoUnits', player, BigInt(maker), 1n, toFixed(59.5), toFixed(40.5))
    const additionalSupply = Math.max(0, -carrier.food) - facts.types[maker]!.food
    let supplier: { type: string; count: number } | undefined
    if (additionalSupply > 0) {
      const startingSupplier = facts.races[0]!.start.find(unit => (facts.types[unit.type]?.food ?? 0) > 0)
      assert.ok(startingSupplier, 'Expected a starting supplier for a carrier that costs supply')
      const provider = facts.types[startingSupplier.type]!
      const count = Math.ceil(additionalSupply / provider.food)
      call('Sim_EcoUnits', player, BigInt(startingSupplier.type), BigInt(count), toFixed(36), toFixed(72))
      supplier = { type: provider.id, count }
    }
    const startingUnits = call('Sim_EcoUnitTotal') as bigint
    const target = [51.5, 32.5] as const
    const order = () => call('Sim_EcoCarrierOrder', player, BigInt(maker), BigInt(entry), toFixed(target[0]), toFixed(target[1]))
    const stock = () => [0n, 1n].map(kind => Number(call('Sim_EcoStock', player, kind)))
    const pending = () => Number(call('Sim_EcoConstruction', player, 5n))
    const phase = (advance: boolean) => Number(call('Sim_EcoCarrierPhase', player, BigInt(make.carrier!), BigInt(make.product), advance))
    assert.equal(order(), true, 'The AI must order the carrier recipe')
    assert.equal(pending(), 1, 'The AI must track one pending placement')
    assert.equal(phase(false), 1, 'The carrier must first enter the production queue')
    assert.equal(order(), false, 'A retry must leave the pending order alone')
    const afterOrder = stock()
    assert.deepEqual(afterOrder, [17, 17], 'Training must debit the mobile unit cost once')
    const steps = [{ phase: 1, second: 0 }]
    const budget = Math.ceil(make.time + (carrier.deploy?.seconds ?? 0)) + 60
    for (let second = 1; second <= budget; second++) {
      const next = phase(true)
      if (steps.at(-1)!.phase !== next) steps.push({ phase: next, second })
      if (next === 4) break
    }
    assert.deepEqual(steps.map(step => step.phase), [1, 2, 3, 4], 'The carrier must train, appear, deploy and become a ready structure')
    phase(true)
    assert.equal(pending(), 0, 'The AI must clear the pending order when the building appears')
    assert.equal(call('Sim_EcoUnitTotal'), startingUnits + 1n, 'Only one finished structure may be added')
    assert.equal(fromFixed(call('Sim_EcoUnitAt', startingUnits, false)), target[0])
    assert.equal(fromFixed(call('Sim_EcoUnitAt', startingUnits, true)), target[1])
    const final = stock()
    assert.deepEqual(final, afterOrder, 'Placement must not pay for an already trained carrier')
    return { maker: facts.types[maker]!.id, carrier: carrier.id, product: facts.types[make.product]!.id,
      target, initial, afterOrder, final, steps, ...(supplier && { supplier }) }
  } finally { kernel.dispose() }
}

async function economyCampaign(input: string, output: string, selected: string[], resume: boolean, traceSupply: boolean, openingHallFood: number) {
  const runnerSha256 = createHash('sha256').update(readFileSync(fileURLToPath(import.meta.url))).digest('hex')
  const bytes = readFileSync(input)
  const all = JSON.parse(bytes.toString('utf8'))
  const catalog = all.$catalog
  assert.ok(catalog?.nativeCasc && Object.keys(catalog.races).length > 0, 'Expected verified SC2 economy facts')
  const ids = selected.length > 0 ? [...new Set(selected)] : Object.keys(catalog.races)
  assert.ok(!openingHallFood || selected.length === 1, 'An opening supply variant needs one specified race')
  assert.ok(!existsSync(output), 'The economy campaign already has a final report')
  for (const id of ids) {
    assert.ok(Object.hasOwn(catalog.races, id) && all[id]?.races?.length === 1 && all[id].races[0].id === id,
      `Missing economy facts for ${id}`)
  }
  for (const name of ['PortRoles.galaxy', 'EnginePort.galaxy', 'MapSites.galaxy', 'MapAreas.galaxy',
    'MapRoutes.galaxy', 'UnitModel.galaxy', 'Army.galaxy', 'Economy.galaxy', 'sim/SimEconomy.galaxy']) galaxy(name)
  if (ids.some(id => all[id].profile?.call)) galaxy('sim/SimBuilderCall.galaxy')
  const sourceSha256 = createHash('sha256')
    .update(JSON.stringify([...galaxySources].sort(([first], [second]) => first.localeCompare(second))))
    .digest('hex')
  const { runtimeArtifactPaths } = await multiverse('runtime/tools/kernel-artifacts.ts')
  const wasm = new Uint8Array(readFileSync(runtimeArtifactPaths().wasm))
  const kernelSha256 = createHash('sha256').update(wasm).digest('hex')
  const identity = { scenario: 'Economy600', races: ids, fuel: FUEL, ...(traceSupply && { traceSupply }), factsSha256: createHash('sha256').update(bytes).digest('hex'),
    ...(openingHallFood && { openingHallFood }),
    queueSha256: catalog.sha256, sourceSha256, runnerSha256, kernelSha256, nativeCasc: catalog.nativeCasc }
  const journal = output + '.jsonl'
  const rows: { race: string; status: string }[] = []
  if (resume) {
    const saved = readFileSync(journal, 'utf8')
    assert.ok(saved.endsWith('\n'), 'The economy campaign journal has a partial record')
    const [header, ...entries] = saved.trimEnd().split('\n')
    assert.deepEqual(JSON.parse(header!), identity, 'The economy campaign journal uses different inputs')
    for (const entry of entries) {
      const row = JSON.parse(entry)
      assert.ok(row.race === ids[rows.length] && ['passed', 'failed', 'unresolved'].includes(row.status),
        'The economy campaign journal has an unexpected result')
      rows.push(row)
    }
  } else {
    writeFileSync(journal, JSON.stringify(identity) + '\n', { flag: 'wx', flush: true })
  }
  for (const id of ids.slice(rows.length)) {
    const facts: CatalogFacts = all[id]
    const metadata = catalog.races[id] as { faction: string; packageGraphSha256: string }
    let row: { race: string; status: string } & Record<string, unknown>
    console.log(`${metadata.faction} (${id}): beginning 600-second Galaxy economy scenario`)
    try {
      const boot = await prepareSimulation(SYNTHETIC_STAND_INS + factsStandIns(facts), undefined,
        { profile: facts.profile, typeCount: facts.types.length, wasm, openingHallFood, traceSupply,
          carrier: facts.types.some(type => type.makes.some(make => make.carrier)) })
      const carrier = await carrierExercise(boot, facts)
      const { kernel, call } = await boot()
      try {
        prepare(call)
        const result = economy(call, 1, [59.5, 40.5], 600, 1, facts, id, traceSupply, openingHallFood)
        const last = result.timeline.at(-1)!
        const construction = { hall: Number(call('Sim_EcoConstruction', 1n, 0n)),
          extractor: Number(call('Sim_EcoConstruction', 1n, 1n)), expansionSite: Number(call('Sim_EcoConstruction', 1n, 2n)),
          outpost: facts.types[Number(call('Sim_EcoConstruction', 1n, 3n))]?.id ?? '',
          readyResourceSites: Number(call('Sim_EcoConstruction', 1n, 4n)) }
        const failures = economyFaults(result)
        if (facts.profile?.unsupportedCall) failures.push(`Builder call is not modelled: ${facts.profile.unsupportedCall}`)
        if (facts.profile?.unsupportedCarriers?.length) failures.push(`Production carriers are not modelled: ${facts.profile.unsupportedCarriers.join(', ')}`)
        if (facts.profile?.call && result.builderCalls === 0) failures.push('No profile builder call completed')
        if (facts.races[0]!.start.some(unit => facts.types[unit.type]?.deploy) && result.deployments === 0) {
          failures.push('No starting constructor deployed')
        }
        if (last.gathered[0]! <= 0) failures.push('No minerals gathered')
        if (construction.readyResourceSites < 2) failures.push('Second resource site has no ready base')
        if (last.gathered[1]! <= 0) failures.push('No gas gathered during the scenario')
        const status = failures.length === 0 ? 'passed' : 'failed'
        row = { ...metadata, race: id, status, failures, result, construction, ...(carrier && { carrier }) }
        console.log(`${id}: ${status}. ${economyLine(last)}${failures.length ? ` (${failures.join(', ')})` : ''}`)
      } finally { kernel.dispose() }
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error)
      row = { ...metadata, race: id, status: 'unresolved', detail }
      console.log(`${id}: unresolved. ${detail}`)
    }
    appendFileSync(journal, JSON.stringify(row) + '\n', { flush: true })
    rows.push(row)
  }
  const pass = rows.every(row => row.status === 'passed')
  writeFileSync(output, JSON.stringify({ ...identity,
    completeRoster: ids.length === (catalog.activeFactionCount ?? Object.keys(catalog.races).length),
    pass, rows }, null, 2) + '\n', { flag: 'wx', flush: true })
  if (!pass) process.exitCode = 1
}

type TechnologyRecipe = CatalogFacts['types'][number]['makes'][number]

function offeredTraining(make: TechnologyRecipe) {
  return make.command?.button === 'card' || make.command?.button === 'default'
}

function supportedTechnology(make: TechnologyRecipe) {
  return make.time > 0 && make.placement !== 'attach' && !make.blockedOnReadyMaker && !make.carrier && !make.warp && make.count === 1 &&
    (!make.requires || make.technology?.units !== undefined)
}

/** `addOns`: the facts are projected for production, where add-ons are ordered and their recipes counted. */
function technologyTargets(facts: CatalogFacts, product?: string, addOns = false) {
  const supported = (maker: number, make: TechnologyRecipe) => supportedTechnology(make) ||
    addOns && (isAttach(facts, maker, make) || !!make.technology?.atMaker)
  const needs = ({ technology }: TechnologyRecipe) => technology?.units ??
    (addOns ? technology?.atMaker?.units ?? [] : [])
  const local = (maker: number, make: TechnologyRecipe) => addOns ? (localGates(facts, maker, make) ?? []).flatMap(([type]) => type === maker ? [] : [type]) : []
  // Shapes that recipes ask of a structure; the changes of halls are the business of the economy.
  const shapes = addOns ? productionMorphs(facts).edges.filter(edge => !facts.types[edge.origin]!.dropOff) : []
  const starting = new Set(facts.races[0]!.start.flatMap(({ type }) => {
    const deployed = facts.types[type]?.deploy?.product
    return deployed ? [type, deployed] : [type]
  }))
  const reachable = new Map([...starting].map(type => [type, 0]))
  const call = facts.profile?.call
  if (call && starting.has(call.caller) && call.charge.max >= call.charge.use &&
      (call.charge.start >= call.charge.use || call.charge.interval > 0)) reachable.set(call.builder, 1)
  for (const maker of starting) {
    for (const recipe of facts.types[maker]!.makes) {
      if (recipe.kind !== 'train' || recipe.requires || !offeredTraining(recipe) || !supportedTechnology(recipe) ||
          !facts.types[recipe.product]?.makes.some(m => m.kind === 'build')) continue
      if (!reachable.has(recipe.product)) reachable.set(recipe.product, 1)
    }
  }
  const spawners = new Map<number, number>()
  let changed = true
  while (changed) {
    changed = false
    for (const [maker, level] of reachable) {
      const spawn = facts.types[maker]!.spawn
      if (spawn && spawn.max > 0 && (spawn.start > 0 || (spawn.period > 0 && spawn.count > 0)) &&
          (reachable.get(spawn.product) ?? Infinity) > level + 1) {
        reachable.set(spawn.product, level + 1)
        spawners.set(spawn.product, maker)
        changed = true
      }
      for (const { origin, product: shape, requirement } of shapes) {
        const gates = completeUnitGate(facts, requirement)!.map(gate => gate.target)
        if (origin !== maker || reachable.has(shape) || !gates.every(type => reachable.has(type))) continue
        reachable.set(shape, 1 + Math.max(level, ...gates.map(type => reachable.get(type)!)))
        changed = true
      }
      for (const make of facts.types[maker]!.makes) {
        const need = [...needs(make), ...local(maker, make)]
        if (make.kind !== 'build' || !supported(maker, make) || !need.every(type => reachable.has(type))) continue
        const depth = 1 + Math.max(level, ...need.map(type => reachable.get(type)!))
        if ((reachable.get(make.product) ?? Infinity) <= depth) continue
        reachable.set(make.product, depth)
        spawners.delete(make.product)
        changed = true
      }
    }
  }
  const targets = facts.types.flatMap((type, maker) => type.makes.flatMap((make, entry) => {
    const required = [...needs(make), ...local(maker, make)]
    const unit = facts.types[make.product]
    if ((product && unit?.id !== product) || make.kind !== 'train' || !supported(maker, make) || !reachable.has(maker) ||
        !required.every(id => reachable.has(id)) || !unit?.combat?.hits || unit.combat.waterOnly ||
        unit.structure || unit.harvests || unit.speed <= 0 || starting.has(make.product)) return []
    const depth = Math.max(reachable.get(maker)!, ...required.map(id => reachable.get(id)!))
    const spawner = spawners.get(maker)
    const newBuilding = [spawner ?? maker, ...required].some(i => !starting.has(i) && facts.types[i]!.structure)
    return depth > 0 && newBuilding ? [{ maker, entry, make, depth, required, product: make.product, spawner }] : []
  }))
  targets.sort((a, b) => Number(offeredTraining(b.make)) - Number(offeredTraining(a.make)) ||
    Number(Boolean(b.spawner && !starting.has(b.spawner) && !b.required.length)) -
    Number(Boolean(a.spawner && !starting.has(a.spawner) && !a.required.length)) ||
    (a.spawner && b.spawner ? a.depth - b.depth : 0) ||
    Number(b.required.some(id => !starting.has(id))) - Number(a.required.some(id => !starting.has(id))) ||
    b.depth - a.depth || a.make.time - b.make.time)
  return { targets, reachable }
}

export function chooseTechnology(facts: CatalogFacts, product?: string) {
  const { targets } = technologyTargets(facts, product)
  const target = targets.find(row => offeredTraining(row.make))
  return { target, candidates: targets.length, alternatives: targets.filter(row => row.product === target?.product) }
}

type TechnologyTarget = NonNullable<ReturnType<typeof chooseTechnology>['target']>

export function acceptedTechnologyRecipe(alternatives: TechnologyTarget[], maker: number, entry: number,
    product: number, ready: (type: number) => boolean) {
  const actual = alternatives.find(row => row.maker === maker && row.entry === entry && row.product === product)
  assert.ok(actual && offeredTraining(actual.make), 'No matching supported production command on this maker')
  assert.ok(ready(maker) && actual.required.every(ready), 'Training began before all prerequisites were ready')
  return actual
}

function exerciseTechnology(call: Call, facts: CatalogFacts, target: TechnologyTarget, alternatives: TechnologyTarget[]) {
  const player = 1n
  const id = (type: number) => facts.types[type]?.id ?? ''
  const number = (name: string, ...args: bigint[]) => Number(call(name, ...args))
  const initial = [4000, 3000]
  call('Sim_EcoMoney', player, BigInt(initial[0]!), BigInt(initial[1]!))
  for (const unit of facts.races[0]!.start) call('Sim_EcoUnits', player, BigInt(unit.type), BigInt(unit.count), toFixed(59.5), toFixed(40.5))
  let gates = 0
  for (const [maker, type] of facts.types.entries()) {
    for (const [entry, make] of type.makes.entries()) {
      const requires = make.technology?.units
      if (!requires || make.blockedOnReadyMaker) continue
      for (const unit of requires.length ? requires : [0]) {
        assert.ok(entry < 256 && gates < 512, 'Technology fixture capacity exceeded')
        call('Sim_EcoTechGate', BigInt(maker), BigInt(entry), BigInt(unit), 0n)
        gates += 1
      }
    }
  }
  assert.equal(call('Sim_EcoBegin', player, 0n), true, 'Galaxy could not model the starting roster')
  const bank = () => [number('Sim_EcoStock', player, 0n), number('Sim_EcoStock', player, 1n)]
  const scan = () => Array.from({ length: number('Sim_EcoUnitTotal') }, (_, uid) => {
    const at = BigInt(uid)
    return Array.from({ length: 7 }, (_, field) => number('Sim_EcoTechUnit', at, BigInt(field)))
  })
  const events: { second: number; stage: string; uid: number; type: string; maker?: string; entry?: number; parentUid?: number; bank: number[] }[] = []
  let seen = scan()
  const capture = (second: number) => {
    const current = scan()
    const wallet = bank()
    for (const [uid, unit] of current.entries()) {
      const [type, ready, training, trainEntry, building, buildEntry] = unit
      if (!type) continue
      const old = seen[uid]
      if (building && (old?.[4] !== building || old?.[5] !== buildEntry)) {
        events.push({ second, stage: 'build-order', uid, type: id(building), maker: id(type), entry: buildEntry, bank: wallet })
      }
      if (training && (old?.[2] !== training || old?.[3] !== trainEntry)) {
        events.push({ second, stage: 'train-order', uid, type: id(training), maker: id(type), entry: trainEntry, bank: wallet })
      }
      if (!old || old[0] !== type || old[1] !== ready) {
        events.push({ second, stage: ready ? 'ready' : 'foundation', uid, type: id(type), bank: wallet,
          ...(unit[6]! > 0 && { parentUid: unit[6]! - 1 }) })
      }
    }
    seen = current
  }
  const ownedReady = (type: number) => seen.some(unit => unit[0] === type && unit[1] === 1)
  const start = new Set(seen.filter(unit => unit[1]).map(unit => unit[0]))
  const diagnostic = (field: number) => number('Sim_EcoTechStatus', player, BigInt(field))
  const supply = () => [number('Sim_EcoSupply', player, true), number('Sim_EcoSupply', player, false)]
  const decisions: { second: number; budget: number; supply: number[]; bank: number[]; supplyReason: number }[] = []
  let accepted: TechnologyTarget | undefined
  let makerUid = -1
  let ready = false
  for (let second = 0; second < 600; second++) {
    if (ownedReady(target.product)) { ready = true; break }
    const beforeSupply = supply()
    const beforeBank = bank()
    call('Sim_EcoTechStep', player, BigInt(target.maker), BigInt(target.entry), BigInt(target.spawner ?? 0))
    const budget = diagnostic(5)
    if (!accepted && budget !== -1 && decisions.at(-1)?.budget !== budget) {
      decisions.push({ second, budget, supply: beforeSupply, bank: beforeBank, supplyReason: diagnostic(6) })
    }
    capture(second)
    const order = events.find(event => event.stage === 'train-order' && event.type === id(target.product))
    if (!accepted && order) {
      makerUid = order.uid
      const producer = seen[makerUid]!
      assert.equal(producer[1], 1, 'The actual producer must be ready')
      accepted = acceptedTechnologyRecipe(alternatives, producer[0]!, order.entry!, target.product, ownedReady)
      if (accepted.spawner) {
        const parent = producer[6]! - 1
        assert.equal(seen[parent]?.[0], accepted.spawner, 'Producer has the wrong parent')
        assert.equal(seen[parent]?.[1], 1, 'Parent was not ready')
        assert.ok(events.some(e => e.uid === makerUid && e.parentUid === parent && e.stage === 'ready'), 'Spawn not observed')
      }
      const unit = facts.types[target.product]!
      assert.deepEqual(order.bank, beforeBank.map((value, i) => value - unit.cost[i]!), 'Training debit differs from product cost')
      assert.ok(beforeSupply[1]! - beforeSupply[0]! >= Math.ceil(-unit.food), 'Training exceeded free supply')
    }
    call('Sim_EcoTechAdvance')
    capture(second + 1)
  }
  ready ||= ownedReady(target.product)
  const route = accepted ?? target
  const missingAtStart = [...new Set([route.spawner ?? route.maker, ...route.required])].filter(type => !start.has(type))
  const missingBuildings = missingAtStart.filter(type => facts.types[type]!.structure)
  const built = missingBuildings.length > 0 && missingBuildings.every(type => {
    const order = events.find(event => event.stage === 'build-order' && event.type === id(type))
    return order && events.some(foundation => foundation.stage === 'foundation' && foundation.type === id(type) &&
      foundation.second >= order.second && events.some(event => event.uid === foundation.uid && event.type === foundation.type &&
        event.stage === 'ready' && event.second >= foundation.second))
  })
  const queueObserved = Boolean(accepted)
  const consumed = accepted?.make.consumes ? seen[makerUid]?.[0] === 0 : undefined
  const passed = queueObserved && ready && consumed !== false && built
  return { status: passed ? 'passed' : 'failed', initial, final: bank(), missingAtStart: missingAtStart.map(id),
    decisions, ...(accepted && { accepted: { uid: makerUid, maker: id(accepted.maker), entry: accepted.entry,
      command: accepted.make.command, required: accepted.required.map(id), consumed } }),
    ...(!passed && { diagnostics: { known: diagnostic(0), buildFailure: diagnostic(1), wanted: [diagnostic(2), diagnostic(3)], workers: diagnostic(4) } }),
    ready, queueObserved, events, supply: supply() }
}

function exerciseYard(call: Call, facts: CatalogFacts, yard: NonNullable<CatalogFacts['yards']>[number]) {
  const maker = facts.types[yard.maker]!
  const make = maker.makes[yard.entry]!
  const product = facts.types[make.product]!
  assert.equal(make.kind, 'build')
  assert.ok(product.structure && !product.dropOff && !product.resource && make.time > 0)
  assert.equal(make.technology?.requirement, yard.placeGate)
  assert.deepEqual(yard.price, product.cost)
  const duration = Math.ceil(yard.seconds * 16)
  assert.ok(duration > 0 && duration < 9600)
  const uid = 0n, player = 1n, type = BigInt(make.product)
  const x = toFixed(51.5), y = toFixed(32.5)
  const order = () => call('libCCAI_port_OrderBuildRecipe', uid, type, x, y, BigInt(yard.maker), BigInt(yard.entry))
  const place = () => call('libCCAI_port_OrderPlace', uid, type, x, y)
  const holding = () => call('libCCAI_port_UnitHolding', uid)
  const bank = () => [0n, 1n].map(k => Number(call('Sim_EcoStock', player, k)))
  const fund = (price: number[]) => call('Sim_EcoMoney', player, BigInt(price[0]!), BigInt(price[1]!))
  const advance = (loops: number) => {
    while (loops > 0) { call('SimEco_Tick', BigInt(Math.min(8, loops))); loops -= 8 }
  }
  assert.equal(call('Sim_EcoYardConfigure', uid, BigInt(yard.maker), BigInt(yard.entry), BigInt(duration), 0n, 0n), true)
  call('Sim_EcoUnits', player, BigInt(yard.maker), 1n, toFixed(59.5), toFixed(40.5))
  assert.equal(place(), false, 'Cannot place without a preparation')
  for (const [i, amount] of yard.price.entries()) {
    if (!amount) continue
    const short = yard.price.map((price, k) => price - Number(k === i))
    fund(short)
    assert.equal(order(), false, 'Underfunded preparation')
    assert.deepEqual(bank(), short)
  }
  const initial = yard.price.map(price => price * 2 + 17)
  fund(initial)
  assert.equal(order(), true, 'Preparation refused')
  const paid = bank()
  assert.deepEqual(paid, yard.price.map(price => price + 17))
  assert.equal(order(), false, 'Duplicate preparation accepted')
  assert.equal(call('Sim_EcoYardConfigure', uid, BigInt(yard.maker), 0n, 1n, 0n, 0n), false)
  advance(duration - 1)
  assert.equal(holding(), 0n)
  assert.equal(place(), false, 'Early placement accepted')
  advance(1)
  assert.equal(holding(), type)
  assert.equal(order(), false, 'Prepared building overwritten')
  assert.equal(call('libCCAI_port_OrderPlace', uid, type, toFixed(-20), toFixed(-20)), false)
  assert.equal(holding(), type, 'Failed placement discarded the paid structure')
  assert.equal(call('Sim_EcoUnitTotal'), 1n)
  assert.equal(place(), true)
  assert.equal(holding(), 0n)
  assert.equal(place(), false)
  assert.equal(call('Sim_EcoUnitTotal'), 2n)
  assert.equal(call('libCCAI_port_UnitType', 1n), type)
  assert.equal(fromFixed(call('Sim_EcoUnitAt', 1n, false)), 51.5)
  assert.equal(fromFixed(call('Sim_EcoUnitAt', 1n, true)), 32.5)
  assert.deepEqual(bank(), paid, 'Second charge at placement')
  const routes = facts.yards!.flatMap(next => {
    if (next.maker !== yard.maker || !next.readyAny?.includes(make.product)) return []
    const build = maker.makes[next.entry]!
    const producer = facts.types[build.product]!
    return producer.makes.flatMap((train, entry) => {
      const fighter = facts.types[train.product]!
      if (train.kind !== 'train' || !train.command || train.command.button === 'unconfirmed' ||
          train.requires || train.blockedOnReadyMaker || train.warp || train.consumes || train.carrier ||
          !fighter.combat?.hits || train.time <= 0 || train.count < 1 || fighter.food >= 0 ||
          !Number.isInteger(fighter.food * train.count)) return []
      if (train.batch ? !train.batch.payUnitCost || train.batch.fee.some(Boolean) ||
          train.batch.products.length !== train.count || train.batch.products.some(t => t !== train.product) : train.count !== 1) return []
      return [{ next, build, producer, train, entry, fighter }]
    })
  })
  const result = { maker: maker.id, product: product.id, recipe: yard, initial, paid, afterPlacement: bank(),
    placeAtLoop: duration, readyAtLoop: duration + make.time * 16, point: [51.5, 32.5] }
  if (!routes.length) return { ...result, status: 'unresolved', reason: 'No supported fighter after placement' }
  const { next, build, producer, train, entry, fighter } = routes[0]!
  const buildOrder = () => call('libCCAI_port_OrderBuildRecipe', uid, BigInt(build.product),
    toFixed(55.5), y, BigInt(yard.maker), BigInt(next.entry))
  const wait = Math.ceil(next.seconds * 16)
  assert.equal(next.readyAny!.length, 2)
  assert.equal(call('Sim_EcoYardConfigure', uid, BigInt(next.maker), BigInt(next.entry),
    BigInt(wait), ...next.readyAny!.map(BigInt)), true)
  fund(next.price)
  assert.equal(buildOrder(), false, 'Unfinished prerequisite accepted')
  assert.deepEqual(bank(), next.price)
  advance(make.time * 16 - 1)
  assert.equal(call('Sim_EcoUnitReady', 1n), false)
  advance(1)
  assert.equal(call('Sim_EcoUnitReady', 1n), true)
  assert.equal(buildOrder(), true, 'Ready prerequisite rejected')
  assert.deepEqual(bank(), [0, 0])
  advance(wait)
  assert.equal(holding(), BigInt(build.product))
  assert.equal(call('libCCAI_port_OrderPlace', uid, holding(), toFixed(55.5), y), true, 'Producer placement')
  assert.equal(call('libCCAI_port_UnitType', 2n), BigInt(build.product))
  assert.deepEqual(bank(), [0, 0])
  const price = fighter.cost.map(n => n * train.count)
  const food = -fighter.food * train.count
  const issue = () => call('Sim_EcoYardTrain', 2n, BigInt(train.product), BigInt(build.product),
    BigInt(entry), BigInt(train.count), BigInt(-food))
  fund(price)
  assert.equal(issue(), false, 'Train accepted on unfinished structure')
  advance(build.time * 16)
  assert.equal(call('Sim_EcoUnitReady', 2n), true)
  const short = price.map(n => Math.max(0, n - 1))
  fund(short)
  assert.equal(issue(), false, 'Underfunded batch accepted')
  assert.deepEqual(bank(), short)
  assert.equal(call('libCCAI_port_UnitQueue', 2n), 0n)
  fund(price)
  const used = Number(call('libCCAI_port_SupplyUsed', player))
  assert.equal(issue(), true, 'Train refused')
  assert.equal(call('libCCAI_port_UnitQueue', 2n), 1n)
  assert.deepEqual(bank(), [0, 0])
  assert.equal(Number(call('libCCAI_port_SupplyUsed', player)), used + food)
  advance(recipeLoops(train) - 1)
  assert.equal(call('Sim_EcoUnitTotal'), 3n)
  advance(1)
  assert.equal(call('libCCAI_port_UnitQueue', 2n), 0n)
  assert.equal(call('Sim_EcoUnitTotal'), BigInt(3 + train.count))
  for (let i = 3; i < 3 + train.count; i++) {
    assert.equal(call('libCCAI_port_UnitType', BigInt(i)), BigInt(train.product))
    assert.equal(call('Sim_EcoUnitReady', BigInt(i)), true)
  }
  assert.equal(Number(call('libCCAI_port_SupplyUsed', player)), used + food)
  assert.deepEqual(bank(), [0, 0])
  return { ...result, status: 'passed', final: bank(), production: { producer: producer.id, recipe: next, command: train.command,
    fighter: fighter.id, count: train.count, price, food, controlledFunding: true,
    readyAtLoop: result.readyAtLoop + wait + build.time * 16 + recipeLoops(train) } }
}

// Expose registered preparation commands, not the two placement buttons that release each charge.
// Require the ordinary form in the planning graph. The port accepts either completed form.
// Replay the accepted quote against the independent timed queue. Technology
// and supply providers are ready here. Restrict to the payments this port models.
async function replayBatchContract(input: string, contract: string, output: string) {
  const hash = (data: Uint8Array) => createHash('sha256').update(data).digest('hex')
  const bytes = readFileSync(input), log = readFileSync(contract)
  const all = JSON.parse(bytes.toString()), report = JSON.parse(log.toString())
  assert.ok(report.scenario === 'BatchContract' && report.rows.length && !existsSync(output))
  assert.equal(hash(bytes), report.factsSha256)
  const { runtimeArtifactPaths } = await multiverse('runtime/tools/kernel-artifacts.ts')
  const wasm = new Uint8Array(readFileSync(runtimeArtifactPaths().wasm))
  assert.equal(hash(wasm), report.kernelSha256)
  const rows = []
  for (const race of new Set<string>(report.rows.map((row: any) => row.race))) {
    const facts: CatalogFacts = all[race]
    const boot = await prepareSimulation(SYNTHETIC_STAND_INS + factsStandIns(facts), undefined,
      { typeCount: facts.types.length, wasm, openingHallFood: 0, yard: true })
    for (const row of report.rows.filter((item: any) => item.race === race)) {
      const maker = facts.types.findIndex(t => t.id === row.maker)
      const recipe = facts.types[maker]!.makes[row.entry]!
      const product = facts.types[recipe.product]!
      assert.ok(recipe.kind === 'train' && recipe.time > 0 && !recipe.warp && !recipe.consumes)
      assert.deepEqual(recipe.command, row.command)
      assert.equal(product.id, row.id)
      assert.equal(recipe.count, row.count)
      if (recipe.batch) assert.ok(recipe.batch.payUnitCost && !recipe.batch.fee.some(Boolean) &&
        recipe.batch.products.length === row.count && recipe.batch.products.every(t => t === recipe.product))
      else assert.equal(row.count, 1)
      const [cash, gas, food] = row.quote
      assert.equal(food, -product.food * row.count)
      const { kernel, call } = await boot()
      try {
        const bank = () => [0n, 1n].map(k => Number(call('Sim_EcoStock', 1n, k)))
        const sample = (loop: number) => ({ loop, bank: bank(), used: Number(call('libCCAI_port_SupplyUsed', 1n)),
          queue: Number(call('libCCAI_port_UnitQueue', 0n)), created: Number(call('Sim_EcoUnitTotal')) - 2 })
        const supply = facts.types.findIndex(t => t.structure && t.food >= food)
        assert.ok(supply > 0)
        for (const t of [maker, supply]) call('Sim_EcoUnits', 1n, BigInt(t), 1n, toFixed(59.5), toFixed(40.5))
        call('Sim_EcoMoney', 1n, BigInt(cash), BigInt(gas))
        const before = sample(0)
        const issue = () => call('Sim_EcoYardTrain', 0n, BigInt(recipe.product), BigInt(maker), BigInt(row.entry),
          BigInt(row.count), BigInt(-food))
        assert.equal(issue(), true)
        const paid = sample(0)
        assert.deepEqual(paid, { loop: 0, bank: [0, 0], used: before.used + food, queue: 1, created: 0 })
        assert.equal(issue(), false)
        assert.deepEqual(sample(0), paid)
        const duration = recipeLoops(recipe)
        for (let left = duration - 1; left > 0; left -= 8) call('SimEco_Tick', BigInt(Math.min(8, left)))
        const pending = sample(duration - 1)
        assert.deepEqual(pending, { ...paid, loop: duration - 1 })
        call('SimEco_Tick', 1n)
        const done = sample(duration)
        assert.deepEqual(done, { ...paid, loop: duration, queue: 0, created: row.count })
        for (let uid = 2; uid < 2 + row.count; uid++) {
          assert.equal(call('libCCAI_port_UnitType', BigInt(uid)), BigInt(recipe.product))
          assert.equal(call('Sim_EcoUnitReady', BigInt(uid)), true)
        }
        rows.push({ race, maker: row.maker, product: row.id, command: row.command, before, paid, pending, done })
        console.log(row.id, done)
      } finally { kernel.dispose() }
    }
  }
  writeFileSync(output, JSON.stringify({ scenario: 'TimedBatchReplay', loopsPerSecond: 16, contractSha256: hash(log),
    kernelSha256: hash(wasm), runnerSha256: hash(readFileSync(new URL(import.meta.url))), rows }, null, 2) + '\n', { flag: 'wx' })
}

function productionWarps(facts: CatalogFacts) {
  const pools = new Map<string, number>()
  return facts.types.flatMap((t, maker) => t.makes.flatMap((m, entry) => {
    const w = m.warp
    if (!w || w.start !== 0 || w.use !== 1 || w.chargeInterval || w.cooldown || m.requires ||
        m.consumes || m.count !== 1 || !Number.isInteger(w.materialize) || w.materialize <= 0) return []
    const matches = facts.types.flatMap((type, source) => (type.warpSources ?? []).flatMap(s =>
      type.warpSources!.length === 1 && s.pool === w.pool && s.amount === 1 && s.cap > 0 &&
      s.period > 0 && s.cooldown > 0 && s.consumers.some(c => c.product === facts.types[m.product]!.id)
        ? [{ source, s }] : []))
    if (matches.length !== 1) return []
    if (!pools.has(w.pool)) pools.set(w.pool, pools.size + 1)
    return [{ maker, entry, product: m.product, pool: pools.get(w.pool)!, w, ...matches[0]! }]
  }))
}

export function projectProduction(facts: CatalogFacts, production = false) {
  const view = structuredClone(facts)
  // Only the direct-attack production scenario uses this mask to identify
  // fighters, price their idle producers and select a relevant study.
  if (production) for (const type of view.types) {
    if (type.combat?.attackCommand === false) type.combat.hits = 0
  }
  const direct = production && !facts.yards?.length
  assert.ok(direct || facts.yards?.length, 'Expected a registered yard')
  view.yards = []
  // An unconditional instant transformation can be represented by its ready
  // form from the same build order. Only fold identical production cards.
  if (direct) for (const builder of view.types) for (const make of builder.makes) {
    if (make.kind !== 'build') continue
    const base = facts.types[make.product]!
    const automatic = base.structureMorphs?.filter(m => m.execution?.automatic)
    if (!base.structure || automatic?.length !== 1) continue
    const morph = automatic[0]!, exec = morph.execution!, ready = facts.types[morph.product]!
    if (morph.requirement || morph.time || exec.validators.length || exec.abilityFeeOnly?.some(Boolean) ||
        !ready.structure || ready.structureMorphs?.some(m => m.execution?.automatic) ||
        facts.races.some(r => r.start.some(s => s.type === make.product)) ||
        facts.types.some(t => t.makes.some(m => m.technology?.units?.includes(make.product))) ||
        base.food !== ready.food || base.dropOff !== ready.dropOff || base.resource !== ready.resource ||
        base.cost.some((v, i) => v !== ready.cost[i]) || JSON.stringify(base.makes) !== JSON.stringify(ready.makes)) continue
    make.product = morph.product
  }
  const warps = direct ? productionWarps(view) : []
  // An add-on the maker can order itself, and a recipe that asks its maker for such add-ons.
  const addOnRecipe = (maker: number, m: TechnologyRecipe) => production && isAttach(facts, maker, m) &&
    m.time > 0 && m.count === 1 && !m.carrier && !m.blockedOnReadyMaker &&
    (!m.requires || m.technology?.units !== undefined || m.technology?.atMaker?.attached.length === 0 && atMaker(maker, m))
  // ... or for a shape or a behaviour that some structure of the player can be brought to give.
  const { routes } = productionMorphs(facts)
  const obtainable = new Set([...routes.keys(), ...facts.types.flatMap(t => t.makes.flatMap(m => m.kind === 'build' ? [m.product] : []))])
  const atMaker = (maker: number, m: TechnologyRecipe): boolean => direct && !!m.technology?.atMaker &&
    !!localGates(facts, maker, m)?.every(([type, kind]) => kind === ATTACHED
      ? facts.types[maker]!.makes.some(make => make.product === type && addOnRecipe(maker, make)) : type === maker || obtainable.has(type))
  for (const [maker, type] of view.types.entries()) {
    const makes: TechnologyRecipe[] = []
    for (const [entry, m] of type.makes.entries()) {
      if (m.kind === 'build') {
        if (direct) {
          if (addOnRecipe(maker, m)) { makes.push(m); continue }
          // Require a confirmed ordinary ranged placement outside the original town-hall fixtures.
          if ((!type.structure || ((type.dropOff || m.placement === 'direct') && (m.range ?? 0) > 0)) &&
              supportedTechnology(m)) makes.push(m)
          continue
        }
        const yard = facts.yards!.find(y => y.maker === maker && y.entry === entry)
        if (!yard || (!production && (yard.support || yard.readyAll?.length))) continue
        view.yards.push({ ...yard, entry: makes.length })
        m.technology = { requirement: yard.requirement }
      } else {
        if (m.preparation) {
          const prep = m.preparation
          if (!production || direct || !facts.yards?.some(y => y.maker === maker) ||
              m.kind !== 'train' || m.time !== 0 || !m.requires || m.technology?.requirement !== prep.releaseGate ||
              m.command?.ability + ',' + m.command?.slot !== prep.release || !view.types[m.product]?.deploy ||
              !Number.isSafeInteger(prep.seconds) || prep.seconds < 1 || m.trainLoops || m.batch || m.warp || m.consumes) continue
          // The registered support queue owns the whole cost. The automatic
          // release has no net cost and no train time of its own.
          m.time = prep.seconds
          m.requires = false
          delete m.technology
        }
        if (m.warp) {
          if (!warps.some(w => w.maker === maker && w.entry === entry)) continue
          m.command = { ability: m.warp.ability, slot: 'Train' + (m.warp.command + 1), button: 'card' }
          m.trainLoops = m.warp.materialize * 16
        }
        if (!offeredTraining(m) || m.blockedOnReadyMaker || m.carrier ||
            (m.requires && !(production && m.technology?.units) && !atMaker(maker, m)) || m.time <= 0) continue
        if (m.batch ? !m.batch.payUnitCost || m.batch.fee.some(Boolean) || m.batch.products.length !== m.count ||
            m.batch.products.some(t => t !== m.product) || !Number.isInteger(view.types[m.product]!.food * m.count) : m.count !== 1) continue
      }
      makes.push(m)
    }
    type.makes = makes
    // Missing construction requirements can hide the economic role from
    // ArmyOffer. Keep the same personnel boundary as the fighter census
    // without making an unavailable building legal or changing the catalog.
    if (production && type.combat?.hits && !type.harvests &&
        economyPersonnel(facts, maker) && !economyPersonnel(view, maker)) type.combat.hits = 0
  }
  return view
}

function studyHiddenAfterOrder(nodes: ReadonlyMap<string, any>, requirement: string, upgrade: string) {
  const gates = nodes.get('Requirement/' + requirement)?.fields.NodeArray
  let show = nodes.get('RequirementNode/' + gates?.find((gate: any) => gate.index === 'Show')?.value.Link)
  if (show?.typeId === 'CRequirementAnd' && show.fields.OperandArray?.length === 1)
    show = nodes.get('RequirementNode/' + show.fields.OperandArray[0].value)
  const operands = show?.fields.OperandArray
  if (!(show?.typeId === 'CRequirementNot' && operands?.length === 1) &&
      !(show?.typeId === 'CRequirementEq' && operands?.length === 2 && operands[1].value === 0)) return false
  const check = nodes.get('RequirementNode/' + operands[0].value)
  return check?.typeId === 'CRequirementCountUpgrade' && check.fields.Count.Link === upgrade &&
    check.fields.Count.State === 'QueuedOrBetter'
}

export function addStudy(facts: CatalogFacts, requirements: any[], limit = 1) {
  const nodes = new Map(requirements.map(n => [n.namespace + '/' + n.entityId, n]))
  const direct = facts.yards!.length ? undefined : technologyTargets(facts, undefined, true)
  const makers = new Set(direct ? [...direct.reachable.keys()].map(i => facts.types[i]!.id) :
    facts.yards!.map(y => facts.types[facts.types[y.maker]!.makes[y.entry]!.product]!.id))
  const opening = new Set(direct ? direct.targets.map(t => facts.types[t.product]!.id) :
    facts.yards!.filter(y => !y.readyAll?.length).flatMap(y => {
    const maker = facts.types[facts.types[y.maker]!.makes[y.entry]!.product]!
    return maker.makes.filter(m => m.kind === 'train' && !m.requires && facts.types[m.product]!.combat?.hits)
      .map(m => facts.types[m.product]!.id)
  }))
  // Prefer a reachable early lab and the broadest coverage of reachable fighters at that depth.
  if (direct) for (const w of productionWarps(facts)) {
    if (direct.reachable.has(w.source) && direct.reachable.has(w.maker)) opening.add(facts.types[w.product]!.id)
  }
  const candidates = facts.studies?.filter(s => {
    if (!(s.card || s.defaultButton) || !makers.has(s.maker) || !Number.isInteger(s.seconds) || s.seconds <= 0 ||
        !s.price.every(v => Number.isInteger(v) && v >= 0)) return false
    const gates = nodes.get('Requirement/' + s.requirement)?.fields.NodeArray
    if (!gates || gates.some((g: any) => {
      if (g.index === 'Show' || !g.value.Link) return false
      const gate = nodes.get('RequirementNode/' + g.value.Link)
      return g.index !== 'Use' || gate?.typeId !== 'CRequirementAnd' || !!gate.fields.OperandArray?.length
    })) return false
    return studyHiddenAfterOrder(nodes, s.requirement, s.upgrade) && s.affected.some(id => opening.has(id))
  })
  const depth = (id: string) => direct?.reachable.get(facts.types.findIndex(t => t.id === id)) ?? Infinity
  const coverage = (ids: string[]) => ids.filter(id => opening.has(id)).length
  if (direct) candidates?.sort((a, b) => depth(a.maker) - depth(b.maker) || coverage(b.affected) - coverage(a.affected))
  const selected: NonNullable<CatalogFacts['studies']> = []
  for (const study of candidates ?? []) {
    if (selected.some(s => s.upgrade === study.upgrade)) continue
    selected.push(study)
    if (selected.length === limit) break
  }
  facts.studies = selected
  for (const study of selected) registerStudy(facts, study, false)
}

function registerStudy(facts: CatalogFacts, study: NonNullable<CatalogFacts['studies']>[number], requires: boolean) {
  const lab = facts.types.find(t => t.id === study.maker)!
  lab.makes.push({ kind: 'research', product: facts.types.length, time: study.seconds, count: 1,
    requires, consumes: false, keeps: false, range: 0 })
  facts.types.push({ id: study.upgrade, race: lab.race, cost: study.price, food: 0, dropOff: false, harvests: false,
    resource: 0, resourceGas: false, structure: false, speed: 0, makes: [] })
}

type StudyChain = { ability: string; maker: string; firstSlot: number }

function addResearchChain(facts: CatalogFacts, requirements: any[], control: StudyChain) {
  const nodes = new Map(requirements.map(row => [row.namespace + '/' + row.entityId, row]))
  const studies = [control.firstSlot, control.firstSlot + 1, control.firstSlot + 2].map(slot => {
    const rows = facts.studies!.filter(row => row.maker === control.maker && row.command === control.ability + ',Research' + slot)
    assert.equal(rows.length, 1, 'Expected one catalogue research command in slot ' + slot)
    assert.ok(rows[0]!.card || rows[0]!.defaultButton)
    return rows[0]!
  })
  const exact = (link: string) => facts.types.findIndex(type => type.id === link)
  const conditions = studies.map(study => {
    const requirement = nodes.get('Requirement/' + study.requirement)
    assert.ok(requirement, study.requirement)
    assert.ok(studyHiddenAfterOrder(nodes, study.requirement, study.upgrade), 'Unsupported Show condition for ' + study.upgrade)
    const root = requirement.fields.NodeArray?.find((node: any) => node.index === 'Use')?.value.Link
    if (!root || root === '$Null') return []
    const gates = []
    const stack = [{ id: root, path: [] as string[] }]
    while (stack.length) {
      const { id, path } = stack.pop()!
      assert.ok(!path.includes(id) && path.length < 24, 'Cyclic or overlong requirement ' + id)
      const node = nodes.get('RequirementNode/' + id)
      assert.ok(node, id)
      const operands = node.fields.OperandArray?.map((operand: any) => operand.value) ?? []
      if (node.typeId === 'CRequirementAnd') {
        assert.ok(operands.length <= 24 && operands.every((operand: unknown) => typeof operand === 'string'), id)
        for (const operand of operands.reverse()) stack.push({ id: operand, path: [...path, id] })
      } else if (node.typeId === 'CRequirementEq' && operands.length === 2 && operands[1] === 1) {
        assert.equal(nodes.get('RequirementNode/' + operands[0])?.typeId, 'CRequirementCountUpgrade', id)
        stack.push({ id: operands[0], path: [...path, id] })
      } else {
        const { Link, State } = node.fields.Count ?? {}
        assert.equal(State, 'CompleteOnly', id)
        if (node.typeId === 'CRequirementCountUpgrade') gates.push({ kind: 'upgrade' as const, link: String(Link) })
        else {
          assert.equal(node.typeId, 'CRequirementCountUnit', id)
          assert.ok(exact(Link) > 0 && facts.types[exact(Link)]!.structure, 'Unqualified structure condition ' + Link)
          gates.push({ kind: 'unit' as const, link: String(Link) })
        }
      }
      assert.ok(gates.length + stack.length <= 24, 'Requirement exceeds the replay limit')
    }
    return gates
  })
  facts.studies = studies
  for (const [index, study] of studies.entries()) {
    const gates = conditions[index]!
    assert.ok(Number.isSafeInteger(study.seconds) && study.seconds > 0 && study.price.every(v => Number.isSafeInteger(v) && v >= 0))
    for (const gate of gates.filter(row => row.kind === 'upgrade'))
      assert.ok(studies.slice(0, index).some(prior => prior.upgrade === gate.link), 'Missing earlier research ' + gate.link)
    registerStudy(facts, study, gates.length > 0)
  }
  for (const [index, gates] of conditions.entries()) {
    if (index > 0) assert.ok(gates.some(gate => gate.kind === 'upgrade' && gate.link === studies[index - 1]!.upgrade),
      'The real command does not require its previous tier')
  }
  return conditions.map(gates => gates.map(gate => ({ ...gate, type: exact(gate.link) })))
}

/** Adapt the game catalogue and handles while retaining the authored upgrade controller. */
function rankedResearchSource(facts: CatalogFacts) {
  const lookup = facts.studies!.flatMap(study => {
    const upgrade = facts.types.findIndex(t => t.id === study.upgrade)
    const affected = study.affected.map(id => facts.types.findIndex(t => t.id === id)).filter(type => type > 0)
    assert.ok(upgrade > 0 && affected.length, study.upgrade)
    return [`    if (upgrade == ${upgrade}) {`, `        if (index < 0) { return ${affected.length}; }`,
      ...affected.map((type, index) => `        if (index == ${index}) { return ${type}; }`), '    }']
  })
  let source = galaxy('tactics/Upgrades.galaxy').replaceAll('\r\n', '\n')
  const cut = (start: string, end: string, replacement = '') => {
    const begin = source.indexOf(start)
    const after = source.indexOf(end, begin + start.length)
    assert.ok(begin >= 0 && after > begin, start)
    source = source.slice(0, begin) + replacement + source.slice(after)
  }
  cut('int libCCAI_ug_EffectUnit(', 'int libCCAI_ug_Worth(')
  cut('    int at;\n    int recipe;\n    int exactType;\n    int worth;', '    if (upgrade <= 0', '    int worth;\n')
  cut('    name = libCCAI_port_UpgName[upgrade];', '    worth = 0;',
    '    n = SimResearch_Affected(upgrade, -1);\n')
  cut('        if (direct) { t = DataTableGetInt', '        t = libCCAI_port_TypeBase(t);',
    '        t = SimResearch_Affected(upgrade, k);\n')
  cut('    if (direct && (libCCAI_ug_WeaponEffects', '    libCCAI_ug_WorthEpoch[upgrade] = libCCAI_ug_Census;')
  cut('bool libCCAI_ug_UtilityResearch(', 'int libCCAI_ug_TypeWorth(',
    'bool libCCAI_ug_UtilityResearch(int upgrade) { return false; }\n')
  cut('bool libCCAI_ug_Tick_Func(', 'void libCCAI_ug_Init(')
  source = source.slice(0, source.indexOf('void libCCAI_ug_Init('))
    .replace(/^trigger libCCAI_ug_Tick;\r?$/mu, '')
    .replace(/\bunit(?=\[| maker[;, ])/gu, 'int')
    .replace(/\bnull\b/gu, '0')
    .replace('libCCAI_port_MakeProductOf[recipe]', 'libCCAI_port_MakeProduct(recipe / 256, recipe % 256)')
    .replace('UnitIsAlive(maker) && UnitGetOwner(maker) == p', 'libCCAI_port_UnitAlive(maker - 1) && SimEco_Owner[maker - 1] == p')
    .replace('string libCCAI_ug_BuildWaitKey', 'int libCCAI_ug_BuildWaitKey')
    .replace('"libCCAI_UpgradeBuildWait/" + IntToString(p) + "/" + IntToString(type)', 'p * SimResearch_Types + type')
    .replace('DataTableGetInt(true, libCCAI_ug_BuildWaitKey(p, type))', 'SimResearch_BuildWait[libCCAI_ug_BuildWaitKey(p, type)]')
    .replaceAll(/DataTableSetInt\(true, libCCAI_ug_BuildWaitKey\(p, type\), now \+ (\d+)\);/gu,
      'SimResearch_BuildWait[libCCAI_ug_BuildWaitKey(p, type)] = now + $1;')
    .replaceAll('libCCAI_port_UpgTotal', 'SimResearch_Types - 1')
    .replaceAll(/\[(?:512|2048)\](?= libCCAI_ug_)/gu, '[' + facts.types.length + ']')
  assert.ok(!/\b(?:CatalogFieldValueGet|DataTableGetInt|DataTableSetInt|trigger)\b/u.test(source))
  return `
int[${facts.types.length * 16}] SimResearch_BuildWait;
int libCCAI_port_UnitBy(int uid) { return uid + 1; }
int libCCAI_port_MakeAt(int type, int entry) {
    if (entry < 0 || entry >= libCCAI_port_TypeMakes(type) || entry >= 256) { return -1; }
    return type * 256 + entry;
}
bool libCCAI_bo_Active(int player) { return false; }
int SimResearch_Affected(int upgrade, int index) {
${lookup.join('\n')}
    return 0;
}
${source}
void Sim_ResearchSetup(int player) {
    SimEco_Loop = 480 * SimEco_Loops;
    libCCAI_EcoHome[player] = 1;
    libCCAI_TechManagedResearch = true;
}
void Sim_ResearchReview(int player) { libCCAI_ug_Player(player); }
int Sim_ResearchState(int player, int subject, int field) {
    if (field == 0) { return SimResearch_At[subject * 16 + player]; }
    if (field == 1) { return SimResearch_Maker[subject * 16 + player]; }
    if (field == 2) { return libCCAI_ug_BuildAt[player]; }
    if (field == 3) { return SimResearch_BuildWait[libCCAI_ug_BuildWaitKey(player, subject)]; }
    if (field == 4) { return libCCAI_EcoStudyReview[player]; }
    if (field == 5) { return libCCAI_gf_ArmyMoney(player, libCCAI_ArmyKeep[player]); }
    if (field == 7) { return libCCAI_EcoUpgradeGasTarget[player]; }
    return libCCAI_gf_EcoSpendableGas(player);
}
`
}

async function replayResearch(input: string, output: string, race: string, ranked: boolean,
  chain?: StudyChain) {
  const bytes = readFileSync(input)
  const all = JSON.parse(bytes.toString())
  const graph = all.$catalog.races[race]
  assert.ok(graph && !existsSync(output))
  const facts = projectProduction(all[race], true)
  const requirements = all.$catalog.graphs[graph.packageGraphSha256].requirements
  const gates = chain ? addResearchChain(facts, requirements, chain) : undefined
  if (!chain) addStudy(facts, requirements, 2)
  assert.equal(facts.studies?.length, chain ? 3 : 2, 'Expected distinct research commands with supported eligibility')
  const studies = researchRecipes(facts)
  const { runtimeArtifactPaths } = await multiverse('runtime/tools/kernel-artifacts.ts')
  const wasm = new Uint8Array(readFileSync(runtimeArtifactPaths().wasm))
  const boot = await prepareSimulation(SYNTHETIC_STAND_INS + factsStandIns(facts), undefined,
    { typeCount: facts.types.length, wasm, openingHallFood: 0, technology: true, autonomous: facts,
      production: true, researchReplay: true, chainResearch: !!chain, rankResearch: ranked, profile: facts.profile })
  if (ranked) {
    await exerciseRankedResearch(boot, facts, output, race, graph, bytes, wasm)
    return
  }
  const { kernel, call } = await boot()
  const n = (name: string, ...args: number[]) => call(name, ...args.map(BigInt))
  if (gates) {
    try {
      const controls = exerciseResearchChain(call, kernel, studies, gates)
      const hash = (data: Uint8Array) => createHash('sha256').update(data).digest('hex')
      writeFileSync(output, JSON.stringify({ scenario: 'TieredResearchReplay', race, graph, chain, studies: facts.studies,
        factsSha256: hash(bytes), kernelSha256: hash(wasm), sourceSha256: hash(Buffer.from(JSON.stringify([...galaxySources]))),
        runnerSha256: hash(readFileSync(new URL(import.meta.url))), controls }, null, 2) + '\n', { flag: 'wx' })
    } finally { kernel.dispose() }
    return
  }
  const [a, b] = studies as [typeof studies[number], typeof studies[number]]
  const money = (player: number, funds: readonly number[]) => n('Sim_EcoMoney', player, funds[0]!, funds[1]!)
  const bank = (player: number) => [0, 1].map(k => Number(n('Sim_EcoStock', player, k)))
  const begun = (player: number, study: typeof a) => n('libCCAI_port_UpgradeBegun', player, study.upgrade)
  const issue = (uid: number, study: typeof a) => n('libCCAI_port_OrderResearchRecipe', uid, study.maker, study.entry)
  const queues = () => [0, 1, 2, 3].map(uid => Number(n('libCCAI_port_UnitQueue', uid)))
  try {
    for (const [player, maker] of [[1, a.maker], [1, b.maker], [1, a.maker], [2, a.maker]] as const) {
      call('Sim_EcoUnits', BigInt(player), BigInt(maker), 1n, toFixed(59.5), toFixed(40.5))
    }
    assert.equal(n('Sim_EcoUnitTotal'), 4n)
    assert.equal(begun(1, a), false)
    assert.equal(issue(0, a), false, 'Unfunded research must be refused')
    const funds = a.price.map((part, i) => part * 2 + b.price[i]!)
    money(1, funds)
    money(2, a.price)
    assert.equal(issue(0, a), true)
    assert.equal(begun(1, a), true)
    assert.equal(begun(1, b), false)
    assert.equal(begun(2, a), false)
    assert.equal(issue(2, a), false, 'Duplicate research at a free lab')
    if (a.maker === b.maker) assert.equal(issue(0, b), false, 'A busy lab cannot start a second research')
    assert.deepEqual(bank(1), a.price.map((part, i) => part + b.price[i]!))
    assert.equal(issue(1, b), true)
    assert.equal(issue(3, a), true)
    assert.deepEqual(bank(1), a.price)
    assert.deepEqual(bank(2), [0, 0])
    const paidQueues = queues()
    assert.deepEqual(paidQueues, [1, 1, 0, 1])
    const loops = Math.max(a.seconds, b.seconds) * 16
    for (let loop = 1; loop <= loops; loop++) {
      n('SimEco_Tick', 1)
      if (loop === a.seconds * 16 - 1 || loop === a.seconds * 16 ||
          loop === b.seconds * 16 - 1 || loop === b.seconds * 16) {
        assert.deepEqual(queues(), [Number(loop < a.seconds * 16), Number(loop < b.seconds * 16), 0, Number(loop < a.seconds * 16)])
      }
    }
    assert.equal(n('libCCAI_port_UpgradeQueued', 1, a.upgrade), true, 'Queued or better includes completed research')
    assert.equal(begun(2, b), false)
    assert.equal(issue(2, a), false, 'Completed research cannot be purchased again')
    assert.deepEqual(bank(1), a.price)
    const hash = (data: Uint8Array) => createHash('sha256').update(data).digest('hex')
    writeFileSync(output, JSON.stringify({ scenario: 'TimedResearchReplay', race, graph, studies: facts.studies,
      factsSha256: hash(bytes), kernelSha256: hash(wasm), sourceSha256: hash(Buffer.from(JSON.stringify([...galaxySources]))),
      runnerSha256: hash(readFileSync(new URL(import.meta.url))), paidQueues, finalQueues: queues(), loops }, null, 2) + '\n', { flag: 'wx' })
  } finally { kernel.dispose() }
}

function researchRecipes(facts: CatalogFacts) {
  return facts.studies!.map(study => {
    const maker = facts.types.findIndex(t => t.id === study.maker)
    const upgrade = facts.types.findIndex(t => t.id === study.upgrade)
    assert.ok(maker > 0 && upgrade > 0)
    const entry = facts.types[maker]!.makes.findIndex(m => m.kind === 'research' && m.product === upgrade)
    assert.ok(entry >= 0)
    return { ...study, maker, upgrade, entry }
  })
}

function registerResearchGates(call: Call, studies: ReturnType<typeof researchRecipes>, gates: ReturnType<typeof addResearchChain>) {
  for (const [index, conditions] of gates.entries()) for (const gate of conditions) {
    const study = studies[index]!
    call('Sim_EcoTechGate', BigInt(study.maker), BigInt(study.entry), BigInt(gate.kind === 'upgrade' ? -gate.type : gate.type), 0n)
  }
}

function exerciseResearchChain(call: Call, kernel: { snapshot(): Uint8Array; restore(bytes: Uint8Array): void },
  studies: ReturnType<typeof researchRecipes>, gates: ReturnType<typeof addResearchChain>) {
  const n = (name: string, ...args: number[]) => call(name, ...args.map(BigInt))
  const spawn = (player: number, type: number) => call('Sim_EcoUnits', BigInt(player), BigInt(type), 1n, toFixed(50), toFixed(40))
  const issue = (uid: number, study: typeof studies[number]) => n('libCCAI_port_OrderResearchRecipe', uid, study.maker, study.entry)
  const bank = () => [0, 1].map(resource => Number(n('Sim_EcoStock', 1, resource)))
  const done = (study: typeof studies[number], player = 1) => n('libCCAI_port_UpgradeDone', player, study.upgrade)
  registerResearchGates(call, studies, gates)
  spawn(1, studies[0]!.maker)
  spawn(1, studies[0]!.maker)
  assert.equal(n('Sim_EcoUnitTotal'), 2n)
  n('Sim_EcoMoney', 1, ...[0, 1].map(resource => studies.reduce((sum, study) => sum + study.price[resource]!, 0)))
  const owned = new Set([studies[0]!.maker])
  return studies.map((study, index) => {
    const missing = [...new Set(gates[index]!.filter(gate => gate.kind === 'unit' && !owned.has(gate.type)).map(gate => gate.type))]
    const before = bank()
    if (missing.length) {
      for (const type of missing) spawn(2, type)
      assert.equal(issue(0, study), false, 'An opponent building satisfied the requirement')
      assert.deepEqual(bank(), before)
      for (const type of missing) { spawn(1, type); owned.add(type) }
    }
    assert.equal(done(study), false)
    assert.equal(issue(0, study), true)
    assert.deepEqual(bank(), before.map((amount, resource) => amount - study.price[resource]!))
    for (const prior of studies.slice(0, index)) assert.equal(done(prior), true, 'A later order hid a completed prerequisite')
    const next = studies[index + 1]
    if (next) {
      const saved = kernel.snapshot()
      for (const gate of gates[index + 1]!) if (gate.kind === 'unit' && !owned.has(gate.type)) spawn(1, gate.type)
      assert.equal(issue(1, next), false, 'A queued prerequisite enabled the next level at an idle lab')
      kernel.restore(saved)
    }
    for (let second = 0; second < study.seconds - 1; second++) n('SimEco_Tick', 16)
    n('SimEco_Tick', 15)
    assert.equal(done(study), false, 'Research completed early')
    n('SimEco_Tick', 1)
    assert.equal(done(study), true)
    assert.equal(done(study, 2), false)
    assert.equal(issue(1, study), false, 'Completed research accepted again')
    return { tier: index + 1, gates: gates[index], price: study.price, duration: study.seconds, remaining: bank() }
  })
}

async function exerciseRankedResearch(boot: Awaited<ReturnType<typeof prepareSimulation>>, facts: CatalogFacts,
  output: string, race: string, graph: unknown, factsBytes: Uint8Array, wasm: Uint8Array) {
  const studies = facts.studies!
  const labs = [...new Set(studies.map(study => study.maker))]
  const scenarios = []
  const uncovered = []
  const typeOf = (id: string) => facts.types.findIndex(type => type.id === id)
  const isFighter = (id: string) => {
    const type = facts.types[typeOf(id)]
    return type?.combat?.hits && !type.structure && !type.harvests
  }
  for (const [index, expected] of studies.entries()) {
    const other = studies[1 - index]!
    const fighter = expected.affected.find(id => !other.affected.includes(id) && isFighter(id))
    const shared = expected.affected.find(id => other.affected.includes(id) && isFighter(id))
    if (!fighter) {
      uncovered.push({ upgrade: expected.upgrade, reason: 'No exclusive armed beneficiary in the current catalogue projection' })
      continue
    }
    assert.ok(shared, 'Expected both upgrades to have a beneficiary')
    const { kernel, call } = await boot()
    const n = (name: string, ...args: number[]) => call(name, ...args.map(BigInt))
    const spawn = (id: string, count: number) => {
      const type = typeOf(id)
      assert.ok(type > 0, id)
      call('Sim_EcoUnits', 1n, BigInt(type), BigInt(count), toFixed(59.5), toFixed(40.5))
    }
    const bank = () => [0, 1].map(k => Number(n('Sim_EcoStock', 1, k)))
    const begun = (id: string) => n('libCCAI_port_UpgradeBegun', 1, typeOf(id))
    const queues = () => labs.map((_, uid) => Number(n('libCCAI_port_UnitQueue', uid)))
    try {
      labs.forEach(lab => spawn(lab, 1))
      spawn(fighter, 4)
      spawn(shared, 1)
      assert.equal(n('Sim_EcoUnitTotal'), BigInt(labs.length + 5))
      n('Sim_ResearchSetup', 1)
      let gasDemandWhenUnfunded
      if (studies.every(study => study.price.every(cost => cost > 0))) {
        const setup = kernel.snapshot()
        n('Sim_EcoMoney', 1, 0, 0)
        n('Sim_ResearchReview', 1)
        gasDemandWhenUnfunded = Number(n('Sim_ResearchState', 1, 0, 7))
        assert.equal(gasDemandWhenUnfunded, expected.price[1], 'Mineral shortage hid the desired gas price')
        assert.deepEqual(bank(), [0, 0])
        assert.equal(begun(expected.upgrade), false)
        kernel.restore(setup)
      }
      const funds = expected.price.map((part, i) => part + other.price[i]!)
      n('Sim_EcoMoney', 1, ...funds)
      n('Sim_ResearchReview', 1)
      assert.equal(begun(expected.upgrade), true, expected.upgrade)
      assert.equal(begun(other.upgrade), false, other.upgrade)
      assert.deepEqual(bank(), other.price)
      const firstQueues = labs.map(lab => Number(lab === expected.maker))
      assert.deepEqual(queues(), firstQueues)
      let elapsed = 0
      const advanceTo = (target: number) => {
        assert.ok(target >= elapsed)
        while (elapsed < target) {
          const step = Math.min(8, target - elapsed)
          n('SimEco_Tick', step)
          elapsed += step
        }
      }
      // The scheduled three-second review acknowledges the first order.
      const duration = expected.seconds * 16
      if (duration <= 48) {
        advanceTo(duration - 1)
        assert.deepEqual(queues(), firstQueues)
        advanceTo(duration)
        assert.deepEqual(queues(), labs.map(() => 0))
      }
      advanceTo(48)
      n('Sim_ResearchReview', 1)
      const delayed = expected.maker === other.maker && duration > elapsed
      const secondStart = delayed ? Math.ceil(duration / 48) * 48 : elapsed
      const secondDone = secondStart + other.seconds * 16
      assert.equal(begun(other.upgrade), !delayed)
      assert.deepEqual(bank(), delayed ? other.price : [0, 0])
      if (delayed) {
        advanceTo(duration - 1)
        assert.deepEqual(queues(), [1])
        advanceTo(duration)
        assert.deepEqual(queues(), [0])
        advanceTo(secondStart)
        n('Sim_ResearchReview', 1)
      }
      assert.equal(begun(other.upgrade), true)
      assert.deepEqual(bank(), [0, 0])
      const boundaries = [duration - 1, duration, secondDone - 1, secondDone].filter(boundary => boundary >= elapsed)
      for (const boundary of boundaries.sort((a, b) => a - b)) {
        advanceTo(boundary)
        assert.deepEqual(queues(), labs.map(lab => Number((lab === expected.maker && boundary < duration) ||
          (lab === other.maker && boundary < secondDone))))
      }
      n('Sim_ResearchReview', 1)
      assert.deepEqual(queues(), labs.map(() => 0))
      assert.equal(begun(expected.upgrade), true)
      assert.deepEqual(bank(), [0, 0])
      scenarios.push({ fighter, sharedBeneficiary: shared, first: expected.upgrade, command: expected.command, lab: expected.maker,
        price: expected.price, gasDemandWhenUnfunded, firstQueues, firstDone: duration, second: other.upgrade, secondStart, secondDone })
    } finally { kernel.dispose() }
  }
  assert.ok(scenarios.length, 'No army composition differentiates these research candidates')
  const hash = (data: Uint8Array) => createHash('sha256').update(data).digest('hex')
  writeFileSync(output, JSON.stringify({ scenario: 'RankedResearchReplay', race, graph, scenarios, uncovered,
    factsSha256: hash(factsBytes), kernelSha256: hash(wasm), sourceSha256: hash(Buffer.from(JSON.stringify([...galaxySources]))),
    runnerSha256: hash(readFileSync(new URL(import.meta.url))) }, null, 2) + '\n', { flag: 'wx' })
}

// A separate world with one idle production lane per candidate and enough money and supply.
function exerciseCaps(call: Call, facts: CatalogFacts) {
  const caps = facts.productionCaps!
  const group = caps.find(c => c.limit > 1 && c.types.length > c.limit &&
    c.types.every(t => caps.some(s => s.types.length === 1 && s.types[0] === t && s.limit === 1)))
  if (!group) return
  const maker = facts.types.findIndex(t => group.types.every(product =>
    t.makes.some(m => m.kind === 'train' && m.product === product && !m.requires && m.count === 1)))
  if (maker < 0) return
  const lanes = group.limit + 1
  const supply = facts.types.findIndex(t => t.structure && t.food > 0)
  assert.ok(supply > 0)
  call('Sim_EcoUnits', 1n, BigInt(maker), BigInt(lanes), toFixed(59.5), toFixed(40.5))
  call('Sim_EcoUnits', 1n, BigInt(supply), 10n, toFixed(59.5), toFixed(40.5))
  call('Sim_EcoMoney', 1n, 9999n, 9999n)
  const bank = () => [0n, 1n].map(k => Number(call('Sim_EcoStock', 1n, k)))
  function issue(uid: number, product: number, expected: boolean) {
    const entry = facts.types[maker]!.makes.findIndex(m => m.product === product && m.kind === 'train' && !m.requires && m.count === 1)
    const before = bank()
    const args = [BigInt(maker), BigInt(entry)] as const
    assert.equal(call('libCCAI_port_TrainRecipeCheck', BigInt(uid), ...args, false), expected)
    assert.equal(call('libCCAI_port_OrderTrainRecipe', BigInt(uid), BigInt(product), ...args), expected)
    const after = bank()
    assert.deepEqual(after, before.map((v, k) => v - (expected ? facts.types[product]!.cost[k]! : 0)))
    return { uid, product: facts.types[product]!.id, accepted: expected, before, after }
  }
  const attempts = [issue(0, group.types[0]!, true), issue(1, group.types[0]!, false)]
  for (let i = 1; i < lanes; i++) attempts.push(issue(i, group.types[i]!, i < group.limit))
  return { isolated: true, maker: facts.types[maker]!.id, group, attempts }
}

// Use the full build card before projection drops unsupported requirements.
// A secondary economy builder can attack without harvesting. A combat unit
// placing a turret or a bunker alone still belongs in the army.
export function economyPersonnel(catalog: CatalogFacts, type: number) {
  const t = catalog.types[type]!
  if (t.harvests) return true
  if (t.structure) return false
  const builds = t.makes.filter(m => m.kind === 'build').map(m => catalog.types[m.product]!)
  return builds.some(b => b.dropOff) && builds.some(b => b.resourceGas)
}

function productionMorphPort(source: string, facts: CatalogFacts) {
  const { edges, routes } = productionMorphs(facts)
  if (!edges.length) return source
  const base = [...routes].map(([form, root]) => 'if (type == ' + form + ') { return ' + root + '; }')
  const next = [], gate = [], prices = [], times = []
  for (const origin of new Set(edges.map(e => e.origin))) for (const goal of routes.keys()) {
    const first = catalogueRoute(edges, origin, goal)[0]
    if (first) next.push('if (from == ' + origin + ' && form == ' + goal + ') { return ' + first.product + '; }')
  }
  for (const edge of edges) {
    const key = 'if (from == ' + edge.origin + ' && form == ' + edge.product + ') { '
    const [minerals, gas] = morphPrice(facts, edge)
    prices.push(key + 'if (kind == 0) { return ' + minerals + '; } return ' + gas + '; }')
    times.push(key + 'return ' + edge.time + '; }')
    const checks = completeUnitGate(facts, edge.requirement)!.map(({ target, satisfiers }) =>
      'if (' + satisfiers.map(t => '!SimMorph_Complete(player, ' + t + ')').join(' && ') + ') { return ' + target + '; }')
    gate.push(key + checks.join(' ') + ' return 0; }')
  }
  const body = [
    'int libCCAI_port_StructureMorphNext(int from, int form) {', ...next, 'return 0; }',
    'int libCCAI_port_StructureMorphGate(int player, int from, int form) {', ...gate, 'return -1; }',
    'int libCCAI_port_StructureMorphTime(int from, int form) {', ...times, 'return 0; }',
    'int libCCAI_port_MorphCost(int from, int form, int kind) {', ...prices, 'return 0; }',
  ].join('\n')
  const port = galaxy('sim/SimProductionMorph.galaxy').replace('// INSERT MORPH FACTS', body)
  // Research already extends this guard. Preserve it when adding the morph exclusion.
  const queueGuard = 'if (owner < 0 ||'
  assert.equal(source.split(queueGuard).length, 2, 'Expected one training queue guard')
  assert.ok(source.indexOf('bool SimEco_QueueRecipe(') >= 0 &&
    source.indexOf(queueGuard) > source.indexOf('bool SimEco_QueueRecipe(') &&
    source.indexOf(queueGuard) < source.indexOf('bool libCCAI_port_OrderTrainRecipe('), 'Guard outside training queue')
  // A checkout with other line ends would silently lose the step that finishes a morph.
  assert.ok(source.includes('if (SimEco_Queue[u] > 0) {\n            SimEco_QueueTimer[u]'), 'Missing the queue step of SimEconomy (line ends?)')
  return source
    .replace('int SimEco_UnitTotal;', 'const int SimMorph_Active = 7;\nint SimEco_UnitTotal;')
    .replace('int libCCAI_port_TypeBase(int type) { return type; }', '')
    .replace('int libCCAI_port_UnitType(int uid) { return SimEco_Type[uid]; }',
      'int libCCAI_port_TypeBase(int type) { ' + base.join(' ') + ' return type; }\n' +
      'int libCCAI_port_UnitType(int uid) { return libCCAI_port_TypeBase(SimEco_Type[uid]); }')
    .replace('int libCCAI_port_UnitExactType(int uid) { return libCCAI_port_UnitType(uid); }',
      'int libCCAI_port_UnitExactType(int uid) { return SimEco_Type[uid]; }')
    .replace(/^(?:int|bool) libCCAI_port_(?:MorphPending|MorphBegun|OrderMorph|StructureMorphNext|StructureMorphGate|StructureMorphTime)\([^\n]+/gmu, '')
    .replace('int libCCAI_port_MorphCost(int from, int form, int kind) { return 0; }', () => port)
    .replace('bool libCCAI_port_UnitBusy(int uid) {', 'bool libCCAI_port_UnitBusy(int uid) { if (SimEco_Act[uid] == SimMorph_Active) { return true; }')
    .replace(queueGuard, 'if (owner < 0 || SimEco_Act[uid] == SimMorph_Active ||')
    .replace('if (uid < 0 || uid >= SimEco_UnitTotal || !SimEco_Ready[uid] || SimEco_Type[uid] != type ||',
      'if (uid < 0 || uid >= SimEco_UnitTotal || SimEco_Act[uid] == SimMorph_Active || !SimEco_Ready[uid] || SimEco_Type[uid] != type ||')
    .replace('void SimEco_Tick(int loops) {', 'void SimEco_Tick(int loops) {\n    int spawnTimer;')
    .replace('if (SimEco_Queue[u] > 0) {\n            SimEco_QueueTimer[u]', `if (SimEco_Act[u] == SimMorph_Active) {
            SimEco_Timer[u] -= loops;
            if (SimEco_Timer[u] <= 0) {
                spawnTimer = SimEco_SpawnTimer[u];
                SimEco_SetType(u, SimEco_BuildType[u]);
                SimEco_SpawnTimer[u] = spawnTimer;
                SimEco_ReadyLoop[u] = SimEco_Loop;
                SimEco_Act[u] = SimEco_ACT_Idle;
            }
            continue;
        }
        if (SimEco_Queue[u] > 0) {
            SimEco_QueueTimer[u]`)
}

function exerciseMorphSpawn(call: Call, kernel: { snapshot(): Uint8Array; restore(bytes: Uint8Array): void }, facts: CatalogFacts) {
  const { edges } = productionMorphs(facts)
  const spawners = edges.filter(edge => facts.types[edge.origin]!.spawn)
  assert.ok(spawners.length, 'No admitted morph retaining a spawn pool')
  const empty = kernel.snapshot()
  return spawners.map(edge => {
    kernel.restore(empty)
    const origin = BigInt(edge.origin), product = BigInt(edge.product), uid = 0n
    const from = facts.types[edge.origin]!, to = facts.types[edge.product]!
    const needed = completeUnitGate(facts, edge.requirement)!
    const cost = morphPrice(facts, edge)
    const seconds = edge.time!, spawn = from.spawn!
    const stock = () => cost.map((_, resource) => Number(call('Sim_EcoStock', 1n, BigInt(resource))))
    const type = () => call('Sim_EcoTechUnit', uid, 0n)
    const spawnState = () => [Number(call('SimEco_Spawned', uid)), Number(call('SimMorph_Record', uid, 5n))]
    call('Sim_EcoUnits', 1n, origin, 1n, toFixed(59.5), toFixed(40.5))
    call('Sim_EcoMoney', 1n, ...cost.map(BigInt))
    if (needed.some(unit => !unit.satisfiers.includes(edge.origin))) {
      assert.equal(call('libCCAI_port_OrderMorph', uid, product), false)
      assert.deepEqual(stock(), cost)
    }
    for (const prerequisite of new Set(needed.map(unit => unit.target))) {
      call('Sim_EcoUnits', 1n, BigInt(prerequisite), 1n, toFixed(36), toFixed(72))
    }
    const initial = kernel.snapshot()
    const observe = (morph: boolean) => {
      const samples = []
      for (let second = 0; second <= seconds + spawn.period; second++) {
        assert.equal(type(), morph && second >= seconds ? product : origin)
        samples.push(spawnState())
        if (second < seconds + spawn.period) call('SimEco_Tick', 16n)
      }
      return samples
    }
    const steady = observe(false)
    kernel.restore(initial)
    assert.equal(call('libCCAI_port_OrderMorph', uid, product), true)
    assert.equal(call('libCCAI_port_OrderMorph', uid, product), false)
    assert.deepEqual(stock(), [0, 0])
    const during = observe(true)
    assert.deepEqual(during, steady, 'Morph altered the existing spawning cycle')
    const firstSpawn = during.findIndex(state => state[0]! > during[0]![0]!)
    assert.ok(firstSpawn > 0 && firstSpawn < seconds, 'No spawned unit observed before morph completion')
    return { from: from.id, to: to.id, command: edge.ability, uid: Number(uid), cost, seconds,
      prerequisites: needed.map(unit => facts.types[unit.target]!.id), firstSpawn, spawnPeriod: spawn.period,
      matchedSamples: during.length, deadlineSample: during[seconds] }
  })
}

function exerciseProduction(call: Call, facts: CatalogFacts, air: boolean, catalog: CatalogFacts, studyPeriod: number,
  rankResearch = false, researchGates?: ReturnType<typeof addResearchChain>, researchThrough = 840, lossDrill = false, economySites = 0,
  startAt: readonly number[] = [59.5, 40.5]) {
  const race = facts.races[0]!, p = 1n
  let study: NonNullable<CatalogFacts['studies']>[number] | undefined = facts.studies![0]
  const n = (name: string, ...args: number[]) => Number(call(name, ...args.map(BigInt)))
  // Query the compiled port before issuing orders. A pair must not count towards any other option.
  if (!air) {
    for (const [maker, source] of facts.types.entries()) for (const [entry, m] of source.makes.entries()) {
      if (m.kind !== 'train' || m.count <= 1) continue
      const batch = n('libCCAI_port_TrainBatch', 0, m.product, maker, entry)
      assert.ok(batch > 0)
      assert.equal(n('libCCAI_port_TrainBatchCount', batch, m.product), m.count)
      assert.equal(n('libCCAI_port_TrainBatchCount', batch, maker), maker === m.product ? m.count : 0)
      assert.equal(n('libCCAI_port_TrainBatchSupply', batch, 1), -facts.types[m.product]!.food * m.count)
      for (const kind of [0, 1]) assert.equal(n('libCCAI_port_TrainBatchCost', batch, 7, kind), 7 * m.count)
    }
    assert.equal(n('libCCAI_port_TrainBatchCount', 0, 1), 1)
    assert.equal(n('libCCAI_port_TrainBatchSupply', 0, 3), 3)
    assert.equal(n('libCCAI_port_TrainBatchCost', 0, 7, 0), 7)
  }
  const read = (uid: number, key: number) => n('Sim_ProductionRead', uid, key)
  const field = (uid: number, key: number) => n('Sim_EcoTechUnit', uid, key)
  const pair = (name: string) => [0, 1].map(k => n(name, 1, k))
  call('Sim_EcoMoney', p, ...race.stock.map(BigInt))
  for (const u of race.start) call('Sim_EcoUnits', p, BigInt(u.type), BigInt(u.count), toFixed(startAt[0]!), toFixed(startAt[1]!))
  for (const [maker, t] of facts.types.entries()) for (const [entry, m] of t.makes.entries()) {
    const y = facts.yards!.find(y => y.maker === maker && y.entry === entry)
    const local = m.technology?.atMaker
    const needs = y?.readyAll ?? m.technology?.units ?? local?.units ?? []
    for (const unit of needs) call('Sim_EcoTechGate', BigInt(maker), BigInt(entry), BigInt(unit), 0n)
    for (const [type, kind] of localGates(facts, maker, m)!) call('Sim_EcoTechGate', BigInt(maker), BigInt(entry), BigInt(type), BigInt(kind))
    if (y?.readyAny?.length || (m.requires && !needs.length && !local && !(researchGates && m.kind === 'research'))) call('Sim_EcoTechGate', BigInt(maker), BigInt(entry),
      BigInt(y?.readyAny?.[0] ?? 0), BigInt(y?.readyAny?.[1] ?? 0))
  }
  if (researchGates) registerResearchGates(call, researchRecipes(facts), researchGates)
  assert.equal(call('Sim_EcoBegin', p, 0n), true)
  const start = n('Sim_EcoUnitTotal'), checkpoints = [], events = [], orders = []
  // End-of-second snapshots, including reserved supply. A full cap alone
  // doesn't prove an otherwise affordable order was refused.
  const fullSupply: { from: number; through: number; cap: number }[] = []
  const supplyWaits: { second: number; producers: number; recipes: number }[] = []
  let priorWaits = 0, priorRecipes = 0
  const outposts: { uid: number; trained: number; from: string; into: string; deployed?: number }[] = []
  const preparations: { maker: number; type: string; paidAt: number; cost: number[]; prepare: string; release: string; due: number; uid?: number }[] = []
  const producers = new Map<number, number>(), army: Record<string, number> = {}
  const pauses = new Map<number, { uid: number; type: string; empty: number; waiting: number; since: number; longest: number; from: number; queueSeconds: Record<string, number> }>()
  const dispatch = []
  const studyReviews = []
  const pending = new Set<number>()
  let total = start, idle = 0, active = 0, aa = 0, fighters = 0
  const spent = [0, 0]
  const { edges } = productionMorphs(facts)
  const morphs: { uid: number; from: string; to: string; command: string; second: number; readyAt: number; cost: number[]; completed: boolean }[] = []
  const changing = new Map<number, number>()
  const pay = (cost: number[], count = 1) => cost.forEach((v, i) => { spent[i]! += v * count })
  const carrier = race.start.find(u => facts.types[u.type]!.deploy)
  const yardId = carrier ? Array.from({ length: start }, (_, i) => i).find(i => field(i, 0) === carrier.type) : undefined
  if (facts.yards!.length) assert.ok(carrier && yardId !== undefined)
  const researcher = BigInt(facts.types.findIndex(t => t.id === study?.maker))
  const warps = productionWarps(facts)
  const pools = new Map(warps.map(w => [w.pool, w]))
  const sources = new Map<number, { pool: number; next: number; stock: number; pending: number }>()
  const pulse = (pool: number, reset: number) => {
    const { cooldown, period } = pools.get(pool)!.s
    return Math.ceil((reset + cooldown) / period) * period
  }
  const charges: { second: number; source: number; pool: string; change: number; maker?: number }[] = []
  function registerSource(uid: number, type: number, second: number) {
    const w = warps.find(w => w.source === type)
    if (w) sources.set(uid, { pool: w.pool, next: pulse(w.pool, second), stock: 0, pending: 0 })
  }
  const waiting = new Map<number, { source: number; product: number; ready: number }>()
  function registerProducer(uid: number, type: number) {
    if (facts.types[type]!.makes.some(m => m.kind === 'train' && !economyPersonnel(catalog, m.product) &&
      facts.types[m.product]!.combat?.hits)) producers.set(uid, type)
  }
  for (let uid = 0; uid < start; uid++) {
    registerProducer(uid, field(uid, 0))
    registerSource(uid, field(uid, 0), 0)
  }
  const siteRead = (site: number, key: number) => n('Sim_ProductionSite', site, key)
  const maximum = economySites ? siteRead(0, 6) : 0
  let emptyAtMax = 0, emptyAtTemporaryCap = 0, emptyWithRoom = 0
  // Idle producer-seconds with supply room, by the best planned batch the line could queue.
  const roomReasons = { noRecipe: 0, minerals: 0, gas: 0, supply: 0, reserved: 0, funded: 0 }
  // Seconds below the supply cap with a large spendable bank (initial hypothesis: 400
  // minerals or 200 gas after reserves), split by whether an idle line could buy a batch,
  // the budget paid a wanted unit while every line able to make one was busy, or the bank
  // could not buy a wanted unit.
  // heldByShare and heldByOther split withFundedLine by the dispatcher's own skip record in the
  // same second: a funded option passed over for the ground share, or for another skip reason.
  const bankSeconds = { open: 0, high: 0, highMinerals: 0, highGas: 0, withFundedLine: 0, busy: 0, unbuyable: 0, heldByShare: 0, heldByOther: 0 }
  let priorSkips = [0, 0, 0, 0, 0, 0, 0, 0]
  const advanceSecond = (second: number) => {
    const idleBefore = idle
    const fits = [0, 0, 0, 0, 0, 0]
    for (const [pool, { s, w }] of pools) {
      let stock = 0
      for (const [uid, source] of sources) {
        if (source.pool !== pool) continue
        assert.ok(field(uid, 1))
        while (source.next <= second - 1 && source.stock + source.pending < s.cap) {
          charges.push({ second: source.next, source: uid, pool: w.pool, change: 1 })
          source.stock++
          source.next = pulse(pool, source.next)
        }
        stock += source.stock
      }
      assert.ok(stock <= w.max)
      n('SimWarp_Set', pool, stock)
    }
    if (second === 241) call('Sim_ProductionContact', p, 600n, air ? 600n : 0n)
    call('Sim_ProductionCensus', p, BigInt(fighters))
    if (rankResearch && second > 240 && (second - 1) % studyPeriod === 0) {
      call('Sim_ResearchReview', p)
      if (process.env.VISE_TRACE_PRODUCTION === '1') {
        const state = (subject: number, field: number) => n('Sim_ResearchState', 1, subject, field)
        const labs = [...new Set(facts.studies!.map(branch => branch.maker))]
        studyReviews.push({ second: second - 1, fighters, budget: [state(0, 5), state(0, 6)], gasTarget: state(0, 7),
          reservedGas: read(0, 23), reserve: [read(0, 14), read(0, 15)],
          nextLab: state(0, 2), researchWindow: state(0, 4),
          labs: labs.map(type => ({ type, retryAt: state(facts.types.findIndex(t => t.id === type), 3) })) })
      }
    } else if (!rankResearch && (second - 1) % studyPeriod === 0 && study?.affected.some(id => army[id])) {
      call('Sim_ProductionStudy', p, researcher)
      if (process.env.VISE_TRACE_PRODUCTION === '1' && !read(0, 0)) {
        studyReviews.push({ second: second - 1, fighters, budget: [read(0, 26), read(0, 27)],
          reservedGas: read(0, 23), decision: ['started', 'early', 'lab', 'pending', 'blocked', 'saving', 'build'][read(0, 39)] })
      }
    }
    call('Sim_EcoRun', p, 1n)
    if (yardId !== undefined) {
      const stamp = read(yardId, 8)
      if (stamp > 0 && Math.floor(stamp / 256) === (second - 1) * 16 + 1) {
        const make = facts.types[field(yardId, 0)]!.makes[stamp % 256]!
        if (make.preparation) {
          const unit = facts.types[make.product]!
          assert.equal(read(yardId, 5), 0, 'Overlapping yard preparation')
          assert.ok(preparations.every(p => p.uid !== undefined), 'Duplicate mobile preparation')
          preparations.push({ maker: yardId, type: unit.id, paidAt: second - 1, cost: unit.cost,
            prepare: make.preparation.prepare, release: make.preparation.release, due: second - 1 + make.time })
        }
      }
    }
    if (edges.length) {
      const count = n('SimMorph_Record', 0, 0)
      while (morphs.length < count) {
        const [uid, from, to, loop] = [1, 2, 3, 4].map(k => n('SimMorph_Record', morphs.length, k)) as [number, number, number, number]
        const edge = edges.find(h => h.origin === from && h.product === to)
        assert.ok(edge && !changing.has(uid) && loop === (second - 1) * 16)
        const cost = morphPrice(facts, edge)
        pay(cost)
        changing.set(uid, morphs.length)
        morphs.push({ uid, from: facts.types[from]!.id, to: facts.types[to]!.id, command: edge.ability,
          second: second - 1, readyAt: second - 1 + edge.time!, cost, completed: false })
      }
      for (const [uid, index] of changing) {
        const m = morphs[index]!
        assert.equal(read(uid, 3), 0, 'Training during a structure morph')
        assert.equal(facts.types[field(uid, 0)]!.id, second === m.readyAt ? m.to : m.from)
        if (second === m.readyAt) {
          assert.equal(read(uid, 4), second * 16)
          m.completed = true
          changing.delete(uid)
          // The recipes of a changed producer are those of its new shape.
          if (producers.has(uid) && !facts.types[field(uid, 0)]!.dropOff) producers.set(uid, field(uid, 0))
        }
      }
    }
    const end = n('Sim_EcoUnitTotal')
    assert.ok(end < rosterCapacity(facts, rankResearch), 'Roster capacity reached at second ' + second)
    while (total < end) pending.add(total++)
    for (const uid of pending) {
      const type = field(uid, 0), t = facts.types[type]!
      if (!field(uid, 1)) continue
      pending.delete(uid)
      const parent = field(uid, 6) - 1
      if (parent >= 0) {
        assert.ok(parent < uid && facts.types[read(parent, 9)]!.spawn?.product === type)
        registerProducer(uid, type)
        events.push({ second, uid, type: t.id, maker: parent, spawned: true })
        continue
      }
      const summon = facts.profile?.call
      if (summon && summon.builder === type && !t.structure) {
        const caller = n('SimYard_Record', uid, 3)
        if (caller >= 0 && read(caller, 9) === summon.caller) {
          pay(summon.cost)
          registerProducer(uid, type)
          events.push({ second, uid, type: t.id, maker: caller, ability: summon.ability })
          continue
        }
      }
      pay(t.cost)
      registerSource(uid, type, second)
      if (economyPersonnel(catalog, type)) {
        if (!t.harvests) events.push({ second, uid, type: t.id, maker: n('SimYard_Record', uid, 3), builder: true })
        continue
      }
      const maker = n('SimYard_Record', uid, t.structure && yardId !== undefined ? 0 : 3)
      if (t.structure) {
        if (yardId !== undefined) {
          // After expansion a second registered yard may prepare the next structure.
          assert.ok(maker >= 0 && maker < uid, 'Missing builder for ' + t.id)
          const entry = n('SimYard_Record', uid, 4)
          const yard = facts.yards!.find(y => y.maker === field(maker, 0) && y.entry === entry)
          assert.ok(yard, t.id)
          const recipe = facts.types[yard.maker]!.makes[entry]!
          assert.equal(recipe.product, type)
          const placed = n('SimYard_Record', uid, 2)
          assert.ok(placed - n('SimYard_Record', uid, 1) >= Math.ceil(yard.seconds * 16), t.id)
          assert.equal(n('SimYard_Record', uid, 5), Math.ceil(yard.seconds) + recipe.time, t.id)
          assert.ok(Math.abs(second - placed / 16 - recipe.time) <= 1, t.id + ' placement duration')
        }
        else assert.ok(maker >= 0 && maker < uid && facts.types[read(maker, 9)]!.makes.some(m =>
          m.kind === 'build' && m.product === type && (m.consumes || field(maker, 0) === read(maker, 9))))
        registerProducer(uid, type)
      } else if (t.combat?.hits) {
        assert.ok(facts.types[producers.get(maker)!]?.makes.some(m => m.product === type && offeredTraining(m)))
        army[t.id] = (army[t.id] ?? 0) + 1
        call('Sim_ProductionFighter', p, BigInt(type))
        fighters++
        if (t.combat.hits & 2) aa++
      }
      const warp = waiting.get(maker)
      if (warp && !t.structure) {
        assert.equal(warp.product, type)
        assert.equal(warp.ready, second)
        const source = sources.get(warp.source)!
        source.pending--
        source.next = pulse(source.pool, second)
        waiting.delete(maker)
      }
      if (t.deploy && carrier && maker === yardId && t.deploy.product !== facts.types[carrier.type]!.deploy!.product) {
        if (facts.types[field(maker, 0)]!.makes.some(m => m.product === type && m.preparation)) {
          const record = preparations.at(-1)
          assert.ok(record && record.type === t.id && record.uid === undefined && record.maker === maker)
          assert.equal(second, record.due, 'Incorrect release after yard charge')
          record.uid = uid
        }
        outposts.push({ uid, trained: second, from: t.id, into: facts.types[t.deploy.product]!.id })
      }
      events.push({ second, uid, type: t.id, maker, ...(t.structure && yardId !== undefined && {
        paidAt: n('SimYard_Record', uid, 1) / 16, placedAt: n('SimYard_Record', uid, 2) / 16,
      }) })
    }
    for (const [uid, type] of producers) {
      // A consumed larva is still the source of the completed batch above, but has no next turn.
      if (!field(uid, 0)) {
        producers.delete(uid)
        continue
      }
      active++
      const line = pauses.get(uid) ?? { uid, type: facts.types[type]!.id, empty: 0, waiting: 0, since: 0, longest: 0, from: 0,
        queueSeconds: Object.create(null) as Record<string, number> }
      pauses.set(uid, line)
      // A newly ready or just emptied queue has had no opportunity to refill yet.
      if (read(uid, 3)) {
        // Sample the head once per producer-second, independent of batch size.
        // A worker on a shared queue must not be counted as army production.
        const product = facts.types[field(uid, 2)]!.id
        line.queueSeconds[product] = (line.queueSeconds[product] ?? 0) + 1
        line.since = 0
      }
      else {
        idle++
        if (economySites) fits[siteRead(uid, 36)]!++
        line.empty++
        if (!line.since) line.since = second
        else line.waiting++
        if (second - line.since > line.longest) {
          line.from = line.since
          line.longest = second - line.since
        }
      }
      const stamp = read(uid, 8)
      if (stamp > 0 && Math.floor(stamp / 256) === (second - 1) * 16 + 1) {
        const m = facts.types[producers.get(uid)!]!.makes[stamp % 256]!
        const product = facts.types[m.product]!
        assert.ok(m.kind === 'train' && offeredTraining(m))
        if (economyPersonnel(catalog, m.product)) continue
        if (m.warp) {
          const w = warps.find(w => w.maker === type && w.entry === stamp % 256)!
          const supplier = [...sources].find(([, s]) => s.pool === w.pool && s.stock > 0)
          assert.ok(supplier && !waiting.has(uid))
          const [source, state] = supplier
          state.stock--
          state.pending++
          charges.push({ second: second - 1, source, pool: m.warp.pool, change: -1, maker: uid })
          waiting.set(uid, { source, product: m.product, ready: second - 1 + m.warp.materialize })
        }
        const paid = economySites ? [siteRead(uid, 26), siteRead(uid, 27)] : undefined
        if (paid) assert.ok(paid.every(v => Number.isSafeInteger(v) && v >= 0), 'Ambiguous queue debit')
        orders.push({ second: second - 1, uid, type: product.id, count: m.count, hits: product.combat?.hits ?? 0,
          ...(paid && { paid }),
          command: m.command!.ability + ',' + m.command!.slot })
      }
    }
    if (process.env.VISE_TRACE_PRODUCTION === '1' && second % 5 === 1) {
      dispatch.push({ second: second - 1, bank: pair('Sim_EcoStock'), reserve: [read(0, 14), read(0, 15)],
        studyGas: read(0, 23), ownValue: read(0, 24), rushUntil: read(0, 25), hold: [read(0, 12), read(0, 13)],
        studyBudget: [read(0, 26), read(0, 27)], preparingStudyEntry: read(0, 28),
        hallSaving: read(0, 29), supplyRate: read(0, 30), supplyGrowth: read(0, 31), gasOnly: read(0, 32),
        supplyWave: read(0, 33), nextFactory: read(0, 34),
        capacity: { left: [read(0, 42), read(0, 43)], spend: [read(0, 44), read(0, 45)], growth: [read(0, 53), read(0, 54)],
          short: read(0, 46), horizon: read(0, 47), candidate: read(0, 48) > 0 ? facts.types[read(0, 48)]!.id : undefined,
          cost: read(0, 49), runs: read(0, 50), yield: read(0, 51), pick: read(0, 52), orders: read(0, 55), busy: bankSeconds.busy },
        // Minerals for every 1000 seconds: what the army may spend and what its lanes would.
        flow: { in: read(0, 78), out: read(0, 79), gasShort: read(0, 80) },
        // What libCCAI_gf_CapacityWays would take; nothing acts on it.
        ways: { at: read(0, 77) - 10, best: read(0, 74), rule: read(0, 75) > 0 ? [facts.types[read(0, 76)]!.id, facts.types[read(0, 75)]!.id] : undefined,
          offers: [1, 2, 3, 4, 5].flatMap(way => read(way, 70) > 0 ? [{ way, type: facts.types[read(way, 70)]!.id, unit: facts.types[read(way, 71)]!.id, yield: read(way, 72), cost: read(way, 73) }] : []) },
        workers: read(0, 35), queuedWorkers: read(0, 36), sharedLane: read(0, 37), workerFood: read(0, 38),
        makers: [...producers.keys()].map(uid => ({ uid, queued: read(uid, 3), rest: read(uid, 10), asked: read(uid, 11),
          product: read(uid, 3) ? facts.types[field(uid, 2)]!.id : undefined })),
        options: Array.from({ length: read(0, 16) }, (_, i) => ({ type: facts.types[read(i, 17)]!.id,
          blocked: read(i, 18), weight: read(i, 19), fails: read(i, 20), ready: read(i, 21), on: read(i, 22) })) })
    }
    for (const pool of pools.keys()) {
      const left = [...sources.values()].reduce((v, s) => v + (s.pool === pool ? s.stock : 0), 0)
      assert.equal(n('SimWarp_Set', pool, left), left, 'Shared warp stock mismatch')
    }
    for (const outpost of outposts) {
      if (outpost.deployed !== undefined) continue
      const current = facts.types[field(outpost.uid, 0)]!.id
      if (current === outpost.from) continue
      assert.equal(current, outpost.into, 'unexpected change of the trained constructor')
      if (field(outpost.uid, 1)) outpost.deployed = second
    }
    const supply = [true, false].map(v => Number(call('Sim_EcoSupply', p, v)))
    if (economySites) {
      assert.equal(fits.reduce((a, b) => a + b, 0), idle - idleBefore, 'Unclassified idle producer')
      if (supply[0]! < supply[1]!) {
        emptyWithRoom += idle - idleBefore
        Object.keys(roomReasons).forEach((key, k) => roomReasons[key as keyof typeof roomReasons] += fits[k]!)
        const money = siteRead(0, 37), gas = siteRead(0, 38)
        bankSeconds.open++
        if (money >= 400 || gas >= 200) {
          bankSeconds.high++
          if (money >= 400) bankSeconds.highMinerals++
          if (gas >= 200) bankSeconds.highGas++
          // busy: the budget pays a wanted unit with a ready recipe, yet no line able to make
          // one is idle. Otherwise the bank cannot buy a wanted unit (a resource imbalance).
          if (fits[5]) {
            bankSeconds.withFundedLine++
            const skips = priorSkips.map((v, k) => siteRead(0, 11 + k) - v)
            if (skips[5]) bankSeconds.heldByShare++
            else if (skips.some((v, k) => k > 0 && v > 0)) bankSeconds.heldByOther++
          }
          else if (fits[1]! + fits[2]! + fits[3]! + fits[4]! === 0 && siteRead(0, 39)) bankSeconds.busy++
          else bankSeconds.unbuyable++
        }
      }
      else if (supply[1]! >= maximum) emptyAtMax += idle - idleBefore
      else emptyAtTemporaryCap += idle - idleBefore
      priorSkips = priorSkips.map((_, k) => siteRead(0, 11 + k))
    }
    const waits = read(0, 40), recipes = read(0, 41)
    assert.ok(waits >= priorWaits && recipes - priorRecipes >= waits - priorWaits)
    if (recipes > priorRecipes) supplyWaits.push({ second, producers: waits - priorWaits, recipes: recipes - priorRecipes })
    priorWaits = waits
    priorRecipes = recipes
    if (supply[0]! >= supply[1]!) {
      const lastFull = fullSupply.at(-1)
      if (lastFull && lastFull.through === second - 1 && lastFull.cap === supply[1]) lastFull.through = second
      else fullSupply.push({ from: second, through: second, cap: supply[1]! })
    }
    if (yardId !== undefined && process.env.VISE_TRACE_YARD_BUDGET === '1' && second % 5 === 0) {
      const budget = Object.fromEntries(['workers', 'queued', 'capacity', 'makers', 'workerTime', 'hallTime',
        'site', 'lastHallReason', 'hallNotes', 'saving', 'supplyReserve', 'income100']
        .map((key, k) => [key, n('Sim_ProductionGas', 1, 11 + k)]))
      console.log('yard-budget', JSON.stringify({ air, second, bank: pair('Sim_EcoStock'), supply, ...budget }))
    }
    if (second % 60 === 0) {
      const bank = pair('Sim_EcoStock'), income = pair('Sim_EcoGathered')
      const sites = Array.from({ length: economySites }, (_, site) => ({
        ready: !!siteRead(site, 3), delivered: [siteRead(site, 4), siteRead(site, 5)],
        minerals: { initial: siteRead(site, 30), left: siteRead(site, 31), patches: siteRead(site, 32),
          slots: siteRead(site, 33), assigned: siteRead(site, 34), free: siteRead(site, 35) }
      }))
      const workerSeconds = economySites ? siteRead(0, 1) : 0
      const idleWorkers = economySites ? siteRead(0, 24) : 0
      if (economySites) {
        assert.equal(siteRead(0, 0), economySites)
        assert.deepEqual([0, 1].map(k => sites.reduce((sum, site) => sum + site.delivered[k]!, 0)), income)
        assert.equal(emptyAtMax + emptyAtTemporaryCap + emptyWithRoom, idle)
        assert.ok(workerSeconds > 0 && idleWorkers >= 0 && idleWorkers <= workerSeconds)
      }
      checkpoints.push({ second, bank, income, supply,
        ...(economySites && { expansion: { sites, limit: siteRead(0, 2), workers: siteRead(0, 28), target: siteRead(0, 29), workerSeconds, idleWorkers,
          emptyAtMax, emptyAtTemporaryCap, emptyWithRoom, roomReasons: { ...roomReasons }, bankSeconds: { ...bankSeconds },
          idleReasons: { unexamined: siteRead(0, 19), noSlot: siteRead(0, 20), full: siteRead(0, 21),
            unreachable: siteRead(0, 22), selected: siteRead(0, 23) },
          dispatch: { open: siteRead(0, 7), considered: siteRead(0, 8), issued: siteRead(0, 9), refused: siteRead(0, 10),
            reasons: { unknown: siteRead(0, 11), specialist: siteRead(0, 12), airSupply: siteRead(0, 13),
              refill: siteRead(0, 14), airGas: siteRead(0, 15), groundShare: siteRead(0, 16),
              airSavings: siteRead(0, 17), mixed: siteRead(0, 18) } } } }),
        army: { ...army }, fighters, aa, active, idle, supplyWaits: waits, supplyRecipes: recipes, research: read(0, 1) / 16,
        economy: { workerSupplyBlocked: economySites ? siteRead(0, 25) : Number(call('Sim_EcoLostSeconds', true)),
          ...Object.fromEntries(['gasWanted', 'extractorType', 'gasWhy', 'extractors', 'gasRoom', 'halls', 'freeMinerals', 'openGas',
            'supplyWhy', 'supplyNotes', 'supplyComing']
            .map((key, k) => [key, n('Sim_ProductionGas', 1, k)])) } })
      if (second % 120 === 0) console.log(second, bank, income, checkpoints.at(-1)!.economy)
    }
  }
  for (let second = 1; second <= 600; second++) advanceSecond(second)
  for (const uid of pending) pay(facts.types[field(uid, 0)]!.cost)
  const lanes = hasLanes(facts) ? 64 : 0
  for (let lane = 0; lane < lanes; lane++) if (read(lane, 57)) pay(facts.types[read(lane, 56)]!.cost, read(lane, 57))
  for (let uid = 0; uid < total; uid++) {
    const first = read(uid, 3) - (lanes ? read(uid, 58) : 0)
    if (first) pay(facts.types[field(uid, 2)]!.cost, first * read(uid, 7))
    if (read(uid, 5)) pay(facts.types[facts.types[field(uid, 0)]!.makes[read(uid, 6)]!.product]!.cost)
  }
  // A laboratory can finish its study and then morph while keeping the same uid.
  const makerAt = (uid: number, second: number) =>
    morphs.find(morph => morph.uid === uid && morph.readyAt > second)?.from ?? facts.types[field(uid, 0)]!.id
  const researchTimeline = (through: number) => facts.studies!.flatMap(branch => {
    const upgrade = BigInt(facts.types.findIndex(type => type.id === branch.upgrade))
    const uid = Number(call('Sim_ResearchState', p, upgrade, 1n)) - 1
    if (uid < 0) return []
    const begin = Number(call('Sim_ResearchState', p, upgrade, 0n)) / 16
    const finish = begin + branch.seconds
    assert.ok(begin >= 240 && begin < through && begin % studyPeriod === 0)
    assert.equal(makerAt(uid, begin), branch.maker)
    const origin = uid < start ? 'starting' : 'built'
    assert.ok(origin === 'starting' || events.some(event => event.uid === uid && event.second <= begin), 'Expected a completed lab')
    return [{ ...branch, uid, origin, begin, finish, completed: finish <= through }]
  }).sort((a, b) => a.begin - b.begin)
  const rankedStudies = rankResearch ? researchTimeline(600) : undefined
  const lab = read(0, 2), begin = read(0, 0) / 16, finish = read(0, 1) / 16
  if (rankedStudies?.length) study = facts.studies!.find(candidate => candidate.upgrade === rankedStudies[0]!.upgrade)
  if (lab >= 0) {
    assert.ok(study)
    assert.ok(begin >= 240 && begin % studyPeriod === 0, 'Study outside the managed review')
    assert.ok(events.some(e => e.second <= begin && study.affected.includes(e.type) && army[e.type]),
      'Study before a relevant fighter is ready: ' + JSON.stringify({ race: race.id, air, begin, upgrade: study.upgrade,
        affected: study.affected, ready: events.filter(e => e.second <= begin && study.affected.includes(e.type)),
        firstAffectedOrder: orders.find(o => study.affected.includes(o.type)), army }))
    assert.equal(makerAt(lab, begin), study.maker)
    assert.equal(finish - begin, study.seconds)
    if (rankedStudies) {
      assert.deepEqual([rankedStudies[0]?.uid, rankedStudies[0]?.begin, rankedStudies[0]?.finish], [lab, begin, finish])
      for (const item of rankedStudies) pay(item.price)
    } else pay(study.price)
  }
  const last = checkpoints.at(-1)!
  const builderCalls = facts.profile?.call ? n('Sim_CalledBuilders', 1) : undefined
  if (builderCalls !== undefined) assert.equal(events.filter(e => 'ability' in e).length, builderCalls)
  const limits = facts.productionCaps?.map(({ link, limit, types }) => {
    const products = types.map(t => facts.types[t]!.id)
    const ordered = orders.filter(o => products.includes(o.type)).reduce((sum, o) => sum + o.count, 0)
    const ready = products.reduce((sum, id) => sum + (army[id] ?? 0), 0)
    assert.ok(ordered <= limit && ready <= limit, 'Production cap exceeded for ' + link)
    return { link, products, limit, ordered, ready }
  })
  const delta = spent.map((v, i) => race.stock[i]! + last.income[i]! - last.bank[i]! - v)
  if (yardId !== undefined && carrier) assert.equal(field(yardId, 0), facts.types[carrier.type]!.deploy!.product)
  const late = checkpoints.filter(c => c.second >= 360)
  const sustained = late.slice(1).every((c, i) => c.fighters > late[i]!.fighters)
  const completed = lab >= 0 && finish <= 600
  const idleLab = lab >= 0 ? labIdle({ start: race.start, events, types: facts.types, study: study!, begin, studyLab: lab }) : undefined
  const inTime = studyInTime(idleLab)
  const balanced = delta.every(v => v === 0) && last.income.every(v => v > 0)
  const aaOrders = orders.filter(o => o.second >= 240 && (o.hits & 2))
  assert.ok(preparations.every(record => record.uid !== undefined || record.due > 600), 'Missing automatic release')
  const result = { status: balanced && inTime && sustained && builderCalls !== 0 && (!air || (aaOrders.length && aa)) ? 'passed' : 'unresolved',
    builderCalls,
    ...(edges.length && { morphs }),
    ...(warps.length && { charges }),
    studyPeriod, ...(dispatch.length && { dispatch, studyReviews }),
    ...(rankedStudies && { researchCandidates: facts.studies!, rankedStudies }),
    start: race.start, stock: race.stock, study, begin, finish, completed, studyInTime: inTime, ...(idleLab !== undefined && { labIdle: idleLab }), sustained, balanced, spent, delta,
    ...(lab >= 0 && { studyLab: lab }),
    construction: yardId === undefined ? 'worker' : 'yard',
    ...(limits && { limits }),
    ...(!study && { studyUnavailable: 'No supported research button for opening units' }),
    firstAAOrder: aaOrders[0]?.second, orders, events, checkpoints, fullSupply, supplyWaits,
    ...(outposts.length && { outposts }),
    ...(preparations.length && { preparations }),
    producerPauses: [...pauses.values()].map(({ since, ...line }) => line) }
  const traceExpansion = yardId !== undefined && process.env.VISE_TRACE_EXPANSION === '1'
  if (!traceExpansion && !rankResearch) return result
  // Freeze the original ten-minute gate before continuing the same simulation.
  // Later completions are diagnostic only, never a way to pass Production600.
  const frozen = structuredClone(result)
  for (let second = 601; second <= 720; second++) advanceSecond(second)
  const halls = events.filter(event => facts.types.some(t => t.id === event.type && t.dropOff && t.structure))
  const expansion720 = traceExpansion ? structuredClone({ preparations, outposts, halls,
    checkpoints: checkpoints.filter(c => c.second > 600) }) : undefined
  if (!rankResearch) return { ...frozen, expansion720 }
  // The additional minutes measure the portfolio without extending the ten-minute gate.
  for (let second = 721; second <= 840; second++) advanceSecond(second)
  const researchReport = (from: number, through: number) => ({
    studies: researchTimeline(through), checkpoints: checkpoints.filter(c => c.second > from),
    events: events.filter(event => event.second > from),
    ...(studyReviews.length && { reviews: studyReviews.filter(review => review.second >= from) }),
    // The VISE_TRACE_PRODUCTION dispatch trace of the same interval; empty without the trace.
    ...(dispatch.length && { dispatch: dispatch.filter(entry => entry.second > from && entry.second <= through) }),
  })
  // Advance records an order at the start of the second. The frozen
  // opening ends at 599 and researchExtended starts strictly after 840.
  const middleOrders = () => economySites ? { orders: orders.filter(o => o.second >= 600 && o.second <= 840) } : {}
  const research840 = researchReport(600, 840)
  if (researchThrough === 840) return { ...frozen, expansion720, research840: { ...research840, ...middleOrders() } }
  const injectLosses = () => {
    const before = checkpoints.at(-1)!
    const combatValue = read(0, 24)
    assert.equal(before.second, LOSS_DRILL_SECOND)
    const candidates = events.filter(event => {
      const type = field(event.uid, 0), unit = facts.types[type]!, hits = unit.combat?.hits ?? 0
      return hits > 0 && (!air || !!(hits & 2)) && unit.food < 0 && army[unit.id] > 0 && field(event.uid, 1) &&
        !unit.structure && !economyPersonnel(catalog, type) && !producers.has(event.uid) && !sources.has(event.uid) &&
        !('spawned' in event) && !('ability' in event)
    }).slice(-LOSS_DRILL_COUNT)
    assert.equal(candidates.length, LOSS_DRILL_COUNT, 'Expected enough completed fighters for the loss drill')
    const removed = candidates.map(({ uid, type }) => {
      const hits = facts.types[field(uid, 0)]!.combat!.hits
      const supply = n('Sim_ProductionLoseFighter', 1, uid)
      assert.ok(supply >= 0 && !field(uid, 0) && !field(uid, 1), `Loss did not remove ${type} uid=${uid}, supply=${supply}`)
      assert.equal(n('Sim_ProductionLoseFighter', 1, uid), -1, 'A removed fighter cannot be lost twice')
      army[type] = army[type]! - 1
      fighters--
      if (hits & 2) aa--
      return { uid, type, supply, antiAir: !!(hits & 2) }
    })
    const released = removed.reduce((sum, unit) => sum + unit.supply, 0)
    const supply = [true, false].map(used => Number(call('Sim_EcoSupply', p, used)))
    assert.deepEqual(supply, [before.supply[0]! - released, before.supply[1]])
    assert.deepEqual(pair('Sim_EcoStock'), before.bank)
    assert.ok(read(0, 24) < combatValue)
    return { second: LOSS_DRILL_SECOND, removed, released,
      before: { supply: before.supply, fighters: before.fighters, aa: before.aa, bank: before.bank },
      after: { supply, fighters, aa } }
  }
  let losses: ReturnType<typeof injectLosses> | undefined
  for (let second = 841; second <= researchThrough; second++) {
    if (lossDrill && second === LOSS_DRILL_SECOND + 1) losses = injectLosses()
    advanceSecond(second)
  }
  const replacements = losses && orders.filter(order => order.second >= losses.second)
  const lastExtended = checkpoints.at(-1)!
  const recovery = losses && replacements && { ...losses, orders: replacements,
    firstOrder: replacements[0]?.second, firstAAOrder: replacements.find(order => order.hits & 2)?.second,
    restored: lastExtended.fighters >= losses.before.fighters,
    restoredAA: lastExtended.aa >= losses.before.aa,
    criterion: 'supply',
    passed: replacements.length > 0 && (!air || replacements.some(order => order.hits & 2)) &&
      supplyRestored(checkpoints.find(c => c.second === losses!.second)!.army, lastExtended.army, facts.types, air) }
  return { ...frozen, expansion720,
    research840: { ...research840, ...middleOrders() },
    researchExtended: {
    through: researchThrough, ...researchReport(840, researchThrough), orders: orders.filter(order => order.second > 840),
  }, ...(recovery && { recovery }) }
}

function exerciseMobileStart(call: Call, facts: CatalogFacts) {
  const race = facts.races[0]!, player = 1n
  const n = (name: string, ...args: bigint[]) => Number(call(name, ...args))
  const units = () => n('Sim_EcoUnitTotal')
  const field = (uid: number, key: number) => n('Sim_EcoTechUnit', BigInt(uid), BigInt(key))
  const bank = () => [0n, 1n].map(k => n('Sim_EcoStock', player, k))
  const gathered = () => [0n, 1n].map(k => n('Sim_EcoGathered', player, k))
  const name = (type: number) => facts.types[type]!.id
  const events: { second: number; stage: string; uid: number; type: string; bank?: number[]; command?: string }[] = []
  const log = (second: number, stage: string, uid: number, type: number, command?: string) =>
    events.push({ second, stage, uid, type: name(type), bank: bank(), command })
  call('Sim_EcoMoney', player, ...race.stock.map(BigInt))
  for (const unit of race.start) call('Sim_EcoUnits', player, BigInt(unit.type), BigInt(unit.count), toFixed(59.5), toFixed(40.5))
  for (const y of facts.yards!) call('Sim_EcoTechGate', BigInt(y.maker), BigInt(y.entry),
    BigInt(y.readyAny?.[0] ?? 0), BigInt(y.readyAny?.[1] ?? 0))
  const carrier = race.start.find(u => facts.types[u.type]!.deploy)!
  const deploy = facts.types[carrier.type]!.deploy!
  const startCount = units()
  const uid = Array.from({ length: startCount }, (_, i) => i).find(i => field(i, 0) === carrier.type)!
  assert.ok(uid >= 0 && !race.start.some(u => u.type === deploy.product))
  log(0, 'start', uid, carrier.type)
  assert.equal(call('Sim_EcoBegin', player, 0n), true)
  const buildings = new Set<number>(), ready = new Set<number>()
  const queued = new Map<number, { product: number; count: number; second: number }>()
  const born = new Map<number, number[]>()
  const completed = new Map<number, number>()
  const checkpoints = []
  let deployed = false
  for (let second = 1; second <= 600; second++) {
    call('Sim_EcoRun', player, 1n)
    if (!deployed && field(uid, 0) === deploy.product && field(uid, 1)) {
      assert.ok(n('Sim_EcoDeployments', player) > 0)
      deployed = true
      log(second, 'deployed', uid, deploy.product, deploy.ability)
    }
    const total = units()
    for (let i = startCount; i < total; i++) {
      const type = field(i, 0), t = facts.types[type]!
      if (t.structure && !buildings.has(i)) {
        buildings.add(i)
        const entry = n('SimYard_Record', BigInt(i), 4n)
        const y = facts.yards!.find(y => y.entry === entry && y.maker === deploy.product &&
          facts.types[y.maker]!.makes[y.entry]!.product === type)
        const origin = n('SimYard_Record', BigInt(i), 0n)
        const paid = n('SimYard_Record', BigInt(i), 1n)
        const placed = n('SimYard_Record', BigInt(i), 2n)
        assert.ok(deployed && y && origin === uid && field(origin, 0) === y.maker && placed - paid >= Math.ceil(y.seconds * 16),
          JSON.stringify({ second, origin, paid, placed, events, type: t.id }))
        assert.ok(!y.readyAny?.length || y.readyAny.some(required => (completed.get(required) ?? Infinity) <= paid / 16))
        events.push({ second: paid / 16, uid: origin, stage: 'prepare', type: t.id, command: y.prepare })
        events.push({ second: placed / 16, uid: i, stage: 'foundation', type: t.id, command: y.place })
      }
      if (!ready.has(i) && field(i, 1)) {
        ready.add(i)
        if (t.structure) {
          log(second, 'ready', i, type)
          if (!completed.has(type)) completed.set(type, second)
        }
        if (!t.structure && !t.harvests && t.combat?.hits) {
          log(second, 'fighter', i, type)
          const source = n('SimYard_Record', BigInt(i), 3n)
          assert.equal(queued.get(source)?.product, type, 'No matching order on the actual producer')
          born.set(source, [...(born.get(source) ?? []), i])
        }
      }
      if (!t.structure || !ready.has(i) || queued.has(i)) continue
      const product = field(i, 2)
      if (!product || !facts.types[product]!.combat?.hits || facts.types[product]!.harvests) continue
      const m = t.makes[field(i, 3)]!
      assert.ok(m.kind === 'train' && m.product === product && offeredTraining(m))
      log(second, 'queue', i, product, m.command!.ability + ',' + m.command!.slot)
      queued.set(i, { product, count: m.count, second })
    }
    if (second % 60 === 0) checkpoints.push({ second, bank: bank(), gathered: gathered(), units: total,
      diagnostics: [0, 1, 2, 3, 4, 6].map(k => n('Sim_EcoTechStatus', player, BigInt(k))) })
    for (const [maker, order] of queued) {
      if ((born.get(maker)?.length ?? 0) < order.count) continue
      assert.equal(born.get(maker)!.length, order.count)
      events.sort((a, b) => a.second - b.second)
      assert.ok(deployed && gathered()[0]! > 0 && second > order.second && bank().every(v => v >= 0))
      return { status: 'passed', start: race.start, stock: race.stock, events, checkpoints, gathered: gathered(), maker, second }
    }
  }
  return { status: 'unresolved', start: race.start, stock: race.stock, events, checkpoints }
}

export function probeMissingRequirements(facts: CatalogFacts, requested: string[]) {
  const hypothetical = structuredClone(facts)
  const changed = new Set<string>()
  for (const maker of hypothetical.types) for (const m of maker.makes) {
    const id = m.technology?.requirement
    if (!id || !requested.includes(id)) continue
    assert.ok(m.requires && m.technology?.units === undefined && facts.missingRequirements?.some(row =>
      row.maker === maker.id && row.product === facts.types[m.product]!.id && row.requirement === id),
      'Only a verified missing requirement can be isolated: ' + id)
    m.technology!.units = []
    changed.add(id)
  }
  assert.deepEqual(changed, new Set(requested))
  return hypothetical
}

async function technologyCampaign(input: string, output: string, ids: string[], product?: string, yardProbe = false,
    mcv = false, missing?: string[], production = false, studyPeriod = 5, rankResearch = false, morphReplay = false,
    chain?: StudyChain, researchThrough = 840, lossDrill = false, economySites = 0, mineralsPerPatch = 1500, mapWorld?: MapWorld) {
  // On a real map the sites come from the map analysis; any positive count enables the site measurements.
  assert.ok(!mapWorld || (production && economySites === 0), 'A map replaces the synthetic sites of the production chain')
  if (mapWorld) economySites = 1
  const runtimeInputs = production ? Object.fromEntries([
    'modkit-extensions-blizzard/starcraft2/modules/galaxy/services/runtime/boolean-projection.ts',
    'modkit-extensions-blizzard/starcraft2/modules/runtime/services/galaxy-authored-profile.ts',
    'modkit-extensions-blizzard/starcraft2/modules/runtime/services/galaxy-runtime-closure.ts',
    ...['runtime/compiler/index.ts', 'runtime/compiler/constants.ts', 'runtime/compiler/signed-integer.ts',
      'specs/tools/uvb-binary.mjs', 'specs/tools/uv-value.mjs', 'runtime/test/verified-composition.ts',
      'runtime/host/bindings.ts', 'runtime/host/kernel.ts', 'runtime/tools/kernel-artifacts.ts',
      'specs/runtime/intrinsics.v1.json'].map(name => 'multiverse/' + name)
  ].map(name => [name, createHash('sha256').update(readFileSync(join(MODDING, name))).digest('hex')])) : undefined
  const runnerSha256 = createHash('sha256').update(readFileSync(new URL(import.meta.url))).digest('hex')
  const bytes = readFileSync(input)
  const all = JSON.parse(bytes.toString())
  const catalog = all.$catalog
  assert.ok(catalog?.battleFixtures && catalog.nativeCasc && !existsSync(output), 'Expected sealed battle facts and a new report path')
  assert.equal(new Set(ids).size, ids.length, 'Duplicate race filter')
  for (const race of ids) assert.ok(catalog.races[race] && all[race]?.races?.[0]?.id === race, 'Unknown faction: ' + race)
  const { runtimeArtifactPaths } = await multiverse('runtime/tools/kernel-artifacts.ts')
  const wasm = new Uint8Array(readFileSync(runtimeArtifactPaths().wasm))
  const rows = []
  for (const race of ids) {
    const facts: CatalogFacts = all[race]
    const graph = catalog.races[race]
    if (mcv) {
      const projected = projectProduction(missing ? probeMissingRequirements(facts, missing) : facts, production)
      const requirements = catalog.graphs[graph.packageGraphSha256].requirements
      const researchGates = chain ? addResearchChain(projected, requirements, chain) : undefined
      // Ranked production lets Galaxy choose among all supported opening studies.
      // The single-study control and the two-command replay keep their fixed scope.
      if (production && !morphReplay && !chain) addStudy(projected, requirements, rankResearch ? Infinity : 1)
      // The short fixture has both geysers at the distant expansion.
      const terrain = mapWorld ? mapWorld.standIns : production ? productionTerrain(economySites, mineralsPerPatch) : SYNTHETIC_STAND_INS
      const compiled = await prepareSimulation(terrain + factsStandIns(projected),
        mapWorld && { document: mapWorld.document, withRoster: true },
        { typeCount: projected.types.length, wasm, openingHallFood: 0, technology: true, autonomous: projected, production, rankResearch,
          morphReplay, profile: projected.profile, lossDrill, economySites })
      const boot = !mapWorld ? compiled : async () => {
        const booted = await compiled()
        try { mapWorld.placeResources(booted as unknown as { call: Call; resourceDefinition: unknown }) }
        catch (error) { booted.kernel.dispose(); throw error }
        return booted
      }
      if (morphReplay) {
        const { kernel, call } = await boot()
        try { rows.push({ race, graph, status: 'passed', controls: exerciseMorphSpawn(call, kernel, projected) }) }
        finally { kernel.dispose() }
        continue
      }
      if (production) {
        const pair: ReturnType<typeof exerciseProduction>[] = []
        let capProbe
        if (projected.productionCaps?.length) {
          const probe = await boot()
          try { capProbe = exerciseCaps(probe.call, projected) } finally { probe.kernel.dispose() }
        }
        for (const air of [false, true]) {
          const { kernel, call } = await boot()
          try {
            prepare(call)
            const sites = mapWorld ? Number(call('Sim_ProductionSite', 0n, 0n)) : economySites
            if (mapWorld) assert.ok(sites >= 2, 'The map needs at least two base sites')
            const result = exerciseProduction(call, projected, air, facts, studyPeriod, rankResearch, researchGates, researchThrough, lossDrill,
              sites, mapWorld?.starts[0])
            pair.push(result)
            const research = result.researchExtended ?? result.research840
            const chainComplete = chain && projected.studies!.every(study =>
              research?.studies.some(report => report.upgrade === study.upgrade && report.completed))
            rows.push({ race, graph, air, ...result, ...(chain && {
              chainComplete, status: chainComplete && (!lossDrill || result.recovery?.passed) ? result.status : 'unresolved',
            }), ...(!air && capProbe && { capProbe }) })
            console.log(race, air, result.status, result.checkpoints.at(-1))
          } finally { kernel.dispose() }
        }
        const [ground, flight] = pair
        assert.deepEqual(ground!.checkpoints.slice(0, 4), flight!.checkpoints.slice(0, 4))
        const post = pair.map(row => {
          const from = row.checkpoints[3]!, to = row.checkpoints.at(-1)!
          return { aa: to.aa - from.aa, total: to.fighters - from.fighters }
        })
        const response = post[1]!.aa > post[0]!.aa && post[1]!.aa * post[0]!.total > post[0]!.aa * post[1]!.total
        Object.assign(rows.at(-1)!, { response, post })
        if (!response || ground!.status !== 'passed') rows.at(-1)!.status = 'unresolved'
        // Keep counterfactuals out of the real roster even if both branches succeed.
        if (missing) {
          const hypothetical = rows.splice(-2)
          rows.push({ race, graph, status: 'unresolved', missing, hypothetical })
        }
        continue
      }
      // Keep the alternate-form check in a separate world from the autonomous start.
      const alternate = projected.yards!.find(y => y.readyAny?.length === 2)
      assert.ok(alternate)
      const probe = await boot()
      try {
        const args = [BigInt(alternate.maker), BigInt(alternate.entry)] as const
        const [first, second] = alternate.readyAny!.map(BigInt)
        probe.call('Sim_EcoTechGate', ...args, first!, second!)
        probe.call('Sim_EcoUnits', 1n, args[0], 1n, toFixed(59.5), toFixed(40.5))
        assert.equal(probe.call('SimEco_RecipeUnlocked', 1n, 0n, ...args), false)
        probe.call('Sim_EcoUnits', 1n, second!, 1n, toFixed(51.5), toFixed(32.5))
        assert.equal(probe.call('SimEco_RecipeUnlocked', 1n, 0n, ...args), true)
      } finally { probe.kernel.dispose() }
      const { kernel, call } = await boot()
      try {
        prepare(call)
        const result = exerciseMobileStart(call, projected)
        console.log(race, result.status, result.events.slice(-4))
        rows.push({ race, graph, ...result, alternateChecked: projected.types[alternate.readyAny![1]!]!.id })
      } finally { kernel.dispose() }
      continue
    }
    if (yardProbe) {
      const available = facts.yards?.filter(({ maker, entry, readyAny }) => {
        const type = facts.types[facts.types[maker]!.makes[entry]!.product]!
        return type.structure && !type.dropOff && !type.resource && !readyAny?.length
      }) ?? []
      if (!available.length) {
        rows.push({ race, graph, status: 'unresolved', reason: 'No registered initial yard placement' })
        continue
      }
      try {
        const boot = await prepareSimulation(SYNTHETIC_STAND_INS + factsStandIns(facts), undefined,
          { typeCount: facts.types.length, wasm, openingHallFood: 0, yard: true })
        for (const yard of available) {
          const { kernel, call } = await boot()
          try {
            prepare(call)
            rows.push({ race, graph, ...exerciseYard(call, facts, yard) })
          } finally { kernel.dispose() }
        }
      } catch (error) {
        rows.push({ race, graph, status: 'failed', reason: String(error) })
      }
      console.log(race, rows.at(-1))
      continue
    }
    const candidate = missing ? probeMissingRequirements(facts, missing) : facts
    const { target, candidates, alternatives } = chooseTechnology(candidate, product)
    if (!target) {
      rows.push({ race, graph, status: 'unresolved', reason: 'No accessible timed single-unit recipe involving a new supported structure' })
      console.log(`${race}: no eligible technology scenario`)
      continue
    }
    const goal = { maker: facts.types[target.maker]!.id, product: facts.types[target.product]!.id, entry: target.entry,
      requirement: target.make.technology?.requirement, required: target.required.map(type => facts.types[type]!.id), candidates,
      ...(target.spawner && { spawner: facts.types[target.spawner]!.id }),
      commands: alternatives.map(({ maker, entry, make }) => ({ maker: facts.types[maker]!.id, entry, ...make.command })) }
    console.log(`${race}: ${goal.maker} -> ${goal.product}`)
    try {
      const boot = await prepareSimulation(SYNTHETIC_STAND_INS + factsStandIns(facts), undefined,
        { typeCount: facts.types.length, wasm, profile: facts.profile, openingHallFood: 0, technology: true })
      if (missing) {
        const run = async (variant: CatalogFacts) => {
          const { kernel, call } = await boot()
          try {
            prepare(call)
            return exerciseTechnology(call, variant, target, alternatives)
          } finally { kernel.dispose() }
        }
        const control = await run(facts)
        assert.ok(!control.queueObserved && !control.ready, 'The original route was available')
        const hypothetical = await run(candidate)
        rows.push({ race, graph, goal, status: 'unresolved', missing, control, hypothetical })
        console.log(race, 'missing requirements, conditional result', hypothetical.status)
        continue
      }
      const { kernel, call } = await boot()
      try {
        prepare(call)
        const result = exerciseTechnology(call, facts, target, alternatives)
        rows.push({ race, graph, goal, ...result })
        console.log(`${race}: ${result.status}`)
      } finally { kernel.dispose() }
    } catch (error) {
      rows.push({ race, graph, goal, status: 'failed', reason: String(error) })
      console.log(`${race}: failed (${String(error)})`)
    }
  }
  const hash = (data: Uint8Array | string) => createHash('sha256').update(data).digest('hex')
  const source = Object.fromEntries([...galaxySources].sort(([a], [b]) => a.localeCompare(b)))
  for (const [name, expected] of Object.entries(runtimeInputs ?? {})) assert.equal(hash(readFileSync(join(MODDING, name))), expected, 'Runtime changed during simulation ' + name)
  const scenario = economySites ? 'SiteEconomyChain' : morphReplay ? 'StructureMorphSpawnReplay' : chain ? 'RankedResearchChain' :
    production ? (missing ? 'ProductionRequirementProbe' : rankResearch ? 'RankedProduction600' : 'Production600') :
    missing ? 'MissingRequirementProbe' : mcv ? 'MobileStart' : yardProbe ? 'YardPreparation' : 'ConstructionToProduction'
  // A real map records the map file, its resolved catalogue and the analysed site count instead
  // of the synthetic patch size and terrain.
  const siteRecord = !economySites ? {} : mapWorld ? { economySites: (rows[0] as any).checkpoints[0].expansion.sites.length,
    map: { file: mapWorld.source, sha256: mapWorld.sha256, catalogSha256: mapWorld.catalogSha256, resources: mapWorld.resources.length,
      start: mapWorld.starts[0] } } :
    { economySites, mineralsPerPatch, terrainSha256: hash(productionTerrain(economySites, mineralsPerPatch)) }
  writeFileSync(output, JSON.stringify({ scenario, runtimeInputs, ...siteRecord, ...(chain && { chain }),
    ...(production && { morphCatalogSha256: hash(readFileSync(join(here, 'morph-catalog.mts'))),
      lanesSha256: hash(readFileSync(join(here, 'production-lanes.ts'))), addonsSha256: hash(readFileSync(join(here, 'production-addons.ts'))),
      localSha256: hash(readFileSync(join(here, 'production-local.ts'))), studyPeriod, galaxyFiles: Object.keys(source) }),
    catalogueSha256: hash(bytes), kernelSha256: hash(wasm),
    galaxySha256: hash(JSON.stringify(source)), runnerSha256, product, rows }, null, 2) + '\n', { flag: 'wx' })
  if (rows.some(row => row.status !== 'passed')) process.exitCode = 1
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  main().catch(error => { console.error(error); process.exitCode = 1 })
}
