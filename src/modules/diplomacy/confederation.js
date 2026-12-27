// diplomacy/confederation.js — what the members of a Confederation do together (diplomacy__kb, Confederation, 2026-12-27; spec: diplomacy__spec.md, Confederation).
// treaty.spheres = [Veto domain, ...]: every member may veto the others' decisions there. treaty.duties = [{by, kind, amount?, good?}]: what each member took on of its own will.
// The decisions of a member that wait for (or met) a Veto are `state.diplomacy.joint` = [{id, by, member, domain, order: {type, params}, turn, vetoed, atOnce?}]; `atOnce`: it was sure of the player's consent and did not wait.
import { D, treatiesOf, treatyPartner, isCountry, sum } from './common.js'
import { reputation, addReputation, treatyTier } from './readouts.js'
import { bookFlow } from '../../kernel/books.js'

export const SPHERES = ['war', 'treaty', 'market', 'taxLaw', 'administration', 'retinue']
/** `per`: what `amount` is counted in (null = the duty has no amount). */
export const DUTIES = { money: { per: 'wealth' }, good: { per: 'goods' }, army: { per: null }, protection: { per: null }, information: { per: 'percent' }, support: { per: 'percent' }, technology: { per: null } }
export const CONF_DEFAULTS = { 'conf.sphere': 0.05, 'conf.duty.wealth': 1.5, 'conf.duty.army': 0.35, 'conf.duty.protection': 0.25, 'conf.duty.information': 0.15, 'conf.duty.support': 0.2, 'conf.duty.technology': 0.3, 'conf.unmet': 0.3, 'conf.vetoMark': 0.15, 'conf.vetoLasts': 5, 'conf.cellDuty': 0.03, 'conf.consent': 0.3 }
export const confKey = (ctx, k) => ctx.ruleset?.tuning?.[k]?.value ?? CONF_DEFAULTS[k]
const active = ctx => treatiesOf(ctx).filter(t => t.kind === 'Confederation')

/** null, or why these spheres and duties cannot stand in a Confederation of `parties`. */
export function confederationFault(ctx, parties, { spheres = [], duties = [] }) {
  if (!Array.isArray(spheres) || spheres.some(s => !SPHERES.includes(s))) return 'unknown joint sphere'
  for (const d of duties) { const kind = DUTIES[d?.kind]
    if (!kind) return 'unknown duty'
    if (!parties.includes(d.by)) return 'a duty is taken on by one of the two sides'
    if (d.kind === 'good' && !(d.amount > 0)) return 'choose the goods to deliver'
    if (kind.per && !(d.amount > 0)) return 'a duty needs an amount above 0'
    if (kind.per === 'percent' && d.amount > 100) return 'a duty cannot pass 100%'
    if (d.kind === 'good' && !ctx.ruleset.goods?.[d.good]) return 'name a good to deliver' }
  return null }

// ---- duties
/** Duties of `kind` that others owe `country`: [{by, amount, good, treaty}]. */
export const dutiesTo = (ctx, country, kind) => active(ctx).filter(t => t.parties.includes(country)).flatMap(t => (t.duties ?? []).filter(d => d.kind === kind && d.by !== country && t.parties.includes(d.by)).map(d => ({ ...d, treaty: t.id })))
/** Diplomatic support: a share of the belief `observers` have in the supporter counts for `country`. */
export const lentSupport = (ctx, country, observers) => sum(dutiesTo(ctx, country, 'support').map(d => d.amount / 100 * sum(observers.filter(o => o !== d.by && o !== country).map(o => reputation(ctx, o, d.by)))))
const TECH = ['cold_steel', 'gunpowder']
/** Technology Tier with the support of confederates: the best of the country's own and theirs. */
export function supportedTier(ctx, country) {
  const own = ctx.state?.countries?.[country]?.technologyTier ?? 'cold_steel'; if (!ctx.state?.diplomacy?.treaties) return own
  return dutiesTo(ctx, country, 'technology').map(d => ctx.state.countries[d.by]?.technologyTier ?? 'cold_steel').reduce((best, t) => (TECH.indexOf(t) > TECH.indexOf(best) ? t : best), own) }

const priceOf = (ctx, good) => (ctx.ruleset.goods?.[good]?.baseValue ?? 0) * (ctx.derive.economics?.priceLevel?.() ?? 1)
/** What a Government took in last turn: the measure of a duty's weight. */
export function turnIncome(ctx, country) {
  const flows = ctx.state.admin?.books?.by?.[country]?.flows ?? {}, inflow = sum(Object.values(flows).filter(x => x > 0))
  return Math.max(1, inflow || (ctx.state.admin?.governments?.[country]?.ledger ?? 0) / 10) }
