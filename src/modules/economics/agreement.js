// economics/agreement.js — what a trade agreement between two Countries would change, in Wealth a turn, read from last turn's market (economics kb, Trade-Zone Network; ai_diplomacy kb, Rule 20). Derived only.
import { once } from '../../kernel/still.js'
import { friction, throughputCap, zoneEdges } from './derive.js'
import { rateOn, zoneTrade } from './trade.js'
const pairOf = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`), clamp01 = x => Math.min(1, Math.max(0, x))
const kept = (ctx, key, make) => { const m = ctx._plan; if (!m) return once(ctx, key, make); if (!m.has(key)) m.set(key, make()); return m.get(key) }

/** Last turn's trade and the borders between trade zones, by pair of Countries: {pair: {flows: [{from, to, good, value, qty, edge?}], edges: [[zone, zone]]}}. */
const borderTrade = ctx => kept(ctx, 'economics.borderTrade', () => {
  const E = ctx.state.economy, T = E.lastTrade, P = ctx.state.world.provinces, out = new Map(), at = (a, b) => { const k = pairOf(a, b); let v = out.get(k); if (!v) out.set(k, v = { flows: [], edges: [] }); return v }
  const foreign = (x, y) => x && y && x !== y
  if (!T) return out
  for (const [route, goods] of Object.entries(E.currentFlow ?? {})) { const [x, y] = route.split('~'), from = P[x]?.owner, to = P[y]?.owner; if (foreign(from, to)) for (const [good, qty] of Object.entries(goods)) at(from, to).flows.push({ from, to, good, qty, value: T.value?.[route]?.[good] ?? 0, edge: [x, y] }) }
  if (T.supply) for (const x of zoneTrade(ctx).across) at(x.from, x.to).flows.push({ from: x.from, to: x.to, good: x.good, qty: x.qty, value: x.qty * x.price })
  for (const [x, y] of zoneEdges(ctx)) if (foreign(P[x]?.owner, P[y]?.owner)) at(P[x].owner, P[y].owner).edges.push([x, y])
  return out })

/** What all cells of a Country took in last turn, in Wealth (not what its Government taxed). */
export function wealthIncome(ctx, country) {
  return kept(ctx, 'economics.wealthIncome', () => { const out = new Map(), I = ctx.state.economy.lastIncome ?? {}, cells = ctx.state.polity.cells
    for (const k in I) { const c = cells[k] && ctx.derive.worldmap.regionOwner(cells[k].region); if (c) out.set(c, (out.get(c) ?? 0) + (I[k].total ?? 0)) }
    return out }).get(country) ?? 0 }

/** `terms` as in a Trade Agreement (`access`, 0-100) or Tariff Exemption (`exemption`, 0-100, optional `goods`). {tariffs: what traders would no longer pay, trade: the worth of the goods that would newly cross}. Both 0 for two Countries that traded nothing with each other: where no goods go now, an agreement alone does not start them. */
export function agreementEffect(ctx, a, b, terms = {}) {
  const none = { tariffs: 0, trade: 0 }, x = borderTrade(ctx).get(pairOf(a, b)); if (!x) return none
  const covers = g => !terms.goods || terms.goods.includes(g), freed = clamp01((terms.exemption ?? 0) / 100), D = ctx.derive.diplomacy, held = D?.tradeAccess?.(a, b) ?? 0, open = Math.max(held, clamp01((terms.access ?? 0) / 100))
  // of what is charged now, an exemption leaves (1 - new) / (1 - old)
  const left = g => { const old = D?.tariffExemption?.(a, b, g) ?? 0; return covers(g) && freed > old ? (1 - freed) / (1 - old) : 1 }, pass = (from, to, g, k = 1) => (1 - k * rateOn(ctx, from, to, g, 'export')) * (1 - k * rateOn(ctx, to, from, g, 'import'))
  let tariffs = 0, trade = 0
  if (freed > 0) for (const f of x.flows) { const k = left(f.good); if (k === 1) continue
    tariffs += f.value * (1 - k) * (rateOn(ctx, f.from, f.to, f.good, 'export') + rateOn(ctx, f.to, f.from, f.good, 'import'))
    if (f.edge) { const now = pass(f.from, f.to, f.good), cap = throughputCap(ctx, ...f.edge) * (D?.tradeFactor?.(...f.edge, f.good) ?? 1) * now; if (cap > 0 && f.qty >= cap * 0.99) trade += f.value * (pass(f.from, f.to, f.good, k) / now - 1) } }      // the border was full: lower tariffs let more through
  if (open > held && x.flows.length) for (const [y, z] of x.edges) { const M = ctx.state.economy.lastMarket, rough = friction(ctx, y, z), through = throughputCap(ctx, y, z)
    for (const good of Object.keys(M?.[y] ?? {})) {
      const up = M[y][good].price <= (M[z]?.[good]?.price ?? 0), lo = up ? M[y][good] : M[z]?.[good], hi = up ? M[z]?.[good] : M[y][good]; if (!lo || !hi || !(hi.price > lo.price * (1 + rough * (1 - open))) || hi.price > lo.price * (1 + rough * (1 - held))) continue      // a wider gap moves goods without the agreement; what stays put then is held back by something else
      const [from, to] = (up ? [y, z] : [z, y]).map(p => ctx.state.world.provinces[p].owner), cap = through * (D?.tradeFactor?.(y, z, good) ?? 1) * pass(from, to, good)
      trade += Math.min(cap, Math.max(0, lo.stock - lo.demand) * ctx.T('flow.share')) * lo.price } }
  return { tariffs, trade } }
/** The same as one number. */
export const agreementWorth = (ctx, a, b, terms) => { const e = agreementEffect(ctx, a, b, terms); return e.tariffs + e.trade }
/** Did goods cross between the two last turn? */
export const tradesWith = (ctx, a, b) => !!borderTrade(ctx).get(pairOf(a, b))?.flows.length
