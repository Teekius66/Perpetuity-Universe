// Corvee pairs and Duties passed on: a suzerain makes its serfs, who owe it forced labour and the same Duty, fulfil its own (polity/standIn.js; internal_politics__kb, Duties passed on).
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { EngineClient } from '../src/client/engineClient.js'
import { readPackage } from '../src/data/loaders/readPackage.js'
import { ownCells } from '../src/client/lawBook.js'
import { upgradeLaw } from '../src/modules/polity/say.js'
import { lawImpact } from '../src/modules/polity/remaining.js'
import { parseCellKey } from '../src/kernel/ids.js'
import { dutyDelivered, workPools, workersOf } from '../src/modules/polity/lawEffects.js'
import { bonds, lordShares, lordsNamed, lordsOf, owesState, passAmounts, passOn, regionLoads, serfShare, serfsOf, standingSuzerain, suzerainsOf, taken, workTaken } from '../src/modules/polity/standIn.js'
import { demobilizable, mobilizationPlan, standIns, underArms } from '../src/modules/war/mobilization.js'

const readJson = async p => JSON.parse(await fs.readFile(p, 'utf8')), rules = await readJson('data/ruleset.json')
const sum = a => a.reduce((s, x) => s + x, 0), estate = k => parseCellKey(k).estate, LORDS = { kind: 'estate', estate: 'nobility' }, SERFS = { kind: 'estate', estate: 'peasants' }, EMPIRE = { kind: 'empire' }
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(a), Math.abs(b)), `${a} is not ${b}`)
async function game(laws, turns = 0) { const c = new EngineClient(); await c.init(await readPackage(readJson, 'scenarios/demo'), rules); await c.endTurn(); const me = c.state.player, L = c.state.polity.law[me]
  for (const [kind, id, ...entries] of laws) (L[kind] ??= {})[id] = entries.map(([scope, value, more = {}], seq) => ({ scope, value, declaredTurn: 0, seq, ...more })); c.version = (c.version ?? 0) + 1; c._view = null
  for (let i = 0; i < turns; i++) await c.endTurn(); return { c, me, keys: ownCells(c.viewCtx(), me) } }
const both = (id, lords, serfs) => ['duties', id, [LORDS, lords], [SERFS, serfs]], corvee = (v, suzerain = 'nobility') => ['duties', 'Corvee', [SERFS, v, { suzerain }]], free = v => corvee(v, null)
const worked = (ctx, k, f) => { const l = regionLoads(ctx, parseCellKey(k).region).get(k); return l ? sum(workPools(ctx.ruleset).map(p => workersOf(ctx, k, p) * f(taken(l, p)))) : 0 }

test('passOn: the smaller of what is owed and what there is room for, everybody in proportion', () => {
  assert.deepEqual(passOn(new Map([['a', 30], ['b', 10]]), new Map([['x', 20]])), { kept: 0.5, used: 1, moved: 20 }); assert.deepEqual(passOn(new Map([['a', 10]]), new Map([['x', 40]])), { kept: 0, used: 0.25, moved: 10 }); assert.equal(passOn(new Map(), new Map([['x', 1]])).moved, 0)
})

test('the designer\'s example: forced labour 50% and roads 60% for peasants, roads 100% for nobles: nobles use up to 30% of the peasants\' work', async () => {
  const { c, keys } = await game([corvee(0.5), both('RoadWork', 1, 0.6)]), ctx = c.viewCtx(), serf = keys.find(k => estate(k) === 'peasants' && bonds(ctx, parseCellKey(k).region)), l = regionLoads(ctx, parseCellKey(serf).region).get(serf)
  const most = 0.5 * dutyDelivered(ctx, serf, 'RoadWork'); near(most, 0.3, 1e-3); assert.ok(l.lent > 0 && l.lent <= most + 1e-9); near(l.lent + l.corvee, dutyDelivered(ctx, serf, 'Corvee'))      // out of the forced labour they do anyway
  for (const r of new Set(keys.map(k => parseCellKey(k).region))) { if (!bonds(ctx, r)) continue; const at = keys.filter(k => parseCellKey(k).region === r)
    for (const k of at) for (const p of workPools(rules)) { const L = regionLoads(ctx, r).get(k); if (L) { const t = taken(L, p); assert.ok(t.corvee + t.works + t.lent + t.road <= 1 + 1e-9) } }
    const lords = at.filter(k => estate(k) === 'nobility'), owed = sum(lords.map(k => dutyDelivered(ctx, k, 'RoadWork') * sum(workPools(rules).map(p => workersOf(ctx, k, p))))); near(sum(lords.map(k => worked(ctx, k, t => t.road))) + sum(at.map(k => worked(ctx, k, t => t.lent))), owed) }
})

