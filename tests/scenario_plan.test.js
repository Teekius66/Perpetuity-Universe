// Scenario plans (worldgen/plan.js) and the scenario made with one, elental_balance (kb world_map__kb: Balance of power scenario).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { assembleFromPlan, shareOut } from '../src/worldgen/plan.js'
import { readPackage, DOCS } from '../src/data/loaders/readPackage.js'
import { validateAll, regionsOf } from '../src/data/validators/index.js'
import { EngineClient } from '../src/client/engineClient.js'
import { pathLengths } from '../src/modules/war/graph.js'
import { isContinuous } from '../src/modules/war/forts.js'
import { lawFactors } from '../src/modules/polity/lawEffects.js'
const J = p => JSON.parse(readFileSync(new URL('../' + p, import.meta.url))), sum = a => a.reduce((s, x) => s + x, 0)
const plan = J('scenarios/elental_balance/plan.json'), rules = J('data/ruleset.json'), base = Object.fromEntries(DOCS.map(d => [d, J(`scenarios/elental/${d}.json`)])), pkg = await readPackage(async p => J(p), 'scenarios/elental_balance')
const names = Object.keys(plan.countries), small = names.filter(c => !['venz', 'morvane', 'calvessa'].includes(c)), regions = regionsOf(pkg).regions, of = c => Object.values(regions).filter(r => r.owner === c), P = pkg.world.provinces
const boot = async () => { const c = new EngineClient(); await c.init(structuredClone(pkg), rules); return c }

