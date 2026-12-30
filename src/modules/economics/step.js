// economics/step.js — step 3, fixed resolution order. Scratch state lives on ctx.scratch only.
import { parseCellKey } from '../../kernel/ids.js'
import { requisitionShares } from '../polity/lawEffects.js'
import { passAmounts } from '../polity/standIn.js'
import { resolveState } from '../../kernel/scope.js'
import { scopeCtx } from '../administration/module.js'
import * as D from './derive.js'
import { blendWeights, planEfficiency, crossZoneLending } from './planning.js'
import { ritualDemand, harvestBonus, resolveRituals, collectEstateTariffs } from './ritual.js'
import { borrowRoom } from './treasury.js'
import { spoilage, warehouseUpkeep, rateOn, collectTariffs, crossing, noteTaken } from './trade.js'
import { planBudget, planned, ledgerUpdate, payPromises } from './budget.js'
import { closePromises } from './promises.js'
import { closeOrders } from './orders.js'
import { stepGrants } from './grants.js'
import { GRANT } from './actions.js'
import { bookTax, noteStock, turnStock } from '../../kernel/books.js'
import { refocus } from './adapt.js'
import { minRecord } from '../polity/transfer.js'
import { applyPriceBands, paySubsidies, keptSubsidy, priceCut } from './levers.js'
import { openStocks, closeStocks, stockOf, setStock } from './stocks.js'
import { neighbourWork } from './exportWork.js'
import { openLaws, stateWork, forcedWork, publicWorks, exportable, homePrices, noteForeign, sellPrice, splitImports } from './laws.js'
import { openWorkshops, runsFor, workshopKey } from './workshops.js'
import { openIncome, stage, recordSales, closeIncome } from './income.js'
const sum = a => a.reduce((s, x) => s + x, 0), clamp01 = x => Math.min(1, Math.max(0, x))
const cells = ctx => ctx.state.polity.cells, gov = (ctx, c) => ctx.state.admin.governments[c]
const W = ctx => ctx.derive.worldmap
const countryOfCell = (ctx, k) => W(ctx).regionOwner(parseCellKey(k).region)

/** Population per trade zone, in one pass over the cells. */
const zonePopulations = ctx => { const out = {}; for (const [k, c] of Object.entries(cells(ctx))) { const z = D.cellZone(ctx, k); out[z] = (out[z] ?? 0) + c.population } return out }

// ---- production: extraction then per-zone processing; outputs credited to cells
const TIERS = ['subsistence', 'comfort', 'luxury'], TIERS_DOWN = ['transport', 'heavy', 'light', 'semi'], TIERS_UP = ['semi', 'light', 'heavy', 'transport']
/** Goods as [good, definition, index], by tier; `makers` = tier -> pool -> its recipes. All in goods order. */
function goodsPlan(ctx) {
  const rows = Object.entries(ctx.ruleset.goods).map(([g, d], i) => [g, d, i]), byTier = {}, makers = {}
  for (const r of rows) { const d = r[1]; (byTier[d.tier] ??= []).push(r); if (d.recipe) { const m = (makers[d.tier] ??= new Map()); let l = m.get(d.recipe.pool); if (!l) m.set(d.recipe.pool, l = []); l.push(r) } }
  return { rows, byTier, makers } }
/** What each cell can work this turn after re-focus, by pool, and how it is spread over the provinces of its Region. Labour does not change while goods are made. */
function labourTable(ctx) {
  const { presence } = ctx.state.nations, asg = ctx.state.world.regionSnapshot.assignment, regions = new Map(), pools = new Map()
  const regionOf = region => { let r = regions.get(region); if (r) return r
    const ps = W(ctx).regionProvinces(region), ks = D.regionCells(ctx, region)
    r = { ks, at: new Map(ps.map((p, i) => [p, i])), shares: ks.map(k => { const { nation } = parseCellKey(k), people = ps.map(p => presence[p]?.[nation] ?? 0), tot = sum(people); return people.map(n => (tot ? n / tot : 1 / ps.length)) }) }      // as worldmap `cellProvShare`
    regions.set(region, r); return r }
  const of = pool => { let m = pools.get(pool); if (!m) pools.set(pool, m = { cells: new Map(), rows: new Map() }); return m }
  const cell = (k, pool) => { const m = of(pool).cells; let v = m.get(k); if (v === undefined) m.set(k, v = D.poolLabour(ctx, k, pool)); return v }
  const row = (p, pool) => { const m = of(pool).rows; let v = m.get(p); if (v !== undefined) return v      // the workers of a province: [cell keys, how many of each, all]
    const region = asg[p]; if (!region) v = { ks: [], w: [], all: 0 }
    else { const r = regionOf(region), i = r.at.get(p), w = r.ks.map((k, j) => cell(k, pool) * r.shares[j][i]); v = { ks: r.ks, w, all: sum(w) } }
    m.set(p, v); return v }
  return { cell, row } }

