// War ends the talks, allies in a Peace Conference, the separate peace, Occupation after a peace, a peace that failed (diplomacy/alliedPeace.js, treaties.js `ceaseTalks`, war `enactPeace`)
// and the Confederation: duties, joint spheres (diplomacy/confederation.js). kb: diplomacy (Negotiation Session, Confederation), war (Peace Conference). On the elental package.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readPackage } from '../src/data/loaders/readPackage.js'
import { EngineClient } from '../src/client/engineClient.js'
import { resolveNegotiations } from '../src/modules/diplomacy/negotiation.js'
import { warDeclared, treatyValue, warChain, foreignVetoes } from '../src/modules/diplomacy/treaties.js'
import { demandsOf } from '../src/modules/diplomacy/alliedPeace.js'
import { resolveDuties, confederationFault, noteJoint, heldOrders, supportedTier, expireJoint } from '../src/modules/diplomacy/confederation.js'
import { reputation, leverage } from '../src/modules/diplomacy/readouts.js'
import { talksDesk, blankTalks, supportKey, talkPartners } from '../src/client/negotiationScreen.js'
import { relationState } from '../src/client/readoutsDiplomacy.js'

const rj = async p => JSON.parse(readFileSync(new URL('../' + p, import.meta.url)))
const pkg = await readPackage(rj, 'scenarios/elental'), rules = await rj('data/ruleset.json')
const boot = async () => { const c = new EngineClient(); await c.init(structuredClone(pkg), rules); return c }
const c0 = await boot(), me = c0.state.player, [foe, ally, other] = Object.keys(c0.state.countries).filter(x => x !== me)
const landOf = (S, c) => Object.keys(S.world.provinces).filter(p => S.world.provinces[p].owner === c)
const gov = country => ({ kind: 'government', country }), do_ = (ctx, type, country, params) => { const a = { id: `t.${type}`, actor: gov(country), type, params }, t = ctx.registry.get(type), v = t.validate(ctx, a); if (v.ok !== false) t.apply(ctx, a); return v }
/** me and `ally` fight `foe` in one war; me also fights `other`. Everyone holds some land of its enemy. */
const setup = async () => { const c = await boot(), S = c.state, F = landOf(S, foe), O = landOf(S, other)
  S.war.wars.push({ id: 'W1', a: me, b: foe, active: true, startedTurn: 0, goals: [] }, { id: 'W2', a: ally, b: foe, active: true, startedTurn: 0, chained: true, chainedFrom: 'W1' }, { id: 'W3', a: me, b: other, active: true, startedTurn: 0, goals: [] })
  S.war.occupations = { [F[0]]: { occupier: me, since: 0 }, [F[1]]: { occupier: ally, since: 0 }, [F[2]]: { occupier: ally, since: 0 }, [O[0]]: { occupier: me, since: 0 }, [landOf(S, me)[0]]: { occupier: other, since: 0 } }
  return { c, S, F, O } }
const conclude = (ctx, put = []) => { assert.notEqual(do_(ctx, 'sendTerms', me, { war: 'W1', put, sign: true }).ok, false); const n = Object.values(ctx.state.diplomacy.negotiations).find(x => x.war === 'W1'); n.accepted.b = true; resolveNegotiations(ctx); assert.equal(n.state, 'concluded'); return n }

test('a declaration of war closes the talks and offers between the two, without a mark, and no new ones can be opened', () => {
  const ctx = c0.ctx(), D = ctx.state.diplomacy; do_(ctx, 'openNegotiation', me, { with: foe }); do_(ctx, 'openNegotiation', me, { with: ally }); D.proposals.push({ id: 'p1', from: foe, to: me, kind: 'Cooperation', status: 'pending', turn: 0 })
  assert.ok(talkPartners(ctx, me).countries.find(x => x.id === foe).talking); assert.ok(!talkPartners(ctx, me).countries.find(x => x.id === other).talking)
  ctx.state.war.wars.push({ id: 'W', a: me, b: foe, active: false, goals: [] }); warDeclared(ctx, { war: 'W' })
  const [x, y] = Object.values(D.negotiations); assert.deepEqual([x.state, x.closedBy, x.mark, y.state], ['withdrawn', null, 0, 'open']); assert.equal(D.proposals.length, 0)
  assert.match(do_(ctx, 'openNegotiation', me, { with: foe }).reasons[0], /Peace Conference/); assert.equal(relationState(ctx, me, foe), 'war')
})

test('a peace ends only the occupation between the two sides: land of a third enemy, and what it holds, stays occupied', async () => {
  const { c, F, O } = await setup(), ctx = c.ctx(); conclude(ctx)
  const occ = ctx.state.war.occupations; assert.equal(occ[F[0]], undefined); assert.equal(occ[O[0]].occupier, me); assert.equal(occ[landOf(ctx.state, me)[0]].occupier, other)
})

