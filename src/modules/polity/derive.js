// polity/derive.js — derived readouts (Rule 1: derived on read). All values 0..1 where stated.
import { cellsOfCountry } from '../worldmap/regions.js'
import { parseCellKey } from '../../kernel/ids.js'
import { resolveState } from '../../kernel/scope.js'
import { value as stackValue } from '../../kernel/modifiers.js'
import { scopeCtx } from '../administration/module.js'
import { alignmentParts } from './portrait.js'
import { demobClaims } from './demobilize.js'
import { assemblyClaims, seatWishes, claimsAssembly, holdsSeat, lawSize, seatsMark, sayKey } from './say.js'
import { requisitionShares, taxRates, controlReach, courtReach, oathCompliance, lawFactors } from './lawEffects.js'
const sum = a => a.reduce((s, x) => s + x, 0), clamp01 = x => Math.min(1, Math.max(0, x)), sigmoid = x => 1 / (1 + Math.exp(-x))
const cell = (ctx, k) => ctx.state.polity.cells[k]
const countryOf = (ctx, k) => ctx.derive.worldmap.regionOwner(parseCellKey(k).region)

export function right(ctx, key, id) {                              // silence = allowed (silentDefault)
  return rightIn(ctx, countryOf(ctx, key), key, id) }
/** What a list of law entries says to a cell, `say(entries, key, scope ctx)`, kept per list while no land changes hands: a law that changes gets a new list, or is followed by a full `bump`. */
function told(ctx, entries, key, country, say) {
  if (!ctx.bump) return say(entries, key, scopeCtx(ctx, country))                  // hand-built ctx
  let x = ctx._told; if (!x || x.land !== ctx.landEpoch) x = ctx._told = { land: ctx.landEpoch, by: new Map() }
  let m = x.by.get(entries); if (!m) x.by.set(entries, m = new Map())
  let v = m.get(key); if (v === undefined && !m.has(key)) m.set(key, v = say(entries, key, scopeCtx(ctx, country)))
  return v }
const rightIn = (ctx, country, key, id) => { const entries = ctx.state.polity.law[country]?.rights?.[id]
  return (entries?.length ? told(ctx, entries, key, country, resolveState) : undefined) ?? ctx.ruleset.rights?.[id]?.silentDefault }
const dutyIn = (ctx, country, key, id) => { const entries = ctx.state.polity.law[country]?.duties?.[id]; if (id === 'Requisition') return entries?.length ? told(ctx, entries, key, country, requisitionShares)?.size : undefined      // requisitions add up: the largest share of any good
  return entries?.length ? told(ctx, entries, key, country, id === 'Taxation' ? taxRates : resolveState) : undefined }
export const duty = (ctx, key, id, dflt) => dutyIn(ctx, countryOf(ctx, key), key, id) ?? dflt
export const marketAccess = (ctx, key) => right(ctx, key, 'MarketAccess') !== false
export const canLend = (ctx, key) => right(ctx, key, 'Lending') !== false
/** Population-weighted urbanization of a Region's provinces (an awareness input, kb internal_politics__kb.md). */
const urbanizationOf = (ctx, region) => { const P = ctx.state.world?.provinces; if (!P || !ctx.derive.worldmap?.regionProvinces) return 0
  const ps = ctx.derive.worldmap.regionProvinces(region).filter(p => P[p]), pop = sum(ps.map(p => P[p].population))
  return pop > 0 ? sum(ps.map(p => (P[p].urbanization ?? 0) * P[p].population)) / pop : 0 }
const LEARNED = ['Teaching', 'Culture', 'Bureaucrats', 'Diplomacy', 'Trade/Commerce'], vetoes = new WeakMap()      // rights table -> the ids of its Vetoes
const vetoIds = ruleset => { const R = ruleset.rights; if (!R) return []; let v = vetoes.get(R); if (!v) vetoes.set(R, v = Object.keys(R).filter(id => id.startsWith('Veto.'))); return v }
/** How many kinds of political Rights the cell holds: Council seat / Petition / any Veto. By law alone, so it stays good while no law and no land changes. */
export const rightsHeld = (ctx, key) => { const R = ctx.derive?.polity?.right
  return !R ? 0 : (holdsSeat(ctx, key) ? 1 : 0) + (R(key, 'Petition') === true ? 1 : 0) + (vetoIds(ctx.ruleset).some(id => !!R(key, id)) ? 1 : 0) }