function production(ctx) {
  const zs = D.zones(ctx), prod = {}                                    // prod[cellKey][good] = qty produced this turn
  const credit = (key, g, q) => { if (q > 0) { const r = (prod[key] ??= {}); r[g] = (r[g] ?? 0) + q } }
  const S = openStocks(ctx, zs), nZ = S.nZones, nG = S.nG, { rows, byTier, makers } = goodsPlan(ctx)
  ctx.scratch.zs = zs; ctx.scratch.lastOutput = {}; ctx.scratch.made = {}
  ctx.scratch.mil = {}; for (const r of ctx.derive.war?.upkeepBySource?.() ?? []) { const z = D.zoneOf(ctx, r.province); ((ctx.scratch.mil[z] ??= {})[r.good] = (ctx.scratch.mil[z][r.good] ?? 0) + r.qty) }   // military demand (War state, via derive)
  const owner = p => ctx.state.world.provinces[p]?.owner ?? null, book = (m, z, region, g, q) => { if (q > 0) { const r = ((m[z] ??= {})[region] ??= {}); r[g] = (r[g] ?? 0) + q } }
  const trade = ctx.state.economy.lastTrade = { zones: Object.fromEntries(Object.entries(zs).map(([z, ps]) => [z, { owner: owner(ps[0]), provinces: [...ps] }])), supply: {}, used: {}, army: {}, drawn: {}, tariffs: {}, value: {}, cells: {}, usedBy: {}, home: {}, duties: {}, levies: {}, inner: {}, shared: {}, making: {}, into: {} }   // @cache: this turn's trade zones and what entered and left them, by Region (read by the UI; zones derived later may differ)
  for (const r of ctx.derive.war?.upkeepBySource?.() ?? []) book(trade.army, D.zoneOf(ctx, r.province), ctx.state.world.regionSnapshot.assignment[r.province] ?? r.province, r.good, r.qty)
  const bookInto = (r, g, a, q) => { if (q > 0) { const m = ((trade.into[r] ??= {})[g] ??= {}); m[a] = (m[a] ?? 0) + q } }
  ritualDemand(ctx)
  const goodsDef = ctx.ruleset.goods, gi = g => S.gi.get(g), most = (z, any) => { let best = any[0], n = S.total(z, gi(best)); for (let i = 1; i < any.length; i++) { const q = S.total(z, gi(any[i])); if (q > n) { best = any[i]; n = q } } return best }      // the alternative the zone holds most of
  // Inputs with alternatives (Garments from Cloth or Tanned Leather): what lies in the stores is used first, the rest is asked of the alternative that can be made most of. One leftover hide must not tie a zone full of wool to leather.
  const makeable = (z, g) => { const r = goodsDef[g].recipe; return r ? Math.min(...r.inputs.map(inp => S.total(z, gi(most(z, inp.any))) / inp.qty)) : S.total(z, gi(g)) }
  const source = (z, any) => { let best = any[0], n = makeable(z, best); for (let i = 1; i < any.length; i++) { const q = makeable(z, any[i]); if (q > n) { best = any[i]; n = q } } return best }
  const byStock = (z, any) => (any.length > 1 ? any.map(a => [a, S.total(z, gi(a))]).sort((a, b) => b[1] - a[1]) : [[any[0], S.total(z, gi(any[0]))]])
  const askInput = (z, any, q, Dm) => { let left = q; if (any.length > 1) for (const [a, has] of byStock(z, any)) { const t = Math.min(left, has); if (t > 0) { Dm[a] = (Dm[a] ?? 0) + t; left -= t } }
    if (left > 0) { const a = source(z, any); Dm[a] = (Dm[a] ?? 0) + left } }
  // derived demand: final consumption, propagated backward through recipes (net of stock); drives value added and caps runs
  const pops = zonePopulations(ctx), need = {}, demand = {}, wanted = new Float64Array(nZ * nG), asked = new Float64Array(nZ * nG)                // need[z][g] = net units still to be produced this turn; `wanted` = demand by index
  const orders = neighbourWork(ctx)                                       // made goods the zones next door ask for (exportWork.js); null = the rule is off
  S.zones.forEach((z, zi) => { const Dm = {}
    const pop = pops[z] ?? 0
    for (const tier of TIERS) for (const item of ctx.ruleset.consumption[tier] ?? []) for (const [g, q] of spread(ctx, S, zi, item, item.perCapita * pop)) Dm[g] = (Dm[g] ?? 0) + q
    for (const [g, q] of Object.entries(ctx.scratch.mil[z] ?? {})) Dm[g] = (Dm[g] ?? 0) + q
    need[z] = {}; demand[z] = Dm
    const abroad = orders?.get(z); if (abroad) for (const g in abroad) Dm[g] = (Dm[g] ?? 0) + abroad[g]
    for (const g in Dm) asked[zi * nG + gi(g)] -= Dm[g]                              // what the recipes ask = all demand less the final one
    for (const tier of TIERS_DOWN) for (const [g, d, i] of byTier[tier] ?? []) {
      const n = Math.max(0, (Dm[g] ?? 0) - S.total(zi, i)); if (n <= 1e-9) continue; need[z][g] = n
      const runs = n / d.recipe.outQty; for (const inp of d.recipe.inputs) askInput(zi, inp.any, runs * inp.qty, Dm) }
    for (const [g, , i] of byTier.semi ?? []) { const n = Math.max(0, (Dm[g] ?? 0) - S.total(zi, i)); if (n > 1e-9) need[z][g] = n }
    for (const g in Dm) { const i = gi(g); if (i !== undefined) { wanted[zi * nG + i] = Dm[g]; asked[zi * nG + i] = Math.max(0, asked[zi * nG + i] + Dm[g]) } } })
  ctx.scratch.need = need; ctx.scratch.demand = demand; ctx.scratch.asked = asked
  const scarcity = D.scarcityOf(ctx), signals = new Float64Array(nZ * nG), seen = new Int32Array(nZ * nG).fill(-1)      // a signal holds until a stock moves (`S.version`)
  const signalAt = (z, g) => { const i = z * nG + g; if (seen[i] !== S.version) { seen[i] = S.version; signals[i] = scarcity(S.total(z, g), wanted[i]) } return signals[i] }
  ctx.scratch.signal = (p, g) => signalAt(S.zoneAt[S.pi.get(p)], gi(g))
  refocus(ctx)                                                                       // market re-focus: effort moves toward the pools whose work pays (adapt.js), read by poolLabour
  const labour = labourTable(ctx)                                  // after re-focus: cell labour is fixed until the goods are made
  const provs = Object.keys(ctx.state.world.provinces), k0 = ctx.T('prod.k'), alpha = ctx.T('prod.alpha'), theta = ctx.T('prod.theta')
  const yields = D.yieldTable(ctx), pull = new Map()                  // labour follows value within a pool (derive.js `extract`): province -> its weights per good
  for (const [pool, gs] of yields.pools) pull.set(pool, provs.map((p, i) => { if (yields.waste[i]) return null
    const z = S.zoneAt[S.pi.get(p)], w = gs.map(({ g, i: j, base, y }) => (y[i] > 0 ? (y[i] * base * signalAt(z, j)) ** theta : 0)); return { w, all: sum(w) } }))
  for (const [g, def] of byTier.raw ?? []) { const pool = def.extractPool, n = yields.pools.get(pool).findIndex(x => x.g === g), y = yields.pools.get(pool)[n].y, weights = pull.get(pool)
    for (let i = 0; i < provs.length; i++) { const at = weights[i]; if (!at || !at.all) continue
      if (!(y[i] > 0)) continue
      const p = provs[i], who = labour.row(p, pool), base = k0 * y[i] * (who.all * at.w[n] / at.all) ** alpha; if (!(base > 0)) continue
      const out = base * harvestBonus(ctx, ctx.state.world.regionSnapshot.assignment[p], pool), { ks } = who
      for (let j = 0; j < ks.length; j++) credit(ks[j], g, out * who.w[j] / (who.all || 1))
      ctx.scratch.lastOutput[p] = (ctx.scratch.lastOutput[p] ?? 0) + out
      const mp = (ctx.scratch.made[p] ??= {}); mp[g] = (mp[g] ?? 0) + out } }
  // processing (zone-level), tier by tier so chains complete within the turn; labour follows value added
  for (const [k, gs] of Object.entries(prod)) { const c = cells(ctx)[k], z = S.zi.get(D.cellZone(ctx, k)), h = c.hoardFrac ?? 0             // raw output enters the market first; a hoarding cell withholds a fraction
    c.hoard ??= {}
    for (const [good, q] of Object.entries(gs)) { const held = q * h; if (held > 0) { c.hoard[good] = (c.hoard[good] ?? 0) + held; gs[good] = q - held }; S.add(z, gi(good), gs[good]) }
    if (h === 0) for (const [good, q] of Object.entries(c.hoard)) if (q > 0) { S.add(z, gi(good), q); gs[good] = (gs[good] ?? 0) + q; c.hoard[good] = 0 } }   // released when the cell stops hoarding
  const zoneCells = new Map()                                        // cells hold their zone through the step
  for (const k of Object.keys(cells(ctx))) { const z = D.cellZone(ctx, k); let l = zoneCells.get(z); if (!l) zoneCells.set(z, l = []); l.push(k) }
  const labLeft = new Map()                                          // labour ledger per zone/pool: tiers draw down one budget (no double counting)
  const shops = openWorkshops(ctx, p => S.zoneAt[S.pi.get(p)], labour), more = workshopKey(ctx, 'workshop.yield')      // null while nobody has built any
  const note = (z, g, made, runs, extra, held) => { (trade.making[z] ??= {})[g] = { need: need[z][g], made, runs, held, ...(extra > 0 ? { extra } : {}) } }      // for the UI: what each zone needed and made, and what held it back (`held` = the input that ran out, 'workers' or null)
  for (const tier of TIERS_UP) S.zones.forEach((z, zi) => { const ps = zs[z], wants = need[z]
    for (const [pool, ofPool] of makers[tier] ?? []) {
      const key = `${z}|${pool}`; if (!labLeft.has(key)) { let s = 0; for (const p of ps) s += labour.row(p, pool).all; labLeft.set(key, s) }
      const recs = ofPool.filter(([g]) => (wants[g] ?? 0) > 1e-9)
      if (!recs.length) continue
      if (labLeft.get(key) <= 1e-9) { for (const [g] of recs) note(z, g, 0, 0, 0, 'workers'); continue }
      const held = inp => { let s = 0; for (const a of inp.any) s += S.total(zi, gi(a)); return s }
      const feasible = recs.filter(([, d]) => d.recipe.inputs.every(inp => held(inp) > 1e-9))
      for (const [g, d] of recs) { const i = d.recipe.inputs.findIndex(inp => !(held(inp) > 1e-9)); if (i >= 0) note(z, g, 0, 0, 0, i) }
      const planner = ctx.state.world.provinces[ps[0]]?.owner                                             // the zone follows its hub owner's planning posture
      const some = ctx.state.admin.governments[planner]?.subsidyFor, by = some && recs.some(([g]) => some[g]) ? (zoneCells.get(z) ?? []).map(k => [k, labour.cell(k, pool)]) : []      // a subsidy for chosen people counts by their part of the workers
      const value = (g, i) => goodsDef[g].baseValue * scarcity(S.total(zi, i), wants[g] ?? 0) + keptSubsidy(ctx, planner, g, by)   // live value: authored base x scarcity, and what the makers keep of a subsidy
      const margin = ([g, d, i]) => Math.max(1e-6, value(g, i) * d.recipe.outQty - D.inputCost(goodsDef, d))
      const ws = blendWeights(ctx, planner, feasible.map(([g]) => g), feasible.map(r => margin(r) ** theta), wants, ctx.scratch.mil[z])
      const places = feasible.map(([g, d]) => shops?.room(zi, g, d, wants[g] / d.recipe.outQty) ?? []), room = places.map(l => sum(l.map(x => x.runs)))      // runs that workshops serve
      const caps = feasible.map(([g, d], n) => { let m = runsFor(wants[g] / d.recipe.outQty, room[n], more); for (const inp of d.recipe.inputs) m = Math.min(m, held(inp) / inp.qty); return Math.max(0, m) })
      const alloc = feasible.map(() => 0); let budget = labLeft.get(key)                       // water-filling: weights by value added, capped by need/inputs, leftovers redistributed
      for (let it = 0; it < 8 && budget > 1e-9; it++) {
        const open = feasible.map((r, i) => i).filter(i => alloc[i] < caps[i] - 1e-9), W = sum(open.map(i => ws[i])); if (!open.length || W <= 0) break
        let used = 0; for (const i of open) { const lab = Math.min(budget * ws[i] / W, (caps[i] - alloc[i]) * feasible[i][1].recipe.labourPerRun); alloc[i] += lab / feasible[i][1].recipe.labourPerRun; used += lab }
        budget -= used; if (used <= 1e-9) break }
      const ks = zoneCells.get(z) ?? []; let w = null, t = 1
      feasible.forEach(([g, d, i], n) => {
        const runs = alloc[n]
        const hold = () => { if (runs >= runsFor(wants[g] / d.recipe.outQty, room[n], more) * (1 - 1e-6)) return null; if (runs < caps[n] * (1 - 1e-6)) return 'workers'; let at = 0, least = Infinity; d.recipe.inputs.forEach((inp, i) => { const q = held(inp) / inp.qty; if (q < least) { least = q; at = i } }); return at }
        if (runs <= 1e-9) return note(z, g, 0, 0, 0, hold())
        const why = hold()
        const spent = d.recipe.inputs.flatMap(inp => { let left = runs * inp.qty; const out = []; for (const [a, has] of byStock(zi, inp.any)) { const q = Math.min(left, has); if (q > 0) { S.take(zi, gi(a), q); out.push([a, q]); left -= q } } return out })
        labLeft.set(key, labLeft.get(key) - runs * d.recipe.labourPerRun)
        const plus = more * Math.min(runs, room[n]) * d.recipe.outQty * planEfficiency(ctx, planner), base = runs * d.recipe.outQty * planEfficiency(ctx, planner), out = base + plus; S.add(zi, i, out); note(z, g, out, runs, plus, why)
        if (!w) { w = ks.map(k => labour.cell(k, pool)); t = sum(w) || 1 }
        ks.forEach((k, j) => { if (!(w[j] > 0)) return; for (const [a, q] of spent) { book(trade.used, z, parseCellKey(k).region, a, q * w[j] / t); bookInto(parseCellKey(k).region, g, a, q * w[j] / t); if (q * w[j] > 0) { const u = (trade.usedBy[k] ??= {}); u[a] = (u[a] ?? 0) + q * w[j] / t } } })
        const give = (k, q) => { credit(k, g, q); const r = parseCellKey(k).region, mr = (ctx.scratch.made[r] ??= {}); mr[g] = (mr[g] ?? 0) + q }
        ks.forEach((k, j) => give(k, base * w[j] / t))
        if (plus > 0) for (const { p, runs: at } of places[n]) { const who = labour.row(p, pool), here = who.ks.map((k, j) => (D.cellZone(ctx, k) === z ? who.w[j] : 0)), all = sum(here), q = plus * at / room[n]; if (all > 0) who.ks.forEach((k, j) => give(k, q * here[j] / all)); else ks.forEach((k, j) => give(k, q * w[j] / t)) }      // what a workshop adds belongs to those who work in it
      })
    }
  })
  for (const [z, ks] of zoneCells) for (const k of ks) trade.home[k] = z
  for (const [k, gs] of Object.entries(prod)) { const z = D.cellZone(ctx, k), { region } = parseCellKey(k); for (const [g, q] of Object.entries(gs)) if (q > 0) { book(trade.supply, z, region, g, q); (trade.cells[k] ??= {})[g] = q } }
  ctx.scratch.prod = prod; delete ctx.state.economy.harvest                  // a rain ritual serves one harvest
}
function landSplit(ctx) {                                              // holders take their share of a province's output first (Σ shares ≤ 1)
  const land = ctx.state.economy.land ?? {}
  for (const [p, holders] of Object.entries(land)) {
    const region = ctx.state.world.regionSnapshot.assignment[p]
    for (const h of holders) for (const [k, goods] of Object.entries(ctx.scratch.prod)) {
      if (parseCellKey(k).region !== region || !cells(ctx)[h.holder] || k === h.holder) continue
      for (const g of Object.keys(goods)) { const take = goods[g] * h.share * W(ctx).cellProvShare(k, p); goods[g] -= take; ctx.scratch.prod[h.holder] ??= {}; ctx.scratch.prod[h.holder][g] = (ctx.scratch.prod[h.holder][g] ?? 0) + take }
    }
  }
}
/** The Requisition Duty, before the cascade: the share of each good that all laws covering the cell add up to goes from the makers into the Government's stock, in war and in peace. */
function requisition(ctx) {
  const S = ctx._stocks, P = ctx.derive.polity
  for (const country of Object.keys(ctx.state.admin.governments)) {
    if (!ctx.state.polity.law[country]?.duties?.Requisition?.length) continue
    const owing = scopeCtx(ctx, country).cellKeys().filter(k => ctx.scratch.prod[k]).map(k => ({ k, region: parseCellKey(k).region, shares: requisitionShares(ctx.state.polity.law[country].duties.Requisition, k, scopeCtx(ctx, country)) })).filter(o => o.shares?.size > 0).map(o => ({ ...o, reach: P.compliance(o.k).involuntary * (1 - (ctx.state.polity.cells[o.k].defiance?.duty ?? 0)) }))
    const g = gov(ctx, country), made = (k, good) => ctx.scratch.prod[k][good] ?? 0
    for (const good of Object.keys(ctx.ruleset.goods)) { const at = owing.filter(o => o.shares.of(good) > 0 && made(o.k, good) > 0); if (!at.length) continue
      const base = ctx.ruleset.goods[good].baseValue ?? 1, essential = essentialness(ctx, good), of = new Map(at.map(o => [o.k, o])), owes = k => { const o = of.get(k); return o.shares.of(good) * o.reach * made(k, good) }, passed = new Map()
      for (const region of new Set(at.map(o => o.region))) for (const [k, q] of passAmounts(ctx, region, at.map(o => o.k), owes, k => made(k, good)) ?? []) passed.set(k, q)      // what lords make others deliver for them (polity/standIn.js)
      for (const { k, shares } of at) {
        const have = made(k, good), asked = passed.get(k) ?? owes(k), claimed = passed.has(k) ? asked : shares.of(good) * have, delivered = S.take(S.zi.get(D.cellZone(ctx, k)), S.gi.get(good), asked)      // out of the zone's store: what the Government takes is not on the market
        ctx.scratch.prod[k][good] = have - delivered
        if (ctx.scratch.income?.[k]) ctx.scratch.income[k].requisition += delivered * base
        if (delivered > 0) { (g.inventory ??= {})[good] = (g.inventory[good] ?? 0) + delivered; noteStock(g, good, delivered) }
        ctx.polityQueue.requisitionHits.push({ cell: k, country, target: good, claimed, delivered, value: delivered * base, essential, shortfall: claimed - delivered })   // read by polity step 5 (readPolityQueue)
      } } } }

