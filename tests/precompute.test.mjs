// Background turn computation (client/precompute.js): same result as resolving on the spot, stale jobs replaced, worker failure tolerated.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readPackage } from '../src/data/loaders/readPackage.js'
import { EngineClient } from '../src/client/engineClient.js'
import { handleJob, makeDeps } from '../src/client/turnJob.js'
const readJson = async p => JSON.parse(readFileSync(new URL('../' + p, import.meta.url)))
const fresh = async () => { const c = new EngineClient(); await c.init(await readPackage(readJson, 'scenarios/demo'), await readJson('data/ruleset.json')); return c }
/** Stands in for a module Worker: messages are copied both ways, as between threads. */
const fakeWorker = log => () => ({ dead: false, terminate() { this.dead = true; log.killed++ },
  postMessage(m) { const msg = structuredClone(m); log.jobs.push(msg)
    setImmediate(() => { if (!this.dead) handleJob(msg, r => this.onmessage({ data: structuredClone(r) }), makeDeps()) }) } })
const order = c => ({ actor: { kind: 'government', country: c.state.player }, type: 'setTaxLaw', params: { market: 0.1, wealth: 0.01 } })
const newLog = () => ({ jobs: [], killed: 0 })

test('a background turn equals a turn resolved on the page', async () => {
  const a = await fresh(), b = await fresh(), log = newLog()
  b.enablePrecompute(fakeWorker(log), { delay: 0 })
  for (let i = 0; i < 2; i++) { await a.submit(order(a)); await b.submit(order(b)); await a.endTurn(); await b.endTurn()
    assert.deepEqual(b.state, a.state) }
  b.background.invalidate()
})
test('a changed queue replaces the job and keeps the AI plan', async () => {
  const c = await fresh(), log = newLog()
  c.enablePrecompute(fakeWorker(log), { delay: 0 })
  await c.background.run(c.turnRequest())
  await c.submit(order(c))
  await c.endTurn()
  const last = log.jobs.at(-1)
  assert.equal(last.job.orders.length, 1)
  assert.ok(last.job.ai, 'the plan of the first job is reused')
  c.background.invalidate()
})
test('a broken worker falls back to the page', async () => {
  const c = await fresh()
  c.enablePrecompute(() => { throw new Error('no workers here') }, { delay: 0 })
  const warn = console.warn; console.warn = () => {}
  try { await c.endTurn() } finally { console.warn = warn }
  assert.equal(c.state.meta.turn, (await fresh()).state.meta.turn + 1)
})

test('a streamed run equals turns resolved on the page, computed ahead or not', async () => {
  const a = await fresh(), b = await fresh(), log = newLog()
  b.enablePrecompute(fakeWorker(log), { delay: 0 })
  await a.submit(order(a)); await b.submit(order(b))
  b.setRunAhead(2, 0); await new Promise(r => setTimeout(r, 50))
  await a.runTurns(4); await b.runTurns(4)
  assert.deepEqual(b.state, a.state); assert.deepEqual(b.history, a.history)
  b.setRunAhead(0); b.stale()
})
test('a run stops where onTurn says so, or on stop()', async () => {
  const a = await fresh(), b = await fresh(), c = await fresh(), log = newLog(); let n = 0, m = 0
  await a.runTurns(2)
  b.enablePrecompute(fakeWorker(log), { delay: 0 }); c.enablePrecompute(fakeWorker(log), { delay: 0 })
  await b.runTurns(6, { onTurn: () => ++n === 2 })
  await c.runTurns(6, { onTurn: () => { if (++m === 2) c.stop() } })
  assert.deepEqual(b.state, a.state); assert.deepEqual(c.state, a.state)
  b.stale(); c.stale()
})

test('the End Turn warnings come with the prepared turn and equal those of the page', async () => {
  const a = await fresh(), b = await fresh(), log = newLog(), bad = c => ({ ...order(c), params: { market: 9 } }); b.enablePrecompute(fakeWorker(log), { delay: 0 })
  assert.deepEqual(await b.preflight(), await a.preflight()); await a.submit(bad(a)); await b.submit(bad(b)); const w = await b.preflight(); assert.deepEqual(w, await a.preflight()); assert.ok(w.some(x => x.kind === 'invalidOrder'))
  const jobs = log.jobs.length; await b.endTurn(); assert.equal(log.jobs[jobs]?.job.orders.length ?? 0, 0, 'End Turn takes the turn that was prepared with them'); b.stale()
  const c = await fresh(); c.enablePrecompute(() => { throw new Error('no workers here') }, { delay: 0 }); assert.deepEqual(await c.preflight(), await (await fresh()).preflight())
})
