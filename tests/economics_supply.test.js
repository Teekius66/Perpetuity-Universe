// Supply response (economics/adapt.js, teaching.js): market re-focus, the market tilt, natural re-skilling. WRITTEN 2026-12-19, only this file run.
import test from 'node:test'
import assert from 'node:assert/strict'
import { refocusDelta, tilt, adaptKey } from '../src/modules/economics/adapt.js'
import { teachCell } from '../src/modules/economics/teaching.js'
import { poolLabour } from '../src/modules/economics/derive.js'
import { makeCtx, resolveTurn } from '../src/engine/engine.js'
import { ruleset, modules, registry, makeState } from './fixtures.js'
const sum = o => Object.values(o).reduce((a, b) => a + b, 0), close = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, `${m ?? ''} ${a} vs ${b}`)
const O = { rate: 0.5, cap: 0.15, reach: 0.25, eff: 0.6 }

test('re-focus: effort leaves the pool that pays less for the one that pays more, capped, and part of it is lost', () => {
  const d = refocusDelta({ Agriculture: 100, Woodcraft: 100 }, { Agriculture: 1, Woodcraft: 3 }, O)       // mean 2: Agriculture at 0.5 releases min(0.15, 0.5 x 0.5) = 15
  close(d.Agriculture, -15); close(d.Woodcraft, 15 * 0.6); assert.ok(sum(d) < 0, 'labour is lost to inefficiency, never created')
  const off = refocusDelta({ Agriculture: 100, Woodcraft: 100 }, { Agriculture: 1, Woodcraft: 3 }, { ...O, rate: 0 }); assert.deepEqual(off, {})
  assert.deepEqual(refocusDelta({ A: 100, B: 100 }, { A: 2, B: 2 }, O), {}, 'equal pay: nobody moves')
  assert.deepEqual(refocusDelta({ A: 100 }, { A: 2 }, O), {}, 'one pool: nowhere to go')
})
test('re-focus: a pool can take at most `reach` of its own labour (or a tenth of the cell for a pool it barely has)', () => {
  const d = refocusDelta({ Agriculture: 1000, Woodcraft: 10 }, { Agriculture: 0.1, Woodcraft: 10 }, O)   // release 150, but Woodcraft takes at most 0.25 x max(10, 0.1 x 1010) = 25.25
  close(d.Woodcraft, 25.25 * 0.6); close(d.Agriculture, -150 * 25.25 / 150)
  const idle = refocusDelta({ Agriculture: 100, Crafting: 100 }, { Agriculture: 2, Crafting: 0 }, O)       // a pool with no work that pays sends people away and takes none
  close(idle.Crafting, -15); assert.ok(idle.Agriculture > 0)
})
test('market tilt: producing pools of the target lean toward the better paid, the total is kept, pools without work are left alone', () => {
  const t = tilt({ Agriculture: 500, Woodcraft: 500, Culture: 100 }, { Agriculture: 1, Woodcraft: 3 }, 0.3)  // mean 2; factors 0.85 and 1.15
  close(t.Agriculture, 425); close(t.Woodcraft, 575); close(t.Culture, 100)
  assert.deepEqual(tilt({ Agriculture: 500 }, { Agriculture: 1 }, 0.3), { Agriculture: 500 }); assert.deepEqual(tilt({ A: 1, B: 1 }, { A: 1, B: 3 }, 0), { A: 1, B: 1 })
})
test('poolLabour: re-focus adds or removes effective effort, never below zero', () => {
  const ctx = { ctx: 0, state: { polity: { cells: { k: { labour: { Woodcraft: 100 }, labourCommitted: {} } } } }, scratch: { refocus: { k: { Woodcraft: 15, Agriculture: -50 } } } }
  close(poolLabour(ctx, 'k', 'Woodcraft'), 115); close(poolLabour(ctx, 'k', 'Agriculture'), 0)
})
const cellCtx = (c, tuning = {}) => ({ T: k => ({ 'teach.rate': 0.25 })[k], ruleset: { tuning }, derive: { polity: {}, war: {} }, state: { nations: { affinity: {} }, polity: { cells: { k: c } } } })
test('natural re-skilling: slow, needs no Teachers, conserves headcount, stops at the target, leaves extinct pools and committed labour alone', () => {
  const mk = () => ({ population: 10000, nation: 'v', labour: { Agriculture: 9000, Mining: 0, Culture: 0, Teaching: 0 }, labourCommitted: { Agriculture: 100 }, laborProfile: { Agriculture: 0.7, Mining: 0.2, Culture: 0.1 } })
  const c = mk(), x = cellCtx(c); const moved = teachCell(x, 'k', new Set(['Culture']))
  close(moved, 0, 'no Teachers: Teaching moves nobody'); close(c.flow.reskill, 0.00002 * 10000); close(c.labour.Mining, 0.2); close(c.labour.Culture, 0, 'extinct stays extinct')
  close(c.labour.Agriculture + c.labour.Mining, 9000)
  for (let i = 0; i < 20000; i++) teachCell(x, 'k', new Set(['Culture']))
  assert.ok(Math.abs(c.labour.Mining - 2000) < 1e-6, 'converges to the target, never past'); assert.ok(c.labour.Agriculture >= 100 - 1e-9)
  const t = mk(); t.labour.Teaching = 100; t.laborProfile.Teaching = 0.01; t.labour.Agriculture = 8900
  const slow = teachCell(cellCtx(t), 'k', new Set()); close(slow, 100 * 0.25); assert.ok(slow > t.flow.reskill, 'Teaching is faster than natural re-skilling')
})
test('natural re-skilling: off at adapt.selfRetrain 0; keys have defaults', () => {
  const c = { population: 10000, nation: 'v', labour: { Agriculture: 9000, Mining: 0 }, laborProfile: { Agriculture: 0.8, Mining: 0.2 } }
  teachCell(cellCtx(c, { 'adapt.selfRetrain': { value: 0 } }), 'k', new Set()); close(c.labour.Mining, 0); assert.equal(adaptKey({ ruleset: {} }, 'refocus.rate'), 0.5)
})
test('engine: turns run with re-focus on, labour stays finite and non-negative, runs are deterministic', () => {
  const run = (s, n) => { for (let i = 0; i < n; i++) s = resolveTurn(s, ruleset, [], { modules, registry }).state; return s }
  const a = run(makeState({ labour: 300 }), 3), b = run(makeState({ labour: 300 }), 3)
  assert.deepEqual(a, b)
  for (const c of Object.values(a.polity.cells)) for (const v of Object.values(c.labour)) assert.ok(Number.isFinite(v) && v >= 0)
})