export const awareness = (ctx, key) => { const c = cell(ctx, key); let tot = 0; for (const p in c.labour) tot += c.labour[p]; tot ||= 1
  let share = 0; for (const p of LEARNED) share += (c.labour[p] ?? 0) / tot
  const held = ctx.derive?.polity?.rightsHeld?.(key) ?? rightsHeld(ctx, key)
  return clamp01((ctx.ruleset.tuning?.['aware.rights']?.value ?? 0.03) * held + ctx.T('aware.base') + ctx.T('aware.k') * share + (ctx.ruleset.tuning?.['aware.print']?.value ?? 0.1) * (c.satisfaction?.luxury ?? 0) + (ctx.ruleset.tuning?.['aware.urban']?.value ?? 0) * (ctx.derive.polity?.urbanization?.(c.region) ?? urbanizationOf(ctx, c.region))) }   // printed goods are a luxury-tier good
/** kb Pressure(Country): Σ severity × Population × Weight over the Country's cells; severity = the sum of the grievance buckets (proposed). `mean` is that severity averaged by Population × Weight. */
export function pressure(ctx, country) {
  let total = 0, base = 0
  for (const [k, c] of cellsOfCountry(ctx, country)) {
    const w = c.population * ctx.derive.polity.weight(k); base += w; total += w * sum(Object.values(c.grievance ?? {})) }
  return { total, mean: base > 0 ? total / base : 0 } }
/** The Prestige the laws give the cell; like `rightsHeld` it changes only with a law or with the land. */
export const lawPrestige = (ctx, key) => { const R = ctx.ruleset.rights ?? {}, Du = ctx.ruleset.duties ?? {}
  const country = countryOf(ctx, key)
  let p = 0; for (const id of Object.keys(R)) { const v = rightIn(ctx, country, key, id); p += (R[id].prestigeWeight ?? 0) * (typeof v === 'object' ? (v ? 1 : 0) : lawSize(v)) }
  for (const id of Object.keys(Du)) { const v = dutyIn(ctx, country, key, id); const burden = typeof v === 'number' ? v : v && typeof v === 'object' ? sum(Object.values(v)) : v ? 1 : 0; p -= (Du[id].prestigeWeight ?? 0) * burden }
  return p }
export const prestige = (ctx, key) => { const c = cell(ctx, key), p = ctx.derive.polity.lawPrestige?.(key) ?? lawPrestige(ctx, key)
  return p + (c.prestigeMods ? stackValue({ baseline: 0, mods: c.prestigeMods }) : 0) }
export const weight = (ctx, key) => cell(ctx, key).population * Math.max(ctx.T('eps.prestige'), ctx.derive.polity.prestige(key))
export function fairnessGap(ctx, key) {                            // >0: under-rewarded relative to standing
  const t = ctx.derive.polity.fairnessTotals(countryOf(ctx, key)), i = t.index.get(key)
  return t.contribs[i] / t.tc - t.weights[i] / t.tw }
/** Per Country, once per derive epoch: every cell's contribution and Weight with their sums. */
export function fairnessTotals(ctx, country) {
  const keys = cellsOfCountry(ctx, country).map(([k]) => k)
  const contribs = keys.map(k => ctx.derive.economics.contribution(k)), weights = keys.map(k => ctx.derive.polity.weight(k))
  return { index: new Map(keys.map((k, i) => [k, i])), contribs, weights, tc: sum(contribs) || 1, tw: sum(weights) || 1 } }
/** Opinion-toward-Government = performance + opinion.align x alignment (portrait.js: -distance(effective_pref, observed_portrait) <= 0) + the modifier stack. */
export const opinionGov = (ctx, key) => { const c = cell(ctx, key), sat = c.satisfaction ? (c.satisfaction.subsistence + c.satisfaction.comfort + c.satisfaction.luxury) / 3 : 1
  return ctx.T('opinion.perf') * (sat - ctx.T('opinion.satNeutral')) + ctx.T('opinion.align') * ctx.derive.polity.alignment(key) + sum((c.opinionGovMods ?? []).map(m => m.value)) }
/** The same Opinion as `opinionGov`, as its parts: [{kind: 'tier' | 'axis' | 'mod', id, value}]; they add up to it. */
export function opinionParts(ctx, key) {
  const c = cell(ctx, key), s = c.satisfaction ?? { subsistence: 1, comfort: 1, luxury: 1 }
  return [...['subsistence', 'comfort', 'luxury'].map(id => ({ kind: 'tier', id, value: ctx.T('opinion.perf') * (s[id] - ctx.T('opinion.satNeutral')) / 3 })),
    ...alignmentParts(ctx, key).map(([id, v]) => ({ kind: 'axis', id, value: ctx.T('opinion.align') * v })),
    ...(c.opinionGovMods ?? []).map(m => ({ kind: 'mod', id: m.id, value: m.value }))] }
