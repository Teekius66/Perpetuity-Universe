// Target groups in Apparatus (ui__kb, Allocation Dial) and the tax income of each cell (ui__kb, Estates).
import test from 'node:test'
import assert from 'node:assert/strict'
import { targetScope, pickOf, targetLabel, standing } from '../src/client/measureEdit.js'
import { resolveAllocation, grantFor } from '../src/kernel/allocation.js'
import { cellsCovered } from '../src/kernel/scope.js'
import { EngineClient } from '../src/client/engineClient.js'
import fs from 'node:fs/promises'
import { readPackage } from '../src/data/loaders/readPackage.js'
globalThis.location ??= { search: '' }
const { FORMS } = await import('../src/ui/forms.js')

const cells = ['A|peasants|r1', 'A|nobles|r1', 'A|peasants|r2', 'B|peasants|r2', 'B|nobles|r3', 'B|peasants|r3', 'B|a+b|r3'].map(key => { const [nation, estate, region] = key.split('|'); return { key, nation, estate, region, population: 10 } })
const pick = (o = {}) => ({ nation: new Set(o.nation), estate: new Set(o.estate), region: new Set(o.region), cell: new Set(o.cell) })

test('single cells can be ticked next to the other filters', () => {
  assert.deepEqual(targetScope(cells, pick({ cell: ['A|nobles|r1'] })).scope, { kind: 'cell', nation: 'A', estate: 'nobles', region: 'r1' })
  assert.deepEqual(targetScope(cells, pick({ cell: ['A|nobles|r1', 'B|nobles|r3'] })).scope, { kind: 'group', cells: ['A|nobles|r1', 'B|nobles|r3'] })
  assert.deepEqual(targetScope(cells, pick({ nation: ['A'], cell: ['A|nobles|r1', 'B|nobles|r3'] })).list.map(c => c.key), ['A|nobles|r1'], 'both filters hold')
  assert.equal(targetScope(cells, pick({ cell: ['B|a+b|r3'] })).scope.kind, 'group', 'a merged estate has no cell scope of its own')
})
test('several groups get a dial entry, are named in words and open again with the same ticks', () => {
  const p = pick({ region: ['r1', 'r2'], estate: ['peasants'] }), { scope } = targetScope(cells, p), again = pickOf(scope, cells)
  assert.equal(scope.kind, 'group'); assert.deepEqual([[...again.pick.estate], [...again.pick.region]], [['peasants'], ['r1', 'r2']])
  assert.equal(targetLabel(scope, cells), 'peasants · Regions r1, r2'); assert.equal(targetLabel({ kind: 'empire' }, cells), 'Empire')
  assert.equal(targetLabel({ kind: 'group', cells: ['A|nobles|r1', 'B|nobles|r3', 'A|peasants|r2'] }, cells), '3 chosen cells')
  const r = resolveAllocation({ entries: [{ target: scope, floor: 2, priority: 1, surplusWeight: 1 }] }, 12, { cellKeys: () => cells.map(c => c.key) })
  assert.equal(grantFor(r, 'A|peasants|r1'), 4); assert.equal(grantFor(r, 'B|nobles|r3'), 0)
})
test('ticks stay a filter: a cell that appears later is covered too', () => {
  const p = pick({ region: ['r1', 'r2'] }), s = standing(targetScope(cells, p).scope, p), keys = [...cells.map(c => c.key), 'C|nobles|r1']
  assert.deepEqual(cellsCovered(s, { cellKeys: () => keys }), ['A|peasants|r1', 'A|nobles|r1', 'A|peasants|r2', 'B|peasants|r2', 'C|nobles|r1'])
  assert.equal(targetLabel(s, cells), 'Regions r1, r2'); assert.deepEqual([...pickOf(s, cells).pick.region], ['r1', 'r2'])
  const one = pick({ cell: ['A|nobles|r1', 'B|nobles|r3'] }); assert.equal(standing(targetScope(cells, one).scope, one).by, undefined)
})
test('editing a dial entry replaces it and leaves the others', () => {
  const E = (region, floor) => ({ target: { kind: 'region', region }, floor, priority: 1, surplusWeight: 1 }), dial = { entries: [E('r1', 1), E('r2', 2)] }, scope = { kind: 'region', region: 'r3' }
  const v = { edit: 0, floor: 5, priority: 2, surplusWeight: 0 }, o = { scope, gov: { controlDial: dial, observationDial: dial } }, made = { target: scope, floor: 5, priority: 2, surplusWeight: 0 }
  assert.deepEqual(FORMS.setControlAllocation.build(v, o).params.entries, [made, dial.entries[1]])
  assert.deepEqual(FORMS.setObservationAllocation.build(v, o).params.entries, [dial.entries[1], made])
  assert.equal(FORMS.setControlAllocation.fields(o, v).some(f => f.name === 'mode'), false)
})
test('Estates list the taxes collected from each cell, sales and wealth together', async () => {
  const readJson = async p => JSON.parse(await fs.readFile(p, 'utf8')), c = new EngineClient(); await c.init(await readPackage(readJson, 'scenarios/demo'), await readJson('data/ruleset.json'))
  const rows = () => c.query('estates', { country: c.state.player })
  assert.ok((await rows()).every(r => r.tax === null), 'nothing is known before the first turn')
  await c.endTurn(); const list = await rows(), book = c.state.economy.lastIncome; let total = 0
  for (const r of list) { if (!r.tax) continue; assert.equal(r.tax.paid, book[r.key].tax.paid); assert.ok(Math.abs(r.tax.market + r.tax.wealth - r.tax.paid) < 1e-6); assert.ok(Math.abs(r.tax.paid + r.tax.lost - book[r.key].tax.due) < 1e-6 && Math.abs(r.tax.weak + r.tax.refused + r.tax.cash - r.tax.lost) < 1e-6); total += r.tax.paid }
  assert.ok(total > 0)
})
