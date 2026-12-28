// ui/views/breakdown.js — what makes up the needs, the Opinion and the income of a cell, a Region or the Empire (ui__kb, Scope Breakdown). Drawn in the right window: the docked cards, and the global Scope on the Map and in Polity > Estates.
import { h, bar, fmt } from '../dom.js'
import { select } from '../app.js'
const NAMES = { subsistence: 'Subsistence', comfort: 'Comfort', luxury: 'Luxury', identity_autonomy: 'Identity and autonomy', solidarity: 'Solidarity', purpose_meaning: 'Purpose', faith_cosmology: 'Faith', security: 'Security', excellence: 'Excellence', superiority: 'Superiority', pleasure: 'Pleasure', fairness: 'Fairness' }
const WHY = { stock: 'sold out', money: 'could not afford', barred: 'no market access', foreign: 'foreign goods they may not buy' }
export const needName = id => NAMES[id] ?? id
const name = needName, num = x => (x > 0 && x < 10 ? String(+x.toFixed(1)) : Math.round(x).toLocaleString('en-US')), pct = x => (x > 0 && x < 0.01 ? '<1%' : x > 0.99 && x < 1 - 1e-6 ? '>99%' : `${Math.round(x * 100)}%`)
const signed = x => `${x > 0 ? '+' : '\u2212'}${Math.abs(x).toFixed(Math.abs(x) < 0.01 ? 3 : 2)}`
const MET = 0.995
// what the player opened or closed survives re-renders (UI-local, as for cards)
const opened = new Map()
function fold(key, title, body, open = false) {
  const el = h('details', { class: 'bd-fold', open: opened.get(key) ?? open }, h('summary', null, title), body)
  el.addEventListener('toggle', () => opened.set(key, el.open)); return el }
/** Title of the card that holds the breakdown of the global Scope. */
export const breakdownTitle = f => `Needs, opinion and income · ${[f.nation, f.estate, f.region].filter(Boolean).join(' · ') || 'Empire'}`
const muted = (...t) => h('p', { class: 'muted' }, t)
const line = (label, value, cls = '') => h('tr', null, h('td', null, label), h('td', { class: `num ${cls}` }, value))

function item(i) {
  const share = i.required > 0 ? i.received / i.required : 1, got = Object.entries(i.got).filter(([, q]) => q > 0).sort((a, b) => b[1] - a[1])
  const notes = [...(i.goods.length > 1 ? got.map(([g, q]) => `${g} ${num(q)}`) : []), i.granted > 0 ? `${num(i.granted)} granted in kind` : null].filter(Boolean)
  const missing = Object.entries(i.missing).filter(([, q]) => q >= 0.05).sort((a, b) => b[1] - a[1]).map(([w, q]) => `${num(q)} ${WHY[w] ?? w}`)
  return h('tr', null, h('td', null, i.goods.join(' or '), notes.length ? h('div', { class: 'muted' }, notes.join(' · ')) : null, share < MET && missing.length ? h('div', { class: 'bd-bad' }, `Missing: ${missing.join(', ')}`) : null),
    h('td', { class: `num ${share < MET ? 'bd-bad' : 'bd-ok'}` }, `${num(i.received)} / ${num(i.required)}`), h('td', { class: 'num' }, pct(share))) }
const causes = n => [...n.up.map(x => line(x.label, `+${pct(x.value)}`, 'bd-bad')), ...n.down.map(x => line(x.label, `\u2212${pct(-x.value)}`, 'bd-ok'))]
function need(n) {
  const material = n.kind === 'material', level = material ? h('span', { class: n.satisfaction < MET ? 'bd-bad' : 'bd-ok' }, `${pct(n.satisfaction)} met`) : null
  const body = material
    ? (n.items ? h('table', { class: 'grid mini' }, h('tr', null, h('th', null, 'Consumed'), h('th', { class: 'num' }, 'got / required'), h('th', null)), n.items.map(item)) : muted('Amounts appear after the next turn is played.'))
    : [n.required > 0 ? h('p', null, `Delivered ${num(n.delivered)} of ${num(n.required)} required.`) : null,
      n.up.length || n.down.length ? h('table', { class: 'grid mini' }, h('tr', null, h('th', null, 'Raised or eased by'), h('th', { class: 'num' }, 'shortfall')), causes(n)) : muted('Nothing raises it at the moment.')]
  return fold(`need:${n.id}`, h('span', { class: 'bd-head' }, h('b', null, name(n.id)), level, h('span', { class: 'muted' }, 'grievance ', bar(n.grievance, { tone: 'bad' }), ` ${pct(n.grievance)}`)),
    [body, n.worst?.grievance > 0.005 ? h('p', { class: 'muted' }, 'Worst: ', h('a', { class: 'link', onclick: () => select('cell', n.worst.key) }, n.worst.key.split('|').join(' ')), ` (grievance ${pct(n.worst.grievance)})`) : null], n.id === 'subsistence' && n.satisfaction < MET) }
