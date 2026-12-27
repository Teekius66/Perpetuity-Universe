// One bundle of terms (diplomacy/negotiation.js `sendTerms`; kb: Negotiation Session, One bundle), ceding a dependency's land, agreed tariff ceilings and a tariff per good (diplomacy/tradeActs.js).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { registerNegotiationActions, layBundle, bundleSession, landOf, peaceTerms, checkTerm, wouldRatify } from '../src/modules/diplomacy/negotiation.js'
import { tariffRate, tariffCeiling, ceilingCut } from '../src/modules/diplomacy/tradeActs.js'
import { readPackage } from '../src/data/loaders/readPackage.js'
import { EngineClient } from '../src/client/engineClient.js'

let ids = 0
const mk = (inPeace = false) => {
  const gate = { gateHolders: () => [] }
  const ctx = { T: k => ({ 'stance.approve': 0 })[k] ?? 0, nextId: p => `${p}${++ids}`, bump() {}, module: () => gate, ruleset: { axes: { MilitaryCap: {}, ForeignPolicy: {}, TradeAccess: {} }, goods: { Grain: {}, Iron: {} }, tuning: {} }, enacted: [],
    state: { meta: { turn: 5 }, countries: { A: { isPlayer: true }, B: {}, C: {}, V: {} }, economy: { tariffs: { A: 0.4, B: 0.2 }, goodTariffs: { A: { Iron: 0.1 } } }, polity: { cells: {} },
      world: { provinces: { a1: { owner: 'A' }, b1: { owner: 'B' }, v1: { owner: 'V' }, c1: { owner: 'C' } } }, war: { wars: [{ id: 'w1', a: 'A', b: 'B', active: true }], armies: {}, units: {}, blocs: {}, occupations: {} },
      diplomacy: { treaties: [], proposals: [], leverage: {}, cbs: [], claims: [], negotiations: {} } } }
  if (inPeace) ctx.state.war.wars = []
  ctx.derive = { polity: gate, war: { peaceEvaluation: () => 1 } }; ctx.services = { war: { enactPeace: (w, t) => { ctx.enacted.push(t); w.active = false } } }
  return ctx }
const types = {}; registerNegotiationActions({ register: t => { types[t.id] = t } })
const act = (ctx, type, country, params) => { const a = { actor: { kind: 'government', country }, type, params }, v = types[type].validate(ctx, a); if (v.ok) types[type].apply(ctx, a); return v }
const N = ctx => Object.values(ctx.state.diplomacy.negotiations)
const coop = { kind: 'Cooperation', cooperation: ['Trade'] }, pact = { kind: 'Alliance', tier: 'Defensive' }, bn = { kind: 'Alliance', tier: 'BenevolentNeutrality' }

test('sendTerms opens the talks, puts every term and signs in one order; nothing happens when one term is refused', () => {
  const ctx = mk(true)
  const bad = act(ctx, 'sendTerms', 'A', { with: 'B', put: [coop, { kind: 'Alliance', tier: 'Nope' }] })
  assert.equal(bad.ok, false); assert.equal(N(ctx).length, 0, 'a refused bundle opens nothing')
  assert.equal(act(ctx, 'sendTerms', 'A', { with: 'B', put: [coop, pact] }).ok, true)
  const n = N(ctx)[0]; assert.equal(n.terms.a.length, 2); assert.deepEqual(n.accepted, { a: true, b: false }); assert.ok(n.terms.a.every(t => t.id.startsWith('nt')))
  assert.equal(act(ctx, 'sendTerms', 'B', { with: 'A', put: [{ ...coop, cooperation: ['Scientific'] }] }).ok, true); assert.equal(N(ctx).length, 1, 'the open talks are used'); assert.deepEqual(n.accepted, { a: false, b: true })
  assert.equal(act(ctx, 'sendTerms', 'A', { id: n.id, sign: true }).ok, true); assert.deepEqual(n.accepted, { a: true, b: true })
  assert.equal(act(ctx, 'sendTerms', 'A', { id: n.id }).ok, false, 'an empty bundle'); assert.equal(act(ctx, 'sendTerms', 'C', { id: n.id, sign: true }).ok, false, 'not a party')
})

test('a bundle is checked in order, on a copy: removing a term makes room for its replacement', () => {
  const ctx = mk(true); act(ctx, 'sendTerms', 'A', { with: 'B', put: [pact] }); const n = N(ctx)[0], id = n.terms.a[0].id
  assert.equal(act(ctx, 'sendTerms', 'A', { id: n.id, put: [bn] }).ok, false, 'a lower link of the chain')
  const copy = bundleSession(ctx, 'A', { id: n.id }).n; assert.deepEqual(layBundle(ctx, copy, 'A', { put: [bn], remove: [id] }), []); assert.equal(n.terms.a[0].id, id, 'the live table is untouched')
  assert.deepEqual(layBundle(ctx, bundleSession(ctx, 'A', { id: n.id }).n, 'A', { remove: ['nope'], put: [coop, coop] }).map(x => x.remove ?? x.put), ['nope', 1])
  assert.equal(act(ctx, 'sendTerms', 'A', { id: n.id, put: [bn], remove: [id] }).ok, true); assert.deepEqual(n.terms.a.map(t => t.spec.tier), ['BenevolentNeutrality'])
})

