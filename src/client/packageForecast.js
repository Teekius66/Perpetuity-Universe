// client/packageForecast.js — the forecast of the Debate Screen (ui__kb): the real turn engine plays on until one turn after the debate ends, with the drafted package accepted, or with nothing decided when it is empty.
// `forecastJob` is the pure job (page thread or client/turnWorker.js); `PackageForecast` keeps the results of one state version on the page.
import { makeCtx } from '../engine/engine.js'
import { parseCellKey } from '../kernel/ids.js'
import { cloneState } from '../kernel/clone.js'
import { runTurn } from './turnJob.js'
import { TurnStream } from './turnStream.js'
import { REQUEST_MIN } from '../modules/polity/derive.js'
import { debateAct } from '../modules/administration/decision.js'

/** How many turns the prognosis plays: it shows the first turn after the debate ends (designer 2026-12-27), whether that is the next one or a few turns away. `turnsLeft` counts the End Turns until the debate ends. */
export const forecastLength = turnsLeft => Math.max(1, turnsLeft) + 1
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

/** Everyone of a Country in one of three states, and what those who do not comply do: {satisfied, unsatisfied, defiant, acts: {waiting, petition, refusal, armed}}, each {groups, people, by: {'<Nation> <Estate>': people}}.
 *  satisfied = no grievance as large as a Request needs (`request.min`); defiant = a grievance above compliance; unsatisfied = between the two. The acts are those of `unrest`, split over the defiant only; waiting = they have not started to act. */
export function peopleOf(ctx, country) {
  const level = () => ({ groups: 0, people: 0, by: {} }), put = (b, c) => { b.groups++; b.people += c.population; const { nation, estate } = parseCellKey(c.key), id = `${nation} ${estate}`; b.by[id] = (b.by[id] ?? 0) + c.population }
  const out = { satisfied: level(), unsatisfied: level(), defiant: level(), acts: { waiting: level(), petition: level(), refusal: level(), armed: level() } }
  const min = ctx.ruleset.tuning?.['request.min']?.value ?? REQUEST_MIN, live = {}; for (const q of ctx.derive.polity.questions()) (live[q.cell] ??= []).push(ctx.state.polity.rung?.[q.key] ?? 0)
  for (const c of cellsOf(ctx, country)) { if (!(c.population > 0)) continue
    const rungs = live[c.key]; if (!rungs) { put(Object.values(c.grievance ?? {}).some(g => g >= min) ? out.unsatisfied : out.satisfied, c); continue }
    const r = Math.max(...rungs); put(out.defiant, c); put(out.acts[r >= 4 ? 'armed' : r >= 2 ? 'refusal' : r >= 1 ? 'petition' : 'waiting'], c) }
  return out }

/** Whose grievance and satisfaction differ between two states, per need, by at least `CHANGE`: [{need, what: 'grievance' | 'satisfaction', up, down}], needs with no change left out. Cells that exist in both only. */
export const CHANGE = 0.01
export function moodChange(from, to, country) {
  const was = from.state.polity.cells, now = cellsOf(to, country), out = []
  for (const need of Object.keys(to.ruleset.needs)) for (const what of ['grievance', 'satisfaction']) { const up = level(), down = level()
    for (const c of now) { const a = was[c.key]?.[what]?.[need], b = c[what]?.[need]; if (!was[c.key] || (what === 'satisfaction' && (a === undefined || b === undefined))) continue
      const by = (b ?? 0) - (a ?? 0); if (by >= CHANGE) add(up, c); else if (by <= -CHANGE) add(down, c) }
    if (up.groups || down.groups) out.push({ need, what, up, down }) }
  return out }

/** What a group made last turn, at base prices, and what the Government took of it in taxes and goods. */
const workOf = (ctx, k) => { const E = ctx.state.economy, x = E.lastIncome?.[k]
  return { output: Object.entries(E.lastTrade?.cells?.[k] ?? {}).reduce((s, [g, q]) => s + q * (ctx.ruleset.goods[g]?.baseValue ?? 0), 0), burden: (x?.tax?.paid ?? 0) + (x?.requisition ?? 0) } }
