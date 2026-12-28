// ai/aiRivalry.js — AI Governments toward rivals and allies (ai_diplomacy__kb, Rules 15-17): tariffs on a rival, an embargo on a bitter one, and a review of the alliances that no longer pay.
// Opt-in `ruleset.aiDiplomacy.enabled`. Ordinary registered actions; numbers are placeholders.
import { regard, rivalKey, priced } from '../diplomacy/rivalry.js'
import { treatyValue } from '../diplomacy/treaties.js'
import { isCountry, treatiesOf } from '../diplomacy/common.js'
import { atWar } from '../war/step.js'

export const AI_RIVALRY_DEFAULTS = { 'ai.rival.tariff': 30, 'ai.rival.turns': 10, 'ai.rival.embargoAt': -1.7, 'ai.rival.liftAt': -0.6, 'ai.review.every': 5, 'ai.review.margin': 0.15, 'ai.review.least': 10 }
const key = (ctx, k) => ctx.ruleset?.tuning?.[k]?.value ?? AI_RIVALRY_DEFAULTS[k]

/** What a treaty in force is worth to `party` today, its price included. */
export const worthOf = (ctx, party, t) => { const other = t.parties.find(x => x !== party), p = { ...t, from: party, to: other }; return treatyValue(ctx, party, p) + priced(ctx, party, other, p) }

/** What a Defensive alliance with `other` would be worth to `party`. */
export const worthTo = (ctx, party, other) => worthOf(ctx, party, { kind: 'Alliance', tier: 'Defensive', axes: [], parties: [party, other] })

export function aiRivalryOrders(ctx) {
  if (ctx.ruleset?.aiDiplomacy?.enabled !== true) return []
  const out = [], turn = ctx.state.meta.turn, C = ctx.state.countries, ids = Object.keys(C).filter(c => isCountry(ctx, c) && !C[c].mergedInto).sort(), D = ctx.state.diplomacy
  ids.forEach((me, i) => { if ((ctx.onlyCountry && me !== ctx.onlyCountry) || C[me].isPlayer || !ctx.state.admin?.governments?.[me]) return
    const order = (type, params, tag) => ({ id: `ai.${me}.${tag}.${turn}`, actor: { kind: 'government', country: me }, type, params }), add = o => { const ok = ctx.registry.get(o.type).validate(ctx, o).ok !== false; if (ok) out.push(o); return ok }
    const mine = treatiesOf(ctx), bond = c => mine.some(t => ['Alliance', 'Confederation', 'Dependency'].includes(t.kind) && [t.overlord, t.subject, ...(t.parties ?? [])].includes(me) && [t.overlord, t.subject, ...(t.parties ?? [])].includes(c))
    for (const c of ids) { if (c === me || atWar(ctx, me, c)) continue
      const view = regard(ctx, me, c), act = (D.tariffActs ?? []).find(x => x.imposer === me && x.target === c), ban = mine.find(t => t.kind === 'Sanction' && t.target === c && t.imposers.includes(me))
      if (view > key(ctx, 'ai.rival.liftAt')) { if (ban) add(order('denounceTreaty', { id: ban.id }, `lift.${ban.id}`)); continue }              // the quarrel has cooled: a Sanction is lifted, a tariff runs out
      if (view > rivalKey(ctx, 'rival.at') || bond(c)) continue
      if (!act) add(order('imposeTariff', { target: c, tariff: -key(ctx, 'ai.rival.tariff'), duration: key(ctx, 'ai.rival.turns') }, `rival.tariff.${c}`))
      if (view <= key(ctx, 'ai.rival.embargoAt') && !ban) add(order('imposeSanction', { target: c, axes: [{ axis: 'TradeAccess', terms: { embargo: c } }] }, `rival.embargo.${c}`)) }
    // the alliance that pays least is given up when it costs more than it brings; not in a shared war, and one at a time
    const every = key(ctx, 'ai.review.every'); if ((turn + i) % every !== 0) return
    const worst = mine.filter(t => t.kind === 'Alliance' && t.parties.includes(me) && t.parties.every(x => isCountry(ctx, x)) && (t.tier !== 'Guarantee' || t.parties[0] === me) && turn - (t.since ?? 0) >= key(ctx, 'ai.review.least') && !ids.some(x => t.parties.every(p => atWar(ctx, p, x))))
      .map(t => [t, worthOf(ctx, me, t)]).filter(([, v]) => v < -key(ctx, 'ai.review.margin')).sort((x, y) => x[1] - y[1] || (x[0].id < y[0].id ? -1 : 1))[0]
    if (worst) add(order('denounceTreaty', { id: worst[0].id }, `review.${worst[0].id}`)) })
  return out }
