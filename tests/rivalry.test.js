// Suspicion, the price and upkeep of alliances (diplomacy/rivalry.js), AI rivals and alliance reviews (ai/aiRivalry.js), and wars that drag on. Kb: diplomacy "Suspicion", "The price of cooperation"; ai_diplomacy Rules 15-19; war Rule 46c.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { suspicionParts, suspicion, regard, commitmentParts, commitment, keepOf, payAlliances, RIVAL_DEFAULTS } from '../src/modules/diplomacy/rivalry.js'
import { wouldSign } from '../src/modules/diplomacy/treaties.js'
import { AI_RIVALRY_DEFAULTS, aiRivalryOrders } from '../src/modules/ai/aiRivalry.js'
import { strikeOdds, derivePosture } from '../src/modules/ai/diplomacy/posture.js'
import { simpleDiplomacyOrders } from '../src/modules/ai/simpleDiplomacy.js'
import { readPackage } from '../src/data/loaders/readPackage.js'
import { EngineClient } from '../src/client/engineClient.js'
import { diplomacyReadouts } from '../src/client/readoutsDiplomacy.js'
import { DRAG_DEFAULTS, peaceEvaluation } from '../src/modules/war/module.js'

const readJson = async path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url)))
const TUNE = { 'treaty.pact': 1, 'treaty.pactBurden': 0.3, 'treaty.bn': 0.5, 'treaty.coop': 0.3 }
/** Four Countries: A and B neighbours, C the giant beside both, D far away. */
const mk = ({ power = { A: 1, B: 1, C: 6, D: 1 }, borders = { A: { B: true, C: true }, B: { A: true, C: true }, C: { A: true, B: true } }, cbs = {}, ideals = {}, treaties = [], wars = [], turn = 20, titular = {} } = {}) => {
  const ctx = { T: k => TUNE[k] ?? 0, bump() {}, ruleset: { tuning: {}, aiDiplomacy: { enabled: true } }, registry: { get: () => ({ validate: () => ({ ok: true }) }) }, nextId: p => `${p}1`,
    state: { meta: { turn }, countries: Object.fromEntries(Object.keys(power).map(c => [c, { titularNations: titular[c] ?? [c.toLowerCase()] }])), war: { wars, blocs: {}, occupations: {}, armies: {}, units: {} }, world: { provinces: {} },
      admin: { governments: Object.fromEntries(Object.keys(power).map(c => [c, { ledger: 100 }])) }, diplomacy: { treaties, proposals: [], leverage: {}, cbs: [], claims: [], goodwill: {}, recognition: {} } } }
  ctx.derive = { polity: { amalgam: c => ideals[c] ?? {} }, diplomacy: { power: c => power[c], landBorders: () => borders, activeCBs: (x, y) => cbs[`${x}>${y}`] ?? [] } }
  return ctx }
const reasons = (ctx, a, b) => suspicionParts(ctx, a, b).map(x => x.reason)
const pact = (from, to, tier = 'Defensive') => ({ kind: 'Alliance', tier, from, to, axes: [] })
const ally = (id, a, b, tier = 'Defensive', since = 0) => ({ id, kind: 'Alliance', tier, status: 'active', parties: [a, b], since, axes: [] })

test('suspicion: a border, a stronger neighbour, claims and a shared nation are reasons; a far equal has only the base', () => {
  const ctx = mk({ cbs: { 'B>A': [{ class: 'structural', tier: 'Sovereignty' }] }, titular: { A: ['v'], B: ['v'] }, power: { A: 1, B: 1, C: 1, D: 1 } })
  assert.deepEqual(reasons(ctx, 'A', 'D'), ['base'])
  assert.deepEqual(reasons(ctx, 'A', 'B'), ['base', 'border', 'claimed', 'kin']); assert.ok(reasons(ctx, 'B', 'A').includes('covet'))
  const big = mk(); assert.ok(reasons(big, 'A', 'C').includes('stronger')); assert.ok(!reasons(big, 'C', 'A').includes('stronger'))
  assert.deepEqual(suspicionParts(ctx, 'A', 'A'), []) })

