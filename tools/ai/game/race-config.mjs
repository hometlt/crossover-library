// Compiles race-config.json (per-race corrections people edit) into RaceConfig.galaxy, the
// function the game build calls for a player before its unit model is worked out.
//
//   node race-config.mjs          check the file and rewrite ../RaceConfig.galaxy
//
// A name that is not a plain id, an unknown field or a missing part of a builder stops it with a
// message that says where: a typo must not turn into a race that silently plays without its config.
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const SOURCE = path.join(here, '..', 'race-config.json'), TARGET = path.join(here, '..', 'RaceConfig.galaxy')
const ROLES = { hall: 'libCCAI_ROLE_Hall', supply: 'libCCAI_ROLE_Supply', extractor: 'libCCAI_ROLE_Extractor' }
export const OPENING_ROLES = Object.freeze(['Hall', 'Worker', 'Supply', 'Extractor', 'Maker', 'Army'])

const id = (value, where) => {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_]+$/u.test(value)) throw new Error(`race-config.json: ${where} must be a unit or ability id, got ${JSON.stringify(value)}`)
  return value
}
const only = (object, allowed, where) => {
  for (const key of Object.keys(object)) if (!allowed.includes(key)) throw new Error(`race-config.json: ${where} has an unknown field "${key}" (known: ${allowed.join(', ')})`)
}

