import test from 'node:test'
import assert from 'node:assert/strict'
import { makeCtx } from '../src/engine/engine.js'
import { diplomacyModule, makeDiplomacyState } from '../src/modules/diplomacy/module.js'
import { ownerTradeFactor, borderOpenness } from '../src/modules/diplomacy/border.js'
import { tradeFactor } from '../src/modules/diplomacy/treaties.js'
import { ruleset, modules, registry, makeState } from './fixtures.js'

// Row of 4 provinces p:0,0 .. p:3,0. A owns 0-1, B owns 2-3. Gravity (tradeInfra 50 everywhere, lastOutput boosted at p:0,0):
//   g(0,0)=512500  g(1,0)=287500  g(2,0)=50000  g(3,0)=37500  -> with one owner, or a border that treaties open completely, everything climbs to p:0,0; else p:2,0 and p:3,0 form their own zone.
const GOODS4 = ['Grain', 'Wool', 'Wine', 'Cloth']
const FREE = { access: 100, exemption: 100 }          // full access, every tariff waived

function world({ bans = [], embargo = false, owners = ['A', 'A', 'B', 'B'], rs = ruleset, withDiplomacy = true, trade = null, acts = [], tariffs = {} } = {}) {
  const s = makeState()
  ;['p:0,0', 'p:1,0', 'p:2,0', 'p:3,0'].forEach((id, i) => { s.world.provinces[id].owner = owners[i] })
  s.economy.lastOutput = { 'p:0,0': 10000 }
  s.countries = { A: {}, B: {} }
  s.diplomacy = makeDiplomacyState()
  const axes = bans.map(good => ({ axis: 'ResourceExportBan', terms: { good } }))
  if (embargo) axes.push({ axis: 'TradeAccess', terms: { embargo: 'A' } })
  if (axes.length) s.diplomacy.treaties.push({ id: 'tr0', kind: 'Sanction', status: 'active', since: 0, imposers: ['A'], target: 'B', axes })
  if (trade) s.diplomacy.treaties.push({ id: 'tr1', kind: 'Cooperation', status: 'active', since: 0, parties: ['A', 'B'], axes: [trade].flat().map(terms => ({ axis: 'TradeAccess', terms })) })
  if (acts.length) s.diplomacy.tariffActs = acts
  s.economy.tariffs = tariffs
  return makeCtx(structuredClone(s), rs, { modules: withDiplomacy ? [...modules, diplomacyModule] : modules, registry, start: s })
}
const zonesOf = ctx => Object.values(ctx.derive.economics.zones()).map(ps => [...ps].sort().join(' ')).sort()
const ONE = ['p:0,0 p:1,0 p:2,0 p:3,0'], SPLIT = ['p:0,0 p:1,0', 'p:2,0 p:3,0']

test('zones: a trade zone stays inside its Country, however open the border', () => {
  assert.deepEqual(zonesOf(world()), SPLIT); assert.equal(borderOpenness(world(), 'A', 'B'), 1)
  assert.deepEqual(zonesOf(world({ withDiplomacy: false })), SPLIT, 'no Diplomacy module: no treaties, so borders hold')
})
test('zones: treaties that make the border completely transparent join the zones; anything less does not', () => {
  const joined = [{ trade: FREE }, { trade: { access: 100, tariffCap: 0 } }, { trade: [{ access: 100 }, { tariffCap: 0, of: 'A' }, { tariffCap: 0, of: 'B' }] }, { trade: FREE, tariffs: { A: 0.3, B: 0.3 } }]
  for (const opts of joined) { const ctx = world(opts); assert.equal(ctx.derive.diplomacy.openBorder('A', 'B'), true, JSON.stringify(opts)); assert.equal(ctx.derive.diplomacy.openBorder('B', 'A'), true); assert.deepEqual(zonesOf(ctx), ONE); assert.equal(ctx.derive.economics.zoneOf('p:3,0'), 'p:0,0') }
  const apart = [{ trade: { access: 90, exemption: 100 } }, { trade: { access: 100 } }, { trade: { exemption: 100 } }, { trade: { access: 100, exemption: 50 } }, { trade: { access: 100, exemption: 100, goods: ['Grain'] } }, { trade: { access: 100, tariffCap: 0, of: 'A' } },
    { trade: FREE, bans: ['Grain'] }, { trade: FREE, embargo: true }, { trade: FREE, acts: [{ imposer: 'A', target: 'B', rate: 0.1 }] }]
  for (const opts of apart) { const ctx = world(opts); assert.equal(ctx.derive.diplomacy.openBorder('A', 'B'), false, JSON.stringify(opts)); assert.deepEqual(zonesOf(ctx), SPLIT, JSON.stringify(opts)) }
})
test('zones: a single-owner world is unchanged', () => {
  assert.deepEqual(zonesOf(world({ owners: ['A', 'A', 'A', 'A'] })), ONE)
})
test('borderOpenness: a ban on two of four goods halves it', () => assert.equal(borderOpenness(world({ bans: ['Grain', 'Wool'] }), 'A', 'B'), 0.5))
test('zones: unowned land or water never pulls across an owner boundary', () => {
  assert.deepEqual(zonesOf(world({ owners: ['A', 'A', null, null] })), SPLIT)
})
test('zoneEdges: a split gives one edge between the two hubs; a merged zone has none', () => {
  const split = world(), merged = world({ trade: FREE })
  assert.deepEqual(split.derive.economics.zones && Object.keys(split.derive.economics.zones()).sort(), ['p:0,0', 'p:2,0'])
  assert.deepEqual(merged.derive.economics.zones && Object.keys(merged.derive.economics.zones()), ['p:0,0'])
})
test('borderOpenness: 1 unrestricted / same owner / unowned; 0 under embargo', () => {
  const ctx = world()
  assert.equal(borderOpenness(ctx, 'A', 'B'), 1); assert.equal(borderOpenness(ctx, 'A', 'A'), 1); assert.equal(borderOpenness(ctx, 'A', null), 1)
  assert.equal(borderOpenness(world({ embargo: true }), 'A', 'B'), 0); assert.equal(borderOpenness(world({ embargo: true }), 'B', 'A'), 0, 'symmetric')
  assert.equal(world().derive.diplomacy.borderOpenness('A', 'B'), 1, 'registered as a derive')
})
test('ownerTradeFactor agrees with treaties.tradeFactor for every good, in both directions', () => {
  for (const opts of [{}, { embargo: true }, { bans: ['Grain'] }, { bans: ['Wool', 'Cloth'] }]) {
    const ctx = world(opts)
    for (const g of GOODS4) {
      assert.equal(ownerTradeFactor(ctx, 'A', 'B', g), tradeFactor(ctx, 'p:0,0', 'p:3,0', g), `${JSON.stringify(opts)} ${g}`)
      assert.equal(ownerTradeFactor(ctx, 'B', 'A', g), tradeFactor(ctx, 'p:3,0', 'p:0,0', g), `${JSON.stringify(opts)} ${g} reversed`)
    }
  }
})
