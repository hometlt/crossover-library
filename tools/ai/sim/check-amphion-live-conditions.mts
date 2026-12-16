import assert from 'node:assert/strict'
import {readFile,writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {pathToFileURL} from 'node:url'
const [root,input,wasmPath,output,ai,factsPath,race='Xayi',mode]=process.argv.slice(2)
assert.ok(mode===undefined||mode==='--combat')
const mk=path=>import(pathToFileURL(root+'/'+path).href)
const base='modkit-extensions-blizzard/starcraft2/modules/'
const rt='multiverse/runtime/'
const {lowerSc2CatalogEntries}=await mk(base+'runtime/services/galaxy-catalog-entry.ts')
const {createSc2SourceProfile}=await mk(base+'runtime/services/galaxy-source-profile.ts')
const {captureGalaxyRuntimeSources,projectGalaxyRuntime}=await mk(base+'galaxy/services/runtime/boolean-projection.ts')
const {compileLuau}=await mk(rt+'compiler/index.ts')
const {linkPrivateLuauLibrary}=await mk(rt+'compiler/link-library.ts')
const {encodeUvb}=await mk('multiverse/specs/tools/uvb-binary.mjs')
const {verifiedScalarComposition}=await mk(rt+'test/verified-composition.ts')
const {compileVerifiedScalarBindings}=await mk(rt+'host/bindings.ts')
const {KernelRecorder}=await mk(rt+'test/kernel-recorder.ts')
const {assertChromeReplay}=await mk(rt+'test/kernel-replay.ts')
const {limits}=await mk(rt+'test/scenario.ts')
const registry=JSON.parse(await readFile(root+'/multiverse/specs/runtime/intrinsics.v1.json','utf8'))
const catalogBytes=await readFile(input)
const map=JSON.parse(catalogBytes.toString('utf8'))
const factsBytes=await readFile(factsPath)
const facts=JSON.parse(factsBytes.toString('utf8'))
const port=await readFile(ai+'/EnginePortSC2.galaxy','utf8')
const army=await readFile(ai+'/Army.galaxy','utf8')
const roles=await readFile(ai+'/PortRoles.galaxy','utf8')
const {getCapturedGalaxyType}=await mk(base+'galaxy/services/runtime/boolean-projection.ts')
const controls={
 Xayi:{ability:'CatalystPitResearch',maker:'CatalystPit',link:'SunkenWarren',structure:'SunkenWarren'},
 Zerg:{ability:'SpireResearch',maker:'Spire',link:'Alias_Lair',structure:'Lair',alternate:'Hive'}
}
const control=controls[race]
assert.ok(control,'Expected Xayi or Zerg')
const {ability,maker,link,structure,alternate}=control
const research=facts[race].studies.filter(r=>r.maker===maker&&r.command.startsWith(ability+','))
const alias=link!==structure
const unitCatalog=map.catalogs.find(c=>c.name==='Unit')
const techMembers=alias?unitCatalog.techAliases.filter(row=>row.aliases.includes(link)):[{id:structure,aliases:[]}]
assert.ok(techMembers.some(row=>row.id===structure))
if(alternate)assert.ok(techMembers.some(row=>row.id===alternate))
const catalogs=map.catalogs.filter(c=>['Abil','Unit','Requirement','RequirementNode'].includes(c.name)).map(c=>{
 const ids={Abil:[ability],Unit:techMembers.map(row=>row.id)}[c.name]
 if(ids===undefined)return c
 const selected=new Set(ids)
 const classes=c.classes.map(g=>({...g,ids:g.ids.filter(id=>selected.has(id))})).filter(g=>g.ids.length)
 assert.equal(classes.reduce((total,g)=>total+g.ids.length,0),ids.length)
 if(c.name==='Abil')assert.equal(classes[0].scope,'CAbilResearch')
 return {...c,ids,classes}
})
const abil=catalogs.find(c=>c.name==='Abil')
const rows=research.map(r=>({id:ability,scope:'CAbilResearch',command:Number(r.command.split('Research').at(-1))-1,
 product:r.upgrade,minerals:r.price[0],vespene:r.price[1],requirements:r.requirement}))
const data=lowerSc2CatalogEntries(catalogs,undefined,true,undefined,
 {kind:'production-info',revision:abil.revision,rows:[{id:ability,scope:'CAbilResearch',count:rows.length}]},
 {revision:abil.revision,rows})
const readSource=name=>{
 const found=port.match(new RegExp('^\\w+ libCCAI_port_'+name+'\\([^;\\n]*\\) \\{[^]*?^\\}','m'))
 assert.ok(found,name)
 return found[0]
}
const classConstants=map.catalogs.filter(c=>['Abil','RequirementNode'].includes(c.name)).flatMap(c=>
 c.classes.filter(g=>['CAbilBuild','CAbilResearch','CAbilTrain','CAbilWarpTrain','CRequirementNot','CRequirementOr',
 'CRequirementCountUnit','CRequirementCountUpgrade','CRequirementCountBehavior'].includes(g.scope))
 .map(g=>'const int c_classId'+g.scope+' = '+g.ordinal+';'))
const roleConstants=roles.match(/^const int libCCAI_(?:COND_\w+|MAKE_Attach|MAKE_Research) = \d+;/gm)
const globals=port.match(/^(?:bool|int|string)(?:\[\d+\])? libCCAI_port_(?:Cond\w+|Make(?:Abil|Command|OwnerOf|First|Total|KindOf|ProductOf|CostAOf|CostBOf)|TypeName|UpgName|UpgTotal);/gm)
const techCan=army.match(/^bool libCCAI_gf_TechCan\([^;\n]*\) \{[^]*?^\}/m)?.[0]
assert.ok(techCan)
// Per free lab, offer the gated second level first, then the first
// level and an independent branch. All choices are made by Army.galaxy.
const candidates=[1,0,3].map(index=>rows[index])
const spend=army.match(/^void libCCAI_gf_TechSpend\([^;\n]*\) \{[^]*?^\}/m)?.[0]
assert.ok(spend)
const spendGlobals=army.match(/^int\[16\] libCCAI_(?:TechSpendAt|StudyUntil|TechResearched);/gm)
assert.equal(spendGlobals.length,3)
const readySpend=spend.replace('int count)', 'int count, unit lab)')
 .replace('libCCAI_port_OrderResearchRecipe(u,','libCCAI_port_OrderResearchRecipe(lab,')
const orderRecipe=readSource('OrderResearchRecipe').replace('int uid,','unit lab,').replace('libCCAI_port_UnitBy(uid)','lab')
const source=[
 ...classConstants,...roleConstants,...globals,
 ...catalogs.map(c=>'const int c_gameCatalog'+c.name+' = '+c.index+';'),
 `
const int c_playerAny = 16;
const bool c_stringCase = true;
const int c_techCountCompleteOnly = 4;
const int c_techCountQueuedOrBetter = 7;
const int c_orderQueueReplace = 0;
const int c_unitStateUnderConstruction = 0;
native string CatalogFieldValueGet(int catalog,string entry,string field,int player);
native int CatalogFieldValueCount(int catalog,string entry,string field,int player);
native bool CatalogEntryIsValid(int catalog,string entry);
native int CatalogEntryClass(int catalog,string entry);
native string CatalogEntryScope(int catalog,string entry);
native bool CatalogFieldExists(string scope,string field);
native string IntToString(int value);
native int StringFind(string source,string needle,bool caseSensitive);
// The fixture supplies the known unit and upgrade IDs to the port.
int libCCAI_port_TypeByLink(string id){if(id=="${link}"){return 9;}return 0;}
int libCCAI_port_UpgradeOf(string id){if(id=="${research[0].upgrade}"){return 7;}return 0;}
bool libCCAI_port_NameIs(string id,string link){return id==link;}
int libCCAI_port_MakeAt(int type,int entry){if(type==10 && entry>=0 && entry<3){return entry+1;}return -1;}
native int TechTreeUnitCount(int player,string id,int state);
native int TechTreeUpgradeCount(int player,string id,int state);
native abilcmd AbilityCommand(string id,int index);
native order Order(abilcmd command);
native bool UnitIssueOrder(unit maker,order job,int mode);
${alias?'native int TechTreeUnitAliasCount(int player,string id,int state);':'int TechTreeUnitAliasCount(int player,string id,int state){return 0;}'}
unit libCCAI_port_UnitBy(int uid){return null;}
bool UnitHasBehavior2(unit who,string name){return false;}
unit UnitAddOnChild(unit who,int slot){return null;}
bool UnitIsAlive(unit who){return false;}
bool UnitTestState(unit who,int state){return false;}
string UnitGetType(unit who){return "${maker}";}
`,
 ...['ProductionInfo','WarpInfo','ReadCondAlternatives','ReadConds','MakeConds','CondLeafMet','CondMet'].map(readSource),
 techCan,...spendGlobals,
 `
bool automatic;
bool Auto(bool enabled){automatic=enabled;return automatic;}
bool Enabled(){return automatic;}
int clockSeconds;
int availableMoney;
int availableGas;
int libCCAI_port_Time(){return clockSeconds;}
int libCCAI_port_UnitAt(int p,int index){return 0;}
int libCCAI_port_UnitQueue(int uid){return 0;}
int libCCAI_port_UnitExactType(int uid){return 10;}
bool libCCAI_port_UnitReady(int uid){return true;}
int libCCAI_port_TypeMakes(int type){return 3;}
int libCCAI_port_TypeCost(int type,int kind){return 0;}
int libCCAI_port_TypeOf(string id){if(id=="${maker}"){return 10;}return 0;}
int libCCAI_port_MakeFind(int t,int product,int kind){return -1;}
int libCCAI_gf_ArmyMoney(int player,int keep){return availableMoney-keep;}
int libCCAI_gf_EcoSpendableGas(int player){return availableGas;}
bool libCCAI_gf_TechStudyPending(int player,int uid,int type,int entry){return false;}
bool libCCAI_gf_TechStudyWait(int player,int lab,int count,int gas,bool pending){return false;}
bool libCCAI_port_Give(unit u,order job){return UnitIssueOrder(u,job,c_orderQueueReplace);}
${readSource('UpgradeQueued')}
bool libCCAI_port_UpgradeBegun(int player,int upgrade){return libCCAI_port_UpgradeQueued(player,upgrade);}
`,
 ...['MakeKind','MakeCost','MakeProduct'].map(readSource),orderRecipe,readySpend,
 `
int Spend(unit lab,int now,int money,int gas,int keep){
 clockSeconds=now;
 availableMoney=money;
 availableGas=gas;
 libCCAI_gf_TechSpend(1,keep,1,lab);
 return libCCAI_TechResearched[1];
}
bool Read(){
 libCCAI_port_UpgTotal=9;
 ${candidates.map((r,i)=>`
 libCCAI_port_MakeKindOf[${i+1}]=libCCAI_MAKE_Research;
 libCCAI_port_MakeOwnerOf[${i+1}]=10;
 libCCAI_port_MakeAbil[${i+1}]="${r.id}";
 libCCAI_port_MakeCommand[${i+1}]=${r.command};
 libCCAI_port_MakeCostAOf[${i+1}]=${r.minerals};
 libCCAI_port_MakeCostBOf[${i+1}]=${r.vespene};
 libCCAI_port_MakeProductOf[${i+1}]=${[8,7,9][i]};
 libCCAI_port_UpgName[${[8,7,9][i]}]="${r.product}";`).join('\n')}
 libCCAI_port_ReadConds(1);
 return libCCAI_port_CondTotal[1]==2 &&
  libCCAI_port_CondKindOf[4]==libCCAI_COND_Have && libCCAI_port_CondWhatOf[4]==9 &&
  libCCAI_port_CondNameOf[4]=="${link}" &&
  libCCAI_port_CondKindOf[5]==libCCAI_COND_Upgrade && libCCAI_port_CondWhatOf[5]==7 &&
  libCCAI_port_CondNameOf[5]=="${research[0].upgrade}";
}
bool Ready(int player){
 return libCCAI_gf_TechCan(player,-1,10,0);
}
bool IssueFirst(unit lab){
 return UnitIssueOrder(lab,Order(AbilityCommand("${ability}",0)),c_orderQueueReplace);
}
bool IssueNext(int player,unit lab){
 if(!Ready(player)){return false;}
 return UnitIssueOrder(lab,Order(AbilityCommand("${ability}",1)),c_orderQueueReplace);
}
`].join('\n')
const captured=captureGalaxyRuntimeSources([{fileName:'amphion-readconds.galaxy',includeNames:[],text:source}],{root:'amphion-readconds.galaxy',prelude:[]})
assert.equal(captured.state,'admitted',JSON.stringify(captured).slice(0,1000))
const fn=name=>captured.value.modules[0].functions.find(row=>row.name===name)
const values=Object.fromEntries(['CatalogFieldValueGet','CatalogFieldValueCount','CatalogEntryIsValid','CatalogEntryClass','CatalogEntryScope','CatalogFieldExists','IntToString','StringFind'].map(name=>[name,fn(name)]))
const {prepareSc2ResearchProfile,lowerSc2ResearchQueue}=await mk(base+'runtime/services/galaxy-research-natives.ts')
const {SyntaxKind}=await mk(base+'galaxy/language-core/types.ts')
const natives=Object.fromEntries(['TechTreeUnitCount','TechTreeUpgradeCount','AbilityCommand','Order','UnitIssueOrder',
 ...(alias?['TechTreeUnitAliasCount']:[])].map(name=>[name,fn(name)]))
const players={capacity:1,active:[1,2],players:[{nativeId:1,address:'sample/player/one'},{nativeId:2,address:'sample/player/two'}]}
const owner={packageId:'sample/world',path:'pure.uvb'}
const ns=data.schema.namespace
const lab=ns+'/unit/lab'
const techUnits=techMembers.map((row,index)=>({...row,def:ns+'/unit/condition-'+index}))
const structureDef=id=>techUnits.find(row=>row.id===id).def
const technologies=new Map(research.map((r,i)=>[r.upgrade,ns+'/research/upgrade-'+i]))
const jobs=prepareSc2ResearchProfile(research,{units:new Map([[maker,lab]]),technologies})
const queue=lowerSc2ResearchQueue({owner,players:players.players.map(p=>p.address),recipes:jobs.recipes})
const train={producers:4,research:jobs.commands,
 techUnits,
 entries:[{ability:'UnusedControlTrain',index:0,producer:lab,product:lab,productId:maker,minerals:0,vespene:0,loops:1,queue:1,spawn:{dx:'0',dy:'-1'}}]}
const {quantizeSignedFixedDecimal}=await mk('multiverse/specs/tools/uv-fixed-point.mjs')
const profile=createSc2SourceProfile({captured:captured.value,nullableStrings:true,stringConcatenation:true,
 quantizeNativeDecimal:s=>quantizeSignedFixedDecimal(s,{fractionalBits:12,totalBits:32,rounding:'nearest-even'}),
 values,catalogIndices:data.indices,catalogClasses:data.classes,catalogScopeFields:true,catalogValueFields:data.catalogValueFields,
 morphCatalogIndex:data.morphCatalogIndex,productionInfo:data.productionInfo,productionCommands:data.productionCommands,
 nullDefaultKinds:[SyntaxKind.AbilcmdKeyword,SyntaxKind.OrderKeyword],
 players:{natives:{},selection:players},train:{natives,selection:train}})
const entries=['Read','Ready','IssueFirst','IssueNext','Spend','Auto','Enabled'].map(fn)
const {createAuthoredGalaxyProfile}=await mk(base+'runtime/services/galaxy-authored-profile.ts')
const {SIGNED32_ARITHMETIC_LUAU_SOURCE}=await mk(rt+'compiler/signed-integer.ts')
const authored=createAuthoredGalaxyProfile(captured.value)
const admission={...profile.admission,numericOperation:w=>{
 const authoredOperation=authored.admission.numericOperation(w)
 return authoredOperation.state==='admitted'?authoredOperation:profile.admission.numericOperation(w)
}}
const projection=projectGalaxyRuntime({captured:captured.value,entrypoints:entries,admission})
assert.equal(projection.state,'projected',JSON.stringify(projection.refusals))
const symbol=name=>projection.functions.find(row=>row.declaration===fn(name)).symbol
const namespace='amphion.readconds'
const luau=await linkPrivateLuauLibrary([SIGNED32_ARITHMETIC_LUAU_SOURCE,profile.helpers,queue.luau].join('\n'),projection.luau+`
function review(keep:i64):i64
 local p:PlayerRef=sc2PlayerRef(1)
 local labs:EntityGroup=mv.query.entities({def=mv.option.requireDef(mv.query.def("${lab}")),player=p})
 local i:i64=0
 while i<mv.group.length(labs) do
  local building:EntityRef=mv.group.get(labs,i)
  if not sc2ResearchBusy(building) and mv.production.count(building)==0 then
   return ${symbol('Spend')}(mv.option.entity(building),mv.world.tick()/16,mv.math.fixedToI64(mv.player.resource(p,"minerals")),mv.math.fixedToI64(mv.player.resource(p,"vespene")),keep)
  end
  i=i+1
 end
 return -1
end
function tick():void
 sc2ResearchTick()
 if mv.world.tick()%16==0 and ${symbol('Enabled')}() then
  local count:i64=review(0)
 end
end
function place(d:DefRef,p:PlayerRef,at:Pos):EntityRef return mv.entity.create(d,p,at) end
function destroy(e:EntityRef):boolean return mv.entity.destroy(e,"readconds control") end
function fund(p:PlayerRef):void
 mv.require(mv.player.setResource(p,"minerals",Fixed(500)))
 mv.require(mv.player.setResource(p,"vespene",Fixed(500)))
end
function bank(p:PlayerRef,gas:boolean):Fixed
 if gas then return mv.player.resource(p,"vespene") end
 return mv.player.resource(p,"minerals")
end
function pending(p:PlayerRef,d:DefRef):boolean return sc2ResearchPending(p,d) end
function completed(p:PlayerRef,d:DefRef):boolean return mv.player.techUnlocked(p,d) end
`,['sc2TrainCompleted'])
const stores=[profile.trainStorage,profile.playerStorage]
const arrays=[...projection.compileEnvironment.arrayTypes,...queue.arrayTypes,...stores.flatMap(s=>s.arrayTypes)]
const constants=projection.compileEnvironment.constants
const names=new Set(constants.map(c=>c.name))
const variables=[]
const scenarioBindings=profile.globals.filter(g=>!names.has(g.target)&&new RegExp('\\b'+g.target+'\\b').test(luau)).map(({variable,target})=>{
 const shape=getCapturedGalaxyType(captured.value,variable)
 const array=!!variable.arrayDimensions?.length
 const admitted=array?profile.admission.storage({declaration:variable,type:shape}):profile.admission.type(shape,variable)
 assert.equal(admitted.state,'admitted',variable.name)
 const type=array?admitted.value.name:admitted.value==='boolean'?'bool':admitted.value
 const definition=arrays.find(a=>a.name===type)
 const defaults={i64:'0',bool:false,boolean:false,NativeSc2String:{}}
 const initial=array?Array(definition.dimensions[0]).fill(defaults[definition.elementType]):defaults[type]
 const name=variable.name.replaceAll('_','').toLowerCase()
 variables.push({name,type,initial,...(array||type==='NativeSc2String'?{typeOwner:owner}:{})})
 return {name:target,type:array?'array:'+type:type==='NativeSc2String'?'record:'+type:admitted.value,address:'sample/main/'+name}
})
const scenario={uv:{format:'UVS',version:'1.7'},namespace:'sample',charts:[{name:'main',initialState:'idle',variables,states:[{name:'idle',on:[]}]}]}
const queueScenario={...scenario,namespace:'sc2-combat',charts:[queue.chart]}
const module=compileLuau(luau,{namespace,file:'amphion-readconds.luau',constants:[...constants,...stores.flatMap(s=>s.constants)],
 arrayTypes:arrays,scenarioBindings:[...scenarioBindings,...queue.scenarioBindings,...stores.flatMap(s=>s.bindings)]})
const bytes=encodeUvb(module)
const world=JSON.parse(await readFile(root+'/multiverse/specs/world/fixtures/uvw-players.uvw.json','utf8'))
world.spaces[0].players.push({slot:2,address:'sample/player/two',name:'Player Two'})
world.spaces[0].startPositions=[]
const {quantizeFixed64Decimal:q}=await mk('multiverse/specs/tools/uv-fixed-point.mjs')
const schema={...data.schema,kinds:[...data.schema.kinds,{kind:'unit',version:1,fields:[{name:'healthMax',type:'fixed64',required:true}]},{kind:'research',version:1,fields:[]}]}
const defs={...data.definitions,definitions:[...data.definitions.definitions,
 ...[lab,...techUnits.map(row=>row.def)].map(address=>({kind:'unit',kindVersion:1,name:address.split('/').at(-1),fields:{healthMax:q('1000')}})),
 ...research.map((_,i)=>({kind:'research',kindVersion:1,name:'upgrade-'+i,fields:{}}))]}
// Match Amphion's ownership and ordering: the combat tick drives the world,
// then melee handles world.tick-ended and commits completed technologies.
const armorStudy=research[3]
const split=mode==='--combat'
if(split)assert.equal(armorStudy.lifeArmorBonus,1,'Expected explicit +1 life armor in battle facts')
const combatNS='amphion.combat'
const additional=[]
let probe
if(split){
 const {armorProbeSlice,armorProbeTargets}=await mk(rt+'tools/amphion-armor-probe.mjs')
 const {amphionCombatProgram}=await mk(rt+'tools/amphion-combat.mjs')
 const {types,recipients,eligible}=armorProbeTargets(facts[race],armorStudy)
 const ids=recipients.filter(eligible)
 assert.ok(ids.length)
 probe=armorProbeSlice(types,ids,ns)
 const combat=amphionCombatProgram({selected:probe.selected,documents:[probe.schema,probe.authored]},
  {packageId:owner.packageId,path:'combat.uvb'},undefined,8,undefined,undefined,
  {externalQueue:true,studies:research,definitions:{units:probe.units,technologies}})
 const battle=compileLuau(combat.luau+`
function spawn(d:DefRef,p:PlayerRef,at:Pos):EntityRef
 local e:EntityRef=mv.entity.create(d,p,at)
 local armed:boolean=sc2CombatAttachUnit(e)
 return e
end
function life(e:EntityRef):Fixed return mv.entity.health(e) end`,
  {namespace:combatNS,file:'combat.luau',arrayTypes:combat.arrayTypes,scenarioBindings:combat.scenarioBindings})
 additional.push({path:'combat.uvb',bytes:encodeUvb(battle),requires:battle.requires.intrinsics})
 scenario.charts[0].states[0].on.push({event:'world.tick-ended',actions:[{kind:'uvb',module:namespace,function:'tick',args:[]}]})
 queueScenario.charts.push(...combat.scenario.charts)
 schema.kinds.splice(data.schema.kinds.length,2,...probe.schema.kinds)
 for(const d of defs.definitions.filter(d=>d.kind==='unit'))d.fields={life:q('1000')}
 defs.definitions.push(...probe.authored.definitions)
}
const {receipt}=await verifiedScalarComposition(true,false,{bytes,requires:module.requires.intrinsics,
 registry,granted:['read','mutate','control','present']},true,scenario,world,schema,defs,
 {schemaVersion:2,worldMutation:'none',tickDriver:split?{module:combatNS,function:'sc2CombatTick'}:{module:namespace,function:'tick'}},undefined,[],additional,
 [{path:'research.uvs.json',document:queueScenario},...stores.map((s,i)=>({path:'native-'+i+'.uvs.json',document:s.scenario(owner,namespace).document}))])
const binding=await compileVerifiedScalarBindings(receipt)
const wasm=new Uint8Array(await readFile(wasmPath))
const recorder=new KernelRecorder()
const kernel=await recorder.instantiate(wasm)
const passes=[]
try{
 kernel.initialize(binding.bytes,1n,{...limits,ticksPerCall:5000n,snapshotBytes:Math.min(4*1024*1024,kernel.maximumSnapshotBytes())})
 const call=(name,...args)=>kernel.execute(namespace+'/'+name,args,1000000)
 const galaxy=(name,...args)=>call(symbol(name),...args)
 const check=(name,actual,expected)=>{assert.equal(actual,expected,name);passes.push({name,result:String(actual)})}
 const player={playerRef:BigInt(binding.playerIds.get('sample/player/one'))}
 const otherPlayer={playerRef:BigInt(binding.playerIds.get('sample/player/two'))}
 const def=address=>({defRef:binding.definitionIds.get(address)})
 const place=(address,side,x)=>call('place',def(address),side,{pos:{space:'main',x:BigInt(q(x)),y:0n,z:BigInt(q('2'))}})
 const maker=place(lab,player,'2')
 const optional={optionalEntityRef:maker.entityRef}
 const stock=gas=>call('bank',player,gas).fixed64
 const completion=index=>call('completed',player,def(jobs.commands[index].technology))
 const ready=()=>galaxy('Ready',1n)
 const spend=(keep=0n)=>call('review',keep)
 const pending=index=>call('pending',player,def(jobs.commands[index].technology))
 const next=()=>galaxy('IssueNext',1n,optional)
 const step=()=>{
  kernel.advance(1n)
  if(split)assert.equal(kernel.react().pending,0)
 }
 const strike=(phase,id,side,bonus)=>{
  const saved=kernel.snapshot()
  const battle=(fn,...args)=>kernel.execute(combatNS+'/'+fn,args,1000000)
  const spawn=(unit,p,x)=>battle('spawn',def(probe.units.get(unit)),p,
    {pos:{space:'main',x:BigInt(q(x)),y:0n,z:BigInt(q('5'))}})
  const victim=spawn(id,side,'7')
  spawn('probe',side===player?otherPlayer:player,'6')
  const life=()=>battle('life',victim).fixed64
  const start=life()
  step()
  step()
  const damage=start-life()
  check(phase+' '+id+(side===player?' owner':' opponent'),Number(damage)/2**32,6-probe.target(id).armor-bonus)
  kernel.restore(saved)
 }
 const finishRecipe=index=>{
  for(let i=1;i<jobs.recipes[index].ticks;i++)step()
  check('level '+(index+1)+' incomplete one tick before deadline',completion(index),false)
  step()
  check('level '+(index+1)+' completed at deadline',completion(index),true)
 }
 check('decoded prerequisites',galaxy('Read'),true)
 call('fund',player)
 place(structureDef(structure),otherPlayer,'3')
 check('opponent structure does not satisfy gate',next(),false)
 const firstStructure=place(structureDef(structure),player,'4')
 check('own structure without upgrade',next(),false)
 check('blocked orders did not debit minerals',stock(false),BigInt(q('500')))
 const before=kernel.snapshot()
 check('activate scheduled planner',galaxy('Auto',true),true)
 for(let t=1;t<16;t++)step()
 check('no order before review',pending(0),false)
 step()
 check('tick selected first level',pending(0),true)
 for(let t=1;t<jobs.recipes[0].ticks;t++)step()
 check('no early second level',pending(1),false)
 const deadline=kernel.snapshot()
 step()
 check('tick completed first level',completion(0),true)
 check('tick ordered next level on completion',pending(1),true)
 check('tick charged exact price',stock(true),BigInt(q('225')))
 kernel.restore(deadline)
 check('lose prerequisite one tick before review',call('destroy',firstStructure),true)
 step()
 check('tick blocked level two',pending(1),false)
 check('tick redirected to armor',pending(3),true)
 if(split){
  const ids=probe.selected.filter(id=>id!=='probe')
  const end=jobs.recipes[3].ticks
  for(let i=0;i<end-2;i++)step()
  strike('before end-of-tick unlock',ids[0],player,0)
  step()
  check('armor still pending before deadline',pending(3),true)
  strike('first impact after unlock',ids[0],player,armorStudy.lifeArmorBonus)
  step()
  check('armor unlocked in melee',completion(3),true)
  for(const id of ids){
   strike('after armor',id,player,armorStudy.lifeArmorBonus)
   strike('opponent without armor',id,otherPlayer,0)
  }
 }
 kernel.restore(deadline)
 check('lose lab one tick before review',call('destroy',maker),true)
 place(lab,otherPlayer,'6')
 step()
 check('lab loss cancels first level',completion(0),false)
 check('planner cannot spend on opponent lab',stock(false),BigInt(q(String(500-rows[0].minerals))))
 kernel.restore(before)
 check('reserve protects mineral budget',spend(500n),0n)
 check('reserve preserves gas',stock(true),BigInt(q('500')))
 check('TechSpend skips gated level',spend(),1n)
 check('first level selected',pending(0),true)
 check('review skips occupied lab',spend(),-1n)
 check('first cost',stock(false),BigInt(q(String(500-rows[0].minerals))))
 check('first gas',stock(true),BigInt(q(String(500-rows[0].vespene))))
 for(let tick=0;tick<80;tick++)step()
 check('busy lab rejects independent research',spend(),-1n)
 check('no parallel branch',pending(3),false)
 const occupied=kernel.snapshot()
 place(lab,player,'6')
 check('second free lab accepts order',spend(),2n)
 check('first lab still researching',pending(0),true)
 check('second lab selected armor',pending(3),true)
 check('both labs charged once',stock(true),BigInt(q(String(500-rows[0].vespene-rows[3].vespene))))
 kernel.restore(occupied)
 for(let tick=80;tick<jobs.recipes[0].ticks;tick++)step()
 check('first unlock from planner',completion(0),true)
 const unlocked=kernel.snapshot()
 check('automatic level two order',spend(),2n)
 check('second selected with structure',pending(1),true)
 check('no unrelated order',pending(3),false)
 check('auto two level cost',stock(false),BigInt(q('225')))
 finishRecipe(1)
 kernel.restore(unlocked)
 check('remove building before next review',call('destroy',firstStructure),true)
 check('planner finds independent order',spend(),2n)
 check('missing building blocks second',pending(1),false)
 check('independent branch selected',pending(3),true)
 check('independent branch cost',stock(true),BigInt(q(String(500-rows[0].vespene-rows[3].vespene))))
 finishRecipe(3)
 kernel.restore(before)
 check('issue first level',galaxy('IssueFirst',optional),true)
 check('first level still queued',ready(),false)
 finishRecipe(0)
 check('both prerequisites satisfied',ready(),true)
 check('player two cannot reuse player one research',galaxy('Ready',2n),false)
 check('destroy own structure',call('destroy',firstStructure),true)
 check('loss of own structure reblocks order',next(),false)
 place(structureDef(alternate??structure),player,'5')
 if(alternate)check('alternate completed structure satisfies alias',ready(),true)
 check('issue second level',next(),true)
 check('duplicate while pending',next(),false)
 check('mineral price paid for both levels',stock(false),BigInt(q('225')))
 check('gas price paid for both levels',stock(true),BigInt(q('225')))
 finishRecipe(1)
 check('duplicate after completion',next(),false)
}finally{kernel.dispose()}
await assertChromeReplay(recorder,wasm)
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const report={catalog:sha(catalogBytes),facts:sha(factsBytes),map:map.input,wasm:sha(wasm),port:sha(port),army:sha(army),roles:sha(roles),
 uvb:sha(bytes),...(split&&{combat:sha(additional[0].bytes),armorUpgrade:armorStudy.upgrade,
  tested:probe.selected.filter(id=>id!=='probe'),
  excluded:(armorStudy.lifeArmorRecipients??armorStudy.affected).filter(id=>!probe.units.has(id))}),
 chromeReplayCalls:recorder.ops.length,race,candidates,recipe:rows[1],structureRequirement:link,forms:techMembers.map(row=>row.id),
 sourceFunctions:['ReadConds','ReadCondAlternatives','MakeConds','CondLeafMet','CondMet','TechCan','TechSpend','OrderResearchRecipe'],
 world:'WASM entity and research queues',passes}
await writeFile(output,JSON.stringify(report,null,2)+'\n',{flag:'wx'})
console.log(report)
