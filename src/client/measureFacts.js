// client/measureFacts.js — what a measure of the Debate Screen is chosen against (ui__kb, Debate Screen): the rules in force, what the chosen people lack to survive, and whose debts would be forgiven. Derived only.
import { parseCellKey } from '../kernel/ids.js'
import { leverKey, subsidyRates } from '../modules/economics/levers.js'
import { fieldablePools } from '../modules/war/pools.js'
import { balanceOf, scarcity, internalRate } from '../modules/economics/derive.js'
import { orderNeed } from '../modules/economics/orders.js'
import { stockTrend } from '../kernel/books.js'
import { openGrants } from '../modules/economics/grants.js'
import { tradeZones, regionTrade } from './readoutsGoods.js'

const sum = a => a.reduce((s, x) => s + x, 0), EPS = 1e-6
const range = list => (list.length ? { min: Math.min(...list), max: Math.max(...list) } : null)
export const zonePrice = (ctx, zone, good) => ctx.state.economy.lastMarket?.[zone]?.[good]?.price ?? ctx.ruleset.goods[good].baseValue * ctx.derive.economics.priceLevel()
/** Gross income of a party last turn: a cell key, or `gov:<country>` for a Government. */
export function incomeOf(ctx, id) {
  if (id.startsWith('gov:')) return ctx.state.admin.governments[id.slice(4)]?.lastRevenue ?? 0
  return ctx.state.economy.lastIncome?.[id]?.total ?? ctx.state.polity.cells[id]?.salesValue ?? 0 }

/** Per consumption item, what the cells `keys` need each turn and lack without further help. `known` is false until a turn has recorded what was consumed.
 *  Goods granted in kind last turn were help, so they do not count as covered; what is left of a grant does. `toAll` = the grant that covers every cell, since a grant is split by population. */
export function shortages(ctx, keys) {
  const cells = ctx.state.polity.cells, record = ctx.state.economy.lastConsumption, pop = sum(keys.map(k => cells[k].population)), out = []
  for (const [tier, items] of Object.entries(ctx.ruleset.consumption ?? {})) items.forEach((item, i) => {
    const row = { tier, goods: item.any, known: !!record, need: 0, missing: 0, toAll: 0, short: [] }
    for (const k of keys) { const c = cells[k], need = item.perCapita * c.population, r = record?.[k]?.find(x => x.tier === tier && x.i === i); row.need += need
      if (!r || !(need > 0)) continue
      const bought = r.need > 0 ? Math.min(1, sum(Object.values(r.got ?? {})) / r.need) : 1, left = sum(item.any.map(g => c.provision?.[g] ?? 0)), missing = need * (1 - bought) - left
      if (missing <= EPS * need) continue
      row.missing += missing; row.toAll = Math.max(row.toAll, missing * pop / c.population); row.short.push({ cell: k, missing, why: r.why ?? 'money' }) }
    out.push(row) })
  return out }

/** The Wealth the cells need so that they can buy the food, clothing and fuel they could not afford. A cell spends `cash.wealthFraction` of its Wealth in a turn, so the gift is larger than the goods' price.
 *  Shortages with another cause (no stock on the market, no market access) are listed in `blocked`: money does not mend them. */
export function wealthNeed(ctx, keys) {
  const rows = shortages(ctx, keys).filter(r => r.tier === 'subsistence'), cost = {}, blocked = {}
  for (const r of rows) for (const s of r.short) { const zone = ctx.derive.economics.cellZone(s.cell)
    if (s.why === 'money') cost[s.cell] = (cost[s.cell] ?? 0) + s.missing * Math.min(...r.goods.map(g => zonePrice(ctx, zone, g)))
    else { const b = (blocked[`${s.why}|${r.goods.join(' or ')}`] ??= { why: s.why, goods: r.goods.join(' or '), missing: 0, groups: 0 }); b.missing += s.missing; b.groups++ } }
  const cells = ctx.state.polity.cells, pop = sum(keys.map(k => cells[k].population)), share = ctx.T('cash.wealthFraction'), list = Object.entries(cost)
  return { known: rows.every(r => r.known), goodsCost: sum(list.map(x => x[1])), spendShare: share, groups: list.length, need: sum(list.map(x => x[1])) / share, blocked: Object.values(blocked),
    toAll: Math.max(0, ...list.map(([k, v]) => v / share * pop / cells[k].population)) } }

