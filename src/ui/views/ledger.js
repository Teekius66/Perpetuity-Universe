// ui/views/ledger.js — the Government ledger in Polity > Government (ui__kb): last turn's income and spending, and the list of what the Government pays, in order. Every change of the list applies at once.
import { h, card, table, fmt } from '../dom.js'
import { renderAll } from '../app.js'
import { scopeLabel } from '../scope.js'
const num = x => (Math.abs(x) > 0 && Math.abs(x) < 10 ? String(+x.toFixed(2)) : Math.round(x).toLocaleString('en-US')), pct = x => (x > 0 && x < 0.01 ? '<1%' : `${Math.round(x * 100)}%`)
const words = s => { const t = String(s).replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase(); return t[0].toUpperCase() + t.slice(1) }
const muted = (...t) => h('p', { class: 'muted' }, t)
const LABEL = { tax: 'Taxes', tariffs: 'State tariffs, external', internalTariffs: 'State tariffs, internal', loans: 'New loans', bandSales: 'Goods sold to hold prices down', governmentSell: 'Goods sold by order', mint: 'Coins minted', merger: 'Merger with another Country', debt: 'Interest on debts', subsidies: 'Production subsidies', priceBands: 'Goods bought to hold prices up',
  warehouses: 'Upkeep of warehouses', persuasion: 'Standing persuasion', promises: 'Promises made in debates', orders: 'Orders for goods', upkeep: 'Upkeep of the administration', standingSubsidy: 'Subsidy for the standing army', scopeSpending: 'Standing payments to groups', settlers: 'Payments to settlers', landClaims: 'Land claims', alliances: 'Upkeep of alliances',
  grantWealth: 'Money granted by order', fundIncentive: 'Money for a change of trade', governmentBuy: 'Goods bought by order', persuade: 'Persuasion in debates', constructTradeInfra: 'Trade infrastructure', buildWarehouse: 'Warehouses built', buildWorkshops: 'Workshops built', improveRelations: 'Gifts to other Countries', giftsReceived: 'Gifts from other Countries', performRitual: 'Rituals', other: 'Other' }
export const flowLabel = id => LABEL[id] ?? (id.startsWith('buy:') ? `Standing purchase of ${id.slice(4)}` : words(id))

const share = (key, of) => ({ key, label: 'share', num: true, sort: r => r.value ?? r.paid, render: r => pct(of > 0 ? (r.value ?? r.paid) / of : 0) })
const when = last => (last.estimate ? 'No turn is on record yet. This is an estimate for the coming turn with your current laws and orders.' : null)

export function ledgerCard({ last }) {
  const side = (title, rows) => { const total = rows.reduce((s, r) => s + r.value, 0)
    return h('div', null, table([{ key: 'id', label: title }, { key: 'value', label: 'amount', num: true, render: r => num(r.value) }, share('share', total)], rows.map(r => ({ ...r, id: flowLabel(r.id) })), { id: `ledger:${title}`, empty: 'nothing' }), h('p', null, h('b', null, `${title} in total: ${num(total)}`))) }
  return card('Income and spending', last.estimate ? muted(when(last)) : null, h('p', null, `${last.estimate ? 'The Ledger would go' : 'Last turn the Ledger went'} from ${num(last.start)} to ${num(last.end)}.`), h('div', { class: 'led-cols' }, side('Income', last.in), side('Spending', last.out))) }

