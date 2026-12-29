// Offers that change nothing are not made, independence has a price, and a table another Country opened and signed only waits for your signature (designer 2026-12-29).
import test from 'node:test'
import assert from 'node:assert/strict'
import { agreementEffect } from '../src/modules/economics/agreement.js'
import { offerFor } from '../src/modules/ai/aiTalks.js'
import { wouldSign } from '../src/modules/diplomacy/treaties.js'
import { satisfaction, withdraw, hooks } from '../src/modules/diplomacy/negotiation.js'
import { awaitsSignature } from '../src/client/negotiationScreen.js'

hooks.stronger = () => null                       // equals: nobody can force a deal
const TUNE = { 'stance.approve': 0, 'treaty.coop': 1, 'treaty.pact': -9, 'treaty.bn': -9, 'treaty.depBenefit': 0.2, 'treaty.rep': 0.5, 'flow.friction': 0.1, 'flow.share': 0.5, 'zone.capBase': 1000 }
/** Two Countries with one border zone each; A sends `qty` Cloth to B, which takes a tariff of 40%. */
const mk = ({ qty = 100, power = {}, suspicion = 0, borders = { A: { B: true, C: true }, B: { A: true, C: true }, C: { A: true, B: true } } } = {}) => {
  const provinces = { a: { owner: 'A' }, b: { owner: 'B' }, c: { owner: 'C' } }
  const ctx = { T: k => TUNE[k] ?? 0, ruleset: { goods: { Cloth: {} }, tuning: {} }, _eco: null, bump() {},
    state: { meta: { turn: 9 }, countries: { A: {}, B: {}, C: {} }, world: { provinces }, war: { wars: [], occupations: {}, blocs: {} }, polity: { cells: {} }, admin: { governments: {} },
      economy: { tradeInfra: { a: 100, b: 100, c: 100 }, lastTrade: { value: qty ? { 'a~b': { Cloth: qty * 2 } } : {} }, currentFlow: qty ? { 'a~b': { Cloth: qty } } : {}, lastMarket: {} }, diplomacy: { treaties: [], proposals: [], leverage: {}, cbs: [], negotiations: {} } } }
  ctx._eco = { cells: ctx.state.polity.cells, edges: [['a', 'b']] }
  ctx.derive = { diplomacy: { tariffRate: (x, y, g, role) => (x === 'B' && role === 'import' ? 0.4 : 0), tariffExemption: () => 0, tradeAccess: () => 0, tradeFactor: () => 1, suspicion: () => suspicion, power: c => power[c] ?? 1, landBorders: () => borders, quarrels: () => [], activeCBs: () => [] } }
  return ctx }

