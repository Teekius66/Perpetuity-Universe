// Requests (kb internal_politics, Requests; designer 2026-12-27): people who comply but want a better life ask for it; it costs nothing to ignore them, and a debate takes them up only when nothing urgent is open.
import test from 'node:test'
import assert from 'node:assert/strict'
import { makeCtx } from '../src/engine/engine.js'
import { step5 } from '../src/modules/polity/step.js'
import { step6, urgent } from '../src/modules/administration/step.js'
import { openDebates } from '../src/modules/administration/queue.js'
import { adoptPackage } from '../src/modules/administration/decision.js'
import { slateReadout } from '../src/modules/administration/module.js'
import { ruleset, modules, registry, makeState } from './fixtures.js'

const KEY = 'A|comfort|request', V = 'v|peasants|r1', K = 'k|peasants|r1'
/** Two groups who want more comfort, both well under their compliance. */
function world(grievance = { comfort: 0.2 }) {
  const s = makeState(); for (const k of [V, K]) { s.polity.cells[k].grievance = { ...grievance }; s.polity.cells[k].satisfaction = { subsistence: 1, comfort: 1, luxury: 1 } }
  const ctx = makeCtx(s, ruleset, { modules, registry, start: s }); s.admin.governments.A.coordinationSupply = 1000; return { s, ctx, g: s.admin.governments.A } }
/** One group starves and hates the Government: an urgent Question. */
const press = ({ s, ctx }) => { const c = s.polity.cells[V]; c.grievance = { subsistence: 1 }; c.opinionGovMods = [{ id: 't', value: -5, decay: { kind: 'exp', rateKey: 'opinion.modDecay' }, turn: 1 }]; ctx.bump() }
const listed = g => g.attention.map(a => a.questionKey)

test('a grievance under compliance raises one Request per Country and need; a small one raises none; above compliance it is a Question instead', () => {
  const { s, ctx } = world(), [r, ...rest] = ctx.derive.polity.requests()
  assert.equal(rest.length, 0); assert.equal(r.key, KEY); assert.equal(r.tier, 'request'); assert.equal(r.cells.length, 2); assert.ok(Math.abs(r.gap - 0.2) < 1e-9); assert.equal(ctx.derive.polity.factionQuestions().length, 0)
  for (const k of [V, K]) s.polity.cells[k].grievance.comfort = 0.05; ctx.bump(); assert.deepEqual(ctx.derive.polity.requests(), [])
  s.polity.cells[V].grievance.comfort = 1; s.polity.cells[K].grievance.comfort = 0.2; ctx.bump()
  assert.deepEqual(ctx.derive.polity.factionQuestions().map(q => q.key), ['A|comfort']); assert.deepEqual(ctx.derive.polity.requests(), [], 'the Question speaks for the need: no Request beside it')
})

test('a Request is put on the slate and debated only while no urgent Question is live', () => {
  const { s, ctx, g } = world(); step6(ctx); assert.deepEqual(listed(g), [KEY]); openDebates(ctx); assert.ok(s.polity.debate[KEY])
  const b = world(); press(b)
  const q = b.ctx.derive.polity.factionQuestions()[0]; assert.ok(['existential', 'structural'].includes(q.tier)); assert.equal(urgent(b.ctx, q), true); step6(b.ctx); assert.deepEqual(listed(b.g), [q.key])
  assert.equal(slateReadout(b.ctx, 'A').questions.find(x => x.key === KEY).status, 'request')
  ;(b.s.polity.debate ??= {})[q.key] = { since: 1, duration: 1, decided: { turn: 1 } }; b.ctx.bump(); step6(b.ctx); assert.ok(listed(b.g).includes(KEY), 'an answered Question is no longer urgent')
})

test('the debate of a Request holds no slot against a Question', () => {
  const { s, ctx, g } = world(); step6(ctx); openDebates(ctx); assert.ok(s.polity.debate[KEY])
  press({ s, ctx }); step6(ctx); openDebates(ctx); const q = ctx.derive.polity.factionQuestions()[0]
  assert.ok(s.polity.debate[q.key]); assert.ok(!s.polity.debate[q.key].bypass || q.tier === 'existential'); assert.ok(s.polity.debate[KEY], 'and it goes on'); assert.ok(listed(g).includes(q.key))
})

test('a Request that is ignored to the end of its debate, or refused, leaves no grievance; it never escalates and can be raised again later', () => {
  const { s, ctx } = world(); step6(ctx); openDebates(ctx); const before = JSON.stringify([V, K].map(k => s.polity.cells[k].fairnessMods ?? [])), d = s.polity.debate[KEY]
  s.meta.turn = d.since + d.duration + 1; s.admin.governments.A.attention = []; ctx.bump(); step5(ctx)
  assert.equal(s.polity.debate[KEY]?.expired, true); assert.equal(JSON.stringify([V, K].map(k => s.polity.cells[k].fairnessMods ?? [])), before); assert.equal(Object.keys(s.polity.rung ?? {}).some(k => k.endsWith('|comfort') && s.polity.rung[k] > 0), false)
  s.meta.turn += 5; ctx.bump(); step5(ctx); assert.equal(s.polity.debate[KEY], undefined)
  const w = world(); step6(w.ctx); openDebates(w.ctx); const byKey = Object.fromEntries(w.ctx.derive.polity.topics().map(q => [q.key, q])), other = [{ type: 'setTariff', params: { good: 'Grain', rate: 0.1 } }]
  adoptPackage(w.ctx, { country: 'A', proposal: { acts: other }, debates: [{ key: KEY, d: w.s.polity.debate[KEY] }], byKey }); assert.equal(w.s.polity.debate[KEY].decided.unaddressed, undefined); assert.ok([V, K].every(k => !(w.s.polity.cells[k].fairnessMods ?? []).some(m => m.source === 'debate')))
})
