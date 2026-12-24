// Produce technology targets or simulation catalog facts for the sealed faction campaign.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { resolveQueueCatalog } from './build-opening-catalog.mjs'
import { raceProfileXml } from './race-config.mjs'
import { yardTrainPreparation } from './yard-train.mjs'
import { consistentPackageIdentity, fingerprintPackage } from './package-fingerprints.mjs'
import { openQueueCasc, cascCatalogPackage } from './queue-casc.mjs'
import { warpSourceFacts } from './warp-source-facts.mjs'
import { localProduction } from './local-sources.mjs'
import { verifyCampaignQueue } from './score-match-matrix.mjs'
import { cutFacts, cutTechTargets, unitDurability, lifeArmorEffect, hasDefaultButton, literalWeaponEffectCandidate } from '../sim/catalog-facts.ts'
import { modkit } from '../workspace.mjs'

const { effectiveSchemas, parseCatalogEntity, resolvedFieldsForSchemas } = await import(modkit(
  'modkit-extensions-blizzard/starcraft2/dist/modules/data/services/catalog/catalog-analysis.js'))

const stockIds = { Terran: 'Terr', Protoss: 'Prot', Zerg: 'Zerg' }
const types = new Map(effectiveSchemas(new Map()).map(schema => [schema.typeId, schema]))
const shells = new Map()
const fields = {
  Race: ['StartingUnitArray'], Unit: ['AbilArray', 'BehaviorArray', 'WeaponArray'],
  Abil: ['InfoArray'], Behavior: ['InfoArray'], Upgrade: ['AffectedUnitArray', 'EffectArray', 'EffectArrayTemplate'], Weapon: ['Effect', 'DisplayEffect'],
}
const economyFields = {
  Race: ['StartingUnitArray', 'StartingResource', 'FoodCeiling'],
  Unit: ['Race', 'AbilArray', 'BehaviorArray', 'ResourceDropOff', 'CostResource', 'Food', 'Attributes', 'Speed', 'BuildTime', 'ResourceState', 'ResourceType', 'BuiltOn'],
  Abil: ['InfoArray', 'Flags', 'FlagArray', 'Range', 'Cost', 'Effect'], Behavior: ['InfoArray'],
  Effect: ['SpawnUnit', 'SpawnCount', 'WhichLocation'],
}
const airFields = {
  ...economyFields,
  Unit: [...economyFields.Unit, 'WeaponArray', 'PlaneArray', 'Mover'],
  Abil: [...economyFields.Abil, 'CmdButtonArray'],
  Behavior: [...economyFields.Behavior, 'DisableValidatorArray', 'RemoveValidatorArray', 'Duration'],
  Weapon: ['TargetFilters', 'Options'], Mover: ['PathMode'],
}
const battleFields = {
  ...airFields,
  Upgrade: fields.Upgrade,
  Unit: [...airFields.Unit, 'LifeMax', 'LifeArmor', 'ShieldsMax', 'ShieldArmor', 'Radius', 'TechAliasArray',
    'GlossaryStrongArray', 'GlossaryWeakArray', 'AIEvaluateAlias', 'AddedOnArray', 'AddOnOffsetX', 'AddOnOffsetY'],
  Abil: [...airFields.Abil, 'ValidatorArray', 'Type'],
  Weapon: [...airFields.Weapon, 'Effect', 'Period', 'Range', 'MinimumRange', 'DamagePoint', 'LegacyOptions'],
}
const attackEffectFields = new Set(['Amount', 'AttributeBonus', 'AttributeFactor', 'SearchFilters', 'AreaArray',
  'EffectSuccess', 'EffectFailure', 'Key', 'SourceKey', 'Operation', 'ValidateMax', 'ValidateMin',
  'RecycleCount', 'SetSource', 'TargetLocationType',
  'ImpactLocation', 'ImpactUnitValidator', 'ExcludeArray', 'IncludeArray', 'AreaRelativeOffset', 'SearchFlags',
  'MaxCount', 'MinCount', 'Fraction', 'ArmorReduction', 'ShieldBonus', 'ShieldFactor', 'AttributeForced',
  'DamageInheritEffect', 'Random', 'VitalBonus', 'VitalFractionCurrent', 'VitalFractionMax', 'VitalBonusRandom',
  'VitalFractionCurrentRandom', 'VitalFractionMaxRandom', 'Flags',
  'CaseArray', 'CaseDefault', 'Behavior', 'BehaviorLink',
  'EffectArray', 'PeriodicEffectArray', 'PeriodicPeriodArray', 'PeriodCount', 'InitialEffect', 'FinalEffect',
  'ExpireEffect', 'LaunchEffect', 'ImpactEffect', 'ValidatorArray', 'WhichUnit', 'WhichLocation',
  'Chance', 'InitialDelay', 'InitialOffset', 'PeriodicOffsetArray', 'PeriodicValidator', 'PeriodicEffectRateMultiplier'])
const persistentTemplatePhases = { InitialEffect: 'Init', ExpireEffect: 'Expire', FinalEffect: 'Final' }
const attackValidatorFields = new Set(['Compare', 'Range', 'Pathing', 'Value', 'WhichLocation', 'WhichUnit', 'OtherUnit', 'Filters',
  'Type', 'CombineArray', 'Behavior', 'BehaviorAlignment', 'ExcludeOriginPlayer', 'ExcludeCasterUnit',
  'RequireOriginPlayer', 'RequireCasterUnit', 'Negate'])
