// Debate Screen read side (ui__kb, Debate Screen): client/debateScreen.js on the demo package.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { EngineClient } from '../src/client/engineClient.js'
import { readPackage } from '../src/data/loaders/readPackage.js'
import { debateScreen, draftAnswer } from '../src/client/debateScreen.js'

test('an unknown Question has no screen; the draft is the last queued answer of this debate and Country', () => {
  const o = (id, key, country) => ({ id, type: 'proposeAnswer', actor: { country }, params: { questionKey: key } })
  assert.equal(draftAnswer([o('1', 'q', 'A'), o('2', 'q', 'B'), o('3', 'r', 'A'), o('4', 'q', 'A')], 'q', 'A').id, '4'); assert.equal(draftAnswer([], 'q', 'A'), null)
})

test('every live Question of the demo yields a screen with a header and a Why tree that adds up', async () => {
  const readJson = async p => JSON.parse(await fs.readFile(p, 'utf8')), c = new EngineClient()
  await c.init(await readPackage(readJson, 'scenarios/demo'), await readJson('data/ruleset.json'))
  for (let i = 0; i < 3; i++) await c.endTurn()
  for (const q of c.viewCtx().derive.polity.factionQuestions()) { const d = debateScreen(c, { key: q.key, country: q.country })
    assert.equal(d.header.key, q.key); assert.equal(d.why.reduce((s, r) => s + r.cells.length, 0), q.cells.length); assert.equal(d.vote, null) }
  assert.equal(debateScreen(c, { key: 'none', country: 'A' }), null)
})

// ---- the forecast and the facts beside a measure (2026-12-27)
import { debateGroups, settleVetoes } from '../src/client/debateScreen.js'
import { addressed } from '../src/modules/administration/step.js'
import { forecastTurns, forecastLength, effectOf, sideOf, peopleOf, snapshot, unrest, moodChange, PackageForecast } from '../src/client/packageForecast.js'
import { measureFacts, shortages, wealthNeed, debtsOf } from '../src/client/measureFacts.js'

const gov = { kind: 'government', country: 'vantiria' }
/** The demo with hungry, angry peasants, so that the player's Country has an open debate. */
async function debating() {
  const readJson = async p => JSON.parse(await fs.readFile(p, 'utf8')), c = new EngineClient(), me = gov.country
  await c.init(await readPackage(readJson, 'scenarios/demo'), await readJson('data/ruleset.json'))
  const press = () => { const g = c.state.admin.governments[me]; Object.assign(g, { coordinationSupply: 1000, controlSupply: 1, inventory: { Bread: 5000 } })
    for (const x of Object.values(c.state.polity.cells)) if (x.estate === 'peasants' && c.viewCtx().derive.worldmap.regionOwner(x.region) === me) { x.grievance.subsistence = 0.95; x.wealth = 0; x.opinionGovMods = [{ id: 't', value: -3, decay: { kind: 'exp', rateKey: 'opinion.modDecay' }, turn: 1 }] }
    c.version++; c._view = null }
  await c.endTurn(); await c.endTurn(); press(); await c.endTurn(); press()
  const d = debateScreen(c, { key: debateGroups(c, me)[0].issues[0].key, country: me })
  return { c, me, d, deps: { modules: c.modules, registry: c.registry } } }
const run = (w, acts, turns) => [...forecastTurns({ state: w.c.state, ruleset: w.c.ruleset, orders: w.c.orders, turns, forecast: { country: w.me, keys: w.d.keys, acts } }, w.deps)]
const ACTS = [{ type: 'governmentGrant', params: { good: 'Bread', qty: 4000, scope: { kind: 'empire' } } }, { type: 'grantWealth', params: { scope: { kind: 'estate', estate: 'peasants' }, amount: 500 } }]

const order = (w, state, acts = ACTS) => ({ actor: gov, type: 'proposeAnswer', params: { questionKey: w.d.keys[0], questionKeys: w.d.keys, acts, vetoes: acts.map(() => []), [state]: true } })

test('the prognosis of a package is what then really happens after Accept, turn by turn, and it changes nothing', async () => {
  const w = await debating(), n = 4, before = JSON.stringify(w.c.state), start = w.c.viewCtx(), rows = run(w, ACTS, n); assert.equal(JSON.stringify(w.c.state), before)
  await w.c.submit(order(w, 'accept'))
  for (let i = 0; i < n; i++) { await w.c.endTurn(); const { turn, dropped, mood, cells, people, ...figures } = rows[i], ctx = w.c.viewCtx()
    assert.equal(turn, w.c.state.meta.turn); assert.deepEqual(dropped, []); assert.deepEqual(figures, unrest(ctx, w.me)); assert.deepEqual(mood, moodChange(start, ctx, w.me)); assert.deepEqual(people, peopleOf(ctx, w.me)); assert.deepEqual(cells, i === n - 1 ? snapshot(ctx, w.me) : null) }
})

test('an empty package forecasts an ignored debate: the queued and the stored proposal are left out, the other orders are kept', async () => {
  const w = await debating(), n = 3, none = run(w, [], n), out = { ...order(w, 'accept') }
  await w.c.submit(out); assert.deepEqual(run(w, [], n), none)
  w.c.state.polity.debate[w.d.keys[0]].proposal = { act: ACTS[0], acts: ACTS, turn: 1 }; assert.deepEqual(run(w, [], n), none)
  await w.c.submit({ actor: gov, type: 'governmentGrant', params: { good: 'Bread', qty: 5000, scope: { kind: 'empire' } } }); assert.notDeepEqual(run(w, [], n), none)
})

test('a measure the engine would refuse is named with the reason and the others go on; the page side fills in turn by turn and keeps results', async () => {
  const w = await debating(), bad = { type: 'governmentGrant', params: { good: 'No such good', qty: 1, scope: { kind: 'empire' } } }, rows = run(w, [bad, ...ACTS], 2)
  assert.deepEqual(rows[1].dropped, [{ act: 0, reason: 'unknown good' }]); assert.deepEqual({ ...rows[1], dropped: [] }, run(w, ACTS, 2)[1])
  const f = new PackageForecast(w.c), request = { country: w.me, keys: w.d.keys, acts: [], turns: 2 }, seen = []
  await new Promise(resolve => f.get(request, x => { seen.push(x.rows.length); if (x.done) resolve() }))
  assert.deepEqual(seen, [1, 2]); assert.equal(f.get(request, () => {}).done, true); w.c.version++; assert.equal(f.get(request, () => {}).done, false); f.stop()
  assert.deepEqual([0, 1, 4].map(forecastLength), [2, 2, 5], 'the first turn after the debate ends')
  const both = new PackageForecast(w.c), done = acts => new Promise(resolve => both.get({ ...request, acts }, x => { if (x.done) resolve(x) })), [none, some] = await Promise.all([done([]), done(ACTS)])
  assert.ok(effectOf(none.rows[1].cells, some.rows[1].cells).length, 'the forecast without a decision runs beside the one of the package')
})

