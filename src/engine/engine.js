// engine/engine.js — pure turn resolution. No DOM, no Date, no Math.random.
import { cloneForTurn } from '../kernel/clone.js'
import { makeRng } from '../kernel/rng.js'
import { makeMemo } from '../kernel/derive.js'
import { ClaimLedger } from '../kernel/claims.js'
import { stance, approves } from '../kernel/stance.js'
import { openBooks, closeBooks, watchLedgers } from '../kernel/books.js'

export class ActionRegistry {
  constructor() { this.types = new Map() }
  register(t) { if (t.thresholdBound && typeof t.targetScale !== 'function') throw new Error(`${t.id}: threshold-bound types must declare targetScale`); this.types.set(t.id, t) }
  get(id) { const t = this.types.get(id); if (!t) throw new Error(`unknown action type ${id}`); return t }
  cellTypes() { return [...this.types.values()].filter(t => t.cellAvailability) }
}

export function makeCtx(state, ruleset, {modules, registry, start, viewer}) {
  const memo = makeMemo(), rng = makeRng(state.meta.rng)
  const ctx = { state, ruleset, start, viewer, rng, modules, registry,
    T: key => { const t = ruleset.tuning[key]; if (!t) throw new Error(`missing tuning key ${key}`); return t.value },
    derive: {}, handlers: {}, decayFns: Object.assign({}, ...modules.map(m => m.decayFns ?? {})), report: null, harmQueue: [], polityQueue: {requisitionHits: []},
    epoch: 0, landEpoch: 0,      // counts the changes of the state: an index kept on ctx is good while it stands
    /** The state has changed: drop what was derived from it. `keepLand` = owners, Regions, presence and the list of cells did not change. */
    bump: (keepLand = false) => { memo.bump(keepLand); ctx.epoch++; if (!keepLand) { ctx.landEpoch++; ctx._byCountry = null; ctx._byNation = null } }, module: id => modules.find(m => m.id === id), schedule: spec => schedule(ctx, spec), nextId: prefix => nextId(ctx, prefix) }
  ctx.services = {}
  for (const m of modules) { ctx.services[m.id] = Object.fromEntries(Object.entries(m.services ?? {}).map(([k, f]) => [k, (...a) => f(ctx, ...a)])); ctx.derive[m.id] = {}; for (const [k, f] of Object.entries(m.derive ?? {})) ctx.derive[m.id][k] = m.direct?.includes(k) ? (a, b, c, d) => f(ctx, a, b, c, d) : memo.fn(`${m.id}.${k}`, f, ctx, m.fixed?.includes(k) ? 'fixed' : m.land?.includes(k) ? 'land' : 'state'); Object.assign(ctx.handlers, m.handlers ?? {}) }
  return ctx
}

// `executed` = ids of every act; `orders` = the player's own orders that were carried out. An order in the report says whose it is and what it was about, so that a reader can tell what concerns it.
export class TurnReport { constructor() { this.executed = []; this.orders = []; this.rejected = []; this.refused = []; this.leftOut = []; this.considered = []; this.entitlementLosses = []; this.battles = []; this.disengagements = []; this.ledger = {} }
  reject(a, reasons) { this.rejected.push({id: a.id, type: a.type, actor: a.actor, params: a.params, reasons}) }
  /** An order over several Regions carried out without those where a Veto stopped it. */
  leaveOut(a, g, domain = null) { this.leftOut.push({id: a.id, type: a.type, actor: a.actor, params: a.params, domain, parts: g.leftOut, holders: g.leftHolders}) }
  refuse(a, g, domain = null) { this.refused.push({id: a.id, type: a.type, actor: a.actor, params: a.params, domain, holders: g.holders}) } }

// ---- scheduler (deferred effects)
export function nextId(ctx, prefix) { return `${prefix}${ctx.state.meta.seq = (ctx.state.meta.seq ?? 0) + 1}` }
export const schedule = (ctx, {dueTurnOffset = 0, dueStep, kind, payload, source}) =>
  ctx.state.pending.push({id: nextId(ctx, 'pe'), dueTurn: ctx.state.meta.turn + dueTurnOffset, dueStep, kind, payload, source})
