// Offline regression for structure morph orders and add-on reservations. Use the Multiverse Runtime kernel selected by
// MULTIVERSE_KERNEL_WASM (or the normal runtime artifact path). The fixture stubs the SC2 port.
// The planner function is compiled from Army.galaxy on every run.

import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { MODKIT_ROOT, modkit } from '../workspace.mjs'
import type { CatalogFacts, MorphGateNode } from './catalog-facts.ts'
import { catalogueMorphs, catalogueRoute, completeUnitGate, morphPrice, type Morph } from './morph-catalog.mts'
import { selectAirRaces } from './air-raid-outcome.mts'
const {captureGalaxyRuntimeSources} = await import(modkit('modkit-extensions-blizzard/starcraft2/modules/galaxy/services/runtime/boolean-projection.ts'))
const {prepareAuthoredGalaxyProgram} = await import(modkit('modkit-extensions-blizzard/starcraft2/modules/runtime/services/galaxy-authored-profile.ts'))
const {compileLuau} = await import(modkit('multiverse/runtime/compiler/index.ts'))
const {SIGNED32_ARITHMETIC_LUAU_SOURCE} = await import(modkit('multiverse/runtime/compiler/signed-integer.ts'))
const {encodeUvb} = await import(modkit('multiverse/specs/tools/uvb-binary.mjs'))
const {verifiedScalarComposition} = await import(modkit('multiverse/runtime/test/verified-composition.ts'))
const {compileVerifiedScalarBindings} = await import(modkit('multiverse/runtime/host/bindings.ts'))
const {KernelBridge} = await import(modkit('multiverse/runtime/host/kernel.ts'))
const {runtimeArtifactPaths} = await import(modkit('multiverse/runtime/tools/kernel-artifacts.ts'))

const original = readFileSync(new URL('../Army.galaxy', import.meta.url), 'utf8').replaceAll('\r\n','\n')
const port = readFileSync(new URL('../EnginePortSC2.galaxy', import.meta.url), 'utf8').replaceAll('\r\n', '\n')
const take = (text: string, name: string) => {
  const expression = new RegExp(`^(?:bool|int|string) ${name}\\([^\\n]*\\) \\{[\\s\\S]+?^\\}`, 'mu')
  const routine = expression.exec(text)?.[0]
  assert.ok(routine, 'Missing morph routine: ' + name)
  return routine
}
const source = ['TechCan', 'ArmyNeedsAddon', 'TechIssueStructureMorph', 'TechStructureMorphGoalAt', 'TechStructureMorphGoal', 'TechStructureMorph']
  .map(name => take(original, 'libCCAI_gf_' + name)).join('\n')
const catalogSource = ['MorphAbility', 'MorphCost', 'WalkStructureMorphs', 'MorphMissingUnit', 'StructureMorphGate']
  .map(name => take(port, 'libCCAI_port_' + name)).join('\n')
  // The fixture uses numeric handles for catalog names and field paths. The traversal and decisions stay in Galaxy.
  .replace(/\bstring\b/gu, 'int')
  .replace(/libCCAI_port_TypeName\[(\w+)\]/gu, '$1')
  .replace(/"AbilArray\[" \+ IntToString\((\w+)\) \+ "\]\.Link"/gu, '200 + $1')
  .replace(/"InfoArray\[" \+ IntToString\(\w+\) \+ "\]\.Unit"/gu, '300')
  .replace(/"OperandArray\[" \+ IntToString\((\w+)\) \+ "\]"/gu, '100 + $1')
  .replaceAll('"CmdButtonArray[Execute].Requirements"', '1')
  .replaceAll('"NodeArray[Use].Link"', '2').replaceAll('"OperandArray"', '3').replaceAll('"Count.State"', '4')
  .replaceAll('"Count.Link"', '5').replaceAll('"Count.Unlock"', '6').replaceAll('"AbilArray"', '7')
  .replaceAll('"Cost.Resource[Minerals]"', '8').replaceAll('"Cost.Resource[Vespene]"', '9')
  .replaceAll('"Flags[IgnoreUnitCost]"', '10')
  .replaceAll('"CompleteOnly"', '1').replaceAll('""', '0').replaceAll(' == null', ' == 0').replaceAll(' != null', ' != 0')
  .replaceAll('libCCAI_port_StructureMorphGate', 'sim_CatalogMorphGate')
