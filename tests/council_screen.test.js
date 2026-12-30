// Polity > Council (client/councilScreen.js) and the lines of the message log about laws taken to the Council or an Assembly (client/messages.js). On the demo package.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { EngineClient } from '../src/client/engineClient.js'
import { readPackage } from '../src/data/loaders/readPackage.js'
import { councilScreen, seatShares, turnedBody } from '../src/client/councilScreen.js'
import { sayFacts } from '../src/client/lawBook.js'
import { editOf } from '../src/client/measureEdit.js'
import { turnMessages } from '../src/client/messages.js'
import { problemsOf } from '../src/client/problems.js'

const readJson = async p => JSON.parse(await fs.readFile(p, 'utf8')), me = 'vantiria', gov = { kind: 'government', country: me }
const boot = async () => { const c = new EngineClient(); await c.init(await readPackage(readJson, 'scenarios/demo'), await readJson('data/ruleset.json')); const L = c.state.polity.law[me]; for (const id of Object.keys(L.rights)) if (id.startsWith('Veto.')) delete L.rights[id]; c.version = (c.version ?? 0) + 1; c._view = null; return c }
const tax = (market, scope = { kind: 'empire' }) => ({ actor: gov, type: 'setTaxLaw', params: { scope, market, wealth: market > 0.5 ? market : 0 } }), said = (c, r) => turnMessages(c.state, r.report, c.state.meta.turn, me, a => a.type)

test('a law before the Council: listed with its state, vote, groups and scope, and told in the log', async () => {
  const c = await boot(); await c.submit(tax(0.95)); const r = await c.endTurn(), S = councilScreen(c, me), row = S.empire.rows[0], m = said(c, r).find(x => x.kind === 'Council')
  assert.equal(S.empire.exists, true); assert.ok(S.empire.seats > 0); assert.equal(row.law.type, 'setTaxLaw'); assert.equal(row.state, 'debate'); assert.ok(row.share < row.needed); assert.equal(row.scope.kind, 'empire')
  assert.ok(row.groups.length && row.groups.every(g => g.no > 0 || g.yes > 0)); assert.ok(m.text.startsWith('The Council takes up')); assert.deepEqual([m.tab, m.sub], ['Council', 'Council']); assert.ok(!S.region.rows.some(x => x.law))
})

test('a law for one Region goes to the list of the Assemblies, and a passed one says so', async () => {
  const c = await boot(), region = Object.values(c.state.polity.cells).find(x => x.estate === 'nobility' && c.viewCtx().derive.worldmap.regionOwner(x.region) === me).region, L = c.state.polity.law[me]
  L.rights.CouncilRegional = [{ scope: { kind: 'estateRegion', estate: 'nobility', region }, value: true, declaredTurn: 0 }]; (L.assemblies ??= {}).regions = { [region]: { since: 0 } }; c.version++; c._view = null
  await c.submit(tax(0.01, { kind: 'region', region })); const r = await c.endTurn(), S = councilScreen(c, me), row = S.region.rows.find(x => x.law); assert.deepEqual(S.region.exists, [region]); assert.deepEqual(row.scope, { kind: 'region', regions: [region] })
  assert.equal(row.state, 'passed'); assert.ok(said(c, r).some(x => x.kind === 'Assembly' && x.sub === 'Assembly' && x.text.includes('passed your law')))
})

test('Questions and petitions stand in exactly one of the two lists', async () => {
  const c = await boot(); for (let i = 0; i < 3; i++) await c.endTurn(); const S = councilScreen(c, me), keys = [...S.empire.rows, ...S.region.rows].map(r => r.key)
  assert.equal(new Set(keys).size, keys.length); assert.deepEqual([...keys].sort(), c.viewCtx().derive.polity.topics().filter(q => q.country === me).map(q => q.key).sort())
})

