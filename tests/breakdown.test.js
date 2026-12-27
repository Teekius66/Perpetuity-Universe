// Scope Breakdown (client/readoutsBreakdown.js, economics/income.js): causes add up to the values the game uses, and amounts add up over cells.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readPackage } from '../src/data/loaders/readPackage.js'
import { EngineClient } from '../src/client/engineClient.js'
import { opinionParts, needFactors } from '../src/modules/polity/derive.js'
const readJson = async p => JSON.parse(readFileSync(new URL('../' + p, import.meta.url))), sum = a => a.reduce((s, x) => s + x, 0)
const close = (a, b, m) => assert.ok(Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a)), `${m ?? ''} ${a} vs ${b}`)
const pkg = await readPackage(readJson, 'scenarios/demo'), ruleset = await readJson('data/ruleset.json'), me = pkg.scenario.playerCountry
const c = new EngineClient(); await c.init(pkg, ruleset)
const before = await c.query('breakdown', { country: me })
for (let i = 0; i < 3; i++) await c.endTurn()
const ctx = c.viewCtx(), all = Object.values(ctx.state.polity.cells), mine = all.filter(x => ctx.derive.worldmap.regionOwner(x.region) === me && x.population > 0), book = ctx.state.economy.lastIncome

test('before the first turn no income or consumption is invented', () => {
  assert.equal(before.income, null); assert.equal(before.needs.find(n => n.id === 'subsistence').items, null) })

test('the parts of an Opinion add up to it, in every cell and with modifiers', () => {
  for (const x of all) close(sum(opinionParts(ctx, x.key).map(p => p.value)), ctx.derive.polity.opinionGov(x.key), x.key)
  const k = all[0].key, mods = ctx.state.polity.cells[k].opinionGovMods; mods.push({ id: 'req.3.Bread', value: -0.4 }); ctx.bump()
  close(sum(opinionParts(ctx, k).map(p => p.value)), ctx.derive.polity.opinionGov(k)); mods.pop(); ctx.bump() })

test('income: total = sales + receipts without loans; the scope sums its cells; taxes match the Government revenue from cells', async () => {
  for (const r of Object.values(book)) close(r.total, sum(Object.values(r.sales)) + sum(Object.entries(r.flows).filter(([n, v]) => v > 0 && n !== 'loans').map(([, v]) => v)))
  const b = await c.query('breakdown', { country: me }), recs = mine.map(x => book[x.key]).filter(Boolean)
  close(b.income.total, sum(recs.map(r => r.total))); close(b.income.tax.paid, sum(recs.map(r => r.tax.paid))); close(b.income.tax.ofRevenue, 1); close(b.income.tax.ofIncome, b.income.tax.paid / b.income.total)
  assert.ok(b.income.tax.paid <= b.income.tax.due + 1e-9); assert.ok(b.income.sales.length > 0) })

test('needs: amounts per good add up over the cells of a scope, and give the satisfaction the game uses', async () => {
  const cell = mine[0], b = await c.query('breakdown', { nation: cell.nation, estate: cell.estate, region: cell.region }), n = b.needs.find(x => x.id === 'comfort')
  assert.equal(b.cells, 1); close(sum(n.items.map(i => Math.min(1, i.received / i.required))) / n.items.length, cell.satisfaction.comfort)
  for (const i of n.items) close(i.received, i.granted + sum(Object.values(i.got)))
  const whole = await c.query('breakdown', { country: me }), regions = await Promise.all([...new Set(mine.map(x => x.region))].map(region => c.query('breakdown', { country: me, region })))
  close(whole.needs[0].items[0].received, sum(regions.map(r => r.needs[0].items[0].received))) })

test('at most five causes each way, strongest first; needs without a source say so', async () => {
  const s = c.viewCtx().state.polity.cells[mine[0].key]; for (let i = 1; i <= 8; i++) s.opinionGovMods.push({ id: `req.1.Good${'abcdefgh'[i - 1]}`, value: -i })
  const b = await c.query('breakdown', { nation: s.nation, estate: s.estate, region: s.region }); s.opinionGovMods.length -= 8
  assert.deepEqual(b.opinion.down.map(x => x.label[4]), ['h', 'g', 'f', 'e', 'd']); assert.ok(b.opinion.more >= 3)
  assert.equal(b.needs.find(n => n.id === 'pleasure').status, 'none'); assert.equal(b.needs.find(n => n.id === 'solidarity').status, 'off'); assert.equal(b.needs.find(n => n.id === 'security').status, 'live') })

test('non-material causes are named: war harm on Security', () => {
  const x = ctx.state.polity.cells[mine[0].key]; x.warHarm = 0.3; ctx.bump()
  close(needFactors(ctx, x.key, 'security').find(f => f.id === 'war').harm, 0.3); x.warHarm = 0; ctx.bump() })
