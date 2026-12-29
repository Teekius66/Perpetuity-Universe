// Slice 3b follow-up (2026-11-19): free colonization (a standing commitment) and the first consumer of the Administration slate (a Question that is addressed does not escalate for the length of a debate).
import test from 'node:test'
import assert from 'node:assert/strict'
import { makeCtx } from '../src/engine/engine.js'
import { stepMigration, colonizeIncentive, colonizeTargets, colonizeForecast, endColonization } from '../src/modules/worldmap/migration.js'
import { registerWorldmapActions } from '../src/modules/worldmap/actions.js'
import { updateMomentum } from '../src/modules/polity/step.js'
import { tuning, ruleset, modules, registry, makeState } from './fixtures.js'
registerWorldmapActions(registry)
const mkCtx = s => makeCtx(s, ruleset, { modules, registry, start: s })
const close = (a, b, m = '') => assert.ok(Math.abs(a - b) < 1e-6, `${m} ${a} vs ${b}`)
const cell = (s, n) => s.polity.cells[`${n}|peasants|r1`]

// ------------------------------------------------------------------ free colonization
// one Region, p:0..2 settled with 250 v + 250 k each, p:3,0 an owned Wasteland province next to p:2,0 (the cells' populations agree with the presence)
function frontier() {
  const s = makeState({ pop: 750 })
  for (const p of ['p:0,0', 'p:1,0', 'p:2,0']) s.nations.presence[p] = { v: 250, k: 250 }
  s.nations.presence['p:3,0'] = {}; Object.assign(s.world.provinces['p:3,0'], { habitability: 'Wasteland', population: 0 })
  return s }
const order = (id, type, params) => ({ id, type, actor: { kind: 'government', country: 'A' }, params })
const commit = (ctx, incentive, id = 'c1') => registry.get('freeColonization').apply(ctx, order(id, 'freeColonization', { incentive }))

test('free colonization: without the commitment only the frontier pull acts; with it the pull rises and each arriving settler is paid from the Government ledger to the arriving cells', () => {
  const a = frontier(); stepMigration(mkCtx(a))
  close(a.world.provinces['p:3,0'].population, 1); close(a.admin.governments.A.ledger, 100)                    // 250 x 0.02 x 0.1 = 0.5 per Nation, nobody paid
  const s = frontier(), ctx = mkCtx(s); commit(ctx, 1); assert.equal(s.commitments.filter(c => c.type === 'freeColonization').length, 1); close(colonizeIncentive(ctx, 'A'), 1)
  const done = stepMigration(ctx); assert.ok(done.length >= 2 && done.every(f => f.to === 'p:3,0' && f.frontier))
  close(s.world.provinces['p:3,0'].population, 11); close(s.nations.presence['p:3,0'].v, 5.5)                     // 250 x 0.02 x (0.1 + 1 x 1) = 5.5 per Nation
  close(s.admin.governments.A.ledger, 89); close(cell(s, 'v').wealth, 55.5); close(cell(s, 'k').wealth, 55.5)    // 5.5 x incentive 1 x costPerSettler 1 per Nation
  close(s.admin.governments.A.ledger + cell(s, 'v').wealth + cell(s, 'k').wealth, 200)                          // money moves, nothing is created
})

test('free colonization lapses while the ledger is empty; arrivals in settled provinces are never paid', () => {
  const s = frontier(); s.admin.governments.A.ledger = 0; const ctx = mkCtx(s); commit(ctx, 1); close(colonizeIncentive(ctx, 'A'), 0)
  stepMigration(ctx); close(s.world.provinces['p:3,0'].population, 1); close(s.admin.governments.A.ledger, 0); close(cell(s, 'v').wealth, 50)
})

