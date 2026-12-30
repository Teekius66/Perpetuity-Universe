// administration/actions.js — `extendDebates` (commitment), `liftExtendDebates` (event), `persuade` (event) and `proposeAnswer` (event); Emergency Powers (emergency.js) is registered from here. Kb: administration__kb.md, Assembly Queue (Extending a debate, 2026-11-20; Resolution by decision, 2026-11-24/25); internal_politics__kb.md, Compliance and Question handling (2026-11-22, confirmed 2026-11-24).
// The extension's cost is a SHARE taken off the produced Control and Coordination (`derive.administration.{controlSupply, coordinationSupply}` multiply by 1 − extensionShare), not a claim, so `costs()` is [].
import { parseCellKey } from '../../kernel/ids.js'
import { addOpinionMod } from '../polity/cellstate.js'
import { opinionModDecay } from '../polity/transfer.js'
import { extensions, isListed, addressed, factionOf, countryOf } from './step.js'
import { NOT_ANSWERS, actsOf, adoptPackage, debateAct, isPersuasion, overrule, vetoOf, weakVeto } from './decision.js'
import { registerEmergencyActions } from './emergency.js'
import { registerObservationActions } from './observation.js'
import { registerAssemblyActions } from './assembly.js'
const no = m => ({ ok: false, reasons: [m] })
export const liveQuestion = (ctx, key) => (ctx.derive.polity.topic ? ctx.derive.polity.topic(key) : ctx.derive.polity.topics().find(x => x.key === key))
/** What Question-time Persuasion costs the Ledger: persuade.costK × amount × the population of the faction that raised the Question / persuade.popUnit. */
export function persuasionCost(ctx, q, amount) {
  return ctx.T('persuade.costK') * amount * factionOf(ctx, q).cells.reduce((s, k) => s + (ctx.state.polity.cells[k]?.population ?? 0), 0) / ctx.T('persuade.popUnit') }
