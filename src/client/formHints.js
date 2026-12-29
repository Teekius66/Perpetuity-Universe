// client/formHints.js — the numbers an order form is filled in against (ui__kb, Interaction Principles and Debate Screen): what there is now, what the chosen amount does and what would be enough.
// One entry per order type; `formHints` returns lines {text, tone?} for the values as they stand. Derived only: what the engine does not compute is not guessed.
import { parseCellKey } from '../kernel/ids.js'
import { buyQuote, capacityOf, tradeKey, BUILDERS } from '../modules/economics/trade.js'
import { treasuryKey, borrowRoom } from '../modules/economics/treasury.js'
import { METAL } from '../modules/economics/actions.js'
import { reformKey } from '../modules/polity/reforms.js'
import { planForcedMove, colonizeForecast } from '../modules/worldmap/migration.js'
import { persuasionCost, liveQuestion } from '../modules/administration/actions.js'
import { TKp } from '../modules/nations/policy.js'
import { goodsFacts } from './measureFacts.js'

const sum = a => a.reduce((s, x) => s + x, 0), num = x => (Math.abs(x) >= 10 ? Math.round(x) : +x.toPrecision(2)).toLocaleString('en'), pct = x => (x > 0 && x < 0.0005 ? 'less than 0.1%' : `${+(x * 100).toFixed(1)}%`)
const bad = text => ({ text, tone: 'bad' }), good = text => ({ text, tone: 'ok' })
const own = (ctx, country) => Object.keys(ctx.state.polity.cells).filter(k => ctx.state.polity.cells[k].population > 0 && ctx.derive.worldmap.regionOwner(parseCellKey(k).region) === country)
const people = (ctx, keys) => sum(keys.map(k => ctx.state.polity.cells[k].population))
const builders = (ctx, province) => { const region = ctx.state.world.regionSnapshot?.assignment?.[province]
  return sum(Object.entries(ctx.state.polity.cells).filter(([k]) => parseCellKey(k).region === region).map(([, c]) => Math.max(0, (c.labour?.[BUILDERS] ?? 0) - (c.labourCommitted?.[BUILDERS] ?? 0)))) }
const cost = (amount, ledger) => (amount > ledger + 1e-9 ? bad(`Costs ${num(amount)}; the treasury holds ${num(ledger)}.`) : { text: `Costs ${num(amount)} of the ${num(ledger)} in the treasury.` })
const storage = (ctx, p) => { const w = ctx.state.economy.warehouses[p]      // `capacityOf` opens a store where there is none: a readout must not
  return { room: w ? capacityOf(ctx, p) : tradeKey(ctx, 'warehouse.capPerPop') * (ctx.state.world.provinces[p]?.population ?? 0), held: sum(Object.values(w?.stock ?? {})) } }

/** The market a province trades in: its people, what they lack of the good, and the stock on sale. */
function market(ctx, country, v) {
  const { zone, price } = buyQuote(ctx, v.province, v.good), keys = own(ctx, country), here = keys.filter(k => ctx.derive.economics.cellZone(k) === zone), n = goodsFacts(ctx, here)[v.good]?.need
  return { price, last: ctx.state.economy.lastMarket?.[zone]?.[v.good], need: !n ? null : !n.known ? { text: 'What the people there lack is known after the first turn.' } : n.missing > 0 ? bad(`Your people in this market lack ${num(n.missing)} of the ${num(n.need)} ${n.goods.join(' or ')} they need a turn.`) : good(`Your people in this market get all the ${n.goods.join(' or ')} they need.`) } }
/** The people of a Nation (and Estate) and the share of their work in a pool. */
function workers(ctx, country, v) {
  const keys = own(ctx, country).filter(k => { const x = parseCellKey(k); return x.nation === v.nation && (!v.estate || x.estate === v.estate) }), pop = people(ctx, keys)
  const share = pop > 0 ? sum(keys.map(k => { const c = ctx.state.polity.cells[k], w = c.laborProfile ?? {}, t = sum(Object.values(w)); return t > 0 ? c.population * (w[v.pool] ?? 0) / t : 0 })) / pop : 0
  return { keys, pop, share } }
