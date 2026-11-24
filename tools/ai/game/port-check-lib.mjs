// What the single-game and the many-games runners of the engine port check share: the meaning of
// the published numbers, playing one game through, and judging it.
// What every published index means.
import { writeFileSync } from 'node:fs'
import path from 'node:path'
import { imageDataToPng } from '../../../../crossover-tiberium/tools/sc2api/sc2api.mjs'
export const ROLES = ['', 'worker', 'hall', 'supply', 'extractor']
export const LABELS = { 0: 'script alive (4242)', 1: 'own units at 1 s', 2: 'unit model worked out', 3: 'unit types met', 199: 'last stage reached (7 = all)',
  50: 'resources of the map', 51: 'of them gas', 52: 'map width', 53: 'map height', 54: 'starts that exist (p1 + 10 p2 + 100 p3)', 55: 'start x', 56: 'start y',
  57: 'ground at the start, hundredths of a cliff level', 58: 'path cost start to start (5 below each hall)', 59: 'straight distance start to start',
  60: 'path cost to the map corner (1,1)', 61: 'starts connected', 62: 'start passable (a hall stands on it)', 63: 'hall fits on the start (a hall stands on it)',
  64: 'map corner passable', 65: 'path cost from a point to itself', 66: 'start connected to the map corner', 67: 'point 5 below the start passable', 68: 'path cost hall centre to hall centre',
  70: 'site steps', 71: 'sites', 72: 'valid sites', 73: 'home site of player 1',
  112: 'area stage reached', 113: 'area steps', 114: 'areas', 115: 'basins', 116: 'area grid width', 117: 'area grid height',
  120: 'route steps', 121: 'links', 122: 'chokes', 123: 'areas on the scout route between the starts', 124: 'its cost, s', 125: 'areas on the route of a front of 12', 126: 'its cost, s', 127: 'start areas (a * 1000 + b)',
  130: 'workers', 131: 'idle workers before any order', 132: 'hall ready', 133: 'hall idle', 134: 'hall queue', 135: 'hall making (type)', 136: 'hall seconds remaining', 137: 'hall position (x * 1000 + y)', 138: 'hall unit number', 139: 'first worker unit number',
  140: 'mineral node chosen', 141: 'gather order accepted', 142: 'worker idle 2 s after the gather order', 143: 'minerals before training', 144: 'maker unit number', 145: 'train order accepted',
  146: 'minerals 1 s after training', 147: 'maker queue', 148: 'maker is making the worker type', 149: 'maker seconds remaining', 150: 'maker type', 151: 'maker idle',
  156: 'worker makers making nothing', 157: 'of them without any order', 175: 'seconds at the supply cap while workers were wanted', 152: 'supply used', 153: 'supply cap', 154: 'supply max', 155: 'game seconds when the economy began',
  160: 'economy steps run', 161: 'workers the core counts', 162: 'halls (ready * 10 + unready)', 163: 'places to gather', 164: 'measured income per 100 s', 165: 'minerals gathered',
  166: 'gas gathered', 167: 'worker-seconds idle right after a step', 168: 'gas structures', 169: 'supply used', 170: 'supply cap', 171: 'builds pending', 172: 'home site + 1', 173: 'game seconds at the end', 174: 'minerals at the end' }
for (let role = 1; role <= 4; role += 1) for (const [offset, what] of ['type number', 'cost minerals', 'cost gas', 'supply used', 'supply provided', 'seconds', 'kind (1 train, 2 build)', 'maker used up', 'first maker type', 'finished units of that type'].entries())
  LABELS[role * 10 + offset] = `${ROLES[role]}: ${what}`
