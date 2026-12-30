// administration/assembly.js — assemblies that limit law-making (kb administration__kb.md, Assemblies and laws under consideration; designer 2026-12-28). Spec: administration__spec.md, same heading.
// A law the Government declares on a domain some seat speaks on is not enacted at once: the competent assembly takes it into consideration. That is a debate like any other (`polity.debate[key]`, decision.js), but called by the
// Government: the record carries `bill`, its proposal is the law itself, its voters are the seats that speak on the domain and the Veto holders. It ends enacted (vote or Accept), withdrawn, or lapsed.
import { parseCellKey } from '../../kernel/ids.js'
import { domainsOfAct, freeDomainsOf, gate } from '../../engine/engine.js'
import { stance, approves } from '../../kernel/stance.js'
import { SEAT, hasAssembly, seatBinding, seatDomains, sits, sayKey } from '../polity/say.js'
import { parseAssembly } from './queue.js'
import { actsOf, isPersuasion, votersOf } from './decision.js'
import { debateLength, durationOf } from './step.js'

/** The Government acts that make or change law. Running the state (Control, grants, armies) and foreign policy are not law: the assembly has no vote on them. */
export const LAWS = new Set(['reformRightsDuties', 'setTaxLaw', 'setTariff', 'setBorderPolicy', 'setTitularNations', 'setAssimilationPolicy', 'setMobilityGap', 'declareConvergence', 'reorganizeRegions', 'transferProvinces', 'setAssembly'])
export const LAW_TIER = 'law'
/** The laws of a bundle, each [kind, id, scope] once: several shares of one Requisition are one law. */
export const lawsNamed = entries => [...new Set(entries.map(e => JSON.stringify([e.kind, e.id, e.scope])))].map(x => JSON.parse(x))
/** What a law is about: two laws with the same subject replace each other. */
export function lawSubject(a) { const p = a.params ?? {}
  return JSON.stringify([a.type, p.entries ? lawsNamed(p.entries) : a.type === 'setTaxLaw' ? p.scope : a.type === 'setAssembly' ? [p.level, p.regions] : a.type === 'setTariff' ? [p.border ?? 'external', p.good ?? null] : a.type === 'setSubsidy' && p.scope ? [p.good, p.scope] : p.good ?? p.nation ?? (p.from ? [p.from, p.to] : null)]) }

const cellsOf = (ctx, country) => Object.keys(ctx.state.polity.cells).filter(k => ctx.derive.worldmap.regionOwner(parseCellKey(k).region) === country)
const regionsOf = (ctx, country) => [...new Set(Object.values(ctx.state.world.regionSnapshot.assignment))].filter(r => ctx.derive.worldmap.regionOwner(r) === country)
/** The Regions a law is made for; null = the whole Country. */
function landOf(a) {
  if (a.within && a.type !== 'transferProvinces') return new Set([parseCellKey(a.within).region])                    // one cell of a call to arms judged cell by cell (engine, `gateParts`)
  const p = a.params ?? {}, scopes = Array.isArray(p.entries) ? p.entries.map(e => e.scope) : a.type === 'setAssembly' ? (p.level === 'region' ? p.regions.map(region => ({ region })) : [null]) : [p.scope]
  const out = new Set(); for (const s of scopes) { if (s?.region) out.add(s.region); else if (s?.kind === 'group') for (const k of s.cells) out.add(parseCellKey(k).region); else return null }
  return out }
/** The assemblies that take up this law, none when no seat there speaks on its domain. A law for one Region goes to that Region's assembly if it exists; any other to the imperial assembly; without one, to the assemblies of the Regions it touches together. */
export function assembliesFor(ctx, a) {
  const country = a.actor?.country, domains = LAWS.has(a.type) ? domainsOfAct(ctx, a) : [], free = LAWS.has(a.type) ? freeDomainsOf(ctx, a) : []
  if (!(domains.length || free.length) || !ctx.state.polity.law[country]?.assemblies) return []
  const land = landOf(a), list = competent(ctx, country, land, domains); if (list.length || !free.length) return list
  return competent(ctx, country, land, free, true) }      // a Veto is taken away at once, unless some seat there makes decisions on the matter obligatory (designer 2026-12-29)