assert.ok(!catalogSource.includes('"'), 'Unmapped catalog string in the Galaxy port')
const fixture = readFileSync(new URL('./SimTechMorph.galaxy', import.meta.url), 'utf8')
const text = fixture.replace('// INSERT ROUTINE', source).replace('// INSERT CATALOG ROUTINES', catalogSource)
const captured = captureGalaxyRuntimeSources([{fileName:'morph.galaxy',includeNames:['morph'],text}],{root:'morph.galaxy',prelude:[]})
if(captured.state!=='admitted') throw new Error(JSON.stringify(captured))
const program=prepareAuthoredGalaxyProgram({captured:captured.value,namespace:'ai.morph.probe',
    integerLibrary:SIGNED32_ARITHMETIC_LUAU_SOURCE,typeOwner:{packageId:'sample/world',path:'pure.uvb'}})
if(program.state!=='prepared') throw new Error(JSON.stringify(program.refusals))
const module=compileLuau(program.luau,{...program.compile,file:'morph.luau'})
const registry=JSON.parse(readFileSync(`${MODKIT_ROOT}/multiverse/specs/runtime/intrinsics.v1.json`,'utf8'))
const {receipt}=await verifiedScalarComposition(true,false,{bytes:encodeUvb(module),requires:module.requires.intrinsics,registry,granted:['read','mutate','control']},true,program.scenario)
const binding=await compileVerifiedScalarBindings(receipt,{playerAddresses:['sample/player/one']})
const kernel=await KernelBridge.instantiate(new Uint8Array(readFileSync(fileURLToPath(runtimeArtifactPaths().wasm))))
kernel.initialize(binding.bytes,7n,{entities:16,events:64,streams:10,snapshotBytes:1<<20,ticksPerCall:1000n})
const call = (name: string, ...args: (number | boolean)[]) => {
  const values = args.map(value => typeof value === 'number' ? BigInt(value) : value)
  return kernel.execute(program.entrypoint('sim_' + name), values, 2_000_000)
}
const integer = (name: string) => Number(call(name))
try {
  assert.equal(integer('Request'),0)
  call('SetUnit',0,1,false)
  call('SetUnfinished',0,true)
  assert.equal(integer('Request'),-1)
  assert.equal(integer('Hold'),0)
  call('SetUnfinished',0,false)
  call('Gate',2,4)
  assert.equal(integer('Request'),4)
  assert.equal(integer('Orders'),0)
  call('Gate',2,0)
  assert.equal(integer('Request'),-1)
  assert.equal(integer('Want'),150100)
  call('Resources',150,199)
  call('ReserveGas',100)
  assert.equal(integer('Request'),-1)
  assert.equal(integer('Orders'),0,'a morph must wait while a build owns the gas')
  call('ReserveGas',0)
  call('Resources',2000,2000)
  call('SetRefused',true)
  assert.equal(integer('Request'),0)
  assert.equal(integer('Accepted'),0)
  assert.equal(integer('Rejected'),1)
  call('Clock',3)
  assert.equal(integer('Request'),0)
  assert.equal(integer('Orders'),1)
  call('Clock',5)
  call('SetRefused',false)
  assert.equal(integer('Request'),-1)
  assert.equal(integer('LastOrder'),2)
  assert.equal(integer('Accepted'),1)
  assert.equal(integer('Hold'),1)
  call('SetUnit',1,2,true)
  call('SetUnfinished',1,true)
  call('Clock',10)
  assert.equal(integer('Request'),-1)
  assert.equal(integer('Orders'),2)
  assert.equal(integer('Hold'),0)
  call('SetUnfinished',1,false)
  assert.equal(integer('Request'),-1)
  assert.equal(integer('Orders'),2)
  assert.equal(integer('Hold'),2)
  call('SetUnit',1,2,false)
  assert.equal(integer('Request'),-1)
  assert.equal(integer('LastOrder'),13)
  assert.equal(integer('Accepted'),2)
  call('SetUnit',1,3,false)
  call('Clock',15)
  assert.equal(integer('Request'),-1)
  assert.equal(integer('Orders'),3)
  call('SetUnit',1,1,false)
  call('SetUnit',2,1,true)
  call('RefuseUnit',0)
  call('Clock',20)
  assert.equal(integer('Request'),-1)
  assert.equal(integer('LastOrder'),12)
  assert.equal(integer('Hold'),2)
  assert.equal(integer('Accepted'),3)
  assert.equal(integer('Rejected'),2)
  assert.equal(integer('Orders'),5)
  assert.equal(integer('Request'),-1)
  assert.equal(integer('Orders'),5)
  assert.equal(call('NeedsAddon',false,true,true,true),true)
  assert.equal(call('NeedsAddon',true,true,true,true),false)
  assert.equal(call('NeedsAddon',true,false,true,true),false)
  assert.equal(call('NeedsAddon',false,false,true,true),false)
  assert.equal(call('NeedsAddon',false,true,false,true),false)
  assert.equal(call('NeedsAddon',false,true,true,false),false)
  call('SetUnit', 0, 0, false)
  call('SetUnit', 1, 2, false)
  call('Clock', 25)
  const beforeLocal = integer('Orders')
  assert.equal(integer('RequestLocal'), 0, 'leave an eligible building outside the defended base alone')
  assert.equal(integer('Orders'), beforeLocal)
  call('SetUnit', 0, 2, false)
  assert.equal(integer('RequestLocal'), 0, 'a local refusal cannot fall back to a distant building')
  assert.equal(integer('Orders'), beforeLocal + 1)
  call('RefuseUnit', -1)
  call('Clock', 30)
  assert.equal(integer('RequestLocal'), -1)
  assert.equal(integer('LastOrder'), 3, 'order the upgrade on the local building')
  call('LoadCatalog', 3)
  call('CatalogType', 1, true, 400, 50)
  call('CatalogType', 2, true, 600, 250)
  call('CatalogRecipe', 1, 2, 0, true, 25, 0)
  call('ResetCatalogProbe', 1)
  call('Resources', 24, 0)
  assert.equal(Number(call('RequestGoal', 2)), -1)
  assert.equal(integer('Orders'), 0, 'A morph with an explicit fee still needs the fee')
  call('Resources', 25, 0)
  assert.equal(Number(call('RequestGoal', 2)), -1)
  assert.equal(integer('Accepted'), 1, 'IgnoreUnitCost admits the order with only the ability fee')
  assert.equal(integer('MineralsLeft'), 0)
  console.log('Galaxy planner executed: morphs, per-producer holds and add-on reservation prerequisites passed')
  const [input, output, ...flags] = process.argv.slice(2)
  if (input) {
    assert.ok(output && flags.every(flag => flag.startsWith('--race=')),
      'Usage: runtime-tech-morph.mts [BATTLE-FACTS.json REPORT.json [--race=ID ...]]')
    const bytes = readFileSync(input)
    const catalogue = JSON.parse(bytes.toString())
    assert.ok(catalogue.$catalog?.battleFixtures && catalogue.$catalog.nativeCasc, 'Expected sealed catalogue facts')
    const races = selectAirRaces(catalogue.$catalog.races, flags)
    const rows = races.map(([race, graph]) => ({ race, graph, ...exerciseCatalogue(catalogue[race] as CatalogFacts) }))
    const digest = (data: Buffer | string) => createHash('sha256').update(data).digest('hex')
    writeFileSync(output, JSON.stringify({ scenario: 'StructureMorphCatalogue', catalogueSha256: digest(bytes),
      galaxySha256: digest(text), kernelSha256: digest(readFileSync(runtimeArtifactPaths().wasm)),
      runnerSha256: digest(readFileSync(new URL(import.meta.url))),
      completeRoster: rows.length === catalogue.$catalog.activeFactionCount, rows }, null, 2) + '\n', { flag: 'wx' })
    const counts = rows.flatMap(row => row.probes).reduce<Record<string, number>>((all, probe) => {
      all[probe.status] = (all[probe.status] ?? 0) + 1
      return all
    }, {})
    console.log(`Structure morphs, ${rows.length} factions, ${JSON.stringify(counts)}`)
    if (counts.failed || counts.unresolved || counts.conditional) process.exitCode = 1
  }
} finally { kernel.dispose() }

