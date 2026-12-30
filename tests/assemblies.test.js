// Council seats, assemblies, laws under consideration and the strength of a Veto (kb administration: Assemblies and laws under consideration; internal politics: Council seats, Vetoes and assemblies; designer 2026-12-28). On the demo package.
import test from 'node:test'
import { generation, mobilizationPlan, standingShare } from '../src/modules/war/mobilization.js'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { EngineClient } from '../src/client/engineClient.js'
import { readPackage } from '../src/data/loaders/readPackage.js'
import { gate } from '../src/engine/engine.js'
import { checkLaws, entryFacts, sayFacts } from '../src/client/lawBook.js'
import { debateGroups, debateScreen, decisionsDue } from '../src/client/debateScreen.js'
import { RIGHT, bodyName } from '../src/client/lawWords.js'
import { editOf } from '../src/client/measureEdit.js'
import { DOMAINS, upgradeLaw, upgradeRules, vetoLevel } from '../src/modules/polity/say.js'
import { demandsOf } from '../src/client/usualDemands.js'
import { parseCellKey } from '../src/kernel/ids.js'
import { serfShare, serfsOf } from '../src/modules/polity/standIn.js'
import { applyLawEntries } from '../src/modules/polity/remaining.js'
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
  await c.submit({ actor: gov, type: 'reformRightsDuties', params: { entries: [{ kind: 'duties', id: 'Requisition', scope: EMPIRE, value: 0.9, goods: ['Bread'] }] } }); assert.equal((await c.endTurn()).report.considered.length, 1, 'the market is their matter')
  const d = await noVeto(); delete law(d).assemblies; fresh(d); await d.submit({ actor: gov, ...tax(0.95) }); await d.endTurn(); assert.equal(rate(d), 0.95)
})

test('the same law with other numbers replaces the first in the assembly, and the clock goes on', async () => {
  const c = await noVeto(); await c.submit({ actor: gov, ...tax(0.95) }); await c.endTurn(); const [key, d] = bill(c); await c.submit({ actor: gov, ...tax(0.9) }); await c.endTurn()
  assert.equal(Object.values(c.state.polity.debate).filter(x => x.bill).length, 1); assert.equal(bill(c)[0], key); assert.equal(bill(c)[1].since, d.since); assert.equal(bill(c)[1].proposal.act.params.market, 0.9)
})

test('a strong Veto blocks; a weak one is overridden by two thirds of the body, and blocks where there is no body', async () => {
  const c = await noVeto(), ONE = { kind: 'estateRegion', estate: 'nobility', region: own(c)[0].region }, act = { id: 'x', actor: gov, ...tax(0.95, NOBLES) }      // it costs the nobility only
  delete law(c).rights.CouncilNational; const verdict = level => { law(c).rights['Veto.taxLaw'] = entry(ONE, level); fresh(c); return gate(c.viewCtx(), act) }
  assert.equal(verdict('strong').blocked, true); assert.equal(verdict(true).blocked, true, 'an older law is a strong one')
  assert.equal(verdict('weak').blocked, true, 'nobody else has a say')
  law(c).rights.CouncilNational = entry(PEASANTS, true); const w = verdict('weak'); assert.equal(w.blocked, false); assert.ok(w.overridden.length && w.overridden.every(k => k.includes('nobility')))
  assert.equal(verdict('strong').blocked, true)
  law(c).rights.CouncilNational = [...entry(NOBLES, true), ...entry({ ...ONE, estate: 'peasants' }, true)]; assert.equal(verdict('weak').blocked, true, 'the peasants of one Region are no two thirds')
  law(c).rights.CouncilNational = entry(PEASANTS, true, { domains: ['war'] }); assert.equal(verdict('weak').blocked, true, 'the peasants have no say on taxes')
  law(c).rights.CouncilNational = entry(PEASANTS, true); delete law(c).assemblies; assert.equal(verdict('weak').blocked, true, 'without a Council nobody can override it')
})