const behaviorModification = new Set(['Modification'])
const queueBehavior = new Set(['Modification', 'Requirements'])
// Preserve the scalar expression, including nested links that are not part
// of the numeric Amount returned by parseCatalogEntity.
function accumulation(catalog, node, depth = 0) {
  const refs = node.children.filter(child => child.name === 'AccumulatorArray')
  if (refs.length !== 1 || Number(node.attributes.value) !== 0) return
  const id = refs[0].attributes.value
  const expression = id && catalog.resolve('Accumulator', id)?.element
  if (!expression) return
  const type = expression.name
  const result = { id, type }
  if (depth >= 3) return result
  for (const child of expression.children) {
    if (child.name === 'Parameters') {
      (result.inputs ??= []).push(accumulation(catalog, child, depth + 1) ?? null)
    } else if (['Amount', 'Operation', 'MaxAccumulation', 'MinAccumulation'].includes(child.name) &&
        !child.children.length) result[child.name] = child.attributes.value
    else if (child.name !== 'EditorCategories') result.unknown = true
  }
  return result
}
const relevant = text => /<C(?:Race|Unit|Abil\w*|Behavior\w*|Upgrade|Weapon\w*)(?=[\s/>])/u.test(text)
const economyRelevant = text => relevant(text) || /<C(?:User|EffectCreateUnit|Requirement\w*)(?=[\s/>])/u.test(text)
const airRelevant = text => economyRelevant(text) || /<CMover\w*(?=[\s/>])/u.test(text)
const battleRelevant = text => airRelevant(text) || /<C(?:Effect|Validator|Accumulator)\w*(?=[\s/>])/u.test(text)
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const controller = 'file:Mods/crossover-library/mods/ViseAI.SC2Mod'