function exerciseCatalogue(facts: CatalogFacts) {
  const morphs = catalogueMorphs(facts)
  if (!morphs.length) return { probes: [], status: 'no-structure-morph-in-catalogue' }
  assert.ok(facts.types.length <= 128 && morphs.length <= 64, 'Morph fixture capacity exceeded')
  const gates = facts.morphGates ?? {}
  const nodes = new Map<string, MorphGateNode>(Object.values(gates).flatMap(gate => Object.entries(gate.nodes)))
  const nodeIds = new Map([...nodes.keys()].map((id, i) => [id, i + 1]))
  assert.ok(nodes.size < 256 && Object.values(facts.morphAliases ?? {}).flat().length <= 256)
  const typesByName = new Map(facts.types.map(({ id }, i) => [id, i]))
  const links = new Map<string, number>()
  const linkId = (link?: string) => {
    if (!link) return 0
    const exact = typesByName.get(link)
    if (exact) return exact
    if (!links.has(link)) links.set(link, 128 + links.size)
    return links.get(link)!
  }
  call('LoadCatalog', facts.types.length)
  facts.types.forEach((type, i) => call('CatalogType', i, type.structure, ...type.cost))
  for (const [name, node] of nodes) {
    const id = nodeIds.get(name)!
    const kind = node.kind === 'CRequirementAnd' ? 1 : node.kind === 'CRequirementCountUnit' ? 2 : 3
    assert.ok(node.operands.length <= 8, 'Morph fixture operand capacity exceeded')
    call('CatalogNode', id, kind, linkId(node.count?.link), linkId(node.count?.unlock),
      node.count?.state === 'CompleteOnly', node.operands.length)
    node.operands.forEach((operand, i) => call('CatalogOperand', id, i, nodeIds.get(operand) ?? 0))
  }
  for (const [link, members] of Object.entries(facts.morphAliases ?? {})) {
    for (const member of members) call('CatalogAlias', linkId(link), member)
  }
  for (const { origin, product, requirement, execution } of morphs) {
    call('CatalogRecipe', origin, product, requirement ? nodeIds.get(gates[requirement]?.use ?? '') ?? 0 : 0,
      Boolean(execution?.abilityFeeOnly), ...(execution?.abilityFeeOnly ?? [0, 0]))
  }
  const id = (type: number) => facts.types[type]!.id
  const direct = morphs.map(({ origin, product }) => ({ origin, product }))
  const walks = [...new Set(morphs.map(morph => morph.origin))].flatMap(origin =>
    [...new Set(morphs.map(morph => morph.product))].flatMap(product => {
      if (origin === product || direct.some(edge => edge.origin === origin && edge.product === product)) return []
      const path = catalogueRoute(morphs, origin, product)
      return path.length > 1 ? [{ origin, product }] : []
    }))
  const probes = [...direct, ...walks].map(({ origin, product }) => {
    const path = catalogueRoute(morphs, origin, product)
    const target = { origin: id(origin), goal: id(product), route: path.map(edge => edge.ability) }
    const nativeValidators = [...new Set(path.flatMap(edge => edge.execution?.validators ?? []))]
    const orders: { from: string; to: string; second: number; readyAt?: number; spent: number[]; prerequisites: string[] }[] = []
    try {
      call('ResetCatalogProbe', origin)
      let second = 100
      const completed = new Set<number>()
      for (const hop of path) {
        const step = exerciseMorph(hop, product, facts, morphs, second, completed)
        if (step.order) orders.push(step.order)
        if (step.reason) return { ...target, status: 'unresolved', reason: step.reason, orders }
        second = Math.max(second + 5, step.order!.readyAt!)
        call('Clock', second)
      }
      assert.equal(integer('Origin'), product, 'Morph goal not reached')
      assert.equal(Number(call('RequestGoal', product)), -1)
      assert.equal(integer('Orders'), orders.length, 'Completed goal was ordered twice')
      return { ...target, status: nativeValidators.length ? 'conditional' : 'passed', orders,
        ...(nativeValidators.length && { nativeValidators }) }
    } catch (error) {
      return { ...target, status: 'failed', reason: String(error), orders }
    }
  })
  return { probes, status: probes.every(probe => probe.status === 'passed') ? 'passed' : 'incomplete' }
}