/** Armies eat from their Government's stock before the market (war/logistics.js): what it holds now is no demand on the markets. The workshops, which came earlier, still count the whole need. */
function fedFromStock(ctx) {
  const left = {}, T = ctx.state.economy.lastTrade
  for (const r of ctx.derive.war?.upkeepBySource?.() ?? []) { const held = ctx.state.admin.governments[r.owner]?.inventory; if (!(held?.[r.good] > 0)) continue
    const l = (left[r.owner] ??= {}), q = Math.min(r.qty, l[r.good] ?? held[r.good]); l[r.good] = (l[r.good] ?? held[r.good]) - q; if (!(q > 0)) continue
    const z = D.zoneOf(ctx, r.province), region = ctx.state.world.regionSnapshot.assignment[r.province] ?? r.province
    for (const m of [ctx.scratch.mil[z], T.army[z]?.[region]]) if (m?.[r.good]) m[r.good] = Math.max(0, m[r.good] - q) } }

/** How much being deprived of a good is felt: its consumption tier. */
const ESSENTIAL = { subsistence: 1.5, comfort: 1, luxury: 0.6 }
export function essentialness(ctx, good) { let w = null
  for (const [tier, items] of Object.entries(ctx.ruleset.consumption)) if (items.some(i => i.any.includes(good))) w = Math.max(w ?? 0, ESSENTIAL[tier] ?? 1)
  return w ?? 1 }

