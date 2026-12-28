// economics/trade.js — Warehousing (capacity, construction, upkeep, overflow losses), State tariffs and the Government as buyer (economics kb). All numbers are placeholders.
import { regionCells as keysIn } from './derive.js'
import { parseCellKey } from '../../kernel/ids.js'
import * as D from './derive.js'
import { stockOf, setStock, openStocks, closeStocks } from './stocks.js'
import { bookFlow, bookLine } from '../../kernel/books.js'
import { keptBack } from './budget.js'
import { freedGoods, isFreed } from '../polity/lawEffects.js'
const sum = a => a.reduce((s, x) => s + x, 0), clamp01 = x => Math.min(1, Math.max(0, x))
export const TRADE_DEFAULTS = { 'warehouse.capPerPop': 2, 'warehouse.slowShare': 0.2, 'warehouse.spoilScale': 1, 'warehouse.theft': 0.1, 'warehouse.buildCost': 0.5, 'warehouse.upkeep': 0.02, 'warehouse.perBuilder': 20 }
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

// ---- State tariffs: one rate per Country on goods crossing its border between zones
export const tariffOf = (ctx, country) => ctx.state.economy?.tariffs?.[country] ?? 0
/** The rate `country` charges on a flow with `other` (role 'export' | 'import'): Diplomacy's pair readout (dial + Impose Tariff acts, less Tariff Exemptions) when the Diplomacy module is there, else the dial alone. */
export const rateOn = (ctx, country, other, good, role) => ctx.derive.diplomacy?.tariffRate?.(country, other, good, role) ?? tariffOf(ctx, country)
/** Charged after the cascade, from private Wealth into the two Ledgers: the sellers of the origin zone pay the exporter's rate, the people of the destination zone the importer's. */
export function collectTariffs(ctx) {
  const book = ctx.state.economy?.lastTrade?.tariffs, duties = ctx.state.economy?.lastTrade?.duties, known = new Map()
  const freed = k => { let v = known.get(k); if (v === undefined) known.set(k, v = freedGoods(ctx, k)); return v }      // who pays no tariff on which goods (Freedom from tariffs)
  for (const f of ctx.scratch.borderFlows ?? []) for (const [country, zone, weight, other, role] of [[f.origin, f.from, c => c.salesValue ?? 0, f.destination, 'export'], [f.destination, f.to, c => c.population ?? 0, f.origin, 'import']]) {
    const rate = rateOn(ctx, country, other, f.good, role), due = rate * f.value
    if (duties) ((duties[`${f.from}~${f.to}`] ??= {})[f.good] ??= {})[role] = { rate, paid: 0 }      // the UI's record of each route
    if (!(due > 0) || !country) continue
    const payers = Object.entries(ctx.state.polity.cells).filter(([k]) => D.cellZone(ctx, k) === zone && ctx.derive.worldmap.regionOwner(parseCellKey(k).region) === country)
    const tw = sum(payers.map(([, c]) => weight(c))); if (!(tw > 0)) continue
    let got = 0; for (const [k, c] of payers) {
      if (role === 'import' && isFreed(freed(k), f.good)) continue      // their part is not collected from the others
      const x = Math.min(c.wealth, due * weight(c) / tw); c.wealth -= x; got += x
      if (x > 0 && book) { const r = ((book[zone] ??= {})[parseCellKey(k).region] ??= {}); r[f.good] = (r[f.good] ?? 0) + x } }      // who paid, for the UI
    if (duties) duties[`${f.from}~${f.to}`][f.good][role].paid = got
    ctx.scratch.tax[country] = (ctx.scratch.tax[country] ?? 0) + got } }

// ---- Government as buyer: an ordinary market purchase into the inventory
export function buyQuote(ctx, province, good) { const zone = ctx.derive.economics.zoneOf(province)
  return { zone, price: ctx.state.economy.lastMarket?.[zone]?.[good]?.price ?? ctx.ruleset.goods[good].baseValue * ctx.derive.economics.priceLevel() } }
export function buyGoods(ctx, country, good, qty, province) {
  const g = ctx.state.admin.governments[country], got = purchase(ctx, country, good, qty, province, g.ledger ?? 0); g.ledger -= got.cost
  return got }
/** Takes up to `qty` from the zone into the inventory within `budget` and pays the sellers; the caller has set the money aside. */
export function purchase(ctx, country, good, qty, province, budget) {
  const g = ctx.state.admin.governments[country], { zone, price } = buyQuote(ctx, province, good), zs = D.zones(ctx), ps = zs[D.zoneOf(ctx, province)] ?? [province]
  const stock = sum(ps.map(p => stockOf(ctx, p, good))), bought = Math.max(0, Math.min(qty, stock, price > 0 ? budget / price : qty)); if (!(bought > 0)) return { bought: 0, cost: 0 }
  for (const p of ps) { const has = stockOf(ctx, p, good); setStock(ctx, p, good, has - bought * has / stock) }
  const cost = bought * price; (g.inventory ??= {})[good] = (g.inventory[good] ?? 0) + bought
  const sellers = D.cellsOfZone(ctx, zone).map(([, c]) => c), tp = sum(sellers.map(c => c.population))
  for (const c of sellers) c.wealth += cost * c.population / (tp || 1)
  return { bought, cost } }

export function registerTradeActions(reg) {
  const govOf = (ctx, a) => (a.actor?.kind === 'government' ? ctx.state.admin.governments[a.actor.country] ?? null : null), no = r => ({ ok: false, reasons: [r] })
  const mine = (ctx, a, p) => ctx.state.world.provinces[p]?.owner === a.actor.country
  reg.register({ id: 'setTariff', module: 'economics', class: 'dial', gateDomain: () => 'taxLaw', defaultVisibility: 'public', costs: () => [],
    validate: (ctx, a) => (!govOf(ctx, a) ? no('a Government act') : a.params?.good && !ctx.ruleset.goods?.[a.params.good] ? no('unknown good') : a.params?.rate >= 0 && a.params.rate <= 1 ? { ok: true } : no('the rate must be in [0, 1]')),
    apply: (ctx, a) => { const { rate, good } = a.params                       // with a good: that good's own rate, replacing the general one for it
      if (good) ((ctx.state.economy.goodTariffs ??= {})[a.actor.country] ??= {})[good] = rate; else (ctx.state.economy.tariffs ??= {})[a.actor.country] = rate } })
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
