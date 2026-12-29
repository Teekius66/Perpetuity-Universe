// The `negotiations` query (client/readoutsDiplomacy.js) with a fake ctx. The screens are in tests/diplomacy_screens.test.js.
import test from 'node:test'
import assert from 'node:assert/strict'
import { diplomacyReadouts } from '../src/client/readoutsDiplomacy.js'
import { readFileSync } from 'node:fs'
import { readPackage } from '../src/data/loaders/readPackage.js'
import { EngineClient } from '../src/client/engineClient.js'
import { acceptState } from '../src/client/negotiationScreen.js'
import { answeredThisTurn } from '../src/client/problems.js'
const rj = async p => JSON.parse(readFileSync(new URL('../' + p, import.meta.url)))

test('`negotiations` query: open sessions first (newest first), numbers rounded, the meter and the result kept', () => {
  const S = (id, state, extra = {}) => ({ id, a: 'A', b: 'B', state, terms: [], accepted: { a: false, b: false }, satisfaction: null, walkout: { a: -1.5, b: -1.5 }, meter: null, ...extra })
  const list = [S('ng2', 'withdrawn', { closedBy: 'A', mark: 1 }), S('ng3', 'open', { satisfaction: { a: 0.123, b: 1.987 }, meter: { other: 'B', satisfaction: 1.987, walkout: -1.5, accepted: false, stamp: 'live' } }), S('ng10', 'open'), S('ng1', 'concluded', { result: [{ term: 'nt1', installed: true }] })]
  const out = diplomacyReadouts.negotiations(null, { derive: { diplomacy: { negotiations: c => (c === 'A' ? list : []) } } }, { country: 'A' })
  assert.deepEqual(out.map(n => n.id), ['ng10', 'ng3', 'ng2', 'ng1']); const n3 = out.find(n => n.id === 'ng3')
  assert.deepEqual([n3.satisfaction, n3.meter.satisfaction, n3.meter.stamp], [{ a: 0.12, b: 1.99 }, 1.99, 'live']); assert.equal(out.find(n => n.id === 'ng1').result[0].installed, true)
  assert.deepEqual(diplomacyReadouts.negotiations(null, { derive: { diplomacy: { negotiations: () => [] } } }, { country: 'Z' }), [])
})

test('Accept in a row: only a table that can be signed, and an answer already sent is known', async () => {
  const c = new EngineClient(); await c.init(await readPackage(rj, 'scenarios/elental_balance'), await rj('data/ruleset.json')); const me = 'venz', it = 'morvane', D = c.state.diplomacy
  const n = D.negotiations.x1 = { id: 'x1', a: it, b: me, kind: 'treaty', state: 'open', opened: 0, terms: { a: [], b: [] }, accepted: { a: true, b: false }, walkout: { a: 0, b: 0 }, optIn: {} }, state = () => { c._view = null; return acceptState(c, { country: me, id: 'x1' }) }
  assert.deepEqual([state().ok, state().reason], [false, 'there is nothing on the table to sign'])
  n.terms.a.push({ id: 't1', by: it, spec: { kind: 'Cooperation', cooperation: ['Trade'], axes: [] }, turn: 0 }); assert.deepEqual([state().ok, state().reason], state().ok ? [true, null] : [false, 'your estates veto it'])
  assert.ok(!answeredThisTurn(c, me, n)); await c.submit({ actor: { kind: 'government', country: me }, type: 'sendTerms', params: { id: 'x1', sign: true } }); assert.ok(answeredThisTurn(c, me, n))
  n.accepted.b = true; assert.equal(state().reason, 'You have signed already'); n.state = 'withdrawn'; assert.equal(state().ok, false) })

test('a held button acts after its time, and not when it is let go before', async () => {
  const els = [], doc = globalThis.document; globalThis.document = { createTextNode: t => t, createElement: () => { const on = {}, cls = new Set(), e = { on, dataset: {}, style: { setProperty() {} }, isConnected: true, classList: { add: x => cls.add(x), remove: x => cls.delete(x), has: x => cls.has(x) }, setAttribute() {}, append() {}, addEventListener: (k, f) => { on[k] = f } }; els.push(e); return e } }
  try { const { holdButton } = await import('../src/ui/dom.js'), wait = ms => new Promise(r => setTimeout(r, ms)); let n = 0
    const b = holdButton('Accept', () => n++, { ms: 40 }); b.on.pointerdown({ button: 0 }); assert.ok(b.classList.has('holding')); await wait(10); b.on.pointerup(); await wait(60); assert.equal(n, 0); assert.ok(!b.classList.has('holding'))
    b.on.pointerdown({ button: 0 }); await wait(80); assert.equal(n, 1); await wait(60); b.on.pointerdown({ button: 0 }); await wait(60); assert.equal(n, 1, 'once')
    const k = holdButton('Accept', () => n++, { ms: 40 }); k.on.keydown({ key: 'Enter', preventDefault() {} }); await wait(80); assert.equal(n, 2)
    const gone = holdButton('Accept', () => n++, { ms: 20 }); gone.on.pointerdown({ button: 0 }); gone.isConnected = false; await wait(50); assert.equal(n, 2) } finally { globalThis.document = doc } })
