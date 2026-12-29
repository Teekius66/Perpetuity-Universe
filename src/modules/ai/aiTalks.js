// ai/aiTalks.js — AI Countries open treaty talks (ai_diplomacy__kb, Treaty talks, confirmed 2026-12-15; spec: ai_diplomacy__spec.md). Opt-in with AI-Diplomacy.
// Same orders as a player: `openNegotiation`, then on a later turn `putTerm` (the session id exists only once opened). Sign-off and walk-out are Diplomacy's step 7.
// A trade offer is a Tariff Exemption or a Trade Agreement, or a completely open border, and is made only when the trade is noticeable or people at the border lack goods (kb Rule 20).
// An AI Country keeps at most one talk of its own open. It offers only what it would sign itself and, to another AI, what the other would sign too.
import { approves } from '../../kernel/stance.js'
import { satisfaction, tableOf, checkTerm, hooks } from '../diplomacy/negotiation.js'
import { treatiesOf, isCountry } from '../diplomacy/common.js'
import { regard } from '../diplomacy/rivalry.js'
import { actConsent } from '../diplomacy/actTerms.js'
import { turnIncome } from '../diplomacy/confederation.js'
import { ceilingCut } from '../diplomacy/tradeActs.js'
import { balanceOf } from '../economics/derive.js'
import { agreementCover, tradesWith, wealthIncome } from '../economics/agreement.js'

export const AI_TALK_DEFAULTS = { 'ai.talk.cooldown': 4, 'ai.trade.minShare': 0.1, 'ai.trade.openAt': 0.5, 'ai.gift.share': 0.25, 'ai.gift.margin': 0.05, 'ai.threat.tariff': 30, 'ai.threat.turns': 10, 'ai.dip.trade.level': 50, 'ai.dip.trade.duration': 10 }
const key = (ctx, k) => ctx.ruleset?.tuning?.[k]?.value ?? AI_TALK_DEFAULTS[k]
export const OFFERS = [{ kind: 'Alliance', tier: 'Defensive', axes: [] }, { kind: 'Alliance', tier: 'BenevolentNeutrality', axes: [] }, { kind: 'Cooperation' }, { kind: 'Cooperation', oneSided: true }]
const gov = country => ({ kind: 'government', country })
const atWar = (ctx, x, y) => ctx.state.war.wars.some(w => !w.ended && [w.a, w.b].includes(x) && [w.a, w.b].includes(y))

/** Is the trade such an agreement is about noticeable for the Government of `me`: at least `ai.trade.minShare` (10%) of what its people take in a turn? (kb Rule 20) */
const noticeable = (ctx, me, other, terms) => { const c = agreementCover(ctx, me, other, terms); return c > 0 && c >= key(ctx, 'ai.trade.minShare') * wealthIncome(ctx, me) }
/** The goods people at the border of `me` lack by half or more and `other` sells next door: {tariffed: those a tariff stands on, free: the others}. */
export function wantsFrom(ctx, me, other) {
  const tariffed = new Set(), free = new Set()
  for (const r of ctx.derive.economics?.borderShortages?.(me) ?? []) for (const s of r.sellers) if (s.country === other) (s.export + s.import > 0 ? tariffed : free).add(s.good)
  return { tariffed: [...tariffed].sort(), free: [...free].sort() } }
/** What `me` asks of `other` for those people: no tariffs on the goods they lack; where none stand in the way, an easier market. null when there is nothing to ask. */
function relief(ctx, me, other) {
  const w = wantsFrom(ctx, me, other), level = key(ctx, 'ai.dip.trade.level'); if (w.tariffed.length) return { exemption: 100, goods: w.tariffed }
  return w.free.length && (ctx.derive.diplomacy?.tradeAccess?.(me, other) ?? 0) * 100 < level ? { access: level } : null }
export const worthTrading = (ctx, me, other, terms) => { if (noticeable(ctx, me, other, terms)) return true
  const r = relief(ctx, me, other); return !!r && (terms.exemption > 0 ? !!r.exemption : !!r.access) }
/** The trade agreement `me` wants with `other`: the one about the most trade, when that is noticeable (a border completely open only with a friend); else relief for people at the border who lack goods. null when neither holds. */
function tradeOffer(ctx, me, other) {
  const level = key(ctx, 'ai.dip.trade.level'), friend = regard(ctx, me, other) >= key(ctx, 'ai.trade.openAt'), best = [...(friend ? [{ exemption: 100, access: 100 }] : []), { exemption: level }, { access: level }].map(terms => [terms, agreementCover(ctx, me, other, terms)]).sort((x, y) => y[1] - x[1])[0]
  const terms = noticeable(ctx, me, other, best[0]) ? best[0] : relief(ctx, me, other)
  return terms && { kind: 'Cooperation', cooperation: ['Trade'], axes: [{ axis: 'TradeAccess', terms }], duration: key(ctx, 'ai.dip.trade.duration') } }

/** What the stronger wants from a neighbour it does not court: no tariffs on its goods, with nothing in return. null when the other takes none, or when it would change too little. */
function openDoor(ctx, me, other) {
  const terms = { tariffCap: 0, of: other }
  return hooks.stronger(ctx, me, other) === me && ceilingCut(ctx, other, me, terms) > 0 && (noticeable(ctx, me, other, { exemption: 100 }) || wantsFrom(ctx, other, me).tariffed.length > 0) ? { kind: 'Cooperation', cooperation: ['Trade'], axes: [{ axis: 'TradeAccess', terms }], duration: key(ctx, 'ai.dip.trade.duration') } : null }
