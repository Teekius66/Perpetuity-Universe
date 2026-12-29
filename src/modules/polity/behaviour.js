// polity/behaviour.js — acceptance, entitlement loss, gating hooks, cell action choice, factions.
import { still, once } from '../../kernel/still.js'
import { cellsOfCountry } from '../worldmap/regions.js'
import { domainsOfAct } from '../../engine/engine.js'
import { stance, approves } from '../../kernel/stance.js'
import { scopeCtx } from '../administration/module.js'
import { covers } from '../../kernel/scope.js'
import { parseCellKey } from '../../kernel/ids.js'
import { effectivePref } from './cellstate.js'
import { anyVeto, sayKey, vetoLevel } from './say.js'
const sum = a => a.reduce((s, x) => s + x, 0), clamp01 = x => Math.min(1, Math.max(0, x))
const cells = ctx => ctx.state.polity.cells
const countryOf = (ctx, k) => ctx.derive.worldmap.regionOwner(parseCellKey(k).region)

/** The highest rung of the cell's Questions (0 = none). While all cells decide, the rungs are gathered once. */
export function cellRung(ctx, key) {
  const by = once(ctx, 'polity.rungs', () => { const m = new Map(); for (const [k, v] of Object.entries(ctx.state.polity.rung ?? {})) { const c = k.slice(0, k.lastIndexOf('|')); m.set(c, Math.max(m.get(c) ?? 0, v)) } return m })
  return by.get(key) ?? 0 }
export function crisisSeverity(ctx, addresses, country) {            // read from live Question state, never stored as a global
  if (!addresses.length) return 0                                       // most acts answer no need: the Questions are not looked at
  const w = id => (ctx.ruleset.needs[id]?.class === 'existential' ? 1 : 0.5)
  return Math.max(0, ...(ctx.derive.polity.claimsOf ? ctx.derive.polity.claimsOf(country) : ctx.derive.polity.questions().filter(q => countryOf(ctx, q.cell) === country)).filter(q => addresses.includes(q.need)).map(q => clamp01(q.gap) * w(q.need))) }
export function acceptance(ctx, key, a, cost) { const p = acceptanceParts(ctx, key, a, cost); return clamp01(p.start + p.crisis + p.exposure + p.burden - p.treasury) }
/** The parts of `acceptance`, before it is held between 0 and 1. */
function acceptanceParts(ctx, key, a, cost) {
  const country = countryOf(ctx, key), addr = a.params?.addresses ?? [], c = cells(ctx)[key]
  const { impact } = ctx.registry.get(a.type), costs = cellsOfCountry(ctx, country).map(([k]) => impact?.(ctx, a, k)?.cost ?? 0), mean = sum(costs) / (costs.length || 1)
  const burden = (ctx.ruleset.tuning?.['war.standing.burden']?.value ?? 0) * (ctx.derive.war?.standingBurden?.(key) ?? 0)      // uncompensated standing-army cost borne by this cell (war/standing.js; 0 while off)
  const burdenShare = clamp01(0.5 * (cost + burden) / (mean + 1e-9)), g = ctx.state.admin.governments[country], alt = clamp01((g?.ledger ?? 0) / ((g?.ledger ?? 0) + ctx.T('acc.altScale')))
  return { start: ctx.T('acc.w0'), crisis: ctx.T('acc.crisis') * crisisSeverity(ctx, addr, country), exposure: ctx.T('acc.exposure') * Math.max(0, ...addr.map(n => c.grievance?.[n] ?? 0)), burden: ctx.T('acc.burden') * (1 - burdenShare), treasury: ctx.T('acc.alt') * alt } }
