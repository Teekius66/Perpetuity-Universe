// polity/remaining.js — Mobility, Demotion, Convergence, propaganda: step wiring + action types.
import { stepPropaganda, directedShare, propagandaDraw, amalgam, pushPreference, freePoolLabour, PROPAGANDA_POOLS } from './propaganda.js'
import { stepMobility } from './mobility.js'
import { stepDemotion, netPosition } from './demotion.js'
import { convergenceCandidates, checklistDistance, divergeCell, runConvergence } from './convergence.js'
import { scopeCtx } from '../administration/module.js'
import { parseCellKey } from '../../kernel/ids.js'
import { cellsCovered, covers, resolveState, resolveEntry } from '../../kernel/scope.js'
import { SEATS, SEAT, DOMAINS, lawSize, seatDomains, seatBinding, sayKey } from './say.js'
import { cellsOf, countryOfKey, effectivePref, prefMods } from './cellstate.js'
import { rightSize, listFault, requisitionWorth } from './lawEffects.js'
import { lordShares, lordsNamed, partOf, standingSuzerain } from './standIn.js'
import { regionCells } from '../economics/derive.js'
const clamp01 = x => Math.min(1, Math.max(0, x)), sum = a => a.reduce((s, x) => s + x, 0)

/** Start of polity step 5, before updateGrievance, so grievance/opinion see the new populations and preferences. */
export function stepRemainingPolity(ctx) {
  const report = { propaganda: stepPropaganda(ctx), mobility: stepMobility(ctx), demotion: stepDemotion(ctx) }
  report.diverged = Object.keys(cellsOf(ctx)).map(k => divergeCell(ctx, k)).filter(Boolean)       // a reform reversed a Convergence
  return report }
export const remainingDerive = { directedShare, propagandaDraw, amalgam, netPosition: (ctx, k) => netPosition(ctx, k), checklistDistance, convergenceCandidates: ctx => convergenceCandidates(ctx) }
export const remainingHandlers = { 'polity.converge': runConvergence }       // scheduled at step 8, BEFORE the Region re-derivation

// Veto domain of each Rights/Duties entry (gating is per-entry; no covering Right -> executes)
const DOMAIN = { Taxation: 'taxLaw', Requisition: 'market', MarketAccess: 'market', ForeignTradeAccess: 'market', SkilledLabourPermissions: 'skilledLabour', SkilledLabourDuty: 'skilledLabour',
  Retinue: 'retinue', EstateMobility: 'administration', Demotion: 'administration', Levy: 'administration', LocalJurisdiction: 'administration', CouncilRegional: 'administration', CouncilNational: 'administration',
  TariffExemption: 'taxLaw', MarriageAutonomy: 'administration', LegalImmunity: 'administration', Corvee: 'administration', RoadWork: 'administration', Hospitality: 'administration', LoyaltyOath: 'administration' }
const domainOf = id => DOMAIN[id] ?? (id.startsWith('Veto.') ? id.slice(5) : null)      // the matter a law is about
/** Does the entry only take Vetoes away or weaken them? Then no Veto stops it, not even its own; only a body whose decisions are obligatory can (designer 2026-12-29). */
export function endsVeto(ctx, country, e) {
  if (e.kind !== 'rights' || !e.id.startsWith('Veto.')) return false
  if (e.value === false) return true
  if (e.value === true || e.value === 'strong') return false
  const sc = scopeCtx(ctx, country), scope = e.scope ?? { kind: 'empire' }, at = JSON.stringify(scope), list = ctx.state.polity.law[country]?.rights?.[e.id] ?? []
  let after = list.filter(x => JSON.stringify(x.scope) !== at)
  if (e.value !== null) after = capVetoes([...after, { scope, value: e.value, declaredTurn: ctx.state.meta.turn, seq: Infinity }], sc)
  return sc.cellKeys().every(k => lawSize(resolveState(after, k, sc) ?? false) <= lawSize(resolveState(list, k, sc) ?? false)) }
/** The last entry of `list` is a new law on a Veto: nobody it is made for keeps a stronger one by an older law, however narrow (designer 2026-12-29). Narrower laws that lie inside it and give more fall away;
 *  whoever still holds more by a law that reaches further than this one gets a law of their own. Laws that give less stay. */
