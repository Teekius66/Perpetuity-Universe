// Workshops (economics/workshops.js), their forecast (client/workshopPlan.js) and Supply in the Balance tab (economics__kb Workshops; ui__kb Workspace Specs, Economy).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readPackage } from '../src/data/loaders/readPackage.js'
import { EngineClient } from '../src/client/engineClient.js'
import { runsFor } from '../src/modules/economics/workshops.js'
import { empireView } from '../src/ui/trademap.js'
import { geometry } from '../src/ui/hexmap.js'
const readJson = async path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url)))
const play = async (id, turns) => { const c = new EngineClient(); await c.init(await readPackage(readJson, `scenarios/${id}`), await readJson('data/ruleset.json')); for (let i = 0; i < turns; i++) await c.endTurn(); return c }
const near = (a, b, m = '', e = 1e-6) => assert.ok(Math.abs(a - b) <= e, `${m} ${a} vs ${b}`), gov = country => ({ kind: 'government', country }), sum = a => a.reduce((s, x) => s + x, 0)
const madeOf = (c, good, zones) => sum(Object.entries(c.state.economy.lastTrade.making).filter(([z]) => !zones || zones.has(z)).map(([, m]) => m[good]?.made ?? 0))

test('runsFor: unchanged without workshops, else just enough runs for the wanted output', () => {
  assert.equal(runsFor(123.4, 0, 0.25), 123.4)
  for (const [n, room] of [[100, 50], [50, 100], [125, 100]]) { const r = runsFor(n, room, 0.25); near(r + 0.25 * Math.min(r, room), n) }
})
test('a workshop makes more of a good whose input runs out, as the forecast says; money is spent and refusals have a reason', async () => {
  const [a, b] = await Promise.all([play('elental_balance', 2), play('elental_balance', 2)]), q = { country: 'venz', good: 'Lumber', number: 4 }, first = await b.query('workshopPlan', { ...q, regions: [] })
  const regions = first.rows.filter(r => r.buildable >= 4).slice(0, 2).map(r => r.region), plan = await b.query('workshopPlan', { ...q, regions }), ledger = c => c.state.admin.governments.venz.ledger
  assert.ok(plan.extra > 0, 'Timber is short, so the yield counts'); assert.equal(plan.cost, 8 * plan.unit.cost); assert.ok(first.rows.every((r, i, l) => !i || l[i - 1].extra >= r.extra))
  const order = params => ({ actor: gov('venz'), type: 'buildWorkshops', params }), ask = async p => b.query('preview', { order: order(p) })
  assert.equal((await ask({ good: 'Lumber', number: 4, regions })).valid, true)
  for (const p of [{ good: 'Timber', number: 1, regions }, { good: 'Lumber', number: 0, regions }, { good: 'Lumber', number: 1, regions: [] }, { good: 'Lumber', number: 1, regions: ['nowhere'] }, { good: 'Lumber', number: 1000, regions }]) { const v = await ask(p); assert.equal(v.valid, false); assert.ok(v.reasons[0]) }
  await b.submit(order({ good: 'Lumber', number: 4, regions })); await a.endTurn(); await b.endTurn()
  assert.equal(sum(Object.values(b.state.economy.workshops).map(g => g.Lumber)), 8); near(madeOf(b, 'Lumber') - madeOf(a, 'Lumber'), plan.extra, 'forecast', 1); assert.ok(ledger(b) < ledger(a), 'the money is gone from the Ledger')
  for (const c of [a, b]) for (const m of Object.values(c.state.economy.lastTrade.making)) for (const x of Object.values(m)) assert.ok(x.made <= x.need * (1 + 1e-6) + 1e-6)
})
test('goodsMaking: inputs follow the recipe, and what held a good back is named', async () => {
  const c = await play('elental_balance', 2), d = await c.query('goodsMaking', { country: 'venz' }), L = d.rows.find(r => r.id === 'Lumber'), [raw] = (await c.query('goodsMaking', { country: 'venz', good: 'Timber' })).rows
  near(L.inputs[0].goods[0].used, L.made, 'one Timber for one Lumber', 1e-3); assert.equal(L.held[0].what, 'Timber'); assert.ok(raw.land.yield > 0); assert.deepEqual(raw.inputs, []); near(raw.makes.find(m => m.good === 'Lumber').used, L.inputs[0].goods[0].used)
})
test('Balance: supply is production plus what trade brought, and trade is counted once', async () => {
  const c = await play('demo', 4); let traded = 0
  for (const country of ['vantiria', 'kerinia']) { const rows = await c.query('balance', { country })
    for (const r of rows) { assert.equal(r.supply, r.production + r.arrived); assert.equal(r.diff, r.supply - r.sent - r.demand); assert.ok(!(r.arrived && r.sent)); traded += r.arrived + r.sent } }
  assert.ok(traded > 0)
  const { regions } = await c.query('goodsBreakdown', { country: 'vantiria' }), whole = await c.query('balance', { country: 'vantiria' }), parts = await Promise.all(regions.map(r => c.query('balance', { country: 'vantiria', regions: [r] })))
  for (const w of whole) near(sum(parts.map(p => { const r = p.find(x => x.id === w.id); return r ? r.arrived - r.sent : 0 })), w.arrived - w.sent, w.id, regions.length)
})
test('a group of goods narrows the queries, and the rules name the groups', async () => {
  const c = await play('demo', 3), rules = await c.query('rules'), q = { country: 'vantiria', among: ['Bread', 'Lumber'] }, only = l => l.every(x => q.among.includes(x))
  assert.ok(only((await c.query('goodsBreakdown', q)).rows.map(r => r.id))); assert.ok(only((await c.query('goodsUsers', q)).makers.flatMap(r => r.goods.map(g => g.good)))); assert.ok(only((await c.query('tradeRoutes', q)).external.map(r => r.good)))
  assert.equal(rules.goodTiers.Timber, 'raw'); assert.ok(rules.needTiers.subsistence.includes('Bread')); assert.ok(rules.made.includes('Lumber') && !rules.made.includes('Timber'))
})
test('the trade map opens on the Country, not on the whole world', () => {
  const g = geometry({ w: 60, h: 40 }), v = { w: 600, h: 400 }, own = [g.ctr(10, 10), g.ctr(14, 13)], at = empireView(g, v, own), all = empireView(g, v, [])
  assert.ok(at.scale > all.scale); for (const [x, y] of own) assert.ok(Math.abs(x - at.cx) * at.scale <= v.w / 2 && Math.abs(y - at.cy) * at.scale <= v.h / 2)
})

test('recipeTables: stock and balance of every good, and how much was made of each input', async () => {
  const { recipeTables } = await import('../src/client/workshopPlan.js'), r = { made: 90, inputs: [{ any: ['Wool', 'Fiber'], each: 2, goods: [{ good: 'Wool', used: 120 }, { good: 'Fiber', used: 60 }] }], makes: [{ good: 'Garments', used: 50, made: 50 }] }
  const t = recipeTables(r, [{ id: 'Wool', stock: 7, diff: -3 }, { id: 'Garments', stock: 1, diff: 4 }])
  assert.deepEqual(t.inputs.map(x => [x.good, x.used, x.made, x.stock, x.balance]), [['Wool', 120, 60, 7, -3], ['Fiber', 60, 30, 0, 0]]); assert.deepEqual(t.makes, [{ good: 'Garments', used: 50, made: 50, stock: 1, balance: 4 }])
})
