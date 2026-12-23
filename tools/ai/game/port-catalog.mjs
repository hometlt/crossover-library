// The catalog natives of the game over a resolved catalog ({ resolve(namespace, id) -> { typeId, element } }), and the
// part of the engine port that reads what a recipe asks and who gives it, run as JavaScript. For tests and comparisons
// with local-sources.mjs, which reads the same data for the bench.
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { galaxyFunction } from './galaxy-function.mjs'

const port = readFileSync(new URL('../EnginePortSC2.galaxy', import.meta.url), 'utf8')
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
    ...Object.fromEntries(['Unit', 'Abil', 'Behavior', 'Effect', 'Validator', 'Requirement', 'RequirementNode'].map(name => ['c_gameCatalog' + name, name])),
    CatalogEntryIsValid: (kind, id) => !!catalog.resolve(kind, id), CatalogEntryScope: (kind, id) => [kind, id],
    CatalogEntryClass: (kind, id) => { const found = catalog.resolve(kind, id); return found.typeId ?? found.element.name },
    CatalogFieldExists: ([kind, id], field) => walk(catalog.resolve(kind, id), field) !== undefined,
    CatalogFieldValueCount: (kind, id, field) => { const parts = field.split('.'), key = parts.pop(), found = catalog.resolve(kind, id)
      return children(parts.length ? walk(found, parts.join('.')) : found.element, key).length },
    CatalogFieldValueGet: (kind, id, field) => walk(catalog.resolve(kind, id), field)?.attributes.value ?? '',
  }
}

/** The condition reader of the port. `units`: the structures met so far; `makes`: [owner, 'build' | 'train' | 'attach', product, ability, command]. */
export function portReader(catalog, { units, makes = [], world = {} }) {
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
    ...classes, ...catalogNatives(catalog), c_techCountCompleteOnly: 4, c_unitStateUnderConstruction: 1,
    libCCAI_COND_Have: 1, libCCAI_COND_Attached: 2, libCCAI_COND_Upgrade: 3, libCCAI_COND_Behavior: 4, libCCAI_MAKE_Train: 1, libCCAI_MAKE_Build: 2, libCCAI_MAKE_Attach: 5,
    libCCAI_port_TypeName: names, libCCAI_port_TypeTotal: names.length - 1, libCCAI_port_TypeOf: typeOf, libCCAI_port_TypeKnown: type => type > 0 && type < names.length,
    libCCAI_port_TypeIsStructure: type => children(catalog.resolve('Unit', names[type])?.element, 'Attributes').some(row => row.attributes.index === 'Structure' && row.attributes.value === '1'),
    libCCAI_port_TypeFormOf: forms, libCCAI_port_MakeFirst: first, libCCAI_port_MakeTotal: total, libCCAI_port_MakeUsed: at.length,
    libCCAI_port_MakeOwnerOf: at.map(make => make.owner), libCCAI_port_MakeKindOf: at.map(make => make.kind), libCCAI_port_MakeProductOf: at.map(make => make.product),
    libCCAI_port_MakeAbil: at.map(make => make.abil), libCCAI_port_MakeCommand: at.map(make => make.command),
    libCCAI_port_MakeAt: (type, entry) => entry < total[type] ? first[type] + entry : -1, libCCAI_port_UpgradeOf: () => 0, libCCAI_port_ReadMakes: () => {},
    DataTableValueExists: () => false, DataTableSetInt: () => {}, libCCAI_port_UnitBy: uid => world.units?.[uid] ?? null, UnitGetType: unit => unit.type,
    UnitAddOnChild: () => null, UnitTechTreeBehaviorCount: (unit, name) => unit.behaviors?.[name] ?? 0,
    TechTreeBehaviorCount: (_player, name) => world.behaviors?.[name] ?? 0, TechTreeUnitCount: () => 0, TechTreeUnitAliasCount: () => 0,
  }
  for (const [, , name, value] of port.matchAll(/^const (int|fixed) (libCCAI_(?:port|PORT)_\w+) = (-?[\d.]+);/gmu)) s[name] ??= Number(value)
  for (const [, type, name] of port.matchAll(/^(\w+)\[\d+\] (libCCAI_port_(?:Buff|Cond|Morph)\w+);/gmu)) s[name] ??= new Proxy([], { get: (list, key) => key in list ? list[key] : typeof key === 'string' && /^\d+$/u.test(key) ? type === 'string' ? '' : type === 'bool' ? false : 0 : undefined })
  for (const [, name] of port.matchAll(/^int (libCCAI_port_(?:Buff|Cond)\w+);/gmu)) s[name] ??= 0
  // As ReadMakes registers the shapes of a structure: the one met first is what the others are counted as.
  for (let type = 1; type < names.length; type += 1) for (const row of children(catalog.resolve('Unit', names[type])?.element, 'AbilArray')) {
    const morph = catalog.resolve('Abil', row.attributes.Link)
    if (!morph || (morph.typeId ?? morph.element.name) !== 'CAbilMorph') continue
    for (const info of children(morph.element, 'InfoArray')) {
      const to = typeOf(info.attributes.Unit ?? children(info, 'Unit')[0]?.attributes.value), base = forms[type] || type
      if (to && to !== base && !forms[to]) forms[to] = base
    }
  }
  const parts = [...port.matchAll(/^\w+ libCCAI_port_((?:Buff\w+|CarrierOf|GiverOf|NameIs|TypeByLink|TypeBase|MorphInfoCount|WalkStructureMorphs|StructureMorphNext|ProductionInfo|MakeFind|ReadCond\w*|MakeConds|MakeCond(?:Kind|What|Form|Reach)|CondLeafMet|CondMet))\([^;]*\{$/gmu)].map(match => match[1])
  const text = port.replace(/^\w+ libCCAI_port_\w+\([^)]*\);\n/gmu, '')
  const api = runInNewContext(parts.map(name => stringFunction(text, 'libCCAI_port_' + name)).join('\n') + `\n({ ${parts.map(name => name + ': libCCAI_port_' + name)} })`, s)
  return { ...api, s, id: type => names[type] ?? '', type: id => known.get(id) }
}
const stringFunction = (text, name) => galaxyFunction(text.replace(new RegExp(`^string ${name}\\(`, 'mu'), `int ${name}(`), name)