test('unrest counts each person once, by the worst form; moodChange tells who rises and who falls', () => {
  const cell = (key, population, grievance, satisfaction) => ({ key, region: 'r', population, grievance, satisfaction }), ctx = cells => ({ ruleset: { needs: { subsistence: {}, fairness: {} } }, state: { polity: { cells, rung: { 'a|subsistence': 1, 'a|fairness': 2, 'b|subsistence': 4 } } },
    derive: { worldmap: { regionOwner: () => 'A' }, polity: { factionQuestions: () => [{ country: 'A', need: 'subsistence', cells: ['a', 'b'] }, { country: 'B', need: 'fairness', cells: ['a'] }] } } })
  const from = ctx({ a: cell('a', 10, { subsistence: 0.5 }, { subsistence: 0.2 }), b: cell('b', 5, { subsistence: 0.5 }, {}) }), to = ctx({ a: cell('a', 10, { subsistence: 0.3 }, { subsistence: 0.6 }), b: cell('b', 5, { subsistence: 0.505, fairness: 0.4 }, { subsistence: 1 }) })
  const u = unrest(to, 'A'); assert.deepEqual(u.factions, [{ need: 'subsistence', groups: 2, people: 15 }]); assert.deepEqual(Object.values(u.forms).map(x => x.people), [0, 10, 5])
  const none = { groups: 0, people: 0 }, a = { groups: 1, people: 10 }
  assert.deepEqual(moodChange(from, to, 'A'), [{ need: 'subsistence', what: 'grievance', up: none, down: a }, { need: 'subsistence', what: 'satisfaction', up: a, down: none }, { need: 'fairness', what: 'grievance', up: { groups: 1, people: 5 }, down: none }])
})

test('Accept: the debates read "addressed" at once and afterwards, leave no unfairness, and the measures run in that End Turn; no majority is asked', async () => {
  const w = await debating(), tiny = [{ type: 'setTariff', params: { good: 'Bread', rate: 0.01 } }], mods = () => Object.values(w.c.state.polity.cells).flatMap(c => (c.fairnessMods ?? []).filter(m => m.source === 'debate')).length, before = mods()
  await w.c.submit(order(w, 'accept', tiny)); await w.c.endTurn()
  const status = async () => (await w.c.query('slate', { country: w.me })).questions.filter(q => w.d.keys.includes(q.key)).map(q => q.status)
  assert.ok(w.d.keys.every(k => w.c.state.polity.debate[k].decided.accepted)); assert.ok((await status()).every(x => x === 'addressed')); assert.equal(w.c.state.economy.goodTariffs[w.me].Bread, 0.01)
  await w.c.endTurn(); assert.ok((await status()).every(x => x === 'addressed')); assert.equal(mods(), before)
})

test('after Accept the calm lasts to the planned end of the debate: no unrest rises before it, as if nothing had been decided, and it rises again afterwards', async () => {
  const w = await debating(), key = w.d.keys[0], P = () => w.c.state.polity, d = () => P().debate[key]; d().duration = 4; const { since } = d()
  const g = () => w.c.state.admin.governments[w.me], q = () => w.c.viewCtx().derive.polity.topics().find(x => x.key === key), calm = () => addressed(w.c.viewCtx(), q(), g())
  await w.c.submit(order(w, 'accept', [{ type: 'setTariff', params: { good: 'Bread', rate: 0.01 } }])); await w.c.endTurn()
  assert.ok(d().decided.accepted); assert.ok(since + 4 > w.c.state.meta.turn + 1, 'decided early')
  while (w.c.state.meta.turn < since + 4) { assert.equal(calm(), true, `turn ${w.c.state.meta.turn}`); assert.ok(!d().expired); const m = { ...P().momentum }, cells = q().cells, was = w.c.state.meta.turn; await w.c.endTurn()
    if (was < since + 4) for (const c of cells) assert.ok((P().momentum[`${c}|${key.split('|')[1]}`] ?? 0) <= (m[`${c}|${key.split('|')[1]}`] ?? 0) + 1e-12, `no rise in turn ${was}`) }
  assert.equal(calm(), false); await w.c.endTurn(); assert.equal(d()?.expired ?? true, true)
  const voted = { ...d(), since: w.c.state.meta.turn, duration: 4, decided: { turn: w.c.state.meta.turn - 1 } }; P().debate[key] = voted; assert.equal(calm(), false, 'an answer adopted by vote ends the calm at once')
})

test('Save draft keeps the measures and decides nothing, whatever the estates think; Discard withdraws them', async () => {
  const w = await debating(), key = w.d.keys[0]; await w.c.submit(order(w, 'draft')); await w.c.endTurn()
  const d = debateScreen(w.c, { key, country: w.me }); assert.equal(d.open, true); assert.deepEqual(d.acts, ACTS); assert.equal(d.accepted, false); assert.equal(w.c.state.polity.debate[key].decided, undefined)
  await w.c.submit(order(w, 'draft', [])); await w.c.endTurn(); assert.equal(w.c.state.polity.debate[key]?.proposal, undefined)
})

test('Accept takes a grant above what the Government holds: the draft names the shortfall over all its measures, and the rest becomes a promise', async () => {
  const w = await debating(), held = w.c.state.admin.governments[w.me].inventory.Bread, grant = qty => ({ type: 'governmentGrant', params: { good: 'Bread', qty, scope: { kind: 'estate', estate: 'peasants' } } }), acts = [grant(held - 1000), grant(301000)]
  await w.c.submit(order(w, 'accept', acts)); assert.deepEqual(debateScreen(w.c, { key: w.d.keys[0], country: w.me }).owed, [null, { unit: 'Bread', amount: 300000 }])
  await w.c.endTurn()      // far more than the market can supply: what is not bought this turn stays owed
  assert.ok(w.c.state.admin.governments[w.me].promises.some(p => p.question === w.d.keys[0] && p.unit === 'Bread'))
})