const moveHints = kind => (ctx, country, v, scope, g) => { if (!v.province || !scope) return []
  const plan = planForcedMove(ctx, country, kind, { scope, province: v.province, share: +v.share, ...(kind === 'expel' ? { confiscate: +v.confiscate || 0 } : {}) }); if (!plan.ok) return [bad(`Not possible: ${plan.reasons.join('; ')}.`)]
  const pr = ctx.state.world.provinces[v.province], wealth = sum(plan.moves.map(m => { const c = ctx.state.polity.cells[m.cell]; return c.wealth * m.amount / c.population }))
  return [{ text: `${num(plan.total)} people move to a province where ${num(pr.population)} live.` }, plan.capped ? bad('There is no room for more: the rest stay where they are.') : null,
    kind === 'expel' ? { text: `They own ${num(wealth)} wealth; you keep ${num(wealth * (+v.confiscate || 0))} of it.` } : null,
    bad(`Those forced to go lose up to ${num(ctx.T('force.opinionHit') * +v.share)} Opinion of the Government${kind === 'resettle' ? ', unless they have no right to move freely' : ''}.`)] }

const HINTS = {
  colonizeProvince: (ctx, country, v, _, g) => { const p = ctx.state.world.provinces[v.province]; if (!p || !(+v.incentive > 0)) return []
    const room = Math.max(0, p.maxPopulationDensity * p.maxArea - p.population), now = { text: `${v.province}, ${p.terrain}: ${num(p.population)} people, room for ${num(room)} more.` }
    if (!p.owner) return [now, cost(ctx.T('claim.cost'), g.ledger ?? 0), { text: 'It is claimed this turn; the settlers come from the next turn on.' }]
    const f = colonizeForecast(ctx, country, v.province, +v.incentive), need = ctx.T('settle.settledMin')
    return [now, { text: `About ${num(f.settlers)} settlers next turn, for ${num(f.cost)} coin.` }, p.habitability === 'Settled' ? null : { text: `It is Settled from ${num(need)} people on.` }, f.cost > (g.ledger ?? 0) ? bad('The Ledger can not pay all of them.') : null, f.settlers < 1 ? bad('Nobody around it would come.') : null] },
  governmentBuy: (ctx, country, v, _, g) => { if (!v.province || !v.good) return []
    const m = market(ctx, country, v), sale = m.last?.stock ?? null
    return [{ text: `Price there: ${num(m.price)} a unit. ${sale === null ? '' : `${num(sale)} for sale at the last count, ${num(m.last.demand)} wanted. `}You hold ${num(g.inventory?.[v.good] ?? 0)}.` }, cost(+v.qty * m.price, g.ledger ?? 0),
      sale !== null && +v.qty > sale ? bad(`Only what is for sale can be bought: about ${num(sale)}.`) : sale !== null && m.last.demand > sale - +v.qty ? bad('Buying this leaves less than people want to buy there.') : null, m.need] },
  governmentSell: (ctx, country, v, _, g) => { if (!v.province || !v.good) return []
    const m = market(ctx, country, v), w = ctx.state.economy.warehouses[v.province], room = w?.capacity == null ? Infinity : Math.max(0, w.capacity - sum(Object.values(w.stock))), held = g.inventory?.[v.good] ?? 0, q = Math.min(+v.qty, room)
    return [+v.qty > held ? bad(`You hold ${num(held)}.`) : { text: `You hold ${num(held)}.` }, room < +v.qty ? bad(`The storage there has room for ${num(room)}.`) : null, { text: `At ${num(m.price)} a unit this brings ${num(q * m.price)}. A large sale lowers the price there.` }, m.need] },
  buildWarehouse: (ctx, country, v, _, g) => { if (!v.province) return []
    const s = storage(ctx, v.province), most = builders(ctx, v.province) * tradeKey(ctx, 'warehouse.perBuilder')
    return [{ text: `Storage there: ${num(s.held)} goods in room for ${num(s.room)}; ${num(s.room + +v.amount)} after this.` }, s.held > s.room ? bad(`${num(s.held - s.room)} goods do not fit and are lost little by little: add at least that much.`) : good('Everything stored there fits today.'),
      cost(+v.amount * tradeKey(ctx, 'warehouse.buildCost'), g.ledger ?? 0), { text: `Upkeep: ${num(+v.amount * tradeKey(ctx, 'warehouse.upkeep'))} a turn.` }, +v.amount > most ? bad(`The free Builders of the Region can build ${num(most)}.`) : null] },
  constructTradeInfra: (ctx, country, v, _, g) => { if (!v.province) return []
    const now = ctx.state.economy.tradeInfra[v.province] ?? 0, n = Math.min(+v.levels, 100 - now), free = builders(ctx, v.province) / treasuryKey(ctx, 'infra.builderPerLevel')
    return [{ text: `Trade roads there: level ${num(now)} of 100; ${num(now + n)} after this. They wear down by ${num(ctx.T('infra.decay'))} a turn.` }, cost(n * treasuryKey(ctx, 'infra.govCostPerLevel'), g.ledger ?? 0), +v.levels > free ? bad(`The free Builders of the Region can build ${num(free)} levels.`) : null] },
  fundIncentive: (ctx, country, v, _, g) => { if (!v.nation || !v.pool) return []
    const w = workers(ctx, country, v); if (!w.pop) return [bad('None of these people live in your Country.')]
    const full = reformKey(ctx, 'reform.maxShift') * w.pop * reformKey(ctx, 'reform.costPerHead'), shift = Math.min(1, +v.amount / full) * reformKey(ctx, 'reform.maxShift')
    return [{ text: `${num(w.pop)} people; ${pct(w.share)} of their work is ${v.pool} now, ${pct(Math.min(1, w.share + shift))} after this.` }, { text: `The most one payment can move is ${pct(reformKey(ctx, 'reform.maxShift'))}, for ${num(full)}. More money than that only makes them richer.` }, cost(+v.amount, g.ledger ?? 0)] },
  structuralReform: (ctx, country, v) => { if (!v.nation || !v.pool) return []
    const w = workers(ctx, country, v); if (!w.pop) return [bad('None of these people live in your Country.')]
    const to = Math.min(1, w.share + +v.shift)
    return [{ text: `${num(w.pop)} people; ${pct(w.share)} of their work is ${v.pool} now, ${pct(to)} after this.` }, bad(`Their grievance over fairness rises by about ${pct(reformKey(ctx, 'reform.grievance') * (to - w.share))} at once.`)] },
  mint: (ctx, country, v, _, g) => { const held = g.inventory?.[METAL] ?? 0, base = ctx.ruleset.goods[METAL]?.baseValue ?? 0, f = +v.fineness; if (!(f > 0)) return []
    const face = +v.metal * base / f, supply = ctx.state.economy.coinage?.supply ?? 0
    return [+v.metal > held ? bad(`You hold ${num(held)} metal.`) : { text: `You hold ${num(held)} metal.` }, { text: `Coins worth ${num(face)}: ${num(+v.metal * base)} for the metal and ${num(face - +v.metal * base)} gained by mixing it.` }, supply > 0 ? { text: `That adds ${pct(face / supply)} to the ${num(supply)} coins in use. More coins raise prices later.` } : null] },
  borrow: (ctx, country, v, _, g) => { const debts = (ctx.state.economy.obligations ?? []).filter(o => o.debtor === `gov:${country}`), owed = sum(debts.map(o => o.principal + (o.arrears ?? 0))), room = borrowRoom(ctx, country)
    const p = ctx.derive.countries.capital(country), rate = ctx.state.economy.lastRate?.[p && ctx.derive.economics.zoneOf(p)] ?? ctx.T('credit.r0'), income = g.lastRevenue ?? 0
    return [{ text: `You owe ${num(owed)} now. Income last turn: ${num(income)}. In the treasury: ${num(g.ledger ?? 0)}.` }, { text: `At the last rate (${pct(rate)}) this loan costs ${num(+v.amount * rate)} a turn${income > 0 ? `, ${pct(+v.amount * rate / income)} of your income` : ''}.` },
      +v.amount > room ? bad(`Lenders trust you with ${num(room)} more at most.`) : { text: `Lenders trust you with up to ${num(room)} more; you get what they have to lend.` }] },
  setBorderPolicy: (ctx, country, v, _, g) => [{ text: `Open to ${pct(g.borderPolicy ?? 1)} today, ${pct(+v.openness)} after this. Trade and movement with every other Country are multiplied by it; at 0% nothing crosses.` }],
  setMobilityGap: (ctx, country, v) => { const now = ctx.state.polity.mobilityGap?.[country]?.[`${v.from}>${v.to}`], mean = e => { const ks = own(ctx, country).filter(k => parseCellKey(k).estate === e), n = people(ctx, ks); return n > 0 ? sum(ks.map(k => ctx.derive.polity.prestige(k) * ctx.state.polity.cells[k].population)) / n : null }, a = mean(v.from), b = mean(v.to)
    return [{ text: now === undefined ? 'Nobody may move between these Estates today.' : `The limit today is ${num(now)}.` }, a === null || b === null ? { text: 'One of these Estates has no people in your Country.' } : { text: `Average Prestige: ${v.from} ${num(a)}, ${v.to} ${num(b)}, a gap of ${num(Math.abs(b - a))}. ${Math.abs(b - a) <= +v.gap ? 'With this limit most of them may move.' : 'With this limit most of them may not move.'}` }] },
  setAssimilationPolicy: (ctx, country, v) => { if (!v.nation) return []
    const ks = own(ctx, country).filter(k => parseCellKey(k).nation === v.nation), now = ctx.state.countries?.[country]?.assimilationPolicy?.[v.nation] ?? 'none'
    return [{ text: `${num(people(ctx, ks))} of them live in your Country. Policy today: ${now.replaceAll('_', ' ')}.` },
      v.policy === 'suppress' ? bad(`They become like you ${num(1 + TKp(ctx, 'assim.suppress.boost'))} times as fast, but their need for identity suffers by ${pct(TKp(ctx, 'assim.suppress.cost'))}.`) : v.policy === 'accommodate' ? { text: `Their need for identity is eased by ${pct(TKp(ctx, 'assim.accommodate.ease'))}. It holds ${num(TKp(ctx, 'assim.accommodate.coord'))} Coordination every turn.` }
        : v.policy === 'fund_culture' ? { text: `They count ${num(TKp(ctx, 'assim.fund.weight'))} times when culture is shared out.` } : null] },
  directResettlement: moveHints('resettle'), expel: moveHints('expel'),
  persuade: (ctx, country, v, _, g) => { const q = liveQuestion(ctx, v.questionKey); if (!q) return []
    const had = ctx.state.polity.debate?.[v.questionKey]?.conceded ?? 0, want = ctx.T('petition.comparable')
    return [cost(persuasionCost(ctx, q, +v.amount), g.ledger ?? 0), had + +v.amount >= want ? good(`Enough: if the debate ends without a decision, these people do not resent it.`) : { text: `${num(want - had)} is enough for these people not to resent a debate that ends without a decision.` }] },
  extendDebates: () => [{ text: 'Every turn of extension holds a share of your Control and Coordination that grows with the square of the turns.' }],
}

/** Lines beside the form of `type` for the values `v` as they stand; none for a type that has no numbers to weigh. */
export function formHints(client, { country, type, values, scope = null }) {
  const f = HINTS[type]; if (!f) return []
  const ctx = client.viewCtx(), g = ctx.state.admin.governments[country]
  return g ? f(ctx, country, values, scope, g).filter(Boolean) : [] }
