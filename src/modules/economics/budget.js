// economics/budget.js — the Government's spending priorities (actions__kb, Government spending): one Allocation Dial over everything the Ledger pays for by itself every turn.
// The player's lines are the stored `spendingDial.entries` (purchases, upkeep, army subsidy). What the Government owes anyway joins the list without being asked, as an item with a known need (`due`):
//   debt (interest), subsidies, priceBands (the share of the Ledger they may use), promise:<id>, order:<id> (orders.js), warehouses, persuasion.
// Such a line may be stored too, once the player has moved it: `floor: null` = all that is due. Its cap is always what is due. The item `keep` is the share of the rest that stays in the Ledger.
import { resolveAllocation } from '../../kernel/allocation.js'
import { bookFlow, bookLine } from '../../kernel/books.js'
import { scopeCtx } from '../administration/module.js'
import * as D from './derive.js'
import { buyQuote, purchase, warehouseDues } from './trade.js'
import { leverKey, subsidyDues } from './levers.js'
import { capitalOf, dialPurchases, upkeepInKind } from './treasury.js'
import { poolUnmetFrom } from './upkeep.js'
import { openOrders, quote, buyForOrder } from './orders.js'
import { openPromises, owedOn, deliverFromStock, settle } from './promises.js'
const sum = a => a.reduce((s, x) => s + x, 0), clamp01 = x => Math.min(1, Math.max(0, x))
/** Paid while the markets clear, before the other lines. */
export const PAID_FIRST = ['debt', 'subsidies', 'priceBands']
/** Paid after the taxes of the turn are in; until then the list only keeps money back for them. */
export const PAID_LAST = ['warehouses', 'persuasion']
/** Lines that stand for a record of the Government and go with it. */
const PER_RECORD = ['promise:', 'order:'], perRecord = id => PER_RECORD.some(x => id.startsWith(x))
const PAID = id => id === 'upkeep' || id === 'standingSubsidy' || id.startsWith('buy:') || perRecord(id)
export const lineId = t => (t.kind === 'item' ? t.id : JSON.stringify(t))
const promiseOf = (g, id) => (id.startsWith('promise:') ? openPromises(g).find(p => p.id === id.slice(8)) : undefined)
const orderOf = (g, id) => (id.startsWith('order:') ? openOrders(g).find(o => o.id === id.slice(6)) : undefined)

/** What each line that is owed anyway needs this turn, at `start` = the Ledger the turn's payments are made from. Outside a turn the subsidies are those of the last one. */
export function duesOf(ctx, country, start) {
  const g = ctx.state.admin.governments[country], e = ctx.state.economy, capital = capitalOf(ctx, country), out = {}
  out.debt = sum((e.obligations ?? []).filter(o => o.debtor === `gov:${country}` && ctx.state.polity.cells[o.creditor]).map(o => o.principal * (e.lastRate?.[D.cellZone(ctx, o.creditor)] ?? ctx.T('credit.r0'))))
  const subsidised = Object.keys(g.subsidies ?? {}).length ? (ctx.scratch?.prod ? sum(subsidyDues(ctx, country).map(x => x[1])) : ctx.state.admin.books?.by[country]?.lines.subsidies?.due ?? 0) : 0
  out.subsidies = Math.min(subsidised, leverKey(ctx, 'subsidy.budgetShare') * start)
  out.priceBands = Object.keys(g.priceBands ?? {}).length ? leverKey(ctx, 'band.budgetShare') * start : 0
  for (const p of openPromises(g)) out[`promise:${p.id}`] = p.unit === 'wealth' ? owedOn(p) : capital ? Math.max(0, owedOn(p) - (g.inventory?.[p.unit] ?? 0)) * buyQuote(ctx, capital, p.unit).price : 0
  for (const o of openOrders(g)) out[`order:${o.id}`] = quote(ctx, country, o).cost                          // only what the sellers have: money for goods nobody has stays free for the next lines
  out.warehouses = warehouseDues(ctx, country); out.persuasion = g.standingPersuasion?.amount ?? 0
  return out }

