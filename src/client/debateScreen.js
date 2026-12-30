// client/debateScreen.js — the Debate Screen's read side (ui__kb, Debate Screen): header, Why drill-down, the drafted answer with who pays and who gains, and the vote as it would fall now. Derived only.
import { stance, approves } from '../kernel/stance.js'
import { parseCellKey } from '../kernel/ids.js'
import { addressed, debateLength } from '../modules/administration/step.js'
import { LAW_TIER, bindsFor, voteOn } from '../modules/administration/assembly.js'
import { CLAIM, SEAT_WISH, sits, vetoLevel } from '../modules/polity/say.js'
import { parseAssembly } from '../modules/administration/queue.js'
import { votersOf, entitlementSize, actsOf, addresses, debateAct, haste, isPersuasion, vetoOf } from '../modules/administration/decision.js'
import { liveQuestion, persuasionCost } from '../modules/administration/actions.js'
import { USUAL, demandsOf } from './usualDemands.js'
import { targetCells } from '../modules/polity/reforms.js'
import { acceptance } from '../modules/polity/behaviour.js'
import { DEMOB, levyMen, threatsTo } from '../modules/polity/demobilize.js'
import { demobilizable } from '../modules/war/mobilization.js'
import { needOf } from '../modules/war/logistics.js'
import { scopeCtx } from '../modules/administration/module.js'
import { covers } from '../kernel/scope.js'

const r2 = x => Math.round(x * 100) / 100, sum = a => a.reduce((s, x) => s + x, 0)

/** The queued answer of this debate (the draft), if any. */
export const draftAnswer = (orders, key, me) => orders.filter(o => o.type === 'proposeAnswer' && (o.params?.questionKey === key || o.params?.questionKeys?.includes(key)) && o.actor?.country === me).at(-1) ?? null

const isOpen = (ctx, q) => { const d = ctx.state.polity.debate?.[q.key]; return !!d && !!d.assembly && !d.decided && !d.expired && addressed(ctx, q, ctx.state.admin.governments[q.country]) }
/** Has the player dealt with this debate: a package accepted or put to the vote, or a draft saved with the button? Changes that were not saved do not count (designer 2026-12-29), nor does a saved draft that Accept would refuse: it would decide nothing. */
export function answeredByPlayer(client, key, me) {
  const p = draftAnswer(client.orders, key, me)?.params ?? client.state.polity.debate?.[key]?.proposal
  return !!p && (p.draft ? !!p.saved?.acts?.length && !savedDraft(client.viewCtx(), me, draftKeys(client, key, me), p.saved, []).why : actsOf(p).length > 0) }
/** The debates that share the package of the debate `key`. */
const draftKeys = (client, key, me) => debateGroups(client, me).find(g => g.issues.some(q => q.key === key))?.issues.map(q => q.key) ?? [key]
/** Would the player's own law in the debate `key` fail if the vote were taken now: no majority, a Veto in the way, or no longer possible? False when it is accepted or withdrawn. The same test as decideDebates. */
export function lawFails(client, country, key) {
  const ctx = client.viewCtx(), d = ctx.state.polity.debate[key], order = draftAnswer(client.orders, key, country)?.params, list = actsOf(order ?? d.proposal), acts = list.map(x => debateAct(country, key, x))
  if (order?.accept || !acts.some(a => !isPersuasion(a))) return false
  return acts.some((a, i) => ctx.registry.get(a.type).validate?.(ctx, a)?.ok === false || vetoOf(ctx, country, key, list[i]).length > 0) || !voteOn(ctx, d, acts).passes }
