// client/negotiationScreen.js — the read side of the Negotiation screen (ui__kb, Negotiation Screen): the talks with one Country, or the Peace Conference of one war, with the player's draft laid on the table and checked.
// The draft is screen state; `bundleOf` turns it into the one order that is sent (`sendTerms`). Derived only; nothing here changes the game state.
import { makeCtx, gate } from '../engine/engine.js'
import { satisfaction, blocOf, enact, asProposal, peaceTerms, enactInternal, isPeace, isInternal, tableOf, otherOf, sideOf, classOf, bundleSession, layBundle, wouldRatify, checkTerm, landOf, mustSign, MUST_SIGN, strongerParty, negKey } from '../modules/diplomacy/negotiation.js'
import { alliedDemands, unmetAllies } from '../modules/diplomacy/alliedPeace.js'
import { leverage, allianceBonus, reputation } from '../modules/diplomacy/readouts.js'
import { onMap } from '../modules/countries/lifecycle.js'
import { treatiesOf, partiesOf } from '../modules/diplomacy/common.js'
import { zoneEdges, throughputCap } from '../modules/economics/derive.js'
import { effectivePref } from '../modules/polity/cellstate.js'
import { runTurn, summarize } from './turnJob.js'
import { readouts } from './readouts.js'
import { diplomacyReadouts } from './readoutsDiplomacy.js'
import { offers, valuesOf, goodsRows, reopen, thirdCountries } from './termCatalog.js'
import { DEED } from './termWords.js'
import { actOffers, actOrders } from './foreignActs.js'
import { performAct } from '../modules/diplomacy/actTerms.js'
import { plainAct } from './actWords.js'
import { termFacts, cedeFacts } from './termFacts.js'

const sum = a => a.reduce((s, x) => s + x, 0), r2 = x => Math.round(x * 100) / 100
const top = list => list.filter(f => Math.abs(f.value) > 1e-9).sort((a, b) => Math.abs(b.value) - Math.abs(a.value)).slice(0, 5).map(f => ({ label: f.label, value: r2(f.value) }))
export const namer = state => Object.assign(id => state.countries[id]?.name ?? state.world.provinces[id]?.name ?? (String(id).startsWith('p:') ? `province ${String(id).slice(2)}` : state.war.blocs?.[id] ? 'the rebels' : String(id)), { D: state.diplomacy, wars: state.war?.wars })

/** An empty draft. `items`: [{uid, offer, values, klass}]; `take` / `give`: provinces they cede and you cede; `support`: demands of allies you put on their behalf (`supportKey`); `acts`: [{actor, target, items}], acts either side promises, by who does it to whom; `remove`: your terms to take off; `unsigned`: talks only, send terms without signing them; `optional`: their optional terms you accept (null = as on the table). */
export const blankTalks = () => ({ items: [], take: [], give: [], support: [], acts: [], klass: 'obligatory', remove: [], optional: [], sign: false, unsigned: false })
export const isBlank = d => !d.items.length && !d.take.length && !d.give.length && !d.support.length && !d.acts?.some(g => g.items.length) && !d.remove.length && !d.sign && !d.optional.length

/** The table another Country opened and signed and `me` has not: its session and terms as one key, so that signing can be ticked beforehand, once for each state of the table. null when there is nothing of the kind (talks only, never a Peace Conference). */
export function awaitsSignature(state, me, where) {
  const n = where.with && Object.values(state.diplomacy.negotiations ?? {}).find(x => x.state === 'open' && !isPeace(x) && x.a === where.with && x.b === me)
  return n && tableOf(n).length && n.accepted.a && !n.accepted.b ? `${n.id}|${tableOf(n).map(t => t.id).join()}` : null }

/** The draft as `sendTerms` params, and which draft line every put came from: {params, from: [uid | 'take' | 'give']}. */
export function bundleOf(draft, list, where, me, them, peace, asks = [], acts = []) {
  const put = [], from = [], add = (spec, uid, klass) => { put.push(peace ? { ...spec, class: klass ?? 'obligatory' } : spec); from.push(uid) }
  for (const it of draft.items) { const o = list.find(x => x.id === it.offer); if (o) add(o.build(valuesOf(o, it.values)), it.uid, it.klass) }
  for (const { spec, uids, klass } of acts) add(spec, uids[0], klass)
  if (peace) for (const [k, recipient] of [['take', me], ['give', them]]) for (const province of draft[k]) add({ kind: 'Cede', province, recipient, axes: [] }, k, draft.klass)
  if (peace) for (const { country, demands } of asks) for (const s of demands) if (draft.support.includes(supportKey(s))) add(s, `ally:${country}`, s.class)
  return { params: { ...where, ...(put.length ? { put } : {}), ...(draft.remove.length ? { remove: draft.remove } : {}), ...(peace && draft.sign ? { sign: true, optional: draft.optional } : !peace && draft.sign ? { sign: true } : !peace && draft.unsigned && (put.length || draft.remove.length) ? { sign: false } : {}) }, from } }

