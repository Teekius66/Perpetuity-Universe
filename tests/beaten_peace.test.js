// A beaten Country (every province occupied, nobody beside it) must accept any peace, Vetoes included; a whole Country can be ceded, occupied or not. kb: war (Peace Conference, Rule 46b). On the elental package.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readPackage } from '../src/data/loaders/readPackage.js'
import { EngineClient } from '../src/client/engineClient.js'
import { resolveNegotiations, hooks, MUST_SIGN } from '../src/modules/diplomacy/negotiation.js'
import { talksDesk, blankTalks } from '../src/client/negotiationScreen.js'

const rj = async p => JSON.parse(readFileSync(new URL('../' + p, import.meta.url)))
const pkg = await readPackage(rj, 'scenarios/elental'), rules = await rj('data/ruleset.json')
const landOf = (S, c) => Object.keys(S.world.provinces).filter(p => S.world.provinces[p].owner === c)
const boot = async (free = 0) => { const c = new EngineClient(); await c.init(structuredClone(pkg), rules); const S = c.state, me = S.player, [foe, ally] = Object.keys(S.countries).filter(x => x !== me)
  S.war.wars.push({ id: 'W1', a: me, b: foe, active: true, startedTurn: 0, goals: [] })
  for (const p of landOf(S, foe).slice(free)) S.war.occupations[p] = { occupier: me, since: 0 }
  return { c, S, me, foe, ally, land: landOf(S, foe) } }
const cedeAll = (land, to, extra = {}) => land.map(province => ({ kind: 'Cede', province, recipient: to, axes: [], ...extra }))
const send = (ctx, country, params) => { const a = { id: 't', actor: { kind: 'government', country }, type: 'sendTerms', params }, t = ctx.registry.get('sendTerms'), v = t.validate(ctx, a); if (v.ok !== false) t.apply(ctx, a); return { v, gate: t.gateDomain(ctx, a) } }
const session = ctx => Object.values(ctx.state.diplomacy.negotiations).at(-1)

test('beaten = every province occupied by its enemies and no ally in the war', async () => {
  const { c, S, me, foe, ally, land } = await boot(), is = () => c.ctx().derive.war.beaten(foe, me)
  assert.equal(is(), true); assert.equal(c.ctx().derive.war.beaten(me, foe), false)
  S.war.occupations[land[0]].occupier = ally; assert.equal(is(), false, 'held by somebody it is not at war with')
  S.war.wars.push({ id: 'W2', a: ally, b: foe, active: true, startedTurn: 0 }); assert.equal(is(), true, 'another enemy holds the rest')
  delete S.war.occupations[land[0]]; assert.equal(is(), false, 'one province is free'); S.war.occupations[land[0]] = { occupier: me, since: 0 }
  S.war.wars.push({ id: 'W3', a: me, b: ally, active: true, startedTurn: 0, chained: true, chainedFrom: 'W1' }); assert.equal(is(), false, 'an ally fights on')
})

test('a beaten Country signs the loss of all its land and every optional term, although its Veto holders refuse', async () => {
  const { c, me, foe, land } = await boot(), ctx = c.ctx(), veto = hooks.vetoed; hooks.vetoed = (x, n, country) => country === foe
  try { const limit = { kind: 'Demand', axes: [{ axis: 'MilitaryCap', terms: { maxMen: 100 } }], class: 'optional' }
    assert.equal(send(ctx, me, { war: 'W1', put: [...cedeAll(land, me), limit], sign: true }).v.ok, true); const n = session(ctx)
    assert.match(ctx.registry.get('withdrawNegotiation').validate(ctx, { actor: { country: foe }, params: { id: n.id } }).reasons[0], new RegExp(MUST_SIGN.slice(0, 20)))
    resolveNegotiations(ctx)
    assert.equal(n.state, 'concluded'); assert.ok(n.result.every(r => r.installed)); assert.equal(landOf(ctx.state, foe).length, 0); assert.ok(ctx.state.war.wars.find(w => w.id === 'W1').ended !== undefined)
  } finally { hooks.vetoed = veto }
})

test('with one free province the same terms can be put, but the Country may refuse them', async () => {
  const { c, me, foe, land } = await boot(1), ctx = c.ctx(), veto = hooks.vetoed; hooks.vetoed = (x, n, country) => country === foe
  try { assert.equal(send(ctx, me, { war: 'W1', put: cedeAll(land, me), sign: true }).v.ok, true, 'ceding everything needs no full occupation')
    resolveNegotiations(ctx); assert.notEqual(session(ctx).state, 'concluded'); assert.equal(landOf(ctx.state, foe).length, land.length) } finally { hooks.vetoed = veto }
})

test('the rule holds for the player too: no Veto, no way out, and the signed terms of the winner stand', async () => {
  const { c, S, me, foe } = await boot(), mine = landOf(S, me); S.war.occupations = Object.fromEntries(mine.map(p => [p, { occupier: foe, since: 0 }])); const ctx = c.ctx(), veto = hooks.vetoed; hooks.vetoed = () => false
  try { send(ctx, foe, { war: 'W1', put: cedeAll(mine.slice(0, 3), foe) }); const d = talksDesk(c, { country: me, where: { war: 'W1' }, draft: blankTalks() }); assert.equal(d.beaten.me, true)
    assert.equal(send(ctx, me, { war: 'W1', sign: true }).gate, null, 'its own Veto holders are not asked')
    const n = session(ctx); n.accepted = { a: false, b: false }; resolveNegotiations(ctx); assert.equal(n.state, 'concluded'); assert.ok(mine.slice(0, 3).every(p => ctx.state.world.provinces[p].owner === foe)); assert.equal(ctx.state.diplomacy.failedPeace?.W1, undefined)
  } finally { hooks.vetoed = veto }
})

test('the Vetoes of a beaten Country are not asked at a Peace Conference, whatever their level; with one province free they stop it', async () => {
  const run = async (free, level) => { const { c, S, me, foe, land } = await boot(free), law = S.polity.law[foe]
    law.rights['Veto.war'] = [{ scope: { kind: 'empire' }, value: level, declaredTurn: 0 }]; law.rights.CouncilNational = [{ scope: { kind: 'empire' }, value: true, binding: true, declaredTurn: 0 }]; law.assemblies = { empire: { since: 0 } }; c.version++; c._view = null
    const ctx = c.ctx(); assert.equal(send(ctx, me, { war: 'W1', put: cedeAll(land, me), sign: true }).v.ok, true); const n = session(ctx), vetoed = hooks.vetoed(ctx, n, foe, [])
    resolveNegotiations(ctx); return { state: n.state, vetoed } }
  for (const level of ['weak', 'strong']) { assert.deepEqual(await run(0, level), { state: 'concluded', vetoed: false }, level); const held = await run(1, level); assert.equal(held.vetoed, true, level); assert.notEqual(held.state, 'concluded', level) }
})
