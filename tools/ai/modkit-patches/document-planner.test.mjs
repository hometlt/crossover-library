import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
const extensionRoot = process.env.MODKIT_SC2_EXTENSION
if (!extensionRoot) throw new Error('Set MODKIT_SC2_EXTENSION to the owning SC2 extension root after its build')
const { planDocumentReplacements, planDirectoryDocuments, PACKED_WRITE_DOCUMENTS_ID, PACKED_WRITE_DOCUMENTS_SCHEMA } = await import(pathToFileURL(path.join(extensionRoot, 'dist/modules/mod/services/editing/directory-documents.js')))
const enc = new TextEncoder()
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const budget = { maxInputBytes: 100000n, maxScalarBytes: 10000, maxNodes: 100, maxDepth: 32, maxDiagnostics: 20 }
const doc = (path = 'Triggers', before = 'old', text = 'new') => ({ path, text, expectedSha256: hash(enc.encode(before)) })
const fixtures = (files = { Triggers: enc.encode('old'), 'Lib.galaxy': enc.encode('script') }) => ({
  entries: Object.keys(files).map(path => ({ path, kind: 'file' })),
  read: async path => ({ bytes: files[path], target: { targetId: path, subjectUri: 'mpq:fixture/' + path,
    ownerSource: { id: path, uri: 'mpq:fixture/' + path }, semanticPath: ['authored-document', path],
    expectedRevision: { bindings: { content: 'native:' + path }, namespaceRevision: 'native:' + path,
      compositionFingerprint: 'namespace-entry:native:' + path } } }),
  files,
})
const plan = (f, documents, limit = budget, signal) => planDocumentReplacements(f.entries, f.read, { documents }, limit, signal)
test('two packed targets retain native source refs and member revisions in one atomic plan', async () => {
  const f = fixtures(); const p = await plan(f, [doc(), doc('Lib.galaxy', 'script', 'changed')])
  assert.equal(p.edits.length, 2); assert.equal(p.semantics.minimumGuarantee, 'atomic')
  assert.equal(p.targets[1].expectedRevision.bindings.content, 'native:Lib.galaxy')
  assert.equal(p.edits[1].source, p.targets[1].ownerSource)
  assert.equal(new TextDecoder().decode(f.files.Triggers), 'old')
})
test('case-insensitive lookup keeps actual member path', async () => {
  const p = await plan(fixtures(), [doc('triggers')]); assert.equal(p.targets[0].targetId, 'Triggers')
})
test('same-size stale content is rejected', async () => {
  await assert.rejects(plan(fixtures(), [{ ...doc(), expectedSha256: hash(enc.encode('bad')) }]), /content changed/)
})
test('a stale second member yields no partial plan or mutation', async () => {
  const f = fixtures(); await assert.rejects(plan(f, [doc(), doc('Lib.galaxy', 'stale', 'new')]), /content changed/)
  assert.equal(new TextDecoder().decode(f.files.Triggers), 'old')
})
for (const path of ['../x', '/x', 'C:/x', 'a/../x', 'a//x', '\\\\server\\x', 'a\u0000x'])
  test('reject confined-path violation ' + JSON.stringify(path), async () => { await assert.rejects(plan(fixtures(), [doc(path)]), /confined/) })
