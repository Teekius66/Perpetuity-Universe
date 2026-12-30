// war/mobilization.js — standing_share, Mobilize and Demobilize (kb war__kb.md: Levy, Standing Army and Mobilization; spec war__spec.md). Alpha shape, (spec decision) awaiting OK:
//  - `standing_share` is a dial: entries {scope, value, declaredTurn, seq} per Country in `state.war.standing[country]`, most specific scope wins (kernel `resolveEntry`), silent = 0.
//  - Mobilize{scope: cell | Region | Empire, share?, willing?, at?}: `willing` = only cells that answer the call; each covered cell contributes `share` (1 if not given) of what is left of its levy (army-pool labour x (1 - its Corvee Duty) x its Levy Duty x involuntary compliance, less its men under arms), per Army pool, limited by Cold Weapons in its Region
//    (`war.field.goodsPerMan`, as fieldUnits). One army per Region at the muster point (`at`, else the province with the most people of the first covered cell's Nation). Per cell and pool one `standing` Contingent
//    (share = standing_share) and one `levy` Contingent (the rest); a Contingent is one pool x one origin cell. A silent Levy Duty (`war.levy.default` 0) means no obligation.
//  - Demobilize{scope}: the covered cells' levy units of the Country go; their labour returns at once (wounded included); empty armies are removed. Standing units stay.
//  - Not built: the standing upkeep paid by the origin cell and the Government's subsidy (the multiplier applies to the military goods demand, see kinds.js), the cell-petition route, templates (`templateId`).
import { resolveEntry, cellsCovered, covers, SPECIFICITY } from '../../kernel/scope.js'
import { scopeCtx } from '../administration/module.js'
import { regionStock, takeRegionStock } from './stock.js'
import { unitKind } from './kinds.js'
import { armorParamOk } from './armor.js'
import { getTemplate, autoSort } from './templates.js'
import { fieldablePools, needsWeapons } from './pools.js'
import { bonds, partOf, serfShare, serfsOf, suzerainsOf } from '../polity/standIn.js'
import { dutySize } from '../polity/lawEffects.js'
const sum = a => a.reduce((s, x) => s + x, 0), clamp01 = x => Math.min(1, Math.max(0, x))
export const MOBILIZE_DEFAULTS = { 'war.levy.default': 0, 'war.contingent.minShare': 0.1 }
const TK = (ctx, k) => ctx.ruleset?.tuning?.[k]?.value ?? MOBILIZE_DEFAULTS[k]
const cells = ctx => ctx.state.polity.cells
const armyPools = fieldablePools            // the six Army pools and the Mage pool (Meteomancy/Theurgy labour that fields)
const SCOPES = ['cell', 'region', 'empire']

/** Is the cell one of those a Veto kept out of this order on standing troops? (Older orders name whole Regions.) */
const sparedBy = (e, key) => !!e.except?.some(x => x === key || x === key.split('|')[2])
export function standingShare(ctx, key) {
  const c = cells(ctx)[key]; if (!c) return 0
  const country = ctx.derive.worldmap.regionOwner(c.region), won = resolveEntry((ctx.state.war?.standing?.[country] ?? []).filter(e => !sparedBy(e, key)), key, scopeCtx(ctx, country)), v = won?.kept?.[key] ?? won?.value      // `kept` = the share of a cell of which a Veto kept back only a part
  return v === undefined ? 0 : clamp01(Number(v) || 0) }
export const scopeValid = scope => Boolean(scope && SCOPES.includes(scope.kind) && (scope.kind !== 'cell' || (scope.nation && scope.estate && scope.region)) && (scope.kind !== 'region' || scope.region))
/** Whose Veto over Military counts on a call to arms: a cell speaks for itself and for the cells that owe it Corvee, for nobody else (designer 2026-12-30). `a.within` = the one cell the act is judged for. */
export const speaksFor = (ctx, holder, key) => holder === key || suzerainsOf(ctx, key).includes(holder)
export const vetoOverMen = (ctx, a, holder) => { if (a.within) return speaksFor(ctx, holder, a.within); const scope = a.params?.scope; if (!scope) return true
  const sc = scopeCtx(ctx, a.actor.country); return covers(scope, holder, sc) || serfsOf(ctx, holder).some(k => covers(scope, k, sc)) }
