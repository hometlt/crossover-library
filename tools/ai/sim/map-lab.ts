/**
 * Offline map lab for the universal AI: the real map through the existing SC2 map readers and the
 * navigation owner (read-only imports), no game launch. Shows the strategic areas, base sites,
 * chokes and the scout/army routes between the starts.
 *
 * Run from <Modkit>/modkit-extensions-blizzard/starcraft2:
 *   node_modules/.bin/tsx --tsconfig tsconfig.sc2-map.json <this file> <map.SC2Map> <outDir> <name> [--catalog=<snapshot.json>] [--scale=8]
 *
 * Writes <name>-lattice.png, <name>-lattice.json and refreshes the self-contained <outDir>/index.html.
 * The catalog snapshot is the resolved-catalog dump of the product route (MODKIT_CATALOG_DUMP);
 * without it placed units have no footprints and no resources are known.
 *
 * The AI's own Galaxy analysis runs in the Multiverse Runtime (see runtime-map.ts): its base sites
 * are drawn over the lattice picture, its areas, passages and routes as a second picture.
 */
import { createRequire } from 'node:module'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { MODKIT_ROOT } from '../workspace.mjs'

const SC2 = `${MODKIT_ROOT}/modkit-extensions-blizzard/starcraft2`
const WANTED = new Set(['t3heightmap', 't3terrain.xml', 't3syncclifflevel', 'objects', 'mapinfo',
  'cellattribute_pnp', 'cellattribute_pnb', 'cellattribute_pcl'])
const owner = (path: string) => import(pathToFileURL(join(SC2, path)).href)

export { writeIndex }
export async function loadMap(source: string, catalogPath?: string) {
  const require = createRequire(join(SC2, 'package.json'))
  const { openMpqReader } = await import(pathToFileURL(require.resolve('@modkit/blizzard-mpq/reader')).href)
  const reader = await openMpqReader(new Uint8Array(readFileSync(source)),
    { maxArchiveBytes: 1 << 30, maxEntries: 100000, maxEntryBytes: 1 << 28 })
  const files = new Map<string, Uint8Array>()
  try {
    for (const entry of reader.entries as { id: string; path: string }[])
      if (WANTED.has(entry.path.replaceAll('\\', '/').split('/').pop()!.toLowerCase()))
        files.set(entry.path, await reader.read(entry.id))
  } finally { reader.dispose() }
  const { parseMapEntries } = await owner('modules/map/shared/format/index.ts')
  const nav = await owner('modules/map/shared/navigation/index.ts')
  const catalog = catalogPath === undefined ? undefined : JSON.parse(readFileSync(catalogPath, 'utf8'))
  const map = parseMapEntries(files)
  return { map, catalog, nav, spatial: nav.sc2MapSpatialData(map, catalog) }
}