function productionEntities(catalog, selection, profiles, battle = false, completeCatalog = false) {
  const entities = []
  const unverified = new Set()
  const builderAbilities = new Set(Array.from(profiles?.values() ?? [], profile => profile.ability))
  const charged = new Set(Array.from(profiles?.values() ?? []).flatMap(p =>
    (p.busyBehaviors ?? []).flatMap(r => r.charge ? [r.charge] : [])))
  const periodic = new Set(['Period','PeriodicEffect','DisableValidatorArray','RemoveValidatorArray','Duration','Modification'])
  const validator = new Set([...attackValidatorFields,'Ability','Abil','ChargeLink','Location','State','Enabled'])
  const applyDefault = battle && completeCatalog && charged.size && catalog.resolveTemplate('CEffectApplyBehavior')?.element.children
    .some(child => child.name === 'ValidatorArray' && child.attributes.value === '##id##TargetFilters')
  function chargeEffects(unit) {
    const validators = Object.create(null)
    function visit(id) {
      if (Object.hasOwn(validators,id)) return
      const row = validators[id] = readEntity('Validator',id,validator)
      for (const entry of row?.fields.CombineArray ?? []) visit(entry.value)
    }
    const effects = []
    for (const {value} of unit.BehaviorArray ?? []) {
      const source = readEntity('Behavior',value.Link,periodic)
      if (!source?.fields.PeriodicEffect) continue
      const effect = readEntity('Effect',source.fields.PeriodicEffect,attackEffectFields)
      if (effect?.typeId !== 'CEffectApplyBehavior') continue
      const buff = readEntity('Behavior',effect.fields.Behavior,periodic)
      for (const entry of effect.fields.ValidatorArray ?? []) {
        const origin = catalog.provenance('Effect',effect.entityId)?.leaf('ValidatorArray',[String(entry.index)])
        if (applyDefault && entry.index === '0' && entry.value === effect.entityId+'TargetFilters' &&
            origin?.entityId === '' && origin.typeId === effect.typeId &&
            origin.source.rootId.toLowerCase() === 'file:mods/core.sc2mod' && !catalog.declared('Validator',entry.value))
          effect.fields.AbsentDefaultTargetValidator = entry.value
      }
      for (const entry of [...source.fields.DisableValidatorArray ?? [], ...buff?.fields.RemoveValidatorArray ?? []]) visit(entry.value)
      effects.push({source,effect,buff})
    }
    const modes = new Set(Array.from(profiles.values()).flatMap(p => (p.busyBehaviors ?? [])
      .flatMap(r => r.mode && unit.AbilArray.some(a => a.value?.Link === r.charge) ? [r.mode] : [])))
    const switches = []
    const initial = (unit.BehaviorArray ?? []).map(a => a.value?.Link).filter(id => modes.has(id))
    const effectFields = new Set([...attackEffectFields,'Cost','ImpactUnit'])
    const buffFields = new Set([...periodic,'ExpireEffect','InitialEffect'])
    const get = id => id && readEntity('Effect',id,effectFields)
    const phases = row => (row?.fields.PeriodicEffectArray ?? []).map(a => get(a.value))
    if (modes.size) for (const a of unit.AbilArray) {
      if (!a.value?.Link) continue
      const ability = readEntity('Abil',a.value.Link,new Set(['Effect','Cost']))
      if (ability?.typeId !== 'CAbilEffectInstant') continue
      const equip = get(ability.fields.Effect?.[0]?.value)
      if (equip?.typeId !== 'CEffectApplyBehavior') continue
      const wait = readEntity('Behavior',equip.fields.Behavior,buffFields)
      const expire = get(wait?.fields.ExpireEffect)
      if (expire?.typeId !== 'CEffectSet') continue
      const pair = (expire.fields.EffectArray ?? []).map(e => get(e.value))
      const enter = pair.find(e => e?.typeId === 'CEffectApplyBehavior' && modes.has(e.fields.Behavior))
      if (!enter) continue
      const active = readEntity('Behavior',enter.fields.Behavior,buffFields)
      const start = get(active?.fields.InitialEffect)
      const steps = phases(start)
      const drain = phases(steps[1])
      const repeat = get(drain[0]?.fields.EffectSuccess)
      for (const v of drain[0]?.fields.ValidatorArray ?? []) visit(v.value)
      const weapons = (active?.fields.Modification?.WeaponEnableArray ?? []).map(a =>
        readEntity('Weapon',a.value,new Set(['TargetFilters'])))
      const requirement = readEntity('Abil',ability.entityId,new Set(['CmdButtonArray']))?.fields.CmdButtonArray
        ?.find(a => a.index === 'Execute')?.value?.Requirements
      if (requirement && requirement !== '$Null') referencedRequirements.add(requirement)
      switches.push({requirement,weapons,ability,equip,wait,expire,pair,active,start,steps,drain,repeat,cycle:phases(repeat)})
    }
    const behaviors = (unit.BehaviorArray ?? []).map(a => a.value?.Link).filter(Boolean)
    return {effects,validators,initial,switches,...(landingEffect && {behaviors,landing:landingGraph(landingEffect,unit,visit)})}
  }
  // The selected callback's final effect enumerates a tracker, dispatches a
  // locked slot and has the airport issue its dock command to the aircraft.
  function landingGraph(id,unit,visit) {
    const fields = new Set([...attackEffectFields,'Effect','TrackedUnit','TrackerUnit','Abil','AbilCmdIndex','Target','CmdFlags','Cost'])
    const get = link => link && readEntity('Effect',link,fields)
    const set = row => (row?.fields.EffectArray ?? []).map(e => get(e.value))
    const finalize = get(id)
    const select = get(finalize?.fields.Effect)
    const branch = (value,locking) => {
      const condition = readEntity('Validator',value.Validator,validator)
      visit(value.Validator)
      const outer = set(get(value.Effect))
      const actions = locking ? set(outer[0]) : outer
      const issue = actions.find(a=>a?.typeId==='CEffectIssueOrder')
      const ability = issue && readEntity('Abil',issue.fields.Abil,new Set(['Effect']))
      const apply = set(get(ability?.fields.Effect?.[0]?.value))
      return {condition,actions,ability,apply}
    }
    const slots = (select?.fields.CaseArray ?? []).map(({value}) => branch(value,false))
    const airports = []
    for (const {at} of userRows(catalog,'Airports')) {
      const airport = at('Airport')
      if (!airport) continue
      const data = readEntity('Unit',airport,new Set(['Race','AbilArray','BehaviorArray']))
      if (!data || data.fields.Race !== unit.Race) continue
      const count = Number(at('Slots'))
      if (!Number.isInteger(count) || count < 1 || count > 8) continue
      airports.push({airport,links:data.fields.AbilArray.map(a=>a.value?.Link),
        behaviors:data.fields.BehaviorArray.map(a=>a.value?.Link),
        pads:Array.from({length:count},(_,i)=>['SlotsOffsetX','SlotsOffsetY','SlotsFacing','SlotsHeight']
          .map(field=>Number(at(field,i) ?? 0)))})
    }
    const commands = []
    for (const entry of unit.AbilArray) {
      const link=entry.value?.Link
      if (!link || link==='$Null') continue
      const ability=readEntity('Abil',link,new Set(['Effect','AutoCastValidatorArray','Flags']))
      const first=get(ability?.fields.Effect?.[0]?.value)
      if (first?.typeId==='CEffectCreatePersistent') {
        const apply=get(first.fields.PeriodicEffectArray?.[0]?.value)
        if (apply?.typeId==='CEffectApplyBehavior') commands.push({ability,first,apply})
      }
      if (first?.typeId!=='CEffectEnumArea') continue
      const land=get(first.fields.AreaArray?.[0]?.value?.Effect)
      const choose=set(land).find(a=>a?.typeId==='CEffectSwitch')
      if (!choose) continue
      for (const entry of land.fields.ValidatorArray ?? []) visit(entry.value)
      for (const entry of ability.fields.AutoCastValidatorArray ?? []) visit(entry.value)
      commands.push({ability,first,land,choose,branches:choose.fields.CaseArray.map(({value})=>branch(value,true))})
    }
    const buff = link => link && readEntity('Behavior',link,new Set([...periodic,'PeriodCount','MaxTrackedUnits']))
    const dock = buff(slots[0]?.apply[0]?.fields.Behavior)
    for (const entry of dock?.fields.RemoveValidatorArray ?? []) visit(entry.value)
    const timer = buff(slots[0]?.actions.find(a=>a?.typeId==='CEffectApplyBehavior' && a.fields.WhichUnit?.Value==='Caster')?.fields.Behavior)
    const master = get(timer?.fields.PeriodicEffect)
    const actions = set(master)
    const ascent = buff(actions.find(a=>a?.typeId==='CEffectApplyBehavior')?.fields.Behavior)
    const cleanup = actions.find(a=>a?.typeId==='CEffectSwitch')
    const release = (cleanup?.fields.CaseArray ?? []).map(({value})=>{
      visit(value.Validator)
      const effects=set(get(value.Effect))
      return {effects,removals:effects.map(e=>e?.typeId==='CEffectEnumTrackedUnits'?get(e.fields.Effect):e)}
    })
    const trackers = slots.map(slot=>buff(slot.actions.find(a=>a?.typeId==='CEffectAddTrackedUnit' && a.fields.TrackerUnit?.Value==='Target')?.fields.BehaviorLink))
    // Only the ordered, pre-impact part of a launch can signal the return.
    // Retain every occurrence, including repeated rounds in a burst.
    const launches=[]
    for(const {value} of unit.WeaponArray ?? []) {
      const weapon=readEntity('Weapon',value.Link,new Set(['Effect']))
      if(!weapon) continue
      const nodes=Object.create(null)
      const walk=link=>{
        if(!link || Object.hasOwn(nodes,link)) return
        const effect=nodes[link]=get(link)
        if(!effect) return
        for(const v of effect.fields.ValidatorArray ?? []) visit(v.value)
        if(effect.typeId==='CEffectIssueOrder' && charged.has(effect.fields.Abil)) {
          effect.command=readEntity('Abil',effect.fields.Abil,new Set(['Effect']))
          walk(effect.command?.fields.Effect?.[0]?.value)
        }
        if(effect.typeId==='CEffectLaunchMissile') walk(effect.fields.LaunchEffect)
        if(effect.typeId==='CEffectSwitch') {
          for(const e of effect.fields.CaseArray ?? []) walk(e.value.Effect)
          walk(effect.fields.CaseDefault)
        }
        if(effect.typeId==='CEffectSet') for(const e of effect.fields.EffectArray ?? []) walk(e.value)
        if(effect.typeId==='CEffectCreatePersistent') {
          walk(effect.fields.InitialEffect)
          for(const e of effect.fields.PeriodicEffectArray ?? []) walk(e.value)
          walk(effect.fields.FinalEffect)
        }
      }
      const candidate=literalWeaponEffectCandidate(weapon.entityId,weapon.fields.Effect)
      const root=candidate && catalog.declared('Effect',candidate)?candidate:weapon.fields.Effect || weapon.entityId
      walk(root)
      launches.push({weapon,root,nodes})
    }
    const signals=commands.filter(c=>c.branches).flatMap(c=>(c.ability.fields.AutoCastValidatorArray ?? [])
      .map(v=>buff(readEntity('Validator',v.value,validator)?.fields.Behavior)).filter(Boolean))
    return {finalize,select,slots,airports,commands,launches,signals,departure:{dock,timer,master,actions,ascent,cleanup,release,trackers}}
  }
  const builderEffects = new Set()
  const referencedRequirements = new Set()
  const readEntity = (namespace, entityId, names) => {
    const item = catalog.resolve(namespace, entityId)
    if (!item) return null
    const { element, typeId } = item
    const children = element.children.filter(child => names.has(child.name))
    if (!shells.has(typeId)) {
      const type = types.get(typeId)
      shells.set(typeId, type && { ...type, fields: resolvedFieldsForSchemas(typeId, types) })
    }
    const schema = shells.get(typeId)
    if (!schema) return null
    const source = catalog.declared(namespace, entityId)?.source ?? {}
    const parsed = parseCatalogEntity({ ...element, children }, schema, namespace, source, entityId, unverified, 20)
    const extracted = Object.fromEntries([...names].map(name => [name, parsed.fields[name]]))
    if (typeId === 'CBehaviorBuff' && names.has('Duration') && element.children.some(child =>
      child.name === 'Modification' && child.children.some(field => field.name === 'WeaponEnableArray'))) {
      extracted.Modification = readEntity(namespace, entityId, behaviorModification)?.fields.Modification
    }
    if (namespace === 'Unit' && names.has('WeaponArray')) {
      if (battle && extracted.AbilArray?.some(a => charged.has(a.value?.Link))) extracted.ChargeEffects = chargeEffects(extracted)
      const cardValue = (node, field) => node.attributes[field] ?? node.children.find(child => child.name === field)?.attributes.value
      const commands = element.children.filter(child => child.name === 'CardLayouts').flatMap(card =>
        card.children.filter(button => button.name === 'LayoutButtons' && cardValue(button, 'Type') === 'AbilCmd')
          .map(button => cardValue(button, 'AbilCmd')).filter(command => /,(?:Train|Research)[1-9]\d*$/u.test(command ?? '')))
      if (commands.length) extracted.TrainCardCommands = commands
    }
    return { namespace, typeId, entityId, fields: extracted }
  }
  for (const [namespace, kept] of Object.entries(selection)) {
    const names = new Set(kept)
    for (const { entityId } of catalog.declarations(namespace)) {
      if (namespace === 'Effect' && !builderEffects.has(entityId)) continue
      const entity = readEntity(namespace, entityId, names)
      if (!entity) continue
      if (namespace === 'Effect' && entity.typeId !== 'CEffectCreateUnit') continue
      if (namespace === 'Abil' && builderAbilities.has(entityId)) {
        for (const effect of entity.fields.Effect ?? []) builderEffects.add(effect.value)
      }
      if (profiles && entity.typeId === 'CBehaviorSpawn') {
        for (const { value } of entity.fields.InfoArray ?? []) {
          if (value?.Requirements && value.Requirements !== '$Null' &&
              (!value.Effect || value.Effect === '$Null') && Number(value.Delay) > 0) {
            referencedRequirements.add(value.Requirements)
          }
        }
      }
      if (battle && ['CAbilBuild', 'CAbilTrain', 'CAbilResearch'].includes(entity.typeId)) {
        for (const { value } of entity.fields.InfoArray ?? []) {
          const requirement = value?.Button?.Requirements
          if (typeof requirement === 'string' && requirement && requirement !== '$Null') referencedRequirements.add(requirement)
        }
      }
      if (battle && entity.typeId === 'CAbilMorph') {
        const requirement = entity.fields.CmdButtonArray?.find(({ index }) => index === 'Execute')?.value?.Requirements
        if (typeof requirement === 'string' && requirement && requirement !== '$Null') referencedRequirements.add(requirement)
      }
      entities.push(entity)
    }
  }
  if (battle) {
    warpSourceFacts(catalog, entities)
    const present = new Set(entities.filter(entity => entity.namespace === 'Effect').map(entity => entity.entityId))
    const effects = new Set(entities.filter(entity => entity.namespace === 'Weapon')
      .map(entity => entity.fields.Effect || entity.entityId))
    const validators = new Set()
    for (const entity of entities) {
      if (entity.typeId !== 'CBehaviorBuff') continue
      const disable = entity.fields.DisableValidatorArray
      if (!Array.isArray(disable) || disable.length !== 1) continue
      const link = disable[0]?.value
      if (typeof link !== 'string' || !link || link === '$Null') continue
      const validator = readEntity('Validator', link, attackValidatorFields)
      if (validator?.typeId !== 'CValidatorUnitCompareCargo') continue
      entity.fields.Modification = readEntity('Behavior', entity.entityId, behaviorModification)?.fields.Modification
      validators.add(link)
    }
    const hasDefaultMissileValidator = completeCatalog && catalog.resolveTemplate('CEffectLaunchMissile')?.element.children
      .some(child => child.name === 'ValidatorArray' && child.attributes.index === undefined &&
        child.attributes.value === '##id##TargetFilters')
    const declaredValidators = hasDefaultMissileValidator
      ? new Set(catalog.declarations('Validator').map(({ entityId }) => entityId.toLowerCase())) : undefined
    const declaredEffects = completeCatalog
      ? new Set(catalog.declarations('Effect').map(({ entityId }) => entityId.toLowerCase())) : undefined
    if (declaredEffects) {
      for (const weapon of entities) {
        if (weapon.namespace !== 'Weapon') continue
        const candidate = literalWeaponEffectCandidate(weapon.entityId, weapon.fields.Effect)
        if (candidate && declaredEffects.has(candidate.toLowerCase())) effects.add(candidate)
      }
    }
    for (const id of effects) {
      if (typeof id !== 'string' || !id || id === '$Null') continue
      const effect = readEntity('Effect', id, attackEffectFields)
      if (!effect) continue
      if (['CEffectDamage', 'CEffectSet', 'CEffectLaunchMissile', 'CEffectUserData'].includes(effect.typeId)) {
        const fields = catalog.resolve('Effect', id)?.element.children ?? []
        const scaled = fields
          .filter(field => ['Amount', 'Chance', 'MaxCount', 'MinCount'].includes(field.name) &&
            field.children.some(child => child.name === 'AccumulatorArray')).map(field => field.name)
        if (scaled?.length) effect.fields.AccumulatedFields = scaled
        if (scaled.includes('Amount') && ['CEffectDamage', 'CEffectUserData'].includes(effect.typeId)) {
          effect.fields.AmountExpression = accumulation(catalog, fields.find(field => field.name === 'Amount'))
        }
      }
      if (declaredEffects && effect.typeId === 'CEffectCreatePersistent') {
        const location = effect.fields.WhichLocation
        if (location?.Effect && location.Effect === location.Value && !declaredEffects.has(location.Effect.toLowerCase())) {
          effect.fields.MissingLocationEffect = location.Effect
        }
        const absentPhases = []
        for (const [field, suffix] of Object.entries(persistentTemplatePhases)) {
          const link = effect.fields[field]
          if (typeof link !== 'string' || link !== id + suffix || declaredEffects.has(link.toLowerCase())) continue
          const origin = catalog.provenance('Effect', id)?.field(field)
          const template = origin?.entityId && catalog.entries.get('Effect', origin.entityId)
          // Only a named class template's unresolved token is optional. An authored link remains a dependency.
          if (template?.default !== '1' || template.data[field] !== '##id##' + suffix) continue
          absentPhases.push({ field, link })
          delete effect.fields[field]
        }
        if (absentPhases.length) effect.fields.AbsentDefaultPhaseEffects = absentPhases
      }
      if (effect.typeId === 'CEffectSwitch') {
        for (const { value } of effect.fields.CaseArray ?? []) {
          if (value?.Validator) validators.add(value.Validator)
          if (value?.Effect) effects.add(value.Effect)
        }
      }
      for (const field of ['InitialEffect', 'FinalEffect', 'ExpireEffect', 'LaunchEffect', 'ImpactEffect', 'CaseDefault']) {
        if (effect.fields[field]) effects.add(effect.fields[field])
      }
      for (const field of ['EffectArray', 'PeriodicEffectArray']) {
        for (const step of effect.fields[field] ?? []) {
          if (step.value) effects.add(step.value)
        }
      }
      const effectValidators = effect.fields.ValidatorArray
      if (Array.isArray(effectValidators)) {
        // Core supplies a name for an optional missile validator even when no such entry exists.
        // A missing hand-authored link or a declared validator still needs to be resolved.
        const candidate = effect.typeId === 'CEffectLaunchMissile'
          ? effectValidators.find(({ index }) => String(index) === '0')?.value : undefined
        const origin = declaredValidators && typeof candidate === 'string' && candidate.endsWith('TargetFilters') &&
          !declaredValidators.has(candidate.toLowerCase()) ? catalog.provenance('Effect', id)?.leaf('ValidatorArray', ['0']) : undefined
        const absentDefault = origin?.entityId === '' && origin.typeId === 'CEffectLaunchMissile' &&
          origin.source.rootId.toLowerCase() === 'file:mods/core.sc2mod' ? candidate : undefined
        effect.fields.ValidatorArray = effectValidators.filter(({ index, value }) => {
          if (typeof value !== 'string' || !value || value === '$Null') return false
          if (String(index) === '0' && value === absentDefault) {
            effect.fields.AbsentDefaultTargetValidator = value
            return false
          }
          validators.add(value)
          return true
        })
      }
      if (!present.has(id)) entities.push(effect)
      if (process.env.VISE_TRACE_EFFECT && id.toLowerCase().includes(process.env.VISE_TRACE_EFFECT.toLowerCase())) {
        console.error(JSON.stringify(effect))
      }
    }
    for (const id of validators) {
      const validator = readEntity('Validator', id, attackValidatorFields)
      if (!validator) continue
      if (validator.typeId === 'CValidatorCombine') {
        for (const item of validator.fields.CombineArray ?? []) {
          if (typeof item.value === 'string' && item.value && item.value !== '$Null') validators.add(item.value)
        }
      }
      entities.push(validator)
    }
  }
  // The queues an add-on opens (cutFacts: addOnLanes). Only the count is kept: other modifications have readers of their own.
  if (battle) for (const entity of entities) {
    if (entity.typeId !== 'CBehaviorBuff') continue
    const { Modification, Requirements } = readEntity('Behavior', entity.entityId, queueBehavior)?.fields ?? {}
    if (!(Number(Modification?.QueueCount) > 0)) continue
    entity.fields.Modification = { ...entity.fields.Modification, QueueCount: Modification.QueueCount }
    entity.fields.Requirements = Requirements
    if (typeof Requirements === 'string' && Requirements && Requirements !== '$Null') referencedRequirements.add(Requirements)
  }
  const nodes = new Set()
  const requirementFields = new Set(['NodeArray'])
  const nodeFields = new Set(['OperandArray', 'Count', 'Link'])
  for (const id of referencedRequirements) {
    const requirement = readEntity('Requirement', id, requirementFields)
    if (!requirement) continue
    entities.push(requirement)
    for (const { index, value } of requirement.fields.NodeArray ?? []) {
      if ((index === 'Use' || (battle && index === 'Show')) && value?.Link && value.Link !== '$Null') nodes.add(value.Link)
    }
  }
  for (const id of nodes) {
    const node = readEntity('RequirementNode', id, nodeFields)
    if (!node) continue
    entities.push(node)
    for (const { value } of node.fields.OperandArray ?? []) {
      if (typeof value === 'string' && value && value !== '$Null') nodes.add(value)
    }
  }
  return entities
}

