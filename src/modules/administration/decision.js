// administration/decision.js — resolution of a debate by decision (kb administration__kb.md, Assembly Queue, "Resolution by decision", designer 2026-11-24; the object confirmed 2026-11-25)
// and the entitlement size measure (kb internal_politics__kb.md, Entitlement loss: `entitlement_loss_size` / `entitlement_gain_size` = the cost / relief of an act's `impact` on a cell).
//
// A debated Question can be decided on ANY turn of its debate when (a) more than half of the voting Weight (`decision.majority`) supports the Government's answer, two thirds when a holder of a weak Veto refuses it, and (b) no holder of a strong Veto refuses it (designer 2026-12-28).
// The answer is `polity.debate[key].proposal = {act: {type, params}, turn}` (event `proposeAnswer`, actions.js). Checked at step 6 for every open debate that has one; an adopted act is queued in
// `state.admin.answers` and the engine runs it as an ordinary Government action at the NEXT step 2 (resolveTurn); the debate ends RESOLVED (`decided`): no expiry modifier, the freeze ends, the slot frees.
import { expiryModifier } from '../polity/step.js'
import { scopeCtx } from './module.js'
import { covers } from '../../kernel/scope.js'
import { domainsOfAct, freeDomainsOf, gate } from '../../engine/engine.js'
import { stance, approves } from '../../kernel/stance.js'
import { parseCellKey } from '../../kernel/ids.js'
import { addressed, factionOf, countryOf, debateLength, extendedNow } from './step.js'
import { parseAssembly } from './queue.js'
import { sits } from '../polity/say.js'
import { bindsFor, passOver, voteOn } from './assembly.js'
const sum = a => a.reduce((s, x) => s + x, 0)

/** Does this package address the Question? A measure reaches a raising cell when it relieves it (tax cut, Right granted, Duty lifted) or, for a material need, supplies or cheapens a good of that need.
 *  Addressed = the reached cells hold at least half of the raisers' Weight. */
export function addresses(ctx, q, country, acts) {
  const goods = new Set((ctx.ruleset.consumption?.[ctx.ruleset.needs[q.need]?.tier] ?? []).flatMap(c => c.any)), reached = new Set(), sc = scopeCtx(ctx, country)
  const reach = test => { for (const k of q.cells) if (test(k)) reached.add(k) }, inScope = scope => k => covers(scope ?? { kind: 'empire' }, k, sc)
  for (const x of acts) {
    const a = { actor: { kind: 'government', country }, type: x.type, params: x.params ?? {}, visibility: 'public' }, t = ctx.registry.types.has(x.type) ? ctx.registry.get(x.type) : null, p = a.params
    if (t?.impact) reach(k => t.impact(ctx, a, k).relief > 0)
    if (!goods.size) continue
    if ((x.type === 'setSubsidy' && p.perUnit > 0) || (x.type === 'setPriceBand' && p.ceiling != null) || (x.type === 'setTariff' && p.good && p.rate < tariffNow(ctx, country, p.good, p.border))) { if (goods.has(p.good)) reach(() => true) }
    else if (x.type === 'governmentGrant' && goods.has(p.good)) reach(inScope(p.scope))
    else if (x.type === 'grantWealth' || x.type === 'forgiveDebts') reach(p.scope ? inScope(p.scope) : k => (p.cell ? k === p.cell : parseCellKey(k).region === p.region)) }
  const weight = list => sum(list.map(k => ctx.derive.polity.weight(k)))
  return reached.size > 0 && weight([...reached]) >= weight(q.cells) / 2 }

/** The rate in force on a good at the external border (the default) or between the Country's own Regions. */
const tariffNow = (ctx, country, good, border) => { const e = ctx.state.economy, [own, all] = border === 'internal' ? [e?.internalGoodTariffs, e?.internalTariffs] : [e?.goodTariffs, e?.tariffs]; return own?.[country]?.[good] ?? all?.[country] ?? 0 }

/** The measures of a proposal: a package (`acts`) or one act. */
export const actsOf = p => p?.acts ?? (p?.act ? [p.act] : [])
/** Persuasion can go along in a package (designer 2026-12-28), but it is no measure to vote on: nobody votes on it and no Veto covers it. */
export const isPersuasion = x => x?.type === 'persuade'