test('a Veto is settled when a measure is drafted: a vetoed one names its holders and cannot be accepted; a clear one is not asked again when it runs', async () => {
  const w = await debating(), ctx = w.c.ctx(), t = w.c.registry.get('proposeAnswer'), holder = Object.keys(ctx.state.polity.cells).find(k => ctx.derive.worldmap.regionOwner(k.split('|')[2]) === w.me), [nation, estate, region] = holder.split('|')
  const law = s => { (s.polity.law[w.me].rights['Veto.market'] = [{ scope: { kind: 'cell', nation, estate, region }, value: true, declaredTurn: 0 }]) }, act = { type: 'setTaxLaw', params: { scope: { kind: 'empire' }, market: 1, wealth: 1 } }
  w.c.state.polity.law[w.me].rights = { ...w.c.state.polity.law[w.me].rights }; law(w.c.state); w.c.version++; w.c._view = null
  const domain = w.c.registry.get('setTaxLaw').gateDomain(w.c.viewCtx(), act); if (domain !== 'market') w.c.state.polity.law[w.me].rights[`Veto.${domain}`] = w.c.state.polity.law[w.me].rights['Veto.market']; w.c._view = null
  assert.deepEqual(settleVetoes(w.c, w.me, w.d.keys[0], [act]), [[holder]]); assert.deepEqual(settleVetoes(w.c, w.me, w.d.keys[0], [act], { acts: [act], vetoes: [[]] }), [[]], 'the verdict given when it was added stays')
  const o = { id: 'x', ...order(w, 'accept', [act]) }, vetoed = { ...o, params: { ...o.params, vetoes: [[holder]] } }, unasked = { ...o, params: { ...o.params, vetoes: undefined } }
  for (const a of [vetoed, unasked]) assert.match(t.validate(w.c.viewCtx(), a).reasons[0], /^veto by /)
  await w.c.submit(vetoed); assert.deepEqual(debateScreen(w.c, { key: w.d.keys[0], country: w.me }).vetoes, [[holder]]); await w.c.clearOrders()
  await w.c.submit(order(w, 'accept', [act])); const { report } = await w.c.endTurn(); assert.deepEqual(report.refused.filter(x => x.type === 'setTaxLaw' || /\.\d+$/.test(x.id)), [])
  assert.equal(w.c.state.polity.law[w.me].duties.Taxation.at(-1).value.market, 1)
})

