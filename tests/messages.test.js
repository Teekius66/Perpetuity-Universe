// The message log of one Country and where each message points (client/messages.js), and what stands under the cursor on the map (ui/mapview.js).
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readPackage } from '../src/data/loaders/readPackage.js'
import { EngineClient } from '../src/client/engineClient.js'
import { turnMessages, placeOfOrder, provincesOfPlace, newsEndRun, warNews, MESSAGE_GROUPS } from '../src/client/messages.js'
import { debateGroups } from '../src/client/debateScreen.js'
import { problemsOf, nextProblem } from '../src/client/problems.js'
import { TurnReport } from '../src/engine/engine.js'
import { geometry } from '../src/ui/hexmap.js'
import { sorting } from '../src/ui/dom.js'
import { focusOn, limits, toMap, hitAt } from '../src/ui/mapview.js'
const readJson = async path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url)))
const boot = async () => { const c = new EngineClient(); await c.init(await readPackage(readJson, 'scenarios/demo'), await readJson('data/ruleset.json')); return c }
const me = 'vantiria', them = 'kerinia', gov = country => ({ kind: 'government', country }), words = a => a.type
const report = x => Object.assign(new TurnReport(), x), read = (c, x) => turnMessages(c.state, report(x), 1, me, words)
const regionOf = (c, country) => c.state.world.regionSnapshot.assignment[Object.keys(c.state.world.provinces).find(p => c.state.world.provinces[p].owner === country && c.state.world.regionSnapshot.assignment[p])]

test('a turn reports the orders of the player that were carried out, and whose an order in the report is', async () => {
  const c = await boot(), region = regionOf(c, me)
  await c.submit({ actor: gov(me), type: 'declareWar', params: { target: 'nowhere' } }); await c.submit({ actor: gov(them), type: 'declareWar', params: { target: 'nowhere' } })
  const { report: r } = await c.endTurn(); assert.deepEqual(r.rejected.map(x => x.actor.country).sort(), [them, me].sort())
  assert.ok(r.orders.every(o => o.actor.country === me)); assert.ok(r.orders.length < r.executed.length, 'acts of cells and other Governments are not among them')
  const list = turnMessages(c.state, r, 1, me, words); assert.equal(list.filter(m => m.kind === 'rejected').length, 1); assert.ok(list.every(m => m.country === me)); assert.ok(region) })

test('the log holds only what concerns the Country', async () => {
  const c = await boot(), mine = regionOf(c, me), theirs = regionOf(c, them), P = c.state.world.provinces, land = o => Object.keys(P).find(p => P[p].owner === o), fight = (province, A, B) => ({ battle: { province, turn: 0, sides: { A, B } }, winner: 'A', rounds: [] })
  const order = country => ({ id: 'x', type: 'declareWar', actor: gov(country), params: { target: country === me ? them : me }, domain: 'war', holders: [`n|e|${country === me ? mine : theirs}`] })
  assert.deepEqual(read(c, { rejected: [{ ...order(them), reasons: [] }], refused: [order(them)], battles: [fight(land(them), them, 'rebels')], entitlementLosses: [{ id: 'x', holders: [`n|e|${theirs}`] }], disengagements: [{ owner: them, province: land(them), outcome: 'retreat' }] }), [])
  const list = read(c, { refused: [order(me)], battles: [fight(land(them), me, them), fight(land(me), them, 'rebels')], entitlementLosses: [{ id: 'x', holders: [`n|e|${mine}`, `n|e|${theirs}`] }] })
  assert.deepEqual(list.map(m => [m.kind, m.place, m.urgent]), [['refused', `country:${them}`, true], ['battle', `province:${land(them)}`, true], ['battle', `province:${land(me)}`, false], ['entitlement', `region:${mine}`, false]]) })