test('free colonization: validate needs a Government order with a positive incentive; lifting removes only your own commitment', () => {
  const s = frontier(), ctx = mkCtx(s), t = registry.get('freeColonization'), lift = registry.get('liftFreeColonization')
  assert.deepEqual(t.validate(ctx, order('x', 'freeColonization', { incentive: 1 })), { ok: true })
  assert.equal(t.validate(ctx, order('x', 'freeColonization', { incentive: 0 })).ok, false)
  assert.equal(t.validate(ctx, { ...order('x', 'freeColonization', { incentive: 1 }), actor: { kind: 'cell', key: 'v|peasants|r1' } }).ok, false)
  commit(ctx, 1); assert.equal(lift.validate(ctx, order('y', 'liftFreeColonization', { id: 'nope' })).ok, false)
  assert.equal(lift.validate(ctx, { ...order('y', 'liftFreeColonization', { id: 'c1' }), actor: { kind: 'government', country: 'B' } }).ok, false)
  assert.deepEqual(lift.validate(ctx, order('y', 'liftFreeColonization', { id: 'c1' })), { ok: true })
  lift.apply(ctx, order('y', 'liftFreeColonization', { id: 'c1' })); assert.equal(s.commitments.filter(c => c.type === 'freeColonization').length, 0)
})

const fk = q => `A|${q.need}`      // the key of the faction Question a cell's claim belongs to
// ------------------------------------------------------------------ the slate's first consumer: addressed Questions do not escalate
function pressed() {
  const s = makeState(), c = cell(s, 'v'); c.grievance = { subsistence: 0.9 }; c.satisfaction = { subsistence: 0, comfort: 0, luxury: 0 }
  const ctx = mkCtx(s), q = ctx.derive.polity.questions().find(x => x.cell === 'v|peasants|r1' && x.need === 'subsistence'); assert.ok(q, 'a live Question')
  return { s, ctx, q } }

test('momentum: an unaddressed Question rises as before', () => {
  const { s, ctx, q } = pressed(); updateMomentum(ctx, q)
  close(s.polity.momentum[q.key], tuning['mom.rise'].value * q.gap); assert.equal(s.polity.debate, undefined)
})

test('momentum: listed on the slate (attention) the rise is frozen and a debate starts; when the debate ends the rise resumes although it is still listed', () => {
  const { s, ctx, q } = pressed(); s.admin.governments.A.attention = [{ questionKey: fk(q), coordinationCommitted: 10 }]
  updateMomentum(ctx, q); close(s.polity.momentum[q.key], 0); assert.equal(s.polity.debate[fk(q)].since, s.meta.turn)
  assert.equal(ctx.derive.administration.slate('A').questions.find(x => x.key === fk(q)).status, 'slate')
  s.meta.turn += 1; ctx.bump()                                                                         // the debate (question.turns.region = 1) is over, nothing resolved it
  assert.equal(ctx.derive.administration.slate('A').questions.find(x => x.key === fk(q)).status, 'unaddressed')
  updateMomentum(ctx, q); close(s.polity.momentum[q.key], tuning['mom.rise'].value * q.gap)
})

test('momentum: a routine Question in standing administration counts as addressed; the momentum it already has still decays', () => {
  const { s, ctx, q } = pressed(); s.polity.momentum[q.key] = 1; s.admin.governments.A.standing = [fk(q)]
  updateMomentum(ctx, q); close(s.polity.momentum[q.key], 1 * (1 - tuning['mom.decay'].value))
  assert.equal(ctx.derive.administration.slate('A').questions.find(x => x.key === fk(q)).status, 'standing')
})

test('slate readout: an open debate that the slate no longer lists reads as debate; a Question nobody took up is unaddressed', () => {
  const { s, ctx, q } = pressed(); s.polity.debate = { [fk(q)]: { since: s.meta.turn } }; ctx.bump()
  const r = ctx.derive.administration.slate('A'); assert.equal(r.questions.find(x => x.key === fk(q)).status, 'debate'); assert.ok(!r.unaddressed.includes(fk(q)))
  s.polity.debate = {}; ctx.bump(); assert.ok(ctx.derive.administration.slate('A').unaddressed.includes(fk(q)))
})

