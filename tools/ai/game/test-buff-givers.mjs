// Who gives a behaviour, how far and in which shape: the engine port on the data shapes of real factions.
import assert from 'node:assert/strict'
import test from 'node:test'
import { portReader } from './port-catalog.mjs'

const node = (name, attributes = {}, ...children) => ({ name, attributes, children })
const field = (name, value, extra = {}) => node(name, { value, ...extra })
const link = (name, Link, extra = {}) => node(name, { Link, ...extra })
const structure = (id, ...children) => ['Unit', id, node('CUnit', {}, field('Attributes', '1', { index: 'Structure' }), ...children)]
const count = (id, Link, State = 'CompleteOnlyAtUnit') => ['RequirementNode', id, node('CRequirementCountBehavior', {}, node('Count', { Link, State }))]
const morph = (id, Unit) => ['Abil', id, node('CAbilMorph', {}, node('InfoArray', { Unit }))]
const catalog = entries => {
  const map = new Map(entries.map(([namespace, id, element]) => [namespace + '/' + id, { typeId: element.name, element }]))
  return { resolve: (namespace, id) => map.get(namespace + '/' + id) ?? null }
}
// One train ability whose recipe n asks for behaviour n.
const train = (...nodes) => [['Abil', 'Train', node('CAbilTrain', {}, ...nodes.map((name, at) => node('InfoArray', { index: 'Train' + (at + 1) }, node('Button', { Requirements: name }))))],
  ...nodes.flatMap(name => [['Requirement', name, node('CRequirement', {}, link('NodeArray', name, { index: 'Use' }))]])]
const recipes = (owner, n) => Array.from({ length: n }, (_, at) => [owner, 'train', '', 'Train', at])

const allied = [structure('Seaport'), structure('Hub', link('BehaviorArray', 'Unlock1'), link('AbilArray', 'Up2')),
  structure('Hub2', link('BehaviorArray', 'Unlock1'), link('BehaviorArray', 'Unlock2'), link('AbilArray', 'Up3')),
  structure('Hub3', link('BehaviorArray', 'Unlock1'), link('BehaviorArray', 'Unlock2'), link('BehaviorArray', 'Unlock3')), morph('Up2', 'Hub2'), morph('Up3', 'Hub3'),
  ...[1, 2, 3].flatMap(n => [['Behavior', 'Unlock' + n, node('CBehaviorBuff', {}, field('PeriodicEffect', 'Search' + n))],
    ['Effect', 'Search' + n, node('CEffectEnumArea', {}, node('AreaArray', { Radius: '4', Effect: 'Mark' + n }))], ['Effect', 'Mark' + n, node('CEffectApplyBehavior', {}, field('Behavior', 'Open' + n))],
    ['Behavior', 'Open' + n, node('CBehaviorBuff')], count('Need' + n, 'Open' + n)]), ...train('Need1', 'Need2', 'Need3')]
test('a hub gives by its level: the lowest shape that is enough, and how far it reaches', () => {
  // Only the first level is known at the start; the others are read off its upgrades.
  for (const units of [['Seaport', 'Hub'], ['Seaport', 'Hub3', 'Hub']]) {
    const p = portReader(catalog(allied), { units, makes: recipes('Seaport', 3) }), port = p.type('Seaport')
    for (const [at, giver] of ['Hub', 'Hub2', 'Hub3'].entries()) {
      assert.deepEqual([p.MakeCondKind(port, at, 0), p.id(p.MakeCondWhat(1, port, at, 0)), p.MakeCondReach(1, port, at, 0)], [4, giver, 4], units.join())
    }
  }
})

const umojan = [structure('Barracks', link('BehaviorArray', 'InRed')), structure('Facility', link('BehaviorArray', 'RedField')),
  ['Behavior', 'InRed', node('CBehaviorBuff', {}, field('DisableValidatorArray', 'Powered'))], ['Behavior', 'RedField', node('CBehaviorPowerSource', {}, field('Radius', '8.5'))],
  ['Validator', 'Powered', node('CValidatorLocationComparePower', {}, field('PowerSource', 'RedField'), field('Compare', 'GE'))], count('Red', 'InRed'), ...train('Red')]