/** The bodies that decide on a matter of this land (null = the whole Country); none when no seat there speaks on it. */
function competent(ctx, country, land, domains, bindingOnly = false) {
  const own = [...(land ?? regionsOf(ctx, country))].filter(id => hasAssembly(ctx, { kind: 'region', id })), empire = hasAssembly(ctx, { kind: 'empire', country })
  const list = land?.size === 1 && own.length ? own.map(r => `region:${r}`) : empire ? [`empire:${country}`] : own.sort().map(r => `region:${r}`)
  return list.some(asm => { const s = parseAssembly(asm); return cellsOf(ctx, country).some(k => sits(ctx, k, s)?.some(d => domains.includes(d)) && (!bindingOnly || seatBinding(ctx, k, s.kind))) }) ? list : [] }
/** Who votes when an act is put to the competent body: the voters of the debate it answers, else of the Council or Assembly that covers it, whether or not the act is a law (a war or a treaty is not debated, but its support counts against a weak Veto). null = no body speaks on it. */
export function votersFor(ctx, a, domain) {
  const d = a.answerOf ? ctx.state.polity.debate?.[a.answerOf] : null; if (d?.assembly) return votersOf(ctx, d, a, domain)
  const country = a.actor?.country ?? ctx.derive.worldmap.regionOwner(parseCellKey(a.actor.key).region); if (!ctx.state.polity.law[country]?.assemblies) return null
  const list = competent(ctx, country, landOf(a), [domain]); return list.length ? votersOf(ctx, { assembly: list[0], assemblies: list, bill: true }, a, domain) : null }
/** Must the law wait for an assembly? Not when it answers a debate or has been through one, nor when the forecast asks what it will do once in force (`considered`). */
export const mustConsider = (ctx, a) => (a.actor?.kind !== 'government' || a.answerOf || a.vetoSettled || a.considered || !LAWS.has(a.type) ? [] : assembliesFor(ctx, a))
/** One Region: 1 turn; several: 3; more than half of the Country's: 5 (the same lengths as a Question's). */
export function lawScope(ctx, a) { const land = landOf(a), all = regionsOf(ctx, a.actor.country).length; return !land ? (all > 1 ? 'empire' : 'region') : land.size <= 1 ? 'region' : land.size > 0.5 * all ? 'empire' : 'multi' }

const judge = (ctx, acts) => { const fns = acts.map(a => ctx.module('polity').stanceFns(ctx, a.type)); return k => approves(acts.reduce((s, a, i) => s + stance(k, a, ctx, fns[i]), 0), ctx) }
/** The vote on some acts as it would fall now: {voters: [{cell, weight, yes}], share, majority, weak, need, passes}. More than half of the voting Weight decides; when a holder of a weak Veto refuses one of the acts (`weak`), two thirds do.
 *  Persuasion in the package is not voted on. `ds` = a debate record or several with one package, or {assembly, assemblies, bill: true} for a law not declared yet. */
export function voteOn(ctx, ds, bundle) {
  const acts = bundle.filter(a => !isPersuasion(a)), says = judge(ctx, acts), voters = [...new Set([ds].flat().flatMap(d => acts.flatMap(a => votersOf(ctx, d, a))))].sort().map(cell => ({ cell, weight: ctx.derive.polity.weight(cell), yes: says(cell) }))
  const total = voters.reduce((s, v) => s + v.weight, 0), yes = voters.reduce((s, v) => s + (v.yes ? v.weight : 0), 0), weak = [...new Set(acts.flatMap(a => gate(ctx, a).weak ?? []))]
  const majority = !voters.length || yes > ctx.T('decision.majority') * total + 1e-9, need = weak.length ? sayKey(ctx, 'veto.weakMajority') : ctx.T('decision.majority')
  return { voters, share: total > 0 ? yes / total : 1, majority, weak, need, passes: weak.length ? yes >= need * total - 1e-9 : majority } }