/** Per good, for the people `keys`: the price range of their markets, what they made of it last turn and, of the need it covers, the amount, the lack and why.
 *  `fair` = the average price at which those who lack money could have bought all of it with what they spent; `gap` = what the price is above that, per unit. Both null when money is not the reason. */
export function goodsFacts(ctx, keys) {
  const E = ctx.state.economy, zoneOf = Object.fromEntries(keys.map(k => [k, ctx.derive.economics.cellZone(k)])), zones = [...new Set(Object.values(zoneOf))], rows = shortages(ctx, keys), need = {}
  for (const r of rows) { const poor = r.short.filter(s => s.why === 'money'), of = Object.fromEntries(poor.map(s => [s.cell, ctx.ruleset.consumption[r.tier].find(i => i.any === r.goods).perCapita * ctx.state.polity.cells[s.cell].population]))
    for (const good of r.goods) { if (need[good]) continue                     // tiers come in order: the most pressing need of a good is the one shown
      const want = sum(Object.values(of)), at = s => zonePrice(ctx, zoneOf[s.cell], good), full = sum(poor.map(s => of[s.cell] * at(s))), spent = sum(poor.map(s => Math.max(0, of[s.cell] - s.missing) * at(s)))
      need[good] = { tier: r.tier, known: r.known, goods: r.goods, need: r.need, missing: r.missing, groups: r.short.length, money: sum(poor.map(s => s.missing)), soldOut: sum(r.short.filter(s => ['stock', 'foreign'].includes(s.why)).map(s => s.missing)), barred: sum(r.short.filter(s => s.why === 'barred').map(s => s.missing)),
        fair: want > 0 ? spent / want : null, gap: want > 0 ? (full - spent) / want : null } } }
  return Object.fromEntries(Object.keys(ctx.ruleset.goods).map(good => [good, { price: range(zones.map(z => zonePrice(ctx, z, good))), made: E.lastTrade ? sum(keys.map(k => E.lastTrade.cells?.[k]?.[good] ?? 0)) : null, need: need[good] ?? null }])) }

/** What the makers `keys` got for a unit of each good last turn, and what they get when it is neither scarce nor in excess (the price without the market's scarcity), and what today's subsidy takes off the price (`cut`), all averaged over what they made; null when they made none. */
export function makersFacts(ctx, keys) {
  const E = ctx.state.economy, sums = {}
  for (const k of keys) { const market = E.lastMarket?.[ctx.derive.economics.cellZone(k)]
    for (const [good, q] of Object.entries(E.lastTrade?.cells?.[k] ?? {})) { const m = market?.[good]; if (!m || !(q > 0)) continue
      const s = (sums[good] ??= { made: 0, got: 0, normal: 0, cut: 0 }); s.made += q; s.got += q * m.price; s.normal += q * (m.price + (m.cut ?? 0)) / scarcity(ctx, balanceOf(m).supply, balanceOf(m).demand); s.cut += q * (m.cut ?? 0) } }
  return Object.fromEntries(Object.keys(ctx.ruleset.goods).map(good => { const s = sums[good]; return [good, s ? { price: s.got / s.made, normal: s.normal / s.made, cut: s.cut / s.made } : null] })) }

/** What the Country's markets wanted of each good last turn. */
function wantFacts(ctx, country) {
  const Z = tradeZones(ctx), want = {}
  for (const [z, market] of Object.entries(ctx.state.economy.lastMarket ?? {})) if (Z[z]?.owner === country) for (const [good, m] of Object.entries(market)) want[good] = (want[good] ?? 0) + balanceOf(m).demand
  return want }
