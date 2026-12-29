// economics/orders.js — the Government's standing orders for goods (actions__kb, Government spending): so many units of a good every turn, for a number of turns or until cancelled, from the whole Country, some Regions or some cells.
// governments[c].orders = [{ id, good, qty (per turn), turns (left; null = until cancelled), from, since, bought, spent, last?: {qty, bought, spent}, source?, auto? }]
//   from = {kind: 'empire'} | {kind: 'regions', regions} | {kind: 'group', cells}. An order needs no money when it is placed: every turn it is a line of the spending priorities (budget.js, `order:<id>`).
import { parseCellKey } from '../../kernel/ids.js'
import * as D from './derive.js'
import { stockOf, setStock } from './stocks.js'
import { owedOn, openPromises } from './promises.js'
import { stockTrend } from '../../kernel/books.js'
const sum = a => a.reduce((s, x) => s + x, 0), EPS = 1e-6
const gov = (ctx, c) => ctx.state.admin.governments[c], cells = ctx => ctx.state.polity.cells, stockIn = stockOf
const ownCells = (ctx, country) => Object.keys(cells(ctx)).filter(k => cells(ctx)[k].population > 0 && ctx.derive.worldmap.regionOwner(parseCellKey(k).region) === country).sort()

/** The sellers an order may buy from: [{ region, zone, provinces, price, available, payees }], cheapest first. A Region sells what lies in its warehouses and its people share the money by number;
 *  a cell named by the order sells at most what it made this turn, as long as it still lies in its Region, and gets the money itself. Regions that are no longer the Country's drop out. */
export function sellersOf(ctx, country, good, from) {
  const mine = ownCells(ctx, country), by = {}; for (const k of mine) (by[parseCellKey(k).region] ??= []).push(k)
  const made = ctx.state.economy.lastTrade?.cells ?? {}, level = ctx.derive.economics.priceLevel(), base = ctx.ruleset.goods[good].baseValue, market = ctx.state.economy.lastMarket ?? {}, out = []
  for (const region of Object.keys(by).sort()) { if (from.kind === 'regions' && !from.regions.includes(region)) continue
    const named = from.kind === 'group' ? by[region].filter(k => from.cells.includes(k)) : null; if (named && !named.length) continue
    const zones = {}; for (const p of ctx.derive.worldmap.regionProvinces(region)) if (stockIn(ctx, p, good) > EPS) (zones[D.zoneOf(ctx, p)] ??= []).push(p)
    const lies = sum(Object.values(zones).flat().map(p => stockIn(ctx, p, good)))
    for (const [zone, provinces] of Object.entries(zones)) { const here = sum(provinces.map(p => stockIn(ctx, p, good))), price = market[zone]?.[good]?.price ?? base * level, add = (payees, available) => { if (available > EPS) out.push({ region, zone, provinces, price, available, payees }) }
      if (!named) { add(by[region], here); continue }
      const own = named.map(k => made[k]?.[good] ?? 0), all = sum(own), fit = all > lies ? lies / all : 1            // what the named cells made may be partly gone
      named.forEach((k, i) => add([k], own[i] * fit * here / lies)) } }
  return out.sort((a, b) => a.price - b.price || (a.zone < b.zone ? -1 : a.zone > b.zone ? 1 : 0)) }

/** What `qty` would take from the sellers with `budget`: the cheapest zone first, within a zone from everyone in proportion to what they have. Returns { bought, cost, parts: [{ seller, qty }] }. */
function plan(sellers, qty, budget = Infinity) {
  const parts = []; let bought = 0, cost = 0
  for (let i = 0; i < sellers.length;) { const same = []; const { zone, price } = sellers[i]; while (i < sellers.length && sellers[i].zone === zone) same.push(sellers[i++])
    const has = sum(same.map(s => s.available)), take = Math.min(has, qty - bought, price > 0 ? (budget - cost) / price : Infinity); if (!(take > EPS)) continue
    for (const seller of same) parts.push({ seller, qty: take * seller.available / has })
    bought += take; cost += take * price }
  return { bought, cost, parts } }

