// Unit table: browse units of any faction of a crossover data mod (stats, weapons, damage) and edit any value.
//
// Reading goes through Modkit: stock Core/Liberty/Swarm/Void from the installed game's CASC, the selected mod and its
// file: dependencies from disk, resolved with SC2ModReader (whole inheritance chain). Writing goes through Modkit's
// raw-preserving catalog patcher (writeEntityField) into the XML file of the selected mod that declares the entity;
// entities declared only in stock or in another mod are refused, never copied.
//
// Usage: node server.mjs [--port 8791] [--sc2 DIR] [--mods DIR] [--modkit DIR]   then open http://localhost:8791
// --sc2 is the game installation (CASC); --mods is the folder that holds the crossover projects (file:Mods/... root),
// by default the one this tool lives in (Mods/crossover-library/tools/unit-table).
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { pathToFileURL, fileURLToPath } from 'node:url'

const args = process.argv.slice(2)
const opt = (name, fallback) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : fallback }
const PORT = Number(opt('--port', 8791))
const HERE = path.dirname(fileURLToPath(import.meta.url))
const SC2 = opt('--sc2', process.env.SC2_ROOT ?? 'F:/GAMES/Blizzard/StarCraft II')
const MODKIT = opt('--modkit', process.env.MODKIT_ROOT ?? 'C:/MODDING')
const MODS = path.resolve(opt('--mods', path.resolve(HERE, '../../..')))
const B = path.join(MODKIT, 'modkit-extensions-blizzard')
const imp = p => import(pathToFileURL(path.join(B, p)).href)
const { openCascInstallation, cascInstallationArchive } = await imp('casc/dist/casc/installation.js')
const { SC2ModReader } = await imp('starcraft2/dist/modules/mod/shared/core/reader.js')
const { writeEntityField } = await imp('starcraft2/dist/modules/data/services/editing/entity-field-write.js')
const log = (...m) => console.log(new Date().toISOString().slice(11, 19), ...m)

// ---- package file system: CASC stock packages (cached bytes) + disk mods (read fresh on every load) ----
const STOCK_ORDER = ['core', 'liberty', 'swarm', 'void']
const cacheDir = path.join(process.env.MKTEMP ?? 'C:/MKTEMP', 'unit-table/casc-index')
fs.mkdirSync(cacheDir, { recursive: true })
const casc = await openCascInstallation(SC2, { directory: cacheDir }, { online: false })
const archive = cascInstallationArchive(casc, 'sc2')
const pkg = new Map() // key -> { files, lower: Map(lower-case rel -> rel), read(rel) }
const indexed = entry => ({ ...entry, lower: new Map(entry.files.map(f => [f.toLowerCase(), f])) })
for (const name of STOCK_ORDER) {
  const prefix = `mods/${name}.sc2mod/`, bytes = new Map()
  const files = archive.entries.filter(e => e.path.startsWith(prefix)).map(e => e.path.slice(prefix.length))
    .filter(rel => !rel.includes('/') || /^(base|enus|ruru)\.sc2data\//.test(rel))
  await Promise.all(files.map(async rel => { try { bytes.set(rel, await casc.readPath(prefix + rel)) } catch { /* not local */ } }))
  pkg.set(`casc:${name}`, indexed({ files: [...bytes.keys()], read: async rel => bytes.get(rel) }))
}
await casc.close()
log('stock packages read')

// Data files only: top-level files and *.SC2Data folders; asset folders are never walked.
const walkData = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
  const full = path.join(dir, e.name)
  if (!e.isDirectory()) return [full]
  if (/\.sc2assets$/i.test(e.name) || (dir.endsWith('.SC2Mod') && /^assets$/i.test(e.name))) return []
  return walkData(full)
})
const diskKey = dir => `disk:${path.relative(MODS, dir).replaceAll('\\', '/')}`
const mountDisk = dir => {
  const key = diskKey(dir)
  pkg.set(key, indexed({ dir, files: walkData(dir).map(f => path.relative(dir, f).replaceAll('\\', '/')), read: rel => fs.promises.readFile(path.join(dir, rel)) }))
  return key
}
const norm = s => s.replaceAll('\\', '/').replace(/\/+$/, '')
const lookup = p => {
  const n = norm(p).toLowerCase()
  for (const [key, entry] of pkg) {
    const k = key.toLowerCase()
    if (!n.startsWith(k + '/')) continue
    const file = entry.lower.get(n.slice(k.length + 1))
    if (file) return [entry, file]
  }
}
const vfs = {
  async list(base) { return [...(pkg.get(norm(base))?.files ?? [])] },
  async get(p) { const hit = lookup(p); if (!hit) throw new RangeError('not in package: ' + p); return new Uint8Array(await hit[0].read(hit[1])) },
  async getText(p) { return new TextDecoder().decode(await this.get(p)) },
  async exists(p) { return !!lookup(p) || pkg.has(norm(p)) },
}