const dueOf = (ctx, d) => d.since + debateLength(ctx, d)
/** What the vote decided at the end of last turn and takes effect in this one: [{key, need, law, acts, assemblies, bound: people toward whom it is obligatory, order: the queued order that overrules it}]. One entry per package. */
export function decisionsDue(client, country) {
  const ctx = client.viewCtx(), waiting = new Set((ctx.state.admin?.answers ?? []).map(a => a.id)), seen = new Set(), out = []
  for (const [key, d] of Object.entries(ctx.state.polity.debate ?? {})) { const id = d.decided?.ids?.[0]; if (key.split('|')[0] !== country || !id || !waiting.has(id) || seen.has(id)) continue
    seen.add(id); const acts = actsOf(d.proposal), { voters } = voteOn(ctx, d, acts.map(x => debateAct(country, key, x)))
    out.push({ key, need: key.split('|')[1], law: d.bill?.law ?? null, acts, assemblies: d.assemblies ?? [d.assembly], bound: sum(voters.filter(v => v.yes && bindsFor(ctx, d, v.cell)).map(v => ctx.state.polity.cells[v.cell].population)),
      order: client.orders.find(o => o.type === 'overruleDecision' && o.actor?.country === country && o.params.questionKey === key)?.id ?? null }) }
  return out }
/** Debates answered by one package: the same deadline, but a law under consideration is always decided by itself. */
const packageOf = (ctx, q) => { const d = ctx.state.polity.debate[q.key]; return d.bill ? q.key : dueOf(ctx, d) }
/** The topic of a debate in words. */
export const topicName = need => (need === LAW_TIER ? 'your law' : need === CLAIM ? 'claim: an Assembly' : need === SEAT_WISH.region ? 'Assembly seats' : need === SEAT_WISH.empire ? 'Council seats' : need.replaceAll('_', ' '))
const openOf = (ctx, country) => ctx.derive.polity.topics().filter(q => q.country === country && isOpen(ctx, q))

/** The state of every Question and petition of a Country, for the lists: {key: {addressed, why}}. Addressed = decided, being debated, or handled as routine; also when the package that answers it is accepted and waits for the end of the turn. */
const STATE = { addressed: [true, 'decided'], slate: [true, 'in debate'], debate: [true, 'in debate'], standing: [true, 'handled as routine'], waiting: [false, 'waits for a free debate'], request: [false, 'costs nothing'], unaddressed: [false, 'not in debate'] }
export function issueStates(client, country) {
  const ctx = client.viewCtx(), out = {}
  for (const r of ctx.derive.administration.slate(country).questions) { if (r.law) continue
    const [addressed, why] = draftAnswer(client.orders, r.key, country)?.params.accept ? [true, 'accepted, carried out when you end the turn'] : STATE[r.status]; out[r.key] = { addressed, why } }
  return out }

/** Open debates of a Country grouped by deadline, earliest first: each group is one package. */
export function debateGroups(client, country) {
  const ctx = client.viewCtx(), out = new Map()
  for (const q of openOf(ctx, country)) { const due = dueOf(ctx, ctx.state.polity.debate[q.key]), id = packageOf(ctx, q)
    if (!out.has(id)) out.set(id, { due, turnsLeft: Math.max(0, due - ctx.state.meta.turn), issues: [] })
    out.get(id).issues.push({ law: q.law ?? null, key: q.key, need: q.need, tier: q.tier, request: q.tier === 'request', name: q.name }) }
  return [...out.values()].sort((a, b) => a.due - b.due) }

