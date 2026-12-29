// Base values by tier (economics kb, Prices, designer 2026-12-29).
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
const { goods } = JSON.parse(await fs.readFile('data/ruleset.json', 'utf8'))
/** Value of the raw goods in one unit, the dearest where a recipe takes one of several. */
const raw = g => (goods[g].recipe ? goods[g].recipe.inputs.reduce((s, i) => s + i.qty * Math.max(...i.any.map(raw)), 0) / goods[g].recipe.outQty : goods[g].baseValue)

test('semi-processed goods are worth 5 times the raw goods in them, light and heavy ones 10 times', () => {
  let seen = 0
  for (const [g, d] of Object.entries(goods)) { if (!d.recipe || ['Refined Precious Metals', 'Draft Animals'].includes(g)) continue; seen++
    assert.ok(Math.abs(d.baseValue / raw(g) - (d.tier === 'semi' ? 5 : 10)) < 1e-9, `${g}: ${d.baseValue} from ${raw(g)}`) }
  assert.ok(seen > 20); assert.equal(goods['Refined Precious Metals'].baseValue, 1); assert.equal(goods['Draft Animals'].baseValue, 10 * goods.Livestock.baseValue)
})
test('no choice of input makes the work a loss', () => {
  for (const [g, d] of Object.entries(goods)) if (d.recipe && g !== 'Refined Precious Metals') assert.ok(d.baseValue * d.recipe.outQty >= d.recipe.inputs.reduce((s, i) => s + i.qty * Math.max(...i.any.map(x => goods[x].baseValue)), 0), g)
})
