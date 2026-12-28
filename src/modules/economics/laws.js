// economics/laws.js — the Rights and Duties the economy step applies (economics__kb, Laws in the market; readouts in polity/lawEffects.js): trade abroad, closed trades, skilled work for the state, forced labour.
// `ctx.scratch.law` (Map cell key -> {barred, shut, works, court, state}) holds only cells such a law touches; without them every hook here leaves the step as it is.
import { parseCellKey } from '../../kernel/ids.js'
import * as D from './derive.js'
import { closedPools, dutyDelivered, dutyList, freeWorkers, poolOfGood, skilledGoods, lawKey } from '../polity/lawEffects.js'
const sum = a => a.reduce((s, x) => s + x, 0)
const cells = ctx => ctx.state.polity.cells, ownerOf = (ctx, k) => ctx.derive.worldmap.regionOwner(parseCellKey(k).region)
const READ = [['rights', 'ForeignTradeAccess'], ['rights', 'SkilledLabourPermissions'], ['duties', 'SkilledLabourDuty'], ['duties', 'Corvee']]

/** Start of step 3: what the laws of each Country ask of its cells this turn. */
export function openLaws(ctx) {
  ctx.scratch.law = null; ctx.scratch.abroad = null
  const L = ctx.state.polity.law ?? {}, some = new Set(Object.keys(L).filter(c => READ.some(([kind, id]) => L[c]?.[kind]?.[id]?.length))); if (!some.size) return
  const law = new Map(), P = ctx.derive.polity
  for (const k of Object.keys(cells(ctx))) { if (!some.has(ownerOf(ctx, k))) continue
    const x = { barred: P.right(k, 'ForeignTradeAccess') === false, shut: closedPools(ctx, k), works: 0, court: null, state: dutyDelivered(ctx, k, 'SkilledLabourDuty') }, corvee = dutyDelivered(ctx, k, 'Corvee')
    if (corvee > 0) { const lords = D.regionCells(ctx, parseCellKey(k).region).filter(o => o !== k && cells(ctx)[o].population > 0 && P.right(o, 'LocalJurisdiction') === true)
      if (lords.length) x.court = { share: corvee, lords }; else x.works = corvee }
    if (x.barred || x.shut || x.works || x.court || x.state) law.set(k, x) }
  if (law.size) ctx.scratch.law = law
  if ([...law.values()].some(x => x.barred)) ctx.scratch.abroad = { out: {}, in: {}, share: {}, home: null } }
const note = (ctx, k, what, value) => { const T = ctx.state.economy.lastTrade; if (T && value > 0) { const r = ((T.duty ??= {})[k] ??= {}); r[what] = (r[what] ?? 0) + value } }      // for the UI: what each Duty took last turn, at base value

// ---- Skilled work for the state and forced labour
/** Before anything is sold: the state's share of the goods it asks for goes into the Government's stock, unpaid. */
export function stateWork(ctx) {
  const goods = ctx.ruleset.goods, skilled = skilledGoods(ctx.ruleset), S = ctx._stocks
  for (const [k, x] of ctx.scratch.law ?? []) { const made = ctx.scratch.prod[k], g = ctx.state.admin.governments[ownerOf(ctx, k)]; if (!(x.state > 0) || !made || !g) continue
    const z = S.zi.get(D.cellZone(ctx, k)), asked = dutyList(ctx, k, 'SkilledLabourDuty'); let worth = 0
    for (const good of skilled) { if (!(made[good] > 0) || (asked && !asked.has(good))) continue
      const got = S.take(z, S.gi.get(good), made[good] * x.state); if (!(got > 0)) continue
      made[good] -= got; (g.inventory ??= {})[good] = (g.inventory[good] ?? 0) + got; worth += got * goods[good].baseValue }
    const rec = ctx.scratch.income?.[k]; if (rec) rec.requisition += worth
    note(ctx, k, 'state', worth) } }
/** What forced hands made is sold like the rest, so no good runs short because of them, but its makers earn nothing: it is the court holders' (by population), and without a court it only pays for the public works. */
export function forcedWork(ctx) {
  for (const [k, x] of ctx.scratch.law ?? []) { const made = ctx.scratch.prod[k], share = x.court?.share ?? x.works; if (!(share > 0) || !made) continue
    const lords = x.court?.lords ?? [], people = sum(lords.map(l => cells(ctx)[l].population)), pools = dutyList(ctx, k, 'Corvee'); let worth = 0
    for (const good of Object.keys(made)) { const q = made[good] * share; if (!(q > 0) || (pools && !pools.has(poolOfGood(ctx.ruleset.goods[good])))) continue
      made[good] -= q; worth += q * ctx.ruleset.goods[good].baseValue
      for (const l of lords) { const own = (ctx.scratch.prod[l] ??= {}); own[good] = (own[good] ?? 0) + q * cells(ctx)[l].population / people } }
    note(ctx, k, x.court ? 'court' : 'unpaid', worth) } }