/** What the prognosis keeps of every group of a Country, to set two forecasts against each other: {cell: {population, grievance, satisfaction, opinion, wealth, output, burden}}. */
export const snapshot = (ctx, country) => Object.fromEntries(cellsOf(ctx, country).filter(c => c.population > 0).map(c => [c.key, { population: c.population, grievance: { ...c.grievance }, satisfaction: { ...c.satisfaction }, opinion: ctx.derive.polity.opinionGov(c.key), wealth: c.wealth ?? 0, ...workOf(ctx, c.key) }]))
/** The smallest difference that counts as an effect of the measures. Two forecasts of the same turns differ by nothing else, so it is far below `CHANGE`; wealth is a share of what the group would own. */
export const EFFECT = { grievance: 0.001, satisfaction: 0.001, opinion: 0.005, wealth: 0.005 }
/** What the measures do: the groups better or worse off in snapshot `end` than in `base`, where nothing was decided: [{need?, what, up, down, by}]. `by` = the average difference over the people it touches. */
export function effectOf(base, end) {
  const out = [], both = Object.keys(end).filter(k => base[k]), needs = [...new Set(both.flatMap(k => Object.keys(end[k].grievance)))]
  const compare = (what, get, need) => { const up = level(), down = level(); let sum = 0
    for (const k of both) { const a = get(base[k]), b = get(end[k]); if (a === undefined || b === undefined) continue
      const by = what === 'wealth' ? (b - a) / Math.max(1, a) : b - a; if (Math.abs(by) < EFFECT[what]) continue
      add(by > 0 ? up : down, end[k]); sum += by * end[k].population }
    if (up.groups || down.groups) out.push({ ...(need ? { need } : {}), what, up, down, by: sum / (up.people + down.people) }) }
  for (const need of needs) for (const what of ['grievance', 'satisfaction']) compare(what, c => c[what][need] ?? (what === 'grievance' ? 0 : undefined), need)
  compare('opinion', c => c.opinion); compare('wealth', c => c.wealth)
  return out }

/** Against no decision: the people whose grievances, all needs together, are smaller (`better`) or larger (`worse`) in snapshot `end` than in `base`; where they are equal, Opinion of the Government and then Wealth decide. */
export function sideOf(base, end) {
  const out = { better: level(), worse: level() }, all = c => Object.values(c.grievance).reduce((s, g) => s + g, 0)
  for (const k of Object.keys(end)) { const a = base[k], b = end[k]; if (!a) continue
    const by = [[all(a) - all(b), EFFECT.grievance], [b.opinion - a.opinion, EFFECT.opinion], [(b.wealth - a.wealth) / Math.max(1, a.wealth), EFFECT.wealth]].find(([x, least]) => Math.abs(x) >= least)
    if (by) add(by[0] > 0 ? out.better : out.worse, b) }
  return out }

/** job = {state, ruleset, orders, turns, forecast: {country, keys, acts}}. The coming turn is resolved with the other queued orders and the package accepted, so its measures run in it; with no measures
 *  nothing is decided and the debate runs out. Later turns have no orders of the player. Yields `{turn, ...unrest, people, mood, dropped, cells}` once per turn; `people` = `peopleOf`, `mood` = the change since today, `cells` = the `snapshot` of the last turn (null before), `dropped` = measures the engine refuses, with the reason. */
