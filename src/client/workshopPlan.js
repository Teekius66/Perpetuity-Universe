// client/workshopPlan.js — what limits the making of goods, and what new workshops would add (ui__kb, Workspace Specs, Economy). Read from what production recorded last turn (`economy.lastTrade.making`, `into`); the forecast
// holds last turn's needs, inputs and workers still.
import { parseCellKey } from '../kernel/ids.js'
import { runsFor, served, workshopKey, placeWorkshops, idleFor, buildersOf } from '../modules/economics/workshops.js'
import { regionCells, resourceYield, labourAt, poolLabour, zoneOf } from '../modules/economics/derive.js'
import { meanSubsidy } from '../modules/economics/levers.js'
import { planEfficiency } from '../modules/economics/planning.js'
import { pickRegions, tradeZones } from './readoutsGoods.js'
const sum = a => a.reduce((s, x) => s + x, 0)
const hubs = ctx => { const out = {}; for (const [z, v] of Object.entries(tradeZones(ctx))) for (const p of v.provinces) out[p] = z; return out }
const standing = (ctx, ps, good) => sum(ps.map(p => ctx.state.economy.workshops?.[p]?.[good] ?? 0))
const stockIn = (ctx, ps, good) => sum(ps.map(p => ctx.state.economy.warehouses[p]?.stock?.[good] ?? 0))

/** Output and runs of one zone for a good when its workshops have room for `room` runs, at last turn's needs and inputs. `m` = the zone's record. */
function outcome(m, def, room, more, eff) {
  const per = def.recipe.outQty, wanted = m.need / per, start = m.held === null ? runsFor(wanted, room, more) : Math.min(m.runs, runsFor(wanted, room, more))
  return { runs: start, made: (start + more * Math.min(start, room)) * per * eff } }

/** The two tables of a good's recipe, with stock and balance of every good in them (`balance` = the rows of the query of that name for the same Regions). `made` = how much of the good came from each input; alternatives share the output by what was used of each. */
export function recipeTables(r, balance) {
  const at = Object.fromEntries(balance.map(b => [b.id, b])), both = g => ({ stock: at[g]?.stock ?? 0, balance: at[g]?.diff ?? 0 })
  return { inputs: r.inputs.flatMap(i => { const all = sum(i.goods.map(g => g.used)); return i.goods.map(g => ({ good: g.good, each: i.each, used: g.used, made: all > 0 ? r.made * g.used / all : 0, ...both(g.good) })) }), makes: r.makes.map(m => ({ ...m, ...both(m.good) })) } }

