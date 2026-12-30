// war/plans.js — Battle Plans (kb war__kb.md: Battle Plans; spec war__spec.md). The player assigns armies to a plan and the plan moves them; a manual move order comes first.
// `war.plans[id] = {id, owner, objective, target, setting, name?}`; membership is `army.plan`. All numbers are placeholders.
import { findPath, bfsDistance, breachRoute } from './graph.js'
import { atWar, armyStrength } from './step.js'
import { mergeInto, canJoin } from './formation.js'
export const OBJECTIVES = ['defend', 'defend_country', 'screen_plan', 'capture_province', 'capture_region', 'capture_country', 'eliminate']
/** `defend` and `capture_region` take one Region id or `{regions:[...]}`. */
export const targetRegions = t => (typeof t === 'string' ? [t] : t?.regions ?? [])
/** `capture_country` takes one Country id or `{countries:[...]}`. */
export const targetCountries = t => (typeof t === 'string' ? [t] : t?.countries ?? [])
/** The Countries a `defend_country` plan protects: `{countries:[...]}`; none named = the owner. */
export const defendedCountries = plan => (plan.target?.countries?.length ? plan.target.countries : [plan.owner])
/** ratio: own / enemy strength needed to attack; stance: given to every Contingent the plan controls. */
export const SETTINGS = { aggressive: { ratio: 0.8, stance: 'aggressive' }, balanced: { ratio: 1.1, stance: 'balanced' }, cautious: { ratio: 1.5, stance: 'cautious' } }
export const PLAN_NAME_MAX = 40
/** The name the player gave, else a number from the id. */
export const planName = p => p.name || `Battle plan ${String(p.id).split('.').pop()}`
const W = ctx => ctx.state.war, P = ctx => ctx.state.world.provinces
const near = (ctx, p) => ctx.derive.worldmap.neighbors(p)
const ctrl = (ctx, p) => W(ctx).occupations[p]?.occupier ?? P(ctx)[p]?.owner
const regionOf = (ctx, p) => ctx.state.world.regionSnapshot.assignment[p]
const ids = list => [...list].sort()

/** Everyone `me` has a war with that has not ended, a declared one included: Countries and rebel blocs. */
export const enemiesOf = (ctx, me) => ids(new Set((W(ctx).wars ?? []).filter(w => w.ended == null && (w.a === me || w.b === me)).map(w => (w.a === me ? w.b : w.a))))
function targetProblem(ctx, me, id, objective, target) {
  const isRegion = r => ctx.derive.worldmap.regionProvinces(r)?.length > 0, regions = targetRegions(target)
  // An attack names only enemies. What the plan aimed at before may stay when the war is over: the plan then waits.
  const old = W(ctx).plans?.[id], foes = new Set(enemiesOf(ctx, me)), hostile = p => foes.has(P(ctx)[p]?.owner) || foes.has(ctrl(ctx, p)), peace = 'you are not at war with them'
  const keptCountry = c => ['capture_country', 'eliminate'].includes(old?.objective) && targetCountries(old.target).includes(c), keptRegion = r => old?.objective === 'capture_region' && targetRegions(old.target).includes(r)
  if (objective === 'defend') return regions.length && regions.every(r => ctx.derive.worldmap.regionOwner(r) === me) ? null : 'defend needs your own Regions'
  if (objective === 'defend_country') return target == null || (target.countries?.length && target.countries.every(c => c === me || ctx.state.countries[c])) ? null : 'name the Countries to defend'
  if (objective === 'screen_plan') return target !== id && String(target).startsWith(`bp.${me}.`) ? null : 'pick another of your plans'
  if (objective === 'capture_province') { if (!P(ctx)[target]) return 'no such province'; return hostile(target) || ctrl(ctx, target) === me || (old?.objective === objective && old.target === target) ? null : peace }
  if (objective === 'capture_region') { if (!regions.length || !regions.every(isRegion)) return 'no such Region'; return regions.every(r => keptRegion(r) || ctx.derive.worldmap.regionProvinces(r).some(hostile)) ? null : peace }
  if (objective === 'capture_country') { const cs = targetCountries(target); if (!cs.length || cs.some(c => c === me || !ctx.state.countries[c])) return 'pick at least one other Country'; return cs.every(c => foes.has(c) || keptCountry(c)) ? null : peace }
  const { countries = [], regions: within = [] } = target ?? {}
  if (!countries.length || !countries.every(c => c !== me && (ctx.state.countries[c] || W(ctx).blocs?.[c]))) return 'pick at least one enemy'
  if (!countries.every(c => foes.has(c) || keptCountry(c))) return peace
  return within.every(isRegion) ? null : 'no such Region' }

