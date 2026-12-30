// client/battleField.js — where the detachments of a Battle Report stand in each phase (ui__kb: Battle report screen). Pure: no DOM.
// The engine keeps no positions inside a battle. What is real: the depth of each detachment when the armies met, whom it hit hardest in a phase, and who gave way. The picture is drawn from these.
export const PHASES = { deployment: 'Deployment', skirmish: 'Skirmish', melee: 'Melee', rout: 'Rout' }
const GAP = { deployment: 0.36, skirmish: 0.26 }, LANES = { 1: [0.5], 2: [0.3, 0.7], 3: [0.18, 0.5, 0.82] }
/** `report` = a BattleReport with `field` -> one entry per phase: {A: {[detachment]: {x, y}}, B: ...}, x and y in 0..1. A stands on the left. A detachment that missed the battle waits at the edge. */
export function battlePositions(report) {
  const F = report.field, lane = {}, deep = {}, all = ['A', 'B']
  for (const s of all) { const here = F[s].filter(x => !x.missed), front = Math.max(...here.map(x => x.depth)), rows = LANES[here.length] ?? []
    here.forEach((x, i) => { lane[s + x.d] = rows[i]; deep[s + x.d] = Math.min(0.2, 0.5 * (front - x.depth)) }) }
  const place = (s, back, y) => ({ x: s === 'A' ? 0.5 - back : 0.5 + back, y })
  return F.phases.map(p => Object.fromEntries(all.map(s => [s, Object.fromEntries(F[s].map((x, i) => { const key = s + x.d, foe = p[s].find(y => y.d === x.d)?.foe, other = (s === 'A' ? 'B' : 'A') + foe
    if (x.missed) return [x.d, place(s, 0.46, LANES[3][i] ?? 0.5)]
    const line = GAP.skirmish / 2 + deep[key]
    if (p.step === 'deployment') return [x.d, place(s, GAP.deployment / 2 + deep[key], lane[key])]
    if (p.step === 'melee' && foe) return [x.d, place(s, 0.05, lane[key] + 0.1 * ((lane[other] ?? lane[key]) - lane[key]))]
    if (p.step === 'rout') return [x.d, report.winner === s ? place(s, 0.02 + deep[key], lane[key]) : place(s, Math.min(0.44, line + 0.16), lane[key])]
    return [x.d, place(s, line, lane[key])] }))]))) }
/** The troops of one detachment as squares of their own (ui__kb: Battle report screen): two to a column, the first column nearest to the enemy. `spot` = the place of the detachment from `battlePositions`, side 'A' faces right.
 *  -> {at: {[pool]: [x, y]}, frame: [x, y, w, h]} on a field of `field` = {w, h, top, foot} units; the group is moved forward where it would leave the field. */
export const CELL = { w: 84, h: 54 }
export function troopSpots(spot, pools, side, field) {
  const dir = side === 'A' ? -1 : 1, cols = Math.max(1, Math.ceil(pools.length / 2)), y = field.top + spot.y * (field.h - field.top - field.foot), wide = cols * CELL.w, rows = pools.length > 1 ? 2 : 1
  const front = Math.max(CELL.w / 2 + 2, Math.min(Math.abs(spot.x - 0.5) * field.w, field.w / 2 - wide + CELL.w / 2 - 4))
  const at = Object.fromEntries(pools.map((p, i) => { const alone = i === pools.length - 1 && i % 2 === 0; return [p, [field.w / 2 + dir * (front + Math.floor(i / 2) * CELL.w), y + (alone ? 0 : (i % 2 - 0.5) * CELL.h)]] }))
  const near = field.w / 2 + dir * (front - CELL.w / 2), far = near + dir * wide
  return { at, frame: [Math.min(near, far), y - rows * CELL.h / 2 - 14, wide, rows * CELL.h + 16] } }
