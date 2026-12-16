// Compose the Runtime owner's charge pools into the same UVB as the Vise army orders.
// One live aircraft per replay. Docking is a scenario input. Match the command's Use gate to the exported profile.
import assert from 'node:assert/strict'
import { runInNewContext } from 'node:vm'
import { galaxyFunction } from '../game/galaxy-function.mjs'
import { modkit } from '../workspace.mjs'

export async function verifyModeInputs(facts:any) {
  // Check refusal separately from the happy path to catch missing catalog gates.
  const cases: [string,(s:any,p:any)=>void][]=[
    ['wrong magazine',s=>s.drain[1].fields.Cost[0].value.Abil='Other,Execute'],
    ['wrong duration',s=>s.wait.fields.Duration=1],
    ['wrong repeat',s=>s.repeat.fields.PeriodicPeriodArray[1].value=0],
    ['wrong amount',s=>s.drain[2].fields.Cost[0].value.ChargeCountUse=2],
    ['missing weapon lock',s=>s.wait.fields.Modification.ModifyFlags=[]],
    ['missing use gate',s=>s.gate=undefined],
    ['wrong dock',s=>s.gate.nodes[s.gate.nodes[s.gate.use].operands[0]].count.link='Other'],
    ['inverted mode guard',s=>s.gate.nodes[s.gate.nodes[s.gate.use].operands[1]].kind='CRequirementAnd'],
    ['wrong initial mode',(_,p)=>p.initial=[]],
  ]
  for(const [name,mutate] of cases) {
    const profile=structuredClone(facts.GDI.profile)
    const p=profile.chargeEffects.GDIFirehawk
    mutate(p.switches[0],p)
    await assert.rejects(()=>flightChargeFixture({...facts,GDI:{profile}}),{code:'ERR_ASSERTION'},name)
  }
  console.log(cases.length,'invalid loadout profiles rejected')
}

// Execute the catalog walk from Forms against resolved fields before binding
// its cache to the UVB probe. No unit-name-to-plane table.
function readMode(forms:string,port:string,id:string,profile:any,mode:string) {
  const links=profile.abilityLists.find((r:any)=>r.id===id).links
  const catalog=new Map<string,any>()
  const scope:any={
    c_playerAny:0,c_stringCase:true,c_stringNoCase:false,
    libCCAI_port_BusyMode:[mode],libCCAI_port_BusyEquip:[],libCCAI_port_TypeName:[id],
    libCCAI_fm_ModePlane:[],libCCAI_fm_ModeType:[],libCCAI_fm_ModeDelay:[],
    libCCAI_fm_ModeFrom:[],libCCAI_fm_ModeCommand:[],
    libCCAI_fm_AbilityAt:(_:string,i:number)=>links[i],
    StringToFixed:Number,CeilingI:Math.ceil,StringLength:(s:string)=>s.length,
    StringFind:(s:string,f:string,exact:boolean)=>1+(exact?s.indexOf(f):s.toLowerCase().indexOf(f.toLowerCase())),
    StringSub:(s:string,a:number,b:number)=>s.slice(a-1,b),
    CatalogEntryClass:(ns:string,k:string)=>catalog.get(ns+'/'+k)?.typeId,
    CatalogEntryIsValid:(ns:string,k:string)=>catalog.has(ns+'/'+k),
    CatalogFieldValueGet:(ns:string,k:string,path:string)=>{
      const f=catalog.get(ns+'/'+k).fields
      if(path==='WhichUnit.Value') return f.WhichUnit.Value
      if(path==='Modification.WeaponEnableArray[0]') return f.Modification.WeaponEnableArray[0].value
      if(path==='Effect[0]') return f.Effect[0].value
      if(path==='EffectArray[0]' || path==='EffectArray[1]') return f.EffectArray[Number(path.at(-2))].value
      return f[path] ?? ''
    },
    CatalogFieldValueCount:(ns:string,k:string,path:string)=>{
      if(ns==='Unit') return links.length
      const f=catalog.get(ns+'/'+k).fields
      return path==='Modification.WeaponEnableArray' ? f.Modification.WeaponEnableArray.length : f.EffectArray.length
    },
  }
  for(const ns of ['Unit','Weapon','Effect','Abil','Behavior']) scope['c_gameCatalog'+ns]=ns
  for(const s of profile.chargeEffects[id].switches) {
    for(const row of [s.ability,s.equip,s.wait,s.expire,...s.pair,s.active,...s.weapons]) {
      catalog.set(row.namespace+'/'+row.entityId,row)
      scope['c_classId'+row.typeId]=row.typeId
    }
  }
  runInNewContext([galaxyFunction(port,'libCCAI_port_WeaponPlanes'),galaxyFunction(forms,'libCCAI_fm_ReadMode'),
    'libCCAI_fm_ReadMode(0,0)'].join('\n'),scope)
  return {waiting:scope.libCCAI_port_BusyEquip[0],plane:scope.libCCAI_fm_ModePlane[0],from:scope.libCCAI_fm_ModeFrom[0],
    ability:scope.libCCAI_fm_ModeCommand[0],delay:scope.libCCAI_fm_ModeDelay[0]}
}

