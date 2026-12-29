// ui/views/goods.js — Economy › Goods & Prices (ui__kb, Workspace Specs): Balance | Supply & Demand | Trade (views/trade.js). Every number is a query's (`balance`, `goodsBreakdown`, `goodsUsers`, `goodDemand`, `goodsMap`).
import { h, card, tabs, table, badge, bar, fmt } from '../dom.js'
import { minimap } from '../minimap.js'
import { recipeTables } from '../../client/workshopPlan.js'
import { renderAll, openDraft } from '../app.js'
import * as laws from './laws.js'
import { openWorkshops } from './workshops.js'
import { render as tradeView } from './trade.js'
const VIEWS = ['Balance', 'Supply & Demand', 'Trade'], n0 = x => Math.round(x).toLocaleString('en')
/** A quantity that is small but not zero never reads as 0. */
export const qty = x => (x > 0 && x < 0.5 ? '<1' : n0(x))
const TONE = { decent: 'ok', short: 'warn', starvation: 'bad', 'severe shortage': 'bad' }
const WHY = { stock: 'sold out', money: 'cannot afford it', barred: 'barred from the market', foreign: 'foreign goods they may not buy' }
const TIER = { subsistence: 'Subsistence', comfort: 'Comfort', luxury: 'Luxury' }
const BY = { cell: 'Cell', nation: 'Nation', estate: 'Estate', region: 'Region' }

/** Stock with last turn's balance in brackets: green for a surplus, red for a shortage. */
export const stockCell = g => h('span', { title: 'In brackets: the balance of last turn, supply minus demand and minus what trade took away' }, n0(g.stock), g.diff ? h('b', { class: g.diff > 0 ? 'green' : 'red' }, ` (${g.diff > 0 ? '+' : '−'}${n0(Math.abs(g.diff))})`) : null)

const signed = x => `${x > 0 ? '+' : x < 0 ? '−' : ''}${qty(Math.abs(x))}`
const tone = x => (Math.abs(x) < 0.5 ? '' : x > 0 ? 'green' : 'red')
const colour = x => h('b', { class: tone(x) }, signed(x))

/** Balance and Supply & Demand, whose Regions and minimap sit in the right window. */
export const goodsFiltersShown = u => u.workspace === 'Economy' && u.tab.Economy === 'Goods & Prices' && !tradeOpen(u)
/** Whether the subtab picked is Trade. */
export const tradeOpen = u => u.goods?.view === VIEWS[2]
const stateOf = u => (u.goods ??= { view: VIEWS[0], good: null, regions: new Set(), by: 'cell' })
/** The good picked at the top of Goods & Prices and of Trade (they share it), or null for all goods. */
export const activeGood = app => { const g = stateOf(app.ui).good; return app.rules.goods.includes(g) ? g : null }
const GROUPS = { tier: { raw: 'Raw', semi: 'Semi-processed', light: 'Light', heavy: 'Heavy', transport: 'Transport' }, need: TIER }
/** The goods of a group ('tier:raw', 'need:comfort'), or null for all of them. */
const goodsOf = (rules, group) => { const [kind, id] = (group ?? '').split(':'); return kind === 'tier' ? rules.goods.filter(g => rules.goodTiers[g] === id) : kind === 'need' ? rules.needTiers[id] ?? [] : null }
/** The goods of the picked group while no single good is picked: the `among` of the goods queries. */
export const amongGoods = app => (activeGood(app) ? null : goodsOf(app.rules, stateOf(app.ui).group))
/** <option>s for goods, sorted under their tier. */
export const goodOptions = (rules, goods, picked) => Object.entries(GROUPS.tier).map(([t, label]) => { const list = goods.filter(g => rules.goodTiers[g] === t).sort(); return list.length ? h('optgroup', { label }, list.map(g => h('option', { value: g, selected: g === picked }, g))) : null })
/** Changes the filters and redraws; ticking keeps the place on the page. */
const shower = app => async (patch, { keepScroll = false } = {}) => { Object.assign(stateOf(app.ui), patch); const main = document.getElementById('main'), at = keepScroll ? main?.scrollTop ?? 0 : 0; await renderAll({ quiet: keepScroll }); if (main) main.scrollTop = at }

