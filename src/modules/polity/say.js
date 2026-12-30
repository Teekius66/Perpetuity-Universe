// polity/say.js — who has a say in the laws (kb internal_politics__kb.md, Council seats, Vetoes and assemblies; spec: internal_politics__spec.md, same heading): council seats, their domains, the strength of a Veto, and whether an assembly exists.
// A SEAT is a Right of its own per level (`CouncilRegional`, `CouncilNational`) with the domains its holders may speak on (`domains` on the law entry; absent = all of them, [] = none). It gives a voice, never a block.
// `binding: true` on the entry = what the body decides is obligatory for the Government toward these holders; absent = consultative.
// A VETO is the Right `Veto.<domain>` = false | 'weak' | 'strong' (`true` reads as 'strong').
// An ASSEMBLY exists by law: `polity.law[country].assemblies = {empire?: {since}, regions?: {[region]: {since}}}`. A seat counts only while its assembly exists.
import { parseCellKey } from '../../kernel/ids.js'
import { resolveEntry } from '../../kernel/scope.js'
import { scopeCtx } from '../administration/module.js'

export const SEAT = { region: 'CouncilRegional', empire: 'CouncilNational' }, SEATS = Object.values(SEAT)
export const DOMAINS = ['war', 'treaty', 'taxLaw', 'market', 'skilledLabour', 'administration', 'retinue', 'autonomyTitular']
/** The domains a need can be answered in: a seat lets its holders put a Question of that need on the agenda only when it covers one of them. Placeholder table (proposed). */
export const NEED_DOMAINS = { subsistence: ['market', 'taxLaw'], comfort: ['market', 'taxLaw'], luxury: ['market', 'taxLaw'], pleasure: ['market'], fairness: ['taxLaw', 'administration'], identity_autonomy: ['autonomyTitular', 'administration'], regional_assembly: ['administration'], assembly_seat: ['administration'], council_seat: ['administration'],
  solidarity: ['administration'], purpose_meaning: ['skilledLabour', 'administration'], faith_cosmology: ['administration', 'autonomyTitular'], security: ['war', 'treaty', 'retinue'], demobilization: ['war', 'administration'], excellence: ['skilledLabour', 'administration'], superiority: ['war', 'treaty'] }
export const SAY_DEFAULTS = { 'assembly.claim': 0.04, 'assembly.claimGap': 0.2, 'assembly.worth': 0.3, 'assembly.bindingWorth': 0.5, 'assembly.unlawful': 0.5, 'assembly.disobey': 0.25,
  'veto.weakMajority': 2 / 3, 'veto.force.ignored': 1, 'veto.force.strong': 0.5, 'veto.force.weak': 0.4, 'veto.force.mild': 0.3, 'veto.warLenience': 0.12 }      // placeholders: Identity shortfall of a regional seat without an assembly; the size its Claim is shown and ranked with; what founding or closing an assembly is worth to its seat holders; what obligatory decisions are worth, as a share of a seat; the unfairness and the disobedience when an obligatory decision is overruled; the vote that overrides a weak Veto; the unfairness of forcing through a Veto, for those ignored and for the other holders of a strong or a weak one; the share of all that when a weak one is ignored where no Council or Assembly speaks on the matter; how much more willing the holders of a Veto over Military are to let a call to arms pass while the Country is at war (the call costs them 0.05), at the best Opinion of the Government; half of it at a neutral one
export const sayKey = (ctx, k) => ctx.ruleset.tuning?.[k]?.value ?? SAY_DEFAULTS[k]
const ownerOf = (ctx, key) => ctx.derive.worldmap.regionOwner(parseCellKey(key).region)

/** The size of a Right or Duty value on one scale: a weak Veto is half a strong one. */
export const lawSize = v => (typeof v === 'number' ? v : v === 'weak' ? 0.5 : v && typeof v === 'object' && !Array.isArray(v) ? Object.values(v).reduce((a, b) => a + b, 0) : v ? 1 : 0)
/** 'strong' | 'weak' | null */
export const vetoLevel = (ctx, key, domain) => { const v = ctx.derive.polity.right(key, `Veto.${domain}`); return v === 'weak' ? 'weak' : v === true || v === 'strong' ? 'strong' : null }
/** The strongest Veto the cell holds on any matter: 'strong' | 'weak' | null. */
export const anyVeto = (ctx, key) => { const l = DOMAINS.map(d => vetoLevel(ctx, key, d)); return l.includes('strong') ? 'strong' : l.includes('weak') ? 'weak' : null }
const seatEntry = (ctx, key, kind) => { const country = ownerOf(ctx, key), e = resolveEntry(ctx.state.polity.law[country]?.rights?.[SEAT[kind]] ?? [], key, scopeCtx(ctx, country)); return e?.value === true ? e : null }
/** Are the decisions of this body obligatory toward the cell? */
export const seatBinding = (ctx, key, kind) => seatEntry(ctx, key, kind)?.binding === true
/** The domains the cell's seat of this level ('region' | 'empire') speaks on; null = no seat. Whether the assembly exists is `sits`. */
export function seatDomains(ctx, key, kind) {
  const e = seatEntry(ctx, key, kind); return e ? e.domains ?? DOMAINS : null }
