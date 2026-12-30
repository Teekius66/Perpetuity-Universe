// polity/lawEffects.js — what nine Rights and Duties do besides Prestige (internal_politics__kb, Effects of Rights and Duties; designer, 2026-12-28).
// Only readouts and small sums: Economics, War and Mobility apply them. Every number is a placeholder with a default here; a tuning key of the same name replaces it.
// Silence keeps the ordinary state, so a Country without any of these laws plays as if this file did not exist.
import { parseCellKey } from '../../kernel/ids.js'
import { covers, resolveEntry } from '../../kernel/scope.js'
import { once } from '../../kernel/still.js'
import { workTaken } from './standIn.js'
import { scopeCtx } from '../administration/module.js'
const sum = a => a.reduce((s, x) => s + x, 0), clamp01 = x => Math.min(1, Math.max(0, x))
export const LAW_DEFAULTS = {
  'law.marriage.control': 0.25, 'law.marriage.autonomy': 0.1, 'law.marriage.mobility': 0.5,                      // a ban: Control goes further, they are unhappier, fewer change Estate
  'law.immunity.control': 0.3, 'law.immunity.safety': 0.1, 'law.immunity.autonomy': 0.1, 'law.immunity.fear': 0.1,
  'law.oath.voluntary': 0.15, 'law.oath.grievance': 0.05,
  'law.corvee.grievance': 0.3, 'law.corvee.road': 4, 'law.corvee.depot': 0.02, 'law.corvee.fort': 200,            // road: levels a turn if the whole Region worked on roads; depot: capacity per worker; fort: work of workers x turns to restore one border
  'law.hosting.share': 0.3,
  'law.levy.fear': 0, 'law.hosting.fear': 0, 'law.trades.ambition': 0 }                                            // 0 = no effect; a scenario may switch these on: how much a full Levy, full housing of troops, all skilled trades closed add to a shortfall
export const lawKey = (ctx, k) => ctx.ruleset?.tuning?.[k]?.value ?? LAW_DEFAULTS[k]
const R = (ctx, key, id) => ctx.derive?.polity?.right?.(key, id)
/** The size (0..1) of a Duty of the cell. */
export const dutySize = (ctx, key, id) => clamp01(Number(ctx.derive?.polity?.duty?.(key, id, 0)) || 0)
/** What the Government really gets of a Duty: its size x its reach (Control) x what they do not withhold. */
export const dutyDelivered = (ctx, key, id) => { const v = dutySize(ctx, key, id); return v > 0 ? v * ctx.derive.polity.compliance(key).involuntary * (1 - (ctx.state.polity.cells[key].defiance?.duty ?? 0)) : 0 }

// ---- Trades: the pools a law can open or close. Farming is always open and soldiers are the levy's matter.
const FARMING = 'Agriculture', MAGIC = 'Meteomancy/Theurgy', trades = new WeakMap()
export function skilledPools(ruleset) { const P = ruleset.pools; let l = trades.get(P); if (!l) trades.set(P, l = Object.keys(P).filter(p => p !== FARMING && (p === MAGIC || !P[p].combat))); return l }
/** The trades closed to a cell (a Set), or null when all are open. The Right is 'all' or the list of the trades that are open. */
export function closedPools(ctx, key) { const v = R(ctx, key, 'SkilledLabourPermissions')
  if (v === undefined || v === null || v === 'all' || v === true) return null
  const open = Array.isArray(v) ? v : [], shut = skilledPools(ctx.ruleset).filter(p => !open.includes(p)); return shut.length ? new Set(shut) : null }
/** The pools forced labour can be asked from: farming and the trades. Soldiers are the levy's matter. */
export const workPools = ruleset => [FARMING, ...skilledPools(ruleset)]
/** The pool that makes a good. */
export const poolOfGood = def => (def?.tier === 'raw' ? def.extractPool : def?.recipe?.pool)
/** The goods skilled work for the state can be asked in: what the skilled trades make. */
const skilledGoodsOf = new WeakMap()
export function skilledGoods(ruleset) { const G = ruleset.goods; let l = skilledGoodsOf.get(G); if (!l) { const T = new Set(skilledPools(ruleset)); skilledGoodsOf.set(G, l = Object.keys(G).filter(g => T.has(poolOfGood(G[g])))) } return l }
/** What a Duty of the cell names: `goods` of the skilled work for the state and of the requisition, `pools` of the forced labour. A Set, or null when the law names nothing and all of them count. */
export function dutyList(ctx, key, id) {
  if (id === 'Requisition') { const country = ctx.derive.worldmap.regionOwner(parseCellKey(key).region), l = requisitionShares(ctx.state.polity.law?.[country]?.duties?.Requisition, key, scopeCtx(ctx, country)); return l?.goods ? new Set(l.goods) : null }
  const field = DUTY_LISTS[id], list = ctx.state.polity.law?.[ctx.derive.worldmap.regionOwner(parseCellKey(key).region)]?.duties?.[id]; if (!list?.some(e => e[field])) return null
  const l = resolveEntry(list, key, scopeCtx(ctx, ctx.derive.worldmap.regionOwner(parseCellKey(key).region)))?.[field]; return l ? new Set(l) : null }
