// Parallel training lanes for the bench. A faction without a structure that has more than one keeps its source as it is,
// to the byte; for the others the functions that read or advance the queue of SimEconomy take the lanes of
// SimLanes.galaxy into account.
import assert from 'node:assert/strict'
import type { CatalogFacts } from './catalog-facts.ts'

/** Lanes beyond the first one (three at most), by type index, for the structures that have any. */
export function extraLanes(facts: CatalogFacts): [type: number, lanes: number][] {
  return facts.types.flatMap(({ structure, lanes = 1 }, type) => structure && lanes > 1 ? [[type, Math.min(lanes, 4) - 1] as [number, number]] : [])
}

/** Lanes an add-on can open at a structure. */
const opened = (facts: CatalogFacts) => facts.types.some((type, maker) => type.makes.some(({ kind, placement, product }) =>
  kind === 'build' && placement === 'attach' && !!facts.types[product]?.addOn?.lanes?.[facts.types[maker]!.id]))
/** The bench of this faction needs the records of parallel lanes. */
export const hasLanes = (facts: CatalogFacts) => extraLanes(facts).length > 0 || opened(facts)

const bodyOf = (name: string) => new RegExp(`^\\w+ ${name}\\([^\\n]*\\) \\{(?:[^\\n]*\\}$|[\\s\\S]*?^\\}$)`, 'mu')

export function edit(source: string, name: string, from: string | RegExp, to: string, optional = false) {
  const found = bodyOf(name).exec(source)
  if (!found && optional) return source
  assert.ok(found, 'Missing bench function ' + name)
  const parts = found[0].split(from)
  assert.equal(parts.length, 2, 'The queue is read differently in ' + name)
  return source.slice(0, found.index) + parts.join(to) + source.slice(found.index + found[0].length)
}
export function before(source: string, name: string, text: string) {
  const at = bodyOf(name).exec(source)?.index
  assert.ok(at !== undefined, 'Missing bench function ' + name)
  return source.slice(0, at) + text + '\n' + source.slice(at)
}
export const section = (source: string, name: string) => {
  const found = new RegExp(`^// BEGIN ${name}\\n([\\s\\S]*?)^// END ${name}\\n`, 'mu').exec(source)
  assert.ok(found, 'Missing section ' + name)
  return [found[1]!, source.replace(found[0], '')] as const
}