for (const role of [2, 3, 4]) {
  LABELS[184 + role * 2] = `${ROLES[role]}: why the last one was not ordered (0 ordered, 1 no free maker, 2 out of the maker's reach, 3 the engine refused the order, 4 no slot, 5 no place near home, 6 no free site, 7 the site is taken)`
  LABELS[185 + role * 2] = `${ROLES[role]}: times one was not ordered`
}
Object.assign(LABELS, { 200: 'army: unit type number (0: none found)', 201: 'army: the type that trains it', 202: 'army: production structure type (0: a starting type trains it)',
  203: 'army: structure its unit asks for first (0 none)', 204: 'army: units at the end', 205: 'army: most units at one time', 206: 'army: doing at the end (0 standing, 1 attacking, 2 defending)',
  207: 'army: where it stands (x * 1000 + y)', 208: 'the enemy start it knows (x * 1000 + y)', 209: 'scout: places looked at', 210: 'enemy structures remembered', 211: 'scout: its unit type at the end',
  218: 'yard: preparations started', 219: 'yard: structures placed by the order that prepared them', 220: 'yard: held structures let out', 221: 'yard: seconds it carried a preparing mark', 222: 'yard: seconds it carried a prepared mark (built or still building)', 225: 'yard: seconds a finished structure waited to be placed', 227: 'outpost carrier type (0: workers build anywhere)', 233: 'army: fighting units the race can get to (12 listed at most)', 240: 'gas: structures wanted * 100 + standing * 10 + worker bias + 5 (5: no bias)', 241: 'tech: add-ons ordered * 100 + researches ordered', 242: 'tech: types the race can get to by building (64 at most)', 243: 'bases allowed at the end', 244: 'name: what the tech slot points at', 245: 'name', 246: 'name', 247: 'name', 248: 'name: what the chain last ordered', 249: 'name', 250: 'name', 251: 'name', 252: 'name: a thing no maker was found for', 253: 'name', 254: 'name', 255: 'name', 256: 'name: first unit in use nobody can train', 257: 'name', 258: 'name', 259: 'name', 316: 'army: plan changes logged (the last 8 kept in 300-315)', 289: 'gas: add-ons got by holding a maker back', 320: 'unit in use 1: traits * 1000 + fit + 500', 321: 'unit in use 2: traits * 1000 + fit + 500', 322: 'unit in use 3: traits * 1000 + fit + 500', 323: 'unit in use 4: traits * 1000 + fit + 500', 179: 'opponent: difficulty * 10 + race (1 Terran, 2 Zerg, 3 Protoss)', 4: 'zerg queens: injects', 5: 'zerg queens: creep tumors', 6: 'zerg queens: transfusions', 7: 'zerg queens: trained', 8: 'warp-ins ordered (the order taken)', 400: 'army: looks that failed (the unit died or took too long)', 401: 'army: attacks on what was known, no look (risk taken)', 402: 'army: retreats that ended back by the rally', 403: 'army: retreats that ran out of time', 404: 'warp-ins seen to start', 405: 'warp-ins not seen to start (rejected)', 496: 'warp: last asked, command state (1 hidden, 2 disabled, 4 cooldown, 8 recharging, 16 no minerals, 32 no gas, 64 no supply, 128 cannot spend, 256 has charges, 512 max charges)', 497: 'warp: last asked, charges left on the command', 498: 'army: where the attack aims (x * 1000 + y)', 499: 'army: the group point (x * 1000 + y)',406: 'train: orders seen to start (taken: 269, dropped: 260)', 407: 'zerg creep: tumors put down by tumors', 408: 'zerg creep: ready tumors with no place to put one', 409: 'bases that came into danger (workers sent away)', 410: 'workers that left a base in danger', 411: 'worker steps away from an enemy in the way', 412: 'battle estimate: own army vs enemy known (100 even)', 413: 'battle estimate: own near the front vs enemy there', 414: 'army kind 1: dps vs ground * 10 * 10000 + life', 415: 'army kind 2: the same', 416: 'army kind 3: the same', 417: 'army kind 4: the same', 418: 'blockers on the map (rocks, debris, plates)', 419: 'blockers broken by the army', 420: 'base sites opened by breaking a blocker', 421: 'mineral walls mined out', 422: 'blocker being broken at the end + 1', 423: 'base sites under a blocker', 424: 'defences that sent only part of the army', 672: 'ferry: state (0 none, 1 loading, 2 flying, 3 out there, 4 delivered)', 674: 'wall: last order: distance * 10 + 1 move or 2 gather (3: both)', 675: 'wall: miner 1 job * 1000 + orders * 100 + idle * 10 + order is a move', 676: 'ferry: site asked for + 1', 678: 'ferry: transport type * 10 + can ferry', 679: 'ferry: transports standing', 680: 'ferry: ticks for the player', 681: 'ferry: type searches', 682: 'wall: node the economy wants mined + 1', 683: 'wall: node being mined + 1 + 1000 * minerals left in it', 679: 'wall: gather orders taken * 1000 + refused', 680: 'wall: node at x * 1000 + y', 681: 'wall: miner 1 at x * 1000 + y', 677: 'ferry: log of last 9 steps (1-5 released from state 0-4, 6 flying, 7 out there, 8 delivered)', 9: 'protoss: warp gate research orders', 178: 'protoss: chrono boosts', 74: 'tower 1: spot x * 1000 + y', 75: 'tower 1: seconds an own unit held it', 76: 'tower 1: seconds of its sight', 77: 'tower 2: spot x * 1000 + y', 78: 'tower 2: seconds an own unit held it', 79: 'tower 2: seconds of its sight', 118: 'enemy workers that died', 119: 'enemy structures that died', 128: 'enemy halls that died', 129: 'attack aims moved onto enemy workers', 196: 'telemetry: numbers written by two writers (must be 0)', 197: 'telemetry: first number written twice (-1 none)', 337: 'strategy: bases decided on', 340: 'option 0: 1000 + fails * 100 + in use + 2 retired + 4 set aside + 8 ready', 341: 'option 1: 1000 + fails * 100 + in use + 2 retired + 4 set aside + 8 ready', 342: 'option 2: 1000 + fails * 100 + in use + 2 retired + 4 set aside + 8 ready', 343: 'option 3: 1000 + fails * 100 + in use + 2 retired + 4 set aside + 8 ready', 344: 'option 4: 1000 + fails * 100 + in use + 2 retired + 4 set aside + 8 ready', 345: 'option 5: 1000 + fails * 100 + in use + 2 retired + 4 set aside + 8 ready', 346: 'option 6: 1000 + fails * 100 + in use + 2 retired + 4 set aside + 8 ready', 347: 'option 7: 1000 + fails * 100 + in use + 2 retired + 4 set aside + 8 ready', 348: 'option 8: 1000 + fails * 100 + in use + 2 retired + 4 set aside + 8 ready', 349: 'option 9: 1000 + fails * 100 + in use + 2 retired + 4 set aside + 8 ready', 350: 'option 10: 1000 + fails * 100 + in use + 2 retired + 4 set aside + 8 ready', 351: 'option 11: 1000 + fails * 100 + in use + 2 retired + 4 set aside + 8 ready', 352: 'option name', 353: 'option name', 354: 'option name', 355: 'option name', 356: 'option name', 357: 'option name', 358: 'option name', 359: 'option name', 360: 'option name', 361: 'option name', 362: 'option name', 363: 'option name', 364: 'option name', 365: 'option name', 366: 'option name', 367: 'option name', 368: 'option name', 369: 'option name', 370: 'option name', 371: 'option name', 372: 'option name', 373: 'option name', 374: 'option name', 375: 'option name', 376: 'option name', 377: 'option name', 378: 'option name', 379: 'option name', 380: 'option name', 381: 'option name', 382: 'option name', 383: 'option name', 384: 'option name', 385: 'option name', 386: 'option name', 387: 'option name', 388: 'option name', 389: 'option name', 390: 'option name', 391: 'option name', 392: 'option name', 393: 'option name', 394: 'option name', 395: 'option name', 396: 'option name', 397: 'option name', 398: 'option name', 399: 'option name', 338: 'strategy: defences ordered * 10000 + defence type + 1 (0: none found)', 339: 'strategy: attacks called back by an alert', 330: 'map control: places to watch', 331: 'map control: watchers sent', 332: 'map control: watchers lost', 333: 'map control: alerts (an enemy force by a watched place)', 334: 'enemy bases known', 335: 'map control: places watched at the end', 336: 'map control: last alert at (s)', 324: 'enemy: armoured worth', 325: 'enemy: light worth', 326: 'enemy: flying worth', 327: 'enemy: fighting units known', 328: 'enemy: worth with a bonus vs armoured', 329: 'enemy: worth with a bonus vs light', 286: 'reinforcements: batches sent', 287: 'reinforcements: units that joined the army', 288: 'reinforcements: waiting at the rally at the end', 317: 'army: looks taken before an attack', 318: 'army: group point moved on', 319: 'army: seconds the group waited for stragglers', 290: 'army: worth at the end (minerals + 2 * gas)', 291: 'enemy: known worth of its fighting units', 292: 'enemy: fighting units known', 293: 'army: attacks begun', 294: 'army: retreats', 295: 'army: support units by the bases', 296: 'army: why it stands or what it last did (1 few, 2 weaker than the enemy, 3 waiting after a retreat, 4 went, 5 came back down to a few, 6 came back outmatched, 7 looking before going, 8 called back by an alert)', 297: 'enemy: first fighting unit seen at (s)', 298: 'army: first attack at (s)', 299: 'army: first retreat at (s)', 260: 'train: orders dropped afterwards', 262: 'train: maker busy', 263: 'train: option left alone', 264: 'train: no minerals', 265: 'train: no gas', 266: 'train: no supply', 267: 'train: conditions', 268: 'train: order refused', 269: 'train: trained', 270: 'name: unit in use 1', 271: 'name: unit in use 1', 272: 'name: unit in use 1', 273: 'name: unit in use 1', 274: 'name: unit in use 2', 275: 'name: unit in use 2', 276: 'name: unit in use 2', 277: 'name: unit in use 2', 278: 'name: unit in use 3', 279: 'name: unit in use 3', 280: 'name: unit in use 3', 281: 'name: unit in use 3', 282: 'name: unit in use 4', 283: 'name: unit in use 4', 284: 'name: unit in use 4', 285: 'name: unit in use 4', 234: 'army: kinds in use', 235: 'army kind 1: type * 1000 + hits (1 ground, 2 air, 3 both) * 100 + units at the end', 236: 'army kind 2: the same', 237: 'army kind 3: the same', 238: 'army kind 4: the same', 239: 'most enemy units seen at once: fliers * 1000 + others', 232: 'halls the economy counts at the end: ready * 10 + unready', 228: 'workers a node keeps busy: minerals * 10 + gas', 229: 'watchtowers on the map', 230: 'site wanted for the next base + 1', 231: 'unit sent to become the outpost + 1', 226: 'supply: seconds the model counts for one', 223: 'yard: type it holds at the end', 224: 'yard: behaviours on it at the end',
  216: 'workers left as builders at the end', 217: 'workers gathering at the end',
  212: 'production structure: why the last one was not ordered (codes as for the hall)', 213: 'production structure: times one was not ordered', 214: 'asked-for structure: why not ordered', 215: 'asked-for structure: times not ordered' })
