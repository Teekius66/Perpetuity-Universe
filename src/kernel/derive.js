// kernel/derive.js — per-epoch memo for derived readouts. bump() at every step boundary.
const isString = a => typeof a === 'string'
export function makeMemo() {
  const now = { state: 0, land: 0, fixed: 0 }                         // lifetimes: `land` readouts (who owns what, Regions, presence) outlive a `bump(true)`, `fixed` ones (the shape of the map) every bump
  return {
    /** Everything cached is void; `keepLand` = except the `land` readouts. */
    bump(keepLand = false) { now.state++; if (!keepLand) now.land++ },
    /** `f(ctx, ...args)` cached until the next bump. Every derive has tables of its own, emptied when it is first read in a new epoch, so a bump costs nothing.
     *  One string (nearly every call) and two strings (cell x province, province x Nation) are their own keys; anything else gets a key text. */
    fn(name, fn, ctx, life = 'state') {
      const f = arguments.length > 2 ? fn : (_, ...args) => fn(...args)          // without a ctx: a plain function of its arguments
      let seen = -1, none, hasNone = false; const one = new Map(), two = new Map(), many = new Map()
      return function (a, b) {
        const at = now[life]
        if (seen !== at) { seen = at; none = undefined; hasNone = false; if (one.size) one.clear(); if (two.size) two.clear(); if (many.size) many.clear() }
        const n = arguments.length, live = () => now[life] === at && seen === at
        if (n === 1 && typeof a === 'string') {
          let v = one.get(a); if (v !== undefined || one.has(a)) return v
          v = f(ctx, a); if (live()) one.set(a, v); return v }
        if (n === 2 && typeof a === 'string' && typeof b === 'string') {
          let m = two.get(a), v
          if (m) { v = m.get(b); if (v !== undefined || m.has(b)) return v }
          v = f(ctx, a, b); if (live()) { m = two.get(a); if (!m) two.set(a, m = new Map()); m.set(b, v) } return v }
        if (n === 0) { if (hasNone) return none; const v = f(ctx); if (live()) { none = v; hasNone = true } return v }
        const args = Array.prototype.slice.call(arguments), k = n > 2 && args.every(isString) ? args.join('\u0001') : JSON.stringify(args)
        let v = many.get(k); if (v === undefined && !many.has(k)) { v = f(ctx, ...args); if (live()) many.set(k, v) } return v } },
  }
}
