// Rule 8 (designer 2026-12-29): a conference is opened only by a Country that has demands the enemy would accept, gives something up, or after a long standstill; its terms are on the table from the start (`sendTerms`).
// ai/aiPeace.js — AI-War's Peace Conference hooks (ai_war__kb, Peace Conference rev 1, PROPOSED 2026-12-04; spec: ai_war__spec.md). WRITTEN, NOT YET RUN.
// The AI opens a Peace Conference and puts its demands with the same orders a player has (`openPeaceConference`, `putTerm`). Its sign-off, optional-term choices and walk-out are Diplomacy's automatic step 7 (the sign-off is checked against the `war` Veto there).
// No stored state: the withdrawal cooldown is read from the closed sessions Diplomacy keeps. The enemy's `peace_evaluation` is read exactly, as the negotiation meter shows it in alpha (an estimate once fog of war exists).
import { approves } from '../../kernel/stance.js'
import { peaceTerms, tableOf, classOf, otherOf } from '../diplomacy/negotiation.js'

export const AI_PEACE_DEFAULTS = { 'ai.peace.cooldown': 3, 'ai.peace.soften': 2, 'ai.peace.standstill': 8 }
export const peaceKey = (ctx, k) => ctx.ruleset?.tuning?.[k]?.value ?? AI_PEACE_DEFAULTS[k]
const NO_TERMS = { cede: [], treaties: [] }
const pop = (ctx, p) => ctx.state.world.provinces[p]?.population ?? 0
const valid = (ctx, order) => { try { return ctx.registry.get(order.type).validate(ctx, order).ok !== false } catch { return false } }
const gov = country => ({ kind: 'government', country })

/** Would `cid` sign a white peace as things stand? */
export const weary = (ctx, cid, enemy) => approves(ctx.derive.war.peaceEvaluation(cid, enemy, NO_TERMS), ctx)

/** Provinces of `enemy` that `cid` occupies, the most populous first (ties by id). */
export const occupiedEnemy = (ctx, cid, enemy) => Object.entries(ctx.state.war.occupations ?? {})
  .filter(([p, o]) => o?.occupier === cid && ctx.state.world.provinces[p]?.owner === enemy).map(([p]) => p)
  .sort((x, y) => pop(ctx, y) - pop(ctx, x) || (x < y ? -1 : x > y ? 1 : 0))

/** The largest set of cessions of occupied provinces (obligatory, to `cid`) the enemy would sign now, on top of the obligatory terms already on the table `n` (null = no session yet).
 *  Greedy in `occupiedEnemy` order: a province that does not fit is skipped, later ones are still tried. */
export function demands(ctx, cid, enemy, n) {
  const pair = n ?? { a: cid, b: enemy }, base = n ? tableOf(n).filter(t => classOf(t) === 'obligatory') : [], set = []
  const asTerm = p => ({ by: cid, spec: { kind: 'Cede', province: p, recipient: cid, class: 'obligatory' } })
  for (const p of occupiedEnemy(ctx, cid, enemy)) {
    if (base.some(t => t.spec.kind === 'Cede' && t.spec.province === p)) continue            // already on the table
    const trial = [...base, ...set.map(asTerm), asTerm(p)]
    if (approves(ctx.derive.war.peaceEvaluation(enemy, cid, peaceTerms(pair, trial)), ctx)) set.push(p) }
  return set }

/** The provinces of `cid` a weary `cid` would give up of those the enemy occupies, the least populous first, until the enemy would sign: [] when it is not weary, holds everything, or the enemy would sign without them. */
export function concessions(ctx, cid, enemy, n) {
  if (!weary(ctx, cid, enemy)) return []
  const pair = n ?? { a: cid, b: enemy }, base = n ? tableOf(n).filter(t => classOf(t) === 'obligatory') : [], set = [], asTerm = p => ({ by: cid, spec: { kind: 'Cede', province: p, recipient: enemy, class: 'obligatory' } })
  const signs = (who, other, ps) => approves(ctx.derive.war.peaceEvaluation(who, other, peaceTerms(pair, [...base, ...ps.map(asTerm)])), ctx)
  for (const p of occupiedEnemy(ctx, enemy, cid).reverse()) {
    if (signs(enemy, cid, set)) break
    if (!base.some(t => t.spec.kind === 'Cede' && t.spec.province === p) && signs(cid, enemy, [...set, p])) set.push(p) }
  return set }
