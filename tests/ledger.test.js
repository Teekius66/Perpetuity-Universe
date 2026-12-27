import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readPackage } from '../src/data/loaders/readPackage.js'
import { EngineClient } from '../src/client/engineClient.js'
import { shortfallOf } from '../src/modules/economics/promises.js'

const readJson = async path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url)))
const pkg = await readPackage(readJson, 'scenarios/demo'), ruleset = await readJson('data/ruleset.json')
const game = async () => { const c = new EngineClient(); await c.init(structuredClone(pkg), ruleset); const me = c.state.player, g = () => c.state.admin.governments[me]
  return { c, me, g, act: (type, params) => ({ id: `t.${type}`, actor: { kind: 'government', country: me }, type, params }), book: () => c.query('ledgerBook', { country: me }) } }
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(b)), `${a} vs ${b}`)
const total = rows => rows.reduce((s, r) => s + r.value, 0), line = (b, id) => b.lines.find(l => l.id === id)
const all = { kind: 'empire' }, item = (id, x = {}) => ({ target: { kind: 'item', id }, floor: 0, priority: 1, surplusWeight: 0, ...x })

test('the books: income less spending is the change of the Ledger, and the taxes split by kind, Estate and Region add up', async () => {
  const w = await game(); const e = (await w.book()).last; assert.equal(e.estimate, true); assert.ok(e.tax.paid > 0, 'the taxes of the coming turn are estimated'); assert.equal(w.c.state.meta.turn, 0)
  await w.c.submit({ ...w.act('grantWealth', { amount: 50, scope: all }) }); await w.c.submit(w.act('setSpendingDial', { entries: [item('buy:Bread', { floor: 20 })] })); await w.c.endTurn()
  const b = await w.book(), l = b.last; near(total(l.in) - total(l.out), l.end - l.start); near(l.end, w.g().ledger)
  near(l.out.find(r => r.id === 'grantWealth').value, 50); assert.ok(!l.in.concat(l.out).some(r => r.id === 'other'))
  const paid = l.in.find(r => r.id === 'tax').value; const sum = (rows, key) => rows.reduce((s, r) => s + r[key], 0), u = l.tax.uncollected
  assert.equal(l.estimate, false); near(l.tax.paid, paid); near(l.tax.market + l.tax.wealth, paid); near(l.tax.paid + u.control + u.refused + u.cash, l.tax.due)
  for (const rows of [l.tax.estates, l.tax.regions, l.tax.nations]) { near(sum(rows, 'paid'), paid); near(sum(rows, 'due'), l.tax.due) }
})

test('an order still needs the money; an answer to a debate pays what there is and owes the rest', async () => {
  const w = await game(), ctx = w.c.viewCtx(), a = w.act('grantWealth', { amount: 5000, scope: all }), type = ctx.registry.get('grantWealth')
  assert.equal(type.validate(ctx, a).ok, false); assert.equal(type.validate(ctx, { ...a, answerOf: 'q' }).ok, true)
  assert.deepEqual(shortfallOf(ctx, a), { unit: 'wealth', need: 5000, have: w.g().ledger }); assert.equal(shortfallOf(ctx, w.act('grantWealth', { amount: 1, scope: all })), null)
  const had = w.g().ledger; w.c.state.admin.answers = [{ ...a, answerOf: 'q' }]; await w.c.endTurn()
  const [p] = w.g().promises; assert.equal(p.question, 'q'); near(p.paid, had); near(p.total, 5000)
  const blamed = () => Object.values(w.c.state.polity.cells).filter(c => c.fairnessMods.some(m => m.id === `promise.${p.id}`))
  assert.equal(blamed().length, 0, 'the first turn is free'); const before = w.g().ledger; await w.c.endTurn()
  assert.ok(blamed().length > 0 && blamed().every(c => w.c.viewCtx().derive.worldmap.regionOwner(c.region) === w.me), 'only the people it was promised to')
  near(w.g().promises[0].paid, had + before); near((await w.book()).last.out.find(r => r.id === 'promises').value, before)
  w.g().ledger = 1e5; await w.c.endTurn(); assert.deepEqual(w.g().promises, [], 'kept'); assert.ok(w.g().ledger > 1e5 - 5000)
})

