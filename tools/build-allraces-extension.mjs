import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import {readFile,readdir,mkdir,mkdtemp,cp,writeFile,rename,stat} from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import {parseArgs} from 'node:util'
import {fileURLToPath,pathToFileURL} from 'node:url'
import {configureRaces,discoverRaces,prune} from './extension-races.mjs'
import {packCompressedMpq} from '../../crossover-allraces/tools/pack-mpq.mjs'

const root=fileURLToPath(new URL('../',import.meta.url))
const installation=path.resolve(root,'../..')
const {values}=parseArgs({options:{config:{type:'string'},data:{type:'string'},output:{type:'string'},source:{type:'string'},'embed-data':{type:'boolean'},'asset-output':{type:'string'}}})
const configPath=path.resolve(values.config??path.join(root,'tools/extension/allraces.json'))
const config=JSON.parse(await readFile(configPath,'utf8'))
assert.equal(config.schemaVersion,1)
const embedData=values['embed-data']??(values.data===undefined&&config.embedData===true)
const source=path.resolve(values.source??path.join(root,'mods/AllRaces2-Extension.SC2Mod'))
const output=path.resolve(values.output??path.join(root,'dist/AllRaces2-Extension.SC2Mod'))
const within=(parent,child)=>{const relative=path.relative(parent,child);return relative===''||(!path.isAbsolute(relative)&&relative!=='..'&&!relative.startsWith('..'+path.sep))}
assert(!within(source,output),'Output must be outside source')
if(values.data){
 const data=path.resolve(values.data)
 assert(within(path.join(installation,'Mods'),data)&&/\.SC2Mod$/iu.test(data),'--data must name a mod under the installation Mods folder')
 assert.notEqual(data.toLowerCase(),output.toLowerCase(),'--data and --output must be different packages')
 await stat(data)
 config.dependencies=['file:'+path.relative(installation,data).replaceAll('\\','/')]
 config.discoverRaces=true
}
const repo=path.resolve(process.env.MODKIT_BLIZZARD_ROOT??'C:/MODDING/modkit-extensions-blizzard')
const require=createRequire(path.join(repo,'package.json'))
const work=await mkdtemp(path.join(process.env.CROSSOVER_LIBRARY_WORK??os.tmpdir(),'allraces-extension-'))
assert(!within(source,work),'Working directory must be outside source')
const bundle=path.join(work,'modkit.mjs')
const imports=[
 ['Sc2DesktopContentSources','starcraft2/modules/game/battlenet/content-sources/local-content-sources.ts'],
 ['readAttributes,writeAttributes','starcraft2/modules/map/shared/format/formats/attributes.ts'],
 ['readEditorXml,writeEditorXml','starcraft2/modules/map/shared/format/formats/editor-xml.ts'],
 ['parseTriggerXmlSync','starcraft2/modules/triggers/shared/trigger-document/sax-reader.ts'],
 ['serializeTriggerLibrary','starcraft2/modules/triggers/shared/trigger-document/trigger-xml.js'],
 ['convertTriggersToGalaxy','starcraft2/modules/triggers/services/galaxy-conversion/index.js'],
 ['readTriggerDependencies,readTriggerDeclarations','starcraft2/modules/triggers/services/workspace/mod-libraries.ts'],
 ['parseSc2Strings,parseSc2StringsOrdered,serializeStringModel,setStringValue,addStringEntry','starcraft2/modules/strings/shared/core/text-file.ts'],
 ['SC2_LOCALES','starcraft2/modules/strings/shared/core/constants.ts'],
 ['addTextLocaleToComponentList,componentListHasLocale','starcraft2/modules/mod/codecs/document-metadata/core/component-list.ts'],
 ['parseDocumentInfo,writeDocumentInfo,documentInfoDependencies','starcraft2/modules/mod/codecs/document-metadata/core/document-info.ts'],
 ['parseDocumentHeader,replaceDocumentHeaderDependencies','starcraft2/modules/mod/codecs/document-metadata/core/document-header.ts'],
 ['exportRetainedChain','starcraft2/modules/mod/codecs/mod/src/retained-chain-export.ts'],
 ['exportMergedComponents','starcraft2/modules/mod/codecs/mod/src/merged-components-export.ts'],
 ['serializeStrings','starcraft2/modules/mod/codecs/mod/src/sc2-components-export.ts'],
 ['PACKAGE_COMPONENT_PATH','starcraft2/modules/mod/shared/export/package-components.ts'],
 ['openMpqArchiveLayer','mpq/src/mpq/layer-node.ts'],
]
await require('esbuild').build({stdin:{contents:imports.map(([names,file])=>`export {${names}} from './${file}';`).join('\n'),resolveDir:repo},
 alias:{'@modkit/blizzard-mpq/layer-node':path.join(repo,'mpq/src/mpq/layer-node.ts')},
 external:['@modkit/blizzard-starcraft2/mod/localization-documents'],
 outfile:bundle,bundle:true,platform:'node',format:'esm',
 banner:{js:"import {createRequire as __createRequire} from 'node:module';const require=__createRequire(import.meta.url);"}})
