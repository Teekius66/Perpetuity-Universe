// A fortress closes its own border only: marches go round it, and where nothing leads round, plans and AI Countries reduce it (war__kb: Fortress; ai_war__kb: Rule 17). Siege bar: client numbers.
import test from 'node:test'
import assert from 'node:assert/strict'
import { findPath, breachRoute } from '../src/modules/war/graph.js'
import { fortSieges } from '../src/modules/war/step.js'
import { runBattlePlans } from '../src/modules/war/plans.js'
import { fortForecast, siegesNow } from '../src/modules/war/readouts.js'
import { fortPlan } from '../src/modules/ai/aiForts.js'
import { neighborIds, edgeKey } from '../src/modules/worldmap/hex.js'
import { siegeSpan } from '../src/ui/siegeBar.js'
// x holds the west (columns 0, 1), y the east (2, 3); three rows, one army of x in the middle of the border
const ids = []; for (let x = 0; x < 4; x++) for (let y = 0; y < 3; y++) ids.push(`p:${x},${y}`)
const T = { 'war.forest.block': 80, 'war.river.cost': 1.5, 'war.siege.turns': 8, 'war.siege.capture': 100, 'war.siege.rate': 1, 'war.siege.defRate': 1, 'war.garrison.perPop': 0.001 }
const world = (forts, tactic = 'balanced') => { const near = p => neighborIds(p, 4, 3).filter(q => ids.includes(q)), owner = p => (+p[2] < 2 ? 'x' : 'y')
  const edges = Object.fromEntries(forts.map(([a, b]) => [edgeKey(a, b), { a, b, fortress: true, owner: 'y', home: owner(a) === 'y' ? a : b }]))
  return { T: k => T[k] ?? 0, ruleset: { tuning: {}, traversal: {}, pools: { Foot: { combat: { speed: 1, tags: ['melee'], upkeep: {} } } } }, derive: { worldmap: { neighbors: near, regionProvinces: () => ids } },
    state: { meta: { turn: 1 }, countries: { x: {}, y: {} }, polity: { cells: {} }, world: { edges, provinces: Object.fromEntries(ids.map(p => [p, { owner: owner(p), terrain: 'Grassland', population: 1000, forestation: 0 }])), regionSnapshot: { assignment: {} } },
      war: { wars: [{ a: 'x', b: 'y', active: true }], sieges: {}, occupations: {}, plans: {}, units: { u: { id: 'u', pool: 'Foot', n: 100, supply: 1, cohesion: 1 } }, armies: { a: { id: 'a', owner: 'x', position: 'p:1,1', units: ['u'], tactic } } } } } }
const border = ids.filter(p => +p[2] === 1).flatMap(p => neighborIds(p, 4, 3).filter(q => +q[2] === 2 && ids.includes(q)).map(q => [p, q])), army = c => c.state.war.armies.a

test('a march leaves by another edge of the same province; with every border closed there is no way', () => {
  const c = world([['p:1,1', 'p:2,1']]), path = findPath(c, 'p:1,1', 'p:2,1', army(c)); assert.ok(path.length > 1, 'not straight over the fortress'); assert.equal(path.at(-1), 'p:2,1')
  assert.equal(findPath(world([]), 'p:1,1', 'p:2,1', army(c)).length, 1); assert.equal(findPath(world(border), 'p:1,1', 'p:2,1', army(c)), null)
  const way = breachRoute(world(border), army(c), ['p:3,1'], { cost: 8, foe: o => o === 'y' }); assert.equal(way.front, 'p:1,1'); assert.equal(breachRoute(world(border), army(c), ['p:3,1'], { cost: 8, foe: () => false }), null, 'a neutral fortress is not broken') })

test('an AI army walks round one fortress and besieges a closed border', () => {
  assert.equal(fortPlan(world([['p:1,1', 'p:2,1']]), army(world([])), ['y'], 'p:2,1'), null, 'the ordinary march goes round')
  const c = world(border); assert.deepEqual(fortPlan(c, army(c), ['y'], 'p:2,1'), { siege: true, breach: true })
  army(c).position = 'p:0,1'; const go = fortPlan(c, army(c), ['y'], 'p:2,1'); assert.equal(go.breach, true); assert.ok(go.to.startsWith('p:1,'), 'to a province before a fortress') })

test('a Battle Plan with no way round reduces the fortress; any army does on the siege tactic, on open land too', () => {
  const c = world(border), ar = army(c); assert.equal(fortSieges(c, ar).length, 0)
  c.state.war.plans.b = { id: 'b', owner: 'x', objective: 'capture_province', target: 'p:2,1', setting: 'aggressive' }; ar.plan = 'b'; runBattlePlans(c)
  assert.equal(ar.breach, true); const f = fortForecast(c, ar); assert.ok(f.length > 0 && f.every(x => x.speed > 0 && x.progress === 0))
  for (const e of Object.values(c.state.world.edges)) e.reduced = true; runBattlePlans(c); assert.equal(ar.breach, undefined); assert.equal(ar.path[0], 'p:2,1')
  const d = world(border, 'siege'); assert.ok(fortSieges(d, army(d)).length > 0) })

test('the siege bar: now and after the next turn, never outside the bar', () => {
  assert.deepEqual(siegeSpan({ progress: 0.5, speed: 0.25 }), [0.5, 0.75]); assert.deepEqual(siegeSpan({ progress: 0.9, speed: 0.25 }), [0.9, 1]); assert.deepEqual(siegeSpan({ progress: 0.1, speed: -0.25 }), [0.1, 0])
  const c = world([]); c.state.war.sieges['p:2,1'] = { besieger: 'x', progress: 40, since: 0 }; assert.deepEqual(siegesNow(c)['p:2,1'], { besieger: 'x', progress: 0.4, speed: 0, turns: null }, 'nobody there')
  army(c).position = 'p:2,1'; assert.ok(siegesNow(c)['p:2,1'].speed > 0) })
