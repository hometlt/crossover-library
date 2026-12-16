// Package the original Blizzard libraries for a stand comparison, without changing the owners' mods.
import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { modkit } from '../workspace.mjs'
import { readAuditedBlizzardLibraries, readStockOpponentClosure } from './audit-stock-opponent.mjs'
import { STOCK_OPPONENT_OVERLAY_REF } from './stock-opponent-evidence.mjs'

const { writeDocumentHeader } = await import(modkit('modkit-extensions-blizzard/starcraft2/dist/modules/mod/codecs/document-metadata/core/document-header.js'))
const args = process.argv.slice(2)
const full = args.includes('--full-closure')
const [input, root, ...extra] = args.filter(arg => arg !== '--full-closure')
assert.ok(input && root && path.isAbsolute(root) && !extra.length,
  'Usage: node build-stock-opponent-overlay.mjs AUDIT.json ABS_RUNTIME_DIRECTORY or QUEUE.json ABS_RUNTIME_DIRECTORY --full-closure')
let baseBuild, libraries
if (full) {
  ({ baseBuild, libraries } = await readStockOpponentClosure(input))
} else {
  const report = JSON.parse((await readFile(input, 'utf8')).replace(/^\uFEFF/u, ''))
  baseBuild = report.baseBuild
  libraries = await readAuditedBlizzardLibraries(report)
}
assert.ok(libraries.length > 0, 'The audit does not contain any Blizzard script replacements')
assert.equal(libraries.some(([member]) => member === 'triggerlibs/computer.galaxy'), full,
  'A full closure must include the exact baseline dispatcher')
const directory = path.join(root, STOCK_OPPONENT_OVERLAY_REF.slice('file:'.length))
await mkdir(path.dirname(directory), { recursive: true })
await mkdir(directory)
const dependency = 'bnet:Void (Mod)/0.0/999,file:Mods/Void.SC2Mod'
await writeFile(path.join(directory, 'ComponentList.SC2Components'),
  '<Components>\n    <DataComponent Type="info">DocumentInfo</DataComponent>\n</Components>\n')
await writeFile(path.join(directory, 'DocumentInfo'),
  `<?xml version="1.0" encoding="utf-8"?>\n<DocInfo>\n    <Dependencies>\n        <Value>${dependency}</Value>\n    </Dependencies>\n</DocInfo>\n`)
const header = writeDocumentHeader({
  magic: 'H2CS', unknown1: 8, unknown2: 21298, flags: 1281, headerSize: 3584, timestamp1: 93333, timestamp2: 93333,
  unknown3: 2, hash1: 1240127887, hash2: 1240127887, reserved: new Uint8Array(8),
  dependencies: [dependency], entries: [{ key: 'DocInfo/Name', type: 'SUne', value: 'Vise AI Stock Opponent' }],
})
await writeFile(path.join(directory, 'DocumentHeader'), header)
for (const [member, source] of libraries) {
  const file = path.join(directory, 'Base.SC2Data', member)
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, source)
}
console.log(JSON.stringify({ directory, baseBuild, libraryCount: libraries.length, full }))
