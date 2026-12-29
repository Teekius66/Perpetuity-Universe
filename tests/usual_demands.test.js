// Usual demands per kind of issue, persuasion inside a package, and the state of issues (kb internal_politics, Usual demands; administration, Package; designer 2026-12-28).
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { EngineClient } from '../src/client/engineClient.js'
import { readPackage } from '../src/data/loaders/readPackage.js'
import { debateScreen, debateGroups, issueStates } from '../src/client/debateScreen.js'
import { DEMAND, USUAL, demandsOf, scopesOf, settles } from '../src/client/usualDemands.js'
import { persuasionCost } from '../src/modules/administration/actions.js'
import { voteOn } from '../src/modules/administration/assembly.js'
import { CLAIM, SEAT_WISH } from '../src/modules/polity/say.js'
import { DEMOB } from '../src/modules/polity/demobilize.js'

const me = 'vantiria', gov = { kind: 'government', country: me }
/** The demo after two turns; the player's peasants are angry over `need`, so its debate opens. */
async function debating(need = 'identity_autonomy') {
  const readJson = async p => JSON.parse(await fs.readFile(p, 'utf8')), c = new EngineClient(); await c.init(await readPackage(readJson, 'scenarios/demo'), await readJson('data/ruleset.json'))
  const press = () => { const g = c.state.admin.governments[me]; Object.assign(g, { coordinationSupply: 1000, controlSupply: 1, ledger: 1e6 })
    for (const x of Object.values(c.state.polity.cells)) if (x.estate === 'peasants' && c.viewCtx().derive.worldmap.regionOwner(x.region) === me) { x.grievance = { [need]: 0.95 }; x.opinionGovMods = [{ id: 't', value: -3, decay: { kind: 'exp', rateKey: 'opinion.modDecay' }, turn: 1 }] }
    c.version++; c._view = null }
  await c.endTurn(); await c.endTurn(); press(); await c.endTurn(); press()
  const key = `${me}|${need}`; return { c, key, q: c.viewCtx().derive.polity.topics().find(x => x.key === key), d: () => debateScreen(c, { key, country: me }) } }
const answer = (w, acts, how) => ({ actor: gov, type: 'proposeAnswer', params: { questionKey: w.d().keys[0], questionKeys: w.d().keys, acts, vetoes: acts.map(() => []), ...(how ? { [how]: true } : {}) } })
const talk = (w, amount = 0.3) => ({ type: 'persuade', params: { questionKey: w.key, amount } }), LAW = { type: 'setTariff', params: { good: 'Bread', rate: 0.01 } }

test('every need and every other matter of debate has its own list, made of demands that exist', async () => {
  const needs = Object.keys(JSON.parse(await fs.readFile('data/ruleset.json', 'utf8')).needs)
  assert.deepEqual(Object.keys(USUAL).sort(), [...needs, CLAIM, DEMOB, ...Object.values(SEAT_WISH)].sort()); for (const [need, list] of Object.entries(USUAL)) { assert.equal(new Set(list).size, list.length, need); for (const id of list) assert.equal(typeof DEMAND[id], 'function', id) }
  assert.equal(USUAL.identity_autonomy[0], 'ways'); assert.ok(!Object.values(USUAL).flat().includes('council'), 'a Council seat is nowhere a usual demand')
})

test('identity: respect for their ways comes first, then self-rule; other wishes only when the usual ones do not settle it; no Veto; nobody else is burdened', async () => {
  const w = await debating(), ctx = w.c.viewCtx(), before = JSON.stringify(ctx.state), d = demandsOf(ctx, w.q, () => w.c.ctx())
  assert.equal(JSON.stringify(ctx.state), before, 'the laws are tried on a copy'); assert.equal(d.usual[0].act.type, 'setAssimilationPolicy'); assert.ok(d.usual.every((x, i) => !i || x.rank >= d.usual[i - 1].rank)); assert.ok(d.usual.some(x => x.id === 'assembly'))
  const ids = list => list.flatMap(a => a.params.entries ?? []).map(e => e.id); assert.ok(!ids(d.usual.map(x => x.act)).includes('CouncilNational')); assert.ok(!ids(d.further).some(id => id.startsWith('Veto')))
  const s = settles(ctx, w.c.ctx(), w.q, d.usual.map(x => x.act)); assert.equal(d.further.length > 0, s === false)
  const suggested = w.d().suggested; assert.equal(suggested[0].rank, 1); assert.deepEqual(suggested.map(x => x.further), [...suggested.map(x => x.further)].sort((a, b) => a - b), 'further demands stand last')
})

test('an issue that the usual demands settle has no further ones, one they can not has', async () => {
  const w = await debating('identity_autonomy'), ctx = w.c.viewCtx(), run = short => { for (const k of w.q.cells) { const x = ctx.state.polity.cells[k]; x.target = { identity_autonomy: 1 }; x.delivered = { identity_autonomy: 1 - short } } ctx.bump()
    return demandsOf(ctx, w.q, () => { const t = w.c.ctx(); for (const k of w.q.cells) Object.assign(t.state.polity.cells[k], { target: { identity_autonomy: 1 }, delivered: { identity_autonomy: 1 - short } }); return t }) }
  assert.deepEqual(run(0).further, []); assert.ok(run(1).further.length > 0)
})

