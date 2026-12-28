// One Requisition (internal_politics__kb, Requisition Duty): a share of the chosen goods into the Government's stock, in war and in peace; armies use the stock before they buy; older data with two kinds of requisition still loads.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { EngineClient } from '../src/client/engineClient.js'
import { readPackage } from '../src/data/loaders/readPackage.js'
import { buildState } from '../src/data/loaders/buildState.js'
import { makeSnapshot, readSnapshot } from '../src/client/saveGames.js'
import { entryFacts, ownCells } from '../src/client/lawBook.js'
import { upgradeAct, upgradeLaw } from '../src/modules/polity/say.js'
import { listFault } from '../src/modules/polity/lawEffects.js'

const readJson = async p => JSON.parse(await fs.readFile(p, 'utf8')), rules = await readJson('data/ruleset.json')
const EMPIRE = { kind: 'empire' }, REGION = { kind: 'region', region: 'r1' }, sum = a => a.reduce((s, x) => s + x, 0)
const entry = (value, goods, scope = EMPIRE) => ({ scope, value, declaredTurn: 0, seq: 0, ...(goods ? { goods } : {}) })
async function game(entries, setup) { const c = new EngineClient(); await c.init(await readPackage(readJson, 'scenarios/demo'), rules); await c.endTurn(); const me = c.state.player
  if (entries) c.state.polity.law[me].duties.Requisition = entries; setup?.(c, me); c.version = (c.version ?? 0) + 1; c._view = null
  await c.endTurn(); return { c, me, stock: c.state.admin.governments[me].inventory ?? {} } }
const made = (c, me, good) => sum(ownCells(c.viewCtx(), me).map(k => c.state.economy.lastTrade.cells[k]?.[good] ?? 0))

test('in peace the chosen goods go into the stock, the others stay on the market', async () => {
  const plain = await game(null), good = Object.keys(rules.goods).find(g => made(plain.c, plain.me, g) > 1), other = Object.keys(rules.goods).find(g => g !== good && made(plain.c, plain.me, g) > 1), one = await game([entry(0.4, [good])]), got = g => (one.stock[g] ?? 0) - (plain.stock[g] ?? 0)
  assert.equal(one.c.state.war.wars.length, 0); assert.ok(got(good) > 0); assert.ok(got(good) <= 0.4 * made(plain.c, plain.me, good) + 1e-6); assert.ok(Math.abs(got(other)) < 1e-9)
})

test('without a list every good is taken, except what the workshops used up the same turn', async () => {
  const plain = await game(null), all = await game([entry(0.3)]), T = plain.c.state.economy.lastTrade, all2 = what => g => sum(Object.values(T[what]).flatMap(z => Object.values(z).map(r => r[g] ?? 0))), supply = all2('supply'), used = all2('used')
  const goods = Object.keys(rules.goods).filter(g => made(plain.c, plain.me, g) > 1 && used(g) < 0.5 * supply(g)); assert.ok(goods.length > 3); for (const g of goods) assert.ok((all.stock[g] ?? 0) > (plain.stock[g] ?? 0), g)
})

test('the list is checked: known goods, at least one', () => {
  assert.equal(listFault(rules, { kind: 'duties', id: 'Requisition', value: 0.2, goods: [Object.keys(rules.goods)[0]] }) || null, null)
  assert.ok(listFault(rules, { kind: 'duties', id: 'Requisition', value: 0.2, goods: ['No such good'] }))
})

test('the law window knows what the chosen goods are worth and what is in stock', async () => {
  const { c, me, stock } = await game([entry(0.4, ['Grain'])]), f = entryFacts(c, { country: me, kind: 'duties', keys: ownCells(c.viewCtx(), me) }), list = f.takenGoods
  assert.equal(list.length, Object.keys(rules.goods).length); assert.ok(list.some(x => x.left > 0 && x.made > 0)); const g = list.find(x => x.id === 'Grain'); assert.equal(g.held, stock.Grain ?? 0); assert.equal(g.on, true); assert.equal(list.find(x => x.id !== 'Grain').on, false)
})

test('older law: the separate list becomes the Duty, one entry per scope with the average share', () => {
  const law = { rights: {}, duties: {}, requisitions: [{ scope: EMPIRE, target: { good: 'Grain' }, amount: 0.2, since: 3 }, { scope: EMPIRE, target: { good: 'Salt' }, amount: 0.4, since: 5 }, { scope: REGION, target: { good: 'Grain' }, amount: 0.5 }] }
  upgradeLaw(law); assert.equal('requisitions' in law, false); const [a, b] = law.duties.Requisition
  assert.deepEqual([a.scope, a.goods, a.declaredTurn], [EMPIRE, ['Grain', 'Salt'], 5]); assert.ok(Math.abs(a.value - 0.3) < 1e-9); assert.deepEqual([b.scope, b.goods, b.value], [REGION, ['Grain'], 0.5])
  const again = structuredClone(law); upgradeLaw(again); assert.deepEqual(again, law)
})

test('older scenario: a law template with the list still loads', async () => {
  const pkg = await readPackage(readJson, 'scenarios/demo'), cid = pkg.scenario.playerCountry; pkg.polity.lawTemplates[pkg.polity.countryLaws[cid].template].requisitions = [{ scope: EMPIRE, target: { good: 'Grain' }, amount: 0.25, unit: 'fraction' }]
  const law = buildState(pkg, rules).polity.law[cid]; assert.equal(law.requisitions, undefined); assert.equal(law.duties.Requisition[0].value, 0.25); assert.deepEqual(law.duties.Requisition[0].goods, ['Grain'])
})

test('older save: the law, a wartime Duty, queued orders and a proposal in a debate are converted, and the game goes on', async () => {
  const { c, me } = await game(null), s = makeSnapshot(c), old = { type: 'placeRequisition', actor: { kind: 'government', country: me }, params: { good: 'Grain', amount: 0.2, scope: EMPIRE } }
  s.state.polity.law[me].requisitions = [{ scope: REGION, target: { good: 'Salt' }, amount: 0.1, unit: 'fraction' }]; s.state.polity.law[me].duties.Requisition = [entry(0.5)]; s.orders = [old]
  s.state.polity.debate = { ...(s.state.polity.debate ?? {}), old: { proposal: { acts: [structuredClone(old)] } } }
  const out = readSnapshot(s), duty = out.state.polity.law[me].duties.Requisition, army = duty.find(e => e.scope.kind === 'empire')
  assert.ok(army.goods.includes('Gunpowder') === !!rules.goods.Gunpowder); assert.ok(army.goods.length > 0 && army.goods.length < Object.keys(rules.goods).length); assert.deepEqual(duty.find(e => e.scope.kind === 'region').goods, ['Salt'])
  for (const a of [out.orders[0], out.state.polity.debate.old.proposal.acts[0]]) { assert.equal(a.type, 'reformRightsDuties'); assert.deepEqual(a.params.entries, [{ kind: 'duties', id: 'Requisition', scope: EMPIRE, value: 0.2, goods: ['Grain'] }]) }
  assert.equal(upgradeAct({ type: 'placeRequisition', params: { good: 'Grain', amount: 0 } }).params.entries[0].value, null)
})
