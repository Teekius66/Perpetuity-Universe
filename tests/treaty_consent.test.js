// Consent of the overlord and the confederates to a new Dependency or Confederation; Leave talks from a row; the hold time as a setting (round 23, 2026-12-30).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { EngineClient } from '../src/client/engineClient.js'
import { readPackage } from '../src/data/loaders/readPackage.js'
import { installTreaty } from '../src/modules/diplomacy/treaties.js'
import { checkTerm, resolveNegotiations } from '../src/modules/diplomacy/negotiation.js'
import { consentTo, guardians, openConsents, expireConsents } from '../src/modules/diplomacy/consent.js'
import { leaveState, acceptState } from '../src/client/negotiationScreen.js'
import { problemsOf } from '../src/client/problems.js'
import { validate } from '../src/engine/engine.js'
import { setting, holdSeconds } from '../src/client/settings.js'
const rj = async p => JSON.parse(readFileSync(p)), gov = c => ({ kind: 'government', country: c })
/** The player `venz` and three AI Countries without treaties or wars. */
async function stage() {
  const c = new EngineClient(); await c.init(await readPackage(rj, 'scenarios/elental_balance'), await rj('data/ruleset.json')); c.state.diplomacy.treaties = []; c.state.war.wars = []; c._view = null
  const ctx = c.ctx(); return { c, ctx, S: ctx.state, me: 'venz', x: 'morvane', y: 'calvessa', z: 'drosk' } }
const dep = (overlord, subject, from = overlord) => ({ kind: 'Dependency', overlord, subject, axes: [], from, to: from === overlord ? subject : overlord })
const conf = (from, to) => ({ kind: 'Confederation', from, to, parties: [from, to], axes: [], spheres: [], duties: [] })
const tune = (ctx, k, v) => { ctx.ruleset.tuning[k] = { value: v } }
const act = (ctx, type, country, params) => { const a = { id: type, type, actor: gov(country), params }, v = validate(ctx, a); if (v.ok) { ctx.registry.get(type).apply(ctx, a); ctx.bump() } return v }

test('who is asked: the overlord of the Country that enters, and its confederates; never the two sides', async () => {
  const { ctx, me, x, y, z } = await stage(); installTreaty(ctx, dep(x, y)); const who = p => guardians(ctx, p).map(g => `${g.to}:${g.bond}`)
  assert.deepEqual(who(dep(z, y)), [`${x}:Dependency`]); assert.deepEqual(who(conf(z, y)), [`${x}:Dependency`]); assert.deepEqual(who(conf(x, y)), [], 'it signs itself'); assert.deepEqual(who(dep(y, z)), [], 'taking a dependency is its own affair')
  installTreaty(ctx, conf(y, me)); assert.deepEqual(who(dep(z, y)).sort(), [`${x}:Dependency`, `${me}:Confederation`]) })

test('an AI overlord decides at once: a refusal bars the term, a consent moves the dependency without a breach', async () => {
  const { ctx, S, x, y, z } = await stage(), old = installTreaty(ctx, dep(x, y)), n = { id: 'n', kind: 'treaty', a: z, b: y, terms: { a: [], b: [] }, accepted: {} }
  tune(ctx, 'consent.release', 99); assert.match(checkTerm(ctx, n, z, dep(z, y)).reasons[0], /overlord of .* does not agree/)
  tune(ctx, 'consent.release', -99); assert.ok(checkTerm(ctx, n, z, dep(z, y)).ok); const t = installTreaty(ctx, dep(z, y)); assert.deepEqual([old.status, t.status], ['replaced', 'active']); assert.ok(!S.diplomacy.cbs.some(c => c.reason === 'broken-treaty'))
  S.war.wars.push({ id: 'w', a: z, b: x, active: true }); assert.equal(consentTo(ctx, dep(x, y)).ok, false, 'never to a treaty with its enemy'); assert.equal(consentTo(ctx, dep(x, y), true).ok, true, 'a beaten Country asks nobody') })

test('the player is asked: signed talks wait, the answer decides them, silence is a refusal', async () => {
  const { c, ctx, S, me, x, y } = await stage()
  const talks = async answer => { S.diplomacy.treaties = []; S.diplomacy.consents = []; S.diplomacy.leverage[`${x}>${me}`] = { baseline: 0, mods: [] }; ctx.bump(); installTreaty(ctx, dep(me, x)); const spec = conf(y, x)
    const n = S.diplomacy.negotiations.k = { id: 'k', kind: 'treaty', a: y, b: x, state: 'open', opened: S.meta.turn, terms: { a: [{ id: 't', by: y, spec, turn: S.meta.turn }], b: [] }, accepted: { a: true, b: true }, walkout: { a: -99, b: -99 } }
    resolveNegotiations(ctx); assert.equal(n.state, 'open'); resolveNegotiations(ctx); const q = openConsents(ctx, me); assert.equal(q.length, 1, 'asked once'); assert.deepEqual([q[0].of, q[0].with], [x, y])
    c.state = S; c._view = null; assert.ok(problemsOf(c, me).some(p => p.screen[0] === 'consents'))
    if (answer === null) S.diplomacy.consents[0].turn = -99; else assert.ok(act(ctx, 'answerConsent', me, { id: q[0].id, accept: answer }).ok)
    resolveNegotiations(ctx); assert.equal(n.state, 'concluded'); return n.result[0] }
  const yes = await talks(true); assert.ok(yes.installed || /Veto|consent withheld/.test(yes.reason), yes.reason); assert.match((await talks(false)).reason, /does not agree/); assert.ok(S.diplomacy.leverage[`${x}>${me}`].mods.some(m => m.value < 0))
  assert.match((await talks(null)).reason, /does not agree/); expireConsents(ctx); assert.deepEqual(S.diplomacy.consents, []) })

test('Leave talks from a row, and the reason why a treaty cannot be accepted', async () => {
  const { c, ctx, S, me, x, y } = await stage(); S.diplomacy.negotiations = {}; const n = S.diplomacy.negotiations.k = { id: 'k', kind: 'treaty', a: x, b: me, state: 'open', opened: 0, terms: { a: [], b: [] }, accepted: { a: true, b: false }, walkout: { a: 0, b: 0 } }
  tune(ctx, 'consent.join', 99); installTreaty(ctx, conf(y, x)); n.terms.a.push({ id: 't', by: x, spec: conf(x, me), turn: 0 }); c.ruleset.tuning['consent.join'] = { value: 99 }; c.state = S; c._view = null
  assert.match(acceptState(c, { country: me, id: 'k' }).reason, /in a confederation with/); assert.equal(leaveState(c, { country: me, id: 'k' }).ok, true)
  assert.ok(act(ctx, 'withdrawNegotiation', me, { id: 'k' }).ok); assert.equal(n.state, 'withdrawn'); c._view = null; assert.equal(leaveState(c, { country: me, id: 'k' }).ok, false) })

test('the hold time is a setting: 0.8 seconds', () => { assert.equal(setting('holdMs'), 800); assert.equal(holdSeconds(), 0.8) })
