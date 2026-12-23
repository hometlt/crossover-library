// Ghost links of SC2 data: links into Sound/Model naming an entry no loaded mod declares.
// SC2 registers every such name in the catalog's symbol table (at most 65535 names), so they
// fill it without declaring anything. The Modkit mod export finds and empties them
// (`missingLinks: 'clear'`, modkit-extensions-blizzard data/services/catalog/mod-export-pages.ts).
//
// Three modes over one loaded chain (`--mods`, in load order; stock names come from the installation):
//   cleanup  writes a small mod with only the empty patches of the `--select` layers' entries
//            (Base.SC2Data/GameData/MissingLinksData.xml), loaded after them.
//   merge    writes the selected layers merged into one mod, as tools/build-dist.mjs does, with
//            `--links keep|clear`; `--no-triggers` drops the Triggers component (the editor crashes
//            on large merged Triggers, see HANDOFF_SC2_GHOST_SYMBOLS_2026-11-26.md).
//   --allow-unresolved builds a chain with dependencies missing locally (listed on stderr).
//   ids      writes {namespace: [declared ids]} of the selected layers to --out (a .json file), for
//            tools/symbol-registry/classify.mjs.
// Output is an unpacked .SC2Mod folder plus <name>.report.json. `--deps` sets its dependencies (separated by |).
//
// Measured 22.12.2026 with tools/symbol-registry/ (README there):
// - mods/VoidGhostCleanup.SC2Mod (12858 links) after Void: Sound 19169 and Model 13490 names, the
//   same as Void alone. The editor registers a name while it loads the declaration that holds it;
//   data loaded later cannot unregister it. A cleanup mod only empties the slots.
// - Luxoria-Data merged with --links keep / clear: Sound 20134 -> 19250, Model 13537 -> 13538.
//   Clearing the mod's own links at build time is what lowers the count.
// - CNC data only (23.12, chain of build-dist.mjs --cnc, --allow-unresolved for WarCoop): keep -> clear
//   Sound 65535 (full: 4518 declared sounds missing) -> 31828, Model 47625 -> 29123.
//
// node tools/ghost-links-mod.mjs --mods Void.SC2Mod --select Core.SC2Mod,Liberty.SC2Mod,Swarm.SC2Mod,Void.SC2Mod \
//   --deps 'bnet:Void (Mod)/0.0/999,file:Mods/Void.SC2Mod' --out mods/VoidGhostCleanup.SC2Mod
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const args = new Map(), flags = new Set()
for (let i = 2; i < process.argv.length; i++) {
  const key = process.argv[i]
  assert(key.startsWith('--'), 'Unexpected argument ' + key)
  if (key === '--no-triggers' || key === '--allow-unresolved') { flags.add(key); continue }
  const value = process.argv[++i]
  assert(value !== undefined, 'Missing value for ' + key)
  args.set(key, args.has(key) ? [...[args.get(key)].flat(), value] : value)
}
const list = (key, separator = ',') => [args.get(key) ?? []].flat().flatMap(value => value.split(separator)).map(value => value.trim()).filter(Boolean)
const mode = args.get('--mode') ?? 'cleanup'
assert(['cleanup', 'merge', 'ids'].includes(mode), '--mode cleanup|merge|ids')
const links = mode === 'cleanup' ? 'only' : mode === 'ids' ? 'keep' : args.get('--links') ?? 'clear'
assert(mode !== 'merge' || ['keep', 'clear'].includes(links), '--links keep|clear')
const chain = list('--mods'), select = list('--select'), deps = list('--deps', '|')
assert(chain.length && select.length && args.get('--out'), 'Need --mods, --select and --out')