/** The good filter, held at the top of the page while the rest scrolls. */
export function goodFilter(app, ...more) {
  const show = shower(app), good = activeGood(app), group = stateOf(app.ui).group ?? '', list = goodsOf(app.rules, group) ?? app.rules.goods
  const pick = v => show({ group: v || null, good: good && v && !goodsOf(app.rules, v).includes(good) ? null : good }), kinds = { tier: 'By tier', need: 'By need' }
  return h('section', { class: 'card', style: { position: 'sticky', top: '0', zIndex: '5' } }, h('div', { class: 'row toolbar' },
    h('label', null, 'Goods ', h('select', { id: 'goods-group', onchange: e => pick(e.target.value) }, h('option', { value: '', selected: !group }, 'All goods'), Object.entries(GROUPS).map(([k, m]) => h('optgroup', { label: kinds[k] }, Object.entries(m).map(([v, l]) => h('option', { value: `${k}:${v}`, selected: group === `${k}:${v}` }, l)))))),
    h('label', null, 'Good ', h('select', { id: 'goods-good', onchange: e => show({ good: e.target.value || null }) }, h('option', { value: '', selected: !good }, group ? 'All of them' : 'All goods'), goodOptions(app.rules, list, good))),
    good || group ? h('button', { id: 'goods-all', onclick: () => show({ good: null, group: null }) }, 'All goods') : null, more)) }

/** Shortcuts to the measures that act on goods; the picked good and the ticked Regions are chosen already. */
function measures(app, good, regions) {
  const one = regions.length === 1 ? regions[0] : null, made = good && app.rules.made.includes(good)
  const grant = async () => { const scope = one ? { kind: 'region', region: one } : regions.length ? { kind: 'group', cells: (await Promise.all(regions.map(id => app.q('regionCard', { id })))).flatMap(r => r.cells.map(c => c.key)) } : { kind: 'empire' }; return openDraft('governmentGrant', good ? { good } : {}, { scope }) }
  const go = (id, label, fn, why = null) => h('button', { id: `goods-${id}`, disabled: !!why, title: why, onclick: fn }, label)
  return h('span', { class: 'row', id: 'goods-measures' }, go('requisition', 'Requisition', () => laws.openLaw('duties:Requisition', { good, scope: one ? { region: one } : {} })), go('subsidies', 'Subsidies', () => laws.openLaw('subsidies', { good })), go('grant', 'Grant goods in kind', grant),
    go('workshops', 'Build workshops', () => openWorkshops({ good, regions }), !good || made ? null : `${good} is a raw good: no workshop makes it`)) }

export async function render(app) {
  const G = stateOf(app.ui), show = shower(app), head = h('div', { class: 'row toolbar' }, tabs(VIEWS, G.view, view => show({ view })))
  if (G.view === VIEWS[2]) return h('div', null, head, await tradeView(app))
  const good = activeGood(app), args = { country: app.me(), good, among: amongGoods(app), regions: [...G.regions], by: G.by }, d = await app.q('goodsBreakdown', args)
  const scope = h('span', { class: 'muted' }, d.picked.length < d.regions.length ? `${d.picked.length} of ${d.regions.length} Regions` : 'The whole Empire')
  const acts = measures(app, good, d.picked.length < d.regions.length ? d.picked : [])
  if (G.view !== VIEWS[1]) return h('div', null, head, goodFilter(app, scope, acts), await balance(app, good, show))
  const [users, need, making, balance] = await Promise.all([app.q('goodsUsers', args), good ? app.q('goodDemand', args) : null, app.q('goodsMaking', args), good ? app.q('balance', { country: args.country, regions: args.regions }) : null])
  const by = h('label', null, 'Details by ', h('select', { id: 'goods-by', onchange: e => show({ by: e.target.value }, { keepScroll: true }) }, Object.entries(BY).map(([v, l]) => h('option', { value: v, selected: v === G.by }, l)))), filter = goodFilter(app, by, scope, acts)
  if (!d.recorded) return h('div', null, head, filter, card(null, h('p', { class: 'muted' }, 'Nothing recorded yet: end a turn first.')))
  return h('div', null, head, filter, breakdown(d, good, show), good ? recipe(making, good, show, balance) : recipes(making, args.among, show), who(users, good, G.by), good ? needs(need, good, G.by) : null) }

const PALE = [233, 228, 216], GREEN = [46, 139, 87], RED = [192, 57, 43]
/** Green for more made than spent, red for less; the deeper, the larger. */
const balanceColour = (x, max) => { const to = x > 0 ? GREEN : RED, t = max > 0 ? Math.sqrt(Math.abs(x) / max) : 0; return `rgb(${PALE.map((v, i) => Math.round(v + (to[i] - v) * t))})` }

