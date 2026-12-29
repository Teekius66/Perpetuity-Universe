// economics/exportWork.js — workshops that work for the zones next door (economics kb, Trade-Zone Network, "Work for neighbours"). Off (0) unless a scenario sets `trade.orders`.
import { balanceOf, throughputCap, zoneEdges } from './derive.js'
import { rateOn } from './trade.js'
export const ORDER_DEFAULTS = { 'trade.orders': 0 }
const orderKey = (ctx, k) => ctx.ruleset?.tuning?.[k]?.value ?? ORDER_DEFAULTS[k]

/** Made goods the workshops of each zone are asked for by the zones next door: Map(zone -> {good: quantity}), or null when the rule is off or nothing was traded yet.
 *  An order = what came over the border last turn plus what the neighbour still lacked of the good, never more than the border lets through. A zone that lacks the good itself, or buys it from next door, gets no order: goods are not made in one zone to be passed on through another. */
export function neighbourWork(ctx) {
  const weight = orderKey(ctx, 'trade.orders'), E = ctx.state.economy, M = E.lastMarket; if (!(weight > 0) || !M) return null
  const goods = Object.entries(ctx.ruleset.goods).filter(([, d]) => d.recipe).map(([g]) => g), P = ctx.state.world.provinces, D = ctx.derive.diplomacy, ways = new Map(), bought = new Set()
  for (const [route, gs] of Object.entries(E.currentFlow ?? {})) for (const g in gs) bought.add(`${route.slice(route.indexOf('~') + 1)}|${g}`)
  for (const [a, b] of zoneEdges(ctx)) for (const [from, to] of [[a, b], [b, a]]) { if (!M[from] || !M[to]) continue
    for (const g of goods) { if (!M[from][g] || !M[to][g]) continue
      if (balanceOf(M[from][g]).lack > 1 || bought.has(`${from}|${g}`)) continue
      const came = E.currentFlow?.[`${from}~${to}`]?.[g] ?? 0, short = balanceOf(M[to][g]).lack; if (!(came + short > 1e-6)) continue
      const A = P[from]?.owner, B = P[to]?.owner, open = (D?.tradeFactor?.(from, to, g) ?? 1) * (A !== B && A && B ? (1 - rateOn(ctx, A, B, g, 'export')) * (1 - rateOn(ctx, B, A, g, 'import')) : 1); if (!(open > 0)) continue
      const k = `${to}|${g}`, l = ways.get(k) ?? []; if (!l.length) ways.set(k, l); l.push({ from, g, came, short, cap: throughputCap(ctx, from, to) * open }) } }
  const out = new Map(), share = Math.max(0.05, ctx.T('flow.share'))
  for (const l of ways.values()) { const room = l.reduce((s, w) => s + Math.max(0, w.cap - w.came), 0)      // several neighbours share what is short, by the room left at their borders
    for (const w of l) { const q = weight * Math.min(w.cap, w.came + (room > 0 ? w.short * Math.max(0, w.cap - w.came) / room : 0)) / share; if (!(q > 1e-6)) continue      // only `flow.share` of a surplus leaves in one turn
      const m = out.get(w.from) ?? {}; m[w.g] = (m[w.g] ?? 0) + q; out.set(w.from, m) } }
  return out.size ? out : null }
