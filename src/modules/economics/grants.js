// economics/grants.js — goods given for several turns, and the order for goods that a grant can bring along (actions__kb, Government spending).
// governments[c].grants = [{ id, good, qty (per turn), scope, turns (still to come), since, question }]. The first turn is given when the act runs (step 2, actions.js); each later one at the start of step 3,
// from the inventory; what is missing becomes an ordinary promise (promises.js). A grant with no populated cell left in its scope ends.
import { payOrPromise, openPromises, deliverFromStock } from './promises.js'
import { placeOrder, orderNeed, autoOrders } from './orders.js'
const gov = (ctx, c) => ctx.state.admin.governments[c], isTurns = n => Number.isInteger(n) && n >= 0
export const openGrants = g => g?.grants ?? []

/** Why the `turns` and `order` of a grant are not valid, or null. `turns`: 0 = only once, N = N turns in all. `order` = {qty: units in all, null = as much as will be needed; turns: over how many turns}; absent = the game orders what is missing by itself (orders.js, autoOrders); false = no order. */
export function grantTermsError({ turns = 0, order = null }) {
  if (!isTurns(turns)) return 'the turns must be a whole number, 0 for only once'
  if (order === null || order === false) return null
  if (!(order.qty == null || order.qty > 0)) return 'the amount to order must be above 0'
  return isTurns(order.turns) && order.turns >= 1 ? null : 'the order must run for at least one turn' }

/** After the first turn of a grant: keeps the later ones, and notes the order until every measure of the turn has run. */
export function holdGrant(ctx, act) {
  const { good, qty, scope, turns = 0, order = null } = act.params, country = act.actor.country, g = gov(ctx, country)
  if (turns > 1) (g.grants ??= []).push({ id: ctx.nextId('gr'), good, qty, scope, turns: turns - 1, since: ctx.state.meta.turn, question: act.answerOf ?? null, ...(order !== null ? { order } : {}) })
  if (order) (ctx.grantOrders ??= []).push({ country, good, ...order, source: act.answerOf ?? 'grant' }) }

/** Start of the Economy step, before the budget: this turn's part of every running grant, then the orders of the grants decided this turn. These come last so that they see everything promised by then, whichever measure came first. */
export function stepGrants(ctx, GRANT) {
  const turn = ctx.state.meta.turn
  for (const [country, g] of Object.entries(ctx.state.admin.governments)) { if (!g.grants?.length) continue
    deliverFromStock(ctx, country, openPromises(g))                                                       // what is owed already comes first
    for (const x of g.grants) { if (x.since === turn) continue
      if (!GRANT.targets(ctx, country, x).length) { x.turns = 0; continue }
      payOrPromise(ctx, { type: 'governmentGrant', actor: { kind: 'government', country }, params: { good: x.good, qty: x.qty, scope: x.scope, ...(x.order !== undefined ? { order: x.order } : {}) }, answerOf: x.question ?? 'grant' }, GRANT); x.turns-- }
    g.grants = g.grants.filter(x => x.turns > 0) }
  for (const { country, good, qty, turns, source } of ctx.grantOrders ?? []) { const all = qty ?? orderNeed(ctx, country, good).need
    if (all > 1e-6) placeOrder(ctx, country, { good, qty: all / turns, turns, source }) }
  ctx.grantOrders = []
  autoOrders(ctx) }

export function registerGrantActions(reg) {
  const no = r => ({ ok: false, reasons: [r] }), of = (ctx, a) => (a.actor?.kind === 'government' ? gov(ctx, a.actor.country) : null)
  reg.register({ id: 'cancelGrant', module: 'economics', class: 'dial', gateDomain: () => null, defaultVisibility: 'public', costs: () => [],
    validate: (ctx, a) => (openGrants(of(ctx, a)).some(x => x.id === a.params?.id) ? { ok: true } : no('no such grant')),
    apply: (ctx, a) => { const g = of(ctx, a); g.grants = g.grants.filter(x => x.id !== a.params.id) } }) }
