// A cell stands for at least one person (world_map__kb: Population dynamics, Smallest cell; spec world_map__spec.md, `worldmap/clearing.js`).
import test from 'node:test'
import assert from 'node:assert/strict'
import { makeCtx } from '../src/engine/engine.js'
import { clearCells } from '../src/modules/worldmap/clearing.js'
import { stepMigration } from '../src/modules/worldmap/migration.js'
import { ruleset, modules, registry, makeState } from './fixtures.js'

const mkCtx = s => makeCtx(s, ruleset, { modules, registry, start: s })
const close = (a, b, m = '') => assert.ok(Math.abs(a - b) < 1e-6, `${m} ${a} vs ${b}`)
const add = (s, like, estate, region, population, wealth = 0) => { const c = structuredClone(s.polity.cells[like]); Object.assign(c, { key: `${c.nation}|${estate}|${region}`, estate, region, population, wealth, labour: { Agriculture: population }, labourCommitted: {}, hoard: {} }); s.polity.cells[c.key] = c; return c }
// r1 = p:0,0 p:1,0 (250 v + 250 k in each province), r2 = p:2,0 p:3,0 (250 k in each)
function world() {
  const s = makeState({ pop: 500 }), A = s.world.regionSnapshot.assignment
  for (const p of Object.keys(s.world.provinces)) s.nations.presence[p] = { v: 250, k: 250 }
  for (const p of ['p:2,0', 'p:3,0']) { A[p] = 'r2'; s.nations.presence[p] = { k: 250 }; s.world.provinces[p].population = 250 }
  s.world.regionSnapshot.owners = { r1: 'A', r2: 'A' }; add(s, 'k|peasants|r1', 'peasants', 'r2', 500, 50); s.economy.obligations = []
  return s }
const total = (s, f) => Object.values(s.polity.cells).reduce((t, c) => t + (c[f] ?? 0), 0)

test('less than one person founds no cell in a new Region; they stay at home', () => {
  const s = world(); s.nations.presence['p:1,0'].v = 10; s.nations.presence['p:0,0'].v = 490
  for (const c of Object.values(s.polity.cells)) if (c.region === 'r1') c.satisfaction = { subsistence: 0.5, comfort: 1, luxury: 1 }
  const few = structuredClone(s), before = total(few, 'population'); stepMigration(mkCtx(few))
  assert.equal(few.polity.cells['v|peasants|r2'], undefined); close(few.nations.presence['p:1,0'].v, 10); close(total(few, 'population'), before)
  s.nations.presence['p:1,0'].v = 250; s.nations.presence['p:0,0'].v = 250; stepMigration(mkCtx(s))
  assert.ok(s.polity.cells['v|peasants|r2'].population >= 1)
})
test('a cell below one person joins the largest cell of its Nation in the Region, with all it holds', () => {
  const s = world(), c = add(s, 'v|peasants|r1', 'nobility', 'r1', 0.4, 7); c.labourCommitted = { Agriculture: 0.2 }; c.hoard = { Grain: 3 }
  s.economy.obligations = [{ id: 'o1', debtor: 'k|peasants|r1', creditor: c.key, principal: 5, arrears: 1 }]
  s.war = { ...s.war, units: { u1: { id: 'u1', army: 'a1', originCell: c.key, pool: 'Agriculture', n: 0.2 } }, garrisons: { 'p:0,0': { men: 3, from: [[c.key, 'Agriculture', 1], ['v|peasants|r1', 'Agriculture', 2]] } }, armies: {} }
  s.polity.momentum = { [`${c.key}|fairness`]: 1, 'v|peasants|r1|fairness': 2 }; s.polity.rung = {}; s.commitments = [{ id: 'x', type: 'propaganda', actor: { kind: 'cell', key: c.key }, params: {} }]
  const people = total(s, 'population'), wealth = total(s, 'wealth'), presence = structuredClone(s.nations.presence), into = clearCells(mkCtx(s)), to = s.polity.cells['v|peasants|r1']
  assert.deepEqual([...into], [['v|nobility|r1', 'v|peasants|r1']]); assert.equal(s.polity.cells[c.key], undefined)
  close(total(s, 'population'), people); close(total(s, 'wealth'), wealth); close(to.hoard.Grain, 3); close(to.labourCommitted.Agriculture, 0.2)
  assert.deepEqual(s.nations.presence, presence)
  assert.equal(s.economy.obligations.length, 1); assert.equal(s.economy.obligations[0].creditor, 'v|peasants|r1'); close(s.economy.obligations[0].principal, 5)
  assert.equal(s.war.units.u1.originCell, 'v|peasants|r1'); assert.deepEqual(s.war.garrisons['p:0,0'].from, [['v|peasants|r1', 'Agriculture', 3]])
  assert.deepEqual(s.polity.momentum, { 'v|peasants|r1|fairness': 2 }); assert.deepEqual(s.commitments, [])
  assert.ok(!JSON.stringify(s).includes(c.key), 'nothing names the old cell')
})
test('the last few of a Nation in a Region are counted with the largest cell there', () => {
  const s = world(); add(s, 'v|peasants|r1', 'peasants', 'r2', 0.5); s.nations.presence['p:2,0'].v = 0.5; s.world.provinces['p:2,0'].population += 0.5
  clearCells(mkCtx(s))
  assert.equal(s.polity.cells['v|peasants|r2'], undefined); assert.equal(s.nations.presence['p:2,0'].v, undefined)
  close(s.nations.presence['p:2,0'].k, 250.5); close(s.polity.cells['k|peasants|r2'].population, 500.5); close(s.world.provinces['p:2,0'].population, 250.5)
})
test('a Region left with nobody sends its last few to a neighbouring Region and holds no cell', () => {
  const s = world(); Object.assign(s.polity.cells['k|peasants|r2'], { population: 0.6, wealth: 2, labour: { Agriculture: 0.6 } })
  s.nations.presence['p:2,0'] = { k: 0.6 }; s.nations.presence['p:3,0'] = { k: 0 }; s.world.provinces['p:2,0'].population = 0.6; s.world.provinces['p:3,0'].population = 0
  const people = total(s, 'population'); clearCells(mkCtx(s))
  assert.ok(!Object.values(s.polity.cells).some(c => c.region === 'r2')); close(total(s, 'population'), people)
  close(s.world.provinces['p:2,0'].population, 0); close(Object.values(s.world.provinces).reduce((t, p) => t + p.population, 0), people)
})
test('the last cell of a revolt stays until the revolt is over', () => {
  const s = world(), c = add(s, 'v|peasants|r1', 'nobility', 'r1', 0.4); c.flags = { rebel: 'rb1' }; s.war = { ...s.war, blocs: { rb1: { id: 'rb1', country: 'A', status: 'active', cells: [c.key] } } }
  clearCells(mkCtx(s)); assert.ok(s.polity.cells[c.key])
  s.war.blocs.rb1.status = 'suppressed'; clearCells(mkCtx(s)); assert.equal(s.polity.cells[c.key], undefined)
})