/** What the tax law brought in: how much of what it asks, by which tax, and who paid. */
export function taxCard({ last }) {
  const t = last.tax, title = 'Taxes received'; if (!t) return card(title, last.estimate ? muted(when(last)) : null, muted('No taxes: no tax law asks for any, or nobody had sales or wealth to tax.'))
  const all = t.paid + t.tariffs + t.internalTariffs, lost = [['Out of the Government\u2019s reach (more Control collects it)', t.uncollected.control], ['Refused by protesting people', t.uncollected.refused], ['Not there in cash', t.uncollected.cash]].filter(([, v]) => v > 0.5)
  const paid = { key: 'paid', label: 'paid', num: true, render: r => num(r.paid) }, who = (label, rows) => h('div', null, table([{ key: 'id', label }, paid, { key: 'due', label: 'required', num: true, render: r => num(r.due) }, share('share', t.paid), { key: 'burden', label: 'of their income', num: true, sort: r => r.paid / (r.income || 1), render: r => (r.income > 0 ? pct(r.paid / r.income) : '\u2014') }], rows, { id: `tax:${label}`, page: 12 }))
  return card(title, last.estimate ? muted(when(last)) : null, h('p', null, h('b', null, `${num(all)} ${last.estimate ? 'expected' : 'received last turn'}`), t.due > 0 ? `. The tax law asks ${num(t.due)}; ${pct(t.paid / t.due)} of it is collected.` : '.'),
    h('div', { class: 'led-cols' }, h('div', null, table([{ key: 'id', label: 'Tax' }, { key: 'value', label: 'received', num: true, render: r => num(r.value) }, share('share', all)], [{ id: 'On sales', value: t.market }, { id: 'On wealth', value: t.wealth }, { id: LABEL.tariffs, value: t.tariffs }, { id: LABEL.internalTariffs, value: t.internalTariffs }], { id: 'tax:kinds' })),
      lost.length ? h('div', null, table([{ key: 'id', label: 'Not collected' }, { key: 'value', label: 'amount', num: true, render: r => num(r.value) }, share('share', t.due)], lost.map(([id, value]) => ({ id, value })), { id: 'tax:lost' })) : null),
    h('div', { class: 'led-cols led-wide' }, who('Estate', t.estates), who('Nation', t.nations), who('Region', t.regions))) }

const scopeText = p => (p.scope ? (p.scope.kind === 'group' ? `${p.scope.cells.length} chosen cells` : scopeLabel(p.scope)) : [p.cell?.split('|').join(' · '), p.nation, p.estate, p.region].filter(Boolean).join(' · '))
function lineTitle(l, { promises, orders }) {
  const o = l.id.startsWith('order:') ? orders.find(x => `order:${x.id}` === l.id) : null; if (o) return h('b', null, `Order: ${num(o.qty)} ${o.good} a turn`)
  const p = l.id.startsWith('promise:') ? promises.find(x => `promise:${x.id}` === l.id) : null
  if (p) return [h('b', null, `Promise: ${num(p.total)} ${p.unit === 'wealth' ? 'money' : p.unit} to ${scopeText(p.params)}`), h('div', { class: 'bd-bad' }, `${num(p.owed)} still owed, since turn ${p.since}`)]
  return h('b', null, l.target.kind === 'item' ? flowLabel(l.id) : `Payments to ${l.target.kind === 'group' ? 'chosen cells' : scopeLabel(l.target)}`) }

