// diplomacy/warCalls.js — Call to war and Intervene in war between Countries bound by a treaty (diplomacy__kb, Calls to war; designer 2026-12-29). The numbers are proposed.
// A call is asked at step 2 and answered at step 7: an AI Country answers at once, the player within `treaty.proposalTTL` turns, after which it counts as refused. Whoever joins fights every enemy of the side it joins, from the next turn on.
// state.diplomacy.calls = [{id, by, to, war, turn, state: 'open' | 'joined' | 'refused' | 'void', reason?, answer?, closed?}], kept for `call.every` turns after it was closed.
import { gate } from '../../engine/engine.js'
import { D, treatiesOf, isCountry, sum } from './common.js'
import { addReputation, power, warForbidden } from './readouts.js'
import { regard } from './rivalry.js'
import { ceaseTalks } from './treaties.js'

export const CALL_DEFAULTS = { 'call.yes': 0.3, 'call.opinion': 0.3, 'call.odds': 1, 'call.busy': 0.5, 'call.attacked': 0.2, 'call.refused': 0.3, 'call.kept': 0.3, 'call.every': 8,
  'call.tie.Coalition': 0.2, 'call.tie.Guarantee': 0.2, 'call.tie.Defensive': 0.3, 'call.tie.StandingOffensive': 0.6, 'call.tie.Confederation': 0.5, 'call.tie.Dependency': 0.4 }
export const callKey = (ctx, k) => ctx.ruleset?.tuning?.[k]?.value ?? CALL_DEFAULTS[k]
const W = ctx => ctx.state.war.wars, rootOf = w => w.chainedFrom ?? w.id, live = w => w && !w.ended && !w.internal
const enemyOf = (w, c) => (w.a === c ? w.b : w.a), has = (w, c) => w.a === c || w.b === c
const fail = reason => ({ ok: false, reasons: [reason] })

/** The strongest bond that lets two Countries call each other to war: a key of `call.tie.*`, or null (a promise of neutrality is none). */
export function warTie(ctx, x, y) {
  const found = treatiesOf(ctx).filter(t => (t.kind === 'Dependency' ? (t.overlord === x && t.subject === y) || (t.overlord === y && t.subject === x) : ['Alliance', 'Confederation'].includes(t.kind) && t.tier !== 'BenevolentNeutrality' && t.parties.includes(x) && t.parties.includes(y))).map(t => (t.kind === 'Alliance' ? t.tier : t.kind))
  return found.sort((p, q) => callKey(ctx, `call.tie.${q}`) - callKey(ctx, `call.tie.${p}`) || (p < q ? -1 : 1))[0] ?? null }

/** The wars of the whole conflict in which `side` fights, and who is in it: {wars, friends, foes}. */
export function conflictOf(ctx, war, side) {
  const wars = W(ctx).filter(w => live(w) && rootOf(w) === rootOf(war)), foes = [...new Set(wars.filter(w => has(w, side)).map(w => enemyOf(w, side)))]
  return { wars, foes, friends: [...new Set([side, ...wars.filter(w => foes.includes(w.a) || foes.includes(w.b)).map(w => (foes.includes(w.a) ? w.b : w.a))])].filter(c => !foes.includes(c)) } }

/** Why `joiner` cannot enter `war` beside `side` now, or null. */
export function joinFault(ctx, joiner, side, warId) {
  const war = W(ctx).find(w => w.id === warId)
  if (!isCountry(ctx, joiner) || !isCountry(ctx, side) || joiner === side) return 'name another Country'
  if (!live(war) || !has(war, side)) return 'no such war'
  if (!warTie(ctx, joiner, side)) return 'only an ally, a confederate, an overlord or a dependency can fight beside it'
  const { foes } = conflictOf(ctx, war, side), enemies = c => W(ctx).filter(w => live(w) && has(w, c)).map(w => enemyOf(w, c)), mine = enemies(joiner)
  if (foes.includes(joiner) || mine.includes(side)) return 'it fights on the other side'
  if (foes.every(f => mine.includes(f))) return 'it is already in this war'
  return foes.some(f => !mine.includes(f) && !warForbidden(ctx, joiner, f)) ? null : 'a treaty forbids this war (denounce it first)' }

