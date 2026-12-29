// ui/language.js — the language of the interface (ui__kb, Localization): the selector in the top bar, "Generate localization", and the translation of the page.
// The screens are written in English and never ask for a language. Whatever they put on the page is translated right after, before it is painted.
import { ENGLISH, languageFile, languageName, readLanguage, translator, updateLanguage } from '../client/localization.js'
import { cutIdeals, gatherTexts, namesOf, SCENARIOS, TEXT_ATTRIBUTES } from '../client/uiTexts.js'
import { PORTRAIT_AXES } from '../client/readouts.js'
import { RITUALS } from '../modules/economics/ritual.js'
import { h } from './dom.js'
const $ = id => document.getElementById(id), KEPT = 'elental.language'
/** The Estates the scenarios know; those of the open scenario are added. */
const ESTATES = ['burghers', 'clergy', 'nobility', 'overlords', 'peasants', 'slaves']

// ---- The page
/** What is never translated: raw data, what the player types, names of languages. */
const LEFT = 'pre, textarea, script, style, [translate=no]'
const shown = new WeakMap()                              // text node, or element -> attribute -> {from, to}: the English behind a translation
let translate = null
const turn = (now, was) => { if (was && now === was.to) return was; return { from: now, to: translate(now) } }
function doText(node) {
  const x = turn(node.data, shown.get(node)); shown.set(node, x); if (x.to === node.data) return
  const box = node.parentNode; if (box?.nodeName === 'OPTION' && !box.hasAttribute('value')) box.setAttribute('value', box.value)      // the choice stays the English one
  node.data = x.to }
function doAttribute(el, name) { const now = el.getAttribute(name); if (now == null) return
  const all = shown.get(el) ?? {}, x = turn(now, all[name]); all[name] = x; shown.set(el, all); if (x.to !== now) el.setAttribute(name, x.to) }
function walk(root, text, attribute) {
  if (root.nodeType === 3) return root.parentElement?.closest(LEFT) ? undefined : text(root)
  if (root.nodeType !== 1 || root.closest(LEFT)) return
  const it = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, n => (n.nodeType === 1 && n.matches(LEFT) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT))
  for (let n = root; n; n = it.nextNode()) if (n.nodeType === 3) text(n); else for (const a of TEXT_ATTRIBUTES) if (n.hasAttribute(a)) attribute(n, a) }
const watch = typeof MutationObserver === 'function' ? new MutationObserver(list => { for (const m of list)
  if (m.type === 'childList') m.addedNodes.forEach(n => { if (n.isConnected) walk(n, doText, doAttribute) })
  else if (m.target.isConnected && !(m.target.parentElement ?? m.target).closest(LEFT)) { if (m.type === 'attributes') doAttribute(m.target, m.attributeName); else doText(m.target) } }) : null
/** Shows the page in the language of `map` (key -> text); null = English, which costs nothing: nothing is watched. */
function show(map, estates) {
  watch.disconnect()
  if (translate) walk(document.body, n => { const x = shown.get(n); if (x && n.data === x.to) n.data = x.from; shown.delete(n) }, (el, a) => { const x = shown.get(el)?.[a]; if (x) { if (el.getAttribute(a) === x.to) el.setAttribute(a, x.from); delete shown.get(el)[a] } })
  translate = map && translator(map, estates); if (!translate) return
  walk(document.body, doText, doAttribute)
  watch.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: TEXT_ATTRIBUTES }) }