// EnginePortSC2.ReadMakes binds the preparation effect by product and slot. The shared
// ConstructionData registration chooses the release command. Only the unguarded first
// building in a free primary queue can be exercised without a broader tech fixture.
function preparedBuildings(catalog, facts) {
  const registrations = []
  for (const row of catalog.resolve('User', 'ConstructionData')?.element.children ?? []) {
    if (row.name !== 'Instances') continue
    const fields = Object.fromEntries(row.children.filter(item => item.name === 'GameLink')
      .map(item => [item.children.find(node => node.name === 'Field')?.attributes.Id, item.attributes.GameLink]))
    if (fields.abilityBuild && fields.abilityPlaceGroup && fields.abilityPlace) registrations.push(fields)
  }
  const children = (item, name) => item?.children.filter(child => child.name === name) ?? []
  const rows = []
  for (const { deploy } of facts.races[0].start.map(unit => facts.types[unit.type])) {
    if (!deploy) continue
    const maker = facts.types[deploy.product]
    const links = new Set(children(catalog.resolve('Unit', maker.id)?.element, 'AbilArray').map(node => node.attributes.Link))
    for (const registration of registrations) {
      const { abilityBuild, abilityPlaceGroup, abilityPlace, abilityBuildAdvanced, abilityTrain } = registration
      if (![abilityBuild, abilityPlaceGroup, abilityPlace].every(key => links.has(key))) continue
      if (links.has(abilityBuildAdvanced) && links.has(abilityTrain)) {
        for (const m of maker.makes) {
          const preparation = yardTrainPreparation(catalog, registration, m, facts.types[m.product])
          if (preparation) m.preparation = preparation
        }
      }
      const build = catalog.resolve('Abil', abilityBuild)
      const release = catalog.resolve('Abil', abilityPlaceGroup)
      if (build?.typeId !== 'CAbilSpecialize' || release?.typeId !== 'CAbilBuild') continue
      for (const item of children(release.element, 'InfoArray')) {
        const { Unit: product, index: slot } = item.attributes
        if (!product || !/^Build[1-9]\d*$/u.test(slot)) continue
        const prepare = children(build.element, 'InfoArray').find(n => n.attributes.index === 'Specialize' + slot.slice(5))
        if (prepare?.attributes.Effect !== product + '@Construction') continue
        const requirement = children(prepare, 'Button')[0]?.attributes.Requirements
        const gates = children(catalog.resolve('Requirement', requirement)?.element, 'NodeArray')
        const gate = key => gates.find(n => n.attributes.index === key)?.attributes.Link
        const support = gate('Show') === 'RTSSupportQueueNotOccupied'
        if (!gate('Use') || (!support && gate('Show') !== 'RTSPrimaryQueueNotOccupied')) continue
        if (support && !facts.types.some(t => t.id === product && t.resourceGas)) continue
        const operands = node => children(node?.element, 'OperandArray')
        const readyAny = []
        const readyAll = []
        const complete = node => {
          const count = children(node?.element, 'Count')[0]?.attributes
          if (node?.typeId !== 'CRequirementCountUnit' || count?.State !== 'CompleteOnly') return -1
          return facts.types.findIndex(t => t?.id === count.Link && t.structure)
        }
        const visit = (id, depth) => {
          if (!id || depth > 5) return false
          const node = catalog.resolve('RequirementNode', id)
          if (node?.typeId === 'CRequirementConst') return children(node.element, 'Value')[0]?.attributes.value === '1'
          if (node?.typeId === 'CRequirementAnd') return operands(node).every(o => visit(o.attributes.value, depth + 1))
          if (node?.typeId === 'CRequirementOr' && !readyAny.length && operands(node).length === 2) {
            for (const o of operands(node)) readyAny.push(complete(catalog.resolve('RequirementNode', o.attributes.value)))
            return readyAny.every(t => t > 0)
          }
          const t = complete(node)
          if (t <= 0) return false
          readyAll.push(t)
          return true
        }
        if (!visit(gate('Use'), 0)) continue
        const placeGate = children(item, 'Button')[0]?.attributes.Requirements
        const placeShow = children(catalog.resolve('Requirement', placeGate)?.element, 'NodeArray')
        if (placeShow.length !== 1 || placeShow[0].attributes.index !== 'Show') continue
        const held = catalog.resolve('RequirementNode', placeShow[0].attributes.Link)
        const count = children(held?.element, 'Count')[0]?.attributes
        if (held?.typeId !== 'CRequirementCountBehavior' || count?.State !== 'CompleteOnlyAtUnit' ||
            count.Link !== product + '@ConstructionCompleted') continue
        const charge = children(item, 'Charge')[0]?.attributes
        if (charge?.Location !== 'Unit' || Number(charge.CountUse) !== 1 || Number(charge.CountMax) !== 1 ||
            Number(charge.CountStart) !== 0 || charge.Link !== slot) continue
        const reset = catalog.resolve('Effect', product + '@ResetChargeTimeStart')
        const cost = children(reset?.element, 'Cost').find(n => n.attributes.index === '0')?.attributes
        if (cost && cost.Abil !== abilityPlace + ',' + slot) continue
        const seconds = Number(cost?.ChargeTimeUse ?? charge.TimeUse)
        const resources = children(prepare, 'Resource')
        const price = ['Minerals', 'Vespene'].map(key => Number(resources.find(n => n.attributes.index === key)?.attributes.value ?? 0))
        const entry = maker.makes.findIndex(m => m.kind === 'build' && m.technology?.requirement === placeGate &&
          facts.types[m.product].id === product)
        if (entry < 0 || !Number.isFinite(seconds) || seconds <= 0 || !price.some(v => v > 0) ||
            !price.every((v, i) => Number.isSafeInteger(v) && v === facts.types[maker.makes[entry].product].cost[i])) continue
        rows.push({ maker: deploy.product, entry, prepare: abilityBuild + ',' + prepare.attributes.index,
          place: abilityPlaceGroup + ',' + slot, requirement, placeGate, readyAny, readyAll, support, price, seconds, charge: charge.Link })
      }
    }
  }
  return rows
}