const library = fileURLToPath(new URL('../', import.meta.url))
const install = path.resolve(library, '../..')
const out = path.resolve(library, args.get('--out'))
const repo = path.resolve(process.env.MODKIT_BLIZZARD_ROOT ?? 'C:/Projects/ModKit/modkit-extensions-blizzard')
const temp = process.env.GHOST_LINKS_WORK ?? path.join(process.env.TEMP ?? library, 'crossover-library')
await mkdir(temp, { recursive: true })
const work = await mkdtemp(path.join(temp, 'ghost-links-'))
const require = createRequire(path.join(repo, 'package.json'))
const imports = [
  ['Sc2DesktopContentSources', 'starcraft2/modules/game/battlenet/content-sources/local-content-sources.ts'],
  ['exportRetainedChain', 'starcraft2/modules/mod/codecs/mod/src/retained-chain-export.ts'],
  ['parseDocumentInfo, writeDocumentInfo, documentInfoDependencies', 'starcraft2/modules/mod/codecs/document-metadata/core/document-info.ts'],
  ['parseDocumentHeader, replaceDocumentHeaderDependencies', 'starcraft2/modules/mod/codecs/document-metadata/core/document-header.ts'],
]
const bundle = path.join(work, 'modkit.mjs')
await require('esbuild').build({
  stdin: { contents: imports.map(([names, file]) => 'export {' + names + '} from ' + JSON.stringify('./' + file)).join('\n'), resolveDir: repo },
  alias: { '@modkit/blizzard-mpq/layer-node': path.join(repo, 'mpq/src/mpq/layer-node.ts') },
  external: ['@modkit/blizzard-starcraft2/mod/localization-documents'],
  outfile: bundle, bundle: true, platform: 'node', format: 'esm', logLevel: 'error',
  banner: { js: "import {createRequire as __createRequire} from 'node:module';const require=__createRequire(import.meta.url);" },
})
const { Sc2DesktopContentSources, exportRetainedChain, parseDocumentInfo, writeDocumentInfo, documentInfoDependencies,
  parseDocumentHeader, replaceDocumentHeaderDependencies } = await import(pathToFileURL(bundle).href)