export function registerPlanActions(reg) {
  const no = reason => ({ ok: false, reasons: [reason] })
  const own = (ctx, a) => String(a.params?.planId).startsWith(`bp.${a.actor.country}.`)
  const base = { module: 'war', class: 'dial', gateDomain: () => null, defaultVisibility: 'covert', costs: () => [] }
  reg.register({ ...base, id: 'setBattlePlan',
    validate: (ctx, a) => { const { planId, objective, target, setting, name } = a.params ?? {}
      if (!own(ctx, a)) return no('not your plan'); if (!OBJECTIVES.includes(objective) || !SETTINGS[setting]) return no('unknown objective or setting')
      if (name !== undefined && !(typeof name === 'string' && name.trim().length <= PLAN_NAME_MAX)) return no(`a name has at most ${PLAN_NAME_MAX} letters`)
      const bad = targetProblem(ctx, a.actor.country, planId, objective, target); return bad ? no(bad) : { ok: true } },
    // `name` left out keeps the name the plan has; an empty one drops it.
    apply: (ctx, a) => { const { planId: id, objective, target, setting } = a.params, plans = (W(ctx).plans ??= {}), name = (a.params.name ?? plans[id]?.name ?? '').trim()
      plans[id] = { id, owner: a.actor.country, objective, target, setting, ...(name ? { name } : {}) } } })
  // The plan may be created in the same turn, so it is not required to exist: an army naming a missing plan is simply not controlled.
  reg.register({ ...base, id: 'assignBattlePlan',
    validate: (ctx, a) => (W(ctx).armies[a.params?.armyId]?.owner === a.actor.country && (a.params.planId === null || own(ctx, a)) ? { ok: true } : no('not your army or plan')),
    apply: (ctx, a) => { const ar = W(ctx).armies[a.params.armyId]; if (!ar) return
      if (ar.plan && !a.params.planId) release(ctx, ar)
      if (a.params.planId) { ar.plan = a.params.planId; delete ar.merge } else delete ar.plan } })
  // Merge order: the armies march to `at` and join on the way whenever two of them meet.
  reg.register({ ...base, id: 'orderMerge',
    validate: (ctx, a) => { const { armyIds, at } = a.params ?? {}
      if (!Array.isArray(armyIds) || new Set(armyIds).size < 2 || armyIds.some(x => W(ctx).armies[x]?.owner !== a.actor.country)) return no('pick at least two of your armies')
      if (!P(ctx)[at]) return no('pick the province to merge in')
      return armyIds.every(x => findPath(ctx, W(ctx).armies[x].position, at, W(ctx).armies[x])) ? { ok: true } : no('an army has no passable route there') },
    apply: (ctx, a) => { const { armyIds, at } = a.params, group = `m.${armyIds.slice().sort()[0]}.${ctx.state.meta.turn}`
      for (const x of armyIds) { const ar = W(ctx).armies[x]; if (!ar) continue; delete ar.manual; ar.merge = { group, at }; march(ctx, ar, at) } } })
  reg.register({ ...base, id: 'cancelMerge',
    validate: (ctx, a) => (W(ctx).armies[a.params?.armyId]?.owner === a.actor.country && W(ctx).armies[a.params.armyId].merge ? { ok: true } : no('no merge order')),
    apply: (ctx, a) => { const ar = W(ctx).armies[a.params.armyId]; if (ar) { delete ar.merge; march(ctx, ar, null) } } })
  reg.register({ ...base, id: 'deleteBattlePlan',
    validate: (ctx, a) => (own(ctx, a) ? { ok: true } : no('not your plan')),
    apply: (ctx, a) => { delete W(ctx).plans?.[a.params.planId]
      for (const ar of Object.values(W(ctx).armies)) if (ar.plan === a.params.planId) { release(ctx, ar); delete ar.plan } } }) }

