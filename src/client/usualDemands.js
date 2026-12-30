// client/usualDemands.js — what people usually ask for, by the kind of issue (kb internal_politics__kb.md, Usual demands; designer 2026-12-28). Every need has its own ranked list; a demand is offered only where it can still give
// the raisers something. Only when all the usual demands together would not settle the issue are they free to ask for anything else, such as a Council seat. Derived only: nothing here is stored or added to a package by itself.
import { parseCellKey } from '../kernel/ids.js'
import { covers, resolveEntry } from '../kernel/scope.js'
import { scopeCtx } from '../modules/administration/module.js'
import { debateAct, entitlementSize } from '../modules/administration/decision.js'
import { CLAIM, NEED_DOMAINS, SEAT, SEAT_WISH, claimsAssembly, hasAssembly } from '../modules/polity/say.js'
import { DEMOB } from '../modules/polity/demobilize.js'
import { REQUEST_MIN, needFactors } from '../modules/polity/derive.js'
import { oathGrievance } from '../modules/polity/lawEffects.js'
import { leverKey } from '../modules/economics/levers.js'
import { coverFacts, goodsFacts, makersFacts, shortages, subsidyEffect, zonePrice } from './measureFacts.js'

const sum = a => a.reduce((s, x) => s + x, 0), clamp01 = x => Math.min(1, Math.max(0, x)), round = x => Math.round(x * 1e6) / 1e6
/** The usual demands of each need, the most usual first (ids of `DEMAND`). */
export const USUAL = {
  subsistence: ['goods', 'taxes', 'subsidy', 'requisition', 'corvee', 'market'],
  comfort: ['taxes', 'subsidy', 'tariff', 'requisition', 'market'],
  luxury: ['tariff', 'taxes', 'tradeAbroad', 'tariffFree'],
  identity_autonomy: ['ways', 'autonomy', 'assembly', 'courts', 'titular', 'marriage'],
  fairness: ['taxes', 'corvee', 'roads', 'requisition', 'levy', 'petition'],
  security: ['quartering', 'levy', 'immunity', 'retinue'],
  excellence: ['trades', 'stateWork', 'mobility'],
  solidarity: ['movement', 'marriage', 'corvee', 'oath'],
  purpose_meaning: ['trades', 'stateWork', 'mobility'],
  faith_cosmology: ['ways', 'immunity', 'oath'],
  superiority: ['titular', 'immunity', 'retinue', 'tariffFree'],
  pleasure: ['tariff', 'tariffFree', 'quartering'],
  [CLAIM]: ['assembly'], [SEAT_WISH.region]: ['assemblySeat'], [SEAT_WISH.empire]: ['councilSeat'], [DEMOB]: [] }
/** Matters that ask for one thing only: nothing else is ever asked for. */
const SINGLE = new Set([CLAIM, DEMOB, ...Object.values(SEAT_WISH)])
/** Placeholders: a lighter Duty or tax is this share of today's; how many turns goods are asked for; how much more of a sized Right; how many Nations, goods and further demands are named at most. */
export const DEMAND_SIZE = { lighter: 0.5, turns: 5, right: 0.25, nations: 3, goods: 2, further: 2 }

/** The narrowest shared scope that names every cell, then exactly these cells. */
export function scopesOf(cells) {
  const c = cells.map(parseCellKey), one = d => (c.every(x => x[d] === c[0][d]) ? c[0][d] : null), nation = one('nation'), estate = one('estate'), region = one('region'), group = { kind: 'group', cells: [...cells].sort() }
  const named = estate?.includes('+') ? null : nation && estate && region ? { kind: 'cell', nation, estate, region } : nation && region ? { kind: 'nationRegion', nation, region } : estate && region ? { kind: 'estateRegion', estate, region }
    : nation && estate ? null : nation ? { kind: 'nation', nation } : region ? { kind: 'region', region } : estate ? { kind: 'estate', estate } : { kind: 'empire' }
  return named ? [named, group] : [group] }

/** A law for the raisers: the first scope in which it gives at least half of them something and takes nothing from any of them. */
function lawFor(ctx, q, build) {
  for (const scope of scopesOf(q.cells)) { const act = build(scope); if (!act) continue
    const a = debateAct(q.country, q.key, act); if (!valid(ctx, a)) continue
    const { gain, loss } = entitlementSize(ctx, a, q.cells); if (q.cells.some(k => loss[k] > 1e-9)) continue
    if (q.cells.filter(k => gain[k] > 0).length >= q.cells.length / 2) return [act] }
  return [] }