// Chart colours: slots 1 and 2 of the dataviz reference palette for the dark surface (validated).
const SERIES = ['#3987e5', '#d95926']
/** One line chart on one axis: 2px lines, labelled line ends, a hover band per sample. */
function lineChart(title: string, times: number[], series: { name: string; values: number[] }[], marks: { time: number; label: string }[]) {
  const W = 640, H = 220, left = 44, right = 96, top = 26, bottom = 28
  const peak = Math.max(1, ...series.flatMap(line => line.values)), step = 10 ** Math.floor(Math.log10(peak)), ceiling = Math.ceil(peak / (step * 2)) * step * 2
  const x = (time: number) => left + (time - times[0]!) / Math.max(1, times.at(-1)! - times[0]!) * (W - left - right)
  const y = (value: number) => H - bottom - value / ceiling * (H - top - bottom)
  const grid = [0, 0.25, 0.5, 0.75, 1].map(share => `<line x1="${left}" x2="${W - right}" y1="${y(ceiling * share)}" y2="${y(ceiling * share)}" stroke="#383835"/><text x="${left - 6}" y="${y(ceiling * share) + 4}" text-anchor="end">${Math.round(ceiling * share)}</text>`).join('')
  const ticks = times.filter(time => time % 120 === 0).map(time => `<text x="${x(time)}" y="${H - 8}" text-anchor="middle">${time / 60} min</text>`).join('')
  // End labels keep 14px apart when two lines finish at the same value.
  const ends = series.map(line => y(line.values.at(-1)!))
  for (let i = 1; i < ends.length; i += 1) if (Math.abs(ends[i]! - ends[i - 1]!) < 14) ends[i] = ends[i - 1]! + 14
  const lines = series.map((line, index) => `<polyline points="${line.values.map((value, i) => `${x(times[i]!).toFixed(1)},${y(value).toFixed(1)}`).join(' ')}" fill="none" stroke="${SERIES[index]}" stroke-width="2" stroke-linejoin="round"/><circle cx="${W - right + 8}" cy="${ends[index]}" r="4" fill="${SERIES[index]}"/><text x="${W - right + 16}" y="${ends[index]! + 4}">${line.name} ${Math.round(line.values.at(-1)!)}</text>`).join('')
  const notes = marks.map(mark => `<line x1="${x(mark.time)}" x2="${x(mark.time)}" y1="${top}" y2="${H - bottom}" stroke="#6b6a63" stroke-dasharray="3 3"/><text x="${x(mark.time) + 4}" y="${top + 10}">${mark.label}</text>`).join('')
  const band = (W - left - right) / times.length
  const hover = times.map((time, i) => `<rect class="hit" x="${x(time) - band / 2}" y="${top}" width="${band}" height="${H - top - bottom}"><title>${time} s: ${series.map(line => `${line.name} ${Math.round(line.values[i]!)}`).join(', ')}</title></rect>`).join('')
  return `<svg class="chart" width="${W}" height="${H}" role="img" aria-label="${title}"><text class="title" x="${left}" y="14">${title}</text>${grid}${ticks}${notes}${lines}${hover}</svg>`
}
function economySection(economy: any) {
  if (economy === undefined || economy === null) return ''
  const samples = economy.timeline as any[], times = samples.map(sample => sample.time)
  const perMinute = samples.map((sample, i) => (sample.gathered[0] - (i === 0 ? 0 : samples[i - 1].gathered[0])) * 6)
  const bases = samples.flatMap((sample, i) => i > 0 && sample.halls > samples[i - 1].halls ? [{ time: sample.time, label: `base ${sample.halls}` }] : [])
  const last = samples.at(-1)
  // The unit model the core worked out from the catalog, one line per role.
  const model = (economy.model ?? []).map((m: any) => `<tr><td>${m.role}</td><td>${m.type || 'none'}</td><td>${m.cost.join(' / ')}</td><td>${m.time}</td><td>${m.kind} by ${m.makers.join(', ') || 'nothing'}${m.consumes ? ', which is used up' : ''}</td><td>${m.provides || ''}</td></tr>`).join('')
  const blocked = samples.reduce((sum, sample) => sum + (sample.blocked ?? 0), 0)
  const rows = samples.filter(sample => sample.time % 60 === 0).map(sample => `<tr><td>${sample.time}</td><td>${sample.workers}</td><td>${sample.capacity}</td><td>${sample.halls}</td><td>${sample.supplyUsed}/${sample.supplyCap}</td><td>${sample.extractors}</td><td>${sample.gathered[0]}</td><td>${sample.gathered[1]}</td><td>${sample.idle}</td></tr>`).join('')
  return `<h3>Economy as ${economy.race ?? `player ${economy.player}`}</h3>
<p>Economy.galaxy against the simulated worker economy, ${last.time} game seconds, nothing but the economy spends: ${last.workers} workers, ${last.halls} bases, ${last.gathered[0]} minerals and ${last.gathered[1]} gas gathered; out of supply with a maker free for ${blocked} s.</p>
${model === '' ? '' : `<table><tr><th>role</th><th>type the core chose</th><th>cost</th><th>seconds</th><th>how</th><th>supply</th></tr>${model}</table>`}
<div class="charts">${lineChart('Workers and places to gather', times, [{ name: 'workers', values: samples.map(sample => sample.workers) }, { name: 'places', values: samples.map(sample => sample.capacity) }], bases)}
${lineChart('Minerals gathered per game minute', times, [{ name: 'minerals', values: perMinute }], bases)}</div>
<p class="legend"><span style="background:${SERIES[0]}"></span>workers <span style="background:${SERIES[1]}"></span>places to gather at held and coming bases</p>
<details><summary>Table</summary><table><tr><th>s</th><th>workers</th><th>places</th><th>bases</th><th>supply</th><th>gas structures</th><th>minerals</th><th>gas</th><th>idle</th></tr>${rows}</table></details>`
}
function writeIndex(outDir: string) {
  const sections = readdirSync(outDir).filter(name => name.endsWith('-lattice.json')).sort().flatMap(file => {
    const data = JSON.parse(readFileSync(join(outDir, file), 'utf8'))
    if (data.armyCosts === undefined || data.scale === undefined) return [] // written by an older lab
    const name = file.slice(0, -'-lattice.json'.length)
    const route = (r: any) => r == null ? 'none' : `${r.distance} cells, ${r.cost} s, chokes ${r.chokes.join(', ') || 'none'}`
    // The AI's own Galaxy analysis, executed in the Runtime kernel (runtime-map.ts).
    const runtimeFile = join(outDir, `${name}-runtime-sites.json`)
    const runtime = existsSync(runtimeFile) ? JSON.parse(readFileSync(runtimeFile, 'utf8')) : undefined
    const [w, h] = data.grid as [number, number]
    const scale = data.scale as number
    const marks = (runtime?.sites ?? []).map((site: any) =>
      `<rect x="${(site.position[0] - 2.5) * scale}" y="${(h - site.position[1] - 2.5) * scale}" width="${5 * scale}" height="${5 * scale}" fill="none" stroke="${site.valid ? '#3f6' : '#f33'}" stroke-width="3"><title>Runtime ${site.id} ${site.valid ? 'valid' : 'no hall position'}, minerals ${site.minerals}, geysers ${site.geysers}, walk ${site.walk}${site.start ? `, start P${site.start}` : ''}</title></rect>`).join('')
    // The AI's areas as runs of equal cells per grid row, its passages and its routes.
    const own = (() => {
      if (runtime?.areas === undefined) return ''
      const { gw, gh, cell, grid, areas } = runtime.areas, side = cell * scale, parts: string[] = []
      const colour = (id: number) => `hsl(${id * 137.5 % 360} ${areas[id - 1].site > 0 ? '70% 45%' : '45% 30%'})`
      for (let y = 0; y < gh; y += 1) for (let x = 0, from = 0; x <= gw; x += 1) {
        if (x < gw && grid[y * gw + x] === grid[y * gw + from]) continue
        const id = grid[y * gw + from]
        if (id !== 0) parts.push(`<rect x="${from * side}" y="${(h - (y + 1) * cell) * scale}" width="${(x - from) * side}" height="${side}" fill="${colour(id)}"/>`)
        from = x
      }
      const at = (p: number[]) => `${p[0]! * scale},${(h - p[1]!) * scale}`
      for (const found of runtime.routes ?? [])
        parts.push(`<polyline points="${found.points.map(at).join(' ')}" fill="none" stroke="${found.caution > 0 ? '#4f4' : found.front > 0 ? '#f80' : '#ff0'}" stroke-width="${found.caution > 0 ? 3 : found.front > 0 ? 5 : 2}"${found.front > 0 ? '' : ' stroke-dasharray="6 4"'}><title>front ${found.front}, caution ${found.caution}: ${found.cost.toFixed(1)} s, ${found.chokes.length} chokes</title></polyline>`)
      for (const threat of runtime.threats ?? [])
        parts.push(`<circle cx="${threat.position[0] * scale}" cy="${(h - threat.position[1]) * scale}" r="${threat.range * scale}" fill="#f003" stroke="#f33" stroke-width="2"><title>trial threat: range ${threat.range}, power ${threat.power}</title></circle>`)
      for (const link of runtime.links ?? [])
        parts.push(`<circle cx="${link.position[0] * scale}" cy="${(h - link.position[1]) * scale}" r="${link.choke ? 6 : 3}" fill="${link.choke ? '#fff' : '#999'}" stroke="#000"><title>link ${link.id}: areas ${link.areas.join(' - ')}, width ${link.width}, walk ${link.walk}${link.choke ? ', choke' : ''}</title></circle>`)
      // What the economy built: halls, supply structures, gas structures.
      const economies: any[] = Array.isArray(runtime.economy) ? runtime.economy : runtime.economy ? [runtime.economy] : []
      for (const unit of economies[0]?.structures ?? []) {
        const half = (unit.role === 2 ? 2.5 : 1) * scale, x = unit.position[0] * scale, y = (h - unit.position[1]) * scale
        parts.push(`<rect x="${x - half}" y="${y - half}" width="${half * 2}" height="${half * 2}" fill="${unit.role === 2 ? '#0cf' : unit.role === 3 ? '#fff' : '#3d6'}" stroke="#000"><title>${unit.role === 2 ? 'hall' : unit.role === 3 ? 'supply' : 'gas structure'} of ${economies[0].race ?? `player ${economies[0].player}`}</title></rect>`)
      }
      const routes = (runtime.routes ?? []).map((found: any) => `front ${found.front}${found.caution > 0 ? `, caution ${found.caution}` : ''}: ${found.cost.toFixed(1)} s through ${found.areas.length} areas, ${found.chokes.length} chokes`).join('; ')
      return `<p>On this map, cyan filled squares are the halls of the first economy below, white squares its supply, green its gas structures.</p>
<p>AI areas, passages and routes (MapAreas.galaxy and MapRoutes.galaxy in the Runtime kernel): ${areas.length} areas, ${areas.filter((area: any) => area.site > 0).length} of them bases (brighter); ${runtime.links?.length ?? 0} passages, ${(runtime.links ?? []).filter((link: any) => link.choke).length} chokes (white dots). Routes between the starts: ${routes || 'none'} (yellow dashed: a scout, orange: a force 12 wide, green: the same force fully cautious about the trial threat, the red circle, which is placed by the lab on the tightest passage of the orange route and is not knowledge of any enemy). Agreement with lattice: ${runtime.agreement.runtimeInsideLattice}% of the AI's area cells lie in one lattice area, ${runtime.agreement.latticeInsideRuntime}% the other way.</p>
<div class="map" style="width:${w * scale}px;height:${h * scale}px"><svg width="${w * scale}" height="${h * scale}">${parts.join('')}${marks}</svg></div>
${economies.map(economySection).join('\n')}`
    })()
    const runtimeSummary = runtime === undefined ? '<p>AI analysis in the Runtime: not run for this map.</p>'
      : `<p>AI analysis (MapSites.galaxy in the Runtime kernel): ${runtime.sites.length} sites, ${runtime.sites.filter((site: any) => !site.valid).length} without a hall position; checks failed ${runtime.failures.length}; differences from lattice ${runtime.differences.length}. Green and red squares.</p>`
    return [`<h2>${name}</h2>
<p>${data.counts.areas} areas, ${data.counts.chokes} chokes, ${data.counts.ramps} ramps, ${data.expansions.length} base sites (${data.expansions.filter((e: any) => e.state !== 'AVAILABLE').length} blocked).</p>
<p>Scout route between the starts: ${route(data.scoutRoute)}.<br>Army route (front ${data.armyCosts.armyWidth}): ${route(data.armyRoute)}.</p>
${runtimeSummary}
<div class="map" style="width:${w * scale}px;height:${h * scale}px"><img src="data:image/png;base64,${readFileSync(join(outDir, `${name}-lattice.png`)).toString('base64')}" width="${w * scale}" height="${h * scale}"><svg width="${w * scale}" height="${h * scale}">${marks}</svg></div>
${own}`]
  })
  writeFileSync(join(outDir, 'index.html'), `<!doctype html><meta charset="utf-8"><title>AI map lab</title>
<style>body{background:#111;color:#ddd;font:14px sans-serif;margin:16px}.map{position:relative;border:1px solid #333}.map img,.map svg{position:absolute;left:0;top:0}h2{margin:24px 0 8px}h3{margin:20px 0 6px}.charts{display:flex;flex-wrap:wrap;gap:12px}.chart{background:#1a1a19;border-radius:6px}.chart text{fill:#c3c2b7;font:11px sans-serif}.chart text.title{fill:#f0efec;font-size:12px}.chart .hit{fill:transparent}.chart .hit:hover{fill:#ffffff14}.legend span{display:inline-block;width:10px;height:10px;border-radius:2px;margin:0 6px 0 12px}table{border-collapse:collapse;margin-top:8px}td,th{padding:2px 10px;text-align:right;border-bottom:1px solid #333}</style>
<h1>AI map lab</h1>
<p>Colours: strategic areas. Cyan squares: base sites. White dots with a bar: chokes. Magenta: ramps. White lines: routes between the starts.</p>
${sections.join('\n')}
`)
}