/** `joiner` enters the war beside `side`, against every enemy of that side its treaties let it fight. Returns the ids of the new wars. */
export function enterWar(ctx, joiner, side, warId) {
  if (joinFault(ctx, joiner, side, warId)) return []
  const war = W(ctx).find(w => w.id === warId), made = []
  for (const foe of conflictOf(ctx, war, side).foes) {
    const own = W(ctx).find(w => live(w) && has(w, side) && has(w, foe) && rootOf(w) === rootOf(war))
    if (warForbidden(ctx, joiner, foe) || W(ctx).some(w => live(w) && has(w, joiner) && has(w, foe))) continue
    const id = ctx.nextId('w'), attack = own.a === side
    W(ctx).push({ id, a: attack ? joiner : foe, b: attack ? foe : joiner, active: false, startedTurn: ctx.state.meta.turn, chained: true, chainedFrom: rootOf(war), joined: joiner }); made.push(id)
    ctx.schedule({ dueTurnOffset: 1, dueStep: 4, kind: 'war.hostilitiesBegin', payload: { war: id } }) }
  if (made.length) { ctx.bump(); ceaseTalks(ctx) }
  return made }

/** How an AI Country weighs a call: {yes, score, parts: [{id, value}]}, the parts being tie, caller, enemy, odds, busy, attacked. */
export function callWeight(ctx, by, to, warId) {
  const war = W(ctx).find(w => w.id === warId), tie = warTie(ctx, to, by), K = k => callKey(ctx, `call.${k}`); if (!live(war) || !tie) return { yes: false, score: 0, parts: [] }
  const { foes, friends } = conflictOf(ctx, war, by), strength = c => ctx.derive.diplomacy?.power?.(c) ?? power(ctx, c), us = sum([...new Set([...friends, to])].map(strength)), them = sum(foes.map(strength)), clamp = x => Math.max(-1, Math.min(1, x))
  const parts = [{ id: 'tie', value: K(`tie.${tie}`) }, { id: 'caller', value: K('opinion') * clamp(regard(ctx, to, by)) }, { id: 'enemy', value: -K('opinion') * clamp(sum(foes.map(f => regard(ctx, to, f))) / Math.max(1, foes.length)) },
    { id: 'odds', value: us + them > 0 ? K('odds') * (us / (us + them) - 0.5) : 0 }, { id: 'busy', value: W(ctx).some(w => live(w) && has(w, to) && rootOf(w) !== rootOf(war)) ? -K('busy') : 0 }, { id: 'attacked', value: W(ctx).find(w => w.id === rootOf(war))?.b === by ? K('attacked') : 0 }]
  const score = sum(parts.map(p => p.value)); return { yes: score >= K('yes'), score, parts } }

const joinOrder = (by, to, war) => ({ id: `call.${war}.${to}`, actor: { kind: 'government', country: to }, type: 'interveneInWar', params: { target: by, war } })
/** What an AI Country would answer now: {yes, why: 'veto' | part id | a reason, null when it joins}. */
export function callAnswer(ctx, by, to, war) {
  const fault = joinFault(ctx, to, by, war); if (fault) return { yes: false, why: fault }
  const w = callWeight(ctx, by, to, war); if (!w.yes) return { yes: false, why: [...w.parts].sort((x, y) => x.value - y.value)[0]?.id ?? 'tie' }
  return ctx.module?.('polity')?.gateHolders && gate(ctx, joinOrder(by, to, war)).blocked ? { yes: false, why: 'veto' } : { yes: true, why: null } }