test('without an ally\u2019s obligatory demands it is a separate peace: the ally fights on, leads the war, keeps its occupation and holds a grievance', async () => {
  const { c, F } = await setup(), ctx = c.ctx(), before = reputation(ctx, ally, me), must = demandsOf(ctx, ally, foe).filter(d => d.class === 'obligatory'); assert.ok(must.length >= 1)
  const n = conclude(ctx), W = id => ctx.state.war.wars.find(w => w.id === id)
  assert.deepEqual(n.allies, [{ side: me, country: ally, joint: false }]); assert.equal(W('W1').active, false); assert.equal(W('W2').active, true); assert.equal(W('W2').chained, undefined); assert.equal(W('W2').leads, 'W1')
  assert.equal(ctx.state.war.occupations[F[1]].occupier, ally); assert.ok(reputation(ctx, ally, me) < before); assert.ok(ctx.state.diplomacy.cbs.some(x => x.holder === ally && x.target === me && x.reason === 'separate-peace' && x.tier === 'Grievance'))
})

test('with them the ally receives its land and makes peace on the same day', async () => {
  const { c } = await setup(), ctx = c.ctx(), must = demandsOf(ctx, ally, foe).filter(d => d.class === 'obligatory'), n = conclude(ctx, must)
  assert.deepEqual(n.allies, [{ side: me, country: ally, joint: true }]); assert.ok(must.every(d => ctx.state.world.provinces[d.province].owner === ally)); assert.equal(ctx.state.war.wars.find(w => w.id === 'W2').active, false); assert.ok(!ctx.state.diplomacy.cbs.some(x => x.holder === ally && x.target === me))
})

test('the screen lists the demands, says who fights on, and only allies in this war can be named', async () => {
  const { c, F } = await setup(), where = { war: 'W1' }, d = talksDesk(c, { country: me, where }); assert.deepEqual(d.allies.map(x => [x.country, x.unmet]), [[ally, true]]); assert.deepEqual(d.separate, { leads: true, allies: [ally] })
  const support = d.allies[0].demands.map(x => supportKey(x.spec)), e = talksDesk(c, { country: me, where, draft: { ...blankTalks(), support } }); assert.equal(e.separate, null); assert.equal(e.blocks.length, 0); assert.equal(e.order.params.put.length, support.length)
  const clash = talksDesk(c, { country: me, where, draft: { ...blankTalks(), support, take: [F[1]] } }); assert.ok(clash.blocks.some(b => /already given/.test(b)))
  assert.equal(do_(c.ctx(), 'sendTerms', me, { war: 'W1', put: [{ kind: 'Cede', province: F[1], recipient: other, onBehalf: other, axes: [] }] }).ok, false)
})

test('a signed peace that did not come about is remembered, whoever stopped it', async () => {
  const { c } = await setup(), ctx = c.ctx(); ctx.derive.war = { ...ctx.derive.war, peaceEvaluation: () => 0.01 }; do_(ctx, 'sendTerms', me, { war: 'W1', put: [], sign: true })
  const n = Object.values(ctx.state.diplomacy.negotiations)[0]; n.walkout = { a: -9, b: -9 }; const T = ctx.T; ctx.T = k => (k === 'stance.approve' ? 5 : T(k)); resolveNegotiations(ctx)
  assert.deepEqual(ctx.state.diplomacy.failedPeace.W1, { turn: ctx.state.meta.turn, side: me, why: 'unsigned' }); ctx.T = T
  const x = c.ctx(); x.registry = ctx.registry; for (const m of x.modules) m.onRefused?.(x, { type: 'sendTerms', actor: gov(me), params: { war: 'W1', sign: true } }, { holders: ['k'] }); assert.equal(x.state.diplomacy.failedPeace.W1.why, 'veto'); assert.deepEqual(x.state.diplomacy.failedPeace.W1.holders, ['k'])
})

const conf = (over = {}) => ({ id: 'cf', kind: 'Confederation', status: 'active', since: 0, parties: [me, ally], axes: [], spheres: ['war'], duties: [], ...over })
test('duties: money and goods change hands every turn; what is missing costs belief; the others help in war, talks and arms', async () => {
  const ctx = c0.ctx(), G = ctx.state.admin.governments; G[me].ledger = 100; G[ally].ledger = 0; G[ally].inventory = { Iron: 5 }
  const t = conf({ duties: [{ by: me, kind: 'money', amount: 30 }, { by: ally, kind: 'good', good: 'Iron', amount: 20 }, { by: ally, kind: 'protection' }, { by: ally, kind: 'support', amount: 50 }, { by: ally, kind: 'technology' }] }); ctx.state.diplomacy.treaties.push(t); ctx.bump()
  const was = reputation(ctx, me, ally), iron = G[me].inventory?.Iron ?? 0; resolveDuties(ctx)
  assert.deepEqual([G[me].ledger, G[ally].ledger, G[ally].inventory.Iron, G[me].inventory.Iron - iron], [70, 30, 0, 5]); assert.ok(reputation(ctx, me, ally) < was); assert.equal(t.delivered.rows[1].given, 5)
  assert.ok(warChain(ctx, { id: 'x', a: foe, b: me }).defenders.includes(ally)); assert.ok(!warChain(ctx, { id: 'x', a: me, b: foe }).attackers.includes(ally), 'protection is not a duty to attack')
  ctx.state.countries[ally].technologyTier = 'gunpowder'; assert.equal(supportedTier(ctx, me), 'gunpowder')
  ctx.state.diplomacy.leverage[`${foe}>${ally}`] = { baseline: 2, mods: [] }; const lent = leverage(ctx, me, [foe]).diplomatic; t.duties = []; assert.ok(lent > leverage(ctx, me, [foe]).diplomatic)
  const p = { kind: 'Confederation', from: me, to: ally, axes: [], spheres: [] }, pay = { ...p, duties: [{ by: me, kind: 'money', amount: 50 }] }; assert.ok(treatyValue(ctx, ally, pay) > treatyValue(ctx, ally, p)); assert.ok(treatyValue(ctx, me, pay) < treatyValue(ctx, me, p))
  assert.equal(confederationFault(ctx, [me, ally], pay), null); assert.ok(confederationFault(ctx, [me, ally], { duties: [{ by: foe, kind: 'army' }] })); assert.ok(confederationFault(ctx, [me, ally], { spheres: ['moon'] }))
})

