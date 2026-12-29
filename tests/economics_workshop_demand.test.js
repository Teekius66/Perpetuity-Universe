// Prices and flows count what the workshops need (economics kb, Prices, 2026-12-29).
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { EngineClient } from '../src/client/engineClient.js'
import { readPackage } from '../src/data/loaders/readPackage.js'
import { balanceOf, scarcity } from '../src/modules/economics/derive.js'

const readJson = async p => JSON.parse(await fs.readFile(p, 'utf8')), rules = await readJson('data/ruleset.json'), sum = a => a.reduce((s, x) => s + x, 0), near = (a, b, m) => assert.ok(Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b)), `${m}: ${a} vs ${b}`)
async function play(weight, turns = 2) { const rs = structuredClone(rules); rs.tuning['price.workshops'] = { value: weight }; const c = new EngineClient(); await c.init(await readPackage(readJson, 'scenarios/demo'), rs); for (let i = 0; i < turns; i++) await c.endTurn(); return c }
const [on, off] = [await play(1), await play(0)], markets = c => Object.entries(c.state.economy.lastMarket).flatMap(([z, gs]) => Object.entries(gs).map(([g, m]) => ({ z, g, m })))

test('balanceOf: a record without workshops is stock against demand', () => {
  assert.deepEqual(balanceOf({ stock: 10, demand: 4, price: 1 }), { supply: 10, demand: 4, spare: 6, lack: 0 }); assert.deepEqual(balanceOf({ stock: 2, demand: 1, used: 5, asked: 9, price: 1 }), { supply: 7, demand: 10, spare: 0, lack: 3 })
})
test('the price follows people, armies and workshops against stock and what was used up', () => {
  const ctx = on.viewCtx(), T = on.state.economy.lastTrade; let seen = 0
  for (const { z, g, m } of markets(on)) { if (!(m.asked > 0)) continue; seen++
    near(m.used, sum(Object.values(T.used[z] ?? {}).map(r => r[g] ?? 0)), `${g} used in ${z}`)
    assert.ok(m.used <= m.asked * (1 + 1e-6) + 1e-6 || rules.goods[g].tier === 'raw', `${g} in ${z}`) }
  assert.ok(seen > 0)
  const [a, b] = ['Grain', 'Timber'].map(g => markets(on).filter(x => x.g === g && x.m.asked > 0)).flat().filter((x, i, l) => l.length > 1 && (i === 0 || i === l.length - 1)), s = x => scarcity(ctx, balanceOf(x.m).supply, balanceOf(x.m).demand)
  near(a.m.price / b.m.price, rules.goods[a.g].baseValue * s(a) / (rules.goods[b.g].baseValue * s(b)), 'two prices stand to each other like base value times scarcity')
})
test('weight 0 gives the old rule: nothing is recorded, raw inputs look unwanted', () => {
  assert.ok(markets(off).every(({ m }) => m.asked === undefined && m.used === undefined))
  const mean = c => { const l = markets(on).filter(x => x.m.asked > 0 && rules.goods[x.g].tier === 'raw').map(x => c.state.economy.lastMarket[x.z]?.[x.g]?.price).filter(x => x > 0); return sum(l) / l.length }
  assert.ok(mean(on) > mean(off))
})
