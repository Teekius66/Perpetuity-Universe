// Council seats, assemblies, laws under consideration and the strength of a Veto (kb administration: Assemblies and laws under consideration; internal politics: Council seats, Vetoes and assemblies; designer 2026-12-28). On the demo package.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { EngineClient } from '../src/client/engineClient.js'
import { readPackage } from '../src/data/loaders/readPackage.js'
import { gate } from '../src/engine/engine.js'
import { checkLaws, sayFacts } from '../src/client/lawBook.js'
import { debateGroups, debateScreen } from '../src/client/debateScreen.js'
import { RIGHT, bodyName } from '../src/client/lawWords.js'
import { editOf } from '../src/client/measureEdit.js'
import { DOMAINS, upgradeLaw, upgradeRules } from '../src/modules/polity/say.js'
import { retargetLaws } from '../src/modules/worldmap/reorg.js'

const readJson = async p => JSON.parse(await fs.readFile(p, 'utf8')), pkg = await readPackage(readJson, 'scenarios/demo'), rules = await readJson('data/ruleset.json')
const boot = async () => { const c = new EngineClient(); await c.init(structuredClone(pkg), structuredClone(rules)); return c }
const me = 'vantiria', gov = { kind: 'government', country: me }, EMPIRE = { kind: 'empire' }, NOBLES = { kind: 'estate', estate: 'nobility' }, PEASANTS = { kind: 'estate', estate: 'peasants' }
const own = c => Object.values(c.state.polity.cells).filter(x => c.viewCtx().derive.worldmap.regionOwner(x.region) === me), law = c => c.state.polity.law[me], entry = (scope, value, more = {}) => [{ scope, value, declaredTurn: 0, ...more }]
const fresh = c => { c.version = (c.version ?? 0) + 1; c._view = null }, bill = c => Object.entries(c.state.polity.debate ?? {}).find(([, d]) => d.bill)
const tax = (market, scope = EMPIRE) => ({ type: 'setTaxLaw', params: { scope, market, wealth: market > 0.5 ? market : 0 } }), rate = c => c.viewCtx().derive.polity.duty(own(c).find(x => x.estate === 'peasants').key, 'Taxation', {}).market
/** The nobility holds national seats and no Veto; it likes tax cuts and hates a ruinous tax. */
const noVeto = async () => { const c = await boot(); for (const id of Object.keys(law(c).rights)) if (id.startsWith('Veto.')) delete law(c).rights[id]; fresh(c); return c }

test('a law on a matter the seats speak on is debated first; with their support it passes in the same turn and is in force the next', async () => {
  const c = await noVeto(), before = rate(c); await c.submit({ actor: gov, ...tax(0.01) }); const r = (await c.endTurn()).report
  assert.deepEqual(r.considered.map(x => x.type), ['setTaxLaw']); assert.equal(rate(c), before, 'not in force yet'); assert.equal(bill(c)[1].decided.type, 'setTaxLaw')
  const s = await c.endTurn(); assert.equal(rate(c), 0.01); assert.ok(s.report.executed.some(id => id.startsWith('ans'))); assert.equal(bill(c), undefined, 'the record is gone')
})

test('without support the law waits, can be opened as a debate, and lapses at the end of its time', async () => {
  const c = await noVeto(), before = rate(c); await c.submit({ actor: gov, ...tax(0.95) }); await c.endTurn()
  const [key, d] = bill(c); assert.equal(d.assembly, `empire:${me}`); assert.equal(d.duration, c.ruleset.tuning['question.turns.empire'].value); assert.ok(!d.decided)
  const g = debateGroups(c, me).find(x => x.issues.some(i => i.key === key)), s = debateScreen(c, { key, country: me }); assert.equal(g.issues.length, 1, 'a law is decided by itself'); assert.equal(s.open, true); assert.equal(s.law.type, 'setTaxLaw'); assert.equal(s.vote.passes, false)
  assert.ok(s.vote.voters.length && s.vote.voters.every(v => v.cell.includes('nobility')), 'only the seats vote, not everyone with a petition'); assert.ok(s.suggested.length > 0, 'those against ask for something')
  for (let i = 0; i < d.duration + 1; i++) await c.endTurn()
  assert.equal(bill(c)[1].expired, true); assert.equal(rate(c), before); assert.ok(!own(c).some(x => (x.fairnessMods ?? []).some(m => m.source === 'debate' && m.id.includes('|law|'))), 'a lapsed law leaves no grievance')
})