/** The seats of a cell as one text; two cells whose seats differ in domains, or in how binding they are, do not have the same Rights (Convergence). */
export function seatsMark(ctx, key) { return ['region', 'empire'].map(k => (seatDomains(ctx, key, k) ?? ['-']).slice().sort().join() + (seatBinding(ctx, key, k) ? '!' : '')).join('|') }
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

/** Which of the Veto holders who refuse really stop the act (designer 2026-12-28: Council and Veto in tandem). `verdicts` = [{cell, yes}] of the holders. A strong Veto always stops it. A weak one is overridden when at least
 *  two thirds (`veto.weakMajority`) of the competent body, by political Weight, are in favour; without a body it stops it too. `voters` = the cells that vote there (null = no body), `judge(cell)` = is this cell in favour? */
export function blockers(ctx, domain, verdicts, judge, voters = null) {
  const no = verdicts.filter(v => !v.yes).map(v => v.cell), weak = no.filter(k => vetoLevel(ctx, k, domain) === 'weak'); if (!weak.length || !voters?.length) return no
  const known = new Map(verdicts.map(v => [v.cell, v.yes])), W = k => ctx.derive.polity.weight(k); let all = 0, yes = 0
  for (const k of voters) { all += W(k); if (known.get(k) ?? judge(k)) yes += W(k) }
  return yes >= sayKey(ctx, 'veto.weakMajority') * all - 1e-9 ? no.filter(k => !weak.includes(k)) : no }

// ---- the Claim to a regional assembly (kb: a regional seat without an assembly)
export const CLAIM = 'regional_assembly'
export const claimsAssembly = (ctx, key) => ctx.state.polity.cells[key]?.population > 0 && (seatDomains(ctx, key, 'region')?.length ?? 0) > 0 && !hasAssembly(ctx, { kind: 'region', id: parseCellKey(key).region })
/** One claim per cell that may sit in a regional assembly which does not exist: together they are ONE Request per Country (attitude Claim), key `country|regional_assembly|request`. */
export const assemblyClaims = ctx => Object.keys(ctx.state.polity.cells).filter(k => claimsAssembly(ctx, k)).map(cell => ({ cell, need: CLAIM, gap: sayKey(ctx, 'assembly.claimGap'), tier: 'request' }))

// ---- the petition for seats (designer 2026-12-29): a Council or an Assembly nobody sits in makes the people it is for ask for seats
export const SEAT_WISH = { region: 'assembly_seat', empire: 'council_seat' }
/** One wish per cell under a body without any seat holder: together ONE Request per Country and kind of body, key `country|assembly_seat|request`. Ignoring it costs nothing. */
export function seatWishes(ctx) {
  const out = [], alive = Object.keys(ctx.state.polity.cells).filter(k => ctx.state.polity.cells[k].population > 0), add = (cells, kind) => { if (!cells.some(k => seatDomains(ctx, k, kind)?.length)) for (const cell of cells) out.push({ cell, need: SEAT_WISH[kind], gap: sayKey(ctx, 'assembly.claimGap'), tier: 'request' }) }
  for (const [country, { assemblies: A }] of Object.entries(ctx.state.polity.law)) { const regions = Object.keys(A?.regions ?? {}); if (!A?.empire && !regions.length) continue
    const own = alive.filter(k => ownerOf(ctx, k) === country); if (A.empire) add(own, 'empire')
    for (const r of regions) add(own.filter(k => parseCellKey(k).region === r), 'region') }
  return out }

// ---- older games and scenarios
/** The Oath is given or not (designer 2026-12-28): an older one of any size above 0 is a full one. */
const sworn = v => (typeof v === 'number' ? v > 0 : v)
/** The Right `Council` of older data becomes the national seat, with an imperial assembly to sit in. Changes the law in place. */
export function upgradeLaw(law, armyGoods = null) {
  mergeRequisitions(law, armyGoods); pairSerfs(law)
  for (const e of law?.duties?.LoyaltyOath ?? []) e.value = sworn(e.value)
  const old = law?.rights?.Council; if (!old) return law
  law.rights[SEAT.empire] ??= old; delete law.rights.Council
  if (old.some(e => e.value === true)) (law.assemblies ??= {}).empire ??= { since: 0 }
  return law }
/** Corvee pairs (designer 2026-12-30): an older law on forced labour, without the field `suzerain`, gets the estate that earned from it: the holders of local courts. A law for the whole Country looks at the courts held in all of it first; where several estates hold courts, slaves
 *  belong to the overlords and others to the nobility, then the clergy, then the rest. Without courts nobody: they go on working for the country. */