const answerKeys = p => [...new Set([p?.questionKey, ...(p?.questionKeys ?? [])].filter(Boolean))]
/** The Veto verdict of each measure: the one the order carries (settled when the measure was drafted), else as the state stands. */
const verdicts = (ctx, a, acts) => acts.map((x, i) => a.params.vetoes?.[i] ?? vetoOf(ctx, a.actor.country, answerKeys(a.params)[0], x))
// proposeAnswer {questionKey | questionKeys, act | acts, draft?, accept?, speed?, force?, vetoes?, considered?}: `considered` = the forecast asks what a package does once in force, so an open weak Veto does not stop it; with `accept` and `force` it goes through a Veto of its own estates, never through a foreign one; with `accept` the Government decides the debates itself, with `speed` too they end with this turn, with `draft` the package is only kept, with neither it is put to the vote (decision.js)
export function registerAdministrationActions(reg) {
  registerObservationActions(reg)
  registerAssemblyActions(reg)
  reg.register({ id: 'extendDebates', module: 'administration', class: 'commitment', gateDomain: () => null, defaultVisibility: 'public', costs: () => [], axisLoads: {},
    validate: (ctx, a) => {
      const key = a.params?.questionKey, q = liveQuestion(ctx, key)
      if (a.actor.kind !== 'government') return no('a Government order is required')
      if (!q) return no('unknown Question, or it is no longer live')
      if (countryOf(ctx, q) !== a.actor.country) return no('not a Question of your Country')
      const P = ctx.state.polity, d = P.debate?.[key]
      if (!(d ? !d.expired && !d.decided : (isListed(ctx, q, ctx.state.admin?.governments?.[a.actor.country]) && !P.waiting?.[key]))) return no('the Question is not being debated')
      if (extensions(ctx, a.actor.country).some(c => c.params.questionKey === key)) return no('this debate is already extended')
      return { ok: true } },
    apply: (ctx, a) => { ctx.state.commitments.push({ id: a.id, actor: a.actor, type: 'extendDebates', claims: [], since: ctx.state.meta.turn, renew: true, params: { questionKey: a.params.questionKey } }) },
    affectedCells: () => [] })
  reg.register({ id: 'liftExtendDebates', module: 'administration', class: 'event', gateDomain: () => null, defaultVisibility: 'public', costs: () => [], axisLoads: {},
    validate: (ctx, a) => (ctx.state.commitments.some(c => c.id === a.params?.id && c.type === 'extendDebates' && c.actor.country === a.actor.country) ? { ok: true } : no('no such extension of yours')),
    apply: (ctx, a) => { ctx.state.commitments = ctx.state.commitments.filter(c => c.id !== a.params.id) } })
  // Question-time Persuasion (Internal Politics, Compliance; confirmed 2026-11-24): the Ledger pays, every cell of the faction that raised the Question gets a decaying positive Opinion-toward-Government modifier,
  // and the amount counts as a concession in the Question's debate (Question handling).
  reg.register({ id: 'persuade', module: 'administration', class: 'event', gateDomain: () => null, defaultVisibility: 'public', costs: () => [], axisLoads: {},
    validate: (ctx, a) => {
      const key = a.params?.questionKey, amount = a.params?.amount, q = liveQuestion(ctx, key)
      if (a.actor.kind !== 'government') return no('a Government order is required')
      if (!q) return no('unknown Question, or it is no longer live')
      if (countryOf(ctx, q) !== a.actor.country) return no('not a Question of your Country')
      if (!(amount > 0)) return no('the amount must be above 0')
      const g = ctx.state.admin?.governments?.[a.actor.country]
      if (!addressed(ctx, q, g)) return no('the Question is not being discussed')
      if (!((g?.ledger ?? 0) >= persuasionCost(ctx, q, amount) - 1e-9)) return no('the Ledger cannot pay')
      return { ok: true } },
    apply: (ctx, a) => {
      const key = a.params.questionKey, q = liveQuestion(ctx, key), turn = ctx.state.meta.turn, g = ctx.state.admin.governments[a.actor.country]; if (!q) return
      g.ledger -= persuasionCost(ctx, q, a.params.amount)
      for (const k of factionOf(ctx, q).cells) { const c = ctx.state.polity.cells[k]; if (c) addOpinionMod(c, { id: `persuade.${turn}.${key}`, value: a.params.amount, decay: opinionModDecay, turn, source: 'persuasion' }) }
      const d = ctx.state.polity.debate?.[key]; if (d) d.conceded = (d.conceded ?? 0) + a.params.amount },
    affectedCells: (ctx, a) => { const q = liveQuestion(ctx, a.params?.questionKey); return q ? factionOf(ctx, q).cells : [] } })
  // The Government's ANSWER to a debated Question (kb 2026-11-24/25): `act` = a registered Government act (in practice a reformRightsDuties bundle) that the holders of the assembly vote on during the debate.
  // `saved` = {acts, vetoes}, with `draft`: the package as it stood when the player last pressed Save draft; only this is accepted when the debate runs out (decision.js dueDrafts).
  // One proposal per debate, replaceable while it is open. The vote and the adoption are `decision.js` (step 6); proposing itself costs nothing and is not gated.
  reg.register({ id: 'proposeAnswer', module: 'administration', class: 'event', gateDomain: () => null, defaultVisibility: 'public', costs: () => [], axisLoads: {},
    validate: (ctx, a) => {
      const keys = answerKeys(a.params), acts = actsOf(a.params)
      if (a.actor.kind !== 'government') return no('a Government order is required')
      if (!keys.length) return no('unknown Question, or it is no longer live')
      for (const key of keys) { const q = liveQuestion(ctx, key)
        if (!q) return no('unknown Question, or it is no longer live')
        if (countryOf(ctx, q) !== a.actor.country) return no('not a Question of your Country')
        const d = ctx.state.polity.debate?.[key]
        if (!d || !d.assembly || d.expired || d.decided || !addressed(ctx, q, ctx.state.admin?.governments?.[a.actor.country])) return no('the Question is not being debated in an assembly') }
      if (!acts.length) return Array.isArray(a.params.acts) && !a.params.accept ? { ok: true } : no('unknown act type')      // an empty package withdraws the proposal
      for (const act of acts) {
        if (!act || typeof act.type !== 'string' || !ctx.registry.types.has(act.type)) return no('unknown act type')
        if (NOT_ANSWERS.has(act.type) && !isPersuasion(act)) return no('this is not an answer to vote on')
        if (isPersuasion(act) && !keys.includes(act.params?.questionKey)) return no('persuasion belongs to an issue of this package')
        const v = ctx.registry.get(act.type).validate?.(ctx, debateAct(a.actor.country, keys[0], act))
        if (v && v.ok === false) return no(`the proposed act is invalid: ${(v.reasons ?? []).join('; ')}`) }
      const talks = acts.filter(isPersuasion), price = talks.reduce((s, x) => s + persuasionCost(ctx, liveQuestion(ctx, x.params.questionKey), x.params.amount), 0)
      if (new Set(talks.map(x => x.params.questionKey)).size < talks.length) return no('one persuasion per issue')
      if (price > (ctx.state.admin.governments[a.actor.country].ledger ?? 0) + 1e-9) return no('the Ledger cannot pay for all the persuasion')
      if (a.params.accept && !a.params.considered) { const by = [...new Set(verdicts(ctx, a, acts).flat())], stop = a.params.force ? by.filter(k => !k.includes('|')) : by; if (stop.length) return no(`veto by ${stop.join(', ')}`)
        const w = a.params.force ? null : weakVeto(ctx, keys.map(k => ctx.state.polity.debate[k]), acts.map(x => debateAct(a.actor.country, keys[0], x))); if (w?.weak.length) return no(`weak veto by ${w.weak.join(', ')}: two thirds of the vote are needed`) }
      return { ok: true } },
    apply: (ctx, a) => { let acts = actsOf(a.params).map(x => ({ type: x.type, params: structuredClone(x.params ?? {}) }))
      if (a.params.accept) return adoptPackage(ctx, { country: a.actor.country, proposal: { acts }, accepted: true, id: a.id, ...(a.params.speed ? { speed: true, byKey: Object.fromEntries(answerKeys(a.params).map(k => [k, liveQuestion(ctx, k)])) } : {}), force: !!a.params.force, vetoes: verdicts(ctx, a, acts), debates: answerKeys(a.params).map(key => ({ key, d: ctx.state.polity.debate[key] })) })
      if (!a.params.draft && acts.some(isPersuasion)) {      // put to the vote: the persuasion is spent now, before the vote, and once
        acts.filter(isPersuasion).forEach((x, i) => (ctx.state.admin.answers ??= []).push({ ...debateAct(a.actor.country, x.params.questionKey, x), vetoSettled: true, id: `${a.id}.p${i}` }))
        acts = acts.filter(x => !isPersuasion(x)); if (!acts.length) return }
      for (const key of answerKeys(a.params)) { const d = ctx.state.polity.debate?.[key]; if (!d) continue
        if (!acts.length && !(a.params.draft && a.params.saved?.acts?.length)) { if (d.bill) delete ctx.state.polity.debate[key]; else delete d.proposal; continue }      // an empty package withdraws a law from its assembly
        d.proposal = { ...(acts.length ? { act: acts[0] } : {}), ...(a.params.acts ? { acts } : {}), ...(a.params.draft ? { draft: true, vetoes: verdicts(ctx, a, acts), ...(a.params.saved?.acts?.length ? { saved: structuredClone(a.params.saved) } : {}) } : {}), turn: ctx.state.meta.turn } } },
    affectedCells: () => [] })
  // overruleDecision {questionKey}: the Government sets aside an answer or a law that the vote adopted at the end of last turn, before it takes effect (designer 2026-12-28).
  reg.register({ id: 'overruleDecision', module: 'administration', class: 'event', early: true, gateDomain: () => null, defaultVisibility: 'public', costs: () => [], axisLoads: {},
    validate: (ctx, a) => { const key = a.params?.questionKey, d = ctx.state.polity.debate?.[key]
      if (a.actor.kind !== 'government') return no('a Government order is required')
      if (!d || key.split('|')[0] !== a.actor.country) return no('not a debate of your Country')
      return d.decided?.ids?.some(id => (ctx.state.admin?.answers ?? []).some(x => x.id === id)) ? { ok: true } : no('there is no decision waiting to take effect') },
    apply: (ctx, a) => { if (!ctx.state.polity.debate?.[a.params.questionKey]?.decided?.overruled) overrule(ctx, a.actor.country, a.params.questionKey, a.id) }, affectedCells: () => [] })
  registerEmergencyActions(reg)
}
