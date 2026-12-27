// economics/promises.js — what the Government has promised in a debate and could not pay at once (actions__kb, Government spending).
// governments[c].promises = [{ id, type, params, unit: 'wealth' | <good>, total, paid, since, question }]: a debt to the people of its scope, not to a lender.
// An act can become a promise when its action type declares `obligation` = { unit(params), total(params), pay(ctx, country, params, amount, total), targets(ctx, country, params) } and the act answers a debate (`answerOf`).
// Payment: at once from what the Government has (step 2), then every turn through its spending priorities (budget.js), goods from the inventory first. Numbers are placeholders.
export const PROMISE_DEFAULTS = { 'promise.grievance': 0.3 }      // the Fairness modifier while the whole promise is unpaid; scaled by the unpaid share
export const promiseKey = (ctx, k) => ctx.ruleset?.tuning?.[k]?.value ?? PROMISE_DEFAULTS[k]
const EPS = 1e-6, gov = (ctx, c) => ctx.state.admin.governments[c]
export const owedOn = p => Math.max(0, p.total - p.paid)
export const openPromises = g => (g?.promises ?? []).filter(p => owedOn(p) > EPS)
const specOf = (ctx, type) => ctx.registry.get(type).obligation
const hasOf = (g, unit) => Math.max(0, (unit === 'wealth' ? g.ledger : g.inventory?.[unit]) ?? 0)

/** What the Government lacks today to carry out `act`: null when it is covered or the act can not become a promise, else { unit, need, have }. */
export function shortfallOf(ctx, act, spec = specOf(ctx, act.type)) {
  const g = gov(ctx, act.actor?.country); if (!spec || !g) return null
  const unit = spec.unit(act.params), need = spec.total(act.params), have = hasOf(g, unit)
  return need > have + EPS ? { unit, need, have } : null }

/** Pays `amount` of an act out of the Government's means. */
function hand(ctx, country, spec, params, unit, amount, total) {
  const g = gov(ctx, country); if (unit === 'wealth') g.ledger -= amount; else g.inventory[unit] = Math.max(0, g.inventory[unit] - amount)
  spec.pay(ctx, country, params, amount, total) }

/** The `apply` of an act that can become a promise. An act of its own needs the whole amount (its `validate` says so); an answer to a debate pays what there is and owes the rest. */
export function payOrPromise(ctx, act, spec = specOf(ctx, act.type)) {
  const country = act.actor.country, g = gov(ctx, country), unit = spec.unit(act.params), total = spec.total(act.params), short = shortfallOf(ctx, act, spec)
  if (short && !act.answerOf) return
  const now = short ? short.have : total
  if (now > EPS) hand(ctx, country, spec, act.params, unit, now, total)
  if (short) (g.promises ??= []).push({ id: ctx.nextId('pr'), type: act.type, params: act.params, unit, total, paid: now > EPS ? now : 0, since: ctx.state.meta.turn, question: act.answerOf }) }

/** Hands over what the inventory already holds of the promised goods, in the order given. */
export function deliverFromStock(ctx, country, promises) {
  const g = gov(ctx, country)
  for (const p of promises) { if (p.unit === 'wealth') continue
    const q = Math.min(owedOn(p), hasOf(g, p.unit)); if (q > EPS) { hand(ctx, country, specOf(ctx, p.type), p.params, p.unit, q, p.total); p.paid += q } } }

/** Passes on money the budget has already taken off the Ledger (`cash`), or goods it has just bought into the inventory (`goods`). */
export function settle(ctx, country, p, { cash = 0, goods = 0 }) {
  if (cash > 0) specOf(ctx, p.type).pay(ctx, country, p.params, cash, p.total)
  if (goods > 0) hand(ctx, country, specOf(ctx, p.type), p.params, p.unit, goods, p.total)
  p.paid += cash + goods }

/** End of the payments of a turn: kept promises leave the list and the spending priorities; the people of a promise still open after its first turn hold it against the Government (one Fairness modifier per promise, renewed while it is owed). */
export function closePromises(ctx) {
  const turn = ctx.state.meta.turn
  for (const [country, g] of Object.entries(ctx.state.admin.governments)) { if (!g.promises?.length) continue
    g.promises = openPromises(g).filter(p => specOf(ctx, p.type).targets(ctx, country, p.params).length)        // nobody left to pay: the promise lapses
    const open = new Set(g.promises.map(p => `promise:${p.id}`))
    if (g.spendingDial) g.spendingDial.entries = g.spendingDial.entries.filter(e => !String(e.target?.id ?? '').startsWith('promise:') || open.has(e.target.id))
    for (const p of g.promises) { if (p.since >= turn) continue
      const value = promiseKey(ctx, 'promise.grievance') * owedOn(p) / p.total, id = `promise.${p.id}`
      for (const k of specOf(ctx, p.type).targets(ctx, country, p.params)) { const c = ctx.state.polity.cells[k]
        c.fairnessMods = [...(c.fairnessMods ?? []).filter(m => m.id !== id), { id, value, decay: { kind: 'exp', rateKey: 'opinion.modDecay' }, turn, source: 'promise' }] } } } }
