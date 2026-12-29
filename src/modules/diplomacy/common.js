// diplomacy/common.js — vocabulary shared by the Diplomacy files (diplomacy__kb, admin_war_diplomacy__spec §5).
export const TIERS = ['Grievance', 'Rights', 'Sovereignty', 'Existential']
export const rank = t => TIERS.indexOf(t) + 1                                   // 0 = no CB at all
export const ALLIANCE_TIERS = ['Guarantee', 'BenevolentNeutrality', 'Defensive', 'Coalition', 'StandingOffensive']
export const NON_AGGRESSION = ['BenevolentNeutrality', 'Defensive', 'StandingOffensive']      // mutual non-aggression (Confederation members too)
export const KINDS = ['Sanction', 'Dependency', 'Alliance', 'Confederation', 'Cooperation', 'Merger', 'MilitaryAccess', 'Demand']      // MilitaryAccess (2026-12-13): `grantor` lets the other party's supply pass through; Merger (2026-11-29): executes once, leaves a record with status 'executed' (merger.js)
export const D = ctx => ctx.state.diplomacy
export const countryIds = ctx => Object.keys(ctx.state.countries)
/** The treaties in force. Do not edit the list: while the AI plans (`ctx._plan`) it is made once. */
export function treatiesOf(ctx) {
  const plan = ctx._plan; let l = plan?.get('treaties'); if (l) return l
  l = D(ctx).treaties.filter(t => t.status === 'active'); plan?.set('treaties', l); return l }
export const pairKey = (observer, subject) => `${observer}>${subject}`
/** A coalition action is an action by a member of a Coalition treaty that falls under its goal (`against`). */
export const inCoalitionAgainst = (ctx, actor, target) => treatiesOf(ctx).some(t => t.kind === 'Alliance' && t.tier === 'Coalition' && t.against === target && t.parties.includes(actor))
export const partiesOf = t => (t.kind === 'Sanction' ? [...t.imposers, t.target] : t.kind === 'Dependency' ? [t.overlord, t.subject] : t.parties)
/** The other party of a two-sided treaty. */
export const treatyPartner = (t, c) => t.parties.find(x => x !== c)
export const isCountry = (ctx, id) => !!ctx.state.countries[id] && ctx.state.countries[id].dissolved === undefined && !ctx.state.countries[id].landless      // a dissolved Country is nobody's counterpart, nor is one that never holds land (an observer)
export const sum = a => a.reduce((s, x) => s + x, 0)
export const clamp01 = x => Math.min(1, Math.max(0, x))
export function makeDiplomacyState(relations = {}) {
  const treaties = (relations.treaties ?? []).map((t, i) => ({ id: `tr${i}`, status: 'active', since: 0, axes: [], ...structuredClone(t) }))
  for (const c of relations.confederations ?? []) treaties.push({ id: `tr${treaties.length}`, kind: 'Confederation', status: 'active', since: 0, parties: [...c.parties], axes: structuredClone(c.axes ?? []) })
  return { treaties, cbs: [], leverage: {}, covert: [], grants: [], proposals: [], negotiations: {}, recognition: {}, claims: structuredClone(relations.claims ?? []) } }      // negotiations (2026-12-01): sessions by id (negotiation.js)