/** Is what these bodies decide obligatory toward the cell? */
export const bindsFor = (ctx, d, key) => (d.assemblies ?? [d.assembly]).filter(Boolean).map(parseAssembly).some(s => sits(ctx, key, s) && seatBinding(ctx, key, s.kind))
/** What the player is told before declaring a law: null when no assembly takes it up. `bound` = those against it toward whom the decision is obligatory. */
export function considerationOf(ctx, a) {
  const list = mustConsider(ctx, a); if (!list.length) return null
  const d = { assembly: list[0], assemblies: list, bill: true }, { voters, share, passes, need, weak, majority } = voteOn(ctx, d, [a]), against = voters.filter(v => !v.yes).map(v => v.cell)
  return { assemblies: list, turns: durationOf(ctx, lawScope(ctx, a)), share, need, weak, passes, against, bound: majority ? [] : against.filter(k => bindsFor(ctx, d, k)) } }

/** The Government acts although the majority is against it. On a law of its own those against bear the loss the law itself brings them; toward the holders of a binding seat it is unlawful, in any debate. `skip` = cells whose Veto was forced through, already charged. */
export function passOver(ctx, d, acts, skip = []) {
  const { voters, majority } = voteOn(ctx, d, acts); if (majority) return []
  const against = voters.filter(v => !v.yes && !skip.includes(v.cell)).map(v => v.cell), bound = voters.filter(v => !v.yes && bindsFor(ctx, d, v.cell)).map(v => v.cell), polity = ctx.module('polity')
  if (d.bill) for (const a of acts) polity.entitlementLoss(ctx, against, a)
  for (const k of bound) polity.breakLaw(ctx, k, acts[0]?.id ?? 'debate')
  return d.bill ? [...new Set([...against, ...bound])] : bound }

/** Engine hook: a law about to be enacted. true = an assembly has taken it into consideration instead. A law imposed by Control goes through, and those it overrules resent it. */
export function onConsider(ctx, a, holders = []) {
  const list = mustConsider(ctx, a); if (!list.length) return false
  const country = a.actor.country, P = ctx.state.polity, D = (P.debate ??= {}), subject = lawSubject(a), d0 = { assembly: list[0], assemblies: list, bill: true }
  if (a.forceThroughControl) { const lost = passOver(ctx, d0, [a], holders); if (lost.length) ctx.report?.entitlementLosses.push({ id: a.id, holders: lost }); return false }
  const law = { type: a.type, params: structuredClone(a.params ?? {}) }, turn = ctx.state.meta.turn
  for (const [key, d] of Object.entries(D)) { if (!d.bill || key.split('|')[0] !== country || d.decided || !actsOf(d.proposal).concat(d.bill.law).some(x => lawSubject(x) === subject)) continue
    if (d.expired) { if (ctx.state.countries?.[country]?.isPlayer) { delete D[key]; continue } return true }      // an AI Government does not bring a law back while the refusal is fresh
    const acts = actsOf(d.proposal), i = acts.findIndex(x => lawSubject(x) === subject); if (i < 0) continue
    d.bill.law = law; d.proposal = { act: law, acts: acts.map((x, j) => (j === i ? law : x)), turn }; return true }                       // the same law with other numbers takes the place of the first; the clock goes on
  const scope = lawScope(ctx, a)
  D[`${country}|${LAW_TIER}|${ctx.nextId('bill')}`] = { since: turn + 1, duration: durationOf(ctx, scope), assembly: list[0], assemblies: list, holder: 'government', scope, bypass: true, bill: { law, turn }, proposal: { act: law, acts: [law], turn } }
  return true }

/** The laws under consideration, shaped like a Question so that the slate, the Debate Screen and every debate order read them the same way: its people are the voters. Derived. */
export function bills(ctx) {
  const out = []
  for (const [key, d] of Object.entries(ctx.state.polity.debate ?? {})) { if (!d.bill) continue
    const country = key.split('|')[0], acts = actsOf(d.proposal).map(x => ({ actor: { kind: 'government', country }, ...x })), cells = [...new Set((acts.length ? acts : [{ actor: { kind: 'government', country }, ...d.bill.law }]).flatMap(a => votersOf(ctx, d, a)))]
    const members = cells.map(cell => ({ cell, gap: 0, weight: ctx.derive.polity.weight(cell), petition: false, tier: LAW_TIER, share: 0 })).sort((a, b) => b.weight - a.weight || (a.cell < b.cell ? -1 : 1))
    out.push({ key, country, need: LAW_TIER, tier: LAW_TIER, law: d.bill.law, cells: members.map(m => m.cell), members, weight: members.reduce((s, m) => s + m.weight, 0), priority: 0, petition: false, gap: 0, name: 'law under consideration' }) }
  return out }