export const openCall = (ctx, by, to, war) => (D(ctx).calls ?? []).find(c => c.state === 'open' && c.by === by && c.to === to && c.war === war)
/** Step 7: the calls of this turn are answered. A refusal lowers the caller's belief in the one who refused; an ally that comes is believed more. */
export function resolveCalls(ctx) {
  const turn = ctx.state.meta.turn
  for (const c of D(ctx).calls ?? []) { if (c.state !== 'open') continue
    const close = (state, reason) => { c.state = state; c.closed = turn; if (reason) c.reason = reason }, fault = joinFault(ctx, c.to, c.by, c.war)
    if (fault) { close(fault === 'it is already in this war' ? 'joined' : 'void', fault); continue }
    const player = ctx.state.countries[c.to].isPlayer; if (player && c.answer === undefined && turn - c.turn < ctx.T('treaty.proposalTTL')) continue
    const a = player ? { yes: c.answer === true, why: null } : callAnswer(ctx, c.by, c.to, c.war)
    if (a.yes) { enterWar(ctx, c.to, c.by, c.war); addReputation(ctx, c.by, c.to, callKey(ctx, 'call.kept'), 'answered-call'); close('joined') }
    else { addReputation(ctx, c.by, c.to, -callKey(ctx, 'call.refused'), 'refused-call'); close('refused', a.why) } }
  if (D(ctx).calls) D(ctx).calls = D(ctx).calls.filter(c => c.state === 'open' || turn - c.closed < callKey(ctx, 'call.every')) }

/** AI Countries at war against a stronger side call one tied Country each turn: one that would come, or the player's. Nobody is called twice within `call.every` turns. */
export function aiCallOrders(ctx) {
  const out = [], C = ctx.state.countries, turn = ctx.state.meta.turn, strength = c => ctx.derive.diplomacy?.power?.(c) ?? power(ctx, c)
  for (const me of Object.keys(C).sort()) { if ((ctx.onlyCountry && me !== ctx.onlyCountry) || C[me].isPlayer || !isCountry(ctx, me)) continue
    for (const w of W(ctx).filter(w => live(w) && w.active && has(w, me)).sort((x, y) => (x.id < y.id ? -1 : 1))) {
      const { foes, friends } = conflictOf(ctx, w, me); if (sum(friends.map(strength)) >= sum(foes.map(strength))) continue
      const to = Object.keys(C).sort().find(c => c !== me && !(D(ctx).calls ?? []).some(x => x.by === me && x.to === c) && !joinFault(ctx, c, me, w.id) && (C[c].isPlayer || callAnswer(ctx, me, c, w.id).yes)); if (!to) continue
      out.push({ id: `ai.${me}.call.${to}.${turn}`, actor: { kind: 'government', country: me }, type: 'callToWar', params: { target: to, war: w.id } }); break } }
  return out }

const warCost = (ctx, a, key) => ({ cost: 0.3 * Math.min(1, (ctx.state.polity.cells[key]?.warHarm ?? 0) + 0.3), relief: 0 })
export function registerWarCallActions(reg) {
  const base = { module: 'diplomacy', class: 'event', defaultVisibility: 'public', costs: () => [] }, find = (ctx, a) => (D(ctx).calls ?? []).find(c => c.id === a.params?.id && c.to === a.actor.country && c.state === 'open')
  reg.register({ ...base, id: 'callToWar', gateDomain: () => null,
    validate: (ctx, a) => { const { target, war } = a.params ?? {}, me = a.actor.country, why = joinFault(ctx, target, me, war); return why ? fail(why) : (D(ctx).calls ?? []).some(c => c.by === me && c.to === target && c.war === war) ? fail('you have called them to this war lately') : { ok: true } },
    apply: (ctx, a) => { const { target, war } = a.params, me = a.actor.country; if (openCall(ctx, me, target, war)) return; (D(ctx).calls ??= []).push({ id: ctx.nextId('call'), by: me, to: target, war, turn: ctx.state.meta.turn, state: 'open' }) } })
  reg.register({ ...base, id: 'interveneInWar', gateDomain: () => 'war', impact: warCost, axisLoads: { ruthlessness_restraint: 1 },
    validate: (ctx, a) => { const why = joinFault(ctx, a.actor.country, a.params?.target, a.params?.war); return why ? fail(why) : { ok: true } },
    apply: (ctx, a) => { enterWar(ctx, a.actor.country, a.params.target, a.params.war) } })
  reg.register({ ...base, id: 'answerCall', gateDomain: (ctx, a) => (a.params?.accept ? 'war' : null), impact: warCost,
    validate: (ctx, a) => { const c = find(ctx, a); if (!c) return fail('no such call to you'); const why = a.params.accept ? joinFault(ctx, c.to, c.by, c.war) : null; return why ? fail(why) : { ok: true } },
    apply: (ctx, a) => { const c = find(ctx, a); if (c) c.answer = !!a.params.accept } })
}
