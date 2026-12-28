// The law window's read side (ui__kb, Laws): client/lawBook.js and client/lawWords.js on the demo package.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { EngineClient } from '../src/client/engineClient.js'
import { readPackage } from '../src/data/loaders/readPackage.js'
import { entryFacts, realmFacts, checkLaws, lawOrders, lawEffect, subjectOf, ownCells, LawForecast } from '../src/client/lawBook.js'
import { RIGHT, DUTY, RIGHT_GROUPS, DOMAIN, POLICY } from '../src/client/lawWords.js'
import { snapshot } from '../src/client/packageForecast.js'
import { editOf } from '../src/client/measureEdit.js'

const readJson = async p => JSON.parse(await fs.readFile(p, 'utf8'))
async function demo(turns = 2) { const c = new EngineClient(); await c.init(await readPackage(readJson, 'scenarios/demo'), await readJson('data/ruleset.json')); for (const law of Object.values(c.state.polity.law)) delete law.assemblies; for (let i = 0; i < turns; i++) await c.endTurn(); return { c, me: c.state.player } }
const reform = (kind, id, scope, value) => ({ type: 'reformRightsDuties', params: { entries: [{ kind, id, scope, value }] } })
const EMPIRE = { kind: 'empire' }, PEASANTS = { kind: 'estate', estate: 'peasants' }
/** The consequences once both runs are done. */
const effectOf = (c, me, acts, checks) => new Promise((resolve, reject) => { const tell = r => { if (r.error) reject(new Error(r.error)); else if (r.done) resolve(r) }; tell(new LawForecast(c).get(me, lawOrders(me, acts, checks), tell)) })

test('every Right, Duty, council domain and policy of the ruleset has a name in plain words', async () => {
  const rules = await readJson('data/ruleset.json')
  for (const id of Object.keys(rules.rights)) { assert.ok(RIGHT[id]?.name && RIGHT[id].doc, id); assert.ok(RIGHT_GROUPS.includes(RIGHT[id].group), id); if (id.startsWith('Veto.')) assert.ok(DOMAIN[id.slice(5)], id) }
  for (const id of Object.keys(rules.duties)) assert.ok(DUTY[id]?.name && DUTY[id].doc, id)
  assert.deepEqual(POLICY.map(p => p.v).sort(), ['accommodate', 'fund_culture', 'language_policy', 'none', 'suppress'])
})

test('a Right marked as without effect is read by no rule of the engine', async () => {
  const files = (await fs.readdir('src/modules', { recursive: true })).filter(f => f.endsWith('.js')), code = (await Promise.all(files.map(f => fs.readFile(`src/modules/${f}`, 'utf8')))).join('\n')
  const reads = id => new RegExp(`(right|duty|R|dutyValue)\\??\\.?\\((ctx, )?[\\w.]+, '${id.replace('.', '\\.')}'`).test(code)
  for (const [id, w] of [...Object.entries(RIGHT), ...Object.entries(DUTY)]) if (w.inert) assert.equal(reads(id), false, id)
  assert.ok(reads('MovementAutonomy') && reads('Levy'))
})

test('the numbers beside an entry follow the law that is made', async () => {
  const { c, me } = await demo(), keys = ownCells(c.viewCtx(), me).filter(k => k.split('|')[1] === 'peasants'), before = entryFacts(c, { country: me, kind: 'duties', keys })
  await c.submit({ actor: { kind: 'government', country: me }, ...reform('duties', 'Hospitality', PEASANTS, 0.5) }); await c.endTurn()
  const after = entryFacts(c, { country: me, kind: 'duties', keys: keys.filter(k => c.state.polity.cells[k]) }); assert.equal(before.entries.Hospitality.now, 0); assert.ok(Math.abs(after.entries.Hospitality.now - 0.5) < 1e-9)
  assert.ok(Math.abs(after.entries.Hospitality.held - after.people) < 1e-6)
})