test('Session: your law that would fail counts as new every turn, until you accept or withdraw it or it would pass; its message opens the debate', async () => {
  const c = await boot(), laws = () => problemsOf(c, me).filter(p => p.key.startsWith('law:')); await c.submit(tax(0.95)); const r = await c.endTurn(), [p] = laws(), key = p?.screen[1]
  assert.equal(laws().length, 1); assert.equal(p.text, 'Your law would fail in the Council: setTaxLaw'); assert.deepEqual(said(c, r).find(x => x.kind === 'Council').screen, ['debate', key])
  const answer = (acts, how) => ({ actor: gov, type: 'proposeAnswer', params: { questionKey: key, questionKeys: [key], acts, ...how } }), law = c.state.polity.debate[key].bill.law
  for (const o of [answer([law], { accept: true }), answer([], { vote: true })]) { await c.submit(o); assert.equal(laws().length, 0); await c.removeOrder(c.orders.at(-1).id); assert.equal(laws().length, 1) }
  await c.endTurn(); assert.equal(laws().length, 1); assert.notEqual(laws()[0].key, p.key)
  const d = await boot(); await d.submit(tax(0.01)); await d.endTurn(); assert.equal(problemsOf(d, me).some(x => x.key.startsWith('law:')), false)
})

test('the map of the Council and the Assemblies: a click chooses the opposite of what is there', async () => {
  const c = await boot(), F = sayFacts(c, { country: me }), r = F.regions[0].id, act = params => ({ actor: gov, type: 'setAssembly', params }), filled = params => editOf(act(params), { cells: [], raisers: new Set(), forms: {}, goods: [] }).values; assert.equal(F.empire, true); assert.equal(F.regions[0].exists, false); assert.ok(F.regions.some(x => x.council > 0))
  assert.deepEqual(turnedBody(F, 'Council', r), filled({ level: 'empire', on: false })); const found = { level: 'region', regions: [r], on: true }; assert.deepEqual(turnedBody(F, 'Assembly', r), filled(found))
  assert.equal((await c.query('preview', { order: act(found) })).valid, true); c.state.polity.law[me].assemblies.regions = { [r]: { since: 0 } }; c.version++; c._view = null
  assert.deepEqual(turnedBody(sayFacts(c, { country: me }), 'Assembly', r), filled({ ...found, on: false })); assert.deepEqual(turnedBody(F, 'Assembly', 'nowhere'), {})
})

test('the map is coloured by the share of each province\'s people who hold seats: 0 without the body, 1 when everybody has one', async () => {
  const c = await boot(), L = c.state.polity.law[me], again = () => { c.version++; c._view = null; return seatShares(c, me) }, seat = scope => [{ scope, value: true, declaredTurn: 0 }], F = sayFacts(c, { country: me }), r = F.regions[0].id, W = () => c.viewCtx().derive.worldmap
  let s = again(); const some = Object.values(s).map(x => x.council); assert.ok(some.some(x => x > 0) && some.every(x => x >= 0 && x < 1)); assert.ok(Object.values(s).every(x => x.assembly === 0))
  for (const { id, council } of F.regions) { const keys = Object.keys(c.state.polity.cells).filter(k => k.endsWith(`|${id}`)), all = keys.reduce((a, k) => a + c.state.polity.cells[k].population, 0); const list = W().regionProvinces(id).map(p => s[p]?.council ?? 0); if (all) assert.ok(Math.min(...list) <= council / all + 1e-9 && Math.max(...list) >= council / all - 1e-9) }
  L.rights.CouncilNational = seat({ kind: 'empire' }); L.rights.CouncilRegional = seat({ kind: 'empire' }); L.assemblies.regions = { [r]: { since: 0 } }; s = again()
  for (const [p, x] of Object.entries(s)) { assert.ok(Math.abs(x.council - 1) < 1e-9); assert.ok(Math.abs(x.assembly - (W().regionProvinces(r).includes(p) ? 1 : 0)) < 1e-9) }
  L.assemblies.empire = null; assert.ok(Object.values(again()).every(x => x.council === 0))
})