const setStance = (ctx, army, stance) => { for (const u of army.units) if (W(ctx).units[u]) W(ctx).units[u].stance = stance }
/** An army leaving a plan stops where it is (unless it is on a manual order) and returns to Balanced. */
function release(ctx, ar) { setStance(ctx, ar, 'balanced'); if (!ar.manual) march(ctx, ar, null) }
/** Same effect as `orderMove`: a changed next step costs this turn's movement. `to` null or the current province = halt. Returns false when there is no way there. */
function march(ctx, ar, to) {
  if (!to || to === ar.position) { ar.path = []; ar.destination = null; delete ar.rerouteFrom; return }
  if (ar.destination === to && ar.path?.length) return
  const path = findPath(ctx, ar.position, to, ar); if (!path) return false
  const heading = ar.rerouteFrom ?? ar.path?.[0]; ar.destination = to; ar.path = path
  if (heading !== undefined && path[0] !== heading) ar.rerouteFrom = heading; else delete ar.rerouteFrom }

/** Fortresses close every way to `to`: the army goes before the nearest one and reduces it (step.js, `fortSieges`). */
function breach(ctx, ar, to) {
  const front = breachRoute(ctx, ar, [to], { cost: ctx.T('war.siege.turns'), foe: c => atWar(ctx, ar.owner, c) })?.front; if (!front) return
  march(ctx, ar, front); if (ar.position === front) ar.breach = true }

const distance = (ctx, from, to) => bfsDistance(ctx, from, p => p === to)?.distance ?? Infinity
/** Nearest of `list` by one breadth-first search; an unreachable list falls back to its first id. */
const closest = (ctx, from, list) => { if (!list.length) return undefined; const set = new Set(list); return bfsDistance(ctx, from, p => set.has(p))?.province ?? ids(list)[0] }
const isLand = (ctx, p) => P(ctx)[p] && P(ctx)[p].terrain !== 'Sea'
/** The provinces a plan is about. */
function area(ctx, plan) {
  if (plan.objective === 'defend_country') { const of = new Set(defendedCountries(plan)); return ids(Object.keys(P(ctx)).filter(p => of.has(P(ctx)[p].owner) && isLand(ctx, p))) }
  if (plan.objective === 'capture_country') { const of = new Set(targetCountries(plan.target)); return ids(Object.keys(P(ctx)).filter(p => of.has(P(ctx)[p].owner) && isLand(ctx, p))) }
  if (plan.objective === 'capture_province') return [plan.target]
  return ids([...new Set(targetRegions(plan.target).flatMap(r => ctx.derive.worldmap.regionProvinces(r)))]) }
/** Provinces of `land` next to owned land controlled by neither the owner nor a Country the plan defends. */
const borderOf = (ctx, plan, land) => { const friends = new Set([plan.owner, ...(plan.objective === 'defend_country' ? defendedCountries(plan) : [])])
  return land.filter(p => near(ctx, p).some(n => P(ctx)[n]?.owner && !friends.has(ctrl(ctx, n)))) }
