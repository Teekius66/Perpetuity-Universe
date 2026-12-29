// client/readoutsGoods.js — where a good comes from and who uses it (ui__kb, Workspace Specs, Economy): the Goods & Prices tab of the Economy workspace.
// Everything is read from what step 3 recorded last turn (`economy.lastTrade`, `currentFlow`, `lastConsumption`, `lastMarket`); nothing is estimated.
import { zones } from '../modules/economics/derive.js'
import { zoneTrade } from '../modules/economics/trade.js'
import { parseCellKey } from '../kernel/ids.js'
const sum = a => a.reduce((s, x) => s + x, 0), r2 = x => Math.round(x * 100) / 100
/** Which goods a query covers: `good` alone, else those of the list `among`, else all. */
const only = (good, among) => { const set = among && new Set(among); return g => (good ? g === good : !set || set.has(g)) }
const byQty = (a, b) => b.qty - a.qty

/** The trade zones of the last turn, hub -> {owner, provinces}; before the first turn, the zones as they stand. `owner` is the Country whose tariffs apply to the zone. */
export function tradeZones(ctx) {
  const P = ctx.state.world.provinces
  return ctx.state.economy.lastTrade?.zones ?? Object.fromEntries(Object.entries(zones(ctx)).map(([z, ps]) => [z, { owner: P[ps[0]]?.owner ?? null, provinces: ps }])) }