/** Why a cell approves of an act or refuses it, as parts of its stance (`stanceFns`): `pro` = what makes it let the act pass, `con` = what stands against it, [{id, value}] each, largest first; `need` = the sum of `con`, `gap` = what is missing for it to agree (0 = it agrees). */
export function stanceParts(ctx, a, key) {
  const { cost = 0, relief = 0 } = ctx.registry.get(a.type).impact?.(ctx, a, key) ?? {}, p = acceptanceParts(ctx, key, a, cost), align = alignment(ctx, key, ctx.registry.get(a.type).axisLoads), least = align > 0 ? ctx.T('stance.approve') / align : 0
  let pro = [['start', p.start], ['crisis', p.crisis], ['exposure', p.exposure], ['burden', p.burden]], con = [['treasury', p.treasury]]
  const good = sum(pro.map(x => x[1])), top = Math.min(good, 1 + p.treasury); pro = pro.map(([id, v]) => [id, good > 0 ? v * top / good : 0]); con = [['treasury', Math.min(p.treasury, good)]]      // acceptance stays between 0 and 1
  pro.push(['relief', relief], ['war', warLenience(ctx, key, a)]); con.push(['cost', cost]); if (least > 0) con.push(['least', least]); else if (least < 0) pro.push(['least', -least])
  const list = xs => xs.filter(([, v]) => v > 1e-9).map(([id, value]) => ({ id, value })).sort((x, y) => y.value - x.value), P = list(pro), C = list(con), need = sum(C.map(x => x.value)), agrees = align <= 0 && ctx.T('stance.approve') <= 0
  return { cell: key, pro: P, con: C, need, gap: agrees ? 0 : Math.max(0, need - sum(P.map(x => x.value))) } }
export function gateHolders(ctx, actor, domain) {                      // cells holding the covering Veto, weak or strong (privileges, not a parameter); a council seat has a voice, no Veto (designer 2026-12-28)
  const country = actor.country ?? countryOf(ctx, actor.key)
  return cellsOfCountry(ctx, country).map(([k]) => k).filter(k => vetoLevel(ctx, k, domain)).sort() }
export function stanceFns(ctx, type) {
  const t = ctx.registry.get(type)
  return { selfInterest: (key, a) => { const { cost = 0, relief = 0 } = t.impact?.(ctx, a, key) ?? {}; return acceptance(ctx, key, a, cost) + relief - cost + warLenience(ctx, key, a) },
           modifier: (key, a) => alignment(ctx, key, t.axisLoads) } }
/** Calls to arms: what the Veto over Military (`Veto.retinue`) stops besides laws on retinues. */
const TO_ARMS = new Set(['mobilize', 'fieldUnits', 'setStandingShare'])
/** While their Country is at war the holders of a Veto over Military let calls to arms pass more easily, the more so the better they think of the Government (designer 2026-12-29). */
const warLenience = (ctx, key, a) => { if (!TO_ARMS.has(a.type)) return 0
  const country = a.actor?.country ?? countryOf(ctx, key); return (ctx.state.war?.wars ?? []).some(w => w.a === country || w.b === country) && vetoLevel(ctx, key, 'retinue') ? sayKey(ctx, 'veto.warLenience') * clamp01((1 + ctx.derive.polity.opinionGov(key)) / 2) : 0 }
export const alignment = (ctx, key, loads) => Math.max(0, 1 + ctx.T('stance.align') * sum(Object.entries(loads ?? {}).map(([ax, sg]) => Math.sign(sg) * effectivePref(cells(ctx)[key], ax))))
export function entitlementLoss(ctx, holders, a) {                     // forced through Control: same acceptance function as any loss; no bespoke penalty
  const t = ctx.registry.get(a.type)
  for (const k of holders) imposeLoss(ctx, k, t.impact?.(ctx, a, k)?.cost ?? 0, a) }
