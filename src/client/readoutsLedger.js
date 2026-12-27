// client/readoutsLedger.js — the Government ledger (ui__kb): what came in and went out last turn, and the spending priorities. Also the figures of the debug grievance slider. Merged into the query table by EngineClient.
import { forecastBudget } from '../modules/economics/budget.js'
import { openPromises, owedOn } from '../modules/economics/promises.js'
const sum = a => a.reduce((s, x) => s + x, 0)

/** The populated cells of {country?, nation?, estate?, region?}. */
export const cellsOfScope = (ctx, { country, nation, estate, region }) => Object.values(ctx.state.polity.cells).filter(c => c.population > 0 && (!country || ctx.derive.worldmap.regionOwner(c.region) === country)
  && (!nation || c.nation === nation) && (!estate || c.estate.split('+').includes(estate)) && (!region || c.region === region))
const rows = by => Object.entries(by ?? {}).map(([id, value]) => ({ id, value })).sort((a, b) => b.value - a.value)

export const ledgerReadouts = {
  /** `last` = null before the first turn: {start, end, in/out: [{id, value}], tax: {market, wealth, estates, regions}}, ids as in kernel/books.js.
   *  `lines` in the order they are paid: {id, target, floor (null = all that is due), share (0-100 of the rest), need, grant, owed, last: {due, paid}}; `kept` = the share that stays in the Ledger. */
  ledgerBook(client, ctx, { country }) {
    const g = ctx.state.admin.governments[country], b = ctx.state.admin.books?.by[country], all = forecastBudget(ctx, country), total = sum(all.map(l => l.entry.surplusWeight ?? 0)), flows = sign => rows(Object.fromEntries(Object.entries(b?.flows ?? {}).filter(([, v]) => v * sign > 0.005).map(([k, v]) => [k, v * sign])))
    const share = l => (total > 0 ? 100 * (l.entry.surplusWeight ?? 0) / total : 0)
    return { country, ledger: g.ledger ?? 0, reserve: g.spendingDial?.reserve ?? 0, sink: g.spendingDial?.sink ?? 'keep', last: b ? { start: b.start, end: b.end, in: flows(1), out: flows(-1), tax: b.tax ? { market: b.tax.market, wealth: b.tax.wealth, estates: rows(b.tax.estate), regions: rows(b.tax.region) } : null } : null,
      lines: all.filter(l => l.id !== 'keep').map(l => ({ id: l.id, target: l.entry.target, entry: l.entry, floor: l.due === null ? l.entry.floor ?? 0 : l.entry.floor ?? null, share: share(l), need: l.need, grant: l.grant, owed: l.due !== null, last: b?.lines[l.id] ?? null })),
      kept: total > 0 ? sum(all.filter(l => l.id === 'keep').map(share)) : 100,
      promises: openPromises(g).map(p => ({ id: p.id, type: p.type, params: p.params, unit: p.unit, total: p.total, paid: p.paid, owed: owedOn(p), since: p.since })) } },
  /** For the debug slider: how the scope stands on one need. */
  grievanceLevel(client, ctx, { need, ...scope }) {
    const cells = cellsOfScope(ctx, scope), comp = cells.map(c => ctx.derive.polity.compliance(c.key).total), pop = sum(cells.map(c => c.population))
    return { cells: cells.length, mean: pop ? sum(cells.map(c => (c.grievance?.[need] ?? 0) * c.population)) / pop : 0, over: cells.filter((c, i) => (c.grievance?.[need] ?? 0) > comp[i]).length, lowest: comp.length ? Math.min(...comp) : 0, highest: comp.length ? Math.max(...comp) : 0 } } }
