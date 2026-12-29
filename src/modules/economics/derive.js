// economics/derive.js — pure readouts. Every number via ctx.T / ruleset.
import { cellsOfCountry, ownersMark } from '../worldmap/regions.js'
import { parseCellKey } from '../../kernel/ids.js'
const sum = a => a.reduce((s, x) => s + x, 0), clamp01 = x => Math.min(1, Math.max(0, x))
const W = ctx => ctx.derive.worldmap

export const poolLabour = (ctx, key, pool) => {                    // production side of the dual-claim split
  const c = ctx.state.polity.cells[key], law = ctx.scratch?.law?.get(key); if (law?.shut?.has(pool)) return 0      // a trade closed to them (laws.js)
  return Math.max(0, Math.max(0, (c.labour[pool] ?? 0) - (c.labourCommitted?.[pool] ?? 0)) * (1 - 0.5 * (c.defiance?.duty ?? 0)) + (ctx.scratch?.refocus?.[key]?.[pool] ?? 0)) }      // a strike idles half the withheld share; market re-focus (adapt.js) adds or removes effective effort this turn
/** Holds the lookup tables of `ctx._eco` (hubs, cell zones, cells by Region, zone edges, Nation shares) while `fn` runs. ONLY for passes that change no cells,
 *  provinces, owners or presence: the economy step, and read-only planning. */
export function steady(ctx, fn) {
  if (ctx._eco || !ctx.state?.polity) return fn()
  openSteady(ctx)
  try { return fn() } finally { ctx._eco = null } }
export const openSteady = ctx => { ctx._eco = { cells: ctx.state.polity.cells, zones: null, cellZones: new Map(), byRegion: null, edges: null, grants: null } }
/** Cell keys of one Region, in state order. Inside a steady pass (`ctx._eco`) the grouping is made once. */
export function regionCells(ctx, region) {
  const cells = ctx.state.polity.cells, E = ctx._eco
  if (!E || E.cells !== cells) return Object.keys(cells).filter(k => parseCellKey(k).region === region)
  if (!E.byRegion) { E.byRegion = new Map()
    for (const k of Object.keys(cells)) { const r = parseCellKey(k).region; let l = E.byRegion.get(r); if (!l) E.byRegion.set(r, l = []); l.push(k) } }
  return E.byRegion.get(region) ?? [] }
export const labourAt = (ctx, p, pool) => {
  const memo = ctx._eco?.labour                                     // set only while nothing that feeds it changes (extraction)
  if (!memo) return labourNow(ctx, p, pool)
  const k = `${p}|${pool}`; let v = memo.get(k); if (v === undefined) memo.set(k, v = labourNow(ctx, p, pool))
  return v }
const labourNow = (ctx, p, pool) => {
  const region = ctx.state.world.regionSnapshot.assignment[p]; if (!region) return 0
  return sum(regionCells(ctx, region).map(k => poolLabour(ctx, k, pool) * W(ctx).cellProvShare(k, p))) }
export function resourceYield(ctx, prov, good) {
  if (good === 'Timber') return ctx.T('yield.timberPerForest') * prov.forestation
  const t = ctx.ruleset.terrain[prov.terrain], favored = !(t?.coastalOnly ?? []).includes(good) || prov.waterSource === 'coastal'      // Arctic Fish: the favor counts only on the coast (kb World Map Resource Extraction)
  return ctx.T('yield.baseline') + (favored ? t?.favor?.[good] ?? 0 : 0) }