test('wouldRatify names the holders whose Veto refuses a term before it is sent', () => {
  const ctx = mk(true); ctx.derive.polity = { gateHolders: () => [] }; const { n } = bundleSession(ctx, 'A', { with: 'B' }); layBundle(ctx, n, 'A', { put: [coop] })
  assert.equal(wouldRatify(ctx, n, 'A', n.terms.a[0]).ok, true)
  ctx.state.diplomacy.treaties.push({ kind: 'Dependency', status: 'active', overlord: 'C', subject: 'A', parties: ['C', 'A'], axes: [{ axis: 'ForeignPolicy' }] })
  const T = ctx.T; ctx.T = k => (k === 'veto.repMin' ? 1 : T(k)); const r = wouldRatify(ctx, n, 'A', n.terms.a[0]); assert.equal(r.ok, false); assert.match(r.reason, /consent withheld by C/)
})

test('Peace Conference: signing needs the war gate, putting terms does not; an unsigned bundle leaves the other side unsigned', () => {
  const ctx = mk(), a = p => ({ actor: { country: 'A' }, params: p })
  assert.equal(types.sendTerms.gateDomain(ctx, a({ war: 'w1', put: [coop] })), null); assert.equal(types.sendTerms.gateDomain(ctx, a({ war: 'w1', sign: true })), 'war'); assert.equal(types.sendTerms.gateDomain(ctx, a({ with: 'B', sign: true })), null)
  assert.equal(act(ctx, 'sendTerms', 'A', { war: 'w1', put: [{ kind: 'Cede', province: 'b1', recipient: 'A' }], sign: true }).ok, true)
  const n = N(ctx)[0]; assert.equal(n.kind, 'peace'); assert.equal(n.accepted.a, true)
  assert.equal(act(ctx, 'sendTerms', 'A', { war: 'w9', sign: true }).ok, false)
})

test('land of a dependency may be ceded only when the overlord holds its foreign policy; the dependent remembers it', () => {
  const ctx = mk(), dep = axes => ({ id: 'd', kind: 'Dependency', status: 'active', overlord: 'B', subject: 'V', parties: ['B', 'V'], axes }), t = { kind: 'Cede', province: 'v1', recipient: 'A' }
  const { n } = bundleSession(ctx, 'A', { war: 'w1' })
  assert.equal(checkTerm(ctx, n, 'A', t).ok, false, 'no dependency')
  ctx.state.diplomacy.treaties = [dep([{ axis: 'MilitaryCap' }])]; assert.equal(checkTerm(ctx, n, 'A', t).ok, false, 'its foreign policy is its own')
  ctx.state.diplomacy.treaties = [dep([{ axis: 'ForeignPolicy' }])]; assert.deepEqual(landOf(ctx, 'B', 'A'), ['B', 'V']); assert.equal(checkTerm(ctx, n, 'A', t).ok, true)
  assert.equal(checkTerm(ctx, n, 'A', { ...t, province: 'c1' }).ok, false, 'an uninvolved Country')
  layBundle(ctx, n, 'A', { put: [t] }); assert.deepEqual(peaceTerms(n, n.terms.a, ctx).cede, [{ province: 'v1', from: 'V', to: 'A', by: 'B' }])
})

test('an agreed ceiling caps the tariff, a good may carry its own, and `of` binds one side', () => {
  const ctx = mk(), treaty = terms => { ctx.state.diplomacy.treaties = [{ status: 'active', kind: 'Cooperation', parties: ['A', 'B'], axes: [{ axis: 'TradeAccess', terms }] }] }
  assert.equal(tariffCeiling(ctx, 'A', 'B', 'Grain'), null); assert.ok(Math.abs(ceilingCut(ctx, 'A', 'B', { tariffCap: 1 }) - (0.39 + 0.09) / 2) < 1e-9)
  treaty({ tariffCap: 1 }); assert.equal(tariffRate(ctx, 'A', 'B', 'Grain'), 0.01); assert.equal(tariffRate(ctx, 'B', 'A', 'Grain'), 0.01); assert.equal(tariffRate(ctx, 'A', 'C', 'Grain'), 0.4, 'other Countries are untouched')
  treaty({ tariffCap: 5, goodCaps: { Grain: 30 }, of: 'A' }); assert.deepEqual([tariffRate(ctx, 'A', 'B', 'Grain'), tariffRate(ctx, 'A', 'B', 'Iron'), tariffRate(ctx, 'B', 'A', 'Grain')], [0.3, 0.05, 0.2])
})

test('imposeTariff with a rate per good', async () => {
  const readJson = async path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url))), c = new EngineClient(); await c.init(await readPackage(readJson, 'scenarios/demo'), await readJson('data/ruleset.json'))
  const x = c.ctx(), [A, B] = Object.keys(c.state.countries).sort(), [g1, g2, g3] = Object.keys(x.ruleset.goods), T = x.registry.get('imposeTariff'), order = params => ({ actor: { kind: 'government', country: A }, type: 'imposeTariff', params: { target: B, ...params } })
  assert.equal(T.validate(x, order({ tariff: 0, rates: { NoSuchGood: -5 } })).ok, false); assert.equal(T.validate(x, order({ tariff: 0, rates: { [g1]: 5 } })).ok, false)
  const base = tariffRate(x, A, B, g3); T.apply(x, order({ tariff: -10, rates: { [g1]: -60, [g2]: 0 } }))
  assert.ok(Math.abs(tariffRate(x, A, B, g1) - Math.min(1, base + 0.6)) < 1e-9); assert.ok(Math.abs(tariffRate(x, A, B, g2) - base) < 1e-9); assert.ok(Math.abs(tariffRate(x, A, B, g3) - base - 0.1) < 1e-9)
})