// ------------------------------------------------------------------ colonize one province (designer 2026-12-29)
const colonize = (ctx, incentive, id = 'q1', province = 'p:3,0') => registry.get('colonizeProvince').apply(ctx, order(id, 'colonizeProvince', { province, incentive }))
test('colonize a province: the whole Region sends settlers, each is paid by the Government; the forecast says the same; people and books stay whole', () => {
  const s = frontier(), ctx = mkCtx(s), people = Object.values(s.world.provinces).reduce((t, p) => t + p.population, 0), money = s.admin.governments.A.ledger + cell(s, 'v').wealth + cell(s, 'k').wealth
  const f = colonizeForecast(ctx, 'A', 'p:3,0', 2); colonize(ctx, 2); const done = stepMigration(ctx)
  assert.deepEqual([...new Set(done.map(x => x.from))].sort(), ['p:0,0', 'p:1,0', 'p:2,0']); assert.ok(done.every(x => x.to === 'p:3,0'))
  close(s.world.provinces['p:3,0'].population, 63); close(f.settlers, 63); close(f.cost, 126)      // three provinces x 500 x 0.02 x (0.1 + 2)
  close(Object.values(s.world.provinces).reduce((t, p) => t + p.population, 0), people); close(s.admin.governments.A.ledger + cell(s, 'v').wealth + cell(s, 'k').wealth, money); assert.ok(s.admin.governments.A.ledger >= 0) })
test('colonize a province: only the named one is paid for, a second order replaces the first, the lift ends it, and without money it rests', () => {
  const s = frontier(), ctx = mkCtx(s); colonize(ctx, 2); colonize(ctx, 3, 'q2'); assert.deepEqual(colonizeTargets(ctx), { 'p:3,0': 3 }); close(colonizeIncentive(ctx, 'A'), 0)
  s.admin.governments.A.ledger = 0; assert.deepEqual(colonizeTargets(ctx), {}); s.admin.governments.A.ledger = 100
  const lift = registry.get('liftFreeColonization'), o = order('y', 'liftFreeColonization', { id: 'q2' }); assert.deepEqual(lift.validate(ctx, o), { ok: true }); lift.apply(ctx, o); assert.deepEqual(colonizeTargets(ctx), {}) })
test('colonize a province: refused on foreign land, where nobody can settle and without room; it ends when the province is Settled, a Settled one when it is full or lost', () => {
  const s = frontier(), ctx = mkCtx(s), P = s.world.provinces, ask = (province, incentive = 2) => registry.get('colonizeProvince').validate(ctx, order('x', 'colonizeProvince', { province, incentive })), held = () => s.commitments.filter(c => c.type === 'colonizeProvince').map(c => c.params.province)
  assert.equal(ask('p:3,0').ok, true); assert.equal(ask('p:3,0', 0).ok, false); assert.equal(ask('nowhere').ok, false)
  P['p:3,0'].owner = 'B'; assert.match(ask('p:3,0').reasons[0], /another Country/); P['p:3,0'].owner = null; s.admin.governments.A.ledger = 0; assert.match(ask('p:3,0').reasons[0], /Ledger|border/); s.admin.governments.A.ledger = 100; P['p:3,0'].owner = 'A'
  Object.assign(P['p:0,0'], { maxPopulationDensity: 1, maxArea: 600 }); assert.equal(ask('p:0,0').ok, true); P['p:0,0'].maxArea = 500; assert.match(ask('p:0,0').reasons[0], /no room/); P['p:0,0'].maxArea = 600
  colonize(ctx, 2); colonize(ctx, 2, 'q2', 'p:0,0'); endColonization(ctx); assert.deepEqual(held(), ['p:3,0', 'p:0,0'])
  P['p:3,0'].habitability = 'Settled'; endColonization(ctx); assert.deepEqual(held(), ['p:0,0']); P['p:0,0'].population = 600; endColonization(ctx); assert.deepEqual(held(), []) })