/** How much of a cell (0..1) those who refuse keep at home: all of themselves, and of a serf the share that is theirs (designer 2026-12-30: a serf may have several suzerains; proposed). */
export const heldBack = (ctx, a, key, holders) => (holders.includes(key) ? 1 : Math.min(1, sum(holders.map(h => serfShare(ctx, h, key)))))
/** The cells a call to arms can take men from, those sent in a suzerain's place included: each is judged by itself, and a refusal keeps only the refusing cell and its share of its serfs at home. */
export const calledMen = (ctx, a) => { const { scope, willing } = a.params, keys = calledOn(ctx, a.actor.country, scope, willing === true), serving = underArms(ctx), subs = standIns(ctx), has = o => Object.values(o.pools).some(n => n > 0)
  return [...new Set([...keys.filter(key => has({ pools: generation(ctx, key, serving, subs) })), ...levyCall(ctx, keys, serving, subs, willing === true).filter(has).map(o => o.key)])].sort() }
export const covered = (ctx, country, scope) => cellsCovered(scope, scopeCtx(ctx, country)).sort()
/** Does the cell answer a call-up? Not while it withholds its Duties or is in revolt. (Refusal by a Veto over Military is the gate's: it speaks for the cell and for those who owe it Corvee.) */
export const answersCall = (ctx, key) => { const c = cells(ctx)[key]; return !((c.defiance?.duty ?? 0) > 0 || c.flags?.rebel) }
/** The cells an order calls on: all it covers, or with `willing` only those that answer. */
export const calledOn = (ctx, country, scope, willing = false) => (willing ? covered(ctx, country, scope).filter(k => answersCall(ctx, k)) : covered(ctx, country, scope))
/** The part of a cell's trained men a call-up can count on: those its forced labour holds do not go to war (designer 2026-12-29). */
export const levyPool = (ctx, key) => 1 - dutySize(ctx, key, 'Corvee')

/** Generation (kb war__kb.md: Contingents and Army Composition, Generation; spec decision on the inputs, awaiting OK nothing: confirmed 2026-12-12).
 *  mobilized_total(cell)  = floor(Levy Duty x involuntary compliance x (1 - Corvee Duty) x (the cell's FREE Army labour, all pools together, + its men already under arms)) - those men, never below 0:
 *                           repeated orders together never call up more than the full levy (designer 2026-12-27)
 *  pool_share(cell, p)    = labour[p] / sum of the cell's Army-pool labour           (the pools it actually generates; the Retinue boost is already inside, see retinue.js)
 *  contribution(cell, p)  = mobilized_total x pool_share; a Contingent exists iff contribution >= war.contingent.minShare x mobilized_total, or p is exempt (Artillery, Siege Corps, Mages)
 *  A share under the threshold is simply not deployed: those people stay in production. A pool cannot give more than its own free labour.
 *  Returns {pool: men} for the pools that deploy. */
