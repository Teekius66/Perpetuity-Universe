// Diplomacy > War (client/readoutsWar.js), and an ally of a Confederation that is sure of the player's consent (diplomacy/confederation.js). kb: ui (Workspace Specs, World), diplomacy (Confederation).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readPackage } from '../src/data/loaders/readPackage.js'
import { EngineClient } from '../src/client/engineClient.js'
import { warReadouts } from '../src/client/readoutsWar.js'
import { foreignVetoes } from '../src/modules/diplomacy/treaties.js'
import { noteAtOnce, heldOrders } from '../src/modules/diplomacy/confederation.js'
import { addReputation } from '../src/modules/diplomacy/readouts.js'

const rj = async p => JSON.parse(readFileSync(new URL('../' + p, import.meta.url)))
const boot = async () => { const c = new EngineClient(); await c.init(await readPackage(rj, 'scenarios/elental'), await rj('data/ruleset.json')); return c }
const me = (await boot()).state.player, foe = 'alatyr', ally = 'yuku', other = 'family'

test('the war desk compares the sides and counts conquered people for each Country apart', async () => {
  const c = await boot(), S = c.state, desk = () => warReadouts.warDesk(c, c.ctx(), { country: me }), land = o => Object.keys(S.world.provinces).filter(p => S.world.provinces[p].owner === o)
  assert.deepEqual(desk().mine, [])
  S.war.wars.push({ id: 'W1', a: me, b: foe, active: true, startedTurn: 0, goals: [] }, { id: 'W2', a: ally, b: foe, active: true, startedTurn: 0, chained: true, chainedFrom: 'W1' }, { id: 'W3', a: other, b: ally, active: true, startedTurn: 0 })
  for (const p of land(foe)) S.war.occupations[p] = { occupier: ally, since: 0 }
  const { mine: [w], others } = desk()
  assert.deepEqual([w.sides.us.map(r => r.id), w.sides.them.map(r => r.id), others.map(o => o.id)], [[me, ally], [foe], ['W2', 'W3']]); assert.equal(w.sides.them[0].lost.share, 1); assert.equal(w.sides.us[0].lost.share, 0); assert.equal(w.conference, false)
  assert.ok(w.balance > 0 && w.balance <= 1); for (const r of [...w.sides.us, ...w.sides.them]) assert.equal(r.potential, r.standing + r.levy + r.home)
  S.war.occupations[land(me)[0]] = { occupier: foe, since: 0 }; const again = desk().mine[0]; assert.equal(again.sides.them[0].lost.share, 1); assert.equal(again.sides.us[0].lost.provinces, 1)
})

test('an ally that is sure of consent does not wait for the player, unless it was vetoed lately', async () => {
  const c = await boot(), ctx = c.ctx(), D = ctx.state.diplomacy, war = { id: 'd', actor: { kind: 'government', country: ally }, type: 'declareWar', params: { target: other, goals: [] } }
  D.treaties.push({ id: 'cf', kind: 'Confederation', status: 'active', since: 0, parties: [me, ally], axes: [], spheres: ['war'], duties: [] }); ctx.bump()
  assert.deepEqual(foreignVetoes(ctx, war, 'war'), [me], 'indifferent to the target: it asks')
  addReputation(ctx, me, other, -1, 'broken-promise'); ctx.bump(); assert.deepEqual(foreignVetoes(ctx, war, 'war'), [], 'the player dislikes the target')
  noteAtOnce(ctx, war, 'war'); noteAtOnce(ctx, war, 'war'); assert.equal(D.joint.length, 1); assert.equal(D.joint[0].atOnce, true); ctx.state.meta.turn++; assert.deepEqual(heldOrders(ctx), [], 'it is done, not held')
  D.joint = []; addReputation(ctx, ally, me, -0.15, 'joint-veto'); ctx.bump(); assert.deepEqual(foreignVetoes(ctx, war, 'war'), [me])
})