// ---- prices (single pass, nothing stored) and cascade
function pricePass(ctx) {
  const zs = ctx.scratch.zs, S = ctx._stocks, { zones, nZones: nZ, nG } = S, names = Object.keys(ctx.ruleset.goods), n = names.length, have = new Float64Array(nZ * nG), Dm = new Float64Array(nZ * nG)      // stock and demand by [zone x goods + good]
  for (let z = 0; z < nZ; z++) for (let g = 0; g < n; g++) have[z * nG + g] = S.total(z, g)
  const pops = zonePopulations(ctx)
  zones.forEach((z, zi) => { const pop = pops[z] ?? 0
    for (const tier of TIERS) for (const item of ctx.ruleset.consumption[tier] ?? []) for (const [g, q] of spread(ctx, S, zi, item, item.perCapita * pop)) Dm[zi * nG + S.gi.get(g)] += q })
  for (const [z, m] of Object.entries(ctx.scratch.mil ?? {})) { const zi = S.zi.get(z); if (zi !== undefined) for (const [g, q] of Object.entries(m)) Dm[zi * nG + S.gi.get(g)] += q }
  // What the workshops asked for this turn counts like the people's demand, and what they used up like stock: a zone whose workshops got all they asked for is in balance, one that ran out of Timber pays more for it and draws it in (kb, Prices).
  const asked = new Float64Array(nZ * nG), used = new Float64Array(nZ * nG), weigh = ctx.ruleset?.tuning?.['price.workshops']?.value ?? 1
  if (weigh > 0) { for (let i = 0; i < asked.length; i++) asked[i] = weigh * (ctx.scratch.asked?.[i] ?? 0)
    for (const [z, rs] of Object.entries(ctx.state.economy.lastTrade?.used ?? {})) { const zi = S.zi.get(z); if (zi !== undefined) for (const gs of Object.values(rs)) for (const [g, q] of Object.entries(gs)) used[zi * nG + S.gi.get(g)] += weigh * q } }
  const lvl = ctx.derive.economics.priceLevel(), scarcity = D.scarcityOf(ctx), base = names.map(g => ctx.ruleset.goods[g].baseValue), P = ctx.state.world.provinces
  const before = new Float64Array(nZ * nG), at = i => base[i % nG] * scarcity(have[i] + used[i], Dm[i] + asked[i]) * lvl      // the price before the flows, kept up to date as goods move
  for (let z = 0; z < nZ; z++) for (let g = 0; g < n; g++) before[z * nG + g] = at(z * nG + g)
  const owners = zones.map(z => P[zs[z][0]]?.owner ?? null), share = ctx.T('flow.share')
  noteTaken(ctx); ctx.scratch.borderFlows = []; ctx.scratch.innerFlows = []; ctx.scratch.flows = []; ctx.state.economy.currentFlow = {}
  for (const [a, b] of D.zoneEdges(ctx)) { const za = S.zi.get(a), zb = S.zi.get(b), through = D.throughputCap(ctx, a, b), rough = D.friction(ctx, a, b), foreign = owners[za] !== owners[zb], access = foreign ? 1 - (ctx.derive.diplomacy?.tradeAccess?.(owners[za], owners[zb]) ?? 0) : 1
    for (let gi = 0; gi < n; gi++) {                                     // cross-zone flows: one pass, capped by throughput
      const up = before[za * nG + gi] <= before[zb * nG + gi], zl = up ? za : zb, zh = up ? zb : za, l = zl * nG + gi, h = zh * nG + gi
      if (!(before[h] > before[l] * (1 + rough * access))) continue
      let surplus = Math.max(0, have[l] + used[l] - Dm[l] - asked[l]); if (!(surplus > 0)) continue
      const g = names[gi]; if (foreign) surplus *= exportable(ctx, owners[zl], g)
      const lo = up ? a : b, hi = up ? b : a, origin = owners[zl], destination = owners[zh], toll = foreign || !origin ? 0 : D.internalRate(ctx, origin, g)
      const cap = through * (ctx.derive.diplomacy?.tradeFactor(a, b, g) ?? 1) * (foreign ? (1 - rateOn(ctx, origin, destination, g, 'export')) * (1 - rateOn(ctx, destination, origin, g, 'import')) : toll > 0 ? 1 - toll * crossing(ctx, lo, hi) : 1)
      const q = Math.min(cap, surplus * share, S.total(zl, gi))
      if (q > 0) { S.take(zl, gi, q); S.add(zh, gi, q); have[l] -= q; have[h] += q; before[l] = at(l); before[h] = at(h)
        const worth = q * before[l], route = `${lo}~${hi}`
        ctx.scratch.flows.push({ to: hi, value: worth })
        ;((ctx.state.economy.currentFlow[route] ??= {})[g] = q)                 // the edge record: what moved this turn
        if (ctx.state.economy.lastTrade) (ctx.state.economy.lastTrade.value[route] ??= {})[g] = worth      // and what it was worth where it came from
        if (toll > 0) ctx.scratch.innerFlows.push({ from: lo, to: hi, country: origin, good: g, value: worth, rate: toll })
        if (foreign) noteForeign(ctx, lo, hi, g, q)
        if (foreign) ctx.scratch.borderFlows.push({ from: lo, to: hi, origin, destination, good: g, value: worth }) } } }
  const wanted = {}, subsidised = ctx.scratch.subsidised ?? {}
  if (Object.keys(subsidised).length) for (let z = 0; z < nZ; z++) { const w = (wanted[owners[z]] ??= {}); for (let g = 0; g < n; g++) w[names[g]] = (w[names[g]] ?? 0) + Dm[z * nG + g] + asked[z * nG + g] }
  const price = new Float64Array(nZ * nG), market = ctx.state.economy.lastMarket = {}      // @cache: the Economy workspace's Goods & Prices (rederivable)
  for (let z = 0; z < nZ; z++) { const c = owners[z], row = market[zones[z]] = {}
    for (let gi = 0; gi < n; gi++) { const g = names[gi], i = z * nG + gi, full = ctx.ruleset.goods[g].numeraire ? base[gi] * 1 * lvl : before[i], lot = subsidised[c]?.[g], cut = lot ? priceCut(ctx, lot, wanted[c][g], full) : 0      // a subsidy lowers what people pay (levers.js)
      price[i] = full - cut; row[g] = { stock: have[i], demand: Dm[i], price: price[i] }; if (asked[i] > 0) { row[g].used = used[i]; row[g].asked = asked[i] } if (cut > 0) row[g].cut = cut } }
  homePrices(ctx, S, (z, gi, more) => { const i = z * nG + gi, P0 = price[i]; return ctx.ruleset.goods[names[gi]].numeraire ? P0 : P0 * scarcity(have[i] + used[i] + more, Dm[i] + asked[i]) / scarcity(have[i] + used[i], Dm[i] + asked[i]) })
  ctx.scratch.price = (g, z) => price[S.zi.get(z) * nG + S.gi.get(g)]      // final scarcity from post-flow balances; the numeraire's own scarcity is in price_level (flows above still follow it)
}
/** Goods granted in kind (Government grant, 2026-11-29) are eaten first: take from `cell.provision` over the item's alternatives, in order, up to `need`; returns the quantity taken. */
export function inKind(c, item, need) {
  let got = 0
  for (const a of item.any) { const have = c.provision?.[a] ?? 0; if (have > 1e-9 && got < need) { const t = Math.min(have, need - got); c.provision[a] = have - t; got += t } }
  return got }
