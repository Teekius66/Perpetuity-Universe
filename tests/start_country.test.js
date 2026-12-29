// The Country named in the link (ui__kb, TopBar): client/startCountry.js.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { countryAsked } from '../src/client/startCountry.js'
import { EngineClient } from '../src/client/engineClient.js'
import { readPackage } from '../src/data/loaders/readPackage.js'
const readJson = async p => JSON.parse(await fs.readFile(p, 'utf8'))

test('a Country is found by id or name, whatever the capitals; anything else is none', () => {
  const C = { venz: { name: 'Venz' }, k2: { name: 'Kerinian Khanate' }, observer: { name: 'observer' } }
  assert.equal(countryAsked(C, 'Venz'), 'venz'); assert.equal(countryAsked(C, ' kerinian KHANATE '), 'k2'); assert.equal(countryAsked(C, 'K2'), 'k2'); assert.equal(countryAsked(C, 'Observer'), 'observer')
  for (const none of [null, undefined, '', 'Atlantis', 'toString']) assert.equal(countryAsked(C, none), null)
})
test('in every scenario each Country can be started with', async () => {
  for (const s of ['demo', 'alpha', 'elental', 'elental_balance']) { const { countries } = await readJson(`scenarios/${s}/countries.json`)
    for (const [id, c] of Object.entries(countries)) { assert.equal(countryAsked(countries, id), id); assert.equal(countryAsked(countries, c.name), id) } }
})
test('the Country of the link is the player\'s from the first turn, the scenario\'s own goes to the AI', async () => {
  const pkg = await readPackage(readJson, 'scenarios/elental_balance'), c = new EngineClient(); await c.init(pkg, await readJson('data/ruleset.json'))
  const id = countryAsked(pkg.countries.countries, 'Alatyr'); assert.equal((await c.switchPlayer(id)).ok, true); await c.endTurn()
  assert.equal(c.state.player, 'alatyr'); assert.equal(c.state.countries.alatyr.isPlayer, true); assert.equal(c.state.countries.venz.isPlayer, false)
})
