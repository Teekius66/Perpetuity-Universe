// economics/stocks.js — the warehouses as flat numeric arrays while the economy step runs (spec: economics__spec.md, Turn speed).
// `openStocks` copies every province's stock into one Float64Array (good by good, the provinces of a zone side by side); `closeStocks` writes it back into `state.economy.warehouses`.
// Between the two (`ctx._stocks`) the arrays are the truth: read and write a stock through `stockOf` / `setStock` below, which use the plain records when no pass is open.
// Results are those of the plain records to the last digit: sums run in the same order, and a province's goods keep the order they were first stored in.
import { capacityOf } from './trade.js'

const record = (ctx, p) => (ctx.state.economy.warehouses[p] ??= { capacity: null, stock: {} })      // capacity null = unlimited (JSON-safe)
export const stockOf = (ctx, p, good) => { const S = ctx._stocks; return S ? S.get(p, good) : ctx.state.economy.warehouses[p]?.stock?.[good] ?? 0 }
export function setStock(ctx, p, good, qty) { const S = ctx._stocks; if (S) S.set(p, good, qty); else record(ctx, p).stock[good] = qty }

/** `extra` = goods to make room for besides those of the ruleset and those in store. */
export function openStocks(ctx, zs, extra = []) { return (ctx._stocks = new Stocks(ctx, zs, extra)) }
export function closeStocks(ctx) { ctx._stocks?.write(); ctx._stocks = null }

class Stocks {
  constructor(ctx, zs, extra) {
    this.ctx = ctx
    this.zones = Object.keys(zs); this.zi = new Map(this.zones.map((z, i) => [z, i]))
    this.goods = [...new Set([...Object.keys(ctx.ruleset?.goods ?? {}), ...extra])]; this.gi = new Map(this.goods.map((g, i) => [g, i]))
    const nZ = this.nZones = this.zones.length, provs = this.provs = [], start = this.start = new Int32Array(nZ + 1), pi = this.pi = new Map()
    for (let z = 0; z < nZ; z++) { start[z] = provs.length; for (const p of zs[this.zones[z]]) { pi.set(p, provs.length); provs.push(p) } }
    const nP = this.nP = start[nZ] = provs.length
    this.zoneAt = new Int32Array(nP); for (let z = 0; z < nZ; z++) this.zoneAt.fill(z, start[z], start[z + 1])
    this.records = provs.map(p => record(ctx, p).stock)
    for (const s of this.records) for (const g in s) if (!this.gi.has(g)) { this.gi.set(g, this.goods.length); this.goods.push(g) }      // a good the ruleset does not know still fills a warehouse
    const nG = this.nG = this.goods.length, qty = this.qty = new Float64Array(nG * nP), has = this.has = new Uint8Array(nG * nP), order = this.order = new Array(nP)
    let last = []                                                          // most provinces hold the same goods in the same order: they share one list
    for (let p = 0; p < nP; p++) { const s = this.records[p]; let i = 0, own = null
      for (const g in s) { let k
        if (!own) { k = last[i]; if (k === undefined || this.goods[k] !== g) { own = last.slice(0, i); own.push(k = this.gi.get(g)) } } else own.push(k = this.gi.get(g))
        qty[k * nP + p] = s[g]; has[k * nP + p] = 1; i++ }
      order[p] = last = own ?? (i === last.length ? last : last.slice(0, i)) }
    this.changed = new Uint8Array(nP); this.version = 0
    this.sum = new Float64Array(nG * nZ); this.known = new Uint8Array(nG * nZ)                     // zone totals, summed again after a change
    this.cap = new Float64Array(nP).fill(NaN); this.fill = new Float64Array(nP).fill(NaN) }
  /** What zone `z` holds of good `g` (indexes). */
  total(z, g) { const i = g * this.nZones + z
    if (this.known[i]) return this.sum[i]
    let s = 0; const q = this.qty, o = g * this.nP; for (let k = o + this.start[z], e = o + this.start[z + 1]; k < e; k++) s += q[k]
    this.known[i] = 1; return (this.sum[i] = s) }
  put(p, g, value) { const k = g * this.nP + p, was = this.qty[k]
    if (!this.has[k]) { this.has[k] = 1; this.order[p] = [...this.order[p], g] }
    this.qty[k] = value; this.fill[p] += value - was; this.changed[p] = 1; this.known[g * this.nZones + this.zoneAt[p]] = 0; this.version++ }
  /** Draws up to `want` from a zone, pro rata from its provinces; returns what was taken. */
  take(z, g, want) { const tot = this.total(z, g); if (tot <= 0 || want <= 0) return 0
    const n = Math.min(want, tot), q = this.qty, o = g * this.nP
    for (let p = this.start[z], e = this.start[z + 1]; p < e; p++) { const k = o + p, was = q[k]
      if (!this.has[k]) { this.has[k] = 1; this.order[p] = [...this.order[p], g]; this.changed[p] = 1 }
      if (was !== 0) { q[k] = was - n * was / tot; this.fill[p] += q[k] - was; this.changed[p] = 1 } }
    this.known[g * this.nZones + z] = 0; this.version++; return n }
  /** Everything in one province's warehouses. */
  stored(p) { let s = 0; for (const g of this.order[p]) s += this.qty[g * this.nP + p]; return s }
  /** How much of `left` still fits. The running total answers the clear cases; near the limit the exact sum is taken, so the answer is the exact one. */
  fits(p, left) { let cap = this.cap[p]; if (cap !== cap) cap = this.cap[p] = capacityOf(this.ctx, this.provs[p])      // nothing builds or fills a granary while the arrays are open
    let t = this.fill[p]; if (t !== t) t = this.fill[p] = this.stored(p)
    const slack = 1e-6 * (Math.abs(cap) + t + 1)
    if (cap - t > left + slack) return left
    if (t - cap > slack) return 0
    return Math.min(left, Math.max(0, cap - this.stored(p))) }
  /** Into the zone's warehouses by headroom, first province first; what fits nowhere stays in the first one and spoils (trade.js `spoilage`). */
  add(z, g, amount) { let left = amount; const first = this.start[z], o = g * this.nP
    for (let p = first, e = this.start[z + 1]; p < e; p++) { const n = this.fits(p, left); if (n > 0) { this.put(p, g, this.qty[o + p] + n); left -= n } if (left <= 0) break }
    if (left > 0) this.put(first, g, this.qty[o + first] + left)
    return amount }
  get(prov, good) { const p = this.pi.get(prov), g = this.gi.get(good); return p === undefined || g === undefined ? 0 : this.qty[g * this.nP + p] }
  set(prov, good, value) { this.put(this.pi.get(prov), this.gi.get(good), value) }
  write() { const { qty, nP, goods } = this
    for (let p = 0; p < nP; p++) if (this.changed[p]) { const s = this.records[p]; for (const g of this.order[p]) s[goods[g]] = qty[g * nP + p] } }
}
