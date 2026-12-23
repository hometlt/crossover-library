import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'

const key = ref => `${ref.type}:${ref.id}`
const ref = element => ({type:element.type,id:element.id,library:'ARMP'})
const raceId = /^[A-Za-z][A-Za-z0-9_]*$/u
const standardRaces = new Set(['Terr','Zerg','Prot'])

/** Resolve the actual roster. Existing lobby IDs and presentation overrides remain stable. */
export async function discoverRaces(context, overrides, locales) {
  const index = await context.query({kind:'data.ids',namespace:'Race'})
  assert(index.complete, 'Incomplete Race catalog')
  const {entities} = await context.query({kind:'data.entities',
    refs:index.ids.filter(id=>raceId.test(id)).map(entityId=>({namespace:'Race',entityId}))})
  const normalize = value => value.replaceAll('\\','/').toLowerCase()
  const stockPaths = context.layers.filter(layer=>layer.sourceId==='local:casc')
    .map(layer=>normalize(layer.sourcePath)+'/')
  const playable = entities.filter(({entityId,fields,sources}) => {
    const selectable = fields.Flags?.find(flag=>flag.index==='Selectable')
    if (selectable ? Number(selectable.value)===0 :
      !fields.StartingUnitArray?.some(({value})=>value?.Unit&&Number(value.Count??1)>0)) return false
    return standardRaces.has(entityId) || (sources.length>0 &&
      !stockPaths.some(prefix=>normalize(sources[0].path).startsWith(prefix)))
  })

  const configured = new Map(overrides.map(race=>[race.id,race]))
  assert.equal(configured.size,overrides.length,'Duplicate race override')
  const reserved = new Map([['1','Default'],['17','Random']])
  for (const race of overrides) {
    if (race.value===undefined) continue
    assert(!reserved.has(String(race.value)),`Duplicate/reserved attribute value ${race.value}`)
    reserved.set(String(race.value),race.id)
  }
  const candidates = playable.map(({entityId:id,fields}) => {
    const override = configured.get(id) ?? {}
    const value = override.value ?? 20 + createHash('sha256').update(id).digest().readUInt32BE() % 9980
    const owner = reserved.get(String(value))
    assert(owner===undefined||owner===id,`Lobby value ${value} collides for ${id} and ${owner}; give ${id} an explicit value`)
    reserved.set(String(value),id)
    return {id,fields,value,override,nameKey:typeof fields.Name==='string' ? fields.Name : `Race/Name/${id}`}
  })

  // A name the game answers from another language is not this locale's: English is used instead.
  const translations = new Map()
  for (const locale of locales) {
    const keys = [...new Set(candidates.filter(race=>!race.override.names?.[locale]?.trim()).map(race=>race.nameKey))]
    if (keys.length===0) continue
    const {strings} = await context.query({kind:'data.strings',keys,locales:[locale]})
    translations.set(locale,new Map(strings.filter(({value,fallback})=>!fallback&&value.trim()).map(({key,value})=>[key,value])))
  }
  const races = []
  for (const {id,fields,value,override,nameKey} of candidates) {
    const icon = [override.icon,fields.Icon,fields.RaceIcon].filter(file=>typeof file==='string'&&/\.(?:dds|tga|png)$/iu.test(file))
    let availableIcon
    for (const file of icon) {
      if (await context.locate(file)) { availableIcon=file; break }
    }
    const names = Object.fromEntries(locales.map(locale=>
      [locale,override.names?.[locale]?.trim()||translations.get(locale)?.get(nameKey)||override.names?.enUS?.trim()||translations.get('enUS')?.get(nameKey)||id]))
    races.push({...override,id,value,names,icon:availableIcon})
  }
  return races.sort((a,b)=>a.value-b.value)
}

function references(value) {
  if (!value || typeof value !== 'object') return []
  return Object.values(value).flatMap(child => !child || typeof child !== 'object' ? [] :
    child.type && child.id ? [child] : references(child))
}

/** Keep the editor's authored tree, removing only elements no longer reached by its roots. */
export function prune(model) {
  const reached = new Set()
  const visit = reference => {
    if (reference.library && reference.library !== model.id) return
    const id = key(reference)
    if (reached.has(id)) return
    const element = model.elements[id]
    assert(element, `Missing local trigger reference ${id}`)
    reached.add(id)
    for (const child of references(element)) visit(child)
  }
  for (const root of model.items) visit(root)
  model.elements = Object.fromEntries(Object.entries(model.elements).filter(([id]) => reached.has(id)))
  return model
}

/** Reuse GUI branches from the source mod; no Galaxy text replacement or XML parsing here. */
export function configureRaces(model, races) {
  assert(races.length > 0 && races.some(race => race.random !== false), 'Empty random race pool')
  const values = new Set(['1','17']), ids = new Set()
  for (const race of races) {
    assert(raceId.test(race.id), `Invalid race ID ${race.id}`)
    assert(Number.isSafeInteger(race.value) && race.value > 0 && race.value <= 9999)
    assert(!values.has(String(race.value)), `Duplicate/reserved attribute value ${race.value}`)
    assert(!ids.has(race.id), `Duplicate race ${race.id}`)
    ids.add(race.id); values.add(String(race.value))
  }
  const elements = model.elements
  const get = r => elements[key(r)]
  const selector = elements['FunctionCall:4D5F20F8']
  const random = elements['FunctionCall:39EA3E3C']
  assert(selector && random, 'Source race selectors changed')
  const directTemplate = structuredClone(get(selector.subFunctions.find(r => {
    const p = get(get(r).parameters[0])
    return p.value === '"16|0014"'
  })))
  const randomOuter = structuredClone(get(selector.subFunctions.find(r => get(get(r).parameters[0]).value === '"16|0017"')))
  const randomTemplate = structuredClone(get(random.subFunctions[0]))
  const snapshot = structuredClone(elements)
  function cloneBranch(template, namespace, value, raceId) {
    const copied = new Map()
    function copy(original) {
      const originalKey = key(original)
      if (copied.has(originalKey)) return copied.get(originalKey)
      const element = structuredClone(original)
      element.id = createHash('sha256').update(`${namespace}:${originalKey}`).digest('hex').slice(0,8).toUpperCase()
      assert(!elements[key(element)], `Generated trigger ID collision ${key(element)}`)
      copied.set(originalKey, element)
      function rewrite(object) {
        for (const child of Object.values(object)) {
          if (!child || typeof child !== 'object') continue
          if (child.library === 'ARMP' && ['FunctionCall','Param'].includes(child.type)) {
            const target = copy(snapshot[key(child)])
            child.id = target.id
          } else rewrite(child)
        }
      }
      rewrite(element)
      delete element.catalogRefs
      elements[key(element)] = element
      return element
    }
    const branch = copy(template)
    get(branch.parameters[0]).value = value
    const action = get(branch.subFunctions[0])
    const race = action.parameters.map(get).find(p => p.valueType?.gameType === 'Race')
    assert(race, 'Race assignment missing from branch template')
    race.value = raceId
    return ref(branch)
  }
  selector.subFunctions = races.map(race => cloneBranch(directTemplate, `lobby:${race.id}`, `"16|${String(race.value).padStart(4,'0')}"`, race.id))
  selector.subFunctions.push(ref(randomOuter))
  const pool = races.filter(race => race.random !== false)
  random.subFunctions = pool.map((race,index) => cloneBranch(randomTemplate, `random:${race.id}`, String(index+1), race.id))
  elements['Param:35B4DA35'].value = String(pool.length)
  return prune(model)
}
