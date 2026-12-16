import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
import { cp, lstat, mkdir, mkdtemp, open, readdir, readFile, rename, stat } from 'node:fs/promises'
import path from 'node:path'
import { isDeepStrictEqual } from 'node:util'
import { modkit } from '../workspace.mjs'
import { FIXTURE_CATALOG_PATH } from './port-check-archive.mjs'
const { openMpqReader } = await import(modkit('modkit-extensions-blizzard/mpq/src/mpq/codec.js'))
const { parseDocumentHeader } = await import(modkit('modkit-extensions-blizzard/starcraft2/dist/modules/mod/codecs/document-metadata/core/document-header.js'))
const { documentInfoValues, parseDocumentInfo } = await import(modkit('modkit-extensions-blizzard/starcraft2/dist/modules/mod/codecs/document-metadata/core/document-info.js'))

const normalize = reference => reference.replaceAll('\\', '/')
const nativeMod = /^Mods\/(?:Core|Liberty(?:Multi|Story)?|Swarm(?:Multi|Story)?|Void(?:Multi|Story)?|War3|WarCoop)\.SC2Mod$/iu
const sha256 = /^[a-f0-9]{64}$/u

const localMod = /(?:^|,)file:(Mods\/[^,]+\.SC2Mod)$/iu
const isNativeReference = (reference, local) =>
  nativeMod.test(local) && (reference.startsWith('file:') || /^bnet:[^,]+\/0\.0\/999,/iu.test(reference))

export function consistentPackageIdentity(evidence, expectedRoot) {
  const { before, after } = evidence ?? {}
  if (evidence?.consistent !== true || !Array.isArray(before?.roots) || !before.roots.includes(expectedRoot) ||
      !Array.isArray(before.packages) || !Array.isArray(before.errors) || before.errors.length > 0 ||
      JSON.stringify(before) !== JSON.stringify(after)) return null
  const packages = new Map(before.packages.map(entry => [entry?.reference, entry?.sha256]))
  if (packages.size !== before.packages.length || !packages.has(expectedRoot)) return null
  if ([...packages].some(([reference, hash]) => typeof reference !== 'string' || !reference.trim() ||
      typeof hash !== 'string' || !sha256.test(hash))) return null
  if (before.roots.some(reference => typeof reference !== 'string' || !reference.trim())) return null
  const localReferences = new Set([...packages.keys()].map(reference => reference.toLowerCase()))
  const declared = new Set([...before.roots, ...before.packages.flatMap(entry => entry.dependencies ?? [])])
  const builtInWithoutLocalBytes = []
  for (const reference of declared) {
    if (typeof reference !== 'string') return null
    const local = localMod.exec(reference)?.[1]
    if (local && isNativeReference(reference, local) && !localReferences.has(('file:' + local).toLowerCase())) {
      builtInWithoutLocalBytes.push(reference)
    }
  }
  return {
    roots: before.roots,
    packages: [...packages].sort(([first], [second]) => first.localeCompare(second)),
    builtInWithoutLocalBytes: builtInWithoutLocalBytes.sort(),
  }
}

// A prepared map is valid for the exact checked dependency order and local package bytes.
export function requirePreparedPackages(preflight, mapSha256, before) {
  const expected = preflight?.packageEvidence?.before
  if (preflight?.status !== 'built' || !sha256.test(preflight?.mapSha256 ?? '') ||
      !Array.isArray(expected?.roots) || !Array.isArray(expected?.packages) ||
      !Array.isArray(expected?.errors) || expected.errors.length > 0) {
    throw new Error('Expected a successful --build-only --package-evidence report')
  }
  if (mapSha256 !== preflight.mapSha256) throw new Error('Map SHA-256 differs from prepared run')
  if (before.errors.length > 0) throw new Error('Cannot read the prepared dependency chain: ' + before.errors.join('; '))
  if (!isDeepStrictEqual(before, expected)) {
    const wanted = new Map(expected.packages.map(entry => [entry.reference, entry]))
    const actual = new Map(before.packages.map(entry => [entry.reference, entry]))
    const references = new Set([...wanted.keys(), ...actual.keys()])
    const changes = [...references].filter(reference => !isDeepStrictEqual(wanted.get(reference), actual.get(reference)))
    if (!isDeepStrictEqual(before.roots, expected.roots)) changes.push('map dependency roots')
    const detail = changes.length > 0 ? changes.join(', ') : 'package graph order'
    throw new Error('SC2 dependencies or package bytes differ from prepared run: ' + detail)
  }
}

function dependencies(headerBytes, infoBytes) {
  const header = parseDocumentHeader(headerBytes).dependencies.map(normalize)
  const info = documentInfoValues(parseDocumentInfo(new TextDecoder().decode(infoBytes)), 'Dependencies/Value').map(normalize)
  // Some retail headers expose DocInfo metadata after the dependency prefix.
  if (header.slice(0, info.length).some((item, index) => item !== info[index]) ||
      header.length < info.length || header.slice(info.length).some(item => !item.startsWith('DocInfo/'))) {
    throw new Error('DocumentHeader and DocumentInfo dependencies disagree')
  }
  return info
}

