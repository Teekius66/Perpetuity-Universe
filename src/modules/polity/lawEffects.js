// polity/lawEffects.js — what nine Rights and Duties do besides Prestige (internal_politics__kb, Effects of Rights and Duties; designer, 2026-12-28).
// Only readouts and small sums: Economics, War and Mobility apply them. Every number is a placeholder with a default here; a tuning key of the same name replaces it.
// Silence keeps the ordinary state, so a Country without any of these laws plays as if this file did not exist.
import { parseCellKey } from '../../kernel/ids.js'
import { resolveEntry } from '../../kernel/scope.js'
import { once } from '../../kernel/still.js'
import { scopeCtx } from '../administration/module.js'
const sum = a => a.reduce((s, x) => s + x, 0), clamp01 = x => Math.min(1, Math.max(0, x))
export const LAW_DEFAULTS = {
  'law.marriage.control': 0.25, 'law.marriage.autonomy': 0.1, 'law.marriage.mobility': 0.5,                      // a ban: Control goes further, they are unhappier, fewer change Estate
  'law.immunity.control': 0.3, 'law.immunity.safety': 0.1, 'law.immunity.autonomy': 0.1, 'law.immunity.fear': 0.1,
  'law.oath.voluntary': 0.15, 'law.oath.grievance': 0.05,
  'law.corvee.grievance': 0.3, 'law.corvee.road': 4, 'law.corvee.depot': 0.02, 'law.corvee.fort': 200,            // road: levels a turn if the whole Region worked on roads; depot: capacity per worker; fort: work of workers x turns to restore one border
  'law.hosting.share': 0.3 }
export const lawKey = (ctx, k) => ctx.ruleset?.tuning?.[k]?.value ?? LAW_DEFAULTS[k]
const R = (ctx, key, id) => ctx.derive?.polity?.right?.(key, id)
/** The size (0..1) of a Duty of the cell. */
const sizeOf = (ctx, key, id) => clamp01(Number(ctx.derive?.polity?.duty?.(key, id, 0)) || 0)
/** What the Government really gets of a Duty: its size x its reach (Control) x what they do not withhold. */
export const dutyDelivered = (ctx, key, id) => { const v = sizeOf(ctx, key, id); return v > 0 ? v * ctx.derive.polity.compliance(key).involuntary * (1 - (ctx.state.polity.cells[key].defiance?.duty ?? 0)) : 0 }

// ---- Trades: the pools a law can open or close. Farming is always open and soldiers are the levy's matter.
const FARMING = 'Agriculture', MAGIC = 'Meteomancy/Theurgy', trades = new WeakMap()
export function skilledPools(ruleset) { const P = ruleset.pools; let l = trades.get(P); if (!l) trades.set(P, l = Object.keys(P).filter(p => p !== FARMING && (p === MAGIC || !P[p].combat))); return l }
/** The trades closed to a cell (a Set), or null when all are open. The Right is 'all' or the list of the trades that are open. */
export function closedPools(ctx, key) { const v = R(ctx, key, 'SkilledLabourPermissions')
  if (v === undefined || v === null || v === 'all' || v === true) return null
  const open = Array.isArray(v) ? v : [], shut = skilledPools(ctx.ruleset).filter(p => !open.includes(p)); return shut.length ? new Set(shut) : null }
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
/** The size (0..1) of a Right's value in a comparison of laws; `goods` = the list of a tariff law. */
export function rightSize(ruleset, id, value, goods) {
  if (Array.isArray(value)) return id === 'SkilledLabourPermissions' ? value.length / Math.max(1, skilledPools(ruleset).length) : value.length ? 1 : 0
  const n = typeof value === 'number' ? value : value ? 1 : 0
  return id === 'TariffExemption' && goods ? n * goods.length / Math.max(1, Object.keys(ruleset.goods).length) : n }
/** Why the lists of a law entry are wrong, or null. */
export function listFault(ruleset, e) {
  if (e.goods !== undefined && !(e.kind === 'rights' && e.id === 'TariffExemption' && Array.isArray(e.goods) && e.goods.length && e.goods.every(g => ruleset.goods?.[g]))) return 'goods belong to the freedom from tariffs and must be known goods, at least one'
  if (e.id === 'SkilledLabourPermissions' && Array.isArray(e.value) && !e.value.every(p => skilledPools(ruleset).includes(p))) return 'unknown skilled trade'
  return null }

// ---- Politics
/** How far one unit of Control goes on a cell: further where they may not marry freely. */
export const controlReach = (ctx, key) => (R(ctx, key, 'MarriageAutonomy') === false ? 1 / (1 - lawKey(ctx, 'law.marriage.control')) : 1)
/** The part of involuntary compliance that is left where the courts can not touch them. Taken from the result, not from the Control spent, so more Control can not make up for it. */
export const courtReach = (ctx, key) => (R(ctx, key, 'LegalImmunity') === true ? 1 - lawKey(ctx, 'law.immunity.control') : 1)
export const oathCompliance = (ctx, key) => lawKey(ctx, 'law.oath.voluntary') * sizeOf(ctx, key, 'LoyaltyOath')
export const oathGrievance = (ctx, key) => 1 + lawKey(ctx, 'law.oath.grievance') * sizeOf(ctx, key, 'LoyaltyOath')
export const mobilityEase = (ctx, key) => (R(ctx, key, 'MarriageAutonomy') === false ? lawKey(ctx, 'law.marriage.mobility') : 1)
/** The share of a Region's people whom the courts can not touch; every Region is counted in one pass. */
const immuneShare = (ctx, region) => once(ctx, 'law.immune', () => { const by = {}
  for (const [k, c] of Object.entries(ctx.state.polity.cells)) { const r = (by[parseCellKey(k).region] ??= [0, 0]); r[0] += c.population; if (R(ctx, k, 'LegalImmunity') === true) r[1] += c.population }
  return Object.fromEntries(Object.entries(by).map(([id, [all, out]]) => [id, all > 0 ? out / all : 0])) })[region] ?? 0
/** What these laws add to a cell's shortfall in one need: factors like those of `needFactors` (positive = worse), only where they are not 0. */
export function lawFactors(ctx, key, id) {
  const out = [], put = (name, value) => { if (value) out.push({ id: name, value }) }
  if (id === 'identity_autonomy') { if (R(ctx, key, 'LegalImmunity') === true) put('immunity', -lawKey(ctx, 'law.immunity.autonomy')); if (R(ctx, key, 'MarriageAutonomy') === false) put('marriage', lawKey(ctx, 'law.marriage.autonomy')) }
  if (id === 'security') { if (R(ctx, key, 'LegalImmunity') === true) put('courtSafety', -lawKey(ctx, 'law.immunity.safety')); else put('lawless', lawKey(ctx, 'law.immunity.fear') * immuneShare(ctx, parseCellKey(key).region)) }
  if (id === 'fairness') put('corvee', lawKey(ctx, 'law.corvee.grievance') * dutyDelivered(ctx, key, 'Corvee'))
  return out }
