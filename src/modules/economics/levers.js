// economics/levers.js — the Government's levers on supply (economics__kb "Supply response", Government levers, confirmed 2026-12-19): a standing price band per good
// (buy below a floor, sell above a ceiling) and a per-unit production subsidy. The third lever, the planning-posture tilt of the profit signal, is in adapt.js.
// Both levers spend only a share of the start-of-turn Ledger (so they cannot starve the mandatory upkeep): `ctx.scratch.lever[country] = {subsidies, bands, proceeds}`, read by ledgerUpdate; the spending priorities (budget.js) may allow less. All numbers are placeholders.
import { purchase, buyQuote } from './trade.js'
import { planned } from './budget.js'
import { balanceOf } from './derive.js'
import { parseCellKey } from '../../kernel/ids.js'
import { covers } from '../../kernel/scope.js'
import { scopeCtx } from '../administration/module.js'
const sum = a => a.reduce((s, x) => s + x, 0)
export const LEVER_DEFAULTS = { 'band.step': 0.25, 'band.budgetShare': 0.2, 'subsidy.budgetShare': 0.3, 'subsidy.passThrough': 0.5, 'subsidy.minPrice': 0.1 }
export const leverKey = (ctx, k) => ctx.ruleset?.tuning?.[k]?.value ?? LEVER_DEFAULTS[k]
const gov = (ctx, c) => ctx.state.admin.governments[c]
/** The subsidies of a Government: `subsidies[good]` for the whole Country, and on top `subsidyFor[good] = [{scope, perUnit}]` for chosen people (designer 2026-12-29), oldest first; for a cell the last one that covers it counts, also at 0. */
export const subsidyOf = (ctx, country, good) => gov(ctx, country)?.subsidies?.[good] ?? 0
export const hasSubsidies = g => Object.keys(g?.subsidies ?? {}).length > 0 || Object.keys(g?.subsidyFor ?? {}).length > 0
/** (cell key, good) => what the Country pays that cell for a unit it makes. */
export function subsidyRates(ctx, country) {
  const g = gov(ctx, country), all = g?.subsidies ?? {}, some = g?.subsidyFor ?? {}, sc = { country, cellCountry: k => ctx.derive.worldmap.regionOwner(parseCellKey(k).region) }
  return (key, good) => some[good]?.findLast(e => covers(e.scope, key, sc))?.perUnit ?? all[good] ?? 0 }
/** The mean rate over makers: `makers` = [[cell key, weight]]. A cell of another Country in the same zone gets nothing for chosen people. */
export function meanSubsidy(ctx, country, good, makers) {
  if (!gov(ctx, country)?.subsidyFor?.[good]) return subsidyOf(ctx, country, good)
  const rate = subsidyRates(ctx, country); let w = 0, s = 0
  for (const [k, n] of makers) { if (!(n > 0)) continue; w += n; if (ctx.derive.worldmap.regionOwner(parseCellKey(k).region) === country) s += n * rate(k, good) }
  return w > 0 ? s / w : 0 }
/** What a maker keeps of the subsidy on one unit, in base values (the measure of the profit signal): the part that does not go into a lower price, freed of the general price level. `makers` = [[cell key, weight]]: needed where the rate depends on who makes it. */
export const keptSubsidy = (ctx, country, good, makers = []) => { const s = meanSubsidy(ctx, country, good, makers); return s > 0 ? (1 - leverKey(ctx, 'subsidy.passThrough')) * s / (ctx.derive.economics?.priceLevel?.() || 1) : 0 }
/** What the subsidies of the turn take off the price of a good on every market of the Country (designer 2026-12-27): the makers pass `subsidy.passThrough` of what they were paid per unit on to the buyers, as far as the subsidised output covers
 *  the Country's `demand`; the price keeps at least `subsidy.minPrice` of itself. `lot` = {paid, made} of the good in the Country (`ctx.scratch.subsidised`, booked by `paySubsidies`). */
export function priceCut(ctx, lot, demand, price) {
  if (!(lot?.made > 0) || !(price > 0)) return 0
  const cover = demand > 0 ? Math.min(1, lot.made / demand) : 1
  return Math.min(leverKey(ctx, 'subsidy.passThrough') * lot.paid / lot.made * cover, (1 - leverKey(ctx, 'subsidy.minPrice')) * price) }
const book = (ctx, country) => ((ctx.scratch.lever ??= {})[country] ??= { subsidies: 0, bands: 0, proceeds: 0 })
const capitalOf = (ctx, country) => ctx.derive.countries?.capital?.(country) ?? Object.entries(ctx.state.world.provinces).filter(([, p]) => p.owner === country).map(([id]) => id).sort()[0]

