// client/localization.js — language files and the translation of what the screens show (ui__kb, Localization). Pure: no DOM.
// The code speaks English. A language file holds one line per English text, `<key>=<localization>`; the key is the English text itself.
export const ENGLISH = 'English'
export const languageFile = name => `localization/${name}.txt`
/** The name of a language as a file can bear it, or null: letters, digits, spaces, '-', '_' and '()' only. */
export const languageName = s => { const t = String(s ?? '').normalize('NFC').trim().replace(/ +/g, ' '); return /^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} _()-]{0,39}$/u.test(t) ? t : null }

// ---- The file: lines `key=text`, notes that start with '#'. In a key '=' is written '\=', a leading '#' '\#', a line break '\n', '\' '\\'
const escape = s => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n'), escapeKey = s => escape(s).replace(/=/g, '\\=').replace(/^#/, '\\#')
const unescape = s => s.replace(/\\([\\n=#])/g, (_, c) => (c === 'n' ? '\n' : c))
/** One line as {key, text}, or null for a note, an empty line or a line without '='. */
function readLine(line) {
  if (!line.trim() || line.startsWith('#')) return null
  const m = /^((?:\\.|[^\\=])+)=(.*)$/.exec(line); return m ? { key: unescape(m[1]).trim(), text: unescape(m[2]).trim() } : null }
const linesOf = text => String(text ?? '').replace(/^\uFEFF/, '').split(/\r?\n/)
/** Map key -> text. A text left empty counts as not localized. */
export function readLanguage(text) { const out = new Map(); for (const l of linesOf(text)) { const x = readLine(l); if (x) out.set(x.key, x.text || x.key) } return out }

const head = name => [`# ${name}: texts of the interface. One line per text: English text = text to show.`, '# Change only what stands after the first "=". {1}, {2} ... are values the game fills in: keep them, in any order.', '# Lines that start with "#" are notes; they tell which part of the game a text is from. Save the file as UTF-8.']
/**
 * The language file brought up to date with `sections` ([{section, keys}], see uiTexts.js). `old` = the file as it is, or null.
 * What is in the file stays as it is, notes and order included; new keys are added to their section with the English text.
 * A key the game no longer has goes, unless it is localized. Gives {text, total, added, removed, localized}.
 */
export function updateLanguage(old, sections, name) {
  const current = new Set(sections.flatMap(s => s.keys)), kept = [], had = new Set(); let removed = 0
  for (const line of old == null ? head(name) : linesOf(old)) { const x = readLine(line)
    if (!x) { kept.push(line); continue }
    const same = !x.text || x.text === x.key
    if (same && !current.has(x.key)) { removed++; continue }
    had.add(x.key); kept.push(same ? `${escapeKey(x.key)}=${escape(x.key)}` : line) }
  while (kept.length && !kept.at(-1).trim()) kept.pop()
  let added = 0; const fresh = new Map()
  for (const { section, keys } of sections) { const list = keys.filter(k => !had.has(k)); if (list.length) { fresh.set(`# ${section}`, list.map(k => `${escapeKey(k)}=${escape(k)}`)); added += list.length } }
  const out = []; let open = null; const close = () => { if (!open) return; let n = out.length; while (n && !out[n - 1].trim()) n--; out.splice(n, 0, ...fresh.get(open)); fresh.delete(open); open = null }
  for (const line of kept) { if (line.startsWith('# ') && (sections.some(s => `# ${s.section}` === line.trim()))) { close(); open = fresh.has(line.trim()) ? line.trim() : null } out.push(line) }
  close(); for (const [title, lines] of fresh) out.push('', title, ...lines)
  const text = out.join(/\r\n/.test(old ?? '') ? '\r\n' : '\n') + (/\r\n/.test(old ?? '') ? '\r\n' : '\n'), all = readLanguage(text)
  return { text, total: current.size, added, removed, localized: [...current].filter(k => all.get(k) !== k).length } }

// ---- Translating what is on the screen
const LETTER = /\p{L}/u, VALUE = /\{\d+\}/
/** An id and its plain words are one text: 'MarketAccess', 'market access'. */
const alike = s => s.replace(/_/g, ' ').replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2').toLowerCase()
const small = s => /^\p{Ll}/u.test(s)
/**
 * The values of a text that fits the pattern, or null. Where it fits in several ways ("Oath of loyalty of Venz" as '{1} of {2}'), the way with the most values that `known` knows;
 * else the shortest values, from left to right.
 */
function valuesIn(text, parts, known) {
  const first = parts[0], last = parts.at(-1); if (!text.startsWith(first) || !text.endsWith(last) || text.length < first.length + last.length) return null
  const end = text.length - last.length, inner = parts.slice(1, -1); let best = null, most = -1, tried = 0
  const go = (at, i, out) => { if (tried >= 12) return
    if (i === inner.length) { tried++; const all = [...out, text.slice(at, end)], n = tried === 1 && !inner.length ? 0 : all.filter(known).length; if (n > most) { most = n; best = all } return }
    for (let x = text.indexOf(inner[i], at); x >= 0 && x + inner[i].length <= end; x = text.indexOf(inner[i], x + 1)) go(x + inner[i].length, i + 1, [...out, text.slice(at, x)]) }
  go(first.length, 0, []); return best }
/** What parts a list or a remark from the rest: a text nobody knows as a whole is taken apart at the first of them it holds. The words among them are translated too. */
const PARTINGS = [/(\n)/, /(; )/, /( · )/, /( )(?=\()/, /(, )/, /(: )/, /( → )/, /( \/ )/, /(\|)/, /( or )/, /( and )/, /(=)/, /(")/, /(~)/], SENTENCE = /(?<=[.!?…]) +(?=[\p{Lu}\d])/u
/** Signs and figures around a text: '(…)', '12 …', '… 40%'. */
const EDGES = /^([^\p{L}{]*)([\s\S]*?)([^\p{L}]*)$/u
const letters = s => s.match(/\p{L}/gu)?.length ?? 0
/**
 * A function from an English text on the screen to the text of the language. It looks for the text itself; else for a pattern it fits, whose values are translated in turn;
 * else it takes the text apart: sentences, lists, words around a name. Of several ways it takes the one that leaves the fewest letters English. What the file does not know stays English.
 * `estates` = the ids of the Estates, found in names of groups like 'vantir peasants r1'.
 */
export function translator(language, estates = []) {
  const people = new Set(estates), loose = new Map(), patterns = [], done = new Map(), KEPT = 20000
  for (const [key, text] of language) { if (!VALUE.test(key)) { const a = alike(key); if (!loose.has(a) || text !== key) loose.set(a, { key, text }); continue }
    const parts = key.split(/\{\d+\}/), fixed = [...parts].sort((a, b) => b.length - a.length)[0]; if (LETTER.test(parts.join(''))) patterns.push({ parts, text, names: key.match(/\{\d+\}/g), fixed, size: parts.join('').length }) }
  patterns.sort((a, b) => b.size - a.size)                                    // the most telling pattern first
  /** The text as the file has it, or undefined. */
  const known = s => { if (!LETTER.test(s)) return s
    if (language.has(s)) return language.get(s)
    const like = loose.get(alike(s)); return !like ? undefined : like.text === like.key ? s : small(s) && !small(like.key) ? like.text.replace(/^./u, c => c.toLowerCase()) : like.text }
  const isKnown = s => known(s.trim()) !== undefined
  // Every step below gives {to: the text, lost: the letters nobody knew}.
  const best = ways => ways.filter(Boolean).reduce((a, b) => (a && a.lost <= b.lost ? a : b), null), same = s => ({ to: s, lost: letters(s) })
  const joined = list => ({ to: list.map(x => x.to).join(''), lost: list.reduce((n, x) => n + x.lost, 0) }), around = (before, x, after) => ({ to: before + x.to + after, lost: x.lost })
  /** The patterns that `s` fits. One that would swallow the end of a sentence or a line does not count. */
  const fits = (s, depth) => { const out = []; for (const p of patterns) { if (out.length >= 5) break; if (!s.includes(p.fixed)) continue; const values = valuesIn(s, p.parts, isKnown); if (!values || values.some(v => SENTENCE.test(v) || v.includes('\n'))) continue
    const got = values.map(v => part(v, depth + 1)), by = new Map(p.names.map((n, i) => [n, got[i].to])); out.push({ to: p.text.replace(/\{\d+\}/g, n => by.get(n) ?? n), lost: got.reduce((n, x) => n + x.lost, 0) }) } return out }
  /** The text as a whole, with or without the signs and figures around it; null when neither is in the file. */
  const whole = (s, depth) => { const [, before, middle, after] = EDGES.exec(s), ways = [['', s, ''], ['', before + middle, after], [before, middle + after, ''], [before, middle, after]].filter(([, x], i) => !i || x !== s)
    for (const [b, x, a] of ways) { const k = known(x); if (k !== undefined) return { to: b + k + a, lost: 0 } }
    return best(ways.flatMap(([b, x, a]) => fits(x, depth).map(f => around(b, f, a)))) }
  /** As many sentences at a time as the file knows together. */
  const sentences = (s, depth) => { const said = s.split(SENTENCE), out = []; if (said.length < 2) return null
    for (let i = 0; i < said.length;) { let n = said.length - i, t = null; for (; n > 1 && !t; n--) if (n < said.length) t = whole(said.slice(i, i + n).join(' '), depth)
      n = t ? n + 1 : 1; if (i) out.push({ to: ' ', lost: 0 }); out.push(t ?? part(said[i], depth + 1)); i += n }
    return joined(out) }
  const list = (s, depth) => { const sign = PARTINGS.find(x => x.test(s)); return sign ? joined(s.split(sign).map((x, i) => (i % 2 ? (LETTER.test(x) ? { to: ` ${known(x.trim()) ?? x.trim()} `, lost: 0 } : { to: x, lost: 0 }) : part(x, depth + 1)))) : null }
  /** A group of people (Nation, Estate, Region), or a known beginning and a name: 'refused by Venz'. */
  const named = (s, depth) => { const words = s.split(' '); if (words.length < 2 || words.length > 5) return null
    if (words.some(x => people.has(x))) return joined(words.flatMap((x, i) => [{ to: i ? ' ' : '', lost: 0 }, known(x) !== undefined ? { to: known(x), lost: 0 } : same(x)]))
    for (let n = words.length - 1; n > 0; n--) { const start = words.slice(0, n).join(' '); if (LETTER.test(start) && isKnown(start)) return around(`${known(start)} `, part(words.slice(n).join(' '), depth + 1), '') }
    return null }
  const look = (s, depth) => { const k = known(s); if (k !== undefined) return { to: k, lost: 0 }
    if (depth > 8) return same(s)
    const w = whole(s, depth); if (w?.lost === 0) return w
    return best([w, sentences(s, depth), list(s, depth)]) ?? named(s, depth) ?? same(s) }
  /** Blanks around a text are not part of it. */
  const part = (s, depth) => { const t = s.trim(); if (!t || !LETTER.test(t)) return { to: s, lost: 0 }
    let out = done.get(t); if (!out) { out = look(t, depth); if (done.size > KEPT) done.clear(); done.set(t, out) }
    return t === s ? out : around(s.slice(0, s.indexOf(t)), out, s.slice(s.indexOf(t) + t.length)) }
  return s => part(s, 0).to }
