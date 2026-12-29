// ui/views/trade.js — Economy › Goods & Prices › Trade (ui__kb, Workspace Specs): last turn's routes in tables, and in the right window the map of trade zones with an arrow per flow. Every number is the `tradeRoutes` query's.
import { h, card, table, fmt } from '../dom.js'
import { tradeMap } from '../trademap.js'
import { goodFilter, activeGood, amongGoods, qty, tradeOpen } from './goods.js'
/** The subtab that takes the right window, at half of the screen, for its map. */
export const tradeShown = u => u.workspace === 'Economy' && u.tab.Economy === 'Goods & Prices' && tradeOpen(u)
const pct = x => `${+(x * 100).toFixed(1)}%`, money = x => (x > 0 && x < 0.05 ? '<0.1' : fmt(x, 1)), cellName = k => k.split('|').join(' ')
const namer = app => c => app.pkg.countries.countries[c]?.name ?? c ?? 'nobody'
const load = app => app.q('tradeRoutes', { country: app.me(), good: activeGood(app), among: amongGoods(app) })
/** The first few of those who received a tariff, the rest on hover. */
const receivers = list => { if (!list.length) return h('span', { class: 'muted' }, 'nobody')
  const text = x => `${x.name} ${money(x.paid)}`; return h('span', { title: list.map(text).join('\n') }, list.slice(0, 2).map(text).join(', '), list.length > 2 ? ` and ${list.length - 2} more` : '') }

let shown = null      // the map now in the right window, for highlighting
const joins = (a, x, y) => (a.from === x && a.to === y) || (a.from === y && a.to === x)
/** Whether an arrow of the map carries part of this row of a table. */
const inRow = (r, a) => (r.exported === undefined ? a.kind === 'zone' && joins(a, r.from, r.to)
  : a.kind === 'zone' ? [...r.routes, ...(r.back?.routes ?? [])].some(x => joins(a, x.from, x.to)) : joins(a, r.from, r.to) && [...r.shared, ...(r.back?.shared ?? [])].some(x => x.zone === a.zone))
const onHover = r => shown?.highlight?.(r ? a => inRow(r, a) : null)

