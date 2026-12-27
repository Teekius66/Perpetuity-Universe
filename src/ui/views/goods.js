// ui/views/goods.js — Economy › Goods & Prices (ui__kb, Workspace Specs): Balance | Supply & Demand. Every number is a query's (`balance`, `goodsBreakdown`, `goodSupply`, `goodDemand`).
import { h, card, tabs, table, kv, badge, bar, fmt } from '../dom.js'
import { minimap } from '../minimap.js'
import { renderAll } from '../app.js'
const VIEWS = ['Balance', 'Supply & Demand'], n0 = x => Math.round(x).toLocaleString('en')
/** A quantity that is small but not zero never reads as 0. */
const qty = x => (x > 0 && x < 0.5 ? '<1' : n0(x))
const TONE = { decent: 'ok', short: 'warn', starvation: 'bad', 'severe shortage': 'bad' }
const WHY = { stock: 'sold out', money: 'cannot afford it', barred: 'barred from the market' }
const TIER = { subsistence: 'Subsistence', comfort: 'Comfort', luxury: 'Luxury' }
const BY = { cell: 'Cell', nation: 'Nation', estate: 'Estate', region: 'Region' }

/** Stock with last turn's balance in brackets: green for a surplus, red for a shortage. */
export const stockCell = g => h('span', { title: 'In brackets: production minus demand last turn' }, n0(g.stock), g.diff ? h('b', { class: g.diff > 0 ? 'green' : 'red' }, ` (${g.diff > 0 ? '+' : '−'}${n0(Math.abs(g.diff))})`) : null)

const signed = x => `${x > 0 ? '+' : x < 0 ? '−' : ''}${qty(Math.abs(x))}`
const tone = x => (Math.abs(x) < 0.5 ? '' : x > 0 ? 'green' : 'red')
const colour = x => h('b', { class: tone(x) }, signed(x))

/** The tab whose filters sit in the right window. */
export const goodsFiltersShown = u => u.workspace === 'Economy' && u.tab.Economy === 'Goods & Prices' && u.goods?.view === VIEWS[1]
const stateOf = u => (u.goods ??= { view: VIEWS[0], good: null, regions: new Set(), by: 'cell' })
const activeGood = (app, G) => (app.rules.goods.includes(G.good) ? G.good : null)
/** Changes the filters and redraws; ticking keeps the place on the page. */
const shower = app => async (patch, { keepScroll = false } = {}) => { Object.assign(stateOf(app.ui), patch); const main = document.getElementById('main'), at = keepScroll ? main?.scrollTop ?? 0 : 0; await renderAll({ quiet: keepScroll }); if (main) main.scrollTop = at }

export async function render(app) {
  const G = stateOf(app.ui), show = shower(app), head = h('div', { class: 'row toolbar' }, tabs(VIEWS, G.view, view => show({ view })))
  if (G.view !== VIEWS[1]) return h('div', null, head, await balance(app, show))
  const good = activeGood(app, G), args = { country: app.me(), good, regions: [...G.regions], by: G.by }
  const [d, made, used] = await Promise.all([app.q('goodsBreakdown', args), good ? app.q('goodSupply', args) : null, good ? app.q('goodDemand', args) : null])
  if (!d.recorded) return h('div', null, head, card(null, h('p', { class: 'muted' }, 'Nothing recorded yet: end a turn first.')))
  return h('div', null, head, breakdown(d, good, show), good ? details(app, made, used, good, G.by) : null, trade(app, d, good)) }

/** What to show: the filters of Supply & Demand, drawn in the right window (views/dock.js). */
export async function goodsFilters(app) {
  const G = stateOf(app.ui), show = shower(app), good = activeGood(app, G), [d, map] = await Promise.all([app.q('goodsBreakdown', { country: app.me(), good, regions: [...G.regions] }), app.q('map')])
  for (const r of [...G.regions]) if (!d.regions.includes(r)) G.regions.delete(r)                   // another Country, or a Region that is gone
  const toggle = r => { G.regions.has(r) ? G.regions.delete(r) : G.regions.add(r); return show({}, { keepScroll: true }) }
  return card('What to show',
    h('div', { class: 'row toolbar' }, h('label', null, 'Good ', h('select', { id: 'goods-good', onchange: e => show({ good: e.target.value || null }) }, h('option', { value: '', selected: !good }, 'All goods'), [...app.rules.goods].sort().map(g => h('option', { value: g, selected: g === good }, g)))),
      good ? h('button', { id: 'goods-all', onclick: () => show({ good: null }) }, 'All goods') : null),
    h('div', { class: 'row toolbar' }, h('label', null, 'Details by ', h('select', { id: 'goods-by', onchange: e => show({ by: e.target.value }, { keepScroll: true }) }, Object.entries(BY).map(([v, l]) => h('option', { value: v, selected: v === G.by }, l))))),
    h('h4', null, 'Regions'), minimap(map, app.me(), new Set(d.picked), { width: 300, height: 220, onRegion: r => d.regions.includes(r) && toggle(r) }),
    h('p', { class: 'muted' }, G.regions.size ? `Showing ${G.regions.size} of ${d.regions.length} Regions. ` : 'Showing the whole Empire. Tick Regions, or click them on the map, to narrow it.'),
    h('div', { class: 'multi', id: 'goods-regions' }, d.regions.map(r => h('label', null, h('input', { type: 'checkbox', value: r, checked: G.regions.has(r), onchange: () => toggle(r) }), r))),
    h('button', { id: 'goods-empire', disabled: !G.regions.size, title: 'Clear the ticks: every Region of the Empire', onclick: () => show({ regions: new Set() }, { keepScroll: true }) }, 'Whole Empire')) }