test('a message points at the other Country for foreign affairs, at the people who refused for the rest', async () => {
  const c = await boot(), at = (a, more) => placeOfOrder(c.state, { actor: gov(me), ...a }, me, more)
  assert.equal(at({ params: { target: them } }, { domain: 'treaty', holders: ['n|e|r1'] }), `country:${them}`)
  assert.equal(at({ params: {} }, { domain: 'taxLaw', holders: ['n|e|r2', 'm|e|r1', 'n|f|r1'] }), 'regions:r1,r2'); assert.equal(at({ params: {} }, { domain: 'taxLaw', holders: ['n|e|r2'] }), 'region:r2')
  assert.equal(at({ params: { province: 'p:1,2' } }), 'province:p:1,2'); assert.equal(at({ params: { edges: [['p:3,3', 'p:3,4']] } }), 'province:p:3,3'); assert.equal(at({ params: { scope: { kind: 'region', region: 'r1' } } }), 'region:r1')
  assert.equal(at({ params: { good: 'Grain' } }), `country:${me}`) })

test('the provinces of a place', async () => {
  const map = { provinces: { 'p:0,0': { owner: 'a' }, 'p:1,0': { owner: 'a' }, 'p:2,0': { owner: 'b' } }, regions: { 'p:0,0': 'r1', 'p:1,0': 'r2', 'p:2,0': 'r3' } }, of = (place, more) => provincesOfPlace(map, place, more)
  assert.deepEqual(of('country:a'), { 'p:0,0': 'a', 'p:1,0': 'a' }); assert.deepEqual(of('regions:r1,r3'), { 'p:0,0': 'r1', 'p:2,0': 'r3' }); assert.deepEqual(of('province:p:2,0'), { 'p:2,0': 'p:2,0' }); assert.deepEqual(of('province:p:9,9'), {})
  assert.deepEqual(of('nation:n', { values: { 'p:1,0': 'n' } }), { 'p:1,0': 'n' }); assert.deepEqual(of('good:Iron', { values: { 'p:0,0': 0.2, 'p:2,0': 5 } }), { 'p:2,0': 'Iron' }); assert.deepEqual(of('army:x', { armies: [{ id: 'x', position: 'p:1,0' }] }), { 'p:1,0': 'x' }) })

const g = geometry({ w: 77, h: 65 }), v = { w: 800, h: 600 }
test('the map moves to a place: it is in view, and one province is not blown up to the whole window', () => {
  const one = focusOn(g, v, [[40, 30]]), [mx, my] = toMap(one, v, 400, 300), [cx, cy] = g.ctr(40, 30); assert.ok(Math.hypot(mx - cx, my - cy) < 1e-6); assert.ok(one.scale < limits(g, v).max / 3)
  const wide = focusOn(g, v, [[10, 10], [60, 50]]); for (const [x, y] of [[10, 10], [60, 50]]) { const [px, py] = g.ctr(x, y); assert.ok(Math.abs(px - wide.cx) * wide.scale < v.w / 2 && Math.abs(py - wide.cy) * wide.scale < v.h / 2) } })
test('under the cursor: armies at their marker, a fortress on its border, else the province', () => {
  const hexes = [{ x: 4, y: 4 }, { x: 5, y: 4 }], armies = [{ id: 'a', position: 'p:4,4' }, { id: 'b', position: 'p:4,4' }], forts = [['p:4,4', 'p:5,4']], at = (x, y) => hitAt(g, 1, hexes, armies, forts, x, y), [ax, ay] = g.ctr(4, 4), [bx, by] = g.ctr(5, 4)
  assert.deepEqual(at(ax, ay).armies.map(a => a.id), ['a', 'b']); assert.deepEqual(at((ax + bx) / 2, ay).fort, forts[0]); assert.deepEqual(at(bx, by + 5), { province: 'p:5,4' }); assert.equal(at(-500, -500), null) })

