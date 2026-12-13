import {readFile,readdir,mkdir,rename,writeFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
import path from 'node:path'
import {fileURLToPath,pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {packCompressedMpq} from '../../crossover-allraces/tools/pack-mpq.mjs'
const modkit=process.env.MODKIT_BLIZZARD_ROOT ?? 'C:/MODDING/modkit-extensions-blizzard'
const {openMpqArchiveLayer}=await import(pathToFileURL(path.resolve(modkit,'mpq/dist/mpq/layer-node.js')).href)
const root=fileURLToPath(new URL('../',import.meta.url))
const work=process.env.CROSSOVER_ALLRACES_WORK ?? root
const replacements=JSON.parse(await readFile(new URL('./rts-shared-replacements.json',import.meta.url),'utf8'))
const {replaceDocumentHeaderDependencies}=await import(pathToFileURL(path.resolve(modkit,'starcraft2/dist/modules/mod/codecs/document-metadata/core/document-header.js')).href)
const dist=path.resolve(process.env.CROSSOVER_LIBRARY_DIST ?? path.join(root,'dist'))
const hash=bytes=>createHash('sha256').update(bytes).digest('hex')
/** The mechanics mods next to RTSShared (25.11.2026): each is packed into dist on its own, and every packed archive
 *  names the others by their dist paths, so a packed chain never reaches back to the source folders. */
const mechanics=['RTSNaval','RTSPower','RTSAircraft']
const toDist=text=>text.replace(/file:Mods\/crossover-library\/mods\/(RTSShared|RTSNaval|RTSPower|RTSAircraft)\.SC2Mod/g,'file:Mods/crossover-library/dist/$1.SC2Mod')
/** DocumentInfo and the binary DocumentHeader of a packed mod, with its crossover-library dependencies at dist. */
function packedMetadata(files){
  const info=files.find(f=>f.path==='DocumentInfo'), header=files.find(f=>f.path==='DocumentHeader')
  assert(info && header,'DocumentInfo and DocumentHeader')
  const text=toDist(info.bytes.toString('utf8'))
  const deps=[...text.matchAll(/<Value>([^<]+)<\/Value>/g)].map(m=>m[1]).filter(v=>/file:|bnet:/.test(v))
  info.bytes=Buffer.from(text,'utf8')
  header.bytes=Buffer.from(replaceDocumentHeaderDependencies(new Uint8Array(header.bytes),deps))
  return deps
}
await mkdir(dist,{recursive:true})
for(const name of mechanics){
  const source=path.join(root,'mods',name+'.SC2Mod'), files=[]
  for(const entry of await readdir(source,{recursive:true,withFileTypes:true})){
    if(!entry.isFile()) continue
    const full=path.join(entry.parentPath,entry.name)
    files.push({path:path.relative(source,full).replaceAll('\\','/'),bytes:await readFile(full)})
  }
  const dependencies=packedMetadata(files)
  const stage=path.join(dist,name+'.SC2Mod.'+process.pid+'.tmp')
  const bytes=await packCompressedMpq({work,stage,files,openMpqArchiveLayer})
  await rename(stage,path.join(dist,name+'.SC2Mod'))
  await writeFile(path.join(dist,name+'.build.json'),JSON.stringify({bytes,compression:'zlib',files:files.length,dependencies},null,2))
  console.log(name,{bytes,files:files.length,dependencies})
}
const members=new Map()
for(const [name,assetsOnly] of [['mods/RTSShared.SC2Mod',false],['assets/common-assets.SC2Mod',true]]){
  const source=path.join(root,name)
  for(const entry of await readdir(source,{recursive:true,withFileTypes:true})){
    if(!entry.isFile()) continue
    const full=path.join(entry.parentPath,entry.name)
    const member=path.relative(source,full).replaceAll('\\','/')
    if(assetsOnly && !/^Base\.SC2Assets\//i.test(member)) continue
    const bytes=await readFile(full)
    const key=member.toLowerCase()
    if(members.has(key)) {assert.equal(hash(bytes),hash(members.get(key).bytes),member);continue}
    members.set(key,{path:member,bytes,source:name})
  }
}
/** Keep the path used by already built Luxoria data packages. */
const jainaImpact='storm_fx_jaina_base_waterelemental_impact.m3'
const jainaPath='Base.SC2Assets/Assets/Effects/Neutral/'+jainaImpact
const jainaAlias='Base.SC2Assets/Units/'+jainaImpact
const jaina=members.get(jainaPath.toLowerCase())
if(jaina){
  assert(!members.has(jainaAlias.toLowerCase()),jainaAlias)
  members.set(jainaAlias.toLowerCase(),{...jaina,path:jainaAlias,aliasOf:jainaPath})
}
const stage=path.join(dist,'RTSShared.SC2Mod.'+process.pid+'.tmp')
const files=[...members.values()]
const sharedDependencies=packedMetadata(files)
const bytes=await packCompressedMpq({work,stage,files,openMpqArchiveLayer})
await rename(stage,path.join(dist,'RTSShared.SC2Mod'))
const assets=files.filter(f=>/^Base\.SC2Assets\//i.test(f.path)).map(f=>({path:f.path,sha256:hash(f.bytes),source:f.source,...(f.aliasOf?{aliasOf:f.aliasOf}:{}),...(replacements[f.path.toLowerCase()]?.sha256===hash(f.bytes)?{replaces:replacements[f.path.toLowerCase()].replaces}:{})}))
await writeFile(path.join(dist,'RTSShared.build.json'),JSON.stringify({bytes,compression:'zlib',files:files.length,dependencies:sharedDependencies,assets},null,2))
console.log('RTSShared',{bytes,files:files.length,assets:assets.length,dependencies:sharedDependencies})


