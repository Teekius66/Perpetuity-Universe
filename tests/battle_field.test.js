// The phases of a battle for its detailed report (war__kb: Battle Report, Timeline), where the detachments are drawn (client/battleField.js), the mark on the map, and disbanding an army.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fight, battleReport } from '../src/modules/war/combat.js'
import { battlePositions, troopSpots } from '../src/client/battleField.js'
import { hitAt, battleSpot } from '../src/ui/mapview.js'
import { geometry } from '../src/ui/hexmap.js'
import { readPackage } from '../src/data/loaders/readPackage.js'
import { EngineClient } from '../src/client/engineClient.js'
const RULES = { 'war.casualty.rate': 0.15, 'war.wounded.share': 0.5, 'war.wounded.delay': 3, 'war.flank': 0.2, 'war.cohesion.win': 0.05, 'war.cohesion.loss': 0.08, 'war.rout.threshold': 0.95, 'war.pursuit': 0.2 }, sum = a => a.reduce((s, x) => s + x, 0)
const pool = (tag, more = {}) => ({ combat: { rangedAtk: 1, meleeAtk: 1, meleeDef: 1, speed: 1, tags: [tag], upkeep: {}, ...more } }), unit = (id, p, n, detachment) => ({ id, pool: p, n, cohesion: 1, supply: 1, originCell: 'none', detachment })
const fake = () => { const units = [unit('a1', 'Pike', 100, 'vanguard'), unit('a2', 'Bow', 80, 'center'), unit('d1', 'Pike', 60, 'center'), unit('d2', 'Pike', 30, 'rearguard')]
  return { ruleset: { tuning: {}, pools: { Pike: pool('reach'), Bow: pool('ranged') }, terrain: {}, war: { interaction: {}, harassVsMelee: 0.4 } }, T: k => RULES[k] ?? 0, state: { meta: { turn: 4 }, world: { provinces: { p: { terrain: 'Grassland' } } }, war: { units: Object.fromEntries(units.map(u => [u.id, u])) }, polity: { cells: {} } } } }

test('the phases: men, losses and damage agree with the totals and with the units after the battle', () => {
  const c = fake(), A = { id: 'A', owner: 'x', units: ['a1', 'a2'], tactics: { vanguard: 'seek_battle' } }, D = { id: 'D', owner: 'y', units: ['d1', 'd2'] }, r = battleReport(fight(c, A, D, 'p'), A, D, 'p', 4), F = r.field, U = c.state.war.units
  assert.deepEqual(F.phases.map(p => p.step), ['deployment', 'skirmish', 'melee', 'rout']); assert.deepEqual(F.A.map(x => [x.d, x.tactic]), [['vanguard', 'seek_battle'], ['center', 'balanced']])
  assert.deepEqual(F.phases[0].A.map(x => x.men), [100, 80]); const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-6, `${a} is not ${b}`)
  near(sum(F.phases.flatMap(p => p.A.map(x => x.lost))), r.total_casualties_A); near(sum(F.phases.flatMap(p => p.B.map(x => x.lost))), r.total_casualties_B)
  for (const p of F.phases) { near(sum(p.A.map(x => x.dealt)), sum(p.B.map(x => x.lost))); near(sum(p.B.map(x => x.dealt)), sum(p.A.map(x => x.lost))) }
  near(F.phases[3].A[0].men, U.a1.n); near(F.phases[3].B[1].men, U.d2.n); near(F.phases[3].B[0].cohesion, U.d1.cohesion); assert.ok(F.phases[3].B[0].lost > 0, 'pursuit')
})

test('on the field: attacker left, defender right, closer in the melee, the beaten side falls back', () => {
  const c = fake(), A = { id: 'A', owner: 'x', units: ['a1', 'a2'] }, D = { id: 'D', owner: 'y', units: ['d1', 'd2'] }, r = battleReport(fight(c, A, D, 'p'), A, D, 'p', 4), at = battlePositions(r)
  for (const p of at) { for (const q of Object.values(p.A)) assert.ok(q.x < 0.5 && q.x > 0); for (const q of Object.values(p.B)) assert.ok(q.x > 0.5 && q.x < 1) }
  assert.equal(r.winner, 'A'); assert.ok(at[1].B.center.x < at[0].B.center.x); assert.ok(at[2].B.center.x < at[1].B.center.x); assert.ok(at[3].B.center.x > at[2].B.center.x)
})