test('joint spheres: an AI ally vetoes war on its friend; its own decision waits a turn for the player, who may veto it', () => {
  const ctx = c0.ctx(), D = ctx.state.diplomacy, war = (by, target) => ({ id: 'd', actor: gov(by), type: 'declareWar', params: { target, goals: [] } }); D.treaties.push(conf()); ctx.bump()
  assert.deepEqual(foreignVetoes(ctx, war(me, foe), 'war'), []); assert.deepEqual(foreignVetoes(ctx, war(me, foe), 'treaty'), [], 'only in the joint sphere')
  D.treaties.push({ id: 'fr', kind: 'Alliance', tier: 'Defensive', status: 'active', parties: [ally, foe], axes: [] }); ctx.bump(); assert.deepEqual(foreignVetoes(ctx, war(me, foe), 'war'), [ally])
  const a = war(ally, other); assert.deepEqual(foreignVetoes(ctx, a, 'war'), [me]); noteJoint(ctx, a, { foreign: [me] }, 'war'); noteJoint(ctx, a, { foreign: [me] }, 'war'); assert.equal(D.joint.length, 1)
  expireJoint(ctx); assert.equal(D.joint.length, 1); assert.equal(heldOrders(ctx).length, 0); ctx.state.meta.turn++; assert.equal(heldOrders(ctx).length, 1); assert.deepEqual(foreignVetoes(ctx, a, 'war'), [], 'left alone, it goes ahead')
  assert.notEqual(do_(ctx, 'vetoJoint', me, { id: D.joint[0].id }).ok, false); assert.deepEqual(foreignVetoes(ctx, a, 'war'), [me]); assert.equal(heldOrders(ctx).length, 0); assert.equal(do_(ctx, 'vetoJoint', foe, { id: D.joint[0].id }).ok, false)
})

test('a confederation is drafted with spheres and duties, sent, read back and explained', () => {
  const values = { spheres: ['war', 'market'], duties_me: ['money', 'protection'], money_me: 20, duties_them: ['information'], information_them: 40 }, d = talksDesk(c0, { country: me, where: { with: ally }, draft: { ...blankTalks(), items: [{ uid: 1, offer: 'confederation', values }] } })
  const s = d.order.params.put[0]; assert.deepEqual(s.duties, [{ by: me, kind: 'money', amount: 20 }, { by: me, kind: 'protection' }, { by: ally, kind: 'information', amount: 40 }]); assert.deepEqual(s.spheres, ['war', 'market']); assert.ok(d.drafted[0].facts.rows.length >= 2)
  assert.deepEqual(d.offers.find(o => o.id === 'confederation').read(s).duties_me, ['money', 'protection'])
  const ctx = c0.ctx(); do_(ctx, 'sendTerms', me, { with: ally, put: [s] }); assert.deepEqual(Object.values(ctx.state.diplomacy.negotiations)[0].terms.a[0].spec.duties, s.duties)
})

test('the opinion breakdown adds up to the belief it explains', async () => {
  const c = await boot(); c.state.diplomacy.leverage[`${foe}>${me}`] = { baseline: 0, mods: [{ id: 'a', value: -1, turn: 0, reason: 'broken-promise', decay: { kind: 'exp', rateKey: 'leverage.decay' } }, { id: 'b', value: 0.4, turn: 0, reason: 'recognized-state', decay: { kind: 'exp', rateKey: 'leverage.decay' } }] }
  const o = await c.query('opinionBreakdown', { observer: foe, country: me }), sum = l => l.reduce((s, r) => s + r.value, 0); assert.ok(Math.abs(sum(o.conduct) - o.belief) < 1e-6); assert.ok(Math.abs(sum(o.feelings) - o.feelingsTotal) < 1e-2); assert.equal(o.conduct[0].label, 'Broke a treaty')
})