export const MIN_SHARE_EXEMPT = ['Artillery', 'Siege Corps', 'Meteomancy/Theurgy']      // the last is the Mage pool
/** Men under arms per origin cell, wounded included. */
export function underArms(ctx) { const out = {}; for (const u of Object.values(ctx.state.war?.units ?? {})) out[u.originCell] = (out[u.originCell] ?? 0) + u.n + sum((u.wounded ?? []).map(w => w.n)); return out }
/** Men who serve in a lord's place (`unit.for` = the lord's cell): {by: men per cell that sent them, of: men per lord they stand for, pair: the same for each `sender>lord`}. */
export function standIns(ctx) { const by = {}, of = {}, pair = {}; for (const u of Object.values(ctx.state.war?.units ?? {})) if (u.for) { const n = u.n + sum((u.wounded ?? []).map(w => w.n)); by[u.originCell] = (by[u.originCell] ?? 0) + n; of[u.for] = (of[u.for] ?? 0) + n; const id = `${u.originCell}>${u.for}`; pair[id] = (pair[id] ?? 0) + n } return { by, of, pair } }
/** `held` = the part (0..1) of the cell's levy that a Veto keeps at home. */
export function generation(ctx, key, serving = underArms(ctx), subs = standIns(ctx), held = 0) {
  const c = cells(ctx)[key], pools = armyPools(ctx), duty = clamp01(Number(ctx.derive.polity.duty(key, 'Levy', TK(ctx, 'war.levy.default'))) || 0), inv = ctx.derive.polity.compliance(key).involuntary * (1 - (c.defiance?.duty ?? 0))
  const lab = Object.fromEntries(pools.map(p => [p, Math.max(0, c.labour[p] ?? 0)])), free = Object.fromEntries(pools.map(p => [p, Math.max(0, (c.labour[p] ?? 0) - (c.labourCommitted?.[p] ?? 0))]))
  const output = sum(Object.values(lab)), gone = serving[key] ?? 0, met = gone - (subs.by[key] ?? 0) + (subs.of[key] ?? 0), total = Math.floor((sum(Object.values(free)) + gone) * levyPool(ctx, key) * duty * inv * (1 - held) - met), out = {}; if (!(output > 0) || !(total > 0)) return out
  const minShare = TK(ctx, 'war.contingent.minShare')
  for (const p of pools) { if (!(lab[p] > 0)) continue
    const contribution = total * lab[p] / output; if (!(contribution >= minShare * total || MIN_SHARE_EXEMPT.includes(p))) continue
    const n = Math.min(Math.floor(contribution), Math.floor(free[p])); if (n > 0) out[p] = n }
  return out }
/** Men a cell owes this turn per Army pool (the generation rule above). */
export const levyOwed = generation
/** `n` men (a whole number) over parts of a whole, to the largest remainders. */
function split(n, parts) { const all = sum(parts), out = parts.map(x => (all > 0 ? Math.floor(n * x / all) : 0)); let left = n - sum(out)
  for (const i of parts.map((x, i) => i).filter(i => parts[i] > out[i]).sort((a, b) => (n * parts[b] / all - out[b]) - (n * parts[a] / all - out[a]))) { if (left <= 0) break; out[i]++; left-- } return out }
/** What the cells `keys` owe, [{key, pools, for?}]: suzerains send men of their serfs in their place (`for` = the lord), as many as those have room for (polity/standIn.js): forced labour x Levy Duty of their
 *  trained men, on top of their own levy. One man for one man, so the Region sends as many as before; the men come from the others' own Army pools, and are asked for even when the order names only the lord.
 *  `except` = cells a Veto keeps at home, `part` = {cell: share kept at home} where it is only a share. A serf of several suzerains stands in for each of them up to the share that is theirs. */