export function capVetoes(list, sc) {
  const e = list.at(-1), most = lawSize(e.value), mine = cellsCovered(e.scope, sc), inside = new Set(mine), keep = x => { if (x === e || lawSize(x.value) <= most) return true; const ks = cellsCovered(x.scope, sc); return e.scope.kind !== 'empire' && (!ks.length || ks.some(k => !inside.has(k))) }
  const next = list.filter(keep), over = mine.filter(k => lawSize(resolveState(next, k, sc)) > most); if (!over.length) return next
  return [...next, { ...e, scope: { kind: 'group', cells: over.sort() } }] }
const loss = (before, after) => { const n = v => (Array.isArray(v) ? Object.values(v).reduce((a, b) => a + b, 0) : lawSize(v)); return n(after) - n(before) }

/** Set scoped Rights/Duties entries (most specific scope wins at read, but see `capVetoes`); value === null removes the entry for that scope. Shared by the reform action and rebel-peace concessions. */
export function applyLawEntries(ctx, country, entries) {
  const law = (ctx.state.polity.law[country] ??= { rights: {}, duties: {} })
  const standing = new Map(entries.filter(e => e.id === 'Corvee' && e.suzerain === undefined).map(e => [e, standingSuzerain(ctx, country, e.scope ?? { kind: 'empire' })]))      // read before anything changes
  const set = new Set()                                                         // requisitions of one bundle for one scope stand side by side: one share per list of goods
  for (const e of entries) { const scope = e.scope ?? { kind: 'empire' }, k = JSON.stringify(scope), beside = e.id === 'Requisition' && set.has(k), list = ((law[e.kind] ??= {})[e.id] ??= []).filter(x => beside || JSON.stringify(x.scope) !== k); if (e.id === 'Requisition') set.add(k)
    const suzerain = e.id === 'Corvee' ? e.suzerain === undefined ? standing.get(e) : lordsNamed(e.suzerain) : null
    if (e.value !== null) list.push({ scope, value: e.value, declaredTurn: ctx.state.meta.turn, seq: ctx.state.meta.seq, ...(e.precedence ? { precedence: e.precedence } : {}), ...(e.domains ? { domains: [...e.domains] } : {}), ...(e.binding ? { binding: true } : {}), ...(e.goods ? { goods: [...e.goods] } : {}), ...(e.pools ? { pools: [...e.pools] } : {}), ...(e.id === 'Corvee' ? { suzerain } : {}) }); law[e.kind][e.id] = e.id.startsWith('Veto.') && e.value !== null ? capVetoes(list, scopeCtx(ctx, country)) : list } }

/** What a bundle of Rights/Duties entries does to one cell, as a Veto impact. Shared by the reform action and rebel-peace concessions. */
export function lawImpact(ctx, country, entries, key) {
  let l = 0; const sc = scopeCtx(ctx, country)
  for (const e of entries) if (e.id !== 'Requisition' && covers(e.scope ?? { kind: 'empire' }, key, sc)) { const cur = e.kind === 'rights' ? ctx.derive.polity.right(key, e.id) : ctx.derive.polity.duty(key, e.id, 0)
    const list = ctx.state.polity.law[country]?.[e.kind]?.[e.id] ?? []
    let next = e.value
    if (e.precedence || list.some(x => x.precedence)) {      // Precedence in play: compare the EFFECTIVE value before and after the change
      const k = JSON.stringify(e.scope ?? { kind: 'empire' }), after = list.filter(x => JSON.stringify(x.scope) !== k)
      if (e.value !== null) after.push({ scope: e.scope ?? { kind: 'empire' }, value: e.value, precedence: e.precedence, declaredTurn: ctx.state.meta.turn, seq: Infinity })
      next = resolveState(after, key, sc) ?? (e.kind === 'rights' ? ctx.ruleset.rights?.[e.id]?.silentDefault : 0) }
    const won = resolveEntry(list, key, sc), old = won?.goods ?? won?.pools, named = e.goods ?? e.pools, lists = old || named || Array.isArray(cur) || Array.isArray(next)
    l += (e.kind === 'rights' ? -1 : 1) * (lists ? rightSize(ctx.ruleset, e.id, next, named) - rightSize(ctx.ruleset, e.id, cur, old) : loss(cur, next))
    if (e.kind === 'rights' && SEATS.includes(e.id)) {          // what a seat may speak on is part of it: all domains together weigh as much as the seat
      const kind = e.id === SEAT.region ? 'region' : 'empire', had = cur === true ? seatDomains(ctx, key, kind) ?? [] : [], bound = cur === true && seatBinding(ctx, key, kind), binds = next === true && e.binding === true, has = next === true ? e.domains ?? DOMAINS : []
      l += (had.filter(d => !has.includes(d)).length - has.filter(d => !had.includes(d)).length) / DOMAINS.length + (Number(bound) - Number(binds)) * sayKey(ctx, 'assembly.bindingWorth') } }
  const take = requisitionChange(ctx, country, entries, key), c = cellsOf(ctx)[key], felt = (take * (c.salesValue ?? 0) - corveeGain(ctx, country, entries, key)) / Math.max(1, (c.salesValue ?? 0) + (c.wealth ?? 0))      // a requisition weighs what it takes, like a tax; serfs weigh what they bring their suzerain
  return { cost: clamp01(Math.max(0, 0.3 * l) + Math.max(0, felt)), relief: clamp01(Math.max(0, -0.3 * l) + Math.max(0, -felt)) } }