export function* forecastTurns(job, deps) {
  const { country, keys, acts, speed } = job.forecast, ruleset = job.ruleset, start = cloneState(job.state), D = start.polity.debate ?? {}
  const make = state => makeCtx(state, ruleset, { ...deps, start: state }), before = make(start), mine = o => o.type === 'proposeAnswer' && o.actor?.country === country && [o.params.questionKey, ...(o.params.questionKeys ?? [])].some(k => keys.includes(k))
  for (const k of keys) if (D[k]) delete D[k].proposal                       // the draft stands in for whatever was proposed before
  const dropped = [], sent = []
  acts.forEach((x, act) => { const v = deps.registry.get(x.type).validate?.(before, debateAct(country, keys[0], x)); if (v?.ok === false) dropped.push({ act, reason: (v.reasons ?? ['invalid']).join('; ') }); else sent.push(act) })
  let state = start, orders = job.orders.filter(o => !mine(o))
  if (sent.length) orders.push({ id: 'forecast', actor: { kind: 'government', country }, type: 'proposeAnswer', params: { questionKey: keys[0], questionKeys: keys, acts: sent.map(i => acts[i]), accept: true, ...(speed ? { speed: true } : {}), considered: true, vetoes: sent.map(() => []) } })
  for (let i = 0; i < job.turns; i++) {
    const r = runTurn({ state, ruleset, orders }, deps); state = r.state; orders = []
    for (const x of r.report.rejected) if (x.id.startsWith('forecast.')) dropped.push({ act: sent[Number(x.id.slice(9))], reason: x.reasons.join('; ') })
    const ctx = make(state); yield { turn: state.meta.turn, ...unrest(ctx, country), people: peopleOf(ctx, country), mood: moodChange(before, ctx, country), dropped: [...dropped], cells: i === job.turns - 1 ? snapshot(ctx, country) : null } } }

/** The worker's side: one `{id, turn}` per turn, like a run of turns (client/turnStream.js). */
export function handleForecast({ id, job }, post, deps) {
  try { for (const turn of forecastTurns(job, deps)) post({ id, turn }) } catch (e) { post({ id, error: String(e?.stack ?? e) }) } }

/** Page side: the forecast of the package and the one without a decision side by side, results kept until the state or the other orders change. */
export class PackageForecast {
  constructor(client) { Object.assign(this, { client, seen: new Map(), version: null, running: {} }) }
  /** The forecast of a package as {rows, done, error}, filled in turn by turn; `onChange(result)` after each. Asking for another package stops the running one; the forecast without a decision runs beside it. */
  get({ country, keys, acts, turns, speed = false }, onChange) {
    const c = this.client, orders = c.orders.filter(o => o.type !== 'proposeAnswer'), lane = acts.length ? 'package' : 'nothing'
    if (this.version !== c.version) { this.stop(); this.seen.clear(); this.version = c.version }
    const id = JSON.stringify([country, keys, acts, turns, speed, orders.map(({ id, ...o }) => o)]), hit = this.seen.get(id)
    if (hit && (hit.done || this.running[lane] === hit)) { hit.onChange = onChange; return hit }
    this.stop(lane)
    const out = { rows: [], done: false, error: null, onChange, closed: false }; this.seen.set(id, out); this.running[lane] = out
    this.play(out, lane, { state: c.state, ruleset: c.ruleset, orders: c.orders, turns, forecast: { country, keys, acts, speed } })
    return out }
  async play(out, lane, job) {
    await new Promise(resolve => setTimeout(resolve, 250)); if (out.closed) return      // several quick changes start one run
    const free = () => { if (this.running[lane] === out) this.running[lane] = null }
    const push = row => { out.rows.push(row); out.done = out.rows.length === job.turns; if (out.done) free(); out.onChange?.(out) }
    try {
      if (this.client.spawn && !this.client.background?.broken) { const s = out.stream = new TurnStream(this.client.spawn, '', job)
        for (let i = 0; i < job.turns; i++) { const row = await s.turn(i); if (!row) return; push(row) }
        s.close() }
      else for (const row of forecastTurns(job, { modules: this.client.modules, registry: this.client.registry })) { if (out.closed) return; push(row); await new Promise(resolve => setTimeout(resolve)) }
    } catch (e) { if (out.closed) return; out.error = e.message; free(); out.onChange?.(out) } }
  /** Stops one run ('package' or 'nothing'), or both. */
  stop(lane = null) { for (const l of lane ? [lane] : Object.keys(this.running)) { const r = this.running[l]; this.running[l] = null; if (!r) continue
    r.closed = true; r.stream?.close(); for (const [k, v] of this.seen) if (v === r) this.seen.delete(k) } }
}