/** What makes up a cell's shortfall in one need: [{id, value}], positive = worse. Their sum, clamped to [0, 1], is what `updateGrievance` accumulates.
 *  A need with no source in the game yet has only the `delivery` factor with `required` 0. */
export function needFactors(ctx, key, id) {
  const c = cell(ctx, key), n = ctx.ruleset.needs[id]
  if (n.kind === 'material') return [{ id: 'satisfaction', value: 1 - (c.satisfaction?.[n.tier] ?? 1) }]
  if (n.kind === 'fairness') return [{ id: 'fairnessGap', value: clamp01(ctx.derive.polity.fairnessGap(key) * ctx.T('fair.scale')) }, { id: 'fairnessMods', value: sum((c.fairnessMods ?? []).map(m => m.value)), parts: c.fairnessMods ?? [] }, ...lawFactors(ctx, key, id)]
  const required = c.target?.[id] ?? 0, delivered = c.delivered?.[id] ?? 0, on = required > ctx.T('eps.need')
  const out = [{ id: 'delivery', value: on ? 1 - delivered / required : 0, required: on ? required : 0, delivered }]
  if (id === 'identity_autonomy') { const N = ctx.derive.nations, country = ctx.derive.worldmap?.regionOwner(c.region)
    out.push({ id: 'nonTitular', value: N?.nonTitularCost?.(key) ?? 0 },             // a non-titular Nation's cost (Nations: size x concentration x titular.cost; 0 while the key is 0)
      { id: 'suppression', value: N?.suppressionCost?.(key) ?? 0 },                   // the mandatory cost of suppressing the cell's Nation (nations/policy.js)
      { id: 'titularEase', value: -(N?.titularIdentityEase?.(key) ?? 0) },            // Identity+ of a titular Nation, only while its cultural need is delivered (nations/needs.js; 0 while titular.identity is 0)
      { id: 'assemblyClaim', value: claimsAssembly(ctx, key) ? sayKey(ctx, 'assembly.claim') : 0 },      // a regional seat with no assembly to sit in (say.js)
      { id: 'accommodation', value: -(N?.accommodationEase?.(key) ?? 0) })            // accommodation eases it
    if (country) out.push({ id: 'dependency', value: ctx.derive.countries?.dependencyStrain?.(country) ?? 0 }) }      // a dependency its subject is unhappy with (countries/standing.js)
  if (id === 'security') out.push({ id: 'war', value: clamp01(c.warHarm ?? 0) + (ctx.derive.war?.occupiedShare?.(key) ?? 0), harm: clamp01(c.warHarm ?? 0) })          // war-attributable grievance (also read back as the Exhaustion readout)
  out.push(...lawFactors(ctx, key, id))
  return out }
export function compliance(ctx, key) {
  const c = cell(ctx, key), vol = Math.min(1, sigmoid(ctx.T('opinion.k') * ctx.derive.polity.opinionGov(key)) + oathCompliance(ctx, key))
  const grant = ctx.derive.administration.controlGrant(key) * controlReach(ctx, key), inv = (1 - Math.exp(-grant / (ctx.T('compliance.controlPerCapita') * Math.max(1, c.population)))) * courtReach(ctx, key)
  const obey = c.disobeyMods?.length ? 1 - clamp01(sum(c.disobeyMods.map(m => m.value))) : 1      // the Government set aside a decision that bound it (behaviour.js, breakLaw)
  return { voluntary: vol * obey, involuntary: inv * obey, total: Math.min(1, vol + inv) * obey } }
export const questions = ctx => claimsIn(ctx, Object.entries(ctx.state.polity.cells))      // recomputed every read; independent of the Government slate
/** The same for the cells of one Country, in the same order: for a reader that asks about one Country only. */
export const claimsOf = (ctx, country) => claimsIn(ctx, cellsOfCountry(ctx, country))
function claimsIn(ctx, cells) {
  const out = [], needs = Object.entries(ctx.ruleset.needs)
  for (const [k, c] of cells) { const comp = ctx.derive.polity.compliance(k).total
    for (const [id, n] of needs) { const g = c.grievance?.[id] ?? 0; if (g > comp) { const gap = g - comp
      out.push({ key: `${k}|${id}`, cell: k, need: id, gap, tier: n.class === 'existential' && gap > ctx.T('tier.existential') ? 'existential' : gap > ctx.T('tier.structural') ? 'structural' : 'routine' }) } } }
  return out }
/** The Questions the Government sees (kb Grouping / Faction computation): ONE per (Country, issue), raised by the faction of all the Country's cells with a live claim on that issue (`questions`), which may be one cell.
 *  `cells` is ordered by contribution = gap x Weight (x the Petition multiplier); the name is the issue and the three biggest contributors. Derived, never stored. */
