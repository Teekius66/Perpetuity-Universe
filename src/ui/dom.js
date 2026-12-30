// ui/dom.js — tiny DOM helpers + widgets. Views hold no game data (UI Rule 4): everything drawn comes from a client query.
import { setting } from '../client/settings.js'
const NS = 'http://www.w3.org/2000/svg'
import { TIPS } from './pickers.js'
export function h(tag, props, ...kids) {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(props ?? {})) { if (v == null || v === false) continue
    if (k === 'class') el.className = v; else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v); else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v)
    else if (k === 'value' || k === 'checked' || k === 'selected' || k === 'disabled') el[k] = v; else el.setAttribute(k, v === true ? '' : v) }
  for (const kid of kids.flat(Infinity)) { if (kid == null || kid === false) continue; el.append(kid.nodeType ? kid : document.createTextNode(String(kid))) }
  if (tag === 'button' && !el.title) el.title = TIPS[el.dataset.action] ?? TIPS[el.textContent] ?? el.textContent
  return el }
export function svg(tag, props, ...kids) {
  const el = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(props ?? {})) if (typeof v === 'function') el.addEventListener(k.slice(2), v); else if (v != null) el.setAttribute(k, v)
  for (const kid of kids.flat(Infinity)) if (kid != null && kid !== false) el.append(kid.nodeType ? kid : document.createTextNode(String(kid)))
  return el }
export const fmt = (x, d = 2) => (typeof x === 'number' ? (Number.isInteger(x) ? String(x) : x.toFixed(d)) : x == null ? '—' : String(x))
export const short = (v, n = 70) => { const s = typeof v === 'string' ? v : JSON.stringify(v); return s.length > n ? s.slice(0, n - 1) + '…' : s }
export const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x))

/** Bullet bar: value in [min,max] filled from the left (or centred for signed ranges); optional marker. */
export function bar(value, { min = 0, max = 1, tone = 'accent', title, signed = false } = {}) {
  const v = clamp((value - min) / ((max - min) || 1), 0, 1), fill = signed ? { left: `${Math.min(v, 0.5) * 100}%`, width: `${Math.abs(v - 0.5) * 100}%` } : { left: '0', width: `${v * 100}%` }
  return h('span', { class: `bar ${signed ? 'signed' : ''}`, title: title ?? fmt(value) }, h('i', { class: `fill ${tone}`, style: fill }), signed ? h('b', { class: 'zero' }) : null) }
/** A button that acts only when it is held for `ms`, by pointer or by Space / Enter; it fills up meanwhile. Letting go, leaving it, or being drawn anew before that does nothing. */
export function holdButton(label, act, { ms = setting('holdMs'), class: cls = '', ...props } = {}) {
  let timer = null; const stop = () => { clearTimeout(timer); timer = null; el.classList.remove('holding') }
  const start = () => { if (timer || el.disabled) return; el.classList.add('holding'); timer = setTimeout(() => { stop(); if (el.isConnected) { el.disabled = true; act() } }, ms) }, key = e => e.key === ' ' || e.key === 'Enter'
  const el = h('button', { ...props, class: `hold ${cls}`, onclick: e => e.stopPropagation(), oncontextmenu: e => e.preventDefault(), onpointerdown: e => { if (!e.button) start() }, onpointerup: stop, onpointerleave: stop, onpointercancel: stop, onblur: stop, onkeydown: e => { if (key(e)) { e.preventDefault(); if (!e.repeat) start() } }, onkeyup: stop }, label)
  el.style.setProperty('--hold', `${ms}ms`); return el }
export const badge = (text, tone = 'muted') => h('span', { class: `badge ${tone}` }, text)
export const tierTone = t => ({ existential: 'bad', structural: 'warn', routine: 'muted', Grievance: 'muted', Rights: 'warn', Sovereignty: 'bad', Existential: 'bad' })[t] ?? 'muted'