/** Every raw good's yield in every province (resourceYield x the province's own override), made once per economy step: {pools: pool -> [{g, base, y[province index]}], waste[province index], at: province -> index}. */
export function yieldTable(ctx) {
  if (ctx.scratch?.yields) return ctx.scratch.yields
  const provs = Object.values(ctx.state.world.provinces), pools = new Map(), at = new Map(Object.keys(ctx.state.world.provinces).map((p, i) => [p, i]))
  const waste = Uint8Array.from(provs, p => (p.habitability === 'Wasteland' ? 1 : 0)), timber = ctx.T('yield.timberPerForest'), plain = ctx.T('yield.baseline'), terrain = ctx.ruleset.terrain
  Object.entries(ctx.ruleset.goods).forEach(([g, d], i) => { if (d.tier !== 'raw') return
    const y = new Float64Array(provs.length), wooded = g === 'Timber', by = new Map()
    provs.forEach((prov, n) => { let own; if (wooded) own = timber * prov.forestation
      else { let t = by.get(prov.terrain); if (!t) { const def = terrain[prov.terrain]; by.set(prov.terrain, t = { rich: plain + (def?.favor?.[g] ?? 0), coastal: (def?.coastalOnly ?? []).includes(g) }) } own = t.coastal && prov.waterSource !== 'coastal' ? plain + 0 : t.rich }
      y[n] = own * (prov.resourceOverrides?.[g] ?? 1) })
    let l = pools.get(d.extractPool); if (!l) pools.set(d.extractPool, l = []); l.push({ g, i, base: d.baseValue, y }) })
  const out = { pools, waste, at }; if (ctx.scratch) ctx.scratch.yields = out
  return out }
const costs = new WeakMap()
/** What the inputs of one run of a recipe cost at base values, the cheapest alternative of each. */
export function inputCost(goods, def) { let c = costs.get(def); if (c === undefined) costs.set(def, c = sum(def.recipe.inputs.map(i => Math.min(...i.any.map(a => goods[a].baseValue)) * i.qty))); return c }
const byPool = new WeakMap()
/** The raw goods a pool extracts, listed once per goods table. */
function poolGoods(goods, pool) {
  let m = byPool.get(goods); if (!m) byPool.set(goods, m = new Map())
  let l = m.get(pool); if (!l) m.set(pool, l = Object.keys(goods).filter(g => goods[g].tier === 'raw' && goods[g].extractPool === pool))
  return l }
export function extract(ctx, p, good) {                           // pool labour is SPLIT across the goods that pool can extract here: labour follows value (yield x base value)^theta
  const prov = ctx.state.world.provinces[p]; if (prov.habitability === 'Wasteland') return 0           // Wasteland yields nothing
  const pool = ctx.ruleset.goods[good].extractPool, y = g => resourceYield(ctx, prov, g) * (prov.resourceOverrides?.[g] ?? 1)
  const weight = g => (y(g) * ctx.ruleset.goods[g].baseValue * (ctx.scratch?.signal?.(p, g) ?? 1)) ** ctx.T('prod.theta')   // labour follows LIVE value (base x scarcity), derived this turn
  const rivals = poolGoods(ctx.ruleset.goods, pool).filter(g => y(g) > 0)
  const tw = sum(rivals.map(weight)); if (!tw) return 0
  const L = labourAt(ctx, p, pool) * weight(good) / tw
  return ctx.T('prod.k') * y(good) * L ** ctx.T('prod.alpha') }

// ---- trade zones: derived, never stored (hub = hill-climb on pull = gravity x border openness)
const tie = p => { let h = 0; for (const ch of p) h = (h * 31 + ch.charCodeAt(0)) % 9973; return h / 9973 * 1e-6 }         // deterministic tie-break so hubs form on equal terrain
/** The provinces as numbers: ids in state order, their places, and each one's neighbours (places, in hex order). The map never changes shape, so it is kept with the grid's hexes, which every turn shares. */
const shapes = new WeakMap()
function shapeOf(ctx) {
  const w = ctx.state.world, kept = w.hexes && ctx.bump ? shapes.get(w.hexes) : null; if (kept) return kept
  const ids = Object.keys(w.provinces), at = new Map(ids.map((p, i) => [p, i])), x = { ids, at, nbrs: ids.map(p => W(ctx).neighbors(p).map(q => at.get(q))), ties: ids.map(tie) }
  if (w.hexes && ctx.bump) shapes.set(w.hexes, x)
  return x }
/** gravity = own pull (last output, or people, x trade infrastructure) plus half of the neighbours' (smoothed so hubs merge into zones of several provinces); worked out for every province at once and kept until reset at the end of step 3 */
function gravities(ctx, { ids, nbrs, ties }) {
  const c = (ctx._grav ??= {}), kept = (c['#pull'] ??= new Map()), P = ctx.state.world.provinces, hit = kept.get(P); if (hit) return hit
  const { lastOutput, tradeInfra } = ctx.state.economy, raw = ids.map(p => (lastOutput?.[p] ?? P[p].population) * (tradeInfra?.[p] ?? 0)), out = new Float64Array(ids.length)
  for (let i = 0; i < ids.length; i++) { let s = 0; for (const j of nbrs[i]) s += raw[j]; out[i] = raw[i] + 0.5 * s + ties[i] }
  kept.set(P, out); return out }
