// client/lawBook.js — what the law window reads (ui__kb, Laws): the numbers beside each Right and Duty, the facts of the laws on borders, estates and nations, the check of a bunch of laws, and their consequences next turn.
// Derived only: the consequences come from the real turn engine, played once with the laws and once without them.
import { parseCellKey } from '../kernel/ids.js'
import { estateParts, resolveEntry } from '../kernel/scope.js'
import { scopeCtx } from '../modules/administration/module.js'
import { lawSubject } from '../modules/administration/assembly.js'
import { SEAT, claimsAssembly, hasAssembly, lawSize, seatBinding, seatDomains } from '../modules/polity/say.js'
import { STATE, lordShares, lordsOf, serfsOf, standingSuzerain, suzerainsOf } from '../modules/polity/standIn.js'
import { netPosition } from '../modules/polity/demotion.js'
import { convergenceCandidates } from '../modules/polity/convergence.js'
import { retinueScalar } from '../modules/war/internal.js'
import { fieldablePools } from '../modules/war/pools.js'
import { planKey, postureOf } from '../modules/economics/planning.js'
import { titularOf } from '../modules/nations/core.js'
import { policyOf, TKp } from '../modules/nations/policy.js'
import { PackageForecast } from './packageForecast.js'
import { borderFacts } from './measureFacts.js'
import { skilledPools, skilledGoods, workPools, poolOfGood, dutyList, requisitionShares, freeWorkers, closedPools, freedGoods, isFreed, lawKey } from '../modules/polity/lawEffects.js'

const sum = a => a.reduce((s, x) => s + x, 0), size = v => (Array.isArray(v) ? (v.length ? 1 : 0) : v && typeof v === 'object' ? 1 : lawSize(v))
const cellsOf = ctx => ctx.state.polity.cells, people = (ctx, keys) => sum(keys.map(k => cellsOf(ctx)[k].population))
const mean = (ctx, keys, f) => { const n = people(ctx, keys); return n > 0 ? sum(keys.map(k => f(k) * cellsOf(ctx)[k].population)) / n : 0 }
/** The living cells of a Country. */
export const ownCells = (ctx, country) => Object.keys(cellsOf(ctx)).filter(k => cellsOf(ctx)[k].population > 0 && ctx.derive.worldmap.regionOwner(parseCellKey(k).region) === country)
const trained = (ctx, k) => { const c = cellsOf(ctx)[k]; return sum(fieldablePools(ctx).map(p => Math.max(0, (c.labour?.[p] ?? 0) - (c.labourCommitted?.[p] ?? 0)))) }

