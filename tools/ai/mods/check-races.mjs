// Audit races and candidate owner profiles against an explicit resolved melee catalog.
// Usage: node check-races.mjs catalog.json [--profile=file.xml]... [--race=RaceId]...
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { modkit } from '../workspace.mjs'
import { OPENING_ROLES } from '../game/race-config.mjs'
const { parseCatalogXmlElements } = await import(modkit('modkit-extensions-blizzard/starcraft2/dist/modules/data/shared/catalog-engine/xml/index.js'))

const args = process.argv.slice(2)
const [catalogPath, ...options] = args
if (!catalogPath || catalogPath.startsWith('--') || options.some(arg => !/^--(?:profile|race)=.+/u.test(arg))) {
  throw new Error('Usage: node check-races.mjs catalog.json [--profile=file.xml]... [--race=RaceId]...')
}
const paths = options.filter(arg => arg.startsWith('--profile=')).map(arg => path.resolve(arg.slice(10)))
const requested = new Set(options.filter(arg => arg.startsWith('--race=')).map(arg => arg.slice(7)))
const digest = bytes => createHash('sha256').update(bytes).digest('hex')
const empty = value => !value || value === '$Null'

function profilesIn(bytes) {
  return parseCatalogXmlElements(bytes.toString('utf8')).flatMap(root => root.name === 'Catalog'
    ? root.children.filter(entry => entry.name === 'CUser' && entry.attributes.id === 'UniversalAI') : [])
}

