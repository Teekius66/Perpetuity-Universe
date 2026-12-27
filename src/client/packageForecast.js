// client/packageForecast.js — the forecast of the Debate Screen (ui__kb): the real turn engine plays the coming turns with the drafted package adopted, or with nothing decided when it is empty.
// `forecastJob` is the pure job (page thread or client/turnWorker.js); `PackageForecast` keeps the results of one state version on the page.
import { makeCtx } from '../engine/engine.js'
import { cloneState } from '../kernel/clone.js'
import { runTurn } from './turnJob.js'
import { TurnStream } from './turnStream.js'
import { adoptPackage } from '../modules/administration/decision.js'
import { addressed } from '../modules/administration/step.js'

/** Turns played after the last debate of the package would have ended. */
export const FORECAST_TURNS = 5
const level = () => ({ groups: 0, people: 0 }), sum = a => a.reduce((s, x) => s + x, 0)

/** Who is dissatisfied in one state: per need of the package (the raisers and whoever joins them), and over the whole Country. Rungs: 1 petitions and hoarding, 2 tax refusal and withheld duties, 4 armed. */
export function unrest(ctx, country, needs, raisers) {
  const P = ctx.state.polity, mine = Object.values(P.cells).filter(c => ctx.derive.worldmap.regionOwner(c.region) === country), ids = Object.keys(ctx.ruleset.needs)
  const blank = () => ({ above: level(), unfair: level(), petition: level(), refusal: level(), armed: level() }), add = (b, c) => { b.groups++; b.people += c.population }
  const out = { needs: Object.fromEntries(needs.map(n => [n, blank()])), all: blank(), ledger: ctx.state.admin.governments[country]?.ledger ?? 0 }
  for (const c of mine) { const comp = ctx.derive.polity.compliance(c.key).total, over = n => (c.grievance?.[n] ?? 0) > comp, rung = list => Math.max(0, ...list.map(n => P.rung?.[`${c.key}|${n}`] ?? 0))
    const count = (b, above, r) => { if (above) add(b.above, c); if (over('fairness')) add(b.unfair, c); if (r >= 1) add(b.petition, c); if (r >= 2) add(b.refusal, c); if (r >= 4) add(b.armed, c) }
    for (const n of needs) if (over(n) || raisers[n]?.includes(c.key)) count(out.needs[n], over(n), rung([n, 'fairness']))
    count(out.all, ids.some(over), rung(ids)) }
  const people = sum(mine.map(c => c.population))
  out.fed = people > 0 ? sum(mine.map(c => (c.satisfaction?.subsistence ?? 1) * c.population)) / people : 1
  return out }

/** job = {state, ruleset, orders, turns, forecast: {country, keys, acts}}. The coming turn is resolved with the other queued orders; at its end the package counts as adopted (whatever the vote would say) and its
 *  measures run from the turn after. Later turns have no orders of the player. `onTurn({turn, ...unrest, dropped})` once per turn; `dropped` = measures the engine refused, with the reason. */
export function* forecastTurns(job, deps) {
  const { country, keys, acts } = job.forecast, ruleset = job.ruleset, start = cloneState(job.state), D = start.polity.debate ?? {}
  const make = state => makeCtx(state, ruleset, { ...deps, start: state }), questions = ctx => ctx.derive.polity.factionQuestions().filter(q => keys.includes(q.key))
  const before = questions(make(start)), needs = before.map(q => q.need), raisers = Object.fromEntries(before.map(q => [q.need, q.cells]))
  for (const k of keys) if (D[k]) delete D[k].proposal                       // the draft stands in for whatever was proposed before
  let state = start, ids = [], orders = job.orders.filter(o => !(o.type === 'proposeAnswer' && o.actor?.country === country && [o.params.questionKey, ...(o.params.questionKeys ?? [])].some(k => keys.includes(k))))
  for (let i = 0; i < job.turns; i++) {
    const r = runTurn({ state, ruleset, orders }, deps); state = r.state; orders = []
    const ctx = make(state), dropped = [...r.report.rejected.map(x => ({ id: x.id, reason: x.reasons.join('; ') })), ...r.report.refused.map(x => ({ id: x.id, reason: `refused by ${(x.holders ?? []).slice(0, 3).map(k => k.split('|').join(' ')).join(', ')}` }))].filter(x => ids.includes(x.id)).map(x => ({ act: ids.indexOf(x.id), reason: x.reason }))
    if (i === 0 && acts.length) { const live = questions(ctx), byKey = Object.fromEntries(live.map(q => [q.key, q]))
      const debates = live.map(q => ({ key: q.key, d: state.polity.debate?.[q.key] })).filter(({ key, d }) => d && !d.decided && !d.expired)
      if (debates.length) ids = adoptPackage(ctx, { country, proposal: { acts }, debates, byKey }) }
    yield { turn: state.meta.turn, ...unrest(make(state), country, needs, raisers), dropped } } }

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
/** Turns to play for a package whose debates end in `turnsLeft` turns: both an adopted package and an ignored one are seen `FORECAST_TURNS` turns past the deadline. */
export const forecastLength = turnsLeft => Math.max(1, turnsLeft) + FORECAST_TURNS