/** Regions and minimap of Goods & Prices, drawn in the right window (views/dock.js). */
export async function goodsFilters(app) {
  const G = stateOf(app.ui), show = shower(app), good = activeGood(app), me = app.me(), among = amongGoods(app), [d, map, out] = await Promise.all([app.q('goodsBreakdown', { country: me, good, regions: [...G.regions] }), app.q('map'), app.q('goodsMap', { country: me, good, among })])
  for (const r of [...G.regions]) if (!d.regions.includes(r)) G.regions.delete(r)                   // another Country, or a Region that is gone
  const toggle = r => { G.regions.has(r) ? G.regions.delete(r) : G.regions.add(r); return show({}, { keepScroll: true }) }, max = Math.max(0, ...Object.values(out.provinces).map(Math.abs))
  return card('Regions',
    minimap(map, me, new Set(d.picked), { width: 300, height: 220, fill: p => (out.recorded ? balanceColour(out.provinces[p] ?? 0, max) : null), outlined: G.regions, onRegion: r => d.regions.includes(r) && toggle(r) }),
    out.recorded ? h('p', { class: 'muted' }, h('b', { class: 'green' }, 'Green'), good ? `: makes more ${good} than it spends. ` : ': makes more than it spends, by worth. ', h('b', { class: 'red' }, 'Red'), ': spends more than it makes. Workshops and spending are recorded by Region and shared over its provinces by population.') : null,
    h('p', { class: 'muted' }, G.regions.size ? `Showing ${G.regions.size} of ${d.regions.length} Regions, outlined on the map.` : 'Showing the whole Empire. Tick Regions, or click them on the map, to narrow it.'),
    h('div', { class: 'multi', id: 'goods-regions' }, d.regions.map(r => h('label', null, h('input', { type: 'checkbox', value: r, checked: G.regions.has(r), onchange: () => toggle(r) }), r))),
    h('button', { id: 'goods-empire', disabled: !G.regions.size, title: 'Clear the ticks: every Region of the Empire', onclick: () => show({ regions: new Set() }, { keepScroll: true }) }, 'Whole Empire')) }

async function balance(app, good, show) {
  const all = await app.q('balance', { country: app.me(), regions: [...stateOf(app.ui).regions] }), among = amongGoods(app), rows = all.filter(g => (good ? g.id === good : !among || among.includes(g.id)))
  return card(good ?? 'Goods',
    h('p', { class: 'muted' }, 'Supply and demand are last turn’s. Supply is what was made here plus what trade brought in. The balance is supply minus demand and minus what trade took away. Point at a number to see its parts. Demand is what the people and armies need plus what workshops used up. Price is the average of the trade zones of the Regions shown. Click a good for its details.'),
    table([{ key: 'id', label: 'good' }, { key: 'tier', label: 'tier' }, { key: 'stock', label: 'stock', num: true, render: stockCell }, { key: 'supply', label: 'supply', num: true, render: g => h('span', { title: `made here ${n0(g.production)}\nbrought by trade ${n0(g.arrived)}` }, n0(g.supply)) }, { key: 'demand', label: 'demand', num: true, render: g => n0(g.demand) }, { key: 'diff', label: 'balance', num: true, render: g => h('span', { title: `supply ${n0(g.supply)}\ndemand ${n0(g.demand)}\ntaken away by trade ${n0(g.sent)}` }, colour(g.diff)) }, { key: 'price', label: 'average price', num: true }], rows,
      { sortKey: 'demand', onRow: g => show({ view: VIEWS[1], good: g.id }), empty: 'None of it was stored, made or needed here.' })) }

/** One row per good; the active good alone once one is picked. */
function breakdown(d, good, show) {
  const flow = k => ({ key: k, label: `${k} trade`, num: true, render: r => h('span', { title: `${qty(r[`${k}Moved`])} moved in all` }, colour(r[k])) })
  return card(good ? `${good}, last turn` : 'All goods, last turn',
    table([{ key: 'id', label: 'good' }, { key: 'stock', label: 'stock', num: true, render: r => qty(r.stock) }, { key: 'total', label: 'total', num: true, render: r => colour(r.total) }, { key: 'produced', label: 'produced', num: true, render: r => qty(r.produced) }, { key: 'spent', label: 'spent', num: true, render: r => qty(r.spent) }, flow('internal'), flow('external'),
      { key: 'generated', label: 'wealth generated', num: true, render: r => fmt(r.generated, 1) }, { key: 'taxed', label: 'wealth taxed', num: true, render: r => fmt(r.taxed, 1) }], d.rows,
    { sortKey: 'produced', selected: r => r.id === good, onRow: r => show({ good: r.id === good ? null : r.id }), empty: 'It was not made, spent, traded or stored here last turn.' }),
    h('p', { class: 'muted' }, 'Stock is what is stored now. Total = produced − spent + trade; + is what came in, − what went out. Trade is recorded for whole trade zones, so ticked Regions show the trade of every zone they sell in; the routes are in the Trade tab. Wealth generated is what the makers sold it for. Wealth taxed is the market tax on those sales plus the tariffs paid on the good; the tax on Wealth itself belongs to no good.', good ? null : ' Click a good to see it alone.')) }

