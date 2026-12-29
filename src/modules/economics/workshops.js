// economics/workshops.js — workshops the Government builds (economics__kb "Workshops", 2026-12-28): each serves one good and gets more of it out of the same inputs.
// Stored as `state.economy.workshops[province][good]` = number, absent until the first is built. Read by production (step.js) and by the forecast (client/workshopPlan.js).
import { parseCellKey } from '../../kernel/ids.js'
import * as D from './derive.js'
const sum = a => a.reduce((s, x) => s + x, 0), BUILDERS = 'Builders'
export const WORKSHOP_DEFAULTS = { 'workshop.runs': 100, 'workshop.yield': 0.25, 'workshop.cost': 40, 'workshop.builders': 10 }      // placeholders, all proposed
export const workshopKey = (ctx, k) => ctx.ruleset?.tuning?.[k]?.value ?? WORKSHOP_DEFAULTS[k]

/** The runs that must be started to end up with the output of `n` ordinary runs, when the first `room` of them give (1 + `more`) times as much. */
export const runsFor = (n, room, more) => (!(room > 0) ? n : n <= room * (1 + more) ? n / (1 + more) : n - more * room)
/** How many runs a turn `count` workshops can serve with `workers` people of the trade at hand. */
export const served = (ctx, def, count, workers) => Math.min(count * workshopKey(ctx, 'workshop.runs'), workers / def.recipe.labourPerRun)

/** The workshops of a turn by trade zone and good, or null when nobody has any. `labour.row(province, pool)` = {ks, w, all}, the workers there (step.js). */
export function openWorkshops(ctx, zoneOf, labour) {
  const all = Object.entries(ctx.state.economy.workshops ?? {}).flatMap(([p, gs]) => Object.entries(gs).filter(([, n]) => n > 0).map(([good, count]) => ({ p, good, count }))); if (!all.length) return null
  const by = new Map(); for (const x of all) { const z = zoneOf(x.p), k = `${z}|${x.good}`; if (!by.has(k)) by.set(k, []); by.get(k).push(x) }
  const taken = new Map()                                            // workers already standing in another workshop of the same province
  return {
    /** Room for runs in the workshops of `good` in zone `z`, of which at most `most` are wanted: [{p, runs}]. The workers it needs are kept for it. */
    room(z, good, def, most) {
      let left = most; const out = []
      for (const { p, count } of by.get(`${z}|${good}`) ?? []) { const k = `${p}|${def.recipe.pool}`, runs = Math.min(left, served(ctx, def, count, Math.max(0, labour.row(p, def.recipe.pool).all - (taken.get(k) ?? 0)))); if (!(runs > 0)) continue
        taken.set(k, (taken.get(k) ?? 0) + runs * def.recipe.labourPerRun); left -= runs; out.push({ p, runs }) }
      return out } } }

/** Free Builders of a Region. */
export const buildersOf = (ctx, region) => sum(D.regionCells(ctx, region).map(k => ctx.state.polity.cells[k]).map(c => Math.max(0, (c.labour?.[BUILDERS] ?? 0) - (c.labourCommitted?.[BUILDERS] ?? 0))))
/** People of the trade of `good` in a province who are not needed by its workshops for other goods. */
export function idleFor(ctx, p, good) { const G = ctx.ruleset.goods, { pool } = G[good].recipe
  const others = sum(Object.entries(ctx.state.economy.workshops?.[p] ?? {}).filter(([g]) => g !== good && G[g]?.recipe?.pool === pool).map(([g, n]) => n * workshopKey(ctx, 'workshop.runs') * G[g].recipe.labourPerRun))
  return Math.max(0, D.labourAt(ctx, p, pool) - others) }
const landOf = (ctx, country, region) => { const P = ctx.state.world.provinces; return ctx.derive.worldmap.regionProvinces(region).filter(p => P[p]?.owner === country && P[p].population > 0).sort() }
/** Where `number` new workshops of a Region would stand, province -> how many: each goes where most people of the trade are still without a workshop. */
export function placeWorkshops(ctx, country, region, good, number) {
  const def = ctx.ruleset.goods[good], each = workshopKey(ctx, 'workshop.runs') * def.recipe.labourPerRun, out = {}
  const free = landOf(ctx, country, region).map(p => ({ p, left: idleFor(ctx, p, good) - (ctx.state.economy.workshops?.[p]?.[good] ?? 0) * each })); if (!free.length) return out
  for (let i = 0; i < number; i++) { const at = free.reduce((b, x) => (x.left > b.left ? x : b)); at.left -= each; out[at.p] = (out[at.p] ?? 0) + 1 }
  return out }

export function registerWorkshopActions(reg) {
  const no = r => ({ ok: false, reasons: [r] })
  reg.register({ id: 'buildWorkshops', module: 'economics', class: 'event', gateDomain: () => null, defaultVisibility: 'public', costs: () => [],
    validate: (ctx, a) => { const g = a.actor?.kind === 'government' ? ctx.state.admin.governments[a.actor.country] : null, { good, number, regions } = a.params ?? {}
      if (!g) return no('a Government act'); if (!ctx.ruleset.goods[good]?.recipe) return no('no workshop makes this good')
      if (!Number.isInteger(number) || !(number > 0) || number > 1000) return no('the number must be a whole number from 1 to 1000')
      if (!Array.isArray(regions) || !regions.length || new Set(regions).size !== regions.length) return no('choose at least one Region')
      for (const r of regions) { if (!landOf(ctx, a.actor.country, r).length) return no(`${r} is not yours`)
        if (buildersOf(ctx, r) < number * workshopKey(ctx, 'workshop.builders')) return no(`not enough free Builders in ${r}`) }
      return (g.ledger ?? 0) >= number * regions.length * workshopKey(ctx, 'workshop.cost') ? { ok: true } : no('not enough in the Ledger') },
    apply: (ctx, a) => { const { country } = a.actor, { good, number, regions } = a.params; ctx.state.admin.governments[country].ledger -= number * regions.length * workshopKey(ctx, 'workshop.cost')
      for (const r of regions) for (const [p, n] of Object.entries(placeWorkshops(ctx, country, r, good, number))) { const at = ((ctx.state.economy.workshops ??= {})[p] ??= {}); at[good] = (at[good] ?? 0) + n } } }) }