test('a lord who owes more than the limit does the rest himself', async () => {
  const { c, keys } = await game([corvee(0.001), both('RoadWork', 1, 0.6)]), ctx = c.viewCtx(); let some = 0
  for (const k of keys.filter(k => estate(k) === 'nobility' && bonds(ctx, parseCellKey(k).region))) { const own = worked(ctx, k, t => t.road); if (own > 0) some++ } assert.ok(some > 0)
  for (const k of keys.filter(k => estate(k) === 'peasants')) assert.ok((regionLoads(ctx, parseCellKey(k).region).get(k)?.lent ?? 0) <= 0.001 * 0.6 + 1e-9)
})

test('no passing without a suzerain, without forced labour, or when the peasants do not carry the same duty', async () => {
  for (const laws of [[free(0.5), both('RoadWork', 1, 0.6)], [both('RoadWork', 1, 0.6)], [corvee(0.5), ['duties', 'RoadWork', [LORDS, 1]]]]) { const { c, keys } = await game(laws), ctx = c.viewCtx()
    for (const k of keys.filter(k => estate(k) === 'nobility')) near(worked(ctx, k, t => t.road), dutyDelivered(ctx, k, 'RoadWork') * sum(workPools(rules).map(p => workersOf(ctx, k, p)))) }
})

test('forced labour the lords owe is done by the peasants out of their forced labour; they work no more than before, the lords work less', async () => {
  const { c, keys } = await game([['duties', 'Corvee', [LORDS, 0.5, { suzerain: null }], [SERFS, 0.5, { suzerain: 'nobility' }]]]), ctx = c.viewCtx(), lords = keys.filter(k => estate(k) === 'nobility' && bonds(ctx, parseCellKey(k).region)), serfs = keys.filter(k => bonds(ctx, parseCellKey(k).region)?.pairs.some(p => p.serfs.has(k)))
  assert.ok(lords.length && serfs.length); assert.ok(sum(serfs.map(k => worked(ctx, k, t => t.works))) > 0)
  for (const k of lords) assert.ok(workTaken(ctx, k).Corvee < dutyDelivered(ctx, k, 'Corvee')); for (const k of serfs) near(workTaken(ctx, k).Corvee, dutyDelivered(ctx, k, 'Corvee'))
})

test('road building raises roads, suzerain or not, and its makers are not paid', async () => {
  const laws = [corvee(0.2)], a = await game(laws, 1), b = await game([...laws, both('RoadWork', 0.5, 0.5)], 1), roads = g => sum(Object.entries(g.c.state.world.provinces).filter(([, p]) => p.owner === g.me).map(([p]) => g.c.state.economy.tradeInfra[p]))
  assert.ok(roads(b) > roads(a)); const sold = g => sum(g.keys.map(k => g.c.state.polity.cells[k].salesValueBase ?? 0)); assert.ok(sold(b) < sold(a))
})

test('levy: peasants go in the nobles\' place, man for man; a second order calls nobody twice; sent home with their lord', async () => {
  const levy = both('Levy', 0.8, 0.4), plan = g => mobilizationPlan(g.c.viewCtx(), g.me, EMPIRE), men = p => sum(p.map(g => sum(g.parts.map(x => x.n)))), arm = g => { for (const w of Object.values(g.c.state.economy.warehouses)) w.stock['Cold Weapons'] = 1e6; g.c._view = null; return g }
  const a = arm(await game([free(0.5), levy])), b = arm(await game([corvee(0.5), levy])), subs = plan(b).flatMap(g => g.parts).filter(x => x.for); assert.ok(subs.length)
  for (const x of subs) { assert.equal(estate(x.cell), 'peasants'); assert.equal(estate(x.for), 'nobility') } assert.equal(men(plan(b)), men(plan(a)))
  const send = async (type, params) => { await b.c.submit({ actor: { kind: 'government', country: b.me }, type, params }); return (await b.c.endTurn()).report }
  assert.equal((await send('mobilize', { scope: EMPIRE })).rejected.length, 0); const s = standIns(b.c.viewCtx()), all = sum(Object.values(underArms(b.c.viewCtx()))); assert.ok(sum(Object.values(s.of)) > 0)
  assert.ok(men(plan(b)) <= 0.05 * all + 5, 'the levy is in the field: only growth is left')
  const lord = Object.keys(s.of)[0], [nation, est, region] = lord.split('|'), one = demobilizable(b.c.viewCtx(), b.me, { kind: 'cell', nation, estate: est, region }); assert.ok(one.some(u => u.for === lord))
})

