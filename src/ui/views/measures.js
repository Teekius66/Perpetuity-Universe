// ui/views/measures.js — the measure panels of the Debate Screen (ui__kb): one sheet per measure, with who it applies to (and a map) where it has a target. No typed text: choices, sliders and number fields.
import { h, card } from '../dom.js'
import { app } from '../app.js'
import { geometry, hexPath } from '../hexmap.js'
import { parseCellKey } from '../../kernel/ids.js'
import { estateParts } from '../../kernel/scope.js'
import { measureFacts, subsidyEffect } from '../../client/measureFacts.js'
import { lawPanel } from '../lawPanel.js'
import { RIGHT, DUTY, RIGHT_GROUPS, lawWord } from '../../client/lawWords.js'
import { DIMS, targetScope, standing, targetLabel } from '../../client/measureEdit.js'

const num = x => (x > 0 && x < 10 ? +x.toFixed(2) : Math.round(x)).toLocaleString('en'), pct = x => `${+(x * 100).toFixed(1)}%`
export const blankEditor = () => ({ pick: { nation: new Set(), estate: new Set(), region: new Set(), cell: new Set() }, raisers: false, fixed: null, values: {}, open: new Set(['who']) })

/** Who a measure applies to: filters, the raisers only, and a map. `onChange` after every tick. */
export async function whoCard(d, E, onChange = () => {}) {
  const me = app.me(), [all, map] = await Promise.all([app.q('cells', { country: me }), app.q('map')])
  const cells = all.map(c => ({ ...c, ...parseCellKey(c.key) }))
  const raisers = () => (E.raisers ? new Set(d.issues.flatMap(i => i.header.raisers)) : null), target = () => targetScope(cells, E.pick, raisers(), E.fixed)
  const regionPop = {}; for (const c of cells) regionPop[c.region] = (regionPop[c.region] ?? 0) + c.population
  const boxes = new Map(), one = E.pick.cell ??= new Set(), single = h('div', { class: 'deb-checks' })
  const listCells = () => { if (E.open.has('cell')) single.replaceChildren(...cells.filter(c => one.has(c.key) || targetScope([c], { ...E.pick, cell: null }, raisers(), E.fixed).list.length).sort((a, b) => a.key.localeCompare(b.key, 'en', { numeric: true })).map(c => tick([c.nation, c.estate, c.region].join(' \u00b7 '), one.has(c.key), on => (on ? one.add(c.key) : one.delete(c.key)), true))) }
  const canvas = h('canvas', { class: 'deb-map', title: 'Click a province to choose its Region' }), summary = h('p', { class: 'muted' })
  const mine = Object.values(map.hexes).filter(x => map.provinces[`p:${x.x},${x.y}`]?.owner === me)
  let regionAt = () => null
  const paint = () => {
    const { list } = target(), hit = {}; for (const c of list) hit[c.region] = (hit[c.region] ?? 0) + c.population
    summary.textContent = `Applies to ${list.length} groups, ${Math.round(list.reduce((s, c) => s + c.population, 0)).toLocaleString('en')} people. Orange: affected provinces (darker = more of the Region's people).`
    if (!mine.length) return
    const g = geometry(map.grid), at = mine.map(x => g.ctr(x.x, x.y)), xs = at.map(p => p[0]), ys = at.map(p => p[1])
    const x0 = Math.min(...xs) - g.s, y0 = Math.min(...ys) - g.s, w = Math.max(...xs) + g.s - x0, hgt = Math.max(...ys) + g.s - y0, k = Math.min(330 / w, 200 / hgt)
    regionAt = (px, py) => { const at = mine.map(x => [Math.hypot(g.ctr(x.x, x.y)[0] - (px / k + x0), g.ctr(x.x, x.y)[1] - (py / k + y0)), x]).sort((a, b) => a[0] - b[0])[0]; return at && at[0] <= g.s ? map.regions[`p:${at[1].x},${at[1].y}`] : null }
    canvas.width = Math.ceil(w * k); canvas.height = Math.ceil(hgt * k)
    const c2 = canvas.getContext('2d'); c2.setTransform(k, 0, 0, k, -x0 * k, -y0 * k)
    for (const x of mine) { const [cx, cy] = g.ctr(x.x, x.y), r = map.regions[`p:${x.x},${x.y}`], share = regionPop[r] ? (hit[r] ?? 0) / regionPop[r] : 0
      hexPath(c2, cx, cy, g.s); c2.fillStyle = share ? `rgba(224,110,20,${0.35 + 0.65 * share})` : '#c9c4b8'; c2.fill(); c2.strokeStyle = 'rgba(0,0,0,.3)'; c2.lineWidth = 1 / k; c2.stroke() } }
  const tick = (label, on, change, still) => check(label, on, v => { change(v); if (!still) listCells(); paint(); onChange() })
  const dimValues = dim => [...new Set(cells.flatMap(c => (dim === 'estate' ? estateParts(c.estate) : [c[dim]])))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
  const section = (id, title, ...body) => h('details', { open: E.open.has(id), ontoggle: e => { e.target.open ? E.open.add(id) : E.open.delete(id); if (id === 'cell') listCells() } }, h('summary', null, title), ...body)
  const kept = E.fixed, keep = kept ? tick(`the ${kept.size} groups of this measure as they are (untick to choose by the filters)`, true, on => { E.fixed = on ? kept : null }) : null
  const el = card('Target groups', h('p', { class: 'muted' }, 'Tick to filter; nothing ticked in a row means all of it. One tick in each row is one group.'),
    h('div', { class: 'deb-who' }, h('div', null, DIMS.map(dim => section(dim, `${dim[0].toUpperCase()}${dim.slice(1)}s`, h('div', { class: 'deb-checks' }, dimValues(dim).map(v => { const el = tick(v, E.pick[dim].has(v), on => (on ? E.pick[dim].add(v) : E.pick[dim].delete(v))); boxes.set(`${dim}:${v}`, el.querySelector('input')); return el })))), section('cell', 'Cells', single),
    d.issues.length ? tick('only the groups that raised these issues', E.raisers, on => { E.raisers = on }) : null, E.fixed ? keep : null, summary), canvas))
  canvas.onclick = e => { const box = canvas.getBoundingClientRect(), region = regionAt((e.clientX - box.left) * canvas.width / box.width, (e.clientY - box.top) * canvas.height / box.height), mark = boxes.get(`region:${region}`); if (mark) mark.click() }
  listCells(); paint()
  return { el, cells, scope: () => target().scope, standing: () => { const { scope } = target(); return E.raisers || E.fixed ? scope : standing(scope, E.pick) }, keys: () => target().list.map(c => c.key) }
}
const check = (label, on, change) => h('label', { class: 'deb-check' }, h('input', { type: 'checkbox', checked: on, onchange: e => change(e.target.checked) }), label)

/** A slider over [0, max] that leaves the rule alone until it is moved; **Don't change** puts it back. `now` = today's value (null: it differs between the chosen groups). `box` adds a number field for exact amounts. `held` = what the Government has: more may be promised, `max` then only sizes the slider. */
function slider(V, key, { now = 0, max = 100, step = 1, unit = ' %', box = false, held = null, name = key, note = null, digits = num } = {}) {
  const set = () => V[key] !== undefined && V[key] !== '', today = now === null ? 'varies' : `${digits(now)}${unit}`
  const out = h('output'), range = h('input', { type: 'range', name, min: 0, max, step }), exact = box ? h('input', { type: 'number', class: 'deb-num', name: `${name}.exact`, min: 0, max: held === null ? max : null, step: 'any' }) : null, owed = h('span', { class: 'deb-lack' }), told = h('div', { class: 'deb-hint' })
  const back = h('button', { onclick: () => { delete V[key]; draw() } }, 'Don’t change')
  const draw = () => { range.value = set() ? V[key] : now ?? 0; if (exact) exact.value = set() ? V[key] : ''
    out.textContent = set() ? `${today} → ${digits(Number(V[key]))}${unit}` : today; owed.textContent = held !== null && set() && Number(V[key]) > held ? `${num(Number(V[key]) - held)} more than you hold: owed until paid` : ''; back.style.visibility = set() ? 'visible' : 'hidden'; el.className = set() ? 'deb-slide' : 'deb-slide deb-same'
    if (note) told.replaceChildren(...[note(set() ? Number(V[key]) : now, set())].flat().filter(Boolean).map(l => h('div', null, l))) }
  const el = h('div', {}, range, exact, out, back, owed), whole = note ? h('div', null, el, told) : el
  range.addEventListener('input', () => { V[key] = range.value; draw() }); exact?.addEventListener('change', () => { if (exact.value === '') delete V[key]; else V[key] = String(Math.min(held === null ? max : Infinity, Math.max(0, Number(exact.value)))); draw() })
  draw(); return whole }

const given = (V, key) => V[key] !== undefined && V[key] !== ''
const field = (V, key, props = {}) => h('input', { type: 'number', name: key, class: 'deb-num', min: 0, step: 'any', value: V[key] ?? '', oninput: e => { V[key] = e.target.value }, ...props })
const grid = (head, rows) => h('div', { class: 'deb-scroll deb-goods' }, h('table', { class: 'grid mini' }, h('thead', null, h('tr', null, head.map(x => h('th', null, x)))), h('tbody', null, rows)))
const goodRow = (P, good, ...cells) => h('tr', { class: P.relevant.has(good) ? 'deb-rel' : '', 'data-good': good }, h('td', null, good), cells.map(c => h('td', null, c)))
const NO_HELP = 'This scope doesn’t need help'
/** The lack of the need a good covers, and what would mend it. `N` = one good of the facts' `goods`. */
const span = p => (!p ? 'no market' : p.max - p.min < 0.005 * p.max ? price(p.min) : `${price(p.min)} to ${price(p.max)}`)
const price = x => (x === 0 ? '0' : Math.abs(x) < 1 ? String(+x.toPrecision(2)) : num(x))
function lackLine(N) {
  const n = N.need; if (!n) return null
  if (!n.known) return 'What people lack is known after the first turn.'
  const what = n.goods.length > 1 ? n.goods.join(' or ') : n.goods[0]
  if (!(n.missing > 0)) return h('span', { class: 'deb-ok' }, `Everyone gets the ${what} they need ${TIER[n.tier]}.`)
  return h('span', { class: 'deb-lack' }, `${pct(n.missing / n.need)} of the ${what} needed ${TIER[n.tier]} is missing: ${num(n.missing)} of ${num(n.need)}, in ${n.groups} groups (${[n.money > 0 && `${num(n.money)} for lack of money`, n.soldOut > 0 && `${num(n.soldOut)} sold out`, n.barred > 0 && `${num(n.barred)} barred from the market`].filter(Boolean).join(', ')}).`) }
/** At which price those short of money could buy it all. */
const fairLine = N => (N.need?.fair > 0 ? `They could buy all of it at about ${price(N.need.fair)} a unit: ${price(N.need.gap)} less than now, ${pct(N.need.gap / N.need.fair)} of what they can pay.` : N.need?.money > 0 ? 'They could buy none of it, so a lower price alone does not feed them: grant wealth or goods.' : null)
const hint = (...lines) => h('span', { class: 'deb-hint' }, lines.filter(Boolean).map(l => h('span', { style: { display: 'block' } }, l)))

const TIER = { subsistence: 'to survive', comfort: 'for comfort', luxury: 'for luxury' }
/** What the chosen people lack of one consumption item each turn; green when nothing. */
function lackText(r) {
  if (!r.known) return h('span', { class: 'muted' }, `need ${num(r.need)} a turn ${TIER[r.tier]}; what they get is known after the first turn`)
  if (!(r.missing > 0)) return h('span', { class: 'deb-ok' }, `0 of ${num(r.need)} missing. ${NO_HELP}`)
  return h('span', { class: 'deb-lack' }, `${num(r.missing)} of ${num(r.need)} missing each turn ${TIER[r.tier]}, in ${r.groups} groups`,
    r.toAll > r.missing * 1.1 ? h('span', { class: 'muted' }, ` (a grant is split by population: ${num(r.toAll)} reaches everyone in need)`) : null) }
function debtTable(title, rows, who) {
  return h('div', null, h('h4', null, `${title} (${rows.length})`), grid([who, 'Debt', 'Income last turn', 'Debt against income'], rows.map(r => h('tr', null, h('td', null, r.id.split('|').join(' · '), r.country && r.country !== app.me() ? h('span', { class: 'muted' }, ` (${r.country})`) : null),
    h('td', { class: 'num' }, num(r.amount)), h('td', { class: 'num' }, num(r.income)), h('td', { class: 'num' }, r.ratio === null ? 'no income' : pct(r.ratio)))))) }

const taxNote = (b, x, v, changed) => { const from = x === 'market' ? b.sales : b.wealth, what = x === 'market' ? 'sold goods for' : 'own'
  return [!b.known && x === 'market' ? 'What they sell is known after the first turn.' : `The chosen people ${what} ${num(from)}. ${b.known ? `This tax brought ${num(b.paid[x])} last turn` : ''}${changed && v !== null ? `${b.known ? '; ' : ''}at ${num(v)} % it brings at most ${num(from * v / 100)}` : ''}${b.known || changed ? '.' : ''}`,
    x === 'market' && b.poor ? h('span', { class: 'deb-lack' }, `${b.poor} of ${b.groups} groups already cannot pay for all they need to survive.`) : null] }
const tariffNote = (F, g, v) => { const N = F.goods[g], b = F.border?.[g], worth = b ? b.in.value + b.out.value : 0
  return [`Price ${span(N.price)}. ${!F.border ? 'Trade is known after the first turn.' : b ? `Last turn ${num(b.in.qty)} came in (worth ${num(b.in.value)}) and ${num(b.out.qty)} went out (worth ${num(b.out.value)}); ${num(v)} % brings at most ${num(worth * v / 100)} a turn.` : 'None crossed the border last turn: a tariff brings nothing now.'}`,
    b?.in.value > 0 && v > 0 ? `Your own people pay ${num(b.in.value * v / 100)} of it, on what they import.` : null, N.need?.missing > 0 ? lackLine(N) : null] }
const innerNote = (F, g, v) => { const b = F.regions?.[g]
  return [!F.regions ? 'Trade is known after the first turn.' : b?.qty > 0 ? `Last turn ${num(b.qty)} passed between your regions (worth ${num(b.value)}); ${num(v)} % brings at most ${num(b.value * v / 100)} a turn, paid by the people of the region that receives them.` : 'None passed between your regions last turn: a tariff brings nothing now.'] }
const subsidyNote = (F, g, v) => { const N = F.goods[g], M = F.makers[g], lost = M ? M.normal - (M.price + M.cut) : 0, X = subsidyEffect(F, g, v ?? 0)
  if (N.made === null) return [`Price ${span(N.price)}. What is made is known after the first turn.`]
  if (!M) return [F.part ? 'The chosen people made none last turn: a subsidy for them has nobody to go to.' : 'Nobody in your Country made any last turn: a subsidy has nobody to go to.', lackLine(N)]
  return [v === null ? 'The chosen people get different subsidies today.' : null, `${num(N.made)} made last turn. ${v > 0 ? `With this subsidy people pay about ${price(X.price)} a unit instead of ${price(X.full)}, and the makers get about ${price(X.makers)}. It costs ${num(X.cost)} a turn` : `People pay ${price(M.price)} a unit, and the makers get the same`}.`,
    v > 0 && X.reach < 0.95 && F.part ? `The chosen makers cover ${pct(X.reach)} of what people want, so the price falls only for that part.` : v > 0 && X.reach < 0.95 ? `Your makers cover ${pct(X.reach)} of what people want, so the price falls only for that part.` : null,
    N.need?.missing > 0 ? lackLine(N) : h('span', { class: 'deb-ok' }, 'Nobody lacks it: people do not need it cheaper.'),
    X.feeds !== null ? `About ${price(X.feeds)} a unit makes it cheap enough for them to buy all they need, for ${num(X.feeds * N.made)} a turn.` : N.need?.money > 0 ? 'No subsidy makes it cheap enough for them: grant wealth or goods.' : N.need?.soldOut > 0 ? 'A lower price does not help where the market has sold out: more must be made first. A subsidy draws people to this work over some turns.' : null,
    lost > 0.01 * M.normal ? `Without a subsidy the makers get ${pct(lost / M.normal)} less than the normal price of ${price(M.normal)}, because there is more than people buy.` : null,
    N.made * v + (F.others[g]?.paid ?? 0) > F.cap ? h('span', { class: 'deb-lack' }, `More than the ${num(F.cap)} a turn (${pct(F.capShare)} of the treasury) that may go to subsidies: everyone gets a smaller part.`) : null] }
const bandNote = (F, g) => { const N = F.goods[g], m = F.market[g]
  return [m ? `Market of the capital: ${num(m.stock)} for sale, ${num(m.demand)} wanted${m.asked > 0 ? `, ${num(m.asked)} asked by workshops during the turn` : ''}. You hold ${num(F.stock[g])}.` : `You hold ${num(F.stock[g])}.`, lackLine(N), fairLine(N),
    m && m.lack > 0 ? `A ceiling under today’s price sells ${num(Math.min(F.stock[g], F.step * m.lack))} from your stock a turn${F.stock[g] > 0 ? '' : ': buy some first'}.` : m && m.spare > 0 ? `A floor over today’s price buys up to ${num(F.step * m.spare)} a turn, for ${num(F.cap)} at most over all goods.` : null] }

/** The subsidies in force and who gets them. */
const subsidiesNow = P => (P.facts.list.length ? h('div', { class: 'deb-need' }, h('h4', null, 'Subsidies in force'), P.facts.list.map(x => h('div', { class: 'deb-row' }, h('span', null, x.good), h('span', null, x.perUnit > 0 ? price(x.perUnit) : 'none'), h('span', { class: 'muted' }, targetLabel(x.scope, P.cells ?? []))))) : null)
const grantTurns = V => Math.max(0, Math.round(Number(V.turns) || 0))
/** The order that goes with a grant, as the action takes it; null when the box is not ticked. By default it runs as long as the grant does. */
function grantOrder(V) {
  if (V.order === false) return false                                     // no order at all; without any choice the game orders what is missing by itself
  if (V.orderBy !== 'number' && !given(V, 'orderTurns')) return null
  const turns = given(V, 'orderTurns') ? Math.max(1, Math.round(Number(V.orderTurns))) : Math.max(1, grantTurns(V) - 1); if (V.orderBy !== 'number') return { turns }
  if (!(Number(V.orderQty) > 0)) throw new Error('Set how much to order, or let the game work it out.')
  return { qty: Number(V.orderQty), turns } }
/** For how many turns, and the order for goods: they hold for every good chosen below. */
function grantTerms(P, V) {
  const set = (k, v) => { V[k] = v; P.refresh() }, whole = (key, min, def) => h('input', { type: 'number', name: key, class: 'deb-num', min, step: 1, value: V[key] ?? def, onchange: e => set(key, String(Math.max(min, Math.round(Number(e.target.value) || 0)))) })
  const n = grantTurns(V), by = V.orderBy ?? 'need', way = (v, ...label) => h('label', null, h('input', { type: 'radio', name: 'orderBy', value: v, checked: by === v, onchange: () => set('orderBy', v) }), ' ', label)
  return h('div', { class: 'deb-need', id: 'grant-terms' }, h('label', { class: 'fld' }, h('span', null, 'Give it for how many turns'), whole('turns', 0, 0), h('span', { class: 'muted' }, n > 1 ? ` the amounts below every turn, ${n} turns in all` : ' only once (0 = only once)')),
    check('Place government order', V.order !== false, on => set('order', on)), h('p', { class: 'muted' }, 'When the debate is accepted, the Government starts to buy these goods for its stock.'),
    V.order !== false ? h('div', { class: 'fields' }, way('need', 'as much as is needed: what you give, less your stock, plus what you owe and have promised already'), way('number', 'this much of each good: ', field(V, 'orderQty', { disabled: by !== 'number', onchange: () => P.refresh() })),
      h('label', { class: 'fld' }, h('span', null, 'Buy over how many turns'), whole('orderTurns', 1, Math.max(1, n - 1)))) : null) }
/** What a grant of `v` a turn needs in all, against the stock, everything promised, and the other grants of this package. */
function grantNote(P, V, g, v) {
  if (!(v > 0)) return []
  const n = Math.max(1, grantTurns(V)), o = P.facts.order[g], draft = P.drafted[g] ?? 0, all = v * n, lack = Math.max(0, all + draft - (n - 1) * o.trend + o.grants - Math.max(0, o.stock - o.promised) - o.incoming), p = P.facts.price[g], also = [o.promised > 0 && `${num(o.promised)} owed`, o.grants > 0 && `${num(o.grants)} for running grants`, draft > 0 && `${num(draft)} for other grants in this package`].filter(Boolean)
  const first = Math.max(0, v - o.stock), order = V.order !== false && V.orderBy === 'number' ? Number(V.orderQty) || 0 : null
  return [`${n > 1 ? `${num(all)} over ${n} turns` : `${num(all)} once`}. In stock ${num(o.stock)}${o.incoming > 0 ? `, on order ${num(o.incoming)}` : ''}${also.length ? `; already promised: ${also.join(', ')}` : ''}.`,
    n > 1 && Math.abs(o.trend) >= 0.5 ? (o.trend > 0 ? `Requisitions and skilled work bring in ${num(o.trend)} a turn.` : `Armies and upkeep take ${num(-o.trend)} a turn out of your stock.`) : null,
    lack > 0 ? h('span', { class: 'deb-lack' }, `${num(lack)} must still be bought${p > 0 ? `, about ${num(lack * p)} money at today’s price (treasury: ${num(P.facts.ledger)})` : ''}.`) : h('span', { class: 'deb-ok' }, 'Your stock covers it: nothing has to be bought.'),
    order !== null ? (order > 0 ? `You order ${num(order)}.${order + first < lack ? ' That is less than needed.' : ''}` : null) : V.order !== false ? (lack - first > 0 ? `The order buys ${num(lack - first)}${first > 0 ? `; the ${num(first)} missing in the first turn are bought at once` : ''}.` : first > 0 ? `The ${num(first)} missing are bought at once, without an order.` : null) : lack > 0 && n > 1 ? 'Without an order, each turn buys what is missing only when it is due.' : null] }
const runningGrants = P => (P.facts.running.length ? h('div', { class: 'deb-need' }, h('h4', null, 'Grants that still run'), P.facts.running.map(x => h('div', { class: 'deb-row' }, h('span', null, `${num(x.qty)} ${x.good} a turn, ${x.turns} more ${x.turns === 1 ? 'turn' : 'turns'}`), h('span', { class: 'muted' }, 'stop it in Polity, Government')))) : null)

/** The measures with a panel of their own. `body(P, V)` draws it from the facts, `acts(P, V)` builds the measures; `scoped` ones follow the choice of who; a `standing` one keeps several ticks as a filter, so that people who come later are covered. */
export const PANELS = {
  taxes: { title: 'Taxes', scoped: true, help: 'Rates on what the chosen people sell and on their wealth.',
    body: (P, V) => ['market', 'wealth'].map(x => { const r = P.facts[x]; return h('label', { class: 'fld' }, h('span', null, x === 'market' ? 'Market sales' : 'Wealth'), slider(V, `tax.${x}`, { now: !r ? 0 : r.min === r.max ? r.min * 100 : null, step: 0.5, note: (v, changed) => taxNote(P.facts.base, x, v, changed) })) }),
    acts: (P, V) => { if (!given(V, 'tax.market') && !given(V, 'tax.wealth')) return []
      const rate = x => (given(V, `tax.${x}`) ? Number(V[`tax.${x}`]) / 100 : P.facts[x]?.min === P.facts[x]?.max ? P.facts[x]?.min ?? 0 : null), market = rate('market'), wealth = rate('wealth')
      if (market === null || wealth === null) throw new Error('The chosen groups pay different rates today: set both rates, or choose groups that pay the same.')
      return [{ type: 'setTaxLaw', params: { scope: P.scope, market, wealth } }] } },
  tariffs: { title: 'Tariffs', help: 'Rates for the whole country. External: on goods crossing the border with another country. Internal: on goods passing from one of your regions to another. High internal tariffs also break your trade zones up along the borders of your regions, so fewer goods reach the regions that lack them.',
    body: (P, V) => grid(['Good', 'External tariff', 'Internal tariff'], P.goods.map(g => goodRow(P, g, slider(V, `tariff:${g}`, { now: P.facts.now[g] * 100, note: v => tariffNote(P.facts, g, v) }), slider(V, `inner:${g}`, { now: P.facts.inner[g] * 100, note: v => innerNote(P.facts, g, v) })))),
    acts: (P, V) => [['tariff', {}], ['inner', { border: 'internal' }]].flatMap(([key, more]) => P.goods.filter(g => given(V, `${key}:${g}`)).map(good => ({ type: 'setTariff', params: { good, rate: Number(V[`${key}:${good}`]) / 100, ...more } }))) },
  subsidies: { title: 'Subsidies', scoped: true, standing: true, help: 'Paid per unit to those of the chosen people who make the good. The makers pass half of it on to the buyers as a lower price and keep the other half, which draws more people to this work. The lower price is for buyers in the whole country. 0 ends a subsidy. A new subsidy replaces what the chosen people had; everyone else keeps theirs.',
    body: (P, V) => [subsidiesNow(P), grid(['Good', 'Subsidy per unit'], P.goods.map(g => { const N = P.facts.goods[g], top = Math.max(2 * (N.price?.max ?? 1), P.facts.makers[g]?.normal ?? 0, P.facts.now[g] ?? 0, ...P.facts.list.filter(x => x.good === g).map(x => x.perUnit))
      return goodRow(P, g, slider(V, `subsidy:${g}`, { now: P.facts.now[g], max: +top.toPrecision(2), step: 'any', unit: '', box: true, digits: price, note: v => subsidyNote(P.facts, g, v) })) }))],
    acts: (P, V) => P.goods.filter(g => given(V, `subsidy:${g}`)).map(good => ({ type: 'setSubsidy', params: { good, perUnit: Number(V[`subsidy:${good}`]), ...(P.scope && P.scope.kind !== 'empire' ? { scope: P.scope } : {}) } })) },
  priceBands: { title: 'Price limits', help: 'The Government buys under the floor and sells from its stock over the ceiling, for the whole country. Leave both empty to keep today’s limits.',
    body: (P, V) => grid(['Good', 'Price in the capital', 'Limits now', 'Floor', 'Ceiling', 'What it does'], P.goods.map(g => { const b = P.facts.now[g], step = { step: P.facts.price[g] > 0 ? +(P.facts.price[g] / 20).toPrecision(1) : 'any' }
      return goodRow(P, g, P.facts.price[g] === null ? '—' : price(P.facts.price[g]), b ? `${b.floor ?? 'none'} to ${b.ceiling ?? 'none'}` : 'none', field(V, `floor:${g}`, step), field(V, `ceiling:${g}`, step), hint(...bandNote(P.facts, g))) })),
    acts: (P, V) => P.goods.filter(g => given(V, `floor:${g}`) || given(V, `ceiling:${g}`)).map(good => { const n = k => (given(V, `${k}:${good}`) ? Number(V[`${k}:${good}`]) : P.facts.now[good]?.[k] ?? null); return { type: 'setPriceBand', params: { good, floor: n('floor'), ceiling: n('ceiling') } } }) },
  grantGoods: { title: 'Grant goods in kind', scoped: true, help: 'Goods from the Government’s stock, shared among the chosen people by population and used before anything they buy. You may promise more than you hold: the rest is bought for them as soon as there is money and goods, and the people resent it until it is paid.',
    body: (P, V) => [grantTerms(P, V), ...[...P.facts.needs].sort((a, b) => (b.missing > 0) - (a.missing > 0)).map(r => h('div', { class: 'deb-need', 'data-need': r.goods.join('|') }, h('h4', null, r.goods.join(' or ')), h('p', null, lackText(r)),
      r.goods.map(g => { const have = P.facts.stock[g]; return h('div', { class: 'deb-row' }, h('span', null, g, h('span', { class: 'muted' }, ` (in stock: ${num(have)})`)), slider(V, `grant:${g}`, { max: Math.max(have, Math.ceil(r.toAll ?? 0), 100), step: 'any', unit: '', box: true, held: have, note: v => grantNote(P, V, g, v ?? 0) })) }))), runningGrants(P)],
    acts: (P, V) => P.goods.filter(g => Number(V[`grant:${g}`]) > 0).map(good => { const turns = grantTurns(V), order = grantOrder(V); return { type: 'governmentGrant', params: { good, qty: Number(V[`grant:${good}`]), scope: P.scope, ...(turns > 0 ? { turns } : {}), ...(order !== null ? { order } : {}) } } }) },
  grantWealth: { title: 'Grant wealth', scoped: true, help: 'Money from the treasury, shared among the chosen people by population. You may promise more than you hold: the rest is owed, and the people resent it until it is paid.',
    body: (P, V) => { const f = P.facts, held = f.blocked.map(b => h('p', { class: 'deb-lack' }, b.why === 'barred' ? `${b.groups} groups lack ${num(b.missing)} ${b.goods} because they may not use the market. Money does not help them.` : `${b.groups} groups lack ${num(b.missing)} ${b.goods} because the market has sold out. Money does not help them.`))
      return h('div', null, h('p', { id: 'wealth-need' }, !f.known ? h('span', { class: 'muted' }, 'What they can afford is known after the first turn.')
        : f.need > 0 ? h('span', { class: 'deb-lack' }, `${num(f.need)} wealth needed to survive, in ${f.groups} groups`, h('span', { class: 'muted' }, ` (goods worth ${num(f.goodsCost)}; people spend ${pct(f.spendShare)} of their wealth a turn${f.toAll > f.need * 1.1 ? `; a grant is split by population: ${num(f.toAll)} reaches everyone in need` : ''})`))
          : h('span', { class: held.length ? 'muted' : 'deb-ok' }, held.length ? '0 wealth needed: nobody goes without for lack of money.' : `0 wealth needed. ${NO_HELP}`)), held,
        slider(V, 'wealth', { max: Math.max(Math.floor(f.ledger), Math.ceil(f.toAll ?? 0), 100), unit: '', box: true, held: Math.max(0, f.ledger) }), h('p', { class: 'muted' }, `In the treasury: ${num(f.ledger)}`)) },
    acts: (P, V) => (Number(V.wealth) > 0 ? [{ type: 'grantWealth', params: { scope: P.scope, amount: Number(V.wealth) } }] : []) },
  forgiveDebts: { title: 'Forgive debts', scoped: true, help: 'Voids what the chosen people owe. The Government pays nothing: the creditors lose the money and resent it.',
    body: P => { const f = P.facts, rate = (x, who) => (x === null ? `${who} had no income last turn` : `${pct(x)} of the ${who}’ income last turn`)
      return !f.records ? h('p', { class: 'deb-ok' }, `0 debt. ${NO_HELP}`) : h('div', null, h('p', { id: 'debt-total' }, h('b', null, `${num(f.total)} owed`), f.arrears > 0 ? `, ${num(f.arrears)} of it overdue` : '', `: ${rate(f.toCreditors, 'creditors')}, ${rate(f.toDebtors, 'debtors')}.`),
        debtTable('Creditors, who lose it', f.creditors, 'Creditor'), debtTable('Debtors, who are freed', f.debtors, 'Debtor')) },
    acts: P => (P.facts.records ? [{ type: 'forgiveDebts', params: { scope: P.scope } }] : []) },
}
/** The Rights and Duties, a panel for each: 'rights:<id>' by the group they are listed under, 'duties:<id>'. All Vetoes share one, and so do the Council and the Assemblies. */
export const LAW_IDS = { rights: Object.fromEntries(RIGHT_GROUPS.map((g, i) => [g, [...Object.keys(RIGHT).filter(id => !id.startsWith('Veto.') && RIGHT[id].group === g).sort((a, b) => (b === 'CouncilNational') - (a === 'CouncilNational')).map(id => `rights:${id}`), ...(i === 0 ? ['rights:Veto', 'rights:Assembly'] : [])]])),
  duties: Object.keys(DUTY).filter(id => id !== 'Taxation').map(id => `duties:${id}`) }
const GROUP_TITLE = { 'rights:Veto': 'Veto', 'rights:Assembly': 'Council and Assemblies' }
for (const id of [...Object.values(LAW_IDS.rights).flat(), ...LAW_IDS.duties]) { const [kind, key] = id.split(':'), w = lawWord(kind, key); PANELS[id] = { title: GROUP_TITLE[id] ?? w.name, doc: GROUP_TITLE[id] ? null : w.doc, ...lawPanel(kind, key) } }
/** Whether the game has this law: a game started with older rules may lack one. */
export const inRules = id => { const [kind, key] = id.split(':'); return !key || !!GROUP_TITLE[id] || app.rules[kind].includes(key) }
PANELS.requisition = PANELS['duties:Requisition']

/** Opens the sheet of one measure over the Debate Screen; `add(acts)` puts its measures into the package. `edit` = {values, index}: the measure of the package that is being changed. */
export async function openPanel(id, d, E, add, edit = null) {
  const sheet = document.getElementById('draft'), def = PANELS[id], V = (E.values = { ...edit?.values }), rules = app.rules, relevant = new Set(d.relevantGoods), body = h('div'), problem = h('p', { class: 'deb-lack' })
  const drafted = {}; d.acts.forEach((a, i) => { if (a.type === 'governmentGrant' && i !== edit?.index) drafted[a.params.good] = (drafted[a.params.good] ?? 0) + a.params.qty * Math.max(1, a.params.turns ?? 0) })
  let P = null
  const refresh = () => { const keys = who?.keys() ?? []; P = { rules, relevant, drafted, refresh, scope: def.standing ? who?.standing() : who?.scope(), cells: who?.cells, keys, goods: [...rules.goods].sort((a, b) => relevant.has(b) - relevant.has(a)), facts: measureFacts(app.client, { country: app.me(), id, keys }) }
    problem.textContent = ''; body.replaceChildren(...[!who || keys.length ? def.body(P, V) : h('p', { class: 'muted' }, 'No group matches the ticks.')].flat()) }
  const who = def.scoped ? await whoCard(d, E, () => refresh()) : null
  const submit = async () => { if (who && !P.keys.length) { problem.textContent = 'No group matches the ticks.'; return }
    let acts; try { acts = def.acts(P, V) } catch (e) { problem.textContent = e.message; return }
    if (!acts.length) { problem.textContent = 'Nothing chosen.'; return }
    sheet.replaceChildren(); await add(acts) }
  refresh()
  sheet.replaceChildren(h('div', { class: 'sheet deb-panel', id: 'measureSheet', 'data-panel': id }, h('h3', null, def.title), h('p', { class: 'muted' }, def.help, id === 'tariffs' && relevant.size ? ' Highlighted goods answer the needs under debate.' : null), who?.el, body, problem,
    h('div', { class: 'row neg-foot' }, h('button', { class: 'yes', id: 'measure-add', onclick: submit }, edit ? 'Save changes' : 'Add to package'), h('button', { class: 'no', onclick: () => sheet.replaceChildren() }, 'Cancel')))) }