// ---- dependencies: file: references of DocumentInfo, depth first; stock names pick the stock prefix ----
const depValues = dir => {
  const info = path.join(dir, 'DocumentInfo')
  if (!fs.existsSync(info)) return []
  return [...fs.readFileSync(info, 'latin1').matchAll(/<Value>([^<]*file:Mods[\\/][^<]+)<\/Value>/g)].map(m => m[1].split(',').at(-1).slice('file:Mods/'.length).trim())
}
function dependencyChain(modDir) {
  const order = [], seen = new Set()
  let stock = 1
  const visit = dir => {
    for (const rel of depValues(dir)) {
      const s = STOCK_ORDER.indexOf(path.basename(rel, path.extname(rel)).toLowerCase().replace(/multi$/, ''))
      if (s >= 0) { stock = Math.max(stock, s); continue }
      const full = path.join(MODS, rel)
      if (!fs.existsSync(full) || !fs.statSync(full).isDirectory() || seen.has(full.toLowerCase())) continue
      seen.add(full.toLowerCase())
      visit(full)
      order.push(mountDisk(full))
    }
  }
  visit(modDir)
  return [...STOCK_ORDER.slice(0, stock + 1).map(n => `casc:${n}`), ...order]
}

// ---- data mods of the crossover projects ----
function listMods() {
  const out = []
  for (const project of fs.readdirSync(MODS).filter(n => /^crossover-/i.test(n))) {
    for (const base of [path.join(MODS, project, 'mods'), path.join(MODS, project)]) {
      if (!fs.existsSync(base)) continue
      for (const n of fs.readdirSync(base)) {
        const dir = path.join(base, n)
        if (/\.sc2mod$/i.test(n) && fs.existsSync(path.join(dir, 'Base.SC2Data', 'GameData'))) out.push(path.relative(MODS, dir).replaceAll('\\', '/'))
      }
    }
  }
  return out.sort()
}

// ---- projection: units of the mod, their weapons and the damage effects those reach ----
const DAMAGE_REF = /Effect|Case/
function project(mod, modKey) {
  // Resolved fields only of the records shown (getResolved is what the JSON export calls per entity).
  const cache = new Map()
  const resolved = (ns, id) => {
    const k = ns + '/' + id
    if (!cache.has(k)) cache.set(k, mod.get(ns, id) ? mod.getResolved(ns, id) ?? {} : undefined)
    return cache.get(k)
  }
  const strings = mod.locales.get('enus')?.get('GameStrings') ?? mod.locales.get('enUS')?.get('GameStrings') ?? new Map()
  const entity = (ns, id) => mod.get(ns, id)
  const declaredIn = (ns, id) => {
    const e = entity(ns, id), own = (e?.sources ?? []).filter(s => s.mod === modKey)
    return { editable: own.length > 0, where: own.at(-1)?.file ?? (e?.sources ?? []).at(-1)?.mod ?? 'stock' }
  }
  const record = (ns, id) => ({ ns, id, cls: entity(ns, id)?.class ?? '', ...declaredIn(ns, id), fields: resolved(ns, id) ?? {} })
  // Damage effects reached from an effect, with the product of persistent PeriodCounts on the way.
  const reach = (id, mult, depth, seen, out) => {
    if (!id || depth > 6 || seen.has(id) || !resolved('Effect', id)) return
    seen.add(id)
    const f = resolved('Effect', id), cls = entity('Effect', id)?.class ?? ''
    if (cls === 'CEffectDamage' || f.Amount !== undefined) out.push({ ...record('Effect', id), mult })
    const m = /Persistent/.test(cls) ? mult * Number(f.PeriodCount ?? 1) : mult
    const walk = (v, key) => {
      if (typeof v === 'string') { if (DAMAGE_REF.test(key) && resolved('Effect', v)) reach(v, m, depth + 1, seen, out) }
      else if (Array.isArray(v)) v.forEach(x => walk(x, key))
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(x, k === 'value' || k === 'Effect' ? key + k : k)
    }
    for (const [k, v] of Object.entries(f)) if (k !== 'Amount') walk(v, k)
  }
  const units = []
  for (const e of mod.all('Unit')) {
    if (e.default === '1' || !(e.sources ?? []).some(s => s.mod === modKey)) continue
    const f = resolved('Unit', e.id)
    if (!f) continue
    const weapons = [].concat(f.WeaponArray ?? []).map(w => w?.Link ?? w).filter(id => resolved('Weapon', id)).map(id => {
      const wf = resolved('Weapon', id), damage = []
      reach(wf.Effect ?? wf.DisplayEffect, 1, 0, new Set(), damage)
      return { ...record('Weapon', id), damage }
    })
    units.push({ ...record('Unit', e.id), name: strings.get(f.Name ?? `Unit/Name/${e.id}`) ?? '', race: f.Race ?? '', structure: /ObjectType:Structure/.test(f.EditorCategories ?? '') || [].concat(f.Attributes ?? []).some(a => a?.index === 'Structure' && a.value === '1'), weapons })
  }
  return units
}