async function readArchive(file, readMembers, maxArchiveBytes = 64 << 20) {
  const handle = file instanceof Uint8Array ? null : await open(file, 'r')
  try {
    const size = handle ? (await handle.stat({ bigint: true })).size : 0n
    const reader = await openMpqReader(handle ? {
      size: async () => size,
      read: async (offset, length) => {
        const bytes = Buffer.alloc(length)
        const { bytesRead } = await handle.read(bytes, 0, length, Number(offset))
        if (bytesRead !== length) throw new Error('Short SC2 archive read')
        return bytes
      },
    } : file, { maxArchiveBytes, maxEntries: 200000, maxEntryBytes: 8 << 20 })
    try {
      if (reader.recovered || reader.headerRepaired) throw new Error('SC2 archive required repair')
      return await readMembers(reader)
    } finally {
      reader.dispose()
    }
  } finally {
    await handle?.close()
  }
}
export function readArchiveDependencies(file) {
  return readArchive(file, async reader => dependencies(await reader.read('DocumentHeader'), await reader.read('DocumentInfo')))
}
export function readMapScript(file) {
  return readArchive(file, async reader => new TextDecoder('utf-8', { fatal: true }).decode(await reader.read('MapScript.galaxy')))
}
export function readMapFixtureCatalog(file) {
  return readArchive(file, async reader => new TextDecoder('utf-8', { fatal: true }).decode(await reader.read(FIXTURE_CATALOG_PATH)))
}
export function fingerprintMapLayout(file) {
  return readArchive(file, async reader => {
    const hash = createHash('sha256')
    for (const member of ['t3HeightMap', 't3CellFlags', 't3SyncCliffLevel', 'Objects']) {
      const bytes = await reader.read(member)
      hash.update(JSON.stringify([member, bytes.byteLength]))
      hash.update(bytes)
    }
    return hash.digest('hex')
  })
}

async function addFile(hash, root, file) {
  const relative = path.relative(root, file).split(path.sep).join('/')
  const { size } = await stat(file)
  hash.update(JSON.stringify([relative, size]))
  let bytesRead = 0
  const chunks = size <= 1 << 20 ? [await readFile(file)] : createReadStream(file, { highWaterMark: 1 << 20 })
  for await (const bytes of chunks) {
    bytesRead += bytes.length
    hash.update(bytes)
  }
  if (bytesRead !== size) throw new Error('Package file changed size during read: ' + file)
}

async function addDirectory(hash, root, directory) {
  const entries = await readdir(directory, { withFileTypes: true })
  entries.sort((a, b) => a.name < b.name ? -1 : Number(a.name > b.name))
  for (const entry of entries) {
    const file = path.join(directory, entry.name)
    if (entry.isDirectory()) await addDirectory(hash, root, file)
    else if (entry.isFile()) await addFile(hash, root, file)
    else throw new Error('Unsupported entry in SC2 package: ' + file)
  }
}

async function readPackage(file) {
  const hash = createHash('sha256')
  const directory = (await stat(file)).isDirectory()
  if (directory) await addDirectory(hash, file, file)
  else await addFile(hash, path.dirname(file), file)
  const deps = directory
    ? dependencies(await readFile(path.join(file, 'DocumentHeader')), await readFile(path.join(file, 'DocumentInfo')))
    : await readArchiveDependencies(file)
  return { sha256: hash.digest('hex'), dependencies: deps }
}
export { readPackage as fingerprintPackage }

export async function readPackageTriggerLibraries(file) {
  const triggerMember = /^base\.sc2data\/triggerlibs\/.+\.galaxy$/iu
  if (!(await stat(file)).isDirectory()) {
    return readArchive(file, async reader => {
      const libraries = []
      for (const entry of reader.entries) {
        const member = normalize(entry.path)
        if (!entry.hidden && triggerMember.test(member)) libraries.push([member, new TextDecoder().decode(await reader.read(entry.id))])
      }
      return libraries
    }, 512 << 20)
  }
  const findDirectory = async (root, name) => {
    const entries = await readdir(root, { withFileTypes: true })
    const matches = entries.filter(entry => entry.isDirectory() && entry.name.toLowerCase() === name)
    if (matches.length > 1) throw new Error('Ambiguous package directory: ' + path.join(root, name))
    return matches[0] && path.join(root, matches[0].name)
  }
  const base = await findDirectory(file, 'base.sc2data')
  const root = base && await findDirectory(base, 'triggerlibs')
  if (!root) return []
  const libraries = []
  for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
    const target = path.join(entry.parentPath, entry.name)
    const member = path.relative(file, target).split(path.sep).join('/')
    if (!triggerMember.test(member)) continue
    if (!entry.isFile()) throw new Error('Unsupported trigger library entry: ' + target)
    libraries.push([member, await readFile(target, 'utf8')])
  }
  return libraries
}