const VETO = (value, scope = NOBLES, id = 'Veto.taxLaw') => ({ kind: 'rights', id, scope, value }), reforms = (...entries) => ({ type: 'reformRightsDuties', params: { entries } })
test('no Veto stops the law that takes a Veto away or weakens it; granting one is still judged; only strong, weak and none are Vetoes', async () => {
  const c = await noVeto(), t = c.registry.get('reformRightsDuties'), blocked = act => gate(c.viewCtx(), { actor: gov, ...act }).blocked
  assert.equal(t.gateDomain(c.viewCtx(), { actor: gov, ...reforms(VETO(false)) }), 'taxLaw'); assert.equal(t.validate(c.viewCtx(), { actor: gov, ...reforms(VETO('huge')) }).ok, false); assert.equal(t.validate(c.viewCtx(), { actor: gov, ...reforms(VETO('weak')) }).ok, true)
  law(c).rights['Veto.taxLaw'] = entry(NOBLES, 'strong'); fresh(c); for (const v of [false, 'weak', null]) { assert.equal(blocked(reforms(VETO(v))), false, String(v)); assert.deepEqual(t.gateDomains(c.viewCtx(), { actor: gov, ...reforms(VETO(v)) }), []) }
  assert.deepEqual(t.gateDomains(c.viewCtx(), { actor: gov, ...reforms(VETO('strong', PEASANTS)) }), ['taxLaw']); assert.deepEqual(t.gateDomains(c.viewCtx(), { actor: gov, ...reforms(VETO('weak', EMPIRE)) }), ['taxLaw'], 'weaker for some, new for others')
})

test('taking a Veto away is in force at once with consultative seats, and debated by the seats alone where a seat is obligatory', async () => {
  const c = await noVeto(); law(c).rights['Veto.taxLaw'] = entry(NOBLES, 'strong'); fresh(c); await c.submit({ actor: gov, ...reforms(VETO(false)) }); const r = (await c.endTurn()).report
  assert.equal(r.considered.length, 0); assert.equal(r.refused.length, 0); assert.equal(law(c).rights['Veto.taxLaw'][0].value, false)
  const d = await noVeto(); law(d).rights['Veto.taxLaw'] = [...entry(NOBLES, 'strong'), ...entry(PEASANTS, 'strong')]; for (const e of law(d).rights.CouncilNational) e.binding = true; fresh(d)
  const [w] = await checkLaws(d, { country: me, acts: [reforms(VETO(false))] }); assert.equal(w.refusers.length, 0); assert.equal(w.assembly.weak.length, 0); assert.ok(w.assembly.need <= 0.5); assert.ok(w.assembly.against.every(k => k.includes('|nobility|')), 'peasants have a Veto but no seat')
  await d.submit({ actor: gov, ...reforms(VETO(false)) }); assert.equal((await d.endTurn()).report.considered.length, 1); assert.equal(law(d).rights['Veto.taxLaw'][0].value, 'strong')
})

test('a bundle of laws is judged on every matter it touches', async () => {
  const c = await noVeto(); law(c).rights['Veto.retinue'] = entry(NOBLES, 'strong'); law(c).rights['Veto.market'] = entry(NOBLES, 'weak'); fresh(c)
  const less = { kind: 'rights', id: 'Retinue', scope: NOBLES, value: 0 }, shut = { kind: 'rights', id: 'MarketAccess', scope: NOBLES, value: false }, t = c.registry.get('reformRightsDuties'), ctx = c.viewCtx()
  assert.deepEqual(t.gateDomains(ctx, { actor: gov, ...reforms(shut, less) }).sort(), ['market', 'retinue'])
  const one = gate(ctx, { actor: gov, ...reforms(less) }), both = gate(ctx, { actor: gov, ...reforms(shut, less) }); if (one.blocked) { assert.equal(both.blocked, true); assert.equal(both.weakOnly, false) }
})

test('in a war the holders of a Veto over Military refuse calls to arms less often, those who like the Government least of all', async () => {
  const c = await noVeto(); law(c).rights['Veto.retinue'] = entry(NOBLES, 'strong'); fresh(c); assert.equal(RIGHT['Veto.retinue'].name, 'Veto over Military')
  const call = { actor: gov, type: 'mobilize', params: { scope: EMPIRE } }, at = () => { fresh(c); const x = c.viewCtx(); return Object.fromEntries(gate(x, call).verdicts.map(v => [v.cell, { s: v.s, liking: x.derive.polity.opinionGov(v.cell) }])) }
  c.state.war.wars = []; const peace = at(); c.state.war.wars = [{ id: 'w1', a: me, b: 'kerinia', aims: [] }]; const war = at(), keys = Object.keys(peace); assert.ok(keys.length)
  for (const k of keys) assert.ok(war[k].s >= peace[k].s, k); assert.ok(keys.some(k => war[k].s > peace[k].s))
})