/** The acts one side could do to a Country, as offers in words that fit whoever does them. */
const actsOf = (ctx, actor, target, me, N) => actOffers(ctx, actor, target, N).filter(o => !/^(joint|call):/.test(o.id)).map(o => plainAct(o, actor, target, me, N))
/** The drafted acts as terms: [{spec, uids}]; the parts of a Sanction make one. */
const actPuts = (ctx, draft, me, N) => (draft.acts ?? []).filter(g => g.items.length).flatMap(g => actOrders(ctx, g.actor, g.target, actOffers(ctx, g.actor, g.target, N), g).map(({ order, uids }) => ({ spec: { kind: 'Act', actor: g.actor, act: { type: order.type, params: JSON.parse(JSON.stringify(order.params)) }, axes: [] }, uids, klass: g.items.find(i => i.uid === uids[0])?.klass })))

/** One demand of an ally, as the draft remembers it. */
export const supportKey = s => `${s.onBehalf}|${s.kind === 'Cede' ? s.province : JSON.stringify(s.axes)}`
/** The demands the allies of `me` hand over in this conference. */
const asksOf = (ctx, n, me) => (isPeace(n) && !isInternal(n) ? alliedDemands(ctx, ctx.state.war.wars.find(w => w.id === n.war), me) : [])

/** Satisfaction as approval: 0 = the side leaves the talks, 100 = it signs. */
export const approval = (ctx, sat) => { const yes = ctx.T('stance.approve'), gap = negKey(ctx, 'neg.walkoutGap'); return Math.round(Math.max(0, Math.min(1, (sat - yes + gap) / gap)) * 100) }

/** How far a group of terms moves each side's approval, in points: the table with the group less the table without it (an optional group is counted as if it were obligatory). */
function weights(ctx, v, group) {
  const without = { ...v, terms: { a: v.terms.a.filter(x => !group.includes(x)), b: v.terms.b.filter(x => !group.includes(x)) } }, optional = isPeace(v) && classOf(group[0]) === 'optional'
  const withIt = optional ? { ...without, terms: { ...without.terms, a: [...without.terms.a, ...group.map(t => ({ ...t, spec: { ...t.spec, class: 'obligatory' } }))] } } : v, gap = negKey(ctx, 'neg.walkoutGap')
  return Object.fromEntries([v.a, v.b].map(c => [c, Math.round(100 * (satisfaction(ctx, withIt, c) - satisfaction(ctx, optional ? v : without, c)) / gap)])) }

/** The Countries standing with `c` in this session: in a conference those at war with the other side now, in a treaty session those its terms would bind. */
function participants(ctx, n, c) {
  const other = otherOf(n, c)
  if (!isPeace(n)) return blocOf(ctx, c, other).filter(x => x !== c)
  const fighting = ctx.state.war.wars.filter(w => w.active && !w.ended && [w.a, w.b].includes(other)).map(w => (w.a === other ? w.b : w.a))
  return [...new Set(fighting)].filter(x => x !== c && ctx.state.countries[x]) }