export const makingReadouts = {
  /** For each good that is made from others (or `good` alone): what was made here, from what, into what, and what held its trade zones back; for a raw good its workers and land. */
  goodsMaking(client, ctx, { country, regions, good = null }) {
    const E = ctx.state.economy, T = E.lastTrade, G = ctx.ruleset.goods, { picked } = pickRegions(ctx, country, regions), P = ctx.state.world.provinces, zoneAt = hubs(ctx)
    const ps = Object.keys(P).filter(p => P[p].owner === country && picked.has(ctx.state.world.regionSnapshot.assignment[p])), zs = [...new Set(ps.filter(p => P[p].population > 0).map(p => zoneAt[p]).filter(Boolean))]
    const cells = Object.keys(ctx.state.polity.cells).filter(k => picked.has(parseCellKey(k).region)), workers = pool => Math.round(sum(cells.map(k => poolLabour(ctx, k, pool))))
    const made = g => sum([...picked].map(r => sum(Object.values(T?.supply ?? {}).map(rs => rs[r]?.[g] ?? 0)))), into = (g, a) => sum([...picked].map(r => T?.into?.[r]?.[g]?.[a] ?? 0)), gov = ctx.state.admin.governments[country]
    const row = (g, d) => { const at = zs.map(z => T?.making?.[z]?.[g]).filter(Boolean), pool = d.recipe?.pool ?? d.extractPool, price = zs.map(z => E.lastMarket?.[z]?.[g]?.price).filter(x => x !== undefined)
      const held = {}; for (const m of at) if (m.held !== null) { const why = m.held === 'workers' ? 'workers' : d.recipe.inputs[m.held].any.join(' or '); held[why] = (held[why] ?? 0) + Math.max(0, m.need - m.made) }
      return { id: g, tier: d.tier, made: made(g), pool, workers: workers(pool), sharedWith: Object.entries(G).filter(([x, y]) => x !== g && (y.recipe?.pool ?? y.extractPool) === pool).map(([x]) => x), price: price.length ? sum(price) / price.length : null, subsidy: gov?.subsidyFor?.[g] ? meanSubsidy(ctx, country, g, cells.map(k => [k, T?.cells?.[k]?.[g] ?? 0])) : gov?.subsidies?.[g] ?? 0,
        needed: sum(at.map(m => m.need)), madeInZones: sum(at.map(m => m.made)), held: Object.entries(held).filter(([, q]) => q > 0.5).sort((a, b) => b[1] - a[1]).map(([what, qty]) => ({ what, qty })), workshops: standing(ctx, ps, g), extra: sum(at.map(m => m.extra ?? 0)),
        inputs: (d.recipe?.inputs ?? []).map(inp => ({ any: inp.any, each: inp.qty / d.recipe.outQty, goods: inp.any.map(a => ({ good: a, used: into(g, a), stock: stockIn(ctx, ps, a) })) })),
        makes: Object.entries(G).filter(([, y]) => y.recipe?.inputs.some(inp => inp.any.includes(g))).map(([x]) => ({ good: x, used: into(x, g), made: made(x) })).sort((a, b) => b.used - a.used),
        land: d.recipe ? null : (() => { const y = ps.map(p => [resourceYield(ctx, P[p], g), P[p].population]), all = sum(y.map(x => x[1])) || 1; return { yield: sum(y.map(([v, n]) => v * n)) / all, best: Math.max(0, ...y.map(x => x[0])), provinces: y.filter(x => x[0] > 0).length, of: ps.length } })() } }
    return { recorded: !!T?.making, efficiency: planEfficiency(ctx, country), rows: Object.entries(G).filter(([g, d]) => (good ? g === good : d.recipe)).map(([g, d]) => row(g, d)) } },

  /** The Build workshops window: `number` workshops of `good` in each of `regions`. Every Region is also judged alone (`alone`), for the map. */
  workshopPlan(client, ctx, { country, good, number = 1, regions = [] }) {
    const E = ctx.state.economy, T = E.lastTrade, d = ctx.ruleset.goods[good], more = workshopKey(ctx, 'workshop.yield'), each = workshopKey(ctx, 'workshop.runs'), cost = workshopKey(ctx, 'workshop.cost'), perBuilders = workshopKey(ctx, 'workshop.builders'), g = ctx.state.admin.governments[country]
    const zoneAt = hubs(ctx), { own } = pickRegions(ctx, country, []), eff = z => planEfficiency(ctx, ctx.state.world.provinces[ctx.state.economy.lastTrade?.zones?.[z]?.provinces[0]]?.owner)
    const zone = p => zoneAt[p] ?? zoneOf(ctx, p), handles = (p, n) => served(ctx, d, n, idleFor(ctx, p, good)), here = p => E.workshops?.[p]?.[good] ?? 0, P = ctx.state.world.provinces, W = ctx.derive.worldmap
    const sites = Object.fromEntries(own.map(r => { const ps = W.regionProvinces(r).filter(p => P[p].owner === country && P[p].population > 0), places = placeWorkshops(ctx, country, r, good, number), at = Object.keys(places)
      return [r, { region: r, places, zone: zone(at[0]), workers: sum(ps.map(p => labourAt(ctx, p, d.recipe.pool))), standing: sum(ps.map(here)), room: sum(ps.map(p => Math.floor(Math.max(0, idleFor(ctx, p, good) / d.recipe.labourPerRun / each - here(p))))), builders: Math.floor(buildersOf(ctx, r)) }] }))
    const roomNow = {}; for (const p of Object.keys(E.workshops ?? {})) if (here(p) > 0) roomNow[zone(p)] = (roomNow[zone(p)] ?? 0) + handles(p, here(p))
    /** What the new workshops of all Regions in `list` add together. */
    const effect = list => { const add = {}; for (const s of list) for (const [p, n] of Object.entries(s.places)) add[zone(p)] = (add[zone(p)] ?? 0) + handles(p, here(p) + n) - handles(p, here(p))
      let extra = 0, saved = 0; for (const [z, room] of Object.entries(add)) { const m = T?.making?.[z]?.[good]; if (!m) continue
        const a = outcome(m, d, roomNow[z] ?? 0, more, eff(z)), b = outcome(m, d, (roomNow[z] ?? 0) + room, more, eff(z)); extra += Math.max(0, b.made - a.made); saved += Math.max(0, a.runs - b.runs) }
      return { extra, saved } }
    const why = s => { const m = T?.making?.[s.zone]?.[good]; return !m ? 'nobody there needs more of it' : s.workers < 1 ? `no ${d.recipe.pool} workers` : m.held === null ? 'all that is needed is made already' : m.held === 'workers' ? 'too few workers' : `short of ${d.recipe.inputs[m.held].any.join(' or ')}` }
    const rows = Object.values(sites).map(s => ({ ...s, ...effect([s]), why: why(s), buildable: Math.floor(s.builders / perBuilders) })).sort((a, b) => b.extra - a.extra || b.saved - a.saved)
    const chosen = regions.map(r => sites[r]).filter(Boolean), all = effect(chosen), inputs = d.recipe.inputs.map(inp => ({ any: inp.any, saved: all.saved * inp.qty }))
    return { recorded: !!T?.making, good, pool: d.recipe.pool, more, each: each * d.recipe.outQty, unit: { cost, builders: perBuilders }, rows, extra: all.extra, saved: inputs, cost: cost * number * chosen.length, ledger: g.ledger ?? 0,
      lacking: chosen.filter(s => s.builders < number * perBuilders).map(s => s.region) } },
}
