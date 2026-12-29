// ui/views/orders.js — orders for goods in Polity > Government (ui__kb): a form that shows what the sellers have and what the order would cost, and the orders that run. Placing and cancelling take effect at once.
import { h, card, table, ramp } from '../dom.js'
import { renderAll } from '../app.js'
import { slider } from '../bundleForm.js'
import { minimap } from '../minimap.js'
const num = x => (Math.abs(x) > 0 && Math.abs(x) < 10 ? String(+x.toFixed(2)) : Math.round(x).toLocaleString('en-US')), cellName = k => k.split('|').join(' · ')
const muted = (...t) => h('p', { class: 'muted' }, t), turnsText = t => (t === null ? 'until cancelled' : `${t} turn${t === 1 ? '' : 's'}`)
const sources = f => (f.kind === 'empire' ? 'the whole Empire' : f.kind === 'regions' ? f.regions.join(', ') : f.cells.length > 2 ? `${f.cells.length} cells` : f.cells.map(cellName).join('; '))
const act = (app, type, params) => app.client.submit({ actor: { kind: 'government', country: app.me() }, type, params }).then(renderAll)

export async function ordersCard(app, book) {
  const D = (app.ui.goodsOrder ??= { good: app.rules.goods[0], qty: 100, turns: 1, endless: false, kind: 'empire', regions: [], cells: [] }), map = await app.q('map'), host = h('div')
  const fromOf = () => (D.kind === 'regions' ? { kind: 'regions', regions: D.regions } : D.kind === 'group' ? { kind: 'group', cells: D.cells } : { kind: 'empire' })
  const set = x => { Object.assign(D, x); return draw() }, flip = (key, x) => set({ [key]: D[key].includes(x) ? D[key].filter(y => y !== x) : [...D[key], x] })
  async function draw() {
    const s = await app.q('orderSheet', { country: app.me(), good: D.good, qty: D.qty, from: fromOf() }), most = Math.max(0, ...s.regions.map(r => r.available)), by = Object.fromEntries(s.regions.map(r => [r.id, r]))
    const top = s.obliged > 0 ? Math.ceil(1.5 * s.obliged) : Math.max(100, Math.ceil(s.quote.available), D.qty); if (D.qty > top) { D.qty = top; return draw() }      // with goods owed: at most 150% of all that is owed (designer 2026-12-29)
    D.regions = D.regions.filter(r => by[r]); D.cells = D.cells.filter(k => s.cells.some(c => c.key === k))
    const tick = (key, id, label) => h('label', { class: 'deb-check' }, h('input', { type: 'checkbox', checked: D[key].includes(id), onchange: () => flip(key, id) }), label), line = (label, ...kids) => h('div', { class: 'bf-field' }, h('div', { class: 'bf-label' }, label), h('div', null, kids))
    const why = !(D.qty > 0) ? 'Set an amount above 0.' : D.kind === 'regions' && !D.regions.length ? 'Choose at least one Region.' : D.kind === 'group' && !D.cells.length ? 'Choose at least one cell.' : null, q = s.quote, turns = D.endless ? null : D.turns
    const makers = s.cells.filter(c => c.available > 0 || D.cells.includes(c.key))
    host.replaceChildren(h('div', { class: 'ord-cols' }, h('div', null,
      line('Good', h('select', { id: 'order-good', 'aria-label': 'Good', onchange: e => set({ good: e.target.value }) }, app.rules.goods.map(g => h('option', { value: g, selected: g === D.good }, g)))),
      line('Amount a turn', slider({ min: 0, max: top, label: 'Amount a turn' }, D.qty, qty => set({ qty }), 'order-qty')),
      line('For how long', D.endless ? null : slider({ min: 1, max: Math.max(20, D.turns), unit: 'turns', label: 'Turns' }, D.turns, t => set({ turns: Math.round(t) }), 'order-turns'), h('label', null, h('input', { type: 'checkbox', checked: D.endless, onchange: e => set({ endless: e.target.checked }) }), ' until cancelled')),
      line('Buy from', h('div', { class: 'bf-options bf-inline' }, [['empire', 'The whole Empire'], ['regions', 'Chosen Regions'], ['group', 'Chosen cells']].map(([kind, l]) => h('label', null, h('input', { type: 'radio', name: 'order-from', checked: D.kind === kind, onchange: () => set({ kind }) }), ` ${l}`))),
        D.kind === 'regions' ? h('div', { class: 'deb-checks' }, s.regions.map(r => tick('regions', r.id, `${r.id} (${num(r.available)})`))) : null,
        D.kind === 'group' ? (makers.length ? h('div', { class: 'deb-checks' }, makers.map(c => tick('cells', c.key, `${cellName(c.key)} (${num(c.available)})`))) : muted(s.recorded ? `No cell of yours has ${D.good} to sell now.` : 'What each cell can sell is known after the first turn.')) : null)),
    h('div', null, minimap(map, app.me(), new Set(D.regions), { width: 300, height: 200, tint: r => (D.kind === 'regions' && D.regions.includes(r) ? undefined : most > 0 && by[r]?.available > 0 ? ramp(1 - by[r].available / most) : null), label: r => `${r}: ${num(by[r]?.available ?? 0)} ${D.good} for sale`, onRegion: r => { if (by[r]) { D.kind = 'regions'; flip('regions', r) } } }),
      muted('Green Regions have the most to sell, red ones little, grey ones nothing. Orange: chosen. Click a Region to choose it.')),
    h('div', { class: 'ord-sum' }, h('table', { class: 'grid mini' }, h('tbody', null, [['In your stock now', `${num(s.stock)}${s.incoming > 0 ? `, and ${num(s.incoming)} more on order` : ''}`], s.obliged > 0 ? ['You have promised', num(s.obliged)] : null, ['For sale there now', num(q.available)], ['Price', q.price === null ? (why ? '\u2014' : 'nobody sells it') : `${num(q.price)} each`],
        ['One turn would buy', `${num(q.bought)} of ${num(D.qty)} for ${num(q.cost)}`], ['In all', turns === null ? 'every turn until cancelled' : `up to ${num(D.qty * turns)} in ${turnsText(turns)}, ${q.bought > 0 ? `about ${num(q.cost * turns)} at this price` : 'nothing to buy now'}`], ['In the Ledger', num(s.ledger)]].filter(Boolean).map(([a, b]) => h('tr', null, h('td', null, a), h('td', null, b))))),
      q.bought < D.qty - 0.5 && !why ? h('p', { class: 'bd-bad' }, 'The sellers do not have that much now. The order buys what there is every turn; a turn that bought less is not made up for.') : null, q.cost > s.ledger ? h('p', { class: 'bd-bad' }, 'The Ledger can not pay all of it now. The order buys what its place in the spending priorities leaves for it.') : null,
      why ? h('p', { class: 'bf-why' }, why) : null, h('button', { id: 'order-place', class: 'yes', disabled: !!why, onclick: () => act(app, 'placePurchaseOrder', { good: D.good, qty: D.qty, turns, from: fromOf() }) }, 'Place the order')))) }
  await draw()
  return card('Orders for goods', muted('Goods bought here go to the Government\u2019s stock. The money goes to the sellers.'), host,
    book.orders.length ? table([{ key: 'good', label: 'Order', render: o => (o.auto ? h('span', { title: 'Placed by itself for goods you have promised. It follows what is still missing. Cancel it to buy nothing for them.' }, `${o.good} (for your promises)`) : o.good) }, { key: 'qty', label: 'a turn', num: true, render: o => num(o.qty) }, { key: 'turns', label: 'still runs', sort: o => o.turns ?? Infinity, render: o => turnsText(o.turns) }, { key: 'from', label: 'from', sort: o => sources(o.from), render: o => sources(o.from) },
      { key: 'last', label: 'last turn', sort: o => o.last?.bought ?? 0, render: o => (o.last ? h('span', { class: o.last.bought < o.last.qty - 0.5 ? 'bd-bad' : 'bd-ok' }, `${num(o.last.bought)} of ${num(o.last.qty)} for ${num(o.last.spent)}`) : 'starts this turn') }, { key: 'bought', label: 'so far', num: true, render: o => `${num(o.bought)} for ${num(o.spent)}` },
      { key: 'id', label: '', render: o => h('button', { class: 'no', title: 'Stop buying; what was bought stays yours', onclick: () => act(app, 'cancelPurchaseOrder', { id: o.id }) }, 'Cancel') }], book.orders) : muted('No orders are running.')) }