test('requisition and skilled work: the same goods reach the Government, more of them from the peasants', async () => {
  const good = 'Grain', req = async pair => { const g = await game([pair ? corvee(0.5) : free(0.5)]); g.c.state.polity.law[g.me].duties.Requisition = [{ scope: EMPIRE, value: 0.3, goods: [good], declaredTurn: 0, seq: 0 }]; g.c._view = null; await g.c.endTurn(); return g }
  const took = (g, who) => sum(g.keys.filter(k => estate(k) === who).map(k => g.c.state.economy.lastIncome[k]?.requisition ?? 0)), a = await req(false), b = await req(true)
  assert.ok(took(a, 'peasants') > 0); near(took(b, 'nobility') / took(b, 'peasants'), 1 / 3, 1e-3)      // the suzerain has half of the peasants' grain, so each owes 15 of 100; the peasants deliver 0.5 x 15 of the lords' part as well
  const skill = async pair => game([pair ? corvee(0.5) : free(0.5), both('SkilledLabourDuty', 0.5, 0.5)], 1), c = await skill(false), d = await skill(true), paid = g => sum(g.keys.map(k => g.c.state.economy.lastTrade.duty[k]?.state ?? 0)); assert.ok(paid(c) > 0 && paid(d) > 0)
})

test('passAmounts: the total stays, nobody gives more than he has', async () => {
  const { c, keys } = await game([corvee(0.5)]), ctx = c.viewCtx(), region = parseCellKey(keys.find(k => bonds(ctx, parseCellKey(k).region))).region, at = keys.filter(k => parseCellKey(k).region === region), owes = k => (estate(k) === 'nobility' ? 10 : 6), has = () => 10
  const out = passAmounts(ctx, region, at, owes, has), after = k => out.get(k) ?? owes(k); near(sum(at.map(after)), sum(at.map(owes))); for (const k of at) { assert.ok(after(k) <= 10 + 1e-9); if (estate(k) === 'peasants') assert.ok(after(k) <= 6 + 3 + 1e-9) }
})

// ---- Pairs (designer, 2026-12-30)
test('pairs: only the named estate earns, court or not; the lookup works both ways; those of the serfs\' own nation come first', async () => {
  const { c, keys } = await game([corvee(0.5), ['rights', 'LocalJurisdiction', [{ kind: 'estate', estate: 'burghers' }, true]]]), ctx = c.viewCtx(), serfs = keys.filter(k => suzerainsOf(ctx, k).length); assert.ok(serfs.length)
  for (const k of serfs) { const lords = suzerainsOf(ctx, k); assert.equal(estate(k), 'peasants'); assert.deepEqual(lords, lordsOf(ctx, k, 'nobility'))
    for (const l of lords) { assert.equal(estate(l), 'nobility'); assert.equal(parseCellKey(l).region, parseCellKey(k).region); assert.ok(serfsOf(ctx, l).includes(k)) }
    if (keys.some(l => estate(l) === 'nobility' && parseCellKey(l).region === parseCellKey(k).region && parseCellKey(l).nation === parseCellKey(k).nation)) assert.ok(lords.every(l => parseCellKey(l).nation === parseCellKey(k).nation)) }
  for (const k of keys.filter(k => estate(k) !== 'nobility')) assert.deepEqual(serfsOf(ctx, k), [])
  const none = (await game([free(0.5)])); assert.ok(none.keys.every(k => !suzerainsOf(none.c.viewCtx(), k).length))
})

