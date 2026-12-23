import assert from 'node:assert/strict'
import test from 'node:test'
import { behaviorSources, localProduction, makerNeeds } from './local-sources.mjs'

const node = (name, attributes = {}, ...children) => ({ name, attributes, children })
const field = (name, value, extra = {}) => node(name, { value, ...extra })
const link = (name, Link, extra = {}) => node(name, { Link, ...extra })
function catalog(entries) {
  const map = new Map(entries.map(([namespace, id, element]) => [namespace + '/' + id, { typeId: element.name, element }]))
  return { resolve: (namespace, id) => map.get(namespace + '/' + id) ?? null }
}
const count = (type, Link, State = 'CompleteOnlyAtUnit') => node(type, {}, node('Count', { Link, State }))
const needs = root => ['Requirement', 'Need', node('CRequirement', {}, link('NodeArray', root, { index: 'Use' }), link('NodeArray', 'Shown', { index: 'Show' }))]

test('only what is counted at the maker is a need, and a branch of an Or is marked', () => {
  const c = catalog([needs('And'),
    ['RequirementNode', 'And', node('CRequirementAnd', {}, field('OperandArray', 'Shape'), field('OperandArray', 'Depot'), field('OperandArray', 'Or'))],
    ['RequirementNode', 'Or', node('CRequirementOr', {}, field('OperandArray', 'Buff'), field('OperandArray', 'Research'))],
    ['RequirementNode', 'Shape', count('CRequirementCountUnit', 'SuperGarrison')], ['RequirementNode', 'Depot', count('CRequirementCountUnit', 'Depot', 'CompleteOnly')],
    ['RequirementNode', 'Buff', count('CRequirementCountBehavior', 'Unlocked')], ['RequirementNode', 'Research', count('CRequirementCountUpgrade', 'Weapons')],
    ['RequirementNode', 'Shown', count('CRequirementCountBehavior', 'OnlyShown')]])
  assert.deepEqual(makerNeeds(c, 'Need'), [{ kind: 'unit', link: 'SuperGarrison' }, { kind: 'behavior', link: 'Unlocked', any: true }])
  assert.deepEqual(makerNeeds(c, 'Missing'), [])
})

// The Allied command hub: its behaviour searches the area once a second and marks the structures there.
const aura = [
  ['Unit', 'Hub2', node('CUnit', {}, link('BehaviorArray', 'Unlock'))],
  ['Behavior', 'Unlock', node('CBehaviorBuff', {}, field('PeriodicEffect', 'Search'))],
  ['Effect', 'Search', node('CEffectEnumArea', {}, node('AreaArray', { Radius: '4', Effect: 'Mark' }))],
  ['Effect', 'Mark', node('CEffectApplyBehavior', {}, field('Behavior', 'Unlocked'))],
]
test('a structure spreads a behaviour over an area', () => {
  assert.deepEqual(behaviorSources(catalog(aura), 'Hub2', new Set(['Unlocked'])), [{ behavior: 'Unlocked', via: 'area', radius: 4 }])
  assert.deepEqual(behaviorSources(catalog(aura), 'Hub2', new Set(['Other'])), [])
})

test('a shape carries it, or the maker gets it for what it has built', () => {
  const c = catalog([
    ['Unit', 'CitadelCharged', node('CUnit', {}, link('BehaviorArray', 'Charged'), link('BehaviorArray', 'Gone', { removed: '1' }))],
    ['Unit', 'DeepOne', node('CUnit', {}, link('AbilArray', 'DragonBuild'))],
    ['Abil', 'DragonBuild', node('CAbilBuild', {}, node('InfoArray', { Unit: 'Pit' }), field('EffectArray', 'Finish', { index: 'Finish' }), field('EffectArray', 'Start', { index: 'Start' }))],
    ['Effect', 'Finish', node('CEffectSet', {}, field('EffectArray', 'Give'))], ['Effect', 'Give', node('CEffectApplyBehavior', {}, field('Behavior', 'Augmented'))],
    ['Effect', 'Start', node('CEffectApplyBehavior', {}, field('Behavior', 'Gone'))],
  ])
  const wanted = new Set(['Charged', 'Augmented', 'Gone'])
  assert.deepEqual(behaviorSources(c, 'CitadelCharged', wanted), [{ behavior: 'Charged', via: 'self' }])
  assert.deepEqual(behaviorSources(c, 'DeepOne', wanted), [{ behavior: 'Augmented', via: 'build', ability: 'DragonBuild', products: ['Pit'] }])
})

