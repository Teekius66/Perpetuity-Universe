// economics/trade.js — Warehousing (capacity, construction, upkeep, overflow losses), State tariffs and the Government as buyer (economics kb). All numbers are placeholders.
import { regionCells as keysIn } from './derive.js'
import { parseCellKey } from '../../kernel/ids.js'
import * as D from './derive.js'
import { stockOf, setStock, openStocks, closeStocks } from './stocks.js'
import { bookFlow, bookLine } from '../../kernel/books.js'
import { keptBack } from './budget.js'
import { freedGoods, isFreed } from '../polity/lawEffects.js'
const sum = a => a.reduce((s, x) => s + x, 0), clamp01 = x => Math.min(1, Math.max(0, x))
export const TRADE_DEFAULTS = { 'warehouse.capPerPop': 2, 'warehouse.slowShare': 0.2, 'warehouse.spoilScale': 1, 'warehouse.theft': 0.1, 'warehouse.buildCost': 0.5, 'warehouse.upkeep': 0.02, 'warehouse.perBuilder': 20, 'purchase.leaveArmies': 1 }
export const tradeKey = (ctx, k) => ctx.ruleset?.tuning?.[k]?.value ?? TRADE_DEFAULTS[k]
export const BUILDERS = 'Builders'
const store = (ctx, p) => (ctx.state.economy.warehouses[p] ??= { capacity: null, stock: {} })
/** A scenario `capacity` wins; otherwise the province's own granaries (capPerPop x population) plus what was built. */
export const capacityOf = (ctx, p) => { const w = ctx.state.economy.warehouses[p] ?? {}; return w.capacity ?? tradeKey(ctx, 'warehouse.capPerPop') * (ctx.state.world.provinces[p]?.population ?? 0) + (w.built ?? 0) + (w.private ?? 0) }
const regionCells = (ctx, p) => { const region = ctx.state.world.regionSnapshot?.assignment?.[p]; return keysIn(ctx, region).map(k => ctx.state.polity.cells[k]) }
/** Share of the Region's people who are rebelling or refusing (tax, hoarding). */
export function unrest(ctx, p) { const cs = regionCells(ctx, p), pop = sum(cs.map(c => c.population))
  return pop > 0 ? sum(cs.filter(c => c.flags?.rebel || (c.defiance?.tax ?? 0) > 0 || (c.hoardFrac ?? 0) > 0).map(c => c.population)) / pop : 0 }
/** End of step 3: what does not fit spoils (perishables at the good's decay rate, the rest slower); unrest also strips non-perishables. The numeraire keeps. */
export function spoilage(ctx) {
  if (!ctx._stocks) { openStocks(ctx, { all: Object.keys(ctx.state.economy.warehouses) }); spoilage(ctx); return closeStocks(ctx) }
  const slow = tradeKey(ctx, 'warehouse.slowShare'), scale = tradeKey(ctx, 'warehouse.spoilScale'), S = ctx._stocks, unruly = new Map()
  const rates = S.goods.map(g => { const good = ctx.ruleset.goods[g]; return good && !good.numeraire ? { rate: good.decayRate ?? 0, perishable: !!good.perishable } : null })
  S.provs.forEach((prov, p) => { let total = 0, any = false; for (const g of S.order[p]) if (rates[g]) { any = true; total += S.qty[g * S.nP + p] }
    if (!any) return
    const region = ctx.state.world.regionSnapshot?.assignment?.[prov]; let u = unruly.get(region); if (u === undefined) unruly.set(region, u = unrest(ctx, prov))
    const over = total > 0 ? clamp01((total - capacityOf(ctx, prov)) / total) : 0, theft = tradeKey(ctx, 'warehouse.theft') * u; if (!over && !theft) return
    for (const g of S.order[p]) { const r = rates[g]; if (!r) continue
      let q = S.qty[g * S.nP + p] * (1 - clamp01(over * scale * r.rate * (r.perishable ? 1 : slow))); if (!r.perishable) q *= 1 - theft
      S.put(p, g, q) } }) }
