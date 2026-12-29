// The nine laws with effects of their own (polity/lawEffects.js, economics/laws.js): each is compared with the same turn without it.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { EngineClient } from '../src/client/engineClient.js'
import { readPackage } from '../src/data/loaders/readPackage.js'
import { entryFacts, ownCells } from '../src/client/lawBook.js'
import { editOf } from '../src/client/measureEdit.js'
import { parseCellKey } from '../src/kernel/ids.js'
import { skilledPools, openTarget, controlReach, courtReach, lawFactors, closedPools, freedGoods, rightSize, listFault, dutyDelivered, dutyList, skilledGoods, workPools } from '../src/modules/polity/lawEffects.js'
import { workTaken } from '../src/modules/polity/standIn.js'
import { splitImports, exportable, homePrices, sellPrice, noteForeign } from '../src/modules/economics/laws.js'
import { collectTariffs } from '../src/modules/economics/trade.js'
import { acquireUpkeep } from '../src/modules/war/logistics.js'

const readJson = async p => JSON.parse(await fs.readFile(p, 'utf8')), rules = await readJson('data/ruleset.json')
async function demo(turns = 1) { const c = new EngineClient(); await c.init(await readPackage(readJson, 'scenarios/demo'), rules); for (let i = 0; i < turns; i++) await c.endTurn(); return { c, me: c.state.player } }
const EMPIRE = { kind: 'empire' }, sum = a => a.reduce((s, x) => s + x, 0), estate = k => parseCellKey(k).estate
/** Writes laws straight into the State, so a test sees only their effect and not the reaction to the reform. */
function decree(c, me, laws) { const L = c.state.polity.law[me]; for (const [kind, id, value, scope = EMPIRE, more = {}] of laws) (L[kind] ??= {})[id] = [{ scope, value, declaredTurn: 0, seq: 0, ...more }]; c.version = (c.version ?? 0) + 1; c._view = null }
/** The same game with and without the laws, `turns` turns on. */
async function pair(laws, turns = 1, warm = 1) { const a = await demo(warm), b = await demo(warm); decree(b.c, b.me, laws); for (let i = 0; i < turns; i++) { await a.c.endTurn(); await b.c.endTurn() } return { plain: a.c, law: b.c, me: a.me, keys: ownCells(a.c.viewCtx(), a.me).filter(k => b.c.state.polity.cells[k]) } }

test('silence and the ordinary state play the same turn', async () => {
  const { plain, law } = await pair([['rights', 'ForeignTradeAccess', true], ['rights', 'SkilledLabourPermissions', 'all'], ['rights', 'MarriageAutonomy', true], ['rights', 'LegalImmunity', false], ['rights', 'TariffExemption', false], ['duties', 'Corvee', 0], ['duties', 'Hospitality', 0], ['duties', 'LoyaltyOath', false], ['duties', 'SkilledLabourDuty', 0]], 2)
  const seen = c => JSON.stringify(Object.fromEntries(Object.entries(c.state.polity.cells).map(([k, x]) => [k, [x.population, x.wealth, x.labour, x.grievance]]))); assert.equal(seen(law), seen(plain))
})