export async function render(app) {
  const me = app.me(), d = await load(app), name = namer(app), filter = goodFilter(app), num = (key, label, f = qty) => ({ key, label, num: true, render: r => f(r[key]) })
  const price = (key, label) => ({ key, label, num: true, render: r => h('span', { title: key === 'priceTo' && r.cut > 0 ? `A subsidy takes ${fmt(r.cut, 3)} off the price` : null }, fmt(r[key], 3)) })
  if (!d.recorded) return h('div', null, filter, card(null, h('p', { class: 'muted' }, 'Nothing recorded yet: end a turn first.')))
  const good = { key: 'good', label: 'good' }, paid = num('paid', 'tariffs paid', money), country = (key, label) => ({ key, label, render: r => name(r[key]), sort: r => name(r[key]) })
  const rate = (key, label) => ({ key, label, num: true, render: r => h('span', { title: r.back ? `The other way: ${pct(r.back[key].rate)}` : null }, pct(r[key].rate)), sort: r => r[key].rate })
  const via = r => [r, r.back].filter(Boolean).flatMap(x => [...x.routes.map(y => `${y.from} to ${y.to}: ${qty(y.qty)}`), ...x.shared.map(y => `inside ${y.zone}: ${qty(y.qty)}`)])
  const gains = r => { const sum = {}; for (const x of [r, r.back].filter(Boolean)) for (const [who, v] of [[name(x.from), x.export.paid], [name(x.to), x.import.paid], ...Object.entries(x.local.to).map(([k, v]) => [cellName(k), v])]) if (v > 0) sum[who] = (sum[who] ?? 0) + v
    return Object.entries(sum).map(([name, paid]) => ({ name, paid })).sort((a, b) => b.paid - a.paid) }
  return h('div', null, filter,
    card('Stock', table([{ key: 'id', label: 'good' }, num('within', 'within trade zones'), num('between', 'between own zones'), num('exported', 'export'), num('imported', 'import'), { key: 'price', label: 'average price', num: true, render: r => fmt(r.price, 3) }], d.stock, { sortKey: 'within', empty: 'Nothing was traded last turn.' })),
    card('Internal trade', table([good, { key: 'from', label: 'from zone' }, { key: 'to', label: 'to zone' }, num('qty', 'amount'), num('value', 'worth', money), price('priceFrom', 'price there'), price('priceTo', 'price on arrival'), { key: 'rate', label: 'local tariff', num: true, render: r => pct(r.rate) }, { key: 'toll', label: 'internal tariff', num: true, render: r => pct(r.toll) }, paid, { key: 'gains', label: 'tariffs received by', render: r => receivers(r.gains.map(x => ({ name: x.kind === 'government' ? name(x.id) : cellName(x.id), paid: x.paid }))), sort: r => r.paid }], d.internal, { sortKey: 'value', onHover, empty: 'Nothing moved between your own trade zones.' }),
      h('p', { class: 'muted' }, 'A trade zone is named by its hub province. Cells with Local Jurisdiction over a zone take the local tariff on goods that enter it; the Government takes the internal tariff on goods that pass to another Region. Point at a row to see its arrow on the map.')),
    card('Trade between Regions inside a trade zone', table([good, { key: 'from', label: 'from Region' }, { key: 'to', label: 'to Region' }, { key: 'zone', label: 'zone' }, num('qty', 'amount'), num('value', 'worth', money), { key: 'toll', label: 'internal tariff', num: true, render: r => pct(r.toll) }, paid], d.regional, { sortKey: 'value', page: 20, empty: 'No Region needed goods of another in its trade zone.' }),
      h('p', { class: 'muted' }, 'Goods are pooled inside a zone, so this is worked out: a Region that put in more than it took out supplies those that took out more, each in proportion.')),
    card('External trade', table([good, country('from', 'from Country'), country('to', 'to Country'), num('exported', 'export'), num('imported', 'import'), { key: 'balance', label: 'balance', num: true, render: r => h('b', { class: r.from === me ? 'green' : 'red' }, qty(r.balance)) }, num('value', 'worth of export', money), price('priceFrom', 'price there'), price('priceTo', 'price on arrival'), rate('export', 'export tariff'), rate('import', 'import tariff'), rate('local', 'local tariff'), paid, { key: 'gains', label: 'tariffs received by', render: r => receivers(gains(r)), sort: r => r.paid },
      { key: 'via', label: 'through', render: r => { const v = via(r); return h('span', { title: v.join('\n') }, v[0], v.length > 1 ? ` and ${v.length - 1} more` : '') }, sort: r => via(r).length }], d.external, { sortKey: 'value', onHover, empty: 'You traded nothing with another Country.' }),
      h('p', { class: 'muted' }, 'Each good is listed once for two Countries, from the one that sends more. Export and import are that Country’s, and the balance is export minus import: green if it is in your favour, red if in theirs.'),
      h('p', { class: 'muted' }, 'Between zones the amounts are recorded. Inside a zone shared by several Countries goods are pooled and nobody records which Country bought from which, so there the amount is worked out: a Country that put in more than it took out supplies those that took out more, each in proportion. External tariffs are due on it too.'))) }

/** The map, drawn in the right window (views/dock.js). */
export async function tradeMapCard(app) {
  const good = activeGood(app), name = namer(app), [d, map] = await Promise.all([load(app), app.q('map')]), room = document.getElementById('dock')?.clientWidth || 600, m = good ? 'qty' : 'value'
  const end = (a, x) => (a.kind === 'zone' ? `${x} (${name(d.zones[x]?.owner)})` : name(x)), list = a => a.goods.slice(0, 8).map(g => `${g.good} ${qty(Math.abs(g.qty))}${g.qty < 0 ? ' the other way' : ''}`).join('\n')
  shown = tradeMap(map, app.me(), d, { width: Math.max(260, room - 30), height: Math.max(300, innerHeight - 260), size: a => a.net[m], label: a => `${end(a, a.from)} to ${end(a, a.to)}${a.zone ? `, inside zone ${a.zone}` : ''}\nbalance ${good ? qty(a.net.qty) : `worth ${money(a.net.value)}`}\n${list(a)}`,
      store: (app.ui.goods.mapViews ??= {}),
      place: (p, z) => `${p}, ${name(map.provinces[p]?.owner)}${z ? `, trade zone ${z}` : ''}` })
  return card(good ? `Routes of ${good}` : 'Trade routes', shown,
    h('p', { class: 'muted' }, 'Each colour is a trade zone; thick black lines are Country borders. An arrow runs from ', h('b', { class: 'red' }, 'red'), ', where goods leave, to ', h('b', { class: 'green' }, 'green'), ', where they arrive; the thicker, the more. It shows the balance if goods go both ways. A dashed arrow is trade between Countries inside one zone. Hover for details. Wheel: zoom; drag: move the map.')) }