function needs(b) {
  const live = b.needs.filter(n => n.status === 'live'), names = s => b.needs.filter(n => n.status === s).map(n => name(n.id)).join(', '), off = names('off'), none = names('none')
  return [live.map(need), off ? muted(`Switched off in the current balance numbers: ${off}.`) : null, none ? muted(`Not simulated yet: ${none}.`) : null] }

function opinion(o) {
  const list = (title, rows, cls) => [h('tr', { class: 'sect' }, h('td', { colspan: 2 }, title)), rows.length ? rows.map(x => line(x.label, signed(x.value), cls)) : h('tr', null, h('td', { colspan: 2, class: 'muted' }, 'none'))]
  return [h('table', { class: 'grid mini' }, list('Raised most by', o.up, 'bd-ok'), list('Lowered most by', o.down, 'bd-bad')), o.more ? muted(`${o.more} smaller causes not listed.`) : null] }

function income(i, whole) {
  if (!i) return muted('Income appears after the next turn is played.')
  const share = v => (i.total > 0 ? `${num(v)} (${pct(v / i.total)})` : num(v)), t = i.tax, sect = x => h('tr', { class: 'sect' }, h('td', { colspan: 2 }, x)), top = i.sales.slice(0, 5), rest = i.sales.slice(5)
  return [h('table', { class: 'grid mini' }, sect('Earned last turn'), top.map(s => line(`${s.good} sold`, share(s.value))), rest.length ? line(`${rest.length} other goods sold`, share(rest.reduce((a, s) => a + s.value, 0))) : null, i.received.map(r => line(r.label, share(r.value))), h('tr', null, h('td', null, h('b', null, 'Income')), h('td', { class: 'num' }, h('b', null, num(i.total)))),
      sect('Taxes'), h('tr', null, h('td', null, h('b', null, 'Taxes paid')), h('td', { class: 'num' }, h('b', null, `${num(t.paid)} (${t.ofIncome == null ? '\u2014' : pct(t.ofIncome)} of income)`))),
      line('Required by law', num(t.due), t.due - t.paid > 0.5 ? 'bd-bad' : ''), t.market > 0 ? line('  of it on sales', num(t.market)) : null, t.wealth > 0 ? line('  of it on wealth', num(t.wealth)) : null, !whole && t.ofRevenue != null ? line('Share of the Country\u2019s tax revenue', pct(t.ofRevenue)) : null,
      sect('Other spending'), i.spent.map(s => line(s.label, share(s.value))), i.requisition > 0 ? line('Goods taken by the Government (base value)', num(i.requisition)) : null, i.borrowed > 0 ? line('Newly borrowed', num(i.borrowed)) : null, i.lent > 0 ? line('Newly lent', num(i.lent)) : null),
    muted('Percentages are of income. Grants by order and resettlement are not counted.', i.unrecorded ? ` ${i.unrecorded} new cell(s) have no record yet.` : '')] }

/** The three breakdowns of one scope. `scope` = {country?, nation?, estate?, region?}. */
export async function breakdown(app, scope) {
  const b = await app.q('breakdown', scope); if (!b.cells) return muted('No people here.')
  const whole = !scope.nation && !scope.estate && !scope.region
  return h('div', { class: 'breakdown' }, fold('needs', h('b', null, 'Needs'), needs(b), true),
    fold('opinion', h('span', { class: 'bd-head' }, h('b', null, 'Opinion of the Government'), bar(b.opinion.value, { min: -1, max: 1, signed: true, tone: b.opinion.value < 0 ? 'bad' : 'ok' }), fmt(b.opinion.value)), opinion(b.opinion), true),
    fold('income', h('span', { class: 'bd-head' }, h('b', null, 'Income and taxes'), b.income ? h('span', { class: 'muted' }, num(b.income.total)) : null), income(b.income, whole), true)) }