export function levyCall(ctx, keys, serving = underArms(ctx), subs = standIns(ctx), willing = false, except = [], part = {}) {
  const owedBy = key => generation(ctx, key, serving, subs, part[key] ?? 0), out = keys.map(key => ({ key, pools: owedBy(key) })), at = new Map(out.map(o => [o.key, o])), menOf = o => sum(Object.values(o?.pools ?? {})), extra = []
  for (const region of new Set(keys.map(k => cells(ctx)[k].region))) { for (const B of bonds(ctx, region)?.pairs ?? []) {
    const lords = B.lords.filter(k => menOf(at.get(k)) > 0), due = sum(lords.map(k => menOf(at.get(k)))), home = 1 - partOf(ctx, B.lords, B.lords.filter(k => except.includes(k))); if (!due) continue
    const serfs = [...B.hands].filter(([k]) => !except.includes(k) && (!willing || answersCall(ctx, k))).map(([key, corvee]) => { const c = cells(ctx)[key], own = at.get(key)?.pools ?? owedBy(key), gone = p => sum(extra.filter(x => x.key === key).map(x => x.pools[p] ?? 0)), pools = armyPools(ctx).filter(p => c.labour[p] > 0), free = pools.map(p => Math.max(0, Math.floor((c.labour[p] ?? 0) - (c.labourCommitted?.[p] ?? 0)) - (own[p] ?? 0) - gone(p)))
      const duty = clamp01(Number(ctx.derive.polity.duty(key, 'Levy', TK(ctx, 'war.levy.default'))) || 0) * ctx.derive.polity.compliance(key).involuntary * (1 - (c.defiance?.duty ?? 0)), base = (sum(pools.map(p => Math.max(0, c.labour[p] - (c.labourCommitted?.[p] ?? 0)))) + (serving[key] ?? 0)) * levyPool(ctx, key)
      return { key, pools, free, room: Math.max(0, Math.min(sum(free), Math.floor(base * corvee * duty * home) - sum(B.lords.map(l => subs.pair[`${key}>${l}`] ?? 0)))) } }).filter(s => s.room > 0), moved = Math.min(due, sum(serfs.map(s => s.room))); if (!(moved > 0)) continue
    const from = split(moved, serfs.map(s => s.room)), given = split(moved, lords.map(k => menOf(at.get(k)))), queue = serfs.flatMap((s, i) => { const men = split(from[i], s.free); return s.pools.map((pool, j) => ({ key: s.key, pool, n: men[j] })) }).filter(x => x.n > 0)
    lords.forEach((lord, i) => { let need = given[i]; const o = at.get(lord), names = Object.keys(o.pools), left = split(menOf(o) - need, names.map(p => o.pools[p]))
      o.pools = Object.fromEntries(names.map((p, j) => [p, left[j]]).filter(([, n]) => n > 0))
      while (need > 0 && queue.length) { const q = queue[0], n = Math.min(need, q.n); let e = extra.find(x => x.key === q.key && x.for === lord); if (!e) extra.push(e = { key: q.key, pools: {}, for: lord })
        e.pools[q.pool] = (e.pools[q.pool] ?? 0) + n; need -= n; q.n -= n; if (!q.n) queue.shift() } }) } }
  return [...out, ...extra] }
/** Calls up `share` of what the cells owe, [{key, pools: {pool: men}}]: round(share x all men), spread evenly; the odd men go to the largest remainders, so many small cells do not each round down to nobody. */
export function calledUp(owed, share = 1) {
  if (share >= 1) return owed
  const all = owed.flatMap(o => Object.entries(o.pools).map(([pool, n]) => ({ of: o, pool, exact: n * share, n: Math.floor(n * share) })))
  let left = Math.round(sum(all.map(x => x.exact))) - sum(all.map(x => x.n))
  for (const x of [...all].sort((a, b) => (b.exact - b.n) - (a.exact - a.n))) { if (left <= 0) break; x.n++; left-- }
  return owed.map(o => ({ ...o, pools: Object.fromEntries(all.filter(x => x.of === o && x.n > 0).map(x => [x.pool, x.n])) })) }