/** What the nine laws of `polity/lawEffects.js` mean for the chosen cells: how willing and how firmly held they are, what their Duties took last turn, the tariffs they paid, their skilled workers by trade, and the lists of the laws they live under. */
function lawFacts(ctx, country, keys, all, scope) {
  const P = ctx.derive.polity, C = cellsOf(ctx), E = ctx.state.economy, took = { state: 0, court: 0, works: 0, unpaid: 0, host: 0 }, pools = skilledPools(ctx.ruleset), goods = Object.keys(ctx.ruleset.goods), mine = new Set(keys), regions = new Set(keys.map(k => parseCellKey(k).region))
  for (const k of keys) for (const [x, v] of Object.entries(E.lastTrade?.duty?.[k] ?? {})) took[x] += v
  const shut = keys.map(k => closedPools(ctx, k)), free = keys.map(k => freedGoods(ctx, k)).filter(Boolean)
  const outOf = (k, ok) => sum(Object.entries(E.lastTrade?.cells?.[k] ?? {}).map(([g, q]) => { const d = ctx.ruleset.goods[g]; return d && ok(g, poolOfGood(d)) ? q * d.baseValue : 0 })), listed = id => { const ks = keys.filter(k => P.duty(k, id, 0) > 0).map(k => dutyList(ctx, k, id)); return x => ks.length > 0 && ks.every(l => !l || l.has(x)) }
  const zones = new Set(keys.map(k => E.lastTrade?.home?.[k])), inZones = (what, id) => sum([...zones].map(z => sum(Object.values(E.lastTrade[what]?.[z] ?? {}).map(r => r[id] ?? 0)))), unused = id => Math.max(0, inZones('supply', id) - inZones('used', id))      // what the workshops leave of a good: more can not be taken
  const reach = k => P.compliance(k).involuntary * (1 - (C[k].defiance?.duty ?? 0))
  return { willing: mean(ctx, keys, k => P.compliance(k).voluntary), firm: mean(ctx, keys, k => P.compliance(k).involuntary), took, tariffs: E.lastIncome ? sum(keys.map(k => Math.max(0, -(E.lastIncome[k]?.flows?.tariffs ?? 0)))) : null,
    sales: E.lastTrade ? sum(keys.map(k => outOf(k, () => true))) : null,
    stateGoods: (on => skilledGoods(ctx.ruleset).map(id => ({ id, worth: E.lastTrade ? sum(keys.map(k => outOf(k, g => g === id) * reach(k))) : null, on: on(id) })))(listed('SkilledLabourDuty')),
    takenGoods: ((own, rest) => goods.map(id => ({ id, share: rest.size ? mean(ctx, keys, k => rest.get(k)?.of(id) ?? 0) : 0, other: E.lastTrade ? sum(keys.map(k => (rest.get(k)?.of(id) ?? 0) * (E.lastTrade.cells?.[k]?.[id] ?? 0) * reach(k))) : null, made: E.lastTrade ? sum(keys.map(k => (E.lastTrade.cells?.[k]?.[id] ?? 0) * reach(k))) : null, left: E.lastTrade ? unused(id) : null, price: ctx.ruleset.goods[id].baseValue ?? 1, held: ctx.state.admin.governments[country]?.inventory?.[id] ?? 0, mine: shareOf(own, id) })))(...requisitionsOf(ctx, country, keys, scope)),
    labourPools: (on => workPools(ctx.ruleset).map(id => ({ id, workers: sum(keys.map(k => freeWorkers(ctx, k, new Set([id])) * reach(k))), worth: E.lastTrade ? sum(keys.map(k => outOf(k, (g, pool) => pool === id) * reach(k))) : null, on: on(id) })))(listed('Corvee')),
    lawKeys: Object.fromEntries(['law.immunity.control', 'law.marriage.control', 'law.marriage.mobility', 'law.oath.voluntary', 'law.oath.grievance', 'law.hosting.share'].map(k => [k, lawKey(ctx, k)])),
    suzerain: standingSuzerain(ctx, country, scope), pairs: Object.fromEntries([...new Set(ownCells(ctx, country).flatMap(k => estateParts(parseCellKey(k).estate)))].sort().map(e => { const lords = keys.map(k => lordsOf(ctx, k, e)); return [e, { lords: people(ctx, [...new Set(lords.flat())]), served: people(ctx, keys.filter((k, i) => lords[i].length)) }] })),
    /** Who gets which part of what these people do under Corvee when the law names `named`: {estate | 'state': 0..1}, by the political Weight in each Region, averaged over the people. */
    split: named => { const all = people(ctx, keys) || 1, out = {}, add = (id, x, k) => { if (x > 0) out[id] = (out[id] ?? 0) + x * C[k].population / all }; for (const k of keys) { const s = lordShares(ctx, k, named); for (const p of s.parts) add(p.estate, p.share, k); add(STATE, s.state, k) } return out },
    suzerains: people(ctx, keys.filter(k => serfsOf(ctx, k).length)), serfs: people(ctx, keys.filter(k => suzerainsOf(ctx, k).length && !serfsOf(ctx, k).length)),
    neighbours: people(ctx, Object.keys(C).filter(k => !mine.has(k) && regions.has(parseCellKey(k).region))),
    trades: pools.map(id => ({ id, workers: sum(keys.map(k => C[k].labour?.[id] ?? 0)), open: keys.length > 0 && shut.every(s => !s?.has(id)) })), tariffGoods: goods.map(id => ({ id, free: free.length > 0 && free.every(f => isFreed(f, id)) })) } }

/** The requisitions that stand for exactly `scope`, and what all the others add up to for each of the cells (Map cell -> shares): a new law for `scope` replaces the first and adds to the second. */
function requisitionsOf(ctx, country, keys, scope) {
  const at = JSON.stringify(scope), list = ctx.state.polity.law[country]?.duties?.Requisition ?? [], isOwn = e => JSON.stringify(e.scope) === at, others = list.filter(e => !isOwn(e)), sc = scopeCtx(ctx, country)
  return [list.filter(e => isOwn(e) && e.value > 0), new Map(others.length ? keys.map(k => [k, requisitionShares(others, k, sc)]).filter(([, s]) => s) : [])] }
