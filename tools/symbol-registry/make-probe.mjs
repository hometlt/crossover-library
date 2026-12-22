// A probe map for measure.ps1: the editor opens a map from its command line, not a mod, so a mod
// is measured through a map that depends on it. The map keeps only terrain from a template map
// (no data, objects, triggers or script of its own) and depends exactly on `--deps` (separated by |).
//   node tools/symbol-registry/make-probe.mjs --template <map folder> --out <Probe.SC2Map> \
//     --deps 'bnet:Void (Mod)/0.0/999,file:Mods/Void.SC2Mod|file:C:/Temp/.../Cleanup.SC2Mod'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const args = new Map()
for (let i = 2; i < process.argv.length; i += 2) args.set(process.argv[i], process.argv[i + 1])
const template = path.resolve(args.get('--template')), out = path.resolve(args.get('--out'))
const dependencies = (args.get('--deps') ?? '').split('|').map(value => value.trim()).filter(Boolean)
assert(dependencies.length, 'Need --deps')
const repo = path.resolve(process.env.MODKIT_BLIZZARD_ROOT ?? 'C:/Projects/ModKit/modkit-extensions-blizzard')
const work = await mkdtemp(path.join(process.env.TEMP ?? path.dirname(out), 'probe-'))
const bundle = path.join(work, 'metadata.mjs')
await createRequire(path.join(repo, 'package.json'))('esbuild').build({
  stdin: { resolveDir: repo, contents: [
    "export { parseDocumentInfo, writeDocumentInfo, documentInfoDependencies } from './starcraft2/modules/mod/codecs/document-metadata/core/document-info.ts'",
    "export { parseDocumentHeader, replaceDocumentHeaderDependencies } from './starcraft2/modules/mod/codecs/document-metadata/core/document-header.ts'",
  ].join('\n') },
  outfile: bundle, bundle: true, platform: 'node', format: 'esm', logLevel: 'error',
})
const { parseDocumentInfo, writeDocumentInfo, documentInfoDependencies, parseDocumentHeader, replaceDocumentHeaderDependencies } = await import(pathToFileURL(bundle).href)
try {
  const terrain = /^(MapInfo|MapInfo\.version|t3[A-Za-z]+(\.xml|\.version)?|CellAttribute_\w+|Regions|Regions\.version|DocumentInfo\.version|Minimap\.tga)$/
  await rm(out, { recursive: true, force: true })
  await mkdir(out, { recursive: true })
  const { readdir } = await import('node:fs/promises')
  for (const name of await readdir(template)) if (terrain.test(name)) await cp(path.join(template, name), path.join(out, name))
  const info = parseDocumentInfo(await readFile(path.join(template, 'DocumentInfo'), 'utf8'))
  const node = { name: 'Dependencies', values: [], children: dependencies.map(value => ({ name: 'Value', values: [value], children: [] })) }
  const text = writeDocumentInfo({ ...info, root: { ...info.root, children: [...info.root.children.filter(child => child.name !== 'Dependencies'), node] } })
  assert.deepEqual(documentInfoDependencies(parseDocumentInfo(text)), dependencies)
  await writeFile(path.join(out, 'DocumentInfo'), text)
  const header = replaceDocumentHeaderDependencies(await readFile(path.join(template, 'DocumentHeader')), dependencies)
  assert.deepEqual(parseDocumentHeader(header).dependencies, dependencies)
  await writeFile(path.join(out, 'DocumentHeader'), header)
  const components = await readFile(path.join(template, 'ComponentList.SC2Components'), 'utf8')
  await writeFile(path.join(out, 'ComponentList.SC2Components'), components.split('\n')
    .filter(line => !/<DataComponent /.test(line) || /Type="(info|mapi|terr|regi)"/.test(line)).join('\n'))
  console.log('probe', out, dependencies)
} finally { await rm(work, { recursive: true, force: true }) }
