// client/turnJob.js — one turn as a pure job, shared by the main thread and the background worker (client/turnWorker.js). No DOM.
import { resolveTurn, makeCtx } from '../engine/engine.js'
import { preflight } from '../engine/preview.js'
import { createModules, createRegistry } from '../modules/index.js'
import { aiOrders, autopilotOrders } from '../modules/ai/index.js'
import { steady } from '../modules/economics/derive.js'
import { cloneState } from '../kernel/clone.js'

/** Planning only reads the state, so it runs on the state itself, not on a copy, and the economy lookups (hubs, zones, cells by Region) hold while it runs.
 *  `ctx._plan` marks such a ctx: nothing of its state changes for as long as it lives.
 *  The autopilot marks the player's Country as AI-run, so it gets the Countries as a copy. */
const planned = (ctx, plan) => { ctx._plan = new Map(); return cloneState(steady(ctx, () => plan(ctx))) }      // the orders may name parts of the state: they leave as copies
export const makeDeps = () => ({ modules: createModules(), registry: createRegistry() })
/** AI orders depend only on the start-of-turn state (never on the player's queue), so they can be computed once and reused. */
export const planAi = (state, ruleset, { modules, registry }) => planned(makeCtx(state, ruleset, { modules, registry, start: state }), aiOrders)
/** Resolve the turn. `ai` = orders already planned for this same state; `onAi` receives a fresh plan before resolution touches it. */
export function runTurn({ state, ruleset, orders, ai, autopilot }, deps, onAi) {
  const r = resolveTurn(state, ruleset, orders, { ...deps, aiOrders: () => { const others = () => { if (ai) return ai; const plan = planAi(state, ruleset, deps); onAi?.(plan); return plan }
    return autopilot ? [...others(), ...planned(makeCtx({ ...state, countries: structuredClone(state.countries) }, ruleset, { ...deps, start: state }), ctx => autopilotOrders(ctx, orders))] : others() } })
  return { state: r.state, report: r.report } }
const sum = a => a.reduce((s, x) => s + x, 0)
/** Per-Country figures of one state, kept in the history. Only reads, so the state is not copied. */
export function summarize(state, ruleset, { modules, registry }) {
  const ctx = makeCtx(state, ruleset, { modules, registry, start: state }), out = { turn: state.meta.turn, countries: {} }
  for (const cid of Object.keys(state.countries)) { const cs = Object.values(state.polity.cells).filter(c => ctx.derive.worldmap.regionOwner(c.region) === cid), pop = sum(cs.map(c => c.population)) || 1
    out.countries[cid] = { population: pop, ledger: state.admin.governments[cid].ledger, subsistence: sum(cs.map(c => c.satisfaction.subsistence * c.population)) / pop,
      grievance: sum(cs.map(c => (c.grievance.subsistence ?? 0) * c.population)) / pop, questions: ctx.derive.polity.factionQuestions().filter(q => q.country === cid).length } }
  return out }
/** `job.turns` turns in a row, each passed to `onTurn` as soon as it is done. The queued orders act in the first turn only. */
export function runTurns(job, deps, onTurn) {
  let { state, orders, ai } = job
  for (let i = 0; i < job.turns; i++) {
    const r = runTurn({ ...job, state, orders, ai }, deps)
    state = r.state; orders = []; ai = undefined
    onTurn({ state, report: r.report, summary: summarize(state, job.ruleset, deps) }) } }
const held = new Map()      // worker side: name -> {state, ruleset}: the state of the last job and the one it produced (client/precompute.js names them)
/** One turn from a named state: `job.base` is the name; `job.state` and `job.ruleset` come along only when the worker does not have it yet. */
function runNamed(id, job, deps, post) {
  const start = job.state ? { state: job.state, ruleset: job.ruleset } : held.get(job.base); if (!start) return post({ id, forgotten: true })
  const result = runTurn({ ...job, ...start }, deps, ai => post({ id, ai })), name = `${job.base.split('>')[0]}>${id}`
  held.clear(); held.set(job.base, start); held.set(name, { state: result.state, ruleset: start.ruleset }); post({ id, name, result })
  if (!job.autopilot) post({ id, warnings: warningsOf(start, job.orders, deps) }) }
/** The advisory warnings for End Turn (engine/preview.js), made after the turn so that they are ready when the player presses it; null = could not be made. */
const warningsOf = ({ state, ruleset }, orders, deps) => { try { return preflight(state, ruleset, orders, state.player, deps) } catch { return null } }
/** The worker's message handler: `{id, job}` in. One turn: `{id, ai}` (early, when newly planned) and then `{id, name, result}` and `{id, warnings}`, or `{id, forgotten}` when it does not have the state named by `job.base`.
 *  A job with `turns`: one `{id, turn}` per turn. `{id, error}` on failure. */
export function handleJob({ id, job }, post, deps) {
  try { if (job.turns) runTurns(job, deps, turn => post({ id, turn })); else runNamed(id, job, deps, post) }
  catch (e) { post({ id, error: String(e?.stack ?? e) }) } }