function factors(ctx, a, b) {
  const S = ctx.state, owner = p => S.world.provinces[p]?.owner, name = p => S.world.provinces[p]?.name ?? String(p).replace('p:', 'province '), cname = c => S.countries[c]?.name ?? c
  const stack = S.diplomacy.leverage[`${b}>${a}`] ?? { baseline: 0, mods: [] }
  const diplomatic = [{ label: 'Long-standing relations', value: stack.baseline ?? 0 }, ...stack.mods.map(m => ({ label: `${DEED[m.reason] ?? m.reason ?? m.id} (turn ${m.turn ?? '—'})`, value: m.value })), { label: 'Alliance between you', value: allianceBonus(ctx, b, a) }]
  const economic = zoneEdges(ctx).filter(([x, y]) => [owner(x), owner(y)].includes(a) && [owner(x), owner(y)].includes(b)).map(([x, y]) => ({ label: `Trade route ${name(x)} – ${name(y)}`, value: throughputCap(ctx, x, y) }))
  const armies = (c, sign) => Object.entries(S.war.armies).filter(([, x]) => x.owner === c).map(([id, x]) => ({ label: `${cname(c)}: army at ${name(x.position)}`, value: sign * sum(x.units.map(u => S.war.units[u].n)) }))
  const military = [...armies(a, 1), ...armies(b, -1), { label: 'War exhaustion', value: -ctx.T('leverage.exhaustion') * (ctx.derive.war?.countryExhaustion?.(a) ?? 0) }, { label: 'Show of force on the border', value: ctx.derive.war?.showOfForce?.(a, [b]) ?? 0 }]
  const ideal = Object.entries(ctx.derive.polity.amalgam?.(a) ?? {}), cells = Object.entries(S.polity.cells).filter(([, c]) => ctx.derive.worldmap.regionOwner(c.region) === b), tw = sum(cells.map(([k]) => ctx.derive.polity.weight(k))) || 1
  const cultural = cells.map(([k, c]) => ({ label: k.split('|').join(' · '), value: ctx.derive.polity.weight(k) * (1 - sum(ideal.map(([ax, v]) => Math.abs(effectivePref(c, ax) - v) / 2)) / (ideal.length || 1)) / tw }))
  return { economic: top(economic), diplomatic: top(diplomatic), military: top(military), cultural: top(cultural) } }

/** Installs the drafted table on `ctx` (a throwaway copy of the state) as a conclusion would. */
function install(ctx, v) {
  const terms = tableOf(v)
  if (isInternal(v)) return enactInternal(ctx, ctx.state.war.wars.find(w => w.id === v.war), terms)
  for (const t of terms) if (!['Cede', 'Act'].includes(t.spec.kind)) enact(ctx, asProposal(v, t))
  if (isPeace(v)) ctx.services.war.enactPeace(ctx.state.war.wars.find(w => w.id === v.war), { cede: peaceTerms(v, terms, ctx).cede, treaties: [] })
  for (const t of terms) if (t.spec.kind === 'Act') performAct(ctx, t.id, t.spec) }

const fresh = (client, v) => { const ctx = client.ctx(); install(ctx, v); return ctx }
const standing = (ctx, a, b) => ({ openness: Math.round(100 * (ctx.derive.diplomacy.borderOpenness?.(a, b) ?? 1)), ...Object.fromEntries(Object.entries(leverage(ctx, a, [b])).map(([k, x]) => [k, r2(x)])) })

/** What the counterpart picker offers: every other Country that still holds land, those with a border, a treaty or a war with `me` first; and the wars that can be settled. */
export function talkPartners(ctx, me) {
  const P = ctx.state.world.provinces, alive = new Set(Object.values(P).map(p => p.owner)), N = namer(ctx.state), near = new Set()
  for (const [id, p] of Object.entries(P)) if (p.owner === me) for (const q of ctx.derive.worldmap.neighbors(id)) near.add(P[q]?.owner)
  for (const t of treatiesOf(ctx)) if (partiesOf(t).includes(me)) partiesOf(t).forEach(c => near.add(c))
  const D = ctx.state.diplomacy, talking = new Set(Object.values(D.negotiations ?? {}).filter(n => n.state === 'open' && !isPeace(n) && [n.a, n.b].includes(me)).map(n => otherOf(n, me)))
  for (const p of D.proposals ?? []) if (p.status === 'pending' && [p.from, p.to].includes(me)) talking.add(p.from === me ? p.to : p.from)
  const fighting = c => ctx.state.war.wars.some(w => !w.ended && [w.a, w.b].includes(me) && [w.a, w.b].includes(c))
  const wars = ctx.state.war.wars.filter(w => w.active && !w.ended && [w.a, w.b].includes(me) && (!w.internal || (w.a === me && ctx.state.war.blocs?.[w.b]?.status === 'active')))
  return { countries: Object.keys(ctx.state.countries).filter(c => c !== me && alive.has(c) && onMap(ctx.state.countries[c])).map(c => ({ id: c, name: N(c), near: near.has(c), talking: talking.has(c), atWar: fighting(c) })).sort((x, y) => y.near - x.near || x.name.localeCompare(y.name)),
    wars: wars.map(w => ({ id: w.id, name: w.internal ? 'the rebels' : N(w.a === me ? w.b : w.a) })) } }

