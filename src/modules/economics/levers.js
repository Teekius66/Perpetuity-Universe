// economics/levers.js — the Government's levers on supply (economics__kb "Supply response", Government levers, confirmed 2026-12-19): a standing price band per good
// (buy below a floor, sell above a ceiling) and a per-unit production subsidy. The third lever, the planning-posture tilt of the profit signal, is in adapt.js.
// Both levers spend only a share of the start-of-turn Ledger (so they cannot starve the mandatory upkeep): `ctx.scratch.lever[country] = {subsidies, bands, proceeds}`, read by ledgerUpdate; the spending priorities (budget.js) may allow less. All numbers are placeholders.
import { purchase, buyQuote } from './trade.js'
import { planned } from './budget.js'
import { balanceOf } from './derive.js'
import { parseCellKey } from '../../kernel/ids.js'
const sum = a => a.reduce((s, x) => s + x, 0)
export const LEVER_DEFAULTS = { 'band.step': 0.25, 'band.budgetShare': 0.2, 'subsidy.budgetShare': 0.3, 'subsidy.passThrough': 0.5, 'subsidy.minPrice': 0.1 }
export const leverKey = (ctx, k) => ctx.ruleset?.tuning?.[k]?.value ?? LEVER_DEFAULTS[k]
const gov = (ctx, c) => ctx.state.admin.governments[c]
export const subsidyOf = (ctx, country, good) => gov(ctx, country)?.subsidies?.[good] ?? 0
/** What a maker keeps of the subsidy on one unit, in base values (the measure of the profit signal): the part that does not go into a lower price, freed of the general price level. */
export const keptSubsidy = (ctx, country, good) => { const s = subsidyOf(ctx, country, good); return s > 0 ? (1 - leverKey(ctx, 'subsidy.passThrough')) * s / (ctx.derive.economics?.priceLevel?.() || 1) : 0 }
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
  const num = v => v === null || v === undefined || (typeof v === 'number' && v >= 0)
  reg.register({ id: 'setPriceBand', module: 'economics', class: 'dial', gateDomain: () => null, defaultVisibility: 'public', costs: () => [],
    validate: (ctx, a) => { const p = a.params ?? {}
      if (!govOf(ctx, a)) return no('a Government act'); if (!known(ctx, p.good)) return no('a known good, not the money metal')
      if (!num(p.floor) || !num(p.ceiling)) return no('floor and ceiling are prices of 0 or more, or null')
      return p.floor != null && p.ceiling != null && p.floor > p.ceiling ? no('the floor must not exceed the ceiling') : { ok: true } },
    apply: (ctx, a) => { const g = govOf(ctx, a), { good, floor = null, ceiling = null } = a.params; g.priceBands ??= {}
      if (floor == null && ceiling == null) delete g.priceBands[good]; else g.priceBands[good] = { floor, ceiling } } })
  reg.register({ id: 'setSubsidy', module: 'economics', class: 'dial', gateDomain: () => null, defaultVisibility: 'public', costs: () => [],
    validate: (ctx, a) => (!govOf(ctx, a) ? no('a Government act') : !known(ctx, a.params?.good) ? no('a known good, not the money metal') : a.params.perUnit >= 0 ? { ok: true } : no('the subsidy per unit must be 0 or more')),
    apply: (ctx, a) => { const g = govOf(ctx, a); g.subsidies ??= {}; if (a.params.perUnit > 0) g.subsidies[a.params.good] = a.params.perUnit; else delete g.subsidies[a.params.good] } })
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
  const subs = gov(ctx, country).subsidies ?? {}, out = []
  for (const [k, goods] of Object.entries(ctx.scratch.prod)) if (countryOfCell(k) === country) { const due = sum(Object.entries(goods).map(([good, q]) => (subs[good] ?? 0) * Math.max(0, q))); if (due > 0) out.push([k, due]) }
  return out }
/** Before Requisition: each producing cell of a Country is paid the Country's subsidy per unit it produced, from the Ledger share `subsidy.budgetShare` (pro rata when the share is short). */
export function paySubsidies(ctx, L0, countryOfCell = ownerOfCell(ctx)) {
  const lots = ctx.scratch.subsidised = {}
  for (const country of Object.keys(ctx.state.admin.governments).sort()) { const g = gov(ctx, country), subs = g.subsidies; if (!subs || !Object.keys(subs).length) continue
    const dues = subsidyDues(ctx, country, countryOfCell), total = sum(dues.map(x => x[1])), b = book(ctx, country), cap = Math.max(0, Math.min(leverKey(ctx, 'subsidy.budgetShare') * (L0[country] ?? 0), planned(ctx, country, 'subsidies'))), f = total > cap ? cap / total : 1
    if (!(total > 0)) continue
    for (const [k, due] of dues) { ctx.state.polity.cells[k].wealth += due * f
      for (const [good, q] of Object.entries(ctx.scratch.prod[k])) if (subs[good] > 0 && q > 0) { const lot = ((lots[country] ??= {})[good] ??= { paid: 0, made: 0 }); lot.paid += q * subs[good] * f; lot.made += q } }
    b.subsidies += total * f } }