/** The package of one deadline, seen from the debate `key`. Returns null when the Question is gone. */
export function debateScreen(client, { key, country }) {
  const ctx = client.viewCtx(), S = ctx.state, all = ctx.derive.polity.topics(), q = all.find(x => x.key === key && x.country === country)
  if (!q) return null
  const d = S.polity.debate?.[key] ?? null, open = isOpen(ctx, q), weight = k => ctx.derive.polity.weight(k)
  const group = open ? openOf(ctx, country).filter(o => packageOf(ctx, o) === packageOf(ctx, q)) : [q]
  const stored = d?.proposal ?? (open ? group.map(o => S.polity.debate[o.key].proposal).find(Boolean) : null)      // a debate that joined the package later shares it
  const order = draftAnswer(client.orders, key, country), acts = order ? actsOf(order.params) : actsOf(stored)
  const last = order?.params ?? stored, vetoes = acts.map((x, i) => last?.vetoes?.[i] ?? vetoOf(ctx, country, key, x))      // a verdict is settled when the measure is drafted and stays with it
  const issues = group.map(o => ({ ...issueOf(ctx, o), addressed: addresses(ctx, o, country, acts) })), mine = issues.find(i => i.key === key)
  const carried = [], seen = new Set(acts.map(a => JSON.stringify(a)))
  const carry = (act, turn) => { const id = JSON.stringify(act); if (!seen.has(id)) { seen.add(id); carried.push({ act, turn }) } }
  if (open && !d.bill) { for (const x of S.polity.shelved?.[country] ?? []) carry(x.act, x.turn)
    for (const o of openOf(ctx, country)) { const x = S.polity.debate[o.key]; if (!x.bill && !d.bill && dueOf(ctx, x) < dueOf(ctx, d)) for (const act of actsOf(draftAnswer(client.orders, o.key, country)?.params ?? x.proposal)) carry(act, dueOf(ctx, x)) } }
  const vote = open && !acts.every(isPersuasion) ? forecast(client, ctx, { group, acts, vetoes, country, weight }) : null
  const voters = open && acts.every(isPersuasion) ? [...new Set(group.flatMap(o => votersOf(ctx, S.polity.debate[o.key], blank(country))))] : []
  return { header: mine.header, open, status: !d ? 'not debated' : d.decided ? 'decided' : d.expired ? 'ended' : open ? 'open' : 'not debated', why: mine.why, overall: mine.overall,
    saved: open && last?.saved?.acts?.length ? savedDraft(ctx, country, group.map(o => o.key), last.saved, acts) : null,
    due: open ? dueOf(ctx, d) : null, turnsLeft: open ? Math.max(0, dueOf(ctx, d) - S.meta.turn) : null, proposed: group.some(o => S.polity.debate?.[o.key]?.proposal), ...context(ctx, group), keys: group.map(o => o.key), issues, carried, law: q.law ?? null, suggested: !open ? [] : q.law ? demands(ctx, d, country, acts) : suggestions(client, ctx, group, country),
    order: order?.id ?? null, accepted: !!order?.params.accept, speed: !!order?.params.accept && !!order.params.speed, haste: open && !d.bill ? hasteOf(ctx, d, issues) : null, forced: !!order?.params.force, act: acts[0] ?? null, acts, vetoes, owed: owedBy(ctx, country, acts), persuasion: acts.map(x => (isPersuasion(x) && liveQuestion(ctx, x.params.questionKey) ? persuasionCost(ctx, liveQuestion(ctx, x.params.questionKey), x.params.amount) : null)), vote, regions: vote?.regions ?? quiet(ctx, country), voters: voters.map(k => ({ cell: k, weight: r2(weight(k)) })) }
}

/** What Accept and speed up means today: {turns: how many it skips, value, groups, people: the unfairness for those whose demands the package does not meet}, or null in the last turn. */
function hasteOf(ctx, d, issues) {
  const { turns, scale } = haste(ctx, d); if (!turns) return null
  const unmet = issues.filter(i => !i.addressed && i.header.inaction), cells = [...new Set(unmet.flatMap(i => i.header.raisers))]
  return { turns, value: r2(Math.max(0, ...unmet.map(i => i.header.inaction)) * scale), groups: cells.length, people: Math.round(sum(cells.map(k => ctx.state.polity.cells[k].population))) } }

/** The draft as it was last saved with the button: {acts, vetoes, same: nothing was changed since, why: what would keep it from being accepted today, or null}. */
function savedDraft(ctx, country, keys, { acts, vetoes }, now) {
  const v = ctx.registry.get('proposeAnswer').validate(ctx, { actor: { kind: 'government', country }, type: 'proposeAnswer', params: { questionKey: keys[0], questionKeys: keys, acts, vetoes, accept: true } })
  return { acts, vetoes, same: JSON.stringify(acts) === JSON.stringify(now), why: v.ok === false ? v.reasons.join('; ') : null } }