/** Of the ignored holders, those with a weak Veto where no Council or Assembly speaks on the matter: no vote could have overridden them, and being passed over costs much less (designer 2026-12-28). */
export function mildVetoes(ctx, ignored, a) {
  const domains = domainsOfAct(ctx, a); if (!domains.length || domains.some(x => ctx.module('administration')?.votersFor?.(ctx, { ...a, answerOf: undefined }, x))) return []      // a debate on an Issue may have voters without a Council or Assembly
  return ignored.filter(k => k.includes('|') && domains.some(x => vetoLevel(ctx, k, x) === 'weak') && !domains.some(x => vetoLevel(ctx, k, x) === 'strong')) }
/** The Government forces its act through a Veto (designer 2026-12-28): huge unfairness for those whose Veto is ignored, less for every other holder of a strong Veto on any matter, a little less still for a weak one; cells without a Veto don't mind.
 *  Several acts of one turn on the same matter count once. Returns the other holders. */
export function overruleVeto(ctx, ignored, a) {
  const mild = new Set(mildVetoes(ctx, ignored, a)), least = sayKey(ctx, 'veto.force.mild'), easy = mild.size === new Set(ignored).size      // only weak Vetoes ignored: the other holders mind less too
  const country = a.actor.country ?? countryOf(ctx, a.actor.key), turn = ctx.state.meta.turn, id = `veto.${turn}.${ctx.registry.get(a.type).gateDomain?.(ctx, a) ?? ''}`, mine = new Set(ignored), others = []
  for (const [k, c] of cellsOfCountry(ctx, country)) { const level = mine.has(k) ? 'ignored' : anyVeto(ctx, k); if (!level) continue
    const value = sayKey(ctx, `veto.force.${level}`) * ((level === 'ignored' ? mild.has(k) : easy) ? least : 1), had = (c.fairnessMods ??= []).find(m => m.id === id); if (level !== 'ignored') others.push(k)
    if (had) had.value = Math.max(had.value, value); else c.fairnessMods.push({ id, value, decay: { kind: 'exp', rateKey: 'opinion.modDecay' }, turn, source: 'veto' }) }
  return others }
/** The Government sets aside a decision that was obligatory toward this cell: unlawful, so it feels wronged and obeys less for a while (`compliance`). */
export function breakLaw(ctx, k, source) {
  const c = cells(ctx)[k], turn = ctx.state.meta.turn, id = `unlawful.${turn}`, decay = { kind: 'exp', rateKey: 'opinion.modDecay' }; if ((c.disobeyMods ??= []).some(m => m.id === id)) return
  c.disobeyMods.push({ id, value: sayKey(ctx, 'assembly.disobey'), decay, turn, source }); (c.fairnessMods ??= []).push({ id, value: sayKey(ctx, 'assembly.unlawful'), decay: { ...decay }, turn, source: 'unlawful' }) }
/** One cell takes a loss of this size: a decaying Fairness modifier, as large as it is unaccepted. */
export function imposeLoss(ctx, k, cost, a) {
  { const acc = acceptance(ctx, k, a, cost), c = cells(ctx)[k]
    ;(c.fairnessMods ??= []).push({ id: `loss.${a.id}`, value: cost * (1 - acc) + ctx.T('eps.modifier'), decay: { kind: 'ctx', fn: 'lossDecay' }, turn: ctx.state.meta.turn, source: a.id, addresses: a.params?.addresses ?? [] }) } }
export const decayFns = { lossDecay: (ctx, mod) => {                   // read from CURRENT state, never from crisis age
  const live = (mod.addresses ?? []).length && ctx.derive.polity.questions().some(q => mod.addresses.includes(q.need))
  return live ? ctx.T('loss.decay.live') : (mod.addresses ?? []).length ? ctx.T('loss.decay.restored') : ctx.T('loss.decay.inForce') } }