const share = x => `${Math.round(x * 100)}%`
/** What held the making of a good back, the largest first. */
const heldBy = r => (r.held.length ? h('span', { title: r.held.map(x => `${x.what}: ${qty(x.qty)} ${r.id} not made`).join('\n') }, h('b', { class: 'red' }, r.held.map(x => (x.what === 'workers' ? 'too few workers' : `short of ${x.what}`)).join(', '))) : r.needed > 0 ? 'nothing: all that was needed was made' : 'nobody needed it')
const eaten = r => r.inputs.flatMap(i => i.goods.filter(g => g.used > 0 || i.any.length === 1).map(g => `${qty(g.used)} ${g.good}`)).join(', ')
/** Every good made from others: from what, for what, and what held it back. */
function recipes(d, among, show) {
  if (!d.recorded) return null
  const rows = d.rows.filter(r => (r.made > 0 || r.needed > 0) && (!among || among.includes(r.id)))
  return card('How goods are made', table([{ key: 'id', label: 'good' }, { key: 'made', label: 'made', num: true, render: r => qty(r.made) }, { key: 'from', label: 'made from', render: eaten, sort: r => r.made }, { key: 'makes', label: 'used to make', render: r => r.makes.filter(m => m.used > 0).map(m => `${qty(m.used)} for ${m.good}`).join(', '), sort: r => r.makes.reduce((s, m) => s + m.used, 0) }, { key: 'held', label: 'held back by', render: heldBy, sort: r => r.held.reduce((s, x) => s + x.qty, 0) }, { key: 'workshops', label: 'workshops', num: true }], rows, { sortKey: 'made', onRow: r => show({ good: r.id }), empty: 'No good was made from others here last turn.' }),
    h('p', { class: 'muted' }, 'What held a good back is known for whole trade zones: those the Regions shown belong to. Click a good for the details.')) }
/** One good: what goes into it, what it goes into, and what its output depends on. */
function recipe(d, good, show, balance) {
  const r = d.rows[0]; if (!d.recorded || !r) return null
  const tables = recipeTables(r, balance), balanceCol = { key: 'balance', label: 'balance', num: true, render: x => colour(x.balance) }
  const line = (label, value, title) => h('tr', { title: title ?? null }, h('td', null, label), h('td', null, value)), full = r.needed > 0 ? Math.min(1, r.madeInZones / r.needed) : 1
  return h('div', null,
    r.inputs.length ? card(`Goods used to make ${good}`, table([{ key: 'good', label: 'good' }, { key: 'each', label: `for one ${good}`, num: true, render: x => fmt(x.each, 2) }, { key: 'used', label: 'used last turn', num: true, render: x => qty(x.used) }, { key: 'stock', label: 'stock', num: true, render: x => qty(Math.max(0, x.stock)) }, balanceCol, { key: 'made', label: `${good} made of it`, num: true, render: x => qty(x.made) }], tables.inputs, { sortKey: 'used', onRow: x => show({ good: x.good }) }), r.inputs.some(i => i.any.length > 1) ? h('p', { class: 'muted' }, r.inputs.filter(i => i.any.length > 1).map(i => `Either ${i.any.join(' or ')} will do.`).join(' ')) : null) : null,
    r.makes.length ? card(`Goods made from ${good}`, table([{ key: 'good', label: 'good' }, { key: 'used', label: `${good} used`, num: true, render: x => qty(x.used) }, { key: 'made', label: 'made of it', num: true, render: x => qty(x.made) }, { key: 'stock', label: 'stock', num: true, render: x => qty(x.stock) }, balanceCol], tables.makes, { sortKey: 'used', onRow: x => show({ good: x.good }) })) : null,
    card(`What the output of ${good} depends on`, h('table', { class: 'grid mini' }, h('tbody', null,
      r.land ? null : line('Held back by', heldBy(r)), r.land ? null : line('Need met', `${qty(r.madeInZones)} of ${qty(r.needed)} (${share(full)})`, 'In the trade zones of the Regions shown'),
      line('Workers', `${n0(r.workers)} in ${r.pool}`, r.sharedWith.length ? `The same people also make: ${r.sharedWith.join(', ')}` : null),
      r.land ? line('Yield of the land', `${share(r.land.yield)} on average, ${share(r.land.best)} in the best province; ${r.land.provinces} of ${r.land.of} provinces give some`) : line('Workshops', r.workshops ? `${n0(r.workshops)}, which added ${qty(r.extra)}` : 'none'),
      line('Government planning', share(d.efficiency), 'Output is multiplied by this'), line('Subsidy', r.subsidy ? `${fmt(r.subsidy, 3)} for each one made` : 'none'), r.price === null ? null : line('Price', fmt(r.price, 3)))))) }

