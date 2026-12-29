// economics/shortages.js — what the people of border Regions lack and a foreign market next door could sell them (economics__kb "Shortages at the border", 2026-12-29). Derived from last turn's records; Diplomacy asks for lower tariffs with it.
import { once } from '../../kernel/still.js'
import { parseCellKey } from '../../kernel/ids.js'
import { rateOn } from './trade.js'
import { balanceOf } from './derive.js'
const sum = a => a.reduce((s, x) => s + x, 0), W = ctx => ctx.derive.worldmap
export const shortageKey = (ctx, k) => ctx.ruleset?.tuning?.[k]?.value ?? { 'shortage.deprived': 0.5 }[k]

/** The inputs a zone ran out of while making `good` last turn, down to the raw goods (Bread: Flour, then Grain). */
function ranOut(ctx, zone, good, out = []) {
  const held = ctx.state.economy.lastTrade.making?.[zone]?.[good]?.held; if (typeof held !== 'number') return out
  for (const g of ctx.ruleset.goods[good].recipe.inputs[held].any) if (!out.includes(g)) { out.push(g); ranOut(ctx, zone, g, out) }
  return out }

/** For each border Region of a Country and each need that some of its cells miss by `shortage.deprived` (half) or more, if a foreign trade zone that touches the Region has some of the good left over:
 *  {region, tier, item, any, cells, people, share (of the Region's people), need, missing, sellers: [{country, zone, good, into?, price, surplus, export, import}]}, the most people first.
 *  Most made goods are made to order, so few zones have any left over: a seller of what the Region's own zone ran out of while making the good counts too, with `into` = the good it is for (Grain for Bread).
 *  `missing` = what those cells lack of it; `surplus` = what that zone holds beyond its own demand, its workshops' included; `export`/`import` = the tariffs that stand between (theirs, one's own); sellers of the good itself first, then the cheapest, tariffs included.
 *  Cells that are kept from the market or from foreign goods by law are left out: no tariff helps them. */
export function borderShortages(ctx, country) {
  return once(ctx, `economics.borderShortages.${country}`, () => {
    const E = ctx.state.economy, P = ctx.state.world.provinces, Z = E.lastTrade?.zones, M = E.lastMarket; if (!Z || !M) return []
    const zoneAt = new Map(), next = new Map(), people = {}, lack = new Map(), D = ctx.derive.diplomacy; let home = null      // any province of the Country: bans hold between Countries
    for (const [z, v] of Object.entries(Z)) for (const p of v.provinces) zoneAt.set(p, z)
    for (const p in P) { if (P[p].owner !== country) continue; home ??= p
      const region = ctx.state.world.regionSnapshot.assignment[p]; if (!region) continue
      for (const q of W(ctx).neighbors(p)) { const o = P[q]?.owner, z = zoneAt.get(q); if (!o || o === country || !z || !M[z]) continue
        if (!next.has(region)) next.set(region, new Map()); next.get(region).set(`${o}|${z}`, { country: o, zone: z }) } }
    if (!next.size) return []
    for (const [k, c] of Object.entries(ctx.state.polity.cells)) { const { region } = parseCellKey(k); if (!next.has(region)) continue
      people[region] = (people[region] ?? 0) + c.population
      for (const e of E.lastConsumption?.[k] ?? []) { const missing = e.need - e.granted - sum(Object.values(e.got)); if (!(e.need > 0) || missing < shortageKey(ctx, 'shortage.deprived') * e.need - 1e-9 || e.why === 'barred' || e.why === 'foreign') continue
        const id = `${region}|${e.tier}|${e.i}`; let r = lack.get(id); if (!r) lack.set(id, r = { region, tier: e.tier, item: e.i, any: ctx.ruleset.consumption[e.tier][e.i].any, cells: [], people: 0, need: 0, missing: 0 })
        r.cells.push(k); r.people += c.population; r.need += e.need; r.missing += missing } }
    const out = []
    for (const r of lack.values()) { const sellers = []
      const wanted = new Map(r.any.map(g => [g, null])); for (const k of r.cells) for (const g of r.any) for (const x of ranOut(ctx, E.lastTrade.home?.[k], g)) if (!wanted.has(x)) wanted.set(x, g)
      for (const s of next.get(r.region).values()) for (const [good, into] of wanted) { const m = M[s.zone][good], surplus = m ? balanceOf(m).spare : 0; if (!(surplus >= 1) || (D?.tradeFactor?.(s.zone, home, good) ?? 1) <= 0) continue
        sellers.push({ ...s, good, ...(into ? { into } : {}), price: m.price, surplus, export: rateOn(ctx, s.country, country, good, 'export'), import: rateOn(ctx, country, s.country, good, 'import') }) }
      if (sellers.length) { const full = s => s.price * (1 + s.export + s.import); sellers.sort((a, b) => !!a.into - !!b.into || full(a) - full(b) || (a.country < b.country ? -1 : 1)); out.push({ ...r, share: r.people / (people[r.region] || 1), sellers }) } }
    return out.sort((a, b) => b.people - a.people || (a.region < b.region ? -1 : 1)) }) }