test('each type of troops inside a detachment has its own figures and place', () => {
  const c = fake(); c.state.war.units.a3 = unit('a3', 'Bow', 40, 'vanguard'); const A = { id: 'A', owner: 'x', units: ['a1', 'a2', 'a3'] }, D = { id: 'D', owner: 'y', units: ['d1', 'd2'] }, F = battleReport(fight(c, A, D, 'p'), A, D, 'p', 4).field
  assert.deepEqual(F.phases[0].A[0].parts.map(x => [x.pool, x.men]), [['Pike', 100], ['Bow', 40]])
  for (const p of F.phases) for (const x of [...p.A, ...p.B]) for (const k of ['men', 'lost', 'dealt', 'strength']) assert.ok(Math.abs(sum(x.parts.map(y => y[k])) - x[k]) < 1e-6, k)
  const field = { w: 860, h: 480, top: 24, foot: 34 }, pools = ['a', 'b', 'c', 'd', 'e', 'f', 'g'], far = troopSpots({ x: 0.04, y: 0.5 }, pools, 'A', field)
  assert.equal(new Set(Object.values(far.at).map(String)).size, 7); assert.ok(far.frame[0] >= 0 && Object.values(far.at).every(([x]) => x > 0 && x < 430)); assert.ok(troopSpots({ x: 0.55, y: 0.5 }, ['a', 'b'], 'B', field).at.a[0] > 430) })

test('the mark of a battle is hit before the army beside it', () => {
  const g = geometry({ w: 5, h: 5 }), [x, y] = battleSpot(g, 'p:2,2'), [cx, cy] = g.ctr(2, 2), armies = [{ position: 'p:2,2' }]
  assert.deepEqual(hitAt(g, 1, [], armies, [], x, y, ['p:2,2']), { battle: 'p:2,2' }); assert.deepEqual(hitAt(g, 1, [], armies, [], cx, cy, ['p:2,2']), { armies })
})

test('Disband sends the whole army home, standing troops too; only the owner may', async () => {
  const readJson = async p => JSON.parse(readFileSync(new URL('../' + p, import.meta.url))), c = new EngineClient(); await c.init(await readPackage(readJson, 'scenarios/demo'), await readJson('data/ruleset.json'))
  const me = c.state.player ?? 'vantiria', W = c.state.war, key = Object.keys(c.state.polity.cells).find(k => c.viewCtx().derive.worldmap.regionOwner(k.split('|')[2]) === me), cell = c.state.polity.cells[key], P = Object.keys(c.state.world.provinces).find(p => c.state.world.provinces[p].owner === me)
  const before = cell.labourCommitted['Shock Infantry'] ?? 0; cell.labour['Shock Infantry'] = 500; cell.labourCommitted['Shock Infantry'] = before + 50
  for (const [id, kind, n] of [['ux', 'levy', 30], ['uy', 'standing', 20]]) W.units[id] = { id, army: 'ax', originCell: key, pool: 'Shock Infantry', n, mustered: n, kind, cohesion: 1, supply: 1, wounded: [] }
  W.armies.ax = { id: 'ax', owner: me, units: ['ux', 'uy'], position: P, prev: P, destination: null, path: [], tactic: 'balanced', stance: 'hold', traits: [] }; c.version++
  const ctx = c.ctx(), t = ctx.registry.get('disbandArmy'), act = country => ({ type: 'disbandArmy', actor: { kind: 'government', country }, params: { armyId: 'ax' } })
  assert.equal(t.validate(ctx, act('nobody')).ok, false); assert.equal(t.validate(ctx, act(me)).ok, true); assert.ok(t.impact(ctx, act(me), key).relief > 0)
  t.apply(ctx, act(me)); assert.equal(ctx.state.war.armies.ax, undefined); assert.equal(ctx.state.war.units.uy, undefined); assert.equal(ctx.state.polity.cells[key].labourCommitted['Shock Infantry'], before)
})
