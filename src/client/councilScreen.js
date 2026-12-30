// client/councilScreen.js — the matters before the Council and the Assemblies (ui__kb, Polity > Council): one row per Question, petition or law, with its state, who cares about it, and whether it is the Empire's or a Region's. Derived only, no DOM.
import { parseCellKey } from '../kernel/ids.js'
import { assemblyOf, debateLength, questionScope } from '../modules/administration/step.js'
import { voteOn } from '../modules/administration/assembly.js'
import { actsOf, debateAct, isPersuasion } from '../modules/administration/decision.js'
import { hasAssembly, seatDomains } from '../modules/polity/say.js'
import { issueStates } from './debateScreen.js'
import { ownCells, sayFacts } from './lawBook.js'

const sum = a => a.reduce((s, x) => s + x, 0), pct = x => `${Math.round(x * 100)}%`, turnsText = n => (n <= 1 ? 'ends this turn' : `${n} turns left`)
const isLawKey = key => key.split('|')[1] === 'law'

/** The people behind a matter as Nation and Estate, the most numerous first: [{nation, estate, population, regions, yes, no}]; `yes` and `no` = people for and against, where there is something to vote on. */
export function groupsOf(ctx, keys, voters = null) {
  const by = new Map(), says = new Map((voters ?? []).map(v => [v.cell, v.yes]))
  for (const k of keys) { const c = ctx.state.polity.cells[k]; if (!(c?.population > 0)) continue
    const { nation, estate, region } = parseCellKey(k), id = `${nation}|${estate}`, g = by.get(id) ?? { nation, estate, population: 0, regions: new Set(), yes: 0, no: 0 }
    g.population += c.population; g.regions.add(region); if (says.has(k)) g[says.get(k) ? 'yes' : 'no'] += c.population; by.set(id, g) }
  return [...by.values()].map(g => ({ ...g, regions: [...g.regions].sort() })).sort((a, b) => b.population - a.population || (a.nation + a.estate < b.nation + b.estate ? -1 : 1)) }

/** What stands before the bodies of a Country: {empire: {exists, seats, rows}, region: {exists: [Region], seats, rows}}; `seats` = people with a seat there.
 *  Row: {key, need, law, petition, state: 'debate' | 'passed' | 'lapsed' | 'decided' | 'waiting', why, share, needed, scope: {kind: 'empire' | 'region', regions}, groups, order}. Open debates come first, then what was decided, then what waits. */
export function councilScreen(client, country) {
  const ctx = client.viewCtx(), P = ctx.state.polity, turn = ctx.state.meta.turn, states = issueStates(client, country), waiting = new Set((ctx.state.admin?.answers ?? []).map(a => a.id)), out = { empire: [], region: [] }
  for (const q of ctx.derive.polity.topics()) { if (q.country !== country) continue
    const d = P.debate?.[q.key] ?? null, bodies = d ? d.assemblies ?? [d.assembly].filter(Boolean) : [], list = bodies.length ? bodies : [assemblyOf(ctx, q, questionScope(ctx, q))], kind = list[0].startsWith('empire') ? 'empire' : 'region', open = !!d?.assembly && !d.decided && !d.expired
    const acts = d?.proposal && !d.proposal.draft ? actsOf(d.proposal).filter(a => !isPersuasion(a)) : [], V = open && acts.length ? voteOn(ctx, d, acts.map(a => debateAct(country, q.key, a))) : null
    const passed = !!d?.decided?.ids?.some(id => waiting.has(id)), left = open ? Math.max(0, d.since + debateLength(ctx, d) - turn) : 0
    const [state, why] = open ? ['debate', turnsText(left)] : passed ? ['passed', 'takes effect when you end the turn'] : d?.decided ? ['decided', 'in force'] : d?.expired ? ['lapsed', 'no majority in time'] : ['waiting', states[q.key]?.why ?? 'not in debate']
    out[kind].push({ key: q.key, need: q.need, law: q.law ?? null, petition: q.tier === 'request', state, why, share: V?.voters.length ? V.share : null, needed: V?.voters.length ? V.need : null, vote: V?.voters.length ? `${pct(V.share)} in favour, ${pct(V.need)} needed` : '',
      scope: { kind, regions: kind === 'region' ? list.map(x => x.slice(7)) : [...new Set(q.cells.map(k => parseCellKey(k).region))].sort() }, groups: groupsOf(ctx, q.cells, V?.voters) }) }
  const ORDER = ['debate', 'passed', 'decided', 'lapsed', 'waiting'], rank = r => ORDER.indexOf(r.state) * 10 + (isLawKey(r.key) ? 0 : r.petition ? 2 : 1), sorted = l => l.sort((a, b) => rank(a) - rank(b) || (a.key < b.key ? -1 : 1))
  const own = Object.keys(P.cells).filter(k => ctx.derive.worldmap.regionOwner(parseCellKey(k).region) === country), regions = [...new Set(own.map(k => parseCellKey(k).region))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).filter(id => hasAssembly(ctx, { kind: 'region', id }))
  const seats = (kind, at) => Math.round(sum(own.filter(k => at(parseCellKey(k).region) && seatDomains(ctx, k, kind)?.length).map(k => P.cells[k].population)))
  return { empire: { exists: hasAssembly(ctx, { kind: 'empire', country }), seats: seats('empire', () => true), rows: sorted(out.empire) }, region: { exists: regions, seats: seats('region', r => regions.includes(r)), rows: sorted(out.region) } } }

/** The choice with which the window "Council and Assemblies" opens from the map: the opposite of what is there now. `facts` = `sayFacts`; the Council is one for the whole Country, whatever Region was clicked. */
export function turnedBody(facts, body, region) {
  if (body === 'Council') return { 'asm.empire': facts.empire ? 'off' : 'on' }
  const r = facts.regions.find(x => x.id === region); return r ? { [`asm.region:${region}`]: r.exists ? 'off' : 'on' } : {} }

/** How much of each province's people hold seats: {[provinceId]: {council, assembly}}, shares from 0 to 1. Nobody sits in a body that does not exist; a province without people is missing. A cell's people are spread over its Region as the Nation is. */
export function seatShares(client, country) {
  const ctx = client.viewCtx(), W = ctx.derive.worldmap, F = sayFacts(client, { country }), exists = new Set(F.regions.filter(r => r.exists).map(r => r.id)), out = {}, by = new Map()
  for (const k of ownCells(ctx, country)) { const r = parseCellKey(k).region; (by.get(r) ?? by.set(r, []).get(r)).push(k) }
  for (const [region, keys] of by) { const provinces = W.regionProvinces(region), sum = Object.fromEntries(provinces.map(p => [p, { all: 0, council: 0, assembly: 0 }]))
    for (const k of keys) { const { nation } = parseCellKey(k), n = ctx.state.polity.cells[k].population, here = provinces.map(p => W.presence(p, nation)), total = here.reduce((a, b) => a + b, 0), sits = { council: F.empire && ctx.derive.polity.right(k, 'CouncilNational') === true, assembly: exists.has(region) && ctx.derive.polity.right(k, 'CouncilRegional') === true }
      provinces.forEach((p, i) => { const x = n * (total ? here[i] / total : 1 / provinces.length); sum[p].all += x; for (const b of ['council', 'assembly']) if (sits[b]) sum[p][b] += x }) }
    for (const p of provinces) if (sum[p].all > 0) out[p] = { council: sum[p].council / sum[p].all, assembly: sum[p].assembly / sum[p].all } }
  return out }