/** The sorting and the page the player chose for a table, kept while the page is open (ui__kb, Rule 61): a click on a row or a new turn draws the table anew, but not in another order. `id` names the table. */
const chosen = new Map()
export function sorting(id, columns, sortKey = null) {
  const kept = chosen.get(id) ?? {}, known = columns.some(c => c.key === kept.key), S = { key: known ? kept.key : sortKey, dir: known ? kept.dir : -1, at: kept.at ?? 0 }
  const keep = () => chosen.set(id, { ...(known || S.picked ? { key: S.key, dir: S.dir } : {}), at: S.at })
  S.page = at => { S.at = at; keep() }
  S.rows = rows => { const rs = [...rows]; if (!S.key) return rs
    const f = columns.find(c => c.key === S.key)?.sort ?? (r => r[S.key]); return rs.sort((a, b) => { const x = f(a), y = f(b); return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))) * S.dir }) }
  /** The heading cells: a click sorts, a second click turns the order round. */
  S.heads = draw => { const cells = columns.map(c => h('th', { class: c.num ? 'num' : '', onclick: () => { S.dir = S.key === c.key ? -S.dir : -1; S.key = c.key; S.picked = true; keep(); mark(); draw() } }, c.label)), mark = () => cells.forEach((e, i) => { const on = columns[i].key === S.key; e.setAttribute('aria-sort', !on ? 'none' : S.dir < 0 ? 'descending' : 'ascending') }); mark(); return cells }
  return S }

/** Sortable table: columns [{key,label,render?(row),num?,sort?(row)}]; rows are plain objects; onRow(row) makes rows selectable; onHover(row | null) follows the cursor.
 *  Long tables are drawn `page` rows at a time (sorting still covers every row); `max` cuts the table off instead.
 *  `id` keeps its sorting apart from that of another table with the same columns. */
export function table(columns, rows, { onRow, onHover, selected, sortKey, empty = 'nothing to show', max, page = 50, id = '' } = {}) {
  const S = sorting(id || String(columns.map(c => c.key)), columns, sortKey), body = h('tbody')
  const draw = () => { body.replaceChildren()
    let rs = S.rows(rows)
    if (max) rs = rs.slice(0, max)
    if (!rs.length) body.append(h('tr', null, h('td', { colspan: columns.length, class: 'muted' }, empty)))
    const total = rs.length, pages = Math.ceil(total / page), at = Math.max(0, Math.min(S.at, pages - 1)); rs = rs.slice(at * page, (at + 1) * page)
    for (const r of rs) body.append(h('tr', { class: `${onRow ? 'click' : ''} ${selected && selected(r) ? 'sel' : ''}`, onclick: onRow ? () => onRow(r) : null, onmouseenter: onHover ? () => onHover(r) : null, onmouseleave: onHover ? () => onHover(null) : null }, columns.map(c => h('td', { class: c.num ? 'num' : '' }, c.render ? c.render(r) : fmt(r[c.key])))))
    const turn = (label, d) => h('button', { disabled: at + d < 0 || at + d >= pages, title: `${label} page`, onclick: () => { S.page(at + d); draw() } }, label)
    if (pages > 1) body.append(h('tr', null, h('td', { colspan: columns.length }, turn('Previous', -1), ` page ${at + 1} of ${pages} (${total} rows) `, turn('Next', 1)))) }
  const head = h('tr', null, S.heads(draw)); draw(); return h('table', { class: 'grid' }, h('thead', null, head), body) }