/** Production and spending: by amount for one good, by worth for all of them. */
function who(d, good, by) {
  const num = x => (good ? qty(x) : fmt(x, 1)), list = r => { const s = r.goods.slice(0, 4).map(g => `${g.good} ${qty(g.qty)}`).join(', '); return h('span', { title: r.goods.map(g => `${g.good} ${qty(g.qty)}`).join('\n') }, r.goods.length > 4 ? `${s} and ${r.goods.length - 4} more` : s) }
  const id = { key: 'id', label: BY[by] }, people = { key: 'population', label: 'population', num: true, render: r => (r.population ? n0(r.population) : '') }, goods = { key: 'goods', label: 'goods', render: list, sort: r => r.goods.length }, part = (key, label) => ({ key, label, num: true, render: r => (r[key] ? num(r[key]) : '') })
  const amount = label => ({ key: 'qty', label, num: true, render: r => qty(r.qty) }), worth = label => ({ key: 'worth', label, num: true, render: r => fmt(r.worth, 1) }), key = good ? 'qty' : 'worth'
  return h('div', null,
    card(good ? `Production of ${good}` : 'Production', table([id, people, ...(good ? [amount('produced'), worth('wealth generated')] : [worth('wealth generated'), goods])], d.makers, { sortKey: key, empty: 'Nothing was made here last turn.' })),
    card(good ? `Spending of ${good}` : 'Spending', table([id, people, ...(good ? [amount('spent')] : [worth('worth of goods spent')]), part('people', 'by the people'), part('workshops', 'in workshops'), part('armies', 'by armies'), good ? worth('worth') : goods], d.spenders, { sortKey: key, empty: 'Nothing was spent here last turn.' }))) }

/** What the people needed of one good and how far it was met, and what armies asked for. */
function needs(d, good, by) {
  const T = d.totals, cols = [{ key: 'id', label: BY[by] }, { key: 'population', label: 'population', num: true, render: r => n0(r.population) }, { key: 'need', label: 'needs', num: true, render: r => qty(r.need) }, { key: 'used', label: `${good} spent`, num: true, render: r => qty(r.used) },
    { key: 'other', label: 'other goods spent', num: true, render: r => qty(r.other) }, { key: 'granted', label: 'granted', num: true, render: r => qty(r.granted) }, { key: 'missing', label: 'missing', num: true, render: r => (r.missing > 0.005 * r.need ? h('b', { class: 'red' }, qty(r.missing)) : '0') },
    { key: 'met', label: 'need met', render: r => h('span', null, bar(r.met, { tone: TONE[r.level] }), ` ${Math.floor(r.met * 100 + 1e-6)}%`) }, { key: 'level', label: 'state', render: r => h('span', null, badge(r.level, TONE[r.level]), r.why && r.level !== 'decent' ? ` ${WHY[r.why]}` : ''), sort: r => r.met },
    { key: 'badlyOff', label: 'people under half of the need', num: true, render: r => n0(r.badlyOff) }]
  return h('div', null,
    d.needs.length ? h('p', { class: 'muted' }, `People spent ${qty(T.used)}${T.need ? ` of the ${qty(T.need)} needed` : ''}. Decent: at least 95% of the need is met. Short: at least half. Below half it is starvation for a subsistence need, a severe shortage for the others.`) : null,
    d.needs.map(n => card(`${TIER[n.tier] ?? n.tier} need: ${n.any.join(' or ')}`, table(cols.filter(c => (c.key !== 'other' || n.any.length > 1) && (c.key !== 'granted' || n.rows.some(r => r.granted > 0))), n.rows, { id: `need:${n.tier}:${n.any}`, empty: 'Nothing recorded here.' }))),
    d.armies.length ? card('Armies', table([{ key: 'region', label: 'supplied from Region' }, { key: 'qty', label: 'asked for', num: true, render: r => qty(r.qty) }, { key: 'got', label: 'received', num: true, render: r => qty(r.got) }], d.armies, { sortKey: 'qty' })) : null) }