test('suspicion: an event CB is conduct, not a standing reason; the total is capped; a common danger eases it and never below 0', () => {
  assert.ok(!reasons(mk({ cbs: { 'B>A': [{ class: 'event' }] } }), 'A', 'B').includes('claimed'))
  const ctx = mk({ ideals: { A: { x: 1 }, B: { x: -1 } } }); assert.ok(suspicionParts(ctx, 'A', 'B').filter(x => x.value < 0).reduce((s, x) => s - x.value, 0) <= RIVAL_DEFAULTS['rival.cap'] + 1e-9)
  assert.ok(reasons(mk(), 'A', 'B').includes('common-cause'), 'both fear C'); assert.ok(suspicion(mk(), 'A', 'B') < suspicion(mk({ power: { A: 1, B: 1, C: 1, D: 1 } }), 'A', 'B')); assert.ok(suspicion(mk(), 'A', 'B') >= 0) })

test('a landless Country is nobody\'s counterpart', () => {
  const ctx = mk(); ctx.state.countries.D.landless = true
  assert.deepEqual(suspicionParts(ctx, 'A', 'D'), []); assert.equal(commitment(ctx, 'A', 'D', pact('A', 'D')), 0) })

test('price: each further ally is dearer, a neutrality pact weighs less than a promise to fight, the guaranteed side pays nothing', () => {
  const load = treaties => commitmentParts(mk({ treaties }), 'A', 'B', pact('A', 'B')).load
  assert.equal(Math.abs(load([])), 0); assert.ok(load([ally('t', 'A', 'D')]) < load([ally('t', 'A', 'D', 'BenevolentNeutrality')])); assert.ok(load([ally('t', 'A', 'D'), ally('u', 'A', 'C')]) < load([ally('t', 'A', 'D')]))
  const g = { ...pact('A', 'B', 'Guarantee'), guarantor: 'A' }; assert.equal(commitment(mk(), 'B', 'A', g), 0); assert.ok(commitmentParts(mk(), 'A', 'B', g).base < 0) })

test('price: small neighbours of a giant sign a pact, strangers do not, and goodwill can win them over', () => {
  const ctx = mk(); assert.equal(wouldSign(ctx, 'A', pact('B', 'A')), true); assert.equal(wouldSign(ctx, 'A', pact('D', 'A')), commitment(ctx, 'A', 'D', pact('D', 'A')) + 0.7 > 0)
  const cold = mk({ power: { A: 1, B: 1, C: 1, D: 1 } }); cold.ruleset.tuning['price.base'] = { value: 0.9 }; assert.equal(wouldSign(cold, 'A', pact('D', 'A')), false)
  cold.state.diplomacy.goodwill['A>D'] = 2; assert.equal(wouldSign(cold, 'A', pact('D', 'A')), true) })

test('upkeep: both allies pay a share of their income, the guaranteed side none, and an unpaid ally thinks worse of the debtor', async () => {
  const c = new EngineClient(); await c.init(await readPackage(readJson, 'scenarios/demo'), await readJson('data/ruleset.json')); delete c.ruleset.aiDiplomacy; delete c.ruleset.aiPolity; await c.endTurn()
  const ctx = c.viewCtx(), D = ctx.state.diplomacy, G = ctx.state.admin.governments, [a, b] = ['vantiria', 'kerinia']
  D.treaties = [ally('t', a, b)]; const due = keepOf(ctx, a, D.treaties[0]); assert.ok(due > 0)
  assert.equal(keepOf(ctx, b, { ...ally('g', a, b, 'Guarantee'), guarantor: a }), 0)
  G[a].ledger = due * 2; G[b].ledger = 0; payAlliances(ctx); assert.ok(Math.abs(G[a].ledger - due) < 1e-6)
  assert.ok((D.leverage[`${a}>${b}`]?.mods ?? []).some(m => m.reason === 'unpaid-alliance' && m.value < 0)); assert.ok(!(D.leverage[`${b}>${a}`]?.mods ?? []).some(m => m.reason === 'unpaid-alliance')) })

test('the player sees the same opinion the AI acts on, with its standing reasons', async () => {
  const c = new EngineClient(); await c.init(await readPackage(readJson, 'scenarios/demo'), await readJson('data/ruleset.json'))
  const ctx = c.viewCtx(), o = diplomacyReadouts.opinionBreakdown(c, ctx, { observer: 'kerinia', country: 'vantiria' })
  assert.equal(o.belief, regard(ctx, 'kerinia', 'vantiria')); assert.ok(Math.abs(o.conduct.reduce((s, r) => s + r.value, 0) - o.belief) < 1e-6 || suspicion(ctx, 'kerinia', 'vantiria') === 0)
  assert.ok(o.conduct.every(r => r.label), 'every reason has words') })

