// diplomacy/alliedPeace.js — the allies of a side in a Peace Conference: their demands, the joint peace and the separate peace (diplomacy__kb, Negotiation Session; war__kb, Peace Conference; 2026-12-27).
// Allies = the Countries of the same war (a war and those chained to it) that fight the same enemy. Demands are derived; a supported demand is a term with `spec.onBehalf`.
import { D, sum } from './common.js'
import { addReputation, grantCB, armyMen } from './readouts.js'

export const ALLY_DEFAULTS = { 'peace.separate.rep': 0.6, 'peace.separate.cb': 1, 'peace.ally.cap': 0.75 }
export const allyKey = (ctx, k) => ctx.ruleset?.tuning?.[k]?.value ?? ALLY_DEFAULTS[k]
const rootOf = w => w.chainedFrom ?? w.id
const live = w => w.active && !w.ended && !w.internal
/** The wars of the allies of `me` against the enemy of war `w`: [{country, war}]. */
export function alliesIn(ctx, w, me) {
  if (!w || w.internal) return []
  const enemy = w.a === me ? w.b : w.a
  return ctx.state.war.wars.filter(x => live(x) && x.id !== w.id && rootOf(x) === rootOf(w) && [x.a, x.b].includes(enemy)).map(x => ({ country: x.a === enemy ? x.b : x.a, war: x })).filter(x => x.country !== me && ctx.state.countries[x.country]) }

/** What `ally` wants from `enemy`: [{kind, ..., class, onBehalf}], as terms of the conference. The player's own Country hands over no list. */
export function demandsOf(ctx, ally, enemy) {
  if (ctx.state.countries[ally]?.isPlayer) return []
  const P = ctx.state.world.provinces, held = Object.keys(ctx.state.war.occupations).filter(p => ctx.state.war.occupations[p].occupier === ally && P[p]?.owner === enemy).sort((x, y) => (P[y].population ?? 0) - (P[x].population ?? 0) || (x < y ? -1 : 1))
  const nations = ctx.state.countries[ally].titularNations ?? [], claimed = new Set((D(ctx).claims ?? []).filter(c => c.holder === ally).map(c => c.province))
  const kin = p => P[p].population > 0 && sum(nations.map(n => ctx.derive.worldmap.presence?.(p, n) ?? 0)) / P[p].population >= ctx.T('cb.nationalism.share')
  let must = held.filter(p => claimed.has(p) || kin(p)); if (!must.length) must = held.slice(0, 1)
  const cede = (p, klass) => ({ kind: 'Cede', province: p, recipient: ally, axes: [], class: klass, onBehalf: ally }), foe = armyMen(ctx, enemy)
  return [...must.map(p => cede(p, 'obligatory')), ...held.filter(p => !must.includes(p)).map(p => cede(p, 'optional')),
    ...(foe > armyMen(ctx, ally) ? [{ kind: 'Demand', axes: [{ axis: 'MilitaryCap', terms: { maxMen: Math.max(100, Math.round(foe * allyKey(ctx, 'peace.ally.cap') / 100) * 100) } }], class: 'optional', onBehalf: ally }] : [])] }
/** The demands of every ally of `me` in war `w`: [{country, war, demands}]. */
export const alliedDemands = (ctx, w, me) => alliesIn(ctx, w, me).map(({ country, war }) => ({ country, war: war.id, demands: demandsOf(ctx, country, w.a === me ? w.b : w.a) }))
/** The obligatory ones, by ally: what the signer is held to (`negotiation.asks`). Every ally is named, one without demands with an empty list. */
export const obligatoryAsks = (ctx, w, me) => Object.fromEntries(alliedDemands(ctx, w, me).map(x => [x.country, x.demands.filter(d => d.class === 'obligatory').map(d => d.province)]))
/** Which allies `provinces` (Map province -> recipient) leaves out: [country]. */
export const unmetAllies = (ctx, asks, given) => Object.keys(asks).filter(c => ctx.state.countries[c]?.isPlayer || asks[c].some(p => given.get(p) !== c))

/** After the peace of war `w`: allies whose obligatory demands are in it stop fighting too; the others fight on, one of them leads the war if a main side left it, and they hold it against the signer.
 *  `asks` = {[signer]: {[ally]: [province]}}, `given` = Map province -> recipient. Returns [{side, country, joint}]. */
export function settleAllies(ctx, w, asks, given) {
  const out = [], wars = ctx.state.war.wars, left = []
  for (const me of [w.a, w.b]) { const enemy = w.a === me ? w.b : w.a, unmet = unmetAllies(ctx, asks[me] ?? {}, given)
    for (const c of Object.keys(asks[me] ?? {})) { const own = wars.find(x => live(x) && [x.a, x.b].includes(c) && [x.a, x.b].includes(enemy)); if (!own) continue
      const joint = !unmet.includes(c); out.push({ side: me, country: c, joint })
      if (joint) { ctx.services.war.enactPeace(own, { cede: [], treaties: [] }); own.result = 'joint-peace' }
      else { left.push(own); addReputation(ctx, c, me, -allyKey(ctx, 'peace.separate.rep'), 'separate-peace'); grantCB(ctx, c, me, 'Grievance', 'separate-peace', allyKey(ctx, 'peace.separate.cb')) } } }
  if (left.length && !w.chainedFrom) {                                                     // a main side made peace: the strongest ally that did not takes its place
    const men = x => armyMen(ctx, [x.a, x.b].find(c => c !== w.a && c !== w.b) ?? x.a), lead = [...left].sort((x, y) => men(y) - men(x) || (x.id < y.id ? -1 : 1))[0]
    delete lead.chained; delete lead.chainedFrom; lead.leads = w.id
    for (const x of wars) if (x.chainedFrom === w.id && x.id !== lead.id) x.chainedFrom = lead.id }
  return out }

/** A signed peace that did not come about: `state.diplomacy.failedPeace[war]` = {turn, side, why: 'veto' | 'their-veto' | 'unsigned', holders?}. */
export function notePeaceFailed(ctx, war, entry) { (D(ctx).failedPeace ??= {})[war] = { turn: ctx.state.meta.turn, ...entry } }
export const clearPeaceFailed = (ctx, war) => { if (D(ctx).failedPeace) delete D(ctx).failedPeace[war] }
