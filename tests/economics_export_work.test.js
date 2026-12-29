// Work for neighbours (economics kb, Trade-Zone Edges, 2026-12-29): workshops make what the zone next door lacks, only where a scenario switches it on.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { EngineClient } from '../src/client/engineClient.js'
import { readPackage } from '../src/data/loaders/readPackage.js'
import { neighbourWork } from '../src/modules/economics/exportWork.js'
import { agreementCover, wealthIncome } from '../src/modules/economics/agreement.js'

const readJson = async p => JSON.parse(await fs.readFile(p, 'utf8')), rules = await readJson('data/ruleset.json')
async function play(scenario, turns) { const c = new EngineClient(); await c.init(await readPackage(readJson, `scenarios/${scenario}`), rules); for (let i = 0; i < turns; i++) await c.endTurn({ autopilot: true }); return c }
const balance = await play('elental_balance', 6)

test('off by default: other scenarios have no work for neighbours', async () => {
  assert.equal(rules.tuning['trade.orders'].value, 0); const c = await play('demo', 2); assert.equal(neighbourWork(c.ctx()), null)
})
test('only made goods, never by a zone that lacks or buys the good itself', () => {
  const ctx = balance.ctx(), work = neighbourWork(ctx), E = ctx.state.economy; assert.ok(work?.size > 0)
  for (const [zone, goods] of work) for (const [g, q] of Object.entries(goods)) { assert.ok(ctx.ruleset.goods[g].recipe, g); assert.ok(q > 0)
    const m = E.lastMarket[zone][g]; assert.ok(m.demand + (m.asked ?? 0) - m.stock - (m.used ?? 0) <= 1 + 1e-6, `${zone} lacks ${g} itself`)
    assert.ok(!Object.entries(E.currentFlow).some(([r, gs]) => r.endsWith(`~${zone}`) && gs[g] > 0), `${zone} buys ${g}`) }
})
test('made goods cross borders, and a good treaty is worth a tenth of the income to several Countries', () => {
  const ctx = balance.ctx(), P = ctx.state.world.provinces, E = ctx.state.economy, ids = Object.keys(ctx.state.countries).filter(c => wealthIncome(ctx, c) > 0)
  const crossed = Object.entries(E.currentFlow).filter(([r]) => { const [x, y] = r.split('~').map(p => P[p]?.owner); return x && y && x !== y }).flatMap(([, gs]) => Object.keys(gs)); assert.ok(crossed.some(g => ctx.ruleset.goods[g].recipe))
  const good = ids.filter(a => ids.some(b => b !== a && agreementCover(ctx, a, b, { access: 100, exemption: 100 }) >= 0.1 * wealthIncome(ctx, a))); assert.ok(good.length >= 5, `${good.length} Countries`)
})
