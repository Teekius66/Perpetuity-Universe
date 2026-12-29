// kernel/scope.js — shared scope syntax (Rights/Duties, Requisition, Control, Observation, UI Scope).
import { parseCellKey } from './ids.js'

/** @typedef {{kind:'cell',nation:string,estate:string,region:string}
 *  | {kind:'nationRegion',nation:string,region:string} | {kind:'estateRegion',estate:string,region:string}
 *  | {kind:'estate',estate:string} | {kind:'nation',nation:string} | {kind:'region',region:string}
 *  | {kind:'empire'} | {kind:'group',cells:string[]}} Scope */   // `group` = the cells a player picked with filters (below a single cell, above Nation)
/** @typedef {{kind:'group',cells:string[]}} GroupTarget  (allocation-local, not part of the shared syntax) */

/** ctx must provide: country (Id), cellKeys():CellKey[] (cells of ctx.country), cellCountry(CellKey):Id */
// A converged cell carries a combined Estate label 'a+b' (Internal Politics, Convergence); scopes naming either part cover it.
const parts = new Map()
export const estateParts = e => { let l = parts.get(e); if (!l) parts.set(e, l = Object.freeze(e.split('+'))); return l }      // the same few labels all the time; do not edit the list
export const mergedEstateLabel = (a, b) => [...new Set([...estateParts(a), ...estateParts(b)])].sort().join('+')
/** `by` = {nation?: [], estate?: [], region?: []}: a group that stays a filter, so cells that appear later belong to it too. Its `cells` are only those of the moment of choosing. */
const inFilter = (by, c) => (!by.nation || by.nation.includes(c.nation)) && (!by.region || by.region.includes(c.region)) && (!by.estate || estateParts(c.estate).some(e => by.estate.includes(e)))
export function covers(scope, key, ctx) {
  const c = parseCellKey(key)
  switch (scope.kind) {
    case 'cell': return c.nation === scope.nation && estateParts(c.estate).includes(scope.estate) && c.region === scope.region
    case 'nationRegion': return c.nation === scope.nation && c.region === scope.region
    case 'estateRegion': return estateParts(c.estate).includes(scope.estate) && c.region === scope.region
    case 'estate': return estateParts(c.estate).includes(scope.estate)
    case 'nation': return c.nation === scope.nation
    case 'region': return c.region === scope.region
    case 'empire': return ctx.cellCountry(key) === ctx.country
    case 'group': return scope.by ? inFilter(scope.by, c) : scope.cells.includes(key)
    default: throw new Error(`unknown scope kind ${scope.kind}`)
  }
}

export function cellsCovered(scope, ctx) {
  if (scope.kind === 'group' && !scope.by) { const own = new Set(ctx.cellKeys()); return scope.cells.filter(k => own.has(k)) }
  return ctx.cellKeys().filter(k => covers(scope, k, ctx))
}

// The scope ladder, narrowest first (kb 2026-11-09): Cell < Nation < Regional-Estate < Region < Estate < Empire. A Nation inside a Region and a Nation-wide entry share the Nation rung.
export const SPECIFICITY = { cell: 5, group: 4.5, nationRegion: 4, nation: 4, estateRegion: 3, region: 2, estate: 1, empire: 0 }
export const specificity = scope => SPECIFICITY[scope.kind]

/** Rights/Duties are STATES: the narrowest covering scope wins (Autonomy); two entries on one rung -> latest declared wins.
 *  Precedence flag (entry.precedence = 'unitarism' | 'autonomy'): the broadest flagged covering entry decides; 'unitarism' makes the widest scope win instead.
 *  Returns undefined when silent (= "allowed (default)"). entries: {scope, value, declaredTurn, seq?, precedence?} */
export const resolveState = (entries, key, ctx) => resolveEntry(entries, key, ctx)?.value
/** The winning entry itself (for entries that carry more than a value, e.g. the domains of a Council law). */
export function resolveEntry(entries, key, ctx) {
  let one, hits = null                                                   // most lookups meet no covering entry, or one
  for (const e of entries) if (covers(e.scope, key, ctx)) { if (one === undefined) one = e; else (hits ??= [one]).push(e) }
  if (!hits) return one
  const later = (a, b) => (b.declaredTurn - a.declaredTurn) || ((b.seq ?? 0) - (a.seq ?? 0))
  const flag = hits.filter(h => h.precedence).sort((a, b) => (specificity(a.scope) - specificity(b.scope)) || later(a, b))[0]
  const dir = flag?.precedence === 'unitarism' ? -1 : 1
  return [...hits].sort((a, b) => dir * (specificity(b.scope) - specificity(a.scope)) || later(a, b))[0]
}

/** Control / Requisition are AMOUNTS: stack additively over every covering entry. */
export const resolveAmount = (entries, key, ctx) =>
  entries.filter(e => covers(e.scope, key, ctx)).reduce((s, e) => s + e.amount, 0)