/** A measure of a debate as the Government action it becomes. `answerOf` marks it: a grant above what the Government holds is then a promise, not an error. */
export const debateAct = (country, key, x) => ({ actor: { kind: 'government', country }, type: x.type, params: x.params ?? {}, visibility: 'public', answerOf: key })
/** Who refuses a measure by a strong Veto as the state stands: cell keys and, for a foreign Veto, Countries. [] = nobody. A weak Veto is no verdict on a measure: it raises the vote the package needs (`voteOn`). Asked once, when the measure is put in the draft; the draft keeps the answer. */
export function vetoOf(ctx, country, key, x) {
  const a = debateAct(country, key, x); if (!ctx.registry.types.has(a.type)) return []
  const g = gate(ctx, a); return [...(g.strong ?? []), ...(g.foreign ?? [])] }

/** The weak Vetoes that still stop a package in these debates: {weak, share, need}; none once the vote overrides them. */
export function weakVeto(ctx, ds, acts) { const v = voteOn(ctx, ds, acts); return { weak: v.passes ? [] : v.weak, share: v.share, need: v.need } }

/** The Government sets aside what the vote decided, before it takes effect (order `overruleDecision`). Those who voted for it lose what it would have given them; toward the holders of a binding seat it is also unlawful. Returns who minds. */
export function overrule(ctx, country, key, id) {
  const D = ctx.state.polity.debate, d = D[key], polity = ctx.module('polity'), { ids } = d.decided, same = Object.values(D).filter(x => x.decided?.ids?.[0] === ids[0]), acts = actsOf(d.proposal).map((x, i) => ({ ...debateAct(country, key, x), id: `${id}.${i}` })), minds = new Set()
  for (const x of same) { const { voters } = voteOn(ctx, x, acts)
    for (const { cell, yes } of voters) { if (!yes || minds.has(cell)) continue
      const lost = sum(acts.map(a => ctx.registry.get(a.type).impact?.(ctx, a, cell)?.relief ?? 0)); if (lost > 0) polity.imposeLoss(ctx, cell, lost, acts[0]); if (bindsFor(ctx, x, cell)) polity.breakLaw(ctx, cell, id); if (lost > 0 || bindsFor(ctx, x, cell)) minds.add(cell) }
    x.decided.overruled = true }
  ctx.overruled = new Set([...(ctx.overruled ?? []), ...ids]); if (minds.size) ctx.report?.entitlementLosses?.push({ id, holders: [...minds] })
  return [...minds] }

/** Acts that are no answer to vote on: Persuasion, which only goes along in a package, and those that manage the debate itself. */
export const NOT_ANSWERS = new Set(['proposeAnswer', 'overruleDecision', 'persuade', 'extendDebates', 'liftExtendDebates'])

/** The size of what an act takes from / gives to each of `keys`, read from the act type's `impact` hook (`cost` = loss, `relief` = gain; both >= 0, one scale). Derived, never stored. */
export function entitlementSize(ctx, a, keys) {
  const t = ctx.registry.get(a.type), loss = {}, gain = {}
  for (const k of keys) { const { cost = 0, relief = 0 } = t.impact?.(ctx, a, k) ?? {}; loss[k] = cost; gain[k] = relief }
  return { loss, gain } }
/** The concession a Rights/Duties act makes to a faction: concession.rightK × the mean gain over the faction's cells. A loss the same act imposes on them is not subtracted (it takes its own path as an entitlement loss). */
export function rightConcession(ctx, a, keys) {
  if (!keys.length) return 0
  const { gain } = entitlementSize(ctx, a, keys)
  return ctx.T('concession.rightK') * sum(keys.map(k => gain[k])) / keys.length }

/** The voters of a debate on this act: the seats of its assembly (or assemblies) that speak on the act's domain, the covering Veto holders, and, unless the Government called the debate for a law of its own (`bill`), everyone there with the Petition Right.
 *  An act of no domain is open to every seat that speaks on anything. */
export function votersOf(ctx, d, act, about) {
  const asms = (d.assemblies ?? [d.assembly]).map(parseAssembly), inside = (asm, k) => (asm.kind === 'empire' ? ctx.derive.worldmap.regionOwner(parseCellKey(k).region) === asm.country : parseCellKey(k).region === asm.id)
  const domains = about ? [about] : domainsOfAct(ctx, act), on = about ? domains : [...domains, ...freeDomainsOf(ctx, act)], vetoes = domains.flatMap(x => ctx.module('polity').gateHolders(ctx, act.actor, x)).filter(k => { const f = ctx.registry.get(act.type).gateFilter; return !f || f(ctx, act, k) })
  const heard = k => asms.some(asm => { if (!inside(asm, k)) return false; const says = sits(ctx, k, asm); return (on.length ? on.some(x => says?.includes(x)) : says?.length > 0) || (!d.bill && !!ctx.derive.polity.right(k, 'Petition')) })
  return [...new Set([...Object.keys(ctx.state.polity.cells).filter(heard), ...vetoes])].sort() }