/** `fn(S)` on the open stock arrays, or on arrays opened for this call alone. */
function withStocks(ctx, zs, goods, fn) { if (ctx._stocks) return fn(ctx._stocks); try { return fn(openStocks(ctx, zs, goods)) } finally { closeStocks(ctx) } }
/** Where a zone's demand for a consumption item is booked: on the alternatives in stock, cheapest first, and what stock cannot cover on the cheapest
 *  alternative that can be produced (a raw good such as Coal cannot be made to order), so production and prices answer to a real need. */
export const spreadDemand = (ctx, zs, z, item, q) => withStocks(ctx, zs, item.any, S => spread(ctx, S, S.zi.get(z), item, q))
function spread(ctx, S, z, item, q) {
  const gd = ctx.ruleset.goods, alts = item.any.length > 1 ? [...item.any].sort((a, b) => gd[a].baseValue - gd[b].baseValue || (a < b ? -1 : 1)) : item.any, out = []; let left = q
  for (const a of alts) { const take = Math.min(left, S.total(z, S.gi.get(a))); if (take > 1e-9) { out.push([a, take]); left -= take } }
  if (left > 1e-9) out.push([alts.find(a => gd[a].recipe) ?? alts[0], left])
  return out }
/** The cells of one zone buy one consumption item: cheapest alternative first; what a sold-out alternative leaves unmet goes to the next
 *  (economics kb Consumption Tiers). Buyers share a short stock pro rata; `mil` = the armies' claims on the same stock, left in place for step 4. */