test('a tariff exemption is worth what the traders no longer pay; without trade between the two it is worth nothing', () => {
  assert.deepEqual(agreementEffect(mk(), 'A', 'B', { exemption: 50 }), { tariffs: 40, trade: 0 })
  assert.deepEqual(agreementEffect(mk(), 'A', 'B', { exemption: 50, goods: ['Bread'] }), { tariffs: 0, trade: 0 })
  assert.deepEqual(agreementEffect(mk({ qty: 0 }), 'A', 'B', { exemption: 100, access: 100 }), { tariffs: 0, trade: 0 })
  assert.deepEqual(agreementEffect(mk(), 'A', 'C', { exemption: 100, access: 100 }), { tariffs: 0, trade: 0 })
})
test('an AI Country offers a trade agreement with real terms, and none where it would change nothing', () => {
  const offer = offerFor(mk(), 'A', 'B'); assert.deepEqual([offer.kind, offer.axes[0].axis, offer.axes[0].terms, offer.duration], ['Cooperation', 'TradeAccess', { exemption: 50 }, 10])
  assert.equal(offerFor(mk({ qty: 0 }), 'A', 'B'), null); 
  const rich = total => { const c = mk(); c.state.polity.cells.x = { region: 'r' }; c.state.economy.lastIncome = { x: { total } }; c.derive.worldmap = { regionOwner: () => 'A' }; return offerFor(c, 'A', 'B') }      // the exemption eases a trade of 200 Wealth a turn
  assert.ok(rich(2000), '10% of what the people of A take in'); assert.equal(rich(2100), null, 'less than 10%'); assert.equal(offerFor(mk(), 'A', 'C'), null)
})
test('Dependency without any demand: refused by a Country that nobody threatens, accepted for shelter from a stronger neighbour, not from a distant or distrusted overlord', () => {
  const p = { kind: 'Dependency', overlord: 'A', from: 'A', to: 'B', subject: 'B', axes: [] }, signs = o => wouldSign(mk(o), 'B', p)
  assert.equal(signs({}), false); assert.equal(signs({ power: { A: 10 } }), false, 'a strong overlord alone is no reason')
  const threat = { A: 10, C: 9 }; assert.equal(signs({ power: threat }), true); assert.equal(signs({ power: threat, suspicion: 2.4 }), false, 'distrust')
  assert.equal(signs({ power: threat, borders: { B: { C: true }, C: { B: true }, A: {} } }), false, 'too far away to help')
})
test('talks another Country opened and signed wait for your signature; your own, unsigned or empty ones and Peace Conferences do not', () => {
  const n = (o = {}) => ({ id: 'n1', state: 'open', kind: 'treaty', a: 'B', b: 'A', terms: { a: [{ id: 't1' }], b: [] }, accepted: { a: true, b: false }, ...o }), key = o => awaitsSignature({ diplomacy: { negotiations: { n1: n(o) } } }, 'A', { with: 'B' })
  assert.equal(key(), 'n1|t1'); assert.equal(key({ accepted: { a: true, b: true } }), null); assert.equal(key({ accepted: { a: false, b: false } }), null); assert.equal(key({ terms: { a: [], b: [] } }), null); assert.equal(key({ a: 'A', b: 'B' }), null); assert.equal(key({ kind: 'peace' }), null)
})
test('acts are added to the deal, not averaged with it; a threat moves only the threatened side, and more the weaker it is', () => {
  const ctx = mk({ power: { A: 4, B: 2 } }), deal = { kind: 'Cooperation', cooperation: ['Trade'], axes: [] }, tariff = { kind: 'Act', actor: 'A', axes: [], threat: true, act: { type: 'imposeTariff', params: { target: 'B', tariff: -30 } } }
  const sat = (c, ...put) => satisfaction(ctx, { kind: 'treaty', a: 'A', b: 'B', terms: { a: put.map((spec, i) => ({ id: `t${i}`, by: 'A', spec })), b: [] } }, c)
  assert.equal(sat('A', deal, tariff), sat('A', deal)); assert.ok(Math.abs(sat('B', deal, tariff) - sat('B', deal) - 0.6) < 1e-9, 'a loss of 0.3, twice as heavy from a Country twice as powerful')
  assert.equal(sat('B', tariff), 0, 'a threat alone is no deal')
})
test('a threat is carried out when the other side leaves, and dropped when the deal is made', () => {
  const T = { id: 't1', by: 'A', spec: { kind: 'Act', actor: 'A', axes: [], threat: true, act: { type: 'imposeTariff', params: { target: 'B', tariff: -30 } } } }, done = []
  const ctx = mk(); ctx.registry = { get: () => ({ validate: () => ({ ok: true }), apply: (c, a) => done.push(a.type) }) };
  const n = () => ({ id: 'n1', kind: 'treaty', state: 'open', a: 'A', b: 'B', terms: { a: [T], b: [] }, accepted: { a: true, b: false } })
  withdraw(ctx, n(), 'A', 'withdrawn'); assert.deepEqual(done, [], 'the one who threatened left'); withdraw(ctx, n(), 'B', 'withdrawn'); assert.deepEqual(done, ['imposeTariff'])
})
test('people at the border who lack what the neighbour sells: no tariffs on those goods, or an easier market where none stand in the way; a friend with much trade gets a border completely open', () => {
  const lacking = (s, o = {}) => { const c = mk(); c.state.polity.cells.x = { region: 'r' }; c.state.economy.lastIncome = { x: { total: 1e6 } }; c.derive.worldmap = { regionOwner: () => 'A' }; c.derive.economics = { borderShortages: x => (x === 'A' ? [{ sellers: [{ country: 'B', good: 'Cloth', export: 0, import: 0, ...s }] }] : []) }; Object.assign(c.derive.diplomacy, o); return offerFor(c, 'A', 'B')?.axes[0].terms ?? null }
  assert.deepEqual(lacking({ import: 0.3 }), { exemption: 100, goods: ['Cloth'] }); assert.deepEqual(lacking({}), { access: 50 }); assert.equal(lacking({}, { tradeAccess: () => 0.5 }), null, 'the market is that open already'); assert.equal(lacking({ country: 'C' }), null, 'another Country sells it')
  const friend = mk(); friend.ruleset.tuning['ai.trade.openAt'] = { value: -9 }; assert.deepEqual(offerFor(friend, 'A', 'B').axes[0].terms, { exemption: 100, access: 100 })
})
