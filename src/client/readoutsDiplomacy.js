// client/readoutsDiplomacy.js — the Negotiation Session as a UI query (UI Rule 4: derived readouts only). Merged into the query table by EngineClient. WRITTEN, NOT YET RUN.
import { negKey } from '../modules/diplomacy/negotiation.js'
import { treatiesOf, partiesOf, isCountry } from '../modules/diplomacy/common.js'
import { reputation, allianceBonus, bestCBRank } from '../modules/diplomacy/readouts.js'
import { alignment, governmentStanding, opinion, sympathy, cellsOf } from '../modules/countries/standing.js'
import { beliefPct, AXES } from './foreignActs.js'
import { DEED, SUSPICION, isNeutrality } from './termWords.js'
import { goodsReadouts, demandByRegion, pickRegions } from './readoutsGoods.js'
import { parseCellKey } from '../kernel/ids.js'
import { still } from '../kernel/still.js'
import { steady } from '../modules/economics/derive.js'
import { tradeBetween, wealthIncome } from '../modules/economics/agreement.js'
import { regard, rivalKey, suspicionParts } from '../modules/diplomacy/rivalry.js'
/** The state of affairs between two Countries, the first that applies (ui__kb, Workspace Specs, Countries); null = nothing. */
export function relationState(ctx, me, x) {
  const ts = treatiesOf(ctx).filter(t => partiesOf(t).includes(me) && partiesOf(t).includes(x)), low = Math.min(regard(ctx, me, x), regard(ctx, x, me)), has = f => ts.some(f)
  if (ctx.state.war.wars.some(w => !w.ended && [w.a, w.b].includes(me) && [w.a, w.b].includes(x))) return 'war'
  if (has(t => t.kind === 'Dependency' && t.overlord === x)) return 'overlord'
  if (has(t => t.kind === 'Dependency' && t.overlord === me)) return 'dependency'
  if (has(t => t.kind === 'Confederation')) return 'confederation'
  if (has(t => t.kind === 'Alliance' && !isNeutrality(t))) return 'alliance'
  if (has(isNeutrality)) return 'military'
  if (low <= rivalKey(ctx, 'rival.at') || has(t => t.kind === 'Sanction' && [t.target].some(c => c === me || c === x))) return 'rivalry'
  if (has(t => t.kind === 'Cooperation' || t.kind === 'MilitaryAccess')) return 'cooperation'
  return low <= rivalKey(ctx, 'rival.waryAt') || bestCBRank(ctx, me, x) || bestCBRank(ctx, x, me) ? 'wary' : null }