/** What an order could get now: { available, price (mean of what it would buy; the cheapest seller's when it buys nothing), bought, cost }. */
export function quote(ctx, country, { good, qty, from }) {
  const sellers = sellersOf(ctx, country, good, from), { bought, cost } = plan(sellers, qty)
  return { available: sum(sellers.map(s => s.available)), price: bought > 0 ? cost / bought : sellers[0]?.price ?? null, bought, cost } }

export const openOrders = g => g?.orders ?? []
/** Everything the Government still has to give of a good: open promises and the later turns of running grants. */
export const obligedOf = (g, good) => sum(openPromises(g).filter(p => p.unit === good).map(owedOn)) + sum((g?.grants ?? []).filter(x => x.good === good).map(x => x.qty * x.turns))
/** Buys one turn of an order into the inventory with at most `budget`, which the budget takes off the Ledger. Returns the cost. */
export function buyForOrder(ctx, country, order, budget) {
  const g = gov(ctx, country), { good } = order, { bought, cost, parts } = plan(sellersOf(ctx, country, good, order.from), order.qty, budget)
  const taken = {}; for (const { seller, qty } of parts) for (const p of seller.provinces) taken[p] = (taken[p] ?? 0) + qty * stockIn(ctx, p, good) / sum(seller.provinces.map(q => stockIn(ctx, q, good)))      // shares of the stock before anything leaves it
  for (const [p, q] of Object.entries(taken)) setStock(ctx, p, good, Math.max(0, stockIn(ctx, p, good) - q))
  for (const { seller, qty } of parts) { const people = sum(seller.payees.map(k => cells(ctx)[k].population)); for (const k of seller.payees) cells(ctx)[k].wealth += qty * seller.price * cells(ctx)[k].population / people }
  if (bought > 0) { (g.inventory ??= {})[good] = (g.inventory[good] ?? 0) + bought; order.bought += bought; order.spent += cost }
  order.last = { qty: order.qty, bought, spent: cost }
  return cost }

/** End of the payments of a turn: one turn of every order has passed, whether or not it could buy; a finished order leaves the list and the spending priorities. */
export function closeOrders(ctx) {
  for (const [country, g] of Object.entries(ctx.state.admin.governments)) { if (!g.orders?.length) continue
    for (const o of g.orders) if (o.turns !== null) o.turns--
    dropOrders(ctx, country, o => o.turns !== null && o.turns <= 0) } }
function dropOrders(ctx, country, done) {
  const g = gov(ctx, country), gone = new Set(openOrders(g).filter(done).map(o => `order:${o.id}`)); g.orders = openOrders(g).filter(o => !done(o))
  if (g.spendingDial && gone.size) g.spendingDial.entries = g.spendingDial.entries.filter(e => !gone.has(e.target?.id)) }

/** Adds an order. `source` names what it was made for (a debate, a grant), if anything. */
export function placeOrder(ctx, country, { good, qty, turns, from = { kind: 'empire' }, source }) {
  const g = gov(ctx, country), order = { id: ctx.nextId('po'), good, qty, turns: turns ?? null, from, since: ctx.state.meta.turn, bought: 0, spent: 0, ...(source ? { source } : {}) }
  ;(g.orders ??= []).push(order); return order }

/** Units the open orders have still to buy; an order without an end counts for one turn. Without the automatic order when `own`. */
export const incoming = (ctx, country, good, own = false) => sum(openOrders(gov(ctx, country)).filter(o => o.good === good && !(own && o.auto)).map(o => o.qty * (o.turns ?? 1)))
/** How much of a good to order so that `extra` units can be given on top of what is given away already: { stock, promised, grants, incoming, need }. Open promises take from the stock first but buy what they lack themselves (budget.js). */
export function orderNeed(ctx, country, good, extra = 0) {
  const g = gov(ctx, country), stock = g.inventory?.[good] ?? 0, promised = sum(openPromises(g).filter(p => p.unit === good).map(owedOn)), grants = sum((g.grants ?? []).filter(x => x.good === good).map(x => x.qty * x.turns)), coming = incoming(ctx, country, good)
  return { stock, promised, grants, incoming: coming, need: Math.max(0, extra + grants - Math.max(0, stock - promised) - coming) } }

/** May the game order goods for this grant or promise by itself? Not when the Government chose no order, or its own amount. */
const wantsOrder = order => order !== false && !(order?.qty > 0)
/** The automatic orders (designer 2026-12-29): whoever owes goods over the coming turns buys what the stock, its trend and the Government's own orders will not cover. One order per good, fitted anew every turn to what is still to be given, gone when nothing is missing.
 *  An open promise buys for itself on the market of the capital (budget.js); the order adds only what that market does not hold. */
