// polity/standIn.js — Corvee pairs, suzerains and their serfs (internal_politics__kb, Corvée pairs; designer, 2026-12-30), and the Duties suzerains make their serfs fulfil (Duties passed on; designer, 2026-12-28).
// The law on forced labour names whom it is owed to (`suzerain` on the entry: an estate, a list of estates and 'state', or null = the state alone). Lookup: `suzerainsOf(ctx, serf)`, `serfsOf(ctx, suzerain)`, `serfShare(ctx, suzerain, serf)`.
// A suzerain passes a Duty on to those of its serfs that carry the same Duty, up to Corvee x that Duty of what they have.
// Goods and men come on top of the others' own Duty, never above all they have; work comes out of the forced labour they owe the suzerain anyway.
// The Government gets the same amount; only who gives it changes. Without a pair or a common Duty nothing here does anything.
import { parseCellKey } from '../../kernel/ids.js'
import { once } from '../../kernel/still.js'
import { cellsCovered, estateParts, resolveEntry } from '../../kernel/scope.js'
import { scopeCtx } from '../administration/module.js'
import { regionCells } from '../economics/derive.js'
import { dutyDelivered, dutySize, dutyList, workPools, workersOf } from './lawEffects.js'
const sum = a => a.reduce((s, x) => s + x, 0)

/** The living cells of the Region of `key` whom it owes forced labour under a law that names `suzerain`: that estate, those of its own Nation if there are any. A cell of that estate is nobody's serf. */
export function lordsOf(ctx, key, suzerain) {
  const me = parseCellKey(key), is = k => estateParts(parseCellKey(k).estate).includes(suzerain); if (!suzerain || is(key)) return []
  const all = regionCells(ctx, me.region).filter(k => ctx.state.polity.cells[k].population > 0 && is(k)), kin = all.filter(k => parseCellKey(k).nation === me.nation); return kin.length ? kin : all }
/** The state as a suzerain: its part of the work goes into roads, depots and fortresses. */
export const STATE = 'state'
/** The suzerains a law names, as a list: estates and `STATE`; [] = nobody, which is the state alone. */
export const namedLords = suzerain => (Array.isArray(suzerain) ? suzerain : suzerain ? [suzerain] : [])
/** One spelling for the same choice: null = the state alone, one estate = its id, else a sorted list. */
export const lordsNamed = list => { const l = [...new Set(namedLords(list))].sort(); return !l.length || (l.length === 1 && l[0] === STATE) ? null : l.length === 1 ? l[0] : l }
/** How much each suzerain counts when several share a cell's work (designer 2026-12-30: by relative political Weight; THE place to change the split). An estate: the Weight of its suzerains in the Region.
 *  The state (proposed): the Weight of all people of the Region x how firmly its Control holds them. */
const lordWeight = (ctx, region, lords) => sum(lords.map(l => ctx.derive.polity.weight(l)))
const stateWeight = (ctx, region) => once(ctx, `stateWeight:${region}`, () => sum(regionCells(ctx, region).filter(k => ctx.state.polity.cells[k].population > 0).map(k => ctx.derive.polity.weight(k) * ctx.derive.polity.compliance(k).involuntary)))
/** Who gets which part of a cell's forced labour under a law naming `suzerain`: {parts: [{estate, lords: [cell key], share}], state}, together 1. An estate that is not there is passed over; when none is, all is the state's. */
export function lordShares(ctx, key, suzerain) {
  const named = namedLords(suzerain), seen = new Set(), parts = []
  for (const estate of named) { if (estate === STATE) continue; const lords = lordsOf(ctx, key, estate).filter(k => !seen.has(k)); if (lords.length) { for (const k of lords) seen.add(k); parts.push({ estate, lords, share: 1 }) } }
  if (!parts.length) return { parts, state: 1 }
  const withState = named.includes(STATE); if (parts.length === 1 && !withState) return { parts, state: 0 }
  const { region } = parseCellKey(key), w = parts.map(p => lordWeight(ctx, region, p.lords)), crown = withState ? stateWeight(ctx, region) : 0, all = sum(w) + crown, n = parts.length + (withState ? 1 : 0)
  return { parts: parts.map((p, i) => ({ ...p, share: all > 0 ? w[i] / all : 1 / n })), state: all > 0 ? crown / all : withState ? 1 / n : 0 } }
/** The pairs of a Region, or null: {pairs: [{lords: [cell key], serfs: Map(cell key -> the part of its labour it owes them), shares: Map(cell key -> their share of its forced labour, 0..1), hands: the serfs who can be made to fulfil a Duty}], lords: Set of all suzerains}.
 *  One pair for each suzerain estate; a serf stands in several where its law names several. Who has serfs of his own is not made to fulfil the Duties of others: what is passed on goes one step only. */