const base = (c, k) => sum(Object.entries(c.state.economy.lastTrade.cells[k] ?? {}).map(([g, q]) => q * rules.goods[g].baseValue)), sold = (c, keys) => sum(keys.map(k => c.state.polity.cells[k].salesValueBase ?? 0))
test('forced labour: the goods are made as before, the makers earn nothing for them, roads and depots grow, grievance rises', async () => {
  const { plain, law, me, keys } = await pair([['duties', 'Corvee', 1]])
  assert.ok(!keys.some(k => law.viewCtx().derive.polity.right(k, 'LocalJurisdiction') === true)); assert.ok(Math.abs(sum(keys.map(k => base(law, k))) / sum(keys.map(k => base(plain, k))) - 1) < 1e-9)
  assert.ok(sold(law, keys) < 0.98 * sold(plain, keys)); const D = law.state.economy.lastTrade.duty; assert.ok(sum(keys.map(k => D[k]?.unpaid ?? 0)) > 0)
  const mine = Object.keys(law.state.world.provinces).filter(p => law.state.world.provinces[p].owner === me), roads = c => sum(mine.map(p => c.state.economy.tradeInfra[p])), depots = c => sum(mine.map(p => c.state.economy.warehouses[p]?.private ?? 0))
  assert.ok(roads(law) > roads(plain)); assert.ok(depots(law) > depots(plain))
  const ctx = law.viewCtx(), k = keys.find(x => dutyDelivered(ctx, x, 'Corvee') > 0.01); assert.ok(lawFactors(ctx, k, 'fairness')[0].value > 0); assert.ok(sum(keys.map(x => D[x]?.works ?? 0)) > 0)
})

test('unpaid people without savings go hungry for want of money, not of goods', async () => {
  const a = await demo(), b = await demo(); decree(b.c, b.me, [['duties', 'Corvee', 1]]); const keys = ownCells(a.c.viewCtx(), a.me)
  for (const { c } of [a, b]) for (const k of keys) c.state.polity.cells[k].wealth = 0
  await a.c.endTurn(); await b.c.endTurn()
  const lack = (c, why) => sum(keys.flatMap(k => (c.state.economy.lastConsumption[k] ?? []).filter(r => r.tier === 'subsistence' && r.why === why).map(r => r.need - r.granted - sum(Object.values(r.got)))))
  assert.ok(lack(b.c, 'money') > lack(a.c, 'money')); assert.ok(lack(b.c, 'stock') <= lack(a.c, 'stock') + 1e-6)
})

test('forced labour and skilled work take only the pools and goods the law names', async () => {
  const { plain, law, me, keys } = await pair([['duties', 'Corvee', 1, EMPIRE, { pools: ['Mining'] }], ['duties', 'SkilledLabourDuty', 1, EMPIRE, { goods: ['Tools'].filter(g => skilledGoods(rules).includes(g)).concat(skilledGoods(rules).filter(g => rules.goods[g].extractPool === 'Woodcraft')).slice(0, 1) }]]), ctx = law.viewCtx(), [good] = law.state.polity.law[me].duties.SkilledLabourDuty[0].goods
  const inv = c => c.state.admin.governments[me].inventory ?? {}, D = law.state.economy.lastTrade.duty, mined = sum(keys.map(k => sum(Object.entries(law.state.economy.lastTrade.cells[k] ?? {}).filter(([g]) => rules.goods[g].extractPool === 'Mining').map(([g, q]) => q * rules.goods[g].baseValue)))), unpaid = sum(keys.map(k => D[k]?.unpaid ?? 0))
  assert.ok(unpaid > 0 && unpaid <= mined + 1e-6); for (const g of skilledGoods(rules)) if (g !== good) assert.ok((inv(law)[g] ?? 0) <= (inv(plain)[g] ?? 0) + 1e-6, g)
  for (const k of keys) { const p = workTaken(ctx, k).Corvee; assert.ok(p >= 0 && p < 1); assert.deepEqual([...dutyList(ctx, k, 'Corvee')], ['Mining']) }
  const all = rightSize(rules, 'Corvee', 1), one = rightSize(rules, 'Corvee', 1, ['Mining']); assert.ok(one > 0 && one < all)
  assert.equal(listFault(rules, { kind: 'duties', id: 'Corvee', value: 1, pools: ['Mining', 'Agriculture'] }), null); assert.ok(listFault(rules, { kind: 'duties', id: 'Corvee', value: 1, pools: ['Cavalry'] })); assert.ok(listFault(rules, { kind: 'duties', id: 'SkilledLabourDuty', value: 1, goods: ['Grain'] }))
})

