// Calls to war, interventions, the exclusion of Dependency and Confederation, and terms sent without a signature (round 22, 2026-12-29).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, existsSync } from 'node:fs'
import { EngineClient } from '../src/client/engineClient.js'
import { readPackage } from '../src/data/loaders/readPackage.js'
import { installTreaty } from '../src/modules/diplomacy/treaties.js'
import { checkTerm } from '../src/modules/diplomacy/negotiation.js'
import { resolveCalls, joinFault, callWeight } from '../src/modules/diplomacy/warCalls.js'
import { validate } from '../src/engine/engine.js'
import { actsDesk } from '../src/client/foreignActs.js'
import { problemsOf } from '../src/client/problems.js'
import { bundleOf, blankTalks } from '../src/client/negotiationScreen.js'
const rj = async p => JSON.parse(readFileSync(p)), gov = c => ({ kind: 'government', country: c })
async function boot() { const c = new EngineClient(); await c.init(await readPackage(rj, 'scenarios/demo'), await rj('data/ruleset.json')); return c }
/** me = the player, ally, foe: three Countries of a scenario, with no treaty between them, and a war of `a` on `b`. */
async function stage(war) {
  const c = await boot(), S = c.state, me = S.player; for (const id of ['x1', 'x2']) if (Object.keys(S.countries).length < 3) S.countries[id] = structuredClone(S.countries[Object.keys(S.countries).find(k => k !== me)]), S.countries[id].name = id, S.admin.governments[id] ??= { ledger: 100, inventory: {} }
  const [ally, foe] = Object.keys(S.countries).filter(k => k !== me); S.diplomacy.treaties = []; S.war.wars = []
  const who = { me, ally, foe }; S.war.wars.push({ id: 'w', a: who[war[0]], b: who[war[1]], active: true, startedTurn: 1 }); c._view = null
  const ctx = c.ctx(); return { c, ctx, S: ctx.state, me, ally, foe } }
const pact = (ctx, a, b, tier = 'Defensive') => installTreaty(ctx, { kind: 'Alliance', tier, parties: [a, b], axes: [] })
const act = (ctx, type, country, params) => { const a = { id: type, type, actor: gov(country), params }, v = validate(ctx, a); if (v.ok) { ctx.registry.get(type).apply(ctx, a); ctx.bump() } return v }

test('a call: only between Countries with a bond; an AI ally that weighs it well fights beside the caller, else the caller believes it less', async () => {
  const { ctx, S, me, ally, foe } = await stage(['foe', 'me']); assert.ok(!act(ctx, 'callToWar', me, { target: ally, war: 'w' }).ok, 'no bond')
  pact(ctx, me, ally, 'BenevolentNeutrality'); assert.ok(joinFault(ctx, ally, me, 'w'), 'a promise of neutrality is no bond'); pact(ctx, me, ally, 'StandingOffensive')
  assert.ok(act(ctx, 'callToWar', me, { target: ally, war: 'w' }).ok); assert.ok(!act(ctx, 'callToWar', me, { target: ally, war: 'w' }).ok, 'not twice')
  ctx.ruleset.tuning['call.yes'] = { value: 99 }; resolveCalls(ctx); assert.equal(S.diplomacy.calls[0].state, 'refused'); assert.ok(S.diplomacy.leverage[`${me}>${ally}`].mods.some(m => m.reason === 'refused-call' && m.value < 0))
  S.diplomacy.calls = []; ctx.ruleset.tuning['call.yes'] = { value: -99 }; act(ctx, 'callToWar', me, { target: ally, war: 'w' }); resolveCalls(ctx)
  if (S.diplomacy.calls[0].reason !== 'veto') { const w = S.war.wars.at(-1); assert.deepEqual([w.a, w.b, w.chainedFrom, w.active], [foe, ally, 'w', false]); assert.equal(S.diplomacy.calls[0].state, 'joined') }
  assert.equal(callWeight(ctx, me, ally, 'w').parts.find(p => p.id === 'attacked').value > 0, true) })

