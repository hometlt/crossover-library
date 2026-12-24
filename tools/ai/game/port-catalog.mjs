// The catalog and user data natives of the game over a resolved catalog ({ resolve(namespace, id) -> { typeId, element } }), and the
// part of the engine port that reads what a recipe asks and who gives it, run as JavaScript. For tests and comparisons
// with local-sources.mjs, which reads the same data for the bench.
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { galaxyFunction } from './galaxy-function.mjs'

const [port, rules] = ['EnginePortSC2', 'ProductionRules'].map(name => readFileSync(new URL('../' + name + '.galaxy', import.meta.url), 'utf8').replaceAll('\r\n', '\n'))
const children = (node, key) => node?.children.filter(child => child.name === key && child.attributes.removed !== '1') ?? []

export function catalogNatives(catalog) {
  const walk = ({ element }, path) => path.split('.').reduce((node, part) => {
    if (node === undefined) return undefined
    const [, key, index] = /^(\w+)(?:\[(\w+)\])?$/u.exec(part)
    const rows = children(node, key)
    if (index !== undefined) return rows.find(row => row.attributes.index === index) ?? (/^\d+$/u.test(index) ? rows[Number(index)] : undefined)
    return rows[0] ?? (node.attributes[key] === undefined ? undefined : { attributes: { value: node.attributes[key] }, children: [] })
  }, element)
  return {
    c_playerAny: -1, c_stringCase: true, IntToString: String, StringToFixed: text => Number.parseFloat(text) || 0, StringToInt: text => Number.parseInt(text, 10) || 0,
    StringFind: (text, part) => text.indexOf(part) + 1, MaxF: Math.max, MaxI: Math.max,
    ...Object.fromEntries(['Unit', 'Abil', 'Behavior', 'Effect', 'Validator', 'Requirement', 'RequirementNode', 'User'].map(name => ['c_gameCatalog' + name, name])),
    CatalogEntryIsValid: (kind, id) => !!catalog.resolve(kind, id), CatalogEntryScope: (kind, id) => [kind, id],
    CatalogEntryClass: (kind, id) => { const found = catalog.resolve(kind, id); return found.typeId ?? found.element.name },
    CatalogFieldExists: ([kind, id], field) => walk(catalog.resolve(kind, id), field) !== undefined,
    CatalogFieldValueCount: (kind, id, field) => { const parts = field.split('.'), key = parts.pop(), found = catalog.resolve(kind, id)
      return children(parts.length ? walk(found, parts.join('.')) : found.element, key).length },
    CatalogFieldValueGet: (kind, id, field) => walk(catalog.resolve(kind, id), field)?.attributes.value ?? '',
  }
}