test('the window opens a forced labour or skilled work law again with its list', () => {
  const pools = workPools(rules), goods = skilledGoods(rules), of = e => editOf({ type: 'reformRightsDuties', params: { entries: [{ kind: 'duties', scope: EMPIRE, ...e }] } }, { cells: [], raisers: new Set(), forms: {}, goods: Object.keys(rules.goods), trades: skilledPools(rules), labourPools: pools, skilledGoods: goods }).values
  const a = of({ id: 'Corvee', value: 0.5, pools: ['Mining'] }); assert.deepEqual(pools.filter(p => a[`pool.${p}`]), ['Mining']); const b = of({ id: 'SkilledLabourDuty', value: 0.5, goods: [goods[0]] }); assert.deepEqual(goods.filter(g => b[`state.${g}`]), [goods[0]])
})

test('requisitioned goods leave the market: nothing is in the stock and in the stores at once', async () => {
  const a = await demo(), b = await demo(), good = 'Grain'; b.c.state.polity.law[b.me].duties.Requisition = [{ scope: EMPIRE, value: 0.5, goods: [good], declaredTurn: 0, seq: 0 }]; b.c._view = null
  await a.c.endTurn(); await b.c.endTurn(); const inv = c => c.state.admin.governments[a.me].inventory?.[good] ?? 0, zones = c => Object.entries(c.state.economy.lastTrade.zones).filter(([, z]) => z.owner === a.me).map(([z]) => z), onSale = c => sum(zones(c).map(z => c.state.economy.lastMarket[z][good].stock))
  assert.ok(inv(b.c) > inv(a.c) + 1); assert.ok(onSale(b.c) < onSale(a.c))
})

test('forced labour under a local court works for the court: nothing is lost, the holders earn it', async () => {
  const court = ['rights', 'LocalJurisdiction', true, { kind: 'estate', estate: 'nobility' }], work = ['duties', 'Corvee', 1, { kind: 'estate', estate: 'peasants' }], a = await demo(), b = await demo()
  decree(a.c, a.me, [court]); decree(b.c, b.me, [court, work]); await a.c.endTurn(); await b.c.endTurn()
  const keys = ownCells(a.c.viewCtx(), a.me), sales = (c, e) => sum(keys.filter(k => estate(k) === e).map(k => c.state.polity.cells[k].salesValueBase ?? 0))
  assert.ok(sales(b.c, 'nobility') > sales(a.c, 'nobility')); assert.ok(sales(b.c, 'peasants') < sales(a.c, 'peasants')); assert.ok(sum(keys.map(k => b.c.state.economy.lastTrade.duty[k]?.court ?? 0)) > 0)
})

test('a ruined fortress is restored by forced labour', async () => {
  const { c, me } = await demo(), p = Object.keys(c.state.world.provinces).find(x => c.state.world.provinces[x].owner === me), q = c.viewCtx().derive.worldmap.neighbors(p)[0], id = 'test'
  c.state.world.edges[id] = { a: p, b: q, fortress: true, reduced: true, home: p, owner: me }; c.state.ruleset = undefined
  decree(c, me, [['duties', 'Corvee', 1]]); for (let i = 0; i < 6 && c.state.world.edges[id].reduced; i++) await c.endTurn()
  const e = c.state.world.edges[id]; assert.ok(!e.reduced || e.repair > 0)
})

test('skilled work for the state fills the Government\'s stock and leaves the workers less to sell', async () => {
  const { plain, law, me, keys } = await pair([['duties', 'SkilledLabourDuty', 1]]), stock = c => sum(Object.entries(c.state.admin.governments[me].inventory ?? {}).map(([g, q]) => q * rules.goods[g].baseValue)), sales = c => sum(keys.map(k => c.state.polity.cells[k].salesValueBase ?? 0))
  assert.ok(stock(law) > stock(plain)); assert.ok(sales(law) < sales(plain)); const T = law.state.economy
  assert.ok(Math.abs(sum(keys.map(k => T.lastTrade.duty[k]?.state ?? 0)) - sum(keys.map(k => T.lastIncome[k].requisition))) < 1e-6)
})