/** Length of the front in provinces: defence = the threatened border; capture = the wanted provinces we already touch. */
export function frontLength(ctx, plan) {
  const me = plan.owner
  if (plan.objective === 'defend' || plan.objective === 'defend_country') return borderOf(ctx, plan, area(ctx, plan)).length
  if (plan.objective === 'capture_region' || plan.objective === 'capture_country') return area(ctx, plan).filter(p => ctrl(ctx, p) !== me && near(ctx, p).some(n => ctrl(ctx, n) === me)).length
  if (plan.objective === 'eliminate') return new Set(Object.values(W(ctx).armies).filter(o => plan.target.countries.includes(o.owner)).map(o => o.position)).size
  return 1 }
/** How many armies the plan keeps: 1 to `war.plan.maxArmies`, one per `war.plan.frontPerArmy` provinces of front. */
export const armiesWanted = (ctx, plan) => Math.max(1, Math.min(ctx.ruleset.tuning?.['war.plan.maxArmies']?.value ?? 3, Math.ceil(frontLength(ctx, plan) / (ctx.ruleset.tuning?.['war.plan.frontPerArmy']?.value ?? 4))))
/** Surplus armies of a plan join its strongest ones; returns the armies that stay separate. */
function consolidate(ctx, plan, free) {
  const want = armiesWanted(ctx, plan); if (free.length <= want) return free
  const order = [...free].sort((a, b) => armyStrength(ctx, b) - armyStrength(ctx, a) || a.id.localeCompare(b.id)), anchors = order.slice(0, want)
  for (const ar of order.slice(want)) {
    const here = anchors.find(x => x.position === ar.position)
    if (here && canJoin(ctx, ar, here)) { mergeInto(ctx, ar, here); continue }
    if (here) { march(ctx, ar, null); continue }                                   // same province, not yet closed up: wait
    const at = closest(ctx, ar.position, anchors.map(x => x.position)); march(ctx, ar, at) }
  return anchors.sort((a, b) => a.id.localeCompare(b.id)) }

/** Destination per army of one plan. `army` = the plan's armies free to move, `all` = every army of the plan (their strength counts together). */
function destinations(ctx, plan, free, all, plans) {
  const me = plan.owner, { ratio } = SETTINGS[plan.setting]
  const foes = Object.values(W(ctx).armies).filter(o => o.owner !== me && atWar(ctx, me, o.owner)).sort((a, b) => a.id.localeCompare(b.id))
  const strength = all.reduce((s, a) => s + armyStrength(ctx, a), 0)
  const at = p => foes.filter(o => o.position === p).reduce((s, o) => s + armyStrength(ctx, o), 0)
  const canTake = p => strength >= ratio * at(p)
  const each = f => free.map((ar, i) => [ar, f(ar, i)])
  const home = ar => ar.position
  /** Stand between `point` and the nearest threat; attack a threat beside that post if the ratio allows. */
  const screen = (ar, point) => {
    const ring = ids(near(ctx, point)), threats = foes.filter(o => distance(ctx, point, o.position) <= 2)
    if (!threats.length) return ring.find(p => ctrl(ctx, p) !== me && P(ctx)[p]) ? point : ring.includes(ar.position) ? ar.position : point
    const threat = closest(ctx, point, threats.map(o => o.position)), post = closest(ctx, threat, ring.filter(p => findPath(ctx, ar.position, p, ar))) ?? point
    return (near(ctx, post).includes(threat) || post === threat) && canTake(threat) ? threat : post }
  const stage = (ar, p) => closest(ctx, ar.position, near(ctx, p).filter(n => ctrl(ctx, n) === me)) ?? ar.position
  const march_on = (ar, p) => (ctrl(ctx, p) && atWar(ctx, me, ctrl(ctx, p)) && canTake(p) ? p : stage(ar, p))

  if (plan.objective === 'eliminate') { const { countries, regions = [] } = plan.target
    const targets = foes.filter(o => countries.includes(o.owner) && (!regions.length || regions.includes(regionOf(ctx, o.position))) && canTake(o.position)).map(o => o.position)
    return each(ar => closest(ctx, ar.position, targets) ?? home(ar)) }
  if (plan.objective === 'capture_province') { const p = plan.target
    return each(ar => (ctrl(ctx, p) === me ? p : march_on(ar, p))) }
  if (plan.objective === 'capture_region' || plan.objective === 'capture_country') {
    const land = area(ctx, plan), pending = land.filter(p => ctrl(ctx, p) !== me)
    if (!pending.length) return each((ar, i) => (land.length ? land[Math.floor(i * land.length / free.length)] : home(ar)))
    const lead = free[0]?.position
    const defended = pending.filter(p => at(p) > 0)
    if (defended.length && lead) { const p = closest(ctx, lead, defended); return each(ar => march_on(ar, p)) }      // concentrate on a defender
    const open = new Set(pending)                                                                              // undefended: spread out
    return each(ar => { const p = closest(ctx, ar.position, open.size ? [...open] : pending); open.delete(p); return march_on(ar, p) }) }
  if (plan.objective === 'defend' || plan.objective === 'defend_country') {
    const land = area(ctx, plan), reach = new Set(land)
    if (plan.setting === 'aggressive') for (const p of land) for (const n of near(ctx, p)) reach.add(n)
    const intruders = foes.filter(o => reach.has(o.position) && canTake(o.position)).map(o => o.position)
    const border = borderOf(ctx, plan, land), posts = border.length ? border : land
    return each((ar, i) => closest(ctx, ar.position, intruders) ?? (posts.length ? posts[Math.floor(i * posts.length / free.length)] : home(ar))) }
  if (plan.objective !== 'screen_plan' || !plans[plan.target]) return each(home)
  const leads = Object.values(W(ctx).armies).filter(a => a.plan === plan.target).sort((a, b) => a.id.localeCompare(b.id))
  return each((ar, i) => (leads.length ? screen(ar, leads[i % leads.length].position) : home(ar))) }

