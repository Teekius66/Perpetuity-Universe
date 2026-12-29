// ui/bundleForm.js — the parts shared by the screens that send one bundle (ui__kb, Interaction Principles): offers to tick with their settings beneath, numbers with a slider, goods one by one, Regions on a map, and "now and after" rows.
// An offer and its fields are described in client/termCatalog.js. Values live in the caller's draft; every change calls `changed`, which redraws the screen.
import { h, badge } from './dom.js'
import { minimap } from './minimap.js'
import { valuesOf } from '../client/termCatalog.js'

export const count = x => (Number.isInteger(x) ? x.toLocaleString('en') : (Math.round(x * 100) / 100).toLocaleString('en'))
export const signed = (x, unit = '') => `${x > 0 ? '+' : x < 0 ? '\u2212' : '\u00b1'}${count(Math.abs(x))}${unit}`
const clamp = (x, f) => Math.min(f.max ?? Infinity, Math.max(f.min ?? 0, x))

/** A number with a slider and a box; the caller hears only the released value. */
export function slider(f, value, set, key) {
  const range = h('input', { type: 'range', min: f.min ?? 0, max: f.max, step: f.step ?? 1, value, 'data-f': `${key}:r`, 'aria-label': f.label ?? key, oninput: () => { box.value = range.value }, onchange: () => set(+range.value) })
  const box = h('input', { type: 'number', class: 'bf-num', min: f.min ?? 0, max: f.max, step: f.step ?? 1, value, 'data-f': `${key}:n`, 'aria-label': f.label ?? key, onchange: () => { const x = clamp(box.value === '' ? value : +box.value, f); box.value = x; set(x) } })
  return h('span', { class: 'bf-slide' }, range, box, f.unit ? ` ${f.unit}` : null) }

const fold = (E, key, summary, open, ...kids) => { const el = h('details', { class: 'bf-fold' }, h('summary', null, summary), kids); el.open = E.open.has(key) || open; el.addEventListener('toggle', () => (el.open ? E.open.add(key) : E.open.delete(key))); return el }

/** An amount per good beside what the giver holds of it: the goods in stock first, then the rest on demand. */
function stockField(f, v, set, key) {
  const goods = Object.keys(f.stock).filter(g => f.stock[g] >= 1 || g in v.by).sort((x, y) => f.stock[y] - f.stock[x]), put = (g, x) => { const by = { ...v.by }; if (x > 0) by[g] = x; else delete by[g]; set({ ...v, by }) }
  return goods.length ? h('div', { class: 'bf-goods' }, h('table', { class: 'grid mini' }, h('thead', null, h('tr', null, ['Good', 'Each turn', 'In stock now', 'Lasts'].map(x => h('th', null, x)))),
    h('tbody', null, goods.map(g => { const held = Math.floor(f.stock[g] ?? 0), q = v.by[g] ?? 0; return h('tr', { class: q ? 'bf-own' : '' }, h('td', null, g), h('td', null, slider({ label: g, min: 0, max: Math.max(1, held, q), step: 1 }, q, x => put(g, x), `${key}:${g}`)), h('td', null, count(held)), h('td', null, q ? `${Math.floor(held / q)} turns` : '')) })))) : h('p', { class: 'muted' }, 'The government stock is empty, so there is nothing to deliver.') }

/** One value for all goods, then a line per good that follows it until it is changed. `rows`: `goodsRows` (tariffs now, last turn's trade). */
function goodsField(f, v, set, key, { rows, E, heads = [['Your tariff', 'what you charge on their goods now'], ['Theirs', 'what they charge on your goods now'], ['Sold', 'worth of what you sold them last turn'], ['Bought', 'worth of what you bought from them last turn']] }) {
  if (f.stock) return stockField(f, v, set, key)
  const own = Object.keys(v.by), put = (g, x) => set({ ...v, by: { ...v.by, [g]: x } }), back = g => { const by = { ...v.by }; delete by[g]; set({ ...v, by }) }
  const table = () => h('div', { class: 'bf-goods' }, h('table', { class: 'grid mini' }, h('thead', null, h('tr', null, [['Good'], [f.label], ...heads, ['']].map(([x, t]) => h('th', { title: t ?? null }, x)))),
    h('tbody', null, rows.map(r => h('tr', { class: r.good in v.by ? 'bf-own' : '' }, h('td', null, r.good), h('td', null, slider({ ...f, label: r.good }, v.by[r.good] ?? v.all, x => put(r.good, x), `${key}:${r.good}`)), 
      h('td', null, `${r.mine}%`), h('td', null, `${r.theirs}%`), h('td', null, count(Math.round(r.out))), h('td', null, count(Math.round(r.in))), h('td', null, r.good in v.by ? h('button', { title: f.noAll ? 'Leave this good out' : 'Follow the value for all goods', onclick: () => back(r.good) }, f.noAll ? 'Clear' : 'As all') : null))))))
  const el = fold(E, `${key}:goods`, f.noAll ? `Choose goods (${own.length} chosen)` : own.length ? `Good by good (${own.length} set apart)` : 'Good by good', f.noAll, null)
  const fill = () => { if (el.open && el.children.length < 2) el.append(table()) }; el.addEventListener('toggle', fill); fill()
  return h('div', null, f.noAll ? null : h('div', { class: 'row' }, h('span', null, 'All goods'), slider(f, v.all, x => set({ ...v, all: x }), key)), el, own.length && !f.noAll ? h('button', { onclick: () => set({ ...v, by: {} }) }, 'Same for all goods') : null) }