test('promised goods come from the inventory first, then from the market', async () => {
  const w = await game(), good = 'Bread'; (w.g().inventory ??= {})[good] = 10
  w.c.state.admin.answers = [{ ...w.act('governmentGrant', { good, qty: 1e6, scope: all }), answerOf: 'q' }]; await w.c.endTurn()
  const p = w.g().promises[0]; assert.equal(p.unit, good); assert.ok(p.paid >= 10); assert.equal(w.g().inventory[good], 0)
  w.g().inventory[good] = 7; w.g().ledger = 0; const paid = p.paid; await w.c.endTurn(); near(w.g().promises[0].paid, paid + 7)
})

test('spending priorities: order decides who is short, shares split the rest, the kept share stays, a settled promise leaves the list', async () => {
  const w = await game(), promise = (id, total) => ({ id, type: 'grantWealth', params: { amount: total, scope: all }, unit: 'wealth', total, paid: 0, since: 0, question: 'q' })
  w.g().ledger = 100; w.g().promises = [promise('a', 80), promise('b', 80)]
  let b = await w.book(); near(line(b, 'promise:a').grant, 80); near(line(b, 'promise:b').grant, 20)
  await w.c.submit(w.act('setSpendingDial', { entries: [item('promise:b', { floor: null }), item('promise:a', { floor: null, priority: 2 })] }))
  b = await w.book(); near(line(b, 'promise:b').grant, 80); near(line(b, 'promise:a').grant, 20); assert.equal(line(b, 'promise:a').floor, null)
  await w.c.submit(w.act('setSpendingDial', { entries: [item('promise:b', { surplusWeight: 30 }), item('promise:a', { surplusWeight: 20, priority: 2 }), item('keep', { surplusWeight: 50, priority: 3 })] }))
  b = await w.book(); near(line(b, 'promise:b').grant, 30); near(line(b, 'promise:a').grant, 20); near(b.kept, 50); assert.equal(line(b, 'keep'), undefined)
  await w.c.endTurn(); near(w.g().promises[0].paid, 20); near(w.g().promises[1].paid, 30); near((await w.book()).last.out.find(r => r.id === 'promises').value, 50)
  w.g().ledger = 1e4; w.g().spendingDial.entries = [item('promise:a', { floor: null })]; await w.c.endTurn(); assert.deepEqual(w.g().promises, []); assert.deepEqual(w.g().spendingDial.entries, [])
})

test('interest on debts is a line like any other: moved below a promise it goes unpaid and becomes arrears', async () => {
  const play = async entries => { const w = await game(), key = (await w.c.query('estates', { country: w.me })).sort((a, b) => b.population - a.population)[0].key
    w.g().ledger = 100; w.c.state.economy.obligations.push({ id: 'x', creditor: key, debtor: `gov:${w.me}`, principal: 5000, arrears: 0 }); w.g().promises = [{ id: 'a', type: 'grantWealth', params: { amount: 1000, scope: all }, unit: 'wealth', total: 1000, paid: 0, since: 0 }]
    if (entries) await w.c.submit(w.act('setSpendingDial', { entries })); await w.c.endTurn(); return { arrears: w.c.state.economy.obligations.find(o => o.id === 'x').arrears, out: (await w.book()).last.out.map(r => r.id) } }
  const first = await play(), last = await play([item('promise:a', { floor: null }), item('debt', { floor: null, priority: 2 })])
  assert.ok(first.out.includes('debt')); assert.ok(!last.out.includes('debt') && last.arrears > first.arrears)
})

test('debug grievance: sets one need for the scope only, and the Question follows', async () => {
  const w = await game(), { estate } = (await w.c.query('estates', { country: w.me }))[0], n = await w.c.debugSetGrievance({ country: w.me, estate }, 'security', 1)
  const level = await w.c.query('grievanceLevel', { country: w.me, estate, need: 'security' }); assert.equal(level.cells, n); near(level.mean, 1)
  assert.equal(await w.c.debugSetGrievance({ country: w.me }, 'nope', 1), 0)
  if (level.over) assert.ok((await w.c.query('questions', { country: w.me })).questions.some(q => q.need === 'security'))
  for (const c of Object.values(w.c.state.polity.cells)) if (c.estate !== estate) assert.notEqual(c.grievance?.security, 1)
})

test('taxes: a protest and a save without the record both show where the money is', async () => {
  const w = await game(); await w.c.endTurn(); for (const c of Object.values(w.c.state.polity.cells)) (c.defiance ??= {}).tax = 0.5
  const { tax } = (w.c.version++, delete w.c.state.admin.books, await w.book()).last; assert.ok(tax.uncollected.refused > 0); near(tax.paid + tax.uncollected.control + tax.uncollected.refused + tax.uncollected.cash, tax.due)
})