test('missing entries are refused; no create fallback', async () => { await assert.rejects(plan(fixtures(), [doc('missing')]), /does not exist/) })
test('duplicate requested names are refused regardless of case', async () => { await assert.rejects(plan(fixtures(), [doc(), doc('triggers')]), /duplicate/) })
test('ambiguous source names are refused', async () => {
  const f = fixtures(); f.entries.push({ path: 'triggers', kind: 'file' }); await assert.rejects(plan(f, [doc()]), /ambiguous/)
})
test('binary source with invalid UTF-8 is refused even with matching digest', async () => {
  const bytes = new Uint8Array([255, 254]); const f = fixtures({ Triggers: bytes })
  await assert.rejects(plan(f, [{ ...doc(), expectedSha256: hash(bytes) }]), /not UTF-8/)
})
test('NUL-bearing source is refused even with matching digest', async () => {
  const bytes = enc.encode('old\0'); await assert.rejects(plan(fixtures({ Triggers: bytes }), [{ ...doc(), expectedSha256: hash(bytes) }]), /not UTF-8/)
})
test('lone surrogate replacement cannot silently change authored text', async () => {
  await assert.rejects(plan(fixtures(), [doc('Triggers', 'old', '\ud800')]), /not UTF-8/)
})
test('valid Unicode/BOM roundtrips without silent normalization', async () => {
  const p = await plan(fixtures(), [doc('Triggers', 'old', '\ufeffНовый ИИ')]); assert.equal(new TextDecoder('utf-8', { ignoreBOM: true }).decode(p.edits[0].payload.bytes), '\ufeffНовый ИИ')
})
test('unchanged documents are refused', async () => { await assert.rejects(plan(fixtures(), [doc('Triggers', 'old', 'old')]), /unchanged/) })
test('scalar, aggregate bytes and enumeration are bounded', async () => {
  await assert.rejects(plan(fixtures(), [doc('Triggers', 'old', 'x'.repeat(10001))]), /maxScalarBytes/)
  await assert.rejects(plan(fixtures(), [doc()], { ...budget, maxInputBytes: 5n }), /maxInputBytes/)
  await assert.rejects(plan(fixtures(), [doc()], { ...budget, maxNodes: 1 }), /maxNodes/)
})
test('pre-aborted requests do not open members', async () => {
  const c = new AbortController(); c.abort(); const f = fixtures(); f.read = async () => assert.fail('opened')
  await assert.rejects(plan(f, [doc()], budget, c.signal))
})
test('cancellation during read cannot return a plan', async () => {
  const c = new AbortController(); const f = fixtures(); const read = f.read; f.read = async path => { c.abort(); return read(path) }
  await assert.rejects(plan(f, [doc()], budget, c.signal))
})
test('empty, oversized, unknown fields and malformed digests are rejected', async () => {
  await assert.rejects(plan(fixtures(), []), /1..32/)
  await assert.rejects(plan(fixtures(), Array.from({ length: 33 }, () => doc())), /1..32/)
  await assert.rejects(plan(fixtures(), [{ ...doc(), unknown: true }]), /requires/)
  await assert.rejects(plan(fixtures(), [{ ...doc(), expectedSha256: 'wrong' }]), /SHA-256/)
})
test('loose wrapper keeps opened descriptor revision and releases namespace/member leases', async () => {
  let leases = 0
  const input = { root: { id: 'file:///fixture.SC2Mod', uri: 'file:///fixture.SC2Mod' }, openNamespace: async () => {
    leases++
    return { release: async () => { leases-- }, value: { revision: 'newer-namespace',
      list: async function* () { yield { path: 'Triggers', kind: 'file', size: 3n } },
      open: async () => { leases++; return { release: async () => { leases-- }, value: { kind: 'bytes', size: 3n, read: async () => enc.encode('old') } } },
    } }
  } }
  const p = await planDirectoryDocuments(input, { documents: [doc()] }, budget, undefined, 'opened-descriptor')
  assert.equal(p.targets[0].expectedRevision.namespaceRevision, 'opened-descriptor'); assert.equal(leases, 0)
  await assert.rejects(planDirectoryDocuments(input, { documents: [doc('Triggers', 'bad', 'new')] }, budget), /content changed/)
  assert.equal(leases, 0)
})

test('packed contribution schema matches the owning runtime declaration', () => {
  const manifest = JSON.parse(readFileSync(path.join(extensionRoot, 'modules/mod/codecs/mod/codec.json'), 'utf8'))
  const declaration = manifest.spec.operations.find(x => x.id === PACKED_WRITE_DOCUMENTS_ID)
  assert.ok(declaration); assert.deepEqual(declaration.inputSchema, PACKED_WRITE_DOCUMENTS_SCHEMA)
  assert.equal(declaration.mutatesSource, true); assert.ok(declaration.requiredPermissions.includes('write-source'))
})