/** Whether two owners share one market (kb rev 5): a Country with itself; two Countries only where treaties make the border completely transparent (`diplomacy.openBorder`). Everything else is trade between zones. Unowned land or water never pulls across an owner boundary. Cached in the gravity cache, so it is reset with it. */
const openness = (ctx, a, b) => {
  if (a === b) return 1
  if (!a || !b) return 0
  const c = (ctx._grav ??= {}), k = a < b ? `#open|${a}|${b}` : `#open|${b}|${a}`
  if (c[k] === undefined) c[k] = ctx.derive.diplomacy?.openBorder?.(a, b) ? 1 : 0
  return c[k] }
/** What a Country charges on `good` passing from one of its Regions to another (the internal tariff), 0..1; `good` null = the mean over the ruleset goods. */
export function internalRate(ctx, country, good = null) {
  const e = ctx.state.economy, all = e?.internalTariffs?.[country] ?? 0, own = e?.internalGoodTariffs?.[country]; if (good !== null) return own?.[good] ?? all
  const goods = own ? Object.keys(ctx.ruleset.goods) : []; return goods.length ? sum(goods.map(g => own[g] ?? all)) / goods.length : all }
/** Every province's hub, and hub -> its provinces, worked out in one go. Kept with the gravity cache and good while that cache lives and no province has changed owner (the only other input that moves a hub). */
function zoneIndex(ctx) {
  const P = ctx.state.world.provinces, kept = ((ctx._grav ??= {})['#zones'] ??= new Map()), hit = kept.get(P)
  if (hit && ctx.epoch !== undefined && hit.epoch === ctx.epoch) return hit
  const owners = ownersMark(ctx); if (hit && hit.owners === owners) { hit.epoch = ctx.epoch; return hit }
  const shape = shapeOf(ctx), { ids, nbrs } = shape, pull = gravities(ctx, shape), n = ids.length, hub = new Int32Array(n).fill(-1)
  const names = [], num = new Map(), own = new Int32Array(n)                                    // owners as numbers, and how open each pair of them is (asked once)
  for (let i = 0; i < n; i++) { const o = P[ids[i]].owner ?? null; let k = num.get(o); if (k === undefined) { num.set(o, k = names.length); names.push(o) } own[i] = k }
  const floor = ctx.T('zone.openFloor'), gate = names.map(c => { const o = 1 - (c === null ? 0 : internalRate(ctx, c)); return o >= floor ? o : 0 }), regions = gate.some(o => o < 1) ? ids.map(p => ctx.state.world.regionSnapshot?.assignment?.[p]) : null      // an internal tariff weakens the pull across the Region borders of its Country
  const m = names.length, open = new Float64Array(m * m).fill(NaN), openTo = (a, b) => { const i = a * m + b; let v = open[i]; if (v !== v) v = open[i] = openness(ctx, names[a], names[b]); return v }
  for (let i = 0; i < n; i++) {                                         // hill-climb over ALL neighbours by pull = gravity x openness (ties by id); gravity strictly rises each step, so it terminates
    const path = []; let cur = i
    for (let step = 0; step < 64; step++) {
      if (hub[cur] >= 0) { cur = hub[cur]; break }
      path.push(cur)
      let best = -1, top = 0; const a = own[cur]
      for (const q of nbrs[cur]) { const v = pull[q] * openTo(a, own[q]) * (regions && own[q] === a && regions[q] !== regions[cur] ? gate[a] : 1); if (v > 0 && (v > top || (v === top && ids[q] < ids[best]))) { best = q; top = v } }
      if (best < 0 || top <= pull[cur]) break
      cur = best }
    for (const q of path) hub[q] = cur }                               // every province on the way up shares the hub
  const z = {}, hubs = new Map(), at = new Array(n); for (let i = 0; i < n; i++) { const h = hub[i], l = at[h] ??= (z[ids[h]] = []); l.push(ids[i]); hubs.set(ids[i], ids[h]) }
  const x = { epoch: ctx.epoch, owners, z, hubs }; kept.set(P, x)
  return x }
