// Debate Screen read side (ui__kb, Debate Screen): client/debateScreen.js on the demo package.
import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { EngineClient } from '../src/client/engineClient.js'
import { readPackage } from '../src/data/loaders/readPackage.js'
import { debateScreen, draftAnswer } from '../src/client/debateScreen.js'

test('an unknown Question has no screen; the draft is the last queued answer of this debate and Country', () => {
  const o = (id, key, country) => ({ id, type: 'proposeAnswer', actor: { country }, params: { questionKey: key } })
  assert.equal(draftAnswer([o('1', 'q', 'A'), o('2', 'q', 'B'), o('3', 'r', 'A'), o('4', 'q', 'A')], 'q', 'A').id, '4'); assert.equal(draftAnswer([], 'q', 'A'), null)
})

test('every live Question of the demo yields a screen with a header and a Why tree that adds up', async () => {
  const readJson = async p => JSON.parse(await fs.readFile(p, 'utf8')), c = new EngineClient()
  await c.init(await readPackage(readJson, 'scenarios/demo'), await readJson('data/ruleset.json'))
  for (let i = 0; i < 3; i++) await c.endTurn()
  for (const q of c.viewCtx().derive.polity.factionQuestions()) { const d = debateScreen(c, { key: q.key, country: q.country })
    assert.equal(d.header.key, q.key); assert.equal(d.why.reduce((s, r) => s + r.cells.length, 0), q.cells.length); assert.equal(d.vote, null) }
  assert.equal(debateScreen(c, { key: 'none', country: 'A' }), null)
})