/** The list in the order it is paid: [{ id, entry (as stored, or the default), stored, due (null for the player's own lines) }]. */
export function budgetLines(ctx, country, start) {
  const g = ctx.state.admin.governments[country], dues = duesOf(ctx, country, start), known = id => id in dues
  const out = (g.spendingDial?.entries ?? []).map(entry => ({ id: lineId(entry.target), entry, stored: true })).filter(l => !perRecord(l.id) || known(l.id)), have = new Set(out.map(l => l.id))
  const add = (id, priority) => { if (!have.has(id)) out.push({ id, entry: { target: { kind: 'item', id }, floor: null, priority, surplusWeight: 0 }, stored: false }) }
  PAID_FIRST.forEach((id, i) => { if (dues[id] > 0) add(id, i - PAID_FIRST.length) })                      // the default order: debts and standing measures, the player's lines, promises and orders by age, then what waits for the taxes
  openPromises(g).forEach((p, i) => add(`promise:${p.id}`, 1e6 + i)); openOrders(g).forEach((o, i) => add(`order:${o.id}`, 1.5e6 + i)); PAID_LAST.forEach((id, i) => { if (dues[id] > 0) add(id, 2e6 + i) })
  return out.map(l => ({ ...l, due: known(l.id) ? dues[l.id] : null })).sort((a, b) => a.entry.priority - b.entry.priority) }

const asEntry = ({ id, entry: e, due }) => (due === null ? { ...e, floor: e.floor ?? 0 }
  : { target: e.target, priority: e.priority, surplusWeight: e.surplusWeight ?? 0, floor: Math.min(due, e.floor ?? due), cap: due, mandatory: e.floor == null && (id === 'debt' || id === 'warehouses') })   // these two may use the reserve
const resolve = (ctx, country, lines, amount) => resolveAllocation({ ...ctx.state.admin.governments[country].spendingDial, entries: lines.map(asEntry) }, Math.max(0, amount), scopeCtx(ctx, country))
const granted = (r, i) => sum(r.rows.filter(x => x.i === i).map(x => x.grant))

/** For the UI: the list with what each line would get if the turn's payments were made from the Ledger as it stands. */
export function forecastBudget(ctx, country) {
  const ledger = ctx.state.admin.governments[country].ledger ?? 0, lines = budgetLines(ctx, country, ledger), r = resolve(ctx, country, lines, ledger)
  return lines.map((l, i) => ({ ...l, need: l.due ?? sum(r.rows.filter(x => x.i === i).map(x => x.floor)), grant: granted(r, i) })) }

/** Once production is known: how much of the Ledger the lines that are paid during the market phase may use (`ctx.scratch.plan[country][id]`). */
export function planBudget(ctx, L0) {
  const plan = (ctx.scratch.plan = {})
  for (const country of Object.keys(ctx.state.admin.governments)) { const lines = budgetLines(ctx, country, L0[country] ?? 0); plan[country] = {}
    if (!lines.some(l => PAID_FIRST.includes(l.id) && l.due > 0)) continue
    const r = resolve(ctx, country, lines, L0[country] ?? 0); lines.forEach((l, i) => { if (PAID_FIRST.includes(l.id)) plan[country][l.id] = granted(r, i) }) } }
export const planned = (ctx, country, id) => ctx.scratch.plan?.[country]?.[id] ?? Infinity
/** What a line of PAID_LAST may still use: whatever the Ledger holds, or only what the list kept back once the player has set an amount for it. */
export const keptBack = (ctx, country, id) => ctx.scratch?.keptBack?.[country]?.[id] ?? Infinity

