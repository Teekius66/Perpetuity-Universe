// client/uiTexts.js — finds the texts of the interface in the game's own source files (ui__kb, Localization): the list "Generate localization" writes to a language file. Pure: no DOM; the caller reads the files.
// A text with values in it, `Battle at ${x}: ${y} won`, becomes one pattern: 'Battle at {1}: {2} won'. No list of texts is kept anywhere, so a new screen is in the list as soon as it is in the code.

// ---- Reading JavaScript: strings, templates and what stands around them
const WORD = /[A-Za-z_$][\w$]*/y, NUMBER = /\d[\w.]*/y, BEFORE_REGEX = new Set(['return', 'typeof', 'case', 'in', 'of', 'delete', 'void', 'throw', 'new', 'else', 'do', 'await'])
const ESCAPE = { n: '\n', t: '\t', r: '\r', b: '\b', f: '\f', v: '\v', 0: '\0' }
/** Tokens of `src` from `at` up to its end, or to the brace that closes a `${`. Token: {t: 'word'|'num'|'str'|'tpl'|'regex'|'op', v, exprs?}. */
export function tokens(src, at = 0, inTemplate = false) {
  const out = []; let i = at, depth = 0
  const push = (t, v, more) => out.push({ t, v, ...more })
  const escape = () => { const c = src[++i]; i++                                    // at a backslash: the character it stands for
    if (c === 'u') { const m = src[i] === '{' ? /\{([\da-f]+)\}/iy : /([\da-f]{4})/iy; m.lastIndex = i; const x = m.exec(src); i = m.lastIndex; return String.fromCodePoint(parseInt(x[1], 16)) }
    if (c === 'x') { i += 2; return String.fromCharCode(parseInt(src.slice(i - 2, i), 16)) }
    if (c === '\r' && src[i] === '\n') i++
    return c === '\n' || c === '\r' ? '' : ESCAPE[c] ?? c }
  while (i < src.length) { const c = src[i]
    if (/\s/.test(c)) { i++; continue }
    if (c === '/' && src[i + 1] === '/') { const e = src.indexOf('\n', i); i = e < 0 ? src.length : e; continue }
    if (c === '/' && src[i + 1] === '*') { const e = src.indexOf('*/', i + 2); i = e < 0 ? src.length : e + 2; continue }
    if (c === "'" || c === '"') { let s = ''; i++; while (i < src.length && src[i] !== c) s += src[i] === '\\' ? escape() : src[i++]; i++; push('str', s); continue }
    if (c === '`') { const parts = [''], exprs = []; i++
      while (i < src.length && src[i] !== '`') {
        if (src[i] === '$' && src[i + 1] === '{') { const inner = tokens(src, i + 2, true); exprs.push(inner.list); parts.push(''); i = inner.end; continue }
        parts[parts.length - 1] += src[i] === '\\' ? escape() : src[i++] }
      i++; push('tpl', parts, { exprs }); continue }
    if (c === '/') { const p = out.at(-1), value = p && (p.t === 'num' || p.t === 'str' || p.t === 'tpl' || p.t === 'regex' || (p.t === 'word' && !BEFORE_REGEX.has(p.v)) || [')', ']', '}'].includes(p.v))
      if (!value) { let set = false, j = i + 1; while (j < src.length && (set || src[j] !== '/')) { if (src[j] === '\\') j++; else if (src[j] === '[') set = true; else if (src[j] === ']') set = false; j++ }
        j++; while (/[a-z]/.test(src[j] ?? '')) j++
        push('regex', src.slice(i, j)); i = j; continue } }
    WORD.lastIndex = i; let m = WORD.exec(src); if (m) { push('word', m[0]); i = WORD.lastIndex; continue }
    NUMBER.lastIndex = i; m = NUMBER.exec(src); if (m) { push('num', m[0]); i = NUMBER.lastIndex; continue }
    if (inTemplate && c === '}' && !depth) return { list: out, end: i + 1 }
    if (c === '{') depth++; else if (c === '}') depth--
    const op = ['...', '===', '!==', '=>', '==', '!=', '&&', '||', '??', '?.', '++', '--', '+=', '-='].find(o => src.startsWith(o, i)) ?? c
    push('op', op === '?.' && /\d/.test(src[i + 2] ?? '') ? '?' : op); i += out.at(-1).v.length }
  return inTemplate ? { list: out, end: i } : out }

