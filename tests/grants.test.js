import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { readPackage } from '../src/data/loaders/readPackage.js'
import { EngineClient } from '../src/client/engineClient.js'
import { priceCut, keptSubsidy } from '../src/modules/economics/levers.js'

const me = 'vantiria', gov = { kind: 'government', country: me }, scope = { kind: 'empire' }
async function demo(inventory = {}) {
  const readJson = async p => JSON.parse(await fs.readFile(p, 'utf8')), c = new EngineClient(); await c.init(await readPackage(readJson, 'scenarios/demo'), await readJson('data/ruleset.json')); await c.endTurn()
  const g = () => c.state.admin.governments[me]; Object.assign(g(), { inventory, ledger: 1e5 }); return { c, g } }
const grant = (c, params) => c.submit({ actor: gov, type: 'governmentGrant', params: { good: 'Bread', scope, ...params } })

test('a grant for three turns gives three times, then ends; 0 turns gives once', async () => {
  const { c, g } = await demo({ Bread: 100 }); await grant(c, { qty: 20, turns: 3 }); await grant(c, { qty: 5, turns: 0 })
  const left = []; for (let i = 0; i < 4; i++) { await c.endTurn(); left.push([Math.round(g().inventory.Bread), (g().grants ?? []).map(x => x.turns)]) }
  assert.deepEqual(left, [[75, [2]], [55, [1]], [35, []], [35, []]]); assert.equal((g().promises ?? []).length, 0)
})

test('a later turn that finds the stock empty is bought and owed like any promise; a grant can be stopped', async () => {
  const { c, g } = await demo({ Bread: 1e6 }); await grant(c, { qty: 1e5, turns: 3 }); await c.endTurn(); g().inventory.Bread = 0; await c.endTurn()
  const p = g().promises.find(x => x.unit === 'Bread'); assert.equal(p.total, 1e5); assert.ok(p.paid < p.total)
  await c.submit({ actor: gov, type: 'cancelGrant', params: { id: g().grants[0].id } }); assert.equal(g().grants.length, 0); assert.equal(g().promises.length, 1, 'what is owed already stays owed')
})

test('Place government order: sized by stock and by everything given in the same package, whichever comes first; a set number is ordered as it is', async () => {
  const { c, g } = await demo({ Bread: 100 }); await grant(c, { qty: 20, turns: 6, order: { turns: 5 } }); await grant(c, { qty: 10, turns: 5, scope: { kind: 'estate', estate: 'peasants' } })
  await c.endTurn(); const [o] = g().orders                                   // 100 in stock, 30 given now, 20 x 5 + 10 x 4 to come: 70 missing over 5 turns
  assert.equal(o.good, 'Bread'); assert.ok(Math.abs(o.qty - 14) < 1e-9); assert.equal(o.turns, 4); assert.ok(o.bought > 0)
  const two = await demo({ Salt: 1e4 }); await grant(two.c, { good: 'Salt', qty: 5, order: { qty: 60, turns: 3 } }); await grant(two.c, { good: 'Salt', qty: 5, scope: { kind: 'estate', estate: 'peasants' }, order: { turns: 2 } })
  await two.c.endTurn(); assert.deepEqual(two.g().orders.map(x => [x.good, x.qty, x.turns]), [['Salt', 20, 2]], 'the stock covers the second grant: no order')
})

