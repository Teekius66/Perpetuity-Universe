// Share of the levy called up per Region (war__kb: Levy, Standing Army and Mobilization), its readout, and the names of Battle Plans.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readPackage } from '../src/data/loaders/readPackage.js'
import { EngineClient } from '../src/client/engineClient.js'
import { mobilizationPlan } from '../src/modules/war/mobilization.js'
import { planName } from '../src/modules/war/plans.js'
import { describeOrder } from '../src/ui/forms.js'
const readJson = async path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url)))
const V = { kind: 'government', country: 'vantiria' }, menOf = plan => plan.reduce((s, g) => s + g.men, 0)
const boot = async () => { const rs = await readJson('data/ruleset.json'); rs.tuning['mig.rate'] = { value: 0 }; rs.tuning['pop.growth'] = { value: 0 }
  const c = new EngineClient(); await c.init(await readPackage(readJson, 'scenarios/demo'), rs)
  c.state.polity.law.vantiria.duties.Levy = [{ scope: { kind: 'empire' }, value: 0.5, declaredTurn: 0, seq: 1 }]
  for (const w of Object.values(c.state.economy.warehouses)) (w.stock ??= {})['Cold Weapons'] = 1e6
  return c }
const regionsOf = c => mobilizationPlan(c.ctx(), 'vantiria', { kind: 'empire' }).map(g => g.region)
const scope = region => ({ kind: 'region', region })

test('a share calls up that part of a Region\'s levy; the readout, the plan and the army agree', async () => {
  const c = await boot(), [region] = regionsOf(c), full = menOf(mobilizationPlan(c.ctx(), 'vantiria', scope(region))), half = menOf(mobilizationPlan(c.ctx(), 'vantiria', scope(region), 0.5))
  assert.ok(full > 20); assert.ok(half > 0 && half === Math.round(full / 2), `${half} of ${full}`)
  const { lines: [line], total } = await c.query('mobilization', { country: 'vantiria', levies: [{ scope: scope(region), share: 0.5 }] })
  assert.equal(line.men, half); assert.equal(line.owed, full); assert.equal(total.after, total.now + half)
  await c.submit({ actor: V, type: 'mobilize', params: { scope: scope(region), share: 0.5 } }); const { report } = await c.endTurn(); assert.deepEqual(report.rejected, [])
  const mustered = Object.values(c.state.war.armies).filter(a => a.owner === 'vantiria').flatMap(a => a.units).reduce((s, id) => s + c.state.war.units[id].mustered, 0); assert.ok(Math.abs(mustered - half) <= 1, `${mustered} vs ${half}`)
})

test('each Region takes its own share; scarce Cold Weapons limit the men after the share', async () => {
  const c = await boot(), [a, b] = regionsOf(c); assert.ok(b, 'two Regions owe a levy')
  const q = await c.query('mobilization', { country: 'vantiria', levies: [{ scope: scope(a), share: 1 }, { scope: scope(b), share: 0.25 }] })
  assert.equal(q.lines[0].men, menOf(mobilizationPlan(c.ctx(), 'vantiria', scope(a)))); assert.equal(q.lines[1].men, menOf(mobilizationPlan(c.ctx(), 'vantiria', scope(b), 0.25))); assert.equal(q.total.men, q.lines[0].men + q.lines[1].men)
  for (const w of Object.values(c.state.economy.warehouses)) w.stock['Cold Weapons'] = 0
  c.version++; const none = (await c.query('mobilization', { country: 'vantiria', levies: [{ scope: scope(a), share: 1 }] })).lines[0]
  if (!none.men) assert.match(none.why, /Cold Weapons/); assert.ok(none.men < q.lines[0].men)
})

test('repeated orders never call up more than the full levy; men sent home can be called again', async () => {
  const c = await boot(), [region] = regionsOf(c), left = () => menOf(mobilizationPlan(c.ctx(), 'vantiria', scope(region))), full = left()
  const serving = () => Object.values(c.state.war.units).reduce((s, u) => s + u.n, 0), order = async (type, params = {}) => { await c.submit({ actor: V, type, params: { scope: scope(region), ...params } }); return (await c.endTurn()).report }
  await order('mobilize', { share: 0.5 }); const half = serving(); assert.ok(Math.abs(left() + half - full) <= full * 0.1 + 2, `${half} serving, ${left()} left of ${full}`)
  await order('mobilize'); for (let i = 0; i < 3; i++) await order('mobilize'); assert.ok(serving() <= full * 1.05 + 1, `${serving()} of ${full}`)
  await order('demobilize'); assert.ok(left() > full * 0.9)
})

test('a share outside (0, 1] is refused; none given means the whole levy', async () => {
  const c = await boot(), [region] = regionsOf(c), check = share => c.registry.get('mobilize').validate(c.ctx(), { actor: V, params: { scope: scope(region), ...(share === undefined ? {} : { share }) } }).ok
  assert.deepEqual([0, -0.1, 1.1, '0.5', null].map(check), [false, false, false, false, false]); assert.deepEqual([undefined, 0.3, 1].map(check), [true, true, true])
  assert.equal(describeOrder({ type: 'mobilize', params: { scope: scope('North'), share: 0.35, armor: 0 } }), 'Mobilize North: 35% of the levy')
})

test('a Battle Plan is named when made and renamed later; a new goal keeps the name, an empty name drops it', async () => {
  const c = await boot(), id = 'bp.vantiria.1', set = params => c.submit({ actor: V, type: 'setBattlePlan', params: { planId: id, objective: 'defend_country', target: null, setting: 'balanced', ...params } }), plan = () => c.state.war.plans[id]
  await set({}); assert.equal(planName(plan()), 'Battle plan 1')
  await set({ name: '  Hold the river ' }); assert.equal(planName(plan()), 'Hold the river')
  await set({ objective: 'defend', target: { regions: [regionsOf(c)[0]] } }); assert.equal(plan().name, 'Hold the river')
  const bad = c.registry.get('setBattlePlan').validate(c.ctx(), { actor: V, params: { planId: id, objective: 'defend_country', target: null, setting: 'balanced', name: 'x'.repeat(41) } }); assert.equal(bad.ok, false)
  await set({ name: '' }); assert.equal(plan().name, undefined)
})