test('the player is asked: the call waits, is a problem to solve, counts as refused when it lapses, and Accept enters the war', async () => {
  const { c, ctx, S, me, ally, foe } = await stage(['foe', 'ally']); pact(ctx, me, ally); assert.ok(act(ctx, 'callToWar', ally, { target: me, war: 'w' }).ok); const id = S.diplomacy.calls[0].id
  resolveCalls(ctx); assert.equal(S.diplomacy.calls[0].state, 'open'); assert.ok((c.state = S, c._view = null, problemsOf(c, me)).some(p => p.screen[0] === 'war'))
  c.state = S; c._view = null; const desk = await c.query('warDesk', { country: me }); assert.equal(desk.calls[0].id, id); assert.equal(desk.others[0].help[0].id, ally)
  assert.ok(act(ctx, 'answerCall', me, { id, accept: true }).ok); resolveCalls(ctx); assert.ok(S.war.wars.some(w => w.joined === me && [w.a, w.b].includes(foe)))
  S.diplomacy.calls = [{ id: 'k', by: ally, to: me, war: 'w', turn: -99, state: 'open' }]; S.war.wars.length = 1; resolveCalls(ctx); assert.equal(S.diplomacy.calls[0].state, 'refused') })

test('Intervene in war: gated by the war Veto, offered on the screen, barred by a treaty with the enemy', async () => {
  const { c, ctx, S, me, ally, foe } = await stage(['foe', 'ally']); pact(ctx, me, ally); assert.equal(ctx.registry.get('interveneInWar').gateDomain(), 'war')
  c.state = structuredClone(S); c._view = null; assert.equal(actsDesk(c, { country: me, target: ally }).offers.find(o => o.id === 'intervene:w').blocked, null)
  const bar = pact(ctx, me, foe); assert.match(validate(ctx, { id: 'i', type: 'interveneInWar', actor: gov(me), params: { target: ally, war: 'w' } }).reasons[0], /treaty forbids/); bar.status = 'ended'; ctx.bump()
  assert.ok(act(ctx, 'interveneInWar', me, { target: ally, war: 'w' }).ok); const w = S.war.wars.at(-1); assert.deepEqual([w.a, w.b], [foe, me]) })

test('Dependency and Confederation exclude each other: the later one replaces the other, and both cannot lie on one table', async () => {
  const { ctx, S, me, ally, foe } = await stage(['foe', 'me']), dep = { kind: 'Dependency', overlord: me, subject: ally, axes: [] }, conf = { kind: 'Confederation', parties: [ally, me], axes: [], spheres: [], duties: [] }
  const other = installTreaty(ctx, { ...conf, parties: [ally, foe] }), d = installTreaty(ctx, dep), k = installTreaty(ctx, conf); assert.equal(d.status, 'replaced'); assert.equal(k.status, 'active')
  installTreaty(ctx, dep); assert.equal(k.status, 'replaced'); assert.equal(other.status, 'active', 'a third Country is not concerned'); assert.ok(!S.diplomacy.cbs.some(c => c.reason === 'broken-treaty'))
  const n = { id: 'n', kind: 'treaty', a: me, b: ally, terms: { a: [{ id: 't', by: me, spec: dep }], b: [] }, accepted: {} }; assert.match(checkTerm(ctx, n, me, conf).reasons[0], /exclude each other/) })

test('no scenario starts with a Dependency and a Confederation between the same two Countries', () => {
  for (const s of readdirSync('scenarios')) for (const f of [`scenarios/${s}/relations.json`, `scenarios/${s}/${s}_bundle.json`]) { if (!existsSync(f)) continue
    const j = JSON.parse(readFileSync(f)), r = j.docs?.relations ?? j, pair = l => [...l].sort().join('|'), T = r.treaties ?? [], conf = [...(r.confederations ?? []), ...T.filter(t => t.kind === 'Confederation')].map(t => pair(t.parties))
    for (const t of T.filter(t => t.kind === 'Dependency')) assert.ok(!conf.includes(pair([t.overlord, t.subject])), `${f}: ${t.overlord}, ${t.subject}`) } })

test('Sign the table: terms sent without the tick leave the table unsigned', async () => {
  const { ctx, S, me, ally } = await stage(['foe', 'me']), put = [{ kind: 'Cooperation', cooperation: ['trade'], axes: [] }]
  const send = p => { S.diplomacy.negotiations = {}; assert.ok(act(ctx, 'sendTerms', me, { with: ally, put, ...p }).ok); return Object.values(S.diplomacy.negotiations)[0].accepted.a }
  assert.equal(send({}), true); assert.equal(send({ sign: false }), false)
  const list = [{ id: 'o', build: () => put[0], fields: () => [] }], draft = { ...blankTalks(), items: [{ uid: 1, offer: 'o', values: {} }] }
  assert.equal('sign' in bundleOf(draft, list, { with: ally }, me, ally, false).params, false); assert.equal(bundleOf({ ...draft, unsigned: true }, list, { with: ally }, me, ally, false).params.sign, false) })