/** What each measure promises beyond what the Government holds, after the measures before it: null or {unit: 'wealth' | good, amount}. Such an act becomes a promise when it runs (economics/promises.js). */
function owedBy(ctx, country, acts) {
  const g = ctx.state.admin.governments[country] ?? {}, left = { wealth: Math.max(0, (g.ledger ?? 0) - sum(acts.filter(isPersuasion).map(x => { const q = liveQuestion(ctx, x.params.questionKey); return q ? persuasionCost(ctx, q, x.params.amount) : 0 }))) }      // persuasion is paid first
  return acts.map(x => { const spec = ctx.registry.types.has(x.type) ? ctx.registry.get(x.type).obligation : null; if (!spec) return null
    const unit = spec.unit(x.params), total = spec.total(x.params), have = left[unit] ?? Math.max(0, (unit === 'wealth' ? g.ledger : g.inventory?.[unit]) ?? 0)
    left[unit] = Math.max(0, have - total); return total > have + 1e-6 ? { unit, amount: total - have } : null }) }

/** Veto verdict of each measure: the known one for a measure already in the draft, a new one for a measure being added. */
export function settleVetoes(client, country, key, acts, { acts: drafted = [], vetoes = [] } = {}) {
  const ctx = client.viewCtx(), known = new Map(drafted.map((a, i) => [JSON.stringify(a), vetoes[i]]))
  return acts.map(x => known.get(JSON.stringify(x)) ?? vetoOf(ctx, country, key, x)) }

function issueOf(ctx, q) {
  const S = ctx.state, d = S.polity.debate?.[q.key] ?? null, cells = S.polity.cells
  const members = q.members.map(m => ({ cell: m.cell, ...parseCellKey(m.cell), gap: m.gap, population: cells[m.cell].population }))
  const roll = list => { const pop = sum(list.map(m => m.population)); return { population: Math.round(pop), gap: r2(sum(list.map(m => m.gap * m.population)) / (pop || 1)) } }
  const why = [...new Set(members.map(m => m.region))].map(region => { const list = members.filter(m => m.region === region).sort((a, b) => b.gap * b.population - a.gap * a.population)
    return { region, ...roll(list), cells: list.map(m => ({ cell: m.cell, nation: m.nation, estate: m.estate, gap: r2(m.gap), population: Math.round(m.population) })) } }).sort((a, b) => b.gap * b.population - a.gap * a.population)
  const petition = q.cells.some(k => ctx.derive.polity.right(k, 'Petition'))
  const request = q.tier === 'request', inaction = request || q.law || (d?.conceded ?? 0) >= ctx.T('petition.comparable') ? 0 : r2(ctx.T('debate.expiryGrievance') * (petition ? ctx.T('petition.expiryMult') : 1))
  const header = { key: q.key, name: q.name, need: q.need, tier: q.tier, request, raisers: q.cells, assembly: d?.assembly ?? null, assemblies: d?.assemblies ?? null, since: d?.since ?? null, petition,
    turnsLeft: d ? Math.max(0, dueOf(ctx, d) - S.meta.turn) : null, inaction, conceded: r2(d?.conceded ?? 0) }
  return { key: q.key, need: q.need, header, why, overall: roll(members) }
}

/** The goods that answer the package's material needs. */
function context(ctx, group) {
  const goods = [...new Set(group.flatMap(q => (ctx.ruleset.consumption?.[ctx.ruleset.needs[q.need]?.tier] ?? []).flatMap(c => c.any)))]
  return { relevantGoods: goods } }

/** Sending the levy home, when these raisers would ask for it: the Request of peace itself, or a debate on a material need, fairness or security while the army weighs on them: their own men serve in it, or it eats the goods they lack.
 *  {act, why: {men, own, eats: {good: qty a turn}, threats}}, or null. */
export function demobWish(ctx, q, country) {
  const kind = ctx.ruleset.needs[q.need]?.kind; if (q.need !== DEMOB && kind !== 'material' && kind !== 'fairness' && q.need !== 'security') return null
  const men = levyMen(ctx)[country]; if (!men) return null
  const regions = new Set(q.cells.map(k => parseCellKey(k).region)), scope = regions.size === 1 && q.cells.some(k => men[k]) ? { kind: 'region', region: [...regions][0] } : { kind: 'empire' }
  const units = demobilizable(ctx, country, scope); if (!units.length) return null
  const lacked = new Set(kind === 'material' ? (ctx.ruleset.consumption?.[ctx.ruleset.needs[q.need].tier] ?? []).flatMap(c => c.any) : []), eats = Object.fromEntries(Object.entries(needOf(ctx, units)).filter(([g, x]) => lacked.has(g) && x > 0)), own = sum(q.cells.map(k => men[k] ?? 0))
  if (!own && !Object.keys(eats).length) return null
  return { act: { type: 'demobilize', params: { scope } }, why: { men: sum(units.map(u => u.n)), own, eats, threats: threatsTo(ctx, country) } } }

