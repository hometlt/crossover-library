// A small world for tests of the bench: the real economy, technology and queue code composed for given facts, with the
// add-ons, local conditions and lanes over it, run as JavaScript.
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { galaxyFunction } from '../game/galaxy-function.mjs'
import { addonsPort } from './production-addons.ts'
import { lanesPort } from './production-lanes.ts'
import { localPort } from './production-local.ts'

export const read = name => readFileSync(new URL(name, import.meta.url), 'utf8').replaceAll('\r\n', '\n')
const technology = read('SimTechnology.galaxy')
export const access = technology.slice(technology.indexOf('// Exercise a requested')) + '\n' + read('ProductionAccess.galaxy')
// As runtime-map.ts puts the recipe conditions into the economy.
export const economy = read('SimEconomy.galaxy').replace(/^\/\/ BEGIN quiet recipe checks[\s\S]*?^\/\/ END quiet recipe checks$/mu,
  () => technology.slice(0, technology.indexOf('// Exercise a requested')))
  .replace('return libCCAI_COND_Have; }', 'if (SimEco_TechForm(type, entry, index, false) < 0) { return libCCAI_COND_Upgrade; } return libCCAI_COND_Have; }')

export const compose = facts => lanesPort(localPort(addonsPort(economy, facts, () => read('SimAddons.galaxy')), facts, () => read('SimBuffs.galaxy')),
  access, facts, () => read('SimLanes.galaxy')).source

/** `units`: [type, x, y] standing at the start; `gates`: [maker, entry, type, alternate]. */
export function benchWorld({ facts, units, gates, stock = 10000 }) {
  const ported = compose(facts), born = []
  const zero = () => Array(64).fill(0)
  const fill = values => Object.assign(zero(), values)
  const s = {
    libCCAI_MAKE_Train: 1, libCCAI_MAKE_Build: 2, libCCAI_MAKE_Attach: 5, libCCAI_COND_Have: 1, libCCAI_COND_Attached: 2, libCCAI_COND_Upgrade: 3, libCCAI_COND_Behavior: 4,
    SimEco_ACT_Idle: 0, SimEco_ACT_Building: 5, SimEco_ACT_Deploying: 6, SimEco_Loops: 16, SimEco_Loop: 0, SimEco_UnitLimit: 64, SimLane_Room: 64, SimLane_Total: 0, SimAdd_Room: 64, SimAdd_Total: 0, SimEco_TechGateCount: 0,
    SimEco_UnitTotal: units.length, SimEco_Owner: fill(units.map(() => 1)), SimEco_Type: fill(units.map(([type]) => type)), SimEco_Ready: fill(units.map(() => true)),
    SimEco_X: fill(units.map(([, x]) => x)), SimEco_Y: fill(units.map(([, , y]) => y)), SimEco_Parent: fill(units.map(() => -1)),
    SimEco_BatchSize: Array(64).fill(1), SimEco_Stock: [0, 0, stock, stock], SimYard_TrainedBy: zero(), SimEco_TechRecipe: Array(512).fill(0), SimEco_TechUnit: Array(512).fill(0), SimEco_TechAlternate: Array(512).fill(0),
    Sim_SPAWN_Product: 0, Sim_SpawnFact: () => 0, libCCAI_port_Passable: x => x < 60, libCCAI_port_TypeDropOff: () => false,
    libCCAI_port_TypeFood: type => facts.types[type].structure ? 0 : -1, libCCAI_port_TypeCost: (type, kind) => kind ? 25 : facts.types[type].addOn ? 60 : 50, libCCAI_port_SupplyCap: () => 200,
    libCCAI_port_MakeConsumes: () => false, libCCAI_port_MakeRequires: (type, entry) => gates.some(([maker, at]) => maker === type && at === entry),
    libCCAI_port_Distance: (ax, ay, bx, by) => Math.hypot(ax - bx, ay - by),
    libCCAI_port_MakeKind: (type, entry) => { const make = facts.types[type].makes[entry]; return !make ? 0 : make.kind === 'train' ? 1 : make.placement === 'attach' ? 5 : 2 },
    libCCAI_port_MakeProduct: (type, entry) => facts.types[type].makes[entry]?.product ?? 0, libCCAI_port_TypeMakes: type => facts.types[type].makes.length,
    libCCAI_port_MakeTime: () => 25, Sim_TrainLoops: () => 320,
    SimEco_Spawn: (owner, type, x, y, ready, parent) => {
      const u = s.SimEco_UnitTotal++
      for (const [name, value] of Object.entries({ Owner: owner, Type: type, X: x, Y: y, Ready: ready, Parent: parent, Act: 0, Timer: 0, Queue: 0, BatchSize: 1 })) s['SimEco_' + name][u] = value
      if (ready) born.push([s.SimEco_Loop, type])
      return u
    },
  }
  for (const [, name] of ported.matchAll(/^(?:int|fixed|bool)\[\d+\] (Sim(?:Eco|Lane|Add)_\w+);$/gmu)) s[name] ??= zero()
  const wanted = /^(?:SimLane_\w+|SimAdd_\w+|SimBuff_\w+|SimEco_(?:QueueRecipe|TechForm|RecipeUnlocked|Tick)|Sim_EcoTechGate|libCCAI_port_(?:UnitIdle|UnitQueue|TrainLanes|IncompleteUnitCount|SupplyUsed|TrainOpen|OrderTrainRecipe|OrderAttachRecipe|MakeFind|MakeConds|MakeCondForm|MakeCondKind|MakeCondWhat|CondMet|UpgradeDone|AddonLanes|UnitHasAddon|AttachPending|AttachRoom|AttachZone))$/u
  const names = [...ported.matchAll(/^(?:bool|int|void|fixed) (\w+)\([^\n]*\{/gmu)].map(match => match[1]).filter(name => wanted.test(name))
  const text = ported.replace(/^((?:bool|int|void|fixed) \w+\([^\n]*\) \{) (.*) \}$/gmu, '$1\n    $2\n}').replace(/^\w+ \w+\([^\n]*\);$/gmu, '')
  const api = runInNewContext(names.map(name => galaxyFunction(text, name)).join('\n') + `\n({ ${names} })`, s)
  const port = Object.fromEntries(names.filter(name => name.startsWith('libCCAI_port_')).map(name => [name.slice(13), api[name]]))
  for (const gate of gates) api.Sim_EcoTechGate(...gate)
  return { s, born, ...port, run: loops => { for (let i = 0; i < loops; i += 8) api.SimEco_Tick(8) },
    train: (entry, uid = 0) => port.OrderTrainRecipe(uid, facts.types[units[0][0]].makes[entry].product, units[0][0], entry),
    attach: (entry, uid = 0) => port.OrderAttachRecipe(uid, facts.types[units[0][0]].makes[entry].product, units[0][0], entry) }
}