async function balance(app, show) {
  const u = app.ui, sel = u.selected?.kind === 'province' ? u.selected.id : null, region = sel ? null : u.filter.region, rows = await app.q('balance', { country: app.me(), province: sel, region })
  return card(`Goods · ${sel ?? region ?? 'Empire'}`,
    h('p', { class: 'muted' }, 'Production and demand are last turn’s; the balance is production minus demand. Demand is what the people and armies need plus what workshops used up. Price is the average of the area’s trade zones: click a province or pick a Region to narrow it. Click a good for its details.'),
    table([{ key: 'id', label: 'good' }, { key: 'tier', label: 'tier' }, { key: 'stock', label: 'stock', num: true, render: stockCell }, { key: 'production', label: 'production', num: true, render: g => n0(g.production) }, { key: 'demand', label: 'demand', num: true, render: g => n0(g.demand) }, { key: 'diff', label: 'balance', num: true, render: g => colour(g.diff) }, { key: 'price', label: 'average price', num: true }], rows,
      { sortKey: 'demand', onRow: g => show({ view: VIEWS[1], good: g.id, regions: new Set(u.filter.region ? [u.filter.region] : []) }) })) }

/** One row per good; the active good alone once one is picked. */
function breakdown(d, good, show) {
  const flow = k => ({ key: k, label: `${k} trade`, num: true, render: r => h('span', { title: `${qty(r[`${k}Moved`])} moved in all` }, colour(r[k]), r[k] === 0 && r[`${k}Moved`] > 0 ? h('span', { class: 'muted' }, ` (${qty(r[`${k}Moved`])} moved)`) : null) })
  return card(good ? `${good}, last turn` : 'All goods, last turn',
    table([{ key: 'id', label: 'good' }, { key: 'total', label: 'total', num: true, render: r => colour(r.total) }, { key: 'produced', label: 'produced', num: true, render: r => qty(r.produced) }, { key: 'consumed', label: 'consumed', num: true, render: r => qty(r.consumed) }, flow('internal'), flow('external'),
      { key: 'generated', label: 'wealth generated', num: true, render: r => fmt(r.generated, 1) }, { key: 'taxed', label: 'wealth taxed', num: true, render: r => fmt(r.taxed, 1) }], d.rows,
    { sortKey: 'produced', selected: r => r.id === good, onRow: r => show({ good: r.id === good ? null : r.id }), empty: 'It was not made, used or traded here last turn.' }),
    h('p', { class: 'muted' }, 'Total = produced − consumed + trade; + is what came in, − what went out. Trade is recorded for whole trade zones, so ticked Regions show the trade of every zone they sell in. Wealth generated is what the makers sold it for. Wealth taxed is the market tax on those sales plus the tariffs paid on the good; the tax on Wealth itself belongs to no good.', good ? null : ' Click a good for who makes and uses it.')) }

function details(app, made, used, good, by) {
  const name = countryName(app)
  return h('div', null,
    card(`Who produces ${good}`, table([{ key: 'id', label: BY[by] }, { key: 'population', label: 'people', num: true, render: r => n0(r.population) }, { key: 'qty', label: 'produced', num: true, render: r => qty(r.qty) }, { key: 'wealth', label: 'wealth generated', num: true, render: r => fmt(r.wealth, 1) }], made.makers, { sortKey: 'qty', empty: 'None of it was made here last turn.' }),
      made.sharedOwn.length ? [h('h4', null, 'Your other Regions selling in the same trade zones'), table([{ key: 'region', label: 'Region' }, { key: 'zone', label: 'trade zone' }, amount], made.sharedOwn, { sortKey: 'qty' })] : null,
      made.sharedForeign.length ? [h('h4', null, 'Other Countries selling in the trade zones you share'), table([{ key: 'country', label: 'Country', render: r => name(r.country), sort: r => name(r.country) }, { key: 'zone', label: 'trade zone' }, amount], made.sharedForeign, { sortKey: 'qty' }),
        h('p', { class: 'muted' }, 'Inside a shared zone goods are pooled, so it is not known who bought whose.')] : null),
    demand(used, good, by)) }