function pairSerfs(law) {
  const courts = (law?.rights?.LocalJurisdiction ?? []).filter(e => e.value === true).flatMap(e => (e.scope?.kind === 'group' ? [...new Set(e.scope.cells.map(k => { const c = parseCellKey(k); return `${c.estate}|${c.region}` }))].map(x => { const [estate, region] = x.split('|'); return { estate, region } }) : e.scope?.estate ? [{ estate: e.scope.estate, region: e.scope.region ?? null }] : []))
  for (const e of law?.duties?.Corvee ?? []) { if (e.suzerain !== undefined) continue
    const { estate, region } = e.scope ?? {}, rank = estate === 'slaves' ? ['overlords', 'nobility', 'clergy'] : ['nobility', 'clergy', 'overlords'], place = x => (rank.indexOf(x) + 1 || 9), fit = courts.filter(c => c.estate !== estate && (!c.region || !region || c.region === region)), wide = region ? [] : fit.filter(c => !c.region)
    e.suzerain = (wide.length ? wide : fit).sort((a, b) => place(a.estate) - place(b.estate))[0]?.estate ?? null } }
/** One Requisition instead of two (designer 2026-12-28): the old list `requisitions` ({scope, target: {good}, amount}) becomes the Duty: for each scope one entry per share, with the goods it is asked of, so every good keeps its share.
 *  A Duty without goods next to such a list is from a save in which it only fed armies at war: it keeps to the goods armies use (`armyGoods`). */
function mergeRequisitions(law, armyGoods) {
  if (!Array.isArray(law?.requisitions)) return
  const list = law.requisitions, D = (law.duties ??= {}), by = new Map(); delete law.requisitions
  for (const e of D.Requisition ?? []) if (armyGoods && !e.goods && e.value > 0) e.goods = [...armyGoods]
  for (const r of list) { const scope = r.scope ?? { kind: 'empire' }, k = JSON.stringify(scope), e = by.get(k) ?? { scope, shares: {}, since: 0 }; e.shares[r.target.good] = Math.min(1, (e.shares[r.target.good] ?? 0) + r.amount); e.since = Math.max(e.since, r.since ?? 0); by.set(k, e) }
  for (const { scope, shares, since } of by.values()) for (const value of new Set(Object.values(shares))) if (value > 0) (D.Requisition ??= []).push({ scope, value, goods: Object.keys(shares).filter(g => shares[g] === value), declaredTurn: since }) }
/** The order `placeRequisition` of older saves as the law that replaced it; every other act is returned as it is. It set one good, so what `law` (the law of its Country) takes of other goods in the same scope is written again beside it. */
export function upgradeAct(a, law = null) {
  if (a?.type === 'reformRightsDuties' && a.params?.entries?.some(e => e.id === 'LoyaltyOath' && typeof e.value === 'number')) return { ...a, params: { ...a.params, entries: a.params.entries.map(e => (e.id === 'LoyaltyOath' ? { ...e, value: sworn(e.value) } : e)) } }
  if (a?.type !== 'placeRequisition') return a
  const { good, amount, scope = { kind: 'empire' } } = a.params, at = JSON.stringify(scope), entry = { kind: 'duties', id: 'Requisition', scope }
  const entries = (law?.duties?.Requisition ?? []).filter(e => JSON.stringify(e.scope) === at && e.goods).map(e => ({ ...entry, value: e.value, goods: e.goods.filter(g => g !== good) })).filter(e => e.goods.length); if (amount > 0) entries.push({ ...entry, value: Math.min(1, amount), goods: [good] })
  return { ...a, type: 'reformRightsDuties', params: { entries: entries.length ? entries : [{ ...entry, value: null }] } } }
/** Also puts the Council seat before the Assembly seat, and sets the simple majority where two thirds were asked for (designer 2026-12-28). */
export function upgradeRules(ruleset) {
  if (ruleset?.duties?.LoyaltyOath) ruleset.duties.LoyaltyOath.valueType = 'bool'
  const R = ruleset?.rights, old = R?.Council, bar = ruleset?.tuning?.['decision.majority']
  if (bar?.value > 0.6) bar.value = 0.5
  if (!old && !R?.[SEAT.region]) return ruleset
  const { Council, [SEAT.region]: region, [SEAT.empire]: empire, ...rest } = R
  ruleset.rights = { [SEAT.empire]: empire ?? { ...old }, [SEAT.region]: region ?? { ...old, prestigeWeight: (old.prestigeWeight ?? 0) / 2 }, ...rest }
  if (old) for (const [id, d] of Object.entries(ruleset.rights)) if (id.startsWith('Veto.')) d.valueType = 'veto'
  return ruleset }