/** What the raisers ask for, per issue: the usual demands of its need in their order (`rank`, 1 first), and `further` ones only when the usual would not settle it (client/usualDemands.js); then sending the levy home. Offered, never added by itself. */
function suggestions(client, ctx, group, country) {
  const out = new Map(), offer = (act, need, rank, further = false) => { const id = JSON.stringify(act); if (!out.has(id)) out.set(id, { act, needs: [], rank, further }); const x = out.get(id); x.needs.push(need); x.rank = Math.min(x.rank, rank); x.further &&= further; return x }
  for (const q of group) { const d = asked(client, ctx, q)
    for (const x of d.usual) offer(x.act, q.need, x.rank)
    const last = USUAL[q.need]?.length ?? 0, home = demobWish(ctx, q, country); if (home) offer(home.act, q.need, last + 1).why ??= home.why
    d.further.forEach((act, i) => offer(act, q.need, last + 2 + i, true)) }
  return widest(ctx, country, [...out.values()]).sort((a, b) => a.further - b.further || a.rank - b.rank)
}

/** What a demand is about apart from the people it reaches: two demands with the same subject are of the same type. null = it is never folded: a tax (designer 2026-12-29), or an act without a scope. */
function subjectOf({ type, params: p }) {
  if (type === 'setTaxLaw') return null
  if (type === 'reformRightsDuties') return JSON.stringify([type, p.entries.map(e => [e.kind, e.id, e.goods ?? null, e.pools ?? null]).sort()])
  if (type === 'setAssembly') return JSON.stringify([type, p.level, p.on])
  return p.scope ? JSON.stringify([type, p.good ?? null]) : null }
/** The cells of the Country a demand reaches. */
function reachOf(ctx, country, { params: p }) {
  const sc = scopeCtx(ctx, country), scopes = p.entries ? p.entries.map(e => e.scope) : p.regions ? p.regions.map(region => ({ kind: 'region', region })) : [p.scope]
  return new Set(sc.cellKeys().filter(k => scopes.some(s => covers(s, k, sc)))) }
/** Of demands of the same type only the one with the more general scope stays (designer 2026-12-29); it takes over the issues, the better rank and the matters of a seat. Demands for people who do not overlap, or only in part, both stay. */
export function widest(ctx, country, list) {
  const rows = list.map(x => ({ x, subject: subjectOf(x.act), reach: null })), kept = []
  for (const r of rows) if (r.subject) r.reach = reachOf(ctx, country, r.x.act)
  for (const r of [...rows].sort((a, b) => (b.reach?.size ?? 0) - (a.reach?.size ?? 0))) {
    const over = r.subject && kept.find(o => o.subject === r.subject && [...r.reach].every(k => o.reach.has(k)))
    if (!over) { kept.push(r); continue }
    const o = over.x; over.x = { ...o, act: withDomains(o.act, r.x.act), needs: [...new Set([...o.needs, ...r.x.needs])], rank: Math.min(o.rank, r.x.rank), further: o.further && r.x.further, ...(o.why ?? r.x.why ? { why: o.why ?? r.x.why } : {}) } }
  const left = new Set(kept); return rows.filter(r => left.has(r)).map(r => r.x) }
/** A seat that is to speak on the matters of both demands (no `domains` = on everything). */
function withDomains(act, other) {
  if (!act.params.entries?.some(e => e.domains)) return act
  return { ...act, params: { ...act.params, entries: act.params.entries.map(e => { const o = other.params.entries.find(x => x.kind === e.kind && x.id === e.id); if (!e.domains || !o) return e
    if (!o.domains) { const { domains, ...rest } = e; return rest }
    return { ...e, domains: [...new Set([...e.domains, ...o.domains])] } }) } } }
