// What the bench accepts (decisions of the owner, 24.12.2026): the losses are made good when the army holds as much supply as
// before, and the first study is in time when a lab that could begin it does not stand idle.
// Two patience periods of the AI itself (libCCAI_ARMY_StudyPatience): one to yield to structures, one more after a contact.
export const LAB_IDLE_LIMIT = 120
export const STUDY_OPENS = 240

// Seconds between the moment the first study could begin (its lab stands, a fighter it serves is ready, studies are open)
// and its beginning; undefined when none began.
export function labIdle({ start, events, types, study, begin, studyLab }) {
  if (!study || studyLab === undefined || !(begin > 0)) return undefined
  const first = wanted => Math.min(...events.filter(wanted).map(e => e.second))
  const lab = start.some(s => s.count > 0 && types[s.type]?.id === study.maker) ? 0 : first(e => e.type === study.maker)
  const from = Math.max(STUDY_OPENS, lab, first(e => study.affected.includes(e.type)))
  return Number.isFinite(from) ? Math.max(0, begin - from) : undefined
}
export const studyInTime = idle => idle !== undefined && idle <= LAB_IDLE_LIMIT

// Supply an army holds, halves unrounded; of its anti-air alone when asked.
export function armySupply(army, types, antiAir = false) {
  let sum = 0
  for (const [id, count] of Object.entries(army)) {
    const type = types.find(t => t.id === id)
    if (antiAir && !((type?.combat?.hits ?? 0) & 2)) continue
    sum += count * Math.max(0, -(type?.food ?? 0))
  }
  return sum
}
export function supplyRestored(before, after, types, air) {
  return armySupply(after, types) >= armySupply(before, types) &&
    (!air || armySupply(after, types, true) >= armySupply(before, types, true))
}