export function hubOf(ctx, p) {                                       // inside the economy step the index is found once (gravity, openness and owners hold still there)
  const E = ctx._eco, x = E && E.cells === ctx.state.polity.cells ? (E.zones ??= zoneIndex(ctx)) : zoneIndex(ctx)
  return x.hubs.get(p) }
export const zoneOf = (ctx, p) => hubOf(ctx, p)
export const zones = ctx => zoneIndex(ctx).z
export function cellZone(ctx, key) {
  const E = ctx._eco
  if (!E || E.cells !== ctx.state.polity.cells) return zoneOfCell(ctx, key)
  let z = E.cellZones.get(key); if (z === undefined) E.cellZones.set(key, z = zoneOfCell(ctx, key))
  return z }
function zoneOfCell(ctx, key) {                                       // ASSUME: zone of the Region's province with the cell Nation's largest presence
  const { nation, region } = parseCellKey(key), ps = W(ctx).regionProvinces(region)
  return zoneOf(ctx, ps.reduce((b, p) => W(ctx).presence(p, nation) > W(ctx).presence(b, nation) ? p : b, ps[0])) }
/** The cells that sell in a zone, as [key, cell] in state order: grouped once per zone index, and again when people or cells moved. */
export function cellsOfZone(ctx, zone) {
  const cells = ctx.state.polity.cells, x = zoneIndex(ctx)
  if (ctx.landEpoch === undefined) return Object.entries(cells).filter(([k]) => cellZone(ctx, k) === zone)
  if (!x.sellers || x.sellers.cells !== cells || x.sellers.at !== ctx.landEpoch) { const by = new Map(); x.sellers = { cells, at: ctx.landEpoch, by }
    for (const e of Object.entries(cells)) { const z = cellZone(ctx, e[0]), l = by.get(z); if (l) l.push(e); else by.set(z, [e]) } }
  return x.sellers.by.get(zone) ?? [] }
export const zoneEdges = ctx => { const E = ctx._eco; return E && E.cells === ctx.state.polity.cells ? (E.edges ??= edgesNow(ctx)) : edgesNow(ctx) }
const edgesNow = ctx => { const zs = zones(ctx), zi = {}, out = new Map()
  for (const [z, ps] of Object.entries(zs)) for (const p of ps) zi[p] = z
  for (const p of Object.keys(zi)) { const z = zi[p]; for (const q of W(ctx).neighbors(p)) { const o = zi[q]; if (!o || o === z) continue
    const k = z < o ? `${z}~${o}` : `${o}~${z}`; if (!out.has(k)) out.set(k, z < o ? [z, o] : [o, z]) } }
  return [...out.values()] }
/** The price difference goods must overcome to pass between two zones: less with trade infrastructure. */
export const friction = (ctx, a, b) => ctx.T('flow.friction') * (1 + (ctx.ruleset.tuning?.['flow.infraFriction']?.value ?? 1) * (1 - clamp01(Math.min(ctx.state.economy.tradeInfra[a] ?? 0, ctx.state.economy.tradeInfra[b] ?? 0) / 100)))
export const throughputCap = (ctx, a, b) => ctx.T('zone.capBase') * Math.min(ctx.state.economy.tradeInfra[a] ?? 0, ctx.state.economy.tradeInfra[b] ?? 0) / 100