/** Step 6 (before the queue opens new debates, so a freed slot is used at once). Debates of one Country with the same deadline and the same measures are ONE package with ONE vote. Returns the keys decided this turn. */
export function decideDebates(ctx) {
  const P = ctx.state.polity, byKey = Object.fromEntries(ctx.derive.polity.topics().map(q => [q.key, q])), packages = new Map(), decided = []
  for (const [key, d] of Object.entries(P.debate ?? {}).sort(([a], [b]) => (a < b ? -1 : 1))) {
    const q = byKey[key]; if (!q || !d.proposal || d.proposal.draft || !d.assembly || d.decided || d.expired) continue
    const country = countryOf(ctx, q), id = `${d.bill ? key : ''}${country}|${d.since + debateLength(ctx, d)}|${JSON.stringify(actsOf(d.proposal))}`
    if (!packages.has(id)) packages.set(id, { country, proposal: d.proposal, debates: [] })
    packages.get(id).debates.push({ key, d }) }
  for (const { country, proposal, debates } of packages.values()) {
    const acts = actsOf(proposal).map(a => debateAct(country, debates[0].key, a))
    // one invalid or refused measure holds back the whole package: it stays a proposal until the debates end
    if (acts.some(act => ctx.registry.get(act.type).validate?.(ctx, act)?.ok === false || vetoOf(ctx, country, debates[0].key, act).length)) continue
    if (!voteOn(ctx, debates.map(x => x.d), acts).passes) continue                                                // with no voters the Government answers alone
    adoptPackage(ctx, { country, proposal, debates, byKey }); decided.push(...debates.map(x => x.key)) }
  return decided }

/** What each turn cut off a debate adds to the grievance of those whose demands are not met (`debate.speedUp`). */
export const SPEED_UP = 0.1
/** How many turns of a debate are skipped when it ends with this turn, and what that makes of the expiry grievance: {turns, scale}. */
export const haste = (ctx, d) => { const turns = Math.max(0, d.since + debateLength(ctx, d) - (ctx.state.meta.turn + 1)); return { turns, scale: 1 + (ctx.ruleset.tuning?.['debate.speedUp']?.value ?? SPEED_UP) * turns } }

/** Adopt a package: its acts run at the next step 2, and its debates `[{key, d}]` end resolved. `byKey` = the live Questions by key, needed for a package that was voted on.
 *  `accepted` = the Government pressed Accept (designer 2026-12-27): every debate of the package counts as addressed, and the Vetoes were settled when the measures were drafted, so the acts are not gated again; they run in the same step 2, under the ids `<id of the order>.<index>`.
 *  `speed` = with `accepted`: the debates and their calm end with this turn; an issue the package does not address leaves its grievance, larger for every turn skipped (designer 2026-12-29).
 *  `force` = it goes through the Vetoes `vetoes` (per measure) and an open weak one, at their price. */
export function adoptPackage(ctx, { country, proposal, debates, byKey, accepted = false, speed = false, force = false, vetoes = [], id: order }) {
  if (accepted) { const run = actsOf(proposal).map((a, i) => ({ ...debateAct(country, debates[0].key, a), id: `${order}.${i}` })), polity = ctx.module('polity'), lost = new Set(), others = new Set()
    if (force) { const { weak } = weakVeto(ctx, debates.map(x => x.d), run)                                        // through the Vetoes: a strong one on its own measure, a weak one the vote did not override
      run.forEach((a, i) => { const by = [...new Set([...(vetoes[i] ?? []), ...(gate(ctx, a).weak ?? []).filter(k => weak.includes(k))])].filter(k => k.includes('|')); if (!by.length) return
        polity.entitlementLoss(ctx, by, a); for (const k of polity.overruleVeto(ctx, by, a)) others.add(k); for (const k of by) lost.add(k) }) }
    for (const { d } of debates) for (const k of passOver(ctx, d, run, [...lost])) lost.add(k)                       // against the majority of the body
    if (lost.size) ctx.report?.entitlementLosses?.push({ id: order, holders: [...lost], others: [...others].filter(k => !lost.has(k)) }) }
  const P = ctx.state.polity, acts = actsOf(proposal).map(a => ({ ...debateAct(country, debates[0].key, a), ...(accepted ? { vetoSettled: true } : { voted: true }) }))
  let n = 0; const ids = acts.map(act => { const id = accepted ? `${order}.${n++}` : ctx.nextId('ans'); ;(ctx.state.admin.answers ??= []).push({ ...act, id }); return id })
  for (const { key, d } of debates) {
    const q = byKey?.[key], missed = (!accepted || speed) && q.tier !== 'request' && !d.bill && !addresses(ctx, q, country, actsOf(proposal))                                  // closed all the same, but an issue the package ignored leaves its grievance
    if (missed) expiryModifier(ctx, key, q.cells, d, speed ? haste(ctx, d).scale : 1)
    d.decided = { turn: ctx.state.meta.turn, type: acts[0].type, id: ids[0], ...(accepted ? {} : { ids }), ...(accepted ? { accepted: true } : {}), ...(speed ? { speed: true } : {}), ...(missed && !accepted ? { unaddressed: true } : {}) }
    ctx.state.commitments = ctx.state.commitments.filter(c => !(c.type === 'extendDebates' && c.params.questionKey === key)) }      // the debate is over: its extension stops costing
  if (P.shelved?.[country]) { const done = new Set(actsOf(proposal).map(a => JSON.stringify(a))); P.shelved[country] = P.shelved[country].filter(x => !done.has(JSON.stringify(x.act))) }
  ctx.bump() }