/** Per good, the share of what the Country's markets wanted last turn that its own makers (or only the makers `keys`) covered (at most 1; null when nobody wanted any). A subsidy lowers the price only as far as this. */
export function coverFacts(ctx, country, keys = null) {
  const E = ctx.state.economy, made = {}, want = wantFacts(ctx, country), mine = keys && new Set(keys)
  for (const [k, goods] of Object.entries(E.lastTrade?.cells ?? {})) if (mine ? mine.has(k) : ctx.derive.worldmap.regionOwner(parseCellKey(k).region) === country) for (const [good, q] of Object.entries(goods)) made[good] = (made[good] ?? 0) + q
  return Object.fromEntries(Object.keys(ctx.ruleset.goods).map(good => [good, want[good] > 0 ? Math.min(1, (made[good] ?? 0) / want[good]) : null])) }
/** The subsidies in force per good: `now` = the rate of the cells `keys` (null when they differ), `others` = what the other makers would be paid for last turn's output, `list` = every subsidy [{good, perUnit, scope}], the later over the earlier. */
function subsidyFacts(ctx, country, keys, all) {
  const g = ctx.state.admin.governments[country], goods = Object.keys(ctx.ruleset.goods), rate = subsidyRates(ctx, country), mine = new Set(keys), others = {}
  for (const k of all) if (!mine.has(k)) for (const [good, q] of Object.entries(ctx.state.economy.lastTrade?.cells?.[k] ?? {})) { const r = rate(k, good); if (r > 0 && q > 0) { const o = (others[good] ??= { paid: 0, made: 0 }); o.paid += r * q; o.made += q } }
  return { others, now: Object.fromEntries(goods.map(x => { const seen = new Set(keys.map(k => rate(k, x))); return [x, seen.size > 1 ? null : [...seen][0] ?? 0] })),
    list: goods.flatMap(good => [...(g.subsidies?.[good] > 0 ? [{ good, perUnit: g.subsidies[good], scope: { kind: 'empire' } }] : []), ...(g.subsidyFor?.[good] ?? []).map(e => ({ good, ...e }))]) } }
/** What a subsidy of `v` a unit would do at last turn's market (economics/levers.js `priceCut`), from the facts of the subsidies: what people pay, what the makers get, what it costs, and what it takes (`feeds`) until those short of money can buy all they need;
 *  null when that can not be reached. `reach` = the part of what people want that the makers cover. With `others` and `want` in the facts, the makers are only a part of the Country's, and the rest keep the subsidy they have. */
export function subsidyEffect(F, g, v) {
  const N = F.goods[g], M = F.makers[g]; if (!M || !(N.made > 0)) return null
  const full = M.price + M.cut, reach = F.cover[g] ?? 1, O = F.others?.[g] ?? { paid: 0, made: 0 }, due = N.made * v + O.paid, part = due > F.cap ? F.cap / due : 1, paid = v * part
  const all = (v > 0 ? N.made : 0) + O.made, wide = made => (F.want?.[g] > 0 ? Math.min(1, made / F.want[g]) : reach), cut = all > 0 ? Math.min(F.pass * (N.made * paid + O.paid * part) / all * wide(all), (1 - F.least) * full) : 0
  const whole = N.made + O.made, gap = N.need?.gap > 0 && F.pass * wide(whole) > 0 ? Math.max(0, (M.cut + N.need.gap) * whole / (F.pass * wide(whole)) - O.paid) / N.made : null
  return { full, price: full - cut, makers: full - cut + paid, cost: paid * N.made, reach, feeds: gap !== null && M.cut + N.need.gap <= (1 - F.least) * full ? gap : null } }

