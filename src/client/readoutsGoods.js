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

export const goodsReadouts = {
  /** One good, supply side: made here, traded inside the Country, traded with others. Trade is recorded per trade zone, so those rows cover the zones the Regions trade in, whole. */
  goodSupply(client, ctx, { country, good, regions }) {
    const E = ctx.state.economy, P = ctx.state.world.provinces, asg = ctx.state.world.regionSnapshot.assignment, Z = tradeZones(ctx), ownerOfRegion = r => ctx.derive.worldmap.regionOwner(r)
    const { own, picked } = pickRegions(ctx, country, regions), T = E.lastTrade
    const peopled = Object.fromEntries(Object.entries(Z).map(([z, v]) => [z, v.provinces.filter(p => P[p]?.population > 0)]))
    const mine = new Set(Object.keys(Z).filter(z => peopled[z].some(p => P[p].owner === country && picked.has(asg[p])) || [...picked].some(r => T?.supply[z]?.[r])))
    const countriesOf = z => [...new Set((peopled[z] ?? []).map(p => P[p].owner).filter(Boolean))].sort()
    const production = [], sharedOwn = [], sharedForeign = {}
    for (const [z, rs] of Object.entries(T?.supply ?? {})) for (const [region, gs] of Object.entries(rs)) { const qty = gs[good] ?? 0; if (!(qty > 0)) continue
      if (picked.has(region)) production.push({ region, zone: z, qty })
      else if (!mine.has(z)) continue
      else if (ownerOfRegion(region) === country) sharedOwn.push({ region, zone: z, qty })
      else { const c = ownerOfRegion(region) ?? null, k = `${z}|${c}`; (sharedForeign[k] ??= { country: c, zone: z, qty: 0 }).qty += qty } }
    const internal = [], external = []
    for (const [edge, gs] of Object.entries(E.currentFlow ?? {})) { const qty = gs[good] ?? 0, [from, to] = edge.split('~'); if (!(qty > 0) || (!mine.has(from) && !mine.has(to))) continue
      const dir = mine.has(from) && mine.has(to) ? 'within' : mine.has(to) ? 'in' : 'out', a = Z[from]?.owner ?? null, b = Z[to]?.owner ?? null
      ;(a === country && b === country ? internal : external).push({ dir, from, to, fromOwner: a, toOwner: b, fromCountries: countriesOf(from), toCountries: countriesOf(to), qty }) }
    const total = (rows, dir) => sum(rows.filter(r => !dir || r.dir === dir).map(r => r.qty)), shared = Object.values(sharedForeign)
    return { recorded: !!T, regions: own, picked: [...picked], zones: [...mine].map(z => ({ hub: z, owner: Z[z].owner, countries: countriesOf(z) })), production: production.sort(byQty), sharedOwn: sharedOwn.sort(byQty), sharedForeign: shared.sort(byQty), internal: internal.sort(byQty), external: external.sort(byQty),
      totals: { production: total(production), sharedOwn: total(sharedOwn), internalIn: total(internal, 'in'), internalOut: total(internal, 'out'), internalWithin: total(internal, 'within'), sharedForeign: total(shared), externalIn: total(external, 'in'), externalOut: total(external, 'out'), externalWithin: total(external, 'within') } } },

  /** One good, demand side: every need it can serve, by cell, Nation, Estate or Region (`by`), and what workshops used and armies asked for. */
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
    const workshops = of(E.lastTrade?.used), armies = of(E.lastTrade?.army)
    return { recorded: !!E.lastConsumption, regions: own, picked: [...picked], needs, workshops, armies, totals: { need: sum(needs.flatMap(n => n.rows.map(r => r.need))), used: sum(needs.flatMap(n => n.rows.map(r => r.used))), workshops: sum(workshops.map(r => r.qty)), armies: sum(armies.map(r => r.qty)) } } },
}
