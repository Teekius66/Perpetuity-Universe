// Improve Relations, tariff-asymmetry CB and the kin-state appeal (diplomacy/relations.js). WRITTEN 2026-12-14, not run. Fake ctx.
import test from 'node:test'
import assert from 'node:assert/strict'
import { expectedBalance, giftLimit, payGifts, goodwill, decayGoodwill, kinState, registerRelationActions, tariffAsymmetry } from '../src/modules/diplomacy/relations.js'
const close = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, `${m ?? ''} ${a} vs ${b}`)
const K = 'north|peasants|r'
const fake = () => ({ ruleset: { tuning: {} }, derive: { worldmap: { regionOwner: () => 'a' } }, nextId: p => `${p}1`,
  state: { meta: { turn: 1 }, countries: { a: { titularNations: ['south'] }, b: { titularNations: ['north'] } }, economy: {}, admin: { governments: { a: { ledger: 100 }, b: { ledger: 10 } }, books: { by: { b: { flows: { tax: 100 } } } } },
    diplomacy: { cbs: [], goodwill: {} }, polity: { cells: { [K]: { grievance: { identity: 0.6 } } } } } })
const types = {}; registerRelationActions({ register: t => { types[t.id] = t } })

test('improve relations: Ledger buys goodwill in the other Government, capped and fading', () => {
  const c = fake(), order = amount => ({ actor: { kind: 'government', country: 'a' }, params: { target: 'b', amount } })
  assert.ok(types.improveRelations.validate(c, order(50)).ok); assert.ok(!types.improveRelations.validate(c, order(500)).ok)
  types.improveRelations.apply(c, order(50)); close(goodwill(c, 'b', 'a'), 0.15, 'half of what they take in a turn: half of 0.3'); close(c.state.admin.governments.a.ledger, 50); close(c.state.admin.governments.b.ledger, 60, 'the money arrives')
  decayGoodwill(c); close(goodwill(c, 'b', 'a'), 0.135)
})
test('goodwill money: up to the treasury and the balance of the next turn; the rest is paid when the income is there', () => {
  const c = fake(), order = amount => ({ actor: { kind: 'government', country: 'a' }, params: { target: 'b', amount } }); c.registry = { types: new Map([['grantWealth', {}]]) }
  c.state.admin.books = { by: { a: { flows: { tax: 80, upkeep: -30, loans: 500, grantWealth: -40 } }, b: { flows: { tax: 1000 } } } }
  close(expectedBalance(c, 'a'), 50, 'loans and single orders do not repeat'); close(giftLimit(c, 'a'), 150)
  assert.ok(types.improveRelations.validate(c, order(150)).ok); assert.ok(!types.improveRelations.validate(c, order(151)).ok)
  types.improveRelations.apply(c, order(150)); close(c.state.admin.governments.a.ledger, 0); close(goodwill(c, 'b', 'a'), 0.03, 'a rich Government is moved less')
  c.state.admin.governments.a.ledger = 45; payGifts(c); close(c.state.admin.governments.a.ledger, 0); close(c.state.admin.governments.b.ledger, 155, 'only what there is'); assert.equal(c.state.diplomacy.giftsDue, undefined)
})

test('kin-state appeal: an aggrieved cell hands its titular Country a Sovereignty CB, once', () => {
  const c = fake(); assert.deepEqual(kinState(c, K), { kin: 'b', own: 'a' }); types.kinStateAppeal.apply(c, { actor: { key: K } })
  assert.deepEqual(c.state.diplomacy.cbs.map(x => [x.holder, x.target, x.tier]), [['b', 'a', 'Sovereignty']]); assert.equal(kinState(c, K), null)
  c.state.diplomacy.cbs = []; c.state.polity.cells[K].grievance = {}; assert.equal(kinState(c, K), null)
})

test('tariff asymmetry: without unequal tariffs no CB, and a stale one is dropped', () => {
  const c = fake(); c.state.diplomacy.cbs = [{ holder: 'a', target: 'b', reason: 'tariff-asymmetry' }]; tariffAsymmetry(c); assert.equal(c.state.diplomacy.cbs.length, 0)
})