test('a lighter tax or Duty never burdens anybody; scopes name the raisers as shortly as possible', async () => {
  const w = await debating('fairness'), ctx = w.c.viewCtx(), keys = Object.keys(ctx.state.polity.cells).filter(k => ctx.derive.worldmap.regionOwner(k.split('|')[2]) === me)
  ctx.state.polity.law[me].duties.Corvee = [{ scope: { kind: 'empire' }, value: 0.6, declaredTurn: 0 }, { scope: { kind: 'cell', ...Object.fromEntries(['nation', 'estate', 'region'].map((d, i) => [d, w.q.cells[0].split('|')[i]])) }, value: 0.1, declaredTurn: 0 }]; ctx.bump()
  const { usual } = demandsOf(ctx, w.q, () => w.c.ctx()); assert.ok(usual.length)
  for (const { act } of usual) { const t = ctx.registry.get(act.type), a = { actor: gov, ...act }; for (const k of w.q.cells) assert.ok(!((t.impact?.(ctx, a, k).cost ?? 0) > 1e-9), `${act.type} ${k}`)
    if (act.type === 'setTaxLaw' || act.params.entries?.every(e => e.kind === 'duties')) for (const k of keys) assert.ok(!((t.impact(ctx, a, k).cost ?? 0) > 1e-9), k) }
  assert.deepEqual(scopesOf(['a|x|r1', 'a|y|r1']), [{ kind: 'nationRegion', nation: 'a', region: 'r1' }, { kind: 'group', cells: ['a|x|r1', 'a|y|r1'] }]); assert.deepEqual(scopesOf(['a|x|r1', 'b|x|r2'])[0], { kind: 'estate', estate: 'x' }); assert.deepEqual(scopesOf(['a|x|r1', 'a|x|r2']).length, 1)
})

test('persuasion goes along with a package: a draft spends nothing, Accept spends it once and moves opinion; nobody votes on it', async () => {
  const w = await debating(), ledger = () => w.c.state.admin.governments[me].ledger, mods = () => Object.values(w.c.state.polity.cells).flatMap(x => x.opinionGovMods ?? []).filter(m => m.source === 'persuasion').length
  await w.c.submit(answer(w, [LAW, talk(w)], 'draft')); const d = w.d(); assert.deepEqual(d.acts, [LAW, talk(w)]); assert.equal(d.persuasion[0], null); assert.ok(Math.abs(d.persuasion[1] - persuasionCost(w.c.viewCtx(), w.q, 0.3)) < 1e-6); assert.equal(d.vote.invalid, undefined); assert.equal(d.vote.entries.length, 2)
  const ctx = w.c.viewCtx(), rec = ctx.state.polity.debate[w.key], as = x => ({ actor: gov, ...x, answerOf: w.key }); assert.deepEqual(voteOn(ctx, rec, [as(LAW), as(talk(w))]), voteOn(ctx, rec, [as(LAW)]))
  await w.c.endTurn(); assert.equal(mods(), 0, 'a draft persuades nobody'); assert.deepEqual(w.d()?.acts, [LAW, talk(w)])
  for (const o of [...w.c.orders]) await w.c.removeOrder(o.id)
  const cost = persuasionCost(w.c.viewCtx(), w.c.viewCtx().derive.polity.topics().find(x => x.key === w.key), 0.3), had = ledger(); await w.c.submit(answer(w, [LAW, talk(w)], 'accept')); await w.c.endTurn()
  assert.ok(mods() > 0); assert.ok(cost > 0 && had > 0); const n = mods(); await w.c.endTurn(); assert.ok(mods() <= n, 'spent once')
})

test('a package put to the vote spends its persuasion at once and keeps the measures', async () => {
  const w = await debating(); await w.c.submit(answer(w, [LAW, talk(w)])); await w.c.endTurn()
  assert.ok(Object.values(w.c.state.polity.cells).some(x => (x.opinionGovMods ?? []).some(m => m.source === 'persuasion'))); const p = w.c.state.polity.debate[w.key]?.proposal; if (p) assert.deepEqual(p.acts, [LAW])
})

test('persuasion must belong to an issue of the package, come once per issue, and be paid', async () => {
  const w = await debating(), ok = async acts => (await w.c.query('preview', { order: answer(w, acts, 'draft') })), why = async acts => (await ok(acts)).reasons.join()
  assert.equal((await ok([talk(w)])).valid, true); assert.match(await why([{ type: 'persuade', params: { questionKey: 'x|y', amount: 0.1 } }]), /belongs to an issue/); assert.match(await why([talk(w), talk(w, 0.2)]), /one persuasion per issue/)
  w.c.state.admin.governments[me].ledger = 0; w.c.version++; assert.match(await why([talk(w)]), /cannot pay/)
})

test('the state of an issue: addressed while debated and once accepted, unaddressed when nobody takes it up', async () => {
  const w = await debating(), s = () => issueStates(w.c, me)[w.key]; assert.deepEqual(s(), { addressed: true, why: 'in debate' }); assert.ok(debateGroups(w.c, me).length)
  await w.c.submit(answer(w, [LAW], 'accept')); assert.equal(s().addressed, true); assert.match(s().why, /accepted/); await w.c.endTurn(); if (s()) assert.deepEqual(s(), { addressed: true, why: 'decided' })
  const v = await debating(); delete v.c.state.polity.debate[v.key]; v.c.state.admin.governments[me].attention = []; v.c.version++; assert.deepEqual(issueStates(v.c, me)[v.key], { addressed: false, why: 'not in debate' })
})
