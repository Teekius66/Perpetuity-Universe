// client/readoutsBreakdown.js — what makes up the needs, the Opinion and the income of a scope: one cell, a Region, or a whole Country (ui__kb, Scope Breakdown). Merged into the query table by EngineClient.
// Amounts are summed over the scope's cells; levels (satisfaction, grievance, Opinion and their causes) are averaged by population, as in the ledgers.
import { opinionParts, needFactors } from '../modules/polity/derive.js'
import { NOT_INCOME } from '../modules/economics/income.js'
const sum = a => a.reduce((s, x) => s + x, 0), words = s => String(s).replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()
const TOP = 5, TINY = 5e-4

/** Opinion modifiers by the first part of their id. `infl` is a foreign covert act, so its origin is not named. */
const MOD = { req: g => `${g} requisitioned`, warreq: g => `${g} taken for the army`, forage: k => (k === 'structural' ? 'Living under an occupying army' : 'Army living off the land'), host: () => 'Feeding the troops in their Region', grant: g => `${g} granted by the Government`, gift: () => 'Money granted by the Government',
  default: () => 'The debtor defaulted on them', forgiven: () => 'Their loans were forgiven by decree', persuade: () => 'Persuasion in a debate', standing: () => 'Standing persuasion', suppress: () => 'Revolt suppressed by force', force: () => 'Forced resettlement',
  'mob+': () => 'Some of them rose to a better Estate', 'mob-': () => 'Newcomers from another Estate', demo: () => 'Some of them were demoted', demoIn: () => 'Demoted people joined them', infl: () => 'Rumours of unknown origin' }
const FAIR = { veto: () => 'The Government forced its will through a Veto', unlawful: () => 'The Government broke a decision that bound it', loss: () => 'Lost Rights or new Duties', default: () => 'The debtor defaulted on them', debate: () => 'A debate ended without an answer', petition: () => 'Their petition was ignored', promise: () => 'The Government has not kept its promise' }
const AXIS = { extraction_investment: 'extraction or investment', homogenizing_pluralist: 'one culture or many', fervor_secular: 'faith or secular rule', ruthlessness_restraint: 'ruthlessness or restraint', conservatism_reformism: 'tradition or reform' }
const FACTOR = { delivery: 'Not enough delivered', fairnessGap: 'Gives more than its standing returns', nonTitular: 'Not a titular Nation', suppression: 'Its culture is suppressed', titularEase: 'Titular Nation, culture supported', accommodation: 'Its culture is accommodated', assemblyClaim: 'Has an Assembly seat, but no Assembly', dependency: 'The Country depends on another',
  immunity: 'No court can judge them', courtSafety: 'Safe from the courts', lawless: 'Neighbours stand above the courts', marriage: 'They may not marry freely', corvee: 'Corvee', roadwork: 'Road building', levy: 'The Levy takes their men', quartering: 'Officials and troops live in their homes', closedTrades: 'Skilled trades are closed to them' }
const FLOW = { subsidies: 'Production subsidies', governmentPurchases: 'Goods sold to the Government', governmentGrants: 'Promised money paid by the Government', tariffs: 'State tariffs', estateTariffs: 'Local tolls', rituals: 'Rituals performed', debtService: 'Interest and repayments', loans: 'New loans' }
function modLabel(ctx, id) { const [head, ...rest] = id.split('.')
  if (head === 'att') { const e = ctx.state.polity.log.find(x => x.id === rest.join('.')); return e ? `Blamed on the Government: ${words(e.action_type)}` : 'Blamed on the Government' }
  return MOD[head]?.(head === 'forage' ? rest[0] : rest.at(-1) && Number.isNaN(Number(rest.at(-1))) ? rest.at(-1) : rest[0]) ?? words(head) }
const partLabel = (ctx, p) => (p.kind === 'tier' ? `Supply of ${p.id} goods` : p.kind === 'axis' ? `Government's record: ${AXIS[p.id] ?? words(p.id)}` : modLabel(ctx, p.id))

/** Adds up `value` per label over the cells and gives the population-weighted mean of each. */
function tally() { const by = new Map()
  return { add(label, v) { by.set(label, (by.get(label) ?? 0) + v) }, list: w => [...by].map(([label, v]) => ({ label, value: v / (w || 1) })).filter(x => Math.abs(x.value) > TINY) } }
const strongest = list => { const up = list.filter(x => x.value > 0).sort((a, b) => b.value - a.value), down = list.filter(x => x.value < 0).sort((a, b) => a.value - b.value)
  return { up: up.slice(0, TOP), down: down.slice(0, TOP), more: Math.max(0, up.length - TOP) + Math.max(0, down.length - TOP) } }

/** Goods per consumption item of a tier: required, received (each alternative apart) and why the rest is missing. Null before the first market phase, or when no cell of the scope has a record. */
function itemsOf(ctx, cells, tier) {
  const book = ctx.state.economy.lastConsumption; if (!book) return null
  const out = (ctx.ruleset.consumption[tier] ?? []).map(item => ({ goods: item.any, required: 0, granted: 0, received: 0, got: {}, missing: {} })); let seen = 0
  for (const c of cells) for (const r of book[c.key] ?? []) { if (r.tier !== tier || !out[r.i]) continue; seen++
    const o = out[r.i], bought = sum(Object.values(r.got)), short = r.need - r.granted - bought
    o.required += r.need; o.granted += r.granted; o.received += r.granted + bought; for (const [g, q] of Object.entries(r.got)) o.got[g] = (o.got[g] ?? 0) + q
    if (r.why && short > 0) o.missing[r.why] = (o.missing[r.why] ?? 0) + short }
  return seen ? out : null }