/** The plan of a Mobilize: per Region the cells' Contingents after the weapons limit; `except` = cells left out, as a Veto stopped the call for them. Shared by validate and apply. */
export function mobilizationPlan(ctx, country, scope, share = 1, willing = false, except = [], part = {}) {
  const byRegion = {}; for (const k of calledOn(ctx, country, scope, willing)) { const r = cells(ctx)[k].region; if (!except.includes(k)) (byRegion[r] ??= []).push(k) }
  const gpm = ctx.T('war.field.goodsPerMan'), serving = underArms(ctx), subs = standIns(ctx), plan = []
  for (const region of Object.keys(byRegion).sort()) {
    const owed = calledUp(levyCall(ctx, byRegion[region], serving, subs, willing, except, part), share), armed = p => needsWeapons(ctx.ruleset.pools[p])
    const want = sum(owed.map(o => sum(Object.entries(o.pools).filter(([p]) => armed(p)).map(([, n]) => n)))), wantAll = sum(owed.map(o => sum(Object.values(o.pools))))
    if (!(wantAll > 0)) continue
    const f = gpm > 0 && want > 0 ? Math.min(1, regionStock(ctx, region, 'Cold Weapons') / (want * gpm)) : 1              // Cold Weapons limit the weapon-bearing pools only; Mages are not scaled by it
    const parts = []; for (const o of owed) for (const [pool, n] of Object.entries(o.pools)) { const m = Math.floor(armed(pool) ? n * f : n); if (m > 0) parts.push({ cell: o.key, pool, n: m, ...(o.for ? { for: o.for } : {}) }) }
    if (parts.length) plan.push({ region, parts, men: sum(parts.map(p => p.n)), armedMen: sum(parts.filter(p => armed(p.pool)).map(p => p.n)) }) }
  return plan }

function musterPoint(ctx, region, parts, at) {
  const wm = ctx.derive.worldmap, ps = wm.regionProvinces(region); if (at && ps.includes(at)) return at
  const nation = parts[0].cell.split('|')[0]; return [...ps].sort((x, y) => wm.presence(y, nation) - wm.presence(x, nation) || (x < y ? -1 : 1))[0] }

/** Cell petitions about the dial (kb: standing_share is set by Government order or by cell petition). Alpha, (spec decision): a cell that bears an uncompensated standing cost (war/standing.js) may petition to lower its
 *  share to the part the Government compensates; the petition is recorded in `state.war.standingPetitions[cell]` for the Government to read (`derive.war.standingPetitions`). A Government `setStandingShare` covering the cell answers it.
 *  Not built: the petition as a Question on the Government's slate. */