export function runDue(ctx, step) {
  const due = ctx.state.pending.filter(p => p.dueTurn === ctx.state.meta.turn && p.dueStep === step)
  for (const p of due) ctx.handlers[p.kind](ctx, p.payload)
  ctx.state.pending = ctx.state.pending.filter(p => !due.includes(p))
}

// ---- gating (derived, never stored)
/** The Veto domains an act falls under: `gateDomains` where one act can touch several (a bundle of laws), else its one `gateDomain`. */
export const domainsOfAct = (ctx, a) => { const t = ctx.registry.get(a.type); return t.gateDomains?.(ctx, a) ?? [t.gateDomain?.(ctx, a)].filter(Boolean) }
/** The matters of an act on which no Veto counts, only a Council or an Assembly whose decisions are obligatory: taking a Veto away. */
export const freeDomainsOf = (ctx, a) => ctx.registry.get(a.type).freeDomains?.(ctx, a) ?? []
/** The Vetoes on an act. A bundle is judged on every domain it touches: it goes through only when no domain stops it, and one strong refusal makes the whole refusal strong. */
export function gate(ctx, a) {
  const g = gateWhole(ctx, a); if (!g.blocked || g.foreign?.length) return g
  const parts = ctx.registry.get(a.type).gateParts?.(ctx, a) ?? []; if (!parts.length) return g      // `gateParts` = the parts (cells of a call to arms, provinces of a transfer) of an act that can be carried out for one and not for another: a Veto stops it only where it is enforced (designer 2026-12-29)
  const by = parts.map(part => [part, gateWhole(ctx, {...a, within: part})]), left = by.filter(([, p]) => p.blocked), held = ctx.registry.get(a.type).gateShare      // `gateShare(ctx, a, part, holders)` = how much of a part (0..1) those who refuse can keep back
  const share = held ? Object.fromEntries(left.map(([part, p]) => [part, p.foreign?.length ? 1 : held(ctx, a, part, p.holders)]).filter(([, x]) => x < 1 - 1e-9)) : {}, some = Object.keys(share).length > 0; if (left.length === parts.length && !some) return g
  if (!left.length) return {blocked: false, verdicts: g.verdicts, weak: [], strong: []}
  return {blocked: false, verdicts: g.verdicts, weak: [], strong: [], leftOut: left.map(([part]) => part), ...(some ? {leftShare: share} : {}), leftHolders: [...new Set(left.flatMap(([, p]) => p.holders))]}
}
/** The act as it is carried out: without the parts for which a Veto stopped it (`except`); `exceptPart` = {part: share kept back} where that is only a share. */
export const spared = (a, g) => (g.leftOut?.length ? {...a, params: {...a.params, except: g.leftOut.filter(k => !(k in (g.leftShare ?? {}))), ...(g.leftShare ? {exceptPart: g.leftShare} : {})}} : a)
function gateWhole(ctx, a) {
  const domains = domainsOfAct(ctx, a)
  if (domains.length <= 1) return gateOn(ctx, a, domains[0] ?? null)
  const all = domains.map(d => gateOn(ctx, a, d)), join = f => [...new Set(all.flatMap(g => f(g) ?? []))], strong = join(g => g.strong), weak = join(g => g.weak).filter(k => !strong.includes(k)), foreign = join(g => g.foreign), overridden = join(g => g.overridden)
  const verdicts = [...new Map(all.flatMap(g => g.verdicts ?? []).sort((x, y) => y.s - x.s).map(v => [v.cell, v])).values()].sort((x, y) => (x.cell < y.cell ? -1 : 1))
  if (!all.some(g => g.blocked)) return {blocked: false, verdicts, weak, strong, ...(overridden.length ? {overridden} : {})}
  return {blocked: true, ...(foreign.length ? {foreign} : {weakOnly: !strong.length}), holders: join(g => (g.blocked ? g.holders : null)), verdicts, weak, strong}
}
function gateOn(ctx, a, domain) {
  const t = ctx.registry.get(a.type)
  if (!domain) return {blocked: false}
  const holders = ctx.module('polity').gateHolders(ctx, a.actor, domain).filter(c => !t.gateFilter || t.gateFilter(ctx, a, c)), foreign = ctx.module('diplomacy')?.foreignVetoes?.(ctx, a, domain) ?? []      // DomainVeto grantees (Countries) also hold a Veto
  if (!holders.length && !foreign.length) return {blocked: false}
  const polity = ctx.module('polity'), judge = c => stance(c, a, ctx, polity.stanceFns(ctx, a.type)), verdicts = holders.map(c => ({cell: c, s: judge(c)})), refused = verdicts.filter(v => !approves(v.s, ctx))
  const weak = polity.vetoLevel ? refused.filter(v => polity.vetoLevel(ctx, v.cell, domain) === 'weak').map(v => v.cell) : [], isWeak = new Set(weak)
  const stop = !weak.length ? null : new Set(a.voted ? refused.filter(v => !isWeak.has(v.cell)).map(v => v.cell) : polity.blockers(ctx, domain, verdicts.map(v => ({cell: v.cell, yes: approves(v.s, ctx)})), c => approves(judge(c), ctx), ctx.module('administration')?.votersFor?.(ctx, a, domain) ?? null))      // two thirds of the competent body override a weak Veto; `voted` = they have
  const refusers = stop ? refused.filter(v => stop.has(v.cell)) : refused, strong = refused.filter(v => !isWeak.has(v.cell)).map(v => v.cell), overridden = refused.filter(v => !refusers.includes(v)).map(v => v.cell)
  if (foreign.length) return {blocked: true, foreign, holders: [...refusers.map(v => v.cell), ...foreign], verdicts, weak, strong}
  return refusers.length ? {blocked: true, holders: refusers.map(v => v.cell), verdicts, weak, strong, weakOnly: !strong.length} : {blocked: false, verdicts, weak, strong, ...(overridden.length ? {overridden} : {})}
}
export function validate(ctx, a) {
  const t = ctx.registry.get(a.type), v = t.validate ? t.validate(ctx, a) : {ok: true}
  return v.ok === false ? v : {ok: true}
}
/** Decision Log entry. `id` is the action's own id (so harm hand-offs can point at it); `loads` is the act's realized direction on the Portrait axes, snapshotted by the caller BEFORE apply
 *  (the action type's `axisShift`, else its static `axisLoads`); omitted when the type declares neither. */