/** What `entries` of one scope take of a good together, at most all of it. */
const shareOf = (entries, good) => Math.min(1, sum(entries.filter(e => !e.goods || e.goods.includes(good)).map(e => e.value)))
/** The share of each good that the requisition for exactly `scope` takes: {good: 0..1}. */
export function ownRequisition(client, { country, scope }) { const ctx = client.viewCtx(), [own] = requisitionsOf(ctx, country, [], scope); return Object.fromEntries(Object.keys(ctx.ruleset.goods).map(g => [g, shareOf(own, g)])) }
/** The chosen cells as the Rights and Duties are weighed against them. `entries[id]` = {weight, now: the average size, held: people who have it,
 *  reach: the share of them a law for `scope` would hold for (the others have a narrower law of their own), reachNow: the part of `now` that is theirs, own: whether `scope` has a law on it, values: the different values held, domains (council seats): what those seated may speak on, bound: people whose seat makes decisions obligatory}. */
export function entryFacts(client, { country, kind, keys, scope = { kind: 'empire' } }) {
  const ctx = client.viewCtx(), P = ctx.derive.polity, all = people(ctx, keys), E = ctx.state.economy, mine = new Set(keys), zones = new Set(keys.map(k => ctx.derive.economics.cellZone(k)))
  const debt = keys.filter(k => netPosition(ctx, k) < 0), read = (k, id) => (kind === 'rights' ? P.right(k, id) : P.duty(k, id, 0))
  const sc = scopeCtx(ctx, country), at = JSON.stringify(scope), law = id => ctx.state.polity.law[country]?.[kind]?.[id] ?? [], reached = id => { const mark = {}, list = [...law(id).filter(e => JSON.stringify(e.scope) !== at), { scope, value: mark, declaredTurn: ctx.state.meta.turn, seq: Infinity }]; return id === 'Requisition' ? keys : keys.filter(k => resolveEntry(list, k, sc)?.value === mark) }      // requisitions add up: a new one holds for everybody it covers
  /** A law on a Veto also holds for those who have a stronger one by a narrower law (`capVetoes`): {size: {reach, reachNow}} for none, weak and strong. */
  const vetoReach = (id, open) => Object.fromEntries([0, 0.5, 1].map(v => { const ks = keys.filter(k => open.has(k) || size(read(k, id)) > v); return [v, { reach: all > 0 ? people(ctx, ks) / all : 0, reachNow: all > 0 ? sum(ks.map(k => size(read(k, id)) * cellsOf(ctx)[k].population)) / all : 0 }] }))
  return { people: all, groups: keys.length, prestige: mean(ctx, keys, k => P.prestige(k)), trained: sum(keys.map(k => trained(ctx, k))), retinue: sum(keys.map(k => trained(ctx, k) * retinueScalar(ctx, k))),
    called: sum(keys.map(k => trained(ctx, k) * P.compliance(k).involuntary * (1 - (cellsOf(ctx)[k].defiance?.duty ?? 0)))), indebted: { groups: debt.length, people: people(ctx, debt) },
    lent: sum((E.obligations ?? []).filter(o => mine.has(o.creditor)).map(o => o.principal)), bought: E.lastIncome ? sum(keys.map(k => Math.abs(E.lastIncome[k]?.purchases ?? 0))) : null,
    tolls: sum(Object.entries(E.lastTrade?.levies ?? {}).filter(([z]) => zones.has(z)).flatMap(([, l]) => Object.entries(l.to ?? {}).filter(([k]) => mine.has(k)).map(([, x]) => x))), rich: keys.filter(k => cellsOf(ctx)[k].wealth > cellsOf(ctx)[k].population * ctx.T('infra.richPerCap')).length, mobilityShare: ctx.T('mob.eligibleShare'), ...lawFacts(ctx, country, keys, all, scope),
    entries: Object.fromEntries(Object.entries(ctx.ruleset[kind] ?? {}).map(([id, def]) => [id, { weight: def.prestigeWeight ?? 0, now: mean(ctx, keys, k => size(read(k, id))), held: sum(keys.filter(k => size(read(k, id)) > 0).map(k => cellsOf(ctx)[k].population)),
      ...(ks => ({ reach: all > 0 ? people(ctx, ks) / all : 0, reachNow: all > 0 ? sum(ks.map(k => size(read(k, id)) * cellsOf(ctx)[k].population)) / all : 0, ...(id.startsWith('Veto.') ? { reachFor: vetoReach(id, new Set(ks)) } : {}) }))(reached(id)), ...(Object.values(SEAT).includes(id) ? { domains: [...new Set(keys.flatMap(k => seatDomains(ctx, k, id === SEAT.region ? 'region' : 'empire') ?? []))], bound: people(ctx, keys.filter(k => seatBinding(ctx, k, id === SEAT.region ? 'region' : 'empire'))) } : {}), values: [...new Set(keys.map(k => String(read(k, id))))], own: law(id).some(e => JSON.stringify(e.scope) === at) }])) } }

