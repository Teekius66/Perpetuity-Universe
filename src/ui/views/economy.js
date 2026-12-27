// ui/views/economy.js — Economy workspace: Pools | Goods & Prices | Trade | Trade Zones | Flow | Ledger & Credit | Money. Read-only: Economics has no controls; its levers are Polity/Apparatus Events.
import { h, card, tabs, table, fmt, bar, kv, badge } from '../dom.js'
import { renderAll } from '../app.js'
import { render as goodsView, goodsFiltersShown } from './goods.js'
import { render as tradeView, tradeShown } from './trade.js'
/** The right window belongs to the tab, not to the selection. */
export const filtersInDock = u => goodsFiltersShown(u) || tradeShown(u)
export { tradeShown as halfDock } from './trade.js'
const TABS = ['Pools', 'Goods & Prices', 'Trade', 'Trade Zones', 'Flow', 'Ledger & Credit', 'Money']
/** The page is as wide as its widest table, so that boxes reach as far as the tables in them; `#main` scrolls. */
export async function render(app) { return h('div', { style: { minWidth: 'min-content' } }, await view(app)) }
async function view(app) {
  const u = app.ui, tab = u.tab.Economy ?? 'Pools', e = await app.q('economy', { country: app.me() }), head = h('div', { class: 'row toolbar' }, tabs(TABS, tab, async t => { u.tab.Economy = t; await renderAll() }))
  if (tab === 'Pools') { const mx = Math.max(1, ...e.pools.map(p => p.total))
    return h('div', null, head, card('Labour Pools (committed = Bureaucrats/armies/retinues; free = production)', table([{ key: 'id', label: 'pool' }, { key: 'kind', label: 'kind' }, { key: 'total', label: 'total', num: true }, { key: 'bar', label: 'free ▮ army / admin', render: p => h('span', { class: 'stackbar', title: `${p.free} free · ${p.committed} committed` }, h('i', { class: 'ok', style: { width: `${(p.free / mx) * 100}%` } }), h('i', { class: 'warn', style: { width: `${(p.committed / mx) * 100}%` } })), sort: p => p.total }, { key: 'working', label: 'working in production', num: true }, { key: 'committed', label: 'army / admin', num: true }, { key: 'idle', label: 'idle', num: true }], e.pools, { sortKey: 'total' }))) }
  if (tab === 'Goods & Prices') return h('div', null, head, await goodsView(app))
  if (tab === 'Trade') return h('div', null, head, await tradeView(app))
  if (tab === 'Trade Zones') return h('div', null, head, card('Zones (hub provinces)', table([{ key: 'hub', label: 'hub' }, { key: 'provinces', label: 'provinces', num: true }, { key: 'owner', label: 'hub owner' }], e.zones)), card('Edges (throughput caps)', table([{ key: 'a', label: 'from' }, { key: 'b', label: 'to' }, { key: 'cap', label: 'cap', num: true }, { key: 'cross', label: 'cross-border', render: r => (r.cross ? badge('cross-border', 'warn') : '') }], e.edges, { empty: 'No edges.', sortKey: 'cap' })))
  if (tab === 'Flow') return h('div', null, head, card('Resolution order (step 3)', h('div', { class: 'flow' }, ['Extraction by pool labour (Timber by forestation)', 'Production runs (recipes, Crafting/Industry)', 'Cross-zone flows (capped by throughput and treaty axes), price from post-flow balances', 'Consumption cascade: subsistence → comfort → luxury (spillover only after the tier below is met)', 'Taxation and Duties', 'Debt service and credit clearing', 'Teaching (the only pool conversion)', 'Ledger update'].flatMap((x, i) => [i ? h('b', null, '→') : null, h('span', { title: `Step ${i + 1} of the resolution order` }, x)])), kv({ 'Output value last turn (your provinces)': e.lastOutput })))
  if (tab === 'Ledger & Credit') return h('div', null, head, card('Government Ledger', kv({ Ledger: e.ledger })), card(`Identified obligations (${e.obligations.length})`, e.obligations.length ? table([{ key: 'id', label: 'id' }, { key: 'creditor', label: 'creditor' }, { key: 'debtor', label: 'debtor' }, { key: 'principal', label: 'principal', num: true, render: o => fmt(o.principal, 1) }, { key: 'arrears', label: 'arrears', num: true, render: o => fmt(o.arrears ?? 0, 1) }], e.obligations) : h('p', { class: 'muted' }, 'No debts: every claim is between named cells (no anonymous credit).')))
  return h('div', null, head, card('Money', kv({ 'Price level': e.priceLevel, 'Coin supply': Math.round(e.coinage.supply), 'Last trade volume': Math.round(e.coinage.lastVolume), 'Reference ratio': e.coinage.ratio0 })))
}
