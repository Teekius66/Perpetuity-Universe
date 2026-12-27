// client/readoutsGoods.js — where a good comes from and who uses it (ui__kb, Workspace Specs, Economy): the Goods & Prices tab of the Economy workspace.
// Everything is read from what step 3 recorded last turn (`economy.lastTrade`, `currentFlow`, `lastConsumption`, `lastMarket`); nothing is estimated.
import { zones } from '../modules/economics/derive.js'
import { parseCellKey } from '../kernel/ids.js'
const sum = a => a.reduce((s, x) => s + x, 0), r2 = x => Math.round(x * 100) / 100
const byQty = (a, b) => b.qty - a.qty

/** The trade zones of the last turn, hub -> {owner, provinces}; before the first turn, the zones as they stand. `owner` is the Country whose tariffs apply to the zone. */
export function tradeZones(ctx) {
  const P = ctx.state.world.provinces
  return ctx.state.economy.lastTrade?.zones ?? Object.fromEntries(Object.entries(zones(ctx)).map(([z, ps]) => [z, { owner: P[ps[0]]?.owner ?? null, provinces: ps }])) }

/** The Country's Regions, or those of them listed in `regions` (none listed, or none of them the Country's = the whole Empire). */
function pickRegions(ctx, country, regions) {
  const P = ctx.state.world.provinces, asg = ctx.state.world.regionSnapshot.assignment
  const own = [...new Set(Object.keys(P).filter(p => P[p].owner === country && P[p].population > 0).map(p => asg[p]).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
  const picked = own.filter(r => regions?.includes(r))
  return { own, picked: new Set(picked.length ? picked : own) } }

/** Region -> good -> demand of the last turn: what the people consumed and what they lacked, what workshops used up and what armies asked for.
 *  A lack is booked where step 3 books it: on the cheapest alternative that can be produced (`spreadDemand`). */
export function demandByRegion(ctx) {
  const E = ctx.state.economy, gd = ctx.ruleset.goods, out = {}, add = (r, g, q) => { if (q > 0) { const m = (out[r] ??= {}); m[g] = (m[g] ?? 0) + q } }
  const lead = any => { const alts = [...any].sort((a, b) => gd[a].baseValue - gd[b].baseValue || (a < b ? -1 : 1)); return alts.find(a => gd[a].recipe) ?? alts[0] }
  for (const [key, recs] of Object.entries(E.lastConsumption ?? {})) { const r = parseCellKey(key).region
    for (const e of recs) { for (const [g, q] of Object.entries(e.got)) add(r, g, q); add(r, lead(ctx.ruleset.consumption[e.tier][e.i].any), e.need - e.granted - sum(Object.values(e.got))) } }
  for (const m of [E.lastTrade?.used, E.lastTrade?.army]) for (const rs of Object.values(m ?? {})) for (const [r, gs] of Object.entries(rs)) for (const [g, q] of Object.entries(gs)) add(r, g, q)
  return out }

/** Share of a need that was met -> how the people fare. The two limits are proposed (ui__kb). Only a subsistence need can starve anyone. */
export const DECENT = 0.95, STARVING = 0.5
export const level = (met, tier) => (met >= DECENT ? 'decent' : met >= STARVING ? 'short' : tier === 'subsistence' ? 'starvation' : 'severe shortage')

/** What the scope of a goods query stands on: its Regions, the zones they trade in, and every recorded flow that touches those zones.
 *  `sign` = +1 into, -1 out of, 0 between: for external trade seen from the Country (its own zones against the others'), for internal trade from the Regions' zones. */
function tradeScope(ctx, country, regions) {
  const E = ctx.state.economy, P = ctx.state.world.provinces, asg = ctx.state.world.regionSnapshot.assignment, T = E.lastTrade, Z = tradeZones(ctx), { own, picked } = pickRegions(ctx, country, regions)
  const countries = Object.fromEntries(Object.entries(Z).map(([z, v]) => [z, [...new Set(v.provinces.filter(p => P[p]?.population > 0).map(p => P[p].owner).filter(Boolean))].sort()]))
  const mine = new Set(Object.keys(Z).filter(z => Z[z].provinces.some(p => P[p]?.population > 0 && P[p].owner === country && picked.has(asg[p])) || [...picked].some(r => T?.supply[z]?.[r])))
  const flows = []
  for (const [edge, gs] of Object.entries(E.currentFlow ?? {})) { const [from, to] = edge.split('~'); if (!mine.has(from) && !mine.has(to)) continue
    const fromOwner = Z[from]?.owner ?? null, toOwner = Z[to]?.owner ?? null, internal = fromOwner === country && toOwner === country, inside = mine.has(from) && mine.has(to) ? 0 : mine.has(to) ? 1 : -1
    const sign = internal ? inside : fromOwner === country ? -1 : toOwner === country ? 1 : inside
    for (const [good, qty] of Object.entries(gs)) if (qty > 0) flows.push({ from, to, fromOwner, toOwner, internal, sign, good, qty, value: T?.value?.[edge]?.[good] ?? 0 }) }
  return { own, picked, Z, T, mine, countries, flows } }

/** Flows between the same two ends (`ends(flow)` -> [from, to]) netted into one route, pointing the way the balance goes: by amount for one good, by Wealth for several. */
export function netRoutes(flows, ends, oneGood) {
  const by = {}
  for (const f of flows) { const [a, b] = ends(f).map(x => x ?? ''), [x, y] = a <= b ? [a, b] : [b, a], r = (by[`${x}~${y}`] ??= { x, y, there: { qty: 0, value: 0 }, back: { qty: 0, value: 0 }, goods: {} }), forth = a === x, side = forth ? r.there : r.back
    side.qty += f.qty; side.value += f.value; r.goods[f.good] = (r.goods[f.good] ?? 0) + (forth ? f.qty : -f.qty) }
  const m = oneGood ? 'qty' : 'value'
  return Object.values(by).map(({ x, y, there, back, goods }) => { const turn = back[m] > there[m], [t, b] = turn ? [back, there] : [there, back]
    return { from: (turn ? y : x) || null, to: (turn ? x : y) || null, there: t, back: b, net: { qty: t.qty - b.qty, value: t.value - b.value }, goods: Object.entries(goods).map(([good, q]) => ({ good, qty: turn ? -q : q })).sort((g, h) => Math.abs(h.qty) - Math.abs(g.qty)) } }).sort((r, q) => q.net[m] - r.net[m]) }

export const goodsReadouts = {
  /** Every good (or `good` alone) for the picked Regions: made, consumed, traded, the Wealth its sale brought and the tax taken on it; and the net trade routes. */
  goodsBreakdown(client, ctx, { country, regions, good = null }) {
    const E = ctx.state.economy, S = tradeScope(ctx, country, regions), { T, picked } = S, rows = {}, row = g => (rows[g] ??= { id: g, tier: ctx.ruleset.goods[g].tier, produced: 0, consumed: 0, internal: 0, internalMoved: 0, external: 0, externalMoved: 0, generated: 0, taxed: 0 })
    const each = (m, fn) => { for (const rs of Object.values(m ?? {})) for (const [r, gs] of Object.entries(rs)) if (picked.has(r)) for (const [g, x] of Object.entries(gs)) fn(row(g), x) }
    each(T?.supply, (r, x) => { r.produced += x }); each(T?.used, (r, x) => { r.consumed += x }); each(T?.drawn, (r, x) => { r.consumed += x }); each(T?.tariffs, (r, x) => { r.taxed += x })
    for (const [key, recs] of Object.entries(E.lastConsumption ?? {})) if (picked.has(parseCellKey(key).region)) for (const e of recs) for (const [g, x] of Object.entries(e.got)) row(g).consumed += x
    for (const [key, inc] of Object.entries(E.lastIncome ?? {})) { if (!picked.has(parseCellKey(key).region)) continue
      const sold = sum(Object.values(inc.sales)), onSales = inc.tax.due > 0 ? inc.tax.paid * inc.tax.market / inc.tax.due : 0      // the tax on sales, spread over the goods sold by their value
      for (const [g, v] of Object.entries(inc.sales)) { const r = row(g); r.generated += v; if (sold > 0) r.taxed += onSales * v / sold } }
    for (const f of S.flows) { const r = row(f.good), k = f.internal ? 'internal' : 'external'; r[k] += f.sign * f.qty; r[`${k}Moved`] += f.qty }
    const list = Object.values(rows).filter(r => !good || r.id === good).map(r => ({ ...r, total: r.produced - r.consumed + r.internal + r.external })), fl = S.flows.filter(f => !good || f.good === good), zoneEnds = f => [f.from, f.to], out = fl.filter(f => !f.internal)
    return { recorded: !!T, regions: S.own, picked: [...picked], rows: list, internal: netRoutes(fl.filter(f => f.internal), zoneEnds, !!good), externalZones: netRoutes(out, zoneEnds, !!good), externalCountries: netRoutes(out, f => [f.fromOwner, f.toOwner], !!good),
      zones: Object.fromEntries([...new Set(fl.flatMap(zoneEnds))].map(z => [z, { owner: S.Z[z]?.owner ?? null, countries: S.countries[z] ?? [] }])) } },

  /** One good, supply side: who makes it (by cell, Nation, Estate or Region) and who else sells it in the same trade zones. */
  goodSupply(client, ctx, { country, good, regions, by = 'region' }) {
    const E = ctx.state.economy, S = tradeScope(ctx, country, regions), { T, picked, mine } = S, cells = ctx.state.polity.cells, makers = {}, sharedOwn = [], sharedForeign = {}
    for (const [key, gs] of Object.entries(T?.cells ?? {})) { if (!(gs[good] > 0) || !picked.has(parseCellKey(key).region)) continue
      const id = by === 'cell' ? key : parseCellKey(key)[by], r = (makers[id] ??= { id, population: 0, qty: 0, wealth: 0 }); r.population += cells[key]?.population ?? 0; r.qty += gs[good]; r.wealth += E.lastIncome?.[key]?.sales[good] ?? 0 }
    for (const [zone, rs] of Object.entries(T?.supply ?? {})) for (const [region, gs] of Object.entries(rs)) { const qty = gs[good] ?? 0, c = ctx.derive.worldmap.regionOwner(region) ?? null; if (!(qty > 0) || picked.has(region) || !mine.has(zone)) continue
      if (c === country) sharedOwn.push({ region, zone, qty }); else (sharedForeign[`${zone}|${c}`] ??= { country: c, zone, qty: 0 }).qty += qty }
    const list = Object.values(makers).map(r => ({ ...r, population: Math.round(r.population) })).sort(byQty)
    return { recorded: !!T, regions: S.own, picked: [...picked], makers: list, sharedOwn: sharedOwn.sort(byQty), sharedForeign: Object.values(sharedForeign).sort(byQty), totals: { production: sum(list.map(r => r.qty)) } } },

  /** One good, demand side: every need it can serve, by cell, Nation, Estate or Region (`by`), and what workshops used, and what armies asked for and received. */
  goodDemand(client, ctx, { country, good, regions, by = 'cell' }) {
    const E = ctx.state.economy, { own, picked } = pickRegions(ctx, country, regions), cells = Object.values(ctx.state.polity.cells).filter(c => picked.has(parseCellKey(c.key).region)), needs = []
    for (const [tier, items] of Object.entries(ctx.ruleset.consumption)) items.forEach((item, i) => { if (!item.any.includes(good)) return
      const rows = {}
      for (const c of cells) { const rec = E.lastConsumption?.[c.key]?.find(r => r.tier === tier && r.i === i); if (!rec) continue
        const id = by === 'cell' ? c.key : parseCellKey(c.key)[by], eaten = sum(Object.values(rec.got)), missing = Math.max(0, rec.need - rec.granted - eaten), met = rec.need > 0 ? 1 - missing / rec.need : 1
        const r = (rows[id] ??= { id, population: 0, need: 0, used: 0, other: 0, granted: 0, missing: 0, badlyOff: 0, causes: {} })
        r.population += c.population; r.need += rec.need; r.used += rec.got[good] ?? 0; r.other += eaten - (rec.got[good] ?? 0); r.granted += rec.granted; r.missing += missing
        if (met < STARVING) r.badlyOff += c.population
        if (rec.why) r.causes[rec.why] = (r.causes[rec.why] ?? 0) + missing }
      const list = Object.values(rows).map(r => { const met = r.need > 0 ? 1 - r.missing / r.need : 1; return { ...r, population: Math.round(r.population), badlyOff: Math.round(r.badlyOff), met: r2(met), level: level(met, tier), why: Object.entries(r.causes).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null } })
      needs.push({ tier, any: item.any, rows: list.sort((a, b) => a.met - b.met || b.need - a.need) }) })
    const of = m => { const out = {}; for (const rs of Object.values(m ?? {})) for (const [region, gs] of Object.entries(rs)) if (picked.has(region) && gs[good] > 0) out[region] = (out[region] ?? 0) + gs[good]
      return Object.entries(out).map(([region, qty]) => ({ region, qty })).sort(byQty) }
    const workshops = of(E.lastTrade?.used), armies = of(E.lastTrade?.army), drawn = Object.fromEntries(of(E.lastTrade?.drawn).map(r => [r.region, r.qty]))
    for (const r of armies) r.got = drawn[r.region] ?? 0
    return { recorded: !!E.lastConsumption, regions: own, picked: [...picked], needs, workshops, armies, totals: { need: sum(needs.flatMap(n => n.rows.map(r => r.need))), used: sum(needs.flatMap(n => n.rows.map(r => r.used))), workshops: sum(workshops.map(r => r.qty)), armies: sum(armies.map(r => r.qty)) } } },
}
