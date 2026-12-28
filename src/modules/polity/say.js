// polity/say.js — who has a say in the laws (kb internal_politics__kb.md, Council seats, Vetoes and assemblies; spec: internal_politics__spec.md, same heading): council seats, their domains, the strength of a Veto, and whether an assembly exists.
// A SEAT is a Right of its own per level (`CouncilRegional`, `CouncilNational`) with the domains its holders may speak on (`domains` on the law entry; absent = all of them, [] = none). It gives a voice, never a block.
// A VETO is the Right `Veto.<domain>` = false | 'weak' | 'strong' (`true` reads as 'strong').
// An ASSEMBLY exists by law: `polity.law[country].assemblies = {empire?: {since}, regions?: {[region]: {since}}}`. A seat counts only while its assembly exists.
import { parseCellKey } from '../../kernel/ids.js'
import { resolveEntry } from '../../kernel/scope.js'
import { scopeCtx } from '../administration/module.js'

export const SEAT = { region: 'CouncilRegional', empire: 'CouncilNational' }, SEATS = Object.values(SEAT)
export const DOMAINS = ['war', 'treaty', 'taxLaw', 'market', 'skilledLabour', 'administration', 'retinue', 'autonomyTitular']
/** The domains a need can be answered in: a seat lets its holders put a Question of that need on the agenda only when it covers one of them. Placeholder table (proposed). */
export const NEED_DOMAINS = { subsistence: ['market', 'taxLaw'], comfort: ['market', 'taxLaw'], luxury: ['market', 'taxLaw'], pleasure: ['market'], fairness: ['taxLaw', 'administration'], identity_autonomy: ['autonomyTitular', 'administration'], regional_assembly: ['administration'],
  solidarity: ['administration'], purpose_meaning: ['skilledLabour', 'administration'], faith_cosmology: ['administration', 'autonomyTitular'], security: ['war', 'treaty', 'retinue'], demobilization: ['war', 'administration'], excellence: ['skilledLabour', 'administration'], superiority: ['war', 'treaty'] }
export const SAY_DEFAULTS = { 'assembly.claim': 0.04, 'assembly.claimGap': 0.2, 'assembly.worth': 0.3 }      // placeholders: Identity shortfall of a regional seat without an assembly; the size its Claim is shown and ranked with; what founding or closing an assembly is worth to its seat holders
export const sayKey = (ctx, k) => ctx.ruleset.tuning?.[k]?.value ?? SAY_DEFAULTS[k]
const ownerOf = (ctx, key) => ctx.derive.worldmap.regionOwner(parseCellKey(key).region)

/** The size of a Right or Duty value on one scale: a weak Veto is half a strong one. */
export const lawSize = v => (typeof v === 'number' ? v : v === 'weak' ? 0.5 : v && typeof v === 'object' && !Array.isArray(v) ? Object.values(v).reduce((a, b) => a + b, 0) : v ? 1 : 0)
/** 'strong' | 'weak' | null */
export const vetoLevel = (ctx, key, domain) => { const v = ctx.derive.polity.right(key, `Veto.${domain}`); return v === 'weak' ? 'weak' : v === true || v === 'strong' ? 'strong' : null }
/** The domains the cell's seat of this level ('region' | 'empire') speaks on; null = no seat. Whether the assembly exists is `sits`. */
export function seatDomains(ctx, key, kind) {
  const country = ownerOf(ctx, key), e = resolveEntry(ctx.state.polity.law[country]?.rights?.[SEAT[kind]] ?? [], key, scopeCtx(ctx, country))
  return e?.value === true ? e.domains ?? DOMAINS : null }
/** The seats of a cell as one text; two cells whose seats differ in domains do not have the same Rights (Convergence). */
export function seatsMark(ctx, key) { return ['region', 'empire'].map(k => (seatDomains(ctx, key, k) ?? ['-']).slice().sort().join()).join('|') }
export const holdsSeat = (ctx, key) => SEATS.some(id => ctx.derive.polity.right(key, id) === true)