test('a closed trade gets no workers, and people learn another', async () => {
  const pools = skilledPools(rules), shut = 'Mining'; assert.ok(!pools.includes('Agriculture') && !pools.includes('Cavalry') && pools.includes('Meteomancy/Theurgy'))
  const { plain, law, keys } = await pair([['rights', 'SkilledLabourPermissions', pools.filter(p => p !== shut)]], 2), mined = Object.keys(rules.goods).filter(g => rules.goods[g].extractPool === shut), made = c => sum(keys.flatMap(k => mined.map(g => c.state.economy.lastTrade.cells[k]?.[g] ?? 0)))
  assert.ok(made(plain) > 0); assert.equal(made(law), 0)
  assert.ok(sum(keys.map(k => law.state.polity.cells[k].labour[shut] ?? 0)) < sum(keys.map(k => plain.state.polity.cells[k].labour[shut] ?? 0)))
  assert.deepEqual([...closedPools(law.viewCtx(), keys[0])], [shut]); const t = openTarget({ a: 2, b: 1, c: 1 }, new Set(['c'])); assert.ok(Math.abs(t.a - 8 / 3) < 1e-9 && t.c === 0 && Math.abs(sum(Object.values(t)) - 4) < 1e-9)
})

test('immunity weakens Control and frightens the neighbours; a marriage ban strengthens it; an oath raises willingness and grievances', async () => {
  const { c, me } = await demo(), keys = ownCells(c.viewCtx(), me), noble = keys.find(k => estate(k) === 'nobility'), other = keys.find(k => parseCellKey(k).region === parseCellKey(noble).region && estate(k) !== 'nobility'), at = k => c.viewCtx().derive.polity.compliance(k), before = at(other), big = keys.reduce((a, k) => (at(k).involuntary < at(a).involuntary ? k : a)), was = at(big)
  decree(c, me, [['rights', 'LegalImmunity', true, { kind: 'estate', estate: 'nobility' }]]); let ctx = c.viewCtx(); assert.ok(Math.abs(courtReach(ctx, noble) - 0.7) < 1e-9); assert.equal(courtReach(ctx, other), 1); assert.ok(at(noble).involuntary <= 0.7)
  assert.ok(lawFactors(ctx, noble, 'security')[0].value < 0 && lawFactors(ctx, noble, 'identity_autonomy')[0].value < 0 && lawFactors(ctx, other, 'security')[0].value > 0)
  decree(c, me, [['rights', 'LegalImmunity', false], ['rights', 'MarriageAutonomy', false]]); ctx = c.viewCtx(); assert.ok(Math.abs(controlReach(ctx, other) - 4 / 3) < 1e-9); assert.ok(at(big).involuntary > was.involuntary); assert.ok(lawFactors(ctx, other, 'identity_autonomy')[0].value > 0)
  decree(c, me, [['rights', 'MarriageAutonomy', true], ['duties', 'LoyaltyOath', true]]); assert.ok(Math.abs(at(other).voluntary - Math.min(1, before.voluntary + 0.15)) < 1e-9); assert.equal(at(other).involuntary, before.involuntary)
  const p = await pair([['duties', 'LoyaltyOath', true]]), g = (x, k) => x.state.polity.cells[k].grievance, k = p.keys.find(x => g(p.plain, x).comfort > 0.01 && g(p.plain, x).comfort < 0.8); assert.ok(g(p.law, k).comfort > g(p.plain, k).comfort)
})

