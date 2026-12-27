// ui/views/trade.js — Economy › Trade (ui__kb, Workspace Specs): last turn's routes in tables, and in the right window the map of trade zones with an arrow per flow. Every number is the `tradeRoutes` query's.
import { h, card, table, fmt } from '../dom.js'
import { tradeMap } from '../trademap.js'
import { goodFilter, activeGood, qty } from './goods.js'
/** The tab that takes the right window, at half of the screen, for its map. */
export const tradeShown = u => u.workspace === 'Economy' && u.tab.Economy === 'Trade'
const pct = x => `${+(x * 100).toFixed(1)}%`, money = x => (x > 0 && x < 0.05 ? '<0.1' : fmt(x, 1)), cellName = k => k.split('|').join(' ')
const namer = app => c => app.pkg.countries.countries[c]?.name ?? c ?? 'nobody'
const load = app => app.q('tradeRoutes', { country: app.me(), good: activeGood(app) })
/** The first few of those who received a tariff, the rest on hover. */
const receivers = list => { if (!list.length) return h('span', { class: 'muted' }, 'nobody')
  const text = x => `${x.name} ${money(x.paid)}`; return h('span', { title: list.map(text).join('\n') }, list.slice(0, 2).map(text).join(', '), list.length > 2 ? ` and ${list.length - 2} more` : '') }

export async function render(app) {
  const d = await load(app), name = namer(app), filter = goodFilter(app), price = (key, label) => ({ key, label, num: true, render: r => h('span', { title: key === 'priceTo' && r.cut > 0 ? `A subsidy takes ${fmt(r.cut, 3)} off the price` : null }, fmt(r[key], 3)) })
  if (!d.recorded) return h('div', null, filter, card(null, h('p', { class: 'muted' }, 'Nothing recorded yet: end a turn first.')))
  const amount = { key: 'qty', label: 'amount', num: true, render: r => qty(r.qty) }, worth = { key: 'value', label: 'worth', num: true, render: r => money(r.value) }, paid = { key: 'paid', label: 'tariffs paid', num: true, render: r => money(r.paid) }
  const rate = (key, label) => ({ key, label, num: true, render: r => pct(r[key].rate), sort: r => r[key].rate })
  const via = r => [...r.routes.map(x => `${x.from} to ${x.to}: ${qty(x.qty)}`), ...r.shared.map(x => `inside ${x.zone}: ${qty(x.qty)}`)]
  const gains = r => [{ name: name(r.from), paid: r.export.paid }, { name: name(r.to), paid: r.import.paid }, ...Object.entries(r.local.to).map(([k, x]) => ({ name: cellName(k), paid: x }))].filter(x => x.paid > 0).sort((a, b) => b.paid - a.paid)
  return h('div', null, filter,
    card('Internal trade', table([{ key: 'good', label: 'good' }, { key: 'from', label: 'from zone' }, { key: 'to', label: 'to zone' }, amount, worth, price('priceFrom', 'price there'), price('priceTo', 'price on arrival'), { key: 'rate', label: 'local tariff', num: true, render: r => pct(r.rate) }, paid, { key: 'gains', label: 'who receives it', render: r => receivers(r.gains.map(x => ({ name: cellName(x.id), paid: x.paid }))), sort: r => r.paid }], d.internal, { sortKey: 'value', empty: 'Nothing moved between your own trade zones.' }),
      h('p', { class: 'muted' }, 'A trade zone is named by its hub province. Inside a Country only cells with Local Jurisdiction over the zone take a tariff on goods that enter it.')),
    card('External trade', table([{ key: 'good', label: 'good' }, { key: 'from', label: 'from Country', render: r => name(r.from), sort: r => name(r.from) }, { key: 'to', label: 'to Country', render: r => name(r.to), sort: r => name(r.to) }, amount, worth, price('priceFrom', 'price there'), price('priceTo', 'price on arrival'), rate('export', 'export tariff'), rate('import', 'import tariff'), rate('local', 'local tariff'), paid, { key: 'gains', label: 'who receives it', render: r => receivers(gains(r)), sort: r => r.paid },
      { key: 'via', label: 'through', render: r => { const v = via(r); return h('span', { title: v.join('\n') }, v[0], v.length > 1 ? ` and ${v.length - 1} more` : '') }, sort: r => r.routes.length + r.shared.length }], d.external, { sortKey: 'value', empty: 'You traded nothing with another Country.' }),
      h('p', { class: 'muted' }, 'Between zones the amounts are recorded. Inside a zone shared by several Countries goods are pooled and nobody records who bought whose, so there the amount is worked out: a Country that put in more than it took out supplies those that took out more, each in proportion. No tariff applies there.'))) }

/** The map, drawn in the right window (views/dock.js). */
export async function tradeMapCard(app) {
  const good = activeGood(app), name = namer(app), [d, map] = await Promise.all([load(app), app.q('map')]), room = document.getElementById('dock')?.clientWidth || 600, m = good ? 'qty' : 'value'
  const end = (a, x) => (a.kind === 'zone' ? `${x} (${name(d.zones[x]?.owner)})` : name(x)), list = a => a.goods.slice(0, 8).map(g => `${g.good} ${qty(Math.abs(g.qty))}${g.qty < 0 ? ' the other way' : ''}`).join('\n')
  return card(good ? `Where ${good} goes` : 'Where goods go',
    tradeMap(map, app.me(), d, { width: Math.max(260, room - 30), height: Math.max(300, innerHeight - 260), size: a => a.net[m], label: a => `${end(a, a.from)} to ${end(a, a.to)}${a.zone ? `, inside zone ${a.zone}` : ''}\nbalance ${good ? qty(a.net.qty) : `worth ${money(a.net.value)}`}\n${list(a)}`,
      place: (p, z) => `${p}, ${name(map.provinces[p]?.owner)}${z ? `, trade zone ${z}` : ''}` }),
    h('p', { class: 'muted' }, 'Each colour is a trade zone; thick black lines are Country borders. An arrow runs from ', h('b', { class: 'red' }, 'red'), ', where goods leave, to ', h('b', { class: 'green' }, 'green'), ', where they arrive; the thicker, the more. It shows the balance if goods go both ways. A dashed arrow is trade between Countries inside one zone. Hover for details.')) }