test('a Veto taken from the whole Country is gone for everybody who had it, by whatever law; laws that give less stay', async () => {
  const c = await noVeto(), id = 'Veto.taxLaw', region = own(c).find(x => x.estate === 'nobility').region, held = v => own(c).filter(x => vetoLevel(c.viewCtx(), x.key, 'taxLaw') === v).map(x => x.key), set = (...entries) => { const x = c.ctx(); applyLawEntries(x, me, entries); law(c).rights[id] = x.state.polity.law[me].rights[id]; fresh(c) }
  const laws = () => { law(c).rights[id] = [...entry(NOBLES, 'strong'), ...entry({ kind: 'cell', ...parseCellKey(own(c).find(x => x.estate === 'peasants').key) }, 'strong'), ...entry({ kind: 'estateRegion', estate: 'peasants', region }, 'weak')]; fresh(c) }
  laws(); assert.ok(held('strong').length); assert.ok(entryFacts(c, { country: me, kind: 'rights', keys: own(c).map(x => x.key) }).entries[id].reachFor[0].reach > 0.999); set(VETO(false, EMPIRE)); assert.equal(held('strong').length + held('weak').length, 0); assert.equal(law(c).rights[id].length, 1)
  laws(); set(VETO('weak', EMPIRE)); assert.equal(held('strong').length, 0); assert.equal(held('weak').length, own(c).length)
  laws(); set(VETO(false, { kind: 'region', region })); assert.ok([...held('strong'), ...held('weak')].every(k => !k.endsWith(`|${region}`)), 'nobody there has one'); assert.ok(held('strong').some(k => k.includes('|nobility|')) || own(c).filter(x => x.estate === 'nobility').every(x => x.region === region), 'nobles elsewhere keep theirs')
})

test('a Veto over Military counts only where the call to arms takes men', async () => {
  const c = await noVeto(); law(c).rights['Veto.retinue'] = entry(EMPIRE, 'strong'); fresh(c); const ctx = c.viewCtx(), regions = [...new Set(own(c).map(x => x.region))], judges = params => new Set((gate(ctx, { actor: gov, type: 'mobilize', params }).verdicts ?? []).map(v => v.cell.split('|')[2]))
  assert.deepEqual([...judges({ scope: EMPIRE })].sort(), regions.sort()); assert.deepEqual([...judges({ scope: { kind: 'region', region: regions[0] } })], [regions[0]])
  const cell = own(c)[0]; assert.deepEqual([...new Set((gate(ctx, { actor: gov, type: 'fieldUnits', params: { originCell: cell.key, composition: {} } }).verdicts ?? []).map(v => v.cell.split('|')[2]))], [cell.region])
})

test('an Assembly nobody sits in gives no Opinion, but its people ask for seats there', async () => {
  const c = await noVeto(), region = own(c)[0].region; delete law(c).rights.CouncilRegional; delete law(c).assemblies; fresh(c); const found = { actor: gov, type: 'setAssembly', params: { level: 'region', regions: [region], on: true } }, t = c.registry.get('setAssembly')
  assert.deepEqual(t.axisShift(c.viewCtx(), found), {}); await c.submit(found); await c.endTurn(); const q = () => c.viewCtx().derive.polity.requests().find(x => x.key === `${me}|assembly_seat|request`)
  assert.ok(q().cells.length && q().cells.every(k => k.endsWith(`|${region}`))); const { usual, further } = demandsOf(c.viewCtx(), q(), () => c.ctx()); assert.equal(usual[0].act.params.entries[0].id, 'CouncilRegional'); assert.equal(further.length, 0)
  law(c).rights.CouncilRegional = entry({ kind: 'estateRegion', estate: parseCellKey(q().cells[0]).estate, region }, true); fresh(c); assert.equal(q(), undefined, 'somebody sits there now'); assert.deepEqual(t.axisShift(c.viewCtx(), { ...found, params: { ...found.params, on: false } }), { extraction_investment: 1 })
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
  const R = upgradeRules({ rights: { Council: { valueType: 'bool', silentDefault: false, prestigeWeight: 2 }, 'Veto.war': { valueType: 'bool' } } }).rights; assert.deepEqual(Object.keys(R), ['CouncilNational', 'CouncilRegional', 'Veto.war'], 'the Council seat comes first'); assert.equal(R['Veto.war'].valueType, 'veto')
  const M = { rights: {}, duties: {}, assemblies: { regions: { r1: { since: 3 }, r2: { since: 1 } } } }; retargetLaws(M, { assignment: { a: 'r5', b: 'r6', c: 'r2' }, targets: () => ['r5', 'r6'] }); assert.deepEqual(Object.keys(M.assemblies.regions).sort(), ['r2', 'r5', 'r6'])
})