test('the Government may accept its law without a majority, and may withdraw it; the overruled resent the first', async () => {
  const run = async params => { const c = await noVeto(); await c.submit({ actor: gov, ...tax(0.95) }); await c.endTurn(); const [key] = bill(c); await c.submit({ actor: gov, type: 'proposeAnswer', params: { questionKey: key, ...params } }); const r = (await c.endTurn()).report; return { c, r } }
  const a = await run({ acts: [tax(0.95)], accept: true }); assert.equal(rate(a.c), 0.95); assert.ok(a.r.entitlementLosses.some(x => x.holders.every(k => k.includes('nobility'))))
  const b = await run({ acts: [], vote: true }); assert.notEqual(rate(b.c), 0.95); assert.equal(bill(b.c), undefined); assert.equal(b.r.entitlementLosses.length, 0)
})

test('a law imposed by Control does not wait, and costs the seats that are against it', async () => {
  const c = await noVeto(), act = tax(0.95), [w] = await checkLaws(c, { country: me, acts: [act] }); assert.ok(w.ok && w.assembly && !w.assembly.passes); assert.equal(w.assembly.turns, 5)
  await c.submit({ actor: gov, ...act, forceThroughControl: true }); const r = (await c.endTurn()).report; assert.equal(rate(c), 0.95); assert.equal(r.considered.length, 0); assert.equal(r.entitlementLosses.length, 1)
})

test('a seat speaks only on its domains: other laws are made at once, and without an assembly so is every law', async () => {
  const c = await noVeto(); law(c).rights.CouncilNational = entry(NOBLES, true, { domains: ['market'] }); fresh(c); await c.submit({ actor: gov, ...tax(0.02) }); await c.endTurn(); assert.equal(rate(c), 0.02)
  await c.submit({ actor: gov, type: 'placeRequisition', params: { good: 'Bread', amount: 0.9, scope: EMPIRE } }); assert.equal((await c.endTurn()).report.considered.length, 1, 'the market is their matter')
  const d = await noVeto(); delete law(d).assemblies; fresh(d); await d.submit({ actor: gov, ...tax(0.95) }); await d.endTurn(); assert.equal(rate(d), 0.95)
})

test('the same law with other numbers replaces the first in the assembly, and the clock goes on', async () => {
  const c = await noVeto(); await c.submit({ actor: gov, ...tax(0.95) }); await c.endTurn(); const [key, d] = bill(c); await c.submit({ actor: gov, ...tax(0.9) }); await c.endTurn()
  assert.equal(Object.values(c.state.polity.debate).filter(x => x.bill).length, 1); assert.equal(bill(c)[0], key); assert.equal(bill(c)[1].since, d.since); assert.equal(bill(c)[1].proposal.act.params.market, 0.9)
})

test('a strong Veto blocks; a weak one is overridden when those in favour outweigh those against', async () => {
  const c = await noVeto(), ONE = { kind: 'estateRegion', estate: 'nobility', region: own(c)[0].region }, act = { id: 'x', actor: gov, ...tax(0.95, NOBLES) }      // it costs the nobility only
  delete law(c).rights.CouncilNational; const verdict = level => { law(c).rights['Veto.taxLaw'] = entry(ONE, level); fresh(c); return gate(c.viewCtx(), act) }
  assert.equal(verdict('strong').blocked, true); assert.equal(verdict(true).blocked, true, 'an older law is a strong one')
  assert.equal(verdict('weak').blocked, true, 'nobody else has a say')
  law(c).rights.CouncilNational = entry(PEASANTS, true); const w = verdict('weak'); assert.equal(w.blocked, false); assert.ok(w.overridden.length && w.overridden.every(k => k.includes('nobility')))
  assert.equal(verdict('strong').blocked, true)
  law(c).rights.CouncilNational = [...entry(NOBLES, true), ...entry({ ...ONE, estate: 'peasants' }, true)]; assert.equal(verdict('weak').blocked, true, 'the whole nobility outweighs the peasants of one Region')
  law(c).rights.CouncilNational = entry(PEASANTS, true, { domains: ['war'] }); assert.equal(verdict('weak').blocked, true, 'the peasants have no say on taxes')
})

test('a Veto guards itself: its holders judge the law that takes it away; only strong, weak and none are Vetoes', async () => {
  const c = await noVeto(), off = v => ({ type: 'reformRightsDuties', params: { entries: [{ kind: 'rights', id: 'Veto.taxLaw', scope: NOBLES, value: v }] } }), t = c.registry.get('reformRightsDuties')
  assert.equal(t.gateDomain(c.viewCtx(), { actor: gov, ...off(false) }), 'taxLaw'); assert.equal(t.validate(c.viewCtx(), { actor: gov, ...off('huge') }).ok, false); assert.equal(t.validate(c.viewCtx(), { actor: gov, ...off('weak') }).ok, true)
})