/** The box of unilateral acts: who can act, toward whom, and what (the pair the player looks at: `draft.pair`, by default the other side toward you). */
function promiseDesk(ctx, draft, me, them, N) {
  const third = thirdCountries(ctx, me, them), targets = a => [a === me ? them : me, ...third], actor = draft.pair?.actor ?? them, target = targets(actor).includes(draft.pair?.target) ? draft.pair.target : targets(actor)[0]
  return { actor, target, actors: [them, me], targets: targets(actor), offers: actsOf(ctx, actor, target, me, N).map(o => ({ ...o, blocked: o.missing ?? null })), goods: goodsRows(ctx, actor, target) } }

/** The whole screen: `where` = {with} | {war}; `draft` as in `blankTalks`. null when the talks are impossible (no such Country or war). */
export function talksDesk(client, { country: me, where, draft = blankTalks() }) {
  const ctx = client.viewCtx(), base = bundleSession(ctx, me, where).n; if (!base) return null
  const N = namer(ctx.state), them = otherOf(base, me), peace = isPeace(base), internal = isInternal(base), list = offers(ctx, base, me, N), asks = asksOf(ctx, base, me), promised = internal ? [] : actPuts(ctx, draft, me, N), { params, from } = bundleOf(draft, list, where, me, them, peace, asks, promised)
  const v = bundleSession(ctx, me, where).n, bad = layBundle(ctx, v, me, params), mine = v.terms[sideOf(v, me)], reasonOf = i => bad.find(b => b.put === i)?.reason, at = i => mine.find(t => t.id === `draft:${i}`)
  const groupsOf = (terms, key) => { const m = new Map(); for (const t of terms) { const k = key(t); m.set(k, [...(m.get(k) ?? []), t]) } return [...m.values()] }
  // a line of the draft: one offer, or all provinces ceded one way
  const lineOf = uid => { const idx = from.flatMap((u, i) => (u === uid ? [i] : [])), specs = idx.map(i => params.put[i]), terms = idx.map(at).filter(Boolean), missing = list.find(o => o.id === draft.items.find(it => it.uid === uid)?.offer)?.missing, reasons = [...new Set([missing, ...idx.map(reasonOf)].filter(Boolean))], cede = specs[0]?.kind === 'Cede'
    const own = reasons.length || !terms.length ? { ok: true } : wouldRatify(ctx, v, me, terms[0]), theirs = reasons.length || !terms.length || ctx.state.countries[them] === undefined ? { ok: true } : wouldRatify(ctx, v, them, terms[0])
    if (!reasons.length && !terms.length) reasons.push('replaced by a higher step of the alliance further down')
    return { uid, uids: promised.find(x => x.uids[0] === uid)?.uids ?? [uid], specs, blocked: reasons[0] ?? (own.ok ? null : own.reason === 'treaty Veto holders refused' ? 'your estates veto it' : own.reason.replace(/withheld by (\S+)/, (_, c) => `withheld by ${N(c)}`)), holders: own.holders ?? [], refusal: theirs.ok ? null : { reason: theirs.reason, holders: theirs.holders ?? [] },
      weight: terms.length ? weights(ctx, v, terms) : null, facts: cede ? cedeFacts(ctx, base, specs.filter(s => s.kind === 'Cede').map(s => s.province), specs[0].recipient, me, N, specs[0].onBehalf ? them : undefined) : termFacts(ctx, base, specs[0], me, me, N) } }
  const drafted = [...new Set(from)].map(lineOf)
  const table = groupsOf(tableOf(base), t => (t.spec.kind === 'Cede' ? `${t.by}|${t.spec.recipient}|${t.spec.class}` : t.id)).map(g => { const kept = g.filter(t => tableOf(v).includes(t)), s = g[0].spec
    return { ids: g.map(t => t.id), by: g[0].by, specs: g.map(t => t.spec), klass: classOf(g[0]), optedIn: g.every(t => !!base.optIn?.[t.id]), removed: g.every(t => draft.remove.includes(t.id)), replaced: !kept.length && !g.every(t => draft.remove.includes(t.id)), weight: kept.length ? weights(ctx, v, kept) : null, again: g[0].by === me ? reopen(list, s) : null,
      facts: s.kind === 'Cede' ? cedeFacts(ctx, base, g.map(t => t.spec.province), s.recipient, me, N, s.onBehalf ? otherOf(base, g[0].by) : undefined) : termFacts(ctx, base, s, g[0].by, me, N) } })
  // what the allies ask, and who would be left out if the war ended with this table
  const cessions = new Map(tableOf(v).filter(t => t.spec.kind === 'Cede' && (classOf(t) === 'obligatory' || t.by === me || draft.optional.includes(t.id))).map(t => [t.spec.province, t.spec.recipient])), out = unmetAllies(ctx, Object.fromEntries(asks.map(x => [x.country, x.demands.filter(s => s.class === 'obligatory').map(s => s.province)])), cessions), w = peace ? ctx.state.war.wars.find(x => x.id === base.war) : null
  const onTable = s => tableOf(base).some(t => t.by === me && t.spec.onBehalf === s.onBehalf && t.spec.kind === s.kind && t.spec.province === s.province && !draft.remove.includes(t.id))
  const allies = asks.map(x => ({ country: x.country, unmet: out.includes(x.country), demands: x.demands.map(s => ({ key: supportKey(s), spec: s, must: s.class === 'obligatory', onTable: onTable(s) })) }))
  const order = { id: 'draft', actor: { kind: 'government', country: me }, type: 'sendTerms', params }, changes = !!(params.put || params.remove || params.sign)
  const signGate = peace && !bad.length ? gate(ctx, { ...order, params: { ...params, sign: true, optional: draft.optional } }) : { blocked: false }
  const before = { [me]: approval(ctx, satisfaction(ctx, base, me)), [them]: approval(ctx, satisfaction(ctx, base, them)) }, after = { [me]: approval(ctx, satisfaction(ctx, v, me)), [them]: approval(ctx, satisfaction(ctx, v, them)) }
  let effects = null, error = null
  if (!internal && tableOf(v).length) try { const c = fresh(client, v); effects = { now: { [me]: standing(ctx, me, them), [them]: standing(ctx, them, me) }, after: { [me]: standing(c, me, them), [them]: standing(c, them, me) } } } catch (e) { error = e.message }
  const blocks = [...drafted.filter(l => l.blocked).map(l => l.blocked), ...(draft.sign && signGate.blocked ? ['your estates veto signing'] : []), ...(draft.sign && !peace && !tableOf(v).length ? ['there is nothing on the table to sign'] : [])]
  return { me, them, where, allies, separate: out.length ? { leads: !w.chainedFrom, allies: out } : null, failed: peace ? ctx.state.diplomacy.failedPeace?.[base.war] ?? null : null, id: base.id, kind: base.kind, internal, war: base.war ?? null, accepted: base.id ? { [me]: base.accepted[sideOf(base, me)], [them]: base.accepted[sideOf(base, them)] } : null, empty: !tableOf(v).length, terms: tableOf(v).length,
    sides: [me, them].map(c => ({ id: c, participants: internal ? [] : participants(ctx, base, c) })), before, after, table, drafted,
    // a term is greyed when its plainest form cannot stand on the table as it is now
    offers: list.map(o => { const used = draft.items.some(i => i.offer === o.id), r = used ? { ok: true } : o.missing ? { ok: false, reasons: [o.missing] } : checkTerm(ctx, v, me, { axes: [], ...o.build(valuesOf(o)) }); return { ...o, blocked: r.ok || /goods|at least one axis|identical|same Alliance|covered by/.test(r.reasons?.[0] ?? '') ? null : r.reasons?.[0] } }),
    goods: internal ? [] : goodsRows(ctx, me, them), acts: internal ? null : promiseDesk(ctx, draft, me, them, N), land: peace && !internal ? { take: landOf(ctx, them, me), give: landOf(ctx, me, them) } : null,
    proposals: (ctx.state.diplomacy.proposals ?? []).filter(p => p.status === 'pending' && ((p.from === them && p.to === me) || (p.from === me && p.to === them))).map(p => ({ id: p.id, incoming: p.to === me, spec: p, by: p.from, facts: p.to === me ? termFacts(ctx, base, { axes: [], ...p }, p.from, me, N) : null })),
    beaten: { me: mustSign(ctx, base, me), them: mustSign(ctx, base, them) }, sign: { blocked: !!signGate.blocked, holders: signGate.holders ?? [] }, order, changes, blocks, factors: internal ? null : factors(ctx, me, them), effects, effectsError: error,
    leave: base.id ? { mark: !internal && strongerParty(ctx, me, them) === me ? negKey(ctx, 'neg.withdrawMark') : 0, opinion: internal ? null : r2(reputation(ctx, them, me)) } : null } }