const countryName = app => c => app.pkg.countries.countries[c]?.name ?? c ?? 'nobody'
const amount = { key: 'qty', label: 'amount', num: true, render: r => qty(r.qty) }
/** Routes: one row per pair of ends, pointing the way the balance goes. */
function trade(app, d, good) {
  const name = countryName(app), zone = z => { const v = d.zones[z], own = v?.owner; return h('span', { title: v?.countries.length ? `Countries in this zone: ${v.countries.map(name).join(', ')}` : null }, z, own !== app.me() ? ` (${name(own)})` : '') }
  const m = good ? 'qty' : 'value', num = x => (good ? qty(x) : fmt(x, 1)), unit = good ? 'amount' : 'wealth', list = gs => { const s = gs.slice(0, 4).map(g => `${g.good} ${signed(g.qty)}`).join(', '); return gs.length > 4 ? `${s} and ${gs.length - 4} more` : s }
  const cols = end => [{ key: 'from', label: 'from', render: r => end(r.from) }, { key: 'to', label: 'to', render: r => end(r.to) }, { key: 'net', label: `balance (${unit})`, num: true, render: r => h('b', null, num(r.net[m])), sort: r => r.net[m] }, { key: 'there', label: 'sent', num: true, render: r => num(r.there[m]), sort: r => r.there[m] }, { key: 'back', label: 'sent back', num: true, render: r => num(r.back[m]), sort: r => r.back[m] },
    good ? { key: 'worth', label: 'worth', num: true, render: r => fmt(r.net.value, 1), sort: r => r.net.value } : { key: 'goods', label: 'goods (− = the other way)', render: r => h('span', { title: r.goods.map(g => `${g.good} ${signed(g.qty)}`).join('\n') }, list(r.goods)), sort: r => r.goods.length }]
  return h('div', null,
    card('Internal trade', table(cols(zone), d.internal, { sortKey: 'net', empty: 'Nothing moved between your own trade zones.' })),
    card('External trade', h('h4', null, 'Between Countries'), table(cols(name), d.externalCountries, { sortKey: 'net', empty: 'Nothing crossed into or out of another Country’s trade zone.' }), d.externalZones.length ? [h('h4', null, 'By trade zone'), table(cols(zone), d.externalZones, { sortKey: 'net' })] : null,
      h('p', { class: 'muted' }, 'A trade zone is named by its hub province. Trade is recorded from one zone to the next, not from where the goods were first made.'))) }

function demand(d, good, by) {
  const T = d.totals, cols = [{ key: 'id', label: BY[by] }, { key: 'population', label: 'people', num: true, render: r => n0(r.population) }, { key: 'need', label: 'needs', num: true, render: r => qty(r.need) }, { key: 'used', label: `${good} consumed`, num: true, render: r => qty(r.used) },
    { key: 'other', label: 'other goods consumed', num: true, render: r => qty(r.other) }, { key: 'granted', label: 'granted', num: true, render: r => qty(r.granted) }, { key: 'missing', label: 'missing', num: true, render: r => (r.missing > 0.005 * r.need ? h('b', { class: 'red' }, qty(r.missing)) : '0') },
    { key: 'met', label: 'need met', render: r => h('span', null, bar(r.met, { tone: TONE[r.level] }), ` ${Math.floor(r.met * 100 + 1e-6)}%`) }, { key: 'level', label: 'state', render: r => h('span', null, badge(r.level, TONE[r.level]), r.why && r.level !== 'decent' ? ` ${WHY[r.why]}` : ''), sort: r => r.met },
    { key: 'badlyOff', label: 'people under half of the need', num: true, render: r => n0(r.badlyOff) }]
  return h('div', null,
    card(`Who consumes ${good}`, kv({ 'People consumed': `${qty(T.used)}${T.need ? ` of the ${qty(T.need)} needed` : ''}`, 'Workshops used up': qty(T.workshops), 'Armies asked for': qty(T.armies) }),
      h('p', { class: 'muted' }, 'Decent: at least 95% of the need is met. Short: at least half. Below half it is starvation for a subsistence need, a severe shortage for the others.')),
    d.needs.length ? d.needs.map(n => card(`${TIER[n.tier] ?? n.tier} need: ${n.any.join(' or ')}`, table(cols.filter(c => (c.key !== 'other' || n.any.length > 1) && (c.key !== 'granted' || n.rows.some(r => r.granted > 0))), n.rows, { empty: 'No consumption recorded here.' })))
      : card('People', h('p', { class: 'muted' }, `People do not consume ${good} directly.`)),
    card('Workshops', table([{ key: 'region', label: 'Region' }, amount], d.workshops, { sortKey: 'qty', empty: 'No workshop used it.' })),
    card('Armies', table([{ key: 'region', label: 'supplied from Region' }, { ...amount, label: 'asked for' }, { key: 'got', label: 'received', num: true, render: r => qty(r.got) }], d.armies, { sortKey: 'qty', empty: 'No army asked for it.' }))) }
