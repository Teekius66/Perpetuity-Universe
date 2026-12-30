// client/problems.js — what waits for a decision of the player's Country, for the button "Session" in the top bar (ui__kb, Shell: NextProblem). Derived only.
import { isPeace, otherOf, sideOf } from '../modules/diplomacy/negotiation.js'
import { answeredByPlayer, debateGroups, lawFails, topicName } from './debateScreen.js'
import { openConsents } from '../modules/diplomacy/consent.js'
import { bodyName } from './lawWords.js'
import { namer } from './negotiationScreen.js'

const sentBy = (client, me) => client.orders.filter(o => o.actor?.kind === 'government' && o.actor.country === me)
/** Is an answer of `me` to the session `n` already among the orders of this turn? */
export const answeredThisTurn = (client, me, n) => sentBy(client, me).some(o => ['sendTerms', 'acceptTerms', 'withdrawNegotiation', 'putTerm'].includes(o.type) && (o.params.id === n.id || (o.params.war && o.params.war === n.war) || (!isPeace(n) && o.params.with === otherOf(n, me))))
/** Is an answer to the offer `id` among them? */
export const offerAnswered = (client, me, id) => sentBy(client, me).some(o => o.type === 'answerProposal' && o.params.id === id)

/** The answer among them to the question of consent `id`, or undefined. */
export const consentAnswered = (client, me, id) => sentBy(client, me).find(o => o.type === 'answerConsent' && o.params.id === id)

/** The problems of `me`, most urgent first: [{key, text, screen}]. `screen` = ['talks', {id} | {with}] | ['debate', question key] | ['war', call id] | ['consents', question id].
 *  Peace Conferences and talks where the other side has put something and you have neither signed nor sent an answer this turn (an empty table is left out), offers made outside the talks, and debates on a Question that has no draft saved with the button and no accepted package yet. One package answers every debate with its deadline, also one that joined it later (designer 2026-12-29). Last come your own laws in debate that would fail if the vote were taken now; they are new every turn (designer 2026-12-29).
 *  A problem stays until it is decided: looking at it changes nothing here. `words(act)` = a law in words. */
export function problemsOf(client, me, words = a => a.type) {
  const S = client.state, D = S.diplomacy, N = namer(S), out = []
  const key = n => `talks:${n.id}:${n.terms[sideOf(n, otherOf(n, me))].map(t => t.id).join()}`      // new terms make it a new problem
  const open = Object.values(D.negotiations ?? {}).filter(n => n.state === 'open' && sideOf(n, me) && n.terms[sideOf(n, otherOf(n, me))].length && !n.accepted[sideOf(n, me)] && !answeredThisTurn(client, me, n))
  for (const n of open.filter(isPeace)) out.push({ key: key(n), text: `Peace Conference with ${N(otherOf(n, me))}`, screen: ['talks', { id: n.id }] })
  for (const n of open.filter(n => !isPeace(n))) out.push({ key: key(n), text: `Negotiation with ${N(otherOf(n, me))}`, screen: ['talks', { id: n.id }] })
  for (const p of D.proposals ?? []) if (p.status === 'pending' && p.to === me && !offerAnswered(client, me, p.id)) out.push({ key: `offer:${p.id}`, text: `Offer from ${N(p.from)}`, screen: ['talks', { with: p.from }] })
  for (const c of D.calls ?? []) if (c.state === 'open' && c.to === me && c.answer === undefined && !sentBy(client, me).some(o => o.type === 'answerCall' && o.params.id === c.id)) out.push({ key: `call:${c.id}`, text: `Call to war from ${N(c.by)}`, screen: ['war', c.id] })
  for (const c of openConsents(client.viewCtx(), me)) if (!consentAnswered(client, me, c.id)) out.push({ key: `consent:${c.id}`, text: `Your consent is asked by ${N(c.of)}`, screen: ['consents', c.id] })
  for (const g of debateGroups(client, me)) { const fresh = g.issues.filter(q => !q.law); if (!fresh.length || fresh.some(q => answeredByPlayer(client, q.key, me))) continue
    out.push({ key: `debate:${fresh[0].key}`, text: `Question: ${[...new Set(fresh.map(q => topicName(q.need)))].join(', ')}`, screen: ['debate', fresh[0].key] }) }
  for (const q of debateGroups(client, me).flatMap(g => g.issues)) if (q.law && lawFails(client, me, q.key)) { const d = S.polity.debate[q.key]
    out.push({ key: `law:${q.key}:${S.meta.turn}`, text: `Your law would fail in the ${bodyName(d.assemblies ?? d.assembly)}: ${words(q.law)}`, screen: ['debate', q.key] }) }
  return out }

/** The next problem to show: the most urgent one not shown yet; when all were shown it starts over. `shown` = keys shown in this round, kept by the caller and changed here. */
export function nextProblem(list, shown) {
  if (!list.length) return null
  if (list.every(p => shown.has(p.key))) shown.clear()
  const p = list.find(x => !shown.has(x.key)); shown.add(p.key); return p }