test('the committed scenario is what the plan gives, the base is not touched, and it validates', () => {
  const before = JSON.stringify(base), { docs } = assembleFromPlan(base, { ...plan, fortCost: rules.tuning['war.fort.cost'].value })
  assert.equal(JSON.stringify(base), before)
  for (const d of DOCS) assert.deepEqual(JSON.parse(JSON.stringify(docs[d])), pkg[d], d)
  assert.deepEqual(validateAll({ ...pkg, ruleset: rules }).filter(i => i.severity === 'error'), [])
})
test('shareOut: whole numbers that keep the total', () => { assert.deepEqual(shareOut(10, [1, 1, 1]), [4, 3, 3]); assert.deepEqual(shareOut(5, [0, 0]), [0, 0]); assert.equal(sum(shareOut(997, [3, 5, 0, 7])), 997) })
test('19 Countries: three of 8 Regions, 16 of 1 to 3; forms 6/5/5; five of the Venz Nation; five matrices spread evenly', () => {
  for (const c of ['venz', 'morvane', 'calvessa']) assert.equal(of(c).length, 8, c)
  assert.equal(small.length, 16); for (const c of small) assert.ok(of(c).length >= 1 && of(c).length <= 3, c)
  const count = (key, list = small) => list.reduce((m, c) => ({ ...m, [plan.countries[c][key]]: (m[plan.countries[c][key]] ?? 0) + 1 }), {})
  assert.deepEqual(count('government'), { monarchy: 6, republic: 5, theocracy: 5 }); assert.equal(count('nation').venzs, 5)
  assert.deepEqual(Object.values(count('matrix', names)).sort(), [3, 4, 4, 4, 4])
})
test('people: half of what the land holds, at most three Nations, no minority above 20%; the rest of Elental is empty', () => {
  for (const c of names) { const mine = Object.keys(P).filter(p => P[p].owner === c), all = sum(mine.map(p => P[p].population)), room = sum(mine.map(p => P[p].maxPopulationDensity * P[p].maxArea)), by = {}
    assert.ok(Math.abs(all / room - 0.5) < 0.02, `${c} ${all / room}`)
    for (const p of mine) for (const [n, x] of Object.entries(pkg.nations.presence[p])) by[n] = (by[n] ?? 0) + x
    assert.ok(Object.keys(by).length <= 3, c); for (const n in by) if (n !== plan.countries[c].nation) assert.ok(by[n] / all <= 0.201, `${c} ${n}`) }
  assert.ok(Object.values(P).filter(p => p.terrain !== 'Sea' && !p.owner).every(p => p.population === 0))
})
test('every Country has a Levy and two tensions of different kinds, in two Regions unless it has only one', () => {
  const { report } = assembleFromPlan(base, { ...plan, fortCost: 0 })
  for (const c of names) { assert.ok(pkg.polity.lawTemplates[c].duties.Levy?.length, c); const [a, b] = report.countries[c].tensions
    assert.notEqual(a.kind, b.kind); assert.ok(a.population > 0 && b.population > 0, c); assert.equal(a.region === b.region, of(c).length === 1, c) }
})
test('fortresses: unbroken lines on open borders of their owner, with the money to raise all of them again', async () => {
  const c = await boot(), near = (a, b) => c.ctx().derive.worldmap.neighbors(a).includes(b), forts = {}
  for (const e of pkg.world.edges) if (e.fortress) { assert.equal(e.type, undefined); assert.equal(P[e.home].owner, e.owner); (forts[e.fort] ??= []).push(e) }
  assert.equal(Object.keys(forts).length, sum(Object.values(plan.forts).map(l => l.length)))
  for (const l of Object.values(forts)) assert.ok(isContinuous(l.map(e => [e.a, e.b]), near))
  for (const o of Object.keys(plan.forts)) assert.ok(pkg.polity.governments[o].ledger >= rules.tuning['war.fort.cost'].value * pkg.world.edges.filter(e => e.owner === o).length)
})
test('every land province can be reached without ships', async () => {
  const c = await boot(), hops = pathLengths(c.ctx(), 'p:23,15', { id: 'x', owner: 'venz', units: [], path: [], traits: [] })
  const far = Object.keys(P).filter(p => P[p].terrain !== 'Sea' && !P[p].owner && hops(p) === null); assert.deepEqual(far, [])
})
test('"observer" has no land, survives the turns, gives no orders and is not listed; tensions raise Questions', async () => {
  const c = await boot(); await c.observe(); for (let i = 0; i < 2; i++) { const { report } = await c.endTurn(); assert.ok(!report.executed.some(r => r.actor?.country === 'observer')) }
  assert.equal(c.state.countries.observer.name, 'observer'); assert.equal(c.state.countries.observer.dissolved, undefined)
  assert.ok(!JSON.stringify((await c.query('world', { country: 'venz' })).others.map(o => o.id)).includes('observer'))
  assert.ok(c.ctx().derive.polity.factionQuestions().some(q => names.includes(q.country)))
})
test('fear of the Levy and of quartering, ambition behind closed trades: only where a scenario switches them on', () => {
  const ctx = tuning => ({ ruleset: { ...rules, tuning: { ...rules.tuning, ...tuning } }, state: { polity: { cells: { 'n|peasants|r1': { population: 10, labour: {} } } } }, derive: { polity: { right: (k, id) => (id === 'SkilledLabourPermissions' ? false : undefined), duty: (k, id, d) => ({ Levy: 1, Hospitality: 0.5 })[id] ?? d } } })
  const read = (x, need) => Object.fromEntries(lawFactors(x, 'n|peasants|r1', need).map(f => [f.id, f.value])), v = value => ({ value })
  assert.deepEqual(read(ctx({}), 'security'), {}); assert.deepEqual(read(ctx({}), 'excellence'), {})
  assert.deepEqual(read(ctx({ 'law.levy.fear': v(0.2), 'law.hosting.fear': v(0.2) }), 'security'), { levy: 0.2, quartering: 0.1 }); assert.deepEqual(read(ctx({ 'law.trades.ambition': v(0.5) }), 'excellence'), { closedTrades: 0.5 })
})
test('an input with alternatives: a leftover of one does not stop a zone that has plenty for the other', async () => {
  const run = async hides => { const c = new EngineClient(); await c.init(await readPackage(async p => J(p), 'scenarios/demo'), rules)
    for (const w of Object.values(c.state.economy.warehouses)) Object.assign(w.stock, { 'Wool': 5000, Cloth: 0, Hides: 0, Garments: 0, 'Tanned Leather': hides })
    await c.endTurn(); return sum(Object.values(c.state.economy.lastTrade.cells).map(g => g.Garments ?? 0)) }
  const without = await run(0), leftover = await run(0.5); assert.ok(without > 0); assert.ok(leftover >= without * 0.99, `${leftover} against ${without}`)
})
