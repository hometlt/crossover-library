// Where the tools find the game, its mods and the Modkit checkout on this machine.
//   MODKITX_SC2_ROOT  the StarCraft II folder; by default the one this library is installed in
//                     (<SC2>/Mods/crossover-library/tools/ai).
//   MODKIT_ROOT       the Modkit workspace (modkit-extensions-blizzard, multiverse, references).
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
export const SC2_ROOT = path.resolve(process.env.MODKITX_SC2_ROOT || path.join(here, '../../../..'))
export const MODS_ROOT = path.join(SC2_ROOT, 'Mods')

const candidates = process.env.MODKIT_ROOT ? [process.env.MODKIT_ROOT] : ['C:/Projects/ModKit', 'C:/MODDING']
const found = candidates.find(root => existsSync(path.join(root, 'modkit-extensions-blizzard')))
if (found === undefined) throw new Error(`No Modkit workspace in ${candidates.join(', ')}; set MODKIT_ROOT`)
export const MODKIT_ROOT = path.resolve(found).replaceAll('\\', '/')

/** The file URL of a file of the Modkit workspace: await import(modkit('modkit-extensions-blizzard/...')). */
export const modkit = relative => pathToFileURL(path.join(MODKIT_ROOT, relative)).href
