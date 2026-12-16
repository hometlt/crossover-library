// Resolve only the Race catalog needed to identify which faction started a match.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { open, readFile, readdir, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { catalogOpening } from './match-opening.mjs'
import { MODKIT_ROOT, modkit } from '../workspace.mjs'

const gameDataModule = name => modkit('modkit-extensions-blizzard/starcraft2/dist/modules/data/' + name)
const { parseCatalogXmlElements } = await import(gameDataModule('shared/catalog-engine/xml/index.js'))
const { orderGameDataFilePaths } = await import(gameDataModule('shared/catalog-engine/gamedata-order.js'))
const { createEngineCatalog } = await import(gameDataModule('services/catalog/engine-resolution.js'))
const { effectiveSchemas, parseCatalogEntity, resolvedFieldsForSchemas } = await import(gameDataModule('services/catalog/catalog-analysis.js'))
const { openMpqReader } = await import(modkit('modkit-extensions-blizzard/mpq/src/mpq/codec.js'))

const sha = value => createHash('sha256').update(value).digest('hex')
const readText = async file => (await readFile(file, 'utf8')).replace(/^\uFEFF/u, '')
const readJson = async file => JSON.parse(await readText(file))
const normalize = file => file.split(path.sep).join('/')
const referenceRoot = path.join(MODKIT_ROOT, 'references', 'SC2GameData', 'mods')
const schemas = new Map(effectiveSchemas(new Map()).map(schema => [schema.typeId, schema]))
const raceSchema = { ...schemas.get('CRace'), fields: resolvedFieldsForSchemas('CRace', schemas) }

async function readCatalogDocuments(reference, files, getText, includeDocument) {
  const documents = []
  for (const member of await orderGameDataFilePaths(files, getText)) {
    const text = await getText(member)
    if (!includeDocument(text)) continue
    documents.push({ rootId: reference, path: member, text, elements: parseCatalogXmlElements(text), sha256: sha(text) })
  }
  return documents
}

async function catalogDocuments(reference, file, includeDocument) {
  const details = await stat(file).catch(error => {
    if (error.code === 'ENOENT') return null
    throw error
  })
  if (!details) return null
  let handle
  let reader
  let files
  let getText
  try {
    if (details.isDirectory()) {
      const base = path.join(file, 'Base.SC2Data')
      const members = await readdir(base, { recursive: true, withFileTypes: true }).catch(error => {
        if (error.code === 'ENOENT') return []
        throw error
      })
      files = members.filter(member => member.isFile() && /\.xml$/iu.test(member.name))
        .map(member => normalize(path.relative(file, path.join(member.parentPath, member.name)))).sort()
      getText = member => readText(path.join(file, member))
    } else {
      handle = await open(file, 'r')
      reader = await openMpqReader({
        size: async () => (await handle.stat({ bigint: true })).size,
        read: async (offset, length) => {
          const bytes = Buffer.alloc(length)
          const { bytesRead } = await handle.read(bytes, 0, length, Number(offset))
          if (bytesRead !== length) throw new Error('Short package read: ' + file)
          return bytes
        },
      }, { maxArchiveBytes: 512 << 20, maxEntries: 200000, maxEntryBytes: 32 << 20 })
      files = reader.entries.filter(member => !member.hidden).map(member => member.path.replaceAll('\\', '/'))
      getText = async member => new TextDecoder().decode(await reader.read(member)).replace(/^\uFEFF/u, '')
    }
    return await readCatalogDocuments(reference, files, getText, includeDocument)
  } finally {
    reader?.dispose()
    await handle?.close()
  }
}

