import { lstat, mkdir, open, readFile, realpath, unlink } from 'node:fs/promises'
import path from 'node:path'
import { modkit } from '../workspace.mjs'
const { openMpqReader } = await import(modkit('modkit-extensions-blizzard/mpq/src/mpq/codec.js'))
const { encodeFreshMpqCooperative } = await import(modkit('modkit-extensions-blizzard/mpq/src/mpq/fresh-writer.js'))
const { parseDocumentHeader, writeDocumentHeader } = await import(modkit('modkit-extensions-blizzard/starcraft2/dist/modules/mod/codecs/document-metadata/core/document-header.js'))

export const FIXTURE_CATALOG_PATH = 'Base.SC2Data/GameData/ViseAIFixture.xml'

export async function packPortCheckMap(base, { script, dependencies, fixtureCatalog, fixtureCatalogXml }) {
  if (fixtureCatalogXml !== undefined && (typeof fixtureCatalogXml !== 'string' || fixtureCatalog !== undefined)) {
    throw new Error('Use one inline or file-based fixture catalog')
  }
  const reader = await openMpqReader(new Uint8Array(await readFile(base)), { maxArchiveBytes: 256 << 20, maxEntries: 10000, maxEntryBytes: 128 << 20 })
  const files = []
  try {
    for (const entry of reader.entries) {
      if (entry.hidden) continue
      const path = entry.path.split('\\').join('/')
      let bytes = path.toLowerCase() === 'mapscript.galaxy' && script !== undefined ? new TextEncoder().encode(script) : await reader.read(entry.id)
      if (path.toLowerCase() === 'documentinfo' && dependencies.length > 0) {
        const text = new TextDecoder().decode(bytes)
        if (!text.includes('</Dependencies>')) throw new Error('the base map has no dependency list')
        bytes = new TextEncoder().encode(text.replace('</Dependencies>', `${dependencies.map(value => `    <Value>${value}</Value>\n    `).join('')}</Dependencies>`))
      }
      // The game takes a map's dependencies from the binary DocumentHeader; DocumentInfo is the
      // editor's copy. Both are kept in step.
      if (path.toLowerCase() === 'documentheader' && dependencies.length > 0) {
        const header = parseDocumentHeader(bytes)
        bytes = writeDocumentHeader({ ...header, dependencies: [...header.dependencies, ...dependencies] })
      }
      files.push({ path, bytes })
    }
  } finally { reader.dispose() }
  const mapScript = files.find(file => file.path.toLowerCase() === 'mapscript.galaxy')
  if (!mapScript) throw new Error('the base map has no MapScript.galaxy')
  if (fixtureCatalog !== undefined || fixtureCatalogXml !== undefined) {
    const encoder = new TextEncoder()
    const decoder = new TextDecoder()
    const catalogPath = FIXTURE_CATALOG_PATH
    if (files.some(file => file.path.toLowerCase() === catalogPath.toLowerCase())) throw new Error('base map already contains ViseAIFixture.xml')
    const component = files.find(file => file.path.toLowerCase() === 'componentlist.sc2components')
    if (!component || !/<DataComponent\s+Type="gada">GameData<\/DataComponent>/u.test(decoder.decode(component.bytes))) {
      throw new Error('fixture base map must declare its GameData component')
    }
    const include = '    <Catalog path="GameData/ViseAIFixture.xml" />\n'
    const catalogList = files.find(file => file.path.toLowerCase() === 'base.sc2data/gamedata.xml')
    if (catalogList) {
      const text = decoder.decode(catalogList.bytes)
      if (!text.includes('</Includes>')) throw new Error('invalid GameData includes on fixture base map')
      catalogList.bytes = encoder.encode(text.replace('</Includes>', include + '</Includes>'))
    }
    else files.push({ path: 'Base.SC2Data/GameData.xml', bytes: encoder.encode('<Includes>\n' + include + '</Includes>\n') })
    files.push({ path: catalogPath, bytes: fixtureCatalogXml === undefined ? await readFile(fixtureCatalog) : encoder.encode(fixtureCatalogXml) })
  }
  const bytes = await encodeFreshMpqCooperative(files, 256 << 20)
  return { bytes, mapScript: mapScript.bytes, fileCount: files.length }
}

export async function lockWorkingMap(map, base) {
  await mkdir(path.dirname(map), { recursive: true })
  const lockPath = map + '.lock'
  const handle = await open(lockPath, 'wx')
  const release = async () => {
    await handle.close()
    await unlink(lockPath)
  }
  try {
    await handle.writeFile(JSON.stringify({ pid: process.pid, acquiredAt: new Date().toISOString() }) + '\n')
    const file = await lstat(map).catch(error => {
      if (error.code !== 'ENOENT') throw error
      return null
    })
    if (file && (!file.isFile() || file.nlink !== 1)) throw new Error('The working map must be a regular, unlinked file')
    if (file && path.relative(await realpath(map), await realpath(base)) === '') {
      throw new Error('The working map must differ from its base map')
    }
  } catch (error) {
    await release()
    throw error
  }
  return release
}