const valid = (ctx, a) => ctx.registry.types.has(a.type) && ctx.registry.get(a.type).validate?.(ctx, a)?.ok !== false
const law = (kind, id, scope, value, more = {}) => ({ type: 'reformRightsDuties', params: { entries: [{ kind, id, scope, value, ...more }] } })
/** The cells of the Country a scope reaches. */
const reached = (ctx, country, scope) => { const sc = scopeCtx(ctx, country); return sc.cellKeys().filter(k => covers(scope, k, sc) && ctx.state.polity.cells[k].population > 0) }
/** A share of the raisers' heaviest burden, but never more than anyone in the scope bears today: a lighter law must not burden others. */
const lighter = (now, all) => { const v = Math.floor(Math.min(now * DEMAND_SIZE.lighter, ...all) * 20 + 1e-9) / 20; return v }
const grant = (id, value) => (ctx, q) => lawFor(ctx, q, scope => law('rights', id, scope, value))
const more = id => (ctx, q) => { const now = Math.max(...q.cells.map(k => Number(ctx.derive.polity.right(k, id)) || 0)); return now >= 1 ? [] : lawFor(ctx, q, scope => law('rights', id, scope, Math.min(1, Math.round((now + DEMAND_SIZE.right) * 20) / 20))) }
const lift = id => (ctx, q) => lawFor(ctx, q, scope => law('duties', id, scope, ctx.ruleset.duties?.[id]?.valueType === 'bool' ? false : 0))
/** Half of a Duty. What it names (goods, pools of labour) stays as it is for the first of the raisers. */
const ease = id => (ctx, q) => { const size = k => Number(ctx.derive.polity.duty(k, id, 0)) || 0, now = Math.max(...q.cells.map(size)); if (!(now > 0)) return []
  const won = resolveEntry(ctx.state.polity.law[q.country]?.duties?.[id] ?? [], q.cells[0], scopeCtx(ctx, q.country))
  return lawFor(ctx, q, scope => law('duties', id, scope, lighter(now, reached(ctx, q.country, scope).map(size)), { ...(won?.goods ? { goods: won.goods } : {}), ...(won?.pools ? { pools: won.pools } : {}) })) }
const byPeople = (ctx, q, of) => { const n = new Map(); for (const k of q.cells) { const id = of(parseCellKey(k)); n.set(id, (n.get(id) ?? 0) + ctx.state.polity.cells[k].population) } return [...n].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(x => x[0]) }
/** What the raisers lack of the need under debate, the largest lack first. */
const lacks = (ctx, q) => shortages(ctx, q.cells).filter(r => r.tier === ctx.ruleset.needs[q.need]?.tier && r.missing > 0).sort((a, b) => b.missing / b.need - a.missing / a.need)
const checked = (ctx, q, acts) => acts.filter(x => valid(ctx, debateAct(q.country, q.key, x)))

