// polity/standIn.js — holders of a local court make others in their Region fulfil their Duties (internal_politics__kb, Duties passed on; designer, 2026-12-28).
// A holder passes a Duty on to cells of its Region that hold no court, owe forced labour (Corvee) and carry the same Duty, up to Corvee x that Duty of what they have.
// Goods and men come on top of the others' own Duty, never above all they have; work comes out of the forced labour they owe the court anyway.
// The Government gets the same amount; only who gives it changes. Without a court, forced labour or a common Duty nothing here does anything.
import { parseCellKey } from '../../kernel/ids.js'
import { once } from '../../kernel/still.js'
import { regionCells } from '../economics/derive.js'
import { dutyDelivered, dutySize, dutyList, workPools, workersOf } from './lawEffects.js'
const sum = a => a.reduce((s, x) => s + x, 0)

/** Who can pass Duties on in a Region, and to whom: {lords: [cell key], serfs: Map(cell key -> size of its forced labour)}, or null. */
export function bonds(ctx, region) {
  const country = ctx.derive.worldmap?.regionOwner?.(region); if (!ctx.state.polity?.law?.[country]?.duties?.Corvee?.length || !ctx.derive.polity?.right) return null
  return once(ctx, `bonds:${region}`, () => { const keys = regionCells(ctx, region).filter(k => ctx.state.polity.cells[k].population > 0), lords = keys.filter(k => ctx.derive.polity.right(k, 'LocalJurisdiction') === true)
    const serfs = new Map(keys.filter(k => !lords.includes(k)).map(k => [k, dutySize(ctx, k, 'Corvee')]).filter(([, c]) => c > 0)); return lords.length && serfs.size ? { lords, serfs } : false }) || null }
/** Moves what the lords owe to the serfs, as far as these have room; everybody in proportion. `owed`, `room` = Map(cell key -> amount). Returns {kept: the part (0..1) the lords still give themselves, used: the part of the room that is taken, moved}. */
export function passOn(owed, room) {
  const due = sum([...owed.values()]), free = sum([...room.values()]), moved = Math.min(due, free); return moved > 0 ? { kept: 1 - moved / due, used: moved / free, moved } : { kept: 1, used: 0, moved: 0 } }
/** The same for a Duty taken as amounts per cell (goods, worth, blame). `owes(key)` = what a cell owes itself, `has(key)` = all it could give. Returns Map(cell key -> new amount) of the cells that change, or null. */
export function passAmounts(ctx, region, keys, owes, has) {
  const B = bonds(ctx, region); if (!B) return null
  const at = new Set(keys), owed = new Map(B.lords.filter(k => at.has(k)).map(k => [k, owes(k)]).filter(([, q]) => q > 0)); if (!owed.size) return null
  const room = new Map([...B.serfs].filter(([k]) => at.has(k)).map(([k, c]) => [k, Math.max(0, Math.min(c * owes(k), has(k) - owes(k)))]).filter(([, q]) => q > 0)), { kept, used, moved } = passOn(owed, room); if (!(moved > 0)) return null
  return new Map([...[...owed].map(([k, q]) => [k, q * kept]), ...[...room].map(([k, q]) => [k, owes(k) + q * used])]) }

// ---- Work: forced labour and road building
/** What is taken of a cell's work: {corvee: forced labour for itself or its court, works / lent: the part of its forced labour a lord uses for his own forced labour / his road building, pools: the pools forced labour names (null = all), road: its own road building}. */
const ownLoad = (ctx, k) => ({ corvee: dutyDelivered(ctx, k, 'Corvee'), works: 0, lent: 0, pools: dutyList(ctx, k, 'Corvee'), road: dutyDelivered(ctx, k, 'RoadWork') })
/** The shares of one pool's work: never more than all of it, forced labour first. */
export function taken(L, pool) {
  const named = !L.pools || L.pools.has(pool), corvee = named ? L.corvee : 0, works = named ? L.works : 0, lent = named ? L.lent : 0; return { corvee, works, lent, road: Math.min(L.road, Math.max(0, 1 - corvee - works - lent)) } }
/** The loads of all cells of a Region that owe forced labour or road building: Map(cell key -> load), after the lords have passed on theirs. The work a lord uses comes out of the forced labour his court would have, so nobody works more:
 *  the limit is forced labour x the Duty, and what the lord uses earns him nothing. */
export function regionLoads(ctx, region) {
  return once(ctx, `loads:${region}`, () => {
    const L = new Map(regionCells(ctx, region).map(k => [k, ownLoad(ctx, k)]).filter(([, l]) => l.corvee > 0 || l.road > 0)), B = L.size ? bonds(ctx, region) : null; if (!B) return L
    const pools = workPools(ctx.ruleset), men = (k, f) => sum(pools.map(p => workersOf(ctx, k, p) * f(taken(L.get(k), p)))), named = new Map([...L].map(([k, l]) => [k, sum(pools.filter(p => !l.pools || l.pools.has(p)).map(p => workersOf(ctx, k, p)))]))
    const lords = B.lords.filter(k => L.has(k)), serfs = [...B.serfs].filter(([k]) => L.has(k)), size = new Map(serfs.map(([k]) => [k, { Corvee: L.get(k).corvee, RoadWork: L.get(k).road }]))
    for (const [id, own, used] of [['Corvee', 'corvee', 'works'], ['RoadWork', 'road', 'lent']]) {
      const part = ([k, c]) => Math.min(c * size.get(k)[id], L.get(k).corvee), most = new Map(serfs.map(x => [x[0], part(x)]))
      const pass = passOn(new Map(lords.map(k => [k, men(k, t => t[own])])), new Map(serfs.map(([k]) => [k, named.get(k) * most.get(k)]))); if (!(pass.moved > 0)) continue
      for (const k of lords) L.get(k)[own] *= pass.kept
      for (const [k] of serfs) { const q = most.get(k) * pass.used; L.get(k)[used] = q; L.get(k).corvee -= q } }
    return L }) }
/** The part of a cell's work that forced labour and road building take, by Duty (0..1 of all its free workers). */
export function workTaken(ctx, key) {
  const none = { Corvee: 0, RoadWork: 0 }; if (!(dutySize(ctx, key, 'Corvee') > 0) && !(dutySize(ctx, key, 'RoadWork') > 0)) return none
  // only holders of a court work less than they owe: what the others do in their place is part of their own forced labour
  const l = ctx.derive.polity.right(key, 'LocalJurisdiction') === true ? regionLoads(ctx, parseCellKey(key).region).get(key) : ownLoad(ctx, key); if (l && !l.pools && !(l.road > 0)) return { ...none, Corvee: l.corvee + l.works + l.lent }
  const pools = workPools(ctx.ruleset), all = sum(pools.map(p => workersOf(ctx, key, p))); if (!l || !(all > 0)) return none
  const part = f => sum(pools.map(p => workersOf(ctx, key, p) * f(taken(l, p)))) / all; return { Corvee: part(t => t.corvee + t.works + t.lent), RoadWork: part(t => t.road) } }