// A cache belongs to one run with one document selector.
export async function resolveQueueCatalog(gameRoot, graph, cache, includeDocument, cascPackage, profileFixture) {
  const local = new Map(graph.packages.map(entry => [entry.reference.toLowerCase(), entry]))
  const documents = []
  const missing = []
  const visited = new Set()
  const nativePackages = []
  const stock = {
    'core.sc2mod': [], 'liberty.sc2mod': ['core.sc2mod'], 'swarm.sc2mod': ['liberty.sc2mod'],
    'void.sc2mod': ['swarm.sc2mod'], 'voidmulti.sc2mod': ['void.sc2mod'],
  }
  const add = async (reference, file) => {
    if (!cache.has(file)) cache.set(file, catalogDocuments(reference, file, includeDocument))
    const entries = await cache.get(file)
    if (entries === null) missing.push(reference)
    else documents.push(...entries)
  }
  async function visit(dependency) {
    const reference = /(?:^|,)file:Mods\/(.+)$/iu.exec(dependency)?.[1]
    if (!reference) throw new Error('Dependency has no local reference: ' + dependency)
    const key = reference.toLowerCase()
    if (visited.has(key)) return
    visited.add(key)
    const entry = local.get('file:mods/' + key)
    if (entry) {
      for (const child of entry.dependencies) await visit(child)
      await add(entry.reference, path.join(gameRoot, 'Mods', reference))
      return
    }
    if (Object.hasOwn(stock, key)) {
      for (const child of stock[key]) await visit('file:Mods/' + child)
    }
    if (cascPackage) {
      const source = await cascPackage(key)
      assert.ok(source, 'Bundled catalog mount is absent from CASC: ' + dependency)
      if (!cache.has(key)) cache.set(key, readCatalogDocuments('file:Mods/' + key, source.files, source.getText, includeDocument))
      const entries = await cache.get(key)
      nativePackages.push({ reference: 'file:Mods/' + key, indexedMembers: source.indexedMembers,
        baseXmlMembers: source.files.length, selectedCatalogs: entries.length })
      documents.push(...entries)
      return
    }
    await add(dependency, path.join(referenceRoot, key))
  }
  for (const dependency of graph.roots) await visit(dependency)
  if (profileFixture) {
    // A map fixture must not mask any profile already published by a dependency.
    assert.ok(!createEngineCatalog(documents).resolve('User', 'UniversalAI'), 'UniversalAI already present in the dependency graph')
    for (const [member, text] of [['UniversalAI.xml', profileFixture.schema], ['ViseMeleeProfiles.xml', profileFixture.instances]]) {
      documents.push({ rootId: 'offline-profile-fixture', path: 'Base.SC2Data/GameData/' + member,
        text, elements: parseCatalogXmlElements(text), sha256: sha(text) })
    }
  }
  assert.ok(missing.every(dependency => /file:Mods\/War(?:3|Coop)\.SC2Mod$/iu.test(dependency)),
    'Missing catalog sources: ' + missing.join(', '))
  return { resolved: createEngineCatalog(documents), unavailableNativePackages: missing,
    ...(cascPackage && { nativePackages }),
    inputs: documents.map(({ rootId, path, sha256 }) => ({ package: rootId, path, sha256 })) }
}

async function openingCatalog(gameRoot, graph, cache) {
  const { resolved, ...provenance } = await resolveQueueCatalog(gameRoot, graph, cache, text => /<CRace(?=[\s/>])/u.test(text))
  const entities = []
  for (const { entityId } of resolved.declarations('Race')) {
    const node = resolved.resolve('Race', entityId)?.element
    if (!node) continue
    const source = resolved.declared('Race', entityId)?.source ?? {}
    const narrowed = { ...node, children: node.children.filter(child => child.name === 'StartingUnitArray') }
    const { fields } = parseCatalogEntity(narrowed, raceSchema, 'Race', source, entityId, new Set(), 20)
    if (fields.StartingUnitArray?.length) entities.push({ namespace: 'Race', entityId, fields })
  }
  return {
    entities,
    ...provenance,
  }
}

export async function collectOpeningCatalogs(queue, directory) {
  assert.ok(path.isAbsolute(queue.runtime), 'Expected an absolute SC2 runtime in the queue')
  const { factions } = await readJson(fileURLToPath(new URL('./factions.json', import.meta.url)))
  const catalogs = {}
  const cache = new Map()
  const checked = new Set()
  for (const plan of queue.plans) {
    const race = factions[plan.faction]?.race
    if (!race) continue
    const match = plan.matches[0]
    const graphSha = match.packageGraphSha256
    assert.ok(/^[a-f0-9]{64}$/u.test(graphSha) && plan.matches.every(row => row.packageGraphSha256 === graphSha))
    if (!Object.hasOwn(catalogs, graphSha)) {
      const graph = queue.packageGraphs?.[graphSha] ??
        (await readJson(path.resolve(directory, match.packageSource))).packageEvidence.before
      assert.equal(sha(JSON.stringify(graph)), graphSha, 'Prepared package graph differs for ' + plan.faction)
      catalogs[graphSha] = await openingCatalog(queue.runtime, graph, cache)
    }
    catalogOpening(catalogs[graphSha], race)
    checked.add(plan.faction)
  }
  return { bundle: { schema: 1, catalogs }, factionCount: checked.size }
}

async function main() {
  const [queuePath, output] = process.argv.slice(2)
  assert.ok(queuePath && output && process.argv.length === 4, 'Usage: node build-opening-catalog.mjs QUEUE.json OUTPUT.json')
  const queue = await readJson(queuePath)
  const { bundle, factionCount } = await collectOpeningCatalogs(queue, path.dirname(path.resolve(queuePath)))
  const bytes = JSON.stringify(bundle, null, 2) + '\n'
  await writeFile(output, bytes, { flag: 'wx' })
  console.log(JSON.stringify({ factions: factionCount, catalogs: Object.keys(bundle.catalogs).length, sha256: sha(bytes) }))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main()

