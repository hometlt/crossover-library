import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { requirePreparedPackages } from './package-fingerprints.mjs'
import { packPortCheckMap } from './port-check-archive.mjs'

const dependencies = [
  'file:Mods/crossover-warcraft/mods/Hyperwar-Versus-Vise-Data.SC2Mod',
  'file:Mods/crossover-library/mods/ViseAI.SC2Mod',
]
const controls = [801, 802, 803]
const hash = bytes => createHash('sha256').update(bytes).digest('hex')
const json = async file => JSON.parse(await readFile(file, 'utf8'))

export function catalogProbeTargets(evidence) {
  const targets = new Map()
  for (const race of Object.values(evidence.results)) {
    for (const { ability, producer } of race.missingLinks) {
      if (ability === null || ability === undefined) continue
      assert.match(ability, /^[A-Za-z0-9_@.-]+$/u)
      const references = targets.get(ability) ?? []
      references.push({ faction: race.faction, producer })
      targets.set(ability, references)
    }
  }
  assert.ok(targets.size > 0 && targets.size < 199, 'Expected unresolved ability links in the catalog audit')
  return [...targets].sort(([first], [second]) => first < second ? -1 : first > second ? 1 : 0)
    .map(([ability, references], index) => ({ index: index + 1, ability, references }))
}

export function buildCatalogProbe(targets) {
  const recorded = targets.map(({ index, ability }) =>
    `    if (CatalogEntryIsValid(c_gameCatalogAbil, ${JSON.stringify(ability)})) { probe_Values[${index}] = 1; }`)
  return `// Generated from the catalog audit. This map never issues gameplay orders.
int[804] probe_Values;
int probe_Cursor;
bool probe_Ready;

bool probe_Start(bool testConds, bool runActions) {
    if (!runActions) { return true; }
    MeleeInitResources();
    MeleeInitUnits();
    probe_Values[0] = 4242;
    probe_Values[199] = 7;
${recorded.join('\n')}
    if (CatalogEntryIsValid(c_gameCatalogAbil, "TerranBuild")) { probe_Values[801] = 1; }
    if (CatalogEntryIsValid(c_gameCatalogUnit, "hpea")) { probe_Values[802] = 1; }
    if (CatalogEntryIsValid(c_gameCatalogAbil, "ViseAIHyperwarMissingProbeControl")) { probe_Values[803] = 1; }
    probe_Ready = true;
    return true;
}

bool probe_Output(bool testConds, bool runActions) {
    int index;
    if (!runActions || !probe_Ready) { return true; }
    index = probe_Cursor;
    if (probe_Cursor == ${targets.length + 1}) { index = 199; }
    if (probe_Cursor > ${targets.length + 1}) { index = 799 + probe_Cursor - ${targets.length}; }
    PlayerModifyPropertyInt(1, c_playerPropMinerals, c_playerPropOperSetTo, 500000 + probe_Values[index]);
    PlayerModifyPropertyInt(1, c_playerPropVespene, c_playerPropOperSetTo, 100000 + index);
    probe_Cursor = (probe_Cursor + 1) % ${targets.length + 5};
    return true;
}

void InitMap() {
    trigger start;
    trigger output;
    start = TriggerCreate("probe_Start");
    output = TriggerCreate("probe_Output");
    TriggerAddEventMapInit(start);
    TriggerAddEventTimePeriodic(output, 0.125, c_timeGame);
}
`
}

export function scoreCatalogProbe(targets, published) {
  assert.deepEqual([published?.[0], published?.[199]], [4242, 7], 'No catalog probe telemetry')
  assert.deepEqual(controls.map(index => published[index]), [1, 1, 0], 'Catalog probe controls differ')
  const results = targets.map(row => {
    const value = published[row.index]
    assert.ok(value === 0 || value === 1, 'Missing catalog result for ' + row.ability)
    return { ...row, resolved: value === 1 }
  })
  return { resolved: results.filter(row => row.resolved).length, absent: results.filter(row => !row.resolved).length, results }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [audit, baseMap, live, preflight] = process.argv.slice(2)
  assert.ok(audit && (process.argv.length === 3 || process.argv.length === 6),
    'Usage: node verify-hyperwar-catalog.mjs AUDIT.json [BASE.SC2Map REPORT.json PREFLIGHT.json]')
  const targets = catalogProbeTargets(await json(audit))
  const script = buildCatalogProbe(targets)
  if (!live) process.stdout.write(script)
  else {
    const [report, receipt] = await Promise.all([json(live), json(preflight)])
    assert.deepEqual([report.races, report.difficulty, report.seed, report.seconds],
      [receipt.races, receipt.difficulty, receipt.seed, receipt.seconds])
    assert.equal(report.samples?.at(-1)?.second, receipt.seconds, 'Missing final SC2 observation')
    assert.equal(report.engineVersion?.baseBuild, 98310, 'Unexpected SC2 build')
    assert.equal(report.packageEvidence?.consistent, true, 'Map or packages changed during the game')
    const rebuilt = await packPortCheckMap(baseMap, { script, dependencies })
    assert.equal(hash(rebuilt.bytes), report.mapSha256, 'Rebuilt catalog probe differs')
    requirePreparedPackages(receipt, report.mapSha256, report.packageEvidence.before)
    requirePreparedPackages(receipt, report.mapSha256, report.packageEvidence.after)
    console.log(JSON.stringify({ engine: report.engineVersion, ...scoreCatalogProbe(targets, report.published) }, null, 2))
  }
}