export const buyAlternatives = (ctx, zs, z, item, wants, price, mil) => withStocks(ctx, zs, item.any, S => buy(ctx, S, z, item, wants, price, mil))
function buy(ctx, S, z, item, wants, price, mil) {
  const zi = S.zi.get(z), P = cells(ctx)
  for (const g of item.any.length > 1 ? [...item.any].sort((a, b) => price(a, z) - price(b, z)) : item.any) {
    const gi = S.gi.get(g), stock = S.total(zi, gi); if (!(stock > 1e-9)) continue
    const pr = price(g, z), each = Math.max(1e-9, pr), asks = wants.map(w => Math.max(0, Math.min(w.need - w.ik - (w.bought ?? 0), P[w.k].cash / each)))
    wants.forEach((w, i) => { const left = w.need - w.ik - (w.bought ?? 0); if (left > 1e-9) w.why = asks[i] < left - 1e-9 ? 'money' : 'stock' })      // why the rest stays unmet, if it does: cash ran out, or the stock
    const total = sum(asks); if (!(total > 0)) continue
    const fill = Math.min(1, stock / (total + (mil?.[g] ?? 0))), apart = splitImports(ctx, z, g, wants, asks, stock, mil?.[g] ?? 0)      // some may not buy foreign goods (laws.js)
    wants.forEach((w, i) => { const q = asks[i] * (apart ? apart(i) : fill), c = P[w.k], cost = q * pr; S.take(zi, gi, q); c.cash -= cost; c.purchases += cost; w.bought = (w.bought ?? 0) + q; if (q > 0) (w.got ??= {})[g] = (w.got[g] ?? 0) + q }) } }
function cascade(ctx) {
  const price = ctx.scratch.price, S = ctx._stocks, P = cells(ctx), keys = Object.keys(P).sort(), byZone = new Map(S.zones.map(z => [z, []])), share = ctx.T('cash.wealthFraction')
  const buyers = keys.map(k => { const c = P[k], z = D.cellZone(ctx, k), b = { k, c, z, open: ctx.derive.polity.marketAccess(k), eaten: [], met: null }; if (b.open) byZone.get(z).push(b)
    let sales = 0, plain = 0; const prod = ctx.scratch.prod[k]; if (prod) for (const g in prod) { sales += prod[g] * sellPrice(ctx, k, g, z); plain += prod[g] * ctx.ruleset.goods[g].baseValue }
    c.salesValue = sales; c.salesValueBase = plain
    c.cash0 = c.salesValue + c.wealth * share; c.cash = c.cash0; c.purchases = 0
    return b })
  ctx.state.economy.lastConsumption = Object.fromEntries(buyers.map(b => [b.k, b.eaten]))                      // @cache: what each cell needed and got, item by item (read by the UI)
  for (const tier of TIERS) {
    const items = ctx.ruleset.consumption[tier] ?? []; for (const b of buyers) b[tier] = items.length ? 0 : 1
    items.forEach((item, idx) => {
      for (const b of buyers) { const need = item.perCapita * b.c.population; b.want = { k: b.k, need, ik: inKind(b.c, item, need) } }       // granted goods first (the in-kind part counts even without market access)
      for (const [z, list] of byZone) if (list.length) buy(ctx, S, z, item, list.map(b => b.want), price, tier === 'subsistence' ? ctx.scratch.mil?.[z] : null)
      for (const b of buyers) { const w = b.want; b[tier] += Math.min(1, w.need ? ((w.bought ?? 0) + (w.ik ?? 0)) / w.need : 1) / items.length
        const short = w.need - w.ik - (w.bought ?? 0) > 1e-6 * w.need, rec = { tier, i: idx, need: w.need, granted: w.ik, got: w.got ?? {} }
        if (short) rec.why = b.open ? w.why ?? 'stock' : 'barred'
        b.eaten.push(rec) } }) }
  const staples = (ctx.ruleset.consumption.subsistence ?? []).map(i => [i.perCapita, ctx.ruleset.goods[i.any[0]].baseValue])
  for (const b of buyers) { const c = b.c; c.satisfaction = { subsistence: clamp01(b.subsistence), comfort: clamp01(b.comfort), luxury: clamp01(b.luxury) }
    let bare = 0; for (const [per, base] of staples) bare += per * c.population * base
    c.shortfall = Math.max(0, (1 - c.satisfaction.subsistence)) * bare }
}
export const dutyValue = (ctx, key, duty, dflt) => ctx.derive.polity.duty(key, duty, dflt)
function taxation(ctx) {
  ctx.scratch.tax = {}
  for (const [k, c] of Object.entries(cells(ctx))) { const rate = dutyValue(ctx, k, 'Taxation', { market: 0, wealth: 0 }), country = countryOfCell(ctx, k)
    const due = rate.market * c.salesValue + rate.wealth * c.wealth, reach = due * ctx.derive.polity.compliance(k).involuntary, refused = reach * (c.defiance?.tax ?? 0), paid = Math.min(reach - refused, Math.max(0, c.cash))   // defiance (tax refusal) scales delivery down
    const rec = ctx.scratch.income?.[k]; if (rec) { rec.purchases = c.purchases; rec.tax = { market: rate.market * c.salesValue, wealth: rate.wealth * c.wealth, due, paid, weak: due - reach, refused } }
    c.cash -= paid; c.wealth = c.wealth + c.salesValue - c.purchases - paid; if (c.wealth < 0) c.wealth = 0       // Wealth never negative
    ctx.scratch.tax[country] = (ctx.scratch.tax[country] ?? 0) + paid } }