test('the panels read back what they made: a seat with its domains, a weak Veto, an assembly', () => {
  const cells = own({ state: { polity: { cells: {} } } }), edit = act => editOf(act, { cells, raisers: new Set(), forms: {} }), reform = (id, value, more) => ({ type: 'reformRightsDuties', params: { entries: [{ kind: 'rights', id, scope: EMPIRE, value, ...more }] } })
  const seat = edit(reform('CouncilRegional', true, { domains: DOMAINS.filter(x => x !== 'war') })).values; assert.deepEqual(seat, { 'rights:CouncilRegional': 'add', 'dom.CouncilRegional.war': false })
  assert.equal(edit(reform('Veto.war', 'weak')).values['rights:Veto.war'], 'weak'); const found = edit({ type: 'setAssembly', params: { level: 'region', regions: ['r1'], on: true } }); assert.deepEqual(found.values, { 'asm.region:r1': 'on' }); assert.equal(found.panel, 'rights:Assembly')
  assert.equal(RIGHT.CouncilNational.name, 'Council seat'); assert.equal(RIGHT.CouncilRegional.name, 'Assembly seat'); assert.equal(bodyName('empire:a'), 'Council'); assert.equal(bodyName(['region:r1']), 'Assembly of r1'); assert.equal(bodyName(['region:r1', 'region:r2']), 'Assemblies of r1, r2')
})

test('an AI Country lives with its assemblies: ten turns run and its laws pass, wait or lapse', async () => {
  const c = await boot(); for (let i = 0; i < 10; i++) await c.endTurn({ autopilot: true })
  assert.equal(c.state.meta.turn, 10); for (const d of Object.values(c.state.polity.debate ?? {})) if (d.bill) assert.ok(d.assembly && d.proposal)
})

const mods = (c, k, id) => (c.state.polity.cells[k].fairnessMods ?? []).filter(m => m.id.startsWith(id)).reduce((s, m) => s + m.value, 0), total = c => k => c.viewCtx().derive.polity.compliance(k).total
const cellsAt = (c, estate) => own(c).filter(x => x.estate === estate && x.population > 0).map(x => x.key)

test('a law under a weak Veto alone is debated and needs two thirds; a strong Veto refuses it at once', async () => {
  const c = await noVeto(); law(c).rights['Veto.taxLaw'] = entry(NOBLES, 'weak'); fresh(c); const [w] = await checkLaws(c, { country: me, acts: [tax(0.95)] })
  assert.ok(w.ok && w.assembly && !w.refusers.length); assert.ok(w.assembly.weak.length > 0); assert.ok(Math.abs(w.assembly.need - 2 / 3) < 1e-9); assert.equal(w.assembly.passes, false)
  await c.submit({ actor: gov, ...tax(0.95) }); let r = (await c.endTurn()).report; assert.equal(r.considered.length, 1); assert.equal(r.refused.filter(x => x.type === 'setTaxLaw').length, 0)
  const [key] = bill(c), s = debateScreen(c, { key, country: me }); assert.ok(s.vote.weak.length > 0); assert.equal(s.vote.blockedBy, null)
  const accept = { actor: gov, type: 'proposeAnswer', params: { questionKey: key, acts: [tax(0.95)], accept: true } }, t = c.registry.get('proposeAnswer')
  assert.match(t.validate(c.viewCtx(), accept).reasons[0], /^weak veto by .* two thirds/); assert.equal(t.validate(c.viewCtx(), { ...accept, params: { ...accept.params, force: true } }).ok, true)
  await c.submit({ ...accept, params: { ...accept.params, force: true } }); await c.endTurn(); assert.equal(rate(c), 0.95); assert.ok(s.vote.weak.every(k => mods(c, k, 'veto.') > 0.3))
  const d = await noVeto(); law(d).rights['Veto.taxLaw'] = entry(NOBLES, 'strong'); fresh(d); await d.submit({ actor: gov, ...tax(0.95) }); r = (await d.endTurn()).report; assert.equal(r.considered.length, 0); assert.equal(bill(d), undefined)
})