/** One need over the scope. `status`: 'live'; 'off' = a rule exists but is switched off by the tuning; 'none' = nothing in the game moves this need yet. */
function needOf(ctx, cells, pop, id) {
  const n = ctx.ruleset.needs[id], mean = f => sum(cells.map(c => f(c) * c.population)) / (pop || 1), t = tally()
  const worst = cells.reduce((a, c) => ((c.grievance?.[id] ?? 0) > (a?.grievance?.[id] ?? 0) ? c : a), null)
  const out = { id, class: n.class, kind: n.kind, grievance: mean(c => c.grievance?.[id] ?? 0), worst: worst && cells.length > 1 ? { key: worst.key, grievance: worst.grievance[id] } : null }
  if (n.kind === 'material') return { ...out, status: 'live', satisfaction: mean(c => c.satisfaction?.[n.tier] ?? 1), items: itemsOf(ctx, cells, n.tier) }
  let required = 0, delivered = 0, sources = 0
  for (const c of cells) for (const f of needFactors(ctx, c.key, id)) {
    if (f.id === 'delivery') { required += f.required; delivered += f.delivered } else sources++
    if (f.id === 'war') { t.add('War losses and hardship', f.harm * c.population); t.add('Land under occupation', (f.value - f.harm) * c.population) }
    else if (f.parts) for (const m of f.parts) t.add(FAIR[m.id.split('.')[0]]?.() ?? words(m.id.split('.')[0]), m.value * c.population)
    else t.add(FACTOR[f.id] ?? words(f.id), f.value * c.population) }
  return { ...out, status: sources || required > 0 ? 'live' : ['solidarity', 'purpose_meaning'].includes(id) ? 'off' : 'none', required, delivered, ...strongest(t.list(pop)) } }

function incomeOf(ctx, cells, country) {
  const book = ctx.state.economy.lastIncome, recs = cells.map(c => book?.[c.key]).filter(Boolean); if (!recs.length) return null
  const add = f => sum(recs.map(f)), sales = {}, inn = {}, out = {}
  for (const r of recs) { for (const [g, v] of Object.entries(r.sales)) sales[g] = (sales[g] ?? 0) + v
    for (const [n, v] of Object.entries(r.flows)) { const side = v > 0 ? inn : out; side[n] = (side[n] ?? 0) + Math.abs(v) } }
  const own = sum(cells.map(c => Math.max(0, (c.standingPaid ?? 0) - (c.standingSubsidy ?? 0)))), total = add(r => r.total), paid = add(r => r.tax.paid), P = ctx.state.polity.cells
  const all = sum(Object.entries(book).filter(([k]) => P[k] && ctx.derive.worldmap.regionOwner(P[k].region) === country).map(([, r]) => r.tax.paid))
  const rows = (o, keep) => Object.entries(o).filter(([n]) => keep(n)).map(([n, value]) => ({ label: FLOW[n] ?? words(n), value })).sort((a, b) => b.value - a.value)
  return { total, unrecorded: cells.length - recs.length, sales: Object.entries(sales).map(([good, value]) => ({ good, value })).sort((a, b) => b.value - a.value), received: rows(inn, n => !NOT_INCOME.includes(n)),
    tax: { paid, due: add(r => r.tax.due), market: add(r => r.tax.market), wealth: add(r => r.tax.wealth), ofIncome: total > 0 ? paid / total : null, ofRevenue: all > 0 ? paid / all : null },
    spent: [{ label: 'Goods bought', value: add(r => r.purchases) }, ...rows(out, n => !NOT_INCOME.includes(n)), { label: 'Own soldiers in the standing army', value: own }].filter(x => x.value > 0),
    requisition: add(r => r.requisition), borrowed: inn.loans ?? 0, lent: out.loans ?? 0 } }

export const breakdownReadouts = {
  /** args: country (left out = whoever owns the cells), and any of nation, estate, region; all three = one cell. */
  breakdown(client, ctx, { country, nation, estate, region }) {
    const owner = c => ctx.derive.worldmap.regionOwner(c.region)
    const cells = Object.values(ctx.state.polity.cells).filter(c => (!country || owner(c) === country) && (!nation || c.nation === nation) && (!estate || c.estate === estate || c.estate.split('+').includes(estate)) && (!region || c.region === region) && c.population > 0)
    const pop = sum(cells.map(c => c.population)); if (!cells.length) return { cells: 0 }
    const t = tally(); let value = 0
    for (const c of cells) for (const p of opinionParts(ctx, c.key)) { value += p.value * c.population; t.add(partLabel(ctx, p), p.value * c.population) }
    return { cells: cells.length, population: pop, needs: Object.keys(ctx.ruleset.needs).map(id => needOf(ctx, cells, pop, id)), opinion: { value: value / pop, ...strongest(t.list(pop)) }, income: incomeOf(ctx, cells, country ?? owner(cells[0])) } },
}