// ---- Telling a text from an id: by the place a string stands in
/** What a place says about the strings in it: YES = shown on the screen; NO = never shown; LIST = a table of names, where one small word is a name too; NAMED = an id, which may be a title at the same time; null = not known, so the string itself has to look like a text. */
const YES = 'yes', NO = 'no', LIST = 'list', NAMED = 'named'
/** Functions whose strings are ids or patterns, and functions that show what they are given (from that argument on). */
const HIDDEN = new Set(['q', 'query', '$', 'querySelector', 'querySelectorAll', 'closest', 'getElementById', 'includes', 'indexOf', 'has', 'get', 'startsWith', 'endsWith', 'split', 'replace', 'replaceAll', 'addEventListener', 'removeEventListener', 'dispatchEvent', 'Event', 'CustomEvent', 'toggle', 'getAttribute', 'setAttribute', 'removeAttribute', 'matches', 'localeCompare', 'toLocaleString', 'padStart', 'padEnd', 'URL', 'Set', 'Map', 'fetch', 'Error', 'warn', 'RegExp', 'getContext', 'createElement', 'createElementNS', 'getItem', 'setItem', 'removeItem', 'setProperty', 'getData', 'setData', 'open', 'require', 'log', 'postMessage', 'hue', 'stream', 'hash'])
const SHOWS = { join: 0, sel: 1, opt: 1, opts: 0, form: 1, h: 2, svg: 2, badge: 0, card: 0, button: 0, bar: 9, tick: 0, fold: 0 }
/** Fields of objects: those that hold a text, those that never do, and the attributes of an element that are read by the player. */
const TEXT_FIELD = new Set(['title', 'label', 'l', 'doc', 'text', 'help', 'missing', 'note', 'hint', 'empty', 'error', 'blank', 'lo', 'hi', 'reason']), ID_FIELD = new Set(['class', 'id', 'type', 'kind', 'style', 'v', 'key', 'tone', 'color', 'ws', 'tab', 'sub', 'screen', 'action', 'domain', 'place', 'pool', 'default', 'axis', 'sortKey', 'mode'])
export const TEXT_ATTRIBUTES = ['title', 'placeholder', 'aria-label', 'label', 'alt']
const EQUALS = new Set(['===', '!==', '==', '!=']), OBJECT_AFTER = new Set(['(', '[', ',', '=', ':', '?', '&&', '||', '??', '...', 'return', '{']), NO_CALL = new Set(['if', 'for', 'while', 'switch', 'return', 'catch', 'typeof', 'await', 'in', 'of', 'new', 'case', 'else', 'throw'])
/** Small words that name a colour of a mark or an event, not a text. */
const STYLE = new Set(['muted', 'bad', 'warn', 'accent', 'primary', 'sel', 'click', 'readonly', 'readwrite', 'modal', 'pointerup', 'pointerdown', 'pointermove', 'pointercancel', 'function', 'object', 'string', 'number', 'undefined', 'true', 'false'])
const LETTERS = /\p{L}{2}/u, bare = s => s.replace(/\{\d+\}/g, ' ')
const looksCode = s => /\[[\w-]+=/.test(s) || /^[\w$-]*[:#./|=<][^\s]*$/.test(s) || /^[a-z]+([A-Z_-][\w-]*)+$/.test(s) || /^\w+_\w+$/.test(s) || /^#?[\da-f]{3,8}$/i.test(s) && /\d/.test(s) || /^[.#[]\S/.test(s) || /^(rgb|hsl)a?\(/.test(s) || /\b\d*(px|fr)\b|var\(--/.test(s)
/** Whether a string (or pattern) in a place of this sort is a text for the player. */
function isText(s, place) {
  const t = s.trim(), w = bare(t).trim(); if (place === NO || STYLE.has(t) || !LETTERS.test(w)) return false
  if (place === YES) return !/^[a-z]+([A-Z]\w*)+$/.test(t) && !/^\S+:\S+$/.test(t)
  if (place === NAMED && !/^\p{Lu}\S* /u.test(t)) return false
  if (looksCode(t) || /^[a-z]+(-[a-z]+)+( [a-z-]+)*$/.test(t)) return false
  if (/\{\d+\}/.test(t)) return / /.test(t) && /(^|[\s(])\p{L}{2,}/u.test(w) || /^\p{Lu}\p{Ll}+/u.test(w)
  return /\p{L}.* .*\p{L}/u.test(t) ? !/^[a-z]+( [a-z]+)? ?$/.test(t) || place === LIST || / .* /.test(t) || !/^(btn|deb|neg|bf|grid|tab|sheet|muted|row|col|card|chip|badge)\b/.test(t) : place === LIST ? /^\p{L}[\p{L}’'-]{2,}$/u.test(t) : /^\p{L}\p{Ll}{2,}[:.…]?$/u.test(t) }

/** The texts in the source of one file, in the order they stand there. */
export function textsOf(src) {
  const found = new Set(), add = (s, place) => { const t = s.replace(/^[\s·,;]+/, '').trim(); if (isText(t, place)) found.add(t) }
  const walk = (list, outer) => {
    const frames = [{ open: '', place: outer }], top = () => frames.at(-1), pairs = new Map(), stack = []
    list.forEach((x, i) => { if (x.t !== 'op') return; if ('([{'.includes(x.v)) stack.push(i); else if (')]}'.includes(x.v)) pairs.set(stack.pop(), i) })
    /** The place of whatever stands at this point of the frame. */
    const placeIn = f => {
      if (f.sort === 'object') { if (f.props) return TEXT_ATTRIBUTES.includes(f.key) ? YES : /^on/.test(f.key) ? null : NO
        return TEXT_FIELD.has(f.key) ? YES : ['id', 'key', 'v', 'tab', 'sub'].includes(f.key) ? NAMED : ID_FIELD.has(f.key) ? NO : f.place }
      if (f.sort === 'call') { const from = SHOWS[f.callee]; return HIDDEN.has(f.callee) ? NO : from !== undefined && f.arg >= from && !(f.callee === 'badge' && f.arg) ? YES : from !== undefined ? NO : f.place === NO ? NO : null }
      return f.sort === 'block' ? f.names ?? null : f.names ?? f.place }
    list.forEach((x, i) => { const f = top(), prev = list[i - 1], next = list[i + 1]
      if (x.t === 'op' && '([{'.includes(x.v)) { const here = placeIn(f), after = list[pairs.get(i) + 1], called = list[pairs.get(i) + 2]
        const named = prev && (prev.t === 'word' ? !NO_CALL.has(prev.v) : [')', ']', '?.'].includes(prev.v)), g = { open: x.v, arg: 0, key: null, place: here }
        if (x.v === '(') { g.sort = named ? 'call' : 'group'; g.callee = prev?.t === 'word' ? prev.v : null; if (prev?.v === 'if' || prev?.v === 'switch') g.place = null }
        else if (x.v === '[') { if (named || (prev?.t === 'str' && f.sort !== 'list')) g.place = NO; else if (after?.v === '.' && ['includes', 'indexOf'].includes(called?.v)) g.place = NO; g.sort = 'list' }
        else { g.sort = prev && OBJECT_AFTER.has(prev.v) && !(prev.v === '{' && f.sort === 'block') ? 'object' : 'block'; g.props = g.sort === 'object' && f.sort === 'call' && ['h', 'svg'].includes(f.callee) && f.arg === 1; if (g.sort === 'block') g.place = null }
        g.keysShown = g.sort === 'object' && f.sort === 'call' && f.callee === 'kv'
        frames.push(g); return }
      if (x.t === 'op' && ')]}'.includes(x.v)) { if (frames.length > 1) frames.pop(); return }
      if (x.v === ',' && x.t === 'op') { f.arg++; f.key = null; return }
      if (x.v === ';' || ['const', 'let', 'export', 'function'].includes(x.v)) { f.names = undefined; f.key = null }
      const starts = f.sort === 'object' && (prev?.v === '{' || (prev?.v === ',' && f.key === null))
      if (starts && next?.v === ':' && ['word', 'str', 'num'].includes(x.t)) { f.key = String(x.v); if (f.keysShown) add(f.key, YES); else if (placeIn({ ...f, key: null }) === LIST && /^\p{L}\p{Ll}{2,}$/u.test(f.key)) add(f.key, LIST); return }
      if (x.t === 'word') { if (next?.v === '=' && f.sort !== 'object' && f.sort !== 'call') f.names = /^[A-Z][A-Z_]{2,}$/.test(x.v) ? LIST : undefined; return }
      if (x.t !== 'str' && x.t !== 'tpl') return
      const compared = EQUALS.has(prev?.v) || EQUALS.has(next?.v) || prev?.v === 'case' || next?.v === 'in' || ['from', 'import'].includes(prev?.v) || (next?.v === '.' && list[i + 2]?.v === 'split'), place = compared ? NO : placeIn(f)
      if (x.t === 'str') { if (LETTERS.test(x.v)) add(`${prev?.v === '+' ? '{1}' : ''}${x.v}${next?.v === '+' ? `{${prev?.v === '+' ? 2 : 1}}` : ''}`, place); return }
      let s = x.v[0], n = 0; x.v.slice(1).forEach(part => { if (!/\{\d+\}$/.test(s)) s += `{${++n}}`; s += part })      // values with nothing between them count as one
      if (n && next?.v === '+' && !/\{\d+\}$/.test(s)) s += `{${++n}}`
      if (n) add(s, place); else add(x.v[0], place)
      x.exprs.forEach(e => walk(e, place)) }) }
  walk(tokens(src), null)
  return [...found] }

/** The files a source file imports by a relative path. */
export const importsOf = src => { const list = tokens(src), out = []
  list.forEach((x, i) => { if (x.t === 'str' && /^\.{1,2}\//.test(x.v) && (['from', 'import'].includes(list[i - 1]?.v) || (list[i - 1]?.v === '(' && list[i - 2]?.v === 'import'))) out.push(x.v) }); return out }

/** The texts of a page: what stands between the tags, and the attributes a player can read. */
export const textsOfPage = html => { const s = html.replace(/<(script|style)\b[\s\S]*?<\/\1>|<!--[\s\S]*?-->/g, '').replace(/^[\s\S]*<body[^>]*>/, ''), out = [...s.matchAll(/>([^<>]+)</g), ...s.matchAll(/\b(?:title|placeholder|aria-label)="([^"]+)"/g)].map(m => m[1].trim())
  return [...new Set(out.filter(t => LETTERS.test(t)))] }

/** The start of the game's code, the folders whose texts count, and the files that only name texts of others. */
const START = 'src/ui/app.js', SCREENS = /^src\/(ui|client)\//, RULES = /^src\/(modules|engine|kernel)\//, SKIP = new Set(['src/client/uiTexts.js'])
const resolve = (from, to) => { const p = from.split('/').slice(0, -1); for (const x of to.split('/')) if (x === '..') p.pop(); else if (x !== '.') p.push(x); return p.join('/') }
/** Names the rules give to things, which the screens show as they are. */
const RULE_NAMES = ['goods', 'pools', 'needs', 'terrain', 'rights', 'duties']
/**
 * Every text of the interface: [{section, keys}], each key once. `read(path)` gives the text of a file of the game; `names` = {title: ids} are ids the screens show that no ruleset lists.
 * From the rules (src/modules) only sentences are taken: they say why something is not possible.
 */
export async function gatherTexts(read, { ruleset = {}, names = {} } = {}) {
  const seen = new Set(), out = [], put = (section, keys) => { const fresh = keys.filter(k => !seen.has(k) && seen.add(k)); if (fresh.length) out.push({ section, keys: fresh }) }
  put('index.html', textsOfPage(await read('index.html')).filter(t => !/\d/.test(t)))
  const files = new Map(), visit = async path => { if (files.has(path)) return; files.set(path, ''); const src = await read(path); files.set(path, src); await Promise.all(importsOf(src).map(x => visit(resolve(path, x)))) }
  await visit(START)
  const paths = [...files.keys()].sort()
  for (const p of paths) if (SCREENS.test(p) && !SKIP.has(p)) put(p, textsOf(files.get(p)))
  put('names: fields of orders', [...(files.get('src/ui/forms.js') ?? '').matchAll(/\b([a-z]\w+): (?:\+|list\()?v\./g)].map(m => m[1]))      // '… is required'
  // small words that the data and the rules hold and the screens show as they are: kinds in the schemas, states of things
  put('names: kinds', ['true', 'false', ...[...(await read('src/data/schemas/index.js')).matchAll(/\ben\(\[([^\]]*)\]/g)].flatMap(m => [...m[1].matchAll(/'([^']+)'/g)].map(x => plain(x[1])))])
  put('names: states', [...new Set(paths.filter(p => RULES.test(p)).flatMap(p => [...files.get(p).matchAll(/\b(?:status|stance|outcome|state|phase|tactic)(?::| =| ===) '([^']+)'/g)].map(m => plain(m[1]))))].sort())
  for (const k of RULE_NAMES) put(`names: ${k}`, Object.keys(ruleset[k] ?? {}).map(plain))
  put('names: kinds of goods and work', [...Object.values(ruleset.goods ?? {}).map(x => x.tier), ...Object.values(ruleset.pools ?? {}).map(x => x.kind)].filter(Boolean))
  for (const [k, list] of Object.entries(names)) put(`names: ${k}`, [...list].map(plain))
  for (const p of paths) if (RULES.test(p)) put(p, textsOf(files.get(p)).filter(t => /\p{L}\S* \S*\p{L}/u.test(t)))
  return out }
/** The scenarios of the game: their folders in scenarios/. */
export const SCENARIOS = ['demo', 'alpha', 'elental', 'elental_balance']
/** Labels too narrow for a whole id show its beginning (`ui/dom.js` radar, `ui/views/world.js` egograph). */
const cut = (id, n) => (id.length > n ? [id.slice(0, n)] : [])
export const cutIdeals = axes => axes.flatMap(a => cut(a.split('_')[0], 7))
/**
 * The proper names in scenario packages ({manifest, countries, nations, polity}): {title: names}. An id is listed where the screens show it and it is not the name itself in small letters.
 * Regions have numbers for names ('r12'), the same in every scenario; `regions` = more of them.
 */
export function namesOf(packages, regions = []) {
  const named = list => list.flatMap(([id, x]) => [x.name, ...(id === x.name?.toLowerCase() ? [] : [id])]).filter(Boolean), of = f => packages.flatMap(p => Object.entries(f(p) ?? {})), countries = of(p => p.countries.countries)
  const numbers = [...packages.flatMap(p => Object.keys(p.polity.cells ?? {}).map(k => k.split('|')[2])), ...regions].map(r => +/^r(\d+)$/.exec(r)?.[1]).filter(Boolean), last = numbers.reduce((a, b) => Math.max(a, b), 0)
  return { scenarios: packages.map(p => p.manifest.name), Countries: named(countries), Nations: named(of(p => p.nations.nations)), 'short names of Countries': countries.flatMap(([id]) => cut(id, 8)), Regions: Array.from({ length: last }, (_, i) => `r${i + 1}`) } }
const plain = id => id.replace(/_/g, ' ')