/** The demands of one issue, worked out once per state of the game: the screen is drawn again at every click. */
const memo = new WeakMap()
function asked(client, ctx, q) { let m = memo.get(ctx); if (!m) memo.set(ctx, m = new Map()); if (!m.has(q.key)) m.set(q.key, demandsOf(ctx, q, () => client.ctx())); return m.get(q.key) }
/** What those against a law would ask for in return: per matter their seats (or Vetoes) speak on, the Right or lighter Duty that gains them most. Nothing is asked for where they have no say. At most three. */
function demands(ctx, d, country, acts) {
  const actor = { kind: 'government', country }, list = acts.map(x => ({ actor, ...x })); if (!list.length) return []
  const fns = list.map(a => ctx.module('polity').stanceFns(ctx, a.type)), against = [...new Set(list.flatMap(a => votersOf(ctx, d, a)))].filter(k => !approves(sum(list.map((a, i) => stance(k, a, ctx, fns[i]))), ctx))
  const asms = (d.assemblies ?? [d.assembly]).map(parseAssembly), says = (k, x) => !!vetoLevel(ctx, k, x) || asms.some(asm => sits(ctx, k, asm)?.includes(x)), best = {}
  for (const [kind, value] of [['rights', true], ['duties', null]]) for (const id of Object.keys(ctx.ruleset[kind] ?? {})) { if (id.startsWith('Veto')) continue
    const act = { type: 'reformRightsDuties', params: { entries: [{ kind, id, scope: { kind: 'empire' }, value }] } }, a = { actor, ...act }, x = ctx.registry.get(a.type).gateDomain(ctx, a), who = x ? against.filter(k => says(k, x)) : []
    if (!who.length || ctx.registry.get(a.type).validate(ctx, a).ok === false) continue
    const { gain, loss } = entitlementSize(ctx, a, who), net = sum(who.map(k => gain[k] - loss[k])); if (net > 0 && !(best[x]?.net >= net)) best[x] = { act, net } }
  return Object.values(best).sort((a, b) => b.net - a.net).slice(0, 3).map(b => ({ act: b.act, needs: ['those against it'] })) }
const blank = country => ({ actor: { kind: 'government', country }, type: 'reformRightsDuties', params: { entries: [] } })

const FELT = 0.005      // a smaller change is not noticed
/** How the people of each Region take the package: {region: {score, population, forIt, against}}; score in [-1, 1], population-weighted, relative to the strongest feeling of any Region; 0 = the measures leave them as they are.
 *  Per cell: the stance the vote is read from, less the general goodwill it would show an act that costs and gives nothing, plus what a grant or debt relief hands to it or takes from it as a share of its Wealth (those acts have no `impact` to read). */
function approval(ctx, list, keys, feltBy) {
  const cells = ctx.state.polity.cells, gift = Object.fromEntries(keys.map(k => [k, 0])), give = (k, v) => { if (k in gift && v) gift[k] += Math.sign(v) * Math.abs(v) / (Math.max(0, cells[k].wealth) + Math.abs(v)) }
  for (const a of list) { const p = a.params, spec = ctx.registry.get(a.type).obligation
    if (a.type === 'forgiveDebts') { const freed = new Set(targetCells(ctx, a.actor.country, p)); for (const o of ctx.state.economy.obligations ?? []) if (freed.has(o.debtor)) { give(o.debtor, o.principal + (o.arrears ?? 0)); give(o.creditor, -o.principal - (o.arrears ?? 0)) } }
    else if (spec) { const to = spec.targets(ctx, a.actor.country, p), pop = sum(to.map(k => cells[k].population)), unit = spec.unit(p), worth = spec.total(p) * (unit === 'wealth' ? 1 : ctx.ruleset.goods[unit].baseValue); for (const k of to) give(k, worth * cells[k].population / (pop || 1)) } }
  const out = {}
  for (const k of keys) { const c = cells[k], s = feltBy(k) + gift[k], r = (out[c.region] ??= { score: 0, population: 0, forIt: 0, against: 0 }); r.population += c.population; r.score += s * c.population; if (s > FELT) r.forIt += c.population; else if (s < -FELT) r.against += c.population }
  for (const r of Object.values(out)) r.score /= r.population || 1
  const top = Math.max(1e-9, ...Object.values(out).map(r => Math.abs(r.score))); for (const r of Object.values(out)) r.score = r2(r.score / top)
  return out }

