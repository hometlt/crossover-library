import assert from 'node:assert/strict'
import {readFile,writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import {pathToFileURL} from 'node:url'
const [root,input,wasmPath,output,ai,factsPath,race='Xayi']=process.argv.slice(2)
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
const {KernelBridge}=await mk(rt+'host/kernel.ts')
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
const roleConstants=roles.match(/^const int libCCAI_(?:COND_\w+|MAKE_Attach) = \d+;/gm)
const globals=port.match(/^(?:bool|int|string)(?:\[\d+\])? libCCAI_port_(?:Cond\w+|Make(?:Abil|Command|OwnerOf|First|Total|KindOf|ProductOf)|TypeName);/gm)
const techCan=army.match(/^bool libCCAI_gf_TechCan\([^;\n]*\) \{[^]*?^\}/m)?.[0]
assert.ok(techCan)
const source=[
 ...classConstants,...roleConstants,...globals,
 ...catalogs.map(c=>'const int c_gameCatalog'+c.name+' = '+c.index+';'),
 `
const int c_playerAny = 16;
const bool c_stringCase = true;
const int c_techCountCompleteOnly = 4;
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
int libCCAI_port_MakeAt(int type,int entry){if(type==10 && entry==0){return 1;}return -1;}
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
string UnitGetType(unit who){return "";}
`,
 ...['ProductionInfo','WarpInfo','ReadCondAlternatives','ReadConds','MakeConds','CondLeafMet','CondMet'].map(readSource),
 techCan,
 `
bool Read(){
 libCCAI_port_MakeAbil[1]="${ability}";
 libCCAI_port_MakeCommand[1]=1;
 libCCAI_port_MakeOwnerOf[1]=10;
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
const entries=['Read','Ready','IssueFirst','IssueNext'].map(fn)
const {createAuthoredGalaxyProfile}=await mk(base+'runtime/services/galaxy-authored-profile.ts')
const {SIGNED32_ARITHMETIC_LUAU_SOURCE}=await mk(rt+'compiler/signed-integer.ts')
const authored=createAuthoredGalaxyProfile(captured.value)
const admission={...profile.admission,numericOperation:w=>{
 const authoredOperation=authored.admission.numericOperation(w)
 return authoredOperation.state==='admitted'?authoredOperation:profile.admission.numericOperation(w)
}}
const projection=projectGalaxyRuntime({captured:captured.value,entrypoints:entries,admission})
assert.equal(projection.state,'projected',JSON.stringify(projection.refusals))
const namespace='amphion.readconds'
const luau=await linkPrivateLuauLibrary([SIGNED32_ARITHMETIC_LUAU_SOURCE,profile.helpers,queue.luau].join('\n'),projection.luau+`
function tick():void sc2ResearchTick() end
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
const {receipt}=await verifiedScalarComposition(true,false,{bytes,requires:module.requires.intrinsics,
 registry,granted:['read','mutate','control','present']},true,scenario,world,schema,defs,
 {schemaVersion:2,worldMutation:'none',tickDriver:{module:namespace,function:'tick'}},undefined,[],[],
 [{path:'research.uvs.json',document:queueScenario},...stores.map((s,i)=>({path:'native-'+i+'.uvs.json',document:s.scenario(owner,namespace).document}))])
const binding=await compileVerifiedScalarBindings(receipt)
const wasm=await readFile(wasmPath)
const kernel=await KernelBridge.instantiate(wasm)
const passes=[]
try{
 kernel.initialize(binding.bytes,1n,{...limits,ticksPerCall:5000n,snapshotBytes:Math.min(4*1024*1024,kernel.maximumSnapshotBytes())})
 const call=(name,...args)=>kernel.execute(namespace+'/'+name,args,1000000)
 const galaxy=(name,...args)=>call(projection.functions.find(row=>row.declaration===fn(name)).symbol,...args)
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
 const next=()=>galaxy('IssueNext',1n,optional)
 const finishRecipe=index=>{
  for(let i=1;i<jobs.recipes[index].ticks;i++)kernel.advance(1n)
  check('level '+(index+1)+' incomplete one tick before deadline',completion(index),false)
  kernel.advance(1n)
  check('level '+(index+1)+' completed at deadline',completion(index),true)
 }
 check('decoded prerequisites',galaxy('Read'),true)
 call('fund',player)
 place(structureDef(structure),otherPlayer,'3')
 check('opponent structure does not satisfy gate',next(),false)
 const firstStructure=place(structureDef(structure),player,'4')
 check('own structure without upgrade',next(),false)
 check('blocked orders did not debit minerals',stock(false),BigInt(q('500')))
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
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
const report={catalog:sha(catalogBytes),facts:sha(factsBytes),map:map.input,wasm:sha(wasm),port:sha(port),army:sha(army),roles:sha(roles),
 uvb:sha(bytes),race,recipe:rows[1],structureRequirement:link,forms:techMembers.map(row=>row.id),
 sourceFunctions:['ReadConds','ReadCondAlternatives','MakeConds','CondLeafMet','CondMet','TechCan'],
 world:'WASM entity and research queues',passes}
await writeFile(output,JSON.stringify(report,null,2)+'\n',{flag:'wx'})
console.log(report)
