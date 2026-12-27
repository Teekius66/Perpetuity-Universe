// The read side of the Negotiation and Foreign Action screens (client/termCatalog.js, termWords.js, termFacts.js, negotiationScreen.js, foreignActs.js; kb: Negotiation Screen, Foreign Action Screen) on the elental package.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readPackage } from '../src/data/loaders/readPackage.js'
import { EngineClient } from '../src/client/engineClient.js'
import { talksDesk, blankTalks, isBlank, talkPartners, namer } from '../src/client/negotiationScreen.js'
import { actsDesk, beliefPct } from '../src/client/foreignActs.js'
import { reopen } from '../src/client/termCatalog.js'
import { termText, orderText } from '../src/client/termWords.js'

const rj = async p => JSON.parse(readFileSync(new URL('../' + p, import.meta.url)))
const c = new EngineClient(); await c.init(await readPackage(rj, 'scenarios/elental'), await rj('data/ruleset.json'))
const me = c.state.player, them = Object.keys(c.state.countries).find(x => x !== me && x === 'alatyr'), where = { with: them }, N = namer(c.state)
const item = (offer, values = {}, uid = 1) => ({ uid, offer, values })
const raw = /\b(undefined|NaN|\[object)\b/

test('every offer of the talks builds terms, has a sentence and numbers, and reads back into the same offer', () => {
  const desk = talksDesk(c, { country: me, where }); assert.ok(desk.offers.length > 5)
  for (const o of desk.offers) {
    const line = talksDesk(c, { country: me, where, draft: { ...blankTalks(), items: [item(o.id)] } }).drafted[0]
    assert.ok(line, o.id); assert.ok(line.specs.length || line.blocked, `${o.id}: a term, or the reason why not`)
    if (!line.blocked) for (const s of line.specs) { const t = termText(s, me, them, N); assert.ok(t.length > 5 && !raw.test(t), `${o.id}: ${t}`); assert.ok(reopen(desk.offers, s), `${o.id} can be changed after it is sent`) }
  }
})
test('an offer with nothing to choose is blocked with the reason, also when it is already in the draft', () => {
  const o = talksDesk(c, { country: me, where }).offers.find(x => x.missing); if (!o) return
  const d = talksDesk(c, { country: me, where, draft: { ...blankTalks(), items: [item(o.id)] } }); assert.equal(o.blocked, o.missing); assert.equal(d.drafted[0].blocked, o.missing); assert.ok(d.blocks.length)
})
test('desks never change State', () => {
  const before = JSON.stringify(c.state); talksDesk(c, { country: me, where, draft: { ...blankTalks(), items: [item('ceiling')] } }); actsDesk(c, { country: me, target: them, draft: { items: [item('tariff'), item('money', {}, 2)] } }); assert.equal(JSON.stringify(c.state), before)
})
test('only sides of the talks are offered: every partner is another live country, land comes from the two sides or their dependencies', () => {
  const p = talkPartners(c.viewCtx(), me); assert.ok(!JSON.stringify(p.wars ?? []).includes('"w'), 'no war, no Peace Conference')
  const w = new EngineClient(); return rj('data/ruleset.json').then(async r => { await w.init(await readPackage(rj, 'scenarios/elental'), r)
    w.state.war.wars.push({ id: 'wx', a: me, b: them, active: true, startedTurn: 0, goals: [] })
    const land = Object.keys(w.state.world.provinces).filter(x => w.state.world.provinces[x].owner === them), d = talksDesk(w, { country: me, where: { war: 'wx' }, draft: { ...blankTalks(), take: land.slice(0, 5), sign: true } })
    assert.deepEqual([...d.land.take], [them]); assert.deepEqual([...d.land.give], [me]); assert.equal(d.drafted.length, 1, 'five provinces are one line'); assert.equal(d.blocks.length, 0) })
})
test('a blank draft is blank; signing alone is not', () => { assert.equal(isBlank(blankTalks()), true); assert.equal(isBlank({ ...blankTalks(), sign: true }), false) })
test('acts: every offer validates or says why not; a blocked act names its reason', () => {
  const desk = actsDesk(c, { country: me, target: them })
  for (const o of desk.offers) for (const l of actsDesk(c, { country: me, target: them, draft: { items: [item(o.id)] } }).lines) { assert.ok(!raw.test(l.text), `${o.id}: ${l.text}`); if (l.blocked) assert.ok(String(l.blocked).length > 5, o.id) }
  assert.match(String(actsDesk(c, { country: me, target: them, draft: { items: [item('deny')] } }).lines[0].blocked), /embargo or a closed border/)
})
test('acts: an embargo, a closed border and denied causes are one sanction; a tariff keeps its rate per good', () => {
  const l = actsDesk(c, { country: me, target: them, draft: { items: ['embargo', 'border', 'deny'].map((o, i) => item(o, {}, i)) } }).lines; assert.equal(l.length, 1); assert.equal(l[0].uids.length, 3); assert.ok(!l[0].blocked)
  const t = actsDesk(c, { country: me, target: them, draft: { items: [item('tariff', { rates: { all: 10, by: { Grain: 60 } } })] } }); assert.match(t.lines[0].text, /10%.*Grain 60%/)
})
test('belief is shown as -100% to 100%, 0 is indifferent', () => { assert.deepEqual([-9, -3, 0, 1.5, 3, 9].map(beliefPct), [-100, -100, 0, 50, 100, 100]) })
test('orders about a treaty name it', () => {
  const D = { treaties: [{ id: 't1', kind: 'Alliance', tier: 'Defensive', parties: [me, them], axes: [], status: 'active' }] }
  assert.match(orderText({ actor: { country: me }, type: 'denounceTreaty', params: { id: 't1' } }, N, D), /^End the treaty: .*defensive pact/)
})
