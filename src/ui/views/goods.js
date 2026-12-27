// ui/views/goods.js — Economy › Goods & Prices (ui__kb, Workspace Specs): Balance | Supply | Demand. Every number is a query's (`balance`, `goodSupply`, `goodDemand`).
import { h, card, tabs, table, kv, badge, bar } from '../dom.js'
import { renderAll } from '../app.js'
const VIEWS = ['Balance', 'Supply', 'Demand'], n0 = x => Math.round(x).toLocaleString('en')
/** A quantity that is small but not zero never reads as 0. */
const qty = x => (x > 0 && x < 0.5 ? '<1' : n0(x))
const TONE = { decent: 'ok', short: 'warn', starvation: 'bad', 'severe shortage': 'bad' }
const WHY = { stock: 'sold out', money: 'cannot afford it', barred: 'barred from the market' }
const TIER = { subsistence: 'Subsistence', comfort: 'Comfort', luxury: 'Luxury' }
const BY = { cell: 'Cell', nation: 'Nation', estate: 'Estate', region: 'Region' }

/** Stock with last turn's balance in brackets: green for a surplus, red for a shortage. */
export const stockCell = g => h('span', { title: 'In brackets: production minus demand last turn' }, n0(g.stock), g.diff ? h('b', { class: g.diff > 0 ? 'green' : 'red' }, ` (${g.diff > 0 ? '+' : '−'}${n0(Math.abs(g.diff))})`) : null)

export async function render(app) {
  const u = app.ui, G = (u.goods ??= { view: 'Balance', good: null, regions: new Set(), by: 'cell' })
  const show = async patch => { Object.assign(G, patch); await renderAll() }
  const head = h('div', { class: 'row toolbar' }, tabs(VIEWS, G.view, view => show({ view })))
  if (G.view === 'Balance') return h('div', null, head, await balance(app, show))
  const goods = app.rules.goods, good = goods.includes(G.good) ? G.good : goods.includes('Bread') ? 'Bread' : goods[0], args = { country: app.me(), good, regions: [...G.regions], by: G.by }
  const d = await app.q(G.view === 'Supply' ? 'goodSupply' : 'goodDemand', args)
  for (const r of [...G.regions]) if (!d.regions.includes(r)) G.regions.delete(r)                   // another Country, or a Region that is gone
  const pickers = card('What to show', h('div', { class: 'row toolbar' },
    h('label', null, 'Good ', h('select', { id: 'goods-good', onchange: e => show({ good: e.target.value }) }, [...goods].sort().map(g => h('option', { value: g, selected: g === good }, g)))),
    G.view === 'Demand' ? h('label', null, 'Rows ', h('select', { id: 'goods-by', onchange: e => show({ by: e.target.value }) }, Object.entries(BY).map(([v, l]) => h('option', { value: v, selected: v === G.by }, l)))) : null,
    h('button', { id: 'goods-empire', disabled: !G.regions.size, title: 'Clear the ticks: every Region of the Empire', onclick: () => show({ regions: new Set() }) }, 'Whole Empire')),
    h('div', { class: 'multi', id: 'goods-regions' }, d.regions.map(r => h('label', null, h('input', { type: 'checkbox', value: r, checked: G.regions.has(r), onchange: e => { e.target.checked ? G.regions.add(r) : G.regions.delete(r); return show({}) } }), r))),
    h('p', { class: 'muted' }, G.regions.size ? `Showing ${G.regions.size} of ${d.regions.length} Regions.` : 'Showing the whole Empire. Tick one or more Regions to narrow it.'))
  if (!d.recorded) return h('div', null, head, pickers, card(null, h('p', { class: 'muted' }, 'Nothing recorded yet: end a turn first.')))
  return h('div', null, head, pickers, G.view === 'Supply' ? supply(app, d, good) : demand(d, good, G.by)) }

async function balance(app, show) {
  const u = app.ui, sel = u.selected?.kind === 'province' ? u.selected.id : null, region = sel ? null : u.filter.region, rows = await app.q('balance', { country: app.me(), province: sel, region })
  return card(`Goods · ${sel ?? region ?? 'Empire'}`,
    h('p', { class: 'muted' }, 'Production and demand are last turn’s; the bracket beside the stock is production minus demand. Demand is what the people and armies need plus what workshops used up. Price is the average of the area’s trade zones: click a province or pick a Region to narrow it. Click a good to see where it comes from and who uses it.'),
    table([{ key: 'id', label: 'good' }, { key: 'tier', label: 'tier' }, { key: 'stock', label: 'stock (balance)', num: true, render: stockCell }, { key: 'production', label: 'production', num: true, render: g => n0(g.production) }, { key: 'demand', label: 'demand', num: true, render: g => n0(g.demand) }, { key: 'price', label: 'average price', num: true }], rows,
      { sortKey: 'demand', onRow: g => show({ view: 'Supply', good: g.id, regions: new Set(u.filter.region ? [u.filter.region] : []) }) })) }