/** For the books, once the incomes are closed: what the tax law asked and brought in, by its two rates and by who paid, and why the rest was not collected. */
function recordTaxes(ctx) {
  const by = {}, add = (o, id, r) => { const x = (o[id] ??= { paid: 0, due: 0, income: 0 }); x.paid += r.tax.paid; x.due += r.tax.due; x.income += r.total }
  for (const [k, r] of Object.entries(ctx.scratch.income)) { const { tax } = r; if (!(tax.due > 0)) continue
    const b = (by[countryOfCell(ctx, k)] ??= { market: 0, wealth: 0, due: 0, uncollected: { control: 0, refused: 0, cash: 0 }, estate: {}, region: {}, nation: {} }), { nation, estate, region } = parseCellKey(k), market = tax.paid * tax.market / tax.due
    b.market += market; b.wealth += tax.paid - market; b.due += tax.due; b.uncollected.control += tax.weak; b.uncollected.refused += tax.refused; b.uncollected.cash += tax.due - tax.weak - tax.refused - tax.paid
    add(b.estate, estate, r); add(b.region, region, r); add(b.nation, nation, r) }
  for (const [country, b] of Object.entries(by)) bookTax(ctx, country, b) }
const govOfDebtor = d => (String(d).startsWith('gov:') ? String(d).slice(4) : null)         // a Government debtor is the id `gov:<country>` (2026-11-29)
/** Loans are tracked only for cells holding at least `debt.trackMinPopShare` of their Country's people; smaller ones neither borrow nor lend. 0 = every cell. */
export function loanTracked(ctx) {
  const share = ctx.ruleset.tuning?.['debt.trackMinPopShare']?.value ?? 0; if (!(share > 0)) return () => true
  const total = {}; for (const [k, c] of Object.entries(cells(ctx))) { const x = countryOfCell(ctx, k); total[x] = (total[x] ?? 0) + c.population }
  return k => cells(ctx)[k].population >= share * (total[countryOfCell(ctx, k)] ?? 0) }
function debtService(ctx) {
  const tracked = loanTracked(ctx)
  const e = ctx.state.economy; const keep = []; ctx.scratch.govService = {}
  const min = minRecord(ctx)
  for (const o of e.obligations) { const creditor = cells(ctx)[o.creditor], gc = govOfDebtor(o.debtor), debtor = gc ? gov(ctx, gc) : cells(ctx)[o.debtor]; if (!debtor || !creditor) continue
    const owed = o.principal + (o.arrears ?? 0)
    if (!tracked(o.creditor) || (!gc && !tracked(o.debtor))) { const back = gc ? 0 : Math.min(owed, debtor.wealth); if (back) { debtor.wealth -= back; creditor.wealth += back }; continue }   // an untracked cell's loan is settled from what the debtor has and closed
    if (!gc && owed < min) { const back = Math.min(owed, debtor.wealth); debtor.wealth -= back; creditor.wealth += back; continue }   // a debt too small to carry is repaid and closed
    const z = D.cellZone(ctx, gc ? o.creditor : o.debtor), rate = e.lastRate?.[z] ?? ctx.T('credit.r0'), due = o.principal * rate
    let paid
    if (gc) { paid = Math.min(due, Math.max(0, Math.min(debtor.ledger ?? 0, planned(ctx, gc, 'debt')) - (ctx.scratch.govService[gc] ?? 0))); ctx.scratch.govService[gc] = (ctx.scratch.govService[gc] ?? 0) + paid }   // a Government pays from the start-of-turn Ledger (ledgerUpdate deducts it)
    else { paid = Math.min(due, debtor.wealth); debtor.wealth -= paid }
    creditor.wealth += paid; o.arrears += due - paid
    if (o.arrears > ctx.T('debt.arrearsLimit') * o.principal) ctx.polityQueue.defaults ??= [], ctx.polityQueue.defaults.push({ creditor: o.creditor, debtor: o.debtor, principal: o.principal })
    else keep.push(o) }
  e.obligations = keep }