test('forcing through a Veto: huge for those ignored, less for the other holders of a strong one, a little less for a weak one, nothing for the rest', async () => {
  const c = await noVeto(), [r1, r2, r3] = [...new Set(own(c).map(x => x.region))], at = region => ({ kind: 'estateRegion', estate: 'nobility', region }); delete law(c).assemblies; delete law(c).rights.CouncilNational
  law(c).rights['Veto.taxLaw'] = entry(at(r1), 'strong'); law(c).rights['Veto.war'] = [...entry(at(r2), 'strong'), ...(r3 ? entry(at(r3), 'weak') : [])]; fresh(c)
  const act = { ...tax(0.95, NOBLES), forceThroughControl: true }, [w] = await checkLaws(c, { country: me, acts: [tax(0.95, NOBLES)] }); assert.equal(w.ok, false); assert.ok(w.refusers.length && w.others.length)
  await c.submit({ actor: gov, ...act }); await c.endTurn(); assert.equal(c.viewCtx().derive.polity.duty(cellsAt(c, 'nobility')[0], 'Taxation', {}).market, 0.95)
  const of = (estate, region) => cellsAt(c, estate).filter(k => k.endsWith(`|${region}`)).map(k => mods(c, k, 'veto.')), ignored = of('nobility', r1)[0], strong = of('nobility', r2)[0]
  assert.ok(ignored > strong && strong > 0, `${ignored} ${strong}`); if (r3) { const weak = of('nobility', r3)[0]; assert.ok(strong > weak && weak > 0) } ; assert.ok(cellsAt(c, 'peasants').every(k => mods(c, k, 'veto.') === 0))
})

test('an obligatory decision: to act against the majority is unlawful, those people feel wronged and obey less; a consultative one costs only what the law takes', async () => {
  const run = async binding => { const c = await noVeto(); law(c).rights.CouncilNational = entry(NOBLES, true, binding ? { binding: true } : {}); fresh(c); const [w] = await checkLaws(c, { country: me, acts: [tax(0.95)] }); await c.submit({ actor: gov, ...tax(0.95), forceThroughControl: true }); await c.endTurn(); return { c, w } }
  const a = await run(true), b = await run(false), k = a.w.assembly.bound[0]; assert.ok(k); assert.deepEqual(b.w.assembly.bound, [])
  assert.ok(mods(a.c, k, 'unlawful.') > 0); assert.equal(mods(b.c, k, 'unlawful.'), 0); assert.ok(total(a.c)(k) < total(b.c)(k) * 0.85, 'they obey less')
  for (let i = 0; i < 12; i++) await a.c.endTurn(); assert.ok(a.c.state.polity.cells[k].disobeyMods.reduce((s, m) => s + m.value, 0) < 0.1, 'it wears off')
})

test('the Government may overrule what the vote passed before it takes effect: the law is dropped, and where it was obligatory that is unlawful', async () => {
  for (const binding of [true, false]) { const c = await noVeto(), before = rate(c); law(c).rights.CouncilNational = entry(NOBLES, true, binding ? { binding: true } : {}); fresh(c); await c.submit({ actor: gov, ...tax(0.01) }); await c.endTurn()
    const [due] = decisionsDue(c, me); assert.equal(due.law.type, 'setTaxLaw'); assert.equal(due.bound > 0, binding); assert.equal(due.order, null)
    await c.submit({ actor: gov, type: 'overruleDecision', params: { questionKey: due.key } }); assert.ok(decisionsDue(c, me)[0].order); await c.endTurn()
    assert.equal(rate(c), before); assert.deepEqual(decisionsDue(c, me), []); assert.equal(cellsAt(c, 'nobility').some(k => mods(c, k, 'unlawful.') > 0), binding)
    assert.equal(c.registry.get('overruleDecision').validate(c.viewCtx(), { actor: gov, params: { questionKey: due.key } }).ok, false) }
})