// CUser: Fields declare the columns, Instances hold { Field { Id, Index }, <Type>=value } cells; the natives count from one.
function userNatives(catalog) {
  const rows = (table, key) => children(catalog.resolve('User', table)?.element, key)
  const field = (table, name) => rows(table, 'Fields').find(row => row.attributes.Id === name)
  const cell = (table, id, name, index) => rows(table, 'Instances').find(row => row.attributes.Id === id)?.children
    .find(row => { const at = children(row, 'Field')[0]?.attributes; return at?.Id === name && Number(at.Index ?? 0) === index - 1 })
  const text = kind => (table, id, name, index) => cell(table, id, name, index)?.attributes[kind] ?? ''
  const types = ['Unit', 'String', 'Int', 'Fixed', 'GameLink']
  return {
    ...Object.fromEntries(types.map(kind => ['c_userType' + kind, kind])), ...Object.fromEntries(types.map(kind => ['UserDataGet' + kind, text(kind)])),
    UserDataGetInt: (...at) => Number(text('Int')(...at)), UserDataGetFixed: (...at) => Number(text('Fixed')(...at)),
    UserDataFieldCount: table => rows(table, 'Fields').length, UserDataField: (table, index) => rows(table, 'Fields')[index - 1].attributes.Id,
    UserDataFieldType: (table, name) => field(table, name).attributes.Type, UserDataFieldValueCount: (table, name) => Number(field(table, name).attributes.Count ?? 1),
    UserDataInstanceCount: table => rows(table, 'Instances').length, UserDataInstance: (table, index) => rows(table, 'Instances')[index - 1].attributes.Id,
  }
}
// Units are { type, x, y, owner?, ready?, addons?, queues?, behaviors? }; `world.handlers`: id -> function(question, call) that returns a result.
function worldNatives(world) {
  const all = () => Object.values(world.units ?? []).filter(unit => unit && !unit.dead), table = new Map(), gone = 1 << 3, building = 1 << 4
  const spot = unit => ({ x: unit.x ?? 0, y: unit.y ?? 0 }), apart = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
  world.log ??= []
  world.time ??= 0
  const put = (_global, key, value) => { table.set(key, value) }, get = (_global, key) => table.get(key)
  return {
    c_targetFilterStructure: 5, c_targetFilterDead: 35, c_targetFilterUnderConstruction: 36, c_unitCountAll: 0, c_unitQueuePropertyCount: 1,
    AbsI: Math.abs, AbsF: Math.abs, MinF: Math.min, FloorI: Math.floor, IntToFixed: Number, StringLength: text => text.length, StringToText: String,
    GameGetMissionTime: () => world.time, TriggerDebugOutput: (_kind, text) => { world.log.push(text) },
    UnitGetOwner: unit => unit.owner ?? 1, UnitIsAlive: unit => !unit.dead, UnitTestState: unit => unit.ready === false, UnitAddOnChild: (unit, at) => unit.addons?.[at] ?? null,
    UnitQueueGetProperty: unit => unit.queues ?? 1, UnitGetPosition: spot, PointGetX: at => at.x, PointGetY: at => at.y, DistanceBetweenPoints: apart,
    RegionCircle: (at, radius) => ({ at, radius }), UnitFilter: (_a, _b, _c, excluded) => { if (excluded !== (gone | building)) throw new Error('filter'); return excluded },
    UnitGroup: (_type, player, { at, radius }) => all().filter(unit => (unit.owner ?? 1) === player && unit.ready !== false && apart(spot(unit), at) <= radius),
    UnitGroupCount: group => group.length, UnitGroupUnit: (group, index) => group[index - 1],
    DataTableSetInt: put, DataTableSetString: put, DataTableSetUnit: put, DataTableGetInt: get, DataTableGetString: get,
    DataTableValueExists: (_global, key) => table.has(key), DataTableValueRemove: (_global, key) => { table.delete(key) },
    libCCAI_CapabilityUnit: null, libCCAI_gf_CapabilityHandler: id => world.handlers?.[id] ?? null, libCCAI_CAP_Declined: 0, libCCAI_CAP_Accepted: 1, libCCAI_CAP_Blocked: 2,
    // As a faction's trigger sees it: the call under the context keys, its answer put there.
    TriggerExecute: handler => {
      const key = name => 'libCCAI_Settings/production-call/' + name, call = Object.fromEntries(['Rule', 'Player', 'Product', 'Unit'].map(name => [name, table.get(key(name))]))
      const answer = handler(table.get(key('Question')), call)
      for (const [name, value] of Object.entries(typeof answer === 'object' && answer ? answer : { Result: answer })) if (value !== undefined) table.set(key(name), value)
    },
  }
}