test('pairs: the suzerains gain what the serfs lose, by law', async () => {
  const sales = async laws => { const g = await game(laws, 1); return who => sum(g.keys.filter(k => estate(k) === who).map(k => g.c.state.polity.cells[k].salesValueBase ?? g.c.state.polity.cells[k].salesValue ?? 0)) }
  const a = await sales([free(0.5)]), b = await sales([corvee(0.5)]); assert.ok(b('nobility') > a('nobility')); near(b('burghers'), a('burghers'), 0.05)
})

test('pairs: taking the serfs away costs the suzerains, giving them pleases', async () => {
  const entry = suzerain => ({ kind: 'duties', id: 'Corvee', scope: SERFS, value: 0.5, suzerain }), a = await game([corvee(0.5)]), b = await game([free(0.5)]), ctx = a.c.viewCtx()
  const lord = suzerainsOf(ctx, a.keys.find(k => suzerainsOf(ctx, k).length && ctx.state.polity.cells[k].salesValue > 0))[0]
  assert.ok(lawImpact(ctx, a.me, [entry(null)], lord).cost > 0); assert.ok(lawImpact(b.c.viewCtx(), b.me, [entry('nobility')], lord).relief > 0)
})

test('pairs: the law keeps its suzerain when an act names none, and older laws get the holders of the courts', async () => {
  const { c, me } = await game([corvee(0.5)]), send = p => c.submit({ actor: { kind: 'government', country: me }, type: 'reformRightsDuties', params: { entries: [{ kind: 'duties', id: 'Corvee', scope: SERFS, value: 0.3, ...p }] } })
  assert.equal(standingSuzerain(c.viewCtx(), me, SERFS), 'nobility'); delete c.state.polity.law[me].assemblies; await send({}); await c.endTurn()
  const e = c.state.polity.law[me].duties.Corvee.find(x => x.value === 0.3); if (e) assert.equal(e.suzerain, 'nobility')
  const on = (scope, value = true) => ({ scope, value }), at = (estate, region) => ({ kind: 'estate', estate, ...(region ? { region } : {}) }), law = upgradeLaw({ rights: { LocalJurisdiction: [on(at('overlords')), on(at('nobility')), on(at('clergy', 'r2'))] }, duties: { Corvee: [on(at('slaves'), 0.6), on(at('peasants'), 0.4), on(at('peasants', 'r2'), 0.5)] } })
  assert.deepEqual(law.duties.Corvee.map(e => e.suzerain), ['overlords', 'nobility', 'nobility']); assert.equal(upgradeLaw({ duties: { Corvee: [on(SERFS, 0.2)] } }).duties.Corvee[0].suzerain, null)
  assert.deepEqual(upgradeLaw({ rights: { LocalJurisdiction: [on(at('overlords')), on(at('clergy', 'r2'))] }, duties: { Corvee: [on(at('peasants', 'r1'), 0.2), on(at('peasants', 'r2'), 0.5)] } }).duties.Corvee.map(e => e.suzerain), ['overlords', 'clergy'])
  law.rights.LocalJurisdiction = []; assert.equal(upgradeLaw(law).duties.Corvee[0].suzerain, 'overlords')      // a law that has its suzerain keeps it
})

