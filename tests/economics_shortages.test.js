// What border Regions lack and a foreign zone next door could sell (economics/shortages.js).
import test from 'node:test'
import assert from 'node:assert/strict'
import { makeCtx } from '../src/engine/engine.js'
import { diplomacyModule, makeDiplomacyState } from '../src/modules/diplomacy/module.js'
import { ruleset, modules, registry, makeState } from './fixtures.js'

const rs = { ...ruleset, goods: { Grain: { tier: 'raw', baseValue: 1 }, Fish: { tier: 'raw', baseValue: 1 }, Flour: { tier: 'semi', baseValue: 5, recipe: { pool: 'x', labourPerRun: 1, outQty: 1, inputs: [{ any: ['Grain'], qty: 1 }] } }, Bread: { tier: 'light', baseValue: 10, recipe: { pool: 'x', labourPerRun: 1, outQty: 1, inputs: [{ any: ['Flour'], qty: 1 }] } } },
  consumption: { subsistence: [{ any: ['Bread'], perCap: 1 }, { any: ['Fish'], perCap: 1 }], comfort: [], luxury: [] } }
/** p:0,0 and p:1,0 are A's Region r1; p:2,0 and p:3,0 are B's r2. */
function world({ got = 40, why = 'soldOut', bread = 0, grain = 500, ban = null, tariffs = {} } = {}) {
  const s = makeState(); for (const p of ['p:2,0', 'p:3,0']) { s.world.provinces[p].owner = 'B'; s.world.regionSnapshot.assignment[p] = 'r2' }
  s.countries = { A: {}, B: {} }; s.diplomacy = makeDiplomacyState(); s.economy.tariffs = tariffs
  if (ban) s.diplomacy.treaties.push({ id: 't', kind: 'Sanction', status: 'active', since: 0, imposers: ['B'], target: 'A', axes: [{ axis: 'ResourceExportBan', terms: { good: ban } }] })
  const keys = Object.keys(s.polity.cells), m = (stock, price) => ({ stock, demand: 0, price })
  s.economy.lastTrade = { zones: { 'p:0,0': { owner: 'A', provinces: ['p:0,0', 'p:1,0'] }, 'p:2,0': { owner: 'B', provinces: ['p:2,0', 'p:3,0'] } }, home: Object.fromEntries(keys.map(k => [k, 'p:0,0'])), making: { 'p:0,0': { Bread: { need: 1, made: 0, runs: 0, held: 0 }, Flour: { need: 1, made: 0, runs: 0, held: 0 } } } }
  s.economy.lastMarket = { 'p:0,0': {}, 'p:2,0': { Bread: m(bread, 8), Grain: m(grain, 1), Fish: m(900, 1) } }
  s.economy.lastConsumption = { [keys[0]]: [{ tier: 'subsistence', i: 0, need: 100, granted: 0, got: { Bread: got }, why }, { tier: 'subsistence', i: 1, need: 100, granted: 0, got: { Fish: 90 }, why: 'soldOut' }] }
  return makeCtx(structuredClone(s), rs, { modules: [...modules, diplomacyModule], registry, start: s })
}
const rows = o => world(o).derive.economics.borderShortages('A')

test('a border Region that misses half of a need or more is listed, with the zone next door that has the good left over', () => {
  const [r, ...rest] = rows({ bread: 50, tariffs: { A: 0.1, B: 0.2 } }); assert.equal(rest.length, 0, 'nine tenths of the fish is no shortage')
  assert.deepEqual([r.region, r.tier, r.item, r.cells.length, r.need, r.missing, r.share], ['r1', 'subsistence', 0, 1, 100, 60, 0.5])
  assert.deepEqual(r.sellers[0], { country: 'B', zone: 'p:2,0', good: 'Bread', price: 8, surplus: 50, export: 0.2, import: 0.1 })
  assert.deepEqual([r.sellers[1].good, r.sellers[1].into], ['Grain', 'Bread'], 'then what the bakers ran out of')
})
test('exactly half counts, less does not', () => { assert.equal(rows({ got: 50 }).length, 1); assert.equal(rows({ got: 51 }).length, 0) })
test('nobody to buy from, a ban, or a law that keeps the cell from the market: not listed', () => {
  assert.equal(rows({ grain: 0 }).length, 0); assert.equal(rows({ ban: 'Grain' }).length, 0)
  for (const why of ['barred', 'foreign']) assert.equal(rows({ why }).length, 0)
})
test('empty before the first turn', () => { const ctx = world(); delete ctx.state.economy.lastTrade; assert.deepEqual(ctx.derive.economics.borderShortages('A'), []) })
