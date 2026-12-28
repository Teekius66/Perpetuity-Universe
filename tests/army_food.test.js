// Government purchases and the armies' food (economics/trade.js leftForArmies, economics/treasury.js upkeepInKind; tuning `purchase.leaveArmies`).
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { EngineClient } from '../src/client/engineClient.js'
import { readPackage } from '../src/data/loaders/readPackage.js'
import { purchase } from '../src/modules/economics/trade.js'
import { capitalOf, upkeepInKind } from '../src/modules/economics/treasury.js'

const readJson = async p => JSON.parse(await fs.readFile(p, 'utf8')), rules = await readJson('data/ruleset.json')
const near = (a, b, d = 1e-6) => assert.ok(Math.abs(a - b) < d, `${a} is not ${b}`)
/** A demo game with 100 Bread in the capital's zone, of which the armies need 30. */
async function market(share) {
  const c = new EngineClient(); await c.init(await readPackage(readJson, 'scenarios/demo'), rules); await c.endTurn()
  const ctx = c.ctx(), S = ctx.state, me = S.player, at = capitalOf(ctx, me), zone = ctx.derive.economics.zoneOf(at), stock = p => (S.economy.warehouses[p] ??= { capacity: null, stock: {} }).stock
  for (const p of ctx.derive.economics.zones()[zone]) stock(p).Bread = 0
  stock(at).Bread = 100
  ctx.ruleset = { ...ctx.ruleset, tuning: { ...ctx.ruleset.tuning, 'purchase.leaveArmies': { value: share } } }
  ctx.scratch = { ...ctx.scratch, mil: { [zone]: { Bread: 30 } } }
  S.admin.governments[me].inventory = {}
  return { ctx, me, at, gov: S.admin.governments[me], left: () => stock(at).Bread } }

test('a purchase leaves the armies\' share on the market', async () => {
  const m = await market(1), got = purchase(m.ctx, m.me, 'Bread', 1000, m.at, 1e9)
  near(got.bought, 70); near(m.left(), 30); near(m.gov.inventory.Bread, 70)
})
test('at 0 a purchase may take everything', async () => {
  assert.equal(rules.tuning['purchase.leaveArmies'].value, 1, 'the ordinary value')
  const m = await market(0), got = purchase(m.ctx, m.me, 'Bread', 1000, m.at, 1e9)
  near(got.bought, 100); near(m.left(), 0)
})
test('a Government does not pay its upkeep with the food its own armies need', async () => {
  const dial = { entries: [{ mandatory: true, floor: 1e9 }] }
  for (const [share, kept] of [[1, 40], [0, 0]]) { const m = await market(share); m.gov.inventory = { Bread: 100 }
    m.ctx.derive = { ...m.ctx.derive, war: { ...m.ctx.derive.war, upkeepBySource: () => [{ province: m.at, owner: m.me, good: 'Bread', qty: 40 }, { province: m.at, owner: 'someone else', good: 'Bread', qty: 500 }] } }
    upkeepInKind(m.ctx, m.me, dial); near(m.gov.inventory.Bread, kept) }
})