/** Per good, what crossed the border of the Country last turn: {in, out: {qty, value}}; null before the first turn. */
export function borderFacts(ctx, country) {
  const E = ctx.state.economy; if (!E.lastTrade) return null
  const Z = tradeZones(ctx), out = {}
  for (const [edge, goods] of Object.entries(E.currentFlow ?? {})) { const [from, to] = edge.split('~').map(z => Z[z]?.owner); if (from === to || (from !== country && to !== country)) continue
    for (const [good, qty] of Object.entries(goods)) { const r = ((out[good] ??= { in: { qty: 0, value: 0 }, out: { qty: 0, value: 0 } })[to === country ? 'in' : 'out']); r.qty += qty; r.value += E.lastTrade.value?.[edge]?.[good] ?? 0 } }
  return out }

/** What the people `keys` sold and own, what they paid in tax last turn, and how many of their groups cannot pay for what they need to survive. */
function taxBase(ctx, keys) {
  const cells = ctx.state.polity.cells, inc = ctx.state.economy.lastIncome, paid = x => sum(keys.map(k => { const t = inc?.[k]?.tax; return t?.due > 0 ? t[x] * t.paid / t.due : 0 }))      // `tax[x]` is what the law asks
  return { known: !!inc, sales: sum(keys.map(k => cells[k].salesValue ?? 0)), wealth: sum(keys.map(k => cells[k].wealth ?? 0)), paid: { market: paid('market'), wealth: paid('wealth') }, groups: keys.length,
    poor: new Set(shortages(ctx, keys).filter(r => r.tier === 'subsistence').flatMap(r => r.short.filter(s => s.why === 'money').map(s => s.cell))).size } }

/** Men the people could send if the whole of them were levied: their trained men, times how far each group can be compelled (war/mobilization.js `generation` at a rate of 100%). */
function leviable(ctx, keys) {
  const pools = fieldablePools(ctx)
  return sum(keys.map(k => { const c = ctx.state.polity.cells[k]; return sum(pools.map(p => Math.max(0, (c.labour?.[p] ?? 0) - (c.labourCommitted?.[p] ?? 0)))) * ctx.derive.polity.compliance(k).involuntary * (1 - (c.defiance?.duty ?? 0)) })) }

/** The debts forgiveDebts would void for the debtors `keys`: the total, and every creditor and debtor with the amount against their income last turn. */
export function debtsOf(ctx, keys) {
  const mine = new Set(keys), list = (ctx.state.economy.obligations ?? []).filter(o => mine.has(o.debtor)), owed = o => o.principal + (o.arrears ?? 0)
  const by = side => { const m = new Map(); for (const o of list) m.set(o[side], (m.get(o[side]) ?? 0) + owed(o))
    return [...m].map(([id, amount]) => { const income = incomeOf(ctx, id), country = id.startsWith('gov:') ? id.slice(4) : ctx.derive.worldmap.regionOwner(parseCellKey(id).region); return { id, country, amount, income, ratio: income > 0 ? amount / income : null } }).sort((a, b) => b.amount - a.amount) }
  const creditors = by('creditor'), debtors = by('debtor'), rate = rows => { const income = sum(rows.map(r => r.income)); return income > 0 ? sum(rows.map(r => r.amount)) / income : null }
  return { total: sum(list.map(owed)), arrears: sum(list.map(o => o.arrears ?? 0)), records: list.length, creditors, debtors, toCreditors: rate(creditors), toDebtors: rate(debtors) } }

/** Rights and Duties in force over the cells: {`rights:Id`: {value} | {mixed: true}}. */
function lawNow(ctx, kind, keys) {
  return Object.fromEntries(Object.keys(ctx.ruleset[kind] ?? {}).filter(id => id !== 'Taxation').map(id => { const seen = new Map()
    for (const k of keys) { const v = kind === 'rights' ? ctx.derive.polity.right(k, id) : ctx.derive.polity.duty(k, id, 0); seen.set(JSON.stringify(v), v) }
    return [`${kind}:${id}`, seen.size === 1 ? { value: [...seen.values()][0] } : { mixed: seen.size > 1 }] })) }

