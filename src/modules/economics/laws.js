// economics/laws.js — the Rights and Duties the economy step applies (economics__kb, Laws in the market; readouts in polity/lawEffects.js): trade abroad, closed trades, skilled work for the state, forced labour, road building.
// `ctx.scratch.law` (Map cell key -> {barred, shut, load, lords, state}) holds only cells such a law touches; without them every hook here leaves the step as it is.
import { parseCellKey } from '../../kernel/ids.js'
import * as D from './derive.js'
import { noteStock } from '../../kernel/books.js'
import { fortsOf } from '../war/forts.js'
import { bonds, passAmounts, regionLoads, taken } from '../polity/standIn.js'
import { closedPools, dutyDelivered, dutyList, poolOfGood, skilledGoods, workPools, workersOf, lawKey } from '../polity/lawEffects.js'
const sum = a => a.reduce((s, x) => s + x, 0)
const cells = ctx => ctx.state.polity.cells, ownerOf = (ctx, k) => ctx.derive.worldmap.regionOwner(parseCellKey(k).region)
const READ = [['rights', 'ForeignTradeAccess'], ['rights', 'SkilledLabourPermissions'], ['duties', 'SkilledLabourDuty'], ['duties', 'Corvee'], ['duties', 'RoadWork']]

/** Start of step 3: what the laws of each Country ask of its cells this turn. */
export function openLaws(ctx) {
  ctx.scratch.law = null; ctx.scratch.abroad = null
  const L = ctx.state.polity.law ?? {}, some = new Set(Object.keys(L).filter(c => READ.some(([kind, id]) => L[c]?.[kind]?.[id]?.length))); if (!some.size) return
  const law = new Map(), P = ctx.derive.polity, loads = new Map(), loadOf = k => { const { region } = parseCellKey(k); let m = loads.get(region); if (!m) loads.set(region, m = regionLoads(ctx, region)); return m.get(k) ?? null }
  for (const k of Object.keys(cells(ctx))) { if (!some.has(ownerOf(ctx, k))) continue
    const x = { barred: P.right(k, 'ForeignTradeAccess') === false, shut: closedPools(ctx, k), load: loadOf(k), lords: [], state: dutyDelivered(ctx, k, 'SkilledLabourDuty') }
    if (x.load?.corvee > 0) x.lords = D.regionCells(ctx, parseCellKey(k).region).filter(o => o !== k && cells(ctx)[o].population > 0 && P.right(o, 'LocalJurisdiction') === true)
    if (x.barred || x.shut || x.load || x.state) law.set(k, x) }
  if (law.size) ctx.scratch.law = law
  if ([...law.values()].some(x => x.barred)) ctx.scratch.abroad = { out: {}, in: {}, share: {}, home: null } }
const note = (ctx, k, what, value) => { const T = ctx.state.economy.lastTrade; if (T && value > 0) { const r = ((T.duty ??= {})[k] ??= {}); r[what] = (r[what] ?? 0) + value } }      // for the UI: what each Duty took last turn, at base value

// ---- Skilled work for the state and forced labour
/** Before anything is sold: the state's share of the goods it asks for goes into the Government's stock, unpaid. */
export function stateWork(ctx) {
  const goods = ctx.ruleset.goods, skilled = skilledGoods(ctx.ruleset), S = ctx._stocks, shares = passedState(ctx, skilled)
  for (const [k, x] of ctx.scratch.law ?? []) { const made = ctx.scratch.prod[k], g = ctx.state.admin.governments[ownerOf(ctx, k)]; const share = shares.get(k) ?? x.state; if (!(share > 0) || !made || !g) continue
    const z = S.zi.get(D.cellZone(ctx, k)), asked = dutyList(ctx, k, 'SkilledLabourDuty'); let worth = 0
    for (const good of skilled) { if (!(made[good] > 0) || (asked && !asked.has(good))) continue
      const got = S.take(z, S.gi.get(good), made[good] * share); if (!(got > 0)) continue
      made[good] -= got; (g.inventory ??= {})[good] = (g.inventory[good] ?? 0) + got; noteStock(g, good, got); worth += got * goods[good].baseValue }
    const rec = ctx.scratch.income?.[k]; if (rec) rec.requisition += worth
    note(ctx, k, 'state', worth) } }
