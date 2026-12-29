// diplomacy/tradeActs.js — Impose Tariff, Trade Agreement, Tariff Exemption (diplomacy kb: Action Catalogue, Trade; rev 2, PROPOSED 2026-12-20; numbers placeholders).
// Impose Tariff is a unilateral act kept in `state.diplomacy.tariffActs`. Trade Agreement and Tariff Exemption are Cooperation treaties carrying a `TradeAccess` axis term (`access` / `exemption`, 0-100,
// optional `goods`) and an optional `duration` (turns); they ratify like any treaty (proposeTreaty -> Negotiation Session terms and AI answers need no change).
// Economics reads the pair readouts below through `ctx.derive.diplomacy` (tariffRate, tradeAccess) instead of its single per-Country dial alone.
import { D, isCountry } from './common.js'
import { borderOpenness } from './border.js'      // border.js reads tariffRate from here: both only at call time
const clamp01 = x => Math.min(1, Math.max(0, x))
const turnOf = ctx => ctx.state.meta.turn
const goodsOf = ctx => Object.keys(ctx.ruleset.goods ?? {})
const covers = (list, good) => !list || good === null || list.includes(good)
const impositions = ctx => (D(ctx).tariffActs ?? []).filter(x => x.until == null || x.until > turnOf(ctx))
/** The live Cooperation treaties between two Countries that carry TradeAccess terms. */
function tradeTerms(ctx, a, b) {
  let out = NONE; const turn = turnOf(ctx)
  for (const t of D(ctx).treaties ?? []) { if (t.kind !== 'Cooperation' || t.status !== 'active' || !(t.expires == null || t.expires > turn) || !t.parties?.includes(a) || !t.parties.includes(b)) continue
    for (const g of t.axes ?? []) if (g.axis === 'TradeAccess' && !g.terms?.embargo) { if (out === NONE) out = []; out.push(g.terms ?? {}) } }
  return out }
const NONE = Object.freeze([])      // most pairs have no such terms

// The pair's terms are listed once per question, not once per good: the mean over the goods asks for every one of them.
const exemptionOf = terms => { const list = terms.filter(t => t.exemption > 0); return !list.length ? () => 0 : g => Math.max(0, ...list.filter(t => covers(t.goods, g)).map(t => clamp01(t.exemption / 100))) }
const ceilingOf = (terms, country) => { const list = terms.filter(t => (!t.of || t.of === country) && hasCeiling(t)); return !list.length ? () => null : good => {
  const caps = list.map(t => t.goodCaps?.[good] ?? t.tariffCap).filter(x => typeof x === 'number'); return caps.length ? clamp01(Math.min(...caps) / 100) : null } }
/** Share of tariffs waived between a and b on `good` (null = mean over the goods): the largest Tariff Exemption, 0..1. */
export function tariffExemption(ctx, a, b, good = null) {
  const one = exemptionOf(tradeTerms(ctx, a, b))
  return good !== null ? one(good) : meanOver(ctx, one) }
/** Trade Agreement access between a and b, 0..1: the largest `access` term. */
export const tradeAccess = (ctx, a, b) => (!a || !b || a === b ? 0 : Math.max(0, ...tradeTerms(ctx, a, b).filter(t => t.access > 0).map(t => clamp01(t.access / 100))))
/** Whether treaties make the border between a and b completely transparent, so that their trade zones may join (economics kb, Trade-Zone Network): full access (100%), every tariff waived by treaty (an exemption of 100% or ceilings of 0% on both sides,
 *  for every good), no tariff imposed on the partner, nothing banned or embargoed, both border policies fully open. */
export function openBorder(ctx, a, b) {
  if (!a || !b || a === b) return a === b
  const terms = tradeTerms(ctx, a, b); if (!terms.some(t => t.access >= 100)) return false
  const waived = exemptionOf(terms), mine = ceilingOf(terms, a), theirs = ceilingOf(terms, b)
  return goodsOf(ctx).every(g => waived(g) >= 1 || (mine(g) === 0 && theirs(g) === 0)) && !impositions(ctx).some(x => (x.imposer === a && x.target === b) || (x.imposer === b && x.target === a)) && borderOpenness(ctx, a, b) >= 1 - 1e-9 }
const meanOver = (ctx, f) => { const gs = goodsOf(ctx); return gs.length ? gs.reduce((s, g) => s + f(g), 0) / gs.length : f(null) }

/** The agreed ceiling on what `country` charges on `good` crossing its border with `other`, 0..1; null without one. A term's `goodCaps[good]` stands before its `tariffCap`; `of` names the one Country it binds (absent = both). */
export const tariffCeiling = (ctx, country, other, good) => ceilingOf(tradeTerms(ctx, country, other), country)(good)
export const hasCeiling = terms => typeof terms?.tariffCap === 'number' || Object.keys(terms?.goodCaps ?? {}).length > 0
/** How far a ceiling term would lower the mean tariff `country` charges `other` today, 0..1. */
export function ceilingCut(ctx, country, other, terms) {
  if (!hasCeiling(terms) || (terms.of && terms.of !== country)) return 0
  const gs = goodsOf(ctx); return gs.reduce((s, g) => { const cap = terms.goodCaps?.[g] ?? terms.tariffCap; return s + (typeof cap === 'number' ? Math.max(0, tariffRate(ctx, country, other, g) - clamp01(cap / 100)) : 0) }, 0) / (gs.length || 1) }

/** The State tariff rate `country` charges on goods crossing between it and `other`, 0..1.
 *  `role` 'export' (its own goods leaving, the dial only) or 'import' (the other's goods entering: the dial plus the live Impose Tariff acts it holds against `other`).
 *  Tariff Exemptions between the pair scale it down; an agreed ceiling is never passed. `good` null = the mean over the ruleset goods. */
