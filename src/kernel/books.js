// kernel/books.js — the record of what moved every Government's Ledger during one turn. For the UI and the turn report: no rule reads it back, except the trend of the Government's stock (`stockFlow`), which the automatic orders for goods go by.
// state.admin.books = { turn, by: { [country]: { start, end, flows: {label: signed amount}, tax: {market, wealth, due, uncollected: {control, refused, cash}, estate|region|nation: {id: {paid, due, income}}}, lines: {id: {due, paid}} } } }, replaced every turn.
// A label is an action type (`grantWealth`), a spending line (`buy:Grain`, `debt`) or a source (`tax`, `tariffs`, `loans`); `other` is what no code booked by name.
const EPS = 1e-9
const govs = ctx => ctx.state.admin?.governments ?? {}
const bookOf = (ctx, country) => { const B = ctx.state.admin?.books; return B ? (B.by[country] ??= { start: govs(ctx)[country]?.ledger ?? 0, flows: {}, lines: {} }) : null }

export function openBooks(ctx) { if (!ctx.state.admin?.governments) return
  ctx.state.admin.books = { turn: ctx.state.meta.turn, by: {} }; for (const c of Object.keys(govs(ctx))) bookOf(ctx, c) }
export function closeBooks(ctx) { for (const [c, b] of Object.entries(ctx.state.admin?.books?.by ?? {})) b.end = govs(ctx)[c]?.ledger ?? 0 }
/** Books `amount` (signed: + into the Ledger) under `label`. */
export function bookFlow(ctx, country, label, amount) { const b = Math.abs(amount) > EPS ? bookOf(ctx, country) : null; if (b) b.flows[label] = (b.flows[label] ?? 0) + amount }
export function bookLine(ctx, country, id, due, paid) { const b = bookOf(ctx, country); if (b) b.lines[id] = { due, paid } }
export function bookTax(ctx, country, tax) { const b = bookOf(ctx, country); if (b) b.tax = tax }

const booked = b => { let s = 0; for (const k in b.flows) s += b.flows[k]; return s }
/** Runs `fn` and books under `label` whatever it moved without booking it itself. */
export function watchLedgers(ctx, label, fn) {
  const by = ctx.state.admin?.books?.by; if (!by) return fn()
  const before = Object.entries(govs(ctx)).map(([c, g]) => [c, g.ledger ?? 0, by[c] ? booked(by[c]) : 0]), out = fn()
  for (const [c, was, had] of before) { const g = govs(ctx)[c]; if (g) bookFlow(ctx, c, label, (g.ledger ?? 0) - was - ((by[c] ? booked(by[c]) : 0) - had)) }
  return out }

/** What the Government's stock gains and loses by itself: requisitions and skilled work bring goods in, armies and upkeep take them out. `stockFlow.now` = this turn's, `last` = the turn before. */
export const noteStock = (g, good, q) => { if (g && Math.abs(q) > EPS) { const now = ((g.stockFlow ??= {}).now ??= {}); now[good] = (now[good] ?? 0) + q } }
export function turnStock(ctx) { for (const g of Object.values(ctx.state.admin.governments)) if (g.stockFlow) { if (g.stockFlow.now) g.stockFlow = { last: g.stockFlow.now }; else delete g.stockFlow } }
/** The same per turn, as it is expected to go on. */
export const stockTrend = (g, good, inTurn = false) => (inTurn ? g?.stockFlow?.last : g?.stockFlow?.now)?.[good] ?? 0
