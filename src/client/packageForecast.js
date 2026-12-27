// client/packageForecast.js — the forecast of the Debate Screen (ui__kb): the real turn engine plays the coming turns with the drafted package accepted, or with nothing decided when it is empty.
// `forecastJob` is the pure job (page thread or client/turnWorker.js); `PackageForecast` keeps the results of one state version on the page.
import { makeCtx } from '../engine/engine.js'
import { cloneState } from '../kernel/clone.js'
import { runTurn } from './turnJob.js'
import { TurnStream } from './turnStream.js'
import { debateAct } from '../modules/administration/decision.js'

/** Turns played after the last debate of the package would have ended. */
export const FORECAST_TURNS = 5
const level = () => ({ groups: 0, people: 0 }), add = (b, c) => { b.groups++; b.people += c.population }
const cellsOf = (ctx, country) => Object.values(ctx.state.polity.cells).filter(c => ctx.derive.worldmap.regionOwner(c.region) === country)

/** The unrest of a Country in one state: its factions over compliance (one per need, as in the Questions), and the people by the worst form of non-compliance their rung allows, each counted once:
 *  petition (rung 1: petitions and hoarding), refusal (2: tax refusal and withheld duties), armed (4). */
export function unrest(ctx, country) {
  const P = ctx.state.polity, forms = { petition: level(), refusal: level(), armed: level() }, factions = []
  for (const q of ctx.derive.polity.factionQuestions()) { if (q.country !== country) continue
    const f = { need: q.need, ...level() }; for (const k of q.cells) add(f, P.cells[k]); factions.push(f) }
  for (const c of cellsOf(ctx, country)) { const r = Math.max(0, ...Object.keys(ctx.ruleset.needs).map(n => P.rung?.[`${c.key}|${n}`] ?? 0))
    if (r >= 1) add(forms[r >= 4 ? 'armed' : r >= 2 ? 'refusal' : 'petition'], c) }
  return { factions: factions.sort((a, b) => b.people - a.people), forms } }

/** Whose grievance and satisfaction differ between two states, per need, by at least `CHANGE`: [{need, what: 'grievance' | 'satisfaction', up, down}], needs with no change left out. Cells that exist in both only. */
export const CHANGE = 0.02
export function moodChange(from, to, country) {
  const was = from.state.polity.cells, now = cellsOf(to, country), out = []
  for (const need of Object.keys(to.ruleset.needs)) for (const what of ['grievance', 'satisfaction']) { const up = level(), down = level()
    for (const c of now) { const a = was[c.key]?.[what]?.[need], b = c[what]?.[need]; if (!was[c.key] || (what === 'satisfaction' && (a === undefined || b === undefined))) continue
      const by = (b ?? 0) - (a ?? 0); if (by >= CHANGE) add(up, c); else if (by <= -CHANGE) add(down, c) }
    if (up.groups || down.groups) out.push({ need, what, up, down }) }
  return out }

/** job = {state, ruleset, orders, turns, forecast: {country, keys, acts}}. The coming turn is resolved with the other queued orders and the package accepted (its measures run from the turn after); with no measures
 *  nothing is decided. Later turns have no orders of the player. Yields `{turn, ...unrest, mood, dropped}` once per turn; `mood` = the change since today, `dropped` = measures the engine refuses, with the reason. */