function creditClearing(ctx) {                                         // greedy matching; no anonymous debts
  const e = ctx.state.economy, byZone = {}, govB = {}, tracked = loanTracked(ctx)
  for (const k of Object.keys(cells(ctx)).sort().filter(tracked)) (byZone[D.cellZone(ctx, k)] ??= []).push(k)
  for (const [c, g] of Object.entries(ctx.state.admin.governments)) if ((g.borrowRequest ?? 0) > 0) {                 // the Government's demand is its Borrow Event (2026-11-29): it borrows in the zone of its capital
    const p = ctx.derive.countries?.capital?.(c) ?? Object.keys(ctx.state.world.provinces).sort().find(q => ctx.state.world.provinces[q].owner === c)
    if (p) (govB[D.zoneOf(ctx, p)] ??= []).push({ k: `gov:${c}`, d: Math.min(g.borrowRequest, borrowRoom(ctx, c)) }) }
  const books = {}, pair = (creditor, debtor) => `${creditor}\n${debtor}`, open = new Map()   // the performing loan of each (creditor, debtor) pair; a new loan joins it
  for (const o of e.obligations) { const k = pair(o.creditor, o.debtor); if (!(o.arrears > 0) && !open.has(k)) open.set(k, o) }
  for (const [z, ks] of Object.entries(byZone)) {
    const lenders = ks.map(k => { const c = cells(ctx)[k], res = c.population * ctx.T('credit.reservePerCap'); return { k, s: ctx.derive.polity.canLend(k) && c.wealth > res ? (c.wealth - res) * ctx.T('credit.lendFraction') : 0 } }).filter(x => x.s > 0)
    const borrowers = [...ks.map(k => ({ k, d: cells(ctx)[k].shortfall ?? 0 })), ...(govB[z] ?? [])].filter(x => x.d > 0)
    books[z] = { lenders, borrowers, demand: sum(borrowers.map(x => x.d)) } }
  crossZoneLending(ctx, books)                                                      // supply moves toward dearer money before matching
  for (const [z, book] of Object.entries(books)) {
    const L = book.lenders.sort((a, b) => b.s - a.s || (a.k < b.k ? -1 : 1)), B = book.borrowers.sort((a, b) => b.d - a.d || (a.k < b.k ? -1 : 1))
    const S = sum(L.map(x => x.s)), Dm = sum(B.map(x => x.d)); if (!S || !Dm) { (e.lastRate ??= {})[z] = ctx.T('credit.r0'); continue }
    const r = Math.min(ctx.derive.polity.legalCeiling?.(z) ?? Infinity, ctx.T('credit.r0') * (Dm / S) ** ctx.T('credit.eta')); (e.lastRate ??= {})[z] = r
    for (const b of B) { let need = b.d; for (const l of L) { if (need <= 1e-9) break; const amt = Math.min(l.s, need); if (amt <= 1e-9) continue
      l.s -= amt; need -= amt; cells(ctx)[l.k].wealth -= amt
      const gc = govOfDebtor(b.k); if (gc) { const g = gov(ctx, gc); g.borrowedThisTurn = (g.borrowedThisTurn ?? 0) + amt } else cells(ctx)[b.k].wealth += amt          // a Government borrower gets Ledger money, not Wealth
      const k = pair(l.k, b.k); let loan = open.get(k)
      if (!loan) { open.set(k, loan = { id: `o${e.obligations.length}.${ctx.state.meta.turn}`, creditor: l.k, debtor: b.k, principal: 0, arrears: 0 }); e.obligations.push(loan) }
      loan.principal += amt } } }
  for (const g of Object.values(ctx.state.admin.governments)) g.borrowRequest = 0 }                  // a request is for this turn only; the unmet part lapses
import { stepTeaching } from './teaching.js'
import { stepNonMaterial } from './nonmaterial.js'
import { stepDefection } from './defection.js'
/** Flow friction on a zone edge: the base value, higher the worse the weaker hub's trade infrastructure (0-100). */
export function step3(ctx) {
  ctx.scratch = {}; ctx._grav = null
  D.openSteady(ctx)                                   // lookups that cannot change within this step; dropped at its end
  const L0 = Object.fromEntries(Object.entries(ctx.state.admin.governments).map(([c, g]) => [c, g.ledger]))
  turnStock(ctx); openLaws(ctx); openIncome(ctx); const flow = (name, fn) => stage(ctx, name, fn)                  // what each stage pays to or takes from the cells (income.js)
  production(ctx); landSplit(ctx); forcedWork(ctx); stateWork(ctx); stepGrants(ctx, GRANT); planBudget(ctx, L0); flow('subsidies', () => paySubsidies(ctx, L0)); requisition(ctx); fedFromStock(ctx); pricePass(ctx); flow('governmentPurchases', () => applyPriceBands(ctx, { add: (z, g, q) => { const S = ctx._stocks; S.add(S.zi.get(z), S.gi.get(g), q) } }, L0)); cascade(ctx); recordSales(ctx); taxation(ctx); ctx.scratch.taxOnly = { ...ctx.scratch.tax }
  flow('tariffs', () => collectTariffs(ctx)); flow('estateTariffs', () => collectEstateTariffs(ctx)); flow('rituals', () => resolveRituals(ctx)); flow('debtService', () => debtService(ctx)); flow('loans', () => creditClearing(ctx)); stepTeaching(ctx); stepNonMaterial(ctx); flow('governmentPurchases', () => ledgerUpdate(ctx, L0)); flow('governmentGrants', () => payPromises(ctx)); closePromises(ctx); closeOrders(ctx); publicWorks(ctx); closeIncome(ctx); recordTaxes(ctx); stepDefection(ctx); warehouseUpkeep(ctx); spoilage(ctx); closeStocks(ctx)
  ctx.state.economy.lastOutput = ctx.scratch.lastOutput; ctx.state.economy.lastProduced = ctx.scratch.made; ctx._grav = null; ctx._eco = null
  for (const p of Object.keys(ctx.state.economy.tradeInfra)) ctx.state.economy.tradeInfra[p] = Math.max(0, ctx.state.economy.tradeInfra[p] - ctx.T('infra.decay'))   // trade infrastructure decays without upkeep
  ctx.state.economy.coinage.lastVolume = Math.max(1e-9, sum(Object.values(cells(ctx)).map(c => c.salesValueBase ?? 0)))
}

/** service for other modules (War supply): draw goods from the trade zone that contains `province`; returns the quantity actually taken */
export function drawFromZone(ctx, province, good, qty) {
  const z = D.zoneOf(ctx, province), ps = D.zones(ctx)[z], tot = sum(ps.map(p => stockOf(ctx, p, good))), got = tot > 0 && qty > 0 ? Math.min(qty, tot) : 0, drawn = ctx.state.economy.lastTrade?.drawn
  if (got > 0) for (const p of ps) { const has = stockOf(ctx, p, good); setStock(ctx, p, good, has - got * has / tot) }
  if (drawn && got > 0) { const r = ((drawn[z] ??= {})[ctx.state.world.regionSnapshot?.assignment?.[province] ?? province] ??= {}); r[good] = (r[good] ?? 0) + got }      // what the armies received
  return got }