test('a regional seat without an assembly claims one; founding it ends the claim, and laws for that region go there', async () => {
  const c = await noVeto(), region = own(c)[0].region; law(c).rights.CouncilRegional = entry({ kind: 'estateRegion', estate: 'nobility', region }, true); fresh(c)
  const claim = () => c.viewCtx().derive.polity.requests().find(q => q.key === `${me}|regional_assembly|request`)
  assert.ok(claim().cells.every(k => k.endsWith(region))); assert.equal(sayFacts(c, { country: me }).regions.find(r => r.id === region).claim, true)
  assert.ok(c.viewCtx().derive.polity.needFactors(claim().cells[0], 'identity_autonomy').find(f => f.id === 'assemblyClaim').value > 0)
  await c.submit({ actor: gov, type: 'setAssembly', params: { level: 'region', regions: [region], on: true }, forceThroughControl: true }); await c.endTurn()
  assert.ok(law(c).assemblies.regions[region]); assert.equal(claim(), undefined); assert.equal(c.viewCtx().derive.administration.slate(me).assemblies.every(a => typeof a.exists === 'boolean'), true)
  await c.submit({ actor: gov, ...tax(0.95, { kind: 'region', region }) }); await c.endTurn(); const d = bill(c)[1]; assert.equal(d.assembly, `region:${region}`); assert.equal(d.duration, 1)
})

test('a national seat without an imperial assembly claims nothing', async () => {
  const c = await noVeto(); delete law(c).assemblies; fresh(c); assert.equal(c.viewCtx().derive.polity.requests().some(q => q.need === 'regional_assembly'), false)
  const t = c.registry.get('setAssembly'), v = params => t.validate(c.viewCtx(), { actor: gov, params }).ok; assert.equal(v({ level: 'empire', on: true }), true); assert.equal(v({ level: 'empire', on: false }), false); assert.equal(v({ level: 'region', regions: ['nowhere'], on: true }), false)
})

test('older data: Council becomes the national seat with an imperial assembly; an assembly follows its Region through a reorganization', () => {
  const L = upgradeLaw({ rights: { Council: entry(NOBLES, true) }, duties: {} }); assert.ok(L.rights.CouncilNational && !L.rights.Council && L.assemblies.empire)
  const R = upgradeRules({ rights: { Council: { valueType: 'bool', silentDefault: false, prestigeWeight: 2 }, 'Veto.war': { valueType: 'bool' } } }).rights; assert.deepEqual(Object.keys(R), ['CouncilRegional', 'CouncilNational', 'Veto.war']); assert.equal(R['Veto.war'].valueType, 'veto')
  const M = { rights: {}, duties: {}, assemblies: { regions: { r1: { since: 3 }, r2: { since: 1 } } } }; retargetLaws(M, { assignment: { a: 'r5', b: 'r6', c: 'r2' }, targets: () => ['r5', 'r6'] }); assert.deepEqual(Object.keys(M.assemblies.regions).sort(), ['r2', 'r5', 'r6'])
})

test('the panels read back what they made: a seat with its domains, a weak Veto, an assembly', () => {
  const cells = own({ state: { polity: { cells: {} } } }), edit = act => editOf(act, { cells, raisers: new Set(), forms: {} }), reform = (id, value, more) => ({ type: 'reformRightsDuties', params: { entries: [{ kind: 'rights', id, scope: EMPIRE, value, ...more }] } })
  const seat = edit(reform('CouncilRegional', true, { domains: DOMAINS.filter(x => x !== 'war') })).values; assert.deepEqual(seat, { 'rights:CouncilRegional': 'add', 'dom.CouncilRegional.war': false })
  assert.equal(edit(reform('Veto.war', 'weak')).values['rights:Veto.war'], 'weak'); const found = edit({ type: 'setAssembly', params: { level: 'region', regions: ['r1'], on: true } }); assert.deepEqual(found.values, { 'asm.region:r1': 'on' }); assert.equal(found.panel, 'rights', 'a part of the Rights')
  assert.equal(RIGHT.CouncilNational.name, 'Council seat'); assert.equal(RIGHT.CouncilRegional.name, 'Assembly seat'); assert.equal(bodyName('empire:a'), 'Council'); assert.equal(bodyName(['region:r1']), 'Assembly of r1'); assert.equal(bodyName(['region:r1', 'region:r2']), 'Assemblies of r1, r2')
})

test('an AI Country lives with its assemblies: ten turns run and its laws pass, wait or lapse', async () => {
  const c = await boot(); for (let i = 0; i < 10; i++) await c.endTurn({ autopilot: true })
  assert.equal(c.state.meta.turn, 10); for (const d of Object.values(c.state.polity.debate ?? {})) if (d.bill) assert.ok(d.assembly && d.proposal)
})
