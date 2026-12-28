// economics/income.js — what every cell earned and paid in the last market phase (step 3). A record for the UI: nothing in the game reads it back.
// state.economy.lastIncome[cellKey] = { total, sales: {good: value}, purchases, tax: {market, wealth, due, paid}, requisition, flows: {<stage>: signed change of Wealth} }
//   total = gross income: market sales plus what the other stages paid to the cell; new loans are not income.
//   tax.market / tax.wealth = the two parts of what the law asks (`due`); paid = what was collected; weak = out of the Government's reach (Control), refused = withheld by refusal; what is left was not there in cash. requisition = base value of the goods taken before they could be sold.
import * as D from './derive.js'
import { sellPrice } from './laws.js'
const sum = a => a.reduce((s, x) => s + x, 0)
export const NOT_INCOME = ['loans']
const cells = ctx => ctx.state.polity.cells

export function openIncome(ctx) {
  ctx.scratch.income = Object.fromEntries(Object.keys(cells(ctx)).map(k => [k, { total: 0, sales: {}, purchases: 0, tax: { market: 0, wealth: 0, due: 0, paid: 0 }, requisition: 0, flows: {} }])) }
/** Runs one stage of step 3 and books the change of each cell's Wealth under `name`. */
export function stage(ctx, name, fn) {
  const before = Object.entries(cells(ctx)).map(([k, c]) => [k, c.wealth]); fn()
  for (const [k, w] of before) { const d = (cells(ctx)[k]?.wealth ?? w) - w, f = ctx.scratch.income[k]?.flows; if (d && f) f[name] = (f[name] ?? 0) + d } }
/** After the cascade: what each cell put on the market, at the price it was sold for. */
export function recordSales(ctx) {
  for (const [k, goods] of Object.entries(ctx.scratch.prod)) { const r = ctx.scratch.income[k]; if (!r) continue
    const z = D.cellZone(ctx, k); for (const [g, q] of Object.entries(goods)) { const v = q * sellPrice(ctx, k, g, z); if (v > 0) r.sales[g] = v } } }
export function closeIncome(ctx) {
  for (const r of Object.values(ctx.scratch.income)) r.total = sum(Object.values(r.sales)) + sum(Object.entries(r.flows).filter(([n, v]) => v > 0 && !NOT_INCOME.includes(n)).map(([, v]) => v))
  ctx.state.economy.lastIncome = ctx.scratch.income }