function* userRows(catalog, table) {
  for (const instance of catalog.resolve('User', table)?.element.children ?? []) {
    if (instance.name !== 'Instances') continue
    const cells = new Map()
    for (const node of instance.children) {
      const field = node.children.find(child => child.name === 'Field')?.attributes
      const value = node.attributes[node.name]
      const index = Number(field?.Index ?? 0)
      if (field?.Id && Number.isInteger(index) && index >= 0 && value && value !== '$Null') {
        cells.set(`${field.Id}/${index}`, value)
      }
    }
    const at = (field, index = 0) => cells.get(`${field}/${index}`)
    yield { id: instance.attributes.Id, at }
  }
}

// Mirrors the limits passed to TechTreeSetProduceCap by the melee initializer.
function productionCaps(catalog, entities, facts) {
  const rows = [...userRows(catalog, 'MeleeSetting_HeroLimit')]
  const fallback = rows.find(r => r.id === '[Default]')?.at('Limit')
  const units = new Map(entities.filter(e => e.namespace === 'Unit').map(e => [e.entityId, e.fields]))
  return rows.flatMap(({ at }) => {
    const link = at('Hero')
    if (!link) return []
    const types = facts.types.flatMap((t, i) => i && (t.id === link ||
      units.get(t.id)?.TechAliasArray?.some(a => a.value === link)) ? [i] : [])
    if (!types.length) return []
    const limit = Number(at('Limit') ?? fallback)
    assert.ok(Number.isSafeInteger(limit) && limit >= 0, 'Invalid produce cap for ' + link)
    return [{ link, types, limit }]
  })
}