/** What a duty is worth to `party`: positive when it receives, negative when it gives. */
export function dutyValue(ctx, party, other, d) {
  const sign = d.by === party ? -1 : 1, k = confKey(ctx, `conf.duty.${d.kind}`)
  if (d.kind === 'money' || d.kind === 'good') return sign * confKey(ctx, 'conf.duty.wealth') * Math.min(1.5, d.amount * (d.kind === 'good' ? priceOf(ctx, d.good) : 1) / turnIncome(ctx, party))
  if (d.kind === 'technology') { const tier = c => TECH.indexOf(ctx.state.countries[c]?.technologyTier ?? 'cold_steel'), helps = tier(d.by) > tier(d.by === party ? other : party); return helps ? sign * k * (sign < 0 ? 0.3 : 1) : 0 }
  return sign * k * (DUTIES[d.kind].per === 'percent' ? d.amount / 100 : 1) * (['information', 'support'].includes(d.kind) && sign < 0 ? 0.5 : 1) }      // lending what one keeps costs less than it gives
export const confederationValue = (ctx, party, other, p) => sum((p.duties ?? []).map(d => dutyValue(ctx, party, other, d))) - confKey(ctx, 'conf.sphere') * (p.spheres ?? []).length

/** Step 7: money and goods of the turn change hands. A missing part lowers the receiver's belief in the debtor. `treaty.delivered` = {turn, rows: [{by, kind, good, due, given}]}. */
export function resolveDuties(ctx) {
  for (const t of active(ctx)) { const rows = [], G = ctx.state.admin?.governments ?? {}
    for (const d of t.duties ?? []) { if (d.kind !== 'money' && d.kind !== 'good') continue
      const to = treatyPartner(t, d.by), from = G[d.by], into = G[to]; if (!from || !into) continue
      let given
      if (d.kind === 'money') { given = Math.min(d.amount, Math.max(0, from.ledger ?? 0)); from.ledger -= given; into.ledger = (into.ledger ?? 0) + given; bookFlow(ctx, d.by, 'duties', -given); bookFlow(ctx, to, 'duties', given) }
      else { from.inventory ??= {}; into.inventory ??= {}; given = Math.min(d.amount, Math.max(0, from.inventory[d.good] ?? 0)); from.inventory[d.good] = (from.inventory[d.good] ?? 0) - given; into.inventory[d.good] = (into.inventory[d.good] ?? 0) + given }
      if (given < d.amount - 1e-9) addReputation(ctx, to, d.by, -confKey(ctx, 'conf.unmet') * (1 - given / d.amount), 'unmet-duty')
      rows.push({ by: d.by, kind: d.kind, good: d.good, due: d.amount, given }) }
    if (rows.length) t.delivered = { turn: ctx.state.meta.turn, rows } } }

// ---- joint spheres
/** The confederates of `country` that share `domain` with it. */
export const jointPartners = (ctx, country, domain) => [...new Set(active(ctx).filter(t => t.parties.includes(country) && (t.spheres ?? []).includes(domain)).map(t => treatyPartner(t, country)).filter(c => isCountry(ctx, c)))]
const stable = v => (v && typeof v === 'object' ? (Array.isArray(v) ? `[${v.map(stable)}]` : `{${Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => `${k}:${stable(v[k])}`)}}`) : JSON.stringify(v) ?? 'null')
export const sameDecision = (x, y) => x.type === y.type && stable(x.params ?? {}) === stable(y.params ?? {})
/** Peace is not held up: the ally's say there is its demands. */
const OUTSIDE = ['acceptTerms', 'sendTerms', 'proposePeace']
const atWar = (ctx, x, y) => (ctx.state.war?.wars ?? []).some(w => !w.ended && [w.a, w.b].includes(x) && [w.a, w.b].includes(y))

/** Does the AI member `m` dislike this decision of its ally `by`? (proposed) */
export function dislikes(ctx, m, by, a) {
  const p = a.params ?? {}, mine = reputation(ctx, m, by); if (mine < ctx.T('veto.repMin')) return true
  const fond = c => isCountry(ctx, c) && (!!treatyTier(ctx, m, c) || treatiesOf(ctx).some(t => t.kind === 'Cooperation' && t.parties?.includes(m) && t.parties.includes(c)) || reputation(ctx, m, c) > mine)
  if (a.type === 'declareWar' || a.type === 'imposeSanction') return p.target === m || (!atWar(ctx, m, p.target) && fond(p.target))
  if (a.type === 'proposeTreaty' && p.kind !== 'Demand') return p.to !== m && atWar(ctx, m, p.to)
  return false }

