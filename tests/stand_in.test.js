// Duties passed on: holders of a local court make others of their Region, who owe forced labour and the same Duty, fulfil theirs (polity/standIn.js; internal_politics__kb, Duties passed on).
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { EngineClient } from '../src/client/engineClient.js'
import { readPackage } from '../src/data/loaders/readPackage.js'
import { ownCells } from '../src/client/lawBook.js'
import { parseCellKey } from '../src/kernel/ids.js'
import { dutyDelivered, workPools, workersOf } from '../src/modules/polity/lawEffects.js'
import { bonds, passAmounts, passOn, regionLoads, taken, workTaken } from '../src/modules/polity/standIn.js'
import { demobilizable, mobilizationPlan, standIns, underArms } from '../src/modules/war/mobilization.js'

const readJson = async p => JSON.parse(await fs.readFile(p, 'utf8')), rules = await readJson('data/ruleset.json')
const sum = a => a.reduce((s, x) => s + x, 0), estate = k => parseCellKey(k).estate, LORDS = { kind: 'estate', estate: 'nobility' }, SERFS = { kind: 'estate', estate: 'peasants' }, EMPIRE = { kind: 'empire' }
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) <= eps * Math.max(1, Math.abs(a), Math.abs(b)), `${a} is not ${b}`)
async function game(laws, turns = 0) { const c = new EngineClient(); await c.init(await readPackage(readJson, 'scenarios/demo'), rules); await c.endTurn(); const me = c.state.player, L = c.state.polity.law[me]
  for (const [kind, id, ...entries] of laws) (L[kind] ??= {})[id] = entries.map(([scope, value, more = {}], seq) => ({ scope, value, declaredTurn: 0, seq, ...more })); c.version = (c.version ?? 0) + 1; c._view = null
  for (let i = 0; i < turns; i++) await c.endTurn(); return { c, me, keys: ownCells(c.viewCtx(), me) } }
const COURT = ['rights', 'LocalJurisdiction', [LORDS, true]], both = (id, lords, serfs) => ['duties', id, [LORDS, lords], [SERFS, serfs]], corvee = v => ['duties', 'Corvee', [SERFS, v]]
const worked = (ctx, k, f) => { const l = regionLoads(ctx, parseCellKey(k).region).get(k); return l ? sum(workPools(ctx.ruleset).map(p => workersOf(ctx, k, p) * f(taken(l, p)))) : 0 }

test('passOn: the smaller of what is owed and what there is room for, everybody in proportion', () => {
  assert.deepEqual(passOn(new Map([['a', 30], ['b', 10]]), new Map([['x', 20]])), { kept: 0.5, used: 1, moved: 20 }); assert.deepEqual(passOn(new Map([['a', 10]]), new Map([['x', 40]])), { kept: 0, used: 0.25, moved: 10 }); assert.equal(passOn(new Map(), new Map([['x', 1]])).moved, 0)
})

test('the designer\'s example: forced labour 50% and roads 60% for peasants, roads 100% for nobles: nobles use up to 30% of the peasants\' work', async () => {
  const { c, keys } = await game([COURT, corvee(0.5), both('RoadWork', 1, 0.6)]), ctx = c.viewCtx(), serf = keys.find(k => estate(k) === 'peasants' && bonds(ctx, parseCellKey(k).region)), l = regionLoads(ctx, parseCellKey(serf).region).get(serf)
  const most = 0.5 * dutyDelivered(ctx, serf, 'RoadWork'); near(most, 0.3, 1e-3); assert.ok(l.lent > 0 && l.lent <= most + 1e-9); near(l.lent + l.corvee, dutyDelivered(ctx, serf, 'Corvee'))      // out of the forced labour they do anyway
  for (const r of new Set(keys.map(k => parseCellKey(k).region))) { if (!bonds(ctx, r)) continue; const at = keys.filter(k => parseCellKey(k).region === r)
    for (const k of at) for (const p of workPools(rules)) { const L = regionLoads(ctx, r).get(k); if (L) { const t = taken(L, p); assert.ok(t.corvee + t.works + t.lent + t.road <= 1 + 1e-9) } }
    const lords = at.filter(k => estate(k) === 'nobility'), owed = sum(lords.map(k => dutyDelivered(ctx, k, 'RoadWork') * sum(workPools(rules).map(p => workersOf(ctx, k, p))))); near(sum(lords.map(k => worked(ctx, k, t => t.road))) + sum(at.map(k => worked(ctx, k, t => t.lent))), owed) }
})

test('a lord who owes more than the limit does the rest himself', async () => {
  const { c, keys } = await game([COURT, corvee(0.001), both('RoadWork', 1, 0.6)]), ctx = c.viewCtx(); let some = 0
  for (const k of keys.filter(k => estate(k) === 'nobility' && bonds(ctx, parseCellKey(k).region))) { const own = worked(ctx, k, t => t.road); if (own > 0) some++ } assert.ok(some > 0)
  for (const k of keys.filter(k => estate(k) === 'peasants')) assert.ok((regionLoads(ctx, parseCellKey(k).region).get(k)?.lent ?? 0) <= 0.001 * 0.6 + 1e-9)
})

test('no passing without a court, without forced labour, or when the peasants do not carry the same duty', async () => {
  for (const laws of [[corvee(0.5), both('RoadWork', 1, 0.6)], [COURT, both('RoadWork', 1, 0.6)], [COURT, corvee(0.5), ['duties', 'RoadWork', [LORDS, 1]]]]) { const { c, keys } = await game(laws), ctx = c.viewCtx()
    for (const k of keys.filter(k => estate(k) === 'nobility')) near(worked(ctx, k, t => t.road), dutyDelivered(ctx, k, 'RoadWork') * sum(workPools(rules).map(p => workersOf(ctx, k, p)))) }
})