test('freed goods pay no import tariff; the others pay no more than before and the rest is lost', () => {
  const run = law => { const cells = { 'n|a|r': { population: 50, wealth: 100 }, 'n|b|r': { population: 50, wealth: 100 } }
    const ctx = { ruleset: rules, T: () => 0, scratch: { tax: {}, borderFlows: [{ from: 'z0', to: 'z', origin: 'Y', destination: 'X', good: 'Bread', value: 40 }] }, _eco: { cells, cellZones: new Map([['n|a|r', 'z'], ['n|b|r', 'z']]) },
      state: { economy: { tariffs: { X: 0.5 } }, polity: { cells, law: { X: { rights: { TariffExemption: law } } } }, countries: { X: {} } }, derive: { worldmap: { regionOwner: () => 'X' }, polity: { right: (k, id) => (id === 'TariffExemption' ? law.some(e => e.value === true && e.scope.estate === k.split('|')[1]) : undefined) } } }
    collectTariffs(ctx); return [cells['n|a|r'].wealth, cells['n|b|r'].wealth, ctx.scratch.tax.X] }
  const e = goods => [{ scope: { kind: 'estate', estate: 'a' }, value: true, declaredTurn: 0, ...(goods ? { goods } : {}) }]
  assert.deepEqual(run([]), [90, 90, 20]); assert.deepEqual(run(e()), [100, 90, 10]); assert.deepEqual(run(e(['Bread'])), [100, 90, 10]); assert.deepEqual(run(e(['Grain'])), [90, 90, 20])
})

test('barred from trade abroad: their goods stay, they gain nothing from exports, and they share only what was made at home', () => {
  const law = new Map([['n|a|r', { barred: true }]]), scratch = { law, abroad: { out: {}, in: {}, share: {}, home: null }, prod: { 'n|a|r': { Bread: 30 }, 'n|b|r': { Bread: 10 } }, price: () => 5 }, cells = { 'n|a|r': { population: 1 }, 'n|b|r': { population: 1 } }
  const ctx = { scratch, state: { polity: { cells } }, derive: { worldmap: { regionOwner: () => 'X' } } }
  assert.equal(exportable(ctx, 'X', 'Bread'), 0.25); assert.equal(exportable(ctx, 'X', 'Grain'), 0.5)
  noteForeign(ctx, 'z', 'y', 'Bread', 4); homePrices(ctx, { zi: new Map([['z', 0], ['y', 1]]), gi: new Map([['Bread', 0]]) }, (z, g, more) => 5 - more / 4); assert.equal(sellPrice(ctx, 'n|a|r', 'Bread', 'z'), 4); assert.equal(sellPrice(ctx, 'n|b|r', 'Bread', 'z'), 5)
  const wants = [{ k: 'n|a|r' }, { k: 'n|b|r' }], fill = splitImports(ctx, 'y', 'Bread', wants, [4, 4], 5, 0); assert.equal(fill(0) * 4, 1); assert.equal(fill(1) * 4, 4); assert.equal(wants[0].why, 'foreign'); assert.ok(Math.abs(scratch.abroad.in.y.Bread) < 1e-9)
  assert.equal(splitImports(ctx, 'z', 'Bread', wants, [4, 4], 5, 0), null)
})

test('a ban on trade abroad plays through whole turns', async () => {
  const { law, plain, keys, me } = await pair([['rights', 'ForeignTradeAccess', false]], 3), out = c => sum(Object.entries(c.state.economy.currentFlow).flatMap(([e, gs]) => { const [a, b] = e.split('~').map(z => c.state.economy.lastTrade.zones[z]?.owner); return a === me && b !== me ? Object.values(gs) : [] }))
  assert.ok(keys.length); assert.ok(out(plain) > 1); assert.equal(out(law), 0); for (const k of keys) assert.ok(law.state.polity.cells[k].wealth >= 0 && law.state.polity.cells[k].cash >= -1e-6)
})