test('messages never end a run of 1 to 100 turns; an endless run they do, except for the observer', () => {
  for (const n of [1, 5, 100]) { assert.equal(newsEndRun(n, false), false); assert.equal(newsEndRun(n, true), false) }
  assert.equal(newsEndRun(Infinity, false), true); assert.equal(newsEndRun(Infinity, true), false)
})

test('a table keeps its sorting and page when drawn anew, apart from other tables', () => {
  const made = globalThis.document, el = () => ({ attrs: {}, on: {}, setAttribute(k, v) { this.attrs[k] = v }, addEventListener(k, f) { this.on[k] = f }, append() {}, classList: { add() {} }, style: {} })
  globalThis.document = { createElement: el, createTextNode: String }
  try {
    const cols = [{ key: 'name', label: 'Name' }, { key: 'n', label: 'N', num: true }], rows = [{ name: 'a', n: 2 }, { name: 'b', n: 3 }, { name: 'c', n: 1 }], order = S => S.rows(rows).map(r => r.name).join('')
    const first = sorting('test:one', cols, 'n'), heads = first.heads(() => {}); assert.equal(order(first), 'bac', 'the default')
    const click = e => (e.on.click ?? e.onclick)(); click(heads[0]); assert.equal(order(first), 'cba'); click(heads[0]); assert.equal(order(first), 'abc'); first.page(2)
    const again = sorting('test:one', cols, 'n'); assert.equal(order(again), 'abc'); assert.equal(again.at, 2); assert.equal(order(sorting('test:two', cols, 'n')), 'bac')
  } finally { globalThis.document = made }
})

test('every message belongs to one tab: building to Map, foreign acts to Diplomacy, armies and battles to Military, the rest and provinces moved between Regions to Internal politics', async () => {
  const c = await boot(), P = c.state.world.provinces, land = Object.keys(P).find(p => P[p].owner === me), o = (type, params = {}, domain = null) => ({ id: type, type, actor: gov(me), params, domain, holders: [] })
  const list = read(c, { orders: [o('buildWarehouse', { province: land }), o('orderMove', { to: land }), o('transferProvinces', {}, 'administration'), o('sendTerms', { with: them }), o('setTaxLaw', {}, 'taxLaw')], refused: [o('declareWar', { target: them }, 'war')], battles: [{ battle: { province: land, turn: 0, sides: { A: them, B: me } }, winner: 'A', rounds: [] }] })
  assert.deepEqual(list.map(m => m.group), ['Map', 'Military', 'Internal politics', 'Diplomacy', 'Internal politics', 'Diplomacy', 'Military']); assert.deepEqual(MESSAGE_GROUPS, ['Map', 'Diplomacy', 'Internal politics', 'Military']); assert.ok(list.every(m => MESSAGE_GROUPS.includes(m.group))) })

test('news of wars: declared on you, joined by others, an ally drawing you in, an armed rebellion; not your own declaration, nor wars of others or ended ones', async () => {
  const c = await boot(); await c.submit({ actor: gov(them), type: 'declareWar', params: { target: me } }); await c.endTurn()
  const war = c.state.war.wars.find(w => w.b === me); assert.ok(war, 'the war is declared'); const N = c.state.countries[them].name
  assert.deepEqual(warNews(c.state, me).filter(x => x.key === `war:${war.id}`).map(x => [x.kind, x.text, x.place]), [['war', `${N} declared war on you`, `country:${them}`]]); assert.equal(warNews(c.state, them).some(x => x.key === `war:${war.id}`), false)
  const S = structuredClone(c.state); S.war.blocs = { rb1: { id: 'rb1', country: me, need: 'food', goal: 'independence', status: 'active', cells: ['n|e|r1'] }, rb2: { id: 'rb2', country: me, need: 'food', goal: 'concession', status: 'crushed', cells: ['n|e|r2'] } }
  S.war.wars = [{ id: 'w1', a: me, b: 'rb1', internal: true, active: true }, { id: 'w2', a: me, b: 'rb2', internal: true, active: false }, { id: 'w3', a: them, b: me, chained: true, chainedFrom: 'w1' }, { id: 'w4', a: them, b: 'x' }, { id: 'w5', a: me, b: them, chained: true, chainedFrom: 'w4' }, { id: 'w6', a: them, b: me, ended: 3 }]
  assert.deepEqual(warNews(S, me).map(x => [x.key, x.kind, x.place]), [['war:w1', 'rebellion', 'region:r1'], ['war:w3', 'war', `country:${them}`], ['war:w5', 'war', `country:${them}`]]); assert.match(warNews(S, me)[0].text, /^Armed rebellion: n e r1 fight for independence$/) })

