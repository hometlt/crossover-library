// Execute the arrival-to-finalization portion of the installed RTSAircraft
// callback through the Runtime owner's game-time wait dispatcher.
import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import { baseChargeGate } from './flight-charges.mts'
import { galaxyFunction } from '../game/galaxy-function.mjs'
import { readFileSync } from 'node:fs'
import { modkit } from '../workspace.mjs'

const get = (file:string)=>import(modkit(file))
const galaxy='modkit-extensions-blizzard/starcraft2/modules/galaxy/'
const runtime='modkit-extensions-blizzard/starcraft2/modules/runtime/services/'
const source=readFileSync(new URL('../../../mods/RTSAircraft.SC2Mod/Base.SC2Data/LibCAIR.galaxy',import.meta.url),'utf8').replaceAll('\r\n','\n')
const callback='libCAIR_gt_AircraftLanding_Func'
const body=source.match(new RegExp('^bool '+callback+' \\([^\\n]*\\) \\{([\\s\\S]*?)^\\}', 'mu'))?.[1]
assert.ok(body && body.includes('Wait(0.75, c_timeGame);'))
assert.equal(body.match(/\bWait\(/g)?.length,2)
assert.ok(source.includes('TriggerAddEventUnitBehaviorChange(libCAIR_gt_AircraftLanding, null, "RTSAirplaneLanding", c_unitBehaviorChangeCreate)'))
const tail=body.slice(body.indexOf('Wait('))
const finalEffect=tail.match(/UnitCreateEffectUnit\(lv_airplane, \(\("([^"]+)"\)\), lv_airplane\)/)?.[1]
assert.ok(finalEffect)
// Preserve the source waits, class selection, survival checks and final call.
// Geometry and live unit handles are stand-ins. Identifiers are interned scalars.
const input=`
native void Wait(fixed duration,int timeType);
native trigger TriggerCreate(string name);
native void TriggerExecute(trigger t,bool test,bool block);
const int c_timeGame=0;
int lost;
int weight;
int stage;
int finalized;
bool UnitIsAlive(int u) { return u != lost; }
bool UnitHasBehavior2(int u,int id) { return weight == id; }
void UnitSetPosition(int u,int pt,bool check) { stage=1; }
fixed UnitGetHeight(int u) { return 0.0; }
void UnitSetHeight(int u,fixed z,fixed time) { stage=2; }
void UnitSetFacing(int u,int facing,fixed time) { stage=3; }
void UnitCreateEffectUnit(int u,int effect,int who) { finalized=effect; }
void Begin(int kind) { weight=kind; TriggerExecute(TriggerCreate("${callback}"),false,false); }
void Lose(int u) { lost=u; }
bool ${callback}(bool testConds,bool runActions) {
    int lv_airplane=1;
    int lv_airport=2;
    int lv_landingpoint=3;
    int lv_aircraftheading=0;
    fixed lv_landingTime;
    fixed lv_height=0.0;
    ${tail.replaceAll('"RTSAirplaneHeavy"','2').replaceAll('"RTSAirplaneMedium"','1').replace('"'+finalEffect+'"','1')}
}`

export async function createLandingProbe() {
  const {captureGalaxyRuntimeSources}=await get(galaxy+'services/runtime/boolean-projection.ts')
  const {SyntaxKind}=await get(galaxy+'language-core/types.ts')
  const {createSc2SourceProfile}=await get(runtime+'galaxy-source-profile.ts')
  const {createAuthoredGalaxyProfile,AUTHORED_FIXED_LUAU_SOURCE}=await get(runtime+'galaxy-authored-profile.ts')
  const {createSc2TriggerDispatcher}=await get(runtime+'galaxy-trigger-events.ts')
  const {compileLuau}=await get('multiverse/runtime/compiler/index.ts')
  const arithmetic=await get('multiverse/runtime/compiler/signed-integer.ts')
  const {encodeUvb}=await get('multiverse/specs/tools/uvb-binary.mjs')
  const {verifiedScalarComposition}=await get('multiverse/runtime/test/verified-composition.ts')
  const {compileVerifiedScalarBindings}=await get('multiverse/runtime/host/bindings.ts')
  const {KernelBridge}=await get('multiverse/runtime/host/kernel.ts')
  const {runtimeArtifactPaths}=await get('multiverse/runtime/tools/kernel-artifacts.ts')
  const capture=captureGalaxyRuntimeSources([{fileName:'landing.galaxy',includeNames:[],text:input}],{root:'landing.galaxy',prelude:[]})
  if(capture.state!=='admitted') throw Error(JSON.stringify(capture))
  const captured=capture.value
  const fn=(name:string)=>captured.modules[0].functions.find((f:any)=>f.name===name)
  const profile=createSc2SourceProfile({captured,nullableStrings:true,nullDefaultKinds:[SyntaxKind.UnitrefKeyword],
    quantizeNativeDecimal:(v:string)=>String(Math.round(Number(v)*4096)),
    triggers:{natives:{TriggerCreate:fn('TriggerCreate'),TriggerExecute:fn('TriggerExecute')},
      callbacks:[fn(callback)],capacities:{triggers:1,queue:1,events:1,invocations:1}}})
  const authored=createAuthoredGalaxyProfile(captured).admission
  const admission={...profile.admission,numericOperation(w:any) {
    const bound=profile.admission.numericOperation(w)
    return bound.state==='admitted'?bound:authored.numericOperation(w)
  }}
  const {projection}=profile.projectRegisteredTriggers({entrypoints:[fn('Begin'),fn('Lose')],admission,
    suspension:{wait:fn('Wait'),timeGame:captured.orderedGlobals.find((g:any)=>g.name==='c_timeGame'),capacity:1}})
  if(projection.state!=='projected') throw Error(JSON.stringify(projection.refusals))
  const frames=createSc2TriggerDispatcher(projection,[fn(callback)],1)
  const storage=profile.triggerStorage
  const globals=profile.globals.filter((g:any)=>['lost','weight','stage','finalized'].includes(g.variable.name))
  const symbol=(name:string)=>projection.functions.find((f:any)=>f.declaration===fn(name)).symbol
  const harness=['Begin','Lose'].map(n=>'function landing'+n+'(v:i64):void '+symbol(n)+'(v) end')
  for(const g of globals) harness.push('function landingRead'+g.variable.name+'():i64 return '+g.target+' end')
  const namespace='flight.landing'
  const code=[arithmetic.SIGNED32_Q12_SUBTRACTION_LUAU_SOURCE,
    arithmetic.SIGNED32_ARITHMETIC_LUAU_SOURCE.slice(arithmetic.SIGNED32_OPERATIONS_LUAU_SOURCE.length),
    profile.helpers,AUTHORED_FIXED_LUAU_SOURCE,projection.luau,frames.luau,...harness].join('\n')
  const module=compileLuau(code,{namespace,file:'landing.luau',constants:projection.compileEnvironment.constants,
    arrayTypes:[...storage.arrayTypes,...projection.compileEnvironment.arrayTypes],
    scenarioBindings:[...storage.bindings,...frames.bindings,...globals.map((g:any)=>({name:g.target,type:'i64',address:namespace+'/state/'+g.variable.name}))]})
  const chart={uv:{format:'UVS',version:'1.7'},namespace,charts:[{name:'state',initialState:'idle',states:[{name:'idle',on:[]}],
    variables:globals.map((g:any)=>({name:g.variable.name,type:'i64',initial:'0'}))}]}
  const rules={schemaVersion:2,worldMutation:'none',tickDriver:{module:namespace,function:'sc2TriggerTick'}}
  const registry=JSON.parse(readFileSync(new URL(modkit('multiverse/specs/runtime/intrinsics.v1.json')),'utf8'))
  const typeOwner={packageId:'sample/world',path:'pure.uvb'}
  const {receipt}=await verifiedScalarComposition(true,false,{bytes:encodeUvb(module),requires:module.requires.intrinsics,
    registry,granted:['read','mutate','control']},true,chart,undefined,undefined,undefined,rules,undefined,[],[],
    [storage.scenario(typeOwner),frames.scenario(typeOwner)])
  const bindings=await compileVerifiedScalarBindings(receipt,{playerAddresses:['sample/player/one']})
  const kernel=await KernelBridge.instantiate(readFileSync(runtimeArtifactPaths().wasm))
  kernel.initialize(bindings.bytes,7n,{entities:16,events:64,streams:10,snapshotBytes:1<<20,ticksPerCall:1000n})
  const empty=kernel.snapshot()
  const call=(name:string,...args:bigint[])=>kernel.execute(namespace+'/landing'+name,args,1_000_000)
  return {kernel,finalEffect,begin(kind:number){kernel.restore(empty);call('Begin',BigInt(kind))},
    lose(id:number){call('Lose',BigInt(id))},stage:()=>Number(call('Readstage')),done:()=>call('Readfinalized')===1n}
}

// Execute the mod's own lock callback. The fixture supplies a tracked airport
// and records the two polar offsets symbolically instead of simulating movement.
function lockedOrder(airports:any[],airport:any,locked:string,tracker:string) {
  const name='libCAIR_gt_AircraftLocked_Func'
  const code=galaxyFunction(source.replace(name+' (',name+'('),name).replace(/const int /gu,'const ')
  const commands:any[]=[]
  const result=runInNewContext(code+'\n'+name+'(false,true)',{
    EventUnit:()=>1,
    UnitGetTrackedUnitGroup:(u:number,link:string)=>u===1 && link===tracker?[airport]:[],
    UnitGroupUnit:(group:any[],index:number)=>group[index-1],
    UnitGetPosition:(u:any)=>{assert.equal(u,airport);return []},
    UnitGetFacing:()=>315,UnitGetType:(u:any)=>u.airport,
    UnitHasBehavior2:(u:number,link:string)=>u===1 && link===locked,
    IntToString:String,
    UserDataInstanceCount:(table:string)=>table==='Airports'?airports.length:0,
    UserDataInstance:(_:string,i:number)=>airports[i-1],
    UserDataGetUnit:(_:string,r:any,field:string,i:number)=>field==='Airport' && i===1?r.airport:undefined,
    UserDataGetFixed:(_:string,r:any,f:string,i:number)=>r.pads[i-1][['SlotsOffsetX','SlotsOffsetY','SlotsFacing','SlotsHeight'].indexOf(f)],
    PointWithOffsetPolar:(pt:any[],distance:number,angle:number)=>[...pt,[distance,angle]],
    AbilityCommand:(link:string,index:number)=>({link,index}),
    OrderTargetingPoint:(ability:any,pt:any)=>({...ability,pt}),
    c_orderQueueAddToFront:1,
    UnitIssueOrder:(u:number,command:any,queue:number)=>{assert.equal(u,1);assert.equal(queue,1);commands.push(command)},
  },{timeout:1000})
  assert.equal(result,true)
  assert.equal(commands.length,1)
  assert.equal(commands[0].index,0)
  return commands[0]
}

// Execute the periodic service callback with explicit tracked handles. A full
// tracker replacing or rejecting its old handle is an engine decision.
function serviceCleanup(airport:string,trackers:any[],busy:Set<string>,tracked:Map<string,number>,dead:Set<number>) {
  const name='libCAIR_gt_AircraftServiceCleanup_Func'
  assert.ok(source.includes('TriggerAddEventTimePeriodic(libCAIR_gt_AircraftServiceCleanup, 0.5, c_timeGame)'))
  const fn=galaxyFunction(source.replace(name+' (',name+'('),name).replace('unitgroup lv_airports;', 'let lv_airports;')
  const seen:string[]=[]
  const ok=runInNewContext(fn+'\n'+name+'(false,true)',{
    UserDataInstanceCount:(t:string)=>t==='Airports'?1:0,
    UserDataInstance:()=>airport,UserDataGetUnit:(_:string,id:string)=>id,
    c_playerAny:0,c_unitCountAlive:1,RegionEntireMap:()=>0,
    UnitGroup:(id:string)=>id===airport?[airport]:[],UnitGroupCount:(g:any[])=>g.length,
    UnitGroupUnit:(g:any[],i:number)=>g[i-1],IntToString:String,
    UnitGetTrackedUnitGroup:(id:string,link:string)=>{
      assert.equal(id,airport)
      seen.push(link)
      return [tracked.get(link)]
    },
    UnitIsAlive:(u:number)=>!!u && !dead.has(u),
    UnitBehaviorCount:(id:string,b:string)=>Number(id===airport && busy.has(b)),
    UnitBehaviorRemove:(id:string,b:string,n:number)=>{
      assert.equal(id,airport)
      assert.equal(n,1)
      assert.ok(busy.delete(b))
    }
  },{timeout:1000})
  assert.equal(ok,true)
  assert.deepEqual(seen,trackers.map(t=>t.entityId))
}

function takeoff(unit:string,row:any,dockId:string) {
  const {departure,slots,finalize}=row.landing
  const {dock,timer,ascent,master,actions,cleanup,release,trackers}=departure
  assert.equal(dock.entityId,dockId)
  assert.equal(timer.fields.PeriodCount,1)
  assert.equal(timer.fields.Period*16,1)
  assert.equal(timer.fields.Duration,timer.fields.Period)
  assert.equal(master.entityId,timer.fields.PeriodicEffect)
  assert.equal(master.typeId,'CEffectSet')
  assert.equal(actions[0].fields.BehaviorLink,timer.entityId)
  assert.equal(actions[1].entityId,cleanup.entityId)
  assert.equal(actions[2].fields.BehaviorLink,finalize.fields.BehaviorLink)
  assert.equal(actions[3].fields.BehaviorLink,dockId)
  assert.equal(actions[4].fields.Behavior,ascent.entityId)
  assert.equal(ascent.fields.Duration*16,12)
  const name='libCAIR_gt_AircraftTakingOff_Func'
  assert.ok(source.includes('TriggerAddEventPlayerEffectUsed(libCAIR_gt_AircraftTakingOff, c_playerAny, "'+master.entityId+'")'))
  const fn=galaxyFunction(source.replace(name+' (',name+'('),name)
  const changes:any[]=[]
  const ok=runInNewContext(fn+'\n'+name+'(false,true)',{
    c_effectUnitTarget:1,EventPlayerEffectUsedUnit:(role:number)=>role===1?unit:null,
    UnitGetType:(id:string)=>id,
    UnitSetHeight:(...args:any[])=>changes.push(args),
    UnitBehaviorSetDuration:(...args:any[])=>changes.push(args)
  },{timeout:1000})
  assert.equal(ok,true)
  assert.deepEqual(changes,[[unit,3.75,ascent.fields.Duration],[unit,ascent.entityId,ascent.fields.Duration]])
  console.log(unit,'Galaxy takeoff target height and disabled weapon interval',changes[0][1],changes[1][2])
  assert.equal(release.length,4)
  const gates=dock.fields.RemoveValidatorArray.map((a:any)=>row.validators[a.value])
  const idle=gates.find((g:any)=>g?.typeId==='CValidatorUnitState' && g.fields.State==='Idle')
  assert.ok(idle && idle.fields.WhichUnit.Value==='Target' && idle.fields.Enabled===1)
  const missing=dock.fields.RemoveValidatorArray.filter((e:any)=>!row.validators[e.value])
  assert.deepEqual(missing,[],dockId+' unresolved removal validators: '+missing.map((a:any)=>a.value))
  assert.equal(gates.length,2)
  const alive=gates.find((g:any)=>g.typeId==='CValidatorUnitFilters')
  assert.ok(alive && alive.fields.WhichUnit.Value==='Caster' && !alive.fields.WhichUnit.Effect)
  assert.equal(alive.fields.Filters,'-;Dead')
  assert.ok(dock.fields.Modification.BehaviorLinkDisableArray.some((a:any)=>a.value===timer.entityId))
  assert.ok(ascent.fields.Modification.ModifyFlags.some((a:any)=>a.index==='DisableWeapons' && a.value===1))
  for(const [i,slot] of slots.entries()) {
    const t=trackers[i]
    assert.equal(t.fields.MaxTrackedUnits,1)
    const binding=slot.actions.find((a:any)=>a.fields.BehaviorLink===t.entityId)
    assert.equal(binding.fields.TrackedUnit.Value,'Caster')
    assert.equal(binding.fields.TrackerUnit.Value,'Target')
    assert.ok(slot.actions.some((a:any)=>a.fields.Behavior===timer.entityId && a.fields.WhichUnit.Value==='Caster'))
    const condition=row.validators[cleanup.fields.CaseArray[i].value.Validator]
    assert.equal(condition.fields.Behavior,slot.apply[1].fields.Behavior)
    assert.equal(condition.fields.WhichUnit.Value,'Caster')
    assert.equal(condition.fields.Value,1)
    const {effects,removals}=release[i]
    assert.equal(effects.length,3)
    for(const e of effects.slice(0,2)) {
      assert.equal(e.typeId,'CEffectEnumTrackedUnits')
      assert.equal(e.fields.TrackerUnit.Value,'Caster')
      assert.equal(e.fields.BehaviorLink,finalize.fields.BehaviorLink)
    }
    for(const [j,r] of removals.entries()) {
      assert.equal(r.typeId,'CEffectRemoveBehavior')
      assert.equal(r.fields.WhichUnit.Value,j===2?'Caster':'Target')
    }
    assert.equal(removals[2].fields.BehaviorLink,condition.fields.Behavior)
  }
  // Model only an accepted order on a live airport. Disabled-period aging
  // and the moment the engine actually clears Idle need native observation.
  return (isIdle:boolean)=>isIdle===Boolean(idle.fields.Enabled)?null:{
    releaseTicks:timer.fields.Period*16,ascentTicks:ascent.fields.Duration*16
  }
}

// Validate the ordered signal after consumption, including both bomb target
// branches. The launch command itself is assumed accepted by the engine.
export function returnSignal(row:any,command:{id:string,max:number,chargeLink:string}) {
  const {launches,commands,signals}=row.landing
  const route=commands.find((c:any)=>c.branches)
  const flags=route.ability.fields.Flags
  for(const flag of ['AutoCast','AutoCastOn']) assert.ok(flags.some((f:any)=>f.index===flag && f.value===1))
  assert.equal(signals.length,1)
  const signal=signals[0]
  const trigger=row.validators[route.ability.fields.AutoCastValidatorArray[0].value]
  assert.equal(trigger.typeId,'CValidatorUnitCompareBehaviorCount')
  assert.equal(trigger.fields.Behavior,signal.entityId)
  assert.equal(trigger.fields.WhichUnit.Value,'Caster')
  assert.equal(trigger.fields.Value,1)
  assert.equal(signal.fields.Duration*16,32)
  const matching=launches.filter((l:any)=>Object.values<any>(l.nodes).some(e=>e?.fields.Abil===command.id))
  assert.equal(matching.length,1,command.id+' expected one launch graph')
  const {nodes}=matching[0]
  const spend=(e:any)=>e?.typeId==='CEffectIssueOrder' && e.fields.Abil===command.id
  const sets=Object.values<any>(nodes).filter(e=>e?.typeId==='CEffectSet' &&
    e.fields.EffectArray?.some((a:any)=>spend(nodes[a.value])))
  assert.ok(sets.length,command.id+' missing launch set')
  const checks:Array<(used:number)=>boolean>=[]
  const delays=new Set<number>()
  for(const set of sets) {
    const sequence=set.fields.EffectArray.map((e:any)=>nodes[e.value])
    const issue=sequence[0]
    assert.ok(spend(issue) && issue.fields.WhichUnit.Value==='Caster' && issue.fields.AbilCmdIndex===0)
    assert.ok(issue.fields.CmdFlags.some((f:any)=>f.index==='IsOrder' && f.value===0))
    const branches=[]
    if(sequence.length===1) {
      const select=nodes[issue.command.fields.Effect[0].value]
      assert.equal(select.typeId,'CEffectSwitch')
      const launches=[nodes[select.fields.CaseDefault],...select.fields.CaseArray.map((e:any)=>nodes[e.value.Effect])]
      for(const target of launches) {
        const missile=target.typeId==='CEffectSet'?target.fields.EffectArray.map((e:any)=>nodes[e.value])
          .find((e:any)=>e.typeId==='CEffectLaunchMissile'):target
        assert.equal(missile.typeId,'CEffectLaunchMissile')
        const timer=nodes[missile.fields.LaunchEffect]
        assert.equal(timer.typeId,'CEffectCreatePersistent')
        assert.equal(timer.fields.PeriodCount,2)
        assert.deepEqual(timer.fields.PeriodicPeriodArray.map((p:any)=>p.value),[0,0.0625])
        delays.add(timer.fields.PeriodicPeriodArray[1].value*16)
        branches.push(nodes[timer.fields.PeriodicEffectArray[1].value])
      }
    } else {
      assert.equal(sequence[1].typeId,'CEffectLaunchMissile')
      delays.add(0)
      branches.push(sequence[2])
    }
    for(const effect of branches) {
      assert.ok(effect?.typeId==='CEffectApplyBehavior' && effect.fields.Behavior===signal.entityId,
        command.id+' missing '+signal.entityId+' after '+issue.entityId)
      assert.equal(effect.fields.WhichUnit.Value,'Caster')
      const validators=effect.fields.ValidatorArray.filter((v:any)=>!(
        v.index==='0' && v.value===effect.entityId+'TargetFilters' && !row.validators[v.value]
      )).map((v:any)=>row.validators[v.value])
      assert.ok(validators.every(Boolean),effect.entityId+' unresolved validator')
      assert.equal(validators.length,1)
      const empty=validators[0]
      assert.equal(empty.typeId,'CValidatorCombine')
      assert.equal(empty.fields.Negate,1)
      assert.equal(empty.fields.CombineArray.length,1)
      const available=empty.fields.CombineArray[0].value
      assert.ok(set.fields.ValidatorArray.some((v:any)=>v.value===available))
      const f=baseChargeGate(row.validators,row.validators[available],command)
      assert.equal(f.Ability,command.id)
      checks.push(used=>!(f.Compare==='LT'?used<f.Value:used<=f.Value))
    }
  }
  assert.ok(checks.length)
  assert.equal(delays.size,1)
  return Object.assign((remaining:number)=>checks.every(check=>check(command.max-remaining)),
    {delay:[...delays][0]!,duration:signal.fields.Duration*16})
}

function reservations(unit:string,row:any,lock:string,slots:Map<string,string>) {
  const {airports,commands,finalize}=row.landing
  const {validators}=row
  const route=commands.find((c:any)=>c.branches)
  assert.ok(route,unit+' missing airport search')
  assert.equal(route.branches.length,4)
  assert.equal(route.first.fields.MaxCount,1)
  const start=route.land.fields.ValidatorArray.map((v:any)=>validators[v.value]).filter(Boolean)
  const isAirport=start.find((v:any)=>v.typeId==='CValidatorUnitCompareBehaviorCount')
  assert.equal(isAirport?.fields.Compare,'GT')
  assert.equal(isAirport.fields.WhichUnit.Value,'Target')
  const notFull=start.find((v:any)=>v.typeId==='CValidatorCombine')
  assert.equal(notFull.fields.Negate,1)
  assert.equal(notFull.fields.CombineArray.length,1)
  const full=validators[notFull.fields.CombineArray[0].value]
  assert.equal(full.fields.Type,'And')
  assert.equal(full.fields.CombineArray.length,4)
  const usable=airports.filter((a:any)=>a.behaviors.includes(isAirport.fields.Behavior))
  assert.ok(usable.length,unit+' missing airport data')
  const required=route.branches.flatMap((b:any,i:number)=>[b.ability.entityId,row.landing.slots[i].ability.entityId])
  assert.equal(new Set(required).size,8)
  const missingCommands=(list:string[])=>required.filter((cmd:string)=>!list.includes(cmd))
  for(const a of usable) {
    assert.deepEqual(missingCommands(a.links),[],a.airport+' missing commands: '+missingCommands(a.links).join(','))
    for(const cmd of required) assert.deepEqual(missingCommands(a.links.filter((key:string)=>key!==cmd)),[cmd])
  }
  const pads=route.branches.map((b:any,i:number)=>{
    const not=b.condition
    assert.equal(not.typeId,'CValidatorCombine')
    assert.equal(not.fields.Negate,1)
    assert.equal(not.fields.CombineArray.length,1)
    const any=validators[not.fields.CombineArray[0].value]
    assert.equal(any.fields.Type,'Or')
    assert.equal(any.fields.CombineArray.length,2)
    const occupied=any.fields.CombineArray.map((v:any)=>{
      const condition=validators[v.value]
      assert.equal(condition.typeId,'CValidatorUnitCompareBehaviorCount')
      const f=condition.fields
      assert.ok(f.Compare==='GE' && f.Value===1 && f.WhichUnit.Value==='Target')
      return f.Behavior
    })
    const dock=row.landing.slots[i]
    const airportBuff=(branch:any)=>branch.actions.find((a:any)=>a.typeId==='CEffectApplyBehavior' && a.fields.WhichUnit.Value==='Target').fields.Behavior
    assert.deepEqual(occupied,[airportBuff(dock),airportBuff(b)])
    const order=b.actions.find((a:any)=>a.typeId==='CEffectIssueOrder').fields
    assert.ok(order.WhichUnit.Value==='Target' && order.Target.Value==='CasterUnit' && order.Abil===b.ability.entityId)
    assert.equal(b.apply.length,2)
    assert.equal(b.apply[1].fields.Behavior,lock)
    const locked=b.apply[0].fields.Behavior
    assert.equal(locked,dock.condition.fields.Behavior)
    assert.ok(slots.has(locked))
    const tracker=b.actions.find((a:any)=>a.typeId==='CEffectAddTrackedUnit' && a.fields.TrackerUnit.Value==='Target').fields.BehaviorLink
    const unavailable=validators[full.fields.CombineArray[i].value]
    assert.equal(unavailable.fields.Type,'Or')
    assert.equal(unavailable.fields.CombineArray.length,2)
    assert.equal(unavailable.fields.CombineArray[1].value,any.entityId)
    const missing=validators[unavailable.fields.CombineArray[0].value]
    assert.equal(missing.fields.Negate,1)
    assert.equal(missing.fields.CombineArray.length,1)
    const hasTracker=validators[missing.fields.CombineArray[0].value]
    assert.equal(hasTracker.typeId,'CValidatorUnitCompareBehaviorCount')
    assert.equal(hasTracker.fields.Behavior,tracker)
    assert.equal(hasTracker.fields.Value,1)
    assert.equal(hasTracker.fields.WhichUnit.Value,'Target')
    for(const airport of usable) {
      assert.equal(airport.pads.length,4)
      assert.ok(airport.behaviors.includes(tracker),airport.airport+' '+tracker)
      const issued=lockedOrder(usable,airport,locked,finalize.fields.BehaviorLink)
      const pad=airport.pads[i]
      assert.ok(pad.every(Number.isFinite))
      assert.deepEqual(issued.pt,[[pad[0],225],[pad[1],315]])
      const approach=commands.find((c:any)=>c.ability.entityId===issued.link)
      assert.equal(approach?.first.fields.PeriodCount,1)
      assert.equal(approach.apply.fields.Behavior,'RTSAirplaneLanding')
      assert.equal(approach.apply.fields.WhichUnit.Value,'Caster')
    }
    return {occupied,locked}
  })
  for(const airport of usable) assert.equal(new Set(airport.pads.map((p:number[])=>JSON.stringify(p.slice(0,2)))).size,4,airport.airport)
  // All selected airports have all four trackers. Under that precondition
  // the full gate is equivalent to every slot being locked or docked.
  const choose=(busy:Set<string>)=>pads.find((p:any)=>!p.occupied.some((b:string)=>busy.has(b)))?.locked
  // Same-tick requests in every serialization. Revalidate the current state
  // at commit even when all contenders observed a free slot before the tick.
  const claim=(busy:Set<string>[])=>{
    for(const [airport,state] of busy.entries()) {
      const lockId=choose(state)
      if(!lockId) continue
      const slot=pads.findIndex((p:any)=>p.locked===lockId)
      state.add(pads[slot].occupied[1])
      return {airport,slot:slot+1,lockId}
    }
    return null
  }
  let serializations=0
  function compete(order:number[],pending:number[]) {
    if(pending.length) {
      for(const id of pending) compete([...order,id],pending.filter(n=>n!==id))
      return
    }
    const primary=new Set<string>()
    const secondary=new Set<string>()
    const booked=new Map<number,number>()
    // Requesters have different permissions to use the alternate. Some
    // reach their pad before the next request, others are still locked.
    for(const id of order) {
      const next=claim(id%2?[primary,secondary]:[primary])
      if(booked.size===4) {
        if(id%2) assert.ok(next && next.airport===1 && next.slot===1)
        else assert.equal(next,null)
        continue
      }
      assert.ok(next && next.airport===0)
      assert.ok(!booked.has(next.slot))
      booked.set(next.slot,id)
      if(id%2) {
        const pad=pads[next.slot-1]
        assert.ok(primary.delete(pad.occupied[1]))
        primary.add(pad.occupied[0])
      }
    }
    assert.equal(booked.size,4)
    for(const [slot,owner] of booked) {
      const state=new Set(primary)
      assert.ok(state.delete(pads[slot-1].occupied[owner%2?0:1]))
      assert.equal(claim([state])?.slot,slot)
    }
    serializations++
  }
  compete([],[1,2,3,4,5])
  assert.equal(serializations,120)
  console.log(unit,'120 serializations, fifth held at full airport or sent to available alternate')
  const reserved=new Set<string>()
  const assignments=[]
  for(const [i,pad] of pads.entries()) {
    assert.equal(choose(reserved),pad.locked)
    assignments.push(choose(reserved))
    reserved.add(pad.occupied[i%2])
  }
  assert.equal(choose(reserved),undefined)
  for(const [i,pad] of pads.entries()) {
    const released=new Set(reserved)
    released.delete(pad.occupied[i%2])
    assert.equal(choose(released),pad.locked)
  }
  // 0 = free, 1 = docked, 2 = locked. Exercise every mixed occupancy,
  // including a fifth request against a full airport.
  for(let mask=0;mask<3**pads.length;mask++) {
    const busy=new Set<string>()
    let firstFree=-1
    for(const [i,pad] of pads.entries()) {
      const state=Math.floor(mask/3**i)%3
      if(state) busy.add(pad.occupied[state-1])
      else if(firstFree===-1) firstFree=i
    }
    assert.equal(choose(busy),pads[firstFree]?.locked,unit+' occupancy '+mask)
  }
  if(row.landing.departure) {
    const {trackers,release}=row.landing.departure
    for(const [i,pad] of pads.entries()) {
      const busy=new Set(pads.map((p:any)=>p.occupied[0]))
      const removed=release[i].removals.slice(0,2).map((r:any)=>r.fields.BehaviorLink)
      assert.deepEqual(removed,pad.occupied)
      assert.equal(choose(busy),undefined)
      for(const name of removed) busy.delete(name)
      assert.equal(choose(busy),pad.locked)
      busy.add(pad.occupied[1])
      assert.equal(choose(busy),undefined)
    }
    for(const airport of usable) {
      const tracked=new Map<string,number>(trackers.map((t:any,i:number)=>[t.entityId,i+1]))
      for(const [i,pad] of pads.entries()) {
        const busy=new Set(reserved)
        serviceCleanup(airport.airport,trackers,busy,tracked,new Set())
        assert.deepEqual(busy,reserved)
        serviceCleanup(airport.airport,trackers,busy,tracked,new Set([i+1]))
        assert.equal(busy.size,3)
        assert.equal(choose(busy),pad.locked)
        busy.add(pad.occupied[1])
        const next=new Map(tracked)
        next.set(trackers[i].entityId,5)
        serviceCleanup(airport.airport,trackers,busy,next,new Set([i+1]))
        assert.equal(choose(busy),undefined)
        // Negative control: stale tracking of a dead predecessor drops the new lock.
        serviceCleanup(airport.airport,trackers,busy,tracked,new Set([i+1]))
        assert.equal(choose(busy),pad.locked)
      }
    }
    console.log(unit,'Galaxy cleanup: live retained, dead released, fifth reservation protected with updated tracker only')
  }
  console.log(unit,'lock callback and 4 slots per airport, 81 occupancy states, full and released:',usable.map((a:any)=>a.airport).join(','))
  return {assignments,claim,full:reserved}
}

// Command acceptance and physical movement remain external to this selection.
function slotTransitions(row:any,lock:string,dock:string) {
  const {finalize,select,slots}=row.landing
  assert.equal(finalize.entityId,finalEffect)
  assert.equal(finalize.typeId,'CEffectEnumTrackedUnits')
  assert.equal(finalize.fields.TrackerUnit.Value,'Caster')
  assert.ok(row.behaviors.includes(finalize.fields.BehaviorLink))
  assert.equal(select.entityId,finalize.fields.Effect)
  assert.equal(select.typeId,'CEffectSwitch')
  assert.equal(slots.length,4)
  const slotsByLock=new Map<string,string>()
  for (const [i,slot] of slots.entries()) {
    const {condition,actions,ability,apply}=slot
    const v=condition.fields
    assert.equal(condition.entityId,select.fields.CaseArray[i].value.Validator)
    assert.equal(condition.typeId,'CValidatorUnitCompareBehaviorCount')
    assert.ok(v.WhichUnit.Value==='Caster' && !v.Negate && (v.Compare??'Eq')==='Eq' && v.Value===1)
    assert.equal(v.Behavior,lock+'Slot'+(i+1))
    const removals=actions.filter((a:any)=>a.typeId==='CEffectRemoveBehavior' && a.fields.WhichUnit.Value==='Caster')
    assert.ok(removals.some((a:any)=>a.fields.BehaviorLink===lock))
    assert.ok(removals.some((a:any)=>a.fields.BehaviorLink==='RTSAirplaneLanding'))
    const orders=actions.filter((a:any)=>a.typeId==='CEffectIssueOrder')
    assert.equal(orders.length,1)
    const issue=orders[0].fields
    assert.ok(issue.WhichUnit.Value==='Target' && issue.Target.Value==='CasterUnit' && issue.AbilCmdIndex===0)
    assert.equal(issue.Abil,ability.entityId)
    assert.equal(ability.typeId,'CAbilEffectTarget')
    assert.equal(apply.length,2)
    for(const a of apply) {
      assert.equal(a.typeId,'CEffectApplyBehavior')
      assert.equal(a.fields.WhichUnit.Value,'Target')
    }
    assert.equal(apply[0].fields.Behavior,dock)
    assert.equal(apply[1].fields.Behavior,dock+'Slot'+(i+1))
    slotsByLock.set(v.Behavior,apply[0].fields.Behavior)
  }
  return slotsByLock
}

export async function landingEvents(facts:any) {
  const probe=await createLandingProbe()
  const {kernel}=probe
  const advance=(n:number)=>{for(let i=0;i<n;i++)kernel.advance(1n)}
  for(const [kind,end] of [[0,24],[2,44]]) {
    probe.begin(kind)
    advance(11)
    assert.equal(probe.stage(),0)
    const first=kernel.snapshot()
    advance(1)
    assert.equal(probe.stage(),2)
    advance(end-13)
    const last=kernel.snapshot()
    assert.equal(probe.done(),false)
    advance(1)
    assert.equal(probe.done(),true)
    const saved=kernel.snapshot()
    kernel.restore(last)
    advance(1)
    assert.deepEqual(kernel.snapshot(),saved)
    for(const id of [1,2]) {
      for(const [at,expected] of [[first,0],[last,2]] as const) {
        kernel.restore(at)
        probe.lose(id)
        advance(end)
        assert.equal(probe.done(),false)
        assert.equal(probe.stage(),expected)
      }
    }
    console.log('RTSAircraft class',kind,'final effect at tick',end,'replay and 4 interrupted waits passed')
  }
  let paths=0
  const byUnit=new Map<string,{kind:number,places:ReturnType<typeof reservations>,slots:Map<string,string>,depart?:ReturnType<typeof takeoff>}>()
  for(const profile of [facts.Nod.profile,facts.GDI.profile]) {
    const lock=profile.busyBehaviors.find((r:any)=>!r.charge)?.behavior
    const dock=profile.busyBehaviors.find((r:any)=>r.charge)?.behavior
    assert.ok(lock && dock)
    for(const [unit,row] of Object.entries<any>(profile.chargeEffects)) {
      const airports=row.landing.airports.map((a:any)=>a.airport)
      const expected=profile===facts.Nod.profile?['NodAirTower','NodAirSupport']:['GDIAirfield','GDICombatSupportAirfield']
      for(const id of expected) assert.ok(airports.includes(id),id+' missing from Airports')
      const kind=row.behaviors.includes('RTSAirplaneHeavy')?2:row.behaviors.includes('RTSAirplaneMedium')?1:0
      assert.notEqual(kind,1,unit+': 1.6s wait is not an integral number of game ticks')
      const slots=slotTransitions(row,lock,dock)
      const places=reservations(unit,row,lock,slots)
      paths+=places.assignments.length
      const depart=row.landing.departure?takeoff(unit,row,dock):undefined
      if(depart) assert.equal(depart(true),null)
      byUnit.set(unit,{kind,places,slots,depart})
    }
  }
  console.log('RTSAircraft',byUnit.size,'unit types,',paths,'resolved slot transitions')
  // A search attempt each tick is a fixture, not a measured SC2 autocast cadence.
  function reserve(id:string,duration:number) {
    const {claim,full}=byUnit.get(id)!.places
    const search=(opens:number)=>{
      const sites=[new Set(full),new Set(full)]
      for(let tick=0;tick<duration;tick++) {
        if(tick===opens) sites[1].clear()
        const result=claim(sites)
        if(result) return {...result,tick}
      }
      return null
    }
    assert.equal(search(duration),null)
    assert.equal(search(duration-1)?.tick,duration-1)
    const result=search(0)
    assert.ok(result && result.airport===1)
    return result.slot
  }
  const arrive=(id:string,slot:number,advanceArmy:(n:number)=>void,atTick:()=>void)=>{
    const row=byUnit.get(id)!
    const selected=row.slots.get(row.places.assignments[slot-1]!)
    assert.ok(selected,'unknown reservation')
    probe.begin(row.kind)
    for(let ticks=1;ticks<=48;ticks++) {
      kernel.advance(1n)
      advanceArmy(1)
      if(probe.done()) return {ticks,dock:selected,depart:row.depart}
      atTick()
    }
    throw Error(id+': no landing effect')
  }
  return Object.assign(arrive,{reserve})
}