export function tariffRate(ctx, country, other, good = null, role = 'import') {
  if (!country || !other || country === other) return 0
  const dial = ctx.state.economy?.tariffs?.[country] ?? 0, own = ctx.state.economy?.goodTariffs?.[country], terms = tradeTerms(ctx, country, other), waived = exemptionOf(terms), ceiling = ceilingOf(terms, country)
  const acts = role === 'import' ? impositions(ctx).filter(x => x.imposer === country && x.target === other) : []
  if (!own && !terms.length && !acts.length) {                                    // the plain dial, the same for every good
    const r = Math.min(clamp01(dial + 0) * 1, 1); if (good !== null) return r
    const n = goodsOf(ctx).length; if (!n) return r
    let s = 0; for (let i = 0; i < n; i++) s += r; return s / n }                  // summed like the mean over the goods, to the last digit
  const rate = g => clamp01((own?.[g] ?? dial) + acts.reduce((s, x) => s + (x.rates?.[g] ?? (covers(x.goods, g) ? x.rate : 0)), 0)) * (1 - waived(g))
  const one = g => Math.min(rate(g), ceiling(g) ?? 1)
  return good !== null ? one(good) : meanOver(ctx, one) }

/** Turn sweep: lapsed Impose Tariff acts leave the list, lapsed agreements end (endedBy 'expiry'). */
export function expireTradeActs(ctx) {
  const turn = turnOf(ctx)
  if (D(ctx).tariffActs) D(ctx).tariffActs = D(ctx).tariffActs.filter(x => x.until == null || x.until > turn)
  for (const t of D(ctx).treaties ?? []) if (t.status === 'active' && t.expires != null && t.expires <= turn) { t.status = 'ended'; t.endedBy = 'expiry'; t.endedTurn = turn; ctx.bump(true) } }

const durationOk = d => d === undefined || d === null || (Number.isInteger(d) && d >= 1)
const goodsListOk = (ctx, goods) => goods === undefined || goods === null || (Array.isArray(goods) && goods.length > 0 && goods.every(g => ctx.ruleset.goods?.[g]))

export function registerTradeActions(reg) {
  const base = { module: 'diplomacy', class: 'event', gateDomain: () => 'treaty', defaultVisibility: 'public', costs: () => [] }
  reg.register({ ...base, id: 'imposeTariff', axisLoads: { ruthlessness_restraint: 0.5 },
    validate: (ctx, a) => { const p = a.params ?? {}
      if (!isCountry(ctx, p.target) || p.target === a.actor.country) return { ok: false, reasons: ['unknown target'] }
      if (!(typeof p.tariff === 'number' && p.tariff >= -100 && p.tariff <= 0)) return { ok: false, reasons: ['tariff must be a number from -100 (prohibitive) to 0 (lifted)'] }
      if (!goodsListOk(ctx, p.goods)) return { ok: false, reasons: ['goods must be a non-empty list of known goods'] }
      if (!Object.entries(p.rates ?? {}).every(([g, r]) => ctx.ruleset.goods?.[g] && typeof r === 'number' && r >= -100 && r <= 0)) return { ok: false, reasons: ['a rate for a single good must name a known good and lie between -100 and 0'] }
      return durationOk(p.duration) ? { ok: true } : { ok: false, reasons: ['duration must be a whole number of turns'] } },
    // `rates` {good: -100..0}: a rate of its own for a single good, in place of `tariff`
    apply: (ctx, a) => { const p = a.params, turn = turnOf(ctx), rates = Object.fromEntries(Object.entries(p.rates ?? {}).map(([g, r]) => [g, -r / 100])), list = (D(ctx).tariffActs ??= [])
      D(ctx).tariffActs = list.filter(x => !(x.imposer === a.actor.country && x.target === p.target))          // one act per (imposer, target): a new one replaces the old; 0 lifts it
      if (p.tariff < 0 || Object.values(rates).some(r => r > 0)) D(ctx).tariffActs.push({ id: ctx.nextId('ta'), imposer: a.actor.country, target: p.target, rate: -p.tariff / 100, goods: p.goods ?? null, ...(p.rates ? { rates } : {}), since: turn, until: p.duration ? turn + p.duration : null })
      ctx.bump(true) } })
  // The two agreements are proposeTreaty with kind Cooperation; the wrappers only build its params so the catalogue (and the AI) have named actions.
  const agreement = (id, term, field) => { const build = a => { const p = a.params ?? {}; return { ...a, type: 'proposeTreaty', params: { to: p.to, kind: 'Cooperation', axes: [{ axis: 'TradeAccess', terms: { [field]: p[field], ...(term === 'exemption' && p.goods ? { goods: p.goods } : {}) } }], ...(p.duration ? { duration: p.duration } : {}) } } }
    reg.register({ ...base, id,
    validate: (ctx, a) => { const p = a.params ?? {}
      if (!(typeof p[field] === 'number' && p[field] > 0 && p[field] <= 100)) return { ok: false, reasons: [`${field} must be a number from 1 to 100`] }
      if (term === 'access' && p.goods) return { ok: false, reasons: ['a Trade Agreement covers the whole market'] }
      if (!goodsListOk(ctx, p.goods)) return { ok: false, reasons: ['goods must be a non-empty list of known goods'] }
      if (!durationOk(p.duration)) return { ok: false, reasons: ['duration must be a whole number of turns'] }
      return ctx.registry.get('proposeTreaty').validate(ctx, build(a)) },
    apply: (ctx, a) => ctx.registry.get('proposeTreaty').apply(ctx, build(a)) }) }
  agreement('proposeTradeAgreement', 'access', 'access')
  agreement('proposeTariffExemption', 'exemption', 'exemption') }