export function registerLeverActions(reg) {
  const govOf = (ctx, a) => (a.actor?.kind === 'government' ? gov(ctx, a.actor.country) ?? null : null), no = r => ({ ok: false, reasons: [r] })
  const known = (ctx, good) => ctx.ruleset.goods[good] && !ctx.ruleset.goods[good].numeraire
  const reached = (ctx, country, scope) => { const sc = scopeCtx(ctx, country); return sc.cellKeys().some(k => covers(scope, k, sc)) }
  const num = v => v === null || v === undefined || (typeof v === 'number' && v >= 0)
  reg.register({ id: 'setPriceBand', module: 'economics', class: 'dial', gateDomain: () => null, defaultVisibility: 'public', costs: () => [],
    validate: (ctx, a) => { const p = a.params ?? {}
      if (!govOf(ctx, a)) return no('a Government act'); if (!known(ctx, p.good)) return no('a known good, not the money metal')
      if (!num(p.floor) || !num(p.ceiling)) return no('floor and ceiling are prices of 0 or more, or null')
      return p.floor != null && p.ceiling != null && p.floor > p.ceiling ? no('the floor must not exceed the ceiling') : { ok: true } },
    apply: (ctx, a) => { const g = govOf(ctx, a), { good, floor = null, ceiling = null } = a.params; g.priceBands ??= {}
      if (floor == null && ceiling == null) delete g.priceBands[good]; else g.priceBands[good] = { floor, ceiling } } })
  reg.register({ id: 'setSubsidy', module: 'economics', class: 'dial', gateDomain: () => null, defaultVisibility: 'public', costs: () => [],
    validate: (ctx, a) => (!govOf(ctx, a) ? no('a Government act') : !known(ctx, a.params?.good) ? no('a known good, not the money metal') : !(a.params.perUnit >= 0) ? no('the subsidy per unit must be 0 or more') : a.params.scope && !reached(ctx, a.actor.country, a.params.scope) ? no('the scope covers no populated cell of the Country') : { ok: true }),
    apply: (ctx, a) => { const g = govOf(ctx, a), { good, perUnit, scope } = a.params
      if (scope && scope.kind !== 'empire') {                                 // for chosen people: replaces what they had, everyone else keeps theirs
        const who = s => JSON.stringify(s.by ?? s), list = (g.subsidyFor?.[good] ?? []).filter(e => who(e.scope) !== who(scope))
        if (perUnit > 0 || list.length || subsidyOf(ctx, a.actor.country, good) > 0) list.push({ scope, perUnit })
        if (list.some(e => e.perUnit > 0) || (list.length && subsidyOf(ctx, a.actor.country, good) > 0)) (g.subsidyFor ??= {})[good] = list; else if (g.subsidyFor) delete g.subsidyFor[good]
        return }
      g.subsidies ??= {}; if (perUnit > 0) g.subsidies[good] = perUnit; else delete g.subsidies[good]
      if (g.subsidyFor) delete g.subsidyFor[good] } })
}

/** After the price pass: in the zone of its capital the Government buys a share (`band.step`) of the surplus when a good's price is under its floor, and sells a share of the shortfall from
 *  its inventory when it is over the ceiling, at the derived price. Buying draws on a share of the start-of-turn Ledger (`band.budgetShare`); sales go to the Ledger like `governmentSell`.
 *  `h` = { stock(zone, good), add(zone, good, qty) } over the zone's warehouses (step.js). */
export function applyPriceBands(ctx, h, L0) {
  for (const country of Object.keys(ctx.state.admin.governments).sort()) { const g = gov(ctx, country), bands = g.priceBands; if (!bands || !Object.keys(bands).length) continue
    const p = capitalOf(ctx, country); if (!p) continue
    const zone = ctx.derive.economics.zoneOf(p), b = book(ctx, country), room = () => Math.max(0, Math.min(leverKey(ctx, 'band.budgetShare') * (L0[country] ?? 0) - b.subsidies, planned(ctx, country, 'priceBands')) - b.bands), step = leverKey(ctx, 'band.step')
    for (const good of Object.keys(bands).sort()) { const { floor, ceiling } = bands[good], m = ctx.state.economy.lastMarket?.[zone]?.[good]; if (!m) continue
      if (floor != null && m.price < floor) { const got = purchase(ctx, country, good, step * balanceOf(m).spare, p, room()); b.bands += got.cost }
      else if (ceiling != null && m.price > ceiling) { const q = Math.min(g.inventory?.[good] ?? 0, step * balanceOf(m).lack); if (q > 1e-9) { g.inventory[good] -= q; h.add(zone, good, q); b.proceeds += q * buyQuote(ctx, p, good).price } } } } }

const ownerOfCell = ctx => k => ctx.derive.worldmap.regionOwner(parseCellKey(k).region)
/** [cell key, what the subsidies promise it for this turn's production]. */
export function subsidyDues(ctx, country, countryOfCell = ownerOfCell(ctx)) {
  const rate = subsidyRates(ctx, country), out = []
  for (const [k, goods] of Object.entries(ctx.scratch.prod)) if (countryOfCell(k) === country) { const due = sum(Object.entries(goods).map(([good, q]) => rate(k, good) * Math.max(0, q))); if (due > 0) out.push([k, due]) }
  return out }
/** Before Requisition: each producing cell of a Country is paid the Country's subsidy per unit it produced, from the Ledger share `subsidy.budgetShare` (pro rata when the share is short). */
export function paySubsidies(ctx, L0, countryOfCell = ownerOfCell(ctx)) {
  const lots = ctx.scratch.subsidised = {}
  for (const country of Object.keys(ctx.state.admin.governments).sort()) { if (!hasSubsidies(gov(ctx, country))) continue
    const rate = subsidyRates(ctx, country), dues = subsidyDues(ctx, country, countryOfCell), total = sum(dues.map(x => x[1])), b = book(ctx, country), cap = Math.max(0, Math.min(leverKey(ctx, 'subsidy.budgetShare') * (L0[country] ?? 0), planned(ctx, country, 'subsidies'))), f = total > cap ? cap / total : 1
    if (!(total > 0)) continue
    for (const [k, due] of dues) { ctx.state.polity.cells[k].wealth += due * f
      for (const [good, q] of Object.entries(ctx.scratch.prod[k])) if (q > 0 && rate(k, good) > 0) { const lot = ((lots[country] ??= {})[good] ??= { paid: 0, made: 0 }); lot.paid += q * rate(k, good) * f; lot.made += q } }
    b.subsidies += total * f } }