/** The Galaxy text for a parsed race-config.json. */
export function raceConfigGalaxy(config) {
  only(config, ['about', 'races'], 'the file')
  const type = name => `libCCAI_port_TypeOf("${name}")`
  let text = '// Generated from race-config.json by game/race-config.mjs: do not edit, edit the json.\n' +
    '// The per-race corrections of the unit model; see UnitModel.galaxy for what each one does.\n' +
    'void libCCAI_cfg_Apply(int player) {\n    string race;\n    libCCAI_gf_ConfigClear(player);\n    race = PlayerRace(player);\n    if (libCCAI_cfg_ApplyProfile(player, race)) { return; }\n'
  for (const [race, entry] of Object.entries(config.races ?? {})) {
    id(race, 'a race id')
    only(entry, ['note', 'scouts', 'roles', 'builder', 'buffs', 'support', 'skipUpgrades', 'carriers', 'opening', 'busyBehaviors'], `race ${race}`)
    const lines = []
    const busy = entry.busyBehaviors ?? []
    if (!Array.isArray(busy) || busy.length > 8 || new Set(busy.map(row => JSON.stringify([row?.behavior, row?.charge, row?.mode]))).size !== busy.length) throw new Error(race + ': invalid busyBehaviors')
    for (const [index, row] of busy.entries()) {
      only(row, ['behavior', 'charge', 'mode', 'returnAbility'], race + '.busyBehaviors')
      if (row.returnAbility !== undefined && (!row.charge || typeof row.returnAbility !== 'string' || !/^[A-Za-z0-9_@]+$/u.test(row.returnAbility))) throw new Error(race + ': invalid return ability')
      lines.push(`libCCAI_port_BusyReturn[player * 8 + ${index}] = "${row.returnAbility ?? ''}";`)
      const link = row.behavior
      if (typeof link !== 'string' || !/^[A-Za-z0-9_@]+$/u.test(link)) throw new Error(race + ': invalid behavior link')
      if (row.charge !== undefined && (typeof row.charge !== 'string' || !/^[A-Za-z0-9_@]+$/u.test(row.charge))) throw new Error(race + ': invalid charge link')
      if (row.mode !== undefined && (!row.charge || typeof row.mode !== 'string' || !/^[A-Za-z0-9_@]+$/u.test(row.mode))) throw new Error(race + ': invalid busy mode')
      lines.push(`libCCAI_port_BusyMode[player * 8 + ${index}] = "${row.mode ?? ''}";`)
      lines.push(`libCCAI_port_BusyCharge[player * 8 + ${index}] = "${row.charge ?? ''}";`)
      lines.push(`libCCAI_port_BusyLink[player * 8 + ${index}] = "${link}";`)
    }
    if (busy.length) lines.push(`libCCAI_port_BusyCount[player] = ${busy.length};`)
    for (const [role, unit] of Object.entries(entry.roles ?? {})) {
      if (ROLES[role] === undefined) throw new Error(`race-config.json: race ${race} names an unknown role "${role}" (known: ${Object.keys(ROLES).join(', ')})`)
      lines.push(`libCCAI_gf_ConfigRole(player, ${ROLES[role]}, ${type(id(unit, `${race}.roles.${role}`))});`)
    }
    if (entry.builder !== undefined) {
      only(entry.builder, ['unit', 'calledBy', 'ability', 'capability', 'within'], `${race}.builder`)
      const unit = id(entry.builder.unit, `${race}.builder.unit`), caller = id(entry.builder.calledBy, `${race}.builder.calledBy`)
      const { capability } = entry.builder
      if (capability !== undefined && (typeof capability !== 'string' || !/^[A-Za-z0-9_./:@-]{1,128}$/u.test(capability))) {
        throw new Error(`race-config.json: ${race}.builder.capability must be a valid handler id`)
      }
      const ability = capability && entry.builder.ability === undefined ? undefined : id(entry.builder.ability, `${race}.builder.ability`)
      const within = entry.builder.within ?? 6
      if (!Number.isInteger(within) || within < 4 || within > 500) throw new Error(`race-config.json: ${race}.builder.within must be a whole number from 4 to 500`)
      lines.push(`libCCAI_gf_ConfigCalled(player, ${type(unit)}, ${type(caller)}, ${within});`)
      if (capability) lines.push(`libCCAI_port_CallCapability[player] = "${capability}";`)
      if (ability) lines.push(`libCCAI_port_CallSet(player, "${ability}");`)
    }
    for (const [behavior, givers] of Object.entries(entry.buffs ?? {})) {
      if (!Array.isArray(givers) || givers.length < 1) throw new Error(`race-config.json: ${race}.buffs.${behavior} is a list of unit ids`)
      for (const giver of givers) lines.push(`libCCAI_port_BuffGiver(player, "${id(behavior, `${race}.buffs`)}", "${id(giver, `${race}.buffs.${behavior}`)}");`)
    }
    for (const [index, upgrade] of (entry.skipUpgrades ?? []).entries()) lines.push(`libCCAI_port_UpgradeSkip(player, "${id(upgrade, `${race}.skipUpgrades[${index}]`)}");`)
    const support = entry.support ?? []
    if (!Array.isArray(support) || support.length > 8) throw new Error(`race-config.json: ${race}.support is a list of at most 8 unit ids`)
    for (const [index, unit] of support.entries()) lines.push(`libCCAI_gf_ConfigSupport(player, ${type(id(unit, `${race}.support[${index}]`))});`)
    // carriers: makers whose train entries hand out a unit that is put down to become a structure (an Empire yard's nanocores): the entry makes that structure.
    const carriers = entry.carriers ?? []
    if (!Array.isArray(carriers) || carriers.length > 4) throw new Error(`race-config.json: ${race}.carriers is a list of at most 4 unit ids`)
    for (const [index, unit] of carriers.entries()) lines.push(`libCCAI_port_CarrierSet(${type(id(unit, `${race}.carriers[${index}]`))});`)
    const scouts = entry.scouts ?? []
    if (!Array.isArray(scouts) || scouts.length > 4) throw new Error(`race-config.json: ${race}.scouts is a list of at most 4 unit ids`)
    for (const [index, unit] of scouts.entries()) lines.push(`libCCAI_gf_ConfigScout(player, ${type(id(unit, `${race}.scouts[${index}]`))});`)
    if (lines.length > 0) text += `    if (race == "${race}") {\n${lines.map(line => `        ${line}\n`).join('')}    }\n`
  }
  return `${text}}\n`
}
/** Export the selected race corrections as instances of the shared schema. */
export function raceProfileXml(config, races) {
  raceConfigGalaxy(config)
  const profiles = []
  for (const race of new Set(races)) {
    const entry = config.races[race]
    if (!Object.hasOwn(config.races, race)) throw new Error(`Unknown race profile: ${race}`)
    const values = []
    const indices = new Map()
    const value = (field, type, data, index = indices.get(field) ?? 0) => {
      indices.set(field, index + 1)
      values.push(`      <${type} ${type}="${data}"><Field Id="${field}" Index="${index}" /></${type}>`)
    }
    value('Race', 'GameLink', race)
    value('MeleeProfileVersion', 'Int', 1)
    for (const [role, field] of Object.entries({ hall: 'TownHall', supply: 'Supply', extractor: 'Extractor' })) {
      if (entry.roles?.[role]) value(field, 'Unit', entry.roles[role])
    }
    for (const [key, field] of Object.entries({ scouts: 'Scout', support: 'Support', carriers: 'Carrier' })) {
      for (const unit of entry[key] ?? []) value(field, 'Unit', unit)
    }
    if (entry.builder) {
      value('Builder', 'Unit', entry.builder.unit)
      value('BuilderCaller', 'Unit', entry.builder.calledBy)
      if (entry.builder.ability) value('BuilderAbility', 'GameLink', entry.builder.ability)
      if (entry.builder.capability) value('BuilderCallCapability', 'String', entry.builder.capability)
      value('BuilderReach', 'Int', entry.builder.within ?? 6)
    }
    for (const [index, row] of (entry.busyBehaviors ?? []).entries()) {
      value('BusyBehavior', 'GameLink', row.behavior, index)
      if (row.mode) value('BusyMode', 'GameLink', row.mode, index)
      if (row.returnAbility) value('BusyReturn', 'GameLink', row.returnAbility, index)
      if (row.charge) value('BusyCharge', 'GameLink', row.charge, index)
    }
    const buffs = Object.entries(entry.buffs ?? {}).flatMap(([behavior, givers]) => givers.map(giver => [behavior, giver]))
    if (buffs.length > 8 || (entry.skipUpgrades?.length ?? 0) > 8) throw new Error(`Race profile exceeds capacity: ${race}`)
    for (const [behavior, giver] of buffs) {
      value('BuffBehavior', 'GameLink', behavior)
      value('BuffGiver', 'Unit', giver)
    }
    for (const upgrade of entry.skipUpgrades ?? []) value('SkipUpgrade', 'Upgrade', upgrade)
    if (entry.opening !== undefined) {
      if (!Array.isArray(entry.opening) || entry.opening.length > 24) throw new Error(`Invalid opening size: ${race}`)
      for (const [index, goal] of entry.opening.entries()) {
        only(goal, ['count', 'unit', 'role'], `${race}.opening[${index}]`)
        if (!Number.isInteger(goal.count) || goal.count < 1 || goal.count > 200 ||
            (goal.unit === undefined) === (goal.role === undefined)) throw new Error(`Invalid opening goal: ${race} row ${index + 1}`)
        value('OpeningCount', 'Int', goal.count, index)
        if (goal.unit !== undefined) value('OpeningUnit', 'Unit', id(goal.unit, `${race}.opening unit`), index)
        else {
          if (!OPENING_ROLES.includes(goal.role)) throw new Error(`Unknown opening role: ${goal.role}`)
          value('OpeningRole', 'String', goal.role, index)
        }
      }
    }
    profiles.push(`    <Instances Id="ViseMelee_${race}">\n${values.join('\n')}\n    </Instances>`)
  }
  return `<Catalog>\n  <CUser id="UniversalAI">\n${profiles.join('\n')}\n  </CUser>\n</Catalog>\n`
}