function economyProfiles(catalog) {
  const profiles = new Map()
  for (const { id, at } of userRows(catalog, 'UniversalAI')) {
    const slots = (field, count) => Array.from({ length: count }, (_, index) => at(field, index)).filter(Boolean)
    const race = at('Race')
    if (Number(at('MeleeProfileVersion')) !== 1 || !race) continue
    assert.ok(id && !profiles.has(race), 'Conflicting economy profiles for race ' + race)
    const busyBehaviors = []
    for (let index = 0; index < 8; index++) {
      const behavior = at('BusyBehavior', index)
      const charge = at('BusyCharge', index)
      const mode = at('BusyMode', index)
      const returnAbility = at('BusyReturn', index)
      if (!behavior && !charge && !mode && !returnAbility) continue
      if (returnAbility) assert.ok(charge && catalog.resolve('Abil', returnAbility)?.typeId === 'CAbilEffectInstant',
        id + ': invalid BusyReturn ' + returnAbility)
      if (mode) assert.ok(charge && catalog.resolve('Behavior', mode), id + ': invalid BusyMode ' + mode)
      assert.ok(behavior && catalog.resolve('Behavior', behavior), id + ': unresolved BusyBehavior at ' + index)
      if (charge) assert.ok(catalog.resolve('Abil', charge), id + ': unresolved BusyCharge ' + charge)
      busyBehaviors.push({ behavior, charge, mode, returnAbility })
    }
    profiles.set(race, { id, ...(busyBehaviors.length && { busyBehaviors }), hall: at('TownHall'), supply: at('Supply'), extractor: at('Extractor'),
      scout: slots('Scout', 4), support: slots('Support', 8), carriers: slots('Carrier', 4),
      builder: at('Builder'), caller: at('BuilderCaller'), ability: at('BuilderAbility'),
      capability: at('BuilderCallCapability'), reach: Number(at('BuilderReach') ?? 0) })
  }
  return profiles
}

