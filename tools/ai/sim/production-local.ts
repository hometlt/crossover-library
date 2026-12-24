// What a recipe asks of its own maker beside an add-on (production-addons.ts): the maker's own shape and behaviours it
// has to carry. A faction without such recipes keeps its bench source as it is, to the byte.
import assert from 'node:assert/strict'
import type { CatalogFacts, Make } from './catalog-facts.ts'
import { before, edit } from './production-lanes.ts'

/** The alternate of a recipe gate says what the gate asks of the maker: an add-on, its shape, or behaviour n (BUFF - n). */
export const ATTACHED = -1, SHAPE = -2, BUFF = -3

const builds = (facts: CatalogFacts, maker: number) => facts.types[maker]!.makes.flatMap(make =>
  make.kind === 'build' && make.placement !== 'attach' && (!make.requires || make.technology?.units !== undefined) ? [make.product] : [])

/** The givers of a behaviour the bench can play. What the data ties to another condition or to an ability is left out. */
export function buffGivers(facts: CatalogFacts, buff: string) {
  const rows = (facts.local?.sources[buff] ?? []).filter(row => !row.conditional)
  const typeOf = (id: string) => facts.types.findIndex(type => type.id === id)
  const own = new Set(rows.map(row => row.unit))
  return {
    areas: rows.flatMap(({ unit, via, radius }) => via === 'area' && radius! > 0 ? [{ type: typeOf(unit), radius: radius! }] : []),
    // The effect hangs on the whole build ability; of its products, the ones that hold the behaviour themselves give it.
    built: rows.filter(row => row.via === 'build').flatMap(({ unit, products = [] }) => {
      const giving = products.some(id => own.has(id)) ? products.filter(id => own.has(id)) : products
      return giving.map(id => ({ maker: typeOf(unit), product: typeOf(id) }))
    }).filter(({ maker, product }) => maker > 0 && product > 0 && builds(facts, maker).includes(product)),
    carriers: rows.flatMap(({ unit, via }) => via === 'self' ? [typeOf(unit)] : []),
  }
}

/** The structure to get for a behaviour at this maker: its own shape, what it builds itself, else what somebody builds. */
export function giverOf(facts: CatalogFacts, maker: number, buff: string) {
  const { areas, built, carriers } = buffGivers(facts, buff)
  const made = new Set(facts.types.flatMap((_, at) => builds(facts, at)))
  const others = [...areas.map(row => row.type), ...carriers]
  return carriers.find(type => type === maker) ?? built.find(row => row.maker === maker)?.product ??
    others.find(type => made.has(type)) ?? others[0]
}

const asked = (facts: CatalogFacts) => facts.types.flatMap(type => type.makes.flatMap(make => make.technology?.atMaker ?? []))
const buffsOf = (facts: CatalogFacts) => [...new Set(asked(facts).flatMap(({ buffs = [] }) => buffs))].sort()

/** The gates of a recipe at its own maker as [type to get, alternate]; undefined when a behaviour has no giver. */
export function localGates(facts: CatalogFacts, maker: number, make: Make): [number, number][] | undefined {
  const need = make.technology?.atMaker
  if (!need) return []
  const all = buffsOf(facts)
  const buffs = (need.buffs ?? []).map(buff => [giverOf(facts, maker, buff), BUFF - all.indexOf(buff)] as const)
  if (buffs.some(([giver]) => giver === undefined)) return
  return [...need.attached.map(type => [type, ATTACHED] as [number, number]),
    ...(need.shape === undefined ? [] : [[need.shape, SHAPE] as [number, number]]), ...buffs as [number, number][]]
}

/** The structures that recipes ask for at their makers and that may have to come from another structure's change. */
export function localGoals(facts: CatalogFacts) {
  return new Set(facts.types.flatMap((type, maker) => type.makes.flatMap(make =>
    (localGates(facts, maker, make) ?? []).flatMap(([goal, kind]) => kind !== ATTACHED && goal !== maker ? [goal] : []))))
}

export function localPort(source: string, facts: CatalogFacts, buffText: () => string) {
  const buffs = buffsOf(facts)
  if (!buffs.length && asked(facts).every(({ shape }) => shape === undefined)) return source
  source = source.replaceAll('\r\n', '\n')
  const line = '    for (u = 0;', kind = 'if (SimEco_TechForm(type, entry, index, false) < 0)'
  source = edit(source, 'libCCAI_port_CondMet', line, `    if (other == ${SHAPE} && uid >= 0) { return SimEco_Type[uid] == need; }\n` + line)
  if (!buffs.length) return source
  source = edit(source, 'libCCAI_port_CondMet', line, `    if (other <= ${BUFF}) { return uid >= 0 && SimBuff_Has(uid, 0 - ${-BUFF} - other); }\n` + line)
  source = edit(source, 'libCCAI_port_MakeCondKind', kind, `if (SimEco_TechForm(type, entry, index, true) <= ${BUFF}) { return libCCAI_COND_Behavior; } ` + kind)
  source = edit(source, 'libCCAI_port_MakeCondReach', 'return 0.0;',
    `if (SimEco_TechForm(type, entry, index, true) > ${BUFF}) { return 0.0; } return SimBuff_Radius(0 - ${-BUFF} - SimEco_TechForm(type, entry, index, true), libCCAI_port_MakeCondForm(type, entry, index));`)
  source = before(source, 'libCCAI_port_MakeCondReach', 'fixed SimBuff_Radius(int buff, int type);\n')
  const rows = buffs.map(buff => buffGivers(facts, buff))
  const lines: Record<string, string[]> = {
    AREAS: rows.flatMap(({ areas }, at) => areas.map(({ type, radius }) => `if (buff == ${at} && type == ${type}) { return ${radius.toFixed(4)}; }`)),
    PRODUCTS: rows.flatMap(({ built }, at) => built.map(({ maker, product }) => `if (buff == ${at} && maker == ${maker} && product == ${product}) { return true; }`)),
    CARRIERS: rows.flatMap(({ carriers }, at) => carriers.map(type => `if (buff == ${at} && type == ${type}) { return true; }`)),
  }
  let text = buffText().replaceAll('\r\n', '\n')
  for (const [name, body] of Object.entries(lines)) {
    const mark = `// INSERT ${name}\n`
    assert.equal(text.split(mark).length, 2, 'Missing place for ' + name)
    text = text.replace(mark, () => body.map(row => '    ' + row + '\n').join(''))
  }
  return before(source, 'libCCAI_port_CondMet', text)
}