/** Read the current config without changing the generated harness source. */
export function readRaceConfig(stockRaceIds) {
  const profile = readFileSync(path.join(here, '..', 'RaceProfile.galaxy'), 'utf8')
  const config = JSON.parse(readFileSync(SOURCE, 'utf8'))
  if (stockRaceIds) {
    config.races = Object.fromEntries(Object.entries(config.races).filter(([race]) => stockRaceIds.includes(race)))
  }
  return profile.trimEnd() + '\n\n' + raceConfigGalaxy(config)
}

/** Rewrite the generated harness source and return its text. */
export function writeRaceConfig() {
  const text = readRaceConfig()
  writeFileSync(TARGET, text)
  return text
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const exportArg = process.argv[2]
  if (exportArg?.startsWith('--userdata=')) {
    const races = exportArg.slice('--userdata='.length).split(',')
    process.stdout.write(raceProfileXml(JSON.parse(readFileSync(SOURCE, 'utf8')), races))
    process.exit(0)
  }
  // The smallest thing that fails if the checks break: a typo in a field must be refused.
  let refused = false
  try { raceConfigGalaxy({ races: { X: { scout: ['A'] } } }) } catch { refused = true }
  if (!refused) throw new Error('self-check: an unknown field was accepted')
  const text = writeRaceConfig()
  console.log(`${TARGET}: ${text.split('\n').length - 1} lines, races: ${[...text.matchAll(/race == "(\w+)"/gu)].map(match => match[1]).join(', ')}`)
}