export const tabs = (names, active, onChange) => h('div', { class: 'tabs' }, names.map(n => h('button', { class: n === active ? 'tab on' : 'tab', onclick: () => onChange(n) }, n)))
// Disclosure (ui__kb, Rule 30): a titled card folds; what the player opened or closed survives re-renders (UI-local).
const folded = new Map()
export const card = (title, ...kids) => { if (!title) return h('section', { class: 'card' }, kids)
  const key = String(title).replace(/[\d(·].*$/, '').trim(), el = h('details', { class: 'card', open: folded.get(key) ?? true }, h('summary', null, h('h3', null, title)), kids)
  el.addEventListener('toggle', () => folded.set(key, el.open)); return el }
/** A card that starts closed, until the player opens it; `n` = a number beside its title that tells how much is inside (null = none). */
export const closedCard = (title, n, ...kids) => { const key = String(title).replace(/[\d(·].*$/, '').trim(); if (!folded.has(key)) folded.set(key, false)
  const el = card(title, ...kids); if (n !== null) el.querySelector('summary').append(' ', badge(n)); return el }
export const kv = obj => h('dl', { class: 'kv' }, Object.entries(obj).flatMap(([k, v]) => [h('dt', null, k), h('dd', null, v?.nodeType ? v : fmt(v))]))
export const rawView = (obj, on) => (on ? h('details', { class: 'raw' }, h('summary', null, 'View raw'), h('pre', null, JSON.stringify(obj, null, 1))) : null)
/** Radar of Portrait-axis Preference vector (values in [-1, 1]). */
export function radar(vec, size = 150) {
  const axes = Object.keys(vec), n = axes.length, c = size / 2, R = size / 2 - 22, pt = (i, v) => { const a = -Math.PI / 2 + (2 * Math.PI * i) / n, r = R * (0.5 + 0.5 * clamp(v, -1, 1)); return [c + r * Math.cos(a), c + r * Math.sin(a)] }
  const poly = axes.map((a, i) => pt(i, vec[a]).join(',')).join(' '), ring = k => axes.map((a, i) => pt(i, k).join(',')).join(' ')
  return svg('svg', { viewBox: `0 0 ${size} ${size}`, width: size, height: size, class: 'radar' }, svg('polygon', { points: ring(1), class: 'ring' }), svg('polygon', { points: ring(0), class: 'ring mid' }), svg('polygon', { points: poly, class: 'shape' }),
    axes.map((a, i) => { const [x, y] = pt(i, 1.25); return svg('text', { x, y, 'text-anchor': 'middle', 'font-size': 7, class: 'axlabel' }, a.split('_')[0].slice(0, 7)) })) }
/** A rose of opposite poles: each axis is a line through the middle with a petal toward either pole. axes: [{id, lo, hi}]; vec: {id: -1..1}, +1 = `hi`. Petals show 0-100%, the two of an axis add up to 100. */
export function rose(vec, axes, size = 400) {
  const c = size / 2, R = size / 2 - 92, step = Math.PI / axes.length, arc = (a, r, half) => { const p = t => `${c + r * Math.cos(t)},${c + r * Math.sin(t)}`; return `M${c},${c}L${p(a - half)}A${r},${r} 0 0 1 ${p(a + half)}Z` }
  const petals = axes.flatMap((x, i) => { const hi = Math.round(50 + 50 * clamp(vec[x.id] ?? 0, -1, 1)) / 100, a = -Math.PI / 2 + i * step; return [{ name: x.hi, share: hi, a }, { name: x.lo, share: 1 - hi, a: a + Math.PI }] })
  return svg('svg', { viewBox: `0 0 ${size} ${size}`, width: size, height: size, class: 'rose-chart', role: 'img', 'aria-label': petals.map(p => `${p.name} ${Math.round(p.share * 100)}%`).join(', ') },
    [0.25, 0.5, 0.75, 1].map(k => svg('circle', { cx: c, cy: c, r: R * k, class: k === 0.5 ? 'ring mid' : 'ring' })),
    petals.map(p => svg('path', { d: arc(p.a, Math.max(1, R * p.share), step * 0.42), class: p.share > 0.5 ? 'petal lean' : 'petal' }, svg('title', null, `${p.name}: ${Math.round(p.share * 100)}%`))),
    petals.map(p => { const x = c + (R + 14) * Math.cos(p.a), y = c + (R + 14) * Math.sin(p.a), side = Math.cos(p.a), anchor = side > 0.3 ? 'start' : side < -0.3 ? 'end' : 'middle'; return svg('text', { x: anchor === 'middle' ? x : clamp(x, 4, size - 4), y: y + (Math.sin(p.a) > 0.5 ? 8 : 0), 'text-anchor': anchor, class: `petal-name${p.share > 0.5 ? ' lean' : ''}` }, svg('tspan', null, p.name), svg('tspan', { x: anchor === 'middle' ? x : clamp(x, 4, size - 4), dy: 12 }, `${Math.round(p.share * 100)}%`)) })) }
export const hue = s => { let x = 0; for (const ch of String(s)) x = (x * 31 + ch.charCodeAt(0)) % 360; return `hsl(${x} 55% 55%)` }
export function ramp(t) { const a = [70, 150, 90], b = [205, 70, 45], m = a.map((v, i) => Math.round(v + (b[i] - v) * clamp(t, 0, 1))); return `rgb(${m})` }