export function autoOrders(ctx) {
  for (const [country, g] of Object.entries(ctx.state.admin.governments)) {
    const grants = (g.grants ?? []).filter(x => wantsOrder(x.order)), owed = openPromises(g).filter(p => p.unit !== 'wealth' && wantsOrder(p.params?.order)), old = openOrders(g).filter(o => o.auto), done = new Set()
    if (!grants.length && !owed.length && !old.length) continue
    for (const good of new Set([...grants.map(x => x.good), ...owed.map(p => p.unit)])) { const later = grants.filter(x => x.good === good), turns = Math.max(1, ...later.map(x => x.turns)), due = sum(owed.filter(p => p.unit === good).map(owedOn))
      const stock = g.inventory?.[good] ?? 0, open = sum(openPromises(g).filter(p => p.unit === good).map(owedOn)), capital = ctx.derive.countries?.capital?.(country), near = due > 0 && capital ? sum((D.zones(ctx)[D.zoneOf(ctx, capital)] ?? [capital]).map(p => stockIn(ctx, p, good))) : 0
      const need = Math.max(0, Math.min(due, open - stock) - near) + Math.max(0, sum(later.map(x => x.qty * x.turns)) - Math.max(0, stock - open) - turns * stockTrend(g, good, true) - incoming(ctx, country, good, true)); if (!(need > EPS)) continue
      done.add(good); const o = old.find(x => x.good === good); if (o) Object.assign(o, { qty: need / turns, turns }); else placeOrder(ctx, country, { good, qty: need / turns, turns, source: 'obligations' }).auto = true }
    dropOrders(ctx, country, o => o.auto && !done.has(o.good)) } }
/** Cancelling an automatic order holds for everything owed of that good today. */
function noOrderFor(g, good) { for (const x of g.grants ?? []) if (x.good === good) x.order = false; for (const p of openPromises(g)) if (p.unit === good) p.params = { ...p.params, order: false } }

export function registerOrderActions(reg) {
  const no = r => ({ ok: false, reasons: [r] }), govOf = (ctx, a) => (a.actor?.kind === 'government' ? gov(ctx, a.actor.country) ?? null : null)
  reg.register({ id: 'placePurchaseOrder', module: 'economics', class: 'dial', gateDomain: () => null, defaultVisibility: 'public', costs: () => [],
    validate: (ctx, a) => { const { good, qty, turns = null, from = { kind: 'empire' } } = a.params ?? {}, known = ctx.ruleset.goods[good]
      if (!govOf(ctx, a)) return no('a Government act'); if (!known || known.numeraire) return no('choose a good, not the money metal')
      if (!(qty > 0)) return no('the amount must be above 0'); if (turns !== null && !(Number.isInteger(turns) && turns >= 1)) return no('at least one turn')
      if (from.kind === 'empire') return { ok: true }
      const mine = ownCells(ctx, a.actor.country), list = from.kind === 'regions' ? from.regions : from.kind === 'group' ? from.cells : null, own = new Set(from.kind === 'regions' ? mine.map(k => parseCellKey(k).region) : mine)
      if (!list) return no('buy from the Empire, from Regions or from cells'); if (!list.length) return no('choose at least one seller')
      return list.every(x => own.has(x)) ? { ok: true } : no('only your own Regions and cells can sell to an order') },
    apply: (ctx, a) => { const { good, qty, turns, from } = a.params; placeOrder(ctx, a.actor.country, { good, qty, turns, from }) } })
  reg.register({ id: 'cancelPurchaseOrder', module: 'economics', class: 'dial', gateDomain: () => null, defaultVisibility: 'public', costs: () => [],
    validate: (ctx, a) => (openOrders(govOf(ctx, a)).some(o => o.id === a.params?.id) ? { ok: true } : no('no such order')),
    apply: (ctx, a) => { const g = gov(ctx, a.actor.country), o = openOrders(g).find(x => x.id === a.params.id); if (o?.auto) noOrderFor(g, o.good); dropOrders(ctx, a.actor.country, x => x.id === a.params.id) } }) }
