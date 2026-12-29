import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readPackage } from '../src/data/loaders/readPackage.js'
import { EngineClient } from '../src/client/engineClient.js'
import { obligedOf, orderNeed, incoming, sellersOf } from '../src/modules/economics/orders.js'

const readJson = async path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url)))
const pkg = await readPackage(readJson, 'scenarios/demo'), ruleset = await readJson('data/ruleset.json')
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(b)), `${a} vs ${b}`)
const game = async (turns = 1) => { const c = new EngineClient(); await c.init(structuredClone(pkg), ruleset); for (let i = 0; i < turns; i++) await c.endTurn()
  const me = c.state.player, g = () => c.state.admin.governments[me], good = Object.keys(c.ruleset.goods).filter(x => !c.ruleset.goods[x].numeraire).map(x => [x, sellersOf(c.viewCtx(), me, x, { kind: 'group', cells: Object.keys(c.state.polity.cells) }).reduce((s, y) => s + y.available, 0)]).sort((a, b) => b[1] - a[1])[0][0]
  return { c, me, g, good, order: params => c.submit({ actor: { kind: 'government', country: me }, type: 'placePurchaseOrder', params }), sheet: x => c.query('orderSheet', { country: me, good, ...x }) } }

test('an order buys its amount every turn, is paid from the Ledger, and ends after its turns', async () => {
  const w = await game(); w.g().ledger = 1e5; const had = w.g().inventory?.[w.good] ?? 0
  await w.order({ good: w.good, qty: 5, turns: 2 }); assert.equal((await w.c.getOrders()).length, 0, 'placed at once'); assert.equal(incoming(w.c.viewCtx(), w.me, w.good), 10)
  await w.c.endTurn(); near(w.g().inventory[w.good], had + 5); const [o] = w.g().orders; assert.equal(o.turns, 1); near(o.bought, 5); assert.ok(o.spent > 0)
  near((await w.c.query('ledgerBook', { country: w.me })).last.out.find(r => r.id === 'orders').value, o.spent)
  await w.c.endTurn(); near(w.g().inventory[w.good], had + 10); assert.deepEqual(w.g().orders, []); await w.c.endTurn(); near(w.g().inventory[w.good], had + 10)
})

test('only the chosen Regions or cells sell, and they get the money', async () => {
  const w = await game(), s = await w.sheet({ qty: 1 }), region = [...s.regions].sort((a, b) => b.available - a.available)[0].id, cell = s.cells[0].key
  const buys = async from => { const ctx = w.c.ctx(), P = ctx.state.polity.cells, was = Object.fromEntries(Object.entries(P).map(([k, c]) => [k, c.wealth])), stock = p => ctx.state.economy.warehouses[p]?.stock[w.good] ?? 0, ps = Object.keys(ctx.state.world.provinces), before = Object.fromEntries(ps.map(p => [p, stock(p)]))
    const { placeOrder, buyForOrder } = await import('../src/modules/economics/orders.js'), o = placeOrder(ctx, w.me, { good: w.good, qty: 3, turns: null, from }), cost = buyForOrder(ctx, w.me, o, 1e6)
    return { cost, o, paid: Object.keys(P).filter(k => P[k].wealth > was[k]), got: Object.keys(P).reduce((x, k) => x + P[k].wealth - was[k], 0), from: new Set(ps.filter(p => stock(p) < before[p]).map(p => ctx.state.world.regionSnapshot.assignment[p])), left: ps.reduce((x, p) => x + before[p] - stock(p), 0) } }
  const r = await buys({ kind: 'regions', regions: [region] }); assert.deepEqual([...r.from], [region]); assert.ok(r.paid.length && r.paid.every(k => k.endsWith(`|${region}`))); near(r.got, r.cost); near(r.left, r.o.bought)
  const c = await buys({ kind: 'group', cells: [cell] }); assert.deepEqual(c.paid, [cell]); near(c.got, c.cost); near(c.left, c.o.bought); assert.ok(c.o.bought <= s.cells[0].available + 1e-6)
})

test('without money or sellers an order buys what it can and runs on; cancelling and bad orders', async () => {
  const w = await game(), all = (await w.sheet({ qty: 1 })).quote.available; w.g().ledger = 0; await w.order({ good: w.good, qty: all * 100, turns: null })
  await w.c.endTurn(); near(w.g().orders[0].bought, 0); assert.equal(w.g().orders[0].turns, null); const ledger = w.g().ledger; await w.c.endTurn(); assert.ok(w.g().orders[0].spent <= ledger + 1e-6 && w.g().ledger >= 0)
  await w.c.submit({ actor: { kind: 'government', country: w.me }, type: 'cancelPurchaseOrder', params: { id: w.g().orders[0].id } }); assert.deepEqual(w.g().orders, [])
  const ok = params => w.c.registry.get('placePurchaseOrder').validate(w.c.viewCtx(), { actor: { kind: 'government', country: w.me }, params }).ok, foreign = Object.values(w.c.state.polity.cells).find(c => w.c.viewCtx().derive.worldmap.regionOwner(c.region) !== w.me)
  assert.equal(ok({ good: w.good, qty: 1, turns: 1 }), true)
  for (const bad of [{ good: 'x', qty: 1 }, { good: w.good, qty: 0 }, { good: w.good, qty: 1, turns: 0 }, { good: w.good, qty: 1, from: { kind: 'regions', regions: [] } }, { good: w.good, qty: 1, from: { kind: 'regions', regions: [foreign.region] } }, { good: w.good, qty: 1, from: { kind: 'group', cells: [foreign.key] } }]) assert.equal(ok(bad), false, JSON.stringify(bad))
})

test('the need for a grant counts stock, promises, running grants and orders once each', async () => {
  const w = await game(), g = w.g(); g.inventory = { [w.good]: 50 }; g.promises = [{ id: 'a', type: 'governmentGrant', params: {}, unit: w.good, total: 30, paid: 10, since: 0 }]; g.grants = [{ id: 'b', good: w.good, qty: 10, turns: 3 }]; g.orders = [{ id: 'c', good: w.good, qty: 5, turns: 4 }]
  assert.deepEqual(orderNeed({ state: w.c.state }, w.me, w.good, 100), { stock: 50, promised: 20, grants: 30, incoming: 20, need: 80 })
})

test('goods owed: promises and later turns of grants; the order form knows them', async () => {
  const w = await game(), g = w.g(); assert.equal((await w.sheet({ qty: 1 })).obliged, 0)
  g.promises = [{ id: 'a', type: 'governmentGrant', params: { good: w.good, scope: { kind: 'empire' } }, unit: w.good, total: 30, paid: 10, since: 0 }]; g.grants = [{ id: 'b', good: w.good, qty: 10, turns: 3, scope: { kind: 'empire' } }]
  assert.equal(obligedOf(g, w.good), 50); w.c._view = null; assert.equal((await w.sheet({ qty: 1 })).obliged, 50)
})