/** What the built warehouses of a Country cost per turn. Inside a steady pass every Country's bill is added up in one go. */
export function warehouseDues(ctx, country) {
  const E = ctx._eco; if (E?.dues) return E.dues.get(country) ?? 0
  const P = ctx.state.world.provinces, W = ctx.state.economy.warehouses, k = tradeKey(ctx, 'warehouse.upkeep'), all = new Map()
  for (const p in W) { const w = W[p]; if (w.built > 0) { const o = P[p]?.owner; all.set(o, (all.get(o) ?? 0) + w.built * k) } }
  if (E) E.dues = all
  return all.get(country) ?? 0 }
/** Built capacity costs upkeep from the Ledger; the unpaid share of it falls down. */
export function warehouseUpkeep(ctx) {
  const total = {}
  for (const [p, w] of Object.entries(ctx.state.economy.warehouses)) { if (w.private > 0) w.private *= 1 - tradeKey(ctx, 'warehouse.upkeep')      // private granaries wear out
    if (!(w.built > 0)) continue
    const country = ctx.state.world.provinces[p]?.owner, g = ctx.state.admin.governments[country], due = w.built * tradeKey(ctx, 'warehouse.upkeep'); if (!g) continue
    const t = (total[country] ??= { due: 0, paid: 0 }), paid = Math.min(due, Math.max(0, Math.min(g.ledger ?? 0, keptBack(ctx, country, 'warehouses') - t.paid))); g.ledger = (g.ledger ?? 0) - paid; t.due += due; t.paid += paid; if (due > 0) w.built *= paid / due }
  for (const [c, t] of Object.entries(total)) { bookFlow(ctx, c, 'warehouses', -t.paid); bookLine(ctx, c, 'warehouses', t.due, t.paid) } }

// ---- State tariffs. External: on goods that pass between two Countries. Internal: on goods that pass between two Regions of one Country. Both are due wherever goods change hands so, between trade zones or inside one.
export const tariffOf = (ctx, country) => ctx.state.economy?.tariffs?.[country] ?? 0
/** The external rate `country` charges on a flow with `other` (role 'export' | 'import'): Diplomacy's pair readout (dial + Impose Tariff acts, less Tariff Exemptions) when the Diplomacy module is there, else the dial alone. */
export const rateOn = (ctx, country, other, good, role) => ctx.derive.diplomacy?.tariffRate?.(country, other, good, role) ?? tariffOf(ctx, country)
/** The share of what moves between two zones that also changes Region, by where the people of both live (a Region can lie in several zones); 1 when nobody lives in one of them. */
export function crossing(ctx, a, b) {
  const memo = (ctx.scratch.crossing ??= {}), id = a < b ? `${a}~${b}` : `${b}~${a}`; if (memo[id] !== undefined) return memo[id]
  const [x, y] = [a, b].map(z => { const by = {}; for (const [k, c] of D.cellsOfZone(ctx, z)) { const { region } = parseCellKey(k); by[region] = (by[region] ?? 0) + c.population } const all = sum(Object.values(by)); return all > 0 ? Object.fromEntries(Object.entries(by).map(([r, n]) => [r, n / all])) : {} })
  return (memo[id] = clamp01(1 - sum(Object.keys(x).map(r => x[r] * (y[r] ?? 0))))) }

/** Books what requisitions took off each market, for the trade between Regions (`zoneTrade`). */
export function noteTaken(ctx) { const T = ctx.state.economy.lastTrade
  for (const { cell, target, delivered } of ctx.polityQueue.requisitionHits) if (delivered > 0) { const r = (((T.taken ??= {})[D.cellZone(ctx, cell)] ??= {})[parseCellKey(cell).region] ??= {}); r[target] = (r[target] ?? 0) + delivered } }
/** Goods that changed hands inside a trade zone last turn, worked out because the market is pooled: a Region that put in more than its people, workshops and armies took out supplies those that took out more,
 *  its own Country's first (`inside`: from Region to Region), then other Countries (`across`: from Country to Country), each in proportion to both. What left for or came from other zones is taken off first; goods from older stock belong to nobody.
 *  Read from `lastTrade`: what each Region made for the market, less what was requisitioned. */