/** Start of step 4, before movement: each plan gives its free armies a destination and a stance. A manual move (`army.manual`) holds until it has arrived. */
export function runBattlePlans(ctx) {
  for (const ar of Object.values(W(ctx).armies)) if (ar.manual && !ar.path?.length) delete ar.manual
  const plans = W(ctx).plans ?? {}
  for (const id of ids(Object.keys(plans))) { const plan = plans[id]
    const all = Object.values(W(ctx).armies).filter(a => a.plan === id && a.owner === plan.owner).sort((a, b) => a.id.localeCompare(b.id))
    const goal = new Set(plan.objective.startsWith('capture') ? area(ctx, plan) : [])
    for (const ar of all) setStance(ctx, ar, SETTINGS[plan.setting].stance)
    const free = consolidate(ctx, plan, all.filter(a => !a.manual && !a.merge && !(W(ctx).sieges[a.position]?.besieger === a.owner && goal.has(a.position))))
    for (const [ar, to] of destinations(ctx, plan, free, all.filter(a => W(ctx).armies[a.id]), plans)) { delete ar.breach; if (march(ctx, ar, to) === false) breach(ctx, ar, to) } } }

/** Merge orders: any two armies of one order that share a province join (the weaker into the stronger); the rest keep marching to the meeting point. */
export function runMerges(ctx) {
  const groups = {}
  for (const ar of Object.values(W(ctx).armies)) if (ar.merge) (groups[ar.merge.group] ??= []).push(ar)
  for (const key of ids(Object.keys(groups))) { const list = groups[key].sort((a, b) => armyStrength(ctx, b) - armyStrength(ctx, a) || a.id.localeCompare(b.id))
    for (let i = 0; i < list.length; i++) for (let j = list.length - 1; j > i; j--) if (canJoin(ctx, list[j], list[i])) { mergeInto(ctx, list[j], list[i]); list.splice(j, 1) }
    for (const ar of list) if (list.length === 1 && ar.position === ar.merge.at) delete ar.merge; else march(ctx, ar, ar.merge.at) } }