/** How each demand becomes a measure for the raisers of `q`: (ctx, q) => acts, [] when there is nothing (left) to ask for. */
export const DEMAND = {
  goods: (ctx, q) => { const g = ctx.state.admin.governments[q.country], scope = scopesOf(q.cells).at(q.cells.length === reached(ctx, q.country, scopesOf(q.cells)[0]).length ? 0 : -1)
    return checked(ctx, q, lacks(ctx, q).slice(0, DEMAND_SIZE.goods).map(r => ({ type: 'governmentGrant', params: { good: [...r.goods].sort((a, b) => (g.inventory?.[b] ?? 0) - (g.inventory?.[a] ?? 0))[0], qty: Math.ceil(r.missing), scope, turns: DEMAND_SIZE.turns } }))) },
  taxes: (ctx, q) => { const rate = k => ctx.derive.polity.duty(k, 'Taxation', { market: 0, wealth: 0 }), cut = (x, all) => { const now = Math.max(...q.cells.map(k => rate(k)[x] ?? 0)); return round(Math.min(now * (1 - ctx.T('ai.answer.cut')), ...all.map(k => rate(k)[x] ?? 0))) }
    return q.cells.some(k => rate(k).market > 0 || rate(k).wealth > 0) ? lawFor(ctx, q, scope => { const all = reached(ctx, q.country, scope); return { type: 'setTaxLaw', params: { scope, market: cut('market', all), wealth: cut('wealth', all) } } }) : [] },
  subsidy: (ctx, q) => { const g = ctx.state.admin.governments[q.country], keys = reached(ctx, q.country, { kind: 'empire' }), rows = lacks(ctx, q); if (!rows.length) return []
    const F = { goods: goodsFacts(ctx, keys), makers: makersFacts(ctx, keys), cover: coverFacts(ctx, q.country), cap: leverKey(ctx, 'subsidy.budgetShare') * Math.max(0, g.ledger ?? 0), pass: leverKey(ctx, 'subsidy.passThrough'), least: leverKey(ctx, 'subsidy.minPrice') }
    for (const good of rows.flatMap(r => r.goods)) { const now = Math.max(g.subsidies?.[good] ?? 0, ...(g.subsidyFor?.[good] ?? []).map(e => e.perUnit)), need = subsidyEffect(F, good, now)?.feeds, perUnit = need > 0 ? Math.ceil(need * 100) / 100 : 0
      if (perUnit > now) return checked(ctx, q, [{ type: 'setSubsidy', params: { good, perUnit } }]) }
    return [] },
  tariff: (ctx, q) => { const E = ctx.state.economy, rate = good => E.goodTariffs?.[q.country]?.[good] ?? E.tariffs?.[q.country] ?? 0
    const goods = lacks(ctx, q).flatMap(r => r.goods).filter(g => rate(g) > 0).sort((a, b) => rate(b) - rate(a)).slice(0, DEMAND_SIZE.goods)
    return checked(ctx, q, goods.map(good => ({ type: 'setTariff', params: { good, rate: 0 } }))) },
  requisition: (ctx, q) => { const sc = scopeCtx(ctx, q.country), list = (ctx.state.polity.law[q.country]?.duties?.Requisition ?? []).filter(e => e.value > 0 && q.cells.some(k => covers(e.scope, k, sc))); if (!list.length) return []      // Requisitions add up: each law that reaches the raisers is halved
    const act = { type: 'reformRightsDuties', params: { entries: list.map(e => ({ kind: 'duties', id: 'Requisition', scope: e.scope, value: Math.floor(e.value * DEMAND_SIZE.lighter * 20 + 1e-9) / 20, ...(e.goods ? { goods: e.goods } : {}) })) } }
    return checked(ctx, q, [act]) },
  corvee: ease('Corvee'), roads: ease('RoadWork'), levy: ease('Levy'), quartering: ease('Hospitality'), stateWork: ease('SkilledLabourDuty'), oath: lift('LoyaltyOath'),
  market: grant('MarketAccess', true), tradeAbroad: grant('ForeignTradeAccess', true), tariffFree: grant('TariffExemption', true),
  immunity: grant('LegalImmunity', true), marriage: grant('MarriageAutonomy', true), movement: grant('MovementAutonomy', true), petition: grant('Petition', true), courts: grant('LocalJurisdiction', true),
  trades: grant('SkilledLabourPermissions', 'all'), mobility: more('EstateMobility'), retinue: more('Retinue'),
  /** Respect for the language and customs of a Nation; a ruling Nation asks for money for its culture instead. */
  ways: (ctx, q) => { const c = ctx.state.countries[q.country]
    return checked(ctx, q, byPeople(ctx, q, x => x.nation).slice(0, DEMAND_SIZE.nations).flatMap(nation => { const now = c.assimilationPolicy?.[nation] ?? 'none', policy = ctx.derive.nations.titularOf(q.country).includes(nation) ? 'fund_culture' : 'accommodate'
      return now === 'accommodate' || now === 'fund_culture' ? [] : [{ type: 'setAssimilationPolicy', params: { nation, policy } }] })) },
  /** The say over its own affairs a Nation has already demanded (nations/autonomy.js). */
  autonomy: (ctx, q) => checked(ctx, q, byPeople(ctx, q, x => x.nation).map(nation => ({ type: 'answerAutonomy', params: { nation, grant: true } }))),
  titular: (ctx, q) => { const now = ctx.derive.nations.titularOf(q.country), next = byPeople(ctx, q, x => x.nation).find(n => !now.includes(n)); return next ? checked(ctx, q, [{ type: 'setTitularNations', params: { nations: [...now, next] } }]) : [] },
  /** Seats in the Assembly of their Region, and the Assembly itself where there is none: a seat without an Assembly would only be a new grievance. */
  assemblySeat: grant(SEAT.region, true), councilSeat: grant(SEAT.empire, true),
  assembly: (ctx, q) => { const seats = SINGLE.has(q.need) ? [] : lawFor(ctx, q, scope => law('rights', SEAT.region, scope, true, { domains: NEED_DOMAINS[q.need] }))
    const regions = [...new Set(q.cells.filter(k => (seats.length ? !hasAssembly(ctx, { kind: 'region', id: parseCellKey(k).region }) : claimsAssembly(ctx, k))).map(k => parseCellKey(k).region))].sort()
    return [...seats, ...(regions.length ? checked(ctx, q, [{ type: 'setAssembly', params: { level: 'region', regions, on: true } }]) : [])] },
}