// ---- Government levers (economics/levers.js, adapt.js planned)
import { registerLeverActions, paySubsidies } from '../src/modules/economics/levers.js'
import { planned } from '../src/modules/economics/adapt.js'
const leverCtx = (extra = {}) => ({ ruleset: { tuning: {}, goods: { Grain: { baseValue: 1 }, Gold: { numeraire: true } } },
  state: { admin: { governments: { a: { ledger: 100, inventory: {} } } }, polity: { cells: { c1: { wealth: 0 }, c2: { wealth: 0 } } }, world: { provinces: { p: { owner: 'a' } } }, economy: { lastMarket: {} } }, scratch: { prod: { c1: { Grain: 10 }, c2: { Grain: 30 } } }, derive: { economics: { zoneOf: () => 'z' } }, ...extra })
test('levers: price band and subsidy are Government dials with checked parameters; null clears a band', () => {
  const types = {}; registerLeverActions({ register: t => { types[t.id] = t } }); const c = leverCtx(), order = params => ({ actor: { kind: 'government', country: 'a' }, params })
  assert.ok(types.setPriceBand.validate(c, order({ good: 'Grain', floor: 1, ceiling: 3 })).ok); assert.ok(!types.setPriceBand.validate(c, order({ good: 'Grain', floor: 4, ceiling: 3 })).ok)
  assert.ok(!types.setPriceBand.validate(c, order({ good: 'Gold', floor: 1 })).ok, 'not the money metal'); assert.ok(!types.setSubsidy.validate(c, order({ good: 'Grain', perUnit: -1 })).ok)
  types.setPriceBand.apply(c, order({ good: 'Grain', floor: 1, ceiling: 3 })); assert.deepEqual(c.state.admin.governments.a.priceBands, { Grain: { floor: 1, ceiling: 3 } })
  types.setPriceBand.apply(c, order({ good: 'Grain', floor: null, ceiling: null })); assert.deepEqual(c.state.admin.governments.a.priceBands, {})
  types.setSubsidy.apply(c, order({ good: 'Grain', perUnit: 0.5 })); assert.equal(c.state.admin.governments.a.subsidies.Grain, 0.5)
})
test('subsidy: paid per unit produced to the producing cells, within a share of the start-of-turn Ledger, pro rata when short', () => {
  const c = leverCtx(); c.state.admin.governments.a.subsidies = { Grain: 0.5 }
  paySubsidies(c, { a: 100 }, () => 'a'); close(c.state.polity.cells.c1.wealth, 5); close(c.state.polity.cells.c2.wealth, 15); close(c.scratch.lever.a.subsidies, 20)
  const s = leverCtx(); s.state.admin.governments.a.subsidies = { Grain: 0.5 }; paySubsidies(s, { a: 10 }, () => 'a')                                  // share 0.3 x 10 = 3 of 20 due
  close(s.state.polity.cells.c1.wealth, 5 * 3 / 20); close(s.scratch.lever.a.subsidies, 3)
})
test('price band, in the engine: a floor above the price makes the Government buy (within the budget share), a ceiling below it sells inventory', () => {
  const play = (setup, n = 2) => { let s = makeState({ labour: 300 }); setup(s.admin.governments.A); for (let i = 0; i < n; i++) s = resolveTurn(s, ruleset, [], { modules, registry }).state; return s.admin.governments.A }
  const base = play(() => {}), floor = play(g => { g.priceBands = { Grain: { floor: 1000 } } })
  assert.ok((floor.inventory?.Grain ?? 0) > 0, 'bought Grain under the floor'); assert.ok(!((base.inventory?.Grain ?? 0) > 0))
  const scarce = { ...ruleset, consumption: { ...ruleset.consumption, subsistence: [{ any: ['Grain'], perCapita: 5 }] } }          // a famine: demand far above stock
  let s1 = makeState({ labour: 300 }); s1.admin.governments.A.priceBands = { Grain: { ceiling: 0.0001 } }; s1.admin.governments.A.inventory = { Grain: 500 }
  const sell = resolveTurn(s1, scarce, [], { modules, registry }).state.admin.governments.A
  assert.ok(sell.inventory.Grain < 500, 'sold inventory over the ceiling')
})
test('subsidy and planning posture, in the engine: a subsidy raises producers\' Wealth, the planning tilt runs, both deterministic', () => {
  const run = (setup) => { let s = makeState({ labour: 300 }); setup(s.admin.governments.A); for (let i = 0; i < 2; i++) s = resolveTurn(s, ruleset, [], { modules, registry }).state; return s }
  const wealth = s => Object.values(s.polity.cells).reduce((a, c) => a + c.wealth, 0)
  const none = run(() => {}), sub = run(g => { g.subsidies = { Grain: 2 } })
  assert.ok(wealth(sub) > wealth(none), 'producers were paid'); assert.ok(sub.admin.governments.A.ledger < none.admin.governments.A.ledger + 1e-9, 'out of the Ledger')
  const p1 = run(g => { g.planningPosture = 1 }), p2 = run(g => { g.planningPosture = 1 }); assert.deepEqual(p1, p2)
  for (const c of Object.values(p1.polity.cells)) for (const v of Object.values(c.labour)) assert.ok(Number.isFinite(v) && v >= 0)
})
test('planning tilt of the signal: posture 0 returns the market signal untouched', () => {
  const ctx = { derive: { worldmap: { regionOwner: () => 'a' } }, state: { admin: { governments: { a: { planningPosture: 0 } } } }, scratch: { zs: {} } }, pi = { A: 1, B: 3 }
  assert.deepEqual(planned(ctx, 'n|e|r1', pi, { A: 1, B: 1 }), pi)
})