const moved = (into, out, within) => `${qty(into)} in, ${qty(out)} out${within > 0 ? `, ${qty(within)} between these zones` : ''}`
const amount = { key: 'qty', label: 'amount', num: true, render: r => qty(r.qty) }
function supply(app, d, good) {
  const T = d.totals, me = app.me(), name = c => app.pkg.countries.countries[c]?.name ?? c ?? 'nobody', names = cs => cs.map(name).join(', ') || 'nobody'
  const dir = { key: 'dir', label: 'direction', render: r => ({ in: badge('comes in', 'ok'), out: badge('goes out', 'warn'), within: badge('between these zones') })[r.dir] }
  const zones = [dir, { key: 'from', label: 'from trade zone' }, { key: 'to', label: 'to trade zone' }]
  const others = r => [...new Set([r.fromOwner, r.toOwner, ...r.fromCountries, ...r.toCountries])].filter(c => c && c !== me)
  return h('div', null,
    card(`Supply of ${good}, last turn`, kv({ 'Produced here': qty(T.production), 'Internal trade': moved(T.internalIn, T.internalOut, T.internalWithin), 'External trade': moved(T.externalIn, T.externalOut, T.externalWithin) }),
      h('p', { class: 'muted' }, 'A trade zone is named by its hub province and is one common market. Trade is recorded for whole zones, so a ticked Region shows the trade of every zone it sells in.')),
    card('Production', table([{ key: 'region', label: 'Region' }, { key: 'zone', label: 'sold in trade zone' }, amount], d.production, { sortKey: 'qty', empty: 'None of it was made here last turn.' })),
    card('Internal trade', table([...zones, amount], d.internal, { sortKey: 'qty', empty: 'None of it moved between your own trade zones.' }),
      d.sharedOwn.length ? [h('h4', null, 'Your other Regions selling in the same zones'), table([{ key: 'region', label: 'Region' }, { key: 'zone', label: 'trade zone' }, amount], d.sharedOwn, { sortKey: 'qty' })] : null),
    card('External trade', table([...zones, { key: 'countries', label: 'other Countries in these zones', render: r => names(others(r)), sort: r => names(others(r)) }, amount], d.external, { sortKey: 'qty', empty: 'None of it crossed into or out of another Country’s trade zone.' }),
      d.sharedForeign.length ? [h('h4', null, 'Other Countries selling in the trade zones you share'), table([{ key: 'country', label: 'Country', render: r => name(r.country), sort: r => name(r.country) }, { key: 'zone', label: 'trade zone' }, amount], d.sharedForeign, { sortKey: 'qty' })] : null,
      h('p', { class: 'muted' }, 'The game records each step from one zone to the next, not where the goods were first made. Inside a shared zone goods are pooled, so it is not known who bought whose.'))) }

function demand(d, good, by) {
  const T = d.totals, cols = [{ key: 'id', label: BY[by] }, { key: 'population', label: 'people', num: true, render: r => n0(r.population) }, { key: 'need', label: 'needs', num: true, render: r => qty(r.need) }, { key: 'used', label: `${good} consumed`, num: true, render: r => qty(r.used) },
    { key: 'other', label: 'other goods consumed', num: true, render: r => qty(r.other) }, { key: 'granted', label: 'granted', num: true, render: r => qty(r.granted) }, { key: 'missing', label: 'missing', num: true, render: r => (r.missing > 0.005 * r.need ? h('b', { class: 'red' }, qty(r.missing)) : '0') },
    { key: 'met', label: 'need met', render: r => h('span', null, bar(r.met, { tone: TONE[r.level] }), ` ${Math.floor(r.met * 100 + 1e-6)}%`) }, { key: 'level', label: 'state', render: r => h('span', null, badge(r.level, TONE[r.level]), r.why && r.level !== 'decent' ? ` ${WHY[r.why]}` : ''), sort: r => r.met },
    { key: 'badlyOff', label: 'people under half of the need', num: true, render: r => n0(r.badlyOff) }]
  return h('div', null,
    card(`Demand for ${good}, last turn`, kv({ 'People consumed': `${qty(T.used)}${T.need ? ` of the ${qty(T.need)} needed` : ''}`, 'Workshops used up': qty(T.workshops), 'Armies asked for': qty(T.armies) }),
      h('p', { class: 'muted' }, 'Decent: at least 95% of the need is met. Short: at least half. Below half it is starvation for a subsistence need, a severe shortage for the others.')),
    d.needs.length ? d.needs.map(n => card(`${TIER[n.tier] ?? n.tier} need: ${n.any.join(' or ')}`, table(cols.filter(c => (c.key !== 'other' || n.any.length > 1) && (c.key !== 'granted' || n.rows.some(r => r.granted > 0))), n.rows, { empty: 'No consumption recorded here.' })))
      : card('People', h('p', { class: 'muted' }, `People do not consume ${good} directly.`)),
    card('Workshops', table([{ key: 'region', label: 'Region' }, amount], d.workshops, { sortKey: 'qty', empty: 'No workshop used it.' })),
    card('Armies', table([{ key: 'region', label: 'supplied from Region' }, amount], d.armies, { sortKey: 'qty', empty: 'No army asked for it.' }), d.armies.length ? h('p', { class: 'muted' }, 'What the armies asked for. What they received is not recorded.') : null)) }