export function zoneTrade(ctx) {
  const E = ctx.state.economy, T = E.lastTrade, owner = r => ctx.derive.worldmap.regionOwner(r) ?? null, net = {}, moved = {}, inside = [], across = []
  const add = (z, r, g, q) => { if (z && q && owner(r)) { const m = ((net[z] ??= {})[g] ??= {}); m[r] = (m[r] ?? 0) + q } }
  for (const [m, s] of [[T.supply, 1], [T.taken, -1], [T.used, -1], [T.drawn, -1]]) for (const [z, rs] of Object.entries(m ?? {})) for (const [r, gs] of Object.entries(rs)) for (const [g, q] of Object.entries(gs)) add(z, r, g, s * q)
  for (const [key, recs] of Object.entries(E.lastConsumption ?? {})) { const { region } = parseCellKey(key), z = T.home?.[key]; for (const e of recs) for (const g in e.got) add(z, region, g, -e.got[g]) }
  for (const [edge, gs] of Object.entries(E.currentFlow ?? {})) { const [from, to] = edge.split('~'); for (const [g, q] of Object.entries(gs)) { const o = (moved[`${from}~${g}`] ??= { out: 0, in: 0 }), i = (moved[`${to}~${g}`] ??= { out: 0, in: 0 }); o.out += q; i.in += q } }
  const share = (give, take, row) => { const S = sum(give.map(x => x[1])), N = sum(take.map(x => x[1])), q = Math.min(S, N); if (q > 0) for (const [a, s] of give) for (const [b, d] of take) row(a, b, q * s / S * d / N); return q }
  for (const [zone, goods] of Object.entries(net)) for (const [good, by] of Object.entries(goods)) {
    const list = Object.entries(by), gone = moved[`${zone}~${good}`], price = E.lastMarket?.[zone]?.[good]?.price ?? 0, countries = {}
    const left = (total, off) => (off > 0 && total > 0 ? Math.max(0, 1 - off / total) : 1), up = left(sum(list.map(x => Math.max(0, x[1]))), gone?.out), down = left(sum(list.map(x => Math.max(0, -x[1]))), gone?.in)
    for (const [r, q] of list) { const c = (countries[owner(r)] ??= { give: [], take: [] }); if (q > 0 && up > 0) c.give.push([r, q * up]); else if (q < 0 && down > 0) c.take.push([r, -q * down]) }
    const give = [], take = []
    for (const [country, c] of Object.entries(countries)) { share(c.give, c.take, (from, to, qty) => inside.push({ zone, good, country, from, to, qty, price }))
      const rest = sum(c.give.map(x => x[1])) - sum(c.take.map(x => x[1])); if (rest > 0) give.push([country, rest]); else if (rest < 0) take.push([country, -rest]) }
    share(give, take, (from, to, qty) => across.push({ zone, good, from, to, qty, price })) }
  return { inside, across } }

