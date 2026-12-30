// worldmap/clearing.js — a cell stands for at least one person (world_map__kb: Population dynamics, Smallest cell). End of step 8.
// Gradual migration used to carry fractions of a person into new Regions; each founded a cell that was shown with 0 people and still took part in every step.
// `moveCohort` no longer founds a cell with less than `T('cell.minPeople')`; `clearCells` folds a cell that has fallen below it into another and lets nothing point at it any more.
import { parseCellKey } from '../../kernel/ids.js'
import { transferCohort, splitObligations, withDebtIndex } from '../polity/transfer.js'
import { RECORDS, provincesOfRegion } from './regions.js'
const sum = a => a.reduce((s, x) => s + x, 0)
export const leastPeople = ctx => ctx.ruleset?.tuning?.['cell.minPeople']?.value ?? 1
const biggest = cs => cs.reduce((b, c) => (!b || c.population > b.population || (c.population === b.population && c.key < b.key) ? c : b), null)

/** Everything `from` holds goes to `to`; then `from` is deleted. */
function fold(ctx, from, to) {
  if (from.population > 0) transferCohort(ctx, from, to, 1)
  else { splitObligations(ctx, from.key, to.key, 1); to.wealth += from.wealth; from.wealth = 0
    for (const rec of RECORDS) for (const [k, q] of Object.entries(from[rec] ?? {})) (to[rec] ??= {})[k] = (to[rec][k] ?? 0) + q }
  for (const [g, q] of Object.entries(from.provision ?? {})) (to.provision ??= {})[g] = (to.provision[g] ?? 0) + q
  delete ctx.state.polity.cells[from.key] }

/** The people of `nation` in `region` are counted with `to` from now on: as `to`'s Nation where they live, or, when `to` lives in another Region, in its province `q`. */
function recount(ctx, nation, region, to, q) {
  const P = ctx.state.world.provinces, pres = ctx.state.nations.presence ?? {}
  for (const p of provincesOfRegion(ctx, region)) { const n = pres[p]?.[nation]; if (n === undefined) continue
    delete pres[p][nation]; const at = q ?? p; if (q) { P[p].population = Math.max(0, P[p].population - n); P[q].population += n }
    if (n > 0) (pres[at] ??= {})[to.nation] = (pres[at][to.nation] ?? 0) + n } }

/** What names a cell goes over to the one that took its people (`into`: old key -> new key): men under arms, rituals, held land, debates. What was the cell's own act or grievance ends with it. */
function readdress(ctx, into) {
  const at = k => { while (into.has(k)) k = into.get(k); return k }, st = ctx.state, W = st.war ?? {}, P = st.polity, E = st.economy ?? {}
  for (const u of Object.values(W.units ?? {})) { u.originCell = at(u.originCell); if (u.for) u.for = at(u.for) }
  const rows = l => { const out = []; for (const r of l) { const key = at(r[0]), what = r.slice(1, -1), twin = out.find(x => x[0] === key && what.every((w, i) => x[i + 1] === w)); if (twin) twin[twin.length - 1] += r.at(-1); else out.push([key, ...r.slice(1)]) } return out }      // rows [cell, ..., count]
  const named = l => l.some(r => into.has(r[0]))
  for (const g of Object.values(W.garrisons ?? {})) if (named(g.from ?? [])) g.from = rows(g.from)
  for (const r of E.rituals ?? []) if (named(r.from ?? [])) r.from = rows(r.from)
  if (E.obligations) E.obligations = E.obligations.filter(o => !into.has(o.debtor) && !into.has(o.creditor))      // the debts went over with the people; what is left of the old records is empty
  for (const hs of Object.values(E.land ?? {})) for (const x of hs) if (into.has(x.holder)) x.holder = at(x.holder)
  for (const d of Object.values(P.debate ?? {})) if (into.has(d.holder)) d.holder = at(d.holder)
  for (const m of [P.momentum, P.rung, P.petitionClock]) for (const k in m ?? {}) if (into.has(k.slice(0, k.lastIndexOf('|')))) delete m[k]
  for (const l of Object.values(W.standing ?? {})) for (const e of l) if (e.except?.some(k => into.has(k))) e.except = e.except.filter(k => !into.has(k))
  for (const l of Object.values(W.standing ?? {})) for (const e of l) for (const k in e.kept ?? {}) if (into.has(k)) delete e.kept[k]
  for (const k in W.standingPetitions ?? {}) if (into.has(k)) delete W.standingPetitions[k]
  if (P.petitions?.some(x => into.has(x.cell))) P.petitions = P.petitions.filter(x => !into.has(x.cell))
  if (st.commitments?.some(c => c.actor?.kind === 'cell' && into.has(c.actor.key))) st.commitments = st.commitments.filter(c => !(c.actor?.kind === 'cell' && into.has(c.actor.key))) }

/** Folds every cell below the least size. Its people join, in this order: the largest cell of their Nation in the Region, the largest cell of the Region (they are counted with its Nation from then on), the largest
 *  cell of a neighbouring Region (their own Nation first, the same Country only). With none of these the cell stays. The last cell of a revolt stays too. Returns old key -> new key. */
export const clearCells = ctx => withDebtIndex(ctx, () => clear(ctx))
function clear(ctx) {
  const least = leastPeople(ctx), cells = ctx.state.polity.cells, small = Object.values(cells).filter(c => !(c.population >= least)).sort((a, b) => (a.key < b.key ? -1 : 1)), into = new Map(); if (!small.length) return into
  const asg = ctx.state.world.regionSnapshot?.assignment, prov = ctx.state.world.provinces; if (!asg) return into
  const big = {}; for (const c of Object.values(cells)) if (c.population >= least) (big[c.region] ??= []).push(c)
  const near = region => { const ps = provincesOfRegion(ctx, region), owner = prov[ps[0]]?.owner, out = new Map()      // neighbouring Region -> the province its newcomers arrive in
    for (const p of ps) for (const q of ctx.derive.worldmap?.neighbors?.(p) ?? []) if (asg[q] && asg[q] !== region && prov[q].owner === owner && !out.has(asg[q])) out.set(asg[q], q)
    return out }
  const leads = c => { const b = c.flags?.rebel; return b && ctx.state.war?.blocs?.[b]?.status === 'active' && !Object.values(cells).some(x => x !== c && x.flags?.rebel === b) }
  const left = new Set()                                              // Nation + Region that may have lost its last cell: {nation, region, to, q}
  for (const c of small) { if (leads(c)) continue
    const here = big[c.region] ?? []; let to = biggest(here.filter(x => x.nation === c.nation)) ?? biggest(here), q = null
    if (!to) { const by = near(c.region), all = [...by.keys()].flatMap(r => big[r] ?? []); to = biggest(all.filter(x => x.nation === c.nation)) ?? biggest(all); if (to) q = by.get(to.region) }
    if (!to) continue
    fold(ctx, c, to); into.set(c.key, to.key); if (to.nation !== c.nation || q) left.add({ nation: c.nation, region: c.region, to, q }) }
  if (!into.size) return into
  ctx._byCountry = null; ctx._byNation = null
  const lives = new Set(Object.keys(cells).map(k => { const { nation, region } = parseCellKey(k); return `${nation}|${region}` }))
  for (const x of left) if (!lives.has(`${x.nation}|${x.region}`)) recount(ctx, x.nation, x.region, x.to, x.q)
  readdress(ctx, into); ctx.bump?.()
  return into }