test('forced labour the lords owe is done by the peasants out of their forced labour; they work no more than before, the lords work less', async () => {
  const { c, keys } = await game([COURT, both('Corvee', 0.5, 0.5)]), ctx = c.viewCtx(), lords = keys.filter(k => estate(k) === 'nobility' && bonds(ctx, parseCellKey(k).region)), serfs = keys.filter(k => bonds(ctx, parseCellKey(k).region)?.serfs.has(k))
  assert.ok(lords.length && serfs.length); assert.ok(sum(serfs.map(k => worked(ctx, k, t => t.works))) > 0)
  for (const k of lords) assert.ok(workTaken(ctx, k).Corvee < dutyDelivered(ctx, k, 'Corvee')); for (const k of serfs) near(workTaken(ctx, k).Corvee, dutyDelivered(ctx, k, 'Corvee'))
})

test('road building raises roads, court or not, and its makers are not paid', async () => {
  const laws = [COURT, corvee(0.2)], a = await game(laws, 1), b = await game([...laws, both('RoadWork', 0.5, 0.5)], 1), roads = g => sum(Object.entries(g.c.state.world.provinces).filter(([, p]) => p.owner === g.me).map(([p]) => g.c.state.economy.tradeInfra[p]))
  assert.ok(roads(b) > roads(a)); const sold = g => sum(g.keys.map(k => g.c.state.polity.cells[k].salesValueBase ?? 0)); assert.ok(sold(b) < sold(a))
})

test('levy: peasants go in the nobles\' place, man for man; a second order calls nobody twice; sent home with their lord', async () => {
  const levy = both('Levy', 0.8, 0.4), plan = g => mobilizationPlan(g.c.viewCtx(), g.me, EMPIRE), men = p => sum(p.map(g => sum(g.parts.map(x => x.n)))), arm = g => { for (const w of Object.values(g.c.state.economy.warehouses)) w.stock['Cold Weapons'] = 1e6; g.c._view = null; return g }
  const a = arm(await game([corvee(0.5), levy])), b = arm(await game([COURT, corvee(0.5), levy])), subs = plan(b).flatMap(g => g.parts).filter(x => x.for); assert.ok(subs.length)
  for (const x of subs) { assert.equal(estate(x.cell), 'peasants'); assert.equal(estate(x.for), 'nobility') } assert.equal(men(plan(b)), men(plan(a)))
  const send = async (type, params) => { await b.c.submit({ actor: { kind: 'government', country: b.me }, type, params }); return (await b.c.endTurn()).report }
  assert.equal((await send('mobilize', { scope: EMPIRE })).rejected.length, 0); const s = standIns(b.c.viewCtx()), all = sum(Object.values(underArms(b.c.viewCtx()))); assert.ok(sum(Object.values(s.of)) > 0)
  assert.ok(men(plan(b)) <= 0.05 * all + 5, 'the levy is in the field: only growth is left')
  const lord = Object.keys(s.of)[0], [nation, est, region] = lord.split('|'), one = demobilizable(b.c.viewCtx(), b.me, { kind: 'cell', nation, estate: est, region }); assert.ok(one.some(u => u.for === lord))
})

test('requisition and skilled work: the same goods reach the Government, more of them from the peasants', async () => {
  const good = 'Grain', req = async court => { const g = await game([...(court ? [COURT] : []), corvee(0.5)]); g.c.state.polity.law[g.me].duties.Requisition = [{ scope: EMPIRE, value: 0.3, goods: [good], declaredTurn: 0, seq: 0 }]; g.c._view = null; await g.c.endTurn(); return g }
  const took = (g, who) => sum(g.keys.filter(k => estate(k) === who).map(k => g.c.state.economy.lastIncome[k]?.requisition ?? 0)), a = await req(false), b = await req(true)
  assert.ok(took(a, 'peasants') > 0); near(took(b, 'nobility') / took(b, 'peasants'), 1 / 3, 1e-3)      // the court has half of the peasants' grain, so each owes 15 of 100; the peasants deliver 0.5 x 15 of the lords' part as well
  const skill = async court => game([...(court ? [COURT] : []), corvee(0.5), both('SkilledLabourDuty', 0.5, 0.5)], 1), c = await skill(false), d = await skill(true), paid = g => sum(g.keys.map(k => g.c.state.economy.lastTrade.duty[k]?.state ?? 0)); assert.ok(paid(c) > 0 && paid(d) > 0)
})

test('passAmounts: the total stays, nobody gives more than he has', async () => {
  const { c, keys } = await game([COURT, corvee(0.5)]), ctx = c.viewCtx(), region = parseCellKey(keys.find(k => bonds(ctx, parseCellKey(k).region))).region, at = keys.filter(k => parseCellKey(k).region === region), owes = k => (estate(k) === 'nobility' ? 10 : 6), has = () => 10
  const out = passAmounts(ctx, region, at, owes, has), after = k => out.get(k) ?? owes(k); near(sum(at.map(after)), sum(at.map(owes))); for (const k of at) { assert.ok(after(k) <= 10 + 1e-9); if (estate(k) === 'peasants') assert.ok(after(k) <= 6 + 3 + 1e-9) }
})