// A loaded mod is answered from memory while no data file of it or its disk dependencies changed (newest mtime + count).
const loaded = new Map() // mod -> { key, dir, mod, stamp, result }
const stampOf = keys => keys.filter(k => k.startsWith('disk:')).map(k => {
  const { dir, files } = pkg.get(k)
  return files.length + ':' + Math.max(0, ...files.map(f => fs.statSync(path.join(dir, f)).mtimeMs))
}).join('|')
async function load(modRel) {
  const dir = path.join(MODS, modRel)
  if (!listMods().includes(modRel)) throw new Error('not a crossover data mod: ' + modRel)
  const deps = dependencyChain(dir), key = mountDisk(dir), stamp = stampOf([...deps, key])
  const cached = loaded.get(modRel)
  if (cached?.stamp === stamp) return cached.result
  const t = Date.now(), mod = await new SC2ModReader({ vfs }).read(key, { deps })
  const read = Date.now(), units = project(mod, key)
  const result = { mod: modRel, dependencies: deps, units }
  loaded.set(modRel, { key, dir, mod, stamp, result })
  log('loaded', modRel, units.length, 'units; read', ((read - t) / 1000).toFixed(1) + 's, projection', ((Date.now() - read) / 1000).toFixed(1) + 's')
  return result
}

// Edits are grouped by file; every file is patched in memory first, so a refused edit writes nothing.
async function edit(modRel, edits) {
  const state = loaded.get(modRel)
  if (!state) throw new Error('load the mod first')
  const files = new Map()
  for (const { ns, id, path: field, value } of edits) {
    const e = state.mod.get(ns, id), src = (e?.sources ?? []).filter(s => s.mod === state.key).at(-1)
    if (!e || !src) throw new Error(`${ns} ${id} is not declared in ${modRel}`)
    const file = path.join(state.dir, src.file)
    const text = files.get(file) ?? fs.readFileSync(file, 'utf8')
    files.set(file, writeEntityField(text, e.class, id, field, value === '' ? null : value))
  }
  for (const [file, text] of files) fs.writeFileSync(file, text)
  const written = [...files.keys()].map(f => path.relative(MODS, f).replaceAll('\\', '/'))
  log('wrote', written.join(', '))
  // No reload: reading the mod again takes about a minute. Inherited values are recomputed on the next load.
  return { files: written }
}

const send = (res, code, body, type = 'application/json') => { res.writeHead(code, { 'content-type': type }); res.end(typeof body === 'string' ? body : JSON.stringify(body)) }
http.createServer(async (req, res) => {
  try {
    if (req.method === 'GET' && (req.url === '/' || req.url === '/index.html')) return send(res, 200, fs.readFileSync(path.join(HERE, 'index.html'), 'utf8'), 'text/html; charset=utf-8')
    if (req.method === 'GET' && req.url === '/api/mods') return send(res, 200, listMods())
    if (req.method !== 'POST') return send(res, 404, { error: 'not found' })
    let body = ''
    for await (const chunk of req) body += chunk
    const q = JSON.parse(body || '{}')
    if (req.url === '/api/load') return send(res, 200, await load(q.mod))
    if (req.url === '/api/edit') return send(res, 200, await edit(q.mod, q.edits ?? []))
    send(res, 404, { error: 'not found' })
  } catch (error) { send(res, 400, { error: String(error?.message ?? error) }) }
}).listen(PORT, '127.0.0.1', () => log(`http://localhost:${PORT}`))