function packageLocation(gameRoot, local) {
  const file = path.resolve(gameRoot, local)
  const relative = path.relative(path.join(gameRoot, 'Mods'), file)
  if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) return null
  return { file, reference: 'file:Mods/' + relative.split(path.sep).join('/') }
}

async function walkMapPackages(gameRoot, map, loadPackage) {
  const packages = []
  const visited = new Set()
  const errors = []
  let roots = []
  try {
    roots = await readArchiveDependencies(map)
  } catch (error) {
    return { roots, packages, errors: [error.message] }
  }
  const pending = [...roots]
  for (const reference of pending) {
    const local = localMod.exec(reference)?.[1]
    if (!local) {
      if (!visited.has(reference)) errors.push('No local file in ' + reference)
      visited.add(reference)
      continue
    }
    const location = packageLocation(gameRoot, local)
    if (!location) {
      errors.push('Package is outside Mods: ' + reference)
      continue
    }
    const { file, reference: localReference } = location
    const key = process.platform === 'win32' ? file.toLowerCase() : file
    if (visited.has(key)) continue
    visited.add(key)
    try {
      const fingerprint = await loadPackage({ file, key, reference: localReference, native: isNativeReference(reference, local) })
      if (fingerprint === undefined) continue
      packages.push({ reference: localReference, ...fingerprint })
      pending.push(...fingerprint.dependencies)
    } catch (error) {
      if (isNativeReference(reference, local) && error.code === 'ENOENT' && error.path === file) continue
      errors.push(localReference + ': ' + error.message)
    }
  }
  return { roots, packages, errors }
}

export function fingerprintMapPackages(gameRoot, map, packageCache = new Map()) {
  return walkMapPackages(gameRoot, map, ({ file, key }) => {
    if (!packageCache.has(key)) packageCache.set(key, readPackage(file))
    return packageCache.get(key)
  })
}

function archivedPackageFile(root, file, hash) {
  if (!sha256.test(hash)) throw new Error('Invalid archived package SHA-256')
  const name = path.basename(file)
  return path.join(root, hash, name, name)
}

async function checkArchivedPackage(file, expectedHash) {
  const item = await lstat(file)
  if (!item.isFile() && !item.isDirectory()) throw new Error('Archived package must contain regular files')
  const archived = await readPackage(file)
  if (archived.sha256 !== expectedHash) throw new Error('Archived package bytes disagree with the run')
  return archived
}

export function fingerprintArchivedMapPackages(gameRoot, map, archiveRoot, before, packageCache = new Map()) {
  const expected = new Map(before.packages.map(entry => [entry.reference, entry.sha256]))
  return walkMapPackages(gameRoot, map, ({ file, reference, native }) => {
    if (!expected.has(reference)) {
      if (native) return undefined
      throw new Error('Package is missing from the archived dependency evidence')
    }
    const hash = expected.get(reference)
    const archived = archivedPackageFile(archiveRoot, file, hash)
    if (!packageCache.has(archived)) packageCache.set(archived, checkArchivedPackage(archived, hash))
    return packageCache.get(archived)
  })
}

export async function archiveMapPackages(gameRoot, map, archiveRoot, before) {
  if (before.errors.length !== 0) throw new Error('Cannot archive an incomplete package chain')
  const archiveCache = new Map()
  for (const entry of before.packages) {
    const relative = localMod.exec(entry.reference)?.[1]
    const location = relative && packageLocation(gameRoot, relative)
    if (!location) throw new Error('Invalid local package reference: ' + entry.reference)
    const { file } = location
    const archived = archivedPackageFile(archiveRoot, file, entry.sha256)
    try {
      archiveCache.set(archived, await checkArchivedPackage(archived, entry.sha256))
      continue
    } catch (error) {
      if (error.code !== 'ENOENT' || error.path !== archived) throw error
    }
    const directory = path.dirname(archived)
    const parent = path.dirname(directory)
    await mkdir(parent, { recursive: true })
    const staging = await mkdtemp(path.join(parent, '.capture-'))
    const candidate = path.join(staging, path.basename(file))
    await cp(file, candidate, { recursive: true, dereference: true, force: false, errorOnExist: true })
    let fingerprint = await checkArchivedPackage(candidate, entry.sha256)
    try {
      await rename(staging, directory)
    } catch (error) {
      if (!['EEXIST', 'ENOTEMPTY', 'EPERM'].includes(error.code)) throw error
      fingerprint = await checkArchivedPackage(archived, entry.sha256)
    }
    archiveCache.set(archived, fingerprint)
  }
  const archived = await fingerprintArchivedMapPackages(gameRoot, map, archiveRoot, before, archiveCache)
  if (JSON.stringify(archived) !== JSON.stringify(before)) throw new Error('Archived package chain differs from the run: ' + archived.errors.join(' / '))
}