export function writeLog(ctx, a, t, loads) {
  const e = {id: a.id, actor: a.actor, action_type: a.type, visibility: a.visibility ?? t.defaultVisibility ?? 'public',
    turn: ctx.state.meta.turn, affected_cells: t.affectedCells ? t.affectedCells(ctx, a) : []}
  if (loads) e.loads = {...loads}
  ctx.state.polity.log.push(e)
}

function step2(ctx, planned) {
  ctx.claims = new ClaimLedger(res => ctx.module(res.module ?? 'economics').produced?.(ctx, res) ?? Infinity)
  const cellActs = ctx.dryRun ? [] : ctx.module('polity')?.decideCellActions?.(ctx) ?? []      // a preview never guesses what cells will do
  const late = a => (ctx.registry.get(a.type)?.early ? 0 : 1)
  const all = [...planned, ...cellActs].sort((a, b) => late(a) - late(b) || (a.actor.kind + (a.actor.country ?? a.actor.key)).localeCompare(b.actor.kind + (b.actor.country ?? b.actor.key)) || a.id.localeCompare(b.id))
  for (const a of all) act(ctx, a)
  if (!ctx.dryRun) for (const m of ctx.modules) for (const a of m.afterOrders?.(ctx) ?? []) act(ctx, a)      // module hook: acts that fall due once the orders are in (a saved draft whose debate ends this turn)
  const accepted = (ctx.state.admin?.answers ?? []).filter(a => a.vetoSettled)                      // packages accepted just now run at once, after the other orders
  if (accepted.length) { ctx.state.admin.answers = ctx.state.admin.answers.filter(a => !a.vetoSettled); for (const a of accepted) act(ctx, a) }
}
function act(ctx, a) {
  if (ctx.overruled?.has(a.id)) return                                                            // the Government set aside the decision that adopted it (administration, overruleDecision)
  const t = ctx.registry.get(a.type)
  const v = validate({...ctx, state: ctx.start}, a); if (!v.ok) { ctx.report.reject(a, v.reasons ?? ['invalid']); return }
  let g = a.vetoSettled ? {blocked: false} : gate(ctx, a)                                       // an accepted debate package: its Vetoes were settled when it was drafted
  if (a.vetoSettled && t.gateParts) { const p = gate(ctx, a); if (p.leftOut) g = p }
  if (g.leftOut && a.forceThroughControl) g = {...g, leftOut: null, blocked: true, weakOnly: false, holders: g.leftHolders}
  if (g.leftOut) { ctx.report.leaveOut(a, g, t.gateDomain?.(ctx, a) ?? null); a = spared(a, g) }
  const refuse = () => { ctx.report.refuse(a, g, t.gateDomain?.(ctx, a) ?? null); for (const m of ctx.modules) m.onRefused?.(ctx, a, g) }        // module hook: a refused order may leave a trace
  if (g.foreign?.length) { refuse(); return }                                    // a foreign Veto cannot be forced through Control
  const consider = () => { const taken = ctx.modules.some(m => m.onConsider?.(ctx, a, g.holders ?? [])); if (taken) { ctx.report.considered.push({id: a.id, type: a.type}); ctx.bump(true) } return taken }      // module hook: an assembly takes the law into consideration instead
  if (g.blocked && !a.forceThroughControl) { if (!g.weakOnly || !consider()) refuse(); return }                   // a weak Veto alone does not keep a law from being debated: the vote may override it
  if (g.blocked) { const polity = ctx.module('polity'); polity.entitlementLoss(ctx, g.holders, a); const others = polity.overruleVeto?.(ctx, g.holders, a) ?? []; ctx.report.entitlementLosses.push({id: a.id, holders: g.holders, others}) }
  if (consider()) return
  if (!ctx.claims.lockAll((t.costs?.(ctx, a) ?? []))) { ctx.report.reject(a, ['insufficient']); return }
  const loads = typeof t.axisShift === 'function' ? t.axisShift(ctx, a) : t.axisLoads      // the act's direction, read from the state it is about to change
  const told = a.actor.kind === 'government' && a.actor.country === ctx.start.player && !a.id.startsWith('ai.') ? {id: a.id, type: a.type, actor: a.actor, params: a.params, domain: t.gateDomain?.(ctx, a) ?? null} : null
  for (const m of ctx.modules) m.onAct?.(ctx, a, t)                                         // module hook, BEFORE apply (it reads the state the act is about to change): a Right granted during a debate is a concession
  watchLedgers(ctx, a.type, () => t.apply(ctx, a)); writeLog(ctx, a, t, loads); ctx.report.executed.push(a.id); if (!t.keepsAll) ctx.bump(!!t.keepsLand)
  if (told) ctx.report.orders.push(told)
}

export function resolveTurn(state0, ruleset, orders, {modules, registry, viewer, aiOrders = () => [], dryRun = false}) {
  const state = cloneForTurn(state0, modules)
  const ctx = makeCtx(state, ruleset, {modules, registry, start: state0, viewer})
  ctx.report = new TurnReport(); ctx.dryRun = dryRun
  const answers = state.admin?.answers ?? []; if (state.admin) state.admin.answers = []           // answers adopted by the holders of an assembly last turn (administration/decision.js) run as ordinary Government actions now
  const planned = dryRun ? [...orders, ...answers.filter(a => a.actor?.country === viewer)] : [...orders, ...aiOrders(state0, ruleset), ...answers]      // dry run (preview): the viewer's own acts only
  openBooks(ctx)
  for (let n = 1; n <= 8; n++) watchLedgers(ctx, 'other', () => {
    ctx.bump(); runDue(ctx, n)
    if (n === 2) step2(ctx, planned)
    else if (!(dryRun && n === 1)) for (const m of modules) m.steps?.[n]?.(ctx)                    // dry run: no shocks
  })
  closeBooks(ctx)
  state.meta.turn += 1; state.meta.rng = ctx.rng.state()
  return {state, report: ctx.report}
}