/** May `me` sign the table of the session `id` as it stands, optional demands included (the Accept button of its row)? {ok, reason, separate: allies whose obligatory demands it leaves out}. Whether an order is already sent is the caller's to know. */
export function acceptState(client, { country: me, id }) {
  const ctx = client.viewCtx(), n = bundleSession(ctx, me, { id }).n, no = reason => ({ ok: false, reason, separate: [] }); if (!n) return no('These talks are over')
  if (n.accepted[sideOf(n, me)]) return no('You have signed already')
  if (!isPeace(n)) { if (!tableOf(n).length) return no('there is nothing on the table to sign'); const bad = tableOf(n).map(t => wouldRatify(ctx, n, me, t)).find(r => !r.ok); return !bad ? { ok: true, reason: null, separate: [] } : no(bad.reason === 'treaty Veto holders refused' ? 'your estates veto it' : bad.reason) }
  if (gate(ctx, { id: 'draft', actor: { kind: 'government', country: me }, type: 'sendTerms', params: { id, sign: true } }).blocked) return no('your estates veto signing')
  const given = new Map(tableOf(n).filter(t => t.spec.kind === 'Cede').map(t => [t.spec.province, t.spec.recipient]))
  return { ok: true, reason: null, separate: unmetAllies(ctx, Object.fromEntries(asksOf(ctx, n, me).map(x => [x.country, x.demands.filter(s => s.class === 'obligatory').map(s => s.province)])), given) } }