const mk=await import(pathToFileURL(bundle).href)
const sha=bytes=>createHash('sha256').update(bytes).digest('hex')
async function members(folder){
 const result=[]
 for(const entry of await readdir(folder,{recursive:true,withFileTypes:true})){
  if(!entry.isFile())continue
  const full=path.join(entry.parentPath,entry.name)
  result.push({path:path.relative(folder,full).replaceAll('\\','/'),bytes:await readFile(full)})
 }
 return result.sort((a,b)=>a.path.localeCompare(b.path))
}
const before=await members(source)
const stage=path.join(work,'AllRaces2-Extension.SC2Mod')
await cp(source,stage,{recursive:true,errorOnExist:true,force:false})
const read=member=>readFile(path.join(stage,member),'utf8')
const write=(member,text)=>writeFile(path.join(stage,member),text.replaceAll('\r\n','\n'))
function documentWithDependencies(text,dependencies){
 const info=mk.parseDocumentInfo(text)
 info.root.children=info.root.children.filter(node=>node.name!=='Dependencies')
 info.root.children.push({name:'Dependencies',values:[],children:dependencies.map(value=>({name:'Value',values:[value],children:[]}))})
 return mk.writeDocumentInfo(info)
}
const existingLocales=(await readdir(stage,{withFileTypes:true})).filter(entry=>entry.isDirectory()&&/^[a-z]{2}[A-Z]{2}\.SC2Data$/.test(entry.name)).map(entry=>entry.name.slice(0,4))
assert(Array.isArray(config.dependencies)&&config.dependencies.every(d=>typeof d==='string'))
await write('DocumentInfo',documentWithDependencies(await read('DocumentInfo'),config.dependencies))
await writeFile(path.join(stage,'DocumentHeader'),mk.replaceDocumentHeaderDependencies(await readFile(path.join(stage,'DocumentHeader')),config.dependencies))
assert.deepEqual(mk.documentInfoDependencies(mk.parseDocumentInfo(await read('DocumentInfo'))),config.dependencies)
assert.deepEqual(mk.parseDocumentHeader(await readFile(path.join(stage,'DocumentHeader'))).dependencies,config.dependencies)

