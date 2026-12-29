// Rebels whose home Country is occupied to the last province call the Peace Conference themselves (war__kb Rule 46d; designer 2026-12-29).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readPackage } from '../src/data/loaders/readPackage.js'
import { EngineClient } from '../src/client/engineClient.js'
import { mustSign, pressRebels, resolveNegotiations, enactInternal } from '../src/modules/diplomacy/negotiation.js'
import { rebelTerms } from '../src/modules/war/rebelPeace.js'
import { leavingLand } from '../src/modules/war/internal.js'
const readJson = async path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url)))
const tune = (c, k, v) => { c.ruleset.tuning[k] = { value: v, status: 'placeholder' } }
async function uprising(goal, need) {
  const c = new EngineClient(); await c.init(await readPackage(readJson, 'scenarios/demo'), await readJson('data/ruleset.json'))
  const r = c.state.world.regionSnapshot.assignment['p:5,5'], cell = Object.values(c.state.polity.cells).find(x => x.region === r && x.estate === 'peasants' && x.nation === 'vantir'), id = 'identity_autonomy'
  ;(c.state.polity.law.vantiria.rights.Retinue ??= []).push({ scope: { kind: 'cell', nation: cell.nation, estate: cell.estate, region: cell.region }, value: 0.5, declaredTurn: 0 })
  cell.grievance[id] = 0.95; c.state.polity.rung[`${cell.key}|${id}`] = 4; c.state.polity.momentum[`${cell.key}|${id}`] = 3; c.state.admin.governments.vantiria.controlSupply = 0
  tune(c, 'civil.secede.turns', 99); tune(c, 'civil.calm.turns', 99); await c.endTurn()
  const bloc = Object.values(c.state.war.blocs)[0]; Object.assign(bloc, { goal, need }); return { c, bloc, war: c.state.war.wars.find(w => w.internal) } }
/** Every province of the Country that the rebels do not hold is occupied by `by`. */
const overrun = (c, ctx, by, except = 0) => { const O = c.state.war.occupations; Object.entries(c.state.world.provinces).filter(([p, x]) => x.owner === 'vantiria' && !O[p]).sort((x, y) => y[1].population - x[1].population).slice(except).forEach(([p]) => { O[p] = { occupier: by, since: 1 } }); ctx.bump() }
const talks = (c, war) => Object.values(c.state.diplomacy.negotiations).find(n => n.war === war.id)