/** Can `me` leave the session `id` from its row? {ok, reason, mark}: `mark` = the other side will think worse of `me`, the stronger one. */
export function leaveState(client, { country: me, id }) {
  const ctx = client.viewCtx(), n = bundleSession(ctx, me, { id }).n; if (!n) return { ok: false, reason: 'These talks are over', mark: false }
  return mustSign(ctx, n, me) ? { ok: false, reason: MUST_SIGN, mark: false } : { ok: true, reason: null, mark: !isInternal(n) && strongerParty(ctx, me, otherOf(n, me)) === me } }

/** One simulated turn with and without the drafted table (both with no orders of the player): figures of both sides, and what they trade with each other (`between`: worth of the goods, tariffs paid to either Government). Slow: a whole turn twice. */
export function negotiationOutlook(client, { country: me, where, draft }) {
  const ctx0 = client.viewCtx(), v = bundleSession(ctx0, me, where).n, them = otherOf(v, me), { params } = bundleOf(draft, offers(ctx0, v, me), where, me, them, isPeace(v), asksOf(ctx0, v, me), isInternal(v) ? [] : actPuts(ctx0, draft, me, String)), deps = { modules: client.modules, registry: client.registry }; layBundle(ctx0, v, me, params)
  const play = terms => { const ctx = client.ctx(); if (terms) install(ctx, v); if (v.id) ctx.state.diplomacy.negotiations[v.id].state = 'withdrawn'
    const { state } = runTurn({ state: ctx.state, ruleset: client.ruleset, orders: [] }, deps), figures = summarize(state, client.ruleset, deps).countries
    const after = makeCtx(state, client.ruleset, { ...deps, start: state }), rows = readouts.countries(client, after, { country: me }), alive = [me, them].every(c => state.countries[c]), mine = alive && diplomacyReadouts.tradeWith(client, after, { country: me, other: them }), theirs = alive && diplomacyReadouts.tradeWith(client, after, { country: them, other: me })
    return { between: { trade: mine ? mine.totals.sold + mine.totals.spent : 0, tariffs: mine ? mine.totals.tariffs + theirs.totals.tariffs : 0 }, ...Object.fromEntries([v.a, v.b].map(c => [c, { production: rows.find(r => r.id === c)?.income ?? 0, income: figures[c]?.ledger ?? 0, subsistence: Math.round(100 * (figures[c]?.subsistence ?? 0)) }])) } }
  return { without: play(false), with: play(true) } }