test('shortages: what is bought counts, a past grant does not, what is left of it does; a scope that lacks nothing needs nothing', () => {
  const items = { subsistence: [{ any: ['Bread', 'Preserved Food'], perCapita: 0.1 }] }, cell = (population, provision) => ({ population, wealth: 0, provision })
  const ctx = { ruleset: { consumption: items, goods: { Bread: { baseValue: 2 }, 'Preserved Food': { baseValue: 3 } } }, T: () => 0.2, derive: { economics: { cellZone: () => 'z', priceLevel: () => 1 } },
    state: { polity: { cells: { fed: cell(300), poor: cell(100), barred: cell(100), helped: cell(100, { Bread: 4 }) } }, economy: { lastConsumption: {
      fed: [{ tier: 'subsistence', i: 0, need: 30, granted: 0, got: { Bread: 30 } }], poor: [{ tier: 'subsistence', i: 0, need: 10, granted: 0, got: { Bread: 3, 'Preserved Food': 1 }, why: 'money' }],
      barred: [{ tier: 'subsistence', i: 0, need: 10, granted: 0, got: {}, why: 'barred' }], helped: [{ tier: 'subsistence', i: 0, need: 10, granted: 10, got: {} }] } } } }
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} vs ${b}`)
  assert.equal(shortages(ctx, ['fed'])[0].missing, 0); near(shortages(ctx, ['poor'])[0].missing, 6); near(shortages(ctx, ['helped'])[0].missing, 6)
  const both = shortages(ctx, ['fed', 'poor'])[0]; near(both.need, 40); near(both.missing, 6); near(both.toAll, 24)
  assert.equal(wealthNeed(ctx, ['fed']).need, 0); near(wealthNeed(ctx, ['poor']).need, 6 * 2 / 0.2)
  const b = wealthNeed(ctx, ['barred']); assert.equal(b.need, 0); assert.equal(b.blocked[0].why, 'barred')
  delete ctx.state.economy.lastConsumption; assert.equal(shortages(ctx, ['poor'])[0].known, false)
})

test('debts: the total, both sides, and each amount against last turn\'s income; only debtors in the scope count', () => {
  const ctx = { derive: { worldmap: { regionOwner: () => 'A' } }, state: { admin: { governments: {} }, polity: { cells: { 'a|x|r1': { salesValue: 50 }, 'b|x|r1': { salesValue: 10 }, 'c|x|r1': {} } },
    economy: { lastIncome: { 'b|x|r1': { total: 20 } }, obligations: [{ creditor: 'a|x|r1', debtor: 'b|x|r1', principal: 8, arrears: 2 }, { creditor: 'a|x|r1', debtor: 'c|x|r1', principal: 5 }] } } }
  const d = debtsOf(ctx, ['b|x|r1']); assert.equal(d.total, 10); assert.equal(d.arrears, 2); assert.equal(d.creditors[0].ratio, 0.2); assert.equal(d.debtors[0].ratio, 0.5)
  assert.equal(debtsOf(ctx, ['b|x|r1', 'c|x|r1']).debtors[1].ratio, null); assert.equal(debtsOf(ctx, ['a|x|r1']).records, 0)
})

test('grantWealth and forgiveDebts take a scope: exactly its cells are paid or freed', async () => {
  const w = await debating(), ctx = w.c.ctx(), P = ctx.state.polity.cells, scope = { kind: 'estate', estate: 'peasants' }, act = (type, params) => ({ id: 'x', actor: gov, type, params }), keys = Object.keys(P).filter(k => ctx.derive.worldmap.regionOwner(k.split('|')[2]) === w.me)
  const wealth = Object.fromEntries(keys.map(k => [k, P[k].wealth])), g = w.c.registry.get('grantWealth'), a = act('grantWealth', { scope, amount: 100 })
  assert.equal(g.validate(ctx, a).ok, true); g.apply(ctx, a)
  assert.ok(keys.every(k => (P[k].wealth > wealth[k]) === (k.split('|')[1] === 'peasants'))); assert.ok(Math.abs(keys.reduce((s, k) => s + P[k].wealth - wealth[k], 0) - 100) < 1e-6)
  const [p, n] = [keys.find(k => k.includes('|peasants|')), keys.find(k => !k.includes('|peasants|'))]; ctx.state.economy.obligations = [{ creditor: n, debtor: p, principal: 5, arrears: 0 }, { creditor: p, debtor: n, principal: 5, arrears: 0 }]
  w.c.registry.get('forgiveDebts').apply(ctx, act('forgiveDebts', { scope })); assert.deepEqual(ctx.state.economy.obligations.map(o => o.debtor), [n])
  assert.ok(measureFacts(w.c, { country: w.me, id: 'rights', keys }).now['rights:Petition'])
})

test('an empty package withdraws a stored proposal', async () => {
  const w = await debating(), key = w.d.keys[0], t = w.c.registry.get('proposeAnswer'), ctx = w.c.ctx(), a = { id: 'x', actor: gov, type: 'proposeAnswer', params: { questionKey: key, acts: [] } }
  ctx.state.polity.debate[key].proposal = { act: ACTS[0], acts: ACTS, turn: 1 }
  assert.equal(t.validate(ctx, a).ok, true); t.apply(ctx, a); assert.equal(ctx.state.polity.debate[key].proposal, undefined)
  assert.equal(t.validate(ctx, { ...a, params: { questionKey: key } }).ok, false)
})

// ---- the approval map, the number hints (2026-12-27)
import { goodsFacts, borderFacts } from '../src/client/measureFacts.js'
import { formHints } from '../src/client/formHints.js'

test('the approval map scores every Region of the Country from -1 to 1: gifts please, a tax that takes everything angers', async () => {
  const w = await debating(), key = w.d.keys[0], all = { kind: 'empire' }, view = async acts => { await w.c.submit(order(w, 'draft', acts)); const v = debateScreen(w.c, { key, country: w.me }).vote.regions; await w.c.clearOrders(); return Object.values(v) }
  const gift = await view([{ type: 'grantWealth', params: { scope: all, amount: 500 } }]), tax = await view([{ type: 'setTaxLaw', params: { scope: all, market: 1, wealth: 1 } }])
  for (const list of [gift, tax]) { assert.ok(list.length > 1); for (const r of list) { assert.ok(r.score >= -1 && r.score <= 1); assert.ok(r.forIt + r.against <= r.population + 1e-6) } }
  assert.ok(gift.every(r => r.score > 0)); assert.ok(gift.some(r => r.score === 1)); assert.ok(tax.every(r => r.score < 0)); assert.ok(tax.some(r => r.score === -1))
})

test('goodsFacts: who gets half of what they need for lack of money could buy it all at half the price; a sold-out market has no such price', () => {
  const cells = { a: { population: 100 }, b: { population: 100 } }, ctx = why => ({ ruleset: { goods: { Bread: { baseValue: 2 }, Toy: { baseValue: 1 } }, consumption: { subsistence: [{ any: ['Bread'], perCapita: 0.1 }] } }, derive: { economics: { cellZone: k => `z${k}`, priceLevel: () => 1 } },
    state: { polity: { cells }, economy: { lastMarket: { za: { Bread: { price: 4 } }, zb: { Bread: { price: 6 } } }, lastTrade: { cells: { a: { Bread: 7 } } }, lastConsumption: { a: [{ tier: 'subsistence', i: 0, need: 10, granted: 0, got: { Bread: 5 }, why }], b: [{ tier: 'subsistence', i: 0, need: 10, granted: 0, got: { Bread: 10 } }] } } } })
  const f = goodsFacts(ctx('money'), ['a', 'b']).Bread; assert.deepEqual(f.price, { min: 4, max: 6 }); assert.equal(f.made, 7); assert.equal(f.need.missing, 5); assert.equal(f.need.need, 20); assert.equal(f.need.fair, 2); assert.equal(f.need.gap, 2)
  const s = goodsFacts(ctx('stock'), ['a']).Bread.need; assert.equal(s.soldOut, 5); assert.equal(s.fair, null); assert.equal(goodsFacts(ctx('money'), ['a']).Toy.need, null)
})

test('borderFacts counts only what crosses the border of the Country', () => {
  const zones = { x: { owner: 'A', provinces: [] }, y: { owner: 'A', provinces: [] }, z: { owner: 'B', provinces: [] } }
  assert.deepEqual(borderFacts({ state: { world: { provinces: {} }, economy: { lastTrade: { zones, value: { 'x~z': { Coal: 6 }, 'z~y': { Coal: 1 } } }, currentFlow: { 'x~z': { Coal: 3 }, 'z~y': { Coal: 2 }, 'x~y': { Coal: 9 } } } } }, 'A'), { Coal: { in: { qty: 2, value: 1 }, out: { qty: 3, value: 6 } } })
  assert.equal(borderFacts({ state: { world: { provinces: {} }, economy: {} } }, 'A'), null)
})

test('form hints follow the values, name what is missing, and change nothing', async () => {
  const w = await debating(), P = w.c.state.world.provinces, province = Object.keys(P).find(p => P[p].owner === w.me && P[p].population > 0), before = JSON.stringify(w.c.state)
  const say = (type, values) => formHints(w.c, { country: w.me, type, values, scope: { kind: 'empire' } }), text = l => l.map(x => x.text).join(' ')
  assert.match(text(say('mint', { metal: 10, fineness: 0.5 })), /gained by mixing/); assert.ok(say('mint', { metal: 1e9, fineness: 1 }).some(x => x.tone === 'bad'))
  assert.notEqual(text(say('governmentBuy', { good: 'Bread', qty: 10, province })), text(say('governmentBuy', { good: 'Bread', qty: 500, province }))); assert.deepEqual(say('governmentBuy', { good: 'Bread', qty: 10, province: '' }), [])
  assert.match(text(say('setBorderPolicy', { openness: 0.5 })), /100% today, 50% after/); assert.match(text(say('persuade', { questionKey: w.d.keys[0], amount: 0.5 })), /Costs/); assert.deepEqual(say('declareWar', {}), [])
  for (const [type, values] of [['buildWarehouse', { province, amount: 100 }], ['constructTradeInfra', { province, levels: 5 }], ['borrow', { amount: 50 }], ['directResettlement', { province, share: 0.1 }]]) assert.ok(say(type, values).length, type)
  assert.equal(JSON.stringify(w.c.state), before)
})

import { makersFacts } from '../src/client/measureFacts.js'
test('makersFacts: the price the makers got and the normal one, weighted by what each made', () => {
  const T = { 'scar.max': 10, 'scar.min': 0.1, 'scar.eps': 0, 'scar.elasticity': 1 }, ctx = { T: k => T[k], ruleset: { goods: { Bread: {}, Toy: {} } }, derive: { economics: { cellZone: k => `z${k}` } },
    state: { economy: { lastMarket: { za: { Bread: { stock: 20, demand: 10, price: 1 } }, zb: { Bread: { stock: 10, demand: 10, price: 2 } } }, lastTrade: { cells: { a: { Bread: 30 }, b: { Bread: 10 } } } } } }
  assert.deepEqual(makersFacts(ctx, ['a', 'b']), { Bread: { price: 1.25, normal: 2, cut: 0 }, Toy: null }); assert.equal(makersFacts({ ...ctx, state: { economy: {} } }, ['a']).Bread, null)
})

// ---- round 4 (2026-12-27): what the measures change, changing a measure in the package
import { editOf, targetScope } from '../src/client/measureEdit.js'
import { FORMS } from '../src/ui/forms.js'
import { subsidyEffect } from '../src/client/measureFacts.js'
globalThis.location ??= { search: '' }                       // the views read the address when they load
await import('../src/ui/app.js')
const { PANELS } = await import('../src/ui/views/measures.js')

test('effectOf: only what differs from no decision, with who is better and who is worse off', () => {
  const c = (population, g, opinion, wealth) => ({ population, grievance: { comfort: g }, satisfaction: { comfort: 0.5 }, opinion, wealth }), base = { a: c(10, 0.5, 0, 100), b: c(30, 0.5, 0, 100) }
  assert.deepEqual(effectOf(base, base), [])
  assert.deepEqual(effectOf(base, { a: c(10, 0.4, 0, 100), b: c(30, 0.5, 0.2, 50), gone: c(1, 1, 1, 1) }).map(x => [x.need, x.what, x.up.people, x.down.people, Math.round(x.by * 100) / 100]), [['comfort', 'grievance', 0, 10, -0.1], [undefined, 'opinion', 30, 0, 0.2], [undefined, 'wealth', 0, 30, -0.5]])
})

test('a measure opens with the values it was made with, and unchanged values make the same measure', () => {
  const cells = ['A|peasants|r1', 'A|merchants|r1', 'B|peasants|r1', 'A|peasants|r2', 'B|peasants|r2'].map(key => { const [nation, estate, region] = key.split('|'); return { key, nation, estate, region } }), raisers = new Set(['A|merchants|r1', 'B|peasants|r2'])
  const goods = ['Bread', 'Salt'], facts = { market: { min: 0, max: 0 }, wealth: { min: 0, max: 0 }, now: {}, records: 1 }, rules = { rights: ['MovementAutonomy', 'CouncilNational', 'Veto.war'], duties: ['Levy', 'Requisition', 'LoyaltyOath'], defs: { duties: { LoyaltyOath: { valueType: 'bool' } } }, goods, trades: [], labourPools: [], skilledGoods: [] }
  const again = act => { const e = editOf(act, { cells, raisers, forms: FORMS, goods }); if (e.form) return { type: e.form, params: FORMS[e.form].build(e.values, { scope: act.params.scope }).params }
    const P = { goods, facts, rules, scope: targetScope(cells, e.pick, e.raisers ? raisers : null, e.fixed).scope }, [made] = PANELS[e.panel].acts(P, e.values); return made }
  const scopes = [{ kind: 'empire' }, { kind: 'estateRegion', estate: 'peasants', region: 'r2' }, { kind: 'group', cells: ['A|peasants|r1', 'B|peasants|r1', 'A|peasants|r2', 'B|peasants|r2'].filter(k => !k.startsWith('A|peasants|r1')) }, { kind: 'group', cells: [...raisers] }]
  for (const scope of scopes) for (const act of [{ type: 'governmentGrant', params: { good: 'Bread', qty: 120, scope, turns: 4, order: { qty: 50, turns: 2 } } }, { type: 'governmentGrant', params: { good: 'Salt', qty: 1.5, scope, order: { turns: 3 } } }, { type: 'governmentGrant', params: { good: 'Salt', qty: 2, scope, turns: 3, order: false } }, { type: 'setTaxLaw', params: { scope, market: 0.07, wealth: 0.005 } },
    { type: 'reformRightsDuties', params: { entries: [{ kind: 'duties', id: 'Requisition', scope, value: 0.15, goods: ['Salt'] }] } }, { type: 'reformRightsDuties', params: { entries: [{ kind: 'duties', id: 'Requisition', scope, value: 0.15, goods: ['Salt'] }, { kind: 'duties', id: 'Requisition', scope, value: 0.4, goods: ['Bread'] }] } }, { type: 'reformRightsDuties', params: { entries: [{ kind: 'duties', id: 'LoyaltyOath', scope, value: true }] } }, { type: 'grantWealth', params: { scope, amount: 33 } }, { type: 'forgiveDebts', params: { scope } }, { type: 'reformRightsDuties', params: { entries: [{ kind: 'rights', id: 'MovementAutonomy', scope, value: false }] } }]) assert.deepEqual(again(act), act)
  for (const act of [{ type: 'setTariff', params: { good: 'Bread', rate: 0.29 } }, { type: 'setSubsidy', params: { good: 'Salt', perUnit: 0.013 } }, { type: 'setSubsidy', params: { good: 'Salt', perUnit: 0.013, scope: { kind: 'region', region: 'r1' } } }, { type: 'mint', params: { metal: 5, fineness: 0.8 } }, { type: 'setTitularNations', params: { nations: ['A', 'B'] } }]) assert.deepEqual(again(act), act)
  assert.equal(editOf({ type: 'proposeTreaty', params: { to: 'x' } }, { cells, raisers, forms: FORMS }), null)
  assert.equal(editOf({ type: 'grantWealth', params: { region: 'r1', amount: 5 } }, { cells, raisers, forms: FORMS }), null)
})

test('subsidyEffect: half goes to the buyers, as far as the makers cover the market; what it takes until people can pay', () => {
  const F = { goods: { Bread: { made: 100, need: { gap: 0.25 } } }, makers: { Bread: { price: 1, normal: 1, cut: 0 } }, cover: { Bread: 1 }, pass: 0.5, least: 0.1, cap: 1000 }, e = subsidyEffect(F, 'Bread', 1)
  assert.deepEqual([e.price, e.makers, e.cost, e.feeds], [0.5, 1.5, 100, 0.5]); assert.equal(subsidyEffect({ ...F, cap: 50 }, 'Bread', 1).price, 0.75); assert.equal(subsidyEffect({ ...F, cover: { Bread: 0.5 } }, 'Bread', 1).price, 0.75)
})

// ---- round 5 (2026-12-27): the prognosis in people, demobilization as a demand
import { demobWish } from '../src/client/debateScreen.js'
import { fieldablePools } from '../src/modules/war/pools.js'
import { DEMOB, threatsTo, demobClaims, levyMen } from '../src/modules/polity/demobilize.js'

test('peopleOf: everyone is satisfied, not satisfied or not complying, and only those who do not comply act', () => {
  const cell = (key, population, grievance) => ({ key, region: key.split('|')[2], population, grievance }), cells = Object.fromEntries([cell('A|p|r', 10, { x: 0.05 }), cell('A|q|r', 20, { x: 0.3 }), cell('B|p|r', 40, { x: 0.9 }), cell('B|q|r', 5, { x: 0.9, y: 0.9 })].map(c => [c.key, c]))
  const ctx = { ruleset: { needs: { x: {}, y: {} } }, state: { polity: { cells, rung: { 'A|q|r|x': 2, 'B|q|r|x': 1, 'B|q|r|y': 4 } } }, derive: { worldmap: { regionOwner: () => 'V' }, polity: { questions: () => [['B|p|r', 'x'], ['B|q|r', 'x'], ['B|q|r', 'y']].map(([cell, need]) => ({ key: `${cell}|${need}`, cell, need })) } } }
  const p = peopleOf(ctx, 'V'); assert.deepEqual([p.satisfied.people, p.unsatisfied.people, p.defiant.people], [10, 20, 45]); assert.deepEqual(Object.values(p.acts).map(a => a.people), [40, 0, 0, 5]); assert.deepEqual(p.defiant.by, { 'B p': 40, 'B q': 5 })
})

test('sideOf: grievances decide who is better off, then opinion, then wealth', () => {
  const c = (g, opinion = 0, wealth = 100) => ({ population: 10, grievance: { x: g }, satisfaction: {}, opinion, wealth }), base = { a: c(0.5), b: c(0.5), d: c(0.5), e: c(0.5) }
  const r = sideOf(base, { a: c(0.4, -1), b: c(0.5, 0.2, 0), d: c(0.5, 0, 50), e: c(0.5) }); assert.deepEqual([r.better.people, r.worse.people], [20, 10])
})

test('demobilization: a Request in peace without a threat, a wanted measure while the army weighs on people in need, and it ends when the levy is home', async () => {
  const w = await debating(), S = w.c.state, me = w.me, fresh = () => { w.c.version++; w.c._view = null; return w.c.viewCtx() }
  const home = Object.values(S.polity.cells).filter(c => c.estate === 'peasants' && w.c.viewCtx().derive.worldmap.regionOwner(c.region) === me).sort((a, b) => b.population - a.population)[0], n = Math.ceil(home.population * 0.1), pool = fieldablePools(w.c.viewCtx())[0]
  S.war.wars = []; S.diplomacy.cbs = []; S.diplomacy.leverage = {}; for (const c in S.countries) if (c !== me) S.countries[c].titularNations = []      // settlers may give a neighbour a claim to its kin
  home.labour[pool] = 2 * n; home.labourCommitted[pool] = n
  const at = w.c.viewCtx().derive.worldmap.regionProvinces(home.region)[0], u = S.war.units.t1 = { id: 't1', army: 'ta', originCell: home.key, pool, n, mustered: n, armorInvested: 0, kind: 'levy', cohesion: 0.7, supply: 1, wounded: [] }, units = [u]
  S.war.armies.ta = { id: 'ta', owner: me, units: ['t1'], position: at, prev: at, destination: null, path: [], tactic: 'balanced', stance: 'hold', traits: [] }
  let ctx = fresh(); assert.deepEqual(threatsTo(ctx, me), []); assert.ok(levyMen(ctx)[me][u.originCell] >= u.n); assert.ok(demobClaims(ctx).some(q => q.cell === u.originCell))
  const ask = ctx.derive.polity.requests().find(q => q.key === `${me}|${DEMOB}|request`); assert.equal(ask.tier, 'request'); const wish = demobWish(ctx, ask, me); assert.equal(wish.act.type, 'demobilize'); assert.ok(wish.why.own >= u.n)
  assert.ok(ctx.registry.get('demobilize').impact(ctx, { actor: gov, ...wish.act }, u.originCell).relief > 0)
  const hungry = { country: me, need: 'subsistence', cells: [u.originCell] }; S.war.wars.push({ id: 'w', a: me, b: Object.keys(S.countries).find(c => c !== me), ended: false }); ctx = fresh()
  assert.equal(threatsTo(ctx, me)[0].why, 'war'); assert.equal(demobClaims(ctx).length, 0, 'at war nobody asks for it out of the blue'); assert.equal(demobWish(ctx, hungry, me).why.threats.length, 1); assert.equal(demobWish(ctx, { ...hungry, need: 'purpose_meaning' }, me), null)
  S.war.wars = []; await w.c.submit({ actor: gov, type: 'demobilize', params: { scope: { kind: 'group', cells: [...new Set(units.map(x => x.originCell))] } } }); await w.c.endTurn(); assert.equal(levyMen(w.c.viewCtx())[me], undefined)
})

// ---- round 15 (2026-12-29)
test('gains and burdens are one balance per cell: nobody stands in both lists', async () => {
  const w = await debating(), key = w.d.keys[0], all = { kind: 'empire' }, law = (kind, id, value) => ({ type: 'reformRightsDuties', params: { entries: [{ kind, id, scope: all, value }] } })
  const view = async acts => { await w.c.submit(order(w, 'draft', acts)); const v = debateScreen(w.c, { key, country: w.me }).vote; await w.c.clearOrders(); return v }
  const sizes = e => Object.fromEntries([...e.gain.map(x => [x.cell, x.size]), ...e.pay.map(x => [x.cell, -x.size])])
  const give = law('rights', 'LocalJurisdiction', true), take = law('duties', 'Corvee', 0.9), [g, t, both] = [await view([give]), await view([take]), await view([give, take])]
  assert.ok(g.effects.gain.length && t.effects.pay.length)
  const [G, T, B] = [g, t, both].map(v => sizes(v.effects)); for (const k of new Set([...Object.keys(G), ...Object.keys(T)])) assert.ok(Math.abs((B[k] ?? 0) - (G[k] ?? 0) - (T[k] ?? 0)) < 0.021, k)
  const gains = new Set(both.effects.gain.map(x => x.cell)); assert.ok(both.effects.pay.every(x => !gains.has(x.cell))); assert.ok([...both.effects.gain, ...both.effects.pay].every(x => x.size > 0))
  assert.equal(both.entries[0].gain, g.effects.gain.length)
})
test('the map of the Regions is there without measures, and says nothing about approval then', async () => {
  const w = await debating(), key = w.d.keys[0], v = debateScreen(w.c, { key, country: w.me }); assert.equal(v.acts.length, 0); assert.equal(v.vote, null)
  assert.ok(Object.keys(v.regions).length > 1); for (const r of Object.values(v.regions)) { assert.equal(r.score, null); assert.ok(r.population > 0) }
})

// ---- round 22: a tax law may leave one rate as it is; Accept and speed up
import { parseCellKey } from '../src/kernel/ids.js'
const rateOf = (ctx, k) => ctx.derive.polity.duty(k, 'Taxation'), taxLaw = params => ({ actor: gov, type: 'setTaxLaw', params })
test('a tax law with one rate leaves the other exactly as it is, also where groups pay different rates', async () => {
  const w = await debating(), ctx = w.c.viewCtx(), P = ctx.state.polity, mine = Object.keys(P.cells).filter(k => ctx.derive.worldmap.regionOwner(parseCellKey(k).region) === w.me), other = mine.find(k => parseCellKey(k).estate === 'peasants'), noble = mine.find(k => parseCellKey(k).estate !== 'peasants'), estate = { kind: 'estate', estate: parseCellKey(noble).estate }, empire = { kind: 'empire' }
  const law = P.law[w.me], t = w.c.registry.get('setTaxLaw'), say = params => { t.apply(ctx, taxLaw(params)); ctx.bump() }
  law.duties.Taxation = [{ scope: empire, value: { market: 0.1, wealth: 0.02 }, declaredTurn: 0 }, { scope: estate, value: { market: 0.3, wealth: 0.04 }, declaredTurn: 0 }]; ctx.bump()
  assert.deepEqual([rateOf(ctx, noble), rateOf(ctx, other)], [{ market: 0.3, wealth: 0.04 }, { market: 0.1, wealth: 0.02 }])
  const everyone = { kind: 'group', cells: [...mine].sort() }, act = { scope: everyone, market: 0.2 }
  assert.ok(t.impact(ctx, taxLaw(act), noble).relief > 0 || !(P.cells[noble].salesValue > 0)); say(act)
  assert.deepEqual([rateOf(ctx, noble), rateOf(ctx, other)], [{ market: 0.2, wealth: 0.04 }, { market: 0.2, wealth: 0.02 }], 'only the market rate moves')
  say({ scope: everyone, wealth: 0.01 }); assert.deepEqual(rateOf(ctx, noble), { market: 0.2, wealth: 0.01 }, 'the market rate of the same people is kept')
  say({ scope: everyone, market: 0, wealth: 0 }); assert.deepEqual(rateOf(ctx, noble), { market: 0, wealth: 0 }); assert.equal(law.duties.Taxation.filter(e => e.scope.kind === 'group').length, 1, 'a law on both rates replaces both')
  const check = p => t.validate(ctx, taxLaw(p)).ok; assert.deepEqual([check({ market: 0.1 }), check({ wealth: 0.1 }), check({}), check({ market: 'x', wealth: 0 })], [true, true, false, false])
})
test('the Taxes window sends only the rates that were set, and Edit opens it with the other one untouched', () => {
  const facts = { market: { min: 0.1, max: 0.3 }, wealth: { min: 0, max: 0.02 } }, scope = { kind: 'empire' }, acts = V => PANELS.taxes.acts({ facts, scope }, V)
  assert.deepEqual(acts({}), []); assert.deepEqual(acts({ 'tax.wealth': '5' }), [{ type: 'setTaxLaw', params: { scope, wealth: 0.05 } }]); assert.deepEqual(acts({ 'tax.market': '0', 'tax.wealth': '5' })[0].params, { scope, market: 0, wealth: 0.05 })
  assert.deepEqual(editOf({ type: 'setTaxLaw', params: { scope, wealth: 0.05 } }, { cells: [], raisers: new Set(), forms: {}, goods: [], trades: [], labourPools: [], skilledGoods: [] }).values, { 'tax.wealth': '5' })
})
test('Accept and speed up ends the debate and its calm with this turn; demands not met cost the grievance, 10% more per skipped turn', async () => {
  const play = async (acts, more) => { const w = await debating(), key = w.d.keys[0], d = () => w.c.state.polity.debate[key]; d().duration = 5; const s = debateScreen(w.c, { key, country: w.me }), turns = d().since + 5 - w.c.state.meta.turn - 1, cells = s.issues[0].header.raisers
    const o = order(w, 'accept', acts); Object.assign(o.params, more); await w.c.submit(o); const seen = debateScreen(w.c, { key, country: w.me }); const { report } = await w.c.endTurn(); assert.deepEqual(report.rejected, [])
    const q = w.c.viewCtx().derive.polity.topics().find(x => x.key === key), hit = cells.map(k => (w.c.state.polity.cells[k]?.fairnessMods ?? []).find(m => m.id === `debate.${key}`)?.value ?? 0)
    return { w, key, d, seen, turns, hit, calm: !!q && addressed(w.c.viewCtx(), q, w.c.state.admin.governments[w.me]) } }
  const far = [{ type: 'setTariff', params: { good: 'Bread', rate: 0.9 } }], T = 0.05
  const slow = await play(far, {}); assert.equal(slow.calm, true); assert.ok(slow.hit.every(x => x === 0)); assert.equal(slow.seen.speed, false)
  const fast = await play(far, { speed: true }); assert.equal(fast.seen.speed, true); assert.ok(fast.turns > 1); assert.equal(fast.seen.haste.turns, fast.turns); assert.ok(fast.seen.haste.groups > 0)
  assert.equal(fast.calm, false); assert.equal(fast.d().decided.speed, true)
  const { ruleset } = fast.w.c, decay = 1 - ruleset.tuning['opinion.modDecay'].value, base = ruleset.tuning['debate.expiryGrievance'].value, most = Math.max(...fast.hit)
  assert.ok(fast.hit.every(x => x > 0)); const mults = [1, ruleset.tuning['petition.expiryMult'].value].map(m => base * m * (1 + 0.1 * fast.turns)); assert.ok(mults.some(v => Math.abs(most - v) < 1e-9 || Math.abs(most - v * decay) < 1e-9), `${most} of ${mults}`)
  await fast.w.c.endTurn(); assert.equal(fast.d()?.expired ?? true, true, 'over at once, and it can be raised again sooner')
  const good = await play(ACTS, { speed: true }); assert.equal(good.seen.issues[0].addressed, true); assert.equal(good.seen.haste.groups, 0); assert.ok(good.hit.every(x => x === 0), 'demands met: no grievance'); assert.equal(good.calm, false)
  const last = await debating(), D = last.c.state.polity.debate[last.d.keys[0]]; D.duration = last.c.state.meta.turn + 1 - D.since; last.c.version++; last.c._view = null; assert.equal(debateScreen(last.c, { key: last.d.keys[0], country: last.me }).haste, null, 'nothing to skip in the last turn')
})

// ---- round 16 (2026-12-29)
import { widest } from '../src/client/debateScreen.js'
/** What the screen queues: the working draft `acts`, with the package as it was last saved with the button. */
const savedAs = (w, saved, acts = saved, vetoes = saved.map(() => [])) => { const o = order(w, 'draft', acts); return { ...o, params: { ...o.params, saved: { acts: saved, vetoes } } } }
const BREAD = { type: 'setTariff', params: { good: 'Bread', rate: 0.01 } }
test('a saved draft is accepted by itself in the last turn of its debate, not before', async () => {
  const w = await debating(), key = w.d.keys[0], P = () => w.c.state.polity.debate[key], end = P().since + P().duration
  await w.c.submit(savedAs(w, [BREAD])); let last
  while (w.c.state.meta.turn < end) { assert.equal(P().decided, undefined, `turn ${w.c.state.meta.turn}`); last = await w.c.endTurn() }
  assert.ok(P().decided.accepted); assert.equal(P().decided.turn, end - 1); assert.equal(w.c.state.economy.goodTariffs[w.me].Bread, 0.01)
  assert.ok(last.report.orders.some(o => o.type === 'proposeAnswer' && o.params.due)); assert.ok(last.report.orders.some(o => o.type === 'setTariff'))
})
test('a draft saved in the very last turn counts; one under a Veto does not, and the report says why', async () => {
  for (const vetoes of [[[]], [['a|b|c']]]) { const w = await debating(), key = w.d.keys[0], P = () => w.c.state.polity.debate[key], end = P().since + P().duration
    while (w.c.state.meta.turn < end - 1) await w.c.endTurn()
    await w.c.submit(savedAs(w, [BREAD], [BREAD], vetoes)); const { report } = await w.c.endTurn()
    assert.equal(!!P().decided?.accepted, !vetoes[0].length); assert.equal(report.rejected.some(r => r.type === 'proposeAnswer' && /veto by/.test(r.reasons.join())), !!vetoes[0].length) }
})
test('an empty package is no draft: the debate runs out undecided', async () => {
  const w = await debating(), key = w.d.keys[0], end = w.c.state.polity.debate[key].since + w.c.state.polity.debate[key].duration
  while (w.c.state.meta.turn < end) await w.c.endTurn(); assert.equal(w.c.state.polity.debate[key]?.decided, undefined)
})
test('of demands of the same type only the more general one stays, taxes excepted; people who do not overlap keep both', async () => {
  const w = await debating(), ctx = w.c.viewCtx(), all = { kind: 'empire' }, cells = w.d.issues[0].header.raisers, region = k => k.split('|')[2], [a] = cells, b = cells.find(k => region(k) !== region(a))
  const at = k => ({ kind: 'region', region: region(k) }), law = (id, scope, more) => ({ type: 'reformRightsDuties', params: { entries: [{ kind: 'rights', id, scope, value: true, ...more }] } }), tax = scope => ({ type: 'setTaxLaw', params: { scope, market: 0, wealth: 0 } }), row = (act, need, rank, further = false) => ({ act, needs: [need], rank, further })
  const [x, ...rest] = widest(ctx, w.me, [row(law('LegalImmunity', at(a)), 'security', 1), row(law('LegalImmunity', all), 'superiority', 3, true)]); assert.equal(rest.length, 0); assert.deepEqual(x, { act: law('LegalImmunity', all), needs: ['superiority', 'security'], rank: 1, further: false })
  assert.equal(widest(ctx, w.me, [row(tax(at(a)), 'comfort', 1), row(tax(all), 'fairness', 1)]).length, 2)
  assert.equal(widest(ctx, w.me, [row(law('LegalImmunity', at(a)), 'security', 1), row(law('LegalImmunity', at(b)), 'security', 1)]).length, 2)
  assert.equal(widest(ctx, w.me, [row(law('LegalImmunity', at(a)), 'security', 1), row(law('MarriageAutonomy', all), 'solidarity', 1)]).length, 2)
  const seats = widest(ctx, w.me, [row(law('Council', at(a), { domains: ['war'] }), 'security', 1), row(law('Council', all, { domains: ['taxLaw'] }), 'fairness', 1)]); assert.equal(seats.length, 1); assert.deepEqual(seats[0].act.params.entries[0].domains, ['taxLaw', 'war'])
})

// ---- round 17 (2026-12-29): only the button saves
test('a draft that was never saved with the button leaves the debate undecided; changes after the last save do not count', async () => {
  const COAL = { type: 'setTariff', params: { good: 'Coal', rate: 0.02 } }, play = async sent => { const w = await debating(), key = w.d.keys[0], P = () => w.c.state.polity.debate[key], end = P().since + P().duration
    for (const f of sent) await w.c.submit(f(w)); const d = debateScreen(w.c, { key, country: w.me }); await w.c.endTurn(); const after = debateScreen(w.c, { key, country: w.me })
    while (w.c.state.meta.turn < end) await w.c.endTurn(); return { d, after, decided: P()?.decided, tariffs: w.c.state.economy.goodTariffs?.[w.me] ?? {} } }
  const never = await play([w => order(w, 'draft', [BREAD])]); assert.equal(never.d.saved, null); assert.equal(never.decided, undefined); assert.notEqual(never.tariffs.Bread, 0.01)
  const changed = await play([w => savedAs(w, [BREAD], [COAL])]); assert.equal(changed.d.saved.same, false); assert.equal(changed.d.saved.why, null); assert.deepEqual(changed.after.acts, [COAL]); assert.deepEqual(changed.after.saved.acts, [BREAD])
  assert.ok(changed.decided.accepted); assert.equal(changed.tariffs.Bread, 0.01); assert.notEqual(changed.tariffs.Coal, 0.02)
  const emptied = await play([w => savedAs(w, [BREAD], [])]); assert.deepEqual(emptied.after.acts, []); assert.ok(emptied.decided.accepted); assert.equal(emptied.tariffs.Bread, 0.01)
  const same = await play([w => savedAs(w, [BREAD])]); assert.equal(same.d.saved.same, true)
})
test('Discard drops the saved draft too', async () => {
  const w = await debating(), key = w.d.keys[0]; await w.c.submit(savedAs(w, [BREAD])); await w.c.endTurn(); await w.c.submit(order(w, 'draft', [])); await w.c.endTurn(); assert.equal(w.c.state.polity.debate[key].proposal, undefined)
})

// ---- round 21 (2026-12-29): one package answers every debate with its deadline
import { problemsOf } from '../src/client/problems.js'
test('one package takes all its debates out of the queue, also one that joins the deadline after the save, and is accepted for all of them', async () => {
  const w = await debating(), D = () => w.c.state.polity.debate, me = w.me, queue = () => problemsOf(w.c, me).filter(p => p.screen[0] === 'debate'), press = () => { for (const x of Object.values(w.c.state.polity.cells)) if (x.estate === 'peasants' && w.c.viewCtx().derive.worldmap.regionOwner(x.region) === me) x.grievance = { subsistence: 0.95, fairness: 0.9 }; w.c.version++; w.c._view = null }
  press(); const first = w.d.keys[0], late = `${me}|fairness`; assert.ok(queue().length); await w.c.submit(savedAs(w, [BREAD])); assert.equal(queue().length, 0); await w.c.endTurn(); press()
  D()[late] = { ...structuredClone(D()[first]) }; delete D()[late].proposal; w.c.version++; w.c._view = null
  const g = debateGroups(w.c, me).find(x => x.issues.some(i => i.key === late)); assert.deepEqual(g.issues.map(i => i.key).sort(), [first, late].sort()); assert.equal(queue().length, 0)
  const d = debateScreen(w.c, { key: late, country: me }); assert.deepEqual(d.acts, [BREAD]); assert.equal(d.saved.same, true)
  const end = D()[first].since + D()[first].duration; while (w.c.state.meta.turn < end) { press(); await w.c.endTurn() }
  assert.ok(D()[first].decided.accepted); assert.ok(D()[late].decided.accepted)
})

test('a saved draft that Accept would refuse decides nothing, so its debate stays in the queue', async () => {
  const w = await debating(), queue = () => problemsOf(w.c, w.me).filter(p => p.screen[0] === 'debate'), n = queue().length; assert.ok(n)
  await w.c.submit(savedAs(w, [BREAD])); assert.equal(queue().length, 0); await w.c.removeOrder(w.c.orders.at(-1).id)
  const bad = savedAs(w, [BREAD]); bad.params.saved.vetoes = [['n|e|r1']]; await w.c.submit(bad); assert.equal(queue().length, n)
})