const args = process.argv.slice(2)
const cascArgs = args.filter(arg => arg.startsWith('--casc='))
const battle = args.includes('--battle-facts')
const fixtureRaces = args.filter(a => a.startsWith('--profile-fixture=')).map(a => a.slice('--profile-fixture='.length))
const profileSource = fixtureRaces.length ? JSON.parse(await readFile(new URL('../race-config.json', import.meta.url), 'utf8')) : null
const traceRequirements = args.includes('--trace-requirements')
assert.ok(!traceRequirements || battle, 'Requirement traces need --battle-facts')
const landingArgs = args.filter(a => a.startsWith('--landing-effect='))
const landingEffect = landingArgs[0]?.slice('--landing-effect='.length)
assert.ok(!landingArgs.length || (landingArgs.length === 1 && battle && landingEffect),'Expected one landing effect with --battle-facts')
const air = battle || args.includes('--air-facts')
const economy = air || args.includes('--economy-facts')
const requested = new Set(args.filter(arg => arg.startsWith('--race=')).map(arg => arg.slice('--race='.length)))
assert.ok(new Set(fixtureRaces).size === fixtureRaces.length &&
  fixtureRaces.every(r => battle && requested.has(r) && Object.hasOwn(profileSource.races, r)),
  'Each --profile-fixture=ID needs a configured, explicitly selected battle race')
const [source, output, ...extra] = args.filter(arg =>
  !arg.startsWith('--landing-effect=') && !arg.startsWith('--casc=') && !arg.startsWith('--race=') && !arg.startsWith('--profile-fixture=') && arg !== '--economy-facts' && arg !== '--air-facts' && arg !== '--battle-facts' && arg !== '--trace-requirements')
assert.ok(source && output && !extra.length && cascArgs.length <= 1,
  'Usage: node build-tech-targets.mjs AUDITED_QUEUE.json OUTPUT.json [--casc=ABS_SC2_INSTALL] [--economy-facts|--air-facts|--battle-facts [--landing-effect=ID] [--trace-requirements] [--profile-fixture=ID ...]] [--race=ID ...]')