// ---- scarcity / prices
export const scarcity = (ctx, S, D) => Math.min(ctx.T('scar.max'), Math.max(ctx.T('scar.min'), (D + ctx.T('scar.eps')) / (S + ctx.T('scar.eps')))) ** ctx.T('scar.elasticity')
/** What a record of `economy.lastMarket` weighs against each other: `supply` = stock and what the workshops used up, `demand` = people, armies and what the workshops asked for; `spare` = what could leave, `lack` = what is missing. */
export const balanceOf = m => { const supply = m.stock + (m.used ?? 0), demand = m.demand + (m.asked ?? 0); return { supply, demand, spare: Math.max(0, supply - demand), lack: Math.max(0, demand - supply) } }
/** `scarcity` with its numbers read once, for loops over many goods. */
export function scarcityOf(ctx) { const max = ctx.T('scar.max'), min = ctx.T('scar.min'), eps = ctx.T('scar.eps'), e = ctx.T('scar.elasticity'); return (S, D) => Math.min(max, Math.max(min, (D + eps) / (S + eps))) ** e }
export const priceLevel = ctx => { const e = ctx.state.economy.coinage; return ((e.supply / e.lastVolume) / e.ratio0) ** ctx.T('money.kappa') }

// ---- administrative envelope: linear sum over committed pool units (kb rev 2: no division by total units), each pool degraded by its own upkeep shortfall
const envelopeOf = (ctx, country, cells) => {
  const out = { control: 0, coordination: 0, observation: 0 }
  for (const c of cells) for (const [pool, units] of Object.entries(c.labourCommitted ?? {})) { const env = ctx.ruleset.pools[pool]?.envelope; if (!env) continue
    const f = 1 - (ctx.state.admin.governments[country]?.poolUnmet?.[pool] ?? 0)
    for (const ax of Object.keys(out)) out[ax] += units * (env[ax] ?? 0) * f }
  return out }
export function produceCCO(ctx, country) {
  return envelopeOf(ctx, country, cellsOfCountry(ctx, country).map(([, c]) => c)) }
/** The same envelope restricted to the pools staffed from ONE Region's cells (administration__kb: an assembly's debating capacity follows the Coordination produced by its Region); degraded by the owner's upkeep shortfall like the Country's.
 *  Σ over a Country's Regions = produceCCO(country). */
export function produceCCOByRegion(ctx, region) {
  return envelopeOf(ctx, W(ctx).regionOwner(region), Object.entries(ctx.state.polity.cells).filter(([key]) => parseCellKey(key).region === region).map(([, c]) => c)) }

// ---- contribution (supplies Fairness)
/** Share of a Country's cells that hold a live war (security) Question. */
export const warQuestionShare = (ctx, country) => { const keys = cellsOfCountry(ctx, country).map(([k]) => k)
  if (!keys.length) return 0
  const asking = new Set((      // all Countries' questions, read once: step 5 asks this while it raises the grievances cell by cell, so `claimsOf` would see some of them already raised
    ctx.derive.polity?.questions?.() ?? []).filter(q => q.need === 'security').map(q => q.cell))
  return keys.filter(k => asking.has(k)).length / keys.length }
/** Non-market contribution of the armed pools: committed military labour x how live the war Questions are. */
function militaryRelief(ctx, key, c) {
  const men = sum(Object.entries(c.labourCommitted ?? {}).filter(([p]) => ctx.ruleset.pools?.[p]?.combat).map(([, n]) => n))
  if (!(men > 0) || !ctx.derive.economics?.warQuestionShare) return 0
  return (ctx.ruleset.tuning?.['contrib.military']?.value ?? 1) * men * ctx.derive.economics.warQuestionShare(W(ctx).regionOwner(parseCellKey(key).region)) }
export const poolScarcity = (ctx, pool) => { const cells = Object.values(ctx.state.polity.cells), tot = sum(cells.map(c => sum(Object.values(c.labour)))) || 1
  const mine = sum(cells.map(c => c.labour[pool] ?? 0)) || 1; return (tot / mine) ** ctx.T('contrib.beta') }
export const contribution = (ctx, key) => { const c = ctx.state.polity.cells[key]; const main = Object.entries(c.labour).sort((a, b) => b[1] - a[1])[0]?.[0]
  return (c.salesValueBase ?? 0) * (main ? ctx.derive.economics.poolScarcity(main) : 1) + (c.reliefDelivered ?? 0) + ctx.T('teach.value') * (c.flow?.teaching ?? 0) + militaryRelief(ctx, key, c) }   // retraining counts as a FLOW (Economics §5)

export const economicsDerive = { poolScarcity, produceCCO, produceCCOByRegion, contribution, warQuestionShare, poolLabour, labourAt, extract, zoneOf, zones, cellZone, priceLevel }