test('obligatory decisions are part of the seat: stored, judged, read back, and only a seat can have them', async () => {
  const c = await noVeto(), t = c.registry.get('reformRightsDuties'), act = (id, more) => ({ actor: gov, type: 'reformRightsDuties', params: { entries: [{ kind: 'rights', id, scope: NOBLES, value: true, ...more }] } }), k = cellsAt(c, 'nobility')[0]
  assert.equal(t.validate(c.viewCtx(), act('CouncilNational', { binding: true })).ok, true); assert.equal(t.validate(c.viewCtx(), act('Petition', { binding: true })).ok, false)
  assert.ok(t.impact(c.viewCtx(), act('CouncilNational', { binding: true }), k).relief > 0); delete law(c).assemblies; fresh(c)
  await c.submit(act('CouncilNational', { binding: true })); await c.endTurn(); assert.equal(law(c).rights.CouncilNational.find(e => e.scope.estate === 'nobility').binding, true); assert.ok(t.impact(c.viewCtx(), act('CouncilNational'), k).cost > 0)
  assert.equal(editOf(act('CouncilNational', { binding: true }), { cells: [], raisers: new Set(), forms: {} }).values['bind.CouncilNational'], true)
})

test('where no Council or Assembly speaks, both Vetoes can be forced through, and ignoring a weak one costs much less', async () => {
  const run = async (level, body) => { const c = await noVeto(), [r1, r2] = [...new Set(own(c).map(x => x.region))], at = region => ({ kind: 'estateRegion', estate: 'nobility', region }), pick = r => cellsAt(c, 'nobility').filter(k => k.endsWith(`|${r}`))[0]
    if (!body) { delete law(c).assemblies; delete law(c).rights.CouncilNational }
    law(c).rights['Veto.taxLaw'] = entry(at(r1), level); law(c).rights['Veto.war'] = entry(at(r2), 'strong'); fresh(c); const mine = pick(r1), other = pick(r2)
    const plain = await c.query('preview', { order: { actor: gov, ...tax(0.95, NOBLES) } }); assert.equal(plain.blocked, true, 'it blocks as long as it is not forced')
    await c.submit({ actor: gov, ...tax(0.95, NOBLES), forceThroughControl: true }); await c.endTurn(); assert.equal(c.viewCtx().derive.polity.duty(mine, 'Taxation', {}).market, 0.95)
    return { mine: mods(c, mine, 'veto.'), other: mods(c, other, 'veto.'), mild: plain.mild.length } }
  const strong = await run('strong', false), weak = await run('weak', false), heard = await run('weak', true)
  assert.equal(strong.mild, 0); assert.ok(weak.mild > 0); assert.ok(weak.mine > 0 && weak.mine < 0.4 * strong.mine, `${weak.mine} ${strong.mine}`); assert.ok(weak.other > 0 && weak.other < weak.mine)
  assert.equal(heard.mild, 0); assert.equal(heard.mine, strong.mine, 'with a Council the vote could have overridden it: the full price')
})