test('AI: a tariff on a rival, an embargo on a bitter one, and the worst alliance is given up', () => {
  const ctx = mk({ power: { A: 1, B: 1, C: 1, D: 1 } })
  const think = v => { ctx.state.diplomacy.leverage['A>B'] = { baseline: v, mods: [] } }, mine = t => aiRivalryOrders(ctx).filter(o => o.actor.country === 'A' && o.type === t && (o.params.target ?? 'B') === 'B')
  think(0); assert.equal(mine('imposeTariff').length, 0); think(-0.8); assert.equal(mine('imposeTariff').length, 1); assert.equal(mine('imposeSanction').length, 0); think(-2); assert.equal(mine('imposeSanction').length, 1)
  ctx.state.diplomacy.treaties = [ally('t1', 'A', 'B')]; think(0); ctx.ruleset.tuning['price.base'] = { value: 3 }
  const gone = [0, 1, 2, 3, 4].flatMap(i => { ctx.state.meta.turn = 20 + i; return aiRivalryOrders(ctx).filter(o => o.type === 'denounceTreaty') }); assert.ok(gone.length >= 1 && gone.every(o => o.params.id === 't1'))
  ctx.state.diplomacy.treaties[0].since = 19; assert.ok(![20, 21, 22, 23, 24].some(t => { ctx.state.meta.turn = t; return aiRivalryOrders(ctx).some(o => o.type === 'denounceTreaty') }), 'a young alliance stands') })

test('AI: war against a rival needs a border, a cause, good odds, rest and a few turns of grace', () => {
  const rd = { turn: () => 20, rival: () => true, borders: () => true, cbs: () => [{ recognised: true }], warForbidden: () => false, atWar: () => false, peaceFor: () => Infinity, odds: () => 0.5 }, ctx = { ruleset: {} }, at = x => strikeOdds(ctx, 'A', 'B', { ...rd, ...x })
  assert.equal(at({}), 0.5); for (const x of [{ turn: () => 2 }, { rival: () => false }, { borders: () => false }, { cbs: () => [] }, { peaceFor: () => 3 }, { odds: () => 0.05 }, { atWar: () => true }]) assert.equal(at(x), 0) })

test('AI: rebels abroad are guaranteed only by a rival of their Country, at good odds, and by one patron', () => {
  const run = mood => { const ctx = mk({ power: { A: 3, B: 1, C: 6, D: 1 }, titular: { A: ['v'], C: ['v'] } }), D = ctx.state.diplomacy
    ctx.state.war.blocs = { rb: { id: 'rb', country: 'B', status: 'active' } }; ctx.state.polity = { cells: { k: { nation: 'v', population: 10, flags: { rebel: 'rb' } } } }; D.recognition = { rb: { recognizers: ['A', 'C'] } }
    for (const x of ['A', 'C']) D.leverage[`${x}>B`] = { baseline: mood, mods: [] }
    ctx.derive.diplomacy.regard = undefined; return simpleDiplomacyOrders(ctx).filter(o => o.type === 'proposeTreaty') }
  assert.equal(run(1).length, 0); assert.equal(run(-2.5).length, 1) })

test('a war that drags on makes both sides readier for peace', async () => {
  const c = new EngineClient(); await c.init(await readPackage(readJson, 'scenarios/demo'), await readJson('data/ruleset.json'))
  const ctx = c.viewCtx(), S = ctx.state, ready = (side, enemy, turn) => { S.meta.turn = turn; return peaceEvaluation(ctx, side, enemy, {}) }; S.war.wars = [{ id: 'w', a: 'vantiria', b: 'kerinia', active: true, startedTurn: 0 }]
  for (const [x, y] of [['vantiria', 'kerinia'], ['kerinia', 'vantiria']]) { const early = ready(x, y, 1); assert.equal(ready(x, y, 10), early); const later = ready(x, y, 20); assert.ok(later > early); assert.ok(ready(x, y, 30) > later) } })

test('the ruleset carries every number, equal to the defaults in code', async () => {
  const T = (await readJson('data/ruleset.json')).tuning; for (const [k, v] of Object.entries({ ...RIVAL_DEFAULTS, ...AI_RIVALRY_DEFAULTS, ...DRAG_DEFAULTS })) assert.equal(T[k]?.value, v, k) })