test('no conference while the home Country still holds a province; one as soon as others hold the rest, in whatever war', async () => {
  const { c, bloc, war } = await uprising('independence', 'identity_autonomy'), ctx = c.ctx(); c.state = ctx.state
  overrun(c, ctx, 'kerinia', 1); pressRebels(ctx); assert.equal(talks(c, war), undefined)
  overrun(c, ctx, 'kerinia'); pressRebels(ctx)
  const n = talks(c, war); assert.deepEqual([n.a, n.b, n.internal, n.accepted.a, n.accepted.b], ['vantiria', bloc.id, true, false, true])
  assert.deepEqual(n.terms.b.map(t => t.spec.kind), ['Secession']); pressRebels(ctx); assert.equal(n.terms.b.length, 1, 'asked once')
})
test('a Government without land must accept, the player included: the rebels leave with what they hold', async () => {
  const { c, war } = await uprising('independence', 'identity_autonomy'), ctx = c.ctx(); c.state = ctx.state
  overrun(c, ctx, 'kerinia'); pressRebels(ctx); const n = talks(c, war); assert.equal(mustSign(ctx, n, 'vantiria'), true); assert.equal(ctx.registry.get('acceptTerms').gateDomain(ctx, { actor: { kind: 'government', country: 'vantiria' }, params: { id: n.id } }), null)
  resolveNegotiations(ctx); assert.equal(n.state, 'concluded'); assert.equal(Object.values(c.state.war.blocs)[0].status, 'seceded')
})
test('rebels with a grievance ask for lighter Duties and Rights, for themselves only; once land is free again the Government may refuse', async () => {
  const { c, bloc, war } = await uprising('concession', 'fairness'), ctx = c.ctx(); c.state = ctx.state
  overrun(c, ctx, 'kerinia'); pressRebels(ctx); const n = talks(c, war); assert.ok(n.terms.b.length > 0 && n.terms.b.every(t => t.spec.kind === 'Concession'), JSON.stringify(n.terms.b.map(t => t.spec)))
  const mine = Object.values(c.state.polity.cells).filter(x => x.flags?.rebel === bloc.id).map(x => x.key).sort()
  for (const t of n.terms.b) assert.deepEqual(t.spec.entry.scope, { kind: 'group', cells: mine })
  const p = Object.keys(c.state.war.occupations).filter(x => c.state.war.occupations[x].occupier === 'kerinia').sort((x, y) => c.state.world.provinces[y].population - c.state.world.provinces[x].population)[0]; delete c.state.war.occupations[p]; ctx.bump()
  assert.equal(mustSign(ctx, n, 'vantiria'), false)
  c.state.war.occupations[p] = { occupier: 'kerinia', since: 1 }; ctx.bump(); resolveNegotiations(ctx); assert.equal(c.state.war.blocs[bloc.id].status, 'conceded')
})
test('rebels who hold the whole Country alone: self-governance leaves with its nation and may take the rest as a Dependency; other goals ask for wide reforms, never for a Country', async () => {
  const { c, bloc, war } = await uprising('concession', 'fairness'), ctx = c.ctx(); c.state = ctx.state; overrun(c, ctx, bloc.id)
  const laws = rebelTerms(ctx, war.id), mine = Object.values(c.state.polity.cells).filter(x => x.flags?.rebel === bloc.id).length
  assert.ok(laws.every(t => t.kind === 'Concession') && laws.some(t => t.entry.id === 'CouncilNational')); assert.ok(laws[0].entry.scope.cells.length > mine, 'for everyone of their Estates')
  bloc.goal = 'independence'; const land = leavingLand(ctx, bloc), all = Object.values(c.state.world.provinces).filter(p => p.owner === 'vantiria').length
  if (land.length < all) { const [t] = rebelTerms(ctx, war.id); assert.equal(t.kind, 'Secession')
    enactInternal(ctx, war, [{ spec: { ...t, vassal: true } }]); assert.ok(Object.values(c.state.world.provinces).some(p => p.owner === 'vantiria')); assert.ok(land.every(p => c.state.world.provinces[p].owner === bloc.country2)); assert.ok(!Object.values(c.state.war.occupations).some(o => o.occupier === bloc.id))
    assert.ok(c.state.diplomacy.treaties.some(x => x.kind === 'Dependency' && x.overlord === bloc.country2 && x.subject === 'vantiria')) } else assert.ok(rebelTerms(ctx, war.id).every(t => t.kind === 'Concession'))
})
test('after a peace the same people rise again over the same need only as the stronger side', async () => {
  const { c, bloc, war } = await uprising('concession', 'fairness'), ctx = c.ctx(); c.state = ctx.state; const cell = Object.values(c.state.polity.cells).find(x => x.flags?.rebel === bloc.id), W = c.state.war, army = { ...Object.values(W.armies).find(a => a.owner === bloc.id) }, unit = { ...W.units[army.units[0]] }
  enactInternal(ctx, war, []); assert.equal(cell.flags.settled, 'fairness'); c.state.polity.rung[`${cell.key}|fairness`] = 4; cell.grievance.fairness = 0.95; for (const k of Object.keys(c.state.polity.rung)) if (k.startsWith(cell.key) && !k.endsWith('fairness')) c.state.polity.rung[k] = 0
  const rises = () => { ctx.bump(); return ctx.registry.get('armedRevolt').propose(ctx, cell.key) }
  for (const a of Object.values(W.armies)) if (a.owner === 'vantiria') delete W.armies[a.id]
  assert.ok(rises(), 'nobody left to stop them')
  W.units.guard = { ...unit, id: 'guard', n: 1e6 }; W.armies.guard = { ...army, id: 'guard', owner: 'vantiria', units: ['guard'], position: Object.keys(c.state.world.provinces).find(p => c.state.world.provinces[p].owner === 'vantiria') }; assert.equal(rises(), null, 'the Government is stronger')
  delete cell.flags.settled; assert.ok(rises(), 'a first rising asks no such question')
})