async function prepareExtension(){
 const locales=[...existingLocales]
 const model=mk.parseTriggerXmlSync(await read('Triggers')).get('ARMP')
 assert(model,'ARMP library missing')
 configureRaces(model,config.races)
 for(const overlay of config.overlays??[]){
  if(overlay.race&&!config.races.some(race=>race.id===overlay.race))continue
  // ViseAI plays the race from its melee profile; a second controller would compete for the same units.
  if(overlay.unless&&await context.locate(overlay.unless))continue
  const data=JSON.parse(await readFile(path.resolve(path.dirname(configPath),overlay.file),'utf8'))
  for(const [key,element]of Object.entries(data.elements)){
   assert(!model.elements[key],`Overlay would replace ${key}`)
   model.elements[key]=element
  }
  for(const patch of data.patches){
   const parent=model.elements[patch.parent]
   assert(parent&&['items','actions','subFunctions'].includes(patch.field),`Overlay parent missing: ${patch.parent}`)
   const list=parent[patch.field]??=[]
   assert(Array.isArray(list),`Overlay insertion missing: ${patch.parent}.${patch.field}`)
   const index=patch.before?list.findIndex(ref=>ref.id===patch.before):list.length
   assert(index>=0,`Overlay anchor missing: ${patch.before}`)
   list.splice(index,0,...patch.refs)
  }
  for(const [locale,entries]of Object.entries(data.strings??{})){
   const member=`${locale}.SC2Data/LocalizedData/TriggerStrings.txt`
   const strings=mk.parseSc2StringsOrdered(await read(member))
   for(const [key,value]of Object.entries(entries))if(!mk.setStringValue(strings,key,value))mk.addStringEntry(strings,key,value)
   await write(member,mk.serializeStringModel(strings))
  }
 }
 prune(model)
 const triggerXml=mk.serializeTriggerLibrary(model)
 const reopened=mk.parseTriggerXmlSync(triggerXml).get('ARMP')
 assert.deepEqual(Object.keys(reopened.elements).sort(),Object.keys(model.elements).sort())
 const get=ref=>reopened.elements[`${ref.type}:${ref.id}`]
 const direct=reopened.elements['FunctionCall:4D5F20F8'].subFunctions
 assert.equal(direct.length,config.races.length+1,'Missing lobby branch')
 for(const race of config.races){
  const branch=direct.map(get).find(call=>get(call.parameters[0]).value===`"16|${String(race.value).padStart(4,'0')}"`)
  assert(branch,`Missing lobby value for ${race.id}`)
  const assignment=get(branch.subFunctions[0])
  assert(assignment.parameters.map(get).some(parameter=>parameter.valueType?.gameType==='Race'&&parameter.value===race.id))
 }
 assert.equal(reopened.elements['Param:35B4DA35'].value,String(config.races.filter(race=>race.random!==false).length),'Random pool bound mismatch')
 await write('Triggers',triggerXml)
 const attributes=mk.readAttributes(await read('Attributes'))
 const selector=attributes.attributes.find(attribute=>attribute.id==='16')
 assert(selector,'Faction lobby attribute missing')
 selector.values=[...selector.values.filter(value=>['1','17'].includes(value.id)),...config.races.map(race=>({
  id:String(race.value),name:`Attribute016/Value${String(race.value).padStart(3,'0')}/Name`,...(race.icon?{icon:race.icon}:{})
 }))].sort((a,b)=>Number(a.id)-Number(b.id))
 const attrXml=mk.writeAttributes(attributes)
 assert.deepEqual(mk.readAttributes(attrXml).attributes.find(a=>a.id==='16').values.map(v=>v.id),selector.values.map(v=>v.id))
 await write('Attributes',attrXml)
 async function writeLobbyStrings(locale){
  const member=`${locale}.SC2Data/LocalizedData/GameStrings.txt`
  const strings=mk.parseSc2StringsOrdered(await read(member))
  for(const race of config.races){
   const key=`Attribute016/Value${String(race.value).padStart(3,'0')}/Name`
   const name=race.names?.[locale]??race.names?.enUS??race.id
   if(!mk.setStringValue(strings,key,name))mk.addStringEntry(strings,key,name)
  }
  for(const [key,value]of Object.entries(config.strings?.[locale]??{}))if(!mk.setStringValue(strings,key,value))mk.addStringEntry(strings,key,value)
  const hasName=name=>strings.index.get(name)?.some(row=>row.value?.trim())
  const missing=selector.values.map(({name})=>name).filter(name=>name&&!hasName(name))
  if(locale!=='enUS'&&missing.length){
   const fallback=mk.parseSc2Strings(await read('enUS.SC2Data/LocalizedData/GameStrings.txt'))
   for(const name of missing){
    const value=fallback.get(name)
    if(value&&!mk.setStringValue(strings,name,value))mk.addStringEntry(strings,name,value)
   }
  }
  for(const {name}of selector.values){
   if(name)assert(hasName(name),`Missing ${name} in ${locale}`)
  }
  await write(member,mk.serializeStringModel(strings))
 }
 const textFallbacks={}
 if(locales.includes('enUS'))await writeLobbyStrings('enUS')
 if(config.includeAllTextLocales){
  const components='ComponentList.SC2Components'
  let manifest=await read(components)
  const english='enUS.SC2Data/LocalizedData'
  const tables=await readdir(path.join(stage,english),{withFileTypes:true})
  for(const {id:locale} of mk.SC2_LOCALES){
   if(locale==='enUS')continue
   const directory=`${locale}.SC2Data/LocalizedData`
   await mkdir(path.join(stage,directory),{recursive:true})
   if(!locales.includes(locale))locales.push(locale)
   if(!mk.componentListHasLocale(manifest,locale))manifest=mk.addTextLocaleToComponentList(manifest,locale)
   textFallbacks[locale]={}
   for(const table of tables.filter(entry=>entry.isFile()&&entry.name.endsWith('.txt'))){
    const member=`${directory}/${table.name}`
    const exists=await stat(path.join(stage,member)).catch(error=>{if(error.code!=='ENOENT')throw error})
    const target=mk.parseSc2StringsOrdered(exists?await read(member):'')
    const translated=mk.parseSc2Strings(mk.serializeStringModel(target))
    let fallbackCount=0
    for(const [key,value]of mk.parseSc2Strings(await read(`${english}/${table.name}`))){
     if(translated.has(key))continue
     mk.addStringEntry(target,key,value)
     fallbackCount++
    }
    if(fallbackCount)await write(member,mk.serializeStringModel(target))
    textFallbacks[locale][table.name]=fallbackCount
   }
  }
  await write(components,manifest)
 }
 for(const locale of locales)if(locale!=='enUS')await writeLobbyStrings(locale)
 const raceCatalogPath='Base.SC2Data/GameData/RaceData.xml'
 const catalog=mk.readEditorXml(await read(raceCatalogPath),'Catalog','RaceData')
 for(const race of [...config.races,...(config.additionalRacePatches??[])]){
  if(race.startingWorkers===undefined)continue
  assert(Number.isSafeInteger(race.startingWorkers)&&race.startingWorkers>=0)
  const existing=catalog.children.find(child=>child.name==='CRace'&&child.attributes.id===race.id)
  const patch={name:'CRace',attributes:{id:race.id},text:'',children:[{name:'StartingUnitArray',attributes:{index:'1',Count:String(race.startingWorkers)},text:'',children:[]}]}
  if(existing){
   existing.children=existing.children.filter(child=>!(child.name==='StartingUnitArray'&&child.attributes.index==='1'))
   existing.children.push(...patch.children)
  }
  else catalog.children.push(patch)
 }
 await write(raceCatalogPath,mk.writeEditorXml(catalog))
 const preload=mk.readEditorXml(await read('Preload.xml'),'Preload','Preload')
 preload.children=preload.children.filter(entry=>entry.name!=='Race')
 for(const race of config.races)preload.children.push({name:'Race',attributes:{id:race.id},text:'',children:[]})
 await write('Preload.xml',mk.writeEditorXml(preload))
 return {triggerXml,locales,textFallbacks}
}
let embeddedFiles
async function embedPvp2Data(context){
 assert.equal(config.dependencies.length,1,'Embedding requires one packed Data dependency')
 const reference=config.dependencies[0].match(/^file:(Mods\/.+\.SC2Mod)$/iu)?.[1]
 assert(reference,'Embedding requires a local packed Data dependency')
 const dataPath=path.resolve(installation,reference)
 assert(within(path.join(installation,'Mods'),dataPath))
 assert.notEqual(dataPath.toLowerCase(),output.toLowerCase(),'Embedded Data and extension output must differ')
 const dataLayer=context.layers.find(layer=>layer.sourcePath.replaceAll('\\','/').toLowerCase()===reference.toLowerCase())
 const primary=context.layers.find(layer=>layer.role==='primary')
 assert(dataLayer&&primary,'Cannot locate packages for embedding')
 const extensionMembers=await members(stage)
 const archive=await mk.openMpqArchiveLayer(dataPath,{
  maxArchiveBytes:512*1024**2,maxEntryBytes:128*1024**2,maxEntries:32768,
 })
 try {
  const dataRead=async member=>Buffer.from(await archive.read(member,128*1024**2))
  const dataInfo=mk.parseDocumentInfo((await dataRead('DocumentInfo')).toString('utf8'))
  const dependencies=mk.documentInfoDependencies(dataInfo)
  const nativeAssetHeader=await dataRead('DocumentHeader')
  assert.deepEqual(mk.parseDocumentHeader(nativeAssetHeader).dependencies,dependencies)
  const isAsset=member=>/^(?:[^/]+\.SC2Assets|Assets)\//iu.test(member)
  const dataAssets=archive.entries.filter(entry=>!entry.hidden&&isAsset(entry.path))
  // Data built with separate asset packs has no asset members: nothing to split, no extra dependency.
  const split=dataAssets.length>0
  const assetOutput=path.resolve(values['asset-output']??path.join(root,'dist/RTSShared-PvP2-Assets.SC2Mod'))
  assert.notEqual(assetOutput.toLowerCase(),output.toLowerCase(),'Asset and extension output must differ')
  const assetRef='file:'+path.relative(installation,assetOutput).replaceAll('\\','/')
  assert(!split||!dependencies.includes(assetRef),'Data already depends on the shared asset output')
  const finalDependencies=[...new Set(split?[...dependencies,assetRef]:dependencies)]

  console.log('Embedding PvP 2 catalogs, libraries and strings')
  const components=[]
  function addComponent(layerId,member,bytes){
   components.push({layerId,path:member,...(/\.(?:version|dds|tga|png|m3|ogg|wav)$/iu.test(member)
    ? {bytes:[...bytes]} : {text:bytes.toString('utf8')})})
  }
  for(const {path:member,hidden} of archive.entries){
   if(!hidden&&mk.PACKAGE_COMPONENT_PATH.test(member)&&!/^PreloadAssetDB\.txt$/iu.test(member)) addComponent(dataLayer.id,member,await dataRead(member))
  }
  for(const file of extensionMembers){
   if(mk.PACKAGE_COMPONENT_PATH.test(file.path)&&!/^PreloadAssetDB\.txt$/iu.test(file.path)) addComponent(primary.id,file.path,file.bytes)
  }
  const {files:merged}=await mk.exportRetainedChain({
   query:(request,signal)=>request.question.action==='components'
    ? {revision:request.question.expectedRevision,complete:true,reasons:[],items:components}
    : context.query({kind:'catalog.page',...request,
     ...(request.question.action===undefined?{maxOutputBytes:32*1024**2}:{})},signal),
  },[dataLayer.id,primary.id],'raw')
  const files=new Map(merged.map(file=>[file.path.toLowerCase(),{path:file.path,bytes:Buffer.from(file.content)}]))
  const isCatalog=member=>/^Base\.SC2Data\/(?:GameData\.xml|GameData\/.*\.xml)$/iu.test(member)
  const aliases='Base.SC2Data/GameData/Assets.txt'
  const assetAliases=new Map()
  const mergedAlias=await archive.lookup(aliases)
  if(mergedAlias) for(const [key,value] of mk.parseSc2Strings((await dataRead(aliases)).toString('utf8'))) assetAliases.set(key,value)
  const extensionAlias=extensionMembers.find(file=>file.path.toLowerCase()===aliases.toLowerCase())
  if(extensionAlias) for(const [key,value] of mk.parseSc2Strings(extensionAlias.bytes.toString('utf8'))) assetAliases.set(key,value)
  if(assetAliases.size) files.set(aliases.toLowerCase(),{path:aliases,bytes:Buffer.from(mk.serializeStrings(assetAliases))})
  for(const file of extensionMembers) {
   const key=file.path.toLowerCase()
   if(key==='componentlist.sc2components'||(!files.has(key)&&!isCatalog(file.path))) files.set(key,file)
  }
  for(const {path:member,hidden} of archive.entries) {
   const key=member.toLowerCase()
   if(!hidden&&!isAsset(member)&&!isCatalog(member)&&!files.has(key)) files.set(key,{path:member,bytes:await dataRead(member)})
  }
  const extensionHeader=await readFile(path.join(stage,'DocumentHeader'))
  files.set('documentinfo',{path:'DocumentInfo',bytes:Buffer.from(documentWithDependencies(await read('DocumentInfo'),finalDependencies))})
  files.set('documentheader',{path:'DocumentHeader',bytes:Buffer.from(mk.replaceDocumentHeaderDependencies(extensionHeader,finalDependencies))})
  embeddedFiles=[...files.values()]
  for(const file of extensionMembers){
   if(!/^[a-z]{2}[A-Z]{2}\.SC2Data\/LocalizedData\/GameStrings\.txt$/iu.test(file.path))continue
   const merged=mk.parseSc2Strings((files.get(file.path.toLowerCase())?.bytes??Buffer.alloc(0)).toString('utf8'))
   for(const [key,value] of mk.parseSc2Strings(file.bytes.toString('utf8')))
    if(/^Attribute\d+\//u.test(key))assert.equal(merged.get(key),value,`Lobby string lost in the merge: ${file.path} ${key}`)
  }
  assert.deepEqual(mk.documentInfoDependencies(mk.parseDocumentInfo(files.get('documentinfo').bytes.toString('utf8'))),finalDependencies)
  assert.deepEqual(mk.parseDocumentHeader(files.get('documentheader').bytes).dependencies,finalDependencies)

  if(!split) return {input:dataPath,dependencies:finalDependencies,assets:0}
  const assetStage=path.join(work,'RTSShared-PvP2-Assets.packed.SC2Mod')
  console.log('Packing',dataAssets.length,'shared asset members')
  const assetFiles=[]
  // The metadata derived from the data mod does not load in the Editor (24.12: no *.version members).
  // Take the whole document set of a plain asset pack instead.
  for(const file of await members(path.join(root,'assets/common-assets.SC2Mod'))) if(!isAsset(file.path)&&file.path!=='PreloadAssetDB.txt') assetFiles.push(file)
  for(const {path:member} of dataAssets) assetFiles.push({path:member,bytes:await dataRead(member)})
  const assetBytes=await packCompressedMpq({work,stage:assetStage,files:assetFiles,openMpqArchiveLayer:mk.openMpqArchiveLayer})
  assert(assetBytes<300_000_000,'Shared assets exceed 300 MB')
  await mkdir(path.dirname(assetOutput),{recursive:true})
  await rename(assetStage,assetOutput)
  return {input:dataPath,dependencies:finalDependencies,assetOutput,assetBytes,assets:dataAssets.length}
 } finally {await archive.close()}
}
console.log('Loading mod dependencies and Galaxy declarations')
const openSources=()=>new mk.Sc2DesktopContentSources({installationDirectory:installation,cascOnline:false,cachedMods:[],indexCaches:{s2:{data:false}},
 catalogMaxEntities:250_000,catalogExportMaxPageBytes:32*1024**2,
 documentsDirectory:work,battleNetCacheDirectory:work,sc2MapsCacheDirectory:work,
 sources:[{type:'mods',path:path.join(root,'mods')},{type:'mods',path:path.join(root,'../crossover-allraces/mods')}],
 cacheDirectory:path.join(work,'cache'),indexCacheDirectory:path.join(work,'index')})
let sources=openSources()
let context
const report={config:configPath,source,output,work,dependencies:config.dependencies}
try{
 context=await sources.openModContext({schemaVersion:1,target:stage,locales:['enUS']})
 console.log(`Loaded ${context.layers.length} mod layers; ${context.unresolved.length} unresolved dependencies`)
 report.unresolved=context.unresolved
 assert.deepEqual(context.unresolved,[],'Unresolved mod dependencies')
 if(config.discoverRaces){
  const discoveryLocales=config.includeAllTextLocales?mk.SC2_LOCALES.map(({id})=>id):existingLocales
  config.races=await discoverRaces(context,config.raceOverrides??config.races??[],discoveryLocales)
  console.log('Discovered races:',config.races.map(({id})=>id).join(', '))
 }
 const {triggerXml,locales,textFallbacks}=await prepareExtension()
 Object.assign(report,{races:config.races.map(({id,value,random,icon})=>({id,value,random:random!==false,icon})),locales,textFallbacks})
 const dependencyLibraries=await mk.readTriggerDependencies(context)
 console.log(`Loaded ${dependencyLibraries.length} trigger documents`)
 const conversionOptions={libraryId:'ARMP',documentKind:'library',
  triggerStrings:await read('enUS.SC2Data/LocalizedData/TriggerStrings.txt'),gameStrings:await read('enUS.SC2Data/LocalizedData/GameStrings.txt'),dependencyLibraries}
 const generated=await mk.convertTriggersToGalaxy(triggerXml,conversionOptions)
 const declarations=await mk.readTriggerDeclarations(context,{sources:[generated.output.script,generated.output.header],scope:'include-closure'})
 console.log(`Loaded ${declarations.length} Galaxy declaration files from generated includes`)
 const galaxyDeclarations=declarations.filter(d=>!/(?:^|\/)libarmp(?:_h)?\.galaxy$/i.test(d.fileName))
 const result=await mk.convertTriggersToGalaxy(triggerXml,{...conversionOptions,galaxyDeclarations})
 report.conversion=result.fidelity
 assert.equal(result.fidelity.verification.galaxyValidation.errors,0,'Galaxy validation errors')
 assert.equal(result.fidelity.dropped.count,0,'Converter dropped elements')
 assert(result.fidelity.unsupported.items.every(item=>item.field==='Label'),'Unsupported runtime trigger elements')
 for(const [member,text]of [['Base.SC2Data/LibARMP.galaxy',result.output.script],['Base.SC2Data/LibARMP_h.galaxy',result.output.header]])await write(member,text)
 report.layers=context.layers.map(({sourcePath,role})=>({sourcePath,role}))
 if(embedData){
  await context.dispose()
  // The stage has changed since it was first read. Fresh sources keep stale listings and bytes out of the merge.
  await sources.dispose()
  sources=openSources()
  context=await sources.openModContext({schemaVersion:1,target:stage,locales:mk.SC2_LOCALES.map(({id})=>id)})
  assert.deepEqual(context.unresolved,[],'Unresolved merge dependencies')
  report.embedded=await embedPvp2Data(context)
  report.inputLayers=report.layers
  delete report.layers
 }
}catch(error){
 report.error=String(error)
 await writeFile(path.join(work,'failed.build.json'),JSON.stringify(report,null,2))
 throw error
}finally{await context?.dispose();await sources.dispose()}
assert.deepEqual((await members(source)).map(f=>[f.path,sha(f.bytes)]),before.map(f=>[f.path,sha(f.bytes)]),'Build mutated source')
const files=embeddedFiles??await members(stage)
if(report.embedded) report.dependencies=report.embedded.dependencies
await mkdir(path.dirname(output),{recursive:true})
const packed=path.join(work,'AllRaces2-Extension.packed.SC2Mod')
report.bytes=await packCompressedMpq({work,stage:packed,files,openMpqArchiveLayer:mk.openMpqArchiveLayer})
if(report.embedded)assert(report.bytes<300_000_000,'Embedded extension exceeds 300 MB')
// Cross-volume output uses a verified temporary copy before replacing the final archive.
const pending=output+'.'+process.pid+'.tmp'
await cp(packed,pending,{errorOnExist:true,force:false})
assert.equal(sha(await readFile(pending)),sha(await readFile(packed)))
await rename(pending,output)
report.files=files.map(file=>({path:file.path,bytes:file.bytes.length,sha256:sha(file.bytes)}))
report.compression='zlib'
report.sourceUnchanged=true
await writeFile(output+'.build.json',JSON.stringify(report,null,2)+'\n')
const validation=report.conversion.verification.galaxyValidation
console.log(JSON.stringify({output,bytes:report.bytes,files:files.length,races:report.races.length,validation:{status:validation.status,errors:validation.errors,unresolvedSymbols:validation.unresolvedSymbols,uncheckedTypes:validation.uncheckedTypes},work},null,2))
