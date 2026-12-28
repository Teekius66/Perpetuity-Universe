// client/precompute.js — computes the coming turn in a background worker while the player is still deciding.
// One job at a time, keyed by the queued orders. A job made stale by a new order is disowned: the worker finishes it unheard and takes the newest job next (a killed worker would have to
// load and warm up again, which costs more than the rest of a turn). The AI plan, which does not depend on the orders, is kept for the whole turn. The worker remembers the state it last
// started from and the one it last produced, so the page names them instead of sending them again. `invalidate()` must be called whenever the game state changes.
let made = 0
export class Precompute {
  constructor(spawn, { delay = 400 } = {}) { Object.assign(this, { spawn, delay, worker: null, job: null, ai: null, timer: null, seq: 0, broken: false, tag: `w${++made}`, busy: null, waiting: null, held: [] }) }
  /** Start (or keep) the job for this request after `delay` ms without further changes; at once when the worker already holds the state and nothing is queued (a new turn). */
  schedule(request) { clearTimeout(this.timer); if (this.broken) return
    const go = () => { this.run(request()).catch(() => {}) }, now = request()
    this.timer = setTimeout(go, !now.orders.length && !this.job && this.nameOf(now.state) ? 0 : this.delay) }
  /** Promise of {state, report} for exactly these orders; reuses the running or finished job when the orders are unchanged. */
  run({ state, ruleset, orders, autopilot }) {
    clearTimeout(this.timer)
    const key = JSON.stringify([orders, !!autopilot])
    if (this.job?.key === key) return this.job.promise
    if (this.broken) return Promise.reject(new Error('background worker unavailable'))
    this.drop()
    const id = ++this.seq, job = this.job = { id, key, settled: false }
    job.warnings = new Promise(resolve => { job.warn = resolve })
    job.promise = new Promise((resolve, reject) => {
      const fail = error => { job.settled = true; job.warn(null); if (this.job === job) this.job = null; reject(error) }
      job.cancel = () => fail(new Error('superseded'))
      const send = whole => { const name = whole ? null : this.nameOf(state), base = name ?? `${this.tag}.${id}`
        if (!name) this.held = [{ name: base, state }]
        this.worker.postMessage({ id, job: { base, ...(name ? {} : { state, ruleset }), orders, autopilot, ai: this.ai } }) }
      const start = () => { this.busy = id
        try {
          const w = this.worker ??= this.spawn()
          w.onmessage = ({ data }) => { if (data.id !== id) return
            if (data.ai) { if (this.held.some(h => h.state === state)) this.ai = data.ai; return }      // also from a disowned job, while the turn is still the same
            if ('warnings' in data) return job.warn(data.warnings)
            if (data.forgotten) return send(true)                          // the worker no longer has the state that was named
            this.busy = null
            if (!job.settled) { if (data.error) fail(new Error(data.error))
              else { job.settled = true; this.held = [...this.held.filter(h => h.state === state), { name: data.name, state: data.result.state }]; resolve(data.result) } }
            const next = this.waiting; this.waiting = null; next?.() }
          w.onerror = e => { this.broken = true; this.kill(); fail(new Error(e?.message ?? 'background worker failed')) }
          send(false)
        } catch (error) { this.broken = true; fail(error) } }
      if (this.busy === null) start(); else this.waiting = start })
    return job.promise }
  /** The End Turn warnings for exactly these orders, made by the worker together with the turn; null when it cannot give them. */
  async warnings(request) { this.run(request).catch(() => {}); return this.job ? this.job.warnings : null }
  /** The name under which the worker holds this very state object, if it does. */
  nameOf(state) { return this.worker ? this.held.find(h => h.state === state)?.name ?? null : null }
  /** Nobody waits for the current job any more. */
  drop() { const j = this.job; this.job = null; this.waiting = null; if (j && !j.settled) j.cancel(); j?.warn(null) }
  kill() { this.worker?.terminate(); this.worker = null; this.busy = null; this.held = []; this.drop() }
  /** The state has changed. `next` = the state the game goes on from, when it is a result of the worker's, unedited; anything else must be sent anew. */
  invalidate(next = null) { clearTimeout(this.timer); this.drop(); this.ai = null; this.held = this.held.filter(h => h.state === next) }
}