const pageBytes = 32 * 1024 * 1024
const sources = new Sc2DesktopContentSources({
  installationDirectory: install, sources: list('--source').map(folder => ({ type: 'mods', path: path.resolve(library, folder) })),
  catalogMaxEntities: 250_000, catalogExportMaxPageBytes: pageBytes,
  cascOnline: false, cachedMods: [], indexCaches: { s2: { data: false } },
  cacheDirectory: path.join(work, 'cache'), indexCacheDirectory: path.join(work, 'index'),
})
let context
try {
  context = await sources.openModContext({ schemaVersion: 1, target: library, baseMods: chain, locales: ['enUS'] })
  // --allow-unresolved: build without dependencies missing locally (WarCoop of Hyperwar has no local
  // GameData; build-dist.mjs loads the CNC chain the same way).
  if (flags.has('--allow-unresolved')) { if (context.unresolved.length) console.warn('Unresolved:', JSON.stringify(context.unresolved)) }
  else assert.deepEqual(context.unresolved, [])
  const base = name => path.basename(name).toLowerCase()
  // `--select '*'`: every mod of the loaded chain.
  const all = select.length === 1 && select[0] === '*'
  const candidates = context.layers.filter(layer => /\.sc2mod$/i.test(layer.sourcePath ?? '') && (all || select.some(name => base(name) === base(layer.sourcePath))))
  // A --mods entry that is also another mod's file: dependency appears twice; take its base layer, as build-dist.mjs does.
  const selected = candidates.filter(layer => layer.role === 'base' || !candidates.some(other => other.role === 'base' && base(other.sourcePath) === base(layer.sourcePath)))
  if (!all) assert.deepEqual(selected.map(layer => base(layer.sourcePath)).sort(), select.map(base).sort(),
    'Selected layers not in the chain: ' + context.layers.map(layer => path.basename(layer.sourcePath ?? layer.id)).join(', '))
  console.log('Exporting', selected.map(layer => path.basename(layer.sourcePath)).join(', '), `(${mode}, links ${links})`)
  // A cleanup mod holds only catalog patches: skip strings and components (and stock text the export
  // cannot decode, 22.12: a stock string file is not valid UTF-8).
  // --no-triggers also skips the components export (a CNC mod lists Triggers without the file); a plain
  // ComponentList is written instead.
  const query = (request, signal) => (mode !== 'merge' && ['locales', 'components'].includes(request.question.action))
    || (flags.has('--no-triggers') && request.question.action === 'components')
    ? { revision: request.question.expectedRevision, complete: true, reasons: [], items: [] }
    : context.query({ kind: 'catalog.page', ...request,
    ...(request.question.kind === 'sc2.mod.export' && request.question.action === undefined ? { maxOutputBytes: pageBytes } : {}) }, signal)
  const { files, diagnostics, ...report } = await exportRetainedChain({ query }, selected.map(layer => layer.id), 'raw', undefined, 'error',
    undefined, 512 * 1024 * 1024, links)
  if (mode === 'ids') {
    const ids = {}
    for (const file of files) {
      const namespace = /GameData\/([A-Za-z]+)Data\.xml$/.exec(file.path)?.[1]
      if (namespace === undefined) continue
      ids[namespace] = [...new Set([...String(file.content).matchAll(/^ {4}<\w+ [^>]*?\bid="([^"]+)"/gm)].map(match => match[1]))]
    }
    await mkdir(path.dirname(out), { recursive: true })
    await writeFile(out, JSON.stringify(ids) + '\n')
    console.log(Object.entries(ids).map(([namespace, list]) => namespace + ' ' + list.length).join(', '))
  } else {
  const byPath = new Map(files.map(file => [file.path, file]))
  // A stock selection exports no native header: start from a plain library one (RTSNaval: dependencies only).
  const template = name => ({ path: name, content: readFileSync(path.join(library, 'mods', 'RTSNaval.SC2Mod', name)) })
  const info = byPath.get('DocumentInfo') ?? template('DocumentInfo'), header = byPath.get('DocumentHeader') ?? template('DocumentHeader')
  const dependencies = deps.length ? deps : report.dependencies
  const document = parseDocumentInfo(String(info.content))
  const dependencyNode = { name: 'Dependencies', values: [], children: dependencies.map(value => ({ name: 'Value', values: [value], children: [] })) }
  const packedInfo = writeDocumentInfo({ ...document, root: { ...document.root, children: [...document.root.children.filter(node => node.name !== 'Dependencies'), dependencyNode] } })
  const packedHeader = replaceDocumentHeaderDependencies(Buffer.from(header.content), dependencies)
  assert.deepEqual(documentInfoDependencies(parseDocumentInfo(packedInfo)), dependencies)
  assert.deepEqual(parseDocumentHeader(packedHeader).dependencies, dependencies)
  let written
  if (mode === 'cleanup') {
    const cleanup = files.find(file => /(^|\/)GameData\/MissingLinksData\.xml$/i.test(file.path))
    assert(cleanup, 'No missing links in the selected layers')
    const includes = '<?xml version="1.0" encoding="utf-8"?>\r\n<Includes>\r\n    <Catalog path="GameData/MissingLinksData.xml"/>\r\n</Includes>\r\n'
    written = [
      { path: 'DocumentInfo', content: packedInfo }, { path: 'DocumentHeader', content: packedHeader },
      { path: 'ComponentList.SC2Components', content: '<?xml version="1.0" encoding="utf-8"?>\r\n<Components>\r\n    <DataComponent Type="gada">GameData</DataComponent>\r\n    <DataComponent Type="info">DocumentInfo</DataComponent>\r\n</Components>\r\n' },
      { path: 'Base.SC2Data/GameData.xml', content: includes },
      { path: 'Base.SC2Data/GameData/MissingLinksData.xml', content: cleanup.content },
    ]
  } else {
    const triggers = /^(Triggers|Triggers\.version|.*\.galaxy)$/i
    written = files.filter(file => !(flags.has('--no-triggers') && triggers.test(file.path))).map(file =>
      file.path === 'DocumentInfo' ? { ...file, content: packedInfo } : file.path === 'DocumentHeader' ? { ...file, content: packedHeader }
        : file)
    if (flags.has('--no-triggers')) {
      const locales = [...new Set(written.map(file => /^([a-z]{2}[A-Z]{2})\.SC2Data\//.exec(file.path)?.[1]).filter(Boolean))]
      written = [...written.filter(file => file.path !== 'ComponentList.SC2Components'), { path: 'ComponentList.SC2Components', content:
        '<?xml version="1.0" encoding="utf-8"?>\r\n<Components>\r\n    <DataComponent Type="gada">GameData</DataComponent>\r\n    <DataComponent Type="info">DocumentInfo</DataComponent>\r\n'
        + locales.map(locale => '    <DataComponent Type="text" Locale="' + locale + '">GameText</DataComponent>\r\n').join('') + '</Components>\r\n' }]
    }
  }
  await rm(out, { recursive: true, force: true })
  for (const file of written) {
    const target = path.join(out, ...file.path.split('/'))
    await mkdir(path.dirname(target), { recursive: true })
    await writeFile(target, typeof file.content === 'string' ? file.content : Buffer.from(file.content))
  }
  const summary = { mode, links, mods: chain, selected: select, dependencies, files: written.length,
    clearedLinks: report.clearedLinks, skippedLinks: report.skippedLinks, diagnostics: diagnostics.length }
  await writeFile(out.replace(/\.SC2Mod$/i, '') + '.report.json', JSON.stringify(summary, null, 2) + '\n')
  console.log(JSON.stringify(summary))
  }
} finally {
  try { await context?.dispose() } finally { await sources.dispose(); await rm(work, { recursive: true, force: true }) }
}