test('goods owed over several turns are ordered without being asked, fitted every turn, and the order ends with the obligation', async () => {
  const { c, g } = await demo({ Bread: 100 }); await grant(c, { qty: 40, turns: 6 }); await c.endTurn(); let [o] = g().orders             // 60 left, 40 x 5 to come: 140 missing over 5 turns
  assert.deepEqual([o.good, o.auto, o.turns, Math.round(o.qty)], ['Bread', true, 4, 28]); assert.ok(o.bought > 0); const id = o.id
  for (let i = 0; i < 5; i++) { await c.endTurn(); if (i < 3) assert.equal(g().orders[0].id, id, 'the same order goes on') }
  assert.equal((g().orders ?? []).length, 0); assert.equal(g().grants.length, 0); assert.equal((g().promises ?? []).length, 0, 'every turn was given')
})
test('no order: when the stock covers it, when the Government says so, or when it set its own amount', async () => {
  const rich = await demo({ Bread: 1000 }); await grant(rich.c, { qty: 40, turns: 6 }); await rich.c.endTurn(); assert.equal((rich.g().orders ?? []).length, 0)
  const none = await demo({ Bread: 100 }); await grant(none.c, { qty: 40, turns: 6, order: false }); await none.c.endTurn(); assert.equal((none.g().orders ?? []).length, 0)
  const own = await demo({ Bread: 100 }); await grant(own.c, { qty: 40, turns: 6, order: { qty: 10, turns: 2 } }); await own.c.endTurn(); assert.deepEqual(own.g().orders.map(o => [o.qty, !!o.auto]), [[5, false]])
})
test('what comes into the stock by itself counts for the turns to come; what leaves it is ordered too', async () => {
  const run = async now => { const { c, g } = await demo({ Bread: 100 }); g().stockFlow = { now: { Bread: now } }; await grant(c, { qty: 40, turns: 6 }); await c.endTurn(); return (g().orders ?? []).map(o => Math.round(o.qty)) }
  assert.deepEqual(await run(28), []); assert.deepEqual(await run(8), [20]); assert.deepEqual(await run(-10), [38])
})
test('cancelling the automatic order holds for what is owed now', async () => {
  const { c, g } = await demo({ Bread: 100 }); await grant(c, { qty: 40, turns: 6 }); await c.endTurn(); await c.submit({ actor: gov, type: 'cancelPurchaseOrder', params: { id: g().orders[0].id } }); await c.endTurn(); assert.equal(g().orders.length, 0)
  g().inventory.Bread = 100; await grant(c, { qty: 90, turns: 3, scope: { kind: 'estate', estate: 'peasants' } }); await c.endTurn(); assert.equal(g().orders[0]?.auto, true, 'a new obligation orders again')
})

test('a grant refuses broken terms', async () => {
  const { c } = await demo({ Bread: 100 }), ctx = c.viewCtx(), v = p => c.registry.get('governmentGrant').validate(ctx, { actor: gov, type: 'governmentGrant', params: { good: 'Bread', qty: 1, scope, ...p } }).ok
  assert.deepEqual([{}, { turns: 0 }, { turns: 3, order: { turns: 2 } }, { turns: -1 }, { turns: 1.5 }, { order: { turns: 0 } }, { order: { qty: 0, turns: 1 } }].map(v), [true, true, true, false, false, false, false])
})

test('a subsidy lowers what people pay by half of itself, and the makers keep the other half', async () => {
  const play = async rate => { const { c, g } = await demo(); await c.endTurn(); await c.endTurn(); const E = () => c.state.economy, made = (z, x) => E().lastTrade.making[z]?.[x]?.made ?? 0, zones = Object.keys(E().lastTrade.zones).filter(z => E().lastTrade.zones[z].owner === me)
    const [zone, good] = zones.flatMap(z => Object.keys(E().lastTrade.making[z] ?? {}).map(x => [z, x])).sort((a, b) => made(...b) - made(...a))[0], price = E().lastMarket[zone][good].price      // what the Country makes most of
    if (rate) g().subsidies = { [good]: price * rate }; await c.endTurn(); return E().lastMarket[zone][good] }
  const without = await play(0), half = await play(0.5), full = await play(1)
  assert.equal(without.cut, undefined); assert.ok(full.price < half.price && half.price < without.price); assert.ok(full.cut > 0 && full.price > 0)
  const ctx = { T: () => 0, ruleset: {}, state: { admin: { governments: { A: { subsidies: { Bread: 2 } } } } }, derive: { economics: { priceLevel: () => 0.5 } } }
  assert.equal(keptSubsidy(ctx, 'A', 'Bread'), 2); assert.equal(keptSubsidy(ctx, 'A', 'Salt'), 0)
  assert.equal(priceCut(ctx, { paid: 100, made: 100 }, 100, 1), 0.5); assert.equal(priceCut(ctx, { paid: 100, made: 100 }, 200, 1), 0.25); assert.equal(priceCut(ctx, { paid: 900, made: 100 }, 100, 1), 0.9); assert.equal(priceCut(ctx, undefined, 100, 1), 0)
})
