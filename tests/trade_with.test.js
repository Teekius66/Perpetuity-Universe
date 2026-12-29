// The trade section of the Country card (`tradeWith`), the type Military for benevolent neutrality, and its place among the offers (client/readoutsDiplomacy.js, termWords.js, termCatalog.js; kb: ui, Docked Detail Panel, Workspace Specs, World).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readPackage } from '../src/data/loaders/readPackage.js'
import { EngineClient } from '../src/client/engineClient.js'
import { diplomacyReadouts } from '../src/client/readoutsDiplomacy.js'
import { goodsReadouts } from '../src/client/readoutsGoods.js'
import { talksDesk } from '../src/client/negotiationScreen.js'
import { reopen } from '../src/client/termCatalog.js'
import { treatyType } from '../src/client/termWords.js'

const rj = async p => JSON.parse(readFileSync(new URL('../' + p, import.meta.url)))
const c = new EngineClient(); await c.init(await readPackage(rj, 'scenarios/elental_balance'), await rj('data/ruleset.json'))
const me = 'venz', near = (a, b) => Math.abs(a - b) < 1e-6 * Math.max(1, Math.abs(b))
const with_ = (ctx, a, b) => diplomacyReadouts.tradeWith(c, ctx, { country: a, other: b })

test('before the first turn there is nothing on record', () => { const t = with_(c.viewCtx(), me, 'morvane'); assert.deepEqual([t.recorded, t.out, t.in], [false, [], []]) })

test('trade with every partner adds up to the external trade of the Trade tab, and both sides see the same goods', async () => {
  for (let i = 0; i < 4; i++) await c.endTurn()
  const ctx = c.viewCtx(), others = Object.keys(ctx.state.countries).filter(x => x !== me), routes = goodsReadouts.tradeRoutes(c, ctx, { country: me }).external.flatMap(r => [r, r.back]).filter(Boolean), sum = l => l.reduce((s, r) => s + r.qty, 0)
  const all = others.map(x => with_(ctx, me, x)); assert.ok(routes.length > 0)
  assert.ok(near(sum(all.flatMap(t => t.out)), sum(routes.filter(r => r.from === me)))); assert.ok(near(sum(all.flatMap(t => t.in)), sum(routes.filter(r => r.to === me))))
  const partner = others.find((x, i) => all[i].out.length + all[i].in.length), mine = with_(ctx, me, partner), theirs = with_(ctx, partner, me)
  const key = l => l.map(r => `${r.good} ${r.qty.toFixed(4)} ${r.value.toFixed(4)}`).sort(); assert.deepEqual(key(mine.out), key(theirs.in)); assert.deepEqual(key(mine.in), key(theirs.out))
  for (const r of [...mine.out, ...mine.in]) { assert.ok(r.share === null || (r.share >= 0 && r.share <= 1)); assert.ok(r.gain >= r.localGain && r.ours >= 0 && r.theirs >= 0) } })

test('benevolent neutrality is of the type Military, every other pact stays an Alliance', () => {
  assert.equal(treatyType({ kind: 'Alliance', tier: 'BenevolentNeutrality' }), 'Military'); for (const tier of ['Defensive', 'StandingOffensive', 'Coalition', 'Guarantee']) assert.equal(treatyType({ kind: 'Alliance', tier }), 'Alliance')
  assert.equal(treatyType({ kind: 'MilitaryAccess' }), 'Passage'); assert.equal(treatyType({ kind: 'Cooperation' }), 'Cooperation') })

test('Relations and the offers name it so too', () => {
  const ctx = c.viewCtx(), T = ctx.state.diplomacy.treaties, before = [...T], state = () => diplomacyReadouts.relationStates(c, c.viewCtx(), { country: me }).morvane
  const put = tier => { T.length = 0; T.push({ id: 'x', kind: 'Alliance', tier, status: 'active', parties: [me, 'morvane'], since: 0, axes: [] }) }, wars = ctx.state.war.wars.splice(0)
  try { put('BenevolentNeutrality'); assert.equal(state(), 'military'); put('Defensive'); assert.equal(state(), 'alliance') } finally { T.length = 0; T.push(...before); ctx.state.war.wars.push(...wars) }
  const { offers } = talksDesk(c, { country: me, where: { with: 'morvane' } }), of = tier => reopen(offers, { kind: 'Alliance', tier, axes: [] })?.offer
  assert.equal(offers.find(o => o.id === of('BenevolentNeutrality')).name, 'Military'); assert.equal(offers.find(o => o.id === of('Defensive')).name, 'Alliance') })

test('Export and Import of Relations: the same worth as the trade section, for every partner at once', () => {
  const ctx = c.viewCtx(), t = diplomacyReadouts.partnerTrade(c, ctx, { country: me }), sum = (l, k) => l.reduce((s, r) => s + r[k], 0); assert.ok(t.recorded && t.income > 0)
  for (const [x, v] of Object.entries(t.by)) { const w = with_(ctx, me, x); assert.ok(near(v.out, sum(w.out, 'value')), x); assert.ok(near(v.in, sum(w.in, 'value')), x) }
  assert.ok(Object.values(t.by).some(v => v.out + v.in > 0)) })

test('Countries: the titular Nation first, then the others with over 10% of the people', async () => {
  const rows = await c.query('countries', { country: me }); for (const r of rows) { assert.ok(r.nations.every(n => n.titular || n.share > 0.1)); assert.ok(r.nations[0].titular, r.id) }
  assert.ok(rows.some(r => r.nations.some(n => !n.titular))) })
