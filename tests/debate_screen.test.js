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
import { debateGroups } from '../src/client/debateScreen.js'
import { forecastTurns, forecastLength, unrest, PackageForecast } from '../src/client/packageForecast.js'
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
  return { c, me, d, raisers: Object.fromEntries(d.issues.map(i => [i.need, i.header.raisers])), deps: { modules: c.modules, registry: c.registry } } }
const run = (w, acts, turns) => [...forecastTurns({ state: w.c.state, ruleset: w.c.ruleset, orders: w.c.orders, turns, forecast: { country: w.me, keys: w.d.keys, acts } }, w.deps)]
const ACTS = [{ type: 'governmentGrant', params: { good: 'Bread', qty: 4000, scope: { kind: 'empire' } } }, { type: 'grantWealth', params: { scope: { kind: 'estate', estate: 'peasants' }, amount: 500 } }]

test('the forecast of a package that passes is what then really happens, turn by turn, and it changes nothing', async () => {
  const w = await debating(), n = 4, before = JSON.stringify(w.c.state), rows = run(w, ACTS, n); assert.equal(JSON.stringify(w.c.state), before)
  await w.c.submit({ actor: gov, type: 'proposeAnswer', params: { questionKey: w.d.keys[0], questionKeys: w.d.keys, acts: ACTS } })
  assert.equal(debateScreen(w.c, { key: w.d.keys[0], country: w.me }).vote.passes, true)
  for (let i = 0; i < n; i++) { await w.c.endTurn(); const { turn, dropped, ...figures } = rows[i]
    assert.equal(turn, w.c.state.meta.turn); assert.deepEqual(dropped, []); assert.deepEqual(figures, unrest(w.c.viewCtx(), w.me, w.d.issues.map(i => i.need), w.raisers)) }
})

test('an empty package forecasts an ignored debate: the queued and the stored proposal are left out, the other orders are kept', async () => {
  const w = await debating(), n = 3, none = run(w, [], n)
  await w.c.submit({ actor: gov, type: 'proposeAnswer', params: { questionKey: w.d.keys[0], questionKeys: w.d.keys, acts: ACTS } }); assert.deepEqual(run(w, [], n), none)
  w.c.state.polity.debate[w.d.keys[0]].proposal = { act: ACTS[0], acts: ACTS, turn: 1 }; assert.deepEqual(run(w, [], n), none)
  await w.c.submit({ actor: gov, type: 'grantWealth', params: { scope: { kind: 'empire' }, amount: 500 } }); assert.ok(run(w, [], 1)[0].ledger < none[0].ledger - 400)
})

test('a measure the engine would refuse is named with the reason; the page side fills in turn by turn and keeps results', async () => {
  const w = await debating(), bad = { type: 'grantWealth', params: { scope: { kind: 'empire' }, amount: 0 } }
  assert.deepEqual(run(w, [bad], 2)[1].dropped, [{ act: 0, reason: 'the amount must be above 0' }])
  const f = new PackageForecast(w.c), request = { country: w.me, keys: w.d.keys, acts: [], turns: 2 }, seen = []
  await new Promise(resolve => f.get(request, x => { seen.push(x.rows.length); if (x.done) resolve() }))
  assert.deepEqual(seen, [1, 2]); assert.equal(f.get(request, () => {}).done, true); w.c.version++; assert.equal(f.get(request, () => {}).done, false); f.stop()
  assert.equal(forecastLength(0), 6); assert.equal(forecastLength(5), 10)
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