export const DUTY_LISTS = { SkilledLabourDuty: 'goods', Requisition: 'goods', Corvee: 'pools' }
/** The tax rates of a cell, {market, wealth}: each rate from the most specific law that names it, as a tax law may set one and leave the other as it is (designer 2026-12-29). undefined when no law covers the cell. */
export function taxRates(entries, key, sc) {
  const rate = x => resolveEntry(entries.filter(e => e.value?.[x] !== undefined), key, sc)?.value[x], market = rate('market'), wealth = rate('wealth')
  return market === undefined && wealth === undefined ? undefined : { market: market ?? 0, wealth: wealth ?? 0 } }
/** Requisitions add up (designer, 2026-12-28): the shares of every law that covers the cell are summed for each good, up to all of it. Returns null when none covers it, else
 *  {of(good): share taken, base: the share of every good, size: the largest share of any good, goods: the goods taken (null = all)}. */
export function requisitionShares(entries, key, sc) {
  let hit = false, all = 0; const by = {}
  for (const e of entries ?? []) { if (!covers(e.scope ?? { kind: 'empire' }, key, sc)) continue
    hit = true; const v = Math.max(0, Number(e.value) || 0); if (!e.goods) all += v; else if (v > 0) for (const g of e.goods) by[g] = (by[g] ?? 0) + v }
  return hit ? { of: g => clamp01(all + (by[g] ?? 0)), base: clamp01(all), size: clamp01(all + Math.max(0, ...Object.values(by))), goods: all > 0 ? null : Object.keys(by), named: Object.keys(by) } : null }
/** The part (0..1, by worth) of its goods a cell must hand over under these requisitions. */
export function requisitionWorth(ctx, key, entries, sc) { const s = requisitionShares(entries, key, sc); return s ? clamp01(s.base + sum(s.named.map(g => (s.of(g) - s.base) * goodsWorth(ctx, key, [g])))) : 0 }
/** The worth (0..1 of what the cell sells) of the goods a Requisition names; null = all goods. By last turn's production; before the first turn every good counts the same. */
export function goodsWorth(ctx, key, goods) {
  if (!goods) return 1
  const made = Object.entries(ctx.state.economy?.lastTrade?.cells?.[key] ?? {}).map(([g, q]) => [g, q * (ctx.ruleset.goods[g]?.baseValue ?? 0)]), all = sum(made.map(x => x[1]))
  return all > 0 ? sum(made.filter(([g]) => goods.includes(g)).map(x => x[1])) / all : goods.length / Math.max(1, Object.keys(ctx.ruleset.goods).length) }
/** Free workers of a cell in the pools `pools` (null = every pool forced labour can be asked from). */
export const freeWorkers = (ctx, key, pools = null) => sum(workPools(ctx.ruleset).filter(p => !pools || pools.has(p)).map(p => workersOf(ctx, key, p)))
export const workersOf = (ctx, key, pool) => { const c = ctx.state.polity.cells[key]; return Math.max(0, (c.labour?.[pool] ?? 0) - (c.labourCommitted?.[pool] ?? 0)) }

/** A labour target without the closed trades: their part goes to the open ones in proportion. */
export function openTarget(target, shut) {
  const pools = Object.keys(target), lost = sum(pools.filter(p => shut.has(p)).map(p => target[p])), rest = sum(pools.filter(p => !shut.has(p)).map(p => target[p])); if (!(rest > 0)) return target
  return Object.fromEntries(pools.map(p => [p, shut.has(p) ? 0 : target[p] * (rest + lost) / rest])) }

// ---- Tariffs
/** The goods a cell pays no State tariff on: null = none, 'all', or a Set. */
export function freedGoods(ctx, key) {
  if (R(ctx, key, 'TariffExemption') !== true) return null
  const country = ctx.derive.worldmap.regionOwner(parseCellKey(key).region), goods = resolveEntry(ctx.state.polity.law?.[country]?.rights?.TariffExemption ?? [], key, scopeCtx(ctx, country))?.goods
  return goods ? new Set(goods) : 'all' }
export const isFreed = (freed, good) => freed === 'all' || (freed?.has(good) ?? false)
/** The size (0..1) of a Right's value in a comparison of laws; `goods` = the list a law names (goods, or the pools of forced labour). */
export function rightSize(ruleset, id, value, goods) {
  if (Array.isArray(value)) return id === 'SkilledLabourPermissions' ? value.length / Math.max(1, skilledPools(ruleset).length) : value.length ? 1 : 0
  const n = typeof value === 'number' ? value : value ? 1 : 0
  const all = !goods ? null : id === 'TariffExemption' || id === 'Requisition' ? Object.keys(ruleset.goods) : id === 'SkilledLabourDuty' ? skilledGoods(ruleset) : id === 'Corvee' ? workPools(ruleset) : null
  return all ? n * goods.length / Math.max(1, all.length) : n }
