// ui/vetoBars.js — why people refuse a law or an order (ui__kb, Laws: Reasons of a refusal): one bar per cell. The bar is as long as what stands against it; green is what makes them let it pass, red is what is missing.
import { h } from './dom.js'
import { app } from './app.js'
import { RIGHT, VETO_LEVEL } from '../client/lawWords.js'

const FACTOR = {
  start: ['Trust everyone starts with', 'The same for all people and all laws.'],
  burden: ['Others carry the burden too', 'Grows when the law costs others more than it costs them.'],
  crisis: ['It answers a crisis', 'Grows with the grievance the law is made against.'],
  exposure: ['They suffer from this need themselves', 'Grows with their own grievance the law is made against.'],
  relief: ['What the law gives them', 'Taxes, duties and losses they are spared, or rights they gain.'],
  war: ['There is a war', 'They let calls to arms pass more easily, the more so the better they think of you.'],
  least: ['How sure they have to be', 'The same for all people and all laws.'],
  cost: ['What the law costs them', 'Taxes, duties and losses it brings them, measured by what they have. Ask for less to make it smaller.'],
  treasury: ['Your treasury could pay instead', 'Grows with the money you hold.'] }
const pct = x => `${+(x * 100).toFixed(1)}%`, who = k => k.split('|').join(' \u00b7 ')
/** The Vetoes of these domains by name, each a text of its own (Localization). */
export const vetoNames = domains => domains.map((d, i) => [i ? ', ' : '', h('span', null, RIGHT[`Veto.${d}`]?.name ?? d)])

/** One cell: its bar, what is missing, and every factor. */
export function vetoBar(x) {
  const line = (f, sign) => h('tr', null, h('td', { title: FACTOR[f.id][1] }, FACTOR[f.id][0]), h('td', { class: `num ${sign > 0 ? 'deb-ok' : 'deb-lack'}` }, `${sign > 0 ? '+' : '\u2212'}${pct(f.value)}`)), full = Math.max(x.need, 1e-9)
  return h('div', { class: 'veto-cell' }, h('div', { class: 'veto-head' }, h('b', null, who(x.cell)), x.vetoes.length ? h('span', { class: 'muted' }, x.vetoes.map((v, i) => [i ? ', ' : '', vetoNames([v.domain]), ' (', h('span', null, VETO_LEVEL[v.level] ?? v.level), ')'])) : null, x.gap > 0 ? h('span', { class: 'deb-lack' }, `${pct(x.gap)} missing`) : h('span', { class: 'deb-ok' }, 'They agree')),
    h('div', { class: 'veto-bar', title: `In favour ${pct(x.need - x.gap)} of the ${pct(x.need)} needed` }, x.pro.map(f => h('div', { class: `veto-pro veto-${f.id}`, title: `${FACTOR[f.id][0]}: ${pct(f.value)}`, style: { width: `${100 * Math.min(1, f.value / Math.max(full, x.pro.reduce((s, p) => s + p.value, 0)))}%` } })), x.gap > 0 ? h('div', { class: 'veto-gap', title: `${pct(x.gap)} missing`, style: { width: `${100 * x.gap / full}%` } }) : null),
    h('details', null, h('summary', null, 'All factors'), h('table', { class: 'grid mini' }, h('tbody', null, x.pro.map(f => line(f, 1)), x.con.map(f => line(f, -1)))))) }

let open = false      // stays open while the law is changed
/** "Why they refuse": worked out when it is opened. `order` = {type, params, …} of the player's Government, `cells` = who refuses. */
export function whyRefused(order, cells) {
  const keys = cells.filter(k => k.includes('|')); if (!keys.length) return null
  const box = h('div', { class: 'deb-scroll' }), fill = async () => { const list = await app.q('whyRefused', { order: { actor: { kind: 'government', country: app.me() }, ...order }, cells: keys })
    box.replaceChildren(h('p', { class: 'muted' }, 'The bar is as long as what stands against it. Green is what makes them let it pass, red is what is missing. Without red they do not refuse. The nearest to agreeing come first.'), ...list.map(vetoBar)) }
  if (open) fill()
  return h('details', { class: 'veto-why', open, ontoggle: e => { if (e.target.open === open && box.childNodes.length) return; open = e.target.open; if (open) fill() } }, h('summary', null, 'Why they refuse'), box) }