// ---- what every cell consumed last turn (state.economy.lastConsumption), 2026-12-27
import { buyAlternatives, drawFromZone } from '../src/modules/economics/step.js'
import { readFileSync } from 'node:fs'
import { readPackage } from '../src/data/loaders/readPackage.js'
import { EngineClient } from '../src/client/engineClient.js'
const readJson = async path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url)))
const demo = async turns => { const c = new EngineClient(); await c.init(await readPackage(readJson, 'scenarios/demo'), await readJson('data/ruleset.json')); for (let i = 0; i < turns; i++) await c.endTurn(); return c }
test('consumption: a buyer without cash is short for money, one facing an empty shelf is short of stock', () => {
  const buy = (stock, cash) => { const cells = { a: { cash, purchases: 0 } }, wants = [{ k: 'a', need: 10, ik: 0 }]
    buyAlternatives({ state: { polity: { cells }, economy: { warehouses: { p: { stock } } } } }, { z: ['p'] }, 'z', { any: ['Lumber', 'Coal'] }, wants, g => ({ Lumber: 1, Coal: 2 })[g], null); return wants[0] }
  assert.equal(buy({ Lumber: 100 }, 4).why, 'money'); assert.equal(buy({ Lumber: 100 }, 0).why, 'money'); assert.equal(buy({ Lumber: 6 }, 100).why, 'stock')
  assert.deepEqual(buy({ Lumber: 6, Coal: 3 }, 100).got, { Lumber: 6, Coal: 3 })
})
test('consumption record: every cell has one entry per item, and it reproduces the satisfaction of the tier', async () => {
  const c = await demo(4), items = c.ruleset.consumption, E = c.state.economy.lastConsumption, n = Object.values(items).flat().length
  let seen = 0
  for (const [k, cell] of Object.entries(c.state.polity.cells)) { const rec = E[k]; if (!rec) continue; seen++                                     // a cell formed after the cascade has no record yet
    assert.equal(rec.length, n)
    for (const tier of Object.keys(items)) { const rs = rec.filter(r => r.tier === tier), met = rs.map(r => (r.need ? Math.min(1, (sum(r.got) + r.granted) / r.need) : 1))
      close(met.reduce((a, b) => a + b, 0) / rs.length, cell.satisfaction[tier], `${k} ${tier}`)
      rs.forEach((r, i) => assert.equal(r.why === undefined, met[i] > 1 - 2e-6, `${k} ${tier} ${r.why} ${met[i]}`)) } }
  assert.ok(seen > 0)
})