// ---- Files
const readText = async path => { const r = await fetch(encodeURI(path), { cache: 'no-store' }); if (r.status === 404) return null; if (!r.ok) throw new Error(`${path}: ${r.status}`); return r.text() }
/** The languages there are files for: read off the folder, or off languages.json where the server shows no folders. */
async function languages() {
  const names = html => [...(html ?? '').matchAll(/href="([^"?#]+)\.txt"/g)].map(m => decodeURIComponent(m[1]).split('/').pop()).filter(languageName)
  let list = names(await readText('localization/').catch(() => null))
  if (!list.length) list = await readText('localization/languages.json').then(t => (t ? JSON.parse(t) : [])).catch(() => [])
  return [...new Set(list)].filter(n => n !== ENGLISH).sort((a, b) => a.localeCompare(b)) }
/** The names in every scenario; one that is not there is passed over. */
const scenarios = async () => (await Promise.all(SCENARIOS.map(async s => { const docs = await Promise.all(['manifest', 'countries', 'nations', 'polity'].map(async d => [d, await readText(`scenarios/${s}/${d}.json`)])); return docs.every(([, t]) => t != null) ? Object.fromEntries(docs.map(([d, t]) => [d, JSON.parse(t)])) : null }))).filter(Boolean)
/** Puts the file into the game's folder; false when the server cannot write (only serve.py can). */
const save = async (name, text) => { try { return (await fetch(encodeURI(languageFile(name)), { method: 'PUT', body: text })).ok } catch { return false } }
function download(name, text) { const a = h('a', { href: URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' })), download: `${name}.txt` }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 10000) }

// ---- The top bar
/** `app.ui.language` = the language chosen. `draw` is called when Debug is switched. */
export async function startLanguage(app) {
  const say = text => { $('status').textContent = text }
  let list = await languages()
  const estates = () => [...new Set([...ESTATES, ...Object.values(app.client.state.polity.cells).map(c => c.estate)])].sort()
  const same = (a, b) => a.toLowerCase() === b.toLowerCase(), remember = name => { try { localStorage.setItem(KEPT, name) } catch { /* not kept */ } }
  /** Turns to a language. One without a file shows English, and can be generated. */
  const choose = async name => { const file = name === ENGLISH ? null : await readText(languageFile(name)); app.ui.language = name; remember(name); show(file == null ? null : readLanguage(file), estates()); draw(); return file != null || name === ENGLISH }
  const pick = async typed => { const name = languageName(typed), known = name && [ENGLISH, ...list].find(n => same(n, name))
    if (!name) { say('A language name has letters, digits, spaces and hyphens only'); return draw() }
    try { say(await choose(known ?? name) ? '' : 'There is no file for this language yet: press Generate localization') } catch (e) { say(`The language file cannot be read: ${e.message}`); draw() } }
  function draw() {
    const now = app.ui.language, all = [ENGLISH, ...new Set([...list, ...(now === ENGLISH ? [] : [now])])], options = all.map(n => h('option', { value: n, selected: n === now }, n))
    $('language-box').replaceChildren(...(app.ui.debug
      // with Debug: a field to type into; it empties when entered, so that the whole list is offered
      ? [h('input', { id: 'language', list: 'languages', value: now, autocomplete: 'off', size: 12, onfocus: e => { e.target.value = '' }, onblur: e => { if (!e.target.value.trim()) e.target.value = app.ui.language }, onchange: e => { if (e.target.value.trim()) pick(e.target.value) } }), h('datalist', { id: 'languages' }, options)]
      : [h('select', { id: 'language', onchange: e => pick(e.target.value) }, options)]))
    const b = $('generate-localization'); b.hidden = !app.ui.debug; b.disabled = now === ENGLISH
    b.title = now === ENGLISH ? 'Choose or type a language first: English needs no file' : 'Creates the file of this language, or adds the texts it lacks. What is localized already stays.' }
  $('generate-localization').onclick = async () => { const name = app.ui.language, b = $('generate-localization'); b.disabled = true; say('Collecting the texts of the interface…')
    try {
      const names = { estates: estates(), ideals: PORTRAIT_AXES, 'short names of ideals': cutIdeals(PORTRAIT_AXES), ...namesOf([app.pkg, ...await scenarios()], Object.values(app.client.state.world.regionSnapshot?.assignment ?? {})), rituals: Object.keys(RITUALS), 'words of the rules': ['routine', 'consulted', 'debated', 'ignored', 'hard', 'soft'] }, sections = await gatherTexts(async path => { const t = await readText(path); if (t == null) throw new Error(`${path}: 404`); return t }, { ruleset: app.client.ruleset, names })
      const r = updateLanguage(await readText(languageFile(name)), sections, name), saved = await save(name, r.text)
      if (!saved) download(name, r.text)
      if (!list.some(n => same(n, name))) list = [...list, name]
      if (app.ui.language === name) show(readLanguage(r.text), estates())
      const count = `${r.total} texts, ${r.added} new, ${r.localized} localized`
      say(saved ? `Saved ${languageFile(name)}: ${count}` : `Downloaded ${name}.txt: ${count}. Put it into the folder "localization" of the game (npm run serve saves it there by itself)`)
    } catch (e) { say(`The language file was not made: ${e.message}`); console.error(e) } finally { draw() } }
  app.ui.language = ENGLISH; draw()
  let kept = null; try { kept = localStorage.getItem(KEPT) } catch { /* not kept */ }
  if (kept && list.includes(kept)) await choose(kept).catch(e => say(`The language file cannot be read: ${e.message}`))
  return draw }