test('a Veto over Military keeps only the refusing cell and those who owe it Corvee at home, strong or weak', async () => {
  const at = region => ({ kind: 'estateRegion', estate: 'nobility', region }), mob = { actor: gov, type: 'mobilize', params: { scope: { kind: 'empire' } } }, called = c => mobilizationPlan(c.viewCtx(), me, { kind: 'empire' }).flatMap(g => g.parts).map(p => p.cell)
  const start = async (level, suzerain = null) => { const c = await noVeto(); delete law(c).assemblies; delete law(c).rights.CouncilNational; for (const w of Object.values(c.state.economy.warehouses)) w.stock['Cold Weapons'] = 1e6
    law(c).duties.Levy = entry(EMPIRE, 0.6); law(c).duties.Corvee = entry(PEASANTS, 0.3, { suzerain }); fresh(c); const all = [...new Set(called(c))], r1 = all.map(k => parseCellKey(k)).find(k => k.estate === 'nobility' && all.some(x => x.includes('|peasants|') && x.endsWith(`|${k.region}`))).region
    law(c).rights['Veto.retinue'] = entry(at(r1), level); c.ruleset.tuning['stance.approve'] = { value: 10 }; fresh(c); return { c, all, r1, lords: cellsAt(c, 'nobility').filter(k => k.endsWith(`|${r1}`)) } }
  const armed = c => new Set(Object.values(c.state.war.armies).filter(a => a.owner === me).flatMap(a => a.units.map(id => c.state.war.units[id].originCell)))
  for (const level of ['strong', 'weak']) for (const suzerain of [null, 'nobility']) { const { c, all, r1, lords } = await start(level, suzerain), ctx = c.viewCtx(), home = new Set([...lords, ...lords.flatMap(k => serfsOf(ctx, k))]), had = armed(c), pv = await c.query('preview', { order: mob }), here = all.filter(k => k.endsWith(`|${r1}`))
    assert.equal(home.size > lords.length, !!suzerain, 'serfs only where there is a pair'); assert.equal(pv.blocked, false); assert.ok(pv.leftOut.length && pv.leftOut.every(k => home.has(k))); assert.ok(pv.holders.every(k => lords.includes(k)))
    const line = (await c.query('mobilization', { country: me, levies: [{ scope: { kind: 'region', region: r1 }, share: 1 }] })).lines[0], whole = (await c.query('mobilization', { country: me, forced: true, levies: [{ scope: { kind: 'region', region: r1 }, share: 1 }] })).lines[0]
    assert.ok(line.refusedBy.length); assert.ok(line.men < whole.men); assert.equal(line.men > 0, here.some(k => !home.has(k)))
    await c.submit(mob); const { report } = await c.endTurn(), now = armed(c); assert.equal(report.refused.filter(x => x.type === 'mobilize').length, 0); assert.deepEqual(report.leftOut.filter(x => x.actor.country === me).map(x => x.parts), [pv.leftOut])
    for (const k of home) assert.equal(now.has(k), had.has(k), `${k} stays at home`); for (const k of all) if (!home.has(k)) assert.ok(now.has(k), `${k} answers the call`) }
  const f = await start('strong', 'nobility'); await f.c.submit({ ...mob, forceThroughControl: true }); await f.c.endTurn(); assert.ok(f.all.every(k => armed(f.c).has(k)), 'forced: everybody'); assert.ok(f.lords.some(k => mods(f.c, k, 'veto.') > 0))
  const one = await start('strong', 'nobility'), ask = key => { const { nation, estate, region } = parseCellKey(key); return one.c.query('preview', { order: { ...mob, params: { scope: { kind: 'cell', nation, estate, region } } } }) }, serf = serfsOf(one.c.viewCtx(), one.lords[0]).find(k => one.all.includes(k))
  assert.equal((await ask(serf)).blocked, true, 'a suzerain refuses for its serf'); assert.equal((await ask(one.all.find(k => k.includes('|peasants|') && !k.endsWith(`|${one.r1}`)))).blocked, false)
})

test('a Veto over Military of one of several suzerains keeps only its share of the serfs at home; repeated orders do not wear it down', async () => {
  const c = await noVeto(), mob = { actor: gov, type: 'mobilize', params: { scope: { kind: 'empire' } } }; delete law(c).assemblies; delete law(c).rights.CouncilNational; for (const w of Object.values(c.state.economy.warehouses)) w.stock['Cold Weapons'] = 1e6
  law(c).duties.Levy = entry(EMPIRE, 0.6); law(c).duties.Corvee = entry(PEASANTS, 0.3, { suzerain: ['nobility', 'state'] }); law(c).rights['Veto.retinue'] = entry({ kind: 'estate', estate: 'nobility' }, 'strong'); c.ruleset.tuning['stance.approve'] = { value: 10 }; fresh(c)
  const pv = await c.query('preview', { order: mob }), part = Object.entries(pv.leftShare), ctx = c.viewCtx(); assert.equal(pv.blocked, false); assert.ok(part.length)
  for (const [k, x] of part) { assert.ok(k.includes('|peasants|') && x > 0 && x < 1); assert.ok(Math.abs(x - pv.holders.reduce((s, h) => s + serfShare(ctx, h, k), 0)) < 1e-9) }
  const [big, held] = part.sort((a, b) => c.state.polity.cells[b[0]].population - c.state.polity.cells[a[0]].population)[0], men = o => Object.values(o).reduce((s, n) => s + n, 0), whole = men(generation(ctx, big)), left = men(generation(ctx, big, undefined, undefined, held)); assert.ok(left > 0 && left < whole)
  const x = await noVeto(); delete law(x).assemblies; delete law(x).rights.CouncilNational; for (const w of Object.values(x.state.economy.warehouses)) w.stock['Cold Weapons'] = 1e6
  law(x).duties.Corvee = entry(PEASANTS, 0.3, { suzerain: ['nobility', 'state'] }); law(x).rights['Veto.retinue'] = entry({ kind: 'estate', estate: 'nobility' }, 'strong'); x.ruleset.tuning['stance.approve'] = { value: 10 }; fresh(x)
  const cell = x.state.polity.cells[big], pool = Object.keys(generation(ctx, big))[0], was = cell.labourCommitted[pool] ?? 0, all = Math.floor(cell.labour[pool] - was); await x.submit({ actor: gov, type: 'fieldUnits', params: { originCell: big, composition: { [pool]: all } } }); await x.endTurn()
  const got = (x.state.polity.cells[big].labourCommitted[pool] ?? 0) - was; assert.ok(got > 0 && got < all, `${got} of ${all}`)
  const sent = () => Object.values(c.state.war.units).filter(u => u.originCell === big).reduce((s, u) => s + u.n, 0), had = sent(); await c.submit(mob); await c.endTurn(); const first = sent() - had; assert.ok(first > 0 && first < whole); await c.submit(mob); await c.endTurn(); assert.ok(sent() - had < first + 0.2 * (whole - first) + 3)
})