/** The condition reader of the port with the rules of a faction; `core`: more JavaScript to run with it over `more`. `units`: the structures met so far; `makes`: [owner, 'build' | 'train' | 'attach', product, ability, command]. */
export function portReader(catalog, { units, makes = [], world = {}, core, more }) {
  const forms = new Proxy([], { get: (list, key) => list[key] ?? 0 })
  const names = ['', ...units], known = new Map(names.map((id, type) => [id, type]))
  const typeOf = id => {
    if (!id || !catalog.resolve('Unit', id)) return 0
    if (!known.has(id)) { known.set(id, names.length); names.push(id); s.libCCAI_port_TypeTotal = names.length - 1 }
    return known.get(id)
  }
  const at = makes.map(([owner, kind, product, abil, command = 0]) => ({ owner: known.get(owner), kind: { train: 1, build: 2, attach: 5 }[kind], product: product ? typeOfLater(product) : 0, abil, command }))
  function typeOfLater(id) { if (!known.has(id)) { known.set(id, names.length); names.push(id) } return known.get(id) }
  const first = [], total = []
  for (const type of names.keys()) { const own = at.flatMap((make, m) => make.owner === type ? [m] : []); first.push(own[0] ?? 0); total.push(own.length) }
  const classes = Object.fromEntries([...port.matchAll(/c_classId(\w+)/gu)].map(([name, id]) => [name, id]))
  const s = {
    ...classes, ...catalogNatives(catalog), ...userNatives(catalog), ...worldNatives(world), c_techCountCompleteOnly: 4, c_unitStateUnderConstruction: 1,
    libCCAI_COND_Have: 1, libCCAI_COND_Attached: 2, libCCAI_COND_Upgrade: 3, libCCAI_COND_Behavior: 4, libCCAI_MAKE_Train: 1, libCCAI_MAKE_Build: 2, libCCAI_MAKE_Attach: 5,
    libCCAI_port_TypeName: names, libCCAI_port_TypeTotal: names.length - 1, libCCAI_port_TypeOf: typeOf, libCCAI_port_TypeKnown: type => type > 0 && type < names.length,
    libCCAI_port_TypeIsStructure: type => children(catalog.resolve('Unit', names[type])?.element, 'Attributes').some(row => row.attributes.index === 'Structure' && row.attributes.value === '1'),
    libCCAI_port_TypeFormOf: forms, libCCAI_port_MakeFirst: first, libCCAI_port_MakeTotal: total, libCCAI_port_MakeUsed: at.length,
    libCCAI_port_MakeOwnerOf: at.map(make => make.owner), libCCAI_port_MakeKindOf: at.map(make => make.kind), libCCAI_port_MakeProductOf: at.map(make => make.product),
    libCCAI_port_MakeAbil: at.map(make => make.abil), libCCAI_port_MakeCommand: at.map(make => make.command),
    libCCAI_port_MakeAt: (type, entry) => entry < total[type] ? first[type] + entry : -1, libCCAI_port_UpgradeOf: () => 0, libCCAI_port_ReadMakes: () => {},
    libCCAI_MAKE_Research: 3, libCCAI_port_UnitBy: uid => world.units?.[uid] ?? null, UnitGetType: unit => unit.type,
    UnitTechTreeBehaviorCount: (unit, name) => unit.behaviors?.[name] ?? 0,
    TechTreeBehaviorCount: (_player, name) => world.behaviors?.[name] ?? 0, TechTreeUnitCount: (_player, name) => Object.values(world.units ?? []).filter(unit => unit?.type === name && unit.ready !== false && !unit.dead).length, TechTreeUnitAliasCount: () => 0,
  }
  const source = port + rules
  Object.assign(s, more)
  for (const [, type, name, value] of source.matchAll(/^const (int|fixed|string) (libCCAI_(?:port|PORT|RULE)_\w+) = ([^;]+);/gmu)) s[name] ??= type === 'string' ? JSON.parse(value) : Number(value)
  for (const [, type, name] of source.matchAll(/^(\w+)\[\d+\] (libCCAI_(?:port_(?:Buff|Cond|Morph|Rule|Provide|AddonLanes)|rule_)\w+);/gmu)) s[name] ??= new Proxy([], { get: (list, key) => key in list ? list[key] : typeof key === 'string' && /^\d+$/u.test(key) ? type === 'string' ? '' : type === 'bool' ? false : 0 : undefined })
  for (const [, type, name] of source.matchAll(/^(int|bool|string) (libCCAI_(?:port_(?:Buff|Cond)|rule_)\w+);/gmu)) s[name] ??= type === 'string' ? null : type === 'bool' ? false : 0
  // As ReadMakes registers the shapes of a structure: the one met first is what the others are counted as.
  for (let type = 1; type < names.length; type += 1) for (const row of children(catalog.resolve('Unit', names[type])?.element, 'AbilArray')) {
    const morph = catalog.resolve('Abil', row.attributes.Link)
    if (!morph || (morph.typeId ?? morph.element.name) !== 'CAbilMorph') continue
    for (const info of children(morph.element, 'InfoArray')) {
      const to = typeOf(info.attributes.Unit ?? children(info, 'Unit')[0]?.attributes.value), base = forms[type] || type
      if (to && to !== base && !forms[to]) forms[to] = base
    }
  }
  const parts = [...port.matchAll(/^\w+ libCCAI_port_((?:Buff\w+|CarrierOf|GiverOf|NameIs|TypeByLink|TypeBase|MorphEffect|MorphInfoCount|MorphInfoUnit|WalkStructureMorphs|StructureMorphNext|ProductionInfo|MakeFind|ReadCond\w*|Rule\w+|HalfOf|BehaviorQueues|ReadAddonLanes|AddonLanes|TrainLanes|AttachPending|MakeConds|MakeCond(?:Kind|What|Form|Reach|Alternative\w+)|Cond\w+))\([^;]*\{$/gmu)].map(match => match[1])
  const text = source.replace(/^\w+ libCCAI_port_\w+\([^)]*\);\n/gmu, ''), load = [...rules.matchAll(/^\w+ (libCCAI_rule_\w+)\([^;]*\{$/gmu)].map(match => match[1])
  const api = runInNewContext([...load, ...parts.map(name => 'libCCAI_port_' + name)].map(name => stringFunction(text, name)).join('\n') + (core ?? '') + `\n({ ${parts.map(name => name + ': libCCAI_port_' + name)}, load: libCCAI_rule_Load })`, s)
  return { ...api, s, id: type => names[type] ?? '', type: id => known.get(id) }
}
const stringFunction = (text, name) => galaxyFunction(text.replace(new RegExp(`^string ${name}\\(`, 'mu'), `int ${name}(`), name)
