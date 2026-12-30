// diplomacy/actTerms.js — an Act term: one side undertakes a unilateral act as part of a deal (diplomacy__kb, Act Terms; designer 2026-12-29).
// A `threat: true` turns the promise round: the act is what the actor does to the other side if it refuses; a deal that is made cancels it (designer 2026-12-29).
// spec = { kind: 'Act', actor: Country, act: { type, params } }. The act is an ordinary order of that Country, carried out once when the table is concluded, through the same validation and Veto gate.
import { validate, gate } from '../../engine/engine.js'
import { D, partiesOf, isCountry } from './common.js'
import { regard } from './rivalry.js'
import { giftIncome } from './relations.js'
import { turnIncome } from './confederation.js'
import { tariffRate } from './tradeActs.js'

export const ACT_DEFAULTS = { 'act.weight': 1, 'act.base': 0.2, 'act.threat.most': 3 }
const key = (ctx, k) => ctx.ruleset?.tuning?.[k]?.value ?? ACT_DEFAULTS[k], clamp = (x, m = 1) => Math.min(m, Math.max(-m, x))
export const ACT_TYPES = ['imposeTariff', 'imposeSanction', 'denounceTreaty', 'improveRelations', 'grantFacilitation', 'recognizeBloc', 'proposeTreaty', 'forceTitularNations', 'foreignPropaganda', 'covertInfluence', 'liftCovert', 'interveneInWar']
const orderOf = (id, spec) => ({ id: `act.${id}`, actor: { kind: 'government', country: spec.actor }, type: spec.act.type, params: structuredClone(spec.act.params ?? {}) })

/** The Country an act is aimed at, or null. */
export function actTarget(ctx, spec) {
  const p = spec.act.params ?? {}, blocs = ctx.state.war?.blocs ?? {}
  if (spec.act.type === 'denounceTreaty') { const t = D(ctx).treaties.find(x => x.id === p.id); return (t && partiesOf(t).find(c => c !== spec.actor)) ?? null }
  if (spec.act.type === 'liftCovert') return ctx.state.commitments?.find(c => c.id === p.id)?.params?.target ?? null
  const t = p.target ?? p.to ?? p.subject ?? p.bloc; return blocs[t]?.country ?? t ?? null }

/** Why this Act cannot be promised now, or null. */
export function actFault(ctx, parties, spec) {
  const a = spec.act, p = a?.params ?? {}
  if (!parties.includes(spec.actor)) return 'only the two sides of the talks can promise an act'
  if (!ACT_TYPES.includes(a?.type) || (a.type === 'proposeTreaty' && !(p.tier === 'Guarantee' && ctx.state.war.blocs?.[p.to]))) return 'this act cannot be part of a deal'
  if (a.type === 'imposeTariff' && !p.tariff && !Object.values(p.rates ?? {}).some(Boolean) && !(D(ctx).tariffActs ?? []).some(x => x.imposer === spec.actor && x.target === p.target)) return 'there is no special tariff to lift: set one above 0%'
  const v = validate(ctx, orderOf('check', spec)); return v.ok ? null : a.type === 'imposeSanction' && !(p.axes ?? []).length ? 'add an embargo or a closed border' : v.reasons?.[0] ?? 'not possible' }
/** Would the actor's own estates let it act? {ok, reason?, holders?} */
export function actConsent(ctx, spec) {
  const why = actFault(ctx, [spec.actor], spec); if (why) return { ok: false, reason: why }
  if (!ctx.module?.('polity')?.gateHolders) return { ok: true }
  const g = gate(ctx, orderOf('check', spec)); return g.blocked ? { ok: false, reason: 'treaty Veto holders refused', holders: g.holders ?? [] } : { ok: true } }
/** Carry it out. {ok, reason?} */
export function performAct(ctx, id, spec) {
  const c = actConsent(ctx, spec); if (!c.ok) return c
  const a = orderOf(id, spec); ctx.registry.get(a.type).apply(ctx, a); ctx.bump(); return { ok: true } }