/** The Country's Regions, or those of them listed in `regions` (none listed, or none of them the Country's = the whole Empire). */
export function pickRegions(ctx, country, regions) {
  const P = ctx.state.world.provinces, asg = ctx.state.world.regionSnapshot.assignment
  const own = [...new Set(Object.keys(P).filter(p => P[p].owner === country && P[p].population > 0).map(p => asg[p]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
  const picked = own.filter(r => regions?.includes(r))
  return { own, picked: new Set(picked.length ? picked : own) } }

/** Region -> good -> demand of the last turn: what the people spent and what they lacked, what workshops used up and what armies asked for.
 *  A lack is booked where step 3 books it: on the cheapest alternative that can be produced (`spreadDemand`). */
export function demandByRegion(ctx) {
  const E = ctx.state.economy, gd = ctx.ruleset.goods, out = {}, add = (r, g, q) => { if (q > 0) { const m = (out[r] ??= {}); m[g] = (m[g] ?? 0) + q } }
  const lead = any => { const alts = [...any].sort((a, b) => gd[a].baseValue - gd[b].baseValue || (a < b ? -1 : 1)); return alts.find(a => gd[a].recipe) ?? alts[0] }
  for (const [key, recs] of Object.entries(E.lastConsumption ?? {})) { const r = parseCellKey(key).region
    for (const e of recs) { for (const [g, q] of Object.entries(e.got)) add(r, g, q); add(r, lead(ctx.ruleset.consumption[e.tier][e.i].any), e.need - e.granted - sum(Object.values(e.got))) } }
  for (const m of [E.lastTrade?.used, E.lastTrade?.army]) for (const rs of Object.values(m ?? {})) for (const [r, gs] of Object.entries(rs)) for (const [g, q] of Object.entries(gs)) add(r, g, q)
  return out }

/** Share of a need that was met -> how the people fare. The two limits are proposed (ui__kb). Only a subsistence need can starve anyone. */
export const DECENT = 0.95, STARVING = 0.5
export const level = (met, tier) => (met >= DECENT ? 'decent' : met >= STARVING ? 'short' : tier === 'subsistence' ? 'starvation' : 'severe shortage')

/** What the scope of a goods query stands on: its Regions, the zones they trade in, and every recorded flow that touches those zones.
 *  `sign` = +1 into, -1 out of, 0 between: for external trade seen from the Country (its own zones against the others'), for internal trade from the Regions' zones. */
function tradeScope(ctx, country, regions) {
  const E = ctx.state.economy, P = ctx.state.world.provinces, asg = ctx.state.world.regionSnapshot.assignment, T = E.lastTrade, Z = tradeZones(ctx), { own, picked } = pickRegions(ctx, country, regions)
  const countries = Object.fromEntries(Object.entries(Z).map(([z, v]) => [z, [...new Set(v.provinces.filter(p => P[p]?.population > 0).map(p => P[p].owner).filter(Boolean))].sort()]))
  const mine = new Set(Object.keys(Z).filter(z => Z[z].provinces.some(p => P[p]?.population > 0 && P[p].owner === country && picked.has(asg[p])) || [...picked].some(r => T?.supply[z]?.[r])))
  const flows = []
  for (const [edge, gs] of Object.entries(E.currentFlow ?? {})) { const [from, to] = edge.split('~'); if (!mine.has(from) && !mine.has(to)) continue
    const fromOwner = Z[from]?.owner ?? null, toOwner = Z[to]?.owner ?? null, internal = fromOwner === country && toOwner === country, inside = mine.has(from) && mine.has(to) ? 0 : mine.has(to) ? 1 : -1
    const sign = internal ? inside : fromOwner === country ? -1 : toOwner === country ? 1 : inside
    for (const [good, qty] of Object.entries(gs)) if (qty > 0) flows.push({ from, to, fromOwner, toOwner, internal, sign, good, qty, value: T?.value?.[edge]?.[good] ?? 0 }) }
  return { own, picked, Z, T, mine, countries, flows } }

/** Flows between the same two ends (`ends(flow)` -> [from, to]) netted into one route, pointing the way the balance goes: by amount for one good, by Wealth for several. */
export function netRoutes(flows, ends, oneGood) {
  const by = {}
  for (const f of flows) { const [a, b] = ends(f).map(x => x ?? ''), [x, y] = a <= b ? [a, b] : [b, a], r = (by[`${x}~${y}`] ??= { x, y, there: { qty: 0, value: 0 }, back: { qty: 0, value: 0 }, goods: {} }), forth = a === x, side = forth ? r.there : r.back
    side.qty += f.qty; side.value += f.value; r.goods[f.good] = (r.goods[f.good] ?? 0) + (forth ? f.qty : -f.qty) }
  const m = oneGood ? 'qty' : 'value'
  return Object.values(by).map(({ x, y, there, back, goods }) => { const turn = back[m] > there[m], [t, b] = turn ? [back, there] : [there, back]
    return { from: (turn ? y : x) || null, to: (turn ? x : y) || null, there: t, back: b, net: { qty: t.qty - b.qty, value: t.value - b.value }, goods: Object.entries(goods).map(([good, q]) => ({ good, qty: turn ? -q : q })).sort((g, h) => Math.abs(h.qty) - Math.abs(g.qty)) } }).sort((r, q) => q.net[m] - r.net[m]) }

/** Goods that changed hands inside trade zones, worked out from the records of the last turn (economics/trade.js `zoneTrade`): between Regions of one Country (`inside`) and between Countries (`across`). */
const pooledTrade = ctx => (ctx.state.economy.lastTrade ? zoneTrade(ctx) : { inside: [], across: [] })
/** Goods that changed hands between Countries inside a trade zone they share. */
export const sharedTrade = ctx => pooledTrade(ctx).across
/** Goods that passed from one Region of the Country to another last turn, good by good: {qty, value}; null before the first turn. */
export function regionTrade(ctx, country) {
  const E = ctx.state.economy, T = E.lastTrade; if (!T) return null
  const out = {}, add = (g, qty, value) => { const r = (out[g] ??= { qty: 0, value: 0 }); r.qty += qty; r.value += value }
  for (const x of pooledTrade(ctx).inside) if (x.country === country) add(x.good, x.qty, x.qty * x.price)
  for (const [edge, gs] of Object.entries(E.currentFlow ?? {})) { const [a, b] = edge.split('~'); if (T.zones[a]?.owner === country && T.zones[b]?.owner === country) for (const [g, q] of Object.entries(gs)) add(g, q, T.value?.[edge]?.[g] ?? 0) }
  return out }

/** Region -> good -> what trade brought last turn less what it took away: between trade zones (arrivals shared over the zone by spending, departures by what was made for its market), and inside a zone between Regions and between
 *  Countries (`zoneTrade`). Over a whole Country what passed between its own Regions cancels out. */
export function tradedByRegion(ctx) {
  const E = ctx.state.economy, T = E.lastTrade, out = {}; if (!T) return out
  const W = ctx.derive.worldmap, P = ctx.state.world.provinces, asg = ctx.state.world.regionSnapshot.assignment, spent = {}, made = {}, net = {}, key = (z, g) => `${z}~${g}`
  const book = (m, z, g, r, q) => { if (q > 0) { const b = (m[key(z, g)] ??= {}); b[r] = (b[r] ?? 0) + q } }, add = (r, g, q) => { const m = (out[r] ??= {}); m[g] = (m[g] ?? 0) + q }
  for (const [m, to] of [[T.supply, made], [T.used, spent], [T.drawn, spent]]) for (const [z, rs] of Object.entries(m ?? {})) for (const [r, gs] of Object.entries(rs)) for (const [g, q] of Object.entries(gs)) book(to, z, g, r, q)
  for (const [k, recs] of Object.entries(E.lastConsumption ?? {})) for (const e of recs) for (const [g, q] of Object.entries(e.got)) if (T.home?.[k]) book(spent, T.home[k], g, parseCellKey(k).region, q)
  const people = z => { const by = {}; for (const p of T.zones[z]?.provinces ?? []) if (asg[p]) by[asg[p]] = (by[asg[p]] ?? 0) + (P[p]?.population ?? 0); return by }
  const spread = (list, z, g, q) => { const by = [list, people(z)].map(m => Object.entries(m ?? {})).find(m => sum(m.map(x => x[1])) > 0) ?? [], all = sum(by.map(x => x[1])); for (const [r, w] of by) add(r, g, q * w / all) }
  for (const [edge, gs] of Object.entries(E.currentFlow ?? {})) { const [a, b] = edge.split('~'); for (const [g, q] of Object.entries(gs)) { net[key(a, g)] = (net[key(a, g)] ?? 0) - q; net[key(b, g)] = (net[key(b, g)] ?? 0) + q } }
  for (const [k, q] of Object.entries(net)) { const at = k.lastIndexOf('~'); spread((q > 0 ? spent : made)[k], k.slice(0, at), k.slice(at + 1), q) }
  const { inside, across } = pooledTrade(ctx), of = (m, z, g, country) => Object.fromEntries(Object.entries(m[key(z, g)] ?? {}).filter(([r]) => W.regionOwner(r) === country))
  for (const x of inside) { add(x.from, x.good, -x.qty); add(x.to, x.good, x.qty) }
  for (const x of across) { spread(of(made, x.zone, x.good, x.from), x.zone, x.good, -x.qty); spread(of(spent, x.zone, x.good, x.to), x.zone, x.good, x.qty) }
  return out }

/** What a unit of each good was worth to its user: the price in the zone of `region`'s market or, for a cell, of its own. */
const priceIn = (ctx, zone, good) => ctx.state.economy.lastMarket?.[zone]?.[good]?.price ?? ctx.ruleset.goods[good].baseValue * ctx.derive.economics.priceLevel()

/** Per good: how much was traded without leaving a trade zone, between the Country's own zones, out of and into the Country, and the average price over its zones.
 *  Traded within a zone = what the Country's people, workshops and armies spent there less what reached them from other zones and Countries (arrivals shared by spending). */
function tradeStock(ctx, country, passes, { internal, oneWay, pooled, flows, Z, countries }) {
  const E = ctx.state.economy, T = E.lastTrade; if (!T) return []
  const W = ctx.derive.worldmap, spent = {}, came = {}, rows = {}, row = g => (rows[g] ??= { id: g, within: 0, between: 0, exported: 0, imported: 0 }), key = (z, g) => `${z}~${g}`
  const add = (z, r, g, q) => { if (!z || !(q > 0) || !passes(g)) return; const m = (spent[key(z, g)] ??= { z, g, all: 0, own: 0 }); m.all += q; if (W.regionOwner(r) === country) m.own += q }
  for (const m of [T.used, T.drawn]) for (const [z, rs] of Object.entries(m ?? {})) for (const [r, gs] of Object.entries(rs)) for (const [g, q] of Object.entries(gs)) add(z, r, g, q)
  for (const [k, recs] of Object.entries(E.lastConsumption ?? {})) for (const e of recs) for (const [g, q] of Object.entries(e.got)) add(T.home?.[k], parseCellKey(k).region, g, q)
  for (const f of flows) came[key(f.to, f.good)] = (came[key(f.to, f.good)] ?? 0) + f.qty
  const shared = {}; for (const x of pooled) if (x.to === country) shared[key(x.zone, x.good)] = (shared[key(x.zone, x.good)] ?? 0) + x.qty
  for (const [k, m] of Object.entries(spent)) if (m.own > 0) row(m.g).within += Math.max(0, m.own - (came[k] ?? 0) * m.own / m.all - (shared[k] ?? 0))
  for (const r of internal) row(r.good).between += r.qty
  for (const r of oneWay) row(r.good)[r.from === country ? 'exported' : 'imported'] += r.qty
  const mine = Object.keys(Z).filter(z => countries[z]?.includes(country))
  return Object.values(rows).map(r => ({ ...r, price: sum(mine.map(z => priceIn(ctx, z, r.id))) / (mine.length || 1) })) }

export const goodsReadouts = {
  /** Every good (or `good` alone) for the picked Regions: in stock, made, spent, traded, the Wealth its sale brought and the tax taken on it. */
  goodsBreakdown(client, ctx, { country, regions, good = null, among = null }) {
    const passes = only(good, among)
    const E = ctx.state.economy, P = ctx.state.world.provinces, asg = ctx.state.world.regionSnapshot.assignment, S = tradeScope(ctx, country, regions), { T, picked } = S, rows = {}, row = g => (rows[g] ??= { id: g, tier: ctx.ruleset.goods[g].tier, stock: 0, produced: 0, spent: 0, internal: 0, internalMoved: 0, external: 0, externalMoved: 0, generated: 0, taxed: 0 })
    const each = (m, fn) => { for (const rs of Object.values(m ?? {})) for (const [r, gs] of Object.entries(rs)) if (picked.has(r)) for (const [g, x] of Object.entries(gs)) fn(row(g), x) }
    for (const [p, w] of Object.entries(E.warehouses ?? {})) if (P[p]?.owner === country && picked.has(asg[p])) for (const [g, x] of Object.entries(w.stock)) if (x > 0 && ctx.ruleset.goods[g]) row(g).stock += x
    each(T?.supply, (r, x) => { r.produced += x }); each(T?.used, (r, x) => { r.spent += x }); each(T?.drawn, (r, x) => { r.spent += x }); each(T?.tariffs, (r, x) => { r.taxed += x })
    for (const [key, recs] of Object.entries(E.lastConsumption ?? {})) if (picked.has(parseCellKey(key).region)) for (const e of recs) for (const [g, x] of Object.entries(e.got)) row(g).spent += x
    for (const [key, inc] of Object.entries(E.lastIncome ?? {})) { if (!picked.has(parseCellKey(key).region)) continue
      const sold = sum(Object.values(inc.sales)), onSales = inc.tax.due > 0 ? inc.tax.paid * inc.tax.market / inc.tax.due : 0      // the tax on sales, spread over the goods sold by their value
      for (const [g, v] of Object.entries(inc.sales)) { const r = row(g); r.generated += v; if (sold > 0) r.taxed += onSales * v / sold } }
    for (const f of S.flows) { const r = row(f.good), k = f.internal ? 'internal' : 'external'; r[k] += f.sign * f.qty; r[`${k}Moved`] += f.qty }
    return { recorded: !!T, regions: S.own, picked: [...picked], rows: Object.values(rows).filter(r => passes(r.id)).map(r => ({ ...r, total: r.produced - r.spent + r.internal + r.external })) } },

  /** Who makes and who spends goods (one, or all of them measured by worth), by cell, Nation, Estate or Region. Armies are listed by the Region that supplies them. */
  goodsUsers(client, ctx, { country, good = null, among = null, regions, by = 'cell' }) {
    const passes = only(good, among)
    const E = ctx.state.economy, T = E.lastTrade, { picked } = pickRegions(ctx, country, regions), makers = {}, spenders = {}, has = k => picked.has(parseCellKey(k).region), idOf = k => (by === 'cell' ? k : parseCellKey(k)[by])
    const row = (m, id) => (m[id] ??= { id, cells: new Set(), qty: 0, worth: 0, people: 0, workshops: 0, armies: 0, goods: {} })
    const add = (m, id, key, g, q, worth, as) => { if (!(q > 0) || !passes(g)) return; const r = row(m, id); if (key) r.cells.add(key); r.qty += q; r.worth += worth; r.goods[g] = (r.goods[g] ?? 0) + q; if (as) r[as] += good ? q : worth }
    for (const [k, gs] of Object.entries(T?.cells ?? {})) if (has(k)) for (const [g, q] of Object.entries(gs)) add(makers, idOf(k), k, g, q, E.lastIncome?.[k]?.sales[g] ?? 0)
    for (const [k, recs] of Object.entries(E.lastConsumption ?? {})) if (has(k)) for (const e of recs) for (const [g, q] of Object.entries(e.got)) add(spenders, idOf(k), k, g, q, q * priceIn(ctx, T?.home?.[k], g), 'people')
    for (const [k, gs] of Object.entries(T?.usedBy ?? {})) if (has(k)) for (const [g, q] of Object.entries(gs)) add(spenders, idOf(k), k, g, q, q * priceIn(ctx, T.home[k], g), 'workshops')
    for (const [z, rs] of Object.entries(T?.drawn ?? {})) for (const [r, gs] of Object.entries(rs)) if (picked.has(r)) for (const [g, q] of Object.entries(gs)) add(spenders, `armies supplied from ${r}`, null, g, q, q * priceIn(ctx, z, g), 'armies')
    const list = m => Object.values(m).map(({ cells, goods, ...r }) => ({ ...r, population: Math.round(sum([...cells].map(k => ctx.state.polity.cells[k]?.population ?? 0))), goods: Object.entries(goods).map(([g, qty]) => ({ good: g, qty })).sort(byQty) })).sort((a, b) => (good ? b.qty - a.qty : b.worth - a.worth))
    return { recorded: !!T, makers: list(makers), spenders: list(spenders) } },

  /** Province -> made minus spent last turn, in units of `good` or, for all goods, in Wealth. Raw output is recorded by province; workshops and spending by Region, shared here by population. */
  goodsMap(client, ctx, { country, good = null, among = null }) {
    const passes = only(good, among)
    const E = ctx.state.economy, T = E.lastTrade, P = ctx.state.world.provinces, asg = ctx.state.world.regionSnapshot.assignment, spent = {}, zoneOf = {}, W = ctx.derive.worldmap
    for (const [z, v] of Object.entries(tradeZones(ctx))) for (const p of v.provinces) zoneOf[p] = z
    const add = (r, z, g, q) => { if (passes(g)) spent[r] = (spent[r] ?? 0) + (good ? q : q * priceIn(ctx, z, g)) }
    for (const [k, recs] of Object.entries(E.lastConsumption ?? {})) for (const e of recs) for (const [g, q] of Object.entries(e.got)) add(parseCellKey(k).region, T?.home?.[k], g, q)
    for (const m of [T?.used, T?.drawn]) for (const [z, rs] of Object.entries(m ?? {})) for (const [r, gs] of Object.entries(rs)) for (const [g, q] of Object.entries(gs)) add(r, z, g, q)
    const made = (id, z) => sum(Object.entries(E.lastProduced?.[id] ?? {}).filter(([g]) => passes(g)).map(([g, q]) => (good ? q : q * priceIn(ctx, z, g)))), people = {}, out = {}
    for (const [p, v] of Object.entries(P)) if (v.owner === country && asg[p]) { const r = asg[p], all = (people[r] ??= sum(W.regionProvinces(r).map(q => P[q].population))), share = all > 0 ? v.population / all : 0; out[p] = made(p, zoneOf[p]) + share * (made(r, zoneOf[p]) - (spent[r] ?? 0)) }
    return { recorded: !!T, unit: good ? 'amount' : 'wealth', provinces: out } },

  /** The Trade tab: every route of the Country's goods last turn with prices and tariffs, zone to zone inside the Country and Country to Country outside (one row per good and pair, from the
   *  Country that sends more), how much of each good was traded where, and the net arrows for the map. */
  tradeRoutes(client, ctx, { country, good = null, among = null }) {
    const passes = only(good, among)
    const E = ctx.state.economy, { T, Z, countries, flows: all } = tradeScope(ctx, country), flows = all.filter(f => passes(f.good) && (f.fromOwner === country || f.toOwner === country) && f.fromOwner && f.toOwner)
    const at = (z, g) => E.lastMarket?.[z]?.[g] ?? {}, levyOf = f => { const l = T?.levies?.[f.to]; return l?.value > 0 ? { rate: l.rate, paid: l.paid * f.value / l.value, to: Object.fromEntries(Object.entries(l.to).map(([k, x]) => [k, x * f.value / l.value])) } : { rate: 0, paid: 0, to: {} } }
    const internal = flows.filter(f => f.internal).map(f => { const l = levyOf(f); const own = T?.duties?.[`${f.from}~${f.to}`]?.[f.good]?.internal ?? { rate: 0, paid: 0 }; return { good: f.good, from: f.from, to: f.to, qty: f.qty, value: f.value, priceFrom: at(f.from, f.good).price ?? 0, priceTo: at(f.to, f.good).price ?? 0, cut: at(f.to, f.good).cut ?? 0, rate: l.rate, toll: own.rate, paid: l.paid + own.paid, gains: [...Object.entries(l.to).map(([id, paid]) => ({ kind: 'cell', id, paid })), { kind: 'government', id: country, paid: own.paid }].filter(x => x.paid > 0).sort((a, b) => b.paid - a.paid) } })
    const ext = {}, row = (from, to, g) => (ext[`${from}~${to}~${g}`] ??= { good: g, from, to, qty: 0, value: 0, pf: 0, pt: 0, export: { rate: 0, paid: 0 }, import: { rate: 0, paid: 0 }, local: { rate: 0, paid: 0, to: {} }, routes: [], shared: [] })
    for (const f of flows) { if (f.internal) continue
      const r = row(f.fromOwner, f.toOwner, f.good), d = T?.duties?.[`${f.from}~${f.to}`]?.[f.good], l = levyOf(f); r.qty += f.qty; r.value += f.value; r.pf += f.qty * (at(f.from, f.good).price ?? 0); r.pt += f.qty * (at(f.to, f.good).price ?? 0); r.routes.push({ from: f.from, to: f.to, qty: f.qty })
      for (const k of ['export', 'import']) { r[k].rate += (d?.[k]?.rate ?? 0) * f.value; r[k].paid += d?.[k]?.paid ?? 0 }
      r.local.rate += l.rate * f.value; r.local.paid += l.paid; for (const [k, x] of Object.entries(l.to)) r.local.to[k] = (r.local.to[k] ?? 0) + x }
    const inZones = pooledTrade(ctx), pooled = inZones.across.filter(x => passes(x.good) && (x.from === country || x.to === country))
    for (const x of pooled) { const r = row(x.from, x.to, x.good); r.qty += x.qty; r.value += x.qty * x.price; r.pf += x.qty * x.price; r.pt += x.qty * x.price; r.shared.push({ zone: x.zone, qty: x.qty })
      const d = T?.shared?.[x.zone]?.[`${x.from}~${x.to}`]?.[x.good]; for (const k of ['export', 'import']) { r[k].rate += (d?.[k].rate ?? 0) * x.qty * x.price; r[k].paid += d?.[k].paid ?? 0 } }
    const mine = inZones.inside.filter(x => x.country === country && passes(x.good)), into = {}, at3 = x => `${x.zone}~${x.to}~${x.good}`; for (const x of mine) into[at3(x)] = (into[at3(x)] ?? 0) + x.qty
    const regional = mine.map(x => { const d = T?.inner?.[x.zone]?.[x.to]?.[x.good]; return { good: x.good, from: x.from, to: x.to, zone: x.zone, qty: x.qty, value: x.qty * x.price, toll: d?.rate ?? 0, paid: (d?.paid ?? 0) * x.qty / into[at3(x)] } }).sort((a, b) => b.value - a.value)      // Region to Region inside one zone
    const oneWay = Object.values(ext).map(({ pf, pt, ...r }) => { const w = r.value || 1, rate = x => ({ ...x, rate: x.rate / w }); return { ...r, priceFrom: pf / r.qty, priceTo: pt / r.qty, export: rate(r.export), import: rate(r.import), local: rate(r.local), paid: r.export.paid + r.import.paid + r.local.paid } })
    const sent = Object.fromEntries(oneWay.map(r => [`${r.from}~${r.to}~${r.good}`, r])), external = oneWay.flatMap(r => { const back = sent[`${r.to}~${r.from}~${r.good}`] ?? null; if (back && (back.qty > r.qty || (back.qty === r.qty && r.to < r.from))) return []      // told by the other side's row
      return [{ ...r, back, exported: r.qty, imported: back?.qty ?? 0, balance: r.qty - (back?.qty ?? 0), paid: r.paid + (back?.paid ?? 0) }] })
    const net = netRoutes(flows, f => [f.from, f.to], !!good).map(r => ({ ...r, kind: 'zone' })), inside = Object.values(Object.groupBy(pooled, x => x.zone)).flatMap(xs => netRoutes(xs.map(x => ({ ...x, value: x.qty * x.price })), x => [x.from, x.to], !!good).map(r => ({ ...r, kind: 'country', zone: xs[0].zone })))
    return { recorded: !!T, internal: internal.sort((a, b) => b.value - a.value), regional, external: external.sort((a, b) => b.value - a.value), stock: tradeStock(ctx, country, passes, { internal, oneWay, pooled, flows: all, Z, countries }), arrows: [...net, ...inside].filter(a => a.net[good ? 'qty' : 'value'] > 0),
      zones: Object.fromEntries(Object.entries(Z).map(([z, v]) => [z, { owner: v.owner, countries: countries[z] ?? [], provinces: v.provinces }])) } },

  /** One good, demand side: every need it can serve, by cell, Nation, Estate or Region (`by`), and what workshops used, and what armies asked for and received. */
  goodDemand(client, ctx, { country, good, regions, by = 'cell' }) {
    const E = ctx.state.economy, { own, picked } = pickRegions(ctx, country, regions), cells = Object.values(ctx.state.polity.cells).filter(c => picked.has(parseCellKey(c.key).region)), needs = []
    for (const [tier, items] of Object.entries(ctx.ruleset.consumption)) items.forEach((item, i) => { if (!item.any.includes(good)) return
      const rows = {}
      for (const c of cells) { const rec = E.lastConsumption?.[c.key]?.find(r => r.tier === tier && r.i === i); if (!rec) continue
        const id = by === 'cell' ? c.key : parseCellKey(c.key)[by], eaten = sum(Object.values(rec.got)), missing = Math.max(0, rec.need - rec.granted - eaten), met = rec.need > 0 ? 1 - missing / rec.need : 1
        const r = (rows[id] ??= { id, population: 0, need: 0, used: 0, other: 0, granted: 0, missing: 0, badlyOff: 0, causes: {} })
        r.population += c.population; r.need += rec.need; r.used += rec.got[good] ?? 0; r.other += eaten - (rec.got[good] ?? 0); r.granted += rec.granted; r.missing += missing
        if (met < STARVING) r.badlyOff += c.population
        if (rec.why) r.causes[rec.why] = (r.causes[rec.why] ?? 0) + missing }
      const list = Object.values(rows).map(r => { const met = r.need > 0 ? 1 - r.missing / r.need : 1; return { ...r, population: Math.round(r.population), badlyOff: Math.round(r.badlyOff), met: r2(met), level: level(met, tier), why: Object.entries(r.causes).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null } })
      needs.push({ tier, any: item.any, rows: list.sort((a, b) => a.met - b.met || b.need - a.need) }) })
    const of = m => { const out = {}; for (const rs of Object.values(m ?? {})) for (const [region, gs] of Object.entries(rs)) if (picked.has(region) && gs[good] > 0) out[region] = (out[region] ?? 0) + gs[good]
      return Object.entries(out).map(([region, qty]) => ({ region, qty })).sort(byQty) }
    const workshops = of(E.lastTrade?.used), armies = of(E.lastTrade?.army), drawn = Object.fromEntries(of(E.lastTrade?.drawn).map(r => [r.region, r.qty]))
    for (const r of armies) r.got = drawn[r.region] ?? 0
    return { recorded: !!E.lastConsumption, regions: own, picked: [...picked], needs, workshops, armies, totals: { need: sum(needs.flatMap(n => n.rows.map(r => r.need))), used: sum(needs.flatMap(n => n.rows.map(r => r.used))), workshops: sum(workshops.map(r => r.qty)), armies: sum(armies.map(r => r.qty)) } } },
}
