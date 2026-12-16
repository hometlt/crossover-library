// Produce a replay-review manifest and one operator command per match. No games are started.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { fingerprintMapLayout, readArchiveDependencies } from './package-fingerprints.mjs'
import { readCatalogOpening } from './match-opening.mjs'
import { resolveExpectedBaseBuild } from './match-observation.mjs'
import { VISE_EXECUTION_FLAG } from './vise-execution.mjs'

const here = path.dirname(fileURLToPath(import.meta.url))
const gameRoot = path.resolve(here, '../../../../..')
const argumentsList = process.argv.slice(2)
const amphion = argumentsList.includes('--amphion')
const catalogOption = '--opening-catalog='
const archiveOption = '--archive-packages='
const workingMapOption = '--shared-map='
const buildOption = '--expect-base-build='
const catalogFile = argumentsList.find(argument => argument.startsWith(catalogOption))?.slice(catalogOption.length)
const packageArchive = argumentsList.find(argument => argument.startsWith(archiveOption))?.slice(archiveOption.length)
const sharedMap = argumentsList.find(argument => argument.startsWith(workingMapOption))?.slice(workingMapOption.length)
const rawBaseBuild = argumentsList.find(argument => argument.startsWith(buildOption))?.slice(buildOption.length)
const expectedBaseBuild = resolveExpectedBaseBuild(rawBaseBuild === undefined ? undefined : Number(rawBaseBuild))
const positional = argumentsList.filter(argument =>
  argument !== '--amphion' && ![catalogOption, archiveOption, workingMapOption, buildOption].some(option => argument.startsWith(option)))
const [output, faction, difficulty, firstMap = path.join(gameRoot, 'Maps', 'Amphion.SC2Map'),
  secondMap = path.join(gameRoot, 'Maps', 'AbyssalReefCnC.SC2Map')] = positional
if (positional.length > 5 || !output || !faction || !path.isAbsolute(output) ||
    !['Medium', 'Hard', 'VeryHard'].includes(difficulty)) {
  throw new Error('Usage: node plan-match-matrix.mjs ABSOLUTE_OUTPUT FACTION Medium|Hard|VeryHard [--amphion [ABSOLUTE_AMPHION] | ABSOLUTE_MAP_A ABSOLUTE_MAP_B] [--opening-catalog=CATALOG] [--archive-packages=ABSOLUTE_DIR] [--shared-map=ABSOLUTE_MAP] [--expect-base-build=BUILD]')
}
if (packageArchive !== undefined && !path.isAbsolute(packageArchive)) throw new Error('--archive-packages needs an absolute directory')
if (sharedMap !== undefined && (!path.isAbsolute(sharedMap) || path.extname(sharedMap).toLowerCase() !== '.sc2map')) {
  throw new Error('--shared-map needs an absolute .SC2Map path')
}
const workingMap = sharedMap ?? path.join(output, 'ViseAI-Working.SC2Map')
const { factions } = JSON.parse(readFileSync(path.join(here, 'factions.json'), 'utf8'))
if (!Object.hasOwn(factions, faction)) throw new Error('Unknown faction: ' + faction)
const race = factions[faction].race
if (amphion) {
  if (positional.length > 4 || path.basename(firstMap).toLowerCase() !== 'amphion.sc2map') throw new Error('Expected one Amphion.SC2Map')
  const phase = JSON.parse(readFileSync(path.join(here, 'phase-one.json'), 'utf8'))
  if (race && !phase.includes(race)) throw new Error('Faction outside the active phase: ' + faction)
  if (path.resolve(workingMap).toLowerCase() === path.resolve(firstMap).toLowerCase()) throw new Error('Working map would replace Amphion')
}
const opening = race && catalogFile !== undefined ? await readCatalogOpening(path.resolve(catalogFile), race) : undefined
const maps = amphion || difficulty === 'Medium' ? [firstMap] : [firstMap, secondMap]
if (maps.some(map => !path.isAbsolute(map))) throw new Error('Map paths must be absolute')
const layouts = await Promise.all(maps.map(fingerprintMapLayout))
const mapHashes = maps.map(map => createHash('sha256').update(readFileSync(map)).digest('hex'))
if (new Set(layouts).size !== maps.length) throw new Error('The two match maps must have different layouts')
if (maps.length === 2) {
  const roots = await Promise.all(maps.map(readArchiveDependencies))
  if (JSON.stringify(roots[0]) !== JSON.stringify(roots[1])) {
    throw new Error('The two match maps must declare the same ordered dependencies: ' + JSON.stringify(roots))
  }
}

const rounds = difficulty === 'Medium'
  ? [[0, 'Protoss', 5]]
  : [
      [1, 'Protoss', 5], [0, 'Terran', 3], [1, 'Zerg', 1],
      [0, 'Protoss', 3], [1, 'Terran', 5], [0, 'Zerg', 3],
    ]
const matches = rounds.map(([layoutIndex, opponentRace, seed], index) => {
  const mapIndex = amphion ? 0 : layoutIndex
  const directory = path.join(output, faction, difficulty.toLowerCase(), `${index + 1}-${opponentRace.toLowerCase()}`)
  const map = maps[mapIndex]
  return {
    map,
    mapSha256: mapHashes[mapIndex],
    seed,
    report: path.join(directory, faction, 'report.json'),
    review: { opponentRace, difficulty, controller: 'native' },
    command: [
      'node', path.join(here, 'run-factions.mjs'), directory, map, faction, '--opponent=' + opponentRace,
      '--installed-vise', '--observer', '--difficulty=' + difficulty, '--seed=' + seed,
      '--to-end', VISE_EXECUTION_FLAG, '--seconds=3600', '--pause=0', '--shared-map=' + workingMap,
      '--package-evidence', '--expect-base-map-sha256=' + mapHashes[mapIndex],
      ...(expectedBaseBuild === undefined ? [] : [buildOption + expectedBaseBuild]),
      ...(packageArchive === undefined ? [] : [archiveOption + packageArchive]),
    ],
  }
})

console.log(JSON.stringify({
  faction, difficulty, requireViseExecution: true,
  ...(amphion && { amphionSha256: mapHashes[0], requireLongWinByOpponent: false }),
  ...(expectedBaseBuild === undefined ? {} : { expectedBaseBuild }),
  ...(opening ? { openingCatalog: { file: opening.file, sha256: opening.sha256 } } : {}),
  matches,
}, null, 2))