/** A gift of goods that `me` has to spare and that would win `other` over: `need` = how much its readiness lacks. null when no store of `me` holds enough. */
function giftFor(ctx, me, other, need) {
  const E = ctx.state.economy, P = ctx.state.world.provinces, worth = (need + key(ctx, 'ai.gift.margin')) * turnIncome(ctx, other); let best = null
  for (const from in E?.warehouses ?? {}) { const M = E.lastMarket?.[from]; if (P[from]?.owner !== me || !M) continue
    for (const good in E.warehouses[from].stock ?? {}) { const m = M[good], spare = m ? Math.min(E.warehouses[from].stock[good], balanceOf(m).spare) : 0; if (!(m?.price > 0) || !(spare > 0)) continue
      const qty = Math.ceil(worth / m.price), share = qty / spare; if (share <= key(ctx, 'ai.gift.share') && (!best || share < best.share)) best = { share, params: { to: other, from, good, qty } } } }
  return best && { kind: 'Act', actor: me, axes: [], act: { type: 'grantFacilitation', params: best.params } } }
/** What `me` could threaten `other` with: only the stronger of the two, only toward someone it does not like, and only when there is trade to stop. The milder threat first. */
function threatsFor(ctx, me, other) {
  if (regard(ctx, me, other) >= 0 || !tradesWith(ctx, me, other) || hooks.stronger(ctx, me, other) !== me) return []
  const act = (type, params) => ({ kind: 'Act', actor: me, threat: true, axes: [], act: { type, params } })
  return [act('imposeTariff', { target: other, tariff: -key(ctx, 'ai.threat.tariff'), duration: key(ctx, 'ai.threat.turns') }), act('imposeSanction', { target: other, axes: [{ axis: 'TradeAccess', terms: { embargo: other } }] })]
    .filter(s => actConsent(ctx, s).ok) }

/** The first offer (strongest first) that `me` would sign with `other`, or null. */
export const offerFor = (ctx, me, other) => dealFor(ctx, me, other)?.[0] ?? null
/** The terms `me` would put to `other`: an offer it signs itself, alone when `other` would sign it too, else with a threat or a gift that brings `other` round (kb Rule 21). null when there is nothing to offer. */
export function dealFor(ctx, me, other) {
  if (atWar(ctx, me, other) || (ctx.state.diplomacy.cbs ?? []).some(c => [c.holder, c.target].includes(me) && [c.holder, c.target].includes(other))) return null
  const held = treatiesOf(ctx).filter(t => t.parties?.includes(me) && t.parties?.includes(other))
  for (const offer of OFFERS) {
    if (held.some(t => t.kind === offer.kind && (offer.kind !== 'Alliance' || t.tier !== 'Coalition'))) continue          // already allied / already cooperating
    const spec = offer.oneSided ? openDoor(ctx, me, other) : offer.kind === 'Cooperation' ? tradeOffer(ctx, me, other) : offer; if (!spec) continue
    const table = put => ({ kind: 'treaty', a: me, b: other, terms: { a: put.map((s, i) => ({ id: `offer${i}`, by: me, spec: s, turn: ctx.state.meta.turn })), b: [] } }), signs = (put, c) => approves(satisfaction(ctx, table(put), c), ctx)
    if (!signs([spec], me)) continue
    const readiness = satisfaction(ctx, table([spec]), other); if (approves(readiness, ctx)) return [spec]
    for (const more of [...threatsFor(ctx, me, other), giftFor(ctx, me, other, ctx.T('stance.approve') - readiness)]) if (more && signs([spec, more], me) && signs([spec, more], other)) return [spec, more]
    if (ctx.state.countries[other].isPlayer && !offer.oneSided) return [spec] }                                                       // the player judges for itself
  return null }

export function aiTalkOrders(ctx) {
  const out = [], turn = ctx.state.meta.turn, C = ctx.state.countries, all = Object.values(ctx.state.diplomacy?.negotiations ?? {}), busy = new Set()
  const talks = all.filter(n => n.kind !== 'peace')
  for (const n of talks) if (n.state === 'open') { busy.add(n.a); busy.add(n.b) }
  for (const me of Object.keys(C).sort()) {
    if (C[me].isPlayer || C[me].mergedInto || !isCountry(ctx, me)) continue
    const mine = talks.find(n => n.state === 'open' && n.a === me)
    if (mine) {
      if (tableOf(mine).length) continue
      const deal = dealFor(ctx, me, mine.b), term = deal?.[0], ok = term && deal.every(s => checkTerm(ctx, mine, me, s).ok)
      const order = ok && deal.length > 1 ? { id: `ai.${me}.talk.term.${mine.id}.${turn}`, actor: gov(me), type: 'sendTerms', params: { id: mine.id, put: deal } }
        : ok ? { id: `ai.${me}.talk.term.${mine.id}.${turn}`, actor: gov(me), type: 'putTerm', params: { id: mine.id, term } }
        : { id: `ai.${me}.talk.leave.${mine.id}.${turn}`, actor: gov(me), type: 'withdrawNegotiation', params: { id: mine.id } }
      out.push(order); continue }
    if (busy.has(me)) continue
    const rested = other => !talks.some(n => [n.a, n.b].includes(me) && [n.a, n.b].includes(other) && turn - (n.closed ?? -Infinity) < key(ctx, 'ai.talk.cooldown'))
    const partner = Object.keys(C).sort().filter(o => o !== me && !C[o].mergedInto && isCountry(ctx, o) && !busy.has(o) && rested(o))
      .map(o => [o, regard(ctx, me, o)]).sort((x, y) => y[1] - x[1]).find(([o]) => offerFor(ctx, me, o))?.[0]                 // the one it thinks best of comes first: promises are few
    if (!partner) continue
    busy.add(me); busy.add(partner)
    out.push({ id: `ai.${me}.talk.open.${turn}`, actor: gov(me), type: 'openNegotiation', params: { with: partner } }) }
  return out }