test('Next problem: only talks with something on the table from the other side and not answered; the round starts over after the last', async () => {
  const c = await boot(), talks = () => problemsOf(c, me).filter(p => p.screen[0] === 'talks'), n = { id: 'n1', kind: 'treaty', a: them, b: me, state: 'open', terms: { a: [], b: [] }, accepted: { a: false, b: false } }
  c.state.diplomacy.negotiations = { n1: n }; assert.deepEqual(talks(), [], 'an empty table'); n.terms.b.push({ id: 't1', by: me, spec: {} }); assert.deepEqual(talks(), [], 'only your own terms')
  n.terms.a.push({ id: 't2', by: them, spec: {} }); assert.deepEqual(talks().map(p => p.screen), [['talks', { id: 'n1' }]]); const key = talks()[0].key; n.terms.a.push({ id: 't3', by: them, spec: {} }); assert.notEqual(talks()[0].key, key, 'new terms make it new')
  c.orders.push({ id: 'o', type: 'sendTerms', actor: gov(me), params: { with: them } }); assert.deepEqual(talks(), [], 'answered this turn'); c.orders.length = 0; n.accepted.b = true; assert.deepEqual(talks(), [], 'signed')
  const list = ['a', 'b'].map(key => ({ key })), shown = new Set(), go = l => nextProblem(l, shown)?.key; assert.equal(go([]), undefined); assert.deepEqual([go(list), go(list), go(list)], ['a', 'b', 'a']); assert.equal(go([{ key: 'new' }, ...list]), 'new') })

test('Next problem: a Question in debate counts until a draft is saved with the button; your own law in debate does not', async () => {
  const c = await boot(); let list = []; for (let i = 0; i < 25 && !list.length; i++) { await c.endTurn(); list = problemsOf(c, me).filter(p => p.screen[0] === 'debate') }
  assert.ok(list.length, 'a Question comes up in the demo'); const key = list[0].screen[1], all = debateGroups(c, me).find(g => g.issues.some(q => q.key === key)).issues; const put = p => { for (const q of all) c.state.polity.debate[q.key].proposal = p }, there = () => problemsOf(c, me).some(p => p.screen[1] === key), acts = [{ type: 'setTariff', params: { good: 'Bread', rate: 0.01 } }]
  put({ draft: true, acts }); assert.equal(there(), true, 'measures that were not saved do not answer it'); put({ draft: true, acts: [], saved: { acts, vetoes: [[]] } })
  assert.equal(problemsOf(c, me).some(p => p.screen[1] === key), false) })

test('Session: a problem that was only looked at stays, and comes back once the others were shown', async () => {
  const c = await boot(), n = (id, other) => ({ id, kind: 'treaty', a: other, b: me, state: 'open', terms: { a: [{ id: `t${id}`, by: other, spec: {} }], b: [] }, accepted: { a: false, b: false } })
  c.state.diplomacy.negotiations = { n1: n('n1', them), n2: n('n2', them) }; const list = () => problemsOf(c, me).filter(p => p.screen[0] === 'talks'), shown = new Set(), first = nextProblem(list(), shown)
  assert.equal(list().length, 2); assert.notEqual(nextProblem(list(), shown).key, first.key); assert.equal(nextProblem(list(), shown).key, first.key) })