const schema = profilesIn(readFileSync(new URL('../UniversalAI.UserData.xml', import.meta.url)))
const schemaFields = new Map(schema.flatMap(user => user.children.filter(entry => entry.name === 'Fields').map(entry => [
  entry.attributes.Id, {
    type: entry.attributes.Type, count: Number(entry.attributes.Count),
    namespace: entry.children.find(child => child.name === 'GameLinkType')?.attributes.value ?? entry.attributes.Type,
  },
])))
const bytes = readFileSync(catalogPath)
const { entities } = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/u, ''))
if (!Array.isArray(entities)) throw new Error('Expected a resolved Data dump with an entities array')
const catalogs = new Map()
for (const entity of entities) {
  if (!catalogs.has(entity.namespace)) catalogs.set(entity.namespace, new Map())
  catalogs.get(entity.namespace).set(entity.entityId, entity.fields ?? {})
}
const races = catalogs.get('Race')
if (!races?.size) throw new Error('No Race entries in the resolved catalog')
const profiles = []
const issues = []
const sources = []
for (const file of paths) {
  const bytes = readFileSync(file)
  const users = profilesIn(bytes)
  const instances = users.flatMap(user => user.children.filter(entry => entry.name === 'Instances'))
  sources.push({ file, sha256: digest(bytes), instances: instances.length })
  if (instances.length === 0) issues.push({ file, problem: 'No UniversalAI instances' })
  for (const instance of instances) {
    const id = instance.attributes.Id
    const cells = new Map()
    const problems = []
    for (const value of instance.children) {
      const target = value.children.find(entry => entry.name === 'Field')?.attributes
      const field = schemaFields.get(target?.Id)
      const index = Number(target?.Index ?? 0)
      const data = value.attributes[value.name]
      if (!field || field.type !== value.name || !Number.isInteger(index) || index < 0 ||
          index >= field.count || data === undefined) {
        problems.push('Invalid field, type or index: ' + (target?.Id ?? value.name))
        continue
      }
      const cell = target.Id + ':' + index
      if (cells.has(cell)) problems.push('Duplicate field: ' + cell)
      cells.set(cell, data)
    }
    const at = (name, index = 0) => cells.get(name + ':' + index)
    const race = at('Race') ?? ''
    const version = Number(at('MeleeProfileVersion') ?? 0)
    if (!id) problems.push('Missing instance ID')
    if (!races.has(race)) problems.push('Missing race in resolved catalog: ' + race)
    if (version === 1) {
      for (const [cell, value] of cells) {
        if (empty(value)) continue
        const name = cell.split(':')[0]
        const kind = schemaFields.get(name).namespace
        if (['Unit', 'Abil', 'Behavior', 'Upgrade'].includes(kind) && !catalogs.get(kind)?.has(value)) {
          problems.push(cell + ' references missing ' + kind + ': ' + value)
        }
      }
      const openingRows = schemaFields.get('OpeningCount').count
      let openingLength = 0
      for (let index = 0; index < openingRows; index += 1) {
        const count = Number(at('OpeningCount', index) ?? 0)
        const unit = at('OpeningUnit', index)
        const role = at('OpeningRole', index) ?? ''
        if (count === 0 && empty(unit) && role === '') continue
        const row = 'Opening row ' + (index + 1)
        if (index !== openingLength) problems.push(row + ' follows an empty row')
        openingLength = index + 1
        if (!Number.isInteger(count) || count < 1 || count > 200) problems.push(row + ' needs a count from 1 to 200')
        if (empty(unit) === (role === '')) problems.push(row + ' needs exactly one unit or role')
        if (role !== '' && !OPENING_ROLES.includes(role)) problems.push(row + ' has unknown role: ' + role)
      }
      const calls = ['Builder', 'BuilderCaller', 'BuilderAbility', 'BuilderCallCapability'].map(name => at(name))
      const reach = Number(at('BuilderReach') ?? 0)
      if (calls.some(value => !empty(value)) || reach !== 0) {
        if (empty(calls[0]) || empty(calls[1]) || (empty(calls[2]) && empty(calls[3])) ||
            (calls[3]?.length ?? 0) > 128 || !Number.isInteger(reach) || reach < 4 || reach > 500) {
          problems.push('Incomplete builder declaration')
        }
      }
      for (let index = 0; index < schemaFields.get('BusyCharge').count; index += 1) {
        if (!empty(at('BusyReturn', index)) && empty(at('BusyCharge', index))) {
          problems.push('BusyReturn without BusyCharge: ' + index)
        }
        if (!empty(at('BusyMode', index)) && empty(at('BusyCharge', index))) {
          problems.push('BusyMode without BusyCharge: ' + index)
        }
        if (!empty(at('BusyCharge', index)) && empty(at('BusyBehavior', index))) {
          problems.push('BusyCharge without BusyBehavior: ' + index)
        }
      }
      for (let index = 0; index < schemaFields.get('BuffBehavior').count; index += 1) {
        if (empty(at('BuffBehavior', index)) !== empty(at('BuffGiver', index))) {
          problems.push('Incomplete BuffBehavior/BuffGiver pair: ' + index)
        }
      }
    }
    profiles.push({ race, id, version, file, problems })
  }
}
for (const profile of profiles) {
  if (profiles.some(other => other !== profile && other.id === profile.id)) {
    profile.problems.push('Repeated UniversalAI instance ID: ' + profile.id)
  }
  for (const problem of profile.problems) issues.push({ race: profile.race, instance: profile.id, file: profile.file, problem })
}
for (const race of requested) {
  if (!races.has(race)) issues.push({ race, problem: 'Requested race not found in the resolved catalog' })
}
const roster = []
for (const [race, fields] of [...races].sort(([left], [right]) => left.localeCompare(right))) {
  if (requested.size > 0 && !requested.has(race)) continue
  const candidates = profiles.filter(profile => profile.race === race)
  const supported = candidates.filter(profile => profile.version === 1)
  if (supported.length > 1) issues.push({ race, problem: 'Multiple melee profiles for the same race' })
  const status = supported.length > 1 ? 'conflict' : candidates.some(profile => profile.problems.length > 0) ? 'invalid'
    : supported.length === 1 ? 'candidate' : candidates.length > 0 ? 'unsupported' : 'absent'
  const startingUnits = (Array.isArray(fields.StartingUnitArray) ? fields.StartingUnitArray : [])
    .map(entry => entry.value?.Unit).filter(value => !empty(value))
  roster.push({ race, attributeId: fields.AttributeId ?? null, startingUnits, profile: status, instances: candidates.map(({ id, version, file }) => ({ id, version, file })) })
}
console.log(JSON.stringify({ catalog: path.resolve(catalogPath), catalogSha256: digest(bytes), sources, roster, issues }, null, 2))
process.exitCode = issues.length > 0 ? 1 : 0