/** Step 5: a law that found no majority in time lapses. The record stays `keep` turns, so that the Country knows and an AI does not ask again at once; a decided one goes the turn after. */
export function settleBills(ctx, keep) {
  const D = ctx.state.polity.debate ?? {}, turn = ctx.state.meta.turn
  const extended = key => (ctx.state.commitments ?? []).some(c => c.type === 'extendDebates' && c.params.questionKey === key) && ctx.derive.administration.extensionShare(key.split('|')[0]) < 1
  for (const [key, d] of Object.entries(D)) { if (!d.bill) continue
    if (!d.decided && !d.expired && turn - d.since >= debateLength(ctx, d) && !extended(key)) { d.expired = true; d.ended = turn }
    if ((d.decided && turn > d.decided.turn) || (d.expired && turn - d.ended >= keep)) delete D[key] } }

export function registerAssemblyActions(reg) {
  const no = m => ({ ok: false, reasons: [m] })
  const seated = (ctx, a) => cellsOf(ctx, a.actor.country).filter(k => (a.params.level === 'empire' || a.params.regions.includes(parseCellKey(k).region)) && ctx.derive.polity.right(k, SEAT[a.params.level]) === true)      // who has a seat in the bodies named
  // setAssembly {level: 'empire' | 'region', regions?: [Region], on}: founds or closes the assembly of the Country or of some of its Regions.
  reg.register({ id: 'setAssembly', module: 'administration', class: 'event', gateDomain: () => 'administration', defaultVisibility: 'public', costs: () => [], axisLoads: {},
    axisShift: (ctx, a) => (seated(ctx, a).length ? { extraction_investment: a.params?.on ? -1 : 1 } : {}),      // a body nobody sits in gives nobody anything (designer 2026-12-29)
    validate: (ctx, a) => { const p = a.params ?? {}, country = a.actor?.country
      if (a.actor?.kind !== 'government') return no('a Government order is required')
      if (!['empire', 'region'].includes(p.level) || typeof p.on !== 'boolean') return no('level (empire or region) and on are required')
      if (p.level === 'empire') return hasAssembly(ctx, { kind: 'empire', country }) === p.on ? no(p.on ? 'the Council exists already' : 'there is no Council') : { ok: true }
      if (!Array.isArray(p.regions) || !p.regions.length) return no('name at least one Region')
      if (p.regions.some(r => ctx.derive.worldmap.regionOwner(r) !== country)) return no('not a Region of yours')
      return p.regions.every(id => hasAssembly(ctx, { kind: 'region', id }) === p.on) ? no(p.on ? 'the Assembly exists already' : 'there is no such Assembly') : { ok: true } },
    impact: (ctx, a, key) => { const { level, regions = [], on } = a.params, worth = sayKey(ctx, 'assembly.worth'), id = parseCellKey(key).region
      const touched = ctx.derive.polity.right(key, SEAT[level]) === true && (seatDomains(ctx, key, level)?.length ?? 0) > 0 && (level === 'empire' ? !hasAssembly(ctx, { kind: 'empire', country: a.actor.country }) === on : regions.includes(id) && !hasAssembly(ctx, { kind: 'region', id }) === on)
      return { cost: touched && !on ? worth : 0, relief: touched && on ? worth : 0 } },
    affectedCells: seated,
    apply: (ctx, a) => { const { level, regions, on } = a.params, L = (ctx.state.polity.law[a.actor.country] ??= { rights: {}, duties: {} }), A = (L.assemblies ??= {}), since = ctx.state.meta.turn
      if (level === 'empire') { if (on) A.empire = { since }; else delete A.empire }
      else { A.regions ??= {}; for (const r of regions) if (!on) delete A.regions[r]; else A.regions[r] ??= { since } } } }) }
