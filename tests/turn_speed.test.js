// The speed rules of a turn (spec kernel_engine, Turn speed): what is shared instead of copied is never edited, what is kept over an act is still right after it, and the flat stocks add up like the plain records.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readPackage } from '../src/data/loaders/readPackage.js'
import { EngineClient } from '../src/client/engineClient.js'
import { handleJob, planAi, runTurn } from '../src/client/turnJob.js'
import { cloneState, cloneForTurn } from '../src/kernel/clone.js'
import { makeCtx } from '../src/engine/engine.js'
import { settledAct, actionRecord } from '../src/modules/polity/portrait.js'
import { checklistDistance } from '../src/modules/polity/convergence.js'
import { threatsTo } from '../src/modules/polity/demobilize.js'
import { kinAbroad, leverage } from '../src/modules/diplomacy/readouts.js'
import { readouts } from '../src/client/readouts.js'
import { openStocks, closeStocks, stockOf, setStock } from '../src/modules/economics/stocks.js'
const readJson = async p => JSON.parse(readFileSync(new URL('../' + p, import.meta.url)))
const game = async (scenario = 'demo') => { const c = new EngineClient(); await c.init(await readPackage(readJson, `scenarios/${scenario}`), await readJson('data/ruleset.json')); return c }
const freeze = o => { if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); for (const k in o) freeze(o[k]) } return o }
const depsOf = c => ({ modules: c.modules, registry: c.registry })
const play = (c, state, autopilot = false) => runTurn({ state, ruleset: c.ruleset, orders: [], autopilot }, depsOf(c)).state