/** The Ledger step: the market phase's payments come off first, the rest of the list shares what is left of the start-of-turn Ledger, then the turn's income is added. */
export function ledgerUpdate(ctx, L0) {
  for (const country of Object.keys(ctx.state.admin.governments)) { const g = ctx.state.admin.governments[country], start = L0[country] ?? 0, flow = (label, x) => bookFlow(ctx, country, label, x)
    const kind = upkeepInKind(ctx, country, g.spendingDial)                              // upkeep paid from the inventory first counts as extra budget
    const lv = { subsidies: 0, bands: 0, proceeds: 0, ...ctx.scratch.lever?.[country] }, service = ctx.scratch.govService?.[country] ?? 0, first = { debt: service, subsidies: lv.subsidies, priceBands: lv.bands }, before = service + lv.subsidies + lv.bands
    deliverFromStock(ctx, country, budgetLines(ctx, country, start).map(l => promiseOf(g, l.id)).filter(Boolean))
    const all = budgetLines(ctx, country, start), lines = all.filter(l => !PAID_FIRST.includes(l.id)), r = resolve(ctx, country, lines, start + kind - before)
    let spent = 0, cost = 0; const entries = []
    lines.forEach((l, i) => { const rows = r.rows.filter(x => x.i === i), grant = granted(r, i); let used = grant
      if (PAID_LAST.includes(l.id)) { if (l.entry.floor != null) ((ctx.scratch.keptBack ??= {})[country] ??= {})[l.id] = grant; return }
      if (l.id === 'keep' || (l.entry.target.kind === 'item' && !PAID(l.id))) return                          // nothing to pay for: it stays in the Ledger
      if (l.entry.target.kind === 'item' && grant > 0) ((ctx.scratch.itemGrants ??= {})[country] ??= {})[l.id] = grant       // read by War (standingSubsidy)
      const p = promiseOf(g, l.id), o = orderOf(g, l.id)
      if (l.id.startsWith('buy:')) used = grant - dialPurchases(ctx, country, rows)
      else if (o) used = buyForOrder(ctx, country, o, grant)
      else if (p && grant > 0) { let part = { cash: grant }
        if (p.unit !== 'wealth') { const at = capitalOf(ctx, country), got = purchase(ctx, country, p.unit, owedOn(p), at, grant); used = got.cost; part = { goods: got.bought } }
        (ctx.scratch.promisePay ??= []).push([country, p, part]) }
      const floor = sum(rows.map(x => x.floor)); spent += grant; cost += used
      entries.push({ target: l.entry.target, mandatory: !!l.entry.mandatory, floor, grant }); bookLine(ctx, country, l.id, l.due ?? floor, used); flow(p ? 'promises' : o ? 'orders' : l.entry.target.kind === 'item' ? l.id : 'scopeSpending', -used) })
    for (const l of all) if (PAID_FIRST.includes(l.id)) { bookLine(ctx, country, l.id, l.due, first[l.id]); if (l.id !== 'priceBands' && l.due > 0) entries.push({ target: l.entry.target, mandatory: l.id === 'debt', floor: Math.min(l.due, l.entry.floor ?? l.due), grant: first[l.id] }) }
    const upkeep = r.rows.filter(x => x.mandatory && lines[x.i].due === null), need = sum(upkeep.map(x => x.floor))
    g.upkeepFraction = need > 0 ? clamp01(1 - sum(upkeep.map(x => x.grant)) / need) : 0
    g.poolUnmet = poolUnmetFrom(r.rows)                                 // per-pool upkeep shortfall (kb rev 2); replaces last turn's value, read by produceCCO next turn
    const revenue = ctx.scratch.tax[country] ?? 0, tax = ctx.scratch.taxOnly?.[country] ?? revenue, inner = ctx.scratch.innerTax?.[country] ?? 0, loan = g.borrowedThisTurn ?? 0; g.lastRevenue = revenue
    g.ledger = Math.max(0, start + kind - before + lv.proceeds - cost + revenue + loan); g.borrowedThisTurn = 0
    flow('debt', -service); flow('subsidies', -lv.subsidies); flow('priceBands', -lv.bands); flow('bandSales', lv.proceeds); flow('upkeep', kind); flow('tax', tax); flow('tariffs', revenue - tax - inner); if (inner) flow('internalTariffs', inner); flow('loans', loan)
    if (ctx.report?.ledger) ctx.report.ledger[country] = { start, inKind: kind, spent: spent + before, end: g.ledger, upkeepUnmet: g.upkeepFraction, entries } } }      // read by engine/preview.js

/** After the Ledger step: the people get what was set aside for the promises. */
export function payPromises(ctx) { for (const [country, p, part] of ctx.scratch.promisePay ?? []) settle(ctx, country, p, part) }