const TIER_RANK = { existential: 0, structural: 1, routine: 2, request: 3 }
export const factionQuestions = ctx => factionsOf(ctx, ctx.derive.polity.questions(), (country, need) => `${country}|${need}`)
/** `factionQuestions` of one Country. */
export const questionsOf = (ctx, country) => factionsOf(ctx, ctx.derive.polity.claimsOf(country), (c, need) => `${c}|${need}`)
function factionsOf(ctx, claims, keyOf) {
  const by = new Map()
  for (const q of claims) { const country = countryOf(ctx, q.cell), key = keyOf(country, q.need)
    let f = by.get(key); if (!f) by.set(key, f = { key, country, need: q.need, members: [] })
    const weight = ctx.derive.polity.weight(q.cell), petition = !!ctx.derive.polity.right(q.cell, 'Petition')
    f.members.push({ cell: q.cell, gap: q.gap, weight, petition, tier: q.tier, share: q.gap * weight * (petition ? ctx.ruleset.tuning?.['queue.petitionMult']?.value ?? 1 : 1) }) }
  return [...by.values()].map(({ key, country, need, members }) => {
    members.sort((a, b) => b.share - a.share || (a.cell < b.cell ? -1 : 1))
    const weight = sum(members.map(m => m.weight)), cells = members.map(m => m.cell)
    return { key, country, need, cells, members, weight, priority: sum(members.map(m => m.share)), petition: members.some(m => m.petition),
      gap: weight > 0 ? sum(members.map(m => m.gap * m.weight)) / weight : Math.max(...members.map(m => m.gap)),
      tier: members.reduce((t, m) => (TIER_RANK[m.tier] < TIER_RANK[t] ? m.tier : t), members[0].tier), name: factionName(need, cells) } }) }
/** REQUESTS (kb Requests, designer 2026-12-27): what people would like better although they comply. ONE per (Country, need) without a live Question on that need, raised by the cells whose grievance is at least `request.min` but not above
 *  their compliance. Shaped like a Question (tier 'request', key `country|need|request`, `gap` = the grievance itself), but it has no momentum, no rung and no penalty: only a debate may take it up. Derived, never stored. */
export const REQUEST_MIN = 0.1      // placeholder; tuning `request.min`
export function requests(ctx) {
  const min = ctx.ruleset.tuning?.['request.min']?.value ?? REQUEST_MIN, pressed = new Set(ctx.derive.polity.factionQuestions().map(q => q.key)), claims = []
  for (const [k, c] of Object.entries(ctx.state.polity.cells)) { const country = countryOf(ctx, k), asks = Object.keys(ctx.ruleset.needs).filter(id => (c.grievance?.[id] ?? 0) >= min && !pressed.has(`${country}|${id}`)); if (!asks.length) continue
    const comp = ctx.derive.polity.compliance(k).total
    for (const id of asks) if (c.grievance[id] <= comp) claims.push({ cell: k, need: id, gap: c.grievance[id], tier: 'request' }) }
  claims.push(...assemblyClaims(ctx))                       // a regional seat claims an assembly to sit in (say.js)
  claims.push(...seatWishes(ctx))                           // an Assembly or a Council nobody sits in (say.js)
  claims.push(...demobClaims(ctx))                          // in peace the levied ask to go home (demobilize.js)
  return factionsOf(ctx, claims, (country, need) => `${country}|${need}|request`) }
/** Everything that can be debated: the Questions, then the Requests, then the laws an assembly has under consideration. */
export const topics = ctx => [...ctx.derive.polity.factionQuestions(), ...ctx.derive.polity.requests(), ...(ctx.derive.administration?.bills?.() ?? [])]
/** One topic by its key (undefined = not live). A key tells what it belongs to, so a Question is found without working out every Request. */
export const topic = (ctx, key) => (key ? ctx.derive.polity.questionsOf(key.split('|')[0]).find(q => q.key === key) : undefined) ?? (key?.endsWith('|request') ? ctx.derive.polity.requests().find(q => q.key === key) : undefined) ?? (ctx.derive.administration?.bills?.() ?? []).find(q => q.key === key)
export const cellLabel = k => k.split('|').join(' ')
export const factionName = (need, cells) => `${need.replaceAll('_', ' ')}: ${cells.slice(0, 3).map(cellLabel).join(', ')}${cells.length > 3 ? ` +${cells.length - 3} more` : ''}`
export const politySvc = { rightsHeld, lawPrestige, claimsOf, questionsOf, factionQuestions, requests, topics, topic, duty, seatsMark, right, marketAccess, canLend, awareness, urbanization: urbanizationOf, prestige, weight, fairnessGap, fairnessTotals, opinionGov, opinionParts, needFactors, compliance, questions, pressure }