/** The laws for the whole Country that are not Rights, Duties or rates: how open the border is, central planning, the ruling Nations and the policy toward each, and moving between Estates. */
export function realmFacts(client, { country }) {
  const ctx = client.viewCtx(), g = ctx.state.admin.governments[country], own = ownCells(ctx, country), total = people(ctx, own), of = f => own.filter(k => f(parseCellKey(k)))
  const border = borderFacts(ctx, country), titular = titularOf(ctx, country), names = i => [...new Set(own.map(k => parseCellKey(k)[i]))].sort(), estates = names('estate')
  const nations = [...new Set([...names('nation'), ...titular])].map(nation => { const ks = of(k => k.nation === nation); return { nation, people: people(ctx, ks), share: total > 0 ? people(ctx, ks) / total : 0, titular: titular.includes(nation), policy: policyOf(ctx, country, nation), demand: ctx.state.countries[country]?.autonomy?.[nation]?.status === 'demanded' } }).sort((a, b) => b.people - a.people)
  const at = Object.fromEntries(estates.map(e => { const ks = of(k => k.estate === e); return [e, { people: people(ctx, ks), prestige: mean(ctx, ks, k => ctx.derive.polity.prestige(k)), mobility: mean(ctx, ks, k => Number(ctx.derive.polity.right(k, 'EstateMobility')) || 0) }] }))
  const gaps = estates.flatMap(from => estates.filter(to => to !== from).map(to => ({ from, to, now: ctx.state.polity.mobilityGap?.[country]?.[`${from}>${to}`] ?? null, rise: at[to].prestige - at[from].prestige, people: at[from].people, mobility: at[from].mobility })))
  return { openness: g.borderPolicy ?? 1, trade: border && { in: sum(Object.values(border).map(b => b.in.value)), out: sum(Object.values(border).map(b => b.out.value)) }, posture: postureOf(ctx, country), waste: planKey(ctx, 'planning.waste'),
    nations, impact: { titular: ctx.T('titular.impact'), coordination: TKp(ctx, 'assim.accommodate.coord') }, gaps, mobilityShare: ctx.T('mob.eligibleShare'), pairs: convergenceCandidates(ctx).filter(p => own.includes(p[0])) } }

/** The assemblies: {empire: does the imperial one exist, seats: people with a national seat, regions: [{id, exists, seats: people with a regional seat, claim: they have none to sit in}]}. */
export function sayFacts(client, { country }) {
  const ctx = client.viewCtx(), own = ownCells(ctx, country), R = (k, id) => ctx.derive.polity.right(k, id) === true, at = r => own.filter(k => parseCellKey(k).region === r)
  return { empire: hasAssembly(ctx, { kind: 'empire', country }), seats: people(ctx, own.filter(k => R(k, 'CouncilNational'))),
    regions: [...new Set(own.map(k => parseCellKey(k).region))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })).map(id => ({ id, exists: hasAssembly(ctx, { kind: 'region', id }), seats: people(ctx, at(id).filter(k => R(k, 'CouncilRegional'))), council: people(ctx, at(id).filter(k => R(k, 'CouncilNational'))), claim: at(id).some(k => claimsAssembly(ctx, k)) })) } }