// ---- Several suzerains (designer, 2026-12-30)
const ALL = ['burghers', 'nobility', 'state'], many = list => [corvee(0.5, list)]
test('several suzerains: the shares follow the political Weight in the Region and make one whole; the state counts by its Control', async () => {
  const { c, keys } = await game(many(ALL)), ctx = c.viewCtx(), w = ks => sum(ks.map(k => ctx.derive.polity.weight(k))); let both = 0
  for (const k of keys.filter(k => estate(k) === 'peasants')) { const S = lordShares(ctx, k, ALL), at = keys.filter(x => parseCellKey(x).region === parseCellKey(k).region); near(sum(S.parts.map(p => p.share)) + S.state, 1)
    if (S.parts.length) near(S.state, sum(at.map(x => ctx.derive.polity.weight(x) * ctx.derive.polity.compliance(x).involuntary)) / (w(S.parts.flatMap(p => p.lords)) + sum(at.map(x => ctx.derive.polity.weight(x) * ctx.derive.polity.compliance(x).involuntary))))
    if (S.parts.length === 2) { both++; near(S.parts[0].share / S.parts[1].share, w(S.parts[0].lords) / w(S.parts[1].lords)) } }
  assert.ok(both > 0 || keys.every(k => estate(k) !== 'burghers')); assert.deepEqual(lordShares(ctx, keys.find(k => estate(k) === 'nobility'), ['nobility']).parts, [], 'nobody is the serf of his own estate')
})
test('several suzerains: the lookup shares a serf out, each cell its part, and the state keeps the rest', async () => {
  const { c, keys } = await game(many(['nobility', 'state'])), ctx = c.viewCtx(), serfs = keys.filter(k => suzerainsOf(ctx, k).length); assert.ok(serfs.length)
  for (const k of serfs) { const S = lordShares(ctx, k, ['nobility', 'state']); assert.ok(owesState(ctx, k)); near(sum(suzerainsOf(ctx, k).map(l => serfShare(ctx, l, k))) + S.state, 1); for (const l of suzerainsOf(ctx, k)) assert.ok(serfsOf(ctx, l).includes(k)) }
})
test('several suzerains: nothing is lost, the suzerains earn their share and the state builds with its own', async () => {
  const run = async s => { const g = await game([corvee(0.5, s)], 1), T = g.c.state.economy.lastTrade.duty; return x => sum(g.keys.map(k => T[k]?.[x] ?? 0)) }, one = await run('nobility'), two = await run(['nobility', 'state']), none = await run(null)
  assert.ok(two('court') > 0 && two('court') < one('court')); assert.ok(two('works') > one('works') && two('works') < none('works')); near(two('court') + two('unpaid'), one('court') + one('unpaid'), 0.02)
})
test('several suzerains: each passes on only up to its share, and nobody gives more than he has', async () => {
  const { c, keys } = await game([corvee(0.5, ['burghers', 'nobility']), ['duties', 'RoadWork', [LORDS, 1], [{ kind: 'estate', estate: 'burghers' }, 1], [SERFS, 0.6]]]), ctx = c.viewCtx()
  for (const r of new Set(keys.map(k => parseCellKey(k).region))) { const L = regionLoads(ctx, r); for (const [k, l] of L) { assert.ok(l.corvee >= -1e-9 && l.owed.every(o => o.part >= -1e-9)); assert.ok(sum(l.owed.map(o => o.part)) <= l.corvee + 1e-9)
      if (estate(k) === 'peasants') { assert.ok(l.lent <= 0.5 * dutyDelivered(ctx, k, 'RoadWork') + 1e-9); near(l.corvee + l.lent + l.works, dutyDelivered(ctx, k, 'Corvee')) } }
    const at = keys.filter(k => parseCellKey(k).region === r), owes = k => (estate(k) === 'peasants' ? 6 : 10), out = passAmounts(ctx, r, at, owes, () => 10); if (!out) continue
    near(sum(at.map(k => out.get(k) ?? owes(k))), sum(at.map(owes))); for (const k of at) assert.ok((out.get(k) ?? owes(k)) <= 10 + 1e-9) }
})
test('several suzerains: one spelling for one choice; the law stores it and refuses nonsense', async () => {
  assert.equal(lordsNamed(['state']), null); assert.equal(lordsNamed([]), null); assert.equal(lordsNamed(['nobility']), 'nobility'); assert.deepEqual(lordsNamed(['state', 'nobility', 'state']), ['nobility', 'state'])
  const { c, me } = await game([]), t = c.registry.get('reformRightsDuties'), order = suzerain => ({ actor: { kind: 'government', country: me }, type: 'reformRightsDuties', params: { entries: [{ kind: 'duties', id: 'Corvee', scope: SERFS, value: 0.3, suzerain }] } }), ctx = c.viewCtx()
  assert.equal(t.validate(ctx, order(['nobility', 'state'])).ok, true); assert.equal(t.validate(ctx, order([])).ok, false); assert.equal(t.validate(ctx, order([1])).ok, false)
  t.apply(ctx, order(['state', 'nobility'])); assert.deepEqual(ctx.state.polity.law[me].duties.Corvee[0].suzerain, ['nobility', 'state']); assert.deepEqual(standingSuzerain(ctx, me, SERFS), ['nobility', 'state'])
})