test('the share of standing troops: those who refuse keep the share they had, others in the Region do not', async () => {
  const c = await noVeto(), lord = cellsAt(c, 'nobility')[0], r1 = parseCellKey(lord).region, other = own(c).find(x => x.region === r1 && x.estate !== 'nobility').key, set = value => ({ actor: gov, type: 'setStandingShare', params: { scope: { kind: 'empire' }, value } }), share = k => standingShare(c.viewCtx(), k)
  delete law(c).assemblies; delete law(c).rights.CouncilNational; delete law(c).duties.Corvee; fresh(c); await c.submit(set(0.1)); assert.equal(share(lord), 0.1)
  law(c).rights['Veto.retinue'] = entry({ kind: 'estateRegion', estate: 'nobility', region: r1 }, 'strong'); c.ruleset.tuning['stance.approve'] = { value: 10 }; fresh(c)
  await c.submit(set(0.3)); assert.equal(share(lord), 0.1); assert.equal(share(other), 0.3); await c.submit(set(0.4)); assert.equal(share(lord), 0.1); assert.equal(share(other), 0.4); assert.equal(c.state.war.standing[me].filter(e => e.scope.kind === 'empire').length, 2)
  delete law(c).rights['Veto.retinue']; fresh(c); await c.submit(set(0.2)); assert.equal(share(lord), 0.2); assert.equal(c.state.war.standing[me].filter(e => e.scope.kind === 'empire').length, 1)
})

test('a transfer of provinces is stopped only by a Veto of the people living in a province, and only for that province', async () => {
  const c = await noVeto(), w = c.state.world, asg = w.regionSnapshot.assignment, rs = [...new Set(own(c).map(x => x.region))].sort(); delete law(c).assemblies; delete law(c).rights.CouncilNational
  const lives = p => own(c).filter(x => x.region === asg[p] && (c.state.nations.presence[p]?.[x.nation] ?? 0) >= 1).map(x => x.key), spot = r => Object.keys(asg).filter(p => asg[p] === r).sort().find(p => lives(p).length)
  const [r1, r2, to] = rs, p1 = spot(r1), p2 = spot(r2), order = provinces => ({ actor: gov, type: 'transferProvinces', params: { provinces, to } }), ask = x => c.query('preview', { order: x }), veto = region => { law(c).rights['Veto.administration'] = entry({ kind: 'region', region }, 'strong'); fresh(c) }
  assert.ok(p1 && p2 && to, `${rs}`); c.ruleset.tuning['stance.approve'] = { value: 10 }      // every holder refuses
  veto(to); assert.equal((await ask(order([p1, p2]))).blocked, false, 'the receiving Region has no say')
  veto(r1); assert.equal((await ask(order([p1]))).blocked, true); const pv = await ask(order([p1, p2])); assert.equal(pv.blocked, false); assert.deepEqual(pv.leftOut, [p1]); assert.ok(pv.holders.length && pv.holders.every(k => lives(p1).includes(k)))
  await c.submit(order([p1, p2])); const { report } = await c.endTurn(), now = c.state.world.regionSnapshot.assignment
  assert.equal(now[p2], to); assert.equal(now[p1], r1); assert.deepEqual(report.leftOut.filter(x => x.type === 'transferProvinces').map(x => x.parts), [[p1]])
})