export function lanesPort(source: string, access: string, facts: CatalogFacts, lanes: () => string) {
  const extra = extraLanes(facts)
  if (!hasLanes(facts)) return { source, access }
  source = source.replaceAll('\r\n', '\n')
  access = access.replaceAll('\r\n', '\n')
  const total = 'SimEco_Queue[uid] + SimLane_Busy(uid)'
  const [orders, withoutOrders] = section(lanes().replaceAll('\r\n', '\n'), 'lane orders')
  const [steps, records] = section(withoutOrders, 'lane steps')
  assert.ok(records.includes('// INSERT LANE FACTS'))

  source = edit(source, 'libCCAI_port_UnitIdle', 'SimEco_Queue[uid] == 0', total + ' == 0')
  source = edit(source, 'libCCAI_port_UnitQueue', 'return SimEco_Queue[uid];', `return ${total};`)
  source = edit(source, 'libCCAI_port_UnitBusy', 'SimEco_Queue[uid] > 0', total + ' > 0')
  source = edit(source, 'libCCAI_port_TrainLanes', 'return 1;', 'return 1 + SimLane_Extra(uid);')
  source = edit(source, 'libCCAI_port_IncompleteUnitCount', 'return count;', 'return count + SimLane_Units(player, type);')
  source = edit(source, 'libCCAI_port_UnitMaking', 'return 0;', 'return SimLane_Making(uid);')
  source = edit(source, 'libCCAI_port_TrainHas', 'libCCAI_port_UnitMaking(uid) == type', 'libCCAI_port_UnitMaking(uid) == type || SimLane_Has(uid, type)')
  source = edit(source, 'libCCAI_port_UnitRemaining', 'return 0;', 'return SimLane_Remaining(uid);')
  source = edit(source, 'libCCAI_port_SupplyUsed', 'return used;', 'return used + SimLane_Food(player);')
  source = edit(source, 'libCCAI_port_TrainOpen', 'return libCCAI_port_UnitIdle(uid)', 'return SimLane_Open(uid) || libCCAI_port_UnitIdle(uid)')
  // What changes or leaves the structure needs every lane empty.
  source = edit(source, 'SimEco_BeginDeploy', 'SimEco_Queue[uid] > 0', total + ' > 0')
  source = edit(source, 'Sim_EcoYardTrain', 'SimEco_Queue[uid] != 0', total + ' != 0', true)
  source = edit(source, 'SimYard_Prepare', 'SimEco_Queue[uid] > 0', total + ' > 0', true)
  // Every production cap counts what the lanes hold (runtime-map.ts writes one count per cap, in this order).
  for (const [i, { types }] of (source.includes('SimProd_UnderCap(') ? facts.productionCaps ?? [] : []).entries()) {
    const parts = source.split('count = quantity;')
    assert.equal(parts.length, facts.productionCaps!.length - i + 1, 'Production caps are counted differently')
    source = parts[0] + 'count = quantity ' + types.map(type => `+ SimLane_Units(player, ${type})`).join(' ') + ';' + parts.slice(1).join('count = quantity;')
  }

  // The step of the first lane becomes a function, so that every lane is advanced by the same code.
  const step = /^ {8}if \(SimEco_Queue\[u\] > 0\) \{\n {12}SimEco_QueueTimer\[u\] = [\s\S]*?^ {8}\}\n/mu.exec(source)
  assert.ok(step && step[0].split('continue;').length === 3, 'The queue advances differently')
  source = source.replace(step[0], () => '        if (!SimLane_Steps(u, type, loops)) { continue; }\n')
  source = before(source, 'SimEco_Tick', 'bool SimLane_Front(int u, int type, int loops) {\n    int batch;\n' +
    step[0].replaceAll('continue;', 'return false;').replace(/^ {4}/gmu, '') + '    return true;\n}\n' + steps)
  source = edit(source, 'libCCAI_port_OrderTrainRecipe', 'bool libCCAI_port_OrderTrainRecipe(', 'bool SimLane_Order(')
  source = before(source, 'libCCAI_port_OrderTrain', orders)
  // One order per structure and step: the measurement keeps one receipt (SimProd_Order) for each.
  const helpers = records.replace('// INSERT LANE FACTS', extra.map(([type, count]) => `    if (type == ${type}) { return ${count}; }`).join('\n'))
    .replace('return SimLane_Own(SimEco_Type[uid]); }', opened(facts) ? `
    int count;
    count = SimLane_Own(SimEco_Type[uid]) + SimAdd_Lanes(uid);
    if (count > 3) { return 3; }
    return count;
}` : 'return SimLane_Own(SimEco_Type[uid]); }')
    .replace('return used > 0 &&', source.includes('SimProd_Order[uid] = ') ? 'return SimProd_Order[uid] / 256 != SimEco_Loop + 1 && used > 0 &&' : 'return used > 0 &&')
  source = before(source, 'libCCAI_port_UnitIdle', (opened(facts) ? 'int SimAdd_Lanes(int uid);\n' : '') + helpers)

  access = edit(access, 'Sim_EcoTechUnit', 'return SimEco_Parent[uid]; }', 'return SimEco_Parent[uid]; }\n    if (field == 2) { return SimLane_Making(uid); }')
  access = edit(access, 'Sim_ProductionRead', 'if (field == 3) { return SimEco_Queue[uid]; }', `if (field == 3) { return ${total}; }
    // By lane record: the product and the units paid for. By structure: orders beyond the first lane.
    if (field == 56) { return SimLane_Type[uid]; }
    if (field == 57) { if (SimLane_At[uid] == 0 || SimEco_Owner[SimLane_At[uid] - 1] < 0) { return 0; } return SimLane_Queue[uid] * SimLane_Batch[uid]; }
    if (field == 58) { return SimLane_Busy(uid); }`, true)
  return { source, access }
}
