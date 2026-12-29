// war/rebelPeace.js — rebels whose home Country is occupied to the last province dictate a peace (war__kb, Rebel Peace Conference, Rule 46d; designer 2026-12-29). Derived only; Diplomacy opens the conference (`pressRebels`).
import { resolveEntry, covers } from '../../kernel/scope.js'
import { scopeCtx } from '../administration/module.js'
import { provincesOfCountry } from '../worldmap/regions.js'
import { checkInternalTerm, concessionValue, members } from './internal.js'
const W = ctx => ctx.state.war

/** Land with less than this share of the Country's people, such as a new settlement, does not save a Government from its rebels. */
const EMPTY = 0.01
/** `isFoe(occupier)` holds for every province of the Country that counts. */
function overrun(ctx, country, isFoe) {
  const P = ctx.state.world.provinces, all = provincesOfCountry(ctx, country), free = all.filter(p => !isFoe(W(ctx).occupations[p]?.occupier)), pop = ps => ps.reduce((s, p) => s + (P[p].population ?? 0), 0), people = pop(all)
  return all.length > free.length && (!free.length || (people > 0 && pop(free) < EMPTY * people)) }

/** Someone else holds every province of the Country, whoever it is and in whatever war, and the bloc holds at least one of them. */
export function homeLost(ctx, bloc) {
  return bloc.status === 'active' && overrun(ctx, bloc.country, o => o && o !== bloc.country) && provincesOfCountry(ctx, bloc.country).some(p => W(ctx).occupations[p]?.occupier === bloc.id) }

/** The laws rebels of each need ask for, the most usual first: the Rights and Duties among the usual demands (internal_politics__kb, Usual demands). */
const ASKS = {
  subsistence: ['Taxation', 'Requisition', 'Corvee', 'MarketAccess'], comfort: ['Taxation', 'Requisition', 'MarketAccess'], luxury: ['Taxation', 'ForeignTradeAccess', 'TariffExemption'],
  identity_autonomy: ['LocalJurisdiction', 'MarriageAutonomy'], fairness: ['Taxation', 'Corvee', 'RoadWork', 'Requisition', 'Levy', 'Petition'], security: ['Hospitality', 'Levy', 'LegalImmunity', 'Retinue'],
  excellence: ['SkilledLabourPermissions', 'SkilledLabourDuty', 'EstateMobility'], purpose_meaning: ['SkilledLabourPermissions', 'SkilledLabourDuty', 'EstateMobility'], solidarity: ['MovementAutonomy', 'MarriageAutonomy', 'Corvee', 'LoyaltyOath'],
  faith_cosmology: ['LegalImmunity', 'LoyaltyOath'], superiority: ['LegalImmunity', 'Retinue', 'TariffExemption'], pleasure: ['TariffExemption', 'Hospitality'] }
/** As in the usual demands: half of a Duty, a quarter more of a sized Right. */
const LIGHTER = 0.5, MORE = 0.25
const half = v => (typeof v === 'number' ? Math.floor(v * LIGHTER * 100 + 1e-9) / 100 : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, half(x)])) : false)

/** The terms the rebels of this internal war put on the table: their demands, or their own Country when they want out or when no law could give them anything. null while the home Country still holds land. */
export function rebelTerms(ctx, warId) {
  const w = W(ctx).wars.find(x => x.id === warId), bloc = w && W(ctx).blocs?.[w.b]; if (!bloc || !homeLost(ctx, bloc)) return null
  // rebels who hold the whole home Country by themselves have nobody to leave: they ask for laws, or for nothing
  const secede = overrun(ctx, bloc.country, o => o === bloc.id) ? null : [{ kind: 'Secession', class: 'obligatory' }]; if (secede && bloc.goal === 'independence') return secede
  const ms = members(ctx, bloc); if (!ms.length) return secede
  const keys = ms.map(c => c.key).sort(), scope = { kind: 'group', cells: keys }, law = ctx.state.polity.law[bloc.country], sc = scopeCtx(ctx, bloc.country), out = []
  const add = entry => { const spec = { kind: 'Concession', class: 'obligatory', entry }; if (concessionValue(ctx, bloc, [entry]) > 0 && checkInternalTerm(ctx, warId, spec, out).ok) out.push(spec) }
  for (const id of ASKS[bloc.need] ?? ASKS.fairness) {
    if (id === 'Requisition') { for (const e of law?.duties?.Requisition ?? []) if (e.value > 0 && keys.some(k => covers(e.scope, k, sc))) add({ kind: 'duties', id, scope: e.scope, value: half(e.value), ...(e.goods ? { goods: e.goods } : {}) }); continue }      // Requisitions add up: each law that reaches them is halved
    if (ctx.ruleset.duties?.[id]) { const now = ctx.derive.polity.duty(ms[0].key, id, 0), won = resolveEntry(law?.duties?.[id] ?? [], ms[0].key, sc); add({ kind: 'duties', id, scope, value: half(now), ...(won?.goods ? { goods: won.goods } : {}), ...(won?.pools ? { pools: won.pools } : {}) }); continue }
    const type = ctx.ruleset.rights?.[id]?.valueType, now = Number(ctx.derive.polity.right(ms[0].key, id)) || 0
    add({ kind: 'rights', id, scope, value: type === 'scalar' ? Math.min(1, now + MORE) : type === 'bitmask' ? 'all' : true }) }
  return out.length ? out : secede }