/** Module hook, called by the engine in step 2 after the orders: a draft saved with the button (`proposal.saved`; later changes do not count) is accepted by itself in the last turn of its debate (designer 2026-12-29), exactly as if the Government pressed Accept now.
 *  Returns those orders, one per package. What Accept would refuse (a Veto, a measure no longer possible) is refused here too, and the debate ends undecided. An extended debate goes on, and so does its draft. */
export function dueDrafts(ctx) {
  const turn = ctx.state.meta.turn, due = Object.entries(ctx.state.polity?.debate ?? {}).filter(([, d]) => d.proposal?.draft && d.proposal.saved?.acts?.length && d.assembly && !d.bill && !d.decided && !d.expired && turn + 1 - d.since >= debateLength(ctx, d)).sort(([a], [b]) => (a < b ? -1 : 1)); if (!due.length) return []
  const byKey = Object.fromEntries(ctx.derive.polity.topics().map(q => [q.key, q])), packages = new Map()
  for (const [key, d] of due) { const q = byKey[key]; if (!q || extendedNow(ctx, q)) continue
    const country = countryOf(ctx, q), { acts, vetoes = [] } = d.proposal.saved, id = `${country}|${d.since + debateLength(ctx, d)}|${JSON.stringify(acts)}`
    if (!packages.has(id)) packages.set(id, { country, acts, vetoes, keys: [] }); packages.get(id).keys.push(key) }
  for (const p of packages.values()) { const ends = ctx.state.polity.debate[p.keys[0]]      // a debate that joined the deadline after the last save, with no proposal of its own, belongs to the package
    for (const [key, d] of Object.entries(ctx.state.polity.debate)) { const q = byKey[key]
      if (q && !d.proposal && d.assembly && !d.bill && !d.decided && !d.expired && d.since + debateLength(ctx, d) === ends.since + debateLength(ctx, ends) && countryOf(ctx, q) === p.country && !extendedNow(ctx, q) && addressed(ctx, q, ctx.state.admin?.governments?.[p.country])) p.keys.push(key) } }
  return [...packages.values()].map(({ country, acts, vetoes, keys }, i) => ({ id: `draft.${turn}.${i}`, actor: { kind: 'government', country }, type: 'proposeAnswer', visibility: 'public', params: { questionKey: keys[0], questionKeys: keys, acts, vetoes, accept: true, due: true } })) }

/** Module hook, called by the engine before an action is applied: a Rights/Duties act taken by the Government while a Question of its Country is being debated counts as a concession
 *  for every such debate whose faction gains from it (kb internal politics, Question handling: "a Right granted during a debate counts"). */
export function onAct(ctx, a, t) {
  if (a.actor?.kind !== 'government' || !t.impact || NOT_ANSWERS.has(a.type)) return
  const P = ctx.state.polity, g = ctx.state.admin?.governments?.[a.actor.country], mine = `${a.actor.country}|`
  if (!Object.entries(P.debate ?? {}).some(([key, d]) => key.startsWith(mine) && !d.decided && !d.expired)) return      // nothing is being debated there: the Questions need not be worked out
  for (const q of ctx.derive.polity.questionsOf(a.actor.country)) { const d = P.debate?.[q.key]
    if (!d || d.decided || d.expired || countryOf(ctx, q) !== a.actor.country || !addressed(ctx, q, g)) continue
    const c = rightConcession(ctx, a, factionOf(ctx, q).cells); if (c > 0) d.conceded = (d.conceded ?? 0) + c } }
