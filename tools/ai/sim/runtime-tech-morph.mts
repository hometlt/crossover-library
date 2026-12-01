// Offline regression for structure morph orders. Use the Multiverse Runtime kernel selected by
// MULTIVERSE_KERNEL_WASM (or the normal runtime artifact path). The fixture stubs the SC2 port.
// The planner function is compiled from Army.galaxy on every run.

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import {captureGalaxyRuntimeSources} from 'file:///C:/MODDING/modkit-extensions-blizzard/starcraft2/modules/galaxy/services/runtime/boolean-projection.ts'
import {prepareAuthoredGalaxyProgram} from 'file:///C:/MODDING/modkit-extensions-blizzard/starcraft2/modules/runtime/services/galaxy-authored-profile.ts'
import {compileLuau} from 'file:///C:/MODDING/multiverse/runtime/compiler/index.ts'
import {SIGNED32_ARITHMETIC_LUAU_SOURCE} from 'file:///C:/MODDING/multiverse/runtime/compiler/signed-integer.ts'
import {encodeUvb} from 'file:///C:/MODDING/multiverse/specs/tools/uvb-binary.mjs'
import {verifiedScalarComposition} from 'file:///C:/MODDING/multiverse/runtime/test/verified-composition.ts'
import {compileVerifiedScalarBindings} from 'file:///C:/MODDING/multiverse/runtime/host/bindings.ts'
import {KernelBridge} from 'file:///C:/MODDING/multiverse/runtime/host/kernel.ts'
import {runtimeArtifactPaths} from 'file:///C:/MODDING/multiverse/runtime/tools/kernel-artifacts.ts'

const original = readFileSync(new URL('../Army.galaxy', import.meta.url), 'utf8').replaceAll('\r\n','\n')
const source = ['TechIssueStructureMorph', 'TechStructureMorphGoal', 'TechStructureMorph'].map(name => {
  const expression = new RegExp(`^(?:bool|int) libCCAI_gf_${name}\\([^\\n]*\\) \\{[\\s\\S]+?^\\}`, 'mu')
  const routine = expression.exec(original)?.[0]
  assert.ok(routine, 'Missing morph routine: ' + name)
  return routine
}).join('\n')
const fixture = readFileSync(new URL('./SimTechMorph.galaxy', import.meta.url), 'utf8')
const text = fixture.replace('// INSERT ROUTINE', source)
const captured = captureGalaxyRuntimeSources([{fileName:'morph.galaxy',includeNames:['morph'],text}],{root:'morph.galaxy',prelude:[]})
if(captured.state!=='admitted') throw new Error(JSON.stringify(captured))
const program=prepareAuthoredGalaxyProgram({captured:captured.value,namespace:'ai.morph.probe',
    integerLibrary:SIGNED32_ARITHMETIC_LUAU_SOURCE,typeOwner:{packageId:'sample/world',path:'pure.uvb'}})
if(program.state!=='prepared') throw new Error(JSON.stringify(program.refusals))
const module=compileLuau(program.luau,{...program.compile,file:'morph.luau'})
const registry=JSON.parse(readFileSync('C:/MODDING/multiverse/specs/runtime/intrinsics.v1.json','utf8'))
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
  call('Gate',2,4)
  assert.equal(integer('Request'),4)
  assert.equal(integer('Orders'),0)
  call('Gate',2,0)
  assert.equal(integer('Request'),-1)
  assert.equal(integer('Want'),150100)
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
  call('SetUnit',1,2,true)
  call('Clock',10)
  assert.equal(integer('Request'),-1)
  assert.equal(integer('Orders'),2)
  assert.equal(integer('Hold'),1)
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
  assert.equal(integer('Accepted'),3)
  assert.equal(integer('Rejected'),2)
  assert.equal(integer('Orders'),5)
  assert.equal(integer('Request'),-1)
  assert.equal(integer('Orders'),5)
  console.log('Galaxy planner executed: prerequisites, budget, cooldown, Lair, Hive and alternate producer passed')
} finally { kernel.dispose() }
