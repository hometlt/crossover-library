import { test } from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
const extensionRoot = process.env.MODKIT_MPQ_EXTENSION
if (!extensionRoot) throw new Error('Set MODKIT_MPQ_EXTENSION to the owning MPQ extension root')
const { createCodec } = await import(pathToFileURL(path.join(extensionRoot, 'src/mpq/codec.js')))
const { encodeFreshMpq } = await import(pathToFileURL(path.join(extensionRoot, 'src/mpq/fresh-writer.js')))
const enc = new TextEncoder()
const budget = { maxInputBytes: 64n * 1024n * 1024n, maxScalarBytes: 16 * 1024 * 1024, maxNodes: 1000, maxDepth: 64, maxDiagnostics: 100 }
// Same inert byte input contract as the owning container-pack tests; synthetic data only.
function inputFor(bytes, revision) {
  const uri = 'memory://mpq/large-text-regression.SC2Mod'
  const source = { kind: 'bytes', ref: { id: uri, uri }, revision, size: BigInt(bytes.length),
    read: async (offset, length) => bytes.slice(Number(offset), Number(offset) + length),
    stream: async function* () { yield bytes } }
  return { originKind: 'single', bindings: [{ sourceKind: 'candidate', bindingId: 'content', role: 'content', ownership: 'owned', source: source.ref, revision }],
    primaryBindingId: 'content', revisions: { topology: 'single', revision, bindings: [{ bindingId: 'content', revision }], compositionFingerprint: 'synthetic:' + revision },
    bindingsFor: () => [], openBinding: async () => ({ value: source, release: async () => {} }) }
}
async function source() {
  const bytes = encodeFreshMpq([{ path: 'Objects', bytes: enc.encode('old') }, { path: 'MapInfo', bytes: enc.encode('untouched') }])
  return (await createCodec()).open(inputFor(bytes, 'content-hash.sha256:synthetic-before'), 'full', budget)
}
const pack = (session, bytesBase64) => session.operations().invoke('pack-container', { schemaVersion: 1, expectedContainerRevision: 'content-hash.sha256:synthetic-before',
  replacements: [{ entryId: 'Objects', expectedRevision: 'content-hash.sha256:synthetic-before', bytesBase64 }] })
test('10 MiB canonical replacement survives pack and reopen and keeps another member', async () => {
  const session = await source(); const bytes = Buffer.alloc(10 * 1024 * 1024, 65)
  let reopened
  try {
    const packed = await pack(session, bytes.toString('base64')); assert.equal(packed.state, 'ok')
    const output = packed.output.plan.edits[0].payload.bytes
    reopened = await (await createCodec()).open(inputFor(output, 'content-hash.sha256:synthetic-after'), 'full', budget)
    const r = await reopened.operations().invoke('extract-entry', { entryId: 'Objects' })
    assert.equal(r.state, 'ok'); assert.deepEqual(Buffer.from(r.output.value), bytes)
    const other = await reopened.operations().invoke('extract-entry', { entryId: 'MapInfo' })
    assert.equal(new TextDecoder().decode(other.output.value), 'untouched')
  } finally { await reopened?.dispose(); await session.dispose() }
})
test('canonical padding bits, alphabet, whitespace and quartet shape remain strict', async () => {
  const session = await source()
  try { for (const invalid of ['AB==', 'AAB=', 'A===', 'A', 'AAA', 'AA=A', 'AA\n=', '?AAA', 'AAAA='])
    await assert.rejects(pack(session, invalid), /base64/)
  } finally { await session.dispose() }
})
test('oversized replacement is rejected before decoding', async () => {
  const session = await source()
  try { await assert.rejects(pack(session, 'A'.repeat(Math.ceil((budget.maxScalarBytes + 1) / 3) * 4)), /bound/) }
  finally { await session.dispose() }
})