export const standingPetitions = (ctx, country) => Object.values(ctx.state.war.standingPetitions ?? {}).filter(p => !country || ctx.derive.worldmap.regionOwner(cells(ctx)[p.cell]?.region) === country).sort((a, b) => (a.cell < b.cell ? -1 : 1))
export function registerMobilizationActions(reg) {
  reg.register({ id: 'petitionStandingShare', module: 'war', class: 'event', cellAvailability: 'permitted', minRung: 1, defaultVisibility: 'public', costs: () => [], axisLoads: {},
    propose: (ctx, key) => { if (!ctx.state.war || !ctx.derive.war) return null; const share = standingShare(ctx, key), burden = ctx.derive.war.standingBurden(key); return share > 0 && burden > 0 ? { value: Math.round(share * (1 - burden) * 1e6) / 1e6 } : null },
    utility: (ctx, key) => ctx.T('petition.effect') * (ctx.derive.war?.standingBurden?.(key) ?? 0) - 0.01,
    validate: (ctx, a) => (typeof a.params?.value === 'number' && a.params.value >= 0 && a.params.value <= 1 ? { ok: true } : { ok: false, reasons: ['value must be in [0, 1]'] }),
    apply: (ctx, a) => { (ctx.state.war.standingPetitions ??= {})[a.actor.key] = { cell: a.actor.key, value: a.params.value, turn: ctx.state.meta.turn } } })
  reg.register({ id: 'setStandingShare', module: 'war', class: 'dial', gateDomain: () => 'retinue', gateFilter: vetoOverMen, gateParts: (ctx, a) => covered(ctx, a.actor.country, a.params.scope), gateShare: heldBack, defaultVisibility: 'public', costs: () => [], impact: () => ({ cost: 0.05, relief: 0 }),
    validate: (ctx, a) => { const v = a.params?.value, sc = a.params?.scope; if (!(sc?.kind in SPECIFICITY) || (SCOPES.includes(sc.kind) && !scopeValid(sc))) return { ok: false, reasons: ['bad scope'] }
      if (!(typeof v === 'number' && v >= 0 && v <= 1)) return { ok: false, reasons: ['value must be in [0, 1]'] }
      return covered(ctx, a.actor.country, a.params.scope).length ? { ok: true } : { ok: false, reasons: ['the scope covers none of your cells'] } },
    apply: (ctx, a) => { const list = ((ctx.state.war.standing ??= {})[a.actor.country] ??= []), same = JSON.stringify(a.params.scope), out = a.params.except ?? [], part = Object.entries(a.params.exceptPart ?? {})      // cells kept out by a Veto keep the share they had
      const entry = { scope: a.params.scope, value: a.params.value, declaredTurn: ctx.state.meta.turn, seq: (list.reduce((m, e) => Math.max(m, e.seq ?? 0), 0)) + 1, ...(out.length ? { except: out } : {}), ...(part.length ? { kept: Object.fromEntries(part.map(([k, held]) => [k, held * standingShare(ctx, k) + (1 - held) * a.params.value])) } : {}) }
      ctx.state.war.standing[a.actor.country] = [...list.filter(e => JSON.stringify(e.scope) !== same || out.some(k => !sparedBy(e, k))), entry]
      for (const k of covered(ctx, a.actor.country, a.params.scope)) if (!out.includes(k)) delete ctx.state.war.standingPetitions?.[k] } })       // the order answers the petitions of the cells it covers
  reg.register({ id: 'mobilize', module: 'war', class: 'commitment', gateDomain: () => 'retinue', gateFilter: vetoOverMen, gateParts: calledMen, gateShare: heldBack, defaultVisibility: 'public', costs: () => [],
    validate: (ctx, a) => { if (!scopeValid(a.params?.scope)) return { ok: false, reasons: ['bad scope'] }
      if (!armorParamOk(a.params.armor)) return { ok: false, reasons: ['armor must be a number in [0, 1]'] }
      if (a.params.share !== undefined && !(typeof a.params.share === 'number' && a.params.share > 0 && a.params.share <= 1)) return { ok: false, reasons: ['share must be above 0 and at most 1'] }
      if (a.params.templateId !== undefined && !getTemplate(ctx, a.actor.country, a.params.templateId)) return { ok: false, reasons: ['unknown template'] }
      const cap = ctx.derive.diplomacy?.militaryCap(a.actor.country) ?? Infinity, plan = mobilizationPlan(ctx, a.actor.country, a.params.scope, a.params.share, a.params.willing === true, a.params.except, a.params.exceptPart), men = sum(plan.map(p => p.men))
      if (!(men > 0)) return { ok: false, reasons: ['nobody owes a levy (no Levy Duty, no free Army labour, or no Cold Weapons)'] }
      if (cap < Infinity && men + sum(Object.values(ctx.state.war.armies).filter(x => x.owner === a.actor.country).map(x => sum(x.units.map(id => ctx.state.war.units[id].n)))) > cap) return { ok: false, reasons: ['MilitaryCap axis: ceiling reached'] }
      return { ok: true } },
    impact: () => ({ cost: 0.05, relief: 0 }),
    apply: (ctx, a) => { for (const g of mobilizationPlan(ctx, a.actor.country, a.params.scope, a.params.share, a.params.willing === true, a.params.except, a.params.exceptPart)) {
      takeRegionStock(ctx, g.region, 'Cold Weapons', g.armedMen * ctx.T('war.field.goodsPerMan'))
      const id = ctx.nextId('a'), units = [], start = musterPoint(ctx, g.region, g.parts, a.params.at)
      for (const p of g.parts) { const c = cells(ctx)[p.cell], standing = Math.round(p.n * standingShare(ctx, p.cell))
        for (const [kind, n] of [['standing', standing], ['levy', p.n - standing]]) { if (!(n > 0)) continue
          const uid = ctx.nextId('u'); c.labourCommitted[p.pool] = (c.labourCommitted[p.pool] ?? 0) + n
          ctx.state.war.units[uid] = { id: uid, army: id, originCell: c.key, pool: p.pool, n, mustered: n, armorInvested: a.params.armor ?? 0, kind, cohesion: 0.7, supply: 1, wounded: [], ...(p.for ? { for: p.for } : {}) }; units.push(uid) } }
      ctx.state.war.armies[id] = { id, owner: a.actor.country, units, position: start, prev: start, destination: null, path: [], tactic: 'balanced', stance: 'hold', traits: [] }
      autoSort(ctx, ctx.state.war.armies[id], getTemplate(ctx, a.actor.country, a.params.templateId ?? 'Default')) } } })
  // Disband (designer 2026-12-29): the whole army goes home, levies and standing troops alike.
  reg.register({ id: 'disbandArmy', module: 'war', class: 'commitment', gateDomain: () => null, defaultVisibility: 'public', costs: () => [],
    impact: (ctx, a, key) => ({ cost: 0, relief: (ctx.state.war.armies[a.params?.armyId]?.units ?? []).some(id => ctx.state.war.units[id]?.originCell === key) ? 0.05 : 0 }),
    validate: (ctx, a) => (ctx.state.war.armies[a.params?.armyId]?.owner === a.actor.country ? { ok: true } : { ok: false, reasons: ['not your army'] }),
    apply: (ctx, a) => { const army = ctx.state.war.armies[a.params.armyId]; if (army?.owner === a.actor.country) sendHome(ctx, army.units.map(id => ctx.state.war.units[id]).filter(Boolean)) } })        // merged away earlier in this resolution: nothing left to disband
  reg.register({ id: 'demobilize', module: 'war', class: 'commitment', gateDomain: () => null, defaultVisibility: 'public', costs: () => [],
    impact: (ctx, a, key) => ({ cost: 0, relief: goingHome(ctx, a).has(key) ? 0.05 : 0 }),                          // the mirror of what a call-up costs
    validate: (ctx, a) => (a.params?.scope?.kind in SPECIFICITY ? (demobilizable(ctx, a.actor.country, a.params.scope).length ? { ok: true } : { ok: false, reasons: ['no levy units in the scope'] }) : { ok: false, reasons: ['bad scope'] }),
    apply: (ctx, a) => sendHome(ctx, demobilizable(ctx, a.actor.country, a.params.scope)) })
}
/** The units leave their armies and their men, wounded included, return to work; an army left empty is gone. */
function sendHome(ctx, units) {
  const W = ctx.state.war
  for (const u of units) { const cell = cells(ctx)[u.originCell]
    if (cell) cell.labourCommitted[u.pool] = Math.max(0, (cell.labourCommitted[u.pool] ?? 0) - u.n - sum((u.wounded ?? []).map(w => w.n)))
    const army = W.armies[u.army]; if (army) army.units = army.units.filter(x => x !== u.id); delete W.units[u.id] }
  for (const [id, ar] of Object.entries(W.armies)) if (!ar.units.length) delete W.armies[id] }
const homeOf = new WeakMap()      // act -> the cells whose men it sends home; asked once per cell of the Country
const goingHome = (ctx, a) => { const hit = homeOf.get(a); if (hit?.units === ctx.state.war.units) return hit.cells
  const cells = new Set(demobilizable(ctx, a.actor.country, a.params.scope).map(u => u.originCell)); homeOf.set(a, { units: ctx.state.war.units, cells }); return cells }
export function demobilizable(ctx, country, scope) {
  const keys = new Set(covered(ctx, country, scope)), W = ctx.state.war
  return Object.values(W.units).filter(u => unitKind(u) === 'levy' && (keys.has(u.originCell) || keys.has(u.for)) && W.armies[u.army]?.owner === country).sort((a, b) => (a.id < b.id ? -1 : 1)) }