const anyRate = e => ['tariffs', 'internalTariffs'].some(k => Object.values(e?.[k] ?? {}).some(r => r > 0)) || ['goodTariffs', 'internalGoodTariffs'].some(k => Object.values(e?.[k] ?? {}).some(m => Object.values(m).some(r => r > 0)))
/** Charged after the cascade, from private Wealth into the Ledgers. External: the sellers of the origin pay the exporter's rate, the people of the destination the importer's. Internal: once, by the people of the Region that receives the goods. */
export function collectTariffs(ctx) {
  const T = ctx.state.economy?.lastTrade, book = T?.tariffs, known = new Map(), tax = ctx.scratch.tax, traders = new Map(), inner = (ctx.scratch.innerTax = {})
  const freed = k => { let v = known.get(k); if (v === undefined) known.set(k, v = freedGoods(ctx, k)); return v }      // who pays no tariff on which goods (Freedom from tariffs, external and internal alike)
  for (const e of Object.entries(ctx.state.polity.cells)) { const z = D.cellZone(ctx, e[0]), l = traders.get(z); if (l) l.push(e); else traders.set(z, [e]) }
  /** `due` from the cells of `zone` that `mine` picks, by `weight`; whoever is free of tariffs on the good (`free`) does not pay, and their part is not collected from the others. */
  const charge = (country, zone, good, due, mine, weight, free) => {
    if (!(due > 0) || !country) return 0
    const payers = (traders.get(zone) ?? []).filter(([k]) => mine(parseCellKey(k).region)), tw = sum(payers.map(([, c]) => weight(c))); if (!(tw > 0)) return 0
    let got = 0; for (const [k, c] of payers) {
      if (free && isFreed(freed(k), good)) continue
      const x = Math.min(c.wealth, due * weight(c) / tw); c.wealth -= x; got += x
      if (x > 0 && book) { const r = ((book[zone] ??= {})[parseCellKey(k).region] ??= {}); r[good] = (r[good] ?? 0) + x } }      // who paid, for the UI
    tax[country] = (tax[country] ?? 0) + got; return got }
  const of = country => r => ctx.derive.worldmap.regionOwner(r) === country, sold = c => c.salesValue ?? 0, people = c => c.population ?? 0, toll = (country, x) => { inner[country] = (inner[country] ?? 0) + x; return x }
  const both = (origin, destination, from, to, good, value) => { const out = {}
    for (const [country, zone, weight, other, role] of [[origin, from, sold, destination, 'export'], [destination, to, people, origin, 'import']]) { const rate = rateOn(ctx, country, other, good, role); out[role] = { rate, paid: charge(country, zone, good, rate * value, of(country), weight, role === 'import') } }
    return out }
  for (const f of ctx.scratch.borderFlows ?? []) { const d = both(f.origin, f.destination, f.from, f.to, f.good, f.value); if (T?.duties) Object.assign((T.duties[`${f.from}~${f.to}`] ??= {})[f.good] ??= {}, d) }      // the UI's record of each route
  for (const f of ctx.scratch.innerFlows ?? []) { const paid = toll(f.country, charge(f.country, f.to, f.good, f.rate * crossing(ctx, f.from, f.to) * f.value, of(f.country), people, true)); if (T?.duties) ((T.duties[`${f.from}~${f.to}`] ??= {})[f.good] ??= {}).internal = { rate: f.rate, paid } }
  if (!T?.supply || !(anyRate(ctx.state.economy) || ctx.state.diplomacy?.tariffActs?.length)) return
  const { inside, across } = zoneTrade(ctx), received = new Map()
  for (const x of inside) { if (!(D.internalRate(ctx, x.country, x.good) > 0)) continue
    const id = `${x.zone}~${x.to}~${x.good}`, r = received.get(id); if (r) r.value += x.qty * x.price; else received.set(id, { ...x, value: x.qty * x.price }) }
  for (const { zone, to, good, country, value } of received.values()) { const rate = D.internalRate(ctx, country, good)
    ;((T.inner[zone] ??= {})[to] ??= {})[good] = { rate, value, paid: toll(country, charge(country, zone, good, rate * value, r => r === to, people, true)) } }
  for (const x of across) { const d = both(x.from, x.to, x.zone, x.zone, x.good, x.qty * x.price); if (d.export.rate > 0 || d.import.rate > 0) ((T.shared[x.zone] ??= {})[`${x.from}~${x.to}`] ??= {})[x.good] = d } }

// ---- Government as buyer: an ordinary market purchase into the inventory
export function buyQuote(ctx, province, good) { const zone = ctx.derive.economics.zoneOf(province)
  return { zone, price: ctx.state.economy.lastMarket?.[zone]?.[good]?.price ?? ctx.ruleset.goods[good].baseValue * ctx.derive.economics.priceLevel() } }
export function buyGoods(ctx, country, good, qty, province) {
  const g = ctx.state.admin.governments[country], got = purchase(ctx, country, good, qty, province, g.ledger ?? 0); g.ledger -= got.cost
  return got }