/** Does the assembly exist? `scope` = {kind: 'region', id} | {kind: 'empire', country}. */
export function hasAssembly(ctx, scope) {
  const country = scope.kind === 'empire' ? scope.country : ctx.derive.worldmap.regionOwner(scope.id), A = ctx.state.polity.law[country]?.assemblies
  return scope.kind === 'empire' ? !!A?.empire : !!A?.regions?.[scope.id] }
/** The domains the cell speaks on in this assembly; null when it has no seat there or the assembly does not exist. */
export function sits(ctx, key, scope) {
  if (scope.kind === 'region' ? parseCellKey(key).region !== scope.id : ownerOf(ctx, key) !== scope.country) return null
  return hasAssembly(ctx, scope) ? seatDomains(ctx, key, scope.kind) : null }
/** Has the cell a voice on this domain in any assembly that exists? */
export const speaksOn = (ctx, key, domain) => !!sits(ctx, key, { kind: 'region', id: parseCellKey(key).region })?.includes(domain) || !!sits(ctx, key, { kind: 'empire', country: ownerOf(ctx, key) })?.includes(domain)

/** Which of the Veto holders who refuse really stop the act. `verdicts` = [{cell, yes}] of the holders. A strong Veto always stops it. A weak one is overridden when, among the cells with a say on the domain
 *  (every Veto holder and every seat that speaks on it), those in favour outweigh those against by political Weight. `judge(cell)` = is this cell in favour? `may` = who counts at all. */
export function blockers(ctx, country, domain, verdicts, judge, may = () => true) {
  const no = verdicts.filter(v => !v.yes).map(v => v.cell); if (!no.length) return []
  const weak = no.filter(k => vetoLevel(ctx, k, domain) === 'weak'); if (!weak.length) return no
  const W = k => ctx.derive.polity.weight(k), held = new Set(verdicts.map(v => v.cell)), sum = list => list.reduce((s, k) => s + W(k), 0)
  const others = Object.keys(ctx.state.polity.cells).filter(k => !held.has(k) && ownerOf(ctx, k) === country && speaksOn(ctx, k, domain) && may(k)), agree = new Set(others.filter(judge))
  const forIt = sum(verdicts.filter(v => v.yes).map(v => v.cell)) + sum([...agree]), against = sum(no) + sum(others.filter(k => !agree.has(k)))
  return forIt > against ? no.filter(k => !weak.includes(k)) : no }

// ---- the Claim to a regional assembly (kb: a regional seat without an assembly)
export const CLAIM = 'regional_assembly'
export const claimsAssembly = (ctx, key) => ctx.state.polity.cells[key]?.population > 0 && (seatDomains(ctx, key, 'region')?.length ?? 0) > 0 && !hasAssembly(ctx, { kind: 'region', id: parseCellKey(key).region })
/** One claim per cell that may sit in a regional assembly which does not exist: together they are ONE Request per Country (attitude Claim), key `country|regional_assembly|request`. */
export const assemblyClaims = ctx => Object.keys(ctx.state.polity.cells).filter(k => claimsAssembly(ctx, k)).map(cell => ({ cell, need: CLAIM, gap: sayKey(ctx, 'assembly.claimGap'), tier: 'request' }))

// ---- older games and scenarios
/** The Right `Council` of older data becomes the national seat, with an imperial assembly to sit in. Changes the law in place. */
export function upgradeLaw(law) {
  const old = law?.rights?.Council; if (!old) return law
  law.rights[SEAT.empire] ??= old; delete law.rights.Council
  if (old.some(e => e.value === true)) (law.assemblies ??= {}).empire ??= { since: 0 }
  return law }
export function upgradeRules(ruleset) {
  const R = ruleset?.rights; if (!R?.Council) return ruleset
  const { Council, ...rest } = R; ruleset.rights = { [SEAT.region]: { ...Council, prestigeWeight: (Council.prestigeWeight ?? 0) / 2 }, [SEAT.empire]: { ...Council }, ...rest }
  for (const [id, d] of Object.entries(ruleset.rights)) if (id.startsWith('Veto.')) d.valueType = 'veto'
  return ruleset }