const r2 = x => Math.round(x * 100) / 100
export const diplomacyReadouts = {
  /** {id: state} for every other Country. */
  relationStates(client, ctx, { country }) { return Object.fromEntries(Object.keys(ctx.state.countries).filter(c => c !== country && isCountry(ctx, c)).map(c => [c, relationState(ctx, country, c)])) },
  /** Last turn's trade of `country` with `other`, good by good. `out`: what it sold there, `sold` = what that brought its people, `share` of its supply (made at home + bought abroad); `in`: what it bought there, `share` of its demand.
   *  `ours` / `theirs`: the tariff rates either side charged on it, external and by local courts, `gain`: what ours brought (`localGain` of it to our cells with a local court). Amounts inside a shared trade zone are worked out, not recorded (`tradeRoutes`). */
  tradeWith(client, ctx, { country, other }) {
    const { recorded, external } = goodsReadouts.tradeRoutes(client, ctx, { country }), routes = external.flatMap(r => [r, r.back]).filter(Boolean), T = ctx.state.economy.lastTrade, { picked } = pickRegions(ctx, country), total = (m, g) => [...picked].reduce((s, r) => s + (m[r]?.[g] ?? 0), 0)
    const need = demandByRegion(ctx), made = {}; for (const rs of Object.values(T?.supply ?? {})) for (const [r, gs] of Object.entries(rs)) if (picked.has(r)) for (const [g, q] of Object.entries(gs)) made[g] = (made[g] ?? 0) + q
    const bought = {}; for (const r of routes) if (r.to === country) bought[r.good] = (bought[r.good] ?? 0) + r.qty
    const part = (x, all) => (all > 0 ? Math.min(1, x / all) : null), byValue = (a, b) => b.value - a.value, mineLocal = r => Object.entries(r.local.to).reduce((s, [k, x]) => s + (ctx.derive.worldmap.regionOwner(parseCellKey(k).region) === country ? x : 0), 0)
    const out = routes.filter(r => r.from === country && r.to === other).map(r => ({ good: r.good, qty: r.qty, value: r.value, sold: r.value, ours: r.export.rate + mineLocal(r) / (r.value || 1), theirs: r.import.rate + Math.max(0, r.local.paid - mineLocal(r)) / (r.value || 1), gain: r.export.paid + mineLocal(r), localGain: mineLocal(r), share: part(r.qty, (made[r.good] ?? 0) + (bought[r.good] ?? 0)) })).sort(byValue)
    const into = routes.filter(r => r.from === other && r.to === country).map(r => ({ good: r.good, qty: r.qty, value: r.value, ours: r.import.rate + mineLocal(r) / (r.value || 1), theirs: r.export.rate + Math.max(0, r.local.paid - mineLocal(r)) / (r.value || 1), gain: r.import.paid + mineLocal(r), localGain: mineLocal(r), share: part(r.qty, total(need, r.good)) })).sort(byValue)
    const sum = (l, k) => l.reduce((s, r) => s + r[k], 0); return { recorded, out, in: into, totals: { sold: sum(out, 'sold'), spent: sum(into, 'value'), tariffs: sum(out, 'gain') + sum(into, 'gain') } } },
  /** What the people of `country` sold to (`out`) and bought from (`in`) every other Country last turn, in Wealth, and their `income`. */
  partnerTrade(client, ctx, { country }) { return still(ctx, () => steady(ctx, () => ({ recorded: !!ctx.state.economy.lastTrade, income: wealthIncome(ctx, country), by: Object.fromEntries(Object.keys(ctx.state.countries).filter(c => c !== country && isCountry(ctx, c)).map(c => [c, tradeBetween(ctx, country, c)])) }))) },
  /** Why `observer` thinks of `country` as it does. `conduct`: what it remembers of its acts (the belief, -100% to 100%); `feelings`: what its people and its Government feel (`opinion`), which weighs on every treaty it is offered. */
  opinionBreakdown(client, ctx, { observer, country }) {
    const st = ctx.state.diplomacy.leverage[`${observer}>${country}`] ?? { baseline: 0, mods: [] }, bonus = allianceBonus(ctx, observer, country), D = ctx.state.diplomacy, some = l => l.filter(r => Math.abs(r.value) > 5e-4)
    const conduct = some([{ label: 'Long-standing relations', value: st.baseline ?? 0 }, { label: 'Allied with you', value: bonus }, ...suspicionParts(ctx, observer, country).map(x => ({ label: SUSPICION[x.reason], value: x.value })), ...st.mods.map(m => ({ label: DEED[m.reason] ?? m.reason ?? m.id, turn: m.turn, value: m.value }))]).sort((x, y) => Math.abs(y.value) - Math.abs(x.value))
    const keys = cellsOf(ctx, observer), weight = keys.map(k => ctx.derive.polity.weight(k)), all = weight.reduce((s, x) => s + x, 0) || 1, kin = {}
    keys.forEach((k, i) => { const n = ctx.state.polity.cells[k].nation; kin[n] = (kin[n] ?? 0) + weight[i] / all * sympathy(ctx, n, country) })
    const ties = Object.values(kin).reduce((s, x) => s + x, 0), people = governmentStanding(ctx, observer, country), record = ctx.derive.polity.actionRecord(country) ?? {}, am = ctx.derive.polity.amalgam?.(observer) ?? {}, share = ctx.ruleset.tuning?.['standing.portrait']?.value ?? 0.5
    const axes = Object.entries(record).map(([ax, r]) => { const o = r / (1 + Math.abs(r)), a = AXES.find(x => x.id === ax); return { label: `Its government on your ${(o >= 0 ? a?.hi : a?.lo) ?? ax}`, value: share * alignment(ctx, { [ax]: am[ax] ?? 0 }, { [ax]: o }) } })
    const total = opinion(ctx, observer, country), goodwill = D.goodwill?.[`${observer}>${country}`] ?? 0, known = people + axes.reduce((s, x) => s + x.value, 0) + goodwill
    const feelings = some([...Object.entries(kin).sort((x, y) => Math.abs(y[1]) - Math.abs(x[1])).slice(0, 4).map(([n, value]) => ({ label: `Ties of its ${n} to you`, value })), { label: 'Ties of its other nations', value: ties - Object.values(kin).sort((x, y) => Math.abs(y) - Math.abs(x)).slice(0, 4).reduce((s, x) => s + x, 0) },
      { label: 'Its people on what you do', value: people - ties }, ...axes, { label: 'Goodwill you paid for, less tariff quarrels', value: goodwill }, { label: 'Other', value: total - known }])
    const value = regard(ctx, observer, country); return { observer, country, belief: value, pct: beliefPct(value), conduct, feelings, feelingsTotal: total } },
  /** The Country's negotiation sessions, open ones first, newest first: terms (id, by, spec), sign-offs (`accepted` a/b), satisfaction and walk-out of both sides (open sessions), the same as `approval` 0-100 (0 = leaves, 100 = signs), the meter of the OTHER side (exact in alpha, stamp `live`),
   *  and for closed ones the state, who closed it, the reason, the withdrawal mark and the per-term result. `a` is the Country that opened the session. */
  negotiations(client, ctx, { country }) {
    const num = n => parseInt(String(n.id).replace(/\D/g, ''), 10) || 0, pair = o => o && { a: r2(o.a), b: r2(o.b) }, share = (n, k) => Math.round(100 * Math.max(0, Math.min(1, (n.satisfaction[k] - n.walkout[k]) / negKey(ctx, 'neg.walkoutGap'))))
    return ctx.derive.diplomacy.negotiations(country).map(n => ({ ...n, satisfaction: pair(n.satisfaction), walkout: pair(n.walkout), approval: n.satisfaction && { a: share(n, 'a'), b: share(n, 'b') }, meter: n.meter && { ...n.meter, satisfaction: r2(n.meter.satisfaction), walkout: r2(n.meter.walkout) } }))
      .sort((x, y) => (x.state === 'open' ? 0 : 1) - (y.state === 'open' ? 0 : 1) || num(y) - num(x)) },
}