/** The Government's obligations as dials: order by drag and drop or arrows, a guaranteed amount, and a share of what is left once every guaranteed amount is paid. */
export function obligationsCard(app, b) {
  const lines = b.lines.map(l => ({ ...l })), at = { from: null }
  const apply = async (reserve = b.reserve) => {
    const kept = 100 - lines.reduce((s, l) => s + l.share, 0), entries = lines.map((l, i) => ({ ...l.entry, floor: l.floor, priority: i + 1, surplusWeight: l.share }))
    if (kept > 1e-6 && kept < 100 - 1e-6) entries.push({ target: { kind: 'item', id: 'keep' }, floor: 0, priority: lines.length + 1, surplusWeight: kept })
    await app.client.submit({ actor: { kind: 'government', country: app.me() }, type: 'setSpendingDial', params: { entries, reserve, sink: b.sink } }); await renderAll() }
  const move = (i, j) => { if (j < 0 || j >= lines.length || i === j) return; lines.splice(j, 0, ...lines.splice(i, 1)); return apply() }
  const setShare = (l, v) => { const others = lines.filter(x => x !== l), rest = others.reduce((s, x) => s + x.share, 0), room = 100 - v
    if (rest > room) for (const x of others) x.share *= room / rest                             // the others give way in proportion
    l.share = v; if (l.owed && l.floor === null) l.floor = 0; return apply() }                  // a line paid in full has no use for a share
  const add = id => { if (!id || lines.some(l => l.id === id)) return; const target = { kind: 'item', id }; lines.push({ id, target, entry: { target }, floor: 0, share: 0 }); return apply() }
  const row = (l, i) => { const out = h('output', null, `${Math.round(l.share)}%`)
    return h('div', { class: 'dialrow led-line', ondragover: e => { if (at.from !== null) { e.preventDefault(); e.currentTarget.classList.add('drop') } }, ondragleave: e => e.currentTarget.classList.remove('drop'), ondrop: e => { e.preventDefault(); e.currentTarget.classList.remove('drop'); const from = at.from; at.from = null; if (from !== null) move(from, i) } },
      h('span', { class: 'led-grip', draggable: 'true', title: 'Drag to change the order', ondragstart: e => { at.from = i; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', l.id) }, ondragend: () => { at.from = null } }, '\u2630'), h('span', { class: 'led-rank' }, i + 1),
      h('button', { title: 'Pay earlier', disabled: i === 0, onclick: () => move(i, i - 1) }, '↑'), h('button', { title: 'Pay later', disabled: i === lines.length - 1, onclick: () => move(i, i + 1) }, '↓'), h('div', { class: 'led-name' }, lineTitle(l, b)),
      h('label', { title: l.owed ? 'Paid in the order of the list. Leave it empty to pay all that is due.' : 'Paid in the order of the list.' }, 'Guaranteed ', h('input', { type: 'number', min: 0, value: l.floor === null ? '' : +l.floor.toFixed(2), placeholder: 'all due', onchange: e => { const v = e.target.value; l.floor = v === '' ? (l.owed ? null : 0) : Math.max(0, +v); return apply() } })),
      h('label', { title: 'Its part of what is left after all guaranteed amounts' }, 'Share of the rest ', h('input', { type: 'range', min: 0, max: 100, value: l.share, oninput: e => { out.textContent = `${e.target.value}%` }, onchange: e => setShare(l, +e.target.value) }), ' ', out),
      h('span', { class: l.grant < l.need - 0.5 ? 'bd-bad' : 'bd-ok' }, `gets ${num(l.grant)} of ${num(l.need)}`), l.last ? h('span', { class: 'muted' }, `last turn ${num(l.last.paid)} of ${num(l.last.due)}`) : null,
      l.owed ? null : h('button', { title: 'Remove this line', onclick: () => { lines.splice(i, 1); return apply() } }, '✕')) }
  const have = new Set(lines.map(l => l.id)), offer = [['standingSubsidy', flowLabel('standingSubsidy')], ...app.rules.goods.map(g => [`buy:${g}`, flowLabel(`buy:${g}`)])].filter(([id]) => !have.has(id))
  return card('Obligations and spending priorities', muted('Paid from the top down out of the Ledger as it stands at the start of the turn. Changes apply at once. Moving a slider pays that line by share instead of in full.'),
    lines.length ? lines.map(row) : muted('The Government owes nothing and has no standing spending.'), h('p', null, `Kept in the Ledger: ${fmt(Math.round(b.kept))}% of the rest.`),
    h('div', { class: 'row' }, h('label', { title: 'Only interest, warehouses and upkeep may use this money' }, 'Reserve that spending may not touch ', h('input', { type: 'number', min: 0, value: b.reserve, onchange: e => apply(Math.max(0, +e.target.value)) })),
      h('select', { title: 'Add a standing payment', onchange: e => add(e.target.value) }, h('option', { value: '' }, 'Add a standing payment…'), offer.map(([id, label]) => h('option', { value: id }, label))))) }
