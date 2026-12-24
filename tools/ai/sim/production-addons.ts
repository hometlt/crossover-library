// Add-ons for the bench. A faction whose structures build none keeps its source as it is, to the byte; for the others
// the attachment functions of SimEconomy give way to SimAddons.galaxy, filled in from the catalog facts.
import assert from 'node:assert/strict'
import type { CatalogFacts, Make } from './catalog-facts.ts'
import { before, edit, section } from './production-lanes.ts'

/** The recipe of an add-on that the data ties to this very maker. */
export const isAttach = (facts: CatalogFacts, maker: number, make: Make) =>
  make.kind === 'build' && make.placement === 'attach' && !!facts.types[make.product]?.addOn?.parents.includes(facts.types[maker]!.id)

/** Every add-on a structure builds, with the place it takes there: add-ons at one offset share a place. */
export function attachments(facts: CatalogFacts) {
  return facts.types.flatMap((type, maker) => {
    const places: string[] = []
    return type.makes.flatMap((make, entry) => {
      if (!isAttach(facts, maker, make)) return []
      const { slot = '0,0', lanes } = facts.types[make.product]!.addOn!
      if (!places.includes(slot)) places.push(slot)
      const at = slot.split(',').map(Number)
      assert.ok(at.length === 2 && at.every(Number.isFinite), 'Unreadable place of an add-on: ' + slot)
      assert.ok(places.length <= 4, 'More than four places for add-ons at ' + type.id)
      return [{ maker, entry, addOn: make.product, place: places.indexOf(slot), x: at[0]!, y: at[1]!, lanes: lanes?.[type.id] ?? 0 }]
    })
  })
}

const number = (value: number) => (value < 0 ? '0.0 - ' : '') + Math.abs(value).toFixed(4)

export function addonsPort(source: string, facts: CatalogFacts, addons: () => string) {
  const rows = attachments(facts)
  if (!rows.length) return source
  source = source.replaceAll('\r\n', '\n')
  const [order, helpers] = section(addons().replaceAll('\r\n', '\n'), 'attach order')
  const zones = new Map(rows.map(row => [row.maker + ':' + row.place, row]))
  const fill = (text: string, name: string, lines: string[]) => {
    const mark = `// INSERT ${name}\n`
    assert.equal(text.split(mark).length, 2, 'Missing place for ' + name)
    return text.replace(mark, () => lines.map(line => '    ' + line + '\n').join(''))
  }
  let text = fill(helpers, 'PLACES', rows.map(r => `if (type == ${r.maker} && addon == ${r.addOn}) { return ${r.place}; }`))
  text = fill(text, 'LANES', rows.filter(r => r.lanes).map(r => `if (type == ${r.maker} && addon == ${r.addOn}) { return ${r.lanes}; }`))
  text = fill(text, 'ZONES', [...zones.values()].flatMap(r => [r.x, r.y, 1].map((value, at) =>
    `if (type == ${r.maker} && what == ${r.place * 4 + at}) { return ${number(value)}; }`)))

  for (const [name, parameters, body] of [['int libCCAI_port_AddonLanes', 'int type, int addon', 'return 0;'],
    ['bool libCCAI_port_UnitHasAddon', 'int uid', 'return false;'],
    ['int libCCAI_port_UnitAddon', 'int uid, int slot', 'return 0;'],
    ['bool libCCAI_port_AttachPending', 'int uid, int type, int entry, int index', 'return false;'],
    ['bool libCCAI_port_AttachRoom', 'int player, int type, fixed x, fixed y', 'return true;'],
    ['fixed libCCAI_port_AttachZone', 'int type, int what', 'return 0.0;']]) {
    const line = `${name}(${parameters}) { ${body} }\n`
    assert.equal(source.split(line).length, 2, 'The bench answers differently in ' + name)
    source = source.replace(line, '')
  }
  const refused = 'bool libCCAI_port_OrderAttachRecipe(int uid, int type, int maker, int entry) { return false; }\n'
  assert.equal(source.split(refused).length, 2, 'The bench orders add-ons already')
  source = source.replace(refused, () => text + order)

  // A condition whose alternate is -1 asks for an add-on of the maker itself.
  source = edit(source, 'libCCAI_port_MakeCondKind', 'if (SimEco_TechForm(type, entry, index, false) < 0)',
    'if (SimEco_TechForm(type, entry, index, true) == -1) { return libCCAI_COND_Attached; } if (SimEco_TechForm(type, entry, index, false) < 0)')
  source = edit(source, 'libCCAI_port_CondMet', '    for (u = 0;', '    if (other == -1) { return uid >= 0 && SimAdd_Has(uid, need, true); }\n    for (u = 0;')
  source = before(source, 'libCCAI_port_CondMet', 'bool SimAdd_Has(int uid, int type, bool ready);')
  source = edit(source, 'SimEco_QueueRecipe', 'if (owner < 0 ||', 'if (owner < 0 || SimEco_Act[uid] == SimEco_ACT_Building ||')
  // A structure whose add-on was lost while going up is free again.
  source = edit(source, 'SimEco_Tick', 'if (SimEco_Ready[SimEco_Building[u]])', 'if (SimEco_Ready[SimEco_Building[u]] || SimEco_Owner[SimEco_Building[u]] < 0)')
  return source
}