/** Would these measures settle the matter? The grievance each raiser would come to rest at is set against its compliance (a Question) or against what still raises a petition. Settled = that holds for at least half of the raisers' Weight.
 *  Laws are tried on a copy of the state (`copy` = a ctx that may be changed); material needs count the goods the Government holds and the tax they keep. A help whose size the game can not tell in advance counts as none. null = nothing is known yet. */
export function settles(ctx, copy, q, acts) {
  const need = ctx.ruleset.needs[q.need]; if (!need) return true
  const run = acts.map((x, i) => ({ ...debateAct(q.country, q.key, x), id: `try.${i}` })), left = {}
  if (need.kind === 'material') {
    const rows = lacks(ctx, q); if (!ctx.state.economy.lastConsumption) return null
    const price = g => zonePrice(ctx, ctx.derive.economics.cellZone(q.cells[0]), g), cost = r => Math.min(...r.goods.map(price)), lack = sum(rows.map(r => r.missing * cost(r))), held = ctx.state.admin.governments[q.country].inventory ?? {}
    const goods = sum(run.filter(a => a.type === 'governmentGrant').map(a => Math.min(a.params.qty, held[a.params.good] ?? 0) * price(a.params.good)))
    const tax = sum(run.filter(a => a.type === 'setTaxLaw').map(() => ctx.T('ai.answer.cut') * sum(q.cells.map(k => ctx.state.economy.lastIncome?.[k]?.tax?.paid ?? 0)))), money = lack > 0 ? sum(rows.flatMap(r => r.short.filter(s => s.why === 'money').map(s => s.missing * cost(r)))) : 0
    const rest = lack > 0 ? clamp01(1 - (goods + Math.min(tax, money)) / lack) : 1
    for (const k of q.cells) left[k] = rest * (1 - (ctx.state.polity.cells[k].satisfaction?.[need.tier] ?? 1))
  } else { for (const a of run) copy.registry.get(a.type).apply?.(copy, a); copy.bump()
    for (const k of q.cells) left[k] = sum(needFactors(copy, k, q.need).filter(f => f.id !== 'fairnessMods').map(f => f.value)) }      // hits that fade by themselves are not what a law has to mend
  const weight = k => ctx.derive.polity.weight(k), now = need.kind === 'material' ? ctx : copy, min = ctx.ruleset.tuning?.['request.min']?.value ?? REQUEST_MIN
  const calm = q.cells.filter(k => clamp01(need.accum * clamp01(left[k]) * oathGrievance(now, k) / need.decay) <= (q.tier === 'request' ? min : now.derive.polity.compliance(k).total))
  return sum(calm.map(weight)) >= sum(q.cells.map(weight)) / 2 }

/** Anything else that would give the raisers something, the most first. A Veto is never asked for. */
function further(ctx, q, asked) {
  const out = []
  for (const [kind, table] of [['rights', ctx.ruleset.rights], ['duties', ctx.ruleset.duties]]) for (const [id, def] of Object.entries(table ?? {})) {
    if (id.startsWith('Veto') || id === 'Taxation' || id === 'Requisition' || asked.has(`${kind}:${id}`)) continue
    const acts = kind === 'duties' ? lift(id)(ctx, q) : def.valueType === 'scalar' ? more(id)(ctx, q) : lawFor(ctx, q, scope => law('rights', id, scope, def.valueType === 'bitmask' ? 'all' : true, Object.values(SEAT).includes(id) && NEED_DOMAINS[q.need] ? { domains: NEED_DOMAINS[q.need] } : {}))
    if (id === SEAT.region) acts.push(...DEMAND.assembly(ctx, q).filter(a => a.type === 'setAssembly'))
    if (acts.length) { const { gain } = entitlementSize(ctx, debateAct(q.country, q.key, acts[0]), q.cells); out.push({ acts, gain: sum(q.cells.map(k => gain[k])) }) } }
  return out.sort((a, b) => b.gain - a.gain).slice(0, DEMAND_SIZE.further).flatMap(x => x.acts) }

/** What the raisers of `q` ask for: {usual: [{id, rank, act}], further: [act]}. `rank` = the place in the list of their need, from 1; `further` is empty as long as the usual demands would settle the matter. `fresh()` returns a ctx on a copy of the state. */
export function demandsOf(ctx, q, fresh) {
  const usual = (USUAL[q.need] ?? []).flatMap((id, i) => DEMAND[id](ctx, q).map(act => ({ id, rank: i + 1, act })))
  if (SINGLE.has(q.need) || settles(ctx, fresh(), q, usual.map(x => x.act)) !== false) return { usual, further: [] }
  return { usual, further: further(ctx, q, new Set(usual.flatMap(x => (x.act.params.entries ?? []).map(e => `${e.kind}:${e.id}`)))) } }