/** What the act does: `harm` to its target (negative = it helps it), `cost` to the one who does it. Proposed. */
export function actWeight(ctx, spec) {
  const p = spec.act.params ?? {}, me = spec.actor, share = (x, c) => Math.min(1, x / Math.max(1, turnIncome(ctx, c)))
  switch (spec.act.type) {
    case 'imposeTariff': { const gs = Object.keys(ctx.ruleset.goods ?? {}), old = (D(ctx).tariffActs ?? []).find(x => x.imposer === me && x.target === p.target), was = g => (old ? old.rates?.[g] ?? (!old.goods || old.goods.includes(g) ? old.rate : 0) : 0), will = g => -(p.rates?.[g] ?? p.tariff ?? 0) / 100
      const harm = gs.length ? gs.reduce((s, g) => s + will(g) - was(g), 0) / gs.length : 0; return { harm, cost: Math.abs(harm) / 2 } }
    case 'imposeSanction': { const cut = Math.min(1, (p.axes ?? []).reduce((s, g) => s + 0.5 * (g.terms?.strength ?? 1), 0)); return { harm: cut + (p.stripsCB ? 0.3 : 0), cost: cut / 2 } }
    case 'denounceTreaty': { const t = D(ctx).treaties.find(x => x.id === p.id); return t?.kind === 'Sanction' ? { harm: -0.5, cost: 0 } : { harm: 0.6, cost: 0.5 } }
    case 'improveRelations': return { harm: -Math.min(1, (p.amount ?? 0) / giftIncome(ctx, p.target)), cost: share(p.amount ?? 0, me) }
    case 'interveneInWar': return { harm: -0.8, cost: 0.8 }
    case 'grantFacilitation': { const worth = (p.qty ?? 0) * (ctx.state.economy.lastMarket?.[p.from]?.[p.good]?.price ?? 1), to = actTarget(ctx, spec); return { harm: ctx.state.war.blocs?.[p.to] ? 0.3 : -share(worth, isCountry(ctx, to) ? to : me), cost: share(worth, me) } }
    case 'recognizeBloc': return { harm: 0.8, cost: 0.3 }
    case 'proposeTreaty': return { harm: 1.2, cost: 0.8 }
    case 'forceTitularNations': return { harm: 0.5, cost: 0.1 }
    case 'foreignPropaganda': return { harm: 0.3, cost: 0.1 }
    case 'covertInfluence': return { harm: (p.opinion ?? 0) > 0 ? -0.3 : 0.5, cost: 0.2 }
    case 'liftCovert': return { harm: -0.4, cost: 0.1 }
    default: return { harm: 0, cost: 0 } } }
/** What an Act term is worth to `party`, facing `other`, on the scale of the treaty stances: its cost and the promise itself to the actor; to both, the harm or help to the target by what they think of it; to the target, the harm or help itself. */
export function actWorth(ctx, party, other, spec) {
  const { harm, cost } = actWeight(ctx, spec), target = actTarget(ctx, spec), k = key(ctx, 'act.weight'), fond = target && target !== party && isCountry(ctx, target) ? clamp(regard(ctx, party, target)) : 0
  return k * ((spec.actor === party ? -cost - key(ctx, 'act.base') : 0) - (target === party ? harm : harm * fond)) }
const powerRatio = (ctx, x, y) => { const p = ctx.derive.diplomacy?.power; return p ? p(x) / Math.max(1e-9, p(y)) : 1 }
/** What a threat adds to the readiness of the threatened side: the harm it avoids by signing, heavier the more powerful the other side is (up to `act.threat.most` times). Nothing to the one who threatens. */
export const threatWorth = (ctx, party, spec) => (spec.actor === party ? 0 : key(ctx, 'act.weight') * Math.max(0, actWeight(ctx, spec).harm) * Math.min(key(ctx, 'act.threat.most'), Math.max(1, powerRatio(ctx, spec.actor, party))))
