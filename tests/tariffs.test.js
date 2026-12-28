// Internal and external State tariffs (economics__kb, Estate-Tariffs): who owes them, where, and what they do to trade.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { EngineClient } from '../src/client/engineClient.js'
import { readPackage } from '../src/data/loaders/readPackage.js'
import { zoneTrade, collectTariffs, crossing } from '../src/modules/economics/trade.js'
import { internalRate } from '../src/modules/economics/derive.js'
import { lawSubject } from '../src/modules/administration/assembly.js'
import { editOf } from '../src/client/measureEdit.js'
import { measureFacts } from '../src/client/measureFacts.js'

const readJson = async p => JSON.parse(await fs.readFile(p, 'utf8')), rules = await readJson('data/ruleset.json'), sum = a => a.reduce((s, x) => s + x, 0)
const near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(a), Math.abs(b)), `${m ?? ''} ${a} vs ${b}`)
async function demo(turns = 1) { const c = new EngineClient(); await c.init(await readPackage(readJson, 'scenarios/demo'), rules); for (let i = 0; i < turns; i++) await c.endTurn(); return c }
const gov = c => ({ kind: 'government', country: c.state.player })
/** Writes the rates straight into the State, so that no assembly has to pass them first. */
const decree = (c, rate, key = 'internalTariffs') => { (c.state.economy[key] ??= {})[c.state.player] = rate; c._view = null }

/** One zone: Regions a1 (makes 30 Grain) and a2 (eats 10) of A, b1 of B (eats 40). */
function small({ flow = {}, exempt = false } = {}) {
  const cell = (population, wealth, salesValue = 0) => ({ population, wealth, salesValue }), keys = { 'n|e|a1': cell(10, 100, 60), 'n|e|a2': cell(10, 100), 'n|f|a2': cell(30, 100), 'n|e|b1': cell(10, 100) }, own = r => r[0].toUpperCase()
  const ate = { 'n|e|a2': 5, 'n|f|a2': 5, 'n|e|b1': 40, 'n|e|a1': 0 }
  return { ruleset: { goods: { Grain: {}, Salt: {} }, tuning: {} }, T: () => 0.1, scratch: { tax: {} },
    _eco: null, state: { countries: { A: {}, B: {} }, nations: {}, world: { provinces: {}, regionSnapshot: { assignment: {} } }, admin: { governments: {} }, diplomacy: {}, polity: { cells: keys, law: { A: { rights: { TariffExemption: [{ scope: { kind: 'estate', estate: 'f' }, value: true, seq: 0, declaredTurn: 0 }] } } } },
      economy: { tariffs: {}, internalTariffs: {}, currentFlow: flow, lastMarket: { z: { Grain: { price: 2 } } }, lastConsumption: Object.fromEntries(Object.entries(ate).map(([k, q]) => [k, [{ got: { Grain: q } }]])),
        lastTrade: { supply: { z: { a1: { Grain: 30 } } }, used: {}, drawn: {}, home: Object.fromEntries(Object.keys(keys).map(k => [k, 'z'])), tariffs: {}, duties: {}, inner: {}, shared: {} } } },
    derive: { worldmap: { regionOwner: own }, polity: { right: (k, id) => exempt && id === 'TariffExemption' && k.includes('|f|') } } } }

