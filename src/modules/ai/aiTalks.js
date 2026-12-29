// ai/aiTalks.js — AI Countries open treaty talks (ai_diplomacy__kb, Treaty talks, confirmed 2026-12-15; spec: ai_diplomacy__spec.md). Opt-in with AI-Diplomacy.
// Same orders as a player: `openNegotiation`, then on a later turn `putTerm` (the session id exists only once opened). Sign-off and walk-out are Diplomacy's step 7.
// A trade offer is a Tariff Exemption or a Trade Agreement, whichever would change more, and is made only when it would change something (kb Rule 20).
// An AI Country keeps at most one talk of its own open. It offers only what it would sign itself and, to another AI, what the other would sign too.
import { approves } from '../../kernel/stance.js'
import { satisfaction, tableOf, checkTerm } from '../diplomacy/negotiation.js'
import { treatiesOf, isCountry } from '../diplomacy/common.js'
import { regard } from '../diplomacy/rivalry.js'
import { agreementWorth, wealthIncome } from '../economics/agreement.js'

export const AI_TALK_DEFAULTS = { 'ai.talk.cooldown': 4, 'ai.trade.minShare': 0.001, 'ai.dip.trade.level': 50, 'ai.dip.trade.duration': 10 }
const key = (ctx, k) => ctx.ruleset?.tuning?.[k]?.value ?? AI_TALK_DEFAULTS[k]
export const OFFERS = [{ kind: 'Alliance', tier: 'Defensive', axes: [] }, { kind: 'Alliance', tier: 'BenevolentNeutrality', axes: [] }, { kind: 'Cooperation' }]
const gov = country => ({ kind: 'government', country })
const atWar = (ctx, x, y) => ctx.state.war.wars.some(w => !w.ended && [w.a, w.b].includes(x) && [w.a, w.b].includes(y))

/** Is this effect (Wealth a turn) enough for `me` to propose an agreement: at least `ai.trade.minShare` of what its people take in a turn, and more than nothing? */
const enough = (ctx, me, worth) => worth > 0 && worth >= key(ctx, 'ai.trade.minShare') * wealthIncome(ctx, me)
export const worthTrading = (ctx, me, other, terms) => enough(ctx, me, agreementWorth(ctx, me, other, terms))
/** The trade agreement that would change most between the two, or null when none would change anything worth the talk. */
function tradeOffer(ctx, me, other) {
  const level = key(ctx, 'ai.dip.trade.level'), best = [{ exemption: level }, { access: level }].map(terms => [terms, agreementWorth(ctx, me, other, terms)]).sort((x, y) => y[1] - x[1])[0]
  return enough(ctx, me, best[1]) ? { kind: 'Cooperation', cooperation: ['Trade'], axes: [{ axis: 'TradeAccess', terms: best[0] }], duration: key(ctx, 'ai.dip.trade.duration') } : null }

/** The first offer (strongest first) that `me` would sign with `other`, or null. */
export function offerFor(ctx, me, other) {
  if (atWar(ctx, me, other) || (ctx.state.diplomacy.cbs ?? []).some(c => [c.holder, c.target].includes(me) && [c.holder, c.target].includes(other))) return null
  const held = treatiesOf(ctx).filter(t => t.parties?.includes(me) && t.parties?.includes(other))
  for (const offer of OFFERS) {
    if (held.some(t => t.kind === offer.kind && (offer.kind !== 'Alliance' || t.tier !== 'Coalition'))) continue          // already allied / already cooperating
    const spec = offer.kind === 'Cooperation' ? tradeOffer(ctx, me, other) : offer; if (!spec) continue
    const n = { kind: 'treaty', a: me, b: other, terms: { a: [{ id: 'offer', by: me, spec, turn: ctx.state.meta.turn }], b: [] } }
    if (!approves(satisfaction(ctx, n, me), ctx)) continue
    if (!ctx.state.countries[other].isPlayer && !approves(satisfaction(ctx, n, other), ctx)) continue
    return spec }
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
      const term = offerFor(ctx, me, mine.b)
      const order = term && checkTerm(ctx, mine, me, term).ok
        ? { id: `ai.${me}.talk.term.${mine.id}.${turn}`, actor: gov(me), type: 'putTerm', params: { id: mine.id, term } }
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