// ---- where a good comes from and who uses it (client/readoutsGoods.js), 2026-12-27
import { level, netRoutes, sharedTrade } from '../src/client/readoutsGoods.js'
const total = (rows, k = 'qty') => rows.reduce((s, r) => s + r[k], 0), near = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b)), `${m ?? ''} ${a} vs ${b}`)
test('goods queries: before the first turn nothing is claimed; a bad Region list means the whole Empire', async () => {
  const c = await demo(0), q = { country: 'vantiria', good: 'Bread' }, s = await c.query('goodsUsers', q), t = await c.query('tradeRoutes', q), d = await c.query('goodDemand', q)
  assert.equal(s.recorded, false); assert.equal(d.recorded, false); assert.deepEqual([s.makers, s.spenders, t.recorded, t.internal, t.external, t.arrows], [[], [], false, [], [], []]); assert.ok(d.regions.length > 1)
  assert.deepEqual((await c.query('goodDemand', { ...q, regions: ['nowhere'] })).picked, d.regions)
})
test('breakdown: the total adds up, trade is the recorded flow, and the Regions of an Empire add up to it', async () => {
  const c = await demo(4), E = c.state.economy, P = c.state.world.provinces, zoneOwner = z => E.lastTrade.zones[z].owner, all = await c.query('goodsBreakdown', { country: 'vantiria' })
  for (const r of all.rows) near(r.total, r.produced - r.spent + r.internal + r.external, r.id)
  for (const r of all.rows) near(r.stock, sum(Object.entries(E.warehouses).filter(([p]) => P[p].owner === 'vantiria').map(([, w]) => w.stock[r.id] ?? 0)), `${r.id} stock`)
  const own = new Set(Object.keys(E.lastTrade.zones).filter(z => zoneOwner(z) === 'vantiria')); let moved = 0
  for (const row of all.rows) { assert.deepEqual((await c.query('goodsBreakdown', { country: 'vantiria', good: row.id })).rows, [row])
    let inside = 0; for (const [edge, gs] of Object.entries(E.currentFlow)) if (edge.split('~').every(z => own.has(z))) inside += gs[row.id] ?? 0
    near(row.internalMoved, inside, row.id); moved += inside + row.externalMoved }
  assert.ok(moved > 0, 'the demo trades')
  const keys = ['stock', 'produced', 'spent', 'generated', 'taxed'], sums = {}; for (const region of all.regions) for (const r of (await c.query('goodsBreakdown', { country: 'vantiria', regions: [region] })).rows) for (const k of keys) { const m = (sums[r.id] ??= {}); m[k] = (m[k] ?? 0) + r[k] }
  for (const r of all.rows) for (const k of keys) near(sums[r.id]?.[k] ?? 0, r[k], `${r.id} ${k}`)
})
test('who makes and who spends: the rows add up to the breakdown however they are listed, and so does the map', async () => {
  const c = await demo(4), q = { country: 'vantiria' }, all = await c.query('goodsBreakdown', q)
  for (const row of all.rows) { for (const by of ['cell', 'nation', 'estate', 'region']) { const u = await c.query('goodsUsers', { ...q, good: row.id, by }); near(total(u.makers), row.produced, `${row.id} made by ${by}`); near(total(u.spenders), row.spent, `${row.id} spent by ${by}`)
    for (const r of u.spenders) near(r.people + r.workshops + r.armies, r.qty, r.id) }
    near(sum((await c.query('goodsMap', { ...q, good: row.id })).provinces), row.produced - row.spent, `${row.id} map`) }
  const u = await c.query('goodsUsers', q); near(total(u.makers, 'worth'), total(all.rows, 'generated')); for (const r of u.spenders) near(r.people + r.workshops + r.armies, r.worth, r.id)
})
test('routes of the Trade tab: every recorded flow of the Country is there once, with the tariff rates in force and what each side received', async () => {
  const c = await demo(0); for (const [country, rate] of [['vantiria', 0.2], ['kerinia', 0.1]]) await c.submit({ actor: { kind: 'government', country }, type: 'setTariff', params: { rate } })
  let paid = 0, seen = 0
  for (let i = 0; i < 4; i++) { await c.endTurn(); const E = c.state.economy, Z = E.lastTrade.zones, t = await c.query('tradeRoutes', { country: 'vantiria' }), mine = z => Z[z].owner === 'vantiria'
    const flows = Object.entries(E.currentFlow).flatMap(([edge, gs]) => Object.entries(gs).filter(([, x]) => x > 0).map(([good, x]) => ({ good, from: edge.split('~')[0], to: edge.split('~')[1], qty: x }))).filter(f => (mine(f.from) || mine(f.to)) && Z[f.from].owner && Z[f.to].owner)
    near(total(t.internal), total(flows.filter(f => mine(f.from) && mine(f.to)))); near(total(t.external.flatMap(r => [...r.routes, ...(r.back?.routes ?? [])])), total(flows.filter(f => !(mine(f.from) && mine(f.to))))); seen += t.external.length
    for (const r of t.external) { near(r.qty, total(r.routes) + total(r.shared), r.good); assert.ok(r.from !== r.to && [r.from, r.to].includes('vantiria')); near(r.paid, [r, r.back].filter(Boolean).reduce((s, x) => s + x.export.paid + x.import.paid + sum(x.local.to), 0)); assert.ok(r.balance >= 0); near(r.balance, r.exported - r.imported); near(r.imported, r.back?.qty ?? 0)
      if (i > 0 && r.routes.length && !r.shared.length) { near(r.export.rate, r.from === 'vantiria' ? 0.2 : 0.1); near(r.import.rate, r.to === 'vantiria' ? 0.2 : 0.1) } if (r.shared.length && !r.routes.length) near(r.export.rate, r.from === 'vantiria' ? 0.2 : 0.1) }
    const pairs = t.external.map(r => [r.good, ...[r.from, r.to].sort()].join()); assert.equal(new Set(pairs).size, pairs.length, 'each good once per pair of Countries')
    for (const r of t.stock) { near(r.between, total(t.internal.filter(x => x.good === r.id))); near(r.exported - r.imported, t.external.filter(x => x.good === r.id).reduce((s, x) => s + (x.from === 'vantiria' ? 1 : -1) * x.balance, 0)); assert.ok(r.within >= 0 && r.price > 0) }
    const got = Object.entries(E.lastTrade.duties).flatMap(([edge, gs]) => edge.split('~').some(mine) ? Object.values(gs).flatMap(d => [d.export?.paid ?? 0, d.import?.paid ?? 0]) : []).reduce((a, b) => a + b, 0)
      + Object.values(E.lastTrade.shared).flatMap(by => Object.entries(by).filter(([k]) => k.split('~').includes('vantiria')).flatMap(([, gs]) => Object.values(gs))).reduce((a, d) => a + d.export.paid + d.import.paid, 0)
    near(total(t.external.flatMap(r => [r, r.back].filter(Boolean)).map(r => ({ qty: r.export.paid + r.import.paid }))), got); paid += got
    for (const a of t.arrows) assert.ok(a.net.value > 0 && (a.kind === 'zone' || a.zone)) }
  assert.ok(seen > 0 && paid > 0, 'foreign trade paid tariffs')
})
test('the Estate-tariff on a route goes to the cells that hold Local Jurisdiction', async () => {
  const c = await demo(4), T = c.state.economy.lastTrade, [edge, gs] = Object.entries(T.value).find(([e, g]) => e.split('~').every(z => T.zones[z].owner === 'vantiria') && sum(g) > 0), to = edge.split('~')[1]
  const inbound = Object.entries(T.value).filter(([e]) => e.split('~')[1] === to).reduce((s, [, g]) => s + sum(g), 0); T.levies = { [to]: { rate: 0.05, value: inbound, paid: 2, to: { 'a|b|c': 0.5, 'd|e|f': 1.5 } } }
  const rows = (await c.query('tradeRoutes', { country: 'vantiria' })).internal.filter(r => `${r.from}~${r.to}` === edge); assert.equal(rows.length, Object.values(gs).filter(x => x > 0).length)
  for (const r of rows) { near(r.rate, 0.05); near(r.paid, 2 * r.value / inbound); near(total(r.gains, 'paid'), r.paid); assert.equal(r.gains[0].id, 'd|e|f') }
})
test('trade inside a shared zone: those who put in more than they took out supply the others, each in proportion', () => {
  const ctx = { state: { economy: { lastTrade: { supply: { z: { r1: { Grain: 30 }, r2: { Grain: 10 }, r3: { Grain: 5 } } }, used: { z: { r3: { Grain: 25 } } }, drawn: {}, home: { 'n|e|r1': 'z', 'n|e|r2': 'z' } },
    lastConsumption: { 'n|e|r1': [{ got: { Grain: 0 } }], 'n|e|r2': [{ got: { Grain: 0 } }] }, lastMarket: { z: { Grain: { price: 2 } } } } }, derive: { worldmap: { regionOwner: r => ({ r1: 'A', r2: 'B', r3: 'C' })[r] } } }
  assert.deepEqual(sharedTrade(ctx), [{ zone: 'z', good: 'Grain', from: 'A', to: 'C', qty: 15, price: 2 }, { zone: 'z', good: 'Grain', from: 'B', to: 'C', qty: 5, price: 2 }])      // 40 to spare, 20 short
})
test('breakdown: the Wealth taxed is the market tax collected, spread over the goods, plus tariffs', async () => {
  const c = await demo(0), gov = { kind: 'government', country: 'vantiria' }
  await c.submit({ actor: gov, type: 'setTaxLaw', params: { market: 0.2, wealth: 0.01 } }); await c.submit({ actor: gov, type: 'setTariff', params: { rate: 0.2 } })
  let tariffs = 0
  for (let i = 0; i < 4; i++) { await c.endTurn()
    const E = c.state.economy, d = await c.query('goodsBreakdown', { country: 'vantiria' }), own = new Set(d.regions), mine = Object.entries(E.lastIncome).filter(([k]) => own.has(k.split('|')[2])).map(([, v]) => v), paid = sum(Object.values(E.lastTrade.tariffs).flatMap(rs => Object.entries(rs).filter(([r]) => own.has(r)).map(([, gs]) => sum(gs))))
    tariffs += paid; near(total(d.rows, 'taxed'), mine.reduce((s, r) => s + (r.tax.due > 0 ? r.tax.paid * r.tax.market / r.tax.due : 0), 0) + paid); assert.ok(total(d.rows, 'taxed') > 0)
    near(total(d.rows, 'generated'), mine.reduce((s, r) => s + sum(r.sales), 0)) }
  assert.ok(tariffs > 0, 'tariffs were paid and recorded')
})
test('routes: flows both ways between two ends become one route with a balance, by amount for one good and by Wealth for several', () => {
  const flow = (from, to, good, qty, value) => ({ from, to, good, qty, value }), ends = f => [f.from, f.to]
  const [one] = netRoutes([flow('a', 'b', 'Coal', 10, 1), flow('b', 'a', 'Coal', 25, 2)], ends, true)
  assert.deepEqual([one.from, one.to, one.net.qty, one.there.qty, one.back.qty], ['b', 'a', 15, 25, 10])
  const [many, other, ...rest] = netRoutes([flow('b', 'a', 'Coal', 100, 5), flow('a', 'b', 'Wine', 2, 20), flow('c', 'a', 'Coal', 1, 1)], ends, false)
  assert.deepEqual([many.from, many.to, many.net.value, rest.length, other.from], ['a', 'b', 15, 0, 'c']); assert.deepEqual(many.goods, [{ good: 'Coal', qty: -100 }, { good: 'Wine', qty: 2 }])
})
test('army supply drawn from a zone is recorded for the Region it came from', () => {
  const s = makeState(); s.economy.lastTrade = { drawn: {} }; const p = Object.keys(s.world.provinces)[0]; for (const q of Object.keys(s.world.provinces)) s.economy.warehouses[q] = { capacity: null, stock: { Grain: 5 } }
  const ctx = makeCtx(s, ruleset, { modules, registry, start: s }), got = drawFromZone(ctx, p, 'Grain', 3)
  assert.equal(got, 3); assert.deepEqual(Object.values(s.economy.lastTrade.drawn), [{ [s.world.regionSnapshot.assignment[p]]: { Grain: 3 } }])
})
test('supply and use: what workshops make and use up in the record matches the goods that moved', async () => {
  const c = await demo(4), T = c.state.economy.lastTrade, all = (m, g) => Object.values(m).flatMap(rs => Object.values(rs)).reduce((s, gs) => s + (gs[g] ?? 0), 0), goods = c.ruleset.goods; let made = 0
  const expected = {}; for (const [g, d] of Object.entries(goods)) if (d.recipe) { const runs = all(T.supply, g) / d.recipe.outQty; made += runs; for (const i of d.recipe.inputs) if (i.any.length === 1) expected[i.any[0]] = (expected[i.any[0]] ?? 0) + runs * i.qty }
  assert.ok(made > 0); for (const [g, q] of Object.entries(expected)) assert.ok(all(T.used, g) >= q - 1e-6, `${g}: ${all(T.used, g)} used, recipes need ${q}`)
})
test('demand: rows by cell, Nation, Estate and Region hold the same totals, several Regions add up, and the Balance tab agrees', async () => {
  const c = await demo(6), base = { country: 'kerinia', good: 'Bread' }, cell = await c.query('goodDemand', { ...base, by: 'cell' })
  for (const by of ['nation', 'estate', 'region']) { const d = await c.query('goodDemand', { ...base, by }); for (const k of ['need', 'used', 'missing', 'population']) assert.ok(Math.abs(total(d.needs[0].rows, k) - total(cell.needs[0].rows, k)) <= (k === 'population' ? cell.needs[0].rows.length : 1e-6), `${by} ${k}`) }
  const [a, b] = cell.regions, one = async regions => (await c.query('goodDemand', { ...base, regions })).totals.need; near(await one([a, b]), await one([a]) + await one([b]))
  const row = (await c.query('balance', { country: 'kerinia' })).find(g => g.id === 'Garments'), g = await c.query('goodDemand', { country: 'kerinia', good: 'Garments' })       // no alternative to Garments: all of the need is booked on it
  assert.ok(Math.abs(row.demand - (g.totals.need + g.totals.workshops + g.totals.armies)) <= 1, `${row.demand} vs ${g.totals.need}`); assert.equal(row.diff, row.supply - row.sent - row.demand)
  assert.deepEqual([level(0.95, 'subsistence'), level(0.94, 'subsistence'), level(0.49, 'subsistence'), level(0.49, 'luxury')], ['decent', 'short', 'starvation', 'severe shortage'])
})
test('external trade both ways is one row, from the Country that sends more; what stays in a zone is not counted as trade between zones', async () => {
  const c = await demo(4), E = c.state.economy, T = E.lastTrade, owner = z => T.zones[z].owner, mine = Object.keys(T.zones).find(z => owner(z) === 'vantiria'), theirs = Object.keys(T.zones).find(z => owner(z) === 'kerinia')
  T.used = {}; T.drawn = {}; T.supply = { [mine]: {} }; E.lastConsumption = {}; E.currentFlow = { [`${mine}~${theirs}`]: { Grain: 10 }, [`${theirs}~${mine}`]: { Grain: 25 } }; T.value = {}; T.duties = {}; T.levies = {}
  const region = c.state.world.regionSnapshot.assignment[T.zones[mine].provinces.find(p => c.state.world.provinces[p].owner === 'vantiria')]; T.used = { [mine]: { [region]: { Grain: 40 } } }
  const t = await c.query('tradeRoutes', { country: 'vantiria', good: 'Grain' }), r = t.external.filter(x => x.routes.length)
  assert.equal(r.length, 1); assert.deepEqual([r[0].from, r[0].to, r[0].back.routes[0].qty, r[0].routes[0].qty], ['kerinia', 'vantiria', 10, 25])
  const s = t.stock[0], shared = t.external.flatMap(x => [x, x.back].filter(Boolean)).filter(x => x.to === 'vantiria').flatMap(x => x.shared).filter(x => x.zone === mine); near(s.within, Math.max(0, 40 - 25 - total(shared)))
})
test('the Balance tab adds up over several Regions, and unknown Regions mean the whole Empire', async () => {
  const c = await demo(4), q = { country: 'vantiria' }, all = await c.query('balance', q), { regions } = await c.query('goodsBreakdown', q), get = (rows, id) => rows.find(g => g.id === id)?.production ?? 0
  assert.deepEqual(await c.query('balance', { ...q, regions }), all); assert.deepEqual(await c.query('balance', { ...q, regions: ['nowhere'] }), all)
  const [a, b] = regions, both = await c.query('balance', { ...q, regions: [a, b] }), A = await c.query('balance', { ...q, regions: [a] }), B = await c.query('balance', { ...q, regions: [b] })
  for (const g of both) assert.ok(Math.abs(g.production - get(A, g.id) - get(B, g.id)) <= 1, g.id)
})