/** End of step 3: where nobody holds a court, forced labour restores ruined fortresses of the Region (a third, while there are any) and builds roads and depots. */
export function publicWorks(ctx) {
  const by = new Map(), W = ctx.derive.worldmap, E = ctx.state.economy
  for (const [k, x] of ctx.scratch.law ?? []) { if (!(x.works > 0)) continue
    const { region } = parseCellKey(k), n = freeWorkers(ctx, k, dutyList(ctx, k, 'Corvee')) * x.works; if (!(n > 0)) continue
    by.set(region, (by.get(region) ?? 0) + n); note(ctx, k, 'works', n) }
  for (const [region, men] of by) { const ps = W.regionProvinces(region), people = sum(D.regionCells(ctx, region).map(k => cells(ctx)[k].population)); if (!ps.length || !(people > 0)) continue
    const inside = new Set(ps), owner = W.regionOwner(region), ruins = Object.values(ctx.state.world.edges ?? {}).filter(e => e.fortress && e.reduced && inside.has(e.home) && e.owner === owner); let left = men
    if (ruins.length) { const e = ruins[0], work = men / 3; left -= work; e.repair = (e.repair ?? 0) + work; if (e.repair >= lawKey(ctx, 'law.corvee.fort')) { delete e.reduced; delete e.progress; delete e.repair } }
    for (const p of ps) { E.tradeInfra[p] = Math.min(100, (E.tradeInfra[p] ?? 0) + lawKey(ctx, 'law.corvee.road') * left / people)
      const w = (E.warehouses[p] ??= { capacity: null, stock: {} }); w.private = (w.private ?? 0) + lawKey(ctx, 'law.corvee.depot') * left / ps.length } } }      // depots of forced labour wear out like private granaries and cost the Ledger nothing

// ---- Trade abroad
/** The share of a Country's surplus of a good that may cross its border: what cells barred from foreign trade made stays, by their part in the Country's output of the good (in its people when it makes none).
 *  Country-wide, so goods can not slip out through a zone that only passes them on. */
export function exportable(ctx, country, good) {
  const A = ctx.scratch.abroad; if (!A) return 1
  if (!A.share[country]) { const all = {}, shut = {}, add = (g, q, barred) => { all[g] = (all[g] ?? 0) + q; if (barred) shut[g] = (shut[g] ?? 0) + q }
    for (const [k, c] of Object.entries(cells(ctx))) { if (ownerOf(ctx, k) !== country) continue
      const barred = !!ctx.scratch.law.get(k)?.barred, made = ctx.scratch.prod[k]; add('#people', c.population, barred); for (const g in made) add(g, made[g], barred) }
    A.share[country] = Object.fromEntries(Object.keys(all).filter(g => all[g] > 0).map(g => [g, 1 - (shut[g] ?? 0) / all[g]])) }
  return A.share[country][good] ?? A.share[country]['#people'] ?? 1 }
/** Books goods that crossed a border between two zones. */
export function noteForeign(ctx, from, to, good, q) { const A = ctx.scratch.abroad; if (!A) return
  for (const [m, z] of [[A.out, from], [A.in, to]]) { const r = (m[z] ??= {}); r[good] = (r[good] ?? 0) + q } }
/** `at(zone, good, more)` = the price if `more` of the good had stayed: what cells barred from foreign trade sell at. */
export function homePrices(ctx, S, at) { const A = ctx.scratch.abroad; if (!A) return
  A.home = {}; for (const [z, gs] of Object.entries(A.out)) { A.home[z] = {}; for (const [g, q] of Object.entries(gs)) A.home[z][g] = at(S.zi.get(z), S.gi.get(g), q) } }
/** What a cell gets for a unit of a good it sells: the zone's price, without the gain from exports when it may not trade abroad. */
export function sellPrice(ctx, key, good, zone) {
  const price = ctx.scratch.price(good, zone), home = ctx.scratch.abroad?.home?.[zone]?.[good]
  return home !== undefined && ctx.scratch.law.get(key)?.barred ? Math.min(price, home) : price }
/** How far each buyer's ask is filled when some may not buy foreign goods: they share only what was made at home. Null when it makes no difference. `kept` = the armies' claim, left in store. */
export function splitImports(ctx, zone, good, wants, asks, stock, kept) {
  const A = ctx.scratch?.abroad, foreign = Math.min(stock, A?.in[zone]?.[good] ?? 0); if (!(foreign > 0)) return null
  const barred = wants.map(w => !!ctx.scratch.law.get(w.k)?.barred), ofBarred = sum(asks.filter((q, i) => barred[i])), ofOthers = sum(asks) - ofBarred
  const even = Math.min(1, stock / (ofBarred + ofOthers + kept)), low = ofBarred > 0 ? Math.min(even, (stock - foreign) / ofBarred) : 0, rest = stock - ofBarred * low, high = ofOthers > 0 ? Math.min(1, rest / (ofOthers + kept)) : 0
  A.in[zone][good] = rest > 0 ? foreign * (1 - ofOthers * high / rest) : 0
  wants.forEach((w, i) => { if (barred[i] && low < 1 - 1e-9 && low < even - 1e-9) w.why = 'foreign' })
  return i => (barred[i] ? low : high) }