/** Is the AI Country `by` sure that the player `m` will not veto this? Then it acts at once (designer 2026-12-27; the test is proposed): `m` has not vetoed it lately and would not mind the act itself. */
export function expectsConsent(ctx, m, by, a) {
  const p = a.params ?? {}, sure = confKey(ctx, 'conf.consent'), turn = ctx.state.meta.turn
  if (dislikes(ctx, m, by, a) || (D(ctx).leverage[`${by}>${m}`]?.mods ?? []).some(x => x.reason === 'joint-veto' && turn - x.turn < confKey(ctx, 'conf.vetoLasts'))) return false
  if (a.type === 'declareWar' || a.type === 'imposeSanction') return atWar(ctx, m, p.target) || reputation(ctx, m, p.target) <= -sure
  if (a.type === 'proposeTreaty') return p.kind !== 'Demand' && isCountry(ctx, p.to) && (p.to === m || reputation(ctx, m, p.to) >= sure || !!treatyTier(ctx, m, p.to))
  return reputation(ctx, m, by) >= 0 }

/** The members whose Veto stops the decision `a` of `country` in `domain` now. A decision of an AI ally first waits a turn for the player's word, unless the ally is sure of it. */
export function jointVetoes(ctx, a, country, domain) {
  if (a.actor?.kind !== 'government' || OUTSIDE.includes(a.type)) return []
  const log = D(ctx).joint ?? []
  return jointPartners(ctx, country, domain).filter(m => { const e = log.find(x => x.by === country && x.member === m && sameDecision(x.order, a))
    if (!ctx.state.countries[m].isPlayer) return dislikes(ctx, m, country, a)
    return e ? e.vetoed || (!e.atOnce && e.turn >= ctx.state.meta.turn) : !expectsConsent(ctx, m, country, a) }) }

/** Engine hook, a refused order: a decision stopped by a confederate is written down. For the player it is a question; an AI ally has used its Veto. */
export function noteJoint(ctx, a, g, domain) {
  const country = a.actor?.country; if (!g.foreign?.length || !country || OUTSIDE.includes(a.type)) return
  const log = (D(ctx).joint ??= []), turn = ctx.state.meta.turn
  for (const m of jointPartners(ctx, country, domain).filter(m => g.foreign.includes(m))) {
    if (log.some(x => x.by === country && x.member === m && sameDecision(x.order, a))) continue
    const ai = !ctx.state.countries[m].isPlayer
    log.push({ id: ctx.nextId('jd'), by: country, member: m, domain, order: { type: a.type, params: structuredClone(a.params ?? {}) }, turn, vetoed: ai })
    if (ai) addReputation(ctx, country, m, -confKey(ctx, 'conf.vetoMark'), 'joint-veto') } }

/** Engine hook, before an act applies: an AI ally that did not wait for the player leaves a note for the messages. */
export function noteAtOnce(ctx, a, domain) {
  const country = a.actor?.country; if (a.actor?.kind !== 'government' || !ctx.state.countries[country] || ctx.state.countries[country].isPlayer || OUTSIDE.includes(a.type)) return
  for (const m of jointPartners(ctx, country, domain)) if (ctx.state.countries[m].isPlayer && !(D(ctx).joint ?? []).some(e => e.by === country && e.member === m && sameDecision(e.order, a)))
    (D(ctx).joint ??= []).push({ id: ctx.nextId('jd'), by: country, member: m, domain, order: { type: a.type, params: structuredClone(a.params ?? {}) }, turn: ctx.state.meta.turn, vetoed: false, atOnce: true }) }

/** Step 7: a decision left alone is forgotten once it had its turn, a vetoed one after some turns. */
export function expireJoint(ctx) { const log = D(ctx).joint; if (log?.length) D(ctx).joint = log.filter(e => ctx.state.meta.turn - e.turn < (e.vetoed ? confKey(ctx, 'conf.vetoLasts') : 1)) }

/** Orders of AI Countries that waited for the player and were left alone: they are given again, in place of an equal one planned this turn. */
export const heldOrders = ctx => (D(ctx)?.joint ?? []).filter(e => !e.vetoed && !e.atOnce && e.turn < ctx.state.meta.turn && ctx.state.countries[e.by] && !ctx.state.countries[e.by].isPlayer).map(e => ({ id: `joint.${e.id}`, actor: { kind: 'government', country: e.by }, ...structuredClone(e.order) }))

export function registerConfederationActions(reg) {
  // `early`: it runs before the other orders of the turn, so that it meets the decision it is about
  reg.register({ id: 'vetoJoint', module: 'diplomacy', class: 'event', early: true, gateDomain: () => null, defaultVisibility: 'public', costs: () => [],
    validate: (ctx, a) => ((D(ctx).joint ?? []).some(e => e.id === a.params?.id && e.member === a.actor.country && !e.vetoed && !e.atOnce) ? { ok: true } : { ok: false, reasons: ['no such decision waits for you'] }),
    apply: (ctx, a) => { const e = D(ctx).joint.find(x => x.id === a.params.id); e.vetoed = true; e.turn = ctx.state.meta.turn; addReputation(ctx, e.by, e.member, -confKey(ctx, 'conf.vetoMark'), 'joint-veto') } }) }
