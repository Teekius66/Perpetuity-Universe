// client/readoutsLedger.js — the Government ledger (ui__kb): what came in and went out last turn, and the spending priorities. Also the figures of the debug grievance slider. Merged into the query table by EngineClient.
import { forecastBudget } from '../modules/economics/budget.js'
import { openOrders, quote, sellersOf, incoming, obligedOf } from '../modules/economics/orders.js'
import { openPromises, owedOn } from '../modules/economics/promises.js'
const sum = a => a.reduce((s, x) => s + x, 0)

/** The populated cells of {country?, nation?, estate?, region?}. */
export const cellsOfScope = (ctx, { country, nation, estate, region }) => Object.values(ctx.state.polity.cells).filter(c => c.population > 0 && (!country || ctx.derive.worldmap.regionOwner(c.region) === country)
  && (!nation || c.nation === nation) && (!estate || c.estate.split('+').includes(estate)) && (!region || c.region === region))
const rows = by => Object.entries(by ?? {}).map(([id, value]) => ({ id, value })).sort((a, b) => b.value - a.value)
const payers = by => Object.entries(by).map(([id, x]) => ({ id, ...x })).sort((a, b) => b.paid - a.paid)
const taxOf = b => { const t = b.tax, tariffs = b.flows.tariffs ?? 0, internalTariffs = b.flows.internalTariffs ?? 0; if (!t && !tariffs && !internalTariffs) return null
  return { paid: (t?.market ?? 0) + (t?.wealth ?? 0), due: t?.due ?? 0, market: t?.market ?? 0, wealth: t?.wealth ?? 0, tariffs, internalTariffs, uncollected: t?.uncollected ?? { control: 0, refused: 0, cash: 0 }, estates: payers(t?.estate ?? {}), regions: payers(t?.region ?? {}), nations: payers(t?.nation ?? {}) } }

export const ledgerReadouts = {
  /** `last` = the last turn: {start, end, in/out: [{id, value}], tax: null | {paid, due, market, wealth, tariffs, internalTariffs, uncollected, estates|regions|nations: [{id, paid, due, income}]}}, ids as in kernel/books.js.
   *  When no turn is on record yet (a new game, an old save) it is the coming turn by dry run, with `estimate: true`.
   *  `lines` in the order they are paid: {id, target, floor (null = all that is due), share (0-100 of the rest), need, grant, owed, last: {due, paid}}; `kept` = the share that stays in the Ledger. */
  ledgerBook(client, ctx, { country }) {
    const g = ctx.state.admin.governments[country], known = ctx.state.admin.books?.by[country], recorded = known && (!known.tax || known.tax.due !== undefined), b = recorded ? known : client.booksAhead(country), all = forecastBudget(ctx, country), total = sum(all.map(l => l.entry.surplusWeight ?? 0)), flows = sign => rows(Object.fromEntries(Object.entries(b?.flows ?? {}).filter(([, v]) => v * sign > 0.005).map(([k, v]) => [k, v * sign])))
    const share = l => (total > 0 ? 100 * (l.entry.surplusWeight ?? 0) / total : 0)
    return { country, ledger: g.ledger ?? 0, reserve: g.spendingDial?.reserve ?? 0, sink: g.spendingDial?.sink ?? 'keep', last: { estimate: !recorded, start: b.start, end: b.end, in: flows(1), out: flows(-1), tax: taxOf(b) },
      lines: all.filter(l => l.id !== 'keep').map(l => ({ id: l.id, target: l.entry.target, entry: l.entry, floor: l.due === null ? l.entry.floor ?? 0 : l.entry.floor ?? null, share: share(l), need: l.need, grant: l.grant, owed: l.due !== null, last: recorded ? b.lines[l.id] ?? null : null })),
      kept: total > 0 ? sum(all.filter(l => l.id === 'keep').map(share)) : 100,
      promises: openPromises(g).map(p => ({ id: p.id, type: p.type, params: p.params, unit: p.unit, total: p.total, paid: p.paid, owed: owedOn(p), since: p.since })),
      orders: openOrders(g).map(o => ({ ...o })) } },
  /** What an order for goods is filled in against: the stock and the orders already running, what each Region and cell could sell now, and what the order as it stands (`qty`, `from`) would buy per turn. */
  orderSheet(client, ctx, { country, good, qty = 0, from = { kind: 'empire' } }) {
    const inventory = ctx.state.admin.governments[country].inventory ?? {}, regions = {}, cells = Object.fromEntries(cellsOfScope(ctx, { country }).map(c => [c.key, 0]))
    for (const s of sellersOf(ctx, country, good, { kind: 'empire' })) { const r = (regions[s.region] ??= { available: 0, worth: 0 }); r.available += s.available; r.worth += s.available * s.price }
    for (const s of sellersOf(ctx, country, good, { kind: 'group', cells: Object.keys(cells) })) cells[s.payees[0]] += s.available
    return { stock: inventory[good] ?? 0, obliged: obligedOf(ctx.state.admin.governments[country], good), incoming: incoming(ctx, country, good), ledger: ctx.state.admin.governments[country].ledger ?? 0, quote: quote(ctx, country, { good, qty, from }), recorded: !!ctx.state.economy.lastTrade,
      regions: [...new Set(Object.keys(cells).map(k => k.split('|')[2]))].sort().map(id => ({ id, available: regions[id]?.available ?? 0, price: regions[id] ? regions[id].worth / regions[id].available : null })),
      cells: Object.entries(cells).map(([key, available]) => ({ key, available })).sort((a, b) => b.available - a.available || (a.key < b.key ? -1 : 1)) } },
  /** For the debug slider: how the scope stands on one need. */
  grievanceLevel(client, ctx, { need, ...scope }) {
    const cells = cellsOfScope(ctx, scope), comp = cells.map(c => ctx.derive.polity.compliance(c.key).total), pop = sum(cells.map(c => c.population))
    return { cells: cells.length, mean: pop ? sum(cells.map(c => (c.grievance?.[need] ?? 0) * c.population)) / pop : 0, over: cells.filter((c, i) => (c.grievance?.[need] ?? 0) > comp[i]).length, lowest: comp.length ? Math.min(...comp) : 0, highest: comp.length ? Math.max(...comp) : 0 } } }