export function bonds(ctx, region) {
  const country = ctx.derive.worldmap?.regionOwner?.(region), law = ctx.state.polity?.law?.[country]?.duties?.Corvee; if (!law?.some(e => e.suzerain) || !ctx.derive.polity?.duty) return null
  return once(ctx, `bonds:${region}`, () => { const sc = scopeCtx(ctx, country), by = new Map()
    for (const k of regionCells(ctx, region)) { if (!(ctx.state.polity.cells[k].population > 0)) continue
      const size = dutySize(ctx, k, 'Corvee'); if (!(size > 0)) continue
      for (const { lords, share } of lordShares(ctx, k, resolveEntry(law, k, sc)?.suzerain).parts) { if (!(share > 0)) continue
        const id = lords.join(); if (!by.has(id)) by.set(id, { lords, serfs: new Map(), shares: new Map() }); by.get(id).serfs.set(k, size * share); by.get(id).shares.set(k, share) } }
    if (!by.size) return false
    const lords = new Set([...by.values()].flatMap(p => p.lords)); return { lords, pairs: [...by.values()].map(p => ({ ...p, hands: new Map([...p.serfs].filter(([k]) => !lords.has(k))) })) } }) || null }
const pairsOf = (ctx, key) => bonds(ctx, parseCellKey(key).region)?.pairs ?? []
/** The cells a serf owes its forced labour to ([] = nobody but the state). */
export const suzerainsOf = (ctx, key) => pairsOf(ctx, key).filter(p => p.serfs.has(key)).flatMap(p => p.lords)
/** The cells that owe forced labour to `key`, all in its Region. */
export const serfsOf = (ctx, key) => [...new Set(pairsOf(ctx, key).filter(p => p.lords.includes(key)).flatMap(p => [...p.serfs.keys()]))]
/** The share (0..1) of the forced labour of `serf` that belongs to the suzerain cell `lord`: that of its estate, by population among its cells. */
export const serfShare = (ctx, lord, serf) => sum(pairsOf(ctx, serf).filter(p => p.shares.has(serf) && p.lords.includes(lord)).map(p => p.shares.get(serf) * partOf(ctx, p.lords, [lord])))
/** Does the state have a share in the forced labour of a cell? */
export const owesState = (ctx, key) => dutySize(ctx, key, 'Corvee') > 0 && 1 - sum(pairsOf(ctx, key).map(p => p.shares.get(key) ?? 0)) > 1e-9
/** The part (0..1) of the people of the cells `all` who live in the cells `some`. */
export const partOf = (ctx, all, some) => { const n = ks => sum(ks.map(k => ctx.state.polity.cells[k].population)); return n(some) / (n(all) || 1) }
/** The suzerains a new law for `scope` keeps when it does not name any: those of the law it replaces, else the ones most of the people it covers have now. */
export function standingSuzerain(ctx, country, scope) {
  const law = ctx.state.polity.law[country]?.duties?.Corvee ?? [], at = JSON.stringify(scope), own = law.find(e => JSON.stringify(e.scope) === at); if (own) return lordsNamed(own.suzerain)
  const sc = scopeCtx(ctx, country), n = {}; for (const k of cellsCovered(scope, sc)) { const s = lordsNamed(resolveEntry(law, k, sc)?.suzerain); if (s) { const id = JSON.stringify(s); n[id] = (n[id] ?? 0) + ctx.state.polity.cells[k].population } }
  return JSON.parse(Object.keys(n).sort((a, b) => n[b] - n[a] || (a < b ? -1 : 1))[0] ?? 'null') }
/** Moves what the lords owe to the serfs, as far as these have room; everybody in proportion. `owed`, `room` = Map(cell key -> amount). Returns {kept: the part (0..1) the lords still give themselves, used: the part of the room that is taken, moved}. */
export function passOn(owed, room) {
  const due = sum([...owed.values()]), free = sum([...room.values()]), moved = Math.min(due, free); return moved > 0 ? { kept: 1 - moved / due, used: moved / free, moved } : { kept: 1, used: 0, moved: 0 } }
/** The same for a Duty taken as amounts per cell (goods, worth, blame). `owes(key)` = what a cell owes itself, `has(key)` = all it could give. Returns Map(cell key -> new amount) of the cells that change, or null. */
export function passAmounts(ctx, region, keys, owes, has) {
  const B = bonds(ctx, region); if (!B) return null
  const at = new Set(keys), left = new Map([...B.lords].filter(k => at.has(k)).map(k => [k, owes(k)]).filter(([, q]) => q > 0)), out = new Map()
  for (const { lords, hands } of B.pairs) {
    const owed = new Map(lords.filter(k => left.get(k) > 0).map(k => [k, left.get(k)])); if (!owed.size) continue
    const room = new Map([...hands].filter(([k]) => at.has(k)).map(([k, c]) => [k, Math.max(0, Math.min(c * owes(k), has(k) - (out.get(k) ?? owes(k))))]).filter(([, q]) => q > 0)), { kept, used, moved } = passOn(owed, room); if (!(moved > 0)) continue
    for (const [k, q] of owed) { left.set(k, q * kept); out.set(k, q * kept) }
    for (const [k, q] of room) out.set(k, (out.get(k) ?? owes(k)) + q * used) }
  return out.size ? out : null }