export function* forecastTurns(job, deps) {
  const { country, keys, acts } = job.forecast, ruleset = job.ruleset, start = cloneState(job.state), D = start.polity.debate ?? {}
  const make = state => makeCtx(state, ruleset, { ...deps, start: state }), before = make(start), mine = o => o.type === 'proposeAnswer' && o.actor?.country === country && [o.params.questionKey, ...(o.params.questionKeys ?? [])].some(k => keys.includes(k))
  for (const k of keys) if (D[k]) delete D[k].proposal                       // the draft stands in for whatever was proposed before
  const dropped = [], sent = []
  acts.forEach((x, act) => { const v = deps.registry.get(x.type).validate?.(before, debateAct(country, keys[0], x)); if (v?.ok === false) dropped.push({ act, reason: (v.reasons ?? ['invalid']).join('; ') }); else sent.push(act) })
  let state = start, ids = [], orders = job.orders.filter(o => !mine(o))
  if (sent.length) orders.push({ id: 'forecast', actor: { kind: 'government', country }, type: 'proposeAnswer', params: { questionKey: keys[0], questionKeys: keys, acts: sent.map(i => acts[i]), accept: true, vetoes: sent.map(() => []) } })
  for (let i = 0; i < job.turns; i++) {
    const r = runTurn({ state, ruleset, orders }, deps); state = r.state; orders = []
    for (const x of r.report.rejected) if (ids.includes(x.id)) dropped.push({ act: sent[ids.indexOf(x.id)], reason: x.reasons.join('; ') })
    if (i === 0) ids = (state.admin.answers ?? []).filter(a => a.vetoSettled && keys.includes(a.answerOf)).map(a => a.id)
    const ctx = make(state); yield { turn: state.meta.turn, ...unrest(ctx, country), mood: moodChange(before, ctx, country), dropped: [...dropped] } } }

/** The worker's side: one `{id, turn}` per turn, like a run of turns (client/turnStream.js). */
export function handleForecast({ id, job }, post, deps) {
  try { for (const turn of forecastTurns(job, deps)) post({ id, turn }) } catch (e) { post({ id, error: String(e?.stack ?? e) }) } }

/** Page side: one forecast at a time, results kept until the state or the other orders change. */
export class PackageForecast {
  constructor(client) { Object.assign(this, { client, seen: new Map(), version: null, running: null }) }
  /** The forecast of a package as {rows, done, error}, filled in turn by turn; `onChange(result)` after each. Asking for another package stops the running one. */
  get({ country, keys, acts, turns }, onChange) {
    const c = this.client, orders = c.orders.filter(o => o.type !== 'proposeAnswer')
    if (this.version !== c.version) { this.stop(); this.seen.clear(); this.version = c.version }
    const id = JSON.stringify([country, keys, acts, turns, orders.map(({ id, ...o }) => o)]), hit = this.seen.get(id)
    if (hit && (hit.done || this.running === hit)) { hit.onChange = onChange; return hit }
    this.stop()
    const out = { rows: [], done: false, error: null, onChange, closed: false }; this.seen.set(id, out); this.running = out
    this.play(out, { state: c.state, ruleset: c.ruleset, orders: c.orders, turns, forecast: { country, keys, acts } })
    return out }
  async play(out, job) {
    await new Promise(resolve => setTimeout(resolve, 250)); if (out.closed) return      // several quick changes start one run
    const push = row => { out.rows.push(row); out.done = out.rows.length === job.turns; if (out.done && this.running === out) this.running = null; out.onChange?.(out) }
    try {
      if (this.client.spawn && !this.client.background?.broken) { const s = out.stream = new TurnStream(this.client.spawn, '', job)
        for (let i = 0; i < job.turns; i++) { const row = await s.turn(i); if (!row) return; push(row) }
        s.close() }
      else for (const row of forecastTurns(job, { modules: this.client.modules, registry: this.client.registry })) { if (out.closed) return; push(row); await new Promise(resolve => setTimeout(resolve)) }
    } catch (e) { if (out.closed) return; out.error = e.message; if (this.running === out) this.running = null; out.onChange?.(out) } }
  stop() { const r = this.running; this.running = null; if (!r) return
    r.closed = true; r.stream?.close(); for (const [k, v] of this.seen) if (v === r) this.seen.delete(k) }
}
/** Turns to play for a package whose debates end in `turnsLeft` turns: both an accepted package and an ignored one are seen `FORECAST_TURNS` turns past the deadline. */
export const forecastLength = turnsLeft => Math.max(1, turnsLeft) + FORECAST_TURNS