/** What `cid` brings to the table now: its demands, else what it gives up. */
const termsOf = (ctx, cid, enemy, n) => { const ask = demands(ctx, cid, enemy, n), cede = (ps, recipient) => ps.map(province => ({ kind: 'Cede', province, recipient, axes: [], class: 'obligatory' })); return ask.length ? cede(ask, cid) : cede(concessions(ctx, cid, enemy, n), enemy) }

/** The Cede terms `cid` has on the table `n` that should come off (ai_war__kb Peace Conference, Peace Conference rev 2, PROPOSED 2026-12-20):
 *  retract = every term whose province `cid` no longer occupies; soften = when the enemy still would not sign the obligatory table and a term of `cid` is at least `ai.peace.soften` turns old,
 *  the least populous one (ties by id), one per turn. Once terms are gone `demands` puts back only what the enemy would sign, so nothing loops. */
export function retractions(ctx, cid, enemy, n) {
  const turn = ctx.state.meta.turn, all = tableOf(n).filter(t => t.by === cid && t.spec.kind === 'Cede' && classOf(t) === 'obligatory'), mine = all.filter(t => t.spec.recipient === cid)
  const held = new Set(occupiedEnemy(ctx, cid, enemy)), theirs = new Set(occupiedEnemy(ctx, enemy, cid)), lost = all.filter(t => !(t.spec.recipient === cid ? held : theirs).has(t.spec.province)); if (lost.length) return lost      // an offer lapses with the occupation too
  if (!mine.some(t => turn - (t.turn ?? turn) >= peaceKey(ctx, 'ai.peace.soften'))) return []
  const table = tableOf(n).filter(t => classOf(t) === 'obligatory')
  if (approves(ctx.derive.war.peaceEvaluation(enemy, cid, peaceTerms(n, table)), ctx)) return []
  return [[...mine].sort((x, y) => pop(ctx, x.spec.province) - pop(ctx, y.spec.province) || (x.id < y.id ? -1 : 1))[0]] }

export function aiPeaceOrders(ctx) {
  const out = [], turn = ctx.state.meta.turn, N = Object.values(ctx.state.diplomacy?.negotiations ?? {}), C = ctx.state.countries
  for (const w of ctx.state.war.wars) {
    if (!w.active || w.ended || w.internal || !C[w.a] || !C[w.b]) continue
    const sessions = N.filter(n => n.kind === 'peace' && n.war === w.id), open = sessions.find(n => n.state === 'open')
    const sides = [w.a, w.b].filter(c => !C[c].isPlayer && !C[c].mergedInto).sort(), enemyOf = c => (c === w.a ? w.b : w.a)
    if (open) {
      for (const cid of sides) {
        const off = retractions(ctx, cid, enemyOf(cid), open)
        if (off.length) { for (const t of off) out.push({ id: `ai.${cid}.peace.retract.${t.id}.${turn}`, actor: gov(cid), type: 'removeTerm', params: { id: open.id, termId: t.id } }); continue }
        if (tableOf(open).some(t => t.by === cid)) continue                                      // proposed already: not asked again
        for (const term of termsOf(ctx, cid, enemyOf(cid), open)) {
          const order = { id: `ai.${cid}.peace.term.${open.id}.${term.province}.${turn}`, actor: gov(cid), type: 'putTerm', params: { id: open.id, term } }
          if (valid(ctx, order)) out.push(order) } }
      continue }
    if (sessions.some(n => n.state === 'withdrawn' && turn - (n.closed ?? -Infinity) < peaceKey(ctx, 'ai.peace.cooldown'))) continue
    for (const cid of sides) {
      const enemy = enemyOf(cid), put = termsOf(ctx, cid, enemy, null)
      // with nothing to put: a weary Country gives back what it holds, or both have stood still for long enough
      if (!put.length && !(weary(ctx, cid, enemy) && (occupiedEnemy(ctx, cid, enemy).length || turn - (w.startedTurn ?? turn) >= peaceKey(ctx, 'ai.peace.standstill')))) continue
      const order = put.length ? { id: `ai.${cid}.peace.open.${turn}`, actor: gov(cid), type: 'sendTerms', params: { war: w.id, put } } : { id: `ai.${cid}.peace.open.${turn}`, actor: gov(cid), type: 'openPeaceConference', params: { war: w.id } }
      if (valid(ctx, order)) { out.push(order); break } } }
  return out }