/** Everything the panel of one measure shows, for the chosen cells of the Country. */
export function measureFacts(client, { country, id, keys }) {
  const ctx = client.viewCtx(), g = ctx.state.admin.governments[country], e = ctx.state.economy, goods = Object.keys(ctx.ruleset.goods), perGood = f => Object.fromEntries(goods.map(x => [x, f(x)])), ledger = Math.max(0, g.ledger ?? 0)
  const all = () => Object.keys(ctx.state.polity.cells).filter(k => ctx.state.polity.cells[k].population > 0 && ctx.derive.worldmap.regionOwner(parseCellKey(k).region) === country)
  if (id === 'taxes') { const rates = keys.map(k => ctx.derive.polity.duty(k, 'Taxation', { market: 0, wealth: 0 })); return { market: range(rates.map(r => r.market ?? 0)), wealth: range(rates.map(r => r.wealth ?? 0)), base: taxBase(ctx, keys) } }
  if (id === 'tariffs') return { now: perGood(x => e.goodTariffs?.[country]?.[x] ?? e.tariffs?.[country] ?? 0), inner: perGood(x => internalRate(ctx, country, x)), goods: goodsFacts(ctx, all()), border: borderFacts(ctx, country), regions: regionTrade(ctx, country) }
  if (id === 'subsidies') { const whole = all(), part = keys.length < whole.length, G = goodsFacts(ctx, whole), own = part ? goodsFacts(ctx, keys) : G      // needs and prices are the whole Country's: the lower price reaches every market
    return { ...subsidyFacts(ctx, country, keys, whole), part, want: wantFacts(ctx, country), goods: perGood(x => ({ ...G[x], made: own[x].made })), makers: makersFacts(ctx, keys), ledger, cap: leverKey(ctx, 'subsidy.budgetShare') * ledger, capShare: leverKey(ctx, 'subsidy.budgetShare'), pass: leverKey(ctx, 'subsidy.passThrough'), least: leverKey(ctx, 'subsidy.minPrice'), cover: coverFacts(ctx, country, keys) } }
  if (id === 'priceBands') { const p = ctx.derive.countries.capital(country), zone = p && ctx.derive.economics.zoneOf(p); return { now: perGood(x => g.priceBands?.[x] ?? null), price: perGood(x => (zone ? zonePrice(ctx, zone, x) : null)), goods: goodsFacts(ctx, all()), market: perGood(x => { const m = zone && e.lastMarket?.[zone]?.[x]; return m ? { ...m, ...balanceOf(m), demand: m.demand } : null }), stock: perGood(x => g.inventory?.[x] ?? 0),
    step: leverKey(ctx, 'band.step'), cap: leverKey(ctx, 'band.budgetShare') * ledger } }
  if (id === 'grantGoods') return { stock: perGood(x => g.inventory?.[x] ?? 0), order: perGood(x => ({ ...orderNeed(ctx, country, x), trend: stockTrend(g, x) })), price: perGood(x => { const p = ctx.derive.countries.capital(country), zone = p && ctx.derive.economics.zoneOf(p); return zone ? zonePrice(ctx, zone, x) : null }), ledger, running: openGrants(g).map(x => ({ ...x })), needs: shortages(ctx, keys).map(({ short, ...r }) => ({ ...r, groups: short.length })) }
  if (id === 'grantWealth') return { ledger: g.ledger ?? 0, ...wealthNeed(ctx, keys) }
  if (id === 'forgiveDebts') return debtsOf(ctx, keys)
  return id === 'rights' || id === 'duties' ? { now: lawNow(ctx, id, keys), people: sum(keys.map(k => ctx.state.polity.cells[k].population)), men: id === 'duties' ? leviable(ctx, keys) : null } : {} }