function regionsField(f, v, set, key, { map }) {
  const regions = [...new Set(Object.entries(map.provinces).filter(([, p]) => p.owner === f.country).map(([p]) => map.regions[p]))].filter(Boolean).sort(), flip = r => set(v.includes(r) ? v.filter(x => x !== r) : [...v, r])
  return h('div', { class: 'bf-regions' }, h('div', { class: 'deb-checks' }, regions.map(r => h('label', { class: 'deb-check' }, h('input', { type: 'checkbox', checked: v.includes(r), 'data-f': `${key}:${r}`, onchange: () => flip(r) }), r))), minimap(map, f.country, new Set(v), { onRegion: flip })) }

/** One field of an offer. */
export function field(f, v, set, key, ctx) {
  const doc = f.doc ? h('div', { class: 'muted' }, f.doc) : null, line = (...kids) => h('div', { class: 'bf-field' }, h('div', { class: 'bf-label' }, f.label), h('div', null, kids, doc))
  if (f.type === 'number') return line(slider(f, v, set, key))
  if (f.type === 'goods') return line(goodsField(f, v, set, key, ctx))
  if (f.type === 'regions') return line(regionsField(f, v, set, key, ctx))
  if (f.type === 'ticks') return line(h('div', { class: f.long ? 'deb-checks' : 'bf-options' }, f.options.map(o => h('label', { title: o.doc ?? null }, h('input', { type: 'checkbox', checked: v.includes(o.v), 'data-f': `${key}:${o.v}`, onchange: () => set(v.includes(o.v) ? v.filter(x => x !== o.v) : [...v, o.v]) }), ` ${o.l}`, o.doc && !f.long ? h('span', { class: 'muted' }, ` ${o.doc}`) : null))))
  if (f.select || f.options.length > 6) return line(h('select', { 'data-f': key, 'aria-label': f.label, onchange: e => set(e.target.value) }, f.options.map(o => h('option', { value: o.v, selected: o.v === v }, o.l))))
  return line(h('div', { class: 'bf-options' }, f.options.map(o => h('label', null, h('input', { type: 'radio', name: key, checked: o.v === v, 'data-f': `${key}:${o.v}`, onchange: () => set(o.v) }), ` ${o.l}`, o.doc ? h('span', { class: 'muted' }, ` ${o.doc}`) : null)))) }

/** The offers in groups. Ticking one puts it in `items` and opens its settings. `ctx` = {map, rows, E: {open: Set, uid}, blockOf(uid) -> reason | null, extra(item) -> element | null}. */
export function offerList(offers, items, changed, ctx) {
  const groups = new Map(); for (const o of offers) groups.set(o.group, [...(groups.get(o.group) ?? []), o])
  const start = o => { items.push({ uid: ++ctx.E.uid, offer: o.id, values: valuesOf(o) }); ctx.E.open.add(`g:${o.group}`); changed() }, stop = it => { items.splice(items.indexOf(it), 1); changed() }
  const one = (o, it, first) => { const why = it && ctx.blockOf(it.uid), values = it && valuesOf(o, it.values)
    return h('div', { class: `bf-offer${it ? (why ? ' bf-bad' : ' bf-on') : ''}` }, h('label', { class: 'bf-name', title: !it && o.blocked ? o.blocked : null }, h('input', { type: 'checkbox', checked: !!it, disabled: !it && !!o.blocked, 'data-f': `tick:${o.id}:${first ? 0 : it?.uid}`, 'data-offer': o.id, onchange: () => (it ? stop(it) : start(o)) }), ` ${o.name}`), h('div', { class: 'muted' }, o.doc),
      !it && o.blocked ? h('div', { class: 'bf-why' }, `Not possible now: ${o.blocked}`) : null, why ? h('div', { class: 'bf-why' }, why) : null,
      it ? [o.fields(values).map(f => field(f, values[f.name] ?? f.def, x => { it.values = { ...values, [f.name]: x }; changed() }, `${o.id}:${it.uid}:${f.name}`, ctx)), ctx.extra?.(it)] : null) }
  return [...groups].map(([g, list]) => { const on = items.filter(i => list.some(o => o.id === i.offer)).length
    return fold(ctx.E, `g:${g}`, on ? [g, ' ', badge(`${on} chosen`, 'ok')] : g, false, list.flatMap(o => { const mine = items.filter(i => i.offer === o.id)
      return mine.length ? [...mine.map((it, i) => one(o, it, i === 0)), o.many ? h('button', { onclick: () => start(o) }, `Another: ${o.name.toLowerCase()}`) : null] : [one(o, null, true)] })) }) }

/** "Now and after" rows. */
export const changes = rows => (rows.length ? h('table', { class: 'grid mini bf-facts' }, h('tbody', null, rows.map(r => { const d = r.then - r.now, u = r.unit ?? ''; return h('tr', null, h('td', null, r.label), h('td', null, `${count(r.now)}${u}`), h('td', null, '\u2192'), h('td', null, h('b', null, `${count(r.then)}${u}`)), h('td', { class: 'muted' }, d ? signed(Math.round(d * 100) / 100, u) : 'no change')) }))) : null)

/** Redraws `host` in place: the scroll positions and the focused control survive. */
export function swap(host, sheet) {
  const old = host.firstElementChild, f = document.activeElement?.dataset?.f, tops = ['.bf-left', '.bf-right', '.bf-goods', '.deb-checks'].map(s => [s, [...(old?.querySelectorAll(s) ?? [])].map(e => e.scrollTop)]), top = old?.scrollTop ?? 0
  host.replaceChildren(sheet); sheet.scrollTop = top; for (const [s, ys] of tops) sheet.querySelectorAll(s).forEach((e, i) => { e.scrollTop = ys[i] ?? 0 })
  if (f) [...sheet.querySelectorAll('[data-f]')].find(e => e.dataset.f === f)?.focus({ preventScroll: true }) }