test('hosts feed the army that stands with them, at most 30%, and pay for it', () => {
  const run = v => { const cells = { 'n|a|r': { population: 100, wealth: 1000, salesValueBase: 100, defiance: {} } }, stock = { Bread: 1000 }, drawn = [], pool = 'Shock Infantry', unit = { id: 'u', pool, n: 100, originCell: 'n|a|r', detachment: 'center' }
    for (const g of Object.keys(rules.pools[pool].combat.upkeep)) stock[g] = 1e6
    const ctx = { ruleset: rules, T: k => rules.tuning[k]?.value ?? 1, services: { economics: { draw: (p, g, q) => { drawn.push(q); return q } } }, derive: { worldmap: { regionOwner: () => 'X', regionProvinces: () => ['p'] }, polity: { duty: (k, id, d) => (id === 'Hospitality' ? v : d), right: () => undefined, compliance: () => ({ involuntary: 1 }) } },
      state: { meta: { turn: 1 }, countries: { X: {} }, economy: { warehouses: { p: { stock } }, lastTrade: {} }, world: { provinces: { p: {} }, regionSnapshot: { assignment: { p: 'r' } } }, polity: { cells, law: { X: { duties: { Hospitality: [{ scope: EMPIRE, value: v }] } } } }, war: { units: { u: unit }, armies: {} } } }
    acquireUpkeep(ctx, { owner: 'X', units: ['u'], position: 'p', src: 'p' }, 0.5, { foraging: false }); return { supply: unit.supply, drawn: sum(drawn), wealth: cells['n|a|r'].wealth, mods: cells['n|a|r'].opinionGovMods ?? [] } }
  const none = run(0), all = run(1); assert.ok(Math.abs(none.supply - 0.5) < 1e-9); assert.equal(none.wealth, 1000)
  assert.ok(Math.abs(all.supply - 0.65) < 1e-9); assert.ok(Math.abs(all.drawn / none.drawn - 0.7) < 1e-9); assert.ok(all.wealth < 1000); assert.ok(all.mods[0].value < 0)
})

test('lists in a law are checked, counted, stored and read back by the panel', async () => {
  const { c, me } = await demo(), type = c.registry.get('reformRightsDuties'), actor = { kind: 'government', country: me }, order = e => ({ actor, params: { entries: [{ kind: 'rights', scope: EMPIRE, ...e }] } }), ok = e => type.validate(c.viewCtx(), order(e)).ok
  assert.ok(ok({ id: 'TariffExemption', value: true, goods: ['Bread'] })); assert.ok(ok({ id: 'SkilledLabourPermissions', value: ['Mining'] }))
  assert.ok(!ok({ id: 'TariffExemption', value: true, goods: ['Nothing'] })); assert.ok(!ok({ id: 'TariffExemption', value: true, goods: [] })); assert.ok(!ok({ id: 'Lending', value: true, goods: ['Bread'] })); assert.ok(!ok({ id: 'SkilledLabourPermissions', value: ['Agriculture'] }))
  const n = skilledPools(rules).length; assert.equal(rightSize(rules, 'SkilledLabourPermissions', ['Mining']), 1 / n); assert.equal(rightSize(rules, 'SkilledLabourPermissions', 'all'), 1); assert.equal(listFault(rules, { kind: 'rights', id: 'Lending', value: true }), null)
  const k = ownCells(c.viewCtx(), me)[0], close = type.impact(c.viewCtx(), order({ id: 'SkilledLabourPermissions', value: ['Mining'] }), k); assert.ok(close.cost > 0 && close.relief === 0 && Number.isFinite(close.cost))
  await c.submit({ actor, type: 'reformRightsDuties', params: order({ id: 'TariffExemption', value: true, goods: ['Bread'] }).params, forceThroughControl: true }); await c.endTurn(); assert.deepEqual([...freedGoods(c.viewCtx(), k)], ['Bread'])
  const F = entryFacts(c, { country: me, kind: 'rights', keys: ownCells(c.viewCtx(), me) }); assert.deepEqual(F.tariffGoods.filter(g => g.free).map(g => g.id), ['Bread'])
  const e = editOf({ type: 'reformRightsDuties', params: order({ id: 'TariffExemption', value: true, goods: ['Bread'] }).params }, { cells: [], raisers: new Set(), forms: {}, goods: ['Bread', 'Grain'], trades: [] }); assert.deepEqual(e.values, { 'rights:TariffExemption': 'add', 'free.Bread': true, 'free.Grain': false })
})