assert.ok(!economy || cascArgs.length === 1, 'Campaign simulation facts require the installed SC2 CASC')
const input = path.resolve(source)
const bytes = await readFile(input)
const queue = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/u, ''))
const { plans, active } = verifyCampaignQueue(queue, path.dirname(input))
assert.ok(path.isAbsolute(queue.runtime), 'Expected an absolute queue runtime')
const { factions } = JSON.parse(await readFile(new URL('./factions.json', import.meta.url), 'utf8'))
const groups = new Map()
const knownRaces = new Set()
for (const plan of plans.filter(row => row.difficulty === 'Medium')) {
  const graph = plan.matches[0].packageGraphSha256
  const race = factions[plan.faction].race || stockIds[plan.faction]
  assert.ok(race && race !== '$catalog')
  knownRaces.add(race)
  if (requested.size > 0 && !requested.has(race)) continue
  if (!groups.has(graph)) groups.set(graph, [])
  groups.get(graph).push({ faction: plan.faction, race })
}
for (const race of requested) assert.ok(knownRaces.has(race), 'Race is absent from the audited campaign: ' + race)
const documents = new Map()
const checked = new Map()
const targets = Object.create(null)
const races = Object.create(null)
const graphs = Object.create(null)
const casc = cascArgs.length ? await openQueueCasc(cascArgs[0].slice('--casc='.length), queue) : null
const cascPackage = casc ? key => cascCatalogPackage(casc.reader, key) : undefined
try {
  for (const [id, members] of groups) {
    const graph = queue.packageGraphs[id]
    assert.equal(hash(JSON.stringify(graph)), id, 'Package graph digest differs')
    const identity = consistentPackageIdentity({ before: graph, after: graph, consistent: true }, controller)
    assert.ok(identity, 'Expected a graph for the ordinary ViseAI')
    for (const entry of graph.packages) {
      assert.match(entry.reference, /^file:Mods\/[^,]+\.SC2Mod$/iu)
      if (!checked.has(entry.reference)) checked.set(entry.reference, await fingerprintPackage(path.join(queue.runtime, entry.reference.slice(5))))
      assert.deepEqual(checked.get(entry.reference), { sha256: entry.sha256, dependencies: entry.dependencies },
        'Installed package differs from the queue: ' + entry.reference)
    }
    const selected = members.map(m => m.race).filter(r => fixtureRaces.includes(r))
    const fixture = selected.length ? { schema: await readFile(new URL('../UniversalAI.UserData.xml', import.meta.url), 'utf8'),
      instances: raceProfileXml(profileSource, selected) } : undefined
    const { resolved, ...provenance } = await resolveQueueCatalog(queue.runtime, graph, documents,
      battle ? battleRelevant : air ? airRelevant : economy ? economyRelevant : relevant, cascPackage, fixture)
    graphs[id] = { identity, ...provenance }
    const profiles = economy ? economyProfiles(resolved) : null
    for (const race of selected) assert.ok(profiles.has(race), 'Unresolved profile fixture ' + race)
    const completeCatalog = provenance.unavailableNativePackages.length === 0
    const entities = productionEntities(resolved, battle ? battleFields : air ? airFields : economy ? economyFields : fields,
      profiles, battle, completeCatalog)
    if (traceRequirements) {
      graphs[id].requirements = entities.filter(e => e.namespace === 'Requirement' || e.namespace === 'RequirementNode')
        .map(({ namespace, typeId, entityId, fields }) => ({ namespace, typeId, entityId, fields }))
    }
    const declaredWeapons = air && completeCatalog
      ? new Set(resolved.declarations('Weapon').map(({ entityId }) => entityId))
      : undefined
    for (const { faction, race } of members) {
      assert.ok(!Object.hasOwn(targets, race), 'More than one campaign graph for Race ' + race)
      if (economy) {
        targets[race] = cutFacts(entities, race, profiles.get(race), air, declaredWeapons, battle)
        if (battle) {
          const caps = productionCaps(resolved, entities, targets[race])
          if (caps.length) targets[race].productionCaps = caps
          const yards = preparedBuildings(resolved, targets[race])
          if (yards.length) targets[race].yards = yards
          const local = localProduction(resolved, targets[race])
          if (local) targets[race].local = local
          // The rules of a faction act in the game (ProductionRules.galaxy); the bench does not play them yet.
          const rules = [...userRows(resolved, 'UniversalAIProduction')].filter(({ at }) => at('Race') === race).length
          if (rules) console.warn(`${race}: ${rules} production rules are not in the facts`)
          if (traceRequirements) {
            const { sources, upgradeAffected } = cutTechTargets(entities, race)
            const map = new Map(entities.map(e => [e.namespace + '/' + e.entityId, e.fields]))
            targets[race].studies = Object.entries(sources).flatMap(([upgrade, recipes]) =>
              recipes.filter(s => s.kind === 'CAbilResearch').flatMap(s => {
                const info = map.get('Abil/' + s.ability)?.InfoArray?.find(x => x.index === s.entry)?.value
                const command = s.ability + ',' + s.entry
                const card = map.get('Unit/' + s.maker)?.TrainCardCommands?.includes(command) ?? false
                if (!info?.Time || info.Upgrade !== upgrade) return []
                const price = ['Minerals', 'Vespene'].map(k => Number(info.Resource?.find(v => v.index === k)?.value ?? 0))
                return [{ upgrade, command, maker: s.maker, requirement: s.requirement, card, price,
                  ...(hasDefaultButton(info.Button) && { defaultButton: true }),
                  ...lifeArmorEffect(map.get('Upgrade/' + upgrade)),
                  seconds: Number(info.Time), affected: upgradeAffected[upgrade]?.types ?? [] }]
              }))
            // Alternate forms need durability for impact checks, never a synthetic production recipe.
            const roster = new Set(targets[race].types.map(t => t.id))
            const forms = targets[race].studies.filter(s => s.lifeArmorBonus).flatMap(s => s.lifeArmorRecipients ?? s.affected)
            const armorForms = [...new Set(forms)].filter(id => !roster.has(id)).sort().flatMap(id => {
              const durability = unitDurability(map.get('Unit/' + id))
              return durability ? [{ id, ...durability }] : []
            })
            if (armorForms.length) targets[race].armorForms = armorForms
          }
          if (traceRequirements) {
            targets[race].missingRequirements = targets[race].types.flatMap(maker =>
              maker.makes.flatMap(({ technology, product, command }) => {
                if (!technology || resolved.resolve('Requirement', technology.requirement)) return []
                return [{ maker: maker.id, product: targets[race].types[product].id, command, requirement: technology.requirement }]
              }))
          }
        }
        races[race] = { faction, packageGraphSha256: id }
        console.log(`${faction} (${race}): ${targets[race].types.length - 1} unit types for economy simulation`)
        continue
      }
      const { targets: names, ...evidence } = cutTechTargets(entities, race)
      targets[race] = names
      races[race] = { faction, packageGraphSha256: id, ...evidence }
      console.log(`${faction} (${race}): ${names.length} candidates, ${evidence.warnings.length} warnings, ${provenance.unavailableNativePackages.length} unavailable packages`)
    }
  }
  assert.equal(Object.keys(races).length, requested.size || active.length)
  await casc?.assertStable()
  targets.$catalog = { input, sha256: hash(bytes), expectedBaseBuild: queue.expectedBaseBuild,
    ...(fixtureRaces.length && { offlineProfileFixtures: fixtureRaces }),
    bundledDataSource: casc ? 'Installed SC2 CASC' : 'SC2GameData reference XML',
    ...(economy && { activeFactionCount: active.length }), ...(air && { aircraftFixtures: true }), ...(battle && { battleFixtures: true }),
    ...(casc && { nativeCasc: { version: casc.version, buildKey: casc.buildKey,
      rootContentKey: casc.reader.rootContentKey, clientSha256: casc.clientSha256 } }), graphs, races }
  await writeFile(path.resolve(output), `${JSON.stringify(targets, null, 2)}\n`, { flag: 'wx' })
} finally {
  await casc?.reader.close()
}
