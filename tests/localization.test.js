// Localization (ui__kb): the texts found in the code, the language file, and the translation of what the screens show.
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { textsOf, textsOfPage, importsOf, gatherTexts, namesOf, SCENARIOS } from '../src/client/uiTexts.js'
import { languageName, readLanguage, updateLanguage, translator } from '../src/client/localization.js'
const file = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8')

test('texts are told from ids by the place they stand in', () => {
  const src = `import { h } from './dom.js' // 'a remark' is no text
    const NAMES = { war: 'taxes' }, re = /'not a string/g
    if (kind === 'secret') h('p', { class: 'muted small', title: 'A hint' }, 'word', x ? \`\${n} men at \${place}\${more}\` : 'none', ' · ', q('estates'))
    const row = { label: 'Largest army', id: 'maxMen', doc: 'It\\'s "big"' }; $('status').textContent = 'saved as ' + name`
  assert.deepEqual(textsOf(src).sort(), ['war', 'taxes', 'A hint', 'word', '{1} men at {2}', 'none', 'Largest army', 'It\'s "big"', 'saved as {1}'].sort())
  assert.deepEqual(importsOf(src), ['./dom.js'])
  assert.deepEqual(textsOfPage('<head><title>x</title></head><body><button title="Go on">End <b>Turn</b></button><script>let a = "no"</script></body>'), ['End', 'Turn', 'Go on']) })

test('the list of the whole interface: every text once, patterns instead of values, reasons from the rules', async () => {
  const sections = await gatherTexts(async p => file(p), { ruleset: JSON.parse(file('data/ruleset.json')), names: { estates: ['peasants'] } }), keys = sections.flatMap(s => s.keys), all = new Set(keys)
  assert.equal(all.size, keys.length)
  for (const k of ['End Turn', 'Generate localization', 'Economy', 'Battle at {1}: {2} won against {3}', 'Not possible: {1} ({2})', 'Messages:', 'Military levy', 'Preserved Food', 'peasants', 'not your army']) assert.ok(all.has(k), k)
  for (const k of ['muted', 'warn', 'setTaxLaw', 'vantiria', 'Orders (0)']) assert.ok(!all.has(k), k) })

test('names are listed too: Countries, Nations and Regions of every scenario, and the words of the data', async () => {
  const root = new URL('../scenarios/', import.meta.url); assert.deepEqual([...SCENARIOS].sort(), readdirSync(root).filter(d => existsSync(new URL(`${d}/countries.json`, root))).sort(), 'every scenario is read')
  const names = namesOf(SCENARIOS.map(s => Object.fromEntries(['manifest', 'countries', 'nations', 'polity'].map(d => [d, JSON.parse(file(`scenarios/${s}/${d}.json`))]))), ['r120'])
  for (const [k, list] of Object.entries({ Countries: ['Empire of Vantiria', 'vantiria', 'Venz'], Nations: ['Vantirians', 'dorn', 'Venzs'], Regions: ['r1', 'r120'], scenarios: ['Elental: Balance of power'] })) for (const x of list) assert.ok(names[k].includes(x), x)
  assert.ok(!names.Countries.includes('venz'), 'an id that is the name in small letters is the same text'); assert.ok(!names.Regions.includes('r121'))
  const all = new Set((await gatherTexts(async p => file(p), { names })).flatMap(s => s.keys)); for (const k of ['Venz', 'r7', 'Settled', 'coastal', 'river adjacent', 'true', 'armyId']) assert.ok(all.has(k), k)
  const t = translator(new Map([['Venzs', 'Венцы'], ['peasants', 'сяляне'], ['r7', 'Палессе'], ['Veto.market', 'Вета'], ['weak', 'слабае'], ['Assembly of {1}', 'Сход: {1}']]), ['peasants'])
  assert.equal(t('venzs peasants r7'), 'венцы сяляне Палессе'); assert.equal(t('venzs|peasants|r7'), 'венцы|сяляне|Палессе'); assert.equal(t('Assembly of r7'), 'Сход: Палессе'); assert.equal(t('Veto.market="weak"'), 'Вета="слабае"') })

test('a language file is made, read back and brought up to date without losing anything', () => {
  const tricky = ['a = b', '# note', 'two\nlines', 'back\\slash', '{1} of {2}'], first = updateLanguage(null, [{ section: 'one', keys: tricky }], 'Test')
  assert.equal(first.added, 5); assert.deepEqual([...readLanguage(first.text)], tricky.map(k => [k, k]), 'texts not localized yet hold the English one')
  const edited = '\uFEFF' + first.text.replace('a \\= b=a = b', '# mine\r\na \\= b=x = y').replace(/\r?\n/g, '\r\n')
  const next = updateLanguage(edited, [{ section: 'one', keys: ['a = b', 'new'] }, { section: 'two', keys: ['other'] }], 'Test'), map = readLanguage(next.text)
  assert.deepEqual([...map], [['a = b', 'x = y'], ['new', 'new'], ['other', 'other']]); assert.deepEqual([next.added, next.removed, next.localized, next.total], [2, 4, 1, 3])
  assert.ok(next.text.includes('# mine\r\n')); assert.ok(!/[^\r]\n/.test(next.text), 'line ends stay as they were')
  assert.equal(updateLanguage(next.text, [{ section: 'one', keys: ['a = b', 'new'] }, { section: 'two', keys: ['other'] }], 'Test').text, next.text, 'a second time changes nothing')
  assert.equal(readLanguage(updateLanguage(next.text, [], 'Test').text).get('a = b'), 'x = y', 'a localized text stays even when the game lost it')
  assert.equal(readLanguage('Close=').get('Close'), 'Close') })

test('what the screens show is translated: whole texts, patterns, values in them, lists, sentences', () => {
  const t = translator(new Map(Object.entries({ 'Battle at {1}: {2} won': '{2} gana en {1}', 'Oath of loyalty': 'Juramento', '{1} of {2}': '{1} de {2}', 'Grain': 'Grano', 'and': 'y', 'Close': 'Cerrar', 'MarketAccess': 'Mercado', 'It costs {1}.': 'Cuesta {1}.', 'Nobody refuses.': 'Nadie se niega.', 'peasants': 'campesinos', 'refused by': 'rechazado por', 'Done: {1}': 'Hecho: {1}' })), ['peasants'])
  assert.equal(t('Battle at p:1,2: Venz won'), 'Venz gana en p:1,2'); assert.equal(t(' Close '), ' Cerrar '); assert.equal(t('close'), 'cerrar'); assert.equal(t('market access'), 'mercado')
  assert.equal(t('Oath of loyalty of Venz'), 'Juramento de Venz'); assert.equal(t('Grain 40%, Wool 3 and Grain'), 'Grano 40%, Wool 3 y Grano'); assert.equal(t('It costs 5. Nobody refuses.'), 'Cuesta 5. Nadie se niega.')
  assert.equal(t('vantir peasants r1'), 'vantir campesinos r1'); assert.equal(t('refused by Venz'), 'rechazado por Venz'); assert.equal(t('Done: Grain'), 'Hecho: Grano'); assert.equal(t('12 / 40%'), '12 / 40%'); assert.equal(t('Unknown words here'), 'Unknown words here') })

test('the name of a language is a safe file name', () => {
  assert.equal(languageName('  Português  (Brasil) '), 'Português (Brasil)'); assert.equal(languageName('Українська'), 'Українська')
  for (const bad of ['', '../x', 'a/b', 'a.txt', '-x', 'x'.repeat(41)]) assert.equal(languageName(bad), null) })
