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
import { listFault, requisitionShares } from '../src/modules/polity/lawEffects.js'
import { applyLawEntries } from '../src/modules/polity/remaining.js'
import { scopeCtx } from '../src/modules/administration/module.js'
import { parseCellKey } from '../src/kernel/ids.js'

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

test('requisitions of several laws add up for each good, never above all of it', () => {
  const sc = scopeCtx({ state: { polity: { cells: {} } }, derive: { worldmap: { regionOwner: () => 'A' } } }, 'A'), key = 'n|e|r1', near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`)
  const s = requisitionShares([entry(0.2, ['Grain']), entry(0.3, ['Grain', 'Salt'], REGION), entry(0.1), entry(0.9, ['Coal'], { kind: 'region', region: 'r2' })], key, sc)
  near(s.of('Grain'), 0.6); near(s.of('Salt'), 0.4); near(s.of('Coal'), 0.1); near(s.size, 0.6); assert.equal(s.goods, null)
  near(requisitionShares([entry(0.7, ['Grain']), entry(0.6, ['Grain'], REGION)], key, sc).of('Grain'), 1); assert.equal(requisitionShares([entry(0.7, null, { kind: 'region', region: 'r2' })], key, sc), null)
})

test('two laws take the sum of their shares, and the window tells what the others take', async () => {
  const region = parseCellKey(ownCells((await game(null)).c.viewCtx(), (await game(null)).me)[0]).region, scope = { kind: 'region', region }, plain = await game(null), stock = async l => { const g = await game(l); return (g.stock.Grain ?? 0) - (plain.stock.Grain ?? 0) }
  const both = await stock([entry(0.2, ['Grain']), entry(0.1, ['Grain'], scope)]), wide = await stock([entry(0.2, ['Grain'])]), narrow = await stock([entry(0.1, ['Grain'], scope)]); assert.ok(narrow > 0); assert.ok(Math.abs(both - wide - narrow) < 1e-6 * both, `${both} is not ${wide} + ${narrow}`)
  const { c, me } = await game([entry(0.2, ['Grain']), entry(0.1, ['Grain'], scope)]), keys = ownCells(c.viewCtx(), me).filter(k => parseCellKey(k).region === region), F = entryFacts(c, { country: me, kind: 'duties', keys, scope }), g = F.takenGoods.find(x => x.id === 'Grain')
  assert.ok(Math.abs(g.share - 0.2) < 1e-9); assert.equal(F.entries.Requisition.mine, 0.1); assert.ok(Math.abs(F.entries.Requisition.now - 0.3) < 1e-9); assert.equal(F.entries.Requisition.reach, 1)
})

test('a court passes on the sum: Corvee x the combined share of the others', async () => {
  const LORDS = { kind: 'estate', estate: 'nobility' }, SERFS = { kind: 'estate', estate: 'peasants' }, law = (c, me) => { const L = c.state.polity.law[me]; L.rights.LocalJurisdiction = [{ scope: LORDS, value: true, declaredTurn: 0 }]; L.duties.Corvee = [{ scope: SERFS, value: 0.5, declaredTurn: 0 }] }
  const split = await game([entry(0.2, ['Grain']), entry(0.1, ['Grain'], SERFS), entry(0.1, ['Grain'], LORDS)], law), one = await game([entry(0.3, ['Grain'])], law); assert.ok(one.stock.Grain > 0); assert.ok(Math.abs(split.stock.Grain - one.stock.Grain) < 1e-6 * one.stock.Grain)
  for (const k of ownCells(one.c.viewCtx(), one.me)) assert.ok(Math.abs(split.c.state.polity.cells[k].wealth - one.c.state.polity.cells[k].wealth) < 1e-6 * Math.max(1, one.c.state.polity.cells[k].wealth), k)
})

test('a new law for the same people replaces theirs only; entries of one bundle stand side by side', () => {
  const ctx = { state: { meta: { turn: 4, seq: 9 }, polity: { law: { A: { rights: {}, duties: { Requisition: [entry(0.2, ['Grain']), entry(0.1, ['Salt'], REGION), entry(0.3, ['Coal'], REGION)] } } } } } }, e = (value, goods) => ({ kind: 'duties', id: 'Requisition', scope: REGION, value, goods })
  applyLawEntries(ctx, 'A', [e(0.4, ['Salt']), e(0.5, ['Coal'])]); assert.deepEqual(ctx.state.polity.law.A.duties.Requisition.map(x => [x.scope.kind, x.value, x.goods]), [['empire', 0.2, ['Grain']], ['region', 0.4, ['Salt']], ['region', 0.5, ['Coal']]])
  applyLawEntries(ctx, 'A', [{ kind: 'duties', id: 'Requisition', scope: REGION, value: null }]); assert.equal(ctx.state.polity.law.A.duties.Requisition.length, 1)
})

test('older law: the separate list becomes the Duty, and every good keeps its share', () => {
  const law = { rights: {}, duties: {}, requisitions: [{ scope: EMPIRE, target: { good: 'Grain' }, amount: 0.2, since: 3 }, { scope: EMPIRE, target: { good: 'Salt' }, amount: 0.4, since: 5 }, { scope: EMPIRE, target: { good: 'Coal' }, amount: 0.2 }, { scope: REGION, target: { good: 'Grain' }, amount: 0.5 }] }
  upgradeLaw(law); assert.equal('requisitions' in law, false)
  assert.deepEqual(law.duties.Requisition.map(e => [e.scope.kind, e.value, e.goods]), [['empire', 0.2, ['Grain', 'Coal']], ['empire', 0.4, ['Salt']], ['region', 0.5, ['Grain']]])
  const again = structuredClone(law); upgradeLaw(again); assert.deepEqual(again, law)
  const act = upgradeAct({ type: 'placeRequisition', params: { good: 'Salt', amount: 0.1, scope: EMPIRE } }, law); assert.deepEqual(act.params.entries.map(e => [e.value, e.goods]), [[0.2, ['Grain', 'Coal']], [0.1, ['Salt']]])      // the other goods stay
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
  for (const a of [out.orders[0], out.state.polity.debate.old.proposal.acts[0]]) { assert.equal(a.type, 'reformRightsDuties'); assert.deepEqual(a.params.entries.at(-1), { kind: 'duties', id: 'Requisition', scope: EMPIRE, value: 0.2, goods: ['Grain'] }); assert.equal(a.params.entries.length, 2) }
  assert.equal(upgradeAct({ type: 'placeRequisition', params: { good: 'Grain', amount: 0 } }).params.entries[0].value, null)
})