// ---- Work: forced labour and road building
/** What is taken of a cell's work: {corvee: forced labour for its suzerain or the country, works / lent: the part of its forced labour a lord uses for his own forced labour / his road building, pools: the pools forced labour names (null = all), road: its own road building, owed: the part of `corvee` that each group of suzerains earns from, [{lords, part}]; the rest is the state's}. */
const ownLoad = (ctx, k) => ({ corvee: dutyDelivered(ctx, k, 'Corvee'), works: 0, lent: 0, pools: dutyList(ctx, k, 'Corvee'), road: dutyDelivered(ctx, k, 'RoadWork'), owed: [] })
/** The shares of one pool's work: never more than all of it, forced labour first. */
export function taken(L, pool) {
  const named = !L.pools || L.pools.has(pool), corvee = named ? L.corvee : 0, works = named ? L.works : 0, lent = named ? L.lent : 0; return { corvee, works, lent, road: Math.min(L.road, Math.max(0, 1 - corvee - works - lent)) } }
/** The loads of all cells of a Region that owe forced labour or road building: Map(cell key -> load), after the lords have passed on theirs. The work a lord uses comes out of the forced labour he would have, so nobody works more:
 *  the limit is forced labour x the Duty, and what the lord uses earns him nothing. */
export function regionLoads(ctx, region) {
  return once(ctx, `loads:${region}`, () => {
    const L = new Map(regionCells(ctx, region).map(k => [k, ownLoad(ctx, k)]).filter(([, l]) => l.corvee > 0 || l.road > 0)), B = L.size ? bonds(ctx, region) : null; if (!B) return L
    const pools = workPools(ctx.ruleset), men = (k, f) => sum(pools.map(p => workersOf(ctx, k, p) * f(taken(L.get(k), p)))), named = new Map([...L].map(([k, l]) => [k, sum(pools.filter(p => !l.pools || l.pools.has(p)).map(p => workersOf(ctx, k, p)))]))
    const asked = new Map([...L].map(([k, l]) => [k, { Corvee: l.corvee, RoadWork: l.road }])), due = B.pairs.map(p => new Map([...p.shares].filter(([k]) => L.has(k)).map(([k, share]) => { const o = { lords: p.lords, part: L.get(k).corvee * share }; L.get(k).owed.push(o); return [k, o] })))
    for (const [i, pair] of B.pairs.entries()) { const lords = pair.lords.filter(k => L.has(k)), serfs = [...pair.hands].filter(([k]) => L.has(k)); if (!lords.length || !serfs.length) continue
      for (const [id, own, used] of [['Corvee', 'corvee', 'works'], ['RoadWork', 'road', 'lent']]) {
        const part = ([k, c]) => Math.min(c * asked.get(k)[id], due[i].get(k).part), most = new Map(serfs.map(x => [x[0], part(x)]))
        const pass = passOn(new Map(lords.map(k => [k, men(k, t => t[own])])), new Map(serfs.map(([k]) => [k, named.get(k) * most.get(k)]))); if (!(pass.moved > 0)) continue
        for (const k of lords) { L.get(k)[own] *= pass.kept; if (own === 'corvee') for (const o of L.get(k).owed) o.part *= pass.kept }
        for (const [k] of serfs) { const q = most.get(k) * pass.used; L.get(k)[used] += q; L.get(k).corvee -= q; due[i].get(k).part -= q } } }
    return L }) }
/** The part of a cell's work that forced labour and road building take, by Duty (0..1 of all its free workers). */
export function workTaken(ctx, key) {
  const none = { Corvee: 0, RoadWork: 0 }; if (!(dutySize(ctx, key, 'Corvee') > 0) && !(dutySize(ctx, key, 'RoadWork') > 0)) return none
  // only suzerains work less than they owe: what the others do in their place is part of their own forced labour
  const l = bonds(ctx, parseCellKey(key).region)?.lords.has(key) ? regionLoads(ctx, parseCellKey(key).region).get(key) : ownLoad(ctx, key); if (l && !l.pools && !(l.road > 0)) return { ...none, Corvee: l.corvee + l.works + l.lent }
  const pools = workPools(ctx.ruleset), all = sum(pools.map(p => workersOf(ctx, key, p))); if (!l || !(all > 0)) return none
  const part = f => sum(pools.map(p => workersOf(ctx, key, p) * f(taken(l, p)))) / all; return { Corvee: part(t => t.corvee + t.works + t.lent), RoadWork: part(t => t.road) } }
