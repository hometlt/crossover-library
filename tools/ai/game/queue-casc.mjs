import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { modkit } from '../workspace.mjs'

export async function openQueueCasc(installation, queue) {
  assert.ok(path.isAbsolute(installation), 'The CASC installation path must be absolute')
  const { selectExactActiveBuild, openCascInstallation } = await import(modkit(
    'modkit-extensions-blizzard/casc/dist/casc/installation.js'))
  const buildInfo = path.join(installation, '.build.info')
  const before = await readFile(buildInfo)
  const selected = selectExactActiveBuild(before, 's2')
  assert.equal(selected.state, 'selected', 'Expected exactly one active StarCraft II CASC build')
  const { buildKey, version } = selected.build
  assert.equal(Number(version.split('.').at(-1)), queue.expectedBaseBuild, 'Active CASC build differs from the queue')
  const client = path.join('Versions', 'Base' + queue.expectedBaseBuild, 'SC2_x64.exe')
  const executableDigest = async root => createHash('sha256').update(await readFile(path.join(root, client))).digest('hex')
  const [clientSha256, runtimeSha256] = await Promise.all([executableDigest(installation), executableDigest(queue.runtime)])
  assert.equal(clientSha256, runtimeSha256, 'The queued client differs from the CASC installation')
  const reader = await openCascInstallation(installation, undefined, { online: false, product: 's2' })
  return { reader, version, buildKey, clientSha256, async assertStable() {
    assert.ok(before.equals(await readFile(buildInfo)), 'The installed CASC build changed during the read')
  } }
}

export function cascCatalogPackage(reader, key) {
  const prefix = 'mods/' + key + '/'
  const index = reader.entryIndex
  const first = index.lowerBound(prefix)
  const end = index.lowerBound(prefix + '\uffff')
  if (first === end) return null
  const files = []
  for (let row = first; row < end; row += 1) {
    const member = index.keyAt(row).slice(prefix.length)
    if (member.startsWith('base.sc2data/') && member.endsWith('.xml')) files.push(member)
  }
  const decoder = new TextDecoder()
  return { indexedMembers: end - first, files, getText: async member => decoder.decode(await reader.readPath(prefix + member)) }
}