/** Why the lists of a law entry are wrong, or null. */
export function listFault(ruleset, e) {
  const names = (l, all) => Array.isArray(l) && l.length > 0 && l.every(x => all.includes(x))
  if (e.goods !== undefined && !(((e.kind === 'rights' && e.id === 'TariffExemption') || (e.kind === 'duties' && e.id === 'Requisition')) && names(e.goods, Object.keys(ruleset.goods ?? {}))) && !(e.kind === 'duties' && e.id === 'SkilledLabourDuty' && names(e.goods, skilledGoods(ruleset)))) return 'goods belong to the freedom from tariffs, to requisition or to skilled work for the state, and must be known goods, at least one'
  if (e.pools !== undefined && !(e.kind === 'duties' && e.id === 'Corvee' && names(e.pools, workPools(ruleset)))) return 'pools belong to forced labour and must be known pools of work, at least one'
  if (e.suzerain !== undefined && !(e.kind === 'duties' && e.id === 'Corvee' && (e.suzerain === null || typeof e.suzerain === 'string' || (Array.isArray(e.suzerain) && e.suzerain.length > 0 && e.suzerain.every(x => typeof x === 'string'))))) return 'suzerains belong to forced labour and are estates, the state or nobody'
  if (e.id === 'SkilledLabourPermissions' && Array.isArray(e.value) && !e.value.every(p => skilledPools(ruleset).includes(p))) return 'unknown skilled trade'
  return null }

// ---- Politics
/** How far one unit of Control goes on a cell: further where they may not marry freely. */
export const controlReach = (ctx, key) => (R(ctx, key, 'MarriageAutonomy') === false ? 1 / (1 - lawKey(ctx, 'law.marriage.control')) : 1)
/** The part of involuntary compliance that is left where the courts can not touch them. Taken from the result, not from the Control spent, so more Control can not make up for it. */
export const courtReach = (ctx, key) => (R(ctx, key, 'LegalImmunity') === true ? 1 - lawKey(ctx, 'law.immunity.control') : 1)
export const oathCompliance = (ctx, key) => lawKey(ctx, 'law.oath.voluntary') * dutySize(ctx, key, 'LoyaltyOath')
export const oathGrievance = (ctx, key) => 1 + lawKey(ctx, 'law.oath.grievance') * dutySize(ctx, key, 'LoyaltyOath')
export const mobilityEase = (ctx, key) => (R(ctx, key, 'MarriageAutonomy') === false ? lawKey(ctx, 'law.marriage.mobility') : 1)
/** The share of a Region's people whom the courts can not touch; every Region is counted in one pass. */
const immuneShare = (ctx, region) => once(ctx, 'law.immune', () => { const by = {}
  for (const [k, c] of Object.entries(ctx.state.polity.cells)) { const r = (by[parseCellKey(k).region] ??= [0, 0]); r[0] += c.population; if (R(ctx, k, 'LegalImmunity') === true) r[1] += c.population }
  return Object.fromEntries(Object.entries(by).map(([id, [all, out]]) => [id, all > 0 ? out / all : 0])) })[region] ?? 0
/** The share (0..1) of the skilled trades that are closed to the cell. */
const closedTrades = (ctx, key) => { const open = R(ctx, key, 'SkilledLabourPermissions'), all = skilledPools(ctx.ruleset)
  return open === false ? 1 : Array.isArray(open) ? 1 - all.filter(p => open.includes(p)).length / Math.max(1, all.length) : 0 }
/** What these laws add to a cell's shortfall in one need: factors like those of `needFactors` (positive = worse), only where they are not 0. */
export function lawFactors(ctx, key, id) {
  const out = [], put = (name, value) => { if (value) out.push({ id: name, value }) }
  if (id === 'identity_autonomy') { if (R(ctx, key, 'LegalImmunity') === true) put('immunity', -lawKey(ctx, 'law.immunity.autonomy')); if (R(ctx, key, 'MarriageAutonomy') === false) put('marriage', lawKey(ctx, 'law.marriage.autonomy')) }
  if (id === 'security') { if (R(ctx, key, 'LegalImmunity') === true) put('courtSafety', -lawKey(ctx, 'law.immunity.safety')); else put('lawless', lawKey(ctx, 'law.immunity.fear') * immuneShare(ctx, parseCellKey(key).region))
    put('levy', lawKey(ctx, 'law.levy.fear') * dutySize(ctx, key, 'Levy')); put('quartering', lawKey(ctx, 'law.hosting.fear') * dutySize(ctx, key, 'Hospitality')) }
  if (id === 'excellence' && lawKey(ctx, 'law.trades.ambition')) put('closedTrades', lawKey(ctx, 'law.trades.ambition') * closedTrades(ctx, key))
  if (id === 'fairness') { const t = workTaken(ctx, key); put('corvee', lawKey(ctx, 'law.corvee.grievance') * t.Corvee); put('roadwork', lawKey(ctx, 'law.corvee.grievance') * t.RoadWork) }
  return out }
