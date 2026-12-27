// client/measureFacts.js — what a measure of the Debate Screen is chosen against (ui__kb, Debate Screen): the rules in force, what the chosen people lack to survive, and whose debts would be forgiven. Derived only.
import { parseCellKey } from '../kernel/ids.js'

const sum = a => a.reduce((s, x) => s + x, 0), EPS = 1e-6
const range = list => (list.length ? { min: Math.min(...list), max: Math.max(...list) } : null)
const zonePrice = (ctx, zone, good) => ctx.state.economy.lastMarket?.[zone]?.[good]?.price ?? ctx.ruleset.goods[good].baseValue * ctx.derive.economics.priceLevel()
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
  const ctx = client.viewCtx(), g = ctx.state.admin.governments[country], e = ctx.state.economy, goods = Object.keys(ctx.ruleset.goods), perGood = f => Object.fromEntries(goods.map(x => [x, f(x)]))
  if (id === 'taxes') { const rates = keys.map(k => ctx.derive.polity.duty(k, 'Taxation', { market: 0, wealth: 0 })); return { market: range(rates.map(r => r.market ?? 0)), wealth: range(rates.map(r => r.wealth ?? 0)) } }
  if (id === 'tariffs') return { now: perGood(x => e.goodTariffs?.[country]?.[x] ?? e.tariffs?.[country] ?? 0) }
  if (id === 'subsidies') return { now: perGood(x => g.subsidies?.[x] ?? 0) }
  if (id === 'priceBands') { const p = ctx.derive.countries.capital(country), zone = p && ctx.derive.economics.zoneOf(p); return { now: perGood(x => g.priceBands?.[x] ?? null), price: perGood(x => (zone ? zonePrice(ctx, zone, x) : null)) } }
  if (id === 'requisition') return { now: perGood(x => ctx.state.polity.law[country]?.requisitions?.find(r => r.target.good === x)?.amount ?? 0) }
  if (id === 'grantGoods') return { stock: perGood(x => g.inventory?.[x] ?? 0), needs: shortages(ctx, keys).map(({ short, ...r }) => ({ ...r, groups: short.length })) }
  if (id === 'grantWealth') return { ledger: g.ledger ?? 0, ...wealthNeed(ctx, keys) }
  if (id === 'forgiveDebts') return debtsOf(ctx, keys)
  return id === 'rights' || id === 'duties' ? { now: lawNow(ctx, id, keys) } : {} }