/** What the entries add to (or take from) the worth of the goods the serfs of a cell make for it in a turn. */
function corveeGain(ctx, country, entries, key) {
  const mine = entries.filter(e => e.kind === 'duties' && e.id === 'Corvee' && !e.whole); if (!mine.length) return 0
  const at = e => JSON.stringify(e.scope ?? { kind: 'empire' }), list = ctx.state.polity.law[country]?.duties?.Corvee ?? [], set = new Set(mine.map(at)), sc = scopeCtx(ctx, country), C = cellsOf(ctx)
  const next = [...list.filter(e => !set.has(at(e))), ...mine.filter(e => e.value !== null).map(e => ({ ...e, scope: e.scope ?? { kind: 'empire' }, suzerain: e.suzerain === undefined ? standingSuzerain(ctx, country, e.scope ?? { kind: 'empire' }) : e.suzerain, declaredTurn: ctx.state.meta.turn, seq: Infinity }))]
  const worth = laws => sum(regionCells(ctx, parseCellKey(key).region).map(k => { const e = C[k].population > 0 && k !== key ? resolveEntry(laws, k, sc) : null; if (!e?.suzerain || !(e.value > 0)) return 0
    const mine = lordShares(ctx, k, e.suzerain).parts.find(p => p.lords.includes(key)); return mine ? mine.share * e.value * rightSize(ctx.ruleset, 'Corvee', 1, e.pools) * (C[k].salesValue ?? 0) * ctx.derive.polity.compliance(k).involuntary * partOf(ctx, mine.lords, [key]) : 0 }))
  return worth(next) - worth(list) }
/** By how much the entries change the part of its goods (by worth, 0..1) a cell must hand over under the Requisition Duty. An entry marked `whole` carries the `worth` of all that will hold for the cell. */
export function requisitionChange(ctx, country, entries, key) {
  const mine = entries.filter(e => e.kind === 'duties' && e.id === 'Requisition'); if (!mine.length) return 0
  const sc = scopeCtx(ctx, country), list = ctx.state.polity.law[country]?.duties?.Requisition ?? [], at = e => JSON.stringify(e.scope ?? { kind: 'empire' }), set = new Set(mine.map(at)), whole = mine.find(e => e.whole)
  return (whole ? whole.worth : requisitionWorth(ctx, key, [...list.filter(e => !set.has(at(e))), ...mine.filter(e => e.value !== null)], sc)) - requisitionWorth(ctx, key, list, sc) }

/** What each cell of Country `from` loses by coming under the law of `to`: the loss size of swapping every Right and Duty either law writes. Read BEFORE the change of owner. */
export function lawChangeCost(ctx, key, from, to) {
  const P = ctx.state.polity.law, sc = scopeCtx(ctx, to), entries = []
  for (const kind of ['rights', 'duties']) for (const id of new Set([...Object.keys(P[from]?.[kind] ?? {}), ...Object.keys(P[to]?.[kind] ?? {})]))
    { if (id === 'Requisition') { entries.push({ kind, id, whole: true, value: 0, worth: requisitionWorth(ctx, key, P[to]?.[kind]?.[id], sc) }); continue }
      const won = resolveEntry(P[to]?.[kind]?.[id] ?? [], key, sc)
      entries.push({ kind, id, value: won?.value ?? (kind === 'rights' ? ctx.ruleset.rights?.[id]?.silentDefault : 0), ...(won?.domains ? { domains: won.domains } : {}), ...(won?.binding ? { binding: true } : {}), ...(won?.goods ? { goods: won.goods } : {}), ...(won?.pools ? { pools: won.pools } : {}), ...(id === 'Corvee' ? { whole: true } : {}) }) }
  return lawImpact(ctx, from, entries, key).cost }