export function baseChargeGate(validators:any,gate:any,leave:{chargeLink:string,max:number}) {
  let base=gate
  if(gate.typeId==='CValidatorCombine') {
    assert.equal(gate.fields.Type,'Or')
    assert.equal(gate.fields.CombineArray.length,2)
    const unupgraded=validators[gate.fields.CombineArray[0].value]
    assert.equal(unupgraded.fields.Type,'And')
    assert.equal(unupgraded.fields.CombineArray.length,2)
    base=validators[unupgraded.fields.CombineArray[0].value]
  }
  assert.equal(base.typeId,'CValidatorUnitCompareChargeUsed')
  assert.equal(base.fields.ChargeLink,leave.chargeLink)
  assert.equal(base.fields.Location,'Unit')
  assert.ok(['LT','LE'].includes(base.fields.Compare))
  assert.equal(base.fields.Value+(base.fields.Compare==='LE'?1:0),leave.max)
  return base.fields
}

export async function flightChargeFixture(facts: any,forms?:string,port?:string) {
  const get = (file: string) => import(modkit(file))
  const { quantizeFixed64Decimal } = await get('multiverse/specs/tools/uv-fixed-point.mjs')
  const rows = [...facts.Nod.profile.chargeCommands, ...facts.GDI.profile.chargeCommands]
  const units: string[] = [...new Set<string>(rows.map(row => row.units[0]))]
  const commands = rows.map(({id,units: bound,charge:c},i) => {
    assert.equal(bound.length,1,id)
    return { id, unit:'sample/unit/aircraft'+units.indexOf(bound[0]), command:0, key:1000+i,
      location:c.Location, max:c.CountMax, use:c.CountUse, start:c.CountStart ?? c.CountMax,
      chargeLink:c.Link, chargeTimeUse:String(c.TimeUse), timeStart:c.TimeStart?.toString() }
  })
  // Narrow selection: a permanent periodic source, apply-to-self, one dock
  // condition, absent buff and one or more incomplete unit charge pools.
  const modifiers = units.map((id,i) => {
    const profile = [facts.Nod.profile,facts.GDI.profile].find(p=>p.chargeEffects?.[id])
    const {effects,validators} = profile.chargeEffects[id]
    const rates = effects.filter((r:any)=>r.buff?.fields.Modification?.RateMultiplierArray?.some((a:any)=>a.index==='Charge'))
    assert.equal(rates.length,1,id)
    const {source,effect,buff}=rates[0]
    const unit='sample/unit/aircraft'+i
    assert.equal(source.typeId,'CBehaviorBuff')
    assert.equal(buff.typeId,'CBehaviorBuff')
    assert.equal(source.fields.Period,1/16)
    assert.equal(effect.fields.Chance,1)
    assert.ok(['Caster','Target'].includes(effect.fields.WhichUnit.Value) && !effect.fields.WhichUnit.Effect)
    assert.ok((effect.fields.ValidatorArray ?? []).every((r:any)=>r.value===effect.fields.AbsentDefaultTargetValidator),effect.entityId)
    assert.ok(!source.fields.Duration && !buff.fields.Duration && !buff.fields.DisableValidatorArray?.length)
    const conditions=source.fields.DisableValidatorArray.map((r:any)=>validators[r.value])
    assert.equal(conditions.length,3)
    const [dock]=buff.fields.RemoveValidatorArray
    assert.equal(buff.fields.RemoveValidatorArray.length,1)
    const landed=validators[dock.value]
    const missing=conditions.find((c:any)=>c.fields.Behavior===buff.entityId)
    for(const [row,count] of [[landed,1],[missing,0]] as const) {
      assert.equal(row.typeId,'CValidatorUnitCompareBehaviorCount')
      assert.equal(row.fields.Compare ?? 'Eq','Eq')
      assert.equal(row.fields.Value ?? 0,count)
      assert.ok(!row.fields.Negate && row.fields.WhichUnit.Value==='Target' && !row.fields.WhichUnit.Effect)
    }
    assert.ok(conditions.includes(landed))
    const any=conditions.find((c:any)=>c.typeId==='CValidatorCombine')
    assert.equal(any.fields.Type,'Or')
    const leaves=any.fields.Negate ? [any] : any.fields.CombineArray.map((a:any)=>validators[a.value])
    assert.ok(leaves.length)
    const triggers=leaves.map((leaf:any)=>{
      assert.equal(leaf.typeId,'CValidatorCombine')
      assert.equal(leaf.fields.Negate,1)
      assert.equal(leaf.fields.CombineArray.length,1)
      const full=validators[leaf.fields.CombineArray[0].value]
      assert.equal(full.typeId,'CValidatorUnitCompareChargeUsed')
      const f=full.fields
      assert.ok(f.Compare==='LE' && !f.Negate && !(f.Value ?? 0) && f.Location==='Unit')
      const cmd=commands.find(c=>c.unit===unit && c.id===f.Ability && c.chargeLink===f.ChargeLink)
      assert.ok(cmd && profile.busyBehaviors.some((b:any)=>b.charge===cmd.id && b.behavior===landed.fields.Behavior))
      return cmd
    })
    return {unit,behavior:buff.entityId,multiplier:buff.fields.Modification.RateMultiplierArray.find((a:any)=>a.index==='Charge').value,
      dock:landed.fields.Behavior,triggers}
  })
  // Offline projection of the unupgraded, dock-only two-mode command.
  // Negative ChargeTimeUse may reset progress instead of suspending the clock.
  // Run both hypotheses. Neither result qualifies as native SC2 observation.
  const loadouts = units.flatMap((id,i)=>{
    const profile = [facts.Nod.profile,facts.GDI.profile].find(p=>p.chargeEffects?.[id])
    const {initial,switches,validators}=profile.chargeEffects[id]
    if(!switches?.length) {
      assert.ok(!profile.busyBehaviors.some((b:any)=>b.mode && commands.some(c=>c.unit==='sample/unit/aircraft'+i && c.id===b.charge)),id)
      return []
    }
    assert.equal(initial.length,1)
    assert.equal(switches.length,2)
    const ammo=(mode:string)=>{
      const row=profile.busyBehaviors.find((b:any)=>b.mode===mode)
      const cmd=commands.find(c=>c.id===row?.charge && c.unit==='sample/unit/aircraft'+i)
      assert.ok(cmd && cmd.use===1 && cmd.start===0)
      return cmd
    }
    const sequence=(effect:any,times:number[])=>{
      assert.equal(effect.typeId,'CEffectCreatePersistent')
      assert.equal(effect.fields.PeriodCount,times.length)
      assert.deepEqual(effect.fields.PeriodicPeriodArray.map((p:any)=>p.value*16),times)
    }
    assert.equal(switches.filter((s:any)=>s.active.entityId===initial[0]).length,1)
    return switches.map((s:any)=>{
      const {ability,equip,wait,pair,active,start,steps,drain,repeat,cycle}=s
      assert.ok(s.requirement && s.gate?.use,ability.entityId)
      const gateNodes=s.gate.nodes
      const root=gateNodes[s.gate.use]
      assert.equal(root?.kind,'CRequirementAnd')
      assert.equal(root.operands.length,2)
      const docked=gateNodes[root.operands[0]]
      const absent=gateNodes[root.operands[1]]
      assert.equal(absent?.kind,'CRequirementNot')
      assert.equal(absent.operands.length,1)
      const target=gateNodes[absent.operands[0]]
      for (const node of [docked,target]) {
        assert.equal(node?.kind,'CRequirementCountBehavior')
        assert.equal(node.count?.state,'CompleteOnlyAtUnit')
        assert.ok(!node.count.unlock && !node.operands.length)
      }
      assert.equal(docked.count.link,modifiers[i].dock)
      assert.equal(target.count.link,active.entityId)
      assert.ok(wait.fields.Modification.ModifyFlags.some((r:any)=>r.index==='DisableWeapons' && r.value===1))
      const cooldown=ability.fields.Cost[0].value.Cooldown
      assert.equal(cooldown.TimeUse,wait.fields.Duration)
      assert.equal(cooldown.Location,'Unit')
      const ticks=16*wait.fields.Duration
      assert.ok(Number.isSafeInteger(ticks) && ticks>0)
      assert.deepEqual(pair.map((e:any)=>e.typeId),['CEffectApplyBehavior','CEffectRemoveBehavior'])
      for(const e of [equip,...pair]) assert.equal(e.fields.WhichUnit.Value,'Caster')
      assert.equal(pair[0].fields.Behavior,active.entityId)
      const enter=ammo(active.entityId), leave=ammo(pair[1].fields.BehaviorLink)
      assert.notEqual(enter.key,leave.key)
      assert.ok(steps.length===2 || (steps.length===3 && steps[2].typeId==='CEffectApplyBehavior'))
      sequence(start,steps.map(()=>0))
      assert.equal(steps[0].typeId,'CEffectSet')
      assert.ok(!steps[0].fields.EffectArray?.length)
      sequence(steps[1],[0,0,1])
      sequence(repeat,[0,1])
      assert.deepEqual(cycle.map((e:any)=>e.entityId),[drain[2].entityId,drain[0].entityId])
      assert.equal(drain[0].typeId,'CEffectUserData')
      assert.ok(drain[0].fields.ValidateMax>=leave.max)
      const gate=validators[drain[0].fields.ValidatorArray[0].value]
      baseChargeGate(validators,gate,leave)
      for(const op of drain.slice(1)) {
        assert.equal(op.typeId,'CEffectModifyUnit')
        assert.equal(op.fields.ImpactUnit.Value,'Caster')
        assert.equal(op.fields.Cost[0].value.Abil,leave.id+',Execute')
      }
      assert.equal(drain[1].fields.Cost[0].value.ChargeTimeUse,-Number(leave.chargeTimeUse))
      assert.equal(drain[2].fields.Cost[0].value.ChargeCountUse,1)
      const cache=forms && port ? readMode(forms,port,id,profile,active.entityId) : undefined
      if(cache) {
        assert.equal(cache.waiting,wait.entityId)
        assert.equal(cache.ability,ability.entityId)
        assert.equal(cache.from,pair[1].fields.BehaviorLink)
        assert.equal(cache.delay,ticks/16)
      }
      return {id,cache,ability:ability.entityId,mode:active.entityId,initial:initial[0]===active.entityId,enter,leave,ticks}
    })
  })
  const abilities={revision:facts.$catalog.sha256,rows:[...facts.Nod.profile.abilityLists,...facts.GDI.profile.abilityLists]}
  const types=units.map((nativeId,i)=>({nativeId,address:'sample/unit/aircraft'+i}))
  const schema = {uv:{format:'UVD',version:'1.0'},namespace:'sample',role:'kind-schema',
    kinds:[{kind:'unit',version:1,fields:[{name:'healthMax',type:'fixed64',required:true}]}]}
  const authored = {uv:{format:'UVD',version:'1.0'},namespace:'sample',role:'definitions',
    definitions:units.map((_,i)=>({kind:'unit',kindVersion:1,name:'aircraft'+i,fields:{healthMax:quantizeFixed64Decimal('80')}}))}
  const refs = {uv:{format:'UVS',version:'1.5'},namespace:'test.refs',charts:[{name:'state',initialState:'idle',
    variables:[{name:'player',type:'ref',refKind:'player',initial:{address:'sample/player/one'}}],states:[{name:'idle',on:[]}]}]}
  return {
    units, commands, modifiers, loadouts,
    modeProbe:`
int pendingMode;
int equipDue;
int draining;
int drainStart;
int drainNext;
bool pauseUnused;
void sim_ModeStart(int initial, int unused, bool suspend) {
    mode = initial;
    pauseUnused = suspend;
    if (suspend) { FlightRate(unused,0); }
}
bool sim_Equip(int next) {
    int slot;
    if (pendingMode != 0 || draining != 0 || UnitBehaviorCount(1,next) > 0) { return false; }
    slot = 8;
    while (slot < 8 + libCCAI_port_BusyCount[1] && libCCAI_port_BusyMode[slot] != next) { slot += 1; }
    if (slot >= 8 + libCCAI_port_BusyCount[1] || UnitBehaviorCount(1,libCCAI_port_BusyLink[slot]) == 0) { return false; }
${loadouts.map(s=>'    if (mode == '+s.leave.key+' && next == '+s.enter.key+') { preparing = libCCAI_port_BusyEquip[slot]; pendingMode = next; equipDue = FlightTick() + '+s.ticks+'; return true; }').join('\n')}
    return false;
}
int sim_EquipStep() {
    int now = FlightTick();
    if (pendingMode != 0 && now >= equipDue) {
        draining = mode;
        mode = pendingMode;
        pendingMode = 0;
        preparing = 0;
        drainNext = now;
        drainStart = now;
        if (pauseUnused) { FlightRate(draining,0); FlightRate(mode,1); }
    }
    if (draining != 0 && now == drainNext) {
        if (now == drainStart + 1) { FlightUse(draining); }
        if (FlightUse(draining)) { drainNext += 1; }
        else { draining = 0; }
    }
    return mode;
}
bool sim_Equipping() { return pendingMode != 0; }
`,
    bindings(captured:any) {
      const fn=(name:string)=>captured.modules[0].functions.find((f:{name:string})=>f.name===name)
      return {
        units:{natives:{UnitGetType:fn('UnitGetType')},selection:{types,players:[{nativeId:1,address:'sample/player/one'}]}},
        charges:{natives:{UnitAbilityExists:fn('UnitAbilityExists'),UnitAbilityChargeInfo:fn('UnitAbilityChargeInfo')},
          commands,capacity:commands.length,abilities,modifiers},
      }
    },
    inputs(program:any) {
      return [undefined,schema,authored,undefined,undefined,[],[],[...program.unitScenarios,
        program.chargeStorage.scenario({packageId:'sample/world',path:'pure.uvb'}),{path:'refs.uvs.json',document:refs}]]
    },
    helpers:`
function flightTick():i64 return mv.world.tick() end
function flightRate(k:i64,rate:i64):void
  sc2ChargeSetRate(mv.option.requireEntity(flightUnit()),k,rate)
end
function flightUse(k:i64):boolean
  return sc2ChargeSpend(mv.option.requireEntity(flightUnit()),k)
end
function flightPeriodic(e:EntityRef,docked:boolean):void
  local d:DefRef=mv.entity.def(e)
${modifiers.map((m,i)=>`  if d==mv.scenario.requireDef("sc2.charges/state/unit${i}") then
    if not docked then sc2ChargeBehavior(e,${i},false)
    elseif ${m.triggers.map((c:any)=>'sc2ChargeCount(e,'+c.key+')<'+c.max).join(' or ')} then sc2ChargeBehavior(e,${i},true) end
  end`).join('\n')}
end
function flightSpawn(t:i64):EntityRef
  local d:DefRef=mv.scenario.requireDef("sc2.charges/state/unit0")
${units.map((_,i)=>`  if t==${i} then d=mv.scenario.requireDef("sc2.charges/state/unit${i}") end`).join('\n')}
  local e:EntityRef=mv.entity.create(d,mv.scenario.requirePlayer("test.refs/state/player"),mv.pos("main",Fixed("2"),Fixed("0"),Fixed("3")))
  sc2ChargeBirth(e)
  return e
end
function flightUnit():OptionalEntityRef
  local row:NativeSc2ChargeRow=sc2ChargeRows[0]
  return row.target
end
function flightName(k:i64):NativeSc2String
${commands.map(c=>'  if k=='+c.key+' then return sc2StringValue('+JSON.stringify(c.id)+') end').join('\n')}
  mv.require(mv.control.check(false,"flight-unknown-command"))
  return sc2NullString()
end
function flightCommand(k:i64):NativeSc2Abilcmd
  return {key=k}
end`,
  }
}