/** What a law is about: two laws with the same subject replace each other. */
export const subjectOf = lawSubject
/** The check of every law of the bunch: {ok, why, refusers, foreign, others, overridden, assembly, dial}. `refusers` = whose Veto stops it, `others` = who else holds a Veto and would resent forcing it; a weak Veto does not stop a law that is debated first. `assembly` = the assemblies that take it into consideration first ({assemblies, turns, share, need, weak, passes, against, bound}), null when it is made at once.
 *  `forced` = the subjects the player imposes by Control, past a Veto or an assembly. A foreign refusal can not be imposed. */
export async function checkLaws(client, { country, acts, forced = new Set() }) {
  const out = []
  for (const a of acts) { const p = await client.query('preview', { order: { actor: { kind: 'government', country }, ...a } }), foreign = p.foreign ?? [], stopped = p.blocked && !(p.weakOnly && p.assembly), imposed = (p.blocked || p.assembly) && !foreign.length && forced.has(subjectOf(a))
    out.push({ ok: p.valid && (!stopped || imposed), why: p.valid ? null : p.reasons.join('; ') || 'the rules do not allow it now', domains: p.vetoDomains ?? [], refusers: stopped || (p.blocked && imposed) ? p.holders : [], others: p.others ?? [], mild: p.mild ?? [], foreign, imposed: !!imposed, overridden: p.overridden ?? [], assembly: p.valid ? p.assembly : null, dial: p.class === 'dial' }) }
  return out }

/** Orders of the bunch, as they are sent. */
export const lawOrders = (country, acts, checks = []) => acts.map((a, i) => ({ actor: { kind: 'government', country }, ...a, ...(checks[i]?.imposed ? { forceThroughControl: true } : {}) }))
/** Two snapshots (client/packageForecast.js) set side by side, per Estate and in all, for the living cells of both: tax and goods taken, grievance (the worst need of each group), Opinion, Wealth and output. */
export function lawEffect(base, end) {
  const both = Object.keys(end).filter(k => base[k]), rows = {}
  const worst = c => Math.max(0, ...Object.values(c.grievance)), add = (r, k) => { const a = base[k], b = end[k], n = b.population; r.groups++; r.people += n
    for (const [x, f, w] of [['burden', c => c.burden, 1], ['output', c => c.output, 1], ['wealth', c => c.wealth, 1], ['grievance', worst, n], ['opinion', c => c.opinion, n]]) { r[x].from += f(a) * w; r[x].to += f(b) * w } }
  const blank = name => ({ name, groups: 0, people: 0, ...Object.fromEntries(['burden', 'output', 'wealth', 'grievance', 'opinion'].map(x => [x, { from: 0, to: 0 }])) }), total = blank(null)
  for (const k of both) { const e = parseCellKey(k).estate; add(rows[e] ??= blank(e), k); add(total, k) }
  const done = r => { for (const x of ['grievance', 'opinion']) for (const s of ['from', 'to']) r[x][s] /= r.people || 1; return r }
  return { rows: Object.values(rows).map(done).sort((a, b) => b.people - a.people), total: done(total) } }
/** The consequences of a bunch in the first turn it is in force, against the same turn without it. `get(country, orders, onChange)` -> {done, error, base, end}: two forecast rows ({forms, cells}), null until they are there; `onChange` hears the same
 *  shape again whenever one of the two runs moves on or fails (it must not ask again: a failed run would start over). */
export class LawForecast {
  constructor(client) { const lane = extra => new PackageForecast(new Proxy(client, { get: (t, k) => (k === 'orders' ? [...t.orders, ...extra()] : Reflect.get(t, k, t)) }))
    Object.assign(this, { laws: [], without: lane(() => []), with: lane(() => this.laws) }) }
  get(country, orders, onChange) {
    this.laws = orders.map((o, i) => ({ id: `law.${String(i).padStart(3, '0')}`, ...o, considered: true, ...(o.forceThroughControl ? {} : { voted: true }) }))      // what the laws do once in force, also those an assembly debates first
    const ask = { country, keys: [], acts: [], turns: 1 }, tell = () => onChange(now()), a = this.without.get(ask, tell), b = this.with.get(ask, tell)
    const now = () => ({ done: a.done && b.done, error: a.error ?? b.error, base: a.rows[0] ?? null, end: b.rows[0] ?? null })
    return now() }
  stop() { this.without.stop(); this.with.stop() } }