function exerciseMorph(hop: Morph, goal: number, facts: CatalogFacts, morphs: Morph[], second: number, completed: Set<number>) {
  const { origin, product, requirement, time } = hop
  if (!hop.execution) return { reason: 'Catalogue did not record morph command metadata' }
  if (hop.execution.automatic || !hop.execution.button) return { reason: 'No direct player command established for the morph' }
  const expected = completeUnitGate(facts, requirement)
  if (!expected) return { reason: 'Unsupported or unresolved morph requirement: ' + requirement }
  if (morphs.filter(edge => edge.origin === origin && edge.ability === hop.ability).length > 1) {
    return { reason: 'One morph ability names several possible outputs' }
  }
  assert.equal(integer('Origin'), origin)
  const orders = integer('Orders')
  const finished: string[] = []
  // Mark only missing requirements requested by the real Galaxy planner as complete.
  call('Resources', 0, 0)
  for (let attempt = 0; attempt <= expected.length; attempt++) {
    const absent = expected.filter(({ satisfiers }) => !satisfiers.some(type => type === origin || completed.has(type)))
    const gate = Number(call('CatalogMorphGate', 1, origin, product))
    if (!absent.length) {
      assert.equal(gate, 0, 'Galaxy left the gate blocked after all required units were ready')
      break
    }
    assert.ok(absent.some(({ target }) => target === gate), 'Galaxy missed a mandatory catalogue prerequisite')
    const missing = Number(call('RequestGoal', goal))
    assert.equal(missing, gate, 'Planner did not request the missing prerequisite')
    assert.equal(integer('Orders'), orders, 'Morph was ordered before its prerequisite')
    call('CompleteTech', missing)
    completed.add(missing)
    finished.push(facts.types[missing]!.id)
  }
  const from = facts.types[origin]!, to = facts.types[product]!
  const cost = morphPrice(facts, hop)
  for (const [resource, amount] of cost.entries()) {
    if (amount <= 0) continue
    const short = cost.map((have, index) => index === resource ? have - 1 : have)
    call('Resources', ...short)
    assert.equal(Number(call('RequestGoal', goal)), -1)
    assert.equal(integer('Orders'), orders, 'Morph was ordered with insufficient resources')
  }
  call('Resources', ...cost)
  assert.equal(Number(call('RequestGoal', goal)), -1)
  assert.equal(integer('Orders'), orders + 1, 'No accepted morph order')
  assert.equal(integer('Accepted'), orders + 1)
  assert.equal(integer('LastOrder'), product, 'Galaxy picked the wrong intermediate form')
  assert.deepEqual([integer('MineralsLeft'), integer('GasLeft')], [0, 0], 'Resource charge differs from the morph price')
  assert.equal(Number(call('RequestGoal', goal)), -1)
  assert.equal(integer('Orders'), orders + 1, 'An unfinished morph was ordered twice')
  const order = { from: from.id, to: to.id, second, spent: cost, prerequisites: finished }
  if (!time || time <= 0) return { reason: 'No confirmed morph duration', order }
  const readyAt = second + Math.ceil(time)
  call('Clock', readyAt - 1)
  assert.equal(Number(call('RequestGoal', goal)), -1)
  assert.equal(integer('Orders'), orders + 1, 'Pending order was repeated before its catalogue completion time')
  assert.equal(integer('Origin'), origin)
  call('Clock', readyAt)
  call('FinishMorph')
  assert.equal(integer('Origin'), product)
  return { order: { ...order, readyAt } }
}