test('planning and resolving a turn leave the state they start from as it is', async () => {
  const c = await game(); let state = c.state
  for (let i = 0; i < 3; i++) {
    const copy = cloneState(state), orders = planAi(copy, c.ruleset, depsOf(c)), after = play(c, copy, true)
    freeze(state)                                                          // a write to it throws from here on
    assert.deepEqual(planAi(state, c.ruleset, depsOf(c)), orders)
    assert.deepEqual(play(c, state, true), after); state = after }
})
test('readouts of the land kept over an act are the same as read afresh', async () => {
  const a = await game('alpha'), b = await game('alpha'); let x = a.state, y = b.state
  for (const t of b.registry.types.values()) t.keepsLand = t.keepsAll = false
  for (let i = 0; i < 3; i++) { x = play(a, x, true); y = play(b, y, true) }
  assert.deepEqual(x, y)
})
test('flat stocks give and take like the plain records', async () => {
  const make = () => ({ ruleset: { goods: { Grain: {}, Iron: {} }, tuning: {} }, state: { world: { provinces: { a: { population: 100 }, b: { population: 50 }, c: { population: 10 } } },
    economy: { warehouses: { a: { capacity: null, stock: { Iron: 3, Grain: 10 } }, b: { capacity: 40, stock: { Grain: 30 } } } } } })
  const ctx = make(), S = openStocks(ctx, { a: ['a', 'b'], c: ['c'] }), z = S.zi.get('a'), g = S.gi.get('Grain')
  assert.equal(S.total(z, g), 40)
  assert.equal(S.take(z, g, 20), 20); assert.equal(stockOf(ctx, 'a', 'Grain'), 5); assert.equal(stockOf(ctx, 'b', 'Grain'), 15)      // pro rata
  setStock(ctx, 'c', 'Iron', 7); assert.equal(S.take(S.zi.get('c'), S.gi.get('Iron'), 100), 7)
  S.add(z, g, 200); assert.equal(stockOf(ctx, 'a', 'Grain'), 197); assert.equal(stockOf(ctx, 'b', 'Grain'), 23)                        // room in a: 200 - 3 iron - 5 grain; the rest in b
  closeStocks(ctx)
  assert.deepEqual(ctx.state.economy.warehouses.a.stock, { Iron: 3, Grain: 197 }); assert.equal(ctx._stocks, null)
})
test('the worker goes on from a state it holds, and is sent one it has lost', async () => {
  const a = await game(), b = await game(), jobs = []; let lose = false
  b.enablePrecompute(() => ({ terminate() {}, postMessage(m) { const msg = structuredClone(m); jobs.push(msg)
    if (lose && !msg.job.state) msg.job.base = 'lost'
    setImmediate(() => handleJob(msg, r => this.onmessage({ data: structuredClone(r) }), depsOf(b))) } }), { delay: 0 })
  for (let i = 0; i < 3; i++) { lose = i === 2; await a.endTurn(); await b.endTurn(); assert.deepEqual(b.state, a.state) }
  assert.ok(jobs[0].job.state && !jobs[1].job.state, 'the second turn names the state instead of sending it')
  assert.ok(jobs.slice(2).some(j => j.job.state), 'a lost state is sent again'); b.background.kill()
})
const later = async (scenario, turns) => { const c = await game(scenario); let state = c.state; for (let i = 0; i < turns; i++) state = play(c, state, true); return { c, state, ctx: makeCtx(state, c.ruleset, depsOf(c)) } }
test('settled log entries are taken over, open ones copied', async () => {
  const { c, state } = await later('alpha', 3), copy = cloneForTurn(state, c.modules), log = state.polity.log
  assert.deepEqual(copy, state); assert.notEqual(copy.polity.log, log)
  assert.ok(log.some(e => settledAct(e, state)), 'some entries are settled')
  log.forEach((e, i) => assert.equal(copy.polity.log[i] === e, settledAct(e, state)))
})
test('questions of one Country, and one topic by its key, are the same as picked from the whole lists', async () => {
  const { ctx, state } = await later('elental_balance', 2), P = ctx.derive.polity, all = P.questions(), topics = P.topics()
  assert.ok(all.length && topics.length)
  for (const country of Object.keys(state.countries)) {
    const mine = q => ctx.derive.worldmap.regionOwner(state.polity.cells[q.cell].region) === country
    assert.deepEqual(P.claimsOf(country), all.filter(mine))
    assert.deepEqual(P.questionsOf(country), P.factionQuestions().filter(q => q.key.split('|')[0] === country))
    assert.equal(threatsTo(ctx, country, true).length > 0, threatsTo(ctx, country).length > 0) }
  for (const q of topics) assert.deepEqual(P.topic(q.key), q)
})
test('kin abroad, laws told and the action record agree with a plain count', async () => {
  const { ctx, state } = await later('elental_balance', 2), provinces = Object.entries(state.world.provinces), share = ctx.T('cb.nationalism.share')
  for (const [id, c] of Object.entries(state.countries)) {
    const nations = c.titularNations ?? [], want = new Set(provinces.filter(([p, x]) => nations.length && x.population > 0 && nations.reduce((s, n) => s + (state.nations.presence[p]?.[n] ?? 0), 0) / x.population >= share).map(([, x]) => x.owner))
    assert.deepEqual([...kinAbroad(ctx, id)].sort(), [...want].sort())
    const before = actionRecord(ctx, id); ctx._records = null; assert.deepEqual(actionRecord(ctx, id), before) }
  const keys = Object.keys(state.polity.cells).slice(0, 12), far = (a, b, enough) => checklistDistance(ctx, a, b, enough)
  for (const a of keys) for (const b of keys) for (const eps of [0, 0.5, 2]) assert.equal(far(a, b, eps) > eps, far(a, b) > eps)
})
test('the rows of Countries are kept until the state changes, and are the same as counted pair by pair', async () => {
  const c = await game('alpha'); await c.endTurn()
  const view = c.viewCtx(), rows = readouts.countries(c, view); assert.equal(readouts.countries(c, view), rows); assert.ok(!view._eco)
  const r2 = x => Math.round(x * 100) / 100, plain = c.ctx(), ids = rows.map(r => r.id)
  for (const r of rows) for (const k of ['economic', 'diplomatic', 'cultural']) { const all = ids.filter(o => o !== r.id).map(o => leverage(plain, r.id, o)[k]); assert.equal(r[k], r2(all.reduce((s, x) => s + x, 0) / all.length), `${r.id} ${k}`) }
  await c.endTurn(); assert.notEqual(readouts.countries(c, c.viewCtx()), rows)
})
