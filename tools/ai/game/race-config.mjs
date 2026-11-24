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
    'void libCCAI_cfg_Apply(int player) {\n    string race;\n    libCCAI_gf_ConfigClear(player);\n    race = PlayerRace(player);\n'
  for (const [race, entry] of Object.entries(config.races ?? {})) {
    id(race, 'a race id')
    only(entry, ['note', 'scouts', 'roles', 'builder', 'buffs', 'support', 'skipUpgrades', 'carriers'], `race ${race}`)
    const lines = []
    for (const [role, unit] of Object.entries(entry.roles ?? {})) {
      if (ROLES[role] === undefined) throw new Error(`race-config.json: race ${race} names an unknown role "${role}" (known: ${Object.keys(ROLES).join(', ')})`)
      lines.push(`libCCAI_gf_ConfigRole(player, ${ROLES[role]}, ${type(id(unit, `${race}.roles.${role}`))});`)
    }
    if (entry.builder !== undefined) {
      only(entry.builder, ['unit', 'calledBy', 'ability', 'within'], `${race}.builder`)
      const unit = id(entry.builder.unit, `${race}.builder.unit`), caller = id(entry.builder.calledBy, `${race}.builder.calledBy`), ability = id(entry.builder.ability, `${race}.builder.ability`)
      const within = entry.builder.within ?? 6
      if (!Number.isInteger(within) || within < 4 || within > 500) throw new Error(`race-config.json: ${race}.builder.within must be a whole number from 4 to 500`)
      lines.push(`libCCAI_gf_ConfigCalled(player, ${type(unit)}, ${type(caller)}, ${within});`, `libCCAI_port_CallSet(${type(unit)}, "${ability}");`)
    }
    for (const [behavior, givers] of Object.entries(entry.buffs ?? {})) {
      if (!Array.isArray(givers) || givers.length < 1) throw new Error(`race-config.json: ${race}.buffs.${behavior} is a list of unit ids`)
      for (const giver of givers) lines.push(`libCCAI_port_BuffGiver("${id(behavior, `${race}.buffs`)}", "${id(giver, `${race}.buffs.${behavior}`)}");`)
    }
    for (const [index, upgrade] of (entry.skipUpgrades ?? []).entries()) lines.push(`libCCAI_port_UpgradeSkip("${id(upgrade, `${race}.skipUpgrades[${index}]`)}");`)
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
/** Read the json, write the Galaxy file, return its text. */
export function writeRaceConfig() {
  const text = raceConfigGalaxy(JSON.parse(readFileSync(SOURCE, 'utf8')))
  writeFileSync(TARGET, text)
  return text
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  // The smallest thing that fails if the checks break: a typo in a field must be refused.
  let refused = false
  try { raceConfigGalaxy({ races: { X: { scout: ['A'] } } }) } catch { refused = true }
  if (!refused) throw new Error('self-check: an unknown field was accepted')
  const text = writeRaceConfig()
  console.log(`${TARGET}: ${text.split('\n').length - 1} lines, races: ${[...text.matchAll(/race == "(\w+)"/gu)].map(match => match[1]).join(', ')}`)
}