test('inside a zone a Region supplies its own Country first, then others; what left the zone is taken off', () => {
  const t = zoneTrade(small())
  assert.deepEqual(t.inside, [{ zone: 'z', good: 'Grain', country: 'A', from: 'a1', to: 'a2', qty: 10, price: 2 }]); assert.deepEqual(t.across, [{ zone: 'z', good: 'Grain', from: 'A', to: 'B', qty: 20, price: 2 }])
  const less = zoneTrade(small({ flow: { 'z~y': { Grain: 15 } } })); near(sum(less.inside.map(x => x.qty)), 10); near(sum(less.across.map(x => x.qty)), 5)
  const fed = zoneTrade(small({ flow: { 'y~z': { Grain: 25 } } })); near(sum(fed.inside.map(x => x.qty)), 5)      // half of what was eaten came from another zone
  const took = small(); took.state.economy.lastTrade.taken = { z: { a1: { Grain: 25 } } }; const kept = zoneTrade(took); near(sum(kept.inside.map(x => x.qty)), 5); assert.equal(kept.across.length, 0)      // requisitioned goods supply nobody
})
test('the rate for one good stands before the general one, and the internal rate apart from the external', async () => {
  const c = await demo(1), ctx = () => c.ctx(), me = c.state.player; decree(c, 0.1); (c.state.economy.internalGoodTariffs ??= {})[me] = { Grain: 0.4 }
  near(internalRate(ctx(), me, 'Grain'), 0.4); near(internalRate(ctx(), me, 'Salt'), 0.1); const n = Object.keys(rules.goods).length; near(internalRate(ctx(), me), (0.1 * (n - 1) + 0.4) / n); assert.equal(c.state.economy.tariffs?.[me] ?? 0, 0)
})
test('setTariff: external unless the border says internal; a wrong border is refused', async () => {
  const c = await demo(1), me = c.state.player, def = c.registry.get('setTariff'), ctx = c.ctx(), run = params => { const a = { actor: gov(c), type: 'setTariff', params }, v = def.validate(ctx, a); if (v.ok) def.apply(ctx, a); return v.ok }
  assert.ok(run({ good: 'Grain', rate: 0.2 })); assert.ok(run({ good: 'Grain', rate: 0.3, border: 'internal' })); assert.ok(run({ rate: 0.05, border: 'internal' })); assert.ok(!run({ rate: 0.1, border: 'sea' }))
  const e = ctx.state.economy; assert.equal(e.goodTariffs[me].Grain, 0.2); assert.equal(e.internalGoodTariffs[me].Grain, 0.3); assert.equal(e.internalTariffs[me], 0.05); assert.equal(e.tariffs?.[me], undefined)
  assert.notEqual(lawSubject({ type: 'setTariff', params: { good: 'Grain', rate: 0 } }), lawSubject({ type: 'setTariff', params: { good: 'Grain', rate: 0, border: 'internal' } }))
})
test('the internal tariff goes from the receiving Region into the Ledger, is recorded, and is shown on the Trade tab', async () => {
  const c = await demo(1), me = c.state.player; decree(c, 0.2); let seen = 0
  for (let i = 0; i < 3; i++) { await c.endTurn(); const T = c.state.economy.lastTrade, flows = c.state.admin.books.by[me].flows
    const inner = Object.values(T.inner).flatMap(rs => Object.values(rs).flatMap(gs => Object.values(gs))), between = Object.values(T.duties).flatMap(gs => Object.values(gs)).map(d => d.internal).filter(Boolean)
    near(flows.internalTariffs ?? 0, sum([...inner, ...between].map(x => x.paid))); assert.ok(!flows.tariffs); seen += inner.length
    for (const x of inner) { near(x.rate, 0.2); assert.ok(x.paid <= 0.2 * x.value + 1e-9) }
    near(sum(Object.values(T.tariffs).flatMap(rs => Object.values(rs).flatMap(gs => Object.values(gs)))), flows.internalTariffs ?? 0)
    const t = await c.query('tradeRoutes', { country: me }); assert.ok(t.regional.every(r => r.from !== r.to && r.qty > 0)); for (const r of t.regional) if (T.inner[r.zone]?.[r.to]?.[r.good]) near(r.toll, 0.2) }
  assert.ok(seen > 0, 'goods passed between Regions inside a zone')
  const book = await c.query('ledgerBook', { country: me }); near(book.last.tax.internalTariffs, c.state.admin.books.by[me].flows.internalTariffs)
})
test('those free of tariffs pay neither kind, and their part is lost', async () => {
  const a = await demo(1), b = await demo(1), me = a.state.player; for (const c of [a, b]) decree(c, 0.2)
  ;(b.state.polity.law[me].rights ??= {}).TariffExemption = [{ scope: { kind: 'empire' }, value: true, declaredTurn: 0, seq: 0 }]; b._view = null
  await a.endTurn(); await b.endTurn(); assert.ok(a.state.admin.books.by[me].flows.internalTariffs > 0); assert.equal(b.state.admin.books.by[me].flows.internalTariffs ?? 0, 0)
})
test('a high internal tariff breaks trade zones up along the borders of the Regions; without one nothing changes', async () => {
  const zones = async rate => { const c = await demo(1); if (rate !== null) decree(c, rate); await c.endTurn(); await c.endTurn(); const T = c.state.economy.lastTrade, asg = c.state.world.regionSnapshot.assignment, me = c.state.player
    return { count: Object.values(T.zones).filter(z => z.owner === me).length, wide: Object.values(T.zones).filter(z => z.provinces.every(p => c.state.world.provinces[p].owner === me)).map(z => new Set(z.provinces.map(p => asg[p])).size), cells: JSON.stringify(c.state.polity.cells) } }
  const none = await zones(null), zero = await zones(0), high = await zones(0.95); assert.equal(zero.cells, none.cells); assert.ok(high.count > none.count); assert.ok(Math.max(...high.wide) === 1, 'with the borders closed a zone that lies in one Country keeps to one Region')
})
test('external tariffs are due inside a zone shared by two Countries: exporters to one, importers to the other', () => {
  const x = small(); Object.assign(x.state.economy.tariffs, { A: 0.1, B: 0.5 }); x.derive.diplomacy = null; x._eco = { cells: x.state.polity.cells, cellZones: new Map(Object.keys(x.state.polity.cells).map(k => [k, 'z'])), zones: { hubs: new Map(), z: {} } }
  collectTariffs(x); const d = x.state.economy.lastTrade.shared.z['A~B'].Grain; near(d.export.paid, 0.1 * 40); near(d.import.paid, 0.5 * 40); near(x.scratch.tax.A, 4); near(x.scratch.tax.B, 20); assert.deepEqual(x.scratch.innerTax, {})
})
test('a Region in two zones pays only for the part that leaves it', async () => {
  const c = await demo(2), ctx = c.ctx(); ctx.scratch = {}; for (const e of Object.keys(c.state.economy.currentFlow)) { const x = crossing(ctx, ...e.split('~')); assert.ok(x >= 0 && x <= 1) }
})
test('the panel: facts for both tariffs, and a measure of the package opens again where it was made', async () => {
  const c = await demo(2), f = measureFacts(c, { country: c.state.player, id: 'tariffs', keys: [] }); assert.equal(f.inner.Grain, 0); assert.ok(sum(Object.values(f.regions).map(x => x.qty)) > 0)
  const e = editOf({ type: 'setTariff', params: { good: 'Salt', rate: 0.25, border: 'internal' } }, { cells: [], raisers: null, forms: {}, goods: [], trades: [] }); assert.equal(e.panel, 'tariffs'); assert.deepEqual(e.values, { 'inner:Salt': '25' })
})