/** The shares after the holders of local courts have passed their skilled work on (by worth at base value): Map(cell key -> share) of the cells that change. */
function passedState(ctx, skilled) {
  const out = new Map(), by = new Map(); for (const [k, x] of ctx.scratch.law ?? []) if (x.state > 0) { const { region } = parseCellKey(k); if (bonds(ctx, region)) by.set(region, [...(by.get(region) ?? []), k]) }
  for (const [region, keys] of by) { const worth = Object.fromEntries(keys.map(k => { const asked = dutyList(ctx, k, 'SkilledLabourDuty'), made = ctx.scratch.prod[k] ?? {}; return [k, sum(skilled.filter(g => !asked || asked.has(g)).map(g => (made[g] ?? 0) * ctx.ruleset.goods[g].baseValue))] }))
    for (const [k, q] of passAmounts(ctx, region, keys, k => worth[k] * ctx.scratch.law.get(k).state, k => worth[k]) ?? []) out.set(k, q / worth[k]) }
  return out }
/** What forced hands made is sold like the rest, so no good runs short because of them, but its makers earn nothing: it is the court holders' (by population); without a court, and for work done in a lord's place or on the roads, it only pays for the public works. */
export function forcedWork(ctx) {
  for (const [k, x] of ctx.scratch.law ?? []) { const made = ctx.scratch.prod[k]; if (!x.load || !made) continue
    const { lords } = x, people = sum(lords.map(l => cells(ctx)[l].population)); let court = 0, unpaid = 0
    for (const good of Object.keys(made)) { const t = taken(x.load, poolOfGood(ctx.ruleset.goods[good])), q = made[good], own = lords.length ? q * t.corvee : 0, rest = q * (t.corvee + t.works + t.lent + t.road) - own; if (!(own + rest > 0)) continue
      made[good] = Math.max(0, q - own - rest); court += own * ctx.ruleset.goods[good].baseValue; unpaid += rest * ctx.ruleset.goods[good].baseValue
      if (own > 0) for (const l of lords) { const theirs = (ctx.scratch.prod[l] ??= {}); theirs[good] = (theirs[good] ?? 0) + own * cells(ctx)[l].population / people } }
    note(ctx, k, 'court', court); note(ctx, k, 'unpaid', unpaid) } }
/** End of step 3: forced labour that serves no court restores ruined fortresses of the Region (a third, while there are any) and builds roads and depots; road building builds only roads. */
export function publicWorks(ctx) {
  const by = new Map(), roads = new Map(), W = ctx.derive.worldmap, E = ctx.state.economy, pools = workPools(ctx.ruleset)
  for (const [k, x] of ctx.scratch.law ?? []) { if (!x.load) continue
    const { region } = parseCellKey(k), men = f => sum(pools.map(p => workersOf(ctx, k, p) * f(taken(x.load, p)))), n = men(t => t.works + (x.lords.length ? 0 : t.corvee)), road = men(t => t.road + t.lent); if (!(n + road > 0)) continue
    by.set(region, (by.get(region) ?? 0) + n); roads.set(region, (roads.get(region) ?? 0) + road); note(ctx, k, 'works', n + road) }
  for (const [region, men] of by) { const ps = W.regionProvinces(region), people = sum(D.regionCells(ctx, region).map(k => cells(ctx)[k].population)); if (!ps.length || !(people > 0)) continue
    const inside = new Set(ps), owner = W.regionOwner(region), ruins = Object.values(ctx.state.world.edges ?? {}).flatMap(fortsOf).filter(e => e.reduced && inside.has(e.home) && e.owner === owner); let left = men
    if (ruins.length) { const e = ruins[0], work = men / 3; left -= work; e.repair = (e.repair ?? 0) + work; if (e.repair >= lawKey(ctx, 'law.corvee.fort')) { delete e.reduced; delete e.progress; delete e.repair } }
    for (const p of ps) { E.tradeInfra[p] = Math.min(100, (E.tradeInfra[p] ?? 0) + lawKey(ctx, 'law.corvee.road') * (left + roads.get(region)) / people)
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