test('a bunch is checked law by law; an imposed Veto passes, an impossible law never does', async () => {
  const { c, me } = await demo(), tax = { type: 'setTaxLaw', params: { scope: EMPIRE, market: 0.9, wealth: 0.9 } }, none = { type: 'declareConvergence', params: { scope: null } }
  for (const k of ownCells(c.viewCtx(), me)) c.state.polity.cells[k].opinionGovMods = [{ id: 't', value: -5, decay: { kind: 'const', rate: 0 } }]
  c.state.polity.law[me].rights['Veto.taxLaw'] = [{ scope: EMPIRE, value: true }]; c.version = (c.version ?? 0) + 1; c._view = null
  const [a, b] = await checkLaws(c, { country: me, acts: [tax, none] }); assert.equal(a.ok, false); assert.ok(a.refusers.length); assert.equal(b.ok, realmFacts(c, { country: me }).pairs.length > 0)
  const forced = new Set([subjectOf(tax), subjectOf(none)]), [x, y] = await checkLaws(c, { country: me, acts: [tax, none], forced }); assert.equal(x.ok && x.imposed, true); assert.equal(y.imposed, false)
  assert.deepEqual(lawOrders(me, [tax, none], [x, y]).map(o => !!o.forceThroughControl), [true, false])
})

test('two laws on the same matter have one subject, laws for other people another', () => {
  assert.equal(subjectOf(reform('rights', 'CouncilNational', EMPIRE, true)), subjectOf(reform('rights', 'CouncilNational', EMPIRE, false)))
  assert.notEqual(subjectOf(reform('rights', 'CouncilNational', EMPIRE, true)), subjectOf(reform('rights', 'CouncilNational', PEASANTS, true)))
  assert.notEqual(subjectOf({ type: 'setTariff', params: { good: 'Bread', rate: 0 } }), subjectOf({ type: 'setTariff', params: { good: 'Grain', rate: 0 } }))
})

test('the consequences are those of the turn that is then played, and the game itself is untouched', async () => {
  const { c, me } = await demo(), acts = [{ type: 'setTaxLaw', params: { scope: EMPIRE, market: 0.3, wealth: 0.05 } }, reform('rights', 'MarketAccess', PEASANTS, false)], state = JSON.stringify(c.state)
  const r = await effectOf(c, me, acts, await checkLaws(c, { country: me, acts })), x = lawEffect(r.base.cells, r.end.cells); assert.equal(JSON.stringify(c.state), state); assert.equal(c.orders.length, 0)
  assert.ok(x.total.burden.to > x.total.burden.from); assert.ok(Math.abs(x.total.people - x.rows.reduce((s, y) => s + y.people, 0)) < 1e-6)
  for (const o of lawOrders(me, acts)) await c.submit(o)
  await c.endTurn(); assert.deepEqual(r.end.cells, snapshot(c.viewCtx(), me))
})

test('laws that change nothing show no consequences', async () => {
  const { c, me } = await demo(), r = await effectOf(c, me, []), { total } = lawEffect(r.base.cells, r.end.cells)
  for (const k of ['burden', 'output', 'wealth', 'grievance', 'opinion']) assert.equal(total[k].from, total[k].to, k)
})

test('a law lifted for a group can be changed again from a debate package', () => {
  const cells = [{ key: 'a|peasants|r', nation: 'a', estate: 'peasants', region: 'r' }, { key: 'a|nobility|r', nation: 'a', estate: 'nobility', region: 'r' }]
  assert.equal(editOf(reform('rights', 'Lending', PEASANTS, null), { cells, raisers: new Set(), forms: {} }).values['rights:Lending'], 'inherit')
})

test('a law for the whole country does not reach groups that have a law of their own', async () => {
  const { c, me } = await demo(), keys = ownCells(c.viewCtx(), me), pop = f => keys.filter(f).reduce((s, k) => s + c.state.polity.cells[k].population, 0), F = scope => entryFacts(c, { country: me, kind: 'rights', keys, scope }).entries
  const all = F(EMPIRE); assert.ok(Math.abs(all.CouncilNational.reach - pop(k => k.split('|')[1] !== 'nobility') / pop(() => true)) < 1e-9); assert.equal(all.CouncilNational.reachNow, 0); assert.equal(all.CouncilNational.own, false); assert.ok(Math.abs(all.Minting.reach - 1) < 1e-9)
  assert.equal(F({ kind: 'estate', estate: 'nobility' }).CouncilNational.own, true)
})

test('a forecast that fails is reported once and does not start over', async () => {
  const { c, me } = await demo(0); let told = 0; c.state.polity.cells[Object.keys(c.state.polity.cells)[0]].opinionGovMods = [{ id: 't', value: 1, decay: { kind: 'unknown' } }]; c.version = (c.version ?? 0) + 1; c._view = null
  const error = await new Promise(resolve => { new LawForecast(c).get(me, [], r => { told++; if (r.error) setTimeout(() => resolve(r.error), 900) }) }); assert.ok(error); assert.ok(told <= 2, `${told}`)
})
