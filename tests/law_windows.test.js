// The law windows (ui__kb, Laws): one for every law, a requisition with a share for each good, and the Oath of loyalty as on or off.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { editOf } from '../src/client/measureEdit.js'
import { lawSubject, LAWS } from '../src/modules/administration/assembly.js'
import { upgradeAct, upgradeLaw, upgradeRules } from '../src/modules/polity/say.js'
import { checklistDistance } from '../src/modules/polity/convergence.js'
import { requisitionShares } from '../src/modules/polity/lawEffects.js'
globalThis.location ??= { search: '' }                       // the views read the address when they load
const { app } = await import('../src/ui/app.js')
const { requisitionEntries, oppositeOf } = await import('../src/ui/lawPanel.js')
const { LAW_IDS, PANELS } = await import('../src/ui/views/measures.js')
const { LAW_WINDOW } = await import('../src/ui/views/laws.js')
const { MEASURES, actText } = await import('../src/ui/views/debate.js')

const rules = JSON.parse(await fs.readFile('data/ruleset.json', 'utf8')), EMPIRE = { kind: 'empire' }, goods = Object.keys(rules.goods), law = (id, value, more) => ({ type: 'reformRightsDuties', params: { entries: [{ kind: 'duties', id, scope: EMPIRE, value, ...more }] } })
app.rules = { goods, skilledGoods: goods }; app.client = { state: { countries: {} } }; app.me = () => 'A'

test('every Right and Duty of the rules has a window, and so has every act that makes a law', () => {
  const all = [...Object.values(LAW_IDS.rights).flat(), ...LAW_IDS.duties]
  for (const id of Object.keys(rules.rights)) assert.ok(all.includes(id.startsWith('Veto.') ? 'rights:Veto' : `rights:${id}`), id)
  for (const id of Object.keys(rules.duties)) if (id !== 'Taxation') assert.ok(all.includes(`duties:${id}`), id)
  assert.equal(new Set(all).size, all.length); for (const id of all) assert.ok(PANELS[id].title && PANELS[id].body && PANELS[id].acts, id)
  for (const t of LAWS) if (!['reorganizeRegions', 'transferProvinces'].includes(t)) assert.ok(t in LAW_WINDOW, t)
  assert.deepEqual(LAW_IDS.rights['Say in government'].slice(0, 2), ['rights:CouncilNational', 'rights:CouncilRegional'])
  const inDebate = JSON.stringify(MEASURES['Law and estates']['Rights and Duties']); for (const id of all) assert.ok(inDebate.includes(`"${id}"`), id)
})

test('a requisition has a share for each good: equal shares are one entry, and the window reads back what it made', () => {
  const by = x => ({ ...Object.fromEntries(goods.map(g => [g, 0])), ...x }), of = x => requisitionEntries(by(x), EMPIRE)
  assert.deepEqual(of({ Grain: 0.2, Coal: 0.2, Salt: 0.4 }).map(e => [e.value, e.goods]), [[0.2, goods.filter(g => ['Grain', 'Coal'].includes(g))], [0.4, ['Salt']]])
  assert.deepEqual(of({}).map(e => e.value), [null]); const all = requisitionEntries(Object.fromEntries(goods.map(g => [g, 0.3])), EMPIRE); assert.equal(all.length, 1); assert.equal('goods' in all[0], false)
  const act = { type: 'reformRightsDuties', params: { entries: of({ Grain: 0.2, Salt: 0.4 }) } }, back = editOf(act, { cells: [], raisers: new Set(), forms: {}, goods })
  assert.equal(back.panel, 'duties:Requisition'); assert.equal(back.values['take:Grain'], '20'); assert.equal(back.values['take:Salt'], '40'); assert.equal(back.values['take:Coal'], '0')
  assert.equal(lawSubject(act), lawSubject(law('Requisition', 0.1)), 'one law for these people, however many shares it has')
  const S = requisitionShares(act.params.entries, 'n|peasants|r1', { cellCountry: () => 'A', country: 'A' }); assert.deepEqual([S.of('Grain'), S.of('Salt'), S.of('Coal')], [0.2, 0.4, 0])
  assert.match(actText(act), /^Requisition: 20% of Grain; 40% of Salt, for the whole country$/)
})

test('the Oath of loyalty is on or off: older sizes above 0 are on, and off is the same as no Oath', () => {
  assert.equal(rules.duties.LoyaltyOath.valueType, 'bool'); assert.equal(upgradeRules({ duties: { LoyaltyOath: { valueType: 'amount' } } }).duties.LoyaltyOath.valueType, 'bool')
  const L = upgradeLaw({ rights: {}, duties: { LoyaltyOath: [0.05, 1, 0, true].map(value => ({ scope: EMPIRE, value })) } }); assert.deepEqual(L.duties.LoyaltyOath.map(e => e.value), [true, true, false, true])
  assert.equal(upgradeAct(law('LoyaltyOath', 0.4)).params.entries[0].value, true); assert.equal(upgradeAct(law('LoyaltyOath', 0)).params.entries[0].value, false); assert.equal(upgradeAct(law('LoyaltyOath', null)).params.entries[0].value, null); assert.equal(upgradeAct(law('Levy', 0.4)).params.entries[0].value, 0.4)
  assert.match(actText(law('LoyaltyOath', true)), /^Oath of loyalty: on for/); assert.match(actText(law('LoyaltyOath', false)), /^Oath of loyalty: off for/)
  const ctx = { ruleset: { rights: {}, duties: { LoyaltyOath: { valueType: 'bool' } } }, derive: { polity: { duty: (k, id, d) => (k === 'a' ? false : k === 'c' ? true : d) } } }; assert.equal(checklistDistance(ctx, 'a', 'b'), 0); assert.equal(checklistDistance(ctx, 'c', 'b'), 1)
})

test('a law that is there or not opens with the opposite of what the people have; a Veto somebody has goes, else a weak one comes', () => {
  const F = { people: 100, entries: { A: { held: 0 }, B: { held: 100 }, C: { held: 40 }, 'Veto.war': { held: 0 }, 'Veto.tax': { held: 10 } } }
  assert.deepEqual(Object.keys(F.entries).map(id => oppositeOf(F, id)), ['add', 'remove', 'add', 'weak', 'remove'])
  assert.equal(typeof PANELS['rights:LegalImmunity'].opposite, 'function'); const V = {}
  for (const id of ['rights:Veto', 'duties:Levy']) PANELS[id].opposite({ rules: { ...app.rules, defs: { duties: rules.duties, rights: rules.rights } } }, V)
  assert.deepEqual(V, {}, 'nothing is chosen for a size or for all kinds of Veto at once')
})

test('Corvee: the package reads the suzerain back, and says to whom the work is owed', () => {
  const opts = { cells: [], raisers: null, forms: {}, goods, trades: [], labourPools: ['Agriculture'], skilledGoods: goods }, read = more => editOf(law('Corvee', 0.4, more), opts)
  assert.equal(read({ suzerain: 'nobility' }).values['lord.Corvee'], 'nobility'); assert.equal(read({ suzerain: null }).values['lord.Corvee'], 'state'); assert.equal(read({ suzerain: ['nobility', 'state'] }).values['lord.Corvee'], 'nobility,state'); assert.equal(read({}).values['lord.Corvee'], undefined)
  assert.match(actText(law('Corvee', 0.4, { suzerain: 'nobility' })), /owed to the nobility/); assert.match(actText(law('Corvee', 0.4, { suzerain: ['nobility', 'state'] })), /owed to the nobility, state/); assert.doesNotMatch(actText(law('Corvee', 0.4, { suzerain: null })), /owed/)
})