test('a behaviour the maker carries but that waits for a power field comes from the field', () => {
  const units = [{ type: 'Barracks', behaviors: { InRed: 1 } }, { type: 'Barracks' }]
  const p = portReader(catalog(umojan), { units: ['Barracks', 'Facility'], makes: recipes('Barracks', 1), world: { units } })
  assert.deepEqual([p.id(p.MakeCondWhat(1, 1, 0, 0)), p.MakeCondReach(1, 1, 0, 0)], ['Facility', 8.5])
  assert.deepEqual([p.CondMet(1, 0, 1, 0, 0), p.CondMet(1, 1, 1, 0, 0), p.CondMet(1, -1, 1, 0, 0)], [true, false, false], 'the second stands outside the field')
})
test('a giver met after the recipe was read is found then', () => {
  const p = portReader(catalog(umojan), { units: ['Barracks'], makes: recipes('Barracks', 1) })
  assert.equal(p.MakeCondWhat(1, 1, 0, 0), 0)
  p.s.libCCAI_port_TypeOf('Facility')
  assert.equal(p.id(p.MakeCondWhat(1, 1, 0, 0)), 'Facility')
})

const dragon = [structure('Deep', link('AbilArray', 'Build')), structure('Nest'), structure('Pit', link('AbilArray', 'Give')),
  ['Abil', 'Build', node('CAbilBuild', {}, field('EffectArray', 'Finish', { index: 'Finish' }))], ['Effect', 'Finish', node('CEffectSet', {}, field('EffectArray', 'Apply'), field('EffectArray', 'Finish'))],
  ['Effect', 'Apply', node('CEffectApplyBehavior', {}, field('Behavior', 'Augmented'))], ['Abil', 'Give', node('CAbilEffectInstant', {}, field('Effect', 'Apply'))],
  ['Behavior', 'Augmented', node('CBehaviorBuff', {}, field('DisableValidatorArray', 'Alive'))], ['Validator', 'Alive', node('CValidatorUnitCompareVital')], count('Pits', 'Augmented'), ...train('Pits')]
test('what the maker builds gives it to its builder, the product that has the behaviour first', () => {
  const p = portReader(catalog(dragon), { units: ['Deep', 'Nest', 'Pit'], makes: [['Deep', 'train', '', 'Train', 0], ['Deep', 'build', 'Nest', 'Build', 0], ['Deep', 'build', 'Pit', 'Build', 1]] })
  assert.deepEqual([p.id(p.MakeCondWhat(1, 1, 0, 0)), p.MakeCondReach(1, 1, 0, 0)], ['Pit', 0])
  p.BuffGiver(1, 'Augmented', 'Nest')
  assert.equal(p.id(p.MakeCondWhat(1, 1, 0, 0)), 'Nest', 'the profile of the faction goes first')
})

const starport = [structure('Starport'), structure('Facility'), structure('Physics', node('AddedOnArray', { UnitLink: 'Facility', BehaviorLink: 'Attached' })),
  ['Behavior', 'Attached', node('CBehaviorBuff')], count('Cruiser', 'Attached', 'CompleteOnly'), ...train('Cruiser')]
test('a behaviour counted for the player is a structure to have, wherever it stands', () => {
  for (const behaviors of [{}, { Attached: 1 }]) {
    const p = portReader(catalog(starport), { units: ['Starport', 'Facility', 'Physics'], makes: recipes('Starport', 1), world: { behaviors, units: [{ type: 'Starport' }] } })
    assert.deepEqual([p.MakeCondKind(1, 0, 0), p.id(p.MakeCondWhat(1, 1, 0, 0)), p.id(p.MakeCondForm(1, 0, 0)), p.MakeCondReach(1, 1, 0, 0)], [1, 'Physics', 'Physics', 0])
    assert.deepEqual([p.CondMet(1, 0, 1, 0, 0), p.CondMet(1, -1, 1, 0, 0)], [!!behaviors.Attached, !!behaviors.Attached])
  }
})

test('the maker itself or another shape of it can carry the behaviour, another structure cannot', () => {
  const base = [['Behavior', 'Charged', node('CBehaviorBuff')], count('Charge', 'Charged'), ...train('Charge')]
  const giver = (entries, units) => { const p = portReader(catalog([...base, ...entries]), { units, makes: recipes('Citadel', 1) }); return p.id(p.MakeCondWhat(1, 1, 0, 0)) }
  assert.equal(giver([structure('Citadel', link('BehaviorArray', 'Charged'))], ['Citadel']), 'Citadel')
  assert.equal(giver([structure('Citadel', link('AbilArray', 'Up')), morph('Up', 'Bastion'), structure('Bastion', link('BehaviorArray', 'Charged'))], ['Citadel']), 'Bastion')
  assert.equal(giver([structure('Citadel'), structure('Obelisk', link('BehaviorArray', 'Charged'))], ['Citadel', 'Obelisk']), '')
  assert.equal(giver([structure('Citadel'), structure('Obelisk', link('AbilArray', 'Cast')), ['Abil', 'Cast', node('CAbilEffectTarget', {}, field('Effect', 'Set'))], ['Effect', 'Set', node('CEffectApplyBehavior', {}, field('Behavior', 'Charged'))]], ['Citadel', 'Obelisk']), '', 'an ability is not ordered by this')
})