// ---- subsidies for chosen people (designer 2026-12-29)
import { subsidyRates, meanSubsidy } from '../src/modules/economics/levers.js'
import { lawSubject } from '../src/modules/administration/assembly.js'
import { subsidyEffect } from '../src/client/measureFacts.js'
const people = () => { const keys = ['A|nobles|r1', 'A|peasants|r1', 'A|peasants|r2', 'B|peasants|r2'], types = {}; registerLeverActions({ register: t => { types[t.id] = t } })
  const c = leverCtx({ T: () => 0 }); c.state.polity.cells = Object.fromEntries(keys.map(k => [k, { wealth: 0, population: 10 }])); c.scratch.prod = Object.fromEntries(keys.map(k => [k, { Grain: 10 }])); c.derive.worldmap = { regionOwner: () => 'a' }
  const act = (perUnit, scope) => { const x = { actor: { kind: 'government', country: 'a' }, params: { good: 'Grain', perUnit, ...(scope ? { scope } : {}) } }, v = types.setSubsidy.validate(c, x); if (v.ok) types.setSubsidy.apply(c, x); return v.ok }
  return { c, act, g: c.state.admin.governments.a, rates: () => keys.map(k => subsidyRates(c, 'a')(k, 'Grain')) } }
test('a subsidy for chosen people: the last one set counts, 0 exempts, the whole Country replaces them all', () => {
  const { act, g, rates } = people(), r2 = { kind: 'region', region: 'r2' }, peasants = { kind: 'estate', estate: 'peasants' }
  act(1); act(3, r2); assert.deepEqual(rates(), [1, 1, 3, 3]); act(2, peasants); assert.deepEqual(rates(), [1, 2, 2, 2]); act(0, r2); assert.deepEqual(rates(), [1, 2, 0, 0])
  assert.equal(g.subsidyFor.Grain.length, 2, 'the same people have one entry'); act(5); assert.deepEqual(rates(), [5, 5, 5, 5]); assert.deepEqual(g.subsidyFor, {})
  act(0); act(2, r2); act(0, r2); assert.deepEqual([g.subsidies, g.subsidyFor], [{}, {}]); assert.equal(act(1, { kind: 'region', region: 'far' }), false)
})
test('several ticks stay a filter; only the makers they name are paid and raise the profit', () => {
  const { c, act, rates } = people(), by = { kind: 'group', cells: ['A|peasants|r1'], by: { estate: ['peasants'], nation: ['A'] } }
  act(2, by); assert.deepEqual(rates(), [0, 2, 2, 0]); paySubsidies(c, { a: 1000 }, () => 'a'); assert.deepEqual(Object.values(c.state.polity.cells).map(x => x.wealth), [0, 20, 20, 0]); assert.deepEqual(c.scratch.subsidised.a.Grain, { paid: 40, made: 20 })
  assert.equal(meanSubsidy(c, 'a', 'Grain', [['A|nobles|r1', 3], ['A|peasants|r1', 1]]), 0.5)
  assert.notEqual(lawSubject({ type: 'setSubsidy', params: { good: 'Grain', perUnit: 1 } }), lawSubject({ type: 'setSubsidy', params: { good: 'Grain', perUnit: 1, scope: by } }))
})
test('in the engine: a scope over everyone does what the subsidy for the whole Country does', () => {
  const run = f => { let s = makeState({ labour: 300 }); f(s.admin.governments.A, s); for (let i = 0; i < 3; i++) s = resolveTurn(s, ruleset, [], { modules, registry }).state; const x = structuredClone(s); delete x.admin.governments.A.subsidies; delete x.admin.governments.A.subsidyFor; return x }
  const whole = run(g => { g.subsidies = { Grain: 2 } }), some = run((g, s) => { g.subsidyFor = { Grain: [{ perUnit: 2, scope: { kind: 'group', cells: Object.keys(s.polity.cells) } }] } })
  for (const [k, c] of Object.entries(whole.polity.cells)) close(some.polity.cells[k].wealth, c.wealth); close(some.admin.governments.A.ledger, whole.admin.governments.A.ledger)
})
test('subsidyEffect with other subsidised makers: the price falls by what all are paid; what it takes counts theirs', () => {
  const F = { goods: { Bread: { made: 50, need: { gap: 0.25 } } }, makers: { Bread: { price: 1, normal: 1, cut: 0 } }, cover: { Bread: 0.5 }, want: { Bread: 100 }, others: { Bread: { paid: 50, made: 50 } }, pass: 0.5, least: 0.1, cap: 1000 }
  close(subsidyEffect(F, 'Bread', 0).price, 0.75); const e = subsidyEffect(F, 'Bread', 1); close(e.price, 0.5); assert.equal(e.cost, 50); close(subsidyEffect({ ...F, cap: 50 }, 'Bread', 1).price, 0.75); close(subsidyEffect({ ...F, others: {} }, 'Bread', 1).price, 0.75)
})
