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
 * Run from C:/MODDING/modkit-extensions-blizzard/starcraft2 (CARGO_TARGET_DIR must point at a
 * built kernel, see multiverse/runtime/tools/kernel-artifacts.ts):
 *   node_modules/.bin/tsx --tsconfig tsconfig.sc2-map.json <this file>
 *   node_modules/.bin/tsx --tsconfig tsconfig.sc2-map.json <this file> <map.SC2Map> <outDir> <name> --catalog=<resolved-catalog.json> [--race=<id>]
 * Exit code 1 when a check fails. With a map it writes <outDir>/<name>-runtime-sites.json.
 *
 * ponytail: the world is assembled here from the navigation owner's functions, not by the
 * product SC2->UVW converter; map x/y become world x/z without the converter's axis flip.
 * Hall placement asks mv.world.canPlace for 5x5 buildable cells; not the engine's footprint
 * shape, power or creep.
 */
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { cutFacts, type CatalogFacts } from './catalog-facts.ts'

const MODDING = 'C:/MODDING/'
const blizzard = (path: string) => import(pathToFileURL(`${MODDING}modkit-extensions-blizzard/starcraft2/modules/${path}`).href)
const multiverse = (path: string) => import(pathToFileURL(`${MODDING}multiverse/${path}`).href)
const here = fileURLToPath(new URL('.', import.meta.url))
const galaxy = (name: string) => readFileSync(join(here, '..', name), 'utf8')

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
  libCCAI_port_TypeMakes: native('portTypeMakes', [I], I),
  libCCAI_port_MakeProduct: native('portMakeProduct', [I, I], I),
  libCCAI_port_MakeTime: native('portMakeTime', [I, I], I),
  libCCAI_port_MakeKind: native('portMakeKind', [I, I], I),
  libCCAI_port_MakeRequires: native('portMakeRequires', [I, I], 'boolean'),
  libCCAI_port_MakeConsumes: native('portMakeConsumes', [I, I], 'boolean'),
  libCCAI_port_MakeKeeps: native('portMakeKeeps', [I, I], 'boolean'),
  libCCAI_port_MakeRange: native('portMakeRange', [I, I], I),
  Sim_SpawnFact: native('simSpawnFact', [I,I], I),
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
/** The catalog facts of the port, served from a cut of a real catalog: one Luau function per fact. */
function factsStandIns(facts: CatalogFacts) {
  const chain = (name: string, parameters: string, returns: string, fallback: string, rows: (readonly [string, string | number | boolean])[], prefix = '') =>
    `function ${name}(${parameters}): ${returns}\n${prefix}${rows.map(([when, value]) => `  if ${when} then return ${value} end`).join('\n')}\n  return ${fallback}\nend`
  const types = facts.types.map((type, index) => [type, index] as const).slice(1)
  const perType = (name: string, returns: string, fallback: string, value: (type: CatalogFacts['types'][number]) => string | number | boolean | undefined) =>
    chain(name, 't: i64', returns, fallback, types.flatMap(([type, index]) => { const found = value(type); return found === undefined ? [] : [[`t == ${index}`, found] as const] }))
  type Value = string | number | boolean
  // One bounded key saves a comparison and branch per catalog row in the executable image.
  const perPair = (name: string, returns: string, fallback: string, slots: number, rows: (type: CatalogFacts['types'][number]) => readonly (Value | undefined)[]) => {
    const prefix = `  if t < 1 or t >= ${facts.types.length} or e < 0 or e >= ${slots} then return ${fallback} end\n  local key: i64 = t * ${slots} + e\n`
    const values = types.flatMap(([type, index]) => rows(type).flatMap((value, entry) =>
      value === undefined ? [] : [[index * slots + entry, value] as const]))
    const cases: (readonly [string, Value])[] = []
    for (let i = 0; i < values.length;) {
      const [first, value] = values[i]!
      let end = i + 1
      while (end < values.length && values[end]![0] === first + end - i && values[end]![1] === value) end++
      if (end - i >= 3) cases.push([`key >= ${first} and key <= ${first + end - i - 1}`, value])
      else for (let current = i; current < end; current++) cases.push([`key == ${values[current]![0]}`, value])
      i = end
    }
    return chain(name, 't: i64, e: i64', returns, fallback, cases, cases.length > 0 ? prefix : '')
  }
  const makeSlots = Math.max(1, ...types.map(([type]) => type.makes.length))
  const perMake = (name: string, returns: string, fallback: string, value: (make: CatalogFacts['types'][number]['makes'][number]) => Value | undefined) =>
    perPair(name, returns, fallback, makeSlots, type => type.makes.map(value))
  const whole = (food: number) => food < 0 ? -Math.ceil(-food) : Math.ceil(food)
  return [
    `function portTypeCount(): i64 return ${facts.types.length - 1} end`,
    perPair('portTypeCost', 'i64', '0', 2, type => type.cost.map(cost => cost || undefined)),
    perType('portTypeFood', 'i64', '0', type => type.food === 0 ? undefined : whole(type.food)),
    perType('portTypeDropOff', 'boolean', 'false', type => type.dropOff || undefined),
    perType('portTypeHarvests', 'boolean', 'false', type => type.harvests || undefined),
    perType('portTypeResource', 'i64', '0', type => type.resource || undefined),
    perType('portTypeMakes', 'i64', '0', type => type.makes.length || undefined),
    perMake('portMakeProduct', 'i64', '0', make => make.product),
    perMake('portMakeTime', 'i64', '0', make => Math.round(make.time)),
    perMake('portMakeKind', 'i64', '0', make => make.kind === 'train' ? 1 : 2),
    perMake('portMakeRequires', 'boolean', 'false', make => make.requires || undefined),
    perMake('portMakeConsumes', 'boolean', 'false', make => make.consumes || undefined),
    perMake('portMakeKeeps', 'boolean', 'false', make => make.keeps || undefined),
    perMake('portMakeRange', 'i64', '0', make => make.range || undefined),
    perPair('simSpawnFact', 'i64', '0', 5, ({ spawn }) => spawn
      ? [spawn.product, spawn.max, Math.ceil(spawn.period), spawn.count, spawn.start || undefined] : []),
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
int Sim_ModelCost(int player, int role, int kind) {
    if (kind == 0) { return libCCAI_ModelCostA[player * 8 + role]; }
    return libCCAI_ModelCostB[player * 8 + role];
}
int Sim_ModelSupply(int player, int role) { return libCCAI_ModelSupply[player * 8 + role]; }
int Sim_ModelProvides(int player, int role) { return libCCAI_ModelProvides[player * 8 + role]; }
int Sim_ModelTime(int player, int role) { return libCCAI_ModelTime[player * 8 + role]; }
int Sim_ModelKind(int player, int role) { return libCCAI_ModelKind[player * 8 + role]; }
bool Sim_ModelConsumes(int player, int role) { return libCCAI_ModelConsumes[player * 8 + role]; }
int Sim_ModelMaker(int player, int role, int k) { return libCCAI_ModelMaker[(player * 8 + role) * 4 + k]; }
int Sim_EcoTime() { return libCCAI_port_Time(); }
int Sim_EcoStock(int player, int kind) { return libCCAI_port_Stock(player, kind); }
int Sim_EcoGathered(int player, int kind) { return SimEco_Gathered[player * 2 + kind]; }
int Sim_EcoSupplyUsed(int player) { return libCCAI_port_SupplyUsed(player); }
int Sim_EcoSupplyCap(int player) { return libCCAI_port_SupplyCap(player); }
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
int Sim_EcoIdleSeconds() { return Sim_IdleSeconds; }
int Sim_EcoBlockedSeconds() { return Sim_BlockedSeconds; }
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
// The role of a unit that is still there; 0 for anything else.
int Sim_EcoUnitRole(int uid) {
    if (SimEco_Owner[uid] < 0) { return 0; }
    return libCCAI_gf_ModelRole(SimEco_Owner[uid], SimEco_Type[uid]);
}
bool Sim_EcoUnitReady(int uid) { return SimEco_Ready[uid]; }
fixed Sim_EcoUnitX(int uid) { return SimEco_X[uid]; }
fixed Sim_EcoUnitY(int uid) { return SimEco_Y[uid]; }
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
async function prepareSimulation(standIns: string, world?: { document: unknown; withRoster: boolean }) {
  const projection = await blizzard('galaxy/services/runtime/boolean-projection.ts')
  const authored = await blizzard('runtime/services/galaxy-authored-profile.ts')
  const { compileLuau } = await multiverse('runtime/compiler/index.ts')
  const { reuseModuleConstants } = await multiverse('runtime/compiler/constants.ts')
  const { SIGNED32_ARITHMETIC_LUAU_SOURCE } = await multiverse('runtime/compiler/signed-integer.ts')
  const { encodeUvb } = await multiverse('specs/tools/uvb-binary.mjs')
  const { decodeCanonicalValue } = await multiverse('specs/tools/uv-value.mjs')
  const composition = await multiverse('runtime/test/verified-composition.ts')
  const { compileVerifiedScalarBindings } = await multiverse('runtime/host/bindings.ts')
  const { KernelBridge } = await multiverse('runtime/host/kernel.ts')
  const { runtimeArtifactPaths } = await multiverse('runtime/tools/kernel-artifacts.ts')
  const registry = JSON.parse(readFileSync(`${MODDING}multiverse/specs/runtime/intrinsics.v1.json`, 'utf8'))

  const simulatedPort = galaxy('sim/SimEconomy.galaxy')
  const unitLimit = simulatedPort.match(/^const int SimEco_UnitLimit = (\d+);$/m)?.[1]
  assert.ok(unitLimit, 'SimEconomy must declare its unit limit')
  // These tables are indexed only by unit IDs from SimEconomy. Map cells, paths, type IDs and
  // per-player tables keep their original dimensions.
  const unitTables = new Set(['UnitJob', 'UnitNode', 'UnitAsked', 'UnitAskedAt', 'UnitAskedMaker',
    'UnitAskedEntry', 'UnitAttachAt', 'UnitRestUntil', 'UnitNoAttach', 'UnitWave', 'UnitBornSeen',
    'EcoHeldType', 'EcoHeldSince', 'EcoHeldTries', 'EcoHeldBorn', 'EcoHeldOwner'])
  // The game harness reads these counters; the simulator does not need their write-only increments.
  const army = galaxy('Army.galaxy')
    // SimEconomy starts with empty enemy memory and never reports visible contacts.
    .replace(/^    libCCAI_gf_ArmyKnow\(player, seen\);\r?$/mu, '')
    .replace(/^    libCCAI_gf_FoeLearn\(player, seen\);\r?$/mu, '')
    .replace(/^[ \t]*if \([^\r\n]+\) \{ (libCCAI_DbgMk\[\d+\]) = \1 \+ 1; \}\r?$/gm, '')
    .replace(/^[ \t]*if \([^\r\n]+\) \{ libCCAI_DbgTrail\[[^\r\n]+; \}\r?$/gm, '')
    .replace(/(libCCAI_Dbg(?:Mk|Pass|Known)\[\d+\]) = \1 \+ 1;/g, '')
    .replace(/^[ \t]*if \(libCCAI_DbgDrops < 4\) \{\r?\n(?:[ \t]*libCCAI_DbgDrops?(?:\[.+?\] = | \+= )[^\r\n]+;\r?\n)+[ \t]*\}/gm, '')
  assert.ok(!/libCCAI_Dbg(?:Mk|Pass|Known|Trail|Drop)\[|libCCAI_DbgDrops\s*[<+]/.test(army), 'A game-only counter is used by the scenario')
  const economy = galaxy('Economy.galaxy').replace(/^[^\r\n]*\blibCCAI_DbgB\b[^\r\n]*\/\/ DBG\r?$/gm, '')
  assert.ok(!/\blibCCAI_DbgB\b/.test(economy), 'A game-only order probe is used by the scenario')
  const model = [economy, army].map(text => text.replace(
    /^(int|bool)\[4096\] libCCAI_(\w+);$/gm,
    (line, type, field) => unitTables.delete(field) ? `${type}[${unitLimit}] libCCAI_${field};` : line))
  assert.equal(unitTables.size, 0, 'Unrecognized layout of the per-unit tables')
  const captured = projection.captureGalaxyRuntimeSources([{ fileName: 'sites.galaxy', includeNames: ['sites'],
    text: [galaxy('PortRoles.galaxy'), galaxy('EnginePort.galaxy'), simulatedPort, galaxy('MapSites.galaxy'), galaxy('MapAreas.galaxy'),
      galaxy('MapRoutes.galaxy'), galaxy('UnitModel.galaxy'), ...model, ACCESSORS].join('\n') }], { root: 'sites.galaxy', prelude: [] })
  assert.equal(captured.state, 'admitted', JSON.stringify(captured).slice(0, 800))
  const program = authored.prepareAuthoredGalaxyProgram({ captured: captured.value, namespace: 'ai.sites',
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
  let lap = Date.now()
  const took = (what: string) => { console.log(`  ${what}: ${Date.now() - lap} ms`); lap = Date.now() }
  const entrypoint = (name: string) => program.entrypoint(name).split('/').at(-1)!
  const accessors = [...ACCESSORS.matchAll(/^(?:int|bool|fixed|void) (Sim_\w+)\(/gm)].map(match => entrypoint(match[1]!))
  const coreFunctions = ['SitesBegin', 'SitesStep', 'AreasBegin', 'AreasStep', 'RoutesBegin', 'RoutesStep',
    'LinkIsChoke', 'AreaAt', 'RouteFind', 'RouteFindAvoiding', 'ThreatAdd', 'ThreatClear', 'ArmyAirExtraWeight']
  const roots = [
    ...accessors, ...coreFunctions.map(name => entrypoint('libCCAI_gf_' + name)),
    ...program.scenario.charts.flatMap(chart => (chart.initialize ?? []).map(action => action.function)),
    ...(world?.withRoster ? ['addResource'] : []),
  ]
  const { text, kept, total } = await reachableSimulationSource(program.luau, roots)
  console.log(`simulation call closure: ${kept}/${total} source functions`)
  // Inlining grows this workload beyond the executable module budget.
  const compiled = compileLuau(text, { ...program.compile, scenarioBindings, file: 'sites.luau', optimize: false })
  const module = reuseModuleConstants(compiled)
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
  const wasm = new Uint8Array(readFileSync(fileURLToPath(runtimeArtifactPaths().wasm)))
  return async () => {
    const started = Date.now()
    const kernel = await KernelBridge.instantiate(wasm)
    try {
      kernel.initialize(binding.bytes, 7n, { entities: 1024, events: 4096, streams: 100, snapshotBytes: 8 << 20, ticksPerCall: 1000n })
    } catch (error) {
      kernel.dispose()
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
function economy(call: Call, player: number, start: readonly number[], seconds: number, gasWanted: number, facts: CatalogFacts, raceId: string) {
  const p = BigInt(player), count = (role: number, ready: boolean) => Number(call('Sim_EcoCount', p, BigInt(role), ready))
  const race = facts.races.find(candidate => candidate.id === raceId)!
  call('Sim_EcoMoney', p, BigInt(race.stock[0]), BigInt(race.stock[1]))
  for (const unit of race.start) call('Sim_EcoUnits', p, BigInt(unit.type), BigInt(unit.count), toFixed(start[0]!), toFixed(start[1]!))
  assert.equal(call('Sim_EcoBegin', p, BigInt(gasWanted)), true, `no unit model for ${raceId}`)
  const startingWorkers = count(1, true)
  // What the core worked out by itself, with the catalog's names put back for people.
  const name = (type: unknown) => facts.types[Number(type)]!.id
  const model = [1, 2, 3, 4].map(role => { const r = BigInt(role); return { role: ROLES[role]!, type: name(call('Sim_ModelType', p, r)),
    cost: [Number(call('Sim_ModelCost', p, r, 0n)), Number(call('Sim_ModelCost', p, r, 1n))], supply: Number(call('Sim_ModelSupply', p, r)),
    provides: Number(call('Sim_ModelProvides', p, r)), time: Number(call('Sim_ModelTime', p, r)), kind: ['', 'train', 'build'][Number(call('Sim_ModelKind', p, r))]!,
    consumes: call('Sim_ModelConsumes', p, r) as boolean, makers: [0n, 1n, 2n, 3n].map(k => name(call('Sim_ModelMaker', p, r, k))).filter(id => id !== '') } })
  const timeline = []
  let idleBefore = Number(call('Sim_EcoIdleSeconds')), blockedBefore = Number(call('Sim_EcoBlockedSeconds'))
  for (let elapsed = 0; elapsed < seconds; elapsed += 10) {
    call('Sim_EcoRun', p, 10n)
    const idleNow = Number(call('Sim_EcoIdleSeconds')), idle = idleNow - idleBefore
    idleBefore = idleNow
    const blockedNow = Number(call('Sim_EcoBlockedSeconds')), blocked = blockedNow - blockedBefore
    blockedBefore = blockedNow
    timeline.push({ time: Number(call('Sim_EcoTime')), workers: count(1, true), halls: count(2, true), hallsBuilding: count(2, false),
      supplyStructures: count(3, true), extractors: count(4, true), minerals: Number(call('Sim_EcoStock', p, 0n)), gas: Number(call('Sim_EcoStock', p, 1n)),
      gathered: [Number(call('Sim_EcoGathered', p, 0n)), Number(call('Sim_EcoGathered', p, 1n))],
      supplyUsed: Number(call('Sim_EcoSupplyUsed', p)), supplyCap: Number(call('Sim_EcoSupplyCap', p)), capacity: Number(call('Sim_EcoCapacity', p)),
      idle, blocked, mostOnMineral: Number(call('Sim_EcoMostOnNode', p, false)), mostOnGas: Number(call('Sim_EcoMostOnNode', p, true)) })
  }
  const structures = Array.from({ length: Number(call('Sim_EcoUnitTotal')) }, (_, unit) => ({ role: Number(call('Sim_EcoUnitRole', BigInt(unit))),
    ready: call('Sim_EcoUnitReady', BigInt(unit)) as boolean, position: [fromFixed(call('Sim_EcoUnitX', BigInt(unit))), fromFixed(call('Sim_EcoUnitY', BigInt(unit)))] }))
    .filter(unit => unit.role > 1)
  return { player, race: raceId, startingWorkers, model, timeline, structures }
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

async function synthetic() {
  const facts: CatalogFacts = JSON.parse(readFileSync(join(here, 'catalog-facts.newkirk.json'), 'utf8'))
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

async function onMap(source: string, outDir: string, name: string, catalogPath: string, race?: string) {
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

  const facts = cutFacts(catalog.entities, race)
  const resources = spatial.blockers.filter((blocker: { kind: string }) => blocker.kind === 'mineral' || blocker.kind === 'geyser')
  if (spatial.startLocations.length > 0 && facts.races.length > 0 &&
      !resources.some((resource: { kind: string; resources?: number }) => resource.kind === 'mineral' && (resource.resources ?? 0) > 0)) {
    throw new Error('No mineable minerals resolved for the starting locations. Check the map objects and resource behaviors in --catalog.')
  }
  const started = Date.now()
  const bootKernel = await prepareSimulation(worldStandIns(spatial.startLocations, spatial.width, spatial.height) + factsStandIns(facts), { document, withRoster: true })
  const boot = async () => {
    const booted = await bootKernel()
    try {
      for (const resource of resources)
        booted.call('ai.sites/addResource', { defRef: booted.resourceDefinition }, { playerRef: 1n },
          { pos: { space: 'main', x: toFixed(resource.x).fixed64, y: 0n, z: toFixed(resource.y).fixed64 } },
          toFixed(resource.resources ?? 0), toFixed(resource.kind === 'geyser' ? 1 : 0))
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

async function main() {
  const [source, outDir, name, ...flags] = process.argv.slice(2)
  if (source === undefined) { await synthetic(); return }
  const catalogPath = flags.find(flag => flag.startsWith('--catalog='))?.slice('--catalog='.length)
  const race = flags.find(flag => flag.startsWith('--race='))?.slice('--race='.length)
  if (!outDir || !name || !catalogPath) {
    throw new Error('usage: runtime-map.ts <map.SC2Map> <outDir> <name> --catalog=<resolved-catalog.json> [--race=<id>]')
  }
  await onMap(source, outDir, name, catalogPath, race)
}
main().catch(error => { console.error(error); process.exitCode = 1 })