LABELS[176] = 'the maker a starting unit is put down to become: type number (0 none)'
LABELS[177] = 'the type that is put down'
LABELS[194] = 'put-down maker: why it was not put down (0 done or not needed, 3 the engine refused the order, 5 no place near home)'
LABELS[195] = 'put-down maker: times it was not put down'
for (let site = 0; site < 8; site += 1) LABELS[180 + site] = `site ${site}: ground, hundredths of a cliff level`
for (let site = 0; site < 16; site += 1) { LABELS[80 + site * 2] = `site ${site}: x * 1000 + y`; LABELS[81 + site * 2] = `site ${site}: valid * 10000 + minerals * 100 + geysers * 10 + start` }


/**
 * Play one started game to the end of the check: sample what the game shows of player 1 every ten
 * game seconds, optionally pause once (pauseSecond; hold() resolves to 'resume' or 'stop'), then
 * read the published numbers and judge them into report.checks.
 */
/**
 * Frames of one moment through the API's render interface (no screen capture): the minimap, the base
 * (camera on the first hall, or the first structure), the army (camera on the middle of the fighting
 * units that are not workers) and, when the army stands far from the base, also a frame between.
 */
async function saveFrames(api, own, prefix, { minute, loop }) {
  const out = { minute, loop, files: [] }
  const observation = await api.observe()
  const minimap = observation.observation.renderData?.minimap
  if (minimap?.data) { writeFileSync(`${prefix}-minimap.png`, imageDataToPng({ size: minimap.size, bitsPerPixel: minimap.bitsPerPixel, data: Buffer.from(minimap.data), channelOrder: 'rgb' })); out.files.push(`${prefix}-minimap.png`) }
  const hall = own.find(unit => /CommandCenter|OrbitalCommand|PlanetaryFortress|Hatchery|Lair|Hive|Nexus|Headquarters|ConstructionYard/u.test(unit.name)) ?? own[0]
  // Not a structure (attribute 8 of the API's unit type data), takes supply, is not a worker.
  const data = name => api.catalog.unitData.get(name) ?? {}
  const structure = unit => (data(unit.name).attributes ?? []).some(value => value === 8 || value === 'Structure')
  const army = own.filter(unit => !structure(unit) && (data(unit.name).foodRequired ?? 0) > 0 && !/SCV|Probe|Drone|MULE|Harvester|Salvager|Plodder/u.test(unit.name))
  // The camera goes to the thickest group: the unit with the most others within 10, and their middle.
  const near = unit => army.filter(other => Math.hypot(other.pos.x - unit.pos.x, other.pos.y - unit.pos.y) <= 10)
  const densest = army.reduce((best, unit) => best === undefined || near(unit).length > near(best).length ? unit : best, undefined)
  const group = densest ? near(densest) : []
  const middle = group.length > 0 ? { x: group.reduce((sum, unit) => sum + unit.pos.x, 0) / group.length, y: group.reduce((sum, unit) => sum + unit.pos.y, 0) / group.length } : undefined
  out.group = group.length
  out.army = army.length
  out.armyAt = middle ? { x: Math.round(middle.x), y: Math.round(middle.y) } : null
  if (hall && await api.frame(`${prefix}-base.png`, { x: hall.pos.x, y: hall.pos.y }).catch(() => false)) out.files.push(`${prefix}-base.png`)
  if (middle && await api.frame(`${prefix}-army.png`, middle).catch(() => false)) out.files.push(`${prefix}-army.png`)
  return out
}
// The replay of the game so far, written over the last one (the API saves one only while the game runs).
async function saveReplay(api, file) {
  const response = await api.request({ saveReplay: {} }).catch(() => undefined)
  const data = response?.saveReplay?.data
  if (!data || data.length === 0) return false
  writeFileSync(file, Buffer.from(data))
  return true
}
export async function playGame(api, report, { save = () => {}, pauseSecond = 0, hold, framePath, economySeconds = 420, frameMinutes = [], frameDir, toEnd = false, replayPath, watch = 0 } = {}) {
  // While the economy runs: what the game shows of player 1, every ten game seconds.
  const maxLoops = 16 * (economySeconds + 240)
  const framesDue = [...frameMinutes].sort((a, b) => a - b)
  report.frames = []
  let loop = 0, publishing = false
  while (loop < maxLoops && !publishing) {
    // Ten game seconds at a time: the game is stepped, not played, so it runs as fast as it computes.
    // A game played to its end: the API may answer the step after the end with an error.
    let stepped
    try {
      if (watch > 0) {
        // Watched: in steps of 32 loops, each held to its share of real time (22.4 loops a second at N times).
        for (let k = 0; k < 5 && stepped?.status !== 'ended'; k += 1) {
          const begun = Date.now()
          stepped = await api.step(32)
          const due = 32 / 22.4 / watch * 1000 - (Date.now() - begun)
          if (due > 0) await new Promise(resolve => setTimeout(resolve, due))
        }
      }
      else stepped = await api.step(Number(process.env.PROBE_STEP) || 160)
    } catch (error) {
      if (toEnd && /already ended/u.test(String(error))) { report.ended = true; break }
      throw error
    }
    // A game played to its end: over when the game says so; its replay kept every game minute.
    if (toEnd && stepped?.status === 'ended') { report.ended = true; break }
    if (toEnd && replayPath !== undefined && Math.round(loop / 160) % 6 === 0 && await saveReplay(api, replayPath)) report.replay = { file: replayPath, loop }
    const observation = await api.observe()
    loop = observation.observation?.gameLoop ?? loop + 160
    const common = observation.observation.playerCommon
    publishing = (common.vespene ?? 0) >= 100000
    if (!publishing) {
      const all = await api.units(observation)
      const mine = api.observedPlayerId ?? api.playerId
      const own = all.filter(unit => unit.owner === mine)
      // What of the enemy is in sight: its unit types.
      const enemy = {}
      for (const unit of all) if (unit.alliance === 'Enemy' || unit.alliance === 4 || (api.observedPlayerId != null && unit.owner !== mine && unit.owner >= 1 && unit.owner <= 15)) enemy[unit.name] = (enemy[unit.name] ?? 0) + 1
      // What every unit type is doing: its first order's ability, or idle. Gathering aside, this
      // is how a refused or forgotten order shows in the report.
      const names = {}, doing = {}
      for (const unit of own) { const what = `${unit.name}: ${unit.orders[0]?.ability ?? 'idle'}`; doing[what] = (doing[what] ?? 0) + 1 }
      // Construction marks a unit carries (the "@" behaviours of a C&C yard): what it is preparing or holding.
      const marks = {}
      for (const unit of own) for (const buff of unit.buffs) if (buff.includes('@')) (marks[unit.name] ??= []).push(buff)
      for (const unit of own) { const key = unit.buildProgress !== undefined && unit.buildProgress < 1 ? `${unit.name} (unfinished)` : unit.name; names[key] = (names[key] ?? 0) + 1 }
      // What the orders aim at (a mineral field, a gas structure: the target's type), and each own gas structure's
      // harvesters as the game counts them (assigned / ideal, gas left): where gas stalls shows here.
      const byTag = new Map(all.map(unit => [String(unit.tag), unit]))
      const aimedAt = {}
      for (const unit of own) { const target = unit.orders[0]?.target; if (target === undefined || target === null) continue; const of = byTag.get(String(target)); if (of !== undefined) { const what = `${unit.name} -> ${of.name}`; aimedAt[what] = (aimedAt[what] ?? 0) + 1 } }
      const gas = (observation.observation.rawData?.units ?? []).filter(raw => raw.owner === mine && (raw.vespeneContents ?? 0) > 0).map(raw => `${api.catalog.unitNames.get(raw.unitType) ?? raw.unitType} ${raw.assignedHarvesters ?? 0}/${raw.idealHarvesters ?? 0} left ${raw.vespeneContents} at ${Math.round(raw.pos?.x ?? 0)},${Math.round(raw.pos?.y ?? 0)}`)
      // For the topology tests (Scenarios.galaxy): nearly empty mineral fields left (a wall), and where the own large
      // units (structures, radius 1.8 or more) stand.
      const rawUnits = observation.observation.rawData?.units ?? []
      const walls = rawUnits.filter(raw => (raw.mineralContents ?? 0) > 0 && raw.mineralContents <= 20).length
      const big = own.filter(unit => (unit.radius ?? 0) >= 1.8).map(unit => `${unit.name}@${Math.round(unit.pos?.x ?? 0)},${Math.round(unit.pos?.y ?? 0)}`)
      // Probe (topology tests): the four own gatherers nearest the ring of the H and J scenarios (30, 53): where each stands,
      // its first order and what that order aims at.
      const probe = own.filter(unit => /SCV|Probe|Drone|Harvester|Converter/.test(unit.name) && (unit.orders[0]?.ability === 'move' || (rawUnits.find(raw => String(raw.tag) === String(unit.orders[0]?.target))?.mineralContents ?? 99999) <= 20)).slice(0, 6).map(unit => { const order = unit.orders[0]; const of = order?.target === undefined || order?.target === null ? undefined : byTag.get(String(order.target)); return { at: [Math.round(unit.pos?.x ?? 0), Math.round(unit.pos?.y ?? 0)], order: order?.ability ?? 'idle', aim: of === undefined ? null : of.name + '@' + Math.round(of.pos?.x ?? 0) + ',' + Math.round(of.pos?.y ?? 0), point: order?.point ? [Math.round(order.point.x ?? 0), Math.round(order.point.y ?? 0)] : null } })
      // The army as it stands (late games that never end): own small units that gather nothing - how many, their middle,
      // how many aim at an enemy unit, how many are idle, the order points they go to (to 10); and the middle of the
      // enemy's large units in sight (its bases).
      const gatherer = unit => /arvest|ather/.test(unit.orders[0]?.ability ?? '') || /SCV|Probe|Drone|Harvester|Converter|Salvager|opeo|hpea|ewsp|uaco|ugho/.test(unit.name)
      const movers = own.filter(unit => (unit.radius ?? 0) < 1.8 && !gatherer(unit))
      const mid = list => list.length === 0 ? null : [Math.round(list.reduce((a, u) => a + (u.pos?.x ?? 0), 0) / list.length), Math.round(list.reduce((a, u) => a + (u.pos?.y ?? 0), 0) / list.length)]
      const goes = {}
      for (const unit of movers) { const point = unit.orders[0]?.point; if (point) { const key = `${Math.round((point.x ?? 0) / 10) * 10},${Math.round((point.y ?? 0) / 10) * 10}`; goes[key] = (goes[key] ?? 0) + 1 } }
      const foe = unit => unit.alliance === 'Enemy' || unit.alliance === 4 || (api.observedPlayerId != null && unit.owner !== mine && unit.owner >= 1 && unit.owner <= 15)
      const foeBig = all.filter(unit => foe(unit) && (unit.radius ?? 0) >= 1.8)
      const front = { units: movers.length, at: mid(movers), aiming: movers.filter(unit => { const t = unit.orders[0]?.target; return t != null && byTag.get(String(t)) !== undefined && foe(byTag.get(String(t))) }).length, idle: movers.filter(unit => unit.orders.length === 0).length, goes, foeBases: mid(foeBig), foeBig: foeBig.length }
      report.samples.push({ second: Math.round(loop / 16), minerals: common.minerals ?? 0, vespene: common.vespene ?? 0, foodUsed: common.foodUsed ?? 0, foodCap: common.foodCap ?? 0,
        workers: common.foodWorkers ?? null, idleWorkers: common.idleWorkerCount ?? 0, units: names, doing, aimedAt, gas, walls, big, marks, enemy, probe, front })
      save()
      // Frames at minutes of the game clock (loop / 22.4): the base, the army and the minimap.
      while (framesDue.length > 0 && frameDir !== undefined && loop >= framesDue[0] * 60 * 22.4) {
        const minute = framesDue.shift()
        report.frames.push(await saveFrames(api, own, path.join(frameDir, `frames-${String(minute).padStart(2, '0')}min`), { minute, loop }))
        save()
      }
      // The pause the watcher asked for: a frame of the base, then nothing moves until told.
      if (pauseSecond > 0 && report.pausedAtSecond === undefined && Math.round(loop / 16) >= pauseSecond) {
        report.pausedAtSecond = Math.round(loop / 16)
        if (framePath !== undefined) report.frame = (await api.frame(framePath).catch(() => false)) ? framePath : null
        save()
        if (hold !== undefined && (await hold(report)) === 'stop') { report.status = 'stopped at the pause'; return }
      }
    }
  }
  if (toEnd) {
    // The result as the game gives it, the replay once more (it may refuse after the end).
    const last = await api.request({ observation: {} }).catch(() => undefined)
    report.result = last?.observation?.playerResult ?? null
    if (replayPath !== undefined && await saveReplay(api, replayPath)) report.replay = { file: replayPath, loop, final: true }
    report.status = report.ended ? 'game over' : 'still going at the longest it may run'
    report.checks = []
    save()
    return
  }
  report.publishingFromSecond = publishing ? Math.round(loop / 16) : null
  // The published numbers: every pair is shown for two loops; read every second loop (each pair
  // once a round) until each index has been read at least three times, and take for each the value
  // read most often (a late delivery of a stopped worker can add to one reading). Reading every
  // loop five times took over ten minutes of observations once there were 230 numbers.
  // Read each number twice (three times took the better part of an hour for a long run; PORT_READS=3 for the old care).
  const reads = Number(process.env.PORT_READS ?? 2)
  const passes = new Map(), readings = new Map()
  for (let step = 0; publishing && step < 4000; step += 1) {
    const common = (await api.observe()).observation.playerCommon
    const index = (common.vespene ?? 0) - 100000, value = (common.minerals ?? 0) - 500000
    if (index >= 0 && index < 720) {
      if (report.published[index] !== undefined && report.published[index] !== value) report.unstable = [...(report.unstable ?? []), { index, was: report.published[index], now: value }]
      report.published[index] = value
      passes.set(index, (passes.get(index) ?? 0) + 1)
      const seen = readings.get(index) ?? new Map()
      seen.set(value, (seen.get(value) ?? 0) + 1)
      readings.set(index, seen)
      if (passes.size > 1 && [...passes.values()].every(count => count >= reads)) break
    }
    await api.step(2)
  }
  for (const [index, seen] of readings) report.published[index] = [...seen].sort((a, b) => b[1] - a[1])[0][0]
  report.values = Object.entries(report.published).map(([index, value]) => ({ index: Number(index), value, meaning: LABELS[index] ?? '' })).filter(entry => entry.meaning !== '' || entry.value !== 0)
  report.status = report.published[0] === 4242 ? (report.published[199] === 7 ? 'completed' : 'script stopped early') : 'script did not run'
  // What must hold for any race, judged from the numbers and from what the game itself showed.
  const v = index => report.published[index]
  const last = report.samples.at(-1) ?? { units: {} }
  const check = (name, pass, details) => report.checks.push({ name, pass: Boolean(pass), details })
  report.checks = []
  // A stopped worker may still deliver once: a number counts as read when one value clearly wins.
  const doubtful = [...readings].filter(([, seen]) => { const counts = [...seen.values()].sort((a, b) => b - a); return counts.length > 1 && counts[0] < counts[1] * 2 }).map(([index]) => index)
  check('every published number was read clearly', doubtful.length === 0, { doubtful, changedReadings: (report.unstable ?? []).length })
  check('the script ran to the end', v(0) === 4242 && v(199) === 7, { stage: v(199) })
  check('the unit model was worked out', v(2) === 1 && [10, 20, 30, 40].every(index => v(index) > 0), { types: [v(10), v(20), v(30), v(40)] })
  check('the worker type is the type of the starting workers', v(19) === v(130) && v(130) > 0, { ofType: v(19), workers: v(130) })
  check('the hall type is the type of the starting hall and is placed by a builder', v(29) === 1 && v(26) === 2, { ofType: v(29), kind: v(26) })
  check('the gas structure is placed by a builder', v(46) === 2 && v(41) > 0, { kind: v(46), cost: v(41) })
  check('supply provides supply', v(34) > 0 && v(35) > 0, { provides: v(34), seconds: v(35), kind: v(36) })
  check('the map has resources and two connected starts', v(50) > 0 && v(51) > 0 && v(54) % 100 === 11 && v(61) === 1 && v(58) > 0, { resources: v(50), gas: v(51), pathCost: v(58), straight: v(59) })
  check('"no path" comes out negative', v(60) < 0 && v(66) === 0 && v(64) === 0, { toCorner: v(60), connected: v(66) })
  check('a hall does not fit where a hall stands', v(63) === 0 && v(62) === 0, {})
  check('base sites were found and the start is one of them', v(71) >= 2 && v(72) >= 2 && v(73) >= 0, { sites: v(71), valid: v(72), home: v(73) })
  check('the area partition finished', v(112) === 9 && v(114) > 2, { stage: v(112), areas: v(114), steps: v(113) })
  check('passages were found and a route joins the starts', v(121) > 0 && v(123) > 1 && v(124) > 0, { links: v(121), chokes: v(122), areas: v(123), seconds: v(124) })
  check('a gather order is accepted and the worker goes', v(141) === 1 && v(142) === 0, {})
  check('a train order is accepted, queued and seen as the worker type', v(145) === 1 && v(147) >= 1 && v(148) === 1 && v(149) > 0, { queue: v(147), remaining: v(149) })
  // A worker that has just put a structure down stands for a second or so until its order is seen as done: a few
  // such seconds in a game are not idleness (18 of some 7000 worker-seconds with the army's structures being built).
  check('workers hardly ever stood idle after a step of the economy', v(167) <= 40, { idleSeconds: v(167) })
  check('the player was hardly ever at its supply cap while it wanted workers', v(175) <= 30, { seconds: v(175) })
  check('the economy built a second hall, supply and the gas structure asked for', Math.floor(v(162) / 10) + v(162) % 10 >= 2 && v(168) >= 1 && v(170) > v(153), { halls: v(162), gas: v(168), supplyCap: v(170) })
  check('a fighting unit was found for the race and some were trained', v(200) > 0 && v(205) > 0, { unitType: v(200), trainedBy: v(201), productionStructure: v(202), askedForStructure: v(203), most: v(205), atEnd: v(204) })
  check('a scout looked at places around', v(209) >= 1, { places: v(209), enemyStructuresRemembered: v(210), scoutType: v(211) })
  check('minerals and gas were gathered and workers were added', v(165) > 1000 && v(166) > 0 && v(161) > v(130), { minerals: v(165), gas: v(166), workers: v(161), income: v(164) })
  if (report.status === 'completed' && !report.checks.every(entry => entry.pass)) report.status = 'failed'
  report.endOfEconomy = last
}