/** What the armies supplied from a zone still need of a good this turn, which a Government's purchase leaves on the market: the share `purchase.leaveArmies` of it (0 = purchases may take everything). */
export const leftForArmies = (ctx, zone, good) => tradeKey(ctx, 'purchase.leaveArmies') * (ctx.scratch?.mil?.[zone]?.[good] ?? 0)
/** Takes up to `qty` from the zone into the inventory within `budget` and pays the sellers; the caller has set the money aside. */
export function purchase(ctx, country, good, qty, province, budget) {
  const g = ctx.state.admin.governments[country], { zone, price } = buyQuote(ctx, province, good), zs = D.zones(ctx), ps = zs[D.zoneOf(ctx, province)] ?? [province]
  const stock = sum(ps.map(p => stockOf(ctx, p, good))), bought = Math.max(0, Math.min(qty, stock - leftForArmies(ctx, zone, good), price > 0 ? budget / price : qty)); if (!(bought > 0)) return { bought: 0, cost: 0 }
  for (const p of ps) { const has = stockOf(ctx, p, good); setStock(ctx, p, good, has - bought * has / stock) }
  const cost = bought * price; (g.inventory ??= {})[good] = (g.inventory[good] ?? 0) + bought
  const sellers = D.cellsOfZone(ctx, zone).map(([, c]) => c), tp = sum(sellers.map(c => c.population))
  for (const c of sellers) c.wealth += cost * c.population / (tp || 1)
  return { bought, cost } }

export function registerTradeActions(reg) {
  const govOf = (ctx, a) => (a.actor?.kind === 'government' ? ctx.state.admin.governments[a.actor.country] ?? null : null), no = r => ({ ok: false, reasons: [r] })
  const mine = (ctx, a, p) => ctx.state.world.provinces[p]?.owner === a.actor.country
  reg.register({ id: 'setTariff', module: 'economics', class: 'dial', gateDomain: () => 'taxLaw', defaultVisibility: 'public', costs: () => [],
    validate: (ctx, a) => (!govOf(ctx, a) ? no('a Government act') : a.params?.good && !ctx.ruleset.goods?.[a.params.good] ? no('unknown good') : ![undefined, 'external', 'internal'].includes(a.params?.border) ? no('the border must be external or internal') : a.params?.rate >= 0 && a.params.rate <= 1 ? { ok: true } : no('the rate must be in [0, 1]')),
    apply: (ctx, a) => { const { rate, good, border } = a.params, e = ctx.state.economy, [all, own] = border === 'internal' ? ['internalTariffs', 'internalGoodTariffs'] : ['tariffs', 'goodTariffs']      // no border named = external
      if (good) ((e[own] ??= {})[a.actor.country] ??= {})[good] = rate; else (e[all] ??= {})[a.actor.country] = rate } })                       // with a good: that good's own rate, replacing the general one for it
  reg.register({ id: 'buildWarehouse', module: 'economics', class: 'event', gateDomain: () => null, defaultVisibility: 'public', costs: () => [],
    validate: (ctx, a) => { const g = govOf(ctx, a), p = a.params ?? {}
      if (!g) return no('a Government act'); if (!mine(ctx, a, p.province)) return no('the province must belong to the Country'); if (!(p.amount > 0)) return no('the capacity must be above 0')
      const free = sum(regionCells(ctx, p.province).map(c => Math.max(0, (c.labour?.[BUILDERS] ?? 0) - (c.labourCommitted?.[BUILDERS] ?? 0))))
      if (free * tradeKey(ctx, 'warehouse.perBuilder') < p.amount) return no('not enough free Builders in the Region')
      return (g.ledger ?? 0) >= p.amount * tradeKey(ctx, 'warehouse.buildCost') ? { ok: true } : no('not enough in the Ledger') },
    apply: (ctx, a) => { const g = govOf(ctx, a), { province, amount } = a.params; g.ledger -= amount * tradeKey(ctx, 'warehouse.buildCost'); const w = store(ctx, province); w.built = (w.built ?? 0) + amount } })
  reg.register({ id: 'governmentBuy', module: 'economics', class: 'event', gateDomain: () => null, defaultVisibility: 'public', costs: () => [],
    validate: (ctx, a) => { const g = govOf(ctx, a), p = a.params ?? {}
      if (!g) return no('a Government act'); if (!ctx.ruleset.goods[p.good]) return no('unknown good'); if (!(p.qty > 0)) return no('the quantity must be above 0')
      if (!mine(ctx, a, p.province)) return no('the province must belong to the Country')
      return (g.ledger ?? 0) > 0 ? { ok: true } : no('the Ledger is empty') },
    apply: (ctx, a) => { buyGoods(ctx, a.actor.country, a.params.good, a.params.qty, a.params.province) } })
}