export function registerRemainingActions(reg) {
  // Generic Rights/Duties reform bundle: sets scoped entries (most specific scope wins at read). value === null removes the entry for that scope.
  reg.register({ id: 'reformRightsDuties', module: 'polity', class: 'event', defaultVisibility: 'public', costs: () => [], axisLoads: { conservatism_reformism: -1 },
    gateDomain: (ctx, a) => (a.params.entries ?? []).map(e => domainOf(e.id)).find(Boolean) ?? null,
    gateDomains: (ctx, a) => [...new Set((a.params.entries ?? []).filter(e => !endsVeto(ctx, a.actor?.country, e)).map(e => domainOf(e.id)).filter(Boolean))],
    freeDomains: (ctx, a) => [...new Set((a.params.entries ?? []).filter(e => endsVeto(ctx, a.actor?.country, e)).map(e => domainOf(e.id)))],      // matters no Veto counts in
    validate: (ctx, a) => { const es = a.params?.entries; if (!Array.isArray(es) || !es.length) return { ok: false, reasons: ['entries required'] }
      for (const e of es) if (!['rights', 'duties'].includes(e.kind) || !ctx.ruleset[e.kind]?.[e.id]) return { ok: false, reasons: [`unknown ${e.kind}.${e.id}`] }
      for (const e of es) if (e.domains !== undefined && !(SEATS.includes(e.id) && Array.isArray(e.domains) && e.domains.every(d => ctx.ruleset.rights?.[`Veto.${d}`])))
        return { ok: false, reasons: ['domains belong to a council seat and must be Veto domains'] }
      for (const e of es) if (e.binding !== undefined && !(SEATS.includes(e.id) && typeof e.binding === 'boolean')) return { ok: false, reasons: ['binding belongs to a council seat and is true or false'] }
      for (const e of es) if (e.kind === 'rights' && e.id.startsWith('Veto.') && ![true, false, null, 'weak', 'strong'].includes(e.value)) return { ok: false, reasons: ['a Veto is strong, weak or none'] }
      const fault = es.map(e => listFault(ctx.ruleset, e)).find(Boolean); if (fault) return { ok: false, reasons: [fault] }
      return { ok: true } },
    // a bigger requisition is Extraction, a smaller or lifted one Investment
    axisShift: (ctx, a) => { const country = a.actor.country, es = a.params.entries, take = es.some(e => e.id === 'Requisition') ? sum(Object.entries(cellsOf(ctx)).filter(([k]) => ctx.derive.worldmap.regionOwner(parseCellKey(k).region) === country).map(([k, c]) => requisitionChange(ctx, country, es, k) * c.population)) : 0
      return { ...(es.every(e => e.id === 'Requisition') ? {} : { conservatism_reformism: -1 }), ...(Math.abs(take) > 1e-9 ? { extraction_investment: Math.sign(take) } : {}) } },
    impact: (ctx, a, key) => lawImpact(ctx, a.actor.country, a.params.entries, key),
    apply: (ctx, a) => applyLawEntries(ctx, a.actor.country, a.params.entries) })
  reg.register({ id: 'setMobilityGap', module: 'polity', class: 'event', defaultVisibility: 'public', gateDomain: () => 'administration', costs: () => [], axisLoads: { homogenizing_pluralist: -1 },
    validate: (ctx, a) => typeof a.params?.gap === 'number' && a.params.from && a.params.to && a.params.from !== a.params.to ? { ok: true } : { ok: false, reasons: ['gap, from, to required'] },
    apply: (ctx, a) => { ((ctx.state.polity.mobilityGap ??= {})[a.actor.country] ??= {})[`${a.params.from}>${a.params.to}`] = a.params.gap } })       // blocks further conversion only; never reverts movers
  reg.register({ id: 'declareConvergence', module: 'polity', class: 'event', defaultVisibility: 'public', gateDomain: () => 'administration', costs: () => [], axisLoads: { conservatism_reformism: -1 },
    validate: ctx => (convergenceCandidates(ctx).length ? { ok: true } : { ok: false, reasons: ['no cell pair with checklist distance 0'] }),
    apply: (ctx, a) => ctx.schedule({ dueStep: 8, kind: 'polity.converge', payload: { scope: a.params?.scope ?? null }, source: a.id }) })
  reg.register({ id: 'forceConvergence', module: 'polity', class: 'event', cellAvailability: 'defiance', minRung: 4, defaultVisibility: 'public', costs: () => [], axisLoads: { conservatism_reformism: -1 },
    propose: (ctx, key) => (convergenceCandidates(ctx).some(p => p.includes(key)) ? {} : null),
    utility: (ctx, key) => { const c = cellsOf(ctx)[key], inv = ctx.derive.polity.compliance(key).involuntary, anger = Math.max(0, ...Object.values(c.grievance ?? {}))
      return ctx.T('conv.force') * anger * (1 - inv) - ctx.T('defy.risk') * inv },
    validate: () => ({ ok: true }), apply: (ctx, a) => ctx.schedule({ dueStep: 8, kind: 'polity.converge', payload: { cell: a.actor.key }, source: a.id }) })
  // ---- propaganda: standing commitment. Cells direct Culture/Teaching labour; the Government directs Coordination. Covert for non-Government actors by default.
  reg.register({ id: 'propaganda', module: 'polity', class: 'commitment', gateDomain: () => null, axisLoads: {}, costs: () => [],
    defaultVisibility: 'covert',
    validate: (ctx, a) => { const p = a.params ?? {}; if (!(p.amount > 0)) return { ok: false, reasons: ['amount must be > 0'] }
      if (a.actor.kind === 'government') return { ok: true }
      if (!PROPAGANDA_POOLS.includes(p.pool)) return { ok: false, reasons: [`pool must be one of ${PROPAGANDA_POOLS}`] }
      return p.amount <= freePoolLabour(ctx, a.actor.key, p.pool) + 1e-9 ? { ok: true } : { ok: false, reasons: ['not enough free labour in the pool (zero-sum with ordinary use)'] } },
    apply: (ctx, a) => { ctx.state.commitments.push({ id: a.id, actor: a.actor, type: 'propaganda', claims: [], since: ctx.state.meta.turn, renew: true, params: { ...a.params, targets: a.params.targets ?? { kind: 'empire' } } }) },
    affectedCells: (ctx, a) => [] })
  reg.register({ id: 'liftPropaganda', module: 'polity', class: 'event', gateDomain: () => null, defaultVisibility: 'public', costs: () => [], axisLoads: {},
    validate: (ctx, a) => (ctx.state.commitments.some(c => c.id === a.params?.id && c.type === 'propaganda') ? { ok: true } : { ok: false, reasons: ['no such commitment'] }),
    apply: (ctx, a) => { ctx.state.commitments = ctx.state.commitments.filter(c => c.id !== a.params.id) } })
  // ---- counter-propaganda (cell, permitted, pool-gated): the cell pulls ITSELF back toward its own baseline; re-decided every turn like hoarding
  reg.register({ id: 'counterPropaganda', module: 'polity', class: 'commitment', cellAvailability: 'permitted', minRung: 1, defaultVisibility: 'public', costs: () => [], axisLoads: {},
    propose: (ctx, key) => { const c = cellsOf(ctx)[key], free = freePoolLabour(ctx, key, 'Culture'), drift = Object.values(c.prefMods ?? {}).flat().reduce((s, m) => s + Math.abs(m.value), 0)
      return free > 0 && drift > ctx.T('eps.modifier') ? { pool: 'Culture', amount: ctx.T('cprop.frac') * free } : null },
    utility: (ctx, key) => ctx.T('cprop.k') * Object.values(cellsOf(ctx)[key].prefMods ?? {}).flat().reduce((s, m) => s + Math.abs(m.value), 0) - 0.01,
    validate: () => ({ ok: true }),
    apply: (ctx, a) => { const c = cellsOf(ctx)[a.actor.key], ideal = Object.fromEntries(Object.keys(c.prefMods ?? {}).map(ax => [ax, c.pref?.[ax] ?? 0])); pushPreference(ctx, c, ideal, a.params.amount, { source: a.id }) } })
}
