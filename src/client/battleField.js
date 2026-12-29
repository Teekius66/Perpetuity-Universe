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
    if (p.step === 'melee' && foe) return [x.d, place(s, 0.05, lane[key] + 0.2 * ((lane[other] ?? lane[key]) - lane[key]))]
    if (p.step === 'rout') return [x.d, report.winner === s ? place(s, 0.02 + deep[key], lane[key]) : place(s, Math.min(0.44, line + 0.16), lane[key])]
    return [x.d, place(s, line, lane[key])] }))]))) }