/** Cells act. Available = permitted ∪ granted (held Right) ∪ defiance (capability). Chosen by the shared stance skeleton; rung gates availability. */
export const decideCellActions = ctx => still(ctx, () => decide(ctx))      // cells only propose here: owners, Regions and populations hold still
function decide(ctx) {
  const out = []
  for (const key of Object.keys(cells(ctx)).sort()) {
    const c = cells(ctx)[key]; c.defiance = {}; c.hoardFrac = 0                                      // commitments are re-decided every turn
    const rung = cellRung(ctx, key), inv = ctx.derive.polity.compliance(key).involuntary
    let best = null
    for (const t of ctx.registry.cellTypes()) {
      if ((t.minRung ?? 0) > rung) continue
      if (t.cellAvailability === 'granted' && ctx.derive.polity.right(key, t.requiresRight) !== true) continue
      const params = t.propose?.(ctx, key); if (!params) continue
      const a = { id: `c${ctx.state.meta.turn}.${key}.${t.id}`, actor: { kind: 'cell', key }, type: t.id, params }
      const forbidden = ctx.derive.polity.right(key, `Forbid.${t.id}`) === true
      const s = stance(key, a, ctx, { selfInterest: () => t.utility(ctx, key, params) * (forbidden ? 1 - inv : 1), modifier: () => alignment(ctx, key, t.axisLoads) })
      if (forbidden) a.params = { ...params, scale: 1 - inv }
      if (s > ctx.T('cell.minUtility') && (!best || s > best.s)) best = { a, s } }
    if (best) out.push(best.a) }
  return out }

/** Factions: derived per issue (need) at read time, never persisted. Estate groups merge across Nations unless their Preference alignment is below the fracture bound;
 *  within a Nation, Estate groups with aligned vectors form blocs. */
export function factions(ctx) {
  const qs = ctx.derive.polity.questions(), byIssue = {}
  for (const q of qs) (byIssue[q.need] ??= []).push(q)
  const dist = (a, b) => { const ax = new Set([...Object.keys(a ?? {}), ...Object.keys(b ?? {})]); return sum([...ax].map(x => Math.abs((a?.[x] ?? 0) - (b?.[x] ?? 0)))) / (ax.size || 1) }
  const out = []
  for (const [need, list] of Object.entries(byIssue)) {
    const mom = k => ctx.state.polity.momentum[`${k}|${need}`] ?? 0, w = k => ctx.derive.polity.weight(k)
    const groups = {}
    for (const q of list) { const { nation, estate } = parseCellKey(q.cell), country = countryOf(ctx, q.cell); (groups[`${country}|${estate}`] ??= []).push(q.cell) }
    const factions = []
    for (const [gk, members] of Object.entries(groups)) {                                      // 1: merge Estate cells across Nations, fracture by Nation when vectors are far apart
      const byNation = {}; for (const m of members) (byNation[parseCellKey(m).nation] ??= []).push(m)
      const nations = Object.keys(byNation), far = nations.length > 1 && dist(cells(ctx)[byNation[nations[0]][0]].pref, cells(ctx)[byNation[nations[1]][0]].pref) > -ctx.T('faction.fracture')
      if (far) for (const n of nations) factions.push({ estate: gk.split('|')[1], country: gk.split('|')[0], nations: [n], cells: byNation[n] })
      else factions.push({ estate: gk.split('|')[1], country: gk.split('|')[0], nations, cells: members }) }
    const blocs = []                                                                          // 2: cross-Estate blocs by alignment (per country)
    for (const f of factions) { const prefOf = ff => cells(ctx)[ff.cells[0]].pref
      const home = blocs.find(b => b.country === f.country && b.factions.every(o => 1 - dist(prefOf(o), prefOf(f)) >= ctx.T('faction.align') - 1))
      if (home) home.factions.push(f); else blocs.push({ country: f.country, factions: [f] }) }
    for (const b of blocs) { const ks = b.factions.flatMap(f => f.cells), tw = sum(ks.map(w)) || 1
      out.push({ need, country: b.country, estates: [...new Set(b.factions.map(f => f.estate))], cells: ks, weight: tw, momentum: sum(ks.map(k => w(k) * mom(k))) / tw, fullNation: b.factions.length > 1 }) } }
  return out }