// The Umojan science facility: the barracks carry the behaviour, a power field of the facility switches it on.
test('a carried behaviour that needs a power field comes from the structure with that field', () => {
  const need = ['RequirementNode', 'Buff', count('CRequirementCountBehavior', 'Red')]
  const c = catalog([needs('Buff'), need,
    ['Unit', 'Barracks', node('CUnit', {}, link('BehaviorArray', 'Red'))], ['Unit', 'Facility', node('CUnit', {}, link('BehaviorArray', 'RedField'))],
    ['Behavior', 'Red', node('CBehaviorBuff', {}, field('DisableValidatorArray', 'InRed'))], ['Behavior', 'RedField', node('CBehaviorPowerSource', {}, field('Radius', '8.5'))],
    ['Validator', 'InRed', node('CValidatorLocationComparePower', {}, field('PowerSource', 'RedField'), field('Compare', 'GE'))]])
  const facts = { types: [{ id: 'Barracks', structure: true, makes: [{ technology: { requirement: 'Need' } }] }, { id: 'Facility', structure: true }] }
  assert.deepEqual(localProduction(c, facts).sources, { Red: [{ unit: 'Facility', via: 'area', radius: 8.5, power: 'RedField' }] })
  const odd = catalog([['Unit', 'Barracks', node('CUnit', {}, link('BehaviorArray', 'Red'))], ['Behavior', 'Red', node('CBehaviorBuff', {}, field('RemoveValidatorArray', 'Unread'))]])
  assert.deepEqual(behaviorSources(odd, 'Barracks', new Set(['Red'])), [{ behavior: 'Red', via: 'self', conditional: true }], 'another condition is not hidden')
})

test('a loop of effects ends', () => {
  const c = catalog([['Unit', 'A', node('CUnit', {}, link('BehaviorArray', 'B'))], ['Behavior', 'B', node('CBehaviorBuff', {}, field('InitialEffect', 'Loop'))],
    ['Effect', 'Loop', node('CEffectSet', {}, field('EffectArray', 'Loop'), field('EffectArray', 'Again'))], ['Effect', 'Again', node('CEffectApplyBehavior', {}, field('Behavior', 'B'))]])
  assert.deepEqual(behaviorSources(c, 'A', new Set(['Never'])), [])
})

test('a faction whose recipes ask their maker for nothing has no such facts', () => {
  const recipe = { technology: { requirement: 'Need' } }
  const global = catalog([needs('Depot'), ['RequirementNode', 'Depot', count('CRequirementCountUnit', 'Depot', 'CompleteOnly')]])
  assert.equal(localProduction(global, { types: [{ id: 'Factory', structure: true, makes: [recipe, {}] }] }), null)
  const local = catalog([needs('Buff'), ['RequirementNode', 'Buff', count('CRequirementCountBehavior', 'Unlocked')], ...aura])
  assert.deepEqual(localProduction(local, { types: [{ id: 'Seaport', structure: true, makes: [recipe] }, { id: 'Hub2', structure: true }, { id: 'Tank', structure: false }] }),
    { needs: { Need: [{ kind: 'behavior', link: 'Unlocked' }] }, sources: { Unlocked: [{ unit: 'Hub2', via: 'area', radius: 4 }] } })
})