/** The same map while there is nothing to judge (no measures, or a package that is not valid): the people of every Region, nobody for or against. */
function quiet(ctx, country) {
  const out = {}; for (const [k, c] of Object.entries(ctx.state.polity.cells)) if (ctx.derive.worldmap.regionOwner(parseCellKey(k).region) === country) (out[c.region] ??= { score: null, population: 0, forIt: 0, against: 0 }).population += c.population
  return out }

/** What acts give and take together, as ONE number per cell (designer 2026-12-29): {gain: [{cell, size}], pay: [{cell, size}]}, largest first. A cell stands in one list at most; what comes to nothing is left out. */
export const netEffects = (ctx, acts, keys) => netOf(acts.map(a => entitlementSize(ctx, a, keys)), keys)
function netOf(sizes, keys) {
  const all = keys.map(cell => ({ cell, size: r2(sum(sizes.map(s => s.gain[cell] - s.loss[cell]))) })), list = sign => all.filter(x => x.size * sign > 0).map(x => ({ cell: x.cell, size: Math.abs(x.size) })).sort((a, b) => b.size - a.size)
  return { gain: list(1), pay: list(-1) } }

/** The vote and the effects of the package as the state stands: the same checks as administration/decision.js, so stances and shares are exact today. */
function forecast(client, ctx, { group, acts, vetoes, country, weight }) {
  const all = acts.map(x => debateAct(country, group[0].key, x)), refused = [...new Set(vetoes.flat())]
  for (const a of all) { const check = ctx.registry.get(a.type)?.validate?.(ctx, a); if (!ctx.registry.types.has(a.type) || check?.ok === false) return { invalid: `${a.type}: ${(check?.reasons ?? ['unknown']).join('; ')}` } }
  const list = all.filter(a => !isPersuasion(a)), fns = list.map(a => ctx.module('polity').stanceFns(ctx, a.type))      // nobody votes on persuasion
  const raisers = new Set(group.flatMap(q => q.cells))
  const debates = group.map(q => ctx.state.polity.debate[q.key]), V = voteOn(ctx, debates, list), voters = V.voters.map(v => ({ ...v, weight: r2(v.weight), raiser: raisers.has(v.cell) }))
  const bound = V.majority ? [] : V.voters.filter(v => !v.yes && debates.some(d => bindsFor(ctx, d, v.cell))).map(v => v.cell)
  const mine = Object.keys(ctx.state.polity.cells).filter(k => ctx.derive.worldmap.regionOwner(parseCellKey(k).region) === country)
  const sizes = list.map(a => entitlementSize(ctx, a, mine))
  const effects = netOf(sizes, mine)
  const losers = new Set(effects.pay.map(x => x.cell)), inGroup = new Set(group.map(q => q.key))
  const harm = openOf(ctx, country).filter(o => !inGroup.has(o.key)).map(o => ({ key: o.key, name: o.name, cells: o.cells.filter(k => losers.has(k)) })).filter(o => o.cells.length)
  const entries = all.map((a, i) => { const s = sizes[list.indexOf(a)], net = s && netOf([s], mine); return !s ? { act: acts[i], sized: false } : { act: acts[i], sized: !!ctx.registry.get(acts[i].type).impact, gain: net.gain.length, pay: net.pay.length } })
  return { voters, share: voters.length ? r2(V.share) : null, need: r2(V.need), majority: V.majority, weak: V.passes ? [] : V.weak, objected: V.weak, bound, passes: !refused.length && V.passes, blockedBy: refused.length ? refused : null, effects, entries, harm, regions: approval(ctx, list, mine, k => sum(list.map((a, i) => stance(k, a, ctx, fns[i]) - acceptance(ctx, k, a, 0) * fns[i].modifier(k, a)))) }
}
