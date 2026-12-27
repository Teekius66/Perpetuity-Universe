// The `negotiations` query (client/readoutsDiplomacy.js) with a fake ctx. The screens are in tests/diplomacy_screens.test.js.
import test from 'node:test'
import assert from 'node:assert/strict'
import { diplomacyReadouts } from '../src/client/readoutsDiplomacy.js'

test('`negotiations` query: open sessions first (newest first), numbers rounded, the meter and the result kept', () => {
  const S = (id, state, extra = {}) => ({ id, a: 'A', b: 'B', state, terms: [], accepted: { a: false, b: false }, satisfaction: null, walkout: { a: -1.5, b: -1.5 }, meter: null, ...extra })
  const list = [S('ng2', 'withdrawn', { closedBy: 'A', mark: 1 }), S('ng3', 'open', { satisfaction: { a: 0.123, b: 1.987 }, meter: { other: 'B', satisfaction: 1.987, walkout: -1.5, accepted: false, stamp: 'live' } }), S('ng10', 'open'), S('ng1', 'concluded', { result: [{ term: 'nt1', installed: true }] })]
  const out = diplomacyReadouts.negotiations(null, { derive: { diplomacy: { negotiations: c => (c === 'A' ? list : []) } } }, { country: 'A' })
  assert.deepEqual(out.map(n => n.id), ['ng10', 'ng3', 'ng2', 'ng1']); const n3 = out.find(n => n.id === 'ng3')
  assert.deepEqual([n3.satisfaction, n3.meter.satisfaction, n3.meter.stamp], [{ a: 0.12, b: 1.99 }, 1.99, 'live']); assert.equal(out.find(n => n.id === 'ng1').result[0].installed, true)
  assert.deepEqual(diplomacyReadouts.negotiations(null, { derive: { diplomacy: { negotiations: () => [] } } }, { country: 'Z' }), [])
})