async function main() {
  const [source, outDir, name, ...flags] = process.argv.slice(2)
  if (source === undefined || outDir === undefined || name === undefined) {
    console.error('usage: map-lab.ts <map.SC2Map> <outDir> <name> [--catalog=<snapshot.json>] [--scale=8]')
    process.exit(2)
  }
  const option = (key: string) => flags.find(flag => flag.startsWith(`--${key}=`))?.slice(key.length + 3)
  const { map, catalog, nav, spatial } = await loadMap(source, option('catalog'))
  const kinds: Record<string, number> = {}
  for (const blocker of spatial.blockers) kinds[blocker.kind] = (kinds[blocker.kind] ?? 0) + 1
  console.log(`grid ${spatial.width}x${spatial.height}, starts ${JSON.stringify(spatial.startLocations)}, blockers ${JSON.stringify(kinds)}`)
  if (!spatial.blockers.some((blocker: { kind: string }) => blocker.kind === 'mineral'))
    console.log('WARNING: no mineral blockers: catalog snapshot missing or does not cover this map')

  const navigation = nav.analyzeMapNavigation(spatial)
  const starts = navigation.expansions.filter((e: { startLocation?: number }) => e.startLocation !== undefined)
  // The same pair of starts as a scout sees it and as a twelve-wide army sees it.
  const armyCosts = { ...nav.DEFAULT_ROUTE_COSTS, armyWidth: 12, narrowPenalty: 4, uphill: 6 }
  const describe = (route: any) => route === undefined ? null : { distance: route.distance, cost: Number(route.cost.toFixed(1)),
    chokes: route.nodes.filter((id: string) => id.startsWith('CHOKE')) }
  const pair = starts.length >= 2 ? [starts[0].id, starts[1].id] as const : undefined
  const scout = pair && nav.findRoute(navigation, pair[0], pair[1])
  const army = pair && nav.findRoute(navigation, pair[0], pair[1], { costs: armyCosts })
  const summary = {
    source, grid: [spatial.width, spatial.height], bounds: spatial.bounds, startLocations: spatial.startLocations, blockers: kinds,
    counts: { regions: navigation.regions.length, areas: navigation.areas.length, ramps: navigation.ramps.length,
      chokes: navigation.chokes.length, nodes: navigation.nodes.length, edges: navigation.edges.length },
    expansions: navigation.expansions.map((e: any) => ({ id: e.id, position: e.position, state: e.placementState,
      start: e.startLocation ?? null, minerals: e.mineralIds.length, geysers: e.geyserIds.length })),
    chokes: navigation.chokes.map((c: any) => ({ id: c.id, center: c.center, width: c.width, areas: c.areas })),
    scale: Number(option('scale') ?? '8'),
    armyCosts: { armyWidth: armyCosts.armyWidth, narrowPenalty: armyCosts.narrowPenalty, uphill: armyCosts.uphill },
    scoutRoute: describe(scout), armyRoute: describe(army),
  }
  for (const e of summary.expansions)
    console.log(`  ${e.id} @${e.position.join(',')} ${e.state}${e.start === null ? '' : ` start${e.start}`} minerals ${e.minerals} geysers ${e.geysers}`)
  console.log(`scout route: ${JSON.stringify(summary.scoutRoute)}`)
  console.log(`army route:  ${JSON.stringify(summary.armyRoute)}`)
  writeFileSync(join(outDir, `${name}-lattice.json`), `${JSON.stringify(summary, null, 2)}\n`)
  writeFileSync(join(outDir, `${name}-lattice.png`), nav.navigationToPng(map, navigation, {
    routes: [scout, army].filter(route => route !== undefined), spatial, layers: { areas: true, regions: false },
    overview: { pixelsPerCell: Number(option('scale') ?? '8'), ...(catalog === undefined ? {} : { catalog }) },
  }))
  writeIndex(outDir)
  console.log(`wrote ${name}-lattice.png, ${name}-lattice.json, index.html in ${outDir}`)
}

if (process.argv[1] !== undefined && existsSync(process.argv[1]) && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch(error => { console.error(error); process.exitCode = 1 })
